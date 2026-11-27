import {hasEmployeeGrant,employeeReferenceRead} from "./delegated-access";
import {requestModule,requestAction} from "./security-catalog";
import {securityExportPath} from "./security-enforcement";
import {sessionIdleMs} from './security-policy';
import {normalizeLevelBudgets} from './level-budget';
import {calendarStatus,SettingsError} from './settings-rules';
import {Body, Controller, Delete, Get, HttpException, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req} from '@nestjs/common';
import {AcademicYearStatus, ClassShift, Prisma, RoomType, TermStatus} from '@prisma/client';
import {Transform, Type} from 'class-transformer';
import {IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength} from 'class-validator';
import {Database} from './database';
import {audit} from './audit';
import {scheduleDbError} from './schedule-rules';
import {AuthRequest, Director} from './security';
import {dateOnly,enrollmentPeak,nextDate,schoolToday} from './student-rules';

const messages = {
  DATE_RANGE: 'Boshlanish sanasi tugash sanasidan keyin bo‘lmasin.',
  YEAR_READONLY: 'Yopilgan yoki arxivlangan o‘quv yilini tahrirlash mumkin emas.',
  YEAR_TRANSITION: 'Faol yilni avval yoping. Yopilgan yilni qayta ochish hozircha mavjud emas.',
  ACTIVE_YEAR_EXISTS: 'Boshqa faol o‘quv yili mavjud. Avval uni yoping.',
  TERM_OUTSIDE: 'Chorak sanalari o‘quv yili chegaralarida bo‘lishi kerak.',
  TERM_OVERLAP: 'Chorak sanalari boshqa chorak bilan ustma-ust tushmoqda.',
  TERM_READONLY: 'Yopilgan chorakni tahrirlash yoki qayta ochish mumkin emas.',
  TERM_OPEN: 'Chorakni ochish uchun yil faol bo‘lsin va oldingi ochiq chorak yopilsin.',
  CLOSE_TERMS: 'O‘quv yilini yopishdan oldin barcha choraklarni yoping.',
  ROOM_UNSUITABLE: 'Xona faol bo‘lishi va sig‘imi sinf sig‘imidan kam bo‘lmasligi kerak.',
  ROOM_IN_USE: 'Bu xona faol sinf yoki guruhga biriktirilgan. Avval biriktirishni yoki sinf sig‘imini o‘zgartiring.',
  CLASS_IN_USE: 'Sinfda o‘quvchilar bor. Avval ularni o‘tkazing; sig‘im o‘quvchilar sonidan kam bo‘lmasin.',
  YEAR_ENROLLMENTS: 'O‘quv yili sanalari o‘quvchilarning saqlangan sinf tarixini qamrab olishi kerak.',
  DUPLICATE: 'Shu nom, kod yoki tartibdagi yozuv mavjud. Boshqa qiymat tanlang.',
  STALE: 'Yozuv boshqa oynada o‘zgargan. Yangilab, qayta tahrirlang.',
  REFERENCE: 'Tanlangan o‘quv yili yoki xona topilmadi.',
  DELETE_IN_USE: 'Yozuv boshqa ma’lumotga biriktirilgan. Uni o‘chirish mumkin emas; tarixni saqlash uchun arxiv holatidan foydalaning.',
  DELETE_CONFIRMATION: 'O‘chirishni tasdiqlash uchun yozuvning to‘g‘ri kodini kiriting.',
  TEACHING_IN_USE: 'Bog‘langan fan rejasi, guruh o‘qituvchisi yoki tarix bor. Avval rejani yakunlang va tegishli guruhni arxivlang; sanalar tarixga mos bo‘lsin.',
} as const;
export class AcademicError extends HttpException {
  constructor(readonly code: keyof typeof messages, status = 400) {super({code, message: messages[code]}, status);}
}
const Trim = () => Transform(({value}) => typeof value === 'string' ? value.trim() : value);
const Code = () => Transform(({value}) => typeof value === 'string' ? value.trim().toUpperCase() : value);
class ListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
class CatalogQuery extends ListQuery { @IsOptional() @IsIn(['true','false']) active?: string; }
class ClassQuery extends CatalogQuery { @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(11) grade?:number; @IsOptional() @IsEnum(ClassShift) shift?:ClassShift; @IsOptional() @IsUUID() yearId?: string; }
class YearQuery extends ListQuery { @IsOptional() @IsEnum(AcademicYearStatus) status?: AcademicYearStatus; }
class YearBody {
  @Trim() @IsString() @MinLength(1) @MaxLength(100) name!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) startDate!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) endDate!: string;
}
class YearUpdate extends YearBody {
  @IsEnum(AcademicYearStatus) status!: AcademicYearStatus;
  @IsInt() @Min(0) version!: number;
}
class TermBody extends YearBody { @IsInt() @Min(1) @Max(4) order!: number; }
class TermUpdate extends TermBody {
  @IsEnum(TermStatus) status!: TermStatus;
  @IsInt() @Min(0) version!: number;
}
class SubjectBody {
  @Code() @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/) code!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) name!: string;
}
class SubjectUpdate extends SubjectBody {
  @IsOptional() @IsBoolean() graded?:boolean;
  @IsBoolean() active!: boolean;
  @IsInt() @Min(0) version!: number;
}
class RoomBody extends SubjectBody {
  @IsInt() @Min(1) @Max(5000) capacity!: number;
  @IsEnum(RoomType) type!: RoomType;
}
class RoomUpdate extends RoomBody {
  @IsBoolean() active!: boolean;
  @IsInt() @Min(0) version!: number;
}
export class CatalogDelete {
  @IsInt() @Min(0) version!: number;
  @Code() @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/) confirmation!: string;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
