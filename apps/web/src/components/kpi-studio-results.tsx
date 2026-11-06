"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { post, errorMessage, shortDate } from "@/lib/staff-hub";
import { staffDownload, staffTypes } from "@/lib/staff-directory";
import {
  kpi,
  KpiRanking,
  KpiFinal,
  KpiCycle,
  KpiComputed,
  kpiFormat,
  kpiLevelNames,
} from "@/lib/kpi-studio";
import { KpiAction, KpiStats, KpiPager } from "./kpi-studio-common";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
export function KpiResultsStudio({ personal = false }: { personal?: boolean }) {
  const [data, setData] = useState<KpiRanking | null>(null),
    [mine, setMine] = useState<{
      items: {
        id: string;
        score: number | null;
        level: string;
        publishedAt: string;
        voidedAt: string | null;
      }[];
      live: {
        cycleId: string;
        title: string;
        automatic: {
          key: string;
          name?: string;
          value: number | null;
          points: number | null;
          detail: string;
        }[];
        updatedAt: string | null;
      }[];
    } | null>(null),
    [cycles, setCycles] = useState<KpiCycle[]>([]),
    [cycleId, setCycleId] = useState(""),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [finalId, setFinalId] = useState(""),
    [tab, setTab] = useState("ranking"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [action, setAction] = useState<{
      title: string;
      description: string;
      act: (reason: string) => Promise<unknown>;
    } | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    setCycleId(p.get("cycleId") || "");
    setFinalId(p.get("finalId") || "");
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    setError("");
    if (personal) {
      api<typeof mine>(kpi + "/mine", { signal: abort.signal })
        .then((x) => {
          if (!abort.signal.aborted) setMine(x);
        })
        .catch((e) => {
          if (!abort.signal.aborted) setError(errorMessage(e));
        });
    } else {
      api<{ items: KpiCycle[] }>(kpi + "/cycles", { signal: abort.signal })
        .then((x) => {
          if (!abort.signal.aborted) setCycles(x.items);
        })
        .catch((e) => {
          if (!abort.signal.aborted) setError(errorMessage(e));
        });
      api<KpiRanking>(
        kpi +
          "/results?" +
          new URLSearchParams({
            page: String(page),
            q: search,
            ...(cycleId ? { cycleId } : {}),
          }),
        { signal: abort.signal },
      )
        .then((x) => {
          if (!abort.signal.aborted) setData(x);
        })
        .catch((e) => {
          if (!abort.signal.aborted) setError(errorMessage(e));
        });
    }
    return () => abort.abort();
  }, [personal, cycleId, page, search, revision]);
  async function download() {
    setBusy(true);
    setError("");
    try {
      await staffDownload(kpi + "/export", "kpi-reyting.xlsx", {
        format: "XLSX",
        ...(cycleId ? { cycleId } : {}),
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (finalId)
    return (
      <KpiFinalCard
        id={finalId}
        back={() => {
          setFinalId("");
          history.replaceState(null, "", location.pathname);
        }}
      />
    );
  const chosen = cycles.find((x) => x.id === cycleId) || data?.cycles[0],
    published = chosen?.publishedAt;
  return (
    <>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Xodimlar KPI › Natijalar</p>
          <h1>{personal ? "Mening KPI natijalarim" : "KPI natijalari"}</h1>
          <p className={s.help}>
            Yakuniy ball, chorak dinamikasi va mukofot tavsiyasi
          </p>
        </div>
        {!personal && (
          <div className={s.actions}>
            <Link href="/dashboard/kpi/archive">Oylik arxiv</Link>
            <button
              disabled={busy || !data?.total}
              onClick={() => void download()}
            >
              Reyting · Excel
            </button>
          </div>
        )}
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {personal ? (
        <>
          {!mine ? (
            <p role="status">Yuklanmoqda…</p>
          ) : (
            <>
              <section className={s.card + " " + s.stack}>
                <h2>E’lon qilingan natijalar</h2>
                {mine.items.map((x) => (
                  <div className={s.between} key={x.id}>
                    <div>
                      <strong>
                        {shortDate(x.publishedAt)} · {kpiFormat(x.score)} / 100
                      </strong>
                      <p className={s.help}>
                        {kpiLevelNames[x.level]}
                        {x.voidedAt ? " · Qayta ko‘rib chiqilmoqda" : ""}
                      </p>
                    </div>
                    <button onClick={() => setFinalId(x.id)}>
                      KPI kartasi →
                    </button>
                  </div>
                ))}
                {!mine.items.length && (
                  <p className={s.help}>
                    Direktor e’lon qilgandan keyin natija shu yerda ko‘rinadi.
                  </p>
                )}
              </section>
              {mine.live.map((x) => (
                <section className={s.card + " " + s.stack} key={x.cycleId}>
                  <h2>{x.title} · jonli oldindan ko‘rish</h2>
                  <p className={s.help}>
                    Avtomatik ko‘rsatkichlar · {shortDate(x.updatedAt)} ·
                    yakuniy natija tasdiqlangach e’lon qilinadi.
                  </p>
                  {x.automatic.map((v) => (
                    <div className={s.between} key={v.key}>
                      <div>
                        <strong>{v.name || "Avtomatik mezon"}</strong>
                        <p className={s.help}>{v.detail}</p>
                      </div>
                      <span>
                        {kpiFormat(v.value)} · {kpiFormat(v.points)} ball
                      </span>
                    </div>
                  ))}
                </section>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          {chosen?.stage === "CLOSED" && !published && (
            <section className={s.warning + " " + s.card + " " + s.between}>
              <p>
                {chosen.title} natijalari tasdiqlangan. Xodimlarga hali e’lon
                qilinmagan.
              </p>
              {data?.access.director && (
                <button
                  className={s.primary}
                  onClick={() =>
                    setAction({
                      title: "Natijalarni e’lon qilish",
                      description:
                        "Har bir xodim faqat o‘z natijasini ko‘radi. E’tiroz bildirish uchun 5 kun beriladi.",
                      act: (reason) =>
                        api(
                          kpi + "/cycles/" + chosen.id + "/stage",
                          post({
                            action: "PUBLISH",
                            version: chosen.version,
                            reason,
                          }),
                        ),
                    })
                  }
                >
                  E’lon qilish
                </button>
              )}
            </section>
          )}
          <KpiStats
            items={[
              { label: "Baholangan", value: data?.summary.evaluated ?? 0 },
              {
                label: "O‘rtacha KPI",
                value: kpiFormat(data?.summary.average),
              },
              {
                label: "A’lo",
                value: data?.summary.excellent ?? 0,
                tone: "green",
              },
              { label: "Past", value: data?.summary.low ?? 0, tone: "red" },
              {
                label: "Mukofotga tavsiya",
                value: data?.summary.recommended ?? 0,
                tone: "yellow",
              },
            ]}
          />
          <section className={s.card + " " + s.stack}>
            <div className={s.between}>
              <div className={c.segments}>
                {[
                  ["ranking", "Reyting"],
                  ["analysis", "Tahlil va mukofot"],
                ].map(([key, name]) => (
                  <button
                    key={key}
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <select
                aria-label="Natijalar sikli"
                value={cycleId}
                onChange={(e) => {
                  setCycleId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Oxirgi chorak · barcha shablonlar</option>
                {cycles.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            </div>
            {tab === "ranking" ? (
              <>
                <form
                  className={c.toolbar}
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSearch(q);
                    setPage(1);
                  }}
                >
                  <input
                    aria-label="Natijalarda xodimni qidirish"
                    maxLength={100}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Xodim bo‘yicha qidirish…"
                  />
                  <button>Qidirish</button>
                </form>
                <div className={s.tableWrap}>
                  <table className={s.table + " " + c.rankingTable}>
                    <thead>
                      <tr>
                        <th>O‘rin</th>
                        <th>Xodim</th>
                        <th>KPI</th>
                        <th>O‘zgarish</th>
                        <th>Daraja</th>
                        <th>Guruhlar</th>
                        <th>Amal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data?.items.map((x) => (
                        <tr key={x.id}>
                          <td>{x.rank ?? "—"}</td>
                          <td>
                            <strong>{x.person.name}</strong>
                            <small className={c.smallLabel}>
                              {x.person.employeeNo} ·{" "}
                              {staffTypes[
                                x.person.staffType as keyof typeof staffTypes
                              ] || x.person.staffType}
                            </small>
                          </td>
                          <td className={c.ratingNumber}>
                            {kpiFormat(x.score)}
                          </td>
                          <td>
                            {x.change === null || x.change === undefined
                              ? "—"
                              : (x.change >= 0 ? "▲ " : "▼ ") +
                                kpiFormat(Math.abs(x.change))}
                          </td>
                          <td>
                            <span
                              className={s.tag + " " + c.scoreColor}
                              data-level={x.level}
                            >
                              {kpiLevelNames[x.level]}
                            </span>
                          </td>
                          <td>
                            <div className={c.groupMini}>
                              {x.groups
                                .filter((g) => g.max > 0)
                                .map((g) => (
                                  <i
                                    key={g.key}
                                    style={{
                                      height: Math.max(
                                        2,
                                        (g.points / g.max) * 24,
                                      ),
                                      background: g.color,
                                    }}
                                    title={
                                      g.name +
                                      ": " +
                                      kpiFormat(g.points) +
                                      " / " +
                                      g.max
                                    }
                                  />
                                ))}
                            </div>
                          </td>
                          <td>
                            <button onClick={() => setFinalId(x.id)}>
                              Ochish →
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data && !data.total && (
                  <p className={s.empty}>
                    Yakunlangan KPI natijasi yo‘q. Baholash siklini yakunlang.
                  </p>
                )}
                {data && (
                  <KpiPager
                    page={page}
                    pages={data.pages}
                    total={data.total}
                    onPage={setPage}
                  />
                )}
                <p className={s.help}>
                  Aniq ball va o‘rin vakolatli rahbarlargagina ko‘rinadi. Xodim
                  o‘z natijasini e’lon qilingandan keyin ko‘radi.
                </p>
              </>
            ) : (
              data && (
                <>
                  <div className={c.analyticsGrid}>
                    <section className={s.card + " " + s.stack}>
                      <h2>KPI taqsimoti</h2>
                      <div className={c.chartBars}>
                        {data.analysis.histogram.map((b) => (
                          <div className={c.chartBar} key={b.from}>
                            <strong>{b.count}</strong>
                            <i
                              style={{
                                height: Math.max(
                                  3,
                                  (b.count /
                                    Math.max(
                                      1,
                                      ...data.analysis.histogram.map(
                                        (x) => x.count,
                                      ),
                                    )) *
                                    110,
                                ),
                              }}
                            />
                            <small>
                              {b.from}–{Math.min(100, b.to - 1)}
                            </small>
                          </div>
                        ))}
                      </div>
                    </section>
                    <section className={s.card + " " + s.stack}>
                      <h2>Fanlar bo‘yicha o‘rtacha</h2>
                      {data.analysis.bySubject.map((x) => (
                        <div className={s.between} key={x.id}>
                          <span>
                            {x.name} · {x.count} xodim
                          </span>
                          <strong>{kpiFormat(x.value)}</strong>
                        </div>
                      ))}
                      {!data.analysis.bySubject.length && (
                        <p className={s.help}>Natija yo‘q.</p>
                      )}
                    </section>
                    <section className={s.card + " " + s.stack}>
                      <h2>Rivojlantirish yo‘nalishi</h2>
                      {data.analysis.lowest ? (
                        <>
                          <strong>
                            {data.analysis.lowest.name} ·{" "}
                            {kpiFormat(data.analysis.lowest.value)}%
                          </strong>
                          <p className={s.help}>
                            Shu guruh mezonlari va dalillarini ko‘rib, jamoaga
                            kerakli yordamni belgilang.
                          </p>
                        </>
                      ) : (
                        <p className={s.help}>Natijalar kutilmoqda.</p>
                      )}
                      {data.analysis.byType.map((x) => (
                        <div className={s.between} key={x.name}>
                          <span>
                            {staffTypes[x.name as keyof typeof staffTypes] ||
                              x.name}
                          </span>
                          <strong>{kpiFormat(x.value)}</strong>
                        </div>
                      ))}
                    </section>
                    <section className={s.card + " " + s.stack}>
                      <h2>Mukofot tavsiyasi</h2>
                      <p>{data.payroll.count} xodim tavsiya qilingan</p>
                      <p className={s.help}>
                        {data.payroll.note} Foizlar tasdiqlangan shablon
                        darajalaridan olinadi, har bir xodim kartasida
                        ko‘rinadi.
                      </p>
                      <p className={s.help}>
                        To‘lov alohida moliyaviy qaror bilan amalga oshiriladi.
                      </p>
                      {data.access.director && chosen && (
                        <button
                          className={s.primary}
                          disabled={chosen.stage !== "CLOSED" || !published}
                          onClick={() =>
                            setAction({
                              title: "Moliyaga yuborish",
                              description:
                                "Faqat mukofot foizi bo‘yicha tavsiya yaratiladi. Buxgalter alohida ko‘rib chiqadi.",
                              act: (reason) =>
                                api(
                                  kpi + "/cycles/" + chosen.id + "/payroll",
                                  post({
                                    requestKey: crypto.randomUUID(),
                                    reason,
                                  }),
                                ),
                            })
                          }
                        >
                          Moliyaga yuborish
                        </button>
                      )}
                      <Link href="/dashboard/finance/kpi-bonuses">
                        Moliya · KPI tavsiyalari →
                      </Link>
                    </section>
                  </div>
                </>
              )
            )}
          </section>
        </>
      )}
      {action && (
        <KpiAction
          {...action}
          close={() => setAction(null)}
          done={() => {
            setAction(null);
            refresh((x) => x + 1);
          }}
        />
      )}
      {data?.access.director && <KpiAppeals />}
    </>
  );
}
function KpiAppeals() {
  const [items, setItems] = useState<
      {
        id: string;
        finalId: string;
        body: string;
        status: string;
        response: string;
        version: number;
      }[]
    >([]),
    [revision, refresh] = useState(0),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<(typeof items)[number] | null>(null);
  useEffect(() => {
    const a = new AbortController();
    api<{ items: typeof items }>(kpi + "/appeals", { signal: a.signal })
      .then((x) => setItems(x.items))
      .catch((e) => {
        if (!a.signal.aborted) setError(errorMessage(e));
      });
    return () => a.abort();
  }, [revision]);
  return (
    <>
      <details className={s.card}>
        <summary>
          E’tirozlar · {items.filter((x) => x.status === "OPEN").length} ochiq
        </summary>
        {error && <p className={s.error}>{error}</p>}
        {items.map((x) => (
          <div className={s.between + " " + c.ratingComment} key={x.id}>
            <div>
              <Link href={"/dashboard/kpi/results?finalId=" + x.finalId}>
                Xodim KPI kartasi →
              </Link>
              <p>{x.body}</p>
              {x.response && <p className={s.help}>{x.response}</p>}
            </div>
            {x.status === "OPEN" && (
              <button onClick={() => setSelected(x)}>Javob berish</button>
            )}
          </div>
        ))}
      </details>
      {selected && (
        <KpiAction
          title="E’tirozga javob"
          description={selected.body}
          label="Javobni saqlash"
          act={(reason) =>
            api(
              kpi + "/appeals/" + selected.id,
              post({ version: selected.version, reason }),
            )
          }
          close={() => setSelected(null)}
          done={() => {
            setSelected(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
export function KpiFinalCard({ id, back }: { id: string; back: () => void }) {
  const [data, setData] = useState<KpiFinal | null>(null),
    [error, setError] = useState(""),
    [revision, refresh] = useState(0),
    [appeal, setAppeal] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const a = new AbortController();
    setData(null);
    api<KpiFinal>(kpi + "/finals/" + id, { signal: a.signal })
      .then(setData)
      .catch((e) => {
        if (!a.signal.aborted) setError(errorMessage(e));
      });
    return () => a.abort();
  }, [id, revision]);
  async function pdf() {
    if (!data) return;
    setBusy(true);
    try {
      await staffDownload(kpi + "/export", "kpi-varaqasi.pdf", {
        format: "PDF",
        cycleId: data.cycleId,
        staffId: data.staffId,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const x = data?.snapshot;
  return (
    <>
      <div className={s.between}>
        <button onClick={back}>‹ Natijalarga qaytish</button>
        <button disabled={!data || busy} onClick={() => void pdf()}>
          KPI varaqasi · PDF
        </button>
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!x ? (
        <p role="status">Yuklanmoqda…</p>
      ) : (
        <>
          {data?.voidedAt && (
            <p className={s.warning + " " + s.card}>
              Bu natija qayta ko‘rib chiqilmoqda: {data.voidReason}
            </p>
          )}
          <section className={s.card + " " + c.scoreHeader}>
            <div
              className={c.circleScore}
              style={{
                background:
                  "conic-gradient(#17764e " + (x.score || 0) + "%, #e8edf5 0)",
              }}
            >
              <div>
                <strong>{kpiFormat(x.score)}</strong>
                <small>/ 100</small>
              </div>
            </div>
            <div>
              <h1>{x.person.name}</h1>
              <p className={s.help}>
                {x.person.employeeNo} ·{" "}
                {staffTypes[x.person.staffType as keyof typeof staffTypes] ||
                  x.person.staffType}
              </p>
              <div className={s.row}>
                <span
                  className={s.tag + " " + c.scoreColor}
                  data-level={x.level}
                >
                  {kpiLevelNames[x.level]}
                </span>
                <span>Qo‘shimcha yutuq: +{kpiFormat(x.bonus)}</span>
              </div>
              <p className={s.help}>
                {x.eligibility.reason}
                {x.bonusReason ? " " + x.bonusReason : ""}
              </p>
            </div>
          </section>
          <div className={c.cycleLayout}>
            <div className={s.stack}>
              <section className={s.card + " " + s.stack}>
                <h2>Guruhlar bo‘yicha ball</h2>
                {x.groups
                  .filter((g) => g.max > 0)
                  .map((g) => (
                    <div key={g.key}>
                      <div className={s.between}>
                        <span>{g.name}</span>
                        <strong>
                          {kpiFormat(g.points)} / {g.max}
                        </strong>
                      </div>
                      <div className={c.progressTrack}>
                        <i
                          style={{
                            width: (g.points / g.max) * 100 + "%",
                            background: g.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
              </section>
              <section className={s.card + " " + s.stack}>
                <h2>Mezonlar va izohlar</h2>
                {x.measures.map((m) => (
                  <details className={c.group} key={m.key}>
                    <summary>
                      <span>{m.name}</span>
                      <small>
                        {m.excluded
                          ? "Hisobdan chiqarilgan"
                          : !m.applicable
                            ? "Qo‘llanmaydi"
                            : kpiFormat(m.points) + " / " + m.weight}
                      </small>
                    </summary>
                    <div className={s.stack} style={{ padding: 10 }}>
                      <p className={s.help}>
                        Haqiqiy: {kpiFormat(m.value)} · Maqsad: {m.target}.{" "}
                        {m.detail}
                      </p>
                      {m.months.map((v) => (
                        <div className={s.between} key={v.month}>
                          <span>{v.month}</span>
                          <span>{kpiFormat(v.value)}</span>
                        </div>
                      ))}
                      {m.resolution && (
                        <p className={c.scopeNote}>{m.resolution.reason}</p>
                      )}
                      {m.ratings.map((v) => (
                        <div className={c.ratingComment} key={v.evaluatorId}>
                          <strong>
                            {v.name} · {kpiFormat(v.points)} ball
                          </strong>
                          <p>{v.comment || "Izoh kiritilmagan."}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </section>
            </div>
            <aside className={s.stack}>
              <section className={s.card + " " + s.stack}>
                <h2>Choraklar dinamikasi</h2>
                <div className={c.trendBars}>
                  {data?.history.map((v) => (
                    <button
                      key={v.id}
                      style={{ height: Math.max(34, v.score || 0) + 40 }}
                      title={shortDate(v.createdAt)}
                      onClick={() =>
                        location.assign(
                          "/dashboard/kpi/results?finalId=" + v.id,
                        )
                      }
                    >
                      {kpiFormat(v.score)}
                      <small>{shortDate(v.createdAt)}</small>
                    </button>
                  ))}
                </div>
              </section>
              <section className={s.card + " " + s.stack}>
                <h2>Kuchli va rivojlantiriladigan jihatlar</h2>
                {[...x.groups]
                  .filter((g) => g.max > 0)
                  .sort((a, b) => b.points / b.max - a.points / a.max)
                  .map((g) => (
                    <div className={s.between} key={g.key}>
                      <span>{g.name}</span>
                      <strong>{kpiFormat((g.points / g.max) * 100)}%</strong>
                    </div>
                  ))}
              </section>
              <section className={s.card + " " + s.stack}>
                <h2>Mukofot tavsiyasi · {x.bonusPercent}%</h2>
                <p className={s.help}>
                  Shablon darajasiga ko‘ra tavsiya. Buxgalter qarori va alohida
                  to‘lov talab qilinadi.
                </p>
                {data?.canAppeal && (
                  <button onClick={() => setAppeal(true)}>
                    E’tiroz bildirish · 5 kun
                  </button>
                )}
                {data?.appeal && (
                  <div className={c.scopeNote}>
                    <strong>
                      {data.appeal.status === "OPEN"
                        ? "E’tiroz ko‘rib chiqilmoqda"
                        : "Javob berilgan"}
                    </strong>
                    <p>{data.appeal.body}</p>
                    {data.appeal.response && <p>{data.appeal.response}</p>}
                  </div>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
      {appeal && (
        <KpiAction
          title="E’tiroz bildirish"
          description="Sabab va dalilingizni yozing. E’tiroz direktorga boradi."
          label="Yuborish"
          act={(body) =>
            api(kpi + "/finals/" + id + "/appeals", post({ body }))
          }
          close={() => setAppeal(false)}
          done={() => {
            setAppeal(false);
            refresh((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
export function KpiPayroll() {
  const [items, setItems] = useState<
      {
        id: string;
        title: string;
        revision: number;
        status: string;
        valid: boolean;
        version: number;
        reason: string;
        decisionReason: string;
        items: {
          staffId: string;
          name: string;
          employeeNo: string;
          percent: number;
          amount: null;
        }[];
      }[]
    >([]),
    [error, setError] = useState(""),
    [revision, refresh] = useState(0),
    [action, setAction] = useState<{
      id: string;
      version: number;
      status: string;
    } | null>(null);
  useEffect(() => {
    const a = new AbortController();
    api<{ items: typeof items }>(kpi + "/payroll", { signal: a.signal })
      .then((x) => setItems(x.items))
      .catch((e) => {
        if (!a.signal.aborted) setError(errorMessage(e));
      });
    return () => a.abort();
  }, [revision]);
  return (
    <div className={s.root + " " + c.root}>
      <header className={s.heading}>
        <div>
          <p className={s.muted}>Moliya › KPI mukofotlari</p>
          <h1>KPI mukofot tavsiyalari</h1>
          <p className={s.help}>
            Foiz bo‘yicha tavsiya; bu sahifadagi qaror pul o‘tkazmaydi.
          </p>
        </div>
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {items.map((x) => (
        <section className={s.card + " " + s.stack} key={x.id}>
          <div className={s.between}>
            <h2>
              {x.title} · {x.revision}-yakun
            </h2>
            <span className={s.tag}>
              {
                (
                  {
                    PROPOSED: "Ko‘rib chiqilmoqda",
                    ACCEPTED: "Ma’qullangan",
                    REJECTED: "Rad etilgan",
                    WITHDRAWN: "Qaytarib olingan",
                  } as Record<string, string>
                )[x.status]
              }
            </span>
          </div>
          <p className={s.help}>
            {x.reason}
            {x.decisionReason ? " · " + x.decisionReason : ""}
          </p>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Xodim</th>
                  <th>Kod</th>
                  <th>Tavsiya</th>
                  <th>Summa</th>
                </tr>
              </thead>
              <tbody>
                {x.items.map((p) => (
                  <tr key={p.staffId}>
                    <td>{p.name}</td>
                    <td>{p.employeeNo}</td>
                    <td>+{p.percent}%</td>
                    <td>Ish haqi stavkasi kutilmoqda</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {x.status === "PROPOSED" && x.valid && (
            <div className={s.actions}>
              <button
                onClick={() =>
                  setAction({
                    id: x.id,
                    version: x.version,
                    status: "REJECTED",
                  })
                }
              >
                Rad etish
              </button>
              <button
                className={s.primary}
                onClick={() =>
                  setAction({
                    id: x.id,
                    version: x.version,
                    status: "ACCEPTED",
                  })
                }
              >
                Tavsiyani ma’qullash
              </button>
            </div>
          )}
        </section>
      ))}
      {!items.length && !error && (
        <p className={s.card}>Hali tavsiya yuborilmagan.</p>
      )}
      {action && (
        <KpiAction
          title="Mukofot tavsiyasi bo‘yicha qaror"
          description="Qaror auditga yoziladi. KPI o‘z-o‘zidan pul to‘lamaydi."
          act={(reason) =>
            api(
              kpi + "/payroll/" + action.id,
              post({ ...action, id: undefined, reason }),
            )
          }
          close={() => setAction(null)}
          done={() => {
            setAction(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
