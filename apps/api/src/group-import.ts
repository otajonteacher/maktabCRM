import {studentCode} from './student-rules';
import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  HttpException,
  Injectable,
  NestInterceptor,
  NotFoundException,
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
import { IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { Prisma } from "@prisma/client";
import { AuthRequest, Director } from "./security";
import { Database } from "./database";
import { GroupService, AssignmentRow } from "./groups";
import { ImportUploadSlots } from "./import-upload";
import { config } from "./config";
import { canonical, digest } from "./crypto";
import {
  GROUP_TEMPLATE_VERSION,
  groupTemplate,
  parseInWorker,
  XLSX_LIMIT,
} from "./teacher-xlsx";
import { XLSX_MIME } from "./xlsx-workbook";
const messages = {
  IMPORT_TYPE: "Faqat .xlsx formatidagi Excel faylini yuklash mumkin.",
  IMPORT_STRUCTURE:
    "Excel tuzilishi qo‘llab-quvvatlanmaydi. Yangi namuna oling; formula, makros, tashqi havola, filtr va yashirin satrlarni olib tashlang. Barcha kataklar matn bo‘lsin.",
  IMPORT_EMPTY:
    "Malumotlar varag‘ini A2 dan to‘ldiring. Namuna import qilinmaydi.",
  IMPORT_EXPIRED: "Oldindan ko‘rish muddati tugagan. Faylni qayta tekshiring.",
  IMPORT_INVALID: "Barcha xatolar tuzatilmaguncha taqsimlash saqlanmaydi.",
  IMPORT_CHANGED:
    "Sinf, guruh yoki taqsimlash ma’lumotlari o‘zgargan. Faylni qayta tekshiring.",
} as const;
export class GroupImportError extends HttpException {
  constructor(
    readonly code: keyof typeof messages,
    status = 400,
  ) {
    super({ code, message: messages[code] }, status);
  }
}
const key = Buffer.from(
  hkdfSync(
    "sha256",
    config.encryptionKey,
    Buffer.alloc(0),
    "maktabcrm:group-import:v1",
    32,
  ),
);
type Snapshot = {
  version: string;
  sourceHash: string;
  rows: AssignmentRow[];
  checkedHash: string;
  periods: Record<number, { startDate: string; endDate: string }>;
  issues: { row: number; column: string; message: string }[];
};
function seal(id: string, value: Snapshot) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(id));
  const bytes = Buffer.concat([
    c.update(JSON.stringify(value), "utf8"),
    c.final(),
  ]);
  return Buffer.concat([iv, c.getAuthTag(), bytes]).toString("base64");
}
function open(id: string, value: string): Snapshot {
  const b = Buffer.from(value, "base64"),
    c = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  c.setAAD(Buffer.from(id));
  c.setAuthTag(b.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([c.update(b.subarray(28)), c.final()]).toString("utf8"),
  );
}
class UploadQuery {
  @IsUUID() schemeId!: string;
}
class PageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(400) page = 1;
}
class ConfirmBody {
  @IsInt() @Min(1) @Max(1) version!: number;
}
const report = {
  id: true,
  schemeId: true,
  scheme: { select: { code: true, name: true } },
  status: true,
  total: true,
  errors: true,
  accepted: true,
  unchanged: true,
  failureCode: true,
  expiresAt: true,
} as const;
@Injectable()
export class GroupImportService implements OnModuleDestroy {
  private readonly timer: NodeJS.Timeout;
  constructor(
    private readonly db: Database,
    private readonly groups: GroupService,
    private readonly slots: ImportUploadSlots,
  ) {
    this.timer = setInterval(() => void this.cleanup().catch(() => {}), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  cleanup() {
    return this.db.groupImport.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
  }
  reserve(req: AuthRequest) {
    return this.slots.reserve(req, "group");
  }
  release(req: AuthRequest) {
    this.slots.release(req);
  }
  async checked(
    tx: Prisma.TransactionClient,
    schoolId: string,
    schemeId: string,
    rows: AssignmentRow[],
  ) {
    const result = await this.groups.validateRows(tx, schoolId, schemeId, rows);
    const scheme = await tx.groupScheme.findFirstOrThrow({
        where: { id: schemeId, schoolId },
        select: { version: true },
      }),
      groups = await tx.teachingGroup.findMany({
        where: {
          schoolId,
          schemeId,
          code: { in: [...new Set(rows.map((r) => r.groupCode))] },
        },
        select: { id: true, version: true },
        orderBy: { id: "asc" },
      });
    return {
      ...result,
      checkedHash: digest(
        canonical({
          bodies: result.bodies,
          schemeVersion: scheme.version,
          groups,
        }),
      ),
    };
  }
  async upload(
    req: AuthRequest,
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
    schemeId: string,
  ) {
    if (
      !file?.buffer ||
      !/^[^\x00-\x1f/\\]{1,190}\.xlsx$/i.test(file.originalname) ||
      file.size > XLSX_LIMIT ||
      file.buffer.length !== file.size
    )
      throw new GroupImportError("IMPORT_TYPE");
    await this.groups.scheme(this.db, req.actor.schoolId, schemeId, true);
    let raw: string[][];
    try {
      raw = await parseInWorker(file.buffer, "groups");
    } catch {
      throw new GroupImportError("IMPORT_STRUCTURE");
    }
    if (!raw.length) throw new GroupImportError("IMPORT_EMPTY");
    const rows = raw.map((values, i) => ({
        row: i + 2,
        studentNo: studentCode(values[0].normalize("NFC")),
        lastName: values[1].normalize("NFC").trim(),
        firstName: values[2].normalize("NFC").trim(),
        middleName: values[3].normalize("NFC").trim(),
        groupCode: values[4].trim().toUpperCase(),
      })),
      id = randomUUID(),
      sourceHash = digest(file.buffer.toString("base64"));
    return this.groups.write(req, async (tx) => {
      const checked = await this.checked(
          tx,
          req.actor.schoolId,
          schemeId,
          rows,
        ),
        status = checked.issues.length
          ? ("INVALID" as const)
          : ("READY" as const);
      await tx.groupImport.create({
        data: {
          id,
          schoolId: req.actor.schoolId,
          actorId: req.actor.id,
          sessionId: req.sessionId,
          schemeId,
          sourceHash,
          templateVersion: GROUP_TEMPLATE_VERSION,
          status,
          total: rows.length,
          errors: checked.issues.length,
          expiresAt: new Date(Date.now() + 1800000),
          encryptedPreview: seal(id, {
            version: GROUP_TEMPLATE_VERSION,
            sourceHash,
            rows,
            periods: Object.fromEntries(
              checked.bodies.map((b) => [
                b.row,
                { startDate: b.startDate, endDate: b.endDate },
              ]),
            ),
            issues: checked.issues,
            checkedHash: checked.checkedHash,
          }),
        },
      });
      await this.groups.record(tx, req, "GROUP_IMPORT_CHECKED", id, {
        schemeId,
        status,
        total: rows.length,
        errors: checked.issues.length,
      });
      return { id, status, total: rows.length, errors: checked.issues.length };
    });
  }
  async owned(tx: Prisma.TransactionClient, req: AuthRequest, id: string) {
    const job = await tx.groupImport.findFirst({
      where: {
        id,
        schoolId: req.actor.schoolId,
        actorId: req.actor.id,
        sessionId: req.sessionId,
      },
    });
    if (!job) throw new NotFoundException();
    if (job.expiresAt <= new Date())
      throw new GroupImportError("IMPORT_EXPIRED", 410);
    return job;
  }
  async current(req: AuthRequest, schemeId: string) {
    await this.groups.scheme(this.db,req.actor.schoolId,schemeId);
    return {
      job: await this.db.groupImport.findFirst({
        where: {
          schoolId: req.actor.schoolId,
          actorId: req.actor.id,
          sessionId: req.sessionId,
          schemeId,
          expiresAt: { gt: new Date() },
          status: { not: "CANCELLED" },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: report,
      }),
    };
  }
  async preview(req: AuthRequest, id: string, page: number) {
    const job = await this.owned(this.db, req, id),
      row = await this.db.groupImport.findFirstOrThrow({
        where: {
          id,
          schoolId: req.actor.schoolId,
          actorId: req.actor.id,
          sessionId: req.sessionId,
        },
        select: report,
      });
    if (!job.encryptedPreview)
      return { ...row, page, items: [], issues: [], hasNext: false };
    const snapshot = open(id, job.encryptedPreview);
    if (
      snapshot.version !== GROUP_TEMPLATE_VERSION ||
      snapshot.sourceHash !== job.sourceHash
    )
      throw new GroupImportError("IMPORT_CHANGED", 409);
    return {
      ...row,
      page,
      items: snapshot.rows
        .slice((page - 1) * 25, page * 25)
        .map((r) => ({ ...r, ...snapshot.periods[r.row] })),
      issues: snapshot.issues.slice((page - 1) * 50, page * 50),
      hasNext:
        page * 25 < snapshot.rows.length || page * 50 < snapshot.issues.length,
    };
  }
  confirm(req: AuthRequest, id: string) {
    return this.groups.write(req, async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "GroupImport" WHERE "id"=${id}::uuid AND "schoolId"=${req.actor.schoolId} AND "actorId"=${req.actor.id}::uuid AND "sessionId"=${req.sessionId}::uuid FOR UPDATE`;
      const job = await this.owned(tx, req, id);
      if (job.status === "COMPLETED")
        return {
          id,
          status: job.status,
          accepted: job.accepted,
          unchanged: job.unchanged,
        };
      if (job.status !== "READY" || !job.encryptedPreview)
        throw new GroupImportError("IMPORT_INVALID", 409);
      const snapshot = open(id, job.encryptedPreview);
      if (
        snapshot.version !== GROUP_TEMPLATE_VERSION ||
        snapshot.sourceHash !== job.sourceHash ||
        snapshot.issues.length
      )
        throw new GroupImportError("IMPORT_CHANGED", 409);
      const checked = await this.checked(
        tx,
        req.actor.schoolId,
        job.schemeId,
        snapshot.rows,
      );
      if (checked.issues.length || checked.checkedHash !== snapshot.checkedHash)
        throw new GroupImportError("IMPORT_CHANGED", 409);
      const accepted = await this.groups.insertMembers(
          tx,
          req.actor.schoolId,
          checked.bodies,
        ),
        unchanged = checked.bodies.length - accepted;
      await tx.groupImport.update({
        where: { id },
        data: {
          status: "COMPLETED",
          accepted,
          unchanged,
          encryptedPreview: null,
        },
      });
      await this.groups.record(tx, req, "GROUP_IMPORT_COMPLETED", id, {
        schemeId: job.schemeId,
        accepted,
        unchanged,
        status: "COMPLETED",
      });
      return { id, status: "COMPLETED", accepted, unchanged };
    });
  }
  cancel(req: AuthRequest, id: string) {
    return this.groups.write(req, async (tx) => {
      const job = await this.owned(tx, req, id);
      if (job.status === "COMPLETED")
        throw new GroupImportError("IMPORT_INVALID", 409);
      await tx.groupImport.update({
        where: { id },
        data: { status: "CANCELLED", encryptedPreview: null },
      });
      await this.groups.record(tx, req, "GROUP_IMPORT_CANCELLED", id, {
        schemeId: job.schemeId,
        status: "CANCELLED",
      });
      return { id, status: "CANCELLED" };
    });
  }
}
@Injectable()
class GroupUploadLimit implements NestInterceptor {
  constructor(private readonly imports: GroupImportService) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    let reserved = false;
    return defer(async () => {
      await this.imports.reserve(req);
      reserved = true;
      return true;
    }).pipe(
      switchMap(() => next.handle()),
      finalize(() => {
        const file = (req as AuthRequest & { file?: { buffer?: Buffer } }).file;
        if (Buffer.isBuffer(file?.buffer)) file.buffer.fill(0);
        if (reserved) this.imports.release(req);
      }),
    );
  }
}
@Controller("imports/groups")
@Director()
export class GroupImportController {
  constructor(private readonly imports: GroupImportService) {}
  @Get("template") async template(@Res() res: Response) {
    const bytes = await groupTemplate(),
      clear = () => bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="guruhlar-v2.xlsx"',
      );
    res.send(bytes);
  }
  @Post()
  @UseInterceptors(
    GroupUploadLimit,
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
    @Req() r: AuthRequest,
    @UploadedFile()
    file: { originalname: string; size: number; buffer: Buffer } | undefined,
    @Query() q: UploadQuery,
  ) {
    return this.imports.upload(r, file, q.schemeId);
  }
  @Get("current") current(@Req() r: AuthRequest, @Query() q: UploadQuery) {
    return this.imports.current(r, q.schemeId);
  }
  @Get(":id") preview(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: PageQuery,
  ) {
    return this.imports.preview(r, id, q.page);
  }
  @Post(":id/confirm") confirm(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() _body: ConfirmBody,
  ) {
    return this.imports.confirm(r, id);
  }
  @Post(":id/cancel") cancel(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() _body: ConfirmBody,
  ) {
    return this.imports.cancel(r, id);
  }
}
