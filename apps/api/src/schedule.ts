import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { Database } from "./database";
import { AcademicService } from "./academic";
import { AuthRequest, Director } from "./security";
import { audit } from "./audit";
import {
  BellBody,
  BellRevision,
  RemoveBell,
  ChoicesQuery,
  EndLesson,
  HistoryQuery,
  LessonBody,
  LessonRevision,
  ScheduleQuery,
  WeekQuery,
  QuarterCopyBody,
  QuarterCopyConfirm,
} from "./schedule-dto";
import { ScheduleError, scheduleDbError } from "./schedule-rules";
import { dateOnly, nextDate, schoolToday } from "./student-rules";
import { classSelect, teacherSelect } from "./group-rules";
const slotSelect = {
  id: true,
  weekday: true,
  ordinal: true,
  startMinute: true,
  endMinute: true,
} as const;
const bellSelect = {
  id: true,
  academicYearId: true,
  name: true,
  shift: true,
  weekDays: true,
  startDate: true,
  endDate: true,
  version: true,
  allClasses: true,
  classes: { select: { classId: true, schoolClass: { select: classSelect } } },
  slots: {
    select: slotSelect,
    orderBy: [
      { weekday: "asc" },
      { ordinal: "asc" },
    ] as Prisma.BellSlotOrderByWithRelationInput[],
  },
} as const;
const sourcePlan = {
  id: true,
  classId: true,
  startDate: true,
  endDate: true,
  schoolClass: { select: classSelect },
  subject: { select: { id: true, name: true, code: true } },
  teacher: { select: teacherSelect },
} as const;
const groupSource = {
  id: true,
  code: true,
  name: true,
  capacity: true,
  startDate: true,
  endDate: true,
  scheme: {
    select: {
      academicYearId: true,
      mode: true,
      subject: { select: { id: true, name: true, code: true } },
      plans: {
        select: {
          id: true,
          startDate: true,
          endDate: true,
          schoolClass: { select: classSelect },
        },
      },
    },
  },
} as const;
const termSelect = {
  id: true,
  academicYearId: true,
  name: true,
  order: true,
  startDate: true,
  endDate: true,
  status: true,
  version: true,
} as const;
const lessonSelect = {
  termId: true,
  term: { select: termSelect },
  id: true,
  seriesId: true,
  slotId: true,
  planId: true,
  groupId: true,
  roomId: true,
  teacherId: true,
  startDate: true,
  endDate: true,
  version: true,
  slot: {
    select: {
      ...slotSelect,
      scheduleId: true,
      schedule: { select: { academicYearId: true, shift: true, name: true } },
    },
  },
  room: { select: { id: true, name: true, code: true } },
  teacher: { select: teacherSelect },
  plan: { select: sourcePlan },
  group: { select: groupSource },
} as const;
type Tx = Prisma.TransactionClient;
type LessonInput = Omit<LessonBody, "termId"> & { termId?: string | null };
class CopyPreview extends Error {
  constructor(readonly result: unknown) {
    super("preview");
  }
}
const stamp = (x: Date) => x.toISOString().slice(0, 10);
const json = (x: unknown) =>
  JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue;
