"use client";
import { FinanceImportPanel, financeWhen } from "./finance-import-panel";
import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  Printer,
  Plus,
  RefreshCw,
  UserRound,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { FinanceCommands } from "@/lib/finance-commands";
import {
  FinanceCatalog,
  FinanceView,
  FinanceDetail,
  minorMoney,
  fromMinor,
} from "@/lib/finance";
import {
  DeskMeta,
  DeskRow,
  DeskList,
  deskTitle,
  civil,
  deskDownload,
  deskPost,
} from "@/lib/finance-desk";
import { FinanceEditor, FinanceAction } from "./finance-editor";
import { AccountantExportDialog, CashierCaseDialog, CashierWalletPolicy, PaymentPlanDialog, type CashierCase } from "./finance-case-dialogs";
import { FinanceDeskForm, DeskAction } from "./finance-studio-forms";
import {
  Cash,
  Status,
  Metrics,
  Empty,
  Loading,
  Pager,
  Tabs,
  Notice,
  DeskDialog,
} from "./finance-studio-ui";
import s from "./finance-studio.module.css";
import type { EmployeeCapability } from "@/lib/employee-capabilities";
import { financeAllowed, financeAreaFor, type FinanceActionKey, type FinanceSection } from "@/lib/finance-permissions";
const titles: Record<string, [string, string]> = {
  overview: [
    "Moliya holati",
    "Maktab moliyaviy ko‘rsatkichlari va operatsiyalar",
  ],
  accounts: [
    "Shartnomalar va hisoblar",
    "O‘quvchilar shartnomalari va hisob-kitoblari",
  ],
  payments: [
    "To‘lovlar",
    "O‘quvchilardan tushgan to‘lovlar, chiqim va qaytarishlar",
  ],
  expenses: [
    "Xarajatlar va ish haqi",
    "Maktab xarajatlari va xodimlar ish haqi",
  ],
  tariffs: [
    "Tariflar va chegirmalar",
    "O‘quv to‘lovlari tariflari va chegirmalar",
  ],
  approvals: [
    "Tasdiqlashlar",
    "Moliyaviy operatsiyalar bo‘yicha tasdiqlash navbati",
  ],
  reports: [
    "Qarzdorlik hisoboti",
    "Muddati o‘tgan o‘quvchi to‘lovlari va eslatmalar",
  ],
};
const defaults: Record<string, string> = {
  accounts: "contracts",
  payments: "payments",
  expenses: "expenses",
  tariffs: "tariffs",
  approvals: "PENDING",
};
type FinanceRequirement = [FinanceSection, FinanceActionKey];
const legacyRequirements: Record<string, FinanceRequirement[]> = {
  contract: [["accounts", "create"]],
  "contract-edit": [["accounts", "update"]],
  "contract-state": [["accounts", "approve"]],
  generate: [["accounts", "create"]],
  issue: [["accounts", "approve"]],
  opening: [["accounts", "create"]],
  adjustment: [["accounts", "update"]],
  cancel: [["accounts", "update"]],
  discount: [["tariffs", "create"]],
  "discount-edit": [["tariffs", "update"]],
  tariff: [["tariffs", "create"]],
  service: [["tariffs", "create"], ["tariffs", "approve"]],
  allocate: [["payments", "update"], ["accounts", "read"]],
  refund: [["refunds", "create"]],
  reverse: [["refunds", "create"]],
  execute: [["approvals", "approve"], ["refunds", "update"]],
  close: [["wallets", "approve"]],
  reopen: [["wallets", "approve"]],
};
const approvalAreas: Record<string, FinanceSection> = {
  REFUND: "refunds", REVERSE: "refunds", TARIFF: "tariffs", DISCOUNT: "tariffs",
  CONTRACT: "accounts", ADJUSTMENT: "accounts", CANCEL_INVOICE: "accounts", OPENING: "accounts",
};
const asContract = (r: DeskRow) => ({ ...r, studentName: r.name }) as any;
export function FinanceStudio({ view = "overview", grant, accountant = false, workspaceTitle }: { view?: FinanceView; grant?: EmployeeCapability; accountant?: boolean; workspaceTitle?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const shortcut = searchParams.get("open");
  const studentShortcut = searchParams.get("student");
  const openedShortcut = useRef(false);
  const permits = (area: FinanceSection, action?: FinanceActionKey) => financeAllowed(grant, area, action);
  const allowedTabs = view === "payments"
    ? accountant ? [["today", "Bugun"], ["payments", "Barcha to‘lovlar"], ["receipts", "Kvitansiyalar"], ["reversed", "Bekor qilingan"]]
      : [["payments", "Kirim"], ["outflow", "Chiqim"], ["refunds", "Qaytarishlar"]]
    : view === "expenses" ? [["expenses", "Xarajatlar"], ["payroll", "Ish haqi"]] : null;
  const tabs = allowedTabs?.filter(([value]) => permits(financeAreaFor(view, value)));
  const initialTab = tabs && (grant?.financePermissions != null || accountant)
    ? tabs.find(([value]) => value === requestedTab)?.[0] ?? tabs[0]?.[0] ?? ""
    : requestedTab ?? defaults[view] ?? "";
  const viewAllowed = permits(financeAreaFor(view, initialTab)) && (!tabs || tabs.length > 0);
  const walletFilterAllowed = view !== "overview" || permits("wallets");
  const
    [importOpen, setImportOpen] = useState(false),
    [importBlocked, setImportBlocked] = useState(false),
    importAnchor = useRef<HTMLDivElement>(null),
    [meta, setMeta] = useState<DeskMeta | null>(null),
    [catalog, setCatalog] = useState<FinanceCatalog | null>(null),
    [resource, setResource] = useState<{
      key: string;
      list?: DeskList;
      overview?: DeskRow;
    } | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [denied, setDenied] = useState(false),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0),
    [tick, redraw] = useState(0),
    [tab, setTab] = useState(initialTab),
    [page, setPage] = useState(1),
    [month, setMonth] = useState(
      new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Tashkent",
        year: "numeric",
        month: "2-digit",
      }).format(new Date()),
    ),
    [search, setSearch] = useState(""),
    [q, setQ] = useState(""),
    [year, setYear] = useState(""),
    [classId, setClass] = useState(""),
    [state, setState] = useState("ALL"),
    [walletId, setWallet] = useState(""),
    [age, setAge] = useState("ALL"),
    [category, setCategory] = useState(""),
    [sort, setSort] = useState("DATE_DESC"),
    [chosen, setChosen] = useState<string[]>([]),
    [legacy, setLegacy] = useState<FinanceAction | null>(null),
    [action, setAction] = useState<DeskAction | null>(null),
    [child, setChild] = useState<{
      kind: string;
      id: string;
      row?: DeskRow;
    } | null>(null),
    [detail, setDetail] = useState<DeskRow | null>(null),
    [detailTab, setDetailTab] = useState("journal"),
    [detailPage, setDetailPage] = useState(1),
    [childLoading, setChildLoading] = useState(false),
    [reminder, setReminder] = useState(false),
    [reminderSms, setReminderSms] = useState(false),
    [reminderData, setReminderData] = useState<DeskRow | null>(null),
    [reminderLoading, setReminderLoading] = useState(false);
  const [exportDesk, setExportDesk] = useState<{ path: string; file: string } | null>(null);
  const [waitingExports, setWaitingExports] = useState<Record<string, { reason: string; format: string } | undefined>>({});
  const [planStudent, setPlanStudent] = useState<DeskRow | null>(null);
  const [cashierCase, setCashierCase] = useState<CashierCase | null>(null);
  const refresh = () => setRevision((n) => n + 1);
  const commands = useMemo(
    () =>
      new FinanceCommands(
        (path, body) => api(path, deskPost(body)),
        () => redraw((n) => n + 1),
        () => {
          setAction(null);
          setLegacy(null);
          setReminder(false);
          setNotice("Amal saqlandi. Qoldiq va holatlar yangilandi.");
          refresh();
        },
      ),
    [],
  );
  const area = financeAreaFor(view, tab);
  const scoped = grant?.financePermissions != null;
  const isManager = meta?.access.mode === "MANAGER",
    canWrite = (isManager || meta?.access.mode === "CASHIER") &&
      meta?.access.write !== false && (permits(area, "create") || permits(area, "update")),
    isRequestor = meta?.access.mode === "REQUESTOR";
  const section =
    view === "accounts"
      ? tab
      : view === "payments"
        ? accountant ? "payments" : tab
        : view === "expenses"
          ? tab
          : view === "approvals"
            ? "approvals"
            : view === "reports"
              ? "debt"
              : view === "tariffs"
                ? tab === "discounts"
                  ? "discounts"
                  : "tariffs"
                : "";
  const params = new URLSearchParams({
    month: accountant && view === "payments" && tab === "today" ? new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Tashkent", year:"numeric", month:"2-digit"}).format(new Date()) : month,
    ...(accountant && view === "payments" && tab === "today" ? { paymentView: "TODAY" } : {}),
    ...(accountant && view === "payments" && tab === "reversed" ? { paymentView: "REVERSED" } : {}),
    page: String(page),
    sort,
    ...(q ? { q } : {}),
    ...(year ? { yearId: year } : {}),
    ...(classId ? { classId } : {}),
    ...(walletId ? { walletId } : {}),
    ...(category ? { category } : {}),
    ...(view === "approvals" ? { status: tab } : { status: state }),
    ...(view === "reports" ? { age } : {}),
  });
  const queryKey = params.toString();
  const dataKey = view + "/" + section + "?" + queryKey;
  const list = resource?.key === dataKey ? (resource.list ?? null) : null;
  const overview =
    resource?.key === dataKey ? (resource.overview ?? null) : null;
  useEffect(() => {
    if (!viewAllowed) return;
    const c = new AbortController();
    setDenied(false);
    setError("");
    api<DeskMeta>("/finance/desk/access", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setMeta(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setDenied(e.status === 401 || e.status === 403);
          setLoading(false);
        }
      });
    return () => c.abort();
  }, [revision, viewAllowed]);
  useEffect(() => {
    if (!isManager) return;
    const c = new AbortController();
    api<FinanceCatalog>("/finance/catalog", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setCatalog(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [isManager, revision]);
  useEffect(() => {
    const t = setTimeout(() => setQ(search), 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    setTab(initialTab);
    setPage(1);
    setChild(null);
    setLegacy(null);
    setAction(null);
    setState("ALL");
    setCategory("");
    setChosen([]);
  }, [view, initialTab]);
  useEffect(() => {
    setPage(1);
    setChosen([]);
  }, [tab, month, q, year, classId, state, walletId, age, category, sort]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("status")) setState(p.get("status")!);
    if (p.get("month")) setMonth(p.get("month")!);
    if (walletFilterAllowed && p.get("walletId")) setWallet(p.get("walletId")!);
    if (p.get("student")) setChild({ kind: "student", id: p.get("student")! });
  }, []);
  useEffect(() => {
    if (!meta) return;
    if (
      (isRequestor && view !== "expenses") ||
      (meta.access.mode === "CASHIER" &&
        !["overview", "payments"].includes(view))
    ) {
      setDenied(true);
      setLoading(false);
      return;
    }
    const c = new AbortController();
    setLoading(true);
    setError("");
    setDenied(false);
    setResource(null);
    if (view === "tariffs" && tab !== "discounts") {
      setLoading(false);
      return () => c.abort();
    }
    const path =
      view === "overview"
        ? "/finance/desk/overview?" + queryKey
        : "/finance/desk/list/" + section + "?" + queryKey;
    api<any>(path, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) {
          setResource({
            key: dataKey,
            ...(view === "overview" ? { overview: d } : { list: d }),
          });
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setDenied(e.status === 401 || e.status === 403);
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [meta?.access.mode, view, section, queryKey, revision]);
  useEffect(() => {
    if (!child) {
      setDetail(null);
      return;
    }
    const c = new AbortController();
    setChildLoading(true);
    setDetail(null);
    const path =
      child.kind === "student"
        ? "/finance/desk/students/" +
          child.id +
          "?month=" +
          month +
          "&page=" +
          detailPage
        : child.kind === "payment"
          ? "/finance/desk/payments/" + child.id
          : child.kind === "expense"
            ? "/finance/desk/expenses/" + child.id
            : "";
    if (!path) {
      setDetail(child.row || null);
      setChildLoading(false);
      return () => c.abort();
    }
    api<DeskRow>(path, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setDetail(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setChildLoading(false);
      });
    return () => c.abort();
  }, [child?.id, child?.kind, revision, detailPage]);
  useEffect(() => {
    if (!importOpen) return;
    const t = requestAnimationFrame(() => {
      importAnchor.current?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
      importAnchor.current
        ?.querySelector<HTMLElement>("h2")
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(t);
  }, [importOpen]);
  useEffect(() => {
    if (!commands.blocked && !importBlocked) return;
    const before = (e: BeforeUnloadEvent) => e.preventDefault(),
      click = (e: MouseEvent) => {
        const el =
          e.target instanceof Element ? e.target.closest("a,button") : null;
        if (
          el &&
          !el.closest("dialog") &&
          !el.closest("form") &&
          el.getAttribute("aria-label") !== "Tizimdan chiqish"
        ) {
          e.preventDefault();
          e.stopPropagation();
          setNotice("Avval kutilayotgan amal natijasini tekshiring.");
        }
      };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
    };
  }, [commands.blocked, tick, importBlocked]);
  useEffect(() => {
    if (!reminder) return;
    const c = new AbortController();
    setReminderData(null);
    setReminderSms(false);
    setReminderLoading(true);
    api<DeskRow>("/finance/desk/reminders?" + queryKey, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setReminderData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setReminderLoading(false);
      });
    return () => c.abort();
  }, [reminder]);
  useEffect(() => {
    if (!accountant || openedShortcut.current || !meta) return;
    if (view === "accounts" && studentShortcut && permits("accounts") &&
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(studentShortcut)) {
      openedShortcut.current = true;
      setChildLoading(true);
      setChild({ kind: "student", id: studentShortcut, row: { id: studentShortcut } });
    }
    if (shortcut === "payment" && view === "payments" && canWrite) {
      openedShortcut.current = true;
      setAction({ kind: "payment" });
    }
    if (shortcut === "reminder" && view === "reports" && isManager && list?.items.length && permits("reports", "create")) {
      openedShortcut.current = true;
      setReminder(true);
    }
  }, [accountant, shortcut, studentShortcut, view, meta, canWrite, isManager, list]);
  const permitsLegacy = (v: FinanceAction) => {
    if (!scoped) return true;
    if (v.kind === "decision") {
      const source = approvalAreas[v.approval?.kind ?? ""];
      return !!source && permits("approvals", "approve") && permits(source, "approve");
    }
    return legacyRequirements[v.kind]?.every(([section, right]) => permits(section, right)) ?? false;
  };
  const openLegacy = (v: FinanceAction) => {
    if (!permitsLegacy(v)) return;
    if (!commands.blocked) {
      commands.reset();
      setLegacy(accountant && ["discount", "discount-edit"].includes(v.kind) ? { ...v, documentedDiscount: true } : v);
      setError("");
    }
  };
  const openAction = (v: DeskAction) => {
    if (scoped) {
      const update = v.row ? "update" : "create";
      const decisions = ["SUBMIT", "PAY"].includes(v.action ?? "") ? "update" : "approve";
      const requirements: Record<string, FinanceRequirement> = {
        payment: ["payments", "create"],
        expense: ["expenses", update],
        budget: ["expenses", "approve"],
        rate: ["payroll", update],
        salary: ["payroll", update],
        calculate: ["payroll", update],
        decision: [v.row?.kind === "EXPENSE" ? "expenses" : "payroll", decisions],
        wallet: ["wallets", "create"],
        grant: ["wallets", "approve"],
        transfer: ["wallets", "update"],
      };
      const needed = requirements[v.kind];
      if (!needed || !permits(...needed)) return;
    }
    if (!commands.blocked) {
      commands.reset();
      setAction(v);
      setError("");
    }
  };
  const openChild = (kind: string, row: DeskRow) => {
    if (!commands.blocked) {
      setDetail(null);
      setChildLoading(true);
      setChild({ kind, id: row.id, row });
      setDetailTab("journal");
      setDetailPage(1);
      setLegacy(null);
      setAction(null);
    }
  };
  const clear = () => {
    setSearch("");
    setQ("");
    setClass("");
    setState("ALL");
    setAge("ALL");
    setCategory("");
    setWallet("");
    setPage(1);
  };
  const download = (path: string, name: string) =>
    void deskDownload(path, name).catch((e) => setError(e.message));
  const exportFile = (format = "XLSX") =>
    download(
      "/finance/desk/export/" +
        (view === "overview" ? "overview" : section) +
        "?" +
        new URLSearchParams({ ...Object.fromEntries(params), format }),
      "moliya-" + (section || view) + "." + (format === "PDF" ? "pdf" : "xlsx"),
    );
  const table = (
    headers: string[],
    rows: DeskRow[],
    render: (row: DeskRow, index: number) => React.ReactNode,
    mobile = false,
  ) => (
    <div className={s.tableWrap}>
      <table className={s.table + (mobile ? " " + s.mobileList : "")}>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id || i}>{render(row, i)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  const rows = list?.items || [],
    summary = list?.summary;
  const filtered =
    !!q || !!classId || state !== "ALL" || age !== "ALL" || !!category;
  const empty = (firstTitle: string, create?: () => void) => (
    <Empty
      search={filtered}
      title={filtered ? undefined : firstTitle}
      action={
        filtered ? (
          <button onClick={clear}>Filtrlarni tozalash</button>
        ) : create ? (
          <button className={s.primary} onClick={create}>
            <Plus size={13} />
            Yangi yozuv
          </button>
        ) : undefined
      }
    />
  );
  const toggle = (id: string) =>
    setChosen((old) =>
      old.includes(id) ? old.filter((x) => x !== id) : [...old, id],
    );
  const selectedGrade = catalog?.classes.find((c) => c.id === classId)?.grade;
  const tariffRows = (catalog?.tariffs || [])
    .filter(
      (t) =>
        (!selectedGrade || !t.grades || t.grades.includes(selectedGrade)) &&
        includesText(
          (catalog?.services.find((s) => s.id === t.serviceId)?.name || "") +
            " " +
            t.startMonth,
          q,
        ),
    )
    .sort((a, b) =>
      sort === "AMOUNT_DESC"
        ? minorMoney(a.amount) > minorMoney(b.amount)
          ? -1
          : minorMoney(a.amount) < minorMoney(b.amount)
            ? 1
            : 0
        : sort === "NAME_ASC"
          ? (
              catalog?.services.find((s) => s.id === a.serviceId)?.name || ""
            ).localeCompare(
              catalog?.services.find((s) => s.id === b.serviceId)?.name || "",
              "uz",
            )
          : b.startMonth.localeCompare(a.startMonth) || b.revision - a.revision,
    );
  const payroll = rows[0];
  const legacyInline =
    legacy &&
    [
      "contract",
      "contract-edit",
      "tariff",
      "discount",
      "discount-edit",
    ].includes(legacy.kind);
  let title =
    child?.kind === "student"
      ? "O‘quvchining moliyaviy kartasi"
      : child?.kind === "payment"
        ? "To‘lov tafsiloti"
        : child?.kind === "expense"
          ? "Xarajat so‘rovini ko‘rib chiqish"
          : legacyInline
            ? {
                contract: "Yangi shartnoma",
                "contract-edit": "Shartnomani tahrirlash",
                tariff: "Tarif yaratish",
                discount: "Chegirma yaratish",
                "discount-edit": "Chegirmani tahrirlash",
              }[legacy.kind] || titles[view][0]
            : action?.kind === "expense"
              ? "Xarajat so‘rovi"
              : titles[view][0];
  const childBack = () => {
    if (!commands.blocked) {
      setChild(null);
      setDetail(null);
      setLegacy(null);
      setAction(null);
    }
  };
  const filters = (
    <div className={s.filters}>
      <select
        aria-label="Saralash"
        value={sort}
        onChange={(e) => setSort(e.target.value)}
      >
        <option value="DATE_DESC">Sana: yangisi avval</option>
        <option value="NAME_ASC">Nom: A–Z</option>
        <option value="AMOUNT_DESC">Summa: kattasi avval</option>
      </select>
      <input
        aria-label="Moliya qidiruvi"
        placeholder={
          view === "reports"
            ? "O‘quvchi, ota-ona yoki sinf bo‘yicha qidirish…"
            : view === "expenses"
              ? "Qabul qiluvchi yoki maqsad bo‘yicha qidirish…"
              : "Ism, hujjat yoki kod bo‘yicha qidirish…"
        }
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {view === "expenses" && tab === "expenses" && (
        <select
          aria-label="Xarajat toifasi bo‘yicha filtr"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Barcha toifalar</option>
          {[
            ...new Set(
              [
                category,
                ...(list?.budgets || []).map((x) => x.category),
                ...rows.map((x) => x.category),
              ].filter(Boolean),
            ),
          ].map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      )}
      {view === "approvals" && (
        <select
          aria-label="So‘rov turi"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Barcha so‘rovlar</option>
          {[
            "EXPENSE",
            "PAYROLL",
            "REFUND",
            "DISCOUNT",
            "CONTRACT",
            "TARIFF",
            "ADJUSTMENT",
            "CANCEL_INVOICE",
            "REVERSE",
            "OPENING",
          ].map((x) => (
            <option key={x} value={x}>
              {deskTitle(x)}
            </option>
          ))}
        </select>
      )}
      {catalog &&
        ["accounts", "payments", "reports", "tariffs"].includes(view) && (
          <select
            aria-label="Sinf"
            value={classId}
            onChange={(e) => setClass(e.target.value)}
          >
            <option value="">Barcha sinflar</option>
            {catalog.classes
              .filter((c) => !year || c.academicYearId === year)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
          </select>
        )}
      {!["overview", "tariffs", "approvals", "reports"].includes(view) &&
        !(view === "expenses" && tab === "payroll") && (
          <select
            aria-label="Holat yoki to‘lov usuli"
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="ALL">Barcha holatlar</option>
            {(view === "payments"
              ? ["CASH", "BANK", "TERMINAL"]
              : view === "accounts" && tab === "contracts"
                ? ["ACTIVE", "ENDED", "EXPIRED", "UNPAID"]
                : view === "accounts"
                  ? ["DRAFT", "ISSUED", "OVERDUE"]
                  : ["DRAFT", "PENDING", "APPROVED", "PAID", "RETURNED"]
            ).map((x) => (
              <option key={x} value={x}>
                {deskTitle(x) === "UNPAID"
                  ? "Qoldig‘i bor"
                  : x === "EXPIRED"
                    ? "Muddati tugagan"
                    : deskTitle(x)}
              </option>
            ))}
          </select>
        )}
      {view === "reports" && (
        <select
          aria-label="Kechikish muddati"
          value={age}
          onChange={(e) => setAge(e.target.value)}
        >
          <option value="ALL">Barcha muddatlar</option>
          {["1-7", "8-30", "31-60", "60+"].map((a) => (
            <option key={a} value={a}>
              {a} kun
            </option>
          ))}
        </select>
      )}
    </div>
  );
  const exportPath = "/finance/desk/export/" + (view === "overview" ? "overview" : section) + "?" + params;
  const exportButton = isManager && meta?.access.export!==false && permits(area, "export") && (accountant ? (
    <button type="button" onClick={() => setExportDesk({ path: exportPath, file: "moliya-" + (section || view) })}>
      <Download size={13}/> {waitingExports[exportPath] ? "Eksportni olish" : "Eksport"}
    </button>
  ) : (
    <details className={s.exportMenu}>
      <summary>
        <Download size={13} />
        Eksport ▾
      </summary>
      <div>
        <button onClick={() => exportFile()}>Excel (.xlsx)</button>
        <button onClick={() => exportFile("PDF")}>PDF</button>
      </div>
    </details>
  ));
  if (!viewAllowed) return <section className={s.card} role="alert">Bu moliya bo‘limiga kirish ruxsati yo‘q.</section>;
  return (
    <section
      className={s.studio}
      data-accountant={accountant || undefined}
      data-finance-pending={commands.blocked || undefined}
    >
      <p className={s.breadcrumb}>
        Moliya › {titles[view][0]}
        {child ? " › Tafsilot" : ""}
      </p>
      <header className={s.heading}>
        <div>
          {(child || legacyInline || action?.kind === "expense") && (
            <button type="button" className={s.link} onClick={childBack}>
              <ArrowLeft size={13} />
              Ro‘yxatga qaytish
            </button>
          )}
          <h1>{child ? title : workspaceTitle ?? title}</h1>
          <p>
            {child
              ? "Shartlar, summalar va o‘zgarishlar tarixi"
              : titles[view][1]}
          </p>
        </div>
        <div className={s.actions}>
          {(legacyInline ||
            action?.kind === "expense" ||
            child?.kind === "expense") && (
            <button onClick={() => window.print()}>
              <Printer size={13} />
              Chop etish / PDF
            </button>
          )}
          {!child && !legacyInline && action?.kind !== "expense" && (
            <>
              {(isManager || meta?.access.mode === "CASHIER") && meta?.access.write !== false && permits("imports", "create") && <button
                disabled={commands.blocked || importBlocked}
                onClick={() => {
                  if (importOpen)
                    importAnchor.current?.scrollIntoView({
                      behavior: window.matchMedia(
                        "(prefers-reduced-motion: reduce)",
                      ).matches
                        ? "auto"
                        : "smooth",
                      block: "start",
                    });
                  else setImportOpen(true);
                }}
              >
                ↑ Excel’dan import
              </button>}
              {exportButton}
              {view === "accounts" && isManager && canWrite && permits("accounts", "create") && meta?.access.create!==false && (
                <button
                  className={s.primary}
                  onClick={() => openLegacy({ kind: "contract" })}
                >
                  Yangi shartnoma
                </button>
              )}
              {view === "payments" && permits("payments", "create") && (isManager || meta?.access.mode === "CASHIER") && meta?.access.write !== false && (
                <button
                  className={s.primary}
                  onClick={() => openAction({ kind: "payment" })}
                >
                  To‘lov qabul qilish
                </button>
              )}
              {view === "expenses" &&
                tab === "expenses" && permits("expenses", "create") &&
                meta?.access.mode !== "CASHIER" && (
                  <button
                    className={s.primary}
                    onClick={() => openAction({ kind: "expense" })}
                  >
                    Xarajat so‘rovi
                  </button>
                )}
              {view === "tariffs" && isManager && permits("tariffs", "create") && (
                <button
                  className={s.primary}
                  onClick={() =>
                    openLegacy({
                      kind: tab === "discounts" ? "discount" : "tariff",
                    })
                  }
                >
                  {tab === "discounts" ? "Yangi chegirma" : "Yangi tarif"}
                </button>
              )}
              {view === "reports" && isManager && permits("reports", "create") && (
                <button
                  className={s.primary}
                  disabled={!rows.length}
                  onClick={() => setReminder(true)}
                >
                  Eslatma tayyorlash
                </button>
              )}
            </>
          )}
          {child?.kind === "student" && permits("payments", "create") && meta?.access.write !== false && (
            <button
              className={s.primary}
              onClick={() =>
                openAction({ kind: "payment", row: { studentId: child.id } })
              }
            >
              To‘lov qabul qilish
            </button>
          )}
          {meta?.access.mode === "CASHIER" && !child && view === "overview" && meta.wallets.filter(w => w.kind === "CASH").map(w =>
            <button key={w.id} onClick={() => setCashierCase({ walletId: w.id, label: w.name })}>Kassa farqi · {w.name}</button>)}
          {meta?.access.mode === "CASHIER" && child?.kind === "payment" && detail?.walletId && !detail.reversed &&
            <button onClick={() => setCashierCase({ walletId: detail.walletId, sourceId: detail.id, label: detail.number })}>Bekor qilish so‘rovi</button>}
          {child?.kind === "payment" && permits("payments", "export") && (
            <button
              onClick={() =>
                download("/finance/desk/receipts/" + child.id, "kvitansiya.pdf")
              }
            >
              Kvitansiya (PDF)
            </button>
          )}
        </div>
      </header>
      {meta && !legacyInline && action?.kind !== "expense" && !child && (
        <div className={s.context}>
          <span>{meta.school.shortName || meta.school.name}</span>
          <span>·</span>
          <span>Valyuta: UZS</span>
          <span>·</span>
          <label>
            Davr{" "}
            <input
              aria-label="Moliya davri"
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
            />
          </label>
          {meta.years.length > 0 && ["accounts", "reports"].includes(view) && (
            <select
              aria-label="Moliya o‘quv yili"
              value={year}
              onChange={(e) => setYear(e.target.value)}
            >
              <option value="">Barcha o‘quv yillari</option>
              {meta.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
          )}
          {!isRequestor && walletFilterAllowed && (
            <select
              aria-label="Kassa yoki bank bo‘yicha filtr"
              value={walletId}
              onChange={(e) => setWallet(e.target.value)}
            >
              <option value="">Barcha hisoblar</option>
              {meta.wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          <button
            className={s.icon}
            aria-label="Moliya ma’lumotlarini yangilash"
            disabled={commands.blocked}
            onClick={refresh}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      )}
      {notice && (
        <div role="status" className={s.notice + " " + s.successNotice}>
          {notice}
        </div>
      )}
      {error && !denied && (
        <Notice error>
          <strong>Ma’lumot yuklanmadi</strong>
          <p>{error}</p>
          <button onClick={refresh}>Qayta urinish</button>
        </Notice>
      )}
      {denied ? (
        <section className={s.card}>
          <Empty
            denied
            title={
              view === "expenses" && tab === "payroll"
                ? "Ish haqini ko‘rish huquqi yo‘q"
                : "Bu bo‘limga kirish huquqi yo‘q"
            }
            description="Ushbu ma’lumotlarni ko‘rish uchun tegishli moliyaviy vakolat talab qilinadi."
          />
        </section>
      ) : !meta ? (
        <Loading />
      ) : legacyInline && catalog ? (
        <FinanceEditor
          key={legacy.kind + legacy.id}
          action={legacy}
          catalog={catalog}
          controller={commands}
          onClose={() => {
            if (!commands.blocked) setLegacy(null);
          }}
          inline
        />
      ) : action?.kind === "expense" ? (
        <FinanceDeskForm
          action={action}
          meta={meta}
          month={month}
          commands={commands}
          close={() => setAction(null)}
          inline
          accountant={accountant}
        />
      ) : child ? (
        childLoading ? (
          <Loading />
        ) : (
          detail && (
            <>
              {child.kind === "student" && (
                <>
                  <section className={s.card}>
                    <div className={s.person}>
                      <span className={s.avatar}>
                        <UserRound size={23} />
                      </span>
                      <div>
                        <strong>{detail.student.name}</strong>
                        <small>
                          {detail.classCode} sinf · {detail.student.studentNo}
                        </small>
                      </div>
                      <Status value={detail.student.status || "ACTIVE"} />
                    </div>
                    <div className={s.facts}>
                      <div>
                        <small>To‘lovchi</small>
                        {detail.payers
                          ?.map((p: DeskRow) => p.name)
                          .join(", ") || "Belgilanmagan"}
                      </div>
                      <div>
                        <small>Shartnoma</small>
                        {detail.contracts[0]?.number || "Mavjud emas"}
                      </div>
                      <div>
                        <small>Xizmatlar</small>
                        {detail.contracts[0]?.terms?.serviceIds
                          .map(
                            (id: string) =>
                              catalog?.services.find((s) => s.id === id)?.name,
                          )
                          .join(", ") || "—"}
                      </div>
                      <div>
                        <small>To‘lanadigan oylar</small>
                        {detail.contracts[0]?.terms?.billMonths?.join(", ") ||
                          "—"}
                      </div>
                    </div>
                    <Metrics
                      items={[
                        {
                          title: "Hisoblangan",
                          value: <Cash value={detail.totals?.charged} />,
                          note: "Chiqarilgan hisoblar",
                        },
                        {
                          title: "Hisoblarga to‘langan",
                          value: <Cash value={detail.totals?.paid} />,
                          tone: "green",
                        },
                        {
                          title: "Qarz",
                          value: <Cash value={detail.balance.debt} />,
                          tone: "red",
                        },
                        {
                          title: "Taqsimlanmagan avans",
                          value: <Cash value={detail.balance.advance} />,
                          tone: "green",
                        },
                      ]}
                    />
                    <Tabs
                      items={[
                        ["journal", "To‘lovlar jurnali"],
                        ["calculation", "Hisob-kitob"],
                        ["contract", "Shartnoma"],
                        ["parent", "Ota-ona"],
                      ]}
                      value={detailTab}
                      onChange={setDetailTab}
                    />
                    {detailTab === "journal" && (
                      <>
                        {table(
                          [
                            "Oy / hisob",
                            "Summa",
                            "To‘langan",
                            "Qoldiq",
                            "Holat",
                          ],
                          detail.invoices,
                          (i) => (
                            <>
                              <td>
                                {i.period}
                                <small>
                                  {i.number} · muddat {civil(i.dueDate)}
                                </small>
                              </td>
                              <td data-money>
                                <Cash value={i.net} />
                              </td>
                              <td data-money>
                                <Cash value={i.paid} />
                              </td>
                              <td data-money>
                                <Cash value={i.balance} />
                              </td>
                              <td>
                                <Status
                                  value={
                                    i.status === "DRAFT"
                                      ? "DRAFT"
                                      : i.overdue
                                        ? "OVERDUE"
                                        : minorMoney(i.balance) === BigInt(0)
                                          ? "PAID"
                                          : minorMoney(i.paid) > BigInt(0)
                                            ? "UNPAID"
                                            : "ISSUED"
                                  }
                                  label={
                                    i.status === "ISSUED" &&
                                    minorMoney(i.paid) > 0 &&
                                    minorMoney(i.balance) > 0
                                      ? "Qisman"
                                      : undefined
                                  }
                                />
                                {i.status === "ISSUED" && (
                                  <button
                                    className={s.link}
                                    onClick={() =>
                                      openLegacy({
                                        kind: "adjustment",
                                        studentId: child.id,
                                        invoice: i as any,
                                      })
                                    }
                                  >
                                    Tuzatish
                                  </button>
                                )}
                              </td>
                            </>
                          ),
                        )}
                        <Pager
                          total={detail.total}
                          page={detailPage}
                          hasNext={detail.hasNext}
                          setPage={setDetailPage}
                        />
                      </>
                    )}
                    {detailTab === "calculation" && (
                      <>
                        {table(
                          [
                            "Sana",
                            "Amal",
                            "Summa",
                            "Qarz o‘zgarishi",
                            "Avans o‘zgarishi",
                          ],
                          detail.operations,
                          (o) => (
                            <>
                              <td>{civil(o.date)}</td>
                              <td>
                                {deskTitle(o.kind)}
                                {o.receiptNumber && (
                                  <button
                                    className={s.link}
                                    onClick={() => openChild("payment", o)}
                                  >
                                    {o.receiptNumber}
                                  </button>
                                )}
                              </td>
                              <td>
                                <Cash value={o.amount} />
                              </td>
                              <td>
                                <Cash value={o.debtDelta} />
                              </td>
                              <td>
                                <Cash value={o.advanceDelta} />
                              </td>
                            </>
                          ),
                        )}
                        {detail.operationsHasNext && (
                          <button onClick={() => setDetailPage((p) => p + 1)}>
                            Keyingi operatsiyalar →
                          </button>
                        )}
                      </>
                    )}
                    {detailTab === "contract" && (
                      <>
                        {detail.contracts.map((c: DeskRow) => (
                          <div className={s.preview} key={c.id}>
                            <h3>
                              {c.number} <Status value={c.status} />
                            </h3>
                            <p>Oylar: {c.terms?.billMonths.join(", ")}</p>
                            <p>
                              Xizmatlar:{" "}
                              {c.terms?.serviceIds
                                .map(
                                  (id: string) =>
                                    catalog?.services.find((s) => s.id === id)
                                      ?.name,
                                )
                                .join(", ")}
                            </p>
                            <div className={s.actions}>
                              <button
                                onClick={() =>
                                  openLegacy({
                                    kind: "contract-edit",
                                    contract: c as any,
                                  })
                                }
                              >
                                Shartnomani tahrirlash
                              </button>
                              <button
                                onClick={() =>
                                  openLegacy({
                                    kind: "discount",
                                    contract: c as any,
                                  })
                                }
                              >
                                Chegirma
                              </button>
                              <button
                                onClick={() =>
                                  openLegacy({
                                    kind: "contract-state",
                                    contract: c as any,
                                  })
                                }
                              >
                                Holatini o‘zgartirish
                              </button>
                            </div>
                          </div>
                        ))}
                        <div className={s.reportTools}>
                          <button
                            onClick={() =>
                              openLegacy({
                                kind: "contract",
                                studentId: child.id,
                              })
                            }
                          >
                            Yangi shartnoma
                          </button>
                          <button
                            onClick={() =>
                              openLegacy({
                                kind: "opening",
                                studentId: child.id,
                              })
                            }
                          >
                            Boshlang‘ich qarz / avans
                          </button>
                        </div>
                      </>
                    )}
                    {detailTab === "parent" && (
                      <>
                        <h3>Moliyaviy ruxsati tasdiqlangan to‘lovchilar</h3>
                        {detail.payers?.length ? (
                          detail.payers.map((p: DeskRow) => (
                            <div className={s.person} key={p.id}>
                              <span className={s.avatar}>
                                <UserRound size={20} />
                              </span>
                              <strong>{p.name}</strong>
                              <Status value="ACTIVE" />
                            </div>
                          ))
                        ) : (
                          <Empty
                            title="To‘lovchi belgilanmagan"
                            description="O‘quvchi profilida moliyaviy ruxsatli ota-ona yoki vasiyni belgilang."
                          />
                        )}
                      </>
                    )}
                  </section>
                  <div className={s.actions}>
                    {detail.funding
                      .filter((f: DeskRow) => minorMoney(f.available) > 0)
                      .map((f: DeskRow) => (
                        <button
                          key={f.id}
                          onClick={() =>
                            openLegacy({
                              kind: "allocate",
                              studentId: child.id,
                              funding: f as any,
                            })
                          }
                        >
                          Avansni taqsimlash · <Cash value={f.available} />
                        </button>
                      ))}
                    <button
                      onClick={() =>
                        download(
                          "/finance/desk/statements/" + child.id,
                          "moliyaviy-karta.pdf",
                        )
                      }
                    >
                      Moliyaviy varaqa (PDF)
                    </button>
                  </div>
                </>
              )}
              {child.kind === "payment" && (
                <>
                  <section className={s.card}>
                    <div className={s.person}>
                      <span className={s.avatar}>
                        <UserRound size={22} />
                      </span>
                      <div>
                        <strong>{detail.name}</strong>
                        <small>
                          {detail.studentNo} · {detail.payer}
                        </small>
                      </div>
                      <Status
                        value={
                          detail.reversed
                            ? "REVERSED"
                            : minorMoney(detail.returned) > 0
                              ? "PARTIAL_REFUND"
                              : "CONFIRMED"
                        }
                      />
                    </div>
                    <Metrics
                      items={[
                        {
                          title: "To‘lov summasi",
                          value: <Cash value={detail.amount} />,
                        },
                        {
                          title: "To‘lov sanasi",
                          value: (
                            <span style={{ fontSize: 18 }}>
                              {civil(detail.date)}
                            </span>
                          ),
                        },
                        {
                          title: "To‘lov usuli",
                          value: (
                            <span style={{ fontSize: 18 }}>
                              {deskTitle(detail.method)}
                            </span>
                          ),
                        },
                        {
                          title: "Kvitansiya №",
                          value: (
                            <span style={{ fontSize: 16 }}>
                              {detail.number}
                            </span>
                          ),
                        },
                      ]}
                    />
                    <div className={s.columns}>
                      <section className={s.preview}>
                        <h2>Dastlabki to‘lov taqsimoti</h2>
                        {table(
                          ["Xizmat / hisob", "Summa"],
                          detail.allocations,
                          (x) => (
                            <>
                              <td>
                                {x.number}
                                <small>
                                  {x.lines
                                    ?.map((l: DeskRow) => l.name)
                                    .join(", ")}
                                </small>
                              </td>
                              <td data-money>
                                <Cash value={x.amount} />
                              </td>
                            </>
                          ),
                        )}
                        <dl>
                          <div>
                            <dt>Taqsimlanmagan qoldiq</dt>
                            <dd>
                              <Cash value={detail.available} />
                            </dd>
                          </div>
                          <div>
                            <dt>Qaytarilgan</dt>
                            <dd>
                              <Cash value={detail.returned} />
                            </dd>
                          </div>
                        </dl>
                      </section>
                      <section className={s.preview}>
                        <h2>To‘lov tarixi</h2>
                        <ol className={s.timeline}>
                          {detail.history.map((h: DeskRow) => (
                            <li key={h.id}>
                              <strong>{deskTitle(h.kind)}</strong> ·{" "}
                              <Cash value={h.amount} />
                              <small>
                                {civil(h.date)} · {h.reference}
                              </small>
                            </li>
                          ))}
                        </ol>
                      </section>
                    </div>
                    <div className={s.reportTools}>
                      {isManager && !detail.reversed && permits("refunds", "create") && (
                        <>
                          <button
                            className={s.primary}
                            onClick={() =>
                              openLegacy({
                                kind: "refund",
                                studentId: detail.studentId,
                                funding: {
                                  id: detail.id,
                                  kind: "PAYMENT",
                                  receiptNumber: detail.number,
                                  amount: detail.amount,
                                  available: detail.available,
                                  date: detail.date,
                                  method: detail.method,
                                } as any,
                              })
                            }
                          >
                            ↶ Qaytarish so‘rovi
                          </button>
                          <button
                            onClick={() =>
                              openLegacy({
                                kind: "reverse",
                                directReversal: accountant,
                                studentId: detail.studentId,
                                funding: {
                                  id: detail.id,
                                  kind: "PAYMENT",
                                  receiptNumber: detail.number,
                                  amount: detail.amount,
                                  available: detail.available,
                                  date: detail.date,
                                  method: detail.method,
                                } as any,
                              })
                            }
                          >
                            Xato yozuvni bekor qilish
                          </button>
                        </>
                      )}
                      <button
                        onClick={() =>
                          download(
                            "/finance/desk/receipts/" + detail.id,
                            "kvitansiya.pdf",
                          )
                        }
                      >
                        Kvitansiyani yuklab olish
                      </button>
                    </div>
                  </section>
                </>
              )}
              {child.kind === "expense" && (
                <>
                  <section className={s.card}>
                    <div className={s.person}>
                      <FileText size={25} />
                      <div>
                        <strong>{detail.category}</strong>
                        <small>
                          So‘rov № {detail.number} · {civil(detail.date)}
                        </small>
                      </div>
                      <Status value={detail.status} />
                    </div>
                    <Metrics
                      items={[
                        {
                          title: "So‘rov summasi",
                          value: <Cash value={detail.amount} />,
                        },
                        {
                          title: "Budjet toifasi",
                          value: (
                            <span style={{ fontSize: 16 }}>
                              {detail.category}
                            </span>
                          ),
                        },
                        {
                          title: "Tashabbuskor",
                          value: (
                            <span style={{ fontSize: 16 }}>
                              {detail.author}
                            </span>
                          ),
                        },
                        {
                          title: "Qabul qiluvchi",
                          value: (
                            <span style={{ fontSize: 16 }}>
                              {detail.recipient}
                            </span>
                          ),
                        },
                      ]}
                    />
                    <div className={s.columns}>
                      <section className={s.preview}>
                        <h2>Asos va hujjat</h2>
                        <p>{detail.reason}</p>
                        {detail.attachment ? (
                          <>
                            <FileText size={35} />
                            <p>
                              {detail.attachment.name} ·{" "}
                              {Math.ceil(detail.attachment.bytes / 1024)} KB
                            </p>
                            <button
                              onClick={() =>
                                download(
                                  "/finance/desk/attachments/" +
                                    detail.attachment.id,
                                  detail.attachment.name,
                                )
                              }
                            >
                              Hujjatni ko‘rish
                            </button>
                          </>
                        ) : (
                          <p className={s.subtle}>Ilova biriktirilmagan.</p>
                        )}
                      </section>
                      <section className={s.preview}>
                        <h2>Budjetga ta’siri</h2>
                        <p>Hisob: {detail.wallet}</p>
                        {detail.budget ? (
                          <dl>
                            <div>
                              <dt>Oylik reja</dt>
                              <dd>
                                <Cash value={detail.budget.amount} />
                              </dd>
                            </div>
                            <div>
                              <dt>Amaldagi sarf</dt>
                              <dd>
                                <Cash value={detail.budget.spent} />
                              </dd>
                            </div>
                            <div>
                              <dt>Ushbu xarajat</dt>
                              <dd>
                                <Cash value={detail.amount} />
                              </dd>
                            </div>
                            <div>
                              <dt>Qoladigan qoldiq</dt>
                              <dd>
                                <Cash value={detail.budget.remaining} />
                              </dd>
                            </div>
                          </dl>
                        ) : (
                          <p className={s.subtle}>
                            Bu toifaga budjet belgilanmagan yoki budjetni
                            ko‘rish vakolati yo‘q.
                          </p>
                        )}
                      </section>
                    </div>
                    <h2 style={{ marginTop: 20 }}>Jarayon tarixi</h2>
                    <ol className={s.timeline}>
                      {detail.history.map((h: DeskRow, i: number) => (
                        <li key={i}>
                          <strong>
                            {h.action.includes("APPROVE")
                              ? "Tasdiqlandi"
                              : h.action.includes("RETURN")
                                ? "Qaytarildi"
                                : h.action.includes("PAY")
                                  ? "To‘landi"
                                  : h.action.includes("SUBMIT")
                                    ? "Tasdiqlashga yuborildi"
                                    : "So‘rov saqlandi"}
                          </strong>
                          <small>
                            {civil(h.createdAt)} · {h.actorName}
                          </small>
                          <p>{h.reason}</p>
                        </li>
                      ))}
                    </ol>
                    <div className={s.formActions}>
                      {["DRAFT", "RETURNED"].includes(detail.status) && permits("expenses", "update") && (
                        <>
                          <button
                            onClick={() =>
                              openAction({ kind: "expense", row: detail })
                            }
                          >
                            Tahrirlash
                          </button>
                          <button
                            className={s.primary}
                            onClick={() =>
                              openAction({
                                kind: "decision",
                                row: { ...detail, kind: "EXPENSE" },
                                action: "SUBMIT",
                              })
                            }
                          >
                            Tasdiqlashga yuborish
                          </button>
                        </>
                      )}
                      {detail.status === "PENDING" && meta.access.approve && permits("expenses", "approve") && (
                        <>
                          <button
                            onClick={() =>
                              openAction({
                                kind: "decision",
                                row: { ...detail, kind: "EXPENSE" },
                                action: "RETURN",
                              })
                            }
                          >
                            Sabab bilan qaytarish
                          </button>
                          <button
                            className={s.success}
                            onClick={() =>
                              openAction({
                                kind: "decision",
                                row: { ...detail, kind: "EXPENSE" },
                                action: "APPROVE",
                              })
                            }
                          >
                            Tasdiqlash
                          </button>
                        </>
                      )}
                      {(detail.status === "APPROVED" || accountant && detail.status === "PENDING" && detail.attachmentId && minorMoney(detail.amount) <= BigInt(500000000)) && isManager && permits("expenses", "update") && (
                        <button
                          className={s.primary}
                          onClick={() =>
                            openAction({
                              kind: "decision",
                              row: { ...detail, kind: "EXPENSE" },
                              action: "PAY",
                            })
                          }
                        >
                          To‘langanini qayd etish
                        </button>
                      )}
                    </div>
                  </section>
                </>
              )}
            </>
          )
        )
      ) : loading ||
        (isManager && !catalog) ||
        (!error &&
          (view === "overview"
            ? !overview
            : !(view === "tariffs" && tab === "tariffs") && !list)) ? (
        <Loading />
      ) : view === "overview" && overview && accountant && ["wallets", "monthly"].includes(tab) ? (
        <section className={s.card}>
          <Tabs items={[["", "Umumiy"], ["wallets", "Kassalar"], ["monthly", "Oylik jamlama"]]} value={tab} onChange={setTab}/>
          {tab === "wallets" ? <>
            {table(["Kassa", "Turi", "Valyuta", "Qoldiq"], meta?.wallets ?? [], x => <>
              <td>{x.name}</td><td>{deskTitle(x.kind)}</td><td>{x.currency}</td><td data-money><Cash value={x.balance}/></td>
            </>)}
            {!meta?.wallets.length && empty("Kassalar mavjud emas")}
          </> : table(["Oy", "Tushum", "Xarajat"], overview.chart, x => <>
            <td>{x.month}</td><td data-money><Cash value={x.income}/></td><td data-money><Cash value={x.expense}/></td>
          </>)}
        </section>
      ) : view === "overview" && overview ? (
        <>
          {accountant && <Tabs items={[["", "Umumiy"], ["wallets", "Kassalar"], ["monthly", "Oylik jamlama"]]} value={tab} onChange={setTab}/>}
          <Metrics
            items={[
              {
                title: "Balans",
                value: <Cash value={overview.balance} />,
                note: civil(overview.asOf) + " holatiga",
                onClick: () =>
                  router.push(
                    "/dashboard/finance/payments?month=" +
                      month +
                      (walletId ? "&walletId=" + walletId : ""),
                  ),
              },
              {
                title: "Tushum",
                value: <Cash value={overview.income} />,
                tone: "green",
                onClick: permits("payments") ? () =>
                  router.push("/dashboard/finance/payments?month=" + month) : undefined,
              },
              {
                title: "Xarajat",
                value: <Cash value={overview.expense} />,
                tone: "red",
                onClick: isManager
                  ? () =>
                      router.push("/dashboard/finance/expenses?month=" + month)
                  : undefined,
              },
              {
                title: "Muddati o‘tgan qarz",
                value: <Cash value={overview.overdue} />,
                tone: "amber",
                note:
                  overview.overdueStudents !== null
                    ? overview.overdueStudents + " nafar o‘quvchi"
                    : "Ko‘rish vakolati yo‘q",
                onClick: isManager
                  ? () => router.push("/dashboard/finance/reports")
                  : undefined,
              },
            ]}
          />
          <div className={s.columns}>
            <section className={s.card}>
              <div className={s.heading}>
                <h2>Tushum va xarajatlar</h2>
                <small>Oxirgi 6 oy</small>
              </div>
              {overview.chart.some(
                (x: DeskRow) => Number(x.income) || Number(x.expense),
              ) ? (
                <>
                  <div
                    className={s.chart}
                    role="img"
                    aria-label="Oxirgi olti oylik haqiqiy tushum va xarajatlar"
                  >
                    <div className={s.chartAxis} aria-hidden="true">
                      {[1, 0.75, 0.5, 0.25, 0].map((factor) => (
                        <span key={factor}>
                          {chartLabel(
                            Math.max(
                              1,
                              ...overview.chart.flatMap((x: DeskRow) => [
                                Number(x.income),
                                Number(x.expense),
                              ]),
                            ) * factor,
                          )}
                        </span>
                      ))}
                    </div>
                    {overview.chart.map((x: DeskRow) => {
                      const max = Math.max(
                        1,
                        ...overview.chart.flatMap((v: DeskRow) => [
                          Number(v.income),
                          Number(v.expense),
                        ]),
                      );
                      return (
                        <div key={x.month} className={s.chartGroup}>
                          <i
                            className={s.bar}
                            style={{
                              height:
                                Math.max(1, (Number(x.income) / max) * 100) +
                                "%",
                            }}
                            title={x.month + " tushum: " + x.income + " UZS"}
                          />
                          <i
                            className={s.bar + " " + s.out}
                            style={{
                              height:
                                Math.max(1, (Number(x.expense) / max) * 100) +
                                "%",
                            }}
                            title={x.month + " xarajat: " + x.expense + " UZS"}
                          />
                          <small>
                            {
                              [
                                "Yan",
                                "Fev",
                                "Mar",
                                "Apr",
                                "May",
                                "Iyun",
                                "Iyul",
                                "Avg",
                                "Sen",
                                "Okt",
                                "Noy",
                                "Dek",
                              ][Number(x.month.slice(5)) - 1]
                            }
                          </small>
                        </div>
                      );
                    })}
                  </div>
                  <div className={s.legend}>
                    <span>
                      <i />
                      Tushum
                    </span>
                    <span>
                      <i />
                      Xarajat
                    </span>
                  </div>
                </>
              ) : (
                <Empty
                  title="Operatsiyalar hali yo‘q"
                  description="Haqiqiy kirim va chiqimlar qayd etilgach grafik shakllanadi."
                />
              )}
            </section>
            <section className={s.card}>
              <h2>So‘nggi operatsiyalar</h2>
              <div className={s.recent}>
                {overview.recent.map((x: DeskRow) => (
                  <button
                    key={x.id}
                    onClick={() =>
                      x.kind === "PAYMENT"
                        ? openChild("payment", x)
                        : x.kind === "EXPENSE"
                          ? openChild("expense", { id: x.sourceId })
                          : router.push("/dashboard/finance/expenses")
                    }
                  >
                    <div>
                      <strong>
                        {deskTitle(x.kind)} · {x.name}
                      </strong>
                      <small>{x.wallet}</small>
                    </div>
                    <div>
                      <strong
                        className={x.kind === "PAYMENT" ? s.green : s.red}
                      >
                        {x.kind === "PAYMENT" ? "+" : "−"}
                        <Cash value={x.amount} />
                      </strong>
                      <small>{civil(x.date)}</small>
                    </div>
                  </button>
                ))}
              </div>
              {!overview.recent.length && (
                <Empty title="Operatsiyalar mavjud emas" />
              )}
            </section>
          </div>
          <section className={s.card}>
            <div className={s.heading}>
              <h2>Davr balansi</h2>
              <small>
                Ichki o‘tkazmalar umumiy tushum/chiqimga qo‘shilmaydi
              </small>
            </div>
            <div className={s.facts}>
              <div>
                <small>Davr boshi</small>
                <Cash value={overview.opening} />
              </div>
              <div>
                <small>Qaytarish / bekor qilish</small>
                <Cash value={overview.refund} />
              </div>
              <div>
                <small>Ichki o‘tkazma (sof)</small>
                <Cash value={overview.transfers} />
              </div>
              <div>
                <small>Boshlang‘ich qoldiq kiritilishi</small>
                <Cash value={overview.openingAdjustments} />
              </div>
            </div>
            {minorMoney(overview.unassigned) !== BigInt(0) && (
              <Notice>
                Avvalgi yozuvlarda hisob biriktirilmagan sof mablag‘:{" "}
                <Cash value={overview.unassigned} />. Bu summa balansda alohida
                hisobga olingan.
              </Notice>
            )}
            {isManager && (
              <div className={s.actions}>
                {meta.access.approve && permits("wallets", "create") && (
                  <button onClick={() => openAction({ kind: "wallet" })}>
                    + Kassa / bank hisobi
                  </button>
                )}
                {meta.access.approve && permits("wallets", "approve") && (
                  <button onClick={() => openAction({ kind: "grant" })}>
                    Kassirga hisob biriktirish
                  </button>
                )}
                {meta.wallets.some(wallet=>wallet.version!==undefined) && <CashierWalletPolicy wallets={meta.wallets} saved={refresh}/>}
                {permits("wallets", "update") && meta.access.write !== false && <button
                  disabled={meta.wallets.length < 2}
                  onClick={() => openAction({ kind: "transfer" })}
                >
                  Ichki o‘tkazma
                </button>}
                {permits("reports") && <Link href="/dashboard/finance/reports">
                  Qarzdorlik hisoboti →
                </Link>}
                {catalog && meta.access.approve && permits("wallets", "approve") && (
                  <button
                    onClick={() =>
                      openLegacy({
                        kind: overview.period?.closedAt ? "reopen" : "close",
                        month,
                        version: overview.period?.version ?? 0,
                      })
                    }
                  >
                    Moliyaviy davrni yopish / ochish
                  </button>
                )}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {view === "accounts" && (
            <section className={s.card}>
              <Tabs
                items={[
                  ["contracts", "Shartnomalar"],
                  ["invoices", "Oylik hisoblar"],
                ]}
                value={tab}
                onChange={setTab}
              />
              {summary && (
                <Metrics
                  items={[
                    {
                      title:
                        tab === "contracts" ? "Jami shartnoma" : "Jami hisob",
                      value: summary.count,
                    },
                    {
                      title: tab === "contracts" ? "Amaldagi" : "Chiqarilgan",
                      value: (summary as any).active ?? summary.approved,
                      tone: "green",
                    },
                    {
                      title:
                        tab === "contracts" ? "Muddati tugagan" : "Qoralama",
                      value:
                        (summary as any).expired ?? (summary as any).draft ?? 0,
                      tone: "red",
                    },
                    {
                      title:
                        tab === "contracts" ? "Qoldig‘i bor" : "Muddati o‘tgan",
                      value:
                        (summary as any).unpaid ??
                        (summary as any).overdue ??
                        0,
                      tone: "amber",
                    },
                  ]}
                />
              )}{" "}
              {filters}
              {chosen.length > 0 && (
                <Notice>
                  {chosen.length} ta tanlandi{" "}
                  <button
                    className={s.primary}
                    onClick={() =>
                      openLegacy(
                        tab === "contracts"
                          ? {
                              kind: "generate",
                              month,
                              contracts: rows
                                .filter((x) => chosen.includes(x.id))
                                .map(asContract),
                            }
                          : {
                              kind: "issue",
                              invoices: rows.filter((x) =>
                                chosen.includes(x.id),
                              ) as any,
                            },
                      )
                    }
                  >
                    {tab === "contracts"
                      ? "Oy hisobini tayyorlash"
                      : "Hisoblarni chiqarish"}
                  </button>
                </Notice>
              )}
              {rows.length
                ? tab === "contracts"
                  ? table(
                      [
                        "",
                        "№",
                        "O‘quvchi",
                        "Sinf",
                        "Shartnoma summasi¹",
                        "Hisoblangan",
                        "To‘langan",
                        "Qoldiq",
                        "Holat",
                        "",
                      ],
                      rows,
                      (x, i) => (
                        <>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={x.number + " shartnomasini tanlash"}
                              checked={chosen.includes(x.id)}
                              onChange={() => toggle(x.id)}
                              disabled={x.status !== "ACTIVE"}
                            />
                          </td>
                          <td>{(page - 1) * 25 + i + 1}</td>
                          <td>
                            <button
                              className={s.link}
                              onClick={() =>
                                openChild("student", { id: x.studentId })
                              }
                            >
                              <strong>{x.name}</strong>
                            </button>
                            <small>{x.number}</small>
                          </td>
                          <td>{x.classCode}</td>
                          <td data-money>
                            <Cash value={x.planned} />
                          </td>
                          <td data-money>
                            <Cash value={x.charged} />
                          </td>
                          <td data-money>
                            <Cash value={x.paid} />
                          </td>
                          <td data-money>
                            <Cash value={x.balance} />
                          </td>
                          <td>
                            <Status value={x.status} />
                            {minorMoney(x.balance) > 0 && (
                              <small className={s.red}>Qoldig‘i bor</small>
                            )}
                          </td>
                          <td>
                            <button
                              onClick={() =>
                                openLegacy({
                                  kind: "contract-edit",
                                  contract: asContract(x),
                                })
                              }
                            >
                              Tahrirlash
                            </button>
                          </td>
                        </>
                      ),
                    )
                  : table(
                      [
                        "",
                        "Hisob / oy",
                        "O‘quvchi",
                        "Sinf",
                        "Summa",
                        "To‘langan",
                        "Qoldiq",
                        "Holat",
                        "",
                      ],
                      rows,
                      (x) => (
                        <>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={x.number + " hisobini tanlash"}
                              checked={chosen.includes(x.id)}
                              disabled={x.status !== "DRAFT"}
                              onChange={() => toggle(x.id)}
                            />
                          </td>
                          <td>
                            {x.number}
                            <small>
                              {x.period} · {civil(x.dueDate)}
                            </small>
                          </td>
                          <td>
                            <button
                              className={s.link}
                              onClick={() =>
                                openChild("student", { id: x.studentId })
                              }
                            >
                              {x.name}
                            </button>
                          </td>
                          <td>{x.classCode}</td>
                          <td data-money>
                            <Cash value={x.net} />
                          </td>
                          <td data-money>
                            <Cash value={x.paid} />
                          </td>
                          <td data-money>
                            <Cash value={x.balance} />
                          </td>
                          <td>
                            <Status value={x.overdue ? "OVERDUE" : x.status} />
                          </td>
                          <td>
                            <button
                              onClick={() =>
                                openAction({
                                  kind: "payment",
                                  row: { studentId: x.studentId },
                                })
                              }
                            >
                              To‘lov
                            </button>
                          </td>
                        </>
                      ),
                    )
                : empty(
                    tab === "contracts"
                      ? "Hali shartnoma yo‘q"
                      : "Bu oy uchun hisob chiqarilmagan",
                    () => openLegacy({ kind: "contract" }),
                  )}
              {list && <Pager {...list} setPage={setPage} />}
              <p className={s.subtle}>
                ¹ Shartnomadagi oylar uchun joriy tariflar asosidagi reja.
                Chiqarilgan hisoblarning saqlangan summasi alohida ko‘rsatiladi.
                Amaldagi shartnoma bir vaqtning o‘zida qarzdor bo‘lishi mumkin.
              </p>
            </section>
          )}
          {view === "payments" && (
            <section className={s.card}>
              <Tabs
                items={(tabs ?? []).filter(([id]) => isManager || id !== "outflow") as [string, string][]}
                value={tab}
                onChange={setTab}
              />
              {summary && (
                <Metrics
                  items={[
                    {
                      title: "Tanlangan davr summasi",
                      value: <Cash value={summary.amount} />,
                    },
                    {
                      title: "Bugungi summa",
                      value: (
                        <Cash value={(summary as any).todayAmount || "0"} />
                      ),
                      tone: "green",
                    },
                    { title: "Operatsiyalar soni", value: summary.count },
                    {
                      title: "O‘rtacha operatsiya",
                      value: (
                        <Cash
                          value={
                            summary.count
                              ? fromMinor(
                                  (minorMoney(summary.amount) +
                                    BigInt(Math.floor(summary.count / 2))) /
                                    BigInt(summary.count),
                                )
                              : "0"
                          }
                        />
                      ),
                      tone: "amber",
                    },
                  ]}
                />
              )}{" "}
              {filters}
              {rows.length
                ? table(
                    [
                      "№",
                      "O‘quvchi / oluvchi",
                      "Sana",
                      "To‘lov usuli",
                      "Hisob",
                      "Summa",
                      "Holat",
                      "",
                    ],
                    rows,
                    (x, i) => (
                      <>
                        <td data-label="№">{(page - 1) * 25 + i + 1}</td>
                        <td data-main data-label="Shaxs">
                          <button
                            className={s.link}
                            onClick={() =>
                              x.kind === "PAYMENT"
                                ? openChild("payment", x)
                                : x.kind === "EXPENSE"
                                  ? openChild("expense", { id: x.sourceId })
                                  : setTab("outflow")
                            }
                          >
                            <strong>{x.name}</strong>
                          </button>
                          <small>{x.number}</small>
                        </td>
                        <td data-label="Sana">
                          {civil(x.date)}
                          {x.createdAt && (
                            <small>Kiritildi: {financeWhen(x.createdAt)}</small>
                          )}
                        </td>
                        <td data-label="Usul">
                          {deskTitle(x.method || x.kind)}
                        </td>
                        <td data-label="Hisob">{x.wallet}</td>
                        <td data-label="Summa" data-money>
                          <Cash value={x.amount} />
                        </td>
                        <td data-label="Holat">
                          <Status value={x.status} />
                        </td>
                        <td>
                          {x.kind === "PAYMENT" && (
                            <button
                              onClick={() =>
                                download(
                                  "/finance/desk/receipts/" + x.id,
                                  "kvitansiya.pdf",
                                )
                              }
                            >
                              Kvitansiya
                            </button>
                          )}
                        </td>
                      </>
                    ),
                    true,
                  )
                : empty(
                    "Bu davrda operatsiya yo‘q",
                    canWrite
                      ? () => openAction({ kind: "payment" })
                      : undefined,
                  )}
              {list && <Pager {...list} setPage={setPage} />}
            </section>
          )}
          {view === "expenses" && (
            <section className={s.card}>
              <Tabs
                items={isRequestor ? [["expenses", "Mening xarajat so‘rovlarim"]]
                  : (tabs ?? []).filter(([id]) => !scoped || id !== "payroll" || meta.access.payroll) as [string, string][]}
                value={tab}
                onChange={setTab}
              />
              {tab === "expenses" ? (
                <>
                  {summary && (
                    <Metrics
                      items={[
                        {
                          title: "Oylik budjet",
                          value: isManager ? (
                            <Cash
                              value={fromMinor(
                                (list?.budgets || []).reduce(
                                  (a, x) => a + minorMoney(x.amount),
                                  BigInt(0),
                                ),
                              )}
                            />
                          ) : (
                            <span>Cheklangan</span>
                          ),
                        },
                        {
                          title: "To‘langan xarajatlar",
                          value: (
                            <Cash value={list?.budgetSpent ?? summary.spent} />
                          ),
                          tone: "green",
                        },
                        {
                          title: "Qolgan mablag‘",
                          value: isManager ? (
                            <Cash
                              value={fromMinor(
                                (list?.budgets || []).reduce(
                                  (a, x) => a + minorMoney(x.amount),
                                  BigInt(0),
                                ) -
                                  minorMoney(
                                    list?.budgetSpent ?? summary.spent,
                                  ),
                              )}
                            />
                          ) : (
                            <span>—</span>
                          ),
                        },
                        {
                          title: "Tasdiq kutmoqda",
                          value: summary.pending,
                          tone: "amber",
                        },
                      ]}
                    />
                  )}{" "}
                  {filters}
                  {isManager && meta.access.approve && permits(area, "approve") && (
                    <div className={s.actions} style={{ marginBottom: 14 }}>
                      <button onClick={() => openAction({ kind: "budget" })}>
                        + Budjet belgilash
                      </button>
                      {list?.budgets?.map((b) => (
                        <button
                          key={b.id}
                          onClick={() =>
                            openAction({
                              kind: "budget",
                              row: { ...b, category: b.category },
                            })
                          }
                        >
                          {b.category} · <Cash value={b.amount} />
                        </button>
                      ))}
                    </div>
                  )}
                  {rows.length
                    ? table(
                        [
                          "№",
                          "Qabul qiluvchi",
                          "Toifa",
                          "Sana",
                          "Summa",
                          "Holat",
                          "",
                        ],
                        rows,
                        (x, i) => (
                          <>
                            <td data-label="№">{(page - 1) * 25 + i + 1}</td>
                            <td data-main data-label="Qabul qiluvchi">
                              <button
                                className={s.link}
                                onClick={() => openChild("expense", x)}
                              >
                                <strong>{x.recipient}</strong>
                              </button>
                              <small>
                                {x.number} · {x.author}
                              </small>
                            </td>
                            <td data-label="Toifa">{x.category}</td>
                            <td data-label="Sana">
                              {civil(x.date)}
                              {x.createdAt && (
                                <small>
                                  Kiritildi: {financeWhen(x.createdAt)}
                                </small>
                              )}
                            </td>
                            <td data-label="Summa" data-money>
                              <Cash value={x.amount} />
                            </td>
                            <td data-label="Holat">
                              <Status value={x.status} />
                            </td>
                            <td>
                              <button onClick={() => openChild("expense", x)}>
                                Ko‘rish
                              </button>
                            </td>
                          </>
                        ),
                        true,
                      )
                    : empty("Xarajat so‘rovi hali yo‘q", () =>
                        openAction({ kind: "expense" }),
                      )}
                  {list && <Pager {...list} setPage={setPage} />}
                </>
              ) : !meta.access.payroll ? (
                <Empty
                  denied
                  title="Ish haqini ko‘rish huquqi yo‘q"
                  description="Faqat vakolatli direktor va buxgalter ish haqi bilan ishlaydi."
                />
              ) : (
                <>
                  <div className={s.heading}>
                    <h2>Ish haqi hisob-kitobi · {month}</h2>
                    <div className={s.actions}>
                      <button
                        disabled={!list?.staff?.length || !canWrite}
                        onClick={() =>
                          openAction({
                            kind: "salary",
                            staff: list?.staff || [],
                          })
                        }
                      >
                        Oylik tuzatma
                      </button>
                      <button
                        onClick={() =>
                          openAction({
                            kind: "rate",
                            staff: list?.staff || [],
                          })
                        }
                        disabled={!list?.staff?.length || !canWrite}
                      >
                        Doimiy stavka
                      </button>
                      <button
                        className={s.primary}
                        disabled={
                          !permits("payroll", payroll ? "update" : "create") ||
                          !!(payroll && !["DRAFT", "RETURNED"].includes(payroll.status))
                        }
                        onClick={() =>
                          openAction({
                            kind: "calculate",
                            row: payroll,
                            advice: list?.advice || [],
                          })
                        }
                      >
                        Hisoblash
                      </button>
                    </div>
                  </div>
                  {list?.staff?.some((p) => !p.salary && !p.rate) && (
                    <Notice>
                      {list.staff.filter((p) => !p.salary && !p.rate).length} ta
                      xodim uchun stavka kiritilmagan. Hisoblashdan oldin
                      to‘ldiring.
                    </Notice>
                  )}
                  {payroll ? (
                    <>
                      {filters}
                      <div className={s.actions} style={{ marginBottom: 15 }}>
                        <Status value={payroll.status} />
                        <small>
                          Hisoblash → Tekshirish → Tasdiqlash → To‘lash → Yopish
                        </small>
                      </div>
                      {table(
                        [
                          "№",
                          "Xodim",
                          "Asosiy haq",
                          "Qo‘shimcha",
                          "KPI bonus",
                          "Ushlanma",
                          "Jami",
                          "",
                        ],
                        [...payroll.rows]
                          .filter((x: DeskRow) =>
                            includesText(
                              x.name + " " + x.position + " " + x.employeeNo,
                              q,
                            ),
                          )
                          .sort((a: DeskRow, b: DeskRow) =>
                            sort === "AMOUNT_DESC"
                              ? minorMoney(a.total) > minorMoney(b.total)
                                ? -1
                                : minorMoney(a.total) < minorMoney(b.total)
                                  ? 1
                                  : 0
                              : sort === "NAME_ASC"
                                ? a.name.localeCompare(b.name, "uz")
                                : 0,
                          )
                          .slice((page - 1) * 25, page * 25),
                        (x, i) => (
                          <>
                            <td>{(page - 1) * 25 + i + 1}</td>
                            <td>
                              <strong>{x.name}</strong>
                              <small>{x.position}</small>
                            </td>
                            <td data-money>
                              <Cash value={x.base} unit={false} />
                            </td>
                            <td data-money>
                              <Cash value={x.extra} unit={false} />
                            </td>
                            <td data-money>
                              <Cash value={x.bonus} unit={false} />
                            </td>
                            <td data-money>
                              <Cash value={x.deduction} unit={false} />
                            </td>
                            <td data-money>
                              <Cash value={x.total} unit={false} />
                            </td>
                            <td>
                              {["DRAFT", "RETURNED"].includes(
                                payroll.status,
                              ) && (
                                <button
                                  onClick={() =>
                                    openAction({
                                      kind: "salary",
                                      row: list?.staff?.find(
                                        (s) => s.id === x.staffId,
                                      ),
                                      staff: list?.staff,
                                    })
                                  }
                                >
                                  Stavka
                                </button>
                              )}
                            </td>
                          </>
                        ),
                      )}
                      <div className={s.footer}>
                        <Pager
                          page={page}
                          total={
                            payroll.rows.filter((x: DeskRow) =>
                              includesText(
                                x.name + " " + x.position + " " + x.employeeNo,
                                q,
                              ),
                            ).length
                          }
                          hasNext={
                            page * 25 <
                            payroll.rows.filter((x: DeskRow) =>
                              includesText(
                                x.name + " " + x.position + " " + x.employeeNo,
                                q,
                              ),
                            ).length
                          }
                          setPage={setPage}
                        />
                        <strong>Jami ({payroll.rows.length} nafar)</strong>
                        <strong>
                          <Cash value={payroll.total} />
                        </strong>
                      </div>
                      <div className={s.formActions}>
                        {["DRAFT", "RETURNED"].includes(payroll.status) && permits("payroll", "update") && (
                          <button
                            className={s.primary}
                            onClick={() =>
                              openAction({
                                kind: "decision",
                                row: payroll,
                                action: "SUBMIT",
                              })
                            }
                          >
                            Tasdiqlashga yuborish
                          </button>
                        )}
                        {payroll.status === "PENDING" &&
                          meta.access.approve && permits("payroll", "approve") && (
                            <>
                              <button
                                onClick={() =>
                                  openAction({
                                    kind: "decision",
                                    row: payroll,
                                    action: "RETURN",
                                  })
                                }
                              >
                                Sabab bilan qaytarish
                              </button>
                              <button
                                className={s.success}
                                onClick={() =>
                                  openAction({
                                    kind: "decision",
                                    row: payroll,
                                    action: "APPROVE",
                                  })
                                }
                              >
                                Tasdiqlash
                              </button>
                            </>
                          )}
                        {payroll.status === "APPROVED" && permits("payroll", "update") && (
                          <button
                            className={s.primary}
                            onClick={() =>
                              openAction({
                                kind: "decision",
                                row: payroll,
                                action: "PAY",
                              })
                            }
                          >
                            Ish haqi to‘langanini qayd etish
                          </button>
                        )}
                        {payroll.status === "PAID" && meta.access.approve && permits("payroll", "approve") && (
                          <button
                            className={s.primary}
                            onClick={() =>
                              openAction({
                                kind: "decision",
                                row: payroll,
                                action: "CLOSE",
                              })
                            }
                          >
                            Davrni yopish
                          </button>
                        )}
                        {["PENDING", "APPROVED", "CLOSED"].includes(
                          payroll.status,
                        ) &&
                          meta.access.approve && permits("payroll", "approve") && (
                            <button
                              onClick={() =>
                                openAction({
                                  kind: "decision",
                                  row: payroll,
                                  action: "REOPEN",
                                })
                              }
                            >
                              Sabab bilan qayta ochish
                            </button>
                          )}
                      </div>
                    </>
                  ) : (
                    <>
                      <Empty
                        title="Bu oy uchun ish haqi hisoblanmagan"
                        description="Avval xodimlarning stavkalari va asoslangan tuzatishlarini kiriting, keyin hisoblang."
                        action={
                          <button
                            className={s.primary}
                            onClick={() =>
                              openAction({
                                kind: "calculate",
                                advice: list?.advice,
                              })
                            }
                          >
                            Hisoblash
                          </button>
                        }
                      />
                      {list?.staff?.length
                        ? table(
                            ["Xodim", "Lavozim", "Asosiy stavka", ""],
                            list.staff,
                            (p) => (
                              <>
                                <td>{p.name}</td>
                                <td>{p.position}</td>
                                <td>
                                  <Cash
                                    value={p.salary?.base ?? p.rate?.base}
                                  />
                                  {p.rate && (
                                    <small>{p.rate.month} dan doimiy</small>
                                  )}
                                </td>
                                <td>
                                  <button
                                    onClick={() =>
                                      openAction({
                                        kind: "rate",
                                        row: p,
                                        staff: list?.staff,
                                      })
                                    }
                                  >
                                    Doimiy stavka
                                  </button>
                                </td>
                              </>
                            ),
                          )
                        : null}
                    </>
                  )}
                </>
              )}
            </section>
          )}
          {view === "approvals" && (
            <section className={s.card}>
              <Tabs
                items={[
                  ["PENDING", "Kutilmoqda"],
                  ["APPROVED", "Tasdiqlangan"],
                  ["RETURNED", "Qaytarilgan"],
                ]}
                value={tab}
                onChange={setTab}
              />
              {summary && (
                <Metrics
                  items={[
                    {
                      title: "Jami so‘rovlar",
                      value: list?.approvalCounts?.total ?? summary.count,
                    },
                    {
                      title: "Tasdiqlangan",
                      value: list?.approvalCounts?.approved ?? summary.approved,
                      tone: "green",
                    },
                    {
                      title: "Qaytarilgan",
                      value: list?.approvalCounts?.returned ?? summary.returned,
                      tone: "red",
                    },
                    {
                      title: "Kutilmoqda",
                      value: list?.approvalCounts?.pending ?? summary.pending,
                      tone: "amber",
                    },
                  ]}
                />
              )}{" "}
              {filters}
              {rows.length
                ? table(
                    [
                      "№",
                      "So‘rov turi",
                      "Muallif / oluvchi",
                      "Summa / miqdor",
                      "Sana",
                      "Holat",
                      "",
                    ],
                    rows,
                    (x, i) => (
                      <>
                        <td>{(page - 1) * 25 + i + 1}</td>
                        <td>{deskTitle(x.kind)}</td>
                        <td>
                          {x.name}
                          <small>{x.reason}</small>
                        </td>
                        <td data-money>
                          {x.kind === "DISCOUNT" &&
                          x.payload?.kind === "PERCENT" ? (
                            x.amount + "%"
                          ) : (
                            <Cash value={x.amount} />
                          )}
                        </td>
                        <td>{civil(x.date)}</td>
                        <td>
                          <Status value={x.status} />
                        </td>
                        <td>
                          <button
                            className={s.primary}
                            disabled={x.origin === "LEGACY" && !permitsLegacy({ kind: "decision", approval: x as any })}
                            onClick={() =>
                              x.origin === "EXPENSE"
                                ? openChild("expense", x)
                                : x.origin === "PAYROLL"
                                  ? router.push(
                                      "/dashboard/finance/expenses?tab=payroll",
                                    )
                                  : openLegacy({
                                      kind: "decision",
                                      approval: x as any,
                                    })
                            }
                          >
                            Ko‘rib chiqish
                          </button>
                          {x.origin === "LEGACY" &&
                            x.kind === "REFUND" &&
                            x.status === "APPROVED" && permitsLegacy({ kind: "execute" }) && (
                              <button
                                onClick={() =>
                                  openLegacy({
                                    kind: "execute",
                                    approval: x as any,
                                  })
                                }
                              >
                                Qaytarishni bajarish
                              </button>
                            )}
                        </td>
                      </>
                    ),
                  )
                : empty("Tanlangan holatda so‘rov yo‘q")}
              {list && <Pager {...list} setPage={setPage} />}
            </section>
          )}
          {view === "tariffs" && catalog && (
            <section className={s.card}>
              <Tabs
                items={[
                  ["tariffs", "Tariflar"],
                  ["discounts", "Chegirmalar"],
                ]}
                value={tab}
                onChange={setTab}
              />
              {tab === "tariffs" ? (
                <>
                  <div className={s.tariffCards}>
                    {[
                      {
                        title: "Boshlang‘ich (1–4 sinf)",
                        grades: [1, 2, 3, 4],
                      },
                      { title: "O‘rta (5–7 sinf)", grades: [5, 6, 7] },
                      { title: "Yuqori (8–11 sinf)", grades: [8, 9, 10, 11] },
                    ].map((group) => {
                      const service =
                          catalog.services.find(
                            (s) =>
                              s.active &&
                              (s.code === "TUITION" ||
                                /o‘qish|ta.lim|tuition/i.test(s.name)),
                          ) || catalog.services.find((s) => s.active),
                        tariff = catalog.tariffs.find(
                          (t) =>
                            t.serviceId === service?.id &&
                            t.startMonth <= month &&
                            (!t.endMonth || t.endMonth >= month) &&
                            (!t.grades || t.grades.includes(group.grades[0])),
                        );
                      return (
                        <div key={group.title} className={s.metric}>
                          <span>{group.title}</span>
                          <strong>
                            <Cash value={tariff?.amount} />
                          </strong>
                          <small>
                            {service?.name || "Xizmat belgilanmagan"} · oylik
                            to‘lov
                          </small>
                        </div>
                      );
                    })}
                  </div>
                  {filters}
                  {tariffRows.length
                    ? table(
                        [
                          "№",
                          "Sinf",
                          "Xizmat",
                          "Oylik narx",
                          "Amal qilish",
                          "Versiya",
                          "Holat",
                          "",
                        ],
                        tariffRows.slice((page - 1) * 25, page * 25),
                        (t, i) => (
                          <>
                            <td>{(page - 1) * 25 + i + 1}</td>
                            <td>
                              {gradeLabels(
                                t.grades || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
                              )}
                            </td>
                            <td>
                              <strong>
                                {catalog.services.find(
                                  (s) => s.id === t.serviceId,
                                )?.name || "—"}
                              </strong>
                            </td>
                            <td data-money>
                              <Cash value={t.amount} />
                            </td>
                            <td>
                              {t.startMonth} — {t.endMonth || "Muddatsiz"}
                            </td>
                            <td>{t.revision}-versiya</td>
                            <td>
                              <Status
                                value={
                                  catalog.services.find(
                                    (s) => s.id === t.serviceId,
                                  )?.active
                                    ? "ACTIVE"
                                    : "ENDED"
                                }
                              />
                            </td>
                            <td>
                              <button
                                onClick={() => openLegacy({ kind: "tariff" })}
                              >
                                Yangi versiya
                              </button>
                            </td>
                          </>
                        ),
                      )
                    : empty("Tarif hali yaratilmagan", () =>
                        openLegacy({ kind: "tariff" }),
                      )}
                  <Pager
                    total={tariffRows.length}
                    page={page}
                    hasNext={page * 25 < tariffRows.length}
                    setPage={setPage}
                  />
                  <div className={s.reportTools}>
                    <button disabled={!permitsLegacy({ kind: "service" })} onClick={() => openLegacy({ kind: "service" })}>
                      + Xizmat yaratish
                    </button>
                    {catalog.access.approve && (
                      <>
                        <button onClick={() => openLegacy({ kind: "policy" })}>
                          To‘lov kuni va ota-ona kabineti
                        </button>
                        <small>
                          Ota-ona to‘lovlari:{" "}
                          {catalog.policy.parentPaymentsVisible === false
                            ? "yashirilgan"
                            : "ko‘rinadi"}
                        </small>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {filters}
                  {rows.length
                    ? table(
                        [
                          "O‘quvchi",
                          "Xizmat",
                          "Chegirma",
                          "Amal qilish",
                          "Holat",
                          "",
                        ],
                        rows,
                        (d) => (
                          <>
                            <td>
                              <button
                                className={s.link}
                                onClick={() =>
                                  openChild("student", { id: d.studentId })
                                }
                              >
                                {d.name}
                              </button>
                            </td>
                            <td>
                              {
                                catalog.services.find(
                                  (s) => s.id === d.serviceId,
                                )?.name
                              }
                            </td>
                            <td>
                              {d.kind === "PERCENT" ? (
                                d.value + "%"
                              ) : (
                                <Cash value={d.value} />
                              )}
                            </td>
                            <td>
                              {d.fromMonth} — {d.toMonth}
                            </td>
                            <td>
                              <Status value={d.active ? "ACTIVE" : "ENDED"} />
                            </td>
                            <td>
                              <button
                                onClick={() =>
                                  openLegacy({
                                    kind: "discount-edit",
                                    discount: d as any,
                                    studentId: d.studentId,
                                  })
                                }
                              >
                                Tahrirlash
                              </button>
                            </td>
                          </>
                        ),
                      )
                    : empty("Chegirma hali belgilanmagan", () =>
                        openLegacy({ kind: "discount" }),
                      )}
                  {list && <Pager {...list} setPage={setPage} />}
                  <Notice>
                    Bir xizmat va davrda bitta faol chegirma qo‘llanadi.
                    Chiqarilgan hisobni o‘zgartirish alohida asosli tuzatish
                    bilan bajariladi.
                  </Notice>
                </>
              )}
            </section>
          )}
          {view === "reports" && (
            <>
              <Metrics
                items={["1-7", "8-30", "31-60", "60+"].map((a, i) => ({
                  title: a + " kun",
                  value:
                    (summary as any)?.ages?.[a]?.count ??
                    rows.filter((x) => x.age === a).length,
                  note: (
                    <Cash value={(summary as any)?.ages?.[a]?.amount || "0"} />
                  ),
                  tone: i === 0 ? "green" : i === 3 ? "red" : "amber",
                  onClick: () => setAge(a),
                }))}
              />
              <section className={s.card}>
                {filters}
                {rows.length
                  ? table(
                      [
                        "№",
                        "O‘quvchi",
                        "Sinf",
                        "To‘lovchi",
                        "Qarzdorlik",
                        "To‘lov muddati",
                        "Kechikish",
                        "",
                      ],
                      rows,
                      (x, i) => (
                        <>
                          <td>{(page - 1) * 25 + i + 1}</td>
                          <td>
                            <button
                              className={s.link}
                              onClick={() =>
                                openChild("student", { id: x.studentId })
                              }
                            >
                              <strong>{x.name}</strong>
                            </button>
                            <small>{x.studentNo}</small>
                          </td>
                          <td>{x.classCode}</td>
                          <td>
                            {x.payer || "—"}
                            {accountant && x.phoneMasked && <small>{x.phoneMasked}</small>}
                            <small>{x.number}</small>
                          </td>
                          <td data-money>
                            <Cash value={x.amount} />
                          </td>
                          <td>{civil(x.dueDate)}</td>
                          <td>
                            <Status
                              value={x.age === "60+" ? "OVERDUE" : "UNPAID"}
                              label={x.days + " kun"}
                            />
                          </td>
                          <td>
                            <div className={s.actions}>
                              <button onClick={() => openAction({ kind: "payment", row: { studentId: x.studentId } })}>To‘lov</button>
                              {accountant && permits("reports", "create") &&
                                <button onClick={() => setPlanStudent(x)}>To‘lov rejasi</button>}
                            </div>
                          </td>
                        </>
                      ),
                    )
                  : empty("Muddati o‘tgan qarz yo‘q")}
                {list && <Pager {...list} setPage={setPage} />}
              </section>
            </>
          )}
        </>
      )}
      <div ref={importAnchor} className={s.importAnchor}>
        {importOpen && (
          <FinanceImportPanel
            key={view + ":" + section}
            preferred={
              view === "expenses"
                ? tab === "payroll"
                  ? "RATES"
                  : "EXPENSES"
                : view === "accounts"
                  ? tab === "invoices"
                    ? "INVOICES"
                    : "CONTRACTS"
                  : view === "tariffs"
                    ? tab === "discounts"
                      ? "DISCOUNTS"
                      : "TARIFFS"
                    : view === "payments"
                      ? tab === "outflow"
                        ? "OUTFLOW"
                        : tab === "refunds"
                          ? "REFUNDS"
                          : "PAYMENTS"
                      : view === "approvals"
                        ? "EXPENSES"
                        : view === "reports"
                          ? "OPENINGS"
                          : "PAYMENTS"
            }
            close={() => {
              if (!importBlocked) setImportOpen(false);
            }}
            saved={refresh}
            blocking={setImportBlocked}
          />
        )}
      </div>
      {action && action.kind !== "expense" && meta && (
        <FinanceDeskForm
          key={action.kind + action.row?.id + action.action}
          action={action}
          meta={meta}
          month={month}
          commands={commands}
          close={() => {
            if (!commands.blocked) setAction(null);
          }}
        />
      )}
      {legacy && !legacyInline && catalog && (
        <FinanceEditor
          key={legacy.kind + legacy.id}
          action={legacy}
          catalog={catalog}
          controller={commands}
          onClose={() => {
            if (!commands.blocked) setLegacy(null);
          }}
        />
      )}
      {exportDesk && <AccountantExportDialog path={exportDesk.path} file={exportDesk.file}
        initial={waitingExports[exportDesk.path]} close={() => setExportDesk(null)}
        waiting={value => setWaitingExports(previous => ({ ...previous, [exportDesk.path]: value }))}/>}
      {planStudent && <PaymentPlanDialog id={planStudent.studentId} name={planStudent.name}
        close={() => setPlanStudent(null)} saved={() => { setPlanStudent(null); setNotice("To‘lov rejasi saqlandi."); refresh(); }}/>}
      {cashierCase && <CashierCaseDialog request={cashierCase}
        close={() => setCashierCase(null)} saved={() => { setCashierCase(null); setNotice("So‘rov buxgalterga yuborildi."); refresh(); }}/>}
      {reminder && (
        <DeskDialog
          title="Qarzdorlik eslatmasini tayyorlash"
          subtitle="Ota-ona kabinetiga yuborish alohida tasdiqlanadi"
          close={() => {
            if (!commands.blocked) setReminder(false);
          }}
        >
          {reminderLoading ? (
            <Loading />
          ) : reminderData ? (
            <>
              <Notice>
                Joriy sahifadagi {reminderData.messages.length} ta o‘quvchi.
                Moliyaviy ruxsati va faol kabineti bor to‘lovchilarga
                yuboriladi. Bu bosqich hali xabar yubormaydi.
              </Notice>
              {accountant && <>
                <Notice>Kabinet va SMS matnida qarz summasi ko‘rsatilmaydi.</Notice>
                <label className={s.actions}><input type="checkbox" checked={reminderSms}
                  disabled={!reminderData.smsAvailable || commands.blocked}
                  onChange={e => setReminderSms(e.target.checked)}/> SMS orqali ham yuborish
                  {!reminderData.smsAvailable && <small>SMS kanali sozlanmagan.</small>}</label>
              </>}
              <div className={s.preview}>
                {reminderData.messages.map((x: DeskRow) => (
                  <div key={x.studentId}>
                    <p>{x.body}</p>
                    <Link href={"/dashboard/messages?"+new URLSearchParams({studentId:x.studentId,category:"FINANCE"})}>Axborotnomada eslatma tayyorlash</Link>
                    <small>
                      {x.recipients.length
                        ? "Qabul qiluvchilar: " +
                          x.recipients.map((p: DeskRow) => p.name).join(", ")
                        : "Mos faol to‘lovchi kabineti yo‘q — o‘tkazib yuboriladi."}
                    </small>
                  </div>
                ))}
              </div>
              {commands.error && (
                <Notice error>
                  {commands.error}
                  {commands.uncertain && (
                    <button
                      disabled={commands.busy}
                      onClick={() => void commands.retry()}
                    >
                      Ayni so‘rovni qayta tekshirish
                    </button>
                  )}
                </Notice>
              )}
              <div className={s.formActions}>
                <button
                  disabled={commands.blocked}
                  onClick={() => setReminder(false)}
                >
                  Bekor qilish
                </button>
                {accountant ? <button className={s.primary} disabled={commands.blocked ||
                    !reminderData.messages.some((item: DeskRow) => item.recipients.length)}
                  onClick={() => void commands.run("/finance/desk/reminders/send", {
                    month: reminderData.month, studentIds: reminderData.studentIds, fingerprint: reminderData.fingerprint,
                    sms: reminderSms,
                    reason: "Qarzdorlik bo‘yicha eslatma yuborildi",
                  })}>{reminderSms ? "Kabinet va SMS orqali yuborish" : "Kabinetga yuborish"}</button> : <Link className={s.primary} href="/dashboard/messages">Axborotnomani ochish</Link>}
              </div>
            </>
          ) : (
            <Notice error>
              Eslatma tayyorlanmadi. Oynani yopib, qayta urinib ko‘ring.
            </Notice>
          )}
        </DeskDialog>
      )}
    </section>
  );
}
function includesText(text: string, query: string) {
  return (
    !query ||
    text.toLocaleLowerCase("uz").includes(query.toLocaleLowerCase("uz"))
  );
}

function gradeLabels(grades: number[]) {
  const sorted = [...grades].sort((a, b) => a - b),
    ranges: string[] = [];
  let from = sorted[0],
    to = from;
  for (let i = 1; i <= sorted.length; i++) {
    if (sorted[i] === to + 1) {
      to = sorted[i];
      continue;
    }
    if (from !== undefined)
      ranges.push(from === to ? String(from) : from + "–" + to);
    from = sorted[i];
    to = from;
  }
  return ranges.join(", ");
}

function chartLabel(n: number) {
  return n >= 1e9
    ? (n / 1e9).toLocaleString("uz-UZ", { maximumFractionDigits: 1 }) + " mlrd"
    : n >= 1e6
      ? (n / 1e6).toLocaleString("uz-UZ", { maximumFractionDigits: 1 }) + " mln"
      : n >= 1e3
        ? (n / 1e3).toLocaleString("uz-UZ", { maximumFractionDigits: 1 }) +
          " ming"
        : n.toLocaleString("uz-UZ", { maximumFractionDigits: 0 });
}
