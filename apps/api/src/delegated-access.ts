import { scopedFinanceAction } from "./finance-page-permissions";
import { effectiveGrant, roleGrants } from "./employee-permission-policy";
import { Prisma } from "@prisma/client";
import { AuthRequest } from "./security";

import { securityExportPath } from "./security-enforcement";
import {
  baseline,
  ceiling,
  GrantShape,
  requestAction,
  securityActions,
  SecurityAction,
  SecurityModule,
} from "./security-catalog";
// Only explicit director-issued additions can broaden a native role's domain.
// Native defaults still use their original ownership, class and child checks.
export async function employeeGrant(
  tx: Prisma.TransactionClient,
  r: AuthRequest,
  module: SecurityModule,
  action: SecurityAction = currentAction(r),
) {
  if (["PARENT", "STUDENT", "DIRECTOR"].includes(r.actor.role)) return null;
  const [result] = await tx.$queryRaw<
    { data: any }[]
  >`SELECT employee_operational_grant(${r.actor.id}::uuid,${r.actor.schoolId},${module}) AS data`;
  const data = result?.data;
  if (!data) return null;
  const base = roleGrants(
    data.base,
    data.custom ? { system: false } : null,
    data.role ? [data.role] : [],
  ).find((grant) => grant.module === module)!;
  const maximum = ceiling(data.base).find((grant) => grant.module === module)!;
  const grant = effectiveGrant(base, maximum, data.personal);
  if (!grant.delegatedActions?.includes(action)) return null;
  return {
    ...grant,
    ...Object.fromEntries(
      securityActions.map((key) => [
        key,
        grant.delegatedActions!.includes(key),
      ]),
    ),
  } as GrantShape;
}
export function currentAction(r: AuthRequest) {
  return scopedFinanceAction(r) ?? requestAction(
    (r.path ?? "").replace(/^\/api/, ""),
    r.method ?? "GET",
    r.body,
    securityExportPath(r.path ?? "", r.query ?? {}),
  );
}
export function hasEmployeeGrant(
  r: AuthRequest,
  module: SecurityModule,
  action: SecurityAction = currentAction(r),
  schoolwide = true,
) {
  return (
    !["DIRECTOR", "PARENT", "STUDENT"].includes(r.actor.role) &&
    !!r.permissions?.some(
      (g) =>
        g.module === module &&
        g.delegated &&
        g.read &&
        g[action] &&
        (!schoolwide || !!g.delegatedActions?.includes(action)),
    )
  );
}
export function employeeReferenceRead(r: AuthRequest) {
  return (
    r.method === "GET" &&
    /^\/api\/academic\/(?:subjects|rooms|years|terms|classes)(?:\/page|\/catalog)?$/.test(
      r.path,
    ) &&
    ["students", "staff", "grades", "exams"].some((m) =>
      hasEmployeeGrant(r, m as SecurityModule),
    )
  );
}
