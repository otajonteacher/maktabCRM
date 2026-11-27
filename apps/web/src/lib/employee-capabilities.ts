export type EmployeeCapability = {
  module: string;
  read: boolean;
  create: boolean;
  update: boolean;
  archive: boolean;
  approve: boolean;
  export: boolean;
  scope: string;
  delegated?: boolean;
  pagePermissions?: string[] | null;
  financePermissions?: string[] | null;
  delegatedActions?: string[];
  deniedActions?: string[];
};
export const employeePageModule: Record<string, string> = {
  students: "students",
  parents: "parents",
  journal: "grades",
  grading: "grades",
  attendance: "attendance",
  points: "points",
  exams: "exams",
  finance: "finance",
  staff: "staff",
  reports: "reports",
  messages: "bulletin",
  announcements: "bulletin",
  inbox: "bulletin",
};
export const employeeRoutes: Record<string, string> = {
  students: "students",
  parents: "parents",
  grades: "journal",
  attendance: "attendance",
  points: "points",
  exams: "exams",
  finance: "finance",
  staff: "staff",
  reports: "reports",
  bulletin: "messages",
};
export const expandedEmployeeGrant = (g: EmployeeCapability) =>
  g.read && (g.delegated || (g.module === "finance" && g.financePermissions != null)) &&
  ["ALL", "FINANCE"].includes(g.scope);
