"use client";
import { EmployeeModuleNavigation } from "./employee-module-links";
import { CSSProperties, ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  CheckCircle2,
  CalendarDays,
  BookOpen,
  ClipboardCheck,
  FileText,
  GraduationCap,
  School,
  Award,
  Users,
  ChartNoAxesCombined,
  MessageCircle,
  ShieldCheck,
  LogOut,
  Menu,
  ChevronDown,
} from "lucide-react";
import { api } from "@/lib/api";
import { SchoolBrand, brandLogo, brandPalette, monogram } from "@/lib/branding";
import { EmployeeCapability, employeePageModule, expandedEmployeeGrant } from "@/lib/employee-capabilities";
import { DeputyMeta, DeputyHome } from "@/lib/deputy";
import { s, useLoad, Loading, Notice } from "./deputy-ui";
import { DeputyHomePage, DeputyApprovalsPage } from "./deputy-overview";
import {
  DeputyAttendancePage,
  DeputyJournalPage,
  DeputyStudentsPage,
  DeputyTeachersPage,
} from "./deputy-monitoring";
import {
  DeputyTimetablePage,
  DeputySubstitutionsPage,
} from "./deputy-schedule";
import { DeputyExamsPage } from "./deputy-exams";
import { DeputyKpiPage } from "./deputy-kpi";
import { DeputyProfilePage } from "./deputy-profile";
import { ReportsManager } from "./reports-manager";
import { CommunityManager } from "./community-workspace";
import { GroupDirectory } from "./group-directory";
import { ReportSection } from "@/lib/reports";
import { InboxLink } from "./community-workspace";
import type { CommunityPage } from "./community-workspace";
export function DeputyWorkspace({
  name,
  page,
  employeeGrants,
  scheduleView = "main",
  communityView = "",
  reportSection = "overview",
  children,
}: {
  name: string;
  page: string;
  employeeGrants: EmployeeCapability[];
  scheduleView?: string;
  communityView?: string;
  reportSection?: ReportSection;
  children?: ReactNode;
}) {
  const path = usePathname(),
    [revision, setRevision] = useState(0),
    meta = useLoad<DeputyMeta>("/deputy/meta", revision),
    home = useLoad<DeputyHome>("/deputy/home", revision),
    [open, setOpen] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setOpen(false);
    setRevision((n) => n + 1);
  }, [path]);
  useEffect(() => {
    const ac = new AbortController();
    const update = () => {
      if (!document.hidden)
        api<{ school: SchoolBrand }>("/deputy/meta", {
          signal: ac.signal,
          headers: { "x-background-refresh": "1" },
        })
          .then((d) => {
            setBrand(d.school);
          })
          .catch(() => {});
    };
    const id = setInterval(update, 15000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(id);
      ac.abort();
      window.removeEventListener("focus", update);
    };
  }, []);
  const [brand, setBrand] = useState<SchoolBrand | null>(null);
  useEffect(() => {
    if (meta.data) setBrand(meta.data.school);
  }, [meta.data]);
  useEffect(() => {
    if (!brand) return;
    document.title = (brand.shortName || brand.name) + " — o‘rinbosar kabineti";
    const icon = document.querySelector<HTMLLinkElement>("link[rel=icon]");
    if (icon) icon.href = brandLogo(brand, "favicon");
  }, [brand]);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  const m = meta.data;
  if (!m || !brand)
    return (
      <main className="loading">
        <Loading error={meta.error} />
      </main>
    );
  const palette = brandPalette(
      brand.color,
      brand.menuTheme,
      brand.menuBackground,
      brand.menuActiveColor,
      brand.buttonColor,
      brand.logoBackground,
    ),
    style = brand.brandingConfigured
      ? {
          "--sidebar-bg": palette.menu,
          "--sidebar-text": palette.menuInk,
          "--sidebar-active": palette.active,
          "--sidebar-active-ink": palette.activeInk,
          "--sidebar-line": palette.line,
          "--button-color": palette.button,
          "--button-ink": palette.buttonInk,
          "--logo-background": palette.logo,
          "--logo-ink": palette.logoInk,
        }
      : {};
  const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((x) => x[0])
      .join(""),
    can = (mod: string) => !!m.permissions[mod]?.read;
  const grantedModules = new Set(employeeGrants.filter(g => expandedEmployeeGrant(g) || g.pagePermissions != null).map(g => g.module));
  const scopedModules = new Set(employeeGrants.filter(g => g.pagePermissions != null).map(g => g.module));
  const pageModule = employeePageModule[page];
  const activeGrant = grantedModules.has(pageModule) ? pageModule : undefined;
  function link(
    href: string,
    label: string,
    Icon: typeof Home,
    active: boolean,
    count?: number,
  ) {
    return (
      <Link
        key={href}
        href={href}
        aria-current={active && !activeGrant ? "page" : undefined}
        onClick={() => setOpen(false)}
      >
        <Icon />
        <span>{label}</span>
        {count != null && count > 0 && <small>{count}</small>}
      </Link>
    );
  }
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
      window.location.assign("/login");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chiqish bajarilmadi.");
    }
  }
  let content;
  if (children) content = children;
  else if (page === "home")
    content = <DeputyHomePage data={home.data} error={home.error} meta={m} />;
  else if (page === "approvals") content = <DeputyApprovalsPage />;
  else if (page === "schedule")
    content =
      scheduleView === "substitutions" ? (
        <DeputySubstitutionsPage meta={m} />
      ) : (
        <DeputyTimetablePage meta={m} />
      );
  else if (page === "attendance") content = <DeputyAttendancePage meta={m} />;
  else if (page === "journal") content = <DeputyJournalPage meta={m} />;
  else if (page === "students") content = <DeputyStudentsPage meta={m} />;
  else if (page === "staff") content = <DeputyTeachersPage meta={m} />;
  else if (page === "exams") content = <DeputyExamsPage meta={m} />;
  else if (page === "kpi") content = <DeputyKpiPage meta={m} />;
  else if (page === "profile" || page === "activity")
    content = <DeputyProfilePage meta={m} />;
  else if (page === "reports")
    content = <ReportsManager section={reportSection} />;
  else if (["messages", "announcements", "inbox", "points"].includes(page))
    content = (
      <CommunityManager
        page={page as CommunityPage}
        view={communityView}
        role="ASSISTANT"
      />
    );
  else if (["groups", "group-list", "classes"].includes(page))
    content = <GroupDirectory role="ASSISTANT" />;
  else content = <Notice>Bu bo‘lim o‘rinbosar kabinetiga kirmaydi.</Notice>;
  return (
    <div className={s.root} style={style as CSSProperties}>
      <aside
        id="deputy-navigation"
        className={`${s.sidebar} ${open ? s.sidebarOpen : ""}`}
      >
        <div className={s.brand}>
          <span className={s.brandIcon}>
            {brand.hasSquare ? (
              <img src={brandLogo(brand)} alt="Maktab logotipi" />
            ) : (
              monogram(brand.shortName || brand.name)
            )}
          </span>
          <div>
            <strong>{brand.shortName || brand.name}</strong>
            <small>O‘rinbosar kabineti</small>
          </div>
        </div>
        <nav className={s.nav} aria-label="O‘rinbosar menyusi">
          <section>
            <h2>ASOSIY</h2>
            {link("/dashboard", "Bosh sahifa", Home, page === "home")}
            {link(
              "/dashboard/approvals",
              "Tasdiqlashlar",
              CheckCircle2,
              page === "approvals",
              home.data?.approvals.total,
            )}
          </section>
          <section>
            <h2>O‘QUV JARAYONI</h2>
            {can("grades") && (
              <>
                <div className={s.navParent}>
                  <CalendarDays size={14} />
                  Dars jadvali
                  <ChevronDown size={12} style={{ marginLeft: "auto" }} />
                </div>
                <div className={s.subnav}>
                  {link(
                    "/dashboard/schedule",
                    "Asosiy dars jadvali",
                    CalendarDays,
                    page === "schedule" && scheduleView !== "substitutions",
                  )}
                  {link(
                    "/dashboard/schedule/substitutions",
                    "Dars almashtirish (Zamena)",
                    CalendarDays,
                    page === "schedule" && scheduleView === "substitutions",
                  )}
                </div>
                {!grantedModules.has("grades") && link(
                  "/dashboard/journal",
                  "Elektron jurnal",
                  BookOpen,
                  page === "journal",
                  home.data?.journal?.missing,
                )}
              </>
            )}
            {can("attendance") && !grantedModules.has("attendance") &&
              link(
                "/dashboard/attendance",
                "Davomat",
                ClipboardCheck,
                page === "attendance",
              )}
            {can("exams") && !grantedModules.has("exams") &&
              link(
                "/dashboard/exams",
                "Imtihonlar",
                FileText,
                page === "exams",
              )}
          </section>
          <section>
            <h2>O‘QUVCHILAR</h2>
            {can("students") && !grantedModules.has("students") &&
              link(
                "/dashboard/students",
                "O‘quvchilar",
                GraduationCap,
                page === "students",
              )}
            {can("grades") &&
              link(
                "/dashboard/groups/list",
                "Sinflar va guruhlar",
                School,
                ["groups", "group-list", "classes"].includes(page),
              )}
            {can("points") && !grantedModules.has("points") &&
              link(
                "/dashboard/points/penalties",
                "Jarima va rag‘bat ballari",
                Award,
                page === "points",
              )}
          </section>
          <section>
            <h2>KADRLAR VA NAZORAT</h2>
            {can("grades") && !grantedModules.has("staff") &&
              link(
                "/dashboard/staff",
                "O‘qituvchilar",
                Users,
                page === "staff",
              )}
            {link(
              "/dashboard/kpi/evaluation",
              "Xodimlar KPI",
              ChartNoAxesCombined,
              page === "kpi",
            )}
          </section>
          {can("reports") && !scopedModules.has("reports") && (
            <section>
              <h2>HISOBOTLAR</h2>
              <div className={s.navParent}>
                <ChartNoAxesCombined size={14} />
                Hisobotlar
                <ChevronDown size={12} style={{ marginLeft: "auto" }} />
              </div>
              <div className={s.subnav}>
                {[
                  ["students", "O‘quvchilar"],
                  ["attendance", "Davomat"],
                  ["grades", "Baholar"],
                  ["lessons", "Darslar"],
                ].map(([id, label]) =>
                  link(
                    "/dashboard/reports/" + id,
                    label,
                    ChartNoAxesCombined,
                    page === "reports" && reportSection === id,
                  ),
                )}
              </div>
            </section>
          )}
          {can("bulletin") && !scopedModules.has("bulletin") && (
            <section>
              <h2>ALOQA</h2>
              <div className={s.navParent}>
                <MessageCircle size={14} />
                Axborotnoma
                <ChevronDown size={12} style={{ marginLeft: "auto" }} />
              </div>
              <div className={s.subnav}>
                {!grantedModules.has("bulletin") && link(
                  "/dashboard/messages",
                  "Xabarlar",
                  MessageCircle,
                  page === "messages",
                )}
                {link(
                  "/dashboard/announcements",
                  "E’lonlar",
                  FileText,
                  page === "announcements",
                )}
                {link(
                  "/dashboard/inbox",
                  "Kelgan xabarlar",
                  MessageCircle,
                  page === "inbox",
                )}
              </div>
            </section>
          )}
          <section>
            <h2>SHAXSIY</h2>
            {link(
              "/dashboard/profile",
              "Profil va xavfsizlik",
              ShieldCheck,
              page === "profile",
            )}
          </section>
          <EmployeeModuleNavigation
            grants={employeeGrants}
            activeModule={activeGrant}
            onNavigate={() => setOpen(false)}
          />
        </nav>
        <footer className={s.profile}>
          <span className={s.avatar}>{initials}</span>
          <div>
            <strong>{name}</strong>
            <small>{m.profile.position || "Direktor o‘rinbosari"}</small>
          </div>
          <button
            className={s.iconButton}
            onClick={() => void logout()}
            aria-label="Tizimdan chiqish"
          >
            <LogOut size={16} />
          </button>
        </footer>
      </aside>
      {open && (
        <button
          className={s.backdrop}
          aria-label="Menyuni yopish"
          onClick={() => setOpen(false)}
        />
      )}
      <div className={s.workspace}>
        <header className={s.topbar}>
          <button
            className={`${s.iconButton} ${s.menu}`}
            aria-label="Menyuni ochish"
            aria-expanded={open}
            aria-controls="deputy-navigation"
            onClick={() => setOpen(!open)}
          >
            <Menu size={20} />
          </button>
          <strong>{brand.name}</strong>
          <div>
            <InboxLink />
            <span className={s.secure}>
              <ShieldCheck size={15} />
              Himoyalangan sessiya
            </span>
          </div>
        </header>
        <main className={s.content}>
          {error && <Notice tone="red">{error}</Notice>}
          {content}
        </main>
      </div>
    </div>
  );
}
