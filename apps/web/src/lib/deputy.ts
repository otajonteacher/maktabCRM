import type { SchoolBrand } from "./branding";
export type DeputyMeta = {
  school: SchoolBrand;
  profile: {
    id: string;
    name: string;
    login: string;
    staffType: string;
    employeeNo: string;
    position: string;
  };
  today: string;
  year: { id: string; name: string; startDate: string; endDate: string } | null;
  classes: {
    id: string;
    code: string;
    grade: number;
    homeroom: string;
    homeroomTeacherId: string | null;
  }[];
  subjects: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  permissions: Record<
    string,
    {
      read: boolean;
      create: boolean;
      update: boolean;
      approve: boolean;
      export: boolean;
    }
  >;
  kpi: { read: boolean; write: boolean };
};
export type DeputyAttendance = {
  date: string;
  summary: {
    present: number;
    known: number;
    total: number;
    unknown: number;
    rate: number | null;
    absent: number;
    excused: number;
    late: number;
    missingClasses: number;
  };
  classes: ({
    id: string;
    code: string;
    grade: number;
    homeroom: string;
    sources: string[];
    missing: number;
  } & Omit<DeputyAttendance["summary"], "missingClasses">)[];
};
export type DeputyJournal = {
  month: string;
  summary: {
    total: number;
    missing: number;
    late: number;
    rate: number | null;
  };
  items: {
    teacherId: string;
    teacher: string;
    subjectId: string;
    subject: string;
    scope: string;
    total: number;
    missing: number;
    late: number;
    rate: number | null;
  }[];
};
export type Approval = {
  id: string;
  kind: string;
  title: string;
  description: string;
  requester: string;
  date: string;
  deadline: string | null;
  version: number;
  state: string;
  studentId?: string;
  studentName?: string;
  classCode?: string;
  points?: number;
  note?: string;
  severity?: string;
  minimum?: number;
  maximum?: number;
  appeal?: {
    reason: string;
    createdAt: string;
    hasDocument: boolean;
    decision?: string;
    decisionReason?: string;
  };
};
export type Approvals = {
  summary: {
    reviewed: number;
    kept: number;
    changed: number;
    todayResolved: number;
  };
  items: Approval[];
  total: number;
  counts: Record<string, number>;
};
export type DeputyHome = {
  today: string;
  replacementNeed: number;
  attendance: DeputyAttendance | null;
  journal: DeputyJournal["summary"] | null;
  approvals: Approvals;
  absences: { id: string; teacher: string; reason: string; needed: number }[];
  exams: { id: string; name: string; startsAt: string; subject: string }[];
};
export type DeputyStudent = {
  id: string;
  studentNo: string;
  name: string;
  classId: string;
  classCode: string;
  status: string;
  homeroom: string;
  average: number | null;
  attendance: number | null;
  absent: number;
  consecutive: number;
  balance: number | null;
  task: boolean;
};
export type DeputyStudents = {
  items: DeputyStudent[];
  total: number;
  page: number;
  hasNext: boolean;
  summary: { all: number; risk: number; task: number };
};
export type DeputyTeacher = {
  id: string;
  name: string;
  employeeNo: string;
  status: string;
  subjects: { id: string; name: string }[];
  homeroom: string[];
  load: number;
  journal: number | null;
};
export type DeputyTeachers = {
  items: DeputyTeacher[];
  total: number;
  page: number;
  hasNext: boolean;
  summary: {
    total: number;
    active: number;
    averageLoad: number | null;
    lowJournal: number;
  };
};
export type DeputyRisk = {
  studentId: string;
  studentNo: string;
  name: string;
  classId: string;
  classCode: string;
  homeroom: string;
  absent: number;
  consecutive: number;
  rate: number | null;
};
export type DeputyRisks = {
  items: DeputyRisk[];
  total: number;
  page: number;
  hasNext: boolean;
  consecutive: number;
};
export const query = (values: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(values))
    if (v !== undefined && v !== "") s.set(k, String(v));
  return s.size ? "?" + s : "";
};
