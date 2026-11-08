import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ReportStudio } from "./report-studio";
import type { AuthRequest } from "./security";
import type { StudioBuild, StudioTx } from "./report-studio-types";
import { StudioAction } from "./report-studio-dto";
import { ReportError } from "./reports";
import { digest, canonical } from "./crypto";
import { dateOnly, schoolToday } from "./student-rules";
import { cap, iso } from "./report-studio-utils";
import { financeScope } from "./finance-scope";
import { DeskReminder } from "./finance-desk-dto";
import type { Occurrence } from "./schedule-effective";

type Recipient = {
  id: string;
  name: string;
  body: string;
  kind: string;
  userId: string | null;
  studentId: string | null;
  sourceId: string;
  seriesId: string;
  date: string;
  ordinal: number;
  phone?: string;
  subject?: string;
};
function occurrence(x: Recipient) {
  return {
    source: { id: x.sourceId, seriesId: x.seriesId },
    date: x.date,
    ordinal: x.ordinal,
    subject: x.subject ?? "",
  } as Occurrence;
}
async function prepare(s: ReportStudio, b: StudioBuild, q: StudioAction) {
  const { tx, r, c, a } = b,
    sid = r.actor.schoolId,
    people = await s.core.population(tx, r, b.q, a, c);
  cap(people);
  const recipients: Recipient[] = [];
  let title = "",
    financeFingerprint: string | undefined;
  if (q.action === "FINANCE_DEBT") {
    if (
      q.section !== "finance" ||
      q.tab !== "debt" ||
      !q.studentId ||
      !(await tx.student.count({ where: { id: q.studentId, schoolId: sid } }))
    )
      throw new NotFoundException();
    const rows = await s.financeRead.reminderRows(
      tx,
      r,
      [q.studentId],
      c.asOf.slice(0, 7),
    );
    financeFingerprint = rows.fingerprint;
    title = "Joriy qarzdorlik eslatmasi";
    for (const message of rows.messages)
      for (const p of message.recipients)
        if (p.userId)
          recipients.push({
            id: p.guardianId,
            name: p.name,
            body: message.body,
            kind: "GUARDIAN",
            userId: p.userId,
            studentId: q.studentId,
            sourceId: "",
            seriesId: "",
            date: schoolToday(),
            ordinal: 0,
          });
  } else {
    const authority = await s.attendance.access(tx, r);
    if (q.action === "ATTENDANCE_MISSING") {
      if (
        q.section !== "attendance" ||
        q.tab !== "today" ||
        !q.classId ||
        !authority.manage
      )
        throw new ForbiddenException();
      title = "Davomatni yakunlash eslatmasi";
      const day = await s.attendance.dayData(tx, r, c.asOf);
      for (const d of day) {
        if (
          !d.rows.some((p) => p.classId === q.classId) ||
          s.attendance.publicDay(d, authority, c.asOf).finalized
        )
          continue;
        const clock = (await import("./school-clock")).schoolClock();
        if (
          c.asOf > clock.date ||
          (c.asOf === clock.date && d.o.startMinute + 15 > clock.minute)
        )
          continue;
        const teacher = await tx.staffProfile.findFirst({
          where: {
            schoolId: sid,
            id: d.o.teacherId,
            active: true,
            employmentStatus: { in: ["ACTIVE", "PROBATION"] },
          },
          select: { id: true, firstName: true, lastName: true, userId: true },
        });
        if (teacher?.userId)
          recipients.push({
            id: teacher.id,
            name: teacher.lastName + " " + teacher.firstName,
            body: `${c.asOf} · ${d.o.ordinal}-dars · ${d.o.subject}: davomatni yakunlang.`,
            kind: "STAFF",
            userId: teacher.userId,
            studentId: null,
            sourceId: d.o.source.id,
            seriesId: d.o.source.seriesId,
            date: c.asOf,
            ordinal: d.o.ordinal,
          });
      }
    } else if (q.action === "ATTENDANCE_PARENT") {
      if (
        q.section !== "attendance" ||
        q.tab !== "problems" ||
        !q.studentId ||
        !people.some((p) => p.id === q.studentId)
      )
        throw new NotFoundException();
      if (
        !authority.manage &&
        !(await tx.classEnrollment.count({
          where: {
            schoolId: sid,
            studentId: q.studentId,
            classId: { in: authority.homerooms },
            startDate: { lte: dateOnly(schoolToday()) },
            endDate: { gt: dateOnly(schoolToday()) },
          },
        }))
      )
        throw new ForbiddenException();
      const rows = await tx.$queryRaw<
        {
          sourceId: string;
          seriesId: string;
          date: Date;
          ordinal: number;
          subjectName: string;
          attendance: string;
        }[]
      >(
        Prisma.sql`${s.core.lessonCte(r, b.q, a, c)} SELECT j."sourceId",l."seriesId",l.date,l.ordinal,l."subjectName",p.attendance FROM lessons l JOIN "JournalLesson" j ON j.id=l.id AND j."schoolId"=${sid} JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=${sid} WHERE p."studentId"=${q.studentId}::uuid AND NOT l.cancelled AND p.attendance IN('ABSENT','LATE') AND l.date<=${schoolToday()}::date AND NOT EXISTS(SELECT 1 FROM "AttendanceSeal" seal WHERE seal."schoolId"=${sid} AND seal."lessonId"=l.id AND seal."finalizedAt" IS NULL) ORDER BY l.date DESC,l.ordinal DESC LIMIT 1`,
      );
      title = "Ota-onaga davomat xabari";
      const lesson = rows[0];
      if (lesson) {
        const pupil = people.find((p) => p.id === q.studentId)!,
          parents = await tx.guardian.findMany({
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
                  studentId: q.studentId,
                  notifications: true,
                  validFrom: { lte: new Date() },
                  OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
                },
              },
            },
            select: {
              id: true,
              lastName: true,
              firstName: true,
              userId: true,
              phone: true,
            },
            take: 21,
          });
        cap(parents, 20);
        for (const p of parents)
          if (p.userId || p.phone)
            recipients.push({
              id: p.id,
              name: p.lastName + " " + p.firstName,
              body: `${iso(lesson.date)} · ${pupil.name} · ${lesson.ordinal}-dars · ${lesson.subjectName}: ${lesson.attendance === "LATE" ? "kechikdi" : "kelmadi"}.`,
              kind: "GUARDIAN",
              userId: p.userId,
              phone: p.phone,
              studentId: pupil.id,
              sourceId: lesson.sourceId,
              seriesId: lesson.seriesId,
              date: iso(lesson.date),
              ordinal: lesson.ordinal,
            });
      }
    } else {
      if (q.section !== "grades" || q.tab !== "risk")
        throw new ForbiddenException();
      if (!authority.manage && !authority.homerooms.length)
        throw new ForbiddenException();
      const live = await s.live(b, false),
        risk = live.panels.find((p) => p.id === "risk")?.rows ?? [];
      cap(risk, 100);
      title = "Sinf rahbariga xavf guruhi hisoboti";
      for (const pupil of risk.filter(
        (p) => !q.studentId || p.id === q.studentId,
      )) {
        const enrollments = await tx.classEnrollment.findMany({
          where: {
            schoolId: sid,
            studentId: String(pupil.id),
            startDate: { lte: dateOnly(schoolToday()) },
            endDate: { gt: dateOnly(schoolToday()) },
            schoolClass: {
              active: true,
              ...(!authority.manage ? { id: { in: authority.homerooms } } : {}),
            },
          },
          select: {
            schoolClass: {
              select: {
                code: true,
                homeroomTeacher: {
                  select: {
                    id: true,
                    userId: true,
                    active: true,
                    lastName: true,
                    firstName: true,
                  },
                },
              },
            },
          },
          take: 3,
        });
        const head = enrollments[0]?.schoolClass.homeroomTeacher;
        if (!head?.active || !head.userId) continue;
        const lessons = await tx.$queryRaw<
          { sourceId: string; seriesId: string; date: Date; ordinal: number }[]
        >`SELECT l."sourceId",l."seriesId",l.date,l.ordinal FROM "JournalLesson" l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=l."schoolId" WHERE l."schoolId"=${sid} AND p."studentId"=${String(pupil.id)}::uuid AND NOT l.cancelled AND l.date BETWEEN ${c.from}::date AND ${c.asOf}::date ORDER BY l.date DESC,l.ordinal DESC LIMIT 1`;
        const lesson = lessons[0],
          body = `${enrollments[0].schoolClass.code} sinfi uchun xavf guruhi hisoboti tayyor. Hisobotlar → O‘zlashtirish → Xavf guruhi bo‘limida o‘z sinfingiz natijalarini ko‘ring. Davr: ${c.from} — ${c.to}.`;
        if (
          lesson &&
          !recipients.some((x) => x.id === head.id && x.body === body)
        )
          recipients.push({
            id: head.id,
            name: head.lastName + " " + head.firstName,
            body,
            kind: "STAFF",
            userId: head.userId,
            studentId: String(pupil.id),
            sourceId: lesson.sourceId,
            seriesId: lesson.seriesId,
            date: iso(lesson.date),
            ordinal: lesson.ordinal,
          });
      }
    }
  }
  cap(recipients, 100);
  const fingerprint = digest(
    "report-action:" +
      canonical({
        actor: r.actor.id,
        action: q.action,
        day: schoolToday(),
        recipients,
        financeFingerprint,
      }),
  );
  return { title, recipients, fingerprint, financeFingerprint };
}
export async function actionPreview(
  s: ReportStudio,
  r: AuthRequest,
  q: StudioAction,
) {
  return s.run(r, async (tx) => {
    const b = await s.prepare(tx, r, q),
      p = await prepare(s, b, q);
    return {
      title: p.title,
      fingerprint: p.fingerprint,
      recipients: p.recipients.map((x) => ({ name: x.name, body: x.body })),
      count: p.recipients.length,
    };
  });
}
export async function actionSend(
  s: ReportStudio,
  r: AuthRequest,
  q: StudioAction,
) {
  if (!q.confirmed || !q.fingerprint)
    throw new ReportError(
      "Avval qabul qiluvchilarni ko‘rib chiqib tasdiqlang.",
      400,
    );
  return s.journal.transaction(r, async (tx) => {
    await s.metadata(tx, r);
    const b = await s.prepare(tx, r, q),
      p = await prepare(s, b, q);
    if (p.fingerprint !== q.fingerprint)
      throw new ReportError(
        "Manba yoki qabul qiluvchi o‘zgargan. Qayta tekshiring.",
        409,
      );
    const prior = await tx.auditEvent.findFirst({
      where: {
        actorId: r.actor.id,
        action: "REPORT_ACTION_SENT",
        OR: [
          { entityId: q.key },
          { after: { path: ["fingerprint"], equals: q.fingerprint } },
        ],
      },
      select: { after: true },
    });
    if (prior) {
      const receipt = prior.after as { fingerprint: string; count: number };
      if (receipt.fingerprint !== q.fingerprint)
        throw new ReportError(
          "Bu amal kaliti boshqa mazmun bilan ishlatilgan.",
          409,
        );
      return { count: receipt.count, replayed: true };
    }
    let count = 0;
    if (q.action === "FINANCE_DEBT") {
      await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;
      const result = await financeScope.run(
        {
          tx,
          actorId: r.actor.id,
          schoolId: r.actor.schoolId,
          sessionId: r.sessionId,
        },
        () =>
          s.financeRead.sendReminder(
            r,
            Object.assign(new DeskReminder(), {
              key: q.key,
              reason: "Hisobotdan qarzdorlik eslatmasi tasdiqlandi.",
              month: b.c.asOf.slice(0, 7),
              studentIds: [q.studentId!],
              fingerprint: p.financeFingerprint,
            }),
          ),
      );
      count = result.sent;
    } else {
      const event =
        q.action === "ATTENDANCE_MISSING"
          ? "REMINDER"
          : q.action === "ATTENDANCE_PARENT"
            ? "REPORT_ATTENDANCE"
            : "REPORT_RISK_" + b.c.from + "_" + b.c.to;
      for (const recipient of p.recipients)
        if (
          await s.attendance.notice(
            tx,
            r.actor.schoolId,
            occurrence(recipient),
            event,
            {
              id: recipient.id,
              kind: recipient.kind,
              userId: recipient.userId,
              phone: recipient.phone,
            },
            recipient.body,
            recipient.studentId ?? undefined,
            r,
          )
        )
          count++;
    }
    await s.record(tx, r, "REPORT_ACTION_SENT", q.key, {
      action: q.action,
      fingerprint: p.fingerprint,
      count,
    });
    return { count, replayed: false };
  });
}
