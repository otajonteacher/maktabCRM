import {Prisma} from '@prisma/client';
import {AuthRequest} from './security';
import {ReportsService,ReportError} from './reports';
import {ReportQuery} from './reports-dto';
import {dateOnly} from './student-rules';
import {schoolClock} from './school-clock';
import {overdueBalances} from './finance-overdue';
type Tx=Prisma.TransactionClient;
const access={academic:true,academicExport:false,finance:true,financeExport:false,staffId:null};
const amount=(v:Prisma.Decimal|string|null)=>new Prisma.Decimal(v??0).toFixed(2);
const stamp=(d:Date)=>d.toISOString().slice(0,10);
type Setup={year:{id:string;startDate:Date;endDate:Date}|null;term:{id:string}|null};

/** Read projections only. The caller rechecks the director session under the journal read lock. */
export async function educationWidgets(tx:Tx,r:AuthRequest,reports:ReportsService,setup:Setup){
 const sid=r.actor.schoolId,{date,minute}=schoolClock(),{year,term}=setup;
 if(!year)return {attendance:[],incomplete:[],exams:[],classes:[],penalties:[],groupCounts:{internal:0,level:0}};
 const attendance=await tx.$queryRaw<{id:string;code:string;known:number;unknown:number;present:number}[]>`
  SELECT c.id,c.code,count(p."studentId") FILTER(WHERE p.attendance<>'UNKNOWN')::int AS known,
   count(p."studentId") FILTER(WHERE p.attendance='UNKNOWN')::int AS unknown,
   count(p."studentId") FILTER(WHERE p.attendance IN('PRESENT','LATE'))::int AS present
  FROM "SchoolClass" c LEFT JOIN "JournalParticipant" p ON p."classId"=c.id AND p."schoolId"=c."schoolId"
   AND EXISTS(SELECT 1 FROM "JournalLesson" l WHERE l.id=p."lessonId" AND l."schoolId"=p."schoolId" AND NOT l.cancelled AND l.date=${date}::date AND l."startMinute"<=${minute})
  WHERE c."schoolId"=${sid} AND c."academicYearId"=${year.id}::uuid AND c.active
  GROUP BY c.id ORDER BY (count(p."studentId") FILTER(WHERE p.attendance='UNKNOWN')>0) DESC,c.grade,c.code LIMIT 1000`;
 const until=date<stamp(year.endDate)?date:stamp(year.endDate);
 if(dateOnly(until).getTime()-year.startDate.getTime()>370*86400000)throw new ReportError('Faol o‘quv yili davri juda katta. Yil sanalarini tekshiring.',413);
 const incomplete=await tx.$queryRaw<{seriesId:string;date:string;subjectName:string;scopeName:string;teacherName:string;opened:boolean}[]>(Prisma.sql`
  ${reports.lessonCte(r,new ReportQuery(),access,{year,from:stamp(year.startDate),to:until})}
  SELECT "seriesId",date::text,"subjectName","scopeName","teacherName",(id IS NOT NULL) AS opened FROM lessons
  WHERE NOT cancelled AND (date<${date}::date OR date=${date}::date AND "endMinute"<=${minute}) AND (id IS NULL OR btrim(COALESCE(topic,''))='')
  ORDER BY date DESC,ordinal,"seriesId" LIMIT 5`);
 const examSelect={id:true,name:true,startsAt:true,status:true} as const;
 const [upcoming,published]=await Promise.all([
  tx.exam.findMany({where:{schoolId:sid,academicYearId:year.id,status:'PLANNED',endsAt:{gte:new Date()}},select:examSelect,orderBy:[{startsAt:'asc'},{id:'asc'}],take:3}),
  tx.exam.findMany({where:{schoolId:sid,academicYearId:year.id,status:'PUBLISHED',startsAt:{lte:new Date()}},select:examSelect,orderBy:[{startsAt:'desc'},{id:'asc'}],take:2}),
 ]);
 // The same policy/retake calculation as Reports. Null averages never become zero.
 const classes:{code:string;average:number;count:number}[]=[];
 if(term){const q=Object.assign(new ReportQuery(),{section:'grades',academicYearId:year.id,termId:term.id});
  const c=await reports.context(tx,r,access,q),grades=await reports.grades(tx,r,q,access,c,true),groups=new Map<string,number[]>();
  for(const row of grades.tables[0].rows){if(typeof row.average!=='number')continue;const code=String(row.classCode),values=groups.get(code)||[];values.push(row.average);groups.set(code,values)}
  for(const [code,values]of groups)classes.push({code,average:Math.round(values.reduce((n,v)=>n+v,0)/values.length*10)/10,count:values.length});
  classes.sort((a,b)=>a.average-b.average||a.code.localeCompare(b.code));
 }
 const penalties=await tx.$queryRaw<{code:string;points:number}[]>`
  SELECT c.code,sum(s.points)::int AS points FROM "StudentPoint" s
  JOIN "JournalParticipant" p ON p."schoolId"=s."schoolId" AND p."lessonId"=s."lessonId" AND p."studentId"=s."studentId"
  JOIN "SchoolClass" c ON c.id=p."classId" AND c."schoolId"=p."schoolId"
  WHERE s."schoolId"=${sid} AND s.kind='PENALTY' AND s."voidedAt" IS NULL AND c."academicYearId"=${year.id}::uuid
   AND s."createdAt">=((${date.slice(0,7)+'-01'}::date)::timestamp AT TIME ZONE 'Asia/Tashkent') AND s."createdAt"<=${new Date()}
  GROUP BY c.id ORDER BY points DESC,c.code LIMIT 5`;
 const counts=await tx.$queryRaw<{mode:string;count:number}[]>`SELECT s.mode::text,count(*)::int AS count FROM "TeachingGroup" g JOIN "GroupScheme" s ON s.id=g."schemeId" AND s."schoolId"=g."schoolId" WHERE g."schoolId"=${sid} AND s."academicYearId"=${year.id}::uuid AND g.active AND g."deletedAt" IS NULL AND s.active AND s."deletedAt" IS NULL AND g."startDate"<=${date}::date AND g."endDate">${date}::date GROUP BY s.mode`;
 return {attendance,incomplete,exams:[...upcoming,...published],classes:classes.slice(0,5),penalties,groupCounts:{internal:counts.find(x=>x.mode==='INTERNAL_GROUP')?.count??0,level:counts.find(x=>x.mode==='LEVEL_GROUP')?.count??0}};
}

