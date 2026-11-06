import { Prisma } from "@prisma/client";
import { Database } from "./database";
import { HttpException } from "@nestjs/common";
export async function staffCredentialState(
  db: Database | Prisma.TransactionClient,
  id: string,
) {
  return db.staffAccountSecurity.findUnique({
    where: { userId: id },
    select: { temporaryExpiresAt: true, lockedUntil: true },
  });
}
export async function staffCredentialAllowed(
  db: Database | Prisma.TransactionClient,
  user: { id: string; mustChangePassword: boolean },
) {
  const s = await staffCredentialState(db, user.id),
    now = new Date();
  return (
    !(s?.lockedUntil && s.lockedUntil > now) &&
    !(
      user.mustChangePassword &&
      s?.temporaryExpiresAt &&
      s.temporaryExpiresAt <= now
    )
  );
}
export function expiredCredential() {
  return new HttpException(
    {
      code: "TEMP_PASSWORD_EXPIRED",
      message:
        "Vaqtinchalik parolning 7 kunlik muddati tugagan. Administratordan parolni tiklashni so‘rang.",
    },
    403,
  );
}
