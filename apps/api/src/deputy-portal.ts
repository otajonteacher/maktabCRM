import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { Req } from "@nestjs/common";
import { Response } from "express";
import { sessionIdleMs } from "./security-enforcement";
import { worksheet, workbookParts, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { Prisma } from "@prisma/client";
import { Type, Transform } from "class-transformer";
import {
  IsOptional,
  IsUUID,
  IsInt,
  Min,
  Max,
  IsString,
  MaxLength,
  Matches,
  IsDateString,
  IsIn,
} from "class-validator";
import { Authenticated, AuthRequest } from "./security";
import { JournalService } from "./journal";
import { AttendanceService } from "./attendance";
import { ReportsService, ReportAccess } from "./reports";
import { ReportQuery } from "./reports-dto";
import { BulletinCore } from "./bulletin-core";
import { SecurityCore } from "./security-core";
import { securityAccess } from "./security-policy";
import { schoolBrand } from "./branding";
import { schoolToday, dateOnly } from "./student-rules";
import { affectedLessons } from "./schedule-effective";
import { schoolClock } from "./school-clock";
import { SettingsError } from "./settings-rules";
import { maskedPhone } from "./security-catalog";
import { bulletinAccess } from "./bulletin-access";
import { audit } from "./audit";
type Tx = Prisma.TransactionClient;
const person = {
  id: true,
  lastName: true,
  firstName: true,
  middleName: true,
} as const;
const name = (p: {
  lastName: string;
  firstName: string;
  middleName?: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const iso = (d: Date) => d.toISOString().slice(0, 10);
const academic: ReportAccess = {
  academic: true,
  academicExport: false,
  finance: false,
  financeExport: false,
  staffId: null,
};
const cap = (rows: unknown[], max = 1000) => {
  if (rows.length > max)
    throw new SettingsError("Ma’lumot hajmi katta. Filtrni toraytiring.", 413);
};
export class DeputySessionBody {
  @IsInt() @Min(0) version!: number;
}
export class DeputyQuery {
  @IsOptional() @IsUUID() classId?: string;
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional()
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date?: string;
  @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month?: string;
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;
  @IsOptional()
  @IsIn(["ALL", "RISK", "TASK", "LEFT", "ACTIVE", "PROBATION", "ON_LEAVE"])
  status?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
@Injectable()
export class DeputyPortalService {
  constructor(
    readonly journal: JournalService,
    readonly attendanceService: AttendanceService,
    readonly reports: ReportsService,
    readonly security: SecurityCore,
    readonly bulletin: BulletinCore,
  ) {}
  async context(tx: Tx, r: AuthRequest) {
    if (r.actor.role !== "ASSISTANT") throw new ForbiddenException();
    await this.security.context(tx, r);
    await this.bulletin.context(tx, r);
    const day = dateOnly(schoolToday()),
      staff = await tx.staffProfile.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          employmentStatus: "ACTIVE",
          staffType: "OIBDO",
          startDate: { lte: day },
          OR: [{ endDate: null }, { endDate: { gte: day } }],
        },
        select: {
          ...person,
          employeeNo: true,
          staffType: true,
          position: true,
        },
      });
    const rights = await securityAccess(tx, r.actor);
    if (!staff || !rights.deputy) throw new ForbiddenException();
    return { staff, rights };
  }
  run<T>(
    r: AuthRequest,
    fn: (
      tx: Tx,
      c: Awaited<ReturnType<DeputyPortalService["context"]>>,
    ) => Promise<T>,
  ) {
    return this.journal.read(r, async (tx) =>
      fn(tx, await this.context(tx, r)),
    );
  }
  require(
    c: Awaited<ReturnType<DeputyPortalService["context"]>>,
    module: string,
    field?: string,
  ) {
    const g = c.rights.grants.find((g) => g.module === module);
    if (!g?.read || (field && g.fields[field] !== "VISIBLE"))
      throw new ForbiddenException();
    return g;
  }
  has(
    c: Awaited<ReturnType<DeputyPortalService["context"]>>,
    module: string,
    field?: string,
  ) {
    const g = c.rights.grants.find((g) => g.module === module);
    return !!g?.read && (!field || g.fields[field] === "VISIBLE");
  }
  async choices(tx: Tx, r: AuthRequest) {
    const sid = r.actor.schoolId,
      year = await tx.academicYear.findFirst({
        where: { schoolId: sid, status: "ACTIVE" },
        select: { id: true, name: true, startDate: true, endDate: true },
        orderBy: { startDate: "desc" },
      });
    const classes = year
      ? await tx.schoolClass.findMany({
          where: { schoolId: sid, academicYearId: year.id, active: true },
          select: {
            id: true,
            code: true,
            grade: true,
            homeroomTeacherId: true,
            homeroomTeacher: { select: person },
          },
          orderBy: [{ grade: "asc" }, { label: "asc" }, { id: "asc" }],
          take: 1001,
        })
      : [];
    cap(classes);
    return {
      year,
      classes: classes.map(({ homeroomTeacher, ...c }) => ({
        ...c,
        homeroom: homeroomTeacher ? name(homeroomTeacher) : "—",
      })),
    };
  }
  meta(r: AuthRequest) {
    return this.run(r, async (tx, c) => {
      const setup = await this.choices(tx, r),
        subjects = await tx.subject.findMany({
          where: { schoolId: r.actor.schoolId, active: true },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
          take: 1001,
        });
      cap(subjects);
      const teachers = this.has(c, "grades")
        ? await tx.staffProfile.findMany({
            where: {
              schoolId: r.actor.schoolId,
              kind: "TEACHER",
              active: true,
            },
            select: person,
            orderBy: [{ lastName: "asc" }, { id: "asc" }],
            take: 1001,
          })
        : [];
      cap(teachers);
      const kpi = await tx.communityPermission.findUnique({
        where: { userId: r.actor.id },
        select: { canKpiRead: true, canKpiWrite: true },
      });
      if (
        !["students", "grades", "attendance", "exams"].some((m) =>
          this.has(c, m),
        )
      )
        setup.classes = [];
      return {
        school: await schoolBrand(tx, r.actor.schoolId),
        profile: { ...c.staff, name: name(c.staff), login: r.actor.login },
        today: schoolToday(),
        ...setup,
        subjects,
        teachers: teachers.map((t) => ({ id: t.id, name: name(t) })),
        permissions: Object.fromEntries(
          c.rights.grants.map((g) => [
            g.module,
            {
              read: g.read,
              create: g.create,
              update: g.update,
              approve: g.approve,
              export: g.export,
            },
          ]),
        ),
        kpi: { read: !!kpi?.canKpiRead, write: !!kpi?.canKpiWrite },
      };
    });
  }
  async filter(tx: Tx, r: AuthRequest, q: DeputyQuery) {
    const setup = await this.choices(tx, r);
    if (q.classId && !setup.classes.some((c) => c.id === q.classId))
      throw new NotFoundException();
    if (
      q.subjectId &&
      !(await tx.subject.count({
        where: { id: q.subjectId, schoolId: r.actor.schoolId },
      }))
    )
      throw new NotFoundException();
    if (
      q.teacherId &&
      !(await tx.staffProfile.count({
        where: { id: q.teacherId, schoolId: r.actor.schoolId, kind: "TEACHER" },
      }))
    )
      throw new NotFoundException();
    return setup;
  }
  async attendanceIn(tx: Tx, r: AuthRequest, q: DeputyQuery) {
    const setup = await this.filter(tx, r, q),
      date = q.date ?? schoolToday(),
      data = await this.attendanceService.dayData(tx, r, date),
      clock = schoolClock(),
      started = data.filter(
        (d) =>
          date < clock.date ||
          (date === clock.date && d.o.startMinute <= clock.minute),
      );
    const classes = setup.classes
      .filter((c) => !q.classId || c.id === q.classId)
      .map((c) => {
        const daily = this.attendanceService.dailyPupils(data, date, c.id),
          stats = this.attendanceService.dailySummary(data, date, c.id),
          missing = started.filter(
            (d) =>
              d.rows.some((p) => p.classId === c.id) &&
              !this.attendanceService.hasObservation(d),
          );
        return {
          id: c.id,
          code: c.code,
          grade: c.grade,
          homeroom: c.homeroom,
          ...stats,
          late: daily.filter((p) => p.status === "LATE").length,
          missing: missing.length,
          sources: missing.map((d) => d.o.source.id),
        };
      });
    const daily = this.attendanceService.dailyPupils(data, date, q.classId),
      summary = this.attendanceService.dailySummary(data, date, q.classId);
    return {
      date,
      classes,
      summary: {
        ...summary,
        late: daily.filter((p) => p.status === "LATE").length,
        missingClasses: classes.filter((c) => c.missing > 0).length,
      },
    };
  }
  attendance(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "attendance");
      return this.attendanceIn(tx, r, q);
    });
  }
  async journalIn(tx: Tx, r: AuthRequest, q: DeputyQuery) {
    const setup = await this.filter(tx, r, q),
      today = schoolToday(),
      month = q.month ?? today.slice(0, 7),
      from = month + "-01",
      last = iso(
        new Date(
          Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
        ),
      ),
      to = last < today ? last : today;
    if (!setup.year || from > today)
      return {
        month,
        items: [],
        summary: { total: 0, missing: 0, late: 0, rate: null as number | null },
      };
    const query = Object.assign(new ReportQuery(), {
      classId: q.classId,
      subjectId: q.subjectId,
      teacherId: q.teacherId,
    });
    const rows = await tx.$queryRaw<
      {
        teacherId: string;
        teacher: string;
        subjectId: string;
        subject: string;
        scope: string;
        total: number;
        missing: number;
        late: number;
      }[]
    >(Prisma.sql`${this.reports.lessonCte(r, query, academic, { year: setup.year, from, to })}
   SELECT l."teacherId",COALESCE(NULLIF(concat_ws(' ',p."lastName",p."firstName",NULLIF(p."middleName",'')),''),max(l."teacherName")) AS teacher,l."subjectId",COALESCE(s.name,max(l."subjectName")) AS subject,string_agg(DISTINCT l."scopeName",', ' ORDER BY l."scopeName") AS scope,count(*)::int AS total,
    count(*) FILTER(WHERE jc."lessonId" IS NULL OR btrim(COALESCE(l.topic,''))='')::int AS missing,
    count(*) FILTER(WHERE jc."completedAt">l.date::timestamp + make_interval(mins=>l."startMinute") + interval '19 hours')::int AS late
   FROM lessons l LEFT JOIN "JournalCompletion" jc ON jc."lessonId"=l.id AND jc."schoolId"=${r.actor.schoolId}
   LEFT JOIN "StaffProfile" p ON p.id=l."teacherId" AND p."schoolId"=${r.actor.schoolId}
   LEFT JOIN "Subject" s ON s.id=l."subjectId" AND s."schoolId"=${r.actor.schoolId}
   WHERE NOT l.cancelled AND (l.date<${today}::date OR l."endMinute"<=${schoolClock().minute}) GROUP BY l."teacherId",l."subjectId",p."lastName",p."firstName",p."middleName",s.name ORDER BY teacher,subject,l."teacherId",l."subjectId" LIMIT 1001`);
    cap(rows);
    const items = rows.map((x) => ({
        ...x,
        rate: x.total
          ? Math.round(((x.total - x.missing) / x.total) * 1000) / 10
          : null,
      })),
      total = rows.reduce((n, x) => n + x.total, 0),
      missing = rows.reduce((n, x) => n + x.missing, 0),
      late = rows.reduce((n, x) => n + x.late, 0);
    return {
      month,
      items,
      summary: {
        total,
        missing,
        late,
        rate: total
          ? Math.round(((total - missing) / total) * 1000) / 10
          : null,
      },
    };
  }
  journalData(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "grades", "grade");
      return this.journalIn(tx, r, q);
    });
  }
  async approvalsIn(
    tx: Tx,
    r: AuthRequest,
    c: Awaited<ReturnType<DeputyPortalService["context"]>>,
    history = false,
  ) {
    const sid = r.actor.schoolId;
    const points = this.has(c, "points")
      ? await tx.studentPoint.findMany({
          where: {
            schoolId: sid,
            ...(history
              ? {
                  status: { in: ["APPROVED", "VOID"] },
                  appeal: { not: Prisma.DbNull },
                }
              : { status: { in: ["PENDING", "REVIEW"] }, voidedAt: null }),
          },
          orderBy: { createdAt: "desc" },
          take: 501,
          select: {
            id: true,
            code: true,
            studentId: true,
            classId: true,
            criterionName: true,
            points: true,
            kind: true,
            note: true,
            status: true,
            version: true,
            createdAt: true,
            createdById: true,
            approvedAt: true,
            eventDate: true,
            appeal: true,
            lessonId: true,
            snapshot: true,
          },
        })
      : [];
    cap(points, 500);
    const people = await tx.student.findMany({
        where: { schoolId: sid, id: { in: points.map((p) => p.studentId) } },
        select: { ...person, studentNo: true },
      }),
      classes = await tx.schoolClass.findMany({
        where: {
          schoolId: sid,
          id: { in: points.flatMap((p) => (p.classId ? [p.classId] : [])) },
        },
        select: { id: true, code: true },
      }),
      actors = await tx.user.findMany({
        where: { schoolId: sid, id: { in: points.map((p) => p.createdById) } },
        select: { id: true, name: true },
      });
    const items: {
      id: string;
      kind: string;
      title: string;
      description: string;
      requester: string;
      date: string;
      deadline: string | null;
      version: number;
      state: string;
      studentId?: string;
      studentName?: string;
      classCode?: string;
      points?: number;
      note?: string;
      appeal?: {
        reason: string;
        createdAt: string;
        hasDocument: boolean;
        decision?: string;
        decisionReason?: string;
      };
      severity?: string;
      minimum?: number;
      maximum?: number;
    }[] = points.map((p) => {
      const a = p.appeal as any,
        rule = p.snapshot as any;
      return {
        id: p.id,
        kind: p.status === "REVIEW" || a ? "appeal" : "point",
        title:
          p.criterionName + " " + (p.kind === "PENALTY" ? "−" : "+") + p.points,
        description:
          (people.find((s) => s.id === p.studentId)
            ? name(people.find((s) => s.id === p.studentId)!)
            : "—") +
          " · " +
          (classes.find((x) => x.id === p.classId)?.code ?? "—"),
        requester: actors.find((u) => u.id === p.createdById)?.name ?? "—",
        date: p.createdAt.toISOString(),
        deadline: a?.at
          ? new Date(new Date(a.at).getTime() + 3 * 86400000).toISOString()
          : null,
        version: p.version,
        state: p.status,
        studentId: p.studentId,
        studentName: people.find((s) => s.id === p.studentId)
          ? name(people.find((s) => s.id === p.studentId)!)
          : "—",
        classCode: classes.find((x) => x.id === p.classId)?.code ?? "—",
        points: p.points,
        note: p.note,
        severity: rule?.severity ?? rule?.rules?.severity,
        minimum: rule?.minimum ?? p.points,
        maximum: rule?.maximum ?? rule?.rules?.maximum ?? p.points,
        ...(a
          ? {
              appeal: {
                reason: a.body ?? "",
                createdAt: a.at ?? "",
                hasDocument: !!a.documentId,
                decision: a.decision,
                decisionReason: a.decisionReason,
              },
            }
          : {}),
      };
    });
    if (this.has(c, "bulletin") && (await bulletinAccess(tx, r)).approve) {
      const posts = await tx.bulletinPost.findMany({
        where: {
          schoolId: sid,
          state: history ? { in: ["PUBLISHED", "REJECTED"] } : "PENDING",
          category: { not: "FINANCE" },
        },
        orderBy: { updatedAt: "desc" },
        take: 101,
        select: {
          id: true,
          currentId: true,
          ownerId: true,
          version: true,
          state: true,
          updatedAt: true,
        },
      });
      cap(posts, 100);
      const messages = await tx.communication.findMany({
          where: { schoolId: sid, id: { in: posts.map((p) => p.currentId) } },
          select: { id: true, title: true, createdById: true },
        }),
        owners = await tx.user.findMany({
          where: { schoolId: sid, id: { in: posts.map((p) => p.ownerId) } },
          select: { id: true, name: true },
        });
      for (const p of posts)
        items.push({
          id: p.id,
          kind: "bulletin",
          title: messages.find((m) => m.id === p.currentId)?.title ?? "Xabar",
          description: "Xabar va e’lon",
          requester: owners.find((u) => u.id === p.ownerId)?.name ?? "—",
          date: p.updatedAt.toISOString(),
          deadline: null,
          version: p.version,
          state: p.state,
        });
    }
    if (this.has(c, "attendance")) {
      const absences = await tx.teacherAbsence.findMany({
        where: {
          schoolId: sid,
          status: history ? { in: ["ACTIVE", "CANCELLED"] } : "PENDING",
        },
        orderBy: { createdAt: "desc" },
        take: 101,
        select: {
          id: true,
          teacherId: true,
          startDate: true,
          endDate: true,
          createdAt: true,
          version: true,
          status: true,
          reason: true,
        },
      });
      cap(absences, 100);
      const ts = await tx.staffProfile.findMany({
        where: { schoolId: sid, id: { in: absences.map((a) => a.teacherId) } },
        select: person,
      });
      for (const a of absences)
        items.push({
          id: a.id,
          kind: "absence",
          title: "Darsdan ozod qilish",
          description: iso(a.startDate) + " — " + iso(a.endDate),
          requester: ts.find((t) => t.id === a.teacherId)
            ? name(ts.find((t) => t.id === a.teacherId)!)
            : "—",
          date: a.createdAt.toISOString(),
          deadline: iso(a.startDate),
          version: a.version,
          state: a.status,
        });
    }
    if (this.has(c, "grades", "grade")) {
      const rows = await tx.journalCorrectionRequest.findMany({
        where: {
          schoolId: sid,
          state: history ? { in: ["APPROVED", "REJECTED"] } : "PENDING",
        },
        orderBy: { createdAt: "desc" },
        take: 501,
      });
      cap(rows, 500);
      const lessons = await tx.journalLesson.findMany({
          where: { schoolId: sid, id: { in: rows.map((x) => x.lessonId) } },
          select: {
            id: true,
            date: true,
            ordinal: true,
            subjectName: true,
            scopeName: true,
          },
        }),
        users = await tx.user.findMany({
          where: { schoolId: sid, id: { in: rows.map((x) => x.requesterId) } },
          select: { id: true, name: true },
        });
      for (const row of rows) {
        const l = lessons.find((l) => l.id === row.lessonId);
        items.push({
          id: row.id,
          kind: "journal",
          title: "Jurnalni tuzatish ruxsati",
          description: l
            ? l.scopeName +
              " · " +
              l.subjectName +
              " · " +
              iso(l.date) +
              " · " +
              l.ordinal +
              "-dars"
            : "Jurnal",
          requester: users.find((u) => u.id === row.requesterId)?.name ?? "—",
          date: row.createdAt.toISOString(),
          deadline: null,
          version: row.version,
          state: row.state,
          note: row.decisionReason ?? row.reason,
        });
      }
    }
    let appealSummary = { reviewed: 0, kept: 0, changed: 0 };
    if (this.has(c, "points")) {
      const [x] = await tx.$queryRaw<
        { reviewed: number; kept: number; changed: number }[]
      >(
        Prisma.sql`SELECT count(*) FILTER(WHERE p.appeal->>'decision' IN('KEEP','CHANGE','CANCEL'))::int AS reviewed,count(*) FILTER(WHERE p.appeal->>'decision'='KEEP')::int AS kept,count(*) FILTER(WHERE p.appeal->>'decision' IN('CHANGE','CANCEL'))::int AS changed FROM "StudentPoint" p JOIN "Term" t ON t.id=p."termId" AND t."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND t."startDate"<=${schoolToday()}::date AND t."endDate">=${schoolToday()}::date`,
      );
      if (x) appealSummary = x;
    }
    const actions = [
      ...(this.has(c, "grades", "grade") ? ["JOURNAL_CORRECTION_DECIDED"] : []),
      ...(this.has(c, "points")
        ? [
            "DISCIPLINE_POINT_APPROVE",
            "DISCIPLINE_POINT_VOID",
            "DISCIPLINE_POINT_KEEP",
            "DISCIPLINE_POINT_CHANGE",
            "DISCIPLINE_POINT_CANCEL",
          ]
        : []),
      ...(this.has(c, "attendance")
        ? ["SUBSTITUTION_ABSENCE_APPROVE", "SUBSTITUTION_ABSENCE_CANCEL"]
        : []),
      ...(this.has(c, "bulletin") && (await bulletinAccess(tx, r)).approve
        ? ["BULLETIN_DECISION"]
        : []),
    ];
    const [resolved] = await tx.$queryRaw<{ count: number }[]>(
      Prisma.sql`SELECT count(*)::int AS count FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" AND u."schoolId"=${sid} WHERE a."createdAt">=${new Date(schoolToday() + "T00:00:00+05:00")} AND a.action IN (${Prisma.join(actions.length ? actions : ["NO_DEPUTY_ACTION"])}) AND (a.action<>'BULLETIN_DECISION' OR a.after->>'action' IN('APPROVE','REJECT'))`,
    );
    items.sort((a, b) => b.date.localeCompare(a.date));
    return {
      items,
      total: items.length,
      summary: { ...appealSummary, todayResolved: resolved?.count ?? 0 },
      counts: Object.fromEntries(
        ["appeal", "point", "bulletin", "absence", "journal"].map((k) => [
          k,
          items.filter((x) => x.kind === k).length,
        ]),
      ),
    };
  }
  approvals(r: AuthRequest, history = false) {
    return this.run(r, (tx, c) => this.approvalsIn(tx, r, c, history));
  }
  students(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "students");
      const setup = await this.filter(tx, r, q),
        sid = r.actor.schoolId,
        day = dateOnly(schoolToday()),
        where: Prisma.ClassEnrollmentWhereInput = {
          schoolId: sid,
          startDate: { lte: day },
          ...(q.status === "LEFT" ? {} : { endDate: { gt: day } }),
          schoolClass: {
            academicYearId:
              setup.year?.id ?? "00000000-0000-4000-8000-000000000000",
          },
          ...(q.classId ? { classId: q.classId } : {}),
          student: {
            status:
              q.status === "LEFT"
                ? { in: ["WITHDRAWN", "GRADUATED"] }
                : { in: ["ACTIVE", "PROBATION", "PAUSED"] },
            ...(q.q
              ? {
                  OR: [
                    { lastName: { contains: q.q, mode: "insensitive" } },
                    { firstName: { contains: q.q, mode: "insensitive" } },
                    { studentNo: { contains: q.q, mode: "insensitive" } },
                  ],
                }
              : {}),
          },
        };
      const pupils = await tx.classEnrollment.findMany({
        where,
        select: {
          student: { select: { ...person, studentNo: true, status: true } },
          classId: true,
          startDate: true,
          schoolClass: {
            select: {
              code: true,
              grade: true,
              homeroomTeacher: { select: person },
            },
          },
        },
        orderBy: [
          { schoolClass: { grade: "asc" } },
          { schoolClass: { label: "asc" } },
          { student: { lastName: "asc" } },
          { studentId: "asc" },
        ],
        take: 10001,
      });
      cap(pupils, 10000);
      const ids = pupils.map((p) => p.student.id),
        idSql = Prisma.join(
          (ids.length ? ids : ["00000000-0000-4000-8000-000000000000"]).map(
            (id) => Prisma.sql`${id}::uuid`,
          ),
        );
      const term = setup.year
        ? await tx.term.findFirst({
            where: {
              schoolId: sid,
              academicYearId: setup.year.id,
              startDate: { lte: day },
              endDate: { gte: day },
            },
            select: { id: true },
            orderBy: { order: "asc" },
          })
        : null;
      const marks =
        this.has(c, "grades", "grade") && setup.year
          ? await tx.$queryRaw<{ studentId: string; average: number | null }[]>(
              Prisma.sql`SELECT m."studentId",avg(m.score)::float AS average FROM "JournalMark" m JOIN "JournalLesson" l ON l.id=m."lessonId" AND l."schoolId"=m."schoolId" WHERE m."schoolId"=${sid} AND m."studentId" IN (${idSql}) AND m.status='SCORED' AND l."academicYearId"=${setup.year.id}::uuid AND NOT l.cancelled GROUP BY m."studentId"`,
            )
          : [];
      const scores =
        this.has(c, "points") && term
          ? await tx.studentPoint.groupBy({
              by: ["studentId", "kind"],
              where: {
                schoolId: sid,
                studentId: { in: ids },
                termId: term.id,
                status: { in: ["APPROVED", "REVIEW"] },
                voidedAt: null,
              },
              _sum: { points: true },
            })
          : [];
      const tasks =
        this.has(c, "points") && term
          ? await tx.disciplineTask.findMany({
              where: {
                schoolId: sid,
                studentId: { in: ids },
                termId: term.id,
                status: { notIn: ["DONE", "CANCELLED", "REJECTED"] },
              },
              select: { studentId: true, status: true },
              take: 100001,
            })
          : [];
      cap(tasks, 100000);
      const attendance = this.has(c, "attendance")
        ? await this.snapshotAttendance(tx, r, ids)
        : [];
      const latest = new Map<string, (typeof pupils)[number]>();
      for (const p of pupils) {
        const old = latest.get(p.student.id);
        if (!old || p.startDate > old.startDate) latest.set(p.student.id, p);
      }
      const all = pupils
        .filter((p) => latest.get(p.student.id) === p)
        .map((p) => {
          const a = attendance.find((x) => x.studentId === p.student.id),
            score = marks.find((m) => m.studentId === p.student.id)?.average;
          return {
            id: p.student.id,
            studentNo: p.student.studentNo,
            name: name(p.student),
            classId: p.classId,
            classCode: p.schoolClass.code,
            status: p.student.status,
            homeroom: p.schoolClass.homeroomTeacher
              ? name(p.schoolClass.homeroomTeacher)
              : "—",
            average: score == null ? null : Math.round(score * 10) / 10,
            attendance: a?.rate ?? null,
            absent: a?.absent ?? 0,
            consecutive: a?.consecutive ?? 0,
            balance: this.has(c, "points")
              ? scores
                  .filter((x) => x.studentId === p.student.id)
                  .reduce(
                    (n, x) =>
                      n +
                      (x.kind === "REWARD"
                        ? (x._sum.points ?? 0)
                        : -(x._sum.points ?? 0)),
                    0,
                  )
              : null,
            task: tasks.some(
              (t) =>
                t.studentId === p.student.id &&
                !["DONE", "CANCELLED", "REJECTED"].includes(t.status),
            ),
          };
        });
      const filtered = all.filter((p) =>
          q.status === "RISK"
            ? p.absent >= 3
            : q.status === "TASK"
              ? p.task
              : true,
        ),
        items = filtered.slice((q.page - 1) * 25, q.page * 25);
      return {
        items,
        total: filtered.length,
        page: q.page,
        hasNext: q.page * 25 < filtered.length,
        summary: {
          all: all.length,
          risk: all.filter((p) => p.absent >= 3).length,
          task: all.filter((p) => p.task).length,
        },
      };
    });
  }
  async snapshotAttendance(tx: Tx, r: AuthRequest, ids?: string[]) {
    const sid = r.actor.schoolId,
      today = schoolToday(),
      from = iso(new Date(dateOnly(today).getTime() - 29 * 86400000));
    return tx.$queryRaw<
      {
        studentId: string;
        absent: number;
        consecutive: number;
        rate: number | null;
      }[]
    >(Prisma.sql`WITH daily AS (
   SELECT DISTINCT ON(p."studentId",l.date) p."studentId",l.date,CASE WHEN EXISTS(SELECT 1 FROM "StudentExcuse" x WHERE x."schoolId"=p."schoolId" AND x."studentId"=p."studentId" AND x.status IN('APPROVED','ENDED') AND x."cancelledAt" IS NULL AND x."startDate"<=l.date AND x."endDate">=l.date AND (x."endedOn" IS NULL OR x."endedOn">l.date OR x."endedOn"=l.date AND x."endedOrdinal">l.ordinal) AND (cardinality(x.ordinals)=0 OR l.ordinal=ANY(x.ordinals))) THEN 'EXCUSED' ELSE p.attendance END AS attendance FROM "JournalParticipant" p JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId"
   WHERE p."schoolId"=${sid} AND NOT l.cancelled AND l.date BETWEEN ${from}::date AND ${today}::date ${ids ? Prisma.sql`AND p."studentId" IN (${Prisma.join((ids.length ? ids : ["00000000-0000-4000-8000-000000000000"]).map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.empty}
   ORDER BY p."studentId",l.date,l."startMinute",l.ordinal,l.id), seq AS(SELECT *,row_number() OVER(PARTITION BY "studentId" ORDER BY date DESC) AS n FROM daily)
   SELECT "studentId",count(*) FILTER(WHERE attendance='ABSENT')::int AS absent,COALESCE(min(n) FILTER(WHERE attendance<>'ABSENT')-1,count(*))::int AS consecutive,
   CASE WHEN count(*) FILTER(WHERE attendance<>'UNKNOWN')=0 THEN NULL ELSE round(100.0*count(*) FILTER(WHERE attendance IN('PRESENT','LATE'))/count(*) FILTER(WHERE attendance<>'UNKNOWN'),1)::float END AS rate
   FROM seq GROUP BY "studentId" LIMIT 10001`);
  }
  risks(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "attendance");
      this.require(c, "students");
      const setup = await this.filter(tx, r, q),
        stats = await this.snapshotAttendance(tx, r);
      cap(stats, 10000);
      const enrolled = await tx.classEnrollment.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId: {
            in: stats.filter((x) => x.absent >= 3).map((x) => x.studentId),
          },
          startDate: { lte: dateOnly(schoolToday()) },
          endDate: { gt: dateOnly(schoolToday()) },
          classId: {
            in: setup.classes
              .filter((cl) => !q.classId || cl.id === q.classId)
              .map((cl) => cl.id),
          },
        },
        select: {
          student: { select: { ...person, studentNo: true } },
          classId: true,
        },
        take: 10001,
      });
      cap(enrolled, 10000);
      const items = enrolled.map((e) => ({
        ...stats.find((s) => s.studentId === e.student.id)!,
        studentNo: e.student.studentNo,
        name: name(e.student),
        classId: e.classId,
        classCode: setup.classes.find((cl) => cl.id === e.classId)?.code ?? "—",
        homeroom:
          setup.classes.find((cl) => cl.id === e.classId)?.homeroom ?? "—",
      }));
      return {
        items: items.slice((q.page - 1) * 25, q.page * 25),
        total: items.length,
        page: q.page,
        hasNext: q.page * 25 < items.length,
        consecutive: items.filter((x) => x.consecutive >= 3).length,
      };
    });
  }
  teachers(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "grades", "grade");
      const setup = await this.filter(tx, r, q),
        sid = r.actor.schoolId;
      const rows = await tx.staffProfile.findMany({
        where: {
          schoolId: sid,
          kind: "TEACHER",
          ...(q.subjectId
            ? { subjects: { some: { subjectId: q.subjectId, active: true } } }
            : {}),
          ...(q.q
            ? {
                OR: [
                  { firstName: { contains: q.q, mode: "insensitive" } },
                  { lastName: { contains: q.q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        select: {
          ...person,
          employeeNo: true,
          employmentStatus: true,
          subjects: {
            where: { active: true },
            select: { subject: { select: { id: true, name: true } } },
          },
          homeroomClasses: {
            where: { active: true, academicYearId: setup.year?.id },
            select: { code: true },
          },
        },
        orderBy: [{ lastName: "asc" }, { id: "asc" }],
        take: 1001,
      });
      cap(rows);
      const today = schoolToday(),
        weekday = new Date(today + "T00:00:00Z").getUTCDay() || 7,
        from = iso(
          new Date(dateOnly(today).getTime() - (weekday - 1) * 86400000),
        ),
        to = iso(new Date(dateOnly(from).getTime() + 5 * 86400000));
      const load = setup.year
        ? await tx.$queryRaw<{ teacherId: string; load: number }[]>(
            Prisma.sql`${this.reports.lessonCte(r, new ReportQuery(), academic, { year: setup.year, from, to })} SELECT "teacherId",count(*)::int AS load FROM lessons WHERE NOT cancelled GROUP BY "teacherId"`,
          )
        : [];
      const progress = this.has(c, "grades", "grade")
        ? await this.journalIn(tx, r, {} as DeputyQuery)
        : null;
      const all = rows.map((p) => {
        const js = progress?.items.filter((x) => x.teacherId === p.id) ?? [],
          total = js.reduce((n, x) => n + x.total, 0),
          missing = js.reduce((n, x) => n + x.missing, 0);
        return {
          id: p.id,
          name: name(p),
          employeeNo: p.employeeNo,
          status: p.employmentStatus,
          subjects: p.subjects.map((x) => x.subject),
          homeroom: p.homeroomClasses.map((x) => x.code),
          load: load.find((x) => x.teacherId === p.id)?.load ?? 0,
          journal: total
            ? Math.round(((total - missing) / total) * 1000) / 10
            : null,
        };
      });
      const filtered = all.filter(
          (p) => !q.status || q.status === "ALL" || p.status === q.status,
        ),
        items = filtered.slice((q.page - 1) * 25, q.page * 25);
      return {
        items,
        total: filtered.length,
        page: q.page,
        hasNext: q.page * 25 < filtered.length,
        summary: {
          total: all.length,
          active: all.filter((p) => p.status === "ACTIVE").length,
          averageLoad: all.length
            ? Math.round(
                (all.reduce((n, p) => n + p.load, 0) / all.length) * 10,
              ) / 10
            : null,
          lowJournal: all.filter((p) => p.journal !== null && p.journal < 95)
            .length,
        },
      };
    });
  }
  contacts(r: AuthRequest, id: string) {
    return this.run(r, async (tx, c) => {
      this.require(c, "students");
      this.require(c, "parents");
      const day = dateOnly(schoolToday());
      if (
        !(await tx.classEnrollment.count({
          where: {
            schoolId: r.actor.schoolId,
            studentId: id,
            startDate: { lte: day },
            endDate: { gt: day },
            schoolClass: { academicYear: { status: "ACTIVE" } },
          },
        }))
      )
        throw new NotFoundException();
      const links = await tx.studentGuardian.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId: id,
          validFrom: { lte: new Date() },
          OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
          guardian: { active: true, deletedAt: null, mergedIntoId: null },
        },
        select: {
          relationship: true,
          guardian: { select: { ...person, phone: true } },
        },
        take: 11,
      });
      cap(links, 10);
      const fields = c.rights.grants.find(
        (g) => g.module === "parents",
      )!.fields;
      return {
        studentId: id,
        items: links.map((l) => ({
          name: name(l.guardian),
          relationship: l.relationship,
          phone:
            fields.guardianPhone === "HIDDEN"
              ? null
              : maskedPhone(l.guardian.phone),
        })),
      };
    });
  }
  async examsIn(tx: Tx, r: AuthRequest, q: DeputyQuery) {
    const from = q.date ?? schoolToday(),
      until = iso(new Date(dateOnly(from).getTime() + 7 * 86400000)),
      rows = await tx.exam.findMany({
        where: {
          schoolId: r.actor.schoolId,
          startsAt: {
            gte: new Date(from + "T00:00:00+05:00"),
            lt: new Date(until + "T00:00:00+05:00"),
          },
          status: { notIn: ["ARCHIVED", "CANCELLED"] },
        },
        select: {
          id: true,
          name: true,
          subjectId: true,
          startsAt: true,
          endsAt: true,
          roomId: true,
          status: true,
          version: true,
          settings: true,
          _count: { select: { participants: true } },
          scopes: { select: { name: true } },
        },
        orderBy: { startsAt: "asc" },
        take: 501,
      });
    cap(rows, 500);
    const subjects = await tx.subject.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: rows.map((e) => e.subjectId) },
        },
        select: { id: true, name: true },
      }),
      rooms = await tx.room.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: rows.flatMap((e) => (e.roomId ? [e.roomId] : [])) },
        },
        select: { id: true, name: true },
      }),
      graded = await tx.examAttempt.groupBy({
        by: ["examId", "studentId"],
        where: {
          schoolId: r.actor.schoolId,
          examId: { in: rows.map((e) => e.id) },
          state: "GRADED",
        },
      });
    const items = rows.map((e) => ({
      id: e.id,
      name: e.name,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      subject: subjects.find((s) => s.id === e.subjectId)?.name ?? "—",
      classes: e.scopes.map((s) => s.name),
      room: rooms.find((x) => x.id === e.roomId)?.name ?? null,
      status: e.status,
      graded: graded.filter((g) => g.examId === e.id).length,
      participants: e._count.participants,
      gradingDeadline:
        typeof (e.settings as any)?.gradingDeadline === "string"
          ? (e.settings as any).gradingDeadline
          : null,
      version: e.version,
    }));
    return {
      date: from,
      items,
      summary: {
        week: items.length,
        noRoom: items.filter((e) => !e.room).length,
        missingResults: items.filter(
          (e) =>
            e.status !== "DRAFT" &&
            e.endsAt < new Date() &&
            e.graded < e.participants,
        ).length,
      },
    };
  }
  exams(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "exams");
      return this.examsIn(tx, r, q);
    });
  }
  sessions(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx) => {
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
        items: rows.map((x) => ({
          ...x,
          current: x.id === r.sessionId,
          version: r.actor.securityVersion,
        })),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
      };
    });
  }
  revokeSession(r: AuthRequest, id: string, b: DeputySessionBody) {
    return this.journal.transaction(r, async (tx) => {
      await this.context(tx, r);
      if (id === r.sessionId || b.version !== r.actor.securityVersion)
        throw new ForbiddenException();
      const target = await tx.session.findFirst({
        where: { id, userId: r.actor.id, securityVersion: b.version },
        select: { id: true },
      });
      if (!target) throw new NotFoundException();
      await tx.session.delete({ where: { id } });
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "SESSION_REVOKED",
        entityId: id,
        after: { own: true },
        reason: "O‘rinbosar o‘z qurilmasidan chiqdi",
      });
      return { ok: true };
    });
  }
  recipients(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "grades");
      if (!q.teacherId) throw new NotFoundException();
      const t = await tx.staffProfile.findFirst({
        where: {
          id: q.teacherId,
          schoolId: r.actor.schoolId,
          kind: "TEACHER",
          active: true,
        },
        select: { id: true, userId: true },
      });
      if (!t) throw new NotFoundException();
      return {
        items: t.userId ? [{ id: t.id, staffId: t.id, userId: t.userId }] : [],
      };
    });
  }
  lessons(r: AuthRequest, q: DeputyQuery) {
    return this.run(r, async (tx, c) => {
      this.require(c, "grades", "grade");
      const setup = await this.filter(tx, r, q);
      if (!setup.year) return { items: [], total: 0 };
      const today = schoolToday(),
        month = q.month ?? today.slice(0, 7),
        from = month + "-01",
        end = iso(
          new Date(
            Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
          ),
        ),
        to = end < today ? end : today;
      const query = Object.assign(new ReportQuery(), {
        classId: q.classId,
        subjectId: q.subjectId,
        teacherId: q.teacherId,
      });
      const rows = await tx.$queryRaw<
        {
          id: string | null;
          date: string;
          ordinal: number;
          scope: string;
          subject: string;
          teacher: string;
          topic: string | null;
          completedAt: Date | null;
        }[]
      >(
        Prisma.sql`${this.reports.lessonCte(r, query, academic, { year: setup.year, from, to })} SELECT l.id,l.date::text AS date,l.ordinal,l."scopeName" AS scope,l."subjectName" AS subject,l."teacherName" AS teacher,l.topic,jc."completedAt" FROM lessons l LEFT JOIN "JournalCompletion" jc ON jc."schoolId"=${r.actor.schoolId} AND jc."lessonId"=l.id WHERE NOT l.cancelled ORDER BY l.date DESC,l.ordinal LIMIT 1001`,
      );
      cap(rows);
      return { items: rows, total: rows.length };
    });
  }
  async teachersExport(r: AuthRequest, q: DeputyQuery) {
    await this.run(r, async (_tx, c) => {
      const p = this.require(c, "reports");
      if (!p.export) throw new ForbiddenException();
    });
    const result = await this.teachers(r, { ...q, page: 1 });
    const items = [...result.items];
    for (let page = 2; items.length < result.total; page++) {
      if (page > 40) throw new SettingsError("Eksport hajmi oshdi.", 413);
      const part = await this.teachers(r, { ...q, page });
      if (part.total !== result.total || !part.items.length)
        throw new SettingsError(
          "Ro‘yxat yangilandi. Qayta eksport qiling.",
          409,
        );
      items.push(...part.items);
    }
    const bytes = await zipParts(
      workbookParts([
        {
          name: "O‘qituvchilar",
          xml: worksheet(
            [
              [
                "O‘qituvchi",
                "Fan",
                "Sinf rahbari",
                "Haftalik darslar",
                "Jurnal %",
                "Holat",
              ],
              ...items.map((t) => [
                t.name,
                t.subjects.map((s) => s.name).join(", "),
                t.homeroom.join(", "),
                String(t.load),
                t.journal == null ? "" : String(t.journal),
                t.status,
              ]),
            ],
            [30, 35, 20, 18, 15, 18],
            4 * 1024 * 1024,
          ),
        },
      ]),
    );
    await this.journal.transaction(r, async (tx) => {
      const c = await this.context(tx, r);
      if (!this.require(c, "reports").export) throw new ForbiddenException();
      this.require(c, "grades", "grade");
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "DEPUTY_TEACHERS_EXPORTED",
        entityId: r.actor.schoolId,
        after: { count: items.length, format: "XLSX" },
      });
    });
    return bytes;
  }
  home(r: AuthRequest) {
    return this.run(r, async (tx, c) => {
      const q = new DeputyQuery(),
        attendance = this.has(c, "attendance")
          ? await this.attendanceIn(tx, r, q)
          : null,
        journal = this.has(c, "grades", "grade")
          ? await this.journalIn(tx, r, q)
          : null,
        approvals = await this.approvalsIn(tx, r, c),
        sid = r.actor.schoolId,
        today = schoolToday();
      const substitutions = this.has(c, "attendance")
        ? await tx.teacherAbsence.findMany({
            where: {
              schoolId: sid,
              status: "ACTIVE",
              startDate: { lte: dateOnly(today) },
              endDate: { gte: dateOnly(today) },
            },
            select: {
              id: true,
              teacherId: true,
              reason: true,
              startDate: true,
              endDate: true,
              ordinals: true,
            },
            take: 101,
          })
        : [];
      cap(substitutions, 100);
      const teachers = await tx.staffProfile.findMany({
        where: {
          schoolId: sid,
          id: { in: substitutions.map((s) => s.teacherId) },
        },
        select: person,
      });
      const substitutionsDone = await tx.lessonSubstitution.findMany({
        where: {
          schoolId: sid,
          date: dateOnly(today),
          absenceId: { in: substitutions.map((a) => a.id) },
          status: { in: ["CONFIRMED", "COMPLETED"] },
          teacherResponse: "ACCEPTED",
        },
        select: { sourceId: true },
      });
      const missingByAbsence = new Map<string, number>();
      for (const a of substitutions) {
        const rows = await affectedLessons(tx, sid, {
          ...a,
          startDate: dateOnly(today),
          endDate: dateOnly(today),
        });
        missingByAbsence.set(
          a.id,
          rows.filter(
            (l) => !substitutionsDone.some((s) => s.sourceId === l.source.id),
          ).length,
        );
      }
      const exams = this.has(c, "exams")
        ? await tx.exam.findMany({
            where: {
              schoolId: sid,
              status: { in: ["PLANNED", "GRADING", "APPROVED", "PUBLISHED"] },
              startsAt: {
                gte: dateOnly(today),
                lt: new Date(dateOnly(today).getTime() + 7 * 86400000),
              },
            },
            select: { id: true, name: true, startsAt: true, subjectId: true },
            orderBy: { startsAt: "asc" },
            take: 21,
          })
        : [];
      cap(exams, 20);
      const subjects = await tx.subject.findMany({
        where: { schoolId: sid, id: { in: exams.map((e) => e.subjectId) } },
        select: { id: true, name: true },
      });
      return {
        today,
        replacementNeed: [...missingByAbsence.values()].reduce(
          (n, x) => n + x,
          0,
        ),
        attendance,
        journal: journal?.summary ?? null,
        approvals: { ...approvals, items: approvals.items.slice(0, 4) },
        absences: substitutions.map((s) => ({
          id: s.id,
          teacher: teachers.find((t) => t.id === s.teacherId)
            ? name(teachers.find((t) => t.id === s.teacherId)!)
            : "—",
          reason: s.reason,
          needed: missingByAbsence.get(s.id) ?? 0,
        })),
        exams: exams.map((e) => ({
          id: e.id,
          name: e.name,
          startsAt: e.startsAt,
          subject: subjects.find((s) => s.id === e.subjectId)?.name ?? "—",
        })),
      };
    });
  }
}
@Controller("deputy")
@Authenticated()
export class DeputyPortalController {
  constructor(readonly s: DeputyPortalService) {}
  @Get("meta") meta(@Req() r: AuthRequest) {
    return this.s.meta(r);
  }
  @Get("home") home(@Req() r: AuthRequest) {
    return this.s.home(r);
  }
  @Get("attendance") attendance(
    @Req() r: AuthRequest,
    @Query() q: DeputyQuery,
  ) {
    return this.s.attendance(r, q);
  }
  @Get("risks") risks(@Req() r: AuthRequest, @Query() q: DeputyQuery) {
    return this.s.risks(r, q);
  }
  @Get("journal") journal(@Req() r: AuthRequest, @Query() q: DeputyQuery) {
    return this.s.journalData(r, q);
  }
  @Get("approvals") approvals(@Req() r: AuthRequest) {
    return this.s.approvals(r);
  }
  @Get("history") history(@Req() r: AuthRequest) {
    return this.s.approvals(r, true);
  }
  @Get("students") students(@Req() r: AuthRequest, @Query() q: DeputyQuery) {
    return this.s.students(r, q);
  }
  @Get("students/:id/contacts") contacts(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.contacts(r, id);
  }
  @Get("exams") exams(@Req() r: AuthRequest, @Query() q: DeputyQuery) {
    return this.s.exams(r, q);
  }
  @Get("sessions") sessions(@Req() r: AuthRequest, @Query() q: DeputyQuery) {
    return this.s.sessions(r, q);
  }
  @Post("sessions/:id/revoke") revoke(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: DeputySessionBody,
  ) {
    return this.s.revokeSession(r, id, b);
  }
  @Get("teachers/recipients") recipients(
    @Req() r: AuthRequest,
    @Query() q: DeputyQuery,
  ) {
    return this.s.recipients(r, q);
  }
  @Get("journal/lessons") lessons(
    @Req() r: AuthRequest,
    @Query() q: DeputyQuery,
  ) {
    return this.s.lessons(r, q);
  }
  @Post("teachers/export") async exportTeachers(
    @Req() r: AuthRequest,
    @Body() q: DeputyQuery,
    @Res() res: Response,
  ) {
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="oqituvchilar-nazorati.xlsx"',
      );
    res.send(await this.s.teachersExport(r, q));
  }
  @Get("teachers") teachers(@Req() r: AuthRequest, @Query() q: DeputyQuery) {
    return this.s.teachers(r, q);
  }
}
