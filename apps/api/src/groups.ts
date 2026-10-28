import {SettingsError} from './settings-rules';
import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { AuthRequest, Director } from "./security";
import { audit } from "./audit";
import {
  actionDate,
  classSelect,
  GroupError,
  groupPeak,
  groupSelect,
  period,
  planSelect,
  schemeSelect,
  teacherFor,
  teacherSelect,
  internalBudget,
  teacherConflicts,
  checkInternalTeacher,
  teacherUsage,
  rosterRelation,
} from "./group-rules";
import {
  CloseBody,
  DeleteGroupBody,
  AvailabilityQuery,
  GroupBody,
  GroupUpdate,
  HistoryQuery,
  ListQuery,
  MembersBody,
  MoveBody,
  PlanBody,
  RosterQuery,
  SchemeBody,
  SchemeListQuery,
  SchemeUpdate,
  SchemeDefaultsBody,
  PlanListQuery,
  TeacherBody,
  TeacherQuery,
} from "./group-dto";
import { dateOnly, schoolToday } from "./student-rules";
import { schemeDefaults } from "./scheme-defaults";
export type AssignmentRow = {
  row: number;
  studentNo: string;
  groupCode: string;
  startDate?: string;
  lastName?: string;
  firstName?: string;
  middleName?: string;
};
export type AssignmentIssue = { row: number; column: string; message: string };
type Assignment = {
  row: number;
  studentNo: string;
  groupCode: string;
  studentId: string;
  groupId: string;
  schemeId: string;
  enrollmentId: string;
  planId: string;
  startDate: string;
  endDate: string;
  unchanged: boolean;
};
const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const stamp = (d: Date) => d.toISOString().slice(0, 10);
const pages = <T>(items: T[], query: ListQuery, total: number) => ({
  items: items.slice(0, query.limit),
  total,
  nextCursor:
    items.length > query.limit
      ? (items[query.limit - 1] as { id: string }).id
      : null,
});
const pagination = (q: ListQuery) => ({
  take: q.limit + 1,
  orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
  ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
});
@Injectable()
export class GroupService {
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
  ) {}
  async write<T>(
    req: AuthRequest,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    return this.academic.write(req, work);
  }
  async scheme(
    tx: Prisma.TransactionClient,
    schoolId: string,
    id: string,
    editable = false,
    includeDeleted = false,
  ) {
    const row = await tx.groupScheme.findFirst({
      where: { id, schoolId, ...(!includeDeleted ? { deletedAt: null } : {}) },
      select: { ...schemeSelect, levelManaged:true, academicYear: { select: { status: true } } },
    });
    if (!row) throw new NotFoundException();
    if (editable) {
      this.academic.editable(row.academicYear.status);
      if (!row.active) throw new GroupError("GROUP_SOURCE");
    }
    return row;
  }
  async group(
    tx: Prisma.TransactionClient,
    schoolId: string,
    id: string,
    editable = false,
  ) {
    const row = await tx.teachingGroup.findFirst({
      where: { id, schoolId },
      select: groupSelect,
    });
    if (!row) throw new NotFoundException();
    await this.scheme(tx, schoolId, row.schemeId, editable, !editable);
    if (editable && (!row.active || row.deletedAt))
      throw new GroupError("GROUP_SOURCE");
    return row;
  }
  async record(
    tx: Prisma.TransactionClient,
    req: AuthRequest,
    action: string,
    id: string,
    after: unknown,
    before?: unknown,
    reason?: string,
  ) {
    await audit(tx, {
      actorId: req.actor.id,
      actorName: req.actor.name,
      actorRole: req.actor.role,
      action,
      entityId: id,
      after: json(after),
      ...(before ? { before: json(before) } : {}),
      ...(reason ? { reason } : {}),
    });
  }
  async checkPlan(
    tx: Prisma.TransactionClient,
    schoolId: string,
    classId: string,
    subjectId: string,
    from: Date,
    to: Date,
  ) {
    const c = await tx.schoolClass.findFirst({
      where: { id: classId, schoolId, active: true },
      select: {
        ...classSelect,
        academicYear: {
          select: { startDate: true, endDate: true, status: true },
        },
      },
    });
    if (
      !c ||
      !(await tx.subject.count({
        where: { id: subjectId, schoolId, active: true },
      }))
    )
      throw new GroupError("GROUP_SOURCE");
    this.academic.editable(c.academicYear.status);
    if (
      from < c.academicYear.startDate ||
      to.getTime() > c.academicYear.endDate.getTime() + 86400000
    )
      throw new GroupError("GROUP_PERIOD", 400);
    if (
      await tx.classTeachingPlan.count({
        where: {
          schoolId,
          classId,
          subjectId,
          startDate: { lt: to },
          endDate: { gt: from },
          NOT: { startDate: { equals: tx.classTeachingPlan.fields.endDate } },
        },
      })
    )
      throw new GroupError("GROUP_OVERLAP");
    return c;
  }
  createScheme(req: AuthRequest, b: SchemeBody) {
    return this.write(req, async (tx) => {
      const dates = period(b.startDate, b.endDate),
        year = await this.academic.year(
          tx,
          req.actor.schoolId,
          b.academicYearId,
        );
      this.academic.editable(year.status);
      if (b.mode === "INTERNAL_GROUP" && b.classIds.length !== 1)
        throw new GroupError("GROUP_INTERNAL", 400);
      for (const classId of b.classIds) {
        const c = await this.checkPlan(
          tx,
          req.actor.schoolId,
          classId,
          b.subjectId,
          dates.startDate,
          dates.endDate,
        );
        if (c.academicYearId !== b.academicYearId)
          throw new GroupError("GROUP_SOURCE");
      }
      const row = await tx.groupScheme.create({
        data: {
          schoolId: req.actor.schoolId,
          academicYearId: b.academicYearId,
          subjectId: b.subjectId,
          code: b.code,
          name: b.name,
          mode: b.mode,
          ...dates,
        },
        select: { id: true },
      });
      await tx.classTeachingPlan.createMany({
        data: b.classIds.map((classId) => ({
          id: randomUUID(),
          schoolId: req.actor.schoolId,
          classId,
          subjectId: b.subjectId,
          schemeId: row.id,
          mode: b.mode,
          ...dates,
        })),
      });
      await this.record(tx, req, "GROUP_SCHEME_CREATED", row.id, {
        code: b.code,
        name: b.name,
        mode: b.mode,
        classIds: b.classIds,
        startDate: b.startDate,
        endDate: b.endDate,
      });
      return tx.groupScheme.findFirstOrThrow({
        where: { id: row.id, schoolId: req.actor.schoolId },
        select: schemeSelect,
      });
    });
  }
  updateScheme(req: AuthRequest, id: string, b: SchemeUpdate) {
    return this.write(req, async (tx) => {
      const old = await this.scheme(tx, req.actor.schoolId, id);
      this.academic.editable(old.academicYear.status);
      this.academic.version(old, b.version);
      if (
        !b.active &&
        old.plans.some(
          (p) => p.endDate > dateOnly(schoolToday()) && p.startDate < p.endDate,
        )
      )
        throw new GroupError("GROUP_IN_USE");
      const row = await tx.groupScheme.update({
        where: { id, schoolId: req.actor.schoolId, version: b.version },
        data: {
          name: b.name,
          code: b.code,
          active: b.active,
          version: { increment: 1 },
        },
        select: schemeSelect,
      });
      await this.record(
        tx,
        req,
        "GROUP_SCHEME_UPDATED",
        id,
        { name: b.name, code: b.code, active: b.active },
        { name: old.name, code: old.code, active: old.active },
      );
      return row;
    });
  }
  async schemeDefaults(req: AuthRequest, b: SchemeDefaultsBody) {
    return this.db.$transaction(async (tx) => {
      const year = await this.academic.year(
        tx,
        req.actor.schoolId,
        b.academicYearId,
      );
      this.academic.editable(year.status);
      const subject = await tx.subject.findFirst({
        where: { id: b.subjectId, schoolId: req.actor.schoolId, active: true },
        select: { name: true, code: true },
      });
      const classes = await tx.schoolClass.findMany({
        where: {
          id: { in: b.classIds },
          schoolId: req.actor.schoolId,
          academicYearId: b.academicYearId,
          active: true,
        },
        select: { code: true, grade: true, label: true },
      });
      if (!subject || classes.length !== b.classIds.length)
        throw new NotFoundException();
      if (b.mode === "INTERNAL_GROUP" && classes.length > 1)
        throw new GroupError("GROUP_INTERNAL", 400);
      classes.sort(
        (a, b) =>
          a.grade - b.grade ||
          a.label.localeCompare(b.label, "uz", { numeric: true }),
      );
      const defaults = schemeDefaults(subject, classes, b.mode);
      const existing = await tx.groupScheme.findMany({
        where: {
          schoolId: req.actor.schoolId,
          academicYearId: b.academicYearId,
          code: { startsWith: defaults.code.slice(0, 30) },
        },
        select: { code: true },
      });
      const used = new Set(existing.map((s) => s.code));
      let code = defaults.code,
        sequence = 1;
      while (used.has(code)) {
        const suffix = `_${++sequence}`;
        code = defaults.code.slice(0, 40 - suffix.length) + suffix;
      }
      // Suggestions do not reserve a code; create still checks the DB unique constraint.
      const lastEnded = await tx.classTeachingPlan.findFirst({
        where: {
          schoolId: req.actor.schoolId,
          classId: { in: b.classIds },
          subjectId: b.subjectId,
          endDate: { lte: dateOnly(schoolToday()) },
          NOT: { startDate: { equals: tx.classTeachingPlan.fields.endDate } },
        },
        orderBy: { endDate: "desc" },
        select: { endDate: true },
      });
      const startDate =
        lastEnded && lastEnded.endDate > year.startDate
          ? lastEnded.endDate
          : year.startDate;
      return { ...defaults, code, startDate: stamp(startDate) };
    });
  }
  async schemeBlockers(
    tx: Prisma.TransactionClient,
    schoolId: string,
    id: string,
  ) {
    const date = dateOnly(schoolToday());
    return (
      await tx.$queryRaw<
        { activeGroups: number; members: number; teachers: number }[]
      >`
      SELECT (SELECT COUNT(*)::int FROM "TeachingGroup" WHERE "schemeId"=${id}::uuid AND "schoolId"=${schoolId} AND "active" AND "deletedAt" IS NULL AND "endDate">${date}::date) AS "activeGroups",
      (SELECT COUNT(*)::int FROM "GroupMember" WHERE "schemeId"=${id}::uuid AND "schoolId"=${schoolId} AND "startDate"<"endDate" AND "endDate">${date}::date) AS members,
      (SELECT COUNT(*)::int FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" AND g."schoolId"=a."schoolId" WHERE g."schemeId"=${id}::uuid AND g."schoolId"=${schoolId} AND a."startDate"<a."endDate" AND a."endDate">${date}::date) AS teachers`
    )[0];
  }
  async schemeDeletion(req: AuthRequest, id: string) {
    return this.db.$transaction(async (tx) => {
      const scheme = await this.scheme(tx, req.actor.schoolId, id);
      return {
        id,
        version: scheme.version,
        ...(await this.schemeBlockers(tx, req.actor.schoolId, id)),
      };
    });
  }
  deleteScheme(req: AuthRequest, id: string, b: DeleteGroupBody) {
    return this.write(req, async (tx) => {
      const old = await this.scheme(tx, req.actor.schoolId, id);
      this.academic.editable(old.academicYear.status);
      this.academic.version(old, b.version);
      const blockers = await this.schemeBlockers(tx, req.actor.schoolId, id);
      if (blockers.activeGroups || blockers.members || blockers.teachers)
        throw new GroupError("SCHEME_DELETE_USED");
      const date = dateOnly(schoolToday()),
        plans = [];
      for (const plan of old.plans) {
        const endDate =
          plan.endDate > date && plan.startDate < plan.endDate
            ? plan.startDate > date
              ? plan.startDate
              : date
            : plan.endDate;
        if (endDate.getTime() !== plan.endDate.getTime())
          await tx.classTeachingPlan.update({
            where: { id: plan.id, schoolId: req.actor.schoolId },
            data: { endDate, version: { increment: 1 } },
          });
        plans.push({
          id: plan.id,
          classId: plan.classId,
          startDate: stamp(plan.startDate),
          oldEndDate: stamp(plan.endDate),
          endDate: stamp(endDate),
        });
      }
      const cancelled = await tx.groupImport.updateMany({
        where: {
          schoolId: req.actor.schoolId,
          schemeId: id,
          status: { notIn: ["COMPLETED", "CANCELLED"] },
        },
        data: { status: "CANCELLED", encryptedPreview: null },
      });
      // Ending plans can bump the scheme version. School serialization still protects this write.
      await tx.groupScheme.update({
        where: { id, schoolId: req.actor.schoolId },
        data: {
          active: false,
          deletedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(
        tx,
        req,
        "GROUP_SCHEME_DELETED",
        id,
        {
          deleted: true,
          date: stamp(date),
          plans,
          importsCancelled: cancelled.count,
        },
        {
          code: old.code,
          name: old.name,
          active: old.active,
          mode: old.mode,
          startDate: stamp(old.startDate),
          endDate: stamp(old.endDate),
        },
        b.reason,
      );
      return { id, deleted: true };
    });
  }
  createPlan(req: AuthRequest, b: PlanBody) {
    return this.write(req, async (tx) => {
      const dates = period(b.startDate, b.endDate);
      await this.checkPlan(
        tx,
        req.actor.schoolId,
        b.classId,
        b.subjectId,
        dates.startDate,
        dates.endDate,
      );
      await teacherFor(
        tx,
        req.actor.schoolId,
        b.teacherId,
        b.subjectId,
        dates.startDate,
        dates.endDate,
      );
      const row = await tx.classTeachingPlan.create({
        data: {
          schoolId: req.actor.schoolId,
          classId: b.classId,
          subjectId: b.subjectId,
          teacherId: b.teacherId,
          mode: "WHOLE_CLASS",
          ...dates,
        },
        select: planSelect,
      });
      await this.record(tx, req, "CLASS_TEACHING_PLAN_CREATED", row.id, {
        classId: b.classId,
        subjectId: b.subjectId,
        teacherId: b.teacherId,
        mode: "WHOLE_CLASS",
        startDate: b.startDate,
        endDate: b.endDate,
      });
      return row;
    });
  }
  closePlan(req: AuthRequest, id: string, b: CloseBody) {
    return this.write(req, async (tx) => {
      const old = await tx.classTeachingPlan.findFirst({
        where: {
          id,
          schoolId: req.actor.schoolId,
          OR: [{ schemeId: null }, { scheme: { deletedAt: null } }],
        },
        select: {
          ...planSelect,
          schoolClass: {
            select: { academicYear: { select: { status: true } } },
          },
        },
      });
      if (!old) throw new NotFoundException();
      this.academic.editable(old.schoolClass.academicYear.status);
      this.academic.version(old, b.version);
      const date = actionDate(b.date);
      if (b.date !== schoolToday() || old.endDate <= date)
        throw new GroupError("GROUP_HISTORY");
      const endDate = date < old.startDate ? old.startDate : date;
      const affected = await tx.groupMember.count({
        where: {
          planId: id,
          schoolId: req.actor.schoolId,
          endDate: { gt: endDate },
        },
      });
      const row = await tx.classTeachingPlan.update({
        where: { id, schoolId: req.actor.schoolId, version: b.version },
        data: { endDate, version: { increment: 1 } },
        select: planSelect,
      });
      await this.record(
        tx,
        req,
        "CLASS_TEACHING_PLAN_ENDED",
        id,
        { endDate: stamp(endDate), membersEnded: affected },
        { endDate: stamp(old.endDate) },
        b.reason,
      );
      return row;
    });
  }
  createGroup(req: AuthRequest, b: GroupBody) {
    return this.write(req, async (tx) => {
      const scheme = await this.scheme(
          tx,
          req.actor.schoolId,
          b.schemeId,
          true,
        ),
        dates = period(b.startDate, b.endDate);
      if (dates.startDate < scheme.startDate || dates.endDate > scheme.endDate)
        throw new GroupError("GROUP_PERIOD", 400);
      if (scheme.mode === "INTERNAL_GROUP") {
        const budget = await internalBudget(
          tx,
          req.actor.schoolId,
          scheme.id,
          dates.startDate,
          dates.endDate,
        );
        if (b.capacity > budget.remaining)
          throw new GroupError("GROUP_CLASS_CAPACITY");
      }
      await checkInternalTeacher(
        tx,
        req.actor.schoolId,
        scheme,
        b.teacherId,
        dates.startDate,
        dates.endDate,
      );
      await teacherFor(
        tx,
        req.actor.schoolId,
        b.teacherId,
        scheme.subjectId,
        dates.startDate,
        dates.endDate,
      );
      const g = await tx.teachingGroup.create({
        data: {
          schoolId: req.actor.schoolId,
          schemeId: b.schemeId,
          code: b.code,
          name: b.name,
          level: b.level,
          capacity: b.capacity,
          ...dates,
        },
        select: groupSelect,
      });
      await tx.groupTeacherAssignment.create({
        data: {
          schoolId: req.actor.schoolId,
          groupId: g.id,
          teacherId: b.teacherId,
          ...dates,
        },
      });
      await this.record(tx, req, "TEACHING_GROUP_CREATED", g.id, {
        schemeId: b.schemeId,
        code: b.code,
        name: b.name,
        level: b.level,
        capacity: b.capacity,
        teacherId: b.teacherId,
        startDate: b.startDate,
        endDate: b.endDate,
      });
      return tx.teachingGroup.findFirstOrThrow({
        where: { id: g.id, schoolId: req.actor.schoolId },
        select: groupSelect,
      });
    });
  }
  updateGroup(req: AuthRequest, id: string, b: GroupUpdate) {
    return this.write(req, async (tx) => {
      const old = await this.group(tx, req.actor.schoolId, id);
      const scheme = await this.scheme(
        tx,
        req.actor.schoolId,
        old.schemeId,
        true,
      );
      if (old.deletedAt) throw new NotFoundException();
      if(scheme.levelManaged)throw new SettingsError('Daraja guruhini yangi daraja sahifasidan boshqaring.',409);
      this.academic.version(old, b.version);
      if(old.active&&!b.active){const [minimum]=await tx.$queryRaw<{blocked:boolean}[]>`SELECT public.group_deletion_leaves_one(${old.schemeId}::uuid,${req.actor.schoolId},${old.startDate}::date,${old.endDate}::date,ARRAY[${id}::uuid]) AS blocked`;if(minimum.blocked)throw new GroupError("GROUP_MINIMUM_TWO");}
      if (
        scheme.mode === "INTERNAL_GROUP" &&
        b.active &&
        (!old.active || b.capacity > old.capacity)
      ) {
        const budget = await internalBudget(
          tx,
          req.actor.schoolId,
          scheme.id,
          old.startDate,
          old.endDate,
          id,
        );
        if (b.capacity > budget.remaining)
          throw new GroupError("GROUP_CLASS_CAPACITY");
      }
      if (b.active && !old.active && scheme.mode === "INTERNAL_GROUP") {
        const teachers = await tx.groupTeacherAssignment.findMany({
          where: { groupId: id, schoolId: req.actor.schoolId },
          select: { teacherId: true, startDate: true, endDate: true },
        });
        for (const t of teachers)
          if (t.startDate < t.endDate)
            await checkInternalTeacher(
              tx,
              req.actor.schoolId,
              scheme,
              t.teacherId,
              t.startDate,
              t.endDate,
              id,
            );
      }
      if (
        !b.active &&
        (await tx.groupMember.count({
          where: {
            groupId: id,
            schoolId: req.actor.schoolId,
            endDate: { gt: dateOnly(schoolToday()) },
            startDate: { lt: old.endDate },
          },
        }))
      )
        throw new GroupError("GROUP_IN_USE");
      if ((await groupPeak(tx, id, old.startDate, old.endDate)) > b.capacity)
        throw new GroupError("GROUP_CAPACITY");
      if (!b.active) {
        const date = dateOnly(schoolToday());
        const assignments = await tx.groupTeacherAssignment.findMany({
          where: {
            groupId: id,
            schoolId: req.actor.schoolId,
            endDate: { gt: date },
          },
        });
        for (const a of assignments)
          await tx.groupTeacherAssignment.update({
            where: { id: a.id },
            data: { endDate: a.startDate > date ? a.startDate : date },
          });
      }
      const row = await tx.teachingGroup.update({
        where: { id, schoolId: req.actor.schoolId },
        data: {
          name: b.name,
          code: b.code,
          level: b.level,
          capacity: b.capacity,
          active: b.active,
          version: { increment: 1 },
        },
        select: groupSelect,
      });
      await this.record(
        tx,
        req,
        "TEACHING_GROUP_UPDATED",
        id,
        {
          name: b.name,
          code: b.code,
          level: b.level,
          capacity: b.capacity,
          active: b.active,
        },
        {
          name: old.name,
          code: old.code,
          level: old.level,
          capacity: old.capacity,
          active: old.active,
        },
      );
      return row;
    });
  }
  changeTeacher(req: AuthRequest, id: string, b: TeacherBody) {
    return this.write(req, async (tx) => {
      const g = await this.group(tx, req.actor.schoolId, id, true),
        s = await this.scheme(tx, req.actor.schoolId, g.schemeId, true);
      this.academic.version(g, b.version);
      const date = actionDate(b.date);
      if (b.date !== schoolToday() || date < g.startDate || date >= g.endDate)
        throw new GroupError("GROUP_HISTORY");
      await checkInternalTeacher(
        tx,
        req.actor.schoolId,
        s,
        b.teacherId,
        date,
        g.endDate,
        id,
      );
      await teacherFor(
        tx,
        req.actor.schoolId,
        b.teacherId,
        s.subjectId,
        date,
        g.endDate,
      );
      const old = await tx.groupTeacherAssignment.findFirst({
        where: {
          groupId: id,
          schoolId: req.actor.schoolId,
          startDate: { lte: date },
          endDate: { gt: date },
        },
      });
      if (old?.teacherId === b.teacherId) throw new GroupError("GROUP_HISTORY");
      if (old)
        await tx.groupTeacherAssignment.update({
          where: { id: old.id },
          data: { endDate: date },
        });
      await tx.groupTeacherAssignment.create({
        data: {
          schoolId: req.actor.schoolId,
          groupId: id,
          teacherId: b.teacherId,
          startDate: date,
          endDate: g.endDate,
        },
      });
      await this.record(
        tx,
        req,
        "GROUP_TEACHER_CHANGED",
        id,
        { teacherId: b.teacherId, startDate: b.date },
        old ? { teacherId: old.teacherId } : undefined,
        b.reason,
      );
      return tx.teachingGroup.findFirstOrThrow({
        where: { id, schoolId: req.actor.schoolId },
        select: groupSelect,
      });
    });
  }
  async availability(req: AuthRequest, schemeId: string, q: AvailabilityQuery) {
    const dates = period(q.startDate, q.endDate),
      s = await this.scheme(this.db, req.actor.schoolId, schemeId);
    if (dates.startDate < s.startDate || dates.endDate > s.endDate)
      throw new GroupError("GROUP_PERIOD", 400);
    if (q.excludeGroupId) {
      const g = await this.group(this.db, req.actor.schoolId, q.excludeGroupId);
      if (g.schemeId !== schemeId || g.deletedAt) throw new NotFoundException();
    }
    const defaults = await this.groupDefaults(req.actor.schoolId, s);
    if (s.mode !== "INTERNAL_GROUP")
      return {
        defaults,
        pupils: null,
        reserved: null,
        remaining: 500,
        unavailableTeacherIds: [],
        teacherUsage: await teacherUsage(
          this.db,
          req.actor.schoolId,
          schemeId,
          dates.startDate,
          dates.endDate,
          q.excludeGroupId,
        ),
      };
    return {
      defaults,
      ...(await internalBudget(
        this.db,
        req.actor.schoolId,
        schemeId,
        dates.startDate,
        dates.endDate,
        q.excludeGroupId,
      )),
      teacherUsage: [],
      unavailableTeacherIds: await teacherConflicts(
        this.db,
        req.actor.schoolId,
        schemeId,
        dates.startDate,
        dates.endDate,
        q.excludeGroupId,
      ),
    };
  }
  async groupDefaults(
    schoolId: string,
    s: Awaited<ReturnType<GroupService["scheme"]>>,
  ) {
    // Include archived/deleted groups: their identities and sequence positions stay reserved.
    let sequence =
      (await this.db.teachingGroup.count({
        where: { schoolId, schemeId: s.id },
      })) + 1;
    let code: string;
    do {
      const suffix = "_" + sequence;
      code = s.code.slice(0, 40 - suffix.length) + suffix;
      if (
        !(await this.db.teachingGroup.findFirst({
          where: { schoolId, schemeId: s.id, code },
          select: { id: true },
        }))
      )
        break;
      sequence++;
    } while (true);
    const ordinals = [
      "",
      "birinchi",
      "ikkinchi",
      "uchinchi",
      "to‘rtinchi",
      "beshinchi",
      "oltinchi",
      "yettinchi",
      "sakkizinchi",
      "to‘qqizinchi",
      "o‘ninchi",
    ];
    const label = s.mode === "LEVEL_GROUP" ? "daraja" : "guruh";
    const ending = ` — ${ordinals[sequence] ? ordinals[sequence] + " " + label : sequence + "-" + label}`;
    const classes = [...s.plans]
      .sort((a, b) =>
        a.schoolClass.code.localeCompare(b.schoolClass.code, "uz", {
          numeric: true,
        }),
      )
      .map((p) => p.schoolClass.code)
      .join(", ");
    const prefix = `${s.subject.name} — ${classes}`;
    return {
      code,
      name: prefix.slice(0, 100 - ending.length) + ending,
      sequence,
    };
  }
  deleteGroup(req: AuthRequest, id: string, b: DeleteGroupBody) {
    return this.write(req, async (tx) => {
      const g = await this.group(tx, req.actor.schoolId, id);
      const s = await this.scheme(tx, req.actor.schoolId, g.schemeId, true);
      if (g.deletedAt) throw new NotFoundException();
      if(s.levelManaged)throw new SettingsError('Daraja guruhini bekor qilish oynasidan foydalaning.',409);
      this.academic.version(g, b.version);
      const [minimum]=await tx.$queryRaw<{blocked:boolean}[]>`SELECT public.group_deletion_leaves_one(${g.schemeId}::uuid,${req.actor.schoolId},${g.startDate}::date,${g.endDate}::date,ARRAY[${id}::uuid]) AS blocked`;
      if(minimum.blocked)throw new GroupError("GROUP_MINIMUM_TWO");
      const date = dateOnly(schoolToday());
      if (
        (
          await tx.$queryRaw<
            { count: number }[]
          >`SELECT COUNT(*)::int count FROM "GroupMember" WHERE "groupId"=${id}::uuid AND "schoolId"=${req.actor.schoolId} AND "startDate"<"endDate" AND "endDate">${date}::date`
        )[0].count
      )
        throw new GroupError("GROUP_DELETE_USED");
      const assignments = await tx.groupTeacherAssignment.findMany({
        where: { groupId: id, schoolId: req.actor.schoolId },
      });
      // Hide the empty group, retain pupil history and end only unfinished teacher periods.
      for (const a of assignments)
        if (a.endDate > date && a.endDate > a.startDate)
          await tx.groupTeacherAssignment.update({
            where: { id: a.id },
            data: { endDate: a.startDate > date ? a.startDate : date },
          });
      const row = await tx.teachingGroup.update({
        where: { id, schoolId: req.actor.schoolId },
        data: {
          active: false,
          deletedAt: new Date(),
          version: { increment: 1 },
        },
        select: groupSelect,
      });
      await this.record(
        tx,
        req,
        "TEACHING_GROUP_DELETED",
        id,
        {
          deleted: true,
          schemeId: s.id,
          teacherAssignmentsCancelled: assignments.filter(
            (a) => a.startDate >= date && a.startDate < a.endDate,
          ).length,
          teacherAssignmentsEnded: assignments.filter(
            (a) => a.startDate < date && a.endDate > date,
          ).length,
          date: stamp(date),
        },
        {
          code: g.code,
          name: g.name,
          capacity: g.capacity,
          active: g.active,
          startDate: stamp(g.startDate),
          endDate: stamp(g.endDate),
          teacherAssignments: assignments.map((a) => ({
            id: a.id,
            teacherId: a.teacherId,
            startDate: stamp(a.startDate),
            endDate: stamp(a.endDate),
          })),
        },
        b.reason,
      );
      return row;
    });
  }
  async validateRows(
    tx: Prisma.TransactionClient,
    schoolId: string,
    schemeId: string,
    rows: AssignmentRow[],
  ) {
    await this.scheme(tx, schoolId, schemeId, true);
    const today = dateOnly(schoolToday());
    const issues: AssignmentIssue[] = [],
      seen = new Set<string>(),
      valid: AssignmentRow[] = [];
    for (const r of rows) {
      let ok = true;
      for (const [column, value, max] of [
        ["oquvchi_raqami", r.studentNo, 40],
        ["guruh_kodi", r.groupCode, 40],
      ] as const)
        if (!(column === 'oquvchi_raqami' ? /^[A-Za-z0-9][A-Za-z0-9_-]*$/ : /^[A-Z0-9][A-Z0-9_-]*$/).test(value) || value.length > max) {
          issues.push({
            row: r.row,
            column,
            message: "Amaldagi raqam yoki guruh kodini matn qilib kiriting.",
          });
          ok = false;
        }
      try {
        if (r.startDate !== undefined) actionDate(r.startDate);
      } catch {
        issues.push({
          row: r.row,
          column: "boshlanish_sana",
          message:
            "Haqiqiy, kelajakda bo‘lmagan YYYY-MM-DD sanani matn qilib kiriting.",
        });
        ok = false;
      }
      if (seen.has(r.studentNo)) {
        issues.push({
          row: r.row,
          column: "oquvchi_raqami",
          message: "O‘quvchi faylda takrorlangan.",
        });
        ok = false;
      }
      seen.add(r.studentNo);
      if (ok) valid.push(r);
    }
    type Source = {
      row: number;
      studentNo: string;
      groupCode: string;
      studentId: string | null;
      groupId: string | null;
      schemeId: string | null;
      enrollmentId: string | null;
      planId: string | null;
      startDate: Date;
      endDate: Date | null;
      capacity: number | null;
      existingGroupId: string | null;
      existingStart: Date | null;
      existingEnd: Date | null;
      teacherCovered: boolean;
      lastName?: string;
      firstName?: string;
      middleName?: string;
      storedLastName: string;
      storedFirstName: string;
      storedMiddleName: string;
      groupStart: Date;
      groupEnd: Date;
    };
    const sources = valid.length
      ? await tx.$queryRaw<
          Source[]
        >`WITH input AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(valid)}::jsonb) AS x("row" int,"studentNo" text,"groupCode" text,"startDate" date,"lastName" text,"firstName" text,"middleName" text)),resolved AS (
    SELECT x.*,COALESCE(x."startDate",g."startDate") AS "resolvedStart",g."id" AS "resolvedGroup" FROM input x LEFT JOIN "TeachingGroup" g ON g."schemeId"=${schemeId}::uuid AND g."schoolId"=${schoolId} AND g."code"=x."groupCode" AND g."active" AND g."deletedAt" IS NULL)
   SELECT i."row",i."studentNo",i."groupCode",i."lastName",i."firstName",i."middleName",i."resolvedStart" AS "startDate",g."startDate" AS "groupStart",g."endDate" AS "groupEnd",s."lastName" AS "storedLastName",s."firstName" AS "storedFirstName",s."middleName" AS "storedMiddleName",s."id" AS "studentId",g."id" AS "groupId",g."schemeId",g."capacity",e."id" AS "enrollmentId",p."id" AS "planId",LEAST(e."endDate",p."endDate",g."endDate") AS "endDate",m."groupId" AS "existingGroupId",m."startDate" AS "existingStart",m."endDate" AS "existingEnd",(EXISTS(SELECT 1 FROM "GroupScheme" gs WHERE gs.id=${schemeId}::uuid AND gs."schoolId"=${schoolId} AND gs."workspaceManaged") OR COALESCE((SELECT range_agg(daterange(a."startDate",a."endDate",'[)')) @> daterange(i."resolvedStart",LEAST(e."endDate",p."endDate",g."endDate"),'[)') FROM "GroupTeacherAssignment" a WHERE a."groupId"=g."id" AND a."schoolId"=${schoolId} AND a."startDate"<a."endDate"),false)) AS "teacherCovered"
   FROM resolved i LEFT JOIN "Student" s ON s."studentNo"=i."studentNo" AND s."schoolId"=${schoolId} AND s."status" IN ('ACTIVE','PROBATION')
   LEFT JOIN "TeachingGroup" g ON g."id"=i."resolvedGroup" AND g."startDate"<=i."resolvedStart" AND g."endDate">i."resolvedStart"
   LEFT JOIN "ClassEnrollment" e ON e."studentId"=s."id" AND e."schoolId"=${schoolId} AND e."startDate"<=i."resolvedStart" AND e."endDate">i."resolvedStart"
   LEFT JOIN "ClassTeachingPlan" p ON p."schemeId"=${schemeId}::uuid AND p."schoolId"=${schoolId} AND p."classId"=e."classId" AND p."startDate"<=i."resolvedStart" AND p."endDate">i."resolvedStart"
   LEFT JOIN LATERAL (SELECT "groupId","startDate","endDate" FROM "GroupMember" WHERE "schemeId"=${schemeId}::uuid AND "schoolId"=${schoolId} AND "studentId"=s."id" AND "startDate"<LEAST(e."endDate",p."endDate",g."endDate") AND "endDate">i."resolvedStart" AND "startDate"<"endDate" ORDER BY "startDate" LIMIT 1) m ON TRUE ORDER BY i."row"`
      : [];
    const bodies: Assignment[] = [];
    const sameName = (value: string | undefined) =>
      (value || "")
        .normalize("NFC")
        .trim()
        .replace(/[‘’ʻʼ`]/g, "'")
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("uz");
    for (const r of sources) {
      if (
        r.lastName != null &&
        (!r.lastName.trim() ||
          !r.firstName?.trim() ||
          [r.lastName, r.firstName, r.middleName].some(
            (v, i) =>
              sameName(v) !==
              sameName(
                [r.storedLastName, r.storedFirstName, r.storedMiddleName][i],
              ),
          ))
      ) {
        issues.push({
          row: r.row,
          column: "oquvchi_raqami",
          message:
            "O‘quvchi raqami va F.I.Sh. mavjud kartaga mos emas. Ma’lumotlarni tekshiring.",
        });
        continue;
      }
      if (
        r.lastName != null &&
        (r.startDate > today ||
          !r.endDate ||
          r.endDate.getTime() !== r.groupEnd?.getTime())
      ) {
        issues.push({
          row: r.row,
          column: "guruh_kodi",
          message:
            "Guruh sanalari o‘quvchining sinf davriga mos bo‘lsin; boshlanish kelajakda bo‘lmasin.",
        });
        continue;
      }
      if (
        !r.studentId ||
        !r.groupId ||
        !r.enrollmentId ||
        !r.planId ||
        !r.endDate ||
        !r.teacherCovered
      ) {
        issues.push({
          row: r.row,
          column: "oquvchi_raqami",
          message:
            "Faol o‘quvchi, shu sxemadagi sinf, guruh va o‘qituvchi davri mos bo‘lsin.",
        });
        continue;
      }
      const unchanged =
        r.existingGroupId === r.groupId &&
        r.existingStart! <= r.startDate &&
        r.existingEnd! >= r.endDate;
      if (r.existingGroupId && !unchanged) {
        issues.push({
          row: r.row,
          column: "guruh_kodi",
          message:
            "O‘quvchi shu davrda guruhga biriktirilgan. Ko‘chirishni kartadan tasdiqlang.",
        });
        continue;
      }
      bodies.push({
        row: r.row,
        studentNo: r.studentNo,
        groupCode: r.groupCode,
        studentId: r.studentId,
        groupId: r.groupId,
        schemeId,
        planId: r.planId,
        enrollmentId: r.enrollmentId,
        startDate: stamp(r.startDate),
        endDate: stamp(r.endDate),
        unchanged,
      });
    }
    const additions = bodies.filter((b) => !b.unchanged);
    if (additions.length) {
      const peaks = await tx.$queryRaw<
        { groupId: string; peak: number; capacity: number }[]
      >`WITH input AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(additions)}::jsonb) x("groupId" uuid,"startDate" date,"endDate" date)),bounds AS (SELECT "groupId",MIN("startDate") first,MAX("endDate") last FROM input GROUP BY "groupId"),events AS (
   SELECT "groupId","startDate" "eventDate",1 delta FROM input UNION ALL SELECT "groupId","endDate",-1 FROM input
   UNION ALL SELECT m."groupId",GREATEST(m."startDate",b.first),1 FROM "GroupMember" m JOIN bounds b ON b."groupId"=m."groupId" WHERE m."startDate"<b.last AND m."endDate">b.first AND m."startDate"<m."endDate"
   UNION ALL SELECT m."groupId",LEAST(m."endDate",b.last),-1 FROM "GroupMember" m JOIN bounds b ON b."groupId"=m."groupId" WHERE m."startDate"<b.last AND m."endDate">b.first AND m."startDate"<m."endDate"),totals AS (SELECT "groupId",SUM(SUM(delta)) OVER (PARTITION BY "groupId" ORDER BY "eventDate") seats FROM events GROUP BY "groupId","eventDate")
   SELECT g."id" AS "groupId",MAX(t.seats)::int peak,g."capacity" FROM totals t JOIN "TeachingGroup" g ON g."id"=t."groupId" AND g."schoolId"=${schoolId} GROUP BY g."id"`;
      for (const p of peaks.filter((p) => p.peak > p.capacity))
        for (const b of additions.filter((b) => b.groupId === p.groupId))
          issues.push({
            row: b.row,
            column: "guruh_kodi",
            message: "Guruhning davr bo‘yicha jami sig‘imi yetmaydi.",
          });
    }
    return { bodies, issues };
  }
  async insertMembers(
    tx: Prisma.TransactionClient,
    schoolId: string,
    bodies: Assignment[],
  ) {
    const additions = bodies.filter((b) => !b.unchanged);
    if (additions.length) {
      // Keep one statement so the database capacity/schedule guards see the
      // complete batch. IDs and source periods come from validateRows; school
      // is a separate server parameter, never a field accepted from the file.
      const rows = additions.map((b) => ({
        id: randomUUID(),
        schemeId: b.schemeId,
        groupId: b.groupId,
        studentId: b.studentId,
        enrollmentId: b.enrollmentId,
        planId: b.planId,
        startDate: b.startDate,
        endDate: b.endDate,
      }));
      await tx.$executeRaw`
        INSERT INTO "GroupMember" ("id","schoolId","schemeId","groupId","studentId","enrollmentId","planId","startDate","endDate")
        SELECT x.id,${schoolId},x."schemeId",x."groupId",x."studentId",x."enrollmentId",x."planId",x."startDate",x."endDate"
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
        AS x(id uuid,"schemeId" uuid,"groupId" uuid,"studentId" uuid,"enrollmentId" uuid,"planId" uuid,"startDate" date,"endDate" date)`;
    }
    return additions.length;
  }
  members(req: AuthRequest, id: string, b: MembersBody, move?: MoveBody) {
    return this.write(req, async (tx) => {
      const target = await this.group(tx, req.actor.schoolId, id, true);
      this.academic.version(target, b.version);
      actionDate(b.date);
      const students = await tx.student.findMany({
        where: { id: { in: b.studentIds }, schoolId: req.actor.schoolId },
        select: { id: true, studentNo: true },
      });
      if (students.length !== b.studentIds.length)
        throw new GroupError("GROUP_MEMBER");
      if (move) {
        const from = await this.group(
          tx,
          req.actor.schoolId,
          move.fromGroupId,
          true,
        );
        this.academic.version(from, move.fromVersion);
        if (
          from.schemeId !== target.schemeId ||
          from.id === id ||
          b.date !== schoolToday()
        )
          throw new GroupError("GROUP_HISTORY");
        const date = dateOnly(b.date);
        const old = await tx.groupMember.findMany({
          where: {
            schoolId: req.actor.schoolId,
            groupId: from.id,
            studentId: { in: b.studentIds },
            startDate: { lte: date },
            endDate: { gt: date },
          },
        });
        if (old.length !== students.length)
          throw new GroupError("GROUP_MEMBER");
        await tx.groupMember.updateMany({
          where: {
            id: { in: old.map((m) => m.id) },
            schoolId: req.actor.schoolId,
          },
          data: { endDate: date },
        });
      }
      const checked = await this.validateRows(
        tx,
        req.actor.schoolId,
        target.schemeId,
        students.map((s, i) => ({
          row: i + 1,
          studentNo: s.studentNo,
          groupCode: target.code,
          startDate: b.date,
        })),
      );
      if (checked.issues.length)
        throw new GroupError(
          checked.issues.some((i) => i.message.includes("sig‘imi"))
            ? "GROUP_CAPACITY"
            : checked.issues.some((i) => i.column === "guruh_kodi")
              ? "GROUP_ASSIGNED"
              : "GROUP_MEMBER",
        );
      const accepted = await this.insertMembers(
        tx,
        req.actor.schoolId,
        checked.bodies,
      );
      await this.record(
        tx,
        req,
        move ? "GROUP_MEMBERS_MOVED" : "GROUP_MEMBERS_ADDED",
        id,
        {
          studentIds: b.studentIds,
          accepted,
          date: b.date,
          ...(move ? { fromGroupId: move.fromGroupId } : {}),
        },
        undefined,
        b.reason,
      );
      return {
        ...(await tx.teachingGroup.findFirstOrThrow({
          where: { id, schoolId: req.actor.schoolId },
          select: groupSelect,
        })),
        accepted,
        unchanged: checked.bodies.length - accepted,
      };
    });
  }
  endMembers(req: AuthRequest, id: string, b: MembersBody) {
    return this.write(req, async (tx) => {
      const g = await this.group(tx, req.actor.schoolId, id, true);
      this.academic.version(g, b.version);
      const date = actionDate(b.date);
      if (b.date !== schoolToday()) throw new GroupError("GROUP_HISTORY");
      const old = await tx.groupMember.findMany({
        where: {
          schoolId: req.actor.schoolId,
          groupId: id,
          studentId: { in: b.studentIds },
          startDate: { lte: date },
          endDate: { gt: date },
        },
      });
      if (old.length !== b.studentIds.length)
        throw new GroupError("GROUP_MEMBER");
      await tx.groupMember.updateMany({
        where: {
          schoolId: req.actor.schoolId,
          id: { in: old.map((m) => m.id) },
        },
        data: { endDate: date },
      });
      await this.record(
        tx,
        req,
        "GROUP_MEMBERS_ENDED",
        id,
        { studentIds: b.studentIds, date: b.date },
        undefined,
        b.reason,
      );
      return tx.teachingGroup.findFirstOrThrow({
        where: { id, schoolId: req.actor.schoolId },
        select: groupSelect,
      });
    });
  }
  async roster(req: AuthRequest, schemeId: string, q: RosterQuery) {
    await this.scheme(this.db, req.actor.schoolId, schemeId);
    const date = actionDate(q.date || schoolToday());
    if (q.groupId) {
      const g = await this.group(this.db, req.actor.schoolId, q.groupId);
      if (g.schemeId !== schemeId || g.deletedAt) throw new NotFoundException();
    }
    const query = rosterRelation(req.actor.schoolId, schemeId, date, q);
    const [items, count, members] = await this.db.$transaction([
      this.db.$queryRaw<unknown[]>(
        Prisma.sql`SELECT s."id",s."studentNo",s."lastName",s."firstName",s."middleName",s."status"::text,c."code" AS "classCode",g."id" AS "groupId",g."code" AS "groupCode",m."startDate",m."endDate" ${query} ORDER BY c."grade",c."label",regexp_replace(s."studentNo",'[0-9]+$',''),substring(s."studentNo" FROM '[0-9]+$')::numeric ASC NULLS LAST,s."studentNo",s."id" LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
      ),
      this.db.$queryRaw<{ total: number }[]>(
        Prisma.sql`SELECT COUNT(*)::int total ${query}`,
      ),
      this.db.groupMember.count({
        where: {
          schoolId: req.actor.schoolId,
          groupId: q.groupId || "00000000-0000-0000-0000-000000000000",
          startDate: { lte: date },
          endDate: { gt: date },
        },
      }),
    ]);
    return {
      items,
      total: count[0].total,
      page: q.page,
      limit: q.limit,
      hasNext: q.page * q.limit < count[0].total,
      date: stamp(date),
      members: q.groupId ? members : null,
    };
  }
  async history(req: AuthRequest, id: string, q: HistoryQuery) {
    await this.group(this.db, req.actor.schoolId, id);
    const where = { groupId: id, schoolId: req.actor.schoolId };
    const [items, total] = await this.db.$transaction([
      this.db.groupMember.findMany({
        where,
        take: q.limit,
        skip: (q.page - 1) * q.limit,
        orderBy: [{ startDate: "desc" }, { id: "desc" }],
        select: {
          id: true,
          startDate: true,
          endDate: true,
          student: {
            select: {
              id: true,
              studentNo: true,
              lastName: true,
              firstName: true,
              middleName: true,
            },
          },
          plan: { select: { schoolClass: { select: classSelect } } },
        },
      }),
      this.db.groupMember.count({ where }),
    ]);
    return {
      items,
      total,
      page: q.page,
      limit: q.limit,
      hasNext: q.page * q.limit < total,
    };
  }
  async detail(req: AuthRequest, id: string) {
    const g = await this.group(this.db, req.actor.schoolId, id),
      date = dateOnly(schoolToday());
    const teachers = await this.db.groupTeacherAssignment.findMany({
      where: { groupId: id, schoolId: req.actor.schoolId },
      take: 1001,
      select: {
        id: true,
        startDate: true,
        endDate: true,
        teacher: { select: teacherSelect },
      },
      orderBy: { startDate: "desc" },
    });
    if (teachers.length > 1000) throw new GroupError("GROUP_GUARD");
    return {
      ...g,
      teachers,
      members: await this.db.groupMember.count({
        where: {
          groupId: id,
          schoolId: req.actor.schoolId,
          startDate: { lte: date },
          endDate: { gt: date },
        },
      }),
      blockingMembers: (
        await this.db.$queryRaw<
          { count: number }[]
        >`SELECT COUNT(*)::int count FROM "GroupMember" WHERE "groupId"=${id}::uuid AND "schoolId"=${req.actor.schoolId} AND "startDate"<"endDate" AND "endDate">${date}::date`
      )[0].count,
    };
  }
}
@Controller("groups")
@Director()
export class GroupController {
  constructor(
    private readonly db: Database,
    private readonly service: GroupService,
  ) {}
  @Get("schemes") async schemes(
    @Req() req: AuthRequest,
    @Query() q: SchemeListQuery,
  ) {
    const where: Prisma.GroupSchemeWhereInput = {
      schoolId: req.actor.schoolId,
      deletedAt: null,
      ...(q.mode ? { mode: q.mode } : {}),
      ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}),
      ...(q.active ? { active: q.active === "true" } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.groupScheme.findMany({
        where,
        ...pagination(q),
        select: schemeSelect,
      }),
      this.db.groupScheme.count({ where }),
    ]);
    return pages(items, q, total);
  }
  @Post("schemes") createScheme(@Req() r: AuthRequest, @Body() b: SchemeBody) {
    return this.service.createScheme(r, b);
  }
  @Post("schemes/defaults") defaults(
    @Req() r: AuthRequest,
    @Body() b: SchemeDefaultsBody,
  ) {
    return this.service.schemeDefaults(r, b);
  }
  @Get("schemes/:id/deletion") deletion(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.schemeDeletion(r, id);
  }
  @Post("schemes/:id/delete") deleteScheme(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: DeleteGroupBody,
  ) {
    return this.service.deleteScheme(r, id, b);
  }
  @Patch("schemes/:id") updateScheme(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: SchemeUpdate,
  ) {
    return this.service.updateScheme(r, id, b);
  }
  @Get("schemes/:id/roster") roster(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: RosterQuery,
  ) {
    return this.service.roster(r, id, q);
  }
  @Get("schemes/:id/availability") availability(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: AvailabilityQuery,
  ) {
    return this.service.availability(r, id, q);
  }
  @Get("plans") async plans(@Req() r: AuthRequest, @Query() q: PlanListQuery) {
    if (q.schemeId)
      await this.service.scheme(this.db, r.actor.schoolId, q.schemeId);
    if (
      q.subjectId &&
      !(await this.db.subject.count({
        where: { id: q.subjectId, schoolId: r.actor.schoolId },
      }))
    )
      throw new NotFoundException();
    const where: Prisma.ClassTeachingPlanWhereInput = {
      schoolId: r.actor.schoolId,
      OR: [{ schemeId: null }, { scheme: { deletedAt: null } }],
      ...(q.subjectId ? { subjectId: q.subjectId } : {}),
      ...(q.schemeId ? { schemeId: q.schemeId } : {}),
      ...(q.mode ? { mode: q.mode } : {}),
      ...(q.classId ? { classId: q.classId } : {}),
      ...(q.academicYearId
        ? { schoolClass: { academicYearId: q.academicYearId } }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.classTeachingPlan.findMany({
        where,
        ...pagination(q),
        select: planSelect,
      }),
      this.db.classTeachingPlan.count({ where }),
    ]);
    return pages(items, q, total);
  }
  @Post("plans") createPlan(@Req() r: AuthRequest, @Body() b: PlanBody) {
    return this.service.createPlan(r, b);
  }
  @Post("plans/:id/end") endPlan(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: CloseBody,
  ) {
    return this.service.closePlan(r, id, b);
  }
  @Get("teachers") async teachers(
    @Req() r: AuthRequest,
    @Query() q: TeacherQuery,
  ) {
    const items = await this.db.staffProfile.findMany({
      where: {
        schoolId: r.actor.schoolId,
        active: true,
        kind: "TEACHER",
        subjects: {
          some: {
            subjectId: q.subjectId,
            schoolId: r.actor.schoolId,
            active: true,
            subject: { active: true },
          },
        },
      },
      select: teacherSelect,
      take: 1001,
      orderBy: [{ lastName: "asc" }, { id: "asc" }],
    });
    if (items.length > 1000) throw new GroupError("GROUP_GUARD");
    return { items };
  }
  @Get() async groups(@Req() r: AuthRequest, @Query() q: ListQuery) {
    const where: Prisma.TeachingGroupWhereInput = {
      deletedAt: null,
      schoolId: r.actor.schoolId,
      scheme: {
        deletedAt: null,
        ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}),
      },
      ...(q.schemeId ? { schemeId: q.schemeId } : {}),
      ...(q.active ? { active: q.active === "true" } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.teachingGroup.findMany({
        where,
        ...pagination(q),
        select: {
          ...groupSelect,
          _count: {
            select: {
              members: {
                where: {
                  schoolId: r.actor.schoolId,
                  startDate: { lte: dateOnly(schoolToday()) },
                  endDate: { gt: dateOnly(schoolToday()) },
                },
              },
            },
          },
        },
      }),
      this.db.teachingGroup.count({ where }),
    ]);
    return pages(
      items.map(({ _count, ...g }) => ({ ...g, members: _count.members })),
      q,
      total,
    );
  }
  @Post() create(@Req() r: AuthRequest, @Body() b: GroupBody) {
    return this.service.createGroup(r, b);
  }
  @Get(":id") detail(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.detail(r, id);
  }
  @Get(":id/history") history(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: HistoryQuery,
  ) {
    return this.service.history(r, id, q);
  }
  @Patch(":id") update(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: GroupUpdate,
  ) {
    return this.service.updateGroup(r, id, b);
  }
  @Post(":id/delete") delete(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: DeleteGroupBody,
  ) {
    return this.service.deleteGroup(r, id, b);
  }
  @Post(":id/teacher") teacher(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: TeacherBody,
  ) {
    return this.service.changeTeacher(r, id, b);
  }
  @Post(":id/members") add(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: MembersBody,
  ) {
    return this.service.members(r, id, b);
  }
  @Post(":id/members/move") move(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: MoveBody,
  ) {
    return this.service.members(r, id, b, b);
  }
  @Post(":id/members/end") end(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: MembersBody,
  ) {
    return this.service.endMembers(r, id, b);
  }
}
