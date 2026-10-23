import {Body,CallHandler,Controller,ExecutionContext,Get,Injectable,NestInterceptor,NotFoundException,OnModuleDestroy,Param,ParseEnumPipe,ParseUUIDPipe,Post,Query,Req,Res,UploadedFile,UseInterceptors} from '@nestjs/common';
import {FileInterceptor} from '@nestjs/platform-express';
import {Response} from 'express';
import {defer,finalize,switchMap} from 'rxjs';
import {Type} from 'class-transformer';
import {IsInt,IsOptional,Max,Min} from 'class-validator';
import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes,randomUUID} from 'node:crypto';
import {ClassShift,Prisma,RoomType} from '@prisma/client';
import {Database} from './database';
import {AcademicService} from './academic';
import {AuthRequest,Director} from './security';
import {SettingsError,catalogCode,latinWords} from './settings-rules';
import {config} from './config';
import {canonical} from './crypto';
import {audit} from './audit';
import {ImportUploadSlots} from './import-upload';
import {CATALOG_HEADERS,catalogVersion,parseInWorker,templateParts,zipParts,XLSX_LIMIT} from './teacher-xlsx';
import {workbookParts,worksheet,XLSX_MIME} from './xlsx-workbook';
export enum CatalogKind {Subjects='subjects',Rooms='rooms',Classes='classes'}
type Kind='subjects'|'rooms'|'classes';
type RawRow={row:number;values:string[]};
type CheckedRow={roomCode?:string;teacherCode?:string;grade?:number;label?:string;shift?:ClassShift;language?:string;mainRoomId?:string;homeroomTeacherId?:string;warnings?:string[];row:number;name:string;code:string;state:string;capacity?:number;type?:RoomType;classCode?:string;classId?:string;classVersion?:number;result:'NEW'|'EXISTS'|'ERROR';issues:string[]};
type Checked={rows:CheckedRow[];yearId:string|null;fresh:number;existing:number;errors:number};
type Stored={sourceHash:string;version:string;raw:RawRow[];checked:Checked;fingerprint:string};
const key=Buffer.from(hkdfSync('sha256',config.encryptionKey,Buffer.alloc(0),'maktabcrm:catalog-import:v1',32));
const hash=(value:unknown)=>createHash('sha256').update(canonical(JSON.parse(JSON.stringify(value)))).digest('hex');
const words=(value:string)=>latinWords(value).join(' ');
const classKey=(value:string)=>words(value).replace(/ /g,'');
function catalogValue<T>(values:Record<string,T>,value:string):T|undefined{return Object.hasOwn(values,value)?values[value]:undefined}
const stateNames:Record<string,string>={faol:'ACTIVE',rejada:'PLANNED',arxivlangan:'ARCHIVED',tamirda:'REPAIR'};
const roomTypes:Record<string,RoomType>={'dars':'GENERAL','dars xona':'GENERAL','dars xonasi':'GENERAL','kompyuter':'COMPUTER','kompyuter xona':'COMPUTER','kompyuter xonasi':'COMPUTER','laboratoriya':'LAB','laboratoriya xonasi':'LAB','labaratoriya':'LAB','labaratoriya xonasi':'LAB','sport zal':'SPORT','sport zali':'SPORT','sport xona':'SPORT','sport xonasi':'SPORT','boshqa':'OTHER'};
function seal(id:string,value:Stored){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(Buffer.from(id));const json=JSON.stringify(value);if(Buffer.byteLength(json)>10*1024*1024)throw new SettingsError('Import ma’lumotlari juda katta. Faylni kichikroq qismlarga ajrating.',413);const bytes=Buffer.concat([cipher.update(json,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64')}
function unseal(id:string,value:string):Stored{const bytes=Buffer.from(value,'base64'),decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAAD(Buffer.from(id));decipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'))}
const summary={id:true,kind:true,status:true,total:true,fresh:true,existing:true,errors:true,accepted:true,version:true,expiresAt:true} as const;
class PageQuery{@IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(200) page=1}
class EmptyQuery{}
class ConfirmBody{@IsInt() @Min(1) @Max(1) version!:number}
@Injectable()
export class CatalogImportService implements OnModuleDestroy{
 private readonly cleanupTimer:NodeJS.Timeout;
 constructor(private readonly db:Database,private readonly academic:AcademicService,private readonly slots:ImportUploadSlots){this.cleanupTimer=setInterval(()=>{void this.db.catalogImport.deleteMany({where:{expiresAt:{lte:new Date()}}}).catch(()=>{})},60000);this.cleanupTimer.unref()}
 onModuleDestroy(){clearInterval(this.cleanupTimer)}
 reserve(r:AuthRequest){return this.slots.reserve(r,'catalog')}
 release(r:AuthRequest){this.slots.release(r)}
 async check(tx:Prisma.TransactionClient,r:AuthRequest,kind:Kind,raw:RawRow[]):Promise<Checked>{
  if(kind==='classes')return this.checkClasses(tx,r,raw);
  const entries=kind==='subjects'?await tx.subject.findMany({where:{schoolId:r.actor.schoolId},select:{name:true,code:true},take:20001}):await tx.room.findMany({where:{schoolId:r.actor.schoolId},select:{name:true,code:true},take:20001});
  if(entries.length>20000)throw new SettingsError('Katalog hajmi import chegarasidan oshgan. Qo‘lda qo‘shishdan foydalaning.',413);
  const names=new Map(entries.map(v=>[words(v.name),v.code])),codes=new Set(entries.map(v=>v.code.toLowerCase())),nextSuffix=new Map<string,number>();
  const needsYear=kind==='rooms'&&raw.some(v=>v.values[3]?.trim());
  const year=needsYear?await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,status:'ACTIVE'},select:{id:true}}):null;
  const classes=year?await tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id,active:true},select:{id:true,code:true,capacity:true,version:true,mainRoomId:true},take:10001}):[];
  if(classes.length>10000)throw new SettingsError('Sinf ro‘yxati juda katta.',413);
  const byClass=new Map<string,typeof classes>();for(const c of classes){const k=classKey(c.code);byClass.set(k,[...(byClass.get(k)||[]),c])}
  const usedClasses=new Set<string>(),rows:CheckedRow[]=[];
  for(const rawRow of raw){
   const values=rawRow.values.map(v=>v.trim()),name=values[0],state=catalogValue(stateNames,words(values[kind==='rooms'?4:1]||'faol'));
   const row:CheckedRow={row:rawRow.row,name,code:'',state:state||'',result:'NEW',issues:[]};
   if(!name||name.length>100)row.issues.push('Nom majburiy, 100 belgidan oshmasin.');
   let base='';try{base=catalogCode(name,kind)}catch{row.issues.push('Nomda harf yoki raqam bo‘lsin.')}
   const known=names.get(words(name));
   if(known&&!row.issues.length){row.result='EXISTS';row.code=known;row.classCode=kind==='rooms'?values[3]:undefined;rows.push(row);continue}
   if(!state||kind==='subjects'&&state==='REPAIR')row.issues.push('Holati: faol / rejada / arxivlangan'+(kind==='rooms'?' / tamirda.':'.'));
   if(kind==='rooms'){
    const capacity=values[1]===''?24:Number(values[1]);row.capacity=capacity;row.type=catalogValue(roomTypes,words(values[2]));row.classCode=values[3];
    if(!/^\d+$/.test(values[1]||'24')||!Number.isSafeInteger(capacity)||capacity<1||capacity>5000){row.capacity=0;row.issues.push('Sig‘im 1–5000 orasidagi butun son bo‘lsin; bo‘sh bo‘lsa 24 olinadi.')}
    if(!row.type)row.issues.push('Xona turi noma’lum. Dars xona / kompyuter xona / laboratoriya / sport xonasi / boshqa deb yozing.');
    if(values[3]){const cs=byClass.get(classKey(values[3]))||[],c=cs.length===1?cs[0]:null;
     if(!c)row.issues.push('Faol o‘quv yilidagi yagona faol sinf topilmadi.');
     else{row.classId=c.id;row.classVersion=c.version;row.classCode=c.code;
      if(state!=='ACTIVE'||capacity<c.capacity)row.issues.push('Biriktirish uchun xona faol va sig‘imi sinf sig‘imidan kam bo‘lmasin.');
      if(c.mainRoomId)row.issues.push('Sinf boshqa xonaga biriktirilgan. Avval Sinflar bo‘limida biriktirishni tekshiring.');
     }
    }
   }
   const existing=names.get(words(name));
   if(row.issues.length)row.result='ERROR';
   else if(existing){row.result='EXISTS';row.code=existing}
   else if(row.classId&&usedClasses.has(row.classId)){row.result='ERROR';row.issues.push('Bu sinf faylda boshqa yangi xonaga ham biriktirilgan.')}
   else{
    let n=nextSuffix.get(base)||1,code=base+(n===1?'':n);while(codes.has(code.toLowerCase())){n++;code=base+n}
    row.code=code;nextSuffix.set(base,n+1);codes.add(code.toLowerCase());names.set(words(name),code);if(row.classId)usedClasses.add(row.classId);
   }
   rows.push(row);
  }
  return {rows,yearId:year?.id??null,fresh:rows.filter(v=>v.result==='NEW').length,existing:rows.filter(v=>v.result==='EXISTS').length,errors:rows.filter(v=>v.result==='ERROR').length};
 }
 async checkClasses(tx:Prisma.TransactionClient,r:AuthRequest,raw:RawRow[]):Promise<Checked>{
  if(raw.length>500)throw new SettingsError('Sinflar importi 500 qatordan oshmasin.',413);
  const year=await tx.academicYear.findFirst({where:{schoolId:r.actor.schoolId,status:'ACTIVE'},select:{id:true}});
  if(!year)throw new SettingsError('Avval maktab sozlamalarida faol o‘quv yilini belgilang.',409);
  const [classes,rooms,teachers]=await Promise.all([
   tx.schoolClass.findMany({where:{schoolId:r.actor.schoolId,academicYearId:year.id},select:{grade:true,label:true,code:true},take:10001}),
   tx.room.findMany({where:{schoolId:r.actor.schoolId,active:true},select:{id:true,code:true,capacity:true},take:20001}),
   tx.staffProfile.findMany({where:{schoolId:r.actor.schoolId,active:true,kind:'TEACHER'},select:{id:true,employeeNo:true},take:20001})]);
  if(classes.length>10000||rooms.length>20000||teachers.length>20000)throw new SettingsError('Tanlovlar import chegarasidan oshgan.',413);
  const known=new Map(classes.map(c=>[c.grade+':'+c.label.toUpperCase(),c.code])),seen=new Set<string>(),codes=new Set(classes.map(c=>c.code.toUpperCase()));
  const byRoom=new Map(rooms.map(v=>[v.code.toUpperCase(),v])),byTeacher=new Map(teachers.map(v=>[v.employeeNo.toUpperCase(),v]));
  const shifts:Record<string,ClassShift>={'toliq kun':'FULL_DAY','1 smena':'MORNING','2 smena':'AFTERNOON'};
  const languages:Record<string,string>={ozbek:'UZ',rus:'RU',ingliz:'EN','chet tili':'FOREIGN'};
  const rows:CheckedRow[]=raw.map(item=>{
   const v=item.values.map(x=>x.trim()),grade=Number(v[0]),label=v[1].toUpperCase(),capacity=v[2]?Number(v[2]):24;
   const row:CheckedRow={row:item.row,name:grade+label,code:grade+label,roomCode:v[4],teacherCode:v[5],grade,label,capacity,shift:catalogValue(shifts,words(v[3])),language:catalogValue(languages,words(v[6]||'o‘zbek')),state:catalogValue(stateNames,words(v[7]||'faol'))||'',result:'NEW',issues:[],warnings:[]};
   if(!/^\d+$/.test(v[0])||!Number.isInteger(grade)||grade<1||grade>11)row.issues.push('Sinf bosqichi 1–11 bo‘lishi kerak.');
   if(!/^[A-Z]{1,3}$/.test(label))row.issues.push('Sinf belgisi majburiy: A–ZZZ lotin harflari.');
   if(!/^\d+$/.test(v[2]||'24')||!Number.isInteger(capacity)||capacity<1||capacity>500){row.capacity=0;row.issues.push('Sig‘im 1–500 bo‘lsin; bo‘sh bo‘lsa 24.');}
   if(!row.shift)row.issues.push('Smena majburiy: to‘liq kun / 1-smena / 2-smena.');
   if(!row.language)row.issues.push('Ta’lim tili: o‘zbek / rus / ingliz / chet tili.');
   if(!['ACTIVE','ARCHIVED'].includes(row.state))row.issues.push('Holati: faol / arxivlangan.');
   if(v[4]){const room=byRoom.get(v[4].toUpperCase());if(!room)row.issues.push('Faol xona kodi topilmadi.');else{row.mainRoomId=room.id;row.roomCode=room.code;if(room.capacity<capacity)row.warnings!.push('Xona sig‘imi sinf sig‘imidan kichik.');}}
   if(v[5]){const teacher=byTeacher.get(v[5].toUpperCase());if(!teacher)row.issues.push('Faol o‘qituvchi kodi topilmadi.');else {row.homeroomTeacherId=teacher.id;row.teacherCode=teacher.employeeNo;}}
   const identity=grade+':'+label;
   if(seen.has(identity))row.issues.push('Sinf faylda takrorlangan.');seen.add(identity);
   if(row.issues.length)row.result='ERROR';
   else if(known.has(identity)){row.result='EXISTS';row.code=known.get(identity)!;}
   else if(codes.has(row.code)){row.result='ERROR';row.issues.push('Avtomatik kod boshqa mavjud sinf kodi bilan band.');}
   return row;
  });
  return {rows,yearId:year.id,fresh:rows.filter(v=>v.result==='NEW').length,existing:rows.filter(v=>v.result==='EXISTS').length,errors:rows.filter(v=>v.result==='ERROR').length};
 }
 async upload(r:AuthRequest,kind:Kind,file:{originalname:string;size:number;buffer:Buffer}|undefined){
  if(!file||file.size>XLSX_LIMIT||file.originalname.length>200||!file.originalname.toLowerCase().endsWith('.xlsx')){file?.buffer.fill(0);throw new SettingsError('Faqat .xlsx formatidagi Excel fayli, 5 MiBgacha.')}
  const sourceHash=createHash('sha256').update(file.buffer).digest('hex');let values:string[][];
  try{values=await parseInWorker(file.buffer,kind)}catch{throw new SettingsError('Excel tuzilishi noto‘g‘ri. Yangi shablonni oling; barcha kataklar matn bo‘lsin. Formula, makros, tashqi bog‘lanish va yashirin satr/ustun qabul qilinmaydi.')}finally{file.buffer.fill(0)}
  const raw=values.map((values,i)=>({row:i+2,values})).filter(v=>v.values.some(s=>s.trim()));
  if(!raw.length)throw new SettingsError('Malumotlar varag‘i bo‘sh. Qatorlarni shu varaqning 2-satridan kiriting. Namuna varag‘i import qilinmaydi.');
  if(raw.some(r=>r.values.some(v=>v.length>200)))throw new SettingsError('Har bir katak 200 belgidan oshmasin; nomlar ko‘pi bilan 100 belgi.');
  return this.academic.write(r,async tx=>{
   await tx.catalogImport.deleteMany({where:{expiresAt:{lte:new Date()}}});
   const checked=await this.check(tx,r,kind,raw),id=randomUUID(),version=catalogVersion(kind);
   const result=await tx.catalogImport.create({data:{id,schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId,kind,status:checked.fresh?'READY':'INVALID',sourceHash,templateVersion:version,encryptedPreview:seal(id,{sourceHash,version,raw,checked,fingerprint:hash(checked)}),total:raw.length,fresh:checked.fresh,existing:checked.existing,errors:checked.errors,expiresAt:new Date(Date.now()+30*60000)},select:summary});
   await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'CATALOG_IMPORT_CHECKED',entityId:id,after:{kind,total:result.total,fresh:result.fresh,existing:result.existing,errors:result.errors}});return result;
  });
 }
 private async owned(tx:Prisma.TransactionClient,r:AuthRequest,kind:Kind,id:string){const job=await tx.catalogImport.findFirst({where:{id,kind,schoolId:r.actor.schoolId,actorId:r.actor.id,sessionId:r.sessionId}});if(!job)throw new NotFoundException();if(job.expiresAt<=new Date())throw new SettingsError('Oldindan ko‘rish muddati tugagan. Faylni qayta yuklang.',410);return job}
 private stored(job:{id:string;sourceHash:string;templateVersion:string;encryptedPreview:string|null},kind:Kind){
  if(!job.encryptedPreview)throw new SettingsError('Bu import yakunlangan yoki bekor qilingan.',409);
  const stored=unseal(job.id,job.encryptedPreview);if(stored.sourceHash!==job.sourceHash||stored.version!==job.templateVersion||stored.version!==catalogVersion(kind)||hash(stored.checked)!==stored.fingerprint)throw new SettingsError('Import ma’lumotlari o‘zgargan. Faylni qayta tekshiring.',409);return stored;
 }
 current(r:AuthRequest,kind:Kind){return this.academic.write(r,tx=>tx.catalogImport.findFirst({where:{kind,actorId:r.actor.id,schoolId:r.actor.schoolId,sessionId:r.sessionId,status:{in:['READY','INVALID','COMPLETED']},expiresAt:{gt:new Date()}},orderBy:[{createdAt:'desc'},{id:'desc'}],select:summary}))}
 preview(r:AuthRequest,kind:Kind,id:string,page:number){return this.academic.write(r,async tx=>{const job=await this.owned(tx,r,kind,id),rows=job.encryptedPreview?this.stored(job,kind).checked.rows:[];return {...Object.fromEntries(Object.keys(summary).map(k=>[k,job[k as keyof typeof job]])),rows:rows.slice((page-1)*25,page*25),page,pages:Math.max(1,Math.ceil(rows.length/25))}})}
 confirm(r:AuthRequest,kind:Kind,id:string,version:number){return this.academic.write(r,async tx=>{
  const job=await this.owned(tx,r,kind,id);if(job.status==='COMPLETED')return {id,status:job.status,accepted:job.accepted,existing:job.existing,errors:job.errors};
  if(job.status!=='READY'||job.version!==version)throw new SettingsError('Import tayyor emas. Qayta tekshiring.',409);
  const stored=this.stored(job,kind),checked=await this.check(tx,r,kind,stored.raw);
  if(hash(checked)!==stored.fingerprint)throw new SettingsError('Baza yoki sinf ma’lumotlari o‘zgargan. Faylni qayta yuklab tekshiring.',409);
  const fresh=checked.rows.filter(v=>v.result==='NEW'),created=fresh.map(row=>({id:randomUUID(),row}));
  for(let from=0;from<created.length;from+=500){const batch=created.slice(from,from+500);
   if(kind==='subjects')await tx.subject.createMany({data:batch.map(({id,row})=>({id,schoolId:r.actor.schoolId,name:row.name,code:row.code,state:row.state,active:row.state==='ACTIVE'}))});
   else if(kind==='classes')await tx.schoolClass.createMany({data:batch.map(({id,row})=>({id,schoolId:r.actor.schoolId,academicYearId:checked.yearId!,code:row.code,grade:row.grade!,label:row.label!,capacity:row.capacity!,shift:row.shift!,language:row.language!,mainRoomId:row.mainRoomId??null,homeroomTeacherId:row.homeroomTeacherId??null,active:row.state==='ACTIVE'}))});
   else await tx.room.createMany({data:batch.map(({id,row})=>({id,schoolId:r.actor.schoolId,name:row.name,code:row.code,state:row.state,active:row.state==='ACTIVE',capacity:row.capacity!,type:row.type!}))});
  }
  const assignments=created.filter(x=>x.row.classId).map(({id,row})=>({id:row.classId!,roomId:id,version:row.classVersion!}));
  if(assignments.length){const changed=await tx.$executeRaw`UPDATE "SchoolClass" c SET "mainRoomId"=d."roomId"::uuid,version=c.version+1 FROM jsonb_to_recordset(${JSON.stringify(assignments)}::jsonb) AS d(id text,"roomId" text,version integer) WHERE c.id=d.id::uuid AND c."schoolId"=${r.actor.schoolId} AND c."academicYearId"=${checked.yearId}::uuid AND c.version=d.version AND c.active AND c."mainRoomId" IS NULL`;if(changed!==assignments.length)throw new SettingsError('Sinf ma’lumoti o‘zgargan. Faylni qayta tekshiring.',409)}
  await tx.catalogImport.update({where:{id},data:{status:'COMPLETED',encryptedPreview:null,accepted:fresh.length,version:{increment:1}}});
  await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'CATALOG_IMPORT_COMMITTED',entityId:id,after:{kind,accepted:fresh.length,existing:checked.existing,errors:checked.errors,createdIds:created.map(v=>v.id),assignments:assignments.map(v=>({classId:v.id,beforeRoomId:null,afterRoomId:v.roomId}))}});
  return {id,status:'COMPLETED',accepted:fresh.length,existing:checked.existing,errors:checked.errors};
 })}
 cancel(r:AuthRequest,kind:Kind,id:string,version:number){return this.academic.write(r,async tx=>{const job=await this.owned(tx,r,kind,id);if(job.status==='COMPLETED'||job.version!==version)throw new SettingsError('Bu importni bekor qilib bo‘lmaydi.',409);await tx.catalogImport.update({where:{id},data:{status:'CANCELLED',encryptedPreview:null,version:{increment:1}}});return {id,status:'CANCELLED'}})}
 async errors(r:AuthRequest,kind:Kind,id:string){const rows=await this.academic.write(r,async tx=>{const stored=this.stored(await this.owned(tx,r,kind,id),kind),raw=new Map(stored.raw.map(v=>[v.row,v.values]));return stored.checked.rows.filter(v=>v.result==='ERROR').map(row=>[String(row.row),...raw.get(row.row)!,row.issues.join(' ')])});return zipParts(workbookParts([{name:'Xatolar',xml:worksheet([['Excel satri',...CATALOG_HEADERS[kind],'Xato sababi'],...rows],[14,...CATALOG_HEADERS[kind].map(()=>28),70],16*1024*1024)}]))}
}
@Injectable()
class CatalogUploadLimit implements NestInterceptor{
 constructor(private readonly imports:CatalogImportService){}
 intercept(context:ExecutionContext,next:CallHandler){const r=context.switchToHttp().getRequest<AuthRequest&{file?:{buffer:Buffer}}>();let reserved=false;return defer(async()=>{await this.imports.reserve(r);reserved=true;return true}).pipe(switchMap(()=>next.handle()),finalize(()=>{r.file?.buffer.fill(0);if(reserved)this.imports.release(r)}))}
}
const kindPipe=new ParseEnumPipe(CatalogKind);
@Controller('imports/catalog/:kind') @Director()
export class CatalogImportController{
 constructor(private readonly imports:CatalogImportService,private readonly academic:AcademicService){}
 @Get('template') async template(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Query()_q:EmptyQuery,@Res()res:Response){await this.academic.write(r,async()=>{});const bytes=await zipParts(templateParts([],kind));res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="'+(kind==='subjects'?'fanlar':kind==='classes'?'sinflar':'xonalar')+'-v1.xlsx"');res.send(bytes)}
 @Post() @UseInterceptors(CatalogUploadLimit,FileInterceptor('file',{limits:{fileSize:XLSX_LIMIT,files:1,fields:0,parts:2,headerPairs:100}}))
 upload(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Query()_q:EmptyQuery,@UploadedFile()file:{originalname:string;size:number;buffer:Buffer}|undefined){return this.imports.upload(r,kind,file)}
 @Get('current') async current(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Query()_q:EmptyQuery){return {job:await this.imports.current(r,kind)}}
 @Get(':id') preview(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Param('id',new ParseUUIDPipe())id:string,@Query()q:PageQuery){return this.imports.preview(r,kind,id,q.page)}
 @Get(':id/errors') async errors(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Param('id',new ParseUUIDPipe())id:string,@Query()_q:EmptyQuery,@Res()res:Response){const bytes=await this.imports.errors(r,kind,id);res.type(XLSX_MIME).setHeader('Content-Disposition','attachment; filename="import-xatolari.xlsx"');res.send(bytes)}
 @Post(':id/confirm') confirm(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Param('id',new ParseUUIDPipe())id:string,@Body()b:ConfirmBody,@Query()_q:EmptyQuery){return this.imports.confirm(r,kind,id,b.version)}
 @Post(':id/cancel') cancel(@Req()r:AuthRequest,@Param('kind',kindPipe)kind:CatalogKind,@Param('id',new ParseUUIDPipe())id:string,@Body()b:ConfirmBody,@Query()_q:EmptyQuery){return this.imports.cancel(r,kind,id,b.version)}
}
