import type { AuthRequest } from "./security";
import type { GrantShape, SecurityAction } from "./security-catalog";

export const financeAreas = {
  overview: ["read", "export"],
  accounts: ["read", "create", "update", "approve", "export"],
  payments: ["read", "create", "update", "export"],
  expenses: ["read", "create", "update", "approve", "export"],
  tariffs: ["read", "create", "update", "approve", "export"],
  approvals: ["read", "approve", "export"],
  reports: ["read", "create", "export"],
  payroll: ["read", "create", "update", "approve", "export"],
  refunds: ["read", "create", "update", "approve", "export"],
  wallets: ["read", "create", "update", "approve"],
  imports: ["read", "create", "export"],
} as const;

export type FinanceArea = keyof typeof financeAreas;
export const financePermissionKeys = Object.entries(financeAreas).flatMap(
  ([area, actions]) => actions.map((action) => area + "." + action),
);

export function storedFinancePermissions(value: unknown): string[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string" && financePermissionKeys.includes(x));
}

export function financePermissionSetValid(values: unknown) {
  return Array.isArray(values) && values.every((key) => financePermissionKeys.includes(key) &&
    values.includes(key.split(".")[0] + ".read"));
}

export function mayUseFinanceArea(grant: GrantShape | undefined, area: FinanceArea, action: SecurityAction = "read") {
  if (!grant || grant.financePermissions == null) return true;
  return grant.read && grant[action] && grant.financePermissions.includes(area + ".read") &&
    grant.financePermissions.includes(area + "." + action);
}

export function financeAreaAllowed(r: AuthRequest, area: FinanceArea, action: SecurityAction = "read") {
  return r.actor.role === "DIRECTOR" || mayUseFinanceArea(r.permissions?.find((g) => g.module === "finance"), area, action);
}

export function hasScopedFinance(r: AuthRequest) {
  return r.actor.role !== "DIRECTOR" && r.permissions?.some((g) => g.module === "finance" && g.financePermissions != null);
}

export const financeListAreas: Readonly<Record<string, FinanceArea | undefined>> = {
  overview: "overview", contracts: "accounts", invoices: "accounts", accounts: "accounts",
  payments: "payments", refunds: "refunds", outflow: "expenses", expenses: "expenses",
  payroll: "payroll", tariffs: "tariffs", discounts: "tariffs", approvals: "approvals", debt: "reports",
};

export function financeLedgerArea(kind: string): FinanceArea {
  if (kind === "PAYROLL") return "payroll";
  if (kind === "EXPENSE") return "expenses";
  if (["REFUND", "REVERSE"].includes(kind)) return "refunds";
  if (kind === "PAYMENT") return "payments";
  return "wallets";
}

const approvalAreas = {
  REFUND: "refunds", REVERSE: "refunds", TARIFF: "tariffs", DISCOUNT: "tariffs",
  CONTRACT: "accounts", ADJUSTMENT: "accounts", CANCEL_INVOICE: "accounts", OPENING: "accounts",
} as const satisfies Record<string, FinanceArea>;

export function financeApprovalArea(kind: string): FinanceArea | undefined {
  return Object.hasOwn(approvalAreas, kind) ? approvalAreas[kind as keyof typeof approvalAreas] : undefined;
}

export function visibleFinanceApprovalKinds(r: AuthRequest) {
  return Object.keys(approvalAreas).filter((kind) => financeAreaAllowed(r, financeApprovalArea(kind)!));
}

export function financeApprovalAllowed(r: AuthRequest, kind: string, action: SecurityAction) {
  if (!hasScopedFinance(r)) return true;
  const area = financeApprovalArea(kind);
  return !!area && financeAreaAllowed(r, area, action);
}

function listArea(section: string) {
  return Object.hasOwn(financeListAreas, section) ? financeListAreas[section] : undefined;
}

type Requirement = [FinanceArea, SecurityAction];
const readAccess: Requirement[] = [];
const requireArea = (area: FinanceArea, action: SecurityAction = "read"): Requirement[] => [[area, action]];

