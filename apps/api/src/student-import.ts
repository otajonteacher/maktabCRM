import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  HttpException,
  Injectable,
  NestInterceptor,
  OnModuleDestroy,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { defer, finalize, switchMap } from "rxjs";
import { Type } from "class-transformer";
import { IsInt, IsOptional, IsUUID, Max, Min, validate } from "class-validator";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { Prisma } from "@prisma/client";
import { AuthRequest, Director } from "./security";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { StudentBody, StudentService } from "./students";
import { audit } from "./audit";
import { StudentGender } from "@prisma/client";
import { dateOnly, nextDate, schoolToday } from "./student-rules";
import { config } from "./config";
import { canonical } from "./crypto";
import { ImportUploadSlots } from "./import-upload";
import {
  STUDENT_HEADERS as HEADERS,
  parseInWorker,
  studentTemplate,
  STUDENT_TEMPLATE_VERSION as TEMPLATE_VERSION,
  XLSX_LIMIT,
} from "./teacher-xlsx";
const messages = {
  IMPORT_TYPE: "Faqat .xlsx formatidagi Excel faylini yuklash mumkin.",
  IMPORT_STRUCTURE:
    "Excel tuzilishi qo‘llab-quvvatlanmaydi. Yangi namuna oling; formula, makros, tashqi bog‘lanish va yashirin qatorlarni olib tashlang. Barcha kataklar matn bo‘lsin.",
  IMPORT_EXPIRED: "Oldindan ko‘rish muddati tugagan. Faylni qayta yuklang.",
  IMPORT_INVALID: "Barcha qatorlar to‘g‘ri bo‘lmaguncha saqlash mumkin emas.",
  IMPORT_CHANGED:
    "Baza ma’lumotlari o‘zgargan. Faylni qayta tekshirish uchun yuklang.",
  IMPORT_EMPTY:
    "«Malumotlar» varag‘i bo‘sh. O‘quvchi qatorlarini shu varaqning 2-satridan kiriting. «Namuna» varag‘idagi qatorlar import qilinmaydi.",
} as const;
export class StudentImportError extends HttpException {
  constructor(
    readonly code: keyof typeof messages,
    status = 400,
  ) {
    super({ code, message: messages[code] }, status);
  }
}
type Row = { row: number; values: string[] };
type Issue = { row: number; column: string; message: string };
type Preview = {
  hash: string;
  normalizedHash: string;
  version: string;
  rows: Row[];
  issues: Issue[];
};
type ImportedStudent = {
  profile: StudentBody;
  classId: string | null;
  admissionDate: string | null;
  endDate: string | null;
};
const normalizedHash = (bodies: ImportedStudent[]) =>
  createHash("sha256").update(canonical(bodies)).digest("hex");
