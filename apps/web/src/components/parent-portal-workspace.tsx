"use client";
import {
  CSSProperties,
  FormEvent,
  ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Home,
  BookOpen,
  CircleCheck,
  Award,
  CalendarDays,
  FileText,
  Wallet,
  MessageCircle,
  Bell,
  User,
  Shield,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  Download,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/finance";
import {
  applyBrandControls,
  brandLogo,
  brandPalette,
  monogram,
  SchoolBrand,
} from "@/lib/branding";
import {
  ParentMeta,
  ParentSection,
  parentSections,
  parentLink,
  parentPost,
  ParentGrades,
  ParentAttendance,
  ParentSchedule,
  ParentDiscipline,
  ParentFinance,
  ParentMessages,
  ParentExams,
} from "@/lib/parent-portal";
import { TeacherCard as Card, TeacherStats as Stats } from "./teacher-parts";
import s from "./teacher.module.css";
import p from "./parent-portal.module.css";
import { ParentReferencePages } from "./parent-reference-pages";
import { ParentChildPicker } from "./parent-reference-account";
const icons = [
  Home,
  BookOpen,
  CircleCheck,
  Award,
  CalendarDays,
  FileText,
  Wallet,
  MessageCircle,
  Bell,
  User,
  Shield,
];
const fmt = (v: number | string | null | undefined, suffix = "") =>
  v == null
    ? "—"
    : (typeof v === "string" && /^-?\d+(?:\.\d{1,2})?$/.test(v)
        ? formatMoney(v)
        : new Intl.NumberFormat("uz-UZ", { maximumFractionDigits: 1 }).format(
            Number(v),
          )) + suffix;
const date = (v: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).formatToParts(new Date(v));
  const part = (key: string) => parts.find((p) => p.type === key)?.value ?? "";
  return (
    part("day") +
    "-" +
    [
      "yanvar",
      "fevral",
      "mart",
      "aprel",
      "may",
      "iyun",
      "iyul",
      "avgust",
      "sentabr",
      "oktabr",
      "noyabr",
      "dekabr",
    ][Number(part("month")) - 1] +
    " " +
    part("year")
  );
};
const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") +
  ":" +
  String(n % 60).padStart(2, "0");
