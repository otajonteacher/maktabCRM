import { roleNames } from "./security-studio";

export const staffTypes={
 TEACHER:roleNames.TEACHER,HOMEROOM:roleNames.HOMEROOM,MMIBDO:'MMIBDO‘',OIBDO:'O‘IBDO‘',
 ACCOUNTANT:roleNames.ACCOUNTANT,CASHIER:roleNames.CASHIER,RECEPTION:roleNames.RECEPTION,
 ADMIN:roleNames.ADMIN,AUDITOR:roleNames.AUDITOR,LIMITED:roleNames.LIMITED,OTHER:'Boshqa',
} as const;
export const ordinaryStaffTypes=['TEACHER','LIMITED','OTHER'];
export const newStaffTypes=['HOMEROOM','RECEPTION','ADMIN','AUDITOR','LIMITED'];
export const isTeachingStaffType=(type:string)=>type==='TEACHER'||type==='HOMEROOM';
export const staffStates={ACTIVE:'Faol',ON_LEAVE:'Ta’tilda',PROBATION:'Sinovda',LEFT:'Ishdan ketgan'} as const;
export type StaffType=keyof typeof staffTypes;
export type StaffState=keyof typeof staffStates;
export type StaffSubject={id:string;code:string;name:string;active:boolean};
export type StaffDirectoryRow={birthDate?:string|null;id:string;employeeNo:string;firstName:string;lastName:string;middleName:string;middleNameMissing:boolean;phone:string;staffType:StaffType;employmentStatus:StaffState;startDate:string;endDate:string|null;active:boolean;version:number;subjects:{subject:StaffSubject}[]};
export type StaffFilters={q:string;staffType:string;employmentStatus:string};
export type StaffDirectoryPage={items:StaffDirectoryRow[];total:number;allTotal:number;page:number;pages:number;limit:number};
export const staffPhoneLabel=(phone:string)=>phone.replace(/^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/,'+998 $1 $2 $3 $4');
export function staffNationalPhone(value:string){const compact=value.replace(/[\s()-]/g,''),digits=compact.replace(/\D/g,'');return compact.startsWith('+998')||digits.length>9&&digits.startsWith('998')?digits.slice(3):digits}
export const staffToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export async function staffDownload(path:string,filename:string,body?:unknown){
 const headers=new Headers();if(body!==undefined){const csrf=await fetch('/api/auth/csrf',{cache:'no-store',credentials:'same-origin'});if(!csrf.ok)throw Error('Sessiyani tekshiring.');headers.set('x-csrf-token',(await csrf.json()).token);headers.set('content-type','application/json')}
 const response=await fetch('/api'+path,{method:body===undefined?'GET':'POST',headers,credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!response.ok){if(response.status===401)window.location.assign('/login');const error=await response.json().catch(()=>({}));throw Error(typeof error.message==='string'?error.message:'Fayl yuklab olinmadi.')}
 const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
