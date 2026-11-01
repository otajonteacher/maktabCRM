import { Prisma } from "@prisma/client";
import { schoolNow } from "./journal-rules";
export const defaultJournalSettings = {
  currentWeight: 40,
  controlWeight: 35,
  finalWeight: 25,
  passingScore: 56,
  correctionDays: 3,
  notifyParents: true,
  blockAbsent: true,
  types: [
    { code: "KN", name: "Kundalik baho", group: "CURRENT" },
    { code: "OG", name: "Og‘zaki javob", group: "CURRENT" },
    { code: "MI", name: "Mustaqil ish", group: "CURRENT" },
    { code: "NI", name: "Nazorat ishi", group: "CONTROL" },
    { code: "CI", name: "Chorak imtihoni", group: "FINAL" },
  ],
};
export type JournalSettings = typeof defaultJournalSettings;
export function journalSettings(value: unknown): JournalSettings | null {
  return value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "currentWeight" in value
    ? (value as JournalSettings)
    : null;
}
export async function globalJournalPolicy(
  tx: Prisma.TransactionClient,
  sid: string,
  yearId: string,
  date: Date,
) {
  return tx.gradingPolicy.findFirst({
    where: {
      schoolId: sid,
      academicYearId: yearId,
      subjectId: null,
      effectiveFrom: { lte: date },
    },
    orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }, { id: "desc" }],
  });
}
export function correctionOpen(date: string, days = 3, now = new Date()) {
  const today = schoolNow(now).date,
    age = (Date.parse(today) - Date.parse(date)) / 86400000;
  return age >= 0 && age <= days;
}
