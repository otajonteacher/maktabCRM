import type { ReportCatalog } from "./reports";
export const reportTabs = {
  students: [
    ["overview", "Umumiy"],
    ["classes", "Sinflar bo‘yicha"],
    ["movements", "Harakat"],
    ["groups", "Guruhlar"],
    ["parents", "Ota-onalar"],
  ],
  attendance: [
    ["today", "Bugun"],
    ["classes", "Sinflar bo‘yicha"],
    ["students", "O‘quvchilar bo‘yicha"],
    ["problems", "Muammoli"],
  ],
  grades: [
    ["matrix", "Sinf × fan"],
    ["ledger", "Qaydnoma"],
    ["exams", "Imtihonlar"],
    ["ranking", "Reyting"],
    ["risk", "Xavf guruhi"],
    ["card", "O‘quvchi kartasi"],
  ],
  lessons: [
    ["completion", "Jurnal to‘ldirish"],
    ["held", "O‘tilgan darslar"],
    ["workload", "Yuklama"],
    ["quality", "Jadval sifati"],
    ["rooms", "Xonalar"],
  ],
  finance: [
    ["income", "Tushum"],
    ["debt", "Qarzdorlik"],
    ["accrual", "Hisoblangan va to‘langan"],
    ["discounts", "Chegirmalar"],
    ["expenses", "Xarajatlar"],
    ["payroll", "Ish haqi"],
    ["balance", "Daromad va xarajat"],
  ],
} as const;
export type StudioSection = keyof typeof reportTabs;
export type Row = Record<string, string | number | boolean | null>;
export type Column = {
  key: string;
  label: string;
  kind?: "number" | "percent" | "money" | "badge" | "progress" | "date";
  link?: string;
};
export type Item = {
  name: string;
  value: number | null;
  display?: string;
  id?: string;
  color?: string;
  values?: Record<string, number | null>;
};
export type Panel = {
  id: string;
  title: string;
  kind:
    | "table"
    | "bars"
    | "columns"
    | "line"
    | "donut"
    | "matrix"
    | "stacked"
    | "notice"
    | "profile";
  width?: "full" | "main" | "side" | "half";
  subtitle?: string;
  columns?: Column[];
  rows?: Row[];
  items?: Item[];
  series?: { key: string; label: string; color: string }[];
  total?: number;
  unit?: string;
  target?: number;
  link?: string;
  empty?: string;
};
export type Metric = {
  id: string;
  label: string;
  value: string | number | null;
  kind?: "money" | "percent" | "number";
  note?: string;
  tone?: "green" | "red" | "amber" | "blue";
  delta?: number | null;
  detail?: string;
};
export type StudioData = {
  section: StudioSection;
  tab: string;
  title: string;
  subtitle: string;
  tabs: { id: string; label: string }[];
  metrics: Metric[];
  panels: Panel[];
  notes: string[];
  from: string;
  to: string;
  asOf: string;
  generatedAt: string;
  filterLabels: string[];
  canExport: boolean;
  canSave: boolean;
  comparison: { from: string; to: string; label: string } | null;
  period: {
    closed: boolean;
    frozen: boolean;
    stale: boolean;
    snapshotId?: string;
    capturedAt?: string;
    revision?: number;
    canRecalculate: boolean;
  };
  page: number;
  scopeHash: string;
};
export type Catalog = Omit<ReportCatalog, "sections"> & {
  sections: { id: StudioSection; title: string }[];
  tabs: Partial<Record<StudioSection, string[]>>;
  pupils: {
    id: string;
    name: string;
    studentNo: string;
    classId: string;
    classCode: string;
  }[];
  wallets: { id: string; name: string; kind: string }[];
  exams: { id: string; name: string; subjectId: string; termId: string }[];
  recipients: { id: string; name: string; role: string }[];
  mode: string;
  actions?: {
    attendanceParent: boolean;
    attendanceMissing: boolean;
    financeDebt: boolean;
    riskHomeroom: boolean;
  };
};
export const reportTitles: Record<StudioSection, string> = {
  students: "O‘quvchilar va guruhlar",
  attendance: "Davomat",
  grades: "O‘zlashtirish",
  lessons: "Darslar va jurnal",
  finance: "Moliya hisoboti",
};
export const reportDescriptions: Record<StudioSection, string> = {
  students: "Soni, sinflar, kelgan va ketganlar, guruhlar to‘liqligi",
  attendance: "Kim kelmayapti, kim kechikyapti va qayerda muammo bor",
  grades: "100 ballik shkala, foizda: sinf va fanlar bo‘yicha natija",
  lessons: "Jurnal intizomi, o‘tilgan darslar, yuklama va jadval sifati",
  finance: "Pul qayerdan kelyapti, qayerga ketyapti va kimdan qarz bor",
};
export type Filters = {
  academicYearId: string;
  termId: string;
  classId: string;
  groupId: string;
  subjectId: string;
  teacherId: string;
  studentId: string;
  examId: string;
  walletId: string;
  grade: string;
  staffType: string;
  from: string;
  to: string;
  search: string;
  compare: string;
  tab: string;
};
export const emptyFilters: Filters = {
  academicYearId: "",
  termId: "",
  classId: "",
  groupId: "",
  subjectId: "",
  teacherId: "",
  studentId: "",
  examId: "",
  walletId: "",
  grade: "",
  staffType: "",
  from: "",
  to: "",
  search: "",
  compare: "previous",
  tab: "",
};
export const params = (section: StudioSection, f: Filters) =>
  new URLSearchParams({
    section,
    ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "")),
  }).toString();
