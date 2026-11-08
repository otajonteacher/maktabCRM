import { Prisma } from "@prisma/client";
import { BulletinTx } from "./bulletin-types";
import { schoolClock } from "./school-clock";
export type Source = {
  key: string;
  profileKind: string;
  ids: string[];
  classIds?: string[];
  studentId?: string;
  title?: string;
  body?: string;
  mandatory?: boolean;
  at?: Date;
  date?: string;
};
/** Current domain records only; bounded scans and immutable event keys. */
export async function bulletinSources(
  tx: BulletinTx,
  sid: string,
  key: string,
  since: Date,
): Promise<Source[]> {
  const now = new Date(),
    day = schoolClock().date,
    today = new Date(day),
    tomorrow = new Date(today.getTime() + 86400000);
  const unseen = (source: Prisma.Sql) =>
    Prisma.sql`NOT EXISTS(SELECT 1 FROM "BulletinEvent" e WHERE e."schoolId"=${sid} AND e.key=${source})`;
  if (key === "ATTENDANCE" || key === "LOW_GRADE") {
    const rows = await tx.$queryRaw<
      {
        id: string;
        studentId: string | null;
        profileId: string;
        profileKind: string;
        title: string;
        body: string;
        dedupe: string;
        date: Date;
      }[]
    >(
      Prisma.sql`SELECT n.id,n."studentId",n."profileId",n."profileKind",n.title,n.body,n.dedupe,n.date FROM "AttendanceNotice" n WHERE n."schoolId"=${sid} AND n."createdAt">=${since} AND ${key === "LOW_GRADE" ? Prisma.sql`n.event='GRADE' AND EXISTS(SELECT 1 FROM "JournalMark" m WHERE m.id::text=split_part(n.dedupe,':',2) AND m."schoolId"=n."schoolId" AND m.status='SCORED' AND m.score<55 AND m.version::text=split_part(n.dedupe,':',3))` : Prisma.sql`n.event IN('ABSENT','LATE')`} AND ${unseen(Prisma.sql`'SOURCE:'||${key}||':'||n.id::text`)} ORDER BY n."createdAt",n.id LIMIT 10`,
    );
    return rows
      .filter((n) => n.profileKind === "GUARDIAN")
      .map((n) => ({
        key: "SOURCE:" + key + ":" + n.id,
        profileKind: n.profileKind,
        ids: [n.profileId],
        studentId: n.studentId ?? undefined,
        title: n.title,
        body: n.body,
        date: n.date.toISOString().slice(0, 10),
      }));
  }
  if (key === "SCHEDULE") {
    const notices = await tx.$queryRaw<
      {
        id: string;
        profileId: string;
        profileKind: string;
        title: string;
        body: string;
        targetDate: Date;
      }[]
    >(
      Prisma.sql`SELECT n.id,n."profileId",n."profileKind",n.title,n.body,z."targetDate" FROM "SubstitutionNotice" n JOIN "LessonSubstitution" z ON z.id=n."substitutionId" AND z."schoolId"=n."schoolId" WHERE n."schoolId"=${sid} AND n."createdAt">=${since} AND (n.event<>'CONFIRMED' OR z.status<>'CANCELLED') AND ${unseen(Prisma.sql`'SOURCE:SCHEDULE:'||n.id::text`)} ORDER BY n."createdAt",n.id LIMIT 10`,
    );
    const out: Source[] = notices.map((n) => ({
      key: "SOURCE:SCHEDULE:" + n.id,
      profileKind: n.profileKind,
      ids: [n.profileId],
      title: n.title,
      body: n.body,
      date: n.targetDate.toISOString().slice(0, 10),
    }));
    const exams = await tx.exam.findMany({
      where: {
        schoolId: sid,
        status: "PUBLISHED",
        startsAt: {
          gte: new Date(tomorrow.getTime() - 5 * 3600000),
          lt: new Date(tomorrow.getTime() + 19 * 3600000),
        },
      },
      select: {
        id: true,
        name: true,
        startsAt: true,
        participants: { select: { studentId: true } },
      },
      take: 10,
    });
    for (const exam of exams)
      for (const p of exam.participants)
        out.push({
          key: "SOURCE:EXAM:" + exam.id + ":" + p.studentId + ":" + day,
          profileKind: "GUARDIAN",
          date: schoolClock(exam.startsAt).date,
          ids: [],
          studentId: p.studentId,
          title: "Imtihon eslatmasi",
          body:
            "Ertaga “" +
            exam.name +
            "” imtihoni. Tafsilotlar shaxsiy kabinetda.",
        });
    return out.slice(0, 50);
  }
  if (key === "POINT" || key === "THRESHOLD") {
    const rows = await tx.$queryRaw<
      {
        id: string;
        title: string;
        body: string;
        profileId: string;
        profileKind: string;
        studentIds: string[];
      }[]
    >(
      Prisma.sql`SELECT c.id,c.title,c.body,p."profileId",p."profileKind",p."studentIds" FROM "Communication" c JOIN "CommunicationRecipient" p ON p."communicationId"=c.id AND p."schoolId"=c."schoolId" WHERE c."schoolId"=${sid} AND c.status='PUBLISHED' AND c."createdAt">=${since} AND p."renderedBody" IS NULL AND ${key === "POINT" ? Prisma.sql`EXISTS(SELECT 1 FROM "StudentPoint" pt WHERE pt.id=c."requestKey" AND pt."schoolId"=c."schoolId")` : Prisma.sql`c.title LIKE 'Intizom chorasi · %'`} AND ${unseen(Prisma.sql`'SOURCE:'||${key}||':'||c.id::text||':'||p."profileId"::text`)} ORDER BY c."createdAt",c.id,p.id LIMIT 10`,
    );
    return rows
      .filter((x) => key !== "THRESHOLD" || x.profileKind === "STAFF")
      .map((x) => ({
        key: "SOURCE:" + key + ":" + x.id + ":" + x.profileId,
        profileKind: x.profileKind,
        ids: [x.profileId],
        studentId: x.studentIds[0],
        title: key === "THRESHOLD" ? "Intizom bo‘yicha chora kerak" : x.title,
        body:
          key === "THRESHOLD"
            ? "Tafsilotlarni vakolatingizdagi Jarima ball kabinetida ko‘ring."
            : x.body,
        mandatory: key === "THRESHOLD",
      }));
  }
  if (key === "APPEAL") {
    const rows = await tx.$queryRaw<
      { id: string; studentId: string; version: number }[]
    >(
      Prisma.sql`SELECT p.id,p."studentId",p.version FROM "StudentPoint" p WHERE p."schoolId"=${sid} AND p.appeal->>'decidedAt' IS NOT NULL AND p.appeal->>'decidedAt'>=${since.toISOString()} AND ${unseen(Prisma.sql`'SOURCE:APPEAL:'||p.id::text||':'||p.version::text`)} ORDER BY p."createdAt",p.id LIMIT 10`,
    );
    return rows.map((x) => ({
      key: "SOURCE:APPEAL:" + x.id + ":" + x.version,
      profileKind: "GUARDIAN",
      ids: [],
      studentId: x.studentId,
    }));
  }
  if (key === "TERM_RESULT") {
    const rows = await tx.journalTermState.findMany({
      where: { schoolId: sid, closedAt: { gte: since } },
      select: { termId: true, version: true },
      take: 10,
    });
    const out: Source[] = [];
    for (const row of rows) {
      const term = await tx.term.findFirst({
        where: { schoolId: sid, id: row.termId },
        select: { academicYearId: true },
      });
      if (!term) continue;
      const classes = await tx.schoolClass.findMany({
        where: {
          schoolId: sid,
          academicYearId: term.academicYearId,
          active: true,
        },
        select: { id: true },
        take: 1000,
      });
      for (const c of classes)
        for (const kind of ["GUARDIAN", "STUDENT"])
          out.push({
            key:
              "SOURCE:TERM_RESULT:" +
              row.termId +
              ":" +
              row.version +
              ":" +
              c.id +
              ":" +
              kind,
            profileKind: kind,
            ids: [],
            classIds: [c.id],
          });
    }
    return out.slice(0, 100);
  }
  if (key === "PAYMENT_DUE" || key === "DEBT") {
    const days = key === "DEBT" ? [7, 30, 60] : [-3],
      out: Source[] = [];
    for (const daysAgo of days) {
      const due = new Date(today.getTime() - daysAgo * 86400000),
        invoices = await tx.financeInvoice.findMany({
          where: { schoolId: sid, status: "ISSUED", dueDate: due },
          select: { id: true, studentId: true, dueDate: true },
          take: 100,
        });
      for (const invoice of invoices) {
        const [posted, allocated] = await Promise.all([
          tx.financeOperation.aggregate({
            where: { schoolId: sid, invoiceId: invoice.id },
            _sum: { invoiceDelta: true },
          }),
          tx.financeAllocation.aggregate({
            where: { schoolId: sid, invoiceId: invoice.id },
            _sum: { amount: true },
          }),
        ]);
        const balance = new Prisma.Decimal(posted._sum.invoiceDelta ?? 0).minus(
          allocated._sum.amount ?? 0,
        );
        if (balance.lte(0)) continue;
        out.push({
          key: "SOURCE:" + key + ":" + invoice.id + ":" + day,
          profileKind: "GUARDIAN",
          ids: [],
          studentId: invoice.studentId,
          date: invoice.dueDate.toISOString().slice(0, 10),
          at:
            key === "PAYMENT_DUE"
              ? new Date(day + "T09:00:00+05:00")
              : undefined,
        });
      }
    }
    return out.slice(0, 100);
  }
  if (key === "RECEIPT") {
    const rows = await tx.$queryRaw<
      { id: string; studentId: string; paidAt: Date }[]
    >(
      Prisma.sql`SELECT f.id,f."studentId",f."paidAt" FROM "FinanceOperation" f WHERE f."schoolId"=${sid} AND f.kind='PAYMENT' AND f."createdAt">=${since} AND NOT EXISTS(SELECT 1 FROM "FinanceOperation" r WHERE r."sourceId"=f.id AND r."schoolId"=f."schoolId" AND r.kind='REVERSE') AND ${unseen(Prisma.sql`'SOURCE:RECEIPT:'||f.id::text`)} ORDER BY f."createdAt",f.id LIMIT 10`,
    );
    return rows.map((x) => ({
      key: "SOURCE:RECEIPT:" + x.id,
      date: x.paidAt.toISOString().slice(0, 10),
      profileKind: "GUARDIAN",
      ids: [],
      studentId: x.studentId,
    }));
  }
  if (key === "BIRTHDAY") {
    const rows = await tx.$queryRaw<{ id: string; kind: string }[]>(
      Prisma.sql`SELECT p.id,'STUDENT'::text AS kind FROM "Student" p WHERE p."schoolId"=${sid} AND p.status IN('ACTIVE','PROBATION') AND to_char(p."birthDate",'MM-DD')=${day.slice(5)} UNION ALL SELECT s.id,'STAFF' FROM "StaffProfile" s JOIN "StaffProfileDetails" d ON d."staffId"=s.id AND d."schoolId"=s."schoolId" WHERE s."schoolId"=${sid} AND s.active AND s."employmentStatus" IN('ACTIVE','PROBATION') AND NOT d."birthdayHidden" AND to_char(d."birthDate",'MM-DD')=${day.slice(5)} LIMIT 100`,
    );
    return rows.map((x) => ({
      key: "SOURCE:BIRTHDAY:" + x.id + ":" + day,
      profileKind: x.kind,
      ids: [x.id],
      at: new Date(day + "T08:00:00+05:00"),
    }));
  }
  return [];
}
