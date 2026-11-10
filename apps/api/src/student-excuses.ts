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
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Prisma, StudentExcuse } from "@prisma/client";
import { Response } from "express";
import { randomUUID } from "node:crypto";
import { Authenticated, AuthRequest } from "./security";
import { JournalService } from "./journal";
import { AttendanceService } from "./attendance";
import { dateOnly, schoolToday } from "./student-rules";
import { effectiveDay, iso } from "./schedule-effective";
import { SettingsError, termLocked } from "./settings-rules";
import { encrypt, decrypt, digest } from "./crypto";
import { SmsProvider } from "./sms-provider";
import { worksheet, workbookParts, XLSX_MIME } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { approvedExcuses, excuseCovers } from "./excuse-coverage";
import { sanitizeExcuseDocument } from "./excuse-document";
import * as D from "./student-excuse-dto";
type Tx = Prisma.TransactionClient;
const days = (a: Date, b: Date) =>
  Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
const fail = (s: string, status = 400): never => {
  throw new SettingsError(s, status);
};
const studentSelect = {
  id: true,
  firstName: true,
  lastName: true,
  studentNo: true,
} as const;
const safeSelect = {
  id: true,
  schoolId: true,
  studentId: true,
  startDate: true,
  endDate: true,
  reason: true,
  note: true,
  application: true,
  status: true,
  ordinals: true,
  documentMime: true,
  approvedById: true,
  approvedAt: true,
  endedOn: true,
  endedOrdinal: true,
  decisionReason: true,
  notifyParents: true,
  createdById: true,
  version: true,
  createdAt: true,
  cancelledAt: true,
} as const;
@Injectable()
export class StudentExcuseService {
  constructor(
    public journal: JournalService,
    private attendance: AttendanceService,
    private sms: SmsProvider,
  ) {}
  async access(tx: Tx, r: AuthRequest) {
    if (r.actor.role === "PARENT")
      return { parent: true, manage: false, homerooms: [] as string[] };
    const a = await this.attendance.access(tx, r);
    if (
      r.actor.role === "ASSISTANT" &&
      !(await tx.staffProfile.count({
        where: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          staffType: "OIBDO",
          active: true,
          employmentStatus: "ACTIVE",
          startDate: { lte: dateOnly(schoolToday()) },
          OR: [
            { endDate: null },
            { endDate: { gte: dateOnly(schoolToday()) } },
          ],
        },
      }))
    )
      throw new ForbiddenException();
    if (!a.manage && !a.homerooms.length) throw new ForbiddenException();
    return { ...a, parent: false };
  }
  async students(tx: Tx, r: AuthRequest, classId?: string, history = false) {
    const a = await this.access(tx, r),
      now = new Date(),
      today = dateOnly(schoolToday());
    if (classId && !a.manage && !a.parent && !a.homerooms.includes(classId))
      throw new ForbiddenException();
    const enroll = await tx.classEnrollment.findMany({
      where: {
        schoolId: r.actor.schoolId,
        ...(history && a.manage
          ? {}
          : {
              startDate: { lte: today },
              endDate: { gt: today },
              schoolClass: { active: true, academicYear: { status: "ACTIVE" } },
            }),
        ...(classId
          ? { classId }
          : !a.manage && !a.parent
            ? { classId: { in: a.homerooms } }
            : {}),
        ...(a.parent
          ? {
              student: {
                guardians: {
                  some: {
                    schoolId: r.actor.schoolId,
                    validFrom: { lte: now },
                    OR: [{ validTo: null }, { validTo: { gt: now } }],
                    cabinetAccess: true,
                    guardian: {
                      userId: r.actor.id,
                      active: true,
                      cabinetBlocked: false,
                      deletedAt: null,
                      mergedIntoId: null,
                    },
                  },
                },
              },
            }
          : {}),
      },
      select: {
        student: { select: studentSelect },
        classId: true,
        schoolClass: { select: { code: true } },
      },
      orderBy: { startDate: "desc" },
      take: 5001,
    });
    if (enroll.length > 5000) fail("Sinf filtrini tanlang.", 413);
    return {
      a,
      students: enroll
        .filter(
          (e, i, all) =>
            all.findIndex((p) => p.student.id === e.student.id) === i,
        )
        .map((e) => ({
          ...e.student,
          classId: e.classId,
          classCode: e.schoolClass.code,
        })),
    };
  }
  async pupil(tx: Tx, r: AuthRequest, id: string, history = false) {
    const data = await this.students(tx, r, undefined, history);
    const p = data.students.find((p) => p.id === id);
    if (!p) throw new NotFoundException();
    return { ...data, p };
  }
  async row(tx: Tx, r: AuthRequest, id: string) {
    const e = await tx.studentExcuse.findFirst({
      where: { id, schoolId: r.actor.schoolId },
      select: safeSelect,
    });
    if (!e) throw new NotFoundException();
    const scope = await this.pupil(tx, r, e.studentId, true);
    return { e, ...scope };
  }
  status(e: Pick<StudentExcuse, "status" | "endDate">) {
    return e.status === "APPROVED" && iso(e.endDate) < schoolToday()
      ? "COMPLETED"
      : e.status;
  }
  async event(
    tx: Tx,
    r: AuthRequest,
    id: string,
    action: string,
    reason = "",
    after: unknown = {},
  ) {
    await tx.studentExcuseEvent.create({
      data: {
        schoolId: r.actor.schoolId,
        excuseId: id,
        actorId: r.actor.id,
        actorName: r.actor.name,
        action,
        reason,
      },
    });
    await this.journal.record(
      tx,
      r,
      "ATTENDANCE_EXCUSE_" + action,
      id,
      after,
      undefined,
      reason || undefined,
    );
  }
  dates(b: D.ExcuseInput) {
    const start = dateOnly(b.date),
      end = dateOnly(b.endDate),
      today = dateOnly(schoolToday());
    if (
      days(start, end) < 1 ||
      days(start, end) > 93 ||
      start.getTime() < today.getTime() - 7 * 86400000 ||
      end.getTime() > today.getTime() + 93 * 86400000
    )
      fail("Sana oxirgi 7 kundan boshlanib, kelgusi 93 kun ichida bo‘lsin.");
    return { start, end };
  }
  async impact(tx: Tx, r: AuthRequest, b: D.ExcuseInput) {
    const { p, a } = await this.pupil(tx, r, b.studentId),
      { start, end } = this.dates(b);
    const enrollment = await tx.classEnrollment.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        studentId: p.id,
        classId: p.classId,
        startDate: { lte: start },
        endDate: { gt: end },
      },
      select: {
        groupMemberships: {
          select: { groupId: true, startDate: true, endDate: true },
        },
      },
    });
    if (!enrollment)
      fail("Davr o‘quvchining shu sinfdagi o‘qish davrida bo‘lsin.");
    const byDay: { date: string; lessons: number }[] = [];
    const lessons: { date: string; ordinal: number; subject: string }[] = [];
    for (
      let d = new Date(start);
      d <= end;
      d = new Date(d.getTime() + 86400000)
    ) {
      const occ = await effectiveDay(tx, r.actor.schoolId, iso(d));
      const rows = occ.filter(
        (o) =>
          !o.cancelled &&
          o.classes.some((c) => c.id === p.classId) &&
          (!b.ordinals.length || b.ordinals.includes(o.ordinal)) &&
          (!o.source.groupId ||
            enrollment!.groupMemberships.some(
              (g) =>
                g.groupId === o.source.groupId &&
                g.startDate <= d &&
                g.endDate > d,
            )),
      );
      byDay.push({ date: iso(d), lessons: rows.length });
      lessons.push(
        ...rows.map((o) => ({
          date: iso(d),
          ordinal: o.ordinal,
          subject: o.subject,
        })),
      );
    }
    const ls = await tx.journalLesson.findMany({
      where: {
        schoolId: r.actor.schoolId,
        date: { gte: start, lte: end },
        cancelled: false,
        ...(b.ordinals.length ? { ordinal: { in: b.ordinals } } : {}),
      },
      select: { id: true, date: true, ordinal: true },
    });
    const absent = await tx.journalParticipant.count({
      where: {
        schoolId: r.actor.schoolId,
        studentId: p.id,
        lessonId: { in: ls.map((l) => l.id) },
        attendance: "ABSENT",
      },
    });
    const controls = await tx.journalAssessment.findMany({
      where: {
        schoolId: r.actor.schoolId,
        lessonId: { in: ls.map((l) => l.id) },
        kind: "CONTROL",
      },
      select: { id: true, lessonId: true, name: true },
    });
    return {
      days: days(start, end),
      lessons: lessons.length,
      byDay,
      absent,
      controls: controls.map((c) => ({
        ...c,
        date: iso(ls.find((l) => l.id === c.lessonId)!.date),
      })),
      requiresDeputy: days(start, end) > 3,
      documentRequired: b.reason === "ILLNESS" && days(start, end) > 3,
      schoolDuty: b.reason === "COMPETITION",
      a,
      p,
    };
  }
  preview(r: AuthRequest, b: D.ExcuseInput) {
    return this.journal.read(r, async (tx) => {
      const { a, p, ...result } = await this.impact(tx, r, b);
      return result;
    });
  }
  async notify(
    tx: Tx,
    r: AuthRequest,
    e: Pick<
      StudentExcuse,
      "id" | "studentId" | "version" | "startDate" | "endDate" | "notifyParents"
    >,
    event: string,
    body: string,
    staff = false,
  ) {
    const sid = r.actor.schoolId,
      now = new Date();
    const enrollment = await tx.classEnrollment.findFirst({
      where: {
        schoolId: sid,
        studentId: e.studentId,
        startDate: { lte: dateOnly(schoolToday()) },
        endDate: { gt: dateOnly(schoolToday()) },
      },
      select: { classId: true },
    });
    if (!enrollment) return;
    let targets: {
      id: string;
      userId: string | null;
      phone: string;
      kind: string;
    }[] = [];
    if (staff) {
      const profiles = await tx.staffProfile.findMany({
        where: {
          schoolId: sid,
          active: true,
          employmentStatus: { in: ["ACTIVE", "PROBATION"] },
          startDate: { lte: dateOnly(schoolToday()) },
          OR: [
            { endDate: null },
            { endDate: { gte: dateOnly(schoolToday()) } },
          ],
          AND: [
            {
              OR: [
                { homeroomClasses: { some: { id: enrollment.classId } } },
                { staffType: "OIBDO", employmentStatus: "ACTIVE" },
              ],
            },
          ],
        },
        select: { id: true, userId: true, phone: true },
      });
      targets = profiles.map((p) => ({ ...p, kind: "STAFF" }));
    } else if (e.notifyParents) {
      const gs = await tx.guardian.findMany({
        where: {
          schoolId: sid,
          active: true,
          cabinetBlocked: false,
          deletedAt: null,
          mergedIntoId: null,
          notifyAttendance: true,
          students: {
            some: {
              schoolId: sid,
              studentId: e.studentId,
              notifications: true,
              validFrom: { lte: now },
              OR: [{ validTo: null }, { validTo: { gt: now } }],
            },
          },
        },
        select: { id: true, userId: true, phone: true },
      });
      targets = gs.map((p) => ({ ...p, kind: "GUARDIAN" }));
    }
    for (const t of targets) {
      const phone = t.phone.replace(/\D/g, "");
      await tx.attendanceNotice.upsert({
        where: { dedupe: ["excuse", e.id, e.version, event, t.id].join(":") },
        create: {
          schoolId: sid,
          sourceId: e.id,
          date: dateOnly(schoolToday()),
          studentId: e.studentId,
          event: "EXCUSE_" + event,
          profileId: t.id,
          profileKind: t.kind,
          userId: t.userId,
          title: "Sababli yo‘qlik",
          body,
          createdAt: new Date(),
          createdById: r.actor.id,
          securityVersion: r.actor.securityVersion,
          dedupe: ["excuse", e.id, e.version, event, t.id].join(":"),
          phoneHash: /^998\d{9}$/.test(phone)
            ? digest("attendance-phone:" + phone)
            : null,
          smsState:
            !staff && this.sms.ready() && /^998\d{9}$/.test(phone)
              ? "QUEUED"
              : "NONE",
        },
        update: {},
      });
    }
  }
  create(r: AuthRequest, b: D.ExcuseCreate) {
    return this.journal.transaction(r, async (tx) => {
      const { p } = await this.pupil(tx, r, b.studentId),
        { start, end } = this.dates(b);
      const old = await tx.studentExcuse.findUnique({
        where: {
          schoolId_requestKey: {
            schoolId: r.actor.schoolId,
            requestKey: b.requestKey,
          },
        },
      });
      if (old) {
        if (old.createdById !== r.actor.id || old.studentId !== b.studentId)
          throw new ForbiddenException();
        return { id: old.id };
      }
      await this.impact(tx, r, b);
      const pending = await tx.studentExcuse.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId: p.id,
          status: "PENDING",
          cancelledAt: null,
          startDate: { lte: end },
          endDate: { gte: start },
        },
        orderBy: { createdAt: "asc" },
      });
      if (
        pending.some(
          (e) =>
            e.reason !== b.reason ||
            e.ordinals.join(",") !==
              [...b.ordinals].sort((a, b) => a - b).join(","),
        )
      )
        fail("Kesishgan yozuvdagi sabab va darslarni tekshiring.", 409);
      const e = await tx.studentExcuse.create({
        data: {
          schoolId: r.actor.schoolId,
          studentId: p.id,
          startDate: new Date(
            Math.min(
              start.getTime(),
              ...pending.map((e) => e.startDate.getTime()),
            ),
          ),
          endDate: new Date(
            Math.max(end.getTime(), ...pending.map((e) => e.endDate.getTime())),
          ),
          reason: b.reason,
          note: b.note.trim(),
          ordinals: [...b.ordinals].sort((a, b) => a - b),
          status: "PENDING",
          notifyParents: b.notifyParents,
          createdById: r.actor.id,
          requestKey: b.requestKey,
          document: pending.find((e) => e.document)?.document,
          documentMime: pending.find((e) => e.document)?.documentMime,
        },
      });
      if (days(e.startDate, e.endDate) > 93)
        fail("Birlashtirilgan davr 93 kundan oshmasin.");
      for (const old of pending) {
        await tx.studentExcuse.update({
          where: { id: old.id },
          data: {
            status: "MERGED",
            cancelledAt: new Date(),
            version: { increment: 1 },
          },
        });
        await this.event(
          tx,
          r,
          old.id,
          "MERGED",
          "Kesishgan ariza birlashtirildi.",
          { targetId: e.id },
        );
      }
      await this.event(tx, r, e.id, "CREATED", "", {
        studentId: p.id,
        startDate: iso(e.startDate),
        endDate: iso(e.endDate),
        status: "PENDING",
        ordinals: e.ordinals,
      });
      await this.notify(
        tx,
        r,
        e,
        "SUBMITTED",
        "Yangi yo‘qlik arizasi tasdiqlashni kutmoqda.",
        true,
      );
      if (
        b.reason === "ILLNESS" &&
        days(e.startDate, e.endDate) > 3 &&
        !e.document
      )
        await this.notify(
          tx,
          r,
          e,
          "DOCUMENT_REQUESTED",
          "Ariza qabul qilindi. 3 kundan ko‘p kasallik uchun ma’lumotnoma yuboring.",
        );
      return { id: e.id };
    });
  }
  async apply(tx: Tx, r: AuthRequest, e: StudentExcuse) {
    const ls = await tx.journalLesson.findMany({
      where: {
        schoolId: r.actor.schoolId,
        date: { gte: e.startDate, lte: e.endDate },
        cancelled: false,
        ...(e.ordinals.length ? { ordinal: { in: e.ordinals } } : {}),
      },
      take: 5001,
    });
    if (ls.length > 5000) fail("Davrni qisqartiring.", 413);
    for (const l of ls) {
      const old = await tx.journalParticipant.findUnique({
        where: {
          lessonId_studentId: { lessonId: l.id, studentId: e.studentId },
        },
      });
      if (!old || !excuseCovers(e, l.date, l.ordinal)) continue;
      const t = await this.journal.term(tx, r, l.termId),
        state = await tx.journalTermState.findUnique({
          where: { termId: l.termId },
        });
      if (termLocked(t, state, schoolToday()))
        fail("Yopilgan chorakni avval direktor qayta ochishi kerak.", 409);
      await tx.studentExcuseChange.upsert({
        where: {
          excuseId_lessonId_studentId: {
            excuseId: e.id,
            lessonId: l.id,
            studentId: e.studentId,
          },
        },
        create: {
          schoolId: r.actor.schoolId,
          excuseId: e.id,
          lessonId: l.id,
          studentId: e.studentId,
          attendance:
            old.attendance === "EXCUSED" &&
            old.attendanceNote === "Sababli yo‘qlik"
              ? "UNKNOWN"
              : old.attendance,
          attendanceNote:
            old.attendance === "EXCUSED" &&
            old.attendanceNote === "Sababli yo‘qlik"
              ? ""
              : old.attendanceNote,
        },
        update: {},
      });
      const seal = await tx.attendanceSeal.findUnique({
        where: { lessonId: l.id },
      });
      await tx.journalParticipant.update({
        where: {
          lessonId_studentId: { lessonId: l.id, studentId: e.studentId },
        },
        data: { attendance: "EXCUSED", attendanceNote: "Sababli yo‘qlik" },
      });
      if (seal?.finalizedAt)
        await tx.attendanceSeal.update({
          where: { lessonId: l.id },
          data: {
            finalizedAt: seal.finalizedAt,
            finalizedById: seal.finalizedById,
            updatedAt: new Date(),
          },
        });
      await tx.journalLesson.update({
        where: { id: l.id },
        data: { version: { increment: 1 } },
      });
      const assessments = await tx.journalAssessment.findMany({
        where: { lessonId: l.id, kind: "CONTROL" },
      });
      for (const c of assessments) {
        const mark = await tx.journalMark.findUnique({
          where: {
            assessmentId_studentId: {
              assessmentId: c.id,
              studentId: e.studentId,
            },
          },
        });
        if (!mark)
          await tx.journalMark.create({
            data: {
              schoolId: r.actor.schoolId,
              lessonId: l.id,
              assessmentId: c.id,
              studentId: e.studentId,
              score: null,
              status: "NOT_SUBMITTED",
              authorId: r.actor.id,
            },
          });
        await this.journal.record(tx, r, "JOURNAL_EXCUSE_CONTROL", l.id, {
          studentId: e.studentId,
          assessmentId: c.id,
          status: "NOT_SUBMITTED",
        });
      }
      await this.journal.record(
        tx,
        r,
        "ATTENDANCE_EXCUSE_APPLIED",
        l.id,
        { studentId: e.studentId, status: "EXCUSED", excuseId: e.id },
        { status: old.attendance },
      );
    }
    await tx.attendanceNotice.updateMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: e.studentId,
        date: { gte: e.startDate, lte: e.endDate },
        event: { in: ["ABSENT", "SKIP"] },
        smsState: "QUEUED",
        ...(e.ordinals.length
          ? { sourceId: { in: ls.map((l) => l.sourceId) } }
          : {}),
      },
      data: { smsState: "SKIPPED" },
    });
  }
  async restore(
    tx: Tx,
    r: AuthRequest,
    e: Pick<
      StudentExcuse,
      "id" | "studentId" | "startDate" | "endDate" | "ordinals"
    >,
    from?: Date,
    fromOrdinal?: number,
  ) {
    const changes = await tx.studentExcuseChange.findMany({
      where: { schoolId: r.actor.schoolId, excuseId: e.id },
    });
    const lessons = await tx.journalLesson.findMany({
      where: {
        schoolId: r.actor.schoolId,
        date: { gte: from || e.startDate, lte: e.endDate },
        cancelled: false,
        ...(e.ordinals.length ? { ordinal: { in: e.ordinals } } : {}),
      },
    });
    for (const l of lessons) {
      if (
        from &&
        iso(l.date) === iso(from) &&
        fromOrdinal &&
        l.ordinal < fromOrdinal
      )
        continue;
      const c = changes.find((c) => c.lessonId === l.id) || {
        attendance: "UNKNOWN",
        attendanceNote: "",
      };
      const p = await tx.journalParticipant.findUnique({
        where: {
          lessonId_studentId: { lessonId: l.id, studentId: e.studentId },
        },
      });
      if (p?.attendance !== "EXCUSED") continue;
      const t = await this.journal.term(tx, r, l.termId),
        state = await tx.journalTermState.findUnique({
          where: { termId: l.termId },
        });
      if (termLocked(t, state, schoolToday()))
        fail("Yopilgan chorak tarixi o‘zgartirilmaydi.", 409);
      await tx.journalParticipant.update({
        where: {
          lessonId_studentId: { lessonId: l.id, studentId: e.studentId },
        },
        data: { attendance: c.attendance, attendanceNote: c.attendanceNote },
      });
      await tx.journalLesson.update({
        where: { id: l.id },
        data: { version: { increment: 1 } },
      });
      await this.journal.record(
        tx,
        r,
        "ATTENDANCE_EXCUSE_RESTORED",
        l.id,
        { studentId: e.studentId, status: c.attendance },
        { status: "EXCUSED" },
      );
    }
  }
  decide(
    r: AuthRequest,
    id: string,
    b: D.ExcuseDecision,
    action: "APPROVE" | "REJECT" | "CANCEL" | "END" | "DOCUMENT_REQUEST",
  ) {
    return this.journal.transaction(r, async (tx) => {
      const { e, a } = await this.row(tx, r, id);
      if (e.version !== b.version)
        fail("Yozuv yangilangan. Qayta oching.", 409);
      if (
        a.parent &&
        (action !== "CANCEL" ||
          e.status !== "PENDING" ||
          e.createdById !== r.actor.id)
      )
        throw new ForbiddenException();
      if (!a.manage && !a.parent && days(e.startDate, e.endDate) > 3)
        throw new ForbiddenException();
      if (action === "DOCUMENT_REQUEST") {
        if (e.status !== "PENDING" || a.parent) throw new ForbiddenException();
        await this.event(tx, r, id, "DOCUMENT_REQUESTED");
        await this.notify(
          tx,
          r,
          e,
          "DOCUMENT_REQUESTED",
          "Yo‘qlik arizasi uchun hujjat yuborishingiz so‘raldi.",
        );
        return { ok: true };
      }
      if (["APPROVE", "REJECT"].includes(action) && e.status !== "PENDING")
        fail("Ariza allaqachon ko‘rib chiqilgan.", 409);
      if (
        ["CANCEL", "END"].includes(action) &&
        !["PENDING", "APPROVED"].includes(e.status)
      )
        fail("Yozuv faol emas.", 409);
      if (
        ["REJECT", "CANCEL", "END"].includes(action) &&
        b.reason.trim().length < 3
      )
        fail("Sabab yozing.");
      const full = await tx.studentExcuse.findUniqueOrThrow({ where: { id } });
      if (action === "APPROVE") {
        if (
          e.startDate.getTime() <
          dateOnly(schoolToday()).getTime() - 7 * 86400000
        )
          fail("O‘tgan 7 kundan eski arizani qayta sana bilan kiriting.");
        if (
          e.reason === "ILLNESS" &&
          days(e.startDate, e.endDate) > 3 &&
          !full.document
        )
          fail("3 kundan ko‘p kasallik uchun ma’lumotnoma majburiy.");
        const terms = await tx.term.findMany({
          where: {
            schoolId: r.actor.schoolId,
            startDate: { lte: e.endDate },
            endDate: { gte: e.startDate },
          },
          include: { academicYear: { select: { status: true } } },
        });
        for (const t of terms) {
          const state = await tx.journalTermState.findUnique({
            where: { termId: t.id },
          });
          if (
            (termLocked(t, state, schoolToday()) &&
              (t.startDate <= dateOnly(schoolToday()) ||
                t.status === "CLOSED" ||
                !!state?.closedAt)) ||
            ["CLOSED", "ARCHIVED"].includes(t.academicYear.status)
          )
            fail("Yopilgan chorakni avval direktor qayta ochishi kerak.", 409);
        }
        const overlap = await tx.studentExcuse.findMany({
          where: {
            schoolId: r.actor.schoolId,
            studentId: e.studentId,
            id: { not: id },
            status: "APPROVED",
            cancelledAt: null,
            startDate: { lte: e.endDate },
            endDate: { gte: e.startDate },
          },
        });
        if (
          overlap.some(
            (o) =>
              o.reason !== e.reason ||
              o.ordinals.join(",") !== e.ordinals.join(","),
          )
        )
          fail("Faol yozuv bilan sabab yoki darslar mos kelmaydi.", 409);
        const start = new Date(
            Math.min(
              e.startDate.getTime(),
              ...overlap.map((o) => o.startDate.getTime()),
            ),
          ),
          end = new Date(
            Math.max(
              e.endDate.getTime(),
              ...overlap.map((o) => o.endDate.getTime()),
            ),
          );
        if (days(start, end) > 93) fail("Birlashtirilgan davr juda uzun.");
        if (!a.manage && days(start, end) > 3) throw new ForbiddenException();
        if (
          e.reason === "ILLNESS" &&
          days(start, end) > 3 &&
          !full.document &&
          !overlap.some((o) => o.document)
        )
          fail("Birlashtirilgan davr uchun ma’lumotnoma majburiy.");
        for (const o of overlap) {
          for (const c of await tx.studentExcuseChange.findMany({
            where: { excuseId: o.id },
          }))
            await tx.studentExcuseChange.upsert({
              where: {
                excuseId_lessonId_studentId: {
                  excuseId: id,
                  lessonId: c.lessonId,
                  studentId: c.studentId,
                },
              },
              create: { ...c, id: randomUUID(), excuseId: id },
              update: {},
            });
          await tx.studentExcuse.update({
            where: { id: o.id },
            data: {
              status: "MERGED",
              cancelledAt: new Date(),
              version: { increment: 1 },
            },
          });
          await this.event(
            tx,
            r,
            o.id,
            "MERGED",
            "Tasdiqlangan davrlar birlashtirildi.",
            { targetId: id },
          );
        }
        const doc = full.document ? full : overlap.find((o) => o.document);
        const approved = await tx.studentExcuse.update({
          where: { id, version: b.version },
          data: {
            status: "APPROVED",
            startDate: start,
            endDate: end,
            approvedById: r.actor.id,
            approvedAt: new Date(),
            document: doc?.document,
            documentMime: doc?.documentMime,
            version: { increment: 1 },
          },
        });
        await this.apply(tx, r, approved);
        await this.event(tx, r, id, "APPROVED", "", {
          status: "APPROVED",
          approvedById: r.actor.id,
        });
        await this.notify(
          tx,
          r,
          approved,
          "APPROVED",
          "Yo‘qlik arizasi tasdiqlandi. Davomat avtomatik “Sababli” bo‘ladi.",
        );
      } else {
        if (action === "END" && e.status !== "APPROVED")
          fail("Faqat tasdiqlangan yo‘qlik yakunlanadi.");
        if (
          action === "END" &&
          (dateOnly(schoolToday()) < e.startDate ||
            dateOnly(schoolToday()) > e.endDate)
        )
          fail("Yo‘qlik joriy kunda faol emas.");
        if (e.status === "APPROVED")
          await this.restore(
            tx,
            r,
            e,
            action === "END" ? dateOnly(schoolToday()) : undefined,
          );
        const updated = await tx.studentExcuse.update({
          where: { id, version: b.version },
          data: {
            status:
              action === "REJECT"
                ? "REJECTED"
                : action === "END"
                  ? "ENDED"
                  : "CANCELLED",
            decisionReason: b.reason.trim(),
            ...(action === "END"
              ? { endedOn: dateOnly(schoolToday()) }
              : { cancelledAt: new Date() }),
            version: { increment: 1 },
          },
        });
        await this.event(
          tx,
          r,
          id,
          action === "REJECT"
            ? "REJECTED"
            : action === "END"
              ? "ENDED"
              : "CANCELLED",
          b.reason.trim(),
          { status: updated.status },
        );
        await this.notify(
          tx,
          r,
          updated,
          updated.status,
          action === "REJECT"
            ? `Yo‘qlik arizasi rad etildi. Sabab: ${b.reason.trim()}`
            : "Yo‘qlik yozuvining holati yangilandi. Kabinetda tekshiring.",
        );
      }
      return { ok: true };
    });
  }
  earlyReturn(r: AuthRequest, id: string, b: D.ExcuseEarlyReturn) {
    return this.journal.transaction(r, async (tx) => {
      if (b.date !== schoolToday())
        fail("Muddatidan oldin kelish faqat bugungi darsda qayd etiladi.");
      const { a, d } = await this.attendance.target(tx, r, b);
      await this.attendance.window(
        tx,
        r,
        b,
        d,
        a,
        "O‘quvchi muddatidan oldin keldi",
      );
      const e = await tx.studentExcuse.findFirst({
        where: {
          id,
          schoolId: r.actor.schoolId,
          status: "APPROVED",
          version: b.version,
        },
      });
      if (
        !e ||
        !d.rows.some(
          (p) =>
            p.id === e.studentId &&
            (a.manage ||
              a.staffId === d.o.teacherId ||
              a.homerooms.includes(p.classId)),
        ) ||
        !excuseCovers(e, dateOnly(b.date), d.o.ordinal)
      )
        throw new NotFoundException();
      await this.restore(tx, r, e, dateOnly(b.date), d.o.ordinal);
      await tx.studentExcuse.update({
        where: { id, version: b.version },
        data: {
          status: "ENDED",
          endedOn: dateOnly(b.date),
          endedOrdinal: d.o.ordinal,
          decisionReason: "O‘quvchi muddatidan oldin keldi",
          version: { increment: 1 },
        },
      });
      await this.event(tx, r, id, "ENDED", "O‘quvchi muddatidan oldin keldi", {
        endedOn: b.date,
        sourceId: b.sourceId,
      });
      await this.notify(
        tx,
        r,
        { ...e, version: e.version + 1 },
        "ENDED",
        "O‘quvchi maktabga qaytdi, yo‘qlik muddatidan oldin yakunlandi.",
      );
      return { ok: true };
    });
  }
  list(r: AuthRequest, b: D.ExcuseQuery, exporting = false) {
    return (
      exporting
        ? this.journal.transaction.bind(this.journal)
        : this.journal.read.bind(this.journal)
    )(r, async (tx) => {
      const { a, students } = await this.students(tx, r, b.classId, true);
      const formStudents = a.manage
        ? (await this.students(tx, r)).students
        : students;
      if (exporting && a.parent) throw new ForbiddenException();
      const rows = await tx.studentExcuse.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId: { in: students.map((s) => s.id) },
          status: { not: "MERGED" },
        },
        select: safeSelect,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 2001,
      });
      if (rows.length > 2000) fail("Sinf filtrini tanlang.", 413);
      const ids = [
        ...new Set(
          rows.flatMap((e) => [
            e.createdById,
            ...(e.approvedById ? [e.approvedById] : []),
          ]),
        ),
      ];
      const users = await tx.user.findMany({
        where: { schoolId: r.actor.schoolId, id: { in: ids } },
        select: { id: true, name: true, role: true },
      });
      const today = schoolToday(),
        month = today.slice(0, 7),
        unique = new Set<string>();
      for (const e of rows.filter((e) =>
        ["APPROVED", "ENDED"].includes(e.status),
      ))
        for (
          let d = new Date(e.startDate);
          d <= e.endDate;
          d = new Date(d.getTime() + 86400000)
        )
          if (iso(d).startsWith(month) && (!e.endedOn || d < e.endedOn))
            unique.add(e.studentId + ":" + iso(d));
      const term = await tx.term.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          startDate: { lte: dateOnly(today) },
          endDate: { gte: dateOnly(today) },
          academicYear: { status: "ACTIVE" },
        },
        select: { startDate: true, endDate: true },
      });
      const termDays = new Map<string, Set<string>>();
      if (term)
        for (const e of rows.filter((e) =>
          ["APPROVED", "ENDED"].includes(e.status),
        ))
          for (
            let d = new Date(
              Math.max(e.startDate.getTime(), term.startDate.getTime()),
            );
            d <= e.endDate && d <= term.endDate;
            d = new Date(d.getTime() + 86400000)
          )
            if (!e.endedOn || d < e.endedOn) {
              const set = termDays.get(e.studentId) || new Set<string>();
              set.add(iso(d));
              termDays.set(e.studentId, set);
            }
      const all = rows.map((e) => {
        const p = students.find((p) => p.id === e.studentId)!;
        return {
          ...e,
          schoolId: undefined,
          createdById: undefined,
          approvedById: undefined,
          student: p,
          status: this.status(e),
          days: days(e.startDate, e.endDate),
          startDate: iso(e.startDate),
          endDate: iso(e.endDate),
          hasDocument: !!e.documentMime,
          createdBy:
            users.find((u) => u.id === e.createdById)?.name || "Maktab",
          createdRole: users.find((u) => u.id === e.createdById)?.role,
          approvedBy: users.find((u) => u.id === e.approvedById)?.name || null,
          requiresDeputy: days(e.startDate, e.endDate) > 3,
          documentRequired:
            e.reason === "ILLNESS" && days(e.startDate, e.endDate) > 3,
          reviewRequired: (termDays.get(e.studentId)?.size || 0) > 15,
          termDays: termDays.get(e.studentId)?.size || 0,
          canDecide:
            !a.parent && (a.manage || days(e.startDate, e.endDate) <= 3),
          canCancel: a.parent
            ? e.createdById === r.actor.id && e.status === "PENDING"
            : a.manage || days(e.startDate, e.endDate) <= 3,
        };
      });
      const filtered = all.filter(
        (e) =>
          (!b.reason || e.reason === b.reason) &&
          (!b.q ||
            (
              e.student.lastName +
              " " +
              e.student.firstName +
              " " +
              e.student.studentNo
            )
              .toLowerCase()
              .includes(b.q.toLowerCase())) &&
          (b.tab === "ALL" ||
            (b.tab === "PENDING" && e.status === "PENDING") ||
            (b.tab === "ACTIVE" &&
              e.status === "APPROVED" &&
              e.endDate >= today) ||
            (b.tab === "HISTORY" &&
              ["COMPLETED", "ENDED", "REJECTED", "CANCELLED"].includes(
                e.status,
              ))),
      );
      if (exporting)
        await this.journal.record(
          tx,
          r,
          "ATTENDANCE_EXCUSE_EXPORTED",
          r.actor.schoolId,
          { rows: filtered.length },
        );
      return {
        students: formStudents,
        items: exporting
          ? filtered
          : filtered.slice((b.page - 1) * 25, b.page * 25),
        total: filtered.length,
        page: b.page,
        hasNext: b.page * 25 < filtered.length,
        stats: {
          pending: all.filter((e) => e.status === "PENDING").length,
          active: all.filter(
            (e) => e.status === "APPROVED" && e.endDate >= today,
          ).length,
          missing: all.filter(
            (e) =>
              e.status === "PENDING" && e.documentRequired && !e.hasDocument,
          ).length,
          monthDays: unique.size,
        },
        access: { parent: a.parent, manage: a.manage },
        today,
      };
    });
  }
  detail(r: AuthRequest, id: string) {
    return this.journal.read(r, async (tx) => {
      const { e, p, a } = await this.row(tx, r, id);
      const history = await tx.studentExcuseEvent.findMany({
        where: { schoolId: r.actor.schoolId, excuseId: id },
        select: {
          id: true,
          actorName: true,
          action: true,
          reason: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 200,
      });
      let impact = null;
      try {
        const { a, p, ...rest } = await this.impact(tx, r, {
          studentId: e.studentId,
          date: iso(e.startDate),
          endDate: iso(e.endDate),
          reason: e.reason,
          ordinals: e.ordinals,
          note: e.note,
          notifyParents: e.notifyParents,
        });
        impact = rest;
      } catch (error) {
        if (
          !(error instanceof SettingsError) &&
          !(error instanceof NotFoundException)
        )
          throw error;
      }
      return {
        id: e.id,
        student: p,
        status: this.status(e),
        version: e.version,
        note: e.note,
        reason: e.reason,
        startDate: iso(e.startDate),
        endDate: iso(e.endDate),
        ordinals: e.ordinals,
        createdBy:
          (
            await tx.user.findUnique({
              where: { id: e.createdById },
              select: { name: true },
            })
          )?.name || "Maktab",
        decisionReason: e.decisionReason,
        approvedAt: e.approvedAt,
        approvedBy: e.approvedById
          ? (
              await tx.user.findUnique({
                where: { id: e.approvedById },
                select: { name: true },
              })
            )?.name
          : null,
        hasDocument: !!e.documentMime,
        documentMime: e.documentMime,
        history,
        impact,
        canUpload: e.status === "PENDING",
      };
    });
  }
  async upload(
    r: AuthRequest,
    id: string,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.journal.read(r, async (tx) => {
      const { e, a } = await this.row(tx, r, id);
      if (e.status !== "PENDING") throw new ForbiddenException();
    });
    const safe = await sanitizeExcuseDocument(r.actor.id, file);
    try {
      return await this.journal.transaction(r, async (tx) => {
        const { e, a } = await this.row(tx, r, id);
        if (e.status !== "PENDING") throw new ForbiddenException();
        await tx.studentExcuse.update({
          where: { id, version: e.version },
          data: {
            document: encrypt(safe.bytes.toString("base64")),
            documentMime: safe.mime,
            application: true,
            version: { increment: 1 },
          },
        });
        await this.event(tx, r, id, "DOCUMENT_SAVED", "", {
          hasDocument: true,
        });
        return { ok: true };
      });
    } finally {
      safe.bytes.fill(0);
    }
  }
  document(r: AuthRequest, id: string) {
    return this.journal.read(r, async (tx) => {
      await this.row(tx, r, id);
      const e = await tx.studentExcuse.findUniqueOrThrow({
        where: { id },
        select: { document: true, documentMime: true },
      });
      if (!e.document || !e.documentMime) throw new NotFoundException();
      return {
        bytes: Buffer.from(decrypt(e.document), "base64"),
        mime: e.documentMime,
      };
    });
  }
  async export(r: AuthRequest, b: D.ExcuseQuery) {
    const d = await this.list(r, b, true);
    return zipParts(
      workbookParts([
        {
          name: "Sababli yo‘qliklar",
          xml: worksheet(
            [
              [
                "O‘quvchi",
                "Kod",
                "Sinf",
                "Sabab",
                "Dan",
                "Gacha",
                "Kun",
                "Holat",
                "Hujjat",
              ],
              ...d.items.map((e) => [
                e.student.lastName + " " + e.student.firstName,
                e.student.studentNo,
                e.student.classCode,
                e.reason,
                e.startDate,
                e.endDate,
                String(e.days),
                e.status,
                e.hasDocument ? "Bor" : "—",
              ]),
            ],
            [30, 16, 12, 22, 16, 16, 10, 18, 12],
            4 * 1024 * 1024,
          ),
        },
      ]),
    );
  }
}
@Controller("student-excuses")
@Authenticated()
export class StudentExcuseController {
  constructor(private s: StudentExcuseService) {}
  @Post("list") list(@Req() r: AuthRequest, @Body() b: D.ExcuseQuery) {
    return this.s.list(r, b);
  }
  @Post("preview") preview(@Req() r: AuthRequest, @Body() b: D.ExcuseInput) {
    return this.s.preview(r, b);
  }
  @Post("create") create(@Req() r: AuthRequest, @Body() b: D.ExcuseCreate) {
    return this.s.create(r, b);
  }
  @Get(":id") detail(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.detail(r, id);
  }
  @Post(":id/return") earlyReturn(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.ExcuseEarlyReturn,
  ) {
    return this.s.earlyReturn(r, id, b);
  }
  @Post(":id/approve") approve(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.ExcuseDecision,
  ) {
    return this.s.decide(r, id, b, "APPROVE");
  }
  @Post(":id/reject") reject(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.ExcuseDecision,
  ) {
    return this.s.decide(r, id, b, "REJECT");
  }
  @Post(":id/cancel") cancel(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.ExcuseDecision,
  ) {
    return this.s.decide(r, id, b, "CANCEL");
  }
  @Post(":id/end") end(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.ExcuseDecision,
  ) {
    return this.s.decide(r, id, b, "END");
  }
  @Post(":id/request-document") request(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.ExcuseDecision,
  ) {
    return this.s.decide(r, id, b, "DOCUMENT_REQUEST");
  }
  @Post(":id/document")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 2 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
    }),
  )
  upload(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile()
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.s.upload(r, id, file);
  }
  @Get(":id/document") async document(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const d = await this.s.document(r, id);
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Type": d.mime,
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Content-Disposition": `attachment; filename="hujjat.${d.mime === "application/pdf" ? "pdf" : "png"}"`,
    });
    res.send(d.bytes);
  }
  @Post("export") async export(
    @Req() r: AuthRequest,
    @Body() b: D.ExcuseQuery,
    @Res() res: Response,
  ) {
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Type": XLSX_MIME,
      "Content-Disposition": 'attachment; filename="sababli-yoqliklar.xlsx"',
    });
    res.send(await this.s.export(r, b));
  }
}
