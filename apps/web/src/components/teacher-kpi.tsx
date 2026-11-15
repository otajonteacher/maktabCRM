"use client";
import { CSSProperties, useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  KpiComputed,
  KpiFinal,
  kpi,
  kpiLevelNames,
  kpiStageNames,
} from "@/lib/kpi-studio";
import { staffDownload } from "@/lib/staff-directory";
import { teacherNumber, teacherPost } from "@/lib/teacher";
import { auditDate } from "@/lib/dates";
import { TeacherHeading } from "./teacher-parts";
import { KpiAction } from "./kpi-studio-common";
import { Progress, TeacherChart } from "./teacher-visuals";
import p from "./teacher-pages.module.css";
type Mine = {
  items: {
    id: string;
    cycleId: string;
    score: number | null;
    level: string;
    publishedAt: string;
    voidedAt: string | null;
    groups: KpiComputed["groups"];
  }[];
  live: {
    cycleId: string;
    title: string;
    stage: string;
    updatedAt: string | null;
    automatic: {
      key: string;
      name: string;
      value: number | null;
      percent: number | null;
      points: number | null;
      detail: string;
    }[];
  }[];
};
export function TeacherKpi() {
  const [mine, setMine] = useState<Mine | null>(null),
    [tab, setTab] = useState("current"),
    [selected, setSelected] = useState(""),
    [final, setFinal] = useState<KpiFinal | null>(null),
    [revision, refresh] = useState(0),
    [appeal, setAppeal] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<Mine>(kpi + "/mine", { signal: c.signal })
      .then((d) => {
        if (c.signal.aborted) return;
        setMine(d);
        setSelected(
          (old) =>
            old ||
            (d.live.length
              ? "live:" +
                [...d.live].sort((a, b) =>
                  (b.updatedAt || "").localeCompare(a.updatedAt || ""),
                )[0].cycleId
              : (d.items[0]?.id ?? "")),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [revision]);
  useEffect(() => {
    setFinal(null);
    if (!selected || selected.startsWith("live:")) return;
    const c = new AbortController();
    api<KpiFinal>(kpi + "/finals/" + selected, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setFinal(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [selected, revision]);
  const live = mine?.live.find((x) => "live:" + x.cycleId === selected),
    result = mine?.items.find((x) => x.id === selected),
    current = final?.id === selected ? final : null,
    score = result?.voidedAt ? null : (result?.score ?? null),
    groups = result?.groups ?? [],
    measures = current?.snapshot.measures ?? [],
    history = current?.history?.length
      ? current.history
          .filter((x) => x.publishedAt)
          .slice(-5)
          .map((x) => ({
            name:
              [x.termName, x.yearName].filter(Boolean).join(" · ") ||
              auditDate(x.publishedAt!),
            value: x.score,
          }))
      : (mine?.items ?? [])
          .filter((x) => !x.voidedAt)
          .slice()
          .reverse()
          .map((x) => ({ name: auditDate(x.publishedAt), value: x.score }));
  async function download() {
    if (!result || busy) return;
    setBusy(true);
    try {
      await staffDownload(kpi + "/export", "mening-kpi.pdf", {
        format: "PDF",
        finalId: result.id,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yuklab olinmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={p.page}>
      <TeacherHeading
        title="Mening KPI"
        description={
          live
            ? live.title + " · faqat o‘zingizning avtomatik ko‘rsatkichlaringiz"
            : current?.period
              ? current.period.name +
                " · " +
                current.policy?.name +
                " · faqat o‘z natijangiz"
              : "Faqat o‘zingizning e’lon qilingan natijalaringiz"
        }
        actions={
          <>
            <button
              className={p.button}
              disabled={!result || busy}
              onClick={() => void download()}
            >
              ↓ PDF
            </button>
            {current?.canAppeal && (
              <button className={p.button} onClick={() => setAppeal(true)}>
                E’tiroz bildirish
              </button>
            )}
          </>
        }
      />
      <nav className={p.tabs} aria-label="Mening KPI tablari">
        {[
          ["current", "Joriy chorak"],
          ["history", "Tarix"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className={p.error} role="alert">
          {error}
        </p>
      )}
      {!mine && !error && <p className={p.empty}>KPI yuklanmoqda…</p>}
      {mine && tab === "history" ? (
        <section className={p.card}>
          <h2>E’lon qilingan natijalarim</h2>
          <div className={p.tableWrap}>
            <table className={p.table}>
              <thead>
                <tr>
                  <th>Sana</th>
                  <th>Umumiy ball</th>
                  <th>Daraja</th>
                  <th>Holat</th>
                  <th>Amal</th>
                </tr>
              </thead>
              <tbody>
                {mine.items.map((x) => (
                  <tr key={x.id}>
                    <td>{auditDate(x.publishedAt)}</td>
                    <td>{teacherNumber(x.voidedAt ? null : x.score)} / 100</td>
                    <td>{kpiLevelNames[x.level] || x.level}</td>
                    <td>
                      <span
                        className={p.badge}
                        data-tone={x.voidedAt ? "amber" : "green"}
                      >
                        {x.voidedAt
                          ? "Qayta ko‘rib chiqilmoqda"
                          : "E’lon qilingan"}
                      </span>
                    </td>
                    <td>
                      <button
                        className={p.button}
                        onClick={() => {
                          setSelected(x.id);
                          setTab("current");
                        }}
                      >
                        Ko‘rish
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!mine.items.length && (
            <p className={p.empty}>
              Direktor e’lon qilgach natija shu yerda ko‘rinadi.
            </p>
          )}
        </section>
      ) : (
        mine && (
          <>
            <div className={p.filters}>
              <select
                aria-label="KPI davri"
                value={selected}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setError("");
                }}
              >
                {!selected && <option value="">KPI davri yo‘q</option>}
                {mine.live.map((x) => (
                  <option key={x.cycleId} value={"live:" + x.cycleId}>
                    {x.title} · {kpiStageNames[x.stage] || "Dastlabki"}
                  </option>
                ))}
                {mine.items.map((x) => (
                  <option value={x.id} key={x.id}>
                    {auditDate(x.publishedAt)} · {teacherNumber(x.score)} ball
                  </option>
                ))}
              </select>
            </div>
            <div className={p.kpiLayout}>
              <section className={p.card}>
                <h2>Umumiy ball</h2>
                <div
                  className={p.donut}
                  style={
                    {
                      "--score": Math.min(100, Math.max(0, score ?? 0)),
                    } as CSSProperties
                  }
                  role="img"
                  aria-label={
                    score == null
                      ? "Yakuniy ball e’lon qilinmagan"
                      : "KPI " + teacherNumber(score) + " / 100"
                  }
                >
                  <strong>{teacherNumber(score)}</strong>
                </div>
                <p className={p.right}>
                  <small>100 balldan</small>
                </p>
                <span
                  className={p.badge}
                  data-tone={live || result?.voidedAt ? "amber" : "green"}
                >
                  {live
                    ? "Yakuniy natija e’lon qilinmagan"
                    : result?.voidedAt
                      ? "Qayta ko‘rib chiqilmoqda"
                      : result
                        ? "E’lon qilingan"
                        : "Natija yo‘q"}
                </span>
                <p className={p.readonly}>
                  Boshqa xodimlarning KPI natijalari sizga ko‘rinmaydi.
                </p>
              </section>
              <section className={p.card}>
                <h2>
                  {live
                    ? "Avtomatik ko‘rsatkichlar · dastlabki"
                    : "Guruhlar bo‘yicha"}
                </h2>
                <div className={p.tableWrap}>
                  <table className={p.table}>
                    <thead>
                      <tr>
                        <th>{live ? "Mezon" : "Mezon guruhi"}</th>
                        <th>Turi</th>
                        <th>Ball</th>
                        <th>Bajarilishi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {live
                        ? live.automatic.map((x) => (
                            <tr key={x.key}>
                              <td>
                                {x.name}
                                <small>{x.detail}</small>
                              </td>
                              <td>Avtomatik</td>
                              <td>{teacherNumber(x.points)}</td>
                              <td>
                                <Progress value={x.percent} />
                              </td>
                            </tr>
                          ))
                        : groups.map((g) => (
                            <tr key={g.key}>
                              <td>{g.name}</td>
                              <td>
                                {measures
                                  .filter((m) => m.groupKey === g.key)
                                  .some((m) => m.type !== "AUTO")
                                  ? "Aralash"
                                  : "Avtomatik"}
                              </td>
                              <td>
                                {teacherNumber(g.points)} /{" "}
                                {teacherNumber(g.max)}
                              </td>
                              <td>
                                <Progress
                                  value={
                                    g.max > 0 ? (100 * g.points) / g.max : null
                                  }
                                />
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
                {!groups.length && !live && (
                  <p className={p.empty}>
                    Bu davrda e’lon qilingan KPI mavjud emas.
                  </p>
                )}
                {live && (
                  <p className={p.readonly}>
                    Bu yakuniy KPI emas. Qo‘lda baholanadigan mezonlar va
                    tasdiqlangan natija e’lon qilingach ko‘rinadi.
                  </p>
                )}
              </section>
            </div>
            <div className={p.grid}>
              <section className={p.card}>
                <h2>Chorak dinamikasi · ball</h2>
                <TeacherChart items={history} line unit=" ball" />
              </section>
              <section className={p.card}>
                <h2>Mezonlar tafsiloti</h2>
                <div className={p.tableWrap}>
                  <table className={p.table}>
                    <thead>
                      <tr>
                        <th>Mezon</th>
                        <th>Manba</th>
                        <th>Ball</th>
                      </tr>
                    </thead>
                    <tbody>
                      {live
                        ? live.automatic.map((m) => (
                            <tr key={m.key}>
                              <td>{m.name}</td>
                              <td>Avtomatik</td>
                              <td>{teacherNumber(m.points)}</td>
                            </tr>
                          ))
                        : measures.map((m) => (
                            <tr key={m.key}>
                              <td>{m.name}</td>
                              <td>
                                {m.type === "AUTO" ? "Avtomatik" : "Baholovchi"}
                              </td>
                              <td>
                                {teacherNumber(m.points)} /{" "}
                                {teacherNumber(m.weight)}
                              </td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
                {!live && !current && result && (
                  <p className={p.empty}>Mezonlar yuklanmoqda…</p>
                )}
              </section>
            </div>
            {current?.appeal && (
              <section className={p.card} style={{ marginTop: 14 }}>
                <h2>E’tirozim</h2>
                <p>{current.appeal.body}</p>
                <p>{current.appeal.response || "Javob kutilmoqda."}</p>
              </section>
            )}
          </>
        )
      )}
      {appeal && current && (
        <KpiAction
          title="E’tiroz bildirish"
          description="Sabab va dalilingizni yozing. E’tiroz direktorga yuboriladi."
          label="E’tirozni yuborish"
          act={(body) =>
            api(
              kpi + "/finals/" + current.id + "/appeals",
              teacherPost({ body }),
            )
          }
          close={() => setAppeal(false)}
          done={() => {
            setAppeal(false);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