export function financeRequirements(r: AuthRequest): Requirement[] | undefined {
  const path = (r.path ?? "").toLowerCase().replace(/^\/api(?=\/|$)/, "").replace(/\/+$/, "");
  const read = r.method === "GET" || r.method === "HEAD";
  const body = r.body ?? {};
  const parts = path.split("/");
  if (parts[1] !== "finance") return undefined;
  if (read && (path === "/finance/desk/access" || path === "/finance/access" || path === "/finance/catalog"))
    return readAccess;
  if (parts[2] === "imports" && parts[3]) {
    if (read && ["template", "errors"].some(x => parts.includes(x))) return requireArea("imports", "export");
    return requireArea("imports", read ? "read" : "create");
  }
  if (parts[2] === "desk") {
    const resource = parts[3], id = parts[4], operation = parts[5];
    if (resource === "cashier") {
      if (id === "payouts" || id === "payout-options") return readAccess;
      if (id === "incoming" || parts[6] === "resolve") return requireArea("approvals");
      return requireArea("payments", read ? "read" : "create");
    }
    const walletFilter: Requirement[] = r.query?.walletId ? [["wallets", "read"]] : [];
    if (read && ["list", "export"].includes(resource)) {
      const area = listArea(id);
      if (!area) return undefined;
      const requirements = requireArea(area, resource === "export" ? "export" : "read");
      return area === "overview" ? [...requirements, ...walletFilter] : requirements;
    }
    if (resource === "overview" && read) return [["overview", "read"], ...walletFilter];
    if (resource === "students" && read)
      return id ? requireArea("accounts") :
        financeAreaAllowed(r, "accounts") ? requireArea("accounts") : requireArea("payments", "create");
    if (resource === "statements" && read) return [["accounts", "export"], ["payments", "read"], ["refunds", "read"], ["tariffs", "read"]];
    if (resource === "receipts" && read) return requireArea("payments", "export");
    if (resource === "accountant-exports") return requireArea("approvals");
    if (resource === "payment-plans") return requireArea("reports", read ? "read" : "create");
    if (resource === "reminder-history") return requireArea("reports");
    if (resource === "reminders") return requireArea("reports", "create");
    if (resource === "payments") return read && id
      ? requireArea("payments") : requireArea("payments", read ? "read" : "create");
    if (resource === "attachments") return requireArea("expenses", read ? "read" : "create");
    if (resource === "expenses") return requireArea("expenses", read ? "read" :
      operation === "decision" ? ["SUBMIT", "WITHDRAW", "PAY"].includes(body.action) ? "update" : "approve" : body.id ? "update" : "create");
    if (["wallets", "grants", "transfers"].includes(resource) && !read)
      return resource === "wallets" ? [["wallets", "create"], ["wallets", "approve"]] :
        requireArea("wallets", resource === "grants" ? "approve" : "update");
    if (resource === "budgets" && !read) return requireArea("expenses", "approve");
    if (["salaries","salary-rates","payroll"].includes(resource) && !read)
      return requireArea("payroll", operation === "decision" ? ["SUBMIT", "WITHDRAW", "PAY"].includes(body.action) ? "update" : "approve" :
        Number(body.revision ?? body.version ?? 0) > 0 ||
        (!financeAreaAllowed(r, "payroll", "create") && resource !== "salary-rates") ? "update" : "create");
    return undefined;
  }
  const resource = parts[2], id = parts[3], operation = parts[4];
  if (read) {
    if (resource === "overview") return requireArea("overview");
    if (resource === "approvals") return requireArea("approvals");
    if (resource === "accounts" && id) return requireArea("accounts");
    if (["accounts","contracts","invoices"].includes(resource)) return requireArea("accounts");
    if (resource === "payments") return requireArea("payments");
    if (resource === "receipts") return requireArea("payments", "export");
    return undefined;
  }
  if (r.method !== "POST") return undefined;
  if (resource === "export") {
    const area = listArea(String(body.section ?? body.kind ?? "accounts"));
    return area ? requireArea(area, "export") : undefined;
  }
  if (resource === "contracts") return requireArea("accounts", operation === "state" ? "approve" : id ? "update" : "create");
  if (resource === "invoices") return requireArea("accounts", id === "issue" ? "approve" : "create");
  if (["services","tariffs","discounts"].includes(resource))
    return resource === "services"
      ? [["tariffs", id ? "update" : "create"], ["tariffs", "approve"]]
      : requireArea("tariffs", id ? "update" : "create");
  if (resource === "payments") return id === "reversal" ? requireArea("refunds", "create") : requireArea("payments", "create");
  if (resource === "payment-drafts") return requireArea("payments", "update");
  if (resource === "allocations") return [["payments", "update"], ["accounts", "read"]];
  if (resource === "periods") return requireArea("wallets", "approve");
  if (resource === "requests") {
    const area = financeApprovalArea(String(body.kind));
    if (!area) return undefined;
    const requirements = requireArea(area, area === "accounts" && body.kind !== "OPENING" ? "update" : "create");
    if (body.approveNow) requirements.push([area, "approve"]);
    return requirements;
  }
  if (resource === "approvals" && operation === "decision") return requireArea("approvals", "approve");
  if (resource === "approvals" && operation === "execute") return [["approvals", "approve"], ["refunds", "update"]];
  return undefined;
}

export function financeScopeBlocks(r: AuthRequest, financialRequest: boolean) {
  if (!hasScopedFinance(r) || !financialRequest) return false;
  const requirements = financeRequirements(r);
  // Embedded finance reports and other alternate surfaces can combine multiple
  // areas. Only their explicitly scoped finance counterparts are enabled.
  return !requirements || !requirements.every(([area, action]) => financeAreaAllowed(r, area, action));
}

export function scopedFinanceAction(r: AuthRequest): SecurityAction | undefined {
  if (!hasScopedFinance(r)) return;
  const requirements = financeRequirements(r);
  return requirements?.[0]?.[1];
}
