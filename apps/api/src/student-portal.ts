import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from "class-validator";
import { Prisma } from "@prisma/client";
import type { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { ParentPortalService } from "./parent-portal";
import { JournalService } from "./journal";
import { DisciplineService } from "./discipline";
import { DisciplineQuery } from "./discipline-dto";
import { dateOnly, schoolToday } from "./student-rules";
import { receiptPdf } from "./finance-pdf";
import { audit } from "./audit";
import { SecurityCore } from "./security-core";

class PortalQuery {
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional() @IsIn(["upcoming", "results"]) view?: "upcoming" | "results";
  @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month?: string;
  @IsOptional()
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
class GoalBody {
  @IsUUID() termId!: string;
  @IsInt() @Min(1) @Max(100) target!: number;
}
class TermExport {
  @IsUUID() termId!: string;
}
type Tx = Prisma.TransactionClient;
const day = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class StudentPortalService {
  constructor(
    private readonly journal: JournalService,
    private readonly shared: ParentPortalService,
    private readonly discipline: DisciplineService,
    private readonly security: SecurityCore,
  ) {}
  private async pupil(tx: Tx, r: AuthRequest) {
    if (r.actor.role !== "STUDENT") throw new ForbiddenException();
    const today = dateOnly(schoolToday());
    const pupil = await tx.student.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        userId: r.actor.id,
        status: { in: ["ACTIVE", "PROBATION", "READY", "PAUSED"] },
      },
      select: {
        id: true,
        studentNo: true,
        firstName: true,
        lastName: true,
        middleName: true,
        birthDate: true,
        status: true,
        enrollments: {
          where: {
            schoolId: r.actor.schoolId,
            startDate: { lte: today },
            endDate: { gt: today },
            schoolClass: { active: true },
          },
          orderBy: { startDate: "desc" },
          take: 1,
          select: {
            schoolClass: { select: { academicYearId: true, code: true } },
          },
        },
      },
    });
    if (!pupil) throw new ForbiddenException();
    return { ...pupil, class: pupil.enrollments[0]?.schoolClass ?? null };
  }
  private allowed(r: AuthRequest, module: string) {
    const grant = r.permissions?.find((g) => g.module === module);
    return (
      !!grant?.read && (module !== "grades" || grant.fields.grade === "VISIBLE")
    );
  }
  private require(r: AuthRequest, module: string) {
    if (!this.allowed(r, module)) throw new ForbiddenException();
  }
  private async terms(
    tx: Tx,
    sid: string,
    student: Awaited<ReturnType<StudentPortalService["pupil"]>>,
  ) {
    return student.class
      ? tx.term.findMany({
          where: {
            schoolId: sid,
            academicYearId: student.class.academicYearId,
          },
          orderBy: { order: "asc" },
          select: { id: true, name: true, startDate: true, endDate: true },
        })
      : [];
  }
  private chosen(
    terms: Awaited<ReturnType<StudentPortalService["terms"]>>,
    termId?: string,
  ) {
    if (termId) {
      const term = terms.find((t) => t.id === termId);
      if (!term) throw new NotFoundException("Chorak topilmadi.");
      return term;
    }
    const today = schoolToday();
    return (
      terms.find((t) => day(t.startDate) <= today && day(t.endDate) >= today) ??
      terms.filter((t) => day(t.startDate) <= today).at(-1) ??
      terms[0]
    );
  }
  private async goal(tx: Tx, r: AuthRequest, termId?: string) {
    if (!termId) return null;
    await this.security.context(tx, r);
    const [goal] = await tx.$queryRaw<
      { target: number }[]
    >`SELECT target FROM "StudentTermGoal" WHERE "schoolId"=${r.actor.schoolId} AND "userId"=${r.actor.id}::uuid AND "termId"=${termId}::uuid`;
    return goal?.target ?? null;
  }
  private async scores(
    tx: Tx,
    r: AuthRequest,
    student: Awaited<ReturnType<StudentPortalService["pupil"]>>,
    q: PortalQuery,
  ) {
    const terms = await this.terms(tx, r.actor.schoolId, student),
      term = this.chosen(terms, q.termId);
    const grades = await this.shared.gradesFor(tx, r, student, {
      ...q,
      termId: term?.id,
    });
    return {
      ...grades,
      terms,
      termId: term?.id ?? null,
      target: await this.goal(tx, r, term?.id),
      rows: grades.rows.map((row) => ({
        subjectId: row.subjectId,
        subject: row.subject,
        average: row.average,
        final: row.final,
        dailyAverage: row.dailyAverage,
        count: row.count,
        term: row.term,
        finalState: row.finalState,
      })),
    };
  }
  private async points(
    tx: Tx,
    r: AuthRequest,
    studentId: string,
    q: PortalQuery,
  ) {
    if (
      !q.termId &&
      !(await tx.term.count({
        where: {
          schoolId: r.actor.schoolId,
          academicYear: { status: "ACTIVE" },
        },
      }))
    ) {
      return {
        summary: { net: 0, reward: 0, penalty: 0, annual: 0 },
        awards: [],
        page: 1,
        pages: 0,
        items: [],
      };
    }
    const d = await this.discipline.listIn(
      tx,
      r,
      Object.assign(new DisciplineQuery(), {
        studentId,
        termId: q.termId,
        page: q.page,
      }),
    );
    return {
      summary: d.summary,
      awards: d.config.awards,
      page: d.page,
      pages: d.pages,
      items: d.items.map((x) => ({
        id: x.id,
        criterionName: x.criterionName,
        teacherName: x.teacherName,
        eventDate: x.eventDate,
        kind: x.kind,
        points: x.points,
        status: x.status,
        canAppeal: x.canAppeal,
        appealUntil: x.appealUntil,
        version: x.version,
        appealed: !!x.appeal,
      })),
    };
  }
  private async identity(
    tx: Tx,
    r: AuthRequest,
    me: Awaited<ReturnType<StudentPortalService["pupil"]>>,
  ) {
    const [school] = await tx.$queryRaw<
      {
        name: string;
        shortName: string;
        slogan: string;
        color: string;
        version: number;
        hasSquare: boolean;
      }[]
    >`
      SELECT name,"shortName",slogan,color,version,"logoSquare" IS NOT NULL AS "hasSquare"
      FROM "School" WHERE id=${r.actor.schoolId}`;
    if (!school) throw new NotFoundException();
    return {
      school,
      student: {
        firstName: me.firstName,
        classCode: me.class?.code ?? null,
        id: me.id,
      },
      today: schoolToday(),
    };
  }
  meta(r: AuthRequest) {
    return this.journal.read(r, async (tx) =>
      this.identity(tx, r, await this.pupil(tx, r)),
    );
  }
  home(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r),
        today = schoolToday();
      const identity = await this.identity(tx, r, me);
      const grades = this.allowed(r, "grades")
        ? await this.scores(tx, r, me, new PortalQuery())
        : null;
      return {
        ...identity,
        grades: grades
          ? {
              average: grades.average,
              rows: grades.rows,
              target: grades.target,
              termId: grades.termId,
              marks: grades.marks
                .filter((m) => m.status === "SCORED")
                .slice(0, 5),
              homework: grades.homework.slice(0, 5),
            }
          : null,
        schedule: this.allowed(r, "grades")
          ? await this.shared.scheduleFor(tx, r, me, { date: today, page: 1 })
          : null,
        attendance: this.allowed(r, "attendance")
          ? await this.shared.attendanceDataFor(tx, r, me, { page: 1 })
          : null,
        discipline: this.allowed(r, "points")
          ? await this.points(tx, r, me.id, new PortalQuery())
          : null,
      };
    });
  }
  grades(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "grades");
      return this.scores(tx, r, me, q);
    });
  }
  schedule(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "grades");
      return this.shared.scheduleFor(tx, r, me, q);
    });
  }
  attendance(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "attendance");
      return this.shared.attendanceDataFor(tx, r, me, q);
    });
  }
  disciplineData(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "points");
      if (q.termId)
        this.chosen(await this.terms(tx, r.actor.schoolId, me), q.termId);
      return this.points(tx, r, me.id, q);
    });
  }
  exams(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "exams");
      return this.shared.examsDataFor(tx, r, me, q);
    });
  }
  saveGoal(r: AuthRequest, b: GoalBody) {
    return this.journal.transaction(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "grades");
      this.chosen(await this.terms(tx, r.actor.schoolId, me), b.termId);
      await this.security.context(tx, r);
      await tx.$executeRaw`INSERT INTO "StudentTermGoal" ("schoolId","userId","termId",target)
      VALUES (${r.actor.schoolId},${r.actor.id}::uuid,${b.termId}::uuid,${b.target})
      ON CONFLICT ("userId","termId") DO UPDATE SET target=EXCLUDED.target`;
      return { termId: b.termId, target: b.target };
    });
  }
  profile(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const me = await this.pupil(tx, r),
        now = new Date(),
        sid = r.actor.schoolId;
      const guardians = await tx.studentGuardian.findMany({
        where: {
          schoolId: sid,
          studentId: me.id,
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
          guardian: {
            schoolId: sid,
            active: true,
            mergedIntoId: null,
            deletedAt: null,
          },
        },
        select: {
          relationship: true,
          guardian: { select: { firstName: true, lastName: true } },
        },
        take: 50,
      });
      return {
        name: [me.lastName, me.firstName, me.middleName]
          .filter(Boolean)
          .join(" "),
        studentNo: me.studentNo,
        birthDate: me.birthDate,
        classCode: me.class?.code ?? null,
        status: me.status,
        guardians,
      };
    });
  }
  views(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) =>
      this.shared.studentViews(tx, r, (await this.pupil(tx, r)).id, q.page),
    );
  }
  activity(r: AuthRequest, q: PortalQuery) {
    return this.journal.read(r, async (tx) => {
      await this.pupil(tx, r);
      const items = await tx.auditEvent.findMany({
        where: {
          actorId: r.actor.id,
          action: {
            in: [
              "LOGIN",
              "LOGIN_DENIED",
              "LOGOUT",
              "USER_PASSWORD_CHANGED",
              "OWN_SESSION_REVOKED",
              "DISCIPLINE_APPEALED",
              "STUDENT_GRADES_EXPORTED",
            ],
          },
        },
        select: { action: true, createdAt: true },
        orderBy: { sequence: "desc" },
        skip: (q.page - 1) * 25,
        take: 26,
      });
      return { items: items.slice(0, 25), hasNext: items.length > 25 };
    });
  }
  devices(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      await this.pupil(tx, r);
      const sessions = await tx.session.findMany({
        where: {
          userId: r.actor.id,
          securityVersion: r.actor.securityVersion,
          expiresAt: { gt: new Date() },
        },
        select: { id: true, device: true, lastSeenAt: true },
        orderBy: { lastSeenAt: "desc" },
        take: 30,
      });
      return {
        items: sessions.map((s) => ({ ...s, current: s.id === r.sessionId })),
      };
    });
  }
  revoke(r: AuthRequest, id: string) {
    return this.journal.transaction(r, async (tx) => {
      await this.pupil(tx, r);
      if (id === r.sessionId) throw new ForbiddenException();
      const result = await tx.session.deleteMany({
        where: {
          id,
          userId: r.actor.id,
          securityVersion: r.actor.securityVersion,
        },
      });
      if (!result.count) throw new NotFoundException();
      await this.journal.record(tx, r, "OWN_SESSION_REVOKED", id, {
        revoked: true,
      });
      return { ok: true };
    });
  }
  export(r: AuthRequest, b: TermExport) {
    return this.journal.transaction(r, async (tx) => {
      const me = await this.pupil(tx, r);
      this.require(r, "grades");
      const data = await this.scores(tx, r, me, { page: 1, termId: b.termId });
      const school = await tx.school.findUniqueOrThrow({
        where: { id: r.actor.schoolId },
        select: { name: true },
      });
      const lines = [
        school.name,
        me.lastName + " " + me.firstName + " · " + me.studentNo,
        data.terms.find((t) => t.id === b.termId)?.name ?? "Chorak",
        ...data.rows.map(
          (row) =>
            String(row.subject) +
            ": " +
            String(row.final ?? row.average ?? "—"),
        ),
      ];
      const pdf = await receiptPdf(lines, {
        footer: "Shaxsiy chorak natijalari",
        maxLines: 500,
        maxWrapped: 1800,
      });
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "STUDENT_GRADES_EXPORTED",
        entityId: me.id,
        after: { termId: b.termId, count: data.rows.length },
      });
      return pdf;
    });
  }
}

