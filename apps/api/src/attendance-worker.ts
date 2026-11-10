import {excuseAt} from './excuse-coverage';
import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { Prisma, AttendanceNotice } from "@prisma/client";
import { Database } from "./database";
import { AttendanceService } from "./attendance";
import { SmsProvider } from "./sms-provider";
import { dateOnly } from "./student-rules";
import { schoolClock } from "./school-clock";
import { audit } from "./audit";
import { digest } from "./crypto";
import { AuthRequest } from "./security";
import { effectiveDay } from "./schedule-effective";
type Tx = Prisma.TransactionClient;
export async function attendanceRecipient(
  tx: Tx,
  n: Pick<
    AttendanceNotice,
    "schoolId" | "profileId" | "profileKind" | "userId" | "studentId" | "event"
  >,
) {
  const sid = n.schoolId,
    now = new Date(),
    today = dateOnly(schoolClock().date);
  if (n.profileKind === "USER") {
    const u = await tx.user.findFirst({
      where: { id: n.profileId, schoolId: sid, active: true },
      select: { id: true, role: true },
    });
    if (!u || u.id !== n.userId) return null;
    const deputy =
      u.role === "ASSISTANT" &&
      (await tx.staffProfile.count({
        where: {
          schoolId: sid,
          userId: u.id,
          active: true,
          employmentStatus: "ACTIVE",
          staffType: { in: ["OIBDO", "MMIBDO"] },
          startDate: { lte: today },
          OR: [{ endDate: null }, { endDate: { gte: today } }],
        },
      }));
    return u.role === "DIRECTOR" || deputy ? { phone: "", userId: u.id } : null;
  }
  if (n.profileKind === "STAFF")
    return tx.staffProfile.findFirst({
      where: {
        id: n.profileId,
        schoolId: sid,
        userId: n.userId,
        active: true,
        employmentStatus: { in: ["ACTIVE", "PROBATION"] },
        startDate: { lte: today },
        OR: [{ endDate: null }, { endDate: { gte: today } }],
        ...(n.studentId
          ? {
              OR:[{staffType:"OIBDO",employmentStatus:"ACTIVE"},{homeroomClasses: {
                some: {
                  active: true,
                  enrollments: {
                    some: {
                      schoolId: sid,
                      studentId: n.studentId,
                      startDate: { lte: today },
                      endDate: { gt: today },
                    },
                  },
                },
              }}],
            }
          : {}),
      },
      select: { phone: true, userId: true },
    });
  if (!n.studentId) return null;
  return tx.guardian.findFirst({
    where: {
      id: n.profileId,
      schoolId: sid,
      userId: n.userId,
      active: true,
      cabinetBlocked: false,
      deletedAt: null,
      mergedIntoId: null,
      ...(n.event==='GRADE'?{notifyGrades:true}:{notifyAttendance:true}),
      students: {
        some: {
          studentId: n.studentId,
          notifications: true,
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
          student: {
            status: { in: ["ACTIVE", "PROBATION"] },
            enrollments: {
              some: {
                schoolId: sid,
                startDate: { lte: today },
                endDate: { gt: today },
              },
            },
          },
        },
      },
    },
    select: { phone: true, userId: true },
  });
}
@Injectable()
export class AttendanceWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private stopped = false;
  private cursor = "";
  private lastSweep = 0;
  constructor(
    private db: Database,
    private service: AttendanceService,
    private sms: SmsProvider,
  ) {}
  onModuleInit() {
    if (process.env.NODE_ENV !== "test") {
      this.timer = setInterval(() => {
        if (!this.busy && !this.stopped) {
          this.busy = true;
          this.once()
            .catch(() => {})
            .finally(() => {
              this.busy = false;
            });
        }
      }, 10000);
      this.timer.unref();
    }
  }
  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }
  async sweep() {
    const clock = schoolClock(),
      schools = await this.db.school.findMany({
        where: this.cursor ? { id: { gt: this.cursor } } : {},
        orderBy: { id: "asc" },
        select: { id: true },
        take: 5,
      });
    this.cursor = schools.at(-1)?.id ?? "";
    if (schools.length < 5) this.cursor = "";
    for (const school of schools)
      await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "School" WHERE id=${school.id} FOR UPDATE`;
          const fake = { actor: { schoolId: school.id } } as AuthRequest,
            data = await this.service.dayData(tx, fake, clock.date),
            manage = { manage: true, staffId: null, homerooms: [] };
          for (const d of data) {
            if (
              d.o.startMinute + 15 > clock.minute ||
              this.service.publicDay(d, manage, clock.date).finalized
            )
              continue;
            const teacher = await tx.staffProfile.findFirst({
              where: { schoolId: school.id, id: d.o.teacherId, active: true },
              select: { id: true, userId: true },
            });
            if (teacher)
              await this.service.notice(
                tx,
                school.id,
                d.o,
                "REMINDER",
                { ...teacher, kind: "STAFF" },
                `${clock.date} · ${d.o.ordinal}-dars · ${d.o.subject}: davomatni yakunlang.`,
              );
            if (clock.minute >= 23 * 60) {
              const managers = await tx.user.findMany({
                where: {
                  schoolId: school.id,
                  active: true,
                  OR: [
                    { role: "DIRECTOR" },
                    {
                      role: "ASSISTANT",
                      staff: {
                        is: {
                          active: true,
                          employmentStatus: "ACTIVE",
                          staffType: { in: ["OIBDO", "MMIBDO"] },
                        },
                      },
                    },
                  ],
                },
                select: { id: true },
                take: 20,
              });
              for (const p of managers)
                await this.service.notice(
                  tx,
                  school.id,
                  d.o,
                  "OVERDUE",
                  { id: p.id, kind: "USER", userId: p.id },
                  `${clock.date} · ${d.o.ordinal}-dars · ${d.o.teacher}: davomat yakunlanmagan.`,
                );
            }
          }
          const candidates = data
            .filter(
              (d) => this.service.publicDay(d, manage, clock.date).finalized,
            )
            .flatMap((d) => d.rows.filter((p) => p.status === "ABSENT"));
          const students = [...new Set(candidates.map((p) => p.id))];
          if (!students.length) return;
          const from = new Date(dateOnly(clock.date).getTime() - 14 * 86400000);
          const [earlier, enrolled] = await Promise.all([
            tx.journalLesson.findMany({
              where: {
                schoolId: school.id,
                date: { gte: from, lte: dateOnly(clock.date) },
                cancelled: false,
              },
              select: {
                id: true,
                date: true,
                startMinute: true,
                seriesId: true,
              },
              take: 10001,
            }),
            tx.classEnrollment.findMany({
              where: {
                schoolId: school.id,
                studentId: { in: students },
                startDate: { lte: dateOnly(clock.date) },
                endDate: { gt: from },
              },
              select: {
                studentId: true,
                classId: true,
                startDate: true,
                endDate: true,
                groupMemberships: {
                  select: { groupId: true, startDate: true, endDate: true },
                },
              },
              take: 5001,
            }),
          ]);
          if (earlier.length > 10000 || enrolled.length > 5000) return;
          const [parts, seals] = await Promise.all([
            tx.journalParticipant.findMany({
              where: {
                schoolId: school.id,
                studentId: { in: students },
                lessonId: { in: earlier.map((l) => l.id) },
              },
              select: { studentId: true, lessonId: true, attendance: true },
              take: 30001,
            }),
            tx.attendanceSeal.findMany({
              where: {
                schoolId: school.id,
                lessonId: { in: earlier.map((l) => l.id) },
              },
              select: { lessonId: true, finalizedAt: true },
            }),
          ]);
          if (parts.length > 30000) return;
          const history = [] as Awaited<ReturnType<typeof effectiveDay>>;
          for (
            let d = new Date(from);
            d <= dateOnly(clock.date);
            d = new Date(d.getTime() + 86400000)
          )
            history.push(
              ...(await effectiveDay(
                tx,
                school.id,
                d.toISOString().slice(0, 10),
              )),
            );
          history.sort(
            (a, b) =>
              b.date.localeCompare(a.date) ||
              a.startMinute - b.startMinute ||
              a.ordinal - b.ordinal,
          );
          for (const studentId of students) {
            const pupil = candidates.find((p) => p.id === studentId)!,
              own = history.filter((o) =>
                enrolled.some(
                  (e) =>
                    e.studentId === studentId &&
                    e.startDate <= dateOnly(o.date) &&
                    e.endDate > dateOnly(o.date) &&
                    o.classes.some((c) => c.id === e.classId) &&
                    (!o.source.groupId ||
                      e.groupMemberships.some(
                        (g) =>
                          g.groupId === o.source.groupId &&
                          g.startDate <= dateOnly(o.date) &&
                          g.endDate > dateOnly(o.date),
                      )),
                ),
              ),
              days = [...new Set(own.map((o) => o.date))];
            let run = 0;
            for (const date of days) {
              const first = own.find((o) => o.date === date)!,
                l = earlier.find(
                  (l) =>
                    l.seriesId === first.source.seriesId &&
                    l.date.toISOString().slice(0, 10) === date,
                );
              if (
                !l ||
                seals.some((s) => s.lessonId === l.id && !s.finalizedAt) ||
                parts.find(
                  (p) => p.lessonId === l.id && p.studentId === studentId,
                )?.attendance !== "ABSENT"
              )
                break;
              run++;
            }
            if (run < 3) continue;
            const today = data
              .filter((d) => d.rows.some((p) => p.id === studentId))
              .sort((a, b) => a.o.startMinute - b.o.startMinute)[0];
            if (!today) continue;
            const managers = await tx.user.findMany({
                where: {
                  schoolId: school.id,
                  active: true,
                  OR: [
                    { role: "DIRECTOR" },
                    {
                      role: "ASSISTANT",
                      staff: {
                        is: {
                          active: true,
                          employmentStatus: "ACTIVE",
                          staffType: { in: ["OIBDO", "MMIBDO"] },
                        },
                      },
                    },
                  ],
                },
                select: { id: true },
                take: 20,
              }),
              homes = await tx.staffProfile.findMany({
                where: {
                  schoolId: school.id,
                  active: true,
                  homeroomClasses: { some: { id: pupil.classId } },
                },
                select: { id: true, userId: true },
                take: 10,
              }),
              body = `${pupil.lastName} ${pupil.firstName}: ketma-ket ${run} o‘quv kuni sababsiz kelmadi. Davomatni tekshiring.`;
            for (const p of managers)
              await this.service.notice(
                tx,
                school.id,
                today.o,
                "RISK",
                { id: p.id, userId: p.id, kind: "USER" },
                body,
                studentId,
              );
            for (const p of homes)
              await this.service.notice(
                tx,
                school.id,
                today.o,
                "RISK",
                { ...p, kind: "STAFF" },
                body,
                studentId,
              );
          }
        },
        { timeout: 10000 },
      );
  }
  async once() {
    if (Date.now() - this.lastSweep > 60000) {
      await this.sweep();
      this.lastSweep = Date.now();
    }
    if (!this.sms.ready() || this.stopped) return;
    const pending = await this.db.attendanceNotice.findFirst({
      where: { smsState: "QUEUED" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    if (!pending) return;
    const job = await this.db.$transaction(async (tx) => {
      if (pending.createdById)
        await tx.$queryRaw`SELECT id FROM "User" WHERE id=${pending.createdById}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "School" WHERE id=${pending.schoolId} FOR UPDATE`;
      const n = await tx.attendanceNotice.findFirst({
        where: { id: pending.id, smsState: "QUEUED" },
      });
      if (!n) return null;
      const [managed]=await tx.$queryRaw<{allowed:boolean}[]>`SELECT bulletin_legacy_notice_allowed(${n.schoolId},${n.event==='GRADE'?'LOW_GRADE':'ATTENDANCE'},${n.createdAt}) AND bulletin_preference_allowed(${n.schoolId},${n.userId}::uuid,${n.event==='GRADE'?'GRADES':'ATTENDANCE'},'SMS',false) AS allowed`;
      if(!managed.allowed){await tx.attendanceNotice.update({where:{id:n.id},data:{smsState:'SKIPPED'}});await audit(tx,{actorId:null,actorName:'Axborotnoma',actorRole:'SYSTEM',action:'ATTENDANCE_NOTICE_SKIPPED',entityId:n.id,after:{reason:'BULLETIN_POLICY'}});return null;}

      const recipient = await attendanceRecipient(tx, n),
        phone = recipient?.phone.replace(/\D/g, "") ?? "",
        u = n.createdById
          ? await tx.user.findUnique({ where: { id: n.createdById } })
          : null;
      let authorized = false;
      if (
        u?.active &&
        u.schoolId === n.schoolId &&
        u.securityVersion === n.securityVersion
      )
        try {
          await this.service.access(tx, { actor: u } as unknown as AuthRequest);
          authorized = true;
        } catch {}
      const occurrences = await effectiveDay(
          tx,
          n.schoolId,
          n.date.toISOString().slice(0, 10),
        ),
        o = occurrences.find((o) => o.source.id === n.sourceId),
        lesson = o
          ? await tx.journalLesson.findUnique({
              where: {
                seriesId_date: { seriesId: o.source.seriesId, date: n.date },
              },
            })
          : null,
        mark =
          lesson && n.studentId
            ? await tx.journalParticipant.findUnique({
                where: {
                  lessonId_studentId: {
                    lessonId: lesson.id,
                    studentId: n.studentId,
                  },
                },
              })
            : null;
      if (authorized && u && o && mark) {
        const a = await this.service.access(tx, {
          actor: u,
        } as unknown as AuthRequest);
        authorized =
          a.manage ||
          a.staffId === o.teacherId ||
          a.homerooms.includes(mark.classId);
      }
      const dayData = o
        ? await this.service.dayData(
            tx,
            { actor: { schoolId: n.schoolId } } as AuthRequest,
            o.date,
          )
        : [];
      const first = dayData
        .filter((d) => d.rows.some((p) => p.id === n.studentId))
        .sort((a, b) => a.o.startMinute - b.o.startMinute)[0];
      const skip =
        !!o &&
        !!first &&
        first.o.startMinute < o.startMinute &&
        this.service.hasObservation(first) &&
        ["PRESENT", "LATE"].includes(
          first.rows.find((p) => p.id === n.studentId)?.status ?? "",
        );
      const gradeId=n.event==='GRADE'?n.dedupe.split(':')[1]:null;
      const gradeMark=gradeId?await tx.journalMark.findFirst({where:{id:gradeId,schoolId:n.schoolId,studentId:n.studentId!,lessonId:lesson?.id,status:'SCORED'},select:{version:true}}):null;
      const approvedExcuse=o&&n.studentId?await tx.studentExcuse.count({where:{schoolId:n.schoolId,studentId:n.studentId,...excuseAt(n.date,o.ordinal)}}):0;
      const excuseEvent=n.event.startsWith("EXCUSE_");
      const excuse=excuseEvent?await tx.studentExcuse.findFirst({where:{id:n.sourceId,schoolId:n.schoolId,studentId:n.studentId!},select:{status:true,version:true,createdById:true}}):null;
      if(excuseEvent&&u?.role==="PARENT"&&excuse?.createdById===u.id)authorized=!!await tx.guardian.count({where:{schoolId:n.schoolId,userId:u.id,active:true,cabinetBlocked:false,deletedAt:null,mergedIntoId:null,students:{some:{studentId:n.studentId!,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}]}}}});
      const stale =
          excuseEvent?(!excuse||excuse.version!==Number(n.dedupe.split(':')[2])||!n.event.endsWith(excuse.status)&&!n.event.endsWith("DOCUMENT_REQUESTED")):
          n.event==='GRADE'?(!lesson||!gradeMark||gradeMark.version!==Number(n.dedupe.split(':')[2])):!o ||
          n.event !== (skip ? "SKIP" : "ABSENT") ||
          mark?.attendance !== "ABSENT" || !!approvedExcuse ||
          (n.event !== "ABSENT" && n.event !== "SKIP"),
        duplicate = phone
          ? await tx.attendanceNotice.count({
              where: {
                schoolId: n.schoolId,
                sourceId: n.sourceId,
                date: n.date,
                event: n.event,
                ...(n.event==='GRADE'?{dedupe:{startsWith:n.dedupe.split(':').slice(0,3).join(':')+':'}}:{}),
                studentId: n.studentId,
                phoneHash: digest("attendance-phone:" + phone),
                smsState: { in: ["SENDING", "ACCEPTED", "UNKNOWN"] },
              },
            })
          : 0,
        key = { schoolId: n.schoolId, month: schoolClock().date.slice(0, 7) },
        budget = await tx.smsBudget.findUnique({
          where: { schoolId_month: key },
        }),
        units = Math.max(1, Math.ceil((n.title + "\n" + n.body).length / 67));
      if (
        !authorized ||
        !recipient ||
        !/^998\d{9}$/.test(phone) ||
        n.phoneHash !== digest("attendance-phone:" + phone) ||
        duplicate ||
        stale ||
        schoolClock(n.createdAt).date !== schoolClock().date ||
        !budget ||
        budget.reserved + units > budget.limit
      ) {
        await tx.attendanceNotice.update({
          where: { id: n.id },
          data: { smsState: "SKIPPED" },
        });
        await audit(tx, {
          actorId: null,
          actorName: "Davomat xizmati",
          actorRole: "SYSTEM",
          action: "ATTENDANCE_NOTICE_SKIPPED",
          entityId: n.id,
          after: { state: "SKIPPED" },
        });
        return null;
      }
      await tx.smsBudget.update({
        where: { schoolId_month: key },
        data: { reserved: { increment: units }, version: { increment: 1 } },
      });
      await audit(tx, {
        actorId: u!.id,
        actorName: u!.name,
        actorRole: u!.role,
        action: "SMS_BUDGET_CHANGED",
        entityId: key.schoolId + ":" + key.month,
        after: { reserved: budget.reserved + units, limit: budget.limit },
      });
      await tx.attendanceNotice.update({
        where: { id: n.id },
        data: { smsState: "SENDING" },
      });
      await audit(tx, {
        actorId: u!.id,
        actorName: u!.name,
        actorRole: u!.role,
        action: "ATTENDANCE_NOTICE_SENDING",
        entityId: n.id,
        after: { state: "SENDING" },
      });
      return {
        id: n.id,
        schoolId: n.schoolId,
        phone,
        text: 'MaktabCRM: yangi xabar bor. Tafsilotlar uchun kabinetga kiring.',
      };
    });
    if (!job) return;
    const result = await this.sms.send(job.phone, job.text);
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "School" WHERE id=${job.schoolId} FOR UPDATE`;
      await tx.attendanceNotice.update({
        where: { id: job.id },
        data: {
          smsState: result.state === "FAILED" ? "REJECTED" : result.state,
        },
      });
      await audit(tx, {
        actorId: null,
        actorName: "Davomat xizmati",
        actorRole: "SYSTEM",
        action: "ATTENDANCE_NOTICE_RESULT",
        entityId: job.id,
        after: { state: result.state },
      });
    });
  }
}
