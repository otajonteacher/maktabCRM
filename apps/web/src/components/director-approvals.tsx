"use client";
import { useEffect, useRef, useState } from "react";
import { Check, X, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { Modal } from "./bulletin-parts";
import s from "./director-approvals.module.css";
const base = "/director-approvals";
type Kind =
  | "SECURITY"
  | "KPI"
  | "AWARD"
  | "COMMISSION"
  | "FINANCE"
  | "EXPENSE"
  | "PAYROLL"
  | "KPI_ADVICE";
type Item = {
  id: string;
  kind: Kind;
  category: string;
  label: string;
  title: string;
  description: string;
  requester: string;
  date: string;
  version: number;
  canDecide: boolean;
  note?: string;
  reason?: string;
  facts?: { label: string; value: string }[];
  attachmentId?: string;
};
type List = {
  items: Item[];
  history: {
    id: string;
    action: string;
    reason: string;
    actor: string;
    date: string;
    entityId: string;
    state: string | null;
  }[];
  counts: Record<string, number>;
  requesters: { id: string; name: string }[];
  cycles?: { id: string; title: string }[];
  total?: number;
  page: number;
  hasNext: boolean;
  stats: { waiting: number; dual: number; finance: number; today: number };
};
type Kpi = {
  id: string;
  date: string;
  title: string;
  term: string;
  version: number;
  stage: string;
  published: boolean;
  requester: string;
  staff: number;
  evaluated: number;
  remaining: number;
  average: number | null;
  bins: { label: string; count: number }[];
  groups: {
    label: string;
    count: number;
    complete: number;
    missing: number;
    average: number | null;
  }[];
  stale: boolean;
  canApprove: boolean;
  canReturn: boolean;
};
const tabs = [
  ["all", "Hammasi"],
  ["dual", "Ikki kishilik tasdiq"],
  ["kpi", "KPI yakuniy tasdig‘i"],
  ["awards", "Taqdirlash"],
  ["finance", "Moliya"],
  ["other", "Eksport va komissiya"],
];
const kinds: Record<Kind, string> = {
  SECURITY: "Huquq / eksport",
  KPI: "KPI",
  AWARD: "Taqdirlash",
  COMMISSION: "Komissiya",
  FINANCE: "Moliyaviy so‘rov",
  EXPENSE: "Xarajat",
  PAYROLL: "Ish haqi",
  KPI_ADVICE: "KPI ustamasi",
};
const number = (v: number | null, suffix = "") =>
  v === null
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 1 }).format(v) +
      suffix;
