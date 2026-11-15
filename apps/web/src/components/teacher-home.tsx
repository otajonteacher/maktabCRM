"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { schoolDate } from "@/lib/dates";
import { dailyAverage } from "@/lib/journal";
import { api } from "@/lib/api";
import {
  TeacherHomeData,
  TeacherProfile,
  teacherDate,
  teacherGrid,
  teacherNumber,
  teacherPost,
  teacherToday,
} from "@/lib/teacher";
import type { Lesson } from "@/lib/attendance";
import type { JournalCatalog } from "@/lib/journal";
import { ttDays, ttTime } from "@/lib/timetable";
import { TeacherCard, TeacherHeading, TeacherStats } from "./teacher-parts";
import { TeacherTimetable, courseColor } from "./teacher-schedule";
import s from "./teacher.module.css";
type MineKpi = { items: { score: number | null; voidedAt: string | null }[] };
export function TeacherHome({
  name,
  profile,
}: {
  name: string;
  profile: TeacherProfile | null;
}) {
  const [home, setHome] = useState<TeacherHomeData | null>(null),
    [lessons, setLessons] = useState<Lesson[] | null>(null),
    [week, setWeek] = useState<TeacherTimetable | null>(null),
    [kpi, setKpi] = useState<MineKpi | null>(null),
    [banner, setBanner] = useState<{
      id: string;
      title: string;
      body: string;
      href?: string;
    } | null>(null),
    [averages, setAverages] = useState<
      { name: string; value: number | null }[]
    >([]),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController(),
      date = teacherToday();
    // Establish one cookie before the two parallel POST helpers request CSRF.
    const ready = api("/auth/csrf", { signal: c.signal });
    const tasks = [
      api<TeacherHomeData>("/teacher/home", { signal: c.signal }).then(setHome),
      ready
        .then(() =>
          api<{ lessons: Lesson[] }>("/attendance/day", {
            ...teacherPost({ date }),
            signal: c.signal,
          }),
        )
        .then((d) => setLessons(d.lessons)),
      ready
        .then(() =>
          api<TeacherTimetable>("/timetable/mine", {
            ...teacherPost({ date }),
            signal: c.signal,
          }),
        )
        .then(setWeek),
      api<MineKpi>("/kpi/studio/mine", { signal: c.signal }).then(setKpi),
      api<typeof banner>("/bulletin/banner", { signal: c.signal }).then(
        setBanner,
      ),
    ];
    void Promise.allSettled(tasks).then((results) => {
      if (c.signal.aborted) return;
      const failed = results.filter((r) => r.status === "rejected");
      if (failed.length)
        setError(
          "Ayrim ko‘rsatkichlar yuklanmadi. Sahifani yangilang yoki tegishli bo‘limni oching.",
        );
    });
    void (async () => {
      try {
        const catalog = await api<JournalCatalog>("/journal/catalog", {
          signal: c.signal,
        });
        if (!catalog.termId) return;
        const list = catalog.scopes,
          values: { name: string; value: number | null }[] = [];
        let cursor = 0;
        await Promise.all(
          Array.from({ length: Math.min(2, list.length) }, async () => {
            while (cursor < list.length) {
              const scope = list[cursor++];
              const grid = await teacherGrid(
                scope.id,
                catalog.termId!,
                c.signal,
              );
              const numbers = grid.averages
                .map((x) => dailyAverage(x))
                .filter((v): v is number => typeof v === "number");
              values.push({
                name: scope.name + " · " + scope.subjectName,
                value: numbers.length
                  ? numbers.reduce((n, v) => n + v, 0) / numbers.length
                  : null,
              });
            }
          }),
        );
        if (!c.signal.aborted)
          setAverages(
            list
              .map(
                (scope) =>
                  values.find(
                    (x) => x.name === scope.name + " · " + scope.subjectName,
                  )!,
              )
              .filter(Boolean),
          );
      } catch {
        if (!c.signal.aborted)
          setError(
            "Guruhlar natijasi yuklanmadi. Elektron jurnal orqali tekshiring.",
          );
      }
    })();
    return () => c.abort();
  }, []);
  const date = home?.date || teacherToday(),
    currentMinute =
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
      );
  const missing =
      lessons?.filter((l) => {
        const journal = home?.lessons.find(
          (j) => j.sourceId === l.sourceId && j.date === date,
        );
        return l.startMinute <= currentMinute && !journal?.complete;
      }) || [],
    overdue = home?.lessons.filter((l) => l.date < date && !l.complete) || [],
    unknown =
      lessons?.filter((l) => l.startMinute <= currentMinute && !l.finalized) ||
      [],
    score = kpi?.items.find((k) => !k.voidedAt)?.score;
  return (
    <>
      <TeacherHeading
        title={`Xayrli kun, ${name}`}
        description={`${["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"][new Date(date + "T12:00:00Z").getUTCDay()] + ", " + schoolDate(new Date()) + " " + date.slice(0, 4)} · bugun ${lessons?.length ?? "—"} ta dars`}
        actions={
          <>
            <Link className={s.secondary} href="/dashboard/points/rewards">
              + Rag‘bat / Jarima
            </Link>
            <Link className={s.primary} href="/dashboard/attendance">
              Davomat belgilash
            </Link>
          </>
        }
      />
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <TeacherStats
        items={[
          {
            label: "Bugungi darslar",
            value: lessons?.length ?? "—",
            note: lessons
              ? `${lessons.filter((l) => l.finalized).length} ta davomat to‘ldirilgan`
              : undefined,
          },
          {
            label: "Jurnal to‘ldirilmagan",
            value: home && lessons ? missing.length + overdue.length : "—",
            tone: "red",
            note: home ? `${overdue.length} ta avvalgi dars` : undefined,
          },
          {
            label: "Davomat belgilanmagan",
            value: lessons ? unknown.length : "—",
            tone: "amber",
            note: unknown[0]
              ? `${unknown[0].ordinal}-dars · ${unknown[0].group || unknown[0].classes.map((c) => c.code).join(", ")}`
              : undefined,
          },
          {
            label: "Mening KPI",
            value: teacherNumber(score),
            tone: "green",
            note: "oxirgi e’lon qilingan natija",
          },
        ]}
      />
      <div className={s.twoColumns}>
        <TeacherCard title="Bugungi darslar">
          <div className={s.lessonList}>
            {lessons?.map((l) => {
              const journal = home?.lessons.find(
                  (j) => j.sourceId === l.sourceId && j.date === date,
                ),
                current =
                  l.startMinute <= currentMinute && l.endMinute > currentMinute;
              return (
                <article
                  className={
                    s.todayLesson + " " + (current ? s.currentLesson : "")
                  }
                  key={l.sourceId}
                >
                  <div>
                    <strong>{l.ordinal}-dars</strong>
                    <small>
                      {ttTime(l.startMinute)}–{ttTime(l.endMinute)}
                    </small>
                  </div>
                  <div
                    className={s.lesson}
                    style={{
                      background: courseColor(
                        l.group || l.classes.map((c) => c.code).join(","),
                      ),
                    }}
                  >
                    <strong>
                      {l.group || l.classes.map((c) => c.code).join(", ")} ·{" "}
                      {l.subject}
                    </strong>
                    <small>{l.room || "Xona belgilanmagan"}</small>
                  </div>
                  <div className={s.legend}>
                    <span
                      className={s.pill + " " + (current ? s.pillAmber : "")}
                    >
                      {current
                        ? "hozir"
                        : l.endMinute <= currentMinute
                          ? "o‘tildi"
                          : "kutilmoqda"}
                    </span>
                    <span
                      className={
                        s.pill + " " + (l.finalized ? s.pillGreen : s.pillAmber)
                      }
                    >
                      {l.finalized ? "Davomat ✓" : "Davomat belgilanmagan"}
                    </span>
                    <span
                      className={
                        s.pill +
                        " " +
                        (journal?.complete ? s.pillGreen : s.pillRed)
                      }
                    >
                      {journal?.complete ? "Jurnal ✓" : "Jurnal to‘ldirilmagan"}
                    </span>
                  </div>
                  <div className={s.actions}>
                    <Link
                      className={s.secondary}
                      href={
                        "/dashboard/attendance?source=" +
                        l.sourceId +
                        "&date=" +
                        date
                      }
                    >
                      Davomat
                    </Link>
                    <Link
                      className={s.secondary}
                      href={
                        "/dashboard/journal?scope=" +
                        l.scopeId +
                        "&date=" +
                        date
                      }
                    >
                      Jurnal
                    </Link>
                  </div>
                </article>
              );
            })}
            {!lessons ? (
              <p className={s.empty}>Darslar yuklanmoqda…</p>
            ) : (
              !lessons.length && (
                <p className={s.empty}>Bugun sizga biriktirilgan dars yo‘q.</p>
              )
            )}
          </div>
        </TeacherCard>
        <div className={s.stack}>
          <TeacherCard title="Vazifalarim">
            <div className={s.stack}>
              {[
                ...missing.map((l) => ({
                  key: l.sourceId,
                  date,
                  ordinal: l.ordinal,
                  scope: l.scopeId,
                  name: l.group || l.classes.map((c) => c.code).join(", "),
                })),
                ...overdue.map((l) => ({
                  key: l.sourceId,
                  date: l.date,
                  ordinal: l.ordinal,
                  scope: l.scopeId,
                  name: l.scopeName,
                })),
              ].map((l) => (
                <Link
                  className={s.task}
                  key={l.key + l.date}
                  href={
                    "/dashboard/journal?scope=" + l.scope + "&date=" + l.date
                  }
                >
                  <div>
                    Jurnalni to‘ldiring
                    <small>
                      {l.name} · {l.ordinal}-dars
                    </small>
                  </div>
                  <span className={s.pill + " " + s.pillRed}>
                    {l.date === date ? "bugun" : teacherDate(l.date)}
                  </span>
                </Link>
              ))}
              {home && lessons && !missing.length && !overdue.length && (
                <p className={s.muted}>
                  Hozircha jurnal bo‘yicha ochiq vazifa yo‘q.
                </p>
              )}
              <Link className={s.task} href="/dashboard/exams">
                Imtihonlarimni tekshirish →
              </Link>
              <Link className={s.task} href="/dashboard/schedule/substitutions">
                Zamena so‘rovlari →
              </Link>
            </div>
          </TeacherCard>
          <TeacherCard title="E’lon">
            {banner ? (
              <div>
                <strong>{banner.title}</strong>
                <p>{banner.body}</p>
                <Link
                  className={s.secondary}
                  href={banner.href || "/dashboard/inbox"}
                >
                  O‘qish
                </Link>
              </div>
            ) : (
              <p className={s.muted}>Hozir siz uchun muhim e’lon yo‘q.</p>
            )}
          </TeacherCard>
        </div>
      </div>
      <div className={s.threeColumns} style={{ marginTop: 16 }}>
        <TeacherCard title="Guruhlarim o‘rtacha balli">
          <small className={s.muted}>Joriy chorak · 100 ballik shkala</small>
          {averages.map((g) => (
            <div className={s.barRow} key={g.name}>
              <span style={{ height: "auto", background: "none" }}>
                {g.name}
              </span>
              <span>
                <i style={{ width: `${g.value ?? 0}%` }} />
              </span>
              <strong>{teacherNumber(g.value)}</strong>
            </div>
          ))}
          {!averages.length && (
            <p className={s.empty}>Natijalar mavjud emas.</p>
          )}
        </TeacherCard>
        <TeacherCard
          title={`Bu hafta: darslar · ${week?.items.filter((l) => !l.cancelled).length ?? "—"} ta`}
        >
          <div className={s.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ttDays.slice(0, week?.weekDays ?? 6).map((d, i) => ({
                  name: d.slice(0, 3),
                  count: week
                    ? week.items.filter(
                        (l) => !l.cancelled && l.slot.weekday === i + 1,
                      ).length
                    : null,
                }))}
              >
                <CartesianGrid vertical={false} stroke="#edf1f8" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9 }}
                  width={25}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Bar
                  dataKey="count"
                  name="Darslar"
                  fill="#334e91"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </TeacherCard>
        <TeacherCard title="Davomat (7 kun) · %">
          <div className={s.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={
                  home?.attendance.map((d) => ({
                    ...d,
                    name: teacherDate(d.date),
                  })) || []
                }
              >
                <CartesianGrid vertical={false} stroke="#edf1f8" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 9 }}
                  width={28}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Line
                  dataKey="rate"
                  name="Davomat"
                  stroke="#176a45"
                  strokeWidth={2}
                  connectNulls={false}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </TeacherCard>
      </div>
    </>
  );
}
