"use client";
import { CSSProperties, ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { Home, Menu, LogOut, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { SchoolBrand, applyBrandControls, brandLogo, brandPalette, monogram } from "@/lib/branding";
import { FinanceManager } from "./finance-manager";
import { FinanceView } from "@/lib/finance";
import { ExamManager } from "./exam-manager";
import { ExamView } from "@/lib/exams";
import { StudentManager } from "./student-manager";
import { ParentDirectory } from "./parent-directory";
import { EmployeeStaffDirectory } from "./employee-staff-directory";
import { JournalManager } from "./journal-manager";
import { Attendance } from "./attendance-workspace";
import { CommunityManager, InboxLink } from "./community-workspace";
import { ReportsManager } from "./reports-manager";
import { ReportSection } from "@/lib/reports";
import { EmployeeModuleNavigation } from "./employee-module-links";
import s from "./deputy.module.css";
import {
  EmployeeCapability,
  employeePageModule,
  expandedEmployeeGrant,
} from "@/lib/employee-capabilities";
export type { EmployeeCapability } from "@/lib/employee-capabilities";
export { employeePageModule } from "@/lib/employee-capabilities";
export function DelegatedWorkspace({
  name,
  roleName,
  role,
  grants,
  page,
  financeView = "overview",
  examView = "list",
  reportSection = "overview",
  communityView = "",
  children,
  canReview = false,
}: {
  name: string;
  roleName: string;
  role: string;
  grants: EmployeeCapability[];
  page: string;
  financeView?: FinanceView;
  examView?: ExamView;
  reportSection?: ReportSection;
  communityView?: string;
  children?: ReactNode;
  canReview?: boolean;
}) {
  const [brand, setBrand] = useState<SchoolBrand | null>(null),
    [open, setOpen] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api<SchoolBrand>("/school/identity", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) {
          setBrand(d);
          applyBrandControls(d);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) setError("Maktab ma’lumotlari ochilmadi.");
      });
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  const palette = brand?.brandingConfigured
    ? brandPalette(brand.color, brand.menuTheme, brand.menuBackground, brand.menuActiveColor, brand.buttonColor, brand.logoBackground)
    : null;
  const style = palette ? {
    "--sidebar-bg": palette.menu,
    "--sidebar-text": palette.menuInk,
    "--sidebar-active": palette.active,
    "--sidebar-active-ink": palette.activeInk,
    "--sidebar-line": palette.line,
  } as CSSProperties : undefined;
  const schoolName = brand?.shortName || brand?.name || "Maktab";
  const module = employeePageModule[page],
    allowed = grants.some(
      (g) => g.module === module && expandedEmployeeGrant(g),
    );
  let content =
    page === "home" ? (
      <section className="card">
        <h1>Shaxsiy kabinet</h1>
        <p>
          {name}, direktor bergan qo‘shimcha bo‘limlarni menyudan ochishingiz
          mumkin.
        </p>
      </section>
    ) : (
      <section className="card" role="alert">
        Bu bo‘limga kirish ruxsati yo‘q.
      </section>
    );
  if (children) content = <>{children}</>;
  else if (allowed) {
    if (module === "finance") content = <FinanceManager view={financeView} />;
    else if (module === "exams") content = <ExamManager view={examView} />;
    else if (module === "students") content = <StudentManager />;
    else if (module === "parents") content = <ParentDirectory />;
    else if (module === "staff")
      content = (
        <EmployeeStaffDirectory
          permissions={grants.find((g) => g.module === "staff")!}
        />
      );
    else if (module === "grades") content = <JournalManager />;
    else if (module === "attendance") content = <Attendance />;
    else if (module === "reports")
      content = <ReportsManager section={reportSection} />;
    else if (module === "points" || module === "bulletin")
      content = (
        <CommunityManager
          page={page as "points" | "messages" | "announcements" | "inbox"}
          role={role}
          view={communityView}
        />
      );
  }
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
      location.assign("/login");
    } catch {
      setError("Chiqish bajarilmadi.");
    }
  }
  return (
    <div className={s.root} style={style}>
      <aside
        className={`${s.sidebar} ${open ? s.sidebarOpen : ""}`}
        id="delegated-sidebar"
      >
        <div className={s.brand}>
          <span className={s.brandIcon}>
            {brand?.hasSquare ? <img src={brandLogo(brand)} alt="" /> : monogram(schoolName)}
          </span>
          <div>
            <strong>{schoolName}</strong>
            <small>{roleName}</small>
          </div>
        </div>
        <nav className={s.nav} aria-label="Xodim menyusi">
          <Link href="/dashboard" aria-current={page === "home" ? "page" : undefined} onClick={() => setOpen(false)}>
            <Home aria-hidden="true" />
            Bosh sahifa
          </Link>
          <EmployeeModuleNavigation grants={grants} canReview={canReview} activeModule={module} onNavigate={() => setOpen(false)} />
          <Link href="/dashboard/profile" onClick={() => setOpen(false)}>
            <ShieldCheck aria-hidden="true" />
            Profil va xavfsizlik
          </Link>
        </nav>
        <footer className={s.profile}>
          <span className={s.avatar}>{monogram(name)}</span>
          <div>
            <strong>{name}</strong>
            <small>{roleName}</small>
          </div>
          <button className={s.iconButton} onClick={logout} aria-label="Tizimdan chiqish">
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
            aria-controls="delegated-sidebar"
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </button>
          <strong>{brand?.name || schoolName}</strong>
          <div>
            <InboxLink />
            <span className={s.secure}>
              <ShieldCheck size={16} />
              Himoyalangan sessiya
            </span>
          </div>
        </header>
        <main className={s.content}>
          {error && (
            <p role="alert" className="alert error">
              {error}
            </p>
          )}
          {content}
        </main>
      </div>
    </div>
  );
}
