import {Dashboard} from '@/components/dashboard';
import type {AcademicKind} from '@/lib/academic';
export default async function Page({searchParams}:{searchParams:Promise<{section?:string|string[]}>}) {
  const {section}=await searchParams;
  const kind:AcademicKind=section==='terms'||section==='subjects'||section==='rooms'?section:'years';
  return <Dashboard page="academic" academicKind={kind}/>;
}