export async function hrWidgets(tx:Tx,r:AuthRequest){
 const month=schoolClock().date.slice(0,7);
 const latestQuarter=await tx.kpiFinal.findFirst({where:{schoolId:r.actor.schoolId,voidedAt:null},select:{cycleId:true},orderBy:{createdAt:'desc'}});
 if(latestQuarter){const cycle=await tx.kpiCycle.findUniqueOrThrow({where:{id:latestQuarter.cycleId}}),term=await tx.term.findUniqueOrThrow({where:{id:cycle.termId}}),cycles=await tx.kpiCycle.findMany({where:{schoolId:r.actor.schoolId,termId:term.id},select:{id:true}}),finals=await tx.kpiFinal.findMany({where:{schoolId:r.actor.schoolId,voidedAt:null,cycleId:{in:cycles.map(c=>c.id)},score:{not:null}},select:{score:true,snapshot:true},orderBy:{score:'desc'},take:1001}),rows=finals.filter(f=>(f.snapshot as any).person?.staffType==='TEACHER').map(f=>({name:(f.snapshot as any).person.name as string,score:Number(f.score),status:'APPROVED'}));return {month:term.name,highest:rows.length<=1000?rows.slice(0,5):[],lowest:rows.length<=1000?[...rows].reverse().slice(0,5):[],total:rows.length<=1000?rows.length:null,limited:rows.length>1000};}
 // Rank the latest revision for each teacher across the entire school, never a paginated subset.
 const rows=await tx.$queryRaw<{name:string;score:number;status:string}[]>`
  WITH latest AS(SELECT DISTINCT ON(k."staffId") k."staffId",k.snapshot,k.status FROM "KpiResult" k
   WHERE k."schoolId"=${r.actor.schoolId} AND k.month=${month} ORDER BY k."staffId",k.revision DESC)
  SELECT concat_ws(' ',p."lastName",p."firstName",NULLIF(p."middleName",'')) AS name,(k.snapshot->>'score')::numeric::float8 AS score,k.status
  FROM latest k JOIN "StaffProfile" p ON p.id=k."staffId" AND p."schoolId"=${r.actor.schoolId}
  WHERE p.active AND p.kind='TEACHER' AND k.status IN('DRAFT','APPROVED') AND k.snapshot->>'complete'='true' AND jsonb_typeof(k.snapshot->'score')='number'
  ORDER BY score DESC,name,p.id LIMIT 1001`;
 // Never present an arbitrary truncated selection as a school-wide ranking.
 if(rows.length>1000)return {month,highest:[],lowest:[],total:null,limited:true};
 return {month,highest:rows.slice(0,5),lowest:[...rows].reverse().slice(0,5),total:rows.length,limited:false};
}

