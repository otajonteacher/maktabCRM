import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { Database } from "./database";
import { KpiStudioSources } from "./kpi-studio-sources";
import { KpiTemplateSpec } from "./kpi-studio-dto";
import { KpiPerson } from "./kpi-studio-rules";
import { json, CommunityTx } from "./community-core";
import { schoolClock } from "./school-clock";
import { audit } from "./audit";
@Injectable()
export class KpiStudioWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  constructor(
    readonly db: Database,
    readonly sources: KpiStudioSources,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.tick().catch(() => {}), 10000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  record(tx: CommunityTx, action: string, id: string, data: unknown) {
    return audit(tx, {
      actorId: null,
      actorName: "KPI avtomatik hisoblash",
      actorRole: "SYSTEM",
      action: "KPI_STUDIO_" + action,
      entityId: id,
      after: json(data),
    });
  }
  async calculateOne(cycleId: string, staffId: string) {
    return this.db.$transaction(
      async (tx) => {
        const initial = await tx.kpiCycle.findUnique({
          where: { id: cycleId },
        });
        if (!initial) return;
        await tx.$queryRaw`SELECT id FROM "School" WHERE id=${initial.schoolId} FOR UPDATE`;
        const c = await tx.kpiCycle.findUnique({ where: { id: cycleId } });
        if (!c || !["COLLECTING", "MANUAL", "REVIEW"].includes(c.stage)) return;
        const [template, term, p] = await Promise.all([
          tx.kpiTemplateVersion.findUniqueOrThrow({
            where: { id: c.templateVersionId },
          }),
          tx.term.findUniqueOrThrow({ where: { id: c.termId } }),
          tx.kpiParticipant.findUnique({
            where: { cycleId_staffId: { cycleId, staffId } },
          }),
        ]);
        if (!p) return;
        const person = p.person as unknown as KpiPerson,
          result = await this.sources.calculate(
            tx,
            {
              schoolId: c.schoolId,
              term,
              spec: template.spec as unknown as KpiTemplateSpec,
            },
            person,
          );
        await tx.kpiParticipant.update({
          where: { id: p.id },
          data: {
            automatic: json(result.automatic),
            eligibility: json(result.eligibility),
            autoUpdatedAt: new Date(),
            autoDay: schoolClock().date,
          },
        });
        await this.record(tx, "AUTO_CALCULATED", p.id, {
          cycleId,
          staffId,
          measures: result.automatic.length,
          eligibility: result.eligibility.state,
        });
      },
      { maxWait: 5000, timeout: 20000 },
    );
  }
  async remind(cycleId: string, evaluatorId?: string) {
    return this.db.$transaction(async (tx) => {
      const c = await tx.kpiCycle.findUnique({ where: { id: cycleId } });
      if (!c || c.stage !== "MANUAL") return 0;
      await tx.$queryRaw`SELECT id FROM "School" WHERE id=${c.schoolId} FOR UPDATE`;
      const assignments = await tx.kpiAssignment.findMany({
          where: {
            revokedAt: null,
            schoolId: c.schoolId,
            cycleId,
            ...(evaluatorId ? { evaluatorId } : {}),
          },
          select: { id: true, evaluatorId: true, staffId: true },
        }),
        ratings = await tx.kpiRating.findMany({
          where: {
            schoolId: c.schoolId,
            assignmentId: { in: assignments.map((a) => a.id) },
          },
          select: { assignmentId: true },
        }),
        people = await tx.kpiParticipant.findMany({
          where: { schoolId: c.schoolId, cycleId, excluded: false },
          select: { staffId: true, eligibility: true },
        }),
        eligible = new Set(
          people
            .filter(
              (p) => (p.eligibility as { state: string }).state === "ELIGIBLE",
            )
            .map((p) => p.staffId),
        );
      let count = 0;
      for (const userId of [
        ...new Set(
          assignments
            .filter(
              (a) =>
                eligible.has(a.staffId) &&
                !ratings.some((r) => r.assignmentId === a.id),
            )
            .map((a) => a.evaluatorId),
        ),
      ]) {
        const u = await tx.user.findFirst({
          where: {
            id: userId,
            schoolId: c.schoolId,
            active: true,
            mustChangePassword: false,
          },
          select: { role: true },
        });
        if (
          !u ||
          (u.role !== "DIRECTOR" &&
            !(await tx.communityPermission.count({
              where: {
                schoolId: c.schoolId,
                userId,
                canKpiRead: true,
                canKpiWrite: true,
              },
            })))
        )
          continue;
        const old = await tx.kpiReminder.findUnique({
          where: {
            cycleId_userId_day: { cycleId, userId, day: schoolClock().date },
          },
        });
        if (old) continue;
        const remaining = assignments.filter(
            (a) =>
              a.evaluatorId === userId &&
              eligible.has(a.staffId) &&
              !ratings.some((r) => r.assignmentId === a.id),
          ).length,
          row = await tx.kpiReminder.create({
            data: {
              schoolId: c.schoolId,
              cycleId,
              userId,
              day: schoolClock().date,
              body:
                c.title +
                ": " +
                remaining +
                " ta mezon baholanishi kutilmoqda. Muddat: " +
                c.deadline.toISOString().slice(0, 10),
            },
          });
        await this.record(tx, "REMINDER_CREATED", row.id, {
          cycleId,
          userId,
          remaining,
        });
        count++;
      }
      return count;
    });
  }
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const clock = schoolClock(),
        cycles = await this.db.kpiCycle.findMany({
          where: { stage: { in: ["COLLECTING", "MANUAL", "REVIEW"] } },
          orderBy: { createdAt: "asc" },
          take: 100,
        });
      let quota = 10;
      for (const c of cycles) {
        const explicit =
            !c.autoUpdatedAt || c.autoUpdatedAt < c.autoRequestedAt,
          night =
            c.stage !== "REVIEW" &&
            clock.minute >= 180 &&
            c.autoDay !== clock.date;
        if (
          clock.minute >= 480 &&
          clock.minute % 15 === 0 &&
          c.stage === "MANUAL"
        )
          await this.remind(c.id).catch(() => {});
        if (!explicit && !night) continue;
        const people = await this.db.kpiParticipant.findMany({
          where: {
            schoolId: c.schoolId,
            cycleId: c.id,
            OR: [
              { autoUpdatedAt: null },
              { autoUpdatedAt: { lt: c.autoRequestedAt } },
              ...(night ? [{ autoDay: { not: clock.date } }] : []),
            ],
          },
          orderBy: { id: "asc" },
          select: { staffId: true },
          take: Math.min(quota, 5),
        });
        for (const p of people) {
          await this.calculateOne(c.id, p.staffId).catch(() => {});
          quota--;
        }
        if (!people.length)
          await this.db.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM "School" WHERE id=${c.schoolId} FOR UPDATE`;
            const current = await tx.kpiCycle.findUnique({
              where: { id: c.id },
            });
            if (
              !current ||
              current.stage === "CLOSED" ||
              current.autoRequestedAt.getTime() !== c.autoRequestedAt.getTime()
            )
              return;
            await tx.kpiCycle.update({
              where: { id: c.id },
              data: { autoUpdatedAt: new Date(), autoDay: clock.date },
            });
            await this.record(tx, "AUTO_COMPLETED", c.id, { day: clock.date });
          });
        if (clock.minute >= 480) await this.remind(c.id).catch(() => {});
        if (quota <= 0) break;
      }
    } finally {
      this.busy = false;
    }
  }
}
