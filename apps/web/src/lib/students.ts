export type StudentStatus =
  "PROBATION" | "READY" | "ACTIVE" | "PAUSED" | "WITHDRAWN" | "GRADUATED";
export type StudentGender = "UNKNOWN" | "MALE" | "FEMALE";
export type Student = {
  id: string;
  studentNo: string;
  lastName: string;
  firstName: string;
  middleName: string;
  gender: StudentGender;
  status: StudentStatus;
  version: number;
  enrollments?: Enrollment[];
};
export type StudentDetail = Student & { birthDate: string | null };
export type Enrollment = {
  id: string;
  startDate: string;
  endDate: string;
  schoolClass: {
    id: string;
    code: string;
    academicYearId: string;
    academicYear: { name: string };
  };
};
export type Guardian = {
  id: string;
  lastName: string;
  firstName: string;
  middleName: string;
  active: boolean;
  version: number;
  phone?: string;
  secondaryPhone?: string;
  email?: string;
  telegram?: string;
};
export type GuardianLink = {
  id: string;
  relationship: string;
  primaryContact: boolean;
  financialAccess: boolean;
  notifications: boolean;
  validFrom: string;
  validTo: string | null;
  guardian: Guardian;
};
export type StudentSummary = {
  total: number;
  boys: number;
  girls: number;
  unknown: number;
  ready: number;
  paused: number;
  withdrawn: number;
  graduated: number;
  occupancy: { label: string; students: number; capacity: number }[];
};
export type Page<T> = { items: T[]; total: number; nextCursor: string | null };
export type SchoolYear = {
  id: string;
  name: string;
  status: string;
  startDate: string;
  endDate: string;
};
export type SchoolClass = {
  id: string;
  code: string;
  academicYearId: string;
  active: boolean;
  capacity: number;
  grade: number;
  label: string;
  shift: string;
};
export const studentName = (row: {
  lastName: string;
  firstName: string;
  middleName: string;
}) => [row.lastName, row.firstName, row.middleName].filter(Boolean).join(" ");
export const statusNames: Record<StudentStatus, string> = {
  PROBATION: "Sinovda",
  READY: "Qabulga tayyor",
  ACTIVE: "Faol",
  PAUSED: "Vaqtincha to‘xtatilgan",
  WITHDRAWN: "Ketgan",
  GRADUATED: "Bitirgan",
};
export const genderNames: Record<StudentGender, string> = {
  UNKNOWN: "Ko‘rsatilmagan",
  MALE: "O‘g‘il",
  FEMALE: "Qiz",
};
export const relationshipNames: Record<string, string> = {
  MOTHER: "Ona",
  FATHER: "Ota",
  GUARDIAN: "Vasiy",
  OTHER: "Boshqa",
};
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export const shortDate = (value: string) =>
  value.slice(0, 10).split("-").reverse().join(".");
