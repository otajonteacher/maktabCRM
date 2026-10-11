import { api } from "./api";
import { today } from "./students";
export type Person = {
  id: string;
  employeeNo?: string;
  studentNo?: string;
  lastName: string;
  firstName: string;
  middleName: string;
};
export type Mode = "WHOLE_CLASS" | "INTERNAL_GROUP" | "LEVEL_GROUP";
export const modeNames: Record<Mode, string> = {
  WHOLE_CLASS: "Butun sinf",
  INTERNAL_GROUP: "Sinf ichidagi guruh",
  LEVEL_GROUP: "Daraja guruhi",
};
export type Subject = {
  id: string;
  code: string;
  name: string;
  active: boolean;
};
export type Plan = {
  id: string;
  classId: string;
  subjectId: string;
  schemeId: string | null;
  mode: Mode;
  startDate: string;
  endDate: string;
  version: number;
  schoolClass: { id: string; code: string };
  subject: Subject;
  teacher: Person | null;
};
export type Scheme = {
  id: string;
  academicYearId: string;
  subjectId: string;
  code: string;
  name: string;
  mode: Mode;
  startDate: string;
  endDate: string;
  active: boolean;
  version: number;
  subject: Subject;
  plans: Plan[];
};
export type Group = {
  members?: number;
  id: string;
  schemeId: string;
  deletedAt: string | null;
  code: string;
  name: string;
  level: string;
  capacity: number;
  startDate: string;
  endDate: string;
  active: boolean;
  version: number;
};
export type GroupDetail = Group & {
  members: number;
  blockingMembers: number;
  teachers: {
    id: string;
    startDate: string;
    endDate: string;
    teacher: Person;
  }[];
};
export type RosterRow = Person & {
  studentNo: string;
  classCode: string;
  status: string;
  groupId: string | null;
  groupCode: string | null;
  startDate: string | null;
  endDate: string | null;
};
export type OffsetPage<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
  hasNext: boolean;
};
export type HistoryRow = {
  id: string;
  startDate: string;
  endDate: string;
  student: Person;
  plan: { schoolClass: { code: string } };
};
export const fullName = (p: Person) =>
  [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
export const dateValue = (v: string) => v.slice(0, 10);
export function inclusiveEnd(v: string) {
  return new Date(new Date(v).getTime() - 86400000).toISOString().slice(0, 10);
}
export const currentPeriod = (start: string, end: string) =>
  dateValue(start) <= today() && dateValue(end) > today();
export function periodText(start: string, end: string) {
  return dateValue(start) >= dateValue(end)
    ? "Bekor qilingan"
    : `${dateValue(start)} — ${inclusiveEnd(end)}`;
}
export async function downloadGroupTemplate() {
  const response = await fetch("/api/imports/groups/template", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    if (response.status === 401) window.location.assign("/login");
    throw Error("Excel namunasini yuklab bo‘lmadi. Qayta urinib ko‘ring.");
  }
  const url = URL.createObjectURL(await response.blob()),
    link = document.createElement("a");
  link.href = url;
  link.download = "guruhlar-v2.xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function teachers(subjectId: string, signal?: AbortSignal) {
  return (
    await api<{ items: Person[] }>(
      "/groups/teachers?" + new URLSearchParams({ subjectId }),
      { signal },
    )
  ).items;
}

export type GroupAvailability = {
  defaults: { code: string; name: string; sequence: number };
  pupils: number | null;
  reserved: number | null;
  remaining: number;
  unavailableTeacherIds: string[];
  teacherUsage: { teacherId: string; groups: number }[];
};
export function groupAvailability(
  scheme: Scheme,
  startDate: string,
  endDate: string,
  excludeGroupId?: string,
  signal?: AbortSignal,
) {
  return api<GroupAvailability>(
    "/groups/schemes/" +
      scheme.id +
      "/availability?" +
      new URLSearchParams({
        startDate,
        endDate,
        ...(excludeGroupId ? { excludeGroupId } : {}),
      }),
    { signal },
  );
}

export type GroupMode = "INTERNAL_GROUP" | "LEVEL_GROUP";
export function schemeHeading(scheme: Scheme) {
  const codes = [...scheme.plans]
    .sort((a, b) =>
      a.schoolClass.code.localeCompare(b.schoolClass.code, "uz", {
        numeric: true,
      }),
    )
    .map((p) => p.schoolClass.code);
  return `${scheme.subject.name} — ${codes.join(", ")} ${scheme.mode === "LEVEL_GROUP" ? "daraja guruhlari" : "sinf guruhlari"}`;
}