export async function financeWidgets(tx:Tx,r:AuthRequest,months:number){
 const sid=r.actor.schoolId,{date}=schoolClock(),today=dateOnly(date),first=dateOnly(date.slice(0,7)+'-01');
 const start=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()-months+1,1));
 const rows=await tx.$queryRaw<{month:string;net:string;receipts:string;refunds:string}[]>`
  SELECT to_char("paidAt",'YYYY-MM') AS month,sum("cashDelta")::text AS net,
   COALESCE(sum("amount") FILTER(WHERE kind='PAYMENT'),0)::text AS receipts,
   COALESCE(-sum("cashDelta") FILTER(WHERE kind IN('REFUND','REVERSE')),0)::text AS refunds
  FROM "FinanceOperation" WHERE "schoolId"=${sid} AND "paidAt">=${start} AND "paidAt"<=${today} GROUP BY month ORDER BY month`;
 const trend=Array.from({length:months},(_,i)=>{const month=stamp(new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+i,1))).slice(0,7);const row=rows.find(x=>x.month===month);return row?{...row,net:amount(row.net),receipts:amount(row.receipts),refunds:amount(row.refunds)}:{month,net:'0.00',receipts:'0.00',refunds:'0.00'}});
 const [totals]=await tx.$queryRaw<{net:string;receipts:string;count:number}[]>`SELECT COALESCE(sum("cashDelta"),0)::text AS net,COALESCE(sum("amount") FILTER(WHERE kind='PAYMENT'),0)::text AS receipts,count(*) FILTER(WHERE kind='PAYMENT')::int AS count FROM "FinanceOperation" WHERE "schoolId"=${sid} AND "paidAt"=${today}`;
 const methods=await tx.$queryRaw<{method:string;amount:string}[]>`SELECT COALESCE(method,'OTHER') AS method,sum("amount")::text AS amount FROM "FinanceOperation" WHERE "schoolId"=${sid} AND "paidAt"=${today} AND kind='PAYMENT' GROUP BY method ORDER BY method`;
 const debtors=await tx.$queryRaw<{name:string;studentNo:string;debt:string;days:number}[]>(Prisma.sql`
  WITH overdue AS(${overdueBalances(sid,date)}) SELECT concat_ws(' ',s."lastName",s."firstName",NULLIF(s."middleName",'')) AS name,s."studentNo",sum(o.balance)::text AS debt,max(${date}::date-i."dueDate")::int AS days
  FROM overdue o JOIN "FinanceInvoice" i ON i.id=o.id AND i."schoolId"=${sid} JOIN "Student" s ON s.id=o."studentId" AND s."schoolId"=${sid} WHERE o.balance>0 GROUP BY s.id ORDER BY sum(o.balance) DESC,s."studentNo" LIMIT 5`);
 const discounts=await tx.financeDiscount.groupBy({by:['kind'],where:{schoolId:sid,active:true,startMonth:{lte:first},endMonth:{gt:first}},_count:{_all:true}});
 const approvals=await tx.financeApproval.count({where:{schoolId:sid,status:'PENDING'}});
 return {trend,today:{...totals,net:amount(totals.net),receipts:amount(totals.receipts)},methods:methods.map(x=>({...x,amount:amount(x.amount)})),debtors,discounts:discounts.map(x=>({kind:x.kind,count:x._count._all})),approvals};
}

export async function systemWidgets(tx:Tx,r:AuthRequest,setup:Setup){
 const sid=r.actor.schoolId,now=new Date();
 const announcements=await tx.$queryRaw<{id:string;title:string;kind:string;publishAt:Date;read:number;recipients:number}[]>`
  SELECT c.id,c.title,c.kind,c."publishAt",count(p.id) FILTER(WHERE p."readAt" IS NOT NULL)::int AS read,count(p.id)::int AS recipients
  FROM "Communication" c LEFT JOIN "CommunicationRecipient" p ON p."communicationId"=c.id AND p."schoolId"=c."schoolId"
  WHERE c."schoolId"=${sid} AND c.status='PUBLISHED' AND c."publishAt"<=${now} AND (c."expiresAt" IS NULL OR c."expiresAt">${now})
  GROUP BY c.id ORDER BY c."publishAt" DESC,c.id LIMIT 3`;
 const [unread]=await tx.$queryRaw<{total:number}[]>`SELECT count(*)::int AS total FROM "CommunicationRecipient" p JOIN "Communication" c ON c.id=p."communicationId" AND c."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND p."userId"=${r.actor.id}::uuid AND p."readAt" IS NULL AND c.status='PUBLISHED' AND c."publishAt"<=${now} AND (c."expiresAt" IS NULL OR c."expiresAt">${now})`;
 const sessionFilter=Prisma.sql`u."schoolId"=${sid} AND u.active AND s."securityVersion"=u."securityVersion" AND s."expiresAt">${now} AND s."lastSeenAt">${new Date(now.getTime()-1800000)}`;
 const sessions=await tx.$queryRaw<{name:string;role:string;lastSeenAt:Date;current:boolean}[]>(Prisma.sql`SELECT u.name,u.role,s."lastSeenAt" AT TIME ZONE 'UTC' AS "lastSeenAt",(s.id=${r.sessionId}::uuid) AS current FROM "Session" s JOIN "User" u ON u.id=s."userId" WHERE ${sessionFilter} ORDER BY s."lastSeenAt" DESC,s.id LIMIT 4`);
 const [count]=await tx.$queryRaw<{total:number}[]>(Prisma.sql`SELECT count(*)::int AS total FROM "Session" s JOIN "User" u ON u.id=s."userId" WHERE ${sessionFilter}`);
 const terms=setup.year?await tx.term.findMany({where:{schoolId:sid,academicYearId:setup.year.id},select:{id:true,name:true,startDate:true,endDate:true,status:true},orderBy:{order:'asc'},take:100}):[];
 return {announcements,unread:unread.total,sessions,sessionTotal:count.total,terms};
}