class ClassFields {
  @Code() @IsString() @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/) code!: string;
  @IsInt() @Min(1) @Max(11) grade!: number;
  @Code() @IsString() @Matches(/^[\p{L}\p{N}-]{1,20}$/u) label!: string;
  @IsEnum(ClassShift) shift!: ClassShift;
  @IsInt() @Min(1) @Max(500) capacity!: number;
  @IsOptional() @IsUUID() mainRoomId?: string | null;
}
class ClassBody extends ClassFields { @IsUUID() academicYearId!: string; }
class ClassUpdate extends ClassFields {
  @IsBoolean() active!: boolean;
  @IsInt() @Min(0) version!: number;
}
const yearSelect = {id:true, name:true, startDate:true, endDate:true, status:true, version:true} as const;
const termSelect = {...yearSelect, academicYearId:true, order:true, autoCalendar:true} as const;
const subjectSelect = {id:true, code:true, name:true, active:true, version:true,graded:true} as const;
const roomSelect = {id:true,code:true,name:true,active:true,version:true,capacity:true,type:true} as const;
const classSelect = {id:true, academicYearId:true, code:true, grade:true, label:true, shift:true, capacity:true, mainRoomId:true, active:true, version:true} as const;
const classListSelect = {id:true, academicYearId:true, code:true, grade:true, label:true, shift:true, capacity:true, mainRoomId:true, homeroomTeacherId:true, language:true, homeroomTeacher:{select:{id:true,employeeNo:true,lastName:true,firstName:true,middleName:true}}, active:true, version:true} as const;
function range(body: YearBody) {
  if (body.startDate > body.endDate) throw new AcademicError('DATE_RANGE');
  return {name:body.name, startDate:new Date(`${body.startDate}T00:00:00Z`), endDate:new Date(`${body.endDate}T00:00:00Z`)};
}
function pagination(query: ListQuery) {return {take:query.limit+1, ...(query.cursor ? {cursor:{id:query.cursor},skip:1} : {}), orderBy:[{createdAt:'desc' as const},{id:'desc' as const}]};}
function page<T extends {id:string}>(rows:T[], limit:number, total:number) {return {items:rows.slice(0,limit), nextCursor:rows.length>limit ? rows[limit-1].id : null, total};}
function json(value: unknown): Prisma.InputJsonValue {return JSON.parse(JSON.stringify(value));}

