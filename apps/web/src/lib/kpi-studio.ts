export const kpi = "/kpi/studio";
export type KpiSettings = {
  excellent: number;
  good: number;
  satisfactory: number;
  commentHigh: number;
  commentLow: number;
  conflict: number;
  bonusCap: number;
  probationMonths: number;
  minimumWorkPercent: number;
  excellentBonus: number;
  goodBonus: number;
  satisfactoryBonus: number;
};
export type KpiRubric = { level: number; percent: number; description: string };
export type KpiCriterion = {
  key: string;
  name: string;
  type: string;
  source: string;
  method: string;
  weight: number;
  zero: number;
  target: number;
  deduction: number;
  automaticShare: number;
  status: string;
  steps: { from: number; percent: number }[];
  rubric: KpiRubric[];
  subjectIds: string[];
  position: string;
  homeroomOnly: boolean;
};
export type KpiGroup = {
  key: string;
  name: string;
  color: string;
  weight: number;
  criteria: KpiCriterion[];
};
export type KpiSpec = {
  name: string;
  staffTypes: string[];
  groups: KpiGroup[];
  settings: KpiSettings;
};
export type KpiTemplate = {
  id: string;
  templateKey: string;
  revision: number;
  effectiveTermId: string;
  spec: KpiSpec;
  status: string;
  version: number;
  approvedAt: string | null;
  createdAt: string;
};
export type KpiTerm = {
  id: string;
  name: string;
  order: number;
  academicYearId: string;
  startDate: string;
  endDate: string;
  status: string;
};
export type KpiAccess = {
  read: boolean;
  write: boolean;
  director: boolean;
  prepare?: boolean;
  userId: string;
  review?: boolean;
};
export type KpiMeta = {
  years: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    status: string;
  }[];
  terms: KpiTerm[];
  subjects: { id: string; name: string }[];
  staffCounts: { staffType: string; count: number }[];
  evaluators: {
    id: string;
    name: string;
    role: string;
    staffId?: string | null;
  }[];
  templates: KpiTemplate[];
  sources: { key: string; name: string; ready: boolean }[];
  access: KpiAccess;
  today: string;
  defaults: { key: string; spec: KpiSpec }[];
};
export type KpiCycle = {
  id: string;
  termId: string;
  templateVersionId: string;
  title: string;
  stage: string;
  version: number;
  revision: number;
  deadline: string;
  approverIds: string[];
  publishedAt: string | null;
  autoRequestedAt: string;
  autoUpdatedAt: string | null;
};
export type KpiPerson = {
  id: string;
  name: string;
  employeeNo: string;
  staffType: string;
  position: string;
  userId: string | null;
  startDate: string;
  subjects: { id: string; name: string }[];
  homeroom: string[];
};
export type KpiEligibility = {
  state: string;
  reason: string;
  expectedDays: number;
  workedDays: number;
  percent: number;
  from: string;
  to: string;
};
export type KpiMeasure = {
  key: string;
  name: string;
  groupKey: string;
  groupName: string;
  color: string;
  weight: number;
  type: string;
  source: string;
  method: string;
  target: number;
  zero: number;
  value: number | null;
  percent: number | null;
  points: number | null;
  detail: string;
  applicable: boolean;
  excluded: boolean;
  missing: boolean;
  conflict: boolean;
  sourceHash: string;
  resolutionVersion?: number;
  ratings: {
    evaluatorId: string;
    name: string;
    points: number;
    percent: number;
    comment: string;
    version: number;
  }[];
  resolution?: { mode: string; reason: string };
  months: { month: string; value: number | null; detail: string }[];
};
export type KpiComputed = {
  id?: string;
  version?: number;
  person: KpiPerson;
  score: number | null;
  base: number | null;
  bonus: number;
  bonusReason: string;
  level: string;
  bonusPercent: number;
  complete: boolean;
  eligible: boolean;
  eligibility: KpiEligibility;
  missing: number;
  conflicts: number;
  max: number;
  groups: {
    key: string;
    name: string;
    color: string;
    points: number;
    max: number;
  }[];
  measures: KpiMeasure[];
  rank: number | null;
  previousScore?: number | null;
  change?: number | null;
  calculatedAt: string;
};
export type KpiOverview = {
  cycle: KpiCycle & {
    term: KpiTerm & { academicYear: { name: string } };
    autoDay: string;
    returnReason?: string | null;
  };
  template: { id: string; name: string; revision: number };
  summary: {
    staff: number;
    eligible: number;
    excluded: number;
    complete: number;
    conflicts: number;
    missing: number;
    updatedAt: string | null;
  };
  progress: {
    evaluatorId: string;
    name: string;
    total: number;
    done: number;
    criteria: string[];
    complete: boolean;
  }[];
  tasks: { id: string; name: string; remaining: number }[];
  spec: KpiSpec;
  access: KpiAccess;
  people: {
    id: string;
    name: string;
    eligibility: KpiEligibility;
    complete: boolean;
    score: number | null;
    missing: number;
    conflicts: number;
    version: number;
  }[];
  daysLeft: number;
};
export type KpiCell = {
  assignmentId: string;
  criterionKey: string;
  points: number | null;
  comment: string;
  rubricLevel: number | null;
  version: number;
};
export type KpiMatrixRow = {
  id: string;
  staffId: string;
  person: KpiPerson;
  eligibility: KpiEligibility;
  version: number;
  excluded: boolean;
  bonus: number;
  score: number | null;
  automatic: KpiMeasure[];
  cells: KpiCell[];
};
export type KpiMatrix = {
  cycle: KpiCycle;
  criteria: (KpiCriterion & { groupName: string; groupKey: string })[];
  settings: KpiSettings;
  items: KpiMatrixRow[];
  total: number;
  page: number;
  pages: number;
  access: KpiAccess;
};
export type KpiRankingRow = Omit<KpiComputed, "measures"> & {
  id: string;
  cycleId: string;
  staffId: string;
  revision: number;
  publishedAt: string | null;
  createdAt: string;
};
export type KpiPeriod = {
  id: string;
  name: string;
  yearName: string;
  startDate: string;
  endDate?: string;
};
export type KpiResultPolicy = {
  id: string;
  name: string;
  revision: number;
  staffTypes: string[];
  settings: KpiSettings;
};
export type KpiResultCycle = {
  id: string;
  title: string;
  termId: string;
  stage: string;
  revision: number;
  version: number;
  publishedAt: string | null;
  approvedAt: string | null;
  hasResults: boolean;
  canPublish: boolean;
  canPropose: boolean;
  period: KpiPeriod;
  policy: KpiResultPolicy;
  advice: { id: string; status: string } | null;
};
export type KpiRanking = {
  cycles: KpiResultCycle[];
  availableCycles: KpiResultCycle[];
  period?: KpiPeriod;
  policies: KpiResultPolicy[];
  legend: { key: string; name: string; color: string }[];
  items: KpiRankingRow[];
  total: number;
  page: number;
  pages: number;
  access: KpiAccess;
  summary: {
    evaluated: number;
    average: number | null;
    previousAverage: number | null;
    highest: number | null;
    lowest: number | null;
    excellent: number;
    low: number;
    recommended: number;
  };
  analysis: {
    histogram: { from: number; to: number; count: number }[];
    levels: { level: string; count: number }[];
    byType: { name: string; value: number; count: number }[];
    bySubject: { id: string; name: string; value: number; count: number }[];
    groups: { key: string; name: string; color: string; value: number }[];
    criteria: {
      key: string;
      name: string;
      groupName: string;
      value: number;
      count: number;
    }[];
    lowest: { name: string; value: number } | null;
    lowestCriterion: { name: string; value: number } | null;
  };
  payroll: {
    count: number;
    amount: string | null;
    currency: string;
    excellent: number;
    good: number;
    note: string;
  };
};
export type KpiRate = { staffId: string; monthlySalary: string };
export type KpiEstimate = {
  cycleId: string;
  revision: number;
  missing: number;
  total: string | null;
  items: {
    staffId: string;
    name: string;
    employeeNo: string;
    percent: number;
    monthlySalary: string | null;
    amount: string | null;
  }[];
};
export const kpiMoney = (amount: string | null | undefined) => {
  if (amount === null || amount === undefined) return "—";
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(amount)) return "—";
  const [whole, fraction = "00"] = amount.split(".");
  return (
    new Intl.NumberFormat("uz-UZ").format(BigInt(whole)) +
    (fraction.padEnd(2, "0") === "00" ? "" : "," + fraction.padEnd(2, "0")) +
    " so‘m"
  );
};
export type KpiFinal = {
  id: string;
  cycleId: string;
  staffId: string;
  revision: number;
  publishedAt: string | null;
  voidedAt: string | null;
  voidReason: string;
  createdAt: string;
  snapshot: KpiComputed;
  period?: KpiPeriod;
  policy?: Omit<KpiResultPolicy, "staffTypes">;
  previousScore?: number | null;
  change?: number | null;
  appealDeadline?: string | null;
  recommendationStatus?: string | null;
  history: {
    id: string;
    cycleId: string;
    startDate?: string;
    termName?: string;
    yearName?: string;
    score: number | null;
    publishedAt: string | null;
    createdAt: string;
  }[];
  appeal: {
    id: string;
    body: string;
    response: string;
    status: string;
    createdAt: string;
    version: number;
  } | null;
  canAppeal: boolean;
  access: KpiAccess & { own: boolean };
};
export const kpiStageNames: Record<string, string> = {
  PLANNED: "Rejalashtirilgan",
  COLLECTING: "Ma’lumot yig‘ilmoqda",
  MANUAL: "Qo‘lda baholash",
  REVIEW: "Tasdiqlash",
  CLOSED: "Yopilgan",
};
export const kpiLevelNames: Record<string, string> = {
  EXCELLENT: "A’lo",
  GOOD: "Yaxshi",
  SATISFACTORY: "Qoniqarli",
  LOW: "Past",
  NOT_EVALUATED: "Baholanmaydi",
};
export const kpiTypeNames: Record<string, string> = {
  AUTO: "Avtomatik",
  MANUAL: "Qo‘lda",
  MIXED: "Aralash",
};
export const kpiMethodNames: Record<string, string> = {
  LINEAR: "Foizli",
  STEPS: "Pog‘onali jadval",
  DEDUCTION: "Ayirmali",
  RUBRIC: "Rubrika",
  BOOLEAN: "Ha / yo‘q",
};
export const kpiEligibilityNames: Record<string, string> = {
  WAITING: "Ma’lumot kutilmoqda",
  ELIGIBLE: "Baholanadi",
  NOT_EVALUATED: "Baholanmaydi",
  PROBATION: "Sinov davri",
  EXCLUDED: "Chiqarilgan",
};
export const kpiFormat = (n: number | null | undefined, digits = 1) =>
  n === null || n === undefined
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: digits }).format(
        n,
      );
export const kpiPercent = (c: KpiCriterion, v: number) => {
  let p = 0;
  if (c.method === "LINEAR")
    p = c.target === c.zero ? 0 : ((v - c.zero) / (c.target - c.zero)) * 100;
  else if (c.method === "STEPS")
    p =
      [...c.steps].sort((a, b) => b.from - a.from).find((x) => v >= x.from)
        ?.percent || 0;
  else if (c.method === "DEDUCTION")
    p = c.weight ? 100 - ((Math.max(0, v) * c.deduction) / c.weight) * 100 : 0;
  else if (c.method === "BOOLEAN") p = v >= c.target ? 100 : 0;
  else p = c.rubric.find((x) => x.level === v)?.percent || 0;
  return Math.round(Math.max(0, Math.min(100, p)) * 100) / 100;
};
export const kpiRubric = (): KpiRubric[] =>
  [1, 2, 3, 4, 5].map((level, i) => ({
    level,
    percent: i * 25,
    description: [
      "Talab bajarilmagan",
      "Qisman bajarilgan",
      "Asosiy talab bajarilgan",
      "Yaxshi bajarilgan",
      "To‘liq va sifatli bajarilgan",
    ][i],
  }));
