import { pageAllowed } from "./operational-page-permissions";
import {GrantShape} from "./security-catalog";
import {permissionDenied} from "./employee-permission-policy";
import {employeeGrant} from "./delegated-access";
import {securityAccess} from './security-policy';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { Database } from "./database";
import { JournalService } from "./journal";
import { ReportsService, ReportError } from "./reports";
import { FinanceDesk } from "./finance-desk";
import { FinanceDeskRead } from "./finance-desk-read";
import { DisciplineSuggestions } from "./discipline-suggestions";
import { AttendanceService } from "./attendance";
import { AuthRequest } from "./security";
import { canonical, decrypt, digest, encrypt } from "./crypto";
import { audit } from "./audit";
import { dateOnly, schoolToday } from "./student-rules";
import {
  StudioQuery,
  StudioExport,
  StudioRecalculate,
} from "./report-studio-dto";
import {
  StudioAccess,
  StudioBuild,
  StudioContext,
  StudioData,
  StudioSection,
  StudioTx,
  studioTabs,
  studioTitles,
  studioSubtitles,
} from "./report-studio-types";
import { cap, ids, iso, months } from "./report-studio-utils";
import { studentReport } from "./report-studio-students";
import { attendanceReport } from "./report-studio-attendance";
import { gradeReport } from "./report-studio-grades";
import { lessonReport } from "./report-studio-lessons";
import { financeReport } from "./report-studio-finance";
import * as artifacts from "./report-studio-artifacts";

