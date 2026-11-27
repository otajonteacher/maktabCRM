import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { KpiStudioCore } from "./kpi-studio-core";
import { KpiStudioSources } from "./kpi-studio-sources";
import { KpiStudioCompute } from "./kpi-studio-compute";
import { CommunityTx, fail, json } from "./community-core";
import { AuthRequest } from "./security";
import { dateOnly, schoolToday } from "./student-rules";
import {
  kpiDay as nextDate,
  criteriaOf,
  KpiComputed,
  KpiPerson,
  KpiEligibility,
  kpiRound,
} from "./kpi-studio-rules";
import * as D from "./kpi-studio-dto";
const iso = (d: Date) => d.toISOString().slice(0, 10);
@Injectable()
export class KpiStudioCycles {
  constructor(
    readonly core: KpiStudioCore,
    readonly sources: KpiStudioSources,
    readonly compute: KpiStudioCompute,
  ) {}
  list(r: AuthRequest, q: D.KpiList) {
    return this.core.run(r, async (tx) => {
      const a = await this.core.access(tx, r),
        rows = await tx.kpiCycle.findMany({
          where: {
            schoolId: r.actor.schoolId,
            ...(q.termId ? { termId: q.termId } : {}),
          },
          orderBy: { createdAt: "desc" },
          take: 501,
        });
      if (rows.length > 500) fail("Davrlarni yil bo‘yicha filtrlang.", 413);
      const assigned = a.director
          ? []
          : await tx.kpiAssignment.findMany({
              where: {
                revokedAt: null,
                schoolId: r.actor.schoolId,
                evaluatorId: r.actor.id,
              },
              select: { cycleId: true },
            }),
        ids = new Set(assigned.map((x) => x.cycleId)),
        visible = rows.filter(
          (c) =>
            a.director || r.technicalAdmin || c.approverIds.includes(r.actor.id) || ids.has(c.id),
        );
      return { items: visible, access: a };
    });
  }
  create(r: AuthRequest, b: D.KpiCycleCreate) {
    return this.core.run(
      r,
      async (tx) => {
        const previous = await tx.kpiCycle.findUnique({
          where: {
            schoolId_requestKey: {
              schoolId: r.actor.schoolId,
              requestKey: b.requestKey,
            },
          },
        });
        if (previous) {
          if (
            previous.termId !== b.termId ||
            previous.templateVersionId !== b.templateVersionId ||
            previous.title !== b.title ||
            iso(previous.deadline) !== b.deadline
          )
            fail("Takroriy so‘rov mazmuni o‘zgargan.", 409);
          return { id: previous.id };
        }
        const [template, term] = await Promise.all([
          tx.kpiTemplateVersion.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              id: b.templateVersionId,
              status: "APPROVED",
            },
          }),
          tx.term.findFirst({
            where: { schoolId: r.actor.schoolId, id: b.termId },
          }),
        ]);
        if (!template || !term) throw new NotFoundException();
        const spec = template.spec as unknown as D.KpiTemplateSpec,
          effective = await tx.term.findFirstOrThrow({
            where: { id: template.effectiveTermId, schoolId: r.actor.schoolId },
          });
        if (effective.startDate > term.startDate)
          fail("Bu shablon tanlangan chorakda hali amal qilmaydi.");
        const newer = await tx.kpiTemplateVersion.findMany({
          where: {
            schoolId: r.actor.schoolId,
            templateKey: template.templateKey,
            status: "APPROVED",
            revision: { gt: template.revision },
          },
          select: { effectiveTermId: true },
        });
        if (
          newer.length &&
          (await tx.term.count({
            where: {
              schoolId: r.actor.schoolId,
              id: { in: newer.map((x) => x.effectiveTermId) },
              startDate: { lte: term.startDate },
            },
          }))
        )
          fail(
            "Shu davr uchun shablonning yangi tasdiqlangan versiyasini tanlang.",
          );
        if (
          b.deadline < iso(term.endDate) ||
          b.deadline > nextDate(iso(term.endDate), 30)
        )
          fail(
            "Baholash muddati chorak oxiridan keyingi 30 kun ichida bo‘lsin.",
          );
        for (const id of b.approverIds)
          await this.core.evaluator(tx, r.actor.schoolId, id);
        const overlapping = await tx.kpiCycle.findMany({
            where: { schoolId: r.actor.schoolId, termId: term.id },
            select: { id: true },
          }),
          existingStaff = new Set(
            (
              await tx.kpiParticipant.findMany({
                where: {
                  schoolId: r.actor.schoolId,
                  cycleId: { in: overlapping.map((c) => c.id) },
                },
                select: { staffId: true },
              })
            ).map((p) => p.staffId),
          );
        const people = await tx.staffProfile.findMany({
          where: {
            schoolId: r.actor.schoolId,
            active: true,
            employmentStatus: { not: "LEFT" },
            staffType: { in: spec.staffTypes },
            startDate: { lte: term.endDate },
          },
          select: { id: true },
          orderBy: { id: "asc" },
          take: 501,
        });
        if (!people.length) fail("Shablonga mos faol xodimlar yo‘q.");
        if (people.length > 500)
          fail("Bir siklda ko‘pi bilan 500 xodim baholanadi.", 413);
        if (people.some((p) => existingStaff.has(p.id)))
          fail("Xodim shu chorakda boshqa KPI sikliga kiritilgan.", 409);
        const deputies = await tx.user.findMany({
          where: {
            schoolId: r.actor.schoolId,
            active: true,
            mustChangePassword: false,
            role: "ASSISTANT",
            staff: {
              is: {
                active: true,
                employmentStatus: { not: "LEFT" },
                startDate: { lte: dateOnly(schoolToday()) },
              },
            },
          },
          select: { id: true, staff: { select: { staffType: true } } },
          orderBy: { id: "asc" },
        });
        const allowedDeputies = new Set<string>();
        for (const deputy of deputies)
          if (
            await tx.communityPermission.count({
              where: {
                schoolId: r.actor.schoolId,
                userId: deputy.id,
                canKpiRead: true,
                canKpiWrite: true,
              },
            })
          )
            allowedDeputies.add(deputy.id);
        const cycle = await tx.kpiCycle.create({
            data: {
              schoolId: r.actor.schoolId,
              requestKey: b.requestKey,
              termId: term.id,
              templateVersionId: template.id,
              title: b.title,
              deadline: dateOnly(b.deadline),
              approverIds: b.approverIds,
              createdById: r.actor.id,
            },
          }),
          participants = [],
          assignments = [];
        for (const p of people) {
          const person = await this.core.person(tx, r.actor.schoolId, p.id),
            eligibility: KpiEligibility = {
              state: "WAITING",
              reason: "Avtomatik ma’lumot yig‘ilishi kutilmoqda.",
              from: iso(term.startDate),
              to: iso(term.endDate),
              expectedDays: 0,
              workedDays: 0,
              percent: 0,
            };
          participants.push({
            id: randomUUID(),
            schoolId: r.actor.schoolId,
            cycleId: cycle.id,
            staffId: p.id,
            person: json(person),
            eligibility: json(eligibility),
          });
          for (const c of criteriaOf(spec).filter(
            (c) =>
              c.status === "ACTIVE" &&
              c.type !== "AUTO" &&
              c.weight > 0 &&
              (!c.homeroomOnly || person.homeroom.length) &&
              (!c.position || person.position === c.position) &&
              (!c.subjectIds.length ||
                person.subjects.some((s) => c.subjectIds.includes(s.id))),
          )) {
            const type =
              c.groupKey === "educational"
                ? "MMIBDO"
                : c.groupKey === "methodical" || c.groupKey === "learning"
                  ? "OIBDO"
                  : null;
            let evaluatorId = r.actor.id;
            if (type)
              for (const deputy of deputies)
                if (
                  deputy.staff?.staffType === type &&
                  deputy.id !== person.userId &&
                  allowedDeputies.has(deputy.id)
                ) {
                  evaluatorId = deputy.id;
                  break;
                }
            if (person.userId !== evaluatorId)
              assignments.push({
                id: randomUUID(),
                schoolId: r.actor.schoolId,
                cycleId: cycle.id,
                staffId: p.id,
                criterionKey: c.key,
                evaluatorId,
              });
          }
        }
        await tx.kpiParticipant.createMany({ data: participants });
        if (assignments.length)
          await tx.kpiAssignment.createMany({ data: assignments });
        await this.core.record(
          tx,
          r,
          "CYCLE_CREATED",
          cycle.id,
          {
            termId: term.id,
            templateId: template.id,
            staffIds: people.map((p) => p.id),
            defaultEvaluatorId: r.actor.id,
            assignmentCount: assignments.length,
          },
          b.reason,
        );
        return { id: cycle.id };
      },
      r.technicalAdmin ? "write" : "director",
    );
  }
  async visible(
    tx: CommunityTx,
    r: AuthRequest,
    c: Awaited<ReturnType<KpiStudioCore["cycle"]>>,
  ) {
    const a = await this.core.access(tx, r),
      review = a.director || !!r.technicalAdmin || (a.write && c.approverIds.includes(r.actor.id));
    if (
      !review &&
      !(await tx.kpiAssignment.count({
        where: {
          revokedAt: null,
          schoolId: r.actor.schoolId,
          cycleId: c.id,
          evaluatorId: r.actor.id,
        },
      }))
    )
      throw new ForbiddenException();
    return review;
  }
  overview(r: AuthRequest, id: string) {
    return this.core.run(r, async (tx) => {
      const c = await this.core.cycle(tx, r, id),
        review = await this.visible(tx, r, c),
        graph = await this.compute.graph(tx, r.actor.schoolId, id),
        ownAssignments = graph.assignments.filter(
          (x) => x.evaluatorId === r.actor.id,
        ),
        scope = new Set(ownAssignments.map((x) => x.staffId)),
        people = review
          ? graph.people
          : graph.people.filter((p) => scope.has(p.staffId)),
        computed = people.map((p) => this.compute.compute(c.spec, p, graph)),
        evaluatorIds = review
          ? [...new Set(graph.assignments.map((x) => x.evaluatorId))]
          : [r.actor.id],
        progress = evaluatorIds.map((evaluatorId) => {
          const assignments = graph.assignments.filter(
              (a) =>
                a.evaluatorId === evaluatorId &&
                computed.some(
                  (p) =>
                    p.person.id === a.staffId &&
                    p.eligibility.state === "ELIGIBLE",
                ),
            ),
            staffIds = [...new Set(assignments.map((a) => a.staffId))],
            done = staffIds.filter((staffId) =>
              assignments
                .filter((a) => a.staffId === staffId)
                .every((a) =>
                  graph.ratings.some((r) => r.assignmentId === a.id),
                ),
            ).length;
          return {
            evaluatorId,
            name:
              graph.users.find((u) => u.id === evaluatorId)?.name ||
              "Baholovchi",
            total: staffIds.length,
            done,
            criteria: [
              ...new Set(
                assignments.map(
                  (a) =>
                    criteriaOf(c.spec).find((k) => k.key === a.criterionKey)
                      ?.groupName,
                ),
              ),
            ].filter(Boolean),
            complete: staffIds.length > 0 && done === staffIds.length,
          };
        }),
        tasks = people
          .filter(
            (p) =>
              (p.eligibility as unknown as KpiEligibility).state ===
                "ELIGIBLE" &&
              !p.excluded &&
              ownAssignments.some(
                (a) =>
                  a.staffId === p.staffId &&
                  !graph.ratings.some((v) => v.assignmentId === a.id),
              ),
          )
          .map((p) => ({
            id: p.staffId,
            name: (p.person as unknown as KpiPerson).name,
            remaining: ownAssignments.filter(
              (a) =>
                a.staffId === p.staffId &&
                !graph.ratings.some((v) => v.assignmentId === a.id),
            ).length,
          })),
        eligible = computed.filter((p) => p.eligible),
        summary = {
          staff: people.length,
          eligible: eligible.length,
          excluded: computed.filter(
            (p) => !p.eligible && p.eligibility.state !== "WAITING",
          ).length,
          complete: eligible.filter((p) => p.complete).length,
          conflicts: eligible.filter((p) => p.conflicts > 0).length,
          missing: eligible.filter((p) => p.missing > 0).length,
          updatedAt: c.autoUpdatedAt,
        },
        access = await this.core.access(tx, r);
      const returned =
        review && c.stage === "MANUAL"
          ? await tx.auditEvent.findFirst({
              where: { entityId: id, action: "KPI_STUDIO_RETURNED" },
              select: { reason: true },
              orderBy: { sequence: "desc" },
            })
          : null;
      return {
        cycle: {
          id: c.id,
          title: c.title,
          stage: c.stage,
          term: c.term,
          deadline: c.deadline,
          version: c.version,
          revision: c.revision,
          publishedAt: c.publishedAt,
          autoRequestedAt: c.autoRequestedAt,
          autoUpdatedAt: c.autoUpdatedAt,
          autoDay: c.autoDay,
          approverIds: c.approverIds,
          returnReason: returned?.reason ?? null,
        },
        template: {
          id: c.template.id,
          name: c.spec.name,
          revision: c.template.revision,
        },
        summary,
        progress,
        tasks: tasks.slice(0, 100),
        spec: c.spec,
        access: { ...access, review },
        people: review
          ? computed.map((p, i) => ({
              id: p.person.id,
              name: p.person.name,
              eligibility: p.eligibility,
              complete: p.complete,
              score: p.score,
              missing: p.missing,
              conflicts: p.conflicts,
              version: people[i].version,
            }))
          : [],
        daysLeft: Math.ceil(
          (c.deadline.getTime() - dateOnly(schoolToday()).getTime()) / 86400000,
        ),
      };
    });
  }
  assign(r: AuthRequest, id: string, b: D.KpiAssignments) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        this.core.version(c, b.version);
        if (!["PLANNED", "COLLECTING", "MANUAL"].includes(c.stage))
          fail("Bu bosqichda vazifalar o‘zgarmaydi.", 409);
        await this.core.evaluator(tx, r.actor.schoolId, b.evaluatorId);
        const people = await tx.kpiParticipant.findMany({
          where: {
            schoolId: r.actor.schoolId,
            cycleId: id,
            staffId: { in: b.staffIds },
          },
        });
        if (people.length !== b.staffIds.length) throw new NotFoundException();
        const criteria = criteriaOf(c.spec).filter((c) =>
          b.criteria.includes(c.key),
        );
        if (
          criteria.length !== b.criteria.length ||
          criteria.some(
            (c) => c.type === "AUTO" || c.status !== "ACTIVE" || c.weight <= 0,
          )
        )
          fail("Faqat faol qo‘lda yoki aralash mezonlar tayinlanadi.");
        const rows = [];
        for (const p of people) {
          const person = p.person as unknown as KpiPerson;
          if (
            person.userId === b.evaluatorId ||
            (await tx.staffProfile.count({
              where: {
                id: p.staffId,
                schoolId: r.actor.schoolId,
                userId: b.evaluatorId,
              },
            }))
          )
            fail("Baholovchi o‘zini baholay olmaydi.");
          for (const k of criteria)
            if (
              (!k.homeroomOnly || person.homeroom.length) &&
              (!k.position || k.position === person.position) &&
              (!k.subjectIds.length ||
                person.subjects.some((s) => k.subjectIds.includes(s.id)))
            )
              rows.push({
                id: randomUUID(),
                schoolId: r.actor.schoolId,
                cycleId: id,
                staffId: p.staffId,
                criterionKey: k.key,
                evaluatorId: b.evaluatorId,
              });
        }
        if (b.mode === "REPLACE")
          await tx.kpiAssignment.updateMany({
            where: {
              schoolId: r.actor.schoolId,
              cycleId: id,
              staffId: { in: b.staffIds },
              criterionKey: { in: b.criteria },
              evaluatorId: { not: b.evaluatorId },
              revokedAt: null,
            },
            data: { revokedAt: new Date() },
          });
        await tx.kpiAssignment.createMany({ data: rows, skipDuplicates: true });
        await tx.kpiAssignment.updateMany({
          where: {
            schoolId: r.actor.schoolId,
            cycleId: id,
            staffId: { in: b.staffIds },
            criterionKey: { in: b.criteria },
            evaluatorId: b.evaluatorId,
            revokedAt: { not: null },
          },
          data: { revokedAt: null },
        });
        const cycle = await tx.kpiCycle.update({
          where: { id, version: b.version },
          data: { version: { increment: 1 } },
        });
        await this.core.record(
          tx,
          r,
          "ASSIGNED",
          id,
          {
            staffIds: b.staffIds,
            evaluatorId: b.evaluatorId,
            criteria: b.criteria,
            count: rows.length,
          },
          b.reason,
        );
        return { version: cycle.version };
      },
      r.technicalAdmin ? "write" : "director",
    );
  }
  matrix(r: AuthRequest, id: string, q: D.KpiList) {
    return this.core.run(r, async (tx) => {
      const c = await this.core.cycle(tx, r, id),
        review = await this.visible(tx, r, c),
        graph = await this.compute.graph(tx, r.actor.schoolId, id),
        assignments = graph.assignments.filter(
          (a) => a.evaluatorId === r.actor.id,
        ),
        scope = new Set(assignments.map((a) => a.staffId)),
        all = graph.people.filter(
          (p) =>
            scope.has(p.staffId) &&
            (!q.q ||
              (p.person as unknown as KpiPerson).name
                .toLowerCase()
                .includes(q.q.toLowerCase())),
        ),
        criteria = criteriaOf(c.spec).filter((k) =>
          assignments.some((a) => a.criterionKey === k.key),
        ),
        rows = all.slice((q.page - 1) * 25, q.page * 25).map((p) => {
          const computed = this.compute.compute(c.spec, p, graph),
            own = assignments.filter((a) => a.staffId === p.staffId);
          return {
            id: p.id,
            staffId: p.staffId,
            person: computed.person,
            eligibility: computed.eligibility,
            version: p.version,
            excluded: p.excluded,
            bonus: Number(p.bonus),
            score: review ? computed.score : null,
            automatic: computed.measures
              .filter((m) => m.type !== "MANUAL")
              .map(({ ratings, ...m }) => m),
            cells: own.map((a) => {
              const rating = graph.ratings.find((v) => v.assignmentId === a.id);
              return {
                assignmentId: a.id,
                criterionKey: a.criterionKey,
                points: rating ? Number(rating.points) : null,
                comment: rating?.comment || "",
                rubricLevel: rating?.rubricLevel || null,
                version: rating?.version || 0,
              };
            }),
          };
        });
      return {
        cycle: {
          id: c.id,
          title: c.title,
          stage: c.stage,
          deadline: c.deadline,
          version: c.version,
        },
        criteria,
        settings: c.spec.settings,
        items: rows,
        total: all.length,
        page: q.page,
        pages: Math.max(1, Math.ceil(all.length / 25)),
        access: { ...(await this.core.access(tx, r)), review },
      };
    });
  }
  rate(r: AuthRequest, id: string, b: D.KpiRatingBatch) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        if (c.stage !== "MANUAL" || schoolToday() > iso(c.deadline))
          fail("Qo‘lda baholash oynasi yopiq.", 409);
        if (new Set(b.cells.map((x) => x.assignmentId)).size !== b.cells.length)
          fail("Katak takrorlangan.");
        const criteria = criteriaOf(c.spec);
        for (const cell of b.cells) {
          const a = await tx.kpiAssignment.findFirst({
            where: {
              revokedAt: null,
              schoolId: r.actor.schoolId,
              cycleId: id,
              id: cell.assignmentId,
              evaluatorId: r.actor.id,
            },
          });
          if (!a) throw new NotFoundException();
          const p = await tx.kpiParticipant.findUniqueOrThrow({
              where: { cycleId_staffId: { cycleId: id, staffId: a.staffId } },
            }),
            person = p.person as unknown as KpiPerson,
            k = criteria.find((k) => k.key === a.criterionKey);
          if (
            !k ||
            k.type === "AUTO" ||
            k.status !== "ACTIVE" ||
            p.excluded ||
            (p.eligibility as unknown as KpiEligibility).state !== "ELIGIBLE" ||
            person.userId === r.actor.id ||
            !!(await tx.staffProfile.count({
              where: {
                id: p.staffId,
                schoolId: r.actor.schoolId,
                userId: r.actor.id,
              },
            }))
          )
            throw new ForbiddenException();
          if (cell.points > k.weight)
            fail("Ball mezonning maksimal qiymatidan oshmasin.");
          if (k.method === "BOOLEAN" && ![0, k.weight].includes(cell.points))
            fail("Ha/yo‘q mezonida faqat 0 yoki to‘liq ball.");
          if (cell.rubricLevel !== undefined) {
            const rubric = k.rubric.find((x) => x.level === cell.rubricLevel);
            if (
              !rubric ||
              kpiRound((rubric.percent * k.weight) / 100) !== cell.points
            )
              fail("Rubrika darajasi va ball mos emas.");
          }
          const percent = (cell.points / k.weight) * 100;
          if (
            (percent > c.spec.settings.commentHigh ||
              percent < c.spec.settings.commentLow) &&
            cell.comment.trim().length < 5
          )
            fail("Juda yuqori yoki past ballga kamida 5 belgili izoh kerak.");
          const old = await tx.kpiRating.findUnique({
            where: { assignmentId: a.id },
          });
          this.core.version({ version: old?.version || 0 }, cell.version);
          const row = await tx.kpiRating.upsert({
            where: { assignmentId: a.id },
            create: {
              version: 1,
              schoolId: r.actor.schoolId,
              assignmentId: a.id,
              points: cell.points,
              rubricLevel: cell.rubricLevel || null,
              comment: cell.comment,
            },
            update: {
              points: cell.points,
              rubricLevel: cell.rubricLevel || null,
              comment: cell.comment,
              updatedAt: new Date(),
              version: { increment: 1 },
            },
          });
          await this.core.record(
            tx,
            r,
            "RATING_SAVED",
            row.id,
            {
              cycleId: id,
              staffId: a.staffId,
              criterionKey: k.key,
              points: cell.points,
              comment: cell.comment,
              rubricLevel: cell.rubricLevel ?? null,
              version: row.version,
            },
            b.reason,
            old
              ? {
                  points: Number(old.points),
                  comment: old.comment,
                  rubricLevel: old.rubricLevel,
                  version: old.version,
                }
              : null,
          );
        }
        return { count: b.cells.length };
      },
      "write",
    );
  }
  refresh(r: AuthRequest, id: string, b: D.KpiVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        await this.core.approver(tx, r, c);
        this.core.version(c, b.version);
        if (c.stage === "CLOSED")
          fail("Yopilgan sikl qayta hisoblanmaydi.", 409);
        const next = await tx.kpiCycle.update({
          where: { id, version: b.version },
          data: { autoRequestedAt: new Date(), version: { increment: 1 } },
        });
        await this.core.record(
          tx,
          r,
          "REFRESH_REQUESTED",
          id,
          { version: next.version },
          b.reason,
        );
        return { version: next.version, queued: true };
      },
      "write",
    );
  }
  review(r: AuthRequest, id: string, q: D.KpiList) {
    return this.core.run(r, async (tx) => {
      const c = await this.core.cycle(tx, r, id);
      await this.core.approver(tx, r, c);
      const graph = await this.compute.graph(tx, r.actor.schoolId, id),
        rows = graph.people
          .map((p) => ({
            id: p.id,
            version: p.version,
            ...this.compute.compute(c.spec, p, graph),
          }))
          .filter(
            (p) =>
              !q.q || p.person.name.toLowerCase().includes(q.q.toLowerCase()),
          );
      return {
        cycle: { id: c.id, stage: c.stage, version: c.version },
        items: rows.slice((q.page - 1) * 25, q.page * 25),
        page: q.page,
        pages: Math.max(1, Math.ceil(rows.length / 25)),
        total: rows.length,
      };
    });
  }
  resolve(r: AuthRequest, id: string, b: D.KpiResolve) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        await this.core.approver(tx, r, c);
        if (!["MANUAL", "REVIEW"].includes(c.stage))
          fail("Bu bosqichda tuzatish yopiq.", 409);
        const graph = await this.compute.graph(tx, r.actor.schoolId, id),
          p = graph.people.find((p) => p.staffId === b.staffId);
        if (!p) throw new NotFoundException();
        const result = this.compute.compute(c.spec, p, graph),
          m = result.measures.find((m) => m.key === b.criterionKey);
        if (!m || !m.applicable || m.sourceHash !== b.sourceHash)
          fail("Mezon ma’lumoti o‘zgargan.", 409);
        if (b.mode !== "EXCLUDE" && (m.type === "AUTO" || m.missing))
          fail("Avtomatik qiymat qo‘lda almashtirilmaydi.");
        if (b.mode === "OVERRIDE" && b.percent === undefined)
          fail("Yakuniy foizni kiriting.");
        const old = await tx.kpiResolution.findUnique({
          where: {
            cycleId_staffId_criterionKey: {
              cycleId: id,
              staffId: b.staffId,
              criterionKey: b.criterionKey,
            },
          },
        });
        this.core.version({ version: old?.version || 0 }, b.version);
        const data = {
            mode: b.mode,
            percent: b.mode === "OVERRIDE" ? b.percent : null,
            reason: b.reason,
            sourceHash: b.sourceHash,
            resolvedById: r.actor.id,
          },
          row = await tx.kpiResolution.upsert({
            where: {
              cycleId_staffId_criterionKey: {
                cycleId: id,
                staffId: b.staffId,
                criterionKey: b.criterionKey,
              },
            },
            create: {
              ...data,
              version: 1,
              schoolId: r.actor.schoolId,
              cycleId: id,
              staffId: b.staffId,
              criterionKey: b.criterionKey,
            },
            update: { ...data, version: { increment: 1 } },
          });
        await this.core.record(
          tx,
          r,
          "CONFLICT_RESOLVED",
          row.id,
          {
            staffId: b.staffId,
            criterionKey: b.criterionKey,
            ...data,
            version: row.version,
          },
          b.reason,
          old
            ? {
                mode: old.mode,
                percent: old.percent === null ? null : Number(old.percent),
                reason: old.reason,
                sourceHash: old.sourceHash,
                version: old.version,
              }
            : null,
        );
        return { version: row.version };
      },
      "write",
    );
  }
  participant(
    r: AuthRequest,
    id: string,
    staffId: string,
    b: D.KpiParticipantEdit,
  ) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        await this.core.approver(tx, r, c);
        if (!["COLLECTING", "MANUAL", "REVIEW"].includes(c.stage))
          fail("Sikl yopiq.", 409);
        const p = await tx.kpiParticipant.findFirst({
          where: { schoolId: r.actor.schoolId, cycleId: id, staffId },
        });
        if (!p) throw new NotFoundException();
        this.core.version(p, b.version);
        if (b.bonus !== undefined && b.bonus > c.spec.settings.bonusCap)
          fail("Qo‘shimcha yutuq chegaradan oshdi.");
        const row = await tx.kpiParticipant.update({
          where: { id: p.id, version: b.version },
          data: {
            ...(b.excluded !== undefined
              ? { excluded: b.excluded, exclusionReason: b.reason }
              : {}),
            ...(b.bonus !== undefined
              ? { bonus: b.bonus, bonusReason: b.reason }
              : {}),
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "PARTICIPANT_DECIDED",
          p.id,
          { excluded: row.excluded, bonus: Number(row.bonus) },
          b.reason,
        );
        return { version: row.version };
      },
      "director",
    );
  }
  move(r: AuthRequest, id: string, b: D.KpiCycleMove) {
    return this.core.run(r, (tx) => this.moveIn(tx, r, id, b), "write");
  }
  async moveIn(tx: CommunityTx, r: AuthRequest, id: string, b: D.KpiCycleMove) {
    const c = await this.core.cycle(tx, r, id);
    await this.core.approver(tx, r, c);
    this.core.version(c, b.version);
    const stages = ["PLANNED", "COLLECTING", "MANUAL", "REVIEW", "CLOSED"],
      oldIndex = stages.indexOf(c.stage);
    let stage = c.stage;
    if (b.action === "REOPEN") {
      if (r.actor.role !== "DIRECTOR") throw new ForbiddenException();
      if (c.stage !== "CLOSED") fail("Faqat yopilgan sikl qayta ochiladi.");
      stage = "MANUAL";
      for (const final of await tx.kpiFinal.findMany({
        where: { schoolId: r.actor.schoolId, cycleId: id, voidedAt: null },
        select: { id: true },
      })) {
        await tx.kpiFinal.update({
          where: { id: final.id },
          data: { voidedAt: new Date(), voidReason: b.reason },
        });
        await this.core.record(
          tx,
          r,
          "FINAL_WITHDRAWN",
          final.id,
          { cycleId: id },
          b.reason,
        );
      }
      await tx.kpiPayrollAdvice.updateMany({
        where: {
          schoolId: r.actor.schoolId,
          cycleId: id,
          status: "PROPOSED",
        },
        data: {
          status: "WITHDRAWN",
          decisionReason: b.reason,
          version: { increment: 1 },
        },
      });
      for (const advice of await tx.kpiPayrollAdvice.findMany({
        where: {
          schoolId: r.actor.schoolId,
          cycleId: id,
          status: "WITHDRAWN",
        },
        select: { id: true },
      }))
        await this.core.record(
          tx,
          r,
          "PAYROLL_WITHDRAWN",
          advice.id,
          { cycleId: id },
          b.reason,
        );
    } else if (b.action === "PUBLISH") {
      if (r.actor.role !== "DIRECTOR") throw new ForbiddenException();
      if (c.stage !== "CLOSED" || c.publishedAt)
        fail("Yopilgan va hali e’lon qilinmagan siklni tanlang.", 409);
      const finals = await tx.kpiFinal.findMany({
        where: {
          schoolId: r.actor.schoolId,
          cycleId: id,
          revision: c.revision,
          voidedAt: null,
        },
        select: { id: true },
      });
      for (const f of finals) {
        await tx.kpiFinal.update({
          where: { id: f.id },
          data: { publishedAt: new Date() },
        });
        await this.core.record(
          tx,
          r,
          "FINAL_PUBLISHED",
          f.id,
          { cycleId: id },
          b.reason,
        );
      }
    } else {
      if (stages.indexOf(b.action) !== oldIndex + 1)
        fail("Sikl bosqichlari ketma-ket o‘tiladi.", 409);
      stage = b.action;
      if (stage === "CLOSED" && r.actor.role !== "DIRECTOR")
        throw new ForbiddenException();
      if (stage === "REVIEW" || stage === "CLOSED") {
        if (!c.autoUpdatedAt || c.autoUpdatedAt < c.autoRequestedAt)
          fail("Avtomatik ma’lumotlar yangilanishi tugashini kuting.");
        const graph = await this.compute.graph(tx, r.actor.schoolId, id),
          results = graph.people.map((p) =>
            this.compute.compute(c.spec, p, graph),
          );
        if (
          results.some((x) => x.eligibility.state === "WAITING") ||
          results.some((x) => x.eligible && (!x.complete || x.conflicts))
        )
          fail(
            "Barcha avtomatik ma’lumotlar, qo‘lda ballar va farqli baholar yakunlansin.",
          );
        if (stage === "CLOSED") {
          if (iso(c.term.endDate) >= schoolToday())
            fail("Chorak natijasi chorak tugagach tasdiqlanadi.");
          const eligible = results
            .filter((x) => x.eligible)
            .sort(
              (a, b) =>
                b.score! - a.score! ||
                a.person.name.localeCompare(b.person.name),
            );
          let rank = 0,
            prior: number | null = null;
          for (let i = 0; i < eligible.length; i++) {
            if (prior !== eligible[i].score) rank = i + 1;
            eligible[i].rank = rank;
            prior = eligible[i].score;
          }
          await tx.kpiFinal.createMany({
            data: results.map((snapshot) => ({
              id: randomUUID(),
              schoolId: r.actor.schoolId,
              cycleId: id,
              staffId: snapshot.person.id,
              revision: c.revision + 1,
              snapshot: json(snapshot),
              score: snapshot.score,
              approvedById: r.actor.id,
            })),
          });
        }
      }
    }
    const row = await tx.kpiCycle.update({
      where: { id, version: b.version },
      data: {
        stage,
        version: { increment: 1 },
        ...(b.action === "CLOSED" ? { revision: { increment: 1 } } : {}),
        ...(b.action === "PUBLISH"
          ? { publishedAt: new Date() }
          : b.action === "REOPEN"
            ? {
                publishedAt: null,
                deadline: dateOnly(nextDate(schoolToday(), 5)),
                autoRequestedAt: new Date(),
              }
            : {}),
        ...(stage === "COLLECTING" ? { autoRequestedAt: new Date() } : {}),
      },
    });
    await this.core.record(
      tx,
      r,
      b.action === "CLOSED"
        ? "CLOSED"
        : b.action === "REOPEN"
          ? "REOPENED"
          : b.action === "PUBLISH"
            ? "PUBLISHED"
            : "STAGE_CHANGED",
      id,
      {
        from: c.stage,
        to: stage,
        revision: row.revision,
        published: !!row.publishedAt,
      },
      b.reason,
    );
    return { version: row.version, stage: row.stage };
  }
  finalize(r: AuthRequest, id: string, b: D.KpiVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        this.core.version(c, b.version);
        const closed =
          c.stage === "CLOSED"
            ? { version: c.version }
            : await this.moveIn(tx, r, id, { ...b, action: "CLOSED" });
        return this.moveIn(tx, r, id, {
          ...b,
          version: closed.version,
          action: "PUBLISH",
        });
      },
      "director",
    );
  }
  returnToEvaluation(r: AuthRequest, id: string, b: D.KpiVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        this.core.version(c, b.version);
        if (c.stage === "CLOSED" && !c.publishedAt)
          return this.moveIn(tx, r, id, { ...b, action: "REOPEN" });
        if (c.stage !== "REVIEW") fail("Sikl yakuniy tasdiq kutmayapti.", 409);
        const correctionDeadline = dateOnly(nextDate(schoolToday(), 5));
        const next = await tx.kpiCycle.update({
          where: { id, version: b.version },
          data: {
            stage: "MANUAL",
            deadline:
              c.deadline > correctionDeadline ? c.deadline : correctionDeadline,
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "RETURNED",
          id,
          {
            from: c.stage,
            to: "MANUAL",
            deadline: next.deadline.toISOString().slice(0, 10),
          },
          b.reason,
        );
        return { version: next.version, stage: next.stage };
      },
      "director",
    );
  }
}
