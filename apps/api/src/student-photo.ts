import {Body,CallHandler,Controller,Delete,ExecutionContext,Get,Injectable,NestInterceptor,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req,Res,UploadedFile,UseInterceptors} from '@nestjs/common';
import {FileInterceptor} from '@nestjs/platform-express';
import {Response} from 'express';
import {finalize} from 'rxjs';
import {Type} from 'class-transformer';
import {IsInt,Min} from 'class-validator';
import {AcademicService,AcademicError} from './academic';
import {Database} from './database';
import {AuthRequest,Director} from './security';
import {SettingsError} from './settings-rules';
import {brandImage} from './branding';
import {audit} from './audit';
class PhotoVersion {@Type(()=>Number) @IsInt() @Min(0) version!:number}
const active=new Set<string>();
@Injectable()
class PhotoLimit implements NestInterceptor {
 intercept(c:ExecutionContext,next:CallHandler){const r=c.switchToHttp().getRequest<AuthRequest&{file?:{buffer:Buffer}}>();if(active.has(r.actor.id)||active.size>=2)throw new SettingsError('Rasm qayta ishlanmoqda.',429);active.add(r.actor.id);return next.handle().pipe(finalize(()=>{r.file?.buffer.fill(0);active.delete(r.actor.id)}))}
}
@Controller('students/directory') @Director()
export class StudentPhotoController {
 constructor(private readonly db:Database,private readonly academic:AcademicService){}
 @Get(':id/photo') async get(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Res()res:Response){const row=await this.db.student.findFirst({where:{id,schoolId:r.actor.schoolId},select:{photoBytes:true}});if(!row?.photoBytes)throw new NotFoundException();const bytes=Buffer.from(row.photoBytes);const clear=()=>bytes.fill(0);res.once('finish',clear);res.once('close',clear);res.type('image/png').setHeader('Content-Disposition','inline; filename="student-photo.png"');res.send(bytes)}
 @Post(':id/photo') @UseInterceptors(PhotoLimit,FileInterceptor('file',{limits:{fileSize:1048576,files:1,fields:0,parts:2,headerPairs:100}})) async upload(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Query()q:PhotoVersion,@UploadedFile()file?:{buffer:Buffer;originalname:string;size:number}){
  if(!file||file.size>1048576||! /\.(?:png|jpe?g|webp)$/i.test(file.originalname))throw new SettingsError('PNG, JPEG yoki WebP rasmi, 1 MiBgacha.');
  // Reject SVG and unrelated content before the isolated raster decoder.
  const b=file.buffer,png=b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpeg=b[0]===255&&b[1]===216,webp=b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';if(!png&&!jpeg&&!webp)throw new SettingsError('Rasm mazmuni noto‘g‘ri.');
  if(!await this.db.student.count({where:{id,schoolId:r.actor.schoolId}}))throw new NotFoundException();
  const image=await brandImage(b,'square').catch(()=>{throw new SettingsError('Rasm ochilmadi. PNG, JPEG yoki WebP, 1 MiBgacha va 4096×4096 gacha bo‘lsin.')}),stored=new Uint8Array(image.bytes);
  try{return await this.academic.write(r,async tx=>{const old=await tx.student.findFirst({where:{id,schoolId:r.actor.schoolId},select:{id:true,version:true,photoVersion:true}});if(!old)throw new NotFoundException();this.academic.version(old,q.version);const row=await tx.student.update({where:{id,schoolId:r.actor.schoolId,version:q.version},data:{photoBytes:stored,photoVersion:{increment:1},version:{increment:1}},select:{id:true,version:true,photoVersion:true}});await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STUDENT_PHOTO_UPDATED',entityId:id,after:{photoVersion:row.photoVersion}});return row})}finally{stored.fill(0);image.bytes.fill(0);image.icon?.fill(0)}
 }
 @Delete(':id/photo') remove(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:PhotoVersion){return this.academic.write(r,async tx=>{const old=await tx.student.findFirst({where:{id,schoolId:r.actor.schoolId},select:{id:true,version:true}});if(!old)throw new NotFoundException();if(old.version!==b.version)throw new AcademicError('STALE',409);const row=await tx.student.update({where:{id,schoolId:r.actor.schoolId,version:b.version},data:{photoBytes:null,photoVersion:0,version:{increment:1}},select:{id:true,version:true,photoVersion:true}});await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'STUDENT_PHOTO_REMOVED',entityId:id,after:{hasPhoto:false}});return row})}
}
