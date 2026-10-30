import {
  Body,
  Controller,
  Injectable,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Prisma } from "@prisma/client";
import { Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { TimetableManagementGuard, TimetableService } from "./timetable";
import { TimetableUploadLimit } from "./timetable-import";
import { Authenticated, AuthRequest } from "./security";
import { SettingsError } from "./settings-rules";
import { dateOnly, nextDate, schoolToday } from "./student-rules";
import { teacherFor } from "./group-rules";
import {
  ASSIGNMENT_HEADERS,
  parseInWorker,
  templateParts,
  zipParts,
  XLSX_LIMIT,
} from "./teacher-xlsx";
import { workbookParts, worksheet, XLSX_MIME } from "./xlsx-workbook";
import * as D from "./teaching-assignment-dto";
type Tx = Prisma.TransactionClient;
const iso = (d: Date) => d.toISOString().slice(0, 10),
  json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const digest = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
function fail(text: string, status = 400): never {
  throw new SettingsError(text, status);
}
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[‘’ʻʼ`]/g, "'")
    .trim()
    .toLocaleLowerCase("uz");
type Load = {
  teacherId: string;
  hours: number;
  startDate: Date;
  endDate: Date;
  planId?: string;
};
export function peakTeachingLoad(rows: Load[], from: Date, to: Date) {
  const points = new Set([
    from.getTime(),
    ...rows
      .filter((x) => x.startDate < to && x.endDate > from)
      .map((x) => Math.max(from.getTime(), x.startDate.getTime())),
  ]);
  return Math.max(
    0,
    ...[...points].map((at) =>
      rows
        .filter((x) => x.startDate.getTime() <= at && x.endDate.getTime() > at)
        .reduce((n, x) => n + x.hours, 0),
    ),
  );
}
@Injectable()
export class TeachingAssignmentService {
  constructor(private timetable: TimetableService) {}
  async context(tx: Tx, r: AuthRequest, b: D.TeachingPeriod) {
    const c = await this.timetable.context(tx, r, b),
      sid = r.actor.schoolId;
    const [plans, requirements, staff, groups] = await Promise.all([
      tx.classTeachingPlan.findMany({
        where: { schoolId: sid, schoolClass: { academicYearId: b.yearId } },
        include: {
          teacher: { select: { firstName: true, lastName: true } },
          schoolClass: { select: { code: true } },
          subject: { select: { name: true } },
        },
        orderBy: [
          { classId: "asc" },
          { subjectId: "asc" },
          { startDate: "asc" },
          { id: "asc" },
        ],
        take: 4001,
      }),
      tx.teachingRequirement.findMany({
        where: { schoolId: sid, classId: { in: c.classes.map((x) => x.id) } },
        orderBy: { id: "asc" },
        take: 4001,
      }),
      tx.staffProfile.findMany({
        where: { schoolId: sid, kind: "TEACHER", active: true },
        orderBy: { id: "asc" },
        select: {
          id: true,
          employeeNo: true,
          firstName: true,
          lastName: true,
          employmentStatus: true,
          startDate: true,
          endDate: true,
          subjects: { where: { active: true }, select: { subjectId: true } },
          homeroomClasses: {
            where: { academicYearId: b.yearId, active: true },
            select: { code: true },
          },
        },
        take: 1001,
      }),
      tx.teachingGroup.findMany({
        where: {
          schoolId: sid,
          scheme: { academicYearId: b.yearId },
          active: true,
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
          schemeId: true,
          startDate: true,
          endDate: true,
          teachers: {
            select: { teacherId: true, startDate: true, endDate: true },
          },
        },
        orderBy: { id: "asc" },
        take: 2001,
      }),
    ]);
    const selected =
      (
        c.policy as typeof c.policy & {
          classSubjects?: { classId: string; subjectIds: string[] }[];
        }
      ).classSubjects ?? [];
    if (
      plans.length > 4000 ||
      requirements.length > 4000 ||
      staff.length > 1000 ||
      groups.length > 2000 ||
      selected.length > 1000
    )
      fail("Ma’lumot hajmi chegaradan oshdi. Davrni qisqartiring.", 413);
    const loads: Load[] = plans
      .filter(
        (p) =>
          p.mode === "WHOLE_CLASS" && p.teacherId && p.startDate < p.endDate,
      )
      .map((p) => ({
        teacherId: p.teacherId!,
        hours: p.weeklyHours,
        startDate: p.startDate,
        endDate: p.endDate,
        planId: p.id,
      }));
    for (const g of groups) {
      const ps = plans.filter(
        (p) => p.schemeId === g.schemeId && p.startDate < p.endDate,
      );
      for (const a of g.teachers) {
        const points = [
          ...new Set(
            ps.flatMap((p) => [p.startDate.getTime(), p.endDate.getTime()]),
          ),
        ].sort((a, b) => a - b);
        for (let i = 0; i < points.length - 1; i++) {
          const at = new Date(points[i]),
            p = ps.find((p) => p.startDate <= at && p.endDate > at);
          if (!p) continue;
          const startDate = new Date(
              Math.max(points[i], g.startDate.getTime(), a.startDate.getTime()),
            ),
            endDate = new Date(
              Math.min(points[i + 1], g.endDate.getTime(), a.endDate.getTime()),
            );
          if (startDate < endDate)
            loads.push({
              teacherId: a.teacherId,
              hours: p.weeklyHours,
              startDate,
              endDate,
            });
        }
      }
    }
    const fingerprint = digest({
      year: c.year,
      classes: c.classes,
      subjects: c.subjects,
      policy: c.policy,
      bells: c.bells,
      rooms: c.rooms,
      plans,
      requirements,
      staff,
      groups,
      selected,
      schedule: c.fingerprint,
    });
    return {
      c,
      plans,
      requirements,
      staff,
      groups,
      selected,
      loads,
      fingerprint,
    };
  }
  board(r: AuthRequest, b: D.TeachingPeriod) {
    return this.timetable.run(r, async (tx) => {
      const x = await this.context(tx, r, b),
        { c } = x;
      return {
        year: c.year,
        terms: c.terms,
        editable: c.editable,
        canManageStaff: r.actor.role === "DIRECTOR",
        startDate: iso(c.start),
        endDate: iso(new Date(c.end.getTime() - 86400000)),
        fingerprint: x.fingerprint,
        classes: c.classes,
        subjects: c.subjects,
        plans: x.plans.map((p) => ({
          ...p,
          teacherName: p.teacher
            ? p.teacher.lastName + " " + p.teacher.firstName
            : "",
          classCode: p.schoolClass.code,
          subjectName: p.subject.name,
        })),
        requirements: x.requirements,
        groups: x.groups,
        selected: x.selected,
        teachers: x.staff.map((t) => ({
          ...t,
          name: t.lastName + " " + t.firstName,
          subjects: t.subjects.map((s) => s.subjectId),
          homeroom: t.homeroomClasses.map((c) => c.code).join(", "),
          limit: 18,
          load: peakTeachingLoad(
            x.loads.filter((l) => l.teacherId === t.id),
            c.start,
            c.end,
          ),
        })),
      };
    });
  }
  async validate(
    tx: Tx,
    r: AuthRequest,
    x: Awaited<ReturnType<TeachingAssignmentService["context"]>>,
    b: D.TeachingChoice,
  ) {
    this.timetable.checkEditable(x.c);
    const from = dateOnly(b.startDate),
      to = nextDate(dateOnly(b.endDate)),
      total = b.parts.reduce((n, p) => n + p.hours, 0);
    if (
      !b.classIds.length ||
      b.classIds.length > 100 ||
      new Set(b.classIds).size !== b.classIds.length ||
      b.parts.length < 1 ||
      b.parts.length > 2 ||
      new Set(b.parts.map((p) => p.teacherId)).size !== b.parts.length ||
      b.parts.some((p) => !Number.isInteger(p.hours) || p.hours < 1) ||
      total > 30 ||
      !Number.isInteger(b.plannedHours) ||
      b.plannedHours < 1 ||
      b.plannedHours > 30
    )
      fail("Sinf, o‘qituvchi va haftalik soatlarni tekshiring.");
    if (
      from < dateOnly(schoolToday()) ||
      from < x.c.year.startDate ||
      from >= to ||
      to > nextDate(x.c.year.endDate) ||
      !x.c.subjects.some((s) => s.id === b.subjectId) ||
      b.classIds.some((id) => !x.c.classes.some((c) => c.id === id))
    )
      fail("Faol sinf, fan va yil ichidagi joriy/kelgusi davrni tanlang.");
    if (
      x.c.terms.some(
        (t) =>
          t.status === "CLOSED" &&
          t.startDate < to &&
          nextDate(t.endDate) > from,
      )
    )
      fail("Yopilgan chorakdagi biriktirish o‘zgartirilmaydi.", 409);
    for (const p of b.parts) {
      await teacherFor(
        tx,
        r.actor.schoolId,
        p.teacherId,
        b.subjectId,
        from,
        to,
      );
      if (
        !x.staff.some(
          (t) =>
            t.id === p.teacherId &&
            ["ACTIVE", "PROBATION"].includes(t.employmentStatus),
        )
      )
        fail("Faol, shu fan va davrga mos o‘qituvchini tanlang.", 409);
    }
    const old = x.plans.filter(
      (p) =>
        b.classIds.includes(p.classId) &&
        p.subjectId === b.subjectId &&
        p.startDate < to &&
        p.endDate > from &&
        p.startDate < p.endDate,
    );
    if (old.some((p) => p.mode !== "WHOLE_CLASS"))
      fail("Sinf va daraja guruhlari o‘z bo‘limida boshqariladi.", 409);
    const candidates = x.staff
      .map((t) => {
        const qualified = t.subjects.some((s) => s.subjectId === b.subjectId),
          eligible =
            qualified &&
            ["ACTIVE", "PROBATION"].includes(t.employmentStatus) &&
            t.startDate <= from &&
            (!t.endDate || nextDate(t.endDate) >= to),
          current = peakTeachingLoad(
            x.loads.filter((l) => l.teacherId === t.id),
            from,
            to,
          ),
          rest = x.loads.filter(
            (l) => l.teacherId === t.id && !old.some((p) => p.id === l.planId),
          ),
          hours =
            (b.parts.find((p) => p.teacherId === t.id)?.hours ?? total) *
            b.classIds.length,
          projected = peakTeachingLoad(
            [...rest, { teacherId: t.id, hours, startDate: from, endDate: to }],
            from,
            to,
          );
        return {
          id: t.id,
          current,
          projected,
          limit: 18,
          eligible,
          qualified,
          overloaded: projected > 18,
        };
      })
      .sort(
        (a, b) =>
          Number(b.eligible) - Number(a.eligible) || a.projected - b.projected,
      );
    return {
      from,
      to,
      total,
      old,
      candidates,
      overloaded: b.parts
        .filter((p) => candidates.find((c) => c.id === p.teacherId)!.overloaded)
        .map((p) => p.teacherId),
      replacements: old.map((p) => ({
        id: p.id,
        classId: p.classId,
        teacherId: p.teacherId,
        hours: p.weeklyHours,
      })),
      mismatch: b.classIds.some(
        (id) =>
          (x.requirements.find(
            (q) => q.classId === id && q.subjectId === b.subjectId,
          )?.weeklyHours || b.plannedHours) !== total,
      ),
    };
  }
  preview(r: AuthRequest, b: D.TeachingChoice) {
    return this.timetable.run(r, async (tx) => {
      const x = await this.context(tx, r, b),
        value = await this.validate(tx, r, x, b);
      const affected = x.c.calendar
        .filter(
          (l) =>
            l.planId &&
            value.old.some((p) => p.id === l.planId) &&
            l.startDate < value.to &&
            l.endDate > value.from &&
            l.startDate < l.endDate,
        )
        .map((l) => ({
          id: l.id,
          weekday: l.slot.weekday,
          ordinal: l.slot.ordinal,
          startMinute: l.slot.startMinute,
          endMinute: l.slot.endMinute,
          room: x.c.rooms.find((room) => room.id === l.roomId)?.code ?? "",
          classId: value.old.find((p) => p.id === l.planId)!.classId,
          teacherId: l.teacherId,
          from: iso(l.startDate > value.from ? l.startDate : value.from),
          to: iso(l.endDate < value.to ? l.endDate : value.to),
        }));
      return {
        ...value,
        affectedLessons: affected,
        fingerprint: x.fingerprint,
      };
    });
  }
  staff(r: AuthRequest, b: D.TeachingStaff) {
    return this.timetable.run(r, async (tx) => {
      const x = await this.context(tx, r, b),
        teacher = x.staff.find((t) => t.id === b.teacherId);
      if (!teacher) throw new NotFoundException();
      const plans = x.plans.filter(
          (p) =>
            p.teacherId === b.teacherId &&
            p.startDate <= x.c.start &&
            p.endDate > x.c.start,
        ),
        assignments = plans.map((p) => ({
          id: p.id,
          classes: x.c.classes
            .filter((c) => c.id === p.classId)
            .map((c) => c.code),
          subject: x.c.subjects.find((s) => s.id === p.subjectId)?.name ?? "",
          hours: p.weeklyHours,
          group: false,
        }));
      for (const g of x.groups.filter(
        (g) =>
          g.startDate <= x.c.start &&
          g.endDate > x.c.start &&
          g.teachers.some(
            (a) =>
              a.teacherId === b.teacherId &&
              a.startDate <= x.c.start &&
              a.endDate > x.c.start,
          ),
      )) {
        const ps = x.plans.filter(
          (p) =>
            p.schemeId === g.schemeId &&
            p.startDate <= x.c.start &&
            p.endDate > x.c.start,
        );
        if (ps[0])
          assignments.push({
            id: g.id,
            classes: x.c.classes
              .filter((c) => ps.some((p) => p.classId === c.id))
              .map((c) => c.code),
            subject:
              x.c.subjects.find((s) => s.id === ps[0].subjectId)?.name ?? "",
            hours: ps[0].weeklyHours,
            group: true,
          });
      }
      return {
        teacherId: b.teacherId,
        year: x.c.year.name,
        load: peakTeachingLoad(
          x.loads.filter((l) => l.teacherId === b.teacherId),
          x.c.start,
          x.c.end,
        ),
        limit: 18,
        assignments,
      };
    });
  }
  async requirement(
    tx: Tx,
    r: AuthRequest,
    classId: string,
    subjectId: string,
    hours: number,
  ) {
    const old = await tx.teachingRequirement.findUnique({
      where: {
        schoolId_classId_subjectId: {
          schoolId: r.actor.schoolId,
          classId,
          subjectId,
        },
      },
    });
    if (old?.weeklyHours === hours) return;
    const row = old
      ? await tx.teachingRequirement.update({
          where: { id: old.id, version: old.version },
          data: { weeklyHours: hours, version: { increment: 1 } },
        })
      : await tx.teachingRequirement.create({
          data: {
            schoolId: r.actor.schoolId,
            classId,
            subjectId,
            weeklyHours: hours,
          },
        });
    await this.timetable.record(tx, r, "TEACHING_REQUIREMENT_SAVED", row.id, {
      classId,
      subjectId,
      hours,
      previous: old?.weeklyHours ?? null,
    });
  }
  async apply(
    tx: Tx,
    r: AuthRequest,
    x: Awaited<ReturnType<TeachingAssignmentService["context"]>>,
    b: D.TeachingChoice,
    ack: boolean,
  ) {
    const v = await this.validate(tx, r, x, b);
    if (v.overloaded.length && !ack)
      fail("O‘qituvchi yuklamasi me’yordan oshishini tasdiqlang.", 409);
    const sid = r.actor.schoolId,
      created: string[] = [],
      mapping = new Map<string, string[]>();
    for (const classId of b.classIds) {
      const old = v.old.filter((p) => p.classId === classId),
        lessons = old.length
          ? await tx.scheduleLesson.findMany({
              where: {
                schoolId: sid,
                planId: { in: old.map((p) => p.id) },
                endDate: { gt: v.from },
              },
              orderBy: [
                { slot: { weekday: "asc" } },
                { slot: { ordinal: "asc" } },
                { id: "asc" },
              ],
              take: 501,
            })
          : [];
      if (lessons.length > 500)
        fail("Sinf uchun darslar soni chegaradan oshdi.", 413);
      // Preserve the original source and recorded journal before the effective date.
      for (const l of lessons) {
        const endDate = l.startDate > v.from ? l.startDate : v.from;
        await tx.scheduleLesson.update({
          where: { id: l.id, version: l.version },
          data: { endDate, version: { increment: 1 } },
        });
        await this.timetable.record(
          tx,
          r,
          "SCHEDULE_LESSON_ENDED",
          l.id,
          { endDate: iso(endDate) },
          "Fan biriktirish davri yangilandi",
        );
      }
      const tails = new Map<string, string>();
      for (const p of old) {
        const endDate = p.startDate > v.from ? p.startDate : v.from;
        await tx.classTeachingPlan.update({
          where: { id: p.id, version: p.version },
          data: { endDate, version: { increment: 1 } },
        });
        await this.timetable.record(
          tx,
          r,
          "CLASS_TEACHING_PLAN_ENDED",
          p.id,
          { endDate: iso(endDate), previousEndDate: iso(p.endDate) },
          "Biriktirish almashtirildi",
        );
        if (p.endDate > v.to) {
          const tail = await tx.classTeachingPlan.create({
            data: {
              schoolId: sid,
              classId,
              subjectId: b.subjectId,
              mode: "WHOLE_CLASS",
              teacherId: p.teacherId,
              weeklyHours: p.weeklyHours,
              startDate: v.to,
              endDate: p.endDate,
              splitKey: p.splitKey,
            },
          });
          tails.set(p.id, tail.id);
          await this.timetable.record(
            tx,
            r,
            "CLASS_TEACHING_PLAN_CREATED",
            tail.id,
            { previousPlanId: p.id, startDate: iso(v.to) },
          );
        }
      }
      const splitKey = b.parts.length === 2 ? randomUUID() : null,
        parts = [];
      for (const part of b.parts) {
        const row = await tx.classTeachingPlan.create({
          data: {
            schoolId: sid,
            classId,
            subjectId: b.subjectId,
            mode: "WHOLE_CLASS",
            teacherId: part.teacherId,
            weeklyHours: part.hours,
            startDate: v.from,
            endDate: v.to,
            splitKey,
          },
        });
        created.push(row.id);
        parts.push({ ...part, id: row.id });
        await this.timetable.record(
          tx,
          r,
          "CLASS_TEACHING_PLAN_CREATED",
          row.id,
          {
            classId,
            subjectId: b.subjectId,
            teacherId: part.teacherId,
            hours: part.hours,
            startDate: b.startDate,
            endDate: b.endDate,
          },
        );
      }
      for (const p of old)
        mapping.set(
          p.id,
          parts.map((p) => p.id),
        );
      const used: (Load & { partId: string })[] = [];
      for (const l of lessons) {
        if (l.startDate < v.to) {
          const startDate = l.startDate > v.from ? l.startDate : v.from,
            endDate = l.endDate < v.to ? l.endDate : v.to;
          const part = parts.find(
            (p) =>
              peakTeachingLoad(
                [
                  ...used.filter((u) => u.partId === p.id),
                  { teacherId: p.id, hours: 1, startDate, endDate },
                ],
                startDate,
                endDate,
              ) <= p.hours,
          );
          if (!part)
            fail(
              "Nashrdagi darslar yangi soatdan ko‘p. Avval asosiy jadvalni to‘g‘rilang.",
              409,
            );
          used.push({
            partId: part.id,
            teacherId: part.teacherId,
            hours: 1,
            startDate,
            endDate,
          });
          if (startDate < endDate) {
            const row = await tx.scheduleLesson.create({
              data: {
                schoolId: sid,
                termId: l.termId,
                planId: part.id,
                teacherId: part.teacherId,
                roomId: l.roomId,
                slotId: l.slotId,
                seriesId: l.seriesId,
                startDate,
                endDate,
              },
            });
            await this.timetable.record(
              tx,
              r,
              "SCHEDULE_LESSON_REVISED",
              row.id,
              { previousId: l.id, planId: part.id },
              "Fan va o‘qituvchi yangilandi",
            );
          }
        }
        const tail = tails.get(l.planId!);
        if (tail && l.endDate > v.to) {
          const startDate = l.startDate > v.to ? l.startDate : v.to;
          const row = await tx.scheduleLesson.create({
            data: {
              schoolId: sid,
              termId: l.termId,
              planId: tail,
              teacherId: l.teacherId,
              roomId: l.roomId,
              slotId: l.slotId,
              seriesId: l.seriesId,
              startDate,
              endDate: l.endDate,
            },
          });
          await this.timetable.record(
            tx,
            r,
            "SCHEDULE_LESSON_REVISED",
            row.id,
            { previousId: l.id, planId: tail },
            "Davrdan keyingi biriktirish saqlandi",
          );
        }
      }
      await this.requirement(
        tx,
        r,
        classId,
        b.subjectId,
        b.updatePlannedHours
          ? b.plannedHours
          : x.requirements.find(
              (q) => q.classId === classId && q.subjectId === b.subjectId,
            )?.weeklyHours || b.plannedHours,
      );
    }
    // Drafts are rebased only where their effective period starts in this change.
    const drafts = await tx.timetableDraft.findMany({
      where: { schoolId: sid, academicYearId: b.yearId },
      take: 51,
    });
    if (drafts.length > 50) fail("Qoralama chegarasi oshdi.", 413);
    for (const draft of drafts) {
      const period =
        draft.periodKey === "YEAR"
          ? x.c.year
          : x.c.terms.find((t) => t.id === draft.periodKey);
      if (!period) continue;
      const at =
        period.startDate > dateOnly(schoolToday())
          ? period.startDate
          : dateOnly(schoolToday());
      if (at < v.from || at >= v.to) continue;
      const entries = draft.entries as unknown as {
          sourceId: string;
          rooms: { memberId: string; roomId: string }[];
        }[],
        counts = new Map<string, number>();
      let changed = false;
      const next = entries.map((e) => {
        const ids = mapping.get(e.sourceId);
        if (!ids) return e;
        changed = true;
        const target =
          ids.find(
            (id) =>
              (counts.get(id) ?? 0) < (b.parts[ids.indexOf(id)]?.hours ?? 0),
          ) ?? ids[0];
        counts.set(target, (counts.get(target) ?? 0) + 1);
        return {
          ...e,
          sourceId: target,
          rooms: e.rooms.map((room) => ({
            ...room,
            memberId: room.memberId === e.sourceId ? target : room.memberId,
          })),
        };
      });
      if (changed) {
        await tx.timetableDraft.update({
          where: { id: draft.id, version: draft.version },
          data: {
            entries: json(next),
            version: { increment: 1 },
            status: "DRAFT",
            updatedAt: new Date(),
          },
        });
        await this.timetable.record(tx, r, "TIMETABLE_SAVED", draft.id, {
          changedAssignments: true,
          version: draft.version + 1,
        });
      }
    }
    return {
      created: created.length,
      classCount: b.classIds.length,
      ids: created,
    };
  }
  save(r: AuthRequest, b: D.TeachingSave) {
    return this.timetable.run(
      r,
      async (tx) => {
        const x = await this.context(tx, r, b);
        if (x.fingerprint !== b.fingerprint)
          fail("Ma’lumotlar o‘zgargan. Oynani yangilang.", 409);
        return this.apply(tx, r, x, b, b.acknowledgeOverload);
      },
      true,
    );
  }
  end(r: AuthRequest, b: D.TeachingEnd) {
    return this.timetable.run(
      r,
      async (tx) => {
        const x = await this.context(tx, r, b);
        this.timetable.checkEditable(x.c);
        if (x.fingerprint !== b.fingerprint)
          fail("Biriktirishlar o‘zgargan. Sahifani yangilang.", 409);
        const p = x.plans.find(
          (p) => p.id === b.id && p.mode === "WHOLE_CLASS",
        );
        if (!p) throw new NotFoundException();
        if (p.version !== b.version) fail("Yozuv o‘zgargan.", 409);
        const date = dateOnly(b.effectiveDate);
        if (
          date < dateOnly(schoolToday()) ||
          date < p.startDate ||
          date >= p.endDate ||
          x.c.terms.some(
            (t) =>
              t.status === "CLOSED" &&
              t.startDate <= date &&
              nextDate(t.endDate) > date,
          )
        )
          fail("Joriy/kelgusi ochiq davrdagi sanani tanlang.");
        const lessons = await tx.scheduleLesson.findMany({
          where: {
            schoolId: r.actor.schoolId,
            planId: p.id,
            endDate: { gt: date },
          },
          take: 501,
        });
        if (lessons.length > 500) fail("Darslar chegarasi oshdi.", 413);
        for (const l of lessons) {
          const endDate = l.startDate > date ? l.startDate : date;
          await tx.scheduleLesson.update({
            where: { id: l.id, version: l.version },
            data: { endDate, version: { increment: 1 } },
          });
          await this.timetable.record(
            tx,
            r,
            "SCHEDULE_LESSON_ENDED",
            l.id,
            { endDate: iso(endDate) },
            "Fan biriktirish tugatildi",
          );
        }
        await tx.classTeachingPlan.update({
          where: { id: p.id, version: p.version },
          data: { endDate: date, version: { increment: 1 } },
        });
        await this.timetable.record(
          tx,
          r,
          "CLASS_TEACHING_PLAN_ENDED",
          p.id,
          { endDate: b.effectiveDate },
          "Biriktirish tugatildi, tarix saqlandi",
        );
        return { id: p.id };
      },
      true,
    );
  }
  async job(
    tx: Tx,
    r: AuthRequest,
    x: Awaited<ReturnType<TeachingAssignmentService["context"]>>,
    rows: D.TeachingChoice[],
    issues: string[],
  ) {
    if (rows.length > 200)
      fail("Bir safar 200 tagacha biriktirish import qilinadi.", 413);
    if (
      (await tx.teachingAssignmentJob.count({
        where: {
          schoolId: r.actor.schoolId,
          actorId: r.actor.id,
          createdAt: { gt: new Date(Date.now() - 600000) },
        },
      })) >= 20
    )
      fail("Oldindan ko‘rishlar limiti tugadi. Biroz kuting.", 429);
    const seen = new Set<string>();
    for (const [index, row] of rows.entries()) {
      try {
        for (const cid of row.classIds) {
          const key = cid + ":" + row.subjectId;
          if (seen.has(key)) fail("Bir fayl/nusxada sinf va fan takrorlangan.");
          seen.add(key);
        }
        await this.validate(tx, r, x, row);
      } catch (e) {
        issues.push(
          `${index + 2}-satr: ${e instanceof SettingsError ? e.message : "Fan, sinf, o‘qituvchi yoki davr mos emas."}`,
        );
      }
    }
    const row = await tx.teachingAssignmentJob.create({
      data: {
        schoolId: r.actor.schoolId,
        actorId: r.actor.id,
        academicYearId: x.c.year.id,
        fingerprint: x.fingerprint,
        payload: json({ rows, issues }),
        expiresAt: new Date(Date.now() + 900000),
      },
    });
    const overloaded = this.projectJob(x, rows);
    await this.timetable.record(tx, r, "TEACHING_ASSIGNMENT_PREVIEW", row.id, {
      rows: rows.length,
      errors: issues.length,
    });
    return { id: row.id, rows, issues, overloaded, expiresAt: row.expiresAt };
  }
  projectJob(
    x: Awaited<ReturnType<TeachingAssignmentService["context"]>>,
    rows: D.TeachingChoice[],
  ) {
    let loads = [...x.loads];
    for (const row of rows) {
      const from = dateOnly(row.startDate),
        to = nextDate(dateOnly(row.endDate)),
        old = x.plans.filter(
          (p) =>
            p.mode === "WHOLE_CLASS" &&
            row.classIds.includes(p.classId) &&
            p.subjectId === row.subjectId &&
            p.startDate < to &&
            p.endDate > from,
        );
      loads = loads.flatMap((l) =>
        old.some((p) => p.id === l.planId)
          ? [
              ...(l.startDate < from ? [{ ...l, endDate: from }] : []),
              ...(l.endDate > to ? [{ ...l, startDate: to }] : []),
            ]
          : [l],
      );
      for (const part of row.parts)
        loads.push({
          teacherId: part.teacherId,
          hours: part.hours * row.classIds.length,
          startDate: from,
          endDate: to,
        });
    }
    return [
      ...new Set(rows.flatMap((row) => row.parts.map((p) => p.teacherId))),
    ].filter(
      (id) =>
        peakTeachingLoad(
          loads.filter((l) => l.teacherId === id),
          x.c.start,
          x.c.end,
        ) > 18,
    );
  }
  copy(r: AuthRequest, b: D.TeachingCopy) {
    return this.timetable.run(
      r,
      async (tx) => {
        const x = await this.context(tx, r, b);
        this.timetable.checkEditable(x.c);
        const oldYear = await tx.academicYear.findFirst({
          where: {
            id: b.fromYearId,
            schoolId: r.actor.schoolId,
            startDate: { lt: x.c.year.startDate },
          },
        });
        if (!oldYear) throw new NotFoundException();
        const old = await tx.classTeachingPlan.findMany({
          where: {
            schoolId: r.actor.schoolId,
            schoolClass: { academicYearId: oldYear.id },
            mode: "WHOLE_CLASS",
            startDate: { lt: oldYear.endDate },
            endDate: { gt: oldYear.endDate },
          },
          include: { schoolClass: { select: { grade: true, label: true } } },
          take: 201,
        });
        if (old.length > 200)
          fail(
            "Nusxada 200 tadan ko‘p yozuv bor. Excel orqali qismlarga yuklang.",
            413,
          );
        const cells = new Map<string, D.TeachingChoice>();
        const issues: string[] = [];
        for (const p of old) {
          const target = x.c.classes.find(
            (c) =>
              c.grade ===
                p.schoolClass.grade + (b.mapping === "NEXT_GRADE" ? 1 : 0) &&
              normalize(c.code) ===
                normalize(String(c.grade) + p.schoolClass.label),
          );
          if (!target) {
            issues.push(
              `${p.schoolClass.grade}${p.schoolClass.label}: joriy yilda mos sinf yo‘q.`,
            );
            continue;
          }
          const key = target.id + ":" + p.subjectId,
            body: D.TeachingChoice = cells.get(key) ?? {
              yearId: b.yearId,
              updatePlannedHours: false,
              classIds: [target.id],
              subjectId: p.subjectId,
              parts: [],
              plannedHours: 0,
              startDate: iso(x.c.start),
              endDate: iso(new Date(x.c.end.getTime() - 86400000)),
            };
          body.parts.push({ teacherId: p.teacherId!, hours: p.weeklyHours });
          body.plannedHours += p.weeklyHours;
          cells.set(key, body);
        }
        return this.job(tx, r, x, [...cells.values()], issues);
      },
      true,
    );
  }
  async import(
    r: AuthRequest,
    b: D.TeachingPeriod,
    file?: { originalname: string; size: number; buffer: Buffer },
  ) {
    if (
      !file?.buffer ||
      !/^[^\x00-\x1f/\\]{1,190}\.xlsx$/i.test(file.originalname) ||
      file.size > XLSX_LIMIT ||
      file.size !== file.buffer.length
    )
      fail("Faqat tekshirilgan .xlsx faylni yuklang.");
    await this.timetable.run(r, async (tx) =>
      this.timetable.checkEditable((await this.context(tx, r, b)).c),
    );
    let raw: string[][];
    try {
      raw = await parseInWorker(file.buffer, "assignments");
    } catch {
      fail(
        "Excel tuzilishi yoki xavfsizlik tekshiruvi o‘tmadi. Yangi namunadan foydalaning.",
      );
    }
    if (!raw.length || raw.length > 200)
      fail("Excelda 1–200 ta ma’lumot qatori bo‘lsin.");
    return this.timetable.run(
      r,
      async (tx) => {
        const x = await this.context(tx, r, b),
          issues: string[] = [],
          rows: D.TeachingChoice[] = [];
        for (const [i, cells] of raw.entries()) {
          const [
            cl,
            sub,
            staff,
            hours,
            startDate,
            endDate,
            second,
            secondHours,
          ] = cells;
          const c = x.c.classes.find(
              (c) => normalize(c.code) === normalize(cl),
            ),
            s = x.c.subjects.find((s) => normalize(s.code) === normalize(sub)),
            t = x.staff.find(
              (t) => normalize(t.employeeNo) === normalize(staff),
            ),
            t2 = second
              ? x.staff.find(
                  (t) => normalize(t.employeeNo) === normalize(second),
                )
              : null;
          if (
            !c ||
            !s ||
            !t ||
            (second && !t2) ||
            !/^\d{1,2}$/.test(hours) ||
            (second && !/^\d{1,2}$/.test(secondHours)) ||
            (!second && secondHours) ||
            ![startDate, endDate].every(
              (d) =>
                /^20\d{2}-\d{2}-\d{2}$/.test(d) &&
                !isNaN(new Date(d).getTime()) &&
                iso(new Date(d)) === d,
            )
          ) {
            issues.push(`${i + 2}-satr: kod, soat yoki sana noto‘g‘ri.`);
            continue;
          }
          const parts = [
            { teacherId: t.id, hours: Number(hours) },
            ...(t2 ? [{ teacherId: t2.id, hours: Number(secondHours) }] : []),
          ];
          rows.push({
            yearId: b.yearId,
            classIds: [c.id],
            subjectId: s.id,
            parts,
            plannedHours:
              x.requirements.find(
                (q) => q.classId === c.id && q.subjectId === s.id,
              )?.weeklyHours || parts.reduce((n, p) => n + p.hours, 0),
            startDate,
            endDate,
          });
        }
        return this.job(tx, r, x, rows, issues);
      },
      true,
    );
  }
  commit(r: AuthRequest, b: D.TeachingJob) {
    return this.timetable.run(
      r,
      async (tx) => {
        const job = await tx.teachingAssignmentJob.findFirst({
          where: { id: b.id, schoolId: r.actor.schoolId, actorId: r.actor.id },
        });
        if (!job) throw new NotFoundException();
        if (job.result) return job.result;
        if (job.expiresAt <= new Date())
          fail("Oldindan ko‘rish muddati tugadi.", 409);
        const data = job.payload as unknown as {
          rows: D.TeachingChoice[];
          issues: string[];
        };
        if (data.issues.length || !data.rows.length)
          fail("Avval fayldagi barcha xatolarni tuzating.");
        const x = await this.context(tx, r, { yearId: job.academicYearId });
        if (job.fingerprint !== x.fingerprint)
          fail("Biriktirishlar o‘zgargan. Faylni qayta tekshiring.", 409);
        if (this.projectJob(x, data.rows).length && !b.acknowledgeOverload)
          fail("Oshgan yuklamani tasdiqlang.", 409);
        let created = 0;
        for (const row of data.rows)
          created += (await this.apply(tx, r, x, row, true)).created;
        const result = { created, rows: data.rows.length };
        await tx.teachingAssignmentJob.update({
          where: { id: job.id },
          data: { result: json(result) },
        });
        await this.timetable.record(
          tx,
          r,
          "TEACHING_ASSIGNMENT_IMPORTED",
          job.id,
          result,
        );
        return result;
      },
      true,
    );
  }
  template(r: AuthRequest, b: D.TeachingPeriod) {
    return this.timetable.run(r, async (tx) => {
      const x = await this.context(tx, r, b);
      this.timetable.checkEditable(x.c);
      return zipParts(templateParts([], "assignments"));
    });
  }
  export(r: AuthRequest, b: D.TeachingPeriod) {
    return this.timetable.run(r, async (tx) => {
      const x = await this.context(tx, r, b),
        rows = [
          [
            "Sinf",
            "Fan",
            "O‘qituvchi kodi",
            "O‘qituvchi",
            "Haftalik soat",
            "Boshlanish",
            "Tugash",
            "Tur",
          ],
        ];
      for (const p of x.plans) {
        const t = x.staff.find((t) => t.id === p.teacherId);
        rows.push([
          x.c.classes.find((c) => c.id === p.classId)?.code ?? "—",
          x.c.subjects.find((s) => s.id === p.subjectId)?.name ?? "—",
          t?.employeeNo ?? "",
          t ? t.lastName + " " + t.firstName : "Guruhda",
          String(p.weeklyHours),
          iso(p.startDate),
          iso(new Date(p.endDate.getTime() - 86400000)),
          p.mode,
        ]);
      }
      await this.timetable.record(
        tx,
        r,
        "TEACHING_ASSIGNMENT_EXPORTED",
        b.yearId,
        { rows: rows.length - 1 },
      );
      return zipParts(
        workbookParts([
          {
            name: "Biriktirishlar",
            xml: worksheet(rows, [14, 28, 22, 32, 18, 18, 18, 22]),
          },
        ]),
      );
    });
  }
}
@Controller("teaching-assignments")
@Authenticated()
@UseGuards(TimetableManagementGuard)
export class TeachingAssignmentController {
  constructor(private service: TeachingAssignmentService) {}
  @Post("board") board(@Req() r: AuthRequest, @Body() b: D.TeachingPeriod) {
    return this.service.board(r, b);
  }
  @Post("staff") staff(@Req() r: AuthRequest, @Body() b: D.TeachingStaff) {
    return this.service.staff(r, b);
  }
  @Post("preview") preview(@Req() r: AuthRequest, @Body() b: D.TeachingChoice) {
    return this.service.preview(r, b);
  }
  @Post("save") save(@Req() r: AuthRequest, @Body() b: D.TeachingSave) {
    return this.service.save(r, b);
  }
  @Post("end") end(@Req() r: AuthRequest, @Body() b: D.TeachingEnd) {
    return this.service.end(r, b);
  }
  @Post("copy") copy(@Req() r: AuthRequest, @Body() b: D.TeachingCopy) {
    return this.service.copy(r, b);
  }
  @Post("commit") commit(@Req() r: AuthRequest, @Body() b: D.TeachingJob) {
    return this.service.commit(r, b);
  }
  @Post("import")
  @UseInterceptors(
    TimetableUploadLimit,
    FileInterceptor("file", {
      limits: {
        fileSize: XLSX_LIMIT,
        files: 1,
        fields: 0,
        parts: 2,
        headerPairs: 100,
      },
    }),
  )
  import(
    @Req() r: AuthRequest,
    @Query() b: D.TeachingPeriod,
    @UploadedFile()
    file?: { originalname: string; size: number; buffer: Buffer },
  ) {
    return this.service.import(r, b, file);
  }
  @Post("template") async template(
    @Req() r: AuthRequest,
    @Body() b: D.TeachingPeriod,
    @Res() res: Response,
  ) {
    return this.send(
      res,
      await this.service.template(r, b),
      "biriktirish-namuna.xlsx",
    );
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() b: D.TeachingPeriod,
    @Res() res: Response,
  ) {
    return this.send(
      res,
      await this.service.export(r, b),
      "biriktirishlar.xlsx",
    );
  }
  send(res: Response, bytes: Buffer, name: string) {
    const clear = () => bytes.fill(0);
    res.once("finish", clear);
    res.once("close", clear);
    res
      .type(XLSX_MIME)
      .setHeader("Content-Disposition", 'attachment; filename="' + name + '"')
      .send(bytes);
  }
}
