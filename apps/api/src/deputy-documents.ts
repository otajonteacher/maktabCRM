import {
  Body,
  Controller,
  Injectable,
  Post,
  Req,
  Res,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { IsOptional, IsUUID } from "class-validator";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { DeputyPortalService, DeputyQuery } from "./deputy-portal";
import { TimetableService } from "./timetable";
import { TimetablePeriod } from "./timetable-dto";
import { workbookParts, worksheet, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { receiptPdf } from "./finance-pdf";
import { audit } from "./audit";
class DeputyTimetablePdf extends TimetablePeriod {
  @IsOptional() @IsUUID() classId?: string;
}
@Injectable()
export class DeputyDocuments {
  constructor(
    readonly deputy: DeputyPortalService,
    readonly timetable: TimetableService,
  ) {}
  async timetablePdf(r: AuthRequest, b: DeputyTimetablePdf) {
    await this.deputy.run(r, async (_tx, c) => {
      this.deputy.require(c, "grades", "grade");
      if (!this.deputy.require(c, "reports").export)
        throw new ForbiddenException();
    });
    const board = await this.timetable.board(r, b);
    if (b.classId && !board.classes.some((c) => c.id === b.classId))
      throw new NotFoundException();
    const rows = board.entries
      .filter(
        (e) =>
          !b.classId ||
          board.sources
            .find((s) => s.id === e.sourceId)
            ?.classIds.includes(b.classId),
      )
      .sort((a, b) => a.weekday - b.weekday || a.ordinal - b.ordinal)
      .flatMap((e) => {
        const src = board.sources.find((s) => s.id === e.sourceId);
        if (!src) return [];
        return src.members.map((m) =>
          [
            String(e.weekday) + "-kun",
            e.ordinal + "-dars",
            src.subject.name,
            src.classIds
              .map((id) => board.classes.find((c) => c.id === id)?.code ?? "")
              .join(", "),
            m.teacher,
            board.rooms.find(
              (x) => x.id === e.rooms.find((x) => x.memberId === m.id)?.roomId,
            )?.code ?? "—",
          ].join(" · "),
        );
      });
    return this.deputy.journal.transaction(r, async (tx) => {
      const c = await this.deputy.context(tx, r);
      this.deputy.require(c, "grades", "grade");
      if (!this.deputy.require(c, "reports").export)
        throw new ForbiddenException();
      const school = await tx.school.findUniqueOrThrow({
        where: { id: r.actor.schoolId },
        select: { name: true, logoWide: true, color: true },
      });
      const bytes = await receiptPdf(
        [
          school.name,
          "Asosiy dars jadvali · " + board.year.name,
          board.status === "PUBLISHED"
            ? "E’lon qilingan jadval"
            : "Qoralama jadval",
          ...rows,
        ],
        {
          footer: "Ichki foydalanish uchun · Dars jadvali",
          maxLines: 1100,
          maxWrapped: 12000,
        },
        { logo: school.logoWide, color: school.color },
      );
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "TIMETABLE_EXPORTED",
        entityId: b.yearId,
        after: {
          format: "PDF",
          classId: b.classId ?? null,
          count: rows.length,
        },
      });
      return bytes;
    });
  }
  attendanceXlsx(r: AuthRequest, q: DeputyQuery) {
    return this.deputy.journal.transaction(r, async (tx) => {
      const c = await this.deputy.context(tx, r);
      this.deputy.require(c, "attendance");
      if (!this.deputy.require(c, "reports").export)
        throw new ForbiddenException();
      const data = await this.deputy.attendanceIn(tx, r, q),
        bytes = await zipParts(
          workbookParts([
            {
              name: "Davomat",
              xml: worksheet(
                [
                  [
                    "Sinf",
                    "Sinf rahbari",
                    "Keldi",
                    "Sababli",
                    "Sababsiz",
                    "Kechikdi",
                    "Belgilanmagan",
                    "Davomat %",
                  ],
                  ...data.classes.map((c) => [
                    c.code,
                    c.homeroom,
                    String(c.present),
                    String(c.excused),
                    String(c.absent),
                    String(c.late),
                    String(c.unknown),
                    c.rate == null ? "" : String(c.rate),
                  ]),
                ],
                [15, 30, 12, 12, 12, 12, 18, 15],
                4 * 1024 * 1024,
              ),
            },
          ]),
        );
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "DEPUTY_ATTENDANCE_EXPORTED",
        entityId: r.actor.schoolId,
        after: { date: data.date, count: data.classes.length, format: "XLSX" },
      });
      return bytes;
    });
  }
  async risksXlsx(r: AuthRequest, q: DeputyQuery) {
    await this.deputy.run(r, async (_tx, c) => {
      this.deputy.require(c, "students");
      this.deputy.require(c, "attendance");
      if (!this.deputy.require(c, "reports").export)
        throw new ForbiddenException();
    });
    const result = await this.deputy.risks(r, { ...q, page: 1 }),
      items = [...result.items];
    for (let page = 2; items.length < result.total; page++) {
      const part = await this.deputy.risks(r, { ...q, page });
      if (part.total !== result.total || !part.items.length)
        throw new ForbiddenException();
      items.push(...part.items);
    }
    return this.deputy.journal.transaction(r, async (tx) => {
      const c = await this.deputy.context(tx, r);
      this.deputy.require(c, "students");
      this.deputy.require(c, "attendance");
      if (!this.deputy.require(c, "reports").export)
        throw new ForbiddenException();
      const bytes = await zipParts(
        workbookParts([
          {
            name: "Muammoli davomat",
            xml: worksheet(
              [
                [
                  "O‘quvchi",
                  "Sinf",
                  "Sinf rahbari",
                  "30 kunda sababsiz kunlar",
                  "Ketma-ket qayd etilgan o‘quv kunlari",
                ],
                ...items.map((p) => [
                  p.name,
                  p.classCode,
                  p.homeroom,
                  String(p.absent),
                  String(p.consecutive),
                ]),
              ],
              [30, 15, 30, 25, 30],
              4 * 1024 * 1024,
            ),
          },
        ]),
      );
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "DEPUTY_ATTENDANCE_EXPORTED",
        entityId: r.actor.schoolId,
        after: { kind: "RISKS", count: items.length, format: "XLSX" },
      });
      return bytes;
    });
  }
  examsPdf(r: AuthRequest, q: DeputyQuery) {
    return this.deputy.journal.transaction(r, async (tx) => {
      const c = await this.deputy.context(tx, r);
      this.deputy.require(c, "exams");
      if (!this.deputy.require(c, "reports").export)
        throw new ForbiddenException();
      const data = await this.deputy.examsIn(tx, r, q),
        school = await tx.school.findUniqueOrThrow({
          where: { id: r.actor.schoolId },
          select: { name: true, logoWide: true, color: true },
        });
      const bytes = await receiptPdf(
        [
          school.name,
          "Haftalik imtihonlar · " + data.date,
          ...data.items.map((e) =>
            [
              e.name,
              e.subject,
              e.classes.join(", "),
              new Intl.DateTimeFormat("en-GB", {
                timeZone: "Asia/Tashkent",
                dateStyle: "short",
                timeStyle: "short",
              }).format(e.startsAt),
              e.room ?? "Xona tayinlanmagan",
              e.status,
            ].join(" · "),
          ),
        ],
        {
          footer: "Ichki foydalanish uchun · Imtihonlar",
          maxLines: 1100,
          maxWrapped: 12000,
        },
        { logo: school.logoWide, color: school.color },
      );
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "DEPUTY_EXAMS_EXPORTED",
        entityId: r.actor.schoolId,
        after: { format: "PDF", count: data.items.length, date: data.date },
      });
      return bytes;
    });
  }
}
@Controller("deputy")
@Authenticated()
export class DeputyDocumentsController {
  constructor(readonly s: DeputyDocuments) {}
  @Post("timetable/pdf") async timetable(
    @Req() r: AuthRequest,
    @Body() b: DeputyTimetablePdf,
    @Res() res: Response,
  ) {
    const bytes = await this.s.timetablePdf(r, b);
    res
      .type("application/pdf")
      .setHeader(
        "Content-Disposition",
        'attachment; filename="dars-jadvali.pdf"',
      );
    res.send(bytes);
  }
  @Post("attendance/export") async attendance(
    @Req() r: AuthRequest,
    @Body() q: DeputyQuery,
    @Res() res: Response,
  ) {
    res
      .type(XLSX_MIME)
      .setHeader("Content-Disposition", 'attachment; filename="davomat.xlsx"');
    res.send(await this.s.attendanceXlsx(r, q));
  }
  @Post("risks/export") async risks(
    @Req() r: AuthRequest,
    @Body() q: DeputyQuery,
    @Res() res: Response,
  ) {
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="muammoli-davomat.xlsx"',
      );
    res.send(await this.s.risksXlsx(r, q));
  }
  @Post("exams/export") async exams(
    @Req() r: AuthRequest,
    @Body() q: DeputyQuery,
    @Res() res: Response,
  ) {
    const bytes = await this.s.examsPdf(r, q);
    res
      .type("application/pdf")
      .setHeader(
        "Content-Disposition",
        'attachment; filename="imtihonlar.pdf"',
      );
    res.send(bytes);
  }
}
