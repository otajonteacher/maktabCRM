import {effectiveDay} from './schedule-effective';
import {Body,CanActivate,Controller,ExecutionContext,ForbiddenException,Get,Injectable,NotFoundException,Post,Req,Res,UseGuards} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {randomUUID,createHash} from 'node:crypto';
import {Response} from 'express';
import {Database} from './database';
import {JournalService} from './journal';
import {ScheduleService} from './schedule';
import {AuthRequest,Authenticated} from './security';
import {SettingsError} from './settings-rules';
import {audit} from './audit';
import {dateOnly,nextDate,schoolToday} from './student-rules';
import {scheduleDbError} from './schedule-rules';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
import {zipParts} from './teacher-xlsx';
import * as D from './timetable-dto';
import {GroupService} from './groups';
import {teacherFor} from './group-rules';
import {TClass,TContext,TEntry,TMember,TPolicy,TSource,TSlot,entrySlot,generateTimetable,validateTimetable} from './timetable-engine';
type Tx=Prisma.TransactionClient;
const person={id:true,firstName:true,lastName:true} as const;
const name=(p:{firstName:string;lastName:string}|null)=>p?p.lastName+' '+p.firstName:'';
const stamp=(d:Date)=>d.toISOString().slice(0,10);
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const json=(x:unknown)=>JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue;
const deputy=()=>({active:true,employmentStatus:'ACTIVE',staffType:{in:['MMIBDO','OIBDO']},startDate:{lte:dateOnly(schoolToday())},OR:[{endDate:null},{endDate:{gte:dateOnly(schoolToday())}}]});
const limit=(n:number,max:number)=>{if(n>max)throw new SettingsError('Jadval hajmi chegaradan oshdi. Davr yoki tanlovni qisqartiring.',413)};
const normalizedShift=(s:string)=>s==='FULL_DAY'?'MORNING':s;
@Injectable()
export class TimetableService {
 constructor(private db:Database,private journal:JournalService,private schedule:ScheduleService,private groups:GroupService){}
 async manage(tx:Tx,r:AuthRequest){if(r.actor.role==='DIRECTOR'||r.technicalAdmin)return true;if(r.actor.role==='ASSISTANT'&&await tx.staffProfile.count({where:{schoolId:r.actor.schoolId,userId:r.actor.id,...deputy()}}))return true;return false;}
 async run<T>(r:AuthRequest,work:(tx:Tx)=>Promise<T>,write=false){try{return await this.journal.transaction(r,async tx=>{if(!await this.manage(tx,r))throw new ForbiddenException();return work(tx)},!write)}catch(e){throw scheduleDbError(e)??e}}
 async record(tx:Tx,r:AuthRequest,action:string,id:string,after:unknown,reason?:string){await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action,entityId:id,after:json(after),...(reason?{reason}:{})})}
 async access(r:AuthRequest){return this.journal.transaction(r,async tx=>({manage:await this.manage(tx,r),personal:['TEACHER','PARENT','STUDENT'].includes(r.actor.role)}),true)}
 async meta(r:AuthRequest,b:D.TimetableMeta){return this.run(r,async tx=>{
  const years=await tx.academicYear.findMany({where:{schoolId:r.actor.schoolId},select:{id:true,name:true,status:true,startDate:true,endDate:true},orderBy:{startDate:'desc'},take:51});limit(years.length,50);
  const year=b.yearId?years.find(y=>y.id===b.yearId):years.find(y=>y.status==='ACTIVE')??years[0];if(b.yearId&&!year)throw new NotFoundException();
  const terms=year?await tx.term.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id},select:{id:true,name:true,order:true,status:true,startDate:true,endDate:true},orderBy:{order:'asc'},take:20}):[];
  return {years,year:year??null,terms,manage:true};
 })}
 async context(tx:Tx,r:AuthRequest,b:D.TimetablePeriod){
  const sid=r.actor.schoolId,year=await tx.academicYear.findFirst({where:{id:b.yearId,schoolId:sid},select:{id:true,name:true,status:true,startDate:true,endDate:true}});if(!year)throw new NotFoundException();
  const terms=await tx.term.findMany({where:{schoolId:sid,academicYearId:year.id},orderBy:{order:'asc'},select:{id:true,name:true,status:true,startDate:true,endDate:true},take:20}),term=b.termId?terms.find(t=>t.id===b.termId):null;if(b.termId&&!term)throw new NotFoundException();
  const periodStart=term?.startDate??year.startDate,periodEnd=nextDate(term?.endDate??year.endDate),today=dateOnly(schoolToday()),editable=year.status==='ACTIVE'&&term?.status!=='CLOSED'&&periodEnd>today;
  const start=editable&&today>periodStart?today:periodStart,end=periodEnd;
  const [rawClasses,rooms,teachers,plans,bells,policyRow,calendar,subjects]=await Promise.all([
   tx.schoolClass.findMany({
    where:{schoolId:sid,academicYearId:year.id,active:true},orderBy:[{grade:'asc'},{label:'asc'}],take:1001,
    select:{id:true,code:true,grade:true,shift:true,capacity:true,mainRoomId:true,homeroomTeacher:{select:person},
     _count:{select:{enrollments:{where:{startDate:{lt:end},endDate:{gt:start},student:{status:{in:['ACTIVE','PROBATION']}}}}}}
    }
   }),
   tx.room.findMany({where:{schoolId:sid,active:true,state:'ACTIVE'},orderBy:{code:'asc'},take:1001,select:{id:true,code:true,name:true,type:true,capacity:true}}),
   tx.staffProfile.findMany({where:{schoolId:sid,kind:'TEACHER',active:true},take:1001,select:{...person,employmentStatus:true,startDate:true,endDate:true,subjects:{where:{active:true},select:{subjectId:true}}}}),
   tx.classTeachingPlan.findMany({where:{schoolId:sid,schoolClass:{academicYearId:year.id,active:true},startDate:{lte:start},endDate:{gt:start},subject:{active:true}},take:2001,select:{id:true,classId:true,subjectId:true,schemeId:true,mode:true,teacherId:true,startDate:true,endDate:true,weeklyHours:true,version:true,subject:{select:{id:true,name:true,code:true}}}}),
   this.schedule.list(r,{academicYearId:year.id},tx).then(x=>x.items),
   tx.timetablePolicy.findUnique({where:{academicYearId:year.id}}),
   tx.scheduleLesson.findMany({where:{schoolId:sid,slot:{schedule:{academicYearId:year.id}},startDate:{lt:end},endDate:{gt:start}},take:5001,orderBy:{id:'asc'},select:{id:true,version:true,seriesId:true,planId:true,groupId:true,teacherId:true,roomId:true,startDate:true,endDate:true,termId:true,slot:{select:{id:true,weekday:true,ordinal:true,startMinute:true,endMinute:true}},plan:{select:{classId:true}},group:{select:{schemeId:true,scheme:{select:{plans:{select:{classId:true}}}}}}}}),
   tx.subject.findMany({where:{schoolId:sid,active:true,state:'ACTIVE'},select:{id:true,name:true,code:true},orderBy:{name:'asc'},take:2001}),
  ]);
  limit(subjects.length,2000);limit(rawClasses.length,1000);limit(rooms.length,1000);limit(teachers.length,1000);limit(plans.length,2000);limit(calendar.length,5000);
  const classes:TClass[]=rawClasses.map(c=>({id:c.id,code:c.code,grade:c.grade,shift:c.shift,capacity:c.capacity,count:c._count.enrollments,mainRoomId:c.mainRoomId,homeroom:name(c.homeroomTeacher)}));
  const groups=await tx.teachingGroup.findMany({where:{schoolId:sid,schemeId:{in:[...new Set(plans.flatMap(p=>p.schemeId?[p.schemeId]:[]))]},active:true,deletedAt:null,startDate:{lte:start},endDate:{gt:start}},take:2001,orderBy:{code:'asc'},select:{id:true,schemeId:true,name:true,capacity:true,roomId:true,startDate:true,endDate:true,teachers:{where:{startDate:{lte:start},endDate:{gte:end}},select:{teacherId:true}}}});limit(groups.length,2000);
  const profiles=classes.map(cl=>({classId:cl.id,bell:bells.filter(x=>x.shift===cl.shift&&x.startDate<=start&&x.endDate>=end&&(x.allClasses||x.classes.some(k=>k.classId===cl.id))).sort((a,b)=>Number(a.allClasses)-Number(b.allClasses))[0]??null}));
  const requirements=await tx.teachingRequirement.findMany({where:{schoolId:sid,classId:{in:classes.map(c=>c.id)}},take:4001});limit(requirements.length,4000);
  const teacherMap=new Map(teachers.map(t=>[t.id,t]));
  const member=(id:string,teacherId:string|null,capacity:number,roomId:string|null,subjectId:string,problems:string[],label='Butun sinf'):TMember=>{const t=teacherId?teacherMap.get(teacherId):null;if(!t||!['ACTIVE','PROBATION'].includes(t.employmentStatus)||t.startDate>start||t.endDate&&nextDate(t.endDate)<end||!t.subjects.some(x=>x.subjectId===subjectId))problems.push('Davrga mos malakali o‘qituvchi biriktirilmagan.');return {id,name:label,teacherId:teacherId??null,teacher:name(t??null),capacity,roomId}};
  const sources:TSource[]=[];const used=new Set<string>();
  for(const p of plans){const id=p.schemeId??p.id;if(used.has(id))continue;used.add(id);const ps=p.schemeId?plans.filter(k=>k.schemeId===p.schemeId):[p],classIds=[...new Set(ps.map(k=>k.classId))],problems:string[]=[];
   if(ps.some(k=>k.endDate<end))problems.push('Fan rejasi tanlangan davr oxirigacha amal qilmaydi.');
   if(new Set(ps.map(k=>k.weeklyHours)).size>1)problems.push('Bir vaqtda o‘tiladigan sinflarda haftalik soatlar teng bo‘lsin.');
   if(editable)for(const classId of classIds){const planned=requirements.find(q=>q.classId===classId&&q.subjectId===p.subjectId)?.weeklyHours;if(planned){const allocated=plans.filter(q=>q.classId===classId&&q.subjectId===p.subjectId).reduce((n,q)=>n+q.weeklyHours,0);if(allocated!==planned)problems.push((classes.find(c=>c.id===classId)?.code??'Sinf')+': fan rejasi '+planned+' soat, biriktirish '+allocated+' soat.');}}
   const cs=classes.filter(c=>classIds.includes(c.id));if(new Set(cs.map(c=>normalizedShift(c.shift))).size>1)problems.push('Guruh sinflari bir smenada va bir vaqtda o‘qisin.');
   const members:TMember[]=p.schemeId?groups.filter(g=>g.schemeId===p.schemeId).map(g=>{if(g.endDate<end)problems.push('Guruhning amal qilish davri yetarli emas.');return member(g.id,g.teachers.length===1?g.teachers[0].teacherId:null,g.capacity,g.roomId,p.subjectId,problems,g.name)}):[member(p.id,p.teacherId,cs[0]?.capacity??1,cs[0]?.mainRoomId??null,p.subjectId,problems)];
   if(!members.length)problems.push('Sxemada faol guruh yo‘q.');
   const bs=classIds.map(cid=>profiles.find(x=>x.classId===cid)?.bell);let slots:TSlot[]=[];
   if(bs.every(x=>!!x)&&bs.length){slots=bs[0]!.slots.filter(slot=>bs.every(x=>x!.slots.some(y=>y.weekday===slot.weekday&&y.startMinute===slot.startMinute&&y.endMinute===slot.endMinute)));}else problems.push('Dars vaqtlari tanlangan davrni to‘liq qamrab olmaydi.');
   const requiredRoomType=/(informat|dasturl|computer|kompyuter)/i.test(p.subject.name+' '+p.subject.code)?'COMPUTER':/(jismon|sport)/i.test(p.subject.name+' '+p.subject.code)?'SPORT':null;
   sources.push({id,mode:p.mode,subject:p.subject,classIds,planIds:ps.map(k=>k.id),hours:p.weeklyHours,members,slots,problems:[...new Set(problems)],requiredRoomType});
  }
  const sourceMap=new Map(sources.map(s=>[s.id,s])),seed:TEntry[]=[],seedMap=new Map<string,TEntry>();
  for(const l of calendar){if(l.startDate>start||l.endDate<=start)continue;const sourceId=l.group?.schemeId??l.planId,s=sourceId&&sourceMap.get(sourceId);if(!s)continue;const slot=s.slots.find(x=>x.weekday===l.slot.weekday&&x.startMinute===l.slot.startMinute&&x.endMinute===l.slot.endMinute);if(!slot)continue;const key=s.id+':'+slot.weekday+':'+slot.ordinal;let e=seedMap.get(key);if(!e){e={id:l.id,sourceId:s.id,weekday:slot.weekday,ordinal:slot.ordinal,rooms:[],manual:true};seed.push(e);seedMap.set(key,e);}const memberId=l.groupId??l.planId!;if(!e.rooms.some(r=>r.memberId===memberId))e.rooms.push({memberId,roomId:l.roomId});}
  const policy=(policyRow?.rules??{daysOff:[],roomTypes:[]}) as unknown as TPolicy;
  const fingerprint=hash(calendar.map(l=>({id:l.id,version:l.version,startDate:stamp(l.startDate),endDate:stamp(l.endDate),teacherId:l.teacherId,roomId:l.roomId,slotId:l.slot.id})));
  const periodKey=term?.id??'YEAR',draft=await tx.timetableDraft.findUnique({where:{schoolId_academicYearId_periodKey:{schoolId:sid,academicYearId:year.id,periodKey}}});
  return {subjects,year,term,terms,start,end,editable,periodKey,classes,rooms,teachers:teachers.map(t=>({...person,...t,subjects:t.subjects.map(s=>s.subjectId)})),sources,profiles,bells,policy,policyVersion:policyRow?.version??0,calendar,seed,fingerprint,draft,plans,occupied:[] as TContext['occupied']};
 }
 publicBoard(c:Awaited<ReturnType<TimetableService['context']>>){const entries=(c.draft?.entries??c.seed) as unknown as TEntry[];return {subjects:c.subjects,classSubjects:(c.policy as TPolicy & {classSubjects?:{classId:string;subjectIds:string[]}[]}).classSubjects??[],year:c.year,term:c.term,startDate:stamp(c.start),endDate:stamp(new Date(c.end.getTime()-86400000)),editable:c.editable,classes:c.classes,rooms:c.rooms,teachers:c.teachers.map(t=>({id:t.id,firstName:t.firstName,lastName:t.lastName})),sources:c.sources,profiles:c.profiles.map(x=>({classId:x.classId,bell:x.bell?{id:x.bell.id,version:x.bell.version,weekDays:x.bell.weekDays,slots:x.bell.slots}:null})),policy:c.policy,policyVersion:c.policyVersion,planVersions:c.plans.map(p=>({id:p.id,version:p.version})),version:c.draft?.version??0,baseHash:c.draft?.baseHash??c.fingerprint,fingerprint:c.fingerprint,stale:!!c.draft&&c.draft.baseHash!==c.fingerprint,status:c.draft?.status??(c.seed.length?'PUBLISHED':'DRAFT'),entries,issues:validateTimetable(c,entries),timesFingerprint:hash([...c.bells].sort((a,b)=>a.id.localeCompare(b.id)))}}
 board(r:AuthRequest,b:D.TimetablePeriod){return this.run(r,async tx=>this.publicBoard(await this.context(tx,r,b)))}
 checkEditable(c:{editable:boolean}){if(!c.editable)throw new SettingsError('Yopilgan yoki tugagan davr faqat ko‘riladi.',409)}
 checkVersion(c:Awaited<ReturnType<TimetableService['context']>>,b:{version:number;baseHash?:string}){if((c.draft?.version??0)!==b.version||b.baseHash!==undefined&&b.baseHash!==(c.draft?.baseHash??c.fingerprint))throw new SettingsError('Qoralama boshqa xodim tomonidan yangilangan. Qayta oching.',409)}
 async writeDraft(tx:Tx,r:AuthRequest,c:Awaited<ReturnType<TimetableService['context']>>,entries:TEntry[],action='TIMETABLE_SAVED',reset=false,reason?:string){
  const data={entries:json(entries),baseHash:reset?c.fingerprint:c.draft?.baseHash??c.fingerprint,status:'DRAFT',updatedAt:new Date()};
  const d=c.draft?await tx.timetableDraft.update({where:{id:c.draft.id,version:c.draft.version},data:{...data,version:{increment:1}}}):await tx.timetableDraft.create({data:{id:randomUUID(),schoolId:r.actor.schoolId,academicYearId:c.year.id,periodKey:c.periodKey,version:1,...data}});
  await this.record(tx,r,action,d.id,{version:d.version,entries:entries.length,periodKey:c.periodKey},reason);return d;
 }
 preview(r:AuthRequest,b:D.TimetableSave){return this.run(r,async tx=>{const c=await this.context(tx,r,b);this.checkVersion(c,b);return {issues:validateTimetable(c,b.entries)}})}
 save(r:AuthRequest,b:D.TimetableSave){return this.run(r,async tx=>{const c=await this.context(tx,r,b);this.checkEditable(c);this.checkVersion(c,b);const bad=validateTimetable(c,b.entries).find(x=>x.kind==='ERROR');if(bad)throw new SettingsError(bad.message,409);await this.writeDraft(tx,r,c,b.entries);return this.publicBoard(await this.context(tx,r,b))},true)}
 reset(r:AuthRequest,b:D.TimetableReason){return this.run(r,async tx=>{const c=await this.context(tx,r,b);this.checkEditable(c);this.checkVersion(c,b);await this.writeDraft(tx,r,c,c.seed,'TIMETABLE_RESET',true,b.reason);return this.publicBoard(await this.context(tx,r,b))},true)}
 auto(r:AuthRequest,b:D.TimetableAuto){return this.run(r,async tx=>{const c=await this.context(tx,r,b);this.checkEditable(c);this.checkVersion(c,b);if(b.classIds.some(id=>!c.classes.some(x=>x.id===id)))throw new NotFoundException();limit(c.sources.reduce((n,s)=>n+s.hours,0),2000);const result=generateTimetable(c,b.entries,b.classIds,b.onlyEmpty,b,randomUUID);return result})}
 hours(r:AuthRequest,b:D.TimetableHours){return this.run(r,async tx=>{const c=await this.context(tx,r,b);this.checkEditable(c);const s=c.sources.find(s=>s.id===b.sourceId);if(!s)throw new NotFoundException();if(b.plans.length!==s.planIds.length||s.planIds.some(id=>!b.plans.some(p=>p.id===id&&c.plans.some(q=>q.id===id&&q.version===p.version))))throw new SettingsError('Fan rejasi o‘zgargan. Qayta oching.',409);for(const id of s.planIds)await tx.classTeachingPlan.update({where:{id},data:{weeklyHours:b.hours,version:{increment:1}}});await this.record(tx,r,'TIMETABLE_HOURS',s.id,{planIds:s.planIds,hours:b.hours,previous:c.plans.filter(p=>s.planIds.includes(p.id)).map(p=>({id:p.id,hours:p.weeklyHours,version:p.version}))});return this.publicBoard(await this.context(tx,r,b))},true)}
 policy(r:AuthRequest,b:D.TimetablePolicyBody){return this.run(r,async tx=>{const c=await this.context(tx,r,b);this.checkEditable(c);if(c.policyVersion!==b.version)throw new SettingsError('Qoidalar o‘zgargan. Qayta oching.',409);if(b.daysOff.some(d=>!c.teachers.some(t=>t.id===d.teacherId))||b.roomTypes.some(q=>!c.sources.some(s=>s.subject.id===q.subjectId)))throw new NotFoundException();if(b.roomTypes.some(rule=>c.sources.some(s=>s.subject.id===rule.subjectId&&s.requiredRoomType&&s.requiredRoomType!==rule.type)))throw new SettingsError('Informatika va sport fanlarining majburiy xona turini yumshatib bo‘lmaydi.',409);const rules={...c.policy,daysOff:b.daysOff,roomTypes:b.roomTypes};await tx.timetablePolicy.upsert({where:{academicYearId:b.yearId},create:{academicYearId:b.yearId,schoolId:r.actor.schoolId,version:1,rules:json(rules)},update:{rules:json(rules),version:{increment:1}}});await this.record(tx,r,'TIMETABLE_POLICY',b.yearId,{daysOff:b.daysOff,roomTypes:b.roomTypes});return this.publicBoard(await this.context(tx,r,b))},true)}
 publish(r:AuthRequest,b:D.TimetablePublish){if(r.technicalAdmin)throw new ForbiddenException();return this.run(r,async tx=>{
  const c=await this.context(tx,r,b);this.checkEditable(c);this.checkVersion(c,b);if(!c.draft||c.draft.baseHash!==c.fingerprint)throw new SettingsError('Nashr etilgan jadval o‘zgargan yoki qoralama saqlanmagan. Avval yangi holatni oling.',409);
  const effective=dateOnly(b.effectiveDate);if(effective<c.start||effective>=c.end)throw new SettingsError('Kuchga kirish sanasi bugundan oldin bo‘lmasin va davr ichida bo‘lsin.');
  const selected=new Set(b.classIds.length?b.classIds:c.classes.map(x=>x.id));if([...selected].some(id=>!c.classes.some(cl=>cl.id===id)))throw new NotFoundException();
  // Close shared level/class blocks as one unit, never only one source class.
  let grew=true;while(grew){grew=false;for(const s of c.sources)if(s.classIds.some(id=>selected.has(id)))for(const id of s.classIds)if(!selected.has(id)){selected.add(id);grew=true}}
  const sources=c.sources.filter(s=>s.classIds.some(id=>selected.has(id))),sourceIds=new Set(sources.map(s=>s.id)),entries=(c.draft.entries as unknown as TEntry[]).filter(e=>sourceIds.has(e.sourceId));
  const old=c.calendar.filter(l=>(l.plan?[l.plan.classId]:l.group?.scheme.plans.map(p=>p.classId)??[]).some(id=>selected.has(id))&&l.endDate>effective);
  const keep=c.calendar.filter(l=>!old.some(o=>o.id===l.id));
  const occupied=keep.map(l=>({id:l.id,weekday:l.slot.weekday,startMinute:l.slot.startMinute,endMinute:l.slot.endMinute,teacherId:l.teacherId,roomId:l.roomId,classIds:l.plan?[l.plan.classId]:l.group?.scheme.plans.map(p=>p.classId)??[]}));
  const issues=validateTimetable({...c,sources,occupied},entries,true);const bad=issues.find(i=>i.kind==='ERROR');if(bad)throw new SettingsError(bad.message,409);if(!sources.length)throw new SettingsError('Tanlangan sinflar uchun faol fan rejasi yo‘q.',409);
  for(const l of old){const endDate=l.startDate>effective?l.startDate:effective;await tx.scheduleLesson.update({where:{id:l.id,version:l.version},data:{endDate,version:{increment:1}}});}
  const periods=c.term?[c.term]:c.terms.filter(t=>t.endDate>=effective&&t.startDate<c.end&&t.status!=='CLOSED');if(!periods.length)throw new SettingsError('Nashr uchun choraklar belgilanmagan.',409);
  const rows:Prisma.ScheduleLessonCreateManyInput[]=[];
  for(const e of entries){const s=sources.find(s=>s.id===e.sourceId)!,slot=entrySlot(s,e)!;for(const term of periods){const from=new Date(Math.max(effective.getTime(),term.startDate.getTime())),to=new Date(Math.min(c.end.getTime(),nextDate(term.endDate).getTime()));if(from>=to||!this.hasDay(from,to,slot.weekday))continue;for(const m of s.members){const before=old.find(l=>(l.groupId??l.planId)===m.id&&l.slot.weekday===slot.weekday&&l.slot.ordinal===slot.ordinal);rows.push({id:randomUUID(),schoolId:r.actor.schoolId,termId:term.id,slotId:slot.id,planId:s.mode==='WHOLE_CLASS'?m.id:null,groupId:s.mode==='WHOLE_CLASS'?null:m.id,teacherId:m.teacherId!,roomId:e.rooms.find(x=>x.memberId===m.id)!.roomId,startDate:from,endDate:to,seriesId:before?.seriesId??randomUUID()})}}}
  limit(rows.length+keep.length,5000);if(rows.length)await tx.scheduleLesson.createMany({data:rows});
  const publication=await tx.timetablePublication.create({data:{id:randomUUID(),schoolId:r.actor.schoolId,draftId:c.draft.id,draftVersion:b.version,classIds:[...selected],effectiveDate:effective,entries:json(entries),actorId:r.actor.id,reason:b.reason}});
  await this.record(tx,r,'TIMETABLE_PUBLISHED',publication.id,{draftId:c.draft.id,version:b.version,classIds:[...selected],effectiveDate:b.effectiveDate,lessons:rows.length},b.reason);
  const fresh=await this.context(tx,r,b);await tx.timetableDraft.update({where:{id:c.draft.id,version:b.version},data:{baseHash:fresh.fingerprint,status:selected.size===c.classes.length?'PUBLISHED':'DRAFT',version:{increment:1},updatedAt:new Date()}});await this.record(tx,r,'TIMETABLE_PUBLISHED',c.draft.id,{publicationId:publication.id,version:b.version+1},b.reason);
  return {...this.publicBoard(await this.context(tx,r,b)),publicationId:publication.id,publishedClasses:[...selected]};
 },true)}
 subjects(r:AuthRequest,b:D.TimetableSubjects){return this.run(r,async tx=>{
  const c=await this.context(tx,r,b);this.checkEditable(c);
  if(c.policyVersion!==b.version)throw new SettingsError('Fanlar tanlovi boshqa xodim tomonidan o‘zgargan. Yangilang.',409);
  if(!c.classes.some(x=>x.id===b.classId)||b.subjectIds.some(id=>!c.subjects.some(x=>x.id===id)))throw new NotFoundException();
  const previous=(c.policy as TPolicy & {classSubjects?:{classId:string;subjectIds:string[]}[]}).classSubjects??[];
  const rules={...c.policy,classSubjects:[...previous.filter(x=>x.classId!==b.classId),{classId:b.classId,subjectIds:b.subjectIds}]};
  await tx.timetablePolicy.upsert({where:{academicYearId:b.yearId},create:{academicYearId:b.yearId,schoolId:r.actor.schoolId,version:1,rules:json(rules)},update:{rules:json(rules),version:{increment:1}}});
  await this.record(tx,r,'TIMETABLE_POLICY',b.yearId,{classId:b.classId,subjectIds:b.subjectIds,previous:previous.find(x=>x.classId===b.classId)?.subjectIds??null});
  return this.publicBoard(await this.context(tx,r,b));
 },true)}
 assignments(r:AuthRequest,b:D.TimetablePeriod){return this.run(r,async tx=>{
  const c=await this.context(tx,r,b);
  const plans=await tx.classTeachingPlan.findMany({where:{schoolId:r.actor.schoolId,schoolClass:{academicYearId:b.yearId},startDate:{lt:c.end},endDate:{gt:c.year.startDate}},orderBy:[{schoolClass:{grade:'asc'}},{schoolClass:{label:'asc'}},{subject:{name:'asc'}},{startDate:'desc'}],take:2001,select:{id:true,version:true,classId:true,subjectId:true,teacherId:true,mode:true,schemeId:true,weeklyHours:true,startDate:true,endDate:true,teacher:{select:person},subject:{select:{id:true,name:true,code:true}},schoolClass:{select:{id:true,code:true}}}});limit(plans.length,2000);
  return {year:c.year,editable:c.editable,startDate:stamp(c.start),endDate:stamp(new Date(c.end.getTime()-86400000)),classes:c.classes,subjects:c.subjects,teachers:c.teachers.map(t=>({id:t.id,firstName:t.firstName,lastName:t.lastName,subjects:t.subjects,employmentStatus:t.employmentStatus,startDate:t.startDate,endDate:t.endDate})),sources:c.sources.map(s=>({id:s.id,planIds:s.planIds})),plans};
 })}
 assignment(r:AuthRequest,b:D.TimetableAssignment){return this.run(r,async tx=>{
  const c=await this.context(tx,r,b);this.checkEditable(c);const from=dateOnly(b.startDate),to=nextDate(dateOnly(b.endDate));
  if(from<dateOnly(schoolToday())||from<c.year.startDate||from>=to||to>nextDate(c.year.endDate)||!c.classes.some(x=>x.id===b.classId)||!c.subjects.some(x=>x.id===b.subjectId))throw new SettingsError('Faol sinf, fan va o‘quv yili ichidagi joriy/kelgusi davrni tanlang.');
  await teacherFor(tx,r.actor.schoolId,b.teacherId,b.subjectId,from,to);if(!['ACTIVE','PROBATION'].includes(c.teachers.find(t=>t.id===b.teacherId)?.employmentStatus??''))throw new SettingsError('O‘qituvchi hozir ishlayotgan bo‘lishi kerak.',409);
  const old=b.id?await tx.classTeachingPlan.findFirst({where:{id:b.id,schoolId:r.actor.schoolId,classId:b.classId,subjectId:b.subjectId,mode:'WHOLE_CLASS',schoolClass:{academicYearId:b.yearId}}}):null;
  if(b.id&&!old)throw new NotFoundException();if(old&&old.version!==b.version)throw new SettingsError('Biriktirish o‘zgargan. Sahifani yangilang.',409);
  if(old&&old.startDate.getTime()===from.getTime()&&old.endDate.getTime()===to.getTime()&&old.teacherId===b.teacherId){await tx.classTeachingPlan.update({where:{id:old.id,version:b.version},data:{weeklyHours:b.hours,version:{increment:1}}});await this.record(tx,r,'TIMETABLE_HOURS',old.id,{hours:b.hours,previous:old.weeklyHours});return {id:old.id};}
  const lessons=old?await tx.scheduleLesson.findMany({where:{schoolId:r.actor.schoolId,planId:old.id,endDate:{gt:from}},take:501}):[];limit(lessons.length,500);
  if(old){if(from<old.startDate||from>=old.endDate)throw new SettingsError('Yangi davr oldingi biriktirish ichida boshlansin.');for(const l of lessons)await tx.scheduleLesson.update({where:{id:l.id,version:l.version},data:{endDate:l.startDate>from?l.startDate:from,version:{increment:1}}});await tx.classTeachingPlan.update({where:{id:old.id,version:b.version},data:{endDate:from,version:{increment:1}}});await this.record(tx,r,'CLASS_TEACHING_PLAN_ENDED',old.id,{endDate:b.startDate,previousEndDate:stamp(old.endDate),teacherId:old.teacherId},'Fan va o‘qituvchi biriktirish yangilandi');}
  await this.groups.checkPlan(tx,r.actor.schoolId,b.classId,b.subjectId,from,to);
  const row=await tx.classTeachingPlan.create({data:{schoolId:r.actor.schoolId,classId:b.classId,subjectId:b.subjectId,teacherId:b.teacherId,mode:'WHOLE_CLASS',weeklyHours:b.hours,startDate:from,endDate:to}});
  await this.record(tx,r,'CLASS_TEACHING_PLAN_CREATED',row.id,{classId:b.classId,subjectId:b.subjectId,teacherId:b.teacherId,hours:b.hours,startDate:b.startDate,endDate:b.endDate,previousPlanId:old?.id??null});
  if(old&&!lessons.length){const drafts=await tx.timetableDraft.findMany({where:{schoolId:r.actor.schoolId,academicYearId:c.year.id},take:51});limit(drafts.length,50);for(const draft of drafts){const period=draft.periodKey==='YEAR'?c.year:c.terms.find(t=>t.id===draft.periodKey);if(!period||nextDate(period.endDate)<=dateOnly(schoolToday()))continue;const at=period.startDate>dateOnly(schoolToday())?period.startDate:dateOnly(schoolToday());if(at<from||at>=to)continue;const entries=draft.entries as unknown as TEntry[];if(!entries.some(e=>e.sourceId===old.id))continue;const next=entries.map(e=>e.sourceId===old.id?{...e,sourceId:row.id,rooms:e.rooms.map(room=>({...room,memberId:room.memberId===old.id?row.id:room.memberId}))}:e);await tx.timetableDraft.update({where:{id:draft.id,version:draft.version},data:{entries:json(next),version:{increment:1},status:'DRAFT',updatedAt:new Date()}});await this.record(tx,r,'TIMETABLE_SAVED',draft.id,{previousPlanId:old.id,newPlanId:row.id,version:draft.version+1},'Nashr etilmagan fan biriktirishi yangilandi');}}
  for(const l of lessons){const startDate=l.startDate>from?l.startDate:from,endDate=l.endDate<to?l.endDate:to;if(startDate>=endDate)continue;const next=await tx.scheduleLesson.create({data:{schoolId:r.actor.schoolId,termId:l.termId,planId:row.id,teacherId:b.teacherId,roomId:l.roomId,slotId:l.slotId,seriesId:l.seriesId,startDate,endDate}});await this.schedule.record(tx,r,'SCHEDULE_LESSON_REVISED',next.id,{previousId:l.id,planId:row.id,teacherId:b.teacherId},l,'Fan va o‘qituvchi biriktirish yangilandi');}
  return {id:row.id};
 },true)}
 hasDay(from:Date,to:Date,weekday:number){return from.getTime()+((weekday-(from.getUTCDay()||7)+7)%7)*86400000<to.getTime()}
 times(r:AuthRequest,b:D.TimetableTimes){return this.run(r,async tx=>{
  const c=await this.context(tx,r,b);this.checkEditable(c);if(!b.synchronizeDays)throw new SettingsError('Barcha kunlarga bir xil vaqt qo‘llanishini tasdiqlang.');const current=this.publicBoard(c);if(b.fingerprint!==current.timesFingerprint)throw new SettingsError('Dars vaqtlari o‘zgargan. Sahifani qayta oching.',409);
  const from=dateOnly(b.effectiveDate);if(from<c.start||from>=c.end)throw new SettingsError('O‘zgarish sanasi davr ichida va bugundan oldin bo‘lmasin.');
  for(const entry of (c.draft?.entries??c.seed) as unknown as TEntry[]){const source=c.sources.find(s=>s.id===entry.sourceId);if(!source)continue;const shift=c.classes.find(cl=>cl.id===source.classIds[0])?.shift;const rows=b.shifts.find(s=>s.shift===normalizedShift(shift??'MORNING'))!.rows;if(entry.weekday>b.weekDays||!rows.some(row=>row.ordinal===entry.ordinal))throw new SettingsError('Yangi vaqt tartibida qoralamadagi ayrim darslar uchun katak yo‘q. Avval asosiy jadvalda o‘sha darslarni boshqa kunga/soatga ko‘chiring yoki qoralamadan oling.',409);}
  for(const shift of ['MORNING','FULL_DAY','AFTERNOON'] as const){const settings=b.shifts.find(s=>s.shift===normalizedShift(shift))!;const body={academicYearId:c.year.id,shift,weekDays:b.weekDays,name:shift==='AFTERNOON'?'2-smena':'1-smena'+(shift==='FULL_DAY'?' · to‘liq kun':''),startDate:b.effectiveDate,endDate:stamp(c.year.endDate),classIds:[],slots:Array.from({length:b.weekDays},(_,n)=>settings.rows.map(s=>({...s,weekday:n+1}))).flat()};
   const profiles=await this.schedule.list(r,{academicYearId:c.year.id,shift},tx),dates=await this.schedule.checkBell(tx,r.actor.schoolId,body);
   const previous=profiles.items.filter(x=>x.startDate<dates.endDate&&x.endDate>from);
   const affected=(await Promise.all(previous.map(old=>this.schedule.bellRules(tx,r.actor.schoolId,body,dates,old)))).flat();
   await this.schedule.closeBellRules(tx,affected,dates.startDate);
   for(const old of previous)await tx.bellSchedule.update({where:{id:old.id,version:old.version},data:{endDate:old.startDate>from?old.startDate:from,version:{increment:1}}});
   const next=await this.schedule.insertBell(tx,r.actor.schoolId,body),moved=await this.schedule.copyBellRules(tx,r.actor.schoolId,affected,next,dates);
   await this.schedule.record(tx,r,previous.length?'SCHEDULE_TIMES_CHANGED':'SCHEDULE_TIMES_CREATED',next.id,{schedule:next,lessons:moved},{previousProfiles:previous},b.reason);

  }
  return this.publicBoard(await this.context(tx,r,b));
 },true)}
 export(r:AuthRequest,b:D.TimetablePeriod){return this.run(r,async tx=>{const c=await this.context(tx,r,b),board=this.publicBoard(c),cells=[['Kun','Dars','Fan','Sinflar','Guruh','O‘qituvchi','Xona','Holat']];for(const e of board.entries){const s=c.sources.find(s=>s.id===e.sourceId);if(!s)continue;for(const m of s.members)cells.push([String(e.weekday),String(e.ordinal),s.subject.name,s.classIds.map(id=>c.classes.find(x=>x.id===id)?.code??'').join(', '),s.mode==='WHOLE_CLASS'?'Butun sinf':m.name??String(s.members.indexOf(m)+1)+'-guruh',m.teacher,c.rooms.find(x=>x.id===e.rooms.find(r=>r.memberId===m.id)?.roomId)?.code??'—',board.status==='PUBLISHED'?'Nashr etilgan':'Qoralama']);}await this.record(tx,r,'TIMETABLE_EXPORTED',c.year.id,{rows:cells.length-1,periodKey:c.periodKey});return zipParts(workbookParts([{name:'Dars jadvali',xml:worksheet(cells,[10,10,26,24,28,28,16,20],8*1024*1024)}]))})}
 async mine(r:AuthRequest,b:D.TimetableMine){return this.journal.transaction(r,tx=>this.mineIn(tx,r,b),true)}
 async mineIn(tx:Prisma.TransactionClient,r:AuthRequest,b:D.TimetableMine){
  const day=dateOnly(b.date),end=nextDate(day),sid=r.actor.schoolId;let classIds:string[]=[],teacherId:string|null=null,studentIds:string[]=[];
  if(r.actor.role==='TEACHER'){const t=await tx.staffProfile.findFirst({where:{schoolId:sid,userId:r.actor.id,active:true,kind:'TEACHER',employmentStatus:{in:['ACTIVE','PROBATION']},startDate:{lte:day},OR:[{endDate:null},{endDate:{gte:day}}]},select:{id:true}});if(!t)throw new ForbiddenException();teacherId=t.id;}
  else if(r.actor.role==='PARENT'||r.actor.role==='STUDENT'){
   const students=await tx.student.findMany({where:{schoolId:sid,status:{in:['ACTIVE','PROBATION']},...(r.actor.role==='STUDENT'?{userId:r.actor.id}:{guardians:{some:{schoolId:sid,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}],cabinetAccess:true,guardian:{userId:r.actor.id,active:true,cabinetBlocked:false,mergedIntoId:null,deletedAt:null}}}})},select:{id:true,firstName:true,lastName:true,enrollments:{where:{startDate:{lte:day},endDate:{gte:end}},select:{classId:true}}},take:501});limit(students.length,500);if(b.studentId&&!students.some(s=>s.id===b.studentId))throw new NotFoundException();const chosen=b.studentId?students.filter(s=>s.id===b.studentId):students;studentIds=chosen.map(s=>s.id);classIds=[...new Set(chosen.flatMap(s=>s.enrollments.map(e=>e.classId)))];
  }else throw new ForbiddenException();
  const memberships=studentIds.length?await tx.groupMember.findMany({where:{schoolId:sid,studentId:{in:studentIds},startDate:{lte:day},endDate:{gte:end}},select:{groupId:true},take:2001}):[];limit(memberships.length,2000);
  const monday=new Date(day);monday.setUTCDate(monday.getUTCDate()-((monday.getUTCDay()||7)-1));const items=[];
  for(let n=0;n<6;n++){const actual=new Date(monday);actual.setUTCDate(actual.getUTCDate()+n);const date=stamp(actual);let allowedClasses=classIds,allowedGroups=memberships.map(m=>m.groupId);
   if(studentIds.length){const enrolled=await tx.classEnrollment.findMany({where:{schoolId:sid,studentId:{in:studentIds},startDate:{lte:actual},endDate:{gt:actual}},select:{classId:true},take:501});allowedClasses=enrolled.map(e=>e.classId);allowedGroups=(await tx.groupMember.findMany({where:{schoolId:sid,studentId:{in:studentIds},startDate:{lte:actual},endDate:{gt:actual}},select:{groupId:true},take:2001})).map(g=>g.groupId)}
   const occurrences=await effectiveDay(tx,sid,date,false,true);for(const l of occurrences){if(teacherId?l.teacherId!==teacherId:l.source.groupId?!allowedGroups.includes(l.source.groupId):!l.classes.some(c=>allowedClasses.includes(c.id)))continue;items.push({id:l.source.id+':'+date,sourceId:l.source.id,date,subject:l.subject,teacher:l.teacher,room:l.room,slot:{weekday:n+1,ordinal:l.ordinal,startMinute:l.startMinute,endMinute:l.endMinute},mode:l.source.group?.scheme.mode??'WHOLE_CLASS',group:l.source.group?.name??null,classes:l.classes.filter(c=>teacherId||allowedClasses.includes(c.id)).map(c=>({id:c.id,code:c.code})),substitution:!!l.substitutionId,cancelled:l.cancelled})}
  }
  return {date:b.date,weekDays:items.some(l=>l.slot.weekday===6)?6:5,items,manage:false};
 }
}
@Injectable()
export class TimetableManagementGuard implements CanActivate {
 constructor(private service:TimetableService){}
 async canActivate(context:ExecutionContext){return this.service.run(context.switchToHttp().getRequest<AuthRequest>(),async()=>true);}
}
@Controller('timetable') @Authenticated() @UseGuards(TimetableManagementGuard)
export class TimetableController {
 constructor(private service:TimetableService){}
 @Post('subjects') subjects(@Req()r:AuthRequest,@Body()b:D.TimetableSubjects){return this.service.subjects(r,b)}
 @Post('assignments') assignments(@Req()r:AuthRequest,@Body()b:D.TimetablePeriod){return this.service.assignments(r,b)}
 @Post('assignment') assignment(@Req()r:AuthRequest,@Body()b:D.TimetableAssignment){return this.service.assignment(r,b)}
 @Post('meta') meta(@Req()r:AuthRequest,@Body()b:D.TimetableMeta){return this.service.meta(r,b)}
 @Post('board') board(@Req()r:AuthRequest,@Body()b:D.TimetablePeriod){return this.service.board(r,b)}
 @Post('preview') preview(@Req()r:AuthRequest,@Body()b:D.TimetableSave){return this.service.preview(r,b)}
 @Post('save') save(@Req()r:AuthRequest,@Body()b:D.TimetableSave){return this.service.save(r,b)}
 @Post('reset') reset(@Req()r:AuthRequest,@Body()b:D.TimetableReason){return this.service.reset(r,b)}
 @Post('auto') auto(@Req()r:AuthRequest,@Body()b:D.TimetableAuto){return this.service.auto(r,b)}
 @Post('hours') hours(@Req()r:AuthRequest,@Body()b:D.TimetableHours){return this.service.hours(r,b)}
 @Post('policy') policy(@Req()r:AuthRequest,@Body()b:D.TimetablePolicyBody){return this.service.policy(r,b)}
 @Post('publish') publish(@Req()r:AuthRequest,@Body()b:D.TimetablePublish){return this.service.publish(r,b)}
 @Post('times') times(@Req()r:AuthRequest,@Body()b:D.TimetableTimes){return this.service.times(r,b)}
 @Post('export') async export(@Req()r:AuthRequest,@Body()b:D.TimetablePeriod,@Res()res:Response){res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="dars-jadvali.xlsx"');res.send(await this.service.export(r,b))}
}
@Controller('timetable') @Authenticated()
export class TimetablePersonalController {
 constructor(private service:TimetableService){}
 @Get('access') access(@Req()r:AuthRequest){return this.service.access(r)}
 @Post('mine') mine(@Req()r:AuthRequest,@Body()b:D.TimetableMine){return this.service.mine(r,b)}
}
