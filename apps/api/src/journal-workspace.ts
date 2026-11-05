import {approvedExcuses,excuseCovers} from './excuse-coverage';
import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Response } from "express";
import { IsUUID, IsOptional, Matches } from "class-validator";
import { Authenticated, AuthRequest } from "./security";
import { JournalService } from "./journal";
import { JournalQuery, SchoolJournalPolicyBody } from "./journal-dto";
import {
  defaultJournalSettings,
  globalJournalPolicy,
  journalSettings,
} from "./journal-policy";
import { JournalError, stamp } from "./journal-rules";
import { schoolToday, dateOnly } from "./student-rules";
import { termLocked } from "./settings-rules";
import { workbookParts, worksheet, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
type Tx = Prisma.TransactionClient;
class ClassJournalBody {
  @IsUUID() termId!: string;
  @IsUUID() classId!: string;
}
class ClassSubjectBody extends ClassJournalBody {
  @IsUUID() subjectId!: string;
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month?: string;
}
@Injectable()
export class JournalWorkspaceService {
  constructor(private journal: JournalService) {}
  async manager(tx: Tx, r: AuthRequest) {
    if (r.actor.role === "DIRECTOR") return;
    if (
      r.actor.role !== "ASSISTANT" ||
      !(await tx.staffProfile.count({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          employmentStatus: "ACTIVE",
          staffType: { in: ["OIBDO", "MMIBDO"] },
          startDate: { lte: dateOnly(schoolToday()) },
          OR: [
            { endDate: null },
            { endDate: { gte: dateOnly(schoolToday()) } },
          ],
        },
      }))
    )
      throw new ForbiddenException();
  }
  config(r: AuthRequest, q: JournalQuery) {
    return this.journal.read(r, async (tx) => {
      await this.manager(tx, r);
      const sid = r.actor.schoolId;
      const years = await tx.academicYear.findMany({
          where: { schoolId: sid },
          orderBy: { startDate: "desc" },
          take: 100,
          select: { id: true, name: true, status: true },
        }),
        yearId =
          q.academicYearId ||
          years.find((y) => y.status === "ACTIVE")?.id ||
          years[0]?.id;
      if (q.academicYearId && !years.some((y) => y.id === q.academicYearId))
        throw new NotFoundException();
      const terms = yearId
        ? await tx.term.findMany({
            where: { schoolId: sid, academicYearId: yearId },
            orderBy: { order: "asc" },
            select: {
              id: true,
              name: true,
              startDate: true,
              endDate: true,
              status: true,
            },
          })
        : [];
      const items = yearId
        ? await tx.gradingPolicy.findMany({
            where: { schoolId: sid, academicYearId: yearId, subjectId: null },
            orderBy: [
              { effectiveFrom: "desc" },
              { createdAt: "desc" },
              { id: "desc" },
            ],
            take: 100,
          })
        : [];
      const initial = yearId
        ? !(await tx.journalMark.count({
            where: {
              schoolId: sid,
              lessonId: {
                in: (
                  await tx.journalLesson.findMany({
                    where: { schoolId: sid, academicYearId: yearId },
                    select: { id: true },
                  })
                ).map((l) => l.id),
              },
            },
          })) &&
          !(await tx.gradingPolicy.count({
            where: { schoolId: sid, academicYearId: yearId },
          }))
        : false;
      return {
        years,
        yearId,
        terms,
        items,
        initial,
        defaults: { ...defaultJournalSettings, minimumCount: 5 },
        serverDate: schoolToday(),
      };
    });
  }
  savePolicy(r: AuthRequest, b: SchoolJournalPolicyBody) {
    return this.journal.transaction(r, async (tx) => {
      await this.manager(tx, r);
      const sid = r.actor.schoolId,
        t = await this.journal.term(tx, r, b.termId);
      if (
        t.academicYearId !== b.academicYearId ||
        ["CLOSED", "ARCHIVED"].includes(t.academicYear.status) ||
        termLocked(
          t,
          await tx.journalTermState.findUnique({ where: { termId: t.id } }),
          schoolToday(),
        )
      )
        throw new JournalError("JOURNAL_POLICY_DATE", 400);
      if (
        b.passingScore !== 56 ||
        b.currentWeight + b.controlWeight + b.finalWeight !== 100 ||
        new Set(b.types.map((x) => x.code)).size !== b.types.length ||
        ["CURRENT", "CONTROL", "FINAL"].some(
          (k) => !b.types.some((x) => x.group === k),
        )
      )
        throw new JournalError("JOURNAL_POLICY", 400);
      const existing = await tx.gradingPolicy.findFirst({
        where: {
          schoolId: sid,
          academicYearId: b.academicYearId,
          subjectId: null,
          effectiveFrom: t.startDate,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if ((existing?.id || null) !== (b.baseId || null))
        throw new JournalError("JOURNAL_STALE");
      if (
        stamp(t.startDate) <= schoolToday() &&
        ((await tx.gradingPolicy.count({
          where: { schoolId: sid, academicYearId: b.academicYearId },
        })) ||
          (await tx.journalMark.count({
            where: {
              schoolId: sid,
              lessonId: {
                in: (
                  await tx.journalLesson.findMany({
                    where: { schoolId: sid, academicYearId: b.academicYearId },
                    select: { id: true },
                  })
                ).map((l) => l.id),
              },
            },
          })))
      )
        throw new JournalError("JOURNAL_POLICY_DATE", 400);
      const {
        currentWeight,
        controlWeight,
        finalWeight,
        passingScore,
        correctionDays,
        notifyParents,
        blockAbsent,
        types,
      } = b;
      const settings = {
        currentWeight,
        controlWeight,
        finalWeight,
        passingScore,
        correctionDays,
        notifyParents,
        blockAbsent,
        types,
      };
      const row = await tx.gradingPolicy.create({
        data: {
          schoolId: sid,
          academicYearId: b.academicYearId,
          effectiveFrom: t.startDate,
          minimumCount: b.minimumCount,
          rounding: "INTEGER",
          annualPrecision: "ROUNDED",
          retake: "LAST",
          settings: JSON.parse(JSON.stringify(settings)),
          createdById: r.actor.id,
          createdAt: new Date(
            Math.max(Date.now(), (existing?.createdAt.getTime() ?? 0) + 1),
          ),
        },
      });
      await this.journal.record(
        tx,
        r,
        "GRADING_POLICY_CREATED",
        row.id,
        row,
        existing || undefined,
        b.reason,
      );
      return row;
    });
  }
  classes(r: AuthRequest, q: JournalQuery) {
    return this.journal.read(r, async (tx) => {
      const a = await this.journal.access(tx, r),
        t = await this.journal.term(tx, r, q.termId);
      return {
        items: await tx.schoolClass.findMany({
          where: {
            schoolId: r.actor.schoolId,
            academicYearId: t.academicYearId,
            ...(a.staffId ? { homeroomTeacherId: a.staffId } : {}),
          },
          orderBy: [{ grade: "asc" }, { label: "asc" }],
          select: { id: true, code: true },
          take: 501,
        }),
      };
    });
  }
  async classScope(tx: Tx, r: AuthRequest, b: ClassJournalBody) {
    const a = await this.journal.access(tx, r),
      term = await this.journal.term(tx, r, b.termId),
      c = await tx.schoolClass.findFirst({
        where: {
          id: b.classId,
          schoolId: r.actor.schoolId,
          academicYearId: term.academicYearId,
          ...(a.staffId ? { homeroomTeacherId: a.staffId } : {}),
        },
        select: {
          id: true,
          code: true,
          homeroomTeacher: { select: { firstName: true, lastName: true } },
        },
      });
    if (!c) throw new NotFoundException();
    const enrolled = await tx.classEnrollment.findMany({
      where: {
        schoolId: r.actor.schoolId,
        classId: c.id,
        startDate: { lte: term.endDate },
        endDate: { gt: term.startDate },
        NOT: { startDate: { equals: tx.classEnrollment.fields.endDate } },
      },
      select: { studentId: true },
      take: 501,
    });
    if (enrolled.length > 500) throw new JournalError("JOURNAL_LIMIT", 413);
    const students = await tx.student.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: enrolled.map((e) => e.studentId) },
      },
      select: { id: true, firstName: true, lastName: true, studentNo: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    });
    return { a, term, c, students };
  }
  async classData(tx: Tx, r: AuthRequest, b: ClassJournalBody) {
    const { a, term, c, students } = await this.classScope(tx, r, b),
      sid = r.actor.schoolId,
      ids = students.map((p) => p.id);
    const plans = await tx.classTeachingPlan.findMany({
      where: {
        schoolId: sid,
        classId: c.id,
        startDate: { lte: term.endDate },
        endDate: { gt: term.startDate },
      },
      select: { subjectId: true },
      take: 1001,
    });
    const requirements = await tx.teachingRequirement.findMany({
      where: { schoolId: sid, classId: c.id },
      select: { subjectId: true },
      take: 1001,
    });
    const relevant = await tx.$queryRaw<
      { id: string }[]
    >`SELECT DISTINCT l.id FROM "JournalLesson" l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=l."schoolId" WHERE l."schoolId"=${sid} AND l."termId"=${term.id}::uuid AND p."classId"=${c.id}::uuid AND NOT l.cancelled LIMIT 10001`;
    const lessons = await tx.journalLesson.findMany({
      where: {
        schoolId: sid,
        termId: term.id,
        id: { in: relevant.map((l) => l.id) },
        cancelled: false,
      },
      select: { id: true, subjectId: true, date: true, ordinal:true, startMinute: true },
      take: 10001,
    });
    if (
      lessons.length > 10000 ||
      plans.length > 1000 ||
      requirements.length > 1000
    )
      throw new JournalError("JOURNAL_LIMIT", 413);
    const parts = await tx.journalParticipant.findMany({
      where: {
        schoolId: sid,
        classId: c.id,
        studentId: { in: ids },
        lessonId: { in: lessons.map((l) => l.id) },
      },
      select: { lessonId: true, studentId: true, attendance: true },
      take: 50001,
    });
    if (parts.length > 50000) throw new JournalError("JOURNAL_LIMIT", 413);
    const subjectIds = [
      ...new Set(
        [
          ...plans,
          ...requirements,
          ...lessons.filter((l) => parts.some((p) => p.lessonId === l.id)),
        ].map((x) => x.subjectId),
      ),
    ];
    const subjects = await tx.subject.findMany({
      where: { schoolId: sid, id: { in: subjectIds } },
      select: { id: true, name: true, graded: true },
      orderBy: { name: "asc" },
    });
    const state = await tx.journalTermState.findUnique({
        where: { termId: term.id },
      }),
      rows = state?.closedAt
        ? (
            state.results as unknown as Awaited<
              ReturnType<JournalService["resultRows"]>
            >
          ).filter((x) => ids.includes(x.studentId))
        : await this.journal.resultRows(tx, r, term.id, ids);
    const seals = await tx.attendanceSeal.findMany({
      where: { schoolId: sid, lessonId: { in: lessons.map((l) => l.id) } },
      select: { lessonId: true, finalizedAt: true },
    });
    const schoolDuties=await tx.studentExcuse.findMany({where:{schoolId:sid,...approvedExcuses,reason:'COMPETITION',studentId:{in:ids},startDate:{lte:term.endDate},endDate:{gte:term.startDate}}});
    const observed = parts.filter(
      (p) =>
        p.attendance !== "UNKNOWN" && !schoolDuties.some(e=>{const l=lessons.find(l=>l.id===p.lessonId);return l&&e.studentId===p.studentId&&excuseCovers(e,l.date,l.ordinal);}) &&
        (!seals.some((s) => s.lessonId === p.lessonId) ||
          seals.some((s) => s.lessonId === p.lessonId && s.finalizedAt)),
    );
    const scores = students.map((p) => {
      const results = subjects.map((s) => {
        const x = rows.find(
          (x) => x.studentId === p.id && x.subjectId === s.id,
        );
        return {
          subjectId: s.id,
          value: s.graded ? (x?.value ?? null) : null,
          status: x?.status || "NO_DATA",
        };
      });
      const values = results.flatMap((x) =>
        x.value === null ? [] : [x.value],
      );
      const average = values.length
        ? Math.round((values.reduce((v, x) => v + x, 0) / values.length) * 10) /
          10
        : null;
      const attendance = observed.filter((x) => x.studentId === p.id);
      return {
        ...p,
        results,
        average,
        attendance: attendance.length
          ? Math.round(
              (attendance.filter((x) =>
                ["PRESENT", "LATE"].includes(x.attendance),
              ).length /
                attendance.length) *
                100,
            )
          : null,
      };
    });
    const ranked = [...scores].sort(
      (x, y) =>
        (y.average ?? -1) - (x.average ?? -1) || x.id.localeCompare(y.id),
    );
    return {
      schoolClass: c,
      term,
      subjects,
      students: scores.map((p) => ({
        ...p,
        rank:
          p.average === null
            ? null
            : ranked.findIndex((x) => x.id === p.id) + 1,
      })),
      readonly: true,
      access: a,
    };
  }
  sheet(r: AuthRequest, b: ClassJournalBody) {
    return this.journal.read(r, (tx) => this.classData(tx, r, b));
  }
  subject(r: AuthRequest, b: ClassSubjectBody) {
    return this.journal.read(r, async (tx) => {
      const { a, term, students } = await this.classScope(tx, r, b),
        sid = r.actor.schoolId,
        ids = students.map((p) => p.id);
      if (
        !(await tx.subject.count({ where: { id: b.subjectId, schoolId: sid } }))
      )
        throw new NotFoundException();
      let monthWindow = Prisma.empty;
      if (b.month) {
        const first = dateOnly(b.month + '-01'), last = new Date(first);
        last.setUTCMonth(last.getUTCMonth() + 1);
        last.setUTCDate(0);
        const from = new Date(Math.max(first.getTime(), term.startDate.getTime())),
          to = new Date(Math.min(last.getTime(), term.endDate.getTime()));
        if (from > to) throw new JournalError('JOURNAL_LIMIT', 400);
        monthWindow = Prisma.sql`AND l.date >= ${from} AND l.date <= ${to}`;
      }
      const relevant = await tx.$queryRaw<
        { id: string }[]
      >`SELECT l.id FROM "JournalLesson" l WHERE l."schoolId"=${sid} AND l."termId"=${term.id}::uuid AND l."subjectId"=${b.subjectId}::uuid AND NOT l.cancelled ${monthWindow} AND EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."lessonId"=l.id AND p."schoolId"=l."schoolId" AND p."classId"=${b.classId}::uuid) ORDER BY l.date DESC,l.ordinal DESC,l.id LIMIT ${b.month ? 301 : 11}`;
      if (relevant.length > 300) throw new JournalError('JOURNAL_LIMIT', 413);
      const lessons = await tx.journalLesson.findMany({
        where: { schoolId: sid, id: { in: relevant.map((l) => l.id) } },
        orderBy: [{ date: "desc" }, { ordinal: "desc" }],
      });
      const allowed = await tx.journalParticipant.findMany({
        where: {
          schoolId: sid,
          classId: b.classId,
          studentId: { in: ids },
          lessonId: { in: lessons.map((l) => l.id) },
        },
      });
      const marks = await tx.journalMark.findMany({
        where: {
          schoolId: sid,
          lessonId: { in: lessons.map((l) => l.id) },
          studentId: { in: ids },
        },
        take: 50001,
      });
      if (marks.length > 50000) throw new JournalError("JOURNAL_LIMIT", 413);
      const state = await tx.journalTermState.findUnique({
          where: { termId: term.id },
        }),
        results = state?.closedAt
          ? (
              state.results as unknown as Awaited<
                ReturnType<JournalService["resultRows"]>
              >
            ).filter(
              (x) => ids.includes(x.studentId) && x.subjectId === b.subjectId,
            )
          : await this.journal.resultRows(tx, r, term.id, ids, b.subjectId);
      const columns = lessons.reverse().map((l) => ({
        key: l.id,
        id: l.id,
        sourceId: l.sourceId,
        date: stamp(l.date),
        ordinal: l.ordinal,
        startMinute: l.startMinute,
        endMinute: l.endMinute,
        teacherName: l.teacherName,
        topic: l.topic,
        homework: l.homework,
        cancelled: false,
        quickEditable: false,
        reasonRequired: false,
        correctionReasonRequired: false,
      }));
      return {
        term,
        columns,
        students: students.map((p) => ({
          ...p,
          eligibleKeys: columns
            .filter((c) =>
              allowed.some((x) => x.lessonId === c.id && x.studentId === p.id),
            )
            .map((c) => c.key),
        })),
        assessments: await tx.journalAssessment.findMany({
          where: { schoolId: sid, lessonId: { in: lessons.map((l) => l.id) } },
        }),
        marks: marks
          .map((m) => ({
            ...m,
            comment: m.visibleComment ? m.comment : "",
            authorId: "",
          }))
          .filter((m) =>
            allowed.some(
              (p) => p.lessonId === m.lessonId && p.studentId === m.studentId,
            ),
          ),
        averages: results.map((x) => ({
          ...x,
          components: x.components ?? null,
        })),
        attendance: allowed,
        total: students.length,
        page: 1,
        hasNext: false,
        access: { ...a, correct: false },
        serverNow: new Date().toISOString(),
        readonly: true,
      };
    });
  }
  async export(r: AuthRequest, b: ClassJournalBody, res: Response) {
    const data = await this.journal.read(r, async (tx) => {
      const d = await this.classData(tx, r, b);
      if (!d.access.export) throw new ForbiddenException();
      await this.journal.record(tx, r, "JOURNAL_EXPORTED", d.schoolClass.id, {
        termId: b.termId,
        type: "CLASS",
        count: d.students.length,
      });
      return d;
    });
    const rows = [
      [
        "O‘quvchi",
        ...data.subjects.map((s) => s.name),
        "O‘rtacha",
        "Davomat %",
        "O‘rin",
      ],
      ...data.students.map((p) => [
        p.lastName + " " + p.firstName,
        ...p.results.map((x) => x.value ?? "—"),
        p.average ?? "—",
        p.attendance ?? "—",
        p.rank ?? "—",
      ]),
    ];
    const bytes = await zipParts(
      workbookParts([
        {
          name: "Sinf jurnali",
          xml: worksheet(
            rows.map((row) => row.map(String)),
            [30, ...data.subjects.map(() => 18), 14, 14, 10],
          ),
        },
      ]),
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", XLSX_MIME);
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="sinf-jurnali.xlsx"',
    );
    res.send(bytes);
  }
}
@Controller("journal-workspace")
@Authenticated()
export class JournalWorkspaceController {
  constructor(private s: JournalWorkspaceService) {}
  @Get("policy") config(@Req() r: AuthRequest, @Query() q: JournalQuery) {
    return this.s.config(r, q);
  }
  @Post("policy") policy(
    @Req() r: AuthRequest,
    @Body() b: SchoolJournalPolicyBody,
  ) {
    return this.s.savePolicy(r, b);
  }
  @Get("classes") classes(@Req() r: AuthRequest, @Query() q: JournalQuery) {
    return this.s.classes(r, q);
  }
  @Post("class") sheet(@Req() r: AuthRequest, @Body() b: ClassJournalBody) {
    return this.s.sheet(r, b);
  }
  @Post("class-subject") subject(
    @Req() r: AuthRequest,
    @Body() b: ClassSubjectBody,
  ) {
    return this.s.subject(r, b);
  }
  @Post("class/export") export(
    @Req() r: AuthRequest,
    @Body() b: ClassJournalBody,
    @Res() res: Response,
  ) {
    return this.s.export(r, b, res);
  }
}
