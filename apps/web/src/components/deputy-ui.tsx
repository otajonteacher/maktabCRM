"use client";
import { ReactNode, useEffect, useId, useRef, useState } from "react";
import { X, Download } from "lucide-react";
import { api } from "@/lib/api";
import s from "./deputy.module.css";
export { s };
export const fmt = (n: number | null | undefined, suffix = "") =>
  n == null
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 1 }).format(n) +
      suffix;
export const date = (v: string) => {
  if (!v) return "—";
  const d =
    v.length === 10
      ? v
      : new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" }).format(
          new Date(v),
        );
  return d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4);
};
export const post = (body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
});
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
export const labels: Record<string, string> = {
  ACTIVE: "Faol",
  PROBATION: "Sinovda",
  LEAVE: "Ta’tilda",
  ON_LEAVE: "Ta’tilda",
  LEFT: "Ishdan ketgan",
  WITHDRAWN: "Ketgan",
  GRADUATED: "Bitirgan",
  PAUSED: "To‘xtatilgan",
  SICK: "Kasal",
  TRIP: "Xizmat safari",
  LEAVE_ABSENCE: "Ta’til",
  PERSONAL: "Shaxsiy",
  OTHER: "Boshqa",
  PENDING: "Kutilmoqda",
  REVIEW: "Ko‘rib chiqilmoqda",
  APPROVED: "Tasdiqlangan",
  VOID: "Bekor qilingan",
  REJECTED: "Rad etilgan",
  CANCELLED: "Bekor qilingan",
  PUBLISHED: "E’lon qilingan",
  CONFIRMED: "Tasdiqlangan",
  COMPLETED: "O‘tkazilgan",
  DRAFT: "Qoralama",
  PLANNED: "Rejalashtirilgan",
  GRADING: "Baholashda",
  FATHER: "Ota",
  MOTHER: "Ona",
  GUARDIAN: "Vasiy",
};
export function useLoad<T>(path: string | null, revision = 0) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
  }>({ path: null, data: null, error: "" });
  useEffect(() => {
    if (!path) return;
    const ac = new AbortController();
    setState({ path, data: null, error: "" });
    api<T>(path, { signal: ac.signal })
      .then((data) => {
        if (!ac.signal.aborted) setState({ path, data, error: "" });
      })
      .catch((e) => {
        if (!ac.signal.aborted)
          setState({ path, data: null, error: message(e) });
      });
    return () => ac.abort();
  }, [path, revision]);
  return state.path === path ? state : { path, data: null, error: "" };
}
export function Heading({
  title,
  subtitle,
  actions,
  breadcrumb,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: string;
}) {
  return (
    <>
      <p className={s.breadcrumb}>{breadcrumb ?? title}</p>
      <header className={s.heading}>
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </header>
    </>
  );
}
export function Button({
  children,
  onClick,
  primary = false,
  green = false,
  disabled = false,
  type = "button",
  title,
  ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  green?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  title?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type={type}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      className={`${s.button} ${primary ? s.primary : green ? s.green : ""}`}
    >
      {children}
    </button>
  );
}
export function ExportButton({
  onClick,
  label = "Excel",
  disabled = false,
}: {
  onClick: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Button disabled={disabled} onClick={onClick}>
      <Download size={12} />
      {label}
    </Button>
  );
}
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: [string, ReactNode][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div role="tablist" className={s.tabs}>
      {items.map(([id, label]) => (
        <button
          type="button"
          role="tab"
          aria-selected={id === value}
          key={id}
          className={id === value ? s.activeTab : ""}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
export function Stats({
  items,
}: {
  items: { label: string; value: ReactNode; note?: ReactNode; tone?: string }[];
}) {
  return (
    <div
      className={s.stats}
      style={{ gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` }}
    >
      {items.map((x, i) => (
        <section className={s.stat} key={i}>
          <span>{x.label}</span>
          <strong data-tone={x.tone}>{x.value}</strong>
          {x.note && <div>{x.note}</div>}
        </section>
      ))}
    </div>
  );
}
export function Card({
  title,
  children,
  aside,
}: {
  title?: ReactNode;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className={s.card}>
      {title && (
        <header className={s.cardHeading}>
          <h2>{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}
export function Tag({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={s.tag} data-tone={tone}>
      {children}
    </span>
  );
}
export function Notice({
  children,
  tone = "blue",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <div className={s.notice} data-tone={tone}>
      {children}
    </div>
  );
}
export function Loading({ error }: { error?: string }) {
  return error ? (
    <div role="alert">
      <Notice tone="red">{error}</Notice>
    </div>
  ) : (
    <p className={s.empty} role="status">
      Ma’lumotlar yuklanmoqda…
    </p>
  );
}
export function Empty({
  children = "Yozuvlar mavjud emas.",
}: {
  children?: ReactNode;
}) {
  return <p className={s.empty}>{children}</p>;
}
export function Pager({
  page,
  hasNext,
  total,
  onChange,
}: {
  page: number;
  hasNext: boolean;
  total: number;
  onChange: (n: number) => void;
}) {
  return (
    <footer className={s.pager}>
      <span>
        {total} ta yozuv · {page}-sahifa
      </span>
      <div>
        <Button disabled={page === 1} onClick={() => onChange(page - 1)}>
          Oldingi
        </Button>
        <Button disabled={!hasNext} onClick={() => onChange(page + 1)}>
          Keyingi
        </Button>
      </div>
    </footer>
  );
}
export function Table({
  columns,
  children,
}: {
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead>
          <tr>
            {columns.map((x, i) => (
              <th key={i}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Modal({
  title,
  subtitle,
  children,
  close,
  wide = false,
  busy = false,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    ref.current?.showModal();
    const d = ref.current;
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      aria-busy={busy}
      className={`${s.modal} ${wide ? s.wideModal : ""}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header className={s.modalHeader}>
        <div>
          <h2 id={id}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          type="button"
          className={s.close}
          aria-label="Oynani yopish"
          disabled={busy}
          onClick={close}
        >
          <X size={16} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Meter({
  value,
  tone = "green",
}: {
  value: number | null;
  tone?: string;
}) {
  return (
    <span className={s.meter}>
      <i style={{ width: (value ?? 0) + "%" }} data-tone={tone} />
    </span>
  );
}
export async function download(path: string, body: unknown, filename: string) {
  const c = await api<{ token: string }>("/auth/csrf"),
    r = await fetch("/api" + path, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "content-type": "application/json", "x-csrf-token": c.token },
      body: JSON.stringify(body),
    });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(d.message ?? "Yuklab olish amalga oshmadi.");
  }
  const url = URL.createObjectURL(await r.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function usePostLoad<T>(
  path: string | null,
  body: unknown,
  revision = 0,
) {
  const encoded = JSON.stringify(body),
    [state, setState] = useState<{
      key: string;
      data: T | null;
      error: string;
    }>({ key: "", data: null, error: "" }),
    key = path + ":" + encoded + ":" + revision;
  useEffect(() => {
    if (!path) return;
    const ac = new AbortController();
    setState({ key, data: null, error: "" });
    api<T>(path, { ...post(JSON.parse(encoded)), signal: ac.signal })
      .then((data) => {
        if (!ac.signal.aborted) setState({ key, data, error: "" });
      })
      .catch((e) => {
        if (!ac.signal.aborted)
          setState({ key, data: null, error: message(e) });
      });
    return () => ac.abort();
  }, [path, encoded, revision, key]);
  return state.key === key ? state : { key, data: null, error: "" };
}
