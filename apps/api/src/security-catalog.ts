import { technicalAdminActions } from "./technical-admin-policy";

export const securityModules = {
  students: "O‘quvchilar ro‘yxati",
  parents: "Ota-onalar",
  grades: "Baholar",
  attendance: "Davomat",
  points: "Jarima va rag‘bat",
  exams: "Imtihonlar",
  finance: "Moliya",
  staff: "Xodimlar",
  reports: "Hisobotlar",
  bulletin: "Axborotnoma",
  accounts: "Foydalanuvchilar va huquqlar",
  audit: "O‘zgarishlar jurnali",
} as const;
export type SecurityModule = keyof typeof securityModules;
export const securityActions = [
  "read",
  "create",
  "update",
  "archive",
  "approve",
  "export",
] as const;
export type SecurityAction = (typeof securityActions)[number];
export const securityRoles = {
  DIRECTOR: ["Direktor", true],
  DEPUTY: ["Zavuch", true],
  HOMEROOM: ["Sinf rahbari", false],
  TEACHER: ["O‘qituvchi", false],
  ACCOUNTANT: ["Buxgalter", true],
  CASHIER: ["Kassir", true],
  RECEPTION: ["Qabul mas’uli", false],
  ADMIN: ["Texnik administrator", true],
  AUDITOR: ["Auditor", true],
  PARENT: ["Ota-ona", false],
  STUDENT: ["O‘quvchi", false],
  LIMITED: ["Cheklangan", false],
} as const;
export const securityFields = {
  guardianPhone: "Ota-ona telefoni",
  address: "Manzil",
  document: "Hujjat raqami",
  birthDate: "Tug‘ilgan sana",
  grade: "Baho",
  health: "Salomatlik izohi",
  debt: "Qarz summasi",
  salary: "Ish haqi",
  staffPhone: "Xodim telefoni",
} as const;
export type GrantShape = {
  module: string;
  read: boolean;
  create: boolean;
  update: boolean;
  archive: boolean;
  approve: boolean;
  export: boolean;
  scope: string;
  fields: Record<string, string>;
  delegated?: boolean;
  delegatedActions?: SecurityAction[];
  deniedActions?: SecurityAction[];
  financePermissions?: string[] | null;
  pagePermissions?: string[] | null;
};
export function baseline(role: string): GrantShape[] {
  return Object.keys(securityModules).map((module) => {
    const row: GrantShape = {
      module,
      read: false,
      create: false,
      update: false,
      archive: false,
      approve: false,
      export: false,
      scope: "NONE",
      fields: {},
    };
    if (role === "ADMIN") {
      const allowed = technicalAdminActions(module);
      for (const action of allowed) row[action] = true;
      if (row.read) row.scope = "ALL";
      row.delegated = employeeModules.includes(module as (typeof employeeModules)[number]) && row.read;
    } else if (role === "DIRECTOR")
      Object.assign(row, {
        read: true,
        create: module !== "audit",
        update: module !== "audit",
        archive: !["audit", "grades", "attendance", "finance"].includes(module),
        approve: module !== "audit",
        export: true,
        scope: "ALL",
      });
    else if (
      role === "DEPUTY" &&
      [
        "students",
        "parents",
        "grades",
        "attendance",
        "points",
        "exams",
        "reports",
        "bulletin",
      ].includes(module)
    )
      Object.assign(row, {
        read: true,
        create: ["attendance", "points", "exams", "bulletin"].includes(module),
        update: ["attendance", "points", "exams", "bulletin"].includes(module),
        approve: ["exams", "bulletin"].includes(module),
        export: ["students", "reports"].includes(module),
        scope: "ALL",
      });
    else if (
      ["TEACHER", "HOMEROOM"].includes(role) &&
      [
        "students",
        "grades",
        "attendance",
        "points",
        "exams",
        "reports",
        "bulletin",
        "staff",
      ].includes(module)
    )
      Object.assign(row, {
        read: true,
        create: ["grades", "attendance", "points", "bulletin"].includes(module),
        update: ["grades", "attendance", "points"].includes(module),
        scope: module === "staff" ? "OWN" : "ASSIGNED",
      });
    else if (
      role === "ACCOUNTANT" &&
      [
        "students",
        "parents",
        "finance",
        "reports",
        "bulletin",
        "staff",
      ].includes(module)
    )
      Object.assign(row, {
        read: true,
        create: ["finance", "bulletin"].includes(module),
        update: module === "finance",
        export: ["finance", "reports"].includes(module),
        scope: module === "staff" ? "OWN" : "FINANCE",
      });
    else if (
      role === "CASHIER" &&
      ["students", "finance", "reports", "staff"].includes(module)
    )
      Object.assign(row, {
        read: true,
        create: module === "finance",
        scope: module === "staff" ? "OWN" : "OWN_CASH",
      });
    else if (role === "HOMEROOM" && module === "parents")
      Object.assign(row, { read: true, scope: "ASSIGNED" });
    else if (role === "LIMITED" && module === "staff")
      Object.assign(row, { read: true, scope: "OWN" });
    else if (role === "RECEPTION" && module === "students")
      Object.assign(row, {
        read: true,
        create: true,
        update: true,
        scope: "ASSIGNED",
      });
    else if (role === "AUDITOR" && module === "audit")
      Object.assign(row, { read: true, scope: "SECURITY" });
    else if (
      ["PARENT", "STUDENT"].includes(role) &&
      [
        "grades",
        "attendance",
        "points",
        "exams",
        "finance",
        "bulletin",
        "reports",
      ].includes(module)
    )
      Object.assign(row, {
        read: true,
        scope: role === "PARENT" ? "CHILDREN" : "OWN",
      });
    if (
      [
        "DIRECTOR",
        "DEPUTY",
        "HOMEROOM",
        "TEACHER",
        "PARENT",
        "STUDENT",
      ].includes(role)
    )
      row.fields.grade = "VISIBLE";
    row.fields.guardianPhone =
      role === "DEPUTY"
        ? "MASKED"
        : ["DIRECTOR", "HOMEROOM", "ACCOUNTANT"].includes(role)
          ? "MASKED"
          : "HIDDEN";
    for (const key of [
      "address",
      "document",
      "birthDate",
      "health",
      "debt",
      "salary",
      "staffPhone",
    ])
      row.fields[key] = ["debt", "salary"].includes(key)
        ? ["DIRECTOR", "ACCOUNTANT"].includes(role) ||
          (key === "debt" && role === "PARENT")
          ? "VISIBLE"
          : "HIDDEN"
        : ["DIRECTOR", "DEPUTY"].includes(role)
          ? "MASKED"
          : "HIDDEN";
    if (role === "DIRECTOR") {
      row.fields.address = "VISIBLE";
      row.fields.birthDate = "VISIBLE";
    }
    if (role === "DEPUTY" || role === "HOMEROOM")
      row.fields.birthDate = "VISIBLE";
    return row;
  });
}
export const defaultSecurityPolicy = {
  idleMinutes: 90,
  financeIdleMinutes: 15,
  absoluteHours: 20,
  maxSessions: 2,
  teacherMfa: false,
  leaveMode: "PROFILE",
  watermark: true,
  emergency: false,
  version: 0,
};
export const maskedPhone = (v: string) =>
  /^\+?\d{9,15}$/.test(v.replace(/[\s()-]/g, ""))
    ? v
        .replace(/[\s()-]/g, "")
        .replace(/^(\+?\d{3})\d+(\d{2})$/, "$1 •• ••• •• $2")
    : "—";
