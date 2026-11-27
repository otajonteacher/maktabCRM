import { protectedStaffTypes, technicalAdminAccountTarget } from "./technical-admin-account";
import {ForbiddenException} from "@nestjs/common";
import {employeeExportTable} from "./delegated-export";
import {maskedPhone} from './security-catalog';
import {securityWatermark} from './security-context';
import {restoreMaskedPhone} from './masked-input';
import {Body,Controller,Delete,Get,Injectable,NotFoundException,Param,ParseUUIDPipe,Patch,Post,Query,Req,Res} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {Transform,Type} from 'class-transformer';
import {ArrayMaxSize,ArrayUnique,IsArray,IsBoolean,IsDateString,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength} from 'class-validator';
import {Response} from 'express';
import {AcademicService,AcademicError,CatalogDelete} from './academic';
import {Database} from './database';
import {audit} from './audit';
import {AuthRequest,Director} from './security';
import {SettingsError} from './settings-rules';
import {StaffService} from './staff';
import {assertTeacherSources} from './group-sources';
import {schoolToday} from './student-rules';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
import {zipParts} from './teacher-xlsx';
import {isSensitiveStaffAppointment,isTeachingStaffType,newStaffTypes,ordinaryStaffTypes,staffTypes} from './staff-appointment';
export {staffTypes} from './staff-appointment';
export const staffStates={ACTIVE:'Faol',ON_LEAVE:'Ta’tilda',PROBATION:'Sinovda',LEFT:'Ishdan ketgan'} as const;
export function normalizeStaffPhone(value:unknown){if(typeof value!=='string')return value;if(!/^[+\d\s()-]+$/.test(value))return value;let phone=value.replace(/[\s()-]/g,'');if(/^\d{9}$/.test(phone))phone='+998'+phone;else if(/^998\d{9}$/.test(phone))phone='+'+phone;return phone}
const Trim=()=>Transform(({value})=>typeof value==='string'?value.trim():value);
export class StaffDirectoryBody{
 @Trim() @IsString() @MinLength(1) @MaxLength(100) firstName!:string;
 @Trim() @IsString() @MinLength(1) @MaxLength(100) lastName!:string;
 @Trim() @IsString() @MaxLength(100) middleName='';
 @IsBoolean() middleNameMissing=false;
 @IsOptional() @Matches(/^(?:19|20)\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) birthDate?:string|null;
 @Transform(({value})=>normalizeStaffPhone(value)) @IsString() @Matches(/^\+[1-9]\d{7,14}$/) phone!:string;
 @IsIn(Object.keys(staffTypes)) staffType!:keyof typeof staffTypes;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) startDate=schoolToday();
 @IsArray() @ArrayMaxSize(30) @ArrayUnique() @IsUUID('4',{each:true}) subjectIds:string[]=[];
 @IsIn(Object.keys(staffStates)) employmentStatus:keyof typeof staffStates='ACTIVE';
 @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) endDate?:string|null;
}
class StaffDirectoryCreate extends StaffDirectoryBody{
 @IsOptional() @IsUUID('4') homeroomClassId?:string;
 @IsOptional() @Trim() @IsString() @MinLength(5) @MaxLength(300) appointmentReason?:string;
}
class StaffDirectoryUpdate extends StaffDirectoryCreate{@Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:\+[1-9]\d{7,14}|\+?\d{3}•{7}\d{2})$/) declare phone:string;@IsInt() @Min(0) version!:number}
export class StaffDirectoryFilter{
 @IsOptional() @Trim() @IsString() @MaxLength(100) q?:string;
 @IsOptional() @IsIn(Object.keys(staffTypes)) staffType?:keyof typeof staffTypes;
 @IsOptional() @IsIn(Object.keys(staffStates)) employmentStatus?:keyof typeof staffStates;
 @IsOptional() @IsUUID() subjectId?:string;
 @IsOptional() @IsIn(['ACTIVE','NONE','PENDING','BLOCKED']) accountState?:string;
}
class StaffDirectoryQuery extends StaffDirectoryFilter{
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
 @Type(()=>Number) @IsIn([25,50,75,100]) limit=25;
}
class StaffExportBody extends StaffDirectoryFilter{
 @IsIn(['XLSX','CSV']) format!:string;
 @IsIn(['FILTERED','ALL']) scope!:string;
 @IsBoolean() includeContact=true;
}
const fields={id:true,employeeNo:true,firstName:true,lastName:true,middleName:true,middleNameMissing:true,phone:true,kind:true,position:true,staffType:true,employmentStatus:true,startDate:true,endDate:true,active:true,version:true,subjects:{where:{active:true},select:{subject:{select:{id:true,code:true,name:true,active:true}}}}} as const;
type Profile=Prisma.StaffProfileGetPayload<{select:typeof fields}>;
const snapshot=(row:Profile)=>{const {phone,subjects,...safe}=row;return {...safe,subjectIds:subjects.map(s=>s.subject.id)}};
const json=(v:unknown):Prisma.InputJsonValue=>JSON.parse(JSON.stringify(v));
const exporting=new Set<string>();
@Injectable()
export class StaffDirectoryService{
 constructor(private readonly db:Database,private readonly academic:AcademicService,private readonly staff:StaffService){}
 where(schoolId:string,q:StaffDirectoryFilter):Prisma.StaffProfileWhereInput{
  const phone=normalizeStaffPhone(q.q);return {schoolId,...(q.subjectId?{subjects:{some:{active:true,subjectId:q.subjectId}}}:{}),...(q.accountState==='NONE'?{userId:null}:q.accountState?{user:{is:q.accountState==='BLOCKED'?{active:false}:{active:true,mustChangePassword:q.accountState==='PENDING'}}}:{}),...(q.staffType?{staffType:q.staffType}:{}),...(q.employmentStatus?{employmentStatus:q.employmentStatus}:{}),...(q.q?{OR:[...['employeeNo','firstName','lastName','middleName'].map(k=>({[k]:{contains:q.q,mode:'insensitive' as const}})),{phone:{contains:typeof phone==='string'?phone:q.q}}]}:{})};
 }
 async list(r:AuthRequest,q:StaffDirectoryQuery){
  const where=this.where(r.actor.schoolId,q),[items,total,allTotal]=await this.db.$transaction([this.db.staffProfile.findMany({where,take:q.limit,skip:(q.page-1)*q.limit,orderBy:[{employeeSequence:{sort:'asc',nulls:'last'}},{employeeNo:'asc'},{id:'asc'}],select:fields}),this.db.staffProfile.count({where}),this.db.staffProfile.count({where:{schoolId:r.actor.schoolId}})]);
  return {items,total,allTotal,page:q.page,pages:Math.max(1,Math.ceil(total/q.limit)),limit:q.limit};
 }
 validate(body:StaffDirectoryBody){
  if(!body.middleNameMissing&&!body.middleName.trim())throw new SettingsError('Otasining ismini kiriting yoki mavjud emasligini belgilang.');
  if(body.middleNameMissing&&body.middleName.trim())throw new SettingsError('Otasining ismi mavjud emas bo‘lsa, maydonni bo‘sh qoldiring.');
  if(body.birthDate&&(body.birthDate>schoolToday()||body.birthDate<'1900-01-01'))throw new SettingsError('Tug‘ilgan sanani tekshiring.');
  if(!isTeachingStaffType(body.staffType)&&body.subjectIds.length)throw new SettingsError('Fanlar faqat o‘qituvchiga biriktiriladi.');
  if(body.employmentStatus==='LEFT'){
   if(!body.endDate||body.endDate<body.startDate||body.endDate>schoolToday())throw new SettingsError('Ketgan sana ish boshlash sanasidan oldin yoki bugundan keyin bo‘lmasin.');
  }else if(body.endDate)throw new SettingsError('Ketgan sana faqat ishdan ketgan xodim uchun kiritiladi.');
 }
 async phoneAvailable(tx:Prisma.TransactionClient,schoolId:string,phone:string,except?:string){if(await tx.staffProfile.findFirst({where:{schoolId,phone,...(except?{id:{not:except}}:{})},select:{id:true}}))throw new SettingsError('Bu telefon raqamli xodim mavjud.',409)}
 async numbers(tx:Prisma.TransactionClient,schoolId:string,amount:number){const [row]=await tx.$queryRaw<{start:bigint}[]>`SELECT staff_allocate_numbers(${schoolId},${amount}::integer) AS start`;return row.start}
 data(body:StaffDirectoryBody){this.validate(body);return {firstName:body.firstName.trim(),lastName:body.lastName.trim(),middleName:body.middleNameMissing?'':body.middleName.trim(),middleNameMissing:body.middleNameMissing,phone:body.phone,staffType:body.staffType,employmentStatus:body.employmentStatus,kind:isTeachingStaffType(body.staffType)?'TEACHER' as const:'STAFF' as const,position:staffTypes[body.staffType],startDate:new Date(body.startDate+'T00:00:00Z'),endDate:body.employmentStatus==='LEFT'?new Date(body.endDate!+'T00:00:00Z'):null,active:body.employmentStatus!=='LEFT'};}
 async subjects(tx:Prisma.TransactionClient,r:AuthRequest,body:StaffDirectoryBody,retained:string[]=[]){await this.staff.subjects(tx,r.actor.schoolId,{kind:isTeachingStaffType(body.staffType)?'TEACHER':'STAFF',subjectIds:body.subjectIds} as Parameters<StaffService['subjects']>[2],retained)}
 async createRows(tx:Prisma.TransactionClient,r:AuthRequest,bodies:StaffDirectoryBody[],importId?:string){
  if(!bodies.length)return [];
  if(importId&&bodies.some(body=>newStaffTypes.includes(body.staffType)))throw new ForbiddenException();
  if(r.actor.role!=='DIRECTOR'&&bodies.some(b=>!ordinaryStaffTypes.includes(b.staffType)))throw new ForbiddenException('Boshqaruv lavozimini faqat direktor belgilaydi.');
  const first=await this.numbers(tx,r.actor.schoolId,bodies.length);
  const data=bodies.map((body,i)=>{const n=first+BigInt(i);return {schoolId:r.actor.schoolId,...this.data(body),employeeNo:'ustoz'+n.toString().padStart(3,'0'),employeeSequence:n,...(importId?{importId}:{})}});
  const created=await tx.staffProfile.createManyAndReturn({data,select:{id:true,employeeNo:true}}),byCode=new Map(created.map(v=>[v.employeeNo,v.id]));
  const assignments=bodies.flatMap((body,i)=>body.subjectIds.map(subjectId=>({schoolId:r.actor.schoolId,staffId:byCode.get(data[i].employeeNo)!,subjectId})));
  if(assignments.length)await tx.staffSubject.createMany({data:assignments});for(let i=0;i<bodies.length;i++){if(bodies[i].birthDate){const staffId=byCode.get(data[i].employeeNo)!;await tx.staffProfileDetails.create({data:{staffId,schoolId:r.actor.schoolId,birthDate:new Date(bodies[i].birthDate!+'T00:00:00Z')}});await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_BIRTHDATE_SET',entityId:staffId,after:{provided:true}})}}return data.map(d=>({id:byCode.get(d.employeeNo)!,employeeNo:d.employeeNo}));
 }
 async homeroomOptions(r:AuthRequest){
  if(r.actor.role!=='DIRECTOR')throw new ForbiddenException();
  const today=new Date(schoolToday()+'T00:00:00Z');
  const items=await this.db.schoolClass.findMany({
   where:{schoolId:r.actor.schoolId,active:true,homeroomTeacherId:null,academicYear:{status:'ACTIVE',startDate:{lte:today},endDate:{gte:today}}},
   orderBy:[{grade:'asc'},{label:'asc'},{id:'asc'}],select:{id:true,code:true},
  });
  return {items};
 }
 validateHomeroomAppointment(b:StaffDirectoryCreate,required:boolean){
  if(required!==!!b.homeroomClassId)throw new SettingsError('Sinfni sinf rahbari uchun tanlang.');
  if(required&&!['ACTIVE','PROBATION'].includes(b.employmentStatus))throw new SettingsError('Sinfga faol yoki sinovdagi xodimni biriktiring.');
 }
 async assignHomeroom(tx:Prisma.TransactionClient,r:AuthRequest,staffId:string,classId:string,reason?:string){
  const today=new Date(schoolToday()+'T00:00:00Z');
  const changed=await tx.schoolClass.updateMany({where:{id:classId,schoolId:r.actor.schoolId,active:true,homeroomTeacherId:null,academicYear:{status:'ACTIVE',startDate:{lte:today},endDate:{gte:today}}},data:{homeroomTeacherId:staffId,version:{increment:1}}});
  if(changed.count!==1)throw new SettingsError('Sinf topilmadi yoki unga rahbar biriktirilgan. Ro‘yxatni yangilang.',409);
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'CLASS_UPDATED',entityId:classId,before:{homeroomTeacherId:null},after:{homeroomTeacherId:staffId},reason});
 }
 create(r:AuthRequest,b:StaffDirectoryCreate){return this.academic.write(r,async tx=>{
  if(r.actor.role!=='DIRECTOR'&&!ordinaryStaffTypes.includes(b.staffType))throw new ForbiddenException('Boshqaruv lavozimini faqat direktor belgilaydi.');
  const sensitive=isSensitiveStaffAppointment(b.staffType);
  if(sensitive&&!b.appointmentReason)throw new SettingsError('Lavozim tayinlash sababini kiriting.');
  this.validateHomeroomAppointment(b,b.staffType==='HOMEROOM');
  this.validate(b);await this.phoneAvailable(tx,r.actor.schoolId,b.phone);await this.subjects(tx,r,b);
  const [created]=await this.createRows(tx,r,[b]),row=await tx.staffProfile.findUniqueOrThrow({where:{id:created.id},select:fields});
  if(b.homeroomClassId)await this.assignHomeroom(tx,r,row.id,b.homeroomClassId,b.appointmentReason);

  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_CREATED',entityId:row.id,after:json(snapshot(row)),...(sensitive?{reason:b.appointmentReason}:{})});return row;
 })}
 update(r:AuthRequest,id:string,b:StaffDirectoryUpdate){return this.academic.write(r,async tx=>{
  const old=await tx.staffProfile.findFirst({where:{id,schoolId:r.actor.schoolId},select:fields});if(!old)throw new NotFoundException();
  const typeChanged=b.staffType!==old.staffType;
  const previousAccount=await tx.user.findFirst({where:{schoolId:r.actor.schoolId,staff:{is:{id}}},select:{id:true,role:true,active:true,securityVersion:true}});
  if(r.actor.role!=='DIRECTOR'&&(typeChanged||previousAccount?.role==='DIRECTOR'))throw new ForbiddenException('Asosiy rolni faqat direktor o‘zgartiradi.');
  if(r.technicalAdmin&&(protectedStaffTypes.includes(old.staffType)||previousAccount&&!await technicalAdminAccountTarget(tx,r,previousAccount.id)))throw new ForbiddenException();
  this.academic.version(old,b.version);
  if(typeChanged&&previousAccount)throw new SettingsError('Faoliyat turi hisob bilan bog‘langan. Hisob huquqlarini Huquqlar bo‘limidan boshqaring.',409);
  const sensitive=typeChanged&&isSensitiveStaffAppointment(b.staffType);
  if(sensitive&&!b.appointmentReason)throw new SettingsError('Lavozim tayinlash sababini kiriting.');
  this.validateHomeroomAppointment(b,typeChanged&&b.staffType==='HOMEROOM');
  if(typeChanged&&(old.staffType==='HOMEROOM'||b.staffType==='HOMEROOM'||(old.kind==='TEACHER'&&!isTeachingStaffType(b.staffType)))&&
   await tx.schoolClass.count({where:{schoolId:r.actor.schoolId,homeroomTeacherId:id,active:true}})){
   throw new SettingsError('Xodim faol sinfga rahbar. Avval Sinflar bo‘limida biriktiruvni o‘zgartiring.',409);
  }
  b.phone=restoreMaskedPhone(b.phone,old.phone);this.validate(b);
  // Unchanged legacy duplicate contacts remain editable; new/changed phones are unique.
  if(old.phone!==b.phone)await this.phoneAvailable(tx,r.actor.schoolId,b.phone,id);
  const retained=old.subjects.map(s=>s.subject.id);await this.subjects(tx,r,b,retained);const data={...this.data(b),...(old.staffType===b.staffType?{position:old.position}:{})};
  await assertTeacherSources(tx,r.actor.schoolId,id,{active:data.active,kind:data.kind,startDate:data.startDate,endDate:data.endDate,subjectIds:b.subjectIds});
  await tx.staffSubject.updateMany({where:{schoolId:r.actor.schoolId,staffId:id,active:true,subjectId:{notIn:b.subjectIds}},data:{active:false,endedAt:new Date()}});
  const added=b.subjectIds.filter(v=>!retained.includes(v));if(added.length)await tx.staffSubject.createMany({data:added.map(subjectId=>({schoolId:r.actor.schoolId,staffId:id,subjectId}))});
  const row=await tx.staffProfile.update({where:{id,schoolId:r.actor.schoolId,version:b.version},data:{...data,version:{increment:1}},select:fields});
  if(b.homeroomClassId)await this.assignHomeroom(tx,r,row.id,b.homeroomClassId,b.appointmentReason);
  if(b.birthDate!==undefined){const detail=await tx.staffProfileDetails.findUnique({where:{staffId:id}});if(b.birthDate||detail?.birthDate){await tx.staffProfileDetails.upsert({where:{staffId:id},create:{staffId:id,schoolId:r.actor.schoolId,birthDate:b.birthDate?new Date(b.birthDate+'T00:00:00Z'):null},update:{birthDate:b.birthDate?new Date(b.birthDate+'T00:00:00Z'):null,version:{increment:1}}});await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_BIRTHDATE_SET',entityId:id,after:{provided:!!b.birthDate}})}}
  if(previousAccount){const current=await tx.user.findUniqueOrThrow({where:{id:previousAccount.id},select:{securityVersion:true,active:true}});if(current.securityVersion!==previousAccount.securityVersion)await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'USER_SECURITY_CHANGED',entityId:previousAccount.id,before:{active:previousAccount.active},after:{active:current.active,version:current.securityVersion,operation:'EMPLOYMENT_POLICY'},reason:'Xodimning ish holati o‘zgardi'})}
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:old.active&&!row.active?'STAFF_ARCHIVED':!old.active&&row.active?'STAFF_RESTORED':'STAFF_UPDATED',entityId:id,before:json(snapshot(old)),after:json({...snapshot(row),...(old.phone!==row.phone?{contactChanged:true}:{})}),...(sensitive?{reason:b.appointmentReason}:!row.active&&old.active?{reason:'Ish holati: ishdan ketgan'}:{})});return row;
 })}
 remove(r:AuthRequest,id:string,b:CatalogDelete){return this.academic.write(r,async tx=>{
  await tx.$queryRaw`SELECT id FROM "StaffProfile" WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId} FOR UPDATE`;
  const old=await tx.staffProfile.findFirst({where:{id,schoolId:r.actor.schoolId},select:fields});if(!old)throw new NotFoundException();this.academic.version(old,b.version);if(old.employeeNo.toUpperCase()!==b.confirmation)throw new AcademicError('DELETE_CONFIRMATION');
  if(await tx.securityEmployeeGrant.count({where:{staffId:id,schoolId:r.actor.schoolId}})||await tx.staffProfileDetails.count({where:{staffId:id,schoolId:r.actor.schoolId}})||await tx.staffPrivateDocument.count({where:{staffId:id,schoolId:r.actor.schoolId}})||await tx.staffPointEvent.count({where:{staffId:id,schoolId:r.actor.schoolId}}))throw new SettingsError('Xodimning profil, huquq yoki hujjat tarixi mavjud. Tarixni saqlash uchun ish holatini o‘zgartiring.',409);
  const [result]=await tx.$queryRaw<{affected:number}[]>`SELECT staff_delete_unused(${id}::uuid,${r.actor.schoolId},${b.version}::integer) AS affected`;
  if(result.affected===-1)throw new SettingsError('Xodimda fan tarixi yoki sinf, reja, jadval, jurnal, imtihon, xabar, kirish akkauntiga bog‘lanish mavjud. Tarixni saqlash uchun holatini o‘zgartiring.',409);
  if(result.affected!==1)throw new AcademicError('STALE',409);
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_DELETED',entityId:id,before:json(snapshot(old)),reason:b.reason});return {id,deleted:true};
 })}
 async export(r:AuthRequest,b:StaffExportBody){
  if(exporting.has(r.actor.id)||exporting.size>=2)throw new SettingsError('Eksport tayyorlanmoqda. Biroz kuting.',429);exporting.add(r.actor.id);
  try{return await this.academic.write(r,async tx=>{
   const rows=await tx.staffProfile.findMany({where:this.where(r.actor.schoolId,b.scope==='ALL'?{}:b),take:10001,orderBy:[{employeeSequence:{sort:'asc',nulls:'last'}},{employeeNo:'asc'},{id:'asc'}],select:fields});
   if(rows.length>10000)throw new SettingsError('Eksportda ko‘pi bilan 10000 xodim bo‘lishi mumkin. Filtrni aniqlashtiring.',413);
   const headers=[...(b.includeContact?['Kod']:[]),'Ism','Familiya','Otasining ismi',...(b.includeContact?['Telefon']:[]),'Turi','Ish boshlash sanasi','Fan kodlari','Holati','Ketgan sanasi'];
   const values=[headers,...rows.map(v=>[...(b.includeContact?[v.employeeNo]:[]),v.firstName,v.lastName,v.middleName||'Mavjud emas',...(b.includeContact?[v.phone?maskedPhone(v.phone):'']:[]),staffTypes[v.staffType as keyof typeof staffTypes],v.startDate.toISOString().slice(0,10),v.subjects.map(x=>x.subject.code).join('; '),staffStates[v.employmentStatus as keyof typeof staffStates],v.endDate?.toISOString().slice(0,10)||''])];
   employeeExportTable(r,'staff',values);
   let bytes:Buffer;
   if(b.format==='CSV'){const mark=securityWatermark();if(mark)values.push(['Maxfiy ichki hujjat',mark]);bytes=Buffer.from('\ufeff'+values.map(row=>row.map(cell=>'"'+(/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(cell)?"'"+cell:cell).replace(/"/g,'""')+'"').join(',')).join('\r\n'));}
   else try{bytes=await zipParts(workbookParts([{name:'Xodimlar',xml:worksheet(values,headers.map(h=>h==='Fan kodlari'?40:24),16*1024*1024)}]))}catch(error){if(error instanceof RangeError)throw new SettingsError('Eksport hajmi katta. Filtrni aniqlashtiring.',413);throw error}
   if(bytes.length>16*1024*1024)throw new SettingsError('Eksport hajmi katta. Filtrni aniqlashtiring.',413);
   await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_EXPORTED',entityId:'staff',after:{count:rows.length,format:b.format,scope:b.scope,includeContact:b.includeContact}});return bytes;
  })}finally{exporting.delete(r.actor.id)}
 }
}
@Controller('staff') @Director()
export class StaffDirectoryController{
 constructor(private readonly service:StaffDirectoryService){}
 @Get('directory') list(@Req()r:AuthRequest,@Query()q:StaffDirectoryQuery){return this.service.list(r,q)}
 @Get('managed/homeroom-options') homeroomOptions(@Req()r:AuthRequest){return this.service.homeroomOptions(r)}
 @Post('managed') create(@Req()r:AuthRequest,@Body()b:StaffDirectoryCreate){return this.service.create(r,b)}
 @Patch(':id/managed') update(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:StaffDirectoryUpdate){return this.service.update(r,id,b)}
 @Delete(':id') remove(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:CatalogDelete){return this.service.remove(r,id,b)}
 @Post('directory/export') async export(@Req()r:AuthRequest,@Body()b:StaffExportBody,@Res()res:Response){const bytes=await this.service.export(r,b);res.type(b.format==='CSV'?'text/csv; charset=utf-8':XLSX_MIME).setHeader('Content-Disposition','attachment; filename="xodimlar.'+(b.format==='CSV'?'csv':'xlsx')+'"');res.send(bytes)}
}
