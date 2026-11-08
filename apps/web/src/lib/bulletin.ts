import { api } from "./api";
export const labels: Record<string, string> = {
  ATTENDANCE: "Davomat",
  GRADES: "Baho",
  DISCIPLINE: "Intizom",
  FINANCE: "Moliya",
  GENERAL: "Umumiy",
  URGENT: "Shoshilinch",
  HOLIDAY: "Dam olish",
  EVENT: "Tadbir",
  PARENTS_MEETING: "Ota-onalar yig‘ilishi",
  EXAM: "Imtihon",
};
export const states: Record<string, string> = {
  DRAFT: "Qoralama",
  PENDING: "Tasdiq kutilmoqda",
  PUBLISHED: "Faol",
  SCHEDULED: "Rejalashtirilgan",
  SENDING: "Yuborilmoqda",
  DELIVERED: "Yuborildi",
  PARTIAL: "Qisman yetdi",
  FAILED: "Xato",
  REJECTED: "Rad etilgan",
  CANCELLED: "Bekor qilingan",
  EXPIRED: "Muddati tugagan",
  NOT_REQUESTED: "SMS tanlanmagan",
  QUEUED: "Navbatda",
  ACCEPTED: "Provayder qabul qildi",
  UNKNOWN: "Natija noaniq",
  SKIPPED: "Yuborilmadi",
  PREFERENCE: "Sozlama bo‘yicha",
  NO_PHONE: "Telefon yo‘q",
  DUPLICATE: "Takroriy xabar",
  AUTHORIZATION_REVOKED: "Vakolat bekor qilingan",
};
export type Kind = "MESSAGE" | "ANNOUNCEMENT";
export type Access = {
  mode: string;
  send: boolean;
  approve: boolean;
  export: boolean;
  settings: boolean;
  finance: boolean;
  homeIds: string[];
};
export type Selector = {
  profileKind: string;
  classIds: string[];
  groupIds: string[];
  ids: string[];
  grade?: number;
  stage?: string;
  smart?: string;
};
export type Write = {
  key: string;
  kind: Kind;
  category: string;
  title: string;
  body: string;
  selector: Selector;
  sms: boolean;
  telegram: false;
  publishAt: string;
  expiresAt?: string;
  pinned: boolean;
  banner: boolean;
  requireAck: boolean;
  eventAt?: string;
  templateId?: string;
  attachmentId?: string;
  fingerprint?: string;
  version: number;
};
export type Template = {
  id: string;
  key: string;
  name: string;
  category: string;
  body: string;
  language: string;
  editable?: boolean;
  system: boolean;
  version: number;
};
export type Settings = {
  quietStart: number;
  quietEnd: number;
  dailyLimit: number;
  approvalThreshold: number;
  dedupeMinutes: number;
  smsUnitPrice: string;
  version: number;
};
export type Catalog = {
  access: Access;
  classes: { id: string; code: string }[];
  groups: { id: string; name: string }[];
  templates: Template[];
  settings: Settings;
  smsReady: boolean;
  budget: {
    month: string;
    limit: number;
    reserved: number;
    version: number;
  } | null;
};
export type Post = {
  id: string;
  kind: Kind;
  category: string;
  state: string;
  status: string;
  title: string;
  body: string;
  channel: string;
  publishAt: string;
  expiresAt: string | null;
  createdAt: string;
  author: string;
  pinned: boolean;
  banner: boolean;
  requireAck: boolean;
  attachmentId: string | null;
  eventAt: string | null;
  version: number;
  recipients: number;
  delivered: number;
  read: number;
  seen: number;
  acknowledged: number;
  deliveryRate: number | null;
  readRate: number | null;
  seenRate: number | null;
  ackRate: number | null;
  failed: number;
  selector: Selector;
  legacy?: boolean;
};
export type Metric = {
  id: string;
  label: string;
  value: string | number | null;
  kind?: string;
  note?: string;
};
export type Data = {
  items: Post[];
  total: number;
  page: number;
  hasNext: boolean;
  counts: Record<string, number>;
  metrics: Metric[];
  charts: {
    daily: { name: string; sent: number; delivered: number }[];
    categories: {
      category: string;
      label: string;
      sent: number;
      delivered: number | null;
      read: number | null;
    }[];
    channels: { name: string; value: number }[];
    failures: { name: string; value: number }[];
  };
  calendar: { id: string; title: string; category: string; at: string }[];
  banner: Post | null;
};
export type Preview = {
  fingerprint: string;
  summary: {
    recipients: number;
    platform: number;
    sms: number;
    segments: number;
    missingPhone: number;
    withoutAccount: number;
    suppressed: number;
    deferred: number;
    requiresApproval: boolean;
    estimatedCost: string | null;
    firstAt: string;
    lastAt: string;
  };
  preview: {
    name: string;
    body: string;
    phone: string;
    availableAt: string;
    suppressed: string | null;
  }[];
  missing: { name: string; students: string }[];
};
export type Receipt = {
  id: string;
  key: string;
  name: string;
  students: string;
  body: string;
  delivered: boolean;
  readAt: string | null;
  seenAt: string | null;
  acknowledgedAt: string | null;
  smsState: string;
  availableAt: string;
  reason: string | null;
  retryable: boolean;
  classes?: string[];
};
export type Detail = {
  post: Post;
  input: Write;
  recipients: Receipt[];
  history: { revision: number; reason: string; createdAt: string }[];
};
export type Rule = {
  key: string;
  name: string;
  category: string;
  audience: string;
  enabled: boolean;
  sms: boolean;
  quiet: boolean;
  dailyLimit: number;
  templateId?: string;
  version: number;
  today?: number;
};
export type Preferences = {
  attendance: boolean;
  grades: boolean;
  discipline: boolean;
  announcements: boolean;
  cabinet: boolean;
  sms: boolean;
  version: number;
};
export type Feed = {
  items: {
    id: string;
    receiptId: string;
    postId: string | null;
    kind: Kind;
    title: string;
    body: string;
    category: string;
    publishAt: string;
    readAt: string | null;
    seenAt: string | null;
    acknowledgedAt: string | null;
    requireAck: boolean;
    mandatory: boolean;
    pinned: boolean;
    attachmentId: string | null;
  }[];
  unread: number;
  total: number;
  page: number;
  hasNext: boolean;
};
export const textError = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi. Qayta urinib ko‘ring.";
export const send = <T>(path: string, b: unknown) =>
  api<T>(path, { method: "POST", body: JSON.stringify(b) });
