import { StaffType } from "./staff-directory";
export const office = "/staff/office";
export type OfficeAccess = {
  read: boolean;
  manage: boolean;
  export: boolean;
  director: boolean;
};
export type OfficeAccount = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  employeeNo: string;
  staffType: StaffType;
  employmentStatus: string;
  active: boolean;
  hasPhone: boolean;
  canCreate: boolean;
  account: {
    id: string;
    login: string;
    role: string;
    version: number;
    active: boolean;
    mustChangePassword: boolean;
  } | null;
  role: string | null;
  roleName: string;
  state: string;
  passwordChangedAt: string | null;
  temporaryIssuedAt: string | null;
  temporaryExpiresAt: string | null;
  temporaryDays: number | null;
  lastLoginAt: string | null;
  sessions: number;
  failures: number;
  lockedUntil: string | null;
};
export type OfficeAccounts = {
  items: OfficeAccount[];
  total: number;
  allTotal: number;
  page: number;
  pages: number;
  roles: { role: string; name: string; count: number }[];
  access: OfficeAccess;
  serverNow: string;
  pendingIds: string[];
  summary: {
    accounts: number;
    missing: number;
    pending: number;
    expired: number;
    blocked: number;
    stale: number;
    suspicious: number;
    never: number;
  };
  alerts: { id: string; name: string; state: string; failures: number }[];
};
export const officeStateNames: Record<string, string> = {
  ACTIVE: "Faol",
  PENDING: "Kutilmoqda",
  EXPIRED: "Muddati tugagan",
  BLOCKED: "Bloklangan",
  NONE: "Yo‘q",
  LOCKED: "15 daq. bloklangan",
};
export type BirthdayPerson = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  employeeNo: string;
  staffType: StaffType;
  typeName: string;
  phone: string;
  hasTelegram: boolean;
  birthday: {
    day: number;
    month: number;
    age: number;
    turningAge: number;
    days: number;
    nextDate: string;
    jubilee: boolean;
  } | null;
};
export type Birthdays = {
  today: string;
  month: string;
  access: OfficeAccess;
  summary: {
    today: number;
    week: number;
    upcoming: number;
    missing: number;
    hidden: number;
  };
  todayItems: BirthdayPerson[];
  weekItems: BirthdayPerson[];
  upcomingItems: BirthdayPerson[];
  items: BirthdayPerson[];
  total: number;
  page: number;
  pages: number;
  calendar: { id: string; name: string; day: number }[];
  missingItems: BirthdayPerson[];
  retirement: BirthdayPerson[];
  smsReady: boolean;
  telegramReady: boolean;
  templates: Record<string, string>;
};
export type GreetingHistory = {
  id: string;
  staffId: string;
  name: string;
  channel: string;
  state: string;
  scheduledAt: string;
  finishedAt: string | null;
  kind: string;
  batchId: string;
};
export type BirthdayPolicy = {
  version: number;
  enabled: boolean;
  channel: string;
  minute: number;
  scope: string;
  staffTypes: string[];
  template: string;
  jubileeEnabled: boolean;
  jubileeTemplate: string;
  skipHidden: boolean;
  retirementEnabled: boolean;
  retirementAge: number | null;
  blockOnLeave: boolean;
  passwordReminder: boolean;
  access: OfficeAccess;
  smsReady: boolean;
  telegramReady: boolean;
  templates: Record<string, string>;
  history: GreetingHistory[];
};
export const notificationStates: Record<string, string> = {
  PENDING: "Navbatda",
  SENDING: "Yuborilmoqda",
  ACCEPTED: "Qabul qilindi",
  FAILED: "Yuborilmadi",
  UNKNOWN: "Holati noma’lum",
  NO_PHONE: "Telefon yo‘q",
  NO_TELEGRAM: "Telegram ulanmagan",
  SKIPPED: "O‘tkazildi",
  NO_BUDGET: "SMS limiti yetmaydi",
  PROVIDER_OFFLINE: "Kanal ulanmagan",
  CANCELLED: "Bekor qilingan",
};
export type StaffTab = "list" | "accounts" | "birthdays";
export type OfficeCreate = { scope: string; ids: string[]; missing: number };
export type OfficeCallbacks = {
  onTab: (tab: StaffTab) => void;
  onProfile: (id: string) => void;
  onCreate: (choice: OfficeCreate) => void;
  onPackage: (id: string) => void;
  onNew?: () => void;
};
export const monthNames = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "Iyun",
  "Iyul",
  "Avgust",
  "Sentabr",
  "Oktabr",
  "Noyabr",
  "Dekabr",
];
