import {Dashboard} from '@/components/dashboard';
export default async function Page({searchParams}:{searchParams:Promise<{tab?:string}>}){
 const {tab}=await searchParams;
 return <Dashboard page="messages" communityView={tab==='settings'?'settings':''}/>;
}
