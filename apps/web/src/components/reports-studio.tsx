"use client";
import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  LockKeyhole,
  Printer,
  RefreshCw,
  Search,
  Share2,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  body,
  compactMoney,
  Catalog,
  Column,
  emptyFilters,
  Filters,
  Item,
  Metric,
  Panel,
  params,
  reportDescriptions,
  reportTabs,
  reportTitles,
  Row,
  StudioData,
  StudioSection,
  tabFilters,
  today,
  value,
} from "@/lib/reports-studio";
import { DataTable, Diagram, Empty } from "./reports-studio-panels";
import styles from "./reports-studio.module.css";

type Saved = {
  id: string;
  title: string;
  owned: boolean;
  masked: boolean;
  createdAt: string;
  section: StudioSection;
};
type Job = {
  id: string;
  status: string;
  format: string;
  expiresAt: string;
  message?: string;
};
type Shared = { id: string; name: string; path: string; expiresAt: string };
type ActionPreview = {
  title: string;
  fingerprint: string;
  recipients: { name: string; body: string }[];
  count: number;
};
type Dialog =
  | { kind: "export"; format: "xlsx" | "pdf" | "print" }
  | { kind: "save" }
  | { kind: "saved" }
  | { kind: "recalculate" }
  | { kind: "detail"; panel: Panel }
  | {
      kind: "action";
      request: Record<string, unknown>;
      preview: ActionPreview;
      uncertain?: boolean;
    };
const sourceTable: Record<StudioSection, string[]> = {
  students: ["pupils", "classes", "movements-list", "groups", "parents"],
  attendance: ["daily-pupils", "classes-list", "students", "problems"],
  grades: ["pupils", "ledger", "exam-pupils", "ranking", "risk", "grades"],
  lessons: ["completion-details", "lessons", "workload", "issues", "rooms"],
  finance: [
    "operations",
    "debtors",
    "accrual",
    "discount-lines",
    "expenses",
    "payroll",
    "balances",
  ],
};
const supplementary = new Set([
  "class-averages",
  "attendance-details",
  "discipline-details",
  "parents-all",
  "pending-expenses",
  "pupils",
  "daily-pupils",
  "classes-list",
  "exam-pupils",
  "excellent",
  "grades",
  "completion-details",
  "lessons",
  "synchronization",
  "operations",
  "debt-invoices",
  "accrual",
  "discount-lines",
  "payroll",
]);
const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi. Qayta urinib ko‘ring.";

