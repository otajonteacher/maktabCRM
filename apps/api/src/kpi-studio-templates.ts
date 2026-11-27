import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { KpiStudioCore } from "./kpi-studio-core";
import { CommunityTx, fail, json } from "./community-core";
import { AuthRequest } from "./security";
import { schoolToday, dateOnly } from "./student-rules";
import * as D from "./kpi-studio-dto";
import {
  criteriaOf,
  criterionPercent,
  kpiRound,
  starterKpi,
  validateKpiSpec,
} from "./kpi-studio-rules";
@Injectable()
export class KpiStudioTemplates {
  constructor(readonly core: KpiStudioCore) {}
  meta(r: AuthRequest) {
    return this.core.run(r, async (tx) => {
      const [years, terms, subjects, staff, evaluators, templates] =
        await Promise.all([
          tx.academicYear.findMany({
            where: { schoolId: r.actor.schoolId },
            select: {
              id: true,
              name: true,
              startDate: true,
              endDate: true,
              status: true,
            },
            orderBy: { startDate: "desc" },
            take: 20,
          }),
          tx.term.findMany({
            where: { schoolId: r.actor.schoolId },
            select: {
              id: true,
              name: true,
              order: true,
              academicYearId: true,
              startDate: true,
              endDate: true,
              status: true,
            },
            orderBy: [{ startDate: "desc" }, { order: "desc" }],
            take: 100,
          }),
          tx.subject.findMany({
            where: { schoolId: r.actor.schoolId, active: true },
            select: { id: true, name: true },
            take: 500,
          }),
          tx.staffProfile.groupBy({
            by: ["staffType"],
            where: {
              schoolId: r.actor.schoolId,
              active: true,
              employmentStatus: { not: "LEFT" },
            },
            _count: true,
          }),
          tx.user.findMany({
            where: {
              schoolId: r.actor.schoolId,
              active: true,
              mustChangePassword: false,
              OR: [
                { role: "DIRECTOR" },
                {
                  role: "ASSISTANT",
                  staff: {
                    is: { active: true, employmentStatus: { not: "LEFT" } },
                  },
                },
              ],
            },
            select: {
              id: true,
              name: true,
              role: true,
              staff: { select: { id: true } },
            },
            take: 1000,
          }),
          tx.kpiTemplateVersion.findMany({
            where: { schoolId: r.actor.schoolId },
            select: {
              id: true,
              templateKey: true,
              revision: true,
              effectiveTermId: true,
              spec: true,
              status: true,
              version: true,
              approvedAt: true,
              createdAt: true,
            },
            orderBy: [{ revision: "desc" }, { createdAt: "desc" }],
            take: 500,
          }),
        ]);
      const allowed = [];
      for (const u of evaluators)
        if (
          u.role === "DIRECTOR" ||
          (await tx.communityPermission.count({
            where: {
              schoolId: r.actor.schoolId,
              userId: u.id,
              canKpiRead: true,
              canKpiWrite: true,
            },
          }))
        )
          allowed.push({
            id: u.id,
            name: u.name,
            role: u.role,
            staffId: u.staff?.id || null,
          });
      return {
        years,
        terms,
        subjects,
        staffCounts: staff.map((x) => ({
          staffType: x.staffType,
          count: x._count,
        })),
        evaluators: allowed,
        templates,
        sources: Object.entries(D.kpiSourceNames).map(([key, name]) => ({
          key,
          name,
          ready: D.kpiSourceReady(key),
        })),
        access: await this.core.access(tx, r),
        today: schoolToday(),
        defaults: ["TEACHER", "DEPUTY", "FINANCE", "OTHER"].map((key) => ({
          key,
          spec: starterKpi(key),
        })),
      };
    });
  }
  async term(tx: CommunityTx, sid: string, id: string) {
    const t = await tx.term.findFirst({ where: { schoolId: sid, id } });
    if (!t) throw new NotFoundException();
    return t;
  }
  async validateScope(tx: CommunityTx, sid: string, spec: D.KpiTemplateSpec) {
    validateKpiSpec(spec);
    const ids = [...new Set(criteriaOf(spec).flatMap((c) => c.subjectIds))];
    if (
      ids.length &&
      (await tx.subject.count({
        where: { schoolId: sid, id: { in: ids }, active: true },
      })) !== ids.length
    )
      fail("Shu maktabdagi faol fanlarni tanlang.");
  }
  async createIn(tx: CommunityTx, r: AuthRequest, b: D.KpiTemplateCreate) {
    await this.term(tx, r.actor.schoolId, b.effectiveTermId);
    await this.validateScope(tx, r.actor.schoolId, b.spec);
    const key =
        b.templateKey ||
        "template_" + randomUUID().replaceAll("-", "").slice(0, 20),
      latest = await tx.kpiTemplateVersion.findFirst({
        where: { schoolId: r.actor.schoolId, templateKey: key },
        orderBy: { revision: "desc" },
      });
    if (latest) {
      const target = await this.term(tx, r.actor.schoolId, b.effectiveTermId),
        cycles = await tx.kpiCycle.findMany({
          where: {
            schoolId: r.actor.schoolId,
            templateVersionId: {
              in: (
                await tx.kpiTemplateVersion.findMany({
                  where: { schoolId: r.actor.schoolId, templateKey: key },
                  select: { id: true },
                })
              ).map((x) => x.id),
            },
          },
          select: { termId: true },
          take: 1000,
        });
      if (cycles.length) {
        const oldTerms = await tx.term.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: cycles.map((x) => x.termId) },
          },
          select: { startDate: true },
        });
        if (oldTerms.some((t) => t.startDate >= target.startDate))
          fail("Shablon o‘zgarishi faqat keyingi davrga qo‘llanadi.");
      }
    }
    const row = await tx.kpiTemplateVersion.create({
      data: {
        schoolId: r.actor.schoolId,
        templateKey: key,
        revision: (latest?.revision || 0) + 1,
        effectiveTermId: b.effectiveTermId,
        spec: json(b.spec),
        createdById: r.actor.id,
      },
    });
    await this.core.record(
      tx,
      r,
      "TEMPLATE_CREATED",
      row.id,
      {
        templateKey: key,
        revision: row.revision,
        effectiveTermId: b.effectiveTermId,
      },
      b.reason,
    );
    return row;
  }
  create(r: AuthRequest, b: D.KpiTemplateCreate) {
    return this.core.run(r, (tx) => this.createIn(tx, r, b), r.technicalAdmin ? "write" : "director");
  }
  starters(r: AuthRequest, b: D.KpiStarter) {
    return this.core.run(
      r,
      async (tx) => {
        if (r.technicalAdmin && b.family === "FINANCE") fail("Bu shablonni direktor boshqaradi.", 403);
        const out = [];
        for (const family of b.family === "ALL"
          ? ["TEACHER", "DEPUTY", ...(r.technicalAdmin ? [] : ["FINANCE"]), "OTHER"]
          : [b.family]) {
          const key = family.toLowerCase(),
            old = await tx.kpiTemplateVersion.findFirst({
              where: {
                schoolId: r.actor.schoolId,
                templateKey: key,
                effectiveTermId: b.effectiveTermId,
              },
              orderBy: { revision: "desc" },
            });
          if (old) {
            out.push(old);
            continue;
          }
          out.push(
            await this.createIn(tx, r, {
              effectiveTermId: b.effectiveTermId,
              templateKey: key,
              spec: starterKpi(family),
              reason: b.reason,
            }),
          );
        }
        return { items: out };
      },
      r.technicalAdmin ? "write" : "director",
    );
  }
  async row(tx: CommunityTx, r: AuthRequest, id: string) {
    const t = await tx.kpiTemplateVersion.findFirst({
      where: { schoolId: r.actor.schoolId, id },
    });
    if (!t) throw new NotFoundException();
    return t;
  }
  save(r: AuthRequest, id: string, b: D.KpiTemplateSave) {
    return this.core.run(
      r,
      async (tx) => {
        const t = await this.row(tx, r, id);
        this.core.version(t, b.version);
        if (t.status !== "DRAFT")
          fail(
            "Tasdiqlangan shablon uchun keyingi davrga yangi versiya yarating.",
            409,
          );
        await this.validateScope(tx, r.actor.schoolId, b.spec);
        const row = await tx.kpiTemplateVersion.update({
          where: { id, version: b.version },
          data: { spec: json(b.spec), version: { increment: 1 } },
        });
        await this.core.record(
          tx,
          r,
          "TEMPLATE_SAVED",
          id,
          { version: row.version, spec: b.spec },
          b.reason,
          { version: t.version, spec: t.spec },
        );
        return row;
      },
      r.technicalAdmin ? "write" : "director",
    );
  }
  approve(r: AuthRequest, id: string, b: D.KpiVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const t = await this.row(tx, r, id);
        this.core.version(t, b.version);
        if (t.status !== "DRAFT") fail("Shablon allaqachon tasdiqlangan.", 409);
        await this.validateScope(
          tx,
          r.actor.schoolId,
          t.spec as unknown as D.KpiTemplateSpec,
        );
        const row = await tx.kpiTemplateVersion.update({
          where: { id, version: b.version },
          data: {
            status: "APPROVED",
            version: { increment: 1 },
            approvedById: r.actor.id,
            approvedAt: new Date(),
          },
        });
        await this.core.record(
          tx,
          r,
          "TEMPLATE_APPROVED",
          id,
          { revision: t.revision },
          b.reason,
        );
        return row;
      },
      "director",
    );
  }
  copy(r: AuthRequest, id: string, b: D.KpiTemplateCopy) {
    return this.core.run(
      r,
      async (tx) => {
        const t = await this.row(tx, r, id),
          spec = t.spec as unknown as D.KpiTemplateSpec;
        return this.createIn(tx, r, {
          effectiveTermId: b.effectiveTermId,
          templateKey: t.templateKey,
          spec: { ...spec, ...(b.name ? { name: b.name } : {}) },
          reason: b.reason,
        });
      },
      r.technicalAdmin ? "write" : "director",
    );
  }
  simulate(r: AuthRequest, b: D.KpiSimulate) {
    return this.core.run(r, async () => {
      const c = b.criterion;
      if (c.method === "LINEAR" && c.zero === c.target)
        fail("Chegaralar farq qilsin.");
      const percent = criterionPercent(c, b.value);
      return {
        percent,
        points: kpiRound((percent * c.weight) / 100),
        maximum: c.weight,
      };
    });
  }
}
