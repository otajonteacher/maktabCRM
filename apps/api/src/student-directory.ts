import { allowedOperationalPage, studentStatusPage } from "./operational-page-permissions";
import {permissionDenied} from "./employee-permission-policy";
import {employeeExportTable} from "./delegated-export";
import {restoreMaskedPhone} from './masked-input';
import {guardianByPhone} from './guardian-identity';
import {Body,Controller,Delete,ForbiddenException,Get,HttpCode,Injectable,NotFoundException,Param,ParseUUIDPipe,Patch,Post,Query,Req,Res} from '@nestjs/common';
import {Response} from 'express';
import {Prisma,StudentStatus} from '@prisma/client';
import {Transform,Type} from 'class-transformer';
import {ArrayMaxSize,ArrayUnique,IsArray,IsBoolean,IsDateString,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,ValidateNested} from 'class-validator';
import {Database} from './database';
import {AcademicService,AcademicError,CatalogDelete} from './academic';
import {StudentService,StudentBody,GuardianContact,StudentError} from './students';
import {SettingsError} from './settings-rules';
import {AuthRequest,Director} from './security';
import {audit} from './audit';
import {digest} from './crypto';
import {dateOnly,schoolToday} from './student-rules';
import {zipParts} from './teacher-xlsx';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
export class PupilContact extends GuardianContact {
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:\+[1-9]\d{7,14}|\+?\d{3}•{7}\d{2})$/) declare phone:string;
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:|\+[1-9]\d{7,14}|\+?\d{3}•{7}\d{2})$/) declare secondaryPhone:string;
 @IsOptional() @IsUUID() guardianId?:string;
 @IsOptional() @IsInt() @Min(0) version?:number;
}
export class PupilBody extends StudentBody {
 @IsUUID() classId!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) admissionDate=schoolToday();
 @IsIn(['ACTIVE','PROBATION','WITHDRAWN']) status:StudentStatus='ACTIVE';
 @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) departureDate?:string|null;
 @Transform(({value})=>typeof value==='string'?value.trim():value) @IsString() @MaxLength(300) departureNote='';
 @IsArray() @ArrayMaxSize(2) @ValidateNested({each:true}) @Type(()=>PupilContact) contacts!:PupilContact[];
}
class PupilUpdate extends PupilBody {@IsInt() @Min(0) version!:number}
class DirectoryQuery {
 @IsOptional() @IsUUID() classId?:string;
 @IsOptional() @IsIn(['ALL']) scope?:'ALL';
 @IsOptional() @IsIn(['ACTIVE','PROBATION','WITHDRAWN','READY','PAUSED','GRADUATED']) status?:StudentStatus;
 @IsOptional() @Matches(/^(19|20)\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) birthDate?:string;
 @IsOptional() @IsIn(['CURRENT','WITHDRAWN','LEGACY']) view='CURRENT';
 @IsOptional() @Transform(({value})=>typeof value==='string'?value.trim():value) @IsString() @MaxLength(100) q?:string;
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
}
class ReturnBody {
 @IsInt() @Min(0) version!:number;
 @IsUUID() classId!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) date!:string;
}
class ContactSearch {@IsString() @Matches(/^\+[1-9]\d{7,14}$/) phone!:string}
class DirectoryExport {
 @IsIn(['XLSX','CSV']) format='XLSX';
 @IsIn(['ALL','CLASSES']) scope='ALL';
 @IsArray() @ArrayMaxSize(1000) @ArrayUnique() @IsUUID('4',{each:true}) classIds:string[]=[];
 @IsBoolean() includeGuardians=true;
 @IsBoolean() includeWithdrawn=false;
}
export const pupilFields={id:true,studentNo:true,lastName:true,firstName:true,middleName:true,birthDate:true,gender:true,status:true,version:true,departureDate:true,departureNote:true,photoVersion:true} as const;
const contactFields={id:true,firstName:true,lastName:true,middleName:true,phone:true,secondaryPhone:true,email:true,telegram:true,version:true} as const;
const details={...pupilFields,enrollments:{orderBy:[{startDate:'desc' as const},{createdAt:'desc' as const}],take:1,select:{classId:true,startDate:true,endDate:true,schoolClass:{select:{id:true,code:true,grade:true,label:true}}}},guardians:{where:{validTo:null},orderBy:{primaryContact:'desc' as const},select:{id:true,relationship:true,primaryContact:true,guardian:{select:contactFields}}}} satisfies Prisma.StudentSelect;
const statuses:Record<string,string>={ACTIVE:'Faol',PROBATION:'Sinovda',WITHDRAWN:'Ketgan',READY:'Qabulga tayyor',PAUSED:'To‘xtatilgan',GRADUATED:'Bitirgan'};
@Injectable()
export class StudentDirectoryService {
 private exporting=new Set<string>();
 constructor(private readonly db:Database,private readonly academic:AcademicService,private readonly students:StudentService){}
 async year(tx:Prisma.TransactionClient,schoolId:string){return tx.academicYear.findFirst({where:{schoolId,status:'ACTIVE'},select:{id:true,name:true,startDate:true,endDate:true}})}
 async activeClass(tx:Prisma.TransactionClient,r:AuthRequest,id:string){const year=await this.year(tx,r.actor.schoolId);if(!year||!await tx.schoolClass.count({where:{id,schoolId:r.actor.schoolId,academicYearId:year.id,active:true}}))throw new StudentError('STUDENT_CLASS');return year}
 validate(b:PupilBody){
  this.students.data(b);
  if(!b.birthDate||!['MALE','FEMALE'].includes(b.gender)||b.birthDate>b.admissionDate||b.admissionDate>schoolToday())throw new StudentError('STUDENT_DATE');
  if(!b.contacts?.length||b.contacts.length>2)throw new SettingsError('Kamida bitta, ko‘pi bilan ikkita ota-ona yoki vasiy kiriting.');
  if(new Set(b.contacts.map(c=>c.phone.includes('•')?'guardian:'+c.guardianId:c.phone)).size!==b.contacts.length)throw new SettingsError('Ikki aloqa uchun turli telefon raqamlarini kiriting.');
  if(b.status==='WITHDRAWN') {if(!b.departureDate||b.departureDate<b.admissionDate||b.departureDate>schoolToday())throw new StudentError('STUDENT_DATE')}
  else if(b.departureDate||b.departureNote)throw new SettingsError('Ketgan sana va izoh faqat ketgan o‘quvchiga kiritiladi.');
 }
 async contact(tx:Prisma.TransactionClient,r:AuthRequest,b:PupilContact){
  if(b.guardianId){
   const old=await tx.guardian.findFirst({where:{id:b.guardianId,schoolId:r.actor.schoolId,active:true},select:{...contactFields,secondaryPhone:true}});
   if(!old)throw new NotFoundException();if(b.version===undefined||old.version!==b.version)throw new AcademicError('STALE',409);
   b.phone=restoreMaskedPhone(b.phone,old.phone);b.secondaryPhone=restoreMaskedPhone(b.secondaryPhone,old.secondaryPhone);
   // Reuse is explicit and never grants account, financial or notification access.
   if(r.technicalAdmin&&b.phone!==old.phone&&await tx.guardian.count({where:{id:old.id,schoolId:r.actor.schoolId,OR:[{userId:{not:null}},{students:{some:{cabinetAccess:true,validTo:null}}}]}}))throw new ForbiddenException();
   if(b.phone!==old.phone){const existing=await guardianByPhone(tx,r.actor.schoolId,b.phone);if(existing&&existing.id!==old.id)throw new SettingsError('Bu telefonli ota-ona mavjud. Mavjud yozuvni biriktiring.',409);}
   const data=this.students.contactData(b);
   if(Object.keys(data).some(k=>data[k as keyof typeof data]!==old[k as keyof typeof old])){
    await tx.guardian.update({where:{id:old.id,schoolId:r.actor.schoolId,version:b.version},data:{...data,version:{increment:1}}});
    await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'GUARDIAN_UPDATED',entityId:old.id,after:{contactChanged:true}});
   }
   return old.id;
  }
  if(b.phone.includes('•')||b.secondaryPhone.includes('•'))throw new SettingsError('Yangi aloqa uchun to‘liq telefon kiriting.');
  const existing=await guardianByPhone(tx,r.actor.schoolId,b.phone);if(existing)return existing.id;
  return (await tx.guardian.create({data:{schoolId:r.actor.schoolId,...this.students.contactData(b)},select:{id:true}})).id;
 }
 async contacts(tx:Prisma.TransactionClient,r:AuthRequest,id:string,b:PupilContact[]){
  const old=await tx.studentGuardian.findMany({where:{studentId:id,schoolId:r.actor.schoolId,validTo:null},select:{id:true,guardianId:true,relationship:true,primaryContact:true,cabinetAccess:true,financialAccess:true,contractOwner:true,notifications:true}});
  const ids:string[]=[];
  for(const c of b)ids.push(await this.contact(tx,r,c));
  if(new Set(ids).size!==ids.length)throw new SettingsError('Bir vasiy ikki marta biriktirilmaydi.');
  const retained=new Set(old.filter(o=>b.some((c,i)=>ids[i]===o.guardianId&&c.relationship===o.relationship&&o.primaryContact===(i===0))).map(o=>o.id));
  if(r.technicalAdmin&&old.some(link=>!retained.has(link.id)&&(link.cabinetAccess||link.financialAccess||link.contractOwner||link.notifications)))throw new ForbiddenException();
  await tx.studentGuardian.updateMany({where:{studentId:id,schoolId:r.actor.schoolId,validTo:null,id:{notIn:[...retained]}},data:{validTo:new Date()}});
  if(r.technicalAdmin)await tx.$queryRaw`SELECT set_config('app.technical_admin_session',${r.sessionId},true)`;
  for(let i=0;i<ids.length;i++)if(!old.some(o=>retained.has(o.id)&&o.guardianId===ids[i]))await tx.studentGuardian.create({data:{schoolId:r.actor.schoolId,studentId:id,guardianId:ids[i],relationship:b[i].relationship,primaryContact:i===0,financialAccess:false,notifications:false,confirmedById:r.actor.id}});
 }
 async departure(tx:Prisma.TransactionClient,r:AuthRequest,id:string,date:string,note:string){
  const last=await tx.classEnrollment.findFirst({where:{studentId:id,schoolId:r.actor.schoolId},orderBy:[{startDate:'desc'},{createdAt:'desc'}]});
  if(last){if(dateOnly(date)<last.startDate||last.endDate<=dateOnly(schoolToday())&&dateOnly(date)<last.endDate)throw new StudentError('STUDENT_HISTORY');if(dateOnly(date)<last.endDate)await tx.classEnrollment.update({where:{id:last.id},data:{endDate:dateOnly(date)}})}
  await tx.student.update({where:{id,schoolId:r.actor.schoolId},data:{status:'WITHDRAWN',departureDate:dateOnly(date),departureNote:note}});
 }
 async createIn(tx:Prisma.TransactionClient,r:AuthRequest,b:PupilBody){
  this.validate(b);await this.activeClass(tx,r,b.classId);
  const created=await tx.student.create({data:{schoolId:r.actor.schoolId,...this.students.data(b)},select:pupilFields});
  await this.contacts(tx,r,created.id,b.contacts);
  await this.students.enrollIn(tx,r,created.id,{classId:b.classId,startDate:b.admissionDate,version:created.version,reason:'Yangi o‘quvchi faol yil sinfiga qabul qilindi.'});
  if(b.status==='WITHDRAWN')await this.departure(tx,r,created.id,b.departureDate!,b.departureNote);
  else if(b.status==='PROBATION')await tx.student.update({where:{id:created.id},data:{status:'PROBATION'}});
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STUDENT_CREATED',entityId:created.id,after:{studentNo:created.studentNo,status:b.status,classId:b.classId,contacts:b.contacts.length}});
  return tx.student.findFirstOrThrow({where:{id:created.id,schoolId:r.actor.schoolId},select:details});
 }
 create(r:AuthRequest,b:PupilBody){return this.academic.write(r,tx=>this.createIn(tx,r,b))}
 update(r:AuthRequest,id:string,b:PupilUpdate){return this.academic.write(r,async tx=>{
  this.validate(b);const old=await tx.student.findFirst({where:{id,schoolId:r.actor.schoolId},select:details});if(!old||!allowedOperationalPage(r,"students",studentStatusPage(old.status),"update"))throw new NotFoundException();this.academic.version(old,b.version);
  if(!['ACTIVE','PROBATION'].includes(old.status))throw new SettingsError('Ketgan o‘quvchini qaytarish tugmasi orqali qabul qiling. Eski kartalar tarix oynasida tahrirlanadi.',409);
  const first=await tx.classEnrollment.findFirst({where:{studentId:id,schoolId:r.actor.schoolId},orderBy:{startDate:'asc'}});if(first&&(!b.birthDate||dateOnly(b.birthDate)>first.startDate))throw new StudentError('STUDENT_BIRTH');
  const current=old.enrollments[0];
  if(!current||current.classId!==b.classId){await this.activeClass(tx,r,b.classId);await this.students.enrollIn(tx,r,id,{classId:b.classId,startDate:b.admissionDate,version:b.version,reason:'Direktor o‘quvchining sinfini o‘zgartirdi.'})}
  else if(b.admissionDate!==current.startDate.toISOString().slice(0,10))throw new SettingsError('Qabul sanasi tarixning bir qismi. Sinfni o‘zgartirishda yangi sana tanlang.');
  await this.contacts(tx,r,id,b.contacts);
  if(b.status==='WITHDRAWN')await this.departure(tx,r,id,b.departureDate!,b.departureNote);
  await tx.student.update({where:{id,schoolId:r.actor.schoolId},data:{...this.students.data(b),status:b.status,version:{increment:1}}});
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:b.status==='WITHDRAWN'?'STUDENT_STATUS_CHANGED':'STUDENT_UPDATED',entityId:id,before:{status:old.status,version:old.version},after:{status:b.status,classId:b.classId,contacts:b.contacts.length,...(b.departureDate?{date:b.departureDate}:{})},reason:b.status==='WITHDRAWN'?'O‘quvchi maktabdan ketdi.':undefined});
  return tx.student.findFirstOrThrow({where:{id,schoolId:r.actor.schoolId},select:details});
 })}
 restore(r:AuthRequest,id:string,b:ReturnBody){return this.academic.write(r,async tx=>{
  const old=await tx.student.findFirst({where:{id,schoolId:r.actor.schoolId},select:pupilFields});if(!old||!allowedOperationalPage(r,"students",studentStatusPage(old.status),"update"))throw new NotFoundException();this.academic.version(old,b.version);if(old.status!=='WITHDRAWN')throw new StudentError('STUDENT_STATE');await this.activeClass(tx,r,b.classId);
  if(b.date>schoolToday()||old.departureDate&&dateOnly(b.date)<old.departureDate)throw new StudentError('STUDENT_DATE');
  await tx.student.update({where:{id},data:{status:'READY'}});
  const result=await this.students.enrollIn(tx,r,id,{classId:b.classId,startDate:b.date,version:b.version,reason:'Ketgan o‘quvchi maktabga qaytdi.'});
  await tx.student.update({where:{id},data:{departureDate:null,departureNote:''}});
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STUDENT_RETURNED',entityId:id,before:{status:'WITHDRAWN'},after:{status:'ACTIVE',classId:b.classId,date:b.date}});return result.student;
 })}
 remove(r:AuthRequest,id:string,b:CatalogDelete){return this.academic.write(r,async tx=>{
  const old=await tx.student.findFirst({where:{id,schoolId:r.actor.schoolId},select:pupilFields});if(!old||!allowedOperationalPage(r,"students",studentStatusPage(old.status),"archive"))throw new NotFoundException();this.academic.version(old,b.version);if(b.confirmation!==old.studentNo.toUpperCase())throw new AcademicError('DELETE_CONFIRMATION');
  const [result]=await tx.$queryRaw<{affected:number}[]>`SELECT student_delete_unused(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.version}::int) AS affected`;
  if(result.affected===-1)throw new SettingsError('Faqat tarixsiz sinov kartasini o‘chirish mumkin. Sinfga dars, o‘quvchiga baho, davomat, to‘lov yoki boshqa yozuv biriktirilgan bo‘lsa “Ketgan” holatini tanlang.',409);if(result.affected!==1)throw new AcademicError('STALE',409);
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STUDENT_DELETED',entityId:id,before:{studentNo:old.studentNo,status:old.status},reason:b.reason});return {id,deleted:true};
 })}
 async list(r:AuthRequest,q:DirectoryQuery){return this.db.$transaction(async tx=>{
  const sid=r.actor.schoolId,day=dateOnly(schoolToday()),year=await this.year(tx,sid);
  const classes=year?await tx.schoolClass.findMany({where:{schoolId:sid,academicYearId:year.id,active:true},orderBy:[{grade:'asc'},{label:'asc'},{code:'asc'}],select:{id:true,code:true,grade:true,label:true,capacity:true,_count:{select:{enrollments:{where:{startDate:{lte:day},endDate:{gt:day}}}}}}}):[];
  const classId=q.classId||classes[0]?.id;
  if(q.classId&&!classes.some(c=>c.id===q.classId))throw new StudentError('STUDENT_CLASS');
  const allowed:StudentStatus[]=q.view==='WITHDRAWN'?['WITHDRAWN']:q.view==='LEGACY'?['READY','PAUSED','GRADUATED']:['ACTIVE','PROBATION'];
  if(q.status&&!allowed.includes(q.status)||q.classId&&q.scope==='ALL')throw new SettingsError('Sinf va holat filtrlarini tekshiring.');
  const current:Prisma.ClassEnrollmentWhereInput={schoolId:sid,startDate:{lte:day},endDate:{gt:day},schoolClass:{active:true,academicYearId:year?.id??'00000000-0000-0000-0000-000000000000'}};
  const perClass=q.view==='CURRENT'&&!q.q&&!q.birthDate&&q.scope!=='ALL';
  const allowGuardianSearch=!permissionDenied(r.permissions,"parents");
  const search=(q.q?.split(/\s+/).filter(Boolean)||[]).map(term=>{
   const local=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(term),iso=local?`${local[3]}-${local[2]}-${local[1]}`:term;
   const date=/^(19|20)\d{2}-\d{2}-\d{2}$/.test(iso)?dateOnly(iso):null;
   const validDate=date&&!Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===iso;
   return {OR:[...['firstName','lastName','middleName','studentNo'].map(k=>({[k]:{contains:term,mode:'insensitive' as const}})),...(allowGuardianSearch?[{guardians:{some:{validTo:null,guardian:{phone:{contains:term}}}}}]:[]),...(validDate?[{birthDate:date}]:[])]} as Prisma.StudentWhereInput;
  });
  const enrollment=q.view==='CURRENT'?{some:{...current,...(q.classId||perClass?{classId:classId??'00000000-0000-0000-0000-000000000000'}:{})}}:q.classId?{some:{schoolId:sid,classId:q.classId}}:undefined;
  const where:Prisma.StudentWhereInput={schoolId:sid,status:q.status??{in:allowed},...(enrollment?{enrollments:enrollment}:{}),...(q.birthDate?{birthDate:dateOnly(q.birthDate)}:{}),...(search.length?{AND:search}:{})};
  // Closed admissions must still count in the withdrawn view. Counters share
  // the view and school scope, independently of its current search/page.
  const statsWhere:Prisma.StudentWhereInput={schoolId:sid,...(q.view==='WITHDRAWN'?{status:'WITHDRAWN'}:q.view==='LEGACY'?{status:{in:['READY','PAUSED','GRADUATED']}}:{status:{in:['ACTIVE','PROBATION']},enrollments:{some:current}})};
  const [rows,total,stats]=await Promise.all([tx.student.findMany({where,select:details,orderBy:[{lastName:'asc'},{firstName:'asc'},{id:'asc'}],take:perClass?501:50,skip:perClass?0:(q.page-1)*50}),tx.student.count({where}),tx.student.groupBy({by:['status','gender'],where:statsWhere,_count:{_all:true}})]);
  if(perClass&&rows.length>500)throw new SettingsError('Sinf ro‘yxati ruxsat etilgan hajmdan katta.',409);
  const count=(status:string,gender?:string)=>stats.filter(v=>v.status===status&&(!gender||v.gender===gender)).reduce((s,v)=>s+v._count._all,0);
  const genderCount=(gender:string)=>stats.filter(v=>v.gender===gender&&(q.view!=='CURRENT'||v.status==='ACTIVE')).reduce((s,v)=>s+v._count._all,0);
  return {year,classes:classes.map(c=>({...c,students:c._count.enrollments,_count:undefined})),classId:perClass?classId??null:q.classId??null,items:rows,total,page:q.page,pages:perClass?1:Math.max(1,Math.ceil(total/50)),summary:{total:stats.reduce((sum,v)=>sum+v._count._all,0),active:count('ACTIVE'),trial:count('PROBATION'),trialBoys:count('PROBATION','MALE'),trialGirls:count('PROBATION','FEMALE'),trialUnknown:count('PROBATION','UNKNOWN'),withdrawn:count('WITHDRAWN'),archived:count('READY')+count('PAUSED')+count('GRADUATED'),boys:genderCount('MALE'),girls:genderCount('FEMALE'),unknown:genderCount('UNKNOWN')}};
 },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead})}
 async export(r:AuthRequest,b:DirectoryExport){
  if(b.scope==='CLASSES'&&!b.classIds.length||b.scope==='ALL'&&b.classIds.length)throw new SettingsError('Eksport uchun sinflarni tekshiring.');
  if(this.exporting.has(r.actor.id)||this.exporting.size>=2)throw new SettingsError('Eksport tayyorlanmoqda.',429);this.exporting.add(r.actor.id);let bytes:Buffer|undefined;
  try{return await this.academic.write(r,async tx=>{
   const [rate]=await tx.$queryRaw<{hits:number}[]>`INSERT INTO "RateLimit"("key","hits","expiresAt") VALUES(${digest('limit:pupil-export:'+r.actor.id)},1,NOW()+INTERVAL '15 minutes') ON CONFLICT("key") DO UPDATE SET "hits"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit"."hits"+1 END,"expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING "hits"`;if(rate.hits>5)throw new SettingsError('Eksport so‘rovlari chegarasi. Keyinroq qayta urinib ko‘ring.',429);
   const day=dateOnly(schoolToday()),year=await this.year(tx,r.actor.schoolId);if(!year)throw new SettingsError('Faol o‘quv yili yo‘q.',409);
   if(b.classIds.length&&await tx.schoolClass.count({where:{schoolId:r.actor.schoolId,academicYearId:year.id,id:{in:b.classIds}}})!==b.classIds.length)throw new SettingsError('Sinf topilmadi.');
   const classWhere={schoolClass:{academicYearId:year.id,...(b.scope==='CLASSES'?{id:{in:b.classIds}}:{})}};
   const rows=await tx.student.findMany({where:{schoolId:r.actor.schoolId,OR:[{status:{in:['ACTIVE','PROBATION']},enrollments:{some:{...classWhere,startDate:{lte:day},endDate:{gt:day}}}},...(b.includeWithdrawn?[{status:'WITHDRAWN' as const,enrollments:{some:classWhere}}]:[])]},select:details,take:50001,orderBy:[{lastName:'asc'},{firstName:'asc'},{id:'asc'}]});
   if(rows.length>50000)throw new SettingsError('Eksportda 50000 tagacha karta bo‘lishi mumkin.',413);
   rows.sort((a,c)=>(a.enrollments[0]?.schoolClass.grade??0)-(c.enrollments[0]?.schoolClass.grade??0)||(a.enrollments[0]?.schoolClass.label??'').localeCompare(c.enrollments[0]?.schoolClass.label??'')||a.lastName.localeCompare(c.lastName,'uz')||a.firstName.localeCompare(c.firstName,'uz'));
   const headers=['Kod','Familiya','Ism','Otasining ismi','Jinsi','Tug‘ilgan sana','Sinf','Qabul sanasi','Holati','Ketgan sana',...(b.includeGuardians?['Qarindoshligi','Vasiy familiyasi','Vasiy ismi','Vasiy otasining ismi','Telefon','Telegram','Email','Ikkinchi qarindoshligi','Ikkinchi vasiy familiyasi','Ikkinchi vasiy ismi','Ikkinchi vasiy otasining ismi','Ikkinchi telefon','Ikkinchi Telegram','Ikkinchi email']:[])];
   const values=[headers,...rows.map(s=>{const e=s.enrollments[0],g=s.guardians.find(v=>v.primaryContact),second=s.guardians.find(v=>!v.primaryContact);return [s.studentNo,s.lastName,s.firstName,s.middleName||'Mavjud emas',s.gender==='MALE'?'O‘g‘il':s.gender==='FEMALE'?'Qiz':'Ko‘rsatilmagan',s.birthDate?.toISOString().slice(0,10)||'',e?.schoolClass.code||'',e?.startDate.toISOString().slice(0,10)||'',statuses[s.status],s.departureDate?.toISOString().slice(0,10)||'',...(b.includeGuardians?[g?({FATHER:'Ota',MOTHER:'Ona',GUARDIAN:'Vasiy',OTHER:'Boshqa'}[g.relationship]):'',g?.guardian.lastName||'',g?.guardian.firstName||'',g?.guardian.middleName||'Mavjud emas',g?.guardian.phone||'',g?.guardian.telegram||'Mavjud emas',g?.guardian.email||'Mavjud emas',second?({FATHER:'Ota',MOTHER:'Ona',GUARDIAN:'Vasiy',OTHER:'Boshqa'}[second.relationship]):'',second?.guardian.lastName||'',second?.guardian.firstName||'',second?.guardian.middleName||'',second?.guardian.phone||'',second?.guardian.telegram||'',second?.guardian.email||'']:[])]})];
   employeeExportTable(r,'students',values);
   if(b.format==='CSV')bytes=Buffer.from('\ufeff'+values.map(row=>row.map(v=>'"'+(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"').join(',')).join('\r\n'));
   else try{bytes=await zipParts(workbookParts([{name:'Oquvchilar',xml:worksheet(values,headers.map(()=>24),32*1024*1024)}]))}catch(e){if(e instanceof RangeError)throw new SettingsError('Eksport hajmi katta.',413);throw e}
   if(bytes.length>32*1024*1024)throw new SettingsError('Eksport hajmi katta.',413);
   await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STUDENT_EXPORT_PREPARED',entityId:'students',after:{count:rows.length,format:b.format,scope:b.scope,includeGuardians:b.includeGuardians,includeWithdrawn:b.includeWithdrawn}});return bytes;
  })}catch(e){bytes?.fill(0);throw e}finally{this.exporting.delete(r.actor.id)}
 }
}
@Controller('students/directory') @Director()
export class StudentDirectoryController {
 constructor(private readonly service:StudentDirectoryService,private readonly db:Database){}
 @Get() list(@Req()r:AuthRequest,@Query()q:DirectoryQuery){return this.service.list(r,q)}
 @Post('search') @HttpCode(200) search(@Req()r:AuthRequest,@Body()q:DirectoryQuery){return this.service.list(r,q)}
 @Post() create(@Req()r:AuthRequest,@Body()b:PupilBody){return this.service.create(r,b)}
 @Patch(':id') update(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:PupilUpdate){return this.service.update(r,id,b)}
 @Delete(':id') remove(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:CatalogDelete){return this.service.remove(r,id,b)}
 @Post(':id/return') restore(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:ReturnBody){return this.service.restore(r,id,b)}
 @Get('contacts') async contacts(@Req()r:AuthRequest,@Query()q:ContactSearch){return {items:await this.db.guardian.findMany({where:{schoolId:r.actor.schoolId,active:true,phone:q.phone},select:{...contactFields,secondaryPhone:true},take:11})}}
 @Post('export') async export(@Req()r:AuthRequest,@Body()b:DirectoryExport,@Res()res:Response){const bytes=await this.service.export(r,b);const clear=()=>bytes.fill(0);res.once('finish',clear);res.once('close',clear);res.type(b.format==='CSV'?'text/csv; charset=utf-8':XLSX_MIME).setHeader('Content-Disposition','attachment; filename="oquvchilar.'+(b.format==='CSV'?'csv':'xlsx')+'"');res.send(bytes)}
}
