"use client";
import {EmployeeModuleLinks} from "./employee-module-links";
import { CSSProperties, ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Home,
  CalendarDays,
  BookOpen,
  CircleCheck,
  FileText,
  School,
  Award,
  ChartNoAxesCombined,
  MessageCircle,
  TrendingUp,
  Shield,
  ShieldCheck,
  ChevronDown,
  Menu,
  X,
  LogOut,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  SchoolBrand,
  brandLogo,
  brandPalette,
  applyBrandControls,
  monogram,
} from "@/lib/branding";
import { TeacherProfile, teacherPost } from "@/lib/teacher";
import { TeacherCard } from "./teacher-parts";
import { TeacherHome } from "./teacher-home";
import { TeacherSchedule } from "./teacher-schedule";
import { TeacherJournal } from "./teacher-journal";
import { TeacherSubstitutions } from "./teacher-substitutions";
import { Attendance } from "./attendance-workspace";
import { TeacherExams } from "./teacher-exams";
import { TeacherGroups } from "./teacher-groups";
import { TeacherPoints } from "./teacher-points";
import { CommunityManager, InboxLink } from "./community-workspace";
import { TeacherReports } from "./teacher-reports";
import { TeacherKpi } from "./teacher-kpi";
import { TeacherMessages, TeacherAnnouncements } from "./teacher-bulletin";
import { TeacherProfilePage } from "./teacher-profile";
import type { ReportSection } from "@/lib/reports";
import s from "./teacher.module.css";
import {EmployeeCapability,employeePageModule} from "@/lib/employee-capabilities";
import { HomeroomWorkspace } from "./homeroom-workspace";
import { HomeroomMeta, homeSections, homeLink } from "@/lib/homeroom";
import p from "./teacher-pages.module.css";
type Entry = {
  badge?: number;
  label: string;
  href: string;
  icon: typeof Home;
  children?: { label: string; href: string }[];
};
const groups: { label: string; items: Entry[] }[] = [
  {
    label: "Asosiy",
    items: [{ label: "Bosh sahifa", href: "/dashboard", icon: Home }],
  },
  {
    label: "Dars jarayoni",
    items: [
      {
        label: "Dars jadvali",
        href: "/dashboard/schedule",
        icon: CalendarDays,
        children: [
          { label: "Mening jadvalim", href: "/dashboard/schedule" },
          {
            label: "Dars almashtirish",
            href: "/dashboard/schedule/substitutions",
          },
        ],
      },
      { label: "Elektron jurnal", href: "/dashboard/journal", icon: BookOpen },
      { label: "Davomat", href: "/dashboard/attendance", icon: CircleCheck },
      { label: "Imtihonlar", href: "/dashboard/exams", icon: FileText },
    ],
  },
  {
    label: "O‘quvchilar",
    items: [
      {
        label: "Sinflar va guruhlarim",
        href: "/dashboard/groups/list",
        icon: School,
      },
      {
        label: "Jarima va rag‘bat ballari",
        href: "/dashboard/points",
        icon: Award,
      },
    ],
  },
  {
    label: "Hisobotlar",
    items: [
      {
        label: "Hisobotlar",
        href: "/dashboard/reports/grades",
        icon: ChartNoAxesCombined,
        children: [
          { label: "O‘zlashtirish", href: "/dashboard/reports/grades" },
          { label: "Davomat", href: "/dashboard/reports/attendance" },
          { label: "Darslar va jurnal", href: "/dashboard/reports/lessons" },
        ],
      },
    ],
  },
  {
    label: "Aloqa",
    items: [
      {
        label: "Axborotnoma",
        href: "/dashboard/inbox",
        icon: MessageCircle,
        children: [
          { label: "Xabarlar", href: "/dashboard/messages" },
          { label: "Kelgan xabarlar", href: "/dashboard/inbox" },
          { label: "E’lonlar", href: "/dashboard/announcements" },
        ],
      },
    ],
  },
  {
    label: "Shaxsiy",
    items: [
      { label: "Mening KPI", href: "/dashboard/kpi/results", icon: TrendingUp },
      {
        label: "Profil va xavfsizlik",
        href: "/dashboard/profile",
        icon: Shield,
        children: [
          { label: "Shaxsiy ma’lumotlar", href: "/dashboard/profile" },
          { label: "Sessiyalarim", href: "/dashboard/profile?tab=sessions" },
          {
            label: "Mening faoliyatim",
            href: "/dashboard/profile?tab=activity",
          },
        ],
      },
    ],
  },
];
function active(href: string, path: string) {
  if (href.startsWith("/dashboard/homeroom/")) href = href.split("?")[0];
  return href === "/dashboard"
    ? path === href
    : path === href || path.startsWith(href + "/");
}
function NavGroup({
  entry,
  path,
  close,
}: {
  entry: Entry;
  path: string;
  close: () => void;
}) {
  const selected = entry.children
      ? entry.children.some((c) => active(c.href, path))
      : active(entry.href, path),
    [open, setOpen] = useState(selected || !!entry.children),
    Icon = entry.icon;
  useEffect(() => {
    if (selected) setOpen(true);
  }, [selected, entry.href]);
  return (
    <div className={s.navGroup}>
      {entry.children ? (
        <button
          className={s.navItem + " " + (selected ? s.groupSelected : "")}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon size={15} />
          <span>{entry.label}</span>
          <ChevronDown size={12} />
        </button>
      ) : (
        <Link
          href={entry.href}
          prefetch={false}
          onClick={close}
          aria-current={selected ? "page" : undefined}
          className={
            s.navItem +
            " " +
            (entry.href.startsWith("/dashboard/homeroom/")
              ? s.homeNavItem + " "
              : "") +
            (selected ? s.active : "")
          }
        >
          <Icon size={15} />
          <span>{entry.label}</span>
          {!!entry.badge && <b className={s.homeBadge}>{entry.badge}</b>}
        </Link>
      )}
      {entry.children && open && (
        <div className={s.submenu}>
          {entry.children.map((c) => {
            const chosen =
              c.href === "/dashboard/schedule"
                ? path === c.href
                : path === c.href;
            return (
              <Link
                key={c.href}
                href={c.href}
                prefetch={false}
                onClick={close}
                aria-current={chosen ? "page" : undefined}
                className={chosen ? s.subActive : ""}
              >
                {c.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
export function TeacherWorkspace({
  name,
  page,
  communityView = "",
  reportSection = "overview",
  scheduleView = "main",
  permissions,
}: {
  name: string;
  page: string;
  communityView?: string;
  reportSection?: ReportSection;
  scheduleView?: string;
  permissions?: EmployeeCapability[];
}) {
  const pathname = usePathname(),
    searchParams = useSearchParams(),
    path =
      pathname === "/dashboard/profile" &&
      ["sessions", "activity"].includes(searchParams.get("tab") || "")
        ? pathname + "?tab=" + searchParams.get("tab")
        : pathname,
    [profile, setProfile] = useState<TeacherProfile | null>(null),
    [brand, setBrand] = useState<SchoolBrand | null>(null),
    [open, setOpen] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [homeroom, setHomeroom] = useState<HomeroomMeta | null>(null),
    [homeroomError, setHomeroomError] = useState(""),
    [homeTab, setHomeTab] = useState("lessons");
  useEffect(() => {
    const c = new AbortController();
    const refresh = () =>
      api<HomeroomMeta>("/homeroom/meta", { signal: c.signal })
        .then((d) => {
          if (!c.signal.aborted) {
            setHomeroom(d);
            setHomeroomError("");
          }
        })
        .catch((e) => {
          if (!c.signal.aborted) {
            setHomeroom(null);
            setHomeroomError(e.message);
          }
        });
    refresh();
    window.addEventListener("homeroom-updated", refresh);
    return () => {
      c.abort();
      window.removeEventListener("homeroom-updated", refresh);
    };
  }, []);
  const homeClass =
    homeroom?.classes.find((c) => c.id === searchParams.get("classId")) ||
    homeroom?.classes[0];
  const baseGroups: typeof groups = homeClass
    ? [
        groups[0],
        {
          label: "Mening sinfim · " + homeClass.code,
          items: homeSections.map(([key, label], i) => ({
            label,
            href: homeLink(key, homeClass.id),
            icon: [
              Home,
              School,
              CircleCheck,
              ChartNoAxesCombined,
              Award,
              MessageCircle,
              FileText,
            ][i],
            badge:
              key === "discipline"
                ? homeClass.pending
                : key === "tasks"
                  ? homeClass.tasks
                  : 0,
          })),
        },
        ...groups.slice(1),
      ]
    : groups;
  const allowedModule=(module:string)=>permissions?.find(g=>g.module===module)?.read!==false;
  const menuGroups=baseGroups.map(g=>({...g,items:g.items.filter(e=>{const key=e.href.split('/')[2],module=key==='schedule'?'grades':key==='groups'?'students':employeePageModule[key];return !module||allowedModule(module)})})).filter(g=>g.items.length);
  useEffect(() => {
    const c = new AbortController();
    api<TeacherProfile>("/teacher/profile", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) setProfile(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    api<SchoolBrand>("/branding", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) {
          setBrand(d);
          applyBrandControls(d);
        }
      })
      .catch(() => {});
    return () => c.abort();
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener("change", closeOnDesktop);
    return () => wide.removeEventListener("change", closeOnDesktop);
  }, []);
  useEffect(() => {
    const guard = (e: MouseEvent) => {
      const a =
        e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (a && document.querySelector('[data-attendance-pending="true"]')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.dispatchEvent(new Event("attendance-save-before-navigation"));
      }
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, []);
  useEffect(() => {
    if (!open) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        document
          .querySelector<HTMLButtonElement>("[data-teacher-menu]")
          ?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = oldOverflow;
    };
  }, [open]);
  async function logout() {
    setBusy(true);
    try {
      await api("/auth/logout", teacherPost({}));
      location.assign("/login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chiqish bajarilmadi.");
      setBusy(false);
    }
  }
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
  const title =
    menuGroups
      .flatMap((g) => g.items)
      .find(
        (e) => e.children?.some((c) => c.href === path) || active(e.href, path),
      )?.label || "O‘qituvchi kabineti";
  let content: ReactNode;
  if(employeePageModule[page]&&!allowedModule(employeePageModule[page]))content=<div className={p.page}><p role="alert" className={p.notice}>Bu bo‘limga kirish ruxsati yo‘q.</p></div>;
  else if (page === "home")
    content = (
      <>
        {homeClass && (
          <div className={p.page}>
            <div className={p.tabs}>
              <button
                aria-current={homeTab === "lessons" ? "page" : undefined}
                onClick={() => setHomeTab("lessons")}
              >
                Mening darslarim
              </button>
              <button
                aria-current={homeTab === "class" ? "page" : undefined}
                onClick={() => setHomeTab("class")}
              >
                Sinf davomati · {homeClass.code}
              </button>
            </div>
          </div>
        )}
        {homeClass && homeTab === "class" ? (
          <HomeroomWorkspace
            key={homeClass.id}
            section="home"
            meta={homeroom!}
            name={profile?.firstName || name}
          />
        ) : (
          <TeacherHome name={profile?.firstName || name} profile={profile} />
        )}
      </>
    );
  else if (page === "homeroom")
    content = homeroom ? (
      <HomeroomWorkspace
        section={communityView}
        meta={homeroom}
        name={profile ? [profile.lastName, profile.firstName].join(" ") : name}
      />
    ) : (
      <div className={p.page}>
        <p
          role={homeroomError ? "alert" : undefined}
          className={homeroomError ? p.error : p.notice}
        >
          {homeroomError || "Sinf rahbarligi vakolati tekshirilmoqda…"}
        </p>
        {homeroomError && (
          <button
            className={p.button}
            onClick={() => window.dispatchEvent(new Event("homeroom-updated"))}
          >
            Qayta yuklash
          </button>
        )}
      </div>
    );
  else if (page === "schedule")
    content =
      scheduleView === "substitutions" ? (
        <TeacherSubstitutions />
      ) : (
        <TeacherSchedule />
      );
  else if (page === "journal") content = <TeacherJournal />;
  else if (page === "attendance") content = <Attendance teacher />;
  else if (page === "exams") content = <TeacherExams />;
  else if (page === "group-list" || page === "classes")
    content = <TeacherGroups />;
  else if (page === "points")
    content = <TeacherPoints key={communityView} view={communityView} />;
  else if (page === "kpi") content = <TeacherKpi />;
  else if (page === "messages") content = <TeacherMessages />;
  else if (page === "announcements") content = <TeacherAnnouncements />;
  else if (page === "inbox")
    content = (
      <CommunityManager
        page={page as "messages" | "inbox" | "announcements"}
        view={communityView}
        role="TEACHER"
      />
    );
  else if (
    page === "reports" &&
    ["overview", "grades", "attendance", "lessons"].includes(reportSection)
  )
    content = (
      <TeacherReports
        key={reportSection}
        section={
          reportSection === "attendance"
            ? "attendance"
            : reportSection === "lessons"
              ? "lessons"
              : "grades"
        }
      />
    );
  else if (page === "profile")
    content = <TeacherProfilePage profile={profile} />;
  else
    content = (
      <TeacherCard title="Bu bo‘lim o‘qituvchi kabinetiga kirmaydi">
        <Link href="/dashboard">Bosh sahifaga qaytish</Link>
      </TeacherCard>
    );
  return (
    <div
      className={s.shell + " teacher-workspace"}
      style={
        palette
          ? ({
              "--teacher-brand": palette.active,
              "--teacher-active-ink": palette.activeInk,
              "--nav": palette.menu,
              "--nav-ink": palette.menuInk,
              "--nav-line": palette.line,
              "--button-color": palette.button,
              "--button-ink": palette.buttonInk,
              "--teacher-logo": palette.logo,
              "--teacher-logo-ink": palette.logoInk,
            } as CSSProperties)
          : undefined
      }
    >
      <a className={s.skip} href="#teacher-content">
        Asosiy mazmunga o‘tish
      </a>
      <aside
        className={s.sidebar + " " + (open ? s.open : "")}
        id="teacher-sidebar"
        aria-label="O‘qituvchi menyusi"
      >
        <div className={s.brand}>
          <span>
            {brand?.hasSquare ? (
              <img src={brandLogo(brand)} alt="" />
            ) : (
              monogram(brand?.shortName || brand?.name || "M")
            )}
          </span>
          <div>
            <strong>{brand?.shortName || brand?.name || "Maktab CRM"}</strong>
            <small>{brand?.slogan || "O‘qituvchi kabineti"}</small>
          </div>
          <button
            className={s.closeMenu}
            aria-label="Menyuni yopish"
            onClick={() => setOpen(false)}
          >
            <X size={17} />
          </button>
        </div>
        <nav>
          {menuGroups.map((group) => (
            <section key={group.label}>
              <h2>{group.label}</h2>
              {group.items.map((entry) => (
                <NavGroup
                  key={entry.href}
                  entry={entry}
                  path={path}
                  close={() => setOpen(false)}
                />
              ))}
            </section>
          ))}
        <EmployeeModuleLinks className={s.navItem} exclude={["grades", "attendance", "points", "exams", "reports", "bulletin"]}/></nav>
        <div className={s.user}>
          <span>
            {name
              .split(/\s+/)
              .slice(0, 2)
              .map((x) => x[0])
              .join("")}
          </span>
          <div>
            <strong>
              {profile ? [profile.lastName, profile.firstName].join(" ") : name}
            </strong>
            <small>
              {homeClass ? homeClass.code + " sinf rahbari" : "O‘qituvchi"}
            </small>
          </div>
          <button
            aria-label="Tizimdan chiqish"
            title="Tizimdan chiqish"
            disabled={busy}
            onClick={() => void logout()}
          >
            <LogOut size={15} />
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
        <header
          className={s.top + " topbar director-topbar"}
          style={
            {
              "--sidebar-bg": "var(--nav)",
              "--sidebar-text": "var(--nav-ink)",
              "--sidebar-active": "var(--teacher-brand)",
              "--sidebar-line": "var(--nav-line)",
            } as CSSProperties
          }
        >
          <button
            className="menu-button"
            data-teacher-menu
            aria-label="Menyuni ochish"
            aria-controls="teacher-sidebar"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <Menu size={18} />
          </button>
          <span className={"muted " + s.schoolName}>
            {brand?.name || brand?.shortName || "O‘qituvchi kabineti"}
          </span>
          <div className={s.topActions}>
            <InboxLink />
            <span className="secure-label">
              <ShieldCheck size={16} />
              Himoyalangan sessiya
            </span>
            <Link
              href="/dashboard/profile"
              className="avatar"
              aria-label="Mening profilim"
              title={name}
            >
              {Array.from(profile?.firstName || name)[0]?.toLocaleUpperCase(
                "uz",
              ) || "O‘"}
            </Link>
          </div>
        </header>
        <main id="teacher-content" className={s.content} aria-label={title}>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
          {content}
        </main>
      </div>
    </div>
  );
}
