import {checkSecurityExport} from './security-export-control';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { auditHash } from './crypto';
import {securityContext} from './security-context';
import {securityCategory} from './security-catalog';
type Entry = { actorId: string | null; actorName: string; actorRole: string; action: string; entityId: string; before?: Prisma.InputJsonValue; after?: Prisma.InputJsonValue; reason?: string };
export async function audit(tx: Prisma.TransactionClient, entry: Entry) {
  // Take the actor FK lock before the global chain lock. Domain writes lock
  // User first; reversing that order can deadlock a simultaneous proof audit.
  if(entry.actorId){const [owner]=await tx.$queryRaw<{schoolId:string}[]>`SELECT "schoolId" FROM "User" WHERE id=${entry.actorId}::uuid FOR KEY SHARE`;if(owner)await tx.$queryRaw`SELECT id FROM "School" WHERE id=${owner.schoolId} FOR KEY SHARE`;}
  await checkSecurityExport(tx,entry);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(781452301)`;
  const previous = await tx.auditEvent.findFirst({orderBy: {sequence: 'desc'}, select: {hash: true}});
  const payload = {id: randomUUID(), actorId: entry.actorId, actorName: entry.actorName, actorRole: entry.actorRole, action: entry.action, entityId: entry.entityId, before: entry.before ?? null, after: entry.after ?? null, reason: entry.reason ?? null, correlationId: randomUUID(), createdAt: new Date().toISOString(), previousHash: previous?.hash || 'GENESIS'};
  const row=await tx.auditEvent.create({data: {...payload, before: payload.before ?? Prisma.JsonNull, after: payload.after ?? Prisma.JsonNull, createdAt: new Date(payload.createdAt), hash: auditHash(payload)}});
  const ctx=securityContext.getStore();
  if(ctx&&entry.actorId){const owner=await tx.user.findUnique({where:{id:entry.actorId},select:{schoolId:true}});if(owner)await tx.securityAuditMeta.createMany({data:{auditId:row.id,schoolId:owner.schoolId,ipHash:ctx.ipHash,ipMasked:ctx.ipMasked,device:ctx.device,category:securityCategory(entry.action),result:/DENIED|REJECT|FAILED/.test(entry.action)?'DENIED':'SUCCESS',retentionUntil:new Date(new Date(payload.createdAt).getTime()+3660*86400000)}})}
  return row;
}