export function ReportsStudio({ section,teacher=false }: { section: StudioSection;teacher?:boolean }) {
  const [draft, setDraft] = useState<Filters>({ ...emptyFilters }),
    [applied, setApplied] = useState<Filters>({ ...emptyFilters }),
    [boot, setBoot] = useState(false),
    [catalogResource, setCatalogResource] = useState<{
      key: string;
      data: Catalog;
    } | null>(null),
    [resource, setResource] = useState<{
      key: string;
      data: StudioData;
    } | null>(null),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(false),
    [actionBusy, setActionBusy] = useState(false),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [masked, setMasked] = useState(true),
    [background, setBackground] = useState(false),
    [saveTitle, setSaveTitle] = useState(""),
    [savedId, setSavedId] = useState(""),
    [saved, setSaved] = useState<Saved[]>([]),
    [selectedRecipients, setSelectedRecipients] = useState<string[]>([]),
    [hours, setHours] = useState("24"),
    [links, setLinks] = useState<Shared[]>([]),
    [jobs, setJobs] = useState<Job[]>([]),
    [reason, setReason] = useState("");
  const modal = useRef<HTMLDialogElement>(null),
    openedSaved = useRef(false);
  const catalogKey = JSON.stringify({
    section,
    year: draft.academicYearId,
    classId: draft.classId,
    grade: draft.grade,
  });
  const catalog =
    catalogResource?.key === catalogKey ? catalogResource.data : null;
  const dataKey = params(section, applied) + "&revision=" + revision,
    data = resource?.key === dataKey ? resource.data : null;
  const dirty = JSON.stringify(draft) !== JSON.stringify(applied),
    title = reportTitles[section];

  useEffect(() => {
    const url = new URL(window.location.href),
      next = { ...emptyFilters };
    for (const k of Object.keys(next) as (keyof Filters)[]) {
      const v = url.searchParams.get(k);
      if (v) next[k] = v;
    }
    setDraft(next);
    setApplied(next);
    setSaveTitle(title + " · " + today());
    setBoot(true);
  }, [section, title]);
  useEffect(() => {
    if (!boot) return;
    const c = new AbortController();
    const query = new URLSearchParams({
      section,
      ...(draft.academicYearId ? { academicYearId: draft.academicYearId } : {}),
      ...(draft.classId ? { classId: draft.classId } : {}),
      ...(draft.grade ? { grade: draft.grade } : {}),
    });
    api<Catalog>("/reports/studio/catalog?" + query, { signal: c.signal })
      .then((d) => {
        if (c.signal.aborted) return;
        setCatalogResource({ key: catalogKey, data: d });
        const allowed = d.tabs[section] ?? [],
          next = { ...draft };
        if (!next.tab || !allowed.includes(next.tab))
          next.tab = allowed[0] ?? "";
        if (!next.academicYearId && d.year) next.academicYearId = d.year.id;
        if (d.year && (!next.from || !next.to)) {
          const year = d.years.find((y) => y.id === next.academicYearId),
            now = today();
          let from = (year?.startDate ?? d.year.startDate).slice(0, 10),
            to = (year?.endDate ?? d.year.endDate).slice(0, 10);
          if (
            ["attendance", "finance"].includes(section) &&
            now >= from &&
            now <= to
          ) {
            const start = now.slice(0, 7) + "-01",
              end = new Date(
                Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)), 0),
              )
                .toISOString()
                .slice(0, 10);
            from = start > from ? start : from;
            to = end < to ? end : to;
          }
          next.from = next.from || from;
          next.to = next.to || to;
        }
        if (JSON.stringify(next) !== JSON.stringify(draft)) {
          setDraft(next);
          if (!applied.tab || !applied.academicYearId) setApplied(next);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [boot, catalogKey]);
  useEffect(() => {
    if (!boot || !applied.academicYearId || !applied.tab) return;
    const c = new AbortController();
    setLoading(true);
    setError("");
    api<StudioData>("/reports/studio/data?" + params(section, applied), {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setResource({ key: dataKey, data: d });
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setResource(null);
          setError(errorMessage(e));
        }
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [boot, dataKey]);
  useEffect(() => {
    if (!dialog) return;
    const element = modal.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, [dialog]);
  useEffect(() => {
    if (!boot || !catalog || openedSaved.current) return;
    const url = new URL(window.location.href),
      id = url.searchParams.get("saved");
    if (!id) return;
    openedSaved.current = true;
    const match = /^#share=([0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(url.hash);
    if (url.hash)
      window.history.replaceState(null, "", url.pathname + url.search);
    void openSaved(id, match ? { shareId: match[1], token: match[2] } : {});
  }, [boot, catalog]);
  useEffect(() => {
    if (!boot) return;
    const c = new AbortController();
    api<{ items: Job[] }>("/reports/studio/exports", { signal: c.signal })
      .then((result) => {
        if (!c.signal.aborted) setJobs(result.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorMessage(e));
      });
    return () => c.abort();
  }, [boot]);
  useEffect(() => {
    const pending = jobs.filter((job) =>
      ["PENDING", "RUNNING"].includes(job.status),
    );
    if (!pending.length) return;
    let active = true;
    const interval = setInterval(() => {
      for (const job of pending)
        api<Job>("/reports/studio/exports/" + job.id, {
          headers: { "x-background-refresh": "1" },
        })
          .then((next) => {
            if (active)
              setJobs((old) => old.map((x) => (x.id === next.id ? next : x)));
          })
          .catch((e) => {
            if (active) {
              setJobs((old) =>
                old.map((x) =>
                  x.id === job.id
                    ? { ...x, status: "FAILED", message: errorMessage(e) }
                    : x,
                ),
              );
            }
          });
    }, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [jobs]);

  function commit(next: Filters) {
    setSavedId("");
    setLinks([]);
    setSelectedRecipients([]);
    setDraft(next);
    setApplied({ ...next });
    setRevision((n) => n + 1);
    setNotice("");
    const url = new URL(window.location.href);
    url.search = params(section, next);
    url.searchParams.delete("section");
    window.history.replaceState(null, "", url.pathname + url.search);
  }
  function change(key: keyof Filters, v: string) {
    setDraft((f) => {
      if (key === "academicYearId")
        return { ...emptyFilters, academicYearId: v, tab: f.tab };
      if (key === "termId") {
        const t = catalog?.terms.find((t) => t.id === v),
          year = catalog?.years.find((y) => y.id === f.academicYearId);
        return {
          ...f,
          termId: v,
          from: (t?.startDate ?? year?.startDate ?? "").slice(0, 10),
          to: (t?.endDate ?? year?.endDate ?? "").slice(0, 10),
        };
      }
      if (key === "classId")
        return {
          ...f,
          classId: v,
          subjectId: "",
          groupId: "",
          studentId: "",
          examId: "",
        };
      if (key === "subjectId")
        return { ...f, subjectId: v, groupId: "", examId: "" };
      if (key === "grade")
        return { ...f, grade: v, classId: "", studentId: "" };
      return { ...f, [key]: v };
    });
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    commit({ ...draft });
  }
  function switchTab(tab: string) {
    const next = tabFilters(section, tab, applied);
    commit(next);
    setSavedId("");
    setDialog(null);
  }
  async function openSaved(
    id: string,
    share: { shareId?: string; token?: string } = {},
  ) {
    setActionBusy(true);
    setError("");
    try {
      const result = await api<{
        title: string;
        query: Partial<Filters> & { section: StudioSection };
        report: StudioData;
        shared: boolean;
      }>("/reports/studio/saved/" + id + "/open", {
        method: "POST",
        body: JSON.stringify(share),
      });
      if (result.query.section !== section) {
        const target = new URL(
          "/dashboard/reports/" + result.query.section,
          window.location.origin,
        );
        target.searchParams.set("saved", id);
        if (share.shareId && share.token)
          target.hash = "share=" + share.shareId + "." + share.token;
        window.location.assign(target.pathname + target.search + target.hash);
        return;
      }
      const next = {
        ...emptyFilters,
        ...Object.fromEntries(
          Object.entries(result.query)
            .filter(([k]) => k in emptyFilters)
            .map(([k, v]) => [k, String(v)]),
        ),
      };
      commit(next);
      setSaveTitle(result.title);
      setSavedId(id);
      setDialog(null);
      setNotice(
        result.shared
          ? "Ulashilgan tanlov o‘z vakolatingizdagi ma’lumotlar bilan ochildi."
          : "Saqlangan tanlov ochildi.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function showSaved() {
    setActionBusy(true);
    setError("");
    try {
      const result = await api<{ items: Saved[] }>("/reports/studio/saved");
      setSaved(result.items);
      setDialog({ kind: "saved" });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (dirty || !data) return;
    setActionBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; title: string }>(
        "/reports/studio/saved",
        {
          method: "POST",
          body: JSON.stringify({
            ...body(section, applied),
            title: saveTitle,
            masked,
          }),
        },
      );
      setSavedId(result.id);
      setLinks([]);
      setNotice(
        "Hisobot tanlovi saqlandi. Ulashishda qabul qiluvchining vakolati qayta tekshiriladi.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function share(e: FormEvent) {
    e.preventDefault();
    if (!savedId) return;
    setActionBusy(true);
    setError("");
    try {
      const result = await api<{ links: Shared[] }>(
        "/reports/studio/saved/" + savedId + "/share",
        {
          method: "POST",
          body: JSON.stringify({
            recipientIds: selectedRecipients,
            hours: Number(hours),
          }),
        },
      );
      setLinks(result.links);
      setNotice(
        "Vaqtli havolalar yaratildi. Har bir havola faqat tanlangan foydalanuvchining hisobida ochiladi.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function revoke(id: string) {
    setActionBusy(true);
    try {
      await api("/reports/studio/shares/" + id + "/revoke", {
        method: "POST",
        body: "{}",
      });
      setLinks((old) => old.filter((x) => x.id !== id));
      setNotice("Ulashish bekor qilindi.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function copy(path: string) {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      setNotice("Havola nusxalandi.");
    } catch {
      setNotice("Havolani matn maydonidan belgilab nusxalang.");
    }
  }
  async function recalculate(e: FormEvent) {
    e.preventDefault();
    setActionBusy(true);
    setError("");
    try {
      await api("/reports/studio/recalculate", {
        method: "POST",
        body: JSON.stringify({ ...body(section, applied), reason }),
      });
      setDialog(null);
      setRevision((n) => n + 1);
      setNotice("Hisobotning yangi nusxasi yaratildi.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function previewAction(action: string, row: Row) {
    if (dirty || !data) return;
    setActionBusy(true);
    setError("");
    try {
      const request = {
        ...body(section, applied),
        action,
        key: crypto.randomUUID(),
        ...(action === "ATTENDANCE_MISSING"
          ? { classId: row.id }
          : { studentId: row.id }),
      };
      const preview = await api<ActionPreview>(
        "/reports/studio/action-preview",
        { method: "POST", body: JSON.stringify(request) },
      );
      setDialog({ kind: "action", request, preview });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function sendAction(e: FormEvent) {
    e.preventDefault();
    if (dialog?.kind !== "action") return;
    setActionBusy(true);
    setError("");
    const current = dialog;
    try {
      const result = await api<{ count: number; replayed: boolean }>(
        "/reports/studio/action-send",
        {
          method: "POST",
          body: JSON.stringify({
            ...current.request,
            fingerprint: current.preview.fingerprint,
            confirmed: true,
          }),
        },
      );
      setNotice(
        result.count
          ? `${result.count} ta xabar ${result.replayed ? "avval yuborilgan; natija tasdiqlandi" : "tayyorlandi"}.`
          : "Yangi xabar yaratilmagan: oldin yuborilgan yoki ruxsatli qabul qiluvchi yo‘q.",
      );
      setDialog(null);
      setRevision((n) => n + 1);
    } catch (e) {
      setError(errorMessage(e));
      if (e instanceof TypeError) setDialog({ ...current, uncertain: true });
    } finally {
      setActionBusy(false);
    }
  }
  async function download(format: "xlsx" | "pdf" | "print", jobId?: string) {
    if (!jobId && (!data || dirty)) return;
    setActionBusy(true);
    setError("");
    const printWindow =
      format === "print" && !background
        ? window.open("about:blank", "_blank")
        : null;
    try {
      let response: Response;
      if (jobId)
        response = await fetch(
          "/api/reports/studio/exports/" + jobId + "/file",
          { credentials: "same-origin", cache: "no-store" },
        );
      else {
        const csrf = await api<{ token: string }>("/auth/csrf");
        response = await fetch("/api/reports/studio/export", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "content-type": "application/json",
            "x-csrf-token": csrf.token,
          },
          body: JSON.stringify({
            ...body(section, applied),
            format,
            masked,
            background,
          }),
        });
      }
      if (!response.ok) {
        if (response.status === 401) window.location.assign("/login");
        const d = await response.json().catch(() => ({}));
        throw Error(
          typeof d.message === "string" ? d.message : "Eksport bajarilmadi.",
        );
      }
      if (response.status === 202) {
        const job = await response.json();
        setJobs((old) => [
          { ...job, format },
          ...old.filter((x) => x.id !== job.id),
        ]);
        setNotice(
          "Fon eksporti navbatga qo‘yildi. Tayyor bo‘lganda shu sahifadan yuklab olasiz.",
        );
        setDialog(null);
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      if (format === "print") {
        const target = printWindow ?? window.open(url, "_blank");
        if (target) {
          target.location.href = url;
          target.addEventListener(
            "load",
            () => {
              try {
                target.print();
              } catch {}
            },
            { once: true },
          );
          setNotice("Chop etish uchun PDF ochildi.");
        } else {
          const a = document.createElement("a");
          a.href = url;
          a.download = "maktab-hisobot.pdf";
          a.click();
          setNotice(
            "Brauzer yangi oynani chekladi. PDF yuklandi; undan chop etishingiz mumkin.",
          );
        }
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = "maktab-hisobot." + format;
        a.click();
        setNotice("Hisobot yuklandi. Eksport o‘zgarishlar jurnaliga yozildi.");
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setDialog(null);
    } catch (e) {
      printWindow?.close();
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  function rowDetail(panel: Panel, row: Row) {
    setDialog({
      kind: "detail",
      panel: {
        id: "row",
        title: String(
          row.name ?? row.teacher ?? row.classCode ?? row.room ?? panel.title,
        ),
        kind: "table",
        columns: [
          { key: "name", label: "Maydon" },
          { key: "value", label: "Qiymat" },
        ],
        rows: (panel.columns ?? []).map((c) => ({
          name: c.label,
          value: value(row[c.key], c.kind),
        })),
      },
    });
  }
  async function drill(metric: Metric | string, item?: Item) {
    if (!data) return;
    const id = typeof metric === "string" ? metric : metric.id;
    setActionBusy(true);
    setError("");
    try {
      const map: Partial<Record<StudioSection, Record<string, string>>> = {
        students: {
          classes: "classes",
          capacity: "classes",
          unassigned: "groups",
          internal: "groups",
          levels: "groups",
          over: "groups",
          "missing-phone": "parents",
          "duplicate-phone": "parents",
          "no-login": "parents",
          parents: "parents",
          entered: "movements",
          left: "movements",
          transfers: "movements",
          growth: "movements",
        },
        attendance: {
          unmarked: "today",
          problems: "problems",
          streak: "problems",
          "not-sent": "problems",
          proposals: "problems",
          perfect: "students",
          above90: "students",
          below90: "students",
        },
        grades: {
          exams: "exams",
          participation: "exams",
          risk: "risk",
          low: "risk",
          attendance: "risk",
          both: "risk",
          leader: "ranking",
          parallels: "ranking",
        },
        lessons: {
          planned: "held",
          recorded: "held",
          unrecorded: "held",
          substituted: "held",
          over: "workload",
          under: "workload",
          teachers: "workload",
          windows: "quality",
          collisions: "quality",
          synchronized: "quality",
          rooms: "rooms",
          busiest: "rooms",
          least: "rooms",
        },
        finance: {
          income: "income",
          debt: "debt",
          debtors: "debt",
          older60: "debt",
          issued: "accrual",
          paid: "accrual",
          remaining: "accrual",
          collection: "accrual",
          discount: "discounts",
          students: "discounts",
          fund: "payroll",
          employees: "payroll",
          "teacher-share": "payroll",
          expense: "expenses",
          pending: "expenses",
          largest: "expenses",
          balance: "balance",
          result: "balance",
        },
      };
      const tab =
          section === "lessons" && applied.tab === "quality" && id === "over"
            ? "quality"
            : section === "grades" &&
                applied.tab === "card" &&
                ["attendance", "low"].includes(id)
              ? "card"
              : (map[section]?.[id] ?? applied.tab),
        next = tabFilters(section, tab, applied);
      if (
        item &&
        ["monthly", "months", "dynamics", "income-expense", "result"].includes(
          id,
        )
      ) {
        const cursor = new Date(applied.from + "T00:00:00Z");
        cursor.setUTCDate(1);
        while (cursor.toISOString().slice(0, 10) <= applied.to) {
          if (
            cursor.toLocaleDateString("uz-UZ", {
              month: "short",
              year: "numeric",
              timeZone: "UTC",
            }) === item.name
          ) {
            const start = cursor.toISOString().slice(0, 10),
              end = new Date(
                Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0),
              )
                .toISOString()
                .slice(0, 10);
            next.from = start > applied.from ? start : applied.from;
            next.to = end < applied.to ? end : applied.to;
            break;
          }
          cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        }
      }
      const result =
        tab === applied.tab &&
        next.from === applied.from &&
        next.to === applied.to
          ? data
          : await api<StudioData>(
              "/reports/studio/data?" + params(section, next),
            );
      if (section === "finance" && ["result", "income-expense"].includes(id)) {
        const reports = await Promise.all(
          ["income", "expenses"].map((tab) =>
            api<StudioData>(
              "/reports/studio/data?" +
                params(section, { ...tabFilters(section, tab, next), tab }),
            ),
          ),
        );
        const rows = reports.flatMap((report, i) =>
          (
            report.panels.find((p) => p.id === (i ? "expenses" : "operations"))
              ?.rows ?? []
          ).map((row) => ({
            ...row,
            name: i ? row.category : row.name,
            kind: i ? "Chiqim" : "Sof tushum",
            amount: i ? "-" + String(row.amount) : row.amount,
          })),
        );
        setDialog({
          kind: "detail",
          panel: {
            id: "cashflow",
            title:
              typeof metric === "string" ? "Pul oqimi tafsiloti" : metric.label,
            kind: "table",
            columns: [
              { key: "date", label: "Sana", kind: "date" },
              { key: "kind", label: "Turi" },
              { key: "name", label: "O‘quvchi / toifa" },
              { key: "wallet", label: "Kassa" },
              { key: "amount", label: "Summa", kind: "money" },
            ],
            rows,
          },
        });
        return;
      }
      const targets: Record<string, string> = {
        income: "operations",
        ages: "debt-invoices",
        pupils: "pupils",
        classes: "classes",
        capacity: "classes",
        unassigned: "unassigned",
        internal: "groups",
        levels: "groups",
        over: section === "students" ? "groups" : "workload",
        parents: "parents",
        "missing-phone": "parents",
        "duplicate-phone": "parents",
        "no-login": "parents",
        entered: "movements-list",
        left: "movements-list",
        transfers: "movements-list",
        growth: "movements-list",
        unmarked: "unmarked",
        problems: "problems",
        streak: "problems",
        "not-sent": "problems",
        proposals: "problems",
        perfect: "students",
        above90: "students",
        below90: "students",
        fund: "payroll",
        employees: "payroll",
        debt: "debtors",
        debtors: "debtors",
        older60: "debtors",
        discount: "discount-lines",
        issued: "accrual",
        paid: "accrual",
        remaining: "accrual",
        collection: "accrual",
        expense: "expenses",
        largest: "expenses",
        balance: "balances",
        leader: "ranking",
        parallels: "ranking",
        risk: "risk",
        low: "risk",
        both: "risk",
        missing: "completion-details",
        late: "completion-details",
        teachers: "workload",
        under: "workload",
        windows: "issues",
        collisions: "issues",
        synchronized: "synchronization",
        busiest: "rooms",
        least: "rooms",
      };
      const defaults =
        sourceTable[section][
          reportTabs[section].findIndex((t) => t[0] === tab)
        ];
      const target =
        section === "students" &&
        [
          "parents",
          "missing-phone",
          "duplicate-phone",
          "no-login",
          "cabinet",
        ].includes(id)
          ? "parents-all"
          : (section === "lessons" && ["collisions", "windows"].includes(id)) ||
              (section === "lessons" &&
                applied.tab === "quality" &&
                id === "over")
            ? "issues"
            : section === "grades" &&
                ["subjects", "best", "worst"].includes(id) &&
                applied.tab === "matrix"
              ? "pupils"
              : section === "finance" && id === "pending"
                ? "pending-expenses"
                : section === "lessons" && id === "substituted"
                  ? "substitutions"
                  : section === "grades" && applied.tab === "card"
                    ? id === "attendance"
                      ? "attendance-details"
                      : id === "discipline"
                        ? "discipline-details"
                        : id === "class-average"
                          ? "class-averages"
                          : "grades"
                    : section === "grades" && applied.tab === "exams"
                      ? "exam-pupils"
                      : (targets[id] ?? defaults);
      const panel =
        result.panels.find((p) => p.id === target && p.rows) ??
        result.panels.find((p) => p.kind === "table" && p.rows) ??
        result.panels.find((p) => p.rows);
      if (!panel) {
        setDialog({
          kind: "detail",
          panel: {
            id: "detail",
            title: typeof metric === "string" ? id : metric.label,
            kind: "table",
            columns: [
              { key: "name", label: "Ko‘rsatkich" },
              { key: "value", label: "Qiymat" },
            ],
            rows: result.metrics.map((m) => ({
              name: m.label,
              value: value(m.value, m.kind),
            })),
          },
        });
        return;
      }
      let rows = [...(panel.rows ?? [])];
      if (section === "students") {
        if (id === "internal")
          rows = rows.filter((r) => r.mode === "Sinf guruhi");
        if (id === "levels")
          rows = rows.filter((r) => r.mode === "Daraja guruhi");
        if (id === "over")
          rows = rows.filter((r) => Number(r.occupied) > Number(r.capacity));
        if (["entered", "left", "transfers"].includes(id))
          rows = rows.filter(
            (r) =>
              r.kind ===
              (
                {
                  entered: "Keldi",
                  left: "Ketdi",
                  transfers: "Ko‘chirildi",
                } as Record<string, string>
              )[id],
          );
        if (id === "missing-phone")
          rows = rows.filter((r) => r.missingPhone === true);
        if (id === "duplicate-phone")
          rows = rows.filter((r) => r.duplicatePhone === true);
        if (id === "no-login") rows = rows.filter((r) => r.noLogin === true);
        if (id === "cabinet" && item)
          rows = rows.filter((r) => r.noLogin === (item.name === "Kirmagan"));
      }
      if (section === "attendance") {
        if (id === "perfect") rows = rows.filter((r) => r.rate === 100);
        if (id === "above90")
          rows = rows.filter(
            (r) =>
              r.rate !== null && Number(r.rate) >= 90 && Number(r.rate) < 100,
          );
        if (id === "below90")
          rows = rows.filter((r) => r.rate !== null && Number(r.rate) < 90);
        if (id === "streak") rows = rows.filter((r) => Number(r.streak) >= 3);
        if (id === "not-sent")
          rows = rows.filter((r) => r.message === "Yuborilmagan");
        if (["absent", "late", "excused", "unknown"].includes(id))
          rows = rows.filter(
            (r) =>
              r.status ===
                (
                  {
                    absent: "Sababsiz",
                    late: "Kechikdi",
                    excused: "Sababli",
                    unknown: "Belgilanmagan",
                  } as Record<string, string>
                )[id] ||
              (id === "absent" &&
                applied.tab === "today" &&
                r.status === "Sababli") ||
              Number(r[id]) > 0,
          );
        if (["best", "worst"].includes(id) && typeof metric !== "string")
          rows = rows.filter((r) =>
            String(metric.value ?? "").startsWith(String(r.classCode) + " · "),
          );
      }
      if (section === "finance") {
        if (id === "older60") rows = rows.filter((r) => Number(r.days) > 60);
        if (id === "largest" && typeof metric !== "string")
          rows = rows.filter((r) => r.category === metric.value);
        if (id.startsWith("method-") && typeof metric !== "string")
          rows = rows.filter((r) => r.methodLabel === metric.label);
        if (id === "teacher-share")
          rows = rows.filter((r) => r.typeCode === "TEACHER");
      }
      if (section === "lessons") {
        if (id === "over")
          rows = rows.filter((r) =>
            applied.tab === "quality"
              ? r.kind === "Ortiqcha"
              : Number(r.hours) > Number(r.standard),
          );
        if (id === "collisions")
          rows = rows.filter((r) => r.kind === "To‘qnashuv");
        if (id === "windows") rows = rows.filter((r) => r.kind === "Oyna");
        if (["planned", "recorded", "unrecorded"].includes(id))
          rows = rows.filter(
            (r) =>
              r.started === true &&
              (id === "planned" ||
                (!r.cancelled &&
                  (id === "recorded" ? r.recorded === true : !r.recorded))),
          );
        if (id === "lowest" && typeof metric !== "string")
          rows = rows.filter((r) => r.teacher === metric.value);
        if (["busiest", "least"].includes(id) && typeof metric !== "string")
          rows = rows.filter((r) =>
            String(metric.value ?? "").startsWith(String(r.room) + " · "),
          );
        if (id === "under")
          rows = rows.filter((r) => Number(r.hours) < Number(r.standard));
        if (id === "missing")
          rows = rows.filter((r) => r.due === true && !r.completedAt);
        if (id === "late")
          rows = rows.filter(
            (r) => r.due === true && r.completedAt && !r.timely,
          );
      }
      if (section === "grades") {
        if (id === "leader") rows = rows.slice(0, 1);
        if (id === "low")
          rows = rows.filter(
            (r) => r.average !== null && Number(r.average) < 55,
          );
        if (id === "attendance" && applied.tab === "risk")
          rows = rows.filter(
            (r) => r.attendance !== null && Number(r.attendance) < 90,
          );
        if (id === "both")
          rows = rows.filter(
            (r) =>
              r.average !== null &&
              Number(r.average) < 55 &&
              r.attendance !== null &&
              Number(r.attendance) < 90,
          );
        if (id === "excellent" && applied.tab === "exams")
          rows = rows.filter(
            (r) => r.percent !== null && Number(r.percent) >= 85,
          );
        if (["best", "worst"].includes(id) && typeof metric !== "string")
          rows = rows.filter((r) =>
            String(metric.value ?? "").startsWith(String(r.subject) + " · "),
          );
      }
      if (item && section === "students" && id === "grades")
        rows = rows.filter(
          (row) =>
            String(row.classCode ?? "").match(/^\d+/)?.[0] ===
            item.name.match(/^\d+/)?.[0],
        );
      if (item && section === "attendance" && id === "distribution") {
        const range = item.name.replace("%", "").split(/[–-]/).map(Number);
        rows = rows.filter(
          (row) =>
            row.rate !== null &&
            (range.length === 1
              ? Number(row.rate) === range[0]
              : Number(row.rate) >= range[0] && Number(row.rate) <= range[1]),
        );
      }
      if (item && section === "grades" && id === "distribution") {
        const range = item.name.split(/[–-]/).map(Number);
        rows = rows.filter(
          (row) =>
            row.percent !== null &&
            Number(row.percent) >= range[0] &&
            Number(row.percent) <= range[1],
        );
      }
      if (item && section === "grades" && id === "parallels")
        rows = rows.filter(
          (row) =>
            String(row.classCode ?? "").match(/^\d+/)?.[0] ===
            item.name.match(/^\d+/)?.[0],
        );
      if (item && section === "grades" && id === "reasons")
        rows = rows.filter((row) =>
          String(row.reasons ?? "").includes(item.name),
        );
      if (item && section === "finance" && id === "ages")
        rows = rows.filter((row) =>
          item.name === "Muddati kelmagan"
            ? Number(row.days) <= 0
            : item.name === "1–30 kun"
              ? Number(row.days) >= 1 && Number(row.days) <= 30
              : item.name === "31–60 kun"
                ? Number(row.days) >= 31 && Number(row.days) <= 60
                : Number(row.days) > 60,
        );
      if (item) {
        const matched = rows.filter(
          (row) =>
            (item.id &&
              (row.id === item.id ||
                row.classId === item.id ||
                row.studentId === item.id ||
                row.teacherId === item.id ||
                row.subjectId === item.id)) ||
            Object.values(row).some((v) => String(v) === item.name),
        );
        if (matched.length) rows = matched;
      }
      setDialog({
        kind: "detail",
        panel: {
          ...panel,
          title: typeof metric === "string" ? panel.title : metric.label,
          rows,
          total: rows.length,
        },
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setActionBusy(false);
    }
  }
  async function matrixCell(panel: Panel, row: Row, column: Column) {
    if (column.key === "rate") {
      rowDetail(panel, row);
      return;
    }
    if (section === "grades" && column.link) {
      setActionBusy(true);
      try {
        const f = {
          ...applied,
          classId: String(row.id),
          subjectId: column.link,
        };
        const d = await api<StudioData>(
          "/reports/studio/data?" + params(section, f),
        );
        const p = d.panels.find((p) => p.id === "pupils");
        if (p)
          setDialog({
            kind: "detail",
            panel: {
              ...p,
              title: String(row.classCode) + " · " + column.label,
            },
          });
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setActionBusy(false);
      }
    } else rowDetail(panel, row);
  }
  function sourceActions(panel: Panel, row: Row): ReactNode {
    if (catalog?.mode === "PERSONAL") return null;
    if (section === "students" && panel.id === "parents")
      return (
        <a
          className={styles.smallButton}
          href={
            catalog?.mode === "HOMEROOM"
              ? "/dashboard/parents"
              : "/dashboard/parents?id=" + encodeURIComponent(String(row.id))
          }
        >
          {catalog?.mode === "HOMEROOM"
            ? "Kontaktlarni ko‘rish"
            : "Ota-onani ochish"}
          <ExternalLink size={10} />
        </a>
      );
    if (section === "students" && panel.id === "unassigned")
      return (
        <a
          className={styles.smallButton}
          href={
            "/dashboard/groups/" +
            (row.mode === "LEVEL_GROUP" ? "level" : "internal")
          }
        >
          Biriktirish
          <ExternalLink size={10} />
        </a>
      );
    if (section === "attendance" && panel.id === "problems")
      return (
        <>
          <button
            type="button"
            className={styles.smallButton}
            disabled={
              !catalog?.actions?.attendanceParent || actionBusy || dirty
            }
            onClick={() => void previewAction("ATTENDANCE_PARENT", row)}
          >
            Xabar yuborish
          </button>
          <a
            className={styles.smallButton}
            href={
              "/dashboard/points/penalties?tab=suggestions&studentId=" +
              encodeURIComponent(String(row.id)) +
              (applied.termId ? "&termId=" + applied.termId : "")
            }
          >
            Jarima taklifi
            <ExternalLink size={10} />
          </a>
        </>
      );
    if (section === "attendance" && panel.id === "unmarked")
      return (
        <button
          type="button"
          className={styles.smallButton}
          disabled={!catalog?.actions?.attendanceMissing || actionBusy || dirty}
          onClick={() => void previewAction("ATTENDANCE_MISSING", row)}
        >
          Eslatma
        </button>
      );
    if (section === "grades" && panel.id === "risk")
      return (
        <button
          type="button"
          className={styles.smallButton}
          disabled={!catalog?.actions?.riskHomeroom || actionBusy || dirty}
          onClick={() => void previewAction("RISK_HOMEROOM", row)}
        >
          Sinf rahbariga
        </button>
      );
    if (section === "finance" && panel.id === "debtors")
      return (
        <button
          type="button"
          className={styles.smallButton}
          disabled={!catalog?.actions?.financeDebt || actionBusy || dirty}
          onClick={() => void previewAction("FINANCE_DEBT", row)}
        >
          Eslatma
        </button>
      );
    return null;
  }

  const allowedTabs =
      catalog?.tabs[section] ?? data?.tabs.map((t) => t.id) ?? [],
    tabs = reportTabs[section].filter((t) => allowedTabs.includes(t[0])),
    year = catalog?.years.find((y) => y.id === draft.academicYearId),
    term = catalog?.terms.find((t) => t.id === draft.termId),
    min = (term?.startDate ?? year?.startDate ?? "").slice(0, 10),
    max = (term?.endDate ?? year?.endDate ?? "").slice(0, 10);
  const hasClass =
      section !== "lessons" &&
      !(
        section === "finance" &&
        ["expenses", "payroll", "balance"].includes(draft.tab)
      ),
    hasSubject = section === "grades" || section === "lessons",
    hasWallet =
      section === "finance" &&
      ["income", "accrual", "discounts", "expenses", "balance"].includes(
        draft.tab,
      );
  function select(
    label: string,
    key: keyof Filters,
    options: { id: string; label: string }[],
    all?: string,
  ) {
    return (
      <label className={styles.selectLabel}>
        <span className={styles.srOnly}>{label}</span>
        <select
          aria-label={label}
          value={
            draft[key] ||
            (key === "studentId" ? (catalog?.pupils[0]?.id ?? "") : "")
          }
          onChange={(e) => change(key, e.target.value)}
          disabled={!catalog || loading}
        >
          {all !== undefined && <option value="">{all}</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const exportDisabled = !data?.canExport || dirty || loading || actionBusy;
  const primary = data?.panels.filter((p) => !supplementary.has(p.id)) ?? [],
    extras = data?.panels.filter((p) => supplementary.has(p.id)) ?? [];
  function panelView(panel: Panel) {
    return (
      <section
        key={panel.id}
        className={styles.card}
        data-width={panel.width ?? "side"}
        aria-labelledby={"panel-" + panel.id}
      >
        <div className={styles.cardHeading}>
          <h2 id={"panel-" + panel.id}>{panel.title}</h2>
          {panel.subtitle && <small>{panel.subtitle}</small>}
          {panel.unit === "money" && <small>so‘m</small>}
        </div>
        {panel.kind === "table" || panel.kind === "matrix" ? (
          <DataTable
            panel={panel}
            onRow={(row) => rowDetail(panel, row)}
            onCell={(row, col) => void matrixCell(panel, row, col)}
            actions={
              [
                "parents",
                "unassigned",
                "problems",
                "unmarked",
                "risk",
                "debtors",
              ].includes(panel.id)
                ? (row) => sourceActions(panel, row)
                : undefined
            }
          />
        ) : panel.kind === "notice" ? (
          <div className={styles.notices}>
            {panel.rows?.map((row, i) => (
              <button
                type="button"
                key={i}
                data-tone={row.tone}
                onClick={() =>
                  void drill(
                    String(row.name).includes("biriktirilmagan")
                      ? "unassigned"
                      : section === "grades"
                        ? "discipline"
                        : "classes",
                  )
                }
              >
                <span>{value(row.name)}</span>
                <strong>{value(row.value)}</strong>
              </button>
            ))}
          </div>
        ) : panel.kind === "profile" ? (
          <div className={styles.profile}>
            <span>
              {panel.title
                .split(" ")
                .map((v) => v[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{panel.title}</strong>
              <small>{panel.subtitle}</small>
            </div>
          </div>
        ) : (
          <Diagram
            panel={panel}
            report={data!}
            onItem={(item) => void drill(panel.id, item)}
          />
        )}
      </section>
    );
  }
  return (
    <div className={styles.studio}>
      <header className={styles.heading}>
        <div>
          <p className={styles.breadcrumb}>Hisobotlar › {title}</p>
          <h1>{title}</h1>
          <p>{reportDescriptions[section]}</p>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            disabled={exportDisabled}
            onClick={() => setDialog({ kind: "export", format: "xlsx" })}
          >
            <ArrowDownToLine size={13} />
            Excel
          </button>
          <button
            type="button"
            disabled={exportDisabled}
            onClick={() => setDialog({ kind: "export", format: "pdf" })}
          >
            <FileText size={13} />
            PDF
          </button>
          <button
            type="button"
            disabled={exportDisabled}
            onClick={() => {
              setBackground(false);
              setDialog({ kind: "export", format: "print" });
            }}
          >
            <Printer size={13} />
            Chop etish
          </button>
          <button
            type="button"
            disabled={!data?.canSave || dirty || loading || actionBusy}
            onClick={() => {
              setLinks([]);
              setSelectedRecipients([]);
              setDialog({ kind: "save" });
            }}
          >
            <Bookmark size={13} />
            Saqlash va ulashish
          </button>
        </div>
      </header>
      <nav
        className={styles.tabs}
        role="tablist"
        aria-label={title + " tablari"}
      >
        {tabs.map(([id, label]) => (
          <button
            type="button"
            id={"report-tab-" + id}
            key={id}
            role="tab"
            aria-selected={applied.tab === id}
            aria-controls="report-tab-panel"
            onClick={() => switchTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <form className={styles.filters} onSubmit={submit}>
        {select(
          "O‘quv yili",
          "academicYearId",
          catalog?.years.map((y) => ({
            id: y.id,
            label: y.name + (y.status === "ACTIVE" ? " · Faol" : ""),
          })) ?? [],
        )}
        {["grades", "lessons"].includes(section) &&
          select(
            "Chorak",
            "termId",
            catalog?.terms.map((t) => ({ id: t.id, label: t.name })) ?? [],
            "Barcha choraklar",
          )}
        {section === "students" &&
          select(
            "Sinf bosqichi",
            "grade",
            Array.from({ length: 11 }, (_, i) => ({
              id: String(i + 1),
              label: i + 1 + "-sinf",
            })),
            "Sinf bosqichi: hammasi",
          )}
        {hasClass &&
          select(
            "Sinf",
            "classId",
            catalog?.classes.map((c) => ({ id: c.id, label: c.code })) ?? [],
            "Sinf: hammasi",
          )}
        {section === "lessons" &&
          select(
            "O‘qituvchi",
            "teacherId",
            catalog?.teachers.map((t) => ({ id: t.id, label: t.name })) ?? [],
            "O‘qituvchi: hammasi",
          )}
        {hasSubject &&
          select(
            "Fan",
            "subjectId",
            catalog?.subjects.map((s) => ({ id: s.id, label: s.name })) ?? [],
            "Fan: hammasi",
          )}
        {hasWallet &&
          select(
            "Kassa",
            "walletId",
            catalog?.wallets.map((w) => ({ id: w.id, label: w.name })) ?? [],
            "Kassa: hammasi",
          )}
        {section === "finance" &&
          draft.tab === "payroll" &&
          select(
            "Xodim turi",
            "staffType",
            [
              { id: "TEACHER", label: "O‘qituvchi" },
              { id: "OIBDO", label: "O‘IBDO‘" },
              { id: "MMIBDO", label: "MMIBDO‘" },
              { id: "ACCOUNTANT", label: "Buxgalter" },
              { id: "CASHIER", label: "Kassir" },
              { id: "OTHER", label: "Boshqa" },
            ],
            "Xodim turi: hammasi",
          )}
        {select("Taqqoslash", "compare", [
          { id: "previous", label: "O‘tgan davr bilan taqqoslash" },
          { id: "year", label: "O‘tgan yil bilan taqqoslash" },
        ])}
        <details className={styles.periodFilter}>
          <summary>
            {draft.from && draft.to
              ? value(draft.from, "date") + " — " + value(draft.to, "date")
              : "Davr"}
            <ChevronDown size={12} />
          </summary>
          <div>
            <label>
              Boshlanish
              <input
                type="date"
                min={min}
                max={draft.to || max}
                value={draft.from}
                onChange={(e) => change("from", e.target.value)}
              />
            </label>
            <label>
              Tugash
              <input
                type="date"
                min={draft.from || min}
                max={max}
                value={draft.to}
                onChange={(e) => change("to", e.target.value)}
              />
            </label>
          </div>
        </details>
        {["attendance", "students"].includes(section) && (
          <label className={styles.search}>
            <Search size={13} />
            <span className={styles.srOnly}>Jadvalda qidirish</span>
            <input
              aria-label="Jadvalda qidirish"
              placeholder="Jadvalda ism yoki kod bo‘yicha..."
              value={draft.search}
              onChange={(e) => change("search", e.target.value)}
              maxLength={100}
            />
          </label>
        )}
        {section === "finance" && ["debt", "expenses"].includes(draft.tab) && (
          <span className={styles.lock}>
            <LockKeyhole size={11} />
            Ruxsat bilan
          </span>
        )}
        <button
          type="submit"
          disabled={!catalog || !draft.tab || loading || actionBusy}
        >
          Ko‘rsatish
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label="Hisobotni yangilash"
          disabled={!data || dirty || loading || actionBusy}
          onClick={() => setRevision((n) => n + 1)}
        >
          <RefreshCw size={13} />
        </button>
      </form>
      {section === "grades" && draft.tab === "exams" && (
        <div className={styles.context}>
          {select(
            "Imtihon",
            "examId",
            catalog?.exams
              .filter(
                (e) =>
                  (!draft.subjectId || e.subjectId === draft.subjectId) &&
                  (!draft.termId || e.termId === draft.termId),
              )
              .map((e) => ({ id: e.id, label: e.name })) ?? [],
            "Barcha nashr qilingan imtihonlar",
          )}
        </div>
      )}
      {section === "grades" && draft.tab === "card" && (
        <div className={styles.context}>
          {select(
            "O‘quvchi",
            "studentId",
            catalog?.pupils.map((p) => ({
              id: p.id,
              label: p.name + " · " + p.classCode + " · " + p.studentNo,
            })) ?? [],
            "O‘quvchini tanlang",
          )}
          <button type="button" disabled={!dirty} onClick={() => commit(draft)}>
            Ochish
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className={styles.alert} data-tone="red">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="Xabarni yopish"
          >
            <X size={14} />
          </button>
        </div>
      )}
      {notice && (
        <div role="status" className={styles.alert} data-tone="green">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            aria-label="Xabarni yopish"
          >
            <X size={14} />
          </button>
        </div>
      )}
      {dirty && (
        <p className={styles.pending}>
          Filtrlar o‘zgardi. Yangi natija va eksport uchun “Ko‘rsatish”ni
          bosing.
        </p>
      )}
      {catalog && !catalog.year && (
        <section className={styles.card}>
          <h2>O‘quv yili yaratilmagan</h2>
          <Empty>
            Hisobotlar uchun maktabning o‘quv yili va manba ma’lumotlari kerak.
          </Empty>
        </section>
      )}
      {loading || (!data && !error && catalog?.year) ? (
        <div
          className={styles.skeleton}
          role="status"
          aria-label="Hisobot hisoblanmoqda"
        >
          <div className={styles.metrics}>
            {[0, 1, 2, 3].map((i) => (
              <i key={i} />
            ))}
          </div>
          <div />
        </div>
      ) : null}
      {data && !loading && (
        <div
          role="tabpanel"
          id="report-tab-panel"
          aria-labelledby={"report-tab-" + data.tab}
        >
          {data.period.frozen && (
            <div
              className={styles.freeze}
              data-tone={data.period.stale ? "amber" : "blue"}
            >
              <LockKeyhole size={13} />
              <span>
                Yopiq davr · {data.period.revision}-nusxa · olingan vaqt:{" "}
                {data.period.capturedAt &&
                  new Date(data.period.capturedAt).toLocaleString("uz-UZ", {
                    timeZone: "Asia/Tashkent",
                  })}
                {data.period.stale ? " · Qayta hisoblash kerak" : ""}
              </span>
              {data.period.stale && data.period.canRecalculate && (
                <button
                  type="button"
                  disabled={dirty || actionBusy}
                  onClick={() => setDialog({ kind: "recalculate" })}
                >
                  Qayta hisoblash
                </button>
              )}
            </div>
          )}
          {primary.some((p) => p.kind === "profile") && (
            <div className={styles.grid}>
              {primary.filter((p) => p.kind === "profile").map(panelView)}
            </div>
          )}
          <div
            className={styles.metrics}
            style={
              data.metrics.length === 3
                ? { gridTemplateColumns: "repeat(3,minmax(0,1fr))" }
                : undefined
            }
          >
            {data.metrics.map((m) => (
              <button
                type="button"
                key={m.id}
                className={styles.metric}
                disabled={actionBusy || dirty}
                onClick={() => void drill(m)}
                aria-label={
                  (teacher ? m.label.replace(/^Maktab/,"Guruhlarim") : m.label) + ": " + value(m.value, m.kind) + ". Batafsil ro‘yxat"
                }
              >
                <span>{teacher ? m.label.replace(/^Maktab/,"Guruhlarim") : m.label}</span>
                <strong
                  title={
                    m.kind === "money"
                      ? value(m.value, "money") + " so‘m"
                      : undefined
                  }
                  data-tone={m.tone}
                  className={
                    typeof m.value === "string" && m.kind !== "money"
                      ? styles.textMetric
                      : undefined
                  }
                >
                  {m.kind === "money"
                    ? compactMoney(m.value)
                    : value(m.value, m.kind)}
                  {m.kind === "money" && <small> so‘m</small>}
                </strong>
                {m.delta !== undefined && m.delta !== null ? (
                  <small
                    className={styles.delta}
                    data-tone={
                      m.delta >= 0 ===
                      (m.tone !== "red" &&
                        ![
                          "unassigned",
                          "not-sent",
                          "missing-phone",
                          "duplicate-phone",
                          "no-login",
                          "pending",
                          "under",
                        ].includes(m.id))
                        ? "green"
                        : "red"
                    }
                  >
                    {m.delta >= 0 ? "▲" : "▼"}{" "}
                    {value(Math.abs(m.delta), "percent")} o‘tgan davrga
                  </small>
                ) : m.note ? (
                  <small className={styles.badge} data-tone={m.tone ?? "blue"}>
                    {m.note}
                  </small>
                ) : null}
              </button>
            ))}
          </div>
          <div
            className={styles.grid}
            data-layout={data.tab === "card" ? "student-card" : undefined}
          >
            {primary.filter((p) => p.kind !== "profile").map(panelView)}
          </div>
          {extras.length > 0 && (
            <details className={styles.detailPanels}>
              <summary>
                Batafsil ro‘yxatlar
                <ChevronDown size={13} />
              </summary>
              <div className={styles.grid}>{extras.map(panelView)}</div>
            </details>
          )}
          <footer className={styles.footer}>
            <div>
              <span>{data.filterLabels.join(" · ")}</span>
              <span>
                {data.tab === "today"
                  ? value(data.asOf, "date")
                  : value(data.from, "date") +
                    " — " +
                    value(data.to, "date")}{" "}
                · Toshkent vaqti
              </span>
              <span>
                Tayyorlandi:{" "}
                {new Date(data.generatedAt).toLocaleString("uz-UZ", {
                  timeZone: "Asia/Tashkent",
                })}
              </span>
              {data.comparison && (
                <span>
                  Taqqoslash: {value(data.comparison.from, "date")} —{" "}
                  {value(data.comparison.to, "date")}
                </span>
              )}
            </div>
            <div className={styles.actions}>
              <button
                type="button"
                disabled={exportDisabled}
                onClick={() => setDialog({ kind: "export", format: "xlsx" })}
              >
                <ArrowDownToLine size={12} />
                Eksport
              </button>
              <button
                type="button"
                onClick={() => void showSaved()}
                disabled={actionBusy}
              >
                <Bookmark size={12} />
                Saqlanganlar
              </button>
            </div>
          </footer>
          <details className={styles.notes}>
            <summary>Hisoblash qoidalari</summary>
            {data.notes.map((n, i) => (
              <p key={i}>{n}</p>
            ))}
          </details>
        </div>
      )}
      {jobs.length > 0 && (
        <section className={styles.jobs} aria-label="Fon eksportlari">
          <h2>Fon eksportlari</h2>
          {jobs.map((job) => (
            <div key={job.id}>
              <span>
                {job.format === "xlsx"
                  ? "Excel"
                  : job.format === "print"
                    ? "Chop etish"
                    : "PDF"}{" "}
                ·{" "}
                {(
                  {
                    PENDING: "Navbatda",
                    RUNNING: "Tayyorlanmoqda",
                    READY: "Tayyor",
                    FAILED: "Bajarilmadi",
                  } as Record<string, string>
                )[job.status] ?? job.status}
              </span>
              {job.message && <small>{job.message}</small>}
              {job.status === "READY" && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    void download(
                      job.format as "xlsx" | "pdf" | "print",
                      job.id,
                    )
                  }
                >
                  <ArrowDownToLine size={12} />
                  Yuklab olish
                </button>
              )}
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Eksport xabarini yopish"
                onClick={() => setJobs((j) => j.filter((x) => x.id !== job.id))}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </section>
      )}
      {dialog && (
        <dialog
          ref={modal}
          className={styles.dialog}
          onCancel={(e) => {
            if (dialog.kind === "action" && dialog.uncertain)
              e.preventDefault();
            else setDialog(null);
          }}
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              !actionBusy &&
              !(dialog.kind === "action" && dialog.uncertain)
            )
              setDialog(null);
          }}
        >
          <div className={styles.dialogHeading}>
            <h2>
              {dialog.kind === "export"
                ? "Hisobotni eksport qilish"
                : dialog.kind === "save"
                  ? "Saqlash va ulashish"
                  : dialog.kind === "saved"
                    ? "Saqlangan hisobotlar"
                    : dialog.kind === "recalculate"
                      ? "Hisobotni qayta hisoblash"
                      : dialog.kind === "action"
                        ? dialog.preview.title
                        : dialog.panel.title}
            </h2>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Oynani yopish"
              disabled={
                actionBusy || (dialog.kind === "action" && dialog.uncertain)
              }
              onClick={() => setDialog(null)}
            >
              <X size={17} />
            </button>
          </div>
          {error && (
            <p role="alert" className={styles.dialogError}>
              {error}
            </p>
          )}
          {dialog.kind === "export" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void download(dialog.format);
              }}
            >
              <p className={styles.muted}>
                {title} · {data?.tabs.find((t) => t.id === applied.tab)?.label}{" "}
                · {data?.from} — {data?.to}
              </p>
              <label>
                Format
                <select
                  aria-label="Eksport formati"
                  value={dialog.format}
                  onChange={(e) => {
                    const format = e.target.value as "xlsx" | "pdf" | "print";
                    setDialog({ kind: "export", format });
                    if (format === "print") setBackground(false);
                  }}
                >
                  <option value="xlsx">Excel (.xlsx)</option>
                  <option value="pdf">PDF</option>
                  <option value="print">Chop etish (PDF)</option>
                </select>
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={masked}
                  onChange={(e) => setMasked(e.target.checked)}
                />
                Telefon va ota-ona ma’lumotlarini niqoblash
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={background}
                  disabled={dialog.format === "print"}
                  onChange={(e) => setBackground(e.target.checked)}
                />
                Fon rejimida tayyorlash
              </label>
              <p className={styles.muted}>
                Eksport barcha filtrlangan qatorlarni oladi. Excel: 5 000
                qatorgacha, PDF: 1 000 qatorgacha. Fayl olish vakolat va audit
                bilan tekshiriladi.
              </p>
              {data?.period.stale && (
                <p className={styles.pending}>
                  Manba o‘zgargan: eksportda muzlatilgan nusxa va “qayta
                  hisoblash kerak” belgisi saqlanadi.
                </p>
              )}
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  onClick={() => setDialog(null)}
                  disabled={actionBusy}
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={exportDisabled}
                >
                  {actionBusy
                    ? "Tayyorlanmoqda…"
                    : background
                      ? "Navbatga qo‘yish"
                      : dialog.format === "print"
                        ? "Chop etish"
                        : "Yuklab olish"}
                </button>
              </div>
            </form>
          )}
          {dialog.kind === "save" && (
            <>
              <form onSubmit={save}>
                <label>
                  Hisobot nomi
                  <input
                    value={saveTitle}
                    onChange={(e) => setSaveTitle(e.target.value)}
                    maxLength={80}
                    required
                  />
                </label>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={masked}
                    onChange={(e) => setMasked(e.target.checked)}
                  />
                  Eksportda niqoblash
                </label>
                <p className={styles.muted}>
                  Sahifa, tab va qo‘llangan filtrlar saqlanadi. Ochishda
                  foydalanuvchining joriy vakolati qayta tekshiriladi.
                </p>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={actionBusy || dirty || !saveTitle.trim()}
                >
                  {savedId ? <Check size={13} /> : <Bookmark size={13} />}
                  Saqlash
                </button>
              </form>
              {savedId && (
                <form className={styles.shareForm} onSubmit={share}>
                  <h3>Ulashish</h3>
                  <div className={styles.recipients}>
                    {catalog?.recipients.map((person) => (
                      <label className={styles.check} key={person.id}>
                        <input
                          type="checkbox"
                          checked={selectedRecipients.includes(person.id)}
                          onChange={(e) =>
                            setSelectedRecipients((ids) =>
                              e.target.checked
                                ? [...ids, person.id]
                                : ids.filter((id) => id !== person.id),
                            )
                          }
                        />
                        {person.name}
                      </label>
                    ))}
                    {!catalog?.recipients.length && (
                      <Empty>Ulashish uchun ruxsatli xodim topilmadi.</Empty>
                    )}
                  </div>
                  <label>
                    Havola muddati
                    <select
                      value={hours}
                      onChange={(e) => setHours(e.target.value)}
                    >
                      <option value="1">1 soat</option>
                      <option value="24">24 soat</option>
                      <option value="168">7 kun</option>
                    </select>
                  </label>
                  <button
                    type="submit"
                    disabled={actionBusy || !selectedRecipients.length}
                  >
                    <Share2 size={13} />
                    Vaqtli havola yaratish
                  </button>
                  {links.map((link) => (
                    <div className={styles.shareLink} key={link.id}>
                      <strong>{link.name}</strong>
                      <input
                        readOnly
                        aria-label={link.name + " uchun havola"}
                        value={
                          typeof window === "undefined"
                            ? link.path
                            : window.location.origin + link.path
                        }
                        onFocus={(e) => e.target.select()}
                      />
                      <small>
                        {new Date(link.expiresAt).toLocaleString("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                        })}{" "}
                        gacha
                      </small>
                      <div>
                        <button
                          type="button"
                          onClick={() => void copy(link.path)}
                        >
                          <Copy size={12} />
                          Nusxalash
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void revoke(link.id)}
                        >
                          Bekor qilish
                        </button>
                      </div>
                    </div>
                  ))}
                </form>
              )}
            </>
          )}
          {dialog.kind === "saved" && (
            <div className={styles.savedList}>
              {saved.length ? (
                saved.map((row) => (
                  <div key={row.id}>
                    <div>
                      <strong>{row.title}</strong>
                      <small>
                        {new Date(row.createdAt).toLocaleString("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                        })}{" "}
                        · {row.owned ? "Mening tanlovim" : "Ulashilgan tanlov"}
                      </small>
                    </div>
                    {row.owned ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void openSaved(row.id)}
                      >
                        Ochish
                      </button>
                    ) : (
                      <small>Shaxsiy ulashish havolasi orqali ochiladi</small>
                    )}
                  </div>
                ))
              ) : (
                <Empty>Saqlangan hisobot yo‘q.</Empty>
              )}
            </div>
          )}
          {dialog.kind === "recalculate" && (
            <form onSubmit={recalculate}>
              <p className={styles.muted}>
                Joriy manbalar asosida yangi nusxa yaratiladi. Avvalgi nusxa
                saqlanadi.
              </p>
              <label>
                Qayta hisoblash sababi
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  minLength={5}
                  maxLength={300}
                  required
                />
              </label>
              <div className={styles.dialogActions}>
                <button type="button" onClick={() => setDialog(null)}>
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={actionBusy || reason.trim().length < 5}
                >
                  Yangi nusxa yaratish
                </button>
              </div>
            </form>
          )}
          {dialog.kind === "action" && (
            <form onSubmit={sendAction}>
              <p className={styles.muted}>
                Qabul qiluvchilar va matn joriy ma’lumotlar asosida tekshirildi.
                Tasdiqlamaguningizcha xabar yuborilmaydi.
              </p>
              <div className={styles.savedList}>
                {dialog.preview.recipients.map((recipient, i) => (
                  <div key={i}>
                    <div>
                      <strong>{recipient.name}</strong>
                      <p>{recipient.body}</p>
                    </div>
                  </div>
                ))}
                {!dialog.preview.count && (
                  <Empty>
                    Ruxsatli qabul qiluvchi yoki yuboriladigan yangi xabar yo‘q.
                  </Empty>
                )}
              </div>
              <div className={styles.dialogActions}>
                <button
                  type="button"
                  disabled={actionBusy || dialog.uncertain}
                  onClick={() => setDialog(null)}
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={actionBusy || !dialog.preview.count}
                >
                  {actionBusy
                    ? "Tekshirilmoqda…"
                    : dialog.uncertain
                      ? "Ayni amal natijasini tekshirish"
                      : "Yuborishni tasdiqlash"}
                </button>
              </div>
            </form>
          )}
          {dialog.kind === "detail" && (
            <DataTable
              panel={dialog.panel}
              onRow={
                section === "grades" &&
                dialog.panel.rows?.some((row) => row.studentId)
                  ? (row) => {
                      if (row.studentId) {
                        setDialog(null);
                        commit({
                          ...applied,
                          tab: "card",
                          studentId: String(row.studentId),
                        });
                      }
                    }
                  : undefined
              }
            />
          )}
        </dialog>
      )}
    </div>
  );
}
