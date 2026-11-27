import {Body,CallHandler,Controller,ExecutionContext,Get,Injectable,NestInterceptor,OnModuleDestroy,Param,ParseUUIDPipe,Post,Query,Req,Res,UploadedFile,UseInterceptors} from '@nestjs/common';
import {FileInterceptor} from '@nestjs/platform-express';
import {Response} from 'express';
import {defer,finalize,switchMap} from 'rxjs';
import {Type} from 'class-transformer';
import {IsIn,IsInt,IsOptional,Max,Min,validate} from 'class-validator';
import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {AuthRequest,Director} from './security';
import {Database} from './database';
import {AcademicService} from './academic';
import {audit} from './audit';
import {config} from './config';
import {canonical} from './crypto';
import {ImportUploadSlots} from './import-upload';
import {STAFF_HEADERS,STAFF_TEMPLATE_VERSION,parseInWorker,templateParts,zipParts,XLSX_LIMIT} from './teacher-xlsx';
import {StaffDirectoryBody,StaffDirectoryService,normalizeStaffPhone,staffTypes,staffStates} from './staff-directory';
import {newStaffTypes} from './staff-appointment';
import {SettingsError} from './settings-rules';
import {schoolToday} from './student-rules';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
type Result='NEW'|'EXISTS'|'ERROR';
type InputRow={row:number;values:string[]};
type PreviewRow=InputRow&{result:Result;issues:string[];body:StaffDirectoryBody};
type Preview={hash:string;version:string;date:string;normalizedHash:string;rows:PreviewRow[]};
const key=Buffer.from(hkdfSync('sha256',config.encryptionKey,Buffer.alloc(0),'maktabcrm:staff-import:v1',32));
function seal(id:string,p:Preview){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(id));const bytes=Buffer.concat([c.update(JSON.stringify(p),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),bytes]).toString('base64')}
function unseal(id:string,value:string):Preview{const b=Buffer.from(value,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAAD(Buffer.from(id));c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8'))}
const hash=(v:unknown)=>createHash('sha256').update(canonical(v)).digest('hex');
const clean=(v:string)=>v.trim().toLowerCase().replace(/[‘’ʻʼ`']/g,'').replace(/\s+/g,'');
function mapped<T extends Record<string,string>>(value:string,labels:T){const v=clean(value)==='bugalter'?'buxgalter':clean(value);return Object.entries(labels).find(([key,label])=>clean(key)===v||clean(label)===v)?.[0]}
function date(value:string,fallback=''){const v=value.trim();if(!v)return fallback;const m=/^(\d{2})\.(\d{2})\.((?:19|20)\d{2})$/.exec(v);return m?m[3]+'-'+m[2]+'-'+m[1]:v}
class ImportPage{@IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(20) page=1;@IsOptional() @IsIn(['NEW','EXISTS','ERROR']) result?:Result}
class Confirm{@IsInt() @Min(1) @Max(1) version!:number}
const reportFields={id:true,status:true,total:true,errors:true,accepted:true,expiresAt:true} as const;
const importStaffTypes=Object.fromEntries(Object.entries(staffTypes).filter(([key])=>!newStaffTypes.includes(key))) as Partial<typeof staffTypes>;
@Injectable()
export class StaffImportService implements OnModuleDestroy{
 private timer:NodeJS.Timeout;
 constructor(private readonly db:Database,private readonly academic:AcademicService,private readonly staff:StaffDirectoryService,private readonly slots:ImportUploadSlots){this.timer=setInterval(()=>void this.db.teacherImport.deleteMany({where:{templateVersion:STAFF_TEMPLATE_VERSION,expiresAt:{lte:new Date()}}}).catch(()=>{}),60000);this.timer.unref()}
 onModuleDestroy(){clearInterval(this.timer)}
 reserve(r:AuthRequest){return this.slots.reserve(r,'teacher')}
 release(r:AuthRequest){this.slots.release(r)}
 async rows(tx:Prisma.TransactionClient,r:AuthRequest,input:InputRow[],today:string){
  const subjects=await tx.subject.findMany({where:{schoolId:r.actor.schoolId,active:true},select:{id:true,code:true}}),byCode=new Map(subjects.map(s=>[s.code.toUpperCase(),s.id]));
  const phones=input.map(row=>normalizeStaffPhone(row.values[3])).filter((v):v is string=>typeof v==='string');
  const existing=new Set((await tx.staffProfile.findMany({where:{schoolId:r.actor.schoolId,phone:{in:phones}},select:{phone:true}})).map(v=>v.phone)),seen=new Set<string>(),rows:PreviewRow[]=[];
  for(const row of input){
   const [firstName,lastName,middleName,rawPhone,type,start,codes,state,end,born]=row.values.map(v=>v.trim()),phone=normalizeStaffPhone(rawPhone) as string;
   const missing=!middleName||['mavjudemas','yoq','-'].includes(clean(middleName)),staffType=mapped(type,importStaffTypes),employmentStatus=state?mapped(state,staffStates):'ACTIVE';
   const subjectCodes=codes?codes.split(/[;,]/).map(v=>v.trim().toUpperCase()):[],issues:string[]=[];
   const body=Object.assign(new StaffDirectoryBody(),{firstName,lastName,middleName:missing?'':middleName,middleNameMissing:missing,phone,staffType,employmentStatus,startDate:date(start,today),endDate:date(end)||null,birthDate:born?date(born):null,subjectIds:subjectCodes.filter(v=>byCode.has(v)).map(v=>byCode.get(v)!)});
   const errors=await validate(body,{whitelist:true,forbidNonWhitelisted:true,validationError:{target:false,value:false}});
   const labels:Record<string,string>={birthDate:'Tug‘ilgan sana',firstName:'Ism',lastName:'Familiya',phone:'Telefon raqam',staffType:'Xodim turi',startDate:'Ish boshlash sanasi',endDate:'Ketgan sanasi',employmentStatus:'Holati',subjectIds:'Fanlar'};
   for(const e of errors)issues.push((labels[e.property]||'Maydon')+' noto‘g‘ri yoki kiritilmagan.');
   if(new Set(subjectCodes).size!==subjectCodes.length||subjectCodes.length>30||subjectCodes.some(v=>!byCode.has(v)))issues.push('Faol fan kodlari topilmadi yoki takrorlangan; ko‘pi bilan 30 ta.');
   if(!errors.length)try{this.staff.validate(body)}catch(e){issues.push(e instanceof Error?e.message:'Maydonlar noto‘g‘ri.')}
   if(seen.has(phone))issues.push('Faylda telefon takrorlangan.');seen.add(phone);
   rows.push({...row,body,issues,result:issues.length?'ERROR':existing.has(phone)?'EXISTS':'NEW'});
  }
  return rows;
 }
 counts(rows:PreviewRow[]){return {fresh:rows.filter(v=>v.result==='NEW').length,existing:rows.filter(v=>v.result==='EXISTS').length,errors:rows.filter(v=>v.result==='ERROR').length}}
 async owned(tx:Prisma.TransactionClient,r:AuthRequest,id:string){const job=await tx.teacherImport.findFirst({where:{id,schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,templateVersion:STAFF_TEMPLATE_VERSION}});if(!job)throw new SettingsError('Import topilmadi.',404);if(job.expiresAt<=new Date())throw new SettingsError('Import muddati tugagan. Qayta yuklang.',410);return job}
 async upload(r:AuthRequest,file?:{originalname:string;size:number;buffer:Buffer}){
  if(!file||file.size>XLSX_LIMIT||file.originalname.length>200||!file.originalname.toLowerCase().endsWith('.xlsx')){file?.buffer.fill(0);throw new SettingsError('Faqat .xlsx fayli, 5 MiBgacha.')}
  const sourceHash=createHash('sha256').update(file.buffer).digest('hex');let input:string[][];
  try{input=await parseInWorker(file.buffer,'staff')}catch{throw new SettingsError('Excel tuzilishi noto‘g‘ri. Yangi shablon oling; formula, makros, tashqi bog‘lanish va yashirin ma’lumotlar taqiqlangan.')}finally{file.buffer.fill(0)}
  const records=input.map((values,i)=>({row:i+2,values})).filter(v=>v.values.some(c=>c.trim()));if(!records.length)throw new SettingsError('Malumotlar varag‘iga xodimlarni kiriting.');
  return this.academic.write(r,async tx=>{
   const today=schoolToday(),rows=await this.rows(tx,r,records,today),counts=this.counts(rows);
   const job=await tx.teacherImport.create({data:{schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,sourceHash,templateVersion:STAFF_TEMPLATE_VERSION,total:rows.length,errors:counts.errors,status:counts.fresh?'READY':'INVALID',expiresAt:new Date(Date.now()+30*60000)},select:reportFields});
   const encryptedPreview=seal(job.id,{hash:sourceHash,version:STAFF_TEMPLATE_VERSION,date:today,rows,normalizedHash:hash(rows.map(v=>({body:v.body,result:v.result})))});if(encryptedPreview.length>16000000)throw new SettingsError('Import hajmi katta. Qatorlarni qisqartiring.',413);await tx.teacherImport.update({where:{id:job.id},data:{encryptedPreview}});
   await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_IMPORT_CHECKED',entityId:job.id,after:{total:rows.length,...counts}});return {...job,...counts,version:1};
  });
 }
 async current(r:AuthRequest){const job=await this.db.teacherImport.findFirst({where:{schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,templateVersion:STAFF_TEMPLATE_VERSION,expiresAt:{gt:new Date()},status:{in:['READY','INVALID','COMPLETED']}},orderBy:{createdAt:'desc'},select:{id:true}});return {job:job?await this.preview(r,job.id,{page:1}):null}}
 async preview(r:AuthRequest,id:string,q:ImportPage){const job=await this.owned(this.db,r,id),p=job.encryptedPreview?unseal(id,job.encryptedPreview):null,all=p?.rows??[],rows=q.result?all.filter(v=>v.result===q.result):all;return {...Object.fromEntries(Object.keys(reportFields).map(k=>[k,job[k as keyof typeof job]])),...(p?this.counts(all):{fresh:job.accepted,existing:Math.max(0,job.total-job.accepted-job.errors),errors:job.errors}),version:1,page:q.page,pages:Math.max(1,Math.ceil(rows.length/25)),filteredTotal:rows.length,rows:rows.slice((q.page-1)*25,q.page*25).map(({body,...row})=>({...row,firstName:body.firstName,lastName:body.lastName,middleName:body.middleName||'Mavjud emas',phone:body.phone,staffType:body.staffType,startDate:body.startDate,employmentStatus:body.employmentStatus}))}}
 confirm(r:AuthRequest,id:string){return this.academic.write(r,async tx=>{
  const job=await this.owned(tx,r,id);if(job.status==='COMPLETED')return {id,status:job.status,accepted:job.accepted};if(job.status!=='READY'||!job.encryptedPreview)throw new SettingsError('Importda yangi to‘g‘ri qator yo‘q.',409);
  const p=unseal(id,job.encryptedPreview);if(p.hash!==job.sourceHash||p.version!==STAFF_TEMPLATE_VERSION)throw new SettingsError('Import o‘zgargan.',409);
  const checked=await this.rows(tx,r,p.rows,p.date);if(hash(checked.map(v=>({body:v.body,result:v.result})))!==p.normalizedHash)throw new SettingsError('Telefonlar yoki fanlar o‘zgargan. Faylni qayta yuklang.',409);
  const created=await this.staff.createRows(tx,r,checked.filter(v=>v.result==='NEW').map(v=>v.body),id);
  await tx.teacherImport.update({where:{id},data:{status:'COMPLETED',accepted:created.length,encryptedPreview:null}});
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STAFF_IMPORT_COMPLETED',entityId:id,after:{accepted:created.length,existing:this.counts(checked).existing,errors:job.errors}});return {id,status:'COMPLETED',accepted:created.length};
 })}
 cancel(r:AuthRequest,id:string){return this.academic.write(r,async tx=>{const job=await this.owned(tx,r,id);if(job.status==='COMPLETED')throw new SettingsError('Saqlangan import bekor qilinmaydi.',409);await tx.teacherImport.update({where:{id},data:{status:'CANCELLED',encryptedPreview:null}});return {id,status:'CANCELLED'}})}
 async errors(r:AuthRequest,id:string){const job=await this.owned(this.db,r,id);if(!job.encryptedPreview)throw new SettingsError('Xatolar mavjud emas.',404);const p=unseal(id,job.encryptedPreview),rows=[['Satr',...STAFF_HEADERS,'Xatolar'],...p.rows.filter(v=>v.result==='ERROR').map(v=>[String(v.row),...v.values,v.issues.join('; ')])];return zipParts(workbookParts([{name:'Xatolar',xml:worksheet(rows,rows[0].map(()=>24),4*1024*1024)}]))}
}
@Injectable()
class StaffUploadLimit implements NestInterceptor{
 constructor(private readonly imports:StaffImportService){}
 intercept(c:ExecutionContext,next:CallHandler){const r=c.switchToHttp().getRequest<AuthRequest>();let reserved=false;return defer(async()=>{await this.imports.reserve(r);reserved=true}).pipe(switchMap(()=>next.handle()),finalize(()=>{const file=(r as AuthRequest&{file?:{buffer:Buffer}}).file;file?.buffer.fill(0);if(reserved)this.imports.release(r)}))}
}
@Controller('imports/staff') @Director()
export class StaffImportController{
 constructor(private readonly service:StaffImportService){}
 @Get('template') async template(@Res()res:Response){res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="xodimlar.xlsx"');res.send(await zipParts(templateParts([],'staff')))}
 @Get('current') current(@Req()r:AuthRequest){return this.service.current(r)}
 @Post() @UseInterceptors(StaffUploadLimit,FileInterceptor('file',{limits:{fileSize:XLSX_LIMIT,files:1,fields:0,parts:2,headerPairs:100}})) upload(@Req()r:AuthRequest,@UploadedFile()f?:{originalname:string;size:number;buffer:Buffer}){return this.service.upload(r,f)}
 @Get(':id') preview(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Query()q:ImportPage){return this.service.preview(r,id,q)}
 @Get(':id/errors') async errors(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Res()res:Response){const bytes=await this.service.errors(r,id);res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="xodimlar-xatolari.xlsx"');res.send(bytes)}
 @Post(':id/confirm') confirm(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()_b:Confirm){return this.service.confirm(r,id)}
 @Post(':id/cancel') cancel(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()_b:Confirm){return this.service.cancel(r,id)}
}
