import { HttpException, Injectable } from "@nestjs/common";
import { Equals } from "class-validator";
import { randomUUID } from "node:crypto";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { AuthRequest } from "./security";
import { audit } from "./audit";
import { digest } from "./crypto";
import { dateOnly, schoolToday } from "./student-rules";
import { zipParts } from "./teacher-xlsx";
import { workbookParts, worksheet } from "./xlsx-workbook";
export class StudentExportRequest {
  @Equals("ALL") scope!: "ALL";
}
const messages = {
  EXPORT_LIMIT:
    "Eksport hajmi chegaradan oshdi: ko‘pi bilan 50 000 karta va 32 MiB jadval mazmuni. Fayl qisqartirib berilmadi.",
  EXPORT_GUARDIAN:
    "Bir kartada bir nechta faol vasiy bog‘lanishi mavjud. Avval kartadagi bog‘lanishlarni tartibga keltiring.",
} as const;
export class StudentExportError extends HttpException {
  constructor(code: keyof typeof messages) {
    super({ code, message: messages[code] }, 409);
  }
}
export const STUDENT_EXPORT_HEADERS = [
  "O‘quvchi raqami",
  "Familiya",
  "Ism",
  "Otasining ismi",
  "Tug‘ilgan sana",
  "Jins",
  "Hozirgi sinf",
  "O‘quv yili",
  "Qabul sanasi",
  "Holat",
  "Vasiy familiyasi",
  "Vasiy ismi",
  "Vasiy otasining ismi",
  "Qarindoshligi",
  "Telefon",
  "Qo‘shimcha telefon",
  "Email",
  "Telegram",
  "Asosiy aloqa",
  "Moliyaviy ko‘rish",
  "Bildirishnoma",
];
const widths = [
  22, 24, 22, 28, 20, 15, 18, 26, 20, 26, 24, 22, 28, 18, 24, 26, 32, 26, 20,
  22, 22,
];
const statuses: Record<string, string> = {
  PROBATION: "Sinovda",
  READY: "Qabulga tayyor",
  ACTIVE: "Faol",
  PAUSED: "Vaqtincha to‘xtatilgan",
  WITHDRAWN: "Chiqarilgan",
  GRADUATED: "Bitirgan",
};
const relationships: Record<string, string> = {
  FATHER: "Otasi",
  MOTHER: "Onasi",
  GUARDIAN: "Vasiy",
  OTHER: "Boshqa",
};
type ExportRow = {
  studentNo: string;
  lastName: string;
  firstName: string;
  middleName: string;
  birthDate: Date | null;
  gender: string;
  status: string;
  classCode: string | null;
  yearName: string | null;
  admissionDate: Date | null;
  guardianCount: number | null;
  guardianPrimaryCount: number | null;
  guardianLastName: string | null;
  guardianFirstName: string | null;
  guardianMiddleName: string | null;
  relationship: string | null;
  phone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  telegram: string | null;
  primaryContact: boolean | null;
  financialAccess: boolean | null;
  notifications: boolean | null;
};
const dateText = (date: Date | null) => date?.toISOString().slice(0, 10) || "";
const boolText = (value: boolean | null) =>
  value === null ? "" : value ? "Ha" : "Yo‘q";
