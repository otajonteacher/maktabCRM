import {redirect} from "next/navigation";
export default async function PlansPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){const p=await searchParams,q=new URLSearchParams();for(const k of ["yearId","classId","subjectId"]){const v=p[k];if(typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v))q.set(k,v)}redirect("/dashboard/groups/list"+(q.size?"?"+q:""));}