const previewKey = Buffer.from(
  hkdfSync(
    "sha256",
    config.encryptionKey,
    Buffer.alloc(0),
    "maktabcrm:student-import:v1",
    32,
  ),
);
function seal(id: string, value: Preview) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", previewKey, iv);
  cipher.setAAD(Buffer.from(id));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
    "base64",
  );
}
function unseal(id: string, value: string): Preview {
  const bytes = Buffer.from(value, "base64"),
    cipher = createDecipheriv("aes-256-gcm", previewKey, bytes.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString(
      "utf8",
    ),
  );
}
class PageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) page = 1;
}
class UploadQuery {
  @IsUUID() academicYearId!: string;
}
class ConfirmBody {
  @IsInt() @Min(1) @Max(1) version!: number;
}
const reportSelect = {
  academicYearId: true,
  academicYear: { select: { name: true } },
  id: true,
  status: true,
  total: true,
  errors: true,
  accepted: true,
  failureCode: true,
  expiresAt: true,
} as const;
@Injectable()
export class StudentImportService implements OnModuleDestroy {
  private readonly cleanupTimer: NodeJS.Timeout;
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
    private readonly students: StudentService,
    private readonly slots: ImportUploadSlots,
  ) {
    this.cleanupTimer = setInterval(() => {
      void this.cleanup().catch(() => {});
    }, 60000);
    this.cleanupTimer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.cleanupTimer);
  }
  async cleanup() {
    await this.db.studentImport.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
  }
  async reserve(req: AuthRequest) {
    return this.slots.reserve(req, "student");
  }
  release(req: AuthRequest) {
    this.slots.release(req);
  }
  async validateRows(
    tx: Prisma.TransactionClient,
    schoolId: string,
    rows: Row[],
    academicYearId: string,
  ) {
    const year = await this.academic.year(tx, schoolId, academicYearId);
    this.academic.editable(year.status);
    const classes = await tx.schoolClass.findMany({
      where: {
        schoolId,
        academicYearId,
        active: true,
        code: { in: rows.map((r) => r.values[6].trim().toUpperCase()) },
      },
      select: { id: true, code: true, capacity: true },
    });
    const byCode = new Map(classes.map((c) => [c.code, c]));
    const existing = await tx.student.findMany({
      where: {
        schoolId,
        studentNo: { in: rows.map((r) => r.values[0].trim().toUpperCase()) },
      },
      select: { studentNo: true },
    });
    const occupied = new Set(existing.map((s) => s.studentNo)),
      seen = new Set<string>(),
      issues: Issue[] = [],
      bodies: ImportedStudent[] = [];
    const issue = (row: Row, column: number, message: string) =>
      issues.push({ row: row.row, column: HEADERS[column], message });
    for (const row of rows) {
      const [
        number,
        lastName,
        firstName,
        middleName,
        birthDate,
        genderText,
        classCode,
        date,
      ] = row.values.map((v) => v.trim());
      const studentNo = number.toUpperCase(),
        gender = genderText.toUpperCase();
      const profile = Object.assign(new StudentBody(), {
        studentNo,
        lastName,
        firstName,
        middleName,
        birthDate: birthDate || null,
        gender:
          gender === "OGIL"
            ? StudentGender.MALE
            : gender === "QIZ"
              ? StudentGender.FEMALE
              : StudentGender.UNKNOWN,
      });
      const errors = await validate(profile, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
      });
      const columns: Record<string, number> = {
        studentNo: 0,
        lastName: 1,
        firstName: 2,
        middleName: 3,
        birthDate: 4,
        gender: 5,
      };
      for (const error of errors)
        issue(
          row,
          columns[error.property] ?? 0,
          error.property === "birthDate"
            ? "Tug‘ilgan sana haqiqiy YYYY-MM-DD matni bo‘lsin."
            : "Maydon formati yoki uzunligi noto‘g‘ri.",
        );
      if (birthDate && birthDate > schoolToday())
        issue(row, 4, "Tug‘ilgan sana kelajakda bo‘lmasin.");
      if (gender && !["OGIL", "QIZ"].includes(gender))
        issue(row, 5, "Jins OGIL, QIZ yoki bo‘sh bo‘lsin.");
      if (seen.has(studentNo) || occupied.has(studentNo))
        issue(row, 0, "O‘quvchi raqami faylda yoki bazada takrorlangan.");
      seen.add(studentNo);
      const target = byCode.get(classCode.toUpperCase());
      if (Boolean(classCode) !== Boolean(date))
        issue(
          row,
          6,
          "Sinf kodi va qabul sanasini birga to‘ldiring yoki ikkalasini bo‘sh qoldiring.",
        );
      if (classCode && !target)
        issue(row, 6, "Tanlangan o‘quv yilidagi faol sinf kodini kiriting.");
      if (classCode && !birthDate)
        issue(row, 4, "Sinfga qabul uchun tug‘ilgan sana kerak.");
      let validDate = false;
      if (/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(date)) {
        const parsed = dateOnly(date);
        validDate =
          Number.isFinite(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === date &&
          parsed >= year.startDate &&
          parsed <= year.endDate &&
          date <= schoolToday() &&
          (!birthDate || date >= birthDate);
      }
      if (date && !validDate)
        issue(
          row,
          7,
          "Qabul sanasi haqiqiy, kelajakda bo‘lmagan va o‘quv yiliga mos YYYY-MM-DD matni bo‘lsin.",
        );
      bodies.push({
        profile,
        classId: target?.id ?? null,
        admissionDate: date || null,
        endDate: target
          ? nextDate(year.endDate).toISOString().slice(0, 10)
          : null,
      });
    }
    if (!issues.length) {
      const proposed = bodies
        .filter((b) => b.classId)
        .map((b) => ({
          classId: b.classId,
          startDate: b.admissionDate,
          endDate: b.endDate,
        }));
      if (proposed.length) {
        const capacity = await tx.$queryRaw<
          { classId: string; peak: number }[]
        >`
          WITH additions AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(proposed)}::jsonb) AS x("classId" uuid,"startDate" date,"endDate" date)),
          bounds AS (SELECT "classId",MIN("startDate") AS first,MAX("endDate") AS last FROM additions GROUP BY "classId"),
          events AS (
            SELECT a."classId",a."startDate" AS day,1 AS delta FROM additions a
            UNION ALL SELECT a."classId",a."endDate",-1 FROM additions a
            UNION ALL SELECT e."classId",GREATEST(e."startDate",b.first),1 FROM "ClassEnrollment" e JOIN bounds b ON b."classId"=e."classId" WHERE e."startDate"<b.last AND e."endDate">b.first
            UNION ALL SELECT e."classId",LEAST(e."endDate",b.last),-1 FROM "ClassEnrollment" e JOIN bounds b ON b."classId"=e."classId" WHERE e."startDate"<b.last AND e."endDate">b.first
          ), totals AS (SELECT "classId",SUM(SUM(delta)) OVER (PARTITION BY "classId" ORDER BY day) AS seats FROM events GROUP BY "classId",day)
          SELECT "classId",MAX(seats)::int AS peak FROM totals GROUP BY "classId"`;
        const full = new Set(
          capacity
            .filter(
              (row) =>
                row.peak > classes.find((c) => c.id === row.classId)!.capacity,
            )
            .map((row) => row.classId),
        );
        for (let i = 0; i < bodies.length; i++)
          if (bodies[i].classId && full.has(bodies[i].classId!))
            issue(
              rows[i],
              6,
              "Fayldagi va mavjud o‘quvchilar tanlangan davrda sinf sig‘imidan oshadi.",
            );
      }
    }
    return { issues, bodies };
  }
  async upload(
    req: AuthRequest,
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
    academicYearId: string,
  ) {
    if (
      !file ||
      file.size > XLSX_LIMIT ||
      file.originalname.length > 200 ||
      !file.originalname.toLowerCase().endsWith(".xlsx")
    ) {
      file?.buffer.fill(0);
      throw new StudentImportError("IMPORT_TYPE");
    }
    // Private in-memory quarantine after authorization/rate limits. Only values
    // from the bounded, strict OOXML worker survive; the source file is discarded.
    const hash = createHash("sha256").update(file.buffer).digest("hex");
    let rows: string[][];
    try {
      rows = await parseInWorker(file.buffer, "students");
    } catch {
      throw new StudentImportError("IMPORT_STRUCTURE");
    } finally {
      file.buffer.fill(0);
    }
    const records = rows
      .map((values, i) => ({ row: i + 2, values }))
      .filter((row) => row.values.some((v) => v.trim()));
    if (!records.length) throw new StudentImportError("IMPORT_EMPTY");
    return this.academic.write(req, async (tx) => {
      await tx.studentImport.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });
      const result = await this.validateRows(
        tx,
        req.actor.schoolId,
        records,
        academicYearId,
      );
      const job = await tx.studentImport.create({
        data: {
          schoolId: req.actor.schoolId,
          actorId: req.actor.id,
          sessionId: req.sessionId,
          academicYearId,
          sourceHash: hash,
          templateVersion: TEMPLATE_VERSION,
          status: result.issues.length ? "INVALID" : "READY",
          total: records.length,
          errors: result.issues.length,
          expiresAt: new Date(Date.now() + 30 * 60000),
        },
        select: reportSelect,
      });
      await tx.studentImport.update({
        where: { id: job.id },
        data: {
          encryptedPreview: seal(job.id, {
            hash,
            normalizedHash: normalizedHash(result.bodies),
            version: TEMPLATE_VERSION,
            rows: records,
            issues: result.issues,
          }),
        },
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "STUDENT_IMPORT_CHECKED",
        entityId: job.id,
        after: { status: job.status, total: job.total, errors: job.errors },
      });
      return { ...job, version: 1 };
    });
  }
  current(req: AuthRequest) {
    return this.db.studentImport.findFirst({
      where: {
        actorId: req.actor.id,
        schoolId: req.actor.schoolId,
        sessionId: req.sessionId,
        expiresAt: { gt: new Date() },
        status: { in: ["READY", "INVALID", "COMPLETED"] },
      },
      orderBy: { createdAt: "desc" },
      select: reportSelect,
    });
  }
  async owned(tx: Prisma.TransactionClient, req: AuthRequest, id: string) {
    const job = await tx.studentImport.findFirst({
      where: {
        id,
        schoolId: req.actor.schoolId,
        actorId: req.actor.id,
        sessionId: req.sessionId,
      },
      include: { academicYear: { select: { name: true } } },
    });
    if (!job) throw new HttpException("Not found", 404);
    if (job.expiresAt <= new Date())
      throw new StudentImportError("IMPORT_EXPIRED", 410);
    return job;
  }
  async preview(req: AuthRequest, id: string, page: number) {
    const job = await this.owned(this.db, req, id);
    const preview = job.encryptedPreview
      ? unseal(id, job.encryptedPreview)
      : null;
    return {
      ...Object.fromEntries(
        Object.keys(reportSelect).map((key) => [
          key,
          job[key as keyof typeof job],
        ]),
      ),
      version: 1,
      page,
      rows: preview?.rows.slice((page - 1) * 25, page * 25) ?? [],
      issues: preview?.issues.slice((page - 1) * 200, page * 200) ?? [],
      rowPages: Math.ceil(job.total / 25),
      issuePages: Math.ceil(job.errors / 200),
    };
  }
  confirm(req: AuthRequest, id: string) {
    return this.academic.write(req, async (tx) => {
      const job = await this.owned(tx, req, id);
      if (job.status === "COMPLETED")
        return { id, status: job.status, accepted: job.accepted };
      if (job.status !== "READY" || !job.encryptedPreview)
        throw new StudentImportError("IMPORT_INVALID", 409);
      const preview = unseal(id, job.encryptedPreview);
      if (
        preview.hash !== job.sourceHash ||
        preview.version !== job.templateVersion ||
        preview.version !== TEMPLATE_VERSION
      )
        throw new StudentImportError("IMPORT_CHANGED", 409);
      const checked = await this.validateRows(
        tx,
        req.actor.schoolId,
        preview.rows,
        job.academicYearId,
      );
      if (
        checked.issues.length ||
        normalizedHash(checked.bodies) !== preview.normalizedHash
      )
        throw new StudentImportError("IMPORT_CHANGED", 409);
      // Keep each statement below PostgreSQL's parameter limit and serialize adapter queries in this transaction.
      const created: { id: string; studentNo: string }[] = [];
      for (let start = 0; start < checked.bodies.length; start += 1000) {
        created.push(
          ...(await tx.student.createManyAndReturn({
            data: checked.bodies.slice(start, start + 1000).map((body) => ({
              schoolId: req.actor.schoolId,
              importId: id,
              ...this.students.data(body.profile),
              status: body.classId ? ("ACTIVE" as const) : ("READY" as const),
            })),
            select: { id: true, studentNo: true },
          })),
        );
      }
      const byNumber = new Map(created.map((s) => [s.studentNo, s.id]));
      const enrollments = checked.bodies
        .filter((b) => b.classId)
        .map((body) => ({
          schoolId: req.actor.schoolId,
          studentId: byNumber.get(body.profile.studentNo)!,
          classId: body.classId!,
          startDate: dateOnly(body.admissionDate!),
          endDate: dateOnly(body.endDate!),
        }));
      for (let start = 0; start < enrollments.length; start += 1000)
        await tx.classEnrollment.createMany({
          data: enrollments.slice(start, start + 1000),
        });
      await tx.studentImport.update({
        where: { id },
        data: {
          status: "COMPLETED",
          accepted: created.length,
          encryptedPreview: null,
        },
      });
      await audit(tx, {
        actorId: req.actor.id,
        actorName: req.actor.name,
        actorRole: req.actor.role,
        action: "STUDENT_IMPORT_COMPLETED",
        entityId: id,
        after: { status: "COMPLETED", accepted: created.length },
      });
      return { id, status: "COMPLETED", accepted: created.length };
    });
  }
  cancel(req: AuthRequest, id: string) {
    return this.academic.write(req, async (tx) => {
      const job = await this.owned(tx, req, id);
      if (job.status === "COMPLETED")
        throw new StudentImportError("IMPORT_INVALID", 409);
      await tx.studentImport.update({
        where: { id },
        data: { status: "CANCELLED", encryptedPreview: null },
      });
      return { id, status: "CANCELLED" };
    });
  }
}
@Injectable()
class UploadLimit implements NestInterceptor {
  constructor(private readonly imports: StudentImportService) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    let reserved = false;
    return defer(async () => {
      await this.imports.reserve(req);
      reserved = true;
      return true;
    }).pipe(
      /* Switch after reserving, before the multipart parser allocates file buffers. */
      switchMap(() => next.handle()),
      finalize(() => {
        const file = (req as AuthRequest & { file?: { buffer?: Buffer } }).file;
        if (Buffer.isBuffer(file?.buffer)) file.buffer.fill(0);
        if (reserved) this.imports.release(req);
      }),
    );
  }
}
@Controller("imports/students")
@Director()
export class StudentImportController {
  constructor(private readonly imports: StudentImportService) {}
  @Get("template") async template(@Res() res: Response) {
    const bytes = await studentTemplate();
    res
      .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .setHeader(
        "Content-Disposition",
        'attachment; filename="oquvchilar-v1.xlsx"',
      );
    res.send(bytes);
  }
  @Post()
  @UseInterceptors(
    UploadLimit,
    FileInterceptor("file", {
      limits: {
        fileSize: XLSX_LIMIT,
        files: 1,
        fields: 0,
        parts: 2,
        headerPairs: 100,
      },
    }),
  )
  upload(
    @Req() req: AuthRequest,
    @UploadedFile()
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
    @Query() query: UploadQuery,
  ) {
    return this.imports.upload(req, file, query.academicYearId);
  }
  @Get("current") async current(@Req() req: AuthRequest) {
    return { job: await this.imports.current(req) };
  }
  @Get(":id") preview(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: PageQuery,
  ) {
    return this.imports.preview(req, id, query.page);
  }
  @Post(":id/confirm") confirm(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() _body: ConfirmBody,
  ) {
    return this.imports.confirm(req, id);
  }
  @Post(":id/cancel") cancel(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() _body: ConfirmBody,
  ) {
    return this.imports.cancel(req, id);
  }
}
