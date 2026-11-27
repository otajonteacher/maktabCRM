import { api } from "./api";
export type SecuritySection =
  | "users"
  | "staff"
  | "rights"
  | "sessions"
  | "audit";
export type Row = Record<string, any>;
export type SecurityData = {
  items: Row[];
  metrics?: {
    label: string;
    value: string | number;
    tone?: string;
    hint?: string;
  }[];
  counts?: Record<string, number>;
  total: number;
  page: number;
  hasNext: boolean;
  [key: string]: any;
};
export const sectionNames = {
  users: "Foydalanuvchilar",
  staff: "Xodimlar · Hisoblar",
  rights: "Huquqlar",
  sessions: "Sessiyalar",
  audit: "O‘zgarishlar jurnali",
};
export const moduleNames: Record<string, string> = {
  students: "O‘quvchilar ro‘yxati",
  parents: "Ota-onalar",
  grades: "Baholar",
  attendance: "Davomat",
  points: "Jarima va rag‘bat",
  exams: "Imtihonlar",
  finance: "Moliya",
  staff: "Xodimlar",
  reports: "Hisobotlar",
  bulletin: "Axborotnoma",
  accounts: "Foydalanuvchilar va huquqlar",
  audit: "O‘zgarishlar jurnali",
};
export const scopes: Record<string, string> = {
  NONE: "—",
  OWN: "Faqat o‘zi",
  ASSIGNED: "O‘z sinfi va guruhlari",
  ALL: "Hamma",
  FINANCE: "Moliya doirasida",
  OWN_CASH: "O‘z kassasi",
  ACCOUNTS: "Hisoblar",
  SECURITY: "Xavfsizlik hodisalari",
  CHILDREN: "Tasdiqlangan farzandlar",
};
export const states: Record<string, string> = {
  ACTIVE: "Faol",
  BLOCKED: "Bloklangan",
  PENDING: "Tasdiq kutilmoqda",
  APPROVED: "Tasdiqlangan",
  REJECTED: "Rad etilgan",
  CANCELLED: "Bekor qilingan",
  COMPLETED: "Bajarilgan",
  NEW: "Yangi",
  INVESTIGATING: "Tekshirilmoqda",
  RESOLVED: "Hal qilindi",
  FALSE_POSITIVE: "Yolg‘on deb belgilangan",
  SUCCESS: "Muvaffaqiyatli",
  DENIED: "Rad etildi",
};
export const roleNames: Record<string, string> = {
  DIRECTOR: "Direktor",
  DEPUTY: "Zavuch",
  HOMEROOM: "Sinf rahbari",
  TEACHER: "O‘qituvchi",
  ACCOUNTANT: "Buxgalter",
  CASHIER: "Kassir",
  RECEPTION: "Qabul mas’uli",
  ADMIN: "Texnik administrator",
  AUDITOR: "Auditor",
  PARENT: "Ota-ona",
  STUDENT: "O‘quvchi",
  LIMITED: "Cheklangan",
};
export const when = (v: unknown) =>
  typeof v === "string" || typeof v === "number"
    ? new Intl.DateTimeFormat("uz-UZ", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date(v))
    : "—";
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" }).format(
    new Date(),
  );
export const actionNames: Record<string, string> = {
  LOGIN: "Kirish",
  LOGIN_DENIED: "Kirish rad etildi",
  LOGOUT: "Chiqish",
  MFA_ENABLED: "Autentifikator ulandi",
  USER_CREATED: "Hisob yaratildi",
  USER_SECURITY_CHANGED: "Hisob xavfsizligi o‘zgardi",
  USER_PASSWORD_CHANGED: "Parol yangilandi",
  SECURITY_EXPORT_CREATED: "Eksport yaratildi",
  SECURITY_PHONE_REVEALED: "Niqobsiz telefon ko‘rildi",
  SECURITY_POLICY_CHANGED: "Siyosat o‘zgardi",
  SECURITY_CHANGE_REVIEWED: "Huquq so‘rovi ko‘rib chiqildi",
  SECURITY_GRANT_CHANGED: "Ruxsat o‘zgardi",
  SECURITY_ROLE_CREATED: "Rol yaratildi",
  SECURITY_SESSION_REVOKED: "Sessiya tugatildi",
  SECURITY_PRIVATE_VIEW: "Maxfiy sahifa ochildi",
  SECURITY_AUDIT_VIEWED: "Jurnal ko‘rildi",
  SECURITY_INVITE_ACCEPTED: "Taklif qabul qilindi",
  JOURNAL_SAVED: "Jurnal saqlandi",
};
export const post = <T = Row>(path: string, body: unknown) =>
  api<T>("/security-studio" + path, {
    method: "POST",
    body: JSON.stringify(body),
  });
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
export async function downloadSecurity(body: unknown) {
  const csrf = await api<{ token: string }>("/auth/csrf");
  const response = await fetch("/api/security-studio/export", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json", "x-csrf-token": csrf.token },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (response.headers.get("content-type")?.includes("json")) {
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Eksport bajarilmadi.");
    return data;
  }
  if (!response.ok) throw new Error("Eksport bajarilmadi.");
  const blob = await response.blob(),
    url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download =
    response.headers
      .get("content-disposition")
      ?.match(/filename="([a-z0-9_.-]+)"/i)?.[1] || "hisobot.xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { downloaded: true };
}
