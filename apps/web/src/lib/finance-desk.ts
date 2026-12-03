import { api, ApiError } from "./api";
export type DeskMeta = {
  grants?: {
    id: string;
    userId: string;
    walletId: string;
    active: boolean;
    version: number;
  }[];
  cashiers?: { id: string; name: string }[];
  school: { name: string; shortName: string; color: string; slogan: string };
  access: {
    write?: boolean;
    create?: boolean;
    update?: boolean;
    export?: boolean;
    mode: "MANAGER" | "CASHIER" | "REQUESTOR";
    approve: boolean;
    payroll: boolean;
    walletIds: string[];
  };
  today: string;
  currency: string;
  paymentMethods?: string[];
  years: { id: string; name: string; status: string }[];
  wallets: {
    id: string;
    name: string;
    kind: string;
    currency: string;
    balance?: string;
    version?: number;
    cashLimit?: string | null;
    pettyCash?: boolean;
  }[];
};
export type DeskRow = Record<string, any>;
export type DeskList = {
  budgetSpent?: string;
  approvalCounts?: {
    pending: number;
    approved: number;
    returned: number;
    total: number;
  };
  items: DeskRow[];
  total: number;
  page: number;
  hasNext: boolean;
  summary: {
    count: number;
    amount: string;
    pending: number;
    paid: number;
    approved: number;
    returned: number;
    spent: string;
  };
  budgets?: DeskRow[];
  staff?: DeskRow[];
  advice?: DeskRow[];
};
export const deskNames: Record<string, string> = {
  DRAFT: "Qoralama",
  PENDING: "Kutilmoqda",
  APPROVED: "Tasdiqlangan",
  RETURNED: "Qaytarilgan",
  REJECTED: "Qaytarilgan",
  PAID: "To‘langan",
  CLOSED: "Yopilgan",
  ACTIVE: "Amalda",
  ENDED: "Tugatilgan",
  ISSUED: "Chiqarilgan",
  CANCELLED: "Bekor qilingan",
  PAYMENT: "Kirim",
  REFUND: "Qaytarish",
  REVERSE: "Bekor qilish",
  EXPENSE: "Xarajat",
  PAYROLL: "Ish haqi",
  CASH: "Naqd",
  BANK: "Bank o‘tkazmasi",
  TERMINAL: "Karta",
  CONFIRMED: "To‘langan",
  PARTIAL_REFUND: "Qisman qaytarilgan",
  REFUNDED: "Qaytarilgan",
  REVERSED: "Bekor qilingan",
  TARIFF: "Tarif",
  DISCOUNT: "Chegirma",
  CONTRACT: "Shartnoma",
  ADJUSTMENT: "Hisob tuzatish",
  CANCEL_INVOICE: "Hisobni bekor qilish",
  OPENING: "Boshlang‘ich qoldiq",
};
export const deskTitle = (value: string) => deskNames[value] || value;
export const civil = (value: string) => {
  const v = value.slice(0, 10).split("-");
  return v.length === 3 ? v.reverse().join(".") : value;
};
export const deskPost = (body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
});
export async function deskDownload(path: string, name: string, reason?: string) {
  const response = await fetch("/api" + path, {
    credentials: "same-origin",
    cache: "no-store",
    ...(reason ? { headers: { "x-security-reason": encodeURIComponent(reason) } } : {}),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(data.message || "Fayl yuklanmadi.", data.code, response.status);
  }
  const url = URL.createObjectURL(await response.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
