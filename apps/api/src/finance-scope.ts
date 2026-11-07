import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma } from "@prisma/client";
import { AuthRequest } from "./security";
// Internal only: an import reuses the already authenticated, school-locked transaction.
export const financeScope = new AsyncLocalStorage<{
  tx: Prisma.TransactionClient;
  actorId: string;
  schoolId: string;
  sessionId: string;
}>();
export function financeTransaction(r: AuthRequest) {
  const s = financeScope.getStore();
  if (!s) return null;
  if (
    s.actorId !== r.actor.id ||
    s.schoolId !== r.actor.schoolId ||
    s.sessionId !== r.sessionId
  )
    throw Error("Invalid finance transaction scope");
  return s.tx;
}
