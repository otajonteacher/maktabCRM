import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { BulletinCore } from "./bulletin-core";
import { BulletinAccess, BulletinTx } from "./bulletin-types";
import { BulletinQuery } from "./bulletin-dto";
import { AuthRequest } from "./security";
import { cap, scopedIds } from "./bulletin-policy";
export type LegacyRow = {
  id: string;
  communicationId: string;
  kind: string;
  category: string;
  state: string;
  title: string;
  body: string;
  channel: string;
  publishAt: Date;
  expiresAt: Date | null;
  pinned: boolean;
  version: number;
  createdAt: Date;
  author: string;
  banner: boolean;
  requireAck: boolean;
  legacy: boolean;
  legacyType?: string;
};
/** Read-only adapter; historical envelopes and old domain notices are not rewritten. */
@Injectable()
export class BulletinLegacy {
  constructor(readonly core: BulletinCore) {}
  async list(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    q: BulletinQuery,
    onlyId?: string,
  ) {
    const sid = r.actor.schoolId,
      owner = a.mode === "TEACHER" || (a.mode === "DEPUTY" && !a.approve),
      finance = Prisma.sql`CASE WHEN c.audience->>'purpose'='FINANCE' THEN 'FINANCE' WHEN EXISTS(SELECT 1 FROM "StudentPoint" pt WHERE pt.id=c."requestKey" AND pt."schoolId"=c."schoolId") OR c.title LIKE 'Intizom chorasi · %' THEN 'DISCIPLINE' ELSE 'GENERAL' END`;
    const from =
        q.month && ["sent", "delivery", "archive", "calendar"].includes(q.tab)
          ? new Date(q.month + "-01T00:00:00+05:00")
          : null,
      to = from
        ? new Date(
            Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 2, 1) -
              5 * 3600000,
          )
        : null;
    const rows = await tx.$queryRaw<LegacyRow[]>(
      Prisma.sql`SELECT c.id,c.id AS "communicationId",c.kind,${finance} AS category,CASE c.status WHEN 'WITHDRAWN' THEN 'CANCELLED' WHEN 'DRAFT' THEN 'DRAFT' ELSE 'PUBLISHED' END AS state,c.title,c.body,c.channel,c."publishAt",c."expiresAt",c.pinned,c.version,c."createdAt",u.name AS author,false AS banner,false AS "requireAck",true AS legacy FROM "Communication" c JOIN "User" u ON u.id=c."createdById" AND u."schoolId"=c."schoolId" WHERE c."schoolId"=${sid} AND c.kind=${q.kind} ${onlyId ? Prisma.sql`AND c.id=${onlyId}::uuid` : Prisma.empty} ${from && to ? Prisma.sql`AND c."publishAt">=${from} AND c."publishAt"<${to}` : Prisma.empty} AND NOT EXISTS(SELECT 1 FROM "BulletinRevision" b WHERE b."communicationId"=c.id AND b."schoolId"=c."schoolId") ${owner ? Prisma.sql`AND c."createdById"=${r.actor.id}::uuid` : Prisma.empty} ${a.mode === "TEACHER" ? Prisma.sql`AND NOT EXISTS(SELECT 1 FROM "CommunicationRecipient" p WHERE p."schoolId"=${sid} AND p."communicationId"=c.id AND (cardinality(p."studentIds")=0 OR NOT p."studentIds" <@ ARRAY[${scopedIds(a.studentIds)}]::uuid[]))` : Prisma.empty} ${a.mode === "ACCOUNTANT" ? Prisma.sql`AND ${finance}='FINANCE'` : !a.finance ? Prisma.sql`AND ${finance}<>'FINANCE'` : Prisma.empty} ORDER BY c."publishAt" DESC,c.id LIMIT 10001`,
    );
    cap(rows);
    if (q.kind === "MESSAGE" && a.mode !== "ACCOUNTANT") {
      const attendance = await tx.$queryRaw<LegacyRow[]>(
        Prisma.sql`SELECT n.id,n.id AS "communicationId",'MESSAGE'::text AS kind,CASE WHEN n.event='GRADE' THEN 'GRADES' ELSE 'ATTENDANCE' END AS category,'PUBLISHED'::text AS state,n.title,n.body,'BOTH'::text AS channel,n."createdAt" AS "publishAt",NULL::timestamptz AS "expiresAt",false AS pinned,0 AS version,n."createdAt",'Tizim'::text AS author,false AS banner,false AS "requireAck",true AS legacy,'ATTENDANCE'::text AS "legacyType" FROM "AttendanceNotice" n WHERE n."schoolId"=${sid} ${onlyId ? Prisma.sql`AND n.id=${onlyId}::uuid` : Prisma.empty} ${from && to ? Prisma.sql`AND n."createdAt">=${from} AND n."createdAt"<${to}` : Prisma.empty} AND bulletin_legacy_notice_allowed(n."schoolId",CASE WHEN n.event='GRADE' THEN 'LOW_GRADE' ELSE 'ATTENDANCE' END,n."createdAt") ${owner ? Prisma.sql`AND n."createdById"=${r.actor.id}::uuid` : Prisma.empty} ${a.mode === "TEACHER" ? Prisma.sql`AND n."studentId" IN(${scopedIds(a.studentIds)})` : Prisma.empty} ORDER BY n."createdAt" DESC,n.id LIMIT 10001`,
      );
      cap(attendance);
      rows.push(...attendance);
      if (a.mode === "DIRECTOR" || a.approve) {
        const schedule = await tx.$queryRaw<LegacyRow[]>(
          Prisma.sql`SELECT n.id,n.id AS "communicationId",'MESSAGE'::text AS kind,'GENERAL'::text AS category,'PUBLISHED'::text AS state,n.title,n.body,'BOTH'::text AS channel,n."createdAt" AS "publishAt",NULL::timestamptz AS "expiresAt",false AS pinned,0 AS version,n."createdAt",'Jadval xizmati'::text AS author,false AS banner,false AS "requireAck",true AS legacy,'SCHEDULE'::text AS "legacyType" FROM "SubstitutionNotice" n WHERE n."schoolId"=${sid} ${onlyId ? Prisma.sql`AND n.id=${onlyId}::uuid` : Prisma.empty} ${from && to ? Prisma.sql`AND n."createdAt">=${from} AND n."createdAt"<${to}` : Prisma.empty} AND bulletin_legacy_notice_allowed(n."schoolId",'SCHEDULE',n."createdAt") ORDER BY n."createdAt" DESC,n.id LIMIT 10001`,
        );
        cap(schedule);
        rows.push(...schedule);
      }
    }
    return rows.filter(
      (p) =>
        (!q.category || p.category === q.category) &&
        (!q.search ||
          (p.title + " " + p.body)
            .toLocaleLowerCase()
            .includes(q.search.toLocaleLowerCase())) &&
        (!q.channel ||
          (q.channel === "SMS"
            ? p.channel !== "PLATFORM"
            : p.channel !== "SMS")),
    );
  }
  async detail(tx: BulletinTx, r: AuthRequest, a: BulletinAccess, id: string) {
    const rows = await this.list(
        tx,
        r,
        a,
        Object.assign(new BulletinQuery(), { kind: "MESSAGE" }),
        id,
      ),
      ann = rows.some((x) => x.id === id)
        ? []
        : await this.list(
            tx,
            r,
            a,
            Object.assign(new BulletinQuery(), { kind: "ANNOUNCEMENT" }),
            id,
          ),
      p = [...rows, ...ann].find((p) => p.id === id);
    if (!p) throw new NotFoundException();
    return p;
  }
  async notices(tx: BulletinTx, sid: string, rows: Record<string, any>[]) {
    const ids = rows.map((p) => p.id),
      [attendance, schedule] = await Promise.all([
        tx.attendanceNotice.findMany({
          where: { schoolId: sid, id: { in: ids } },
          select: {
            id: true,
            studentId: true,
            profileId: true,
            profileKind: true,
            userId: true,
            readAt: true,
            smsState: true,
            phoneHash: true,
            createdAt: true,
          },
        }),
        tx.substitutionNotice.findMany({
          where: { schoolId: sid, id: { in: ids } },
          select: {
            id: true,
            profileId: true,
            profileKind: true,
            userId: true,
            readAt: true,
            smsState: true,
            phoneHash: true,
            createdAt: true,
          },
        }),
      ]);
    return [...attendance, ...schedule].map((x) => ({
      ...x,
      communicationId: x.id,
      recipientKey: x.profileKind + ":" + x.profileId,
      studentIds:
        "studentId" in x && typeof x.studentId === "string"
          ? [x.studentId]
          : [],
      platformHidden: false,
      seenAt: null,
      acknowledgedAt: null,
      suppressedReason: null,
      availableAt: x.createdAt,
      segmentUnits: 0,
      renderedBody: null,
      attemptedAt: null,
    }));
  }
}
