"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import {
  Catalog,
  StudioData,
  Panel,
  reportTitles,
  value,
} from "@/lib/reports-studio";
import { teacherNumber, teacherToday } from "@/lib/teacher";
import { teacherReportDownload } from "@/lib/teacher-download";
import { TeacherHeading, TeacherStats } from "./teacher-parts";
import { Progress, TeacherChart } from "./teacher-visuals";
import p from "./teacher-pages.module.css";
type Section = "grades" | "attendance" | "lessons";
const tabs: Record<Section, [string, string][]> = {
  grades: [
    ["matrix", "Guruh × baho"],
    ["ledger", "Qaydnoma"],
    ["risk", "Xavf guruhi"],
  ],
  attendance: [
    ["today", "Bugun"],
    ["classes", "Guruhlar bo‘yicha"],
    ["problems", "Muammoli"],
  ],
  lessons: [
    ["completion", "Jurnalni to‘ldirish"],
    ["held", "O‘tilgan darslar"],
    ["workload", "Yuklama"],
  ],
};
export function TeacherReports({ section }: { section: Section }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [data, setData] = useState<StudioData | null>(null),
    [tab, setTab] = useState(
      section === "attendance" ? "classes" : tabs[section][0][0],
    ),
    [termId, setTermId] = useState(""),
    [groupId, setGroupId] = useState(""),
    [classId, setClassId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setCatalog(null);
    setTermId("");
    setGroupId("");
    setClassId("");
    setSearch("");
    setTab(section === "attendance" ? "classes" : tabs[section][0][0]);
    api<Catalog>(
      "/reports/studio/catalog?teachingOnly=true&section=" + section,
      {
        signal: c.signal,
      },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setCatalog(d);
        const today = teacherToday();
        setTermId(
          d.terms.find(
            (t) =>
              t.startDate.slice(0, 10) <= today &&
              t.endDate.slice(0, 10) >= today,
          )?.id ?? "",
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [section]);
  const query = new URLSearchParams({
    section,
    teachingOnly: "true",
    tab,
    ...(termId ? { termId } : {}),
    ...(groupId ? { groupId } : {}),
    ...(classId ? { classId } : {}),
    ...(catalog?.year ? { academicYearId: catalog.year.id } : {}),
  }).toString();
  useEffect(() => {
    if (!catalog) return;
    const c = new AbortController();
    setData(null);
    setError("");
    api<StudioData>("/reports/studio/data?" + query, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [catalog, query]);
  async function download(format: "xlsx" | "pdf") {
    if (!data?.canExport || busy) return;
    setBusy(true);
    setError("");
    try {
      await teacherReportDownload(
        Object.fromEntries(new URLSearchParams(query)),
        format,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eksport bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  const matrix = data?.panels.find((x) => x.id === "matrix"),
    items =
      matrix?.rows?.flatMap((row) =>
        (matrix.columns ?? [])
          .filter((c) => c.kind === "percent")
          .map((c) => ({
            name:
              String(row.classCode) +
              ((matrix.columns?.length ?? 0) > 2 ? " · " + c.label : ""),
            value:
              typeof row[c.key] === "number" ? (row[c.key] as number) : null,
          })),
      ) ?? [];
  const scores = (data?.panels.find((x) => x.id === "pupils")?.rows ?? [])
    .map((r) =>
      r.final != null
        ? Number(r.final)
        : r.readiness === "Yetarli" && r.average != null
          ? Number(r.average)
          : null,
    )
    .filter((n): n is number => n != null && Number.isFinite(n));
  const buckets = [
    {
      name: "85–100",
      count: scores.filter((x) => x >= 85).length,
      color: "#156541",
    },
    {
      name: "75–84",
      count: scores.filter((x) => x >= 75 && x < 85).length,
      color: "#6bc49b",
    },
    {
      name: "65–74",
      count: scores.filter((x) => x >= 65 && x < 75).length,
      color: "#f4c55d",
    },
    {
      name: "55–64",
      count: scores.filter((x) => x >= 55 && x < 65).length,
      color: "#f49942",
    },
    {
      name: "55 dan past",
      count: scores.filter((x) => x < 55).length,
      color: "#e76c5c",
    },
  ];
  const allowed = tabs[section].filter(
    ([id]) => !catalog || catalog.tabs[section]?.includes(id),
  );
  return (
    <div className={p.page}>
      <TeacherHeading
        title={reportTitles[section]}
        description="Faqat o‘zingiz dars o‘tadigan sinf va guruhlar bo‘yicha"
        actions={
          <>
            {(["xlsx", "pdf"] as const).map((format) => (
              <button
                key={format}
                className={p.button}
                disabled={!data?.canExport || busy}
                title={
                  !data?.canExport ? "Eksport qilish vakolati kerak" : undefined
                }
                onClick={() => void download(format)}
              >
                ↓ {format === "xlsx" ? "Excel" : "PDF"}
              </button>
            ))}
          </>
        }
      />
      <nav className={p.tabs} aria-label="Hisobot tablari">
        {allowed.map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              setSearch("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className={p.filters}>
        <select
          aria-label="Hisobot choragi"
          value={termId}
          onChange={(e) => setTermId(e.target.value)}
        >
          <option value="">O‘quv yili</option>
          {catalog?.terms.map((t) => (
            <option value={t.id} key={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Hisobot guruhi"
          value={groupId ? "g:" + groupId : classId ? "c:" + classId : ""}
          onChange={(e) => {
            setGroupId(
              e.target.value.startsWith("g:") ? e.target.value.slice(2) : "",
            );
            setClassId(
              e.target.value.startsWith("c:") ? e.target.value.slice(2) : "",
            );
          }}
        >
          <option value="">Guruh: hammasi</option>
          {catalog?.classes.map((x) => (
            <option value={"c:" + x.id} key={x.id}>
              {x.code}
            </option>
          ))}
          {catalog?.groups.map((x) => (
            <option value={"g:" + x.id} key={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p className={p.error} role="alert">
          {error}
        </p>
      )}
      {!data && !error && (
        <p className={p.empty} role="status">
          Hisobot yuklanmoqda…
        </p>
      )}
      {data && (
        <>
          <TeacherStats
            items={data.metrics.map((m) => ({
              label: m.label.replace(/^Maktab/, "Guruhlarim"),
              value: value(m.value, m.kind),
              note: m.note,
              tone: m.tone,
            }))}
          />
          {section === "grades" && tab === "matrix" ? (
            <div className={p.grid}>
              <section className={p.card}>
                <h2>Guruhlar bo‘yicha · o‘rtacha ball</h2>
                <TeacherChart items={items} />
              </section>
              <section className={p.card}>
                <h2>Ball taqsimoti</h2>
                {scores.length ? (
                  <div className={p.bars}>
                    {buckets.map((x) => (
                      <div className={p.barRow} key={x.name}>
                        <span>{x.name}</span>
                        <div className={p.barTrack}>
                          <i
                            style={{
                              width:
                                (100 * x.count) /
                                  Math.max(1, ...buckets.map((x) => x.count)) +
                                "%",
                              background: x.color,
                            }}
                          />
                        </div>
                        <strong>{x.count} ta</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={p.empty}>Yetarli natija yo‘q.</p>
                )}
                <p className={p.readonly}>
                  Taqsimotda tanlangan davrdagi natijasi yetarli fan va o‘quvchi
                  yozuvlari hisoblanadi.
                </p>
              </section>
            </div>
          ) : (
            <div className={p.grid}>
              {data.panels
                .filter(
                  (panel) =>
                    !(
                      section === "attendance" &&
                      tab === "classes" &&
                      panel.kind === "table"
                    ),
                )
                .map((panel) => (
                  <section
                    key={panel.id}
                    className={
                      p.card + " " + (panel.width === "full" ? p.full : "")
                    }
                  >
                    <h2>
                      {panel.title
                        .replace("Sinflar bo‘yicha", "Guruhlar bo‘yicha")
                        .replace("O‘qituvchilar bo‘yicha", "Mening")}
                    </h2>
                    {panel.kind === "table" || panel.kind === "matrix" ? (
                      <ReportTable panel={panel} search={search} />
                    ) : panel.items ? (
                      <TeacherChart
                        items={panel.items}
                        line={panel.kind === "line"}
                        target={panel.target}
                        unit={
                          panel.kind === "donut"
                            ? ""
                            : section === "lessons" && tab === "workload"
                              ? " soat"
                              : "%"
                        }
                      />
                    ) : (
                      <p className={p.muted}>
                        {panel.subtitle || panel.empty || "Ma’lumot yo‘q."}
                      </p>
                    )}
                  </section>
                ))}
            </div>
          )}
          <p className={p.readonly}>
            {data.from} — {data.to} · Ma’lumot holati: {data.asOf}
            {data.period.closed ? " · yopilgan davr" : ""}
          </p>
          {data.notes.map((note, i) => (
            <p className={p.readonly} key={i}>
              {note}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
function ReportTable({ panel, search }: { panel: Panel; search: string }) {
  const [page, setPage] = useState(1),
    [q, setQ] = useState(search);
  useEffect(() => setPage(1), [panel.id, q]);
  const rows = (panel.rows ?? []).filter(
      (r) =>
        !q ||
        Object.values(r)
          .join(" ")
          .toLocaleLowerCase()
          .includes(q.toLocaleLowerCase()),
    ),
    shown = rows.slice((page - 1) * 50, page * 50);
  return (
    <>
      <div className={p.filters}>
        <input
          aria-label={panel.title + " qidirish"}
          placeholder="Ro‘yxatda qidirish…"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className={p.tableWrap}>
        <table className={p.table}>
          <thead>
            <tr>
              {panel.columns?.map((c) => (
                <th key={c.key}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={String(r.id ?? i)}>
                {panel.columns?.map((c) => (
                  <td key={c.key}>
                    {c.kind === "progress" ? (
                      <Progress
                        value={
                          typeof r[c.key] === "number"
                            ? (r[c.key] as number)
                            : null
                        }
                      />
                    ) : (
                      value(r[c.key], c.kind)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className={p.empty}>Bu tanlovda ma’lumot yo‘q.</p>}
      {rows.length > 50 && (
        <div className={p.filters}>
          <button
            className={p.button}
            disabled={page === 1}
            onClick={() => setPage((n) => n - 1)}
          >
            Oldingi
          </button>
          <small>
            {page}-sahifa · {rows.length} ta yozuv
          </small>
          <button
            className={p.button}
            disabled={page * 50 >= rows.length}
            onClick={() => setPage((n) => n + 1)}
          >
            Keyingi
          </button>
        </div>
      )}
    </>
  );
}
