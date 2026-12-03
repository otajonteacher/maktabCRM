import { Prisma } from "@prisma/client";
import { securityContext } from "./security-context";
import { SecurityError, securityRoleOf } from "./security-policy";
export class SecurityApprovalNeeded extends Error {
  constructor(
    readonly requestHash: string,
    readonly rows: number | null,
    readonly label: string,
    readonly accountantFinanceReport = false,
  ) {
    super("SECURITY_APPROVAL_REQUIRED");
  }
}
export async function checkSecurityExport(
  tx: Prisma.TransactionClient,
  entry: { action: string; after?: unknown },
) {
  const c = securityContext.getStore();
  if (
    !c?.exporting ||
    !c.actorId ||
    !c.sessionId ||
    !c.schoolId ||
    entry.action.startsWith("SECURITY_") ||
    !/(?:EXPORTED|DOWNLOADED|PRINTED|EXPORT_CREATED|EXPORT_COMPLETED|EXPORT_FILE|EXPORT_PREPARED)/.test(
      entry.action,
    )
  )
    return;
  await tx.$queryRaw`SELECT set_config('app.security_actor',${c.actorId},true),set_config('app.security_school',${c.schoolId},true),set_config('app.security_session',${c.sessionId},true)`;
  const after = entry.after as Record<string, unknown> | undefined,
    counts = ["rowCount", "rows", "count", "students", "records"]
      .map((k) => after?.[k])
      .filter(
        (x): x is number =>
          typeof x === "number" && Number.isSafeInteger(x) && x >= 0,
      ),
    rows = counts.length
      ? Math.max(...counts)
      : entry.action.includes("RECEIPT")
        ? 1
        : (c.generatedRows ?? null);
  await enforceDailyExportQuota(tx, {
    id: c.actorId,
    schoolId: c.schoolId,
    role: c.actorRole ?? '',
  });
  const now = new Date();
  // Credential distribution is an explicit director workflow with owner-scoped,
  // expiring packages for up to 10k parents; the approved card routes need no reproof.
  // General personal/financial exports retain their two-person 500-row limit.
  const parentCards = c.actorRole === "DIRECTOR" && c.method === "POST" &&
    c.path === "/parent-access/packages/export" && entry.action === "PARENT_CARDS_EXPORTED" &&
    rows !== null && rows <= 10000;
  const accountantFinanceReport = c.actorRole === "ACCOUNTANT" &&
    /^\/finance\/(?:desk\/(?:export|statements)(?:\/|$)|export(?:\/|$))/.test(c.path ?? "");
  if (accountantFinanceReport || rows === null || (rows > 500 && !parentCards)) {
    const approval = await tx.securityChange.findFirst({
      where: {
        schoolId: c.schoolId,
        ownerId: c.actorId,
        ownerVersion: c.securityVersion,
        kind: "LEGACY_EXPORT",
        state: "APPROVED",
        expiresAt: { gt: now },
        payload: { path: ["requestHash"], equals: c.requestHash! },
      },
      orderBy: { createdAt: "desc" },
    });
    const p = approval?.payload as any;
    if (!approval || p.requestHash !== c.requestHash || p.rows !== rows)
      throw new SecurityApprovalNeeded(c.requestHash!, rows, entry.action, accountantFinanceReport);
    const claimed = await tx.securityChange.updateMany({
      where: { id: approval.id, state: "APPROVED", version: approval.version },
      data: { state: "COMPLETED", version: { increment: 1 } },
    });
    if (!claimed.count)
      throw new SecurityApprovalNeeded(c.requestHash!, rows, entry.action, accountantFinanceReport);
    const { audit } = await import("./audit");
    await audit(tx, {
      actorId: c.actorId,
      actorName: c.actorName!,
      actorRole: c.actorRole!,
      action: "SECURITY_EXPORT_APPROVAL_CONSUMED",
      entityId: approval.id,
      after: { rows },
      reason: c.exportReason,
    });
  }
  const { audit } = await import("./audit");
  await audit(tx, {
    actorId: c.actorId,
    actorName: c.actorName!,
    actorRole: c.actorRole!,
    action: "SECURITY_FILE_DELIVERED",
    entityId: c.requestHash!.slice(0, 32),
    after: { rows, source: entry.action },
    reason: c.exportReason,
  });
}

// Only the server-resolved director and deputy profiles are exempt. An ordinary
// ASSISTANT (or a client-supplied role field) must never receive this exemption.
export async function enforceDailyExportQuota(
  tx: Prisma.TransactionClient,
  actor: { id: string; schoolId: string; role: string },
) {
  if (['DIRECTOR','DEPUTY'].includes(await securityRoleOf(tx,actor))) return;
  const now = new Date(),
    day = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Tashkent",
    }).format(now),
    from = new Date(day + "T00:00:00+05:00");
  if (
    (await tx.auditEvent.count({
      where: {
        actorId: actor.id,
        action: {
          in: [
            "SECURITY_EXPORT_CREATED",
            "SECURITY_FILE_DELIVERED",
            "SECURITY_INVITE_EXPORT_CREATED",
          ],
        },
        createdAt: { gte: from },
      },
    })) >= 5
  )
    throw new SecurityError("Kunlik eksport limiti — 5 ta.", 429);
}