function range(b: { startDate: string; endDate: string }) {
  const start = dateOnly(b.startDate),
    end = nextDate(dateOnly(b.endDate));
  if (
    b.startDate < schoolToday() ||
    !(start < end) ||
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime())
  )
    throw new ScheduleError("SCHEDULE_HISTORY", 400);
  return { startDate: start, endDate: end };
}
function hasDay(from: Date, to: Date, weekday: number) {
  const iso = from.getUTCDay() || 7;
  return from.getTime() + ((weekday - iso + 7) % 7) * 86400000 < to.getTime();
}
@Injectable()
export class ScheduleService {
  constructor(
    private readonly db: Database,
    private readonly academic: AcademicService,
  ) {}
  async term(tx: Tx, sid: string, id: string) {
    const t = await tx.term.findFirst({
      where: { id, schoolId: sid },
      select: termSelect,
    });
    if (!t) throw new NotFoundException();
    return t;
  }
  async checkTerm(
    tx: Tx,
    sid: string,
    id: string,
    yearId: string,
    dates?: ReturnType<typeof range>,
  ) {
    const t = await this.term(tx, sid, id);
    if (
      t.academicYearId !== yearId ||
      t.status === "CLOSED" ||
      stamp(t.endDate) < schoolToday() ||
      (dates &&
        (dates.startDate < t.startDate || dates.endDate > nextDate(t.endDate)))
    )
      throw new ScheduleError("SCHEDULE_TERM");
    return t;
  }
  async terms(r: AuthRequest, q: ScheduleQuery) {
    await this.academic.year(this.db, r.actor.schoolId, q.academicYearId);
    const [items, legacyCount] = await this.db.$transaction([
      this.db.term.findMany({
        where: { schoolId: r.actor.schoolId, academicYearId: q.academicYearId },
        select: termSelect,
        orderBy: { order: "asc" },
      }),
      this.db.scheduleLesson.count({
        where: {
          schoolId: r.actor.schoolId,
          termId: null,
          slot: { schedule: { academicYearId: q.academicYearId } },
          NOT: { startDate: { equals: this.db.scheduleLesson.fields.endDate } },
        },
      }),
    ]);
    return { items, legacyCount };
  }
  async bell(tx: Tx, sid: string, id: string) {
    const x = await tx.bellSchedule.findFirst({
      where: { id, schoolId: sid },
      select: bellSelect,
    });
    if (!x) throw new NotFoundException();
    return x;
  }
  async lesson(tx: Tx, sid: string, id: string) {
    const x = await tx.scheduleLesson.findFirst({
      where: { id, schoolId: sid },
      select: lessonSelect,
    });
    if (!x) throw new NotFoundException();
    return x;
  }
  async record(
    tx: Tx,
    r: AuthRequest,
    action: string,
    id: string,
    after: unknown,
    before?: unknown,
    reason?: string,
  ) {
    await audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action,
      entityId: id,
      after: json(after),
      ...(before ? { before: json(before) } : {}),
      ...(reason ? { reason } : {}),
    });
  }
  async checkBell(tx: Tx, sid: string, b: BellBody) {
    const dates = range(b),
      year = await this.academic.year(tx, sid, b.academicYearId);
    this.academic.editable(year.status);
    if (
      dates.startDate < year.startDate ||
      dates.endDate > nextDate(year.endDate)
    )
      throw new ScheduleError("SCHEDULE_SOURCE", 400);
    for (let day = 1; day <= b.weekDays; day++) {
      const slots = b.slots
        .filter((s) => s.weekday === day)
        .sort((a, c) => a.ordinal - c.ordinal);
      if (
        !slots.length ||
        slots.some(
          (s, i) =>
            s.ordinal !== i + 1 ||
            s.startMinute >= s.endMinute ||
            (i > 0 && slots[i - 1].endMinute > s.startMinute),
        )
      )
        throw new ScheduleError("SCHEDULE_TIMES", 400);
    }
    if (b.slots.some((s) => s.weekday > b.weekDays))
      throw new ScheduleError("SCHEDULE_TIMES", 400);
    if (
      b.classIds.length &&
      (await tx.schoolClass.count({
        where: {
          id: { in: b.classIds },
          schoolId: sid,
          academicYearId: b.academicYearId,
          shift: b.shift,
          active: true,
        },
      })) !== b.classIds.length
    )
      throw new ScheduleError("SCHEDULE_PROFILE", 400);
    return dates;
  }
  async insertBell(tx: Tx, sid: string, b: BellBody) {
    const dates = await this.checkBell(tx, sid, b);
    if (
      await tx.bellSchedule.count({
        where: {
          schoolId: sid,
          academicYearId: b.academicYearId,
          shift: b.shift,
          startDate: { lt: dates.endDate },
          endDate: { gt: dates.startDate },
          ...(b.classIds.length
            ? {
                allClasses: false,
                classes: { some: { classId: { in: b.classIds } } },
              }
            : { allClasses: true }),
        },
      })
    )
      throw new ScheduleError("SCHEDULE_OVERLAP");
    const created = await tx.bellSchedule.create({
      data: {
        schoolId: sid,
        academicYearId: b.academicYearId,
        name: b.name,
        shift: b.shift,
        weekDays: b.weekDays,
        allClasses: !b.classIds.length,
        ...dates,
      },
      select: { id: true },
    });
    if (b.classIds.length)
      await tx.bellScheduleClass.createMany({
        data: b.classIds.map((classId) => ({
          schoolId: sid,
          scheduleId: created.id,
          classId,
        })),
      });
    await tx.bellSlot.createMany({
      data: b.slots.map((s) => ({
        ...s,
        schoolId: sid,
        scheduleId: created.id,
      })),
    });
    return this.bell(tx, sid, created.id);
  }
  createBell(r: AuthRequest, b: BellBody) {
    return this.academic.write(r, async (tx) => {
      const dates = await this.checkBell(tx, r.actor.schoolId, b);
      const affected = b.classIds.length
        ? await this.bellRules(tx, r.actor.schoolId, b, dates)
        : [];
      await this.closeBellRules(tx, affected, dates.startDate);
      const x = await this.insertBell(tx, r.actor.schoolId, b);
      const links = await this.copyBellRules(
        tx,
        r.actor.schoolId,
        affected,
        x,
        dates,
      );
      await this.record(tx, r, "SCHEDULE_TIMES_CREATED", x.id, {
        ...x,
        lessons: links,
      });
      return x;
    });
  }
  async bellRules(
    tx: Tx,
    sid: string,
    b: BellBody,
    dates: ReturnType<typeof range>,
    old?: Awaited<ReturnType<ScheduleService["bell"]>>,
  ) {
    const rules = await tx.scheduleLesson.findMany({
      where: {
        schoolId: sid,
        endDate: { gt: dates.startDate },
        startDate: { lt: old?.endDate || dates.endDate },
        NOT: { startDate: { equals: tx.scheduleLesson.fields.endDate } },
        OR: [
          ...(old ? [{ slot: { scheduleId: old.id } }] : []),
          ...(b.classIds.length
            ? [
                { plan: { classId: { in: b.classIds } } },
                {
                  group: {
                    scheme: {
                      plans: {
                        some: {
                          classId: { in: b.classIds },
                          startDate: { lt: dates.endDate },
                          endDate: { gt: dates.startDate },
                        },
                      },
                    },
                  },
                },
              ]
            : []),
        ],
      },
      select: lessonSelect,
      take: 501,
    });
    if (rules.length > 500) throw new ScheduleError("SCHEDULE_LIMIT");
    const profiles = await tx.bellSchedule.findMany({
      where: {
        schoolId: sid,
        academicYearId: b.academicYearId,
        shift: b.shift,
      },
      select: bellSelect,
      take: 101,
    });
    if (profiles.length > 100) throw new ScheduleError("SCHEDULE_LIMIT");
    return rules.map((lesson) => {
      if (old && lesson.slot.scheduleId === old.id)
        return { lesson, ordinal: lesson.slot.ordinal, own: true };
      const classId =
        lesson.plan?.classId ||
        lesson.group?.scheme.plans.find((p) =>
          b.classIds.includes(p.schoolClass.id),
        )?.schoolClass.id;
      const at =
        lesson.startDate > dates.startDate ? lesson.startDate : dates.startDate;
      const previous =
        old ||
        profiles.find(
          (p) =>
            !p.allClasses &&
            p.classes.some((c) => c.classId === classId) &&
            p.startDate <= at &&
            p.endDate > at,
        ) ||
        profiles.find(
          (p) => p.allClasses && p.startDate <= at && p.endDate > at,
        );
      const slot = previous?.slots.find(
        (s) =>
          s.weekday === lesson.slot.weekday &&
          s.startMinute === lesson.slot.startMinute &&
          s.endMinute === lesson.slot.endMinute,
      );
      if (!slot) throw new ScheduleError("SCHEDULE_PROFILE");
      return { lesson, ordinal: slot.ordinal, own: false };
    });
  }
  async closeBellRules(
    tx: Tx,
    rules: Awaited<ReturnType<ScheduleService["bellRules"]>>,
    date: Date,
  ) {
    for (const { lesson } of rules)
      await tx.scheduleLesson.update({
        where: { id: lesson.id },
        data: {
          endDate: lesson.startDate > date ? lesson.startDate : date,
          version: { increment: 1 },
        },
      });
  }
  async copyBellRules(
    tx: Tx,
    sid: string,
    rules: Awaited<ReturnType<ScheduleService["bellRules"]>>,
    bell: Awaited<ReturnType<ScheduleService["bell"]>>,
    dates: ReturnType<typeof range>,
  ) {
    const links = [];
    for (const { lesson: l, ordinal, own } of rules) {
      const slot = bell.slots.find(
        (s) => s.weekday === l.slot.weekday && s.ordinal === ordinal,
      );
      if (
        !slot ||
        l.startDate >= dates.endDate ||
        (own && l.endDate > dates.endDate)
      )
        throw new ScheduleError("SCHEDULE_SOURCE");
      const from =
          l.startDate > dates.startDate ? l.startDate : dates.startDate,
        to = l.endDate < dates.endDate ? l.endDate : dates.endDate;
      const copy = async (slotId: string, start: Date, end: Date) =>
        this.insertLesson(
          tx,
          sid,
          {
            slotId,
            termId: l.termId,
            planId: l.planId || undefined,
            groupId: l.groupId || undefined,
            roomId: l.roomId,
            startDate: stamp(start),
            endDate: stamp(new Date(end.getTime() - 86400000)),
          },
          l.seriesId,
        );
      const next = hasDay(from, to, slot.weekday)
        ? await copy(slot.id, from, to)
        : null;
      const suffix =
        l.endDate > dates.endDate &&
        hasDay(dates.endDate, l.endDate, l.slot.weekday)
          ? await copy(l.slotId, dates.endDate, l.endDate)
          : null;
      links.push({
        old: this.snapshot(l),
        next: next ? this.snapshot(next) : null,
        suffix: suffix ? this.snapshot(suffix) : null,
      });
    }
    return links;
  }
  async source(
    tx: Tx,
    sid: string,
    b: LessonInput,
    dates: ReturnType<typeof range>,
  ) {
    if (!!b.planId === !!b.groupId)
      throw new ScheduleError("SCHEDULE_SOURCE", 400);
    const slot = await tx.bellSlot.findFirst({
      where: { id: b.slotId, schoolId: sid },
      select: { ...slotSelect, schedule: { select: bellSelect } },
    });
    if (!slot) throw new NotFoundException();
    if (
      dates.startDate < slot.schedule.startDate ||
      dates.endDate > slot.schedule.endDate ||
      !hasDay(dates.startDate, dates.endDate, slot.weekday)
    )
      throw new ScheduleError("SCHEDULE_SOURCE", 400);
    const year = await this.academic.year(
      tx,
      sid,
      slot.schedule.academicYearId,
    );
    this.academic.editable(year.status);
    if (b.termId) await this.checkTerm(tx, sid, b.termId, year.id, dates);
    const room = await tx.room.findFirst({
      where: { id: b.roomId, schoolId: sid, active: true },
      select: { id: true },
    });
    if (!room) throw new NotFoundException();
    let teacherId: string | undefined;
    if (b.planId) {
      const p = await tx.classTeachingPlan.findFirst({
        where: {
          id: b.planId,
          schoolId: sid,
          ...(!slot.schedule.allClasses
            ? { classId: { in: slot.schedule.classes.map((c) => c.classId) } }
            : {}),
          mode: "WHOLE_CLASS",
          startDate: { lte: dates.startDate },
          endDate: { gte: dates.endDate },
          schoolClass: {
            active: true,
            academicYearId: year.id,
            shift: {in:slot.schedule.shift==='AFTERNOON'?['AFTERNOON']:['MORNING','FULL_DAY']},
          },
          subject: { active: true },
        },
        select: { teacherId: true },
      });
      teacherId = p?.teacherId || undefined;
    }
    if (b.groupId) {
      const g = await tx.teachingGroup.findFirst({
        where: {
          id: b.groupId,
          schoolId: sid,
          active: true,
          deletedAt: null,
          startDate: { lte: dates.startDate },
          endDate: { gte: dates.endDate },
          scheme: {
            active: true,
            deletedAt: null,
            academicYearId: year.id,
            subject: { active: true },
            plans: {
              some: {
                startDate: { lte: dates.startDate },
                endDate: { gte: dates.endDate },
                ...(!slot.schedule.allClasses
                  ? {
                      classId: {
                        in: slot.schedule.classes.map((c) => c.classId),
                      },
                    }
                  : {}),
              },
              every: {
                schoolClass: { active: true, shift:{in:slot.schedule.shift==='AFTERNOON'?['AFTERNOON']:['MORNING','FULL_DAY']} },
              },
            },
          },
        },
        select: {
          teachers: {
            where: {
              startDate: { lte: dates.startDate },
              endDate: { gte: dates.endDate },
            },
            select: { teacherId: true },
          },
        },
      });
      if (g?.teachers.length === 1) teacherId = g.teachers[0].teacherId;
    }
    if (!teacherId) throw new ScheduleError("SCHEDULE_SOURCE");
    return teacherId;
  }
  async insertLesson(tx: Tx, sid: string, b: LessonInput, seriesId?: string) {
    const dates = range(b),
      teacherId = await this.source(tx, sid, b, dates),
      id = randomUUID();
    return tx.scheduleLesson.create({
      data: {
        id,
        schoolId: sid,
        slotId: b.slotId,
        termId: b.termId || null,
        planId: b.planId || null,
        groupId: b.groupId || null,
        roomId: b.roomId,
        teacherId,
        ...dates,
        seriesId: seriesId || id,
      },
      select: lessonSelect,
    });
  }
  createLesson(r: AuthRequest, b: LessonBody) {
    return this.academic.write(r, async (tx) => {
      if (
        (await tx.scheduleLesson.count({
          where: {
            schoolId: r.actor.schoolId,
            endDate: { gt: dateOnly(schoolToday()) },
          },
        })) >= 5000
      )
        throw new ScheduleError("SCHEDULE_LIMIT");
      const x = await this.insertLesson(tx, r.actor.schoolId, b);
      await this.record(
        tx,
        r,
        "SCHEDULE_LESSON_CREATED",
        x.id,
        this.snapshot(x),
      );
      return x;
    });
  }
  snapshot(
    x: Prisma.ScheduleLessonGetPayload<{ select: typeof lessonSelect }>,
  ) {
    return {
      id: x.id,
      seriesId: x.seriesId,
      termId: x.termId,
      slotId: x.slotId,
      planId: x.planId,
      groupId: x.groupId,
      roomId: x.roomId,
      teacherId: x.teacherId,
      startDate: x.startDate,
      endDate: x.endDate,
      version: x.version,
    };
  }
  async end(tx: Tx, r: AuthRequest, id: string, b: EndLesson) {
    const old = await this.lesson(tx, r.actor.schoolId, id);
    this.academic.version(old, b.version);
    const date = dateOnly(b.date);
    if (b.date < schoolToday() || date < old.startDate || date >= old.endDate)
      throw new ScheduleError("SCHEDULE_HISTORY");
    const year = await this.academic.year(
      tx,
      r.actor.schoolId,
      old.slot.schedule.academicYearId,
    );
    this.academic.editable(year.status);
    if (old.termId)
      await this.checkTerm(tx, r.actor.schoolId, old.termId, year.id);
    await tx.scheduleLesson.update({
      where: { id, schoolId: r.actor.schoolId, version: b.version },
      data: { endDate: date, version: { increment: 1 } },
    });
    return old;
  }
  endLesson(r: AuthRequest, id: string, b: EndLesson) {
    return this.academic.write(r, async (tx) => {
      const old = await this.end(tx, r, id, b),
        next = await this.lesson(tx, r.actor.schoolId, id);
      await this.record(
        tx,
        r,
        "SCHEDULE_LESSON_ENDED",
        id,
        this.snapshot(next),
        this.snapshot(old),
        b.reason,
      );
      return next;
    });
  }
  reviseLesson(r: AuthRequest, id: string, b: LessonRevision) {
    return this.academic.write(r, async (tx) => {
      const old = await this.end(tx, r, id, {
        version: b.version,
        date: b.startDate,
        reason: b.reason,
      });
      if (old.termId !== b.termId) throw new ScheduleError("SCHEDULE_TERM");
      const next = await this.insertLesson(
        tx,
        r.actor.schoolId,
        b,
        old.seriesId,
      );
      await this.record(
        tx,
        r,
        "SCHEDULE_LESSON_CHANGED",
        next.id,
        { ...this.snapshot(next), previousId: old.id },
        this.snapshot(old),
        b.reason,
      );
      return next;
    });
  }
  reviseBell(r: AuthRequest, id: string, b: BellRevision) {
    return this.academic.write(r, async (tx) => {
      const old = await this.bell(tx, r.actor.schoolId, id);
      this.academic.version(old, b.version);
      const dates = await this.checkBell(tx, r.actor.schoolId, b);
      if (
        b.academicYearId !== old.academicYearId ||
        b.shift !== old.shift ||
        dates.startDate < old.startDate ||
        dates.startDate >= old.endDate
      )
        throw new ScheduleError("SCHEDULE_HISTORY");
      const affected = await this.bellRules(
        tx,
        r.actor.schoolId,
        b,
        dates,
        old,
      );
      await this.closeBellRules(tx, affected, dates.startDate);
      await tx.bellSchedule.update({
        where: { id, schoolId: r.actor.schoolId, version: b.version },
        data: { endDate: dates.startDate, version: { increment: 1 } },
      });
      const next = await this.insertBell(tx, r.actor.schoolId, b);
      const links = await this.copyBellRules(
        tx,
        r.actor.schoolId,
        affected,
        next,
        dates,
      );
      await this.record(
        tx,
        r,
        "SCHEDULE_TIMES_CHANGED",
        next.id,
        { schedule: next, lessons: links },
        old,
        b.reason,
      );
      return next;
    });
  }
  async copyQuarter(r: AuthRequest, b: QuarterCopyBody | QuarterCopyConfirm) {
    try {
      return await this.academic.write(r, async (tx) => {
        const sid = r.actor.schoolId;
        const from = await this.term(tx, sid, b.sourceTermId);
        const to = await this.term(tx, sid, b.targetTermId);
        const year = await this.academic.year(tx, sid, to.academicYearId);
        this.academic.editable(year.status);
        await this.checkTerm(tx, sid, to.id, year.id);
        const reference = dateOnly(b.sourceDate);
        if (
          from.academicYearId !== year.id ||
          from.order >= to.order ||
          reference < from.startDate ||
          reference > from.endDate
        )
          throw new ScheduleError("SCHEDULE_TERM", 400);
        const dates = range({
          startDate: [schoolToday(), stamp(to.startDate)].sort().at(-1)!,
          endDate: stamp(to.endDate),
        });
        const rules = await tx.scheduleLesson.findMany({
          where: {
            schoolId: sid,
            termId: from.id,
            startDate: { lte: reference },
            endDate: { gt: reference },
          },
          select: lessonSelect,
          orderBy: { id: "asc" },
          take: 5001,
        });
        if (!rules.length) throw new ScheduleError("SCHEDULE_COPY_EMPTY", 400);
        if (rules.length > 5000) throw new ScheduleError("SCHEDULE_LIMIT");
        const profiles = await tx.bellSchedule.findMany({
          where: { schoolId: sid, academicYearId: year.id },
          select: bellSelect,
          orderBy: { id: "asc" },
          take: 101,
        });
        if (profiles.length > 100) throw new ScheduleError("SCHEDULE_LIMIT");
        const bodies: {
          body: LessonBody;
          rule: (typeof rules)[number];
          ordinal: number;
        }[] = [];
        for (const rule of rules) {
          const classId =
            rule.plan?.classId ||
            rule.group?.scheme.plans
              .filter((p) => p.startDate <= reference && p.endDate > reference)
              .map((p) => p.schoolClass)
              .sort(
                (a, b) =>
                  a.grade - b.grade ||
                  a.code.localeCompare(b.code, "en", { numeric: true }),
              )[0]?.id;
          if (!classId) throw new ScheduleError("SCHEDULE_SOURCE");
          const relevant = profiles.filter(
            (p) =>
              p.shift === rule.slot.schedule.shift &&
              (p.allClasses || p.classes.some((c) => c.classId === classId)),
          );
          const effective = (at: Date) =>
            relevant.find(
              (p) => !p.allClasses && p.startDate <= at && p.endDate > at,
            ) ||
            relevant.find(
              (p) => p.allClasses && p.startDate <= at && p.endDate > at,
            );
          // Use the displayed class period rather than another class's stored
          // ordinal for a shared level lesson with matching actual times.
          const origin = effective(reference)?.slots.find(
            (s) =>
              s.weekday === rule.slot.weekday &&
              s.startMinute === rule.slot.startMinute &&
              s.endMinute === rule.slot.endMinute,
          );
          if (!origin) throw new ScheduleError("SCHEDULE_PROFILE");
          const cuts = [
            ...new Set([
              dates.startDate.getTime(),
              dates.endDate.getTime(),
              ...relevant.flatMap((p) => [
                p.startDate.getTime(),
                p.endDate.getTime(),
              ]),
            ]),
          ]
            .filter(
              (at) =>
                at >= dates.startDate.getTime() &&
                at <= dates.endDate.getTime(),
            )
            .sort((a, c) => a - c);
          for (let i = 0; i < cuts.length - 1; i++) {
            const start = new Date(cuts[i]),
              end = new Date(cuts[i + 1]);
            if (!hasDay(start, end, rule.slot.weekday)) continue;
            const slot = effective(start)?.slots.find(
              (s) =>
                s.weekday === rule.slot.weekday && s.ordinal === origin.ordinal,
            );
            if (!slot) throw new ScheduleError("SCHEDULE_PROFILE");
            if (bodies.length >= 5000)
              throw new ScheduleError("SCHEDULE_LIMIT");
            bodies.push({
              rule,
              ordinal: origin.ordinal,
              body: {
                termId: to.id,
                slotId: slot.id,
                planId: rule.planId || undefined,
                groupId: rule.groupId || undefined,
                roomId: rule.roomId,
                startDate: stamp(start),
                endDate: stamp(new Date(end.getTime() - 86400000)),
              },
            });
          }
        }
        if (!bodies.length) throw new ScheduleError("SCHEDULE_COPY_EMPTY", 400);
        if (bodies.length > 5000) throw new ScheduleError("SCHEDULE_LIMIT");
        const existing = await tx.scheduleLesson.findMany({
          where: { schoolId: sid, endDate: { gt: dateOnly(schoolToday()) } },
          select: {
            id: true,
            termId: true,
            slotId: true,
            planId: true,
            groupId: true,
            teacherId: true,
            roomId: true,
            startDate: true,
            endDate: true,
            version: true,
          },
          orderBy: { id: "asc" },
          take: 5001,
        });
        if (existing.length + bodies.length > 5000)
          throw new ScheduleError("SCHEDULE_LIMIT");
        const data: Prisma.ScheduleLessonCreateManyInput[] = [],
          items = [];
        const copiedSeries = new Map<string, string>();
        const slotProfiles = new Map(
          profiles.flatMap((p) => p.slots.map((s) => [s.id, p.id] as const)),
        );
        const sources = new Map<string, string>();
        const teachers = new Map<
          string,
          Prisma.StaffProfileGetPayload<{ select: typeof teacherSelect }>
        >();
        const rooms = new Map<
          string,
          { id: string; name: string; code: string }
        >();
        for (const { body, rule, ordinal } of bodies) {
          const period = range(body);
          // School lock, immutable slots, identical profile/source/dates/room:
          // reuse only within this transaction. Each weekday was checked above;
          // the DB still validates every inserted rule and actual conflict.
          const key = JSON.stringify([
            slotProfiles.get(body.slotId),
            body.planId,
            body.groupId,
            body.roomId,
            body.startDate,
            body.endDate,
          ]);
          let teacherId = sources.get(key);
          if (!teacherId) {
            teacherId = await this.source(tx, sid, body, period);
            sources.set(key, teacherId);
          }
          let teacher = teachers.get(teacherId);
          if (!teacher) {
            teacher = await tx.staffProfile.findFirstOrThrow({
              where: { id: teacherId, schoolId: sid },
              select: teacherSelect,
            });
            teachers.set(teacherId, teacher);
          }
          let room = rooms.get(body.roomId);
          if (!room) {
            room = await tx.room.findFirstOrThrow({
              where: { id: body.roomId, schoolId: sid },
              select: { id: true, name: true, code: true },
            });
            rooms.set(body.roomId, room);
          }
          const id = randomUUID();
          const seriesId = copiedSeries.get(rule.seriesId) || id;
          copiedSeries.set(rule.seriesId, seriesId);
          data.push({
            id,
            seriesId,
            schoolId: sid,
            termId: to.id,
            slotId: body.slotId,
            planId: body.planId || null,
            groupId: body.groupId || null,
            roomId: body.roomId,
            teacherId,
            ...period,
          });
          items.push({
            sourceId: rule.id,
            sourceVersion: rule.version,
            ...body,
            weekday: rule.slot.weekday,
            ordinal,
            subject: rule.plan?.subject || rule.group!.scheme.subject,
            teacher,
            room,
            group: rule.group
              ? {
                  id: rule.group.id,
                  name: rule.group.name,
                  code: rule.group.code,
                }
              : null,
            classes: rule.plan
              ? [rule.plan.schoolClass]
              : [
                  ...new Map(
                    rule
                      .group!.scheme.plans.filter(
                        (p) =>
                          p.startDate < p.endDate &&
                          p.startDate < period.endDate &&
                          p.endDate > period.startDate,
                      )
                      .map((p) => [p.schoolClass.id, p.schoolClass] as const),
                  ).values(),
                ],
          });
        }
        const fingerprint = createHash("sha256")
          .update(JSON.stringify({ from, to, year, profiles, items, existing }))
          .digest("hex");
        if (b instanceof QuarterCopyConfirm && b.fingerprint !== fingerprint)
          throw new ScheduleError("SCHEDULE_COPY_STALE");
        // Preview executes these same scoped writes and DB conflict guards but
        // always rolls them back. Confirm cannot bypass validation by forging IDs
        // or a digest, and preview leaves no data/audit artifacts.
        // Keep the same INSERT statement/row guards for preview and confirm,
        // with one bound JSON document instead of thousands of ORM parameters.
        const rows = data.map(x => ({
          id: x.id, seriesId: x.seriesId, slotId: x.slotId, planId: x.planId,
          groupId: x.groupId, roomId: x.roomId, teacherId: x.teacherId,
          startDate: typeof x.startDate === 'string' ? x.startDate.slice(0,10) : stamp(x.startDate),
          endDate: typeof x.endDate === 'string' ? x.endDate.slice(0,10) : stamp(x.endDate),
        }));
        await tx.$executeRaw`
          INSERT INTO "ScheduleLesson" ("id","seriesId","schoolId","termId","slotId","planId","groupId","roomId","teacherId","startDate","endDate")
          SELECT r."id",r."seriesId",${sid},${to.id}::uuid,r."slotId",r."planId",r."groupId",r."roomId",r."teacherId",r."startDate",r."endDate"
          FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r("id" uuid,"seriesId" uuid,"slotId" uuid,"planId" uuid,"groupId" uuid,"roomId" uuid,"teacherId" uuid,"startDate" date,"endDate" date)`;
        const result = {
          sourceTerm: from,
          targetTerm: to,
          sourceDate: b.sourceDate,
          startDate: stamp(dates.startDate),
          endDate: stamp(to.endDate),
          fingerprint,
          items,
        };
        if (!(b instanceof QuarterCopyConfirm)) throw new CopyPreview(result);
        await this.record(
          tx,
          r,
          "SCHEDULE_QUARTER_COPIED",
          to.id,
          {
            sourceTermId: from.id,
            sourceDate: b.sourceDate,
            targetTermId: to.id,
            lessons: data.map(({ schoolId: _school, ...x }) => x),
          },
          undefined,
          b.reason,
        );
        return { count: data.length, termId: to.id };
      });
    } catch (e) {
      if (e instanceof CopyPreview) return e.result;
      throw e;
    }
  }
  removeBell(r: AuthRequest, id: string, b: RemoveBell) {
    return this.academic.write(r, async (tx) => {
      const sid = r.actor.schoolId;
      const old = await this.bell(tx, sid, id);
      if (
        await tx.bellScheduleRemoval.findFirst({
          where: { scheduleId: id, schoolId: sid },
        })
      )
        return { id, removed: true };
      this.academic.version(old, b.version);
      const year = await this.academic.year(tx, sid, old.academicYearId);
      this.academic.editable(year.status);
      const now = dateOnly(schoolToday());
      const future = await tx.scheduleLesson.findMany({
        where: {
          schoolId: sid,
          slot: { scheduleId: id },
          endDate: { gt: now },
        },
        select: {
          startDate: true,
          endDate: true,
          slot: { select: { weekday: true } },
        },
        take: 5001,
      });
      if (future.length > 5000) throw new ScheduleError("SCHEDULE_LIMIT");
      if (
        future.some((l) => {
          const at = l.startDate > now ? l.startDate : now;
          const first =
            at.getTime() +
            ((l.slot.weekday - (at.getUTCDay() || 7) + 7) % 7) * 86400000;
          return first < l.endDate.getTime();
        })
      )
        throw new ScheduleError("SCHEDULE_TIMES_IN_USE");
      if (old.startDate < old.endDate && old.endDate > now) {
        // End only the present/future range; the DB also checks other lessons
        // relying on this profile's class coverage (e.g. shared level lessons).
        try {
          await tx.bellSchedule.update({
            where: { id, schoolId: sid, version: b.version },
            data: {
              endDate: old.startDate > now ? old.startDate : now,
              version: { increment: 1 },
            },
          });
        } catch (error) {
          const safe = scheduleDbError(error);
          if (
            safe?.code === "SCHEDULE_PROFILE" ||
            safe?.code === "SCHEDULE_SOURCE"
          )
            throw new ScheduleError("SCHEDULE_TIMES_IN_USE");
          throw error;
        }
      }
      await tx.bellScheduleRemoval.create({
        data: { scheduleId: id, schoolId: sid },
      });
      const after = await this.bell(tx, sid, id);
      await this.record(
        tx,
        r,
        "SCHEDULE_TIMES_REMOVED",
        id,
        { ...after, removed: true },
        old,
        b.reason,
      );
      return { id, removed: true };
    });
  }
  async list(r: AuthRequest, q: ScheduleQuery, tx: Tx = this.db) {
    await this.academic.year(tx, r.actor.schoolId, q.academicYearId);
    const items = await tx.bellSchedule.findMany({
      where: {
        schoolId: r.actor.schoolId,
        academicYearId: q.academicYearId,
        removal: { is: null },
        ...(q.shift ? { shift: q.shift } : {}),
      },
      select: bellSelect,
      orderBy: { startDate: "desc" },
      take: 101,
    });
    if (items.length > 100) throw new ScheduleError("SCHEDULE_LIMIT");
    return { items };
  }
  async choices(r: AuthRequest, q: ChoicesQuery, tx: Tx = this.db) {
    const b = await this.bell(tx, r.actor.schoolId, q.scheduleId),
      dates = range(q);
    if (dates.startDate < b.startDate || dates.endDate > b.endDate)
      throw new ScheduleError("SCHEDULE_SOURCE", 400);
    await this.checkTerm(
      tx,
      r.actor.schoolId,
      q.termId,
      b.academicYearId,
      dates,
    );
    const [plans, groups, rooms] = await Promise.all([
      tx.classTeachingPlan.findMany({
        where: {
          schoolId: r.actor.schoolId,
          mode: "WHOLE_CLASS",
          ...(!b.allClasses
            ? { classId: { in: b.classes.map((c) => c.classId) } }
            : {}),
          startDate: { lte: dates.startDate },
          endDate: { gte: dates.endDate },
          subject: { active: true },
          schoolClass: {
            active: true,
            academicYearId: b.academicYearId,
            shift: b.shift,
          },
          teacher: { active: true, kind: "TEACHER" },
        },
        select: sourcePlan,
        take: 1001,
      }),
      tx.teachingGroup.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          deletedAt: null,
          startDate: { lte: dates.startDate },
          endDate: { gte: dates.endDate },
          scheme: {
            active: true,
            deletedAt: null,
            academicYearId: b.academicYearId,
            subject: { active: true },
            plans: {
              every: { schoolClass: { active: true, shift: b.shift } },
              ...(!b.allClasses
                ? { some: { classId: { in: b.classes.map((c) => c.classId) } } }
                : {}),
            },
          },
          teachers: {
            some: {
              startDate: { lte: dates.startDate },
              endDate: { gte: dates.endDate },
              teacher: { active: true, kind: "TEACHER" },
            },
          },
        },
        select: {
          ...groupSource,
          schemeId: true,
          teachers: {
            where: {
              startDate: { lte: dates.startDate },
              endDate: { gte: dates.endDate },
            },
            select: { teacher: { select: teacherSelect } },
          },
        },
        take: 1001,
      }),
      tx.room.findMany({
        where: { schoolId: r.actor.schoolId, active: true },
        select: { id: true, name: true, code: true, capacity: true },
        orderBy: { code: "asc" },
        take: 1001,
      }),
    ]);
    if (plans.length > 1000 || groups.length > 1000 || rooms.length > 1000)
      throw new ScheduleError("SCHEDULE_LIMIT");
    return { plans, groups, rooms };
  }
  async week(r: AuthRequest, q: WeekQuery) {
    await this.academic.year(this.db, r.actor.schoolId, q.academicYearId);
    const selected = dateOnly(q.date),
      start = new Date(
        selected.getTime() - ((selected.getUTCDay() + 6) % 7) * 86400000,
      ),
      end = new Date(start.getTime() + 7 * 86400000);
    const term = q.termId
      ? await this.term(this.db, r.actor.schoolId, q.termId)
      : null;
    if (
      term &&
      (term.academicYearId !== q.academicYearId ||
        selected < term.startDate ||
        selected > term.endDate)
    )
      throw new ScheduleError("SCHEDULE_TERM", 400);
    if (q.targetId) {
      const ok =
        q.view === "CLASS"
          ? await this.db.schoolClass.count({
              where: {
                id: q.targetId,
                schoolId: r.actor.schoolId,
                academicYearId: q.academicYearId,
              },
            })
          : q.view === "TEACHER"
            ? await this.db.staffProfile.count({
                where: {
                  id: q.targetId,
                  schoolId: r.actor.schoolId,
                  kind: "TEACHER",
                },
              })
            : await this.db.room.count({
                where: { id: q.targetId, schoolId: r.actor.schoolId },
              });
      if (!ok) throw new NotFoundException();
    }
    const filter: Prisma.ScheduleLessonWhereInput =
      q.view === "TEACHER"
        ? { teacherId: q.targetId }
        : q.view === "ROOM"
          ? { roomId: q.targetId }
          : q.targetId
            ? {
                OR: [
                  { plan: { classId: q.targetId } },
                  {
                    group: {
                      scheme: {
                        plans: {
                          some: {
                            classId: q.targetId,
                            startDate: { lt: end },
                            endDate: { gt: start },
                          },
                        },
                      },
                    },
                  },
                ],
              }
            : {};
    const [schedules, rows] = await this.db.$transaction([
      this.db.bellSchedule.findMany({
        where: {
          schoolId: r.actor.schoolId,
          academicYearId: q.academicYearId,
          startDate: { lt: end },
          endDate: { gt: start },
          ...(q.shift ? { shift: q.shift } : {}),
        },
        select: bellSelect,
        orderBy: { shift: "asc" },
      }),
      this.db.scheduleLesson.findMany({
        where: {
          schoolId: r.actor.schoolId,
          startDate: { lt: end },
          endDate: { gt: start },
          slot: {
            schedule: {
              academicYearId: q.academicYearId,
              ...(q.shift ? { shift: q.shift } : {}),
            },
          },
          ...filter,
          ...(q.termId
            ? { termId: q.termId }
            : q.legacy
              ? { termId: null }
              : {}),
        },
        select: lessonSelect,
        take: 5001,
        orderBy: { startDate: "asc" },
      }),
    ]);
    if (rows.length > 5000) throw new ScheduleError("SCHEDULE_LIMIT");
    const lessons = rows.flatMap((l) => {
      const date = new Date(start.getTime() + (l.slot.weekday - 1) * 86400000);
      if (
        date < l.startDate ||
        date >= l.endDate ||
        (term && (date < term.startDate || date > term.endDate))
      )
        return [];
      const classes = l.plan
        ? [l.plan.schoolClass]
        : l.group?.scheme.plans
            .filter((p) => p.startDate <= date && p.endDate > date)
            .map((p) => p.schoolClass) || [];
      if (
        q.view === "CLASS" &&
        q.targetId &&
        !classes.some((c) => c.id === q.targetId)
      )
        return [];
      return [
        {
          id: l.id,
          seriesId: l.seriesId,
          termId: l.termId,
          term: l.term,
          version: l.version,
          date: date.toISOString().slice(0, 10),
          startDate: l.startDate,
          endDate: l.endDate,
          slot: l.slot,
          planId: l.planId,
          groupId: l.groupId,
          room: l.room,
          teacher: l.teacher,
          subject: l.plan?.subject || l.group!.scheme.subject,
          mode: l.plan ? "WHOLE_CLASS" : l.group!.scheme.mode,
          group: l.group
            ? { id: l.group.id, code: l.group.code, name: l.group.name }
            : null,
          classes,
        },
      ];
    });
    const visibleSchedules = schedules
      .map((b) => ({
        ...b,
        visibleDates: Array.from({ length: 7 }, (_, i) =>
          new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10),
        ).filter((at) => {
          if (term && (at < stamp(term.startDate) || at > stamp(term.endDate)))
            return false;
          if (
            at < b.startDate.toISOString().slice(0, 10) ||
            at >= b.endDate.toISOString().slice(0, 10)
          )
            return false;
          if (q.view !== "CLASS" || !q.targetId) return true;
          if (!b.allClasses)
            return b.classes.some((c) => c.classId === q.targetId);
          return !schedules.some(
            (x) =>
              !x.allClasses &&
              x.shift === b.shift &&
              x.classes.some((c) => c.classId === q.targetId) &&
              x.startDate.toISOString().slice(0, 10) <= at &&
              x.endDate.toISOString().slice(0, 10) > at,
          );
        }),
      }))
      .filter((b) => b.visibleDates.length);
    // One shared lesson may occupy different period numbers across classes.
    if (q.view === "CLASS" && q.targetId)
      for (const l of lessons) {
        const b = visibleSchedules.find(
          (b) =>
            b.visibleDates.includes(l.date) &&
            b.shift === l.slot.schedule.shift &&
            b.slots.some(
              (s) =>
                s.weekday === l.slot.weekday &&
                s.startMinute === l.slot.startMinute &&
                s.endMinute === l.slot.endMinute,
            ),
        );
        const slot = b?.slots.find(
          (s) =>
            s.weekday === l.slot.weekday &&
            s.startMinute === l.slot.startMinute &&
            s.endMinute === l.slot.endMinute,
        );
        if (slot) l.slot = { ...l.slot, ordinal: slot.ordinal };
      }
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: new Date(end.getTime() - 86400000).toISOString().slice(0, 10),
      term,
      schedules: visibleSchedules,
      lessons,
    };
  }
  detail(r: AuthRequest, id: string) {
    return this.lesson(this.db, r.actor.schoolId, id);
  }
  async history(r: AuthRequest, id: string, q: HistoryQuery) {
    const l = await this.lesson(this.db, r.actor.schoolId, id);
    const items = await this.db.scheduleLesson.findMany({
      where: { schoolId: r.actor.schoolId, seriesId: l.seriesId },
      select: lessonSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (q.page - 1) * 25,
      take: 26,
    });
    return { items: items.slice(0, 25), hasNext: items.length > 25 };
  }
}
@Controller("schedule")
@Director()
export class ScheduleController {
  constructor(private readonly service: ScheduleService) {}
  @Get("terms") terms(@Req() r: AuthRequest, @Query() q: ScheduleQuery) {
    return this.service.terms(r, q);
  }
  @Post("quarters/preview") preview(
    @Req() r: AuthRequest,
    @Body() b: QuarterCopyBody,
  ) {
    return this.service.copyQuarter(r, b);
  }
  @Post("quarters/copy") copy(
    @Req() r: AuthRequest,
    @Body() b: QuarterCopyConfirm,
  ) {
    return this.service.copyQuarter(r, b);
  }
  @Get("times") list(@Req() r: AuthRequest, @Query() q: ScheduleQuery) {
    return this.service.list(r, q);
  }
  @Post("times") createBell(@Req() r: AuthRequest, @Body() b: BellBody) {
    return this.service.createBell(r, b);
  }
  @Post("times/:id/revise") reviseBell(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: BellRevision,
  ) {
    return this.service.reviseBell(r, id, b);
  }
  @Post("times/:id/remove") removeBell(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: RemoveBell,
  ) {
    return this.service.removeBell(r, id, b);
  }
  @Get("choices") choices(@Req() r: AuthRequest, @Query() q: ChoicesQuery) {
    return this.service.choices(r, q);
  }
  @Get("week") week(@Req() r: AuthRequest, @Query() q: WeekQuery) {
    return this.service.week(r, q);
  }
  @Post("lessons") create(@Req() r: AuthRequest, @Body() b: LessonBody) {
    return this.service.createLesson(r, b);
  }
  @Get("lessons/:id") detail(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.service.detail(r, id);
  }
  @Get("lessons/:id/history") history(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() q: HistoryQuery,
  ) {
    return this.service.history(r, id, q);
  }
  @Post("lessons/:id/revise") revise(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: LessonRevision,
  ) {
    return this.service.reviseLesson(r, id, b);
  }
  @Post("lessons/:id/end") end(
    @Req() r: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() b: EndLesson,
  ) {
    return this.service.endLesson(r, id, b);
  }
}
