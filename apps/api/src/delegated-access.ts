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
  const base = baseline(data.base).find((g) => g.module === module)!,
    maximum = ceiling(data.base).find((g) => g.module === module)!,
    role = data.role,
    personal = data.personal;
  const roleExpanded =
    role?.operationalDelegation &&
    role.read &&
    ["ALL", "FINANCE"].includes(role.scope);
  const flags = Object.fromEntries(
    securityActions.map((k) => [
      k,
      !!maximum[k] &&
        !!(
          (roleExpanded && role[k]) ||
          (personal?.read &&
            ["ALL", "FINANCE"].includes(personal.scope) &&
            personal[k])
        ),
    ]),
  ) as Record<SecurityAction, boolean>;
  if (!flags.read || !flags[action]) return null;
  return {
    ...base,
    fields:{...base.fields,...(role?.fields??{})},
    ...flags,
    scope: roleExpanded ? role.scope : personal.scope,
    delegated: true,
    delegatedActions: securityActions.filter((k) => flags[k]),
  } as GrantShape;
}
export function currentAction(r: AuthRequest) {
  return requestAction(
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
