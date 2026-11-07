import { createHash } from "node:crypto";
import {
  KpiTemplateSpec,
  KpiCriterionSpec,
  KpiSettingsSpec,
  kpiSourceReady,
} from "./kpi-studio-dto";
import { fail } from "./community-core";
import { canonical } from "./crypto";
export const kpiRound = (n: number) =>
  Math.round((n + Number.EPSILON) * 100) / 100;
export const kpiHash = (v: unknown) =>
  createHash("sha256").update(canonical(v)).digest("hex");
export const criteriaOf = (s: KpiTemplateSpec) =>
  s.groups.flatMap((g) =>
    g.criteria.map((c) => ({
      ...c,
      groupKey: g.key,
      groupName: g.name,
      groupColor: g.color,
    })),
  );
export function validateKpiSpec(s: KpiTemplateSpec) {
  const keys = new Set<string>(),
    groupKeys = new Set<string>();
  let total = 0,
    points = 0,
    active = 0;
  if (
    !(
      s.settings.excellent > s.settings.good &&
      s.settings.good > s.settings.satisfactory
    ) ||
    s.settings.commentLow >= s.settings.commentHigh
  )
    fail("Darajalar va izoh chegaralarini tekshiring.");
  for (const g of s.groups) {
    if (groupKeys.has(g.key)) fail("Guruh kaliti takrorlangan.");
    groupKeys.add(g.key);
    let weight = 0;
    for (const c of g.criteria) {
      if (keys.has(c.key)) fail("Mezon kaliti takrorlangan.");
      keys.add(c.key);
      if (c.status !== "ACTIVE") {
        if (c.weight !== 0) fail("Qoralama yoki arxiv mezon vazni 0 bo‘lsin.");
        continue;
      }
      active++;
      weight += c.weight;
      if (!kpiSourceReady(c.source) && c.weight > 0)
        fail("Ulanmagan manbaga ball ajratilmaydi.");
      if (
        (c.type === "MANUAL" && c.source !== "MANUAL") ||
        (c.type !== "MANUAL" && c.source === "MANUAL")
      )
        fail("Mezon turi va manbasi mos emas.");
      if (
        (c.type === "MANUAL" && !["RUBRIC", "BOOLEAN"].includes(c.method)) ||
        (c.type !== "MANUAL" && c.method === "RUBRIC")
      )
        fail("Avtomatik va qo‘lda hisoblash usulini tekshiring.");
      if (c.method === "LINEAR" && c.zero === c.target)
        fail("Nol va to‘liq ball chegarasi farq qilsin.");
      if (
        c.method === "STEPS" &&
        (!c.steps.length ||
          new Set(c.steps.map((x) => x.from)).size !== c.steps.length)
      )
        fail("Pog‘onali jadval chegaralari takrorlanmasin.");
      if (
        c.type !== "AUTO" &&
        c.method !== "BOOLEAN" &&
        (!c.rubric.length ||
          new Set(c.rubric.map((x) => x.level)).size !== c.rubric.length)
      )
        fail("Rubrika darajalari va ta’riflarini kiriting.");
      if (c.source === "POINTS") {
        points++;
        if (c.weight > 5) fail("Jarima va rag‘bat mezoni ko‘pi bilan 5 ball.");
      }
    }
    if (kpiRound(weight) !== g.weight)
      fail(g.name + ": mezon ballari guruh vazniga teng bo‘lsin.");
    total += g.weight;
  }
  if (keys.size > 40 || active > 30 || !active)
    fail("Faol mezonlar 1–30 ta bo‘lsin.");
  if (kpiRound(total) !== 100) fail("Vaznlar yig‘indisi 100 ball bo‘lsin.");
  if (points > 1) fail("Jarima va rag‘bat faqat bitta mezonda hisoblanadi.");
}
export function criterionPercent(c: KpiCriterionSpec, value: number) {
  let p = 0;
  if (c.method === "LINEAR") p = ((value - c.zero) / (c.target - c.zero)) * 100;
  else if (c.method === "STEPS") {
    const row = [...c.steps]
      .sort((a, b) => b.from - a.from)
      .find((x) => value >= x.from);
    p = row?.percent || 0;
  } else if (c.method === "DEDUCTION")
    p = c.weight
      ? 100 - ((Math.max(0, value) * c.deduction) / c.weight) * 100
      : 0;
  else if (c.method === "BOOLEAN") p = value >= c.target ? 100 : 0;
  else p = c.rubric.find((x) => x.level === value)?.percent || 0;
  return kpiRound(Math.max(0, Math.min(100, p)));
}
export const rubricDefault = () =>
  [1, 2, 3, 4, 5].map((level, i) => ({
    level,
    percent: i * 25,
    description: [
      "Talab bajarilmagan",
      "Qisman bajarilgan",
      "Asosiy talab bajarilgan",
      "Yaxshi va dalil bilan bajarilgan",
      "To‘liq va sifatli bajarilgan",
    ][i],
  }));
