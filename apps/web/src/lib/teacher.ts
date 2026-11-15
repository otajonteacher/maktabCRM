import { api } from "./api";
import { loadJournalGrid } from "./journal-grid";
import type { JournalGrid } from "./journal";
export type TeacherProfile = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  middleName: string;
  phone: string;
  login: string;
  position: string;
  startDate: string;
  employmentStatus: string;
  subjects: { id: string; name: string }[];
  detail: {
    email: string;
    qualification: string;
    education: string;
    weeklyLimit: number;
  } | null;
};
export type TeacherHomeData = {
  date: string;
  lessons: {
    id: string | null;
    sourceId: string;
    scopeId: string;
    scopeName: string;
    subjectName: string;
    date: string;
    ordinal: number;
    topic: string;
    homework: string;
    marks: number;
    total: number;
    expected: number;
    complete: boolean;
  }[];
  attendance: { date: string; rate: number | null }[];
};
export const teacherToday = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" }).format(
    new Date(),
  );
export const teacherDate = (date: string) =>
  date.slice(8, 10) + "." + date.slice(5, 7);
export const teacherNumber = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("uz-UZ", { maximumFractionDigits: 1 });
export const teacherPost = (value: unknown) => ({
  method: "POST",
  body: JSON.stringify(value),
});
export function teacherGrid(
  scopeId: string,
  termId: string,
  signal: AbortSignal,
  range?: { from: string; to: string },
) {
  const query = new URLSearchParams({ scopeId, termId, ...range });
  return loadJournalGrid(
    (page) =>
      api<JournalGrid>("/journal/grid?" + query + "&page=" + page, { signal }),
    signal,
  );
}
