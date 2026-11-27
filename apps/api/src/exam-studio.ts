import { allowedOperationalPage } from "./operational-page-permissions";
import {hasEmployeeGrant} from "./delegated-access";
import { examListState } from "./exam-list-state";
import { effectiveDay } from "./schedule-effective";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, Exam } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuthRequest } from "./security";
import { ExamCore, ExamTx, examJson, bankSelect } from "./exam-core";
import { ExamsService } from "./exams";
import { ExamAttempts } from "./exam-attempts";
import {
  examFail,
  examStamp,
  shuffle,
  pointsOf,
  ExamQuestionSnapshot,
  ExamAnswer,
} from "./exam-rules";
import { dateOnly, schoolToday } from "./student-rules";
import { schoolNow } from "./journal-rules";
import { excuseAt, approvedExcuses, excuseCovers } from "./excuse-coverage";
import {
  globalJournalPolicy,
  journalSettings,
  defaultJournalSettings,
  correctionOpen,
} from "./journal-policy";
import { worksheet, workbookParts, XLSX_MIME } from "./xlsx-workbook";
import { zipParts, templateParts } from "./teacher-xlsx";
import { LevelGroupService } from "./level-groups";
import { ExamReason } from "./exam-dto";
import * as D from "./exam-studio-dto";
const normal = (s: string) =>
  s
    .normalize("NFKC")
    .toLocaleLowerCase("uz")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const purposeOf = (e: Pick<Exam, "kind" | "settings">) =>
  ((e.settings || {}) as any).purpose ||
  (
    {
      QUARTER: "QUARTER",
      ANNUAL: "FINAL",
      ENTRY: "LEVEL",
      INTERIM: "CONTROL",
      OTHER: "PRACTICE",
    } as any
  )[e.kind];
const settingsOf = (e: Pick<Exam, "settings">) =>
  (e.settings || {}) as Record<string, any>;
const scopesSelect = {
  id: true,
  sourceId: true,
  name: true,
  teacherId: true,
  mode: true,
  journalLessonId: true,
  assessmentId: true,
} as const;
const distribution = (values: number[]) =>
  [40, 55, 70, 85, 100].map(
    (max, i) =>
      values.filter(
        (n) => n <= max && (i === 0 || n > [40, 55, 70, 85, 100][i - 1]),
      ).length,
  );