const date = (v: string) =>
  new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(v));
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
function useRead<T>(path: string | null, revision = 0) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    if (path)
      api<T>(path, { signal: c.signal })
        .then((x) => {
          if (!c.signal.aborted) setData(x);
        })
        .catch((e) => {
          if (!c.signal.aborted) setError(errorText(e));
        });
    return () => c.abort();
  }, [path, revision]);
  return { data, error };
}
function Badge({
  category,
  children,
}: {
  category: string;
  children: React.ReactNode;
}) {
  return (
    <span className={s.badge} data-category={category}>
      {children}
    </span>
  );
}
function Empty({
  children = "Kutayotgan so‘rov yo‘q.",
}: {
  children?: React.ReactNode;
}) {
  return <p className={s.empty}>{children}</p>;
}
function Stats({
  items,
}: {
  items: {
    label: string;
    value: React.ReactNode;
    note?: React.ReactNode;
    tone?: string;
  }[];
}) {
  return (
    <div className={s.stats}>
      {items.map((x) => (
        <section className={s.card} key={x.label}>
          <p className={s.muted}>{x.label}</p>
          <strong data-tone={x.tone}>{x.value}</strong>
          {x.note && <small>{x.note}</small>}
        </section>
      ))}
    </div>
  );
}
function DecisionDialog({
  item,
  initial,
  close,
  changed,
}: {
  item: Item;
  initial: "APPROVE" | "REJECT" | null;
  close: () => void;
  changed: () => void;
}) {
  const detail = useRead<Item>(
      item.kind === "KPI" ? null : base + "/" + item.kind + "/" + item.id,
    ),
    [action, setAction] = useState(initial ?? "APPROVE"),
    [reason, setReason] = useState(
      initial === "REJECT" ? "" : "Direktor so‘rovni ko‘rib tasdiqladi",
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    held = useRef(false),
    key = useRef(crypto.randomUUID());
  const x = detail.data ?? item,
    ready = item.kind === "KPI" || !!detail.data;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (held.current || !ready) return;
    held.current = true;
    setBusy(true);
    setError("");
    try {
      await api(base + "/" + item.id + "/decide", {
        method: "POST",
        body: JSON.stringify({
          kind: item.kind,
          version: x.version,
          action,
          key: key.current,
          reason,
        }),
      });
      changed();
    } catch (e) {
      setError(errorText(e));
    } finally {
      held.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        item.kind === "KPI"
          ? action === "APPROVE"
            ? "KPI ni tasdiqlash"
            : "KPI ni qaytarish"
          : "So‘rovni ko‘rib chiqish"
      }
      subtitle={x.title}
      className={s.dialog}
      onClose={close}
      busy={busy}
    >
      <form onSubmit={submit} className={s.form}>
        <p>{x.description}</p>
        <dl className={s.facts}>
          <div>
            <dt>Kim so‘ragan</dt>
            <dd>{x.requester}</dd>
          </div>
          <div>
            <dt>Sana</dt>
            <dd>{date(x.date)}</dd>
          </div>
          {x.facts?.map((f, i) => (
            <div key={f.label + ":" + i}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
        {x.attachmentId && <a href={"/api/finance/desk/attachments/" + x.attachmentId} download>Biriktirilgan hujjatni yuklash</a>}
        {x.reason && <p className={s.notice}>{x.reason}</p>}
        {x.note && <p className={s.notice}>{x.note}</p>}
        {item.kind === "KPI" && (
          <p className={s.notice}>
            {action === "APPROVE"
              ? "Natijalar muzlatiladi va xodimlarga e’lon qilinadi."
              : "Baholash qayta ochiladi. Qaytarish sababi tarixga yoziladi."}
          </p>
        )}
        {detail.error && (
          <p role="alert" className={s.error}>
            {detail.error}
          </p>
        )}
        {!initial && (
          <label>
            Qaror
            <select
              value={action}
              disabled={busy}
              onChange={(e) => {
                setAction(e.target.value as typeof action);
                setReason("");
              }}
            >
              <option value="APPROVE">Tasdiqlash</option>
              <option value="REJECT">Rad etish / qaytarish</option>
            </select>
          </label>
        )}
        <label>
          Qaror sababi *
          <textarea
            required
            minLength={5}
            maxLength={300}
            value={reason}
            disabled={busy}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Qaror asosini yozing…"
          />
        </label>
        <p className={s.muted}>
          <ShieldCheck size={13} /> Qaror amaldagi autentifikator bilan qayta
          tasdiqlanadi va auditga yoziladi.
        </p>
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            Bekor qilish
          </button>
          <button
            className={action === "APPROVE" ? s.primary : s.danger}
            disabled={
              busy || !ready || !x.canDecide || reason.trim().length < 5
            }
          >
            {busy
              ? "Saqlanmoqda…"
              : action === "APPROVE"
                ? "Tasdiqlash"
                : "Sabab bilan qaytarish"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
function KpiPanel({
  id,
  revision,
  onDecision,
}: {
  id: string;
  revision: number;
  onDecision: (item: Item, action: "APPROVE" | "REJECT") => void;
}) {
  const state = useRead<Kpi>(base + "/kpi/" + id, revision),
    x = state.data;
  if (state.error)
    return (
      <p role="alert" className={s.error}>
        {state.error}
      </p>
    );
  if (!x) return <Empty>Yakuniy KPI hisoblanmoqda…</Empty>;
  const item: Item = {
    id: x.id,
    kind: "KPI",
    category: "kpi",
    label: "KPI",
    title: x.title,
    description: x.term + " · " + number(x.staff) + " xodim",
    requester: x.requester,
    date: x.date,
    version: x.version,
    canDecide: true,
  };
  const max = Math.ceil(Math.max(...x.bins.map((b) => b.count), 1) / 4) * 4;
  return (
    <>
      <Stats
        items={[
          {
            label: "Xodimlar",
            value: x.staff,
            note: <Badge category="kpi">{x.term}</Badge>,
          },
          {
            label: "Baholangan",
            value: x.evaluated,
            note: x.remaining ? (
              <Badge category="finance">{x.remaining} tasi qolgan</Badge>
            ) : (
              <Badge category="awards">Baholash tugagan</Badge>
            ),
          },
          { label: "O‘rtacha KPI", value: number(x.average), tone: "green" },
          {
            label: "Holat",
            value: (
              <span className={s.stage}>
                {x.published
                  ? "tasdiqlangan"
                  : x.stage === "REVIEW" || x.stage === "CLOSED"
                    ? "tasdiq kutilmoqda"
                    : "baholashda"}
              </span>
            ),
            note: x.requester,
          },
        ]}
      />
      <div className={s.kpiGrid}>
        <section className={s.card}>
          <h2>
            KPI taqsimoti <small>xodimlar soni</small>
          </h2>
          <svg
            className={s.chart}
            viewBox="0 0 360 230"
            role="img"
            aria-label="KPI ballari bo‘yicha xodimlar taqsimoti"
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <line
                  x1="28"
                  x2="350"
                  y1={190 - i * 40}
                  y2={190 - i * 40}
                  stroke="#e8edf6"
                />
                <text x="21" y={193 - i * 40} textAnchor="end">
                  {Math.round((max * i) / 4)}
                </text>
              </g>
            ))}
            {x.bins.map((b, i) => (
              <g key={b.label}>
                <rect
                  x={42 + i * 63}
                  y={190 - (b.count / max) * 160}
                  width="39"
                  height={(b.count / max) * 160}
                  rx="3"
                  fill={
                    ["#ed7066", "#f79949", "#f5c45d", "#6dc49b", "#186b49"][i]
                  }
                />
                <text
                  x={61 + i * 63}
                  y={183 - (b.count / max) * 160}
                  textAnchor="middle"
                  className={s.chartValue}
                >
                  {b.count}
                </text>
                <text x={61 + i * 63} y="211" textAnchor="middle">
                  {b.label}
                </text>
              </g>
            ))}
          </svg>
        </section>
        <section className={s.card}>
          <h2>Xodim turi bo‘yicha</h2>
          <div className={s.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th>Xodim turi</th>
                  <th>Soni</th>
                  <th>O‘rtacha</th>
                  <th>Taqsimot</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                {x.groups.map((g) => (
                  <tr key={g.label}>
                    <td>{g.label}</td>
                    <td>{g.count}</td>
                    <td>{number(g.average)}</td>
                    <td>
                      <div className={s.meter}>
                        <span>
                          <i
                            style={{
                              width: (g.average ?? 0) + "%",
                              background:
                                (g.average ?? 0) < 70
                                  ? "#e0ad00"
                                  : (g.average ?? 0) >= 85
                                    ? "#176b49"
                                    : "#354f94",
                            }}
                          />
                        </span>
                        <b>{number(g.average, "%")}</b>
                      </div>
                    </td>
                    <td>
                      <Badge category={g.missing ? "finance" : "awards"}>
                        {!g.count
                          ? "Xodim yo‘q"
                          : g.missing
                            ? g.missing + " ta baholanmagan"
                            : "Baholash tugagan"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {x.stale && (
            <p className={s.notice}>
              Avtomatik ma’lumotlar yangilanmoqda. Yangilanish tugagach
              tasdiqlang.
            </p>
          )}
          {!x.canApprove && !x.published && (
            <p className={s.muted}>
              Yakuniy tasdiq uchun baholash to‘liq tugashi, farqli ballar hal
              qilinishi va chorak muddati tugashi kerak.
            </p>
          )}
          {!x.published && (
            <div className={s.actions}>
              <button
                disabled={!x.canReturn}
                onClick={() => onDecision(item, "REJECT")}
              >
                Baholashga qaytarish
              </button>
              <button
                className={s.primary}
                disabled={!x.canApprove}
                onClick={() => onDecision(item, "APPROVE")}
              >
                KPI ni tasdiqlash
              </button>
            </div>
          )}
          <p className={s.muted}>
            Tasdiqlangan KPI natijalari xodimlarga ko‘rinadi va muzlatiladi.
            Qaror autentifikator bilan tasdiqlanadi.
          </p>
        </section>
      </div>
    </>
  );
}
const actionLabel = (v: string, state: string | null) =>
  state === "REJECTED"
    ? "Rad etildi"
    : state === "RETURNED" || state === "OPEN"
      ? "Qaytarildi"
      : state === "APPROVED" || state === "ACCEPTED" || state === "DONE"
        ? "Tasdiqlandi"
        : v.startsWith("SECURITY_CHANGE_FIRST")
          ? "Birinchi tasdiq"
          : v.includes("RETURN") || v.includes("REOPEN")
            ? "Qaytarildi"
            : v.includes("PUBLISHED")
              ? "KPI tasdiqlandi"
              : v.includes("DECIDED") || v.includes("REVIEWED")
                ? "Qaror saqlandi"
                : "Tasdiq / qaror";
export function DirectorApprovalCenter() {
  const [tab, setTab] = useState("all"),
    [kind, setKind] = useState(""),
    [requester, setRequester] = useState(""),
    [history, setHistory] = useState(false),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [cycle, setCycle] = useState(""),
    [dialog, setDialog] = useState<{
      item: Item;
      action: "APPROVE" | "REJECT" | null;
    } | null>(null),
    [notice, setNotice] = useState("");
  const params = new URLSearchParams({
      category: tab,
      history: String(history),
      page: String(page),
      ...(kind ? { kind } : {}),
      ...(requester ? { requesterId: requester } : {}),
    }),
    state = useRead<List>(base + "?" + params, revision),
    d = state.data,
    cycleId = cycle || d?.cycles?.[0]?.id;
  function select(value: string) {
    setTab(value);
    setPage(1);
    setHistory(false);
    setKind("");
    setRequester("");
    setCycle("");
    setNotice("");
  }
  return (
    <div className={s.root}>
      <header className={s.heading}>
        <div>
          <p className={s.breadcrumb}>Tasdiqlashlar</p>
          <h1>Tasdiqlashlar markazi</h1>
          <p className={s.muted}>
            Faqat direktor qarori kerak bo‘lgan so‘rovlar. Muhim qarorlar
            autentifikator bilan qayta tasdiqlanadi.
          </p>
        </div>
        <button
          onClick={() => {
            setHistory((v) => !v);
            setPage(1);
          }}
        >
          {history ? "Kutayotgan so‘rovlar" : "Qaror tarixi"}
        </button>
      </header>
      <nav className={s.tabs} aria-label="Tasdiqlash turlari">
        {tabs.map(([key, title]) => (
          <button
            key={key}
            aria-current={!history && tab === key ? "page" : undefined}
            onClick={() => select(key)}
          >
            {title} {d?.counts[key] ?? ""}
          </button>
        ))}
      </nav>
      {notice && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      {state.error && (
        <p className={s.error} role="alert">
          {state.error}
          <button onClick={() => refresh((v) => v + 1)}>Qayta urinish</button>
        </p>
      )}
      {!d && !state.error ? (
        <Empty>So‘rovlar yuklanmoqda…</Empty>
      ) : history ? (
        <section className={s.card}>
          <h2>Qaror tarixi</h2>
          <div className={s.tableWrap}>
            <table>
              <thead>
                <tr>
                  <th>Qaror</th>
                  <th>Kim</th>
                  <th>Sabab</th>
                  <th>Sana</th>
                </tr>
              </thead>
              <tbody>
                {d?.history.map((h) => (
                  <tr key={h.id}>
                    <td>{actionLabel(h.action, h.state)}</td>
                    <td>{h.actor}</td>
                    <td className={s.historyReason}>{h.reason || "—"}</td>
                    <td>{date(h.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!d?.history.length && <Empty>Qarorlar hali yo‘q.</Empty>}
        </section>
      ) : tab === "kpi" ? (
        <>
          {!!d?.cycles?.length && (
            <label className={s.cycleLabel}>
              KPI sikli
              <select
                value={cycleId}
                onChange={(e) => setCycle(e.target.value)}
              >
                {d.cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {cycleId ? (
            <KpiPanel
              id={cycleId}
              revision={revision}
              onDecision={(item, action) => setDialog({ item, action })}
            />
          ) : (
            <section className={s.card}>
              <Empty>Yakuniy tasdiq kutayotgan KPI sikli yo‘q.</Empty>
              <a href="/dashboard/kpi/results">
                Tasdiqlangan KPI natijalarini ko‘rish
              </a>
            </section>
          )}
        </>
      ) : (
        <>
          <Stats
            items={[
              { label: "Jami kutayotgan", value: d?.stats.waiting ?? 0 },
              {
                label: "Ikki kishilik tasdiq",
                value: d?.stats.dual ?? 0,
                tone: "red",
                note: <Badge category="dual">muhim qaror</Badge>,
              },
              { label: "Moliya", value: d?.stats.finance ?? 0, tone: "amber" },
              {
                label: "Bugun hal qilingan",
                value: d?.stats.today ?? 0,
                tone: "green",
              },
            ]}
          />
          <div className={s.filters}>
            <select
              aria-label="So‘rov turi"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Turi</option>
              {Object.entries(kinds).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Kim so‘ragan"
              value={requester}
              onChange={(e) => {
                setRequester(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Kim so‘ragan</option>
              {d?.requesters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
          <section className={s.card}>
            <h2>
              Kutayotgan so‘rovlar <small>{d?.total ?? 0} ta</small>
            </h2>
            <div className={s.tableWrap}>
              <table className={s.pendingTable}>
                <thead>
                  <tr>
                    <th>Turi</th>
                    <th>So‘rov</th>
                    <th>Kim</th>
                    <th>Sana</th>
                    <th colSpan={2}>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {d?.items.map((x) => (
                    <tr key={x.kind + ":" + x.id}>
                      <td>
                        <Badge category={x.category}>{x.label}</Badge>
                      </td>
                      <td>
                        <strong>{x.title}</strong>
                        <small>{x.description}</small>
                        {x.note && <small>{x.note}</small>}
                      </td>
                      <td>{x.requester}</td>
                      <td>{date(x.date)}</td>
                      <td>
                        <button
                          className={s.pill}
                          onClick={() => {
                            if (x.kind === "KPI") {
                              setTab("kpi");
                              setCycle(x.id);
                            } else setDialog({ item: x, action: null });
                          }}
                        >
                          Ko‘rish
                        </button>
                      </td>
                      <td>
                        <div className={s.rowActions}>
                          <button
                            className={s.approve}
                            disabled={!x.canDecide}
                            title={
                              x.canDecide
                                ? "So‘rovni tasdiqlash"
                                : (x.note ??
                                  "Mustaqil vakolatli tasdiqlovchi kerak")
                            }
                            onClick={() =>
                              x.kind === "KPI"
                                ? (setTab("kpi"), setCycle(x.id))
                                : setDialog({ item: x, action: "APPROVE" })
                            }
                          >
                            <Check size={11} />
                            Tasdiqlash
                          </button>
                          <button
                            className={s.reject}
                            disabled={!x.canDecide}
                            aria-label={x.title + " — rad etish"}
                            onClick={() =>
                              setDialog({ item: x, action: "REJECT" })
                            }
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!d?.items.length && <Empty />}
          </section>
          <p className={s.notice}>
            Ikki kishilik tasdiq va muhim qarorlar autentifikator bilan
            tasdiqlanadi. Rad etish yoki qaytarish sababi so‘rovchiga va tarixga
            yoziladi.
          </p>
        </>
      )}
      {d && (history || tab !== "kpi") && (
        <div className={s.pager}>
          <span>{page}-sahifa</span>
          <button
            aria-label="Oldingi sahifa"
            disabled={page <= 1}
            onClick={() => setPage((v) => v - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            aria-label="Keyingi sahifa"
            disabled={!d.hasNext}
            onClick={() => setPage((v) => v + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
      {dialog && (
        <DecisionDialog
          item={dialog.item}
          initial={dialog.action}
          close={() => setDialog(null)}
          changed={() => {
            setDialog(null);
            setNotice("Qaror saqlandi.");
            refresh((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
