import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { parentSections } from "@/lib/parent-portal";
export default async function ParentPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!parentSections.some(([s]) => s === section)) notFound();
  return <Dashboard page="parent" communityView={section} />;
}
