"use client";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { teacherDate, teacherToday, teacherPost } from "@/lib/teacher";
import { ttDays, ttTime } from "@/lib/timetable";
import { TeacherCard, TeacherHeading, TeacherStats } from "./teacher-parts";
import s from "./teacher.module.css";
export type TeacherTimetable = {
  weekDays: number;
  items: {
    id: string;
    sourceId: string;
    date: string;
    subject: string;
    teacher: string;
    room: string;
    slot: {
      weekday: number;
      ordinal: number;
      startMinute: number;
      endMinute: number;
    };
    mode: string;
    group: string | null;
    substitution?: boolean;
    cancelled?: boolean;
    classes: { id: string; code: string }[];
  }[];
};
export const teacherPalette = [
  "#e2e9fa",
  "#dff2e9",
  "#fff1d3",
  "#e9dff9",
  "#e1f0f7",
];
export function courseColor(key: string) {
  return teacherPalette[
    [...key].reduce((sum, c) => sum + c.charCodeAt(0), 0) %
      teacherPalette.length
  ];
}
export function weekDate(date: string, offset = 0) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + offset);
  return d.toISOString().slice(0, 10);
}
export function TeacherSchedule() {
  const [date, setDate] = useState(teacherToday),
    [tab, setTab] = useState("week"),
    [data, setData] = useState<TeacherTimetable | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    api<TeacherTimetable>("/timetable/mine", {
      ...teacherPost({ date }),
      signal: c.signal,
    })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [date]);
  const days = ttDays.slice(0, data?.weekDays ?? 6),
    items = data?.items.filter((l) => !l.cancelled) || [],
    groups = [
      ...new Set(
        items.map((l) => l.group || l.classes.map((c) => c.code).join(", ")),
      ),
    ],
    slots = [
      ...new Map(items.map((l) => [l.slot.ordinal, l.slot])).values(),
    ].sort((a, b) => a.ordinal - b.ordinal),
    weekday =
      ((new Date(teacherToday() + "T12:00:00Z").getUTCDay() + 6) % 7) + 1;
  const gaps = days.reduce((n, _, i) => {
    const ords = items
      .filter((l) => l.slot.weekday === i + 1)
      .map((l) => l.slot.ordinal);
    return (
      n +
      (ords.length
        ? Math.max(...ords) - Math.min(...ords) + 1 - new Set(ords).size
        : 0)
    );
  }, 0);
  const card = (l: TeacherTimetable["items"][number]) => (
    <Link
      key={l.id + l.slot.weekday}
      className={s.lesson}
      style={{
        background: courseColor(
          l.group || l.classes.map((c) => c.code).join(","),
        ),
      }}
      href={"/dashboard/journal?source=" + l.sourceId + "&date=" + l.date}
    >
      <strong>
        {l.group || l.classes.map((c) => c.code).join(", ")} · {l.subject}
      </strong>
      <small>{l.room || "Xona belgilanmagan"}</small>
      {l.substitution && <span className={s.pill}>Zamena</span>}
    </Link>
  );
  return (
    <>
      <TeacherHeading
        title="Mening jadvalim"
        description={`${teacherDate(weekDate(date))}–${teacherDate(weekDate(date, 5))} · Faqat o‘qish · Jadvalni zavuch tuzadi`}
        actions={
          <>
            <button className={s.secondary} onClick={() => window.print()}>
              ↓ PDF
            </button>
            <button className={s.secondary} onClick={() => window.print()}>
              Chop etish
            </button>
          </>
        }
      />
      <nav className={s.tabs} aria-label="Jadval ko‘rinishlari">
        {[
          ["week", "Hafta"],
          ["today", "Bugun"],
          ["list", "Ro‘yxat"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              if (id === "today") setDate(teacherToday());
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className={s.filters}>
        <button
          className={s.secondary}
          aria-label="Oldingi hafta"
          onClick={() => setDate(weekDate(date, -7))}
        >
          ‹
        </button>
        <input
          aria-label="Jadval sanasi"
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        <button
          className={s.secondary}
          aria-label="Keyingi hafta"
          onClick={() => setDate(weekDate(date, 7))}
        >
          ›
        </button>
      </div>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <TeacherStats
        items={[
          { label: "Haftalik dars", value: data ? items.length : "—" },
          { label: "Sinf va guruhlar", value: data ? groups.length : "—" },
          {
            label: "Almashtirish",
            value: data ? items.filter((l) => l.substitution).length : "—",
            note: "shu hafta",
          },
          {
            label: "Oynalar",
            value: data ? gaps : "—",
            note: "dars orasidagi bo‘sh soat",
          },
        ]}
      />
      <div className={s.twoColumns}>
        <TeacherCard
          title={
            tab === "week"
              ? "Haftalik jadval"
              : tab === "today"
                ? "Bugungi darslar"
                : "Darslar ro‘yxati"
          }
        >
          {!data ? (
            <p className={s.empty}>Jadval yuklanmoqda…</p>
          ) : !items.length ? (
            <p className={s.empty}>Bu hafta uchun nashr etilgan dars yo‘q.</p>
          ) : tab === "week" ? (
            <div className={s.tableScroll}>
              <div
                className={s.week}
                style={{
                  gridTemplateColumns: `65px repeat(${days.length},minmax(78px,1fr))`,
                }}
              >
                <span />
                {days.map((d, i) => (
                  <div
                    key={d}
                    className={
                      s.weekHead +
                      " " +
                      (weekDate(date, i) === teacherToday()
                        ? s.weekHeadToday
                        : "")
                    }
                  >
                    {d}
                    <small>{teacherDate(weekDate(date, i))}</small>
                  </div>
                ))}
                {Array.from(
                  { length: Math.max(7, ...slots.map((x) => x.ordinal)) },
                  (_, i) => i + 1,
                ).map((n) => (
                  <Fragment key={n}>
                    <div className={s.period}>
                      <strong>{n}-dars</strong>
                      <small>
                        {slots.find((t) => t.ordinal === n)
                          ? `${ttTime(slots.find((t) => t.ordinal === n)!.startMinute)}–${ttTime(slots.find((t) => t.ordinal === n)!.endMinute)}`
                          : "—"}
                      </small>
                    </div>
                    {days.map((d, i) => (
                      <div
                        key={d}
                        className={
                          items.some(
                            (l) =>
                              l.slot.weekday === i + 1 && l.slot.ordinal === n,
                          )
                            ? s.stack
                            : s.emptySlot
                        }
                      >
                        {items
                          .filter(
                            (l) =>
                              l.slot.weekday === i + 1 && l.slot.ordinal === n,
                          )
                          .map(card)}
                      </div>
                    ))}
                  </Fragment>
                ))}
              </div>
            </div>
          ) : (
            <div className={s.lessonList}>
              {items
                .filter((l) => tab !== "today" || l.slot.weekday === weekday)
                .sort(
                  (a, b) =>
                    a.slot.weekday - b.slot.weekday ||
                    a.slot.startMinute - b.slot.startMinute,
                )
                .map((l) => (
                  <div className={s.todayLesson} key={l.id + l.slot.weekday}>
                    <div>
                      <strong>{ttDays[l.slot.weekday - 1]}</strong>
                      <small>
                        {l.slot.ordinal}-dars · {ttTime(l.slot.startMinute)}
                      </small>
                    </div>
                    {card(l)}
                  </div>
                ))}
            </div>
          )}
        </TeacherCard>
        <div className={s.stack}>
          <TeacherCard title="Guruhlar">
            {groups.length ? (
              <div className={s.legend}>
                {groups.map((g) => (
                  <span
                    className={s.pill}
                    style={{ background: courseColor(g) }}
                    key={g}
                  >
                    {g}
                  </span>
                ))}
              </div>
            ) : (
              <p className={s.muted}>Guruh biriktirilmagan.</p>
            )}
          </TeacherCard>
          <TeacherCard title="Shu haftadagi o‘zgarish">
            {items.some((l) => l.substitution) ? (
              items
                .filter((l) => l.substitution)
                .map((l) => (
                  <p className={s.notice} key={l.id}>
                    {ttDays[l.slot.weekday - 1]} · {l.slot.ordinal}-dars ·{" "}
                    {l.subject} · {l.classes.map((c) => c.code).join(", ")}
                  </p>
                ))
            ) : (
              <p className={s.muted}>Tasdiqlangan almashtirish yo‘q.</p>
            )}
            <small className={s.muted}>
              Nashr etilgan o‘zgarishlar jadvalda avtomatik ko‘rinadi.
            </small>
          </TeacherCard>
        </div>
      </div>
    </>
  );
}