export function securityCategory(action: string) {
  return /REVEAL|PRIVATE_VIEW/.test(action)
    ? "private"
    : /EXPORT|DOWNLOA|PRINT/.test(action)
      ? "exports"
      : /PERMISSION|ROLE|GRANT|ASSIGNMENT|CHANGE_REVIEWED/.test(action)
        ? "rights"
        : /LOGIN|LOGOUT|MFA|SESSION|SECURITY|PASSWORD|INVITE|DEVICE|ACCESS_DENIED/.test(
              action,
            )
          ? "security"
          : /SAVED|CHANGED|CREATED|UPDATED|VOIDED|ARCHIVED|RECORDED/.test(
                action,
              )
            ? "data"
            : "system";
}
export function requestModule(path: string): SecurityModule | null {
  if(path.startsWith("/staff-logins")||path.startsWith("/student-logins"))return "accounts";
  if (/^\/deputy\/(?:students|risks)/.test(path)) return "students";
  if (path === "/deputy/attendance") return "attendance";
  if (path === "/deputy/journal") return "grades";
  if (["/deputy/teachers/export","/deputy/timetable/pdf","/deputy/exams/export","/deputy/attendance/export","/deputy/risks/export"].includes(path)) return "reports";
  if (path === "/deputy/exams") return "exams";
  if (path.startsWith("/deputy/teachers") || path.startsWith("/deputy/journal")) return "grades";
  if(path.startsWith("/parent-access"))return "accounts";
  if (path.startsWith("/parent-portal/"))
    return path.includes("/finance") || path.includes("/receipt") || path.includes("/contract")
      ? "finance"
      : (path.includes("/grades")||path.includes("/schedule")) ? "grades"
      : path.includes("/attendance") ? "attendance"
      : path.includes("/discipline") ? "points"
      : path.includes("/exams") ? "exams"
      : path.includes("/messages") ? "bulletin"
      : null;
  if (path === "/homeroom/export") return "reports";
  if (path === "/homeroom/entries") return "points";
  if (path.startsWith("/homeroom/")) return "students";
  if (/^\/(?:security-studio|users)/.test(path)) return "accounts";
  if (/^\/audit/.test(path)) return "audit";
  if (/^\/(?:finance|finance-desk|finance-import)/.test(path)) return "finance";
  if (/^\/(?:reports|report-studio)/.test(path)) return "reports";
  if (/^\/(?:bulletin|community|communications)/.test(path))
    return /student-points/.test(path) ? "points" : "bulletin";
  if (/^\/(?:student-points|discipline)/.test(path)) return "points";
  if (/^\/(?:attendance|student-excuses)/.test(path)) return "attendance";
  if (/^\/(?:journal|grading|level-class-journal)/.test(path)) return "grades";
  if (/^\/(?:exams|exam-studio)/.test(path)) return "exams";
  if (/^\/(?:parents|guardians)/.test(path)) return "parents";
  if (/^\/(?:students|pupils)/.test(path)) return "students";
  if (/^\/(?:staff|staff-access)/.test(path)) return "staff";
  return null;
}
// Configurable ceilings reflect capabilities already supported by the domain
// services. Defaults above stay conservative; increasing these grants requires
// the studio approval flow and never replaces class/child/ledger checks.
export function nativeCeiling(role: string): GrantShape[] {
  return baseline(role).map((row) => {
    if (role === "DEPUTY" && row.module === "staff")
      return {
        ...row,
        read: true,
        create: true,
        update: true,
        export: true,
        scope: "ACCOUNTS",
      };
    if (["DEPUTY", "HOMEROOM"].includes(role) && row.module === "attendance")
      return { ...row, approve: true, export: true };
    if (
      ["TEACHER", "HOMEROOM", "ACCOUNTANT", "LIMITED"].includes(role) &&
      row.module === "bulletin"
    )
      return {
        ...row,
        read: true,
        create: true,
        update: true,
        archive: true,
        scope: row.scope === "NONE" ? "ASSIGNED" : row.scope,
      };
    if (["TEACHER", "HOMEROOM"].includes(role) && row.module === "exams")
      return {
        ...row,
        read: true,
        create: true,
        update: true,
        archive: true,
        export: true,
      };
    if (
      ["TEACHER", "HOMEROOM"].includes(role) &&
      ["grades", "attendance", "reports"].includes(row.module)
    )
      return { ...row, export: true };
    if (["DEPUTY", "LIMITED"].includes(role) && row.module === "finance")
      return {
        ...row,
        read: true,
        create: true,
        update: true,
        export: true,
        scope: "FINANCE",
        fields: { ...row.fields, debt: "VISIBLE" },
      };
    if (
      role === "LIMITED" &&
      ["grades", "reports", "staff", "bulletin", "students"].includes(
        row.module,
      )
    )
      return {
        ...row,
        read: true,
        create: row.module === "bulletin",
        update: ["grades", "bulletin"].includes(row.module),
        export: ["grades", "reports", "staff"].includes(row.module),
        scope: row.module === "staff" ? "ACCOUNTS" : "ASSIGNED",
      };
    return row;
  });
}

