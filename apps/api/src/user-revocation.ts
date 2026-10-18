import {Prisma} from '@prisma/client';
import {AuthRequest} from './security';
import {audit} from './audit';
// Caller holds actor/target User locks, actor Session and School in the shared
// order. SQL independently rechecks the authenticated director and target.
export async function revokeUserSessions(tx:Prisma.TransactionClient,r:AuthRequest,id:string,reason:string){
 const u=await tx.user.findFirstOrThrow({where:{id,schoolId:r.actor.schoolId},select:{securityVersion:true}});
 const [result]=await tx.$queryRaw<{version:number}[]>`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${u.securityVersion},'REVOKE_ALL',NULL) AS version`;
 await audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action:'USER_SECURITY_CHANGED',entityId:id,before:{version:u.securityVersion},after:{operation:'REVOKE_ALL',version:result.version},reason});
 return result.version;
}
