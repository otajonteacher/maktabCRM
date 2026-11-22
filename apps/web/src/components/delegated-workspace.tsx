"use client";
import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X, LogOut, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { SchoolBrand, applyBrandControls, brandLogo } from "@/lib/branding";
import { moduleNames } from "@/lib/security-studio";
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
import {
  EmployeeCapability,
  employeePageModule,
  employeeRoutes,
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
    api<SchoolBrand>("/branding", { signal: c.signal })
      .then((d) => {
        if (!c.signal.aborted) {
          setBrand(d);
          applyBrandControls(d);
        }
      })
      .catch(() => setError("Maktab ma’lumotlari ochilmadi."));
    return () => c.abort();
  }, []);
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
    <div className="dashboard">
      <aside
        className={"sidebar director-sidebar " + (open ? "open" : "")}
        id="delegated-sidebar"
      >
        <button
          className="sidebar-close"
          onClick={() => setOpen(false)}
          aria-label="Menyuni yopish"
        >
          <X />
        </button>
        <div className="school-brand">
          {brand && <img src={brandLogo(brand, "square")} alt="" />}
          <div>
            <strong>{brand?.shortName || brand?.name || "Maktab"}</strong>
            <small>{roleName}</small>
          </div>
        </div>
        <nav>
          <Link className="nav-item" href="/dashboard">
            Bosh sahifa
          </Link>
          {canReview && (
            <Link className="nav-item" href="/dashboard/rights-requests">
              Huquq so‘rovlari
            </Link>
          )}
          <span className="nav-label">BERILGAN HUQUQLAR</span>
          {grants
            .filter((g) => expandedEmployeeGrant(g) && employeeRoutes[g.module])
            .map((g) => (
              <Link
                key={g.module}
                prefetch={false}
                href={"/dashboard/" + employeeRoutes[g.module]}
                className={"nav-item " + (module === g.module ? "active" : "")}
                aria-current={module === g.module ? "page" : undefined}
              >
                {moduleNames[g.module]}
              </Link>
            ))}
          <Link className="nav-item" href="/dashboard/profile">
            Profil va xavfsizlik
          </Link>
        </nav>
        <div className="profile">
          <span className="avatar">{name[0]}</span>
          <div>
            <strong>{name}</strong>
            <small>{roleName}</small>
          </div>
          <button onClick={logout} aria-label="Tizimdan chiqish">
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      {open && (
        <button
          className="backdrop"
          aria-label="Menyuni yopish"
          onClick={() => setOpen(false)}
        />
      )}
      <div className="workspace">
        <header className="topbar">
          <button
            className="menu-button"
            aria-label="Menyuni ochish"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Menu />
          </button>
          <span>{brand?.name}</span>
          <div>
            <InboxLink />
            <span className="secure-label">
              <ShieldCheck size={16} />
              Himoyalangan sessiya
            </span>
          </div>
        </header>
        <main className="content reports-content">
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
