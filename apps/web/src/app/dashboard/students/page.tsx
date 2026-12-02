import { Dashboard } from "@/components/dashboard";
import type { StudentStatus } from "@/lib/students";
export default async function Page({searchParams}:{searchParams:Promise<{status?:string|string[];tab?:string|string[];pupil?:string|string[]}>}) {
  const {status,tab,pupil}=await searchParams;
  const selected:StudentStatus|''=status==='READY'||status==='ACTIVE'||status==='PAUSED'||status==='WITHDRAWN'||status==='GRADUATED'?status:'';
  return <Dashboard page="students" studentStatus={selected} studentAccess={tab==='access'} accessPupil={typeof pupil==='string' && /^[a-f0-9-]{36}$/i.test(pupil)?pupil:undefined}/>;
}
