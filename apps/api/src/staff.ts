import {restoreMaskedPhone} from './masked-input';
import {
  Body,
  Controller,
  Get,
  HttpException,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Prisma, StaffKind } from "@prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { AcademicService } from "./academic";
import { Database } from "./database";
import { audit } from "./audit";
import { AuthRequest, Director } from "./security";
import { assertTeacherSources } from './group-sources';
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
const Code = () =>
  Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  );
export const staffMessages = {
  STAFF_DATES: "Ish tugash sanasi ish boshlanishidan oldin bo‘lmasin.",
  STAFF_SUBJECTS:
    "Fanlar faqat o‘qituvchiga biriktiriladi. Yangi biriktirish uchun faol fan tanlang.",
  STAFF_ARCHIVED: "Arxivlangan kartani avval tiklang.",
  STAFF_STATE: "Karta holati o‘zgargan. Ro‘yxatni yangilang.",
} as const;
export class StaffError extends HttpException {
  constructor(
    readonly code: keyof typeof staffMessages,
    status = 400,
  ) {
    super({ code, message: staffMessages[code] }, status);
  }
}
export class StaffBody {
  @Code()
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]{0,39}$/)
  employeeNo!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @Trim() @IsString() @MaxLength(100) middleName = "";
  @Trim() @IsString() @Matches(/^(?:|\+[1-9]\d{7,14})$/) phone = "";
  @IsEnum(StaffKind) kind!: StaffKind;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) position!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate!: string;
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  subjectIds!: string[];
}
class StaffUpdate extends StaffBody {
  @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:|\+[1-9]\d{7,14}|\+?\d{3}•{7}\d{2})$/) declare phone:string;
  @IsInt() @Min(0) version!: number;
}
class ChangeState {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
class ArchiveBody extends ChangeState {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endDate!: string;
}
class StaffQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsEnum(StaffKind) kind?: StaffKind;
  @IsOptional() @IsIn(["true", "false"]) active?: string;
}
const fields = {
  id: true,
  employeeNo: true,
  lastName: true,
  firstName: true,
  middleName: true,
  kind: true,
  position: true,
  startDate: true,
  endDate: true,
  active: true,
  version: true,
} as const;
const detailFields = {
  ...fields,
  phone: true,
  subjects: {
    where: { active: true },
    orderBy: { createdAt: "asc" as const },
    select: {
      subject: { select: { id: true, code: true, name: true, active: true } },
    },
  },
} as const;
type Detail = Prisma.StaffProfileGetPayload<{ select: typeof detailFields }>;
const snapshot = (row: Detail) => ({
  ...Object.fromEntries(
    Object.keys(fields).map((key) => [key, row[key as keyof typeof fields]]),
  ),
  subjectIds:
    row.subjects?.map((s: { subject: { id: string } }) => s.subject.id) ?? [],
});
// Contact numbers remain in the restricted profile; the audit records only the fact of a contact change.
function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value));
}
@Injectable()
export class StaffService {
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
  ) {}
  async subjects(
    tx: Prisma.TransactionClient,
    schoolId: string,
    body: StaffBody,
    retained: string[] = [],
  ) {
    if (body.kind !== "TEACHER" && body.subjectIds.length)
      throw new StaffError("STAFF_SUBJECTS");
    const rows = await tx.subject.findMany({
      where: { schoolId, id: { in: body.subjectIds } },
      select: { id: true, active: true },
    });
    if (
      rows.length !== body.subjectIds.length ||
      rows.some((row) => !row.active && !retained.includes(row.id))
    )
      throw new StaffError("STAFF_SUBJECTS");
  }
  data(body: StaffBody) {
    return {
      employeeNo: body.employeeNo,
      lastName: body.lastName,
      firstName: body.firstName,
      middleName: body.middleName,
      phone: body.phone,
      kind: body.kind,
      position: body.position,
      startDate: new Date(body.startDate + "T00:00:00Z"),
    };
  }
  async create(
    tx: Prisma.TransactionClient,
    req: AuthRequest,
    body: StaffBody,
  ) {
    await this.subjects(tx, req.actor.schoolId, body);
    const row = await tx.staffProfile.create({
      data: { schoolId: req.actor.schoolId, ...this.data(body) },
      select: detailFields,
    });
    if (body.subjectIds.length)
      await tx.staffSubject.createMany({
        data: body.subjectIds.map((subjectId) => ({
          schoolId: req.actor.schoolId,
          staffId: row.id,
          subjectId,
        })),
      });
    const result = await tx.staffProfile.findFirstOrThrow({
      where: { id: row.id, schoolId: req.actor.schoolId },
      select: detailFields,
    });
    await audit(tx, {
      actorId: req.actor.id,
      actorName: req.actor.name,
      actorRole: req.actor.role,
      action: "STAFF_CREATED",
      entityId: row.id,
      after: json(snapshot(result)),
    });
    return result;
  }
  async get(tx: Prisma.TransactionClient, schoolId: string, id: string) {
    const row = await tx.staffProfile.findFirst({
      where: { id, schoolId },
      select: detailFields,
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  update(req: AuthRequest, id: string, body: StaffUpdate) {
    return this.academic.write(req, async (tx) => {
      const old = await this.get(tx, req.actor.schoolId, id);
      this.academic.version(old, body.version);body.phone=restoreMaskedPhone(body.phone,old.phone);
      if (!old.active) throw new StaffError("STAFF_ARCHIVED", 409);
      const retained = old.subjects.map((s) => s.subject.id);
      await this.subjects(tx, req.actor.schoolId, body, retained);
      await assertTeacherSources(tx,req.actor.schoolId,id,{active:old.active,kind:body.kind,startDate:new Date(body.startDate+'T00:00:00Z'),endDate:old.endDate,subjectIds:body.subjectIds});
      await tx.staffSubject.updateMany({
        where: {
          staffId: id,
          schoolId: req.actor.schoolId,
          active: true,
          subjectId: { notIn: body.subjectIds },
        },
        data: { active: false, endedAt: new Date() },
      });
      const added = body.subjectIds.filter(
        (subjectId) => !retained.includes(subjectId),
      );
      if (added.length)
        await tx.staffSubject.createMany({
          data: added.map((subjectId) => ({
            schoolId: req.actor.schoolId,
            staffId: id,
            subjectId,
          })),
        });
      const row = await tx.staffProfile.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: { ...this.data(body), version: { increment: 1 } },
        select: detailFields,
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "STAFF_UPDATED",
        entityId: id,
        before: json(snapshot(old)),
        after: json({
          ...snapshot(row),
          ...(old.phone !== row.phone ? { contactChanged: true } : {}),
        }),
      });
      return row;
    });
  }
  state(req: AuthRequest, id: string, body: ChangeState, endDate?: string) {
    return this.academic.write(req, async (tx) => {
      const old = await this.get(tx, req.actor.schoolId, id);
      this.academic.version(old, body.version);
      const archiving = endDate !== undefined;
      if (old.active !== archiving) throw new StaffError("STAFF_STATE", 409);
      if (endDate && endDate < old.startDate.toISOString().slice(0, 10))
        throw new StaffError("STAFF_DATES");
      // Restore only a block caused by employment policy; preserve manual blocks.
      const linked=await tx.staffProfile.findUnique({where:{id},select:{user:{select:{id:true,active:true,securityVersion:true}}}}),previous=linked?.user;
      if(archiving)await assertTeacherSources(tx,req.actor.schoolId,id,{active:false,kind:old.kind,startDate:old.startDate,endDate:new Date(endDate+'T00:00:00Z'),subjectIds:old.subjects.map(s=>s.subject.id)});
      const row = await tx.staffProfile.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: {
          active: !archiving,
          endDate: archiving ? new Date(endDate + "T00:00:00Z") : null,
          version: { increment: 1 },
        },
        select: detailFields,
      });
      if(previous){const current=await tx.user.findUniqueOrThrow({where:{id:previous.id},select:{active:true,securityVersion:true}});if(current.securityVersion!==previous.securityVersion)await audit(tx,{actorId:req.actor.id,actorName:req.actor.name,actorRole:req.actor.role,action:'USER_SECURITY_CHANGED',entityId:previous.id,before:{active:previous.active},after:{active:current.active,version:current.securityVersion,operation:'EMPLOYMENT_POLICY'},reason:body.reason});}
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: archiving ? "STAFF_ARCHIVED" : "STAFF_RESTORED",
        entityId: id,
        before: json(snapshot(old)),
        after: json(snapshot(row)),
        reason: body.reason,
      });
      return row;
    });
  }
}
@Controller("staff")
@Director()
export class StaffController {
  constructor(
    private readonly db: Database,
    private readonly service: StaffService,
    private readonly academic: AcademicService,
  ) {}
  @Get("summary") async summary(@Req() req: AuthRequest) {
    const where = { schoolId: req.actor.schoolId, active: true };
    const [teachers, others, archived] = await this.db.$transaction([
      this.db.staffProfile.count({ where: { ...where, kind: "TEACHER" } }),
      this.db.staffProfile.count({ where: { ...where, kind: "STAFF" } }),
      this.db.staffProfile.count({
        where: { schoolId: req.actor.schoolId, active: false },
      }),
    ]);
    return { total: teachers + others, teachers, others, archived };
  }
  @Get() async list(@Req() req: AuthRequest, @Query() query: StaffQuery) {
    const where: Prisma.StaffProfileWhereInput = {
      schoolId: req.actor.schoolId,
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.active ? { active: query.active === "true" } : {}),
      ...(query.q
        ? {
            OR: ["employeeNo", "lastName", "firstName", "middleName"].map(
              (key) => ({ [key]: { contains: query.q, mode: "insensitive" } }),
            ),
          }
        : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.staffProfile.findMany({
        where,
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          ...fields,
          _count: { select: { subjects: { where: { active: true } } } },
        },
      }),
      this.db.staffProfile.count({ where }),
    ]);
    return {
      items: rows.slice(0, query.limit),
      total,
      nextCursor: rows.length > query.limit ? rows[query.limit - 1].id : null,
    };
  }
  @Get(":id") detail(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.get(this.db, req.actor.schoolId, id);
  }
  @Post() create(@Req() req: AuthRequest, @Body() body: StaffBody) {
    return this.academic.write(req, (tx) => this.service.create(tx, req, body));
  }
  @Patch(":id") update(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: StaffUpdate,
  ) {
    return this.service.update(req, id, body);
  }
  @Post(":id/archive") archive(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ArchiveBody,
  ) {
    return this.service.state(req, id, body, body.endDate);
  }
  @Post(":id/restore") restore(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ChangeState,
  ) {
    return this.service.state(req, id, body);
  }
}
