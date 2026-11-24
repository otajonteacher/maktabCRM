import {permissionDenied} from "./employee-permission-policy";
import {
  Controller,
  Get,
  Injectable,
  ForbiddenException,
  Req,
  Param,
  ParseUUIDPipe,
  Body,
  Post,
  NotFoundException,
  Res,
  Query,
} from "@nestjs/common";
import { Response } from "express";
import { workbookParts, worksheet, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { Authenticated, AuthRequest } from "./security";
import { JournalService } from "./journal";
import { effectiveDay } from "./schedule-effective";
import { schoolToday, dateOnly } from "./student-rules";
import {
  IsInt,
  Min,
  Max,
  IsUUID,
  IsString,
  MinLength,
  MaxLength,
} from "class-validator";
import { Type } from "class-transformer";
import { sessionIdleMs } from "./security-enforcement";
import { Prisma } from "@prisma/client";
import { SettingsError } from "./settings-rules";
import { stamp } from "./journal-rules";

class TeacherScope {
  @IsUUID() scopeId!: string;
}
class TeacherRecommendation extends TeacherScope {
  @IsUUID() studentId!: string;
  @IsUUID() toLevelId!: string;
  @IsUUID() requestKey!: string;
  @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
class QuarterExport {
  @IsUUID() scopeId!: string;
  @IsUUID() termId!: string;
}
class OwnSessionBody {
  @IsInt() @Min(0) version!: number;
}
class OwnPage {
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
@Injectable()
export class TeacherWorkspaceService {
  constructor(private journal: JournalService) {}
  private async teacher(tx: Prisma.TransactionClient, r: AuthRequest) {
    if (r.actor.role !== "TEACHER") throw new ForbiddenException();
    const access = await this.journal.access(tx, r);
    if (!access.staffId) throw new ForbiddenException();
    return access.staffId;
  }
  profile(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const id = await this.teacher(tx, r);
      const p = await tx.staffProfile.findFirstOrThrow({
        where: { id, schoolId: r.actor.schoolId, userId: r.actor.id },
        select: {
          id: true,
          employeeNo: true,
          firstName: true,
          lastName: true,
          middleName: true,
          phone: true,
          position: true,
          startDate: true,
          employmentStatus: true,
          subjects: {
            where: { active: true },
            select: { subject: { select: { id: true, name: true } } },
          },
        },
      });
      const detail = await tx.staffProfileDetails.findFirst({
        where: { staffId: id, schoolId: r.actor.schoolId },
        select: {
          email: true,
          qualification: true,
          education: true,
          weeklyLimit: true,
        },
      });
      return {
        ...p,
        startDate: stamp(p.startDate),
        subjects: p.subjects.map((s) => s.subject),
        login: r.actor.login,
        detail,
      };
    });
  }
  private async levelGroup(
    tx: Prisma.TransactionClient,
    r: AuthRequest,
    scopeId: string,
  ) {
    const teacherId = await this.teacher(tx, r),
      today = dateOnly(schoolToday());
    const group = await tx.teachingGroup.findFirst({
      where: {
        id: scopeId,
        schoolId: r.actor.schoolId,
        active: true,
        deletedAt: null,
        cancelledAt: null,
        startDate: { lte: today },
        endDate: { gt: today },
        levelId: { not: null },
        scheme: {
          active: true,
          mode: "LEVEL_GROUP",
          academicYear: { status: "ACTIVE" },
        },
        teachers: {
          some: {
            teacherId,
            startDate: { lte: today },
            endDate: { gt: today },
          },
        },
      },
      select: {
        id: true,
        schemeId: true,
        name: true,
        levelId: true,
        scheme: {
          select: {
            levels: {
              where: { active: true, cancelledAt: null },
              select: { id: true, name: true, ordinal: true },
            },
          },
        },
      },
    });
    if (!group) throw new ForbiddenException();
    const current = group.scheme.levels.find((l) => l.id === group.levelId);
    if (!current) throw new ForbiddenException();
    return { teacherId, group, current, today };
  }
  levels(r: AuthRequest, q: TeacherScope) {
    return this.journal.read(r, async (tx) => {
      const { group, current } = await this.levelGroup(tx, r, q.scopeId);
      return {
        current: { id: current.id, name: current.name },
        levels: group.scheme.levels
          .filter((l) => l.ordinal > current.ordinal)
          .sort((a, b) => a.ordinal - b.ordinal)
          .map((l) => ({ id: l.id, name: l.name })),
      };
    });
  }
  recommend(r: AuthRequest, b: TeacherRecommendation) {
    return this.journal.transaction(r, async (tx) => {
      const { teacherId, group, current, today } = await this.levelGroup(
          tx,
          r,
          b.scopeId,
        ),
        target = group.scheme.levels.find(
          (l) => l.id === b.toLevelId && l.ordinal > current.ordinal,
        );
      if (!target || b.reason.trim().length < 5)
        throw new SettingsError("Yuqori daraja va asosli sababni tanlang.");
      const member = await tx.groupMember.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          groupId: group.id,
          studentId: b.studentId,
          startDate: { lte: today },
          endDate: { gt: today },
          enrollment: { startDate: { lte: today }, endDate: { gt: today } },
          student: { status: { in: ["ACTIVE", "PROBATION"] } },
        },
        select: { student: { select: { firstName: true, lastName: true } } },
      });
      if (!member) throw new ForbiddenException();
      const old = await tx.teacherLevelRecommendation.findUnique({
        where: {
          schoolId_teacherId_requestKey: {
            schoolId: r.actor.schoolId,
            teacherId,
            requestKey: b.requestKey,
          },
        },
      });
      if (old) {
        if (
          old.groupId !== group.id ||
          old.studentId !== b.studentId ||
          old.toLevelId !== b.toLevelId ||
          old.reason !== b.reason.trim()
        )
          throw new SettingsError(
            "So‘rov kaliti boshqa tavsiyada ishlatilgan.",
            409,
          );
        return { id: old.id };
      }
      const source = await tx.scheduleLesson.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          groupId: group.id,
          teacherId,
          startDate: { lte: today },
          endDate: { gt: today },
        },
        select: { id: true },
        orderBy: { id: "asc" },
      });
      if (!source) throw new ForbiddenException();
      const row = await tx.teacherLevelRecommendation.create({
        data: {
          schoolId: r.actor.schoolId,
          teacherId,
          groupId: group.id,
          schemeId: group.schemeId,
          studentId: b.studentId,
          fromLevelId: current.id,
          toLevelId: target.id,
          requestKey: b.requestKey,
          reason: b.reason.trim(),
        },
      });
      await this.journal.record(
        tx,
        r,
        "TEACHER_LEVEL_RECOMMENDED",
        row.id,
        {
          groupId: group.id,
          studentId: b.studentId,
          fromLevelId: current.id,
          toLevelId: target.id,
        },
        undefined,
        b.reason.trim(),
      );
      const recipients = await tx.user.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          OR: [
            { role: "DIRECTOR" },
            {
              role: "ASSISTANT",
              staff: {
                active: true,
                employmentStatus: "ACTIVE",
                staffType: "OIBDO",
                startDate: { lte: today },
                OR: [{ endDate: null }, { endDate: { gte: today } }],
              },
            },
          ],
        },
        select: { id: true },
        take: 101,
      });
      if (recipients.length > 100)
        throw new SettingsError("Xabar oluvchilar hajmi oshdi.", 413);
      for (const user of recipients)
        await tx.attendanceNotice.create({
          data: {
            schoolId: r.actor.schoolId,
            sourceId: source.id,
            date: today,
            event: "TEACHER_LEVEL_RECOMMENDED",
            profileKind: "USER",
            profileId: user.id,
            userId: user.id,
            createdById: r.actor.id,
            securityVersion: r.actor.securityVersion,
            title: "Darajaga ko‘tarish tavsiyasi",
            body: `${group.name} · ${member.student.lastName} ${member.student.firstName}: ${current.name} → ${target.name}. Tavsiya. O‘quvchi hali ko‘chirilmagan.`,
            smsState: "NONE",
            dedupe: "level-recommendation:" + row.id + ":" + user.id,
          },
        });
      return { id: row.id };
    });
  }
  async quartersExport(r: AuthRequest, b: QuarterExport) {
    await this.journal.read(r, (tx) => this.teacher(tx, r));
    const result = await this.journal.results(r, { ...b, page: 1 }),
      seen = new Set(result.students.map((p) => p.id));
    for (let page = 2; result.hasNext; page++) {
      if (page > 200) throw new SettingsError("Eksport hajmi oshdi.", 413);
      const part = await this.journal.results(r, { ...b, page });
      if (
        part.total !== result.total ||
        JSON.stringify(part.terms) !== JSON.stringify(result.terms) ||
        part.students.some((p) => seen.has(p.id))
      )
        throw new SettingsError("Natijalar yuklash paytida o‘zgardi.", 409);
      part.students.forEach((p) => seen.add(p.id));
      result.students.push(...part.students);
      result.hasNext = part.hasNext;
    }
    if (result.students.length !== result.total)
      throw new SettingsError("To‘liq ro‘yxat olinmadi.", 409);
    const rows = [
      [
        "O‘quvchi raqami",
        "Familiya",
        "Ism",
        "Otasining ismi",
        ...result.terms.map((t) => t.name),
        "Yillik",
      ],
      ...result.students.map((p) => [
        p.studentNo,
        p.lastName,
        p.firstName,
        p.middleName,
        ...result.terms.map((t) => {
          const value = p.terms.find((v) => v.termId === t.id)?.result?.value;
          return value == null ? "" : String(value);
        }),
        p.annual == null ? "" : String(p.annual),
      ]),
    ];
    const bytes = await zipParts(
      workbookParts([
        {
          name: "Choraklik baholar",
          xml: worksheet(
            rows,
            [22, 25, 25, 25, ...result.terms.map(() => 16), 16],
            8 * 1024 * 1024,
          ),
        },
      ]),
    );
    await this.journal.transaction(r, async (tx) => {
      await this.teacher(tx, r);
      const a = await this.journal.access(tx, r);
      if (!a.export) throw new ForbiddenException();
      await this.journal.canScope(tx, r, a, b.scopeId, b.termId);
      await this.journal.record(tx, r, "JOURNAL_EXPORTED", b.scopeId, {
        termId: b.termId,
        count: result.students.length,
        format: "XLSX",
        kind: "QUARTERS",
      });
    });
    return bytes;
  }
  sessions(r: AuthRequest, q: OwnPage) {
    return this.journal.read(r, async (tx) => {
      await this.teacher(tx, r);
      const now = new Date(),
        idle = await sessionIdleMs(tx, r.actor),
        where = {
          userId: r.actor.id,
          securityVersion: r.actor.securityVersion,
          expiresAt: { gt: now },
          lastSeenAt: { gt: new Date(now.getTime() - idle) },
        };
      const [total, rows] = await Promise.all([
        tx.session.count({ where }),
        tx.session.findMany({
          where,
          select: {
            id: true,
            device: true,
            ipMasked: true,
            lastSeenAt: true,
            createdAt: true,
          },
          orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
          take: 25,
          skip: (q.page - 1) * 25,
        }),
      ]);
      return {
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        items: rows.map((x) => ({
          id: x.id,
          device: x.device,
          ip: x.ipMasked ?? "Qayd etilmagan",
          lastSeenAt: x.lastSeenAt,
          createdAt: x.createdAt,
          current: x.id === r.sessionId,
          version: r.actor.securityVersion,
        })),
      };
    });
  }
  revoke(r: AuthRequest, id: string, b: OwnSessionBody) {
    return this.journal.transaction(r, async (tx) => {
      await this.teacher(tx, r);
      if (id === r.sessionId || b.version !== r.actor.securityVersion)
        throw new ForbiddenException();
      const target = await tx.session.findFirst({
        where: {
          id,
          userId: r.actor.id,
          securityVersion: r.actor.securityVersion,
        },
        select: { id: true },
      });
      if (!target) throw new NotFoundException();
      await tx.session.delete({ where: { id } });
      await this.journal.record(tx, r, "OWN_SESSION_REVOKED", id, {
        revoked: true,
      });
      return { ok: true };
    });
  }
  home(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const teacherId = await this.teacher(tx, r),
        date = schoolToday(),
        end = dateOnly(date),
        start = new Date(end);
      start.setUTCDate(start.getUTCDate() - 6);
      const hideGrades = permissionDenied(r.permissions, "grades"),
        hideAttendance = permissionDenied(r.permissions, "attendance");
      const lessons = hideGrades && hideAttendance ? [] : await tx.journalLesson.findMany({
        where: {
          schoolId: r.actor.schoolId,
          teacherId,
          cancelled: false,
          date: { gte: start, lte: end },
        },
        select: {
          id: true,
          sourceId: true,
          scopeId: true,
          scopeName: true,
          subjectName: true,
          date: true,
          ordinal: true,
          topic: true,
          homework: true,
        },
        orderBy: [{ date: "desc" }, { ordinal: "asc" }],
        take: 501,
      });
      if (lessons.length > 500)
        throw new ForbiddenException("Davr hajmi oshdi.");
      const ids = lessons.map((l) => l.id);
      const [marks, participants] = await Promise.all([
        hideGrades ? [] : tx.journalMark.groupBy({
          by: ["lessonId", "studentId"],
          where: {
            schoolId: r.actor.schoolId,
            lessonId: { in: ids },
            status: { not: "VOIDED" },
          },
          _count: true,
        }),
        hideAttendance ? [] : tx.journalParticipant.groupBy({
          by: ["lessonId", "attendance"],
          where: { schoolId: r.actor.schoolId, lessonId: { in: ids } },
          _count: true,
        }),
      ]);
      const recorded = lessons.map((l) => {
        const rows = participants.filter((p) => p.lessonId === l.id),
          total = rows.reduce((n, p) => n + p._count, 0),
          expected = rows
            .filter((p) => !["ABSENT", "EXCUSED"].includes(p.attendance))
            .reduce((n, p) => n + p._count, 0),
          marked = marks.filter((m) => m.lessonId === l.id).length;
        return {
          ...l,
          ...(hideGrades ? {topic:"",homework:""} : {}),
          id: l.id as string | null,
          date: stamp(l.date),
          marks: marked,
          total,
          expected,
          complete: !hideGrades && !hideAttendance && !!l.topic && total > 0 && marked >= expected,
        };
      });
      for (let i = 0; i < 7; i++) {
        const actual = new Date(start);
        actual.setUTCDate(actual.getUTCDate() + i);
        const key = stamp(actual);
        const scheduled = await effectiveDay(tx, r.actor.schoolId, key);
        for (const l of scheduled.filter(
          (l) => l.teacherId === teacherId && !l.cancelled,
        )) {
          if (
            !recorded.some(
              (row) => row.sourceId === l.source.id && row.date === key,
            )
          )
            recorded.push({
              id: null,
              sourceId: l.source.id,
              scopeId: l.source.groupId || l.source.planId!,
              scopeName:
                l.source.group?.name || l.classes.map((c) => c.code).join(", "),
              subjectName: l.subject,
              date: key,
              ordinal: l.ordinal,
              topic: "",
              homework: "",
              marks: 0,
              total: 0,
              expected: 0,
              complete: false,
            });
        }
      }
      if (recorded.length > 500)
        throw new SettingsError("Darslar hajmi oshdi.", 413);
      return {
        date,
        lessons: recorded.sort(
          (a, b) => b.date.localeCompare(a.date) || a.ordinal - b.ordinal,
        ),
        attendance: Array.from({ length: 7 }, (_, i) => {
          const d = new Date(start);
          d.setUTCDate(d.getUTCDate() + i);
          const key = stamp(d),
            lessonIds = new Set(
              lessons.filter((l) => stamp(l.date) === key).map((l) => l.id),
            );
          const rows = participants.filter((p) => lessonIds.has(p.lessonId)),
            known = rows
              .filter((p) => p.attendance !== "UNKNOWN")
              .reduce((n, p) => n + p._count, 0),
            present = rows
              .filter((p) => ["PRESENT", "LATE"].includes(p.attendance))
              .reduce((n, p) => n + p._count, 0);
          return {
            date: key,
            rate: known ? Math.round((present / known) * 1000) / 10 : null,
          };
        }),
      };
    });
  }
}
@Controller("teacher")
@Authenticated()
export class TeacherWorkspaceController {
  constructor(private s: TeacherWorkspaceService) {}
  @Get("profile") profile(@Req() r: AuthRequest) {
    return this.s.profile(r);
  }
  @Get("levels") levels(@Req() r: AuthRequest, @Query() q: TeacherScope) {
    return this.s.levels(r, q);
  }
  @Post("recommendations") recommend(
    @Req() r: AuthRequest,
    @Body() b: TeacherRecommendation,
  ) {
    return this.s.recommend(r, b);
  }
  @Post("quarters/export") async quartersExport(
    @Req() r: AuthRequest,
    @Body() b: QuarterExport,
    @Res() res: Response,
  ) {
    const bytes = await this.s.quartersExport(r, b);
    res
      .set({
        "Content-Type": XLSX_MIME,
        "Content-Disposition": 'attachment; filename="choraklik-baholar.xlsx"',
        "Cache-Control": "private, no-store",
      })
      .send(bytes);
  }
  @Get("sessions") sessions(@Req() r: AuthRequest, @Query() q: OwnPage) {
    return this.s.sessions(r, q);
  }
  @Post("sessions/:id/revoke") revoke(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: OwnSessionBody,
  ) {
    return this.s.revoke(r, id, b);
  }
  @Get("home") home(@Req() r: AuthRequest) {
    return this.s.home(r);
  }
}
