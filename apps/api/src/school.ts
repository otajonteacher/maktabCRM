import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Patch, Query, Req } from '@nestjs/common';
import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import {Prisma} from '@prisma/client';
import {AuditRow,auditPreview} from './audit-preview';
import { Database } from './database';
import { audit } from './audit';
import { AuthRequest, Director } from './security';
import { AcademicService } from './academic';
class SchoolBody {
  @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @IsString() @MaxLength(20) shortName!: string;
  @IsString() @MaxLength(70) slogan!: string;
  @IsString() @Matches(/^#[0-9a-fA-F]{6}$/) color!: string;
  @IsInt() @Min(0) version!: number;
}
class AuditFilters {
  @IsOptional() @IsString() @MaxLength(100) q?:string;
  @IsOptional() @IsUUID() actorId?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z][A-Z0-9_]{0,63}$/) action?: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict: true}) from?: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict: true}) to?: string;
}
class AuditQuery extends AuditFilters {
 @IsOptional() @Type(()=>Number) @IsInt() @Min(1) @Max(50) limit=20;
 @IsOptional() @IsUUID() cursor?:string;
}
class RecentAuditQuery extends AuditFilters {}
@Controller('school')
export class SchoolController {
  constructor(private readonly db: Database, private readonly academic: AcademicService) {}
  @Get() @Director()
  get(@Req() req: AuthRequest) {return this.db.school.findUniqueOrThrow({where:{id:req.actor.schoolId},select:{name:true,shortName:true,slogan:true,color:true,version:true}});}
  @Patch() @Director()
  async update(@Body() body: SchoolBody, @Req() req: AuthRequest) {
    return this.academic.write(req, async tx => {
      const old = await tx.school.findUniqueOrThrow({where: {id: req.actor.schoolId}});
      const patch = {name: body.name.trim(), shortName: body.shortName.trim(), slogan: body.slogan.trim(), color: body.color.toLowerCase()};
      if (!patch.name) throw new ConflictException();
      const updated = await tx.school.updateMany({where: {id: old.id, version: body.version}, data: {...patch, version: {increment: 1}}});
      if (!updated.count) throw new ConflictException('Sozlamalar yangilangan. Sahifani qayta oching.');
      await audit(tx, {actorId: req.actor.id, actorName: req.actor.name, actorRole: req.actor.role, action: 'SCHOOL_UPDATED', entityId: old.id, before: {name: old.name, shortName: old.shortName, slogan: old.slogan, color: old.color}, after: patch});
      return {...patch, version: old.version + 1};
    });
  }
}
@Controller('audit') @Director()
export class AuditController {
  constructor(private readonly db: Database) {}
  private scope(req:AuthRequest){return Prisma.sql`(EXISTS(SELECT 1 FROM "User" u WHERE u.id=a."actorId" AND u."schoolId"=${req.actor.schoolId}) OR (a."actorId" IS NULL AND ${req.actor.schoolId}='school'))`}
  @Get('actors')
  async actors(@Req()req:AuthRequest) {
    const rows=await this.db.$queryRaw<{id:string;name:string}[]>(Prisma.sql`
      SELECT id,name FROM(SELECT DISTINCT ON(a."actorId") a."actorId" AS id,a."actorName" AS name,a.sequence FROM "AuditEvent" a
      JOIN "User" u ON u.id=a."actorId" WHERE u."schoolId"=${req.actor.schoolId} ORDER BY a."actorId",a.sequence DESC) latest ORDER BY sequence DESC LIMIT 200`);
    return {items:rows.sort((a,b)=>a.name.localeCompare(b.name))};
  }
  private async rows(req:AuthRequest,query:AuditFilters,limit:number,cursor?:string){
    if(query.from&&query.to&&query.from>query.to)throw new BadRequestException('Boshlanish sanasi tugash sanasidan keyin bo‘lmasin.');
    const start=query.from?new Date(query.from+'T00:00:00+05:00'):null,end=query.to?new Date(new Date(query.to+'T00:00:00+05:00').getTime()+86400000):null;
    let position:bigint|undefined;
    if(cursor){const [row]=await this.db.$queryRaw<{sequence:bigint}[]>(Prisma.sql`SELECT a.sequence FROM "AuditEvent" a WHERE a.id=${cursor}::uuid AND ${this.scope(req)}`);if(!row)throw new NotFoundException();position=row.sequence}
    const q=query.q?.trim(),pattern=q?'%'+q.replace(/[\\%_]/g,'\\$&')+'%':null;
    return this.db.$queryRaw<AuditRow[]>(Prisma.sql`SELECT a.id,a."actorName",a."actorRole",a.action,a."entityId",a.before,a.after,a.reason,a."createdAt" FROM "AuditEvent" a
      WHERE ${this.scope(req)} ${position!==undefined?Prisma.sql`AND a.sequence<${position}`:Prisma.empty}
      ${query.actorId?Prisma.sql`AND a."actorId"=${query.actorId}::uuid`:Prisma.empty}
      ${query.action?Prisma.sql`AND a.action=${query.action}`:Prisma.empty}
      ${start?Prisma.sql`AND a."createdAt">=${start}`:Prisma.empty} ${end?Prisma.sql`AND a."createdAt"<${end}`:Prisma.empty}
      ${pattern?Prisma.sql`AND (a."actorName" ILIKE ${pattern} OR a."entityId" ILIKE ${pattern} OR a.after->>'name' ILIKE ${pattern} OR a.after->>'code' ILIKE ${pattern} OR a.after->>'title' ILIKE ${pattern})`:Prisma.empty}
      ORDER BY a.sequence DESC LIMIT ${limit}`);
  }
  @Get('recent')
  async recent(@Req()req:AuthRequest,@Query()query:RecentAuditQuery){
    const rows=await this.rows(req,query,10),ids=rows.filter(r=>r.action.startsWith('JOURNAL_')&&/^[0-9a-f-]{36}$/i.test(r.entityId)).map(r=>r.entityId);
    const lessons=ids.length?await this.db.journalLesson.findMany({where:{schoolId:req.actor.schoolId,id:{in:ids}},select:{id:true,scopeName:true,subjectName:true}}):[];
    const contexts=new Map(lessons.map(l=>[l.id,l.scopeName+' · '+l.subjectName]));
    return {items:rows.map(row=>{const p=auditPreview(row,contexts.get(row.entityId));return row.action.startsWith('FINANCE_')?{...p,summary:'Moliyaviy amal qayd etildi'}:p})};
  }
  @Get()
  async list(@Req()req:AuthRequest,@Query()query:AuditQuery){
    const rows=await this.rows(req,query,query.limit+1,query.cursor),items=rows.slice(0,query.limit);
    return {items:items.map(row=>{const p=auditPreview(row);return row.action.startsWith('FINANCE_')?{...p,summary:'Moliyaviy amal qayd etildi'}:p}),nextCursor:rows.length>query.limit?items.at(-1)!.id:null};
  }
}
