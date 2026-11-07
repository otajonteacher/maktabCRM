import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { Database } from "./database";
import { audit } from "./audit";
@Injectable()
export class DisciplineRetention implements OnModuleInit, OnModuleDestroy {
  constructor(readonly db: Database) {}
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.sweep().catch(() => {}), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async sweep() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.db.$transaction(async (tx) => {
        const jobs = await tx.disciplineImport.findMany({
          where: { expiresAt: { lt: new Date() } },
          select: { id: true },
          take: 100,
        });
        const orphan = await tx.$queryRaw<
          { id: string }[]
        >`SELECT e.id FROM "DisciplineEvidence" e WHERE e."createdAt"<NOW()-INTERVAL '24 hours' AND NOT EXISTS(SELECT 1 FROM "StudentPoint" p WHERE p."evidenceId"=e.id) LIMIT 100`;
        const removed = await tx.disciplineImport.deleteMany({
          where: { id: { in: jobs.map((x) => x.id) } },
        });
        const files = await tx.disciplineEvidence.deleteMany({
          where: { id: { in: orphan.map((x) => x.id) } },
        });
        if (removed.count || files.count)
          await audit(tx, {
            actorId: null,
            actorName: "Intizom vaqtli fayllari",
            actorRole: "SYSTEM",
            action: "DISCIPLINE_EXPIRED_DATA_REMOVED",
            entityId: "discipline-retention",
            after: { imports: removed.count, unusedFiles: files.count },
          });
      });
    } finally {
      this.busy = false;
    }
  }
}
