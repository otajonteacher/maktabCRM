import { api } from "./api";
import type { ExamQuestion, ExamRow, ExamResult, ExamCatalog } from "./exams";
export const purposes: Record<string, string> = {
  CONTROL: "Nazorat ishi",
  QUARTER: "Chorak imtihoni",
  FINAL: "Yakuniy",
  PRACTICE: "Mashq",
  LEVEL: "Daraja testi",
};
export const questionKinds: Record<string, string> = {
  CHOICE: "Bitta javob",
  MULTI: "Ko‘p javob",
  BOOLEAN: "To‘g‘ri / noto‘g‘ri",
  SHORT: "Qisqa javob",
  WRITTEN: "Ochiq (qo‘lda)",
};
export const difficulties: Record<string, string> = {
  EASY: "Oson",
  MEDIUM: "O‘rta",
  HARD: "Qiyin",
};
export const bankStates: Record<string, string> = {
  DRAFT: "Qoralama",
  REVIEW: "Tasdiqlash kutilmoqda",
  APPROVED: "Tasdiqlangan",
  ARCHIVED: "Arxiv",
};
export type BankQuestion = ExamQuestion & {
  code: string;
  status: string;
  explanation: string;
  answerData: number[] | { mode: string; value: string } | null;
  image: string | null;
  used: number;
  correctPercent: number | null;
  reviewDifficulty: boolean;
  canEdit: boolean;
  canApprove: boolean;
};
export type BankTree = {
  id: string;
  name: string;
  count: number;
  grades: {
    grade: number;
    count: number;
    topics: { name: string; count: number }[];
  }[];
};
export type BankPage = {
  items: BankQuestion[];
  tree: BankTree[];
  total: number;
  totalBank: number;
  approved: number;
  drafts: number;
  page: number;
  hasNext: boolean;
  manage: boolean;
  policy: {
    version: number;
    requireApproval: boolean;
    leaderOptions?: {
      staffId: string;
      subjectId: string;
      approved: boolean;
      label: string;
    }[];
  };
};
export type StudioCatalog = Omit<ExamCatalog, "courses"> & {
  canCreate?: boolean;
  courses: (ExamCatalog["courses"][number] & { studentCount?: number })[];
};
export type StudioStats = {
  total: number;
  participated: number;
  graded: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  passed: number;
  pending: number;
};
export type StudioRow = ExamRow & {
  listState?: string;
  purpose: string;
  subject: string;
  scopes: { sourceId: string; name: string }[];
  stats: StudioStats;
  distribution: number[];
  questionCount: number;
  maxPoints: number;
  transferred: boolean;
};
export type StudioPage = {
  resultSummary?: {
    exams: number;
    total: number;
    participated: number;
    average: number | null;
    pending: number;
    grading?: number;
    unexcusedAbsent?: number;
  };
  items: StudioRow[];
  total: number;
  page: number;
  hasNext: boolean;
  summary: {
    total?: number;
    planned: number;
    today: number;
    running: number;
    grading: number;
    published: number;
  };
  manage: boolean;
  role: string;
};
export type StudioDetail = {
  selectedQuestionIds?: string[];
  variants?: {
    id: string;
    name: string;
    questionCount: number;
    maxPoints: number;
  }[];
  exam: ExamRow & {
    purpose: string;
    settings: {
      visibility: string;
      selection: string;
      lateMinutes?: number;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
      trackFocus?: boolean;
      pointsPerQuestion?: number;
      recipe?: { topic: string; easy: number; medium: number; hard: number }[];
    };
  };
  rows: (ExamResult & {
    focusEvents?: number;
    timedOut?: boolean;
    minutes: number | null;
    excused: boolean;
    retake: string | null;
  })[];
  gradingQueue?: {
    attemptId: string;
    studentId: string;
    student: string;
    classCode: string;
    questionId: string;
    number: number;
    text: string;
    maxPoints: number;
    answer: string;
    version: number;
    graded: boolean;
    points: number | null;
  }[];
  queue: {
    attemptId: string;
    studentId: string;
    student: string;
    classCode: string;
    questionId: string;
    number?: number;
    points?: number | null;
    text: string;
    maxPoints: number;
    answer: string;
    version: number;
  }[];
  questionAnalysis: {
    id: string;
    number?: number | null;
    text: string;
    correctPercent: number | null;
  }[];
  distribution: number[];
  stats: StudioStats;
  classes: { code: string; average: number | null }[];
  questionCount: number;
  maxPoints: number;
  manage: boolean;
  correctionRequired?: boolean;
  canGrade: boolean;
  transferred: boolean;
  scopes: { id: string; sourceId: string; name: string }[];
};
export type CheckPreview = {
  scopeCounts?: { sourceId: string; students: number }[];
  questions: number;
  maxPoints: number;
  students: number;
  classes: string[];
  duration: number;
  checks: string[];
  warnings: string[];
  availability: {
    topic: string;
    difficulty: string;
    available: number;
    needed: number;
  }[];
};
export const failure = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
export const number = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : String(n).replace(".", ",");
export const averageNumber = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toFixed(1).replace(".", ",");
export function dateTime(s: string, full = false) {
  const d = new Date(new Date(s).getTime() + 5 * 3600000),
    v = d.toISOString();
  return (
    v.slice(8, 10) +
    "." +
    v.slice(5, 7) +
    (full ? "." + v.slice(0, 4) : "") +
    " · " +
    v.slice(11, 16)
  );
}
export const post = <T>(path: string, body: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(body) });
export async function bankDownload(
  format = "xlsx",
  template = false,
  filters: Record<string, string> = {},
) {
  const res = await fetch(
    "/api/exam-studio/bank/export?" +
      new URLSearchParams({
        format,
        template: String(template),
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
      }),
    { credentials: "same-origin", cache: "no-store" },
  );
  if (!res.ok) throw Error("Eksport bajarilmadi.");
  saveBlob(
    await res.blob(),
    "savollar" + (template ? "-shablon" : "") + "." + format,
  );
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function resultsDownload(params: Record<string, string>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const res = await fetch("/api/exam-studio/results/export?" + p, {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) throw Error("Eksport bajarilmadi.");
  saveBlob(await res.blob(), "imtihon-natijalari.xlsx");
}
