export type DisciplineRules = {
  pointType: string;
  maximum: number;
  severity: string;
  grades: number[];
  givers: string[];
  noteRequired: boolean;
  evidenceRequired: boolean;
  notify: boolean;
  approval: boolean;
  daily: number;
  monthly: number;
  source: string;
  basis: string;
};
export type DisciplineCriterion = {
  id: string;
  code: string;
  kind: string;
  name: string;
  category: string;
  points: number;
  active: boolean;
  version: number;
  rules: DisciplineRules;
  used: number;
};
export type DisciplineStep = {
  key: string;
  name: string;
  threshold: number;
  reward: string;
  director: boolean;
};
export type DisciplineConfig = {
  actions: DisciplineStep[];
  awards: DisciplineStep[];
};
export type DisciplinePupil = {
  id: string;
  name: string;
  studentNo: string;
  status: string;
  enrollments: { classId: string; startDate: string; endDate: string }[];
};
export type DisciplineMeta = {
  access: {
    director: boolean;
    manage: boolean;
    personal: boolean;
    canGive: boolean;
    homerooms?: string[];
  };
  today: string;
  termId: string;
  terms: { id: string; name: string; yearName: string; status: string }[];
  classes: { id: string; code: string; grade: number }[];
  pupils: DisciplinePupil[];
  criteria: DisciplineCriterion[];
  config: DisciplineConfig;
  termConfig: DisciplineConfig;
  configVersion: number;
  notifications: boolean;
  smsReady: boolean;
};
export type DisciplineRecord = {
  id: string;
  code: string;
  kind: string;
  criterionName: string;
  points: number;
  note: string;
  studentId: string;
  studentName: string;
  studentNo: string;
  classId: string;
  classCode: string;
  teacherName: string;
  eventDate: string;
  createdAt: string;
  status: string;
  version: number;
  voidedAt: string | null;
  voidReason: string | null;
  hasEvidence: boolean;
  lesson: { subjectName: string; ordinal: number } | null;
  appeal: {
    body: string;
    documentId?:string;
    at: string;
    decision?: string;
    decisionReason?: string;
  } | null;
  appealUntil: string | null;
  canAppeal: boolean;
  canManage: boolean;
  canEdit: boolean;
};
export type DisciplineBalance = {
  id: string;
  name: string;
  studentNo: string;
  classId: string;
  classCode: string;
  reward: number;
  penalty: number;
  net: number;
};
export type DisciplineTask = {
  id: string;
  studentId: string;
  classId: string;
  kind: string;
  key: string;
  threshold: number;
  title: string;
  status: string;
  version: number;
};
export type DisciplinePage = {
  items: DisciplineRecord[];
  total: number;
  page: number;
  pages: number;
  summary: {
    records: number;
    reward: number;
    penalty: number;
    net: number;
    pending: number;
    appeals: number;
    annual: number;
  };
  balances: DisciplineBalance[];
  tasks: DisciplineTask[];
  config: DisciplineConfig;
  term: { id: string; name: string; yearName: string };
  personal: boolean;
  monthWinners: DisciplineBalance[];
};
export const disciplineStatus: Record<string, string> = {
  PENDING: "Tasdiq kutilmoqda",
  APPROVED: "Tasdiqlandi",
  REVIEW: "Ko‘rib chiqilmoqda",
  VOID: "Bekor qilindi",
  OPEN: "Yangi",
  PROPOSED: "Direktor tasdig‘ida",
  GIVEN: "Berildi",
  DONE: "Bajarildi",
  REVOKED: "Hisoblanmaydi",
};
export const giverNames: Record<string, string> = {
  TEACHER: "O‘qituvchi",
  HOMEROOM: "Sinf rahbari",
  DEPUTY: "Zavuch",
  DIRECTOR: "Direktor",
};
export const severityNames: Record<string, string> = {
  LIGHT: "yengil",
  MEDIUM: "o‘rta",
  HEAVY: "og‘ir",
};
export const newDisciplineRules = (): DisciplineRules => ({
  pointType: "FIXED",
  maximum: 1,
  severity: "LIGHT",
  grades: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  givers: ["TEACHER", "HOMEROOM", "DEPUTY", "DIRECTOR"],
  noteRequired: true,
  evidenceRequired: false,
  notify: true,
  approval: false,
  daily: 1,
  monthly: 0,
  source: "NONE",
  basis: "",
});
export async function disciplineDownload(path: string, name: string) {
  const res = await fetch("/api" + path, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw Error(typeof e.message === "string" ? e.message : "Yuklab olinmadi.");
  }
  const url = URL.createObjectURL(await res.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
