import {bulletinAccess} from './bulletin-access';
import {legacyBulletinPolicy} from './bulletin-compat';
import {attendanceRecipient} from './attendance-worker';
import {noticeRecipient} from './substitution-worker';
import {Body,Controller,ForbiddenException,Get,Injectable,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req} from '@nestjs/common';
import {Prisma,CommunicationRecipient} from '@prisma/client';
import {Authenticated,AuthRequest,Director} from './security';
import {CommunityCore,CommunityTx,fail,json,nameOf,personSelect} from './community-core';
import * as D from './community-dto';
import {digest,encrypt,canonical,equal} from './crypto';
import {schoolClock} from './school-clock';
import {dateOnly} from './student-rules';
import {SmsProvider} from './sms-provider';
type Recipient={key:string;profileKind:string;profileId:string;userId:string|null;name:string;phone:string;studentIds:string[]};
const phoneOf=(s:string)=>{const n=s.replace(/[\s()+-]/g,'');return /^998\d{9}$/.test(n)?n:''};
const segments=(text:string)=>text.length<=70?1:Math.ceil(text.length/67);
const communicationSelect={id:true,kind:true,channel:true,title:true,body:true,audience:true,status:true,publishAt:true,expiresAt:true,pinned:true,createdAt:true,createdById:true,smsStartedAt:true,version:true} as const;
@Injectable()
export class CommunicationsService {
 constructor(private readonly core:CommunityCore,private readonly sms:SmsProvider){}
 async sender(tx:CommunityTx,r:AuthRequest){if(!(await this.core.access(tx,r)).canMessage)throw new ForbiddenException();await tx.$queryRaw`SELECT set_config('app.bulletin_actor',${r.actor.id},true),set_config('app.bulletin_school',${r.actor.schoolId},true),set_config('app.bulletin_session',${r.sessionId??''},true)`;if(!(await bulletinAccess(tx,r)).send)throw new ForbiddenException();}
 async recipients(tx:CommunityTx,r:AuthRequest,a:D.AudienceBody){
  const sid=r.actor.schoolId,now=new Date(),day=dateOnly(schoolClock().date),selected=a.type==='SELECTED';
  if(['CLASS','GROUP'].includes(a.type)&&a.ids.length!==1||selected&&(!a.profileKind||!a.ids.length)||!['CLASS','GROUP','SELECTED'].includes(a.type)&&a.ids.length)fail('Qabul qiluvchilar tanlovini tekshiring.');
  let studentIds:string[]|undefined;
  if(a.type==='CLASS'){
   if(!await tx.schoolClass.count({where:{id:a.ids[0],schoolId:sid,active:true}}))throw new NotFoundException();
   studentIds=(await tx.classEnrollment.findMany({where:{schoolId:sid,classId:a.ids[0],startDate:{lte:day},endDate:{gt:day}},select:{studentId:true},take:10001})).map(x=>x.studentId);
  }
  if(a.type==='GROUP'){
   if(!await tx.teachingGroup.count({where:{id:a.ids[0],schoolId:sid,active:true,deletedAt:null,startDate:{lte:day},endDate:{gt:day}}}))throw new NotFoundException();
   studentIds=(await tx.groupMember.findMany({where:{schoolId:sid,groupId:a.ids[0],startDate:{lte:day},endDate:{gt:day},enrollment:{startDate:{lte:day},endDate:{gt:day}}},select:{studentId:true},take:10001})).map(x=>x.studentId);
  }
  const out=new Map<string,Recipient>();
  const put=(p:Recipient)=>{const old=out.get(p.key);if(old)old.studentIds=[...new Set([...old.studentIds,...p.studentIds])];else out.set(p.key,p)};
  if(['SCHOOL','STAFF','TEACHERS'].includes(a.type)||selected&&a.profileKind==='STAFF'){
   const rows=await tx.staffProfile.findMany({where:{schoolId:sid,active:true,startDate:{lte:day},OR:[{endDate:null},{endDate:{gt:day}}],...(a.type==='TEACHERS'?{kind:'TEACHER'}:{}),...(selected?{id:{in:a.ids}}:{})},select:{...personSelect,userId:true,phone:true,user:{select:{active:true}}},take:10001});
   if(selected&&rows.length!==a.ids.length)throw new NotFoundException();
   for(const p of rows)put({key:'STAFF:'+p.id,profileKind:'STAFF',profileId:p.id,userId:p.user?.active?p.userId:null,name:nameOf(p),phone:phoneOf(p.phone),studentIds:[]});
  }
  if(['SCHOOL','PARENTS','STUDENTS','CLASS','GROUP'].includes(a.type)||selected&&['GUARDIAN','STUDENT'].includes(a.profileKind!)){
   const pupils=await tx.student.findMany({where:{schoolId:sid,status:'ACTIVE',...(studentIds?{id:{in:studentIds}}:{}),...(selected&&a.profileKind==='STUDENT'?{id:{in:a.ids}}:{})},select:{...personSelect,userId:true,user:{select:{active:true}}},take:10001});
   if(pupils.length>10000)fail('Bir yuborishda 10 000 o‘quvchidan oshmasin.',413);
   if(selected&&a.profileKind==='STUDENT'&&pupils.length!==a.ids.length)throw new NotFoundException();
   if(a.type!=='PARENTS'&&!(selected&&a.profileKind==='GUARDIAN'))for(const p of pupils)put({key:'STUDENT:'+p.id,profileKind:'STUDENT',profileId:p.id,userId:p.user?.active?p.userId:null,name:nameOf(p),phone:'',studentIds:[p.id]});
   const links=await tx.studentGuardian.findMany({where:{schoolId:sid,notifications:true,validFrom:{lte:now},OR:[{validTo:null},{validTo:{gt:now}}],student:{status:{in:['ACTIVE','PROBATION']}},...(studentIds||selected&&a.profileKind==='STUDENT'?{studentId:{in:studentIds||a.ids}}:{}),guardian:{active:true,deletedAt:null,mergedIntoId:null,notifyAnnouncements:true,...(selected&&a.profileKind==='GUARDIAN'?{id:{in:a.ids}}:{})}},select:{studentId:true,guardian:{select:{...personSelect,userId:true,phone:true,user:{select:{active:true}}}}},take:20001});
   if(links.length>20000)fail('Qabul qiluvchilar soni chegaradan oshdi.',413);
   if(selected&&a.profileKind==='GUARDIAN'&&new Set(links.map(l=>l.guardian.id)).size!==a.ids.length)throw new NotFoundException();
   for(const {guardian:p,studentId} of links)put({key:'GUARDIAN:'+p.id,profileKind:'GUARDIAN',profileId:p.id,userId:p.user?.active?p.userId:null,name:nameOf(p),phone:phoneOf(p.phone),studentIds:[studentId]});
  }
  if(a.type==='SCHOOL'){
   const users=await tx.user.findMany({where:{schoolId:sid,active:true,role:{in:['DIRECTOR','ASSISTANT','ACCOUNTANT']}},select:{id:true,name:true},take:1001});
   const existing=new Set([...out.values()].map(p=>p.userId));for(const u of users)if(!existing.has(u.id))put({key:'USER:'+u.id,profileKind:'USER',profileId:u.id,userId:u.id,name:u.name,phone:'',studentIds:[]});
  }
  if(out.size>10000)fail('Bir yuborishda 10 000 qabul qiluvchidan oshmasin.',413);
  return [...out.values()].sort((x,y)=>x.key.localeCompare(y.key));
 }
 catalog(r:AuthRequest,q:D.CommunityQuery){return this.core.journal.read(r,async tx=>{
  await this.sender(tx,r);const sid=r.actor.schoolId,where={schoolId:sid,...(q.q?{OR:[{firstName:{contains:q.q,mode:'insensitive' as const}},{lastName:{contains:q.q,mode:'insensitive' as const}}]}:{})};
  const [staff,guardians,students,classes,groups,budget]=await Promise.all([
   tx.staffProfile.findMany({where:{...where,active:true},select:personSelect,orderBy:{lastName:'asc'},take:50,skip:(q.page-1)*50}),
   tx.guardian.findMany({where:{...where,active:true,deletedAt:null,mergedIntoId:null},select:personSelect,orderBy:{lastName:'asc'},take:50,skip:(q.page-1)*50}),
   tx.student.findMany({where:{...where,status:'ACTIVE'},select:{...personSelect,studentNo:true},orderBy:{lastName:'asc'},take:50,skip:(q.page-1)*50}),
   tx.schoolClass.findMany({where:{schoolId:sid,active:true,academicYear:{status:'ACTIVE'}},select:{id:true,code:true},orderBy:{code:'asc'},take:1000}),
   tx.teachingGroup.findMany({where:{schoolId:sid,active:true,deletedAt:null},select:{id:true,name:true},orderBy:{name:'asc'},take:1000}),
   tx.smsBudget.findUnique({where:{schoolId_month:{schoolId:sid,month:q.month||schoolClock().date.slice(0,7)}}})]);
  return {staff:staff.map(x=>({id:x.id,name:nameOf(x)})),guardians:guardians.map(x=>({id:x.id,name:nameOf(x)})),students:students.map(x=>({id:x.id,name:nameOf(x),studentNo:x.studentNo})),classes,groups,page:q.page,smsReady:this.sms.ready(),budget:budget?{month:budget.month,limit:budget.limit,reserved:budget.reserved,version:budget.version}:null};
 })}
 validate(b:D.CommunicationBody){const p=new Date(b.publishAt),e=b.expiresAt?new Date(b.expiresAt):null;if(!Number.isFinite(p.getTime())||e&&e<=p)fail('E’lon sanalarini tekshiring.');if(b.channel!=='PLATFORM'&&(b.title+'\n'+b.body).length>320)fail('SMS uchun sarlavha va matn jami 320 belgidan oshmasin.');if(b.kind==='MESSAGE'&&b.pinned)fail('Faqat e’lonni tepaga biriktirish mumkin.');return {p,e}}
 async describe(tx:CommunityTx,r:AuthRequest,b:D.CommunicationBody){this.validate(b);const rows=await this.recipients(tx,r,b.audience),phones=new Set(rows.map(x=>x.phone).filter(Boolean)),platform=rows.filter(x=>x.userId).length;
  const fingerprint={actor:r.actor.id,school:r.actor.schoolId,requestKey:b.requestKey,kind:b.kind,channel:b.channel,title:b.title,body:b.body,audience:json(b.audience),publishAt:new Date(b.publishAt).toISOString(),expiresAt:b.expiresAt?new Date(b.expiresAt).toISOString():null,pinned:b.pinned,recipients:rows.map(x=>({...x,studentIds:[...x.studentIds].sort()}))};
  return {rows,preview:{previewToken:digest('communication-preview:'+canonical(fingerprint)),recipients:rows.length,platform,smsPhones:phones.size,estimatedSegments:phones.size*segments(b.title+'\n'+b.body),withoutAccount:rows.length-platform,withoutPhone:rows.filter(x=>!x.phone).length,names:rows.slice(0,30).map(x=>x.name)}}}
 preview(r:AuthRequest,b:D.CommunicationBody){return this.core.journal.read(r,async tx=>{await this.sender(tx,r);return (await this.describe(tx,r,b)).preview})}
 create(r:AuthRequest,b:D.CreateCommunicationBody){return this.core.journal.transaction(r,async tx=>{
  await this.sender(tx,r);const old=await tx.communication.findUnique({where:{schoolId_requestKey:{schoolId:r.actor.schoolId,requestKey:b.requestKey}},select:communicationSelect});
  if(old){if(old.createdById!==r.actor.id||canonical({kind:old.kind,channel:old.channel,title:old.title,body:old.body,audience:old.audience,publishAt:old.publishAt.toISOString(),expiresAt:old.expiresAt?.toISOString()||null,pinned:old.pinned})!==canonical({kind:b.kind,channel:b.channel,title:b.title,body:b.body,audience:json(b.audience),publishAt:new Date(b.publishAt).toISOString(),expiresAt:b.expiresAt?new Date(b.expiresAt).toISOString():null,pinned:b.pinned}))fail('Takroriy so‘rov mazmuni o‘zgargan.',409);return old}
  const {rows,preview}=await this.describe(tx,r,b),{p,e}=this.validate(b);if(!rows.length)fail('Qabul qiluvchi topilmadi.');if(!equal(b.previewToken,preview.previewToken))fail('Matn yoki qabul qiluvchilar o‘zgargan. Oldindan ko‘rishni qayta bajaring.',409);
  const saved=await tx.communication.create({data:{schoolId:r.actor.schoolId,requestKey:b.requestKey,kind:b.kind,channel:b.channel,title:b.title,body:b.body,audience:json(b.audience),publishAt:p,expiresAt:e,pinned:b.pinned,createdById:r.actor.id},select:communicationSelect});
  await tx.communicationRecipient.createMany({data:rows.map(x=>({schoolId:r.actor.schoolId,communicationId:saved.id,recipientKey:x.key,profileKind:x.profileKind,profileId:x.profileId,userId:x.userId,studentIds:x.studentIds,phoneEncrypted:x.phone?encrypt(x.phone):null,phoneHash:x.phone?digest('sms-phone:'+x.phone):null}))});
  await this.core.record(tx,r,'COMMUNICATION_CREATED',saved.id,{kind:b.kind,channel:b.channel,recipients:preview.recipients});return {...saved,preview};
 })}
 async managedTarget(tx:CommunityTx,r:AuthRequest,id:string){await this.sender(tx,r);if(await tx.communicationRecipient.count({where:{communicationId:id,schoolId:r.actor.schoolId,renderedBody:{not:null}}}))throw new NotFoundException();const row=await tx.communication.findFirst({where:{id,schoolId:r.actor.schoolId,...(r.actor.role==='DIRECTOR'?{}:{createdById:r.actor.id})},select:communicationSelect});if(!row)throw new NotFoundException();return row}
 async target(tx:CommunityTx,r:AuthRequest,id:string){const row=await tx.communication.findFirst({where:{id,schoolId:r.actor.schoolId},select:communicationSelect});if(!row)throw new NotFoundException();return row}
 publish(r:AuthRequest,id:string,b:D.CommunityVersion){return this.core.journal.transaction(r,async tx=>{
  await this.sender(tx,r);const row=await this.managedTarget(tx,r,id);if(row.status==='PUBLISHED'&&row.version===b.version+1)return row;if(row.version!==b.version||row.status!=='DRAFT')fail('Qoralama yangilangan.',409);if(row.expiresAt&&row.expiresAt<=new Date())fail('E’lon muddati tugagan.');
  const live=await this.recipients(tx,r,row.audience as unknown as D.AudienceBody),saved=await tx.communicationRecipient.findMany({where:{schoolId:r.actor.schoolId,communicationId:id},orderBy:{recipientKey:'asc'}});
  const projection=(x:Recipient)=>({key:x.key,userId:x.userId,studentIds:[...x.studentIds].sort(),phoneHash:x.phone?digest('sms-phone:'+x.phone):null});
  if(canonical(live.map(projection))!==canonical(saved.map(x=>({key:x.recipientKey,userId:x.userId,studentIds:[...x.studentIds].sort(),phoneHash:x.phoneHash}))))fail('Qabul qiluvchilar o‘zgargan. Yangi qoralama yarating.',409);
  const full=await tx.communication.findUniqueOrThrow({where:{id:row.id}});await legacyBulletinPolicy(tx,r,full,saved);
  const units=segments(row.title+'\n'+row.body),seen=new Set<string>(),queued:string[]=[],skipped:string[]=[];let reserved=0;
  if(row.channel!=='PLATFORM')for(const x of saved){const ready=!!x.phoneHash&&!seen.has(x.phoneHash);if(x.phoneHash)seen.add(x.phoneHash);if(ready){queued.push(x.id);reserved+=units}else skipped.push(x.id)}
  if(queued.length)await tx.communicationRecipient.updateMany({where:{schoolId:r.actor.schoolId,id:{in:queued}},data:{smsState:'QUEUED'}});
  if(skipped.length)await tx.communicationRecipient.updateMany({where:{schoolId:r.actor.schoolId,id:{in:skipped}},data:{smsState:'SKIPPED'}});
  if(reserved){if(!this.sms.ready())fail('SMS provayderi hali sozlanmagan. Platforma kanalini tanlang.',503);
   const month=schoolClock(row.publishAt).date.slice(0,7),budget=await tx.smsBudget.findUnique({where:{schoolId_month:{schoolId:r.actor.schoolId,month}}});if(!budget||budget.reserved+reserved>budget.limit)fail('Shu oy uchun SMS segmentlari limiti yetarli emas.');
   await tx.smsBudget.update({where:{schoolId_month:{schoolId:r.actor.schoolId,month}},data:{reserved:{increment:reserved},version:{increment:1}}});
   await this.core.record(tx,r,'SMS_BUDGET_CHANGED',r.actor.schoolId+':'+month,{reserved:budget.reserved+reserved,limit:budget.limit});
  }
  const next=await tx.communication.update({where:{id,version:b.version},data:{status:'PUBLISHED',version:{increment:1}},select:communicationSelect});await this.core.record(tx,r,'COMMUNICATION_PUBLISHED',id,{recipients:saved.length,reservedSegments:reserved},undefined,b.reason);return next;
 })}
 withdraw(r:AuthRequest,id:string,b:D.CommunityVersion){return this.core.journal.transaction(r,async tx=>{await this.sender(tx,r);const old=await this.managedTarget(tx,r,id);if(old.version!==b.version||old.status==='WITHDRAWN')fail('Yozuv yangilangan.',409);const row=await tx.communication.update({where:{id,version:b.version},data:{status:'WITHDRAWN',version:{increment:1}},select:communicationSelect});await tx.communicationRecipient.updateMany({where:{schoolId:r.actor.schoolId,communicationId:id,smsState:'QUEUED'},data:{smsState:'SKIPPED'}});await this.core.record(tx,r,'COMMUNICATION_WITHDRAWN',id,{status:row.status},{status:old.status},b.reason);return row})}
 list(r:AuthRequest,q:D.CommunityQuery){return this.core.journal.read(r,async tx=>{await this.sender(tx,r);const where={schoolId:r.actor.schoolId,...(r.actor.role==='DIRECTOR'?{}:{createdById:r.actor.id}),...(q.kind?{kind:q.kind}:{})};const [total,items]=await Promise.all([tx.communication.count({where}),tx.communication.findMany({where,select:communicationSelect,orderBy:{createdAt:'desc'},skip:(q.page-1)*25,take:25})]);const counts=items.length?await tx.communicationRecipient.groupBy({by:['communicationId','smsState'],where:{schoolId:r.actor.schoolId,communicationId:{in:items.map(x=>x.id)}},_count:true}):[];const reads=items.length?await tx.communicationRecipient.groupBy({by:['communicationId'],where:{schoolId:r.actor.schoolId,communicationId:{in:items.map(x=>x.id)},readAt:{not:null}},_count:true}):[];return {items:items.map(x=>({...x,delivery:counts.filter(c=>c.communicationId===x.id).map(c=>({state:c.smsState,count:c._count})),read:reads.find(c=>c.communicationId===x.id)?._count||0})),total,page:q.page,hasNext:q.page*25<total}})}
 async eligible(tx:CommunityTx,r:AuthRequest,x:{profileKind:string;profileId:string;studentIds:string[];userId:string|null;communicationId?:string;renderedBody?:string|null}){
  const sid=r.actor.schoolId;if(x.profileKind==='USER')return x.profileId===r.actor.id;
  if(x.profileKind==='STAFF')return !!await tx.staffProfile.count({where:{id:x.profileId,schoolId:sid,userId:r.actor.id,active:true}});
  if(x.profileKind==='STUDENT')return !!await tx.student.count({where:{id:x.profileId,schoolId:sid,userId:r.actor.id,status:'ACTIVE'}});
  const finance=x.communicationId ? !!await tx.communication.count({where:{id:x.communicationId,schoolId:sid,audience:{path:['purpose'],equals:'FINANCE'}}}) : false;
  if(x.renderedBody){const links=await tx.studentGuardian.findMany({where:{schoolId:sid,...(finance?{financialAccess:true}:{}),guardianId:x.profileId,cabinetAccess:true,guardian:{active:true,userId:r.actor.id,cabinetBlocked:false,deletedAt:null,mergedIntoId:null},studentId:{in:x.studentIds},student:{status:{in:['ACTIVE','PROBATION','PAUSED']}},notifications:true,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}]},select:{studentId:true}});return x.studentIds.length>0&&x.studentIds.every(id=>links.some(l=>l.studentId===id));}
  return !!await tx.studentGuardian.count({where:{schoolId:sid,...(finance?{financialAccess:true}:{}),guardianId:x.profileId,cabinetAccess:true,guardian:{active:true,userId:r.actor.id,cabinetBlocked:false,deletedAt:null,mergedIntoId:null},studentId:{in:x.studentIds},notifications:true,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}]}});
 }
 inbox(r:AuthRequest,q:D.CommunityQuery,unreadOnly=false){return this.core.journal.read(r,tx=>this.inboxWithin(tx,r,q,unreadOnly))}
 async inboxWithin(tx:CommunityTx,r:AuthRequest,q:D.CommunityQuery,unreadOnly=false,childId?:string){
  const sid=r.actor.schoolId,now=new Date();const [result]=await tx.$queryRaw<{total:number;unread:number;items:Record<string,unknown>[]}[]>`WITH eligible AS(
   SELECT p.id AS "receiptId",p."readAt",c.id,c.kind,c.title,COALESCE(p."renderedBody",c.body) AS body,c."publishAt",c."expiresAt",c.pinned FROM "CommunicationRecipient" p JOIN "Communication" c ON c.id=p."communicationId" AND c."schoolId"=p."schoolId"
   WHERE p."schoolId"=${sid} AND p."userId"=${r.actor.id}::uuid
   AND (${r.actor.role}<>'STUDENT' OR (c.audience->>'purpose') IS DISTINCT FROM 'FINANCE'
     AND (c.audience->>'bulletinCategory') IS DISTINCT FROM 'FINANCE')
   AND (p."renderedBody" IS NOT NULL OR bulletin_legacy_notice_allowed(p."schoolId",CASE WHEN EXISTS(SELECT 1 FROM "StudentPoint" pt WHERE pt.id=c."requestKey" AND pt."schoolId"=c."schoolId") THEN 'POINT' WHEN c.title LIKE 'Intizom chorasi · %' THEN 'THRESHOLD' ELSE '__MANUAL__' END,c."createdAt")) AND bulletin_preference_allowed(p."schoolId",p."userId",COALESCE(c.audience->>'bulletinCategory',CASE WHEN EXISTS(SELECT 1 FROM "StudentPoint" pt WHERE pt.id=c."requestKey" AND pt."schoolId"=c."schoolId") THEN 'DISCIPLINE' ELSE 'GENERAL' END),'CABINET',COALESCE((c.audience->>'bulletinMandatory')::boolean,false) OR COALESCE(c.audience->>'purpose'='FINANCE',false) OR EXISTS(SELECT 1 FROM "DisciplineTask" dt WHERE dt.id=c."requestKey" AND dt."schoolId"=c."schoolId")) AND c.status='PUBLISHED' AND c.channel IN('PLATFORM','BOTH') AND c."publishAt"<=${now} AND (c."expiresAt" IS NULL OR c."expiresAt">${now})
   AND (p."renderedBody" IS NULL OR (NOT p."platformHidden" AND p."suppressedReason" IS NULL AND COALESCE(p."availableAt",c."publishAt")<=${now} AND (p."profileKind"<>'GUARDIAN' OR NOT EXISTS(SELECT 1 FROM unnest(p."studentIds") AS child(id) WHERE NOT EXISTS(SELECT 1 FROM "StudentGuardian" sg JOIN "Guardian" g ON g.id=sg."guardianId" AND g."schoolId"=sg."schoolId" JOIN "Student" st ON st.id=sg."studentId" AND st."schoolId"=sg."schoolId" WHERE sg."schoolId"=p."schoolId" AND sg."guardianId"=p."profileId" AND sg."studentId"=child.id AND sg."cabinetAccess" AND sg.notifications AND sg."validFrom"<=${now} AND (sg."validTo" IS NULL OR sg."validTo">${now}) AND st.status IN('ACTIVE','PROBATION','PAUSED') AND g."userId"=${r.actor.id}::uuid AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND ((c.audience->>'purpose') IS DISTINCT FROM 'FINANCE' OR sg."financialAccess"))))))
   AND (${childId??null}::uuid IS NULL OR ${childId??null}::uuid=ANY(p."studentIds") OR (p."profileKind"='USER' AND cardinality(p."studentIds")=0))
   AND (p."profileKind"='USER'  AND p."profileId"=${r.actor.id}::uuid
    OR p."profileKind"='STAFF' AND EXISTS(SELECT 1 FROM "StaffProfile" s WHERE s.id=p."profileId" AND s."schoolId"=p."schoolId" AND s."userId"=p."userId" AND s.active)
    OR p."profileKind"='STUDENT' AND EXISTS(SELECT 1 FROM "Student" s WHERE s.id=p."profileId" AND s."schoolId"=p."schoolId" AND s."userId"=p."userId" AND s.status='ACTIVE')
    OR p."profileKind"='GUARDIAN' AND EXISTS(SELECT 1 FROM "Guardian" g JOIN "StudentGuardian" l ON l."guardianId"=g.id AND l."schoolId"=g."schoolId" WHERE ((c.audience->>'purpose') IS DISTINCT FROM 'FINANCE' OR l."financialAccess") AND g.id=p."profileId" AND g."schoolId"=p."schoolId" AND g."userId"=p."userId" AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND l."studentId"=ANY(p."studentIds") AND l."cabinetAccess" AND l.notifications AND l."validFrom"<=${now} AND (l."validTo" IS NULL OR l."validTo">${now})))
   UNION ALL
   SELECT n.id,n."readAt",z.id,'MESSAGE'::text,n.title,n.body,n."createdAt",NULL::timestamptz,false FROM "SubstitutionNotice" n JOIN "LessonSubstitution" z ON z.id=n."substitutionId" AND z."schoolId"=n."schoolId"
   WHERE n."schoolId"=${sid} AND n."userId"=${r.actor.id}::uuid AND (${childId??null}::uuid IS NULL OR EXISTS(SELECT 1 FROM "ClassEnrollment" ce WHERE ce."schoolId"=n."schoolId" AND ce."studentId"=${childId??null}::uuid AND ce."classId"=ANY(z."classIds") AND ce."startDate"<=z.date AND ce."endDate">z.date AND (z."groupId" IS NULL OR EXISTS(SELECT 1 FROM "GroupMember" gm WHERE gm."schoolId"=ce."schoolId" AND gm."studentId"=ce."studentId" AND gm."groupId"=z."groupId" AND gm."startDate"<=z.date AND gm."endDate">z.date)))) AND bulletin_legacy_notice_allowed(n."schoolId",'SCHEDULE' ,n."createdAt") AND bulletin_preference_allowed(n."schoolId",n."userId",'GENERAL','CABINET',false) AND (
    n."profileKind"='STAFF' AND EXISTS(SELECT 1 FROM "StaffProfile" sp WHERE sp.id=n."profileId" AND sp."schoolId"=n."schoolId" AND sp."userId"=n."userId" AND sp.active)
    OR n."profileKind"='GUARDIAN' AND EXISTS(SELECT 1 FROM "Guardian" g JOIN "StudentGuardian" sg ON sg."guardianId"=g.id AND sg."schoolId"=g."schoolId" JOIN "ClassEnrollment" e ON e."studentId"=sg."studentId" AND e."schoolId"=sg."schoolId" WHERE g.id=n."profileId" AND g."schoolId"=n."schoolId" AND g."userId"=n."userId" AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND g."notifyAnnouncements" AND sg."cabinetAccess" AND sg.notifications AND sg."validFrom"<=${now} AND (sg."validTo" IS NULL OR sg."validTo">${now}) AND e."classId"=ANY(z."classIds") AND e."startDate"<=z.date AND e."endDate">z.date AND (z."groupId" IS NULL OR EXISTS(SELECT 1 FROM "GroupMember" gm WHERE gm."schoolId"=g."schoolId" AND gm."studentId"=sg."studentId" AND gm."groupId"=z."groupId" AND gm."startDate"<=z.date AND gm."endDate">z.date)))
   )
   UNION ALL
   SELECT n.id,n."readAt",n."sourceId",'MESSAGE'::text,n.title,n.body,n."createdAt",NULL::timestamptz,false FROM "AttendanceNotice" n
   WHERE n."schoolId"=${sid} AND n."userId"=${r.actor.id}::uuid AND (${childId??null}::uuid IS NULL OR n."studentId"=${childId??null}::uuid) AND bulletin_legacy_notice_allowed(n."schoolId",CASE WHEN n.event='GRADE' THEN 'LOW_GRADE' ELSE 'ATTENDANCE' END,n."createdAt") AND bulletin_preference_allowed(n."schoolId",n."userId",CASE WHEN n.event='GRADE' THEN 'GRADES' ELSE 'ATTENDANCE' END,'CABINET',false) AND (
    n."profileKind"='USER' AND n."profileId"=${r.actor.id}::uuid AND (EXISTS(SELECT 1 FROM "User" u WHERE u.id=n."userId" AND u.active AND u.role='DIRECTOR') OR EXISTS(SELECT 1 FROM "StaffProfile" sp WHERE sp."userId"=n."userId" AND sp."schoolId"=n."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('OIBDO','MMIBDO')))
    OR n."profileKind"='STAFF' AND EXISTS(SELECT 1 FROM "StaffProfile" sp WHERE sp.id=n."profileId" AND sp."schoolId"=n."schoolId" AND sp."userId"=n."userId" AND sp.active AND sp."employmentStatus" IN('ACTIVE','PROBATION') AND (n."studentId" IS NULL OR (sp."staffType"='OIBDO' AND n.event LIKE 'EXCUSE_%') OR EXISTS(SELECT 1 FROM "SchoolClass" c JOIN "ClassEnrollment" e ON e."classId"=c.id AND e."schoolId"=c."schoolId" WHERE c."homeroomTeacherId"=sp.id AND e."studentId"=n."studentId" AND e."startDate"<=(${now} AT TIME ZONE 'Asia/Tashkent')::date AND e."endDate">(${now} AT TIME ZONE 'Asia/Tashkent')::date)))
    OR n."profileKind"='GUARDIAN' AND EXISTS(SELECT 1 FROM "Guardian" g JOIN "StudentGuardian" sg ON sg."guardianId"=g.id AND sg."schoolId"=g."schoolId" JOIN "Student" p ON p.id=sg."studentId" AND p."schoolId"=sg."schoolId" WHERE g.id=n."profileId" AND g."schoolId"=n."schoolId" AND g."userId"=n."userId" AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND ((n.event='GRADE' AND g."notifyGrades") OR (n.event<>'GRADE' AND g."notifyAttendance")) AND sg."studentId"=n."studentId" AND sg."cabinetAccess" AND sg.notifications AND sg."validFrom"<=${now} AND (sg."validTo" IS NULL OR sg."validTo">${now}) AND p.status IN('ACTIVE','PROBATION'))
   )
  ), visible AS(SELECT * FROM eligible WHERE (${q.kind??null}::text IS NULL OR kind=${q.kind??null}) AND (NOT ${unreadOnly} OR "readAt" IS NULL)) SELECT (SELECT count(*)::int FROM visible) AS total,(SELECT count(*)::int FROM visible WHERE "readAt" IS NULL) AS unread,
   COALESCE((SELECT jsonb_agg(t ORDER BY pinned DESC,"publishAt" DESC,"receiptId") FROM(SELECT * FROM visible ORDER BY pinned DESC,"publishAt" DESC,"receiptId" LIMIT 25 OFFSET ${(q.page-1)*25})t),'[]'::jsonb) AS items`;
  return {...result,page:q.page,hasNext:q.page*25<result.total};
 }
 async readIn(tx:CommunityTx,r:AuthRequest,id:string,bulletin=false){const attendance=await tx.attendanceNotice.findFirst({where:{id,schoolId:r.actor.schoolId,userId:r.actor.id}});if(attendance){if(!await attendanceRecipient(tx,attendance))throw new NotFoundException();await tx.attendanceNotice.update({where:{id},data:{readAt:attendance.readAt||new Date()}});return {ok:true}}const notice=await tx.substitutionNotice.findFirst({where:{id,schoolId:r.actor.schoolId,userId:r.actor.id}});if(notice){if(!await noticeRecipient(tx,notice))throw new NotFoundException();await tx.substitutionNotice.update({where:{id},data:{readAt:notice.readAt||new Date()}});return {ok:true}}const x=await tx.communicationRecipient.findFirst({where:{id,schoolId:r.actor.schoolId,userId:r.actor.id}});if(x?.renderedBody&&!bulletin)throw new NotFoundException();if(!x||!await this.eligible(tx,r,x))throw new NotFoundException();const c=await this.target(tx,r,x.communicationId);if(c.status!=='PUBLISHED'||c.channel==='SMS'||c.publishAt>new Date()||c.expiresAt&&c.expiresAt<=new Date())throw new NotFoundException();await tx.communicationRecipient.update({where:{id},data:{readAt:x.readAt||new Date()}});return {ok:true}}
 read(r:AuthRequest,id:string){return this.core.journal.transaction(r,tx=>this.readIn(tx,r,id));}
 budget(r:AuthRequest,b:D.SmsBudgetBody){this.core.admin(r);return this.core.journal.transaction(r,async tx=>{const key={schoolId:r.actor.schoolId,month:b.month},old=await tx.smsBudget.findUnique({where:{schoolId_month:key}});if((old?.version||0)!==b.version)fail('Limit yangilangan.',409);if(b.limit<(old?.reserved||0))fail('Limit band qilingan segmentlardan kam bo‘lmasin.');const row=await tx.smsBudget.upsert({where:{schoolId_month:key},create:{...key,limit:b.limit,version:1},update:{limit:b.limit,version:{increment:1}}});await this.core.record(tx,r,'SMS_BUDGET_CHANGED',key.schoolId+':'+key.month,{limit:row.limit,reserved:row.reserved},old?{limit:old.limit}:{},b.reason);return row})}
 async currentPhone(tx:CommunityTx,r:AuthRequest,p:CommunicationRecipient,a:D.AudienceBody){
  const sid=r.actor.schoolId,now=new Date(),day=dateOnly(schoolClock().date);
  if(p.profileKind==='STAFF'){const x=await tx.staffProfile.findFirst({where:{id:p.profileId,schoolId:sid,active:true,startDate:{lte:day}},select:{phone:true}});return x?phoneOf(x.phone):''}
  if(p.profileKind!=='GUARDIAN')return '';
  const scope:Prisma.StudentWhereInput=a.type==='CLASS'?{enrollments:{some:{schoolId:sid,classId:a.ids[0],startDate:{lte:day},endDate:{gt:day}}}}:a.type==='GROUP'?{groupMemberships:{some:{schoolId:sid,groupId:a.ids[0],startDate:{lte:day},endDate:{gt:day},enrollment:{startDate:{lte:day},endDate:{gt:day}}}}}:{};
  const x=await tx.guardian.findFirst({where:{id:p.profileId,schoolId:sid,active:true,deletedAt:null,mergedIntoId:null,notifyAnnouncements:true,students:{some:{schoolId:sid,studentId:{in:p.studentIds},notifications:true,validFrom:{lte:now},OR:[{validTo:null},{validTo:{gt:now}}],student:{status:{in:['ACTIVE','PROBATION']},...scope}}}},select:{phone:true}});return x?phoneOf(x.phone):'';
 }
 dispatch(r:AuthRequest,id:string){return this.core.journal.transaction(r,async tx=>{
  if(!this.sms.ready())fail('SMS provayderi hali sozlanmagan.',503);
  const c=await this.managedTarget(tx,r,id);if(c.status!=='PUBLISHED'||c.channel==='PLATFORM')fail('Xabar SMS yuboriladigan holatda emas.');
  if(c.smsStartedAt)return {state:'STARTED'};
  if(c.expiresAt&&c.expiresAt<=new Date()||schoolClock(c.publishAt).date.slice(0,7)<schoolClock().date.slice(0,7))fail('SMS yuborish muddati tugagan.');
  await tx.communication.update({where:{id:c.id,version:c.version},data:{smsStartedAt:new Date(),smsStartedById:r.actor.id,smsSecurityVersion:r.actor.securityVersion,version:{increment:1}}});
  await this.core.record(tx,r,'COMMUNICATION_SMS_STARTED',id,{scheduledAt:c.publishAt});return {state:'STARTED'};
 })}
 async refreshSms(r:AuthRequest,id:string,b:D.SmsStatusBody){const date=await this.core.journal.read(r,async tx=>{await this.sender(tx,r);await this.managedTarget(tx,r,id);const first=await tx.communicationRecipient.findFirst({where:{schoolId:r.actor.schoolId,communicationId:id,smsState:'ACCEPTED',providerId:{not:null}},select:{attemptedAt:true},orderBy:{attemptedAt:'asc'}});return b.date||schoolClock(first?.attemptedAt||new Date()).date});
  if(!this.sms.ready())fail('SMS provayderi sozlanmagan.',503);
  let statuses:{id:string;state:string;phone:string}[]=[];try{statuses=await this.sms.statuses(date,b.page)}catch{fail('Provayderdan holat olinmadi. Keyin qayta tekshiring.',503)}
  let updated=0;await this.core.journal.transaction(r,async tx=>{await this.sender(tx,r);const rows=await tx.communicationRecipient.findMany({where:{schoolId:r.actor.schoolId,communicationId:id,smsState:'ACCEPTED',providerId:{in:statuses.map(s=>s.id)}},take:101});for(const x of rows){const found=statuses.find(s=>s.id===x.providerId&&digest('sms-phone:'+s.phone)===x.phoneHash);if(found&&found.state!=='ACCEPTED'){await tx.communicationRecipient.updateMany({where:{id:x.id,schoolId:r.actor.schoolId,smsState:'ACCEPTED'},data:{smsState:found.state}});updated++}}await this.core.record(tx,r,'COMMUNICATION_SMS_RESULT',id,{updated,date,page:b.page})});
  return {updated,date,page:b.page,hasNext:statuses.length===100};
 }
}
@Controller('community') @Authenticated()
export class CommunicationsController {
 constructor(private readonly service:CommunicationsService,private readonly core:CommunityCore){}
 @Get('access') access(@Req()r:AuthRequest,@Query()_q:D.EmptyQuery){return this.core.info(r)}
 @Get('branding') branding(@Req()r:AuthRequest,@Query()_q:D.EmptyQuery){return this.core.journal.read(r,tx=>tx.school.findUniqueOrThrow({where:{id:r.actor.schoolId},select:{name:true,color:true}}))}
 @Get('permissions/:id') @Director() permission(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string){return this.core.permission(r,id)}
 @Post('permissions/:id') @Director() savePermission(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.CommunityPermissionBody){return this.core.permission(r,id,b)}
 @Get('catalog') catalog(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.catalog(r,q)}
 @Get('communications') list(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.list(r,q)}
 @Post('communications/preview') preview(@Req()r:AuthRequest,@Body()b:D.CommunicationBody){return this.service.preview(r,b)}
 @Post('communications') create(@Req()r:AuthRequest,@Body()b:D.CreateCommunicationBody){return this.service.create(r,b)}
 @Post('communications/:id/publish') publish(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.CommunityVersion){return this.service.publish(r,id,b)}
 @Post('communications/:id/withdraw') withdraw(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.CommunityVersion){return this.service.withdraw(r,id,b)}
 @Post('communications/:id/send-sms') dispatch(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()_b:D.EmptyQuery){return this.service.dispatch(r,id)}
 @Post('communications/:id/sms-status') smsStatus(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.SmsStatusBody){return this.service.refreshSms(r,id,b)}
 @Post('sms-budget') @Director() budget(@Req()r:AuthRequest,@Body()b:D.SmsBudgetBody){return this.service.budget(r,b)}
 @Get('inbox') inbox(@Req()r:AuthRequest,@Query()q:D.CommunityQuery){return this.service.inbox(r,q)}
 @Post('inbox/:id/read') read(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()_b:D.EmptyQuery){return this.service.read(r,id)}
}
