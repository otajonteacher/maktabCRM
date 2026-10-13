"use client";
import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  DoorOpen,
  GraduationCap,
  History,
  Plus,
  RefreshCw,
  Settings2,
  Users,
  UserRound,
  BookOpen,
  Pencil,
  CalendarX2,
} from "lucide-react";
import { api } from "@/lib/api";
import { AcademicRecord, civilDate, shiftNames } from "@/lib/academic";
import {
  Bell,
  Lesson,
  Week,
  Name,
  dayNames,
  shortDays,
  nameText,
  minuteText,
  lastDate,
  addDays,
  modes,
} from "@/lib/schedule";
import { today } from "@/lib/students";
import { Button } from "./button";
import { catalog, Dialog } from "./student-controls";
import { BellForm, LessonForm, EndLessonForm } from "./schedule-forms";
function LessonCard({
  lesson,
  onClick,
}: {
  lesson: Lesson;
  onClick: () => void;
}) {
  return (
    <button
      className={"schedule-lesson " + lesson.mode.toLowerCase()}
      onClick={onClick}
    >
      <div className="schedule-lesson-top">
        <strong>{lesson.subject.name}</strong>
        <span>
          {minuteText(lesson.slot.startMinute)}–
          {minuteText(lesson.slot.endMinute)}
        </span>
      </div>
      <span className="schedule-lesson-person">
        <UserRound size={13} />
        {nameText(lesson.teacher)}
      </span>
      <div className="schedule-lesson-bottom">
        <span>
          <DoorOpen size={13} />
          {lesson.room.code}
        </span>
        <span className="schedule-mode">{modes[lesson.mode]}</span>
      </div>
      {lesson.group ? (
        <small>
          {lesson.group.name} · {lesson.classes.map((c) => c.code).join(", ")}
        </small>
      ) : (
        <small>{lesson.classes.map((c) => c.code).join(", ")}</small>
      )}
    </button>
  );
}
export function ScheduleManager() {
  const [years, setYears] = useState<AcademicRecord[]>([]),
    [yearId, setYearId] = useState(""),
    [classes, setClasses] = useState<AcademicRecord[]>([]),
    [teachers, setTeachers] = useState<Name[]>([]),
    [rooms, setRooms] = useState<AcademicRecord[]>([]),
    [view, setView] = useState<"CLASS" | "TEACHER" | "ROOM">("CLASS"),
    [target, setTarget] = useState(""),
    [shift, setShift] = useState("MORNING"),
    [date, setDate] = useState(today()),
    [week, setWeek] = useState<Week | null>(null),
    [times, setTimes] = useState<Bell[]>([]),
    [day, setDay] = useState(
      Math.min(new Date(today() + "T00:00:00Z").getUTCDay() || 1, 5),
    ),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [reload, setReload] = useState(0),
    [showTimes, setShowTimes] = useState(false);
  const [form, setForm] = useState<{
      kind: "bell" | "bell-edit" | "lesson" | "edit" | "end";
      bell?: Bell;
      slotId?: string;
      initialDate?: string;
      row?: Lesson;
    } | null>(null),
    [detail, setDetail] = useState<Lesson | null>(null),
    [history, setHistory] = useState<{
      page: number;
      items: HistoryRow[];
      hasNext: boolean;
    } | null>(null),
    [historyBusy, setHistoryBusy] = useState(false);
  const year = years.find((y) => y.id === yearId),
    editable = !!year && !["CLOSED", "ARCHIVED"].includes(year.status || "");
  useEffect(() => {
    const c = new AbortController();
    catalog<AcademicRecord>("/academic/years", c.signal)
      .then((x) => {
        if (c.signal.aborted) return;
        setYears(x);
        setYearId(x.find((y) => y.status === "ACTIVE")?.id || x[0]?.id || "");
        if (!x.length) setLoading(false);
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!yearId) return;
    const c = new AbortController();
    setClasses([]);
    setTeachers([]);
    setRooms([]);
    setTarget("");
    setView("CLASS");
    Promise.all([
      catalog<AcademicRecord>("/academic/classes?yearId=" + yearId, c.signal),
      catalog<Name>("/staff?kind=TEACHER", c.signal),
      catalog<AcademicRecord>("/academic/rooms", c.signal),
    ])
      .then(([cs, ts, rs]) => {
        if (c.signal.aborted) return;
        setClasses(
          cs.sort(
            (a, b) =>
              (a.grade || 0) - (b.grade || 0) ||
              (a.label || "").localeCompare(b.label || ""),
          ),
        );
        setTeachers(ts);
        setRooms(rs);
        setTarget(cs[0]?.id || "");
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [yearId]);
  useEffect(() => {
    if (!yearId) return;
    const c = new AbortController();
    setLoading(true);
    setError("");
    setWeek(null);
    const query = new URLSearchParams({
      academicYearId: yearId,
      date,
      view,
      ...(target ? { targetId: target } : {}),
      ...(shift ? { shift } : {}),
    });
    Promise.all([
      api<Week>("/schedule/week?" + query, { signal: c.signal }),
      api<{ items: Bell[] }>(
        "/schedule/times?" +
          new URLSearchParams({
            academicYearId: yearId,
            ...(shift ? { shift } : {}),
          }),
        { signal: c.signal },
      ),
    ])
      .then(([w, t]) => {
        if (c.signal.aborted) return;
        setWeek(w);
        setTimes(t.items);
        setDay((d) =>
          Math.min(d, Math.max(5, ...w.schedules.map((s) => s.weekDays))),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [yearId, date, view, target, shift, reload]);
  function saved(bell?: Bell) {
    setForm(null);
    setDetail(null);
    setNotice("Jadval o‘zgarishi saqlandi va jurnalga yozildi.");
    if (bell) {
      setDate(bell.startDate.slice(0, 10));
      setShift(bell.shift);
    }
    setReload((x) => x + 1);
  }
  function sourceBell(l: Lesson) {
    return (
      times.find((t) => t.id === l.slot.scheduleId) ||
      week?.schedules.find((t) => t.id === l.slot.scheduleId)
    );
  }
  function add(bell: Bell, slotId?: string, initialDate = date) {
    setForm({ kind: "lesson", bell, slotId, initialDate });
  }
  async function loadHistory(l: Lesson, page: number) {
    setHistoryBusy(true);
    setError("");
    try {
      const h = await api<{ items: HistoryRow[]; hasNext: boolean }>(
        "/schedule/lessons/" + l.id + "/history?page=" + page,
      );
      setHistory({ ...h, page });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tarix yuklanmadi.");
    } finally {
      setHistoryBusy(false);
    }
  }
  const days = Math.max(5, ...(week?.schedules.map((s) => s.weekDays) || [])),
    ordinals = Array.from(
      {
        length: Math.max(
          0,
          ...(week?.schedules.flatMap((s) => s.slots.map((t) => t.ordinal)) ||
            []),
        ),
      },
      (_, i) => i + 1,
    );
  const future = times.filter(
      (t) => t.endDate.slice(0, 10) > today() && t.startDate < t.endDate,
    ),
    applicable = future.filter(
      (t) =>
        view !== "CLASS" ||
        !target ||
        t.allClasses ||
        t.classes.some((c) => c.classId === target),
    ),
    active =
      applicable.find(
        (t) =>
          !t.allClasses &&
          t.startDate.slice(0, 10) <= date &&
          date < t.endDate.slice(0, 10),
      ) ||
      applicable.find(
        (t) =>
          t.startDate.slice(0, 10) <= date && date < t.endDate.slice(0, 10),
      ) ||
      applicable[0];
  function daySlots(d: number, o: number) {
    if (!week) return [];
    const at = addDays(week.startDate, d - 1);
    return week.schedules
      .filter(
        (b) =>
          b.startDate.slice(0, 10) <= at &&
          b.endDate.slice(0, 10) > at &&
          (!b.visibleDates || b.visibleDates.includes(at)),
      )
      .flatMap((b) =>
        b.slots
          .filter((s) => s.weekday === d && s.ordinal === o)
          .map((slot) => ({ bell: b, slot })),
      );
  }
  function cell(d: number, o: number) {
    const at = week ? addDays(week.startDate, d - 1) : "",
      lessons =
        week?.lessons
          .filter((l) => l.date === at && l.slot.ordinal === o)
          .sort((a, b) => a.slot.startMinute - b.slot.startMinute) || [],
      available = daySlots(d, o);
    return (
      <div className="schedule-cell">
        <div className="schedule-cell-lessons">
          {lessons.map((l) => (
            <LessonCard
              key={l.id}
              lesson={l}
              onClick={() => {
                setDetail(l);
                setHistory(null);
              }}
            />
          ))}
        </div>
        {available.map(
          ({ bell, slot }) =>
            editable &&
            bell.endDate.slice(0, 10) > today() && (
              <button
                className={
                  "schedule-add " + (lessons.length ? "has-lessons" : "")
                }
                key={slot.id}
                aria-label={`${dayNames[d - 1]} ${o}-dars qo‘shish ${shiftNames[bell.shift]}`}
                title="Dars qo‘shish"
                onClick={() => add(bell, slot.id, at)}
              >
                <Plus size={16} />
                {!lessons.length && (
                  <span>
                    {minuteText(slot.startMinute)}–{minuteText(slot.endMinute)}
                  </span>
                )}
              </button>
            ),
        )}
        {!available.length && !lessons.length && (
          <span className="schedule-no-slot">—</span>
        )}
      </div>
    );
  }
  return (
    <>
      <section className="card schedule-toolbar">
        <div className="card-heading">
          <div>
            <h2>
              <CalendarDays size={21} />
              Haftalik dars jadvali
            </h2>
            <p className="muted">
              Sinf, o‘qituvchi va xona bo‘yicha. Vaqtlar maktab tartibiga
              moslanadi.
            </p>
          </div>
          <div className="schedule-actions">
            <Button
              secondary
              aria-label="Jadvalni yangilash"
              disabled={loading}
              onClick={() => setReload((x) => x + 1)}
            >
              <RefreshCw size={17} />
            </Button>
            <Button
              secondary
              onClick={() => setShowTimes((s) => !s)}
              aria-expanded={showTimes}
            >
              <Settings2 size={17} />
              Vaqt tartibi
            </Button>
            <Button
              disabled={!editable || !active || loading}
              onClick={() => active && add(active)}
            >
              <Plus size={17} />
              Dars qo‘shish
            </Button>
          </div>
        </div>
        <div className="schedule-filters">
          <label>
            O‘quv yili
            <select
              aria-label="O‘quv yili"
              value={yearId}
              onChange={(e) => setYearId(e.target.value)}
            >
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                  {y.status === "ACTIVE" ? " · Faol" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Smena
            <select
              aria-label="Smena"
              value={shift}
              onChange={(e) => setShift(e.target.value)}
            >
              <option value="">Barcha smenalar</option>
              {Object.entries(shiftNames).map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hafta sanasi
            <input
              type="date"
              required
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
          </label>
        </div>
        <div className="schedule-view-row">
          <div className="schedule-view-tabs">
            {(
              [
                ["CLASS", "Sinf bo‘yicha", GraduationCap],
                ["TEACHER", "O‘qituvchi bo‘yicha", Users],
                ["ROOM", "Xona bo‘yicha", DoorOpen],
              ] as const
            ).map(([v, t, Icon]) => (
              <button
                key={v}
                className={view === v ? "active" : ""}
                aria-pressed={view === v}
                onClick={() => {
                  setView(v);
                  setTarget(
                    v === "CLASS"
                      ? classes[0]?.id || ""
                      : v === "TEACHER"
                        ? teachers[0]?.id || ""
                        : rooms[0]?.id || "",
                  );
                }}
              >
                <Icon size={16} />
                {t}
              </button>
            ))}
          </div>
          <label>
            <span className="sr-only">Jadval uchun tanlov</span>
            <select
              aria-label="Jadval uchun tanlov"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">
                {view === "CLASS"
                  ? "Barcha sinflar"
                  : view === "TEACHER"
                    ? "Barcha o‘qituvchilar"
                    : "Barcha xonalar"}
              </option>
              {view === "CLASS"
                ? classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))
                : view === "TEACHER"
                  ? teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {nameText(t)}
                      </option>
                    ))
                  : rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} · {r.name}
                      </option>
                    ))}
            </select>
          </label>
        </div>
      </section>
      {notice && (
        <p role="status" className="alert success">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {showTimes && (
        <section className="card schedule-times">
          <div className="card-heading">
            <div>
              <h2>Dars vaqtlari va davrlar</h2>
              <p className="muted">
                Har smenaga alohida tartib. O‘zgartirishda avvalgi tarix
                saqlanadi.
              </p>
            </div>
            <Button
              disabled={!editable}
              onClick={() => setForm({ kind: "bell" })}
            >
              <Plus size={16} />
              Yangi vaqt tartibi
            </Button>
          </div>
          {!times.length ? (
            <p className="empty">
              Hali vaqt tartibi yo‘q. 5/6 kunlik hafta va dars vaqtlarini
              sozlang.
            </p>
          ) : (
            <div className="schedule-time-cards">
              {times.map((b) => (
                <article key={b.id}>
                  <div>
                    <Clock3 size={19} />
                    <strong>{b.name}</strong>
                  </div>
                  <p>
                    {shiftNames[b.shift]} · {b.weekDays} kunlik
                  </p>
                  <p className="muted">
                    {b.allClasses
                      ? "Umumiy smena tartibi"
                      : b.classes.map((c) => c.schoolClass.code).join(", ") +
                        " · alohida tartib"}
                  </p>
                  <small>
                    {b.startDate === b.endDate
                      ? "Bekor qilingan"
                      : `${civilDate(b.startDate)} — ${civilDate(lastDate(b.endDate))}`}
                  </small>
                  <p className="muted">
                    {dayNames
                      .slice(0, b.weekDays)
                      .map(
                        (d, i) =>
                          `${shortDays[i]}: ${b.slots.filter((s) => s.weekday === i + 1).length}`,
                      )
                      .join(" · ")}
                  </p>
                  <div className="schedule-time-actions">
                    <Button
                      secondary
                      disabled={
                        !editable ||
                        b.endDate.slice(0, 10) <= today() ||
                        b.startDate >= b.endDate
                      }
                      onClick={() => setForm({ kind: "bell-edit", bell: b })}
                    >
                      <Pencil size={14} />
                      Yangi davrdan tahrirlash
                    </Button>
                    <Button
                      secondary
                      disabled={
                        !editable ||
                        b.endDate.slice(0, 10) <= today() ||
                        b.startDate >= b.endDate
                      }
                      onClick={() => add(b)}
                    >
                      <Plus size={14} />
                      Dars
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
      <section className="card schedule-board">
        <div className="schedule-week-heading">
          <div>
            <span className="eyebrow">{days} KUNLIK HAFTA</span>
            <h2>
              {week
                ? `${civilDate(week.startDate)} — ${civilDate(week.endDate)}`
                : "Darslar"}
            </h2>
            <span className="muted">
              {week?.lessons.length || 0} ta dars ·{" "}
              {target
                ? view === "CLASS"
                  ? classes.find((c) => c.id === target)?.code
                  : view === "TEACHER"
                    ? teachers.find((t) => t.id === target) &&
                      nameText(teachers.find((t) => t.id === target)!)
                    : rooms.find((r) => r.id === target)?.name
                : "Barcha yozuvlar"}
            </span>
          </div>
          <div className="schedule-week-controls">
            <Button
              secondary
              aria-label="Oldingi hafta"
              disabled={loading}
              onClick={() => setDate(addDays(date, -7))}
            >
              <ChevronLeft size={17} />
            </Button>
            <Button secondary onClick={() => setDate(today())}>
              Bugun
            </Button>
            <Button
              secondary
              aria-label="Keyingi hafta"
              disabled={loading}
              onClick={() => setDate(addDays(date, 7))}
            >
              <ChevronRight size={17} />
            </Button>
          </div>
        </div>
        {loading ? (
          <p className="empty" role="status">
            Jadval yuklanmoqda…
          </p>
        ) : !ordinals.length ? (
          <div className="schedule-empty">
            <CalendarDays size={42} />
            <h3>Bu hafta uchun vaqt tartibi yo‘q</h3>
            <p className="muted">
              O‘quv yili va hafta sanasini tekshiring yoki dars vaqtlarini
              belgilang.
            </p>
            <Button
              disabled={!editable}
              onClick={() => setForm({ kind: "bell" })}
            >
              <Clock3 size={16} />
              Vaqtlarni sozlash
            </Button>
          </div>
        ) : (
          <>
            <div className="schedule-desktop">
              <div className="schedule-grid-scroll">
                <table className="schedule-grid">
                  <thead>
                    <tr>
                      <th>Dars / vaqt</th>
                      {dayNames.slice(0, days).map((d, i) => (
                        <th
                          key={d}
                          className={
                            week && addDays(week.startDate, i) === today()
                              ? "is-today"
                              : ""
                          }
                        >
                          {d}
                          <small>
                            {week && civilDate(addDays(week.startDate, i))}
                          </small>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ordinals.map((o) => (
                      <tr key={o}>
                        <th>
                          {o}-dars
                          <small>
                            {(() => {
                              const ts =
                                week?.schedules.flatMap((b) =>
                                  b.slots.filter((s) => s.ordinal === o),
                                ) || [];
                              return ts.length &&
                                ts.every(
                                  (s) =>
                                    s.startMinute === ts[0].startMinute &&
                                    s.endMinute === ts[0].endMinute,
                                )
                                ? minuteText(ts[0].startMinute) +
                                    "–" +
                                    minuteText(ts[0].endMinute)
                                : "Vaqt kartalarda";
                            })()}
                          </small>
                        </th>
                        {dayNames.slice(0, days).map((d, i) => (
                          <td key={d}>{cell(i + 1, o)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="schedule-mobile">
              <div className="schedule-day-tabs">
                {shortDays.slice(0, days).map((d, i) => (
                  <button
                    key={d}
                    className={day === i + 1 ? "active" : ""}
                    aria-pressed={day === i + 1}
                    onClick={() => setDay(i + 1)}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <h3>
                {dayNames[day - 1]} ·{" "}
                {week && civilDate(addDays(week.startDate, day - 1))}
              </h3>
              {ordinals
                .filter(
                  (o) =>
                    daySlots(day, o).length ||
                    week?.lessons.some(
                      (l) => l.slot.weekday === day && l.slot.ordinal === o,
                    ),
                )
                .map((o) => (
                  <section className="schedule-mobile-period" key={o}>
                    <strong>{o}-dars</strong>
                    {cell(day, o)}
                  </section>
                ))}
            </div>
            <p className="schedule-board-foot">
              <BookOpen size={15} />
              Darsni bosib tafsilotlarini oching. Bo‘sh vaqtlarga dars qo‘yish
              ixtiyoriy.
            </p>
          </>
        )}
      </section>
      {form?.kind === "bell" && year && (
        <BellForm
          year={year}
          classes={classes}
          onClose={() => setForm(null)}
          onSaved={saved}
        />
      )}{" "}
      {form?.kind === "bell-edit" && year && (
        <BellForm
          year={year}
          classes={classes}
          row={form.bell}
          onClose={() => setForm(null)}
          onSaved={saved}
        />
      )}
      {(form?.kind === "lesson" || form?.kind === "edit") && form.bell && (
        <LessonForm
          bell={form.bell}
          slotId={form.slotId}
          initialDate={form.initialDate}
          row={form.row}
          onClose={() => setForm(null)}
          onSaved={() => saved()}
        />
      )}
      {form?.kind === "end" && form.row && (
        <EndLessonForm
          row={form.row}
          onClose={() => setForm(null)}
          onSaved={() => saved()}
        />
      )}
      {detail && !form && (
        <Dialog
          title="Dars tafsilotlari"
          onClose={() => {
            setDetail(null);
            setHistory(null);
          }}
        >
          <div className="schedule-detail">
            <div className="schedule-detail-title">
              <BookOpen size={25} />
              <div>
                <h3>{detail.subject.name}</h3>
                <span className="schedule-mode">{modes[detail.mode]}</span>
              </div>
            </div>
            <dl>
              <dt>Sinf / guruh</dt>
              <dd>
                {detail.classes.map((c) => c.code).join(", ")}
                {detail.group ? " · " + detail.group.name : ""}
              </dd>
              <dt>O‘qituvchi</dt>
              <dd>{nameText(detail.teacher)}</dd>
              <dt>Xona</dt>
              <dd>
                {detail.room.code} · {detail.room.name}
              </dd>
              <dt>Kun va vaqt</dt>
              <dd>
                {dayNames[detail.slot.weekday - 1]} · {detail.slot.ordinal}-dars
                · {minuteText(detail.slot.startMinute)}–
                {minuteText(detail.slot.endMinute)}
              </dd>
              <dt>Amal qilish davri</dt>
              <dd>
                {civilDate(detail.startDate)} —{" "}
                {civilDate(lastDate(detail.endDate))}
              </dd>
            </dl>
            <div className="schedule-detail-actions">
              <Button
                secondary
                disabled={
                  !editable ||
                  lastDate(detail.endDate) < today() ||
                  !sourceBell(detail)
                }
                onClick={() => {
                  setForm({
                    kind: "edit",
                    bell: sourceBell(detail),
                    row: detail,
                  });
                }}
              >
                <Pencil size={16} />
                Tahrirlash
              </Button>
              <Button
                secondary
                disabled={!editable || lastDate(detail.endDate) < today()}
                onClick={() => setForm({ kind: "end", row: detail })}
              >
                <CalendarX2 size={16} />
                Yakunlash
              </Button>
              <Button
                secondary
                disabled={historyBusy}
                onClick={() => loadHistory(detail, 1)}
              >
                <History size={16} />
                Tarix
              </Button>
            </div>
            {history && (
              <section className="schedule-history">
                <h3>Darsning saqlangan davrlari</h3>
                {history.items.map((h) => (
                  <article key={h.id}>
                    <strong>
                      {h.plan?.subject.name || h.group?.scheme.subject.name}
                    </strong>
                    <span>
                      {h.startDate === h.endDate
                        ? "Bekor qilingan"
                        : civilDate(h.startDate) +
                          " — " +
                          civilDate(lastDate(h.endDate))}
                    </span>
                    <small>
                      {minuteText(h.slot.startMinute)}–
                      {minuteText(h.slot.endMinute)} · {h.room.code} ·{" "}
                      {nameText(h.teacher)}
                    </small>
                  </article>
                ))}
                <div className="schedule-week-controls">
                  <Button
                    secondary
                    disabled={historyBusy || history.page === 1}
                    onClick={() => loadHistory(detail, history.page - 1)}
                  >
                    Oldingi
                  </Button>
                  <Button
                    secondary
                    disabled={historyBusy || !history.hasNext}
                    onClick={() => loadHistory(detail, history.page + 1)}
                  >
                    Keyingi
                  </Button>
                </div>
              </section>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
type HistoryRow = {
  id: string;
  startDate: string;
  endDate: string;
  slot: { startMinute: number; endMinute: number };
  room: { code: string };
  teacher: Name;
  plan: { subject: { name: string } } | null;
  group: { scheme: { subject: { name: string } } } | null;
};
