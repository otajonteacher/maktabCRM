export type Status = "PRESENT" | "LATE" | "ABSENT" | "EXCUSED" | "UNKNOWN";
export const labels: Record<Status, string> = {
  PRESENT: "Keldi",
  LATE: "Kechikdi",
  ABSENT: "Kelmadi",
  EXCUSED: "Sababli",
  UNKNOWN: "Belgilanmagan",
};
export const letters: Record<Status, string> = {
  PRESENT: "K",
  LATE: "L",
  ABSENT: "A",
  EXCUSED: "S",
  UNKNOWN: "—",
};
export const reasons: Record<string, string> = {
  ILLNESS: "Kasallik",
  FAMILY: "Oilaviy",
  COMPETITION: "Musobaqa / olimpiada",
  OTHER: "Boshqa",
};
export type AttendanceMeta = {
  access: { manage: boolean; staffId: string | null; homerooms: string[] };
  classes: { id: string; code: string; grade: number; homeroom: string }[];
  date: string;
  serverNow: string;
};
export type Lesson = {
  sourceId: string;
  lessonId: string | null;
  scopeId: string;
  ordinal: number;
  startMinute: number;
  endMinute: number;
  teacher: string;
  teacherId: string;
  subject: string;
  room: string;
  classes: { id: string; code: string }[];
  group: string;
  substitution: boolean;
  count: number;
  known: number;
  finalized: boolean;
  version: number;
  editable: boolean;
  updatedAt: string | null;
};
export type Pupil = {
  id: string;
  studentNo: string;
  firstName: string;
  lastName: string;
  classId: string;
  classCode: string;
  status: Status;
  note: string;
  excuse: { id: string; reason: string; application: boolean; version:number; schoolDuty:boolean } | null;
  firstStatus: Status | null;
  firstOrdinal: number | null;
  previous: { status: Status; note: string } | null;
};
export type Detail = Lesson & {
  date: string;
  editable: boolean;
  lock: string;
  rows: Pupil[];
  serverNow: string;
};
export type Edit = {
  studentId: string;
  status: Exclude<Status, "UNKNOWN">;
  minutes?: number;
  excuse?: string;
  note: string;
};
export type School = {
  date: string;
  serverNow: string;
  stats: {
    present: number;
    known: number;
    total: number;
    rate: number | null;
    missing: number;
    absent: number;
    excused: number;
    skipped: number;
  };
  lessons: (Lesson & { present: number; absent: number; excused: number })[];
  missing: Lesson[];
};
export type Monthly = {
  classId: string;
  classCode: string;
  month: string;
  rate: number | null;
  absent: number;
  excused: number;
  days: string[];
  risks: { id: string; name: string; days: number }[];
  rows: {
    id: string;
    studentNo: string;
    firstName: string;
    lastName: string;
    days: {
      date: string;
      status: Status;
      late: boolean;
      skip: boolean;
      lessons?: {
        sourceId: string;
        ordinal: number;
        subject: string;
        status: Status;
        note: string;
      }[];
    }[];
    absent: number;
    excused: number;
    late: number;
    skipped: number;
    known: number;
    present: number;
    rate: number | null;
    risk: number;
  }[];
};
export type Excuses = {
  students: {
    id: string;
    studentNo: string;
    firstName: string;
    lastName: string;
    classId: string;
    classCode: string;
  }[];
  items: {
    id: string;
    studentId: string;
    startDate: string;
    endDate: string;
    reason: string;
    note: string;
    application: boolean;
    cancelled: boolean;
    version: number;
  }[];
};
export const post = (body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
});
export const name = (p: { firstName: string; lastName: string }) =>
  p.lastName + " " + p.firstName;
export const time = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
export const civil = (d: string) =>
  d.slice(8) + "." + d.slice(5, 7) + "." + d.slice(0, 4);
export const dateShift = (d: string, n: number) =>
  new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
export function monthDates(month: string): string[] {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const end = new Date(month + "-01T00:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return Array.from({ length: end.getUTCDate() }, (_, i) =>
    month + "-" + String(i + 1).padStart(2, "0"),
  );
}
export function editRow(p: Pupil): Edit {
  const reason =
      p.excuse?.reason ??
      Object.entries(reasons).find(([, v]) => p.note.startsWith(v))?.[0],
    minutes = /^(\d+) daqiqa/.exec(p.note);
  return {
    studentId: p.id,
    status: p.excuse
      ? "EXCUSED"
      : p.status === "UNKNOWN"
        ? "PRESENT"
        : p.status,
    excuse: reason,
    minutes: minutes ? Number(minutes[1]) : undefined,
    note: p.note.replace(
      /^(\d+ daqiqa|Kasallik|Oilaviy|Musobaqa \/ olimpiada|Boshqa) · /,
      "",
    ),
  };
}
