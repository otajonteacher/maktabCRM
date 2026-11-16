"use client";
import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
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
  Legend,
} from "recharts";
import { api } from "@/lib/api";
import { teacherDate, teacherPost } from "@/lib/teacher";
import {
  HomeroomData,
  HomeroomMeta,
  HomeStudent,
  HomeTask,
  HomeParent,
  homeNumber as n,
  homeSections,
  homeLink,
  isRisk,
  statusMark,
  statusName,
} from "@/lib/homeroom";
import { disciplineDownload, disciplineStatus } from "@/lib/discipline";
import { TeacherHeading, TeacherStats } from "./teacher-parts";
import { HomeModals, HomeModal } from "./homeroom-modals";
import p from "./teacher-pages.module.css";
import h from "./homeroom.module.css";
export function HomeTabs({
  options,
  value,
  change,
}: {
  options: [string, string][];
  value: string;
  change: (s: string) => void;
}) {
  return (
    <div className={p.tabs}>
      {options.map(([id, label]) => (
        <button
          key={id}
          aria-current={value === id ? "page" : undefined}
          onClick={() => change(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
export function HomeBadge({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={p.badge} data-tone={tone}>
      {children}
    </span>
  );
}
export function HomeTable({
  headers,
  children,
  heat = false,
}: {
  headers: string[];
  children: ReactNode;
  heat?: boolean;
}) {
  return (
    <div className={p.tableWrap}>
      <table className={p.table + " " + h.compact + (heat ? " " + h.heat : "")}>
        <thead>
          <tr>
            {headers.map((s, i) => (
              <th key={i} scope="col">
                {s}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Empty({
  children = "Bu tanlovda ma’lumot yo‘q.",
}: {
  children?: ReactNode;
}) {
  return <p className={p.empty}>{children}</p>;
}
export function HomeroomWorkspace({
  section,
  meta,
  name,
}: {
  section: string;
  meta: HomeroomMeta;
  name: string;
}) {
  const params = useSearchParams(),
    router = useRouter();
  const classId = params.get("classId") || meta.classes[0]?.id || "";
  const [data, setData] = useState<HomeroomData | null>(null),
    [tab, setTab] = useState(section === "students" ? "students" : "main"),
    [termId, setTerm] = useState(""),
    [date, setDate] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [revision, refresh] = useState(0),
    [modal, setModal] = useState<HomeModal | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    setTab(section === "students" ? "students" : "main");
    setSearch("");
    setFilter("");
    setModal(null);
  }, [section, classId]);
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    if (!classId) return;
    const q = new URLSearchParams({
      classId,
      ...(termId ? { termId } : {}),
      ...(date ? { date } : {}),
    });
    api<HomeroomData>("/homeroom/data?" + q, { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [classId, termId, date, revision]);
  function done(message = "O‘zgarish saqlandi.") {
    setModal(null);
    setNotice(message);
    refresh((x) => x + 1);
    window.dispatchEvent(new Event("homeroom-updated"));
  }
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  if (!meta.classes.length)
    return (
      <p className={p.notice}>
        Faol sinf rahbarligi biriktirilmagan. Sinf biriktirilgach bo‘limlar
        ochiladi.
      </p>
    );
  const a = (
    label: string,
    fn: () => void,
    primary = false,
    disabled = false,
  ) => (
    <button
      type="button"
      className={p.button + " " + h.small + (primary ? " " + p.primary : "")}
      disabled={busy || disabled}
      onClick={fn}
    >
      {label}
    </button>
  );
  if (!data)
    return (
      <div className={p.page}>
        {error ? (
          <>
            <p className={p.error} role="alert">
              {error}
            </p>
            {a("Qayta yuklash", () => refresh((x) => x + 1))}
          </>
        ) : (
          <p className={p.empty}>Sinf ma’lumotlari yuklanmoqda…</p>
        )}
      </div>
    );
  const d = data,
    shownSubjects = d.subjects.filter(
      (s) => !filter || section !== "grades" || s.id === filter,
    ),
    cl = d.class.code,
    students = d.students,
    disc = d.discipline,
    risk = students.filter(isRisk),
    problems = students.filter((s) => s.absent || s.skipped || s.late >= 3),
    tasks = disc?.tasks.filter((t) => t.kind === "ACTION") || [],
    open = tasks.filter((t) => t.status === "OPEN"),
    pending = d.proposals.length,
    appeals =
      disc?.records.filter((r) => r.status === "REVIEW" && !r.voidedAt) || [];
  const uniqueParents = [...new Map(d.parents.map((g) => [g.id, g])).values()],
    activeParents = uniqueParents.filter((g) => g.active && !g.blocked),
    recordName = (id: string) =>
      students.find((s) => s.id === id)?.name || "O‘quvchi";
  const card = (title: string, children: ReactNode) => (
    <section className={p.card}>
      <h2>{title}</h2>
      {children}
    </section>
  );
  const pupil = (s: HomeStudent) => (
    <button
      type="button"
      className={h.link}
      onClick={() => setModal({ kind: "student", studentId: s.id })}
    >
      {s.name}
    </button>
  );
  const phone = (g: HomeParent) => (
    <span className={h.phone}>
      {g.phone || "Telefon yo‘q"}{" "}
      {g.hasPhone &&
        a("Ko‘rsatish", () => setModal({ kind: "phone", parent: g }))}
    </span>
  );
  const message = (s?: HomeStudent, category = "GENERAL") =>
    d.canMessage
      ? setModal({ kind: "message", studentId: s?.id, category })
      : setError(
          "Xabar yuborish huquqi cheklangan. Direktor Axborotnoma vakolatini sozlashi kerak.",
        );
  const period = (
    <label className={p.field}>
      <span className="sr-only">Chorak</span>
      <select
        aria-label="Chorak"
        value={termId || d.termId || ""}
        onChange={(e) => setTerm(e.target.value)}
      >
        {d.terms.map((t) => (
          <option value={t.id} key={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
  const proposals = (
    <>
      {pending ? (
        <HomeTable
          headers={["Manba", "O‘quvchi", "Mezon", "Ball", "Asos", "Amal"]}
        >
          {d.proposals.map((x) => (
            <tr key={x.sourceKey}>
              <td>
                <HomeBadge>
                  {x.sourceKey.startsWith("att:") ? "Davomat" : "Jurnal"}
                </HomeBadge>
              </td>
              <td>{recordName(x.studentId)}</td>
              <td>{x.criterionName}</td>
              <td className={x.kind === "REWARD" ? p.green : p.red}>
                {x.kind === "REWARD" ? "+" : "−"}
                {x.points}
              </td>
              <td>
                {x.note}
                <small>{teacherDate(x.date)}</small>
              </td>
              <td>
                <div className={p.actions}>
                  {a("✓ Tasdiqlash", () =>
                    run(async () => {
                      await api(
                        "/discipline/suggestions",
                        teacherPost({
                          sourceKey: x.sourceKey,
                          accept: true,
                          requestKey: crypto.randomUUID(),
                          termId: d.termId,
                          reason:
                            "Sinf rahbari taklif asosini tekshirib tasdiqladi.",
                        }),
                      );
                      done(
                        "Taklif ko‘rib chiqildi. Tasdiqlash holati sinf yozuvlarida ko‘rinadi.",
                      );
                    }),
                  )}
                  {a("✕", () =>
                    run(async () => {
                      await api(
                        "/discipline/suggestions",
                        teacherPost({
                          sourceKey: x.sourceKey,
                          accept: false,
                          requestKey: crypto.randomUUID(),
                          termId: d.termId,
                          reason:
                            "Sinf rahbari taklifni ko‘rib chiqib rad etdi.",
                        }),
                      );
                      done("Taklif rad etildi.");
                    }),
                  )}
                </div>
              </td>
            </tr>
          ))}
        </HomeTable>
      ) : (
        <Empty>Tasdiqlash kutayotgan taklif yo‘q.</Empty>
      )}
    </>
  );
  const taskCards = (items: HomeTask[]) =>
    items.length ? (
      <div className={p.grid}>
        {items.map((t) => {
          const latest = d.notes.find(
              (e) =>
                e.sourceId === t.id &&
                (e.kind === "TASK_STEP" || e.kind === "TASK_DONE"),
            ),
            steps = latest?.steps || [],
            director = disc?.config.actions.find(
              (s) => t.key === "ACTION:" + s.key,
            )?.director;
          return (
            <section key={t.id} className={p.card + " " + h.task}>
              <div className={h.taskTop}>
                <h3>
                  {recordName(t.studentId)}{" "}
                  <HomeBadge tone="red">{t.threshold} ball</HomeBadge>
                </h3>
                <HomeBadge tone={t.status === "OPEN" ? "amber" : "green"}>
                  {t.status === "OPEN" && t.dueAt
                    ? Math.ceil((Date.parse(t.dueAt) - Date.now()) / 86400000) +
                      " kun"
                    : disciplineStatus[t.status] || t.status}
                </HomeBadge>
              </div>
              <small>Chora: {t.title}</small>
              {[
                "notified",
                "conversation",
                ...(t.threshold >= 10 ? ["meeting"] : []),
              ].map((s, i) => (
                <div className={h.checkRow} key={s}>
                  <span className={h.circle} data-done={steps.includes(s)}>
                    ✓
                  </span>
                  {
                    [
                      "Ota-onaga ogohlantirish yetkazish",
                      "Sinf rahbari suhbati",
                      "Ota-onani maktabga chaqirish",
                    ][i]
                  }
                </div>
              ))}
              {latest?.kind === "TASK_DONE" && (
                <p className={p.notice}>
                  {latest.text}
                  <small>
                    {latest.meetingAt
                      ? teacherDate(latest.meetingAt)
                      : teacherDate(latest.createdAt)}{" "}
                    · {latest.participants}
                  </small>
                </p>
              )}
              <div className={p.actions}>
                {t.status === "OPEN" &&
                  !director &&
                  a("Qadamlar / Bajarildi deb belgilash", () =>
                    setModal({ kind: "task", task: t }),
                  )}
                {director && <HomeBadge>Direktor vakolati</HomeBadge>}
                {a("O‘quvchi kartasi", () =>
                  setModal({ kind: "student", studentId: t.studentId }),
                )}
              </div>
            </section>
          );
        })}
      </div>
    ) : (
      <Empty>Bu holatda chora vazifasi yo‘q.</Empty>
    );
  const roster = () => {
    const rows = students.filter(
      (s) =>
        (s.name + " " + s.studentNo)
          .toLocaleLowerCase()
          .includes(search.toLocaleLowerCase()) &&
        (!filter ||
          (filter === "risk"
            ? isRisk(s)
            : filter === "inactive"
              ? s.parents.some((g) => !g.active)
              : true)),
    );
    return (
      <>
        <p className={p.notice}>
          Ota-ona telefoni niqoblangan. “Ko‘rsatish” uchun sabab so‘raladi va
          auditga yoziladi. Moliya ma’lumotlari ko‘rinmaydi.
        </p>
        <div className={p.filters}>
          <select
            aria-label="O‘quvchi holati"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">Holat: hammasi</option>
            <option value="risk">Xavf guruhi</option>
            <option value="inactive">Kabinetga kirmagan</option>
          </select>
          <input
            aria-label="O‘quvchini qidirish"
            placeholder="O‘quvchi ismi yoki kodi…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {card(
          cl + " o‘quvchilari · " + rows.length + " / " + students.length,
          <HomeTable
            headers={[
              "O‘quvchi",
              "O‘rtacha ball",
              "Davomat",
              "Balans",
              "Kabinet",
              "Ota-ona telefoni",
              "Amal",
            ]}
          >
            {rows.map((s) => (
              <tr key={s.id}>
                <td>
                  {pupil(s)}
                  <small>{s.studentNo}</small>
                </td>
                <td>{n(s.average, "%")}</td>
                <td>{n(s.attendance, "%")}</td>
                <td className={s.balance < 0 ? p.red : p.green}>
                  {s.balance > 0 ? "+" : ""}
                  {s.balance}
                </td>
                <td>
                  <HomeBadge
                    tone={
                      s.parents.some((g) => g.active && !g.blocked)
                        ? "green"
                        : "amber"
                    }
                  >
                    {s.parents.some((g) => g.active && !g.blocked)
                      ? "Kirgan"
                      : "Kirmagan"}
                  </HomeBadge>
                </td>
                <td>{s.parents[0] ? phone(s.parents[0]) : "Bog‘lanmagan"}</td>
                <td>
                  <div className={p.actions}>
                    {a("Karta", () =>
                      setModal({ kind: "student", studentId: s.id }),
                    )}
                    {a("Xabar", () => message(s))}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7}>
                  <Empty />
                </td>
              </tr>
            )}
          </HomeTable>,
        )}
      </>
    );
  };
  const chart = (kind: "bar" | "line") => (
    <div className={h.chart}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === "bar" ? (
          <BarChart data={d.subjects}>
            <CartesianGrid vertical={false} stroke="#eff2f7" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 9 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fontSize: 9 }}
              width={25}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Bar
              isAnimationActive={false}
              name={cl}
              dataKey="average"
              fill="#334f96"
              radius={[2, 2, 0, 0]}
            />
            <Bar
              isAnimationActive={false}
              name="Maktab"
              dataKey="school"
              fill="#b8c3d7"
              radius={[2, 2, 0, 0]}
            />
          </BarChart>
        ) : (
          <LineChart data={d.weekly}>
            <CartesianGrid vertical={false} stroke="#eff2f7" />
            <XAxis
              dataKey="date"
              tickFormatter={(v) => String(v).slice(5)}
              tick={{ fontSize: 9 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[0, 100]}
              tick={{ fontSize: 9 }}
              width={25}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Line
              isAnimationActive={false}
              name={cl}
              dataKey="value"
              stroke="#334f96"
              strokeWidth={2}
              connectNulls={false}
            />
            <Line
              isAnimationActive={false}
              name="Maktab"
              dataKey="school"
              stroke="#b8c3d7"
              connectNulls={false}
            />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
  let body: ReactNode;
  if (section === "home")
    body = (
      <>
        <TeacherStats
          compact
          items={[
            {
              label: "Sinf davomati (bugun)",
              value: n(d.daily.rate, "%"),
              note: d.daily.present + " / " + d.daily.total + " o‘quvchi",
              tone: "green",
            },
            {
              label: "Tasdiq kutayotgan",
              value: pending,
              note: "Jarima va rag‘bat takliflari",
              tone: "amber",
            },
            { label: "Chora vazifalari", value: open.length, tone: "red" },
            {
              label: "Sinf o‘rtachasi",
              value: n(d.average, "%"),
              tone: "green",
            },
          ]}
        />
        <div className={p.split}>
          {card(
            "Bugungi davomat · " + cl,
            <>
              <HomeTable headers={["Dars", "Fan", "Davomat", "Kelmaganlar"]}>
                {d.lessons.map((l) => (
                  <tr key={l.sourceId}>
                    <td>{l.ordinal}-dars</td>
                    <td>{l.subject}</td>
                    <td>
                      <HomeBadge tone={l.marked ? "green" : undefined}>
                        {l.marked
                          ? l.rows.filter((r) =>
                              ["PRESENT", "LATE"].includes(r.status),
                            ).length +
                            " / " +
                            l.rows.length
                          : "Kutilmoqda"}
                      </HomeBadge>
                    </td>
                    <td>
                      {l.rows
                        .filter((r) => r.status === "ABSENT")
                        .map((r) => recordName(r.studentId))
                        .join(", ") || "—"}
                    </td>
                  </tr>
                ))}
              </HomeTable>
              {!d.lessons.length && (
                <Empty>Bugun sinf uchun dars rejalashtirilmagan.</Empty>
              )}
              {d.lessons.some((l) =>
                l.rows.some((r) => r.status === "ABSENT"),
              ) && (
                <p className={p.notice + " " + p.warning}>
                  Sababsiz yo‘qlikni sabab bilan rasmiylashtirish mumkin.{" "}
                  {a("Sababli deb belgilash", () =>
                    setModal({ kind: "excuse" }),
                  )}
                </p>
              )}
            </>,
          )}
          {card("Tasdiqlash kutilmoqda", proposals)}
        </div>
        <div className={p.grid}>
          {card(
            "Chora vazifalari",
            <>
              {open.slice(0, 4).map((t) => (
                <div className={p.kv} key={t.id}>
                  <span>
                    {recordName(t.studentId)} · {t.threshold} ball
                    <small>{t.title}</small>
                  </span>
                  {a("Ochish", () => setModal({ kind: "task", task: t }))}
                </div>
              ))}
              {!open.length && <Empty>Faol chora yo‘q.</Empty>}
            </>,
          )}
          {card(
            "Yaqin tadbirlar",
            <>
              {d.events.map((e) => (
                <div className={p.kv} key={e.id}>
                  <span>{e.title}</span>
                  <small>{teacherDate(e.date)}</small>
                </div>
              ))}
              {!d.events.length && (
                <Empty>Yaqin tadbir e’lon qilinmagan.</Empty>
              )}
            </>,
          )}
        </div>
      </>
    );
  else if (section === "panel" || section === "students")
    body = (
      <>
        <HomeTabs
          options={[
            ["main", "Umumiy"],
            ["students", "O‘quvchilar"],
          ]}
          value={tab}
          change={setTab}
        />
        {tab === "students" ? (
          roster()
        ) : (
          <>
            <div className={p.filters}>{period}</div>
            <TeacherStats
              compact
              items={[
                {
                  label: "O‘quvchilar",
                  value: students.length,
                  note:
                    students.filter((s) => s.gender === "MALE").length +
                    " o‘g‘il · " +
                    students.filter((s) => s.gender === "FEMALE").length +
                    " qiz",
                },
                {
                  label: "O‘rtacha ball",
                  value: n(d.average, "%"),
                  note: "Maktab: " + n(d.schoolAverage, "%"),
                  tone: "green",
                },
                {
                  label: "Davomat",
                  value: n(d.attendance, "%"),
                  note: "Tanlangan oy",
                  tone: "green",
                },
                {
                  label: "Intizom balansi",
                  value:
                    (disc && disc.summary.net > 0 ? "+" : "") +
                    (disc?.summary.net || 0),
                  note:
                    "Rag‘bat " +
                    (disc?.summary.reward || 0) +
                    " · jarima −" +
                    (disc?.summary.penalty || 0),
                  tone: "green",
                },
              ]}
            />
            <div className={p.split}>
              {card(
                "Fanlar bo‘yicha: " + cl + " va maktab",
                d.subjects.length ? (
                  chart("bar")
                ) : (
                  <Empty>Hali baholar kiritilmagan.</Empty>
                ),
              )}
              {card(
                "Diqqat talab qiladi",
                <div className={p.stack + " " + h.attention}>
                  <p className={p.error}>
                    {risk.length} ta o‘quvchi xavf guruhida
                    {risk.length
                      ? ": " + risk.map((s) => s.name).join(", ")
                      : ""}
                  </p>
                  <p className={p.notice + " " + p.warning}>
                    {problems.length} o‘quvchida davomatga e’tibor kerak.
                  </p>
                  <p className={p.notice}>
                    {open.length} ta chora vazifasi · {pending} ta intizom
                    taklifi
                  </p>
                  <p className={h.success}>
                    Taqdirlash chegarasiga yaqin:{" "}
                    {
                      students.filter((s) =>
                        disc?.config.awards.some(
                          (a) =>
                            s.reward < a.threshold &&
                            s.reward >= a.threshold * 0.7,
                        ),
                      ).length
                    }{" "}
                    o‘quvchi
                  </p>
                </div>,
              )}
            </div>
            {card("Davomat dinamikasi · oxirgi 7 kun", chart("line"))}
          </>
        )}
      </>
    );
  else if (section === "attendance")
    body = (
      <>
        <HomeTabs
          options={[
            ["main", "Bugun"],
            ["week", "Hafta"],
            ["problems", "Muammoli"],
          ]}
          value={tab}
          change={setTab}
        />
        <div className={p.filters}>
          <label>
            Sana{" "}
            <input
              type="date"
              aria-label="Davomat sanasi"
              max={new Intl.DateTimeFormat("sv-SE", {
                timeZone: "Asia/Tashkent",
              }).format(new Date())}
              value={date || d.date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>
        {tab === "problems" ? (
          <>
            <TeacherStats
              compact
              items={[
                {
                  label: "Muammoli o‘quvchi",
                  value: problems.length,
                  tone: "amber",
                },
                {
                  label: "Ketma-ket 3+ kun",
                  value: problems.filter((s) => s.consecutive >= 3).length,
                  tone: "red",
                },
                {
                  label: "Kechikishlar",
                  value: students.reduce((a, s) => a + s.late, 0),
                  tone: "amber",
                },
              ]}
            />
            {card(
              "Muammoli davomat · tanlangan oy",
              <HomeTable
                headers={[
                  "O‘quvchi",
                  "Ketma-ket (eng ko‘p)",
                  "Sababsiz kun",
                  "Dars qoldirish",
                  "Kechikish",
                  "Amal",
                ]}
              >
                {problems.map((s) => (
                  <tr key={s.id}>
                    <td>{pupil(s)}</td>
                    <td>
                      <HomeBadge tone={s.consecutive >= 3 ? "red" : "amber"}>
                        {s.consecutive} kun
                      </HomeBadge>
                    </td>
                    <td>{s.absent} kun</td>
                    <td>{s.skipped} kun</td>
                    <td>{s.late} marta</td>
                    <td>
                      <div className={p.actions}>
                        {a("Xabar yuborish", () => message(s, "ATTENDANCE"))}
                        {a("Jarima taklifi", () =>
                          setModal({
                            kind: "give",
                            pointKind: "PENALTY",
                            studentId: s.id,
                          }),
                        )}
                        {a("Sababli qilish", () =>
                          setModal({ kind: "excuse", studentId: s.id }),
                        )}
                        {a("Chora", () =>
                          router.push(homeLink("tasks", classId)),
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!problems.length && (
                  <tr>
                    <td colSpan={6}>
                      <Empty />
                    </td>
                  </tr>
                )}
              </HomeTable>,
            )}
          </>
        ) : tab === "week" ? (
          <>
            {card("Hafta bo‘yicha davomat", chart("line"))}
            {card(
              "O‘quvchilar × kun",
              <HomeTable
                heat
                headers={[
                  "O‘quvchi",
                  ...d.weekly.map((w) => teacherDate(w.date)),
                ]}
              >
                {students.map((s) => (
                  <tr key={s.id}>
                    <td>{pupil(s)}</td>
                    {d.weekly.map((w) => {
                      const status =
                        s.days.find((x) => x.date === w.date)?.status ||
                        "UNKNOWN";
                      return (
                        <td
                          key={w.date}
                          data-status={status}
                          title={statusName[status]}
                        >
                          {statusMark[status]}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </HomeTable>,
            )}
          </>
        ) : (
          <>
            <TeacherStats
              compact
              items={[
                {
                  label: "Kunlik davomat",
                  value: n(d.daily.rate, "%"),
                  note: d.daily.present + " / " + d.daily.total,
                  tone: "green",
                },
                { label: "Kelmadi", value: d.daily.absent, tone: "red" },
                { label: "Kechikdi", value: d.daily.late, tone: "amber" },
                {
                  label: "Belgilanmagan darslar",
                  value: d.lessons.filter((l) => !l.marked).length,
                },
              ]}
            />
            <div className={p.split}>
              {card(
                "Dars bo‘yicha davomat · " + students.length + " o‘quvchi",
                <>
                  <HomeTable
                    heat
                    headers={[
                      "O‘quvchi",
                      ...d.lessons.map((l) => l.ordinal + "-dars"),
                    ]}
                  >
                    {students.map((s) => (
                      <tr key={s.id}>
                        <td>{pupil(s)}</td>
                        {d.lessons.map((l) => {
                          const status =
                            l.rows.find((r) => r.studentId === s.id)?.status ||
                            "UNKNOWN";
                          return (
                            <td
                              key={l.sourceId}
                              data-status={status}
                              title={l.subject + " · " + statusName[status]}
                            >
                              {statusMark[status]}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </HomeTable>
                  {!d.lessons.length && <Empty>Bu kunda dars yo‘q.</Empty>}
                  <div className={h.legend}>
                    {Object.entries(statusName).map(([k, v]) => (
                      <span key={k}>
                        {statusMark[k]} {v}
                      </span>
                    ))}
                  </div>
                </>,
              )}
              {card(
                "Eslatma",
                <>
                  <p className={p.notice + " " + p.warning}>
                    Davomatni fan o‘qituvchisi belgilaydi. Sinf rahbari sababli
                    yo‘qlikni hujjat bilan rasmiylashtiradi.
                  </p>
                  <p className={p.notice}>
                    Davomat foizi kunning birinchi darsi asosida hisoblanadi.
                    Keyingi darsni qoldirish alohida kuzatiladi.
                  </p>
                  {a(
                    "Sababli deb belgilash",
                    () => setModal({ kind: "excuse" }),
                    true,
                  )}
                </>,
              )}
            </div>
          </>
        )}
      </>
    );
  else if (section === "grades")
    body = (
      <>
        <HomeTabs
          options={[
            ["main", "Fanlar bo‘yicha"],
            ["ledger", "Qaydnoma"],
            ["risk", "Xavf guruhi"],
          ]}
          value={tab}
          change={setTab}
        />
        <div className={p.filters}>
          {period}
          {tab !== "risk" && (
            <select
              aria-label="Fan"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">Fan: hammasi</option>
              {d.subjects.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </div>
        {tab === "risk" ? (
          <>
            <TeacherStats
              compact
              items={[
                { label: "Xavf ostida", value: risk.length, tone: "red" },
                {
                  label: "Ball past (<65%)",
                  value: students.filter(
                    (s) => s.average != null && s.average < 65,
                  ).length,
                  tone: "red",
                },
                {
                  label: "Davomat past (<90%)",
                  value: students.filter(
                    (s) => s.attendance != null && s.attendance < 90,
                  ).length,
                  tone: "amber",
                },
              ]}
            />
            {card(
              "Xavf guruhidagi o‘quvchilar",
              <HomeTable
                headers={[
                  "O‘quvchi",
                  "O‘rtacha",
                  "Davomat",
                  "Jarima",
                  "Sabablar",
                  "Reja",
                  "Amal",
                ]}
              >
                {risk.map((s) => (
                  <tr key={s.id}>
                    <td>{pupil(s)}</td>
                    <td className={p.red}>{n(s.average, "%")}</td>
                    <td>{n(s.attendance, "%")}</td>
                    <td>−{s.penalty}</td>
                    <td>
                      {s.average != null && s.average < 65 && (
                        <HomeBadge tone="red">Ball past</HomeBadge>
                      )}{" "}
                      {s.attendance != null && s.attendance < 90 && (
                        <HomeBadge tone="amber">Davomat past</HomeBadge>
                      )}
                    </td>
                    <td>
                      {d.notes.find(
                        (e) => e.studentId === s.id && e.kind === "PLAN",
                      )?.text || "Reja kerak"}
                    </td>
                    <td>
                      <div className={p.actions}>
                        {a("Ota-onaga xabar", () => message(s, "GRADES"))}
                        {a("Reja", () =>
                          setModal({
                            kind: "note",
                            studentId: s.id,
                            entryKind: "PLAN",
                          }),
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!risk.length && (
                  <tr>
                    <td colSpan={7}>
                      <Empty>Xavf guruhida o‘quvchi yo‘q.</Empty>
                    </td>
                  </tr>
                )}
              </HomeTable>,
            )}
          </>
        ) : (
          <>
            <TeacherStats
              compact
              items={[
                {
                  label: "Sinf o‘rtachasi",
                  value: n(d.average, "%"),
                  note: "Maktab: " + n(d.schoolAverage, "%"),
                  tone: "green",
                },
                {
                  label: "Eng yuqori fan",
                  value:
                    d.subjects
                      .filter((s) => s.average != null)
                      .sort((a, b) => b.average! - a.average!)[0]?.name || "—",
                },
                {
                  label: "Eng past fan",
                  value:
                    d.subjects
                      .filter((s) => s.average != null)
                      .sort((a, b) => a.average! - b.average!)[0]?.name || "—",
                  tone: "amber",
                },
                { label: "Xavf ostida", value: risk.length, tone: "red" },
              ]}
            />
            {card(
              tab === "ledger" ? "Sinf qaydnomasi" : "O‘quvchi × fan",
              <>
                <HomeTable
                  heat={tab === "main"}
                  headers={[
                    "O‘quvchi",
                    ...shownSubjects.map((s) => s.name),
                    "O‘rtacha",
                  ]}
                >
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td>{pupil(s)}</td>
                      {shownSubjects.map((v) => (
                        <td
                          key={v.id}
                          style={
                            tab === "main"
                              ? {
                                  background:
                                    s.grades[v.id] == null
                                      ? "#f3f5fa"
                                      : s.grades[v.id]! < 65
                                        ? "#fbd4d4"
                                        : s.grades[v.id]! < 75
                                          ? "#fff0d4"
                                          : "#c6e9d7",
                                }
                              : undefined
                          }
                        >
                          {n(s.grades[v.id])}
                        </td>
                      ))}
                      <td>{n(s.average, "%")}</td>
                    </tr>
                  ))}
                  <tr>
                    <td>Sinf o‘rtachasi</td>
                    {shownSubjects.map((s) => (
                      <td key={s.id}>{n(s.average)}</td>
                    ))}
                    <td>{n(d.average, "%")}</td>
                  </tr>
                </HomeTable>
                <p className={p.readonly}>
                  100 ballik shkala. Yakunlangan choraklarda tasdiqlangan
                  natija, joriy davrda kiritilgan baholar o‘rtachasi
                  ko‘rsatiladi.
                </p>
              </>,
            )}
          </>
        )}
      </>
    );
  else if (section === "discipline")
    body = (
      <>
        <HomeTabs
          options={[
            ["main", "Takliflar " + pending],
            ["records", "Sinf yozuvlari"],
            ["appeals", "E’tirozlar " + appeals.length],
            ["awards", "Taqdirlash"],
          ]}
          value={tab}
          change={setTab}
        />
        <div className={p.filters}>{period}</div>
        {tab === "main" ? (
          <>
            <TeacherStats
              compact
              items={[
                { label: "Kutilmoqda", value: pending, tone: "amber" },
                {
                  label: "Tasdiqlangan yozuvlar",
                  value:
                    disc?.records.filter(
                      (r) => r.status === "APPROVED" && !r.voidedAt,
                    ).length || 0,
                },
                {
                  label: "Zavuch ko‘radigan e’tirozlar",
                  value: appeals.length,
                  tone: "red",
                },
              ]}
            />
            {card(
              "Tizim taklifi",
              <>
                {proposals}
                <p className={h.success}>
                  Tizim taklif qiladi, siz tekshirib tasdiqlaysiz. Qo‘shimcha
                  tasdiq talab qiladigan mezonlar zavuchga yuboriladi.
                </p>
              </>,
            )}
          </>
        ) : tab === "records" ? (
          <>
            <TeacherStats
              compact
              items={[
                {
                  label: "Sinf balansi",
                  value: disc?.summary.net || 0,
                  tone: "green",
                },
                {
                  label: "Rag‘bat",
                  value: disc?.summary.reward || 0,
                  tone: "green",
                },
                {
                  label: "Jarima",
                  value: disc?.summary.penalty || 0,
                  tone: "red",
                },
              ]}
            />
            {card(
              "Sinf yozuvlari",
              <HomeTable
                headers={[
                  "Kod",
                  "Sana",
                  "O‘quvchi",
                  "Mezon",
                  "Ball",
                  "Kim berdi",
                  "Holat",
                ]}
              >
                {disc?.records.map((r) => (
                  <tr key={r.id}>
                    <td>{r.code}</td>
                    <td>{teacherDate(r.eventDate)}</td>
                    <td>{r.studentName}</td>
                    <td>
                      {r.criterionName}
                      <small>{r.note}</small>
                    </td>
                    <td className={r.kind === "REWARD" ? p.green : p.red}>
                      {r.kind === "REWARD" ? "+" : "−"}
                      {r.points}
                    </td>
                    <td>{r.teacherName}</td>
                    <td>
                      <HomeBadge
                        tone={r.status === "APPROVED" ? "green" : undefined}
                      >
                        {r.voidedAt
                          ? "Bekor qilingan"
                          : disciplineStatus[r.status]}
                      </HomeBadge>
                    </td>
                  </tr>
                ))}
                {!disc?.records.length && (
                  <tr>
                    <td colSpan={7}>
                      <Empty />
                    </td>
                  </tr>
                )}
              </HomeTable>,
            )}
          </>
        ) : tab === "appeals" ? (
          <>
            <TeacherStats
              compact
              items={[
                { label: "E’tirozlar", value: appeals.length, tone: "amber" },
                { label: "Ko‘rib chiqadi", value: "Zavuch" },
              ]}
            />
            {card(
              "Ota-ona e’tirozlari",
              <>
                <HomeTable
                  headers={[
                    "O‘quvchi",
                    "Yozuv",
                    "Ota-ona izohi",
                    "Holat",
                    "Amal",
                  ]}
                >
                  {appeals.map((r) => (
                    <tr key={r.id}>
                      <td>{r.studentName}</td>
                      <td>
                        {r.code} · {r.criterionName} (−{r.points})
                      </td>
                      <td>
                        {r.appeal?.body || "—"}
                        {d.notes
                          .filter(
                            (e) => e.sourceId === r.id && e.kind === "APPEAL",
                          )
                          .map((e) => (
                            <p className={p.notice} key={e.id}>
                              {e.text}
                              <small>{teacherDate(e.createdAt)}</small>
                            </p>
                          ))}
                      </td>
                      <td>
                        <HomeBadge>Zavuch ko‘radi</HomeBadge>
                      </td>
                      <td>
                        <div className={p.actions}>
                          {a("Izoh qo‘shish", () =>
                            setModal({
                              kind: "note",
                              studentId: r.studentId,
                              entryKind: "APPEAL",
                              sourceId: r.id,
                            }),
                          )}
                          {a("Sababli qilish", () =>
                            setModal({
                              kind: "excuse",
                              studentId: r.studentId,
                            }),
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!appeals.length && (
                    <tr>
                      <td colSpan={5}>
                        <Empty />
                      </td>
                    </tr>
                  )}
                </HomeTable>
                <p className={p.readonly}>
                  Yakuniy qarorni zavuch qabul qiladi. Siz o‘z izohingizni
                  qo‘shishingiz mumkin.
                </p>
              </>,
            )}
          </>
        ) : (
          <>
            <TeacherStats
              compact
              items={(disc?.config.awards || []).map((a) => ({
                label: a.name,
                value: students.filter((s) => s.reward >= a.threshold).length,
                note: a.threshold + "+ ball",
              }))}
            />
            <div className={p.grid}>
              {card(
                "Darajaga yaqinlashayotganlar",
                <>
                  {students
                    .filter((s) =>
                      disc?.config.awards.some(
                        (a) => s.reward < a.threshold && s.reward > 0,
                      ),
                    )
                    .map((s) => {
                      const next = disc!.config.awards
                        .filter((a) => s.reward < a.threshold)
                        .sort((a, b) => a.threshold - b.threshold)[0];
                      return (
                        <div key={s.id} className={p.kv}>
                          <span>
                            {pupil(s)}
                            <small>{next?.name}</small>
                          </span>
                          <span>
                            {s.reward} / {next?.threshold}
                          </span>
                        </div>
                      );
                    })}
                </>,
              )}
              {card(
                "Taqdirlash ro‘yxati",
                <>
                  <p className={h.success}>
                    Taqdirlashni direktor tasdiqlaydi. Sinf rahbari taklifni
                    yuboradi.
                  </p>
                  {disc?.tasks
                    .filter((t) => t.kind === "AWARD" && t.status !== "REVOKED")
                    .map((t) => (
                      <div key={t.id} className={p.kv}>
                        <span>
                          {recordName(t.studentId)}
                          <small>{t.title}</small>
                        </span>
                        {t.status === "OPEN" ? (
                          a("Taklif qilish", () =>
                            run(async () => {
                              await api(
                                "/discipline/tasks/" + t.id,
                                teacherPost({
                                  version: t.version,
                                  status: "PROPOSED",
                                  reason:
                                    "Sinf rahbari chorak taqdirlashiga taklif qildi.",
                                }),
                              );
                              done("Taqdirlash taklifi direktorga yuborildi.");
                            }),
                          )
                        ) : (
                          <HomeBadge>{disciplineStatus[t.status]}</HomeBadge>
                        )}
                      </div>
                    ))}
                  {!disc?.tasks.some(
                    (t) => t.kind === "AWARD" && t.status !== "REVOKED",
                  ) && (
                    <Empty>Taqdirlash chegarasiga yetgan o‘quvchi yo‘q.</Empty>
                  )}
                  {a(
                    "Sertifikatlar (chorak oxirida)",
                    () =>
                      run(() =>
                        disciplineDownload(
                          "/homeroom/export?" +
                            new URLSearchParams({
                              classId,
                              section: "certificates",
                              format: "pdf",
                              termId: d.termId || "",
                            }),
                          "sinf-sertifikatlari.pdf",
                        ),
                      ),
                    false,
                    !d.canCertificates,
                  )}
                </>,
              )}
            </div>
          </>
        )}
      </>
    );
  else if (section === "parents")
    body = (
      <>
        <HomeTabs
          options={[
            ["main", "Ota-onalar " + uniqueParents.length],
            ["messages", "Xabarlar"],
            ["activity", "Kabinet faolligi"],
          ]}
          value={tab}
          change={setTab}
        />
        {tab === "main" ? (
          <>
            <p className={p.notice}>
              Telefon raqami niqoblangan. “Ko‘rsatish” sabab so‘raydi va
              jurnalga yoziladi. Ota-ona javob yoza olmaydi.
            </p>
            <div className={p.filters}>
              <select
                aria-label="Kabinet holati"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">Kabinet: hammasi</option>
                <option value="active">Kirgan</option>
                <option value="inactive">Kirmagan</option>
              </select>
              <input
                aria-label="Ota-onani qidirish"
                placeholder="Ota-ona yoki farzand…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {card(
              cl + " ota-onalari",
              <HomeTable
                headers={["Ota-ona", "Farzand", "Telefon", "Kabinet", "Amal"]}
              >
                {d.parents
                  .filter(
                    (g) =>
                      (g.name + " " + recordName(g.studentId))
                        .toLocaleLowerCase()
                        .includes(search.toLocaleLowerCase()) &&
                      (!filter || (filter === "active" ? g.active : !g.active)),
                  )
                  .map((g) => (
                    <tr key={g.id + g.studentId}>
                      <td>
                        {g.name}
                        <small>{g.relationship}</small>
                      </td>
                      <td>{recordName(g.studentId)}</td>
                      <td>{phone(g)}</td>
                      <td>
                        <HomeBadge
                          tone={g.active && !g.blocked ? "green" : "amber"}
                        >
                          {g.blocked
                            ? "Bloklangan"
                            : g.active
                              ? "Kirgan"
                              : "Kirmagan"}
                        </HomeBadge>
                      </td>
                      <td>
                        <div className={p.actions}>
                          {a("Xabar", () =>
                            message(students.find((s) => s.id === g.studentId)),
                          )}
                          {a("Karta", () =>
                            setModal({
                              kind: "student",
                              studentId: g.studentId,
                            }),
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </HomeTable>,
            )}
          </>
        ) : tab === "messages" ? (
          <>
            <p className={p.notice + " " + p.warning}>
              Telegram bot ulanmagan. Xabarlar kabinet va sozlangan bo‘lsa SMS
              orqali yetkaziladi.
            </p>
            {card(
              "Sinfga yuborilgan xabarlar",
              <HomeTable
                headers={[
                  "Sana",
                  "Toifa",
                  "Xabar",
                  "Kimga",
                  "Yetkazish",
                  "O‘qilgan",
                ]}
              >
                {d.messages.map((m) => (
                  <tr key={m.id}>
                    <td>{teacherDate(m.publishAt)}</td>
                    <td>
                      <HomeBadge>
                        {(
                          {
                            GENERAL: "Umumiy",
                            ATTENDANCE: "Davomat",
                            GRADES: "Baho",
                            DISCIPLINE: "Intizom",
                          } as Record<string, string>
                        )[m.category] || m.category}
                      </HomeBadge>
                    </td>
                    <td>{m.title}</td>
                    <td>{m.recipients} ota-ona</td>
                    <td>
                      {m.delivered} / {m.recipients}
                    </td>
                    <td>
                      {m.read} / {m.recipients}
                    </td>
                  </tr>
                ))}
                {!d.messages.length && (
                  <tr>
                    <td colSpan={6}>
                      <Empty>Bu sinfga yuborilgan xabar yo‘q.</Empty>
                    </td>
                  </tr>
                )}
              </HomeTable>,
            )}
          </>
        ) : (
          <>
            <TeacherStats
              compact
              items={[
                {
                  label: "Kabinetga kirgan",
                  value: n(
                    uniqueParents.length
                      ? (activeParents.length / uniqueParents.length) * 100
                      : null,
                    "%",
                  ),
                  note: activeParents.length + " / " + uniqueParents.length,
                  tone: "green",
                },
                {
                  label: "Kirmagan / bloklangan",
                  value: uniqueParents.length - activeParents.length,
                  tone: "amber",
                },
                {
                  label: "Telefonsiz",
                  value: uniqueParents.filter((g) => !g.hasPhone).length,
                  tone: "red",
                },
              ]}
            />
            <div className={p.grid}>
              {card(
                "Kabinet faolligi",
                <div
                  className={p.donut}
                  style={{
                    background: `conic-gradient(#69c49b ${uniqueParents.length ? (activeParents.length / uniqueParents.length) * 100 : 0}%,#eb7562 0)`,
                  }}
                >
                  <strong>
                    {n(
                      uniqueParents.length
                        ? (activeParents.length / uniqueParents.length) * 100
                        : null,
                      "%",
                    )}
                  </strong>
                </div>,
              )}
              {card(
                "Kirmagan ota-onalar",
                <HomeTable headers={["Ota-ona", "Farzand", "Amal"]}>
                  {uniqueParents
                    .filter((g) => !g.active || g.blocked)
                    .map((g) => (
                      <tr key={g.id}>
                        <td>{g.name}</td>
                        <td>{recordName(g.studentId)}</td>
                        <td>
                          {a("Eslatma", () =>
                            message(students.find((s) => s.id === g.studentId)),
                          )}
                        </td>
                      </tr>
                    ))}
                  {uniqueParents.every((g) => g.active && !g.blocked) && (
                    <tr>
                      <td colSpan={3}>
                        <Empty>Hamma ota-ona kabinetga kirgan.</Empty>
                      </td>
                    </tr>
                  )}
                </HomeTable>,
              )}
            </div>
          </>
        )}
      </>
    );
  else
    body = (
      <>
        <HomeTabs
          options={[
            ["main", "Faol " + open.length],
            [
              "done",
              "Bajarilgan " + tasks.filter((t) => t.status === "DONE").length,
            ],
            ["history", "Tarix"],
          ]}
          value={tab}
          change={setTab}
        />
        <TeacherStats
          compact
          items={[
            { label: "Faol vazifalar", value: open.length, tone: "amber" },
            {
              label: "Muddati yaqin",
              value: open.filter(
                (t) =>
                  t.dueAt && Date.parse(t.dueAt) <= Date.now() + 3 * 86400000,
              ).length,
              tone: "red",
            },
            {
              label: "Shu chorak bajarilgan",
              value: tasks.filter((t) => t.status === "DONE").length,
            },
          ]}
        />
        {taskCards(
          tab === "main"
            ? open
            : tab === "done"
              ? tasks.filter((t) => t.status === "DONE")
              : tasks,
        )}
        <p className={p.readonly}>
          Jarima chegarasiga yetganda vazifani tizim yaratadi. Yangi vazifalar
          uchun muddat 7 kun; eski vazifada muddat belgilanmagan bo‘lishi
          mumkin.
        </p>
      </>
    );
  const title =
    section === "home"
      ? "Xayrli kun, " + name
      : section === "panel" || section === "students"
        ? cl + " sinf paneli"
        : homeSections.find(([id]) => id === section)?.[1] || "Mening sinfim";
  return (
    <div className={p.page + " " + h.workspace}>
      <TeacherHeading
        title={title}
        description={
          cl +
          " · " +
          students.length +
          " o‘quvchi · " +
          (section === "home" ? teacherDate(d.date) : "Sinf rahbari: " + name)
        }
        actions={
          <>
            {section !== "home" && (
              <>
                {a(
                  "↓ Excel",
                  () =>
                    run(() =>
                      disciplineDownload(
                        "/homeroom/export?" +
                          new URLSearchParams({
                            classId,
                            section,
                            format: "xlsx",
                            ...(termId ? { termId } : {}),
                            ...(date ? { date } : {}),
                          }),
                        "mening-sinfim.xlsx",
                      ),
                    ),
                  false,
                  !d.canExport,
                )}
                {a(
                  "↓ PDF",
                  () =>
                    run(() =>
                      disciplineDownload(
                        "/homeroom/export?" +
                          new URLSearchParams({
                            classId,
                            section,
                            format: "pdf",
                            ...(termId ? { termId } : {}),
                            ...(date ? { date } : {}),
                          }),
                        "mening-sinfim.pdf",
                      ),
                    ),
                  false,
                  !d.canExport,
                )}
              </>
            )}
            {section === "home" ? (
              <Link className={p.button} href={homeLink("panel", classId)}>
                Sinf paneli
              </Link>
            ) : null}
            {section === "parents" ? (
              a("+ Sinfga xabar", () => message(), true)
            ) : section === "attendance" ? (
              a(
                "Sababli deb belgilash",
                () => setModal({ kind: "excuse" }),
                true,
              )
            ) : section === "discipline" ? (
              <>
                {a("+ Rag‘bat", () =>
                  setModal({ kind: "give", pointKind: "REWARD" }),
                )}
                {a("− Jarima", () =>
                  setModal({ kind: "give", pointKind: "PENALTY" }),
                )}
              </>
            ) : null}
          </>
        }
      />
      {meta.classes.length > 1 && (
        <div className={p.filters}>
          <label>
            Sinf{" "}
            <select
              aria-label="Mening sinfim"
              value={classId}
              onChange={(e) => {
                setTerm("");
                setDate("");
                router.replace(
                  section === "home"
                    ? "/dashboard?classId=" + e.target.value
                    : homeLink(section, e.target.value),
                );
              }}
            >
              {meta.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {error && (
        <p role="alert" className={p.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={h.success}>
          {notice}
        </p>
      )}
      {body}
      {modal && (
        <HomeModals
          key={modal.kind + ("studentId" in modal ? modal.studentId : "")}
          modal={modal}
          data={d}
          close={() => setModal(null)}
          saved={done}
          open={setModal}
        />
      )}
    </div>
  );
}
