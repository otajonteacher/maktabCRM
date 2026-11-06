"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { post, errorMessage, shortDate } from "@/lib/staff-hub";
import { staffDownload, staffTypes } from "@/lib/staff-directory";
import {
  kpi,
  KpiRanking,
  KpiMeta,
  KpiEstimate,
  KpiRate,
  KpiResultCycle,
  kpiFormat,
  kpiMoney,
  kpiLevelNames,
} from "@/lib/kpi-studio";
import { KpiAction } from "./kpi-studio-common";
import { KpiFinalCard, KpiChange } from "./kpi-results-card";
import { KpiResultsAnalysis, KpiEstimateDialog } from "./kpi-results-analysis";
import s from "./staff-hub.module.css";
import c from "./kpi-studio.module.css";
import r from "./kpi-results.module.css";
export { KpiFinalCard } from "./kpi-results-card";
type Mine = {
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
};
export function KpiResultsStudio({
  personal = false,
  meta,
}: {
  personal?: boolean;
  meta?: KpiMeta;
}) {
  const [data, setData] = useState<KpiRanking | null>(null),
    [mine, setMine] = useState<Mine | null>(null),
    [termId, setTermId] = useState(""),
    [cycleId, setCycleId] = useState(""),
    [staffType, setStaffType] = useState(
      meta?.staffCounts.some((v) => v.staffType === "TEACHER" && v.count > 0)
        ? "TEACHER"
        : "",
    ),
    [subjectId, setSubjectId] = useState(""),
    [level, setLevel] = useState(""),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [finalId, setFinalId] = useState(""),
    [tab, setTab] = useState("ranking"),
    [hydrated, setHydrated] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [estimator, setEstimator] = useState(false),
    [estimate, setEstimate] = useState<KpiEstimate | null>(null),
    [rates, setRates] = useState<KpiRate[]>([]),
    [action, setAction] = useState<{
      title: string;
      description: string;
      act: (reason: string) => Promise<unknown>;
    } | null>(null);
  useEffect(() => {
    const read = () => {
      const p = new URLSearchParams(location.search);
      setTermId(p.get("termId") || "");
      setCycleId(p.get("cycleId") || "");
      if (p.has("staffType")) setStaffType(p.get("staffType") || "");
      setSubjectId(p.get("subjectId") || "");
      setLevel(p.get("level") || "");
      setQ(p.get("q") || "");
      setSearch(p.get("q") || "");
      setPage(Math.max(1, Math.min(10000, Number(p.get("page")) || 1)));
      setFinalId(p.get("finalId") || "");
      setHydrated(true);
      setTab(p.get("tab") === "analysis" ? "analysis" : "ranking");
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  useEffect(() => {
    const a = new AbortController();
    setLoading(true);
    setError("");
    if (personal) {
      api<Mine>(kpi + "/mine", { signal: a.signal })
        .then((x) => {
          if (!a.signal.aborted) setMine(x);
        })
        .catch((e) => {
          if (!a.signal.aborted) setError(errorMessage(e));
        })
        .finally(() => {
          if (!a.signal.aborted) setLoading(false);
        });
    } else {
      api<KpiRanking>(
        kpi +
          "/results?" +
          new URLSearchParams({
            page: String(page),
            ...(termId ? { termId } : {}),
            ...(cycleId ? { cycleId } : {}),
            ...(staffType ? { staffType } : {}),
            ...(subjectId ? { subjectId } : {}),
            ...(level ? { level } : {}),
            ...(search ? { q: search } : {}),
          }),
        { signal: a.signal },
      )
        .then((x) => {
          if (!a.signal.aborted) setData(x);
        })
        .catch((e) => {
          if (!a.signal.aborted) {
            setData(null);
            setError(errorMessage(e));
          }
        })
        .finally(() => {
          if (!a.signal.aborted) setLoading(false);
        });
    }
    return () => a.abort();
  }, [
    personal,
    termId,
    cycleId,
    staffType,
    subjectId,
    level,
    search,
    page,
    revision,
  ]);
  useEffect(() => {
    setEstimate(null);
    setRates([]);
    setNotice("");
  }, [termId, cycleId, staffType, subjectId, level, search]);
  useEffect(() => {
    if (!hydrated || personal) return;
    const p = new URLSearchParams(location.search);
    for (const [key, value] of Object.entries({
      termId,
      cycleId,
      staffType,
      subjectId,
      level,
      q: search,
      page: page > 1 ? String(page) : "",
    })) {
      if (value || key === "staffType") p.set(key, value);
      else p.delete(key);
    }
    history.replaceState(
      history.state,
      "",
      location.pathname + (p.size ? "?" + p : ""),
    );
  }, [
    hydrated,
    personal,
    termId,
    cycleId,
    staffType,
    subjectId,
    level,
    search,
    page,
  ]);
  function url(next: { finalId?: string; tab?: string }) {
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    history.pushState(null, "", location.pathname + (p.size ? "?" + p : ""));
  }
  function openFinal(id: string) {
    setFinalId(id);
    url({ finalId: id });
  }
  function changeTab(value: string) {
    setTab(value);
    url({ tab: value === "analysis" ? "analysis" : "" });
  }
  const chosen = data?.cycles[0],
    unpublished =
      data?.cycles.filter(
        (v) => v.stage === "CLOSED" && !v.publishedAt && v.hasResults,
      ) || [],
    publishTarget = unpublished[0],
    settings = data?.policies[0]?.settings,
    canEstimate =
      !!data &&
      data.cycles.length === 1 &&
      chosen?.stage === "CLOSED" &&
      !subjectId &&
      !level &&
      !search &&
      (!staffType || chosen.policy.staffTypes.every((t) => t === staffType)),
    canPropose =
      !!chosen?.canPropose &&
      !chosen.advice &&
      canEstimate &&
      !!estimate &&
      estimate.missing === 0;
  function publish(cycle: KpiResultCycle) {
    setAction({
      title: "Natijalarni e’lon qilish",
      description:
        cycle.title +
        " · " +
        cycle.policy.name +
        ". Xodim faqat o‘z natijasini ko‘radi, e’tiroz uchun 5 kun beriladi.",
      act: (reason) =>
        api(
          kpi + "/cycles/" + cycle.id + "/stage",
          post({ version: cycle.version, action: "PUBLISH", reason }),
        ),
    });
  }
  function propose() {
    if (!chosen) return;
    setAction({
      title: "Mukofotni Moliyaga yuborish",
      description:
        chosen.title +
        " · " +
        chosen.policy.name +
        ". " +
        (estimate?.total
          ? "Taxminiy summa " + kpiMoney(estimate.total) + ". "
          : "Stavka kiritilmagan: foiz bo‘yicha tavsiya yuboriladi. ") +
        "To‘lovni buxgalter alohida tasdiqlaydi.",
      act: (reason) =>
        api(
          kpi + "/cycles/" + chosen.id + "/payroll",
          post({
            requestKey: crypto.randomUUID(),
            revision: chosen.revision,
            rates,
            reason,
          }),
        ),
    });
  }
  async function download() {
    setBusy(true);
    setError("");
    try {
      await staffDownload(kpi + "/export", "kpi-reyting.xlsx", {
        format: "XLSX",
        ...(termId
          ? { termId }
          : data?.period
            ? { termId: data.period.id }
            : {}),
        ...(cycleId ? { cycleId } : {}),
        ...(staffType ? { staffType } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(level ? { level } : {}),
        ...(search ? { q: search } : {}),
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (finalId)
    return (
      <div className={r.root}>
        <KpiFinalCard
          id={finalId}
          back={() => {
            setFinalId("");
            url({ finalId: "" });
          }}
          open={openFinal}
        />
      </div>
    );
  const period = data?.period,
    periodText = period?.name || "Chorak",
    filters = (
      <form
        className={r.filters}
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
          setPage(1);
        }}
      >
        <select
          aria-label="Natijalar choragi"
          value={termId || period?.id || ""}
          onChange={(e) => {
            setTermId(e.target.value);
            setCycleId("");
            setPage(1);
          }}
        >
          <option value="">Oxirgi chorak</option>
          {meta?.terms.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name} ·{" "}
              {meta.years.find((y) => y.id === t.academicYearId)?.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Xodim turi"
          value={staffType}
          onChange={(e) => {
            setStaffType(e.target.value);
            setCycleId("");
            setPage(1);
          }}
        >
          <option value="">Turi: hammasi</option>
          {Object.entries(staffTypes).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <select
          aria-label="KPI fani"
          value={subjectId}
          onChange={(e) => {
            setSubjectId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Fan</option>
          {meta?.subjects.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <select
          aria-label="KPI darajasi"
          value={level}
          onChange={(e) => {
            setLevel(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Daraja</option>
          {Object.entries(kpiLevelNames).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <input
          aria-label="KPI natijalarida xodim qidirish"
          maxLength={100}
          placeholder="Xodim qidirish…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button>Qidirish</button>
        {!!cycleId && (
          <button type="button" onClick={() => setCycleId("")}>
            Barcha shablonlar
          </button>
        )}
      </form>
    );
  return (
    <div className={r.root}>
      <header className={s.heading}>
        <div>
          <div className={r.breadcrumb}>
            <span>Xodimlar KPI ›</span>
            {tab === "analysis" ? (
              <>
                <button onClick={() => changeTab("ranking")}>Natijalar</button>
                <span>› Tahlil</span>
              </>
            ) : (
              <span>Natijalar</span>
            )}
          </div>
          <h1>
            {personal
              ? "Mening KPI natijalarim"
              : tab === "analysis"
                ? "KPI tahlili"
                : "Natijalar"}
          </h1>
          <p className={s.help}>
            {personal
              ? "Chorak natijalari va shaxsiy KPI kartasi"
              : periodText +
                (tab === "analysis"
                  ? " · maktab bo‘yicha tahlil va mukofot jadvali"
                  : " KPI natijalari, reyting va tahlil")}
          </p>
        </div>
        {!personal && (
          <div className={r.headerActions}>
            <button
              title="Filtrlangan reytingni Excelga eksport qilish"
              disabled={busy || loading || !data?.total}
              onClick={() => void download()}
            >
              {busy ? "Tayyorlanmoqda…" : "Eksport"}
            </button>
            {tab === "ranking" ? (
              <>
                <button onClick={() => changeTab("analysis")}>Tahlil</button>
                {data?.access.director && (
                  <button
                    className={s.primary}
                    disabled={!publishTarget || loading || busy}
                    onClick={() => publishTarget && publish(publishTarget)}
                  >
                    E’lon qilish
                  </button>
                )}
              </>
            ) : (
              <button
                className={s.primary}
                disabled={!canPropose || loading || busy}
                onClick={propose}
              >
                Mukofotni Moliyaga yuborish
              </button>
            )}
          </div>
        )}
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={s.notice} role="status">
          {notice}
        </p>
      )}
      {personal ? (
        <>
          <section className={s.card + " " + s.stack}>
            <h2>E’lon qilingan natijalar</h2>
            {loading && <p role="status">Yuklanmoqda…</p>}
            {mine?.items.map((x) => (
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
                <button onClick={() => openFinal(x.id)}>KPI kartasi →</button>
              </div>
            ))}
            {mine && !mine.items.length && (
              <p className={s.help}>
                Direktor e’lon qilgandan keyin natija shu yerda ko‘rinadi.
              </p>
            )}
          </section>
          {mine?.live.map((x) => (
            <section className={s.card + " " + s.stack} key={x.cycleId}>
              <h2>{x.title} · jonli oldindan ko‘rish</h2>
              <p className={s.help}>
                Avtomatik ko‘rsatkichlar · {shortDate(x.updatedAt)} · yakuniy
                natija tasdiqlangach e’lon qilinadi.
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
      ) : (
        <>
          {tab === "ranking" && (
            <>
              {unpublished.map((cycle) => (
                <section className={r.banner} key={cycle.id}>
                  <p>
                    {cycle.period.name} natijalari tasdiqlangan (
                    {shortDate(cycle.approvedAt).slice(0, 5)}). Xodimlarga hali
                    e’lon qilinmagan.
                    {unpublished.length > 1
                      ? " " + cycle.policy.name + "."
                      : ""}
                  </p>
                  {cycle.canPublish && (
                    <button disabled={loading} onClick={() => publish(cycle)}>
                      E’lon qilish →
                    </button>
                  )}
                </section>
              ))}
              <div className={r.stats}>
                {[
                  {
                    label: "Baholangan xodimlar",
                    value: data?.summary.evaluated ?? 0,
                  },
                  {
                    label: "O‘rtacha KPI",
                    value: kpiFormat(data?.summary.average),
                    tone: "blue",
                    help:
                      "oldingi chorak: " +
                      kpiFormat(data?.summary.previousAverage),
                  },
                  {
                    label:
                      "A’lo" +
                      (settings && data?.policies.length === 1
                        ? " (" + settings.excellent + " va yuqori)"
                        : ""),
                    value: data?.summary.excellent ?? 0,
                    tone: "green",
                  },
                  {
                    label:
                      "Past" +
                      (settings && data?.policies.length === 1
                        ? " (" + settings.satisfactory + " dan past)"
                        : ""),
                    value: data?.summary.low ?? 0,
                    tone: "red",
                  },
                  {
                    label: "Mukofotga tavsiya",
                    value: data?.summary.recommended ?? 0,
                    help: "Moliyaga yuboriladi",
                  },
                ].map((v) => (
                  <section
                    className={s.card + " " + r.stat}
                    data-tone={v.tone}
                    key={v.label}
                  >
                    <p>{v.label}</p>
                    <strong>{loading ? "…" : v.value}</strong>
                    {v.help && <small>{v.help}</small>}
                  </section>
                ))}
              </div>
            </>
          )}
          <section
            className={tab === "analysis" ? s.stack : s.card + " " + s.stack}
            aria-busy={loading}
          >
            {tab === "ranking" && filters}
            {tab === "analysis" && (subjectId || level || search) && (
              <div className={s.card + " " + s.between}>
                <p className={s.help}>
                  Tanlangan filtrlar:{" "}
                  {[
                    meta?.subjects.find((v) => v.id === subjectId)?.name,
                    level ? kpiLevelNames[level] : "",
                    search,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <button
                  onClick={() => {
                    setSubjectId("");
                    setLevel("");
                    setQ("");
                    setSearch("");
                  }}
                >
                  Filtrlarni tozalash
                </button>
              </div>
            )}
            {data && data.cycles.length > 1 && (
              <label className={r.toolbarNote}>
                Shablon bo‘yicha sikl
                <select
                  aria-label="Natijalar sikli"
                  value={cycleId}
                  onChange={(e) => {
                    setCycleId(e.target.value);
                    setSubjectId("");
                    setLevel("");
                    setQ("");
                    setSearch("");
                    setPage(1);
                  }}
                >
                  <option value="">Barchasi</option>
                  {data.cycles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title} · {v.policy.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {loading ? (
              <p className={r.empty} role="status">
                KPI natijalari yuklanmoqda…
              </p>
            ) : tab === "analysis" ? (
              data && (
                <KpiResultsAnalysis
                  data={data}
                  estimate={estimate}
                  onEstimate={() => setEstimator(true)}
                  canEstimate={canEstimate}
                />
              )
            ) : (
              <>
                <div className={s.tableWrap}>
                  <table className={s.table + " " + r.rankTable}>
                    <thead>
                      <tr>
                        <th>O‘rin</th>
                        <th>Xodim</th>
                        <th>Turi</th>
                        <th>KPI</th>
                        <th>O‘zgarish</th>
                        <th>Daraja</th>
                        <th>Guruhlar bo‘yicha</th>
                        <th aria-label="Amal" />
                      </tr>
                    </thead>
                    <tbody>
                      {data?.items.map((v) => (
                        <tr key={v.id}>
                          <td>
                            <strong>{v.rank ?? "—"}</strong>
                          </td>
                          <td>
                            <button
                              className={r.staffName}
                              onClick={() => openFinal(v.id)}
                            >
                              {v.person.name}
                            </button>
                            <small className={r.staffCode}>
                              {v.person.employeeNo}
                            </small>
                          </td>
                          <td>
                            {staffTypes[
                              v.person.staffType as keyof typeof staffTypes
                            ] || v.person.staffType}
                          </td>
                          <td>
                            <strong className={r.rankScore}>
                              {kpiFormat(v.score)}
                            </strong>
                          </td>
                          <td>
                            <KpiChange value={v.change} />
                          </td>
                          <td>
                            <span className={r.level} data-level={v.level}>
                              {kpiLevelNames[v.level]}
                            </span>
                          </td>
                          <td>
                            <div className={r.miniBars}>
                              {v.groups
                                .filter((g) => g.max > 0)
                                .map((g) => (
                                  <i
                                    key={g.key}
                                    style={{
                                      height: Math.max(
                                        3,
                                        (g.points / g.max) * 25,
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
                            <button
                              className={r.menuButton}
                              aria-label={
                                v.person.name + " KPI kartasini ochish"
                              }
                              onClick={() => openFinal(v.id)}
                            >
                              ···
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data && !data.total && (
                  <p className={r.empty}>
                    Filtrga mos yakunlangan KPI natijasi topilmadi.
                  </p>
                )}
                <div className={r.tableFooter}>
                  <div className={r.legend}>
                    {data?.legend.map((g) => (
                      <span key={g.key + ":" + g.name}>
                        <i style={{ background: g.color }} />
                        {g.name}
                      </span>
                    ))}
                  </div>
                  <div className={r.pager}>
                    <span>
                      {data?.total
                        ? (page - 1) * 25 +
                          1 +
                          "–" +
                          Math.min(page * 25, data.total)
                        : "0"}{" "}
                      / {data?.total ?? 0}
                    </span>
                    <button
                      aria-label="Oldingi natijalar sahifasi"
                      disabled={page <= 1}
                      onClick={() => setPage((v) => v - 1)}
                    >
                      ‹
                    </button>
                    <button
                      aria-label="Keyingi natijalar sahifasi"
                      disabled={!data || page >= data.pages}
                      onClick={() => setPage((v) => v + 1)}
                    >
                      ›
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
          {tab === "ranking" && (
            <p className={r.privacy}>
              Reyting faqat ruxsati bor rahbarlarga ko‘rinadi. Xodim e’londan
              keyin faqat o‘z natijasi va darajasini ko‘radi, boshqalarning
              balli va o‘rnini ko‘rmaydi.
            </p>
          )}
          <div>
            <Link href="/dashboard/kpi/archive" className={s.help}>
              Oylik KPI arxivi →
            </Link>
          </div>
          {data?.access.director && <KpiAppeals />}
        </>
      )}
      {action && (
        <KpiAction
          {...action}
          close={() => setAction(null)}
          done={() => {
            setAction(null);
            setNotice("Amal bajarildi.");
            refresh((v) => v + 1);
          }}
        />
      )}
      {estimator && chosen && (
        <KpiEstimateDialog
          cycleId={chosen.id}
          initialRates={rates}
          close={() => setEstimator(false)}
          applied={(value, newRates) => {
            setEstimate(value);
            setRates(newRates);
            setEstimator(false);
            setNotice(
              "Taxminiy mukofot hisoblandi. Moliyaga yuborish uchun alohida tasdiqlang.",
            );
          }}
        />
      )}
    </div>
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
          amount: string | null;
          monthlySalary?: string | null;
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
                  <th>Oylik stavka</th>
                  <th>Tavsiya</th>
                  <th>Summa</th>
                </tr>
              </thead>
              <tbody>
                {x.items.map((p) => (
                  <tr key={p.staffId}>
                    <td>{p.name}</td>
                    <td>{p.employeeNo}</td>
                    <td>{kpiMoney(p.monthlySalary)}</td>
                    <td>+{p.percent}%</td>
                    <td>
                      {p.amount === null
                        ? "Stavka kiritilmagan"
                        : kpiMoney(p.amount)}
                    </td>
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
