import { SettingsError } from "./settings-rules";
import { dateOnly, schoolToday } from "./student-rules";
export const greetingTemplates = {
  SIMPLE:
    "Hurmatli {ism}! {maktab} jamoasi sizni tug‘ilgan kuningiz bilan chin dildan tabriklaydi. Sizga sog‘liq, baxt va ish faoliyatingizda yangi muvaffaqiyatlar tilaymiz!",
  FORMAL:
    "Hurmatli {ism}! Sizni tavallud ayyomingiz bilan {maktab} jamoasi nomidan samimiy tabriklaymiz. Sizga mustahkam sog‘liq, oilaviy farovonlik va sharafli mehnatingizda yuksak zafarlar tilaymiz.",
  JUBILEE:
    "Hurmatli {ism}! {maktab} jamoasi sizni qutlug‘ jubileyingiz bilan tabriklaydi. Sizga uzoq umr, sihat-salomatlik va oilaviy baxt tilaymiz!",
};
export function birthdayOccurrence(birth: Date, year: number) {
  const month = birth.getUTCMonth(),
    day = Math.min(
      birth.getUTCDate(),
      new Date(Date.UTC(year, month + 1, 0)).getUTCDate(),
    );
  return new Date(Date.UTC(year, month, day));
}
export function birthdayInfo(birth: Date, today = schoolToday()) {
  const now = dateOnly(today),
    thisYear = now.getUTCFullYear(),
    current = birthdayOccurrence(birth, thisYear),
    next = current < now ? birthdayOccurrence(birth, thisYear + 1) : current,
    turningAge = next.getUTCFullYear() - birth.getUTCFullYear();
  return {
    day: birth.getUTCDate(),
    month: birth.getUTCMonth() + 1,
    age: thisYear - birth.getUTCFullYear() - (current > now ? 1 : 0),
    turningAge,
    days: Math.round((next.getTime() - now.getTime()) / 86400000),
    nextDate: next.toISOString().slice(0, 10),
    jubilee: [30, 40, 50, 55, 60].includes(turningAge),
  };
}
export function validateGreeting(template: string) {
  const variables = [...template.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  if (
    variables.some((v) => !["ism", "maktab"].includes(v)) ||
    /\b\d+\s*(yosh|лет|years? old)\b/i.test(template)
  )
    throw new SettingsError(
      "Faqat {ism} va {maktab} o‘zgaruvchilari ishlatiladi. Xabarda yosh yozilmaydi.",
    );
}
export function renderGreeting(
  template: string,
  firstName: string,
  schoolName: string,
) {
  validateGreeting(template);
  return template
    .replace(/\{ism\}/g, () => firstName)
    .replace(/\{maktab\}/g, () => schoolName);
}
export function greetingSchedule(local?: string) {
  if (!local) return new Date();
  const date = new Date(local + ":00+05:00");
  if (
    !Number.isFinite(date.getTime()) ||
    local !==
      new Date(date.getTime() + 5 * 3600000).toISOString().slice(0, 16) ||
    date.getTime() < Date.now() ||
    date.getTime() > Date.now() + 366 * 86400000
  )
    throw new SettingsError("Kelajakdagi to‘g‘ri vaqtni tanlang (1 yilgacha).");
  return date;
}
