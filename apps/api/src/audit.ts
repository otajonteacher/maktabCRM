import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { auditHash } from './crypto';
type Entry = { actorId: string | null; actorName: string; actorRole: string; action: string; entityId: string; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue; reason?: string };
export async function audit(tx: Prisma.TransactionClient, entry: Entry) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(781452301)`;
  const previous = await tx.auditEvent.findFirst({orderBy: {sequence: 'desc'}, select: {hash: true}});
  const payload = {id: randomUUID(), actorId: entry.actorId, actorName: entry.actorName, actorRole: entry.actorRole, action: entry.action, entityId: entry.entityId, before: entry.before ?? null, after: entry.after ?? null, reason: entry.reason ?? null, correlationId: randomUUID(), createdAt: new Date().toISOString(), previousHash: previous?.hash || 'GENESIS'};
  return tx.auditEvent.create({data: {...payload, before: payload.before ?? Prisma.JsonNull, after: payload.after ?? Prisma.JsonNull, createdAt: new Date(payload.createdAt), hash: auditHash(payload)}});
}
