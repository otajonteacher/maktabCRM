import {employeeGrant,hasEmployeeGrant} from "./delegated-access";
import { CanActivate, ExecutionContext } from "@nestjs/common";
import { canonical, digest } from "./crypto";
import { QuestionBatch } from "./exam-studio-dto";
import { schoolToday, dateOnly } from "./student-rules";
import { brandImage } from "./branding";
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, Exam, ExamScope } from "@prisma/client";
import { JournalService } from "./journal";
import { AuthRequest } from "./security";
import { ExamError, examFail, examStamp } from "./exam-rules";
import { ExamQuery, QuestionQuery, QuestionBody } from "./exam-dto";
export type ExamTx = Prisma.TransactionClient;
export const examJson = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const examName = (p: {
  lastName: string;
  firstName: string;
  middleName: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
export type ExamAccess = {
  manage: boolean;
  staffId: string | null;
  studentIds: string[];
  subjects: string[];
};
const questionImages = new Set<string>();
export const bankSelect = {
  code: true,
  status: true,
  explanation: true,
  answerData: true,
  image: true,
  createdById: true,
  id: true,
  subjectId: true,
  grade: true,
  topic: true,
  difficulty: true,
  kind: true,
  text: true,
  options: true,
  answer: true,
  maxPoints: true,
  active: true,
  version: true,
} as const;
export const legacyBank = (q: any) =>
  Object.fromEntries(
    Object.entries(q).filter(
      ([k]) =>
        ![
          "createdById",
          "code",
          "status",
          "explanation",
          "answerData",
          "image",
        ].includes(k),
    ),
  );
export const examSummary = {
  id: true,
  name: true,
  kind: true,
  mode: true,
  academicYearId: true,
  termId: true,
  subjectId: true,
  startsAt: true,
  endsAt: true,
  duration: true,
  status: true,
  passingPercent: true,
  maximumAttempts: true,
  retakeRule: true,
  countInJournal: true,
  assessmentKind: true,
  roomId: true,
  invigilatorId: true,
  version: true,
} as const;
@Injectable()
export class ExamCore {
  constructor(readonly journal: JournalService) {}
  admin(r: AuthRequest) {
    if (!["DIRECTOR", "ASSISTANT"].includes(r.actor.role) && !r.permissions?.some(g=>g.module==='exams'&&g.delegated&&g.read&&g.scope==='ALL'))
      throw new ForbiddenException();
  }
  record(
    tx: ExamTx,
    r: AuthRequest,
    action: string,
    id: string,
    after: unknown,
    before?: unknown,
    reason?: string,
  ) {
    return this.journal.record(tx, r, action, id, after, before, reason);
  }
  async access(tx: ExamTx, r: AuthRequest): Promise<ExamAccess> {
    const granted=await employeeGrant(tx,r,'exams');
    if(granted?.scope==='ALL')return {manage:true,staffId:null,studentIds:[],subjects:[]};
    if (r.actor.role === "DIRECTOR")
      return { manage: true, staffId: null, studentIds: [], subjects: [] };
    if (r.actor.role === "ASSISTANT") {
      if (
        await tx.staffProfile.count({
          where: {
            schoolId: r.actor.schoolId,
            userId: r.actor.id,
            active: true,
            staffType: "OIBDO",
            employmentStatus: "ACTIVE",
            startDate: { lte: dateOnly(schoolToday()) },
            OR: [
              { endDate: null },
              { endDate: { gte: dateOnly(schoolToday()) } },
            ],
          },
        })
      )
        return { manage: true, staffId: null, studentIds: [], subjects: [] };
      throw new ForbiddenException();
    }
    if (r.actor.role === "TEACHER") {
      const staff = await tx.staffProfile.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          active: true,
          kind: "TEACHER",
          employmentStatus: { in: ["ACTIVE", "PROBATION"] },
          startDate: { lte: dateOnly(schoolToday()) },
          OR: [
            { endDate: null },
            { endDate: { gte: dateOnly(schoolToday()) } },
          ],
        },
        select: {
          id: true,
          subjects: { where: { active: true }, select: { subjectId: true } },
        },
      });
      if (staff)
        return {
          manage: false,
          staffId: staff.id,
          studentIds: [],
          subjects: staff.subjects.map((s) => s.subjectId),
        };
    }
    if (r.actor.role === "STUDENT") {
      const student = await tx.student.findFirst({
        where: { schoolId: r.actor.schoolId, userId: r.actor.id },
        select: { id: true },
      });
      if (student)
        return {
          manage: false,
          staffId: null,
          studentIds: [student.id],
          subjects: [],
        };
    }
    if (r.actor.role === "PARENT") {
      const now = new Date(),
        links = await tx.studentGuardian.findMany({
          where: {
            schoolId: r.actor.schoolId,
            cabinetAccess: true,
            guardian: {
              schoolId: r.actor.schoolId,
              userId: r.actor.id,
              active: true,
              cabinetBlocked: false,
              deletedAt: null,
              mergedIntoId: null,
            },
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
          },
          select: { studentId: true },
          take: 101,
        });
      if (links.length > 100)
        examFail("Bog‘langan o‘quvchilar soni chegaradan oshgan.", 400);
      return {
        manage: false,
        staffId: null,
        studentIds: links.map((l) => l.studentId),
        subjects: [],
      };
    }
    throw new ForbiddenException();
  }
  where(r: AuthRequest, a: ExamAccess): Prisma.ExamWhereInput {
    return {
      schoolId: r.actor.schoolId,
      ...(a.manage
        ? {}
        : a.staffId
          ? {
              OR: [
                {
                  AND: [
                    { subjectId: { in: a.subjects } },
                    {
                      scopes: {
                        some: {
                          schoolId: r.actor.schoolId,
                          teacherId: a.staffId,
                        },
                      },
                    },
                  ],
                },
                { invigilatorId: a.staffId },
              ],
            }
          : {
              status: { notIn: ["DRAFT", "CANCELLED"] },
              participants: {
                some: {
                  schoolId: r.actor.schoolId,
                  studentId: { in: a.studentIds },
                },
              },
            }),
    };
  }
  async exam(tx: ExamTx, r: AuthRequest, id: string, a: ExamAccess) {
    const e = await tx.exam.findFirst({ where: { id, ...this.where(r, a) } });
    if (!e) throw new NotFoundException();
    return e;
  }
  version(
    e: {
      version: number;
    },
    version: number,
  ) {
    if (e.version !== version) examFail("Ma’lumot yangilangan. Qayta oching.");
  }
  async scope(
    tx: ExamTx,
    r: AuthRequest,
    id: string,
    e: Pick<Exam, "subjectId" | "academicYearId" | "startsAt">,
  ) {
    const sid = r.actor.schoolId,
      date = new Date(examStamp(e.startsAt));
    const plan = await tx.classTeachingPlan.findFirst({
      where: {
        id,
        schoolId: sid,
        mode: "WHOLE_CLASS",
        subjectId: e.subjectId,
        startDate: { lte: date },
        endDate: { gt: date },
        schoolClass: {
          schoolId: sid,
          academicYearId: e.academicYearId,
          active: true,
        },
      },
      include: { schoolClass: { select: { code: true } } },
    });
    if (plan?.teacherId)
      return {
        sourceId: id,
        mode: "WHOLE_CLASS",
        name: plan.schoolClass.code,
        teacherId: plan.teacherId,
        classId: plan.classId,
      };
    const group = await tx.teachingGroup.findFirst({
      where: {
        id,
        schoolId: sid,
        active: true,
        deletedAt: null,
        startDate: { lte: date },
        endDate: { gt: date },
        scheme: {
          schoolId: sid,
          subjectId: e.subjectId,
          academicYearId: e.academicYearId,
          active: true,
          deletedAt: null,
          startDate: { lte: date },
          endDate: { gt: date },
        },
      },
      include: { scheme: { select: { mode: true } } },
    });
    if (!group)
      examFail("Sinf yoki guruhning fan rejasi shu sanada amal qilmaydi.", 400);
    const teachers = await tx.groupTeacherAssignment.findMany({
      where: {
        schoolId: sid,
        groupId: id,
        startDate: { lte: date },
        endDate: { gt: date },
      },
      select: { teacherId: true },
      take: 2,
    });
    if (teachers.length !== 1)
      examFail(
        "Guruhga shu sana uchun bitta o‘qituvchi biriktirilishi kerak.",
        400,
      );
    return {
      sourceId: id,
      mode: group.scheme.mode,
      name: group.name,
      teacherId: teachers[0].teacherId,
      classId: null,
    };
  }
  async openPeriod(tx: ExamTx, e: Exam) {
    if (
      !(await tx.term.count({
        where: {
          id: e.termId,
          schoolId: e.schoolId,
          academicYearId: e.academicYearId,
          status: { not: "CLOSED" },
          academicYear: { status: { notIn: ["CLOSED", "ARCHIVED"] } },
        },
      }))
    )
      examFail(
        "Chorak yoki o‘quv yili yopilgan. Avval vakolat bilan qayta oching.",
      );
  }
  async teacher(
    tx: ExamTx,
    r: AuthRequest,
    id: string,
    subjectId: string,
    date: Date,
  ) {
    if (
      !(await tx.staffProfile.count({
        where: {
          id,
          schoolId: r.actor.schoolId,
          active: true,
          kind: "TEACHER",
          startDate: { lte: date },
          OR: [{ endDate: null }, { endDate: { gte: date } }],
          subjects: {
            some: { schoolId: r.actor.schoolId, subjectId, active: true },
          },
        },
      }))
    )
      examFail("Fan bo‘yicha faol, malakali o‘qituvchi kerak.", 400);
  }
  async roster(tx: ExamTx, r: AuthRequest, e: Exam, scopes: ExamScope[]) {
    const stamp = examStamp(e.startsAt),
      date = new Date(stamp),
      result: {
        scopeId: string;
        studentId: string;
        classId: string;
        classCode: string;
        studentName: string;
        studentNo: string;
      }[] = [],
      seen = new Set<string>();
    const queries: Prisma.Sql[] = [];
    for (const [ordinal, scope] of scopes.entries()) {
      const source = await this.scope(tx, r, scope.sourceId, e);
      if (source.teacherId !== scope.teacherId)
        examFail("O‘qituvchi biriktiruvi o‘zgargan. Qoralamani yangilang.");
      await this.teacher(tx, r, scope.teacherId, e.subjectId, date);
      // Fetch flat, bounded snapshots in one round trip. Source and teacher
      // eligibility still run above under the same school transaction lock.
      // LIMIT 1 keeps the unique-ID lookups ahead of school/status filters:
      // fresh bulk data must not cause repeated scans of a status index.
      queries.push(Prisma.sql`
                SELECT ${ordinal}::integer AS ordinal,ce."studentId",ce."classId",c.code AS "classCode",
                       s."studentNo",s."lastName",s."firstName",s."middleName"
                FROM "ClassEnrollment" ce
                JOIN LATERAL (
                    SELECT "studentNo","lastName","firstName","middleName","schoolId",status
                    FROM "Student" WHERE id=ce."studentId" LIMIT 1
                ) s ON s."schoolId"=ce."schoolId" AND s.status IN ('ACTIVE','PROBATION')
                JOIN LATERAL (
                    SELECT code,"schoolId" FROM "SchoolClass" WHERE id=ce."classId" LIMIT 1
                ) c ON c."schoolId"=ce."schoolId"
                WHERE ce."schoolId"=${r.actor.schoolId} AND ce."startDate"<=${stamp}::date AND ce."endDate">${stamp}::date
                  AND ${
                    source.classId
                      ? Prisma.sql`ce."classId"=${source.classId}::uuid`
                      : Prisma.sql`EXISTS (
                      SELECT 1 FROM "GroupMember" gm WHERE gm."enrollmentId"=ce.id AND gm."schoolId"=ce."schoolId"
                      AND gm."groupId"=${scope.sourceId}::uuid AND gm."startDate"<=${stamp}::date AND gm."endDate">${stamp}::date
                  )`
                  }`);
    }
    if (!queries.length) return result;
    const students = await tx.$queryRaw<
      {
        ordinal: number;
        studentId: string;
        classId: string;
        classCode: string;
        studentNo: string;
        lastName: string;
        firstName: string;
        middleName: string;
      }[]
    >(
      Prisma.sql`SELECT * FROM (${Prisma.join(queries, " UNION ALL ")}) roster ORDER BY ordinal LIMIT 5001`,
    );
    const byScope = new Map<number, typeof students>();
    for (const student of students) {
      const rows = byScope.get(student.ordinal) || [];
      rows.push(student);
      byScope.set(student.ordinal, rows);
    }
    for (const [ordinal, scope] of scopes.entries()) {
      const students = byScope.get(ordinal) || [];
      if (!students.length)
        examFail(scope.name + " uchun o‘quvchilar topilmadi.", 400);
      for (const s of students) {
        if (seen.has(s.studentId))
          examFail(
            "O‘quvchi ikki tanlangan guruhga kiradi. Qamrovni aniqlashtiring.",
            400,
          );
        seen.add(s.studentId);
        result.push({
          scopeId: scope.id,
          studentId: s.studentId,
          classId: s.classId,
          classCode: s.classCode,
          studentName: examName(s),
          studentNo: s.studentNo,
        });
      }
      if (result.length > 5000)
        examFail(
          "Bitta imtihonda eng ko‘pi 5 000 o‘quvchi bo‘lishi mumkin.",
          400,
        );
    }
    return result;
  }
  async retakeConflict(
    tx: ExamTx,
    r: AuthRequest,
    from: Date,
    until: Date,
    studentIds: string[],
    teacherIds: string[],
    roomId: string | null,
    exclude: string,
  ) {
    return !!(await tx.examAttempt.count({
      where: {
        schoolId: r.actor.schoolId,
        examId: { not: exclude },
        availableFrom: { lt: until },
        availableUntil: { gt: from },
        state: { in: ["CREATED", "ACTIVE"] },
        exam: { status: { notIn: ["DRAFT", "CANCELLED"] } },
        OR: [
          { studentId: { in: studentIds } },
          {
            exam: {
              OR: [
                ...(roomId ? [{ roomId }] : []),
                { invigilatorId: { in: teacherIds } },
                { scopes: { some: { teacherId: { in: teacherIds } } } },
              ],
            },
          },
        ],
      },
    }));
  }
  async catalog(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage && !a.staffId)
        return {
          manage: false,
          role: r.actor.role,
          serverNow: new Date(),
          years: [],
          terms: [],
          subjects: [],
          courses: [],
          rooms: [],
          teachers: [],
          lessons: [],
        };
      const sid = r.actor.schoolId,
        years = await tx.academicYear.findMany({
          where: { schoolId: sid, status: { notIn: ["CLOSED", "ARCHIVED"] } },
          select: { id: true, name: true, startDate: true, endDate: true },
          take: 30,
          orderBy: { startDate: "desc" },
        });
      const terms = await tx.term.findMany({
        where: {
          schoolId: sid,
          academicYearId: { in: years.map((y) => y.id) },
        },
        select: {
          id: true,
          name: true,
          academicYearId: true,
          startDate: true,
          endDate: true,
          status: true,
        },
        orderBy: { order: "asc" },
        take: 150,
      });
      const subjects = await tx.subject.findMany({
        where: {
          schoolId: sid,
          active: true,
          ...(!a.manage ? { id: { in: a.subjects } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
        take: 501,
      });
      if (subjects.length > 500) examFail("Fanlar tanlovini toraytiring.", 400);
      const enrollmentWhere = {
        schoolId: sid,
        startDate: { lte: dateOnly(schoolToday()) },
        endDate: { gt: dateOnly(schoolToday()) },
        student: {
          schoolId: sid,
          status: { in: ["ACTIVE", "PROBATION"] as ("ACTIVE" | "PROBATION")[] },
        },
      };
      const plans = await tx.classTeachingPlan.findMany({
        where: {
          schoolId: sid,
          mode: "WHOLE_CLASS",
          ...(!a.manage ? { teacherId: a.staffId! } : {}),
          schoolClass: { academicYearId: { in: years.map((y) => y.id) } },
        },
        select: {
          id: true,
          subjectId: true,
          startDate: true,
          endDate: true,
          schoolClass: {
            select: {
              code: true,
              academicYearId: true,
              _count: { select: { enrollments: { where: enrollmentWhere } } },
            },
          },
          teacherId: true,
        },
        take: 5001,
      });
      const groups = await tx.teachingGroup.findMany({
        where: {
          schoolId: sid,
          active: true,
          deletedAt: null,
          ...(!a.manage
            ? {
                teachers: {
                  some: {
                    teacherId: a.staffId!,
                    startDate: { lte: dateOnly(schoolToday()) },
                    endDate: { gt: dateOnly(schoolToday()) },
                  },
                },
              }
            : {}),
          scheme: {
            academicYearId: { in: years.map((y) => y.id) },
            active: true,
            deletedAt: null,
          },
        },
        select: {
          id: true,
          name: true,
          _count: {
            select: {
              members: {
                where: {
                  schoolId: sid,
                  startDate: { lte: dateOnly(schoolToday()) },
                  endDate: { gt: dateOnly(schoolToday()) },
                  enrollment: enrollmentWhere,
                },
              },
            },
          },
          scheme: {
            select: { subjectId: true, academicYearId: true, mode: true },
          },
        },
        take: 5001,
      });
      if (plans.length > 5000 || groups.length > 5000)
        examFail("Fan rejalari tanlovi chegaradan oshdi.", 400);
      const rooms = await tx.room.findMany({
        where: { schoolId: sid, active: true },
        select: { id: true, name: true },
        take: 500,
      });
      const teachers = await tx.staffProfile.findMany({
        where: { schoolId: sid, active: true, kind: "TEACHER" },
        select: { id: true, lastName: true, firstName: true, middleName: true },
        take: 1000,
      });
      const lessons: unknown[] = [];
      return {
        manage: a.manage,
        operations: Object.fromEntries(['create','update','archive','approve','export'].map(k=>[k,hasEmployeeGrant(r,'exams')?hasEmployeeGrant(r,'exams',k as any):!!(r.permissions?.find(g=>g.module==='exams') as any)?.[k]])),
        canCreate: true,
        bank: true,
        role: r.actor.role,
        serverNow: new Date(),
        years,
        terms,
        subjects,
        rooms,
        teachers: teachers.map((t) => ({ id: t.id, name: examName(t) })),
        lessons,
        courses: [
          ...plans.map((p) => ({
            id: p.id,
            name: p.schoolClass.code,
            studentCount:
              a.manage ||
              (p.startDate <= dateOnly(schoolToday()) &&
                p.endDate > dateOnly(schoolToday()))
                ? p.schoolClass._count.enrollments
                : undefined,
            subjectId: p.subjectId,
            academicYearId: p.schoolClass.academicYearId,
            mode: "WHOLE_CLASS",
          })),
          ...groups.map((g) => ({
            id: g.id,
            name: g.name,
            studentCount: g._count.members,
            ...g.scheme,
          })),
        ],
      };
    });
  }
  async lessonOptions(r: AuthRequest, sourceId: string, termId: string) {
    this.admin(r);
    return this.journal.read(r, async (tx) => {
      const rows = await tx.journalLesson.findMany({
        where: {
          schoolId: r.actor.schoolId,
          scopeId: sourceId,
          termId,
          cancelled: false,
        },
        select: {
          id: true,
          scopeId: true,
          subjectId: true,
          termId: true,
          date: true,
          scopeName: true,
        },
        orderBy: [{ date: "desc" }, { id: "desc" }],
        take: 1001,
      });
      if (rows.length > 1000) examFail("Darslar soni chegaradan oshdi.", 400);
      return { items: rows };
    });
  }
  async questions(r: AuthRequest, q: QuestionQuery) {
    this.admin(r);
    return this.journal.read(r, async (tx) => {
      const where: Prisma.ExamQuestionWhereInput = {
        schoolId: r.actor.schoolId,
        ...(q.subjectId ? { subjectId: q.subjectId } : {}),
        ...(q.grade ? { grade: q.grade } : {}),
        ...(q.difficulty ? { difficulty: q.difficulty } : {}),
        ...(q.topic
          ? { topic: { contains: q.topic, mode: "insensitive" } }
          : {}),
        ...(q.q ? { text: { contains: q.q, mode: "insensitive" } } : {}),
      };
      const [items, total] = await Promise.all([
        tx.examQuestion.findMany({
          where,
          select: bankSelect,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (q.page - 1) * 25,
          take: 25,
        }),
        tx.examQuestion.count({ where }),
      ]);
      return {
        items: items.map(legacyBank),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
      };
    });
  }
  async prepareQuestion(r: AuthRequest, b: QuestionBody) {
    let image: string | undefined = b.image;
    // Authenticate and establish subject scope before processing any uploaded content.
    await this.journal.read(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage && (!a.staffId || !a.subjects.includes(b.subjectId)))
        throw new ForbiddenException();
    });
    if (image) {
      const match =
        /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(image);
      if (!match) examFail("Savol rasmi PNG/JPEG/WebP bo‘lsin.", 400);
      if (questionImages.has(r.actor.id) || questionImages.size >= 2)
        examFail("Rasm qayta ishlanmoqda. Biroz kuting.", 429);
      questionImages.add(r.actor.id);
      const bytes = Buffer.from(match[2], "base64");
      try {
        const safe = await brandImage(bytes, "document");
        try {
          if (safe.bytes.length > 262144)
            examFail("Savol rasmini 256 KiBgacha kichraytiring.", 400);
          image = "data:image/png;base64," + safe.bytes.toString("base64");
        } finally {
          safe.bytes.fill(0);
        }
      } finally {
        bytes.fill(0);
        questionImages.delete(r.actor.id);
      }
    }
    return { ...b, image };
  }
  async saveQuestion(r: AuthRequest, b: QuestionBody, id?: string) {
    const prepared = await this.prepareQuestion(r, b);
    return this.journal.transaction(r, (tx) =>
      this.savePreparedQuestion(tx, r, prepared, id),
    );
  }
  async savePreparedQuestion(
    tx: ExamTx,
    r: AuthRequest,
    b: QuestionBody,
    id?: string,
  ) {
    const image = b.image;
    const delegated=await employeeGrant(tx,r,"exams");
    if(delegated && (!delegated[id?"update":"create"] || b.status==="ARCHIVED"&&!delegated.archive || b.status==="APPROVED"&&!delegated.approve))throw new ForbiddenException();
    const a = await this.access(tx, r);
    if (!a.manage && (!a.staffId || !a.subjects.includes(b.subjectId)))
      throw new ForbiddenException();
    if (
      !(await tx.subject.count({
        where: { id: b.subjectId, schoolId: r.actor.schoolId, active: true },
      }))
    )
      throw new NotFoundException();
    const old = id
      ? await tx.examQuestion.findFirst({
          where: { id, schoolId: r.actor.schoolId },
        })
      : null;
    if (id && !old) throw new NotFoundException();
    if (old) {
      this.version(old, b.version ?? -1);
      if (
        !a.manage &&
        (old.createdById !== r.actor.id || !a.subjects.includes(old.subjectId))
      )
        throw new ForbiddenException();
    }
    let status = b.status ?? (old?.status || (a.manage && (!delegated||delegated.approve) ? "APPROVED" : "DRAFT"));
    if(delegated&&!delegated.approve&&old?.status==="APPROVED"&&status!=="ARCHIVED")status="REVIEW";
    const approvalDisabled =
      (
        await tx.examBankPolicy.findUnique({
          where: { schoolId: r.actor.schoolId },
        })
      )?.requireApproval === false;
    if (approvalDisabled && status === "REVIEW" && (!delegated||delegated.approve)) status = "APPROVED";
    const leader = a.staffId
      ? !!(await tx.staffSubject.count({
          where: {
            schoolId: r.actor.schoolId,
            staffId: a.staffId,
            subjectId: b.subjectId,
            active: true,
            approveQuestions: true,
          },
        }))
      : false;
    if (
      !a.manage &&
      !leader &&
      !approvalDisabled &&
      old?.status === "APPROVED" &&
      status !== "ARCHIVED"
    )
      status = "REVIEW";
    if (status === "APPROVED" && !a.manage && !leader && !approvalDisabled)
      throw new ForbiddenException();
    if (
      (b.kind === "CHOICE" &&
        (b.options.length < 2 ||
          b.answer === undefined ||
          b.answer >= b.options.length)) ||
      (b.kind === "BOOLEAN" &&
        (b.options.length !== 2 || ![0, 1].includes(b.answer ?? -1))) ||
      (b.kind === "MULTI" &&
        (b.options.length < 2 ||
          !b.answers.length ||
          b.answers.some((n) => n >= b.options.length))) ||
      (["SHORT", "WRITTEN"].includes(b.kind) &&
        (b.options.length || b.answer !== undefined)) ||
      b.options.some((v) => !v.trim()) ||
      new Set(b.options.map((v) => v.trim())).size !== b.options.length
    )
      examFail("Savol va to‘g‘ri javob mos emas.", 400);
    if (
      b.kind === "SHORT" &&
      (!b.shortAnswer.trim() ||
        (b.answerMode === "NUMBER" &&
          !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(b.shortAnswer.trim())))
    )
      examFail("Qisqa javobni kiriting.", 400);
    const answerData =
      b.kind === "MULTI"
        ? b.answers
        : b.kind === "SHORT"
          ? { mode: b.answerMode, value: b.shortAnswer.trim() }
          : null;
    const data = {
      subjectId: b.subjectId,
      grade: b.grade,
      topic: b.topic,
      difficulty: b.difficulty,
      kind: b.kind,
      text: b.text,
      options: b.options,
      answer: ["CHOICE", "BOOLEAN"].includes(b.kind) ? b.answer! : null,
      answerData: examJson(answerData),
      explanation: b.explanation,
      status,
      active:
        status === "APPROVED" &&
        (b.active || (approvalDisabled && b.status === "REVIEW")),
      maxPoints: b.maxPoints,
      ...(image !== undefined ? { image: image || null } : {}),
    };
    const question = old
      ? await tx.examQuestion.update({
          where: { id: old.id },
          select: bankSelect,
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.examQuestion.create({
          select: bankSelect,
          data: {
            ...data,
            schoolId: r.actor.schoolId,
            createdById: r.actor.id,
          },
        });
    await this.record(
      tx,
      r,
      "EXAM_QUESTION_SAVED",
      question.id,
      { subjectId: b.subjectId, version: question.version, status },
      old ? { version: old.version, status: old.status } : undefined,
      b.reason,
    );
    return {
      ...legacyBank(question),
      id: question.id,
      code: question.code,
      status: question.status,
    };
  }
  async saveQuestionBatch(r: AuthRequest, b: QuestionBatch) {
    const requestHash = digest(canonical(b));
    if (Buffer.byteLength(JSON.stringify(b)) > 3 * 1024 * 1024)
      examFail("Savollar va rasmlar jami 3 MiBdan oshmasin.", 413);
    const seen = new Set<string>();
    const prepared: QuestionBody[] = [];
    for (const [i, item] of b.questions.entries()) {
      const text = item.text.normalize("NFKC").trim().toLocaleLowerCase("uz");
      if (seen.has(text))
        examFail(`${i + 1}-savol to‘plamda takrorlangan.`, 400);
      seen.add(text);
      if (!text || !b.topic.trim() || /[\x00-\x1f\x7f]/.test(b.topic))
        examFail(`${i + 1}-savol matni va mavzusini tekshiring.`, 400);
      try {
        prepared.push(
          await this.prepareQuestion(r, {
            ...item,
            text: item.text.trim(),
            subjectId: b.subjectId,
            grade: b.grade,
            topic: b.topic.trim(),
            status: b.status,
            active: false,
            reason: "Savollar to‘plami saqlandi",
          }),
        );
      } catch (e) {
        if (e instanceof ExamError && e.getStatus() === 400)
          examFail(`${i + 1}-savol: ${e.message}`, 400);
        throw e;
      }
    }
    return this.journal.transaction(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage && (!a.staffId || !a.subjects.includes(b.subjectId)))
        throw new ForbiddenException();
      // The school write lock serializes retries. The immutable, signed completion
      // audit doubles as a receipt; no question text or answer key is stored in it.
      const previous = await tx.auditEvent.findFirst({
        where: {
          actorId: r.actor.id,
          action: "EXAM_QUESTION_BATCH_SAVED",
          entityId: b.requestKey,
        },
        select: { after: true },
      });
      if (previous) {
        const receipt = previous.after as unknown as {
          schoolId: string;
          requestHash: string;
          result: {
            created: number;
            items: { id: string; code: string; status: string }[];
          };
        };
        if (
          receipt.schoolId !== r.actor.schoolId ||
          receipt.requestHash !== requestHash
        )
          examFail(
            "Bu saqlash so‘rovi boshqa savollar uchun ishlatilgan. Oynani qayta oching.",
          );
        return receipt.result;
      }
      const items: { id: string; code: string; status: string }[] = [];
      for (const [i, item] of prepared.entries()) {
        try {
          const q = await this.savePreparedQuestion(tx, r, item);
          items.push({ id: q.id, code: q.code, status: q.status });
        } catch (e) {
          if (e instanceof ExamError && e.getStatus() === 400)
            examFail(`${i + 1}-savol: ${e.message}`, 400);
          throw e;
        }
      }
      const result = { created: items.length, items };
      await this.record(tx, r, "EXAM_QUESTION_BATCH_SAVED", b.requestKey, {
        schoolId: r.actor.schoolId,
        requestHash,
        result,
      });
      return result;
    });
  }
}
@Injectable()
export class ExamRoleGuard implements CanActivate {
  constructor(private core: ExamCore) {}
  async canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest<AuthRequest>();
    if (r.actor.role === "ASSISTANT")
      await this.core.journal.read(r, (tx) => this.core.access(tx, r));
    return true;
  }
}

@Injectable()
export class ExamStaffGuard implements CanActivate {
  constructor(private core: ExamCore) {}
  async canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest<AuthRequest>();
    await this.core.journal.read(r, async (tx) => {
      const a = await this.core.access(tx, r);
      if (!a.manage && !a.staffId) throw new ForbiddenException();
    });
    return true;
  }
}
