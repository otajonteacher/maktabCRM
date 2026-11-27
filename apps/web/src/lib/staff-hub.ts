import { StaffDirectoryRow } from "./staff-directory";
import { roleNames as securityRoleNames } from "./security-studio";
export const hub = "/staff/hub";
export type PasswordReset = {
  id: string;
  login: string;
  password: string;
  expiresAt: string;
  smsReady: boolean;
};
export const accountNames: Record<string, string> = {
  ACTIVE: "Faol",
  NONE: "Yo‘q",
  PENDING: "Kutilmoqda",
  BLOCKED: "Bloklangan",
};
export const roleNames: Record<string, string> = {
  TEACHER: "Ustoz",
  DEPUTY: "Zavuch",
  ACCOUNTANT: "Buxgalter",
  CASHIER: "Kassir",
  LIMITED: "Cheklangan",
  HOMEROOM: securityRoleNames.HOMEROOM,
  RECEPTION: securityRoleNames.RECEPTION,
  ADMIN: securityRoleNames.ADMIN,
  AUDITOR: securityRoleNames.AUDITOR,
};
export type Account = {
  id: string;
  login: string;
  role: string;
  active: boolean;
  mustChangePassword: boolean;
  version: number;
};
export type HubRow = StaffDirectoryRow & {
  account: Account | null;
  accountState: string;
  cabinetRole: string;
  birthDate: string | null;
  birthdayIn: number | null;
  birthdayLabel?: string;
  attestationDate: string | null;
};
export type HubPage = {
  items: HubRow[];
  total: number;
  allTotal: number;
  pages: number;
  summary: {
    total: number;
    accounts: number;
    missing: number;
    pending: number;
    blocked: number;
  };
  subjects: { id: string; name: string }[];
  smsReady: boolean;
};
export type Organisation = {
  name: string;
  shortName: string;
  color: string;
  accent: string;
  logo: string | null;
  address: string;
  phone: string;
  version: number;
  website: string;
};
export type PrintCard = {
  profileId: string;
  name: string;
  employeeNo: string;
  role: string;
  login?: string;
  password?: string;
  cabinetRole?: string;
  initials?: string;
  typeLabel?: string;
  year?: string;
  photo?: string | null;
  qrImage?: string;
};
export type Package = {
  formats?: { pdf: boolean; excel: boolean };
  id: string;
  count: number;
  cards: PrintCard[];
  skipped: number;
  expiresAt: string;
  createdAt: string;
  smsState: Record<string, string>;
  smsReady: boolean;
  school: Organisation;
};
export type Extra = {
  version: number;
  birthDate?: string | null;
  birthdayHidden?: boolean;
  gender?: string;
  address?: string;
  secondaryPhone?: string;
  email?: string;
  telegram?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  education?: string;
  qualification?: string;
  attestationDate?: string | null;
  weeklyLimit?: number;
  cabinetRole: string;
  hasPhoto: boolean;
};
export type Profile = {
  person: StaffDirectoryRow & { kind: string; position: string };
  account: Account | null;
  extra: Extra;
  birthdays: number | null;
  school: Organisation;
  homeroom: { id: string; code: string }[];
  year: { id: string; name: string } | null;
  stats: { timely: number | null; received: number; given: number };
  teaching: {
    load: number;
    limit: number;
    year: string;
    assignments: {
      id: string;
      classes: string[];
      subject: string;
      hours: number;
      group: boolean;
    }[];
  } | null;
  points: {
    id: string;
    date: string;
    kind: string;
    points: number;
    note: string;
  }[];
  quarterlyKpis?: {
    id: string;
    score: number | null;
    createdAt: string;
    revision: number;
  }[];
  kpis: {
    id: string;
    month: string;
    status: string;
    snapshot: Record<string, unknown>;
    reason: string;
    revision: number;
  }[];
  absences: {
    id: string;
    startDate: string;
    endDate: string;
    reason: string;
    status: string;
    note: string;
  }[];
  substitutions: {
    id: string;
    date: string;
    teacherId: string;
    originalTeacherId: string;
    subjectName: string;
    scopeName: string;
    status: string;
  }[];
  documents: { id: string; title: string; mime: string; createdAt: string }[];
  schedule: {
    id: string;
    weekday: number;
    ordinal: number;
    startMinute: number;
    endMinute: number;
    scope: string;
    subject: string;
  }[];
};
export type Access = {
  account: Account | null;
  sessions: {
    id: string;
    device: string;
    createdAt: string;
    lastSeenAt: string;
    current: boolean;
  }[];
  history: {
    id: string;
    createdAt: string;
    success: boolean;
    device: string;
  }[];
  passwordUpdatedAt?: string | null;
};
export const fullName = (p: {
  lastName: string;
  firstName: string;
  middleName?: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
export const shortDate = (s?: string | null) =>
  s
    ? new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent" }).format(
        new Date(s),
      )
    : "—";
export const dateTime = (s?: string | null) =>
  s
    ? new Intl.DateTimeFormat("ru-RU", {
        timeZone: "Asia/Tashkent",
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(s))
    : "—";
export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
export const post = (body: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});
