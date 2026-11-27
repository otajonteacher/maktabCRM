import { requestAction, type GrantShape, type SecurityAction } from "./security-catalog";
import type { AuthRequest } from "./security";

export const operationalPages: Record<string, readonly string[]> = {
  students: ["list", "withdrawn", "archived"],
  parents: ["directory"],
  grades: ["journal"],
  attendance: ["attendance"],
  points: ["penalty-criteria", "penalties", "reward-criteria", "rewards"],
  exams: ["list", "questions", "results"],
  staff: ["directory", "birthdays"],
  reports: ["students", "attendance", "grades", "lessons", "finance"],
  bulletin: ["messages", "announcements", "inbox"],
};

export const pagePermissionKeys = Object.entries(operationalPages).flatMap(
  ([module, pages]) => pages.flatMap(page =>
    ["read", "create", "update", "archive", "approve", "export"].map(action => `${module}.${page}.${action}`)),
);

export function validPagePermissions(module: string, values: unknown): values is string[] {
  return Object.hasOwn(operationalPages, module) && Array.isArray(values) && values.every(key =>
    typeof key === "string" && key.startsWith(module + ".") &&
    pagePermissionKeys.includes(key) &&
    values.includes(key.slice(0, key.lastIndexOf(".")) + ".read"),
  );
}

export function storedPagePermissions(module: string, value: unknown): string[] | null {
  return value == null ? null : validPagePermissions(module, value) ? value : [];
}

export function pageAllowed(grant: GrantShape | undefined, page: string, action: SecurityAction = "read") {
  if (grant?.pagePermissions == null) return true;
  const prefix = grant.module + "." + page + ".";
  return grant.read && grant[action] &&
    grant.pagePermissions.includes(prefix + "read") &&
    grant.pagePermissions.includes(prefix + action);
}

export function operationalGrant(r: AuthRequest, module: string) {
  return r.actor.role === "DIRECTOR" ? undefined : r.permissions?.find(g => g.module === module);
}

export function allowedOperationalPage(r: AuthRequest, module: string, page: string, action?: SecurityAction) {
  return pageAllowed(operationalGrant(r, module), page, action);
}

export function operationalAction(r: AuthRequest) {
  const path = (r.path ?? "").toLowerCase().replace(/^\/api(?=\/|$)/, "").replace(/\/+$/, "");
  const method = r.method ?? "GET";
  if (!["GET", "HEAD"].includes(method)) {
    if (/^\/bulletin\/posts\/[a-f0-9-]+\/(?:approve|reject)$/.test(path)) return "approve";
    if (path === "/discipline/criteria") return r.body?.id ? "update" : "create";
    if (/^\/discipline\/records\/[a-f0-9-]+\/change$/.test(path)) {
      if (["APPROVE", "KEEP", "CHANGE", "CANCEL"].includes(String(r.body?.action))) return "approve";
      if (r.body?.action === "VOID") return "archive";
    }
  }
  return requestAction(path, method === "HEAD" ? "GET" : method, r.body);
}

export function studentStatusPage(status?: string) {
  return status === "WITHDRAWN" ? "withdrawn"
    : ["READY", "PAUSED", "GRADUATED"].includes(status ?? "") ? "archived" : "list";
}

export function bulletinKindPage(kind: unknown) {
  return kind === "ANNOUNCEMENT" ? "announcements" : "messages";
}

export function pointKindPage(kind: unknown, criteria = false) {
  return kind === "REWARD" ? criteria ? "reward-criteria" : "rewards"
    : criteria ? "penalty-criteria" : "penalties";
}

export function operationalModule(path: string) {
  if (/^\/(?:group-directory|level-groups|groups|class-groups|imports\/students)(?:\/|$)/.test(path))
    return "students";
  if (/^\/(?:imports\/(?:staff|teachers)|staff-import)(?:\/|$)/.test(path)) return "staff";
  if (/^\/(?:journal-workspace|teacher\/quarters)(?:\/|$)/.test(path)) return "grades";
  return undefined;
}

const uuid = "[a-f0-9-]{36}";
const recordPath = new RegExp("^" + uuid + "(?:/|$)");