const labels: Record<string, string> = {
  PRESENT: "Keldi",
  LATE: "Kechikdi",
  ABSENT: "Kelmadi",
  EXCUSED: "Sababli",
  UNKNOWN: "Kutilmoqda",
  PENDING: "Tasdiq kutilmoqda",
  APPROVED: "Tasdiqlangan",
  REVIEW: "Ko‘rib chiqilmoqda",
  REJECTED: "Rad etilgan",
  MERGED: "Birlashtirilgan",
  CANCELLED: "Bekor qilingan",
  SCORED: "Baholandi",
  ISSUED: "Chiqarilgan",
  PAID: "To‘langan",
  PARTIAL: "Qisman to‘langan",
  PAYMENT: "To‘lov",
  REFUND: "Qaytarish",
  INVOICE: "Hisob",
  REVERSE: "Bekor qilish",
  ACTIVE: "Faol",
  DRAFT: "Qoralama",
  PUBLISHED: "E’lon qilingan",
  GRADED: "Baholangan",
  CLOSED: "Yopilgan",
  OPEN: "Ochiq",
  READY: "Tayyor",
  ILLNESS: "Kasallik",
  FAMILY: "Oilaviy sabab",
  MEDICAL: "Tibbiy sabab",
  COMPETITION: "Musobaqa/tadbir",
  OTHER: "Boshqa",
  FATHER: "Ota",
  MOTHER: "Ona",
  GUARDIAN: "Vasiy",
  DIRECTOR: "Direktor",
  TEACHER: "O‘qituvchi",
  HOMEROOM: "Sinf rahbari",
  ASSISTANT: "Maktab xodimi",
  DEPUTY: "Zavuch",
  ACCOUNTANT: "Buxgalter",
};
function Pill({ value }: { value: string }) {
  return (
    <span
      className={
        s.pill +
        " " +
        (["PRESENT", "APPROVED", "PAID", "ACTIVE"].includes(value)
          ? s.pillGreen
          : ["ABSENT", "REJECTED"].includes(value)
            ? s.pillRed
            : "")
      }
    >
      {labels[value] ?? value}
    </span>
  );
}
function Empty({
  children = "Bu davrda ma’lumot topilmadi.",
}: {
  children?: ReactNode;
}) {
  return <p className={p.empty}>{children}</p>;
}
function Table({ heads, children }: { heads: string[]; children: ReactNode }) {
  return (
    <div className={p.tableWrap}>
      <table className={p.table}>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
function Pager({
  page,
  more,
  change,
}: {
  page: number;
  more: boolean;
  change: (n: number) => void;
}) {
  return (
    <div className={p.footer}>
      <button
        className={p.button}
        disabled={page === 1}
        onClick={() => change(page - 1)}
      >
        Oldingi
      </button>
      <span>{page}-sahifa</span>
      <button
        className={p.button}
        disabled={!more}
        onClick={() => change(page + 1)}
      >
        Keyingi
      </button>
    </div>
  );
}
function useData<T>(path: string | null, revision: number | string = 0) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
  }>({ path: null, data: null, error: "" });
  useEffect(() => {
    const c = new AbortController();
    setState({ path, data: null, error: "" });
    if (path)
      api<T>(path, { signal: c.signal })
        .then((data) => {
          if (!c.signal.aborted) setState({ path, data, error: "" });
        })
        .catch((e) => {
          if (!c.signal.aborted)
            setState({ path, data: null, error: e.message });
        });
    return () => c.abort();
  }, [path, revision]);
  return state.path === path ? state : { path, data: null, error: "" };
}
function Load({ error, data }: { error: string; data: unknown }) {
  return error ? (
    <p role="alert" className={p.alert + " " + p.error}>
      {error}
    </p>
  ) : !data ? (
    <p role="status" className={p.empty}>
      Ma’lumotlar yuklanmoqda…
    </p>
  ) : null;
}
async function download(path: string, body: unknown) {
  const csrf = await api<{ token: string }>("/auth/csrf");
  const response = await fetch("/api" + path, {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "content-type": "application/json", "x-csrf-token": csrf.token },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const d = await response.json().catch(() => ({}));
    throw new Error(d.message ?? "Hujjat olinmadi.");
  }
  const blob = await response.blob(),
    url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "farzand-hujjati.pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ParentPortalWorkspace({
  name,
  page,
  section,
}: {
  name: string;
  page: string;
  section: string;
}) {
  const router = useRouter(),
    search = useSearchParams();
  const selected = search.get("studentId");
  const [brand, setBrand] = useState<SchoolBrand | null>(null),
    [brandError, setBrandError] = useState(""),
    [open, setOpen] = useState(false),
    [chooseChild, setChooseChild] = useState(false);
  const meta = useData<ParentMeta>(
    "/parent-portal/meta" +
      (selected ? "?studentId=" + encodeURIComponent(selected) : ""),
    page + ":" + section,
  );
  const current = (
    page === "parent" && parentSections.some(([k]) => k === section)
      ? section
      : ((
          {
            home: "home",
            journal: "grades",
            attendance: "attendance",
            points: "discipline",
            schedule: "schedule",
            exams: "exams",
            finance: "finance",
            inbox: "messages",
            messages: "messages",
            announcements: "messages",
            profile: "profile",
          } as Record<string, string>
        )[page] ?? "home")
  ) as ParentSection;
  useEffect(() => {
    const c = new AbortController();
    api<SchoolBrand>("/branding", { signal: c.signal })
      .then((b) => {
        if (!c.signal.aborted) {
          setBrand(b);
          applyBrandControls(b);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setBrandError(e.message);
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [current, selected]);
  useEffect(() => {
    if (!open) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        document
          .querySelector<HTMLButtonElement>("[data-parent-menu]")
          ?.focus();
      }
    };
    document.addEventListener("keydown", close);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const child = meta.data?.children.find((c) => c.id === meta.data?.childId);
  const palette = brand
    ? brandPalette(
        brand.color,
        brand.menuTheme,
        brand.menuBackground,
        brand.menuActiveColor,
        brand.buttonColor,
        brand.logoBackground,
      )
    : null;
  const style = palette
    ? ({
        "--nav": palette.menu,
        "--nav-ink": palette.menuInk,
        "--nav-line": palette.line,
        "--teacher-brand": palette.active,
        "--teacher-active-ink": palette.activeInk,
        "--teacher-logo": palette.logo,
        "--teacher-logo-ink": palette.logoInk,
        "--button-color": palette.button,
        "--button-ink": palette.buttonInk,
      } as CSSProperties)
    : undefined;
  async function logout() {
    await api("/auth/logout", parentPost({}));
    window.location.assign("/login");
  }
  return (
    <div className={s.shell} style={style}>
      <a className={s.skip} href="#parent-content">
        Sahifa mazmuniga o‘tish
      </a>
      <aside
        id="parent-sidebar"
        className={s.sidebar + " " + (open ? s.open : "")}
      >
        <button
          className={s.closeMenu}
          onClick={() => setOpen(false)}
          aria-label="Menyuni yopish"
        >
          <X size={18} />
        </button>
        <div className={s.brand}>
          <span>
            {brand?.hasSquare ? (
              <img src={brandLogo(brand)} alt="Maktab logosi" />
            ) : (
              monogram(brand?.shortName || brand?.name || "")
            )}
          </span>
          <div>
            <strong>{brand?.shortName || brand?.name || "Yuklanmoqda…"}</strong>
            <small>Ota-ona / vasiy kabineti</small>
          </div>
        </div>
        <nav aria-label="Ota-ona navigatsiyasi">
          {[
            ["Asosiy", 0, 1],
            ["Farzandim", 1, 7],
            ["Aloqa", 7, 9],
            ["Shaxsiy", 9, 11],
          ].map(([title, start, end]) => (
            <section key={String(title)}>
              <h2>{title}</h2>
              {parentSections
                .slice(Number(start), Number(end))
                .filter(
                  ([key]) => key !== "finance" || !!child?.financialAccess,
                )
                .map(([key, label]) => {
                  const Icon =
                    icons[parentSections.findIndex(([k]) => k === key)];
                  return (
                    <Link
                      key={key}
                      className={
                        s.navItem + " " + (current === key ? s.active : "")
                      }
                      aria-current={current === key ? "page" : undefined}
                      href={parentLink(key, child?.id)}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                    </Link>
                  );
                })}
            </section>
          ))}
        </nav>
        <div className={s.user}>
          <span>{monogram(name)}</span>
          <div>
            <strong>{name}</strong>
            <small>Ota-ona / vasiy</small>
          </div>
          <button onClick={() => void logout()} aria-label="Tizimdan chiqish">
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      {open && (
        <button
          className={s.backdrop}
          aria-label="Menyuni yopish"
          onClick={() => setOpen(false)}
        />
      )}
      <div className={s.main}>
        <header className={s.top}>
          <button
            data-parent-menu
            onClick={() => setOpen(!open)}
            aria-label="Menyuni ochish"
            aria-expanded={open}
            aria-controls="parent-sidebar"
          >
            <Menu size={21} />
          </button>
          <span className={s.schoolName}>{brand?.name ?? "Maktab"}</span>
          <div className={s.actions}>
            <label className="sr-only" htmlFor="parent-child">
              Farzandni almashtirish
            </label>
            <select
              id="parent-child"
              aria-haspopup="dialog"
              onPointerDown={(e) => {
                if (e.button === 0) {
                  e.preventDefault();
                  setChooseChild(true);
                }
              }}
              onKeyDown={(e) => {
                if (["Enter", " "].includes(e.key)) {
                  e.preventDefault();
                  setChooseChild(true);
                }
              }}
              className={p.topSelect}
              value={child?.id ?? ""}
              disabled={!meta.data?.children.length}
              onChange={(e) => router.push(parentLink(current, e.target.value))}
            >
              {!meta.data?.children.length && (
                <option value="">Farzand tanlanmagan</option>
              )}
              {meta.data?.children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.class ? " · " + c.class.code : ""}
                </option>
              ))}
            </select>
            <span className="secure-label">
              <ShieldCheck size={14} /> Himoyalangan sessiya
            </span>
          </div>
        </header>
        <main id="parent-content" className={s.content}>
          {brandError && (
            <p role="alert" className={p.error}>
              Maktab brendi: {brandError}
            </p>
          )}
          <Load {...meta} />
          {meta.data &&
            (!child ? (
              <Card title="Farzandlarim">
                <Empty>
                  Maktab tasdiqlagan faol bog‘lanish topilmadi. Maktab
                  ma’muriyatiga murojaat qiling.
                </Empty>
              </Card>
            ) : current === "home" ? (
              <ParentContent
                key={child.id + ":" + current}
                section={current}
                meta={meta.data}
                name={name}
              />
            ) : (
              <ParentReferencePages
                key={child.id + ":" + current}
                section={current}
                meta={meta.data}
                name={name}
              />
            ))}
        </main>
      </div>
      {chooseChild && meta.data && (
        <ParentChildPicker
          meta={meta.data}
          onClose={() => {
            setChooseChild(false);
            document.getElementById("parent-child")?.focus();
          }}
          onSelect={(id) => {
            setChooseChild(false);
            router.push(parentLink(current, id));
          }}
        />
      )}
    </div>
  );
}
type Context = { meta: ParentMeta; section: ParentSection; name: string };
function ParentContent({ meta, section, name }: Context) {
  const child = meta.children.find((c) => c.id === meta.childId)!;
  const [term, setTerm] = useState(
      meta.terms.find(
        (t) =>
          t.startDate.slice(0, 10) <= meta.today &&
          t.endDate.slice(0, 10) >= meta.today,
      )?.id ??
        meta.terms[0]?.id ??
        "",
    ),
    [month, setMonth] = useState(meta.today.slice(0, 7)),
    [week, setWeek] = useState(meta.today),
    [page, setPage] = useState(1),
    [revision, refresh] = useState(0),
    [modal, setModal] = useState<{
      kind: "excuse" | "appeal" | "password";
      id?: string;
      version?: number;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const base = "studentId=" + child.id,
    query = base + (term ? "&termId=" + term : "") + "&page=" + page;
  const get = (key: string) =>
    "/parent-portal/" +
    key +
    "?" +
    (key === "attendance"
      ? base + "&month=" + month
      : key === "schedule"
        ? base + "&date=" + week
        : query);
  const allowed = (module: string) => !!meta.permissions[module];
  const needed = (key: string) => section === "home" || section === key;
  const grades = useData<ParentGrades>(
      needed("grades") && allowed("grades") ? get("grades") : null,
      revision,
    ),
    attendance = useData<ParentAttendance>(
      needed("attendance") && allowed("attendance") ? get("attendance") : null,
      revision,
    ),
    discipline = useData<ParentDiscipline>(
      needed("discipline") && allowed("points") ? get("discipline") : null,
      revision,
    ),
    schedule = useData<ParentSchedule>(
      needed("schedule") && allowed("grades") ? get("schedule") : null,
      revision,
    ),
    messages = useData<ParentMessages>(
      needed("messages") && allowed("bulletin") ? get("messages") : null,
      revision,
    ),
    exams = useData<ParentExams>(
      section === "exams" && allowed("exams") ? get("exams") : null,
      revision,
    );
  const [financeOpen, setFinanceOpen] = useState(section === "finance");
  const finance = useData<ParentFinance>(
    financeOpen && child.financialAccess ? get("finance") : null,
    revision,
  );
  const [subject, setSubject] = useState("");
  const subjectRows =
    grades.data?.rows.filter((r) => !subject || r.subjectId === subject) ?? [];
  const teacher = (
    <span>
      Sinf rahbari: <strong>{meta.homeroom ?? "Biriktirilmagan"}</strong>
    </span>
  );
  const termSelect = (
    <select
      aria-label="Chorak"
      value={term}
      onChange={(e) => {
        setTerm(e.target.value);
        setPage(1);
        setSubject("");
      }}
    >
      {meta.terms.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
  async function action(fn: () => Promise<unknown>) {
    setError("");
    setBusy(true);
    try {
      await fn();
      refresh((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  async function pdf(kind: "grades" | "receipt" | "contract", id?: string) {
    await action(() =>
      download(
        "/parent-portal/" + (kind === "grades" ? "grades/export" : kind),
        {
          studentId: child.id,
          ...(term ? { termId: term } : {}),
          kind,
          ...(id ? { id } : {}),
          reason: "Farzandimning shaxsiy hujjatini olish",
        },
      ),
    );
  }
  const header = (
    <div className={p.hero}>
      <p>
        {section === "home"
          ? date(meta.today)
          : "Ota-ona kabineti · " +
            child.name +
            " · " +
            (child.class?.code ?? "Sinf biriktirilmagan")}
      </p>
      <div className={p.toolbar}>
        <h1>
          {section === "home"
            ? "Assalomu alaykum, " + name
            : parentSections.find(([k]) => k === section)?.[1]}
        </h1>
      </div>
      {section !== "home" && <p>{teacher}</p>}
    </div>
  );
  const stats = (
    <Stats
      compact
      items={[
        {
          label: "O‘rtacha ball",
          value: fmt(grades.data?.average, "%"),
          tone: "green",
          note: meta.terms.find((t) => t.id === term)?.name,
        },
        {
          label: "Davomat · " + month,
          value: fmt(attendance.data?.rate, "%"),
          tone: "green",
          note: "Belgilangan kunlar bo‘yicha",
        },
        {
          label: "Intizom balansi",
          value: discipline.data ? fmt(discipline.data.summary.net) : "—",
          tone: "green",
          note: discipline.data
            ? "Rag‘bat " +
              fmt(discipline.data.summary.reward) +
              " · jarima " +
              fmt(discipline.data.summary.penalty)
            : undefined,
        },
        ...(child.financialAccess
          ? [
              {
                label: "Oylik to‘lov",
                value: finance.data
                  ? fmt(
                      finance.data.invoices.find(
                        (i) => i.period === meta.today.slice(0, 7),
                      )?.net,
                      " so‘m",
                    )
                  : child.financialAccess
                    ? "Ko‘rish"
                    : "Ruxsat berilmagan",
                note: finance.data?.invoices.find(
                  (i) => i.period === meta.today.slice(0, 7),
                )?.dueDate,
              },
            ]
          : []),
      ]}
    />
  );
  const todayLessons = (schedule.data?.items ?? []).filter(
    (l) => l.date === meta.today,
  );
  const lessonsTable = (items: ParentSchedule["items"]) => (
    <Table heads={["Dars", "Fan", "Xona", "O‘qituvchi", "Holat"]}>
      {items.map((l) => (
        <tr key={l.id}>
          <td>
            {l.slot.ordinal}-dars
            <small>
              {clock(l.slot.startMinute)} – {clock(l.slot.endMinute)}
            </small>
          </td>
          <td>
            {l.subject}
            {l.substitution && <small>Almashtirilgan</small>}
          </td>
          <td>{l.room || "—"}</td>
          <td>{l.teacher}</td>
          <td>
            <Pill value={l.cancelled ? "CANCELLED" : l.attendance} />
          </td>
        </tr>
      ))}
    </Table>
  );
  const news = (
    <>
      <Load {...messages} />
      {messages.data?.items.slice(0, 4).map((x) => (
        <div className={p.row} key={x.receiptId}>
          <div>
            <strong>{x.title}</strong>
            <small>
              {date(x.publishAt)}
              {x.mandatory ? " · Majburiy" : ""}
            </small>
          </div>
          {!x.readAt || (x.requireAck && !x.acknowledgedAt) ? (
            <button
              disabled={busy}
              className={p.button}
              onClick={() =>
                void action(() =>
                  api(
                    "/bulletin/inbox/" +
                      x.receiptId +
                      (x.requireAck ? "/ack" : "/read"),
                    parentPost({}),
                  ),
                )
              }
            >
              O‘qidim
            </button>
          ) : (
            <span className={s.pill + " " + s.pillGreen}>O‘qilgan ✓</span>
          )}
        </div>
      ))}
      {messages.data && !messages.data.items.length && (
        <Empty>Yangi xabar yo‘q.</Empty>
      )}
    </>
  );
  const bars = (
    <>
      {grades.data?.rows.map((r, i) => (
        <div key={r.subjectId + ":" + r.termId + ":" + i} className={s.barRow}>
          <div>{r.subject}</div>
          <span>
            <i
              style={{
                width:
                  Math.max(0, Math.min(100, r.final ?? r.dailyAverage ?? 0)) +
                  "%",
                background: "#176a45",
              }}
            />
          </span>
          <strong>
            {fmt(
              r.finalState === "Yakunlangan" ? r.final : r.dailyAverage,
              "%",
            )}
          </strong>
        </div>
      ))}
      {grades.data && !grades.data.rows.length && (
        <Empty>Baholar hali kiritilmagan.</Empty>
      )}
    </>
  );
  const award = (
    <>
      {discipline.data?.config.awards.map((a) => (
        <div key={a.key} className={p.row}>
          <div>
            <strong>{a.name}</strong>
            <small>
              {a.reward} · {a.threshold} ball
            </small>
            <progress
              className={p.progress}
              max={a.threshold}
              value={Math.min(a.threshold, discipline.data!.summary.reward)}
              aria-label={a.name + " progressi"}
            />
          </div>
          <span className={s.pill}>
            {discipline.data!.summary.reward >= a.threshold
              ? "Chegara yetdi ✓"
              : fmt(a.threshold - discipline.data!.summary.reward) +
                " ball qoldi"}
          </span>
        </div>
      ))}
      <p className={p.privacy}>
        Boshqa o‘quvchilarning ballari va o‘rni ko‘rsatilmaydi.
      </p>
    </>
  );
  const module = (
    {
      grades: "grades",
      schedule: "grades",
      attendance: "attendance",
      discipline: "points",
      finance: "finance",
      messages: "bulletin",
      notifications: "bulletin",
      exams: "exams",
    } as Record<string, string>
  )[section];
  return (
    <div className={p.page}>
      {header}
      {error && (
        <p role="alert" className={p.alert + " " + p.error}>
          {error}
        </p>
      )}
      {module &&
      (!allowed(module) ||
        (section === "finance" && !child.financialAccess)) ? (
        <Card>
          <Empty>
            Bu bo‘limni ko‘rish huquqi berilmagan. Maktab ma’muriyatiga murojaat
            qiling.
          </Empty>
        </Card>
      ) : (
        <>
          {section === "home" && (
            <>
              {stats}
              <div className={p.toolbar}>
                {termSelect}
                <Link
                  className={p.button}
                  href={parentLink("attendance", child.id)}
                >
                  Davomat tafsiloti
                </Link>
                {child.financialAccess && (
                  <button
                    className={p.button}
                    onClick={() => setFinanceOpen(true)}
                  >
                    To‘lovni ko‘rsatish
                  </button>
                )}
              </div>
              {[grades, attendance, discipline, schedule, finance]
                .filter((x) => x.error)
                .map((x, i) => (
                  <p role="alert" key={i} className={p.alert + " " + p.error}>
                    {x.error}
                  </p>
                ))}
              <div className={p.two}>
                <Card title="Bugungi darslar">
                  {allowed("grades") ? (
                    <>
                      <Load {...schedule} />
                      {todayLessons.length
                        ? lessonsTable(todayLessons)
                        : schedule.data && (
                            <Empty>
                              Bugun uchun e’lon qilingan dars topilmadi.
                            </Empty>
                          )}
                    </>
                  ) : (
                    <Empty>Darslar uchun ko‘rish huquqi berilmagan.</Empty>
                  )}
                </Card>
                <Card title="Yangi">
                  <div className={p.stack}>
                    {grades.data?.marks[0] && (
                      <div className={p.row}>
                        <div>
                          <strong>
                            {grades.data.marks[0].subjectName}:{" "}
                            {fmt(grades.data.marks[0].score)} ball
                          </strong>
                          <small>
                            {date(grades.data.marks[0].date)} · so‘nggi baho
                          </small>
                        </div>
                        <span className={s.pill + " " + s.pillGreen}>
                          so‘nggi
                        </span>
                      </div>
                    )}
                    {allowed("bulletin") ? (
                      news
                    ) : (
                      <Empty>Xabarlar uchun ko‘rish huquqi berilmagan.</Empty>
                    )}
                  </div>
                </Card>
              </div>
              <div className={p.three}>
                <Card title="Fanlar bo‘yicha">{bars}</Card>
                <Card title="Davomat (oy)">
                  <AttendanceChart data={attendance.data} />
                </Card>
                <Card title="Intizom">{award}</Card>
              </div>
            </>
          )}
          {section === "grades" && (
            <>
              <div className={p.toolbar}>
                {termSelect}
                <button
                  className={p.button}
                  disabled={busy}
                  onClick={() => void pdf("grades")}
                >
                  <Download size={13} /> Qaydnoma PDF
                </button>
              </div>
              <Load {...grades} />
              {grades.data && (
                <>
                  <Stats
                    compact
                    items={[
                      {
                        label: "O‘rtacha ball",
                        value: fmt(grades.data.average, "%"),
                        tone: "green",
                      },
                      {
                        label: "Fanlar",
                        value: new Set(grades.data.rows.map((r) => r.subjectId))
                          .size,
                      },
                      { label: "Baholar", value: grades.data.marks.length },
                    ]}
                  />
                  <div className={p.two}>
                    <Card title="Fanlar bo‘yicha">{bars}</Card>
                    <Card title="Choraklik natijalar">
                      <Table heads={["Fan", "Joriy", "Yakuniy", "Holat"]}>
                        {grades.data.rows.map((r, i) => (
                          <tr key={i}>
                            <td>
                              <button
                                className={p.subject}
                                onClick={() => setSubject(r.subjectId)}
                              >
                                {r.subject}
                              </button>
                            </td>
                            <td>{fmt(r.dailyAverage)}</td>
                            <td>{fmt(r.final)}</td>
                            <td>
                              {r.finalState}
                              <small>{r.readiness}</small>
                            </td>
                          </tr>
                        ))}
                      </Table>
                    </Card>
                  </div>
                  <Card title="Fan tafsiloti">
                    <div className={p.toolbar}>
                      <select
                        aria-label="Fan"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                      >
                        <option value="">Barcha fanlar</option>
                        {[
                          ...new Map(
                            grades.data.rows.map((r) => [
                              r.subjectId,
                              r.subject,
                            ]),
                          ).entries(),
                        ].map(([id, label]) => (
                          <option value={id} key={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <span className={s.muted}>
                        {subjectRows.length} ta chorak natijasi
                      </span>
                    </div>
                    <GradeTrend
                      marks={grades.data.marks.filter(
                        (m) => !subject || m.subjectId === subject,
                      )}
                    />
                    <Table heads={["Sana", "Fan", "Baho", "Izoh"]}>
                      {grades.data.marks
                        .filter((m) => !subject || m.subjectId === subject)
                        .map((m, i) => (
                          <tr key={m.id + ":" + i}>
                            <td>{date(m.date)}</td>
                            <td>{m.subjectName}</td>
                            <td>
                              {fmt(m.score)}
                              <small>{labels[m.status] ?? m.status}</small>
                            </td>
                            <td>{m.comment || "—"}</td>
                          </tr>
                        ))}
                    </Table>
                    <Homework
                      items={grades.data.homework.filter(
                        (h) => !subject || h.subjectId === subject,
                      )}
                    />
                  </Card>
                </>
              )}
            </>
          )}
          {section === "attendance" && (
            <>
              <div className={p.toolbar}>
                <label>
                  Oy{" "}
                  <input
                    aria-label="Davomat oyi"
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    min="2000-01"
                    max="2099-12"
                  />
                </label>
                <button
                  className={p.button + " " + p.primary}
                  onClick={() => setModal({ kind: "excuse" })}
                >
                  Sabab bildirish
                </button>
              </div>
              <Load {...attendance} />
              {attendance.data && (
                <>
                  <Stats
                    compact
                    items={[
                      {
                        label: "Davomat",
                        value: fmt(attendance.data.rate, "%"),
                        tone: "green",
                      },
                      {
                        label: "Kelmadi",
                        value: attendance.data.absent,
                        tone: "red",
                      },
                      { label: "Kechikdi", value: attendance.data.late },
                      { label: "Sababli", value: attendance.data.excused },
                    ]}
                  />
                  <div className={p.two}>
                    <Card title="Oylik kalendar">
                      <Calendar data={attendance.data} />
                    </Card>
                    <Card title="Sinf rahbariga yuborilgan sabablar">
                      {attendance.data.excuses.map((x) => (
                        <div className={p.row} key={x.id}>
                          <div>
                            <strong>
                              {date(x.startDate)} — {date(x.endDate)}
                            </strong>
                            <small>{labels[x.reason] ?? x.reason}</small>
                          </div>
                          <Pill value={x.status} />
                        </div>
                      ))}
                      {!attendance.data.excuses.length && (
                        <Empty>Sabab bildirilmagan.</Empty>
                      )}
                      <p className={p.alert}>
                        Sabab sinf rahbariga yuboriladi. Davomat tasdiqdan keyin
                        o‘zgaradi.
                      </p>
                    </Card>
                  </div>
                </>
              )}
            </>
          )}
          {section === "discipline" && (
            <>
              <div className={p.toolbar}>{termSelect}</div>
              <Load {...discipline} />
              {discipline.data && (
                <>
                  <Stats
                    compact
                    items={[
                      {
                        label: "Intizom balansi",
                        value: fmt(discipline.data.summary.net),
                        tone: "green",
                      },
                      {
                        label: "Rag‘bat",
                        value: "+" + fmt(discipline.data.summary.reward),
                        tone: "green",
                      },
                      {
                        label: "Jarima",
                        value: "−" + fmt(discipline.data.summary.penalty),
                        tone: "red",
                      },
                      {
                        label: "Yillik balans",
                        value: fmt(discipline.data.summary.annual),
                      },
                    ]}
                  />
                  <div className={p.two}>
                    <Card title="Intizom yozuvlari">
                      <Table heads={["Sana", "Mezon", "Ball", "Holat", "Amal"]}>
                        {discipline.data.records.map((x) => (
                          <tr key={x.id}>
                            <td>
                              {date(x.eventDate)}
                              <small>{x.code}</small>
                            </td>
                            <td>{x.criterionName}</td>
                            <td
                              className={x.kind === "PENALTY" ? s.red : s.green}
                            >
                              {x.kind === "PENALTY" ? "−" : "+"}
                              {x.points}
                            </td>
                            <td>
                              <Pill
                                value={x.voidedAt ? "CANCELLED" : x.status}
                              />
                              {x.appeal && <small>E’tiroz yuborilgan</small>}
                            </td>
                            <td>
                              {x.canAppeal && (
                                <button
                                  className={p.button}
                                  onClick={() =>
                                    setModal({
                                      kind: "appeal",
                                      id: x.id,
                                      version: x.version,
                                    })
                                  }
                                >
                                  E’tiroz bildirish
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </Table>
                      {!discipline.data.records.length && <Empty />}
                      <Pager
                        page={page}
                        more={page < discipline.data.pages}
                        change={setPage}
                      />
                      <p className={p.alert}>
                        Tasdiqlangan jarimaga 3 kun ichida e’tiroz bildirish
                        mumkin. E’tirozni zavuch ko‘rib chiqadi.
                      </p>
                    </Card>
                    <Card title="Taqdirlash progressi">{award}</Card>
                  </div>
                </>
              )}
            </>
          )}
          {section === "schedule" && (
            <>
              <div className={p.toolbar}>
                <label>
                  Hafta{" "}
                  <input
                    aria-label="Jadval sanasi"
                    type="date"
                    value={week}
                    onChange={(e) => setWeek(e.target.value)}
                  />
                </label>
              </div>
              <Load {...schedule} />
              {schedule.data && (
                <>
                  {[...new Set(schedule.data.items.map((l) => l.date))].map(
                    (day) => (
                      <Card key={day} title={date(day)}>
                        {lessonsTable(
                          schedule.data!.items.filter((l) => l.date === day),
                        )}
                        <Homework
                          items={schedule
                            .data!.items.filter(
                              (l) =>
                                l.date === day && !l.cancelled && l.homework,
                            )
                            .map((l) => ({
                              id: l.id,
                              subjectName: l.subject,
                              date: l.date,
                              homework: l.homework,
                              topic: l.topic,
                            }))}
                        />
                      </Card>
                    ),
                  )}
                  {!schedule.data.items.length && (
                    <Card>
                      <Empty>
                        Bu hafta uchun e’lon qilingan jadval topilmadi.
                      </Empty>
                    </Card>
                  )}
                </>
              )}
            </>
          )}
          {section === "exams" && (
            <>
              <Load {...exams} />
              {exams.data && (
                <>
                  <Card title="Yaqinlashayotgan imtihonlar">
                    <ExamRows
                      rows={exams.data.items.filter(
                        (e) => e.endsAt >= new Date().toISOString(),
                      )}
                    />
                  </Card>
                  <Card title="Natijalar">
                    <ExamRows
                      rows={exams.data.items.filter(
                        (e) =>
                          e.endsAt < new Date().toISOString() ||
                          e.results.length > 0,
                      )}
                    />
                    <p className={p.alert}>
                      Natijalar maktab belgilagan e’lon qilish tartibiga ko‘ra
                      ko‘rinadi.
                    </p>
                  </Card>
                  <Pager
                    page={page}
                    more={exams.data.hasNext}
                    change={setPage}
                  />
                </>
              )}
            </>
          )}
          {section === "finance" && (
            <>
              <Load {...finance} />
              {finance.data && (
                <>
                  <Stats
                    compact
                    items={[
                      {
                        label: "Qarz",
                        value: fmt(finance.data.balance.debt, " so‘m"),
                        tone: "amber",
                      },
                      {
                        label: "Avans",
                        value: fmt(finance.data.balance.advance, " so‘m"),
                        tone: "green",
                      },
                    ]}
                  />
                  <Card title="Oylik to‘lovlar">
                    <Table
                      heads={[
                        "Oy",
                        "Hisob",
                        "Chegirmadan keyin",
                        "To‘langan",
                        "Qoldiq",
                        "Muddat",
                      ]}
                    >
                      {finance.data.invoices.map((i) => (
                        <tr key={i.id}>
                          <td>{i.period}</td>
                          <td>
                            {i.number}
                            <small>{labels[i.status] ?? i.status}</small>
                          </td>
                          <td>
                            {fmt(i.net, " so‘m")}
                            <InvoiceDiscount lines={i.lines} />
                          </td>
                          <td>{fmt(i.paid)}</td>
                          <td>{fmt(i.balance)}</td>
                          <td>{date(i.dueDate)}</td>
                        </tr>
                      ))}
                    </Table>
                    {!finance.data.invoices.length && <Empty />}
                  </Card>
                  <div className={p.two}>
                    <Card title="To‘lovlar tarixi va kvitansiyalar">
                      <Table heads={["Sana", "Kvitansiya", "Summa", "Amal"]}>
                        {finance.data.funding.map((f) => (
                          <tr key={f.id}>
                            <td>{date(f.date)}</td>
                            <td>
                              {f.receiptNumber}
                              <small>
                                {f.reversed
                                  ? "Bekor qilingan"
                                  : Number(f.returned) > 0
                                    ? "Qaytarilgan: " + fmt(f.returned)
                                    : "Qayd etilgan"}
                              </small>
                            </td>
                            <td>{fmt(f.amount, " so‘m")}</td>
                            <td>
                              <button
                                className={p.button}
                                disabled={busy}
                                onClick={() => void pdf("receipt", f.id)}
                              >
                                Kvitansiya
                              </button>
                            </td>
                          </tr>
                        ))}
                      </Table>
                      {!finance.data.funding.length && (
                        <Empty>To‘lov topilmadi.</Empty>
                      )}
                      <p className={p.privacy}>Karta raqami ko‘rsatilmaydi.</p>
                    </Card>
                    <Card title="Shartnomalar">
                      {finance.data.contracts.map((c) => (
                        <div className={p.row} key={c.id}>
                          <div>
                            <strong>{c.number}</strong>
                            <small>
                              {labels[c.status] ?? c.status} · To‘lov kuni:{" "}
                              {c.terms?.dueDay ?? "—"}
                            </small>
                          </div>
                          <button
                            className={p.button}
                            disabled={busy}
                            onClick={() => void pdf("contract", c.id)}
                          >
                            Shartnoma PDF
                          </button>
                        </div>
                      ))}
                      {!finance.data.contracts.length && <Empty />}
                    </Card>
                  </div>
                  <Pager
                    page={page}
                    more={
                      finance.data.hasNext ||
                      finance.data.fundingHasNext ||
                      finance.data.operationsHasNext
                    }
                    change={setPage}
                  />
                </>
              )}
            </>
          )}
          {section === "messages" && (
            <>
              <p className={p.alert}>
                {teacher}. Xabarlar bir tomonlama. Telegram bot ulanmagan.
              </p>
              <Load {...messages} />
              {messages.data && (
                <Card title="Xabarlar va e’lonlar">
                  {messages.data.items.map((x) => (
                    <article className={p.row} key={x.receiptId}>
                      <div>
                        <strong>{x.title}</strong>
                        <small>
                          {date(x.publishAt)} ·{" "}
                          {x.kind === "ANNOUNCEMENT" ? "E’lon" : "Xabar"}
                          {x.mandatory ? " · 🔒 majburiy" : ""}
                        </small>
                        <p style={{ whiteSpace: "pre-wrap" }}>{x.body}</p>
                        {x.eventAt && <small>Tadbir: {date(x.eventAt)}</small>}
                      </div>
                      {!x.readAt || (x.requireAck && !x.acknowledgedAt) ? (
                        <button
                          disabled={busy}
                          className={p.button}
                          onClick={() =>
                            void action(() =>
                              api(
                                "/bulletin/inbox/" +
                                  x.receiptId +
                                  (x.requireAck ? "/ack" : "/read"),
                                parentPost({}),
                              ),
                            )
                          }
                        >
                          O‘qidim
                        </button>
                      ) : (
                        <span className={s.pill + " " + s.pillGreen}>
                          O‘qilgan ✓
                        </span>
                      )}
                    </article>
                  ))}
                  {!messages.data.items.length && <Empty />}
                  <Pager
                    page={page}
                    more={messages.data.hasNext}
                    change={setPage}
                  />
                </Card>
              )}
            </>
          )}
          {section === "notifications" && <NotificationSettings />}
          {section === "profile" && (
            <>
              <Card title="Mening ma’lumotlarim">
                <div className={p.row}>
                  <span>Foydalanuvchi</span>
                  <strong>{name}</strong>
                </div>
                <div className={p.row}>
                  <span>Rol</span>
                  <strong>Ota-ona / vasiy</strong>
                </div>
                <div className={p.row}>{teacher}</div>
              </Card>
              <Card title="Farzandlarim">
                {meta.children.map((c) => (
                  <div className={p.row} key={c.id}>
                    <div>
                      <strong>{c.name}</strong>
                      <small>
                        {c.studentNo} ·{" "}
                        {c.class?.code ?? "Sinf biriktirilmagan"} ·{" "}
                        {labels[c.relationship] ?? c.relationship}
                      </small>
                      <span className={s.pill + " " + s.pillGreen}>
                        Bog‘langan ✓ · maktab tasdiqlagan
                      </span>
                    </div>
                    <Link className={p.button} href={parentLink("home", c.id)}>
                      {c.id === child.id ? "Tanlangan" : "Farzandni tanlash"}
                    </Link>
                  </div>
                ))}
                <p className={p.alert}>
                  Farzandga bog‘lanishni maktab tasdiqlaydi. O‘zgartirish uchun
                  maktab ma’muriyatiga murojaat qiling.
                </p>
              </Card>
              <Card title="Menyu va xavfsizlik">
                <Link
                  className={p.button}
                  href={parentLink("notifications", child.id)}
                >
                  Xabar sozlamalari
                </Link>{" "}
                <Link
                  className={p.button}
                  href={parentLink("security", child.id)}
                >
                  Xavfsizlik
                </Link>
              </Card>
            </>
          )}
          {section === "security" && (
            <ParentSecurity
              childId={child.id}
              onPassword={() => setModal({ kind: "password" })}
            />
          )}
        </>
      )}
      {modal && (
        <ParentModal
          key={modal.kind + ":" + (modal.id ?? "")}
          kind={modal.kind}
          record={modal}
          childId={child.id}
          today={meta.today}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            refresh((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
function AttendanceChart({ data }: { data: ParentAttendance | null }) {
  if (!data?.days.some((d) => d.eligible && d.status !== "UNKNOWN"))
    return <Empty>Belgilangan davomat yo‘q.</Empty>;
  let known = 0,
    present = 0;
  const rows = data.days
    .filter((d) => d.eligible && d.status !== "UNKNOWN")
    .map((d) => {
      known++;
      if (["PRESENT", "LATE"].includes(d.status)) present++;
      return {
        day: d.date.slice(8),
        rate: Math.round((present / known) * 1000) / 10,
      };
    });
  return (
    <div className={p.chart}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows}>
          <CartesianGrid vertical={false} stroke="#edf1f8" />
          <XAxis dataKey="day" />
          <YAxis domain={[0, 100]} width={30} />
          <Tooltip />
          <Line
            name="Davomat %"
            dataKey="rate"
            stroke="#176a45"
            strokeWidth={2}
            dot={{ r: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
function GradeTrend({ marks }: { marks: ParentGrades["marks"] }) {
  const rows = [...marks].reverse().filter((m) => m.score != null);
  return rows.length ? (
    <div className={p.chart}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows}>
          <CartesianGrid vertical={false} stroke="#edf1f8" />
          <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(5, 10)} />
          <YAxis domain={[0, 100]} width={30} />
          <Tooltip />
          <Line name="Baho" dataKey="score" stroke="#334e91" strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  ) : (
    <Empty>Fan bo‘yicha baho topilmadi.</Empty>
  );
}
function Calendar({ data }: { data: ParentAttendance }) {
  const days = Number(
      new Date(
        Number(data.month.slice(0, 4)),
        Number(data.month.slice(5, 7)),
        0,
      ).getDate(),
    ),
    offset = (new Date(data.month + "-01T00:00:00Z").getUTCDay() + 6) % 7;
  return (
    <>
      <div className={p.calendar}>
        {["Du", "Se", "Ch", "Pa", "Ju", "Sha", "Ya"].map((d) => (
          <strong key={d}>{d}</strong>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <div key={"offset" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const day = data.month + "-" + String(i + 1).padStart(2, "0"),
            row = data.days.find((d) => d.date === day);
          return (
            <div
              key={day}
              title={row?.lessons
                .map(
                  (l) => l.ordinal + "-dars: " + (labels[l.status] ?? l.status),
                )
                .join("; ")}
              className={
                p.day + " " + p[row?.eligible ? row.status : "UNKNOWN"]
              }
            >
              <strong>{i + 1}</strong>
              <span>
                {row?.eligible
                  ? (labels[row.status] ?? row.status)
                  : "Dars yo‘q"}
              </span>
            </div>
          );
        })}
      </div>
      <p className={p.legend}>
        ✓ Keldi · K Kechikdi · N Kelmadi · S Sababli · Kutilmoqda: hali
        belgilanmagan
      </p>
    </>
  );
}
function Homework({
  items,
}: {
  items: {
    id: string;
    subjectName: string;
    date: string;
    homework: string;
    topic: string;
  }[];
}) {
  return (
    <div>
      <h3>Uy vazifasi</h3>
      {items.map((x) => (
        <div className={p.row} key={x.id}>
          <div>
            <strong>
              {x.subjectName} · {date(x.date)}
            </strong>
            <small>{x.topic}</small>
            <p style={{ whiteSpace: "pre-wrap" }}>{x.homework}</p>
          </div>
        </div>
      ))}
      {!items.length && <Empty>Uy vazifasi kiritilmagan.</Empty>}
    </div>
  );
}
function ExamRows({ rows }: { rows: ParentExams["items"] }) {
  return rows.length ? (
    <Table heads={["Imtihon", "Sana", "Holat", "Natija"]}>
      {rows.map((e) => (
        <tr key={e.id}>
          <td>{e.name}</td>
          <td>{date(e.startsAt)}</td>
          <td>
            <Pill value={e.status} />
          </td>
          <td>
            {e.results.length
              ? e.results.map((r, i) => (
                  <span key={i}>{fmt(r.percent, "%")} </span>
                ))
              : "Hali e’lon qilinmagan"}
          </td>
        </tr>
      ))}
    </Table>
  ) : (
    <Empty />
  );
}
function InvoiceDiscount({ lines }: { lines: unknown }) {
  if (!Array.isArray(lines)) return null;
  return (
    <>
      {lines
        .filter(
          (x): x is { discount: string | number; name?: string } =>
            !!x &&
            typeof x === "object" &&
            "discount" in x &&
            Number(x.discount) > 0,
        )
        .map((x, i) => (
          <small key={i}>Chegirma: {fmt(x.discount, " so‘m")}</small>
        ))}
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
function NotificationSettings() {
  const d = useData<Preferences>("/bulletin/preferences");
  const [draft, setDraft] = useState<Preferences | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState("");
  useEffect(() => {
    if (d.data) setDraft(d.data);
  }, [d.data]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    setError("");
    setDone("");
    try {
      const b = {
        attendance: draft.attendance,
        grades: draft.grades,
        discipline: draft.discipline,
        announcements: draft.announcements,
        cabinet: draft.cabinet,
        sms: draft.sms,
        version: draft.version,
      };
      setDraft(await api<Preferences>("/bulletin/preferences", parentPost(b)));
      setDone("Xabar sozlamalari saqlandi.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sozlamalar saqlanmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="Xabar sozlamalari">
      <Load {...d} />
      {draft && (
        <form className={p.form} onSubmit={save}>
          <p className={p.alert}>
            🔒 Majburiy xabarlar ushbu sozlamalardan qat’i nazar yetkaziladi.
            Telegram bot ulanmagan.
          </p>
          {(
            [
              ["attendance", "Davomat xabarlari"],
              ["grades", "Yangi baholar"],
              ["discipline", "Intizom"],
              ["announcements", "E’lonlar"],
              ["cabinet", "Kabinet xabarlari"],
              ["sms", "SMS xabarlari"],
            ] as const
          ).map(([key, label]) => (
            <label className={p.checkRow} key={key}>
              <span>{label}</span>
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(e) =>
                  setDraft({ ...draft, [key]: e.target.checked })
                }
              />
            </label>
          ))}
          <div className={p.checkRow}>
            <span>🔒 Maktab belgilagan majburiy xabarlar</span>
            <input
              type="checkbox"
              checked
              disabled
              aria-label="Majburiy xabarlar doim yoqilgan"
            />
          </div>
          {error && (
            <p role="alert" className={p.error}>
              {error}
            </p>
          )}
          {done && <p role="status">{done}</p>}
          <footer>
            <button disabled={busy} className={p.button + " " + p.primary}>
              Saqlash
            </button>
          </footer>
        </form>
      )}
    </Card>
  );
}
type Sessions = {
  items: {
    id: string;
    device: string;
    ip: string | null;
    current: boolean;
    lastSeenAt: string;
    createdAt: string;
    version: number;
  }[];
  page: number;
  hasNext: boolean;
};
type Devices = {
  items: { id: string; label: string; lastUsedAt: string; expiresAt: string }[];
  page: number;
  hasNext: boolean;
};
function ParentSecurity({
  childId,
  onPassword,
}: {
  childId: string;
  onPassword: () => void;
}) {
  const [page, setPage] = useState(1),
    [sessionPage, setSessionPage] = useState(1),
    [devicePage, setDevicePage] = useState(1),
    [rev, refresh] = useState(0),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const views = useData<{
      views: { actorRole: string; createdAt: string; action: string }[];
      hasNext: boolean;
    }>("/parent-portal/security?studentId=" + childId + "&page=" + page, rev),
    sessions = useData<Sessions>(
      "/parent-portal/security/sessions?page=" + sessionPage,
      rev,
    ),
    devices = useData<Devices>(
      "/security-studio/devices?page=" + devicePage,
      rev,
    );
  async function revoke(path: string, b: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(path, parentPost(b));
      refresh((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Qurilma uzilmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && (
        <p role="alert" className={p.error}>
          {error}
        </p>
      )}
      <div className={p.toolbar}>
        <button className={p.button} onClick={onPassword}>
          Parolni almashtirish
        </button>
      </div>
      <div className={p.two}>
        <Card title="Ma’lumotlarimni kim ko‘rdi">
          <p className={p.alert}>
            Farzandingiz ma’lumotlari bo‘yicha qayd etilgan ko‘rishlar. Faqat
            rol ko‘rsatiladi.
          </p>
          <Load {...views} />
          <Table heads={["Sana", "Rol"]}>
            {views.data?.views.map((v, i) => (
              <tr key={i}>
                <td>{date(v.createdAt)}</td>
                <td>{labels[v.actorRole] ?? "Maktab xodimi"}</td>
              </tr>
            ))}
          </Table>
          {views.data && !views.data.views.length && (
            <Empty>Qayd topilmadi.</Empty>
          )}
          <Pager page={page} more={!!views.data?.hasNext} change={setPage} />
        </Card>
        <Card title="Qurilmalarim · faol sessiyalar">
          <Load {...sessions} />
          <Table heads={["Qurilma", "Oxirgi faollik", "Amal"]}>
            {sessions.data?.items.map((x) => (
              <tr key={x.id}>
                <td>
                  {x.device}
                  <small>{x.ip ?? "Qayd etilmagan"}</small>
                  {x.current && (
                    <span className={s.pill + " " + s.pillGreen}>Joriy</span>
                  )}
                </td>
                <td>{date(x.lastSeenAt)}</td>
                <td>
                  {!x.current && (
                    <button
                      className={p.button}
                      disabled={busy}
                      onClick={() =>
                        void revoke(
                          "/parent-portal/security/sessions/" +
                            x.id +
                            "/revoke",
                          { version: x.version },
                        )
                      }
                    >
                      Tugatish
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pager
            page={sessionPage}
            more={!!sessions.data?.hasNext}
            change={setSessionPage}
          />
        </Card>
      </div>
      <Card title="Ishonchli qurilmalar">
        <Load {...devices} />
        {devices.data?.items.map((x) => (
          <div className={p.row} key={x.id}>
            <div>
              <strong>{x.label}</strong>
              <small>
                Oxirgi ishlatilgan: {date(x.lastUsedAt)} · Muddati:{" "}
                {date(x.expiresAt)}
              </small>
            </div>
            <button
              disabled={busy}
              className={p.button}
              onClick={() =>
                void revoke("/security-studio/devices/" + x.id + "/revoke", {
                  reason: "O‘z ishonchli qurilmamni uzish",
                })
              }
            >
              Uzish
            </button>
          </div>
        ))}
        {devices.data && !devices.data.items.length && (
          <Empty>Ishonchli qurilma topilmadi.</Empty>
        )}
        <Pager
          page={devicePage}
          more={!!devices.data?.hasNext}
          change={setDevicePage}
        />
      </Card>
    </>
  );
}
function ParentModal({
  kind,
  record,
  childId,
  today,
  onClose,
  onDone,
}: {
  kind: "excuse" | "appeal" | "password";
  record: { id?: string; version?: number };
  childId: string;
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const account = useData<{ passwordMfaRequired: boolean }>(
    kind === "password" ? "/auth/me" : null,
  );
  const ref = useRef<HTMLDialogElement>(null),
    key = useRef(crypto.randomUUID()),
    created = useRef<string | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [file, setFile] = useState<File | null>(null),
    [body, setBody] = useState({
      date: today,
      endDate: today,
      reason: "ILLNESS",
      note: "",
    });
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError("");
    setBusy(true);
    try {
      if (kind === "excuse") {
        if (!created.current) {
          await api(
            "/student-excuses/preview",
            parentPost({
              studentId: childId,
              ...body,
              ordinals: [],
              notifyParents: true,
            }),
          );
          const result = await api<{ id: string }>(
            "/student-excuses/create",
            parentPost({
              studentId: childId,
              ...body,
              ordinals: [],
              notifyParents: true,
              requestKey: key.current,
            }),
          );
          created.current = result.id;
        }
        if (file) {
          const multipart = new FormData();
          multipart.set("file", file);
          await api("/student-excuses/" + created.current + "/document", {
            method: "POST",
            body: multipart,
          });
        }
        onDone();
      } else if (kind === "appeal") {
        await api(
          "/discipline/records/" + record.id + "/appeal",
          parentPost({ version: record.version, reason: data.get("note") }),
        );
        onDone();
      } else {
        if (data.get("password") !== data.get("confirmation"))
          throw new Error("Yangi parollar bir xil bo‘lsin.");
        await api(
          "/auth/password",
          parentPost({
            currentPassword: data.get("currentPassword"),
            password: data.get("password"),
            ...(account.data?.passwordMfaRequired
              ? { code: data.get("code") }
              : {}),
          }),
        );
        window.location.assign("/login");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby="parent-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={p.dialogTitle}>
        <h2 id="parent-modal-title">
          {kind === "excuse"
            ? "Sabab bildirish"
            : kind === "appeal"
              ? "E’tiroz bildirish"
              : "Parolni almashtirish"}
        </h2>
        <button
          type="button"
          disabled={busy}
          aria-label="Oynani yopish"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>
      <form className={p.form} onSubmit={submit}>
        {kind === "excuse" ? (
          <>
            <fieldset
              disabled={busy || !!created.current}
              style={{ border: 0, padding: 0, display: "grid", gap: 12 }}
            >
              <div className={p.two}>
                <label>
                  Dan
                  <input
                    type="date"
                    required
                    value={body.date}
                    onChange={(e) => setBody({ ...body, date: e.target.value })}
                  />
                </label>
                <label>
                  Gacha
                  <input
                    type="date"
                    required
                    min={body.date}
                    value={body.endDate}
                    onChange={(e) =>
                      setBody({ ...body, endDate: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                Sabab
                <select
                  value={body.reason}
                  onChange={(e) => setBody({ ...body, reason: e.target.value })}
                >
                  {["ILLNESS", "FAMILY", "MEDICAL", "COMPETITION", "OTHER"].map(
                    (r) => (
                      <option key={r} value={r}>
                        {labels[r]}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Izoh
                <textarea
                  maxLength={300}
                  value={body.note}
                  onChange={(e) => setBody({ ...body, note: e.target.value })}
                />
              </label>
            </fieldset>
            <label>
              Hujjat (ixtiyoriy) · PDF, JPG, PNG · 2 MB gacha
              <input
                type="file"
                disabled={busy}
                accept="application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f && f.size > 2 * 1024 * 1024) {
                    e.target.value = "";
                    setFile(null);
                    setError("Fayl 2 MB dan oshmasin.");
                  } else {
                    setFile(f);
                    setError("");
                  }
                }}
              />
            </label>
            <p className={p.alert}>
              {created.current
                ? "Sabab yuborilgan. Hujjat yuklashni qayta urinishingiz mumkin."
                : "Sabab sinf rahbariga tasdiqlash uchun yuboriladi. Davomat avtomatik tasdiqlanmaydi."}
            </p>
          </>
        ) : kind === "appeal" ? (
          <>
            <p className={p.alert}>
              E’tirozingizni zavuch ko‘rib chiqadi. Muddat: tasdiqlangan vaqtdan
              boshlab 3 kun.
            </p>
            <label>
              E’tiroz sababi
              <textarea name="note" minLength={5} maxLength={300} required />
            </label>
          </>
        ) : (
          <>
            <p className={p.alert}>
              Parol almashtirilgach sessiyalar tugatiladi va qayta kirish talab
              qilinadi.
            </p>
            <label>
              Joriy parol
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                maxLength={128}
                required
              />
            </label>
            <label>
              Yangi parol
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={14}
                maxLength={128}
                required
              />
            </label>
            {account.data?.passwordMfaRequired && (
              <label>
                Autentifikator kodi
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                />
              </label>
            )}
            <label>
              Yangi parolni takrorlang
              <input
                type="password"
                name="confirmation"
                autoComplete="new-password"
                minLength={14}
                maxLength={128}
                required
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className={p.alert + " " + p.error}>
            {error}
          </p>
        )}
        <footer>
          <button
            type="button"
            disabled={busy}
            className={p.button}
            onClick={onClose}
          >
            Bekor qilish
          </button>
          <button
            disabled={busy || (kind === "password" && !account.data)}
            className={p.button + " " + p.primary}
          >
            {busy
              ? "Yuborilmoqda…"
              : kind === "password"
                ? "Almashtirish"
                : "Yuborish"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