@Injectable()
export class ReportStudio implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(
    readonly db: Database,
    readonly journal: JournalService,
    readonly core: ReportsService,
    readonly finance: FinanceDesk,
    readonly attendance: AttendanceService,
    readonly financeRead: FinanceDeskRead,
    readonly suggestions: DisciplineSuggestions,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), 5000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await artifacts.processJobs(this);
    } catch {
      /* No sensitive job contents in ordinary logs. */
    } finally {
      this.running = false;
    }
  }
  async metadata(tx: StudioTx, r: AuthRequest) {
    await tx.$queryRaw`SELECT set_config('app.report_actor',${r.actor.id},true),set_config('app.report_session',${r.sessionId},true)`;
  }
  run<T>(
    r: AuthRequest,
    work: (tx: StudioTx) => Promise<T>,
    otherUserIds?: string[],
  ) {
    return this.journal.transaction(
      r,
      async (tx) => {
        await this.metadata(tx, r);
        return work(tx);
      },
      true,
      otherUserIds,
    );
  }
  record(
    tx: StudioTx,
    r: AuthRequest,
    action: string,
    id: string,
    after: Prisma.InputJsonValue,
    reason?: string,
  ) {
    return audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action,
      entityId: id,
      after,
      ...(reason ? { reason } : {}),
    });
  }
  async access(tx: StudioTx, r: AuthRequest, q: StudioQuery): Promise<StudioAccess> {
    const access = await this.domainAccess(tx,r,q);
    return this.applyEmployeeRestrictions(access,r.permissions);
  }

  private applyEmployeeRestrictions(access: StudioAccess, grants?: GrantShape[]) {
    const reportGrant = grants?.find(g => g.module === "reports");
    const denied = (module:string) => permissionDenied(grants,module);
    for (const section of Object.keys(access.tabs) as StudioSection[]) {
      if (!pageAllowed(reportGrant, section) || denied(section==="lessons"?"grades":section)) delete access.tabs[section];
    }
    if (denied("parents") && access.tabs.students) access.tabs.students = access.tabs.students.filter(tab=>tab!=="parents");
    if (denied("exams") && access.tabs.grades) access.tabs.grades = access.tabs.grades.filter(tab=>tab!=="exams");
    if (denied("finance") || grants?.some(grant => grant.module === "finance" && grant.financePermissions != null)) {
      delete access.tabs.finance;
      access.finance = false;
      access.financeExport = false;
    }
    return access;
  }
  private async domainAccess(
    tx: StudioTx,
    r: AuthRequest,
    q: StudioQuery,
  ): Promise<StudioAccess> {
    const sid = r.actor.schoolId,
      today = dateOnly(schoolToday()),
      all = Object.fromEntries(
        Object.entries(studioTabs).map(([section, tabs]) => [
          section,
          tabs.map((t) => t[0]),
        ]),
      ) as StudioAccess["tabs"];
    const base: StudioAccess = {
      academic: false,
      academicExport: false,
      finance: false,
      financeExport: false,
      staffId: null,
      mode: "ACADEMIC",
      walletIds: [],
      homeIds: [],
      tabs: {},
      scopeHash: "",
      detailIds: true,
    };
    const delegated=await employeeGrant(tx,r,'reports');
    if(delegated?.scope==='ALL'){
      const financial=r.permissions?.find(g=>g.module==='finance'),canFinance=!!financial?.read&&['ALL','FINANCE'].includes(financial.scope);
      return {...base,mode:'ACADEMIC',academic:true,academicExport:delegated.export,finance:canFinance,financeExport:canFinance&&!!financial?.export&&delegated.export,tabs:{students:all.students,attendance:all.attendance,grades:all.grades,lessons:all.lessons,...(canFinance?{finance:all.finance}: {})}};
    }
    if (r.actor.role === "DIRECTOR")
      return {
        ...base,
        mode: "MANAGER",
        academic: true,
        academicExport: true,
        finance: true,
        financeExport: true,
        tabs: all,
      };
    if (r.actor.role === "ACCOUNTANT")
      return {
        ...base,
        mode: "MANAGER",
        finance: true,
        financeExport: true,
        tabs: { finance: all.finance },
      };
    if (["PARENT", "STUDENT"].includes(r.actor.role)) {
      const pupils =
        r.actor.role === "STUDENT"
          ? await tx.student.findMany({
              where: {
                schoolId: sid,
                userId: r.actor.id,
                status: { in: ["ACTIVE", "PROBATION", "PAUSED"] },
              },
              select: { id: true },
              take: 2,
            })
          : await tx.student.findMany({
              where: {
                schoolId: sid,
                status: { in: ["ACTIVE", "PROBATION", "PAUSED"] },
                guardians: {
                  some: {
                    cabinetAccess:true,
                    schoolId: sid,
                    validFrom: { lte: new Date() },
                    OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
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
              select: { id: true },
              take: 101,
            });
      cap(pupils, 100);
      if (!pupils.length) throw new ForbiddenException();
      if (q.studentId && !pupils.some((p) => p.id === q.studentId))
        throw new NotFoundException();
      const studentIds = q.studentId ? [q.studentId] : pupils.map((p) => p.id),
        enrollments = await tx.classEnrollment.findMany({
          where: { schoolId: sid, studentId: { in: studentIds } },
          select: { classId: true },
          take: 1001,
        });
      cap(enrollments, 1000);
      return {
        ...base,
        academic: true,
        academicExport: true,
        mode: "PERSONAL",
        studentIds,
        classIds: [...new Set(enrollments.map((e) => e.classId))],
        tabs: { grades: ["card"] },
      };
    }
    const p = await tx.staffProfile.findFirst({
      where: {
        schoolId: sid,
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
        homeroomClasses: {
          where: {
            active: true,
            ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}),
          },
          select: { id: true },
        },
      },
    });
    if (p?.staffType === "CASHIER") {
      const desk = await this.finance.access(tx, r);
      if (desk.mode !== "CASHIER") throw new ForbiddenException();
      return {
        ...base,
        mode: "CASHIER",
        finance: true,
        financeExport: true,
        walletIds: desk.walletIds,
        tabs: { finance: ["income"] },
      };
    }
    if (r.actor.role === "ASSISTANT") {
      const j = await this.journal.access(tx, r);
      return {
        ...base,
        academic: true,
        academicExport: j.export,
        mode: "ACADEMIC",
        tabs: {
          students:
            p && ["OIBDO", "MMIBDO"].includes(p.staffType)
              ? all.students
              : all.students?.filter((tab) => tab !== "parents"),
          attendance: all.attendance,
          grades: all.grades,
          lessons: all.lessons,
        },
      };
    }
    if (r.actor.role === "TEACHER" && p?.kind === "TEACHER") {
      const homeIds = p.homeroomClasses.map((cl) => cl.id),
        section = q.section === "overview" ? "grades" : q.section;
      // The teacher cabinet explicitly asks for owned teaching, even when
      // the same teacher also manages a homeroom. The actor's staff ID is
      // resolved above; a caller cannot supply another teacher's scope.
      const home = !q.teachingOnly && (
        section === "students" ||
        section === "attendance" ||
        (section === "grades" &&
          homeIds.length > 0 &&
          (!q.classId || homeIds.includes(q.classId))));
      if (home && !homeIds.length) throw new ForbiddenException();
      return {
        ...base,
        academic: true,
        academicExport: true,
        mode: home ? "HOMEROOM" : "TEACHER",
        teacherProfileId: p.id,
        staffId: home ? null : p.id,
        classIds: home ? homeIds : undefined,
        homeIds,
        tabs: {
          ...(homeIds.length && !q.teachingOnly
            ? { students: all.students, attendance: all.attendance }
            : {}),
          ...(q.teachingOnly ? {attendance: all.attendance} : {}),
          grades: all.grades,
          lessons: ["completion"],
        },
      };
    }
    throw new ForbiddenException();
  }
  async prepare(tx: StudioTx, r: AuthRequest, input: StudioQuery, authorizationContext:AuthRequest=r) {
    const q = Object.assign(new StudioQuery(), input),
      a = await this.access(tx, r, q);
    await tx.$queryRaw`SELECT set_config('app.security_actor',${authorizationContext.actor.id},true),set_config('app.security_school',${authorizationContext.actor.schoolId},true),set_config('app.security_session',${authorizationContext.sessionId??''},true)`;
    const security=await securityAccess(tx,r.actor),reportGrant=security.grants.find(g=>g.module==='reports'),financeGrant=security.grants.find(g=>g.module==='finance');
    this.applyEmployeeRestrictions(a,security.grants);
    a.academic=a.academic&&!!reportGrant?.read;a.academicExport=a.academicExport&&!!reportGrant?.export;a.finance=a.finance&&!!financeGrant?.read;a.financeExport=a.finance&&a.financeExport&&!!financeGrant?.export&&!!reportGrant?.export;
    if(!a.finance)delete a.tabs.finance;if(!a.academic)for(const key of Object.keys(a.tabs))if(key!=='finance')delete (a.tabs as any)[key];
    const section =
      q.section === "overview"
        ? (Object.keys(a.tabs)[0] as StudioSection)
        : (q.section as StudioSection);
    if (!a.tabs[section]) throw new ForbiddenException();
    if (!pageAllowed(reportGrant, section, "export")) {
      if (section === "finance") a.financeExport = false;
      else a.academicExport = false;
    }
    q.section = section;
    const tabs = studioTabs[section];
    if (q.tab && !tabs.some((t) => t[0] === q.tab))
      throw new ReportError("Tab tanlangan sahifaga tegishli emas.", 400);
    q.tab = q.tab ?? a.tabs[section]![0];
    if (!a.tabs[section]!.includes(q.tab)) throw new ForbiddenException();
    const source = section==="lessons" ? "grades" : section;
    const linked = q.tab==="parents" ? "parents" : q.tab==="exams" ? "exams" : null;
    if (permissionDenied(security.grants,source,"export") || linked && permissionDenied(security.grants,linked,"export")) {
      if (section==="finance") a.financeExport = false;
      else a.academicExport = false;
    }
    if (q.grade) {
      const classes = await tx.schoolClass.findMany({
        where: {
          schoolId: r.actor.schoolId,
          grade: q.grade,
          ...(a.classIds ? { id: { in: a.classIds } } : {}),
        },
        select: { id: true },
        take: 1001,
      });
      cap(classes, 1000);
      a.classIds = classes.map((cl) => cl.id);
    }
    const c = await this.core.context(tx, r, a, q);
    if (a.classIds)
      c.groups = c.groups.filter((g) =>
        g.classIds.some((id) => a.classIds!.includes(id)),
      );
    if (a.studentIds) {
      const members = await tx.groupMember.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId: { in: a.studentIds },
          startDate: { lte: dateOnly(c.to) },
          endDate: { gt: dateOnly(c.from) },
        },
        select: { groupId: true },
        take: 10001,
      });
      cap(members);
      c.groups = c.groups.filter((g) =>
        members.some((m) => m.groupId === g.id),
      );
    }
    if (a.classIds || a.staffId) {
      const courses = await tx.$queryRaw<
        { subjectId: string; teacherId: string | null }[]
      >(
        Prisma.sql`${this.core.courses(r, { ...q, subjectId: undefined, teacherId: undefined, groupId: undefined }, a, c)} SELECT DISTINCT "subjectId","teacherId" FROM permitted_courses LIMIT 10001`,
      );
      cap(courses);
      // Saved classes are checked through participants instead of trusting a title.
      const savedScoped = a.staffId
        ? await tx.journalLesson.findMany({
            where: {
              schoolId: r.actor.schoolId,
              academicYearId: c.year.id,
              teacherId: a.staffId,
            },
            select: { subjectId: true, teacherId: true },
            take: 10001,
          })
        : await tx.$queryRaw<{ subjectId: string; teacherId: string }[]>(
            Prisma.sql`SELECT DISTINCT l."subjectId",l."teacherId" FROM "JournalLesson" l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=l."schoolId" WHERE l."schoolId"=${r.actor.schoolId} AND l."academicYearId"=${c.year.id}::uuid AND p."classId" IN (${ids(a.classIds ?? [])}) LIMIT 10001`,
          );
      cap(savedScoped);
      const subjectIds = [...courses, ...savedScoped].map((p) => p.subjectId),
        teacherIds = [...courses, ...savedScoped].flatMap((p) =>
          p.teacherId ? [p.teacherId] : [],
        );
      c.subjects = c.subjects.filter((s) => subjectIds.includes(s.id));
      c.teachers = c.teachers.filter((t) => teacherIds.includes(t.id));
    }
    for (const [value, list] of [
      [q.subjectId, c.subjects],
      [q.groupId, c.groups],
      [q.teacherId, c.teachers],
    ] as const)
      if (value && !list.some((item) => item.id === value))
        throw new NotFoundException();
    if (q.studentId) {
      if (section === "finance") {
        if (
          !(await tx.student.count({
            where: { id: q.studentId, schoolId: r.actor.schoolId },
          }))
        )
          throw new NotFoundException();
        if (
          a.mode === "CASHIER" &&
          !(await tx.financeOperation.count({
            where: {
              schoolId: r.actor.schoolId,
              studentId: q.studentId,
              walletId: { in: a.walletIds },
            },
          }))
        )
          throw new NotFoundException();
      } else {
        const people = await this.core.population(tx, r, q, a, c);
        if (!people.some((p) => p.id === q.studentId))
          throw new NotFoundException();
      }
      a.studentIds = [q.studentId];
    }
    if (q.walletId) {
      if (
        section !== "finance" ||
        !(await tx.financeWallet.count({
          where: {
            schoolId: r.actor.schoolId,
            id: q.walletId,
            ...(a.mode === "CASHIER"
              ? { AND: [{ id: { in: a.walletIds } }] }
              : {}),
          },
        }))
      )
        throw new NotFoundException();
      if (a.mode === "CASHIER" && !a.walletIds.includes(q.walletId))
        throw new NotFoundException();
    }
    if (q.examId) {
      if (
        section !== "grades" ||
        !(await tx.exam.count({
          where: {
            id: q.examId,
            schoolId: r.actor.schoolId,
            academicYearId: c.year.id,
            decisions: { some: { kind: "PUBLISHED" } },
            ...(a.staffId
              ? { scopes: { some: { teacherId: a.staffId } } }
              : {}),
            ...(a.classIds || a.studentIds
              ? {
                  participants: {
                    some: {
                      ...(a.classIds ? { classId: { in: a.classIds } } : {}),
                      ...(a.studentIds
                        ? { studentId: { in: a.studentIds } }
                        : {}),
                    },
                  },
                }
              : {}),
          },
        }))
      )
        throw new NotFoundException();
    }
    a.scopeHash = digest(
      "report-scope:" +
        canonical({
          actor: r.actor.id,
          version: r.actor.securityVersion,
          mode: a.mode,
          staffId: a.staffId,
          classes: a.classIds ?? null,
          pupils: a.studentIds ?? null,
          wallets: [...a.walletIds].sort(),
          home: a.homeIds,
          export: [a.academicExport, a.financeExport],
          tabs: a.tabs,
          catalog: {
            classes: c.classes.map((x) => x.id),
            groups: c.groups.map((x) => x.id),
            subjects: c.subjects.map((x) => x.id),
            teachers: c.teachers.map((x) => x.id),
          },
        }),
    );
    return { tx, r, q, a, c } satisfies StudioBuild;
  }
  async catalog(r: AuthRequest, q: StudioQuery) {
    return this.run(r, async (tx) => {
      const a = await this.access(tx, r, q),
        probe = {
          ...q,
          section: (q.section === "overview"
            ? Object.keys(a.tabs)[0]
            : q.section) as StudioQuery["section"],
        };
      const base = await this.core.choices(tx, r, a, probe);
      const school = await tx.school.findUniqueOrThrow({
        where: { id: r.actor.schoolId },
        select: { name: true, shortName: true, color: true },
      });
      if (!base.year)
        return {
          ...base,
          school,
          sections: Object.keys(a.tabs).map((id) => ({
            id,
            title: studioTitles[id as StudioSection],
          })),
          tabs: a.tabs,
          pupils: [],
          wallets: [],
          exams: [],
          recipients: [],
          mode: a.mode,
        };
      const b = await this.prepare(
          tx,
          r,
          Object.assign(new StudioQuery(), probe),
        ),
        { c } = b;
      if (probe.section === "grades" && a.teacherProfileId) {
        const own = await this.core.context(
          tx,
          r,
          { ...b.a, staffId: a.teacherProfileId, classIds: undefined },
          { ...b.q, classId: undefined },
        );
        c.classes = [
          ...new Map(
            [...c.classes, ...own.classes].map((cl) => [cl.id, cl]),
          ).values(),
        ];
      }
      const people = b.a.academic
        ? await this.core.population(tx, r, b.q, b.a, c)
        : [];
      cap(people);
      const wallets = b.a.finance
        ? await tx.financeWallet.findMany({
            where: {
              schoolId: r.actor.schoolId,
              ...(a.mode === "CASHIER" ? { id: { in: a.walletIds } } : {}),
            },
            select: { id: true, name: true, kind: true },
            orderBy: { name: "asc" },
            take: 1001,
          })
        : [];
      cap(wallets, 1000);
      const exams = b.a.academic
        ? await tx.exam.findMany({
            where: {
              schoolId: r.actor.schoolId,
              academicYearId: c.year.id,
              decisions: { some: { kind: "PUBLISHED" } },
              participants: {
                some: { studentId: { in: people.map((p) => p.id) } },
              },
              ...(b.a.staffId
                ? { scopes: { some: { teacherId: b.a.staffId } } }
                : {}),
            },
            select: { id: true, name: true, subjectId: true, termId: true },
            orderBy: { startsAt: "desc" },
            take: 1001,
          })
        : [];
      cap(exams, 1000);
      const recipients =
        a.mode === "PERSONAL"
          ? []
          : await tx.user.findMany({
              where: {
                schoolId: r.actor.schoolId,
                active: true,
                role: {
                  in: ["DIRECTOR", "ACCOUNTANT", "ASSISTANT", "TEACHER"],
                },
                id: { not: r.actor.id },
              },
              select: { id: true, name: true, role: true },
              orderBy: { name: "asc" },
              take: 1001,
            });
      cap(recipients, 1000);
      let attendanceAccess: Awaited<
        ReturnType<AttendanceService["access"]>
      > | null = null;
      try {
        attendanceAccess = await this.attendance.access(tx, r);
      } catch (e) {
        if (!(e instanceof ForbiddenException)) throw e;
      }
      return {
        ...c,
        school,
        sections: Object.keys(a.tabs).map((id) => ({
          id,
          title: studioTitles[id as StudioSection],
        })),
        tabs: a.tabs,
        pupils: people.map((p) => ({
          id: p.id,
          name: p.name,
          studentNo: p.studentNo,
          classId: p.classId,
          classCode: p.classCode,
        })),
        wallets,
        exams,
        recipients,
        mode: a.mode,
        financeExport: a.financeExport,
        staffId: b.a.staffId,
        actions: {
          attendanceParent:
            !!attendanceAccess &&
            (attendanceAccess.manage || attendanceAccess.homerooms.length > 0),
          attendanceMissing: !!attendanceAccess?.manage,
          financeDebt: a.finance && a.mode === "MANAGER",
          riskHomeroom:
            !!attendanceAccess &&
            (attendanceAccess.manage || attendanceAccess.homerooms.length > 0),
        },
      };
    });
  }
  async live(b: StudioBuild, compare = true): Promise<StudioData> {
    const { q, a, c } = b,
      section = q.section as StudioSection;
    const detail =
      section === "students"
        ? await studentReport(this.core, b)
        : section === "attendance"
          ? await attendanceReport(
              this.core,
              this.attendance,
              b,
              this.suggestions,
            )
          : section === "grades"
            ? await gradeReport(this.core, b)
            : section === "lessons"
              ? await lessonReport(this.core, b)
              : await financeReport(this.core, b);
    const canExport =
      section === "finance" ? a.financeExport : a.academicExport;
    const report: StudioData = {
      section,
      tab: q.tab!,
      title: studioTitles[section],
      subtitle: studioSubtitles[section],
      tabs: studioTabs[section]
        .filter((t) => a.tabs[section]?.includes(t[0]))
        .map(([id, label]) => ({ id, label })),
      ...detail,
      from: c.from,
      to: c.to,
      asOf: c.asOf,
      generatedAt: new Date().toISOString(),
      filterLabels: c.filterLabels,
      canExport,
      canSave: a.mode !== "PERSONAL",
      page: q.page,
      scopeHash: a.scopeHash,
      comparison: null,
      period: {
        closed: await this.closed(b),
        frozen: false,
        stale: false,
        canRecalculate: ["MANAGER", "ACADEMIC"].includes(a.mode),
      },
    };
    if (compare) {
      const prior = await this.previous(b);
      if (prior) {
        const old = await this.live(prior, false);
        report.comparison = {
          from: old.from,
          to: old.to,
          label: "O‘tgan davr",
        };
        for (const m of report.metrics) {
          const p = old.metrics.find((p) => p.id === m.id);
          if (p?.value === null || p?.value === undefined || m.value === null)
            continue;
          try {
            const now = new Prisma.Decimal(m.value),
              before = new Prisma.Decimal(p.value);
            m.delta = before.isZero()
              ? null
              : now
                  .sub(before)
                  .div(before.abs())
                  .mul(100)
                  .toDecimalPlaces(1)
                  .toNumber();
          } catch {
            /* Text metrics have no numeric comparison. */
          }
        }
      }
    }
    return report;
  }
  async previous(b: StudioBuild) {
    const { tx, r, q, c } = b;
    const prior = Object.assign(new StudioQuery(), q, { page: 1 });
    const term = q.termId ? c.terms.find((t) => t.id === q.termId) : null;
    if (term) {
      const previous = await tx.term.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          endDate: { lt: term.startDate },
          ...(q.compare === "year" ? { order: term.order } : {}),
        },
        include: { academicYear: true },
        orderBy: { endDate: "desc" },
      });
      if (!previous) return null;
      prior.academicYearId = previous.academicYearId;
      prior.termId = previous.id;
      prior.from = iso(previous.startDate);
      prior.to = iso(previous.endDate);
    } else if (q.compare === "year") {
      const year = await tx.academicYear.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          endDate: { lt: c.year.startDate },
        },
        orderBy: { endDate: "desc" },
      });
      if (!year) return null;
      const offset =
          year.startDate.getUTCFullYear() - c.year.startDate.getUTCFullYear(),
        start = dateOnly(c.from),
        end = dateOnly(c.to);
      start.setUTCFullYear(start.getUTCFullYear() + offset);
      end.setUTCFullYear(end.getUTCFullYear() + offset);
      prior.academicYearId = year.id;
      prior.from = iso(start < year.startDate ? year.startDate : start);
      prior.to = iso(end > year.endDate ? year.endDate : end);
      if (prior.from > prior.to) return null;
    } else {
      const wholeYear =
        c.from === iso(c.year.startDate) && c.to === iso(c.year.endDate);
      if (wholeYear) {
        const year = await tx.academicYear.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            endDate: { lt: c.year.startDate },
          },
          orderBy: { endDate: "desc" },
        });
        if (!year) return null;
        prior.academicYearId = year.id;
        prior.from = iso(year.startDate);
        prior.to = iso(year.endDate);
      } else {
        const start = dateOnly(c.from),
          end = dateOnly(c.to),
          length = Math.max(
            1,
            Math.floor((end.getTime() - start.getTime()) / 86400000) + 1,
          );
        const wholeMonths =
          start.getUTCDate() === 1 &&
          new Date(end.getTime() + 86400000).getUTCDate() === 1;
        const monthCount =
          (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
          end.getUTCMonth() -
          start.getUTCMonth() +
          1;
        end.setTime(start.getTime() - 86400000);
        if (wholeMonths) start.setUTCMonth(start.getUTCMonth() - monthCount);
        else start.setTime(start.getTime() - length * 86400000);
        const year =
          start >= c.year.startDate && end <= c.year.endDate
            ? c.year
            : await tx.academicYear.findFirst({
                where: {
                  schoolId: r.actor.schoolId,
                  startDate: { lte: start },
                  endDate: { gte: end },
                },
                orderBy: { startDate: "desc" },
              });
        if (!year) return null;
        prior.academicYearId = year.id;
        prior.from = iso(start);
        prior.to = iso(end);
      }
    }
    if (prior.academicYearId !== c.year.id && q.classId) {
      const old = c.classes.find((cl) => cl.id === q.classId),
        match = old
          ? await tx.schoolClass.findFirst({
              where: {
                schoolId: r.actor.schoolId,
                academicYearId: prior.academicYearId,
                code: old.code,
              },
              select: { id: true },
            })
          : null;
      if (!match) return null;
      prior.classId = match.id;
    }
    if (q.groupId && prior.academicYearId !== c.year.id) return null;
    if (q.examId) {
      const selected = await tx.exam.findFirst({
          where: { id: q.examId, schoolId: r.actor.schoolId },
          select: { subjectId: true, startsAt: true },
        }),
        exam = selected
          ? await tx.exam.findFirst({
              where: {
                schoolId: r.actor.schoolId,
                academicYearId: prior.academicYearId ?? c.year.id,
                subjectId: selected.subjectId,
                startsAt: { lt: selected.startsAt },
                decisions: { some: { kind: "PUBLISHED" } },
              },
              orderBy: { startsAt: "desc" },
              select: { id: true },
            })
          : null;
      if (!exam) return null;
      prior.examId = exam.id;
    }
    try {
      return await this.prepare(tx, r, prior);
    } catch (e) {
      if (e instanceof NotFoundException || e instanceof ForbiddenException)
        return null;
      throw e;
    }
  }
  async closed(b: StudioBuild) {
    const { tx, r, q, c } = b;
    if (q.section === "finance") {
      const ms = months(c.from, c.to),
        periods = await tx.financePeriod.findMany({
          where: {
            schoolId: r.actor.schoolId,
            month: { in: ms.map(dateOnly) },
            closedAt: { not: null },
          },
          select: { month: true },
        });
      return ms.length > 0 && periods.length === ms.length;
    }
    if (["CLOSED", "ARCHIVED"].includes(c.year.status)) return true;
    if (q.termId) {
      const t = c.terms.find((t) => t.id === q.termId),
        state = await tx.journalTermState.findFirst({
          where: { schoolId: r.actor.schoolId, termId: q.termId },
          select: { closedAt: true },
        });
      return t?.status === "CLOSED" || !!state?.closedAt;
    }
    return false;
  }
  stable(report: StudioData) {
    const { generatedAt, period, page, ...data } = report;
    return data;
  }
  async frozen(b: StudioBuild, recalculate?: string) {
    const live = await this.live({ ...b, masked: false }),
      { tx, r, q, a } = b;
    if (!live.period.closed) return live;
    const queryHash = digest(
        "report-query:" + canonical(artifacts.queryOnly(q)),
      ),
      sourceHash = digest("report-source:" + canonical(this.stable(live)));
    const old = await tx.reportArchive.findFirst({
      where: {
        schoolId: r.actor.schoolId,
        ownerId: r.actor.id,
        queryHash,
        scopeHash: a.scopeHash,
      },
      orderBy: { revision: "desc" },
    });
    if (old && !recalculate) {
      let parsed: { purpose: string; id: string; report: StudioData };
      try {
        parsed = JSON.parse(decrypt(old.encrypted));
      } catch {
        throw new ReportError("Hisobot nusxasini ochib bo‘lmadi.", 409);
      }
      if (parsed.purpose !== "report-archive" || parsed.id !== old.id)
        throw new ReportError("Hisobot nusxasi mos emas.", 409);
      const saved = parsed.report;
      saved.period = {
        ...live.period,
        frozen: true,
        stale: old.sourceHash !== sourceHash,
        snapshotId: old.id,
        capturedAt: old.createdAt.toISOString(),
        revision: old.revision,
      };
      return saved;
    }
    if (recalculate && !live.period.canRecalculate)
      throw new ForbiddenException();
    const id = randomUUID(),
      row = await tx.reportArchive.create({
        data: {
          id,
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          queryHash,
          scopeHash: a.scopeHash,
          sourceHash,
          query: artifacts.queryOnly(q) as Prisma.InputJsonValue,
          revision: (old?.revision ?? 0) + 1,
          encrypted: encrypt(
            JSON.stringify({ purpose: "report-archive", id, report: live }),
          ),
        },
      });
    await this.record(
      tx,
      r,
      recalculate ? "REPORT_RECALCULATED" : "REPORT_FROZEN",
      id,
      {
        section: q.section,
        tab: q.tab!,
        revision: row.revision,
        from: live.from,
        to: live.to,
      },
      recalculate,
    );
    live.period = {
      ...live.period,
      frozen: true,
      stale: false,
      snapshotId: id,
      capturedAt: row.createdAt.toISOString(),
      revision: row.revision,
    };
    return live;
  }
  data(r: AuthRequest, q: StudioQuery) {
    return this.run(r, async (tx) =>
      artifacts.maskReport(
        await this.frozen(await this.prepare(tx, r, q)),
        true,
        false,
      ),
    );
  }
  recalculate(r: AuthRequest, q: StudioRecalculate) {
    return this.run(r, async (tx) =>
      artifacts.maskReport(
        await this.frozen(await this.prepare(tx, r, q), q.reason),
        true,
        false,
      ),
    );
  }
  export(r: AuthRequest, q: StudioExport) {
    return artifacts.exportReport(this, r, q);
  }
}
