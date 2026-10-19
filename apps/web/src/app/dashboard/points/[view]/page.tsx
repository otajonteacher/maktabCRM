import {notFound} from 'next/navigation';
import {Dashboard} from '@/components/dashboard';
export default async function Page({params}:{params:Promise<{view:string}>}){const {view}=await params;if(!["penalty-criteria", "penalties", "reward-criteria", "rewards"].includes(view))notFound();return <Dashboard page="points" communityView={view}/>;}