@Injectable()
export class AcademicService {
  constructor(private readonly db:Database) {}
  async write<T>(req:AuthRequest, work:(tx:Prisma.TransactionClient)=>Promise<T>,timeout:10000|30000=10000):Promise<T> {
    try {
      return await this.db.$transaction(async tx=>{
        // Lock identity and session before rechecking revocation, then serialize school configuration writes.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${req.actor.id}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "Session" WHERE "id"=${req.sessionId}::uuid FOR UPDATE`;
        const actor=await tx.user.findUnique({where:{id:req.actor.id},select:{active:true,role:true,schoolId:true,securityVersion:true}});
        const session=await tx.session.findUnique({where:{id:req.sessionId}}); const now=new Date();
        if (!actor?.active || (actor.role!=='DIRECTOR'&&!(req.technicalAdmin&&/^\/api\/(?:academic\/classes|groups)(?:\/|$)/.test(req.path))&&!employeeReferenceRead(req)&&!hasEmployeeGrant(req,requestModule(req.path.replace(/^\/api/,''))!,requestAction(req.path.replace(/^\/api/,''),req.method,req.body,securityExportPath(req.path,req.query)))) || actor.schoolId!==req.actor.schoolId || actor.securityVersion!==req.actor.securityVersion || !session || session.userId!==req.actor.id || session.securityVersion!==actor.securityVersion || session.expiresAt<=now || now.getTime()-session.lastSeenAt.getTime()>=await sessionIdleMs(tx,req.actor)) throw new HttpException('Forbidden',403);
        await tx.$queryRaw`SELECT "id" FROM "School" WHERE "id"=${req.actor.schoolId} FOR UPDATE`;
        await normalizeLevelBudgets(tx,req);
        const result=await work(tx);
        await normalizeLevelBudgets(tx,req);
        return result;
      },{maxWait:5000,timeout});
    } catch(error) {
      const scheduleError=scheduleDbError(error);if(scheduleError)throw scheduleError;
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if(JSON.stringify(error.meta||{}).includes('Room has active group'))throw new AcademicError('ROOM_IN_USE',409);
        if (error.code==='P2002') throw new AcademicError('DUPLICATE',409);
        if (error.code==='P2003') throw new AcademicError('REFERENCE');
        if (error.code==='P2034') throw new AcademicError('STALE',409);
      }
      throw error;
    }
  }
  async record<T extends {id:string}>(tx:Prisma.TransactionClient, req:AuthRequest, action:string, result:T, before?:unknown):Promise<T> {
    await audit(tx,{actorId:req.actor.id,actorName:req.actor.name,actorRole:req.actor.role,action,entityId:result.id,...(before ? {before:json(before)} : {}),after:json(result)});
    return result;
  }
  async validateSubjectAvailability(tx:Prisma.TransactionClient,req:AuthRequest,id:string,active:boolean){
    if(!active&&(await tx.classTeachingPlan.count({where:{schoolId:req.actor.schoolId,subjectId:id,endDate:{gt:dateOnly(schoolToday())},NOT:{startDate:{equals:tx.classTeachingPlan.fields.endDate}}}})||await tx.groupTeacherAssignment.count({where:{schoolId:req.actor.schoolId,group:{active:true,scheme:{subjectId:id}},endDate:{gt:dateOnly(schoolToday())},NOT:{startDate:{equals:tx.groupTeacherAssignment.fields.endDate}}}})))throw new AcademicError('TEACHING_IN_USE',409);
  }
  deleteCatalog(req:AuthRequest, kind:'subject'|'room', id:string, body:CatalogDelete) {
    return this.write(req,async tx=>{
      // Also lock the catalog row: its recorded snapshot and reference check must belong to this deletion.
      if(kind==='subject') await tx.$queryRaw`SELECT "id" FROM "Subject" WHERE "id"=${id}::uuid AND "schoolId"=${req.actor.schoolId} FOR UPDATE`;
      else await tx.$queryRaw`SELECT "id" FROM "Room" WHERE "id"=${id}::uuid AND "schoolId"=${req.actor.schoolId} FOR UPDATE`;
      const where={id,schoolId:req.actor.schoolId};
      const old=kind==='subject'?await tx.subject.findFirst({where,select:subjectSelect}):await tx.room.findFirst({where,select:roomSelect});
      if(!old)throw new NotFoundException();
      this.version(old,body.version);
      if(body.confirmation!==old.code.toUpperCase())throw new AcademicError('DELETE_CONFIRMATION');
      // Historical and archived classes count too; no reference is detached or deleted implicitly.
      if(kind==='room'&&await tx.schoolClass.count({where:{schoolId:req.actor.schoolId,mainRoomId:id}}))throw new AcademicError('DELETE_IN_USE',409);
      try {
        if(kind==='subject')await tx.subject.delete({where:{...where,version:body.version}});
        else await tx.room.delete({where:{...where,version:body.version}});
      } catch(error) {
        if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2003')throw new AcademicError('DELETE_IN_USE',409);
        if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2025')throw new AcademicError('STALE',409);
        throw error;
      }
      await audit(tx,{actorId:req.actor.id,actorName:req.actor.name,actorRole:req.actor.role,action:kind==='subject'?'SUBJECT_DELETED':'ROOM_DELETED',entityId:old.id,before:json(old),reason:body.reason});
      return {id:old.id,deleted:true};
    });
  }
  async year(tx:Prisma.TransactionClient, schoolId:string, id:string) {
    const year=await tx.academicYear.findFirst({where:{id,schoolId},select:yearSelect});
    if(!year) throw new NotFoundException(); return year;
  }
  editable(status:AcademicYearStatus) {if(status==='CLOSED'||status==='ARCHIVED')throw new AcademicError('YEAR_READONLY',409);}
  version(old:{version:number}, requested:number) {if(old.version!==requested)throw new AcademicError('STALE',409);}
  async termDates(tx:Prisma.TransactionClient, year:Awaited<ReturnType<AcademicService['year']>>, dates:ReturnType<typeof range>, id?:string) {
    if(dates.startDate<year.startDate||dates.endDate>year.endDate)throw new AcademicError('TERM_OUTSIDE');
    if(await tx.term.count({where:{academicYearId:year.id,...(id?{id:{not:id}}:{}),startDate:{lte:dates.endDate},endDate:{gte:dates.startDate}}}))throw new AcademicError('TERM_OVERLAP',409);
  }
  async room(tx:Prisma.TransactionClient, schoolId:string, id:string|null|undefined, capacity:number) {
    if(!id)return;
    const room=await tx.room.findFirst({where:{id,schoolId},select:{active:true,capacity:true}});
    if(!room)throw new AcademicError('REFERENCE');
    if(!room.active||room.capacity<capacity)throw new AcademicError('ROOM_UNSUITABLE');
  }
}

