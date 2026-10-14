export type Quarter = {
  id: string;
  academicYearId: string;
  name: string;
  order: number;
  startDate: string;
  endDate: string;
  status: "PLANNED" | "OPEN" | "CLOSED";
  version: number;
};
export type QuarterPreview = {
  sourceTerm: Quarter;
  targetTerm: Quarter;
  sourceDate: string;
  startDate: string;
  endDate: string;
  fingerprint: string;
  items: {
    sourceId: string;
    slotId: string;
    startDate: string;
    endDate: string;
    weekday: number;
    ordinal: number;
    subject: SubjectRef;
    teacher: Name;
    room: RoomRef;
    group: { id: string; name: string; code: string } | null;
    classes: ClassRef[];
  }[];
};
export type Slot = {
  id: string;
  weekday: number;
  ordinal: number;
  startMinute: number;
  endMinute: number;
};
export type Bell = {
  id: string;
  academicYearId: string;
  name: string;
  shift: string;
  weekDays: number;
  startDate: string;
  endDate: string;
  version: number;
  slots: Slot[];
  allClasses: boolean;
  classes: { classId: string; schoolClass: ClassRef }[];
  visibleDates?: string[];
};
export type DraftTime = {
  weekday: number;
  ordinal: number;
  startMinute: number;
  endMinute: number;
};
// Default profiles are fallbacks, not class reservations. Only another
// dedicated profile overlapping the selected dates occupies a class.
export function occupiedBellClasses(
  profiles: Bell[],
  shift: string,
  start: string,
  end: string,
  exceptId?: string,
): Set<string> {
  return new Set(
    profiles
      .filter(
        (b) =>
          b.id !== exceptId &&
          !b.allClasses &&
          b.shift === shift &&
          b.startDate < b.endDate &&
          b.startDate.slice(0, 10) <= end &&
          b.endDate.slice(0, 10) > start,
      )
      .flatMap((b) => b.classes.map((c) => c.classId)),
  );
}
// Keep every later lesson's own duration and pause, changing only the edited
// day's tail. All values are minutes; there is no stored duplicate break value.
export function changeBellTime(
  slots: DraftTime[],
  day: number,
  ordinal: number,
  key: "startMinute" | "endMinute" | "break",
  value: number,
): DraftTime[] {
  if (!Number.isInteger(value) || value < 0)
    throw Error("Vaqt yoki tanaffusni to‘g‘ri kiriting.");
  const rows = slots
    .filter((s) => s.weekday === day)
    .sort((a, b) => a.ordinal - b.ordinal);
  const index = rows.findIndex((s) => s.ordinal === ordinal);
  if (index < 0) throw Error("Dars vaqti topilmadi.");
  const next = rows.map((s) => ({ ...s })),
    pauses = rows.map((s, i) =>
      rows[i + 1] ? rows[i + 1].startMinute - s.endMinute : 0,
    );
  if (key === "break") {
    if (index === rows.length - 1 || value > 1439)
      throw Error("Tanaffus qiymati noto‘g‘ri.");
    pauses[index] = value;
  } else if (key === "startMinute") {
    next[index].startMinute = value;
    next[index].endMinute =
      value + rows[index].endMinute - rows[index].startMinute;
  } else next[index].endMinute = value;
  for (let i = index + 1; i < next.length; i++) {
    next[i].startMinute = next[i - 1].endMinute + pauses[i - 1];
    next[i].endMinute =
      next[i].startMinute + rows[i].endMinute - rows[i].startMinute;
  }
  if (
    next.some(
      (s, i) =>
        s.startMinute < 0 ||
        s.endMinute > 1440 ||
        s.endMinute <= s.startMinute ||
        (i > 0 && s.startMinute < next[i - 1].endMinute),
    )
  )
    throw Error("Vaqtlar kesishmasin va kun chegarasidan chiqmasin.");
  const byOrdinal = new Map(next.map((s) => [s.ordinal, s]));
  return slots.map((s) => (s.weekday === day ? byOrdinal.get(s.ordinal)! : s));
}
// Explicit synchronization: unrelated days stay independent unless opted in.
export function copyBellDay(
  slots: DraftTime[],
  day: number,
  days: number,
): DraftTime[] {
  const source = slots
    .filter((s) => s.weekday === day)
    .sort((a, b) => a.ordinal - b.ordinal);
  return Array.from({ length: days }, (_, i) =>
    source.map((s) => ({ ...s, weekday: i + 1 })),
  ).flat();
}
export function bellDaysDiffer(slots: DraftTime[], day: number, days: number) {
  const signature = (d: number) =>
    JSON.stringify(
      slots
        .filter((s) => s.weekday === d)
        .sort((a, b) => a.ordinal - b.ordinal)
        .map(({ ordinal, startMinute, endMinute }) => ({
          ordinal,
          startMinute,
          endMinute,
        })),
    );
  return Array.from({ length: days }, (_, i) => i + 1).some(
    (d) => signature(d) !== signature(day),
  );
}
export type Name = {
  id: string;
  firstName: string;
  lastName: string;
  middleName: string;
};
export type ClassRef = {
  id: string;
  code: string;
  grade: number;
  label: string;
  academicYearId: string;
};
export type SubjectRef = { id: string; name: string; code: string };
export type RoomRef = {
  id: string;
  name: string;
  code: string;
  capacity?: number;
};
export type Lesson = {
  termId: string | null;
  term: Quarter | null;
  id: string;
  seriesId: string;
  version: number;
  date: string;
  startDate: string;
  endDate: string;
  slot: Slot & {
    scheduleId: string;
    schedule: { academicYearId: string; shift: string; name: string };
  };
  planId: string | null;
  groupId: string | null;
  room: RoomRef;
  teacher: Name;
  subject: SubjectRef;
  mode: string;
  group: { id: string; code: string; name: string } | null;
  classes: ClassRef[];
};
export type Week = {
  term: Quarter | null;
  startDate: string;
  endDate: string;
  schedules: Bell[];
  lessons: Lesson[];
};
export type Choices = {
  plans: {
    id: string;
    startDate: string;
    endDate: string;
    schoolClass: ClassRef;
    subject: SubjectRef;
    teacher: Name | null;
  }[];
  groups: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
    scheme: {
      mode: string;
      subject: SubjectRef;
      plans: { schoolClass: ClassRef; startDate: string; endDate: string }[];
    };
    teachers: { teacher: Name }[];
  }[];
  rooms: RoomRef[];
};
export const dayNames = [
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
];
export const shortDays = ["Du", "Se", "Ch", "Pa", "Ju", "Sh"];
export const minuteText = (v: number) =>
  `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
export const parseMinute = (v: string) =>
  Number(v.split(":")[0]) * 60 + Number(v.split(":")[1]);
export const nameText = (x: Name) =>
  `${x.lastName} ${x.firstName} ${x.middleName}`.trim();
export const lastDate = (v: string) =>
  new Date(new Date(v.slice(0, 10) + "T00:00:00Z").getTime() - 86400000)
    .toISOString()
    .slice(0, 10);
export const addDays = (v: string, n: number) =>
  new Date(new Date(v.slice(0, 10) + "T00:00:00Z").getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const modes: Record<string, string> = {
  WHOLE_CLASS: "Butun sinf",
  INTERNAL_GROUP: "Sinf guruhi",
  LEVEL_GROUP: "Daraja guruhi",
};
