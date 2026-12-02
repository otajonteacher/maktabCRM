"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardList,
  Download,
  GraduationCap,
  Home,
  LockKeyhole,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { staffDownload } from "@/lib/staff-directory";
import { today } from "@/lib/students";
import type { ExamAttempt } from "@/lib/exams";
import { OnlineExam } from "./exam-attempt";
import { Modal } from "./bulletin-parts";
import s from "./student-workspace.module.css";

const menu = [
  ["home", "Bosh sahifa", Home],
  ["schedule", "Dars jadvali", CalendarDays],
  ["grades", "Baholar", ChartNoAxesCombined],
  ["attendance", "Davomat", ClipboardList],
  ["discipline", "Intizom", Award],
  ["exams", "Imtihonlar", BookOpen],
  ["messages", "Xabarlar", Bell],
  ["profile", "Profil", UserRound],
] as const;
export type StudentSection = (typeof menu)[number][0];
const base = "/student-portal/";
const format = (value: number | null | undefined) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 1 }).format(
        value,
      );
const percent = (v: number | null | undefined) =>
  v == null ? "—" : format(v) + "%";
const dateLabel = (date: string) =>
  new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
const longToday = (date: string) =>
  new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));
const datetime = (date: string) =>
  new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(date));
const clock = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
const moment = () => {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .split(":")
    .map(Number);
  return h * 60 + m;
};
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Amal bajarilmadi.";
const post = (data: unknown) => ({
  method: "POST",
  body: JSON.stringify(data),
});
const attendanceNames: Record<string, string> = {
  PRESENT: "Keldi",
  LATE: "Kechikdi",
  ABSENT: "Kelmadi",
  EXCUSED: "Sababli",
  UNKNOWN: "Belgilanmagan",
};
const statusNames: Record<string, string> = {
  ACTIVE: "Faol",
  PROBATION: "Sinovda",
  READY: "Qabulga tayyor",
  PAUSED: "Vaqtincha to‘xtatilgan",
  PENDING: "Kutilmoqda",
  APPROVED: "Tasdiqlangan",
  REVIEW: "Ko‘rib chiqilmoqda",
  VOIDED: "Bekor qilingan",
  REJECTED: "Rad etilgan",
  PLANNED: "Rejalashtirilgan",
  GRADING: "Baholanmoqda",
  PUBLISHED: "E’lon qilingan",
};
const roleNames: Record<string, string> = {
  DIRECTOR: "Direktor",
  TEACHER: "O‘qituvchi",
  ASSISTANT: "Maktab xodimi",
  ACCOUNTANT: "Buxgalter",
};
const relationships: Record<string, string> = {
  MOTHER: "Ona",
  FATHER: "Ota",
  GUARDIAN: "Vasiy",
  OTHER: "Boshqa",
};
const activityNames: Record<string, string> = {
  LOGIN: "Tizimga kirish",
  LOGIN_DENIED: "Kirish rad etildi",
  LOGOUT: "Tizimdan chiqish",
  USER_PASSWORD_CHANGED: "Parol yangilandi",
  OWN_SESSION_REVOKED: "Qurilmadagi sessiya tugatildi",
  DISCIPLINE_APPEALED: "E’tiroz yuborildi",
  STUDENT_GRADES_EXPORTED: "Chorak natijalari yuklandi",
};

type Subject = {
  subjectId: string;
  subject: string;
  average: number | null;
  final: number | null;
  dailyAverage: number | null;
  count: number;
  finalState: string;
};
type Lesson = {
  id: string;
  date: string;
  subjectName: string;
  subjectId: string;
  teacherName: string;
  ordinal: number;
  homework: string;
  topic: string;
};
type Mark = Lesson & {
  score: number | null;
  status: string;
  comment: string;
  assessment: string | null;
};
type GradeSummary = {
  average: number | null;
  rows: Subject[];
  target: number | null;
  termId: string | null;
  marks: Mark[];
  homework: Lesson[];
};
type GradesData = GradeSummary & { terms: { id: string; name: string }[] };
type SessionLesson = {
  id: string;
  date: string;
  subject: string;
  room: string | null;
  teacher: string;
  slot: { ordinal: number; startMinute: number; endMinute: number };
  substitution: boolean;
  cancelled: boolean;
  topic: string;
};
type Schedule = { items: SessionLesson[] };
type Day = {
  date: string;
  status: string;
  late: boolean;
  eligible: boolean;
  lessons: { ordinal: number; status: string; subject: string }[];
};
type Attendance = {
  days: Day[];
  rate: number | null;
  absent: number;
  excused: number;
  late: number;
};
type RecordRow = {
  id: string;
  criterionName: string;
  teacherName: string;
  eventDate: string;
  kind: string;
  points: number;
  status: string;
  version: number;
  canAppeal: boolean;
  appealUntil: string | null;
  appealed: boolean;
};
type Discipline = {
  summary: { net: number; reward: number; penalty: number; annual: number };
  awards: { name: string; threshold: number }[];
  items: RecordRow[];
  page: number;
  pages: number;
};
type AlertMessage = {
  receiptId: string;
  kind: string;
  title: string;
  body: string;
  publishAt: string;
  readAt: string | null;
  mandatory: boolean;
  requireAck: boolean;
  acknowledgedAt: string | null;
};
type Inbox = { items: AlertMessage[]; unread: number; hasNext: boolean };
type HomeData = {
  school: {
    name: string;
    shortName: string;
    slogan: string;
    color: string;
    version: number;
    hasSquare: boolean;
  };
  student: { id: string; firstName: string; classCode: string | null };
  today: string;
  grades: GradeSummary | null;
  schedule: Schedule | null;
  attendance: Attendance | null;
  discipline: Discipline | null;
};

