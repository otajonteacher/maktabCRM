import {api} from './api';
export type StaffAccess={allowed:boolean;canExport:boolean;canIssue:boolean};
export type StaffLogin={id:string;name:string;login:string;role:string;active:boolean;mustChangePassword:boolean;version:number};
export type IssuedCards={cards:(Pick<StaffLogin,'id'|'name'|'login'|'role'|'version'>&{password:string})[];pdf:string;skipped?:number;pendingTeachers?:boolean};
export function randomTemporaryPassword(){
 const random=(bound:number)=>{const limit=Math.floor(4294967296/bound)*bound,value=new Uint32Array(1);do{crypto.getRandomValues(value)}while(value[0]>=limit);return value[0]%bound};
 const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','@#%!?'],alphabet=groups.join(''),chars=groups.map(g=>g[random(g.length)]);
 while(chars.length<14)chars.push(alphabet[random(alphabet.length)]);
 for(let i=chars.length-1;i>0;i--){const j=random(i+1);[chars[i],chars[j]]=[chars[j],chars[i]]}
 return chars.join('');
}
export function savePdf(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function saveIssuedPdf(pdf:string,pendingTeachers=false){const data=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0));savePdf(new Blob([data],{type:'application/pdf'}),pendingTeachers?'paroli-almashtirilmagan-oqituvchilar-kartalari.pdf':'vaqtinchalik-kirish-kartalari.pdf')}
export async function exportLogins(ids:string[]){
 const csrf=await api<{token:string}>('/auth/csrf');
 const response=await fetch('/api/staff-access/export',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json','x-csrf-token':csrf.token},body:JSON.stringify({ids})});
 if(!response.ok){if(response.status===401)window.location.assign('/login');const e=await response.json().catch(()=>({}));throw Error(typeof e.message==='string'?e.message:'PDF olinmadi.')}
 savePdf(await response.blob(),'xodim-login-kartalari.pdf');
}
