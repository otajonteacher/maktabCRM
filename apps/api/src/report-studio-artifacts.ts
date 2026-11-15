import {sessionIdleMs} from './security-policy';
import {securityContext} from "./security-context";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { ReportStudio } from "./report-studio";
import type { AuthRequest } from "./security";
import {
  StudioExport,
  StudioOpenSaved,
  StudioQuery,
  StudioSave,
  StudioShare,
} from "./report-studio-dto";
import type {
  StudioBuild,
  StudioData,
  StudioPanel,
  StudioRow,
} from "./report-studio-types";
import { canonical, decrypt, digest, encrypt, equal, token } from "./crypto";
import { ReportError } from "./reports";
import { cap, maskPhone } from "./report-studio-utils";
import { receiptPdf } from "./finance-pdf";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";

const queryKeys = [
  "section",
  "tab",
  "academicYearId",
  "termId",
  "classId",
  "groupId",
  "subjectId",
  "teacherId",
  "from",
  "to",
  "studentId",
  "examId",
  "walletId",
  "search",
  "grade",
  "staffType",
  "compare",
  "teachingOnly",
] as const;
export function queryOnly(q: StudioQuery) {
  return Object.fromEntries(
    queryKeys
      .filter((k) => q[k] !== undefined && q[k] !== "")
      .map((k) => [k, q[k]]),
  );
}
export function maskReport(
  source: StudioData,
  masked: boolean,
  maskNames = true,
): StudioData {
  const report = structuredClone(source);
  if (masked)
    for (const panel of report.panels)
      for (const row of panel.rows ?? [])
        for (const key of Object.keys(row)) {
          if (/phone/i.test(key) && typeof row[key] === "string")
            row[key] = maskPhone(String(row[key]));
          if (
            maskNames &&
            key === "guardianName" &&
            row[key] &&
            row[key] !== "—"
          )
            row[key] = String(row[key])
              .split(/\s+/)
              .filter(Boolean)
              .map((x) => x[0] + ".")
              .join(" ");
        }
  return report;
}
function display(v: unknown, kind?: string) {
  return v === null || v === undefined
    ? "—"
    : kind === "money"
      ? new Prisma.Decimal(String(v)).toFixed(2) + " UZS"
      : kind === "percent"
        ? String(v) + "%"
        : String(v);
}
function panelRows(panel: StudioPanel) {
  if (panel.columns)
    return {
      columns: panel.columns.map((c) => c.label),
      rows: (panel.rows ?? []).map((row) =>
        panel.columns!.map((c) => display(row[c.key], c.kind)),
      ),
    };
  if (panel.items) {
    const series = panel.series ?? [];
    return {
      columns: [
        "Nomi",
        ...(series.length ? series.map((s) => s.label) : ["Qiymat"]),
      ],
      rows: panel.items.map((item) => {
        let raw: Record<string, string> | null = null;
        if (series.length && item.display?.startsWith("{")) {
          try {
            raw = JSON.parse(item.display);
          } catch {}
        }
        return [
          item.name,
          ...(series.length
            ? series.map((s) => raw?.[s.key] ?? display(item.values?.[s.key]))
            : [item.display ?? display(item.value)]),
        ];
      }),
    };
  }
  return {
    columns: ["Nomi", "Qiymat"],
    rows: (panel.rows ?? []).map((row) => [
      String(row.name ?? ""),
      display(row.value),
    ]),
  };
}
async function renderBytes(report: StudioData, q: StudioExport) {
  const data = maskReport(report, q.masked),
    panels = data.panels.map((p) => ({ title: p.title, ...panelRows(p) })),
    count = panels.reduce((n, p) => n + p.rows.length, 0),
    max = q.format === "xlsx" ? 5000 : 1000;
  if (count > max)
    throw new ReportError(
      `Eksport hajmi katta. ${q.format === "xlsx" ? "Excel 5 000" : "PDF/chop etish 1 000"} qatorgacha; filtrlarni toraytiring.`,
      413,
    );
  const tab = data.tabs.find((t) => t.id === data.tab)?.label ?? data.tab;
  const meta = [
    ["Hisobot", data.title],
    ["Tab", tab],
    ["Davr", data.from + " — " + data.to],
    ["Kesim sanasi", data.asOf],
    ["Filtrlar", data.filterLabels.join(" · ")],
    [
      "Tayyorlangan",
      new Date(data.generatedAt).toLocaleString("uz-UZ", {
        timeZone: "Asia/Tashkent",
      }),
    ],
    ["Telefon / ota-ona", "Telefonlar niqoblangan"],
    [
      "Nusxa",
      data.period.frozen
        ? `${data.period.revision}-nusxa · ${data.period.capturedAt}`
        : "Joriy",
    ],
    ["Manba holati", data.period.stale ? "Qayta hisoblash kerak" : "Amaldagi"],
    ...data.metrics.map((m) => [
      m.label,
      display(m.value, m.kind),
      m.note ?? "",
    ]),
    ...data.notes.map((n) => ["Izoh", n]),
  ];
  let bytes: Buffer;
  try {
    if (q.format === "xlsx")
      bytes = await zipParts(
        workbookParts([
          {
            name: "Hisobot haqida",
            xml: worksheet(meta, [32, 72, 50], 4 * 1024 * 1024),
          },
          ...panels
            .filter((p) => p.rows.length)
            .map((p, i) => ({
              name: ("" + (i + 1) + " " + p.title)
                .slice(0, 31)
                .replace(/[\[\]:*?/\\]/g, " "),
              xml: worksheet(
                [p.columns, ...p.rows],
                p.columns.map(() => 26),
                8 * 1024 * 1024,
              ),
            })),
        ]),
      );
    else
      bytes = await receiptPdf(
        [
          data.title + " · " + tab,
          ...meta.slice(2).map((row) => row.join(" · ")),
          ...panels
            .filter((p) => p.rows.length)
            .flatMap((p) => [
              p.title,
              p.columns.join(" | "),
              ...p.rows.map((row) =>
                row.map((v, i) => (p.columns[i] ?? "") + ": " + v).join(" · "),
              ),
            ]),
          ...(data.tab === "ledger"
            ? [
                "",
                "Sinf rahbari: ____________________",
                "O‘quv ishlari bo‘yicha direktor o‘rinbosari: ____________________",
                "Direktor: ____________________",
                "Sana: ____________________",
              ]
            : []),
        ],
        { footer: "Maktab · Hisobotlar", maxLines: 1100, maxWrapped: 12000 },
      );
  } catch (e) {
    if (e instanceof RangeError)
      throw new ReportError("Hujjat hajmi katta. Filtrlarni toraytiring.", 413);
    throw e;
  }
  if (bytes.length > 12 * 1024 * 1024)
    throw new ReportError("Hujjat hajmi katta. Filtrlarni toraytiring.", 413);
  return { bytes, count };
}
export async function exportReport(
  s: ReportStudio,
  r: AuthRequest,
  q: StudioExport,
) {
  return s.run(r, async (tx) => {
    const b = await s.prepare(tx, r, q),
      report = await s.frozen(b);
    if (!report.canExport) throw new ForbiddenException();
    if (q.background) {
      const pending = await tx.reportExportJob.findMany({
        where: {
          schoolId: r.actor.schoolId,
          actorId: r.actor.id,
          status: { in: ["PENDING", "RUNNING"] },
        },
        take: 5,
      });
      for (const p of pending)
        if (p.expiresAt <= new Date() || p.sessionId !== r.sessionId) {
          await tx.reportExportJob.update({
            where: { id: p.id },
            data: { status: "FAILED", encrypted: null, failure: "EXPIRED" },
          });
          await s.record(tx, r, "REPORT_EXPORT_EXPIRED", p.id, {
            status: "FAILED",
          });
        } else
          throw new ReportError("Oldingi fon eksporti hali bajarilmoqda.", 429);
      if (
        (await tx.reportExportJob.count({
          where: {
            schoolId: r.actor.schoolId,
            actorId: r.actor.id,
            createdAt: { gte: new Date(Date.now() - 3600000) },
          },
        })) >= 10
      )
        throw new ReportError(
          "Bir soatda 10 ta fon eksportigacha. Biroz kuting.",
          429,
        );
      const id = randomUUID(),
        job = await tx.reportExportJob.create({
          data: {
            id,
            schoolId: r.actor.schoolId,
            actorId: r.actor.id,
            sessionId: r.sessionId,
            securityVersion: r.actor.securityVersion,
            scopeHash: b.a.scopeHash,
            query: {
              ...queryOnly(b.q),
              academicYearId: b.c.year.id,
              from: b.c.from,
              to: b.c.to,
            } as Prisma.InputJsonValue,
            format: q.format,
            masked: q.masked,
            status: "PENDING",
            expiresAt: new Date(Date.now() + 3600000),
          },
        });
      await s.record(tx, r, "REPORT_EXPORT_QUEUED", id, {
        section: b.q.section,
        tab: b.q.tab!,
        format: q.format,
        masked: q.masked,
      });
      return {
        job: {
          id: job.id,
          status: job.status,
          expiresAt: job.expiresAt.toISOString(),
        },
      };
    }
    const result = await renderBytes(report, q);
    await s.record(
      tx,
      r,
      q.format === "print" ? "REPORT_PRINTED" : "REPORT_EXPORTED",
      randomUUID(),
      {
        section: b.q.section,
        tab: b.q.tab!,
        format: q.format,
        masked: q.masked,
        from: report.from,
        to: report.to,
        rows: result.count,
        snapshotId: report.period.snapshotId ?? null,
      },
    );
    return { ...result, format: q.format };
  });
}
export async function processJobs(s: ReportStudio) {
  const jobs = await s.db.$queryRaw<
    { id: string; actorId: string; sessionId: string; schoolId: string }[]
  >`SELECT * FROM report_pending_jobs()`;
  for (const job of jobs) {
    const session = await s.db.session.findUnique({
      where: { id: job.sessionId },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            login: true,
            schoolId: true,
            role: true,
            active: true,
            securityVersion: true,
            mustChangePassword: true,
          },
        },
      },
    });
    const u = session?.user;
    if (
      !session ||
      !u?.active ||
      u.mustChangePassword ||
      session.expiresAt <= new Date() ||
      session.lastSeenAt.getTime() < Date.now() - await sessionIdleMs(s.db,u) ||
      session.securityVersion !== u.securityVersion ||
      u.id !== job.actorId ||
      u.schoolId !== job.schoolId
    )
      continue;
    const r = {
      actor: {
        id: u.id,
        name: u.name,
        login: u.login,
        schoolId: u.schoolId,
        role: u.role,
        securityVersion: u.securityVersion,
      },
      sessionId: session.id,
    } as AuthRequest;
    try {
      await s.run(r, async (tx) => {
        const stored = await tx.reportExportJob.findFirst({
          where: {
            id: job.id,
            actorId: u.id,
            schoolId: u.schoolId,
            status: { in: ["PENDING", "RUNNING"] },
            expiresAt: { gt: new Date() },
          },
        });
        if (!stored) return;
        const q = Object.assign(new StudioExport(), stored.query, {
            format: stored.format,
            masked: stored.masked,
            background: false,
          }),
          b = await s.prepare(tx, r, q);
        if (
          b.a.scopeHash !== stored.scopeHash ||
          stored.securityVersion !== u.securityVersion
        )
          throw new ForbiddenException();
        const report = await s.frozen(b);
        if (!report.canExport) throw new ForbiddenException();
        await tx.reportExportJob.update({
          where: { id: stored.id },
          data: { status: "RUNNING" },
        });
        const result = await securityContext.run({actorId:u.id,actorName:u.name,actorRole:u.role,schoolId:u.schoolId,sessionId:session.id,securityVersion:u.securityVersion,device:"Background report",path:"/reports/studio/exports/"+stored.id+"/file",method:"GET"},()=>renderBytes(report,q));
        await tx.reportExportJob.update({
          where: { id: stored.id },
          data: {
            status: "READY",
            encrypted: encrypt(
              JSON.stringify({
                purpose: "report-export",
                id: stored.id,
                bytes: result.bytes.toString("base64"),rows:result.count,
              }),
            ),
            failure: null,
          },
        });
        await s.record(tx, r, "REPORT_EXPORT_READY", stored.id, {
          section: q.section,
          tab: q.tab!,
          format: q.format,
          masked: q.masked,
          rows: result.count,
        });
      });
    } catch {
      try {
        await s.run(r, async (tx) => {
          const row = await tx.reportExportJob.findFirst({
            where: { id: job.id, actorId: u.id, schoolId: u.schoolId },
          });
          if (!row || row.status === "READY") return;
          await tx.reportExportJob.update({
            where: { id: row.id },
            data: {
              status: "FAILED",
              encrypted: null,
              failure: "RETRY_REQUIRED",
            },
          });
          await s.record(tx, r, "REPORT_EXPORT_FAILED", row.id, {
            status: "FAILED",
          });
        });
      } catch {
        /* A revoked session cannot retrieve the artifact. */
      }
    }
  }
}
export async function exportJobs(s: ReportStudio, r: AuthRequest) {
  return s.run(r, async (tx) => {
    const expired = await tx.reportExportJob.findMany({
      where: {
        schoolId: r.actor.schoolId,
        actorId: r.actor.id,
        expiresAt: { lte: new Date() },
        OR: [
          { encrypted: { not: null } },
          { status: { in: ["PENDING", "RUNNING"] } },
        ],
      },
      select: { id: true },
      take: 101,
    });
    cap(expired, 100);
    for (const row of expired) {
      await tx.reportExportJob.update({
        where: { id: row.id },
        data: { status: "FAILED", encrypted: null, failure: "EXPIRED" },
      });
      await s.record(tx, r, "REPORT_EXPORT_EXPIRED", row.id, {
        status: "FAILED",
      });
    }
    const rows = await tx.reportExportJob.findMany({
      where: {
        schoolId: r.actor.schoolId,
        actorId: r.actor.id,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
      take: 31,
    });
    cap(rows, 30);
    const items = [];
    for (const job of rows) {
      try {
        const q = Object.assign(new StudioQuery(), job.query),
          b = await s.prepare(tx, r, q);
        if (
          b.a.scopeHash !== job.scopeHash ||
          job.securityVersion !== r.actor.securityVersion ||
          !(q.section === "finance" ? b.a.financeExport : b.a.academicExport)
        )
          continue;
        items.push({
          id: job.id,
          status: job.status,
          format: job.format,
          expiresAt: job.expiresAt.toISOString(),
        });
      } catch (e) {
        if (
          !(e instanceof ForbiddenException || e instanceof NotFoundException)
        )
          throw e;
      }
    }
    return { items };
  });
}
export async function exportJob(
  s: ReportStudio,
  r: AuthRequest,
  id: string,
  file = false,
) {
  return s.run(r, async (tx) => {
    const job = await tx.reportExportJob.findFirst({
      where: { id, schoolId: r.actor.schoolId, actorId: r.actor.id },
    });
    if (!job) throw new NotFoundException();
    if (job.expiresAt <= new Date())
      throw new ReportError("Eksport muddati tugagan. Qayta yarating.", 410);
    const q = Object.assign(new StudioQuery(), job.query),
      b = await s.prepare(tx, r, q);
    if (
      b.a.scopeHash !== job.scopeHash ||
      job.securityVersion !== r.actor.securityVersion ||
      !(q.section === "finance" ? b.a.financeExport : b.a.academicExport)
    )
      throw new ForbiddenException();
    if (!file)
      return {
        id: job.id,
        status: job.status,
        format: job.format,
        expiresAt: job.expiresAt.toISOString(),
        message:
          job.status === "FAILED"
            ? "Eksport bajarilmadi. Filtr va vakolatni tekshirib qayta urinib ko‘ring."
            : null,
      };
    if (job.status !== "READY" || !job.encrypted)
      throw new ReportError("Eksport hali tayyor emas.", 409);
    let content: { purpose: string; id: string; bytes: string; rows?:number };
    try {
      content = JSON.parse(decrypt(job.encrypted));
    } catch {
      throw new ReportError("Eksportni ochib bo‘lmadi. Qayta yarating.", 409);
    }
    if (content.purpose !== "report-export" || content.id !== job.id)
      throw new ReportError("Eksport nusxasi mos emas.", 409);
    await s.record(
      tx,
      r,
      job.format === "print" ? "REPORT_PRINTED" : "REPORT_EXPORTED",
      job.id,
      {
        section: q.section,
        tab: q.tab!,
        format: job.format,
        masked: job.masked,
        background: true,rows:content.rows,
      },
    );
    return { bytes: Buffer.from(content.bytes, "base64"), format: job.format };
  });
}
export async function saveReport(
  s: ReportStudio,
  r: AuthRequest,
  q: StudioSave,
) {
  return s.run(r, async (tx) => {
    const b = await s.prepare(tx, r, q),
      report = await s.frozen(b);
    if (!report.canSave) throw new ForbiddenException();
    if (
      (await tx.reportSaved.count({
        where: { schoolId: r.actor.schoolId, ownerId: r.actor.id },
      })) >= 30
    )
      throw new ReportError(
        "30 ta saqlangan hisobot chegarasiga yetildi.",
        413,
      );
    const saved = await tx.reportSaved.create({
      data: {
        id: randomUUID(),
        schoolId: r.actor.schoolId,
        ownerId: r.actor.id,
        title: q.title.trim(),
        masked: q.masked,
        query: {
          ...queryOnly(b.q),
          academicYearId: b.c.year.id,
          from: b.c.from,
          to: b.c.to,
        } as Prisma.InputJsonValue,
      },
    });
    await s.record(tx, r, "REPORT_SAVED", saved.id, {
      section: b.q.section,
      tab: b.q.tab!,
      masked: q.masked,
    });
    return { id: saved.id, title: saved.title };
  });
}
export async function savedReports(s: ReportStudio, r: AuthRequest) {
  return s.run(r, async (tx) => {
    const shares = await tx.reportShare.findMany({
      where: {
        schoolId: r.actor.schoolId,
        recipientId: r.actor.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { savedId: true },
      take: 101,
    });
    cap(shares, 100);
    const rows = await tx.reportSaved.findMany({
      where: {
        schoolId: r.actor.schoolId,
        OR: [
          { ownerId: r.actor.id },
          { id: { in: shares.map((sh) => sh.savedId) } },
        ],
      },
      select: {
        id: true,
        title: true,
        query: true,
        ownerId: true,
        createdAt: true,
        masked: true,
      },
      orderBy: { createdAt: "desc" },
      take: 131,
    });
    cap(rows, 130);
    const out = [];
    for (const row of rows) {
      try {
        await s.prepare(tx, r, Object.assign(new StudioQuery(), row.query));
        out.push({
          id: row.id,
          title: row.title,
          owned: row.ownerId === r.actor.id,
          createdAt: row.createdAt.toISOString(),
          masked: row.masked,
          section: (row.query as Record<string, string>).section,
        });
      } catch (e) {
        if (
          !(e instanceof ForbiddenException || e instanceof NotFoundException)
        )
          throw e;
      }
    }
    return { items: out };
  });
}
export async function openSaved(
  s: ReportStudio,
  r: AuthRequest,
  id: string,
  body: StudioOpenSaved,
) {
  return s.run(r, async (tx) => {
    const saved = await tx.reportSaved.findFirst({
      where: { id, schoolId: r.actor.schoolId },
    });
    if (!saved) throw new NotFoundException();
    if (saved.ownerId !== r.actor.id) {
      const share = body.shareId
        ? await tx.reportShare.findFirst({
            where: {
              id: body.shareId,
              savedId: id,
              schoolId: r.actor.schoolId,
              recipientId: r.actor.id,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
          })
        : null;
      if (
        !share ||
        !body.token ||
        !equal(share.tokenHash, digest("report-share:" + body.token))
      )
        throw new NotFoundException();
    }
    const q = Object.assign(new StudioQuery(), saved.query),
      b = await s.prepare(tx, r, q),
      report = maskReport(await s.frozen(b), true, false);
    await s.record(tx, r, "REPORT_SAVED_OPENED", saved.id, {
      section: q.section,
      tab: q.tab!,
      shared: saved.ownerId !== r.actor.id,
    });
    return {
      title: saved.title,
      query: queryOnly(b.q),
      masked: saved.masked,
      shared: saved.ownerId !== r.actor.id,
      report,
    };
  });
}
export async function shareReport(
  s: ReportStudio,
  r: AuthRequest,
  id: string,
  body: StudioShare,
) {
  return s.run(
    r,
    async (tx) => {
      const saved = await tx.reportSaved.findFirst({
        where: { id, schoolId: r.actor.schoolId, ownerId: r.actor.id },
      });
      if (!saved) throw new NotFoundException();
      const query = Object.assign(new StudioQuery(), saved.query),
        b = await s.prepare(tx, r, query);
      if (b.a.mode === "PERSONAL") throw new ForbiddenException();
      const targetIds = [...new Set(body.recipientIds)];
      if (!targetIds.length)
        throw new ReportError("Kamida bitta qabul qiluvchini tanlang.", 400);
      const people = await tx.user.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: targetIds, not: r.actor.id },
          active: true,
          role: { in: ["DIRECTOR", "ACCOUNTANT", "ASSISTANT", "TEACHER"] },
        },
        select: {
          id: true,
          name: true,
          role: true,
          schoolId: true,
          login: true,
          securityVersion: true,
        },
      });
      if (people.length !== targetIds.length) throw new NotFoundException();
      const links = [];
      for (const person of people) {
        try {
          await s.prepare(
            tx,
            { actor: person, sessionId: r.sessionId } as AuthRequest,
            query,r,
          );
        } catch (e) {
          if (e instanceof ForbiddenException || e instanceof NotFoundException)
            throw new ReportError(
              "Qabul qiluvchida bu hisobotni ko‘rish vakolati yo‘q.",
              400,
            );
          throw e;
        }
        const secret = token(),
          row = await tx.reportShare.create({
            data: {
              id: randomUUID(),
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              savedId: id,
              recipientId: person.id,
              tokenHash: digest("report-share:" + secret),
              expiresAt: new Date(Date.now() + body.hours * 3600000),
            },
          });
        await s.record(tx, r, "REPORT_SHARED", row.id, {
          savedId: id,
          recipientId: person.id,
          expiresAt: row.expiresAt.toISOString(),
        });
        links.push({
          id: row.id,
          recipientId: person.id,
          name: person.name,
          path:
            "/dashboard/reports/" +
            query.section +
            "?saved=" +
            id +
            "#share=" +
            row.id +
            "." +
            secret,
          expiresAt: row.expiresAt.toISOString(),
        });
      }
      return { links };
    },
    body.recipientIds,
  );
}
export async function revokeShare(s: ReportStudio, r: AuthRequest, id: string) {
  return s.run(r, async (tx) => {
    const share = await tx.reportShare.findFirst({
      where: { id, schoolId: r.actor.schoolId, ownerId: r.actor.id },
    });
    if (!share) throw new NotFoundException();
    await tx.reportShare.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    await s.record(tx, r, "REPORT_SHARE_REVOKED", id, {
      savedId: share.savedId,
    });
    return { revoked: true };
  });
}
