export const excuseReasons: Record<string, string> = {
  ILLNESS: "Kasallik",
  FAMILY: "Oilaviy sabab",
  MEDICAL: "Tibbiy ko‘rik",
  COMPETITION: "Musobaqa / olimpiada",
  OTHER: "Boshqa",
};
export const excuseStatuses: Record<string, string> = {
  PENDING: "Kutilmoqda",
  APPROVED: "Tasdiqlandi",
  REJECTED: "Rad etildi",
  COMPLETED: "Yakunlandi",
  ENDED: "Yakunlandi",
  CANCELLED: "Bekor qilindi",
};
export type ExcuseStudent = {
  id: string;
  firstName: string;
  lastName: string;
  studentNo: string;
  classId: string;
  classCode: string;
};
export type ExcuseRow = {
  id: string;
  student: ExcuseStudent;
  reason: string;
  note: string;
  startDate: string;
  endDate: string;
  ordinals: number[];
  days: number;
  status: string;
  version: number;
  hasDocument: boolean;
  documentRequired: boolean;
  requiresDeputy: boolean;
  createdBy: string;
  createdRole: string;
  approvedBy: string | null;
  approvedAt: string | null;
  decisionReason: string;
  canDecide: boolean;
  canCancel: boolean;
  reviewRequired: boolean;
  termDays: number;
};
export type ExcusePage = {
  students: ExcuseStudent[];
  items: ExcuseRow[];
  total: number;
  page: number;
  hasNext: boolean;
  stats: {
    pending: number;
    active: number;
    missing: number;
    monthDays: number;
  };
  today: string;
  access: { parent: boolean; manage: boolean };
};
export type ExcuseImpact = {
  days: number;
  lessons: number;
  byDay: { date: string; lessons: number }[];
  absent: number;
  controls: { id: string; name: string; date: string }[];
  requiresDeputy: boolean;
  documentRequired: boolean;
  schoolDuty: boolean;
};
export type ExcuseDetail = {
  id: string;
  student: ExcuseStudent;
  status: string;
  version: number;
  note: string;
  reason: string;
  startDate: string;
  endDate: string;
  ordinals: number[];
  decisionReason: string;
  approvedAt: string | null;
  approvedBy: string | null;
  hasDocument: boolean;
  documentMime: string | null;
  history: {
    id: string;
    actorName: string;
    action: string;
    reason: string;
    createdAt: string;
  }[];
  impact: ExcuseImpact | null;
  createdBy: string;
  canUpload: boolean;
};
export const excuseName = (s: ExcuseStudent) => s.lastName + " " + s.firstName;
export const shortDate = (d: string) => d.slice(8, 10) + "." + d.slice(5, 7);
