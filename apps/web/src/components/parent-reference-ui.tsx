"use client";
import { ReactNode, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/finance";
import { parentSchoolDate } from "@/lib/parent-portal";
import v from "./parent-reference.module.css";
export { v };
export const schoolDate = parentSchoolDate;
export const number = (n: number | null | undefined, suffix = "") =>
  n == null
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 1 }).format(n) +
      suffix;
export const money = (n: string | null | undefined) =>
  n == null ? "—" : formatMoney(n) + " so‘m";
export const shortDate = (date: string) =>
  schoolDate(date).split("-").reverse().slice(0, 2).join(".");
export const fullDate = (date: string) =>
  schoolDate(date).split("-").reverse().join(".");
export const months = [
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
export const monthName = (value: string) =>
  months[Number(value.slice(5, 7)) - 1] + " " + value.slice(0, 4);
export const addDays = (value: string, n: number) =>
  new Date(Date.parse(value.slice(0, 10) + "T12:00:00Z") + n * 86400000)
    .toISOString()
    .slice(0, 10);
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
export const names: Record<string, string> = {
  PRESENT: "keldi",
  LATE: "kechikdi",
  ABSENT: "kelmadi",
  EXCUSED: "sababli",
  UNKNOWN: "kutilmoqda",
  APPROVED: "Tasdiqlangan",
  REVIEW: "Ko‘rib chiqilmoqda",
  PENDING: "Kutilmoqda",
  REJECTED: "Rad etilgan",
  CANCELLED: "Bekor qilingan",
  VOID: "Bekor qilingan",
  ACTIVE: "Faol",
  CLOSED: "Yopilgan",
  OPEN: "Ochiq",
  PAID: "To‘langan",
  PARTIAL: "Qisman",
  DRAFT: "Qoralama",
  PUBLISHED: "E’lon qilingan",
  GRADED: "Baholangan",
  FATHER: "Ota",
  MOTHER: "Ona",
  GUARDIAN: "Vasiy",
  ILLNESS: "Kasallik",
  FAMILY: "Oilaviy sabab",
  MEDICAL: "Tibbiy sabab",
  COMPETITION: "Musobaqa yoki tadbir",
  OTHER: "Boshqa",
  CASH: "Naqd",
  CARD: "Plastik karta",
  BANK: "Bank o‘tkazmasi",
  TRANSFER: "Bank o‘tkazmasi",
  DAILY: "Joriy",
  CURRENT: "Joriy",
  CONTROL: "Nazorat ishi",
  TEST: "Test",
  TEACHER: "O‘qituvchilar",
  HOMEROOM: "Sinf rahbari",
  ASSISTANT: "Maktab xodimi",
  DEPUTY: "Zavuch",
  DIRECTOR: "Direktor",
  ACCOUNTANT: "Buxgalter",
};
export function Badge({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={v.badge} data-tone={tone}>
      {children}
    </span>
  );
}
export function Status({ value }: { value: string }) {
  return (
    <Badge
      tone={
        ["PRESENT", "APPROVED", "PAID", "ACTIVE"].includes(value)
          ? "green"
          : ["ABSENT", "REJECTED", "VOID"].includes(value)
            ? "red"
            : ["LATE", "PENDING", "PARTIAL"].includes(value)
              ? "amber"
              : "blue"
      }
    >
      {names[value] ?? value}
    </Badge>
  );
}
export function Card({
  title,
  hint,
  children,
  className = "",
}: {
  title?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${v.card} ${className}`}>
      {title && (
        <h2>
          {title} {hint && <small>{hint}</small>}
        </h2>
      )}
      {children}
    </section>
  );
}
export function Button({
  children,
  onClick,
  disabled = false,
  primary = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={`${v.button} ${primary ? v.primary : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Metrics({
  items,
}: {
  items: {
    label: string;
    value: ReactNode;
    note?: ReactNode;
    tone?: string;
    small?: boolean;
  }[];
}) {
  return (
    <div
      className={v.metrics}
      style={{ gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` }}
    >
      {items.map((i) => (
        <article className={v.metric} key={i.label}>
          <small>{i.label}</small>
          <strong className={i.small ? v.smaller : ""} data-tone={i.tone}>
            {i.value}
          </strong>
          {i.note && <div>{i.note}</div>}
        </article>
      ))}
    </div>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: readonly (readonly [string, string])[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={v.tabs} role="tablist">
      {items.map(([id, label]) => (
        <button
          type="button"
          key={id}
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
export function Pills({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  return (
    <div className={v.pills} role="group" aria-label={label}>
      {items.map((i) => (
        <button
          type="button"
          key={i.id}
          aria-pressed={i.id === value}
          onClick={() => onChange(i.id)}
        >
          {i.name}
        </button>
      ))}
    </div>
  );
}
export function Table({
  heads,
  children,
}: {
  heads: string[];
  children: ReactNode;
}) {
  return (
    <div className={v.tableWrap}>
      <table className={v.table}>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Empty({
  children = "Bu davrda ma’lumot yo‘q.",
}: {
  children?: ReactNode;
}) {
  return <p className={v.empty}>{children}</p>;
}
export function Notice({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <div className={v.notice} data-tone={tone}>
      {children}
    </div>
  );
}
export function Pager({
  page,
  hasNext,
  setPage,
}: {
  page: number;
  hasNext: boolean;
  setPage: (n: number) => void;
}) {
  return page > 1 || hasNext ? (
    <div className={v.pager}>
      <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
        Oldingi
      </Button>
      <small>{page}-sahifa</small>
      <Button disabled={!hasNext} onClick={() => setPage(page + 1)}>
        Keyingi
      </Button>
    </div>
  ) : null;
}
export function useData<T>(path: string | null, revision = 0) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
  }>({ path: null, data: null, error: "" });
  useEffect(() => {
    const c = new AbortController();
    setState({ path, data: null, error: "" });
    if (path)
      api<T>(path, { signal: c.signal })
        .then((data) => {
          if (!c.signal.aborted) setState({ path, data, error: "" });
        })
        .catch((e) => {
          if (!c.signal.aborted)
            setState({
              path,
              data: null,
              error: e instanceof Error ? e.message : "Ma’lumot yuklanmadi.",
            });
        });
    return () => c.abort();
  }, [path, revision]);
  return state.path === path ? state : { path, data: null, error: "" };
}
export function Load({ data, error }: { data: unknown; error: string }) {
  return error ? (
    <p role="alert" className={v.notice} data-tone="red">
      {error}
    </p>
  ) : !data ? (
    <p role="status" className={v.empty}>
      Yuklanmoqda…
    </p>
  ) : null;
}
export async function fetchDocument(path: string, body: unknown) {
  const csrf = await api<{ token: string }>("/auth/csrf"),
    r = await fetch("/api" + path, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrf.token,
      },
      body: JSON.stringify(body),
    });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => ({}))).message || "Hujjat olinmadi.",
    );
  return r.blob();
}
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function Modal({
  title,
  subtitle,
  children,
  onClose,
  busy = false,
  compact = false,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${v.root} ${v.modal} ${compact ? v.compactModal : ""}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <div>
          <h2>{title}</h2>
          {subtitle && <small>{subtitle}</small>}
        </div>
        <button
          className={v.close}
          aria-label="Oynani yopish"
          disabled={busy}
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function MoneyLines({ lines }: { lines: unknown }) {
  if (!Array.isArray(lines)) return null;
  return (
    <>
      {lines
        .filter(
          (
            x,
          ): x is {
            name: string;
            base: string;
            discount: string;
            total: string;
          } => !!x && typeof x === "object" && "name" in x && "total" in x,
        )
        .map((l, i) => (
          <div className={v.fact} key={i}>
            <span>
              {l.name}
              {l.discount && l.discount !== "0.00" && (
                <small>Chegirma: −{money(l.discount)}</small>
              )}
            </span>
            <strong>{money(l.total)}</strong>
          </div>
        ))}
    </>
  );
}
export function Header({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={v.head}>
      <div>
        <p>Ota-ona kabineti › {title}</p>
        <h1>{title}</h1>
        {subtitle && <small>{subtitle}</small>}
      </div>
      {actions && <div className={v.actions}>{actions}</div>}
    </header>
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const held = useRef(false);
  async function run(fn: () => Promise<unknown>) {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}
export async function downloadPersonal(
  kind: string,
  studentId: string,
  extra: Record<string, unknown> = {},
) {
  const blob = await fetchDocument(
    "/parent-portal/" +
      (kind === "receipt" || kind === "contract" ? kind : kind + "/export"),
    {
      studentId,
      kind,
      ...extra,
      reason: "Farzandimning shaxsiy hujjatini olish",
    },
  );
  saveBlob(blob, `farzand-${kind}.${kind === "attendance" ? "xlsx" : "pdf"}`);
}
export async function printSchedule(studentId: string, date: string) {
  const preview = window.open("about:blank", "_blank");
  if (!preview) throw Error("Chop etish oynasini ochishga ruxsat bering.");
  preview.opener = null;
  preview.document.title = "Dars jadvali";
  window.focus();
  try {
    const blob = await fetchDocument("/parent-portal/schedule/export", {
      kind: "schedule",
      studentId,
      date,
      reason: "Farzandimning dars jadvalini chop etish",
    });
    const url = URL.createObjectURL(blob);
    // The browser PDF viewer provides its native print control and page options.
    preview.location.replace(url);
    preview.focus();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    preview.close();
    throw error;
  }
}
