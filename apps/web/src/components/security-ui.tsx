"use client";
import { ReactNode, ComponentProps, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Row, SecurityData, errorText, states } from "@/lib/security-studio";
import { Modal as BaseModal } from "./bulletin-parts";
import s from "./security.module.css";
export function Modal(props: ComponentProps<typeof BaseModal>) {
  return (
    <div className={s.root}>
      <BaseModal {...props} />
    </div>
  );
}
export function useSecurity<T = SecurityData>(path: string, revision = 0) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setError("");
    setData(null);
    api<T>("/security-studio" + path, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [path, revision, retry]);
  return { data, error, reload: () => setRetry((x) => x + 1) };
}
export function LoadError({
  error,
  reload,
}: {
  error: string;
  reload: () => void;
}) {
  return (
    <p className={s.error} role="alert">
      {error} <button onClick={reload}>Qayta urinish</button>
    </p>
  );
}
export function Empty({
  children = "Ma’lumot yo‘q.",
}: {
  children?: ReactNode;
}) {
  return <p className={s.empty}>{children}</p>;
}
export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Tabs({
  items,
  value,
  onChange,
  counts,
}: {
  items: readonly (readonly string[])[];
  value: string;
  onChange: (v: string) => void;
  counts?: Record<string, number>;
}) {
  return (
    <nav className={s.tabs} role="tablist">
      {items.map(([id, title]) => (
        <button
          key={id}
          role="tab"
          aria-selected={value === id}
          className={value === id ? s.selected : ""}
          onClick={() => onChange(id)}
        >
          {title}
          {counts?.[id] !== undefined ? " " + counts[id] : ""}
        </button>
      ))}
    </nav>
  );
}
export function Metrics({ items }: { items: SecurityData["metrics"] }) {
  return (
    <div className={s.metrics}>
      {items?.map((m, i) => (
        <div className={s.metric} key={i}>
          <span>{m.label}</span>
          <strong className={m.tone ? s[m.tone] : ""}>{m.value}</strong>
          {m.hint && <small>{m.hint}</small>}
        </div>
      ))}
    </div>
  );
}
export function Tag({
  children,
  state,
  tone,
}: {
  children?: ReactNode;
  state?: string;
  tone?: string;
}) {
  return (
    <span
      className={`${s.tag} ${s[tone || (/ACTIVE|APPROVED|SUCCESS|RESOLVED/.test(state || "") ? "green" : /BLOCKED|DENIED|REJECTED|HIGH/.test(state || "") ? "red" : /PENDING|MEDIUM/.test(state || "") ? "amber" : "blue")]}`}
    >
      {children ?? states[state ?? ""] ?? state}
    </span>
  );
}
export type Column = {
  title: string;
  render: (r: Row) => ReactNode;
  key?: string;
};
export function Table({ columns, items }: { columns: Column[]; items: Row[] }) {
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={i}>{c.title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((r, i) => (
            <tr key={r.id ?? i}>
              {columns.map((c, j) => (
                <td key={j}>{c.render(r)}</td>
              ))}
            </tr>
          ))}
          {!items.length && (
            <tr>
              <td colSpan={columns.length}>
                <Empty />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
export function Pager({
  data,
  onPage,
}: {
  data: SecurityData;
  onPage: (p: number) => void;
}) {
  return (
    <footer className={s.pager}>
      <small>
        {data.total} ta · {data.page}-sahifa
      </small>
      <div>
        <button disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
          Oldingi
        </button>
        <button disabled={!data.hasNext} onClick={() => onPage(data.page + 1)}>
          Keyingi
        </button>
      </div>
    </footer>
  );
}
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${s.switch} ${checked ? s.on : ""}`}
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
export function ReasonDialog({
  title,
  description,
  children,
  onClose,
  onSave,
  label = "Tasdiqlash",
  danger = false,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  onClose: () => void;
  onSave: (reason: string) => Promise<unknown>;
  label?: string;
  danger?: boolean;
}) {
  const [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title={title}
      subtitle={description}
      onClose={onClose}
      small
      busy={busy}
    >
      <form
        className={s.form}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await onSave(reason);
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {children}
        <label>
          Sabab *
          <textarea
            required
            minLength={5}
            maxLength={300}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Amalning sababini yozing"
          />
        </label>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <footer className={s.modalFoot}>
          <button type="button" disabled={busy} onClick={onClose}>
            Bekor qilish
          </button>
          <button
            className={danger ? s.danger : s.primary}
            disabled={busy || reason.trim().length < 5}
          >
            {busy ? "Bajarilmoqda…" : label}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
