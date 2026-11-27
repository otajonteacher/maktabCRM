import {employeeExportTable} from "./delegated-export";
import {employeeGrant} from "./delegated-access";
import {SmsProvider} from './sms-provider';
import {restoreMaskedPhone} from './masked-input';
import {Body,Controller,Get,Post,Patch,Param,ParseUUIDPipe,Req,Res,Injectable,ForbiddenException,NotFoundException} from '@nestjs/common';
import {Response} from 'express';
import {Prisma} from '@prisma/client';
import * as argon2 from 'argon2';
import {randomUUID,randomBytes} from 'node:crypto';
import {Database} from './database';
import {AuthRequest,Authenticated,Director} from './security';
import {JournalService} from './journal';
import {ParentAuthService} from './parent-auth';
import {SettingsError} from './settings-rules';
import {currentParentLink,guardianByPhone} from './guardian-identity';
import {dateOnly,schoolToday} from './student-rules';
import {FinanceService} from './finance';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
import {zipParts} from './teacher-xlsx';
import {audit} from './audit';
import * as D from './parent-dto';
import {IsString,MaxLength} from 'class-validator';
class ParentPupilQuery {@IsString() @MaxLength(100) q='';}
type Tx=Prisma.TransactionClient;
const fullName=(p:{lastName:string;firstName:string;middleName?:string})=>[p.lastName,p.firstName,p.middleName].filter(Boolean).join(' ');
const activeStudent=(status:string)=>['ACTIVE','PROBATION'].includes(status);
const contactSelect={id:true,guardianNo:true,firstName:true,lastName:true,middleName:true,phone:true,secondaryPhone:true,email:true,telegram:true,language:true,version:true,cabinetBlocked:true,lastLoginAt:true,active:true,userId:true,notifyAttendance:true,notifyGrades:true,notifyPayments:true,notifyAnnouncements:true,notifyMarketing:true,user:{select:{active:true,login:true}}} as const;
const studentSelect={id:true,studentNo:true,firstName:true,lastName:true,middleName:true,status:true,enrollments:{orderBy:{startDate:'desc' as const},take:1,select:{classId:true,schoolClass:{select:{id:true,code:true,grade:true,academicYearId:true}}}}} as const;
type Access={reveal?:boolean;manage:boolean;finance:boolean;contactOnly:boolean;classIds:string[]|null};
@Injectable()
export class ParentDirectoryService {
 constructor(private db:Database,private journal:JournalService,private parentAuth:ParentAuthService,private finance:FinanceService,private sms:SmsProvider){}
 async access(tx:Tx,r:AuthRequest):Promise<Access>{
  const g=await employeeGrant(tx,r,'parents',r.technicalAdmin && ['/parents/lookup-phone','/parents/pupils'].includes(r.path.replace(/^\/api/, '')) ? 'read' : undefined);if(g?.scope==='ALL')return {manage:true,finance:!!await employeeGrant(tx,r,'finance'),contactOnly:false,classIds:null};
  if(r.actor.role==='DIRECTOR')return {manage:true,finance:true,contactOnly:false,classIds:null};
  if(r.actor.role==='ASSISTANT'&&await tx.staffProfile.count({where:{schoolId:r.actor.schoolId,userId:r.actor.id,active:true,employmentStatus:{in:['ACTIVE','PROBATION']},staffType:{in:['OIBDO','MMIBDO']},startDate:{lte:dateOnly(schoolToday())},OR:[{endDate:null},{endDate:{gte:dateOnly(schoolToday())}}]}}))return {manage:false,finance:false,contactOnly:true,classIds:null,reveal:true};
  if(r.actor.role==='ACCOUNTANT'){await this.finance.access(tx,r);return {manage:false,finance:true,contactOnly:false,classIds:null};}
  if(r.actor.role==='TEACHER'){
   const today=dateOnly(schoolToday()),teacher=await tx.staffProfile.findFirst({where:{schoolId:r.actor.schoolId,userId:r.actor.id,active:true,kind:'TEACHER',employmentStatus:'ACTIVE',startDate:{lte:today},OR:[{endDate:null},{endDate:{gte:today}}]},select:{id:true}});
   if(teacher){const classes=await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,homeroomTeacherId:teacher.id,active:true,academicYear:{status:'ACTIVE'}},select:{id:true},take:501});if(classes.length&&classes.length<=500)return {manage:false,finance:false,contactOnly:true,classIds:classes.map(c=>c.id)};}
  }throw new ForbiddenException();
 }
 async run<T>(r:AuthRequest,f:(tx:Tx,a:Access)=>Promise<T>,write=false){return this.journal.transaction(r,async tx=>{await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;const a=await this.access(tx,r);if(write&&!a.manage)throw new ForbiddenException();return f(tx,a);},!write);}
 async record(tx:Tx,r:AuthRequest,id:string,action:string,after:unknown={},reason?:string){await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,entityId:id,action:'PARENT_'+action,after:JSON.parse(JSON.stringify(after)),...(reason?{reason}:{})});await tx.parentActivity.create({data:{schoolId:r.actor.schoolId,guardianId:id,action:({CREATED:'Ota-ona yaratildi',UPDATED:'Aloqa ma’lumotlari tahrirlandi',PREFERENCES:'Xabarnoma sozlamalari o‘zgardi',BLOCKED:'Kabinet bloklandi',UNBLOCKED:'Kabinet blokdan chiqarildi',MERGED:'Takroriy yozuvlar birlashtirildi',DELETED:'Foydalanilmagan yozuv o‘chirildi',CABINET:'Kabinet ochildi',PASSWORD_RESET:'Parol tiklandi',CHILD_UPDATED:'Farzand bog‘lanishi tahrirlandi',DETACHED:'Farzand bog‘lanishi uzildi',ATTACHED:'Farzand biriktirildi'} as Record<string,string>)[action]??action,actorName:r.actor.name}});}
 async snapshot(tx:Tx,r:AuthRequest,a:Access){
  const now=new Date(),day=dateOnly(schoolToday());
  const own=a.classIds?{enrollments:{some:{schoolId:r.actor.schoolId,classId:{in:a.classIds},startDate:{lte:day},endDate:{gt:day}}}}:{};
  const rows=await tx.guardian.findMany({where:{schoolId:r.actor.schoolId,mergedIntoId:null,deletedAt:null,...(a.classIds?{students:{some:{...currentParentLink(now),student:{status:{in:['ACTIVE','PROBATION']},...own}}}}:{})},orderBy:[{guardianNo:'asc'},{id:'asc'}],take:10001,select:contactSelect});
  if(rows.length>10000)throw new SettingsError('Ro‘yxat chegaradan oshdi. Administratorga murojaat qiling.',413);
  const links=await tx.studentGuardian.findMany({where:{schoolId:r.actor.schoolId,guardianId:{in:rows.map(g=>g.id)},...(a.classIds?{...currentParentLink(now),student:{status:{in:['ACTIVE','PROBATION']},...own}}:{})},orderBy:{validFrom:'desc'},take:50001,select:{guardianId:true,id:true,relationship:true,cabinetAccess:true,primaryContact:true,financialAccess:true,notifications:true,contractOwner:true,validFrom:true,validTo:true,student:{select:studentSelect}}});
  if(links.length>50000)throw new SettingsError('Bog‘lanishlar hajmi chegaradan oshdi. Administratorga murojaat qiling.',413);
  const byParent=new Map<string,typeof links>();for(const link of links){const list=byParent.get(link.guardianId)??[];list.push(link);byParent.set(link.guardianId,list);}
  const normalized=rows.map(g=>{
   const seen=new Set<string>();const children=(byParent.get(g.id)??[]).filter(l=>{if(seen.has(l.student.id))return false;seen.add(l.student.id);return true;}).map(l=>({linkId:l.id,id:l.student.id,studentNo:l.student.studentNo,firstName:l.student.firstName,lastName:l.student.lastName,middleName:l.student.middleName,status:l.student.status,class:l.student.enrollments[0]?.schoolClass??null,relationship:l.relationship,cabinetAccess:l.cabinetAccess,contractOwner:!r.technicalAdmin&&l.contractOwner,notifications:l.notifications,primaryContact:l.primaryContact,financialAccess:!r.technicalAdmin&&l.financialAccess,linked:l.validFrom<=now&&(!l.validTo||l.validTo>now),scheduled:l.validFrom>now,current:l.validFrom<=now&&(!l.validTo||l.validTo>now)&&activeStudent(l.student.status)}));
   const count=children.filter(c=>c.current).length,active=count>0,cabinet=g.cabinetBlocked||!g.active||!active||g.user&&!g.user.active?'BLOCKED':g.userId&&g.lastLoginAt?'ACTIVE':'NEVER';
   return {id:g.id,guardianNo:g.guardianNo,firstName:g.firstName,lastName:g.lastName,middleName:g.middleName,phone:g.phone,secondaryPhone:g.secondaryPhone,telegram:g.telegram,email:g.email,language:g.language,version:g.version,active,cabinet,count,children,lastLoginAt:g.lastLoginAt,hasCabinet:!!g.userId,login:g.user?.login??null,preferences:{attendance:g.notifyAttendance,grades:g.notifyGrades,payments:g.notifyPayments,announcements:g.notifyAnnouncements,marketing:g.notifyMarketing}};
  }).sort((a,b)=>a.guardianNo.localeCompare(b.guardianNo,'uz',{numeric:true}));
  const identity=(p:typeof normalized[number])=>fullName(p).toLocaleLowerCase('uz').replace(/\s+/g,' ').trim(),counts=new Map<string,number>();
  for(const p of normalized){for(const key of ['phone:'+p.phone,'name:'+identity(p)])if(!key.endsWith(':'))counts.set(key,(counts.get(key)??0)+1);}
  return normalized.map(p=>({...p,duplicate:(p.phone&&(counts.get('phone:'+p.phone)??0)>1)||(counts.get('name:'+identity(p))??0)>1}));
 }
 filtered<T extends Awaited<ReturnType<ParentDirectoryService['snapshot']>>[number]>(rows:T[],q:D.ParentSearch,a:Access){
  const query=q.q.toLocaleLowerCase('uz').trim().split(/\s+/).filter(Boolean);return rows.filter(p=>(!query.length||query.every(token=>[fullName(p),...(a.manage?[p.phone,p.guardianNo,...p.children.map(c=>fullName(c))]:a.contactOnly?[p.phone]:[p.guardianNo])].join(' ').toLocaleLowerCase('uz').includes(token)))&&(!q.classId||p.children.some(c=>c.class?.id===q.classId))&&(q.status==='ALL'||(q.status==='ACTIVE')===p.active)&&(q.cabinet==='ALL'||p.cabinet===q.cabinet)&&(q.children==='ALL'||q.children==='ONE'&&p.count===1||q.children==='NONE'&&p.count===0||q.children==='MULTIPLE'&&p.count>1)&&(q.quick==='ALL'||q.quick==='NEVER'&&p.cabinet==='NEVER'||q.quick==='MULTIPLE'&&p.count>1||q.quick==='BLOCKED'&&p.cabinet==='BLOCKED'||q.quick==='DUPLICATES'&&p.duplicate));
 }
 checkFilters(a:Access,q:D.ParentSearch){if(!a.manage&&(q.quick!=='ALL'||q.cabinet!=='ALL'||q.children!=='ALL'||q.status!=='ALL'||!a.contactOnly&&q.classId))throw new ForbiddenException();}
 async metadata(r:AuthRequest){return this.run(r,async(tx,a)=>({access:a,classes:!a.manage&&!a.contactOnly?[]:await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,active:true,academicYear:{status:'ACTIVE'},...(a.classIds?{id:{in:a.classIds}}:{})},orderBy:[{grade:'asc'},{label:'asc'}],select:{id:true,code:true},take:501}),smsReady:a.manage?this.sms.ready():false}));}
 async search(r:AuthRequest,q:D.ParentSearch){return this.run(r,async(tx,a)=>{
  this.checkFilters(a,q);
  const all=await this.snapshot(tx,r,a),filtered=this.filtered(all,q,a),page=filtered.slice((q.page-1)*q.limit,q.page*q.limit);
  const items=a.contactOnly?page.map(p=>({id:p.id,name:fullName(p),phone:p.phone})):a.manage?page.map(p=>({...p,children:p.children.slice(0,20),childrenMore:Math.max(0,p.children.length-20)})):await Promise.all(page.map(async p=>({id:p.id,guardianNo:p.guardianNo,name:fullName(p),finance:await this.financial(tx,r,p.children.map(c=>c.id))})));
  return {items,total:filtered.length,page:q.page,limit:q.limit,hasNext:q.page*q.limit<filtered.length,...(a.manage?{stats:{total:all.length,active:all.filter(p=>p.active).length,multiple:all.filter(p=>p.count>1).length,never:all.filter(p=>p.cabinet==='NEVER').length,duplicates:all.filter(p=>p.duplicate).length,blocked:all.filter(p=>p.cabinet==='BLOCKED').length}}:{})};
 });}
 async target(tx:Tx,r:AuthRequest,id:string){const g=await tx.guardian.findFirst({where:{id,schoolId:r.actor.schoolId,deletedAt:null,mergedIntoId:null},select:contactSelect});if(!g)throw new NotFoundException();return g;}
 version(g:{version:number},v:number){if(g.version!==v)throw new SettingsError('Ma’lumot yangilangan. Kartani qayta oching.',409);}
 async financial(tx:Tx,r:AuthRequest,studentIds:string[]){
  if(!studentIds.length)return {debt:'0.00',nextPayment:null,discounts:[]};
  const balances=await tx.financeOperation.aggregate({where:{schoolId:r.actor.schoolId,studentId:{in:studentIds}},_sum:{debtDelta:true}});
  const rows=await tx.$queryRaw<{dueDate:Date;balance:Prisma.Decimal}[]>`SELECT b."dueDate",b.balance FROM (SELECT i.id,i."dueDate",i.total+COALESCE((SELECT sum(o."invoiceDelta") FROM "FinanceOperation" o WHERE o."invoiceId"=i.id AND o.kind='ADJUSTMENT' AND o."schoolId"=i."schoolId"),0)-COALESCE((SELECT sum(a.amount) FROM "FinanceAllocation" a WHERE a."invoiceId"=i.id AND a."schoolId"=i."schoolId"),0) AS balance FROM "FinanceInvoice" i WHERE i."schoolId"=${r.actor.schoolId} AND i."studentId" IN (${Prisma.join(studentIds.map(id=>Prisma.sql`${id}::uuid`))}) AND i.status='ISSUED' AND i."dueDate">=${dateOnly(schoolToday())}) b WHERE b.balance>0 ORDER BY b."dueDate",b.id LIMIT 1`;
  const next=rows[0],nextPayment=next?{date:next.dueDate.toISOString().slice(0,10),amount:new Prisma.Decimal(next.balance).toFixed(2)}:null,now=dateOnly(schoolToday());
  const discounts=await tx.$queryRaw<{kind:string;value:Prisma.Decimal}[]>`SELECT d.kind,d.value FROM "FinanceDiscount" d JOIN "FinanceContract" c ON c.id=d."contractId" AND c."schoolId"=d."schoolId" WHERE d."schoolId"=${r.actor.schoolId} AND c."studentId" IN (${Prisma.join(studentIds.map(id=>Prisma.sql`${id}::uuid`))}) AND c.status='ACTIVE' AND d.active AND d."startMonth"<=${now} AND d."endMonth">${now} GROUP BY d.kind,d.value ORDER BY d.kind,d.value LIMIT 101`;
  if(discounts.length>100)throw new SettingsError('Chegirmalar xulosasi chegaradan oshdi.',413);
  return {debt:(balances._sum.debtDelta??new Prisma.Decimal(0)).toFixed(2),nextPayment,discounts:discounts.map(d=>({kind:d.kind,value:new Prisma.Decimal(d.value).toFixed(2)}))};
 }
 async detail(r:AuthRequest,id:string){return this.run(r,async(tx,a)=>{
  if(a.contactOnly)throw new ForbiddenException();const all=await this.snapshot(tx,r,a),p=all.find(p=>p.id===id);if(!p)throw new NotFoundException();
  const finance=r.technicalAdmin?{debt:null,nextPayment:null,discounts:[]}:await this.financial(tx,r,p.children.map(c=>c.id));if(!a.manage)return {id:p.id,guardianNo:p.guardianNo,name:fullName(p),finance};
  const year=await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,status:'ACTIVE'},select:{id:true}});
  const ids=p.children.map(c=>Prisma.sql`${c.id}::uuid`),sid=r.actor.schoolId,day=dateOnly(schoolToday());
  const attendance=ids.length?await tx.$queryRaw<{studentId:string;present:number;known:number}[]>`SELECT p."studentId",count(*) FILTER(WHERE p.attendance IN ('PRESENT','LATE'))::int present,count(*) FILTER(WHERE p.attendance<>'UNKNOWN')::int known FROM "JournalParticipant" p JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND p."studentId" IN (${Prisma.join(ids)}) AND NOT l.cancelled AND l.date<=${day} AND l."academicYearId"=${year?.id??null}::uuid AND NOT EXISTS(SELECT 1 FROM "AttendanceSeal" ats WHERE ats."lessonId"=l.id AND ats."schoolId"=p."schoolId" AND ats."finalizedAt" IS NULL) GROUP BY p."studentId"`:[];
  const marks=ids.length?await tx.$queryRaw<{studentId:string;average:number|null}[]>`SELECT m."studentId",avg(m.score)::float8 average FROM "JournalMark" m JOIN "JournalLesson" l ON l.id=m."lessonId" AND l."schoolId"=m."schoolId" WHERE m."schoolId"=${sid} AND m."studentId" IN (${Prisma.join(ids)}) AND m.status='SCORED' AND NOT l.cancelled AND l.date<=${day} AND l."academicYearId"=${year?.id??null}::uuid GROUP BY m."studentId"`:[];
  const atById=new Map(attendance.map(a=>[a.studentId,a])),markById=new Map(marks.map(m=>[m.studentId,m.average]));
  const children=p.children.map(c=>{const at=atById.get(c.id),score=markById.get(c.id);return {...c,attendance:at?.known?Math.round(at.present/at.known*100):null,average:score===undefined||score===null?null:Math.round(score*10)/10};});
  const activity=await tx.parentActivity.findMany({where:{schoolId:r.actor.schoolId,guardianId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],take:20,select:{id:true,action:true,actorName:true,createdAt:true}});
  return {...p,children,finance,activity};
 });}
 async lookup(r:AuthRequest,b:D.ParentPhone){return this.run(r,async(tx,a)=>{if(!a.manage)throw new ForbiddenException();return {items:await tx.guardian.findMany({where:{schoolId:r.actor.schoolId,phone:b.phone,deletedAt:null,mergedIntoId:null},select:{id:true,guardianNo:true,lastName:true,firstName:true,middleName:true,version:true},take:3})};});}
 async pupils(r:AuthRequest,q:{q:string}){return this.run(r,async(tx,a)=>{if(!a.manage)throw new ForbiddenException();const text=q.q.trim();if(text.length<2)return {items:[]};return {items:await tx.student.findMany({where:{schoolId:r.actor.schoolId,status:{in:['ACTIVE','PROBATION']},AND:text.split(/\s+/).slice(0,10).map(token=>({OR:[{studentNo:{contains:token,mode:'insensitive' as const}},{firstName:{contains:token,mode:'insensitive' as const}},{lastName:{contains:token,mode:'insensitive' as const}},{middleName:{contains:token,mode:'insensitive' as const}}]}))},select:studentSelect,take:25,orderBy:[{lastName:'asc'},{firstName:'asc'}]})};});}
 async attachIn(tx:Tx,r:AuthRequest,guardianId:string,b:D.ParentLink){
  const student=await tx.student.findFirst({where:{id:b.studentId,schoolId:r.actor.schoolId,status:{in:['ACTIVE','PROBATION']}},select:{id:true}});if(!student)throw new NotFoundException();
  const existing=await tx.studentGuardian.findMany({where:{studentId:b.studentId,schoolId:r.actor.schoolId,validTo:null},select:{id:true,guardianId:true,primaryContact:true}});
  if(existing.some(l=>l.guardianId===guardianId))throw new SettingsError('Bu farzand ota-onaga allaqachon biriktirilgan.',409);if(existing.length>=2)throw new SettingsError('Farzandda ikkita aloqa bor. Avval keraksiz bog‘lanishni uzing.',409);
  if(r.technicalAdmin&&b.contractOwner)throw new ForbiddenException();
  if(b.contractOwner&&await tx.studentGuardian.count({where:{schoolId:r.actor.schoolId,studentId:b.studentId,validTo:null,contractOwner:true}}))throw new SettingsError('Bu farzandda boshqa shartnoma egasi bor.',409);
  if(r.technicalAdmin)await tx.$queryRaw`SELECT set_config('app.technical_admin_session',${r.sessionId},true)`;
  await tx.studentGuardian.create({data:{schoolId:r.actor.schoolId,guardianId,studentId:b.studentId,relationship:b.relationship,contractOwner:b.contractOwner,primaryContact:!existing.some(l=>l.primaryContact),financialAccess:false,notifications:!r.technicalAdmin,confirmedById:r.actor.id}});
  await tx.student.update({where:{id:b.studentId},data:{version:{increment:1}}});
 }
 async provision(tx:Tx,r:AuthRequest,id:string){
  const g=await this.target(tx,r,id);if(g.userId)return;
  if(!g.phone||!await tx.studentGuardian.count({where:{schoolId:r.actor.schoolId,guardianId:id,cabinetAccess:true,...currentParentLink()}}))throw new SettingsError('Kabinet uchun telefon va kamida bitta faol farzand kerak.');
  const same=await tx.guardian.count({where:{phone:g.phone,deletedAt:null,mergedIntoId:null}});if(same!==1)throw new SettingsError('Kabinet ochishdan avval bir xil telefonli yozuvlarni tekshiring.',409);
  const hash=await argon2.hash(randomBytes(32),{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  const userId=randomUUID();
  await tx.$queryRaw`SELECT create_academic_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${userId}::uuid,${'parent_'+id.replaceAll('-','')},${hash},'PARENT',${id}::uuid)`;
  await this.journal.record(tx,r,'ACADEMIC_ACCOUNT_CREATED',userId,{role:'PARENT',profileId:id,method:'PASSWORD_INVITE_REQUIRED'});
  await this.record(tx,r,id,'CABINET');
 }
 async create(r:AuthRequest,b:D.ParentCreate){return this.run(r,async(tx)=>{
  const existing=await guardianByPhone(tx,r.actor.schoolId,b.phone);if(existing&&b.existingId!==existing.id)throw new SettingsError('Bu telefonli ota-ona mavjud. “Shuni biriktirish”ni tanlang.',409);
  if(b.existingId&&existing?.id!==b.existingId)throw new SettingsError('Telefon yoki tanlangan ota-ona o‘zgargan.',409);
  const g=existing??await tx.guardian.create({data:{schoolId:r.actor.schoolId,firstName:b.firstName,lastName:b.lastName,middleName:b.middleName,phone:b.phone,secondaryPhone:b.secondaryPhone,email:b.email,telegram:b.telegram,language:b.language},select:{id:true}});
  for(const child of b.children)await this.attachIn(tx,r,g.id,child);
  if(b.openCabinet){if(r.technicalAdmin)throw new ForbiddenException();await this.provision(tx,r,g.id);}
  if(existing)await tx.guardian.update({where:{id:g.id},data:{version:{increment:1}}});
  await this.record(tx,r,g.id,existing?'ATTACHED':'CREATED',{children:b.children.length});return {id:g.id};
 },true);}
 async update(r:AuthRequest,id:string,b:D.ParentUpdate){return this.run(r,async(tx)=>{const g=await this.target(tx,r,id);this.version(g,b.version);b.phone=restoreMaskedPhone(b.phone,g.phone);b.secondaryPhone=restoreMaskedPhone(b.secondaryPhone,g.secondaryPhone);
  if(r.technicalAdmin&&b.phone!==g.phone&&(g.userId||await tx.studentGuardian.count({where:{schoolId:r.actor.schoolId,guardianId:id,cabinetAccess:true,...currentParentLink()}})))throw new ForbiddenException();
  const collision=await tx.guardian.findFirst({where:{schoolId:r.actor.schoolId,phone:b.phone,id:{not:id},mergedIntoId:null,deletedAt:null},select:{id:true}});if(collision)throw new SettingsError('Bu telefon boshqa ota-onaga tegishli. Birlashtirish vositasidan foydalaning.',409);const data={firstName:b.firstName,lastName:b.lastName,middleName:b.middleName,phone:b.phone,secondaryPhone:b.secondaryPhone,email:b.email,telegram:b.telegram,language:b.language};await tx.guardian.update({where:{id,version:b.version},data:{...data,version:{increment:1}}});await this.record(tx,r,id,'UPDATED',{changedFields:Object.keys(data).filter(k=>data[k as keyof typeof data]!==g[k as keyof typeof g])});return {id};},true);}
 async attach(r:AuthRequest,id:string,b:D.ParentAttach){return this.run(r,async tx=>{const g=await this.target(tx,r,id);this.version(g,b.version);await this.attachIn(tx,r,id,b);await tx.guardian.update({where:{id,version:b.version},data:{version:{increment:1}}});await this.record(tx,r,id,'ATTACHED',{studentId:b.studentId,relationship:b.relationship,contractOwner:b.contractOwner});return {id};},true);}
 async editLink(r:AuthRequest,id:string,linkId:string,b:D.ParentLinkEdit){return this.run(r,async tx=>{const g=await this.target(tx,r,id);this.version(g,b.version);const old=await tx.studentGuardian.findFirst({where:{id:linkId,guardianId:id,studentId:b.studentId,schoolId:r.actor.schoolId,validTo:null}});if(!old)throw new NotFoundException();if(b.cabinetAccess&&(!b.livesWithChild||b.accessReason.trim().length<5))throw new SettingsError('Bola bilan yashash va maktab tasdig‘i sababi kerak.');if(b.contractOwner&&await tx.studentGuardian.count({where:{studentId:old.studentId,validTo:null,contractOwner:true,id:{not:old.id}}}))throw new SettingsError('Farzandda boshqa shartnoma egasi bor. Avval o‘sha bog‘lanishni tahrirlang.',409);await tx.studentGuardian.update({where:{id:old.id},data:{validTo:new Date()}});await tx.studentGuardian.create({data:{schoolId:r.actor.schoolId,studentId:old.studentId,guardianId:id,relationship:b.relationship,cabinetAccess:b.cabinetAccess,primaryContact:old.primaryContact,financialAccess:old.financialAccess,notifications:b.notifications,contractOwner:b.contractOwner,confirmedById:r.actor.id}});await tx.student.update({where:{id:old.studentId},data:{version:{increment:1}}});await tx.guardian.update({where:{id,version:b.version},data:{version:{increment:1}}});await this.record(tx,r,id,'CHILD_UPDATED',{studentId:old.studentId,relationship:b.relationship,contractOwner:b.contractOwner,notifications:b.notifications,cabinetAccess:b.cabinetAccess},b.accessReason||undefined);if(g.userId){await tx.session.deleteMany({where:{userId:g.userId}});await tx.challenge.deleteMany({where:{userId:g.userId}});}return {id};},true);}
 async detach(r:AuthRequest,id:string,linkId:string,b:D.ParentReason){return this.run(r,async tx=>{const g=await this.target(tx,r,id);this.version(g,b.version);const link=await tx.studentGuardian.findFirst({where:{id:linkId,schoolId:r.actor.schoolId,guardianId:id,validTo:null}});if(!link)throw new NotFoundException();await tx.studentGuardian.update({where:{id:link.id},data:{validTo:new Date()}});await tx.student.update({where:{id:link.studentId},data:{version:{increment:1}}});await tx.guardian.update({where:{id,version:b.version},data:{version:{increment:1}}});await this.record(tx,r,id,'DETACHED',{studentId:link.studentId},b.reason);return {id};},true);}
 async cabinet(r:AuthRequest,id:string,b:D.ParentCabinet){return this.run(r,async tx=>{const g=await this.target(tx,r,id);this.version(g,b.version);if(!b.blocked){if(!await tx.studentGuardian.count({where:{schoolId:r.actor.schoolId,guardianId:id,cabinetAccess:true,...currentParentLink()}}))throw new SettingsError('Kabinetni ochish uchun kamida bitta faol farzand kerak.',409);if(!g.active)await tx.guardian.update({where:{id},data:{active:true}});await this.provision(tx,r,id);if(g.userId&&g.user&&!g.user.active){await tx.$queryRaw`SELECT set_academic_account_state(${r.actor.id}::uuid,${r.sessionId}::uuid,${g.userId}::uuid,true)`;await this.journal.record(tx,r,'ACADEMIC_ACCOUNT_STATE_CHANGED',g.userId,{active:true},undefined,b.reason);}}await tx.guardian.update({where:{id,version:b.version},data:{cabinetBlocked:b.blocked,version:{increment:1}}});await this.record(tx,r,id,b.blocked?'BLOCKED':'UNBLOCKED',{},b.reason);return {id};},true);}
 async preferences(r:AuthRequest,id:string,b:D.ParentPreferences){return this.run(r,async tx=>{const g=await this.target(tx,r,id);this.version(g,b.version);await tx.guardian.update({where:{id,version:b.version},data:{notifyAttendance:b.attendance,notifyGrades:b.grades,notifyPayments:b.payments,notifyAnnouncements:b.announcements,notifyMarketing:b.marketing,version:{increment:1}}});await this.record(tx,r,id,'PREFERENCES',{attendance:b.attendance,grades:b.grades,payments:b.payments,announcements:b.announcements,marketing:b.marketing});return {id};},true);}
 async remove(r:AuthRequest,id:string,b:D.ParentReason){return this.run(r,async tx=>{const g=await this.target(tx,r,id);this.version(g,b.version);if(g.userId||await tx.studentGuardian.count({where:{guardianId:id}})||await tx.financeContractVersion.count({where:{payerId:id}}))throw new SettingsError('Farzand, kabinet yoki moliyaviy tarixga ega ota-ona o‘chirilmaydi. Bog‘lanishni uzish mumkin.',409);await tx.guardian.update({where:{id,version:b.version},data:{deletedAt:new Date(),active:false,version:{increment:1}}});await this.record(tx,r,id,'DELETED',{},b.reason);return {id};},true);}
 async merge(r:AuthRequest,id:string,b:D.ParentMerge){return this.run(r,async tx=>{
  if(id===b.sourceId)throw new SettingsError('Ikki xil yozuv tanlang.');const target=await this.target(tx,r,id),source=await this.target(tx,r,b.sourceId);this.version(target,b.version);this.version(source,b.sourceVersion);
  if(target.phone!==source.phone&&fullName(target).toLocaleLowerCase('uz')!==fullName(source).toLocaleLowerCase('uz'))throw new SettingsError('Telefon yoki F.I.Sh. mos kelmaydi. Avval yozuvlarni tekshiring.',409);
  const links=await tx.studentGuardian.findMany({where:{schoolId:r.actor.schoolId,guardianId:source.id,validTo:null},orderBy:{studentId:'asc'}});
  for(const link of links){const same=await tx.studentGuardian.findFirst({where:{schoolId:r.actor.schoolId,guardianId:id,studentId:link.studentId,validTo:null}});await tx.studentGuardian.update({where:{id:link.id},data:{validTo:new Date()}});if(same)await tx.studentGuardian.update({where:{id:same.id},data:{validTo:new Date()}});await tx.studentGuardian.create({data:{schoolId:r.actor.schoolId,studentId:link.studentId,guardianId:id,relationship:same?.relationship??link.relationship,primaryContact:(same?.primaryContact??false)||link.primaryContact,contractOwner:(same?.contractOwner??false)||link.contractOwner,financialAccess:(same?.financialAccess??false)||link.financialAccess,notifications:(same?.notifications??false)||link.notifications,confirmedById:r.actor.id}});await tx.student.update({where:{id:link.studentId},data:{version:{increment:1}}});}
  await tx.guardian.update({where:{id:source.id,version:b.sourceVersion},data:{mergedIntoId:id,active:false,cabinetBlocked:true,version:{increment:1}}});await tx.guardian.update({where:{id,version:b.version},data:{version:{increment:1}}});
  // Audit/fiscal records continue to reference their original immutable person.
  await this.record(tx,r,source.id,'MERGED',{targetId:id},b.reason);await this.record(tx,r,id,'MERGED',{sourceId:source.id,children:links.length},b.reason);return {id};
 },true);}
 async resend(r:AuthRequest,b:D.ParentSelection){return this.run(r,async tx=>{if(!b.ids.length)throw new SettingsError('Ota-ona tanlang.');for(const id of b.ids)await this.target(tx,r,id);return {ids:b.ids};},true).then(async({ids})=>{let queued=0;for(const id of ids){try{await this.parentAuth.resend(r,id);queued++;}catch{}}return {queued,skipped:ids.length-queued};});}
 async export(r:AuthRequest,b:D.ParentExport){return this.run(r,async(tx,a)=>{this.checkFilters(a,b);let rows=this.filtered(await this.snapshot(tx,r,a),b,a);if(b.ids.length){if(b.ids.some(id=>!rows.some(p=>p.id===id)))throw new NotFoundException();rows=rows.filter(p=>b.ids.includes(p.id));}let cells:string[][];
  if(a.contactOnly)cells=[['Ota-ona / vasiy','Telefon'],...rows.map(p=>[fullName(p),p.phone])];else if(a.manage)cells=[['Kod','Familiya','Ism','Otasining ismi','Telefon','Farzandlari','Kabinet','Holat'],...rows.map(p=>[p.guardianNo,p.lastName,p.firstName,p.middleName,p.phone,p.children.map(c=>fullName(c)+' '+(c.class?.code??'')+' '+c.relationship).join('; '),p.cabinet,p.active?'Faol':'Faol emas'])];else {cells=[['Kod','Ota-ona','Qarz']];for(const p of rows)cells.push([p.guardianNo,fullName(p),(await this.financial(tx,r,p.children.map(c=>c.id))).debt]);}
  employeeExportTable(r,'parents',cells);
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'PARENT_EXPORTED',entityId:r.actor.schoolId,after:{count:rows.length,scope:a.contactOnly?'CONTACTS':a.manage?'FULL':'FINANCE'}});return zipParts(workbookParts([{name:'Ota-onalar',xml:worksheet(cells,cells[0].map(()=>25),8*1024*1024)}]));
 });}
}
@Controller('parents') @Authenticated()
export class ParentDirectoryController {
 constructor(private service:ParentDirectoryService){}
 @Get('meta') meta(@Req()r:AuthRequest){return this.service.metadata(r)}
 @Post('search') search(@Req()r:AuthRequest,@Body()b:D.ParentSearch){return this.service.search(r,b)}
 @Post('lookup-phone') @Director() phone(@Req()r:AuthRequest,@Body()b:D.ParentPhone){return this.service.lookup(r,b)}
 @Post('pupils') @Director() pupils(@Req()r:AuthRequest,@Body()b:ParentPupilQuery){return this.service.pupils(r,b)}
 @Post('export') async export(@Req()r:AuthRequest,@Body()b:D.ParentExport,@Res()res:Response){const bytes=await this.service.export(r,b);res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="ota-onalar.xlsx"');res.send(bytes)}
 @Post('resend') @Director() resend(@Req()r:AuthRequest,@Body()b:D.ParentSelection){return this.service.resend(r,b)}
 @Post() @Director() create(@Req()r:AuthRequest,@Body()b:D.ParentCreate){return this.service.create(r,b)}
 @Get(':id') detail(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string){return this.service.detail(r,id)}
 @Patch(':id') @Director() update(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ParentUpdate){return this.service.update(r,id,b)}
 @Post(':id/children') @Director() attach(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ParentAttach){return this.service.attach(r,id,b)}
 @Post(':id/children/:linkId/edit') @Director() editLink(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Param('linkId',new ParseUUIDPipe())linkId:string,@Body()b:D.ParentLinkEdit){return this.service.editLink(r,id,linkId,b)}
 @Post(':id/children/:linkId/unlink') @Director() detach(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Param('linkId',new ParseUUIDPipe())linkId:string,@Body()b:D.ParentReason){return this.service.detach(r,id,linkId,b)}
 @Post(':id/cabinet') @Director() cabinet(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ParentCabinet){return this.service.cabinet(r,id,b)}
 @Post(':id/preferences') @Director() preferences(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ParentPreferences){return this.service.preferences(r,id,b)}
 @Post(':id/delete') @Director() remove(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ParentReason){return this.service.remove(r,id,b)}
 @Post(':id/merge') @Director() merge(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ParentMerge){return this.service.merge(r,id,b)}
}
