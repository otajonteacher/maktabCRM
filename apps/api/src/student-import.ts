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
import {
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  validate,
  ValidationError,
} from "class-validator";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { Prisma } from "@prisma/client";
import { AuthRequest, Director } from "./security";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { GuardianContact, StudentBody, StudentService } from "./students";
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
  IMPORT_DUPLICATE:
    "Bu o‘quvchilar shu o‘quv yilida avval import qilingan. Mavjud kartalarni tekshiring; vasiy qo‘shish uchun tegishli rejimni tanlang.",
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
  studentNo: string;
  classId: string | null;
  admissionDate: string | null;
  endDate: string | null;
  guardian: GuardianContact;
  studentId: string | null;
  studentVersion: number | null;
  guardianVersion: number | null;
  guardianId: string | null;
  unchanged: boolean;
};
type ImportMode = "CREATE" | "CONTACTS";
const same = (a: string, b: string) =>
  a.normalize("NFC").trim().toLocaleLowerCase("uz") ===
  b.normalize("NFC").trim().toLocaleLowerCase("uz");
const normalizedHash = (bodies: ImportedStudent[]) =>
  createHash("sha256").update(canonical(bodies)).digest("hex");
const receiptKey = Buffer.from(
  hkdfSync(
    "sha256",
    config.encryptionKey,
    Buffer.alloc(0),
    "maktabcrm:student-creation-receipt:v1",
    32,
  ),
);
const creationHash = (academicYearId: string, bodies: ImportedStudent[]) =>
  createHmac("sha256", receiptKey)
    .update(
      canonical({
        academicYearId,
        // Bind creation to the pupil set, not mutable contacts/class details.
        // Reuploading the same pupils with edited guardians must use CONTACTS.
        rows: bodies
          .map(({ profile }) =>
            canonical({
              ...profile,
              lastName: profile.lastName
                .normalize("NFC")
                .toLocaleLowerCase("uz"),
              firstName: profile.firstName
                .normalize("NFC")
                .toLocaleLowerCase("uz"),
              middleName: profile.middleName
                .normalize("NFC")
                .toLocaleLowerCase("uz"),
            }),
          )
          .sort(),
      }),
    )
    .digest("hex");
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
  @IsIn(["CREATE", "CONTACTS"]) mode: ImportMode = "CREATE";
}
class ConfirmBody {
  @IsInt() @Min(1) @Max(1) version!: number;
}
const reportSelect = {
  mode: true,
  unchanged: true,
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
type FieldChecks = Map<
  number,
  { contactErrors: ValidationError[]; errors: ValidationError[] }
>;
function importFields(values: string[]) {
  const v = values.map((value) => value.trim());
  const gender = v[5].toUpperCase();
  const profile = Object.assign(new StudentBody(), {
    lastName: v[1],
    firstName: v[2],
    middleName: v[3],
    birthDate: v[4] || null,
    gender:
      gender === "OGIL"
        ? StudentGender.MALE
        : gender === "QIZ"
          ? StudentGender.FEMALE
          : StudentGender.UNKNOWN,
  });
  const guardian = Object.assign(new GuardianContact(), {
    lastName: v[8],
    firstName: v[9],
    middleName: v[10],
    relationship:
      (
        { OTA: "FATHER", ONA: "MOTHER", VASIY: "GUARDIAN" } as Record<
          string,
          string
        >
      )[v[11].toUpperCase()] || v[11],
    phone: v[12],
    secondaryPhone: v[13],
    email: v[14],
    telegram: v[15],
  });
  return { values: v, profile, guardian };
}
async function checkImportFields(rows: Row[]): Promise<FieldChecks> {
  const result: FieldChecks = new Map();
  for (const row of rows) {
    const { profile, guardian } = importFields(row.values);
    const options = {
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: { target: false, value: false },
    };
    result.set(row.row, {
      contactErrors: await validate(guardian, options),
      errors: await validate(profile, options),
    });
  }
  return result;
}

@Injectable()
export class StudentImportService implements OnModuleDestroy {
  private readonly cleanupTimer: NodeJS.Timeout;
  private readonly preparations = new Map<
    string,
    { ciphertext: string; checks: Promise<FieldChecks>; users: number }
  >();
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
    this.preparations.clear();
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
    mode: ImportMode = "CREATE",
    fieldChecks?: FieldChecks,
  ) {
    const year = await this.academic.year(tx, schoolId, academicYearId);
    if (mode === "CREATE") this.academic.editable(year.status);
    const today = schoolToday();
    const classes = await tx.schoolClass.findMany({
      where: {
        schoolId,
        academicYearId,
        active: true,
        code: {
          in: [
            ...new Set(
              rows.map((r) => r.values[6].trim().toUpperCase()).filter(Boolean),
            ),
          ],
        },
      },
      select: { id: true, code: true, capacity: true },
    });
    const byCode = new Map(classes.map((c) => [c.code, c]));
    const existing =
      mode === "CONTACTS"
        ? await tx.student.findMany({
            where: {
              schoolId,
              studentNo: {
                in: [
                  ...new Set(
                    rows
                      .map((r) => studentCode(r.values[0]))
                      .filter(Boolean),
                  ),
                ],
              },
            },
            select: {
              id: true,
              studentNo: true,
              lastName: true,
              firstName: true,
              middleName: true,
              birthDate: true,
              gender: true,
              version: true,
              guardians: {
                where: { validTo: null },
                select: {
                  relationship: true,
                  guardian: {
                    select: {
                      id: true,
                      lastName: true,
                      firstName: true,
                      middleName: true,
                      phone: true,
                      secondaryPhone: true,
                      email: true,
                      telegram: true,
                      version: true,
                      active: true,
                    },
                  },
                },
              },
            },
          })
        : [];
    const existingByNumber = new Map(existing.map((s) => [s.studentNo, s]));
    const seen = new Set<string>(),
      issues: Issue[] = [],
      bodies: ImportedStudent[] = [];
    const issue = (row: Row, column: number, message: string) =>
      issues.push({ row: row.row, column: HEADERS[column], message });
    for (const row of rows) {
      const { values, profile, guardian } = importFields(row.values);
      const [
        number,
        lastName,
        firstName,
        middleName,
        birthDate,
        genderText,
        classCode,
        date,
        guardianLastName,
        guardianFirstName,
        guardianMiddleName,
        relationshipText,
        phone,
        secondaryPhone,
        email,
        telegram,
      ] = values;
      const studentNo = studentCode(number),
        gender = genderText.toUpperCase();
      const contactErrors =
        fieldChecks?.get(row.row)?.contactErrors ??
        (await validate(guardian, {
          whitelist: true,
          forbidNonWhitelisted: true,
          validationError: { target: false, value: false },
        }));
      const contactColumns: Record<string, number> = {
        lastName: 8,
        firstName: 9,
        middleName: 10,
        relationship: 11,
        phone: 12,
        secondaryPhone: 13,
        email: 14,
        telegram: 15,
      };
      for (const error of contactErrors)
        issue(
          row,
          contactColumns[error.property] ?? 8,
          error.property === "relationship"
            ? "Qarindoshlik OTA, ONA yoki VASIY bo‘lsin."
            : error.property === "phone" || error.property === "secondaryPhone"
              ? "Telefon xalqaro formatda bo‘lsin: + va 8–15 raqam; asosiy telefon majburiy."
              : error.property === "email"
                ? "Email manzilini to‘g‘ri yozing yoki bo‘sh qoldiring."
                : error.property === "telegram"
                  ? "Telegram @username ko‘rinishida bo‘lsin yoki bo‘sh qoldiring; havola kiritmang."
                  : "Vasiy maydoni formati yoki uzunligi noto‘g‘ri. Ism va familiya majburiy.",
        );
      const errors =
        fieldChecks?.get(row.row)?.errors ??
        (await validate(profile, {
          whitelist: true,
          forbidNonWhitelisted: true,
          validationError: { target: false, value: false },
        }));
      const columns: Record<string, number> = {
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
      if (birthDate && birthDate > today)
        issue(row, 4, "Tug‘ilgan sana kelajakda bo‘lmasin.");
      if (gender && !["OGIL", "QIZ"].includes(gender))
        issue(row, 5, "Jins OGIL, QIZ yoki bo‘sh bo‘lsin.");
      const rowKey =
        mode === "CONTACTS"
          ? studentNo
          : canonical(
              row.values
                .slice(1)
                .map((v) => v.trim().normalize("NFC").toLocaleLowerCase("uz")),
            );
      if (seen.has(rowKey))
        issue(
          row,
          0,
          mode === "CONTACTS"
            ? "O‘quvchi raqami faylda takrorlangan."
            : "O‘quvchi ma’lumotlari faylda takrorlangan. Takror qatorni olib tashlang.",
        );
      seen.add(rowKey);
      if (mode === "CREATE" && studentNo)
        issue(
          row,
          0,
          "Yangi o‘quvchi uchun raqam ustunini bo‘sh qoldiring. Raqam saqlashda avtomatik beriladi.",
        );
      if (mode === "CONTACTS" && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(studentNo))
        issue(row, 0, "Mavjud kartadagi ichki o‘quvchi raqamini kiriting.");
      const current = existingByNumber.get(studentNo);
      let unchanged = false;
      if (mode === "CONTACTS") {
        if (!current)
          issue(
            row,
            0,
            "Bu raqamli o‘quvchi mavjud emas. Yangi kartalar rejimidan foydalaning.",
          );
        else {
          if (
            !same(current.lastName, lastName) ||
            !same(current.firstName, firstName) ||
            !same(current.middleName, middleName) ||
            (current.birthDate?.toISOString().slice(0, 10) || "") !==
              birthDate ||
            current.gender !== profile.gender
          )
            issue(
              row,
              0,
              "Raqamga tegishli o‘quvchining F.I.Sh., tug‘ilgan sanasi yoki jinsi mos emas. Karta ma’lumotlarini tekshiring.",
            );
          if (current.guardians.length) {
            const link = current.guardians[0],
              g = link.guardian;
            unchanged =
              current.guardians.length === 1 &&
              g.active &&
              link.relationship === guardian.relationship &&
              [
                "lastName",
                "firstName",
                "middleName",
                "phone",
                "secondaryPhone",
                "email",
                "telegram",
              ].every((key) =>
                same(
                  g[key as keyof typeof g] as string,
                  guardian[key as keyof GuardianContact] as string,
                ),
              );
            if (!unchanged)
              issue(
                row,
                8,
                "Kartada vasiy mavjud. Import uni almashtirmaydi; o‘quvchi kartasida tahrirlang yoki eski bog‘lanishni bekor qiling.",
              );
          }
        }
      }
      const target = byCode.get(classCode.toUpperCase());
      if (mode === "CREATE") {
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
            date <= today &&
            (!birthDate || date >= birthDate);
        }
        if (date && !validDate)
          issue(
            row,
            7,
            "Qabul sanasi haqiqiy, kelajakda bo‘lmagan va o‘quv yiliga mos YYYY-MM-DD matni bo‘lsin.",
          );
      }
      bodies.push({
        profile,
        studentNo,
        classId: mode === "CREATE" ? (target?.id ?? null) : null,
        admissionDate: mode === "CREATE" ? date || null : null,
        endDate:
          mode === "CREATE" && target
            ? nextDate(year.endDate).toISOString().slice(0, 10)
            : null,
        guardian,
        studentId: mode === "CONTACTS" ? (current?.id ?? null) : null,
        studentVersion: mode === "CONTACTS" ? (current?.version ?? null) : null,
        guardianId:
          mode === "CONTACTS"
            ? (current?.guardians[0]?.guardian.id ?? null)
            : null,
        guardianVersion:
          mode === "CONTACTS"
            ? (current?.guardians[0]?.guardian.version ?? null)
            : null,
        unchanged,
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
    mode: ImportMode = "CREATE",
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
        mode,
      );
      if (
        mode === "CREATE" &&
        !result.issues.length &&
        (await tx.studentCreationReceipt.findUnique({
          where: {
            schoolId_contentHash: {
              schoolId: req.actor.schoolId,
              contentHash: creationHash(academicYearId, result.bodies),
            },
          },
          select: { importId: true },
        }))
      )
        throw new StudentImportError("IMPORT_DUPLICATE", 409);
      const job = await tx.studentImport.create({
        data: {
          schoolId: req.actor.schoolId,
          actorId: req.actor.id,
          sessionId: req.sessionId,
          academicYearId,
          sourceHash: hash,
          templateVersion: TEMPLATE_VERSION,
          mode,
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
        after: {
          status: job.status,
          total: job.total,
          errors: job.errors,
          mode,
        },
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
      // Only pupil fields are returned in preview. Guardian contacts are read
      // through the authorized pupil card, never the roster/import/audit UI.
      rows:
        preview?.rows.slice((page - 1) * 25, page * 25).map((r) => ({
          row: r.row,
          values: r.values.slice(0, 8),
          hasGuardian: Boolean(
            r.values[8]?.trim() && r.values[9]?.trim() && r.values[12]?.trim(),
          ),
        })) ?? [],
      issues: preview?.issues.slice((page - 1) * 200, page * 200) ?? [],
      rowPages: Math.ceil(job.total / 25),
      issuePages: Math.ceil(job.errors / 200),
    };
  }
  async confirm(req: AuthRequest, id: string) {
    // Pure DTO validation is bounded and runs before holding DB locks. The exact
    // encrypted envelope, actor/session and all mutable sources are rechecked
    // under the existing school transaction before any write.
    const initial = await this.owned(this.db, req, id);
    let prepared: FieldChecks | undefined;
    let entry:
      | { ciphertext: string; checks: Promise<FieldChecks>; users: number }
      | undefined;
    let held = false;
    try {
      if (initial.status === "READY" && initial.encryptedPreview) {
        const preview = unseal(id, initial.encryptedPreview);
        if (
          preview.hash !== initial.sourceHash ||
          preview.version !== initial.templateVersion ||
          preview.version !== TEMPLATE_VERSION ||
          preview.rows.length > 5000
        )
          throw new StudentImportError("IMPORT_CHANGED", 409);
        entry = this.preparations.get(id);
        if (entry && entry.ciphertext !== initial.encryptedPreview)
          throw new StudentImportError("IMPORT_CHANGED", 409);
        if (!entry) {
          if (this.preparations.size >= 2) throw new HttpException("Busy", 429);
          entry = {
            ciphertext: initial.encryptedPreview,
            checks: checkImportFields(preview.rows),
            users: 0,
          };
          this.preparations.set(id, entry);
        }
        entry.users++;
        held = true;
        prepared = await entry.checks;
      }
      return await this.academic.write(req, async (tx) => {
        const job = await this.owned(tx, req, id);
        if (job.status === "COMPLETED")
          return {
            id,
            status: job.status,
            accepted: job.accepted,
            unchanged: job.unchanged,
            mode: job.mode,
          };
        if (job.status !== "READY" || !job.encryptedPreview)
          throw new StudentImportError("IMPORT_INVALID", 409);
        if (entry && job.encryptedPreview !== entry.ciphertext)
          throw new StudentImportError("IMPORT_CHANGED", 409);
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
          job.mode as ImportMode,
          prepared,
        );
        if (
          checked.issues.length ||
          normalizedHash(checked.bodies) !== preview.normalizedHash
        )
          throw new StudentImportError("IMPORT_CHANGED", 409);
        // Keep each statement below PostgreSQL's parameter limit and serialize adapter queries in this transaction.
        const created =
          job.mode === "CREATE"
            ? checked.bodies.map((body) => ({ id: randomUUID(), body }))
            : [];
        if (job.mode === "CREATE") {
          const contentHash = creationHash(job.academicYearId, checked.bodies);
          if (
            await tx.studentCreationReceipt.findUnique({
              where: {
                schoolId_contentHash: {
                  schoolId: req.actor.schoolId,
                  contentHash,
                },
              },
              select: { importId: true },
            })
          )
            throw new StudentImportError("IMPORT_DUPLICATE", 409);
          await tx.$executeRaw`INSERT INTO "StudentCreationReceipt" ("schoolId","contentHash","importId") VALUES (${req.actor.schoolId},${contentHash},${id}::uuid)`;
          // Allocate this confirmed import's number range once inside the same
          // transaction. The bounded definer function keeps every row guard,
          // immutable identity and runtime column restriction in place.
          const rows = created.map(({ id: studentId, body }) => ({
            id: studentId,
            ...this.students.data(body.profile),
            status: body.classId ? "ACTIVE" : "READY",
          }));
          const result = await tx.$queryRaw<{ count: number }[]>`
            SELECT public.import_student_batch(
              ${req.actor.schoolId}, ${id}::uuid, ${req.actor.id}::uuid,
              ${req.sessionId}::uuid, ${JSON.stringify(rows)}::jsonb
            ) AS count`;
          if (result[0]?.count !== created.length)
            throw new StudentImportError("IMPORT_CHANGED", 409);
          const enrollments = created
            .filter(({ body }) => body.classId)
            .map(({ id: studentId, body }) => ({
              schoolId: req.actor.schoolId,
              studentId,
              classId: body.classId!,
              startDate: dateOnly(body.admissionDate!),
              endDate: dateOnly(body.endDate!),
            }));
          for (let start = 0; start < enrollments.length; start += 1000)
            await tx.classEnrollment.createMany({
              data: enrollments.slice(start, start + 1000),
            });
        }
        const additions = checked.bodies
          .map((b, index) => ({
            body: b,
            id: randomUUID(),
            studentId: job.mode === "CREATE" ? created[index].id : b.studentId!,
          }))
          .filter((a) => !a.body.unchanged);
        const batchSize = job.mode === "CREATE" ? 5000 : 1000;
        for (let start = 0; start < additions.length; start += batchSize) {
          const batch = additions.slice(start, start + batchSize);
          const phones=[...new Set(batch.map(a=>a.body.guardian.phone))];
          const existingContacts=await tx.guardian.findMany({where:{schoolId:req.actor.schoolId,phone:{in:phones},mergedIntoId:null,deletedAt:null},select:{id:true,phone:true,active:true},take:10001});
          const reserved=new Map<string,string>();
          for(const g of existingContacts){if(!g.active||reserved.has(g.phone))throw new StudentImportError('IMPORT_CHANGED',409);reserved.set(g.phone,g.id);}
          const contacts:({id:string}&ReturnType<StudentService['contactData']>)[]=[];
          for(const a of batch)if(!reserved.has(a.body.guardian.phone)){reserved.set(a.body.guardian.phone,a.id);contacts.push({id:a.id,...this.students.contactData(a.body.guardian)});}
          // Two bounded JSON parameters avoid thousands of duplicate SQL
          // placeholders. Ordinary runtime INSERT privileges and every DB
          // profile/guardian/foreign-key guard remain in force.
          await tx.$executeRaw`
            INSERT INTO "Guardian" ("id","schoolId","lastName","firstName","middleName","phone","secondaryPhone","email","telegram")
            SELECT x.id,${req.actor.schoolId},x."lastName",x."firstName",x."middleName",x.phone,x."secondaryPhone",x.email,x.telegram
            FROM jsonb_to_recordset(${JSON.stringify(contacts)}::jsonb)
            AS x(id uuid,"lastName" text,"firstName" text,"middleName" text,phone text,"secondaryPhone" text,email text,telegram text)`;
          const links = batch.map((a) => ({
            studentId: a.studentId,
            guardianId: reserved.get(a.body.guardian.phone)!,
            relationship: a.body.guardian.relationship,
          }));
          await tx.$executeRaw`
            INSERT INTO "StudentGuardian" ("id","schoolId","studentId","guardianId","importId","relationship","primaryContact","financialAccess","notifications","confirmedById")
            SELECT gen_random_uuid(),${req.actor.schoolId},x."studentId",x."guardianId",${id}::uuid,
              x.relationship::public."GuardianRelationship",true,false,false,${req.actor.id}::uuid
            FROM jsonb_to_recordset(${JSON.stringify(links)}::jsonb)
            AS x("studentId" uuid,"guardianId" uuid,relationship text)`;
          if (job.mode === "CONTACTS")
            await tx.student.updateMany({
              where: {
                schoolId: req.actor.schoolId,
                id: { in: batch.map((a) => a.studentId) },
              },
              data: { version: { increment: 1 } },
            });
        }
        const accepted =
          job.mode === "CREATE" ? created.length : additions.length;
        const unchanged = checked.bodies.length - additions.length;
        await tx.studentImport.update({
          where: { id },
          data: {
            status: "COMPLETED",
            accepted,
            unchanged,
            encryptedPreview: null,
          },
        });
        await audit(tx, {
          actorId: req.actor.id,
          actorName: req.actor.name,
          actorRole: req.actor.role,
          action: "STUDENT_IMPORT_COMPLETED",
          entityId: id,
          after: { status: "COMPLETED", accepted, unchanged, mode: job.mode },
        });
        return { id, status: "COMPLETED", accepted, unchanged, mode: job.mode };
      });
    } finally {
      if (
        held &&
        entry &&
        --entry.users === 0 &&
        this.preparations.get(id) === entry
      )
        this.preparations.delete(id);
    }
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
        'attachment; filename="oquvchilar-v3.xlsx"',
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
    return this.imports.upload(req, file, query.academicYearId, query.mode);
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
