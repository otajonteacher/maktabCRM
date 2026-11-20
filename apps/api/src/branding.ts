import {Body,Controller,Get,Patch,Post,Req,Res,Query,UploadedFiles,UploadedFile,UseInterceptors,Injectable,NestInterceptor,ExecutionContext,CallHandler} from '@nestjs/common';
import {FileFieldsInterceptor,FileInterceptor} from '@nestjs/platform-express';
import {IsString,MaxLength,MinLength,Matches,IsInt,Min,IsIn,IsOptional} from 'class-validator';
import {Type} from 'class-transformer';
import {Worker} from 'node:worker_threads';
import {join} from 'node:path';
import {Response} from 'express';
import {finalize} from 'rxjs';
import {Database} from './database';
import {AcademicService} from './academic';
import {AuthRequest,Director,Public,Authenticated} from './security';
import {SettingsError} from './settings-rules';
type Upload={buffer:Buffer};
type Images={square?:Upload[];wide?:Upload[]};
const active=new Set<string>();
@Injectable()
class BrandUploadLimit implements NestInterceptor{
 intercept(c:ExecutionContext,next:CallHandler){const r=c.switchToHttp().getRequest<AuthRequest&{file?:Upload;files?:Images}>();if(active.has(r.actor.id)||active.size>=2)throw new SettingsError('Rasm qayta ishlanmoqda. Biroz kuting.',429);active.add(r.actor.id);return next.handle().pipe(finalize(()=>{r.file?.buffer.fill(0);Object.values(r.files??{}).flat().forEach(f=>f.buffer.fill(0));active.delete(r.actor.id)}))}
}
export function brandImage(bytes:Buffer,kind:'square'|'wide'|'document'):Promise<{bytes:Buffer;icon:Buffer|null;color:string}>{return new Promise((resolve,reject)=>{
 const worker=new Worker(join(__dirname,__filename.endsWith('.js')?'brand-image-worker.js':'../dist/brand-image-worker.js'),{workerData:{bytes,kind},resourceLimits:{maxOldGenerationSizeMb:64}});let done=false;
 const end=(error?:Error,result?:{bytes:Uint8Array;icon:Uint8Array|null;color:string})=>{if(done)return;done=true;clearTimeout(timer);void worker.terminate();if(error)reject(error);else resolve({bytes:Buffer.from(result!.bytes),icon:result!.icon?Buffer.from(result!.icon):null,color:result!.color})};
 const timer=setTimeout(()=>end(new SettingsError('Rasmni qayta ishlab bo‘lmadi. Boshqa rasm tanlang.')),5000);
 worker.once('message',m=>m.error?end(new SettingsError('PNG, JPEG, WebP yoki oddiy SVG tanlang; hajm 1 MiB, o‘lcham 4096×4096 dan oshmasin.')):end(undefined,m));worker.once('error',()=>end(new SettingsError('Rasmni qayta ishlab bo‘lmadi.')));worker.once('exit',()=>{if(!done)end(new SettingsError('Rasmni qayta ishlab bo‘lmadi.'))});
})}
class BrandBody{
 @IsString() @MinLength(1) @MaxLength(80) name!:string;
 @IsString() @MaxLength(20) shortName!:string;
 @IsString() @MaxLength(70) slogan!:string;
 @Matches(/^#[0-9a-fA-F]{6}$/) color!:string;
 @IsIn(['DARK','LIGHT']) menuTheme!:string;
 @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) menuBackground?:string;
 @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) menuActiveColor?:string;
 @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) buttonColor?:string;
 @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) logoBackground?:string;
 @Type(()=>Number) @IsInt() @Min(0) version!:number;
 @IsOptional() @IsIn(['true','false']) removeSquare?:string;
 @IsOptional() @IsIn(['true','false']) removeWide?:string;
}
class LogoQuery{@IsIn(['square','wide','favicon']) kind='square';@IsOptional() @Matches(/^\d{1,10}$/) v?:string}
class EmptyBrandQuery{}
class PreviewBody{@IsIn(['square','wide']) kind='square'}
export const brandSelect={name:true,shortName:true,slogan:true,color:true,menuTheme:true,menuBackground:true,menuActiveColor:true,buttonColor:true,logoBackground:true,brandingConfigured:true,version:true} as const;
type BrandDto={name:string;shortName:string;slogan:string;color:string;menuTheme:string;menuBackground:string;menuActiveColor:string;buttonColor:string;logoBackground:string;brandingConfigured:boolean;version:number;hasSquare:boolean;hasWide:boolean};
export async function schoolBrand(db:Database|Parameters<Parameters<AcademicService['write']>[1]>[0],id:string){
 const [row]=await db.$queryRaw<BrandDto[]>`SELECT name,"shortName",slogan,color,"menuTheme","menuBackground","menuActiveColor","buttonColor","logoBackground","brandingConfigured",version,("logoSquare" IS NOT NULL) AS "hasSquare",("logoWide" IS NOT NULL) AS "hasWide" FROM "School" WHERE id=${id}`;
 if(!row)throw new SettingsError('Maktab topilmadi.',404);return row;
}

