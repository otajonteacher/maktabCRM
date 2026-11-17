export type ParentAccountRow = {
  id: string;
  name: string;
  guardianNo: string;
  version: number;
  hasAccount: boolean;
  eligible: boolean;
  reason: string | null;
  children: number;
  login: string | null;
  accountState: "NONE" | "PENDING" | "ACTIVE" | "BLOCKED";
  resetAllowed: boolean;
};
export type ParentCardPackage = {
  id: string;
  count: number;
  createdAt: string;
  expiresAt: string;
};
export type ParentAccountAction = { ids: string[]; mode: "ISSUE" | "RESET" };
export type ParentCardsChoice = {
  ids: string[];
  packageIds?: string[];
  count?: number;
  skipped?: number;
};
export const parentAccountStates = {
  NONE: "Yo‘q",
  PENDING: "Kutilmoqda",
  ACTIVE: "Faol",
  BLOCKED: "Bloklangan",
};
export const parentAccountError = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
