import {Body,Controller,ForbiddenException,Get,Injectable,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {Authenticated,AuthRequest,Director} from './security';
import {CommunityCore,CommunityTx,fail,json,nameOf,personSelect} from './community-core';
import * as D from './community-dto';
import {ReportsService} from './reports';
import {ReportQuery} from './reports-dto';
import {schoolClock} from './school-clock';
import {dateOnly} from './student-rules';
const round=(n:number)=>Math.round(n*100)/100;
type Measure={key:string;name:string;source:string;weight:number;value:number|null;detail:string;evidence?:string};
type Snapshot={score:number|null;complete:boolean;measures:Measure[];staffName:string;position:string;trackedFrom:string;calculatedAt:string};
const access={academic:true,academicExport:false,finance:false,financeExport:false,staffId:null};
@Injectable()
export class KpiService {
 constructor(private readonly core:CommunityCore,private readonly reports:ReportsService){}
 async allowed(tx:CommunityTx,r:AuthRequest,write=false){const a=await this.core.access(tx,r);if(!(write?a.canKpiWrite:a.canKpiRead))throw new ForbiddenException();return a}
 async own(tx:CommunityTx,r:AuthRequest){if(!['TEACHER','ASSISTANT','ACCOUNTANT'].includes(r.actor.role))throw new ForbiddenException();const p=await tx.staffProfile.findFirst({where:{schoolId:r.actor.schoolId,userId:r.actor.id,active:true},select:{id:true}});if(!p)throw new ForbiddenException();return p.id}
 catalog(r:AuthRequest,q:D.CommunityQuery){return this.core.journal.read(r,async tx=>{await this.allowed(tx,r);const sid=r.actor.schoolId,where:Prisma.StaffProfileWhereInput={schoolId:sid,active:true,...(q.q?{OR:[{firstName:{contains:q.q,mode:'insensitive'}},{lastName:{contains:q.q,mode:'insensitive'}},{employeeNo:{contains:q.q,mode:'insensitive'}}]}:{})},[staff,total,policies]=await Promise.all([tx.staffProfile.findMany({where,select:{...personSelect,kind:true,position:true},orderBy:[{lastName:'asc'},{id:'asc'}],take:50,skip:(q.page-1)*50}),tx.staffProfile.count({where}),tx.kpiPolicy.findMany({where:{schoolId:sid},select:{id:true,effectiveMonth:true,criteria:true,createdAt:true},orderBy:{effectiveMonth:'desc'},take:1001})]);if(policies.length>1000)fail('KPI siyosatlari soni chegaradan oshdi.',413);return {staff:staff.map(p=>({id:p.id,name:nameOf(p),kind:p.kind,position:p.position})),policies,page:q.page,hasNext:q.page*50<total,staffTotal:total}})}
 policy(r:AuthRequest,b:D.KpiPolicyBody){this.core.admin(r);return this.core.journal.transaction(r,async tx=>{
  if(b.effectiveMonth<schoolClock().date.slice(0,7))fail('KPI siyosatini o‘tgan oyga qo‘llab bo‘lmaydi.');
  if(new Set(b.criteria.map(c=>c.key)).size!==b.criteria.length)fail('Mezon kalitlari takrorlanmasin.');
  const scopes=new Map<string,D.KpiCriterion[]>();for(const c of b.criteria){const scope=c.staffKind+':'+c.position.trim();const rows=scopes.get(scope)||[];rows.push({...c,position:c.position.trim()});scopes.set(scope,rows);if(c.staffKind==='STAFF'&&c.source!=='MANUAL'||c.staffKind==='TEACHER'&&c.source==='MANUAL')fail('O‘qituvchi mezonlari avtomatik, boshqa xodim mezonlari qo‘lda baholanadi.');if(c.source==='GROWTH'&&c.maximum>100)fail('O‘sish maqsadi 1–100 foiz punkt bo‘lsin.')}
  for(const rows of scopes.values()){if(rows.reduce((n,c)=>n+c.weight,0)!==100)fail('Har bir lavozim uchun mezonlar ulushi jami 100% bo‘lsin.');if(rows[0].staffKind==='TEACHER'&&(!rows.some(c=>c.source==='JOURNAL')||!rows.some(c=>c.source==='ACHIEVEMENT')))fail('O‘qituvchi uchun jurnal va o‘zlashtirish mezonlari kerak.');if(new Set(rows.map(c=>c.source)).size!==rows.length&&rows[0].staffKind==='TEACHER')fail('Avtomatik ko‘rsatkich takrorlanmasin.')}
  const old=await tx.kpiPolicy.findUnique({where:{schoolId_effectiveMonth:{schoolId:r.actor.schoolId,effectiveMonth:b.effectiveMonth}}});if(old)fail('Shu oy uchun siyosat mavjud. Keyingi oyga yangi versiya yarating.',409);
  const p=await tx.kpiPolicy.create({data:{schoolId:r.actor.schoolId,effectiveMonth:b.effectiveMonth,criteria:json([...scopes.values()].flat()),createdById:r.actor.id,createdAt:new Date()}});await this.core.record(tx,r,'KPI_POLICY_CREATED',p.id,{effectiveMonth:p.effectiveMonth,criteria:b.criteria},undefined,b.reason);return p;
 })}
 async calculate(tx:CommunityTx,r:AuthRequest,b:D.EvaluateKpi){
  const sid=r.actor.schoolId,staff=await tx.staffProfile.findFirst({where:{id:b.staffId,schoolId:sid},select:{...personSelect,kind:true,position:true}});if(!staff)throw new NotFoundException();
  if(b.month>schoolClock().date.slice(0,7))fail('Kelajakdagi oy uchun natija hisoblanmaydi.');
  const policy=await tx.kpiPolicy.findFirst({where:{schoolId:sid,effectiveMonth:{lte:b.month}},orderBy:{effectiveMonth:'desc'}});if(!policy)fail('Avval KPI mezonlari va ulushlarini belgilang.');
  const all=policy.criteria as unknown as D.KpiCriterion[],byKind=all.filter(c=>c.staffKind===staff.kind),specific=byKind.filter(c=>c.position===staff.position&&c.position!==''),criteria=specific.length?specific:byKind.filter(c=>c.position==='');if(!criteria.length)fail('Shu lavozim uchun KPI mezoni yo‘q.');
  if(new Set(b.manual.map(x=>x.key)).size!==b.manual.length||b.manual.some(x=>!criteria.some(c=>c.key===x.key&&c.source==='MANUAL'&&x.value<=c.maximum)))fail('Qo‘lda baholash qiymatlarini tekshiring.');
  const first=b.month+'-01',last=new Date(Date.UTC(Number(b.month.slice(0,4)),Number(b.month.slice(5,7)),0)).toISOString().slice(0,10),clock=schoolClock();
  const tracked=schoolClock(policy.createdAt).date,from=first>tracked?first:tracked;
  let journal:{total:number;timely:number}|undefined;
  if(criteria.some(c=>c.source==='JOURNAL')){
   const year=await tx.academicYear.findFirst({where:{schoolId:sid,startDate:{lte:dateOnly(last)},endDate:{gte:dateOnly(first)}},select:{id:true},orderBy:{startDate:'desc'}});
   if(year){const q=new ReportQuery();q.teacherId=staff.id;
    [journal]=await tx.$queryRaw<{total:number;timely:number}[]>(Prisma.sql`${this.reports.lessonCte(r,q,access,{year,from,to:last})}
      SELECT count(*)::int AS total,count(*) FILTER(WHERE NOT EXISTS(SELECT 1 FROM "AttendanceSeal" ats WHERE ats."lessonId"=l.id AND ats."schoolId"=${sid} AND (ats."finalizedAt" IS NULL OR ats."firstFinalizedAt">((l.date+time '23:59:59') AT TIME ZONE 'Asia/Tashkent'))) AND c."completedAt"<=((l.date+time '20:00') AT TIME ZONE 'Asia/Tashkent') AND btrim(COALESCE(l.topic,''))<>'' AND EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."schoolId"=${sid} AND p."lessonId"=l.id) AND NOT EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."schoolId"=${sid} AND p."lessonId"=l.id AND p.attendance='UNKNOWN'))::int AS timely
      FROM lessons l LEFT JOIN "JournalCompletion" c ON c."lessonId"=l.id AND c."schoolId"=${sid} AND c."teacherId"=${staff.id}::uuid
      WHERE NOT l.cancelled AND ((l.date+time '20:00') AT TIME ZONE 'Asia/Tashkent')>=${policy.createdAt}
      AND (l.date<${clock.date}::date OR l.date=${clock.date}::date AND ${clock.minute}>=1200)`);
   }
  }
  const learning=criteria.some(c=>['ACHIEVEMENT','GROWTH'].includes(c.source))?await this.learning(tx,r,staff.id,first,last):{average:null,growth:null,count:0,pairs:0};
  const measures:Measure[]=criteria.map(c=>{
   if(c.source==='JOURNAL')return {key:c.key,name:c.name,source:c.source,weight:c.weight,value:journal?.total?round(journal.timely/journal.total*100):null,detail:journal?.total?`${journal.timely}/${journal.total} ta dars 20:00 gacha to‘liq yuritilgan`:'Hisoblanadigan, kuzatuv boshlanganidan keyingi dars yo‘q'};
   if(c.source==='ACHIEVEMENT')return {key:c.key,name:c.name,source:c.source,weight:c.weight,value:learning.average,detail:`Oy oxirigacha tasdiqlangan eng so‘nggi chorak: ${learning.count} ta o‘quvchi–fan natijasi`};
   if(c.source==='GROWTH')return {key:c.key,name:c.name,source:c.source,weight:c.weight,value:learning.growth===null?null:round(Math.max(0,Math.min(100,learning.growth/c.maximum*100))),detail:`Bir xil o‘quvchi–fan juftligi: ${learning.pairs}; o‘sish ${learning.growth??'—'} foiz punkt; maqsad ${c.maximum}`};
   const manual=b.manual.find(x=>x.key===c.key);return {key:c.key,name:c.name,source:c.source,weight:c.weight,value:manual?round(manual.value/c.maximum*100):null,detail:manual?`${manual.value}/${c.maximum}`:'Baholash kiritilmagan',...(manual?{evidence:manual.evidence}:{})};
  });
  const complete=measures.every(m=>m.value!==null),score=complete?round(measures.reduce((s,m)=>s+m.value!*m.weight/100,0)):null;
  const snapshot:Snapshot={score,complete,measures,staffName:nameOf(staff),position:staff.position,trackedFrom:from,calculatedAt:new Date().toISOString()};
  return {policyId:policy.id,snapshot};
 }
 async learning(tx:CommunityTx,r:AuthRequest,teacherId:string,first:string,last:string){
  const sid=r.actor.schoolId,terms=await tx.$queryRaw<{id:string;academicYearId:string;order:number}[]>`SELECT t.id,t."academicYearId",t."order" FROM "Term" t JOIN "JournalTermState" s ON s."termId"=t.id AND s."schoolId"=t."schoolId" WHERE t."schoolId"=${sid} AND t."endDate"<=${last}::date AND s."closedAt" IS NOT NULL AND s."closedAt"<=((${last}::date+1)::timestamp AT TIME ZONE 'Asia/Tashkent') AND EXISTS(SELECT 1 FROM "JournalLesson" l WHERE l."schoolId"=t."schoolId" AND l."termId"=t.id AND l."teacherId"=${teacherId}::uuid AND NOT l.cancelled) ORDER BY t."endDate" DESC,t."order" DESC LIMIT 1`;
  const values:number[]=[],deltas:number[]=[];for(const term of terms){const closed=await tx.journalTermState.findFirst({where:{schoolId:sid,termId:term.id,closedAt:{not:null}}});if(!closed)continue;
   const cohort=await tx.$queryRaw<{studentId:string;subjectId:string}[]>`SELECT DISTINCT p."studentId",l."subjectId" FROM "JournalParticipant" p JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE l."schoolId"=${sid} AND l."termId"=${term.id}::uuid AND l."teacherId"=${teacherId}::uuid AND NOT l.cancelled LIMIT 10001`;
   if(cohort.length>10000)fail('KPI qamrovi chegaradan oshdi.',413);const keys=new Set(cohort.map(x=>x.studentId+':'+x.subjectId));
   type Final={studentId:string;subjectId:string;status:string;value:number|null};
   const current=(closed.results as unknown as Final[]).filter(x=>keys.has(x.studentId+':'+x.subjectId)&&x.status==='READY'&&typeof x.value==='number');
   const previousTerm=await tx.term.findFirst({where:{schoolId:sid,academicYearId:term.academicYearId,order:term.order-1},select:{id:true}}),previous=previousTerm?await tx.journalTermState.findFirst({where:{schoolId:sid,termId:previousTerm.id,closedAt:{not:null}}}):null;
   const prior=new Map(((previous?.results||[]) as unknown as Final[]).filter(x=>x.status==='READY'&&typeof x.value==='number').map(x=>[x.studentId+':'+x.subjectId,x.value!]));
   for(const x of current){values.push(x.value!);const p=prior.get(x.studentId+':'+x.subjectId);if(p!==undefined)deltas.push(x.value!-p)}
  }
  return {average:values.length?round(values.reduce((s,x)=>s+x,0)/values.length):null,growth:deltas.length?round(deltas.reduce((s,x)=>s+x,0)/deltas.length):null,count:values.length,pairs:deltas.length};
 }
 preview(r:AuthRequest,b:D.EvaluateKpi){return this.core.journal.read(r,async tx=>{await this.allowed(tx,r,true);return this.calculate(tx,r,b)})}
 evaluate(r:AuthRequest,b:D.EvaluateKpi){return this.core.journal.transaction(r,async tx=>{await this.allowed(tx,r,true);const old=await tx.kpiResult.findFirst({where:{schoolId:r.actor.schoolId,staffId:b.staffId,month:b.month},orderBy:{revision:'desc'}});if(old&&old.status==='APPROVED')fail('Tasdiqlangan natija o‘zgarmaydi. Direktor avval uni bekor qilishi kerak.',409);if((old?.version||0)!==b.version)fail('Natija yangilangan. Qayta oching.',409);
  const calculated=await this.calculate(tx,r,b),data={policyId:calculated.policyId,snapshot:json(calculated.snapshot),reason:b.reason};
  const row=old&&old.status==='DRAFT'?await tx.kpiResult.update({where:{id:old.id,version:b.version},data:{...data,version:{increment:1}}}):await tx.kpiResult.create({data:{...data,schoolId:r.actor.schoolId,staffId:b.staffId,month:b.month,revision:(old?.revision||0)+1,createdById:r.actor.id}});
  await this.core.record(tx,r,'KPI_RESULT_SAVED',row.id,{month:b.month,staffId:b.staffId,snapshot:calculated.snapshot},old?{snapshot:old.snapshot,status:old.status}:{},b.reason);return row;
 })}
 approve(r:AuthRequest,id:string,b:D.CommunityVersion,voided=false){this.core.admin(r);return this.core.journal.transaction(r,async tx=>{const row=await tx.kpiResult.findFirst({where:{id,schoolId:r.actor.schoolId}});if(!row)throw new NotFoundException();if(row.version!==b.version||voided&&row.status!=='APPROVED'||!voided&&row.status!=='DRAFT')fail('Natija yangilangan.',409);
  if(!voided){if(row.month>=schoolClock().date.slice(0,7))fail('Oylik natija faqat oy tugagach tasdiqlanadi.');if(!(row.snapshot as unknown as Snapshot).complete)fail('Barcha KPI ko‘rsatkichlari uchun dalil yetarli emas.');}
  const next=await tx.kpiResult.update({where:{id,version:b.version},data:{status:voided?'VOIDED':'APPROVED',version:{increment:1},...(!voided?{approvedById:r.actor.id,approvedAt:new Date()}:{}),reason:b.reason}});await this.core.record(tx,r,voided?'KPI_RESULT_VOIDED':'KPI_RESULT_APPROVED',id,{status:next.status,score:(row.snapshot as unknown as Snapshot).score},{status:row.status},b.reason);return next;
 })}
 list(r:AuthRequest,q:D.CommunityQuery,mine=false){return this.core.journal.read(r,async tx=>{const staffId=mine?await this.own(tx,r):q.staffId;if(!mine)await this.allowed(tx,r);const where={schoolId:r.actor.schoolId,...(staffId?{staffId}:{}),...(q.month?{month:q.month}:{}),...(mine?{status:{in:['APPROVED','VOIDED']}}:{})},[total,items]=await Promise.all([tx.kpiResult.count({where}),tx.kpiResult.findMany({where,select:{id:true,staffId:true,month:true,policyId:true,snapshot:true,status:true,version:true,revision:true,approvedAt:true,reason:true},orderBy:[{month:'desc'},{revision:'desc'},{id:'asc'}],take:25,skip:(q.page-1)*25})]);return {items,total,page:q.page,hasNext:q.page*25<total}})}
}
@Controller('kpi') @Authenticated()
export class KpiController {
 constructor(private readonly service:KpiService){}
 @Get('catalog') catalog(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.catalog(r,q)}
 @Post('policies') @Director() policy(@Req()r:AuthRequest,@Body()b:D.KpiPolicyBody){return this.service.policy(r,b)}
 @Post('preview') preview(@Req()r:AuthRequest,@Body()b:D.EvaluateKpi){return this.service.preview(r,b)}
 @Post('results') evaluate(@Req()r:AuthRequest,@Body()b:D.EvaluateKpi){return this.service.evaluate(r,b)}
 @Get('results') list(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.list(r,q)}
 @Get('mine') mine(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.list(r,q,true)}
 @Post('results/:id/approve') @Director() approve(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.CommunityVersion){return this.service.approve(r,id,b)}
 @Post('results/:id/void') @Director() void(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.CommunityVersion){return this.service.approve(r,id,b,true)}
}
