import {AttendanceService} from './attendance';
import {CommunicationsService} from './communications';
import {CommunityQuery} from './community-dto';
import {Prisma} from '@prisma/client';
import {AuthRequest} from './security';
import {ReportsService,ReportError} from './reports';
import {ReportQuery} from './reports-dto';
import {dateOnly} from './student-rules';
import {schoolClock} from './school-clock';
import {overdueBalances} from './finance-overdue';
import {directorCashOut,directorApprovalCounts} from './director-finance';
import {directorAbsences} from './director-hr';
type Tx=Prisma.TransactionClient;
const access={academic:true,academicExport:false,finance:true,financeExport:false,staffId:null};
const amount=(v:Prisma.Decimal|string|null)=>new Prisma.Decimal(v??0).toFixed(2);
const stamp=(d:Date)=>d.toISOString().slice(0,10);
type Setup={year:{id:string;startDate:Date;endDate:Date}|null;term:{id:string}|null};

/** Read projections only. The caller rechecks the director session under the journal read lock. */
export async function educationWidgets(tx:Tx,r:AuthRequest,reports:ReportsService,setup:Setup,attendanceService:AttendanceService){
 const sid=r.actor.schoolId,{date,minute}=schoolClock(),{year,term}=setup;
 if(!year)return {attendance:[],incomplete:[],exams:[],classes:[],penalties:[],groupCounts:{internal:0,level:0}};
 const classesForAttendance=await tx.schoolClass.findMany({where:{schoolId:sid,academicYearId:year.id,active:true},select:{id:true,code:true},orderBy:[{grade:'asc'},{code:'asc'}],take:1001});
 if(classesForAttendance.length>1000)throw new ReportError('Sinflar soni chegaradan oshdi.',413);
 const day=await attendanceService.dayData(tx,r,date);
 const attendance=classesForAttendance.map(c=>({id:c.id,code:c.code,...attendanceService.dailySummary(day,date,c.id)}));
 attendance.sort((a,b)=>Number(b.unknown>0)-Number(a.unknown>0)||a.code.localeCompare(b.code));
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
  for(const row of grades.tables[0].rows){const value=row.finalState==='Yakunlangan'?row.final:row.dailyAverage;if(typeof value!=='number')continue;const code=String(row.classCode),values=groups.get(code)||[];values.push(value);groups.set(code,values)}
  for(const [code,values]of groups)classes.push({code,average:Math.round(values.reduce((n,v)=>n+v,0)/values.length*10)/10,count:values.length});
  classes.sort((a,b)=>a.average-b.average||a.code.localeCompare(b.code));
 }
 const penalties=await tx.$queryRaw<{code:string;points:number}[]>`
  SELECT c.code,sum(s.points)::int AS points FROM "StudentPoint" s
  JOIN "SchoolClass" c ON c.id=s."classId" AND c."schoolId"=s."schoolId"
  WHERE s."schoolId"=${sid} AND s.kind='PENALTY' AND s."voidedAt" IS NULL AND s.status IN('APPROVED','REVIEW') AND c."academicYearId"=${year.id}::uuid
   AND s."eventDate" BETWEEN ${date.slice(0,7)+'-01'}::date AND ${date}::date
  GROUP BY c.id ORDER BY points DESC,c.code LIMIT 5`;
 const counts=await tx.$queryRaw<{mode:string;count:number}[]>`SELECT s.mode::text,count(*)::int AS count FROM "TeachingGroup" g JOIN "GroupScheme" s ON s.id=g."schemeId" AND s."schoolId"=g."schoolId" WHERE g."schoolId"=${sid} AND s."academicYearId"=${year.id}::uuid AND g.active AND g."deletedAt" IS NULL AND s.active AND s."deletedAt" IS NULL AND g."startDate"<=${date}::date AND g."endDate">${date}::date GROUP BY s.mode`;
 return {attendance,incomplete,exams:[...upcoming,...published],classes:classes.slice(0,5),penalties,groupCounts:{internal:counts.find(x=>x.mode==='INTERNAL_GROUP')?.count??0,level:counts.find(x=>x.mode==='LEVEL_GROUP')?.count??0}};
}

