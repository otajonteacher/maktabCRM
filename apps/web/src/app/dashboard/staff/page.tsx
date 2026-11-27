import { Dashboard } from "@/components/dashboard";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams;
  return <Dashboard page="staff" communityView={tab === "birthdays" ? "birthdays" : ""} />;
}
