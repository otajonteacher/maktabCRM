"use client";
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, StatCard as UiStatCard, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Tabs as UiTabs, Tag as UiTag, Textarea as UiTextarea } from "./compact-ui";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { loadJournalGrid } from "@/lib/journal-grid";
import {
  JournalCatalog,
  JournalGrid,
  JournalColumn,
  JournalPerson,
  JournalDetail,
  JournalMark,
  journalName,
} from "@/lib/journal";
import { Dialog } from "./student-controls";
import { JournalEditor } from "./journal-editor";
import { LegacyJournalManager } from "./legacy-journal-manager";
import s from "./electronic-journal.module.css";
type ClassSheet = {
  schoolClass: {
    id: string;
    code: string;
    homeroomTeacher: { firstName: string; lastName: string } | null;
  };
  term: { id: string; name: string };
  subjects: { id: string; name: string; graded: boolean }[];
  students: (JournalPerson & {
    results: { subjectId: string; value: number | null; status: string }[];
    average: number | null;
    attendance: number | null;
    rank: number | null;
  })[];
};
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Amal bajarilmadi.";
const today = () =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const short = (v: string) => v.slice(8, 10) + "." + v.slice(5, 7);
const scoreClass = (v: number | null | undefined) =>
  v == null
    ? s.empty
    : v >= 86
      ? s.green
      : v >= 71
        ? s.blue
        : v >= 56
          ? s.yellow
          : s.red;
const round = (v: number | null | undefined) =>
  v == null ? "—" : Math.round(v);