export async function hrWidgets(tx:Tx,r:AuthRequest){
 const month=schoolClock().date.slice(0,7);
 const absences=await directorAbsences(tx,r);
 const [latestQuarter]=await tx.$queryRaw<{termId:string;name:string}[]>`
  SELECT c."termId",t.name FROM "KpiFinal" f
  JOIN "KpiCycle" c ON c.id=f."cycleId" AND c."schoolId"=f."schoolId"
  JOIN "Term" t ON t.id=c."termId" AND t."schoolId"=c."schoolId"
  WHERE f."schoolId"=${r.actor.schoolId} AND f."voidedAt" IS NULL
  ORDER BY t."startDate" DESC,t."endDate" DESC,f."createdAt" DESC,f.id LIMIT 1`;
 if(latestQuarter){
  const rows=await tx.$queryRaw<{name:string;score:number;status:string}[]>`
   WITH latest AS(SELECT DISTINCT ON(f."staffId") f."staffId",f.score,f.snapshot FROM "KpiFinal" f
    JOIN "KpiCycle" c ON c.id=f."cycleId" AND c."schoolId"=f."schoolId"
    WHERE f."schoolId"=${r.actor.schoolId} AND c."termId"=${latestQuarter.termId}::uuid AND f."voidedAt" IS NULL
    ORDER BY f."staffId",f."createdAt" DESC,f.revision DESC,f.id)
   SELECT snapshot->'person'->>'name' AS name,score::float8 AS score,'APPROVED'::text AS status
   FROM latest WHERE snapshot->'person'->>'staffType'='TEACHER' AND score IS NOT NULL
   ORDER BY score DESC,name,"staffId" LIMIT 1001`;
  return {month:latestQuarter.name,highest:rows.length<=1000?rows.slice(0,5):[],lowest:rows.length<=1000?[...rows].reverse().slice(0,5):[],total:rows.length<=1000?rows.length:null,limited:rows.length>1000,absences};
 }
 // Rank the latest revision for each teacher across the entire school, never a paginated subset.
 const rows=await tx.$queryRaw<{name:string;score:number;status:string}[]>`
  WITH latest AS(SELECT DISTINCT ON(k."staffId") k."staffId",k.snapshot,k.status FROM "KpiResult" k
   WHERE k."schoolId"=${r.actor.schoolId} AND k.month=${month} ORDER BY k."staffId",k.revision DESC)
  SELECT concat_ws(' ',p."lastName",p."firstName",NULLIF(p."middleName",'')) AS name,(k.snapshot->>'score')::numeric::float8 AS score,k.status
  FROM latest k JOIN "StaffProfile" p ON p.id=k."staffId" AND p."schoolId"=${r.actor.schoolId}
  WHERE p.active AND p.kind='TEACHER' AND k.status IN('DRAFT','APPROVED') AND k.snapshot->>'complete'='true' AND jsonb_typeof(k.snapshot->'score')='number'
  ORDER BY score DESC,name,p.id LIMIT 1001`;
 // Never present an arbitrary truncated selection as a school-wide ranking.
 if(rows.length>1000)return {month,highest:[],lowest:[],total:null,limited:true,absences};
 return {month,highest:rows.slice(0,5),lowest:[...rows].reverse().slice(0,5),total:rows.length,limited:false,absences};
}

