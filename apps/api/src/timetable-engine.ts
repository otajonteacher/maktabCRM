// Pure scheduling rules. IDs and resource details are resolved by the server.
export type TSlot={id:string;weekday:number;ordinal:number;startMinute:number;endMinute:number};
export type TClass={id:string;code:string;grade:number;shift:string;capacity:number;count:number;mainRoomId:string|null;homeroom:string};
export type TMember={name?:string;id:string;teacherId:string|null;teacher:string;capacity:number;roomId:string|null};
export type TSource={id:string;mode:string;subject:{id:string;name:string;code:string};classIds:string[];planIds:string[];hours:number;members:TMember[];slots:TSlot[];problems:string[];requiredRoomType:string|null};
export type TEntry={id:string;sourceId:string;weekday:number;ordinal:number;rooms:{memberId:string;roomId:string}[];manual:boolean};
export type TRoom={id:string;name:string;code:string;capacity:number;type:string};
export type TPolicy={daysOff:{teacherId:string;days:number[]}[];roomTypes:{subjectId:string;type:string}[]};
export type TIssue={kind:'ERROR'|'WARNING';code:string;message:string;sourceId?:string;entryId?:string};
export type TOccupied={id:string;weekday:number;startMinute:number;endMinute:number;teacherId:string;roomId:string;classIds:string[]};
export type TContext={sources:TSource[];classes:TClass[];rooms:TRoom[];policy:TPolicy;occupied:TOccupied[]};
export function entrySlot(s:TSource,e:Pick<TEntry,'weekday'|'ordinal'>){return s.slots.find(x=>x.weekday===e.weekday&&x.ordinal===e.ordinal)}
const overlap=(a:{startMinute:number;endMinute:number},b:{startMinute:number;endMinute:number})=>a.startMinute<b.endMinute&&b.startMinute<a.endMinute;
export function validateTimetable(c:TContext,entries:TEntry[],complete=false):TIssue[]{
 const issues:TIssue[]=[],sources=new Map(c.sources.map(s=>[s.id,s])),rooms=new Map(c.rooms.map(r=>[r.id,r])),counts=new Map<string,number>(),seen=new Set<string>();
 const placed:{e:TEntry;s:TSource;slot:TSlot}[]=[];
 for(const e of entries){
  const s=sources.get(e.sourceId),slot=s&&entrySlot(s,e);const error=(code:string,message:string)=>issues.push({kind:'ERROR',code,message,sourceId:e.sourceId,entryId:e.id});
  if(seen.has(e.id)){error('DUPLICATE','Dars identifikatori takrorlangan.');continue}seen.add(e.id);
  if(!s||!slot){error('SOURCE','Fan rejasi yoki barcha sinflarning bir vaqtdagi dars vaqti topilmadi.');continue}
  if(s.problems.length){for(const p of s.problems)error('SOURCE',p);continue}
  counts.set(s.id,(counts.get(s.id)??0)+1);
  if(e.rooms.length!==s.members.length||new Set(e.rooms.map(r=>r.memberId)).size!==s.members.length||e.rooms.some(r=>!s.members.some(m=>m.id===r.memberId))){error('ROOM','Barcha guruhlar uchun bittadan xona tanlang.');continue}
  const localTeachers=new Set<string>(),localRooms=new Set<string>();
  for(const m of s.members){const room=rooms.get(e.rooms.find(r=>r.memberId===m.id)!.roomId);
   if(!m.teacherId){error('TEACHER','Guruh yoki fan rejasiga o‘qituvchi biriktirilmagan.');continue}
   if(localTeachers.has(m.teacherId))error('TEACHER',m.teacher+' bir vaqtda ikki guruhga dars bera olmaydi.');localTeachers.add(m.teacherId);
   if(c.policy.daysOff.some(d=>d.teacherId===m.teacherId&&d.days.includes(e.weekday)))error('DAY_OFF',m.teacher+' uchun bu kun dam kuni.');
   const type=s.requiredRoomType??c.policy.roomTypes.find(r=>r.subjectId===s.subject.id)?.type;
   if(!room||room.capacity<m.capacity||type&&room.type!==type)error('ROOM',s.subject.name+': xona turi yoki sig‘imi mos emas.');
   if(room&&localRooms.has(room.id))error('ROOM','Bir xonaga bir vaqtda ikki guruh joylanmaydi.');if(room)localRooms.add(room.id);
   for(const p of c.occupied)if(p.weekday===e.weekday&&overlap(p,slot)&&(p.teacherId===m.teacherId||p.roomId===room?.id||p.classIds.some(id=>s.classIds.includes(id))))error('PUBLISHED_CONFLICT','Nashr etilgan boshqa dars bilan o‘qituvchi, xona yoki sinf vaqti to‘qnashmoqda.');
  }
  for(const p of placed)if(p.slot.weekday===slot.weekday&&overlap(p.slot,slot)){
   if(s.classIds.some(id=>p.s.classIds.includes(id)))error('CLASS','Sinf bir vaqtda ikki darsda bo‘la olmaydi.');
   for(const m of s.members)if(m.teacherId&&p.s.members.some(n=>n.teacherId===m.teacherId))error('TEACHER',m.teacher+' bir vaqtda ikki joyda.');
   if(e.rooms.some(r=>p.e.rooms.some(t=>t.roomId===r.roomId)))error('ROOM','Xona bir vaqtda ikki darsga band.');
  }
  placed.push({e,s,slot});
 }
 for(const s of c.sources){const n=counts.get(s.id)??0;
  if(n>s.hours)issues.push({kind:'ERROR',code:'HOURS',sourceId:s.id,message:s.subject.name+': haftalik soat rejadan oshgan ('+n+' / '+s.hours+').'});
  if(complete&&(!s.hours||n!==s.hours||s.problems.length)){issues.push({kind:'ERROR',code:'INCOMPLETE',sourceId:s.id,message:s.subject.name+': '+(s.problems.join(' ')||(!s.hours?'Haftalik soatni belgilang.':n+' / '+s.hours+' dars joylangan.'))});}
  else if(n<s.hours)issues.push({kind:'WARNING',code:'MISSING',sourceId:s.id,message:s.subject.name+': '+(s.hours-n)+' soat joylanmagan.'});
 }
 for(const cl of c.classes)for(let day=1;day<=6;day++){const n=placed.filter(p=>p.e.weekday===day&&p.s.classIds.includes(cl.id)).length,max=cl.grade<=4?5:6;if(n>max)issues.push({kind:'WARNING',code:'DAILY',message:cl.code+': '+day+'-kuni '+n+' ta dars (tavsiya: '+max+').'});}
 return issues.filter((x,i,a)=>a.findIndex(y=>y.code===x.code&&y.entryId===x.entryId&&y.sourceId===x.sourceId&&y.message===x.message)===i);
}
export type AutoRules={dailyLimit:boolean;minimizeGaps:boolean;complexSubjects:boolean;subjectTwice:boolean;keepManual:boolean};
// Bounded greedy search with several deterministic restarts. No rule is relaxed
// to fabricate a complete result; a failed placement retains its real reason.
export function generateTimetable(c:TContext,current:TEntry[],classIds:string[],onlyEmpty:boolean,rules:AutoRules,id:()=>string){
 const chosen=new Set(classIds.length?classIds:c.classes.map(x=>x.id));
 const selected=c.sources.filter(s=>s.classIds.some(x=>chosen.has(x))),ids=new Set(selected.map(s=>s.id));
 const fixed=current.filter(e=>!ids.has(e.sourceId)||onlyEmpty||rules.keepManual&&e.manual);
 if(validateTimetable(c,fixed).some(i=>i.kind==='ERROR'))return {entries:current,issues:validateTimetable(c,fixed),placed:current.length,needed:c.sources.reduce((n,s)=>n+s.hours,0)};
 let best=fixed,effort=0;const sourceMap=new Map(c.sources.map(s=>[s.id,s]));
 for(let attempt=0;attempt<3;attempt++){
  const entries=[...fixed];
  const tasks=selected.flatMap(s=>Array.from({length:Math.max(0,s.hours-entries.filter(e=>e.sourceId===s.id).length)},(_,n)=>({s,n}))).sort((a,b)=>(b.s.members.length-a.s.members.length)||a.s.slots.length-b.s.slots.length||((a.n+attempt)%7-(b.n+attempt)%7)||a.s.id.localeCompare(b.s.id));
  for(const {s,n} of tasks){if(s.problems.length||!s.slots.length)continue;
   const candidates=s.slots.map(slot=>{const same=entries.filter(e=>e.weekday===slot.weekday&&sourceMap.get(e.sourceId)?.classIds.some(x=>s.classIds.includes(x)));const sameSubject=entries.filter(e=>e.weekday===slot.weekday&&e.sourceId===s.id).length;
    const complex=/(matem|algebr|fizik|kimyo|geometr)/i.test(s.subject.name),gap=same.length?Math.min(...same.map(e=>Math.abs(e.ordinal-slot.ordinal))):0;
    return {slot,score:same.length*10+sameSubject*12+(rules.complexSubjects&&complex&&(slot.ordinal<2||slot.ordinal>4)?35:0)+(rules.minimizeGaps?gap*4:0)+((slot.weekday+attempt+n)%6)};
   }).sort((a,b)=>a.score-b.score||a.slot.ordinal-b.slot.ordinal);
   for(const {slot} of candidates){if(++effort>60000)break;
    if(rules.dailyLimit&&s.classIds.some(cid=>entries.filter(e=>e.weekday===slot.weekday&&sourceMap.get(e.sourceId)?.classIds.includes(cid)).length>=(c.classes.find(x=>x.id===cid)!.grade<=4?5:6)))continue;
    if(rules.subjectTwice&&entries.filter(e=>e.sourceId===s.id&&e.weekday===slot.weekday).length>=2)continue;
    const rooms:{memberId:string;roomId:string}[]=[];let blocked=false;
    for(const m of s.members){const type=s.requiredRoomType??c.policy.roomTypes.find(r=>r.subjectId===s.subject.id)?.type;
     const choices=c.rooms.filter(r=>r.capacity>=m.capacity&&(!type||r.type===type)&&!rooms.some(x=>x.roomId===r.id)).sort((a,b)=>Number(b.id===m.roomId)-Number(a.id===m.roomId)||a.capacity-b.capacity||a.code.localeCompare(b.code));
     const room=choices.find(r=>!c.occupied.some(o=>o.weekday===slot.weekday&&overlap(o,slot)&&(o.roomId===r.id||o.teacherId===m.teacherId||o.classIds.some(x=>s.classIds.includes(x))))&&!entries.some(e=>{const es=sourceMap.get(e.sourceId),st=es&&entrySlot(es,e);return !!st&&st.weekday===slot.weekday&&overlap(st,slot)&&(e.rooms.some(t=>t.roomId===r.id)||es!.members.some(t=>t.teacherId===m.teacherId)||es!.classIds.some(x=>s.classIds.includes(x)))}));
     if(!room||!m.teacherId||c.policy.daysOff.some(d=>d.teacherId===m.teacherId&&d.days.includes(slot.weekday))){blocked=true;break}rooms.push({memberId:m.id,roomId:room.id});
    }
    if(blocked||new Set(s.members.map(m=>m.teacherId)).size!==s.members.length)continue;
    entries.push({id:id(),sourceId:s.id,weekday:slot.weekday,ordinal:slot.ordinal,rooms,manual:false});break;
   }
  }
  if(entries.length>best.length)best=entries;if(effort>60000)break;
 }
 const issues=validateTimetable(c,best);
 for(const s of selected){const n=best.filter(e=>e.sourceId===s.id).length;if(n<s.hours)issues.push({kind:'WARNING',code:'UNPLACED',sourceId:s.id,message:s.subject.name+': '+(s.hours-n)+' dars joylanmadi. '+(s.problems.join(' ')||(!s.slots.length?'Sinflar uchun umumiy dars vaqti topilmadi.':'Mos xona, o‘qituvchi yoki umumiy bo‘sh vaqt yetmadi.'))});}
 return {entries:best,issues,placed:best.length,needed:c.sources.reduce((n,s)=>n+s.hours,0)};
}
