import {notFound} from 'next/navigation';
import {Dashboard} from '@/components/dashboard';
export default async function Page({params}:{params:Promise<{view:string}>}){const {view}=await params;if(!["criteria", "evaluation", "results", "archive"].includes(view))notFound();return <Dashboard page="kpi" communityView={view}/>;}
