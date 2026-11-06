"use client";
import {
  FormEvent,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { X } from "lucide-react";
import { errorMessage } from "@/lib/staff-hub";
import { KpiSpec, kpiFormat, kpiStageNames, KpiCycle } from "@/lib/kpi-studio";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
export function KpiDialog({
  title,
  subtitle,
  children,
  close,
  busy = false,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={
        s.dialog +
        " " +
        s.root +
        " " +
        c.root +
        (wide ? " " + c.dialogWide : "")
      }
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className={s.dialogInner}>
        <div className={s.between}>
          <div className={s.stack} style={{ gap: 4 }}>
            <h2 id={id}>{title}</h2>
            {subtitle && <p className={s.help}>{subtitle}</p>}
          </div>
          <button
            className={s.icon}
            disabled={busy}
            aria-label="Oynani yopish"
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function KpiAction({
  title,
  description,
  act,
  close,
  done,
  label = "Tasdiqlash",
}: {
  title: string;
  description: string;
  act: (reason: string) => Promise<unknown>;
  close: () => void;
  done: () => void;
  label?: string;
}) {
  const [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    held = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await act(reason);
      done();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      held.current = false;
    }
  }
  return (
    <KpiDialog title={title} close={close} busy={busy}>
      <form className={s.stack} onSubmit={submit}>
        <p className={s.help}>{description}</p>
        <label>
          Sabab
          <textarea
            required
            minLength={5}
            maxLength={1000}
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <button type="button" onClick={close} disabled={busy}>
            Bekor qilish
          </button>
          <button className={s.primary} disabled={busy}>
            {busy ? "Bajarilmoqda…" : label}
          </button>
        </footer>
      </form>
    </KpiDialog>
  );
}
export function KpiWeights({ spec }: { spec: KpiSpec }) {
  return (
    <div className={c.weightBar}>
      {spec.groups
        .filter((g) => g.weight > 0)
        .map((g) => (
          <div
            key={g.key}
            className={c.weightSegment}
            style={{ flex: g.weight, background: g.color }}
            title={g.name + " " + g.weight + "%"}
            data-light={g.color === "#dfac00" || g.color === "#e4ac00"}
          >
            {g.name.split(" ")[0]} {kpiFormat(g.weight)}%
          </div>
        ))}
    </div>
  );
}
export function KpiStats({
  items,
}: {
  items: {
    label: string;
    value: string | number | null;
    help?: string;
    tone?: string;
  }[];
}) {
  return (
    <div className={s.stats + " " + (items.length === 4 ? s.statsFour : "")}>
      {items.map((x) => (
        <section
          className={
            s.card + " " + s.stat + (x.tone === "yellow" ? " " + s.warning : "")
          }
          key={x.label}
        >
          <p>{x.label}</p>
          <strong
            className={
              typeof x.value === "string" && x.value.length > 10
                ? c.summaryText
                : ""
            }
            style={{
              color:
                x.tone === "green"
                  ? "#17764e"
                  : x.tone === "red"
                    ? "#bc2923"
                    : x.tone === "yellow"
                      ? "#9d6700"
                      : undefined,
            }}
          >
            {x.value ?? "—"}
          </strong>
          {x.help && <small>{x.help}</small>}
        </section>
      ))}
    </div>
  );
}
export function KpiStages({ stage }: { stage: string }) {
  const entries = Object.entries(kpiStageNames),
    index = entries.findIndex(([key]) => key === stage);
  return (
    <div className={c.cycleSteps}>
      {entries.map(([key, name], i) => (
        <div key={key} style={{ display: "contents" }}>
          <div
            className={c.cycleStep}
            data-current={index === i}
            data-done={i < index}
          >
            <i>{i < index ? "✓" : i + 1}</i>
            <span>{name}</span>
          </div>
          {i < entries.length - 1 && <span className={c.stepConnector} />}
        </div>
      ))}
    </div>
  );
}
export function KpiPager({
  page,
  pages,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (v: number) => void;
}) {
  return (
    <div className={s.pagination}>
      <small>
        {total} ta · {page}/{pages}
      </small>
      <div className={s.row}>
        <button
          className={s.icon}
          aria-label="Oldingi sahifa"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          ‹
        </button>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Keyingi 25 ta →
        </button>
      </div>
    </div>
  );
}
export function KpiCycleSelect({
  cycles,
  value,
  onChange,
}: {
  cycles: KpiCycle[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <select
      aria-label="KPI sikli"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Siklni tanlang</option>
      {cycles.map((x) => (
        <option key={x.id} value={x.id}>
          {x.title} · {kpiStageNames[x.stage]}
        </option>
      ))}
    </select>
  );
}