@Controller("student-portal")
@Authenticated()
export class StudentPortalController {
  constructor(private readonly service: StudentPortalService) {}
  @Get("meta") meta(@Req() r: AuthRequest) {
    return this.service.meta(r);
  }
  @Get("home") home(@Req() r: AuthRequest) {
    return this.service.home(r);
  }
  @Get("grades") grades(@Req() r: AuthRequest, @Query() q: PortalQuery) {
    return this.service.grades(r, q);
  }
  @Get("schedule") schedule(@Req() r: AuthRequest, @Query() q: PortalQuery) {
    return this.service.schedule(r, q);
  }
  @Get("attendance") attendance(
    @Req() r: AuthRequest,
    @Query() q: PortalQuery,
  ) {
    return this.service.attendance(r, q);
  }
  @Get("discipline") discipline(
    @Req() r: AuthRequest,
    @Query() q: PortalQuery,
  ) {
    return this.service.disciplineData(r, q);
  }
  @Get("exams") exams(@Req() r: AuthRequest, @Query() q: PortalQuery) {
    return this.service.exams(r, q);
  }
  @Post("goal") goal(@Req() r: AuthRequest, @Body() b: GoalBody) {
    return this.service.saveGoal(r, b);
  }
  @Get("profile") profile(@Req() r: AuthRequest) {
    return this.service.profile(r);
  }
  @Get("views") views(@Req() r: AuthRequest, @Query() q: PortalQuery) {
    return this.service.views(r, q);
  }
  @Get("activity") activity(@Req() r: AuthRequest, @Query() q: PortalQuery) {
    return this.service.activity(r, q);
  }
  @Get("devices") devices(@Req() r: AuthRequest) {
    return this.service.devices(r);
  }
  @Delete("devices/:id") revoke(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.revoke(r, id);
  }
  @Post("grades/export") async export(
    @Req() r: AuthRequest,
    @Body() b: TermExport,
    @Res() res: Response,
  ) {
    res
      .status(200)
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="chorak-natijalari.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(await this.service.export(r, b));
  }
}