// Defaults remain unchanged. A director can explicitly add operational modules.
export const employeeModules = ["students","parents","grades","attendance","points","exams","finance","staff","reports","bulletin"] as const;
export const grantScopes = (module: string) => module === "finance" ? ["ALL","FINANCE"] : ["ALL","ASSIGNED","OWN"];
export function ceiling(role: string): GrantShape[] {
  if (["DIRECTOR","PARENT","STUDENT","ADMIN"].includes(role)) return nativeCeiling(role);
  return nativeCeiling(role).map(g => employeeModules.includes(g.module as any) ? {
    ...g, read:true, create:g.module!=="reports", update:g.module!=="reports",
    archive:!["grades","attendance","finance","reports"].includes(g.module),
    approve:g.module!=="reports", export:true, scope:"ALL"
  } : g);
}

export function requestAction(
  path: string,
  method: string,
  body: Record<string, unknown> | undefined,
  exporting = false,
): SecurityAction {
  if (exporting) return "export";
  if (method === 'POST' && /^\/finance\/desk\/cashier\/(?:shifts\/(?:open|close)|orders|attachments)$/.test(path))
    return "create";
  if (method === 'POST' && /^\/finance\/desk\/cashier\/payouts\/(?:assign|[a-f0-9-]+\/(?:pay|settle))$/.test(path))
    return "create";
  if(method==='DELETE')return "archive";
  if(method!=="GET"&&/^\/(?:exams|exam-studio)\//.test(path)&&body?.status==="ARCHIVED")return "archive";
  if(method==='POST'&&(/^\/bulletin\/posts\/[a-f0-9-]+\/(?:submit|retry|remind)$/.test(path)||/^\/community\/communications\/[a-f0-9-]+\/publish$/.test(path)))return "create";
  if(method!=="GET"&&path==="/exam-studio/bank-policy")return "approve";
  if(method==='POST'&&['/attendance/meta','/journal/workspace/class','/journal/workspace/class-subject','/journal-workspace/class','/journal-workspace/class-subject'].includes(path))return "read";
  if(method!=='GET' && /^\/(?:exams|exam-studio|discipline)\//.test(path) && (/\/(?:publish|approve|decision)$/.test(path) || body?.status==='APPROVED'))return "approve";
  if(method==='POST'&&["/staff/managed","/students/managed"].includes(path))return "create";
  if(method==='POST' && /^\/(?:exams\/questions|exam-studio\/questions\/batch|journal\/lessons|bulletin\/posts|parents|discipline\/(?:criteria|records)|students\/directory|staff\/directory)$/.test(path))return "create";

  if (["/parent-portal/receipt","/parent-portal/contract"].includes(path)) return "read";
  if (
    method === "GET" ||
    /^\/attendance\/(?:day|lesson|school|month|excuses)$/.test(path) ||
    requestModule(path) === "reports" ||
    /(?:preview|data|query|catalog|search|contacts|workspace|bootstrap|filters|summary|statistics|list|mine|similar)(?:\/|$)/.test(
      path,
    )
  )
    return "read";
  if (/\/(?:reopen|decide|approve|decision)$/.test(path)) return ["SUBMIT","PAY","WITHDRAW"].includes(String(body?.action)) ? "update" : "approve";
  if(method==='POST' && /^\/(?:finance\/(?:desk\/)?(?:expenses|payroll|wallets|budgets|services|contracts|requests|cashier-reviews)|exam-studio\/(?:exams|questions)|exams|students|staff)(?:\/directory)?$/.test(path)) return body?.id ? "update" : "create";
  if (/\/confirm$/.test(path)) return "create";
  if (/approve|decision/.test(path))
    return ["SUBMIT", "PAY", "WITHDRAW"].includes(String(body?.action))
      ? "update"
      : "approve";
  if (/archive|delete|withdraw/.test(path)) return "archive";
  if (/create/.test(path) || /\/payments$/.test(path)) return "create";
  return "update";
}
