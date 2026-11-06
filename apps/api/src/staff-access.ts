import {Body,Controller,ForbiddenException,Get,Injectable,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req,Res} from '@nestjs/common';
import {ArrayMaxSize,ArrayMinSize,ArrayUnique,IsArray,IsBoolean,IsInt,IsOptional,IsString,IsUUID,Matches,Max,MaxLength,Min,MinLength,ValidateNested} from 'class-validator';
import {Type} from 'class-transformer';
import {Prisma} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import * as argon2 from 'argon2';
import {Response} from 'express';
import {Database} from './database';
import {UsersService} from './users';
import {JournalService} from './journal';
import {AuthRequest,Authenticated,Director} from './security';
import {AdminProof,UserReason,UserVersion,UsersQuery} from './users-dto';
import {UserError} from './user-rules';
import {revokeUserSessions} from './user-revocation';
import {IssuedCard,staffCardsPdf,teacherLoginStem,temporaryPassword} from './staff-credentials';
type Tx=Prisma.TransactionClient;
const staffRoles=['TEACHER','ASSISTANT','ACCOUNTANT'] as const;
const select={id:true,name:true,login:true,role:true,active:true,mustChangePassword:true,securityVersion:true} as const;
class RosterQuery {
 @IsOptional() @IsString() @MaxLength(80) q?:string;
 @Type(()=>Number) @IsInt() @Min(1) @Max(10000) page=1;
}
class TeacherBatch extends UserReason {
 @IsArray() @ArrayMinSize(1) @ArrayMaxSize(25) @ArrayUnique() @IsUUID('all',{each:true}) profileIds!:string[];
}
class StaffPermission extends UserVersion {
 @IsOptional() @IsBoolean() canManage=false;
 @IsOptional() @IsString() @MaxLength(128) currentPassword?:string;
 @IsOptional() @Matches(/^\d{6}$/) code?:string;
 @IsInt() @Min(0) permissionVersion!:number;
 @IsBoolean() canRead!:boolean;
 @IsBoolean() canExport!:boolean;
}
class CardIds {
 @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ArrayUnique() @IsUUID('all',{each:true}) ids!:string[];
}
class CardVersion { @IsUUID() id!:string; @IsInt() @Min(0) version!:number; }
class IssuedExport {
 @IsArray() @ArrayMinSize(1) @ArrayMaxSize(25) @ValidateNested({each:true}) @Type(()=>CardVersion) cards!:CardVersion[];
}
class TeacherReissue extends IssuedExport {
 @IsString() @MinLength(1) @MaxLength(128) currentPassword!:string;
 @Matches(/^\d{6}$/) code!:string;
 @IsString() @MinLength(5) @MaxLength(300) reason!:string;
}
@Injectable()
export class StaffAccessService {
 constructor(private readonly db:Database,private readonly users:UsersService,private readonly journal:JournalService){}
 async access(tx:Tx,r:AuthRequest){
  if(r.actor.role==='DIRECTOR')return {allowed:true,canExport:true,canIssue:true};
  if(r.actor.role==='ASSISTANT'){const p=await tx.staffAccessPermission.findFirst({where:{userId:r.actor.id,schoolId:r.actor.schoolId}});return {allowed:!!p?.canRead,canExport:!!p?.canRead&&!!p?.canExport,canIssue:false}}
  return {allowed:false,canExport:false,canIssue:false};
 }
 info(r:AuthRequest){return this.journal.read(r,tx=>this.access(tx,r))}
 list(r:AuthRequest,q:UsersQuery){return this.journal.read(r,async tx=>{
  if(!(await this.access(tx,r)).allowed)throw new ForbiddenException();
  if(q.role&&!staffRoles.includes(q.role as typeof staffRoles[number]))throw new UserError('USER_PROFILE');
  const where:Prisma.UserWhereInput={...this.users.where(r,q),role:q.role as typeof staffRoles[number]||{in:[...staffRoles]}},[total,items]=await Promise.all([tx.user.count({where}),tx.user.findMany({where,select,orderBy:[{name:'asc'},{id:'asc'}],take:50,skip:(q.page-1)*50})]);
  return {items:items.map(({securityVersion,...u})=>({...u,version:securityVersion})),total,page:q.page,hasNext:q.page*50<total};
 })}
 roster(r:AuthRequest,q:RosterQuery){return this.users.transaction(r,async tx=>{
  const where:Prisma.StaffProfileWhereInput={schoolId:r.actor.schoolId,kind:'TEACHER',...(q.q?{OR:[{lastName:{contains:q.q,mode:'insensitive'}},{firstName:{contains:q.q,mode:'insensitive'}},{employeeNo:{contains:q.q,mode:'insensitive'}}]}:{})};
  const [total,items]=await Promise.all([tx.staffProfile.count({where}),tx.staffProfile.findMany({where,select:{id:true,firstName:true,lastName:true,middleName:true,employeeNo:true,active:true,user:{select:{login:true,active:true}}},orderBy:[{lastName:'asc'},{id:'asc'}],take:50,skip:(q.page-1)*50})]);
  return {items:items.map(p=>({id:p.id,name:[p.lastName,p.firstName,p.middleName].filter(Boolean).join(' '),employeeNo:p.employeeNo,active:p.active,login:p.user?.login||null,accountActive:p.user?.active??null})),total,page:q.page,hasNext:q.page*50<total};
 },undefined,true)}
 async batch(r:AuthRequest,b:TeacherBatch){this.users.admin(r);return this.users.hashWork(r,async()=>{
  const ids=[...b.profileIds].sort();
  const validate=async(tx:Tx)=>{const rows=await tx.staffProfile.findMany({where:{id:{in:ids},schoolId:r.actor.schoolId,active:true,kind:'TEACHER',userId:null},select:{id:true,firstName:true,lastName:true,middleName:true},orderBy:{id:'asc'}});if(rows.length!==ids.length)throw new UserError('USER_PROFILE',409);return rows};
  await this.users.transaction(r,validate,undefined,true);
  const prepared:{id:string;password:string;hash:string}[]=[];
  for(const id of ids){const password=temporaryPassword();prepared.push({id,password,hash:await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3})})}
  return this.users.transaction(r,async tx=>{
   const rows=await validate(tx),cards:IssuedCard[]=[];
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(781452302)`;
   for(const p of rows){
    const stem=teacherLoginStem(p.firstName);
    const [candidate]=await tx.$queryRaw<{login:string}[]>`SELECT ${stem}||CASE WHEN n=0 THEN '' ELSE n::text END AS login FROM generate_series(0,10000) AS seq(n) WHERE NOT EXISTS(SELECT 1 FROM "User" u WHERE u."login"=${stem}||CASE WHEN n=0 THEN '' ELSE n::text END) ORDER BY n LIMIT 1`;
    if(!candidate)throw new UserError('USER_DUPLICATE',409);
    const secret=prepared.find(x=>x.id===p.id)!,id=randomUUID();
    await tx.$queryRaw`SELECT create_managed_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,'TEACHER',${p.id}::uuid,${candidate.login},'',${secret.hash})`;
    await this.users.record(tx,r,'USER_CREATED',id,{id,login:candidate.login,role:'TEACHER',profileId:p.id,mustChangePassword:true},undefined,b.reason);
    cards.push({id,name:[p.lastName,p.firstName,p.middleName].filter(Boolean).join(' '),login:candidate.login,role:'TEACHER',version:0,password:secret.password});
   }
   const pdf=(await staffCardsPdf(cards)).toString('base64');
   await this.users.record(tx,r,'STAFF_CARDS_ISSUED',r.actor.schoolId,{count:cards.length},undefined,b.reason);
   return {cards,pdf};
  });
 })}
 pendingTeachers(r:AuthRequest,q:RosterQuery){return this.users.transaction(r,async tx=>{
  const where:Prisma.UserWhereInput={schoolId:r.actor.schoolId,role:'TEACHER',active:true,mustChangePassword:true,staff:{is:{schoolId:r.actor.schoolId,kind:'TEACHER',active:true}},...(q.q?{OR:[{name:{contains:q.q,mode:'insensitive'}},{login:{contains:q.q,mode:'insensitive'}}]}:{})};
  const [total,rows]=await Promise.all([tx.user.count({where}),tx.user.findMany({where,select,orderBy:[{name:'asc'},{id:'asc'}],take:25,skip:(q.page-1)*25})]);
  return {items:rows.map(({securityVersion,...u})=>({...u,version:securityVersion})),total,page:q.page,hasNext:q.page*25<total};
 },undefined,true)}
 async reissueTeachers(r:AuthRequest,b:TeacherReissue){this.users.admin(r);return this.users.hashWork(r,async()=>{
  const ids=b.cards.map(c=>c.id).sort();if(new Set(ids).size!==ids.length)throw new UserError('USER_STALE',409);
  const validate=async(tx:Tx)=>{
   const rows=await tx.user.findMany({where:{id:{in:ids},schoolId:r.actor.schoolId,role:'TEACHER',active:true,staff:{is:{schoolId:r.actor.schoolId,kind:'TEACHER',active:true}}},select,orderBy:{id:'asc'}});
   if(rows.length!==ids.length)throw new NotFoundException();
   // A teacher who finished setup while the dialog was open is excluded.
   const pending=rows.filter(u=>u.mustChangePassword);
   if(!pending.length||pending.some(u=>b.cards.find(c=>c.id===u.id)?.version!==u.securityVersion))throw new UserError('USER_STALE',409);
   return pending;
  };
  const rows=await this.users.transaction(r,validate,undefined,true),proof=await this.users.proof(r,b.currentPassword),prepared=new Map<string,{password:string;hash:string}>();
  for(const u of rows){const password=temporaryPassword();prepared.set(u.id,{password,hash:await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3})})}
  return this.users.transaction(r,async tx=>{
   const current=await validate(tx),cards:IssuedCard[]=[];await this.users.otp(tx,r,proof,b.code);
   for(const u of current){
    const secret=prepared.get(u.id);if(!secret)throw new UserError('USER_STALE',409);
    const [result]=await tx.$queryRaw<{version:number}[]>`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${u.id}::uuid,${u.securityVersion},'RESET_PASSWORD',${secret.hash}) AS version`;
    await this.users.record(tx,r,'USER_SECURITY_CHANGED',u.id,{operation:'RESET_PASSWORD',version:result.version,mustChangePassword:true},undefined,b.reason);
    cards.push({id:u.id,name:u.name,login:u.login,role:'TEACHER',version:result.version,password:secret.password});
   }
   const pdf=(await staffCardsPdf(cards)).toString('base64');
   await this.users.record(tx,r,'STAFF_CARDS_ISSUED',r.actor.schoolId,{count:cards.length,scope:'PENDING_TEACHERS'},undefined,b.reason);
   return {cards,pdf,skipped:ids.length-cards.length};
  },ids);
 })}
 permissionInfo(r:AuthRequest,id:string){return this.users.transaction(r,async tx=>{
  const u=await this.users.target(tx,r,id);if(u.role!=='ASSISTANT')throw new UserError('USER_PROTECTED',403);
  const p=await tx.staffAccessPermission.findFirst({where:{userId:id,schoolId:r.actor.schoolId}});
  return {version:u.securityVersion,permissionVersion:p?.version||0,canRead:!!p?.canRead,canExport:!!p?.canExport,canManage:!!p?.canManage};
 },undefined,true)}
 async permission(r:AuthRequest,id:string,b:StaffPermission){this.users.admin(r);const previous=await this.db.staffAccessPermission.findFirst({where:{schoolId:r.actor.schoolId,userId:id}});let proof:Awaited<ReturnType<UsersService['proof']>>|undefined;if(b.canManage&&!previous?.canManage){if(!b.currentPassword||!b.code)throw new UserError('USER_STEP_UP',403);proof=await this.users.proof(r,b.currentPassword);}return this.users.transaction(r,async tx=>{
  const u=await this.users.target(tx,r,id);if(u.role!=='ASSISTANT')throw new UserError('USER_PROTECTED',403);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409);if((b.canExport||b.canManage)&&!b.canRead)throw new UserError('USER_PERMISSION');
  const before=await tx.staffAccessPermission.findFirst({where:{userId:id,schoolId:r.actor.schoolId}});if((before?.version||0)!==b.permissionVersion)throw new UserError('USER_STALE',409);
  if(proof)await this.users.otp(tx,r,proof,b.code!);
  if(before?.canManage&&!b.canManage)await tx.$executeRaw`SELECT set_staff_management(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,false)`;
  await tx.$queryRaw`SELECT set_staff_access(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.permissionVersion},${b.canRead},${b.canExport})`;
  await tx.$executeRaw`SELECT set_staff_management(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.canManage})`;
  await this.users.record(tx,r,'STAFF_ACCESS_PERMISSION_CHANGED',id,{canRead:b.canRead,canExport:b.canExport,canManage:b.canManage},before?{canRead:before.canRead,canExport:before.canExport}:{canRead:false,canExport:false},b.reason);
  if(before?.canManage&&!b.canManage||before?.canRead&&!b.canRead||before?.canExport&&!b.canExport)await revokeUserSessions(tx,r,id,b.reason);
  return {ok:true};
 },id)}
 reset(r:AuthRequest,id:string,b:AdminProof){this.users.admin(r);return this.users.hashWork(r,async()=>{
  await this.users.transaction(r,async tx=>{const u=await this.users.target(tx,r,id);if(!staffRoles.includes(u.role as typeof staffRoles[number]))throw new UserError('USER_PROTECTED',403);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409)},id,true);
  const proof=await this.users.proof(r,b.currentPassword),password=temporaryPassword(),hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  return this.users.transaction(r,async tx=>{
   const u=await this.users.target(tx,r,id);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409);await this.users.otp(tx,r,proof,b.code);
   const [result]=await tx.$queryRaw<{version:number}[]>`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.version},'RESET_PASSWORD',${hash}) AS version`;
   await this.users.record(tx,r,'USER_SECURITY_CHANGED',id,{operation:'RESET_PASSWORD',version:result.version,mustChangePassword:true},undefined,b.reason);
   const cards=[{id,name:u.name,login:u.login,role:u.role,version:result.version,password}],pdf=(await staffCardsPdf(cards)).toString('base64');
   await this.users.record(tx,r,'STAFF_CARDS_ISSUED',id,{count:1},undefined,b.reason);
   return {cards,pdf};
  },id);
 })}
 export(r:AuthRequest,b:CardIds){return this.journal.transaction(r,async tx=>{
  if(!(await this.access(tx,r)).canExport)throw new ForbiddenException();
  const rows=await tx.user.findMany({where:{schoolId:r.actor.schoolId,id:{in:b.ids},role:{in:[...staffRoles]}},select});if(rows.length!==b.ids.length)throw new NotFoundException();
  const pdf=await staffCardsPdf(rows.map(u=>({id:u.id,name:u.name,login:u.login,role:u.role,version:u.securityVersion})));
  await this.users.record(tx,r,'STAFF_LOGINS_EXPORTED',r.actor.schoolId,{count:rows.length});return pdf;
 })}
 issuedExport(r:AuthRequest,b:IssuedExport){return this.users.transaction(r,async tx=>{
  const ids=b.cards.map(c=>c.id);if(new Set(ids).size!==ids.length)throw new UserError('USER_STALE',409);
  const rows=await tx.user.findMany({where:{schoolId:r.actor.schoolId,id:{in:ids},role:{in:[...staffRoles]},mustChangePassword:true},select:{id:true,securityVersion:true}});
  if(rows.length!==ids.length||rows.some(u=>b.cards.find(c=>c.id===u.id)?.version!==u.securityVersion))throw new UserError('USER_STALE',409);
  await this.users.record(tx,r,'STAFF_TEMPORARY_CARDS_EXPORTED',r.actor.schoolId,{count:rows.length});return {ok:true};
 })}
}
@Controller('staff-access') @Authenticated()
export class StaffAccessController {
 constructor(private readonly service:StaffAccessService){}
 @Get('access') access(@Req()r:AuthRequest){return this.service.info(r)}
 @Get() list(@Req()r:AuthRequest,@Query()q:UsersQuery){return this.service.list(r,q)}
 @Get('teachers') @Director() roster(@Req()r:AuthRequest,@Query()q:RosterQuery){return this.service.roster(r,q)}
 @Get('teachers/pending') @Director() pendingTeachers(@Req()r:AuthRequest,@Query()q:RosterQuery){return this.service.pendingTeachers(r,q)}
 @Post('teachers/reissue') @Director() reissueTeachers(@Req()r:AuthRequest,@Body()b:TeacherReissue){return this.service.reissueTeachers(r,b)}
 @Post('teachers') @Director() batch(@Req()r:AuthRequest,@Body()b:TeacherBatch){return this.service.batch(r,b)}
 @Get('permissions/:id') @Director() permissionInfo(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string){return this.service.permissionInfo(r,id)}
 @Post('permissions/:id') @Director() permission(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:StaffPermission){return this.service.permission(r,id,b)}
 @Post(':id/temporary-password') @Director() reset(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:AdminProof){return this.service.reset(r,id,b)}
 @Post('export') async export(@Req()r:AuthRequest,@Body()b:CardIds,@Res()res:Response){const pdf=await this.service.export(r,b);res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','attachment; filename="xodim-login-kartalari.pdf"');res.send(pdf)}
 @Post('issued/export') @Director() issuedExport(@Req()r:AuthRequest,@Body()b:IssuedExport){return this.service.issuedExport(r,b)}
}
