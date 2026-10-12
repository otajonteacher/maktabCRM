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
};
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
