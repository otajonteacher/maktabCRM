"use client";
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, StatCard as UiStatCard, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Tabs as UiTabs, Textarea as UiTextarea } from "./compact-ui";

import Link from "next/link";
import { Fragment, ReactNode, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ExamView, examDownload, ExamDetail, ExamResult } from "@/lib/exams";
import {
  BankPage,
  BankQuestion,
  StudioCatalog,
  StudioPage,
  StudioRow,
  StudioDetail,
  purposes,
  questionKinds,
  difficulties,
  bankStates,
  failure,
  number,
  averageNumber,
  dateTime,
  post,
  bankDownload,
  resultsDownload,
} from "@/lib/exam-studio";
import {
  StudioExamForm,
  StudioQuestionForm,
  StudioTopicForm,
  StudioImport,
  StudioDialog,
  StudioPolicy,
  StudioLevelTransfer,
} from "./exam-studio-forms";
import { ExamGradeDialog, RetakeDialog } from "./exam-attempt";
import s from "./exam-studio.module.css";
import { QuestionInline, QuestionContent } from "./question-content";
import { Badge, StudioButton } from "./exam-studio-controls";
export const colors = ["#b92318", "#e38b81", "#e2ac00", "#334e91", "#176a45"];
const bins = ["0–40", "41–55", "56–70", "71–85", "86–100"];
function Stat({
  label,
  value,
  note,
  tone,
  warning,
}: {
  label: string;
  value: ReactNode;
  note?: string;
  tone?: string;
  warning?: boolean;
}) {
  return (
    <UiStatCard as="div" className={`${s.stat} ${warning ? s.warningCard : ""}`}>
      <p>{label}</p>
      <strong className={tone ? s[tone] : ""}>{value}</strong>
      {note && <small>{note}</small>}
    </UiStatCard>
  );
}
export function MiniBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <span
      className={s.miniBars}
      role="img"
      aria-label={values.map((v, i) => `${bins[i]}: ${v}`).join(", ")}
    >
      {values.map((v, i) => (
        <i
          key={i}
          style={{
            background: colors[i],
            height: `calc(${v / max} * var(--h-cell-journal))`,
          }}
        />
      ))}
    </span>
  );
}
function Legend() {
  return (
    <div className={s.legend}>
      {bins.map((b, i) => (
        <span key={b}>
          <i style={{ background: colors[i] }} />
          {b}
        </span>
      ))}
      <span>(taqsimot)</span>
    </div>
  );
}
export function ExamStudioManager({
  view,
  fallback,
}: {
  view: ExamView;
  fallback: ReactNode;
}) {
  const [catalog, setCatalog] = useState<StudioCatalog | null>(null),
    [page, setPage] = useState(1),
    [showAll, setShowAll] = useState(false),
    [revision, setRevision] = useState(0),
    [catalogRevision, setCatalogRevision] = useState(0),
    [data, setData] = useState<StudioPage | null>(null),
    [bank, setBank] = useState<BankPage | null>(null),
    [detail, setDetail] = useState<StudioDetail | null>(null),
    [selected, setSelected] = useState("");
  const [subject, setSubject] = useState(""),
    [grade, setGrade] = useState(""),
    [topic, setTopic] = useState(""),
    [kind, setKind] = useState(""),
    [difficulty, setDifficulty] = useState(""),
    [status, setStatus] = useState(""),
    [purpose, setPurpose] = useState(""),
    [term, setTerm] = useState(""),
    [classId, setClassId] = useState(""),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState("ALL"),
    [calendar, setCalendar] = useState(false),
    [calendarRows, setCalendarRows] = useState<
      Pick<StudioRow, "id" | "name" | "startsAt">[]
    >([]),
    [month, setMonth] = useState(
      new Date(new Date().getTime() + 5 * 3600000).toISOString().slice(0, 7),
    );
  const [form, setForm] = useState<
      | "exam"
      | "edit"
      | "question"
      | "topic"
      | "import"
      | "policy"
      | "levels"
      | null
    >(null),
    [editing, setEditing] = useState<BankQuestion>(),
    [expanded, setExpanded] = useState(""),
    [checked, setChecked] = useState<string[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [score, setScore] = useState<number | null>(null),
    [queueIndex, setQueueIndex] = useState(0),
    [detailLoading, setDetailLoading] = useState(false),
    [queueReason, setQueueReason] = useState(""),
    [studentsVisible, setStudentsVisible] = useState(8),
    [studentClass, setStudentClass] = useState(""),
    [studentStatus, setStudentStatus] = useState(""),
    [legacyDetail, setLegacyDetail] = useState<ExamDetail | null>(null),
    [grading, setGrading] = useState<ExamResult | null>(null),
    [retake, setRetake] = useState<ExamResult | null>(null),
    [reasonAction, setReasonAction] = useState<{
      path: string;
      label: string;
    } | null>(null),
    [reason, setReason] = useState("");
  const manualQueue = detail?.gradingQueue?.length
    ? detail.gradingQueue
    : detail?.queue || [];
  const currentManual = manualQueue[queueIndex];
  useEffect(() => {
    setScore(currentManual?.points ?? null);
    setQueueReason("");
  }, [
    currentManual?.attemptId,
    currentManual?.questionId,
    currentManual?.version,
  ]);
  useEffect(() => {
    setShowAll(false);
  }, [page, tab, subject, purpose, status, term, classId, search]);
  useEffect(() => {
    if (view === "questions") {
      setChecked([]);
      setExpanded("");
    }
  }, [
    view,
    page,
    subject,
    grade,
    topic,
    kind,
    difficulty,
    status,
    search,
    revision,
  ]);
  const refresh = () => setRevision((n) => n + 1);
  useEffect(() => {
    const c = new AbortController();
    api<StudioCatalog>("/exams/catalog", { signal: c.signal })
      .then((d) => {
        setCatalog(d);
        const now = Date.now();
        const current = d.terms.find(
          (t) =>
            t.status === "OPEN" &&
            new Date(t.startDate).getTime() <= now &&
            new Date(t.endDate).getTime() + 86400000 > now,
        );
        if (!catalog && current && view !== "questions") setTerm(current.id);
      })
      .catch((e) => setError(failure(e)));
    return () => c.abort();
  }, [catalogRevision]);
  useEffect(() => {
    setPage(1);
    setSelected("");
    setDetail(null);
    setTab("ALL");
    setStatus("");
    setKind("");
    setExpanded("");
    setChecked([]);
  }, [view]);
  useEffect(() => {
    if (!catalog?.canCreate) return;
    const c = new AbortController(),
      p = new URLSearchParams({
        page: String(page),
        tab: view === "results" ? "RESULTS" : tab,
      });
    for (const [k, v] of Object.entries({
      subjectId: subject,
      grade: view === "questions" ? grade : "",
      topic: view === "questions" ? topic : "",
      kind: view === "questions" ? kind : "",
      difficulty: view === "questions" ? difficulty : "",
      bankStatus: view === "questions" ? status : "",
      status: view === "results" ? status : "",
      listState: view === "list" ? status : "",
      purpose: view !== "questions" ? purpose : "",
      termId: term,
      classId: view !== "questions" ? classId : "",
      q: search,
    }))
      if (v) p.set(k, v);
    if (view === "questions") p.delete("tab");
    setLoading(true);
    setError("");
    api<BankPage & StudioPage>(
      (view === "questions" ? "/exam-studio/bank?" : "/exam-studio/list?") + p,
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        if (view === "questions") setBank(d);
        else setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(failure(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [
    catalog,
    page,
    view,
    tab,
    subject,
    grade,
    topic,
    kind,
    difficulty,
    status,
    purpose,
    term,
    classId,
    search,
    revision,
  ]);
  useEffect(() => {
    if (!selected) return;
    const c = new AbortController();
    setDetailLoading(true);
    api<StudioDetail>("/exam-studio/" + selected + "/detail", {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) {
          setDetail(d);
          setQueueIndex((n) =>
            Math.min(
              n,
              Math.max(0, (d.gradingQueue?.length || d.queue.length) - 1),
            ),
          );
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(failure(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setDetailLoading(false);
      });
    return () => c.abort();
  }, [selected, revision]);
  useEffect(() => {
    if (!catalog?.canCreate || view !== "list" || !calendar || !month) return;
    const c = new AbortController(),
      p = new URLSearchParams({ month });
    for (const [k, v] of Object.entries({
      subjectId: subject,
      termId: term,
      classId,
      listState: status,
      purpose,
      tab,
      q: search,
    }))
      if (v) p.set(k, v);
    api<{ items: typeof calendarRows }>("/exam-studio/calendar?" + p, {
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setCalendarRows(d.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(failure(e));
      });
    return () => c.abort();
  }, [
    catalog,
    view,
    calendar,
    month,
    subject,
    term,
    classId,
    status,
    purpose,
    tab,
    search,
    revision,
  ]);
  useEffect(
    () => setStudentsVisible(8),
    [selected, studentClass, studentStatus],
  );
  async function perform(fn: () => Promise<unknown>, message = "Saqlandi.") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      setNotice(message);
      refresh();
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  function choose(id: string) {
    setSelected(id);
    setDetail(null);
    setStudentClass("");
    setStudentStatus("");
    setQueueIndex(0);
    setQueueReason("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function done() {
    setForm(null);
    setEditing(undefined);
    refresh();
    setNotice("Saqlandi.");
  }
  async function exportExam(kind: string, variantId?: string) {
    if (!detail) return;
    await perform(
      () => examDownload(detail.exam.id, kind, variantId),
      "Eksport tayyor.",
    );
  }
  async function rowAction(row: ExamResult, action: "grade" | "retake") {
    try {
      setLegacyDetail(await api<ExamDetail>("/exams/" + selected));
      if (action === "grade") setGrading(row);
      else setRetake(row);
    } catch (e) {
      setError(failure(e));
    }
  }
  function ask(path: string, label: string) {
    setReason("");
    setReasonAction({ path, label });
  }
  const resetPage = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const label =
    view === "questions"
      ? "Savollar banki"
      : view === "results"
        ? "Natijalar"
        : "Imtihonlar ro‘yxati";
  const e = detail?.exam,
    stats = detail?.stats,
    queue = currentManual,
    all = data?.items || [],
    sum = data?.summary,
    resultsAverage = all.filter((e) => e.stats.average !== null),
    filteredStudents = (detail?.rows || []).filter(
      (r) =>
        (!studentClass || r.classCode === studentClass) &&
        (!studentStatus || r.state === studentStatus),
    ),
    avg = resultsAverage.length
      ? resultsAverage.reduce((n, e) => n + (e.stats.average || 0), 0) /
        resultsAverage.length
      : null;
  const questionPosition = (q: StudioDetail["questionAnalysis"][number]) =>
    q.number === null
      ? ""
      : `№${q.number ?? (detail?.questionAnalysis.findIndex((a) => a.id === q.id) ?? 0) + 1} · `;
  if (catalog && !catalog.canCreate) return <>{fallback}</>;
  return (
    <div data-ui="workspace"
      className={`${s.studio} ${s.referenceList} ${view === "questions" ? s.referenceBank : ""} ${view === "results" || selected ? s.referenceResults : ""} ${selected ? s.referenceDetail : ""}`}
    >
      <div className={s.breadcrumb}>
        <Link href="/dashboard/exams">Imtihonlar</Link>
        <span>›</span>
        {selected ? (
          <>
            <UiButton
              className={s.subtle}
              onClick={() => {
                setSelected("");
                setDetail(null);
              }}
            >
              Natijalar
            </UiButton>
            <span>›</span>
            <span>{e?.name || "Yuklanmoqda…"}</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </div>
      {error && (
        <div className={`${s.alert} ${s.error}`} role="alert">
          {error}{" "}
          <StudioButton
            onClick={() => {
              setCatalogRevision((n) => n + 1);
              refresh();
            }}
            disabled={busy}
          >
            Qayta urinish
          </StudioButton>
        </div>
      )}
      {notice && (
        <div className={`${s.alert} ${s.success}`} role="status">
          {notice}
        </div>
      )}
      {!catalog ? (
        <div className={s.empty}>
          {error ? "Bo‘lim ochilmadi." : "Imtihonlar yuklanmoqda…"}
        </div>
      ) : selected ? (
        !detail ? (
          <div className={s.empty}>Natijalar ochilmoqda…</div>
        ) : (
          <>
            <UiPageHeader className={s.header}>
              <div>
                <h1>{e!.name}</h1>
                <p>
                  {detail.scopes.map((c) => c.name).join(", ")} ·{" "}
                  {dateTime(e!.startsAt, true).split(" · ")[0]} ·{" "}
                  {e!.mode === "ONLINE" ? "onlayn" : "qog‘ozda"} ·{" "}
                  {detail.questionCount} savol · {detail.maxPoints} ball ·{" "}
                  {e!.duration} daqiqa
                </p>
              </div>
              <div className={s.actions}>
                <details className={s.rowMenu}>
                  <summary className={s.button}>Eksport (Excel / PDF)</summary>
                  <div className={s.menu}>
                    <UiButton onClick={() => void exportExam("RESULTS_XLSX")}>
                      Excel
                    </UiButton>
                    <UiButton onClick={() => void exportExam("RESULTS_PDF")}>
                      PDF
                    </UiButton>
                    {detail.variants?.map((v) => (
                      <Fragment key={v.id}>
                        <UiButton
                          onClick={() => void exportExam("QUESTIONS", v.id)}
                        >
                          {v.name} · Savollar PDF
                        </UiButton>
                        <UiButton
                          onClick={() => void exportExam("ANSWER_SHEET", v.id)}
                        >
                          Javob varaqasi PDF
                        </UiButton>
                        {detail.manage && (
                          <UiButton onClick={() => void exportExam("KEY", v.id)}>
                            Javob kaliti PDF
                          </UiButton>
                        )}
                      </Fragment>
                    ))}
                  </div>
                </details>
                <StudioButton
                  disabled={!manualQueue.length}
                  onClick={() => {
                    const analysis = document.getElementById("exam-analysis");
                    if (analysis instanceof HTMLDetailsElement) analysis.open = true;
                    document.getElementById("exam-manual-grading")?.scrollIntoView({behavior: "smooth", block: "center"});
                  }}
                >
                  Qo‘lda baholash ({manualQueue.length})
                </StudioButton>
                {e!.status === "DRAFT" && e!.settings.selection && (
                  <StudioButton onClick={() => setForm("edit")}>
                    Qoralamani tahrirlash
                  </StudioButton>
                )}
                {detail.manage && e!.status === "DRAFT" ? (
                  <StudioButton
                    primary
                    onClick={() => ask("plan", "Imtihonni nashr etish")}
                  >
                    Nashr etish
                  </StudioButton>
                ) : detail.manage && e!.status === "PLANNED" ? (
                  <StudioButton
                    primary
                    disabled={new Date(e!.endsAt) > new Date()}
                    onClick={() => ask("grading", "Baholashni ochish")}
                  >
                    Baholashni ochish
                  </StudioButton>
                ) : detail.manage && e!.status === "GRADING" ? (
                  <StudioButton
                    primary
                    disabled={
                      detailLoading ||
                      !!detail.queue.length ||
                      detail.rows.some(
                        (r) => !["GRADED", "ABSENT"].includes(r.state),
                      ) ||
                      busy
                    }
                    onClick={() =>
                      ask(
                        "transfer",
                        e!.countInJournal
                          ? "Jurnalga o‘tkazish"
                          : "Natijalarni tasdiqlash",
                      )
                    }
                  >
                    {e!.countInJournal
                      ? "Jurnalga o‘tkazish"
                      : "Natijalarni tasdiqlash"}
                  </StudioButton>
                ) : detail.manage && e!.status === "APPROVED" ? (
                  <StudioButton
                    primary
                    onClick={() => ask("publish", "Natijalarni e’lon qilish")}
                  >
                    E’lon qilish
                  </StudioButton>
                ) : detail.transferred ? (
                  <Badge tone="green">Jurnalga o‘tkazildi ✓</Badge>
                ) : null}
                {(detail.manage ||
                  (detail.canGrade &&
                    ["APPROVED", "PUBLISHED"].includes(e!.status))) && (
                  <details className={s.rowMenu}>
                    <summary aria-label="Imtihon amallari">···</summary>
                    <div className={`${s.menu} ${s.resultMenu}`}>
                      <div className={s.actions}>
                        {detail.canGrade &&
                          ["APPROVED", "PUBLISHED"].includes(e!.status) && (
                            <StudioButton
                              onClick={() =>
                                ask(
                                  "reopen",
                                  "Natijani tuzatish uchun qayta ochish",
                                )
                              }
                            >
                              Baho tuzatish
                            </StudioButton>
                          )}
                        {detail.manage &&
                          e!.purpose === "LEVEL" &&
                          ["APPROVED", "PUBLISHED"].includes(e!.status) && (
                            <StudioButton
                              primary
                              onClick={() => setForm("levels")}
                            >
                              Daraja guruhlariga uzatish
                            </StudioButton>
                          )}
                        {detail.manage &&
                          ["PUBLISHED", "APPROVED"].includes(e!.status) && (
                            <StudioButton
                              onClick={() =>
                                ask("archive", "Imtihonni arxivlash")
                              }
                            >
                              Arxivlash
                            </StudioButton>
                          )}
                        {detail.manage &&
                          !["CANCELLED", "ARCHIVED"].includes(e!.status) && (
                            <StudioButton
                              onClick={() =>
                                ask("cancel", "Imtihonni bekor qilish")
                              }
                            >
                              Bekor qilish
                            </StudioButton>
                          )}
                      </div>
                    </div>
                  </details>
                )}
              </div>
            </UiPageHeader>
            <div className={`${s.stats} ${s.five}`}>
              <Stat
                label="Qatnashdi"
                value={`${stats!.participated} / ${stats!.total}`}
              />
              <Stat
                label="O‘rtacha ball"
                value={averageNumber(stats!.average)}
                tone="textBlue"
              />
              <Stat
                label="Eng yuqori"
                value={number(stats!.highest)}
                tone="textGreen"
              />
              <Stat
                label="Eng past"
                value={number(stats!.lowest)}
                tone="textRed"
              />
              <Stat
                label="O‘tish bali (56) dan o‘tdi"
                value={
                  stats!.graded
                    ? Math.round((stats!.passed * 100) / stats!.graded) + "%"
                    : "—"
                }
                note={`${stats!.passed} / ${stats!.graded}`}
              />
            </div>
            <details data-ui="analysis" id="exam-analysis"><summary>Tahlil va qo‘lda baholash</summary>
            <div className={s.detailGrid}>
              <UiCard as="section" className={s.panel}>
                <UiPageHeader level="card" as="div" className={s.panelHeading}>
                  <h2>Ball taqsimoti</h2>
                  <small>{stats!.graded} o‘quvchi</small>
                </UiPageHeader>
                <div className={s.chart}>
                  {detail.distribution.map((v, i) => (
                    <div className={s.chartCol} key={i}>
                      <b>{v}</b>
                      <div
                        style={{
                          height: `calc(${v / Math.max(1, ...detail.distribution)} * var(--chart-height))`,
                          minHeight: v ? undefined : 0,
                          background: colors[i],
                        }}
                      />
                      <span>{bins[i]}</span>
                    </div>
                  ))}
                </div>
                <div className={s.classCompare}>
                  <h3 className={s.muted}>Sinflar taqqoslash</h3>
                  {detail.classes.map((c, i) => (
                    <div className={s.classBar} key={c.code}>
                      <span>{c.code}</span>
                      <div>
                        <i
                          style={{
                            width: (c.average || 0) + "%",
                            background: colors[i % 2 ? 2 : 3],
                          }}
                        />
                      </div>
                      <span>{averageNumber(c.average)}</span>
                    </div>
                  ))}
                </div>
              </UiCard>
              <UiCard as="section" className={s.panel}>
                <UiPageHeader level="card" as="div" className={s.panelHeading}>
                  <h2>Savollar tahlili</h2>
                  <small>to‘g‘ri javob foizi</small>
                </UiPageHeader>
                <p className={s.analysisLabel}>Eng qiyin savollar</p>
                {[...detail.questionAnalysis]
                  .filter((q) => q.correctPercent !== null)
                  .sort((a, b) => a.correctPercent! - b.correctPercent!)
                  .slice(0, 3)
                  .map((q, i) => (
                    <div className={s.analysisRow} key={q.id}>
                      <span>
                        {questionPosition(q)}
                        {q.text}
                      </span>
                      <Badge tone={q.correctPercent! < 40 ? "red" : "amber"}>
                        {q.correctPercent}%
                      </Badge>
                    </div>
                  ))}
                <p className={s.analysisLabel}>Eng oson savollar</p>
                {[...detail.questionAnalysis]
                  .filter((q) => q.correctPercent !== null)
                  .sort((a, b) => b.correctPercent! - a.correctPercent!)
                  .slice(0, 2)
                  .map((q) => (
                    <div className={s.analysisRow} key={q.id}>
                      <span>
                        {questionPosition(q)}
                        {q.text}
                      </span>
                      <Badge tone="green">{q.correctPercent}%</Badge>
                    </div>
                  ))}
                {!detail.questionAnalysis.some(
                  (q) => q.correctPercent !== null,
                ) && <p className={s.empty}>Baholangan javoblar hali yo‘q.</p>}
                <p className={s.note}>
                  Past foizli savollarni mavzuni qayta tushuntirish uchun
                  ishlating.
                </p>
              </UiCard>
              <UiCard as="section"
                className={`${s.panel} ${s.grading}`}
                id="exam-manual-grading"
              >
                <UiPageHeader level="card" as="div" className={s.panelHeading}>
                  <h2>Qo‘lda baholash</h2>
                  <Badge tone="amber">
                    {queue ? queueIndex + 1 : 0} / {manualQueue.length}
                  </Badge>
                </UiPageHeader>
                {queue ? (
                  <>
                    <p className={s.muted}>
                      {queue.number ? `№${queue.number} · ` : ""}Ochiq savol ·{" "}
                      {queue.maxPoints} ball
                    </p>
                    <h3>{queue.text}</h3>
                    <strong className={s.muted}>
                      {queue.student} · {queue.classCode} javobi
                    </strong>
                    <div className={s.answerBox}>{queue.answer}</div>
                    <p className={s.muted}>Ball</p>
                    <div className={s.scores}>
                      {queue.maxPoints <= 10 ? (
                        Array.from({ length: queue.maxPoints + 1 }, (_, n) => (
                          <UiButton
                            key={n}
                            className={score === n ? s.chosen : ""}
                            aria-pressed={score === n}
                            disabled={busy || detailLoading}
                            onClick={() => setScore(n)}
                          >
                            {n}
                          </UiButton>
                        ))
                      ) : (
                        <UiInput
                          aria-label="Javob bali"
                          disabled={busy || detailLoading}
                          type="number"
                          min={0}
                          max={queue.maxPoints}
                          value={score ?? ""}
                          onChange={(ev) =>
                            setScore(
                              ev.target.value === ""
                                ? null
                                : Number(ev.target.value),
                            )
                          }
                        />
                      )}
                    </div>
                    {detail.correctionRequired && (
                      <label className={s.gradeReason}>
                        Tuzatish sababi
                        <UiInput
                          minLength={5}
                          maxLength={300}
                          value={queueReason}
                          disabled={busy || detailLoading}
                          onChange={(ev) => setQueueReason(ev.target.value)}
                        />
                      </label>
                    )}
                    <div className={s.actions}>
                      <StudioButton
                        disabled={queueIndex === 0 || busy || detailLoading}
                        onClick={() => {
                          setQueueIndex((n) => n - 1);
                          setScore(null);
                          setQueueReason("");
                        }}
                      >
                        ‹ Oldingi
                      </StudioButton>
                      <StudioButton
                        primary
                        disabled={
                          e!.status !== "GRADING" ||
                          !detail.canGrade ||
                          score === null ||
                          !Number.isInteger(score) ||
                          score < 0 ||
                          score > queue.maxPoints ||
                          busy ||
                          detailLoading ||
                          (!!detail.correctionRequired &&
                            queueReason.trim().length < 5)
                        }
                        onClick={() =>
                          void perform(async () => {
                            await post("/exam-studio/" + e!.id + "/grade", {
                              attemptId: queue.attemptId,
                              questionId: queue.questionId,
                              version: queue.version,
                              points: score,
                              reason: queueReason.trim(),
                            });
                            setQueueIndex((n) =>
                              Math.min(n + 1, manualQueue.length - 1),
                            );
                            setScore(null);
                          }, "Javob baholandi.")
                        }
                      >
                        Saqlash va keyingi ›
                      </StudioButton>
                    </div>
                  </>
                ) : (
                  <p className={s.empty}>Ochiq javoblar baholangan. ✓</p>
                )}
              </UiCard>
            </div>
            </details>
            <UiCard as="section" className={`${s.panel} ${s.studentPanel}`}>
              <UiPageHeader level="card" as="div" className={s.panelHeading}>
                <h2>O‘quvchilar natijasi</h2>
                <div data-ui="filters" className={s.filters}>
                  <UiSelect
                    aria-label="O‘quvchilar sinfi"
                    value={studentClass}
                    onChange={(ev) => setStudentClass(ev.target.value)}
                  >
                    <option value="">Sinf</option>
                    {detail.classes.map((c) => (
                      <option key={c.code}>{c.code}</option>
                    ))}
                  </UiSelect>
                  <UiSelect
                    aria-label="Natija holati"
                    value={studentStatus}
                    onChange={(ev) => setStudentStatus(ev.target.value)}
                  >
                    <option value="">Holat</option>
                    <option value="GRADED">Baholangan</option>
                    <option value="PENDING">Baholash kutilmoqda</option>
                    <option value="ABSENT">Qatnashmadi</option>
                  </UiSelect>
                </div>
              </UiPageHeader>
              <div data-ui="table-scroll" className={s.tableWrap}>
                <UiTable kind="default" scroll={false} className={s.studentTable}>
                  <colgroup>
                    {[52.2, 5.4, 7.3, 15, 18.5, 1.6].map((w, i) => (
                      <col key={i} style={{ width: w + "%" }} />
                    ))}
                  </colgroup>
                  <thead>
                    <UiTableRow>
                      {["O‘quvchi", "Sinf", "Ball", "Vaqt", "Holat", ""].map(
                        (t, i) => (
                          <UiTableHeadCell key={i}>{t}</UiTableHeadCell>
                        ),
                      )}
                    </UiTableRow>
                  </thead>
                  <tbody>
                    {filteredStudents.slice(0, studentsVisible).map((r) => (
                      <UiTableRow key={r.studentId}>
                        <UiTableCell>
                          <strong>{r.studentName}</strong>
                        </UiTableCell>
                        <UiTableCell>{r.classCode}</UiTableCell>
                        <UiTableCell>
                          <strong
                            className={`${s.studentScore} ${r.percent === null ? "" : r.percent >= 80 ? s.textGreen : r.percent >= 70 ? s.textBlue : r.percent >= 56 ? s.textAmber : s.textRed}`}
                          >
                            {number(r.percent)}
                          </strong>
                        </UiTableCell>
                        <UiTableCell className={s.muted}>
                          {r.minutes === null ? "—" : r.minutes + " daq"}
                          {r.timedOut ? " · vaqt tugadi" : ""}
                          {!!r.focusEvents && (
                            <span
                              className={s.focusNote}
                              title="Boshqa oynaga o‘tish qaydlari"
                            >
                              <Badge tone="amber">Oyna: {r.focusEvents}</Badge>
                            </span>
                          )}
                        </UiTableCell>
                        <UiTableCell>
                          <ResultBadge row={r} />
                        </UiTableCell>
                        <UiTableCell>
                          {detail.canGrade && (
                            <details className={s.rowMenu}>
                              <summary aria-label={r.studentName + " amallari"}>
                                ···
                              </summary>
                              <div className={s.menu}>
                                <UiButton
                                  onClick={() => void rowAction(r, "grade")}
                                >
                                  {e!.status === "GRADING"
                                    ? "Baholash / holat"
                                    : "Urinishlar tarixi"}
                                </UiButton>
                                {detail.manage &&
                                  e!.status === "GRADING" &&
                                  ["ABSENT", "GRADED"].includes(r.state) && (
                                    <UiButton
                                      onClick={() =>
                                        void rowAction(r, "retake")
                                      }
                                    >
                                      Qayta topshirish
                                    </UiButton>
                                  )}
                              </div>
                            </details>
                          )}
                        </UiTableCell>
                      </UiTableRow>
                    ))}
                  </tbody>
                </UiTable>
              </div>
              {filteredStudents.length > studentsVisible && (
                <div className={s.moreStudents}>
                  <UiButton
                    type="button"
                    onClick={() => setStudentsVisible(filteredStudents.length)}
                  >
                    ⋮ yana {filteredStudents.length - studentsVisible} o‘quvchi
                  </UiButton>
                </div>
              )}
              {!filteredStudents.length && (
                <p className={s.empty}>
                  {detail.rows.length
                    ? "Filtrga mos o‘quvchi topilmadi."
                    : "Nashr etilgach o‘quvchilar ro‘yxati shakllanadi."}
                </p>
              )}
              {detail.rows.some((r) => r.state === "ABSENT") && (
                <p className={s.absence}>
                  {detail.rows
                    .filter((r) => r.state === "ABSENT")
                    .map(
                      (r) =>
                        r.studentName +
                        ": " +
                        (r.excused
                          ? "sababli yo‘qlik, qayta topshirish huquqi avtomatik belgilangan."
                          : "sababsiz yo‘qlik, qayta topshirish zavuch qarori bilan."),
                    )
                    .join(" ")}
                </p>
              )}
            </UiCard>
            <p className={s.note}>
              {detail.queue.length
                ? `“Jurnalga o‘tkazish” ${detail.queue.length} ta ochiq javob baholanmaguncha faol bo‘lmaydi. `
                : ""}
              Baholar “{purposes[e!.purpose]}” turi bilan Elektron jurnalga
              o‘tadi{e!.purpose === "QUARTER" ? " (vazni 25%)" : ""}.
              Tuzatishlar sabab va o‘zgarishlar tarixi bilan saqlanadi.
            </p>
          </>
        )
      ) : (
        <>
          <UiPageHeader className={s.header}>
            <div>
              <h1>{label}</h1>
              <p>
                {view === "questions"
                  ? "Fan, sinf va mavzu bo‘yicha savollar to‘plami"
                  : view === "results"
                    ? "Imtihon natijalari, tahlil va jurnalga o‘tkazish"
                    : "Nazorat ishlari, chorak imtihonlari va testlar"}
              </p>
            </div>
            <div className={s.actions}>
              {view === "questions" ? (
                <>
                  <StudioButton onClick={() => setForm("import")}>
                    Excel import
                  </StudioButton>
                  <details className={s.rowMenu}>
                    <summary className={s.button}>Eksport</summary>
                    <div className={s.menu}>
                      <UiButton
                        onClick={() =>
                          void perform(
                            () =>
                              bankDownload("xlsx", false, {
                                subjectId: subject,
                                grade,
                                topic,
                                kind,
                                difficulty,
                                bankStatus: status,
                                q: search,
                              }),
                            "Excel tayyor.",
                          )
                        }
                      >
                        Excel (.xlsx)
                      </UiButton>
                      <UiButton
                        onClick={() =>
                          void perform(
                            () =>
                              bankDownload("docx", false, {
                                subjectId: subject,
                                grade,
                                topic,
                                kind,
                                difficulty,
                                bankStatus: status,
                                q: search,
                              }),
                            "Word tayyor.",
                          )
                        }
                      >
                        Word (.docx)
                      </UiButton>
                    </div>
                  </details>
                  <StudioButton
                    primary
                    onClick={() => {
                      setEditing(undefined);
                      setForm("question");
                    }}
                  >
                    + Savol qo‘shish
                  </StudioButton>
                </>
              ) : view === "list" ? (
                <>
                  <StudioButton onClick={() => setCalendar((v) => !v)}>
                    Kalendar
                  </StudioButton>
                  <StudioButton primary onClick={() => setForm("exam")}>
                    + Imtihon yaratish
                  </StudioButton>
                </>
              ) : (
                <StudioButton
                  disabled={!all.length}
                  onClick={() =>
                    void perform(
                      () =>
                        resultsDownload({
                          q: search,
                          subjectId: subject,
                          classId,
                          purpose,
                          termId: term,
                        }),
                      "Natijalar Excel formatida tayyor.",
                    )
                  }
                >
                  Eksport
                </StudioButton>
              )}
            </div>
          </UiPageHeader>
          {view === "questions" ? (
            <div className={s.bankLayout}>
              <UiCard as="aside" className={`${s.panel} ${s.tree}`}>
                <UiPageHeader level="card" as="div" className={s.treeTitle}>
                  <h2>
                    <UiButton
                      type="button"
                      className={s.treeReset}
                      title="Barcha savollarni ko‘rsatish"
                      onClick={() =>
                        resetPage(() => {
                          setSubject("");
                          setGrade("");
                          setTopic("");
                        })
                      }
                    >
                      Fanlar
                    </UiButton>
                  </h2>
                  <small>{bank?.totalBank ?? 0} savol</small>
                </UiPageHeader>
                {(bank?.tree || []).map((f) => (
                  <details key={f.id} open={subject === f.id}>
                    <summary
                      onClick={(ev) => {
                        ev.preventDefault();
                        resetPage(() => {
                          setSubject(subject === f.id ? "" : f.id);
                          setGrade("");
                          setTopic("");
                        });
                      }}
                    >
                      <span>{f.name}</span>
                      <span>{f.count}</span>
                    </summary>
                    {f.grades.map((g) => (
                      <details
                        key={g.grade}
                        open={subject === f.id && grade === String(g.grade)}
                      >
                        <summary
                          onClick={(ev) => {
                            ev.preventDefault();
                            resetPage(() => {
                              setSubject(f.id);
                              setGrade(
                                grade === String(g.grade)
                                  ? ""
                                  : String(g.grade),
                              );
                              setTopic("");
                            });
                          }}
                        >
                          <span>{g.grade}-sinf</span>
                          <span>{g.count}</span>
                        </summary>
                        <div className={s.treeTopics}>
                          {g.topics.map((t) => (
                            <UiButton plain
                              className={
                                subject === f.id &&
                                grade === String(g.grade) &&
                                topic === t.name
                                  ? s.treeSelected
                                  : ""
                              }
                              key={t.name}
                              onClick={() =>
                                resetPage(() => {
                                  setSubject(f.id);
                                  setGrade(String(g.grade));
                                  setTopic(t.name);
                                })
                              }
                            >
                              <span>{t.name}</span>
                              <span>{t.count}</span>
                            </UiButton>
                          ))}
                        </div>
                      </details>
                    ))}
                  </details>
                ))}
                <StudioButton
                  className={s.treeAdd}
                  onClick={() => setForm("topic")}
                >
                  + Mavzu qo‘shish
                </StudioButton>
              </UiCard>
              <UiCard as="section" className={s.panel}>
                <UiPageHeader level="card" as="div" className={s.bankHeading}>
                  <h2>
                    {[
                      catalog.subjects.find((f) => f.id === subject)?.name,
                      grade ? grade + "-sinf" : "",
                      topic,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Barcha savollar"}
                  </h2>
                  <small>
                    {bank?.total ?? 0} savol · tasdiqlangan{" "}
                    {bank?.approved ?? 0} · qoralama {bank?.drafts ?? 0}
                  </small>
                  {bank?.manage && (
                    <details className={`${s.rowMenu} ${s.bankSettings}`}>
                      <summary aria-label="Bank sozlamalari">···</summary>
                      <div className={s.menu}>
                        <UiButton onClick={() => setForm("policy")}>
                          Tasdiqlash sozlamalari
                        </UiButton>
                      </div>
                    </details>
                  )}
                </UiPageHeader>
                <div data-ui="filters" className={s.filters}>
                  <UiInput
                    aria-label="Savol qidirish"
                    maxLength={100}
                    placeholder="Savol matni yoki kodi bo‘yicha qidirish..."
                    value={search}
                    onChange={(ev) =>
                      resetPage(() => setSearch(ev.target.value))
                    }
                  />
                  <Select
                    label="Tur"
                    value={kind}
                    values={questionKinds}
                    change={(v) => resetPage(() => setKind(v))}
                  />
                  <Select
                    label="Qiyinlik"
                    value={difficulty}
                    values={difficulties}
                    change={(v) => resetPage(() => setDifficulty(v))}
                  />
                  <Select
                    label="Holat"
                    value={status}
                    values={bankStates}
                    change={(v) => resetPage(() => setStatus(v))}
                  />
                </div>
                <div data-ui="table-scroll" className={s.tableWrap}>
                  <UiTable kind="default" scroll={false} className={s.bankTable}>
                    <colgroup>
                      {[2, 8, 37, 12, 8, 4, 12, 15, 2].map((width, i) => (
                        <col key={i} style={{ width: width + "%" }} />
                      ))}
                    </colgroup>
                    <thead>
                      <UiTableRow>
                        {[
                          "",
                          "Kod",
                          "Savol",
                          "Tur",
                          "Qiyin",
                          "Ball",
                          "Ishlatilgan",
                          "Holat",
                          "",
                        ].map((t, i) => (
                          <UiTableHeadCell key={i}>{t}</UiTableHeadCell>
                        ))}
                      </UiTableRow>
                    </thead>
                    <tbody>
                      {bank?.items.map((q) => (
                        <Fragment key={q.id}>
                          <UiTableRow className={expanded === q.id ? s.selected : ""}>
                            <UiTableCell>
                              <UiInput
                                type="checkbox"
                                aria-label={q.code + " ni belgilash"}
                                disabled={
                                  !q.canEdit || q.status === "ARCHIVED" || busy
                                }
                                checked={checked.includes(q.id)}
                                onChange={(ev) =>
                                  setChecked((v) =>
                                    ev.target.checked
                                      ? [...v, q.id]
                                      : v.filter((x) => x !== q.id),
                                  )
                                }
                              />
                            </UiTableCell>
                            <UiTableCell className={s.code}>{q.code}</UiTableCell>
                            <UiTableCell>
                              <UiButton
                                className={s.nameButton}
                                aria-expanded={expanded === q.id}
                                onClick={() =>
                                  setExpanded((v) => (v === q.id ? "" : q.id))
                                }
                              >
                                <QuestionInline text={q.text} />
                              </UiButton>
                            </UiTableCell>
                            <UiTableCell className={s.muted}>{questionKinds[q.kind]}</UiTableCell>
                            <UiTableCell>
                              <Badge
                                tone={
                                  q.difficulty === "EASY"
                                    ? "green"
                                    : q.difficulty === "HARD"
                                      ? "red"
                                      : "blue"
                                }
                              >
                                {difficulties[q.difficulty]}
                              </Badge>
                            </UiTableCell>
                            <UiTableCell>{q.maxPoints}</UiTableCell>
                            <UiTableCell className={s.muted}>
                              {q.used} ·{" "}
                              {q.correctPercent === null
                                ? "—"
                                : q.correctPercent + "%"}
                              {q.reviewDifficulty && (
                                <span title="Qiyinlikni qayta ko‘rib chiqing">
                                  {" "}
                                  ⚑
                                </span>
                              )}
                            </UiTableCell>
                            <UiTableCell>
                              <Badge
                                tone={
                                  q.status === "APPROVED"
                                    ? "green"
                                    : q.status === "REVIEW"
                                      ? "amber"
                                      : "gray"
                                }
                              >
                                {bankStates[q.status]}
                              </Badge>
                            </UiTableCell>
                            <UiTableCell>
                              <details className={s.rowMenu}>
                                <summary aria-label={q.code + " amallari"}>
                                  ···
                                </summary>
                                <div className={s.menu}>
                                  {q.canEdit && (
                                    <UiButton
                                      onClick={() => {
                                        setEditing(q);
                                        setForm("question");
                                      }}
                                    >
                                      Tahrirlash
                                    </UiButton>
                                  )}
                                  {q.canApprove && q.status !== "APPROVED" && (
                                    <UiButton
                                      onClick={() =>
                                        void perform(() =>
                                          post(
                                            "/exam-studio/bank/" +
                                              q.id +
                                              "/status",
                                            {
                                              version: q.version,
                                              status: "APPROVED",
                                              reason:
                                                "Savol tekshirildi va tasdiqlandi",
                                            },
                                          ),
                                        )
                                      }
                                    >
                                      Tasdiqlash
                                    </UiButton>
                                  )}
                                  {q.canEdit && q.status !== "ARCHIVED" && (
                                    <UiButton
                                      onClick={() =>
                                        void perform(() =>
                                          post(
                                            "/exam-studio/bank/" +
                                              q.id +
                                              "/status",
                                            {
                                              version: q.version,
                                              status: "ARCHIVED",
                                              reason:
                                                "Savol bank arxiviga o‘tkazildi",
                                            },
                                          ),
                                        )
                                      }
                                    >
                                      Arxivlash
                                    </UiButton>
                                  )}
                                </div>
                              </details>
                            </UiTableCell>
                          </UiTableRow>
                          {expanded === q.id && (
                            <UiTableRow className={s.expand}>
                              <UiTableCell colSpan={9}>
                                <div className={s.preview}>
                                  <div>
                                    <h3>Savol ko‘rinishi</h3>
                                    {/\|\s*:?-{3,}/.test(q.text) && (
                                      <QuestionContent text={q.text} />
                                    )}
                                    {q.image && (
                                      <img src={q.image} alt="Savol rasmi" />
                                    )}
                                    {q.options.map((v, i) => {
                                      const correct =
                                        q.answer === i ||
                                        (Array.isArray(q.answerData) &&
                                          q.answerData.includes(i));
                                      return (
                                        <div
                                          key={i}
                                          className={`${s.option} ${correct ? s.correct : ""}`}
                                        >
                                          <b>{String.fromCharCode(65 + i)}</b>
                                          <span>
                                            {v}
                                            {correct ? " ✓ to‘g‘ri javob" : ""}
                                          </span>
                                        </div>
                                      );
                                    })}
                                    {q.kind === "SHORT" && (
                                      <p>
                                        To‘g‘ri javob:{" "}
                                        {!Array.isArray(q.answerData) &&
                                          q.answerData?.value}
                                      </p>
                                    )}
                                    {q.kind === "WRITTEN" && (
                                      <p>Ochiq javob qo‘lda baholanadi.</p>
                                    )}
                                  </div>
                                  <div>
                                    <h3>Tushuntirish va statistika</h3>
                                    <p>
                                      {q.explanation ||
                                        "Tushuntirish kiritilmagan."}
                                    </p>
                                    <div className={s.actions}>
                                      <Badge tone="blue">
                                        {q.used} marta ishlatilgan
                                      </Badge>
                                      <Badge tone="green">
                                        {q.correctPercent === null
                                          ? "Hali javoblar yo‘q"
                                          : q.correctPercent +
                                            "% to‘g‘ri javob"}
                                      </Badge>
                                    </div>
                                    {q.reviewDifficulty && (
                                      <p className={s.warning}>
                                        To‘g‘ri javob foizi asosida qiyinlikni
                                        qayta ko‘rib chiqing.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </UiTableCell>
                            </UiTableRow>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </UiTable>
                </div>
                {!bank?.items.length && (
                  <p className={s.empty}>
                    {loading
                      ? "Savollar yuklanmoqda…"
                      : "Bu mavzuda savollar hali yo‘q. “Savol qo‘shish” orqali boshlang."}
                  </p>
                )}
                <div className={s.foot}>
                  <span>
                    {bank?.total
                      ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, bank.total)} / ${bank.total} savol`
                      : "0 savol"}
                  </span>
                  <div className={s.actions}>
                    <StudioButton
                      disabled={!checked.length || busy}
                      onClick={() =>
                        void perform(async () => {
                          for (const id of checked) {
                            const q = bank?.items.find((q) => q.id === id);
                            if (q && q.canEdit)
                              await post(
                                "/exam-studio/bank/" + id + "/status",
                                {
                                  version: q.version,
                                  status: "ARCHIVED",
                                  reason: "Belgilangan savollar arxivlandi",
                                },
                              );
                          }
                          setChecked([]);
                        })
                      }
                    >
                      Belgilanganlarni: arxivlash ▾
                    </StudioButton>
                    <Pager
                      page={page}
                      hasNext={!!bank?.hasNext}
                      setPage={setPage}
                    />
                  </div>
                </div>
              </UiCard>
            </div>
          ) : (
            <>
              <div className={s.stats}>
                {view === "list" ? (
                  <>
                    <Stat label="Rejalashtirilgan" value={sum?.planned ?? 0} />
                    <Stat
                      label="Bugun"
                      value={sum?.today ?? 0}
                      note={`${sum?.running ?? 0} ta davom etmoqda`}
                      tone="textGreen"
                    />
                    <Stat
                      label="Baholash kutilmoqda"
                      value={sum?.grading ?? 0}
                      tone="textAmber"
                      warning
                    />
                    <Stat
                      label="Natijasi e’lon qilingan (chorak)"
                      value={sum?.published ?? 0}
                    />
                  </>
                ) : (
                  <>
                    <Stat
                      label={
                        term
                          ? "O‘tkazilgan imtihonlar (chorak)"
                          : "O‘tkazilgan imtihonlar"
                      }
                      value={data?.resultSummary?.exams ?? data?.total ?? 0}
                    />
                    <Stat
                      label="O‘rtacha ball"
                      value={averageNumber(
                        data?.resultSummary?.average ??
                          (avg === null ? null : Math.round(avg * 10) / 10),
                      )}
                      note="100 ballik shkala"
                    />
                    <Stat
                      label="Qatnashish"
                      value={
                        data?.resultSummary
                          ? data.resultSummary.total
                            ? Math.round(
                                (data.resultSummary.participated * 100) /
                                  data.resultSummary.total,
                              ) + "%"
                            : "—"
                          : all.reduce((n, e) => n + e.stats.total, 0)
                            ? Math.round(
                                (all.reduce(
                                  (n, e) => n + e.stats.participated,
                                  0,
                                ) *
                                  100) /
                                  all.reduce((n, e) => n + e.stats.total, 0),
                              ) + "%"
                            : "—"
                      }
                      note={
                        data?.resultSummary?.total &&
                        data.resultSummary.unexcusedAbsent !== undefined
                          ? `sababsiz ${Math.round((data.resultSummary.unexcusedAbsent * 100) / data.resultSummary.total)}%`
                          : undefined
                      }
                      tone="textGreen"
                    />
                    <Stat
                      label="Baholash kutilmoqda"
                      value={data?.resultSummary?.grading ?? sum?.grading ?? 0}
                      note={`${data?.resultSummary?.pending ?? all.reduce((n, e) => n + e.stats.pending, 0)} ta ochiq javob`}
                      tone="textAmber"
                      warning
                    />
                  </>
                )}
              </div>
              <UiCard as="section" className={s.panel}>
                {view === "list" && (
                  <UiTabs as="div" className={s.tabs}>
                    <UiButton
                      className={!calendar ? s.activeTab : ""}
                      onClick={() => setCalendar(false)}
                    >
                      Ro‘yxat
                    </UiButton>
                    <UiButton
                      className={calendar ? s.activeTab : ""}
                      onClick={() => setCalendar(true)}
                    >
                      Kalendar
                    </UiButton>
                  </UiTabs>
                )}
                <div data-ui="filters" className={s.filters}>
                  <UiInput
                    maxLength={100}
                    aria-label="Imtihon qidirish"
                    placeholder="Imtihon nomi bo‘yicha qidirish..."
                    value={search}
                    onChange={(ev) =>
                      resetPage(() => setSearch(ev.target.value))
                    }
                  />
                  {view === "list" && (
                    <Select
                      label="Tur"
                      value={purpose}
                      values={purposes}
                      change={(v) => resetPage(() => setPurpose(v))}
                    />
                  )}
                  <Select
                    label="Fan"
                    value={subject}
                    values={Object.fromEntries(
                      catalog.subjects.map((f) => [f.id, f.name]),
                    )}
                    change={(v) =>
                      resetPage(() => {
                        setSubject(v);
                        setClassId("");
                      })
                    }
                  />
                  <Select
                    label="Sinf"
                    value={classId}
                    values={Object.fromEntries(
                      catalog.courses
                        .filter((c) => !subject || c.subjectId === subject)
                        .map((c) => [c.id, c.name]),
                    )}
                    change={(v) => resetPage(() => setClassId(v))}
                  />
                  {view === "results" && (
                    <Select
                      label="Tur"
                      value={purpose}
                      values={purposes}
                      change={(v) => resetPage(() => setPurpose(v))}
                    />
                  )}
                  {view === "list" && (
                    <Select
                      label="Holat"
                      value={status}
                      values={{
                        RUNNING: "Davom etmoqda",
                        PLANNED: "Rejalashtirilgan",
                        DRAFT: "Qoralama",
                        GRADING: "Baholash kutilmoqda",
                        PUBLISHED: "E’lon qilindi",
                      }}
                      change={(v) => resetPage(() => setStatus(v))}
                    />
                  )}
                  <Select
                    label="Chorak"
                    value={term}
                    values={Object.fromEntries(
                      catalog.terms.map((t) => [t.id, t.name]),
                    )}
                    change={(v) => resetPage(() => setTerm(v))}
                  />
                </div>
                {view === "list" && (
                  <div className={s.pills}>
                    {[
                      ["ALL", "Hammasi", sum?.total ?? data?.total ?? 0],
                      ["TODAY", "Bugun", sum?.today ?? 0],
                      ["PLANNED", "Rejalashtirilgan", sum?.planned ?? 0],
                      ["GRADING", "Baholash kutilmoqda", sum?.grading ?? 0],
                      ["PUBLISHED", "E’lon qilingan", sum?.published ?? 0],
                    ].map(([v, t, n]) => (
                      <UiButton
                        key={v}
                        aria-pressed={tab === v}
                        className={`${s.pill} ${tab === v ? s.pillActive : ""}`}
                        onClick={() => resetPage(() => setTab(String(v)))}
                      >
                        {t} {n}
                      </UiButton>
                    ))}
                  </div>
                )}
                {calendar && view === "list" ? (
                  <>
                    <UiPageHeader level="card" as="div" className={s.panelHeading}>
                      <h2>Imtihonlar kalendari</h2>
                      <UiInput
                        style={{ width: 170 }}
                        type="month"
                        aria-label="Kalendar oyi"
                        value={month}
                        onChange={(ev) => setMonth(ev.target.value)}
                      />
                    </UiPageHeader>
                    <Calendar
                      rows={calendarRows}
                      month={month}
                      choose={choose}
                    />
                  </>
                ) : (
                  <div data-ui="table-scroll" className={s.tableWrap}>
                    <UiTable kind="default" scroll={false} className={s.listTable}>
                      {view === "list" && (
                        <colgroup>
                          {[36.3, 9.4, 6.9, 11.8, 6.5, 7.3, 7.3, 12.9, 1.6].map(
                            (width, i) => (
                              <col key={i} style={{ width: width + "%" }} />
                            ),
                          )}
                        </colgroup>
                      )}
                      {view === "results" && (
                        <colgroup>
                          {[29, 7, 6, 10, 8, 8, 24, 8].map((w, i) => (
                            <col key={i} style={{ width: w + "%" }} />
                          ))}
                        </colgroup>
                      )}
                      <thead>
                        <UiTableRow>
                          {(view === "results"
                            ? [
                                "Imtihon",
                                "Sinf",
                                "Sana",
                                "Qatnashdi",
                                "O‘rtacha",
                                "Taqsimot",
                                "Holat",
                                "",
                              ]
                            : [
                                "Imtihon",
                                "Fan",
                                "Sinf",
                                "Sana va vaqt",
                                "Davom",
                                "Shakl",
                                "Savol · ball",
                                "Holat",
                                "",
                              ]
                          ).map((t, i) => (
                            <UiTableHeadCell key={i}>{t}</UiTableHeadCell>
                          ))}
                        </UiTableRow>
                      </thead>
                      <tbody>
                        {(view === "list" && !showAll
                          ? all.slice(0, 8)
                          : all
                        ).map((row) => (
                          <UiTableRow
                            key={row.id}
                            className={
                              (row.listState || row.status) === "RUNNING" ||
                              (row.status === "PLANNED" &&
                                new Date(row.startsAt) <= new Date() &&
                                new Date(row.endsAt) > new Date())
                                ? s.running
                                : ""
                            }
                          >
                            <UiTableCell>
                              <UiButton
                                className={s.nameButton}
                                onClick={() => choose(row.id)}
                              >
                                {row.name}
                              </UiButton>
                              {view === "list" && (
                                <Badge
                                  tone={
                                    row.purpose === "QUARTER"
                                      ? "purple"
                                      : row.purpose === "LEVEL"
                                        ? "amber"
                                        : row.purpose === "PRACTICE"
                                          ? "gray"
                                          : "blue"
                                  }
                                >
                                  {purposes[row.purpose]}
                                </Badge>
                              )}
                            </UiTableCell>
                            {view === "results" ? (
                              <>
                                <UiTableCell>
                                  {row.scopes.map((c) => c.name).join(", ")}
                                </UiTableCell>
                                <UiTableCell className={s.muted}>
                                  {dateTime(row.startsAt).split(" · ")[0]}
                                </UiTableCell>
                                <UiTableCell>
                                  {row.stats.participated} / {row.stats.total}
                                </UiTableCell>
                                <UiTableCell>
                                  <strong
                                    className={
                                      row.stats.average !== null &&
                                      row.stats.average < 65
                                        ? s.textRed
                                        : row.stats.average !== null &&
                                            row.stats.average < 75
                                          ? s.textAmber
                                          : s.textGreen
                                    }
                                  >
                                    {averageNumber(row.stats.average)}
                                  </strong>
                                </UiTableCell>
                                <UiTableCell>
                                  <MiniBars values={row.distribution} />
                                </UiTableCell>
                                <UiTableCell>
                                  <Badge
                                    tone={
                                      row.status === "GRADING"
                                        ? "amber"
                                        : row.transferred
                                          ? "green"
                                          : "blue"
                                    }
                                  >
                                    {row.status === "GRADING"
                                      ? "Baholash kutilmoqda"
                                      : row.transferred
                                        ? "Jurnalga o‘tkazildi ✓"
                                        : "Jurnalga o‘tkazilmagan"}
                                  </Badge>
                                </UiTableCell>
                                <UiTableCell>
                                  <UiButton
                                    className={s.subtle}
                                    onClick={() => choose(row.id)}
                                  >
                                    Ochish →
                                  </UiButton>
                                </UiTableCell>
                              </>
                            ) : (
                              <>
                                <UiTableCell>{row.subject}</UiTableCell>
                                <UiTableCell>
                                  {row.scopes.map((c) => c.name).join(", ")}
                                </UiTableCell>
                                <UiTableCell>{dateTime(row.startsAt)}</UiTableCell>
                                <UiTableCell className={s.muted}>{row.duration} daq</UiTableCell>
                                <UiTableCell className={s.muted}>
                                  {row.mode === "ONLINE"
                                    ? "Onlayn"
                                    : "Qog‘ozda"}
                                </UiTableCell>
                                <UiTableCell className={s.muted}>
                                  {row.questionCount} · {row.maxPoints}
                                </UiTableCell>
                                <UiTableCell>
                                  <ExamBadge row={row} />
                                </UiTableCell>
                                <UiTableCell>
                                  <UiButton
                                    className={s.ellipsis}
                                    aria-label={row.name + " ni ochish"}
                                    onClick={() => choose(row.id)}
                                  >
                                    ···
                                  </UiButton>
                                </UiTableCell>
                              </>
                            )}
                          </UiTableRow>
                        ))}
                        {view === "list" && !showAll && all.length > 8 && (
                          <UiTableRow>
                            <UiTableCell colSpan={9} className={s.moreExams}>
                              <UiButton
                                type="button"
                                onClick={() => setShowAll(true)}
                              >
                                ⋮ yana {all.length - 8} ta imtihon
                              </UiButton>
                            </UiTableCell>
                          </UiTableRow>
                        )}
                      </tbody>
                    </UiTable>
                  </div>
                )}
                {!all.length && (
                  <p className={s.empty}>
                    {loading
                      ? "Imtihonlar yuklanmoqda…"
                      : "Filtrga mos imtihon topilmadi."}
                  </p>
                )}
                <div className={s.foot}>
                  {view === "results" ? (
                    <Legend />
                  ) : (
                    <span>
                      {data?.total
                        ? `${(page - 1) * 25 + 1}–${Math.min(page * 25, data.total)} / ${data.total} imtihon`
                        : "0 imtihon"}
                    </span>
                  )}
                  <Pager
                    page={page}
                    hasNext={!!data?.hasNext}
                    setPage={setPage}
                  />
                </div>
              </UiCard>
            </>
          )}
          <p className={s.note}>
            {view === "questions"
              ? "Tizim savol statistikasini avtomatik yig‘adi: nechta imtihonda ishlatilgan va necha foiz o‘quvchi to‘g‘ri javob bergan. Ishlatilgan savollar arxivlanadi, tarixi saqlanadi."
              : view === "results"
                ? "Natija “Jurnalga o‘tkazish” bosilgach imtihon turiga mos baho sifatida Elektron jurnalga tushadi va o‘quvchi, ota-onaga ko‘rinadi. Ochiq javoblar baholanmaguncha o‘tkazib bo‘lmaydi."
                : "Imtihon “Nashr etish” bosilgach o‘quvchi va ota-onalarga ko‘rinadi. Natijalar tanlangan baho turi bo‘yicha Elektron jurnalga o‘tkaziladi."}
          </p>
        </>
      )}
      {catalog && form === "edit" && detail && (
        <StudioExamForm
          catalog={catalog}
          initial={detail}
          close={() => setForm(null)}
          saved={(id) => {
            done();
            choose(id);
          }}
        />
      )}
      {catalog && form === "exam" && (
        <StudioExamForm
          catalog={catalog}
          close={() => setForm(null)}
          saved={(id) => {
            done();
            choose(id);
          }}
        />
      )}
      {catalog && form === "topic" && (
        <StudioTopicForm
          catalog={catalog}
          defaults={{ subjectId: subject, grade: Number(grade) || 5 }}
          close={() => setForm(null)}
          saved={(data) => {
            setSubject(data.subjectId);
            setGrade(String(data.grade));
            setTopic(data.topic);
            setPage(1);
            done();
          }}
        />
      )}
      {catalog && form === "question" && (
        <StudioQuestionForm
          catalog={catalog}
          question={editing}
          requiresApproval={bank?.policy.requireApproval}
          defaults={{ subjectId: subject, grade: Number(grade) || 5, topic }}
          close={() => setForm(null)}
          saved={(again, code, count) => {
            refresh();
            setNotice(
              count && count > 1
                ? `${count} ta savol saqlandi.`
                : code
                  ? "Savol saqlandi: " + code
                  : "Savol saqlandi.",
            );
            if (!again) {
              setForm(null);
              setEditing(undefined);
            }
          }}
        />
      )}{" "}
      {form === "levels" && detail && (
        <StudioLevelTransfer
          exam={detail.exam}
          close={() => setForm(null)}
          saved={done}
        />
      )}{" "}
      {form === "policy" && bank && (
        <StudioPolicy
          policy={bank.policy}
          close={() => setForm(null)}
          saved={done}
        />
      )}{" "}
      {form === "import" && (
        <StudioImport close={() => setForm(null)} saved={done} />
      )}
      {legacyDetail && grading && (
        <ExamGradeDialog
          detail={legacyDetail}
          row={grading}
          close={() => setGrading(null)}
          saved={() => {
            setGrading(null);
            refresh();
          }}
        />
      )}
      {retake && (
        <RetakeDialog
          examId={selected}
          row={retake}
          close={() => setRetake(null)}
          saved={() => {
            setRetake(null);
            refresh();
          }}
        />
      )}
      {reasonAction && detail && (
        <StudioDialog
          title={reasonAction.label}
          close={() => {
            if (!busy) setReasonAction(null);
          }}
        >
          <form
            onSubmit={(ev) => {
              ev.preventDefault();
              void perform(async () => {
                await post(
                  (["transfer", "archive", "reopen"].includes(reasonAction.path)
                    ? "/exam-studio/"
                    : "/exams/") +
                    selected +
                    "/" +
                    reasonAction.path,
                  { version: detail.exam.version, reason },
                );
                setReasonAction(null);
              }, "Holat yangilandi.");
            }}
          >
            <p className={s.muted}>
              Amal vakolat va muddat tekshiruvidan o‘tadi, o‘zgarishlar
              jurnaliga yoziladi.
            </p>
            <label className={s.section}>
              Sabab
              <UiTextarea
                autoFocus
                required
                minLength={5}
                maxLength={300}
                rows={3}
                value={reason}
                onChange={(ev) => setReason(ev.target.value)}
              />
            </label>
            <div className={s.modalFooter}>
              <StudioButton
                disabled={busy}
                onClick={() => setReasonAction(null)}
              >
                Orqaga
              </StudioButton>
              <StudioButton type="submit" primary disabled={busy}>
                Tasdiqlash
              </StudioButton>
            </div>
          </form>
        </StudioDialog>
      )}
    </div>
  );
}

function Select({
  label,
  value,
  values,
  change,
}: {
  label: string;
  value: string;
  values: Record<string, string>;
  change: (v: string) => void;
}) {
  return (
    <UiSelect
      aria-label={label}
      value={value}
      onChange={(ev) => change(ev.target.value)}
    >
      <option value="">{label}</option>
      {Object.entries(values).map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </UiSelect>
  );
}
function Pager({
  page,
  hasNext,
  setPage,
}: {
  page: number;
  hasNext: boolean;
  setPage: (n: number) => void;
}) {
  return (
    <div className={s.actions}>
      {page > 1 && (
        <StudioButton onClick={() => setPage(page - 1)}>
          ← Oldingi 25 ta
        </StudioButton>
      )}
      <StudioButton disabled={!hasNext} onClick={() => setPage(page + 1)}>
        Keyingi 25 ta →
      </StudioButton>
    </div>
  );
}
function ExamBadge({ row }: { row: StudioRow }) {
  const state = row.listState || row.status;
  const running =
    state === "RUNNING" ||
    (state === "PLANNED" &&
      new Date(row.startsAt) <= new Date() &&
      new Date(row.endsAt) > new Date());
  return (
    <span data-list-state={running ? "RUNNING" : state}>
      <Badge
        tone={
          running
            ? "green"
            : state === "PLANNED"
              ? "blue"
              : state === "GRADING"
                ? "amber"
                : state === "PUBLISHED"
                  ? "green"
                  : "gray"
        }
      >
        {running
          ? "● Davom etmoqda"
          : (
              {
                DRAFT: "Qoralama",
                PLANNED: "Rejalashtirilgan",
                GRADING: "Baholash kutilmoqda",
                APPROVED: "Tasdiqlangan",
                PUBLISHED: "E’lon qilindi",
                CANCELLED: "Bekor qilingan",
                ARCHIVED: "Arxiv",
              } as Record<string, string>
            )[state]}
      </Badge>
    </span>
  );
}
function ResultBadge({ row }: { row: StudioDetail["rows"][number] }) {
  return (
    <Badge
      tone={
        row.state === "GRADED"
          ? "green"
          : row.state === "ABSENT"
            ? row.excused
              ? "blue"
              : "red"
            : "amber"
      }
    >
      {row.state === "GRADED"
        ? "Baholangan"
        : row.state === "ABSENT"
          ? "Qatnashmadi · " + (row.excused ? "sababli" : "sababsiz")
          : row.state === "NOT_STARTED"
            ? "Boshlanmagan"
            : row.state === "PENDING"
              ? "Ochiq javob kutilmoqda"
              : "Topshirmoqda"}
    </Badge>
  );
}
function Calendar({
  rows,
  month,
  choose,
}: {
  rows: Pick<StudioRow, "id" | "name" | "startsAt">[];
  month: string;
  choose: (id: string) => void;
}) {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const first = new Date(month + "-01T00:00:00Z"),
    offset = (first.getUTCDay() + 6) % 7,
    days = new Date(
      first.getUTCFullYear(),
      first.getUTCMonth() + 1,
      0,
    ).getDate();
  return (
    <div className={s.tableWrap}>
      <div className={s.calendar}>
        {["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"].map((d) => (
          <div key={d} className={`${s.day} ${s.calendarHead}`}>
            {d}
          </div>
        ))}
        {Array.from({ length: offset + days }, (_, i) => (
          <div key={i} className={s.day}>
            {i >= offset && (
              <>
                <strong>{i - offset + 1}</strong>
                {rows
                  .filter((r) => {
                    const day = new Date(
                      new Date(r.startsAt).getTime() + 5 * 3600000,
                    )
                      .toISOString()
                      .slice(0, 10);
                    return (
                      day ===
                      month + "-" + String(i - offset + 1).padStart(2, "0")
                    );
                  })
                  .map((r) => (
                    <UiButton key={r.id} onClick={() => choose(r.id)}>
                      {dateTime(r.startsAt).split(" · ")[1]} · {r.name}
                    </UiButton>
                  ))}
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
