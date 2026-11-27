import { allowedOperationalPage } from "./operational-page-permissions";
import { notifyExam } from "./exam-notice";
import { effectiveDay } from "./schedule-effective";
import { nextDate, dateOnly } from "./student-rules";
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, Exam } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuthRequest } from "./security";
import {
  ExamCore,
  ExamTx,
  ExamAccess,
  examJson,
  examSummary,
} from "./exam-core";
import {
  ExamBody,
  ExamQuery,
  ExamReason,
  ExamVersion,
  VariantBody,
} from "./exam-dto";
import {
  examFail,
  examStamp,
  ExamQuestionSnapshot,
  shuffle,
  publicQuestions,
} from "./exam-rules";
import { schoolNow } from "./journal-rules";
const summary = (e: Exam) =>
  Object.fromEntries(
    Object.keys(examSummary).map((k) => [k, e[k as keyof Exam]]),
  );
export type ExamResultRow = {
  studentId: string;
  studentName: string;
  studentNo: string;
  classId: string;
  classCode: string;
  scopeId: string;
  attemptId: string | null;
  number: number | null;
  state: string;
  rawScore: number | null;
  percent: number | null;
  latestAttemptId: string | null;
  latestNumber: number | null;
  latestState: string | null;
  latestRawScore: number | null;
};
@Injectable()
export class ExamsService {
  constructor(readonly core: ExamCore) {}
  async save(r: AuthRequest, b: ExamBody, id?: string) {
    this.core.admin(r);
    return this.core.journal.transaction(r, async (tx) => {
      const existing = id
        ? await this.core.exam(tx, r, id, await this.core.access(tx, r))
        : await tx.exam.findUnique({
            where: {
              schoolId_requestKey: {
                schoolId: r.actor.schoolId,
                requestKey: b.requestKey,
              },
            },
          });
      if (!id && existing)
        examFail("Bu so‘rov avval saqlangan. Ro‘yxatni yangilang.");
      if (existing) {
        this.core.version(existing, b.version ?? -1);
        if (existing.status !== "DRAFT")
          examFail(
            "Rejalashtirilgan imtihon nusxasi o‘zgarmaydi. Zarur bo‘lsa bekor qilib yangi imtihon yarating.",
          );
        if (b.requestKey !== existing.requestKey)
          examFail("So‘rov kaliti o‘zgarmasligi kerak.", 400);
      }
      const start = new Date(b.startsAt),
        end = new Date(b.endsAt),
        date = new Date(examStamp(start));
      if (
        examStamp(start) !== examStamp(end) ||
        start >= end ||
        (end.getTime() - start.getTime()) / 60000 < b.duration ||
        end.getTime() - start.getTime() > 12 * 3600000
      )
        examFail(
          "Imtihon bitta maktab kunida bo‘lsin; vaqt oralig‘i davomiylikdan kam bo‘lmasin.",
          400,
        );
      const term = await tx.term.findFirst({
        where: {
          id: b.termId,
          schoolId: r.actor.schoolId,
          academicYearId: b.academicYearId,
          status: { not: "CLOSED" },
          academicYear: { status: { notIn: ["CLOSED", "ARCHIVED"] } },
        },
      });
      if (
        !term ||
        date < term.startDate ||
        date > term.endDate ||
        !(await tx.subject.count({
          where: { id: b.subjectId, schoolId: r.actor.schoolId, active: true },
        }))
      )
        examFail("Fan, chorak va imtihon sanasi mos emas.", 400);
      if (
        b.roomId &&
        !(await tx.room.count({
          where: { id: b.roomId, schoolId: r.actor.schoolId, active: true },
        }))
      )
        throw new NotFoundException();
      if (
        b.invigilatorId &&
        !(await tx.staffProfile.count({
          where: {
            id: b.invigilatorId,
            schoolId: r.actor.schoolId,
            active: true,
            startDate: { lte: date },
            OR: [{ endDate: null }, { endDate: { gte: date } }],
          },
        }))
      )
        throw new NotFoundException();
      if (new Set(b.scopes.map((s) => s.sourceId)).size !== b.scopes.length)
        examFail("Bir xil sinf yoki guruh takrorlangan.", 400);
      const scopeData = [];
      for (const row of b.scopes) {
        const source = await this.core.scope(tx, r, row.sourceId, {
          subjectId: b.subjectId,
          academicYearId: b.academicYearId,
          startsAt: start,
        });
        await this.core.teacher(tx, r, source.teacherId, b.subjectId, date);
        if (b.countInJournal && !row.journalLessonId)
          examFail(
            "Jurnalga hisoblanadigan har bir sinf/guruh uchun tegishli darsni tanlang.",
            400,
          );
        if (
          row.journalLessonId &&
          !(await tx.journalLesson.count({
            where: {
              id: row.journalLessonId,
              schoolId: r.actor.schoolId,
              scopeId: row.sourceId,
              subjectId: b.subjectId,
              termId: b.termId,
              academicYearId: b.academicYearId,
              cancelled: false,
            },
          }))
        )
          examFail("Jurnal darsi fan, chorak va qamrovga mos emas.", 400);
        scopeData.push({
          schoolId: r.actor.schoolId,
          sourceId: source.sourceId,
          mode: source.mode,
          name: source.name,
          teacherId: source.teacherId,
          journalLessonId: b.countInJournal ? row.journalLessonId : null,
        });
      }
      const data = {
        name: b.name,
        kind: b.kind,
        mode: b.mode,
        academicYearId: b.academicYearId,
        termId: b.termId,
        subjectId: b.subjectId,
        startsAt: start,
        endsAt: end,
        duration: b.duration,
        roomId: b.roomId || null,
        invigilatorId: b.invigilatorId || null,
        passingPercent: b.passingPercent,
        maximumAttempts: b.maximumAttempts,
        retakeRule: b.retakeRule,
        countInJournal: b.countInJournal,
        assessmentKind: b.assessmentKind,
        conflictReason: b.conflictReason,
      };
      if (
        existing &&
        existing.subjectId !== b.subjectId &&
        (await tx.examVariant.count({ where: { examId: existing.id } }))
      )
        examFail("Avval qoralamadagi savol variantlarini olib tashlang.");
      const exam = existing
        ? await tx.exam.update({
            where: { id: existing.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.exam.create({
            data: {
              ...data,
              schoolId: r.actor.schoolId,
              requestKey: b.requestKey,
              createdById: r.actor.id,
            },
          });
      if (existing)
        await tx.examScope.deleteMany({
          where: { schoolId: r.actor.schoolId, examId: exam.id },
        });
      await tx.examScope.createMany({
        data: scopeData.map((s) => ({ ...s, examId: exam.id })),
      });
      await this.core.record(
        tx,
        r,
        existing ? "EXAM_UPDATED" : "EXAM_CREATED",
        exam.id,
        {
          name: exam.name,
          version: exam.version,
          scopeCount: scopeData.length,
          mode: exam.mode,
        },
        existing ? { version: existing.version } : undefined,
        b.reason,
      );
      return { id: exam.id, version: exam.version };
    });
  }
  async variant(r: AuthRequest, id: string, b: VariantBody) {
    this.core.admin(r);
    return this.core.journal.transaction(r, async (tx) => {
      const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
      this.core.version(e, b.version);
      await this.core.openPeriod(tx, e);
      if (e.status !== "DRAFT")
        examFail("Variant faqat qoralamada yaratiladi.");
      if ((await tx.examVariant.count({ where: { examId: id } })) >= 20)
        examFail("Eng ko‘pi 20 ta variant yaratish mumkin.", 400);
      const rows = await tx.examQuestion.findMany({
        where: {
          schoolId: r.actor.schoolId,
          subjectId: e.subjectId,
          active: true,
          status: "APPROVED",
          ...(b.questionIds.length
            ? { id: { in: b.questionIds } }
            : {
                ...(b.grade ? { grade: b.grade } : {}),
                ...(b.difficulty ? { difficulty: b.difficulty } : {}),
                ...(b.topic ? { topic: b.topic } : {}),
              }),
        },
        orderBy: { id: "asc" },
        take: 5001,
      });
      if (b.questionIds.length && rows.length !== b.questionIds.length)
        throw new NotFoundException();
      if (!b.questionIds.length && (!b.count || rows.length < b.count))
        examFail("Tanlangan mezonlar bo‘yicha savollar yetarli emas.", 400);
      if (rows.length > 5000)
        examFail("Mavzu yoki sinf bo‘yicha tanlovni toraytiring.", 400);
      const picked = b.questionIds.length
          ? b.questionIds.map((qid) => rows.find((q) => q.id === qid)!)
          : shuffle(rows).slice(0, b.count),
        questions = picked.map((q) => ({
          id: q.id,
          text: q.text,
          kind: q.kind,
          options: q.options,
          answer: q.answer,
          answerData: q.answerData,
          image: q.image,
          explanation: q.explanation,
          maxPoints: q.maxPoints,
          version: q.version,
        }));
      if (!questions.length) examFail("Kamida bitta savol tanlang.", 400);
      const saved = await tx.examVariant.create({
        data: {
          schoolId: r.actor.schoolId,
          examId: id,
          name: b.name,
          questions: examJson(questions),
          maxPoints: questions.reduce((n, q) => n + q.maxPoints, 0),
        },
      });
      await tx.exam.update({
        where: { id },
        data: { version: { increment: 1 } },
      });
      await this.core.record(tx, r, "EXAM_VARIANT_SAVED", id, {
        variantId: saved.id,
        questionCount: questions.length,
      });
      return { id: saved.id, version: e.version + 1 };
    });
  }
  async deleteVariant(
    r: AuthRequest,
    id: string,
    variantId: string,
    b: ExamReason,
  ) {
    this.core.admin(r);
    return this.core.journal.transaction(r, async (tx) => {
      const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
      this.core.version(e, b.version);
      await this.core.openPeriod(tx, e);
      if (e.status !== "DRAFT")
        examFail("Variant faqat qoralamada olib tashlanadi.");
      if (
        !(
          await tx.examVariant.deleteMany({
            where: { id: variantId, examId: id, schoolId: r.actor.schoolId },
          })
        ).count
      )
        throw new NotFoundException();
      await tx.exam.update({
        where: { id },
        data: { version: { increment: 1 } },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_VARIANT_DELETED",
        id,
        { variantId },
        undefined,
        b.reason,
      );
      return { version: e.version + 1 };
    });
  }
  async preparation(tx: ExamTx, r: AuthRequest, e: Exam) {
    await this.core.openPeriod(tx, e);
    const scopes = await tx.examScope.findMany({
        where: { schoolId: r.actor.schoolId, examId: e.id },
      }),
      variants = await tx.examVariant.findMany({
        where: { schoolId: r.actor.schoolId, examId: e.id },
        select: { id: true, maxPoints: true },
      });
    if (!scopes.length || !variants.length)
      examFail("Sinf/guruh va kamida bitta savol varianti kerak.", 400);
    const roster = await this.core.roster(tx, r, e, scopes),
      students = roster.map((p) => p.studentId),
      teacherIds = [
        ...new Set([
          ...scopes.map((s) => s.teacherId),
          ...(e.invigilatorId ? [e.invigilatorId] : []),
        ]),
      ];
    if (e.roomId) {
      const room = await tx.room.findFirst({
        where: { id: e.roomId, schoolId: r.actor.schoolId, active: true },
      });
      if (!room || room.capacity < roster.length)
        examFail("Xona sig‘imi imtihon qatnashchilariga yetmaydi.", 400);
    }
    if (
      e.invigilatorId &&
      !(await tx.staffProfile.count({
        where: {
          id: e.invigilatorId,
          schoolId: r.actor.schoolId,
          active: true,
        },
      }))
    )
      examFail("Nazoratchi faol emas.", 400);
    const overlap = await tx.exam.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        id: { not: e.id },
        status: { notIn: ["DRAFT", "CANCELLED"] },
        startsAt: { lt: e.endsAt },
        endsAt: { gt: e.startsAt },
        OR: [
          ...(e.roomId ? [{ roomId: e.roomId }] : []),
          { invigilatorId: { in: teacherIds } },
          { scopes: { some: { teacherId: { in: teacherIds } } } },
          { participants: { some: { studentId: { in: students } } } },
        ],
      },
      select: { name: true },
    });
    if (
      await this.core.retakeConflict(
        tx,
        r,
        e.startsAt,
        e.endsAt,
        students,
        teacherIds,
        e.roomId,
        e.id,
      )
    )
      examFail(
        "Qayta topshirish vaqti bilan o‘quvchi, mas’ul yoki xona to‘qnashuvi bor.",
      );
    if (overlap)
      examFail(
        "Boshqa imtihon bilan o‘quvchi, mas’ul yoki xona to‘qnashuvi bor: " +
          overlap.name,
      );
    const start = schoolNow(e.startsAt),
      end = schoolNow(e.endsAt),
      date = new Date(start.date);
    const classIds = new Set(roster.map((p) => p.classId));
    const lessons = (
      await effectiveDay(tx, r.actor.schoolId, start.date)
    ).filter(
      (o) =>
        !o.cancelled &&
        o.startMinute < end.minute &&
        o.endMinute > start.minute &&
        (o.roomId === e.roomId ||
          teacherIds.includes(o.teacherId) ||
          o.classes.some((c) => classIds.has(c.id))),
    ).length;
    return {
      scopes,
      variants,
      roster,
      warnings: lessons
        ? [
            lessons +
              " ta odatiy dars bilan vaqt ustma-ust tushadi. Darslar avtomatik bekor qilinmaydi; mas’ullar bilan kelishib, sabab yozing.",
          ]
        : [],
    };
  }
  async preview(r: AuthRequest, id: string, b: ExamVersion) {
    this.core.admin(r);
    return this.core.journal.read(r, async (tx) => {
      const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
      this.core.version(e, b.version);
      const p = await this.preparation(tx, r, e);
      return {
        students: p.roster.length,
        variants: p.variants.length,
        warnings: p.warnings,
      };
    });
  }
  async plan(r: AuthRequest, id: string, b: ExamReason) {
    this.core.admin(r);
    return this.core.journal.transaction(r, (tx) => this.planIn(tx, r, id, b));
  }
  async planIn(tx: ExamTx, r: AuthRequest, id: string, b: ExamReason) {
    if (r.technicalAdmin || !(await this.core.access(tx, r)).manage)
      throw new (require("@nestjs/common").ForbiddenException)();
    const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
    this.core.version(e, b.version);
    await this.core.openPeriod(tx, e);
    if (e.status !== "DRAFT" || e.startsAt <= new Date())
      examFail("Kelajak sanali qoralamani rejalashtirish mumkin.");
    const p = await this.preparation(tx, r, e);
    if (p.warnings.length && e.conflictReason.trim().length < 5)
      examFail(p.warnings[0]);
    const shuffled = shuffle(p.roster),
      data = shuffled.map((s, i) => ({
        ...s,
        variantId: p.variants[i % p.variants.length].id,
      }));
    // One bounded JSON parameter avoids tens of thousands of ORM bind
    // parameters. All foreign keys and deferred audit guards still run.
    const inserted = await tx.$executeRaw`
                INSERT INTO "ExamParticipant" (id,"schoolId","examId","scopeId","studentId","classId","classCode","studentName","studentNo","variantId")
                SELECT gen_random_uuid(),${r.actor.schoolId},${id}::uuid,x."scopeId",x."studentId",x."classId",x."classCode",x."studentName",x."studentNo",x."variantId"
                FROM jsonb_to_recordset(${JSON.stringify(data)}::jsonb)
                AS x("scopeId" uuid,"studentId" uuid,"classId" uuid,"classCode" text,"studentName" text,"studentNo" text,"variantId" uuid)`;
    if (inserted !== data.length)
      examFail("Qatnashchilar ro‘yxati to‘liq saqlanmadi.");
    await tx.exam.update({
      where: { id },
      data: { status: "PLANNED", version: { increment: 1 } },
    });
    await this.core.record(
      tx,
      r,
      "EXAM_PLANNED",
      id,
      {
        students: data.length,
        variants: p.variants.length,
        warnings: p.warnings,
      },
      undefined,
      b.reason,
    );
    if ((e.settings as any)?.purpose) await notifyExam(tx, r, e, this.core);
    return { version: e.version + 1 };
  }
  async list(r: AuthRequest, q: ExamQuery) {
    return this.core.journal.read(r, async (tx) => {
      const access = await this.core.access(tx, r),
        where: Prisma.ExamWhereInput = {
          AND: [
            this.core.where(r, access),
            ...(q.status ? [{ status: q.status }] : []),
            ...(q.mode ? [{ mode: q.mode }] : []),
            ...(q.q
              ? [{ name: { contains: q.q, mode: "insensitive" as const } }]
              : []),
          ],
          ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}),
          ...(q.termId ? { termId: q.termId } : {}),
          ...(q.subjectId ? { subjectId: q.subjectId } : {}),
        };
      const items = await tx.exam.findMany({
          where,
          select: {
            ...examSummary,
            _count: {
              select: {
                participants: access.manage
                  ? true
                  : {
                      where: {
                        schoolId: r.actor.schoolId,
                        scope: {
                          teacherId:
                            access.staffId ||
                            "00000000-0000-4000-8000-000000000000",
                        },
                      },
                    },
                variants: true,
              },
            },
          },
          orderBy: [{ startsAt: "desc" }, { id: "desc" }],
          skip: (q.page - 1) * 25,
          take: 25,
        }),
        total = await tx.exam.count({ where });
      return {
        items: items.map((e) =>
          access.manage || access.staffId
            ? e
            : {
                id: e.id,
                name: e.name,
                kind: e.kind,
                mode: e.mode,
                startsAt: e.startsAt,
                endsAt: e.endsAt,
                duration: e.duration,
                status: e.status,
              },
        ),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        manage: access.manage,
        role: r.actor.role,
      };
    });
  }
  async resultRows(tx: ExamTx, e: Exam, scopeIds?: string[], studentIds?:string[]) {
    const participants = await tx.examParticipant.findMany({
      where: {
        schoolId: e.schoolId,
        examId: e.id,
        ...(scopeIds ? { scopeId: { in: scopeIds } } : {}),
        ...(studentIds ? {studentId:{in:studentIds}} : {}),
      },
      orderBy: [
        { classCode: "asc" },
        { studentName: "asc" },
        { studentId: "asc" },
      ],
      take: 5001,
    });
    if (participants.length > 5000)
      examFail("Natijalar chegaradan oshdi.", 400);
    const attempts = await tx.examAttempt.findMany({
      where: {
        schoolId: e.schoolId,
        examId: e.id,
        studentId: { in: participants.map((p) => p.studentId) },
      },
      orderBy: { number: "asc" },
      take: 25001,
    });
    if (attempts.length > 25000) examFail("Urinishlar chegaradan oshdi.", 400);
    const byStudent = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = byStudent.get(attempt.studentId) || [];
      list.push(attempt);
      byStudent.set(attempt.studentId, list);
    }
    const rows: ExamResultRow[] = [];
    for (const p of participants) {
      const all = byStudent.get(p.studentId) || [],
        graded = all.filter((a) => a.state === "GRADED"),
        selected =
          e.retakeRule === "BEST"
            ? [...graded].sort(
                (a, b) =>
                  (b.percent ?? -1) - (a.percent ?? -1) || b.number - a.number,
              )[0]
            : graded.at(-1),
        last = all.at(-1),
        pending = all.some((a) => !["GRADED", "ABSENT"].includes(a.state));
      rows.push({
        studentId: p.studentId,
        studentName: p.studentName,
        studentNo: p.studentNo,
        classId: p.classId,
        classCode: p.classCode,
        scopeId: p.scopeId,
        attemptId: selected?.id || last?.id || null,
        number: selected?.number || last?.number || null,
        state: pending
          ? "PENDING"
          : selected
            ? "GRADED"
            : last?.state || "NOT_STARTED",
        rawScore: selected?.rawScore ?? null,
        percent: selected?.percent ?? null,
        latestAttemptId: last?.id || null,
        latestNumber: last?.number || null,
        latestState: last?.state || null,
        latestRawScore: last?.state === "GRADED" ? last.rawScore : null,
      });
    }
    return rows;
  }
  async detail(r: AuthRequest, id: string, q: ExamQuery) {
    return this.core.journal.read(r, async (tx) => {
      const access = await this.core.access(tx, r),
        e = await this.core.exam(tx, r, id, access),
        scopes = await tx.examScope.findMany({
          select: {
            id: true,
            sourceId: true,
            mode: true,
            name: true,
            teacherId: true,
            journalLessonId: true,
          },
          where: {
            schoolId: r.actor.schoolId,
            examId: id,
            ...(access.manage
              ? {}
              : access.staffId
                ? { teacherId: access.staffId }
                : {
                    participants: {
                      some: { studentId: { in: access.studentIds } },
                    },
                  }),
          },
        }),
        canGrade =
          access.manage ||
          (!!access.staffId &&
            access.subjects.includes(e.subjectId) &&
            scopes.length > 0);
      if (!access.manage && !access.staffId) {
        const publication = await tx.examDecision.findFirst({
          where: { schoolId: r.actor.schoolId, examId: id, kind: "PUBLISHED" },
          orderBy: { revision: "desc" },
        });
        const visibility = (e.settings as any)?.visibility;
        const own =
          visibility === "IMMEDIATE"
            ? (await this.resultRows(tx, e)).filter(
                (row) =>
                  access.studentIds.includes(row.studentId) &&
                  row.state === "GRADED",
              )
            : [];
        const results =
          visibility === "HIDDEN"
            ? []
            : visibility === "IMMEDIATE"
              ? own
              : (
                  (publication?.snapshot || []) as unknown as ExamResultRow[]
                ).filter((row) => access.studentIds.includes(row.studentId));
        const participants = await tx.examParticipant.findMany({
          where: {
            schoolId: r.actor.schoolId,
            examId: id,
            studentId: { in: access.studentIds },
          },
          select: { studentId: true, studentName: true },
        });
        const attempts = await tx.examAttempt.findMany({
          where: {
            schoolId: r.actor.schoolId,
            examId: id,
            studentId: { in: access.studentIds },
          },
          select: {
            id: true,
            studentId: true,
            number: true,
            state: true,
            availableFrom: true,
            availableUntil: true,
            deadline: true,
          },
          orderBy: { number: "desc" },
        });
        return {
          exam: {
            id: e.id,
            name: e.name,
            mode: e.mode,
            kind: e.kind,
            startsAt: e.startsAt,
            endsAt: e.endsAt,
            duration: e.duration,
            status: e.status,
            passingPercent: e.passingPercent,
          },
          personal: true,
          role: r.actor.role,
          participants,
          attempts,
          results,
          serverNow: new Date(),
        };
      }
      const variants = allowedOperationalPage(r, "exams", "questions") ? await tx.examVariant.findMany({
          where: { schoolId: r.actor.schoolId, examId: id },
          orderBy: { name: "asc" },
        }) : [],
        rows = canGrade && allowedOperationalPage(r, "exams", "results")
          ? await this.resultRows(
              tx,
              e,
              access.manage ? undefined : scopes.map((s) => s.id),
            )
          : [];
      const room = e.roomId
          ? await tx.room.findFirst({
              where: { schoolId: r.actor.schoolId, id: e.roomId },
              select: { name: true },
            })
          : null,
        subject = await tx.subject.findFirst({
          where: { schoolId: r.actor.schoolId, id: e.subjectId },
          select: { name: true },
        });
      const selected = rows.filter(
          (row) =>
            !q.q ||
            [row.studentName, row.studentNo, row.classCode].some((v) =>
              v.toLowerCase().includes(q.q.toLowerCase()),
            ),
        ),
        graded = rows.filter((row) => row.state === "GRADED");
      const history = access.manage
        ? await tx.examDecision.findMany({
            where: { schoolId: r.actor.schoolId, examId: id },
            select: { id: true, kind: true, reason: true, createdAt: true },
            orderBy: { revision: "desc" },
            take: 100,
          })
        : [];
      return {
        exam: {
          ...summary(e),
          requestKey: access.manage ? e.requestKey : undefined,
          conflictReason: access.manage ? e.conflictReason : undefined,
          roomName: room?.name || "",
          subjectName: subject?.name || "",
        },
        personal: false,
        manage: access.manage,
        canGrade: canGrade && allowedOperationalPage(r, "exams", "results", "update"),
        role: r.actor.role,
        scopes,
        variants: variants.map((v) => ({
          id: v.id,
          name: v.name,
          maxPoints: v.maxPoints,
          questions:
            access.manage || (canGrade && e.status === "GRADING")
              ? v.questions
              : publicQuestions(
                  v.questions as unknown as ExamQuestionSnapshot[],
                ),
        })),
        results: selected.slice((q.page - 1) * 25, q.page * 25),
        total: selected.length,
        page: q.page,
        hasNext: q.page * 25 < selected.length,
        stats: {
          total: rows.length,
          graded: graded.length,
          absent: rows.filter((row) => row.state === "ABSENT").length,
          pending: rows.filter(
            (row) => !["GRADED", "ABSENT"].includes(row.state),
          ).length,
          average: graded.length
            ? Math.round(
                (graded.reduce((n, row) => n + (row.percent || 0), 0) * 10) /
                  graded.length,
              ) / 10
            : null,
          passed: graded.filter((row) => (row.percent ?? 0) >= e.passingPercent)
            .length,
          classes: [...new Set(rows.map((row) => row.classCode))].map(
            (code) => {
              const group = graded.filter((row) => row.classCode === code);
              return {
                code,
                count: rows.filter((row) => row.classCode === code).length,
                average: group.length
                  ? Math.round(
                      (group.reduce((n, row) => n + (row.percent || 0), 0) *
                        10) /
                        group.length,
                    ) / 10
                  : null,
              };
            },
          ),
        },
        history,
        serverNow: new Date(),
      };
    });
  }
  async openGrading(r: AuthRequest, id: string, b: ExamReason) {
    this.core.admin(r);
    return this.core.journal.transaction(r, async (tx) => {
      const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
      this.core.version(e, b.version);
      await this.core.openPeriod(tx, e);
      if (!["PLANNED", "GRADING"].includes(e.status) || e.endsAt > new Date())
        examFail("Imtihon vaqti tugagach baholash ochiladi.");
      const now = new Date();
      await tx.examAttempt.updateMany({
        where: {
          schoolId: r.actor.schoolId,
          examId: id,
          state: "ACTIVE",
          deadline: { lte: now },
          rawScore: { not: null },
        },
        data: { state: "GRADED", submittedAt: now, version: { increment: 1 } },
      });
      await tx.examAttempt.updateMany({
        where: {
          schoolId: r.actor.schoolId,
          examId: id,
          state: "ACTIVE",
          deadline: { lte: now },
          rawScore: null,
        },
        data: {
          state: "SUBMITTED",
          submittedAt: now,
          version: { increment: 1 },
        },
      });
      if ((e.settings as any)?.purpose && e.mode === "ONLINE") {
        const taken = await tx.examAttempt.findMany({
          where: { examId: id, schoolId: r.actor.schoolId },
          select: { studentId: true },
        });
        const absent = await tx.examParticipant.findMany({
          where: {
            examId: id,
            schoolId: r.actor.schoolId,
            studentId: { notIn: taken.map((p) => p.studentId) },
          },
          select: { studentId: true, variantId: true },
        });
        for (const p of absent) {
          const a = await tx.examAttempt.create({
            data: {
              schoolId: r.actor.schoolId,
              examId: id,
              studentId: p.studentId,
              variantId: p.variantId,
              number: 1,
              availableFrom: e.startsAt,
              availableUntil: e.endsAt,
              state: "ABSENT",
              answers: [],
              grading: [],
              rawScore: null,
              percent: null,
            },
          });
          await this.core.record(tx, r, "EXAM_ATTEMPT_ABSENT", a.id, {
            examId: id,
          });
        }
      }
      await tx.exam.update({
        where: { id },
        data: { status: "GRADING", version: { increment: 1 } },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_GRADING_OPENED",
        id,
        { status: "GRADING" },
        undefined,
        b.reason,
      );
      return { version: e.version + 1 };
    });
  }
  async transfer(
    tx: ExamTx,
    r: AuthRequest,
    e: Exam,
    rows: ExamResultRow[],
    reason: string,
    voiding = false,
  ) {
    if (!e.countInJournal) return;
    const access = await this.core.journal.access(tx, r),
      scopes = await tx.examScope.findMany({
        where: { schoolId: r.actor.schoolId, examId: e.id },
      });
    for (const s of scopes) {
      if (!s.journalLessonId && (e.settings as any)?.purpose) {
        let date = examStamp(e.startsAt);
        let opened: string | null = null;
        for (let n = 0; n < 8 && !opened; n++) {
          const occurrence = (
            await effectiveDay(tx, r.actor.schoolId, date)
          ).find(
            (o) =>
              !o.cancelled &&
              o.subjectId === e.subjectId &&
              (o.source.planId === s.sourceId ||
                o.source.groupId === s.sourceId),
          );
          if (occurrence) {
            const lesson = await this.core.journal.openLesson(
              tx,
              r,
              { sourceId: occurrence.source.id, date },
              access,
            );
            opened = lesson.id;
          }
          date = new Date(dateOnly(date).getTime() - 86400000)
            .toISOString()
            .slice(0, 10);
        }
        if (opened) {
          await tx.examScope.update({
            where: { id: s.id },
            data: { journalLessonId: opened },
          });
          s.journalLessonId = opened;
        }
      }
      if (!s.journalLessonId)
        examFail(
          "Shu fan va chorak uchun nashr etilgan jadval darsi topilmadi.",
        );
      if (voiding && !s.assessmentId) continue;
      const l = await this.core.journal.lesson(
        tx,
        r,
        s.journalLessonId,
        access,
      );
      if (
        l.scopeId !== s.sourceId ||
        l.subjectId !== e.subjectId ||
        l.termId !== e.termId ||
        l.academicYearId !== e.academicYearId
      )
        examFail("Jurnal darsi va imtihon qamrovi mos emas.");
      await this.core.journal.window(tx, r, l, access, reason);
      const selected = rows.filter((row) => row.scopeId === s.id),
        members = await tx.journalParticipant.findMany({
          where: { schoolId: r.actor.schoolId, lessonId: l.id },
          select: { studentId: true, classId: true },
        });
      const memberKeys = new Set(
          members.map((p) => p.studentId + ":" + p.classId),
        ),
        policies = new Set<string>();
      if (!voiding)
        for (const row of selected) {
          if (!memberKeys.has(row.studentId + ":" + row.classId))
            examFail("Imtihon o‘quvchisi jurnal darsi ro‘yxatida yo‘q.");
          if (policies.has(row.classId)) continue;
          const policy = await this.core.journal.policyFor(
            tx,
            r.actor.schoolId,
            e.academicYearId,
            e.subjectId,
            row.classId,
            (await this.core.journal.term(tx, r, e.termId!)).startDate,
          );
          if (!policy || policy.retake !== e.retakeRule)
            examFail(
              "Baholash siyosati mavjud bo‘lsin va qayta topshirish qoidasi imtihon bilan mos tushsin.",
            );
          policies.add(row.classId);
        }
      const assessment = s.assessmentId
        ? await tx.journalAssessment.findFirst({
            where: {
              id: s.assessmentId,
              schoolId: r.actor.schoolId,
              lessonId: l.id,
            },
          })
        : await tx.journalAssessment.create({
            data: {
              schoolId: r.actor.schoolId,
              lessonId: l.id,
              kind: ["QUARTER", "ANNUAL"].includes(e.kind)
                ? "FINAL"
                : e.assessmentKind,
              typeCode: ["QUARTER", "ANNUAL"].includes(e.kind)
                ? "CI"
                : e.assessmentKind === "CONTROL"
                  ? "NI"
                  : "KN",
              name: "Imtihon: " + e.name,
            },
          });
      if (!assessment) throw new NotFoundException();
      if (!s.assessmentId)
        await tx.examScope.update({
          where: { id: s.id },
          data: { assessmentId: assessment.id },
        });
      const before = await tx.journalMark.findMany({
        where: {
          schoolId: r.actor.schoolId,
          lessonId: l.id,
          assessmentId: assessment.id,
        },
        select: { studentId: true, score: true, status: true, version: true },
      });
      const data = voiding
        ? before.map((m) => ({
            studentId: m.studentId,
            score: null,
            status: "VOIDED",
          }))
        : selected.map((row) => ({
            studentId: row.studentId,
            score: row.state === "GRADED" ? row.percent : null,
            status: row.state === "GRADED" ? "SCORED" : "NOT_SUBMITTED",
          }));
      if (data.length)
        await tx.$executeRaw(
          Prisma.sql`INSERT INTO "JournalMark" (id,"schoolId","lessonId","assessmentId","studentId",score,status,comment,"visibleComment","authorId",version,"updatedAt") SELECT gen_random_uuid(),${r.actor.schoolId},${l.id}::uuid,${assessment.id}::uuid,x."studentId",x.score,x.status,'',false,${r.actor.id}::uuid,0,NOW() FROM jsonb_to_recordset(${JSON.stringify(data)}::jsonb) AS x("studentId" uuid,score int,status text) ON CONFLICT ("assessmentId","studentId") DO UPDATE SET score=EXCLUDED.score,status=EXCLUDED.status,version="JournalMark".version+1,"updatedAt"=NOW()`,
        );
      await tx.journalLesson.update({
        where: { id: l.id },
        data: { version: { increment: 1 } },
      });
      await this.core.record(
        tx,
        r,
        "JOURNAL_SAVED",
        l.id,
        { entry: "EXAM", examId: e.id, marks: data },
        { marks: before },
        reason,
      );
      await this.core.journal.window(tx, r, l, access, reason);
    }
  }
  async decide(
    r: AuthRequest,
    id: string,
    action: "approve" | "publish" | "reopen" | "cancel",
    b: ExamReason,
  ) {
    this.core.admin(r);
    return this.core.journal.transaction(r, (tx) =>
      this.decideIn(tx, r, id, action, b),
    );
  }
  async decideIn(
    tx: ExamTx,
    r: AuthRequest,
    id: string,
    action: "approve" | "publish" | "reopen" | "cancel",
    b: ExamReason,
  ) {
    if (!(await this.core.access(tx, r)).manage)
      throw new (require("@nestjs/common").ForbiddenException)();
    const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
    this.core.version(e, b.version);
    let rows: ExamResultRow[] = [],
      status = "",
      kind = "";
    if (action === "approve") {
      await this.core.openPeriod(tx, e);
      if (e.status !== "GRADING") examFail("Avval baholash bosqichini oching.");
      rows = await this.resultRows(tx, e);
      if (
        !rows.length ||
        rows.some((row) => !["GRADED", "ABSENT"].includes(row.state))
      )
        examFail(
          "Barcha o‘quvchilar baholansin yoki qatnashmagan deb belgilansin.",
        );
      await this.transfer(tx, r, e, rows, b.reason);
      status = "APPROVED";
      kind = "APPROVED";
    } else if (action === "publish") {
      if (e.status !== "APPROVED")
        examFail("Faqat tasdiqlangan natija e’lon qilinadi.");
      const approved = await tx.examDecision.findFirst({
        where: { schoolId: r.actor.schoolId, examId: id, kind: "APPROVED" },
        orderBy: { revision: "desc" },
      });
      if (!approved) examFail("Tasdiqlangan natija topilmadi.");
      rows = approved.snapshot as unknown as ExamResultRow[];
      status = "PUBLISHED";
      kind = "PUBLISHED";
    } else if (action === "reopen") {
      await this.core.openPeriod(tx, e);
      if (!["APPROVED", "PUBLISHED"].includes(e.status))
        examFail("Faqat tasdiqlangan imtihon qayta ochiladi.");
      status = "GRADING";
      kind = "REOPENED";
    } else {
      if (e.status === "CANCELLED")
        examFail("Imtihon allaqachon bekor qilingan.");
      await this.transfer(tx, r, e, [], b.reason, true);
      status = "CANCELLED";
      kind = "CANCELLED";
    }
    await tx.examDecision.create({
      data: {
        schoolId: r.actor.schoolId,
        examId: id,
        kind,
        snapshot: examJson(rows),
        reason: b.reason,
        createdById: r.actor.id,
        revision: e.version + 1,
      },
    });
    await tx.exam.update({
      where: { id },
      data: { status, version: { increment: 1 } },
    });
    if (action === "publish" && (e.settings as any)?.purpose)
      await notifyExam(tx, r, e, this.core, true);
    await this.core.record(
      tx,
      r,
      "EXAM_" + kind,
      id,
      { status, results: rows.length },
      { status: e.status },
      b.reason,
    );
    return { version: e.version + 1 };
  }
}
