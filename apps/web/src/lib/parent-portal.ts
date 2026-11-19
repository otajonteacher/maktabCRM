export const parentSections = [
  ["home", "Bosh sahifa"],
  ["grades", "Baholar"],
  ["attendance", "Davomat"],
  ["discipline", "Intizom"],
  ["schedule", "Jadval va uy vazifasi"],
  ["exams", "Imtihonlar"],
  ["finance", "To‘lovlar"],
  ["messages", "Xabarlar va e’lonlar"],
  ["notifications", "Xabar sozlamalari"],
  ["profile", "Profil · farzandlarim"],
  ["security", "Xavfsizlik"],
] as const;
export type ParentSection = (typeof parentSections)[number][0];
export type ParentMeta = {
  children: {
    id: string;
    name: string;
    studentNo: string;
    relationship: string;
    confirmed: boolean;
    financialAccess: boolean;
    class: { id: string; code: string; academicYearId: string } | null;
  }[];
  childId: string | null;
  profile?: {
    firstName: string;
    lastName: string;
    middleName: string;
    phone: string;
  } | null;
  homeroom: string | null;
  today: string;
  terms: { id: string; name: string; startDate: string; endDate: string }[];
  permissions: Record<string, boolean>;
};
export type GradeRow = {
  subjectId: string;
  subject: string;
  term: string;
  termId: string;
  dailyAverage: number | null;
  dailyCount: number;
  final: number | null;
  finalState: string;
  readiness: string;
  annual: number | null;
};
export type ParentGrades = {
  rows: GradeRow[];
  average: number | null;
  marks: {
    id: string;
    score: number | null;
    status: string;
    subjectId: string;
    subjectName: string;
    date: string;
    comment: string;
    teacherName?: string;
    ordinal?: number;
    kind?: string | null;
    assessment?: string | null;
    topic?: string;
  }[];
  homework: {
    id: string;
    subjectId: string;
    subjectName: string;
    date: string;
    homework: string;
    topic: string;
  }[];
};
export type ParentAttendance = {
  month: string;
  rate: number | null;
  absent: number;
  excused: number;
  late: number;
  days: {
    date: string;
    status: string;
    eligible: boolean;
    late: boolean;
    lessons: { ordinal: number; status: string; subject: string }[];
  }[];
  excuses: {
    id: string;
    startDate: string;
    endDate: string;
    status: string;
    reason: string;
  }[];
};
export type ParentSchedule = {
  items: {
    id: string;
    date: string;
    subject: string;
    teacher: string;
    room: string;
    slot: {
      ordinal: number;
      startMinute: number;
      endMinute: number;
      weekday: number;
    };
    cancelled: boolean;
    substitution: boolean;
    homework: string;
    topic: string;
    attendance: string;
  }[];
};
export type ParentDiscipline = {
  summary: { net: number; reward: number; penalty: number; annual: number };
  config: {
    awards: { key: string; name: string; threshold: number; reward: string }[];
  };
  records: {
    id: string;
    code: string;
    criterionName: string;
    teacherName?: string;
    lesson?: { subjectName: string; ordinal: number } | null;
    eventDate: string;
    kind: string;
    points: number;
    status: string;
    voidedAt: string | null;
    canAppeal: boolean;
    appealUntil: string | null;
    version: number;
    appeal: boolean;
    appealDocument?: boolean;
  }[];
  page: number;
  pages: number;
};
export type ParentMessages = {
  items: {
    receiptId: string;
    id: string;
    kind: string;
    title: string;
    body: string;
    publishAt: string;
    readAt: string | null;
    requireAck: boolean;
    mandatory: boolean;
    eventAt: string | null;
    acknowledgedAt: string | null;
  }[];
  page: number;
  hasNext: boolean;
  unread: number;
};
export type ParentFinance = {
  balance: { debt: string; advance: string };
  invoices: {
    id: string;
    number: string;
    contractId?: string;
    period: string;
    status: string;
    dueDate: string;
    total: string;
    net: string;
    paid: string;
    balance: string;
    lines: unknown;
  }[];
  funding: {
    id: string;
    receiptNumber: string;
    amount: string;
    date: string;
    method: string;
    paidAt?: string | null;
    periods?: string[];
    reversed: boolean;
    returned: string;
  }[];
  contracts: {
    id: string;
    number: string;
    status: string;
    academicYear?: string | null;
    terms: { billMonths: string[]; dueDay: number } | null;
  }[];
  operations: {
    id: string;
    kind: string;
    amount: string;
    date: string;
    receiptNumber: string | null;
  }[];
  hasNext: boolean;
  fundingHasNext: boolean;
  operationsHasNext: boolean;
};
export type ParentExams = {
  items: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    status: string;
    kind: string;
    room?: string | null;
    results: { percent: number | null; state: string }[];
  }[];
  page: number;
  hasNext: boolean;
};
export const parentPost = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});
export const parentSchoolDate = (value: string) =>
  value.includes("T")
    ? new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Tashkent",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(value))
    : value.slice(0, 10);
export const parentLink = (section: ParentSection, studentId?: string | null) =>
  "/dashboard/parent/" +
  section +
  (studentId ? "?studentId=" + encodeURIComponent(studentId) : "");
