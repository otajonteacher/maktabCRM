"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { post, errorMessage, shortDate } from "@/lib/staff-hub";
import { staffDownload } from "@/lib/staff-directory";
import { kpi, KpiFinal, kpiFormat, kpiLevelNames } from "@/lib/kpi-studio";
import { KpiAction } from "./kpi-studio-common";
import s from "./staff-hub.module.css";
import r from "./kpi-results.module.css";
export function KpiChange({
  value,
  suffix = "",
}: {
  value: number | null | undefined;
  suffix?: string;
}) {
  return value === null || value === undefined ? (
    <span className={s.help}>—</span>
  ) : (
    <span className={r.change} data-up={value >= 0}>
      {value >= 0 ? "▲" : "▼"} {kpiFormat(Math.abs(value))}
      {suffix ? " " + suffix : ""}
    </span>
  );
}
export function KpiFinalCard({
  id,
  back,
  open,
}: {
  id: string;
  back: () => void;
  open?: (id: string) => void;
}) {
  const [data, setData] = useState<KpiFinal | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [revision, refresh] = useState(0),
    [appeal, setAppeal] = useState(false),
    [group, setGroup] = useState("");
  useEffect(() => {
    const a = new AbortController();
    setError("");
    setData(null);
    api<KpiFinal>(kpi + "/finals/" + id, { signal: a.signal })
      .then((x) => {
        if (!a.signal.aborted) {
          setData(x);
          setGroup(x.snapshot.groups.find((g) => g.max > 0)?.key || "");
        }
      })
      .catch((e) => {
        if (!a.signal.aborted) setError(errorMessage(e));
      });
    return () => a.abort();
  }, [id, revision]);
  async function download() {
    if (!data || data.id !== id) return;
    setBusy(true);
    setError("");
    try {
      await staffDownload(kpi + "/export", "xodim-kpi-varaqasi.pdf", {
        format: "PDF",
        finalId: data.id,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const x = data?.id === id ? data.snapshot : undefined,
    selected = x?.groups.find((g) => g.key === group),
    measures = x?.measures.filter((m) => m.groupKey === group) || [],
    groups = x?.groups.filter((g) => g.max > 0) || [],
    comments = new Map<string, { name: string; items: string[] }>();
  for (const m of x?.measures || [])
    for (const v of m.ratings) {
      if (!v.comment) continue;
      const old = comments.get(v.evaluatorId) || { name: v.name, items: [] };
      old.items.push(m.name + ": " + v.comment);
      comments.set(v.evaluatorId, old);
    }
  const period = data?.period,
    caption = period
      ? period.name +
        " · " +
        period.yearName +
        (data?.policy
          ? " · " + data.policy.name + " (" + data.policy.revision + "-versiya)"
          : "")
      : "Tasdiqlangan chorak natijasi",
    history = data?.history.slice(-5) || [],
    status =
      (
        {
          PROPOSED: "Moliyaga yuborilgan, buxgalter tasdig‘ini kutmoqda.",
          ACCEPTED: "Mukofot tavsiyasi buxgalter tomonidan ma’qullangan.",
          REJECTED: "Mukofot tavsiyasi qayta ko‘rib chiqish uchun rad etilgan.",
          WITHDRAWN: "Natija qayta ochilgani uchun tavsiya qaytarib olingan.",
        } as Record<string, string>
      )[data?.recommendationStatus || ""] ||
      "Mukofot tavsiyasi hali Moliyaga yuborilmagan.";
  return (
    <>
      <header className={s.heading}>
        <div>
          <div className={r.breadcrumb}>
            <span>Xodimlar KPI ›</span>
            <button onClick={back}>Natijalar</button>
            <span>› {x?.person.name || "Xodim kartasi"}</span>
          </div>
          <h1>Xodim KPI kartasi</h1>
          <p className={s.help}>{caption}</p>
        </div>
        <div className={r.headerActions}>
          <button
            disabled={busy || !data || data.id !== id}
            onClick={() => void download()}
          >
            {busy ? "Tayyorlanmoqda…" : "KPI varaqasi (PDF)"}
          </button>
          {data?.canAppeal && (
            <button className={s.primary} onClick={() => setAppeal(true)}>
              E’tiroz bildirish
            </button>
          )}
        </div>
      </header>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!x && !error && <p role="status">KPI kartasi yuklanmoqda…</p>}
      {x && (
        <>
          {data?.voidedAt && (
            <p className={r.banner}>
              Bu natija qayta ko‘rib chiqilmoqda. {data.voidReason}
            </p>
          )}
          <div className={r.cardGrid}>
            <div className={r.cardColumn}>
              <section className={s.card + " " + r.scoreCard}>
                <div
                  className={r.ring}
                  role="img"
                  aria-label={"KPI " + kpiFormat(x.score) + " / 100"}
                  style={{
                    background:
                      "conic-gradient(#17764e " +
                      (x.score || 0) +
                      "%, #e8edf5 0)",
                  }}
                >
                  <div>
                    <strong>{kpiFormat(x.score)}</strong>
                    <small>/ 100</small>
                  </div>
                </div>
                <div className={r.scoreDetails}>
                  <div>
                    <span className={r.level} data-level={x.level}>
                      {kpiLevelNames[x.level]}
                    </span>
                  </div>
                  <h2>{x.person.name}</h2>
                  <p>
                    {x.person.employeeNo}
                    {x.person.subjects.length
                      ? " · " + x.person.subjects.map((v) => v.name).join(", ")
                      : ""}
                    {x.person.homeroom.length
                      ? " · " + x.person.homeroom.join(", ") + " rahbari"
                      : ""}
                  </p>
                  <KpiChange
                    value={data?.change}
                    suffix="oldingi chorakka nisbatan"
                  />
                  <p>
                    Qo‘shimcha yutuqlar: +{kpiFormat(x.bonus)}
                    {x.bonusReason ? " (" + x.bonusReason + ")" : ""}
                  </p>
                  {!x.eligible && <p>{x.eligibility.reason}</p>}
                </div>
              </section>
              <section className={s.card + " " + s.stack}>
                <div className={r.sectionTitle}>
                  <h2>Guruhlar bo‘yicha</h2>
                  <small>ball / vazn</small>
                </div>
                <div className={r.groupRows}>
                  {groups.map((g) => (
                    <button
                      key={g.key}
                      aria-pressed={group === g.key}
                      onClick={() => setGroup(g.key)}
                      title={g.name + " mezonlarini ko‘rish"}
                    >
                      <span>
                        <strong>{g.name}</strong>
                        <small>Vazn {kpiFormat(g.max)}%</small>
                      </span>
                      <span className={r.track}>
                        <i
                          style={{
                            width:
                              Math.min(100, (g.points / g.max) * 100) + "%",
                            background:
                              g.points / g.max >= 0.85 ? "#17764e" : "#35559c",
                          }}
                        />
                      </span>
                      <span>
                        <strong>
                          {kpiFormat(g.points)} / {kpiFormat(g.max)}
                        </strong>
                        <small>
                          ({kpiFormat((g.points / g.max) * 100, 0)}%)
                        </small>
                      </span>
                    </button>
                  ))}
                </div>
                <div className={r.achievement}>
                  <strong>Qo‘shimcha yutuqlar</strong>
                  <strong>+{kpiFormat(x.bonus)}</strong>
                </div>
              </section>
              <section className={s.card + " " + s.stack}>
                <h2>
                  Mezonlar
                  {selected ? " (tanlangan guruh: " + selected.name + ")" : ""}
                </h2>
                <div className={r.criteriaRows}>
                  {measures.map((m) => (
                    <details className={r.criterion} key={m.key}>
                      <summary>
                        <strong>{m.name}</strong>
                        <span>{kpiFormat(m.value)}</span>
                        <span>maqsad {kpiFormat(m.target)}</span>
                        <strong>
                          {m.excluded
                            ? "Chiqarilgan"
                            : !m.applicable
                              ? "Qo‘llanmaydi"
                              : kpiFormat(m.points) +
                                " / " +
                                kpiFormat(m.weight)}
                        </strong>
                      </summary>
                      <div className={r.criterionDetail}>
                        <p>{m.detail}</p>
                        {m.resolution && <p>Qaror: {m.resolution.reason}</p>}
                        {m.months.map((v) => (
                          <p key={v.month}>
                            {v.month}: {kpiFormat(v.value)} · {v.detail}
                          </p>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
                {!measures.length && (
                  <p className={s.help}>Bu guruh uchun mezon yo‘q.</p>
                )}
              </section>
            </div>
            <div className={r.cardColumn}>
              <section className={s.card + " " + s.stack}>
                <div className={r.sectionTitle}>
                  <h2>Chorakma-chorak dinamika</h2>
                  <small>oxirgi {history.length} davr</small>
                </div>
                <div>
                  <div className={r.trend}>
                    {history.map((v) => (
                      <button
                        className={r.trendButton}
                        data-current={v.id === id}
                        key={v.id}
                        title={
                          (v.yearName || shortDate(v.createdAt)) +
                          " · " +
                          (v.termName || "Chorak") +
                          " · " +
                          kpiFormat(v.score)
                        }
                        aria-label={
                          (v.termName || "Chorak") +
                          " KPI kartasi: " +
                          kpiFormat(v.score)
                        }
                        onClick={() =>
                          open
                            ? open(v.id)
                            : location.assign(
                                "/dashboard/kpi/results?finalId=" + v.id,
                              )
                        }
                      >
                        <strong>{kpiFormat(v.score)}</strong>
                        <i
                          style={{ height: Math.max(3, (v.score || 0) * 1.25) }}
                        />
                      </button>
                    ))}
                  </div>
                  <div className={r.trendLabels}>
                    {history.map((v) => (
                      <span key={v.id}>
                        {v.yearName || shortDate(v.createdAt)} ·{" "}
                        {v.termName || "Chorak"}
                      </span>
                    ))}
                  </div>
                </div>
                {!history.length && (
                  <p className={s.help}>
                    E’lon qilingan oldingi choraklar yo‘q.
                  </p>
                )}
              </section>
              <section className={s.card + " " + s.stack}>
                <h2>Baholovchi izohlari</h2>
                <div className={r.commentCards}>
                  {[...comments].map(([key, v]) => (
                    <div key={key}>
                      <strong>{v.name}: </strong>
                      {[...new Set(v.items)].join(" ")}
                    </div>
                  ))}
                </div>
                {!comments.size && (
                  <p className={s.help}>Baholovchi izoh kiritmagan.</p>
                )}
              </section>
              <section className={s.card + " " + s.stack}>
                <h2>Kuchli va zaif tomonlar</h2>
                <div className={r.strengths}>
                  {[...groups]
                    .sort((a, b) => b.points / b.max - a.points / a.max)
                    .map((g) => (
                      <span key={g.key} data-low={g.points / g.max < 0.85}>
                        {g.name} {kpiFormat((g.points / g.max) * 100, 0)}%
                      </span>
                    ))}
                </div>
              </section>
              <section
                className={s.card + " " + s.stack + " " + r.recommendation}
              >
                <div className={r.sectionTitle}>
                  <h2>Mukofot tavsiyasi</h2>
                  <span className={r.level} data-level={x.level}>
                    {kpiLevelNames[x.level]} daraja
                  </span>
                </div>
                <p>
                  Tavsiya: oylik maoshning {kpiFormat(x.bonusPercent)}%i
                  miqdorida mukofot. {status} To‘lov alohida tasdiqlanadi.
                </p>
                <small>
                  {data?.publishedAt
                    ? "E’tiroz muddati: " +
                      shortDate(data.appealDeadline) +
                      " gacha (e’londan keyin 5 kun)."
                    : "E’tiroz muddati: 5 kun (e’lon qilingandan keyin)."}
                </small>
                {data?.appeal && (
                  <div className={r.commentCards}>
                    <div>
                      <strong>
                        {data.appeal.status === "OPEN"
                          ? "E’tiroz ko‘rib chiqilmoqda"
                          : "E’tirozga javob berilgan"}
                      </strong>
                      <p>{data.appeal.body}</p>
                      {data.appeal.response && <p>{data.appeal.response}</p>}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      )}
      {appeal && (
        <KpiAction
          title="E’tiroz bildirish"
          description="Sabab va dalilingizni yozing. E’tiroz direktorga yuboriladi."
          label="E’tirozni yuborish"
          act={(body) =>
            api(kpi + "/finals/" + id + "/appeals", post({ body }))
          }
          close={() => setAppeal(false)}
          done={() => {
            setAppeal(false);
            refresh((v) => v + 1);
          }}
        />
      )}
    </>
  );
}
