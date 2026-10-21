import {Controller,ForbiddenException,Get,Injectable,NotFoundException,Query,Req} from '@nestjs/common';
import {IsOptional,IsUUID,IsIn,IsInt,Min,Max} from 'class-validator';
import {Type} from 'class-transformer';
import {studentRanking,classPoints} from './director-ranking';
import {educationWidgets,hrWidgets,financeWidgets,systemWidgets} from './director-widgets';
import {Prisma} from '@prisma/client';
import {AuthRequest,Director} from './security';
import {JournalService} from './journal';
import {ReportsService,ReportError} from './reports';
import {ReportQuery} from './reports-dto';
import {dateOnly} from './student-rules';
import {schoolClock} from './school-clock';
import {overdueBalances} from './finance-overdue';
type Tx=Prisma.TransactionClient;
class ReadinessQuery{}
class WidgetsQuery{@IsIn(['education','hr','finance','system']) section!:string;@IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(6) months=6}
class RankingQuery{@IsOptional() @IsUUID() termId?:string;@IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(11) grade?:number}
class PointsQuery{@IsIn(['WEEK','MONTH','TERM']) period!:'WEEK'|'MONTH'|'TERM'}
class HomeQuery{@IsOptional() @IsUUID() classId?:string}
const stamp=(d:Date)=>d.toISOString().slice(0,10);
const pct=(present:number,known:number)=>known?Math.round(present/known*1000)/10:null;
const access={academic:true,academicExport:true,finance:true,financeExport:true,staffId:null};
const money=(n:Prisma.Decimal|null|undefined)=>new Prisma.Decimal(n??0).toFixed(2);
@Injectable()
export class DirectorHomeService{
 constructor(private readonly journal:JournalService,private readonly reports:ReportsService){}
 async read<T>(r:AuthRequest,work:(tx:Tx)=>Promise<T>){if(r.actor.role!=='DIRECTOR')throw new ForbiddenException();return this.journal.read(r,work)}
 async setup(tx:Tx,r:AuthRequest,today:string){
  const sid=r.actor.schoolId,day=dateOnly(today);
  const year=await tx.academicYear.findFirst({where:{schoolId:sid,status:'ACTIVE'},select:{id:true,name:true,startDate:true,endDate:true},orderBy:{startDate:'desc'}});
  const [subjects,rooms,classes,term]=await Promise.all([
   tx.subject.count({where:{schoolId:sid,active:true}}),tx.room.count({where:{schoolId:sid,active:true}}),
   year?tx.schoolClass.findMany({where:{schoolId:sid,academicYearId:year.id,active:true},select:{id:true,code:true,shift:true},orderBy:[{grade:'asc'},{code:'asc'}],take:1001}):[],
   year?tx.term.findFirst({where:{schoolId:sid,academicYearId:year.id,OR:[{status:'OPEN'},{autoCalendar:true,status:{not:'CLOSED'}}],startDate:{lte:day},endDate:{gte:day}},select:{id:true,name:true,startDate:true,endDate:true}}):null,
  ]);
  if(classes.length>1000)throw new ReportError('Sinflar soni qo‘llab-quvvatlangan chegaradan oshdi.',413);
  const missingBell=year?await tx.$queryRaw<{id:string;code:string}[]>`SELECT c."id",c."code" FROM "SchoolClass" c
   WHERE c."schoolId"=${sid} AND c."academicYearId"=${year.id}::uuid AND c."active"
   AND NOT EXISTS(SELECT 1 FROM "BellSchedule" b WHERE b."schoolId"=c."schoolId" AND b."academicYearId"=c."academicYearId" AND b."shift"=c."shift" AND b."startDate"<=${today}::date AND b."endDate">${today}::date
    AND NOT EXISTS(SELECT 1 FROM "BellScheduleRemoval" x WHERE x."schoolId"=b."schoolId" AND x."scheduleId"=b."id")
    AND (b."allClasses" OR EXISTS(SELECT 1 FROM "BellScheduleClass" bc WHERE bc."schoolId"=b."schoolId" AND bc."scheduleId"=b."id" AND bc."classId"=c."id"))
    AND EXISTS(SELECT 1 FROM "BellSlot" s WHERE s."schoolId"=b."schoolId" AND s."scheduleId"=b."id")) ORDER BY c."code" LIMIT 1001`:[];
  return {year,term,classes,subjects,rooms,missingBell};
 }
 widgets(r:AuthRequest,q:WidgetsQuery){return this.read(r,async tx=>{if(q.section==='hr')return hrWidgets(tx,r);if(q.section==='finance')return financeWidgets(tx,r,q.months);const setup=await this.setup(tx,r,schoolClock().date);return q.section==='education'?educationWidgets(tx,r,this.reports,setup):systemWidgets(tx,r,setup)})}
 ranking(r:AuthRequest,q:RankingQuery){return this.read(r,tx=>studentRanking(tx,r,q))}
 points(r:AuthRequest,q:PointsQuery){return this.read(r,tx=>classPoints(tx,r,q.period))}
 readiness(r:AuthRequest){const today=schoolClock().date;return this.read(r,tx=>this.setup(tx,r,today))}
 summary(r:AuthRequest,q:HomeQuery){const now=new Date(),{date:today,time,minute}=schoolClock(now);
  return this.read(r,async tx=>{
   const sid=r.actor.schoolId,setup=await this.setup(tx,r,today),{year,classes}=setup;
   if(q.classId&&!classes.some(c=>c.id===q.classId))throw new NotFoundException();
   const start=stamp(new Date(dateOnly(today).getTime()-6*86400000));
   const [overdue]=await tx.$queryRaw<{amount:Prisma.Decimal;students:bigint;invoices:bigint}[]>(Prisma.sql`SELECT COALESCE(sum(balance),0)::numeric AS amount,count(DISTINCT "studentId") FILTER(WHERE balance>0) AS students,count(*) FILTER(WHERE balance>0) AS invoices FROM (${overdueBalances(sid,today)}) x`);
   const [cash,debt,pendingDecisions,awaitingExecution]=await Promise.all([
    tx.financeOperation.aggregate({where:{schoolId:sid,paidAt:{gte:dateOnly(today.slice(0,7)+'-01'),lte:dateOnly(today)}},_sum:{cashDelta:true}}),
    tx.financeOperation.aggregate({where:{schoolId:sid,paidAt:{lte:dateOnly(today)}},_sum:{debtDelta:true}}),
    tx.financeApproval.count({where:{schoolId:sid,status:'PENDING'}}),tx.financeApproval.count({where:{schoolId:sid,status:'APPROVED'}}),
   ]);
   const finance={debt:money(debt._sum.debtDelta),overdue:money(overdue?.amount),students:Number(overdue?.students??0),invoices:Number(overdue?.invoices??0),netCash:money(cash._sum.cashDelta),pendingDecisions,awaitingExecution};
   let journal:{total:number;unopened:number;missingTopic:number;recorded:number}|null=null;
   let lessons:{items:HomeLesson[];total:number}={items:[],total:0};
   let ongoing:{items:HomeLesson[];total:number}={items:[],total:0};
   let attendance:AttendanceDay[]=[];
   if(year){
    const until=today<stamp(year.endDate)?today:stamp(year.endDate);
    if(dateOnly(until).getTime()-year.startDate.getTime()>370*86400000)throw new ReportError('Faol o‘quv yili davri juda katta. Yil sanalarini tekshiring.',413);
    const base=(from:string,to:string)=>this.reports.lessonCte(r,new ReportQuery(),access,{year,from,to});
    [journal]=await tx.$queryRaw<NonNullable<typeof journal>[]>(Prisma.sql`${base(stamp(year.startDate),today<stamp(year.endDate)?today:stamp(year.endDate))}
     SELECT count(*)::int AS total,count(*) FILTER(WHERE id IS NULL)::int AS unopened,
      count(*) FILTER(WHERE id IS NOT NULL AND btrim(COALESCE(topic,''))='')::int AS "missingTopic",
      count(*) FILTER(WHERE id IS NOT NULL AND btrim(COALESCE(topic,''))<>'')::int AS recorded
     FROM lessons WHERE NOT cancelled AND (date<${today}::date OR date=${today}::date AND "endMinute"<=${minute})`);
    attendance=await tx.$queryRaw<AttendanceDay[]>(Prisma.sql`${base(start,today)} SELECT l.date::text AS date,
     count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE'))::int AS present,
     count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE','ABSENT','EXCUSED'))::int AS known,
     count(*) FILTER(WHERE p.attendance='UNKNOWN')::int AS unknown
     FROM lessons l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=${sid}
     WHERE NOT l.cancelled AND (l.date<${today}::date OR l."startMinute"<=${minute})
     ${q.classId?Prisma.sql`AND p."classId"=${q.classId}::uuid`:Prisma.empty} GROUP BY l.date ORDER BY l.date`);
    const [result]=await tx.$queryRaw<{total:number;items:HomeLesson[];ongoingCount:number;ongoingItems:HomeLesson[]}[]>(Prisma.sql`${base(today,today)}, listed AS(
     SELECT id,"seriesId",ordinal,"startMinute","endMinute","scopeName","subjectName","teacherName","roomName",mode FROM lessons WHERE NOT cancelled)
     SELECT (SELECT count(*)::int FROM listed) AS total,COALESCE((SELECT jsonb_agg(t ORDER BY "startMinute",ordinal,"seriesId") FROM(SELECT * FROM listed ORDER BY "startMinute",ordinal,"seriesId" LIMIT 50)t),'[]'::jsonb) AS items,
     (SELECT count(*)::int FROM listed WHERE "startMinute"<=${minute} AND "endMinute">${minute}) AS "ongoingCount",
     COALESCE((SELECT jsonb_agg(t ORDER BY "startMinute",ordinal,"seriesId") FROM(SELECT * FROM listed WHERE "startMinute"<=${minute} AND "endMinute">${minute} ORDER BY "startMinute",ordinal,"seriesId" LIMIT 50)t),'[]'::jsonb) AS "ongoingItems"`);
    lessons={items:result.items,total:result.total};ongoing={items:result.ongoingItems,total:result.ongoingCount};
   }
   const chart=Array.from({length:7},(_,i)=>{const date=stamp(new Date(dateOnly(start).getTime()+i*86400000)),a=attendance.find(x=>x.date===date);return {date,present:a?.present??0,known:a?.known??0,unknown:a?.unknown??0,rate:pct(a?.present??0,a?.known??0)}});
   // A selected class changes only the chart. The school-wide KPI is independent.
   let todayAttendance=chart[6];
   if(q.classId&&year){const [all]=await tx.$queryRaw<{present:number;known:number;unknown:number}[]>`SELECT count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE'))::int AS present,count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE','ABSENT','EXCUSED'))::int AS known,count(*) FILTER(WHERE p.attendance='UNKNOWN')::int AS unknown FROM "JournalParticipant" p JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE l."schoolId"=${sid} AND l."academicYearId"=${year.id}::uuid AND l.date=${today}::date AND NOT l.cancelled AND l."startMinute"<=${minute}`;todayAttendance={date:today,...all,rate:pct(all.present,all.known)}}
   return {generatedAt:now.toISOString(),date:today,time,setup,finance,journal,lessons,ongoing,attendance:{today:todayAttendance,chart,classId:q.classId??null}};
  });
 }
}
type AttendanceDay={date:string;present:number;known:number;unknown:number};
type HomeLesson={id:string|null;seriesId:string;ordinal:number;startMinute:number;endMinute:number;scopeName:string;subjectName:string;teacherName:string;roomName:string;mode:string};
@Controller('dashboard') @Director()
export class DirectorHomeController{
 constructor(private readonly service:DirectorHomeService){}
 @Get('ranking') ranking(@Req()r:AuthRequest,@Query()q:RankingQuery){return this.service.ranking(r,q)}
 @Get('points') points(@Req()r:AuthRequest,@Query()q:PointsQuery){return this.service.points(r,q)}
 @Get('widgets') @Director() widgets(@Req()r:AuthRequest,@Query()q:WidgetsQuery){return this.service.widgets(r,q)}
 @Get('summary') summary(@Req()r:AuthRequest,@Query()q:HomeQuery){return this.service.summary(r,q)}
 @Get('readiness') readiness(@Req()r:AuthRequest,@Query()_q:ReadinessQuery){return this.service.readiness(r)}
}