export async function financeWidgets(tx:Tx,r:AuthRequest,months:number){
 const sid=r.actor.schoolId,{date}=schoolClock(),today=dateOnly(date),first=dateOnly(date.slice(0,7)+'-01');
 const start=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()-months+1,1));
 const cashOut=await directorCashOut(tx,r,start,date);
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
 const approvals=(await directorApprovalCounts(tx,r)).pendingDecisions;
 return {trend:trend.map(x=>{const out=cashOut.trend.find(o=>o.month===x.month);return {...x,expense:amount(out?.expense??null),payroll:amount(out?.payroll??null)}}),expenses:cashOut.expenses,payroll:cashOut.payroll,today:{...totals,net:amount(totals.net),receipts:amount(totals.receipts)},methods:methods.map(x=>({...x,amount:amount(x.amount)})),debtors,discounts:discounts.map(x=>({kind:x.kind,count:x._count._all})),approvals};
}

export async function systemWidgets(tx:Tx,r:AuthRequest,setup:Setup,communications:CommunicationsService){
 const sid=r.actor.schoolId,now=new Date();
 const announcements=await tx.$queryRaw<{id:string;title:string;kind:string;publishAt:Date;read:number;recipients:number}[]>`
  SELECT COALESCE(b.id,c.id) AS id,c.title,c.kind,c."publishAt",count(p.id) FILTER(WHERE p."readAt" IS NOT NULL)::int AS read,count(p.id)::int AS recipients
  FROM "Communication" c LEFT JOIN "CommunicationRecipient" p ON p."communicationId"=c.id AND p."schoolId"=c."schoolId"
  LEFT JOIN "BulletinRevision" v ON v."communicationId"=c.id AND v."schoolId"=c."schoolId"
  LEFT JOIN "BulletinPost" b ON b.id=v."postId" AND b."schoolId"=v."schoolId"
  WHERE c."schoolId"=${sid} AND c.status='PUBLISHED' AND c."publishAt"<=${now} AND (c."expiresAt" IS NULL OR c."expiresAt">${now})
  AND (v.id IS NULL OR (b."currentId"=c.id AND b.state='PUBLISHED'))
  GROUP BY c.id,b.id ORDER BY c."publishAt" DESC,c.id LIMIT 3`;
 const inbox=await communications.inboxWithin(tx,r,Object.assign(new CommunityQuery(),{page:1}));
 const alertWhere={schoolId:sid,state:{in:['NEW','INVESTIGATING']}};
 const [alertTotal,alerts]=await Promise.all([
  tx.securityAlert.count({where:alertWhere}),
  tx.securityAlert.findMany({where:alertWhere,select:{id:true,summary:true,severity:true,state:true,createdAt:true},orderBy:[{createdAt:'desc'},{id:'asc'}],take:3}),
 ]);
 const sessionFilter=Prisma.sql`u."schoolId"=${sid} AND u.active AND s."securityVersion"=u."securityVersion" AND s."expiresAt">${now} AND s."lastSeenAt">((${now}::timestamptz AT TIME ZONE 'UTC')-security_idle_interval(u.id,false))`;
 const sessions=await tx.$queryRaw<{name:string;role:string;device:string;ipMasked:string|null;lastSeenAt:Date;current:boolean}[]>(Prisma.sql`SELECT u.name,u.role,s.device,s."ipMasked",s."lastSeenAt" AT TIME ZONE 'UTC' AS "lastSeenAt",(s.id=${r.sessionId}::uuid) AS current FROM "Session" s JOIN "User" u ON u.id=s."userId" WHERE ${sessionFilter} ORDER BY (s.id=${r.sessionId}::uuid) DESC,s."lastSeenAt" DESC,s.id LIMIT 4`);
 const [count]=await tx.$queryRaw<{total:number}[]>(Prisma.sql`SELECT count(*)::int AS total FROM "Session" s JOIN "User" u ON u.id=s."userId" WHERE ${sessionFilter}`);
 const terms=setup.year?await tx.term.findMany({where:{schoolId:sid,academicYearId:setup.year.id},select:{id:true,name:true,startDate:true,endDate:true,status:true},orderBy:{order:'asc'},take:100}):[];
 return {announcements,unread:inbox.unread,sessions,sessionTotal:count.total,terms,alerts,alertTotal};
}
