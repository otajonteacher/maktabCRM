import type {
  DisciplineBalance,
  DisciplineConfig,
  DisciplineRecord,
  DisciplineTask,
} from "./discipline";
export type HomeroomMeta = {
  staffId: string;
  classes: {
    id: string;
    code: string;
    yearId: string;
    pending: number;
    tasks: number;
  }[];
};
export type HomeParent = {
  id: string;
  studentId: string;
  name: string;
  relationship: string;
  phone: string;
  hasPhone: boolean;
  active: boolean;
  blocked: boolean;
  lastLoginAt: string | null;
  cabinetAccess: boolean;
  notifications: boolean;
};
export type HomeStudent = {
  id: string;
  studentNo: string;
  name: string;
  gender: string;
  average: number | null;
  grades: Record<string, number | null>;
  attendance: number | null;
  skipped: number;
  absent: number;
  late: number;
  consecutive: number;
  penalty: number;
  reward: number;
  balance: number;
  parents: HomeParent[];
  days: { date: string; status: string; late: boolean; skip: boolean }[];
};
export type HomeNote = {
  id: string;
  studentId: string;
  sourceId: string | null;
  kind: string;
  own: boolean;
  createdAt: string;
  text: string;
  steps: string[];
  meetingAt?: string;
  participants: string;
  notifyDeputy: boolean;
};
export type HomeTask = DisciplineTask & {
  createdAt: string;
  dueAt: string | null;
};
export type HomeroomData = {
  canExport: boolean;
  canCertificates: boolean;
  canMessage: boolean;
  class: { id: string; code: string; yearId: string };
  teacherId: string;
  date: string;
  terms: { id: string; name: string }[];
  termId: string | null;
  students: HomeStudent[];
  subjects: {
    id: string;
    name: string;
    average: number | null;
    school: number | null;
  }[];
  parents: HomeParent[];
  lessons: {
    id: string | null;
    sourceId: string;
    date: string;
    ordinal: number;
    subject: string;
    marked: boolean;
    started: boolean;
    rows: { studentId: string; status: string }[];
  }[];
  daily: {
    present: number;
    known: number;
    total: number;
    unknown: number;
    rate: number | null;
    late: number;
    absent: number;
    excused: number;
    skipped: number;
  };
  weekly: {
    name: string;
    date: string;
    value: number | null;
    school: number | null;
  }[];
  average: number | null;
  schoolAverage: number | null;
  attendance: number | null;
  proposals: {
    sourceKey: string;
    studentId: string;
    classId: string;
    lessonId?: string;
    criterionId: string;
    criterionName: string;
    points: number;
    kind: string;
    date: string;
    note: string;
  }[];
  discipline: {
    records: DisciplineRecord[];
    summary: {
      reward: number;
      penalty: number;
      net: number;
      pending: number;
      appeals: number;
    };
    balances: DisciplineBalance[];
    tasks: HomeTask[];
    config: DisciplineConfig;
    winners: DisciplineBalance[];
  } | null;
  notes: HomeNote[];
  messages: {
    id: string;
    title: string;
    category: string;
    publishAt: string;
    recipients: number;
    read: number;
    delivered: number;
  }[];
  events: { id: string; title: string; date: string }[];
  smsReady: boolean;
};
export const homeSections = [
  ["panel", "Sinf paneli"],
  ["students", "O‘quvchilarim"],
  ["attendance", "Sinf davomati"],
  ["grades", "Sinf o‘zlashtirishi"],
  ["discipline", "Intizom"],
  ["parents", "Ota-onalar"],
  ["tasks", "Vazifalar va choralar"],
] as const;
export const homeLink = (section: string, classId: string) =>
  "/dashboard/homeroom/" + section + "?classId=" + classId;
export const homeNumber = (v: number | null | undefined, suffix = "") =>
  v == null
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 1 }).format(v) +
      suffix;
export const isRisk = (s: HomeStudent) =>
  (s.average != null && s.average < 65) ||
  (s.attendance != null && s.attendance < 90);
export const statusMark: Record<string, string> = {
  PRESENT: "✓",
  LATE: "K",
  ABSENT: "N",
  EXCUSED: "S",
  UNKNOWN: "—",
};
export const statusName: Record<string, string> = {
  PRESENT: "Keldi",
  LATE: "Kechikdi",
  ABSENT: "Kelmadi",
  EXCUSED: "Sababli",
  UNKNOWN: "Belgilanmagan",
};