@Injectable()
export class ExamStudio {
  constructor(
    public core: ExamCore,
    public exams: ExamsService,
    public attempts: ExamAttempts,
    private levels: LevelGroupService,
  ) {}
  async staff(tx: ExamTx, r: AuthRequest) {
    const a = await this.core.access(tx, r);
    if (!a.manage && !a.staffId) throw new ForbiddenException();
    return a;
  }
  async manager(tx: ExamTx, r: AuthRequest) {
    const a = await this.core.access(tx, r);
    if (!a.manage) throw new ForbiddenException();
    return a;
  }
  async bankScope(tx: ExamTx, r: AuthRequest) {
    const a = await this.staff(tx, r);
    const leaders = a.staffId
      ? (
          await tx.staffSubject.findMany({
            where: {
              schoolId: r.actor.schoolId,
              staffId: a.staffId,
              active: true,
              approveQuestions: true,
            },
            select: { subjectId: true },
          })
        ).map((p) => p.subjectId)
      : [];
    const where: Prisma.ExamQuestionWhereInput = {
      schoolId: r.actor.schoolId,
      ...(!a.manage
        ? {
            subjectId: { in: a.subjects },
            OR: [
              { status: "APPROVED" },
              { createdById: r.actor.id },
              ...(leaders.length ? [{ subjectId: { in: leaders } }] : []),
            ],
          }
        : {}),
    };
    return { a, leaders, where };
  }
  async bankRows(
    tx: ExamTx,
    r: AuthRequest,
    subjectId?: string,
    filter: Partial<D.BankQuery> = {},
  ) {
    const { a, leaders, where } = await this.bankScope(tx, r);
    const rows = await tx.examQuestion.findMany({
      where: {
        AND: [
          where,
          ...(subjectId ? [{ subjectId }] : []),
          {
            ...(filter.grade ? { grade: filter.grade } : {}),
            ...(filter.topic ? { topic: filter.topic } : {}),
            ...(filter.kind ? { kind: filter.kind } : {}),
            ...(filter.difficulty ? { difficulty: filter.difficulty } : {}),
            ...(filter.bankStatus ? { status: filter.bankStatus } : {}),
            ...(filter.q
              ? {
                  OR: [
                    {
                      text: {
                        contains: filter.q,
                        mode: "insensitive" as const,
                      },
                    },
                    {
                      code: {
                        contains: filter.q,
                        mode: "insensitive" as const,
                      },
                    },
                  ],
                }
              : {}),
          },
        ],
      },
      select: { ...bankSelect, image: false },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 5001,
    });
    if (rows.length > 5000)
      examFail(
        "Bu amal uchun 5000 tagacha savol tanlang; fan/sinf/mavzu filtridan foydalaning.",
        413,
      );
    return { a, rows, leaders };
  }
  createTopic(r: AuthRequest, b: D.TopicInput) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.staff(tx, r),
        topic = b.topic.trim();
      if (!a.manage && !a.subjects.includes(b.subjectId))
        throw new ForbiddenException();
      if (!topic || /[\x00-\x1f\x7f]/.test(topic))
        examFail("Mavzu nomini bitta qatorda kiriting.", 400);
      if (
        !(await tx.subject.count({
          where: { id: b.subjectId, schoolId: r.actor.schoolId, active: true },
        }))
      )
        throw new NotFoundException();
      const key = {
        schoolId: r.actor.schoolId,
        subjectId: b.subjectId,
        grade: b.grade,
        name: topic,
      };
      let row = await tx.examBankTopic.findUnique({
        where: { schoolId_subjectId_grade_name: key },
      });
      if (!row) {
        row = await tx.examBankTopic.create({
          data: { ...key, createdById: r.actor.id },
        });
        await this.core.record(tx, r, "EXAM_TOPIC_CREATED", row.id, {
          subjectId: b.subjectId,
          grade: b.grade,
        });
      }
      return {
        id: row.id,
        subjectId: row.subjectId,
        grade: row.grade,
        topic: row.name,
      };
    });
  }
  async bank(r: AuthRequest, q: D.BankQuery) {
    return this.core.journal.read(r, async (tx) => {
      const { a, leaders, where: visible } = await this.bankScope(tx, r);
      const where: Prisma.ExamQuestionWhereInput = {
        AND: [
          visible,
          {
            ...(q.subjectId ? { subjectId: q.subjectId } : {}),
            ...(q.grade ? { grade: q.grade } : {}),
            ...(q.topic ? { topic: q.topic } : {}),
            ...(q.kind ? { kind: q.kind } : {}),
            ...(q.difficulty ? { difficulty: q.difficulty } : {}),
            ...(q.forExam === "true"
              ? { status: "APPROVED", active: true }
              : q.bankStatus
                ? { status: q.bankStatus }
                : {}),
            ...(q.q
              ? {
                  OR: [
                    { text: { contains: q.q, mode: "insensitive" as const } },
                    { code: { contains: q.q, mode: "insensitive" as const } },
                  ],
                }
              : {}),
          },
        ],
      };
      const [total, items, grouped, approved, drafts] = await Promise.all([
        tx.examQuestion.count({ where }),
        tx.examQuestion.findMany({
          where,
          select: bankSelect,
          skip: (q.page - 1) * 25,
          take: 25,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        }),
        tx.examQuestion.groupBy({
          by: ["subjectId", "grade", "topic"],
          where: {
            AND: [
              visible,
              ...(q.forExam === "true"
                ? [{ status: "APPROVED", active: true }]
                : []),
            ],
          },
          _count: { _all: true },
          take: 10001,
          orderBy: [{ subjectId: "asc" }, { grade: "asc" }, { topic: "asc" }],
        }),
        tx.examQuestion.count({
          where: { AND: [where, { status: "APPROVED" }] },
        }),
        tx.examQuestion.count({
          where: { AND: [where, { status: { in: ["DRAFT", "REVIEW"] } }] },
        }),
      ]);
      if (grouped.length > 10000)
        examFail("Bank mavzulari chegarasi oshdi.", 413);
      if (q.forExam !== "true") {
        const declared = await tx.examBankTopic.findMany({
          where: {
            schoolId: r.actor.schoolId,
            ...(!a.manage ? { subjectId: { in: a.subjects } } : {}),
          },
          select: { subjectId: true, grade: true, name: true },
          take: 10001,
        });
        if (declared.length > 10000)
          examFail("Bank mavzulari chegarasi oshdi.", 413);
        for (const topic of declared)
          if (
            !grouped.some(
              (g) =>
                g.subjectId === topic.subjectId &&
                g.grade === topic.grade &&
                g.topic === topic.name,
            )
          )
            grouped.push({
              subjectId: topic.subjectId,
              grade: topic.grade,
              topic: topic.name,
              _count: { _all: 0 },
            });
      }
      const subjects = await tx.subject.findMany({
        where: {
          schoolId: r.actor.schoolId,
          ...(!a.manage ? { id: { in: a.subjects } } : {}),
          OR: [
            { active: true },
            { id: { in: [...new Set(grouped.map((g) => g.subjectId))] } },
          ],
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
      const tree = subjects.map((s) => ({
        ...s,
        count: grouped
          .filter((g) => g.subjectId === s.id)
          .reduce((n, g) => n + g._count._all, 0),
        grades: [
          ...new Set(
            grouped.filter((g) => g.subjectId === s.id).map((g) => g.grade),
          ),
        ]
          .sort((a, b) => a - b)
          .map((grade) => ({
            grade,
            count: grouped
              .filter((g) => g.subjectId === s.id && g.grade === grade)
              .reduce((n, g) => n + g._count._all, 0),
            topics: grouped
              .filter((g) => g.subjectId === s.id && g.grade === grade)
              .map((g) => ({ name: g.topic, count: g._count._all })),
          })),
      }));
      let variants = await tx.examVariant.findMany({
        where: {
          schoolId: r.actor.schoolId,
          OR: items.map((p) => ({
            questions: { array_contains: [{ id: p.id }] },
          })),
          exam: {
            ...this.core.where(r, a),
            subjectId: { in: [...new Set(items.map((p) => p.subjectId))] },
            status: { not: "DRAFT" },
          },
        },
        select: { id: true, examId: true, questions: true },
        take: 2001,
      });
      if (variants.length > 2000)
        examFail("Statistika uchun davr yoki fan tanlovini toraytiring.", 413);
      if (!a.manage && variants.length) {
        const own = await tx.examParticipant.findMany({
          where: {
            schoolId: r.actor.schoolId,
            variantId: { in: variants.map((v) => v.id) },
            scope: { schoolId: r.actor.schoolId, teacherId: a.staffId! },
          },
          select: { variantId: true },
          distinct: ["variantId"],
          take: 2001,
        });
        const ids = new Set(own.map((p) => p.variantId));
        variants = variants.filter((v) => ids.has(v.id));
      }
      const attempts = !variants.length
        ? []
        : a.manage
          ? await tx.examAttempt.findMany({
              where: {
                schoolId: r.actor.schoolId,
                variantId: { in: variants.map((v) => v.id) },
                state: "GRADED",
              },
              select: { variantId: true, grading: true },
              take: 10001,
            })
          : await tx.$queryRaw<
              { variantId: string; grading: Prisma.JsonValue }[]
            >(Prisma.sql`
        SELECT a."variantId",a.grading FROM "ExamAttempt" a
        WHERE a."schoolId"=${r.actor.schoolId} AND a.state='GRADED'
          AND a."variantId" IN (${Prisma.join(variants.map((v) => Prisma.sql`${v.id}::uuid`))})
          AND EXISTS(SELECT 1 FROM "ExamParticipant" p JOIN "ExamScope" s ON s.id=p."scopeId" AND s."schoolId"=p."schoolId"
            WHERE p."schoolId"=a."schoolId" AND p."examId"=a."examId" AND p."studentId"=a."studentId" AND s."teacherId"=${a.staffId}::uuid)
        ORDER BY a.id LIMIT 10001`);
      if (attempts.length > 10000)
        examFail(
          "Statistika chegarasi oshdi. Fan/davr tanlovini toraytiring.",
          413,
        );
      const stats = items.map((p) => {
        const used = variants.filter((v) =>
          (v.questions as any[]).some((q) => q.id === p.id),
        );
        const grades = attempts.flatMap((a) =>
          (a.grading as any[])
            .filter((g) => g.questionId === p.id)
            .map((g) => ({
              ...g,
              maxPoints:
                (
                  (variants.find((v) => v.id === a.variantId)?.questions ||
                    []) as any[]
                ).find((q) => q.id === p.id)?.maxPoints ?? p.maxPoints,
            })),
        );
        const percent = grades.length
          ? Math.round(
              (grades.filter((g) => g.points >= g.maxPoints).length * 100) /
                grades.length,
            )
          : null;
        return {
          ...p,
          createdById: undefined,
          used: new Set(used.map((v) => v.examId)).size,
          correctPercent: percent,
          reviewDifficulty: percent !== null && (percent < 30 || percent > 95),
          canEdit: (a.manage || p.createdById === r.actor.id) && (!hasEmployeeGrant(r,"exams")||r.permissions?.find(g=>g.module==="exams")?.update!==false),
          canApprove: (a.manage || leaders.includes(p.subjectId)) && (!hasEmployeeGrant(r,"exams")||r.permissions?.find(g=>g.module==="exams")?.approve!==false),
        };
      });
      const leaderOptions = a.manage
        ? await tx.staffSubject.findMany({
            where: {
              schoolId: r.actor.schoolId,
              active: true,
              staff: { active: true, kind: "TEACHER" },
            },
            select: {
              staffId: true,
              subjectId: true,
              approveQuestions: true,
              staff: { select: { firstName: true, lastName: true } },
              subject: { select: { name: true } },
            },
            take: 1000,
          })
        : [];
      const policy = await tx.examBankPolicy.findUnique({
        where: { schoolId: r.actor.schoolId },
      });
      return {
        items: stats,
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        tree,
        totalBank: grouped.reduce((n, g) => n + g._count._all, 0),
        approved,
        drafts,
        manage: a.manage,
        policy: {
          requireApproval: policy?.requireApproval ?? true,
          version: policy?.version ?? 0,
          leaderOptions: leaderOptions.map((l) => ({
            staffId: l.staffId,
            subjectId: l.subjectId,
            approved: l.approveQuestions,
            label:
              l.staff.lastName +
              " " +
              l.staff.firstName +
              " · " +
              l.subject.name,
          })),
        },
      };
    });
  }
  similar(r: AuthRequest, b: { subjectId: string; text: string; id?: string }) {
    return this.core.journal.read(r, async (tx) => {
      const { rows } = await this.bankRows(tx, r, b.subjectId);
      const words = new Set(
        normal(b.text)
          .split(" ")
          .filter((w) => w.length > 1),
      );
      return {
        items: rows
          .filter((p) => p.id !== b.id && p.subjectId === b.subjectId)
          .map((p) => {
            const ps = new Set(
              normal(p.text)
                .split(" ")
                .filter((w) => w.length > 1),
            );
            const intersection = [...words].filter((w) => ps.has(w)).length;
            return {
              id: p.id,
              code: p.code,
              text: p.text,
              score: intersection / (new Set([...words, ...ps]).size || 1),
            };
          })
          .filter((p) => p.score >= 0.6)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3),
      };
    });
  }
  decision(r: AuthRequest, id: string, b: D.BankDecision) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.staff(tx, r),
        p = await tx.examQuestion.findFirst({
          where: { id, schoolId: r.actor.schoolId },
        });
      if (!p || (!a.manage && !a.subjects.includes(p.subjectId)))
        throw new NotFoundException();
      const leader =
        a.staffId &&
        (await tx.staffSubject.count({
          where: {
            staffId: a.staffId,
            schoolId: r.actor.schoolId,
            subjectId: p.subjectId,
            approveQuestions: true,
            active: true,
          },
        }));
      if (
        !a.manage &&
        !leader &&
        (p.createdById !== r.actor.id || b.status === "APPROVED")
      )
        throw new ForbiddenException();
      this.core.version(p, b.version);
      const updated = await tx.examQuestion.update({
        where: { id, version: b.version },
        select: bankSelect,
        data: {
          status: b.status,
          active: b.status === "APPROVED",
          version: { increment: 1 },
        },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_QUESTION_STATUS",
        id,
        { status: b.status, version: updated.version },
        { status: p.status },
        b.reason,
      );
      return { ...updated, createdById: undefined };
    });
  }
  policy(r: AuthRequest, b: D.PolicyInput) {
    return this.core.journal.transaction(r, async (tx) => {
      await this.manager(tx, r);
      const old = await tx.examBankPolicy.findUnique({
        where: { schoolId: r.actor.schoolId },
      });
      if ((old?.version ?? 0) !== b.version) examFail("Siyosat yangilangan.");
      const links = await tx.staffSubject.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          staff: { active: true, kind: "TEACHER" },
        },
        select: { id: true, staffId: true, subjectId: true },
      });
      if (
        b.leaders?.some(
          (l) =>
            !links.some(
              (p) => p.staffId === l.staffId && p.subjectId === l.subjectId,
            ),
        )
      )
        examFail("Fan rahbari amaldagi fan biriktiruvida bo‘lsin.", 400);
      if (b.leaders)
        await tx.staffSubject.updateMany({
          where: { schoolId: r.actor.schoolId },
          data: { approveQuestions: false },
        });
      for (const l of b.leaders || [])
        await tx.staffSubject.updateMany({
          where: {
            schoolId: r.actor.schoolId,
            staffId: l.staffId,
            subjectId: l.subjectId,
            active: true,
          },
          data: { approveQuestions: true },
        });
      const saved = await tx.examBankPolicy.upsert({
        where: { schoolId: r.actor.schoolId },
        create: {
          schoolId: r.actor.schoolId,
          requireApproval: b.requireApproval,
          version: 1,
        },
        update: {
          requireApproval: b.requireApproval,
          version: { increment: 1 },
        },
      });
      await this.core.record(tx, r, "EXAM_BANK_POLICY", r.actor.schoolId, {
        requireApproval: b.requireApproval,
        leaders: b.leaders,
      });
      return saved;
    });
  }
  async build(tx: ExamTx, r: AuthRequest, b: D.StudioDraft) {
    const a = await this.staff(tx, r),
      sid = r.actor.schoolId,
      start = new Date(b.startsAt),
      end = new Date(b.endsAt),
      day = dateOnly(examStamp(start));
    if (
      start >= end ||
      examStamp(start) !== examStamp(end) ||
      end.getTime() - start.getTime() < b.duration * 60000 ||
      end.getTime() - start.getTime() > 12 * 3600000
    )
      examFail("Vaqt va davomiylik mos emas.", 400);
    const term = await tx.term.findFirst({
      where: {
        id: b.termId,
        schoolId: sid,
        academicYearId: b.academicYearId,
        status: { not: "CLOSED" },
        academicYear: { status: { notIn: ["CLOSED", "ARCHIVED"] } },
      },
    });
    if (
      !term ||
      day < term.startDate ||
      day > term.endDate ||
      !(await tx.subject.count({
        where: { id: b.subjectId, schoolId: sid, active: true },
      }))
    )
      examFail("Chorak ochiq va sana uning ichida bo‘lsin.", 400);
    const scopes = [];
    for (const s of b.scopes) {
      const source = await this.core.scope(tx, r, s.sourceId, {
        subjectId: b.subjectId,
        academicYearId: b.academicYearId,
        startsAt: start,
      });
      if (!a.manage && source.teacherId !== a.staffId)
        throw new ForbiddenException();
      await this.core.teacher(tx, r, source.teacherId, b.subjectId, day);
      scopes.push({
        id: randomUUID(),
        schoolId: sid,
        examId: "",
        sourceId: source.sourceId,
        name: source.name,
        mode: source.mode,
        teacherId: source.teacherId,
        journalLessonId: s.journalLessonId ?? null,
        assessmentId: null,
      });
    }
    if (new Set(scopes.map((s) => s.sourceId)).size !== scopes.length)
      examFail("Sinf/guruh takrorlangan.", 400);
    const e = {
      id: randomUUID(),
      schoolId: sid,
      requestKey: b.requestKey,
      name: b.name,
      kind: (
        {
          CONTROL: "INTERIM",
          QUARTER: "QUARTER",
          FINAL: "ANNUAL",
          PRACTICE: "OTHER",
          LEVEL: "ENTRY",
        } as Record<string, string>
      )[b.purpose]!,
      mode: b.mode,
      academicYearId: b.academicYearId,
      termId: b.termId,
      subjectId: b.subjectId,
      startsAt: start,
      endsAt: end,
      duration: b.duration,
      roomId: b.roomId || null,
      invigilatorId: b.invigilatorId || null,
      status: "DRAFT",
      passingPercent: 56,
      maximumAttempts: b.maximumAttempts,
      retakeRule: b.retakeRule,
      countInJournal: b.countInJournal,
      assessmentKind: b.purpose === "PRACTICE" ? "CURRENT" : "CONTROL",
      conflictReason: b.conflictReason,
      createdById: r.actor.id,
      createdAt: new Date(),
      version: 0,
      settings: examJson({
        ...(b.gradingDeadline ? {gradingDeadline:b.gradingDeadline} : {}),
        purpose: b.purpose,
        selection: b.selection,
        shuffleQuestions: b.shuffleQuestions,
        shuffleOptions: b.shuffleOptions,
        trackFocus: b.trackFocus,
        visibility: b.visibility,
        lateMinutes: b.lateMinutes,
        recipe: b.recipe,
        pointsPerQuestion: b.pointsPerQuestion,
      }),
    };
    const roster = await this.core.roster(
      tx,
      r,
      e as unknown as Exam,
      scopes.map((s) => ({ ...s, examId: e.id })),
    );
    const pupils = roster.map((p) => p.studentId);
    if (b.roomId) {
      const room = await tx.room.findFirst({
        where: { id: b.roomId, schoolId: sid, active: true },
      });
      if (!room || room.capacity < roster.length)
        examFail("Xona sig‘imi yetmaydi.", 400);
    }
    if (
      b.invigilatorId &&
      !(await tx.staffProfile.count({
        where: {
          id: b.invigilatorId,
          schoolId: sid,
          active: true,
          startDate: { lte: day },
          OR: [{ endDate: null }, { endDate: { gte: day } }],
        },
      }))
    )
      examFail("Kuzatuvchi amaldagi xodim bo‘lsin.", 400);
    const bank = await tx.examQuestion.findMany({
      where: {
        schoolId: sid,
        subjectId: b.subjectId,
        status: "APPROVED",
        active: true,
        ...(b.grade ? { grade: b.grade } : {}),
      },
      select: { id: true, topic: true, difficulty: true },
      orderBy: { id: "asc" },
      take: 5001,
    });
    if (bank.length > 5000) examFail("Sinf bosqichini tanlang.", 413);
    const picked: typeof bank = [];
    const availability = [];
    if (b.selection === "NONE") {
      if (b.mode !== "PAPER") examFail("Savolsiz imtihon faqat qog‘ozda.", 400);
    } else if (b.selection === "MANUAL") {
      if (!b.questionIds.length) examFail("Savollarni tanlang.", 400);
      for (const id of b.questionIds) {
        const q = bank.find((q) => q.id === id);
        if (!q) examFail("Savol tasdiqlanmagan yoki fan mos emas.", 400);
        picked.push(q);
      }
    } else {
      for (const row of b.recipe)
        for (const [level, count] of [
          ["EASY", row.easy],
          ["MEDIUM", row.medium],
          ["HARD", row.hard],
        ] as const) {
          const pool = bank.filter(
            (q) =>
              q.topic === row.topic &&
              q.difficulty === level &&
              !picked.some((p) => p.id === q.id),
          );
          availability.push({
            topic: row.topic,
            difficulty: level,
            available: pool.length,
            needed: count,
          });
          if (pool.length < count)
            examFail(row.topic + " bo‘yicha savollar yetarli emas.", 400);
          picked.push(...shuffle(pool).slice(0, count));
        }
      if (!picked.length || picked.length > 100)
        examFail("1–100 ta savol tanlang.", 400);
    }
    const full = await tx.examQuestion.findMany({
      where: { schoolId: sid, id: { in: picked.map((q) => q.id) } },
      select: bankSelect,
    });
    const questions = picked.map((picked) => {
      const q = full.find((q) => q.id === picked.id)!;
      return {
        id: q.id,
        text: q.text,
        kind: q.kind,
        options: q.options,
        answer: q.answer,
        answerData: q.answerData,
        image: q.image,
        explanation: q.explanation,
        maxPoints: b.pointsPerQuestion,
        version: q.version,
      };
    });
    if (Buffer.byteLength(JSON.stringify(questions), "utf8") > 3 * 1024 * 1024)
      examFail(
        "Savollar va rasmlar jami 3 MiBdan oshmasin. Rasmlarni kichraytiring.",
        400,
      );
    if(b.gradingDeadline && new Date(b.gradingDeadline) < end) examFail('Natija kiritish muddati imtihondan oldin bo‘lmasin.',400);
    const maxPoints =
      b.selection === "NONE"
        ? 100
        : questions.reduce((n, q) => n + q.maxPoints, 0);
    const clashes = await tx.exam.findMany({
      where: {
        schoolId: sid,
        status: { notIn: ["DRAFT", "CANCELLED"] },
        startsAt: {
          gte: new Date(examStamp(start) + "T00:00:00+05:00"),
          lt: new Date(
            new Date(examStamp(start) + "T00:00:00+05:00").getTime() + 86400000,
          ),
        },
        participants: { some: { studentId: { in: pupils } } },
      },
      select: { name: true, kind: true },
    });
    if (b.purpose === "CONTROL" && clashes.some((e) => e.kind === "INTERIM"))
      examFail("Shu kuni sinf uchun boshqa nazorat ishi bor.", 409);
    const clock = schoolNow(start),
      finish = schoolNow(end);
    const teacherIds = [
      ...scopes.map((s) => s.teacherId),
      ...(b.invigilatorId ? [b.invigilatorId] : []),
    ];
    const conflict = await tx.exam.findFirst({
      where: {
        schoolId: sid,
        status: { notIn: ["DRAFT", "CANCELLED", "ARCHIVED"] },
        startsAt: { lt: end },
        endsAt: { gt: start },
        OR: [
          ...(b.roomId ? [{ roomId: b.roomId }] : []),
          { invigilatorId: { in: teacherIds } },
          { scopes: { some: { teacherId: { in: teacherIds } } } },
          { participants: { some: { studentId: { in: pupils } } } },
        ],
      },
      select: { name: true },
    });
    if (
      conflict ||
      (await this.core.retakeConflict(
        tx,
        r,
        start,
        end,
        pupils,
        teacherIds,
        b.roomId || null,
        "00000000-0000-4000-8000-000000000000",
      ))
    )
      examFail(
        "Boshqa imtihon yoki qayta topshirish bilan vaqt to‘qnashuvi bor.",
        409,
      );
    const classIds = new Set(roster.map((p) => p.classId));
    const lessons = (await effectiveDay(tx, sid, examStamp(start))).filter(
      (o) =>
        !o.cancelled &&
        o.startMinute < finish.minute &&
        o.endMinute > clock.minute &&
        (o.roomId === b.roomId ||
          teacherIds.includes(o.teacherId) ||
          o.classes.some((c) => classIds.has(c.id))),
    ).length;
    return {
      e,
      scopes,
      roster,
      questions,
      maxPoints,
      availability,
      warnings: lessons
        ? [
            "Xona yoki kuzatuvchi vaqti dars jadvali bilan ustma-ust tushadi. Vaqt/xonani o‘zgartiring yoki kelishuv sababini yozing.",
          ]
        : [],
      a,
    };
  }
  preview(r: AuthRequest, b: D.StudioDraft) {
    return this.core.journal.read(r, async (tx) => {
      const p = await this.build(tx, r, b);
      return {
        questions: p.questions.length,
        maxPoints: p.maxPoints,
        students: p.roster.length,
        scopeCounts: p.scopes.map((s) => ({
          sourceId: s.sourceId,
          students: p.roster.filter((r) => r.scopeId === s.id).length,
        })),
        classes: [...new Set(p.roster.map((p) => p.classCode))],
        duration: b.duration,
        warnings: p.warnings,
        availability: p.availability,
        checks: [
          "Chorak ochiq, sana chorak ichida",
          "Sinf va guruh biriktirishlari tekshirildi",
          "Bankda savollar yetarli",
        ],
      };
    });
  }
  create(r: AuthRequest, b: D.StudioDraft) {
    return this.core.journal.transaction(r, async (tx) => {
      const old = await tx.exam.findUnique({
        where: {
          schoolId_requestKey: {
            schoolId: r.actor.schoolId,
            requestKey: b.requestKey,
          },
        },
      });
      if (old) {
        if (old.createdById !== r.actor.id) throw new ForbiddenException();
        return { id: old.id, version: old.version };
      }
      const p = await this.build(tx, r, b);
      if (b.publishNow && (r.technicalAdmin || !p.a.manage)) throw new ForbiddenException();
      const saved = await tx.exam.create({ data: p.e });
      await tx.examScope.createMany({
        data: p.scopes.map((s) => ({ ...s, examId: saved.id })),
      });
      await tx.examVariant.create({
        data: {
          schoolId: r.actor.schoolId,
          examId: saved.id,
          name: "Asosiy variant",
          questions: examJson(p.questions),
          maxPoints: p.maxPoints,
        },
      });
      await this.core.record(tx, r, "EXAM_CREATED", saved.id, {
        purpose: b.purpose,
        questions: p.questions.length,
        students: p.roster.length,
      });
      if (b.publishNow)
        await this.exams.planIn(tx, r, saved.id, {
          version: 0,
          reason: b.reason,
        });
      return { id: saved.id, version: b.publishNow ? 1 : 0 };
    });
  }
  update(r: AuthRequest, id: string, b: D.StudioUpdate) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.staff(tx, r),
        old = await this.core.exam(tx, r, id, a);
      this.core.version(old, b.version);
      if (old.status !== "DRAFT") examFail("Faqat qoralama tahrirlanadi.");
      if (!a.manage && old.createdById !== r.actor.id)
        throw new ForbiddenException();
      const p = await this.build(tx, r, b);
      if (b.publishNow && (r.technicalAdmin || !p.a.manage)) throw new ForbiddenException();
      const {
        id: ignored,
        schoolId,
        requestKey,
        createdById,
        createdAt,
        version,
        ...data
      } = p.e;
      await tx.exam.update({
        where: { id, version: b.version },
        data: { ...data, version: { increment: 1 } },
      });
      await tx.examScope.deleteMany({
        where: { examId: id, schoolId: r.actor.schoolId },
      });
      await tx.examVariant.deleteMany({
        where: { examId: id, schoolId: r.actor.schoolId },
      });
      await tx.examScope.createMany({
        data: p.scopes.map((s) => ({ ...s, examId: id })),
      });
      await tx.examVariant.create({
        data: {
          schoolId: r.actor.schoolId,
          examId: id,
          name: "Asosiy variant",
          questions: examJson(p.questions),
          maxPoints: p.maxPoints,
        },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_DRAFT_UPDATED",
        id,
        { version: b.version + 1, questions: p.questions.length },
        { version: b.version },
        b.reason,
      );
      if (b.publishNow)
        await this.exams.planIn(tx, r, id, {
          version: b.version + 1,
          reason: b.reason,
        });
      return { id, version: b.version + (b.publishNow ? 2 : 1) };
    });
  }
  async rows(tx: ExamTx, r: AuthRequest, e: Exam) {
    const a = await this.staff(tx, r);
    const scopes = await tx.examScope.findMany({
      where: {
        examId: e.id,
        schoolId: r.actor.schoolId,
        ...(!a.manage
          ? { teacherId: a.staffId!, exam: { subjectId: { in: a.subjects } } }
          : {}),
      },
      select: scopesSelect,
    });
    const rows = await this.exams.resultRows(
      tx,
      e,
      a.manage ? undefined : scopes.map((s) => s.id),
    );
    return { a, scopes, rows };
  }
  async analytics(tx: ExamTx, r: AuthRequest, e: Exam) {
    const { a, scopes, rows } = await this.rows(tx, r, e);
    const attempts = await tx.examAttempt.findMany({
      where: {
        examId: e.id,
        schoolId: r.actor.schoolId,
        studentId: { in: rows.map((p) => p.studentId) },
      },
      orderBy: [{ number: "desc" }, { studentId: "asc" }, { id: "asc" }],
      take: 25001,
    });
    if (attempts.length > 25000) examFail("Natijalar chegarasi oshdi.", 413);
    const assigned =
      a.manage ||
      (e.status === "DRAFT" &&
        e.createdById === r.actor.id &&
        a.subjects.includes(e.subjectId))
        ? null
        : await tx.examParticipant.findMany({
            where: {
              examId: e.id,
              schoolId: r.actor.schoolId,
              scopeId: { in: scopes.map((s) => s.id) },
            },
            select: { variantId: true },
            distinct: ["variantId"],
          });
    const variants = await tx.examVariant.findMany({
      where: {
        examId: e.id,
        schoolId: r.actor.schoolId,
        ...(assigned
          ? {
              id: {
                in: [
                  ...new Set([
                    ...assigned.map((p) => p.variantId),
                    ...attempts.map((p) => p.variantId),
                  ]),
                ],
              },
            }
          : {}),
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, questions: true, maxPoints: true },
    });
    const graded = rows.filter((p) => p.state === "GRADED");
    const values = graded.map((p) => p.percent!);
    const absentExcuses = await tx.studentExcuse.findMany({
      where: {
        schoolId: r.actor.schoolId,
        ...approvedExcuses,
        startDate: { lte: dateOnly(examStamp(e.startsAt)) },
        endDate: { gte: dateOnly(examStamp(e.startsAt)) },
        studentId: { in: rows.map((p) => p.studentId) },
      },
    });
    const clock = schoolNow(e.startsAt);
    const ordinals = await tx.bellSlot.findMany({
      where: {
        schoolId: r.actor.schoolId,
        weekday: dateOnly(examStamp(e.startsAt)).getUTCDay() || 7,
        startMinute: { lte: clock.minute },
        endMinute: { gt: clock.minute },
      },
      select: { ordinal: true },
    });
    const latestNumbers = new Map<string, number>();
    for (const attempt of attempts)
      latestNumbers.set(
        attempt.studentId,
        Math.max(latestNumbers.get(attempt.studentId) || 0, attempt.number),
      );
    const gradingQueue = attempts
      .filter(
        (p) =>
          p.state === "SUBMITTED" ||
          (e.status === "GRADING" &&
            p.state === "GRADED" &&
            latestNumbers.get(p.studentId) === p.number),
      )
      .flatMap((p) => {
        const variant = variants.find((v) => v.id === p.variantId);
        return ((variant?.questions || []) as ExamQuestionSnapshot[])
          .map((q, i) => ({ q, number: i + 1 }))
          .filter(({ q }) => q.kind === "WRITTEN")
          .map(({ q, number }) => ({
            attemptId: p.id,
            studentId: p.studentId,
            student:
              rows.find((s) => s.studentId === p.studentId)?.studentName || "",
            classCode:
              rows.find((s) => s.studentId === p.studentId)?.classCode || "",
            questionId: q.id,
            text: q.text,
            maxPoints: q.maxPoints,
            answer:
              (p.answers as any[]).find((a) => a.questionId === q.id)?.text ||
              "Javob berilmagan",
            version: p.version,
            number,
            graded: (
              p.grading as { questionId: string; manual?: boolean }[]
            ).some((g) => g.questionId === q.id && g.manual),
            points:
              (
                p.grading as {
                  questionId: string;
                  manual?: boolean;
                  points: number;
                }[]
              ).find((g) => g.questionId === q.id && g.manual)?.points ?? null,
          }));
      });
    const questionMap = new Map<
      string,
      { question: ExamQuestionSnapshot; numbers: Set<number> }
    >();
    for (const variant of variants)
      for (const [i, q] of (
        variant.questions as unknown as ExamQuestionSnapshot[]
      ).entries()) {
        const entry = questionMap.get(q.id);
        if (entry) entry.numbers.add(i + 1);
        else questionMap.set(q.id, { question: q, numbers: new Set([i + 1]) });
      }
    const questions = [...questionMap.values()].map(
      ({ question: q, numbers }) => {
        const responses = graded.flatMap((row) => {
          const p = attempts.find((p) => p.id === row.attemptId);
          return ((p?.grading as any[]) || []).filter(
            (g) => g.questionId === q.id,
          );
        });
        return {
          id: q.id,
          number: numbers.size === 1 ? [...numbers][0] : null,
          text: q.text,
          correctPercent: responses.length
            ? Math.round(
                (responses.filter((g) => g.points >= q.maxPoints).length *
                  100) /
                  responses.length,
              )
            : null,
        };
      },
    );
    const focus = await tx.auditEvent.groupBy({
      by: ["entityId"],
      where: {
        action: "EXAM_ATTEMPT_FOCUS",
        entityId: { in: attempts.map((p) => p.id) },
      },
      _count: { _all: true },
    });
    const enhanced = rows.map((row) => {
      const attempt = attempts.find((a) => a.id === row.attemptId),
        excused = absentExcuses.some(
          (ex) =>
            ex.studentId === row.studentId &&
            (ordinals.length
              ? ordinals.some((o) =>
                  excuseCovers(ex, dateOnly(examStamp(e.startsAt)), o.ordinal),
                )
              : excuseCovers(ex, dateOnly(examStamp(e.startsAt)), 1000)),
        );
      return {
        ...row,
        focusEvents: attempts
          .filter((a) => a.studentId === row.studentId)
          .reduce(
            (n, a) =>
              n + (focus.find((f) => f.entityId === a.id)?._count._all || 0),
            0,
          ),
        timedOut:
          e.mode === "ONLINE" &&
          !!attempt?.deadline &&
          !!attempt.submittedAt &&
          attempt.submittedAt >= attempt.deadline,
        minutes:
          attempt?.startedAt && attempt.submittedAt
            ? Math.max(
                0,
                Math.round(
                  (attempt.submittedAt.getTime() -
                    attempt.startedAt.getTime()) /
                    60000,
                ),
              )
            : null,
        excused: row.state === "ABSENT" && excused,
        retake: row.state === "ABSENT" ? (excused ? "AUTO" : "DEPUTY") : null,
      };
    });
    return {
      rows: enhanced,
      queue: gradingQueue.filter((q) => !q.graded),
      gradingQueue: e.status === "GRADING" ? gradingQueue : [],
      questionAnalysis: questions,
      distribution: distribution(values),
      stats: {
        total: rows.length,
        participated: rows.filter(
          (p) => !["ABSENT", "NOT_STARTED"].includes(p.state),
        ).length,
        graded: graded.length,
        average: values.length
          ? Math.round(
              (values.reduce((a, b) => a + b, 0) * 10) / values.length,
            ) / 10
          : null,
        highest: values.length ? Math.max(...values) : null,
        lowest: values.length ? Math.min(...values) : null,
        passed: values.filter((p) => p >= 56).length,
        pending: gradingQueue.filter((q) => !q.graded).length,
      },
      classes: [...new Set(rows.map((p) => p.classCode))].map((code) => {
        const vs = graded
          .filter((p) => p.classCode === code)
          .map((p) => p.percent!);
        return {
          code,
          average: vs.length
            ? Math.round((vs.reduce((a, b) => a + b, 0) * 10) / vs.length) / 10
            : null,
        };
      }),
      selectedQuestionIds: ((variants[0]?.questions || []) as any[]).map(
        (q) => q.id,
      ),
      variants: variants.map((v) => ({
        id: v.id,
        name: v.name,
        questionCount: (v.questions as any[]).length,
        maxPoints: v.maxPoints,
      })),
      questionCount: ((variants[0]?.questions || []) as any[]).length,
      maxPoints: variants[0]?.maxPoints ?? 100,
      scopes,
      a,
    };
  }
  calendar(r: AuthRequest, q: D.StudioCalendar) {
    return this.core.journal.read(r, async (tx) => {
      const a = await this.staff(tx, r),
        next = new Date(q.month + "-01T12:00:00Z");
      if (!Number.isFinite(next.getTime()))
        examFail("Kalendar oyi noto‘g‘ri.", 400);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const all = await tx.exam.findMany({
        where: {
          AND: [
            this.core.where(r, a),
            {
              startsAt: {
                gte: new Date(q.month + "-01T00:00:00+05:00"),
                lt: new Date(
                  next.toISOString().slice(0, 7) + "-01T00:00:00+05:00",
                ),
              },
              ...(q.subjectId ? { subjectId: q.subjectId } : {}),
              ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}),
              ...(q.termId ? { termId: q.termId } : {}),
              ...(q.status ? { status: q.status } : {}),
              ...(q.mode ? { mode: q.mode } : {}),
              ...(q.classId
                ? {
                    scopes: {
                      some: {
                        sourceId: q.classId,
                        schoolId: r.actor.schoolId,
                        ...(!a.manage ? { teacherId: a.staffId! } : {}),
                      },
                    },
                  }
                : {}),
              ...(q.q
                ? { name: { contains: q.q, mode: "insensitive" as const } }
                : {}),
            },
          ],
        },
        select: {
          id: true,
          name: true,
          startsAt: true,
          endsAt: true,
          status: true,
          kind: true,
          settings: true,
        },
        orderBy: { startsAt: "asc" },
        take: 501,
      });
      if (all.length > 500)
        examFail("Kalendar uchun fan yoki sinf tanlovini toraytiring.", 413);
      return {
        items: all
          .filter(
            (e) =>
              (!q.purpose || purposeOf(e as any) === q.purpose) &&
              (!q.listState || examListState(e) === q.listState) &&
              (q.tab === "ALL" ||
                (q.tab === "TODAY"
                  ? !["DRAFT", "CANCELLED", "ARCHIVED"].includes(e.status) &&
                    examStamp(e.startsAt) === schoolToday()
                  : q.tab === examListState(e))),
          )
          .map((e) => ({
            id: e.id,
            name: e.name,
            startsAt: e.startsAt,
            endsAt: e.endsAt,
            status: e.status,
          })),
      };
    });
  }
  list(r: AuthRequest, q: D.StudioList) {
    return this.core.journal.read(r, async (tx) => {
      const a = await this.staff(tx, r);
      const all = await tx.exam.findMany({
        where: {
          ...this.core.where(r, a),
          ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}),
          ...(q.termId ? { termId: q.termId } : {}),
        },
        orderBy: { startsAt: "desc" },
        take: 501,
      });
      if (all.length > 500) examFail("Davr filtrini tanlang.", 413);
      const subjects = await tx.subject.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: [...new Set(all.map((e) => e.subjectId))] },
        },
        select: { id: true, name: true },
      });
      const scopes = await tx.examScope.findMany({
        where: {
          schoolId: r.actor.schoolId,
          examId: { in: all.map((e) => e.id) },
          ...(!a.manage
            ? { teacherId: a.staffId!, exam: { subjectId: { in: a.subjects } } }
            : {}),
        },
        select: { examId: true, sourceId: true, name: true },
      });
      const now = new Date();
      const matches = all.filter(
        (e) =>
          (!q.q || normal(e.name).includes(normal(q.q))) &&
          (!q.subjectId || e.subjectId === q.subjectId) &&
          (!q.purpose || purposeOf(e) === q.purpose) &&
          (!q.status || e.status === q.status) &&
          (!q.mode || e.mode === q.mode) &&
          (!q.classId ||
            scopes.some((s) => s.examId === e.id && s.sourceId === q.classId)),
      );
      const today = (e: Exam) =>
        !["DRAFT", "CANCELLED", "ARCHIVED"].includes(e.status) &&
        examStamp(e.startsAt) === examStamp(now);
      const summary = {
        total: matches.length,
        planned: matches.filter((e) => examListState(e, now) === "PLANNED")
          .length,
        today: matches.filter(today).length,
        running: matches.filter((e) => examListState(e, now) === "RUNNING")
          .length,
        grading: matches.filter((e) => examListState(e, now) === "GRADING")
          .length,
        published: matches.filter((e) => examListState(e, now) === "PUBLISHED")
          .length,
      };
      const filtered = matches.filter(
        (e) =>
          (!q.listState || examListState(e, now) === q.listState) &&
          (q.tab === "ALL" ||
            (q.tab === "TODAY" && today(e)) ||
            (q.tab === "RESULTS" &&
              ["GRADING", "APPROVED", "PUBLISHED", "ARCHIVED"].includes(
                e.status,
              )) ||
            q.tab === examListState(e, now)),
      );
      const resultIds = filtered
        .filter(
          (e) =>
            ["GRADING", "APPROVED", "PUBLISHED", "ARCHIVED"].includes(
              e.status,
            ) &&
            (a.manage ||
              (a.subjects.includes(e.subjectId) &&
                scopes.some((scope) => scope.examId === e.id))),
        )
        .map((e) => e.id);
      let resultSummary = {
        exams: resultIds.length,
        total: 0,
        participated: 0,
        average: null as number | null,
        pending: 0,
        grading: filtered.filter(
          (e) => e.status === "GRADING" && resultIds.includes(e.id),
        ).length,
        unexcusedAbsent: 0,
      };
      if (resultIds.length) {
        const ids = Prisma.join(resultIds.map((id) => Prisma.sql`${id}::uuid`));
        const [aggregate] = await tx.$queryRaw<
          {
            total: number;
            participated: number;
            average: number | null;
            pending: number;
            unexcusedAbsent: number;
          }[]
        >(Prisma.sql`
   WITH periods AS (
    SELECT e.id,e."retakeRule",(e."startsAt" AT TIME ZONE 'Asia/Tashkent')::date AS day,
      ARRAY(SELECT DISTINCT b.ordinal FROM "BellSlot" b WHERE b."schoolId"=e."schoolId"
        AND b.weekday=extract(isodow FROM e."startsAt" AT TIME ZONE 'Asia/Tashkent')
        AND b."startMinute"<=extract(hour FROM e."startsAt" AT TIME ZONE 'Asia/Tashkent')*60+extract(minute FROM e."startsAt" AT TIME ZONE 'Asia/Tashkent')
        AND b."endMinute">extract(hour FROM e."startsAt" AT TIME ZONE 'Asia/Tashkent')*60+extract(minute FROM e."startsAt" AT TIME ZONE 'Asia/Tashkent')) AS ordinals
    FROM "Exam" e WHERE e."schoolId"=${r.actor.schoolId} AND e.id IN (${ids})
   ), pupils AS (
    SELECT p."examId",p."studentId",e."retakeRule",e.day,e.ordinals FROM "ExamParticipant" p
    JOIN "ExamScope" sc ON sc.id=p."scopeId" AND sc."schoolId"=p."schoolId" JOIN periods e ON e.id=p."examId"
    WHERE p."schoolId"=${r.actor.schoolId} ${a.manage ? Prisma.empty : Prisma.sql`AND sc."teacherId"=${a.staffId}::uuid`}
   ), scored AS (
    SELECT p.*,
      EXISTS(SELECT 1 FROM "ExamAttempt" a WHERE a."examId"=p."examId" AND a."studentId"=p."studentId" AND a."schoolId"=${r.actor.schoolId} AND a.state NOT IN('GRADED','ABSENT')) AS pending,
      EXISTS(SELECT 1 FROM "ExamAttempt" a WHERE a."examId"=p."examId" AND a."studentId"=p."studentId" AND a."schoolId"=${r.actor.schoolId} AND a.state NOT IN('CREATED','ABSENT')) AS participated,
      EXISTS(SELECT 1 FROM "ExamAttempt" a WHERE a."examId"=p."examId" AND a."studentId"=p."studentId" AND a."schoolId"=${r.actor.schoolId} AND a.state='ABSENT') AS absent,
      EXISTS(SELECT 1 FROM "StudentExcuse" x CROSS JOIN LATERAL unnest(CASE WHEN cardinality(p.ordinals)=0 THEN ARRAY[1000] ELSE p.ordinals END) o(ordinal)
        WHERE x."schoolId"=${r.actor.schoolId} AND x."studentId"=p."studentId" AND x.status IN('APPROVED','ENDED') AND x."cancelledAt" IS NULL
        AND x."startDate"<=p.day AND x."endDate">=p.day AND (cardinality(x.ordinals)=0 OR o.ordinal=ANY(x.ordinals))
        AND (x."endedOn" IS NULL OR x."endedOn">p.day OR x."endedOn"=p.day AND x."endedOrdinal">o.ordinal)) AS excused,
      (SELECT a.percent FROM "ExamAttempt" a WHERE a."examId"=p."examId" AND a."studentId"=p."studentId" AND a."schoolId"=${r.actor.schoolId} AND a.state='GRADED'
        ORDER BY CASE WHEN p."retakeRule"='BEST' THEN a.percent ELSE 0 END DESC,a.number DESC LIMIT 1) AS percent FROM pupils p
   )
   SELECT count(*)::int AS total,count(*) FILTER(WHERE participated)::int AS participated,round(avg(percent) FILTER(WHERE NOT pending),1)::float8 AS average,
    count(*) FILTER(WHERE NOT pending AND percent IS NULL AND absent AND NOT excused)::int AS "unexcusedAbsent",
    (SELECT count(*)::int FROM pupils p JOIN "ExamAttempt" a ON a."examId"=p."examId" AND a."studentId"=p."studentId" AND a."schoolId"=${r.actor.schoolId}
      JOIN "ExamVariant" v ON v.id=a."variantId" AND v."schoolId"=a."schoolId" CROSS JOIN LATERAL jsonb_array_elements(v.questions) question
      WHERE a.state='SUBMITTED' AND question->>'kind'='WRITTEN' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.grading) g WHERE g->>'questionId'=question->>'id' AND g->>'manual'='true')) AS pending FROM scored`);
        resultSummary = { ...resultSummary, ...aggregate };
      }
      if (q.tab !== "RESULTS") {
        const order = [
          "RUNNING",
          "PLANNED",
          "DRAFT",
          "GRADING",
          "PUBLISHED",
          "CANCELLED",
          "ARCHIVED",
        ];
        filtered.sort((a, b) => {
          const state = examListState(a, now);
          return (
            order.indexOf(state) - order.indexOf(examListState(b, now)) ||
            (state === "PLANNED"
              ? a.startsAt.getTime() - b.startsAt.getTime()
              : b.startsAt.getTime() - a.startsAt.getTime())
          );
        });
      }
      const selected = filtered.slice((q.page - 1) * 25, q.page * 25);
      const items = [];
      for (const e of selected) {
        const stats = await this.analytics(tx, r, e);
        items.push({
          id: e.id,
          name: e.name,
          kind: e.kind,
          purpose: purposeOf(e),
          mode: e.mode,
          status: e.status,
          listState: examListState(e, now),
          version: e.version,
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          duration: e.duration,
          subjectId: e.subjectId,
          subject: subjects.find((s) => s.id === e.subjectId)?.name || "",
          scopes: scopes.filter((s) => s.examId === e.id),
          countInJournal: e.countInJournal,
          transferred:
            e.countInJournal &&
            ["APPROVED", "PUBLISHED", "ARCHIVED"].includes(e.status),
          stats: allowedOperationalPage(r, "exams", "results") ? stats.stats : { total: 0, participated: 0, graded: 0, average: null, highest: null, lowest: null, passed: 0, pending: 0 },
          distribution: allowedOperationalPage(r, "exams", "results") ? stats.distribution : [],
          questionCount: stats.questionCount,
          maxPoints: stats.maxPoints,
        });
      }
      return {
        items,
        total: filtered.length,
        page: q.page,
        hasNext: q.page * 25 < filtered.length,
        summary,
        resultSummary,
        manage: a.manage,
        role: r.actor.role,
      };
    });
  }
  detail(r: AuthRequest, id: string) {
    return this.core.journal.read(r, async (tx) => {
      const a = await this.staff(tx, r),
        e = await this.core.exam(tx, r, id, a),
        data = await this.analytics(tx, r, e);
      const { a: access, ...rest } = data;
      const results = allowedOperationalPage(r, "exams", "results");
      const questions = allowedOperationalPage(r, "exams", "questions");
      const subject = await tx.subject.findFirst({
        where: { id: e.subjectId, schoolId: r.actor.schoolId },
        select: { name: true },
      });
      return {
        exam: {
          ...e,
          schoolId: undefined,
          createdById: undefined,
          requestKey: undefined,
          subjectName: subject?.name || "",
          purpose: purposeOf(e),
          settings: settingsOf(e),
        },
        ...rest,
        ...(!results ? {
          rows: [], queue: [], gradingQueue: [], questionAnalysis: [], distribution: [],
          stats: { total: 0, participated: 0, graded: 0, average: null, highest: null, lowest: null, passed: 0, pending: 0 },
          classes: [],
        } : {}),
        ...(!questions ? { selectedQuestionIds: [], questionAnalysis: [] } : {}),
        manage: a.manage,
        correctionRequired:
          e.status === "GRADING" &&
          !!(await tx.examDecision.count({
            where: { schoolId: r.actor.schoolId, examId: id, kind: "APPROVED" },
          })),
        canGrade:
          allowedOperationalPage(r, "exams", "results", "update") && (a.manage ||
          (!!a.staffId &&
            data.scopes.length > 0 &&
            a.subjects.includes(e.subjectId))),
        transferred:
          e.countInJournal &&
          ["APPROVED", "PUBLISHED", "ARCHIVED"].includes(e.status),
      };
    });
  }
  grade(r: AuthRequest, id: string, b: D.QueueGrade) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.staff(tx, r),
        e = await this.core.exam(tx, r, id, a),
        attempt = await tx.examAttempt.findFirst({
          where: { id: b.attemptId, examId: id, schoolId: r.actor.schoolId },
        });
      if (!a.manage && !a.subjects.includes(e.subjectId))
        throw new ForbiddenException();
      if (!attempt) throw new NotFoundException();
      await this.attempts.pupil(tx, r, e, a, attempt.studentId, true);
      await this.core.openPeriod(tx, e);
      if (
        e.status !== "GRADING" ||
        !["SUBMITTED", "GRADED"].includes(attempt.state)
      )
        examFail("Baholash navbati ochiq emas.");
      if (
        attempt.state === "GRADED" &&
        (await tx.examAttempt.count({
          where: {
            schoolId: r.actor.schoolId,
            examId: id,
            studentId: attempt.studentId,
            number: { gt: attempt.number },
          },
        }))
      )
        examFail(
          "Eski urinishni o‘zgartirib bo‘lmaydi. Joriy urinishni oching.",
        );
      this.core.version(attempt, b.version);
      const variant = await tx.examVariant.findFirstOrThrow({
          where: {
            id: attempt.variantId,
            schoolId: r.actor.schoolId,
            examId: id,
          },
        }),
        questions = variant.questions as unknown as ExamQuestionSnapshot[];
      const q = questions.find(
        (q) => q.id === b.questionId && q.kind === "WRITTEN",
      );
      if (!q || b.points > q.maxPoints) examFail("Savol bali noto‘g‘ri.", 400);
      if (
        (await tx.examDecision.count({
          where: { examId: id, kind: "APPROVED" },
        })) &&
        !b.reason.trim()
      )
        examFail("Tuzatish sababini yozing.", 400);
      const grading = attempt.grading as {
        questionId: string;
        points: number;
        manual?: boolean;
      }[];
      const manual = grading
        .filter((g) => g.manual && g.questionId !== q.id)
        .map((g) => ({ questionId: g.questionId, points: g.points }));
      manual.push({ questionId: q.id, points: b.points });
      const result = pointsOf(
        questions,
        attempt.answers as unknown as ExamAnswer[],
        manual,
      );
      const enriched = result.grading.map((g) => ({
        ...g,
        ...(manual.some((m) => m.questionId === g.questionId)
          ? { manual: true }
          : {}),
      }));
      const saved = await tx.examAttempt.update({
        where: { id: attempt.id, version: attempt.version },
        data: {
          grading: examJson(enriched),
          rawScore: result.rawScore,
          percent: result.percent,
          state: result.rawScore === null ? "SUBMITTED" : "GRADED",
          version: { increment: 1 },
        },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_ATTEMPT_GRADED",
        attempt.id,
        {
          examId: id,
          questionId: q.id,
          points: b.points,
          state: saved.state,
          version: saved.version,
        },
        {
          points:
            grading.find((g) => g.questionId === q.id && g.manual)?.points ??
            null,
          state: attempt.state,
          version: attempt.version,
        },
        b.reason,
      );
      return { ok: true };
    });
  }
  focus(r: AuthRequest, id: string) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.core.access(tx, r);
      if (r.actor.role !== "STUDENT") throw new ForbiddenException();
      const attempt = await tx.examAttempt.findFirst({
        where: {
          id,
          schoolId: r.actor.schoolId,
          studentId: { in: a.studentIds },
        },
      });
      if (!attempt) throw new NotFoundException();
      const e = await this.core.exam(tx, r, attempt.examId, a);
      if (
        !settingsOf(e).trackFocus ||
        attempt.state !== "ACTIVE" ||
        !attempt.deadline ||
        attempt.deadline <= new Date()
      )
        examFail("Qayd etish yopilgan.");
      if (
        (await tx.auditEvent.count({
          where: { entityId: id, action: "EXAM_ATTEMPT_FOCUS" },
        })) >= 100
      )
        examFail("Qayd chegarasi oshdi.", 429);
      await this.core.record(tx, r, "EXAM_ATTEMPT_FOCUS", id, { examId: e.id });
      return { ok: true };
    });
  }
  reopen(r: AuthRequest, id: string, b: ExamReason) {
    return this.core.journal.transaction(r, async (tx) => {
      const a = await this.staff(tx, r),
        e = await this.core.exam(tx, r, id, a);
      this.core.version(e, b.version);
      await this.core.openPeriod(tx, e);
      if (!["APPROVED", "PUBLISHED", "ARCHIVED"].includes(e.status))
        examFail("Tasdiqlangan natijani tanlang.");
      const own = await tx.examScope.findMany({
        where: { examId: id, schoolId: r.actor.schoolId },
        select: { teacherId: true },
      });
      if (
        !a.manage &&
        (!a.subjects.includes(e.subjectId) ||
          own.some((s) => s.teacherId !== a.staffId))
      )
        throw new ForbiddenException();
      if (!a.manage && !correctionOpen(examStamp(e.startsAt), 3))
        examFail(
          "3 kunlik tuzatish muddati tugagan. Zavuch imtihonni sabab bilan qayta ochishi kerak.",
          403,
        );
      await tx.examDecision.create({
        data: {
          schoolId: r.actor.schoolId,
          examId: id,
          kind: "REOPENED",
          snapshot: [],
          reason: b.reason,
          createdById: r.actor.id,
          revision: e.version + 1,
        },
      });
      await tx.exam.update({
        where: { id },
        data: { status: "GRADING", version: { increment: 1 } },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_REOPENED",
        id,
        { status: "GRADING" },
        { status: e.status },
        b.reason,
      );
      return { ok: true };
    });
  }
  archive(r: AuthRequest, id: string, b: ExamReason) {
    return this.core.journal.transaction(r, async (tx) => {
      await this.manager(tx, r);
      const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
      this.core.version(e, b.version);
      if (!["PUBLISHED", "APPROVED"].includes(e.status))
        examFail("Faqat yakunlangan imtihon arxivlanadi.");
      await tx.exam.update({
        where: { id },
        data: { status: "ARCHIVED", version: { increment: 1 } },
      });
      await this.core.record(
        tx,
        r,
        "EXAM_ARCHIVED",
        id,
        { status: "ARCHIVED" },
        { status: e.status },
        b.reason,
      );
      return { ok: true };
    });
  }
  async exportResults(r: AuthRequest, q: D.StudioList) {
    const rows = [];
    let page = 1,
      more = true;
    while (more) {
      const data = await this.list(r, { ...q, page, tab: "RESULTS" });
      rows.push(...data.items);
      more = data.hasNext;
      page++;
    }
    await this.core.journal.transaction(r, async (tx) => {
      await this.staff(tx, r);
      await this.core.record(tx, r, "EXAM_RESULTS_EXPORTED", r.actor.schoolId, {
        rows: rows.length,
      });
    });
    return zipParts(
      workbookParts([
        {
          name: "Natijalar",
          xml: worksheet(
            [
              [
                "Imtihon",
                "Sinf",
                "Sana",
                "Qatnashdi",
                "Jami",
                "O‘rtacha",
                "Holat",
              ],
              ...rows.map((e) => [
                e.name,
                e.scopes.map((s) => s.name).join(", "),
                examStamp(e.startsAt),
                String(e.stats.participated),
                String(e.stats.total),
                e.stats.average === null ? "" : String(e.stats.average),
                e.status,
              ]),
            ],
            [50, 20, 18, 15, 15, 15, 25],
          ),
        },
      ]),
    );
  }
  transfer(r: AuthRequest, id: string, b: ExamReason) {
    return this.core.journal.transaction(r, async (tx) => {
      await this.manager(tx, r);
      const approved = await this.exams.decideIn(tx, r, id, "approve", b);
      return this.exams.decideIn(tx, r, id, "publish", {
        version: approved.version,
        reason: b.reason,
      });
    });
  }
  async levelPreview(r: AuthRequest, id: string, b: D.TransferLevel) {
    const rows = await this.core.journal.read(r, async (tx) => {
      await this.manager(tx, r);
      const e = await this.core.exam(tx, r, id, await this.core.access(tx, r));
      if (
        purposeOf(e) !== "LEVEL" ||
        !["APPROVED", "PUBLISHED", "ARCHIVED"].includes(e.status)
      )
        examFail("Tasdiqlangan daraja testi kerak.");
      const s = await tx.groupScheme.findFirst({
        where: {
          id: b.schemeId,
          schoolId: r.actor.schoolId,
          subjectId: e.subjectId,
          academicYearId: e.academicYearId,
          mode: "LEVEL_GROUP",
          active: true,
          deletedAt: null,
        },
      });
      if (!s) throw new NotFoundException();
      return (await this.exams.resultRows(tx, e))
        .filter((p) => p.state === "GRADED")
        .map((p) => [p.studentNo, "", String(p.percent)]);
    });
    const bytes = await zipParts(templateParts(rows, "level-results"));
    return this.levels.importPreview(
      r,
      b.schemeId,
      {
        buffer: bytes,
        size: bytes.length,
        originalname: "imtihon-daraja.xlsx",
      },
      b.date,
    );
  }
}