@Controller('school') @Director()
export class BrandController{
 constructor(private readonly db:Database,private readonly academic:AcademicService){}
 @Get('brand') get(@Req()r:AuthRequest){return this.academic.write(r,tx=>schoolBrand(tx,r.actor.schoolId))}
 @Get('logo/color') @UseInterceptors(BrandUploadLimit) async color(@Req()r:AuthRequest){const s=await this.academic.write(r,tx=>tx.school.findUniqueOrThrow({where:{id:r.actor.schoolId},select:{logoSquare:true}}));if(!s.logoSquare)throw new SettingsError('Avval kvadrat logo yuklang.');const result=await brandImage(Buffer.from(s.logoSquare),'square');return {color:result.color}}
 @Post('logo/preview') @UseInterceptors(BrandUploadLimit,FileInterceptor('file',{limits:{fileSize:1048576,files:1,fields:1,parts:2,fieldSize:100}}))
 async preview(@UploadedFile()file:Upload|undefined,@Body()b:PreviewBody){if(!file)throw new SettingsError('Logo faylini tanlang.');const result=await brandImage(file.buffer,b.kind as 'square'|'wide');return {dataUrl:'data:image/png;base64,'+result.bytes.toString('base64'),color:result.color}}
 @Patch('brand') @UseInterceptors(BrandUploadLimit,FileFieldsInterceptor([{name:'square',maxCount:1},{name:'wide',maxCount:1}],{limits:{fileSize:1048576,files:2,fields:13,parts:15,fieldSize:1000}}))
 async save(@Req()r:AuthRequest,@UploadedFiles()files:Images,@Body()b:BrandBody){
  if(!b.name.trim())throw new SettingsError('Maktab nomini kiriting.');
  const square=files?.square?.[0]?await brandImage(files.square[0].buffer,'square'):null,wide=files?.wide?.[0]?await brandImage(files.wide[0].buffer,'wide'):null;
  return this.academic.write(r,async tx=>{
   const old=await schoolBrand(tx,r.actor.schoolId);this.academic.version(old,b.version);
   const saved=await tx.school.update({where:{id:r.actor.schoolId},data:{name:b.name.trim(),shortName:b.shortName.trim(),slogan:b.slogan.trim(),color:b.color.toLowerCase(),menuTheme:b.menuTheme,menuBackground:b.menuBackground?.toLowerCase()??old.menuBackground,menuActiveColor:b.menuActiveColor?.toLowerCase()??old.menuActiveColor,buttonColor:b.buttonColor?.toLowerCase()??old.buttonColor,logoBackground:b.logoBackground?.toLowerCase()??old.logoBackground,brandingConfigured:true,version:{increment:1},...(square?{logoSquare:new Uint8Array(square.bytes),favicon:square.icon?new Uint8Array(square.icon):null}:b.removeSquare==='true'?{logoSquare:null,favicon:null}:{}),...(wide?{logoWide:new Uint8Array(wide.bytes)}:b.removeWide==='true'?{logoWide:null}:{})},select:{id:true,...brandSelect}});
   // Only metadata enters the append-only audit chain; image bytes are never included.
   await this.academic.record(tx,r,'SCHOOL_UPDATED',{...saved,hasSquare:square?true:b.removeSquare==='true'?false:old.hasSquare,hasWide:wide?true:b.removeWide==='true'?false:old.hasWide},old);
   return schoolBrand(tx,r.actor.schoolId);
  });
 }
}
@Controller('branding') @Public()
export class PublicBrandController{
 constructor(private readonly db:Database){}
 // Intentionally public identity for the login screen; no arbitrary school selector or private DTO.
 @Get() async get(@Query()_q:EmptyBrandQuery){return schoolBrand(this.db,'school')}
 @Get('logo') logo(@Query()q:LogoQuery,@Res()res:Response){return sendSchoolLogo(this.db,'school',q,res)}
}

async function sendSchoolLogo(db:Database,schoolId:string,q:LogoQuery,res:Response){
  const s=await db.school.findUniqueOrThrow({where:{id:schoolId},select:{logoSquare:true,logoWide:true,favicon:true}}),bytes=q.kind==='wide'?s.logoWide:q.kind==='favicon'?s.favicon:s.logoSquare;
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');if(!bytes){if(q.kind==='favicon'){const b=await db.school.findUniqueOrThrow({where:{id:schoolId},select:{shortName:true,name:true,logoBackground:true}}),mark=(b.shortName||b.name).trim().split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').replace(/[^\p{L}\p{N}]/gu,'').toUpperCase()||'M',color=/^#[0-9a-f]{6}$/i.test(b.logoBackground)?b.logoBackground:'#14213d',l=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((v,n,i)=>v+n*[.2126,.7152,.0722][i],0),ink=l>.179?'black':'white';res.type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${color}"/><text x="32" y="41" text-anchor="middle" font-size="27" font-family="sans-serif" fill="${ink}">${mark}</text></svg>`);return}res.status(404).end();return}res.type('png').send(Buffer.from(bytes));
}
// Authenticated workspaces never choose an arbitrary school or use another
// school's public login identity. Only the current actor's school is served.
@Controller('school/identity') @Authenticated()
export class SchoolIdentityController {
 constructor(readonly db:Database){}
 @Get() identity(@Req()r:AuthRequest,@Query()_q:EmptyBrandQuery){return schoolBrand(this.db,r.actor.schoolId)}
 @Get('logo') logo(@Req()r:AuthRequest,@Query()q:LogoQuery,@Res()res:Response){return sendSchoolLogo(this.db,r.actor.schoolId,q,res)}
}
