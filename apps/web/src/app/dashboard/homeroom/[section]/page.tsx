import { notFound } from "next/navigation";
import { Dashboard } from "@/components/dashboard";
import { homeSections } from "@/lib/homeroom";
export default async function HomeroomPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!homeSections.some(([s]) => s === section)) notFound();
  return <Dashboard page="homeroom" communityView={section} />;
}
