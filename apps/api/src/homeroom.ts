import { Response } from "express";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { receiptPdf } from "./finance-pdf";
import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Req,
  Injectable,
  ForbiddenException,
  NotFoundException,
  Res,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AuthRequest, Authenticated } from "./security";
import { JournalService } from "./journal";
import { ReportsService } from "./reports";
import { ReportQuery } from "./reports-dto";
import { AttendanceService } from "./attendance";
import { DisciplineService } from "./discipline";
import { DisciplineSuggestions } from "./discipline-suggestions";
import { DisciplineQuery, DisciplineTaskChange } from "./discipline-dto";
import { SecurityCore, securityAccess } from "./security-core";
import { BulletinCore } from "./bulletin-core";
import { CommunicationsService } from "./communications";
import { CommunityQuery } from "./community-dto";
import { schoolToday, dateOnly } from "./student-rules";
import { SettingsError } from "./settings-rules";
import { encrypt, decrypt, digest, canonical } from "./crypto";
import { audit } from "./audit";
import { schoolClock } from "./school-clock";
import { maskedPhone } from "./security-catalog";
import * as D from "./homeroom-dto";
type Tx = Prisma.TransactionClient;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const named = (p: {
  firstName: string;
  lastName: string;
  middleName?: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const mean = (values: (number | null | undefined)[]) => {
  const vs = values.filter(
    (x): x is number => typeof x === "number" && Number.isFinite(x),
  );
  return vs.length
    ? Math.round((vs.reduce((a, b) => a + b, 0) / vs.length) * 10) / 10
    : null;
};
const pct = (n: number, d: number) =>
  d ? Math.round((n / d) * 1000) / 10 : null;
const cap = (rows: unknown[], max = 500) => {
  if (rows.length > max)
    throw new SettingsError("Ma’lumot hajmi katta. Davrni toraytiring.", 413);
};
const mask = (p: string) => (p ? maskedPhone(p) : "");
const reportAccess = {
  academic: true,
  academicExport: false,
  finance: false,
  financeExport: false,
  staffId: null,
  detailIds: true,
};
@Injectable()
export class HomeroomService {
  constructor(
    readonly journal: JournalService,
    readonly reports: ReportsService,
    readonly attendance: AttendanceService,
    readonly discipline: DisciplineService,
    readonly suggestions: DisciplineSuggestions,
    readonly security: SecurityCore,
    readonly bulletin: BulletinCore,
    readonly communications: CommunicationsService,
  ) {}
  async context(tx: Tx, r: AuthRequest) {
    if (r.actor.role !== "TEACHER") throw new ForbiddenException();
    const id = (await this.journal.access(tx, r)).staffId;
    if (!id) throw new ForbiddenException();
    await this.security.context(tx, r);
    await this.bulletin.context(tx, r);
    const rights = await securityAccess(tx, r.actor);
    if (!rights.grants.find((g) => g.module === "students")?.read)
      throw new ForbiddenException();
    const classes = await tx.schoolClass.findMany({
      where: {
        schoolId: r.actor.schoolId,
        homeroomTeacherId: id,
        active: true,
        academicYear: { status: "ACTIVE" },
      },
      select: {
        id: true,
        code: true,
        grade: true,
        academicYearId: true,
        academicYear: {
          select: { id: true, name: true, startDate: true, endDate: true },
        },
      },
      orderBy: { code: "asc" },
      take: 21,
    });
    cap(classes, 20);
    return { id, classes, rights };
  }
  async scope(tx: Tx, r: AuthRequest, q: D.HomeroomQuery) {
    const c = await this.context(tx, r);
    if (!c.classes.length) throw new ForbiddenException();
    const cl = q.classId
      ? c.classes.find((x) => x.id === q.classId)
      : c.classes[0];
    if (!cl) throw new NotFoundException();
    return { ...c, cl };
  }
  async meta(r: AuthRequest) {
    return this.journal.read(r, async (tx) => {
      const c = await this.context(tx, r);
      const counts = [];
      for (const cl of c.classes) {
        const term = await tx.term.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            academicYearId: cl.academicYearId,
            startDate: { lte: dateOnly(schoolToday()) },
          },
          orderBy: { startDate: "desc" },
          select: { id: true },
        });
        let pending = 0;
        if (term)
          for (const kind of ["PENALTY", "REWARD"]) {
            const s = await this.suggestions.rows(
              tx,
              r,
              Object.assign(new DisciplineQuery(), {
                termId: term.id,
                classId: cl.id,
                kind,
              }),
            );
            pending += s.items.length;
          }
        counts.push({
          id: cl.id,
          code: cl.code,
          yearId: cl.academicYearId,
          pending,
          tasks: term
            ? await tx.disciplineTask.count({
                where: {
                  schoolId: r.actor.schoolId,
                  classId: cl.id,
                  termId: term.id,
                  kind: "ACTION",
                  status: "OPEN",
                },
              })
            : 0,
        });
      }
      return { staffId: c.id, classes: counts };
    });
  }
  async data(r: AuthRequest, q: D.HomeroomQuery) {
    return this.journal.read(r, (tx) => this.dataIn(tx, r, q));
  }
  async dataIn(tx: Tx, r: AuthRequest, q: D.HomeroomQuery) {
    const { cl, id, rights } = await this.scope(tx, r, q),
      sid = r.actor.schoolId,
      today = schoolToday(),
      date = q.date ?? today;
    if (
      ["grades", "attendance", "points", "parents", "bulletin"].some(
        (m) => !rights.grants.find((g) => g.module === m)?.read,
      )
    )
      throw new ForbiddenException();
    if (
      date > today ||
      date < iso(cl.academicYear.startDate) ||
      date > iso(cl.academicYear.endDate)
    )
      throw new SettingsError(
        "Sana faol o‘quv yili ichida va bugundan kech bo‘lmasin.",
      );
    if (
      rights.grants.find((g) => g.module === "grades")?.fields.grade !==
      "VISIBLE"
    )
      throw new ForbiddenException();
    const terms = await tx.term.findMany({
      where: { schoolId: sid, academicYearId: cl.academicYearId },
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
        status: true,
      },
      orderBy: { order: "asc" },
      take: 101,
    });
    cap(terms, 100);
    const term = q.termId
      ? terms.find((t) => t.id === q.termId)
      : terms.find((t) => iso(t.startDate) <= date && iso(t.endDate) >= date) ||
        terms.filter((t) => iso(t.startDate) <= date).at(-1);
    if (q.termId && !term) throw new NotFoundException();
    const enrolled = await tx.classEnrollment.findMany({
      where: {
        schoolId: sid,
        classId: cl.id,
        startDate: { lte: dateOnly(today) },
        endDate: { gt: dateOnly(today) },
        student: { status: { in: ["ACTIVE", "PROBATION", "PAUSED"] } },
      },
      select: {
        student: {
          select: {
            id: true,
            studentNo: true,
            firstName: true,
            lastName: true,
            middleName: true,
            gender: true,
          },
        },
      },
      orderBy: { student: { lastName: "asc" } },
      take: 501,
    });
    cap(enrolled);
    const pupils = [
        ...new Map(enrolled.map((x) => [x.student.id, x.student])).values(),
      ],
      ids = pupils.map((p) => p.id);
    const rq = Object.assign(new ReportQuery(), {
      section: "grades",
      academicYearId: cl.academicYearId,
      termId: term?.id,
      from: term ? iso(term.startDate) : iso(cl.academicYear.startDate),
      to: term && iso(term.endDate) < today ? iso(term.endDate) : today,
    });
    const ctx = await this.reports.context(tx, r, reportAccess, rq);
    // School comparison is reduced on the server to anonymous subject means only.
    const gradeRows = (
      await this.reports.grades(tx, r, rq, reportAccess, ctx, true)
    ).tables[0].rows;
    const value = (g: (typeof gradeRows)[number]) =>
      g.finalState === "Yakunlangan"
        ? typeof g.final === "number"
          ? g.final
          : null
        : typeof g.dailyAverage === "number"
          ? g.dailyAverage
          : null;
    const own = gradeRows.filter(
      (g) => g.classId === cl.id && ids.includes(String(g.studentId)),
    );
    const subjects = [
      ...new Map(
        own.map((g) => [
          String(g.subjectId),
          { id: String(g.subjectId), name: String(g.subject) },
        ]),
      ).values(),
    ].map((s) => ({
      ...s,
      average: mean(own.filter((g) => g.subjectId === s.id).map(value)),
      school: mean(gradeRows.filter((g) => g.subjectId === s.id).map(value)),
    }));
    const month = await this.attendance.monthData(tx, r, {
      classId: cl.id,
      month: date.slice(0, 7),
    } as any);
    const day = await this.attendance.dayData(tx, r, date),
      daily = this.attendance.dailySummary(day, date, cl.id);
    const lessons = day
      .filter((d) => d.rows.some((p) => p.classId === cl.id))
      .map((d) => ({
        id: d.lesson?.id ?? null,
        sourceId: d.o.source.id,
        date,
        ordinal: d.o.ordinal,
        startMinute: d.o.startMinute,
        subject: d.o.subject,
        started: date < today || d.o.startMinute <= schoolClock().minute,
        marked: this.attendance.hasObservation(d),
        rows: d.rows
          .filter((p) => p.classId === cl.id && ids.includes(p.id))
          .map((p) => ({ studentId: p.id, status: p.status })),
      }))
      .sort((a, b) => a.startMinute - b.startMinute);
    const weekly = [];
    const weekDays = new Map<
      string,
      { date: string; status: string; late: boolean; skip: boolean }[]
    >();
    for (let i = 6; i >= 0; i--) {
      const d = iso(new Date(dateOnly(date).getTime() - i * 86400000)),
        data = i === 0 ? day : await this.attendance.dayData(tx, r, d),
        a = this.attendance.dailySummary(data, d, cl.id),
        b = this.attendance.dailySummary(data, d);
      for (const p of this.attendance.dailyPupils(data, d, cl.id)) {
        const days = weekDays.get(p.id) || [];
        days.push({
          date: d,
          status: p.status,
          late: p.status === "LATE",
          skip: p.skip,
        });
        weekDays.set(p.id, days);
      }
      weekly.push({
        name: d,
        date: d,
        value: pct(a.present, a.known),
        school: pct(b.present, b.known),
      });
    }
    const links = ids.length
      ? await tx.studentGuardian.findMany({
          where: {
            schoolId: sid,
            studentId: { in: ids },
            validFrom: { lte: new Date() },
            OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
            guardian: { active: true, deletedAt: null, mergedIntoId: null },
          },
          select: {
            studentId: true,
            relationship: true,
            notifications: true,
            cabinetAccess: true,
            guardian: {
              select: {
                id: true,
                guardianNo: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                lastLoginAt: true,
                userId: true,
                cabinetBlocked: true,
              },
            },
          },
          take: 2001,
        })
      : [];
    cap(links, 2000);
    const parents = links.map((l) => ({
      id: l.guardian.id,
      studentId: l.studentId,
      name: named(l.guardian),
      relationship: l.relationship,
      phone:
        rights.grants.find((g) => g.module === "parents")?.fields
          .guardianPhone === "HIDDEN"
          ? ""
          : mask(l.guardian.phone),
      hasPhone:
        rights.grants.find((g) => g.module === "parents")?.fields
          .guardianPhone !== "HIDDEN" && !!l.guardian.phone,
      active: !!l.guardian.lastLoginAt,
      blocked: l.guardian.cabinetBlocked,
      lastLoginAt: l.guardian.lastLoginAt,
      cabinetAccess: l.cabinetAccess,
      notifications: l.notifications,
    }));
    const dq = Object.assign(new DisciplineQuery(), {
      termId: term?.id,
      classId: cl.id,
      kind: "ALL",
    });
    const discipline = term ? await this.discipline.listIn(tx, r, dq) : null;
    const proposals = [];
    if (term)
      for (const kind of ["PENALTY", "REWARD"]) {
        const s = await this.suggestions.rows(
          tx,
          r,
          Object.assign(new DisciplineQuery(), { ...dq, kind }),
        );
        proposals.push(...s.items);
      }
    const entries = await tx.homeroomEntry.findMany({
      where: { schoolId: sid, classId: cl.id, studentId: { in: ids } },
      select: {
        id: true,
        studentId: true,
        sourceId: true,
        kind: true,
        authorId: true,
        encrypted: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 2001,
    });
    cap(entries, 2000);
    const notes = entries.map((e) => ({
      id: e.id,
      studentId: e.studentId,
      sourceId: e.sourceId,
      kind: e.kind,
      own: e.authorId === r.actor.id,
      createdAt: e.createdAt,
      ...JSON.parse(decrypt(e.encrypted)),
    }));
    const students = pupils.map((p) => {
      const at = month.rows.find((x) => x.id === p.id),
        balance = discipline?.balances.find((b) => b.id === p.id);
      return {
        id: p.id,
        studentNo: p.studentNo,
        name: named(p),
        gender: p.gender,
        average: mean(own.filter((g) => g.studentId === p.id).map(value)),
        grades: Object.fromEntries(
          subjects.map((s) => [
            s.id,
            mean(
              own
                .filter((g) => g.studentId === p.id && g.subjectId === s.id)
                .map(value),
            ),
          ]),
        ),
        attendance: at ? pct(at.present, at.known) : null,
        skipped: at?.skipped ?? 0,
        absent: at?.absent ?? 0,
        late: at?.late ?? 0,
        consecutive: at?.risk ?? 0,
        penalty: balance?.penalty ?? 0,
        reward: balance?.reward ?? 0,
        balance: balance?.net ?? 0,
        parents: parents.filter((g) => g.studentId === p.id),
        days: [
          ...new Map(
            [
              ...(weekDays.get(p.id) || []),
              ...(at?.days.map((d) => ({
                date: d.date,
                status: d.status,
                late: d.late,
                skip: d.skip,
              })) ?? []),
            ].map((d) => [d.date, d]),
          ).values(),
        ].sort((a, b) => a.date.localeCompare(b.date)),
      };
    });
    const inbox = await this.communications.inboxWithin(
      tx,
      r,
      Object.assign(new CommunityQuery(), { page: 1, kind: "ANNOUNCEMENT" }),
    );
    const upcoming = await tx.bulletinPost.findMany({
      where: {
        schoolId: sid,
        currentId: { in: inbox.items.map((x) => String(x.id)) },
        kind: "ANNOUNCEMENT",
        state: "PUBLISHED",
        eventAt: { gte: new Date() },
      },
      select: { id: true, currentId: true, eventAt: true },
      orderBy: { eventAt: "asc" },
      take: 4,
    });
    const termClosed =
      !!term &&
      (term.status === "CLOSED" ||
        iso(term.endDate) < today ||
        !!(
          await tx.journalTermState.findUnique({
            where: { termId: term.id },
            select: { closedAt: true },
          })
        )?.closedAt);
    const ownMessages = await tx.$queryRaw<
      {
        id: string;
        title: string;
        category: string;
        publishAt: Date;
        recipients: number;
        read: number;
        delivered: number;
      }[]
    >`SELECT b.id,c.title,b.category,c."publishAt",count(p.id)::int AS recipients,count(p.id) FILTER(WHERE p."readAt" IS NOT NULL)::int AS read,count(p.id) FILTER(WHERE p."smsState" IN('DELIVERED','ACCEPTED') OR p."readAt" IS NOT NULL)::int AS delivered FROM "BulletinPost" b JOIN "Communication" c ON c.id=b."currentId" AND c."schoolId"=b."schoolId" JOIN "CommunicationRecipient" p ON p."communicationId"=c.id AND p."schoolId"=c."schoolId" WHERE b."schoolId"=${sid} AND b."ownerId"=${r.actor.id}::uuid AND b.kind='MESSAGE' AND b.category<>'FINANCE' AND p."profileKind"='GUARDIAN' AND p."studentIds" && ${ids}::uuid[] AND p."studentIds" <@ ${ids}::uuid[] GROUP BY b.id,c.id ORDER BY c."publishAt" DESC LIMIT 100`;
    return {
      canCertificates:
        !!rights.grants.find((g) => g.module === "reports")?.export &&
        termClosed &&
        !!discipline?.tasks.some(
          (t) => t.kind === "AWARD" && ["APPROVED", "GIVEN"].includes(t.status),
        ),
      canMessage:
        !!rights.grants.find((g) => g.module === "bulletin")?.create &&
        !!rights.grants.find((g) => g.module === "bulletin")?.update,
      canExport: !!rights.grants.find((g) => g.module === "reports")?.export,
      class: { id: cl.id, code: cl.code, yearId: cl.academicYearId },
      teacherId: id,
      date,
      terms: terms
        .filter((t) => iso(t.startDate) <= today)
        .map((t) => ({ id: t.id, name: t.name })),
      termId: term?.id ?? null,
      students,
      subjects,
      parents,
      lessons,
      daily: {
        ...daily,
        rate: pct(daily.present, daily.known),
        late: new Set(
          day.flatMap((d) =>
            d.rows
              .filter(
                (p) =>
                  p.classId === cl.id &&
                  p.status === "LATE" &&
                  ids.includes(p.id),
              )
              .map((p) => p.id),
          ),
        ).size,
      },
      weekly,
      average: mean(students.map((p) => p.average)),
      schoolAverage: mean(
        [...new Set(gradeRows.map((g) => g.studentId))].map((id) =>
          mean(gradeRows.filter((g) => g.studentId === id).map(value)),
        ),
      ),
      attendance: pct(
        month.rows.reduce((a, p) => a + p.present, 0),
        month.rows.reduce((a, p) => a + p.known, 0),
      ),
      proposals,
      discipline: discipline
        ? {
            records: discipline.allRecords,
            summary: discipline.summary,
            balances: discipline.balances,
            tasks: discipline.tasks,
            config: discipline.config,
            winners: discipline.monthWinners,
          }
        : null,
      notes,
      messages: ownMessages,
      events: upcoming.map((x) => ({
        id: x.id,
        title: String(
          inbox.items.find((i) => i.id === x.currentId)?.title || "Tadbir",
        ),
        date: x.eventAt,
      })),
      smsReady: this.bulletin.sms.ready(),
    };
  }
  async export(r: AuthRequest, q: D.HomeroomExportQuery) {
    return this.journal.transaction(r, async (tx) => {
      const data = await this.dataIn(tx, r, q);
      if (!data.canExport) throw new ForbiddenException();
      const str = (x: unknown) => (x == null ? "—" : String(x));
      if (
        q.section === "certificates" &&
        (!data.canCertificates || q.format !== "pdf")
      )
        throw new ForbiddenException(
          "Sertifikat uchun chorak yakunlanishi va direktor tasdig‘i kerak.",
        );
      const rows: string[][] =
        q.section === "certificates"
          ? [
              ["O‘quvchi", "Sinf", "Chorak", "Taqdirlash", "Ball"],
              ...(data.discipline?.tasks || [])
                .filter(
                  (t) =>
                    t.kind === "AWARD" &&
                    ["APPROVED", "GIVEN"].includes(t.status),
                )
                .map((t) => [
                  data.students.find((p) => p.id === t.studentId)?.name || "—",
                  data.class.code,
                  data.terms.find((x) => x.id === data.termId)?.name || "—",
                  t.title,
                  str(t.threshold),
                ]),
            ]
          : q.section === "parents"
            ? [
                ["Ota-ona", "Farzand", "Telefon (niqobli)", "Kabinet"],
                ...data.parents.map((g) => [
                  g.name,
                  data.students.find((p) => p.id === g.studentId)?.name || "—",
                  g.phone,
                  g.active && !g.blocked ? "Kirgan" : "Kirmagan",
                ]),
              ]
            : q.section === "discipline"
              ? [
                  ["Sana", "O‘quvchi", "Mezon", "Ball", "Holat"],
                  ...(data.discipline?.records || []).map((p) => [
                    iso(p.eventDate || p.createdAt),
                    p.studentName,
                    p.criterionName,
                    (p.kind === "REWARD" ? "+" : "−") + p.points,
                    p.voidedAt ? "VOID" : p.status,
                  ]),
                ]
              : q.section === "tasks"
                ? [
                    ["O‘quvchi", "Chora", "Chegara", "Holat", "Muddat"],
                    ...(
                      data.discipline?.tasks.filter(
                        (t) => t.kind === "ACTION",
                      ) || []
                    ).map((t) => [
                      data.students.find((p) => p.id === t.studentId)?.name ||
                        "—",
                      t.title,
                      str(t.threshold),
                      t.status,
                      t.dueAt ? iso(t.dueAt) : "—",
                    ]),
                  ]
                : q.section === "attendance"
                  ? [
                      [
                        "O‘quvchi",
                        ...data.lessons.map(
                          (l) => l.ordinal + " · " + l.subject,
                        ),
                      ],
                      ...data.students.map((s) => [
                        s.name,
                        ...data.lessons.map(
                          (l) =>
                            l.rows.find((p) => p.studentId === s.id)?.status ||
                            "UNKNOWN",
                        ),
                      ]),
                    ]
                  : q.section === "grades"
                    ? [
                        [
                          "O‘quvchi",
                          ...data.subjects.map((s) => s.name),
                          "O‘rtacha",
                        ],
                        ...data.students.map((s) => [
                          s.name,
                          ...data.subjects.map((f) => str(s.grades[f.id])),
                          str(s.average),
                        ]),
                      ]
                    : [
                        [
                          "O‘quvchi",
                          "Kod",
                          "O‘rtacha %",
                          "Davomat %",
                          "Rag‘bat",
                          "Jarima",
                          "Balans",
                        ],
                        ...data.students.map((p) => [
                          p.name,
                          p.studentNo,
                          str(p.average),
                          str(p.attendance),
                          str(p.reward),
                          str(p.penalty),
                          str(p.balance),
                        ]),
                      ];
      const bytes =
        q.format === "xlsx"
          ? await zipParts(
              workbookParts([
                {
                  name: "Mening sinfim",
                  xml: worksheet(
                    rows,
                    rows[0].map(() => 24),
                  ),
                },
              ]),
            )
          : await receiptPdf([
              data.class.code + " · " + data.date,
              ...rows.map((row) => row.join(" | ")),
            ]);
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "HOMEROOM_EXPORTED",
        entityId: data.class.id,
        after: { section: q.section, format: q.format, count: rows.length - 1 },
      });
      return bytes;
    });
  }
  async entry(r: AuthRequest, b: D.HomeroomEntryInput) {
    return this.journal.transaction(r, async (tx) => {
      const { cl } = await this.scope(tx, r, { classId: b.classId }),
        sid = r.actor.schoolId,
        today = dateOnly(schoolToday());
      if (
        !(await tx.classEnrollment.count({
          where: {
            schoolId: sid,
            classId: cl.id,
            studentId: b.studentId,
            student: { status: { in: ["ACTIVE", "PROBATION", "PAUSED"] } },
            startDate: { lte: today },
            endDate: { gt: today },
          },
        }))
      )
        throw new NotFoundException();
      const hash = digest(canonical(b)),
        old = await tx.homeroomEntry.findUnique({
          where: {
            schoolId_authorId_requestKey: {
              schoolId: sid,
              authorId: r.actor.id,
              requestKey: b.requestKey,
            },
          },
        });
      if (old) {
        if (old.requestHash !== hash)
          throw new SettingsError(
            "Amal kaliti boshqa mazmunda ishlatilgan.",
            409,
          );
        return { id: old.id };
      }
      if (b.kind.startsWith("TASK_") && !b.sourceId)
        throw new SettingsError("Vazifa tanlanmagan.");
      if (b.kind === "APPEAL" && !b.sourceId)
        throw new SettingsError("E’tiroz tanlanmagan.");
      if (b.kind === "APPEAL") {
        const point = await tx.studentPoint.findFirst({
          where: {
            id: b.sourceId,
            schoolId: sid,
            classId: cl.id,
            studentId: b.studentId,
            status: "REVIEW",
            voidedAt: null,
          },
        });
        if (!point) throw new NotFoundException();
      }
      if (b.kind.startsWith("TASK_")) {
        const task = await tx.disciplineTask.findFirst({
          where: {
            id: b.sourceId,
            schoolId: sid,
            classId: cl.id,
            studentId: b.studentId,
            kind: "ACTION",
            status: "OPEN",
          },
        });
        if (!task) throw new NotFoundException();
        if (task.version !== b.version)
          throw new SettingsError("Vazifa yangilangan. Qayta oching.", 409);
        await this.discipline.term(tx, r, task.termId, undefined, true);
        if (b.kind === "TASK_DONE") {
          const needed =
            task.threshold >= 10
              ? ["notified", "conversation", "meeting"]
              : ["notified", "conversation"];
          if (
            needed.some((s) => !b.steps.includes(s)) ||
            (task.threshold >= 10 && (!b.meetingAt || !b.participants.trim()))
          )
            throw new SettingsError(
              "Vazifa qadamlari, uchrashuv sanasi va qatnashchilarni to‘ldiring.",
            );
          if (b.meetingAt && new Date(b.meetingAt) > new Date())
            throw new SettingsError(
              "Kelajakdagi uchrashuv bajarilgan deb belgilanmaydi.",
            );
          await this.discipline.taskIn(
            tx,
            r,
            task.id,
            Object.assign(new DisciplineTaskChange(), {
              version: task.version,
              status: "DONE",
              reason: "Sinf rahbari chora bajarilganini qayd etdi.",
            }),
          );
        } else {
          await this.discipline.term(tx, r, task.termId, undefined, true);
          await tx.disciplineTask.update({
            where: { id: task.id, version: task.version },
            data: { version: { increment: 1 } },
          });
          await this.discipline.audit(
            tx,
            r,
            "TASK_PROGRESS_CHANGED",
            task.id,
            { steps: b.steps },
            undefined,
            "Sinf rahbari vazifa qadamlarini qayd etdi.",
          );
        }
      }
      const row = await tx.homeroomEntry.create({
        data: {
          schoolId: sid,
          classId: cl.id,
          studentId: b.studentId,
          authorId: r.actor.id,
          kind: b.kind,
          sourceId: b.sourceId,
          requestKey: b.requestKey,
          requestHash: hash,
          encrypted: encrypt(
            JSON.stringify({
              text: b.text,
              steps: b.steps,
              meetingAt: b.meetingAt,
              participants: b.participants,
              notifyDeputy: b.notifyDeputy,
            }),
          ),
        },
      });
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "HOMEROOM_ENTRY_CREATED",
        entityId: row.id,
        after: {
          kind: b.kind,
          classId: cl.id,
          studentId: b.studentId,
          sourceId: b.sourceId ?? null,
        },
      });
      if (b.kind === "TASK_DONE" && b.notifyDeputy)
        await this.notify(tx, r, row.id, cl.code, b.studentId);
      return { id: row.id };
    });
  }
  async notify(
    tx: Tx,
    r: AuthRequest,
    key: string,
    classCode: string,
    studentId: string,
  ) {
    const sid = r.actor.schoolId,
      staff = await tx.staffProfile.findMany({
        where: {
          schoolId: sid,
          active: true,
          employmentStatus: { in: ["ACTIVE", "PROBATION"] },
          startDate: { lte: dateOnly(schoolToday()) },
          OR: [
            { endDate: null },
            { endDate: { gte: dateOnly(schoolToday()) } },
          ],
          staffType: { in: ["OIBDO", "MMIBDO"] },
          user: { active: true },
        },
        select: { id: true, userId: true },
        take: 51,
      });
    cap(staff, 50);
    if (!staff.length) return;
    const body =
      classCode +
      " sinfida chora vazifasi bajarildi. Natija sinf rahbari tomonidan qayd etildi.";
    const c = await tx.communication.create({
      data: {
        schoolId: sid,
        requestKey: key,
        kind: "MESSAGE",
        channel: "PLATFORM",
        title: "Sinf chorasi bajarildi · " + classCode,
        body,
        audience: { bulletinCategory: "DISCIPLINE", bulletinMandatory: true },
        status: "PUBLISHED",
        publishAt: new Date(),
        createdById: r.actor.id,
      },
    });
    await audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action: "COMMUNICATION_CREATED",
      entityId: c.id,
      after: { purpose: "HOMEROOM_TASK", studentId, count: staff.length },
    });
    const post = await tx.bulletinPost.create({
      data: {
        schoolId: sid,
        ownerId: r.actor.id,
        currentId: c.id,
        kind: "MESSAGE",
        category: "DISCIPLINE",
        state: "PUBLISHED",
        selector: { profileKind: "STAFF", ids: staff.map((s) => s.id) },
        mandatory: true,
      },
    });
    await this.bulletin.record(tx, r, "POST_CREATED", post.id, {
      purpose: "HOMEROOM_TASK",
    });
    await tx.bulletinRevision.create({
      data: {
        schoolId: sid,
        postId: post.id,
        communicationId: c.id,
        revision: 1,
        reason: "Sinf chorasi natijasi",
      },
    });
    for (const s of staff)
      if (s.userId)
        await tx.communicationRecipient.create({
          data: {
            schoolId: sid,
            communicationId: c.id,
            recipientKey: "STAFF:" + s.id,
            profileKind: "STAFF",
            profileId: s.id,
            userId: s.userId,
            studentIds: [],
            renderedBody: body,
            availableAt: new Date(),
          },
        });
    await audit(tx, {
      actorId: r.actor.id,
      actorName: r.actor.name,
      actorRole: r.actor.role,
      action: "COMMUNICATION_RECIPIENTS_SAVED",
      entityId: c.id,
      after: { count: staff.length },
    });
  }
}
@Controller("homeroom")
@Authenticated()
export class HomeroomController {
  constructor(readonly s: HomeroomService) {}
  @Get("meta") meta(@Req() r: AuthRequest, @Query() q: D.HomeroomMetaQuery) {
    return this.s.meta(r);
  }
  @Get("data") data(@Req() r: AuthRequest, @Query() q: D.HomeroomQuery) {
    return this.s.data(r, q);
  }
  @Get("export") async export(
    @Req() r: AuthRequest,
    @Query() q: D.HomeroomExportQuery,
    @Res() res: Response,
  ) {
    const bytes = await this.s.export(r, q);
    res.setHeader(
      "Content-Type",
      q.format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "application/pdf",
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=homeroom." + q.format,
    );
    res.end(bytes);
  }
  @Post("entries") entry(
    @Req() r: AuthRequest,
    @Body() b: D.HomeroomEntryInput,
  ) {
    return this.s.entry(r, b);
  }
}