@Controller('academic')
@Director()
export class AcademicController {
  constructor(private readonly db:Database, private readonly service:AcademicService) {}
  @Get('summary')
  async summary(@Req() req:AuthRequest) {
    const year=await this.db.academicYear.findFirst({where:{schoolId:req.actor.schoolId,status:'ACTIVE'},select:yearSelect});
    const [classes,subjects,rooms]=await Promise.all([this.db.schoolClass.count({where:{schoolId:req.actor.schoolId,active:true,...(year?{academicYearId:year.id}:{academicYearId:'00000000-0000-0000-0000-000000000000'})}}),this.db.subject.count({where:{schoolId:req.actor.schoolId,active:true}}),this.db.room.count({where:{schoolId:req.actor.schoolId,active:true}})]);
    return {year,classes,subjects,rooms};
  }
  @Get('years')
  async years(@Req() req:AuthRequest,@Query() query:YearQuery) {
    const where:Prisma.AcademicYearWhereInput={schoolId:req.actor.schoolId,...(query.status?{status:query.status}:{}),...(query.q?{name:{contains:query.q,mode:'insensitive'}}:{})};
    const [rows,total]=await this.db.$transaction([this.db.academicYear.findMany({where,...pagination(query),select:yearSelect}),this.db.academicYear.count({where})]);return page(rows,query.limit,total);
  }
  @Post('years')
  createYear(@Req() req:AuthRequest,@Body() body:YearBody) {return this.service.write(req,async tx=>{const d=range(body);if(d.startDate>=d.endDate)throw new AcademicError('DATE_RANGE');if(await tx.academicYear.count({where:{schoolId:req.actor.schoolId,startDate:{lte:d.endDate},endDate:{gte:d.startDate}}}))throw new SettingsError('O‘quv yillari sanalari kesishmasligi kerak.',409);return this.service.record(tx,req,'ACADEMIC_YEAR_CREATED',await tx.academicYear.create({data:{schoolId:req.actor.schoolId,...d},select:yearSelect}));});}
  @Patch('years/:id')
  updateYear(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:YearUpdate) {
    return this.service.write(req,async tx=>{
      const old=await this.service.year(tx,req.actor.schoolId,id);this.service.version(old,body.version);const dates=range(body);
      if(dates.startDate>=dates.endDate)throw new AcademicError('DATE_RANGE');
      if((dates.startDate.getTime()!==old.startDate.getTime()||dates.endDate.getTime()!==old.endDate.getTime())&&await tx.academicYear.count({where:{schoolId:req.actor.schoolId,id:{not:id},startDate:{lte:dates.endDate},endDate:{gte:dates.startDate}}}))throw new SettingsError('O‘quv yillari sanalari kesishmoqda.',409);
      if(old.status==='ARCHIVED'||(old.status==='CLOSED'&&(body.status!=='ARCHIVED'||body.name!==old.name||dates.startDate.getTime()!==old.startDate.getTime()||dates.endDate.getTime()!==old.endDate.getTime())))throw new AcademicError('YEAR_READONLY',409);
      if(old.status==='ACTIVE'&&['DRAFT','ARCHIVED'].includes(body.status))throw new AcademicError('YEAR_TRANSITION',409);
      if(body.status==='ACTIVE'&&await tx.academicYear.count({where:{schoolId:req.actor.schoolId,id:{not:id},status:'ACTIVE'}}))throw new AcademicError('ACTIVE_YEAR_EXISTS',409);
      if(await tx.term.count({where:{academicYearId:id,OR:[{startDate:{lt:dates.startDate}},{endDate:{gt:dates.endDate}}]}}))throw new AcademicError('TERM_OUTSIDE');
      if(await tx.classEnrollment.count({where:{schoolClass:{academicYearId:id},OR:[{startDate:{lt:dates.startDate}},{endDate:{gt:nextDate(dates.endDate)}}]}}))throw new AcademicError('YEAR_ENROLLMENTS',409);
      const teachingOutside={OR:[{startDate:{lt:dates.startDate}},{endDate:{gt:nextDate(dates.endDate)}}]};
      if(await tx.groupScheme.count({where:{schoolId:req.actor.schoolId,academicYearId:id,...teachingOutside}})||await tx.classTeachingPlan.count({where:{schoolId:req.actor.schoolId,schoolClass:{academicYearId:id},...teachingOutside}}))throw new AcademicError('TEACHING_IN_USE',409);
      if(['CLOSED','ARCHIVED'].includes(body.status)&&(await tx.classTeachingPlan.count({where:{schoolId:req.actor.schoolId,schoolClass:{academicYearId:id},endDate:{gt:dateOnly(schoolToday())},NOT:{startDate:{equals:tx.classTeachingPlan.fields.endDate}}}})||await tx.groupTeacherAssignment.count({where:{schoolId:req.actor.schoolId,group:{active:true,scheme:{academicYearId:id}},endDate:{gt:dateOnly(schoolToday())},NOT:{startDate:{equals:tx.groupTeacherAssignment.fields.endDate}}}})))throw new AcademicError('TEACHING_IN_USE',409);
      if(body.status==='CLOSED'&&await tx.term.count({where:{academicYearId:id,status:{not:'CLOSED'}}}))throw new AcademicError('CLOSE_TERMS',409);
      return this.service.record(tx,req,'ACADEMIC_YEAR_UPDATED',await tx.academicYear.update({where:{id},data:{...dates,status:body.status,version:{increment:1}},select:yearSelect}),old);
    });
  }
  @Get('years/:id/terms')
  async terms(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string) {await this.service.year(this.db,req.actor.schoolId,id);return {items:await this.db.term.findMany({where:{schoolId:req.actor.schoolId,academicYearId:id},orderBy:{order:'asc'},select:termSelect})};}
  @Post('years/:id/terms')
  createTerm(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:TermBody) {
    return this.service.write(req,async tx=>{const year=await this.service.year(tx,req.actor.schoolId,id);this.service.editable(year.status);const dates=range(body);await this.service.termDates(tx,year,dates);return this.service.record(tx,req,'TERM_CREATED',await tx.term.create({data:{...dates,order:body.order,academicYearId:id,schoolId:req.actor.schoolId},select:termSelect}));});
  }
  @Patch('terms/:id')
  updateTerm(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:TermUpdate) {
    return this.service.write(req,async tx=>{
      const old=await tx.term.findFirst({where:{id,schoolId:req.actor.schoolId},select:termSelect});if(!old)throw new NotFoundException();this.service.version(old,body.version);
      const year=await this.service.year(tx,req.actor.schoolId,old.academicYearId);this.service.editable(year.status);if(old.status==='CLOSED'||old.autoCalendar&&calendarStatus(old,schoolToday())==='ENDED')throw new AcademicError('TERM_READONLY',409);
      if(await tx.journalLesson.count({where:{schoolId:req.actor.schoolId,termId:id}})) {
        // Academic settings cannot bypass the journal's formula/freeze/reopen workflow or move dated lessons between terms.
        if(body.status!==old.status||body.startDate!==old.startDate.toISOString().slice(0,10)||body.endDate!==old.endDate.toISOString().slice(0,10))throw new HttpException('Jurnal mavjud chorakni elektron jurnal orqali boshqaring.',409);
      }
      const dates=range(body);await this.service.termDates(tx,year,dates,id);
      if(body.status==='OPEN'&&(year.status!=='ACTIVE'||await tx.term.count({where:{academicYearId:year.id,id:{not:id},status:'OPEN'}})))throw new AcademicError('TERM_OPEN',409);
      return this.service.record(tx,req,'TERM_UPDATED',await tx.term.update({where:{id},data:{...dates,order:body.order,status:body.status,version:{increment:1}},select:termSelect}),old);
    });
  }
  @Get('subjects')
  async subjects(@Req() req:AuthRequest,@Query() query:CatalogQuery) {
    const where:Prisma.SubjectWhereInput={schoolId:req.actor.schoolId,...(query.active?{active:query.active==='true'}:{}),...(query.q?{OR:[{name:{contains:query.q,mode:'insensitive'}},{code:{contains:query.q,mode:'insensitive'}}]}:{})};
    const [rows,total]=await this.db.$transaction([this.db.subject.findMany({where,...pagination(query),select:subjectSelect}),this.db.subject.count({where})]);return page(rows,query.limit,total);
  }
  @Post('subjects')
  createSubject(@Req() req:AuthRequest,@Body() body:SubjectBody) {return this.service.write(req,async tx=>this.service.record(tx,req,'SUBJECT_CREATED',await tx.subject.create({data:{schoolId:req.actor.schoolId,code:body.code,name:body.name},select:subjectSelect})));}
  @Patch('subjects/:id')
  updateSubject(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:SubjectUpdate) {
    return this.service.write(req,async tx=>{const old=await tx.subject.findFirst({where:{id,schoolId:req.actor.schoolId},select:subjectSelect});if(!old)throw new NotFoundException();this.service.version(old,body.version);if(body.code!==old.code.toUpperCase())throw new HttpException('Kod o‘zgartirilmaydi.',409);if(!body.active&&(await tx.classTeachingPlan.count({where:{schoolId:req.actor.schoolId,subjectId:id,endDate:{gt:dateOnly(schoolToday())},NOT:{startDate:{equals:tx.classTeachingPlan.fields.endDate}}}})||await tx.groupTeacherAssignment.count({where:{schoolId:req.actor.schoolId,group:{active:true,scheme:{subjectId:id}},endDate:{gt:dateOnly(schoolToday())},NOT:{startDate:{equals:tx.groupTeacherAssignment.fields.endDate}}}})))throw new AcademicError('TEACHING_IN_USE',409);return this.service.record(tx,req,'SUBJECT_UPDATED',await tx.subject.update({where:{id},data:{name:body.name,active:body.active,...(body.graded!==undefined?{graded:body.graded}:{}),version:{increment:1}},select:subjectSelect}),old);});
  }
  @Delete('subjects/:id')
  deleteSubject(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:CatalogDelete) {return this.service.deleteCatalog(req,'subject',id,body);}
  @Get('rooms')
  async rooms(@Req() req:AuthRequest,@Query() query:CatalogQuery) {
    const where:Prisma.RoomWhereInput={schoolId:req.actor.schoolId,...(query.active?{active:query.active==='true'}:{}),...(query.q?{OR:[{name:{contains:query.q,mode:'insensitive'}},{code:{contains:query.q,mode:'insensitive'}}]}:{})};
    const [rows,total]=await this.db.$transaction([this.db.room.findMany({where,...pagination(query),select:roomSelect}),this.db.room.count({where})]);return page(rows,query.limit,total);
  }
  @Post('rooms')
  createRoom(@Req() req:AuthRequest,@Body() body:RoomBody) {return this.service.write(req,async tx=>this.service.record(tx,req,'ROOM_CREATED',await tx.room.create({data:{schoolId:req.actor.schoolId,code:body.code,name:body.name,capacity:body.capacity,type:body.type},select:roomSelect})));}
  @Patch('rooms/:id')
  updateRoom(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:RoomUpdate) {
    return this.service.write(req,async tx=>{
      const old=await tx.room.findFirst({where:{id,schoolId:req.actor.schoolId},select:roomSelect});if(!old)throw new NotFoundException();this.service.version(old,body.version);if(body.code!==old.code.toUpperCase())throw new HttpException('Kod o‘zgartirilmaydi.',409);
      if(await tx.schoolClass.count({where:{mainRoomId:id,active:true,academicYear:{status:{in:['DRAFT','ACTIVE']}},...(!body.active?{}:{capacity:{gt:body.capacity}})}}))throw new AcademicError('ROOM_IN_USE',409);
      return this.service.record(tx,req,'ROOM_UPDATED',await tx.room.update({where:{id},data:{name:body.name,capacity:body.capacity,type:body.type,active:body.active,version:{increment:1}},select:roomSelect}),old);
    });
  }
  @Delete('rooms/:id')
  deleteRoom(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:CatalogDelete) {return this.service.deleteCatalog(req,'room',id,body);}
  @Get('classes')
  async classes(@Req() req:AuthRequest,@Query() query:ClassQuery) {
    const where:Prisma.SchoolClassWhereInput={schoolId:req.actor.schoolId,...(query.grade?{grade:query.grade}:{}),...(query.shift?{shift:query.shift}:{}),...(query.yearId?{academicYearId:query.yearId}:{}),...(query.active?{active:query.active==='true'}:{}),...(query.q?{OR:[{label:{contains:query.q,mode:'insensitive'}},{code:{contains:query.q,mode:'insensitive'}},{homeroomTeacher:{OR:['lastName','firstName','middleName'].map(key=>({[key]:{contains:query.q,mode:'insensitive'}}))}}]}:{})};
    const [rows,total]=await this.db.$transaction(async tx=>{
      // A cursor must belong to this school's filtered list, even when its ID is known.
      if(query.cursor&&!await tx.schoolClass.findFirst({where:{...where,id:query.cursor},select:{id:true}}))throw new NotFoundException();
      return Promise.all([tx.schoolClass.findMany({where,take:query.limit+1,...(query.cursor?{cursor:{id:query.cursor},skip:1}:{}),orderBy:[{grade:'asc'},{label:'asc'},{id:'asc'}],select:classListSelect}),tx.schoolClass.count({where})]);
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
    const today=dateOnly(schoolToday()),counts=rows.length?await this.db.classEnrollment.groupBy({by:['classId'],where:{schoolId:req.actor.schoolId,classId:{in:rows.map(row=>row.id)},startDate:{lte:today},endDate:{gt:today}},_count:{_all:true}}):[];
    return page(rows.map(row=>({...row,studentCount:counts.find(c=>c.classId===row.id)?._count._all??0})),query.limit,total);
  }
  @Post('classes')
  createClass(@Req() req:AuthRequest,@Body() body:ClassBody) {
    return this.service.write(req,async tx=>{const year=await this.service.year(tx,req.actor.schoolId,body.academicYearId);this.service.editable(year.status);await this.service.room(tx,req.actor.schoolId,body.mainRoomId,body.capacity);return this.service.record(tx,req,'CLASS_CREATED',await tx.schoolClass.create({data:{schoolId:req.actor.schoolId,academicYearId:year.id,code:body.code,grade:body.grade,label:body.label,shift:body.shift,capacity:body.capacity,mainRoomId:body.mainRoomId??null},select:classSelect}));});
  }
  @Patch('classes/:id')
  updateClass(@Req() req:AuthRequest,@Param('id',new ParseUUIDPipe()) id:string,@Body() body:ClassUpdate) {
    return this.service.write(req,async tx=>{const old=await tx.schoolClass.findFirst({where:{id,schoolId:req.actor.schoolId},select:classSelect});if(!old)throw new NotFoundException();this.service.version(old,body.version);const year=await this.service.year(tx,req.actor.schoolId,old.academicYearId);this.service.editable(year.status);await this.service.room(tx,req.actor.schoolId,body.mainRoomId,body.capacity);const today=dateOnly(schoolToday());if(!body.active&&await tx.classTeachingPlan.count({where:{schoolId:req.actor.schoolId,classId:id,endDate:{gt:today},NOT:{startDate:{equals:tx.classTeachingPlan.fields.endDate}}}}))throw new AcademicError('TEACHING_IN_USE',409);if(!body.active&&await tx.classEnrollment.count({where:{classId:id,endDate:{gt:today},startDate:{lt:nextDate(year.endDate)}}})||await enrollmentPeak(tx,id,today,nextDate(year.endDate))>body.capacity)throw new AcademicError('CLASS_IN_USE',409);return this.service.record(tx,req,'CLASS_UPDATED',await tx.schoolClass.update({where:{id},data:{code:body.code,grade:body.grade,label:body.label,shift:body.shift,capacity:body.capacity,mainRoomId:body.mainRoomId??null,active:body.active,version:{increment:1}},select:classSelect}),old);});
  }
}
