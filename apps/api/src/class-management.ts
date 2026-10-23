import {Body,Controller,Delete,Get,Injectable,Param,ParseUUIDPipe,Patch,Post,Query,Req,NotFoundException} from '@nestjs/common';
import {ClassShift,Prisma} from '@prisma/client';
import {Transform,Type} from 'class-transformer';
import {IsBoolean,IsEnum,IsIn,IsInt,IsOptional,IsString,IsUUID,Matches,Max,Min} from 'class-validator';
import {AcademicService,AcademicError,CatalogDelete} from './academic';
import {audit} from './audit';
import {AuthRequest,Director} from './security';
import {SettingsError} from './settings-rules';
import {dateOnly,enrollmentPeak,nextDate,schoolToday} from './student-rules';
export const classFields={id:true,academicYearId:true,code:true,grade:true,label:true,shift:true,capacity:true,mainRoomId:true,homeroomTeacherId:true,language:true,active:true,version:true} as const;
export function nextClassLabel(used:Set<string>){
 for(let n=1;n<=18278;n++){let value=n,label='';while(value){value--;label=String.fromCharCode(65+value%26)+label;value=Math.floor(value/26)}if(!used.has(label))return label}
 throw new SettingsError('Bu bosqichda bo‘sh sinf belgisi qolmadi.',409);
}
class GradeQuery{@Type(()=>Number) @IsInt() @Min(1) @Max(11) grade!:number}
class ManagedClassBody{
 @IsInt() @Min(1) @Max(11) grade!:number;
 @IsOptional() @Transform(({value})=>typeof value==='string'?value.trim().toUpperCase():value) @IsString() @Matches(/^[A-Z]{1,3}$/) label?:string;
 @IsEnum(ClassShift) shift:ClassShift='FULL_DAY';
 @IsInt() @Min(1) @Max(500) capacity=24;
 @IsOptional() @IsUUID() mainRoomId?:string|null;
 @IsOptional() @IsUUID() homeroomTeacherId?:string|null;
 @IsIn(['UZ','RU','EN','FOREIGN']) language='UZ';
 @IsBoolean() active=true;
}
class ManagedClassUpdate extends ManagedClassBody{@IsInt() @Min(0) version!:number}
@Injectable()
export class ClassManagementService{
 constructor(private readonly academic:AcademicService){}
 async activeYear(tx:Prisma.TransactionClient,r:AuthRequest){const year=await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,status:'ACTIVE'}});if(!year)throw new SettingsError('Avval maktab sozlamalarida faol o‘quv yilini belgilang.',409);return year}
 async references(tx:Prisma.TransactionClient,r:AuthRequest,body:{mainRoomId?:string|null;homeroomTeacherId?:string|null},oldTeacher?:string|null){
  if(body.mainRoomId&&!await tx.room.findFirst({where:{id:body.mainRoomId,schoolId:r.actor.schoolId,active:true},select:{id:true}}))throw new SettingsError('Faol xona topilmadi.');
  if(body.homeroomTeacherId&&body.homeroomTeacherId!==oldTeacher&&!await tx.staffProfile.findFirst({where:{id:body.homeroomTeacherId,schoolId:r.actor.schoolId,active:true,kind:'TEACHER'},select:{id:true}}))throw new SettingsError('Faol o‘qituvchi topilmadi.');
 }
 next(r:AuthRequest,grade:number){return this.academic.write(r,async tx=>{const year=await this.activeYear(tx,r),classes=await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id,grade},select:{label:true}});const label=nextClassLabel(new Set(classes.map(c=>c.label.toUpperCase())));return {academicYearId:year.id,yearName:year.name,label,code:String(grade)+label}})}
 create(r:AuthRequest,body:ManagedClassBody){return this.academic.write(r,async tx=>{
  const year=await this.activeYear(tx,r);await this.references(tx,r,body);
  const used=await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id,grade:body.grade},select:{label:true}});
  const label=body.label??nextClassLabel(new Set(used.map(c=>c.label.toUpperCase())));
  if(used.some(c=>c.label.toUpperCase()===label))throw new AcademicError('DUPLICATE',409);
  return this.academic.record(tx,r,'CLASS_CREATED',await tx.schoolClass.create({data:{...body,label,code:String(body.grade)+label,academicYearId:year.id,schoolId:r.actor.schoolId},select:classFields}));
 })}
 update(r:AuthRequest,id:string,body:ManagedClassUpdate){return this.academic.write(r,async tx=>{
  const old=await tx.schoolClass.findFirst({where:{id,schoolId:r.actor.schoolId},select:classFields});if(!old)throw new NotFoundException();this.academic.version(old,body.version);
  const year=await this.academic.year(tx,r.actor.schoolId,old.academicYearId);this.academic.editable(year.status);
  await this.references(tx,r,body,old.homeroomTeacherId);
  const label=body.label??old.label;
  const today=dateOnly(schoolToday());
  // Archiving preserves enrollment history; teaching plans must first be ended.
  if(!body.active&&await tx.classTeachingPlan.count({where:{schoolId:r.actor.schoolId,classId:id,endDate:{gt:today},NOT:{startDate:{equals:tx.classTeachingPlan.fields.endDate}}}}))throw new AcademicError('TEACHING_IN_USE',409);
  if(await enrollmentPeak(tx,id,today,nextDate(year.endDate))>body.capacity)throw new AcademicError('CLASS_IN_USE',409);
  const {version,...data}=body;
  return this.academic.record(tx,r,'CLASS_UPDATED',await tx.schoolClass.update({where:{id},data:{...data,label,code:body.grade===old.grade&&label===old.label?old.code:String(body.grade)+label,mainRoomId:body.mainRoomId??null,homeroomTeacherId:body.homeroomTeacherId??null,version:{increment:1}},select:classFields}),old);
 })}
 remove(r:AuthRequest,id:string,body:CatalogDelete){return this.academic.write(r,async tx=>{
  await tx.$queryRaw`SELECT id FROM "SchoolClass" WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId} FOR UPDATE`;
  const old=await tx.schoolClass.findFirst({where:{id,schoolId:r.actor.schoolId},select:classFields});if(!old)throw new NotFoundException();
  this.academic.version(old,body.version);
  if(body.confirmation!==old.code.toUpperCase())throw new AcademicError('DELETE_CONFIRMATION');
  const year=await this.academic.year(tx,r.actor.schoolId,old.academicYearId);this.academic.editable(year.status);
  // Any enrollment, including past or future enrollment, must retain its class.
  if(await tx.classEnrollment.count({where:{classId:id,schoolId:r.actor.schoolId}}))throw new AcademicError('DELETE_IN_USE',409);
  // A narrow database function retains all foreign-key guards; no history is detached.
  const [result]=await tx.$queryRaw<{affected:number}[]>`SELECT settings_delete_class(${id}::uuid,${r.actor.schoolId},${body.version}::integer) AS affected`;
  if(result.affected===-1)throw new AcademicError('DELETE_IN_USE',409);
  if(result.affected!==1)throw new AcademicError('STALE',409);
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'CLASS_DELETED',entityId:id,before:JSON.parse(JSON.stringify(old)),reason:body.reason});
  return {id,deleted:true};
 })}
}
@Controller('academic/classes') @Director()
export class ClassManagementController{
 constructor(private readonly service:ClassManagementService){}
 @Get('next-label') next(@Req()r:AuthRequest,@Query()q:GradeQuery){return this.service.next(r,q.grade)}
 @Post('managed') create(@Req()r:AuthRequest,@Body()b:ManagedClassBody){return this.service.create(r,b)}
 @Patch(':id/managed') update(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:ManagedClassUpdate){return this.service.update(r,id,b)}
 @Delete(':id') remove(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:CatalogDelete){return this.service.remove(r,id,b)}
}
