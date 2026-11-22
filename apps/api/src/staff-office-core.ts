import {employeeGrant} from "./delegated-access";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { JournalService } from "./journal";
import { AuthRequest } from "./security";
import { audit } from "./audit";
export type OfficeTx = Prisma.TransactionClient;
@Injectable()
export class StaffOfficeCore {
  constructor(readonly journal: JournalService) {}
  async access(tx: OfficeTx, r: AuthRequest) {
    const g=await employeeGrant(tx,r,"staff");if(g?.scope==="ALL")return {read:true,manage:g.create||g.update||g.archive,export:g.export,director:false};
    if (r.actor.role === "DIRECTOR")
      return { read: true, manage: true, export: true, director: true };
    if (r.actor.role !== "ASSISTANT") throw new ForbiddenException();
    const [grant, person] = await Promise.all([
      tx.staffAccessPermission.findFirst({
        where: { schoolId: r.actor.schoolId, userId: r.actor.id },
      }),
      tx.staffProfile.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          employmentStatus: { not: "LEFT" },
          startDate: { lte: new Date() },
        },
        select: { id: true },
      }),
    ]);
    if (!person || !grant?.canRead) throw new ForbiddenException();
    return {
      read: true,
      manage: grant.canManage,
      export: grant.canExport,
      director: false,
    };
  }
  run<T>(
    r: AuthRequest,
    work: (tx: OfficeTx) => Promise<T>,
    mode: "read" | "manage" | "export" | "director" = "read",
    target?: string | string[],
  ) {
    return this.journal.transaction(
      r,
      async (tx) => {
        const a = await this.access(tx, r);
        if (
          (mode === "manage" && !a.manage) ||
          (mode === "export" && !a.export) ||
          (mode === "director" && !a.director)
        )
          throw new ForbiddenException();
        return work(tx);
      },
      mode === "read" || mode === "export",
      target,
    );
  }
  record(
    tx: OfficeTx,
    r: AuthRequest,
    action: string,
    id: string,
    data: unknown,
    reason?: string,
  ) {
    return audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action,
      entityId: id,
      after: JSON.parse(JSON.stringify(data)),
      ...(reason ? { reason } : {}),
    });
  }
}
