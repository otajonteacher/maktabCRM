import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { Database } from "./database";
import { SmsProvider } from "./sms-provider";
import { audit } from "./audit";
import { digest } from "./crypto";
import { disciplinePhone, disciplineSmsText } from "./discipline-sms-rules";
@Injectable()
export class DisciplineSms implements OnModuleInit, OnModuleDestroy {
  constructor(
    readonly db: Database,
    readonly sms: SmsProvider,
  ) {}
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.once().catch(() => {}), 1000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async once() {
    if (this.busy || !this.sms.ready()) return;
    this.busy = true;
    try {
      const job = await this.db.$transaction(async (tx) => {
        const candidates = await tx.$queryRaw<
          { id: string; schoolId: string }[]
        >`SELECT id,"schoolId" FROM "DisciplineNotice" WHERE state='QUEUED' ORDER BY "createdAt",id LIMIT 1`;
        if (!candidates.length) return null;
        const candidate = candidates[0];
        await tx.$queryRaw`SELECT id FROM "School" WHERE id=${candidate.schoolId} FOR UPDATE`;
        const n = await tx.disciplineNotice.findFirst({
          where: {
            id: candidate.id,
            schoolId: candidate.schoolId,
            state: "QUEUED",
          },
        });
        if (!n) return null;
        const [managed]=await tx.$queryRaw<{allowed:boolean}[]>`SELECT bulletin_legacy_notice_allowed(${n.schoolId},'POINT',${n.createdAt}) AND bulletin_preference_allowed(${n.schoolId},${n.userId}::uuid,'DISCIPLINE','SMS',false) AS allowed`;if(!managed.allowed){await tx.disciplineNotice.update({where:{id:n.id},data:{state:'SKIPPED'}});await audit(tx,{actorId:null,actorName:'Axborotnoma',actorRole:'SYSTEM',action:'DISCIPLINE_NOTICE_SKIPPED',entityId:n.id,after:{reason:'BULLETIN_POLICY'}});return null;}

        const [point, actor, pref, user] = await Promise.all([
          tx.studentPoint.findFirst({
            where: { id: n.pointId, schoolId: n.schoolId },
          }),
          n.actorId
            ? tx.user.findFirst({
                where: { id: n.actorId, schoolId: n.schoolId },
                select: { active: true, securityVersion: true },
              })
            : null,
          tx.disciplinePreference.findUnique({
            where: {
              schoolId_userId: { schoolId: n.schoolId, userId: n.userId },
            },
          }),
          tx.user.findFirst({
            where: { id: n.userId, schoolId: n.schoolId, active: true },
            select: { role: true },
          }),
        ]);
        const link =
          point && user?.role === "PARENT"
            ? await tx.studentGuardian.findFirst({
                where: {
                  schoolId: n.schoolId,
                  studentId: point.studentId,
                  notifications: true, cabinetAccess: true,
                  validFrom: { lte: new Date() },
                  OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
                  guardian: {
                    userId: n.userId,
                    active: true,
                    cabinetBlocked: false,
                    deletedAt: null,
                    mergedIntoId: null,
                  },
                },
                select: { guardian: { select: { phone: true } } },
              })
            : null;
        const phone = link ? disciplinePhone(link.guardian.phone) : "";
        const valid =
          point &&
          !point.voidedAt &&
          ["APPROVED", "REVIEW"].includes(point.status) &&
          actor?.active &&
          actor.securityVersion === n.securityVersion &&
          pref?.enabled !== false &&
          phone &&
          digest("discipline-phone:" + phone) === n.phoneHash &&
          Date.now() - n.createdAt.getTime() < 86400000;
        await tx.disciplineNotice.update({
          where: { id: n.id },
          data: {
            state: valid ? "SENDING" : "SKIPPED",
            attemptedAt: new Date(),
          },
        });
        await audit(tx, {
          actorId: null,
          actorName: "Intizom SMS navbati",
          actorRole: "SYSTEM",
          action: "DISCIPLINE_SMS_CLAIMED",
          entityId: n.id,
          after: { state: valid ? "SENDING" : "SKIPPED", pointId: n.pointId },
        });
        return valid
          ? { id: n.id, phone, text: 'MaktabCRM: yangi xabar bor. Tafsilotlar uchun kabinetga kiring.' }
          : null;
      });
      if (!job) return;
      const result = await this.sms.send(job.phone, job.text);
      await this.db.$transaction(async (tx) => {
        const row = await tx.disciplineNotice.updateMany({
          where: { id: job.id, state: "SENDING" },
          data: { state: result.state, providerId: result.id || null },
        });
        if (row.count)
          await audit(tx, {
            actorId: null,
            actorName: "Intizom SMS navbati",
            actorRole: "SYSTEM",
            action: "DISCIPLINE_SMS_RESULT",
            entityId: job.id,
            after: { state: result.state },
          });
      });
      return result.state;
    } finally {
      this.busy = false;
    }
  }
}
