import type { SecurityAction } from "./security-catalog";

const id = "[a-f0-9-]{36}";
const actions: Record<string, readonly SecurityAction[]> = {
  students: ["read", "create", "update"],
  parents: ["read", "create", "update"],
  grades: ["read"],
  attendance: ["read"],
  points: ["read", "create", "update"],
  exams: ["read", "create", "update"],
  staff: ["read", "create", "update"],
  reports: ["read"],
  bulletin: ["read", "create", "update"],
  accounts: ["read", "create", "update"],
  audit: ["read"],
};

export function technicalAdminActions(module: string) {
  return actions[module] ?? [];
}

export function technicalAdminRequest(
  path: string,
  method: string,
  body?: Record<string, unknown>,
  query?: Record<string, unknown>,
) {
  path = path.replace(/^\/api(?=\/|$)/i, "").replace(/\/+$/, "").toLowerCase();
  if ([body?.section, query?.section, body?.category, query?.category, body?.kind, query?.kind, body?.family].some(
    (value) => typeof value === "string" && /finance|payroll|expense|salary|payment|debt/i.test(value),
  )) return false;

  if (path === "/dashboard/widgets" && !["education", "hr"].includes(String(query?.section))) return false;
  if (method === "GET") {
    return [
      /^\/(?:auth\/(?:me|security)|school\/(?:brand|identity(?:\/logo)?)|branding(?:\/[^/]+)?)$/,
      /^\/dashboard\/(?:summary|widgets|ranking|points|readiness)$/,
      /^\/security-studio\/(?:access|activity|login-history|users|staff|sessions|audit)$/,
      new RegExp(`^/security-studio/(?:users|audit)/${id}$`),
      /^\/(?:academic\/(?:subjects|rooms|years|terms|classes|summary)|settings\/years)(?:\/page|\/catalog)?$/,
      /^\/(?:students|staff)(?:\/(?:summary|directory|metadata|meta|list|catalog|birthdays(?:\/today)?))?$/,
      new RegExp(`^/(?:students|staff(?:/hub)?|parents)/${id}(?:/photo)?$`),
      /^\/staff\/(?:hub|office\/own)$/,
      /^\/parents\/meta$/,
      /^\/students\/directory\/contacts$/,
      /^\/journal\/(?:catalog|grid|results|review|policies|policies\/guide)$/,
      new RegExp(`^/journal/lessons/${id}(?:/history)?$`),
      /^\/(?:attendance|substitutions|timetable)\/(?:access|meta|school|month|day)$/,
      /^\/(?:exams|exam-studio|groups|group-directory|level-groups|discipline|student-points)(?:\/|$)/,
      /^\/reports\/(?:studio\/)?(?:catalog|data)$/,
      /^\/community\/(?:branding|access|inbox)$/,
      /^\/bulletin\/(?:access|context|catalog|data|inbox|banner)$/,
      new RegExp(`^/bulletin/posts/${id}$`),
      /^\/kpi\/studio\/(?:meta|cycles|reminders)$/,
      new RegExp(`^/kpi/studio/cycles/${id}(?:/matrix|/review)?$`),
      /^\/staff-logins$/,
      new RegExp(`^/staff-logins/packages/${id}(?:/pdf)?$`),
    ].some((pattern) => pattern.test(path)) &&
      !/(?:export|download|attachments|budget|payroll|salary|finance|receipts?|contracts?|private)/i.test(path);
  }
  if (path.startsWith("/exams") || path.startsWith("/exam-studio")) {
    if (body?.publishNow === true) return false;
    if (body?.status !== undefined && !["DRAFT", "PLANNED", "REVIEW"].includes(String(body.status))) return false;
  }
  if (path.startsWith("/bulletin/") &&
    (body?.sms === true || (body?.channel !== undefined && body.channel !== "PLATFORM"))) return false;
  if (method === "PATCH") return [
    new RegExp(`^/(?:students/directory|parents|exams|exam-studio|exams/questions|groups(?:/schemes)?|academic/classes)/${id}$`),
    new RegExp(`^/staff/${id}/managed$`),
  ].some((pattern) => pattern.test(path));
  if (method !== "POST") return false;
  if (/^\/kpi\/studio\/cycles\/[a-f0-9-]{36}\/stage$/.test(path) && !["COLLECTING","MANUAL","REVIEW"].includes(String(body?.action))) return false;
  if (path === "/security-studio/invites") return body?.type === "STUDENT" || body?.type === "GUARDIAN";
  if (path === "/parents" && (body?.openCabinet === true ||
    (Array.isArray(body?.children) && body.children.some(child => child?.contractOwner)))) return false;
  return [
    /^\/auth\/(?:logout|password|mfa\/(?:setup|enable|recovery))$/,
    /^\/security-studio\/proof$/,
    new RegExp(`^/security-studio/users/${id}/(?:state|sessions/revoke)$`),
    /^\/staff-logins\/(?:preview|create)$/,
    new RegExp(`^/staff-logins/users/${id}/reset$`),
    /^\/(?:staff\/managed|academic\/classes)$/,
    /^\/kpi\/studio\/(?:templates|templates\/starters|simulate|cycles)$/,
    new RegExp(`^/kpi/studio/cycles/${id}/stage$`),
    new RegExp(`^/kpi/studio/templates/${id}(?:/copy)?$`),
    new RegExp(`^/kpi/studio/cycles/${id}/(?:assignments|ratings|refresh)$`),
    new RegExp(`^/kpi/studio/reminders/${id}/read$`),
    /^\/bulletin\/(?:preview|contacts|inbox\/read-all)$/,
    new RegExp(`^/bulletin/(?:posts/${id}/(?:preview|edit)|inbox/${id}/(?:seen|read|ack))$`),
    /^\/(?:students\/directory(?:\/search)?|parents(?:\/(?:search|lookup-phone|pupils))?)$/,
    /^\/journal(?:\/workspace|-workspace)\/(?:class|class-subject)$/,
    /^\/attendance\/(?:meta|day|lesson|school|month|excuses)$/,
    new RegExp(`^/parents/${id}/children$`),
    /^\/substitutions\/(?:day|report)$/,
    /^\/timetable\/(?:assignments|meta|board|preview|save|reset|auto)$/,
    /^\/(?:exams(?:\/questions)?|exam-studio\/(?:questions\/batch|topics|preview|create|similar))$/,
    new RegExp(`^/exams/${id}/(?:variants|preview)$`),
    /^\/groups(?:\/(?:schemes(?:\/defaults)?|plans))?$/,
    /^\/group-directory\/search$/,
    new RegExp(`^/group-directory/${id}/(?:board|detail|history|schedule)$`),
    new RegExp(`^/groups/${id}/(?:teacher|members(?:/move|/end)?)$`),
    /^\/discipline\/(?:criteria|records|records\/search)$/,
    /^\/bulletin\/(?:posts|audience\/preview)$/,
    new RegExp(`^/bulletin/posts/${id}/submit$`),
    /^\/reports\/(?:data|studio\/(?:data|query))$/,
  ].some((pattern) => pattern.test(path));
}
