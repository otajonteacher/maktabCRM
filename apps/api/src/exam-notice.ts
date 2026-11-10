import { ExamCore } from "./exam-core";
import { Exam, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuthRequest } from "./security";
// Platform notifications contain schedule metadata only, never another pupil's marks.
export async function notifyExam(
  tx: Prisma.TransactionClient,
  r: AuthRequest,
  e: Exam,
  core: ExamCore,
  published = false,
) {
  const sid = r.actor.schoolId,
    now = new Date();
  const participants = await tx.examParticipant.findMany({
    where: { schoolId: sid, examId: e.id },
    select: { studentId: true },
  });
  const students = await tx.student.findMany({
    where: {
      schoolId: sid,
      status: { in: ["ACTIVE", "PROBATION"] },
      id: { in: participants.map((p) => p.studentId) },
    },
    select: { id: true, userId: true },
    take: 5001,
  });
  const ids = students.map((p) => p.id);
  const guardians = await tx.studentGuardian.findMany({
    where: {
      schoolId: sid,
      studentId: { in: ids },
      notifications: true, cabinetAccess: true,
      validFrom: { lte: now },
      OR: [{ validTo: null }, { validTo: { gt: now } }],
      guardian: {
        active: true,
        cabinetBlocked: false,
        deletedAt: null,
        mergedIntoId: null,
        ...(published ? { notifyGrades: true } : { notifyAnnouncements: true }),
      },
    },
    select: {
      studentId: true,
      guardian: { select: { id: true, userId: true } },
    },
    take: 15001,
  });
  const staff = e.invigilatorId
    ? await tx.staffProfile.findFirst({
        where: {
          id: e.invigilatorId,
          schoolId: sid,
          active: true,
          employmentStatus: { in: ["ACTIVE", "PROBATION"] },
        },
        select: { id: true, userId: true },
      })
    : null;
  const recipients: {
    recipientKey: string;
    profileKind: string;
    profileId: string;
    userId: string;
    studentIds: string[];
  }[] = students
    .filter((p) => p.userId)
    .map((p) => ({
      recipientKey: "student:" + p.id,
      profileKind: "STUDENT",
      profileId: p.id,
      userId: p.userId!,
      studentIds: [p.id],
    }));
  const parents = new Map<
    string,
    { id: string; userId: string; ids: string[] }
  >();
  for (const g of guardians)
    if (g.guardian.userId) {
      const v = parents.get(g.guardian.id) || {
        id: g.guardian.id,
        userId: g.guardian.userId,
        ids: [],
      };
      v.ids.push(g.studentId);
      parents.set(v.id, v);
    }
  for (const g of parents.values())
    recipients.push({
      recipientKey: "guardian:" + g.id,
      profileKind: "GUARDIAN",
      profileId: g.id,
      userId: g.userId,
      studentIds: g.ids,
    });
  if (staff?.userId)
    recipients.push({
      recipientKey: "staff:" + staff.id,
      profileKind: "STAFF",
      profileId: staff.id,
      userId: staff.userId,
      studentIds: [],
    });
  if (!recipients.length) return;
  const c = await tx.communication.create({
    data: {
      schoolId: sid,
      requestKey: randomUUID(),
      kind: "MESSAGE",
      channel: "PLATFORM",
      title: published ? "Imtihon natijasi e’lon qilindi" : "Yangi imtihon",
      body: (
        e.name +
        " · " +
        e.startsAt.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" }) +
        " · " +
        e.duration +
        " daqiqa. " +
        (published
          ? "Natijani Imtihonlar → Natijalar bo‘limida ko‘ring."
          : "Imtihon jadvali kabinetda ko‘rinadi.")
      ).slice(0, 1000),
      audience: { source: "EXAM", examId: e.id },
      status: "PUBLISHED",
      publishAt: now,
      createdById: r.actor.id,
    },
  });
  await core.record(tx, r, "COMMUNICATION_PUBLISHED", c.id, {
    source: "EXAM",
    examId: e.id,
    recipients: recipients.length,
  });
  for (let i = 0; i < recipients.length; i += 500)
    await tx.communicationRecipient.createMany({
      data: recipients
        .slice(i, i + 500)
        .map((p) => ({ ...p, schoolId: sid, communicationId: c.id })),
    });
}
