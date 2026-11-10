import { Prisma, JournalLesson, JournalMark } from "@prisma/client";
import { AuthRequest } from "./security";
import {
  globalJournalPolicy,
  journalSettings,
  defaultJournalSettings,
} from "./journal-policy";
import { digest } from "./crypto";
export async function notifyJournalGrade(
  tx: Prisma.TransactionClient,
  r: AuthRequest,
  l: JournalLesson,
  m: JournalMark,
  smsReady: boolean,
) {
  if (m.status !== "SCORED") return;
  const term = await tx.term.findUniqueOrThrow({ where: { id: l.termId } }),
    settings =
      journalSettings(
        (
          await globalJournalPolicy(
            tx,
            r.actor.schoolId,
            l.academicYearId,
            term.startDate,
          )
        )?.settings,
      ) || defaultJournalSettings;
  if (!settings.notifyParents) return;
  const pupil = await tx.student.findFirst({
    where: { id: m.studentId, schoolId: r.actor.schoolId },
    select: { firstName: true, lastName: true },
  });
  const now = new Date(),
    guardians = await tx.studentGuardian.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: m.studentId,
        notifications: true, cabinetAccess: true,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
        guardian: {
          active: true,
          cabinetBlocked: false,
          deletedAt: null,
          mergedIntoId: null,
          notifyGrades: true,
        },
        student: { status: { in: ["ACTIVE", "PROBATION"] } },
      },
      select: { guardian: { select: { id: true, userId: true, phone: true } } },
      take: 100,
    });
  for (const { guardian: g } of guardians) {
    const phone = g.phone.replace(/\D/g, "");
    await tx.attendanceNotice.create({
      data: {
        schoolId: r.actor.schoolId,
        sourceId: l.sourceId,
        date: l.date,
        studentId: m.studentId,
        event: "GRADE",
        createdAt: new Date(),
        profileId: g.id,
        profileKind: "GUARDIAN",
        userId: g.userId,
        createdById: r.actor.id,
        securityVersion: r.actor.securityVersion,
        title: "Yangi baho",
        body: `${pupil?.lastName} ${pupil?.firstName} · ${l.subjectName}: ${m.score}/100. Dars: ${l.date.toISOString().slice(0, 10)}.`,
        phoneHash: /^998\d{9}$/.test(phone)
          ? digest("attendance-phone:" + phone)
          : null,
        smsState: smsReady && /^998\d{9}$/.test(phone) ? "QUEUED" : "NONE",
        dedupe: ["grade", m.id, m.version, g.id].join(":"),
      },
    });
  }
}
