import { storedPagePermissions } from "./operational-page-permissions";
import { Prisma } from "@prisma/client";
import { storedFinancePermissions } from "./finance-page-permissions";
import {
  baseline,
  ceiling,
  GrantShape,
  securityActions,
  SecurityAction,
  requestModule,
  requestAction,
} from "./security-catalog";

type RoleRow = Pick<
  Prisma.SecurityGrantGetPayload<{}>,
  "module" | SecurityAction | "fields" | "scope" | "operationalDelegation" | "financePermissions" | "pagePermissions"
>;
export type PersonalRow = Pick<
  Prisma.SecurityEmployeeGrantGetPayload<{}>,
  "module" | SecurityAction | "scope" | "deniedActions" | "financePermissions" | "pagePermissions"
>;

export function roleGrants(
  actual: string,
  activeRole: { system: boolean } | null,
  rows: RoleRow[],
): GrantShape[] {
  return baseline(actual).map((base) => {
    if (actual === "ADMIN") return base;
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
      scope: override.read
        ? ["PARENT", "STUDENT"].includes(actual)
          ? maximum.scope
          : override.scope
        : "NONE",
      delegated:
        override.operationalDelegation &&
        !["PARENT", "STUDENT", "DIRECTOR"].includes(actual),
      fields: { ...base.fields, ...fields },
      financePermissions: storedFinancePermissions(override.financePermissions),
      pagePermissions: storedPagePermissions(base.module, override.pagePermissions),
    } as GrantShape;
  });
}

export function effectiveGrant(
  base: GrantShape,
  maximum: GrantShape,
  extra?: PersonalRow,
): GrantShape {
  const grant = { ...base };
  const scopes = ["ALL", "FINANCE"];
  const hasExtra = !!extra?.read && scopes.includes(extra.scope);
  const delegated = new Set<SecurityAction>(
    base.delegated && scopes.includes(base.scope)
      ? securityActions.filter((action) => base[action])
      : [],
  );
  if (hasExtra && extra) {
    for (const action of securityActions) {
      if (!extra[action] || !maximum[action]) continue;
      grant[action] = true;
      delegated.add(action);
    }
    if (grant.scope !== "ALL") grant.scope = extra.scope;
  }
  if (grant.module === "finance")
    grant.financePermissions = storedFinancePermissions(extra?.financePermissions) ?? base.financePermissions;
  grant.pagePermissions = storedPagePermissions(base.module, extra?.pagePermissions) ?? base.pagePermissions;
  grant.deniedActions = (extra?.deniedActions ?? []).filter(
    (action): action is SecurityAction =>
      securityActions.some((candidate) => candidate === action),
  );
  for (const action of grant.deniedActions) {
    grant[action] = false;
    delegated.delete(action);
  }
  if (!grant.read) {
    for (const action of securityActions) grant[action] = false;
    grant.scope = "NONE";
    delegated.clear();
  }
  grant.delegatedActions = [...delegated];
  grant.delegated =
    delegated.size > 0 || (base.delegated === true && grant.read);
  return grant;
}

export function permissionDenied(
  grants: GrantShape[] | undefined,
  module: string | null,
  action: SecurityAction = "read",
) {
  const denied = grants?.find(
    (grant) => grant.module === module,
  )?.deniedActions;
  return !!(denied?.includes("read") || denied?.includes(action));
}

// Legacy entry points and combined views must honor personal denials too.
export function employeeRequestDenied(
  grants: GrantShape[],
  path: string,
  method: string,
  body: Record<string, unknown> | undefined,
  query: Record<string, unknown> | undefined,
  exporting: boolean,
) {
  if (!grants.some((grant) => grant.deniedActions?.length)) return false;
  // Express matches the static routes case-insensitively and accepts a trailing slash.
  path = path
    .toLowerCase()
    .replace(/^\/api(?=\/|$)/, "")
    .replace(/\/+$/, "");
  let module = requestModule(path);
  if (/^\/teacher\/quarters\/export$/.test(path)) module = "grades";
  if (
    /^\/teacher\/(?:levels|recommendations)$|^\/(?:group-directory|level-groups|groups|class-groups|imports\/(?:students|pupils))(?:\/|$)/.test(
      path,
    )
  )
    module = "students";
  if (/^\/(?:staff-import|imports\/(?:teachers|staff))(?:\/|$)/.test(path))
    module = "staff";
  let action = requestAction(path, method, body, exporting);
  if (method === "POST" && path === "/journal/lessons/open") action = "create";
  if (
    method === "POST" &&
    /\/(?:exams|exam-studio)\/[a-f0-9-]+\/transfer$/.test(path)
  )
    action = "approve";
  if (
    method === "POST" &&
    /\/(?:exams|exam-studio)\/[a-f0-9-]+\/levels$/.test(path)
  )
    action = "update";
  if (module === "exams" && method !== "GET" && method !== "HEAD") {
    const question = /^\/(?:exams|exam-studio)\/questions(?:\/([a-f0-9-]+))?$/.exec(path);
    if (question && permissionDenied(grants, "exams", question[1] ? "update" : "create")) return true;
  }
  if (permissionDenied(grants, module, action)) return true;
  if (
    path === "/teacher/quarters/export" &&
    permissionDenied(grants, "reports", "export")
  )
    return true;
  if (module === "students") {
    if (
      /(?:\/contacts|\/guardians)(?:\/|$)/.test(path) &&
      permissionDenied(grants, "parents", action)
    )
      return true;
    if (
      exporting &&
      body?.includeGuardians !== false &&
      permissionDenied(grants, "parents", "export")
    )
      return true;
    if (
      Array.isArray(body?.contacts) &&
      body.contacts.length &&
      permissionDenied(grants, "parents", action)
    )
      return true;
  }
  if (
    path === "/reports/studio/action-send" &&
    permissionDenied(grants, "bulletin", "create")
  )
    return true;
  if (
    module === "grades" &&
    Array.isArray(body?.attendance) &&
    body.attendance.length &&
    permissionDenied(grants, "attendance", "update")
  )
    return true;
  if (
    module === "grades" &&
    (/^\/journal\/lessons\/[a-f0-9-]+$/.test(path) ||
      /^\/journal-workspace\/(?:class|class-subject|class\/export)$/.test(
        path,
      ) ||
      path === "/journal/export") &&
    permissionDenied(grants, "attendance", exporting ? "export" : "read")
  )
    return true;
  if (module === "reports") {
    const section = body?.section ?? query?.section;
    const tab = body?.tab ?? query?.tab;
    if (path === "/reports/data" || path === "/reports/export") {
      if (section === "overview" || section === undefined)
        return ["students", "attendance", "grades", "finance"].some((source) =>
          permissionDenied(grants, source, action),
        );
    }
    if (
      ["students", "attendance", "grades", "finance", "lessons"].includes(
        String(section),
      ) &&
      permissionDenied(
        grants,
        section === "lessons" ? "grades" : String(section),
        action,
      )
    )
      return true;
    if (
      section === "students" &&
      tab === "parents" &&
      permissionDenied(grants, "parents", action)
    )
      return true;
    if (
      section === "grades" &&
      tab === "exams" &&
      permissionDenied(grants, "exams", action)
    )
      return true;
  }
  if (/^\/deputy\/(?:attendance|exams|risks)\/export$/.test(path)) {
    const area = path.split("/")[2];
    return permissionDenied(
      grants,
      area === "risks" ? "students" : area,
      "export",
    );
  }
  return false;
}
