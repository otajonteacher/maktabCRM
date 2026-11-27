import {directorApprovalCounts} from './director-finance';
import {BulletinCore} from './bulletin-core';
import {SecurityCore,securityPolicy,sessionIdleMs} from './security-core';
import {CommunicationsService} from './communications';
import {AttendanceService} from './attendance';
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
 constructor(private readonly journal:JournalService,private readonly reports:ReportsService,private readonly attendanceService:AttendanceService,private readonly communications:CommunicationsService,private readonly security:SecurityCore,private readonly bulletin:BulletinCore){}
 async read<T>(r:AuthRequest,work:(tx:Tx)=>Promise<T>){if(r.actor.role!=='DIRECTOR'&&!r.technicalAdmin)throw new ForbiddenException();return this.journal.read(r,async tx=>{await this.security.context(tx,r);return work(tx)})}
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
 widgets(r:AuthRequest,q:WidgetsQuery){return this.read(r,async tx=>{
  if(q.section==='hr')return hrWidgets(tx,r);
  if(q.section==='finance'){if(r.technicalAdmin)throw new ForbiddenException();return financeWidgets(tx,r,q.months);}
  const setup=await this.setup(tx,r,schoolClock().date);
  if(q.section==='education')return educationWidgets(tx,r,this.reports,setup,this.attendanceService);
  await this.bulletin.context(tx,r);
  if(r.technicalAdmin)throw new ForbiddenException();
  return systemWidgets(tx,r,setup,this.communications);
 })}
 ranking(r:AuthRequest,q:RankingQuery){return this.read(r,tx=>studentRanking(tx,r,q))}
 points(r:AuthRequest,q:PointsQuery){return this.read(r,tx=>classPoints(tx,r,q.period))}
 readiness(r:AuthRequest){const today=schoolClock().date;return this.read(r,tx=>this.setup(tx,r,today))}
 private async financeSummary(tx:Tx,r:AuthRequest,today:string){
   const sid=r.actor.schoolId;
   if(!r.permissions?.some(g=>g.module==='finance'&&g.read) || !r.sessionLastSeenAt ||
      Date.now()-r.sessionLastSeenAt.getTime()>=await sessionIdleMs(tx,r.actor,true) ||
      (await securityPolicy(tx,sid)).emergency)return null;
   const [overdue]=await tx.$queryRaw<{amount:Prisma.Decimal;students:bigint;invoices:bigint}[]>(Prisma.sql`SELECT COALESCE(sum(balance),0)::numeric AS amount,count(DISTINCT "studentId") FILTER(WHERE balance>0) AS students,count(*) FILTER(WHERE balance>0) AS invoices FROM (${overdueBalances(sid,today)}) x`);
   const [cash,debt,approvals]=await Promise.all([
    tx.financeOperation.aggregate({where:{schoolId:sid,paidAt:{gte:dateOnly(today.slice(0,7)+'-01'),lte:dateOnly(today)}},_sum:{cashDelta:true}}),
    tx.financeOperation.aggregate({where:{schoolId:sid,paidAt:{lte:dateOnly(today)}},_sum:{debtDelta:true}}),
    directorApprovalCounts(tx,r),
   ]);
   return {debt:money(debt._sum.debtDelta),overdue:money(overdue?.amount),students:Number(overdue?.students??0),invoices:Number(overdue?.invoices??0),netCash:money(cash._sum.cashDelta),...approvals};
 }
 summary(r:AuthRequest,q:HomeQuery){const now=new Date(),{date:today,time,minute}=schoolClock(now);
  return this.read(r,async tx=>{
   const setup=await this.setup(tx,r,today),{year,classes}=setup;
   if(q.classId&&!classes.some(c=>c.id===q.classId))throw new NotFoundException();
   const start=stamp(new Date(dateOnly(today).getTime()-6*86400000));
   const finance=r.technicalAdmin?null:await this.financeSummary(tx,r,today);
   const sid=r.actor.schoolId;
   const accountStatus=r.technicalAdmin?await tx.$queryRaw<{active:number;blocked:number;loginProblems:number}[]>`
    SELECT count(*) FILTER(WHERE u.active)::int AS active,
    count(*) FILTER(WHERE NOT u.active)::int AS blocked,
    count(*) FILTER(WHERE u.active AND (s."lockedUntil">${now} OR s."failedStreak">0 OR
     (u."mustChangePassword" AND s."temporaryExpiresAt"<=${now})))::int AS "loginProblems"
    FROM "User" u LEFT JOIN "StaffAccountSecurity" s ON s."userId"=u.id AND s."schoolId"=u."schoolId"
    WHERE u."schoolId"=${sid} AND technical_admin_account_target(${r.actor.id}::uuid,${sid},u.id)
   `:null;
   let journalQuality:{ungradedTeachers:number;late:number;ungraded:number}|null=null;
   let journal:{total:number;unopened:number;missingTopic:number;recorded:number}|null=null;
   let lessons:{items:HomeLesson[];total:number}={items:[],total:0};
   let ongoing:{items:HomeLesson[];total:number}={items:[],total:0};
   if(year){
    const until=today<stamp(year.endDate)?today:stamp(year.endDate);
    if(dateOnly(until).getTime()-year.startDate.getTime()>370*86400000)throw new ReportError('Faol o‘quv yili davri juda katta. Yil sanalarini tekshiring.',413);
    const base=(from:string,to:string)=>this.reports.lessonCte(r,new ReportQuery(),access,{year,from,to});
    [journal]=await tx.$queryRaw<NonNullable<typeof journal>[]>(Prisma.sql`${base(stamp(year.startDate),today<stamp(year.endDate)?today:stamp(year.endDate))}
     SELECT count(*)::int AS total,count(*) FILTER(WHERE id IS NULL)::int AS unopened,
      count(*) FILTER(WHERE id IS NOT NULL AND btrim(COALESCE(topic,''))='')::int AS "missingTopic",
      count(*) FILTER(WHERE id IS NOT NULL AND btrim(COALESCE(topic,''))<>'')::int AS recorded
     FROM lessons WHERE NOT cancelled AND (date<${today}::date OR date=${today}::date AND "endMinute"<=${minute})`);
    if(r.technicalAdmin){
     [journalQuality]=await tx.$queryRaw<NonNullable<typeof journalQuality>[]>(Prisma.sql`
      ${base(stamp(year.startDate),until)}, finished AS (
       SELECT l.id,l."teacherId",EXISTS(SELECT 1 FROM "JournalMark" m
        WHERE m."schoolId"=${sid} AND m."lessonId"=l.id AND m.status='SCORED') AS scored
       FROM lessons l WHERE NOT cancelled AND (date<${today}::date OR date=${today}::date AND "endMinute"<=${minute})
      ), late AS (
       SELECT DISTINCT j.id FROM "JournalLesson" j
       JOIN "AuditEvent" a ON a."entityId"=j.id::text AND a.action='JOURNAL_SAVED' AND a.after->'late'='true'::jsonb
       WHERE j."schoolId"=${sid} AND j."academicYearId"=${year.id}::uuid
      )
      SELECT (SELECT count(*)::int FROM (SELECT "teacherId" FROM finished GROUP BY "teacherId" HAVING NOT bool_or(scored)) t) AS "ungradedTeachers",
       count(*) FILTER(WHERE id IN(SELECT id FROM late))::int AS late,
       count(*) FILTER(WHERE id IS NOT NULL AND NOT scored)::int AS ungraded FROM finished
     `);
    }
    const [result]=await tx.$queryRaw<{total:number;items:HomeLesson[];ongoingCount:number;ongoingItems:HomeLesson[]}[]>(Prisma.sql`${base(today,today)}, listed AS(
     SELECT id,"seriesId",ordinal,"startMinute","endMinute","scopeName","subjectName","teacherName","roomName",mode FROM lessons WHERE NOT cancelled)
     SELECT (SELECT count(*)::int FROM listed) AS total,COALESCE((SELECT jsonb_agg(t ORDER BY "startMinute",ordinal,"seriesId") FROM(SELECT * FROM listed ORDER BY "startMinute",ordinal,"seriesId" LIMIT 50)t),'[]'::jsonb) AS items,
     (SELECT count(*)::int FROM listed WHERE "startMinute"<=${minute} AND "endMinute">${minute}) AS "ongoingCount",
     COALESCE((SELECT jsonb_agg(t ORDER BY "startMinute",ordinal,"seriesId") FROM(SELECT * FROM listed WHERE "startMinute"<=${minute} AND "endMinute">${minute} ORDER BY "startMinute",ordinal,"seriesId" LIMIT 50)t),'[]'::jsonb) AS "ongoingItems"`);
    lessons={items:result.items,total:result.total};ongoing={items:result.ongoingItems,total:result.ongoingCount};
   }
   const chart:AttendanceDay[]=[];
   let todayAttendance:AttendanceDay={date:today,present:0,known:0,unknown:0};
   for(let i=0;i<7;i++){const date=stamp(new Date(dateOnly(start).getTime()+i*86400000)),data=year?await this.attendanceService.dayData(tx,r,date):[],summary=this.attendanceService.dailySummary(data,date,q.classId);chart.push({date,...summary});if(date===today)todayAttendance={date,...this.attendanceService.dailySummary(data,date)};}
   const chartWithRate=chart.map(a=>({...a,rate:pct(a.present,a.known)}));
   const todayWithRate={...todayAttendance,rate:pct(todayAttendance.present,todayAttendance.known)};

   return {generatedAt:now.toISOString(),date:today,time,setup,finance,journal,...(r.technicalAdmin?{accountStatus:accountStatus?.[0],journalQuality}:{}),lessons,ongoing,attendance:{today:todayWithRate,chart:chartWithRate,classId:q.classId??null}};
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
