"use client";
import { ParentMeta, ParentSection } from "@/lib/parent-portal";
import { ParentGradePage } from "./parent-reference-grades";
import {
  ParentAttendancePage,
  ParentDisciplinePage,
  ParentSchedulePage,
  ParentExamPage,
} from "./parent-reference-study";
import { ParentFinancePage } from "./parent-reference-finance";
import {
  ParentMessagesPage,
  ParentProfilePage,
} from "./parent-reference-account";
import { v, Header, Card, Empty } from "./parent-reference-ui";
export function ParentReferencePages({
  meta,
  section,
  name,
}: {
  meta: ParentMeta;
  section: ParentSection;
  name: string;
}) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    module = (
      {
        grades: "grades",
        attendance: "attendance",
        discipline: "points",
        schedule: "grades",
        exams: "exams",
        finance: "finance",
        messages: "bulletin",
        notifications: "bulletin",
      } as Record<string, string>
    )[section];
  return (
    <div className={v.root}>
      {module &&
      (!meta.permissions[module] ||
        (section === "finance" && !child.financialAccess)) ? (
        <div className={v.page}>
          <Header
            title={section === "finance" ? "To‘lovlar" : "Shaxsiy kabinet"}
          />
          <Card>
            <Empty>
              Bu bo‘limni ko‘rish huquqi berilmagan. Maktab ma’muriyatiga
              murojaat qiling.
            </Empty>
          </Card>
        </div>
      ) : section === "grades" ? (
        <ParentGradePage meta={meta} />
      ) : section === "attendance" ? (
        <ParentAttendancePage meta={meta} />
      ) : section === "discipline" ? (
        <ParentDisciplinePage meta={meta} />
      ) : section === "schedule" ? (
        <ParentSchedulePage meta={meta} />
      ) : section === "exams" ? (
        <ParentExamPage meta={meta} />
      ) : section === "finance" ? (
        <ParentFinancePage meta={meta} />
      ) : section === "messages" || section === "notifications" ? (
        <ParentMessagesPage
          meta={meta}
          settings={section === "notifications"}
        />
      ) : (
        <ParentProfilePage
          meta={meta}
          name={name}
          security={section === "security"}
        />
      )}
    </div>
  );
}
