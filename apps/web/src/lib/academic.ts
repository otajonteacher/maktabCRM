export type AcademicKind = 'years' | 'terms' | 'subjects' | 'rooms' | 'classes';
export type AcademicRecord = {
  id:string; version:number; name?:string; code?:string; startDate?:string; endDate?:string; status?:string;
  academicYearId?:string; order?:number; capacity?:number; type?:string; active?:boolean; grade?:number;
  label?:string; shift?:string; mainRoomId?:string|null;
};
export type AcademicPage = {items:AcademicRecord[];total:number;nextCursor:string|null};
export type AcademicSummary = {year:AcademicRecord|null;classes:number;subjects:number;rooms:number};
export const academicNames = {years:'O‘quv yillari',terms:'Choraklar',subjects:'Fanlar',rooms:'Xonalar',classes:'Sinflar'};
export const statusNames:Record<string,string> = {DRAFT:'Qoralama',ACTIVE:'Faol',CLOSED:'Yopilgan',ARCHIVED:'Arxiv',PLANNED:'Rejalashtirilgan',OPEN:'Ochiq'};
export const shiftNames:Record<string,string> = {MORNING:'1-smena',AFTERNOON:'2-smena',FULL_DAY:'To‘liq kun'};
export const roomNames:Record<string,string> = {GENERAL:'Dars xonasi',COMPUTER:'Kompyuter xonasi',LAB:'Laboratoriya',SPORT:'Sport xonasi',OTHER:'Boshqa'};
export function dateInput(value?:string) {return value?.slice(0,10)??'';}
export function civilDate(value?:string) {const v=dateInput(value);return v?v.split('-').reverse().join('.'):'—';}
export function recordName(row:AcademicRecord) {return row.name??`${row.grade}-${row.label}`;}
