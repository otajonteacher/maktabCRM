import {ForbiddenException,HttpException,Injectable,NotFoundException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {JournalService} from './journal';
import {AuthRequest} from './security';
import {audit} from './audit';
import {CommunityPermissionBody} from './community-dto';
import {revokeUserSessions} from './user-revocation';
export type CommunityTx=Prisma.TransactionClient;
export const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export class CommunityError extends HttpException {constructor(message:string,status=400){super({message},status)}}
export function fail(message:string,status=400):never{throw new CommunityError(message,status)}
export const nameOf=(p:{lastName:string;firstName:string;middleName:string})=>[p.lastName,p.firstName,p.middleName].filter(Boolean).join(' ');
export const personSelect={id:true,lastName:true,firstName:true,middleName:true} as const;
@Injectable()
export class CommunityCore {
 constructor(readonly journal:JournalService){}
 admin(r:AuthRequest){if(r.actor.role!=='DIRECTOR')throw new ForbiddenException()}
 async access(tx:CommunityTx,r:AuthRequest){
  if(r.technicalAdmin)return {canMessage:true,canKpiRead:true,canKpiWrite:true,manage:false};
  if(r.actor.role==='DIRECTOR')return {canMessage:true,canKpiRead:true,canKpiWrite:true,manage:true};
  const p=r.actor.role==='ASSISTANT'?await tx.communityPermission.findFirst({where:{userId:r.actor.id,schoolId:r.actor.schoolId}}):null;
  return {canMessage:!!p?.canMessage,canKpiRead:!!p?.canKpiRead,canKpiWrite:!!p?.canKpiRead&&!!p?.canKpiWrite,manage:false};
 }
 record(tx:CommunityTx,r:AuthRequest,action:string,entityId:string,after:unknown,before?:unknown,reason?:string){return audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action,entityId,after:json(after),...(before===undefined?{}:{before:json(before)}),...(reason?{reason}:{})})}
 info(r:AuthRequest){return this.journal.read(r,tx=>this.access(tx,r))}
 permission(r:AuthRequest,id:string,b?:CommunityPermissionBody){this.admin(r);return this.journal.transaction(r,async tx=>{
  const u=await tx.user.findFirst({where:{id,schoolId:r.actor.schoolId,role:'ASSISTANT'},select:{id:true}});if(!u)throw new NotFoundException();
  const old=await tx.communityPermission.findUnique({where:{userId:id}});
  if(!b)return {canMessage:!!old?.canMessage,canKpiRead:!!old?.canKpiRead,canKpiWrite:!!old?.canKpiWrite,version:old?.version||0};
  if((old?.version||0)!==b.version)fail('Vakolatlar yangilangan. Qayta oching.',409);
  if(b.canKpiWrite&&!b.canKpiRead)fail('KPI baholash uchun ko‘rish huquqi ham kerak.');
  const data={canMessage:b.canMessage,canKpiRead:b.canKpiRead,canKpiWrite:b.canKpiWrite};
  const p=await tx.communityPermission.upsert({where:{userId:id},create:{userId:id,schoolId:r.actor.schoolId,...data,version:1},update:{...data,version:{increment:1}}});
  await this.record(tx,r,'COMMUNITY_PERMISSION_CHANGED',id,data,old?{canMessage:old.canMessage,canKpiRead:old.canKpiRead,canKpiWrite:old.canKpiWrite}:{},b.reason);
  if(old&&(old.canMessage&&!b.canMessage||old.canKpiRead&&!b.canKpiRead||old.canKpiWrite&&!b.canKpiWrite))await revokeUserSessions(tx,r,id,b.reason);
  return {version:p.version,...data};
 },!b,id)}
}
