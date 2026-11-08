import { schoolClock } from "./school-clock";
export type JournalCompletionSource = {
  date: string;
  topic: string | null;
  completedAt: Date | null;
  participants: number;
};
export const journalDeadline = (date: string) =>
  new Date(new Date(date + "T00:00:00Z").getTime() + 3 * 86400000)
    .toISOString()
    .slice(0, 10);
export const journalIsDue = (l: JournalCompletionSource, today: string) =>
  !!l.completedAt || journalDeadline(l.date) < today;
export const journalIsTimely = (l: JournalCompletionSource) =>
  !!l.topic?.trim() &&
  !!l.completedAt &&
  l.participants > 0 &&
  schoolClock(l.completedAt).date <= journalDeadline(l.date);
