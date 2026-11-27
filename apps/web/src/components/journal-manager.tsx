"use client";
import { useEffect, useState } from "react";
import { useJournalAttendance } from "./journal-attendance";
import {currentAttendanceColumn} from "@/lib/journal-attendance";
import { api } from "@/lib/api";
import { loadJournalGrid } from "@/lib/journal-grid";
import { QuickGrades } from "@/lib/quick-grades";
import {TeacherTopic} from './teacher-topic';
import { TeacherQuarters } from './teacher-journal';
import { QuickGradeCell } from "./quick-grade-cell";
import { journalCalendar, journalMonthRange, journalMonths } from "@/lib/journal-calendar";
import {
  JournalCatalog,
  JournalGrid,
  JournalColumn,
  JournalPerson,
  JournalDetail,
  JournalMark,
  QuickMarkResult,
  journalName,
  dailyAverage,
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
const monthNames = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const subjectTitleLines = (name: string) => {
  const words = name.trim().split(/\s+/), middle = Math.ceil(words.length / 2);
  return words.length > 1 ? [words.slice(0, middle).join(' '), words.slice(middle).join(' ')] : words;
};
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
const dailyDisplay = (v:number|null) => v==null ? "—" : v.toLocaleString("uz-UZ",{maximumFractionDigits:1});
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
  teacher = false,
  readOnly = false,
}: {
  attendanceOnly?: boolean;
  teacher?: boolean;
  readOnly?: boolean;
}) {
  return attendanceOnly ? (
    <LegacyJournalManager attendanceOnly />
  ) : (
    <ElectronicJournal teacher={teacher} readOnly={readOnly} />
  );
}
function ElectronicJournal({teacher = false,readOnly = false}:{teacher?:boolean;readOnly?:boolean}) {
  const [catalog, setCatalog] = useState<JournalCatalog | null>(null),
    [year, setYear] = useState(""),
    [term, setTerm] = useState(""),
    [month, setMonth] = useState(""),
    [scope, setScope] = useState(""),
    [tab, setTab] = useState("SUBJECT"),
    [grid, setGrid] = useState<JournalGrid | null>(null),
    [classes, setClasses] = useState<{ id: string; code: string }[]>([]),
    [classId, setClass] = useState(""),
    [sheet, setSheet] = useState<ClassSheet | null>(null),
    [readonlySubject, setReadonlySubject] = useState(""),
    [revision, setRevision] = useState(0),
    [sheetRevision, setSheetRevision] = useState(0),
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
    [legacy, setLegacy] = useState(false);
  const [attendanceKey, setAttendanceKey] = useState(""), [attendanceNow, setAttendanceNow] = useState(()=>new Date().toISOString());
  useEffect(()=>{const tick=setInterval(()=>setAttendanceNow(new Date().toISOString()),30000);return()=>clearInterval(tick)},[]);
  useEffect(()=>setAttendanceKey(""),[scope,term,month]);
  const [, renderQuick] = useState(0), [quickReason, setQuickReason] = useState("");
  const [quick] = useState(() => new QuickGrades(
    async body => {
      const controller = new AbortController();
      const deadline = setTimeout(() => controller.abort(), 15000);
      try {
        return await api<QuickMarkResult>("/journal/marks/quick", {
          method: "POST", body: JSON.stringify(body), signal: controller.signal,
        });
      } finally { clearTimeout(deadline); }
    },
    () => renderQuick(n => n + 1),
    (key, result) => {
      const columnKey = key.split("|")[1];
      setSelected(previous => previous?.column.key === columnKey
        ? { ...previous, column: { ...previous.column, id: result.lessonId }, assessmentId: result.assessment.id }
        : previous);
      setSheetRevision(n => n + 1);
      setGrid(previous => {
      if (!previous || !previous.columns.some(c => c.key === columnKey)) return previous;
      return {
        ...previous,
        columns: previous.columns.map(c => c.key === columnKey ? { ...c, id: result.lessonId } : c),
        assessments: previous.assessments.some(a => a.id === result.assessment.id)
          ? previous.assessments : [...previous.assessments, result.assessment],
        marks: [...previous.marks.filter(m => m.id !== result.mark.id), result.mark],
        averages: result.average ? [...previous.averages.filter(a => a.studentId !== result.average!.studentId), result.average] : previous.averages,
      };
      });
    },
  ));
  const reasonDraft = [...quick.drafts].find(([, d]) => d.phase === "reason");
  useEffect(() => { quick.activate(); return () => quick.dispose(); }, [quick]);
  useEffect(() => setQuickReason(""), [reasonDraft?.[0]]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (quick.pending) { event.preventDefault(); event.returnValue = ""; }
    };
    const navigate = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (quick.pending && target && !target.closest(".journal-board")) {
        event.preventDefault(); event.stopImmediatePropagation();
        setError("Avval katakdagi baholarni saqlang yoki o‘zgarishni qaytaring.");
      }
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const traverse = (event: Event) => {
      if (quick.pending && event.cancelable) {
        event.preventDefault();
        setError("Avval katakdagi baholarni saqlang yoki o‘zgarishni qaytaring.");
      }
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
      navigation?.removeEventListener("navigate", traverse);
    };
  }, [quick]);
  const activeTerm = catalog?.terms.find(t => t.id === term),
    months = activeTerm ? journalMonths(activeTerm) : [],
    selectedMonth = months.includes(month) ? month : months.includes(today().slice(0, 7)) ? today().slice(0, 7) : months.at(-1) || "",
    range = activeTerm ? journalMonthRange(activeTerm, selectedMonth) : null;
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
    if (!catalog || !term || !range || (!scope && !(readonlySubject && classId))) return;
    const c = new AbortController();
    quick.clear();
    setGrid(null);
    setSelected(null);
    setLoading(true);
    setError("");
    const query = new URLSearchParams({
      termId: term,
      scopeId: scope,
      ...range,
    });
    const request =
      readonlySubject && classId
        ? api<JournalGrid>("/journal-workspace/class-subject", {
            method: "POST",
            body: JSON.stringify({
              termId: term,
              classId,
              subjectId: readonlySubject,
              month: selectedMonth,
            }),
            signal: c.signal,
          })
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
  }, [catalog, term, scope, revision, readonlySubject, classId, selectedMonth]);
  useEffect(() => {
    if (!term || !classId || tab !== "CLASS") return;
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
  }, [term, classId, revision, sheetRevision, tab]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("year")) setYear(p.get("year")!);
    if (p.get("term")) setTerm(p.get("term")!);
    if (p.get("scope")) setScope(p.get("scope")!);
    if (teacher && p.get("view") === "topics") setTab("LESSONS");
    const requestedDate=p.get("date");if(teacher && requestedDate && /^20\d{2}-\d{2}-\d{2}$/.test(requestedDate))setMonth(requestedDate.slice(0,7));
    if (p.get("lesson")) setEditor(p.get("lesson")!);
    const source = p.get("source"),
      date = p.get("date");
    if (source && date && date <= today())
      api<{ id: string }>("/journal/lessons/open", {
        method: "POST",
        body: JSON.stringify({ sourceId: source, date }),
      })
        .then((l) => setEditor(l.id))
        .catch((e) => setError(`${short(date)} kungi dars: ${errorText(e)}`));
  }, []);
  const selectedScope = catalog?.scopes.find((x) => x.id === scope),
    columns = grid?.columns.filter(c => c.date.slice(0, 7) === selectedMonth) || [],
    calendar = teacher ? columns.map(column=>({key:column.key,date:column.date,column})) : journalCalendar(selectedMonth, columns),
    locked = busy || loading || quick.pending;
  const attendanceColumn = columns.find(c=>c.key===attendanceKey) ?? currentAttendanceColumn(columns, attendanceNow);
  const attendance = useJournalAttendance(teacher && !readonlySubject ? attendanceColumn : null, ()=>setRevision(n=>n+1));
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
    if (readOnly || busy || readonlySubject || c.cancelled || c.date > today()) return;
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
    if (readOnly || readonlySubject || !c.quickEditable || busy || quick.pending) return;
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
      setError(`${short(c.date)} · ${c.ordinal}-dars: ${errorText(e)}`);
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
      else if (grid && scope && range && !readonlySubject) {
        await download(
          "/journal/export",
          {
            termId: term,
            scopeId: scope,
            ...range,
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
    <div className={`${s.workspace} ${teacher ? s.teacher : ""} journal-board`} data-journal-workspace>
      <header className={s.header}>
        <div>
          <div className={s.breadcrumbRow}>
            <a className={s.back} href="/dashboard" aria-label="Bosh sahifaga qaytish">‹</a>
            <p className={s.breadcrumb}>Elektron jurnal › Jurnal</p>
          </div>
          <h1>{teacher ? "Elektron jurnal" : "Jurnal"}</h1>
        </div>
        <div className={s.actions}>
          {teacher && tab === "LESSONS" && <button disabled={locked || !columns.some(c=>!c.cancelled&&c.date<=today())} onClick={()=>{const c=columns.filter(c=>!c.cancelled&&c.date<=today()).at(-1);if(c)void open(c)}}>+ Mavzu kiritish</button>}
          <button disabled={locked} onClick={() => window.print()}>
            {tab === "CLASS" ? "Chorak qaydnomasi (PDF)" : "Chop etish"}
          </button>
          <button
            hidden={teacher && tab === "QUARTERS"}
            disabled={locked || (tab === "CLASS" ? !sheet : !grid)}
            onClick={() => void exportData()}
          >
            Eksport (Excel)
          </button>
        </div>
      </header>
      <nav className={s.tabs} aria-label="Jurnal ko‘rinishi">
        {(teacher ? [["SUBJECT", "Jurnal"], ["LESSONS", "Mavzular va uy vazifasi"], ["QUARTERS", "Choraklik baholar"]] : [
          ["SUBJECT", "Fan jurnali"], ["CLASS", "Sinf jurnali"], ["LESSONS", "Dars yozuvlari"],
        ]).map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              if (id !== "SUBJECT") setReadonlySubject("");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {quick.pending && <p className={s.muted} role="status">Kiritilgan baholar saqlanmoqda. Saqlanmagan kataklarni tekshiring.</p>}
      {[...quick.drafts].filter(([, d]) => d.phase === "error").map(([key, draft]) => (
        <div className={s.error} role="alert" key={key}>
          <p>{short(draft.seed.date)} · {draft.error}</p>
          <button type="button" onClick={() => void quick.flush(key, true)}>Qayta saqlash</button>{" "}
          <button type="button" onClick={() => quick.reset(key)}>O‘zgarishni qaytarish</button>
        </div>
      ))}
      {reasonDraft && (
        <form className={s.card} onSubmit={event => {
          event.preventDefault();
          void quick.confirmReason(reasonDraft[0], quickReason);
        }}>
          <label>
            Bu tuzatish uchun sabab talab qilinadi
            <textarea required minLength={5} maxLength={300} value={quickReason} onChange={event => setQuickReason(event.target.value)} />
          </label>
          <button type="submit">Sabab bilan saqlash</button>{" "}
          <button type="button" onClick={() => quick.reset(reasonDraft[0])}>O‘zgarishni qaytarish</button>
        </form>
      )}
      <section className={s.toolbar}>
        {tab === "CLASS" ? (
          <>
            <button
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
            </button>
            <select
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
            </select>
            <button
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
            </button>
          </>
        ) : (
          <>
            <button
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
            </button>
            {readonlySubject ? (
              <button
                onClick={() => {
                  setReadonlySubject("");
                  setTab("CLASS");
                }}
              >
                {sheet?.schoolClass.code} ·{" "}
                {sheet?.subjects.find((x) => x.id === readonlySubject)?.name} ·
                Faqat ko‘rish
              </button>
            ) : (
              <select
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
              </select>
            )}
            <button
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
            </button>
          </>
        )}
        {catalog && catalog.years.length > 1 && <select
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
        </select>}
        <select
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
        </select>
        {tab !== "CLASS" && months.length > 0 && <select
          aria-label="Jurnal oyi"
          value={selectedMonth}
          disabled={busy}
          onChange={e => { setMonth(e.target.value); setGrid(null); setSelected(null); }}
        >
          {months.map(m => <option key={m} value={m}>{monthNames[Number(m.slice(5, 7)) - 1]} {m.slice(0, 4)}</option>)}
        </select>}
        {tab !== "CLASS" && (
          <span className={s.pill + " " + s.green}>
            {grid?.term.status === "CLOSED" ? "Yopilgan" : "Joriy"}
          </span>
        )}
        <span className={s.muted}>
          {tab === "CLASS"
            ? sheet
              ? `${sheet.students.length} o‘quvchi · sinf rahbari ${sheet.schoolClass.homeroomTeacher ? [sheet.schoolClass.homeroomTeacher.lastName, sheet.schoolClass.homeroomTeacher.firstName].join(" ") : "belgilanmagan"}`
              : ""
            : `${grid?.total || 0} o‘quvchi · ${sel?.column.teacherName || ""}`}
        </span>
        <div className={s.toolbarEnd}>
          {tab === "CLASS" ? (
            <span className={s.muted}>
              Chorak ballari (0–100). Fanni bosing, fan jurnali ochiladi
            </span>
          ) : (
            <>
              <button
                className={s.navy}
                disabled={locked || !!readonlySubject || !grid?.columns.length}
                onClick={() => setPicker("CONTROL")}
              >
                + Nazorat ishi
              </button>
              <button
                disabled={locked || !!readonlySubject || !grid?.columns.length}
                onClick={() => setPicker("LESSON")}
              >
                Dars qo‘shish
              </button>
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
          <section className={s.card + ' ' + s.monthCard}>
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
                  <span key={label} className={s.pill + " " + color}>
                    {label}
                  </span>
                ))}
                <span>· A kelmadi · S sababli (davomatdan)</span>
              </div>
            </div>
            {!readonlySubject && (
              <p className={s.muted}>
                Bahoni katakka yozing. Enter, Tab yoki strelkalar bilan kataklar orasida yuring. Baho avtomatik saqlanadi.
              </p>
            )}
            {teacher && !readonlySubject && <div className={s.attendanceToolbar}><label>Davomat darsi<select aria-label="Jurnaldagi davomat darsi" value={attendanceKey} disabled={attendance.pending} onChange={e=>setAttendanceKey(e.target.value)}><option value="">Joriy dars · avtomatik</option>{columns.filter(c=>c.date<=today()&&!c.cancelled).map(c=><option key={c.key} value={c.key}>{short(c.date)} · {c.ordinal}-dars</option>)}</select></label>{attendance.toolbar}</div>}
            <div
              className={s.scroll}
              tabIndex={0}
              aria-label="Fan baholari jadvali"
            >
              <table className={s.gradeTable} style={{ minWidth: 176 + calendar.length * 34 + (teacher ? 144 : 4 * 64), width: teacher ? 176 + calendar.length * 34 + 144 : undefined }}>
                <caption className={s.printCaption}>{readonlySubject ? `${sheet?.schoolClass.code || ''} · ${sheet?.subjects.find(x => x.id === readonlySubject)?.name || ''}` : `${selectedScope?.name || ''} · ${selectedScope?.subjectName || ''}`} · {monthNames[Number(selectedMonth.slice(5, 7)) - 1]} {selectedMonth.slice(0, 4)}</caption>
                <colgroup>
                  <col className={s.nameColumn}/>{teacher && <col style={{width:80}}/>}
                  {calendar.map(slot => <col key={slot.key} className={s.dayColumn}/>)}
                  <col span={teacher ? 1 : 4} className={s.summaryColumn}/>
                </colgroup>
                <thead>
                  <tr>
                    <th>O‘quvchi</th>{teacher && <th>Davomat<br/><small>K / A</small></th>}
                    {calendar.map(({ column: c, key, date }) => {
                      if (!c) return <th key={key} title={short(date) + ' · Jadvalda dars yo‘q'}><span className={s.emptyDate}>{short(date)}<br/>—</span></th>;
                      const a = assessment(c);
                      return (
                        <th key={c.key}>
                          <button
                            className={`${s.columnButton} ${teacher && c.date === today() ? s.todayColumn : ""}`}
                            disabled={c.cancelled || c.date > today()}
                            title={`${short(c.date)} · ${c.ordinal}-dars · ${a?.name || 'Kunlik'} · ${c.teacherName}`}
                            onClick={() => {setSelected({ column: c });if(teacher)setAttendanceKey(c.key)}}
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
                                ? "Naz."
                                : a?.kind === "FINAL"
                                  ? "Imt."
                                  : "Kunlik"}
                            </span>
                            {columns.filter(other => other.date === c.date).length > 1 && <small>{c.ordinal}-dars</small>}
                            {c.substitution && <small>Zamena</small>}
                          </button>
                        </th>
                      );
                    })}
                    {!teacher && <>
                    <th>
                      Joriy
                      {grid.grading && (
                        <>
                          <br />
                          {grid.grading.currentWeight}%
                        </>
                      )}
                    </th>
                    <th>
                      Nazorat
                      {grid.grading && (
                        <>
                          <br />
                          {grid.grading.controlWeight}%
                        </>
                      )}
                    </th>
                    <th>
                      Imtihon
                      {grid.grading && (
                        <>
                          <br />
                          {grid.grading.finalWeight}%
                        </>
                      )}
                    </th>
                    </>}
                    <th>
                      {teacher ? 'O‘rtacha' : <>Chorak<br/>bahosi</>}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {grid.students.map((p) => {
                    const result = grid.averages.find(
                      (x) => x.studentId === p.id,
                    );
                    return (
                      <tr key={p.id}>
                        <td>
                          <strong>{journalName(p)}</strong>
                        </td>
                        {teacher && attendance.cell(p)}
                        {calendar.map(({ column: c, key, date }) => {
                          if (!c || c.date > today()) return <td key={key}><span className={s.grade + ' ' + s.empty} aria-label={short(date) + (c ? ' · Kelgusi dars' : ' · Dars yo‘q')}>—</span></td>;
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
                            <td key={c.key}>
                              {!eligible || c.cancelled ? (
                                <span className={s.grade + " " + s.empty}>
                                  —
                                </span>
                              ) : !absent && !readonlySubject && (!a || a.kind === "CURRENT") && !a?.examId ? (
                                <div className={`${s.inlineCell} ${scoreClass(m?.score)}`} onFocusCapture={() => {
                                  setSelected({ column: c, student: p, assessmentId: a?.id });
                                  setError("");
                                }}>
                                  <QuickGradeCell
                                    grid={grid} pupil={p} column={c} controller={quick} compact
                                    details={() => void open(c)} detailsDisabled={locked}
                                    onNavigate={() => {}}
                                  />
                                </div>
                              ) : (
                                <button
                                  title={
                                    absent
                                      ? "Davomatdan: bu o‘quvchiga ball qo‘yilmaydi"
                                      : c.quickEditable && !readonlySubject
                                        ? "Baho kiritish uchun bosing yoki Enter."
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
                                  aria-label={`${journalName(p)}, ${c.date}, ${c.ordinal}-dars, ${a?.name || "Kunlik"}, ${code ?? m?.score ?? "bahosiz"}`}
                                >
                                  {code ??
                                    (m?.status === "SCORED"
                                      ? m.score
                                      : m?.status === "NOT_SUBMITTED"
                                        ? "Q"
                                        : m?.status === "VOIDED"
                                          ? "×"
                                          : "·")}
                                </button>
                              )}
                            </td>
                          );
                        })}
                        {!teacher && ["CURRENT", "CONTROL", "FINAL"].map((k) => (
                          <td key={k}>
                            <span className={s.grade + " " + s.summaryScore}>
                              {k === "CURRENT" ? dailyDisplay(dailyAverage(result)) : round(result?.components?.[k]?.average)}
                            </span>
                          </td>
                        ))}
                        <td>
                          <span
                            className={
                              s.grade + " " + scoreClass(teacher ? dailyAverage(result) : result?.value)
                            }
                            title={
                              teacher ? "Kunlik baholar o‘rtachasi. Chorak natijasi alohida hisoblanadi." : result?.status === "INSUFFICIENT"
                                ? "Taxminiy: joriy baholar yetarli emas"
                                : result?.status === "INCOMPLETE"
                                  ? "Baho guruhlari to‘liq emas"
                                  : ""
                            }
                          >
                            {teacher ? dailyDisplay(dailyAverage(result)) : result?.value ?? "—"}
                            {!teacher && result?.status === "INSUFFICIENT" && <sup>*</sup>}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className={s.more}>
              {grid.students.length} o‘quvchi
              {" · "}{monthNames[Number(selectedMonth.slice(5, 7)) - 1]}{teacher ? "dagi darslar" : "ning barcha sanalari"} · {columns.length} ta dars{readonlySubject ? " · Faqat ko‘rish" : ""}
            </p>
            {!columns.length && (
              <p className={s.muted}>
                Bu davrda jadvaldagi darslar mavjud emas.
              </p>
            )}
          </section>
          <div className={s.threeCards}>
            <section className={s.card}>
              <div className={s.cardTitle}>
                <h2>
                  Tanlangan dars {sel ? "· " + short(sel.column.date) : ""}
                  {selAssessment?.kind === "CONTROL" ? " · Nazorat ishi" : ""}
                </h2>
                <span className={s.pill}>Davomat bilan bog‘liq</span>
              </div>
              <div className={s.fieldBox}>
                <small>Mavzu</small>
                <p>{sel?.column.topic || "Mavzu kiritilmagan"}</p>
              </div>
              <div className={s.fieldBox}>
                <small>Uy vazifasi</small>
                <p>{sel?.column.homework || "Uy vazifasi kiritilmagan"}</p>
              </div>
              {sel && !readonlySubject && !sel.column.cancelled && sel.column.date <= today() && (
                <button
                  className={s.textButton}
                  disabled={busy}
                  onClick={() => void open(sel.column)}
                >
                  Mavzu, uy vazifasi va baholarni tahrirlash →
                </button>
              )}
            </section>
            <section className={s.card}>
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
                      <span
                        className={s.pill + " " + scoreClass(selectedScore)}
                      >
                        {selectedScore >= 86
                          ? "A’lo"
                          : selectedScore >= 71
                            ? "Yaxshi"
                            : selectedScore >= 56
                              ? "Qoniqarli"
                              : "Qoniqarsiz"}
                      </span>
                    </>
                  )}
                </p>
              </div>
              {sel?.student && !selectedAbsent && !readonlySubject && sel.column.quickEditable && selAssessment && selAssessment.kind !== "CURRENT" && !selAssessment.examId && (
                <button className={s.textButton} disabled={busy} onClick={() => void edit(sel.column, sel.student!)}>Bahoni tahrirlash →</button>
              )}
              <p className={s.muted}>
                Tuzatish: {grid.grading?.correctionDays ?? 3} kun ichida
                o‘qituvchi, keyin zavuch tasdig‘i bilan. Yopilgan chorak
                o‘zgartirilmaydi.
              </p>
            </section>
            <section className={s.card}>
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
            </section>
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
          <section className={s.card}>
            <div className={s.cardTitle}>
              <h2>{sheet.schoolClass.code} sinf · chorak natijalari</h2>
              <p className={s.muted}>Reyting o‘rtacha ball bo‘yicha</p>
            </div>
            <div
              className={s.scroll}
              tabIndex={0}
              aria-label="Sinf chorak natijalari"
            >
              <table className={s.classTable} style={{ minWidth: 406 + sheet.subjects.length * 51 }}>
                <colgroup>
                  <col className={s.classIndexColumn}/>
                  <col className={s.classNameColumn}/>
                  {sheet.subjects.map(x => <col key={x.id} className={s.classSubjectColumn}/>)}
                  <col className={s.classAverageColumn}/>
                  <col className={s.classAttendanceColumn}/>
                  <col className={s.classRankColumn}/>
                </colgroup>
                <thead>
                  <tr>
                    <th>№</th>
                    <th>O‘quvchi</th>
                    {sheet.subjects.map((x) => (
                      <th key={x.id}>
                        <button
                          className={s.columnButton + ' ' + s.subjectHeading}
                          aria-label={x.name}
                          title={x.name}
                          onClick={() => subjectFromClass(x.id)}
                          disabled={!x.graded}
                        >
                          <span className={s.subjectLabel} aria-hidden="true">
                            {subjectTitleLines(x.name).map((line, i) => <span key={i}>{line}</span>)}
                          </span>
                        </button>
                      </th>
                    ))}
                    <th>O‘rtacha</th>
                    <th>Davomat</th>
                    <th>O‘rin</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.students.map((p, i) => (
                    <tr key={p.id}>
                      <td>{i + 1}</td>
                      <td>
                        <strong>{journalName(p)}</strong>
                      </td>
                      {sheet.subjects.map((x) => {
                        const result = p.results.find(
                          (r) => r.subjectId === x.id,
                        );
                        return (
                          <td key={x.id}>
                            <button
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
                            </button>
                          </td>
                        );
                      })}
                      <td>
                        <span className={s.grade + " " + scoreClass(p.average)}>
                          {p.average?.toFixed(1) ?? "—"}
                        </span>
                      </td>
                      <td
                        className={
                          p.attendance !== null && p.attendance >= 90
                            ? s.greenText
                            : s.redText
                        }
                      >
                        <strong>
                          {p.attendance !== null ? p.attendance + "%" : "—"}
                        </strong>
                      </td>
                      <td>
                        <strong>{p.rank ?? "—"}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={s.more}>
              {sheet.students.length} o‘quvchi
              {" · "}{sheet.term.name}
            </p>
          </section>
        </>
      )}
      {tab === "CLASS" && !classes.length && !loading && (
        <section className={s.card}>
          <h2>Sinf jurnali mavjud emas</h2>
          <p className={s.muted}>
            Sinf rahbari o‘z sinfining barcha fan natijalarini shu yerda
            ko‘radi.
          </p>
        </section>
      )}
      {teacher && tab === "QUARTERS" && catalog && scope && term && <TeacherQuarters scope={scope} term={term} />}
      {tab === "LESSONS" && (
        <section className={s.card}>
          <div className={s.cardTitle}>
            <h2>{teacher ? "Mavzular va uy vazifasi" : "Dars yozuvlari"}</h2>
            <button hidden={teacher} onClick={() => setLegacy(true)}>
              Natijalar, tarix va chorak nazorati →
            </button>
          </div>
          <div className={s.scroll}>
            <table className={s.lessonTable}>
              <colgroup>
                <col className={s.lessonDateColumn}/>
                <col className={s.lessonTeacherColumn}/>
                <col className={s.lessonTopicColumn}/>
                <col className={s.lessonHomeworkColumn}/>
                <col className={s.lessonActionColumn}/>
              </colgroup>
              <thead>
                <tr>
                  <th>Sana · dars</th>
                  <th>{teacher ? "Holat" : "O‘qituvchi"}</th>
                  <th>Mavzu</th>
                  <th>Uy vazifasi</th>
                  <th>Amal</th>
                </tr>
              </thead>
              <tbody>
                {columns.map((c) => (
                  <tr key={c.key}>
                    <td>
                      {short(c.date)} · {c.ordinal}
                    </td>
                    <td>{teacher ? (c.topic ? "To‘ldirilgan" : "To‘ldirilmagan") : c.teacherName}</td>
                    <td>{c.topic || "Kiritilmagan"}</td>
                    <td>{c.homework || "—"}</td>
                    <td>
                      <button
                        disabled={readOnly || busy || !!readonlySubject || c.cancelled || c.date > today()}
                        onClick={() => void open(c)}
                      >
                        Ochish →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!columns.length && !loading && <p className={s.muted}>Tanlangan oyda dars yozuvlari yo‘q.</p>}
        </section>
      )}
      {!loading &&
        !catalog?.scopes.length &&
        tab === "SUBJECT" &&
        !readonlySubject && (
          <section className={s.card}>
            <h2>Jurnal uchun darslar hali yo‘q</h2>
            <p className={s.muted}>
              Fan va o‘qituvchi biriktirilib, asosiy dars jadvali nashr etilgach
              ustunlar avtomatik paydo bo‘ladi.
            </p>
          </section>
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
                <button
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
                </button>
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
              <input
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
              <textarea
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
              <button
                type="button"
                disabled={busy}
                onClick={() => setGrade(null)}
              >
                Bekor qilish
              </button>
              <button className={s.primary} disabled={busy}>
                Saqlash
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {teacher && editor && <TeacherTopic id={editor} close={()=>setEditor('')} saved={()=>setRevision(v=>v+1)}/>}
      {editor && !teacher && (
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
    <section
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
    </section>
  );
}
