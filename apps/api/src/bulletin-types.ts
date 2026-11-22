import type { Prisma } from "@prisma/client";
export type BulletinTx = Prisma.TransactionClient;
export const categories = [
  "ATTENDANCE",
  "GRADES",
  "DISCIPLINE",
  "FINANCE",
  "GENERAL",
  "URGENT",
  "HOLIDAY",
  "EVENT",
  "PARENTS_MEETING",
  "EXAM",
] as const;
export type Category = (typeof categories)[number];
export const categoryLabels: Record<string, string> = {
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
export const rules = [
  ["ATTENDANCE", "Davomat: kelmadi yoki kechikdi", "ATTENDANCE", "Ota-ona"],
  ["LOW_GRADE", "Past baho (55% dan past)", "GRADES", "Ota-ona"],
  ["TERM_RESULT", "Chorak natijasi tayyor", "GRADES", "Ota-ona, o‘quvchi"],
  ["POINT", "Jarima yoki rag‘bat qo‘yildi", "DISCIPLINE", "Ota-ona"],
  ["APPEAL", "E’tiroz natijasi", "DISCIPLINE", "Ota-ona"],
  [
    "THRESHOLD",
    "Jarima chegarasi (choraga yetdi)",
    "DISCIPLINE",
    "Sinf rahbari, zavuch",
  ],
  ["PAYMENT_DUE", "To‘lov muddati yaqin (3 kun oldin)", "FINANCE", "Ota-ona"],
  ["DEBT", "Qarz eslatmasi (7, 30, 60 kun)", "FINANCE", "Ota-ona"],
  ["RECEIPT", "To‘lov qabul qilindi (kvitansiya)", "FINANCE", "Ota-ona"],
  [
    "SCHEDULE",
    "Dars almashtirildi yoki jadval o‘zgardi",
    "GENERAL",
    "Sinf ota-onalari, o‘qituvchi",
  ],
  ["BIRTHDAY", "Tug‘ilgan kun tabrigi", "GENERAL", "O‘quvchi, xodim"],
] as const;
export type BulletinAccess = {
  readAll?: boolean;
  mode:
    | "DIRECTOR"
    | "DEPUTY"
    | "TEACHER"
    | "ACCOUNTANT"
    | "CASHIER"
    | "PERSONAL";
  send: boolean;
  approve: boolean;
  export: boolean;
  settings: boolean;
  staffId: string | null;
  classIds: string[];
  groupIds: string[];
  homeIds: string[];
  studentIds: string[];
  finance: boolean;
};
export type BulletinRecipient = {
  key: string;
  profileKind: string;
  profileId: string;
  userId: string | null;
  name: string;
  phone: string;
  studentIds: string[];
  studentNames: string[];
  classes: string[];
  debt: string;
  platformHidden: boolean;
  renderedBody: string;
  availableAt: Date;
  suppressedReason: string | null;
  segmentUnits: number;
};
export const baseSettings = {
  quietStart: 1260,
  quietEnd: 420,
  dailyLimit: 3,
  approvalThreshold: 50,
  dedupeMinutes: 60,
  smsUnitPrice: "0.00",
  version: 0,
};
export const templateBodies: Record<string, string> = {
  ATTENDANCE:
    "Hurmatli ota-ona, {o‘quvchi} {sana} kuni darsga kelmadi yoki kechikdi.",
  LOW_GRADE:
    "{o‘quvchi}: past natija qayd etildi. Tafsilotlar shaxsiy kabinetda.",
  TERM_RESULT: "{sinf}: chorak natijalari shaxsiy kabinetda tayyor.",
  POINT: "{o‘quvchi}: intizom yozuvi qo‘shildi. Tafsilotlar shaxsiy kabinetda.",
  APPEAL: "E’tirozingiz ko‘rib chiqildi. Natija shaxsiy kabinetda.",
  THRESHOLD:
    "{sinf}: intizom bo‘yicha chora talab qilinadi. Vakolatli kabinetda ro‘yxatni ko‘ring.",
  PAYMENT_DUE:
    "{o‘quvchi} uchun to‘lov muddati {sana}. Tafsilotlar shaxsiy hisobda.",
  DEBT: "{o‘quvchi} uchun {qarz} so‘m qarzdorlik bor. Tafsilotlar shaxsiy hisobda.",
  RECEIPT:
    "{o‘quvchi} uchun to‘lov qabul qilindi. Kvitansiya shaxsiy kabinetda.",
  SCHEDULE:
    "{sinf}: dars jadvali yoki imtihon eslatmasi. Sana: {sana}. Tafsilotlar kabinetda.",
  BIRTHDAY: "{o‘quvchi}, tug‘ilgan kuningiz bilan tabriklaymiz!",
};
