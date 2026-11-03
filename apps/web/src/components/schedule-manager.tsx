"use client";
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Upload,
  Copy,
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
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { AcademicRecord, civilDate, shiftNames } from "@/lib/academic";
import {
  Bell,
  Quarter,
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
import { ScheduleImportForm } from "./schedule-import";
import { QuarterCopyForm } from "./schedule-quarter-copy";
import {
  BellForm,
  LessonForm,
  EndLessonForm,
  RemoveBellForm,
} from "./schedule-forms";
function LessonCard({
  lesson,
  onClick,
}: {
  lesson: Lesson;
  onClick: () => void;
}) {
  return (
    <UiButton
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
    </UiButton>
  );
}
export function ScheduleManager() {
  const [years, setYears] = useState<AcademicRecord[]>([]),
    [yearId, setYearId] = useState(""),
    [terms, setTerms] = useState<Quarter[]>([]),
    [termId, setTermId] = useState(""),
    [termsReady, setTermsReady] = useState(false),
    [legacyCount, setLegacyCount] = useState(0),
    [showCopy, setShowCopy] = useState(false),
    [showImport, setShowImport] = useState(false),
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
      kind: "bell" | "bell-edit" | "bell-remove" | "lesson" | "edit" | "end";
      initialShift?: string;
      navbat?: boolean;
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
    editable = !!year && !["CLOSED", "ARCHIVED"].includes(year.status || ""),
    term = terms.find((t) => t.id === termId),
    lessonEditable =
      editable &&
      !!term &&
      term.status !== "CLOSED" &&
      term.endDate.slice(0, 10) >= today();
  const clampDate = (at: string) =>
    term
      ? at < term.startDate.slice(0, 10)
        ? term.startDate.slice(0, 10)
        : at > term.endDate.slice(0, 10)
          ? term.endDate.slice(0, 10)
          : at
      : at;
  function chooseTerm(id: string) {
    const t = terms.find((t) => t.id === id);
    setTermId(id);
    setForm(null);
    setDetail(null);
    setHistory(null);
    setShowCopy(false);
    setShowImport(false);
    setDate(
      t
        ? today() < t.startDate.slice(0, 10)
          ? t.startDate.slice(0, 10)
          : today() > t.endDate.slice(0, 10)
            ? t.endDate.slice(0, 10)
            : today()
        : today(),
    );
  }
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
    setTermsReady(false);
    setTerms([]);
    setTermId("");
    setWeek(null);
    setForm(null);
    setDetail(null);
    setShowCopy(false);
    setShowImport(false);
    setClasses([]);
    setTeachers([]);
    setRooms([]);
    setTarget("");
    setView("CLASS");
    Promise.all([
      catalog<AcademicRecord>("/academic/classes?yearId=" + yearId, c.signal),
      catalog<Name>("/staff?kind=TEACHER", c.signal),
      catalog<AcademicRecord>("/academic/rooms", c.signal),
      api<{ items: Quarter[]; legacyCount: number }>(
        "/schedule/terms?academicYearId=" + yearId,
        { signal: c.signal },
      ),
    ])
      .then(([cs, ts, rs, quarters]) => {
        if (c.signal.aborted) return;
        setClasses(
          cs.sort(
            (a, b) =>
              (a.grade || 0) - (b.grade || 0) ||
              (a.label || "").localeCompare(b.label || ""),
          ),
        );
        setTerms(quarters.items);
        setLegacyCount(quarters.legacyCount);
        const picked =
          quarters.items.find(
            (t) =>
              t.startDate.slice(0, 10) <= today() &&
              t.endDate.slice(0, 10) >= today(),
          ) ||
          quarters.items.find((t) => t.endDate.slice(0, 10) >= today()) ||
          quarters.items.at(-1);
        setTermId(picked?.id || "");
        setDate(
          picked
            ? today() < picked.startDate.slice(0, 10)
              ? picked.startDate.slice(0, 10)
              : today() > picked.endDate.slice(0, 10)
                ? picked.endDate.slice(0, 10)
                : today()
            : today(),
        );
        setTermsReady(true);
        setTeachers(ts);
        setRooms(rs);
        setTarget(cs[0]?.id || "");
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => c.abort();
  }, [yearId]);
  useEffect(() => {
    if (!yearId || !termsReady) return;
    const c = new AbortController();
    setLoading(true);
    setError("");
    setWeek(null);
    const query = new URLSearchParams({
      academicYearId: yearId,
      date,
      ...(termId ? { termId } : { legacy: "1" }),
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
      api<{ items: Quarter[]; legacyCount: number }>(
        "/schedule/terms?academicYearId=" + yearId,
        { signal: c.signal },
      ).then((quarters) => {
        if (!c.signal.aborted) {
          setTerms(quarters.items);
          setLegacyCount(quarters.legacyCount);
          const current = quarters.items.find((t) => t.id === termId);
          if (current)
            setDate((at) =>
              at < current.startDate.slice(0, 10)
                ? current.startDate.slice(0, 10)
                : at > current.endDate.slice(0, 10)
                  ? current.endDate.slice(0, 10)
                  : at,
            );
        }
        return quarters;
      }),
    ])
      .then(([w, t]) => {
        if (c.signal.aborted) return;
        setWeek(w);
        setTimes(t.items);
        const validDays = Array.from(
          { length: Math.max(5, ...w.schedules.map((s) => s.weekDays)) },
          (_, i) => i + 1,
        ).filter((d) => {
          const at = addDays(w.startDate, d - 1);
          return (
            !w.term ||
            (at >= w.term.startDate.slice(0, 10) &&
              at <= w.term.endDate.slice(0, 10))
          );
        });
        setDay((d) => (validDays.includes(d) ? d : validDays[0] || 1));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [yearId, termId, termsReady, date, view, target, shift, reload]);
  function saved(bell?: Bell) {
    setForm(null);
    setDetail(null);
    setNotice("Jadval o‘zgarishi saqlandi va jurnalga yozildi.");
    if (bell) {
      setDate(clampDate(bell.startDate.slice(0, 10)));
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
    if (!lessonEditable) return;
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
      (t) =>
        t.endDate.slice(0, 10) > today() &&
        t.startDate < t.endDate &&
        (!term ||
          (t.startDate.slice(0, 10) <= term.endDate.slice(0, 10) &&
            t.endDate.slice(0, 10) > term.startDate.slice(0, 10))),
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
            lessonEditable &&
            at >= today() &&
            bell.endDate.slice(0, 10) > today() && (
              <UiButton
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
              </UiButton>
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
      <UiCard as="section" data-ui="filters" className="card schedule-toolbar">
        <UiPageHeader level="card" as="div" className="card-heading">
          <div>
            <h2>
              <CalendarDays size={21} />
              Choraklik dars jadvali
            </h2>
            <p className="muted">
              Chorak uchun tuzilgan reja haftalarda takrorlanadi. Sinf,
              o‘qituvchi va xona bo‘yicha ko‘ring.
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
              secondary
              disabled={!lessonEditable || loading}
              onClick={() => setShowImport(true)}
            >
              <Upload size={17} /> Excel orqali yuklash
            </Button>
            <Button
              disabled={!lessonEditable || !active || loading}
              onClick={() => active && add(active)}
            >
              <Plus size={17} />
              Dars qo‘shish
            </Button>
          </div>
        </UiPageHeader>
        <div data-ui="filters" className="schedule-filters schedule-quarter-filters">
          <label>
            O‘quv yili
            <UiSelect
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
            </UiSelect>
          </label>
          <label>
            Chorak
            <UiSelect
              aria-label="Chorak"
              value={termId}
              disabled={!termsReady || loading}
              onChange={(e) => chooseTerm(e.target.value)}
            >
              {!terms.length && (
                <option value="">Choraklar yaratilmagan</option>
              )}
              {!!terms.length && (
                <option value="">
                  {legacyCount
                    ? "Avvalgi jadval · choraksiz"
                    : "Chorak tanlang"}
                </option>
              )}
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.status === "CLOSED" ? " · Yopilgan" : ""}
                </option>
              ))}
            </UiSelect>
          </label>
          <label>
            Smena
            <UiSelect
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
            </UiSelect>
          </label>
          <label>
            Ko‘riladigan hafta
            <UiInput
              type="date"
              required
              min={term?.startDate.slice(0, 10)}
              max={term?.endDate.slice(0, 10)}
              aria-label="Ko‘riladigan hafta"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(clampDate(e.target.value));
              }}
            />
          </label>
        </div>
        {termsReady && (
          <div className="schedule-quarter-summary">
            <div>
              <strong>{term?.name || "Avvalgi jadval"}</strong>
              <span>
                {term
                  ? `${civilDate(term.startDate)} — ${civilDate(term.endDate)}`
                  : "Choraksiz yozuvlar saqlangan. Yangi dars uchun chorak yarating."}
              </span>
              {term && !lessonEditable && (
                <small>Chorak yopilgan yoki tugagan · faqat ko‘rish</small>
              )}
            </div>
            {term && (
              <Button
                secondary
                disabled={
                  loading ||
                  !lessonEditable ||
                  !terms.some((t) => t.order < term.order)
                }
                onClick={() => setShowCopy(true)}
              >
                <Copy size={16} />
                Oldingi chorakdan nusxalash
              </Button>
            )}
            {!terms.length && (
              <a href="/dashboard/academic" className="button secondary">
                Choraklarni sozlash
              </a>
            )}
          </div>
        )}
        {term && legacyCount > 0 && (
          <p className="muted">
            {legacyCount} ta avvalgi choraksiz dars saqlangan. Ularni Chorak
            tanlovidagi “Avvalgi jadval” orqali ko‘ring. Faol eski darslar ham
            to‘qnashuv tekshiruviga kiradi.
          </p>
        )}
        <div className="schedule-view-row">
          <div className="schedule-view-tabs">
            {(
              [
                ["CLASS", "Sinf bo‘yicha", GraduationCap],
                ["TEACHER", "O‘qituvchi bo‘yicha", Users],
                ["ROOM", "Xona bo‘yicha", DoorOpen],
              ] as const
            ).map(([v, t, Icon]) => (
              <UiButton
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
              </UiButton>
            ))}
          </div>
          <label>
            <span className="sr-only">Jadval uchun tanlov</span>
            <UiSelect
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
            </UiSelect>
          </label>
        </div>
      </UiCard>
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
        <UiCard as="section" className="card schedule-times">
          <UiPageHeader level="card" as="div" className="card-heading">
            <div>
              <h2>Dars vaqtlari va davrlar</h2>
              <p className="muted">
                Smena ichida sinflar uchun 1-navbat va 2-navbat vaqtlarini
                alohida sozlang. Tanaffus va ovqatlanish vaqtlari farq qilishi
                mumkin. O‘zgartirishda avvalgi tarix saqlanadi.
              </p>
            </div>
            <Button
              disabled={!editable}
              onClick={() => setForm({ kind: "bell" })}
            >
              <Plus size={16} />
              Yangi vaqt tartibi
            </Button>
          </UiPageHeader>
          {!times.length ? (
            <p className="empty">
              Hali vaqt tartibi yo‘q. 5/6 kunlik hafta va dars vaqtlarini
              sozlang.
            </p>
          ) : (
            <div className="schedule-time-cards">
              {times.map((b) => {
                const usable =
                  b.startDate < b.endDate && b.endDate.slice(0, 10) > today();
                return (
                  <article
                    key={b.id}
                    className={
                      usable ? "bell-profile-card" : "bell-profile-card ended"
                    }
                  >
                    <div className="bell-profile-heading">
                      <span className="bell-profile-icon">
                        <Clock3 size={18} />
                      </span>
                      <strong>{b.name}</strong>
                      <span
                        className={
                          usable
                            ? "bell-profile-status"
                            : "bell-profile-status ended"
                        }
                      >
                        {b.startDate >= b.endDate
                          ? "Bekor qilingan"
                          : !usable
                            ? "Yakunlangan"
                            : b.startDate.slice(0, 10) > today()
                              ? "Rejalangan"
                              : "Faol"}
                      </span>
                    </div>
                    <p className="bell-profile-meta">
                      {shiftNames[b.shift]} · {b.weekDays} kunlik ·{" "}
                      {b.allClasses ? "Asosiy tartib" : "Alohida navbat"}
                    </p>
                    <div className="bell-profile-classes">
                      {b.allClasses ? (
                        <span>Barcha sinflar uchun</span>
                      ) : (
                        b.classes.map((c) => (
                          <span key={c.classId}>{c.schoolClass.code}</span>
                        ))
                      )}
                    </div>
                    <small className="bell-profile-dates">
                      <CalendarDays size={13} />
                      {b.startDate === b.endDate
                        ? "Amal qilmagan tartib"
                        : `${civilDate(b.startDate)} — ${civilDate(lastDate(b.endDate))}`}
                    </small>
                    <p className="bell-profile-periods">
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
                        disabled={!editable || !usable}
                        title="Yangi davrdan tahrirlash"
                        aria-label={b.name + " — yangi davrdan tahrirlash"}
                        onClick={() => setForm({ kind: "bell-edit", bell: b })}
                      >
                        <Pencil size={16} />
                      </Button>
                      <Button
                        secondary
                        disabled={!editable}
                        className="bell-remove-action"
                        title="Vaqt tartibini olib tashlash"
                        aria-label={b.name + " — olib tashlash"}
                        onClick={() =>
                          setForm({ kind: "bell-remove", bell: b })
                        }
                      >
                        <Trash2 size={16} />
                      </Button>
                      <Button
                        secondary
                        disabled={
                          !lessonEditable ||
                          !usable ||
                          !!(
                            term &&
                            b.startDate.slice(0, 10) > term.endDate.slice(0, 10)
                          )
                        }
                        onClick={() => add(b)}
                      >
                        <Plus size={14} />
                        Dars
                      </Button>
                      {usable && (
                        <Button
                          secondary
                          disabled={!editable}
                          title="Shu dars smenasida qolgan sinflar uchun navbat yaratish"
                          onClick={() =>
                            setForm({
                              kind: "bell",
                              initialShift: b.shift,
                              navbat: true,
                            })
                          }
                        >
                          <Users size={14} />
                          Keyingi navbat
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </UiCard>
      )}
      <UiCard as="section" className="card schedule-board">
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
              disabled={
                loading ||
                (!!term &&
                  !!week &&
                  week.startDate <= term.startDate.slice(0, 10))
              }
              onClick={() => setDate(clampDate(addDays(date, -7)))}
            >
              <ChevronLeft size={17} />
            </Button>
            <Button
              secondary
              disabled={loading}
              onClick={() => setDate(clampDate(today()))}
            >
              Bugun
            </Button>
            <Button
              secondary
              aria-label="Keyingi hafta"
              disabled={
                loading ||
                (!!term && !!week && week.endDate >= term.endDate.slice(0, 10))
              }
              onClick={() => setDate(clampDate(addDays(date, 7)))}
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
              <div data-ui="table-scroll" className="schedule-grid-scroll">
                <UiTable kind="default" scroll={false} className="schedule-grid">
                  <thead>
                    <UiTableRow>
                      <UiTableHeadCell>Dars / vaqt</UiTableHeadCell>
                      {dayNames.slice(0, days).map((d, i) => (
                        <UiTableHeadCell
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
                        </UiTableHeadCell>
                      ))}
                    </UiTableRow>
                  </thead>
                  <tbody>
                    {ordinals.map((o) => (
                      <UiTableRow key={o}>
                        <UiTableHeadCell>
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
                        </UiTableHeadCell>
                        {dayNames.slice(0, days).map((d, i) => (
                          <UiTableCell key={d}>{cell(i + 1, o)}</UiTableCell>
                        ))}
                      </UiTableRow>
                    ))}
                  </tbody>
                </UiTable>
              </div>
            </div>
            <div className="schedule-mobile">
              <div className="schedule-day-tabs">
                {shortDays.slice(0, days).map((d, i) => (
                  <UiButton
                    key={d}
                    className={day === i + 1 ? "active" : ""}
                    aria-pressed={day === i + 1}
                    disabled={
                      !!term &&
                      !!week &&
                      (addDays(week.startDate, i) <
                        term.startDate.slice(0, 10) ||
                        addDays(week.startDate, i) > term.endDate.slice(0, 10))
                    }
                    title={
                      term &&
                      week &&
                      (addDays(week.startDate, i) <
                        term.startDate.slice(0, 10) ||
                        addDays(week.startDate, i) > term.endDate.slice(0, 10))
                        ? "Chorakdan tashqari"
                        : dayNames[i]
                    }
                    onClick={() => setDay(i + 1)}
                  >
                    {d}
                  </UiButton>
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
      </UiCard>
      {form?.kind === "bell" && year && (
        <BellForm
          year={year}
          classes={classes}
          initialShift={form.initialShift || shift || "MORNING"}
          profiles={times}
          initialAllClasses={
            !form.navbat &&
            !times.some(
              (b) =>
                b.shift === (form.initialShift || shift || "MORNING") &&
                b.startDate < b.endDate &&
                b.endDate.slice(0, 10) > today(),
            )
          }
          initialName={
            form.navbat ||
            times.some(
              (b) =>
                b.shift === (form.initialShift || shift || "MORNING") &&
                b.startDate < b.endDate &&
                b.endDate.slice(0, 10) > today(),
            )
              ? `${times.filter((b) => !b.allClasses && b.shift === (form.initialShift || shift || "MORNING") && b.endDate.slice(0, 10) > today()).length + 1}-navbat vaqt tartibi`
              : undefined
          }
          onClose={() => setForm(null)}
          onSaved={saved}
        />
      )}{" "}
      {form?.kind === "bell-edit" && year && (
        <BellForm
          year={year}
          classes={classes}
          row={form.bell}
          profiles={times}
          onClose={() => setForm(null)}
          onSaved={saved}
        />
      )}
      {form?.kind === "bell-remove" && form.bell && (
        <RemoveBellForm
          row={form.bell}
          onClose={() => setForm(null)}
          onSaved={() => saved()}
        />
      )}
      {(form?.kind === "lesson" || form?.kind === "edit") &&
        form.bell &&
        term && (
          <LessonForm
            bell={form.bell}
            term={term}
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
      {showImport && term && (
        <ScheduleImportForm
          term={term}
          classes={classes}
          rooms={rooms}
          initialClassId={view === "CLASS" ? target : undefined}
          onClose={() => setShowImport(false)}
          onSaved={() => saved()}
        />
      )}
      {showCopy && term && (
        <QuarterCopyForm
          target={term}
          terms={terms}
          onClose={() => setShowCopy(false)}
          onSaved={() => {
            setShowCopy(false);
            setShowImport(false);
            saved();
          }}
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
              <dt>Chorak</dt>
              <dd>{detail.term?.name || "Avvalgi jadval · choraksiz"}</dd>
              <dt>Amal qilish davri</dt>
              <dd>
                {civilDate(detail.startDate)} —{" "}
                {civilDate(lastDate(detail.endDate))}
              </dd>
            </dl>
            <div className="schedule-detail-actions">
              {detail.termId&&<Button secondary asChild><a href={"/dashboard/journal?source="+detail.id+"&date="+detail.date+"&year="+detail.slot.schedule.academicYearId+"&term="+(detail.termId||" ")+"&scope="+(detail.groupId||detail.planId||" ")}>
                <BookOpen size={16}/>Jurnalni ochish
              </a></Button>}
              <Button
                secondary
                disabled={
                  !lessonEditable ||
                  detail.termId !== termId ||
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
                disabled={
                  !editable ||
                  detail.term?.status === "CLOSED" ||
                  lastDate(detail.endDate) < today()
                }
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