function criterion(
  key: string,
  name: string,
  weight: number,
  source: KpiCriterionSpec["source"],
  zero = 0,
  target = 100,
): KpiCriterionSpec {
  return {
    key,
    name,
    weight,
    source,
    type: source === "MANUAL" ? "MANUAL" : "AUTO",
    method: source === "MANUAL" ? "RUBRIC" : "LINEAR",
    zero,
    target,
    deduction: 2,
    automaticShare: 50,
    status: "ACTIVE",
    steps: [],
    rubric: source === "MANUAL" ? rubricDefault() : [],
    subjectIds: [],
    position: "",
    homeroomOnly: false,
  };
}
export function starterKpi(family: string): KpiTemplateSpec {
  const settings = new KpiSettingsSpec();
  if (family !== "TEACHER") {
    const info: Record<string, [string, string[]]> = {
      DEPUTY: ["Zavuch KPI shabloni", ["OIBDO", "MMIBDO"]],
      FINANCE: ["Buxgalter va kassir KPI shabloni", ["ACCOUNTANT", "CASHIER"]],
      OTHER: ["Boshqa xodimlar KPI shabloni", ["OTHER"]],
    };
    const [name, staffTypes] = info[family] || info.OTHER;
    return {
      name,
      staffTypes,
      settings,
      groups: [
        {
          key: "performance",
          name: "Ish sifati va natija",
          color: "#35559c",
          weight: 50,
          criteria: [
            criterion(
              "quality",
              "Ish sifati va vazifalar bajarilishi",
              30,
              "MANUAL",
            ),
            criterion(
              "timely",
              "Vazifalarni o‘z vaqtida bajarish",
              20,
              "MANUAL",
            ),
          ],
        },
        {
          key: "discipline",
          name: "Intizom va hamkorlik",
          color: "#17764e",
          weight: 30,
          criteria: [
            criterion("discipline", "Mehnat intizomi", 15, "MANUAL"),
            criterion("team", "Jamoa bilan hamkorlik", 15, "MANUAL"),
          ],
        },
        {
          key: "development",
          name: "Rivojlanish va tashabbus",
          color: "#e4ac00",
          weight: 15,
          criteria: [
            criterion(
              "development",
              "Malaka oshirish va tashabbus",
              15,
              "MANUAL",
            ),
          ],
        },
        {
          key: "points",
          name: "Sinf intizomi",
          color: "#8997ae",
          weight: 5,
          criteria: [
            criterion(
              "points",
              "Sinfdagi bir o‘quvchiga intizom balansi",
              5,
              "POINTS",
              -10,
              0,
            ),
          ],
        },
      ],
    };
  }
  return {
    name: "O‘qituvchi · KPI shabloni",
    staffTypes: ["TEACHER"],
    settings,
    groups: [
      {
        key: "learning",
        name: "O‘quv natijalari",
        color: "#35559c",
        weight: 45,
        criteria: [
          criterion(
            "learning_average",
            "Sinf o‘rtacha bahosi",
            15,
            "LEARNING",
            70,
            90,
          ),
          criterion(
            "growth",
            "Oldingi chorakka nisbatan o‘sish",
            20,
            "GROWTH",
            0,
            10,
          ),
          criterion(
            "peer_growth",
            "Parallel sinflarga nisbatan o‘sish",
            5,
            "PEER_GROWTH",
            -5,
            5,
          ),
          criterion("exam", "Imtihon o‘rtachasi", 5, "EXAM", 60, 85),
        ],
      },
      {
        key: "discipline",
        name: "Intizom va hisobot",
        color: "#17764e",
        weight: 25,
        criteria: [
          criterion(
            "attendance",
            "Davomatni o‘z vaqtida belgilash",
            13,
            "ATTENDANCE",
            80,
            100,
          ),
          criterion("journal", "Jurnalni to‘ldirish", 12, "JOURNAL", 60, 95),
        ],
      },
      {
        key: "methodical",
        name: "Metodik faollik",
        color: "#dfac00",
        weight: 15,
        criteria: [
          criterion("open_lesson", "Ochiq dars", 8, "MANUAL"),
          criterion("training", "Malaka oshirish", 7, "MANUAL"),
        ],
      },
      {
        key: "educational",
        name: "Tarbiyaviy ishlar",
        color: "#7040a4",
        weight: 10,
        criteria: [
          {
            ...criterion("homeroom", "Sinf rahbari ishi", 6, "MANUAL"),
            homeroomOnly: true,
          },
          criterion("events", "Tadbirlar", 4, "MANUAL"),
        ],
      },
      {
        key: "feedback",
        name: "Ota-ona va o‘quvchi fikri",
        color: "#b42e25",
        weight: 0,
        criteria: [
          {
            ...criterion("survey", "So‘rov natijasi", 0, "SURVEY"),
            status: "DRAFT",
          },
        ],
      },
      {
        key: "points",
        name: "Sinf intizomi",
        color: "#8997ae",
        weight: 5,
        criteria: [
          criterion(
            "points",
            "Sinfdagi bir o‘quvchiga intizom balansi",
            5,
            "POINTS",
            -10,
            0,
          ),
        ],
      },
    ],
  };
}
export type KpiAutoMeasure = {
  key: string;
  value: number | null;
  percent: number | null;
  points: number | null;
  detail: string;
  count: number;
  months: { month: string; value: number | null; detail: string }[];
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
export type KpiComputedMeasure = {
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
  resolutionVersion: number;
  ratings: {
    evaluatorId: string;
    name: string;
    points: number;
    percent: number;
    comment: string;
    version: number;
  }[];
  resolution?: { mode: string; reason: string };
  months: KpiAutoMeasure["months"];
};
export type KpiComputed = {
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
  measures: KpiComputedMeasure[];
  calculatedAt: string;
  rank?: number | null;
  previousScore?: number | null;
  change?: number | null;
};
export const kpiLevel = (score: number, s: KpiSettingsSpec) =>
  score >= s.excellent
    ? "EXCELLENT"
    : score >= s.good
      ? "GOOD"
      : score >= s.satisfactory
        ? "SATISFACTORY"
        : "LOW";

export const kpiDay = (s: string, n = 1) =>
  new Date(new Date(s + "T00:00:00Z").getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
