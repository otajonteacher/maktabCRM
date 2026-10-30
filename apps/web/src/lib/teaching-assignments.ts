export type TeachingPlan = {
  teacherName?: string;
  classCode?: string;
  subjectName?: string;
  id: string;
  version: number;
  classId: string;
  subjectId: string;
  teacherId: string | null;
  mode: string;
  schemeId: string | null;
  weeklyHours: number;
  startDate: string;
  endDate: string;
  splitKey: string | null;
};
export type TeachingTeacher = {
  id: string;
  employeeNo: string;
  name: string;
  firstName: string;
  lastName: string;
  subjects: string[];
  homeroom: string;
  load: number;
  limit: number;
  employmentStatus: string;
  startDate: string;
  endDate: string | null;
};
export type TeachingBoard = {
  year: {
    id: string;
    name: string;
    status: string;
    startDate: string;
    endDate: string;
  };
  terms: {
    id: string;
    name: string;
    order: number;
    status: string;
    startDate: string;
    endDate: string;
  }[];
  editable: boolean;
  canManageStaff: boolean;
  startDate: string;
  endDate: string;
  fingerprint: string;
  classes: { id: string; code: string; grade: number }[];
  subjects: { id: string; name: string; code: string }[];
  plans: TeachingPlan[];
  requirements: { classId: string; subjectId: string; weeklyHours: number }[];
  selected: { classId: string; subjectIds: string[] }[];
  groups: {
    id: string;
    schemeId: string;
    name: string;
    startDate: string;
    endDate: string;
    teachers: { teacherId: string; startDate: string; endDate: string }[];
  }[];
  teachers: TeachingTeacher[];
};
export type TeachingBody = {
  updatePlannedHours?: boolean;
  yearId: string;
  classIds: string[];
  subjectId: string;
  parts: { teacherId: string; hours: number }[];
  plannedHours: number;
  startDate: string;
  endDate: string;
};
export type TeachingPreview = {
  fingerprint: string;
  total: number;
  overloaded: string[];
  replacements: {
    id: string;
    classId: string;
    teacherId: string;
    hours: number;
  }[];
  mismatch: boolean;
  affectedLessons: {
    id: string;
    weekday: number;
    ordinal: number;
    startMinute: number;
    endMinute: number;
    classId: string;
    teacherId: string;
    room: string;
    from: string;
    to: string;
  }[];
  candidates: {
    id: string;
    current: number;
    projected: number;
    limit: number;
    eligible: boolean;
    qualified: boolean;
    overloaded: boolean;
  }[];
};
export type TeachingJob = {
  id: string;
  rows: TeachingBody[];
  issues: string[];
  overloaded: string[];
  expiresAt: string;
};
export const teachingDate = (value: string) =>
  value.slice(0, 10).split("-").reverse().join(".");
export const teachingEnd = (value: string) =>
  new Date(new Date(value.slice(0, 10) + "T00:00:00Z").getTime() - 86400000)
    .toISOString()
    .slice(0, 10);
export const teachingShort = (t: { firstName: string; lastName: string }) =>
  t.lastName + " " + t.firstName.slice(0, 1) + ".";
export const teachingActive = (
  p: { startDate: string; endDate: string },
  at: string,
) => p.startDate.slice(0, 10) <= at && p.endDate.slice(0, 10) > at;
