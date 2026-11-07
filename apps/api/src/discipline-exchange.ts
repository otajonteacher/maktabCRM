import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { AuthRequest } from "./security";
import { CommunityTx, fail, json } from "./community-core";
import { DisciplineService } from "./discipline";
import * as D from "./discipline-dto";
import { parseInWorker, zipParts } from "./teacher-xlsx";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { disciplineCertificates } from "./discipline-certificate";
import { receiptPdf } from "./finance-pdf";
import { encrypt, decrypt } from "./crypto";
import { randomUUID } from "node:crypto";
import { dateOnly } from "./student-rules";
import { schoolClock } from "./school-clock";
import { rulesOf } from "./discipline-rules";
import {
  importChoice,
  importGrades,
  pointChoices,
  severityChoices,
  giverChoices,
  noteChoices,
  statusChoices,
} from "./discipline-import-values";
const headers = {
  CRITERIA: [
    "Nomi",
    "Toifa",
    "Ball",
    "Ball turi",
    "Og‘irlik",
    "Kimga",
    "Kim beradi",
    "Izoh majburiy",
    "Holat",
  ],
  RECORDS: ["O‘quvchi kodi", "Mezon kodi", "Ball", "Sana", "Izoh"],
};
const active = new Set<string>();
@Injectable()
export class DisciplineExchange {
  constructor(readonly service: DisciplineService) {}
  template(r: AuthRequest, q: D.DisciplineImportQuery) {
    return this.service.run(
      r,
      async (tx) => {
        const a = await this.service.access(tx, r);
        if (a.personal || (q.mode === "CRITERIA" && !a.director))
          throw new ForbiddenException();
        return zipParts(
          workbookParts(
            [
              {
                name: "Yoriqnoma",
                xml: worksheet(
                  [
                    ["maktabcrm:discipline-" + q.mode.toLowerCase() + ":v1"],
                    [
                      "Faqat Malumotlar varag‘i import qilinadi. 500 qatorgacha. Ball musbat.",
                    ],
                    ...(q.mode === "CRITERIA"
                      ? [
                          [
                            "Ball turi",
                            "Qat’iy yoki Oraliq. Qat’iy uchun 2, oraliq uchun 1-5 kabi musbat ball yozing.",
                          ],
                          ["Og‘irlik", "Yengil, O‘rta yoki Og‘ir."],
                          [
                            "Kimga",
                            "Hamma yoki 1-4;5-9;10-11. Sinflar 1 dan 11 gacha.",
                          ],
                          [
                            "Kim beradi",
                            "O‘qituvchi;Sinf rahbari;Zavuch;Direktor. Bir nechtasini nuqtali vergul bilan ajrating.",
                          ],
                          [
                            "Izoh majburiy",
                            "Ha yoki Yo‘q. Jarimada izoh baribir majburiy.",
                          ],
                          ["Holat", "Faol yoki Arxivlangan."],
                          [
                            "Bo‘sh ixtiyoriy kataklar",
                            "Toifa: Intizom; ball turi: Qat’iy; og‘irlik: Yengil; kimga: Hamma; kim beradi: hamma vakolatli xodim; izoh: Ha; holat: Faol.",
                          ],
                          [
                            "Kod",
                            "Mezon kodi avtomatik beriladi. Ishlatilgan mezon o‘chirilmaydi, arxivlanadi.",
                          ],
                        ]
                      : [
                          [
                            "O‘quvchi kodi",
                            "O‘quvchilar ro‘yxatidagi haqiqiy kodni yozing. Namunadagi stud0108 kodini o‘z o‘quvchingiz kodi bilan almashtiring.",
                          ],
                          [
                            "Mezon kodi",
                            (q.kind === "PENALTY" ? "JM-001" : "RM-001") +
                              " — namuna. Mezonlar katalogidagi faol mezonning haqiqiy kodini yozing.",
                          ],
                          [
                            "Ball",
                            "Musbat butun son. Qat’iy mezon balliga teng yoki oraliq mezon chegaralari ichida bo‘lsin. Jarima uchun minusni tizim qo‘yadi.",
                          ],
                          [
                            "Sana",
                            "Yil-oy-kun shaklida, masalan " +
                              schoolClock().date +
                              ". Bugundan ortga 7 kungacha; kelgusi sana qabul qilinmaydi.",
                          ],
                          [
                            "Izoh",
                            "Hodisa sababini tushunarli yozing. Jarimada majburiy. Dalil talab qiladigan mezonlar fayldan kiritilmaydi — Ball qo‘yish oynasidan foydalaning.",
                          ],
                          [
                            "Takroriy yozuv",
                            "Bir o‘quvchiga bir mezon va sana takrorlansa qator xato deb belgilanadi.",
                          ],
                        ]),
                    [
                      "Qanday to‘ldiriladi",
                      "Namuna varag‘i faqat tushuntirish uchun. Kerakli qatorni Malumotlar varag‘iga ko‘chirib, o‘zingizga moslang. Sarlavhalarni o‘zgartirmang.",
                    ],
                  ].map((row) => [row.join(": ")]),
                  [110],
                ),
              },
              {
                name: "Malumotlar",
                xml: worksheet(
                  [headers[q.mode as keyof typeof headers]],
                  headers[q.mode as keyof typeof headers].map(() => 25),
                ),
              },
              {
                name: "Namuna",
                xml: worksheet(
                  [
                    headers[q.mode as keyof typeof headers],
                    q.mode === "CRITERIA"
                      ? [
                          q.kind === "PENALTY"
                            ? "Darsga kechikish"
                            : "Darsda faol qatnashish",
                          q.kind === "PENALTY" ? "Intizom" : "Dars va o‘quv",
                          "2",
                          "Qat’iy",
                          "Yengil",
                          "Hamma",
                          "O‘qituvchi;Sinf rahbari;Zavuch;Direktor",
                          "Ha",
                          "Faol",
                        ]
                      : [
                          "stud0108",
                          q.kind === "PENALTY" ? "JM-001" : "RM-001",
                          "2",
                          schoolClock().date,
                          "Darsdagi hodisa haqida izoh",
                        ],
                  ],
                  [],
                ),
              },
            ],
            1,
          ),
        );
      },
      true,
    );
  }
  async parseRow(
    tx: CommunityTx,
    r: AuthRequest,
    q: D.DisciplineImportQuery,
    cells: string[],
    update: boolean,
  ) {
    const cellsSafe = cells.map((s) => s.trim());
    if (q.mode === "CRITERIA") {
      const [
          name,
          category,
          raw,
          pointType,
          severity,
          gradeText,
          giverText,
          note,
          active,
        ] = cellsSafe,
        range = raw.split(/\s*[-–—]\s*/).map(Number);
      const pointValue = importChoice(
          pointType,
          pointChoices,
          "FIXED",
          "Ball turi",
        ),
        severityValue = importChoice(
          severity,
          severityChoices,
          "LIGHT",
          "Og‘irlik",
        ),
        statusValue = importChoice(active, statusChoices, "ACTIVE", "Holat"),
        noteValue = importChoice(note, noteChoices, "YES", "Izoh majburiy"),
        givers = giverText
          ? giverText
              .split(/[;,]/)
              .map((value) =>
                importChoice(value, giverChoices, "", "Kim beradi"),
              )
          : Object.values(giverChoices);
      if (
        !/^\d+(?:\s*[-–—]\s*\d+)?$/.test(raw) ||
        (pointValue === "FIXED" ? range.length !== 1 : range.length !== 2)
      )
        fail(
          "Ball: Qat’iy uchun 2, Oraliq uchun 1-5 kabi musbat butun son yozing.",
        );
      const old = name
        ? await tx.studentPointCriterion.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              kind: q.kind,
              name: { equals: name, mode: "insensitive" },
            },
          })
        : null;
      const grades = importGrades(gradeText);
      const body = plainToInstance(D.DisciplineCriterion, {
        ...(old ? { id: old.id } : {}),
        version: old?.version || 0,
        kind: q.kind,
        name,
        category: category || "Intizom",
        points: range[0],
        active: statusValue === "ACTIVE",
        rules: {
          pointType: pointValue,
          maximum: range[1] ?? range[0],
          severity: severityValue,
          grades,
          givers,
          noteRequired: noteValue === "YES",
        },
        reason: "Tekshirilgan Excel importidan saqlandi.",
      });
      const errors = await validate(body, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });
      if (errors.length || body.rules.maximum < body.points || range.length > 2)
        fail("Nomi, musbat ball, toifa va tanlovlarni tekshiring.");
      return {
        body,
        state: old ? "EXISTING" : "NEW",
        message: old
          ? update
            ? "Mavjud mezon yangilanadi."
            : "Mavjud mezon o‘tkazib yuboriladi."
          : "Yangi mezon.",
      };
    }
    const [studentNo, code, points, date, note] = cellsSafe;
    const student = await tx.student.findFirst({
        where: { schoolId: r.actor.schoolId, studentNo },
        select: { id: true, status: true },
      }),
      criterion = await tx.studentPointCriterion.findFirst({
        where: { schoolId: r.actor.schoolId, code, kind: q.kind, active: true },
      });
    const enrollment = student
      ? await tx.classEnrollment.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            studentId: student.id,
            startDate: {
              lte: dateOnly(
                /^20\d\d-\d\d-\d\d$/.test(date) ? date : "2000-01-01",
              ),
            },
            endDate: {
              gt: dateOnly(
                /^20\d\d-\d\d-\d\d$/.test(date) ? date : "2000-01-01",
              ),
            },
          },
          select: { classId: true },
        })
      : null;
    const body = plainToInstance(D.DisciplineGive, {
      requestKey: randomUUID(),
      criterionId: criterion?.id,
      studentIds: student ? [student.id] : [],
      classId: enrollment?.classId,
      date,
      points: Number(points),
      note,
      duplicateConfirmed: false,
    });
    if (
      (await validate(body, { whitelist: true, forbidNonWhitelisted: true }))
        .length
    )
      fail("O‘quvchi/mezon kodi, sinf, musbat ball yoki sana noto‘g‘ri.");
    const age =
      (dateOnly(schoolClock().date).getTime() - dateOnly(date).getTime()) /
      86400000;
    if (age < 0 || age > 7)
      fail("Faqat oxirgi 7 kundagi yozuvlar import qilinadi.");
    if (
      !student ||
      !["ACTIVE", "PROBATION", "PAUSED"].includes(student.status) ||
      !criterion ||
      !enrollment
    )
      fail("Faol o‘quvchi, mezon yoki sinf topilmadi.");
    await this.service.term(tx, r, undefined, date, true);
    const rule = rulesOf(criterion.rules, criterion.points),
      cl = await tx.schoolClass.findFirst({
        where: { id: enrollment.classId, schoolId: r.actor.schoolId },
        select: { grade: true },
      });
    if (
      !cl ||
      !rule.grades.includes(cl.grade) ||
      Number(points) < criterion.points ||
      Number(points) > rule.maximum ||
      (rule.pointType === "FIXED" && Number(points) !== criterion.points)
    )
      fail("Sinf bosqichi yoki ball mezonga mos emas.");
    if ((q.kind === "PENALTY" || rule.noteRequired) && note.length < 3)
      fail("Izoh majburiy.");
    if (rule.evidenceRequired || rule.severity === "HEAVY")
      fail("Bu mezonda dalil majburiy. Yozuvni fayl bilan qo‘lda kiriting.");
    if (
      await tx.studentPoint.count({
        where: {
          schoolId: r.actor.schoolId,
          studentId: student.id,
          criterionId: criterion.id,
          eventDate: dateOnly(date),
          voidedAt: null,
        },
      })
    )
      fail("Shu kuni mezon bo‘yicha yozuv bor. Takrorni qo‘lda tasdiqlang.");
    // The same checks and current quotas are repeated during atomic confirmation.
    return {
      body,
      state: "NEW",
      message:
        "Yangi yozuv; 7 kunlik muddat, chegara va ruxsat qayta tekshiriladi.",
    };
  }
  async upload(
    r: AuthRequest,
    q: D.DisciplineImportQuery,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.service
      .run(
        r,
        async (tx) => {
          const a = await this.service.access(tx, r);
          if (a.personal || !a.director) throw new ForbiddenException();
        },
        true,
      )
      .catch((error) => {
        file?.buffer.fill(0);
        throw error;
      });
    if (
      !file ||
      file.size > 2 * 1024 * 1024 ||
      !/^([^\x00-\x1f/\\]{1,190})\.xlsx$/i.test(file.originalname)
    ) {
      file?.buffer.fill(0);
      fail("2 MiBgacha haqiqiy .xlsx tanlang.");
    }
    if (active.has(r.actor.id) || active.size >= 2) {
      file.buffer.fill(0);
      fail("Import qayta ishlanmoqda.", 429);
    }
    active.add(r.actor.id);
    try {
      const raw = await parseInWorker(
        file.buffer,
        q.mode === "CRITERIA" ? "discipline-criteria" : "discipline-records",
      ).catch(() =>
        fail(
          "Excel fayli ochilmadi yoki xavfli tarkib aniqlandi. Shablondan foydalaning.",
          400,
        ),
      );
      if (!raw.length || raw.length > 500) fail("1–500 qator kerak.");
      return await this.service.run(r, async (tx) => {
        this.service.core.admin(r);
        if (
          (await tx.disciplineImport.count({
            where: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              createdAt: { gte: new Date(Date.now() - 3600000) },
            },
          })) >= 10
        )
          fail("Soatlik import chegarasi.", 429);
        const rows = [];
        const seen = new Set<string>();
        for (const [n, cells] of raw.entries()) {
          const key =
            q.mode === "CRITERIA"
              ? (cells[0] || "").normalize("NFKC").toLocaleLowerCase()
              : [cells[0], cells[1], cells[3]].join(":");
          try {
            if (seen.has(key)) fail("Faylda takroriy qator.");
            seen.add(key);
            const parsed = await this.parseRow(tx, r, q, cells, false);
            rows.push({ row: n + 2, cells, ...parsed });
          } catch (e) {
            rows.push({
              row: n + 2,
              cells,
              state: "ERROR",
              message: e instanceof Error ? e.message : "Qator noto‘g‘ri.",
            });
          }
        }
        const job = await tx.disciplineImport.create({
          data: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            kind: q.kind,
            mode: q.mode,
            data: encrypt(JSON.stringify(rows)),
            expiresAt: new Date(Date.now() + 3600000),
          },
        });
        await this.service.audit(tx, r, "IMPORT_PREVIEWED", job.id, {
          mode: q.mode,
          rows: rows.length,
        });
        return {
          id: job.id,
          rows: rows.map(({ body, ...v }: any) => v),
          expiresAt: job.expiresAt,
        };
      });
    } finally {
      active.delete(r.actor.id);
      file.buffer.fill(0);
    }
  }
  confirm(r: AuthRequest, id: string, b: D.DisciplineImportConfirm) {
    return this.service.run(r, async (tx) => {
      this.service.core.admin(r);
      const job = await tx.disciplineImport.findFirst({
        where: { id, schoolId: r.actor.schoolId, ownerId: r.actor.id },
      });
      if (!job) throw new NotFoundException();
      if (job.result) return job.result;
      if (job.expiresAt < new Date()) fail("Import muddati tugagan.", 410);
      const rows = JSON.parse(decrypt(job.data));
      let imported = 0,
        skipped = 0;
      for (const row of rows) {
        if (row.state === "ERROR") {
          skipped++;
          continue;
        }
        const parsed = await this.parseRow(
          tx,
          r,
          { kind: job.kind, mode: job.mode },
          row.cells,
          b.updateExisting,
        );
        if (job.mode === "CRITERIA") {
          if (parsed.state === "EXISTING" && !b.updateExisting) {
            skipped++;
            continue;
          }
          await this.service.saveCriterion(tx, r, {
            ...parsed.body,
            reason: b.reason,
          } as D.DisciplineCriterion);
        } else {
          await this.service.giveIn(tx, r, row.body);
        }
        imported++;
      }
      const result = { imported, skipped };
      await tx.disciplineImport.update({
        where: { id },
        data: { result: json(result), data: encrypt("[]") },
      });
      await this.service.audit(
        tx,
        r,
        "IMPORT_CONFIRMED",
        id,
        result,
        undefined,
        b.reason,
      );
      return result;
    });
  }
  errors(r: AuthRequest, id: string) {
    return this.service.run(
      r,
      async (tx) => {
        this.service.core.admin(r);
        const job = await tx.disciplineImport.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            expiresAt: { gt: new Date() },
          },
        });
        if (!job) throw new NotFoundException();
        const rows = JSON.parse(decrypt(job.data));
        await this.service.audit(tx, r, "IMPORT_ERRORS_EXPORTED", id, {});
        return zipParts(
          workbookParts([
            {
              name: "Xatolar",
              xml: worksheet(
                [
                  ["Qator", "Xato"],
                  ...rows
                    .filter((x: any) => x.state === "ERROR")
                    .map((x: any) => [String(x.row), x.message]),
                ],
                [12, 100],
              ),
            },
          ]),
        );
      },
      true,
    );
  }
  export(r: AuthRequest, q: D.DisciplineQuery, mode: string) {
    return this.service.run(
      r,
      async (tx) => {
        const a = await this.service.access(tx, r);
        if (mode === "CRITERIA") {
          if (a.personal) throw new ForbiddenException();
          const rows = await tx.studentPointCriterion.findMany({
            where: { schoolId: r.actor.schoolId, kind: q.kind },
            orderBy: { code: "asc" },
            take: 501,
          });
          await this.service.audit(
            tx,
            r,
            "CRITERIA_EXPORTED",
            r.actor.schoolId,
            { kind: q.kind, count: rows.length },
          );
          return zipParts(
            workbookParts([
              {
                name: "Mezonlar",
                xml: worksheet(
                  [
                    ["Kod", "Nomi", "Toifa", "Ball", "Holat"],
                    ...rows.map((x) => [
                      x.code,
                      x.name,
                      x.category,
                      String(x.points),
                      x.active ? "Faol" : "Arxiv",
                    ]),
                  ],
                  [14, 40, 25, 10, 14],
                ),
              },
            ]),
          );
        }
        const d = await this.service.listIn(tx, r, q);
        await this.service.audit(tx, r, "RECORDS_EXPORTED", r.actor.schoolId, {
          kind: q.kind,
          count: d.total,
          termId: d.term.id,
          format: q.format,
        });
        if (mode === "CERTIFICATES") {
          if (a.personal) throw new ForbiddenException();
          const school = await tx.school.findUnique({
              where: { id: r.actor.schoolId },
              select: { name: true },
            }),
            tasks = d.tasks.filter(
              (t) =>
                t.kind === "AWARD" && ["APPROVED", "GIVEN"].includes(t.status),
            );
          if (!tasks.length) fail("Direktor tasdiqlagan taqdirlar topilmadi.");
          const highest = tasks.filter(
            (t) =>
              !tasks.some(
                (x) => x.studentId === t.studentId && x.threshold > t.threshold,
              ),
          );
          if (highest.length > 25)
            fail(
              "Bir eksportda 25 ta sertifikatgacha. Sinf filtridan foydalaning.",
              413,
            );
          return disciplineCertificates(
            school?.name || "Maktab",
            d.term.name + " · " + d.term.yearName,
            highest.map((t) => ({
              name:
                d.balances.find((p) => p.id === t.studentId)?.name ||
                "O‘quvchi",
              title: t.title,
              code: t.id,
            })),
          );
        }
        if (q.format === "PDF" && d.allRecords.length > 300)
          fail(
            "PDF uchun 300 yozuvgacha. Filtrni toraytiring yoki Excel tanlang.",
            413,
          );
        if (q.format === "PDF")
          return receiptPdf(
            [
              "INTIZOM BALLARI",
              d.term.name + " · " + d.term.yearName,
              ...d.allRecords.flatMap((x) => [
                x.code + " · " + x.studentName + " · " + x.classCode,
                x.criterionName +
                  " · " +
                  (x.kind === "REWARD" ? "+" : "−") +
                  x.points +
                  " · " +
                  x.status,
                x.note,
              ]),
            ],
            {
              footer: "Intizom · Maxfiy hisobot",
              maxLines: 1200,
              maxWrapped: 12000,
            },
          );
        return zipParts(
          workbookParts([
            {
              name: "Yozuvlar",
              xml: worksheet(
                [
                  [
                    "Kod",
                    "Sana",
                    "O‘quvchi",
                    "Sinf",
                    "Mezon",
                    "Ball",
                    "Holat",
                    "Izoh",
                  ],
                  ...d.allRecords.map((x) => [
                    x.code,
                    x.eventDate?.toISOString().slice(0, 10) || "",
                    x.studentName,
                    x.classCode,
                    x.criterionName,
                    (x.kind === "REWARD" ? "+" : "−") + x.points,
                    x.status,
                    x.note,
                  ]),
                ],
                [16, 16, 35, 12, 40, 10, 16, 60],
              ),
            },
          ]),
        );
      },
      true,
    );
  }
}