export const body = (section: StudioSection, f: Filters) => ({
  section,
  ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "")),
  ...(f.grade ? { grade: Number(f.grade) } : {}),
});
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export function value(v: unknown, kind?: string) {
  if (v === null || v === undefined || v === "") return "—";
  if (kind === "money") {
    const [whole, fraction = "00"] = String(v).split(".");
    return (
      whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") +
      "," +
      fraction.padEnd(2, "0")
    );
  }
  if (kind === "percent" || kind === "progress")
    return String(v).replace(".", ",") + "%";
  if (kind === "date") {
    const s = String(v);
    return /^\d{4}-\d{2}-\d{2}$/.test(s)
      ? s.slice(8) + "." + s.slice(5, 7) + "." + s.slice(0, 4)
      : s;
  }
  return typeof v === "number" ? v.toLocaleString("uz-UZ") : String(v);
}
export function compactMoney(v: unknown) {
  if (v === null || v === undefined) return "—";
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(v));
  if (!m) return "—";
  const n = BigInt(m[2]) * BigInt(100) + BigInt((m[3] ?? "").padEnd(2, "0")),
    sign = m[1] ? "−" : "";
  const units: [bigint, string][] = [
    [BigInt(100000000000), "mlrd"],
    [BigInt(100000000), "mln"],
    [BigInt(100000), "ming"],
  ];
  for (const [unit, label] of units)
    if (n >= unit) {
      const rounded = (n * BigInt(100) + unit / BigInt(2)) / unit,
        whole = rounded / BigInt(100),
        fraction = String(rounded % BigInt(100))
          .padStart(2, "0")
          .replace(/0+$/, "");
      return (
        sign + String(whole) + (fraction ? "," + fraction : "") + " " + label
      );
    }
  return value(v, "money");
}
export function tabFilters(
  section: StudioSection,
  tab: string,
  f: Filters,
): Filters {
  const next = { ...f, tab, search: "" };
  if (section === "finance") {
    next.termId = "";
    next.teacherId = "";
    next.subjectId = "";
    next.groupId = "";
    if (["expenses", "payroll", "balance"].includes(tab)) next.classId = "";
    if (["debt", "payroll"].includes(tab)) next.walletId = "";
    if (tab !== "payroll") next.staffType = "";
  }
  if (section === "grades" && tab !== "card") next.studentId = "";
  if (tab !== "exams") next.examId = "";
  return next;
}
