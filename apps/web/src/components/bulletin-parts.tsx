"use client";
import { ReactNode, useEffect, useRef } from "react";
import { X, Send, LockKeyhole } from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Data,
  Metric,
  Post,
  date,
  labels,
  num,
  percent,
  states,
} from "@/lib/bulletin";
import s from "./bulletin.module.css";
export function TelegramWarning({ settings }: { settings?: () => void }) {
  return (
    <div className={s.warning}>
      <span>
        <Send size={12} /> Telegram bot hali ulanmagan. Xabarlar hozircha
        kabinet va SMS orqali ketadi. Bot ulangach, avval Telegram, yetmasa SMS
        yuboriladi.
      </span>
      {settings && <button onClick={settings}>Telegramni sozlash</button>}
    </div>
  );
}
export function Badge({
  category,
  status,
  children,
}: {
  category?: string;
  status?: string;
  children?: ReactNode;
}) {
  return (
    <span className={s.badge} data-category={category} data-status={status}>
      {children ??
        (category
          ? labels[category]
          : status
            ? (states[status] ?? status)
            : "—")}
    </span>
  );
}
export function Metrics({ items }: { items: Metric[] }) {
  return (
    <div className={s.metrics}>
      {items.map((m, i) => (
        <div className={s.metric} key={m.id}>
          <span>{m.label}</span>
          <strong
            data-tone={
              m.id === "failed"
                ? "red"
                : m.id === "cost" || m.id === "unseen"
                  ? "amber"
                  : i === 1
                    ? "green"
                    : i === 2
                      ? "blue"
                      : undefined
            }
          >
            {m.kind === "percent"
              ? percent(m.value == null ? null : Number(m.value))
              : m.kind === "money"
                ? m.value == null
                  ? "—"
                  : num(m.value) + " so‘m"
                : num(m.value)}
          </strong>
          {m.note && <small>{m.note}</small>}
        </div>
      ))}
    </div>
  );
}
export function Empty({
  children = "Ma’lumot topilmadi.",
}: {
  children?: ReactNode;
}) {
  return <div className={s.empty}>{children}</div>;
}
export function Toggle({
  value,
  onChange,
  disabled,
  label,
}: {
  value: boolean;
  onChange: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={value}
      className={s.toggle}
      disabled={disabled}
      onClick={onChange}
    />
  );
}
export function Modal({
  title,
  subtitle,
  children,
  onClose,
  small = false,
  busy = false,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  small?: boolean;
  busy?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      d?.close();
      document.body.style.overflow = original;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`${s.modal} ${small ? s.smallModal : ""} ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className={s.modalHeader}>
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button
          className={s.close}
          disabled={busy}
          onClick={onClose}
          aria-label="Oynani yopish"
        >
          <X size={17} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Pager({
  page,
  total,
  hasNext,
  setPage,
}: {
  page: number;
  total: number;
  hasNext: boolean;
  setPage: (p: number) => void;
}) {
  return (
    <footer className={s.pager}>
      <span>
        {total
          ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, total)} / ${num(total)}`
          : "0 ta yozuv"}
      </span>
      <div className={s.actions}>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Oldingi
        </button>
        <button disabled={!hasNext} onClick={() => setPage(page + 1)}>
          Keyingi
        </button>
      </div>
    </footer>
  );
}
export function Banner({
  post,
}: {
  post: Pick<Post, "title" | "body"> | null;
}) {
  return post ? (
    <div className={s.banner}>
      <small>MUHIM E’LON</small>
      <h3>{post.title}</h3>
      <p>{post.body}</p>
      <a href="/dashboard/inbox">Batafsil</a>
    </div>
  ) : (
    <Empty>Muhim va faol e’lon banneri shu yerda ko‘rinadi.</Empty>
  );
}
export function Calendar({
  events,
  month,
  onOpen,
  onMonth,
}: {
  events: Data["calendar"];
  month: string;
  onOpen: (id: string) => void;
  onMonth: (m: string) => void;
}) {
  const [y, m] = month.split("-").map(Number),
    first = new Date(Date.UTC(y, m - 1, 1)),
    offset = (first.getUTCDay() + 6) % 7,
    days = new Date(Date.UTC(y, m, 0)).getUTCDate(),
    cells = Math.ceil((offset + days) / 7) * 7,
    now = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tashkent",
    }).format(new Date());
  function move(n: number) {
    onMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  }
  return (
    <section className={s.panel}>
      <div className={s.panelHeading}>
        <h3>
          {new Intl.DateTimeFormat("uz-UZ", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }).format(first)}
        </h3>
        <div className={s.actions}>
          <button onClick={() => move(-1)} aria-label="Oldingi oy">
            ‹
          </button>
          <input
            type="month"
            aria-label="Taqvim oyi"
            value={month}
            onChange={(e) => e.target.value && onMonth(e.target.value)}
          />
          <button onClick={() => move(1)} aria-label="Keyingi oy">
            ›
          </button>
        </div>
      </div>
      <div className={s.calendar}>
        {["Dush", "Sesh", "Chor", "Pay", "Juma", "Shan", "Yak"].map((d) => (
          <div className={s.weekday} key={d}>
            {d}
          </div>
        ))}
        {Array.from({ length: cells }, (_, i) => {
          const d = i - offset + 1,
            day = `${month}-${String(d).padStart(2, "0")}`,
            valid = d > 0 && d <= days;
          return (
            <div
              key={i}
              className={s.day}
              data-outside={!valid}
              data-today={day === now}
            >
              {valid && (
                <>
                  <span>{d}</span>
                  {events
                    .filter(
                      (e) =>
                        new Intl.DateTimeFormat("sv-SE", {
                          timeZone: "Asia/Tashkent",
                        }).format(new Date(e.at)) === day,
                    )
                    .map((e) => (
                      <button
                        className={s.event}
                        key={e.id}
                        onClick={() => onOpen(e.id)}
                      >
                        {e.title}
                      </button>
                    ))}
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
const palette = ["#304e94", "#f5c65e", "#64c497", "#b69be6"];
export function Delivery({ data }: { data: Data }) {
  const channels = data.charts.channels,
    total = channels.reduce((n, p) => n + p.value, 0),
    max = Math.max(1, ...data.charts.failures.map((p) => p.value));
  return (
    <>
      <Metrics items={data.metrics} />
      <div className={s.grid}>
        <section className={s.panel}>
          <h3>
            Kunlik yuborilgan xabarlar <small>so‘nggi 14 kun</small>
          </h3>
          <div className={s.legend}>
            <span>
              <i />
              Yuborilgan
            </span>
            <span>
              <i data-green />
              Yetdi
            </span>
          </div>
          <div className={s.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data.charts.daily}
                margin={{ top: 10, right: 12, left: -25, bottom: 0 }}
              >
                <CartesianGrid stroke="#edf1f7" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip />
                <Line
                  type="linear"
                  dataKey="sent"
                  name="Yuborilgan"
                  stroke="#304e94"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
                <Line
                  type="linear"
                  dataKey="delivered"
                  name="Yetdi"
                  stroke="#176c49"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className={s.panel}>
          <h3>Kanallar</h3>
          {total ? (
            <div className={s.donutGrid}>
              <div className={s.donut}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={channels}
                      dataKey="value"
                      innerRadius={45}
                      outerRadius={65}
                      stroke="none"
                    >
                      {channels.map((p, i) => (
                        <Cell key={p.name} fill={palette[i]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className={s.donutCenter}>
                  <strong>{num(total)}</strong>
                  <small>yetkazish</small>
                </div>
              </div>
              <div>
                {channels.map((p, i) => (
                  <div className={s.settingRow} key={p.name}>
                    <span style={{ color: palette[i] }}>■ {p.name}</span>
                    <b>{num(p.value)}</b>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <Empty>Yetkazish statistikasi hali yo‘q.</Empty>
          )}
          <p className={s.note}>
            Telegram: bot ulanmagan, hali ishlatilmaydi. SMS provayderi qabul
            qilgani “Yetdi” deb hisoblanmaydi.
          </p>
        </section>
      </div>
      <div className={`${s.grid} ${s.equal}`}>
        <section className={s.panel}>
          <h3>Yetmaslik sabablari</h3>
          {data.charts.failures.map((p) => (
            <div className={s.barRow} key={p.name}>
              <span>{p.name}</span>
              <span className={s.bar}>
                <i
                  style={{
                    width: (p.value / max) * 100 + "%",
                    background: "#e87361",
                  }}
                />
              </span>
              <strong>{num(p.value)}</strong>
            </div>
          ))}
        </section>
        <section className={s.panel}>
          <h3>Toifa bo‘yicha</h3>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Toifa</th>
                  <th>Yuborilgan</th>
                  <th>Yetdi</th>
                  <th>O‘qildi</th>
                </tr>
              </thead>
              <tbody>
                {data.charts.categories.map((p) => (
                  <tr key={p.category}>
                    <td>
                      <Badge category={p.category} />
                    </td>
                    <td>{num(p.sent)}</td>
                    <td>{percent(p.delivered)}</td>
                    <td>{percent(p.read)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.charts.categories.length && <Empty />}
          </div>
        </section>
      </div>
    </>
  );
}
export function Mandatory() {
  return (
    <span className={s.mandatory}>
      <LockKeyhole size={10} /> majburiy
    </span>
  );
}
export function SafeText({ text }: { text: string }) {
  return (
    <div className={s.text}>
      {text.split("\n").map((line, i) => (
        <div key={i}>
          {line
            .split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g)
            .map((part, j) => {
              if (part.startsWith("**") && part.endsWith("**"))
                return <strong key={j}>{part.slice(2, -2)}</strong>;
              const link = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
              if (link)
                return (
                  <a
                    key={j}
                    href={link[2]}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {link[1]}
                  </a>
                );
              return <span key={j}>{part || " "}</span>;
            })}
        </div>
      ))}
    </div>
  );
}
