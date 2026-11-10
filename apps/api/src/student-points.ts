import {DisciplineService} from './discipline';
import {DisciplineGive} from './discipline-dto';
import {termLocked} from './settings-rules';
import {Body,Controller,ForbiddenException,Get,Injectable,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {Authenticated,AuthRequest,Director} from './security';
import {CommunityCore,CommunityTx,fail,nameOf,personSelect} from './community-core';
import * as D from './community-dto';
import {schoolClock} from './school-clock';
import {dateOnly} from './student-rules';
const pointSelect={id:true,lessonId:true,studentId:true,kind:true,criterionName:true,points:true,note:true,createdById:true,createdAt:true,voidedAt:true,voidReason:true,version:true} as const;
@Injectable()
export class StudentPointsService {
 constructor(private readonly core:CommunityCore,private readonly discipline:DisciplineService){}
 async teacher(tx:CommunityTx,r:AuthRequest){if(r.actor.role!=='TEACHER')throw new ForbiddenException();const p=await tx.staffProfile.findFirst({where:{userId:r.actor.id,schoolId:r.actor.schoolId,active:true,kind:'TEACHER'},select:{id:true}});if(!p)throw new ForbiddenException();return p}
 criteria(r:AuthRequest,q:D.CommunityQuery){return this.core.journal.read(r,async tx=>{if(!['DIRECTOR','TEACHER'].includes(r.actor.role))throw new ForbiddenException();return {items:await tx.studentPointCriterion.findMany({where:{schoolId:r.actor.schoolId,...(q.pointKind?{kind:q.pointKind}:{}),...(r.actor.role==='TEACHER'?{active:true}:{})},select:{id:true,name:true,kind:true,points:true,active:true,version:true},orderBy:[{name:'asc'},{id:'asc'}],take:501})}})}
 criterion(r:AuthRequest,b:D.PointCriterionBody){this.core.admin(r);return this.core.journal.transaction(r,async tx=>{const old=b.id?await tx.studentPointCriterion.findFirst({where:{id:b.id,schoolId:r.actor.schoolId}}):null;if(b.id&&!old)throw new NotFoundException();if(!old&&await tx.studentPointCriterion.count({where:{schoolId:r.actor.schoolId}})>=500)fail('500 tadan ortiq mezon yaratib bo‘lmaydi.',413);if((old?.version||0)!==b.version)fail('Mezon yangilangan.',409);if(old&&old.kind!==b.kind)fail('Mezon turini o‘zgartirib bo‘lmaydi. Yangi mezon yarating.');const data={kind:b.kind,name:b.name,points:b.points,active:b.active};const row=old?await tx.studentPointCriterion.update({where:{id:old.id,version:b.version},data:{...data,version:{increment:1}}}):await tx.studentPointCriterion.create({data:{...data,schoolId:r.actor.schoolId}});await this.core.record(tx,r,'POINT_CRITERION_SAVED',row.id,data,old?{name:old.name,points:old.points,active:old.active}:{},b.reason);return {id:row.id,...data,version:row.version}})}
 lessons(r:AuthRequest,q:D.CommunityQuery){return this.core.journal.read(r,async tx=>{const sid=r.actor.schoolId,teacher=r.actor.role==='TEACHER'?await this.teacher(tx,r):null;if(!teacher)this.core.admin(r);const date=dateOnly(schoolClock().date);const items=await tx.journalLesson.findMany({where:{schoolId:sid,cancelled:false,...(teacher?{teacherId:teacher.id,date}:{}),...(q.lessonId?{id:q.lessonId}:{})},select:{id:true,date:true,subjectName:true,scopeName:true,ordinal:true,teacherId:true},orderBy:[{date:'desc'},{ordinal:'asc'}],take:50,skip:(q.page-1)*50});
  const selected=q.lessonId?items.find(x=>x.id===q.lessonId):null;if(q.lessonId&&!selected)throw new NotFoundException();
  const roster=selected?await tx.journalParticipant.findMany({where:{schoolId:sid,lessonId:selected.id},select:{studentId:true},take:5001}):[];if(roster.length>5000)fail('Dars ro‘yxati chegaradan oshdi.',413);
  const students=roster.length?await tx.student.findMany({where:{schoolId:sid,id:{in:roster.map(x=>x.studentId)}},select:{...personSelect,studentNo:true},orderBy:[{lastName:'asc'},{firstName:'asc'}]}):[];
  return {items,students:students.map(p=>({id:p.id,name:nameOf(p),studentNo:p.studentNo})),serverDate:schoolClock().date,canGive:!!teacher};
 })}
 give(r:AuthRequest,b:D.GivePoint){return this.core.journal.transaction(r,async tx=>{const configured=await tx.studentPointCriterion.findFirst({where:{id:b.criterionId,schoolId:r.actor.schoolId}});if(configured&&Object.keys(configured.rules as object).length){const l=await tx.journalLesson.findFirst({where:{id:b.lessonId,schoolId:r.actor.schoolId}}),p=await tx.journalParticipant.findFirst({where:{lessonId:b.lessonId,studentId:b.studentId,schoolId:r.actor.schoolId}});if(!l||!p)throw new NotFoundException();return this.discipline.giveIn(tx,r,Object.assign(new DisciplineGive(),{requestKey:b.requestKey,criterionId:b.criterionId,studentIds:[b.studentId],classId:p.classId,lessonId:l.id,date:l.date.toISOString().slice(0,10),note:b.note}));}const teacher=await this.teacher(tx,r),sid=r.actor.schoolId;
  const existing=await tx.studentPoint.findUnique({where:{schoolId_requestKey:{schoolId:sid,requestKey:b.requestKey}},select:{...pointSelect,criterionId:true}});if(existing){if(existing.createdById!==r.actor.id||existing.lessonId!==b.lessonId||existing.studentId!==b.studentId||existing.criterionId!==b.criterionId||existing.note!==b.note)fail('Takroriy so‘rov mazmuni o‘zgargan.',409);return existing}
  const lesson=await tx.journalLesson.findFirst({where:{id:b.lessonId,schoolId:sid,teacherId:teacher.id,date:dateOnly(schoolClock().date),cancelled:false}});
  if(!lesson)throw new NotFoundException();const term=await tx.term.findFirst({where:{id:lesson.termId,schoolId:sid,OR:[{status:'OPEN'},{autoCalendar:true}],academicYear:{status:'ACTIVE'}}}),state=await tx.journalTermState.findUnique({where:{termId:lesson.termId}});if(!term||termLocked(term,state,schoolClock().date))fail('Chorak yopilgan.');
  const source=(await this.core.journal.sources(tx,r,lesson.scopeId,lesson.termId)).find(s=>s.id===lesson.sourceId);
  if(!source||!await this.core.journal.assignment(tx,r,source,lesson.date,teacher.id))throw new ForbiddenException();
  // The saved, school-scoped lesson roster is the authority. No caller-supplied teacher/class is accepted.
  if(!await tx.journalParticipant.count({where:{schoolId:sid,lessonId:lesson.id,studentId:b.studentId}}))throw new NotFoundException();
  const criterion=await tx.studentPointCriterion.findFirst({where:{id:b.criterionId,schoolId:sid,active:true}});if(!criterion)throw new NotFoundException();
  const row=await tx.studentPoint.create({data:{schoolId:sid,requestKey:b.requestKey,lessonId:lesson.id,studentId:b.studentId,criterionId:criterion.id,kind:criterion.kind,criterionName:criterion.name,points:criterion.points,note:b.note,createdById:r.actor.id},select:pointSelect});await this.core.record(tx,r,'STUDENT_POINT_GIVEN',row.id,{lessonId:lesson.id,studentId:b.studentId,criterionId:criterion.id,kind:row.kind,points:row.points,note:row.note});const enriched=await tx.studentPoint.findUnique({where:{id:row.id}});if(enriched?.termId&&enriched.classId){await this.discipline.notice(tx,r,enriched);await this.discipline.sync(tx,r,enriched.studentId,enriched.termId,enriched.classId);}if(schoolClock().date!==lesson.date.toISOString().slice(0,10))fail('Kun almashdi. Ro‘yxatni yangilang.',409);return row;
 })}
 async studentScope(tx:CommunityTx,r:AuthRequest){const sid=r.actor.schoolId;if(r.actor.role==='STUDENT')return (await tx.student.findMany({where:{schoolId:sid,userId:r.actor.id},select:{id:true}})).map(x=>x.id);if(r.actor.role==='PARENT')return (await tx.studentGuardian.findMany({where:{schoolId:sid,cabinetAccess:true,guardian:{userId:r.actor.id,active:true},validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}]},select:{studentId:true}})).map(x=>x.studentId);throw new ForbiddenException()}
 list(r:AuthRequest,q:D.CommunityQuery){return this.core.journal.read(r,async tx=>{
  const sid=r.actor.schoolId,teacher=r.actor.role==='TEACHER'?await this.teacher(tx,r):null;
  const ids=['PARENT','STUDENT'].includes(r.actor.role)?await this.studentScope(tx,r):null;if(!teacher&&!ids)this.core.admin(r);

  const where:Prisma.StudentPointWhereInput={schoolId:sid,...(q.pointKind?{kind:q.pointKind}:{}),...(q.lessonId?{lessonId:q.lessonId}:{}),...(q.studentId?{studentId:q.studentId}:{})};
  if(ids)where.studentId=q.studentId&&ids.includes(q.studentId)?q.studentId:{in:q.studentId?[]:ids};if(teacher)where.createdById=r.actor.id;
  const [total,rows,sums]=await Promise.all([tx.studentPoint.count({where}),tx.studentPoint.findMany({where,select:pointSelect,orderBy:[{createdAt:'desc'},{id:'desc'}],take:25,skip:(q.page-1)*25}),tx.studentPoint.groupBy({by:['kind'],where:{...where,kind:undefined,voidedAt:null,status:{in:['APPROVED','REVIEW']}},_sum:{points:true}})]);
  const students=await tx.student.findMany({where:{schoolId:sid,id:{in:rows.map(x=>x.studentId)}},select:personSelect}),lessons=await tx.journalLesson.findMany({where:{schoolId:sid,id:{in:rows.map(x=>x.lessonId).filter((x):x is string=>!!x)}},select:{id:true,date:true,subjectName:true,scopeName:true,teacherName:true}});
  const reward=sums.find(x=>x.kind==='REWARD')?._sum.points||0,penalty=sums.find(x=>x.kind==='PENALTY')?._sum.points||0;
  return {items:rows.map(x=>({...x,studentName:nameOf(students.find(s=>s.id===x.studentId)!),lesson:lessons.find(l=>l.id===x.lessonId)})),summary:{reward,penalty,net:reward-penalty},total,page:q.page,hasNext:q.page*25<total};
 })}
 void(r:AuthRequest,id:string,b:D.CommunityVersion){return this.core.journal.transaction(r,async tx=>{const row=await tx.studentPoint.findFirst({where:{id,schoolId:r.actor.schoolId},select:pointSelect});if(!row)throw new NotFoundException();const full=await tx.studentPoint.findUnique({where:{id}});if(full?.termId)await this.discipline.term(tx,r,full.termId,undefined,true);if(full&&Object.keys(full.snapshot as object).length&&r.actor.role!=='DIRECTOR'&&full.status!=='PENDING')throw new ForbiddenException();if(r.actor.role!=='DIRECTOR'){const t=await this.teacher(tx,r),l=await tx.journalLesson.findFirst({where:{id:row.lessonId||undefined,schoolId:r.actor.schoolId,teacherId:t.id,date:dateOnly(schoolClock().date),cancelled:false}});if(row.createdById!==r.actor.id||!l)throw new ForbiddenException()}
  if(row.version!==b.version||row.voidedAt)fail('Ball yozuvi yangilangan.',409);const next=await tx.studentPoint.update({where:{id,version:b.version},data:{voidedAt:new Date(),voidReason:b.reason,version:{increment:1}},select:pointSelect});await this.core.record(tx,r,'STUDENT_POINT_VOIDED',id,{voidedAt:next.voidedAt,reason:b.reason},{points:row.points,kind:row.kind},b.reason);if(full?.termId&&full.classId)await this.discipline.sync(tx,r,full.studentId,full.termId,full.classId);return next;
 })}
}
@Controller('student-points') @Authenticated()
export class StudentPointsController {
 constructor(private readonly service:StudentPointsService){}
 @Get('criteria') criteria(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.criteria(r,q)}
 @Post('criteria') @Director() criterion(@Req()r:AuthRequest,@Body()b:D.PointCriterionBody){return this.service.criterion(r,b)}
 @Get('lessons') lessons(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.lessons(r,q)}
 @Get() list(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.list(r,q)}
 @Post() give(@Req()r:AuthRequest,@Body()b:D.GivePoint){return this.service.give(r,b)}
 @Post(':id/void') void(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.CommunityVersion){return this.service.void(r,id,b)}
}
