import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  Param,
  ParseUUIDPipe,
} from "@nestjs/common";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  MinLength,
  Min,
} from "class-validator";
import { Type } from "class-transformer";
import { Prisma } from "@prisma/client";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { JournalService } from "./journal";
import { SecurityCore, securityAccess } from "./security-core";
import { BulletinCore } from "./bulletin-core";
import { ReportsService } from "./reports";
import { ReportQuery } from "./reports-dto";
import { AttendanceService } from "./attendance";
import { TimetableService } from "./timetable";
import { DisciplineService } from "./discipline";
import { DisciplineQuery } from "./discipline-dto";
import { CommunicationsService } from "./communications";
import { CommunityQuery } from "./community-dto";
import { FinanceService } from "./finance";
import { FinanceQuery } from "./finance-dto";
import { ExamsService } from "./exams";
import { schoolToday, dateOnly } from "./student-rules";
import { sessionIdleMs } from "./security-policy";
import { receiptPdf } from "./finance-pdf";
import { audit } from "./audit";
import { digest, canonical } from "./crypto";
import { workbookParts, worksheet, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { SettingsError } from "./settings-rules";

class ParentQuery {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month?: string;
  @IsOptional()
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
class OwnRevoke {
  @IsInt() @Min(0) version!: number;
}
class ParentDocument extends ParentQuery {
  @IsIn([
    "grades",
    "receipt",
    "contract",
    "attendance",
    "schedule",
    "exams",
    "finance",
  ])
  kind!: string;
  @IsOptional() @IsUUID() id?: string;
  @IsString() @MaxLength(300) reason = "Shaxsiy hujjatni olish";
}
class ParentLinkBody {
  @IsUUID() requestKey!: string;
  @IsString() @MinLength(3) @MaxLength(150) childLabel!: string;
  @IsString() @MaxLength(300) note = "";
}
type Tx = Prisma.TransactionClient;
const stamp = (d: Date) => d.toISOString().slice(0, 10);
const name = (p: { firstName: string; lastName: string }) =>
  p.lastName + " " + p.firstName;
const bounded = (xs: unknown[], limit = 2000) => {
  if (xs.length > limit)
    throw new ForbiddenException("Davr hajmi katta. Qisqaroq davrni tanlang.");
};
@Injectable()
export class ParentPortalService {
  private readonly documents = new Set<string>();
  constructor(
    readonly journal: JournalService,
    readonly security: SecurityCore,
    readonly bulletin: BulletinCore,
    readonly reports: ReportsService,
    readonly attendance: AttendanceService,
    readonly timetable: TimetableService,
    readonly discipline: DisciplineService,
    readonly communications: CommunicationsService,
    readonly finance: FinanceService,
    readonly exams: ExamsService,
  ) {}
  async context(tx: Tx, r: AuthRequest, q: ParentQuery, required = true) {
    if (r.actor.role !== "PARENT") throw new ForbiddenException();
    await this.security.context(tx, r);
    await this.bulletin.context(tx, r);
    const now = new Date(),
      today = dateOnly(schoolToday()),
      sid = r.actor.schoolId;
    const links = await tx.studentGuardian.findMany({
      where: {
        schoolId: sid,
        cabinetAccess: true,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
        guardian: {
          schoolId: sid,
          userId: r.actor.id,
          active: true,
          cabinetBlocked: false,
          mergedIntoId: null,
          deletedAt: null,
        },
        student: { schoolId: sid, status: { in: ["ACTIVE", "PROBATION"] } },
      },
      select: {
        financialAccess: true,
        relationship: true,
        student: {
          select: {
            id: true,
            studentNo: true,
            firstName: true,
            lastName: true,
            enrollments: {
              where: {
                schoolId: sid,
                startDate: { lte: today },
                endDate: { gt: today },
              },
              select: {
                schoolClass: {
                  select: {
                    id: true,
                    code: true,
                    academicYearId: true,
                    homeroomTeacherId: true,
                  },
                },
              },
              orderBy: { startDate: "desc" },
              take: 2,
            },
          },
        },
      },
      take: 101,
    });
    bounded(links, 100);
    const rights = await securityAccess(tx, r.actor);
    const paymentPolicy = await tx.financePolicy.findUnique({
      where: { schoolId: sid },
      select: { parentPaymentsVisible: true },
    });
    const children = links.map((l) => ({
      id: l.student.id,
      name: name(l.student),
      studentNo: l.student.studentNo,
      relationship: l.relationship,
      confirmed: true,
      financialAccess:
        paymentPolicy?.parentPaymentsVisible !== false &&
        !!rights.grants.find(
          (g) =>
            g.module === "finance" && g.read && g.fields.debt === "VISIBLE",
        ),
      class: l.student.enrollments[0]?.schoolClass ?? null,
    }));
    const child = q.studentId
      ? children.find((s) => s.id === q.studentId)
      : children[0];
    if ((q.studentId || required) && !child)
      throw new NotFoundException(
        "Farzand bilan tasdiqlangan bog‘lanish topilmadi.",
      );
    return { children, child, rights };
  }
  async allow(tx: Tx, r: AuthRequest, q: ParentQuery, module: string) {
    const c = await this.context(tx, r, q);
    const g = c.rights.grants.find((g) => g.module === module);
    if (
      !g?.read ||
      (module === "grades" && g.fields.grade !== "VISIBLE") ||
      (module === "finance" && g.fields.debt !== "VISIBLE")
    )
      throw new ForbiddenException();
    return { ...c, child: c.child! };
  }
  meta(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, async (tx) => {
      const c = await this.context(tx, r, q, false);
      const cl = c.child?.class;
      const teacher = cl?.homeroomTeacherId
        ? await tx.staffProfile.findFirst({
            where: {
              id: cl.homeroomTeacherId,
              schoolId: r.actor.schoolId,
              active: true,
              employmentStatus: { in: ["ACTIVE", "PROBATION"] },
              startDate: { lte: dateOnly(schoolToday()) },
              OR: [
                { endDate: null },
                { endDate: { gte: dateOnly(schoolToday()) } },
              ],
            },
            select: { firstName: true, lastName: true },
          })
        : null;
      const terms = cl
        ? await tx.term.findMany({
            where: {
              schoolId: r.actor.schoolId,
              academicYearId: cl.academicYearId,
            },
            select: { id: true, name: true, startDate: true, endDate: true },
            orderBy: { startDate: "asc" },
          })
        : [];
      return {
        children: c.children.map((x) => ({
          ...x,
          class: x.class
            ? {
                id: x.class.id,
                code: x.class.code,
                academicYearId: x.class.academicYearId,
              }
            : null,
        })),
        childId: c.child?.id ?? null,
        homeroom: teacher ? name(teacher) : null,
        profile: await tx.guardian.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            userId: r.actor.id,
            active: true,
            deletedAt: null,
            mergedIntoId: null,
          },
          select: {
            firstName: true,
            lastName: true,
            middleName: true,
            phone: true,
          },
        }),
        terms,
        today: schoolToday(),
        permissions: Object.fromEntries(
          c.rights.grants.map((g) => [
            g.module,
            g.read &&
              (g.module !== "grades" || g.fields.grade === "VISIBLE") &&
              (g.module !== "finance" || !!c.child?.financialAccess),
          ]),
        ),
      };
    });
  }
  async gradesIn(tx: Tx, r: AuthRequest, q: ParentQuery) {
    const { child } = await this.allow(tx, r, q, "grades");
    return this.gradesFor(tx, r, child, q);
  }
  async gradesFor(tx: Tx, r: AuthRequest, child: {id:string; class:{academicYearId:string}|null}, q: ParentQuery) {
    if (!child.class)
      return { rows: [], marks: [], homework: [], average: null };
    const a = {
      academic: true,
      academicExport: false,
      finance: false,
      financeExport: false,
      staffId: null,
      studentIds: [child.id],
      detailIds: true,
    };
    const b = Object.assign(new ReportQuery(), {
      section: "grades",
      academicYearId: child.class.academicYearId,
      termId: q.termId,
    });
    const c = await this.reports.context(tx, r, a, b);
    const data = await this.reports.grades(tx, r, b, a, c, true);
    const lessonIds = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT l.id FROM "JournalLesson" l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=l."schoolId" WHERE l."schoolId"=${r.actor.schoolId} AND p."studentId"=${child.id}::uuid AND l."academicYearId"=${child.class.academicYearId}::uuid AND NOT l.cancelled AND l.date BETWEEN ${c.from}::date AND ${c.to < schoolToday() ? c.to : schoolToday()}::date ${q.termId ? Prisma.sql`AND l."termId"=${q.termId}::uuid` : Prisma.empty} ORDER BY l.date DESC,l.ordinal LIMIT 2001`,
    );
    bounded(lessonIds);
    const lessons = await tx.journalLesson.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: lessonIds.map((l) => l.id) },
        academicYearId: child.class.academicYearId,
        ...(q.termId ? { termId: q.termId } : {}),
        date: {
          gte: dateOnly(c.from),
          lte: dateOnly(c.to < schoolToday() ? c.to : schoolToday()),
        },
        cancelled: false,
      },
      select: {
        id: true,
        date: true,
        subjectId: true,
        subjectName: true,
        teacherName: true,
        ordinal: true,
        homework: true,
        topic: true,
      },
      orderBy: [{ date: "desc" }, { ordinal: "asc" }],
      take: 2001,
    });
    bounded(lessons);
    const participants = await tx.journalParticipant.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: child.id,
        lessonId: { in: lessons.map((l) => l.id) },
      },
      select: { lessonId: true },
    });
    const own = lessons.filter((l) =>
      participants.some((p) => p.lessonId === l.id),
    );
    const marks = await tx.journalMark.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: child.id,
        lessonId: { in: own.map((l) => l.id) },
        status: { not: "VOIDED" },
      },
      select: {
        id: true,
        lessonId: true,
        assessmentId: true,
        score: true,
        status: true,
        comment: true,
        visibleComment: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 2001,
    });
    bounded(marks);
    const assessments = await tx.journalAssessment.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: marks.map((m) => m.assessmentId) },
        lessonId: { in: own.map((l) => l.id) },
      },
      select: { id: true, kind: true, name: true },
      take: 2001,
    });
    bounded(assessments);
    const rows = data.tables[0]?.rows ?? [];
    const values = rows
      .map((x) =>
        Number(x.finalState === "Yakunlangan" ? x.final : x.dailyAverage),
      )
      .filter(
        (x, i) =>
          Number.isFinite(x) &&
          (rows[i].finalState === "Yakunlangan"
            ? rows[i].final
            : rows[i].dailyAverage) != null,
      );
    return {
      rows,
      average: values.length
        ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) /
          10
        : null,
      marks: marks.map((m) => ({
        ...own.find((l) => l.id === m.lessonId),
        id: m.id,
        score: m.score,
        status: m.status,
        kind: assessments.find((a) => a.id === m.assessmentId)?.kind ?? null,
        assessment:
          assessments.find((a) => a.id === m.assessmentId)?.name ?? null,
        comment: m.visibleComment ? m.comment : "",
      })),
      homework: own.filter((l) => l.homework),
    };
  }
  grades(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, (tx) => this.gradesIn(tx, r, q));
  }
  async attendanceDataIn(tx: Tx, r: AuthRequest, q: ParentQuery) {
    const { child } = await this.allow(tx, r, q, "attendance");
    return this.attendanceDataFor(tx, r, child, q);
  }
  async attendanceDataFor(tx: Tx, r: AuthRequest, child: {id:string}, q: ParentQuery) {
    const month = q.month ?? schoolToday().slice(0, 7);
    const from = dateOnly(month + "-01"),
      to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
    const enrollments = await tx.classEnrollment.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: child.id,
        startDate: { lt: to },
        endDate: { gt: from },
      },
      select: { classId: true },
      take: 11,
    });
    bounded(enrollments, 10);
    const rows: Awaited<ReturnType<AttendanceService["monthData"]>>["rows"] =
      [];
    for (const classId of new Set(enrollments.map((e) => e.classId))) {
      const d = await this.attendance.monthData(
        tx,
        r,
        { classId, month },
        child.id,
      );
      if (d.rows[0]) rows.push(d.rows[0]);
    }
    const days = [
      ...new Set(rows.flatMap((row) => row.days.map((d) => d.date))),
    ]
      .sort()
      .map(
        (date) =>
          rows
            .flatMap((row) => row.days)
            .find((d) => d.date === date && d.eligible) ??
          rows[0].days.find((d) => d.date === date)!,
      )
      .filter(Boolean);
    const known = days.filter(
        (d) => d.status !== "UNKNOWN" && !d.schoolDuty,
      ).length,
      present = days.filter((d) =>
        ["PRESENT", "LATE"].includes(d.status),
      ).length;
    const excuses = await tx.studentExcuse.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: child.id,
        startDate: { lt: to },
        endDate: { gte: from },
      },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        status: true,
        reason: true,
      },
      orderBy: { startDate: "desc" },
      take: 101,
    });
    bounded(excuses, 100);
    return {
      month,
      days:
        days.map((d) => ({
          date: d.date,
          status: d.status,
          eligible: d.eligible,
          late: d.late,
          lessons: d.lessons.map((l) => ({
            ordinal: l.ordinal,
            status: l.status,
            subject: l.subject,
          })),
        })) ?? [],
      rate: known ? Math.round((present / known) * 1000) / 10 : null,
      absent: days.filter((d) => d.status === "ABSENT").length,
      excused: days.filter((d) => d.status === "EXCUSED").length,
      late: days.filter((d) => d.late).length,
      excuses,
    };
  }
  attendanceData(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, (tx) => this.attendanceDataIn(tx, r, q));
  }
  async scheduleIn(tx: Tx, r: AuthRequest, q: ParentQuery) {
    const { child } = await this.allow(tx, r, q, "grades");
    return this.scheduleFor(tx, r, child, q);
  }
  async scheduleFor(tx: Tx, r: AuthRequest, child: {id:string}, q: ParentQuery) {
    const result = await this.timetable.mineIn(tx, r, {
      studentId: child.id,
      date: q.date ?? schoolToday(),
    });
    const lessons = await tx.journalLesson.findMany({
      where: {
        schoolId: r.actor.schoolId,
        sourceId: { in: result.items.map((i) => i.sourceId) },
        date: { in: result.items.map((i) => dateOnly(i.date)) },
        cancelled: false,
      },
      select: {
        id: true,
        sourceId: true,
        date: true,
        homework: true,
        topic: true,
      },
    });
    const marks = await tx.journalParticipant.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: child.id,
        lessonId: { in: lessons.map((l) => l.id) },
      },
      select: { lessonId: true, attendance: true },
    });
    return {
      ...result,
      items: result.items
        .map((i) => {
          const l = lessons.find(
            (l) => l.sourceId === i.sourceId && stamp(l.date) === i.date,
          );
          return {
            ...i,
            homework: l?.homework ?? "",
            topic: l?.topic ?? "",
            attendance:
              marks.find((m) => m.lessonId === l?.id)?.attendance ?? "UNKNOWN",
          };
        })
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.slot.startMinute - b.slot.startMinute ||
            a.slot.ordinal - b.slot.ordinal,
        ),
    };
  }
  schedule(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, (tx) => this.scheduleIn(tx, r, q));
  }
  disciplineData(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, async (tx) => {
      const { child } = await this.allow(tx, r, q, "points");
      const d = await this.discipline.listIn(
        tx,
        r,
        Object.assign(new DisciplineQuery(), {
          studentId: child.id,
          termId: q.termId,
          page: q.page,
        }),
      );
      return {
        summary: d.summary,
        config: { awards: d.config.awards },
        records: d.items.map((x) => ({
          id: x.id,
          code: x.code,
          criterionName: x.criterionName,
          teacherName: x.teacherName,
          lesson: x.lesson
            ? { subjectName: x.lesson.subjectName, ordinal: x.lesson.ordinal }
            : null,
          eventDate: x.eventDate,
          kind: x.kind,
          points: x.points,
          status: x.status,
          voidedAt: x.voidedAt,
          canAppeal: x.canAppeal,
          appealUntil: x.appealUntil,
          version: x.version,
          appeal: !!x.appeal,
          appealDocument: !!(x.appeal as any)?.documentId,
        })),
        page: d.page,
        pages: d.pages,
      };
    });
  }
  messages(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, async (tx) => {
      const { child } = await this.allow(tx, r, q, "bulletin");
      const d = await this.communications.inboxWithin(
        tx,
        r,
        Object.assign(new CommunityQuery(), { page: q.page }),
        false,
        child.id,
      );
      const receipts = await tx.communicationRecipient.findMany({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          id: { in: d.items.map((i: any) => i.receiptId) },
        },
        select: { id: true, communicationId: true, acknowledgedAt: true },
      });
      const posts = await tx.bulletinPost.findMany({
        where: {
          schoolId: r.actor.schoolId,
          currentId: { in: receipts.map((x) => x.communicationId) },
        },
        select: {
          currentId: true,
          requireAck: true,
          mandatory: true,
          eventAt: true,
        },
      });
      return {
        ...d,
        items: d.items.map((i: any) => {
          const receipt = receipts.find((x) => x.id === i.receiptId),
            post = posts.find((x) => x.currentId === receipt?.communicationId);
          return {
            ...i,
            requireAck: post?.requireAck ?? false,
            mandatory: post?.mandatory ?? false,
            eventAt: post?.eventAt ?? null,
            acknowledgedAt: receipt?.acknowledgedAt ?? null,
          };
        }),
        oneWay: true,
        telegramReady: false,
      };
    });
  }
  async financeDataIn(tx: Tx, r: AuthRequest, q: ParentQuery) {
    const { child } = await this.allow(tx, r, q, "finance");
    if (!child.financialAccess) throw new ForbiddenException();
    const d = await this.finance.parentPortalDetailsWithin(
      tx,
      r,
      child.id,
      Object.assign(new FinanceQuery(), { page: q.page }),
      await this.finance.access(tx, r),
    );
    const years = await tx.academicYear.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: d.contracts.map((c) => c.academicYearId) },
      },
      select: { id: true, name: true },
    });
    const funding = await tx.financeOperation.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: child.id,
        id: { in: d.funding.map((f) => f.id) },
      },
      select: { id: true, paidAt: true },
    });
    const periods = d.funding.length
      ? await tx.$queryRaw<{ fundingId: string; periods: string[] }[]>(
          Prisma.sql`SELECT a."fundingId",array_agg(DISTINCT to_char(i.period,'YYYY-MM')) AS periods FROM "FinanceAllocation" a JOIN "FinanceInvoice" i ON i.id=a."invoiceId" AND i."schoolId"=a."schoolId" AND i."studentId"=a."studentId" WHERE a."schoolId"=${r.actor.schoolId} AND a."studentId"=${child.id}::uuid AND a."fundingId" IN (${Prisma.join(d.funding.map((f) => Prisma.sql`${f.id}::uuid`))}) GROUP BY a."fundingId"`,
        )
      : [];
    return {
      ...d,
      funding: d.funding.map((f) => ({
        ...f,
        paidAt: funding.find((x) => x.id === f.id)?.paidAt ?? null,
        periods: periods.find((x) => x.fundingId === f.id)?.periods ?? [],
      })),
      contracts: d.contracts.map((c) => ({
        id: c.id,
        number: c.number,
        status: c.status,
        academicYear:
          years.find((y) => y.id === c.academicYearId)?.name ?? null,
        terms: c.terms
          ? { billMonths: c.terms.billMonths, dueDay: c.terms.dueDay }
          : null,
      })),
      invoices: d.invoices.filter((i) => i.status !== "DRAFT"),
    };
  }
  financeData(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, (tx) => this.financeDataIn(tx, r, q));
  }
  async examsDataIn(tx: Tx, r: AuthRequest, q: ParentQuery) {
    const { child } = await this.allow(tx, r, q, "exams");
    return this.examsDataFor(tx, r, child, q);
  }
  async examsDataFor(tx: Tx, r: AuthRequest, child: {id:string}, q: ParentQuery & {view?:"upcoming"|"results"}) {
    const a = await this.exams.core.access(tx, r);
    a.studentIds = [child.id];
    const rows = await tx.exam.findMany({
      where: {
        ...(q.view==="upcoming"?{endsAt:{gte:new Date()}}:q.view==="results"?{OR:[
          {status:"PUBLISHED"},{endsAt:{lt:new Date()},attempts:{some:{schoolId:r.actor.schoolId,studentId:child.id,state:"GRADED"}}},
        ]}:{}),
        AND: [
          this.exams.core.where(r, a),
          {
            participants: {
              some: { schoolId: r.actor.schoolId, studentId: child.id },
            },
          },
        ],
      },
      orderBy: { startsAt: "desc" },
      skip: (q.page - 1) * 25,
      take: 26,
    });
    const rooms = await tx.room.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: rows.flatMap((e) => (e.roomId ? [e.roomId] : [])) },
      },
      select: { id: true, name: true },
    });
    const items = [];
    for (const e of rows.slice(0, 25)) {
      const visibility = (e.settings as any)?.visibility;
      let results: unknown[] = [];
      if (visibility === "IMMEDIATE")
        results = (await this.exams.resultRows(tx, e, undefined, [child.id]))
          .filter((x) => x.studentId === child.id && x.state === "GRADED")
          .map((x) => ({ percent: x.percent, state: x.state }));
      else if (visibility !== "HIDDEN") {
        const p = await tx.examDecision.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            examId: e.id,
            kind: "PUBLISHED",
          },
          orderBy: { revision: "desc" },
          select: { snapshot: true },
        });
        results = Array.isArray(p?.snapshot)
          ? (p.snapshot as any[])
              .filter((x) => x.studentId === child.id)
              .map((x) => ({ percent: x.percent, state: x.state }))
          : [];
      }
      if(q.view==="results"&&!results.length)continue;
      items.push({
        id: e.id,
        name: e.name,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        status: e.status,
        kind: e.kind,
        ...(q.view?{mode:e.mode}:{}),
        room: rooms.find((room) => room.id === e.roomId)?.name ?? null,
        results,
      });
    }
    return { items, page: q.page, hasNext: rows.length > 25 };
  }
  examsData(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, (tx) => this.examsDataIn(tx, r, q));
  }
  securityData(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, async (tx) => {
      const { child } = await this.context(tx, r, q);
      return this.studentViews(tx,r,child!.id,q.page);
    });
  }
  async studentViews(tx:Tx,r:AuthRequest,studentId:string,page:number){
      const actors = await tx.user.findMany({
        where: {
          schoolId: r.actor.schoolId,
          role: { in: ["DIRECTOR", "ASSISTANT", "TEACHER", "ACCOUNTANT"] },
        },
        select: { id: true },
        take: 5001,
      });
      bounded(actors, 5000);
      const views = await tx.auditEvent.findMany({
        where: {
          actorId: { in: actors.map((a) => a.id) },
          action: { in: ["SECURITY_PRIVATE_VIEW", "STUDENT_DATA_VIEWED"] },
          OR: [
            { entityId: studentId },
            { after: { path: ["studentIds"], array_contains: [studentId] } },
          ],
        },
        select: { actorRole: true, createdAt: true, action: true },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * 25,
        take: 26,
      });
      const counts = await tx.auditEvent.groupBy({
        by: ["actorRole"],
        where: {
          actorId: { in: actors.map((a) => a.id) },
          action: { in: ["SECURITY_PRIVATE_VIEW", "STUDENT_DATA_VIEWED"] },
          createdAt: { gte: new Date(Date.now() - 30 * 86400000) },
          OR: [
            { entityId: studentId },
            { after: { path: ["studentIds"], array_contains: [studentId] } },
          ],
        },
        _count: true,
      });
      return {
        counts: counts.map((c) => ({
          actorRole: c.actorRole,
          count: c._count,
        })),
        views: views.slice(0, 25),
        page: page,
        hasNext: views.length > 25,
      };
  }
  sessions(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, async (tx) => {
      await this.context(tx, r, q, false);
      const idle = await sessionIdleMs(tx, r.actor),
        now = new Date();
      const where = {
        userId: r.actor.id,
        securityVersion: r.actor.securityVersion,
        expiresAt: { gt: now },
        lastSeenAt: { gt: new Date(now.getTime() - idle) },
      };
      const rows = await tx.session.findMany({
        where,
        select: {
          id: true,
          device: true,
          ipMasked: true,
          lastSeenAt: true,
          createdAt: true,
        },
        orderBy: [{ lastSeenAt: "desc" }, { id: "asc" }],
        skip: (q.page - 1) * 25,
        take: 26,
      });
      return {
        items: rows.slice(0, 25).map((x) => ({
          id: x.id,
          device: x.device,
          ip: x.ipMasked,
          current: x.id === r.sessionId,
          lastSeenAt: x.lastSeenAt,
          createdAt: x.createdAt,
          version: r.actor.securityVersion,
        })),
        page: q.page,
        hasNext: rows.length > 25,
      };
    });
  }
  revoke(r: AuthRequest, id: string, b: OwnRevoke) {
    return this.journal.transaction(r, async (tx) => {
      await this.context(tx, r, new ParentQuery(), false);
      if (id === r.sessionId || b.version !== r.actor.securityVersion)
        throw new ForbiddenException();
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
  linkRequest(r: AuthRequest, b: ParentLinkBody) {
    return this.journal.transaction(r, async (tx) => {
      await this.context(tx, r, new ParentQuery(), false);
      if (b.childLabel.trim().length < 3)
        throw new SettingsError("Farzandning ismini kiriting.", 400);
      const g = await tx.guardian.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          deletedAt: null,
          mergedIntoId: null,
        },
        select: { id: true },
      });
      if (!g) throw new NotFoundException();
      const requestHash = digest(
          canonical({ childLabel: b.childLabel.trim(), note: b.note.trim() }),
        ),
        old = await tx.auditEvent.findFirst({
          where: {
            actorId: r.actor.id,
            entityId: b.requestKey,
            action: "PARENT_CHILD_LINK_REQUESTED",
          },
          select: { after: true },
        });
      if (old) {
        if ((old.after as any)?.requestHash !== requestHash)
          throw new SettingsError("So‘rov mazmuni o‘zgargan.", 409);
        return { ok: true };
      }
      if (
        (await tx.auditEvent.count({
          where: {
            actorId: r.actor.id,
            action: "PARENT_CHILD_LINK_REQUESTED",
            createdAt: { gte: new Date(Date.now() - 86400000) },
          },
        })) >= 3
      )
        throw new SettingsError(
          "Kuniga 3 tagacha so‘rov yuborish mumkin.",
          429,
        );
      await tx.parentActivity.create({
        data: {
          schoolId: r.actor.schoolId,
          guardianId: g.id,
          actorName: r.actor.name,
          action:
            "Farzand ulash so‘rovi: " +
            b.childLabel.trim() +
            (b.note.trim() ? " · " + b.note.trim() : ""),
        },
      });
      await this.journal.record(
        tx,
        r,
        "PARENT_CHILD_LINK_REQUESTED",
        b.requestKey,
        {
          guardianId: g.id,
          requestHash,
          childLabel: b.childLabel.trim(),
          note: b.note.trim(),
        },
      );
      return { ok: true };
    });
  }
  readAll(r: AuthRequest, q: ParentQuery) {
    return this.journal.transaction(r, async (tx) => {
      const { child } = await this.allow(tx, r, q, "bulletin");
      let marked = 0,
        hasNext = false;
      for (let pass = 0; pass < 8; pass++) {
        const d = await this.communications.inboxWithin(
          tx,
          r,
          Object.assign(new CommunityQuery(), { page: 1 }),
          true,
          child.id,
        );
        const items = d.items as { receiptId: string; readAt: Date | null }[];
        for (const item of items) {
          await this.communications.readIn(tx, r, item.receiptId, true);
          await this.journal.record(
            tx,
            r,
            "BULLETIN_RECEIPT_READ",
            item.receiptId,
            { kind: "READ", studentId: child.id },
          );
          marked++;
        }
        hasNext = d.hasNext;
        if (!hasNext) break;
      }
      return { marked, hasNext };
    });
  }
  logins(r: AuthRequest, q: ParentQuery) {
    return this.journal.read(r, async (tx) => {
      await this.context(tx, r, q, false);
      const rows = await tx.auditEvent.findMany({
        where: {
          actorId: r.actor.id,
          action: {
            in: ["LOGIN", "LOGIN_DENIED", "RECOVERY_LOGIN", "MFA_ENABLED"],
          },
        },
        select: { id: true, createdAt: true, action: true, after: true },
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * 25,
        take: 26,
      });
      const devices = await tx.securityAuditMeta.findMany({
        where: {
          schoolId: r.actor.schoolId,
          auditId: { in: rows.map((row) => row.id) },
        },
        select: { auditId: true, device: true },
      });
      return {
        items: rows.slice(0, 25).map((row) => ({
          createdAt: row.createdAt,
          device:
            devices.find((d) => d.auditId === row.id)?.device ||
            (typeof (row.after as any)?.device === "string"
              ? (row.after as any).device
              : "Noma’lum qurilma"),
          result: row.action === "LOGIN_DENIED" ? "DENIED" : "SUCCESS",
        })),
        hasNext: rows.length > 25,
      };
    });
  }
  logoutAll(r: AuthRequest) {
    // Own account changes use the actor lock; academic budget normalization
    // cannot run after the current session has intentionally been deleted.
    return this.journal.transaction(
      r,
      async (tx) => {
        await this.context(tx, r, new ParentQuery(), false);
        const devices = await tx.securityDevice.findMany({
          where: {
            schoolId: r.actor.schoolId,
            userId: r.actor.id,
            revokedAt: null,
          },
          select: { id: true },
          take: 101,
        });
        bounded(devices, 100);
        if (devices.length)
          await tx.securityDevice.updateMany({
            where: {
              schoolId: r.actor.schoolId,
              userId: r.actor.id,
              id: { in: devices.map((d) => d.id) },
            },
            data: { revokedAt: new Date() },
          });
        for (const device of devices)
          await this.journal.record(
            tx,
            r,
            "SECURITY_DEVICE_REVOKED",
            device.id,
            {
              method: "OWN_LOGOUT_ALL",
            },
          );
        // Validate device audits while the authenticated session is still live.
        // Session deletion and these device revocations commit atomically.
        if (devices.length)
          await tx.$executeRaw`SET CONSTRAINTS security_audit IMMEDIATE`;
        const count = await tx.session.count({ where: { userId: r.actor.id } });
        await this.journal.record(tx, r, "OWN_SESSIONS_REVOKED", r.actor.id, {
          count,
        });
        await tx.session.deleteMany({ where: { userId: r.actor.id } });
        await tx.challenge.deleteMany({ where: { userId: r.actor.id } });
        return { ok: true };
      },
      true,
    );
  }
  async document(r: AuthRequest, b: ParentDocument) {
    if (this.documents.has(r.actor.id) || this.documents.size >= 2)
      throw new ForbiddenException("Bir vaqtda bitta hujjat tayyorlanadi.");
    this.documents.add(r.actor.id);
    try {
      return await this.journal.transaction(r, async (tx) => {
        const { child } = await this.allow(
          tx,
          r,
          b,
          b.kind === "grades" || b.kind === "schedule"
            ? "grades"
            : b.kind === "attendance"
              ? "attendance"
              : b.kind === "exams"
                ? "exams"
                : "finance",
        );
        if (
          ["receipt", "contract", "finance"].includes(b.kind) &&
          !child.financialAccess
        )
          throw new ForbiddenException();
        if (["receipt", "contract"].includes(b.kind) && !b.id)
          throw new NotFoundException();
        const school = await tx.school.findUniqueOrThrow({
          where: { id: r.actor.schoolId },
          select: { name: true },
        });
        const lines = [school.name, child.name + " · " + child.studentNo];
        let sheet: string[][] | null = null;
        if (b.kind === "attendance") {
          const d = await this.attendanceDataIn(tx, r, b);
          sheet = [
            ["Sana", "Holat", "Darslar"],
            ...d.days.map((day) => [
              day.date,
              day.status,
              day.lessons
                .map((l) => l.ordinal + "-dars " + l.subject + ": " + l.status)
                .join("; "),
            ]),
          ];
        } else if (b.kind === "schedule") {
          const d = await this.scheduleIn(tx, r, b);
          lines.push(
            "Dars jadvali va uy vazifalari",
            ...d.items.map((l) =>
              [
                l.date,
                l.slot.ordinal + "-dars",
                l.subject,
                l.teacher,
                l.room,
                l.cancelled ? "Bekor qilingan" : "",
                l.topic,
                l.homework,
              ]
                .filter(Boolean)
                .join(" · "),
            ),
          );
        } else if (b.kind === "exams") {
          const d = await this.examsDataIn(tx, r, b);
          lines.push(
            "Imtihonlar",
            ...d.items.map((e) =>
              [
                e.name,
                e.startsAt.toLocaleString("uz-UZ", {
                  timeZone: "Asia/Tashkent",
                }),
                e.room ?? "",
                e.results
                  .map((r: any) => (r.percent === null ? "—" : r.percent + "%"))
                  .join(", "),
              ].join(" · "),
            ),
          );
        } else if (b.kind === "finance") {
          const d = await this.financeDataIn(tx, r, b);
          lines.push(
            "To‘lovlar tarixi",
            ...d.funding.map((f) =>
              [
                f.date,
                f.receiptNumber ?? "",
                f.amount + " so‘m",
                f.method ?? "",
                f.reversed ? "Bekor qilingan" : "",
                f.periods.join(", "),
              ].join(" · "),
            ),
          );
        } else if (b.kind === "grades") {
          const d = await this.gradesIn(tx, r, b);
          lines.push(
            "Choraklik qaydnoma",
            ...d.rows.map((x) =>
              [x.subject, x.term, x.dailyAverage, x.finalState, x.final]
                .map((v) => v ?? "—")
                .join(" · "),
            ),
          );
        } else if (b.kind === "receipt") {
          const state = await this.finance.fundingState(tx, r, b.id ?? "");
          if (
            state.root.studentId !== child.id ||
            state.root.kind !== "PAYMENT"
          )
            throw new NotFoundException();
          lines.push(
            "To‘lov kvitansiyasi",
            state.root.receiptNumber ?? "",
            stamp(state.root.paidAt),
            state.original.toFixed(2) + " so‘m",
            (
              {
                CASH: "Naqd",
                BANK: "Bank o‘tkazmasi",
                TERMINAL: "Terminal",
              } as Record<string, string>
            )[state.root.method ?? ""] ?? "—",
            "Qaytarilgan summa: " + state.returned.toFixed(2) + " so‘m",
            state.reversed
              ? "Bekor qilingan"
              : state.returned.eq(state.original)
                ? "To‘liq qaytarilgan"
                : state.returned.gt(0)
                  ? "Qisman qaytarilgan"
                  : "Qayd etilgan",
            "Ichki kvitansiya fiskal chek o‘rnini bosmaydi.",
          );
        } else {
          const c = await tx.financeContract.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              studentId: child.id,
              id: b.id,
            },
          });
          if (!c || !b.id) throw new NotFoundException();
          const v = await tx.financeContractVersion.findFirst({
            where: { schoolId: r.actor.schoolId, contractId: c.id },
            orderBy: { revision: "desc" },
          });
          lines.push(
            "Shartnoma · tizimdagi nusxa",
            c.number,
            c.status,
            "To‘lov oylari: " + (v?.billMonths.join(", ") ?? "—"),
            "To‘lov kuni: " + (v?.dueDay ?? "—"),
          );
        }
        lines.push("Tuzilgan sana: " + schoolToday());
        const bytes = sheet
          ? zipParts(
              workbookParts([
                {
                  name: "Davomat",
                  xml: worksheet(
                    [[school.name, child.name], ...sheet],
                    [16, 20, 85],
                  ),
                },
              ]),
            )
          : await receiptPdf(lines);
        if (["attendance", "schedule", "exams", "finance"].includes(b.kind))
          await this.journal.record(
            tx,
            r,
            "PARENT_DOCUMENT_EXPORTED",
            child.id,
            {
              kind: b.kind,
              count: sheet ? sheet.length - 1 : Math.max(1, lines.length - 3),
            },
            undefined,
            b.reason,
          );
        await audit(tx, {
          actorId: r.actor.id,
          actorName: r.actor.name,
          actorRole: r.actor.role,
          action: "PARENT_PERSONAL_DOCUMENT",
          entityId: child.id,
          after: { kind: b.kind, id: b.id ?? null },
          reason: b.reason,
        });
        return bytes;
      });
    } finally {
      this.documents.delete(r.actor.id);
    }
  }
}
@Controller("parent-portal")
@Authenticated()
export class ParentPortalController {
  constructor(readonly service: ParentPortalService) {}
  @Get("meta") meta(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.meta(r, q);
  }
  @Get("grades") grades(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.grades(r, q);
  }
  @Get("attendance") attendance(
    @Req() r: AuthRequest,
    @Query() q: ParentQuery,
  ) {
    return this.service.attendanceData(r, q);
  }
  @Get("schedule") schedule(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.schedule(r, q);
  }
  @Get("discipline") discipline(
    @Req() r: AuthRequest,
    @Query() q: ParentQuery,
  ) {
    return this.service.disciplineData(r, q);
  }
  @Get("messages") messages(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.messages(r, q);
  }
  @Get("finance") finance(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.financeData(r, q);
  }
  @Get("exams") exams(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.examsData(r, q);
  }
  @Get("security/sessions") sessions(
    @Req() r: AuthRequest,
    @Query() q: ParentQuery,
  ) {
    return this.service.sessions(r, q);
  }
  @Post("security/sessions/:id/revoke") revoke(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: OwnRevoke,
  ) {
    return this.service.revoke(r, id, b);
  }
  @Get("security") security(@Req() r: AuthRequest, @Query() q: ParentQuery) {
    return this.service.securityData(r, q);
  }
  @Post("profile/link-request") linkRequest(
    @Req() r: AuthRequest,
    @Body() b: ParentLinkBody,
  ) {
    return this.service.linkRequest(r, b);
  }
  @Post("messages/read-all") readAll(
    @Req() r: AuthRequest,
    @Body() b: ParentQuery,
  ) {
    return this.service.readAll(r, b);
  }
  @Get("security/logins") logins(
    @Req() r: AuthRequest,
    @Query() q: ParentQuery,
  ) {
    return this.service.logins(r, q);
  }
  @Post("security/logout-all") async logoutAll(
    @Req() r: AuthRequest,
    @Body() b: ParentQuery,
    @Res() res: Response,
  ) {
    await this.service.logoutAll(r);
    // No private payload remains to project after the session is revoked.
    res.status(201).json({ ok: true });
  }
  @Post(":documentKind/export") exportOther(
    @Req() r: AuthRequest,
    @Param("documentKind") kind: string,
    @Body() b: ParentDocument,
    @Res() res: Response,
  ) {
    if (
      !["grades", "schedule", "attendance", "exams", "finance"].includes(
        kind,
      ) ||
      b.kind !== kind
    )
      throw new ForbiddenException();
    return this.send(r, b, res);
  }
  @Post("grades/export") gradesPdf(
    @Req() r: AuthRequest,
    @Body() b: ParentDocument,
    @Res() res: Response,
  ) {
    if (b.kind !== "grades") throw new ForbiddenException();
    return this.send(r, b, res);
  }
  @Post("receipt") receipt(
    @Req() r: AuthRequest,
    @Body() b: ParentDocument,
    @Res() res: Response,
  ) {
    if (b.kind !== "receipt") throw new ForbiddenException();
    return this.send(r, b, res);
  }
  @Post("contract") contract(
    @Req() r: AuthRequest,
    @Body() b: ParentDocument,
    @Res() res: Response,
  ) {
    if (b.kind !== "contract") throw new ForbiddenException();
    return this.send(r, b, res);
  }
  async send(r: AuthRequest, b: ParentDocument, res: Response) {
    const bytes = await this.service.document(r, b);
    res
      .set({
        "Content-Type": b.kind === "attendance" ? XLSX_MIME : "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition":
          'attachment; filename="parent-document.' +
          (b.kind === "attendance" ? "xlsx" : "pdf") +
          '"',
      })
      .send(bytes);
  }
}