@Injectable()
export class StudentExportService {
  private readonly active = new Set<string>();
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
  ) {}
  private async reserve(req: AuthRequest) {
    if (this.active.has(req.actor.id) || this.active.size >= 2)
      throw new HttpException("Busy", 429);
    this.active.add(req.actor.id);
    try {
      const key = digest("limit:student-export:" + req.actor.id);
      const [row] = await this.db.$queryRaw<
        { hits: number }[]
      >`INSERT INTO "RateLimit" ("key","hits","expiresAt")
        VALUES (${key},1,NOW()+INTERVAL '15 minutes') ON CONFLICT ("key") DO UPDATE
        SET "hits"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit"."hits"+1 END,
          "expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END
        RETURNING "hits"`;
      if (row.hits > 5) throw new HttpException("Limited", 429);
    } catch (error) {
      this.active.delete(req.actor.id);
      throw error;
    }
  }
  async export(req: AuthRequest) {
    await this.reserve(req);
    let bytes: Buffer | undefined;
    try {
      // Identity/session are rechecked under their locks. The school lock keeps
      // pupil, current class and guardian data in one consistent business snapshot.
      return await this.academic.write(req, async (tx) => {
        const today = dateOnly(schoolToday());
        const rows = await tx.$queryRaw<ExportRow[]>`
          SELECT s."studentNo",s."lastName",s."firstName",s."middleName",s."birthDate",s."gender"::text,s."status"::text,
            c."code" AS "classCode",y."name" AS "yearName",e."startDate" AS "admissionDate",
            g."guardianCount",g."guardianPrimaryCount",g."guardianLastName",g."guardianFirstName",g."guardianMiddleName",
            g."relationship",g."phone",g."secondaryPhone",g."email",g."telegram",
            g."primaryContact",g."financialAccess",g."notifications"
          FROM "Student" s
          LEFT JOIN "ClassEnrollment" e ON e."studentId"=s."id" AND e."schoolId"=s."schoolId"
            AND e."startDate"<=${today}::date AND e."endDate">${today}::date
          LEFT JOIN "SchoolClass" c ON c."id"=e."classId" AND c."schoolId"=s."schoolId"
          LEFT JOIN "AcademicYear" y ON y."id"=c."academicYearId" AND y."schoolId"=s."schoolId"
          LEFT JOIN LATERAL (
            SELECT COUNT(*) OVER ()::int AS "guardianCount",COUNT(*) FILTER (WHERE l."primaryContact") OVER ()::int AS "guardianPrimaryCount",v."lastName" AS "guardianLastName",
              v."firstName" AS "guardianFirstName",v."middleName" AS "guardianMiddleName",
              l."relationship"::text,l."primaryContact",l."financialAccess",l."notifications",
              v."phone",v."secondaryPhone",v."email",v."telegram"
            FROM "StudentGuardian" l
            JOIN "Guardian" v ON v."id"=l."guardianId" AND v."schoolId"=s."schoolId"
            WHERE l."studentId"=s."id" AND l."schoolId"=s."schoolId" AND l."validTo" IS NULL AND l."validFrom"<=NOW()
            ORDER BY l."primaryContact" DESC,l."validFrom" DESC,l."id" LIMIT 1
          ) g ON TRUE
          WHERE s."schoolId"=${req.actor.schoolId}
          ORDER BY c."grade" ASC NULLS LAST,c."label" ASC NULLS LAST,c."shift" ASC NULLS LAST,c."code" ASC NULLS LAST,
            regexp_replace(s."studentNo",'[0-9]+$',''),substring(s."studentNo" FROM '[0-9]+$')::numeric ASC NULLS LAST,
            s."studentNo",s."id" LIMIT 50001`;
        if (rows.length > 50000) throw new StudentExportError("EXPORT_LIMIT");
        if (rows.some((row) => (row.guardianCount || 0) > 1 && row.guardianPrimaryCount !== 1))
          throw new StudentExportError("EXPORT_GUARDIAN");
        const data = rows.map((row) => [
          row.studentNo,
          row.lastName,
          row.firstName,
          row.middleName,
          dateText(row.birthDate),
          row.gender === "MALE"
            ? "O‘g‘il"
            : row.gender === "FEMALE"
              ? "Qiz"
              : "Ko‘rsatilmagan",
          row.classCode || "",
          row.yearName || "",
          dateText(row.admissionDate),
          statuses[row.status],
          row.guardianLastName || "",
          row.guardianFirstName || "",
          row.guardianMiddleName || "",
          relationships[row.relationship || ""] || "",
          row.phone || "",
          row.secondaryPhone || "",
          row.email || "",
          row.telegram || "",
          boolText(row.primaryContact),
          boolText(row.financialAccess),
          boolText(row.notifications),
        ]);
        let sheet: string;
        try {
          sheet = worksheet(
            [STUDENT_EXPORT_HEADERS, ...data],
            widths,
            32 * 1024 * 1024,
          );
        } catch (error) {
          if (error instanceof RangeError)
            throw new StudentExportError("EXPORT_LIMIT");
          throw error;
        }
        bytes = await zipParts(
          workbookParts([{ name: "Oquvchilar", xml: sheet }]),
        );
        const filename = "oquvchilar-" + schoolToday() + ".xlsx";
        await audit(tx, {
          actorId: req.actor.id,
          actorName: req.actor.name,
          actorRole: req.actor.role,
          action: "STUDENT_EXPORT_PREPARED",
          entityId: randomUUID(),
          after: {
            scope: "ALL",
            students: rows.length,
            guardians: rows.filter((row) => row.guardianCount).length,
            format: "XLSX",
          },
        });
        return { bytes, filename, count: rows.length };
      });
    } catch (error) {
      bytes?.fill(0);
      throw error;
    } finally {
      this.active.delete(req.actor.id);
    }
  }
}
