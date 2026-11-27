import type { EmployeeCapability } from "./employee-capabilities";

type Page = { key: string; label: string; href: string };
const page = (key: string, label: string, route: string): Page =>
  ({ key, label, href: "/dashboard/" + route });

export const operationalPages: Record<string, readonly Page[]> = {
  students: [
    page("list", "Ro‘yxat", "students"),
    page("withdrawn", "Ketganlar", "students?status=WITHDRAWN"),
    page("archived", "Arxiv / Bitiruvchilar", "students?status=GRADUATED"),
  ],
  parents: [page("directory", "Ota-onalar", "parents")],
  grades: [page("journal", "Jurnal", "journal")],
  attendance: [page("attendance", "Davomat", "attendance")],
  points: [
    page("penalty-criteria", "Jarima mezonlari", "points/penalty-criteria"),
    page("penalties", "Jarima ball", "points/penalties"),
    page("reward-criteria", "Rag‘bat mezonlari", "points/reward-criteria"),
    page("rewards", "Rag‘bat ball", "points/rewards"),
  ],
  exams: [
    page("list", "Imtihonlar ro‘yxati", "exams"),
    page("questions", "Savollar banki", "exams/questions"),
    page("results", "Natijalar", "exams/results"),
  ],
  staff: [page("directory", "Ro‘yxat", "staff"), page("birthdays", "Tug‘ilgan kunlar", "staff?tab=birthdays")],
  reports: [
    page("students", "O‘quvchilar va guruhlar", "reports/students"),
    page("attendance", "Davomat", "reports/attendance"),
    page("grades", "O‘zlashtirish", "reports/grades"),
    page("lessons", "Darslar va jurnal", "reports/lessons"),
    page("finance", "Moliya hisoboti", "reports/finance"),
  ],
  bulletin: [
    page("messages", "Xabarlar", "messages"),
    page("announcements", "E’lonlar", "announcements"),
    page("inbox", "Kelgan xabarlar", "inbox"),
  ],
};

export function canOpenOperationalPage(g: EmployeeCapability, key: string) {
  return g.read && (g.pagePermissions == null || g.pagePermissions.includes(`${g.module}.${key}.read`));
}

export function operationalPageLinks(g: EmployeeCapability) {
  return (operationalPages[g.module] ?? []).filter(p => canOpenOperationalPage(g, p.key));
}

export function operationalPageKey(
  page: string, examView: string, reportSection: string, communityView: string, studentStatus: string,
) {
  switch (page) {
    case "exams": return examView;
    case "reports": return reportSection === "overview" ? "students" : reportSection;
    case "points": return communityView || "penalties";
    case "students": return studentStatus === "WITHDRAWN" ? "withdrawn"
      : ["READY", "PAUSED", "GRADUATED"].includes(studentStatus) ? "archived" : "list";
    case "staff": return communityView === "birthdays" ? "birthdays" : "directory";
    case "parents": return "directory";
    default: return page;
  }
}
