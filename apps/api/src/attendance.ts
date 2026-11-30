import {employeeGrant} from "./delegated-access";
import {approvedExcuses,excuseCovers} from './excuse-coverage';
import {
  Body,
  Controller,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Response } from "express";
import { randomUUID } from "node:crypto";
import { Authenticated, AuthRequest } from "./security";
import { JournalService, sourceSelect } from "./journal";
import { effectiveDay, Occurrence, iso } from "./schedule-effective";
import { effectiveJournalSource } from "./journal-effective";
import { dateOnly, nextDate, schoolToday } from "./student-rules";
import { schoolClock } from "./school-clock";
import { SettingsError, termLocked } from "./settings-rules";
import { SmsProvider } from "./sms-provider";
import { digest } from "./crypto";
import { audit } from "./audit";
import { worksheet, workbookParts, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import * as D from "./attendance-dto";
type Tx = Prisma.TransactionClient;
const reasons: Record<string, string> = {
  ILLNESS: "Kasallik",
  FAMILY: "Oilaviy",
  COMPETITION: "Musobaqa / olimpiada",
  OTHER: "Boshqa",
};
const fail = (text: string, status = 400): never => {
  throw new SettingsError(text, status);
};
const person = {
  id: true,
  firstName: true,
  lastName: true,
  studentNo: true,
} as const;
const diff = (a: string, b: string) =>
  (dateOnly(a).getTime() - dateOnly(b).getTime()) / 86400000;
const key = (s: string, d: string) => s + ":" + d;
@Injectable()
export class AttendanceService {
  constructor(
    public journal: JournalService,
    private sms: SmsProvider,
  ) {}
  async access(tx: Tx, r: AuthRequest) {
    const g=await employeeGrant(tx,r,'attendance');if(g?.scope==='ALL')return {manage:true,staffId:null as string|null,homerooms:[] as string[]};
    if (r.actor.role === "DIRECTOR")
      return {
        manage: true,
        staffId: null as string | null,
        homerooms: [] as string[],
      };
    const today = dateOnly(schoolToday());
    const p = await tx.staffProfile.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        userId: r.actor.id,
        active: true,
        employmentStatus: { in: ["ACTIVE", "PROBATION"] },
        startDate: { lte: today },
        OR: [{ endDate: null }, { endDate: { gte: today } }],
      },
      select: {
        id: true,
        kind: true,
        staffType: true,
        employmentStatus: true,
        homeroomClasses: { where: { active: true }, select: { id: true } },
      },
    });
    if (
      r.actor.role === "ASSISTANT" &&
      p &&
      p.employmentStatus === "ACTIVE" &&
      ["OIBDO", "MMIBDO"].includes(p.staffType)
    )
      return {
        manage: true,
        staffId: null as string | null,
        homerooms: [] as string[],
      };
    if (r.actor.role === "TEACHER" && p?.kind === "TEACHER")
      return {
        manage: false,
        staffId: p.id,
        homerooms: p.homeroomClasses.map((c) => c.id),
      };
    throw new ForbiddenException();
  }
  calendar(r: AuthRequest, b: D.AttendanceDay) {
    return this.journal.read(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage) throw new ForbiddenException();
      return {
        items: await tx.schoolClosure.findMany({
          where: {
            schoolId: r.actor.schoolId,
            endDate: {
              gte: new Date(dateOnly(b.date).getTime() - 31 * 86400000),
            },
            startDate: {
              lte: new Date(dateOnly(b.date).getTime() + 366 * 86400000),
            },
          },
          select: {
            id: true,
            startDate: true,
            endDate: true,
            reason: true,
            cancelledAt: true,
            version: true,
          },
          orderBy: { startDate: "asc" },
          take: 501,
        }),
      };
    });
  }
  closure(r: AuthRequest, b: D.AttendanceClosure) {
    return this.journal.transaction(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage) throw new ForbiddenException();
      const sid = r.actor.schoolId,
        from = dateOnly(b.date),
        end = dateOnly(b.endDate);
      if (
        b.date < schoolToday() ||
        diff(b.date, schoolToday()) > 366 ||
        diff(b.endDate, b.date) < 0 ||
        diff(b.endDate, b.date) > 92 ||
        b.reason.trim().length < 3
      )
        fail("Joriy/kelgusi 1–93 kunlik davr va sababni kiriting.");
      if (
        await tx.schoolClosure.count({
          where: {
            schoolId: sid,
            startDate: { lte: end },
            endDate: { gte: from },
            cancelledAt: null,
          },
        })
      )
        fail("Sanalar mavjud dars bo‘lmagan davr bilan kesishadi.", 409);
      if (
        (await tx.journalLesson.count({
          where: { schoolId: sid, date: { gte: from, lte: end } },
        })) ||
        (await tx.lessonSubstitution.count({
          where: {
            schoolId: sid,
            status: { in: ["CONFIRMED", "COMPLETED"] },
            OR: [
              { date: { gte: from, lte: end } },
              { targetDate: { gte: from, lte: end } },
            ],
          },
        }))
      )
        fail(
          "Bu davrda jurnal yoki tasdiqlangan zamena bor. Avval ularni tekshiring; tarix yashirincha o‘zgartirilmaydi.",
          409,
        );
      const row = await tx.schoolClosure.create({
        data: {
          schoolId: sid,
          startDate: from,
          endDate: end,
          reason: b.reason.trim(),
          createdById: r.actor.id,
        },
      });
      await this.journal.record(tx, r, "ATTENDANCE_CLOSURE_CREATED", row.id, {
        startDate: b.date,
        endDate: b.endDate,
        reason: b.reason.trim(),
      });
      return { id: row.id };
    });
  }
  voidClosure(r: AuthRequest, b: D.AttendanceVoid) {
    return this.journal.transaction(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage) throw new ForbiddenException();
      const row = await tx.schoolClosure.findFirst({
        where: { id: b.id, schoolId: r.actor.schoolId },
      });
      if (!row) throw new NotFoundException();
      if (row.version !== b.version || row.cancelledAt)
        fail("Yozuv o‘zgargan.", 409);
      if (iso(row.startDate) < schoolToday() || b.reason.trim().length < 3)
        fail(
          "O‘tgan taqvim tarixi o‘zgartirilmaydi. Joriy/kelgusi yozuv uchun sabab yozing.",
          409,
        );
      await tx.schoolClosure.update({
        where: { id: row.id, version: b.version },
        data: { cancelledAt: new Date(), version: { increment: 1 } },
      });
      await this.journal.record(
        tx,
        r,
        "ATTENDANCE_CLOSURE_CANCELLED",
        row.id,
        { cancelled: true },
        undefined,
        b.reason,
      );
      return { ok: true };
    });
  }

  async meta(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const a = await this.access(tx, r),
        sid = r.actor.schoolId;
      const classes = await tx.schoolClass.findMany({
        where: {
          schoolId: sid,
          active: true,
          academicYear: { status: "ACTIVE" },
          ...(!a.manage ? { id: { in: a.homerooms } } : {}),
        },
        select: {
          id: true,
          code: true,
          grade: true,
          homeroomTeacher: { select: { firstName: true, lastName: true } },
        },
        orderBy: [{ grade: "asc" }, { label: "asc" }],
        take: 1001,
      });
      if (classes.length > 1000) fail("Sinflar chegarasi oshdi.", 413);
      return {
        access: a,
        classes: classes.map((c) => ({
          id: c.id,
          code: c.code,
          grade: c.grade,
          homeroom: c.homeroomTeacher
            ? c.homeroomTeacher.lastName +
              " " +
              c.homeroomTeacher.firstName[0] +
              "."
            : "",
        })),
        date: schoolToday(),
        serverNow: new Date().toISOString(),
      };
    });
  }
  async dayData(tx: Tx, r: { actor: { schoolId: string } }, date: string) {
    const sid = r.actor.schoolId,
      day = dateOnly(date),
      occ = await effectiveDay(tx, sid, date),
      classIds = [...new Set(occ.flatMap((o) => o.classes.map((c) => c.id)))];
    const [terms, enrolled, lessons, excuses] = await Promise.all([
      tx.term.findMany({
        where: {
          schoolId: sid,
          id: {
            in: [
              ...new Set(
                occ.map((o) => o.source.termId).filter((v): v is string => !!v),
              ),
            ],
          },
          startDate: { lte: day },
          endDate: { gte: day },
        },
        include: { academicYear: { select: { status: true } } },
        take: 100,
      }),
      tx.classEnrollment.findMany({
        where: {
          schoolId: sid,
          classId: { in: classIds },
          startDate: { lte: day },
          endDate: { gt: day },
        },
        select: {
          studentId: true,
          classId: true,
          schoolClass: { select: { code: true } },
          student: { select: person },
          groupMemberships: {
            where: { startDate: { lte: day }, endDate: { gt: day } },
            select: { groupId: true },
          },
        },
        take: 10001,
      }),
      tx.journalLesson.findMany({
        where: { schoolId: sid, date: day, cancelled: false },
        take: 5001,
      }),
      tx.studentExcuse.findMany({
        where: {
          schoolId: sid,
          startDate: { lte: day },
          endDate: { gte: day },
          ...approvedExcuses,
        },
        take: 5001,
      }),
    ]);
    if (
      enrolled.length > 10000 ||
      lessons.length > 5000 ||
      excuses.length > 5000
    )
      fail("Davomat hajmi oshdi. Sinf bo‘yicha oching.", 413);
    const [marks, seals] = await Promise.all([
      tx.journalParticipant.findMany({
        where: { schoolId: sid, lessonId: { in: lessons.map((l) => l.id) } },
        take: 30001,
      }),
      tx.attendanceSeal.findMany({
        where: { schoolId: sid, lessonId: { in: lessons.map((l) => l.id) } },
        take: 5001,
      }),
    ]);
    if (marks.length > 30000) fail("Bir kunlik davomat chegarasi oshdi.", 413);
    const markMap = new Map(
        marks.map((p) => [p.lessonId + ":" + p.studentId, p]),
      ),
      studentIds = [
        ...new Set(
          marks
            .map((p) => p.studentId)
            .filter((id) => !enrolled.some((e) => e.studentId === id)),
        ),
      ];
    const historical = studentIds.length
      ? await tx.student.findMany({
          where: { schoolId: sid, id: { in: studentIds } },
          select: person,
        })
      : [];
    const students = new Map(
      [...enrolled.map((e) => e.student), ...historical].map((p) => [p.id, p]),
    );
    return occ
      .filter(
        (o) => terms.some((t) => t.id === o.source.termId) && !o.cancelled,
      )
      .map((o) => {
        const lesson = lessons.find((l) => l.seriesId === o.source.seriesId),
          seal = seals.find((s) => s.lessonId === lesson?.id);
        const roster = lesson
          ? marks
              .filter((p) => p.lessonId === lesson.id)
              .map((p) => ({
                studentId: p.studentId,
                classId: p.classId,
                classCode: p.classCode,
              }))
          : enrolled
              .filter((e) =>
                o.source.groupId
                  ? e.groupMemberships.some(
                      (g) => g.groupId === o.source.groupId,
                    )
                  : e.classId === o.source.plan?.classId,
              )
              .map((e) => ({
                studentId: e.studentId,
                classId: e.classId,
                classCode: e.schoolClass.code,
              }));
        const rows = roster
          .map((p) => {
            const m = lesson
                ? markMap.get(lesson.id + ":" + p.studentId)
                : null,
              excuse = excuses.find(
                (e) =>
                  e.studentId === p.studentId &&
                  excuseCovers(e, day, o.ordinal),
              ),
              status = excuse ? "EXCUSED" : (m?.attendance ?? "UNKNOWN"),
              note = m?.attendanceNote ?? "";
            return {
              id: p.studentId,
              ...students.get(p.studentId),
              classId: p.classId,
              classCode: p.classCode,
              status,
              note,
              excuse: excuse
                ? {
                    id: excuse.id,
                    reason: "OTHER",
                    application: excuse.application,
                    schoolDuty: excuse.reason === "COMPETITION",
                    version: excuse.version,
                  }
                : null,
            };
          })
          .sort(
            (a, b) =>
              (a.lastName ?? "").localeCompare(b.lastName ?? "") ||
              (a.firstName ?? "").localeCompare(b.firstName ?? ""),
          );
        return {
          o,
          lesson,
          seal,
          rows,
          term: terms.find((t) => t.id === o.source.termId)!,
        };
      });
  }
  visible(
    a: Awaited<ReturnType<AttendanceService["access"]>>,
    d: Awaited<ReturnType<AttendanceService["dayData"]>>[number],
  ) {
    return (
      a.manage ||
      d.o.teacherId === a.staffId ||
      d.rows.some((p) => a.homerooms.includes(p.classId))
    );
  }
  hasObservation(d: Awaited<ReturnType<AttendanceService["dayData"]>>[number]) {
    return !d.seal || !!d.seal.finalizedAt;
  }

  publicDay(
    d: Awaited<ReturnType<AttendanceService["dayData"]>>[number],
    a: Awaited<ReturnType<AttendanceService["access"]>>,
    date: string,
  ) {
    const own = a.manage || d.o.teacherId === a.staffId,
      rows = own
        ? d.rows
        : d.rows.filter((p) => a.homerooms.includes(p.classId)),
      known = rows.filter((p) => p.status !== "UNKNOWN").length;
    return {
      sourceId: d.o.source.id,
      lessonId: d.lesson?.id ?? null,
      scopeId: d.o.source.groupId ?? d.o.source.planId,
      ordinal: d.o.ordinal,
      startMinute: d.o.startMinute,
      endMinute: d.o.endMinute,
      teacher: d.o.teacher,
      teacherId: d.o.teacherId,
      subject: d.o.subject,
      room: d.o.room,
      classes: d.o.classes
        .filter((c) => own || a.homerooms.includes(c.id))
        .map((c) => ({ id: c.id, code: c.code })),
      group: d.o.source.group?.name ?? "",
      substitution: !!d.o.substitutionId,
      count: rows.length,
      known,
      finalized:
        !!d.seal?.finalizedAt ||
        (!d.seal && !!d.lesson && known === rows.length && rows.length > 0),
      version: d.lesson?.version ?? 0,
      editable: date <= schoolToday(),
      updatedAt: d.seal?.updatedAt?.toISOString() ?? null,
    };
  }
  dailyPupils(
    data: Awaited<ReturnType<AttendanceService["dayData"]>>,
    date: string,
    classId?: string,
  ) {
    const clock = schoolClock(),
      started = data
        .filter(
          (d) =>
            date < clock.date ||
            (date === clock.date && d.o.startMinute <= clock.minute),
        )
        .sort(
          (a, b) =>
            a.o.startMinute - b.o.startMinute || a.o.ordinal - b.o.ordinal,
        ),
      ids = [
        ...new Set(
          started.flatMap((d) =>
            d.rows
              .filter((p) => !classId || p.classId === classId)
              .map((p) => p.id),
          ),
        ),
      ];
    const marked = (d: (typeof data)[number]) => this.hasObservation(d);
    const daily = ids.map((id) => {
      const ds = started.filter((d) => d.rows.some((p) => p.id === id)),
        first = ds[0],
        p = first?.rows.find((p) => p.id === id),
        status = p?.excuse
          ? "EXCUSED"
          : first && marked(first)
            ? (p?.status ?? "UNKNOWN")
            : "UNKNOWN",
        skip =
          ["PRESENT", "LATE"].includes(status) &&
          ds
            .slice(1)
            .some(
              (d) =>
                marked(d) &&
                d.rows.some((p) => p.id === id && p.status === "ABSENT"),
            );
      return { id, status, skip, schoolDuty: !!p?.excuse?.schoolDuty };
    });
    return daily;
  }
  dailySummary(
    data: Awaited<ReturnType<AttendanceService["dayData"]>>,
    date: string,
    classId?: string,
  ) {
    const daily = this.dailyPupils(data, date, classId);
    const known = daily.filter(
        (p) => p.status !== "UNKNOWN" && !p.schoolDuty,
      ).length,
      present = daily.filter((p) =>
        ["PRESENT", "LATE"].includes(p.status),
      ).length;
    return {
      present,
      known,
      total: daily.length,
      unknown: daily.length - known,
      rate: known ? Math.round((present / known) * 100) : null,
      absent: daily.filter((p) => p.status === "ABSENT").length,
      excused: daily.filter((p) => p.status === "EXCUSED").length,
      skipped: daily.filter((p) => p.skip).length,
    };
  }

  async emptyDay(
    tx: Tx,
    r: AuthRequest,
    date: string,
    a: Awaited<ReturnType<AttendanceService["access"]>>,
    classId?: string,
  ) {
    const schoolId = r.actor.schoolId,
      day = dateOnly(date);
    if (
      await tx.schoolClosure.count({
        where: {
          schoolId,
          startDate: { lte: day },
          endDate: { gte: day },
          cancelledAt: null,
        },
      })
    )
      return {
        code: "CLOSED_DAY",
        message:
          "Bu sana maktab taqvimida dars bo‘lmaydigan kun deb belgilangan.",
      };
    if (
      !(await tx.term.count({
        where: { schoolId, startDate: { lte: day }, endDate: { gte: day } },
      }))
    )
      return {
        code: "OUTSIDE_TERM",
        message:
          "Tanlangan sana hech bir chorak ichiga kirmaydi. Chorak sanalarini tekshiring yoki boshqa kunni tanlang.",
      };
    const scope: Prisma.ScheduleLessonWhereInput = {
      schoolId,
      startDate: { lte: day },
      endDate: { gt: day },
      ...(!a.manage
        ? {
            OR: [
              { teacherId: a.staffId! },
              { plan: { classId: { in: a.homerooms } } },
              {
                group: {
                  scheme: { plans: { some: { classId: { in: a.homerooms } } } },
                },
              },
            ],
          }
        : {}),
      ...(classId
        ? {
            AND: [
              {
                OR: [
                  { plan: { classId } },
                  { group: { scheme: { plans: { some: { classId } } } } },
                ],
              },
            ],
          }
        : {}),
    };
    if (await tx.scheduleLesson.count({ where: scope }))
      return {
        code: "NO_LESSONS_TODAY",
        message:
          "Tanlangan kunda sizga tegishli dars yo‘q. Jadvaldagi hafta kuni, darsning amal qilish sanasi va choragini tekshiring.",
      };
    // Return a diagnosis only, never the management draft or another teacher's assignments.
    const assigned =
      !!(await tx.classTeachingPlan.count({
        where: {
          schoolId,
          teacherId: a.manage ? { not: null } : a.staffId!,
          startDate: { lte: day },
          endDate: { gt: day },
          ...(classId ? { classId } : {}),
        },
      })) ||
      !!(await tx.groupTeacherAssignment.count({
        where: {
          schoolId,
          ...(!a.manage ? { teacherId: a.staffId! } : {}),
          startDate: { lte: day },
          endDate: { gt: day },
          ...(classId
            ? { group: { scheme: { plans: { some: { classId } } } } }
            : {}),
        },
      }));
    return assigned
      ? {
          code: "TIMETABLE_REQUIRED",
          message:
            "Dars yuklamasi biriktirilgan, ammo bu sana uchun nashr etilgan jadval yo‘q. Direktor yoki zavuch Dars jadvalida darslarni kun va soatlarga joylashtirib, «Nashr etish»ni bosishi kerak. Shundan keyin davomatda ko‘rinadi.",
        }
      : {
          code: "ASSIGNMENT_REQUIRED",
          message:
            "Bu sana va tanlov uchun faol dars yuklamasi topilmadi. Direktor yoki zavuch fan, sinf/guruh va biriktirish sanalarini tekshirishi kerak.",
        };
  }
  day(r: AuthRequest, b: D.AttendanceQuery) {
    return this.journal.read(r, async (tx) => {
      const a = await this.access(tx, r),
        data = await this.dayData(tx, r, b.date);
      if (b.classId && !a.manage && !a.homerooms.includes(b.classId))
        throw new ForbiddenException();
      const lessons = data
        .filter(
          (d) =>
            this.visible(a, d) &&
            (!b.classId ||
              d.rows.some((p) => p.classId === b.classId) ||
              d.o.classes.some((c) => c.id === b.classId)),
        )
        .map((d) => this.publicDay(d, a, b.date))
        .sort(
          (a, b) =>
            a.startMinute - b.startMinute ||
            a.ordinal - b.ordinal ||
            a.sourceId.localeCompare(b.sourceId),
        );
      return {
        date: b.date,
        serverNow: new Date().toISOString(),
        lessons,
        empty: lessons.length
          ? null
          : await this.emptyDay(tx, r, b.date, a, b.classId),
      };
    });
  }
  async target(tx: Tx, r: AuthRequest, b: D.AttendanceLesson) {
    const a = await this.access(tx, r),
      data = await this.dayData(tx, r, b.date),
      d = data.find((d) => d.o.source.id === b.sourceId);
    if (!d || !this.visible(a, d)) throw new NotFoundException();
    return { a, d, data };
  }
  async window(
    tx: Tx,
    r: AuthRequest,
    b: D.AttendanceLesson,
    d: Awaited<ReturnType<AttendanceService["target"]>>["d"],
    a: Awaited<ReturnType<AttendanceService["access"]>>,
    reason?: string,
  ) {
    const clock = schoolClock(),
      day = dateOnly(b.date),
      state = await tx.journalTermState.findUnique({
        where: { termId: d.term.id },
      });
    if (
      b.date > clock.date ||
      (b.date === clock.date && clock.minute < d.o.startMinute)
    )
      fail("Davomat dars boshlangach ochiladi.", 409);
    if (
      termLocked(d.term, state, clock.date) ||
      d.term.academicYear.status !== "ACTIVE"
    )
      fail("Yopilgan chorak yoki ta’til kunida davomat belgilanmaydi.", 409);
    if (!a.manage && diff(clock.date, b.date) > 2)
      fail("2 kundan eski davomatni faqat zavuch yoki direktor tuzatadi.", 403);
    if (reason !== undefined && b.date < clock.date && reason.trim().length < 3)
      fail("O‘tgan kundagi o‘zgarish uchun sabab yozing.");
    const s = await tx.scheduleLesson.findFirst({
      where: { id: b.sourceId, schoolId: r.actor.schoolId },
      select: sourceSelect,
    });
    if (!s) throw new NotFoundException();
    const effective = await effectiveJournalSource(
      tx,
      r.actor.schoolId,
      s,
      day,
    );
    if (
      !effective ||
      !(await this.journal.assignment(tx, r, effective, day, d.o.teacherId))
    )
      fail("Darsning amaldagi o‘qituvchisi yoki jadvali o‘zgargan.", 409);
  }
  detail(r: AuthRequest, b: D.AttendanceLesson) {
    return this.journal.read(r, async (tx) => {
      const { a, d, data } = await this.target(tx, r, b);
      let editable = true,
        lock = "";
      try {
        await this.window(tx, r, b, d, a);
      } catch (e) {
        editable = false;
        lock =
          e instanceof SettingsError
            ? String((e.getResponse() as { message: string }).message)
            : "Darsni tahrirlash vakolati yo‘q.";
      }
      const own = a.manage || d.o.teacherId === a.staffId;
      return {
        ...this.publicDay(d, a, b.date),
        date: b.date,
        editable,
        lock,
        rows: d.rows
          .filter((p) => own || a.homerooms.includes(p.classId))
          .map((p) => {
            const first = data
                .filter((x) => x.rows.some((q) => q.id === p.id))
                .sort(
                  (x, y) =>
                    x.o.startMinute - y.o.startMinute ||
                    x.o.ordinal - y.o.ordinal,
                )[0],
              firstMark = first?.rows.find((q) => q.id === p.id),
              earlier = first && first.o.startMinute < d.o.startMinute,
              firstStatus = earlier
                ? this.hasObservation(first)
                  ? (firstMark?.status ?? "UNKNOWN")
                  : "UNKNOWN"
                : null;
            const previous = data
              .filter(
                (x) =>
                  x.o.startMinute < d.o.startMinute && this.hasObservation(x),
              )
              .sort((x, y) => y.o.startMinute - x.o.startMinute)
              .flatMap((x) =>
                x.rows.filter((q) => q.id === p.id && q.status !== "UNKNOWN"),
              )[0];
            return {
              ...p,
              firstStatus,
              firstOrdinal: earlier ? first.o.ordinal : null,
              previous: previous
                ? { status: previous.status, note: previous.note }
                : null,
            };
          }),
        serverNow: new Date().toISOString(),
      };
    });
  }
  async ensureLesson(
    tx: Tx,
    r: AuthRequest,
    d: Awaited<ReturnType<AttendanceService["target"]>>["d"],
    date: string,
  ) {
    if (d.lesson) return d.lesson;
    const s = d.o.source;
    const l = await tx.journalLesson.create({
      data: {
        schoolId: r.actor.schoolId,
        sourceId: s.id,
        seriesId: s.seriesId,
        scopeId: s.groupId ?? s.planId!,
        academicYearId: s.plan
          ? (
              await tx.schoolClass.findUniqueOrThrow({
                where: { id: s.plan.classId },
                select: { academicYearId: true },
              })
            ).academicYearId
          : s.group!.scheme.academicYearId,
        termId: s.termId!,
        subjectId: d.o.subjectId,
        teacherId: d.o.teacherId,
        groupId: s.groupId,
        date: dateOnly(date),
        ordinal: d.o.ordinal,
        startMinute: d.o.startMinute,
        endMinute: d.o.endMinute,
        mode: s.group?.scheme.mode ?? "WHOLE_CLASS",
        subjectName: d.o.subject,
        teacherName: d.o.teacher,
        scopeName: s.group?.name ?? s.plan!.schoolClass.code,
        roomName: d.o.room,
        substitutionId: d.o.substitutionId,
      },
    });
    if (d.rows.length)
      await tx.journalParticipant.createMany({
        data: d.rows.map((p) => ({
          schoolId: r.actor.schoolId,
          lessonId: l.id,
          studentId: p.id,
          classId: p.classId,
          classCode: p.classCode,
        })),
      });
    await tx.journalAssessment.create({
      data: {
        schoolId: r.actor.schoolId,
        lessonId: l.id,
        kind: "CURRENT",
        name: "Joriy baholash",
      },
    });
    await this.journal.record(tx, r, "JOURNAL_LESSON_OPENED", l.id, {
      sourceId: s.id,
      date,
      students: d.rows.length,
    });
    return l;
  }
  save(r: AuthRequest, b: D.AttendanceSave) { return this.persist(r, b, false); }
  quick(r: AuthRequest, b: D.AttendanceQuick) {
    return this.persist(r, {sourceId:b.sourceId,date:b.date,version:b.version,reason:b.reason,finalize:false,rows:[{studentId:b.studentId,status:b.status,note:""}]}, true);
  }
  private persist(r: AuthRequest, b: D.AttendanceSave, partial: boolean) {
    return this.journal.transaction(r, async (tx) => {
      const { a, d, data } = await this.target(tx, r, b);
      await this.window(tx, r, b, d, a, b.reason);
      if ((d.lesson?.version ?? 0) !== b.version)
        fail("Davomat boshqa oynada o‘zgargan. Yangilang.", 409);
      const own = a.manage || d.o.teacherId === a.staffId,
        allowed = d.rows.filter((p) => own || a.homerooms.includes(p.classId));
      if (
        (!partial && b.rows.length !== allowed.length) ||
        b.rows.some((p) => !allowed.some((x) => x.id === p.studentId))
      )
        fail(
          "Dars ro‘yxati o‘zgargan yoki o‘quvchi ruxsatli sinfga tegishli emas.",
          403,
        );
      const l = await this.ensureLesson(tx, r, d, b.date),
        changes = [];
      for (const p of b.rows) {
        const old = allowed.find((x) => x.id === p.studentId)!,
          excuse = old.excuse;
        if (p.status === "UNKNOWN" && old.status !== "UNKNOWN") fail("Belgilangan davomatni bo‘sh holatga qaytarib bo‘lmaydi.", 409);
        if (p.status === "EXCUSED" && !excuse)
          fail("Avval Sababli yo‘qliklar bo‘limida ariza tasdiqlansin.");
        if (excuse && p.status !== "EXCUSED")
          fail(
            "Tasdiqlangan sababli yo‘qlikni avval alohida bo‘limda bekor qiling.",
            409,
          );
        const note =
          (p.status === "EXCUSED"
            ? reasons[excuse?.reason ?? p.excuse!] + " · "
            : p.status === "LATE" && p.minutes
              ? p.minutes + " daqiqa · "
              : "") + (partial ? old.note.replace(/^(\d+ daqiqa|Kasallik|Oilaviy|Musobaqa \/ olimpiada|Boshqa) · /, "") : p.note.trim());
        if (old.status !== p.status || old.note !== note) {
          await tx.journalParticipant.update({
            where: {
              lessonId_studentId: { lessonId: l.id, studentId: p.studentId },
            },
            data: { attendance: p.status, attendanceNote: note },
          });
          changes.push({
            studentId: p.studentId,
            before: { status: old.status, note: old.note },
            after: { status: p.status, note },
          });
        }
      }
      if (
        b.finalize &&
        (await tx.journalParticipant.count({
          where: {
            lessonId: l.id,
            schoolId: r.actor.schoolId,
            attendance: "UNKNOWN",
          },
        }))
      )
        fail(
          "Barcha o‘quvchilar davomatini belgilang yoki «Hammasi keldi» tugmasidan foydalaning.",
          409,
        );
      const now = new Date(),
        seal = await tx.attendanceSeal.upsert({
          where: { lessonId: l.id },
          create: {
            lessonId: l.id,
            schoolId: r.actor.schoolId,
            finalizedAt: b.finalize ? now : null,
            finalizedById: b.finalize ? r.actor.id : null,
            firstFinalizedAt: b.finalize ? now : null,
            updatedAt: now,
          },
          update: {
            finalizedAt: b.finalize ? now : null,
            finalizedById: b.finalize ? r.actor.id : null,
            ...(b.finalize && !d.seal?.firstFinalizedAt
              ? { firstFinalizedAt: now }
              : {}),
            updatedAt: now,
          },
        });
      await tx.journalLesson.update({
        where: { id: l.id, version: l.version },
        data: { version: { increment: 1 } },
      });
      await this.journal.record(
        tx,
        r,
        b.finalize ? "ATTENDANCE_FINALIZED" : "ATTENDANCE_SAVED",
        l.id,
        { changes, finalized: b.finalize },
        undefined,
        b.reason || undefined,
      );
      if (b.finalize) {
        for (const p of b.rows.filter((p) => p.status === "ABSENT")) {
          const previous = data
              .filter(
                (x) =>
                  x.o.startMinute < d.o.startMinute && this.hasObservation(x),
              )
              .sort((x, y) => x.o.startMinute - y.o.startMinute)
              .flatMap((x) => x.rows.filter((q) => q.id === p.studentId))[0],
            skip = previous && ["PRESENT", "LATE"].includes(previous.status);
          await this.parentNotice(
            tx,
            r,
            d.o,
            p.studentId,
            skip ? "SKIP" : "ABSENT",
          );
        }
      }
      return {
        version: l.version + 1,
        updatedAt: seal.updatedAt.toISOString(),
        finalized: b.finalize,
      };
    });
  }
  async notice(
    tx: Tx,
    sid: string,
    o: Occurrence,
    event: string,
    p: { id: string; kind: string; userId: string | null; phone?: string },
    body: string,
    studentId?: string,
    r?: AuthRequest,
  ) {
    const dedupe = [
        sid,
        o.source.seriesId,
        o.date,
        event,
        p.kind,
        p.id,
        studentId ?? "",
      ].join(":"),
      phone = p.phone?.replace(/\D/g, "") ?? "";
    if (
      await tx.attendanceNotice.findUnique({
        where: { dedupe },
        select: { id: true },
      })
    )
      return false;
    const notice = await tx.attendanceNotice.create({
      data: {
        id: randomUUID(),
        schoolId: sid,
        sourceId: o.source.id,
        date: dateOnly(o.date),
        event,
        studentId: studentId ?? null,
        profileId: p.id,
        profileKind: p.kind,
        userId: p.userId,
        title: "Davomat",
        body,
        createdById: r?.actor.id ?? null,
        securityVersion: r?.actor.securityVersion ?? null,
        phoneHash: /^998\d{9}$/.test(phone)
          ? digest("attendance-phone:" + phone)
          : null,
        smsState:
          r && this.sms.ready() && /^998\d{9}$/.test(phone) ? "QUEUED" : "NONE",
        dedupe,
      },
    });
    await audit(tx, {
      actorId: r?.actor.id ?? null,
      actorName: r?.actor.name ?? "Davomat xizmati",
      actorRole: r?.actor.role ?? "SYSTEM",
      action: "ATTENDANCE_NOTICE_CREATED",
      entityId: notice.id,
      after: {
        event,
        profileId: p.id,
        profileKind: p.kind,
        studentId: studentId ?? null,
      },
    });
    return true;
  }
  async parentNotice(
    tx: Tx,
    r: AuthRequest,
    o: Occurrence,
    studentId: string,
    event: string,
  ) {
    const pupil = await tx.student.findFirstOrThrow({
        where: { id: studentId, schoolId: r.actor.schoolId },
        select: { firstName: true, lastName: true },
      }),
      parents = await tx.guardian.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          cabinetBlocked: false,
          deletedAt: null,
          mergedIntoId: null,
          notifyAttendance: true,
          students: {
            some: {
              studentId,
              schoolId: r.actor.schoolId,
              notifications: true,
              validFrom: { lte: new Date() },
              OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
            },
          },
        },
        select: { id: true, userId: true, phone: true },
        take: 20,
      });
    const body = `${o.date} · ${pupil.lastName} ${pupil.firstName} · ${o.ordinal}-dars · ${o.subject}: ${event === "SKIP" ? "maktabga kelgan, darsni qoldirdi" : "kelmadi"}.`;
    for (const p of parents)
      await this.notice(
        tx,
        r.actor.schoolId,
        o,
        event,
        { ...p, kind: "GUARDIAN" },
        body,
        studentId,
        r,
      );
    if (event === "SKIP") {
      const homerooms = await tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          homeroomClasses: {
            some: {
              id: { in: o.classes.map((c) => c.id) },
              enrollments: {
                some: {
                  studentId,
                  startDate: { lte: dateOnly(o.date) },
                  endDate: { gt: dateOnly(o.date) },
                },
              },
            },
          },
        },
        select: { id: true, userId: true },
        take: 20,
      });
      for (const p of homerooms)
        await this.notice(
          tx,
          r.actor.schoolId,
          o,
          event,
          { ...p, kind: "STAFF" },
          body,
          studentId,
        );
    }
  }
  school(r: AuthRequest, b: D.AttendanceDay) {
    return this.journal.read(r, (tx) => this.schoolData(tx, r, b));
  }
  async schoolData(tx: Tx, r: AuthRequest, b: D.AttendanceDay) {
    const a = await this.access(tx, r);
    if (!a.manage) throw new ForbiddenException();
    const data = await this.dayData(tx, r, b.date),
      clock = schoolClock(),
      started =
        b.date < clock.date
          ? data
          : data.filter(
              (d) => b.date === clock.date && d.o.startMinute <= clock.minute,
            ),
      missing = started.filter(
        (d) =>
          (!this.publicDay(d, a, b.date).finalized && b.date < clock.date) ||
          (!this.publicDay(d, a, b.date).finalized &&
            d.o.startMinute + 15 <= clock.minute &&
            b.date === clock.date),
      );

    return {
      date: b.date,
      serverNow: new Date().toISOString(),
      stats: { ...this.dailySummary(data, b.date), missing: missing.length },
      lessons: data.map((d) => ({
        ...this.publicDay(d, a, b.date),
        present: d.rows.filter((p) => ["PRESENT", "LATE"].includes(p.status))
          .length,
        absent: d.rows.filter((p) => p.status === "ABSENT").length,
        excused: d.rows.filter((p) => p.status === "EXCUSED").length,
      })),
      missing: missing.map((d) => this.publicDay(d, a, b.date)),
    };
  }
  exportSchool(r: AuthRequest, b: D.AttendanceDay) {
    return this.journal.transaction(r, async (tx) => {
      const data = await this.schoolData(tx, r, b);
      await this.journal.record(
        tx,
        r,
        "ATTENDANCE_SCHOOL_EXPORTED",
        r.actor.schoolId,
        { date: b.date, lessons: data.lessons.length, rows: data.lessons.length },
      );
      const rows = [
        [
          "Sana",
          "Sinf",
          "Guruh",
          "Dars",
          "Fan",
          "O‘qituvchi",
          "Keldi / kechikdi",
          "Sababsiz",
          "Sababli",
          "Jami o‘quvchi",
          "Holat",
        ],
        ...data.lessons.map((l) => [
          b.date,
          l.classes.map((c) => c.code).join(", "),
          l.group,
          String(l.ordinal),
          l.subject,
          l.teacher,
          String(l.present),
          String(l.absent),
          String(l.excused),
          String(l.count),
          l.finalized ? "Yakunlangan" : "Yakunlanmagan",
        ]),
      ];
      return zipParts(
        workbookParts([
          {
            name: "Maktab davomati",
            xml: worksheet(rows, [16, 20, 24, 10, 28, 28, 20, 14, 14, 16, 20]),
          },
        ]),
      );
    });
  }
  async classAccess(tx: Tx, r: AuthRequest, id: string) {
    const a = await this.access(tx, r),
      cl = await tx.schoolClass.findFirst({
        where: { id, schoolId: r.actor.schoolId },
        select: {
          id: true,
          code: true,
          homeroomTeacherId: true,
          academicYearId: true,
          academicYear: { select: { startDate: true, endDate: true } },
        },
      });
    if (!cl || (!a.manage && !a.homerooms.includes(id)))
      throw new NotFoundException();
    return { a, cl };
  }
  async monthData(
    tx: Tx,
    r: AuthRequest,
    b: D.AttendanceMonth,
    ownStudentId?: string,
  ) {
    // Internal projection. Match the signed-in student or confirmed guardian before selecting a single pupil.
    if (
      ownStudentId &&
      (r.actor.role === "STUDENT" ?
        !(await tx.student.count({where:{id:ownStudentId,schoolId:r.actor.schoolId,userId:r.actor.id,
          status:{in:["ACTIVE","PROBATION"]},enrollments:{some:{schoolId:r.actor.schoolId,classId:b.classId}}}})) :
        r.actor.role !== "PARENT" ||
        !(await tx.studentGuardian.count({
          where: {
            schoolId: r.actor.schoolId,
            studentId: ownStudentId,
            cabinetAccess: true,
            validFrom: { lte: new Date() },
            OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
            guardian: {
              userId: r.actor.id,
              active: true,
              cabinetBlocked: false,
              mergedIntoId: null,
              deletedAt: null,
            },
            student: {
              status: { in: ["ACTIVE", "PROBATION"] },
              enrollments: { some: { classId: b.classId } },
            },
          },
        })))
    )
      throw new NotFoundException();
    const { cl } = ownStudentId
        ? {
            cl: await tx.schoolClass.findFirstOrThrow({
              where: { id: b.classId, schoolId: r.actor.schoolId },
              select: {
                id: true,
                code: true,
                academicYearId: true,
                academicYear: { select: { startDate: true, endDate: true } },
              },
            }),
          }
        : await this.classAccess(tx, r, b.classId),
      from = dateOnly(b.month + "-01"),
      to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1)),
      sid = r.actor.schoolId;
    const [enrollments, lessons, terms] = await Promise.all([
      tx.classEnrollment.findMany({
        where: {
          schoolId: sid,
          classId: cl.id,
          ...(ownStudentId ? {studentId:ownStudentId} : {}),
          startDate: { lt: to },
          endDate: { gt: from },
        },
        select: {
          studentId: true,
          startDate: true,
          endDate: true,
          student: { select: person },
          groupMemberships: {
            where: { startDate: { lt: to }, endDate: { gt: from } },
            select: { groupId: true, startDate: true, endDate: true },
          },
        },
        take: 501,
      }),
      tx.journalLesson.findMany({
        where: {
          schoolId: sid,
          academicYearId: cl.academicYearId,
          date: { gte: from, lt: to },
          cancelled: false,
        },
        select: {
          id: true,
          sourceId: true,
          seriesId: true,
          date: true,
          startMinute: true,
          ordinal: true,
          subjectName: true,
        },
        take: 15001,
      }),
      tx.term.findMany({
        where: { schoolId: sid, academicYearId: cl.academicYearId },
        select: { id: true, startDate: true, endDate: true },
      }),
    ]);
    if (enrollments.length > 500 || lessons.length > 15000)
      fail("Oylik jurnal chegarasi oshdi.", 413);
    const approved = await tx.studentExcuse.findMany({
      where: {
        schoolId: sid,
        ...approvedExcuses,
        startDate: { lt: to },
        endDate: { gte: from },
        studentId: { in: enrollments.map((e) => e.studentId) },
      },
    });
    const seals = await tx.attendanceSeal.findMany({
      where: { schoolId: sid, lessonId: { in: lessons.map((l) => l.id) } },
      select: { lessonId: true, finalizedAt: true },
    });
    const marks = await tx.journalParticipant.findMany({
      where: {
        schoolId: sid,
        classId: cl.id,
        ...(ownStudentId ? {studentId:ownStudentId} : {}),
        lessonId: { in: lessons.map((l) => l.id) },
      },
      select: {
        lessonId: true,
        studentId: true,
        attendance: true,
        attendanceNote: true,
      },
      take: 30001,
    });
    if (marks.length > 30000) fail("Oylik yozuvlar chegarasi oshdi.", 413);
    const expected: Occurrence[] = [];
    for (let d = new Date(from); d < to; d = nextDate(d)) {
      if (d < cl.academicYear.startDate || d > cl.academicYear.endDate)
        continue;
      const occurrences = await effectiveDay(tx, sid, iso(d));
      expected.push(
        ...occurrences.filter(
          (o) =>
            o.classes.some((c) => c.id === cl.id) &&
            terms.some(
              (t) =>
                t.id === o.source.termId && t.startDate <= d && t.endDate >= d,
            ),
        ),
      );
      if (expected.length > 2000) fail("Oylik darslar chegarasi oshdi.", 413);
    }
    const daySet = [...new Set(expected.map((o) => o.date))].sort(),
      roster = [
        ...new Map(enrollments.map((e) => [e.studentId, e.student])).values(),
      ].sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName) ||
          a.firstName.localeCompare(b.firstName),
      );
    const rows = roster.map((p) => {
      const enrollment = enrollments.filter((e) => e.studentId === p.id),
        days = daySet.map((date) => {
          const at = dateOnly(date),
            occ = expected
              .filter(
                (o) =>
                  o.date === date &&
                  enrollment.some(
                    (e) =>
                      e.startDate <= at &&
                      e.endDate > at &&
                      (!o.source.groupId ||
                        e.groupMemberships.some(
                          (g) =>
                            g.groupId === o.source.groupId &&
                            g.startDate <= at &&
                            g.endDate > at,
                        )),
                  ),
              )
              .sort(
                (a, b) =>
                  a.startMinute - b.startMinute || a.ordinal - b.ordinal,
              );
          const perLesson = occ.map((o) => {
            const l = lessons.find(
                (l) => l.seriesId === o.source.seriesId && iso(l.date) === date,
              ),
              m = l
                ? marks.find((m) => m.lessonId === l.id && m.studentId === p.id)
                : null;
            return {
              sourceId: o.source.id,
              ordinal: o.ordinal,
              subject: o.subject,
              schoolDuty: approved.some(
                (e) =>
                  e.studentId === p.id &&
                  e.reason === "COMPETITION" &&
                  excuseCovers(e, at, o.ordinal),
              ),
              status: approved.some(
                (e) => e.studentId === p.id && excuseCovers(e, at, o.ordinal),
              )
                ? "EXCUSED"
                : l && seals.some((s) => s.lessonId === l.id && !s.finalizedAt)
                  ? "UNKNOWN"
                  : (m?.attendance ?? "UNKNOWN"),
              note: m?.attendanceNote ?? "",
            };
          });
          const first = perLesson[0],
            late = perLesson.some((m) => m.status === "LATE"),
            skip =
              first &&
              ["PRESENT", "LATE"].includes(first.status) &&
              perLesson.slice(1).some((m) => m.status === "ABSENT");
          return {
            date,
            status: first?.status ?? "UNKNOWN",
            late,
            skip: !!skip,
            schoolDuty: !!first?.schoolDuty,
            eligible: occ.length > 0,
            lessons: perLesson,
          };
        });
      const known = days.filter(
          (d) => d.status !== "UNKNOWN" && !d.schoolDuty,
        ).length,
        present = days.filter((d) =>
          ["PRESENT", "LATE"].includes(d.status),
        ).length;
      let risk = 0,
        run = 0;
      for (const d of days) {
        if (!d.eligible) continue;
        run = d.status === "ABSENT" ? run + 1 : 0;
        risk = Math.max(risk, run);
      }
      return {
        ...p,
        days,
        absent: days.filter((d) => d.status === "ABSENT").length,
        excused: days.filter((d) => d.status === "EXCUSED").length,
        late: days.filter((d) => d.late).length,
        skipped: days.filter((d) => d.skip).length,
        known,
        present,
        rate: known ? Math.round((present / known) * 100) : null,
        risk,
      };
    });
    return {
      classId: cl.id,
      classCode: cl.code,
      month: b.month,
      rows,
      days: daySet,
      rate: rows.reduce((n, p) => n + p.known, 0)
        ? Math.round(
            (rows.reduce((n, p) => n + p.present, 0) /
              rows.reduce((n, p) => n + p.known, 0)) *
              100,
          )
        : null,
      absent: rows.reduce((n, p) => n + p.absent, 0),
      excused: rows.reduce((n, p) => n + p.excused, 0),
      risks: rows
        .filter((p) => p.risk >= 3)
        .map((p) => ({
          id: p.id,
          name: p.lastName + " " + p.firstName,
          days: p.risk,
        })),
    };
  }
  month(r: AuthRequest, b: D.AttendanceMonth) {
    return this.journal.read(r, (tx) => this.monthData(tx, r, b));
  }
  async export(r: AuthRequest, b: D.AttendanceMonth) {
    return this.journal.transaction(r, async (tx) => {
      const data = await this.monthData(tx, r, b);
      await this.journal.record(tx, r, "ATTENDANCE_EXPORTED", b.classId, {
        month: b.month,
        rows: data.rows.length,
      });
      return zipParts(
        workbookParts([
          {
            name: "Davomat",
            xml: worksheet(
              [
                ["O‘quvchi kodi", "O‘quvchi", ...data.days, "A", "S", "L", "%"],
                ...data.rows.map((p) => [
                  p.studentNo,
                  p.lastName + " " + p.firstName,
                  ...p.days.map(
                    (d) =>
                      ({
                        PRESENT: "K",
                        LATE: "L",
                        ABSENT: "A",
                        EXCUSED: "S",
                        UNKNOWN: "—",
                      })[d.status] ?? "—",
                  ),
                  String(p.absent),
                  String(p.excused),
                  String(p.late),
                  p.rate === null ? "—" : String(p.rate),
                ]),
              ],
              [18, 30, ...data.days.map(() => 10), 8, 8, 8, 10],
            ),
          },
        ]),
      );
    });
  }
  excuses(r: AuthRequest, b: D.AttendanceQuery) {
    return this.journal.read(r, async (tx) => {
      const a = await this.access(tx, r),
        sid = r.actor.schoolId;
      if (!a.manage && !a.homerooms.length) throw new ForbiddenException();
      if (b.classId) await this.classAccess(tx, r, b.classId);
      const students = await tx.classEnrollment.findMany({
        where: {
          schoolId: sid,
          classId: {
            in: b.classId
              ? [b.classId]
              : a.manage
                ? (
                    await tx.schoolClass.findMany({
                      where: {
                        schoolId: sid,
                        active: true,
                        academicYear: { status: "ACTIVE" },
                      },
                      select: { id: true },
                    })
                  ).map((c) => c.id)
                : a.homerooms,
          },
          startDate: { lte: dateOnly(b.date) },
          endDate: { gt: dateOnly(b.date) },
        },
        select: {
          classId: true,
          schoolClass: { select: { code: true } },
          student: { select: person },
        },
        take: 5001,
      });
      if (students.length > 5000) fail("Sinf filtrini tanlang.", 413);
      const items = await tx.studentExcuse.findMany({
        where: {
          schoolId: sid,
          studentId: { in: students.map((p) => p.student.id) },
          startDate: {
            lte: new Date(dateOnly(b.date).getTime() + 93 * 86400000),
          },
          endDate: {
            gte: new Date(dateOnly(b.date).getTime() - 31 * 86400000),
          },
        },
        orderBy: { startDate: "desc" },
        take: 501,
      });
      if (items.length > 500) fail("Davr yozuvlari chegarasi oshdi.", 413);
      return {
        students: students.map((p) => ({
          ...p.student,
          classId: p.classId,
          classCode: p.schoolClass.code,
        })),
        items: items.map((e) => ({
          id: e.id,
          studentId: e.studentId,
          startDate: iso(e.startDate),
          endDate: iso(e.endDate),
          reason: e.reason,
          note: e.note,
          application: e.application,
          cancelled: !!e.cancelledAt,
          version: e.version,
        })),
      };
    });
  }
  excuse(r: AuthRequest, b: D.AttendanceExcuse) {
    throw new SettingsError(
      "Yangi arizani Sababli yo‘qliklar bo‘limida yarating va tasdiqlang.",
      409,
    );
  }
  voidExcuse(r: AuthRequest, b: D.AttendanceVoid) {
    throw new SettingsError(
      "Yozuvni Sababli yo‘qliklar bo‘limida sabab bilan bekor qiling.",
      409,
    );
  }
  remind(r: AuthRequest, b: D.AttendanceRemind) {
    return this.journal.transaction(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.manage) throw new ForbiddenException();
      const data = await this.dayData(tx, r, b.date);
      if (b.sourceId && !data.some((d) => d.o.source.id === b.sourceId))
        throw new NotFoundException();
      let count = 0;
      for (const d of data.filter(
        (d) => !b.sourceId || d.o.source.id === b.sourceId,
      )) {
        if (
          this.publicDay(d, a, b.date).finalized ||
          b.date > schoolToday() ||
          (b.date === schoolToday() &&
            d.o.startMinute + 15 > schoolClock().minute)
        )
          continue;
        const p = await tx.staffProfile.findFirst({
          where: {
            id: d.o.teacherId,
            schoolId: r.actor.schoolId,
            active: true,
          },
          select: { id: true, userId: true },
        });
        if (!p) continue;
        if (
          await this.notice(
            tx,
            r.actor.schoolId,
            d.o,
            "REMINDER",
            { ...p, kind: "STAFF" },
            `${b.date} · ${d.o.ordinal}-dars · ${d.o.subject}: davomatni yakunlang.`,
          )
        )
          count++;
      }
      await this.journal.record(
        tx,
        r,
        "ATTENDANCE_REMINDERS",
        r.actor.schoolId,
        { date: b.date, count },
      );
      return { count };
    });
  }
}
@Controller("attendance")
@Authenticated()
export class AttendanceController {
  constructor(private s: AttendanceService) {}
  @Post("calendar") calendar(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceDay,
  ) {
    return this.s.calendar(r, b);
  }
  @Post("closure") closure(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceClosure,
  ) {
    return this.s.closure(r, b);
  }
  @Post("void-closure") voidClosure(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceVoid,
  ) {
    return this.s.voidClosure(r, b);
  }
  @Post("meta") meta(@Req() r: AuthRequest, @Body() _b: D.AttendanceEmpty) {
    return this.s.meta(r);
  }
  @Post("day") day(@Req() r: AuthRequest, @Body() b: D.AttendanceQuery) {
    return this.s.day(r, b);
  }
  @Post("lesson") lesson(@Req() r: AuthRequest, @Body() b: D.AttendanceLesson) {
    return this.s.detail(r, b);
  }
  @Post("quick") quick(@Req() r: AuthRequest, @Body() b: D.AttendanceQuick) { return this.s.quick(r, b); }
  @Post("save") save(@Req() r: AuthRequest, @Body() b: D.AttendanceSave) {
    return this.s.save(r, b);
  }
  @Post("school") school(@Req() r: AuthRequest, @Body() b: D.AttendanceDay) {
    return this.s.school(r, b);
  }
  @Post("month") month(@Req() r: AuthRequest, @Body() b: D.AttendanceMonth) {
    return this.s.month(r, b);
  }
  @Post("excuses") excuses(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceQuery,
  ) {
    return this.s.excuses(r, b);
  }
  @Post("excuse") excuse(@Req() r: AuthRequest, @Body() b: D.AttendanceExcuse) {
    return this.s.excuse(r, b);
  }
  @Post("void-excuse") void(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceVoid,
  ) {
    return this.s.voidExcuse(r, b);
  }
  @Post("remind") remind(@Req() r: AuthRequest, @Body() b: D.AttendanceRemind) {
    return this.s.remind(r, b);
  }
  @Post("export-school") async exportSchool(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceDay,
    @Res() res: Response,
  ) {
    const bytes = await this.s.exportSchool(r, b);
    res.once("finish", () => bytes.fill(0));
    res.once("close", () => bytes.fill(0));
    res
      .type(XLSX_MIME)
      .setHeader(
        "Content-Disposition",
        'attachment; filename="maktab-davomati.xlsx"',
      )
      .send(bytes);
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() b: D.AttendanceMonth,
    @Res() res: Response,
  ) {
    const bytes = await this.s.export(r, b);
    res.once("finish", () => bytes.fill(0));
    res.once("close", () => bytes.fill(0));
    res
      .type(XLSX_MIME)
      .setHeader("Content-Disposition", 'attachment; filename="davomat.xlsx"')
      .send(bytes);
  }
}
