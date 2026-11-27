import { allowedOperationalPage, operationalAction, studentStatusPage } from "./operational-page-permissions";
import {restoreMaskedPhone} from './masked-input';
import {SettingsError} from './settings-rules';
import {guardianByPhone} from './guardian-identity';
import {
  Body,
  BadRequestException,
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
  Res,
} from "@nestjs/common";
import { Response } from "express";
import { StudentExportRequest, StudentExportService } from "./student-export";
import { XLSX_MIME } from "./xlsx-workbook";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import {
  GuardianRelationship,
  Prisma,
  StudentGender,
  StudentStatus,
} from "@prisma/client";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { AuthRequest, Director } from "./security";
import { audit } from "./audit";
import {
  dateOnly,
  enrollmentPeak,
  nextDate,
  schoolToday,
} from "./student-rules";
const messages = {
  STUDENT_DATE:
    "Tug‘ilgan yoki qabul sanasini tekshiring. Sana kelajakda bo‘lmasin.",
  STUDENT_BIRTH: "Sinfga qabul qilish uchun tug‘ilgan sana kerak.",
  STUDENT_CLASS:
    "Faol sinf va ochiq o‘quv yilini tanlang. Qabul sanasi o‘quv yiliga mos bo‘lsin.",
  STUDENT_CAPACITY: "Tanlangan davrda sinfda bo‘sh o‘rin qolmagan.",
  STUDENT_HISTORY:
    "Sinf tarixi mavjud. O‘tish sanasi oxirgi qabul sanasidan keyin bo‘lsin; yopilgan tarixni qayta yozish mumkin emas.",
  STUDENT_STATE:
    "Bu holatdan tanlangan amalga o‘tish mumkin emas. Qayta qabul uchun kartani avval qabulga tayyor holatga tiklang.",
  GUARDIAN_LINK:
    "O‘quvchiga bitta faol ota-ona yoki vasiy bog‘lanadi. Avval eski bog‘lanishni bekor qiling.",
  GUARDIAN_IN_USE:
    "Vasiy faol o‘quvchi bog‘lanishlariga ega. Avval ularni bekor qiling.",
  GUARDIAN_PHONE: "Vasiyni bog‘lashdan oldin asosiy telefonini kiriting.",
} as const;
export class StudentError extends HttpException {
  constructor(
    readonly code: keyof typeof messages,
    status = 400,
  ) {
    super({ code, message: messages[code] }, status);
  }
}
const Trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
class Names {
  @Trim() @IsString() @MinLength(1) @MaxLength(100) lastName!: string;
  @Trim() @IsString() @MinLength(1) @MaxLength(100) firstName!: string;
  @Trim() @IsString() @MaxLength(100) middleName = "";
}
export class StudentBody extends Names {
  @IsOptional()
  @Matches(/^(?:19|20)\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  birthDate?: string | null;
  @IsEnum(StudentGender) gender: StudentGender = StudentGender.UNKNOWN;
}
class StudentUpdate extends StudentBody {
  @IsInt() @Min(0) version!: number;
}
class ReasonBody {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
class InitialEnrollment {
  @IsUUID() classId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startDate!: string;
}
class EnrollmentBody extends InitialEnrollment {
  @IsInt() @Min(0) version!: number;
  @Trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
class StateBody extends ReasonBody {
  @IsIn(["READY", "PAUSED", "WITHDRAWN", "GRADUATED"]) status!: StudentStatus;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date!: string;
}
export class GuardianBody extends Names {
  @Trim()
  @IsString()
  @MaxLength(20)
  @Matches(/^(?:|\+[1-9][0-9]{7,14})$/)
  phone = "";
  @Trim()
  @IsString()
  @MaxLength(20)
  @Matches(/^(?:|\+[1-9][0-9]{7,14})$/)
  secondaryPhone = "";
  @Trim()
  @IsString()
  @MaxLength(254)
  @ValidateIf((_object, value) => value !== "")
  @IsEmail({ allow_utf8_local_part: false })
  email = "";
  @Trim()
  @IsString()
  @Transform(({value})=>typeof value==='string'?value.replace(/^https:\/\/t\.me\/([A-Za-z][A-Za-z0-9_]{4,31})\/?$/, '@$1'):value)
  @MaxLength(33)
  @Matches(/^(?:|@[A-Za-z][A-Za-z0-9_]{4,31})$/)
  telegram = "";
}
export class GuardianContact extends GuardianBody {
  @Trim()
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  @Matches(/^\+[1-9][0-9]{7,14}$/)
  declare phone: string;
  @IsIn(["FATHER", "MOTHER", "GUARDIAN"])
  relationship!: GuardianRelationship;
}
class StudentCreate extends StudentBody {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => GuardianContact)
  guardian!: GuardianContact;
  @ValidateIf((_object, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => InitialEnrollment)
  enrollment?: InitialEnrollment;
}
class ContactBody extends ReasonBody {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => GuardianContact)
  guardian!: GuardianContact;
}
class GuardianUpdate extends GuardianBody {
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:|\+[1-9]\d{7,14}|\+?\d{3}•{7}\d{2})$/) declare phone:string;
 @Transform(({value})=>typeof value==='string'?value.replace(/[\s()-]/g,''):value) @Matches(/^(?:|\+[1-9]\d{7,14}|\+?\d{3}•{7}\d{2})$/) declare secondaryPhone:string;
  @IsInt() @Min(0) version!: number;
  @IsBoolean() active!: boolean;
}
class GuardianLinkBody extends ReasonBody {
  @IsUUID() guardianId!: string;
  @IsIn(["FATHER", "MOTHER", "GUARDIAN"]) relationship!: GuardianRelationship;
  @IsBoolean() primaryContact!: boolean;
  @IsBoolean() financialAccess!: boolean;
  @IsBoolean() notifications!: boolean;
}
class ListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @IsUUID() cursor?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
class StudentQuery extends ListQuery {
  @IsOptional() @IsEnum(StudentStatus) status?: StudentStatus;
  @IsOptional() @IsUUID() classId?: string;
}
class GuardianQuery extends ListQuery {
  @IsOptional() @IsIn(["true", "false"]) active?: string;
}
class EnrollmentQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 25;
  @IsOptional() @IsUUID() cursor?: string;
}
const profileSelect = {
  id: true,
  studentNo: true,
  lastName: true,
  firstName: true,
  middleName: true,
  gender: true,
  status: true,
  version: true,
} as const;
const detailSelect = { ...profileSelect, birthDate: true } as const;
const guardianSelect = {
  id: true,
  lastName: true,
  firstName: true,
  middleName: true,
  active: true,
  version: true,
} as const;
const guardianDetail = {
  ...guardianSelect,
  phone: true,
  secondaryPhone: true,
  email: true,
  telegram: true,
} as const;
const enrollmentSelect = {
  id: true,
  startDate: true,
  endDate: true,
  schoolClass: {
    select: {
      id: true,
      code: true,
      academicYearId: true,
      academicYear: { select: { name: true } },
    },
  },
} as const;
const paginate = (q: ListQuery) => ({
  take: q.limit + 1,
  ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
  orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
});
const page = <T extends { id: string }>(
  rows: T[],
  limit: number,
  total: number,
) => ({
  items: rows.slice(0, limit),
  total,
  nextCursor: rows.length > limit ? rows[limit - 1].id : null,
});
const snapshot = (row: {
  studentNo: string;
  status: StudentStatus;
  gender: StudentGender;
}) => ({ studentNo: row.studentNo, status: row.status, gender: row.gender });
@Injectable()
export class StudentService {
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
  ) {}
  async get(tx: Prisma.TransactionClient, schoolId: string, id: string, r?: AuthRequest) {
    const row = await tx.student.findFirst({
      where: { id, schoolId },
      select: detailSelect,
    });
    if (!row || r && !allowedOperationalPage(r, "students", studentStatusPage(row.status), operationalAction(r)))
      throw new NotFoundException();
    return row;
  }
  data(body: StudentBody) {
    if (body.birthDate && body.birthDate > schoolToday())
      throw new StudentError("STUDENT_DATE");
    return {
      lastName: body.lastName,
      firstName: body.firstName,
      middleName: body.middleName,
      birthDate: body.birthDate ? dateOnly(body.birthDate) : null,
      gender: body.gender,
    };
  }
  contactData(body: GuardianBody) {
    return {
      lastName: body.lastName,
      firstName: body.firstName,
      middleName: body.middleName,
      phone: body.phone,
      secondaryPhone: body.secondaryPhone,
      email: body.email,
      telegram: body.telegram,
    };
  }
  async attachContact(
    tx: Prisma.TransactionClient,
    req: AuthRequest,
    studentId: string,
    body: GuardianContact,
  ) {
    if (
      await tx.studentGuardian.count({
        where: { studentId, schoolId: req.actor.schoolId, validTo: null },
      })
    )
      throw new StudentError("GUARDIAN_LINK", 409);
    const guardian = await guardianByPhone(tx,req.actor.schoolId,body.phone) ?? await tx.guardian.create({
      data: { schoolId: req.actor.schoolId, ...this.contactData(body) },
      select: { id: true },
    });
    await tx.studentGuardian.create({
      data: {
        schoolId: req.actor.schoolId,
        studentId,
        guardianId: guardian.id,
        relationship: body.relationship,
        primaryContact: true,
        financialAccess: false,
        notifications: false,
        confirmedById: req.actor.id,
      },
    });
    return guardian.id;
  }
  create(req: AuthRequest, body: StudentCreate) {
    return this.academic.write(req, async (tx) => {
      const row = await tx.student.create({
        data: { schoolId: req.actor.schoolId, ...this.data(body) },
        select: detailSelect,
      });
      await this.attachContact(tx, req, row.id, body.guardian);
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "STUDENT_CREATED",
        entityId: row.id,
        after: { ...snapshot(row), guardianAttached: true },
      });
      if (body.enrollment) {
        const result = await this.enrollIn(tx, req, row.id, {
          ...body.enrollment,
          version: row.version,
          reason: "Yangi karta yaratishda sinfga qabul qilindi.",
        });
        return result.student;
      }
      return row;
    });
  }
  addContact(req: AuthRequest, id: string, body: ContactBody) {
    return this.academic.write(req, async (tx) => {
      const student = await this.get(tx, req.actor.schoolId, id, req);
      this.academic.version(student, body.version);
      const guardianId = await this.attachContact(tx, req, id, body.guardian);
      await tx.student.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: { version: { increment: 1 } },
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "GUARDIAN_LINK_CONFIRMED",
        entityId: id,
        after: {
          guardianId,
          relationship: body.guardian.relationship,
          primaryContact: true,
          financialAccess: false,
          notifications: false,
        },
        reason: body.reason,
      });
      return { id };
    });
  }
  update(req: AuthRequest, id: string, body: StudentUpdate) {
    return this.academic.write(req, async (tx) => {
      const old = await this.get(tx, req.actor.schoolId, id, req);
      this.academic.version(old, body.version);
      const data = this.data(body);
      const first = await tx.classEnrollment.findFirst({
        where: { studentId: id, schoolId: req.actor.schoolId },
        orderBy: { startDate: "asc" },
        select: { startDate: true },
      });
      if (first && (!data.birthDate || data.birthDate > first.startDate))
        throw new StudentError("STUDENT_BIRTH");
      const row = await tx.student.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: { ...data, version: { increment: 1 } },
        select: detailSelect,
      });
      const changedFields = [
        "lastName",
        "firstName",
        "middleName",
        "birthDate",
      ].filter(
        (key) =>
          String(old[key as keyof typeof old]) !==
          String(row[key as keyof typeof row]),
      );
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "STUDENT_UPDATED",
        entityId: id,
        before: snapshot(old),
        after: { ...snapshot(row), changedFields },
      });
      return row;
    });
  }
  async classFor(
    tx: Prisma.TransactionClient,
    schoolId: string,
    classId: string,
    startDate: string,
  ) {
    const schoolClass = await tx.schoolClass.findFirst({
      where: { id: classId, schoolId },
      select: {
        id: true,
        capacity: true,
        active: true,
        academicYearId: true,
        academicYear: {
          select: { startDate: true, endDate: true, status: true },
        },
      },
    });
    const date = dateOnly(startDate);
    if (
      !schoolClass ||
      !schoolClass.active ||
      !["ACTIVE", "DRAFT"].includes(schoolClass.academicYear.status) ||
      date < schoolClass.academicYear.startDate ||
      date > schoolClass.academicYear.endDate
    )
      throw new StudentError("STUDENT_CLASS");
    if (startDate > schoolToday()) throw new StudentError("STUDENT_DATE");
    return {
      ...schoolClass,
      endDate: nextDate(schoolClass.academicYear.endDate),
    };
  }
  enroll(req: AuthRequest, id: string, body: EnrollmentBody) {
    return this.academic.write(req, (tx) => this.enrollIn(tx, req, id, body));
  }
  async enrollIn(
    tx: Prisma.TransactionClient,
    req: AuthRequest,
    id: string,
    body: EnrollmentBody,
  ) {
    const old = await this.get(tx, req.actor.schoolId, id, req);
    this.academic.version(old, body.version);
    if (["WITHDRAWN", "GRADUATED"].includes(old.status))
      throw new StudentError("STUDENT_STATE");
    if (!old.birthDate) throw new StudentError("STUDENT_BIRTH");
    const date = dateOnly(body.startDate);
    if (date < old.birthDate) throw new StudentError("STUDENT_DATE");
    const target = await this.classFor(
      tx,
      req.actor.schoolId,
      body.classId,
      body.startDate,
    );
    const last = await tx.classEnrollment.findFirst({
      where: { studentId: id, schoolId: req.actor.schoolId },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    });
    const groupMembershipsEnded=last&&date<last.endDate?await tx.groupMember.count({where:{schoolId:req.actor.schoolId,enrollmentId:last.id,endDate:{gt:date},NOT:{startDate:{equals:tx.groupMember.fields.endDate}}}}):0;
    if (last) {
      if (
        date < last.startDate ||
        (last.classId === target.id && date < last.endDate) ||
        (date < last.endDate && last.endDate <= dateOnly(schoolToday()))
      )
        throw new StudentError("STUDENT_HISTORY");
      if (date < last.endDate)
        await tx.classEnrollment.update({
          where: { id: last.id },
          data: { endDate: date },
        });
    }
    if (
      (await enrollmentPeak(tx, target.id, date, target.endDate)) >=
      target.capacity
    )
      throw new StudentError("STUDENT_CAPACITY", 409);
    await tx.student.update({
      where: { id, schoolId: req.actor.schoolId, version: body.version },
      data: { status: "ACTIVE", version: { increment: 1 } },
    });
    const enrollment = await tx.classEnrollment.create({
      data: {
        schoolId: req.actor.schoolId,
        studentId: id,
        classId: target.id,
        startDate: date,
        endDate: target.endDate,
      },
      select: enrollmentSelect,
    });
    await audit(tx, {
      actorId: req.actor.id,
      actorName: req.actor.name,
      actorRole: req.actor.role,
      action: last ? "STUDENT_CLASS_CHANGED" : "STUDENT_ENROLLED",
      entityId: id,
      before: last
        ? {
            classId: last.classId,
            startDate: last.startDate.toISOString().slice(0, 10),
            endDate: last.endDate.toISOString().slice(0, 10),
          }
        : snapshot(old),
      after: {
        classId: target.id,
        startDate: body.startDate,
        endDate: target.endDate.toISOString().slice(0, 10),
        status: "ACTIVE",
        groupMembershipsEnded,
      },
      reason: body.reason,
    });
    return {
      student: await this.get(tx, req.actor.schoolId, id),
      enrollment,
    };
  }
  state(req: AuthRequest, id: string, body: StateBody) {
    return this.academic.write(req, async (tx) => {
      const old = await this.get(tx, req.actor.schoolId, id, req);
      this.academic.version(old, body.version);
      if (
        body.date > schoolToday() ||
        (old.birthDate && dateOnly(body.date) < old.birthDate)
      )
        throw new StudentError("STUDENT_DATE");
      if (
        old.status === body.status ||
        (body.status === "READY" &&
          !["WITHDRAWN", "GRADUATED", "PAUSED"].includes(old.status)) ||
        (body.status === "PAUSED" && old.status !== "ACTIVE") ||
        (["WITHDRAWN", "GRADUATED"].includes(old.status) &&
          body.status !== "READY")
      )
        throw new StudentError("STUDENT_STATE");
      const last = await tx.classEnrollment.findFirst({
        where: { studentId: id, schoolId: req.actor.schoolId },
        orderBy: [{ startDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      });
      const date = dateOnly(body.date);
      const groupMembershipsEnded=last&&date<last.endDate?await tx.groupMember.count({where:{schoolId:req.actor.schoolId,enrollmentId:last.id,endDate:{gt:date},NOT:{startDate:{equals:tx.groupMember.fields.endDate}}}}):0;
      if (last) {
        if (
          date < last.startDate ||
          (body.status === "READY" && date < last.endDate) ||
          (date < last.endDate && last.endDate <= dateOnly(schoolToday()))
        )
          throw new StudentError("STUDENT_HISTORY");
        if (date < last.endDate)
          await tx.classEnrollment.update({
            where: { id: last.id },
            data: { endDate: date },
          });
      }
      const row = await tx.student.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: { status: body.status, version: { increment: 1 } },
        select: detailSelect,
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "STUDENT_STATUS_CHANGED",
        entityId: id,
        before: snapshot(old),
        after: { ...snapshot(row), date: body.date,groupMembershipsEnded },
        reason: body.reason,
      });
      return row;
    });
  }
  async guardian(tx: Prisma.TransactionClient, schoolId: string, id: string) {
    const row = await tx.guardian.findFirst({
      where: { id, schoolId },
      select: guardianDetail,
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  createGuardian(req: AuthRequest, body: GuardianBody) {
    return this.academic.write(req, async (tx) => {
      if(await guardianByPhone(tx,req.actor.schoolId,body.phone)) throw new SettingsError('Bu telefonli ota-ona mavjud. Mavjud yozuvni biriktiring.',409);
      const row = await tx.guardian.create({
        data: {
          schoolId: req.actor.schoolId,
          ...this.contactData(body),
        },
        select: guardianDetail,
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "GUARDIAN_CREATED",
        entityId: row.id,
        after: { active: row.active },
      });
      return row;
    });
  }
  updateGuardian(req: AuthRequest, id: string, body: GuardianUpdate) {
    return this.academic.write(req, async (tx) => {
      const old = await this.guardian(tx, req.actor.schoolId, id);
      this.academic.version(old, body.version);body.phone=restoreMaskedPhone(body.phone,old.phone);body.secondaryPhone=restoreMaskedPhone(body.secondaryPhone,old.secondaryPhone);
      if(body.phone!==old.phone){const existing=await guardianByPhone(tx,req.actor.schoolId,body.phone);if(existing&&existing.id!==id)throw new SettingsError('Bu telefonli ota-ona mavjud. Mavjud yozuvni biriktiring.',409);}
      const linked = await tx.studentGuardian.count({
        where: { guardianId: id, schoolId: req.actor.schoolId, validTo: null },
      });
      if (!body.active && linked)
        throw new StudentError("GUARDIAN_IN_USE", 409);
      if (!body.phone && linked) throw new StudentError("GUARDIAN_PHONE");
      const row = await tx.guardian.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: {
          ...this.contactData(body),
          active: body.active,
          version: { increment: 1 },
        },
        select: guardianDetail,
      });
      const changedFields = [
        "lastName",
        "firstName",
        "middleName",
        "phone",
        "secondaryPhone",
        "email",
        "telegram",
      ].filter(
        (key) => old[key as keyof typeof old] !== row[key as keyof typeof row],
      );
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "GUARDIAN_UPDATED",
        entityId: id,
        before: { active: old.active },
        after: { active: row.active, changedFields },
      });
      return row;
    });
  }
  link(req: AuthRequest, id: string, body: GuardianLinkBody) {
    return this.academic.write(req, async (tx) => {
      const student = await this.get(tx, req.actor.schoolId, id, req);
      this.academic.version(student, body.version);
      const guardian = await this.guardian(
        tx,
        req.actor.schoolId,
        body.guardianId,
      );
      if (!guardian.active) throw new StudentError("GUARDIAN_LINK");
      if (!guardian.phone) throw new StudentError("GUARDIAN_PHONE");
      if (
        await tx.studentGuardian.count({
          where: {
            studentId: id,
            schoolId: req.actor.schoolId,
            validTo: null,
          },
        })
      )
        throw new StudentError("GUARDIAN_LINK", 409);
      const link = await tx.studentGuardian.create({
        data: {
          schoolId: req.actor.schoolId,
          studentId: id,
          guardianId: guardian.id,
          relationship: body.relationship,
          primaryContact: true,
          financialAccess: body.financialAccess,
          notifications: body.notifications,
          confirmedById: req.actor.id,
        },
      });
      await tx.student.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: { version: { increment: 1 } },
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "GUARDIAN_LINK_CONFIRMED",
        entityId: id,
        after: {
          guardianId: guardian.id,
          relationship: link.relationship,
          primaryContact: link.primaryContact,
          financialAccess: link.financialAccess,
          notifications: link.notifications,
        },
        reason: body.reason,
      });
      return { id: link.id };
    });
  }
  unlink(req: AuthRequest, id: string, linkId: string, body: ReasonBody) {
    return this.academic.write(req, async (tx) => {
      const student = await this.get(tx, req.actor.schoolId, id, req);
      this.academic.version(student, body.version);
      const link = await tx.studentGuardian.findFirst({
        where: {
          id: linkId,
          studentId: id,
          schoolId: req.actor.schoolId,
          validTo: null,
        },
      });
      if (!link) throw new NotFoundException();
      await tx.studentGuardian.update({
        where: { id: linkId },
        data: { validTo: new Date() },
      });
      await tx.student.update({
        where: { id, schoolId: req.actor.schoolId, version: body.version },
        data: { version: { increment: 1 } },
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "GUARDIAN_LINK_REVOKED",
        entityId: id,
        before: {
          guardianId: link.guardianId,
          financialAccess: link.financialAccess,
          notifications: link.notifications,
        },
        after: { revoked: true },
        reason: body.reason,
      });
      return { id: linkId, revoked: true };
    });
  }
}
@Controller("students")
@Director()
export class StudentController {
  constructor(
    private readonly db: Database,
    private readonly service: StudentService,
    private readonly exports: StudentExportService,
  ) {}
  @Post("export") async export(
    @Req() req: AuthRequest,
    @Body() _body: StudentExportRequest,
    @Res() res: Response,
  ) {
    if (Object.keys(req.query).length) throw new BadRequestException();
    const result = await this.exports.export(req);
    const clear = () => result.bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        `attachment; filename="${result.filename}"`,
      );
    res.send(result.bytes);
  }
  @Get("summary") async summary(@Req() req: AuthRequest) {
    const grouped = await this.db.student.groupBy({
      by: ["status", "gender"],
      where: { schoolId: req.actor.schoolId },
      _count: { _all: true },
    });
    const count = (status: StudentStatus, gender?: StudentGender) =>
      grouped
        .filter((r) => r.status === status && (!gender || r.gender === gender))
        .reduce((sum, r) => sum + r._count._all, 0);
    const today = dateOnly(schoolToday());
    const classes = await this.db.schoolClass.findMany({
      where: {
        schoolId: req.actor.schoolId,
        active: true,
        academicYear: { status: "ACTIVE" },
      },
      select: {
        id: true,
        grade: true,
        capacity: true,
        _count: {
          select: {
            enrollments: {
              where: { startDate: { lte: today }, endDate: { gt: today } },
            },
          },
        },
      },
    });
    return {
      total: count("ACTIVE"),
      boys: count("ACTIVE", "MALE"),
      girls: count("ACTIVE", "FEMALE"),
      unknown: count("ACTIVE", "UNKNOWN"),
      ready: count("READY"),
      paused: count("PAUSED"),
      withdrawn: count("WITHDRAWN"),
      graduated: count("GRADUATED"),
      occupancy: [
        { label: "1–4-sinf", from: 1, to: 4 },
        { label: "5–8-sinf", from: 5, to: 8 },
        { label: "9–11-sinf", from: 9, to: 11 },
      ].map((b) => ({
        label: b.label,
        students: classes
          .filter((c) => c.grade >= b.from && c.grade <= b.to)
          .reduce((n, c) => n + c._count.enrollments, 0),
        capacity: classes
          .filter((c) => c.grade >= b.from && c.grade <= b.to)
          .reduce((n, c) => n + c.capacity, 0),
      })),
    };
  }
  @Get() async list(@Req() req: AuthRequest, @Query() q: StudentQuery) {
    const today = dateOnly(schoolToday());
    const [rows, total] = await this.db.$transaction(
      async (tx) => {
        // Order the entire scoped roster before pagination, not just the displayed
        // page. Numeric grade keeps 2 before 10; unassigned profiles come last.
        const [ordered] = await tx.$queryRaw<
          { ids: string[]; total: number }[]
        >`
        WITH roster AS (
          SELECT s."id", ROW_NUMBER() OVER (ORDER BY c."grade" ASC NULLS LAST,
            c."label" ASC NULLS LAST,c."shift" ASC NULLS LAST,c."code" ASC NULLS LAST,
            regexp_replace(s."studentNo", '[0-9]+$', ''),
            substring(s."studentNo" FROM '[0-9]+$')::numeric ASC NULLS LAST,
            s."studentNo",s."id") AS position
          FROM "Student" s
          LEFT JOIN "ClassEnrollment" e ON e."studentId"=s."id" AND e."schoolId"=s."schoolId"
            AND e."startDate"<=${today}::date AND e."endDate">${today}::date
          LEFT JOIN "SchoolClass" c ON c."id"=e."classId" AND c."schoolId"=s."schoolId"
          WHERE s."schoolId"=${req.actor.schoolId}
            AND (${q.status ?? null}::text IS NULL OR s."status"::text=${q.status ?? null})
            AND (${q.classId ?? null}::uuid IS NULL OR c."id"=${q.classId ?? null}::uuid)
            AND (${q.q ?? null}::text IS NULL OR POSITION(LOWER(${q.q ?? null}) IN LOWER(s."studentNo"))>0
              OR POSITION(LOWER(${q.q ?? null}) IN LOWER(s."lastName"))>0
              OR POSITION(LOWER(${q.q ?? null}) IN LOWER(s."firstName"))>0
              OR POSITION(LOWER(${q.q ?? null}) IN LOWER(s."middleName"))>0)
        ) SELECT ARRAY(SELECT "id" FROM roster
          WHERE position > CASE WHEN ${q.cursor ?? null}::uuid IS NULL THEN 0
            ELSE (SELECT position FROM roster WHERE "id"=${q.cursor ?? null}::uuid) END
          ORDER BY position LIMIT ${q.limit + 1}) AS ids, (SELECT COUNT(*)::int FROM roster) AS total`;
        const found = await tx.student.findMany({
          where: { schoolId: req.actor.schoolId, id: { in: ordered.ids } },
          select: {
            ...profileSelect,
            enrollments: {
              where: { startDate: { lte: today }, endDate: { gt: today } },
              select: enrollmentSelect,
              take: 1,
            },
          },
        });
        const byId = new Map(found.map((r) => [r.id, r]));
        return [ordered.ids.map((id) => byId.get(id)!), ordered.total] as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return page(rows, q.limit, total);
  }
  @Post() create(@Req() req: AuthRequest, @Body() body: StudentCreate) {
    return this.service.create(req, body);
  }
  @Get(":id") detail(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.get(this.db, req.actor.schoolId, id, req);
  }
  @Get(":id/similar") async similar(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    const row = await this.service.get(this.db, req.actor.schoolId, id, req);
    if (!row.birthDate) return { items: [], more: false };
    const items = await this.db.student.findMany({
      where: {
        schoolId: req.actor.schoolId,
        id: { not: id },
        lastName: { equals: row.lastName, mode: "insensitive" },
        firstName: { equals: row.firstName, mode: "insensitive" },
        birthDate: row.birthDate,
      },
      take: 11,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: profileSelect,
    });
    return { items: items.slice(0, 10), more: items.length > 10 };
  }
  @Patch(":id") update(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: StudentUpdate,
  ) {
    return this.service.update(req, id, body);
  }
  @Post(":id/enroll") enroll(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: EnrollmentBody,
  ) {
    return this.service.enroll(req, id, body);
  }
  @Post(":id/state") state(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: StateBody,
  ) {
    return this.service.state(req, id, body);
  }
  @Get(":id/enrollments") async history(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: EnrollmentQuery,
  ) {
    await this.service.get(this.db, req.actor.schoolId, id, req);
    const where = { studentId: id, schoolId: req.actor.schoolId };
    const [rows, total] = await this.db.$transaction([
      this.db.classEnrollment.findMany({
        where,
        ...paginate(q),
        select: enrollmentSelect,
      }),
      this.db.classEnrollment.count({ where }),
    ]);
    return page(rows, q.limit, total);
  }
  @Get(":id/guardians") async guardians(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: EnrollmentQuery,
  ) {
    await this.service.get(this.db, req.actor.schoolId, id, req);
    const where = { studentId: id, schoolId: req.actor.schoolId };
    const [rows, total, activeCount] = await this.db.$transaction([
      this.db.studentGuardian.findMany({
        where,
        take: q.limit + 1,
        ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
        orderBy: [{ validFrom: "desc" }, { id: "desc" }],
        select: {
          id: true,
          relationship: true,
          primaryContact: true,
          financialAccess: true,
          notifications: true,
          validFrom: true,
          validTo: true,
          guardian: { select: guardianDetail },
        },
      }),
      this.db.studentGuardian.count({ where }),
      this.db.studentGuardian.count({ where: { ...where, validTo: null } }),
    ]);
    return { ...page(rows, q.limit, total), activeCount };
  }
  @Post(":id/guardians") link(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: GuardianLinkBody,
  ) {
    return this.service.link(req, id, body);
  }
  @Post(":id/contact") addContact(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: ContactBody,
  ) {
    return this.service.addContact(req, id, body);
  }
  @Post(":id/guardians/:linkId/revoke") unlink(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("linkId", new ParseUUIDPipe()) linkId: string,
    @Body() body: ReasonBody,
  ) {
    return this.service.unlink(req, id, linkId, body);
  }
}
@Controller("guardians")
@Director()
export class GuardianController {
  constructor(
    private readonly db: Database,
    private readonly service: StudentService,
  ) {}
  @Get() async list(@Req() req: AuthRequest, @Query() q: GuardianQuery) {
    const where: Prisma.GuardianWhereInput = {
      schoolId: req.actor.schoolId,
      ...(q.active ? { active: q.active === "true" } : {}),
      ...(q.q
        ? {
            OR: [
              { lastName: { contains: q.q, mode: "insensitive" } },
              { firstName: { contains: q.q, mode: "insensitive" } },
              { middleName: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.guardian.findMany({
        where,
        ...paginate(q),
        select: guardianSelect,
      }),
      this.db.guardian.count({ where }),
    ]);
    return page(rows, q.limit, total);
  }
  @Post() create(@Req() req: AuthRequest, @Body() body: GuardianBody) {
    return this.service.createGuardian(req, body);
  }
  @Get(":id") detail(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.guardian(this.db, req.actor.schoolId, id);
  }
  @Patch(":id") update(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: GuardianUpdate,
  ) {
    return this.service.updateGuardian(req, id, body);
  }
}
