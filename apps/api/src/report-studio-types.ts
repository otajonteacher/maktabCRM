import type { Prisma } from "@prisma/client";
import type { AuthRequest } from "./security";
import type { ReportAccess, ReportsService } from "./reports";
import type { StudioQuery } from "./report-studio-dto";

export const studioTabs = {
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
export type StudioSection = keyof typeof studioTabs;
export type StudioTx = Prisma.TransactionClient;
export type StudioRow = Record<string, string | number | boolean | null>;
export type StudioColumn = {
  key: string;
  label: string;
  kind?: "number" | "percent" | "money" | "badge" | "progress" | "date";
  link?: string;
};
export type StudioItem = {
  name: string;
  value: number | null;
  display?: string;
  id?: string;
  color?: string;
  values?: Record<string, number | null>;
};
export type StudioPanel = {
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
  columns?: StudioColumn[];
  rows?: StudioRow[];
  items?: StudioItem[];
  series?: { key: string; label: string; color: string }[];
  total?: number;
  unit?: string;
  target?: number;
  link?: string;
  empty?: string;
};
export type StudioMetric = {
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
  metrics: StudioMetric[];
  panels: StudioPanel[];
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
export type StudioAccess = ReportAccess & {
  mode:
    | "MANAGER"
    | "ACADEMIC"
    | "TEACHER"
    | "HOMEROOM"
    | "CASHIER"
    | "PERSONAL";
  walletIds: string[];
  tabs: Partial<Record<StudioSection, string[]>>;
  homeIds: string[];
  scopeHash: string;
  teacherProfileId?: string;
};
export type StudioContext = Awaited<ReturnType<ReportsService["context"]>>;
export type StudioBuild = {
  tx: StudioTx;
  r: AuthRequest;
  q: StudioQuery;
  a: StudioAccess;
  c: StudioContext;
  masked?: boolean;
};
export const studioTitles: Record<StudioSection, string> = {
  students: "O‘quvchilar va guruhlar",
  attendance: "Davomat",
  grades: "O‘zlashtirish",
  lessons: "Darslar va jurnal",
  finance: "Moliya hisoboti",
};
export const studioSubtitles: Record<StudioSection, string> = {
  students: "Soni, sinflar, kelgan va ketganlar, guruhlar to‘liqligi",
  attendance: "Kim kelmayapti, kim kechikyapti va qayerda muammo bor",
  grades: "100 ballik shkala, foizda: sinf va fanlar bo‘yicha natija",
  lessons: "Jurnal intizomi, o‘tilgan darslar, yuklama va jadval sifati",
  finance: "Pul qayerdan kelyapti, qayerga ketyapti va kimdan qarz bor",
};
