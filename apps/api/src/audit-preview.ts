/** Small, allowlisted home projection. Private notes and arbitrary JSON never leave this mapper. */
export type AuditRow={id:string;actorName:string;actorRole:string;action:string;entityId:string;before:Record<string,unknown>|null;after:Record<string,unknown>|null;reason:string|null;createdAt:Date};
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const text=(value:unknown)=>typeof value==='string'?value.slice(0,140):typeof value==='number'&&Number.isFinite(value)?String(value):typeof value==='boolean'?(value?'Ha':'Yo‘q'):'—';
const names:Record<string,string>={DIRECTOR:'Direktor',TEACHER:'O‘qituvchi',ASSISTANT:'Yordamchi',ACCOUNTANT:'Buxgalter',PARENT:'Ota-ona',STUDENT:'O‘quvchi',ACTIVE:'Faol',CLOSED:'Yopilgan',OPEN:'Ochiq',DRAFT:'Qoralama',APPROVED:'Tasdiqlangan',REJECTED:'Rad etilgan',VOIDED:'Bekor qilingan',PRESENT:'Keldi',ABSENT:'Kelmadi',LATE:'Kechikdi',UNKNOWN:'Belgilanmagan'};
const value=(v:unknown)=>typeof v==='string'?names[v]||text(v):text(v);
const money=(v:unknown)=>typeof v==='string'&&/^-?\d{1,18}(\.\d{1,2})?$/.test(v)?v.replace(/\B(?=(\d{3})+(?!\d))/g,' ').replace('.',',')+' so‘m':null;
const actionPoint=(action:string,before:Record<string,unknown>,after:Record<string,unknown>)=>action==='STUDENT_POINT_VOIDED'?before:after;
export function auditPreview(row:AuditRow,context?:string){
 const before=object(row.before),after=object(row.after),point=actionPoint(row.action,before,after),marks=Array.isArray(after.marks)?after.marks:[],attendance=Array.isArray(after.attendance)?after.attendance:[],action=row.action;
 let category=action.startsWith('FINANCE_')?'Moliya':action.startsWith('STUDENT_POINT_')?(point.kind==='REWARD'?'Rag‘bat':'Jarima'):action.startsWith('JOURNAL_')?(marks.length?'Baho':attendance.length?'Davomat':'Jurnal'):action.includes('PERMISSION')||action.startsWith('USER_')?'Huquq':/LOGIN|MFA|ACCESS|LOGOUT|SECURITY/.test(action)?'Xavfsizlik':'Tizim';
 let summary='Amal qayd etildi';
 if(action==='JOURNAL_SAVED'){
  const mark=object(marks[0]),old=object(mark.before),next=object(mark.after),score=(m:Record<string,unknown>)=>m.status==='VOIDED'?'Bekor qilingan':typeof m.score==='number'?text(m.score):'—';
  summary=[marks.length===1?score(old)+' → '+score(next):marks.length?marks.length+' ta baho':'',attendance.length?attendance.length+' ta davomat yozuvi':'',before.topic!==after.topic&&after.topic!==undefined?'Dars mavzusi yangilandi':''].filter(Boolean).join(' · ')||'Dars ma’lumoti yangilandi';
 }else if(action.startsWith('STUDENT_POINT_')&&typeof point.points==='number')summary=(point.kind==='PENALTY'?'−':'+')+point.points+' ball'+(action.endsWith('VOIDED')?' · bekor qilindi':'');
 else if(action.startsWith('FINANCE_')){
  const key=['amount','total','debtDelta','cashDelta'].find(k=>money(after[k]));
  if(key){const old=money(before[key]),next=money(after[key])!;summary=old?old+' → '+next:next}
  else if(after.kind==='PERCENT'&&typeof after.value==='string'&&/^\d+(\.\d{1,2})?$/.test(after.value))summary=after.value+'%';
  else if(after.status!==undefined)summary=value(before.status)+' → '+value(after.status);
 }else{
  const fields:Record<string,string>={role:'Rol',status:'Holat',active:'Faollik',canRead:'Ko‘rish',canWrite:'O‘zgartirish',canExport:'Eksport',canCorrect:'Tuzatish',canReopen:'Qayta ochish'};
  const changes=Object.keys(fields).filter(k=>after[k]!==undefined&&JSON.stringify(before[k])!==JSON.stringify(after[k])).slice(0,3).map(k=>fields[k]+': '+value(before[k])+' → '+value(after[k]));
  if(changes.length)summary=changes.join(' · ');
 }
 const label=[after.code,after.name,after.title,after.studentNo,after.employeeNo,before.code,before.name].find(v=>typeof v==='string'&&v.trim());
 const fallback=action.startsWith('JOURNAL_')?'Jurnal darsi':action.startsWith('STUDENT_POINT_')?'O‘quvchi balli':category==='Moliya'?'Moliyaviy yozuv':category==='Huquq'?'Foydalanuvchi':row.entityId==='school'?'Maktab sozlamalari':'Tizim yozuvi';
 return {id:row.id,actorName:row.actorName,actorRole:row.actorRole,action,createdAt:row.createdAt,object:context||(label?text(label):fallback),summary,category};
}
