import { Prisma } from "@prisma/client";
import { digest } from "./crypto";
import { audit } from "./audit";
// The password/MFA transaction has just authenticated this principal. Grant a
// bounded read confirmation to other eligible roles for that session.
export async function confirmInitialFinanceRead(
  tx: Prisma.TransactionClient,
  u: {
    id: string;
    name: string;
    role: string;
    schoolId: string;
    securityVersion: number;
  },
  sessionId: string,
) {
  await tx.$queryRaw`SELECT set_config('TimeZone','UTC',true),set_config('app.security_actor',${u.id},true),set_config('app.security_school',${u.schoolId},true),set_config('app.security_session',${sessionId},true)`;
  if (u.role === "DIRECTOR") return;
  const row = await tx.securityProof.create({
    data: {
      schoolId: u.schoolId,
      userId: u.id,
      sessionId,
      securityVersion: u.securityVersion,
      purpose: "FINANCE_READ",
      requestHash: digest(
        "finance-read:" + sessionId + ":" + u.securityVersion,
      ),
      label: "Kirishda tasdiqlandi",
      authorizedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 60000),
    },
  });
  await audit(tx, {
    actorId: u.id,
    actorName: u.name,
    actorRole: u.role,
    action: "SECURITY_PROOF_AUTHORIZED",
    entityId: row.id,
    after: { purpose: "FINANCE_READ", method: "FRESH_LOGIN" },
  });
}