export function operationalRequestAllowed(
  r: AuthRequest, module: string | null, path: string, action: SecurityAction,
) {
  if (!module) return true;
  const grant = operationalGrant(r, module);
  if (grant?.pagePermissions == null) return true;
  const allowed = (page: string, use = action) => pageAllowed(grant, page, use);
  const any = (pages: readonly string[], use = action) => pages.some(page => allowed(page, use));
  const read = r.method === "GET" || r.method === "HEAD";
  const body = r.body ?? {};
  const q = r.query ?? {};
  const input = read ? q : body;
  if (module === "students") {
    if (path === "/students/summary" || path === "/students" && read)
      return operationalPages.students.every(page => allowed(page, "read"));
    if (/^\/students\/directory(?:\/search|\/export)?$/.test(path)) {
      const page = input.view === "WITHDRAWN" ? "withdrawn" : input.view === "LEGACY" ? "archived" : "list";
      if (path.endsWith("/export")) return allowed("list", "export") &&
        (!body.includeWithdrawn || allowed("withdrawn", "export"));
      return (!input.status || page === studentStatusPage(String(input.status))) && allowed(page);
    }
    if (/^\/students\/(?:directory\/contacts|managed)$/.test(path) || /^\/imports\/students(?:\/|$)/.test(path))
      return allowed("list");
    if (path === "/students/export") return operationalPages.students.every(page => allowed(page, "export"));
    if (path === "/students") return allowed("list");
    if (new RegExp("^/students/(?:directory/)?" + uuid + "(?:/|$)").test(path))
      return any(operationalPages.students); // The persisted status is checked by the student service.
    return false;
  }
  if (module === "parents") return /^\/(?:parents|guardians)(?:\/|$)/.test(path) && allowed("directory");
  if (module === "attendance") return /^\/(?:attendance|student-excuses)(?:\/|$)/.test(path) && allowed("attendance");
  if (module === "grades")
    return /^\/(?:journal|journal-workspace|level-class-journal|teacher\/quarters)(?:\/|$)/.test(path) && allowed("journal");
  if (module === "staff") {
    if (path === "/staff/hub" && read)
      return allowed(q.tab === "birthdays" ? "birthdays" : "directory", "read");
    return !/^\/staff\/(?:office|hub|me)(?:\/|$)/.test(path) && allowed("directory");
  }
  if (module === "exams") {
    const resource = path.replace(/^\/(?:exam-studio|exams)\/?/, "");
    if (resource === "catalog") return any(operationalPages.exams, "read");
    if (resource === "bank-policy") return false;
    if (/^(?:bank|questions|topics|similar)(?:\/|$)/.test(resource)) return allowed("questions");
    if (resource === "results/export") return allowed("results", "export");
    if (resource === "list" || !resource && read)
      return allowed(q.tab === "RESULTS" || q.publishedOnly === "true" ? "results" : "list", "read");
    if (recordPath.test(resource)) {
      if (resource.endsWith("/export")) return allowed(String(body.kind).startsWith("RESULTS_") ? "results" : "questions", "export");
      if (/\/(?:grade|score|retake)(?:\/|$)/.test(resource)) return allowed("results", read ? "read" : "update");
      if (/\/variants(?:\/|$)/.test(resource)) return allowed("list") && allowed("questions", "read");
      return read ? any(["list", "results"], "read") : allowed("list");
    }
    if (resource.startsWith("attempts/")) return allowed("results");
    return allowed("list");
  }
  if (module === "reports") {
    if (/\/(?:saved|shares|exports)(?:\/|$)/.test(path) && !input.section)
      return any(operationalPages.reports, "read"); // Stored scopes are checked by the report service.
    if (input.section == null || input.section === "overview")
      return path.endsWith("/catalog") ? any(operationalPages.reports, "read")
        : operationalPages.reports.every(page => allowed(page));
    const use = action === "export" ? action : path.endsWith("/action-send") ? "create" : "read";
    return allowed(String(input.section), use);
  }
  if (module === "bulletin") {
    if (/^\/bulletin\/(?:settings|rules|permissions)(?:\/|$)/.test(path)) return false;
    if (/^\/(?:bulletin|community)\/(?:inbox|preferences|banner)(?:\/|$)/.test(path))
      return allowed("inbox", "read");
    if (/^\/(?:bulletin|community)\/(?:access|branding)$/.test(path))
      return any(operationalPages.bulletin, "read");
    if (/^\/(?:community|communications)(?:\/|$)/.test(path)) return false;
    if (input.kind === "MESSAGE" || input.kind === "ANNOUNCEMENT")
      return allowed(bulletinKindPage(input.kind));
    if (/^\/bulletin\/attachments\//.test(path) && read)
      return any(operationalPages.bulletin, "read");
    if (/^\/bulletin\/posts\//.test(path))
      return any(["messages", "announcements"]); // BulletinPosts.target checks the actual kind.
    if (/^\/bulletin\/(?:data|export|preview|posts)$/.test(path))
      return false;
    return any(["messages", "announcements"]);
  }
  if (module === "points") {
    if (path === "/discipline/settings") return false;
    if (/^\/discipline\/(?:meta|lessons)$/.test(path)) return any(operationalPages.points, "read");
    const criteria = /criteria|\/import(?:\/|$)/.test(path);
    const key = input.kind ?? q.kind;
    if (key === "REWARD" || key === "PENALTY") return allowed(pointKindPage(key, criteria));
    if (/^\/discipline\/records(?:\/|$)/.test(path))
      return any(["penalties", "rewards"]); // Record targets and mixed result sets are checked in Discipline.
    return operationalPages.points.every(page => allowed(page));
  }
  return false;
}
