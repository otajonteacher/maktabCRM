import { notFound } from "next/navigation";
import {
  StudentWorkspace,
  type StudentSection,
} from "@/components/student-workspace";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ section }, { tab }] = await Promise.all([params, searchParams]);
  if (
    ![
      "home",
      "schedule",
      "grades",
      "attendance",
      "discipline",
      "exams",
      "messages",
      "profile",
    ].includes(section)
  )
    notFound();
  return (
    <StudentWorkspace
      section={section as StudentSection}
      homework={tab === "homework"}
    />
  );
}
