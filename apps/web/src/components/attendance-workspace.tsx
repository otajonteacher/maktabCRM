"use client";
import {ReportsManager} from './reports-manager';
import {DisciplineQuick} from "./discipline-quick";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {currentAttendanceColumn} from "@/lib/journal-attendance";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import { Dialog } from "./student-controls";
import { InboxLink } from "./community-workspace";
import {
  AttendanceMeta,
  Lesson,
  Detail,
  Edit,
  School,
  Monthly,
  Excuses,
  labels,
  letters,
  reasons,
  name,
  time,
  civil,
  dateShift,
  monthDates,
  post,
  editRow,
} from "@/lib/attendance";
import s from "./attendance.module.css";
import { StudentExcuses } from "./student-excuses";
const tabs = [
  ["mark", "Belgilash"],
  ["history", "Tarix"],
  ["school", "Maktab bo‘yicha"],
  ["month", "Oylik jurnal"],
  ["excuses", "Sababli yo‘qliklar"],
] as const;
type Tab = (typeof tabs)[number][0];
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "So‘rov bajarilmadi.";
function mayNavigate() {
  if (!document.querySelector('[data-attendance-pending="true"]')) return true;
  window.dispatchEvent(new Event("attendance-save-before-navigation"));
  return false;
}
function Badge({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`${s.badge} ${s[tone] ?? ""}`}>{children}</span>;
}
export function AttendanceWorkspace({ name: displayName }: { name: string }) {
  return (
    <div className={s.personal}>
      <header>
        <Link href="/dashboard">‹ Kabinet</Link>
        <strong>{displayName}</strong>
        <InboxLink />
      </header>
      <main>
        <Attendance />
      </main>
    </div>
  );
}
export function Attendance({teacher=false,readOnly=false}:{teacher?:boolean;readOnly?:boolean}={}) {
  const [meta, setMeta] = useState<AttendanceMeta | null>(null),
    [tab, setTab] = useState<Tab>(readOnly?"school":"mark"),
    [date, setDate] = useState(""),
    [classId, setClass] = useState(""),
    [month, setMonth] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [revision, setRevision] = useState(0),
    [exporting, setExporting] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<AttendanceMeta>("/attendance/meta", { ...post({}), signal: c.signal })
      .then((m) => {
        setMeta(m);
        const requestedDate = new URLSearchParams(window.location.search).get("date");
        setDate(requestedDate && /^20\d{2}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : m.date);
        setMonth(m.date.slice(0, 7));
        setClass(m.classes[0]?.id ?? "");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, []);
  const notify = (v: string) => {
    setNotice(v);
    setRevision((v) => v + 1);
  };
  async function remind(sourceId?: string) {
    try {
      const r = await api<{ count: number }>(
        "/attendance/remind",
        post({ date, ...(sourceId ? { sourceId } : {}) }),
      );
      notify(`${r.count} ta dars uchun eslatma tayyorlandi.`);
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function exportMonth() {
    if (!classId) return;
    setExporting(true);
    try {
      await staffDownload("/attendance/export", "davomat.xlsx", {
        classId,
        month,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }
  async function exportSchool() {
    setExporting(true);
    try {
      await staffDownload("/attendance/export-school", "maktab-davomati.xlsx", {
        date,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }
  const [addExcuse, setAddExcuse] = useState(0),
    [exportExcuse, setExportExcuse] = useState(0);
  const active = teacher && tab === "mark" ? "Bugun" : tabs.find((t) => t[0] === tab)![1];
  return (
    <section className={`${s.workspace} ${teacher ? s.teacher : ""}`}>
      <p className={s.breadcrumb}>Davomat › {active}</p>
      <div className={s.heading}>
        <h1>Davomat</h1>
        {!readOnly&&<div className={s.actions}>
          {tab === "excuses" ? (
            <>
              <button
                className={s.secondary}
                onClick={() => setExportExcuse((n) => n + 1)}
              >
                Eksport
              </button>
              <button
                className={s.primary}
                onClick={() => setAddExcuse((n) => n + 1)}
              >
                + Yo‘qlik qo‘shish
              </button>
            </>
          ) : tab === "school" ? (
            <>
              <details className={s.exportMenu}>
                <summary className={s.secondary}>Eksport ⌄</summary>
                <div>
                  <button
                    disabled={exporting}
                    onClick={() => void exportSchool()}
                  >
                    Excel yuklab olish
                  </button>
                  <button onClick={() => window.print()}>
                    Chop etish / PDF
                  </button>
                </div>
              </details>
              <button className={s.primary} onClick={() => void remind()}>
                Hammasiga eslatma yuborish
              </button>
            </>
          ) : tab === "month" ? (
            <>
              <button className={s.secondary} onClick={() => window.print()}>
                Chop etish / PDF
              </button>
              <button
                className={s.secondary}
                disabled={!classId || exporting}
                onClick={() => void exportMonth()}
              >
                Eksport (Excel)
              </button>
            </>
          ) : tab === "mark" ? (
            <button className={s.secondary} onClick={() => window.print()}>
              Davomat varag‘ini chop etish
            </button>
          ) : null}
        </div>}
      </div>
      <nav className={s.tabs} aria-label="Davomat ko‘rinishlari">
        {tabs
          .filter(
            ([id]) => readOnly ? ["school","month"].includes(id) :
              id === "mark" ||
              (id === "history" && teacher) ||
              (id === "school" && meta?.access.manage) ||
              (!teacher && ["month", "excuses"].includes(id) &&
                (meta?.access.manage || !!meta?.access.homerooms.length)),
          )
          .map(([id, label]) => (
            <button
              key={id}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => {
                if (!mayNavigate()) return;
                setError("");
                setNotice("");
                setTab(id);
              }}
            >
              {teacher && id === "mark" ? "Bugun" : label}
            </button>
          ))}
      </nav>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={s.success} role="status">
          {notice}
        </p>
      )}
      {tab === "history" && teacher ? <>{!!meta?.access.homerooms.length && <div className={s.actions}><button className={s.secondary} onClick={()=>{if(mayNavigate())setTab('excuses')}}>Sababli yo‘qlik arizalari</button></div>}<ReportsManager teacher section="attendance"/></> : !meta || !date ? (
        <p role="status">Davomat yuklanmoqda…</p>
      ) : (
        <>
          {!["month", "excuses"].includes(tab) && (
            <div className={s.datebar}>
              <div className={s.actions}>
                <button
                  className={s.secondary}
                  aria-label="Oldingi kun"
                  onClick={() => mayNavigate() && setDate(dateShift(date, -1))}
                >
                  ‹
                </button>
                <button
                  className={s.dateButton}
                  onClick={() => mayNavigate() && setDate(meta.date)}
                >
                  {date === meta.date ? "Bugun · " : ""}
                  {
                    [
                      "Yakshanba",
                      "Dushanba",
                      "Seshanba",
                      "Chorshanba",
                      "Payshanba",
                      "Juma",
                      "Shanba",
                    ][new Date(date + "T12:00:00Z").getUTCDay()]
                  }
                  , {civil(date)}
                </button>
                <button
                  className={s.secondary}
                  aria-label="Keyingi kun"
                  onClick={() => mayNavigate() && setDate(dateShift(date, 1))}
                >
                  ›
                </button>
                <input
                  type="date"
                  aria-label="Davomat sanasi"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value && mayNavigate())
                      setDate(e.target.value);
                  }}
                />
              </div>
              {tab === "school" && (
                <span className={s.muted}>
                  Hozir:{" "}
                  {new Intl.DateTimeFormat("uz-UZ", {
                    timeZone: "Asia/Tashkent",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date())}
                </span>
              )}
            </div>
          )}
          {tab === "mark" && (
            <Marking
              key={date}
              meta={meta}
              date={date}
              teacher={teacher}
              revision={revision}
              notify={notify}
            />
          )}
          {tab === "school" && (
            <>
              <SchoolBoard
                date={date}
                meta={meta}
                revision={revision}
                remind={remind}
                open={(lesson) => {
                  setTab("mark");
                  window.sessionStorage.setItem(
                    "attendance-source",
                    lesson.sourceId,
                  );
                }}
              />
              <ClosureCalendar
                date={date}
                revision={revision}
                notify={notify}
              />
            </>
          )}
          {tab === "month" && (
            <MonthlyBoard
              meta={meta}
              classId={classId}
              setClass={setClass}
              month={month}
              setMonth={setMonth}
              revision={revision}
            />
          )}
          {tab === "excuses" && (
            <StudentExcuses
              addRequest={addExcuse}
              exportRequest={exportExcuse}
            />
          )}
        </>
      )}
    </section>
  );
}
function Marking({
  meta,
  date,
  teacher = false,
  revision,
  notify,
}: {
  meta: AttendanceMeta;
  date: string;
  teacher?: boolean;
  revision: number;
  notify: (s: string) => void;
}) {
  const [lessons, setLessons] = useState<Lesson[]>([]),
    [empty, setEmpty] = useState<{ code: string; message: string } | null>(
      null,
    ),
    [source, setSource] = useState(""),
    [autoLesson,setAutoLesson] = useState(true),
    [error, setError] = useState(""),
    [classFilter, setFilter] = useState(""),
    [teacherFilter, setTeacher] = useState(""),
    [loading, setLoading] = useState(true),
    [localRev, setLocalRev] = useState(0);
  const selectionInitialized = useRef(false);
  useEffect(() => {
    selectionInitialized.current = false;
    setAutoLesson(true);
  }, [date]);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    api<{ lessons: Lesson[]; empty: { code: string; message: string } | null }>(
      "/attendance/day",
      {
        ...post({ date, ...(classFilter ? { classId: classFilter } : {}) }),
        signal: c.signal,
      },
    )
      .then((b) => {
        setLessons(b.lessons);
        setEmpty(b.empty);
        const requested =
            window.sessionStorage.getItem("attendance-source") ||
            new URLSearchParams(window.location.search).get("source"),
          scope = new URLSearchParams(window.location.search).get("scope");
        window.sessionStorage.removeItem("attendance-source");
        if (!selectionInitialized.current) {
          setAutoLesson(!(requested || scope));
          selectionInitialized.current = true;
        }
        setSource((old) =>
          b.lessons.some((l) => l.sourceId === old)
            ? old
            : (b.lessons.find(
                (l) =>
                  l.sourceId === requested || (scope && l.scopeId === scope),
              )?.sourceId ??
              b.lessons.find(
                (l) =>
                  !l.finalized &&
                  l.startMinute <=
                    Number(
                      new Intl.DateTimeFormat("en-GB", {
                        timeZone: "Asia/Tashkent",
                        hour: "2-digit",
                        hourCycle: "h23",
                      }).format(new Date()),
                    ) *
                      60 +
                      Number(
                        new Intl.DateTimeFormat("en-GB", {
                          timeZone: "Asia/Tashkent",
                          minute: "2-digit",
                        }).format(new Date()),
                      ),
              )?.sourceId ??
              b.lessons[0]?.sourceId ??
              ""),
        );
        setError("");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [date, classFilter, revision, localRev]);
  useEffect(() => {
    if (!teacher || !autoLesson || date !== meta.date) return;
    const selectCurrent = () => {
      if (document.querySelector('[data-attendance-pending="true"]')) return;
      const next = currentAttendanceColumn(
        lessons
          .filter(l => l.teacherId === meta.access.staffId &&
            (!classFilter || l.classes.some(c => c.id === classFilter)))
          .map(l => ({ key: l.sourceId, date, startMinute: l.startMinute, cancelled: false })),
        new Date().toISOString(),
      );
      if (next) setSource(next.key);
    };
    selectCurrent();
    const timer = setInterval(selectCurrent, 30000);
    return () => clearInterval(timer);
  }, [teacher, autoLesson, date, meta.date, meta.access.staffId, lessons, classFilter]);
  const teachers = [
      ...new Map(lessons.map((l) => [l.teacherId, l.teacher])).entries(),
    ],
    filtered = lessons.filter((l) => !teacherFilter || l.teacherId === teacherFilter);
  return (
    <>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <section className={s.card}>
        <div className={s.cardHeading}>
          <h2>Bugungi darslarim</h2>
          <span className={s.muted}>
            {civil(date)} ·{" "}
            {meta.access.manage
              ? "Barcha o‘qituvchilar"
              : "O‘z darslaringiz va sinf rahbarligi"}
          </span>
          <div className={s.filters}>
            {teacher && date===meta.date && <button className={s.secondary} aria-pressed={autoLesson} onClick={()=>{if(mayNavigate())setAutoLesson(true)}}>Joriy dars</button>}
            {meta.access.manage && (
              <select
                aria-label="Dars o‘qituvchisi"
                value={teacherFilter}
                onChange={(e) => {
                  if (!mayNavigate()) return;
                  setTeacher(e.target.value);
                  const l = lessons.find(
                    (l) => !e.target.value || l.teacherId === e.target.value,
                  );
                  if (l) setSource(l.sourceId);
                }}
              >
                <option value="">Barcha o‘qituvchilar</option>
                {teachers.map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
            )}
            {meta.classes.length > 0 && (
              <select
                aria-label="Dars sinfi"
                value={classFilter}
                onChange={(e) => {
                  if (mayNavigate()) setFilter(e.target.value);
                }}
              >
                <option value="">Barcha sinflar</option>
                {meta.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className={s.lessonPills}>
          {filtered.map((l) => (
            <button
              key={l.sourceId}
              aria-pressed={l.sourceId === source}
              className={`${s.lessonPill} ${l.finalized ? s.done : ""} ${l.sourceId === source ? s.active : ""}`}
              onClick={() => {if(mayNavigate()){setAutoLesson(false);setSource(l.sourceId)}}}
            >
              <strong>
                {l.ordinal}-dars · {l.classes.map((c) => c.code).join(", ")}
                {l.group ? " · " + l.group : ""}
              </strong>
              <small>
                {l.finalized
                  ? `✓ belgilangan ${l.known}/${l.count}`
                  : `${time(l.startMinute)}–${time(l.endMinute)}`}
                {l.substitution ? " · Zamena" : ""}
              </small>
            </button>
          ))}
        </div>
        {loading ? (
          <p role="status">Darslar yuklanmoqda…</p>
        ) : (
          !filtered.length && (
            <div className={s.empty} role="status">
              <p>
                {error
                  ? "Darslar olinmadi. So‘rovni qayta bajaring."
                  : empty?.message ||
                    "Tanlangan filtrlar bo‘yicha dars topilmadi. Boshqa sana yoki filtrni tanlang."}
              </p>
              {meta.access.manage && empty?.code === "TIMETABLE_REQUIRED" && (
                <Link href="/dashboard/schedule">Dars jadvalini ochish →</Link>
              )}
              {meta.access.manage && empty?.code === "ASSIGNMENT_REQUIRED" && (
                <Link href="/dashboard/schedule/assignments">
                  Dars yuklamasini biriktirish →
                </Link>
              )}
            </div>
          )
        )}
      </section>
      {source && filtered.some((l) => l.sourceId === source) && (
        <LessonEditor
          key={source + date}
          sourceId={source}
          teacher={teacher}
          date={date}
          onSaved={() => setLocalRev((v) => v + 1)}
          notify={notify}
        />
      )}
    </>
  );
}
function LessonEditor({
  sourceId,
  teacher = false,
  date,
  onSaved,
  notify,
}: {
  sourceId: string;
  teacher?: boolean;
  date: string;
  onSaved: () => void;
  notify: (s: string) => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null),
    [rows, setRows] = useState<Edit[]>([]),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(""),
    [reason, setReason] = useState(""),
    [finalized, setFinalized] = useState(false),
    [expanded, setExpanded] = useState(""),
    [leave, setLeave] = useState(false),
    [returning, setReturning] = useState<Detail["rows"][number] | null>(null);
  const version = useRef(0),
    saving = useRef(false),
    latest = useRef(rows),
    confirmedRows = useRef<Edit[]>([]);
  latest.current = rows;
  useEffect(() => {
    const c = new AbortController();
    api<Detail>("/attendance/lesson", {
      ...post({ sourceId, date }),
      signal: c.signal,
    })
      .then((d) => {
        setDetail(d);
        setRows(d.rows.map(editRow));
        confirmedRows.current = d.rows.map(editRow);
        version.current = d.version;
        setFinalized(d.finalized);
        setSaved(d.updatedAt ?? "");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [sourceId, date]);
  useEffect(() => {
    const show = () => setLeave(true);
    window.addEventListener("attendance-save-before-navigation", show);
    return () =>
      window.removeEventListener("attendance-save-before-navigation", show);
  }, []);
  const invalid = rows.some((p) => p.status === "EXCUSED" && !p.excuse),
    past = detail
      ? date <
        new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" }).format(
          new Date(detail.serverNow),
        )
      : false;
  async function persist(finalize: boolean) {
    if (!detail || saving.current) return false;
    if (invalid) { setError("Sababli yo‘qlik uchun tasdiqlangan asos kerak."); return false; }
    if (past && reason.trim().length < 3) { setError("O‘tgan kun davomatini saqlash uchun tuzatish sababini kiriting (kamida 3 belgi)."); document.getElementById("attendance-correction-reason")?.focus(); return false; }
    if (finalize && latest.current.some(p=>p.status === "UNKNOWN")) { setError("Barcha o‘quvchilar davomatini belgilang yoki «Hammasi keldi» tugmasidan foydalaning."); return false; }
    saving.current = true;
    setBusy(true);
    const snapshot = latest.current;
    try {
      const r = await api<{
        version: number;
        updatedAt: string;
        finalized: boolean;
      }>(
        "/attendance/save",
        post({
          sourceId,
          date,
          version: version.current,
          rows: snapshot,
          finalize,
          reason,
        }),
      );
      version.current = r.version;
      confirmedRows.current = snapshot;
      setSaved(r.updatedAt);
      setFinalized(r.finalized);
      if (snapshot === latest.current) setDirty(false);
      setError("");
      onSaved();
      if (finalize) notify("Dars davomati yakunlandi.");
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (
      !dirty ||
      busy ||
      invalid ||
      error ||
      (past && reason.trim().length < 3)
    )
      return;
    const timer = setTimeout(() => void persist(false), 800);
    return () => clearTimeout(timer);
  }, [rows, dirty, busy, invalid, reason, error]);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty || saving.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  // Keep pending edits mounted while navigating inside the attendance workspace.
  useEffect(() => {
    if (!dirty) return;
    const capture = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.closest("nav, ." + s.lessonPills + ", ." + s.datebar) ||
        target.closest("a")
      ) {
        e.preventDefault();
        e.stopPropagation();
        setLeave(true);
      }
    };
    document.addEventListener("click", capture, true);
    return () => document.removeEventListener("click", capture, true);
  }, [dirty]);
  function change(id: string, patch: Partial<Edit>) {
    setRows((v) => v.map((p) => (p.studentId === id ? { ...p, ...patch } : p)));
    setDirty(true);
    setFinalized(false);
    setError("");
  }
  const counts = Object.fromEntries(
      ["PRESENT", "LATE", "ABSENT", "EXCUSED"].map((status) => [
        status,
        rows.filter((p) => p.status === status).length,
      ]),
    ),
    skipped = rows.filter(
      (p) =>
        p.status === "ABSENT" &&
        detail?.rows.find((q) => q.id === p.studentId)?.firstStatus &&
        ["PRESENT", "LATE"].includes(
          detail.rows.find((q) => q.id === p.studentId)!.firstStatus!,
        ),
    );
  return (
    <>
      {error && (
        <p role="alert" className={s.error}>
          {error}{" "}
          <button
            className={s.link}
            onClick={() => {
              setError("");
              void persist(false);
            }}
          >
            Qayta saqlash
          </button>
        </p>
      )}
      {!detail ? (
        <p role="status">Dars ro‘yxati yuklanmoqda…</p>
      ) : (
        <div className={s.columns}>
          <section className={s.card} data-attendance-pending={dirty || busy}>
            <div className={s.cardHeading}>
              <h2>
                {detail.classes.map((c) => c.code).join(", ")} ·{" "}
                {detail.subject}
                {detail.group ? " · " + detail.group : ""}
              </h2>
              <span className={s.muted}>
                {detail.count} o‘quvchi · {detail.room}
              </span>
              <div className={s.actions}>
                <button
                  className={s.secondary}
                  disabled={!detail.editable || busy}
                  onClick={() => {
                    setRows(
                      detail.rows.map((p) => {
                        const row = editRow(p);
                        return p.excuse
                          ? row
                          : p.previous
                            ? editRow({
                                ...p,
                                status: p.previous.status,
                                note: p.previous.note,
                              })
                            : row;
                      }),
                    );
                    setDirty(true);
                    setError("");
                  }}
                >
                  Oldingi darsdan ko‘chirish
                </button>
                <button
                  className={s.greenButton}
                  disabled={!detail.editable || busy}
                  onClick={() => {
                    setRows((v) =>
                      v.map((p) =>
                        detail.rows.find((q) => q.id === p.studentId)?.excuse
                          ? p
                          : {
                              ...p,
                              status: "PRESENT",
                              minutes: undefined,
                              excuse: undefined,
                              note: "",
                            },
                      ),
                    );
                    setDirty(true);
                    setError("");
                  }}
                >
                  Hammasi keldi
                </button>
              </div>
            </div>
            <p className={s.help}>
              K keldi · L kechikdi · A kelmadi · S sababli. Har bir dars davomati alohida olinadi. Barchasi kelgan bo‘lsa, “Hammasi keldi” tugmasini bosing.
            </p>
            {!detail.editable && <p className={s.warning}>{detail.lock}</p>}
            {past && detail.editable && (
              <label className={s.reasonField}>
                Tuzatish sababi · o‘tgan kunni saqlash uchun kamida 3 belgi
                <input
                  id="attendance-correction-reason"
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="O‘tgan kun uchun majburiy"
                />
              </label>
            )}
            <div className={s.tableScroll}>
              <table className={s.markTable}>
                <thead>
                  <tr>
                    <th>№</th>
                    <th>O‘quvchi</th>
                    <th>Holat</th>
                    {!teacher && <th>Izoh</th>}
                    <th>{teacher ? "Tez amal" : "Kun holati"}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.rows.map((p, i) => {
                    const row = rows.find((q) => q.studentId === p.id)!;
                    const skip =
                      row.status === "ABSENT" &&
                      ["PRESENT", "LATE"].includes(p.firstStatus ?? "");
                    return (
                      <PupilRow
                        teacher={teacher}
                        earlyReturn={() => setReturning(p)}
                        key={p.id}
                        pupil={p}
                        lessonId={detail.lessonId||''}
                        sourceId={detail.sourceId}
                        date={detail.date}
                        row={row}
                        number={i + 1}
                        skip={skip}
                        editable={detail.editable && !busy}
                        expanded={
                          expanded === p.id ||
                          (row.status === "EXCUSED" && !row.excuse)
                        }
                        expand={() =>
                          setExpanded(expanded === p.id ? "" : p.id)
                        }
                        change={(patch) => change(p.id, patch)}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className={s.editorFooter}>
              <span className={s.muted}>
                {busy
                  ? "Saqlanmoqda…"
                  : dirty
                    ? "Saqlanmagan o‘zgarishlar bor"
                    : saved
                      ? "Avtomatik saqlandi · " +
                        new Intl.DateTimeFormat("uz-UZ", {
                          timeZone: "Asia/Tashkent",
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(saved))
                      : "Boshlang‘ich tanlovlar tayyor"}
                {finalized ? " · ✓ Yakunlangan" : ""}
              </span>
              <button
                className={s.primary}
                disabled={
                  !detail.editable ||
                  busy ||
                  !rows.length
                }
                onClick={() => void persist(true)}
              >
                {busy ? "Saqlanmoqda…" : "Yakunlash"}
              </button>
            </footer>
          </section>
          <aside className={s.aside}>
            <section className={s.card}>
              <div className={s.cardHeading}>
                <h2>Shu dars xulosasi</h2>
                <Badge tone="green">
                  {rows.filter(p=>p.status!=="UNKNOWN").length} / {detail.count} belgilangan
                </Badge>
              </div>
              {teacher && rows.length>0 && <div className={s.teacherDonut} role="img" aria-label={'Davomat '+Math.round((counts.PRESENT+counts.LATE)/rows.length*100)+' foiz'} style={{background:`conic-gradient(#70c8a0 0 ${counts.PRESENT/rows.length*100}%, #f3c15b ${counts.PRESENT/rows.length*100}% ${(counts.PRESENT+counts.LATE)/rows.length*100}%, #e57565 ${(counts.PRESENT+counts.LATE)/rows.length*100}% ${(counts.PRESENT+counts.LATE+counts.ABSENT)/rows.length*100}%, #9ab1e6 ${(counts.PRESENT+counts.LATE+counts.ABSENT)/rows.length*100}% 100%)`}}><span><strong>{Math.round((counts.PRESENT+counts.LATE)/rows.length*100)}%</strong><small>davomat</small></span></div>}
              <dl className={s.summary}>
                {(["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const).map(
                  (status) => (
                    <div key={status}>
                      <dt>{labels[status]}</dt>
                      <dd className={s[status]}>{counts[status]}</dd>
                    </div>
                  ),
                )}
              </dl>
              <p className={s.muted}>
                Davomat:{" "}
                <strong>
                  {rows.length
                    ? Math.round(
                        ((counts.PRESENT + counts.LATE) / rows.length) * 100,
                      )
                    : 0}
                  %
                </strong>
              </p>
            </section>
            <section className={`${s.card} ${s.attention}`}>
              <div className={s.cardHeading}>
                <h2>Diqqat</h2>
                <Badge tone="red">{skipped.length}</Badge>
              </div>
              {skipped.length ? (
                skipped.map((p) => (
                  <p key={p.studentId}>
                    {name(detail.rows.find((q) => q.id === p.studentId)!)}{" "}
                    oldingi birinchi darsida bor edi, bu darsda yo‘q.{" "}
                    <strong>Dars qoldirish</strong> sifatida ajratiladi.
                  </p>
                ))
              ) : (
                <p className={s.muted}>Dars qoldirish holati aniqlanmadi.</p>
              )}
            </section>
            <section className={s.card}>
              <h2>Xabarlar</h2>
              <p className={s.help}>
                “Yakunlash” bosilgach, kelmagan va dars qoldirgan
                o‘quvchilarning ota-onalariga xabarnoma sozlamalariga ko‘ra
                xabar tayyorlanadi. SMS ulanishi mavjud bo‘lsa yuboriladi.
              </p>
            </section>
          </aside>
        </div>
      )}
      {returning && (
        <Dialog
          title="Yo‘qlik yakunlansinmi?"
          className={s.dialog}
          onClose={() => {
            if (!busy) setReturning(null);
          }}
        >
          <div aria-busy={busy}>
            <p>
              {name(returning)} muddatidan oldin keldi. Bugundan boshlab qolgan
              darslar uchun “Sababli” belgisi yakunlanadi.
            </p>
            <p>Shu darsda “Keldi” belgilanadi; saqlash bilan tasdiqlang.</p>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <div className={s.actions}>
              <button
                disabled={busy}
                className={s.secondary}
                onClick={() => setReturning(null)}
              >
                Orqaga
              </button>
              <button
                disabled={busy}
                className={s.primary}
                onClick={async () => {
                  if (!returning.excuse) return;
                  setBusy(true);
                  try {
                    await api(
                      "/student-excuses/" + returning.excuse.id + "/return",
                      post({
                        sourceId,
                        date,
                        version: returning.excuse.version,
                        reason: "",
                      }),
                    );
                    const d = await api<Detail>(
                      "/attendance/lesson",
                      post({ sourceId, date }),
                    );
                    version.current = d.version;
                    setDetail(d);
                    setRows((v) =>
                      v.map((p) =>
                        p.studentId === returning.id
                          ? {
                              ...p,
                              status: "PRESENT",
                              excuse: undefined,
                              note: "",
                            }
                          : p,
                      ),
                    );
                    setDirty(true);
                    setReturning(null);
                    onSaved();
                  } catch (e) {
                    setError(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Yakunlash va “Keldi” belgilash
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {leave && (
        <Dialog
          title="Davomatni saqlash"
          className={s.dialog}
          onClose={() => {
            if (!busy) setLeave(false);
          }}
        >
          <p>
            Saqlanmagan o‘zgarishlar bor. Avval saqlang yoki tahrirni davom
            ettiring.
          </p>
          <div className={s.actions}>
            <button className={s.secondary} onClick={() => setLeave(false)}>
              Davom ettirish
            </button>
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => {
                setRows(confirmedRows.current);
                setDirty(false);
                setError("");
                setLeave(false);
              }}
            >
              Tahrirni bekor qilish
            </button>
            <button
              className={s.primary}
              disabled={busy || invalid || (past && reason.trim().length < 3)}
              onClick={async () => {
                if (await persist(false)) setLeave(false);
              }}
            >
              Saqlash
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
function PupilRow({
  teacher = false,
  earlyReturn,
  lessonId,
  sourceId,
  date,
  pupil: p,
  row,
  number,
  skip,
  editable,
  expanded,
  expand,
  change,
}: {
  teacher?: boolean;
  earlyReturn: () => void;
  lessonId:string;
  sourceId:string;
  date:string;
  pupil: Detail["rows"][number];
  row: Edit;
  number: number;
  skip: boolean;
  editable: boolean;
  expanded: boolean;
  expand: () => void;
  change: (p: Partial<Edit>) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const inlineNote = (          <div className={s.inlineNote}>
            {row.status === "LATE" && (
              <label className={s.minutes}>
                <input
                  type="number"
                  min={1}
                  max={300}
                  aria-label={name(p) + " kechikish daqiqasi"}
                  placeholder="—"
                  value={row.minutes ?? ""}
                  disabled={!editable}
                  onChange={(e) =>
                    change({
                      minutes:
                        e.target.value === ""
                          ? undefined
                          : Number(e.target.value),
                    })
                  }
                />{" "}
                daqiqa
              </label>
            )}
            {row.status === "EXCUSED" && (
              <button className={s.link} disabled={!editable} onClick={expand}>
                {reasons[row.excuse ?? ""] ?? "Sababni tanlang"}
                {p.excuse?.application ? " · ariza bor" : ""}
              </button>
            )}
            {row.status === "ABSENT" && (
              <span className={s.ABSENT}>
                {skip
                  ? "Dars qoldirdi"
                  : p.firstStatus === "ABSENT"
                    ? "Maktabga kelmagan"
                    : ""}
              </span>
            )}
            <input
              className={s.noteInput}
              hidden={teacher && row.status === "PRESENT" && !row.note}
              aria-label={name(p) + " izohi"}
              placeholder="Izoh"
              maxLength={300}
              value={row.note}
              disabled={!editable}
              onChange={(e) => change({ note: e.target.value })}
            />
          </div>
  );
  return (
    <>
      <tr className={skip ? s.skipRow : ""}>
        <td>{number}</td>
        <td>
          <strong>{name(p)}</strong>{" "}
          <small className={s.code}>{p.studentNo}</small>
          {!teacher && <a className={s.code} href={"/dashboard/messages?"+new URLSearchParams({studentId:p.id,category:"ATTENDANCE"})}>Ota-onaga xabar</a>}
          {!teacher && <DisciplineQuick studentId={p.id} classId={p.classId} lessonId={lessonId} sourceId={sourceId} date={date}/>}
        </td>
        <td>
          <div className={teacher ? s.teacherStatusLine : undefined}><div className={s.statusButtons}>
            {(["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const).map(
              (status) => (
                <button
                  key={status}
                  aria-label={`${name(p)}: ${labels[status]}`}
                  title={status === "EXCUSED" ? p.excuse ? "Shu sana va dars uchun sababli yo‘qlik arizasi tasdiqlangan." : "Sababli belgilash uchun shu sana va darsga tegishli ariza tasdiqlanishi kerak." : labels[status]}
                  aria-pressed={row.status === status}
                  disabled={
                    !editable ||
                    (status === "EXCUSED" && !p.excuse) ||
                    (!!p.excuse && !["EXCUSED", "PRESENT"].includes(status))
                  }
                  className={row.status === status ? s[status] : ""}
                  onClick={() => {
                    if (p.excuse && status === "PRESENT") {
                      earlyReturn();
                      return;
                    }
                    change({ status });
                    if (status === "EXCUSED" && !expanded) expand();
                  }}
                >
                  {teacher ? labels[status] : letters[status]}
                </button>
              ),
            )}
          </div>
          {teacher && <div className={s.teacherExtras}>
            {row.status === "LATE" && <input type="number" min={1} max={300} aria-label={name(p)+" kechikish daqiqasi"} placeholder="daq." value={row.minutes??""} disabled={!editable} onChange={e=>change({minutes:e.target.value?Number(e.target.value):undefined})}/>}
            {row.status === "EXCUSED" && <span title="Tasdiqlangan sababli yo‘qlik">Sababli</span>}
            <button className={s.link} type="button" disabled={!editable} onClick={()=>setNoteOpen(true)} aria-label={name(p)+" izohini yozish"}>Izoh</button>
          </div>}</div>
        </td>
        {!teacher && <td>{inlineNote}</td>}
        <td>
          {teacher && <DisciplineQuick studentId={p.id} classId={p.classId} lessonId={lessonId} sourceId={sourceId} date={date}/>}
          {p.firstStatus && (
            <Badge tone={skip ? "red" : ""}>
              {p.firstOrdinal}-darsda{" "}
              {["PRESENT", "LATE"].includes(p.firstStatus)
                ? "bor edi"
                : p.firstStatus === "UNKNOWN"
                  ? "belgilanmagan"
                  : "ham yo‘q"}
            </Badge>
          )}
        </td>
      </tr>
      {teacher && noteOpen && <tr className={s.dialogRow}><td colSpan={4}><Dialog title={name(p)+" · davomat izohi"} onClose={()=>setNoteOpen(false)}><label>Izoh<input value={row.note} maxLength={300} onChange={e=>change({note:e.target.value})}/></label><button className={s.primary} onClick={()=>setNoteOpen(false)}>Tayyor</button></Dialog></td></tr>}
      {!teacher && row.status === "EXCUSED" && expanded && (
        <tr>
          <td colSpan={teacher ? 4 : 5}>
            <div className={s.excuseReasons}>
              <span>Sabab:</span>
              {Object.entries(reasons).map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={row.excuse === id}
                  disabled={!editable || !!p.excuse}
                  onClick={() => change({ excuse: id })}
                >
                  {label}
                </button>
              ))}
              {p.excuse?.application && (
                <Badge tone="green">Ota-ona arizasi bor</Badge>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
function SchoolBoard({
  date,
  meta,
  revision,
  remind,
  open,
}: {
  date: string;
  meta: AttendanceMeta;
  revision: number;
  remind: (id?: string) => Promise<void>;
  open: (l: Lesson) => void;
}) {
  const [data, setData] = useState<School | null>(null),
    [error, setError] = useState(""),
    [grade, setGrade] = useState(""),
    [missingOnly, setMissing] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<School>("/attendance/school", { ...post({ date }), signal: c.signal })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [date, revision]);
  if (error)
    return (
      <p className={s.error} role="alert">
        {error}
      </p>
    );
  if (!data) return <p role="status">Maktab davomati yuklanmoqda…</p>;
  const stats = data.stats,
    ordinals = Array.from(
      { length: Math.max(6, ...data.lessons.map((l) => l.ordinal)) },
      (_, i) => i + 1,
    ),
    classes = meta.classes.filter(
      (c) =>
        (!grade || c.grade === Number(grade)) &&
        (!missingOnly ||
          data.missing.some((l) => l.classes.some((cl) => cl.id === c.id))),
    ),
    clock =
      Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Tashkent",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(new Date(data.serverNow)),
      ) *
        60 +
      Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Tashkent",
          minute: "2-digit",
        }).format(new Date(data.serverNow)),
      );
  return (
    <>
      <div className={s.stats}>
        <section className={s.card}>
          <p>Maktab davomati (bugun)</p>
          <strong className={s.PRESENT}>
            {stats.rate ?? "—"}
            {stats.rate !== null ? "%" : ""}
          </strong>
          <small>
            {stats.present} / {stats.total} o‘quvchi · {stats.known} belgilangan
          </small>
        </section>
        <section className={`${s.card} ${s.attention}`}>
          <p>Belgilanmagan darslar</p>
          <strong className={s.ABSENT}>{stats.missing}</strong>
          <small>15 daqiqadan kechikkan</small>
        </section>
        <section className={s.card}>
          <p>Kelmaganlar</p>
          <strong>{stats.absent + stats.excused}</strong>
          <small>
            sababli {stats.excused} · sababsiz {stats.absent}
          </small>
        </section>
        <section className={s.card}>
          <p>Dars qoldirganlar</p>
          <strong className={s.LATE}>{stats.skipped}</strong>
          <small>kelib, darsga kirmagan</small>
        </section>
      </div>
      <div className={s.schoolColumns}>
        <section className={s.card}>
          <div className={s.cardHeading}>
            <h2>Sinflar × darslar</h2>
            <div className={s.actions}>
              <select
                aria-label="Sinf bosqichi"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
              >
                <option value="">Bosqich</option>
                {[...new Set(meta.classes.map((c) => c.grade))].map((g) => (
                  <option key={g} value={g}>
                    {g}-sinflar
                  </option>
                ))}
              </select>
              <button
                aria-pressed={missingOnly}
                className={s.secondary}
                onClick={() => setMissing((v) => !v)}
              >
                Faqat belgilanmaganlar
              </button>
            </div>
          </div>
          <div className={s.tableScroll}>
            <table className={s.schoolTable}>
              <thead>
                <tr>
                  <th>Sinf</th>
                  {ordinals.map((o) => (
                    <th key={o}>{o}-dars</th>
                  ))}
                  <th>Kun %</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((c) => {
                  const ls = data.lessons.filter((l) =>
                      l.classes.some((k) => k.id === c.id),
                    ),
                    known = ls
                      .filter((l) => l.finalized)
                      .reduce((n, l) => n + l.count, 0),
                    present = ls
                      .filter((l) => l.finalized)
                      .reduce((n, l) => n + l.present, 0);
                  return (
                    <tr key={c.id}>
                      <th>{c.code}</th>
                      {ordinals.map((o) => {
                        const cell = ls.filter((l) => l.ordinal === o),
                          waiting =
                            date > meta.date ||
                            (date === meta.date &&
                              cell.every((l) => l.startMinute > clock)),
                          done =
                            cell.length > 0 && cell.every((l) => l.finalized),
                          started = cell.some(
                            (l) => l.startMinute + 15 <= clock,
                          ),
                          total = cell.reduce((n, l) => n + l.count, 0),
                          p = cell.reduce((n, l) => n + l.present, 0);
                        return (
                          <td key={o}>
                            <button
                              className={`${s.schoolCell} ${!cell.length || waiting ? s.future : done ? (p === total ? s.allPresent : s.someAbsent) : date < meta.date || started ? s.unmarked : s.progress}`}
                              disabled={!cell.length}
                              onClick={() => open(cell[0])}
                            >
                              {!cell.length || waiting
                                ? "—"
                                : done
                                  ? `${p}/${total}`
                                  : date < meta.date || started
                                    ? "Belgilanmagan"
                                    : "Jarayonda"}
                            </button>
                          </td>
                        );
                      })}
                      <td>
                        <strong>
                          {known
                            ? Math.round((present / known) * 100) + "%"
                            : "—"}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className={s.legend}>
            <span>🟩 Hammasi keldi</span>
            <span>🟨 Kelmaganlar bor</span>
            <span>🟥 Belgilanmagan</span>
            <span>◻ Hali boshlanmagan</span>
          </div>
        </section>
        <aside className={`${s.card} ${s.attention}`}>
          <div className={s.cardHeading}>
            <h2>Belgilanmagan darslar</h2>
            <Badge tone="red">{data.missing.length}</Badge>
          </div>
          {data.missing.map((l) => (
            <div key={l.sourceId} className={s.reminder}>
              <div>
                <strong>
                  {l.ordinal}-dars · {l.classes.map((c) => c.code).join(", ")}
                  {l.group ? " · " + l.group : ""}
                </strong>
                <small>{l.teacher}</small>
              </div>
              <button
                className={s.link}
                onClick={() => void remind(l.sourceId)}
              >
                Eslatma
              </button>
            </div>
          ))}
          {!data.missing.length && (
            <p className={s.muted}>Kechikkan davomat yo‘q.</p>
          )}
          <p className={s.help}>
            Dars boshlanganidan 15 daqiqa o‘tib yakunlanmasa, o‘qituvchiga
            eslatma tayyorlanadi. Kun oxiridagi nazorat shu yozuvlarga tayanadi.
          </p>
        </aside>
      </div>
    </>
  );
}
function MonthlyBoard({
  meta,
  classId,
  setClass,
  month,
  setMonth,
  revision,
}: {
  meta: AttendanceMeta;
  classId: string;
  setClass: (s: string) => void;
  month: string;
  setMonth: (s: string) => void;
  revision: number;
}) {
  const [data, setData] = useState<Monthly | null>(null),
    [error, setError] = useState(""),
    [selected, setSelected] = useState<{ id: string; date: string } | null>(
      null,
    );
  useEffect(() => {
    if (!classId) return;
    const c = new AbortController();
    setData(null);
    api<Monthly>("/attendance/month", {
      ...post({ classId, month }),
      signal: c.signal,
    })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [classId, month, revision]);
  if (!meta.classes.length)
    return (
      <section className={s.card}>
        <p>Sinf rahbarligingizga biriktirilgan sinf yo‘q.</p>
      </section>
    );
  const index = meta.classes.findIndex((c) => c.id === classId),
    days = monthDates(data?.month ?? month),
    plannedDays = new Set(data?.days ?? []),
    pupil = data?.rows.find((p) => p.id === selected?.id),
    day = pupil?.days.find((d) => d.date === selected?.date);
  return (
    <>
      <section className={`${s.card} ${s.monthToolbar}`}>
        <div className={s.actions}>
          <button
            className={s.secondary}
            disabled={index <= 0}
            onClick={() => setClass(meta.classes[index - 1].id)}
          >
            ‹ {meta.classes[index - 1]?.code ?? ""}
          </button>
          <select
            aria-label="Oylik jurnal sinfi"
            value={classId}
            onChange={(e) => setClass(e.target.value)}
          >
            {meta.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </select>
          <button
            className={s.secondary}
            disabled={index < 0 || index >= meta.classes.length - 1}
            onClick={() => setClass(meta.classes[index + 1].id)}
          >
            {meta.classes[index + 1]?.code ?? ""} ›
          </button>
          <div className={s.monthPicker}>
            <span aria-hidden="true">
              {
                [
                  "Yanvar",
                  "Fevral",
                  "Mart",
                  "Aprel",
                  "May",
                  "Iyun",
                  "Iyul",
                  "Avgust",
                  "Sentabr",
                  "Oktabr",
                  "Noyabr",
                  "Dekabr",
                ][Number(month.slice(5, 7)) - 1]
              }{" "}
              {month.slice(0, 4)} ⌄
            </span>
            <input
              type="month"
              aria-label="Jurnal oyi"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
            />
          </div>
          <span className={s.muted}>
            {data?.rows.length ?? 0} o‘quvchi · sinf rahbari{" "}
            {meta.classes[index]?.homeroom || "tanlanmagan"}
          </span>
        </div>
        <span className={s.muted}>
          <b className={s.ABSENT}>A</b> kelmadi · <b className={s.EXCUSED}>S</b>{" "}
          sababli · <b className={s.LATE}>L</b> kechikdi · · keldi · × dars yo‘q · — belgilanmagan
        </span>
      </section>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!data ? (
        <p role="status">Oylik jurnal yuklanmoqda…</p>
      ) : (
        <section className={s.card}>
          <div className={s.cardHeading}>
            <h2>Kunlik davomat jurnali</h2>
            <span className={s.muted}>
              Kun holati birinchi rejalashtirilgan darsdan; kechikish va dars
              qoldirish alohida hisoblanadi
            </span>
          </div>
          <div className={s.tableScroll}>
            <table
              className={s.monthTable}
              style={{
                minWidth: 150 + days.length * 22 + 4 * 28 + (days.length + 6) * 2,
              }}
            >
              <colgroup>
                <col className={s.monthNameColumn} />
                <col span={days.length} />
                <col span={4} className={s.monthTotalColumn} />
              </colgroup>
              <thead>
                <tr>
                  <th>O‘quvchi</th>
                  {days.map((date) => (
                    <th key={date}>
                      {
                        ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"][
                          new Date(date + "T12:00:00Z").getUTCDay()
                        ]
                      }
                      <br />
                      {Number(date.slice(8))}
                    </th>
                  ))}
                  <th>A</th>
                  <th>S</th>
                  <th>L</th>
                  <th>%</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((p) => (
                  <tr key={p.id}>
                    <th>
                      <button
                        className={s.pupilName}
                        onClick={() =>
                          setSelected({
                            id: p.id,
                            date: plannedDays.has(meta.date)
                              ? meta.date
                              : data.days.filter((d) => d <= meta.date).at(-1) ??
                                data.days[0] ??
                                days[0],
                          })
                        }
                      >
                        {name(p)}
                      </button>
                    </th>
                    {days.map((date) => {
                      const planned = plannedDays.has(date),
                        d = p.days.find((d) => d.date === date),
                        future = date > meta.date,
                        status =
                          d?.late && ["PRESENT", "LATE"].includes(d.status)
                            ? "LATE"
                            : (d?.status ?? "UNKNOWN");
                      return (
                        <td key={date}>
                          <button
                            disabled={!planned || future}
                            aria-label={`${name(p)}, ${civil(date)}: ${planned ? labels[status] : "Dars rejalashtirilmagan"}`}
                            className={`${s.dayCell} ${s[status]} ${date === meta.date ? s.today : ""} ${planned && future ? s.future : ""} ${d?.skip ? s.skippedDay : ""}`}
                            title={
                              !planned
                                ? "Dars rejalashtirilmagan"
                                : d?.skip
                                  ? "Dars qoldirish bor"
                                  : labels[status]
                            }
                            onClick={() => setSelected({ id: p.id, date })}
                          >
                            {!planned
                              ? "×"
                              : future
                                ? "·"
                                : status === "PRESENT"
                                  ? "·"
                                  : letters[status]}
                          </button>
                        </td>
                      );
                    })}
                    <td className={s.ABSENT}>{p.absent || "—"}</td>
                    <td className={s.EXCUSED}>{p.excused || "—"}</td>
                    <td className={s.LATE}>{p.late || "—"}</td>
                    <td
                      className={
                        p.rate !== null && p.rate < 85 ? s.ABSENT : s.PRESENT
                      }
                    >
                      <strong>{p.rate === null ? "—" : p.rate + "%"}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.days.length && (
            <p className={s.empty}>Bu oyda rejalashtirilgan dars yo‘q.</p>
          )}
          <div className={s.monthStats}>
            <div>
              <span>Sinf davomati ({month})</span>
              <strong className={s.PRESENT}>
                {data.rate === null ? "—" : data.rate + "%"}
              </strong>
            </div>
            <div>
              <span>Sababsiz kelmagan kun</span>
              <strong className={s.ABSENT}>{data.absent}</strong>
            </div>
            <div>
              <span>Sababli kun</span>
              <strong className={s.EXCUSED}>{data.excused}</strong>
            </div>
            <div className={s.risk}>
              <span>Xavf: ketma-ket 3+ kun</span>
              {data.risks.length ? (
                data.risks.map((p) => (
                  <strong key={p.id}>
                    {p.name} · {p.days} kun
                  </strong>
                ))
              ) : (
                <strong>Aniqlanmadi</strong>
              )}
            </div>
          </div>
        </section>
      )}
      {selected && pupil && (
        <Dialog
          title={name(pupil) + " · " + civil(selected.date)}
          className={s.dialog}
          onClose={() => setSelected(null)}
        >
          <p className={s.muted}>
            {pupil.studentNo} · {data?.classCode}
          </p>
          <div className={s.profileStats}>
            <Badge tone="red">A: {pupil.absent}</Badge>
            <Badge>S: {pupil.excused}</Badge>
            <Badge>L: {pupil.late}</Badge>
            <Badge tone="green">{pupil.rate ?? "—"}%</Badge>
          </div>
          <h3>Darslar bo‘yicha</h3>
          {day?.lessons?.length ? (
            <table className={s.detailTable}>
              <thead>
                <tr>
                  <th>Dars</th>
                  <th>Fan</th>
                  <th>Holat</th>
                </tr>
              </thead>
              <tbody>
                {day.lessons.map((l, i) => (
                  <tr key={i}>
                    <td>{l.ordinal}</td>
                    <td>
                      {l.subject}
                      <small>{l.note}</small>
                    </td>
                    <td>{labels[l.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Bu kun uchun belgilangan dars yo‘q.</p>
          )}
          <button className={s.secondary} onClick={() => setSelected(null)}>
            Yopish
          </button>
        </Dialog>
      )}
    </>
  );
}
function ClosureCalendar({
  date,
  revision,
  notify,
}: {
  date: string;
  revision: number;
  notify: (s: string) => void;
}) {
  type Closure = {
    id: string;
    startDate: string;
    endDate: string;
    reason: string;
    cancelledAt: string | null;
    version: number;
  };
  const [items, setItems] = useState<Closure[]>([]),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false),
    [from, setFrom] = useState(date),
    [to, setTo] = useState(date),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [cancel, setCancel] = useState<Closure | null>(null);
  useEffect(() => {
    const c = new AbortController();
    api<{ items: Closure[] }>("/attendance/calendar", {
      ...post({ date }),
      signal: c.signal,
    })
      .then((r) => setItems(r.items))
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [date, revision]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(
        "/attendance/closure",
        post({ date: from, endDate: to, reason }),
      );
      setOpen(false);
      setReason("");
      notify(
        "Dars bo‘lmagan kunlar saqlandi. Jadval shabloni saqlandi, bu sanalarda dars va davomat ochilmaydi.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function voidRow() {
    if (!cancel) return;
    setBusy(true);
    try {
      await api(
        "/attendance/void-closure",
        post({ id: cancel.id, version: cancel.version, reason }),
      );
      setCancel(null);
      setReason("");
      notify("Taqvim yozuvi bekor qilindi.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.closures}>
      <div className={s.cardHeading}>
        <h2>Dars bo‘lmagan kunlar</h2>
        <button
          className={s.secondary}
          onClick={() => {
            setReason("");
            setError("");
            setOpen(true);
          }}
        >
          + Bayram / ta’til kuni
        </button>
      </div>
      <p className={s.help}>
        Faqat direktor va zavuch sozlaydi. Haftalik shablon o‘zgarmaydi;
        belgilangan sanalarda davomat va eslatma yopiladi.
      </p>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {items
        .filter((r) => !r.cancelledAt)
        .map((r) => (
          <div className={s.reminder} key={r.id}>
            <div>
              <strong>
                {civil(r.startDate.slice(0, 10))} —{" "}
                {civil(r.endDate.slice(0, 10))}
              </strong>
              <small>{r.reason}</small>
            </div>
            <button
              className={s.link}
              onClick={() => {
                setError("");
                setReason("");
                setCancel(r);
              }}
            >
              Bekor qilish
            </button>
          </div>
        ))}
      {!items.some((r) => !r.cancelledAt) && (
        <p className={s.muted}>Alohida belgilangan bayram yoki ta’til yo‘q.</p>
      )}
      {open && (
        <Dialog
          title="Dars bo‘lmagan kunlar"
          className={s.dialog}
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <form onSubmit={save} aria-busy={busy}>
            <fieldset disabled={busy}>
              <div className={s.twoFields}>
                <label>
                  Boshlanish sanasi
                  <input
                    type="date"
                    required
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Tugash sanasi
                  <input
                    type="date"
                    required
                    min={from}
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
              </div>
              <label>
                Sabab
                <input
                  required
                  minLength={3}
                  maxLength={150}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Masalan: bayram kuni"
                />
              </label>
              <p className={s.help}>
                O‘tgan sana, mavjud jurnal yoki tasdiqlangan zamena ustidan
                taqvim o‘zgartirilmaydi.
              </p>
              {error && (
                <p className={s.error} role="alert">
                  {error}
                </p>
              )}
              <div className={s.actions}>
                <button
                  type="button"
                  className={s.secondary}
                  onClick={() => setOpen(false)}
                >
                  Bekor qilish
                </button>
                <button className={s.primary}>Saqlash</button>
              </div>
            </fieldset>
          </form>
        </Dialog>
      )}
      {cancel && (
        <Dialog
          title="Taqvim yozuvini bekor qilish"
          className={s.dialog}
          onClose={() => {
            if (!busy) setCancel(null);
          }}
        >
          <label>
            Bekor qilish sababi
            <input
              maxLength={150}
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
              className={s.secondary}
              disabled={busy}
              onClick={() => setCancel(null)}
            >
              Orqaga
            </button>
            <button
              className={s.primary}
              disabled={busy || reason.trim().length < 3}
              onClick={() => void voidRow()}
            >
              Tasdiqlash
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
