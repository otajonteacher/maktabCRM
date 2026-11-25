import type { EmployeeCapability } from "./employee-capabilities";
import type { FinanceView } from "./finance";

const actions = {
  read: "Ko‘rish",
  create: "Yaratish",
  update: "Tahrirlash",
  approve: "Tasdiqlash",
  export: "Eksport",
} as const;
export const financeActionNames = actions;
export type FinanceActionKey = keyof typeof actions;
export const financeSections = [
  { key: "overview", label: "Moliya holati", actions: ["read", "export"], view: "overview" },
  { key: "accounts", label: "Shartnomalar va hisoblar", actions: ["read", "create", "update", "approve", "export"], view: "accounts" },
  { key: "payments", label: "To‘lovlar", actions: ["read", "create", "update", "export"], view: "payments" },
  { key: "expenses", label: "Xarajatlar", actions: ["read", "create", "update", "approve", "export"], view: "expenses" },
  { key: "tariffs", label: "Tariflar va chegirmalar", actions: ["read", "create", "update", "approve", "export"], view: "tariffs" },
  { key: "approvals", label: "Moliyaviy tasdiqlashlar", actions: ["read", "approve", "export"], view: "approvals" },
  { key: "reports", label: "Qarzdorlik hisoboti", actions: ["read", "create", "export"], view: "reports" },
  { key: "payroll", label: "Ish haqi", actions: ["read", "create", "update", "approve", "export"], view: "expenses", tab: "payroll" },
  { key: "refunds", label: "Qaytarishlar", actions: ["read", "create", "update", "approve", "export"], view: "payments", tab: "refunds" },
  { key: "wallets", label: "Kassa va bank hisoblari", actions: ["read", "create", "update", "approve"] },
  { key: "imports", label: "Excel’dan import", actions: ["read", "create", "export"] },
] as const satisfies readonly {
  key: string;
  label: string;
  actions: readonly FinanceActionKey[];
  view?: FinanceView;
  tab?: string;
}[];

export type FinanceSection = (typeof financeSections)[number]["key"];

export function financeAllowed(grant: EmployeeCapability | undefined, area: FinanceSection, action: FinanceActionKey = "read") {
  if (grant?.financePermissions == null) return true;
  return grant.read && grant[action] && grant.financePermissions.includes(area + ".read") &&
    grant.financePermissions.includes(area + "." + action);
}

export function financeAreaFor(view: FinanceView, tab: string): FinanceSection {
  if (view === "payments" && tab === "outflow") return "expenses";
  if (view === "payments" && tab === "refunds") return "refunds";
  if (view === "expenses" && tab === "payroll") return "payroll";
  return view;
}

export function financeLinks(grant: EmployeeCapability) {
  return financeSections.flatMap((section) => {
    if (!("view" in section) || !financeAllowed(grant, section.key)) return [];
    const path = "/dashboard/finance" + (section.view === "overview" ? "" : "/" + section.view);
    const tab = "tab" in section ? section.tab : "";
    return [{ label: section.label, path, tab, href: path + (tab ? "?tab=" + tab : "") }];
  });
}
