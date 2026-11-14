import {BulletinDelivery} from './bulletin-delivery';
import {bulletinAccess} from './bulletin-access';
import {Injectable,OnModuleDestroy,OnModuleInit} from '@nestjs/common';
import {Database} from './database';
import {CommunityCore} from './community-core';
import {CommunicationsService} from './communications';
import {SmsProvider} from './sms-provider';
import {schoolClock} from './school-clock';
import {decrypt,digest} from './crypto';
import {AuthRequest} from './security';
import {AudienceBody} from './community-dto';
@Injectable()
export class SmsDispatcher implements OnModuleInit,OnModuleDestroy {
 private timer?:ReturnType<typeof setInterval>;private pending=0;private stopping=false;
 constructor(private readonly db:Database,private readonly core:CommunityCore,private readonly messages:CommunicationsService,private readonly sms:SmsProvider,private readonly bulletin:BulletinDelivery){}
 onModuleInit(){if(process.env.NODE_ENV!=='test')this.timer=setInterval(()=>{if(!this.stopping&&this.sms.ready()&&this.pending<2){this.pending++;this.once().catch(()=>{}).finally(()=>this.pending--)}},250);this.timer?.unref()}
 onModuleDestroy(){this.stopping=true;if(this.timer)clearInterval(this.timer)}
 async once(){
  if(!this.sms.ready()||this.stopping)return {state:'DISABLED'};
  // Publication/start authorizes an outbox job, not an indefinitely live browser
  // session. Current user/role/permission and contact are rechecked per claim.
  const candidates=await this.db.$queryRaw<{id:string;schoolId:string;smsStartedById:string}[]>`SELECT c.id,c."schoolId",c."smsStartedById" FROM "Communication" c WHERE c.status='PUBLISHED' AND c."smsStartedAt" IS NOT NULL AND c."publishAt"<=${new Date()} AND EXISTS(SELECT 1 FROM "CommunicationRecipient" p WHERE p."schoolId"=c."schoolId" AND p."communicationId"=c.id AND p."smsState"='QUEUED' AND (p."availableAt" IS NULL OR p."availableAt"<=${new Date()})) ORDER BY c."smsStartedAt",c.id LIMIT 1`;
  const candidate=candidates[0];if(!candidate)return {state:'DONE'};
  const job=await this.db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "User" WHERE id=${candidate.smsStartedById}::uuid FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM "School" WHERE id=${candidate.schoolId} FOR UPDATE`;
   const [c,u]=await Promise.all([tx.communication.findFirst({where:{id:candidate.id,schoolId:candidate.schoolId,status:'PUBLISHED',smsStartedById:candidate.smsStartedById}}),tx.user.findFirst({where:{id:candidate.smsStartedById,schoolId:candidate.schoolId},select:{id:true,name:true,login:true,role:true,schoolId:true,securityVersion:true,active:true}})]);
   if(!c||!u)return null;
   const r={actor:{id:u.id,name:u.name,login:u.login,role:u.role,schoolId:u.schoolId,securityVersion:u.securityVersion}} as AuthRequest;
   const managed=!!await tx.communicationRecipient.count({where:{schoolId:c.schoolId,communicationId:c.id,renderedBody:{not:null}}});
   if(managed)await this.bulletin.workerContext(tx,c.schoolId);
   const access=managed?(await bulletinAccess(tx,r)).send:(await this.core.access(tx,r)).canMessage;
   const allowed=u.active&&u.securityVersion===c.smsSecurityVersion&&access,now=new Date();
   if(!allowed||c.expiresAt&&c.expiresAt<=now||!managed&&schoolClock(c.publishAt).date.slice(0,7)!==schoolClock().date.slice(0,7)){
    const result=await tx.communicationRecipient.updateMany({where:{schoolId:c.schoolId,communicationId:c.id,smsState:'QUEUED'},data:{smsState:'SKIPPED'}});
    await this.core.record(tx,r,'COMMUNICATION_SMS_RESULT',c.id,{skipped:result.count,reason:!allowed?'AUTHORIZATION_REVOKED':'WINDOW_ENDED'});return null;
   }
   const p=await tx.communicationRecipient.findFirst({where:{schoolId:c.schoolId,communicationId:c.id,smsState:'QUEUED',OR:[{availableAt:null},{availableAt:{lte:now}}]},orderBy:{id:'asc'}});if(!p)return null;
   if(!managed){const [preference]=await tx.$queryRaw<{allowed:boolean}[]>`SELECT bulletin_preference_allowed(${c.schoolId},${p.userId}::uuid,'GENERAL','SMS',false) AS allowed`;if(!preference.allowed){await tx.communicationRecipient.update({where:{id:p.id},data:{smsState:'SKIPPED'}});await this.core.record(tx,r,'COMMUNICATION_SMS_RESULT',c.id,{recipientId:p.id,state:'SKIPPED',reason:'PREFERENCE'});return null;}}
   const checked=managed?await this.bulletin.check(tx,r,c,p):null;if(checked?.wait)return null;
   const phone=checked?checked.phone:await this.messages.currentPhone(tx,r,p,c.audience as unknown as AudienceBody);
   if(!phone||digest('sms-phone:'+phone)!==p.phoneHash){await tx.communicationRecipient.update({where:{id:p.id},data:{smsState:'SKIPPED'}});await this.core.record(tx,r,'COMMUNICATION_SMS_RESULT',c.id,{recipientId:p.id,state:'SKIPPED'});return null}
   await tx.communicationRecipient.update({where:{id:p.id},data:{smsState:'SENDING',attemptedAt:now}});
   await this.core.record(tx,r,'COMMUNICATION_SMS_ATTEMPT',c.id,{recipientId:p.id});
   return {r,recipient:p,text:'MaktabCRM: yangi xabar bor. Tafsilotlar uchun kabinetga kiring.'};
  },{maxWait:5000,timeout:10000});
  if(!job)return {state:'SKIPPED'};
  const result=await this.sms.send(decrypt(job.recipient.phoneEncrypted!),job.text);
  // No retry from SENDING/UNKNOWN: a crash after provider acceptance must never
  // send twice. Recording an already attempted result does not authorize a send.
  await this.db.$transaction(async tx=>{
   // Match claim/domain lock order. Audit also needs this actor FK lock;
   // taking School first can deadlock a claim that already holds User.
   await tx.$queryRaw`SELECT id FROM "User" WHERE id=${job.r.actor.id}::uuid FOR KEY SHARE`;
   await tx.$queryRaw`SELECT id FROM "School" WHERE id=${job.r.actor.schoolId} FOR UPDATE`;
   const changed=await tx.communicationRecipient.updateMany({where:{id:job.recipient.id,schoolId:job.r.actor.schoolId,smsState:'SENDING'},data:{smsState:result.state,providerId:result.id||null,...(result.state==='ACCEPTED'?{acceptedAt:new Date()}:{})}});
   if(changed.count)await this.core.record(tx,job.r,'COMMUNICATION_SMS_RESULT',job.recipient.communicationId,{recipientId:job.recipient.id,state:result.state});
  });
  return {state:result.state};
 }
}
