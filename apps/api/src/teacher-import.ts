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
import { IsInt, IsOptional, Max, Min, validate } from "class-validator";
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
import { StaffBody, StaffService } from "./staff";
import { audit } from "./audit";
import { config } from "./config";
import { canonical } from "./crypto";
import { ImportUploadSlots } from "./import-upload";
import {
  HEADERS,
  parseInWorker,
  teacherTemplate,
  TEMPLATE_VERSION,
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
    "«Malumotlar» varag‘i bo‘sh. O‘qituvchi qatorlarini shu varaqning 2-satridan kiriting. «Namuna» varag‘idagi qatorlar import qilinmaydi.",
} as const;
export class ImportError extends HttpException {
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
const normalizedHash = (bodies: StaffBody[]) =>
  createHash("sha256").update(canonical(bodies)).digest("hex");
const previewKey = Buffer.from(
  hkdfSync(
    "sha256",
    config.encryptionKey,
    Buffer.alloc(0),
    "maktabcrm:teacher-import:v1",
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
class ConfirmBody {
  @IsInt() @Min(1) @Max(1) version!: number;
}
const reportSelect = {
  id: true,
  status: true,
  total: true,
  errors: true,
  accepted: true,
  failureCode: true,
  expiresAt: true,
} as const;
@Injectable()
export class TeacherImportService implements OnModuleDestroy {
  private readonly cleanupTimer: NodeJS.Timeout;
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
    private readonly staff: StaffService,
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
    await this.db.teacherImport.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
  }
  async reserve(req: AuthRequest) {
    return this.slots.reserve(req, "teacher");
  }
  release(req: AuthRequest) {
    this.slots.release(req);
  }
  async validateRows(
    tx: Prisma.TransactionClient,
    schoolId: string,
    rows: Row[],
  ) {
    const issues: Issue[] = [],
      subjects = await tx.subject.findMany({
        where: { schoolId, active: true },
        select: { id: true, code: true },
      }),
      byCode = new Map(subjects.map((s) => [s.code.toUpperCase(), s.id])),
      seen = new Set<string>();
    const existing = await tx.staffProfile.findMany({
      where: {
        schoolId,
        OR:[{employeeNo: { in: rows.map((r) => r.values[0].trim().toUpperCase()) }},{phone:{in:rows.map(r=>r.values[4].trim()).filter(Boolean)}}],
      },
      select: { employeeNo: true,phone:true },
    });
    const occupied = new Set(existing.map((r) => r.employeeNo)),occupiedPhones=new Set(existing.map(r=>r.phone).filter(Boolean)),seenPhones=new Set<string>();
    const bodies: StaffBody[] = [];
    for (const row of rows) {
      const [
        employeeNo,
        lastName,
        firstName,
        middleName,
        phone,
        startDate,
        codes,
      ] = row.values.map((v) => v.trim());
      const normalized = employeeNo.toUpperCase();
      const subjectCodes = codes
        ? codes.split(";").map((v) => v.trim().toUpperCase())
        : [];
      const body = Object.assign(new StaffBody(), {
        employeeNo: normalized,
        lastName,
        firstName,
        middleName,
        phone,
        startDate,
        position: "O‘qituvchi",
        kind: "TEACHER",
        subjectIds: subjectCodes
          .filter((c) => byCode.has(c))
          .map((c) => byCode.get(c)!),
      });
      const errors = await validate(body, {
        whitelist: true,
        forbidNonWhitelisted: true,
        validationError: { target: false, value: false },
      });
      const propertyColumns: Record<string, string> = {
        employeeNo: HEADERS[0],
        lastName: HEADERS[1],
        firstName: HEADERS[2],
        middleName: HEADERS[3],
        phone: HEADERS[4],
        startDate: HEADERS[5],
        subjectIds: HEADERS[6],
      };
      for (const error of errors)
        issues.push({
          row: row.row,
          column: propertyColumns[error.property] || HEADERS[6],
          message:
            error.property === "phone"
              ? "Telefon xalqaro matn formatida bo‘lsin, masalan +998901234567."
              : error.property === "startDate"
                ? "Sana haqiqiy YYYY-MM-DD formatida bo‘lsin."
                : "Maydon formati yoki uzunligi noto‘g‘ri.",
        });
      if (seen.has(normalized) || occupied.has(normalized))
        issues.push({
          row: row.row,
          column: HEADERS[0],
          message: "Xodim raqami faylda yoki bazada takrorlangan.",
        });
      seen.add(normalized);
      if(phone&&(seenPhones.has(phone)||occupiedPhones.has(phone)))issues.push({row:row.row,column:HEADERS[4],message:'Telefon faylda yoki bazada takrorlangan.'});
      if(phone)seenPhones.add(phone);
      if (
        subjectCodes.length > 30 ||
        new Set(subjectCodes).size !== subjectCodes.length ||
        subjectCodes.some((c) => !byCode.has(c))
      )
        issues.push({
          row: row.row,
          column: HEADERS[6],
          message:
            "Faol fan kodlarini takrorsiz, nuqtali vergul bilan yozing; ko‘pi bilan 30 ta.",
        });
      bodies.push(body);
    }
    return { issues, bodies };
  }
  async upload(
    req: AuthRequest,
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
  ) {
    if (
      !file ||
      file.size > XLSX_LIMIT ||
      file.originalname.length > 200 ||
      !file.originalname.toLowerCase().endsWith(".xlsx")
    ) {
      file?.buffer.fill(0);
      throw new ImportError("IMPORT_TYPE");
    }
    // Private in-memory quarantine after authorization/rate limits. Only values
    // from the bounded, strict OOXML worker survive; the source file is discarded.
    const hash = createHash("sha256").update(file.buffer).digest("hex");
    let rows: string[][];
    try {
      rows = await parseInWorker(file.buffer);
    } catch {
      throw new ImportError("IMPORT_STRUCTURE");
    } finally {
      file.buffer.fill(0);
    }
    const records = rows
      .map((values, i) => ({ row: i + 2, values }))
      .filter((row) => row.values.some((v) => v.trim()));
    if (!records.length) throw new ImportError("IMPORT_EMPTY");
    return this.academic.write(req, async (tx) => {
      await tx.teacherImport.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });
      const result = await this.validateRows(tx, req.actor.schoolId, records);
      const job = await tx.teacherImport.create({
        data: {
          schoolId: req.actor.schoolId,
          actorId: req.actor.id,
          sessionId: req.sessionId,
          sourceHash: hash,
          templateVersion: TEMPLATE_VERSION,
          status: result.issues.length ? "INVALID" : "READY",
          total: records.length,
          errors: result.issues.length,
          expiresAt: new Date(Date.now() + 30 * 60000),
        },
        select: reportSelect,
      });
      await tx.teacherImport.update({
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
        action: "TEACHER_IMPORT_CHECKED",
        entityId: job.id,
        after: { status: job.status, total: job.total, errors: job.errors },
      });
      return { ...job, version: 1 };
    });
  }
  current(req: AuthRequest) {
    return this.db.teacherImport.findFirst({
      where: {
        actorId: req.actor.id,
        schoolId: req.actor.schoolId,
        sessionId: req.sessionId,
        templateVersion: TEMPLATE_VERSION,
        expiresAt: { gt: new Date() },
        status: { in: ["READY", "INVALID", "COMPLETED"] },
      },
      orderBy: { createdAt: "desc" },
      select: reportSelect,
    });
  }
  async owned(tx: Prisma.TransactionClient, req: AuthRequest, id: string) {
    const job = await tx.teacherImport.findFirst({
      where: {
        id,
        schoolId: req.actor.schoolId,
        actorId: req.actor.id,
        sessionId: req.sessionId,
        templateVersion: TEMPLATE_VERSION,
      },
    });
    if (!job) throw new HttpException("Not found", 404);
    if (job.expiresAt <= new Date())
      throw new ImportError("IMPORT_EXPIRED", 410);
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
        throw new ImportError("IMPORT_INVALID", 409);
      const preview = unseal(id, job.encryptedPreview);
      if (
        preview.hash !== job.sourceHash ||
        preview.version !== job.templateVersion ||
        preview.version !== TEMPLATE_VERSION
      )
        throw new ImportError("IMPORT_CHANGED", 409);
      const checked = await this.validateRows(
        tx,
        req.actor.schoolId,
        preview.rows,
      );
      if (
        checked.issues.length ||
        normalizedHash(checked.bodies) !== preview.normalizedHash
      )
        throw new ImportError("IMPORT_CHANGED", 409);
      // Use one bound JSON parameter per bounded batch, instead of compiling
      // thousands of ORM value parameters. Row triggers, FKs and uniqueness
      // checks still run, under the same actor/school locks and atomic audit.
      const created: { id: string; employeeNo: string }[] = [];
      for (let start = 0; start < checked.bodies.length; start += 1000) {
        const rows = checked.bodies.slice(start, start + 1000).map(body => this.staff.data(body));
        created.push(
          ...(await tx.$queryRaw<{ id: string; employeeNo: string }[]>`
            INSERT INTO "StaffProfile" ("id","schoolId","importId","employeeNo","lastName","firstName","middleName","phone","kind","position","startDate")
            SELECT gen_random_uuid(),${req.actor.schoolId},${id}::uuid,r."employeeNo",r."lastName",r."firstName",r."middleName",r."phone",r."kind"::"StaffKind",r."position",r."startDate"::date
            FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r("employeeNo" text,"lastName" text,"firstName" text,"middleName" text,"phone" text,"kind" text,"position" text,"startDate" text)
            RETURNING "id","employeeNo"`),
        );
      }
      const byNumber = new Map(created.map((row) => [row.employeeNo, row.id]));
      const assignments = checked.bodies.flatMap((body) =>
        body.subjectIds.map((subjectId) => ({
          schoolId: req.actor.schoolId,
          staffId: byNumber.get(body.employeeNo)!,
          subjectId,
        })),
      );
      for (let start = 0; start < assignments.length; start += 5000) {
        const rows = assignments.slice(start, start + 5000).map(({ staffId, subjectId }) => ({ staffId, subjectId }));
        await tx.$executeRaw`
          INSERT INTO "StaffSubject" ("id","schoolId","staffId","subjectId")
          SELECT gen_random_uuid(),${req.actor.schoolId},r."staffId",r."subjectId"
          FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r("staffId" uuid,"subjectId" uuid)`;
      }
      await tx.teacherImport.update({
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
        action: "TEACHER_IMPORT_COMPLETED",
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
        throw new ImportError("IMPORT_INVALID", 409);
      await tx.teacherImport.update({
        where: { id },
        data: { status: "CANCELLED", encryptedPreview: null },
      });
      return { id, status: "CANCELLED" };
    });
  }
}
@Injectable()
class UploadLimit implements NestInterceptor {
  constructor(private readonly imports: TeacherImportService) {}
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
@Controller("imports/teachers")
@Director()
export class TeacherImportController {
  constructor(private readonly imports: TeacherImportService) {}
  @Get("template") async template(@Res() res: Response) {
    const bytes = await teacherTemplate();
    res
      .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
      .setHeader(
        "Content-Disposition",
        'attachment; filename="oqituvchilar-v1.xlsx"',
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
  ) {
    return this.imports.upload(req, file);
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
