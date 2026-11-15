"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import {
  examStates,
  ExamCatalog,
  ExamDetail,
  ExamResult,
  examDownload,
} from "@/lib/exams";
import {
  StudioPage,
  StudioDetail,
  purposes,
  resultsDownload,
} from "@/lib/exam-studio";
import { teacherDate, teacherNumber } from "@/lib/teacher";
import { ExamGradeDialog, PaperScoreCell } from "./exam-attempt";
import { TeacherCard, TeacherHeading, TeacherStats } from "./teacher-parts";
import s from "./teacher.module.css";
const colors = ["#f4c25b", "#ec9862", "#f1bf4b", "#73c9a2", "#176a45"];
export function TeacherExams() {
  const path = usePathname(),
    [tab, setTab] = useState(path.endsWith("/results") ? "results" : "list"),
    [catalog, setCatalog] = useState<ExamCatalog | null>(null),
    [data, setData] = useState<StudioPage | null>(null),
    [detail, setDetail] = useState<StudioDetail | null>(null),
    [subject, setSubject] = useState(""),
    [selected, setSelected] = useState(""),
    [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [gradingAllowed, setGradingAllowed] = useState(false),
    [grading, setGrading] = useState<ExamResult | null>(null);
  useEffect(() => {
    setTab(path.endsWith("/results") ? "results" : "list");
    setSelected("");
    setPage(1);
  }, [path]);
  useEffect(() => {
    const c = new AbortController();
    api<{
      access: { grants: { module: string; read: boolean; update: boolean }[] };
    }>("/security-studio/access", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted)
          setGradingAllowed(
            d.access.grants.some(
              (g) => g.module === "exams" && g.read && g.update,
            ),
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    api<ExamCatalog>("/exams/catalog", { signal: c.signal })
      .then(setCatalog)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<StudioPage>(
      "/exam-studio/list?" +
        new URLSearchParams({
          page: String(page),
          ...(subject ? { subjectId: subject } : {}),
          ...(tab === "results" ? { tab: "RESULTS" } : {}),
        }),
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setData(d);
        setSelected((old) =>
          d.items.some((x) => x.id === old)
            ? old
            : tab === "results"
              ? d.items[0]?.id || ""
              : old,
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [page, subject, tab, revision]);
  useEffect(() => {
    setDetail(null);
  }, [selected]);
  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    const c = new AbortController();
    api<StudioDetail>("/exam-studio/" + selected + "/detail", {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setDetail(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [selected, revision]);
  async function download() {
    setBusy(true);
    try {
      if (selected) await examDownload(selected, "RESULTS_XLSX");
      else
        await resultsDownload({
          ...(subject ? { subjectId: subject } : {}),
          ...(tab === "results" ? { tab: "RESULTS" } : {}),
        });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Eksport bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  const sum = data?.summary,
    stats = detail?.stats,
    legacy = detail
      ? ({
          exam: detail.exam,
          personal: false,
          role: "TEACHER",
          manage: false,
          canGrade: detail.canGrade,
          results: detail.rows,
          serverNow: new Date().toISOString(),
        } as ExamDetail)
      : null;
  return (
    <>
      <TeacherHeading
        title="Imtihonlar"
        description={
          tab === "entry" && detail
            ? `Natija kiritish · ${detail.exam.name} · ${detail.exam.subjectName}`
            : tab === "results"
              ? "Yakunlangan imtihonlar tahlili · faqat o‘z fan va guruhlaringiz"
              : "Faqat o‘z fanlaringiz va guruhlaringiz"
        }
        actions={
          <button
            className={s.secondary}
            disabled={busy || !data}
            onClick={() => void download()}
          >
            ↓ Excel
          </button>
        }
      />
      <nav className={s.tabs} aria-label="O‘qituvchi imtihonlari">
        {[
          ["list", "Mening imtihonlarim"],
          ["entry", "Natija kiritish"],
          ["results", "Natijalar"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              setPage(1);
            }}
          >
            {label}
            {id === "list" && data ? " " + data.total : ""}
          </button>
        ))}
      </nav>
      <div className={s.filters}>
        <select
          aria-label="Imtihon fani"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            setSelected("");
            setPage(1);
          }}
        >
          <option value="">Barcha fanlar</option>
          {catalog?.subjects.map((v) => (
            <option value={v.id} key={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        {tab !== "list" && (
          <select
            aria-label="Tahlil yoki natija uchun imtihon"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Imtihonni tanlang</option>
            {data?.items.map((e) => (
              <option key={e.id} value={e.id}>
                {e.subject} · {e.name} ·{" "}
                {e.scopes.map((x) => x.name).join(", ")}
              </option>
            ))}
          </select>
        )}
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {tab === "list" ? (
        <>
          <TeacherStats
            items={[
              {
                label: "Natija kiritish kerak",
                value: sum?.grading ?? "—",
                tone: "red",
              },
              { label: "Yaqinlashayotgan", value: sum?.planned ?? "—" },
              {
                label: "Yakunlangan",
                value: sum?.published ?? "—",
                tone: "green",
              },
            ]}
          />
          <TeacherCard title="Imtihonlar">
            <div className={s.tableScroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Sana</th>
                    <th>Imtihon</th>
                    <th>Fan · guruh</th>
                    <th>Tur</th>
                    <th>Holat</th>
                    <th>Qatnashdi</th>
                    <th>Amal</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.items.map((e) => (
                    <tr key={e.id}>
                      <td>{teacherDate(e.startsAt)}</td>
                      <td>
                        <strong>{e.name}</strong>
                      </td>
                      <td>
                        {e.subject}
                        <small className={s.muted} style={{ display: "block" }}>
                          {e.scopes.map((x) => x.name).join(", ")}
                        </small>
                      </td>
                      <td>
                        {purposes[e.purpose] || e.kind}
                        <small className={s.muted} style={{ display: "block" }}>
                          {e.mode === "PAPER" ? "Qog‘ozda" : "Kompyuterda"}
                        </small>
                      </td>
                      <td>
                        <span
                          className={
                            s.pill +
                            " " +
                            (["PUBLISHED", "APPROVED"].includes(e.status)
                              ? s.pillGreen
                              : e.status === "GRADING"
                                ? s.pillRed
                                : "")
                          }
                        >
                          {examStates[e.status] || e.status}
                        </span>
                      </td>
                      <td>
                        {e.stats.participated} / {e.stats.total}
                      </td>
                      <td>
                        <button
                          className={
                            e.status === "GRADING" ? s.primary : s.secondary
                          }
                          onClick={() => {
                            setSelected(e.id);
                            setTab(
                              ["APPROVED", "PUBLISHED", "ARCHIVED"].includes(
                                e.status,
                              )
                                ? "results"
                                : "entry",
                            );
                          }}
                        >
                          {e.status === "GRADING"
                            ? "Natija kiritish"
                            : ["APPROVED", "PUBLISHED", "ARCHIVED"].includes(
                                  e.status,
                                )
                              ? "Natijalar"
                              : "Tafsilot"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data && !data.items.length && (
              <p className={s.empty}>Tanlangan fan bo‘yicha imtihon yo‘q.</p>
            )}
            {!data && !error && (
              <p className={s.empty}>Imtihonlar yuklanmoqda…</p>
            )}
            <p className={s.small}>
              Imtihon jadvalini va yakuniy tasdiqni vakolatli rahbar boshqaradi.
              Sizga biriktirilgan ishlar shu yerda ko‘rinadi.
            </p>
          </TeacherCard>
        </>
      ) : tab === "entry" ? (
        <>
          {!selected ? (
            <TeacherCard>
              <p className={s.empty}>Yuqoridan imtihonni tanlang.</p>
            </TeacherCard>
          ) : !detail ? (
            <p className={s.empty}>Natijalar yuklanmoqda…</p>
          ) : (
            <>
              {!gradingAllowed && (
                <p className={s.notice}>
                  Imtihon natijalarini ko‘rishingiz mumkin. Ball kiritish uchun
                  direktor imtihonlarni tahrirlash ruxsatini berishi kerak.
                </p>
              )}
              <div className={s.notice}>
                Kiritildi: {detail.stats.graded} / {detail.stats.total} ·{" "}
                {detail.exam.mode === "PAPER"
                  ? `Ball: 0–${detail.maxPoints}. Katakdan chiqqanda avtomatik saqlanadi.`
                  : "Kompyuter testi avtomatik baholanadi. Yozma javoblar alohida tekshiriladi."}
              </div>
              <TeacherCard title={detail.exam.name}>
                <div className={s.tableScroll}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th>№</th>
                        <th>O‘quvchi</th>
                        <th>
                          {detail.exam.mode === "PAPER"
                            ? `Ball (0–${detail.maxPoints})`
                            : "Avtomatik natija"}
                        </th>
                        <th>Holat / izoh</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.rows.map((row, i) => (
                        <tr key={row.studentId}>
                          <td>{i + 1}</td>
                          <td>
                            <strong>{row.studentName}</strong>
                            <small
                              className={s.muted}
                              style={{ display: "block" }}
                            >
                              {row.classCode}
                            </small>
                          </td>
                          <td>
                            {detail.exam.mode === "PAPER" &&
                            detail.canGrade &&
                            gradingAllowed &&
                            detail.exam.status === "GRADING" ? (
                              <PaperScoreCell
                                key={selected + row.studentId}
                                examId={selected}
                                row={row}
                                correcting={!!detail.correctionRequired}
                                edit={() => setGrading(row)}
                                refresh={() => setRevision((n) => n + 1)}
                              />
                            ) : (
                              <strong className={s.green}>
                                {teacherNumber(row.percent)}
                                {row.percent !== null ? "%" : ""}
                              </strong>
                            )}
                          </td>
                          <td>
                            {row.state === "ABSENT"
                              ? "Qatnashmagan"
                              : row.state === "GRADED"
                                ? "Baholangan"
                                : row.state === "SUBMITTED"
                                  ? "Tekshirish kutilmoqda"
                                  : "Kutilmoqda"}{" "}
                            {detail.exam.mode !== "PAPER" &&
                              (detail.gradingQueue || detail.queue).some(
                                (q) => q.studentId === row.studentId,
                              ) &&
                              detail.canGrade &&
                              gradingAllowed &&
                              detail.exam.status === "GRADING" && (
                                <button
                                  className={s.secondary}
                                  onClick={() => setGrading(row)}
                                >
                                  Yozma javobni tekshirish
                                </button>
                              )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={s.small}>
                  Saqlangan natijani yakuniy tasdiqlash va e’lon qilish rahbar
                  vakolati bilan bajariladi. Tasdiqlangan ishni tuzatish sababi
                  talab qilinadi.
                </p>
              </TeacherCard>
            </>
          )}
        </>
      ) : (
        <>
          {detail && stats ? (
            <>
              <TeacherStats
                items={[
                  {
                    label: "Qatnashgan",
                    value: stats.total
                      ? teacherNumber(
                          (stats.participated / stats.total) * 100,
                        ) + "%"
                      : "—",
                    note: `${stats.participated} / ${stats.total}`,
                  },
                  {
                    label: "O‘rtacha",
                    value:
                      teacherNumber(stats.average) +
                      (stats.average !== null ? "%" : ""),
                    tone: "green",
                  },
                  {
                    label: "86% va yuqori",
                    value: detail.distribution[4] ?? 0,
                  },
                  {
                    label: "56% dan past",
                    value:
                      (detail.distribution[0] ?? 0) +
                      (detail.distribution[1] ?? 0),
                    tone: "red",
                  },
                ]}
              />
              <div className={s.twoColumns}>
                <TeacherCard
                  title={"Ball taqsimoti · " + (detail.exam.subjectName || "")}
                >
                  <div className={s.chart}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={["0–40", "41–55", "56–70", "71–85", "86–100"].map(
                          (name, i) => ({
                            name,
                            count: detail.distribution[i] ?? 0,
                          }),
                        )}
                      >
                        <CartesianGrid vertical={false} stroke="#edf1f8" />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          width={25}
                          tick={{ fontSize: 9 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip />
                        <Bar
                          dataKey="count"
                          name="O‘quvchilar"
                          radius={[3, 3, 0, 0]}
                        >
                          {colors.map((color) => (
                            <Cell fill={color} key={color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </TeacherCard>
                <TeacherCard title="Guruhlarim taqqoslash">
                  {data?.items
                    .filter((e) => e.subjectId === detail.exam.subjectId)
                    .map((e) => (
                      <div className={s.barRow} key={e.id}>
                        <span style={{ height: "auto", background: "none" }}>
                          {e.scopes.map((x) => x.name).join(", ")} · {e.name}
                        </span>
                        <span>
                          <i style={{ width: `${e.stats.average ?? 0}%` }} />
                        </span>
                        <strong>{teacherNumber(e.stats.average)}%</strong>
                      </div>
                    ))}
                  <p className={s.small}>
                    Tanlangan fan bo‘yicha shu sahifadagi yakunlangan
                    imtihonlar.
                  </p>
                </TeacherCard>
              </div>
            </>
          ) : (
            <TeacherCard>
              <p className={s.empty}>
                {data?.items.length
                  ? "Tahlil uchun imtihon tanlang."
                  : "Tanlangan fan bo‘yicha e’lon qilingan natija yo‘q."}
              </p>
            </TeacherCard>
          )}
        </>
      )}
      {data && (data.hasNext || page > 1) && (
        <div className={s.filters} style={{ marginTop: 14 }}>
          <button
            className={s.secondary}
            disabled={page === 1}
            onClick={() => setPage((n) => n - 1)}
          >
            Oldingi
          </button>
          <span>{page}-sahifa</span>
          <button
            className={s.secondary}
            disabled={!data.hasNext}
            onClick={() => setPage((n) => n + 1)}
          >
            Keyingi
          </button>
        </div>
      )}
      {grading && legacy && (
        <ExamGradeDialog
          detail={legacy}
          row={grading}
          close={() => setGrading(null)}
          saved={() => {
            setGrading(null);
            setRevision((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
