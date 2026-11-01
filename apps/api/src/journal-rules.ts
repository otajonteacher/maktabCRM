import { HttpException } from "@nestjs/common";
export class JournalError extends HttpException {
  constructor(code: string, status = 409) {
    super(
      { code, message: messages[code] || "Jurnal amali bajarilmadi." },
      status,
    );
  }
}
const messages: Record<string, string> = {
  JOURNAL_ABSENT:
    "Davomatda kelmagan yoki sababli o‘quvchiga ball qo‘yib bo‘lmaydi. Nazorat ishida qatnashmadi holatini tanlang.",
  JOURNAL_UNGRADED: "Bu fan baholanmaydi. Fan rejasini tekshiring.",
  JOURNAL_EXAM_LOCKED:
    "Imtihon bahosi Imtihonlar bo‘limida direktor tasdig‘i orqali o‘zgartiriladi.",
  JOURNAL_CLOSED: "Jurnal yopiq. Shu dars uchun vaqtli ruxsat talab qilinadi.",
  JOURNAL_TERM_CLOSED:
    "Chorak yopilgan. Avval chorakni vakolat bilan qayta oching.",
  JOURNAL_FUTURE: "Kelgusi darsga baho yoki davomat kiritib bo‘lmaydi.",
  JOURNAL_STALE:
    "Jurnal boshqa foydalanuvchi tomonidan yangilangan. O‘zgarishlaringizni saqlab, ma’lumotni qayta oching.",
  JOURNAL_REASON:
    "Saqlangan ma’lumotni yoki yopiq sanadagi jurnalni o‘zgartirish sababini kiriting.",
  JOURNAL_ROSTER: "Tanlangan o‘quvchi shu dars ro‘yxatiga kirmaydi.",
  JOURNAL_MARK:
    "Ball 0–100 oralig‘idagi butun son bo‘lsin. Baholanmagan holatda ball bo‘lmaydi.",
  JOURNAL_POLICY:
    "Formula sozlanmagan yoki hisoblash uchun ma’lumot yetarli emas. Baholash siyosatini tekshiring.",
  JOURNAL_POLICY_TARGET:
    "Bu chorak uchun siyosat mavjud. O‘sha sananing so‘nggi versiyasini tanlab tahrirlang.",
  JOURNAL_POLICY_DATE:
    "Formula o‘quv yilidagi chorak boshidan amal qilishi kerak. Yopilgan natijalar o‘zgarmaydi.",
  JOURNAL_RETAKE:
    "Qayta topshirish shu fan, guruh va chorakdagi oldingi asosiy ishga bog‘lanishi kerak.",
  JOURNAL_LIMIT: "Tanlov juda katta. Davr yoki qidiruvni toraytiring.",
  JOURNAL_SOURCE:
    "Bu sana va dars bir-biriga mos emas yoki o‘qituvchi biriktiruvi amal qilmaydi.",
  JOURNAL_GRANT:
    "Ruxsat shu dars o‘qituvchisiga va kelajakdagi tugash vaqtiga ega bo‘lishi kerak.",
  JOURNAL_ACCOUNT: "Profil allaqachon akkauntga bog‘langan yoki login band.",
  JOURNAL_AUTHOR:
    "Oldingi o‘qituvchining bahosini o‘zgartirish uchun ma’mur vakolati kerak.",
};
export const stamp = (d: Date) => d.toISOString().slice(0, 10);
export const schoolNow = (now = new Date()) => ({
  date: new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now),
  minute:
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tashkent",
        hour: "2-digit",
        hourCycle: "h23",
      }).format(now),
    ) *
      60 +
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tashkent",
        minute: "2-digit",
      }).format(now),
    ),
});
export function dayOpen(date: string, now = new Date()) {
  const t = schoolNow(now);
  return date === t.date && t.minute < 1200;
}
export function rounded(sum: number, count: number, rounding: string) {
  if (!count) return null;
  const factor = rounding === "ONE_DECIMAL" ? 10 : 1;
  return Math.floor((sum * factor * 2 + count) / (count * 2)) / factor;
}
export type ResultSource = {
  id: string;
  assessmentId: string;
  rootId: string | null;
  score: number;
  date: string;
  updatedAt: string;
  attemptAt?: string;
  kind: string;
  name: string;
};
export function calculate(
  sources: ResultSource[],
  policy: {
    minimumCount: number;
    retake: string;
    rounding: string;
    settings?: unknown;
  } | null,
) {
  const works = new Map<string, ResultSource>();
  for (const s of [...sources].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.attemptAt || a.updatedAt).localeCompare(b.attemptAt || b.updatedAt) ||
      (a.assessmentId === b.rootId
        ? -1
        : b.assessmentId === a.rootId
          ? 1
          : 0) ||
      a.id.localeCompare(b.id),
  )) {
    const key = s.rootId || s.assessmentId,
      prev = works.get(key);
    if (!prev || policy?.retake !== "BEST" || s.score >= prev.score)
      works.set(key, s);
  }
  const used = [...works.values()],
    sum = used.reduce((v, x) => v + x.score, 0),
    count = used.length;
  const settings = policy?.settings as
    | { currentWeight: number; controlWeight: number; finalWeight: number }
    | undefined;
  if (settings) {
    const components = Object.fromEntries(
      ["CURRENT", "CONTROL", "FINAL"].map((kind) => {
        const list = used.filter((x) => x.kind === kind);
        return [
          kind,
          {
            count: list.length,
            sum: list.reduce((a, x) => a + x.score, 0),
            average: list.length
              ? list.reduce((a, x) => a + x.score, 0) / list.length
              : null,
          },
        ];
      }),
    );
    const weights = {
      CURRENT: settings.currentWeight,
      CONTROL: settings.controlWeight,
      FINAL: settings.finalWeight,
    };
    const complete = Object.entries(weights).every(
      ([k, w]) => !w || components[k].average !== null,
    );
    const weighted = complete
      ? Object.entries(weights).reduce(
          (v, [k, w]) => v + ((components[k].average || 0) * w) / 100,
          0,
        )
      : null;
    let numerator = 0n,
      denominator = 1n;
    if (complete) {
      for (const [k, w] of Object.entries(weights)) {
        if (!w) continue;
        const c = BigInt(components[k].count);
        numerator =
          numerator * c + BigInt(components[k].sum) * BigInt(w) * denominator;
        denominator *= c;
      }
      denominator *= 100n;
    }
    const value =
      weighted === null
        ? null
        : Number((2n * numerator + denominator) / (2n * denominator));
    return {
      sum,
      count,
      average: value,
      value,
      status:
        components.CURRENT.count < policy!.minimumCount
          ? "INSUFFICIENT"
          : !complete
            ? "INCOMPLETE"
            : "READY",
      sources: used,
      components,
    };
  }
  return {
    sum,
    count,
    average: count ? rounded(sum, count, "ONE_DECIMAL") : null,
    value:
      policy && count >= policy.minimumCount
        ? rounded(sum, count, policy.rounding)
        : null,
    status: !policy
      ? "NO_POLICY"
      : count < policy.minimumCount
        ? "INSUFFICIENT"
        : "READY",
    sources: used,
  };
}
