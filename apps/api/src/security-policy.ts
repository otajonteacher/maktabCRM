import { ForbiddenException, HttpException } from "@nestjs/common";
import { Database } from "./database";
import { Prisma } from "@prisma/client";
import {
  baseline,
  ceiling,
  defaultSecurityPolicy,
  securityRoles,
  GrantShape,
} from "./security-catalog";
type SecurityTx = Prisma.TransactionClient;
export class SecurityError extends HttpException {
  constructor(message: string, status = 400, code?: string, detail?: unknown) {
    super(
      { message, ...(code ? { code } : {}), ...(detail ? { detail } : {}) },
      status,
    );
  }
}
export async function securityRoleOf(
  tx: SecurityTx | Database,
  user: { id: string; role: string; schoolId: string },
) {
  if (user.role === "DIRECTOR") return "DIRECTOR";
  if (["PARENT", "STUDENT", "ACCOUNTANT"].includes(user.role)) return user.role;
  const p = await tx.staffProfile.findFirst({
    where: { schoolId: user.schoolId, userId: user.id },
    select: {
      staffType: true,
      kind: true,
      homeroomClasses: {
        where: { active: true },
        select: { id: true },
        take: 1,
      },
    },
  });
  return p?.kind === "TEACHER"
    ? p.homeroomClasses.length
      ? "HOMEROOM"
      : "TEACHER"
    : ["MMIBDO", "OIBDO"].includes(p?.staffType || "")
      ? "DEPUTY"
      : p?.staffType === "CASHIER"
        ? "CASHIER"
        : "LIMITED";
}
export async function securityPolicy(tx: SecurityTx | Database, sid: string) {
  return (
    (await tx.securityPolicy.findUnique({ where: { schoolId: sid } })) ?? {
      schoolId: sid,
      ...defaultSecurityPolicy,
      emergencyBy: null,
      emergencyReason: null,
      emergencyAt: null,
    }
  );
}
export async function sessionIdleMs(
  tx: SecurityTx | Database,
  user: { id: string; role: string; schoolId: string },
  finance = false,
) {
  const [row] = await tx.$queryRaw<
    { ms: number }[]
  >`SELECT EXTRACT(EPOCH FROM public.security_idle_interval(${user.id}::uuid,${finance}))*1000 AS ms`;
  return Number(row?.ms ?? 900000);
}
export async function loginSecurityPolicy(
  tx: SecurityTx | Database,
  id: string,
) {
  const [row] = await tx.$queryRaw<
    {
      policy: {
        role: string;
        teacherMfa: boolean;
        mfa: boolean;
        hours: number;
        emergency: boolean;
      };
    }[]
  >`SELECT public.security_login_profile(${id}::uuid) AS policy`;
  return (
    row?.policy ?? {
      role: "LIMITED",
      teacherMfa: false,
      mfa: false,
      hours: 20,
      emergency: false,
    }
  );
}
export async function securityAccess(
  tx: SecurityTx | Database,
  user: { id: string; role: string; schoolId: string },
) {
  const key = await securityRoleOf(tx, user),
    now = new Date(),
    assignments = await tx.securityAssignment.findMany({
      where: {
        schoolId: user.schoolId,
        userId: user.id,
        revokedAt: null,
        from: { lte: now },
        OR: [{ until: null }, { until: { gt: now } }],
      },
      take: 11,
    });
  if (assignments.length > 10) throw new ForbiddenException();
  const roles = assignments.length
    ? await tx.securityRole.findMany({
        where: {
          schoolId: user.schoolId,
          id: { in: assignments.map((a) => a.roleId) },
        },
      })
    : [];
  const special = roles.find((r) => ["ADMIN", "AUDITOR"].includes(r.base));
  const actual = special?.base ?? key,
    activeRole =
      roles.find((r) => r.base === actual) ??
      (await tx.securityRole.findUnique({
        where: { schoolId_key: { schoolId: user.schoolId, key: actual } },
      })),
    rows = activeRole
      ? await tx.securityGrant.findMany({
          where: { schoolId: user.schoolId, roleId: activeRole.id },
        })
      : [];
  const grants = baseline(actual).map((base) => {
    const override = rows.find((r) => r.module === base.module);
    if (!override)
      return activeRole && !activeRole.system
        ? {
            ...base,
            read: false,
            create: false,
            update: false,
            archive: false,
            approve: false,
            export: false,
            scope: "NONE",
          }
        : base;
    const maximum = ceiling(actual).find((x) => x.module === base.module)!;
    const fields =
      typeof override.fields === "object" &&
      override.fields &&
      !Array.isArray(override.fields)
        ? (override.fields as Record<string, string>)
        : base.fields;
    return {
      ...base,
      ...Object.fromEntries(
        ["read", "create", "update", "archive", "approve", "export"].map(
          (k) => [k, (maximum as any)[k] && (override as any)[k]],
        ),
      ),
      scope: override.read ? maximum.scope : "NONE",
      fields: { ...base.fields, ...fields },
    } as GrantShape;
  });
  return {
    key: actual,
    roleId: activeRole?.id ?? null,
    name:
      activeRole?.name ??
      securityRoles[actual as keyof typeof securityRoles]?.[0] ??
      actual,
    director: actual === "DIRECTOR",
    deputy: actual === "DEPUTY",
    admin: actual === "ADMIN",
    auditor:
      actual === "AUDITOR" && !!grants.find((g) => g.module === "audit")?.read,
    auditRead: !!grants.find((g) => g.module === "audit")?.read,
    manage:
      actual === "DIRECTOR" ||
      (actual === "ADMIN" &&
        !!grants.find((g) => g.module === "accounts")?.read),
    mfa:
      !!activeRole?.mfa ||
      (!["PARENT", "STUDENT"].includes(actual) &&
        !!grants.find((g) => g.module === "finance")?.read) ||
      [
        "DIRECTOR",
        "DEPUTY",
        "ACCOUNTANT",
        "CASHIER",
        "ADMIN",
        "AUDITOR",
      ].includes(actual),
    grants,
    assignments: assignments.map((a) => ({
      id: a.id,
      roleId: a.roleId,
      until: a.until,
    })),
  };
}
