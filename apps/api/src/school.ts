import { BadRequestException, Body, ConflictException, Controller, Get, Patch, Query, Req, ForbiddenException } from '@nestjs/common';
import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { Database } from './database';
import { audit } from './audit';
import { AuthRequest, Director } from './security';
class SchoolBody {
  @IsString() @MinLength(1) @MaxLength(200) name!: string;
  @IsString() @MaxLength(40) shortName!: string;
  @IsString() @MaxLength(300) slogan!: string;
  @IsString() @Matches(/^#[0-9a-fA-F]{6}$/) color!: string;
  @IsInt() @Min(0) version!: number;
}
class AuditQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @IsUUID() actorId?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z][A-Z0-9_]{0,63}$/) action?: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict: true}) from?: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) @IsDateString({strict: true}) to?: string;
}
@Controller('school')
export class SchoolController {
  constructor(private readonly db: Database) {}
  @Get() @Director()
  get(@Req() req: AuthRequest) {return this.db.school.findUniqueOrThrow({where: {id: req.actor.schoolId}, select: {name: true, shortName: true, slogan: true, color: true, version: true}});}
  @Patch() @Director()
  async update(@Body() body: SchoolBody, @Req() req: AuthRequest) {
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.actor.id}::uuid FOR UPDATE`;
      const actor = await tx.user.findUnique({where: {id: req.actor.id}});
      const session = await tx.session.findUnique({where: {id: req.sessionId}});
      if (!actor?.active || actor.role !== 'DIRECTOR' || actor.securityVersion !== req.actor.securityVersion || !session || session.expiresAt <= new Date()) throw new ForbiddenException();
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
@Controller('audit')
export class AuditController {
  constructor(private readonly db: Database) {}
  @Get('actors') @Director()
  async actors() {
    // Deduplicate in PostgreSQL rather than loading the entire history into application memory.
    const rows = await this.db.$queryRaw<{id: string; name: string}[]>`
      SELECT "actorId" AS "id", "actorName" AS "name" FROM (
        SELECT DISTINCT ON ("actorId") "actorId", "actorName", "sequence"
        FROM "AuditEvent" WHERE "actorId" IS NOT NULL
        ORDER BY "actorId", "sequence" DESC
      ) AS latest ORDER BY "sequence" DESC LIMIT 200`;
    return {items: rows.sort((a, b) => a.name.localeCompare(b.name))};
  }
  @Get() @Director()
  async list(@Query() query: AuditQuery) {
    if (query.from && query.to && query.from > query.to) throw new BadRequestException('Boshlanish sanasi tugash sanasidan keyin bo‘lmasin.');
    // School dates are inclusive in Asia/Tashkent (UTC+05:00), regardless of server timezone.
    const start = query.from ? new Date(`${query.from}T00:00:00+05:00`) : undefined;
    const end = query.to ? new Date(new Date(`${query.to}T00:00:00+05:00`).getTime() + 86400000) : undefined;
    const rows = await this.db.auditEvent.findMany({where: {...(query.actorId ? {actorId: query.actorId} : {}), ...(query.action ? {action: query.action} : {}), ...(start || end ? {createdAt: {...(start ? {gte: start} : {}), ...(end ? {lt: end} : {})}} : {})}, take: query.limit + 1, ...(query.cursor ? {cursor: {id: query.cursor}, skip: 1} : {}), orderBy: {sequence: 'desc'}, select: {id: true, actorName: true, actorRole: true, action: true, entityId: true, before: true, after: true, reason: true, createdAt: true}});
    const more = rows.length > query.limit; const items = rows.slice(0, query.limit);
    return {items, nextCursor: more ? items.at(-1)!.id : null};
  }
}
