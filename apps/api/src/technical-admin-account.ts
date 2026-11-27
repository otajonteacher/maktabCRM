import type { Prisma } from "@prisma/client";
import type { AuthRequest } from "./security";

export const protectedStaffTypes = ["DIRECTOR", "OIBDO", "MMIBDO", "ACCOUNTANT", "CASHIER", "ADMIN", "AUDITOR", "RECEPTION", "HOMEROOM"];

export async function technicalAdminAccountTarget(
  tx: Prisma.TransactionClient,
  r: AuthRequest,
  target: string,
) {
  const [row] = await tx.$queryRaw<{ allowed: boolean }[]>`
    SELECT public.technical_admin_account_target(${r.actor.id}::uuid,${r.actor.schoolId},${target}::uuid) AS allowed
  `;
  return row?.allowed === true;
}
