"use client";
import {
  StatCard as UiStatCard,
  Button as UiButton,
  Card as UiCard,
  Input as UiInput,
  PageHeader as UiPageHeader,
  Select as UiSelect,
  Table as UiTable,
  TableCell as UiTableCell,
  TableHeadCell as UiTableHeadCell,
  TableRow as UiTableRow,
  Tabs as UiTabs,
  Tag as UiTag,
} from "./compact-ui";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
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
  post,
  editRow,
} from "@/lib/attendance";
import s from "./attendance.module.css";
import { StudentExcuses } from "./student-excuses";
const tabs = [
  ["mark", "Belgilash"],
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
  return <UiTag className={`${s.badge} ${s[tone] ?? ""}`}>{children}</UiTag>;
}
export function AttendanceWorkspace({ name: displayName }: { name: string }) {
  return (
    <div className={s.personal}>
      <UiPageHeader>
        <Link href="/dashboard">‹ Kabinet</Link>
        <strong>{displayName}</strong>
        <InboxLink />
      </UiPageHeader>
      <main>
        <Attendance />
      </main>
    </div>
  );
}
export function Attendance() {
  const [meta, setMeta] = useState<AttendanceMeta | null>(null),
    [tab, setTab] = useState<Tab>("mark"),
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
        setDate(m.date);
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
  const active = tabs.find((t) => t[0] === tab)![1];
  return (
    <section
      data-ui="workspace"
      data-ui-area="attendance"
      className={s.workspace}
    >
      <UiPageHeader as="div" className={s.heading}>
        <div>
          <p className={s.breadcrumb}>Davomat › {active}</p>
          <h1>Davomat</h1>
        </div>
        <div className={s.actions}>
          {tab === "excuses" ? (
            <>
              <UiButton
                className={s.secondary}
                onClick={() => setExportExcuse((n) => n + 1)}
              >
                Eksport
              </UiButton>
              <UiButton
                className={s.primary}
                onClick={() => setAddExcuse((n) => n + 1)}
              >
                + Yo‘qlik qo‘shish
              </UiButton>
            </>
          ) : tab === "school" ? (
            <>
              <details className={s.exportMenu}>
                <summary className={s.secondary}>Eksport ⌄</summary>
                <div>
                  <UiButton
                    disabled={exporting}
                    onClick={() => void exportSchool()}
                  >
                    Excel yuklab olish
                  </UiButton>
                  <UiButton onClick={() => window.print()}>
                    Chop etish / PDF
                  </UiButton>
                </div>
              </details>
              <UiButton className={s.primary} onClick={() => void remind()}>
                Hammasiga eslatma yuborish
              </UiButton>
            </>
          ) : tab === "month" ? (
            <>
              <UiButton className={s.secondary} onClick={() => window.print()}>
                Chop etish / PDF
              </UiButton>
              <UiButton
                className={s.secondary}
                disabled={!classId || exporting}
                onClick={() => void exportMonth()}
              >
                Eksport (Excel)
              </UiButton>
            </>
          ) : tab === "mark" ? (
            <UiButton className={s.secondary} onClick={() => window.print()}>
              Davomat varag‘ini chop etish
            </UiButton>
          ) : null}
        </div>
      </UiPageHeader>
      <div className="attendance-toolbar">
        <UiTabs className={s.tabs} aria-label="Davomat ko‘rinishlari">
          {tabs
            .filter(
              ([id]) =>
                id === "mark" ||
                (id === "school" && meta?.access.manage) ||
                (["month", "excuses"].includes(id) &&
                  (meta?.access.manage || !!meta?.access.homerooms.length)),
            )
            .map(([id, label]) => (
              <UiButton
                key={id}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => {
                  if (!mayNavigate()) return;
                  setError("");
                  setNotice("");
                  setTab(id);
                }}
              >
                {label}
              </UiButton>
            ))}
        </UiTabs>
        {meta && date && !["month", "excuses"].includes(tab) && (
          <div data-ui="filters" className={s.datebar}>
            <div className={s.actions}>
              <UiButton
                className={s.secondary}
                aria-label="Oldingi kun"
                onClick={() => mayNavigate() && setDate(dateShift(date, -1))}
              >
                ‹
              </UiButton>
              <UiButton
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
              </UiButton>
              <UiButton
                className={s.secondary}
                aria-label="Keyingi kun"
                onClick={() => mayNavigate() && setDate(dateShift(date, 1))}
              >
                ›
              </UiButton>
              <UiInput
                type="date"
                aria-label="Davomat sanasi"
                value={date}
                onChange={(e) => {
                  if (e.target.value && mayNavigate()) setDate(e.target.value);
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
      </div>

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
      {!meta || !date ? (
        <p role="status">Davomat yuklanmoqda…</p>
      ) : (
        <>
          {tab === "mark" && (
            <Marking
              key={date}
              meta={meta}
              date={date}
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
  revision,
  notify,
}: {
  meta: AttendanceMeta;
  date: string;
  revision: number;
  notify: (s: string) => void;
}) {
  const [lessons, setLessons] = useState<Lesson[]>([]),
    [source, setSource] = useState(""),
    [error, setError] = useState(""),
    [classFilter, setFilter] = useState(""),
    [teacher, setTeacher] = useState(""),
    [loading, setLoading] = useState(true),
    [localRev, setLocalRev] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    api<{ lessons: Lesson[] }>("/attendance/day", {
      ...post({ date, ...(classFilter ? { classId: classFilter } : {}) }),
      signal: c.signal,
    })
      .then((b) => {
        setLessons(b.lessons);
        const requested =
            window.sessionStorage.getItem("attendance-source") ||
            new URLSearchParams(window.location.search).get("source"),
          scope = new URLSearchParams(window.location.search).get("scope");
        window.sessionStorage.removeItem("attendance-source");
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
  const teachers = [
      ...new Map(lessons.map((l) => [l.teacherId, l.teacher])).entries(),
    ],
    filtered = lessons.filter((l) => !teacher || l.teacherId === teacher);
  return (
    <>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}

      <UiCard
        as="details"
        data-ui-picker="lessons"
        open={!source}
        className={s.card}
      >
        <summary>
          Bugungi darslarim{" "}
          <span>
            {filtered.find((l) => l.sourceId === source)?.ordinal ?? "—"}-dars ·{" "}
            {filtered
              .find((l) => l.sourceId === source)
              ?.classes.map((c) => c.code)
              .join(", ")}{" "}
            · darsni tanlash
          </span>
        </summary>
        <UiPageHeader level="card" as="div" className={s.cardHeading}>
          <h2>Bugungi darslarim</h2>
          <span className={s.muted}>
            {civil(date)} ·{" "}
            {meta.access.manage
              ? "Barcha o‘qituvchilar"
              : "O‘z darslaringiz va sinf rahbarligi"}
          </span>
          <div data-ui="filters" className={s.filters}>
            {meta.access.manage && (
              <UiSelect
                aria-label="Dars o‘qituvchisi"
                value={teacher}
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
              </UiSelect>
            )}
            {meta.classes.length > 0 && (
              <UiSelect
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
              </UiSelect>
            )}
          </div>
        </UiPageHeader>
        <div className={s.lessonPills}>
          {filtered.map((l) => (
            <UiButton
              key={l.sourceId}
              aria-pressed={l.sourceId === source}
              className={`${s.lessonPill} ${l.finalized ? s.done : ""} ${l.sourceId === source ? s.active : ""}`}
              onClick={() => mayNavigate() && setSource(l.sourceId)}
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
            </UiButton>
          ))}
        </div>
        {loading ? (
          <p role="status">Darslar yuklanmoqda…</p>
        ) : (
          !filtered.length && (
            <p className={s.empty}>
              Bu kunda sizga tegishli nashr etilgan dars yo‘q.
            </p>
          )
        )}
      </UiCard>
      {source && filtered.some((l) => l.sourceId === source) && (
        <LessonEditor
          key={source + date}
          sourceId={source}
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
  date,
  onSaved,
  notify,
}: {
  sourceId: string;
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
    if (
      !detail ||
      saving.current ||
      invalid ||
      (past && reason.trim().length < 3)
    )
      return false;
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
          <UiButton
            className={s.link}
            onClick={() => {
              setError("");
              void persist(false);
            }}
          >
            Qayta saqlash
          </UiButton>
        </p>
      )}
      {!detail ? (
        <p role="status">Dars ro‘yxati yuklanmoqda…</p>
      ) : (
        <div className={s.columns}>
          <UiCard
            as="section"
            className={s.card}
            data-attendance-pending={dirty || busy}
          >
            <UiPageHeader level="card" as="div" className={s.cardHeading}>
              <h2>
                {detail.classes.map((c) => c.code).join(", ")} ·{" "}
                {detail.subject}
                {detail.group ? " · " + detail.group : ""}
              </h2>
              <span className={s.muted}>
                {detail.count} o‘quvchi · {detail.room}
              </span>
              <div className={s.actions}>
                <UiButton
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
                </UiButton>
                <UiButton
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
                </UiButton>
              </div>
            </UiPageHeader>

            {!detail.editable && <p className={s.warning}>{detail.lock}</p>}
            {past && detail.editable && (
              <label className={s.reasonField}>
                Tuzatish sababi
                <UiInput
                  value={reason}
                  maxLength={500}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="O‘tgan kun uchun majburiy"
                />
              </label>
            )}
            <div data-ui="table-scroll" className={s.tableScroll}>
              <UiTable
                kind="default"
                data-ui-grid="attendance-mark"
                scroll={false}
                className={s.markTable}
              >
                <thead>
                  <UiTableRow>
                    <UiTableHeadCell>№</UiTableHeadCell>
                    <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                    <UiTableHeadCell>Holat</UiTableHeadCell>
                    <UiTableHeadCell>Izoh</UiTableHeadCell>
                    <UiTableHeadCell>Kun holati</UiTableHeadCell>
                  </UiTableRow>
                </thead>
                <tbody>
                  {detail.rows.map((p, i) => {
                    const row = rows.find((q) => q.studentId === p.id)!;
                    const skip =
                      row.status === "ABSENT" &&
                      ["PRESENT", "LATE"].includes(p.firstStatus ?? "");
                    return (
                      <PupilRow
                        earlyReturn={() => setReturning(p)}
                        key={p.id}
                        pupil={p}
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
              </UiTable>
            </div>
            <p className={s.help}>
              K keldi · L kechikdi · A kelmadi · S sababli. Tizim hammani
              “Keldi” deb boshlaydi, faqat istisnolarni o‘zgartiring.
            </p>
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
              <UiButton
                className={s.primary}
                disabled={
                  !detail.editable ||
                  busy ||
                  invalid ||
                  !rows.length ||
                  (past && reason.trim().length < 3)
                }
                onClick={() => void persist(true)}
              >
                {busy ? "Saqlanmoqda…" : "Yakunlash"}
              </UiButton>
            </footer>
          </UiCard>
          <aside className={s.aside}>
            <UiCard as="section" className={s.card}>
              <UiPageHeader level="card" as="div" className={s.cardHeading}>
                <h2>Shu dars xulosasi</h2>
                <Badge tone="green">
                  {rows.length} / {detail.count} tanlangan
                </Badge>
              </UiPageHeader>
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
            </UiCard>
            <UiCard as="section" className={`${s.card} ${s.attention}`}>
              <UiPageHeader level="card" as="div" className={s.cardHeading}>
                <h2>Diqqat</h2>
                <Badge tone="red">{skipped.length}</Badge>
              </UiPageHeader>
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
            </UiCard>
            <UiCard as="section" className={s.card}>
              <h2>Xabarlar</h2>
              <p className={s.help}>
                “Yakunlash” bosilgach, kelmagan va dars qoldirgan
                o‘quvchilarning ota-onalariga xabarnoma sozlamalariga ko‘ra
                xabar tayyorlanadi. SMS ulanishi mavjud bo‘lsa yuboriladi.
              </p>
            </UiCard>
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
              <UiButton
                disabled={busy}
                className={s.secondary}
                onClick={() => setReturning(null)}
              >
                Orqaga
              </UiButton>
              <UiButton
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
              </UiButton>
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
            <UiButton className={s.secondary} onClick={() => setLeave(false)}>
              Davom ettirish
            </UiButton>
            <UiButton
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
            </UiButton>
            <UiButton
              className={s.primary}
              disabled={busy || invalid || (past && reason.trim().length < 3)}
              onClick={async () => {
                if (await persist(false)) setLeave(false);
              }}
            >
              Saqlash
            </UiButton>
          </div>
        </Dialog>
      )}
    </>
  );
}
function PupilRow({
  earlyReturn,
  pupil: p,
  row,
  number,
  skip,
  editable,
  expanded,
  expand,
  change,
}: {
  earlyReturn: () => void;
  pupil: Detail["rows"][number];
  row: Edit;
  number: number;
  skip: boolean;
  editable: boolean;
  expanded: boolean;
  expand: () => void;
  change: (p: Partial<Edit>) => void;
}) {
  return (
    <>
      <UiTableRow className={skip ? s.skipRow : ""}>
        <UiTableCell>{number}</UiTableCell>
        <UiTableCell>
          <strong>{name(p)}</strong>{" "}
          <small className={s.code}>{p.studentNo}</small>
        </UiTableCell>
        <UiTableCell>
          <div className={s.statusButtons}>
            {(["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const).map(
              (status) => (
                <UiButton
                  key={status}
                  aria-label={`${name(p)}: ${labels[status]}`}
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
                  {letters[status]}
                </UiButton>
              ),
            )}
          </div>
        </UiTableCell>
        <UiTableCell>
          <div className={s.inlineNote}>
            {row.status === "LATE" && (
              <label className={s.minutes}>
                <UiInput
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
              <UiButton
                className={s.link}
                disabled={!editable}
                onClick={expand}
              >
                {reasons[row.excuse ?? ""] ?? "Sababni tanlang"}
                {p.excuse?.application ? " · ariza bor" : ""}
              </UiButton>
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
            <UiInput
              className={s.noteInput}
              aria-label={name(p) + " izohi"}
              placeholder="Izoh"
              maxLength={300}
              value={row.note}
              disabled={!editable}
              onChange={(e) => change({ note: e.target.value })}
            />
          </div>
        </UiTableCell>
        <UiTableCell>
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
        </UiTableCell>
      </UiTableRow>
      {row.status === "EXCUSED" && expanded && (
        <UiTableRow>
          <UiTableCell colSpan={5}>
            <div className={s.excuseReasons}>
              <span>Sabab:</span>
              {Object.entries(reasons).map(([id, label]) => (
                <UiButton
                  key={id}
                  aria-pressed={row.excuse === id}
                  disabled={!editable || !!p.excuse}
                  onClick={() => change({ excuse: id })}
                >
                  {label}
                </UiButton>
              ))}
              {p.excuse?.application && (
                <Badge tone="green">Ota-ona arizasi bor</Badge>
              )}
            </div>
          </UiTableCell>
        </UiTableRow>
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
        <UiStatCard as="section" className={s.card}>
          <p>Maktab davomati (bugun)</p>
          <strong className={s.PRESENT}>
            {stats.rate ?? "—"}
            {stats.rate !== null ? "%" : ""}
          </strong>
          <small>
            {stats.present} / {stats.total} o‘quvchi · {stats.known} belgilangan
          </small>
        </UiStatCard>
        <UiStatCard as="section" className={`${s.card} ${s.attention}`}>
          <p>Belgilanmagan darslar</p>
          <strong className={s.ABSENT}>{stats.missing}</strong>
          <small>15 daqiqadan kechikkan</small>
        </UiStatCard>
        <UiStatCard as="section" className={s.card}>
          <p>Kelmaganlar</p>
          <strong>{stats.absent + stats.excused}</strong>
          <small>
            sababli {stats.excused} · sababsiz {stats.absent}
          </small>
        </UiStatCard>
        <UiStatCard as="section" className={s.card}>
          <p>Dars qoldirganlar</p>
          <strong className={s.LATE}>{stats.skipped}</strong>
          <small>kelib, darsga kirmagan</small>
        </UiStatCard>
      </div>
      <div className={s.schoolColumns}>
        <UiCard as="section" className={s.card}>
          <UiPageHeader level="card" as="div" className={s.cardHeading}>
            <h2>Sinflar × darslar</h2>
            <div className={s.actions}>
              <UiSelect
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
              </UiSelect>
              <UiButton
                aria-pressed={missingOnly}
                className={s.secondary}
                onClick={() => setMissing((v) => !v)}
              >
                Faqat belgilanmaganlar
              </UiButton>
            </div>
          </UiPageHeader>
          <div data-ui="table-scroll" className={s.tableScroll}>
            <UiTable
              kind="attendance"
              data-ui-grid="school"
              scroll={false}
              className={s.schoolTable}
            >
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>Sinf</UiTableHeadCell>
                  {ordinals.map((o) => (
                    <UiTableHeadCell key={o}>{o}-dars</UiTableHeadCell>
                  ))}
                  <UiTableHeadCell>Kun %</UiTableHeadCell>
                </UiTableRow>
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
                    <UiTableRow key={c.id}>
                      <UiTableHeadCell>{c.code}</UiTableHeadCell>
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
                          <UiTableCell key={o}>
                            <UiButton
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
                            </UiButton>
                          </UiTableCell>
                        );
                      })}
                      <UiTableCell>
                        <strong>
                          {known
                            ? Math.round((present / known) * 100) + "%"
                            : "—"}
                        </strong>
                      </UiTableCell>
                    </UiTableRow>
                  );
                })}
              </tbody>
            </UiTable>
          </div>
          <div className={s.legend}>
            <span>🟩 Hammasi keldi</span>
            <span>🟨 Kelmaganlar bor</span>
            <span>🟥 Belgilanmagan</span>
            <span>◻ Hali boshlanmagan</span>
          </div>
        </UiCard>
        <aside className={`${s.card} ${s.attention}`}>
          <UiPageHeader level="card" as="div" className={s.cardHeading}>
            <h2>Belgilanmagan darslar</h2>
            <Badge tone="red">{data.missing.length}</Badge>
          </UiPageHeader>
          {data.missing.map((l) => (
            <div key={l.sourceId} className={s.reminder}>
              <div>
                <strong>
                  {l.ordinal}-dars · {l.classes.map((c) => c.code).join(", ")}
                  {l.group ? " · " + l.group : ""}
                </strong>
                <small>{l.teacher}</small>
              </div>
              <UiButton
                className={s.link}
                onClick={() => void remind(l.sourceId)}
              >
                Eslatma
              </UiButton>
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
    [all, setAll] = useState(false),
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
      <UiCard as="section" className={s.card}>
        <p>Sinf rahbarligingizga biriktirilgan sinf yo‘q.</p>
      </UiCard>
    );
  const index = meta.classes.findIndex((c) => c.id === classId),
    days = data ? (all ? data.days : data.days.slice(-18)) : [],
    pupil = data?.rows.find((p) => p.id === selected?.id),
    day = pupil?.days.find((d) => d.date === selected?.date);
  return (
    <>
      <UiCard
        as="section"
        data-ui="filters"
        className={`${s.card} ${s.monthToolbar}`}
      >
        <div className={s.actions}>
          <UiButton
            className={s.secondary}
            disabled={index <= 0}
            onClick={() => setClass(meta.classes[index - 1].id)}
          >
            ‹ {meta.classes[index - 1]?.code ?? ""}
          </UiButton>
          <UiSelect
            aria-label="Oylik jurnal sinfi"
            value={classId}
            onChange={(e) => setClass(e.target.value)}
          >
            {meta.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
          </UiSelect>
          <UiButton
            className={s.secondary}
            disabled={index < 0 || index >= meta.classes.length - 1}
            onClick={() => setClass(meta.classes[index + 1].id)}
          >
            {meta.classes[index + 1]?.code ?? ""} ›
          </UiButton>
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
            <UiInput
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
          sababli · <b className={s.LATE}>L</b> kechikdi · · keldi
        </span>
      </UiCard>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {!data ? (
        <p role="status">Oylik jurnal yuklanmoqda…</p>
      ) : (
        <UiCard as="section" className={s.card}>
          <UiPageHeader level="card" as="div" className={s.cardHeading}>
            <h2>Kunlik davomat jurnali</h2>
            <span className={s.muted}>
              Kun holati birinchi rejalashtirilgan darsdan; kechikish va dars
              qoldirish alohida hisoblanadi
            </span>
          </UiPageHeader>
          <div data-ui="table-scroll" className={s.tableScroll}>
            <UiTable kind="attendance" scroll={false} className={s.monthTable}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>O‘quvchi</UiTableHeadCell>
                  {days.map((date) => (
                    <UiTableHeadCell key={date}>
                      {
                        ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"][
                          new Date(date + "T12:00:00Z").getUTCDay()
                        ]
                      }
                      <br />
                      {Number(date.slice(8))}
                    </UiTableHeadCell>
                  ))}
                  <UiTableHeadCell>A</UiTableHeadCell>
                  <UiTableHeadCell>S</UiTableHeadCell>
                  <UiTableHeadCell>L</UiTableHeadCell>
                  <UiTableHeadCell>%</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {data.rows.map((p) => (
                  <UiTableRow key={p.id}>
                    <UiTableHeadCell>
                      <UiButton
                        className={s.pupilName}
                        onClick={() =>
                          setSelected({ id: p.id, date: meta.date })
                        }
                      >
                        {name(p)}
                      </UiButton>
                    </UiTableHeadCell>
                    {days.map((date) => {
                      const d = p.days.find((d) => d.date === date),
                        future = date > meta.date,
                        status =
                          d?.late && ["PRESENT", "LATE"].includes(d.status)
                            ? "LATE"
                            : (d?.status ?? "UNKNOWN");
                      return (
                        <UiTableCell key={date}>
                          <UiButton
                            disabled={future}
                            aria-label={`${name(p)}, ${civil(date)}: ${labels[status]}`}
                            className={`${s.dayCell} ${s[status]} ${date === meta.date ? s.today : ""} ${future ? s.future : ""} ${d?.skip ? s.skippedDay : ""}`}
                            title={
                              d?.skip ? "Dars qoldirish bor" : labels[status]
                            }
                            onClick={() => setSelected({ id: p.id, date })}
                          >
                            {future
                              ? "·"
                              : status === "PRESENT"
                                ? "·"
                                : letters[status]}
                          </UiButton>
                        </UiTableCell>
                      );
                    })}
                    <UiTableCell className={s.ABSENT}>
                      {p.absent || "—"}
                    </UiTableCell>
                    <UiTableCell className={s.EXCUSED}>
                      {p.excused || "—"}
                    </UiTableCell>
                    <UiTableCell className={s.LATE}>
                      {p.late || "—"}
                    </UiTableCell>
                    <UiTableCell
                      className={
                        p.rate !== null && p.rate < 85 ? s.ABSENT : s.PRESENT
                      }
                    >
                      <strong>{p.rate === null ? "—" : p.rate + "%"}</strong>
                    </UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
          </div>
          {!data.days.length && (
            <p className={s.empty}>Bu oyda rejalashtirilgan dars yo‘q.</p>
          )}
          {data.days.length > 18 && (
            <UiButton className={s.more} onClick={() => setAll((v) => !v)}>
              {all
                ? "Oxirgi 3 haftani ko‘rsatish"
                : "Barcha oy kunlarini ko‘rsatish"}
            </UiButton>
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
        </UiCard>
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
            <UiTable kind="default" className={s.detailTable}>
              <thead>
                <UiTableRow>
                  <UiTableHeadCell>Dars</UiTableHeadCell>
                  <UiTableHeadCell>Fan</UiTableHeadCell>
                  <UiTableHeadCell>Holat</UiTableHeadCell>
                </UiTableRow>
              </thead>
              <tbody>
                {day.lessons.map((l, i) => (
                  <UiTableRow key={i}>
                    <UiTableCell>{l.ordinal}</UiTableCell>
                    <UiTableCell>
                      {l.subject}
                      <small>{l.note}</small>
                    </UiTableCell>
                    <UiTableCell>{labels[l.status]}</UiTableCell>
                  </UiTableRow>
                ))}
              </tbody>
            </UiTable>
          ) : (
            <p>Bu kun uchun belgilangan dars yo‘q.</p>
          )}
          <UiButton className={s.secondary} onClick={() => setSelected(null)}>
            Yopish
          </UiButton>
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
      <UiPageHeader level="card" as="div" className={s.cardHeading}>
        <h2>Dars bo‘lmagan kunlar</h2>
        <UiButton
          className={s.secondary}
          onClick={() => {
            setReason("");
            setError("");
            setOpen(true);
          }}
        >
          + Bayram / ta’til kuni
        </UiButton>
      </UiPageHeader>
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
            <UiButton
              className={s.link}
              onClick={() => {
                setError("");
                setReason("");
                setCancel(r);
              }}
            >
              Bekor qilish
            </UiButton>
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
                  <UiInput
                    type="date"
                    required
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Tugash sanasi
                  <UiInput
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
                <UiInput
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
                <UiButton
                  type="button"
                  className={s.secondary}
                  onClick={() => setOpen(false)}
                >
                  Bekor qilish
                </UiButton>
                <UiButton className={s.primary}>Saqlash</UiButton>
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
            <UiInput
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
            <UiButton
              className={s.secondary}
              disabled={busy}
              onClick={() => setCancel(null)}
            >
              Orqaga
            </UiButton>
            <UiButton
              className={s.primary}
              disabled={busy || reason.trim().length < 3}
              onClick={() => void voidRow()}
            >
              Tasdiqlash
            </UiButton>
          </div>
        </Dialog>
      )}
    </section>
  );
}
