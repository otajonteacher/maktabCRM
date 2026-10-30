"use client";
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
  const active = tabs.find((t) => t[0] === tab)![1];
  return (
    <section className={s.workspace}>
      <p className={s.breadcrumb}>Davomat › {active}</p>
      <div className={s.heading}>
        <h1>Davomat</h1>
        <div className={s.actions}>
          {tab === "school" ? (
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
        </div>
      </div>
      <nav className={s.tabs} aria-label="Davomat ko‘rinishlari">
        {tabs
          .filter(
            ([id]) =>
              id === "mark" ||
              (id === "school" && meta?.access.manage) ||
              (["month", "excuses"].includes(id) &&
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
              {label}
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
      {!meta || !date ? (
        <p role="status">Davomat yuklanmoqda…</p>
      ) : (
        <>
          {tab !== "month" && (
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
              revision={revision}
              notify={notify}
            />
          )}
          {tab === "school" && (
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
            <ExcuseBoard
              date={date}
              meta={meta}
              revision={revision}
              notify={notify}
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
            {meta.access.manage && (
              <select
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
            </button>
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
      </section>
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
    [leave, setLeave] = useState(false);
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
              K keldi · L kechikdi · A kelmadi · S sababli. Tizim hammani
              “Keldi” deb boshlaydi, faqat istisnolarni o‘zgartiring.
            </p>
            {!detail.editable && <p className={s.warning}>{detail.lock}</p>}
            {past && detail.editable && (
              <label className={s.reasonField}>
                Tuzatish sababi
                <input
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
                    <th>Izoh</th>
                    <th>Kun holati</th>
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
                  invalid ||
                  !rows.length ||
                  (past && reason.trim().length < 3)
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
                  {rows.length} / {detail.count} tanlangan
                </Badge>
              </div>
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
  pupil: p,
  row,
  number,
  skip,
  editable,
  expanded,
  expand,
  change,
}: {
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
      <tr className={skip ? s.skipRow : ""}>
        <td>{number}</td>
        <td>
          <strong>{name(p)}</strong>{" "}
          <small className={s.code}>{p.studentNo}</small>
        </td>
        <td>
          <div className={s.statusButtons}>
            {(["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const).map(
              (status) => (
                <button
                  key={status}
                  aria-label={`${name(p)}: ${labels[status]}`}
                  aria-pressed={row.status === status}
                  disabled={!editable || (!!p.excuse && status !== "EXCUSED")}
                  className={row.status === status ? s[status] : ""}
                  onClick={() => {
                    change({ status });
                    if (status === "EXCUSED" && !expanded) expand();
                  }}
                >
                  {letters[status]}
                </button>
              ),
            )}
          </div>
        </td>
        <td>
          <div className={s.inlineNote}>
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
              aria-label={name(p) + " izohi"}
              placeholder="Izoh"
              maxLength={300}
              value={row.note}
              disabled={!editable}
              onChange={(e) => change({ note: e.target.value })}
            />
          </div>
        </td>
        <td>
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
      {row.status === "EXCUSED" && expanded && (
        <tr>
          <td colSpan={5}>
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
      <section className={s.card}>
        <p>Sinf rahbarligingizga biriktirilgan sinf yo‘q.</p>
      </section>
    );
  const index = meta.classes.findIndex((c) => c.id === classId),
    days = data ? (all ? data.days : data.days.slice(-18)) : [],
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
          sababli · <b className={s.LATE}>L</b> kechikdi · · keldi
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
            <table className={s.monthTable}>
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
                          setSelected({ id: p.id, date: meta.date })
                        }
                      >
                        {name(p)}
                      </button>
                    </th>
                    {days.map((date) => {
                      const d = p.days.find((d) => d.date === date),
                        future = date > meta.date,
                        status =
                          d?.late && ["PRESENT", "LATE"].includes(d.status)
                            ? "LATE"
                            : (d?.status ?? "UNKNOWN");
                      return (
                        <td key={date}>
                          <button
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
          {data.days.length > 18 && (
            <button className={s.more} onClick={() => setAll((v) => !v)}>
              {all
                ? "Oxirgi 3 haftani ko‘rsatish"
                : "Barcha oy kunlarini ko‘rsatish"}
            </button>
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
function ExcuseBoard({
  date,
  meta,
  revision,
  notify,
}: {
  date: string;
  meta: AttendanceMeta;
  revision: number;
  notify: (s: string) => void;
}) {
  const [data, setData] = useState<Excuses | null>(null),
    [classId, setClass] = useState(""),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [adding, setAdding] = useState(false),
    [voiding, setVoiding] = useState<Excuses["items"][number] | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<Excuses>("/attendance/excuses", {
      ...post({ date, ...(classId ? { classId } : {}) }),
      signal: c.signal,
    })
      .then(setData)
      .catch((e) => {
        if (!c.signal.aborted) setError(errorText(e));
      });
    return () => c.abort();
  }, [date, classId, revision]);
  async function cancel() {
    if (!voiding) return;
    setBusy(true);
    try {
      await api(
        "/attendance/void-excuse",
        post({ id: voiding.id, version: voiding.version, reason }),
      );
      setVoiding(null);
      setReason("");
      notify(
        "Sababli yo‘qlik bekor qilindi. Oldingi belgilangan darslar tarixda saqlandi; zarur tuzatishni darsda kiriting.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.card}>
      <div className={s.cardHeading}>
        <h2>Sababli yo‘qliklar</h2>
        <button className={s.primary} onClick={() => setAdding(true)}>
          + Sababli yo‘qlik
        </button>
      </div>
      <div className={s.filters}>
        <input
          placeholder="O‘quvchi ismi yoki kodi bo‘yicha qidirish…"
          aria-label="Sababli yo‘qlik qidiruvi"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          aria-label="Sababli yo‘qlik sinfi"
          value={classId}
          onChange={(e) => setClass(e.target.value)}
        >
          <option value="">Barcha sinflar</option>
          {meta.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.tableScroll}>
        <table className={s.detailTable}>
          <thead>
            <tr>
              <th>O‘quvchi</th>
              <th>Sana oralig‘i</th>
              <th>Sabab</th>
              <th>Ariza</th>
              <th>Holat</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items
              .filter((e) => {
                const p = data.students.find((p) => p.id === e.studentId);
                return (
                  p &&
                  (name(p) + " " + p.studentNo)
                    .toLowerCase()
                    .includes(search.toLowerCase())
                );
              })
              .map((e) => {
                const p = data.students.find((p) => p.id === e.studentId)!;
                return (
                  <tr key={e.id} className={e.cancelled ? s.faded : ""}>
                    <td>
                      <strong>{name(p)}</strong>
                      <small>
                        {p.studentNo} · {p.classCode}
                      </small>
                    </td>
                    <td>
                      {civil(e.startDate)} — {civil(e.endDate)}
                    </td>
                    <td>
                      {reasons[e.reason]}
                      <small>{e.note}</small>
                    </td>
                    <td>{e.application ? "Ariza bor" : "—"}</td>
                    <td>
                      <Badge tone={e.cancelled ? "" : "green"}>
                        {e.cancelled
                          ? "Bekor qilingan"
                          : e.endDate < meta.date
                            ? "Tugagan"
                            : "Faol"}
                      </Badge>
                    </td>
                    <td>
                      {!e.cancelled && (
                        <button
                          className={s.link}
                          onClick={() => setVoiding(e)}
                        >
                          Bekor qilish
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>
      {data && !data.items.length && (
        <p className={s.empty}>Tanlangan davrda sababli yo‘qlik yo‘q.</p>
      )}
      <p className={s.help}>
        Sana oralig‘i kiritilganda ochilgan darslar “Sababli”ga o‘tadi. Keyingi
        dars ochilganda ham sabab avtomatik tanlanadi. Ariza belgisi
        foydalanuvchi qaydidir.
      </p>
      {meta.access.manage && (
        <ClosureCalendar date={date} revision={revision} notify={notify} />
      )}
      {adding && data && (
        <ExcuseForm
          data={data}
          date={date}
          close={() => setAdding(false)}
          saved={() => {
            setAdding(false);
            notify("Sababli yo‘qlik saqlandi.");
          }}
        />
      )}
      {voiding && (
        <Dialog
          title="Sababli yo‘qlikni bekor qilish"
          className={s.dialog}
          onClose={() => {
            if (!busy) setVoiding(null);
          }}
        >
          <p>
            Belgilangan darslar tarixda qoladi. Bekor qilishdan keyin ularni
            alohida tuzatish mumkin.
          </p>
          <label>
            Sabab
            <textarea
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className={s.actions}>
            <button className={s.secondary} onClick={() => setVoiding(null)}>
              Orqaga
            </button>
            <button
              className={s.primary}
              disabled={busy || reason.trim().length < 3}
              onClick={() => void cancel()}
            >
              Tasdiqlash
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
function ExcuseForm({
  data,
  date,
  close,
  saved,
}: {
  data: Excuses;
  date: string;
  close: () => void;
  saved: () => void;
}) {
  const [studentId, setStudent] = useState(""),
    [from, setFrom] = useState(date),
    [to, setTo] = useState(date),
    [reason, setReason] = useState("ILLNESS"),
    [application, setApplication] = useState(false),
    [note, setNote] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(
        "/attendance/excuse",
        post({ studentId, date: from, endDate: to, reason, application, note }),
      );
      saved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Sababli yo‘qlik qo‘shish"
      className={s.dialog}
      onClose={close}
    >
      <p className={s.muted}>Sana oralig‘idagi darslar uchun bitta asos</p>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy}>
          <label>
            O‘quvchi qidirish
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ism yoki stud kodi"
            />
          </label>
          <label>
            O‘quvchi
            <select
              aria-label="Sababli yo‘qlik o‘quvchisi"
              required
              value={studentId}
              onChange={(e) => setStudent(e.target.value)}
            >
              <option value="">Tanlang</option>
              {data.students
                .filter((p) =>
                  (name(p) + " " + p.studentNo)
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {name(p)} · {p.studentNo} · {p.classCode}
                  </option>
                ))}
            </select>
          </label>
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
          <label>Sabab</label>
          <div className={s.excuseReasons}>
            {Object.entries(reasons).map(([id, n]) => (
              <button
                type="button"
                key={id}
                aria-pressed={reason === id}
                onClick={() => setReason(id)}
              >
                {n}
              </button>
            ))}
          </div>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={application}
              onChange={(e) => setApplication(e.target.checked)}
            />{" "}
            Ota-ona arizasi bor
          </label>
          <label>
            Izoh
            <textarea
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="O‘tgan sana uchun majburiy"
            />
          </label>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          <div className={s.actions}>
            <button type="button" className={s.secondary} onClick={close}>
              Bekor qilish
            </button>
            <button className={s.primary} disabled={!studentId}>
              Saqlash
            </button>
          </div>
        </fieldset>
      </form>
    </Dialog>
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
