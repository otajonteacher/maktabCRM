import { Prisma } from "@prisma/client";
import { FinanceError } from "./finance-rules";
// All callers hold the same school write lock before checking and posting.
export async function financeBankReference(
  tx: Prisma.TransactionClient,
  schoolId: string,
  walletId: string,
  reference?: string,
) {
  if (!reference) return;
  const wallet = await tx.financeWallet.findFirst({
    where: { id: walletId, schoolId },
    select: { kind: true },
  });
  if (wallet?.kind !== "BANK") return;
  const n =
    (await tx.financeOperation.count({
      where: { schoolId, walletId, reference, kind: "PAYMENT" },
    })) +
    (await tx.financeExpense.count({
      where: { schoolId, walletId, reference, status: "PAID" },
    })) +
    (await tx.financePayroll.count({
      where: {
        schoolId,
        walletId,
        reference,
        status: { in: ["PAID", "CLOSED"] },
      },
    }));
  if (n) throw new FinanceError("FINANCE_DUPLICATE", 400);
}