function useResource<T>(path: string | null) {
  const [state, setState] = useState<{
      path: string | null;
      data: T | null;
      error: string;
    }>({ path: null, data: null, error: "" }),
    [revision, reload] = useState(0);
  useEffect(() => {
    if (!path) return;
    const c = new AbortController();
    api<T>(path, { signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) setState({ path, data, error: "" });
      })
      .catch((error) => {
        if (!c.signal.aborted)
          setState({ path, data: null, error: errorText(error) });
      });
    return () => c.abort();
  }, [path, revision]);
  return {
    data: state.path === path ? state.data : null,
    error: state.path === path ? state.error : "",
    reload: () => reload((v) => v + 1),
  };
}
function Card({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2>{title}</h2>
        {detail && <small>{detail}</small>}
      </div>
      {children}
    </section>
  );
}
function Empty({
  children = "Hozircha ma’lumot yo‘q.",
}: {
  children?: ReactNode;
}) {
  return <p className={s.empty}>{children}</p>;
}
function ErrorLine({ text }: { text: string }) {
  return text ? (
    <p className={s.error} role="alert">
      {text}
    </p>
  ) : null;
}
function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "gold" | "red";
}) {
  return (
    <span className={s.badge} data-tone={tone}>
      {children}
    </span>
  );
}
function Stat({
  label,
  value,
  note,
  tone = "green",
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "green" | "gold" | "neutral";
}) {
  return (
    <div className={s.stat} data-tone={tone}>
      <small>{label}</small>
      <strong>{value}</strong>
      {note && <Badge tone={tone}>{note}</Badge>}
    </div>
  );
}
function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <nav className={s.tabs}>
      {items.map(([key, title]) => (
        <button
          type="button"
          key={key}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
        >
          {title}
        </button>
      ))}
    </nav>
  );
}
function Pager({
  page,
  hasNext,
  onChange,
}: {
  page: number;
  hasNext: boolean;
  onChange: (p: number) => void;
}) {
  return (
    <div className={s.pager}>
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Oldingi
      </button>
      <span>{page}-sahifa</span>
      <button
        type="button"
        disabled={!hasNext}
        onClick={() => onChange(page + 1)}
      >
        Keyingi
      </button>
    </div>
  );
}
function ScheduleTable({
  rows,
  date,
  minute,
}: {
  rows: SessionLesson[];
  date: string;
  minute: number;
}) {
  const list = rows
    .filter((x) => x.date === date)
    .sort((a, b) => a.slot.startMinute - b.slot.startMinute);
  const next =
    date === today()
      ? list.find((x) => !x.cancelled && x.slot.startMinute > minute)
      : undefined;
  if (!list.length) return <Empty>Bu kunga dars belgilanmagan.</Empty>;
  return (
    <div className={s.tableWrap}>
      <table>
        <thead>
          <tr>
            <th>Dars</th>
            <th>Fan</th>
            <th>Xona</th>
            <th>O‘qituvchi</th>
            <th>Holat</th>
          </tr>
        </thead>
        <tbody>
          {list.map((l) => {
            const done =
              date < today() ||
              (date === today() && l.slot.endMinute <= minute);
            return (
              <tr key={l.id}>
                <td>
                  <strong>{l.slot.ordinal}-dars</strong>
                  <small>{clock(l.slot.startMinute)}</small>
                </td>
                <td>
                  <strong>{l.subject}</strong>
                  {l.substitution && <Badge tone="gold">Zamena</Badge>}
                </td>
                <td>{l.room ?? "—"}</td>
                <td>{l.teacher}</td>
                <td>
                  <Badge
                    tone={
                      l.cancelled
                        ? "red"
                        : done
                          ? "green"
                          : l.id === next?.id
                            ? "gold"
                            : "neutral"
                    }
                  >
                    {l.cancelled
                      ? "Bekor qilindi"
                      : done
                        ? "O‘tdi"
                        : l.id === next?.id
                          ? "Keyingi"
                          : date === today() && l.slot.startMinute <= minute
                            ? "Davom etmoqda"
                            : "Kutilmoqda"}
                  </Badge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
function Homework({
  items,
  student,
  full = false,
}: {
  items: Lesson[];
  student: string;
  full?: boolean;
}) {
  const store = "maktab:student-homework:v1:" + student;
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(store) ?? "[]");
      setDone(
        new Set(
          Array.isArray(value)
            ? value
                .filter((id): id is string => typeof id === "string")
                .slice(0, 1000)
            : [],
        ),
      );
    } catch {
      setDone(new Set());
    }
  }, [store]);
  function toggle(id: string) {
    const start = new Set(done);
    if (start.has(id)) start.delete(id);
    else start.add(id);
    setDone(start);
    try {
      localStorage.setItem(store, JSON.stringify([...start].slice(-1000)));
    } catch {}
  }
  const shown = full ? items : items.slice(0, 4);
  return shown.length ? (
    <ul className={s.list}>
      {shown.map((l) => (
        <li key={l.id}>
          <div>
            <strong>{l.subjectName}</strong>
            <p>{l.homework}</p>
          </div>
          {full ? (
            <label className={s.inline}>
              <input
                type="checkbox"
                checked={done.has(l.id)}
                onChange={() => toggle(l.id)}
              />
              Bajardim
            </label>
          ) : (
            <Badge>{l.date.slice(5).split("-").reverse().join(".")}</Badge>
          )}
        </li>
      ))}
    </ul>
  ) : (
    <Empty>Uy vazifalari hali yozilmagan.</Empty>
  );
}
function SubjectBars({
  rows,
  onSelect,
}: {
  rows: Subject[];
  onSelect?: (id: string) => void;
}) {
  const scored = rows.filter(
    (r) => (r.final ?? r.average ?? r.dailyAverage) != null,
  );
  return scored.length ? (
    <div className={s.bars}>
      {scored.map((r) => (
        <div key={r.subjectId} className={s.bar}>
          {onSelect ? (
            <button
              type="button"
              className={s.textBtn}
              onClick={() => onSelect(r.subjectId)}
            >
              {r.subject}
            </button>
          ) : (
            <span>{r.subject}</span>
          )}
          <progress
            max={100}
            value={r.final ?? r.average ?? r.dailyAverage ?? 0}
            aria-label={r.subject}
          />
          <strong>{percent(r.final ?? r.average ?? r.dailyAverage)}</strong>
        </div>
      ))}
    </div>
  ) : (
    <Empty>Baholangan fanlar hali yo‘q.</Empty>
  );
}
function GradeLine({ marks }: { marks: Mark[] }) {
  const grouped = new Map<string, { sum: number; count: number }>();
  for (const m of marks)
    if (m.status === "SCORED" && m.score != null) {
      const key = m.date.slice(0, 10),
        v = grouped.get(key) ?? { sum: 0, count: 0 };
      v.sum += m.score;
      v.count += 1;
      grouped.set(key, v);
    }
  const values = [...grouped]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-20)
    .map(([key, v]) => ({
      day: key.slice(5).split("-").reverse().join("."),
      ball: Math.round((v.sum / v.count) * 10) / 10,
    }));
  if (!values.length)
    return <Empty>Dinamikani hisoblash uchun baho yetarli emas.</Empty>;
  return (
    <div className={s.chart}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={values}
          margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke="#e8edf5" />
          <XAxis
            dataKey="day"
            tick={{ fontSize: 10 }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={[0, 100]}
            width={31}
            tick={{ fontSize: 10 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip formatter={(v) => [format(Number(v)), "Ball"]} />
          <Line
            type="monotone"
            dataKey="ball"
            stroke="#156246"
            strokeWidth={2}
            dot={{ r: 3, fill: "white", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
function Goal({
  summary,
  refresh,
  editable = false,
}: {
  summary: GradeSummary | null;
  refresh: () => void;
  editable?: boolean;
}) {
  const [input, setInput] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!summary?.termId || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        base + "goal",
        post({
          termId: summary.termId,
          target: Number(input || summary.target || 95),
        }),
      );
      setInput("");
      refresh();
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Maqsadim">
      <p className={s.muted}>
        Chorak maqsadi{" "}
        {summary?.target ? percent(summary.target) : "belgilanmagan"}
      </p>
      {summary?.target != null && (
        <>
          <div className={s.between}>
            <strong>
              {(summary.average ?? 0) >= summary.target
                ? "Erishdingiz"
                : "Joriy natija"}
            </strong>
            <Badge tone="green">{percent(summary.average)}</Badge>
          </div>
          <progress
            className={s.wideProgress}
            max={100}
            value={Math.min(
              100,
              ((summary.average ?? 0) / summary.target) * 100,
            )}
            aria-label="Chorak maqsadi bajarilishi"
          />
        </>
      )}
      {editable && summary?.termId ? (
        <form className={s.inline} onSubmit={save}>
          <label className={s.sr}>Chorak maqsadi</label>
          <input
            aria-label="Chorak maqsadi"
            type="number"
            min={1}
            max={100}
            required
            value={input || String(summary.target ?? 95)}
            onChange={(e) => setInput(e.target.value)}
          />
          <button disabled={busy} type="submit">
            Saqlash
          </button>
        </form>
      ) : (
        <Link href="/dashboard/student/grades">Maqsadni sozlash</Link>
      )}
      <p className={s.private}>
        <LockKeyhole size={13} /> Maqsad faqat sizga ko‘rinadi.
      </p>
      <ErrorLine text={error} />
    </Card>
  );
}
function HomeContent({
  data,
  minute,
  refresh,
}: {
  data: HomeData;
  minute: number;
  refresh: () => void;
}) {
  const g = data.grades,
    d = data.discipline,
    a = data.attendance,
    rows = data.schedule?.items ?? [];
  const next = rows
    .filter(
      (l) =>
        l.date === data.today && !l.cancelled && l.slot.startMinute > minute,
    )
    .sort((x, y) => x.slot.startMinute - y.slot.startMinute)[0];
  const award = d?.awards.find((x) => x.threshold > (d?.summary.annual ?? 0));
  const alerts = useResource<Inbox>("/bulletin/inbox?tab=announcements");
  return (
    <>
      <div className={s.stats}>
        <Stat
          label="O‘rtacha ball"
          value={percent(g?.average)}
          note={g?.rows.length ? g.rows.length + " ta fan" : undefined}
        />
        <Stat
          label="Davomat"
          value={percent(a?.rate)}
          note={a ? a.late + " ta kechikish" : undefined}
        />
        <Stat
          label="Intizom balansi"
          value={
            d ? (d.summary.net > 0 ? "+" : "") + format(d.summary.net) : "—"
          }
          note={
            award
              ? award.name +
                "gacha " +
                (award.threshold - d!.summary.annual) +
                " ball"
              : undefined
          }
        />
        <Stat
          label="Keyingi dars"
          tone="gold"
          value={next ? next.slot.ordinal + "-dars " + next.subject : "—"}
          note={
            next
              ? next.slot.startMinute -
                minute +
                " daqiqa · " +
                clock(next.slot.startMinute) +
                (next.room ? " · xona " + next.room : "")
              : undefined
          }
        />
      </div>
      <div className={s.homeMain}>
        <Card
          title="Bugungi jadval"
          detail={data.today.slice(5).split("-").reverse().join(".")}
        >
          <ScheduleTable rows={rows} date={data.today} minute={minute} />
        </Card>
        <div className={s.stack}>
          <Card
            title="Uy vazifalari"
            detail={
              <Link href="/dashboard/student/schedule?tab=homework">
                Barchasi
              </Link>
            }
          >
            <Homework items={g?.homework ?? []} student={data.student.id} />
          </Card>
          <Card title="Yangi">
            <ul className={s.list}>
              {g?.marks.slice(0, 2).map((m) => (
                <li key={m.id}>
                  <div>
                    <strong>
                      {m.subjectName}: {format(m.score)} ball
                    </strong>
                    <p>{dateLabel(m.date)}</p>
                  </div>
                  <Badge tone="green">Baho</Badge>
                </li>
              ))}
              {alerts.data?.items.slice(0, 2).map((m) => (
                <li key={m.receiptId}>
                  <div>
                    <Link href="/dashboard/student/messages">{m.title}</Link>
                    <p>{dateLabel(m.publishAt)}</p>
                  </div>
                  <Badge tone="gold">E’lon</Badge>
                </li>
              ))}
            </ul>
            {!g?.marks.length && !alerts.data?.items.length && (
              <Empty>Yangi baho yoki e’lon yo‘q.</Empty>
            )}
          </Card>
        </div>
      </div>
      <div className={s.homeBottom}>
        <Card title="Fanlar bo‘yicha">
          <SubjectBars rows={g?.rows ?? []} />
        </Card>
        <Card title="Baholar dinamikasi" detail="%">
          <GradeLine marks={g?.marks ?? []} />
        </Card>
        <Goal summary={g} refresh={refresh} />
      </div>
    </>
  );
}
function SchedulePage({
  home,
  minute,
  initial,
}: {
  home: Identity;
  minute: number;
  initial: boolean;
}) {
  const [tab, setTab] = useState<"table" | "homework">(
      initial ? "homework" : "table",
    ),
    [date, setDate] = useState(home.today);
  const schedule = useResource<Schedule>(
    tab === "table" ? base + "schedule?date=" + date : null,
  );
  const grades = useResource<GradesData>(
    tab === "homework" ? base + "grades" : null,
  );
  return (
    <>
      <Tabs
        items={[
          ["table", "Jadval"],
          ["homework", "Uy vazifalari"],
        ]}
        value={tab}
        onChange={setTab}
      />
      <ErrorLine text={schedule.error || grades.error} />
      {tab === "table" ? (
        <Card
          title="Dars jadvali"
          detail={
            <input
              type="date"
              aria-label="Dars kuni"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
          }
        >
          {schedule.data ? (
            <ScheduleTable
              rows={schedule.data.items}
              date={date}
              minute={minute}
            />
          ) : (
            !schedule.error && <Empty>Jadval yuklanmoqda…</Empty>
          )}
        </Card>
      ) : (
        <Card title="Uy vazifalari">
          <p className={s.muted}>«Bajardim» belgisi shu brauzerda saqlanadi.</p>
          {grades.data ? (
            <Homework
              items={grades.data.homework}
              student={home.student.id}
              full
            />
          ) : (
            !grades.error && <Empty>Uy vazifalari yuklanmoqda…</Empty>
          )}
        </Card>
      )}
    </>
  );
}
function GradesPage() {
  const [term, setTerm] = useState(""),
    [subject, setSubject] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const grades = useResource<GradesData>(
      base + "grades" + (term ? "?termId=" + term : ""),
    ),
    g = grades.data;
  const active = g?.rows.find((x) => x.subjectId === subject);
  const marks = (g?.marks ?? []).filter(
    (x) => !active || x.subjectId === active.subjectId,
  );
  const byTopic = new Map<string, { sum: number; count: number }>();
  for (const m of marks)
    if (m.topic && m.score != null && m.status === "SCORED") {
      const old = byTopic.get(m.topic) ?? { sum: 0, count: 0 };
      old.sum += m.score;
      old.count += 1;
      byTopic.set(m.topic, old);
    }
  const weakest = [...byTopic.entries()].sort(
    (a, b) => a[1].sum / a[1].count - b[1].sum / b[1].count,
  )[0];
  async function download() {
    if (!g?.termId || busy) return;
    setBusy(true);
    setError("");
    try {
      await staffDownload(base + "grades/export", "chorak-natijalari.pdf", {
        termId: g.termId,
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className={s.filters}>
        <label>
          Chorak
          <select
            value={term || g?.termId || ""}
            onChange={(e) => {
              setTerm(e.target.value);
              setSubject("");
            }}
          >
            <option value="" disabled>
              Chorakni tanlang
            </option>
            {g?.terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || !g?.termId}
          onClick={() => void download()}
        >
          <Download size={15} />
          Chorak natijalari PDF
        </button>
      </div>
      <ErrorLine text={error || grades.error} />
      <div className={s.stats}>
        <Stat label="O‘rtacha ball" value={percent(g?.average)} />
        <Stat label="Fanlar" value={g?.rows.length ?? "—"} />
        <Stat
          label="Baholar"
          value={g?.marks.filter((m) => m.status === "SCORED").length ?? "—"}
        />
      </div>
      <div className={s.homeBottom}>
        <Card title="Fanlar bo‘yicha">
          <SubjectBars rows={g?.rows ?? []} onSelect={setSubject} />
        </Card>
        <Card
          title={active ? active.subject + " dinamikasi" : "Baholar dinamikasi"}
          detail={
            active && (
              <button
                type="button"
                className={s.textBtn}
                onClick={() => setSubject("")}
              >
                Barcha fanlar
              </button>
            )
          }
        >
          <GradeLine marks={marks} />
          {active && weakest && (
            <p className={s.muted}>
              Mustahkamlash kerak bo‘lgan mavzu: <strong>{weakest[0]}</strong> ·{" "}
              {format(weakest[1].sum / weakest[1].count)} ball
            </p>
          )}
        </Card>
        <Goal
          key={g?.termId ?? "empty"}
          summary={g}
          refresh={grades.reload}
          editable
        />
      </div>
      <Card title={active ? active.subject + " baholari" : "Chorak baholari"}>
        <div className={s.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>Sana</th>
                <th>Fan</th>
                <th>Mavzu</th>
                <th>Ball</th>
                <th>Izoh</th>
              </tr>
            </thead>
            <tbody>
              {marks
                .slice()
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((m) => (
                  <tr key={m.id}>
                    <td>{dateLabel(m.date)}</td>
                    <td>
                      <strong>{m.subjectName}</strong>
                    </td>
                    <td>{m.topic || m.assessment || "—"}</td>
                    <td>{format(m.score)}</td>
                    <td>{m.comment || "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {!marks.length && <Empty>Chorakda baho topilmadi.</Empty>}
      </Card>
    </>
  );
}
function AttendancePage({ initial }: { initial: string }) {
  const [month, setMonth] = useState(initial.slice(0, 7)),
    [selected, setDay] = useState("");
  const { data, error } = useResource<Attendance>(
    base + "attendance?month=" + month,
  );
  const first = new Date(month + "-01T00:00:00Z"),
    offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const dates = Array.from(
    { length: count },
    (_, n) => month + "-" + String(n + 1).padStart(2, "0"),
  );
  const chosen = data?.days.find((x) => x.date === selected);
  return (
    <>
      <div className={s.stats}>
        <Stat label="Davomat" value={percent(data?.rate)} />
        <Stat label="Kechikish" value={data?.late ?? "—"} tone="gold" />
        <Stat label="Kelmadi" value={data?.absent ?? "—"} tone="neutral" />
        <Stat label="Sababli" value={data?.excused ?? "—"} />
      </div>
      <ErrorLine text={error} />
      <div className={s.homeMain}>
        <Card
          title="Davomat kalendari"
          detail={
            <input
              type="month"
              aria-label="Davomat oyi"
              value={month}
              onChange={(e) => {
                if (e.target.value) {
                  setMonth(e.target.value);
                  setDay("");
                }
              }}
            />
          }
        >
          <div className={s.calendar}>
            {["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"].map((weekday) => (
              <strong key={weekday}>{weekday}</strong>
            ))}
            {Array.from({ length: offset }, (_, n) => (
              <span key={"blank" + n} />
            ))}
            {dates.map((date) => {
              const d = data?.days.find((x) => x.date === date);
              return (
                <button
                  type="button"
                  aria-pressed={date === selected}
                  key={date}
                  aria-label={
                    dateLabel(date) +
                    " · " +
                    attendanceNames[d?.status ?? "UNKNOWN"]
                  }
                  data-state={d?.late ? "LATE" : d?.status}
                  onClick={() => setDay(date)}
                >
                  {Number(date.slice(-2))}
                </button>
              );
            })}
          </div>
          <div className={s.legend}>
            <Badge tone="green">Keldi</Badge>
            <Badge tone="gold">Kechikdi</Badge>
            <Badge tone="red">Kelmadi</Badge>
            <Badge>Sababli</Badge>
          </div>
        </Card>
        <Card title={selected ? dateLabel(selected) : "Kun tafsiloti"}>
          {chosen ? (
            <ul className={s.list}>
              {chosen.lessons.map((l, index) => (
                <li key={index}>
                  <strong>
                    {l.ordinal}-dars · {l.subject}
                  </strong>
                  <Badge>{attendanceNames[l.status] ?? l.status}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              {selected
                ? "Bu kunga davomat kiritilmagan."
                : "Tafsilotni ochish uchun kunni tanlang."}
            </Empty>
          )}
        </Card>
      </div>
    </>
  );
}
function DisciplinePage() {
  const [page, setPage] = useState(1),
    [appeal, setAppeal] = useState<RecordRow | null>(null),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const result = useResource<Discipline>(base + "discipline?page=" + page),
    data = result.data;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!appeal || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(
        "/discipline/records/" + appeal.id + "/appeal",
        post({ version: appeal.version, reason }),
      );
      setAppeal(null);
      setReason("");
      result.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className={s.stats}>
        <Stat label="Intizom balansi" value={format(data?.summary.net)} />
        <Stat label="Rag‘bat" value={format(data?.summary.reward)} />
        <Stat
          label="Jarima"
          value={format(data?.summary.penalty)}
          tone="gold"
        />
      </div>
      <ErrorLine text={result.error} />
      <div className={s.homeMain}>
        <Card title="Intizom yozuvlari">
          <ul className={s.list}>
            {data?.items.map((x) => (
              <li key={x.id}>
                <div>
                  <strong>{x.criterionName}</strong>
                  <p>
                    {dateLabel(x.eventDate)} · {x.teacherName}
                  </p>
                  <small>{statusNames[x.status] ?? x.status}</small>
                </div>
                <div className={s.stack}>
                  <Badge tone={x.kind === "REWARD" ? "green" : "red"}>
                    {x.kind === "REWARD" ? "+" : "−"}
                    {x.points}
                  </Badge>
                  {x.canAppeal && (
                    <button
                      type="button"
                      onClick={() => {
                        setAppeal(x);
                        setReason("");
                        setError("");
                      }}
                    >
                      E’tiroz bildirish
                    </button>
                  )}
                  {x.appealed && <small>E’tiroz yuborilgan</small>}
                </div>
              </li>
            ))}
          </ul>
          {!data?.items.length && <Empty>Intizom yozuvlari yo‘q.</Empty>}
          {(data?.pages ?? 0) > 1 && (
            <Pager
              page={page}
              hasNext={page < (data?.pages ?? 0)}
              onChange={setPage}
            />
          )}
        </Card>
        <Card title="Taqdirlash progressi">
          <ul className={s.list}>
            {data?.awards.map((x) => (
              <li key={x.threshold}>
                <div>
                  <strong>{x.name}</strong>
                  <p>
                    {Math.max(0, data.summary.annual)} / {x.threshold} ball
                  </p>
                  <progress
                    max={x.threshold}
                    value={Math.max(0, data.summary.annual)}
                    aria-label={x.name}
                  />
                </div>
              </li>
            ))}
          </ul>
          {!data?.awards.length && (
            <Empty>Taqdirlash bosqichlari belgilanmagan.</Empty>
          )}
        </Card>
      </div>
      {appeal && (
        <Modal
          title="E’tiroz bildirish"
          onClose={() => {
            if (!busy) setAppeal(null);
          }}
          busy={busy}
        >
          <form className={s.stack} onSubmit={submit}>
            <p>
              {appeal.criterionName}{" "}
              {appeal.appealUntil && "· Muddat " + datetime(appeal.appealUntil)}
            </p>
            <label>
              Izoh
              <textarea
                rows={4}
                required
                minLength={5}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <ErrorLine text={error} />
            <button type="submit" disabled={busy}>
              E’tirozni yuborish
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
type ExamList = {
  items: {
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    status: string;
    kind: string;
    mode: string;
    room: string | null;
    results: { percent: number | null; state: string }[];
  }[];
  hasNext: boolean;
};
function ExamsPage() {
  const [tab, setTab] = useState<"upcoming" | "results">("upcoming"),
    [page, setPage] = useState(1),
    [attempt, setAttempt] = useState<ExamAttempt | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const source = useResource<ExamList>(
    base + "exams?page=" + page + "&view=" + tab,
  );
  async function start(id: string) {
    setBusy(true);
    setError("");
    try {
      setAttempt(await api<ExamAttempt>("/exams/" + id + "/start", post({})));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Tabs
        items={[
          ["upcoming", "Yaqinlashayotgan"],
          ["results", "Natijalar"],
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPage(1);
        }}
      />
      <ErrorLine text={error || source.error} />
      <Card
        title={
          tab === "upcoming" ? "Imtihonlar jadvali" : "E’lon qilingan natijalar"
        }
      >
        <ul className={s.list}>
          {source.data?.items.map((x) => (
            <li key={x.id}>
              <div>
                <strong>{x.name}</strong>
                <p>
                  {datetime(x.startsAt)}
                  {x.room ? " · " + x.room : ""}
                </p>
              </div>
              {tab === "results" ? (
                <Badge tone="green">{percent(x.results[0]?.percent)}</Badge>
              ) : x.mode === "ONLINE" &&
                Date.parse(x.startsAt) <= Date.now() &&
                Date.parse(x.endsAt) > Date.now() ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void start(x.id)}
                >
                  Boshlash / davom ettirish
                </button>
              ) : (
                <Badge>{statusNames[x.status] ?? "Rejalashtirilgan"}</Badge>
              )}
            </li>
          ))}
        </ul>
        {!source.data?.items.length && (
          <Empty>
            {source.data
              ? "Bu ro‘yxatda imtihon yo‘q."
              : "Imtihonlar yuklanmoqda…"}
          </Empty>
        )}
        {(page > 1 || source.data?.hasNext) && (
          <Pager
            page={page}
            hasNext={!!source.data?.hasNext}
            onChange={setPage}
          />
        )}
      </Card>
      {attempt && (
        <OnlineExam
          initial={attempt}
          close={() => setAttempt(null)}
          finished={() => {
            setAttempt(null);
            source.reload();
          }}
        />
      )}
    </>
  );
}
type Preferences = {
  attendance: boolean;
  grades: boolean;
  discipline: boolean;
  announcements: boolean;
  cabinet: boolean;
  sms: boolean;
  version: number;
};
const preferenceOptions = [
  ["attendance", "Davomat"],
  ["grades", "Baholar"],
  ["discipline", "Intizom"],
  ["announcements", "E’lonlar"],
] as const;
function MessagePreferences() {
  const source = useResource<Preferences>("/bulletin/preferences");
  const p = source.data;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(field: (typeof preferenceOptions)[number][0]) {
    if (!p || busy) return;
    setBusy(true);
    setError("");
    try {
      const {
        attendance,
        grades,
        discipline,
        announcements,
        sms,
        cabinet,
        version,
      } = p;
      await api(
        "/bulletin/preferences",
        post({
          attendance,
          grades,
          discipline,
          announcements,
          sms,
          cabinet,
          version,
          [field]: !p[field],
        }),
      );
      source.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Xabar sozlamalari">
      <ErrorLine text={source.error || error} />
      <p className={s.private}>
        <LockKeyhole size={15} /> Majburiy xabarlar doim keladi.
      </p>
      <ul className={s.list}>
        {p &&
          preferenceOptions.map(([key, label]) => (
            <li key={key}>
              <label className={s.between}>
                <strong>{label}</strong>
                <input
                  type="checkbox"
                  checked={p[key]}
                  disabled={busy}
                  onChange={() => void save(key)}
                />
              </label>
            </li>
          ))}
      </ul>
      {!p && !source.error && <Empty>Sozlamalar yuklanmoqda…</Empty>}
    </Card>
  );
}
function MessagesPage() {
  const [tab, setTab] = useState<"messages" | "announcements" | "settings">(
      "messages",
    ),
    [page, setPage] = useState(1),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const source = useResource<Inbox>(
    tab === "settings" ? null : "/bulletin/inbox?tab=" + tab + "&page=" + page,
  );
  async function mark(id: string, action: "read" | "ack") {
    setBusy(true);
    setError("");
    try {
      await api("/bulletin/inbox/" + id + "/" + action, post({}));
      source.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Tabs
        items={[
          ["messages", "Xabarlar"],
          ["announcements", "E’lonlar"],
          ["settings", "Sozlamalar"],
        ]}
        value={tab}
        onChange={(x) => {
          setTab(x);
          setPage(1);
        }}
      />
      <ErrorLine text={error || source.error} />
      {tab === "settings" ? (
        <MessagePreferences />
      ) : (
        <Card title={tab === "messages" ? "Xabarlar" : "E’lonlar"}>
          <ul className={s.list}>
            {source.data?.items.map((x) => (
              <li key={x.receiptId}>
                <div>
                  <strong>{x.title}</strong>
                  <small>{datetime(x.publishAt)}</small>
                  <p className={s.message}>{x.body}</p>
                  <div className={s.legend}>
                    {x.mandatory && (
                      <Badge>
                        <LockKeyhole size={12} /> Majburiy
                      </Badge>
                    )}
                    {!x.readAt && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void mark(x.receiptId, "read")}
                      >
                        O‘qidim
                      </button>
                    )}
                    {x.requireAck && !x.acknowledgedAt && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void mark(x.receiptId, "ack")}
                      >
                        Tasdiqlash
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {!source.data?.items.length && (
            <Empty>
              {source.data
                ? "Bu bo‘limda xabar yo‘q."
                : "Xabarlar yuklanmoqda…"}
            </Empty>
          )}
          {(page > 1 || source.data?.hasNext) && (
            <Pager
              page={page}
              hasNext={!!source.data?.hasNext}
              onChange={setPage}
            />
          )}
        </Card>
      )}
    </>
  );
}
type Profile = {
  name: string;
  studentNo: string;
  birthDate: string | null;
  classCode: string | null;
  status: string;
  guardians: {
    relationship: string;
    guardian: { firstName: string; lastName: string };
  }[];
};
type Views = {
  views: { actorRole: string; createdAt: string; action: string }[];
  hasNext: boolean;
};
type Devices = {
  items: {
    id: string;
    device: string | null;
    lastSeenAt: string;
    current: boolean;
  }[];
};
type History = {
  items: { action: string; createdAt: string }[];
  hasNext: boolean;
};
function ProfilePage() {
  const [tab, setTab] = useState<
      "own" | "views" | "guardians" | "devices" | "activity"
    >("own"),
    [page, setPage] = useState(1),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const profile = useResource<Profile>(base + "profile"),
    p = profile.data;
  const views = useResource<Views>(
    tab === "views" ? base + "views?page=" + page : null,
  );
  const devices = useResource<Devices>(
    tab === "devices" ? base + "devices" : null,
  );
  const activity = useResource<History>(
    tab === "activity" ? base + "activity?page=" + page : null,
  );
  async function revoke(id: string) {
    setBusy(true);
    setError("");
    try {
      await api(base + "devices/" + id, { method: "DELETE" });
      devices.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Tabs
        items={[
          ["own", "Ma’lumotlarim"],
          ["views", "Ma’lumotlarimni kim ko‘rdi"],
          ["guardians", "Ota-onam"],
          ["devices", "Qurilmalar"],
          ["activity", "Mening faoliyatim"],
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setPage(1);
          setError("");
        }}
      />
      <ErrorLine
        text={
          error ||
          profile.error ||
          views.error ||
          devices.error ||
          activity.error
        }
      />
      {tab === "own" && (
        <Card title="Shaxsiy ma’lumotlar">
          {p ? (
            <dl className={s.profile}>
              <div>
                <dt>Ism va familiya</dt>
                <dd>{p.name}</dd>
              </div>
              <div>
                <dt>O‘quvchi kodi</dt>
                <dd>{p.studentNo}</dd>
              </div>
              <div>
                <dt>Tug‘ilgan sana</dt>
                <dd>{p.birthDate ? dateLabel(p.birthDate) : "—"}</dd>
              </div>
              <div>
                <dt>Sinf</dt>
                <dd>{p.classCode ?? "—"}</dd>
              </div>
              <div>
                <dt>Holati</dt>
                <dd>{statusNames[p.status] ?? "—"}</dd>
              </div>
            </dl>
          ) : (
            <Empty />
          )}
        </Card>
      )}
      {tab === "guardians" && (
        <Card title="Ota-onam">
          <ul className={s.list}>
            {p?.guardians.map((g, index) => (
              <li key={index}>
                <strong>
                  {g.guardian.lastName} {g.guardian.firstName}
                </strong>
                <Badge>
                  {relationships[g.relationship] ?? "Bog‘langan shaxs"}
                </Badge>
              </li>
            ))}
          </ul>
          {!p?.guardians.length && <Empty>Bog‘langan shaxslar yo‘q.</Empty>}
        </Card>
      )}
      {tab === "views" && (
        <Card title="Ma’lumotlarimni kim ko‘rdi">
          <ul className={s.list}>
            {views.data?.views.map((x, i) => (
              <li key={i}>
                <strong>{roleNames[x.actorRole] ?? "Maktab xodimi"}</strong>
                <small>{datetime(x.createdAt)}</small>
              </li>
            ))}
          </ul>
          {!views.data?.views.length && (
            <Empty>Auditda ko‘rish yozuvlari yo‘q.</Empty>
          )}
          {(page > 1 || views.data?.hasNext) && (
            <Pager
              page={page}
              hasNext={!!views.data?.hasNext}
              onChange={setPage}
            />
          )}
        </Card>
      )}
      {tab === "devices" && (
        <Card title="Qurilmalar">
          <ul className={s.list}>
            {devices.data?.items.map((x) => (
              <li key={x.id}>
                <div>
                  <strong>{x.device || "Qurilma"}</strong>
                  <p>{datetime(x.lastSeenAt)}</p>
                </div>
                {x.current ? (
                  <Badge tone="green">Joriy sessiya</Badge>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void revoke(x.id)}
                  >
                    Sessiyani tugatish
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!devices.data?.items.length && <Empty>Faol sessiyalar yo‘q.</Empty>}
        </Card>
      )}
      {tab === "activity" && (
        <Card title="Mening faoliyatim">
          <ul className={s.list}>
            {activity.data?.items.map((x, i) => (
              <li key={i}>
                <strong>{activityNames[x.action] ?? "Faoliyat"}</strong>
                <small>{datetime(x.createdAt)}</small>
              </li>
            ))}
          </ul>
          {!activity.data?.items.length && (
            <Empty>Faoliyat yozuvlari yo‘q.</Empty>
          )}
          {(page > 1 || activity.data?.hasNext) && (
            <Pager
              page={page}
              hasNext={!!activity.data?.hasNext}
              onChange={setPage}
            />
          )}
        </Card>
      )}
    </>
  );
}
type Identity = Pick<HomeData, "student" | "school" | "today">;
export function StudentWorkspace({
  section = "home",
  homework = false,
}: {
  section?: StudentSection;
  homework?: boolean;
}) {
  const home = useResource<HomeData>(section === "home" ? base + "home" : null);
  const identity = useResource<Identity>(
    section === "home" ? null : base + "meta",
  );
  const data = home.data ?? identity.data;
  const [open, setOpen] = useState(false),
    [minute, setMinute] = useState(moment),
    [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => setMinute(moment()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!open) return;
    const end = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", end);
    return () => window.removeEventListener("keydown", end);
  }, [open]);
  if (!data)
    return (
      <main className={s.loading}>
        {home.error || identity.error ? (
          <>
            <ErrorLine text={home.error || identity.error} />
            <Link href="/dashboard">Kabinetga qaytish</Link>
          </>
        ) : (
          <p role="status">O‘quvchi kabineti ochilmoqda…</p>
        )}
      </main>
    );
  const school = data.school,
    title = menu.find(([key]) => key === section)?.[1] ?? "Bosh sahifa";
  async function logout() {
    try {
      await api("/auth/logout", post({}));
      window.location.assign("/login");
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <div className={s.shell}>
      <aside className={s.side} data-open={open} id="student-sidebar">
        <Link
          href="/dashboard"
          className={s.brand}
          onClick={() => setOpen(false)}
        >
          <span>
            {school.hasSquare ? (
              <img
                src={"/api/branding/logo?kind=square&v=" + school.version}
                alt=""
              />
            ) : (
              <GraduationCap size={22} />
            )}
          </span>
          <div>
            <strong>{school.shortName || school.name}</strong>
            <small>O‘quvchi kabineti</small>
          </div>
        </Link>
        <nav className={s.nav} aria-label="O‘quvchi menyusi">
          {menu.map(([key, label, Icon]) => (
            <Link
              key={key}
              prefetch={false}
              href={key === "home" ? "/dashboard" : "/dashboard/student/" + key}
              aria-current={section === key ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>
        <div className={s.sideFoot}>
          <span className={s.avatar}>{data.student.firstName[0]}</span>
          <div>
            <strong>{data.student.firstName}</strong>
            <small>{data.student.classCode ?? "O‘quvchi"}</small>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Tizimdan chiqish"
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      {open && (
        <button
          type="button"
          className={s.scrim}
          onClick={() => setOpen(false)}
          aria-label="Menyuni yopish"
        />
      )}
      <div className={s.workspace}>
        <header className={s.top}>
          <button
            type="button"
            className={s.mobile}
            aria-expanded={open}
            aria-controls="student-sidebar"
            aria-label={open ? "Menyuni yopish" : "Menyuni ochish"}
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
          <strong>{school.name}</strong>
          <div className={s.topActions}>
            <Link href="/dashboard/student/messages" aria-label="Xabarlar">
              <Bell size={17} />
            </Link>
            <span className={s.secure}>
              <ShieldCheck size={14} /> Himoyalangan sessiya
            </span>
            <Link
              href="/dashboard/student/profile"
              className={s.avatar}
              aria-label="Profil"
            >
              {data.student.firstName[0]}
            </Link>
          </div>
        </header>
        <main className={s.content}>
          <div className={s.heading}>
            <p>
              {section === "home" ? longToday(data.today) : "O‘quvchi kabineti"}
            </p>
            <h1>
              {section === "home" ? "Salom, " + data.student.firstName : title}
            </h1>
          </div>
          <ErrorLine text={error} />
          {section === "home" && home.data && (
            <HomeContent
              data={home.data}
              minute={minute}
              refresh={home.reload}
            />
          )}
          {section === "schedule" && (
            <SchedulePage home={data} minute={minute} initial={homework} />
          )}
          {section === "grades" && <GradesPage />}
          {section === "attendance" && <AttendancePage initial={data.today} />}
          {section === "discipline" && <DisciplinePage />}
          {section === "exams" && <ExamsPage />}
          {section === "messages" && <MessagesPage />}
          {section === "profile" && <ProfilePage />}
        </main>
      </div>
    </div>
  );
}
