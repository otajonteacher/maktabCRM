import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  HttpException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { JournalService } from "./journal";
import { Database } from "./database";
import type { AuthRequest } from "./security";
import { audit } from "./audit";
import {
  baseline,
  defaultSecurityPolicy,
  securityRoles,
  GrantShape,
} from "./security-catalog";
export type SecurityTx = Prisma.TransactionClient;
import { SecurityError, securityAccess } from "./security-policy";
export {
  SecurityError,
  securityAccess,
  securityRoleOf,
  securityPolicy,
  sessionIdleMs,
} from "./security-policy";
@Injectable()
export class SecurityCore {
  constructor(
    readonly db: Database,
    readonly journal: JournalService,
  ) {}
  async context(tx: SecurityTx, r: AuthRequest) {
    await tx.$queryRaw`SELECT set_config('TimeZone','UTC',true),set_config('app.security_actor',${r.actor.id},true),set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
  }
  run<T>(
    r: AuthRequest,
    work: (
      tx: SecurityTx,
      a: Awaited<ReturnType<typeof securityAccess>>,
    ) => Promise<T>,
    mode: "read" | "manage" | "director" | "review" | "personal" = "read",
    targets?: string[],
  ) {
    return this.journal.transaction(
      r,
      async (tx) => {
        await this.context(tx, r);
        const a = await securityAccess(tx, r.actor);
        if (
          (mode === "director" && !a.director) ||
          (mode === "manage" && !a.manage) ||
          (mode === "review" && !a.director && !a.deputy && !a.admin) ||
          (mode === "read" && !a.manage && !a.auditor && !a.deputy)
        )
          throw new ForbiddenException();
        return work(tx, a);
      },
      false,
      targets,
    );
  }
  async record(
    tx: SecurityTx,
    r: AuthRequest,
    action: string,
    id: string,
    after: unknown,
    reason?: string,
    before?: unknown,
  ) {
    return audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action: action.startsWith("SECURITY_") ? action : "SECURITY_" + action,
      entityId: id,
      after: JSON.parse(JSON.stringify(after)),
      ...(before === undefined
        ? {}
        : { before: JSON.parse(JSON.stringify(before)) }),
      ...(reason ? { reason } : {}),
    });
  }
  async ensure(tx: SecurityTx, r: AuthRequest) {
    for (const [key, [name, mfa]] of Object.entries(securityRoles)) {
      if (
        await tx.securityRole.findUnique({
          where: { schoolId_key: { schoolId: r.actor.schoolId, key } },
        })
      )
        continue;
      const id = randomUUID();
      await tx.securityRole.create({
        data: {
          id,
          schoolId: r.actor.schoolId,
          key,
          name,
          base: key,
          system: true,
          readOnly: ["AUDITOR", "PARENT", "STUDENT"].includes(key),
          mfa,
        },
      });
      await this.record(tx, r, "ROLE_CREATED", id, { key, system: true });
    }
  }
  async target(tx: SecurityTx, r: AuthRequest, id: string) {
    const u = await tx.user.findFirst({
      where: { schoolId: r.actor.schoolId, id },
      select: {
        id: true,
        name: true,
        login: true,
        role: true,
        active: true,
        securityVersion: true,
        mustChangePassword: true,
        createdAt: true,
        staff: {
          select: {
            id: true,
            phone: true,
            staffType: true,
            kind: true,
            employmentStatus: true,
            active: true,
          },
        },
        guardian: { select: { id: true, phone: true, active: true } },
        student: { select: { id: true, studentNo: true, status: true } },
      },
    });
    if (!u) throw new NotFoundException();
    return u;
  }
  async change(
    tx: SecurityTx,
    r: AuthRequest,
    kind: string,
    targetId: string,
    payload: unknown,
    reason: string,
  ) {
    if (
      (await tx.securityChange.count({
        where: {
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          state: "PENDING",
          expiresAt: { gt: new Date() },
        },
      })) >= 50
    )
      throw new SecurityError(
        "Kutilayotgan so‘rovlar soni chegaraga yetdi.",
        429,
      );
    const same = await tx.securityChange.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        ownerId: r.actor.id,
        ownerVersion: r.actor.securityVersion,
        kind,
        targetId,
        reason,
        state: "PENDING",
        expiresAt: { gt: new Date() },
        payload: { equals: payload as Prisma.InputJsonValue },
      },
    });
    if (same)
      return {
        id: same.id,
        state: "PENDING",
        message: "Ikkinchi vakolatli shaxs tasdig‘i kutilmoqda.",
      };
    const row = await tx.securityChange.create({
      data: {
        schoolId: r.actor.schoolId,
        ownerId: r.actor.id,
        ownerVersion: r.actor.securityVersion,
        kind,
        targetId,
        payload: payload as Prisma.InputJsonValue,
        reason,
        expiresAt: new Date(Date.now() + 7 * 86400000),
      },
    });
    await this.record(
      tx,
      r,
      "CHANGE_REQUESTED",
      row.id,
      { kind, targetId },
      reason,
    );
    return {
      id: row.id,
      state: "PENDING",
      message: "Ikkinchi vakolatli shaxs tasdig‘i kutilmoqda.",
    };
  }
}
