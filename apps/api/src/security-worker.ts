import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { Database } from "./database";
import { audit } from "./audit";
import { auditHash, digest, canonical } from "./crypto";
@Injectable()
export class SecurityWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  constructor(readonly db: Database) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.tick().catch(() => {}), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const day = new Intl.DateTimeFormat("sv-SE", {
          timeZone: "Asia/Tashkent",
        }).format(new Date()),
        schools = await this.db.school.findMany({ select: { id: true } });
      for (const school of schools)
        await this.db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT set_config('TimeZone','UTC',true),set_config('app.security_worker','1',true),set_config('app.security_school',${school.id},true)`;
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(781452302)`;
            await tx.parentCredentialPackage.updateMany({where:{schoolId:school.id,expiresAt:{lte:new Date()},encrypted:{not:null}},data:{encrypted:null}});
            if (
              await tx.securityCheckpoint.findUnique({
                where: { schoolId_day: { schoolId: school.id, day } },
              })
            )
              return;
            const last = await tx.auditEvent.findFirst({
              orderBy: { sequence: "desc" },
              select: { sequence: true },
            });
            let sequence = 0n,
              previous = "GENESIS",
              valid = true;
            while (sequence < (last?.sequence ?? 0n)) {
              const rows = await tx.auditEvent.findMany({
                where: { sequence: { gt: sequence, lte: last!.sequence } },
                orderBy: { sequence: "asc" },
                take: 500,
              });
              if (!rows.length) {
                valid = false;
                break;
              }
              for (const { sequence: next, hash, createdAt, ...row } of rows) {
                if (
                  row.previousHash !== previous ||
                  auditHash({ ...row, createdAt: createdAt.toISOString() }) !==
                    hash
                ) {
                  valid = false;
                  break;
                }
                previous = hash;
                sequence = next;
              }
              if (!valid) break;
            }
            if (!valid) {
              const key = "AUDIT_INTEGRITY:" + school.id + ":" + day;
              if (!(await tx.securityAlert.findUnique({ where: { key } }))) {
                const alert = await tx.securityAlert.create({
                  data: {
                    schoolId: school.id,
                    key,
                    kind: "AUDIT_INTEGRITY",
                    severity: "HIGH",
                    summary: "Audit zanjiri tekshiruvidan o‘tmadi",
                    evidence: { code: "AUDIT_CHAIN_MISMATCH" },
                  },
                });
                await audit(tx, {
                  actorId: null,
                  actorName: "Audit tekshiruvi",
                  actorRole: "SYSTEM",
                  action: "SECURITY_CHECKPOINT_FAILED",
                  entityId: alert.id,
                  after: { schoolId: school.id, code: "AUDIT_CHAIN_MISMATCH" },
                });
              }
              return;
            }
            const data = {
                schoolId: school.id,
                day,
                sequence: sequence.toString(),
                hash: previous,
              },
              row = await tx.securityCheckpoint.create({
                data: {
                  ...data,
                  sequence,
                  signature: digest("security-checkpoint:" + canonical(data)),
                },
              });
            await audit(tx, {
              actorId: null,
              actorName: "Audit tekshiruvi",
              actorRole: "SYSTEM",
              action: "SECURITY_CHECKPOINT_CREATED",
              entityId: row.id,
              after: {
                schoolId: school.id,
                day,
                sequence: sequence.toString(),
              },
            });
          },
          { maxWait: 5000, timeout: 60000 },
        );
    } finally {
      this.busy = false;
    }
  }
}
