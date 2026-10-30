import {Body,Controller,Delete,Get,Post,Patch,Param,ParseUUIDPipe,Query,Req,NotFoundException} from '@nestjs/common';
import {IsBoolean,IsIn,IsString,IsInt,IsOptional,IsUUID,IsDateString,Matches,Min,Max,MaxLength,MinLength} from 'class-validator';
import {Transform,Type} from 'class-transformer';
import {Prisma,RoomType} from '@prisma/client';
import {IsEnum} from 'class-validator';
import {audit} from './audit';
import {Database} from './database';
import {AcademicService} from './academic';
import {AuthRequest,Director} from './security';
import {JournalService} from './journal';
import {TermJournalBody} from './journal-dto';
import {schoolToday,dateOnly} from './student-rules';
import {calendarStatus,catalogCode,SettingsError} from './settings-rules';
const Trim=()=>Transform(({value})=>typeof value==='string'?value.trim():value);
class CatalogFields{
 @Trim() @IsString() @MinLength(1) @MaxLength(100) name!:string;
 @IsIn(['ACTIVE','PLANNED','ARCHIVED']) state='ACTIVE';
}
class SubjectEdit extends CatalogFields{@IsOptional() @IsBoolean() graded?:boolean;@IsInt() @Min(0) version!:number}
class RoomFields{
 @Trim() @IsString() @MinLength(1) @MaxLength(100) name!:string;
 @IsIn(['ACTIVE','REPAIR','PLANNED','ARCHIVED']) state='ACTIVE';
 @IsInt() @Min(1) @Max(5000) capacity!:number;
 @IsEnum(RoomType) type!:RoomType;
 @IsOptional() @IsUUID() classId?:string|null;
 @IsOptional() @IsInt() @Min(0) classVersion?:number;
}
class RoomEdit extends RoomFields{@IsInt() @Min(0) version!:number}
class CatalogQuery{
 @IsOptional() @Trim() @IsString() @MaxLength(100) q?:string;
 @IsOptional() @IsIn(['ACTIVE','PLANNED','ARCHIVED','REPAIR']) state?:string;
 @IsOptional() @IsEnum(RoomType) type?:RoomType;
 @IsOptional() @IsUUID() cursor?:string;
 @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(100) limit=25;
}
class YearFields{
 @Trim() @IsString() @MinLength(1) @MaxLength(100) name!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) startDate!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) endDate!:string;
 @IsIn(['DRAFT','ACTIVE']) status='DRAFT';
}
class TermFields{
 @Trim() @IsString() @MinLength(1) @MaxLength(100) name!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) startDate!:string;
 @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict:true}) endDate!:string;
 @IsInt() @Min(1) @Max(4) order!:number;
}
class TermEdit extends TermFields{@IsInt() @Min(0) version!:number}
class EmptyClose{@IsInt() @Min(0) version!:number;@Trim() @IsString() @MinLength(5) @MaxLength(300) reason!:string}
class CalendarDelete extends EmptyClose{@Trim() @IsString() @MinLength(1) @MaxLength(100) confirmation!:string}
class CodePreview{@Trim() @IsString() @MinLength(1) @MaxLength(100) name!:string;@IsIn(['subjects','rooms']) kind!:'subjects'|'rooms'}
const subject={id:true,name:true,code:true,state:true,active:true,version:true,graded:true} as const;
const room={id:true,name:true,code:true,state:true,active:true,version:true,capacity:true,type:true} as const;
const term={id:true,name:true,academicYearId:true,startDate:true,endDate:true,order:true,status:true,autoCalendar:true,version:true} as const;
function dates(b:{name:string;startDate:string;endDate:string}){if(b.startDate>=b.endDate)throw new SettingsError('Tugash sanasi boshlanish sanasidan keyin bo‘lsin.');return {name:b.name,startDate:dateOnly(b.startDate),endDate:dateOnly(b.endDate)}}
@Controller('settings') @Director()
export class SchoolSettingsController{
 constructor(private readonly db:Database,private readonly academic:AcademicService,private readonly journal:JournalService){}
 private read<T>(r:AuthRequest,work:(tx:Prisma.TransactionClient)=>Promise<T>){return this.journal.read(r,work)}
 private async code(tx:Prisma.TransactionClient,r:AuthRequest,kind:'subjects'|'rooms',name:string){
  const base=catalogCode(name,kind);
  for(let n=1;n<=10000;n++){const code=base+(n===1?'':n),where={schoolId:r.actor.schoolId,code:{equals:code,mode:'insensitive' as const}};
   if(!(kind==='subjects'?await tx.subject.count({where}):await tx.room.count({where})))return code;
  }throw new SettingsError('Bu nom uchun kodlar band. Boshqa nom kiriting.',409);
 }
 @Post('code-preview') preview(@Req()r:AuthRequest,@Body()b:CodePreview){return this.read(r,async tx=>({code:await this.code(tx,r,b.kind,b.name)}))}
 @Get('subjects') subjects(@Req()r:AuthRequest,@Query()q:CatalogQuery){return this.list(r,q,'subjects')}
 @Get('rooms') rooms(@Req()r:AuthRequest,@Query()q:CatalogQuery){return this.list(r,q,'rooms')}
 private list(r:AuthRequest,q:CatalogQuery,kind:'subjects'|'rooms'){return this.read(r,async tx=>{
  const where={schoolId:r.actor.schoolId,...(q.state?{state:q.state}:{}),...(q.q?{OR:[{name:{contains:q.q,mode:'insensitive' as const}},{code:{contains:q.q,mode:'insensitive' as const}}]}:{})};
  const paging={take:q.limit+1,orderBy:[{createdAt:'desc' as const},{id:'desc' as const}],...(q.cursor?{cursor:{id:q.cursor},skip:1}:{})};
  if(q.cursor){const exists=kind==='subjects'?await tx.subject.count({where:{...where,id:q.cursor}}):await tx.room.count({where:{...where,id:q.cursor}});if(!exists)throw new NotFoundException()}
  if(kind==='subjects'){const rows=await tx.subject.findMany({where,...paging,select:subject});return {items:rows.slice(0,q.limit),total:await tx.subject.count({where}),nextCursor:rows.length>q.limit?rows[q.limit-1].id:null}}
  const rw={...where,...(q.type?{type:q.type}:{})},rows=await tx.room.findMany({where:rw,...paging,select:room}),year=await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,status:'ACTIVE'},select:{id:true}});
  const classes=year?await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id,mainRoomId:{in:rows.map(x=>x.id)}},select:{id:true,code:true,mainRoomId:true,version:true},take:1001}):[];
  if(classes.length>1000)throw new SettingsError('Sinf ro‘yxati chegaradan oshdi.',413);
  return {items:rows.slice(0,q.limit).map(x=>({...x,classes:classes.filter(c=>c.mainRoomId===x.id)})),total:await tx.room.count({where:rw}),nextCursor:rows.length>q.limit?rows[q.limit-1].id:null};
 })}
 @Post('subjects') createSubject(@Req()r:AuthRequest,@Body()b:CatalogFields){return this.academic.write(r,async tx=>this.academic.record(tx,r,'SUBJECT_CREATED',await tx.subject.create({data:{schoolId:r.actor.schoolId,name:b.name,state:b.state,active:b.state==='ACTIVE',code:await this.code(tx,r,'subjects',b.name)},select:subject})))}
 @Patch('subjects/:id') editSubject(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:SubjectEdit){return this.academic.write(r,async tx=>{
  const old=await tx.subject.findFirst({where:{id,schoolId:r.actor.schoolId},select:subject});if(!old)throw new NotFoundException();this.academic.version(old,b.version);
  // Reuse the existing teaching/schedule dependency checks before changing availability.
  await this.academic.validateSubjectAvailability(tx,r,id,b.state==='ACTIVE');
  return this.academic.record(tx,r,'SUBJECT_UPDATED',await tx.subject.update({where:{id},data:{name:b.name,state:b.state,active:b.state==='ACTIVE',...(b.graded!==undefined?{graded:b.graded}:{}),version:{increment:1}},select:subject}),old);
 })}
 private async assignment(tx:Prisma.TransactionClient,r:AuthRequest,id:string,b:RoomFields){
  if(b.classId===undefined)return;
  const year=await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,status:'ACTIVE'},select:{id:true}});if(!year&&b.classId)throw new SettingsError('Avval faol o‘quv yilini yarating.');if(!year)return;
  const old=await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id,mainRoomId:id},select:{id:true,code:true,mainRoomId:true,version:true}});
  if(old.length>1)throw new SettingsError('Bu xonaga bir nechta sinf biriktirilgan. Sinflar bo‘limida boshqaring.',409);
  for(const c of old)if(c.id!==b.classId)await this.academic.record(tx,r,'CLASS_UPDATED',await tx.schoolClass.update({where:{id:c.id},data:{mainRoomId:null,version:{increment:1}},select:{id:true,code:true,mainRoomId:true,version:true}}),c);
  if(!b.classId)return;
  const c=await tx.schoolClass.findFirst({where:{id:b.classId,schoolId:r.actor.schoolId,academicYearId:year.id},select:{id:true,code:true,mainRoomId:true,version:true,capacity:true,active:true}});if(!c||!c.active&&c.mainRoomId!==id)throw new NotFoundException();
  if(b.classVersion===undefined)throw new SettingsError('Sinf versiyasini yangilang.',409);this.academic.version(c,b.classVersion);
  if(b.state!=='ACTIVE'||c.capacity>b.capacity)throw new SettingsError('Xona faol va sig‘imi sinf sig‘imidan kam bo‘lmasin.',409);
  if(c.mainRoomId!==id)await this.academic.record(tx,r,'CLASS_UPDATED',await tx.schoolClass.update({where:{id:c.id},data:{mainRoomId:id,version:{increment:1}},select:{id:true,code:true,mainRoomId:true,version:true}}),c);
 }
 @Post('rooms') createRoom(@Req()r:AuthRequest,@Body()b:RoomFields){return this.academic.write(r,async tx=>{
  const saved=await tx.room.create({data:{schoolId:r.actor.schoolId,name:b.name,state:b.state,active:b.state==='ACTIVE',capacity:b.capacity,type:b.type,code:await this.code(tx,r,'rooms',b.name)},select:room});await this.assignment(tx,r,saved.id,b);return this.academic.record(tx,r,'ROOM_CREATED',saved);
 })}
 @Patch('rooms/:id') editRoom(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:RoomEdit){return this.academic.write(r,async tx=>{
  const old=await tx.room.findFirst({where:{id,schoolId:r.actor.schoolId},select:room});if(!old)throw new NotFoundException();this.academic.version(old,b.version);
  // Detach only explicitly selected current-year assignments; historic assignments are retained.
  if(b.classId===null)await this.assignment(tx,r,id,b);
  if(await tx.schoolClass.count({where:{schoolId:r.actor.schoolId,mainRoomId:id,active:true,academicYear:{status:{in:['DRAFT','ACTIVE']}},...((b.state!=='ACTIVE')?{}:{capacity:{gt:b.capacity}})}}))throw new SettingsError('Bu xona faol sinfga biriktirilgan. Avval biriktirishni yoki sig‘imni o‘zgartiring.',409);
  const saved=await tx.room.update({where:{id},data:{name:b.name,state:b.state,active:b.state==='ACTIVE',capacity:b.capacity,type:b.type,version:{increment:1}},select:room});
  if(b.classId)await this.assignment(tx,r,id,b);return this.academic.record(tx,r,'ROOM_UPDATED',saved,old);
 })}
 @Post('years') createYear(@Req()r:AuthRequest,@Body()b:YearFields){return this.academic.write(r,async tx=>{
  const d=dates(b);if(await tx.academicYear.count({where:{schoolId:r.actor.schoolId,startDate:{lte:d.endDate},endDate:{gte:d.startDate}}}))throw new SettingsError('O‘quv yillari sanalari kesishmasligi kerak.',409);
  if(b.status==='ACTIVE'&&await tx.academicYear.count({where:{schoolId:r.actor.schoolId,status:'ACTIVE'}}))throw new SettingsError('Boshqa faol yil mavjud. Avval uning choraklari va rejalarini yakunlab, yilni yoping.',409);
  return this.academic.record(tx,r,'ACADEMIC_YEAR_CREATED',await tx.academicYear.create({data:{...d,schoolId:r.actor.schoolId,status:b.status as 'ACTIVE'|'DRAFT'},select:{id:true,name:true,startDate:true,endDate:true,status:true,version:true}}));
 })}
 @Delete('years/:id') deleteYear(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:CalendarDelete){return this.removeCalendar(r,id,b,'years')}
 @Delete('terms/:id') deleteTerm(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:CalendarDelete){return this.removeCalendar(r,id,b,'terms')}
 private removeCalendar(r:AuthRequest,id:string,b:CalendarDelete,kind:'years'|'terms'){return this.academic.write(r,async tx=>{
  // Lock the scoped row before checking its version and references. FK locks also
  // serialize concurrent child creation against deletion; no history is cascaded.
  if(kind==='years')await tx.$queryRaw`SELECT id FROM "AcademicYear" WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId} FOR UPDATE`;
  else await tx.$queryRaw`SELECT id FROM "Term" WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId} FOR UPDATE`;
  const where={id,schoolId:r.actor.schoolId},old=kind==='years'?await tx.academicYear.findFirst({where,select:{id:true,name:true,startDate:true,endDate:true,status:true,version:true}}):await tx.term.findFirst({where,select:term});
  if(!old)throw new NotFoundException();this.academic.version(old,b.version);
  if(b.confirmation!==old.name)throw new SettingsError('O‘chirishni tasdiqlash uchun yozuvning to‘liq nomini kiriting.');
  if(['CLOSED','ARCHIVED'].includes(old.status))throw new SettingsError('Yakunlangan yoki arxivlangan yozuv o‘chirilmaydi. Tarix saqlanadi.',409);
  if(kind==='terms')this.academic.editable((await this.academic.year(tx,r.actor.schoolId,(old as {academicYearId:string}).academicYearId)).status);
  const [result]=await tx.$queryRaw<{deleted:number}[]>`SELECT public.settings_delete_calendar(${kind},${id}::uuid,${r.actor.schoolId},${b.version}::integer) AS deleted`;
  if(result.deleted===-1)throw new SettingsError('Yozuv ishlatilgan: unga bog‘langan chorak, sinf, dars, jurnal yoki boshqa tarix bor. O‘chirib bo‘lmaydi.',409);
  if(result.deleted!==1)throw new SettingsError('Yozuv o‘zgargan. Ro‘yxatni yangilang.',409);
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:kind==='years'?'ACADEMIC_YEAR_DELETED':'TERM_DELETED',entityId:id,before:JSON.parse(JSON.stringify(old)),reason:b.reason});return {id,deleted:true};
 })}
 @Get('years/:id/terms') terms(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string){return this.read(r,async tx=>{
  await this.academic.year(tx,r.actor.schoolId,id);const rows=await tx.term.findMany({where:{schoolId:r.actor.schoolId,academicYearId:id},select:term,orderBy:{order:'asc'}}),states=await tx.journalTermState.findMany({where:{schoolId:r.actor.schoolId,termId:{in:rows.map(x=>x.id)}},select:{termId:true,version:true,closedAt:true,reopenedUntil:true}});
  return {items:rows.map(t=>({...t,phase:calendarStatus(t,schoolToday()),journalState:states.find(s=>s.termId===t.id)??null}))};
 })}
 @Post('years/:id/terms') createTerm(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:TermFields){return this.academic.write(r,async tx=>{
  const year=await this.academic.year(tx,r.actor.schoolId,id);this.academic.editable(year.status);const d=dates(b);await this.academic.termDates(tx,year,d);return this.academic.record(tx,r,'TERM_CREATED',await tx.term.create({data:{...d,schoolId:r.actor.schoolId,academicYearId:id,order:b.order,autoCalendar:true},select:term}));
 })}
 @Patch('terms/:id') editTerm(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:TermEdit){return this.academic.write(r,async tx=>{
  const old=await tx.term.findFirst({where:{id,schoolId:r.actor.schoolId},select:term});if(!old)throw new NotFoundException();this.academic.version(old,b.version);const year=await this.academic.year(tx,r.actor.schoolId,old.academicYearId);this.academic.editable(year.status);
  if(old.status==='CLOSED'||calendarStatus(old,schoolToday())==='ENDED')throw new SettingsError('Yopilgan chorakni tahrirlash mumkin emas. Jurnalni sabab va muddat bilan qayta oching.',409);
  const d=dates(b);if(await tx.journalLesson.count({where:{schoolId:r.actor.schoolId,termId:id}})&&(d.startDate.getTime()!==old.startDate.getTime()||d.endDate.getTime()!==old.endDate.getTime()||b.order!==old.order))throw new SettingsError('Jurnali bor chorak sanalari va tartibini o‘zgartirib bo‘lmaydi.',409);
  await this.academic.termDates(tx,year,d,id);return this.academic.record(tx,r,'TERM_UPDATED',await tx.term.update({where:{id},data:{...d,order:b.order,version:{increment:1}},select:term}),old);
 })}
 @Post('terms/:id/reopen') reopen(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:TermJournalBody){if(b.action!=='REOPEN')throw new SettingsError('Faqat qayta ochish amali.');return this.journal.termAction(r,id,b)}
 @Post('terms/:id/finalize-empty') closeEmpty(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:EmptyClose){return this.academic.write(r,async tx=>{
  const old=await tx.term.findFirst({where:{id,schoolId:r.actor.schoolId},select:term});if(!old)throw new NotFoundException();this.academic.version(old,b.version);this.academic.editable((await this.academic.year(tx,r.actor.schoolId,old.academicYearId)).status);
  if(old.status==='CLOSED')throw new SettingsError('Chorak allaqachon yakunlangan.',409);
  if(await tx.journalLesson.count({where:{schoolId:r.actor.schoolId,termId:id}})||await tx.scheduleLesson.count({where:{schoolId:r.actor.schoolId,termId:id}})||await tx.exam.count({where:{schoolId:r.actor.schoolId,termId:id}}))throw new SettingsError('Bu chorak bo‘sh emas. Natijalarni elektron jurnaldagi yakunlash tekshiruvlari orqali yoping.',409);
  await tx.term.update({where:{id},data:{status:'CLOSED',version:{increment:1}}});
  await tx.journalTermState.upsert({where:{termId:id},create:{schoolId:r.actor.schoolId,termId:id,closedAt:new Date(),results:[],version:1},update:{closedAt:new Date(),reopenedUntil:null,results:[],version:{increment:1}}});
  await this.journal.record(tx,r,'JOURNAL_TERM_CLOSED',id,{closed:true,results:0,empty:true},old,b.reason);return {ok:true};
 })}
}
