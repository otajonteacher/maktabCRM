import { Dashboard } from "@/components/dashboard";
import type { StudentStatus } from "@/lib/students";
export default async function Page({searchParams}:{searchParams:Promise<{status?:string|string[]}>}) {
  const {status}=await searchParams;
  const selected:StudentStatus|''=status==='READY'||status==='ACTIVE'||status==='PAUSED'||status==='WITHDRAWN'||status==='GRADUATED'?status:'';
  return <Dashboard page="students" studentStatus={selected}/>;
}