async function download(path: string, body: unknown, name: string) {
  const { token } = await api<{ token: string }>("/auth/csrf");
  const r = await fetch("/api" + path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json", "x-csrf-token": token },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw Error(d.message || "Eksport bajarilmadi.");
  }
  const url = URL.createObjectURL(await r.blob()),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function JournalManager({
  attendanceOnly = false,
}: {
  attendanceOnly?: boolean;
}) {
  return attendanceOnly ? (
    <LegacyJournalManager attendanceOnly />
  ) : (
    <ElectronicJournal />
  );
}
function ElectronicJournal() {
  const [catalog, setCatalog] = useState<JournalCatalog | null>(null),
    [year, setYear] = useState(""),
    [term, setTerm] = useState(""),
    [scope, setScope] = useState(""),
    [tab, setTab] = useState("SUBJECT"),
    [grid, setGrid] = useState<JournalGrid | null>(null),
    [classes, setClasses] = useState<{ id: string; code: string }[]>([]),
    [classId, setClass] = useState(""),
    [sheet, setSheet] = useState<ClassSheet | null>(null),
    [readonlySubject, setReadonlySubject] = useState(""),
    [revision, setRevision] = useState(0),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [editor, setEditor] = useState(""),
    [controlEditor, setControlEditor] = useState(false),
    [picker, setPicker] = useState<"LESSON" | "CONTROL" | null>(null),
    [selected, setSelected] = useState<{
      column: JournalColumn;
      student?: JournalPerson;
      assessmentId?: string;
    } | null>(null),
    [grade, setGrade] = useState<{
      detail: JournalDetail;
      student: JournalPerson;
      assessmentId: string;
    } | null>(null),
    [score, setScore] = useState(""),
    [reason, setReason] = useState(""),
    [legacy, setLegacy] = useState(false),
    [visibleRows, setVisibleRows] = useState(10),
    [visibleClassRows, setVisibleClassRows] = useState(12);
  useEffect(() => {
    setVisibleRows(10);
    setVisibleClassRows(12);
  }, [year, term, scope, classId, readonlySubject]);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    api<JournalCatalog>(
      "/journal/catalog?" +
        new URLSearchParams({
          ...(year ? { academicYearId: year } : {}),
          ...(term ? { termId: term } : {}),
        }),
      {
        signal: c.signal,
      },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setCatalog(d);
        if (!year && d.yearId) setYear(d.yearId);
        if (!term) setTerm(d.termId || "");
        setScope((x) =>
          d.scopes.some((s) => s.id === x) ? x : d.scopes[0]?.id || "",
        );
      })
      .catch((e) => !c.signal.aborted && setError(errorText(e)))
      .finally(() => !c.signal.aborted && setLoading(false));
    return () => c.abort();
  }, [term, year]);
  useEffect(() => {
    if (!term) return;
    const c = new AbortController();
    setClasses([]);
    setSheet(null);
    api<{ items: { id: string; code: string }[] }>(
      "/journal-workspace/classes?termId=" + term,
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setClasses(d.items);
        setClass((x) =>
          d.items.some((c) => c.id === x) ? x : d.items[0]?.id || "",
        );
      })
      .catch((e) => !c.signal.aborted && setError(errorText(e)));
    return () => c.abort();
  }, [term]);
  useEffect(() => {
    if (!catalog || !term || (!scope && !(readonlySubject && classId))) return;
    const c = new AbortController();
    setGrid(null);
    setSelected(null);
    setLoading(true);
    setError("");
    const t = catalog.terms.find((t) => t.id === term);
    const end =
        t && t.endDate.slice(0, 10) < today()
          ? t.endDate.slice(0, 10)
          : today(),
      start = new Date(Date.parse(end + "T00:00:00Z") - 61 * 86400000)
        .toISOString()
        .slice(0, 10);
    const query = new URLSearchParams({
      termId: term,
      scopeId: scope,
      from:
        t && t.startDate.slice(0, 10) > start
          ? t.startDate.slice(0, 10)
          : start,
      to: end,
    });
    const request =
      readonlySubject && classId
        ? api<JournalGrid>("/journal-workspace/class-subject", {
            method: "POST",
            body: JSON.stringify({
              termId: term,
              classId,
              subjectId: readonlySubject,
            }),
            signal: c.signal,
          })
        : t && t.startDate.slice(0, 10) > end
          ? Promise.resolve(null)
          : loadJournalGrid(
              (p) =>
                api<JournalGrid>("/journal/grid?" + query + "&page=" + p, {
                  signal: c.signal,
                }),
              c.signal,
            );
    request
      .then((d) => {
        if (c.signal.aborted) return;
        setGrid(d);
        if (d?.columns.length) {
          const col =
            d.columns.filter((c) => c.date <= today()).at(-1) || d.columns[0];
          setSelected({ column: col });
        }
      })
      .catch((e) => !c.signal.aborted && setError(errorText(e)))
      .finally(() => !c.signal.aborted && setLoading(false));
    return () => c.abort();
  }, [catalog, term, scope, revision, readonlySubject, classId]);
  useEffect(() => {
    if (!term || !classId) return;
    const c = new AbortController();
    setSheet(null);
    api<ClassSheet>("/journal-workspace/class", {
      method: "POST",
      body: JSON.stringify({ termId: term, classId }),
      signal: c.signal,
    })
      .then((d) => !c.signal.aborted && setSheet(d))
      .catch((e) => !c.signal.aborted && setError(errorText(e)));
    return () => c.abort();
  }, [term, classId, revision]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("year")) setYear(p.get("year")!);
    if (p.get("term")) setTerm(p.get("term")!);
    if (p.get("scope")) setScope(p.get("scope")!);
    if (p.get("lesson")) setEditor(p.get("lesson")!);
    const source = p.get("source"),
      date = p.get("date");
    if (source && date && date <= today())
      api<{ id: string }>("/journal/lessons/open", {
        method: "POST",
        body: JSON.stringify({ sourceId: source, date }),
      })
        .then((l) => setEditor(l.id))
        .catch((e) => setError(errorText(e)));
  }, []);
  const selectedScope = catalog?.scopes.find((x) => x.id === scope),
    columns = grid?.columns.filter((c) => c.date <= today()).slice(-11) || [],
    locked = busy || loading;
  function assessment(c: JournalColumn) {
    const list = grid?.assessments.filter((a) => a.lessonId === c.id) || [];
    return (
      list.find((a) => a.kind === "CONTROL" && !a.rootId) ||
      list.find((a) => a.kind === "FINAL") ||
      list.find((a) => a.kind === "CURRENT" && !a.rootId) ||
      list[0]
    );
  }
  async function lesson(c: JournalColumn) {
    return (
      c.id ||
      (
        await api<{ id: string }>("/journal/lessons/open", {
          method: "POST",
          body: JSON.stringify({ sourceId: c.sourceId, date: c.date }),
        })
      ).id
    );
  }
  async function open(c: JournalColumn, control = false) {
    if (busy || readonlySubject) return;
    setBusy(true);
    setError("");
    try {
      const id = await lesson(c);
      setControlEditor(control);
      if (control) {
        const d = await api<JournalDetail>("/journal/lessons/" + id);
        if (!d.editable) throw Error(d.lockMessage || "Dars yopiq.");
        setEditor(id);
      } else setEditor(id);
      setPicker(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function edit(c: JournalColumn, p: JournalPerson) {
    const a = assessment(c);
    setSelected({ column: c, student: p, assessmentId: a?.id });
    if (readonlySubject || !c.quickEditable || busy) return;
    setBusy(true);
    setError("");
    try {
      const d = await api<JournalDetail>(
        "/journal/lessons/" +
          (await lesson(c)) +
          "?q=" +
          encodeURIComponent(p.studentNo),
      );
      const chosen =
        d.assessments.find((x) => x.id === a?.id) || d.assessments[0];
      if (!d.editable) throw Error(d.lockMessage);
      if (chosen?.examId)
        throw Error("Imtihon bahosi Imtihonlar bo‘limida tasdiqlanadi.");
      if (!chosen) throw Error("Baholash turi topilmadi.");
      const at = d.students.find(
        (x) => (x.studentId || x.id) === p.id,
      )?.attendance;
      if (["ABSENT", "EXCUSED"].includes(at || "")) return;
      setScore(
        d.marks
          .find((m) => m.studentId === p.id && m.assessmentId === chosen.id)
          ?.score?.toString() || "",
      );
      setReason("");
      setGrade({ detail: d, student: p, assessmentId: chosen.id });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function saveGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!grade || busy) return;
    setBusy(true);
    setError("");
    try {
      const d = grade.detail,
        m = d.marks.find(
          (m) =>
            m.studentId === grade.student.id &&
            m.assessmentId === grade.assessmentId,
        );
      await api("/journal/lessons/" + d.lesson.id + "/save", {
        method: "POST",
        body: JSON.stringify({
          version: d.lesson.version,
          assessmentId: grade.assessmentId,
          topic: d.lesson.topic,
          homework: d.lesson.homework || "",
          privateNote: d.lesson.privateNote,
          marks: [
            {
              studentId: grade.student.id,
              status: "SCORED",
              score: Number(score),
              version: m?.version ?? -1,
              comment: m?.comment || "",
              visibleComment: m?.visibleComment || false,
            },
          ],
          attendance: [],
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        }),
      });
      setGrade(null);
      setRevision((v) => v + 1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function exportData() {
    setBusy(true);
    setError("");
    try {
      if (tab === "CLASS")
        await download(
          "/journal-workspace/class/export",
          { termId: term, classId },
          "sinf-jurnali.xlsx",
        );
      else if (grid && scope && !readonlySubject) {
        await download(
          "/journal/export",
          {
            termId: term,
            scopeId: scope,
            from: grid.columns[0]?.date || today(),
            to: grid.columns.at(-1)?.date || today(),
            page: 1,
          },
          "fan-jurnali.xlsx",
        );
      } else if (readonlySubject)
        await download(
          "/journal-workspace/class/export",
          { termId: term, classId },
          "sinf-jurnali.xlsx",
        );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function subjectFromClass(id: string) {
    setReadonlySubject(id);
    setTab("SUBJECT");
  }
  const sel = selected,
    selAssessment = sel ? assessment(sel.column) : undefined,
    selMark = sel?.student
      ? grid?.marks.find(
          (m) =>
            m.studentId === sel.student!.id &&
            m.assessmentId === selAssessment?.id,
        )
      : undefined;
  const selectedAttendance = sel?.student ? grid?.attendance.find((a) => a.studentId === sel.student!.id && a.lessonId === (sel.column.id || sel.column.key))?.attendance : undefined;
  const selectedAbsent = selectedAttendance === "ABSENT" || selectedAttendance === "EXCUSED";
  const selectedScore = selectedAbsent ? null : selMark?.score;
  const pendingSubjects = sheet?.subjects.filter((x) => x.graded && !sheet.students.some((p) => p.results.some((r) => r.subjectId === x.id && r.value !== null))) || [];
  const meanValues =
      sheet?.students.flatMap((p) => (p.average === null ? [] : [p.average])) ||
      [],
    classMean = meanValues.length
      ? (meanValues.reduce((a, x) => a + x, 0) / meanValues.length)
          .toFixed(1)
          .replace(".", ",")
      : "—";
  const missing = grid?.grading
    ? grid.students.filter(
        (p) =>
          !grid.averages.some(
            (a) => a.studentId === p.id && a.status !== "INSUFFICIENT",
          ),
      ).length
    : grid?.averages.filter((a) => a.status === "INSUFFICIENT").length || 0;
  const noPolicy =
    grid?.averages.some((a) => a.status === "NO_POLICY") || false;
  const absentControls =
    grid?.marks.filter(
      (m) =>
        m.status === "NOT_SUBMITTED" &&
        grid.assessments.some(
          (a) => a.id === m.assessmentId && a.kind === "CONTROL",
        ),
    ) || [];
  return (
    <div data-ui="workspace" className={s.workspace} data-journal-workspace>
      <UiPageHeader className={s.header}>
        <div>
          <div className={s.breadcrumbRow}>
            <a className={s.back} href="/dashboard" aria-label="Bosh sahifaga qaytish">‹</a>
            <p className={s.breadcrumb}>Elektron jurnal › Jurnal</p>
          </div>
          <h1>Jurnal</h1>
        </div>
        <div className={s.actions}>
          <UiButton disabled={locked} onClick={() => window.print()}>
            {tab === "CLASS" ? "Chorak qaydnomasi (PDF)" : "Chop etish"}
          </UiButton>
          <UiButton
            disabled={locked || (tab === "CLASS" ? !sheet : !grid)}
            onClick={() => void exportData()}
          >
            Eksport (Excel)
          </UiButton>
        </div>
      </UiPageHeader>
      <UiTabs className={s.tabs} aria-label="Jurnal ko‘rinishi">
        {[
          ["SUBJECT", "Fan jurnali"],
          ["CLASS", "Sinf jurnali"],
          ["LESSONS", "Dars yozuvlari"],
        ].map(([id, label]) => (
          <UiButton
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              if (id !== "SUBJECT") setReadonlySubject("");
            }}
          >
            {label}
          </UiButton>
        ))}
      </UiTabs>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <section data-ui="filters" className={s.toolbar}>
        {tab === "CLASS" ? (
          <>
            <UiButton
              disabled={
                locked || classes.findIndex((c) => c.id === classId) < 1
              }
              onClick={() =>
                setClass(
                  classes[classes.findIndex((c) => c.id === classId) - 1].id,
                )
              }
            >
              ‹
            </UiButton>
            <UiSelect
              aria-label="Sinf"
              value={classId}
              disabled={busy}
              onChange={(e) => setClass(e.target.value)}
            >
              {!classes.length && <option value="">Sinf mavjud emas</option>}
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </UiSelect>
            <UiButton
              disabled={
                locked ||
                classes.findIndex((c) => c.id === classId) >= classes.length - 1
              }
              onClick={() =>
                setClass(
                  classes[classes.findIndex((c) => c.id === classId) + 1].id,
                )
              }
            >
              ›
            </UiButton>
          </>
        ) : (
          <>
            <UiButton
              disabled={
                locked ||
                !scope ||
                readonlySubject !== "" ||
                !catalog ||
                catalog.scopes.findIndex((x) => x.id === scope) < 1
              }
              onClick={() => {
                setScope(
                  catalog!.scopes[
                    catalog!.scopes.findIndex((x) => x.id === scope) - 1
                  ].id,
                );
                setReadonlySubject("");
              }}
            >
              ‹
            </UiButton>
            {readonlySubject ? (
              <UiButton
                onClick={() => {
                  setReadonlySubject("");
                  setTab("CLASS");
                }}
              >
                {sheet?.schoolClass.code} ·{" "}
                {sheet?.subjects.find((x) => x.id === readonlySubject)?.name} ·
                Faqat ko‘rish
              </UiButton>
            ) : (
              <UiSelect
                aria-label="Sinf va fan"
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value);
                  setReadonlySubject("");
                }}
                disabled={busy}
              >
                {!catalog?.scopes.length && (
                  <option value="">Jadvalda dars yo‘q</option>
                )}
                {catalog?.scopes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.subjectName}
                  </option>
                ))}
              </UiSelect>
            )}
            <UiButton
              disabled={
                locked ||
                !catalog ||
                !!readonlySubject ||
                catalog.scopes.findIndex((x) => x.id === scope) >=
                  catalog.scopes.length - 1
              }
              onClick={() =>
                setScope(
                  catalog!.scopes[
                    catalog!.scopes.findIndex((x) => x.id === scope) + 1
                  ].id,
                )
              }
            >
              ›
            </UiButton>
          </>
        )}
        {catalog && catalog.years.length > 1 && <UiSelect
          aria-label="O‘quv yili"
          value={year}
          disabled={busy}
          onChange={(e) => {
            setYear(e.target.value);
            setTerm("");
            setScope("");
            setReadonlySubject("");
          }}
        >
          {catalog?.years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
        </UiSelect>}
        <UiSelect
          aria-label="Chorak"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setReadonlySubject("");
          }}
          disabled={busy}
        >
          {!catalog?.terms.length && <option value="">Chorak yo‘q</option>}
          {catalog?.terms.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </UiSelect>
        {tab !== "CLASS" && (
          <UiTag className={s.pill + " " + s.green}>
            {grid?.term.status === "CLOSED" ? "Yopilgan" : "Joriy"}
          </UiTag>
        )}
        <span className={s.muted}>
          {tab === "CLASS"
            ? sheet
              ? `${sheet.students.length} o‘quvchi · sinf rahbari ${sheet.schoolClass.homeroomTeacher ? [sheet.schoolClass.homeroomTeacher.lastName, sheet.schoolClass.homeroomTeacher.firstName].join(" ") : "belgilanmagan"}`
              : ""
            : `${grid?.total || 0} o‘quvchi · ${sel?.column.teacherName || ""}`}
        </span>
        <div data-ui="filters" className={s.toolbarEnd}>
          {tab === "CLASS" ? (
            <span className={s.muted}>
              Chorak ballari (0–100). Fanni bosing, fan jurnali ochiladi
            </span>
          ) : (
            <>
              <UiButton
                className={s.navy}
                disabled={locked || !!readonlySubject || !grid?.columns.length}
                onClick={() => setPicker("CONTROL")}
              >
                + Nazorat ishi
              </UiButton>
              <UiButton
                disabled={locked || !!readonlySubject || !grid?.columns.length}
                onClick={() => setPicker("LESSON")}
              >
                Dars qo‘shish
              </UiButton>
            </>
          )}
        </div>
      </section>
      {loading && (
        <p role="status" className={s.muted}>
          Jurnal yuklanmoqda…
        </p>
      )}
      {tab === "SUBJECT" && grid && (
        <>
          <UiCard as="section" className={s.card}>
            <div className={s.cardTitle}>
              <h2>Baholar jadvali</h2>
              <div className={s.legend}>
                <span>Ball 0–100 ·</span>
                {[
                  ["86–100", s.green],
                  ["71–85", s.blue],
                  ["56–70", s.yellow],
                  ["0–55", s.red],
                ].map(([label, color]) => (
                  <UiTag key={label} className={s.pill + " " + color}>
                    {label}
                  </UiTag>
                ))}
                <span>· A kelmadi · S sababli (davomatdan)</span>
              </div>
            </div>
            <div data-ui="table-scroll"
              className={s.scroll}
              tabIndex={0}
              aria-label="Fan baholari jadvali"
            >
              <UiTable kind="journal" scroll={false} className={s.gradeTable}>
                <thead>
                  <UiTableRow>
                    <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                    {columns.map((c) => {
                      const a = assessment(c);
                      return (
                        <UiTableHeadCell key={c.key}>
                          <UiButton plain
                            className={s.columnButton}
                            onClick={() => setSelected({ column: c })}
                          >
                            <span>{short(c.date)}</span>
                            <span
                              className={
                                a?.kind === "CONTROL"
                                  ? s.typeControl
                                  : s.typeDaily
                              }
                            >
                              {a?.kind === "CONTROL"
                                ? "Nazorat"
                                : a?.kind === "FINAL"
                                  ? "Imtihon"
                                  : "Kunlik"}
                            </span>
                            {c.substitution && <small>Zamena</small>}
                          </UiButton>
                        </UiTableHeadCell>
                      );
                    })}
                    <UiTableHeadCell>
                      Joriy
                      {grid.grading && (
                        <>
                          <br />
                          {grid.grading.currentWeight}%
                        </>
                      )}
                    </UiTableHeadCell>
                    <UiTableHeadCell>
                      Nazorat
                      {grid.grading && (
                        <>
                          <br />
                          {grid.grading.controlWeight}%
                        </>
                      )}
                    </UiTableHeadCell>
                    <UiTableHeadCell>
                      Imtihon
                      {grid.grading && (
                        <>
                          <br />
                          {grid.grading.finalWeight}%
                        </>
                      )}
                    </UiTableHeadCell>
                    <UiTableHeadCell>
                      Chorak
                      <br />
                      bahosi
                    </UiTableHeadCell>
                  </UiTableRow>
                </thead>
                <tbody>
                  {grid.students.map((p, index) => {
                    const result = grid.averages.find(
                      (x) => x.studentId === p.id,
                    );
                    return (
                      <UiTableRow key={p.id} className={index >= visibleRows ? s.screenHidden : undefined}>
                        <UiTableCell>
                          <strong>{journalName(p)}</strong>
                        </UiTableCell>
                        {columns.map((c) => {
                          const a = assessment(c),
                            m = grid.marks.find(
                              (m) =>
                                m.studentId === p.id &&
                                m.assessmentId === a?.id,
                            ),
                            at = grid.attendance.find(
                              (x) =>
                                x.studentId === p.id &&
                                x.lessonId === (c.id || c.key),
                            )?.attendance,
                            absent = ["ABSENT", "EXCUSED"].includes(at || ""),
                            code =
                              at === "ABSENT"
                                ? "A"
                                : at === "EXCUSED"
                                  ? "S"
                                  : null,
                            eligible = p.eligibleKeys?.includes(c.key);
                          return (
                            <UiTableCell key={c.key}>
                              {!eligible || c.cancelled ? (
                                <span className={s.grade + " " + s.empty}>
                                  —
                                </span>
                              ) : (
                                <UiButton plain
                                  title={
                                    absent
                                      ? "Davomatdan: bu o‘quvchiga ball qo‘yilmaydi"
                                      : c.quickEditable && !readonlySubject
                                        ? "Tanlash. Tahrirlash uchun ikki marta bosing yoki Enter."
                                        : "Faqat ko‘rish"
                                  }
                                  className={`${s.grade} ${absent ? (at === "ABSENT" ? s.absent : s.excused) : scoreClass(m?.score)} ${sel?.student?.id === p.id && sel.column.key === c.key ? s.selected : ""}`}
                                  onClick={() => setSelected({column: c, student: p, assessmentId: a?.id})}
                                  onDoubleClick={() => !absent && void edit(c, p)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === "F2") {
                                      e.preventDefault();
                                      if (!absent) void edit(c, p);
                                    }
                                  }}
                                  aria-label={`${journalName(p)}, ${c.date}, ${a?.name || "Kunlik"}, ${code ?? m?.score ?? "bahosiz"}`}
                                >
                                  {code ??
                                    (m?.status === "SCORED"
                                      ? m.score
                                      : m?.status === "NOT_SUBMITTED"
                                        ? "Q"
                                        : m?.status === "VOIDED"
                                          ? "×"
                                          : "·")}
                                </UiButton>
                              )}
                            </UiTableCell>
                          );
                        })}
                        {["CURRENT", "CONTROL", "FINAL"].map((k) => (
                          <UiTableCell key={k}>
                            <span className={s.grade + " " + s.summaryScore}>
                              {round(result?.components?.[k]?.average)}
                            </span>
                          </UiTableCell>
                        ))}
                        <UiTableCell>
                          <span
                            className={
                              s.grade + " " + scoreClass(result?.value)
                            }
                            title={
                              result?.status === "INSUFFICIENT"
                                ? "Taxminiy: joriy baholar yetarli emas"
                                : result?.status === "INCOMPLETE"
                                  ? "Baho guruhlari to‘liq emas"
                                  : ""
                            }
                          >
                            {result?.value ?? "—"}
                            {result?.status === "INSUFFICIENT" && <sup>*</sup>}
                          </span>
                        </UiTableCell>
                      </UiTableRow>
                    );
                  })}
                </tbody>
              </UiTable>
            </div>
            <p className={s.more}>
              {visibleRows < grid.students.length ? <UiButton plain className={s.moreButton} onClick={() => setVisibleRows(grid.students.length)}>⋮ yana {grid.students.length - visibleRows} o‘quvchi</UiButton> : `${grid.students.length} o‘quvchi`}
              {" · oxirgi "}{columns.length} dars ko‘rsatilgan{readonlySubject ? " · Faqat ko‘rish" : ""}
            </p>
            {!columns.length && (
              <p className={s.muted}>
                Bu davrda jadvaldagi darslar mavjud emas.
              </p>
            )}
          </UiCard>
          <div className={s.threeCards}>
            <UiCard as="section" className={s.card}>
              <div className={s.cardTitle}>
                <h2>
                  Tanlangan dars {sel ? "· " + short(sel.column.date) : ""}
                  {selAssessment?.kind === "CONTROL" ? " · Nazorat ishi" : ""}
                </h2>
                <UiTag className={s.pill}>Davomat bilan bog‘liq</UiTag>
              </div>
              <div className={s.fieldBox}>
                <small>Mavzu</small>
                <p>{sel?.column.topic || "Mavzu kiritilmagan"}</p>
              </div>
              <div className={s.fieldBox}>
                <small>Uy vazifasi</small>
                <p>{sel?.column.homework || "Uy vazifasi kiritilmagan"}</p>
              </div>
              {sel && !readonlySubject && (
                <UiButton
                  className={s.textButton}
                  disabled={busy}
                  onClick={() => void open(sel.column)}
                >
                  Mavzu, uy vazifasi va baholarni tahrirlash →
                </UiButton>
              )}
            </UiCard>
            <UiCard as="section" className={s.card}>
              <h2>Tanlangan baho</h2>
              <div className={s.fieldBox}>
                <small>
                  {sel?.student
                    ? journalName(sel.student) + " · " + short(sel.column.date)
                    : "Jadvaldan o‘quvchi bahosini tanlang"}
                </small>
                <p>
                  <strong className={s.bigNumber}>
                    {selectedAbsent ? (selectedAttendance === "ABSENT" ? "A" : "S") : selectedScore ?? "—"}
                  </strong>
                  {selectedScore != null && (
                    <>
                      {" "}
                      / 100{" "}
                      <UiTag
                        className={s.pill + " " + scoreClass(selectedScore)}
                      >
                        {selectedScore >= 86
                          ? "A’lo"
                          : selectedScore >= 71
                            ? "Yaxshi"
                            : selectedScore >= 56
                              ? "Qoniqarli"
                              : "Qoniqarsiz"}
                      </UiTag>
                    </>
                  )}
                </p>
              </div>
              {sel?.student && !selectedAbsent && !readonlySubject && sel.column.quickEditable && !selAssessment?.examId && (
                <UiButton className={s.textButton} disabled={busy} onClick={() => void edit(sel.column, sel.student!)}>Bahoni tahrirlash →</UiButton>
              )}
              <p className={s.muted}>
                Tuzatish: {grid.grading?.correctionDays ?? 3} kun ichida
                o‘qituvchi, keyin zavuch tasdig‘i bilan. Yopilgan chorak
                o‘zgartirilmaydi.
              </p>
            </UiCard>
            <UiCard as="section" className={s.card}>
              <h2>Eslatmalar</h2>
              {missing > 0 && (
                <p className={s.notice + " " + s.yellow}>
                  {missing} ta o‘quvchida joriy baholar yetarli emas. Natija
                  taxminiy.
                </p>
              )}
              {absentControls.length > 0 && (
                <p className={s.notice + " " + s.blue}>
                  {absentControls.length} ta nazorat ishida o‘quvchi
                  qatnashmadi. Qayta topshirishni dars tafsilotlarida belgilang.
                </p>
              )}
              {noPolicy && (
                <p className={s.notice + " " + s.yellow}>
                  Baholash siyosati sozlanmagan. Chorak balli uchun ma’muriyat
                  siyosatni belgilashi kerak.
                </p>
              )}
              {!noPolicy && !missing && !absentControls.length && (
                <p className={s.muted}>Yangi ogohlantirish yo‘q.</p>
              )}
              <p className={s.muted}>
                Chorak balli tizim hisoblaydi. Baholanmagan guruhlar bo‘lsa,
                yakuniy ball chiqarilmaydi.
              </p>
            </UiCard>
          </div>
        </>
      )}
      {tab === "CLASS" && sheet && (
        <>
          <div className={s.stats}>
            <Stat label="Sinf o‘rtachasi" value={classMean} />
            <Stat
              label="86 va undan yuqori"
              value={
                sheet.students.filter(
                  (p) => p.average !== null && p.average >= 86,
                ).length
              }
              color="green"
            />
            <Stat
              label="55 va undan past bahosi bor"
              value={
                sheet.students.filter((p) =>
                  p.results.some((x) => x.value !== null && x.value <= 55),
                ).length
              }
              color="red"
            />
            <Stat
              label="Hali baholanmagan fanlar"
              value={pendingSubjects.length}
              detail={pendingSubjects.map((x) => x.name).join(", ")}
              color="yellow"
            />
          </div>
          <UiCard as="section" className={s.card}>
            <div className={s.cardTitle}>
              <h2>{sheet.schoolClass.code} sinf · chorak natijalari</h2>
              <p className={s.muted}>Reyting o‘rtacha ball bo‘yicha</p>
            </div>
            <div data-ui="table-scroll"
              className={s.scroll}
              tabIndex={0}
              aria-label="Sinf chorak natijalari"
            >
              <UiTable kind="journal" scroll={false} className={s.classTable}>
                <thead>
                  <UiTableRow>
                    <UiTableHeadCell>№</UiTableHeadCell>
                    <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                    {sheet.subjects.map((x) => (
                      <UiTableHeadCell key={x.id}>
                        <UiButton plain
                          className={s.columnButton}
                          onClick={() => subjectFromClass(x.id)}
                          disabled={!x.graded}
                        >
                          {x.name}
                        </UiButton>
                      </UiTableHeadCell>
                    ))}
                    <UiTableHeadCell>O‘rtacha</UiTableHeadCell>
                    <UiTableHeadCell>Davomat</UiTableHeadCell>
                    <UiTableHeadCell>O‘rin</UiTableHeadCell>
                  </UiTableRow>
                </thead>
                <tbody>
                  {sheet.students.map((p, i) => (
                    <UiTableRow key={p.id} className={i >= visibleClassRows ? s.screenHidden : undefined}>
                      <UiTableCell>{i + 1}</UiTableCell>
                      <UiTableCell>
                        <strong>{journalName(p)}</strong>
                      </UiTableCell>
                      {sheet.subjects.map((x) => {
                        const result = p.results.find(
                          (r) => r.subjectId === x.id,
                        );
                        return (
                          <UiTableCell key={x.id}>
                            <UiButton plain
                              disabled={!x.graded}
                              className={
                                s.grade + " " + scoreClass(result?.value)
                              }
                              onClick={() => subjectFromClass(x.id)}
                              title={
                                result?.status === "INSUFFICIENT"
                                  ? "Taxminiy baho"
                                  : x.graded
                                    ? x.name
                                    : "Baholanmaydi"
                              }
                            >
                              {result?.value ?? "—"}
                            </UiButton>
                          </UiTableCell>
                        );
                      })}
                      <UiTableCell>
                        <span className={s.grade + " " + scoreClass(p.average)}>
                          {p.average?.toFixed(1) ?? "—"}
                        </span>
                      </UiTableCell>
                      <UiTableCell
                        className={
                          p.attendance !== null && p.attendance >= 90
                            ? s.greenText
                            : s.redText
                        }
                      >
                        <strong>
                          {p.attendance !== null ? p.attendance + "%" : "—"}
                        </strong>
                      </UiTableCell>
                      <UiTableCell>
                        <strong>{p.rank ?? "—"}</strong>
                      </UiTableCell>
                    </UiTableRow>
                  ))}
                </tbody>
              </UiTable>
            </div>
            <p className={s.more}>
              {visibleClassRows < sheet.students.length ? <UiButton plain className={s.moreButton} onClick={() => setVisibleClassRows(sheet.students.length)}>⋮ yana {sheet.students.length - visibleClassRows} o‘quvchi</UiButton> : `${sheet.students.length} o‘quvchi`}
              {" · "}{sheet.term.name}
            </p>
          </UiCard>
        </>
      )}
      {tab === "CLASS" && !classes.length && !loading && (
        <UiCard as="section" className={s.card}>
          <h2>Sinf jurnali mavjud emas</h2>
          <p className={s.muted}>
            Sinf rahbari o‘z sinfining barcha fan natijalarini shu yerda
            ko‘radi.
          </p>
        </UiCard>
      )}
      {tab === "LESSONS" && (
        <UiCard as="section" className={s.card}>
          <div className={s.cardTitle}>
            <h2>Dars yozuvlari</h2>
            <UiButton onClick={() => setLegacy(true)}>
              Natijalar, tarix va chorak nazorati →
            </UiButton>
          </div>
          <div data-ui="table-scroll" className={s.scroll}>
            <UiTable kind="default" scroll={false}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>Sana · dars</UiTableHeadCell>
                  <UiTableHeadCell>O‘qituvchi</UiTableHeadCell>
                  <UiTableHeadCell>Mavzu</UiTableHeadCell>
                  <UiTableHeadCell>Uy vazifasi</UiTableHeadCell>
                  <UiTableHeadCell>Amal</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {grid?.columns.map((c) => (
                  <UiTableRow key={c.key}>
                    <UiTableCell>
                      {short(c.date)} · {c.ordinal}
                    </UiTableCell>
                    <UiTableCell>{c.teacherName}</UiTableCell>
                    <UiTableCell>{c.topic || "Kiritilmagan"}</UiTableCell>
                    <UiTableCell>{c.homework || "—"}</UiTableCell>
                    <UiTableCell>
                      <UiButton
                        disabled={busy || !!readonlySubject}
                        onClick={() => void open(c)}
                      >
                        Ochish →
                      </UiButton>
                    </UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
          </div>
        </UiCard>
      )}
      {!loading &&
        !catalog?.scopes.length &&
        tab === "SUBJECT" &&
        !readonlySubject && (
          <UiCard as="section" className={s.card}>
            <h2>Jurnal uchun darslar hali yo‘q</h2>
            <p className={s.muted}>
              Fan va o‘qituvchi biriktirilib, asosiy dars jadvali nashr etilgach
              ustunlar avtomatik paydo bo‘ladi.
            </p>
          </UiCard>
        )}
      {picker && (
        <Dialog
          title={
            picker === "CONTROL"
              ? "Nazorat ishi uchun darsni tanlang"
              : "Jadvaldan darsni ochish"
          }
          onClose={() => !busy && setPicker(null)}
          className={s.dialog}
        >
          <p className={s.muted}>
            Ustunlar asosiy jadvaldan olinadi.{" "}
            {picker === "CONTROL"
              ? "Darsni ochib, “Yangi ish” orqali nazorat turi va nomini tanlang."
              : "Mavzu va uy vazifasini dars tafsilotlarida kiriting."}
          </p>
          <div className={s.lessonPicker}>
            {grid?.columns
              .filter((c) => c.date <= today() && !c.cancelled)
              .map((c) => (
                <UiButton
                  disabled={busy}
                  key={c.key}
                  onClick={() => void open(c, picker === "CONTROL")}
                >
                  <strong>
                    {short(c.date)} · {c.ordinal}-dars
                  </strong>
                  <span>
                    {c.topic || selectedScope?.subjectName} · {c.teacherName}
                  </span>
                </UiButton>
              ))}
          </div>
        </Dialog>
      )}
      {grade && (
        <Dialog
          title="Bahoni kiritish"
          onClose={() => !busy && setGrade(null)}
          className={s.dialog}
        >
          <form onSubmit={saveGrade} aria-busy={busy}>
            <p>
              {journalName(grade.student)} · {short(grade.detail.lesson.date)}
            </p>
            <label>
              Ball (0–100)
              <UiInput
                autoFocus
                type="number"
                min={0}
                max={100}
                step={1}
                required
                value={score}
                onChange={(e) => setScore(e.target.value)}
              />
            </label>
            <label>
              Tuzatish sababi (zarur holatda)
              <UiTextarea
                maxLength={300}
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <div className={s.actions}>
              <UiButton
                type="button"
                disabled={busy}
                onClick={() => setGrade(null)}
              >
                Bekor qilish
              </UiButton>
              <UiButton className={s.primary} disabled={busy}>
                Saqlash
              </UiButton>
            </div>
          </form>
        </Dialog>
      )}
      {editor && (
        <JournalEditor
          id={editor}
          startWithAssessment={controlEditor}
          onClose={() => {
            setEditor("");
            setRevision((v) => v + 1);
          }}
          onSaved={() => setRevision((v) => v + 1)}
        />
      )}
      {legacy && (
        <Dialog
          title="Jurnal nazorati va ruxsatlar"
          onClose={() => setLegacy(false)}
          className={s.wideDialog}
        >
          <LegacyJournalManager />
        </Dialog>
      )}
    </div>
  );
}
function Stat({
  label,
  value,
  color,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
  color?: "green" | "red" | "yellow";
}) {
  return (
    <UiStatCard as="section"
      className={`${s.stat} ${color === "red" ? s.redOutline : color === "yellow" ? s.yellowOutline : ""}`}
    >
      <p>{label}</p>
      <strong
        className={
          color === "green"
            ? s.greenText
            : color === "red"
              ? s.redText
              : color === "yellow"
                ? s.yellowText
                : ""
        }
      >
        {value}
      </strong>
      {detail && <p className={s.statDetail}>{detail}</p>}
    </UiStatCard>
  );
}
