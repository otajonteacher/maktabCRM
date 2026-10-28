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
import {PUPIL_HEADERS,PUPIL_TEMPLATE_VERSION,PUPIL_IMPORT_MAX_ROWS,parseInWorker,templateParts,zipParts,XLSX_LIMIT} from './teacher-xlsx';
import {PupilBody,StudentDirectoryService} from './student-directory';
import {PupilContact} from './student-directory';
import {normalizeStaffPhone} from './staff-directory';
import {plainToInstance} from 'class-transformer';
import {dateOnly,nextDate} from './student-rules';
import {SettingsError} from './settings-rules';
import {schoolToday} from './student-rules';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
import {pupilImportFailure} from './pupil-import-error';
type Result='NEW'|'EXISTS'|'ERROR';
type InputRow={row:number;values:string[]};
type PreviewRow=InputRow&{result:Result;issues:string[];body:PupilBody};
type Preview={hash:string;version:string;date:string;normalizedHash:string;rows:PreviewRow[]};
const key=Buffer.from(hkdfSync('sha256',config.encryptionKey,Buffer.alloc(0),'maktabcrm:pupil-import:v1',32));
function seal(id:string,p:Preview){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(id));const bytes=Buffer.concat([c.update(JSON.stringify(p),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),bytes]).toString('base64')}
function unseal(id:string,value:string):Preview{const b=Buffer.from(value,'base64'),c=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAAD(Buffer.from(id));c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8'))}
const hash=(v:unknown)=>createHash('sha256').update(canonical(v)).digest('hex');
const clean=(v:string)=>v.trim().toLowerCase().replace(/[‘’ʻʼ`']/g,'').replace(/\s+/g,'');
function mapped<T extends Record<string,string>>(value:string,labels:T){const v=clean(value)==='bugalter'?'buxgalter':clean(value);return Object.entries(labels).find(([key,label])=>clean(key)===v||clean(label)===v)?.[0]}
function date(value:string,fallback=''){const v=value.trim();if(!v)return fallback;const m=/^(\d{2})\.(\d{2})\.((?:19|20)\d{2})$/.exec(v);return m?m[3]+'-'+m[2]+'-'+m[1]:v}
class ImportPage{@IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(Math.ceil(PUPIL_IMPORT_MAX_ROWS/25)) page=1;@IsOptional() @IsIn(['NEW','EXISTS','ERROR']) result?:Result}
class Confirm{@IsInt() @Min(1) @Max(1) version!:number}
const reportFields={id:true,status:true,total:true,errors:true,accepted:true,expiresAt:true} as const;
@Injectable()
export class PupilImportService implements OnModuleDestroy{
 private timer:NodeJS.Timeout;
 constructor(private readonly db:Database,private readonly academic:AcademicService,private readonly pupils:StudentDirectoryService,private readonly slots:ImportUploadSlots){this.timer=setInterval(()=>void this.db.teacherImport.deleteMany({where:{templateVersion:PUPIL_TEMPLATE_VERSION,expiresAt:{lte:new Date()}}}).catch(()=>{}),60000);this.timer.unref()}
 onModuleDestroy(){clearInterval(this.timer)}
 reserve(r:AuthRequest){return this.slots.reserve(r,'teacher')}
 release(r:AuthRequest){this.slots.release(r)}
 async rows(tx:Prisma.TransactionClient,r:AuthRequest,input:InputRow[],today:string){
  const year=await this.pupils.year(tx,r.actor.schoolId);if(!year)throw new SettingsError('Faol o‘quv yili yo‘q.',409);
  const classes=await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id,active:true},select:{id:true,code:true,capacity:true}}),byCode=new Map(classes.map(c=>[c.code.toUpperCase(),c]));
  const candidates=await tx.student.findMany({where:{schoolId:r.actor.schoolId,lastName:{in:[...new Set(input.map(v=>v.values[0].trim()))],mode:'insensitive'}},select:{id:true,lastName:true,firstName:true,birthDate:true,guardians:{where:{validTo:null},select:{guardian:{select:{phone:true}}}}},take:50001});
  if(candidates.length>50000)throw new SettingsError('Mosliklarni tekshirish hajmi katta.',413);
  const history=await tx.classEnrollment.findMany({where:{schoolId:r.actor.schoolId,classId:{in:classes.map(c=>c.id)},startDate:{lt:nextDate(year.endDate)},endDate:{gt:year.startDate}},select:{classId:true,startDate:true,endDate:true},take:50001});
  if(history.length>50000)throw new SettingsError('Sinf tarixi hajmi katta. Importni toraytiring.',413);
  const ranges=new Map<string,{start:number;end:number}[]>();for(const e of history){const list=ranges.get(e.classId)||[];list.push({start:e.startDate.getTime(),end:e.endDate.getTime()});ranges.set(e.classId,list)}
  const normalizedPhones=input.map(v=>normalizeStaffPhone(v.values[10]?.trim()??'')).filter((phone):phone is string=>typeof phone==='string');const phones=[...new Set(normalizedPhones)];const contacts=await tx.guardian.findMany({where:{schoolId:r.actor.schoolId,phone:{in:phones},mergedIntoId:null,deletedAt:null},select:{phone:true,active:true},take:10001});if(contacts.length>10000)throw new SettingsError('Vasiylar tekshiruvi hajmi katta.',413);const phoneCounts=new Map<string,number>();for(const g of contacts)phoneCounts.set(g.phone,(phoneCounts.get(g.phone)??0)+1);const inactivePhones=new Set(contacts.filter(g=>!g.active).map(g=>g.phone));
  const seen=new Set<string>(),rows:PreviewRow[]=[];
  for(const row of input){
   const [lastName,firstName,middle,sex,born,code,relation,gLast,gFirst,gMiddle,phone,telegram,email,start,state,end,note]=row.values.map(v=>v.trim()),issues:string[]=[];
   const missing=(v:string)=>!v||['mavjudemas','yoq','-'].includes(clean(v));
   const gender=({'ogil':'MALE','qiz':'FEMALE','male':'MALE','female':'FEMALE'} as Record<string,string>)[clean(sex)];
   const status=state?({'faol':'ACTIVE','sinovda':'PROBATION','ketgan':'WITHDRAWN','active':'ACTIVE','probation':'PROBATION','withdrawn':'WITHDRAWN'} as Record<string,string>)[clean(state)]:'ACTIVE';
   const relationship=({'ota':'FATHER','ona':'MOTHER','vasiy':'GUARDIAN','father':'FATHER','mother':'MOTHER','guardian':'GUARDIAN'} as Record<string,string>)[clean(relation)];
   const target=byCode.get(code.toUpperCase());
   const contact=plainToInstance(PupilContact,{lastName:gLast,firstName:gFirst,middleName:missing(gMiddle)?'':gMiddle,phone:normalizeStaffPhone(phone),relationship,email,telegram});
   if((phoneCounts.get(contact.phone)??0)>1)issues.push('Bu telefonli ota-onalar takrorlangan. Avval Ota-onalar sahifasida birlashtiring.');if(inactivePhones.has(contact.phone))issues.push('Bu telefonli ota-ona faol emas. Avval uning kartasini tekshiring.');
   const body=plainToInstance(PupilBody,{lastName,firstName,middleName:missing(middle)?'':middle,birthDate:date(born),gender,classId:target?.id||'',admissionDate:date(start,today),status,departureDate:date(end)||null,departureNote:note,contacts:[contact]});
   const errors=await validate(body,{whitelist:true,forbidNonWhitelisted:true,validationError:{target:false,value:false}});
   const labels:Record<string,string>={lastName:'Familiya',firstName:'Ism',birthDate:'Tug‘ilgan sana',gender:'Jinsi',classId:'Sinf',admissionDate:'Qabul sanasi',status:'Holati',departureDate:'Ketgan sana',contacts:'Vasiy ma’lumotlari'};
   for(const e of errors)issues.push((labels[e.property]||'Maydon')+' noto‘g‘ri yoki kiritilmagan.');
   if(!errors.length)try{this.pupils.validate(body)}catch(e){issues.push(e instanceof Error?e.message:'Ma’lumot noto‘g‘ri.')}
   if(target&&(body.admissionDate<year.startDate.toISOString().slice(0,10)||body.admissionDate>year.endDate.toISOString().slice(0,10)))issues.push('Qabul sanasi faol yilga mos emas.');
   const identity=[clean(lastName),clean(firstName),body.birthDate].join('|');if(seen.has(identity))issues.push('Faylda o‘quvchi takrorlangan.');seen.add(identity);
   const matches=candidates.filter(c=>clean(c.lastName)===clean(lastName)&&clean(c.firstName)===clean(firstName)&&c.birthDate?.toISOString().slice(0,10)===body.birthDate);
   const exact=matches.filter(c=>c.guardians.some(g=>g.guardian.phone===contact.phone));
   if(matches.length&&(exact.length!==1||matches.length!==1))issues.push('O‘xshash karta bor, vasiy telefoni yoki shaxsni qo‘lda tekshiring.');
   let result:Result=issues.length?'ERROR':exact.length===1?'EXISTS':'NEW';
   if(result==='NEW'&&target){const proposed={start:dateOnly(body.admissionDate).getTime(),end:body.departureDate?dateOnly(body.departureDate).getTime():nextDate(year.endDate).getTime()},list=ranges.get(target.id)||[],events=new Map<number,number>();for(const e of [...list,proposed]){if(e.start>=e.end)continue;events.set(e.start,(events.get(e.start)||0)+1);events.set(e.end,(events.get(e.end)||0)-1)}let seats=0,peak=0;for(const [,delta]of [...events].sort((a,b)=>a[0]-b[0])){seats+=delta;peak=Math.max(peak,seats)}if(peak>target.capacity){issues.push('Sinf sig‘imi yetarli emas.');result='ERROR'}else{list.push(proposed);ranges.set(target.id,list)}}
   rows.push({...row,body,issues,result});
  }
  return rows;
 }
 counts(rows:PreviewRow[]){return {fresh:rows.filter(v=>v.result==='NEW').length,existing:rows.filter(v=>v.result==='EXISTS').length,errors:rows.filter(v=>v.result==='ERROR').length}}
 async owned(tx:Prisma.TransactionClient,r:AuthRequest,id:string){const job=await tx.teacherImport.findFirst({where:{id,schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,templateVersion:PUPIL_TEMPLATE_VERSION}});if(!job)throw new SettingsError('Import topilmadi.',404);if(job.expiresAt<=new Date())throw new SettingsError('Import muddati tugagan. Qayta yuklang.',410);return job}
 async upload(r:AuthRequest,file?:{originalname:string;size:number;buffer:Buffer}){
  if(!file||file.size>XLSX_LIMIT||file.originalname.length>200||!file.originalname.toLowerCase().endsWith('.xlsx')){file?.buffer.fill(0);throw new SettingsError('Faqat .xlsx fayli, 5 MiBgacha.')}
  const sourceHash=createHash('sha256').update(file.buffer).digest('hex');let input:string[][];
  try{input=await parseInWorker(file.buffer,'pupils')}catch{throw new SettingsError('Excel tuzilishi noto‘g‘ri. Yangi shablon oling; formula, makros, tashqi bog‘lanish va yashirin ma’lumotlar taqiqlangan.')}finally{file.buffer.fill(0)}
  const records=input.map((values,i)=>({row:i+2,values})).filter(v=>v.values.some(c=>c.trim()));if(!records.length)throw new SettingsError('Malumotlar varag‘iga oquvchilarni kiriting.');
  return this.academic.write(r,async tx=>{
   const today=schoolToday(),rows=await this.rows(tx,r,records,today),counts=this.counts(rows);
   const job=await tx.teacherImport.create({data:{schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,sourceHash,templateVersion:PUPIL_TEMPLATE_VERSION,total:rows.length,errors:counts.errors,status:counts.fresh?'READY':'INVALID',expiresAt:new Date(Date.now()+30*60000)},select:reportFields});
   const encryptedPreview=seal(job.id,{hash:sourceHash,version:PUPIL_TEMPLATE_VERSION,date:today,rows,normalizedHash:hash(rows.map(v=>({body:v.body,result:v.result})))});if(encryptedPreview.length>16000000)throw new SettingsError('Import hajmi katta. Qatorlarni qisqartiring.',413);await tx.teacherImport.update({where:{id:job.id},data:{encryptedPreview}});
   await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'PUPIL_IMPORT_CHECKED',entityId:job.id,after:{total:rows.length,...counts}});return {...job,...counts,version:1};
  });
 }
 async current(r:AuthRequest){const job=await this.db.teacherImport.findFirst({where:{schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,templateVersion:PUPIL_TEMPLATE_VERSION,expiresAt:{gt:new Date()},status:{in:['READY','INVALID','COMPLETED']}},orderBy:{createdAt:'desc'},select:{id:true}});return {job:job?await this.preview(r,job.id,{page:1}):null}}
 async preview(r:AuthRequest,id:string,q:ImportPage){const job=await this.owned(this.db,r,id),p=job.encryptedPreview?unseal(id,job.encryptedPreview):null,all=p?.rows??[],rows=q.result?all.filter(v=>v.result===q.result):all;return {...Object.fromEntries(Object.keys(reportFields).map(k=>[k,job[k as keyof typeof job]])),...(p?this.counts(all):{fresh:job.accepted,existing:Math.max(0,job.total-job.accepted-job.errors),errors:job.errors}),version:1,page:q.page,pages:Math.max(1,Math.ceil(rows.length/25)),filteredTotal:rows.length,rows:rows.slice((q.page-1)*25,q.page*25).map(({body,...row})=>({...row,firstName:body.firstName,lastName:body.lastName,birthDate:body.birthDate,classId:body.classId,phone:body.contacts[0].phone,status:body.status}))}}
 async confirm(r:AuthRequest,id:string){let stage='RECHECK';try{return await this.academic.write(r,async tx=>{
  const job=await this.owned(tx,r,id);if(job.status==='COMPLETED')return {id,status:job.status,accepted:job.accepted};if(job.status!=='READY'||!job.encryptedPreview)throw new SettingsError('Importda yangi to‘g‘ri qator yo‘q.',409);
  const p=unseal(id,job.encryptedPreview);if(p.hash!==job.sourceHash||p.version!==PUPIL_TEMPLATE_VERSION)throw new SettingsError('Import o‘zgargan.',409);
  const checked=await this.rows(tx,r,p.rows,p.date);if(hash(checked.map(v=>({body:v.body,result:v.result})))!==p.normalizedHash)throw new SettingsError('Sinflar, sig‘im yoki kartalar o‘zgargan. Faylni qayta yuklang.',409);
  stage='SAVE';const accepted=await this.createBatch(tx,r,id,checked.filter(v=>v.result==='NEW').map(v=>v.body));
  stage='FINALIZE';
  await tx.teacherImport.update({where:{id},data:{status:'COMPLETED',accepted,encryptedPreview:null}});
  stage='AUDIT';await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'PUPIL_IMPORT_COMPLETED',entityId:id,after:{accepted,existing:this.counts(checked).existing,errors:job.errors}});stage='COMMIT';return {id,status:'COMPLETED',accepted};
 // This bounded 1000-row operation includes revalidation, database guards and
 // the mandatory audit. Keep the ordinary write budget unchanged elsewhere.
 },30000)}catch(error){
  throw pupilImportFailure(error,stage);
 }}
 async createBatch(tx:Prisma.TransactionClient,r:AuthRequest,jobId:string,bodies:PupilBody[]){
  const {randomUUID}=await import('node:crypto');
  const rows=bodies.map(b=>({id:randomUUID(),guardianId:randomUUID(),...b,contacts:b.contacts.map(c=>({lastName:c.lastName,firstName:c.firstName,middleName:c.middleName,phone:c.phone,email:c.email,telegram:c.telegram,relationship:c.relationship}))}));
  const [result]=await tx.$queryRaw<{accepted:number}[]>`SELECT import_pupil_directory(${r.actor.id}::uuid,${r.sessionId}::uuid,${jobId}::uuid,${JSON.stringify(rows)}::jsonb) AS accepted`;
  return result.accepted;
 }
 cancel(r:AuthRequest,id:string){return this.academic.write(r,async tx=>{const job=await this.owned(tx,r,id);if(job.status==='COMPLETED')throw new SettingsError('Saqlangan import bekor qilinmaydi.',409);await tx.teacherImport.update({where:{id},data:{status:'CANCELLED',encryptedPreview:null}});return {id,status:'CANCELLED'}})}
 async errors(r:AuthRequest,id:string){const job=await this.owned(this.db,r,id);if(!job.encryptedPreview)throw new SettingsError('Xatolar mavjud emas.',404);const p=unseal(id,job.encryptedPreview),rows=[['Satr',...PUPIL_HEADERS,'Xatolar'],...p.rows.filter(v=>v.result==='ERROR').map(v=>[String(v.row),...v.values,v.issues.join('; ')])];return zipParts(workbookParts([{name:'Xatolar',xml:worksheet(rows,rows[0].map(()=>24),4*1024*1024)}]))}
}
@Injectable()
class PupilUploadLimit implements NestInterceptor{
 constructor(private readonly imports:PupilImportService){}
 intercept(c:ExecutionContext,next:CallHandler){const r=c.switchToHttp().getRequest<AuthRequest>();let reserved=false;return defer(async()=>{await this.imports.reserve(r);reserved=true}).pipe(switchMap(()=>next.handle()),finalize(()=>{const file=(r as AuthRequest&{file?:{buffer:Buffer}}).file;file?.buffer.fill(0);if(reserved)this.imports.release(r)}))}
}
@Controller('imports/pupils') @Director()
export class PupilImportController{
 constructor(private readonly service:PupilImportService){}
 @Get('template') async template(@Res()res:Response){res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="oquvchilar.xlsx"');res.send(await zipParts(templateParts([],'pupils')))}
 @Get('current') current(@Req()r:AuthRequest){return this.service.current(r)}
 @Post() @UseInterceptors(PupilUploadLimit,FileInterceptor('file',{limits:{fileSize:XLSX_LIMIT,files:1,fields:0,parts:2,headerPairs:100}})) upload(@Req()r:AuthRequest,@UploadedFile()f?:{originalname:string;size:number;buffer:Buffer}){return this.service.upload(r,f)}
 @Get(':id') preview(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Query()q:ImportPage){return this.service.preview(r,id,q)}
 @Get(':id/errors') async errors(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Res()res:Response){const bytes=await this.service.errors(r,id);res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="oquvchilar-xatolari.xlsx"');res.send(bytes)}
 @Post(':id/confirm') confirm(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()_b:Confirm){return this.service.confirm(r,id)}
 @Post(':id/cancel') cancel(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()_b:Confirm){return this.service.cancel(r,id)}
}
