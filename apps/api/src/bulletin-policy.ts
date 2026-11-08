import { CommunityError } from "./community-core";
import { Prisma } from "@prisma/client";
import { schoolClock } from "./school-clock";
import { BulletinTx } from "./bulletin-types";
import { dateOnly } from "./student-rules";
export const phone = (s: string) =>
  /^998\d{9}$/.test(s.replace(/\D/g, "")) ? s.replace(/\D/g, "") : "";
export const smsSegments = (s: string) =>
  s.length <= 70 ? 1 : Math.ceil(s.length / 67);
export function nextOpen(
  at: Date,
  settings: { quietStart: number; quietEnd: number },
  mandatory = false,
) {
  if (mandatory || settings.quietStart === settings.quietEnd) return at;
  const c = schoolClock(at),
    night = settings.quietStart > settings.quietEnd;
  const quiet = night
    ? c.minute >= settings.quietStart || c.minute < settings.quietEnd
    : c.minute >= settings.quietStart && c.minute < settings.quietEnd;
  if (!quiet) return at;
  const day = dateOnly(c.date);
  if (night && c.minute >= settings.quietStart)
    day.setUTCDate(day.getUTCDate() + 1);
  return new Date(
    day.toISOString().slice(0, 10) +
      "T" +
      String(Math.floor(settings.quietEnd / 60)).padStart(2, "0") +
      ":" +
      String(settings.quietEnd % 60).padStart(2, "0") +
      ":00+05:00",
  );
}
export function variables(text: string, values: Record<string, string>) {
  return text.replace(
    /\{([^{}]+)\}/g,
    (_all, key: string) =>
      values[key.replace(/[’'`ʻʼ]/g, "‘")] ?? "{" + key + "}",
  );
}
export function templateValid(text: string) {
  const keys = [...text.matchAll(/\{([^{}]+)\}/g)].map((m) =>
    m[1].replace(/[’'`ʻʼ]/g, "‘"),
  );
  return keys.every((k) =>
    [
      "o‘quvchi",
      "sinf",
      "sana",
      "qarz",
      "dars",
      "fan",
      "vaqt",
      "ball",
      "mezon",
    ].includes(k),
  );
}
export function optionalPreference(category: string) {
  return category === "ATTENDANCE"
    ? "attendance"
    : category === "GRADES"
      ? "grades"
      : category === "DISCIPLINE"
        ? "discipline"
        : "announcements";
}
export async function systemRule(tx: BulletinTx, sid: string, key: string) {
  return tx.bulletinRule.findUnique({
    where: { schoolId_key: { schoolId: sid, key } },
  });
}
export async function sourceEnabled(tx: BulletinTx, sid: string, key: string) {
  const rule = await systemRule(tx, sid, key);
  return rule?.enabled ?? true;
}
export function cap(rows: unknown[], max = 10000) {
  if (rows.length > max)
    throw new CommunityError("Tanlov katta. Filtr bilan toraytiring.", 413);
}
export const scopedIds = (ids: string[]) =>
  Prisma.join(
    ids.length
      ? ids.map((id) => Prisma.sql`${id}::uuid`)
      : [Prisma.sql`NULL::uuid`],
  );