export const num = (v: string | number | null | undefined) =>
  v == null
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 2 }).format(
        Number(v),
      );
export const percent = (v: number | null | undefined) =>
  v == null ? "—" : num(v) + "%";
export const date = (v: string | null | undefined, full = false) =>
  v
    ? new Intl.DateTimeFormat("uz-UZ", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        ...(full
          ? {
              year: "numeric" as const,
              hour: "2-digit" as const,
              minute: "2-digit" as const,
            }
          : {}),
      }).format(new Date(v))
    : "—";
export const local = (v: string) => {
  const d = new Date(new Date(v).getTime() + 5 * 3600000);
  return d.toISOString().slice(0, 16);
};
export const iso = (v: string) => new Date(v + ":00+05:00").toISOString();
export const monthNow = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" })
    .format(new Date())
    .slice(0, 7);
export const time = (v: number) =>
  String(Math.floor(v / 60)).padStart(2, "0") +
  ":" +
  String(v % 60).padStart(2, "0");
export const minute = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
};
export async function privateFile(
  path: string,
  filename: string,
  body?: unknown,
) {
  let headers: Record<string, string> = {};
  if (body) {
    const c = await api<{ token: string }>("/auth/csrf");
    headers = { "content-type": "application/json", "x-csrf-token": c.token };
  }
  const res = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.message || "Fayl yuklanmadi.");
  }
  const url = URL.createObjectURL(await res.blob()),
    a = document.createElement("a");
  a.href = url;
  const safeName = /filename="([a-z0-9._-]{1,120})"/i.exec(
    res.headers.get("content-disposition") ?? "",
  )?.[1];
  a.download = filename.includes(".") ? filename : (safeName ?? filename);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
