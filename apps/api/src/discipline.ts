import { allowedOperationalPage, operationalAction, pointKindPage, operationalGrant } from "./operational-page-permissions";
import {hasEmployeeGrant} from "./delegated-access";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, StudentPoint } from "@prisma/client";
import { randomUUID } from "node:crypto";
import {
  CommunityCore,
  CommunityTx,
  fail,
  json,
  nameOf,
  personSelect,
} from "./community-core";
import { AuthRequest } from "./security";
import { SmsProvider } from "./sms-provider";
import { disciplineSmsText, disciplinePhone } from "./discipline-sms-rules";
import { schoolClock } from "./school-clock";
import { dateOnly } from "./student-rules";
import { termLocked } from "./settings-rules";
import { encrypt, decrypt, auditHash, digest } from "./crypto";
import { sanitizeExcuseDocument } from "./excuse-document";
import {
  rulesOf,
  disciplineDefaults,
  disciplineStarters,
  stamp,
} from "./discipline-rules";
import * as D from "./discipline-dto";
@Injectable()
export class DisciplineService {
  constructor(
    readonly core: CommunityCore,
    readonly sms: SmsProvider,
  ) {}
  run<T>(r: AuthRequest, fn: (tx: CommunityTx) => Promise<T>, read = false) {
    return this.core.journal.transaction(r, fn, read);
  }
  audit(
    tx: CommunityTx,
    r: AuthRequest,
    action: string,
    id: string,
    after: unknown,
    before?: unknown,
    reason?: string,
  ) {
    return this.core.record(
      tx,
      r,
      "DISCIPLINE_" + action,
      id,
      after,
      before,
      reason,
    );
  }
  async access(tx: CommunityTx, r: AuthRequest) {
    const delegated=hasEmployeeGrant(r,'points');
    const director = r.actor.role === "DIRECTOR" || hasEmployeeGrant(r,"points","approve"),
      personal = ["PARENT", "STUDENT"].includes(r.actor.role);
    const staff = ["TEACHER", "ASSISTANT"].includes(r.actor.role)
      ? await tx.staffProfile.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            userId: r.actor.id,
            active: true,
            employmentStatus: { not: "LEFT" },
          },
        })
      : null;
    const deputy = !!staff && ["OIBDO", "MMIBDO"].includes(staff.staffType);
    if (!director && !delegated && !personal && !staff) throw new ForbiddenException();
    const homerooms = staff
      ? await tx.schoolClass.findMany({
          where: {
            schoolId: r.actor.schoolId,
            homeroomTeacherId: staff.id,
            active: true,
          },
          select: { id: true },
        })
      : [];
    if (
      !director && !delegated &&
      !personal &&
      (!staff || (!deputy && staff.kind !== "TEACHER" && !homerooms.length))
    )
      throw new ForbiddenException();
    const own = personal
      ? r.actor.role === "STUDENT"
        ? (
            await tx.student.findMany({
              where: { schoolId: r.actor.schoolId, userId: r.actor.id },
              select: { id: true },
            })
          ).map((s) => s.id)
        : (
            await tx.studentGuardian.findMany({
              where: {
                schoolId: r.actor.schoolId,
                cabinetAccess: true,
                guardian: {
                  userId: r.actor.id,
                  active: true,
                  cabinetBlocked: false,
                  deletedAt: null,
                  mergedIntoId: null,
                },
                validFrom: { lte: new Date() },
                OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
              },
              select: { studentId: true },
            })
          ).map((s) => s.studentId)
      : [];
    return {
      director,
      deputy,
      manage: director || deputy || delegated,
      personal,
      staff,
      homerooms: homerooms.map((c) => c.id),
      own,
    };
  }
  async term(
    tx: CommunityTx,
    r: AuthRequest,
    id?: string,
    date?: string,
    write = false,
  ) {
    const t = await tx.term.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        ...(id
          ? { id }
          : {
              startDate: { lte: dateOnly(date || schoolClock().date) },
              endDate: { gte: dateOnly(date || schoolClock().date) },
            }),
      },
      include: {
        academicYear: { select: { id: true, name: true, status: true } },
      },
      orderBy: { startDate: "desc" },
    });
    if (!t) throw new NotFoundException("Chorak topilmadi.");
    if (write) {
      const state = await tx.journalTermState.findUnique({
        where: { termId: t.id },
      });
      if (
        t.academicYear.status !== "ACTIVE" ||
        termLocked(t, state, schoolClock().date)
      )
        fail("Chorak yopilgan. Arxiv o‘zgarmaydi.", 409);
    }
    return t;
  }
  async config(
    tx: CommunityTx,
    r: AuthRequest,
    termId?: string,
    freeze = false,
  ) {
    const old = termId
      ? await tx.disciplineTermPolicy.findFirst({
          where: { termId, schoolId: r.actor.schoolId },
        })
      : null;
    if (old) return old.config as unknown as typeof disciplineDefaults;
    const saved = await tx.disciplineSettings.findUnique({
        where: { schoolId: r.actor.schoolId },
      }),
      config = (saved?.config ||
        disciplineDefaults) as unknown as typeof disciplineDefaults;
    if (freeze && termId) {
      await tx.disciplineTermPolicy.create({
        data: { termId, schoolId: r.actor.schoolId, config: json(config) },
      });
      await this.audit(tx, r, "POLICY_FROZEN", termId, {
        version: saved?.version || 0,
        config,
      });
    }
    return config;
  }
  async visible(tx: CommunityTx, r: AuthRequest, q: D.DisciplineQuery) {
    const a = await this.access(tx, r),
      where: Prisma.StudentPointWhereInput = { schoolId: r.actor.schoolId };
    if (a.personal) where.studentId = { in: a.own };
    else if (!a.manage)
      where.OR = [
        { createdById: r.actor.id },
        { classId: { in: a.homerooms } },
      ];
    if (q.own === "true") where.createdById = r.actor.id;
    if (q.termId) where.termId = q.termId;
    if (q.studentId) where.AND = [{ studentId: q.studentId }];
    if (q.classId) where.classId = q.classId;
    if (q.criterionId) where.criterionId = q.criterionId;
    if (q.status) where.status = q.status;
    return { a, where };
  }
  async meta(r: AuthRequest, q: D.DisciplineQuery) {
    return this.run(
      r,
      async (tx) => {
        const a = await this.access(tx, r),
          sid = r.actor.schoolId,
          today = schoolClock().date;
        const terms = await tx.term.findMany({
          where: { schoolId: sid },
          include: { academicYear: { select: { name: true } } },
          orderBy: { startDate: "desc" },
          take: 100,
        });
        const term =
          terms.find((t) => t.id === q.termId) ||
          terms.find(
            (t) => stamp(t.startDate) <= today && stamp(t.endDate) >= today,
          ) ||
          terms[0];
        const ownLessons =
          !a.personal && !a.manage
            ? await tx.journalLesson.findMany({
                where: {
                  schoolId: sid,
                  teacherId: a.staff!.id,
                  ...(term ? { termId: term.id } : {}),
                  cancelled: false,
                },
                select: { id: true },
                take: 5001,
              })
            : [];
        if (ownLessons.length > 5000) fail("Darslar qamrovi katta.", 413);
        const ownRoster = ownLessons.length
          ? await tx.journalParticipant.findMany({
              where: {
                schoolId: sid,
                lessonId: { in: ownLessons.map((l) => l.id) },
              },
              select: { classId: true, studentId: true },
              take: 50001,
            })
          : [];
        if (ownRoster.length > 50000) fail("Dars ro‘yxati qamrovi katta.", 413);
        const currentPlans =
          !a.personal && !a.manage
            ? await tx.classTeachingPlan.findMany({
                where: {
                  schoolId: sid,
                  teacherId: a.staff!.id,
                  mode: "WHOLE_CLASS",
                  startDate: { lte: dateOnly(today) },
                  endDate: { gt: dateOnly(today) },
                  ...(term
                    ? { schoolClass: { academicYearId: term.academicYearId } }
                    : {}),
                },
                select: { classId: true },
                take: 501,
              })
            : [];
        if (currentPlans.length > 500)
          fail("Biriktirishlar qamrovi katta.", 413);
        const planClasses = currentPlans.map((p) => p.classId);
        const visibleClasses = [
          ...new Set([
            ...a.homerooms,
            ...planClasses,
            ...ownRoster.map((p) => p.classId),
          ]),
        ];
        const classes = await tx.schoolClass.findMany({
          where: {
            schoolId: sid,
            ...(term ? { academicYearId: term.academicYearId } : {}),
            ...(a.personal
              ? { enrollments: { some: { studentId: { in: a.own } } } }
              : a.manage
                ? {}
                : { id: { in: visibleClasses } }),
          },
          select: { id: true, code: true, grade: true },
          orderBy: { code: "asc" },
          take: 501,
        });
        if (classes.length > 500) fail("Sinflar qamrovi katta.", 413);
        const period = term
          ? {
              startDate: { lte: term.endDate },
              endDate: { gt: term.startDate },
            }
          : {};
        const pupils = await tx.student.findMany({
          where: {
            schoolId: sid,
            ...(a.personal
              ? { id: { in: a.own } }
              : a.manage
                ? {
                    enrollments: {
                      some: {
                        classId: { in: classes.map((c) => c.id) },
                        ...period,
                      },
                    },
                  }
                : {
                    OR: [
                      {
                        id: {
                          in: [...new Set(ownRoster.map((p) => p.studentId))],
                        },
                      },
                      {
                        enrollments: {
                          some: { classId: { in: a.homerooms }, ...period },
                        },
                      },
                      {
                        enrollments: {
                          some: {
                            classId: { in: planClasses },
                            startDate: { lte: dateOnly(today) },
                            endDate: { gt: dateOnly(today) },
                          },
                        },
                      },
                    ],
                  }),
          },
          select: {
            ...personSelect,
            studentNo: true,
            status: true,
            enrollments: {
              where: { classId: { in: classes.map((c) => c.id) } },
              select: { classId: true, startDate: true, endDate: true },
            },
          },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          take: 5001,
        });
        if (pupils.length > 5000) fail("O‘quvchilar chegarasi oshdi.", 413);
        const criteria = a.personal
          ? []
          : await tx.studentPointCriterion.findMany({
              where: { schoolId: sid, kind: { in: ["REWARD", "PENALTY"].filter(kind =>
                allowedOperationalPage(r, "points", pointKindPage(kind, true)) ||
                allowedOperationalPage(r, "points", pointKindPage(kind), "create")) } },
              orderBy: { code: "asc" },
              take: 501,
            });
        const used =
          criteria.length && a.director
            ? await tx.studentPoint.groupBy({
                by: ["criterionId"],
                where: { schoolId: sid },
                _count: { _all: true },
              })
            : [];
        const settings = await tx.disciplineSettings.findUnique({
          where: { schoolId: sid },
        });
        const enabled =
          (
            await tx.disciplinePreference.findUnique({
              where: { schoolId_userId: { schoolId: sid, userId: r.actor.id } },
            })
          )?.enabled ?? true;
        return {
          access: {
            director: a.director,
            manage: a.manage,
            personal: a.personal,
            canGive: !a.personal,
            homerooms: a.homerooms,
          },
          today,
          termId: term?.id || "",
          terms: terms.map((t) => ({
            id: t.id,
            name: t.name,
            yearName: t.academicYear.name,
            status: t.status,
          })),
          classes,
          pupils: pupils.map((p) => ({
            id: p.id,
            name: nameOf(p),
            studentNo: p.studentNo,
            status: p.status,
            enrollments: p.enrollments,
          })),
          criteria: criteria.map((c) => ({
            ...c,
            rules: rulesOf(c.rules, c.points),
            used: used.find((u) => u.criterionId === c.id)?._count._all || 0,
          })),
          config: settings?.config || disciplineDefaults,
          termConfig: await this.config(tx, r, term?.id),
          configVersion: settings?.version || 0,
          notifications: enabled,
          smsReady: this.sms.ready(),
        };
      },
      true,
    );
  }
  lessons(r: AuthRequest, q: D.DisciplineLessonQuery) {
    return this.run(
      r,
      async (tx) => {
        const a = await this.access(tx, r);
        if (a.personal) throw new ForbiddenException();
        const age =
          (dateOnly(schoolClock().date).getTime() -
            dateOnly(q.date).getTime()) /
          86400000;
        if (age < 0 || age > 7) fail("Oxirgi 7 kundagi sanani tanlang.");
        const scoped = q.classId
          ? await tx.journalParticipant.findMany({
              where: {
                schoolId: r.actor.schoolId,
                classId: q.classId,
              },
              select: { lessonId: true },
              distinct: ["lessonId"],
              take: 10001,
            })
          : [];
        if (scoped.length > 10000) fail("Darslar qamrovi katta.", 413);
        const items = await tx.journalLesson.findMany({
          where: {
            schoolId: r.actor.schoolId,
            date: dateOnly(q.date),
            cancelled: false,
            ...(!a.manage ? { teacherId: a.staff!.id } : {}),
            ...(q.classId ? { id: { in: scoped.map((x) => x.lessonId) } } : {}),
          },
          select: {
            id: true,
            date: true,
            subjectName: true,
            scopeName: true,
            ordinal: true,
          },
          orderBy: { ordinal: "asc" },
          take: 100,
        });
        return { items };
      },
      true,
    );
  }
  async saveCriterion(
    tx: CommunityTx,
    r: AuthRequest,
    b: D.DisciplineCriterion,
  ) {
    if (r.actor.role !== "DIRECTOR") throw new ForbiddenException();
    if (!b.rules) fail("Mezon qoidalari kerak.");
    const rules = rulesOf(b.rules, b.points);
    if (rules.pointType === "FIXED") rules.maximum = b.points;
    if (rules.maximum < b.points)
      fail("Oraliqning oxiri boshlanishidan kichik.");
    if (b.kind === "PENALTY") rules.noteRequired = true;
    if (rules.severity === "HEAVY") {
      rules.evidenceRequired = true;
      rules.approval = true;
      rules.givers = rules.givers.filter((x) =>
        ["DEPUTY", "DIRECTOR"].includes(x),
      );
      if (!rules.givers.length)
        fail("Og‘ir mezon uchun zavuch yoki direktor tanlang.");
    }
    const old = b.id
      ? await tx.studentPointCriterion.findFirst({
          where: { id: b.id, schoolId: r.actor.schoolId },
        })
      : null;
    if (b.id && !old) throw new NotFoundException();
    if (old && (old.version !== b.version || old.kind !== b.kind))
      fail("Mezon yangilangan yoki turi mos emas.", 409);
    if (
      !old &&
      (await tx.studentPointCriterion.count({
        where: { schoolId: r.actor.schoolId },
      })) >= 500
    )
      fail("500 mezon chegarasi.", 413);
    const data = {
      name: b.name,
      kind: b.kind,
      points: b.points,
      category: b.category,
      active: b.active,
      rules: json(rules),
    };
    const row = old
      ? await tx.studentPointCriterion.update({
          where: { id: old.id, version: b.version },
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.studentPointCriterion.create({
          data: { ...data, schoolId: r.actor.schoolId },
        });
    await this.core.record(
      tx,
      r,
      "POINT_CRITERION_SAVED",
      row.id,
      data,
      old
        ? { name: old.name, points: old.points, rules: old.rules }
        : undefined,
      b.reason,
    );
    return row;
  }
  criterion(r: AuthRequest, b: D.DisciplineCriterion) {
    return this.run(r, (tx) => this.saveCriterion(tx, r, b));
  }
  seed(r: AuthRequest, kind: string) {
    return this.run(r, async (tx) => {
      this.core.admin(r);
      let count = 0;
      for (const x of disciplineStarters.filter((x) => x[0] === kind)) {
        if (
          await tx.studentPointCriterion.findFirst({
            where: { schoolId: r.actor.schoolId, kind, name: x[1] },
          })
        )
          continue;
        await this.saveCriterion(
          tx,
          r,
          Object.assign(new D.DisciplineCriterion(), {
            version: 0,
            kind,
            name: x[1],
            category: x[2],
            points: x[3],
            active: true,
            rules: Object.assign(new D.DisciplineRules(), {
              maximum: x[3],
              severity: x[4],
              source: x[5],
              approval: x[4] === "HEAVY",
              evidenceRequired: x[4] === "HEAVY",
            }),
            reason: "Tayyor mezonlar to‘plami yuklandi.",
          }),
        );
        count++;
      }
      return { count };
    });
  }
  bulk(r: AuthRequest, b: D.DisciplineBulk) {
    return this.run(r, async (tx) => {
      this.core.admin(r);
      const rows = await tx.studentPointCriterion.findMany({
        where: { schoolId: r.actor.schoolId, id: { in: b.ids } },
      });
      if (rows.length !== b.ids.length) throw new NotFoundException();
      let removed = 0,
        archived = 0;
      for (const row of rows) {
        const used = await tx.studentPoint.count({
          where: { schoolId: r.actor.schoolId, criterionId: row.id },
        });
        if (b.action === "DELETE" && !used) {
          await this.audit(
            tx,
            r,
            "CRITERION_DELETED",
            row.id,
            { code: row.code, name: row.name },
            undefined,
            b.reason,
          );
          await tx.studentPointCriterion.delete({ where: { id: row.id } });
          removed++;
        } else {
          await tx.studentPointCriterion.update({
            where: { id: row.id },
            data: { active: false, version: { increment: 1 } },
          });
          await this.core.record(
            tx,
            r,
            "POINT_CRITERION_SAVED",
            row.id,
            { active: false },
            { active: row.active },
            b.reason,
          );
          archived++;
        }
      }
      return { removed, archived };
    });
  }
  settings(r: AuthRequest, b: D.DisciplineConfig) {
    return this.run(r, async (tx) => {
      this.core.admin(r);
      for (const steps of [b.actions, b.awards]) {
        if (
          new Set(steps.map((s) => s.key)).size !== steps.length ||
          new Set(steps.map((s) => s.threshold)).size !== steps.length
        )
          fail("Kalit va chegaralar takrorlanmasin.");
      }
      const old = await tx.disciplineSettings.findUnique({
        where: { schoolId: r.actor.schoolId },
      });
      if ((old?.version || 0) !== b.version) fail("Sozlama yangilangan.", 409);
      const config = {
        actions: [...b.actions].sort((a, b) => a.threshold - b.threshold),
        awards: [...b.awards].sort((a, b) => a.threshold - b.threshold),
      };
      const row = await tx.disciplineSettings.upsert({
        where: { schoolId: r.actor.schoolId },
        create: {
          schoolId: r.actor.schoolId,
          config: json(config),
          version: 1,
        },
        update: { config: json(config), version: { increment: 1 } },
      });
      await this.audit(
        tx,
        r,
        "SETTINGS_CHANGED",
        r.actor.schoolId,
        { config, version: row.version },
        old?.config,
        b.reason,
      );
      return { version: row.version };
    });
  }
  async sync(
    tx: CommunityTx,
    r: AuthRequest,
    studentId: string,
    termId: string,
    classId: string,
  ) {
    const policy = await this.config(tx, r, termId, true),
      sums = await tx.studentPoint.groupBy({
        by: ["kind"],
        where: {
          schoolId: r.actor.schoolId,
          studentId,
          termId,
          status: { in: ["APPROVED", "REVIEW"] },
          voidedAt: null,
        },
        _sum: { points: true },
      });
    for (const [kind, steps, total] of [
      [
        "ACTION",
        policy.actions,
        sums.find((s) => s.kind === "PENALTY")?._sum.points || 0,
      ],
      [
        "AWARD",
        policy.awards,
        sums.find((s) => s.kind === "REWARD")?._sum.points || 0,
      ],
    ] as const) {
      for (const step of steps) {
        const key = kind + ":" + step.key,
          where = {
            schoolId_termId_studentId_key: {
              schoolId: r.actor.schoolId,
              termId,
              studentId,
              key,
            },
          },
          old = await tx.disciplineTask.findUnique({ where });
        if (total < step.threshold && !old) continue;
        const status =
          total < step.threshold
            ? "REVOKED"
            : old && old.status !== "REVOKED"
              ? old.status
              : "OPEN";
        if (old?.status === status) continue;
        const row = await tx.disciplineTask.upsert({
          where,
          create: {
            schoolId: r.actor.schoolId,
            studentId,
            termId,
            classId,
            key,
            kind,
            threshold: step.threshold,
            title: step.name + (step.reward ? " · " + step.reward : ""),
            dueAt:
              kind === "ACTION" ? new Date(Date.now() + 7 * 86400000) : null,
            status,
          },
          update: { status, version: { increment: 1 } },
        });
        await this.audit(
          tx,
          r,
          "THRESHOLD_CHANGED",
          row.id,
          { studentId, termId, kind, status, total, threshold: step.threshold },
          old ? { status: old.status } : undefined,
        );
        if (kind === "ACTION" && status === "OPEN")
          await this.taskNotice(tx, r, row, total);
      }
    }
  }
  async taskNotice(
    tx: CommunityTx,
    r: AuthRequest,
    task: { id: string; classId: string; studentId: string; title: string },
    total: number,
  ) {
    if (
      await tx.communication.findUnique({
        where: {
          schoolId_requestKey: {
            schoolId: r.actor.schoolId,
            requestKey: task.id,
          },
        },
      })
    )
      return;
    const cl = await tx.schoolClass.findFirst({
        where: { id: task.classId, schoolId: r.actor.schoolId },
        select: { code: true, homeroomTeacherId: true },
      }),
      pupil = await tx.student.findFirst({
        where: { id: task.studentId, schoolId: r.actor.schoolId },
        select: personSelect,
      });
    if (!cl || !pupil) return;
    const staff = await tx.staffProfile.findMany({
      where: {
        schoolId: r.actor.schoolId,
        active: true,
        OR: [
          { staffType: { in: ["OIBDO", "MMIBDO"] } },
          ...(cl.homeroomTeacherId ? [{ id: cl.homeroomTeacherId }] : []),
        ],
      },
      select: { id: true, userId: true },
    });
    const guardians = await tx.studentGuardian.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: task.studentId,
        notifications: true,
        validFrom: { lte: new Date() },
        OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
        guardian: {
          active: true,
          cabinetBlocked: false,
          deletedAt: null,
          mergedIntoId: null,
        },
      },
      select: { guardian: { select: { id: true, userId: true } } },
    });
    const message = await tx.communication.create({
      data: {
        schoolId: r.actor.schoolId,
        requestKey: task.id,
        kind: "MESSAGE",
        channel: "PLATFORM",
        status: "PUBLISHED",
        title: "Intizom chorasi · " + task.title.slice(0, 160),
        body:
          nameOf(pupil) +
          " (" +
          cl.code +
          ") " +
          total +
          " jarima ball to‘pladi. " +
          task.title +
          ". Vazifa: Jarima ball › Sinflar bo‘yicha.",
        audience: { type: "SELECTED", ids: [task.studentId] },
        publishAt: new Date(),
        createdById: r.actor.id,
      },
    });
    await this.core.record(tx, r, "COMMUNICATION_CREATED", message.id, {
      purpose: "DISCIPLINE_THRESHOLD",
      taskId: task.id,
    });
    for (const p of [
      ...staff.map((x) => ({ ...x, kind: "STAFF" })),
      ...guardians.map((x) => ({ ...x.guardian, kind: "GUARDIAN" })),
    ]) {
      if (!p.userId) continue;
      if (
        p.kind === "GUARDIAN" &&
        (
          await tx.disciplinePreference.findUnique({
            where: {
              schoolId_userId: { schoolId: r.actor.schoolId, userId: p.userId },
            },
          })
        )?.enabled === false
      )
        continue;
      await tx.communicationRecipient.upsert({
        where: {
          communicationId_recipientKey: {
            communicationId: message.id,
            recipientKey: p.kind + ":" + p.id,
          },
        },
        create: {
          schoolId: r.actor.schoolId,
          communicationId: message.id,
          recipientKey: p.kind + ":" + p.id,
          profileKind: p.kind,
          profileId: p.id,
          userId: p.userId,
          studentIds: [task.studentId],
        },
        update: {},
      });
    }
  }
  async notice(tx: CommunityTx, r: AuthRequest, row: StudentPoint) {
    const rule = rulesOf(row.snapshot, row.points);
    if (!rule.notify) return;
    const guardians = await tx.studentGuardian.findMany({
      where: {
        schoolId: r.actor.schoolId,
        studentId: row.studentId,
        notifications: true,
        validFrom: { lte: new Date() },
        OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
        guardian: {
          active: true,
          cabinetBlocked: false,
          deletedAt: null,
          mergedIntoId: null,
        },
      },
      select: { guardian: { select: { id: true, userId: true, phone: true } } },
    });
    const pupil = await tx.student.findUnique({
      where: { id: row.studentId },
      select: { userId: true },
    });
    for (const userId of [
      ...new Set(
        [...guardians.map((g) => g.guardian.userId), pupil?.userId].filter(
          (x): x is string => !!x,
        ),
      ),
    ]) {
      const pref = await tx.disciplinePreference.findUnique({
        where: { schoolId_userId: { schoolId: r.actor.schoolId, userId } },
      });
      if (pref?.enabled === false) continue;
      const parent = guardians.find(
        (g) => g.guardian.userId === userId,
      )?.guardian;
      const existing = await tx.disciplineNotice.findUnique({
        where: { pointId_userId: { pointId: row.id, userId } },
      });
      if (!existing) {
        let state = "PLATFORM",
          phoneHash: string | null = null;
        if (parent) {
          const phone = disciplinePhone(parent.phone);
          state = this.sms.ready() ? "NO_PHONE" : "NOT_CONFIGURED";
          if (this.sms.ready() && phone) {
            const month = schoolClock().date.slice(0, 7),
              units = Math.ceil(disciplineSmsText(row).length / 67),
              budget = await tx.smsBudget.findUnique({
                where: {
                  schoolId_month: { schoolId: r.actor.schoolId, month },
                },
              });
            state = "NO_BUDGET";
            if (budget && budget.reserved + units <= budget.limit) {
              await tx.smsBudget.update({
                where: {
                  schoolId_month: { schoolId: r.actor.schoolId, month },
                },
                data: {
                  reserved: { increment: units },
                  version: { increment: 1 },
                },
              });
              await this.core.record(
                tx,
                r,
                "SMS_BUDGET_CHANGED",
                r.actor.schoolId + ":" + month,
                {
                  purpose: "STUDENT_DISCIPLINE",
                  reserved: budget.reserved + units,
                  pointId: row.id,
                },
              );
              state = "QUEUED";
              phoneHash = digest("discipline-phone:" + phone);
            }
          }
        }
        const notice = await tx.disciplineNotice.create({
          data: {
            schoolId: r.actor.schoolId,
            pointId: row.id,
            userId,
            state,
            phoneHash,
            createdAt: new Date(),
            actorId: r.actor.id,
            securityVersion: r.actor.securityVersion,
          },
        });
        await this.audit(tx, r, "NOTICE_CREATED", notice.id, {
          pointId: row.id,
          state,
        });
      }
      const key = {
        schoolId_requestKey: { schoolId: r.actor.schoolId, requestKey: row.id },
      };
      let communication = await tx.communication.findUnique({ where: key });
      if (!communication) {
        communication = await tx.communication.create({
          data: {
            schoolId: r.actor.schoolId,
            requestKey: row.id,
            kind: "MESSAGE",
            channel: "PLATFORM",
            title:
              (row.kind === "REWARD" ? "Rag‘bat" : "Intizom") +
              " · " +
              row.criterionName.slice(0, 180),
            body:
              (row.kind === "REWARD" ? "+" : "−") +
              row.points +
              " ball. " +
              row.note +
              " · Batafsil: kabinetdagi Intizom bo‘limi.",
            audience: { type: "SELECTED", ids: [row.studentId] },
            status: "PUBLISHED",
            publishAt: new Date(),
            createdById: r.actor.id,
          },
        });
        await this.core.record(
          tx,
          r,
          "COMMUNICATION_CREATED",
          communication.id,
          { purpose: "DISCIPLINE", pointId: row.id },
        );
      }
      const guardian = guardians.find(
        (g) => g.guardian.userId === userId,
      )?.guardian;
      await tx.communicationRecipient.upsert({
        where: {
          communicationId_recipientKey: {
            communicationId: communication.id,
            recipientKey: userId,
          },
        },
        create: {
          schoolId: r.actor.schoolId,
          communicationId: communication.id,
          recipientKey: userId,
          profileKind: guardian ? "GUARDIAN" : "STUDENT",
          profileId: guardian ? guardian.id : row.studentId,
          userId,
          studentIds: [row.studentId],
        },
        update: {},
      });
    }
  }
  async giveIn(tx: CommunityTx, r: AuthRequest, b: D.DisciplineGive) {
    if (operationalGrant(r, "points")?.pagePermissions != null) {
      const criterion = await tx.studentPointCriterion.findFirst({
        where: { id: b.criterionId, schoolId: r.actor.schoolId },
        select: { kind: true },
      });
      if (!criterion || !allowedOperationalPage(r, "points", pointKindPage(criterion.kind), "create"))
        throw new NotFoundException();
    }
    const a = await this.access(tx, r);
    if (a.personal) throw new ForbiddenException();
    const hash = auditHash(b),
      old = await tx.studentPoint.findMany({
        where: {
          schoolId: r.actor.schoolId,
          requestHash: hash,
          createdById: r.actor.id,
        },
      });
    if (old.length === b.studentIds.length)
      return { ids: old.map((x) => x.id), count: old.length };
    if (
      await tx.studentPoint.findFirst({
        where: { schoolId: r.actor.schoolId, requestKey: b.requestKey },
      })
    )
      fail("Takroriy so‘rov mazmuni o‘zgargan.", 409);
    const today = schoolClock().date,
      delta =
        (dateOnly(today).getTime() - dateOnly(b.date).getTime()) / 86400000;
    if (delta < 0 || delta > 7)
      fail("Faqat oxirgi 7 kun ichida ball beriladi.");
    const term = await this.term(tx, r, undefined, b.date, true),
      c = await tx.studentPointCriterion.findFirst({
        where: { id: b.criterionId, schoolId: r.actor.schoolId, active: true },
      });
    if (!c) throw new NotFoundException();
    const rule = rulesOf(c.rules, c.points),
      points = b.points ?? c.points;
    if (
      points < c.points ||
      points > rule.maximum ||
      (rule.pointType === "FIXED" && points !== c.points)
    )
      fail("Ball mezon chegarasiga mos emas.");
    if ((c.kind === "PENALTY" || rule.noteRequired) && b.note.trim().length < 3)
      fail("Izoh majburiy (kamida 3 belgi).");
    if ((rule.severity === "HEAVY" || rule.evidenceRequired) && !b.evidenceId)
      fail("Dalil fayli majburiy.");
    if (
      b.evidenceId &&
      !(await tx.disciplineEvidence.findFirst({
        where: {
          id: b.evidenceId,
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          createdAt: { gte: new Date(Date.now() - 86400000) },
        },
      }))
    )
      throw new NotFoundException();
    const cl = await tx.schoolClass.findFirst({
      where: {
        id: b.classId,
        schoolId: r.actor.schoolId,
        academicYearId: term.academicYearId,
        active: true,
      },
    });
    if (!cl || !rule.grades.includes(cl.grade))
      fail("Mezon ushbu sinf bosqichiga tegishli emas.");
    const homeroom =
      a.homerooms.includes(cl.id) && rule.givers.includes("HOMEROOM");
    const permitted =
      a.director ||
      (a.deputy && rule.givers.includes("DEPUTY")) ||
      (!a.manage && (homeroom || rule.givers.includes("TEACHER")));
    if (
      !permitted ||
      (rule.severity === "HEAVY" && !a.manage) ||
      (rule.severity === "MEDIUM" && !a.manage && !homeroom)
    )
      throw new ForbiddenException();
    let lesson = b.lessonId
      ? await tx.journalLesson.findFirst({
          where: {
            id: b.lessonId,
            schoolId: r.actor.schoolId,
            cancelled: false,
            termId: term.id,
            date: dateOnly(b.date),
          },
        })
      : null;
    if (b.lessonId && !lesson) throw new NotFoundException();
    if (!a.manage && !homeroom) {
      if (!lesson || lesson.teacherId !== a.staff!.id)
        throw new ForbiddenException();
      const source = (
        await this.core.journal.sources(tx, r, lesson.scopeId, lesson.termId)
      ).find((s) => s.id === lesson!.sourceId);
      if (
        !source ||
        !(await this.core.journal.assignment(
          tx,
          r,
          source,
          lesson.date,
          a.staff!.id,
        ))
      )
        throw new ForbiddenException();
    }
    if (lesson) {
      const n = await tx.journalParticipant.count({
        where: {
          schoolId: r.actor.schoolId,
          lessonId: lesson.id,
          studentId: { in: b.studentIds },
          classId: cl.id,
        },
      });
      if (n !== b.studentIds.length) throw new NotFoundException();
    }
    const members = await tx.classEnrollment.findMany({
      where: {
        schoolId: r.actor.schoolId,
        classId: cl.id,
        studentId: { in: b.studentIds },
        startDate: { lte: dateOnly(b.date) },
        endDate: { gt: dateOnly(b.date) },
        student: { status: { in: ["ACTIVE", "PROBATION", "PAUSED"] } },
      },
      select: { studentId: true },
    });
    if (new Set(members.map((m) => m.studentId)).size !== b.studentIds.length)
      throw new NotFoundException();
    const ids: string[] = [];
    for (const studentId of b.studentIds) {
      const where = {
        schoolId: r.actor.schoolId,
        studentId,
        criterionId: c.id,
        voidedAt: null,
      };
      const daily = await tx.studentPoint.count({
        where: { ...where, eventDate: dateOnly(b.date) },
      });
      if (daily && !b.duplicateConfirmed)
        fail(
          "DUPLICATE: Bugun shu mezon bo‘yicha yozuv bor. Davom etishni tasdiqlang.",
          409,
        );
      if (rule.daily && daily >= rule.daily)
        fail("Mezonning kunlik chegarasi tugagan.", 409);
      if (
        rule.monthly &&
        (await tx.studentPoint.count({
          where: {
            ...where,
            eventDate: {
              gte: dateOnly(b.date.slice(0, 7) + "-01"),
              lt: new Date(
                Date.UTC(
                  Number(b.date.slice(0, 4)),
                  Number(b.date.slice(5, 7)),
                  1,
                ),
              ),
            },
          },
        })) >= rule.monthly
      )
        fail("Mezonning oylik chegarasi tugagan.", 409);
      const pending = rule.approval || rule.severity === "HEAVY";
      const row = await tx.studentPoint.create({
        data: {
          schoolId: r.actor.schoolId,
          requestKey: ids.length ? randomUUID() : b.requestKey,
          requestHash: hash,
          studentId,
          criterionId: c.id,
          kind: c.kind,
          criterionName: c.name,
          points,
          note: b.note,
          createdById: r.actor.id,
          lessonId: lesson?.id,
          termId: term.id,
          classId: cl.id,
          eventDate: dateOnly(b.date),
          status: pending ? "PENDING" : "APPROVED",
          approvedAt: pending ? null : new Date(),
          snapshot: json({
            ...rule,
            category: c.category,
            code: c.code,
            minimum: c.points,
          }),
          evidenceId: b.evidenceId,
        },
      });
      await this.audit(tx, r, "POINT_CREATED", row.id, {
        studentId,
        criterionId: c.id,
        points,
        status: row.status,
        termId: term.id,
      });
      ids.push(row.id);
      if (!pending) await this.notice(tx, r, row);
      await this.sync(tx, r, studentId, term.id, cl.id);
    }
    return { ids, count: ids.length };
  }
  give(r: AuthRequest, b: D.DisciplineGive) {
    return this.run(r, (tx) => this.giveIn(tx, r, b));
  }
  async listIn(tx: CommunityTx, r: AuthRequest, q: D.DisciplineQuery) {
    const { a, where } = await this.visible(tx, r, q),
      term = await this.term(tx, r, q.termId);
    where.termId = term.id;
    if (operationalGrant(r, "points")?.pagePermissions != null)
      where.kind = { in: ["REWARD", "PENALTY"].filter(kind =>
        allowedOperationalPage(r, "points", pointKindPage(kind))) };
    const all = await tx.studentPoint.findMany({
      where,
      orderBy: [{ eventDate: "desc" }, { createdAt: "desc" }],
      take: 10001,
    });
    if (all.length > 10000)
      fail("Hisobot chegarasi. Filtrni toraytiring.", 413);
    const people = await tx.student.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: [...new Set(all.map((x) => x.studentId))] },
        },
        select: { ...personSelect, studentNo: true },
      }),
      classes = await tx.schoolClass.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: {
            in: [
              ...new Set(
                all.map((x) => x.classId).filter((x): x is string => !!x),
              ),
            ],
          },
        },
        select: { id: true, code: true },
      }),
      actors = await tx.user.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: [...new Set(all.map((x) => x.createdById))] },
        },
        select: { id: true, name: true },
      }),
      lessons = await tx.journalLesson.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: {
            in: all.map((x) => x.lessonId).filter((x): x is string => !!x),
          },
        },
        select: { id: true, subjectName: true, ordinal: true },
      });
    const mapped = all.map(
      ({ requestKey, requestHash, snapshot, evidenceId, appeal, ...x }) => ({
        ...x,
        category: (snapshot as any)?.category || "",
        studentName: nameOf(people.find((p) => p.id === x.studentId)!),
        studentNo: people.find((p) => p.id === x.studentId)!.studentNo,
        classCode: classes.find((c) => c.id === x.classId)?.code || "—",
        teacherName: actors.find((p) => p.id === x.createdById)?.name || "—",
        lesson: lessons.find((l) => l.id === x.lessonId) || null,
        hasEvidence: !!evidenceId,
        appeal: appeal as any,
        appealUntil: x.approvedAt
          ? new Date(x.approvedAt.getTime() + 3 * 86400000).toISOString()
          : null,
        canAppeal:
          a.personal &&
          x.kind === "PENALTY" &&
          x.status === "APPROVED" &&
          !appeal &&
          !x.voidedAt &&
          !!x.approvedAt &&
          Date.now() <= x.approvedAt.getTime() + 3 * 86400000,
        canManage: a.manage,
        canEdit:
          !a.personal &&
          !x.voidedAt &&
          (a.manage ||
            (x.createdById === r.actor.id && x.status === "PENDING")),
      }),
    );
    const filtered = mapped.filter(
      (x) =>
        (!q.q ||
          [x.studentName, x.studentNo, x.criterionName, x.code]
            .join(" ")
            .toLocaleLowerCase()
            .includes(q.q.toLocaleLowerCase())) &&
        (!q.category || x.category === q.category),
    );
    const counted = filtered.filter(
        (x) => !x.voidedAt && ["APPROVED", "REVIEW"].includes(x.status),
      ),
      reward = counted
        .filter((x) => x.kind === "REWARD")
        .reduce((n, x) => n + x.points, 0),
      penalty = counted
        .filter((x) => x.kind === "PENALTY")
        .reduce((n, x) => n + x.points, 0);
    const records = filtered.filter(
      (x) => q.kind === "ALL" || x.kind === q.kind,
    );
    const balances = [...new Set(filtered.map((x) => x.studentId))]
      .map((id) => {
        const rows = counted.filter((x) => x.studentId === id),
          p = filtered.find((x) => x.studentId === id)!;
        const reward = rows
            .filter((x) => x.kind === "REWARD")
            .reduce((n, x) => n + x.points, 0),
          penalty = rows
            .filter((x) => x.kind === "PENALTY")
            .reduce((n, x) => n + x.points, 0);
        return {
          id,
          name: p.studentName,
          studentNo: p.studentNo,
          classId: p.classId,
          classCode: p.classCode,
          reward,
          penalty,
          net: reward - penalty,
        };
      })
      .sort(
        (a, b) =>
          b.net - a.net ||
          a.penalty - b.penalty ||
          a.name.localeCompare(b.name),
      );
    const monthRows = counted.filter(
      (x) =>
        x.eventDate &&
        stamp(x.eventDate).slice(0, 7) === schoolClock().date.slice(0, 7),
    );
    const monthBalances = balances
      .map((p) => {
        const rows = monthRows.filter((x) => x.studentId === p.id),
          reward = rows
            .filter((x) => x.kind === "REWARD")
            .reduce((n, x) => n + x.points, 0),
          penalty = rows
            .filter((x) => x.kind === "PENALTY")
            .reduce((n, x) => n + x.points, 0);
        return { ...p, reward, penalty, net: reward - penalty };
      })
      .filter((p) => monthRows.some((x) => x.studentId === p.id))
      .sort(
        (a, b) =>
          b.net - a.net ||
          a.penalty - b.penalty ||
          a.name.localeCompare(b.name),
      );
    const monthWinners = monthBalances.filter(
      (p, i, all) => all.findIndex((x) => x.classId === p.classId) === i,
    );
    const tasks = await tx.disciplineTask.findMany({
      where: {
        schoolId: r.actor.schoolId,
        termId: term.id,
        ...(a.personal
          ? { studentId: { in: a.own } }
          : a.manage
            ? {}
            : { classId: { in: a.homerooms } }),
        ...(q.classId ? { classId: q.classId } : {}),
        ...(q.studentId ? { studentId: q.studentId } : {}),
      },
      orderBy: [{ kind: "asc" }, { threshold: "desc" }],
      take: 2001,
    });
    if (tasks.length > 2000) fail("Vazifalar chegarasi.", 413);
    const yearSums = await tx.studentPoint.groupBy({
      by: ["kind"],
      where: {
        ...where,
        termId: {
          in: (
            await tx.term.findMany({
              where: {
                schoolId: r.actor.schoolId,
                academicYearId: term.academicYearId,
              },
              select: { id: true },
            })
          ).map((t) => t.id),
        },
        status: { in: ["APPROVED", "REVIEW"] },
        voidedAt: null,
      },
      _sum: { points: true },
    });
    return {
      items: records.slice((q.page - 1) * 25, q.page * 25),
      total: records.length,
      page: q.page,
      pages: Math.ceil(records.length / 25),
      summary: {
        records: records.length,
        reward,
        penalty,
        net: reward - penalty,
        pending: records.filter((x) => x.status === "PENDING").length,
        appeals: records.filter((x) => x.status === "REVIEW").length,
        annual:
          (yearSums.find((s) => s.kind === "REWARD")?._sum.points || 0) -
          (yearSums.find((s) => s.kind === "PENALTY")?._sum.points || 0),
      },
      balances,
      tasks,
      config: await this.config(tx, r, term.id),
      term: { id: term.id, name: term.name, yearName: term.academicYear.name },
      personal: a.personal,
      monthWinners: a.personal ? [] : monthWinners,
      allRecords: records,
    };
  }
  list(r: AuthRequest, q: D.DisciplineQuery) {
    return this.run(
      r,
      async (tx) => {
        const { allRecords, ...result } = await this.listIn(tx, r, q);
        return result;
      },
      true,
    );
  }
  async record(tx: CommunityTx, r: AuthRequest, id: string) {
    const { where } = await this.visible(tx, r, new D.DisciplineQuery());
    const row = await tx.studentPoint.findFirst({
      where: { AND: [where, { id }] },
    });
    if (!row || !allowedOperationalPage(r, "points", pointKindPage(row.kind), operationalAction(r)))
      throw new NotFoundException();
    return row;
  }
  change(r: AuthRequest, id: string, b: D.DisciplineChange) {
    return this.run(r, async (tx) => {
      const a = await this.access(tx, r),
        row = await this.record(tx, r, id);
      if (a.personal) throw new ForbiddenException();
      if (row.version !== b.version || row.voidedAt)
        fail("Yozuv yangilangan.", 409);
      if (!row.termId || !row.classId)
        fail("Tarixiy yozuvni tahrirlab bo‘lmaydi.");
      await this.term(tx, r, row.termId, undefined, true);
      if (
        !a.manage &&
        (row.createdById !== r.actor.id ||
          row.status !== "PENDING" ||
          !["EDIT", "VOID"].includes(b.action))
      )
        throw new ForbiddenException();
      if (
        (b.action === "APPROVE" && row.status !== "PENDING") ||
        (["KEEP", "CHANGE", "CANCEL"].includes(b.action) &&
          row.status !== "REVIEW")
      )
        fail("Holat mos emas.", 409);
      const rule = rulesOf(row.snapshot, row.points),
        nextPoints = b.points ?? row.points;
      if (
        ["EDIT", "CHANGE"].includes(b.action) &&
        (nextPoints < ((row.snapshot as any)?.minimum || row.points) ||
          nextPoints > rule.maximum)
      )
        fail("Ball saqlangan mezonga mos emas.");
      const before = {
        status: row.status,
        points: row.points,
        note: row.note,
        appeal: row.appeal,
      };
      const data: Prisma.StudentPointUpdateInput = {
        version: { increment: 1 },
      };
      if (["VOID", "CANCEL"].includes(b.action)) {
        data.status = "VOID";
        data.voidedAt = new Date();
        data.voidReason = b.reason;
      } else if (b.action === "EDIT") {
        data.note = b.note ?? row.note;
        data.points = nextPoints;
        if (
          (row.kind === "PENALTY" || rule.noteRequired) &&
          (data.note as string).trim().length < 3
        )
          fail("Izoh majburiy.");
      } else {
        data.status = "APPROVED";
        if (b.action === "APPROVE") data.approvedAt = new Date();
        if (b.action === "CHANGE") data.points = nextPoints;
      }
      if (["KEEP", "CHANGE", "CANCEL"].includes(b.action))
        data.appeal = json({
          ...(row.appeal as any),
          decision: b.action,
          decisionReason: b.reason,
          decidedAt: new Date().toISOString(),
          decidedBy: r.actor.name,
        });
      const saved = await tx.studentPoint.update({
        where: { id, version: b.version },
        data,
      });
      await this.audit(
        tx,
        r,
        "POINT_" + b.action,
        id,
        {
          status: saved.status,
          points: saved.points,
          note: saved.note,
          appeal: saved.appeal,
        },
        before,
        b.reason,
      );
      if (saved.status === "APPROVED") await this.notice(tx, r, saved);
      await this.sync(tx, r, row.studentId, row.termId, row.classId);
      return { id, version: saved.version };
    });
  }
  appeal(r: AuthRequest, id: string, b: D.DisciplineAppeal) {
    return this.run(r, async (tx) => {
      const a = await this.access(tx, r),
        row = await this.record(tx, r, id);
      if (!a.personal) throw new ForbiddenException();
      if (
        row.version !== b.version ||
        row.kind !== "PENALTY" ||
        row.status !== "APPROVED" ||
        row.voidedAt ||
        row.appeal ||
        !row.approvedAt ||
        Date.now() > row.approvedAt.getTime() + 3 * 86400000
      )
        fail("E’tiroz muddati yoki holati mos emas.", 409);
      if (!row.termId || !row.classId) fail("Yozuv davri topilmadi.");
      await this.term(tx, r, row.termId, undefined, true);
      if (b.evidenceId) {
        const document = await tx.disciplineEvidence.findFirst({
          where: {
            id: b.evidenceId,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
          },
          select: { id: true },
        });
        const receipt = await tx.auditEvent.findFirst({
          where: {
            entityId: b.evidenceId,
            actorId: r.actor.id,
            action: "DISCIPLINE_APPEAL_DOCUMENT_UPLOADED",
            after: { path: ["pointId"], equals: id },
          },
          select: { id: true },
        });
        if (!document || !receipt) throw new NotFoundException();
      }
      await tx.studentPoint.update({
        where: { id, version: b.version },
        data: {
          status: "REVIEW",
          appeal: json({
            body: b.reason,
            at: new Date().toISOString(),
            actor: r.actor.name,
            ...(b.evidenceId ? { documentId: b.evidenceId } : {}),
          }),
          version: { increment: 1 },
        },
      });
      await this.audit(tx, r, "APPEAL_CREATED", id, { body: b.reason });
      await this.sync(tx, r, row.studentId, row.termId, row.classId);
      return { id };
    });
  }
  async appealDocument(
    r: AuthRequest,
    id: string,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    const check = async (tx: CommunityTx) => {
      const a = await this.access(tx, r),
        row = await this.record(tx, r, id);
      if (!a.personal || r.actor.role !== "PARENT")
        throw new ForbiddenException();
      if (
        row.kind !== "PENALTY" ||
        row.status !== "APPROVED" ||
        row.voidedAt ||
        row.appeal ||
        !row.approvedAt ||
        Date.now() > row.approvedAt.getTime() + 3 * 86400000
      )
        fail("E’tiroz muddati yoki holati mos emas.", 409);
      if (!row.termId) throw new ForbiddenException();
      await this.term(tx, r, row.termId, undefined, true);
      return row;
    };
    await this.run(r, check, true).catch((e) => {
      file?.buffer.fill(0);
      throw e;
    });
    const clean = await sanitizeExcuseDocument(r.actor.id, file);
    try {
      return await this.run(r, async (tx) => {
        await check(tx);
        if (
          (await tx.disciplineEvidence.count({
            where: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              createdAt: { gte: new Date(Date.now() - 86400000) },
            },
          })) >= 30
        )
          fail("Kunlik fayl chegarasi.", 429);
        const document = await tx.disciplineEvidence.create({
          data: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            document: encrypt(clean.bytes.toString("base64")),
            mime: clean.mime,
          },
        });
        await this.audit(tx, r, "APPEAL_DOCUMENT_UPLOADED", document.id, {
          pointId: id,
          mime: clean.mime,
        });
        return { id: document.id };
      });
    } finally {
      clean.bytes.fill(0);
    }
  }
  appealDocumentFile(r: AuthRequest, id: string) {
    return this.run(
      r,
      async (tx) => {
        const a = await this.access(tx, r),
          row = await this.record(tx, r, id);
        if (
          !a.personal &&
          !a.manage &&
          !a.homerooms.includes(row.classId ?? "")
        )
          throw new ForbiddenException();
        const documentId = (row.appeal as any)?.documentId;
        if (typeof documentId !== "string") throw new NotFoundException();
        const document = await tx.disciplineEvidence.findFirst({
          where: { schoolId: r.actor.schoolId, id: documentId },
        });
        if (!document) throw new NotFoundException();
        await this.audit(tx, r, "APPEAL_DOCUMENT_DOWNLOADED", id, {});
        return {
          bytes: Buffer.from(decrypt(document.document), "base64"),
          mime: document.mime,
        };
      },
      true,
    );
  }
  async taskIn(
    tx: CommunityTx,
    r: AuthRequest,
    id: string,
    b: D.DisciplineTaskChange,
  ) {
    const a = await this.access(tx, r),
      row = await tx.disciplineTask.findFirst({
        where: { id, schoolId: r.actor.schoolId },
      });
    if (!row) throw new NotFoundException();
    if (!a.manage && !a.homerooms.includes(row.classId))
      throw new ForbiddenException();
    await this.term(tx, r, row.termId);
    if (row.version !== b.version || row.status === "REVOKED")
      fail("Vazifa yangilangan.", 409);
    const policy = await this.config(tx, r, row.termId),
      step = (row.kind === "ACTION" ? policy.actions : policy.awards).find(
        (s) => row.key === row.kind + ":" + s.key,
      );
    if (!step) fail("Saqlangan chegara topilmadi.");
    if (row.kind === "AWARD") {
      if (
        (b.status === "PROPOSED" && row.status !== "OPEN") ||
        (b.status === "APPROVED" &&
          (!a.director || row.status !== "PROPOSED")) ||
        (b.status === "GIVEN" && (!a.manage || row.status !== "APPROVED")) ||
        b.status === "DONE"
      )
        throw new ForbiddenException();
    } else if (
      row.status !== "OPEN" ||
      b.status !== "DONE" ||
      (step.director && !a.director)
    )
      throw new ForbiddenException();
    const changed = await tx.disciplineTask.update({
      where: { id, version: b.version },
      data: { status: b.status, reason: b.reason, version: { increment: 1 } },
    });
    await this.audit(
      tx,
      r,
      "TASK_CHANGED",
      id,
      { status: b.status },
      { status: row.status },
      b.reason,
    );
    return changed;
  }
  returnDirectorTask(
    r: AuthRequest,
    id: string,
    b: { version: number; reason: string },
  ) {
    return this.run(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.director) throw new ForbiddenException();
      const row = await tx.disciplineTask.findFirst({
        where: { id, schoolId: r.actor.schoolId },
      });
      if (!row) throw new NotFoundException();
      await this.term(tx, r, row.termId);
      if (
        row.version !== b.version ||
        !(
          (row.kind === "AWARD" && row.status === "PROPOSED") ||
          (row.kind === "ACTION" && row.status === "OPEN")
        )
      )
        fail("So‘rov yangilangan.", 409);
      const status = row.kind === "AWARD" ? "OPEN" : "REJECTED";
      const changed = await tx.disciplineTask.update({
        where: { id, version: b.version },
        data: { status, reason: b.reason, version: { increment: 1 } },
      });
      await this.audit(
        tx,
        r,
        "TASK_RETURNED",
        id,
        { status },
        { status: row.status },
        b.reason,
      );
      return { id: changed.id, version: changed.version };
    });
  }
  task(r: AuthRequest, id: string, b: D.DisciplineTaskChange) {
    return this.run(r, (tx) => this.taskIn(tx, r, id, b));
  }
  taskBatch(r: AuthRequest, b: D.DisciplineTaskBatch) {
    return this.run(r, async (tx) => {
      if (new Set(b.items.map((x) => x.id)).size !== b.items.length)
        fail("Takroriy vazifa.");
      for (const item of b.items)
        await this.taskIn(tx, r, item.id, {
          version: item.version,
          status: b.status,
          reason: b.reason,
        });
      return { count: b.items.length };
    });
  }
  async evidence(
    r: AuthRequest,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.run(
      r,
      async (tx) => {
        const a = await this.access(tx, r);
        if (a.personal) throw new ForbiddenException();
      },
      true,
    ).catch((error) => {
      file?.buffer.fill(0);
      throw error;
    });
    const clean = await sanitizeExcuseDocument(r.actor.id, file);
    try {
      return await this.run(r, async (tx) => {
        const a = await this.access(tx, r);
        if (a.personal) throw new ForbiddenException();
        if (
          (await tx.disciplineEvidence.count({
            where: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              createdAt: { gte: new Date(Date.now() - 86400000) },
            },
          })) >= 30
        )
          fail("Kunlik fayl chegarasi.", 429);
        const row = await tx.disciplineEvidence.create({
          data: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            document: encrypt(clean.bytes.toString("base64")),
            mime: clean.mime,
          },
        });
        await this.audit(tx, r, "EVIDENCE_UPLOADED", row.id, {
          mime: row.mime,
        });
        return { id: row.id, mime: row.mime };
      });
    } finally {
      clean.bytes.fill(0);
    }
  }
  document(r: AuthRequest, id: string) {
    return this.run(
      r,
      async (tx) => {
        const row = await this.record(tx, r, id);
        if (!row.evidenceId) throw new NotFoundException();
        const doc = await tx.disciplineEvidence.findFirst({
          where: { id: row.evidenceId, schoolId: r.actor.schoolId },
        });
        if (!doc) throw new NotFoundException();
        await this.audit(tx, r, "EVIDENCE_DOWNLOADED", id, {});
        return {
          bytes: Buffer.from(decrypt(doc.document), "base64"),
          mime: doc.mime,
        };
      },
      true,
    );
  }
  preference(r: AuthRequest, b: D.DisciplinePreferenceBody) {
    return this.run(r, async (tx) => {
      const a = await this.access(tx, r);
      if (!a.personal) throw new ForbiddenException();
      await tx.disciplinePreference.upsert({
        where: {
          schoolId_userId: { schoolId: r.actor.schoolId, userId: r.actor.id },
        },
        create: {
          schoolId: r.actor.schoolId,
          userId: r.actor.id,
          enabled: b.enabled,
        },
        update: { enabled: b.enabled },
      });
      await this.audit(tx, r, "PREFERENCE_CHANGED", r.actor.id, {
        enabled: b.enabled,
      });
      return { enabled: b.enabled };
    });
  }
}
