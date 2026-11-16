import {journalSettings,defaultJournalSettings} from './journal-policy';
import {effectiveTerm} from './settings-rules';
import {NotFoundException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {calculate,ResultSource} from './journal-rules';
import {ReportError} from './reports';
import {AuthRequest} from './security';
import {schoolClock} from './school-clock';
import {dateOnly} from './student-rules';
import {chooseLeaders,rankingAverage,RankingCandidate} from './director-ranking-rules';
type Tx=Prisma.TransactionClient;
const stamp=(d:Date)=>d.toISOString().slice(0,10);
const capped=(rows:unknown[],max:number)=>{if(rows.length>max)throw new ReportError('Reyting hajmi katta. Parallel sinf filtridan foydalaning.',413)};
export async function rankingContext(tx:Tx,r:AuthRequest,termId?:string){
 const sid=r.actor.schoolId,today=schoolClock().date;
 const year=await tx.academicYear.findFirst({where:{schoolId:sid,status:'ACTIVE'},select:{id:true},orderBy:{startDate:'desc'}});
 if(!year){if(termId)throw new NotFoundException();return {year:null,term:null,terms:[],today}}
 const rawTerms=await tx.term.findMany({where:{schoolId:sid,academicYearId:year.id,startDate:{lte:dateOnly(today)}},select:{id:true,name:true,startDate:true,endDate:true,status:true,autoCalendar:true},orderBy:{order:'asc'},take:101});const terms=rawTerms.map(t=>effectiveTerm(t,today));capped(terms,100);
 const term=termId?terms.find(t=>t.id===termId):terms.find(t=>t.status==='OPEN'&&stamp(t.endDate)>=today)||terms.at(-1)||null;
 if(termId&&!term)throw new NotFoundException();
 return {year,term,terms,today};
}
export async function studentRanking(tx:Tx,r:AuthRequest,q:{termId?:string;grade?:number}){
 const sid=r.actor.schoolId,{year,term,terms,today}=await rankingContext(tx,r,q.termId),generatedAt=new Date().toISOString();
 const base={generatedAt,termId:term?.id??null,terms:terms.map(t=>({id:t.id,name:t.name})),minimumCount:5,grade:q.grade??null};
 if(!year||!term)return {...base,items:[],eligible:0};
 const from=stamp(term.startDate),to=stamp(term.endDate)<today?stamp(term.endDate):today;
 if((dateOnly(to).getTime()-term.startDate.getTime())/86400000>370)throw new ReportError('Chorak sanalarini tekshiring.',413);
 const pupils=await tx.$queryRaw<{id:string;studentNo:string;name:string;classId:string;classCode:string;grade:number}[]>(Prisma.sql`
  SELECT DISTINCT ON(s.id) s.id,s."studentNo",concat_ws(' ',s."lastName",s."firstName",NULLIF(s."middleName",'')) AS name,c.id AS "classId",c.code AS "classCode",c.grade
  FROM "Student" s JOIN "ClassEnrollment" e ON e."studentId"=s.id AND e."schoolId"=s."schoolId"
  JOIN "SchoolClass" c ON c.id=e."classId" AND c."schoolId"=e."schoolId"
  WHERE s."schoolId"=${sid} AND s.status='ACTIVE' AND c."academicYearId"=${year.id}::uuid AND c.active
   AND e."startDate"<=${to}::date AND e."endDate">${to}::date ${q.grade?Prisma.sql`AND c.grade=${q.grade}`:Prisma.empty}
  ORDER BY s.id,e."startDate" DESC,e.id LIMIT 5001`);capped(pupils,5000);
 const state=await tx.journalTermState.findFirst({where:{schoolId:sid,termId:term.id},select:{closedAt:true,results:true}});
 const values=new Map<string,{score:number;count:number;valid:boolean}[]>();
 const add=(id:string,score:number,count:number,valid:boolean)=>{const rows=values.get(id)||[];rows.push({score,count,valid});values.set(id,rows)};
 if(state?.closedAt){
  const frozen=(Array.isArray(state.results)?state.results:[]) as unknown as {studentId:string;average:number|null;value:number|null;count:number;status:string}[];
  capped(frozen,100000);
  for(const x of frozen)if(x.count>0){const score=x.average??x.value;add(x.studentId,score??0,x.count,x.status==='READY'&&typeof score==='number'&&Number.isFinite(score))}
 }else if(pupils.length&&term.status!=='CLOSED'){
  const policies=await tx.gradingPolicy.findMany({where:{schoolId:sid,academicYearId:year.id,effectiveFrom:{lte:term.startDate}},select:{subjectId:true,classId:true,minimumCount:true,rounding:true,retake:true,settings:true},orderBy:[{effectiveFrom:'desc'},{createdAt:'desc'},{id:'desc'}],take:10001});capped(policies,10000);
  const raw=await tx.$queryRaw<(Omit<ResultSource,'date'|'updatedAt'|'attemptAt'>&{studentId:string;subjectId:string;attendance:string;date:Date;updatedAt:Date;attemptAt:Date})[]>(Prisma.sql`
   SELECT m.id,m."studentId",l."subjectId",m."assessmentId",a."rootId",m.score,l.date,m."updatedAt",a."createdAt" AS "attemptAt",a.kind,a.name,p.attendance
   FROM "JournalMark" m JOIN "JournalLesson" l ON l.id=m."lessonId" AND l."schoolId"=m."schoolId"
   JOIN "JournalAssessment" a ON a.id=m."assessmentId" AND a."lessonId"=l.id AND a."schoolId"=l."schoolId"
   JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."studentId"=m."studentId" AND p."schoolId"=m."schoolId"
   JOIN "Student" s ON s.id=m."studentId" AND s."schoolId"=m."schoolId"
   WHERE m."schoolId"=${sid} AND l."academicYearId"=${year.id}::uuid AND l."termId"=${term.id}::uuid AND l.date BETWEEN ${from}::date AND ${to}::date
    AND NOT l.cancelled AND (l.date<${today}::date OR l."startMinute"<=${schoolClock().minute}) AND m.status='SCORED' AND s.status='ACTIVE'
    AND EXISTS(SELECT 1 FROM "ClassEnrollment" e JOIN "SchoolClass" c ON c.id=e."classId" AND c."schoolId"=e."schoolId" WHERE e."schoolId"=m."schoolId" AND e."studentId"=m."studentId" AND c."academicYearId"=${year.id}::uuid AND c.active AND e."startDate"<=${to}::date AND e."endDate">${to}::date ${q.grade?Prisma.sql`AND c.grade=${q.grade}`:Prisma.empty})
   ORDER BY l.date,a."createdAt",a.id,m.id LIMIT 100001`);capped(raw,100000);
  const byPupil=new Map(pupils.map(p=>[p.id,p])),pairs=new Map<string,typeof raw>();
  for(const x of raw){const key=x.studentId+':'+x.subjectId;const rows=pairs.get(key)||[];rows.push(x);pairs.set(key,rows)}
  for(const rows of pairs.values()){const first=rows[0],pupil=byPupil.get(first.studentId);if(!pupil)continue;const applicable=policies.filter(p=>p.subjectId===first.subjectId),policy=policies.find(p=>!p.subjectId)||applicable.find(p=>p.classId===pupil.classId)||applicable.find(p=>!p.classId)||null;
   const result=calculate(rows.filter(x=>x.kind==='FINAL'||!(journalSettings(policy?.settings)||defaultJournalSettings).blockAbsent||!['ABSENT','EXCUSED'].includes(x.attendance)).map(x=>({...x,date:stamp(x.date),updatedAt:x.updatedAt.toISOString(),attemptAt:x.attemptAt.toISOString()})),policy);
   const average=result.components?result.components.CURRENT.average:result.average,count=result.components?result.components.CURRENT.count:result.count;
   if(count)add(first.studentId,average??0,count,!!policy&&count>=policy.minimumCount&&average!==null);
  }
 }
 const attendance=await tx.$queryRaw<{studentId:string;rate:number|null}[]>`SELECT p."studentId",100.0*count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE'))/NULLIF(count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE','ABSENT','EXCUSED')),0)::float8 AS rate FROM "JournalParticipant" p JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND l."termId"=${term.id}::uuid AND NOT l.cancelled AND l.date BETWEEN ${from}::date AND ${to}::date AND (l.date<${today}::date OR l."startMinute"<=${schoolClock().minute}) GROUP BY p."studentId"`;
 const penalties=await tx.$queryRaw<{studentId:string;points:number}[]>`SELECT s."studentId",sum(s.points)::float8 AS points FROM "StudentPoint" s LEFT JOIN "JournalLesson" l ON l.id=s."lessonId" AND l."schoolId"=s."schoolId" WHERE s."schoolId"=${sid} AND COALESCE(s."termId",l."termId")=${term.id}::uuid AND (l.id IS NULL OR NOT l.cancelled) AND COALESCE(s."eventDate",l.date) BETWEEN ${from}::date AND ${to}::date AND s.kind='PENALTY' AND s."voidedAt" IS NULL AND s.status IN('APPROVED','REVIEW') AND s."createdAt"<=${new Date()} GROUP BY s."studentId"`;
 const att=new Map(attendance.map(x=>[x.studentId,x.rate])),pen=new Map(penalties.map(x=>[x.studentId,x.points]));
 const candidates:RankingCandidate[]=[];
 for(const p of pupils){const scores=values.get(p.id)||[],count=scores.reduce((n,v)=>n+v.count,0);if(count<5||!scores.length||scores.some(v=>!v.valid))continue;
  candidates.push({studentNo:p.studentNo,name:p.name,classCode:p.classCode,grade:p.grade,score:rankingAverage(scores.map(x=>x.score))!,count,attendance:att.get(p.id)??null,penalty:pen.get(p.id)??0});
 }
 return {...base,items:chooseLeaders(candidates),eligible:candidates.length};
}

export async function classPoints(tx:Tx,r:AuthRequest,period:'WEEK'|'MONTH'|'TERM'){
 const sid=r.actor.schoolId,{year,term,today}=await rankingContext(tx,r),day=dateOnly(today),weekday=day.getUTCDay()||7;
 const from=period==='WEEK'?stamp(new Date(day.getTime()-(weekday-1)*86400000)):period==='MONTH'?today.slice(0,7)+'-01':term?stamp(term.startDate):today;
 const to=period==='TERM'&&term&&stamp(term.endDate)<today?stamp(term.endDate):today;
 if(!year||period==='TERM'&&!term)return {period,from,to,items:[]};
 if((dateOnly(to).getTime()-dateOnly(from).getTime())/86400000>370)throw new ReportError('Davr sanalarini tekshiring.',413);
 const items=await tx.$queryRaw<{code:string;students:number;penalty:number;reward:number}[]>`
  WITH population AS(SELECT e."classId",count(DISTINCT e."studentId")::int AS students FROM "ClassEnrollment" e WHERE e."schoolId"=${sid} AND e."startDate"<${to}::date+1 AND e."endDate">${from}::date AND e."startDate"<e."endDate" GROUP BY e."classId"),
  points AS(SELECT COALESCE(s."classId",p."classId") AS "classId",COALESCE(sum(s.points) FILTER(WHERE s.kind='PENALTY'),0)::float8 AS penalty,COALESCE(sum(s.points) FILTER(WHERE s.kind='REWARD'),0)::float8 AS reward
   FROM "StudentPoint" s LEFT JOIN "JournalParticipant" p ON p."schoolId"=s."schoolId" AND p."lessonId"=s."lessonId" AND p."studentId"=s."studentId"
   LEFT JOIN "JournalLesson" l ON l.id=s."lessonId" AND l."schoolId"=s."schoolId"
   WHERE s."schoolId"=${sid} AND (l.id IS NULL OR NOT l.cancelled) AND s."voidedAt" IS NULL AND s.status IN('APPROVED','REVIEW') AND COALESCE(s."eventDate",l.date) BETWEEN ${from}::date AND ${to}::date AND s."createdAt"<=${new Date()} GROUP BY COALESCE(s."classId",p."classId"))
  SELECT c.code,n.students,round((p.penalty/n.students)::numeric,1)::float8 AS penalty,round((p.reward/n.students)::numeric,1)::float8 AS reward
  FROM points p JOIN population n ON n."classId"=p."classId" JOIN "SchoolClass" c ON c.id=p."classId" AND c."schoolId"=${sid}
  WHERE c."academicYearId"=${year.id}::uuid AND c.active AND n.students>0 AND p.penalty+p.reward>0 ORDER BY penalty DESC,reward DESC,c.code LIMIT 6`;
 return {period,from,to,items};
}
