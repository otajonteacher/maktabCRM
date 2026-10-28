import {Body,Controller,Post,Req,Res,Injectable,UnauthorizedException} from '@nestjs/common';
import {Request,Response} from 'express';
import {randomInt,randomUUID} from 'node:crypto';
import {Database} from './database';
import {AuthService} from './auth';
import {SmsProvider} from './sms-provider';
import {digest,equal,token} from './crypto';
import {Public,AuthRequest} from './security';
import {currentParentLink} from './guardian-identity';
import {ParentPhone,ParentCode} from './parent-dto';
import {config,cookieName} from './config';
import {loginAddress} from './login-address';
import {schoolToday} from './student-rules';
import {audit} from './audit';
import {SettingsError} from './settings-rules';
@Injectable()
export class ParentAuthService {
 private pending=new Set<Promise<unknown>>();
 constructor(private db:Database,private auth:AuthService,private sms:SmsProvider){}
 async ready(schoolId:string){const b=await this.db.smsBudget.findUnique({where:{schoolId_month:{schoolId,month:schoolToday().slice(0,7)}}});return this.sms.ready()&&!!b&&b.limit-b.reserved>=2;}
 async eligible(phone:string){
  // Login is unambiguous across schools too. Shared school telephone numbers
  // need an administrator to resolve them; never pick the first matching user.
  if(await this.db.guardian.count({where:{phone,mergedIntoId:null,deletedAt:null}})!==1)return null;
  const rows=await this.db.guardian.findMany({where:{phone,active:true,mergedIntoId:null,deletedAt:null,cabinetBlocked:false,user:{active:true,role:'PARENT'}},select:{id:true,schoolId:true,language:true,userId:true,user:{select:{id:true,securityVersion:true,active:true,role:true}}},take:2});
  if(rows.length!==1)return null;const [scope]=await this.db.$queryRaw<{ok:boolean}[]>`SELECT parent_has_current_child(${rows[0].id}::uuid,${rows[0].schoolId},${new Date()}::timestamp) AS ok`;return scope?.ok?rows[0]:null;
 }
 async issue(phone:string,admin?:AuthRequest){
  const g=await this.eligible(phone);if(!g||admin&&g.schoolId!==admin.actor.schoolId)return false;
  if(!this.sms.ready())return false;
  const code=String(randomInt(100000,1000000)),id=randomUUID(),now=new Date(),month=schoolToday().slice(0,7);
  const issued=await this.db.$transaction(async tx=>{
   await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
   // Use the same lock order as academic writes: user, school, contact.
   await tx.$queryRaw`SELECT id FROM "User" WHERE id=${g.userId}::uuid FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM "School" WHERE id=${g.schoolId} FOR UPDATE`;
   if(admin){const actor=await tx.user.findFirst({where:{id:admin.actor.id,role:'DIRECTOR',schoolId:g.schoolId,active:true,securityVersion:admin.actor.securityVersion,sessions:{some:{id:admin.sessionId,securityVersion:admin.actor.securityVersion,expiresAt:{gt:new Date()},lastSeenAt:{gt:new Date(Date.now()-1800000)}}}},select:{id:true}});if(!actor)return false;}
   const current=await tx.guardian.findFirst({where:{id:g.id,schoolId:g.schoolId,phone,active:true,cabinetBlocked:false,mergedIntoId:null,deletedAt:null,user:{active:true,securityVersion:g.user!.securityVersion},students:{some:currentParentLink()}},select:{id:true}});if(!current)return false;
   const budget=await tx.smsBudget.findUnique({where:{schoolId_month:{schoolId:g.schoolId,month}}});if(!budget||budget.reserved+2>budget.limit)return false;
   const recent=await tx.parentOtp.findFirst({where:{guardianId:g.id,createdAt:{gt:new Date(Date.now()-60000)}},select:{id:true}});if(recent)return false;
   await tx.smsBudget.update({where:{schoolId_month:{schoolId:g.schoolId,month}},data:{reserved:{increment:2},version:{increment:1}}});
   await audit(tx,{actorId:admin?.actor.id??null,actorName:admin?.actor.name??'Anonim',actorRole:admin?.actor.role??'ANONYMOUS',action:'SMS_BUDGET_CHANGED',entityId:g.schoolId+':'+month,after:{reserved:budget.reserved+2,limit:budget.limit,purpose:'PARENT_LOGIN'}});
   await tx.parentOtp.updateMany({where:{guardianId:g.id,consumedAt:null},data:{consumedAt:now}});
   await tx.parentOtp.create({data:{id,guardianId:g.id,schoolId:g.schoolId,phoneHash:digest('parent-phone:'+phone),codeHash:digest('parent-code:'+id+':'+code),securityVersion:g.user!.securityVersion,expiresAt:new Date(Date.now()+5*60000)}});
   await tx.parentActivity.create({data:{schoolId:g.schoolId,guardianId:g.id,action:'Kirish SMS-kodi so‘raldi',actorName:admin?.actor.name??'Anonim'}});
   await audit(tx,{actorId:admin?.actor.id??null,actorName:admin?.actor.name??'Anonim',actorRole:admin?.actor.role??'ANONYMOUS',action:'PARENT_CODE_REQUESTED',entityId:g.id,after:{reservedSegments:2}});
   return true;
  });if(!issued)return false;
  const task=this.sms.send(phone.replace(/^\+/,''),g.language==='RU'?`Код входа в MaktabCRM: ${code}. Действует 5 минут. Никому не сообщайте код.`:`MaktabCRM: kirish kodi ${code}. 5 daqiqa amal qiladi. Kodni hech kimga bermang.`).then(async result=>{
   if(result.state!=='ACCEPTED')await this.db.parentOtp.updateMany({where:{id,consumedAt:null},data:{consumedAt:new Date()}});
   await this.db.parentActivity.create({data:{schoolId:g.schoolId,guardianId:g.id,action:result.state==='ACCEPTED'?'Kirish SMS-kodi provayderga topshirildi':'Kirish SMS-kodini yuborish tasdiqlanmadi',actorName:'Tizim'}});
  }).catch(async()=>{await this.db.parentOtp.updateMany({where:{id,consumedAt:null},data:{consumedAt:new Date()}}).catch(()=>{});});
  this.pending.add(task);void task.finally(()=>this.pending.delete(task));
  return true;
 }
 async request(b:ParentPhone,req:Request){
  await this.auth.limit('parent-request-ip:'+loginAddress(req,config.loginProxyMode),20);
  await this.auth.limit('parent-request-phone:'+b.phone,5);
  await this.issue(b.phone);
  // No phone/account enumeration, delivery status, identifiers or code in HTTP.
  return {ok:true,message:'Raqamga kirish ruxsati berilgan bo‘lsa, SMS-kod yuboriladi. Qayta yuborishdan oldin 60 soniya kuting.'};
 }
 async verify(b:ParentCode,req:Request,res:Response){
  await this.auth.limit('parent-verify-ip:'+loginAddress(req,config.loginProxyMode),30);
  await this.auth.limit('parent-verify-phone:'+b.phone,10);
  const g=await this.eligible(b.phone);if(!g)throw new UnauthorizedException();
  const raw=token();
  const valid=await this.db.$transaction(async tx=>{
   await tx.$executeRaw`SET LOCAL TIME ZONE 'UTC'`;
   await tx.$queryRaw`SELECT id FROM "User" WHERE id=${g.userId}::uuid FOR UPDATE`;
   await tx.$queryRaw`SELECT id FROM "School" WHERE id=${g.schoolId} FOR SHARE`;
   const current=await tx.guardian.findFirst({where:{id:g.id,phone:b.phone,active:true,cabinetBlocked:false,mergedIntoId:null,deletedAt:null,user:{active:true,role:'PARENT',securityVersion:g.user!.securityVersion},students:{some:currentParentLink()}},select:{id:true}});if(!current)return false;
   const otp=await tx.parentOtp.findFirst({where:{guardianId:g.id,phoneHash:digest('parent-phone:'+b.phone),consumedAt:null,expiresAt:{gt:new Date()},attempts:{lt:5},securityVersion:g.user!.securityVersion},orderBy:[{createdAt:'desc'},{id:'desc'}]});if(!otp)return false;
   const accepted=equal(otp.codeHash,digest('parent-code:'+otp.id+':'+b.code));
   await tx.parentOtp.update({where:{id:otp.id},data:{attempts:{increment:1},...(accepted||otp.attempts===4?{consumedAt:new Date()}:{})}});
   if(!accepted){await audit(tx,{actorId:null,actorName:'Anonim',actorRole:'ANONYMOUS',action:'PARENT_LOGIN_DENIED',entityId:g.id});return false;}
   await tx.challenge.deleteMany({where:{userId:g.userId!}});
   await tx.session.create({data:{userId:g.userId!,tokenHash:digest(raw),securityVersion:g.user!.securityVersion,expiresAt:new Date(Date.now()+12*3600000)}});
   await tx.guardian.update({where:{id:g.id},data:{lastLoginAt:new Date()}});
   await tx.parentActivity.create({data:{schoolId:g.schoolId,guardianId:g.id,action:'Kabinetga kirdi',actorName:'Ota-ona'}});
   await audit(tx,{actorId:g.userId!,actorName:'Ota-ona',actorRole:'PARENT',action:'LOGIN',entityId:g.id,after:{method:'SMS_CODE'}});return true;
  });if(!valid)throw new UnauthorizedException();
  res.cookie(cookieName('session'),raw,{httpOnly:true,secure:config.production,sameSite:'strict',path:'/',maxAge:12*3600000});
  res.cookie(cookieName('challenge'),'',{httpOnly:true,secure:config.production,sameSite:'strict',path:'/',maxAge:0});
  return {next:'dashboard'};
 }
 async resend(r:AuthRequest,id:string){
  const g=await this.db.guardian.findFirst({where:{id,schoolId:r.actor.schoolId,mergedIntoId:null,deletedAt:null},select:{phone:true}});
  if(!g||!await this.issue(g.phone,r))throw new SettingsError('SMS-kod yuborilmadi. Kabinet, faol farzand, telefon takrorlanishi, 60 soniyalik kutish va SMS limitini tekshiring.',409);
  return {queued:true};
 }
 async onModuleDestroy(){await this.drain();}
 async drain(){await Promise.allSettled([...this.pending]);}
}
@Controller('auth/parent')
export class ParentAuthController {
 constructor(private service:ParentAuthService){}
 @Post('request') @Public() request(@Req()r:Request,@Body()b:ParentPhone){return this.service.request(b,r)}
 @Post('verify') @Public() verify(@Req()r:Request,@Res({passthrough:true})res:Response,@Body()b:ParentCode){return this.service.verify(b,r,res)}
}
