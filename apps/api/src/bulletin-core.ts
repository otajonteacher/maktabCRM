import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { JournalService } from "./journal";
import { Database } from "./database";
import { ReportsService } from "./reports";
import { SmsProvider } from "./sms-provider";
import { AuthRequest } from "./security";
import { audit } from "./audit";
import { canonical, digest } from "./crypto";
import { CommunityError, nameOf } from "./community-core";
import { dateOnly, schoolToday } from "./student-rules";
import {
  BulletinAccess,
  BulletinRecipient,
  BulletinTx,
  baseSettings,
} from "./bulletin-types";
import { BulletinSelector } from "./bulletin-dto";
import { bulletinAccess, requireSender } from "./bulletin-access";
import { cap, phone } from "./bulletin-policy";
@Injectable()
export class BulletinCore {
  constructor(
    readonly journal: JournalService,
    readonly db: Database,
    readonly reports: ReportsService,
    readonly sms: SmsProvider,
  ) {}
  error(message: string, status = 400): never {
    throw new CommunityError(message, status);
  }
  async context(tx: BulletinTx, r: AuthRequest) {
    await tx.$queryRaw`SELECT set_config('app.bulletin_actor',${r.actor.id},true),set_config('app.bulletin_school',${r.actor.schoolId},true),set_config('app.bulletin_session',${r.sessionId ?? ""},true)`;
  }
  run<T>(
    r: AuthRequest,
    fn: (tx: BulletinTx, a: BulletinAccess) => Promise<T>,
    write = false,
    otherUsers?: string[],
  ) {
    return this.journal.transaction(
      r,
      async (tx) => {
        await this.context(tx, r);
        return fn(tx, await bulletinAccess(tx, r));
      },
      !write,
      otherUsers,
    );
  }
  record(
    tx: BulletinTx,
    r: AuthRequest,
    action: string,
    id: string,
    after: unknown,
    reason?: string,
  ) {
    return audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action: "BULLETIN_" + action,
      entityId: id,
      after: JSON.parse(JSON.stringify(after)),
      ...(reason ? { reason } : {}),
    });
  }
  settings(tx: BulletinTx, sid: string) {
    return tx.bulletinSettings.findUnique({ where: { schoolId: sid } }).then(
      (s) =>
        s ?? {
          schoolId: sid,
          ...baseSettings,
          smsUnitPrice: new Prisma.Decimal(0),
          activatedAt: new Date(0),
        },
    );
  }
  async choices(tx: BulletinTx, r: AuthRequest, a: BulletinAccess) {
    requireSender(a);
    const sid = r.actor.schoolId,
      day = dateOnly(schoolToday());
    const classes = await tx.schoolClass.findMany({
      where: {
        schoolId: sid,
        active: true,
        academicYear: { status: "ACTIVE" },
        ...(a.mode === "TEACHER" ? { id: { in: a.classIds } } : {}),
      },
      select: { id: true, code: true, grade: true },
      orderBy: [{ grade: "asc" }, { code: "asc" }],
      take: 1001,
    });
    cap(classes, 1000);
    const groups = await tx.teachingGroup.findMany({
      where: {
        schoolId: sid,
        active: true,
        deletedAt: null,
        startDate: { lte: day },
        endDate: { gt: day },
        ...(a.mode === "TEACHER" ? { id: { in: a.groupIds } } : {}),
      },
      select: {
        id: true,
        name: true,
        scheme: { select: { mode: true, subject: { select: { name: true } } } },
      },
      orderBy: { name: "asc" },
      take: 1001,
    });
    cap(groups, 1000);
    return {
      classes,
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name + " · " + g.scheme.subject.name,
        mode: g.scheme.mode,
      })),
    };
  }
  async resolve(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    s: BulletinSelector,
    category: string,
    onlyStudents?: string[],
  ): Promise<BulletinRecipient[]> {
    requireSender(a, category);
    if (category === "FINANCE" && s.profileKind !== "GUARDIAN")
      throw new ForbiddenException();
    if (s.smart === "DEBT" && category !== "FINANCE")
      this.error("Qarzdorlar filtri uchun Moliya toifasini tanlang.");
    if (
      (a.mode === "ACCOUNTANT" && s.profileKind !== "GUARDIAN") ||
      (a.mode === "TEACHER" && s.profileKind !== "GUARDIAN")
    )
      throw new ForbiddenException();
    if (s.profileKind === "ALL" && s.ids.length)
      this.error("Bitta odam uchun qabul qiluvchi turini tanlang.");
    const sid = r.actor.schoolId,
      day = dateOnly(schoolToday()),
      now = new Date(),
      choices = await this.choices(tx, r, a);
    if (
      s.classIds.some((id) => !choices.classes.some((c) => c.id === id)) ||
      s.groupIds.some((id) => !choices.groups.some((g) => g.id === id))
    )
      throw new NotFoundException();
    let allowed =
      onlyStudents ?? (a.mode === "TEACHER" ? [...a.studentIds] : undefined);
    const classes = choices.classes.filter(
      (c) =>
        (!s.classIds.length || s.classIds.includes(c.id)) &&
        (!s.grade || c.grade === s.grade) &&
        (!s.stage ||
          (s.stage === "PRIMARY"
            ? c.grade <= 4
            : s.stage === "MIDDLE"
              ? c.grade >= 5 && c.grade <= 9
              : c.grade >= 10)),
    );
    if (s.classIds.length || s.grade || s.stage) {
      const rows = await tx.classEnrollment.findMany({
        where: {
          schoolId: sid,
          classId: { in: classes.map((c) => c.id) },
          startDate: { lte: day },
          endDate: { gt: day },
        },
        select: { studentId: true },
        take: 10001,
      });
      cap(rows);
      allowed = rows
        .map((p) => p.studentId)
        .filter((id) => !allowed || allowed.includes(id));
    }
    if (s.groupIds.length) {
      const rows = await tx.groupMember.findMany({
        where: {
          schoolId: sid,
          groupId: { in: s.groupIds },
          startDate: { lte: day },
          endDate: { gt: day },
          enrollment: { startDate: { lte: day }, endDate: { gt: day } },
        },
        select: { studentId: true },
        take: 10001,
      });
      cap(rows);
      allowed = rows
        .map((p) => p.studentId)
        .filter((id) => !allowed || allowed.includes(id));
    }
    const people = await tx.student.findMany({
      where: {
        schoolId: sid,
        status: { in: ["ACTIVE", "PROBATION", "PAUSED"] },
        enrollments: {
          some: {
            startDate: { lte: day },
            endDate: { gt: day },
            schoolClass: { active: true },
          },
        },
        ...(allowed ? { id: { in: allowed } } : {}),
        ...(s.ids.length && s.profileKind === "STUDENT"
          ? { id: { in: s.ids } }
          : {}),
      },
      select: {
        id: true,
        lastName: true,
        firstName: true,
        middleName: true,
        userId: true,
        user: { select: { active: true } },
        enrollments: {
          where: { startDate: { lte: day }, endDate: { gt: day } },
          select: { schoolClass: { select: { code: true } } },
        },
      },
      take: 10001,
    });
    cap(people);
    let selected = people;
    const balances = new Map<string, string>();
    if (category === "FINANCE" || s.smart === "DEBT") {
      if (!a.finance) throw new ForbiddenException();
      const sums = await tx.financeOperation.groupBy({
        by: ["studentId"],
        where: {
          schoolId: sid,
          studentId: { in: people.map((p) => p.id) },
          paidAt: { lte: day },
        },
        _sum: { debtDelta: true },
      });
      for (const row of sums)
        balances.set(
          row.studentId,
          Prisma.Decimal.max(0, row._sum.debtDelta ?? 0).toFixed(2),
        );
      if (s.smart === "DEBT")
        selected = selected.filter((p) =>
          new Prisma.Decimal(balances.get(p.id) ?? 0).gt(0),
        );
    }
    if (s.smart && s.smart !== "DEBT") {
      const access = {
          academic: true,
          academicExport: true,
          finance: false,
          financeExport: false,
          staffId: a.mode === "TEACHER" ? a.staffId : null,
          studentIds: selected.map((p) => p.id),
          detailIds: true,
        },
        q = { section: "grades" as const, page: 1 },
        c = await this.reports.context(tx, r, access, q);
      const attendance = await this.reports.attendance(
          tx,
          r,
          q,
          access,
          c,
          true,
        ),
        bad = new Set(
          attendance.tables[0].rows
            .filter(
              (p) =>
                Number(p.absent) >= 3 ||
                Number(p.late) >= 3 ||
                (s.smart === "RISK" && p.rate !== null && Number(p.rate) < 90),
            )
            .map((p) => String(p.id)),
        );
      if (s.smart === "RISK") {
        const grades = await this.reports.grades(tx, r, q, access, c, true);
        for (const g of grades.tables[0].rows) {
          const value =
            g.finalState === "Yakunlangan"
              ? g.final
              : g.readiness === "Yetarli"
                ? g.average
                : null;
          if (value !== null && Number(value) < 55)
            bad.add(String(g.studentId));
        }
      }
      selected = selected.filter((p) => bad.has(p.id));
    }
    const result = new Map<string, BulletinRecipient>(),
      make = (
        kind: string,
        id: string,
        name: string,
        userId: string | null,
        contact: string,
        studentIds: string[],
        studentNames: string[],
        classNames: string[],
      ) => {
        const key = kind + ":" + id,
          old = result.get(key);
        if (old) {
          old.studentIds = [...new Set([...old.studentIds, ...studentIds])];
          old.studentNames = [
            ...new Set([...old.studentNames, ...studentNames]),
          ];
          old.classes = [...new Set([...old.classes, ...classNames])];
          old.debt = old.studentIds
            .reduce(
              (sum, id) => sum.add(balances.get(id) ?? 0),
              new Prisma.Decimal(0),
            )
            .toFixed(2);
          return;
        }
        result.set(key, {
          key,
          profileKind: kind,
          profileId: id,
          name,
          userId,
          phone: phone(contact),
          studentIds,
          studentNames,
          classes: classNames,
          debt: studentIds
            .reduce(
              (sum, id) => sum.add(balances.get(id) ?? 0),
              new Prisma.Decimal(0),
            )
            .toFixed(2),
          platformHidden: false,
          renderedBody: "",
          availableAt: now,
          suppressedReason: null,
          segmentUnits: 0,
        });
      };
    if (["ALL", "STUDENT"].includes(s.profileKind))
      for (const p of selected)
        make(
          "STUDENT",
          p.id,
          nameOf(p),
          p.user?.active ? p.userId : null,
          "",
          [p.id],
          [nameOf(p)],
          p.enrollments.map((e) => e.schoolClass.code),
        );
    if (["ALL", "GUARDIAN"].includes(s.profileKind)) {
      const links = await tx.studentGuardian.findMany({
        where: {
          schoolId: sid,
          studentId: { in: selected.map((p) => p.id) },
          notifications: true, cabinetAccess: true,
          ...(category === "FINANCE" ? { financialAccess: true } : {}),
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
          guardian: {
            active: true,
            cabinetBlocked: false,
            deletedAt: null,
            mergedIntoId: null,
            ...(s.ids.length && s.profileKind === "GUARDIAN"
              ? { id: { in: s.ids } }
              : {}),
          },
        },
        select: {
          studentId: true,
          guardian: {
            select: {
              id: true,
              lastName: true,
              firstName: true,
              middleName: true,
              userId: true,
              phone: true,
              secondaryPhone: true,
              notifyAttendance: true,
              notifyGrades: true,
              notifyAnnouncements: true,
              user: { select: { active: true } },
            },
          },
        },
        take: 20001,
      });
      cap(links, 20000);
      for (const link of links) {
        const p = selected.find((p) => p.id === link.studentId)!,
          g = link.guardian;
        if (
          category !== "FINANCE" &&
          category !== "URGENT" &&
          !(category === "ATTENDANCE"
            ? g.notifyAttendance
            : category === "GRADES"
              ? g.notifyGrades
              : g.notifyAnnouncements)
        )
          continue;
        make(
          "GUARDIAN",
          g.id,
          nameOf(g),
          g.user?.active ? g.userId : null,
          g.phone,
          [p.id],
          [nameOf(p)],
          p.enrollments.map((e) => e.schoolClass.code),
        );
      }
    }
    if (["ALL", "STAFF"].includes(s.profileKind)) {
      if (a.mode === "TEACHER" || a.mode === "ACCOUNTANT")
        throw new ForbiddenException();
      const staff = await tx.staffProfile.findMany({
        where: {
          schoolId: sid,
          active: true,
          employmentStatus: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
          startDate: { lte: day },
          OR: [{ endDate: null }, { endDate: { gte: day } }],
          ...(s.ids.length ? { id: { in: s.ids } } : {}),
        },
        select: {
          id: true,
          lastName: true,
          firstName: true,
          middleName: true,
          userId: true,
          phone: true,
          user: { select: { active: true } },
        },
        take: 10001,
      });
      cap(staff);
      for (const p of staff)
        make(
          "STAFF",
          p.id,
          nameOf(p),
          p.user?.active ? p.userId : null,
          p.phone,
          [],
          [nameOf(p)],
          [],
        );
    }
    const rows = [...result.values()].sort((x, y) =>
      x.key.localeCompare(y.key),
    );
    const phones = [...new Set(rows.map((p) => p.phone).filter(Boolean))];
    if (phones.length) {
      const identities = await tx.$queryRaw<
        { phone: string; identity: string }[]
      >(
        Prisma.sql`SELECT regexp_replace(g.phone,'[^0-9]','','g') AS phone,COALESCE(g."userId"::text,'GUARDIAN:'||g.id::text) AS identity FROM "Guardian" g WHERE g."schoolId"=${sid} AND g.active AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND regexp_replace(g.phone,'[^0-9]','','g') IN (${Prisma.join(phones)}) UNION ALL SELECT regexp_replace(p.phone,'[^0-9]','','g'),COALESCE(p."userId"::text,'STAFF:'||p.id::text) FROM "StaffProfile" p WHERE p."schoolId"=${sid} AND p.active AND regexp_replace(p.phone,'[^0-9]','','g') IN (${Prisma.join(phones)})`,
      );
      for (const row of rows)
        if (
          new Set(
            identities
              .filter((p) => p.phone === row.phone)
              .map((p) => p.identity),
          ).size > 1
        )
          row.phone = "";
    }
    cap(rows);
    if (
      s.ids.length &&
      s.ids.some((id) => !rows.some((p) => p.profileId === id))
    )
      throw new NotFoundException();
    return rows;
  }
  forStudent(r: AuthRequest, id: string, category: string) {
    return this.run(r, async (tx, a) => {
      requireSender(a, category);
      if (a.mode === "TEACHER" && !a.studentIds.includes(id))
        throw new NotFoundException();
      const pupil = await tx.student.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          id,
          status: { in: ["ACTIVE", "PROBATION", "PAUSED"] },
        },
        select: {
          id: true,
          lastName: true,
          firstName: true,
          middleName: true,
          enrollments: {
            where: {
              startDate: { lte: dateOnly(schoolToday()) },
              endDate: { gt: dateOnly(schoolToday()) },
            },
            select: { classId: true },
          },
        },
      });
      if (!pupil) throw new NotFoundException();
      const selector = Object.assign(new BulletinSelector(), {
          profileKind: "GUARDIAN",
          classIds: pupil.enrollments.map((e) => e.classId),
        }),
        rows = await this.resolve(tx, r, a, selector, category, [id]);
      if (!rows.length)
        this.error("Xabar uchun amaldagi ota-ona bog‘lanishi yo‘q.");
      selector.ids = rows.map((p) => p.profileId);
      return {
        category,
        title:
          category === "FINANCE"
            ? "To‘lov eslatmasi"
            : category === "ATTENDANCE"
              ? "Davomat haqida xabar"
              : "Maktabdan xabar",
        body:
          category === "FINANCE"
            ? nameOf(pupil) +
              " uchun to‘lov holatini shaxsiy kabinetda tekshiring."
            : nameOf(pupil) + " haqida xabar. Tafsilotlarni kiriting.",
        selector,
      };
    });
  }
  signature(v: unknown) {
    return digest("bulletin:" + canonical(v));
  }
}
