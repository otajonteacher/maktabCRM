import { enforceDailyExportQuota } from "./security-export-control";
import { schoolToday, dateOnly } from "./student-rules";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { SecurityCore, SecurityError } from "./security-core";
import { auditPreview } from "./audit-preview";
import { auditHash, digest, canonical } from "./crypto";
import { securityCategory, maskedPhone } from "./security-catalog";
import { enforceSecurity } from "./security-enforcement";
import { workbookParts, worksheet } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { receiptPdf } from "./finance-pdf";
import type { AuthRequest } from "./security";
import * as D from "./security-dto";
const safe = (v: unknown) => {
  const out: Record<string, unknown> = {};
  if (v && typeof v === "object" && !Array.isArray(v))
    for (const [k, x] of Object.entries(v))
      if (
        [
          "status",
          "active",
          "role",
          "version",
          "canRead",
          "canWrite",
          "canExport",
          "canCorrect",
          "canReopen",
          "operation",
          "state",
          "count",
          "total",
          "read",
          "export",
          "module",
          "kind",
          "method",
          "quarter",
          "enabled",
          "mustChangePassword",
        ].includes(k) &&
        (["string", "number", "boolean"].includes(typeof x) || x === null)
      )
        out[k] = typeof x === "string" ? x.slice(0, 100) : x;
  return out;
};
@Injectable()
export class SecurityAudit {
  constructor(readonly core: SecurityCore) {}
  async rows(
    tx: any,
    r: AuthRequest,
    q: D.SecurityQuery,
    securityOnly = false,
    limit = 10001,
    snapshot?: bigint,
    id?: string,
  ) {
    const from = q.from ? new Date(q.from + "T00:00:00+05:00") : null,
      to = q.to
        ? new Date(new Date(q.to + "T00:00:00+05:00").getTime() + 86400000)
        : null;
    if (
      (from && !Number.isFinite(from.getTime())) ||
      (to && !Number.isFinite(to.getTime())) ||
      (from && to && from > to)
    )
      throw new SecurityError("Sana oralig‘ini tekshiring.");
    const rows = (await tx.$queryRaw(
      Prisma.sql`SELECT a.* FROM "AuditEvent" a WHERE (EXISTS(SELECT 1 FROM "User" u WHERE u.id=a."actorId" AND u."schoolId"=${r.actor.schoolId}) OR a."actorId" IS NULL AND ${r.actor.schoolId}='school') ${snapshot !== undefined ? Prisma.sql`AND a.sequence<=${snapshot}` : Prisma.empty} ${id ? Prisma.sql`AND a.id=${id}::uuid` : Prisma.empty} ${q.userId ? Prisma.sql`AND a."actorId"=${q.userId}::uuid` : Prisma.empty} ${q.entity ? Prisma.sql`AND a."entityId"=${q.entity}` : Prisma.empty} ${from ? Prisma.sql`AND a."createdAt">=${from}` : Prisma.empty} ${to ? Prisma.sql`AND a."createdAt"<${to}` : Prisma.empty} ${r.technicalAdmin ? Prisma.sql`AND a.action ~ '^(USER_(CREATED|SECURITY_CHANGED)|LOGIN|LOGOUT|MFA_|ACCESS_DENIED|STAFF_(CREATED|UPDATED|CABINET_CREATED|LOGIN_CARDS_CREATED|LOGIN_CARDS_DOWNLOADED)|STUDENT_|GUARDIAN_|PARENT_(CREATED|UPDATED|ATTACHED)|CLASS_|TEACHING_GROUP_|TIMETABLE_(SAVED|RESET)|EXAM_(CREATED|UPDATED|QUESTION_)|DISCIPLINE_|BULLETIN_|KPI_STUDIO_(TEMPLATE_|CYCLE_CREATED|ASSIGNED|RATED|STAGE_))'` : Prisma.empty} ${q.search ? Prisma.sql`AND (a."actorName" ILIKE ${"%" + q.search + "%"} OR a."entityId" ILIKE ${"%" + q.search + "%"} OR a.action ILIKE ${"%" + q.search + "%"})` : Prisma.empty} ORDER BY a.sequence DESC LIMIT ${limit}`,
    )) as any[];
    if (rows.length === limit)
      throw new SecurityError(
        "Tarix katta. Davr yoki obyekt filtri bilan toraytiring.",
        413,
      );
    const meta = await tx.securityAuditMeta.findMany({
        where: {
          schoolId: r.actor.schoolId,
          auditId: { in: rows.map((x) => x.id) },
        },
      }),
      items = rows
        .filter(
          (x) => !securityOnly || securityCategory(x.action) === "security",
        )
        .filter(
          (x) =>
            !q.tab || q.tab === "all" || securityCategory(x.action) === q.tab,
        )
        .map((x) => {
          const m = meta.find((m: any) => m.auditId === x.id),
            preview = r.technicalAdmin ? null : auditPreview(x);
          return {
            id: x.id,
            sequence: x.sequence.toString(),
            createdAt: x.createdAt,
            actorId: x.actorId,
            actorName: x.actorName,
            actorRole: x.actorRole,
            action: x.action,
            entityId: x.entityId,
            category: securityCategory(x.action),
            object: r.technicalAdmin ? "Amal" : securityOnly ? "Xavfsizlik hodisasi" : preview!.object,
            summary: r.technicalAdmin ? "Amal qayd etildi" : securityOnly
              ? "Xavfsizlik amali qayd etildi"
              : /^FINANCE_/.test(x.action)
                ? "Moliyaviy amal · tafsilotda qayta tasdiq talab qilinadi"
                : preview!.summary,
            ip: m?.ipMasked ?? "Qayd etilmagan",
            device: m?.device ?? "Qayd etilmagan",
            result:
              m?.result ??
              (/DENIED|REJECT|FAILED/.test(x.action) ? "DENIED" : "SUCCESS"),
            reason: securityOnly || r.technicalAdmin ? null : x.reason,
            before: securityOnly || r.technicalAdmin ? null : safe(x.before),
            after: securityOnly || r.technicalAdmin ? null : safe(x.after),
          };
        });
    return items;
  }
  list(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(r, async (tx, a) => {
      if (!a.auditRead) throw new ForbiddenException();
      const rows = await this.rows(tx, r, q, !a.director&&!a.admin),
        total = rows.length,
        last = await tx.securityCheckpoint.findFirst({
          where: { schoolId: r.actor.schoolId },
          orderBy: { day: "desc" },
        });
      let signature = false;
      if (last) {
        signature =
          last.signature ===
          digest(
            "security-checkpoint:" +
              canonical({
                schoolId: last.schoolId,
                day: last.day,
                sequence: last.sequence.toString(),
                hash: last.hash,
              }),
          );
      }
      await this.core.record(tx, r, "AUDIT_VIEWED", r.actor.schoolId, {
        category: q.tab ?? "all",
        count: Math.min(25, total),
        securityOnly: !a.director&&!a.admin,
      });
      return {
        items: rows.slice((q.page - 1) * 25, q.page * 25),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        checkpoint: last
          ? { day: last.day, sequence: last.sequence.toString(), signature }
          : null,
        securityOnly: !a.director&&!a.admin,
        metrics: [
          { label: "Topilgan yozuvlar", value: total },
          {
            label: "Rad etilgan",
            value: rows.filter((x) => x.result === "DENIED").length,
            tone: "red",
          },
          { label: "Saqlash muddati", value: "10 yil" },
          {
            label: "Kunlik imzo",
            value: signature ? "Tekshirildi" : "Kutilmoqda",
            tone: signature ? "green" : undefined,
          },
        ],
      };
    });
  }
  async detail(r: AuthRequest, id: string) {
    await enforceSecurity(this.core.db, r, true);
    return this.core.run(r, async (tx, a) => {
      if (!a.auditRead) throw new ForbiddenException();
      const rows = await this.rows(
          tx,
          r,
          Object.assign(new D.SecurityQuery(), {}),
          !a.director&&!a.admin,
          2,
          undefined,
          id,
        ),
        row = rows.find((x) => x.id === id);
      if (!row) throw new NotFoundException();
      if (a.director) {
        const raw = await tx.auditEvent.findUnique({
            where: { id },
            select: { before: true, after: true },
          }),
          details = (value: any) => {
            const out: Record<string, unknown> = { ...safe(value) };
            if (value && typeof value === "object") {
              for (const key of [
                "amount",
                "total",
                "debtDelta",
                "cashDelta",
                "score",
              ])
                if (
                  typeof value[key] === "number" ||
                  (typeof value[key] === "string" &&
                    /^-?\d{1,18}(\.\d{1,2})?$/.test(value[key]))
                )
                  out[key] = value[key];
              if (Array.isArray(value.marks))
                for (const [i, mark] of value.marks.slice(0, 100).entries()) {
                  const item = mark as any;
                  for (const side of ["before", "after"])
                    if (item[side] && typeof item[side].score === "number")
                      out["baho_" + (i + 1) + "_" + side] = item[side].score;
                }
            }
            return out;
          };
        row.before = details(raw?.before);
        row.after = details(raw?.after);
      }
      await this.core.record(tx, r, "AUDIT_DETAIL_VIEWED", id, {
        category: row.category,
      });
      return row;
    });
  }
  async history(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(
      r,
      async (tx, a) => {
        const where = { actorId: r.actor.id },
          items = await tx.auditEvent.findMany({
            where,
            select: { id: true, action: true, entityId: true, createdAt: true },
            take: 25,
            skip: (q.page - 1) * 25,
            orderBy: { sequence: "desc" },
          }),
          total = await tx.auditEvent.count({ where });
        await this.core.record(tx, r, "OWN_ACTIVITY_VIEWED", r.actor.id, {
          count: items.length,
        });
        return { items, total, page: q.page, hasNext: q.page * 25 < total };
      },
      "personal",
    );
  }
  reveal(r: AuthRequest, id: string, b: D.SecurityReason) {
    return this.core.run(
      r,
      async (tx, a) => {
        const parentGrant = a.grants.find((g) => g.module === "parents");
        if (!parentGrant?.read || parentGrant.fields.guardianPhone === "HIDDEN")
          throw new ForbiddenException();
        if (!a.deputy) {
          const today = dateOnly(schoolToday());
          if (
            r.actor.role !== "TEACHER" ||
            !(await tx.studentGuardian.count({
              where: {
                schoolId: r.actor.schoolId,
                guardianId: id,
                validFrom: { lte: new Date() },
                OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
                student: {
                  status: { in: ["ACTIVE", "PROBATION", "PAUSED"] },
                  enrollments: {
                    some: {
                      startDate: { lte: today },
                      endDate: { gt: today },
                      schoolClass: {
                        active: true,
                        academicYear: { status: "ACTIVE" },
                        homeroomTeacher: {
                          userId: r.actor.id,
                          active: true,
                          kind: "TEACHER",
                          employmentStatus: { in: ["ACTIVE", "PROBATION"] },
                          startDate: { lte: today },
                          OR: [{ endDate: null }, { endDate: { gte: today } }],
                        },
                      },
                    },
                  },
                },
              },
            }))
          )
            throw new ForbiddenException();
        }
        const g = await tx.guardian.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            active: true,
            deletedAt: null,
            mergedIntoId: null,
          },
          select: { id: true, phone: true },
        });
        if (!g) throw new NotFoundException();
        const row = await tx.securityReveal.create({
          data: {
            schoolId: r.actor.schoolId,
            userId: r.actor.id,
            sessionId: r.sessionId,
            guardianId: id,
            reason: b.reason,
            expiresAt: new Date(Date.now() + 10 * 60000),
          },
        });
        await this.core.record(
          tx,
          r,
          "PHONE_REVEALED",
          row.id,
          { guardianId: id, expiresAt: row.expiresAt },
          b.reason,
        );
        return { phone: g.phone, expiresAt: row.expiresAt };
      },
      "personal",
    );
  }
  async export(r: AuthRequest, b: D.SecurityExport) {
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.director) throw new ForbiddenException();
        await enforceDailyExportQuota(tx,r.actor);
        const approved = b.approvalId
            ? await tx.securityChange.findFirst({
                where: {
                  id: b.approvalId,
                  schoolId: r.actor.schoolId,
                  ownerId: r.actor.id,
                  ownerVersion: r.actor.securityVersion,
                  kind: "EXPORT",
                  state: "APPROVED",
                  expiresAt: { gt: new Date() },
                },
              })
            : null,
          proposal = approved?.payload as any;
        const snapshot = proposal?.snapshot
          ? BigInt(proposal.snapshot)
          : ((
              await tx.auditEvent.findFirst({
                orderBy: { sequence: "desc" },
                select: { sequence: true },
              })
            )?.sequence ?? 0n);
        const query = Object.assign(new D.SecurityQuery(), {
          from: b.from,
          to: b.to,
        });
        let rows: any[] = [];
        if (b.section === "audit")
          rows = await this.rows(tx, r, query, false, 10001, snapshot);
        else if (b.section === "users")
          rows = await tx.user.findMany({
            where: { schoolId: r.actor.schoolId },
            select: { id: true, name: true, role: true, active: true },
            take: 10001,
            orderBy: { name: "asc" },
          });
        else
          rows = await tx.session.findMany({
            where: {
              user: { schoolId: r.actor.schoolId },
              expiresAt: { gt: new Date() },
            },
            select: {
              id: true,
              device: true,
              createdAt: true,
              lastSeenAt: true,
            },
            take: 10001,
          });
        if (rows.length > 10000 || (b.format === "PDF" && rows.length > 500))
          throw new SecurityError(
            "Eksport hajmi katta. PDF 500, Excel 10 000 qatorgacha.",
            413,
          );
        const fingerprint = digest(
          "security-export:" +
            canonical({
              section: b.section,
              format: b.format,
              from: b.from ?? null,
              to: b.to ?? null,
              rows: rows.map((x) => ({
                id: x.id,
                version: x.version ?? x.sequence ?? null,
              })),
              reason: b.reason,
            }),
        );
        if (b.section === "audit" || rows.length > 500) {
          const approval = approved;
          if (!approval)
            return this.core.change(
              tx,
              r,
              "EXPORT",
              b.section,
              {
                fingerprint,
                section: b.section,
                format: b.format,
                from: b.from ?? null,
                to: b.to ?? null,
                snapshot: snapshot.toString(),
                rows: rows.length,
              },
              b.reason,
            );
          if ((approval.payload as any).fingerprint !== fingerprint)
            throw new SecurityError(
              "Eksport mazmuni o‘zgargan. Yangi tasdiq kerak.",
              409,
            );
          await tx.securityChange.update({
            where: { id: approval.id },
            data: { state: "COMPLETED", version: { increment: 1 } },
          });
          await this.core.record(
            tx,
            r,
            "EXPORT_APPROVAL_CONSUMED",
            approval.id,
            { section: b.section },
            b.reason,
          );
        }
        const code = digest("watermark:" + r.actor.id + ":" + Date.now())
            .slice(0, 12)
            .toUpperCase(),
          watermark =
            r.actor.name +
            " · " +
            new Intl.DateTimeFormat("uz-UZ", {
              timeZone: "Asia/Tashkent",
              dateStyle: "short",
              timeStyle: "medium",
            }).format(new Date()) +
            " · WM-" +
            code;
        const table = rows.map((x) =>
          b.section === "audit"
            ? [
                x.createdAt?.toISOString() ?? "",
                x.actorName,
                x.action,
                x.entityId,
                x.summary,
                x.ip,
                x.result,
              ]
            : b.section === "users"
              ? [x.id, x.name, x.role, x.active ? "Faol" : "Bloklangan"]
              : [
                  x.id,
                  x.device,
                  x.createdAt?.toISOString() ?? "",
                  x.lastSeenAt?.toISOString() ?? "",
                ],
        );
        const bytes =
          b.format === "PDF"
            ? await receiptPdf(
                [
                  "Xavfsizlik · " + b.section,
                  watermark,
                  ...table.map((x) => x.join(" · ")),
                ],
                { footer: watermark, maxLines: 1100, maxWrapped: 10000 },
              )
            : await zipParts(
                workbookParts([
                  {
                    name: "Hisobot",
                    xml: worksheet(
                      [
                        ["Xavfsizlik · " + b.section],
                        [watermark],
                        [],
                        ...table,
                      ],
                      b.section === "audit"
                        ? [24, 24, 28, 40, 70, 20, 20]
                        : [40, 30, 30, 30],
                    ),
                  },
                ]),
              );
        await this.core.record(
          tx,
          r,
          "EXPORT_CREATED",
          code,
          {
            section: b.section,
            format: b.format,
            rows: rows.length,
            watermark: code,
          },
          b.reason,
        );
        return {
          bytes,
          mime:
            b.format === "PDF"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          name:
            "xavfsizlik-" +
            b.section +
            "." +
            (b.format === "PDF" ? "pdf" : "xlsx"),
        };
      },
      "director",
    );
  }
}
