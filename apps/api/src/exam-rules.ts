import { HttpException } from "@nestjs/common";
import { randomInt } from "node:crypto";
export class ExamError extends HttpException {
  constructor(message: string, status = 409) {
    super({ message }, status);
  }
}
export function examFail(message: string, status = 409): never {
  throw new ExamError(message, status);
}
export type ExamQuestionSnapshot = {
  id: string;
  text: string;
  kind: string;
  options: string[];
  answer: number | null;
  answerData?: unknown;
  image?: string | null;
  explanation?: string;
  maxPoints: number;
  version: number;
};
export type ExamAnswer = {
  questionId: string;
  choice?: number;
  choices?: number[];
  text?: string;
};
export type ExamGrade = {
  questionId: string;
  points: number;
};
export function shuffle<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export function numericAnswer(v: string) {
  const raw = v.trim().replace(",", ".");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
  const negative = raw.startsWith("-");
  const [integer, fraction = ""] = raw.replace(/^[+-]/, "").split(".");
  const whole = integer.replace(/^0+/, "") || "0",
    decimal = fraction.replace(/0+$/, "");
  return (
    (negative && (whole !== "0" || decimal) ? "-" : "") +
    whole +
    (decimal ? "." + decimal : "")
  );
}
export function pointsOf(
  questions: ExamQuestionSnapshot[],
  answers: ExamAnswer[],
  manual?: ExamGrade[],
) {
  const ids = new Set(questions.map((q) => q.id));
  if (
    new Set(answers.map((a) => a.questionId)).size !== answers.length ||
    answers.some((a) => !ids.has(a.questionId))
  )
    examFail("Javoblar savollarga mos emas.", 400);
  if (
    manual &&
    (new Set(manual.map((a) => a.questionId)).size !== manual.length ||
      manual.some((a) => !ids.has(a.questionId)))
  )
    examFail("Baholash savollarga mos emas.", 400);
  let pending = false;
  const grading = questions.map((q) => {
    const a = answers.find((a) => a.questionId === q.id),
      m = manual?.find((m) => m.questionId === q.id);
    if (["CHOICE", "BOOLEAN"].includes(q.kind)) {
      if (
        a &&
        (a.choices !== undefined ||
          a.text !== undefined ||
          (a.choice !== undefined &&
            (a.choice < 0 || a.choice >= q.options.length)))
      )
        examFail("Javob varianti noto‘g‘ri.", 400);
      const points = a?.choice === q.answer ? q.maxPoints : 0;
      if (m && m.points !== points)
        examFail("Test javobi server tomonidan tekshiriladi.", 400);
      return { questionId: q.id, points };
    }
    if (q.kind === "MULTI" || q.kind === "SHORT") {
      let correct = false;
      if (q.kind === "MULTI") {
        if (
          a &&
          (a.choice !== undefined ||
            a.text !== undefined ||
            a.choices?.some((v) => v < 0 || v >= q.options.length))
        )
          examFail("Ko‘p javob variantlari noto‘g‘ri.", 400);
        const expected = q.answerData as number[];
        const given = a?.choices || [];
        if (new Set(given).size !== given.length)
          examFail("Takroriy variant.", 400);
        correct =
          given.length > 0 &&
          given.length === expected.length &&
          given.every((n) => expected.includes(n));
      } else {
        if (a && (a.choice !== undefined || a.choices !== undefined))
          examFail("Qisqa javob matn yoki son bo‘lsin.", 400);
        const rule = q.answerData as { mode: string; value: string };
        const value = a?.text?.trim() || "";
        correct =
          !!value &&
          (rule.mode === "NUMBER"
            ? numericAnswer(value) !== null &&
              numericAnswer(value) === numericAnswer(rule.value)
            : value.normalize("NFKC").toLocaleLowerCase("uz") ===
              rule.value.normalize("NFKC").trim().toLocaleLowerCase("uz"));
      }
      const points = correct ? q.maxPoints : 0;
      if (m && m.points !== points)
        examFail("Avtomatik javob serverda tekshiriladi.", 400);
      return { questionId: q.id, points };
    }
    if (a?.choice !== undefined || a?.choices !== undefined)
      examFail("Yozma javob kutilmoqda.", 400);
    if (!m) pending = true;
    if (m && (m.points < 0 || m.points > q.maxPoints))
      examFail("Savol bali belgilangan chegaradan oshdi.", 400);
    return { questionId: q.id, points: m?.points ?? 0 };
  });
  const max = questions.reduce((sum, q) => sum + q.maxPoints, 0),
    score = grading.reduce((sum, g) => sum + g.points, 0);
  return {
    grading,
    rawScore: pending ? null : score,
    percent: pending ? null : max ? Math.round((score * 100) / max) : null,
  };
}
export function publicQuestions(questions: ExamQuestionSnapshot[]) {
  return questions.map((q) => ({
    id: q.id,
    text: q.text,
    kind: q.kind,
    options: q.options,
    maxPoints: q.maxPoints,
    ...(q.image ? { image: q.image } : {}),
  }));
}
export const examStamp = (d: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
