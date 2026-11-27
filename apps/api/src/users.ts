import {technicalAdminAccountTarget} from './technical-admin-account';
import {sessionIdleMs} from './security-policy';
import {loginSecurityPolicy} from './security-policy';
import {Body,Controller,ForbiddenException,Get,HttpException,Injectable,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import * as argon2 from 'argon2';
import {randomUUID} from 'node:crypto';
import {Database} from './database';
import {JournalService} from './journal';
import {AuthService,totp} from './auth';
import {AuthRequest,Director,Authenticated,PasswordSetup} from './security';
import {decrypt} from './crypto';
import {audit} from './audit';
import {revokeUserSessions} from './user-revocation';
import {UserError} from './user-rules';
import {UserCreationError,UserCreationStage} from './user-creation-errors';
import * as D from './users-dto';
import {staffCardsPdf} from './staff-credentials';
type Tx=Prisma.TransactionClient;
const json=(v:unknown)=>JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const person={id:true,lastName:true,firstName:true,middleName:true} as const;
const fullname=(p:{lastName:string;firstName:string;middleName:string})=>[p.lastName,p.firstName,p.middleName].filter(Boolean).join(' ');
const accountSelect={id:true,name:true,login:true,role:true,active:true,securityVersion:true,mustChangePassword:true,createdAt:true,staff:{select:{id:true,kind:true,active:true}},guardian:{select:{id:true,active:true}},student:{select:{id:true}}} as const;
@Injectable()
export class UsersService {
 private readonly hashes=new Set<string>();
 constructor(private readonly db:Database,private readonly journal:JournalService,private readonly auth:AuthService){}
 admin(r:AuthRequest){if(r.actor.role!=='DIRECTOR')throw new ForbiddenException()}
 async transaction<T>(r:AuthRequest,work:(tx:Tx)=>Promise<T>,target?:string|string[],read=false,technical=false){
  if(!technical||!r.technicalAdmin)this.admin(r);
  try{return await this.journal.transaction(r,async tx=>{await tx.$queryRaw`SELECT set_config('TimeZone','UTC',true)`;const actor=await tx.user.findUnique({where:{id:r.actor.id},select:{mustChangePassword:true}});if(actor?.mustChangePassword)throw new UserError('PASSWORD_CHANGE_REQUIRED',403);return work(tx)},read,target)}
  catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2025','P2034'].includes(e.code))throw new UserError(e.code==='P2002'?'USER_DUPLICATE':'USER_STALE',409);throw e}
 }
 async record(tx:Tx,r:AuthRequest,action:string,id:string,after:unknown,before?:unknown,reason?:string){return audit(tx,{actorId:r.actor.id,actorName:r.actor.name,actorRole:r.actor.role,action,entityId:id,after:json(after),...(before===undefined?{}:{before:json(before)}),...(reason?{reason}:{})})}
 where(r:AuthRequest,q:D.UsersQuery):Prisma.UserWhereInput{return {schoolId:r.actor.schoolId,...(q.role?{role:q.role}:{}),...(q.userId?{id:q.userId}:{}),...(q.state?{active:q.state==='ACTIVE'}:{}),...(q.q?{OR:[{name:{contains:q.q,mode:'insensitive'}},{login:{contains:q.q,mode:'insensitive'}}]}:{})}}
 async target(tx:Tx,r:AuthRequest,id:string){const u=await tx.user.findFirst({where:{schoolId:r.actor.schoolId,id},select:accountSelect});if(!u)throw new NotFoundException();return u}
 async list(r:AuthRequest,q:D.UsersQuery){return this.transaction(r,async tx=>{
  if(q.userId)await this.target(tx,r,q.userId);
  const where=this.where(r,q),[total,users,groups]=await Promise.all([tx.user.count({where}),tx.user.findMany({where,select:accountSelect,orderBy:[{name:'asc'},{id:'asc'}],skip:(q.page-1)*50,take:50}),tx.user.groupBy({by:['active'],where,_count:true})]);
  const ids=users.map(u=>u.id),mfa=await tx.$queryRaw<{id:string;enabled:boolean}[]>(Prisma.sql`SELECT "id",("totpEncrypted" IS NOT NULL) AS enabled FROM "User" WHERE "schoolId"=${r.actor.schoolId} AND "id" IN(${Prisma.join((ids.length?ids:['00000000-0000-4000-8000-000000000000']).map(id=>Prisma.sql`${id}::uuid`))})`);
  const now=new Date(),sessions=await tx.session.groupBy({by:['userId','securityVersion'],where:{userId:{in:ids},expiresAt:{gt:now},lastSeenAt:{gt:new Date(now.getTime()-await sessionIdleMs(tx,r.actor))}},_count:true});
  return {items:users.map(({securityVersion,...u})=>({...u,version:securityVersion,mfaEnabled:!!mfa.find(m=>m.id===u.id)?.enabled,sessions:u.active?sessions.filter(s=>s.userId===u.id&&s.securityVersion===securityVersion).reduce((n,s)=>n+s._count,0):0})),total,page:q.page,hasNext:q.page*50<total,summary:{active:groups.find(g=>g.active)?._count||0,blocked:groups.find(g=>!g.active)?._count||0},actorId:r.actor.id};
 },undefined,true)}
 async profiles(r:AuthRequest,q:D.ProfileQuery){return this.transaction(r,async tx=>{
  const search=q.q?{OR:[{lastName:{contains:q.q,mode:'insensitive' as const}},{firstName:{contains:q.q,mode:'insensitive' as const}}]}:{},common={schoolId:r.actor.schoolId,userId:null,...search},opts={select:person,orderBy:[{lastName:'asc' as const},{id:'asc' as const}],take:51,skip:(q.page-1)*50};
  const rows=q.role==='TEACHER'||q.role==='ASSISTANT'?await tx.staffProfile.findMany({where:{...common,active:true,kind:q.role==='TEACHER'?'TEACHER':'STAFF'},...opts}):q.role==='PARENT'?await tx.guardian.findMany({where:{...common,active:true},...opts}):await tx.student.findMany({where:common,...opts});
  return {items:rows.slice(0,50).map(p=>({id:p.id,name:fullname(p)})),page:q.page,hasNext:rows.length>50};
 },undefined,true)}
 async hashWork<T>(r:AuthRequest,work:()=>Promise<T>){if(this.hashes.has(r.actor.id)||this.hashes.size>=2)throw new UserError('USER_BUSY',429);this.hashes.add(r.actor.id);try{return await work()}catch(e){if(e instanceof UserError&&(e.getResponse() as {code?:string}).code==='USER_STEP_UP')await this.db.$transaction(tx=>this.record(tx,r,'USER_SECURITY_DENIED',r.actor.id,{operation:'CREDENTIAL_PROOF'}));throw e}finally{this.hashes.delete(r.actor.id)}}
 async create(r:AuthRequest,b:D.CreateUser){this.admin(r);if(b.includeCard&&!['TEACHER','ASSISTANT','ACCOUNTANT'].includes(b.role))throw new UserError('USER_PROFILE');let stage:UserCreationStage='SESSION';try{return await this.hashWork(r,async()=>{
  // Check the live session before expensive password work as well as at commit.
  await this.transaction(r,async()=>true,undefined,true);
  stage='HASH';
  const hash=await argon2.hash(b.password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  stage='VALIDATE';
  return this.transaction(r,async tx=>{
   if(await tx.user.count({where:{login:b.login}}))throw new UserError('USER_DUPLICATE',409);
   if(b.role==='ACCOUNTANT'&&b.profileId)throw new UserError('USER_PROFILE');
   if(b.role!=='ACCOUNTANT'){
    const p=b.role==='TEACHER'||b.role==='ASSISTANT'?await tx.staffProfile.findFirst({where:{id:b.profileId,schoolId:r.actor.schoolId,active:true,kind:b.role==='TEACHER'?'TEACHER':'STAFF'},select:{userId:true}}):b.role==='PARENT'?await tx.guardian.findFirst({where:{id:b.profileId,schoolId:r.actor.schoolId,active:true},select:{userId:true}}):await tx.student.findFirst({where:{id:b.profileId,schoolId:r.actor.schoolId},select:{userId:true}});
    if(!p||p.userId)throw new UserError('USER_PROFILE');
   }
   const id=randomUUID();stage='CONTEXT';await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;
   stage='SAVE';
   await tx.$queryRaw`SELECT create_managed_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.role},${b.profileId||null}::uuid,${b.login},${b.name||''},${hash})`;
   const after={id,login:b.login,role:b.role,profileId:b.profileId||null,mustChangePassword:true};
   stage='AUDIT';
   await this.record(tx,r,'USER_CREATED',id,after,undefined,b.reason);
   if(b.role==='ACCOUNTANT')await this.record(tx,r,'FINANCE_ACCOUNT_CREATED',id,after,undefined,b.reason);
   stage='READ';const {securityVersion,...u}=await this.target(tx,r,id);
   const issued=b.includeCard?{cards:[{id:u.id,name:u.name,login:u.login,role:u.role,version:securityVersion,password:b.password}],pdf:(await staffCardsPdf([{id:u.id,name:u.name,login:u.login,role:u.role,version:securityVersion,password:b.password}])).toString('base64')}:undefined;
   stage='COMMIT';return {...u,version:securityVersion,...(issued?{issued}:{})};
  });
 })}catch(error){if(error instanceof HttpException&&error.getStatus()<500)throw error;const failure=new UserCreationError(stage,error);console.error('USER_CREATE_FAILED',failure.diagnostic);throw failure}}
 async detail(r:AuthRequest,id:string){return this.transaction(r,tx=>this.permissionInfo(tx,r,id),undefined,true)}
 async permissionInfo(tx:Tx,r:AuthRequest,id:string){const u=await this.target(tx,r,id),[j,f]=await Promise.all([tx.journalPermission.findFirst({where:{schoolId:r.actor.schoolId,userId:id}}),tx.financePermission.findFirst({where:{schoolId:r.actor.schoolId,userId:id}})]);
  const assistant=u.role==='ASSISTANT',director=u.role==='DIRECTOR',teacher=u.role==='TEACHER',accountant=u.role==='ACCOUNTANT',academic=director||teacher||assistant&&!!j?.canRead,finance=director||accountant||assistant&&!!f?.canRead;
  const journalExport=director||teacher||assistant&&!!j?.canExport,financeExport=director||accountant||assistant&&!!f?.canExport;
  const matrix=[{key:'journal',name:'Elektron jurnal va davomat',read:academic,write:director||teacher||assistant&&!!j?.canCorrect,export:journalExport,approve:null,scope:teacher?'Faqat biriktirilgan darslar; vaqt chegarasi amal qiladi':academic?'Jurnal vakolatlari doirasida':'Ruxsat yo‘q'},
   {key:'academicReports',name:'Akademik hisobotlar',read:academic,write:null,export:journalExport,approve:null,scope:teacher?'Faqat biriktirilgan sinf/guruh va fanlar':'Jurnal qamrovi'},
   {key:'grading',name:'Baholash siyosati',read:director||assistant&&!!j?.canRead,write:director,export:null,approve:director,scope:'Siyosatni faqat direktor o‘zgartiradi'},
   {key:'finance',name:'Moliya',read:finance,write:director||accountant||assistant&&!!f?.canWrite,export:financeExport,approve:director,scope:'Chegirma, hisobni kamaytirish va qaytarishning yakuniy tasdig‘i faqat direktorda'},
   {key:'financeReports',name:'Moliya hisoboti',read:finance,write:null,export:financeExport,approve:null,scope:'Moliyaviy qamrov'},
   {key:'management',name:'O‘quvchilar, sinflar, guruhlar va jadval boshqaruvi',read:director,write:director,export:director,approve:null,scope:'Boshqaruv ekranlari faqat direktor uchun'},
   {key:'users',name:'Foydalanuvchilar, huquqlar va sessiyalar',read:director,write:director,export:null,approve:director,scope:'Direktor; boshqa rollarga berilmaydi'},
   {key:'audit',name:'O‘zgarishlar jurnali',read:director,write:false,export:null,approve:null,scope:'Tarixni hech bir rol UI/API orqali tahrirlamaydi'},
   {key:'personal',name:'Shaxsiy kabinet',read:u.role==='PARENT'||u.role==='STUDENT',write:null,export:null,approve:null,scope:u.role==='PARENT'?'Faqat tasdiqlangan, amaldagi farzand bog‘lanishlari; moliya uchun financialAccess ham kerak':u.role==='STUDENT'?'Faqat o‘z natijalari':'Rolga mos ish kabineti'}];
  const children=u.guardian?await tx.studentGuardian.findMany({where:{schoolId:r.actor.schoolId,guardianId:u.guardian.id,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}]},select:{student:{select:{id:true,studentNo:true,lastName:true,firstName:true,middleName:true}},financialAccess:true},take:101}):[];
  return {user:{id:u.id,name:u.name,login:u.login,role:u.role,active:u.active,version:u.securityVersion,mustChangePassword:u.mustChangePassword},journal:{version:j?.version||0,canRead:!!j?.canRead,canCorrect:!!j?.canCorrect,canExport:!!j?.canExport,canReopen:!!j?.canReopen},finance:{version:f?.version||0,canRead:!!f?.canRead,canWrite:!!f?.canWrite,canExport:!!f?.canExport},matrix,editable:assistant,children:children.slice(0,100).map(x=>({id:x.student.id,studentNo:x.student.studentNo,name:fullname(x.student),financialAccess:x.financialAccess})),childrenHasNext:children.length>100};
 }
 async permissions(r:AuthRequest,id:string,b:D.UserPermission){return this.transaction(r,async tx=>{
  const u=await this.target(tx,r,id);if(u.role!=='ASSISTANT')throw new UserError('USER_PROTECTED',403);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409);
  if(!b.journalRead&&(b.journalCorrect||b.journalExport||b.journalReopen)||!b.financeRead&&(b.financeWrite||b.financeExport))throw new UserError('USER_PERMISSION');
  const [j,f]=await Promise.all([tx.journalPermission.findFirst({where:{schoolId:r.actor.schoolId,userId:id}}),tx.financePermission.findFirst({where:{schoolId:r.actor.schoolId,userId:id}})]);
  if((j?.version||0)!==b.journalVersion||(f?.version||0)!==b.financeVersion)throw new UserError('USER_STALE',409);
  const jd={canRead:b.journalRead,canCorrect:b.journalCorrect,canExport:b.journalExport,canReopen:b.journalReopen},fd={canRead:b.financeRead,canWrite:b.financeWrite,canExport:b.financeExport};
  const changedJ=Object.entries(jd).some(([k,v])=>!!j?.[k as keyof typeof jd]!==v),changedF=Object.entries(fd).some(([k,v])=>!!f?.[k as keyof typeof fd]!==v);
  const reduced=Object.entries(jd).some(([k,v])=>!!j?.[k as keyof typeof jd]&&!v)||Object.entries(fd).some(([k,v])=>!!f?.[k as keyof typeof fd]&&!v);
  if(changedJ){const row=await tx.journalPermission.upsert({where:{userId:id},create:{schoolId:r.actor.schoolId,userId:id,...jd,version:1},update:{...jd,version:{increment:1}}});await this.record(tx,r,'JOURNAL_PERMISSION_CHANGED',id,row,j,b.reason)}
  if(changedF){await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;const row=await tx.financePermission.upsert({where:{userId:id},create:{schoolId:r.actor.schoolId,userId:id,...fd,version:1},update:{...fd,version:{increment:1}}});await this.record(tx,r,'FINANCE_PERMISSION_CHANGED',id,row,f,b.reason)}
  if(reduced)await revokeUserSessions(tx,r,id,b.reason);
  return this.permissionInfo(tx,r,id);
 },id)}
 async state(r:AuthRequest,id:string,b:D.UserState){return this.transaction(r,async tx=>{
  const u=await this.target(tx,r,id);if(u.role==='DIRECTOR'||id===r.actor.id||r.technicalAdmin&&!await technicalAdminAccountTarget(tx,r,id))throw new UserError('USER_PROTECTED',403);if(u.securityVersion!==b.version||u.active===b.active)throw new UserError('USER_STALE',409);if(b.active&&((u.role==='TEACHER'||u.role==='ASSISTANT')&&(!u.staff||!u.staff.active)||u.role==='PARENT'&&(!u.guardian||!u.guardian.active)))throw new UserError('USER_PROFILE');
  const [result]=await tx.$queryRaw<{version:number}[]>`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.version},${b.active?'UNBLOCK':'BLOCK'},NULL) AS version`;
  const after={active:b.active,version:result.version,operation:b.active?'UNBLOCK':'BLOCK'};await this.record(tx,r,'USER_SECURITY_CHANGED',id,after,{active:u.active,version:u.securityVersion},b.reason);
  if(u.role==='ACCOUNTANT'){await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true)`;await this.record(tx,r,'FINANCE_ACCOUNT_STATE_CHANGED',id,after,{active:u.active,version:u.securityVersion},b.reason)}
  return {id,...after};
 },id,false,true)}
 async sessions(r:AuthRequest,q:D.UsersQuery){return this.transaction(r,async tx=>{
  if(q.userId)await this.target(tx,r,q.userId);
  const now=new Date();
  const [result]=await tx.$queryRaw<{total:number;items:{id:string;userId:string;createdAt:string;lastSeenAt:string;expiresAt:string;name:string;login:string;role:string;version:number;current:boolean}[]}[]>(Prisma.sql`
   WITH valid AS(SELECT s."id",s."userId",s."createdAt" AT TIME ZONE 'UTC' AS "createdAt",s."lastSeenAt" AT TIME ZONE 'UTC' AS "lastSeenAt",s."expiresAt" AT TIME ZONE 'UTC' AS "expiresAt",u."name",u."login",u."role",u."securityVersion" AS version,(s."id"=${r.sessionId}::uuid) AS current
    FROM "Session" s JOIN "User" u ON u."id"=s."userId" AND u."schoolId"=${r.actor.schoolId}
    WHERE u."active" AND s."securityVersion"=u."securityVersion" AND s."expiresAt">${now} AND s."lastSeenAt">((${now} AT TIME ZONE 'UTC')-security_idle_interval(u.id,false))
    ${q.userId?Prisma.sql`AND u."id"=${q.userId}::uuid`:Prisma.empty}
    ${q.role?Prisma.sql`AND u."role"=${q.role}::"Role"`:Prisma.empty}
    ${q.state==='BLOCKED'?Prisma.sql`AND FALSE`:Prisma.empty}
    ${q.q?Prisma.sql`AND (u."name" ILIKE '%'||${q.q}||'%' OR u."login" ILIKE '%'||${q.q}||'%')`:Prisma.empty}
   ) SELECT (SELECT count(*)::int FROM valid) AS total,COALESCE((SELECT jsonb_agg(v ORDER BY v."lastSeenAt" DESC,v.id) FROM(SELECT * FROM valid ORDER BY "lastSeenAt" DESC,id LIMIT 50 OFFSET ${(q.page-1)*50}) v),'[]'::jsonb) AS items`);
  return {items:result.items.map(({name,login,role,...s})=>({...s,user:{id:s.userId,name,login,role}})),total:result.total,page:q.page,hasNext:q.page*50<result.total};
 },undefined,true)}
 async revokeOne(r:AuthRequest,id:string,b:D.UserVersion){this.admin(r);const s=await this.db.session.findFirst({where:{id,user:{schoolId:r.actor.schoolId}},select:{userId:true}});if(!s)throw new NotFoundException();return this.transaction(r,async tx=>{
  const u=await this.target(tx,r,s.userId);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409);
  const result=await tx.session.deleteMany({where:{id,userId:u.id,securityVersion:u.securityVersion}});if(result.count!==1)throw new UserError('USER_STALE',409);
  await this.record(tx,r,'USER_SESSION_REVOKED',u.id,{sessionId:id},undefined,b.reason);return {ok:true,current:id===r.sessionId};
 },s.userId)}
 async revokeAll(r:AuthRequest,id:string,b:D.UserVersion){return this.transaction(r,async tx=>{const u=await this.target(tx,r,id);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409);if(r.technicalAdmin&&!await technicalAdminAccountTarget(tx,r,id))throw new UserError('USER_PROTECTED',403);const version=await revokeUserSessions(tx,r,id,b.reason);return {id,version,current:id===r.actor.id}},id,false,true)}
 async proof(r:AuthRequest,password:string){await this.auth.limit('user-security:'+r.actor.id,5);const u=await this.db.user.findFirst({where:{id:r.actor.id,schoolId:r.actor.schoolId,active:true,securityVersion:r.actor.securityVersion},select:{passwordHash:true,totpEncrypted:true,totpCounter:true,mustChangePassword:true}});if(!u||!await argon2.verify(u.passwordHash,password))throw new UserError('USER_STEP_UP',403);return u}
 async otp(tx:Tx,r:AuthRequest,p:Awaited<ReturnType<UsersService['proof']>>,code?:string,required=true){
  const current=await tx.user.findFirst({where:{id:r.actor.id,schoolId:r.actor.schoolId,active:true,securityVersion:r.actor.securityVersion},select:{passwordHash:true,totpEncrypted:true,mustChangePassword:true}});
  if(!current||current.passwordHash!==p.passwordHash||current.totpEncrypted!==p.totpEncrypted||current.mustChangePassword!==p.mustChangePassword)throw new UserError('USER_STALE',409);
  if(!required)return;
  if(!p.totpEncrypted||!code)throw new UserError('USER_STEP_UP',403);
  const now=Date.now(),delta=totp(decrypt(p.totpEncrypted)).validate({token:code,timestamp:now,window:1});if(delta===null)throw new UserError('USER_STEP_UP',403);
  const counter=BigInt(Math.floor(now/30000)+delta),changed=await tx.user.updateMany({where:{id:r.actor.id,securityVersion:r.actor.securityVersion,OR:[{totpCounter:null},{totpCounter:{lt:counter}}]},data:{totpCounter:counter}});if(changed.count!==1)throw new UserError('USER_STEP_UP',403);
 }
 async reset(r:AuthRequest,id:string,b:D.AdminProof|D.ResetUserPassword,mode:'RESET_PASSWORD'|'RESET_MFA'){this.admin(r);return this.hashWork(r,async()=>{
  await this.transaction(r,async tx=>{const u=await this.target(tx,r,id);if(u.role==='DIRECTOR'||id===r.actor.id)throw new UserError('USER_PROTECTED',403);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409)},id,true);
  const proof=await this.proof(r,b.currentPassword),hash=mode==='RESET_PASSWORD'?await argon2.hash((b as D.ResetUserPassword).password,{type:argon2.argon2id,memoryCost:65536,timeCost:3}):null;
  return this.transaction(r,async tx=>{const u=await this.target(tx,r,id);if(u.securityVersion!==b.version)throw new UserError('USER_STALE',409);await this.otp(tx,r,proof,b.code);
   const [result]=await tx.$queryRaw<{version:number}[]>`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.version},${mode},${hash}) AS version`;
   await this.record(tx,r,'USER_SECURITY_CHANGED',id,{operation:mode,version:result.version,mustChangePassword:mode==='RESET_PASSWORD'||u.mustChangePassword},undefined,b.reason);return {id,version:result.version};
  },id);
 })}
 async ownPassword(r:AuthRequest,b:D.OwnPassword){return this.hashWork(r,async()=>{
  // Only an authenticated teacher/parent's mandatory setup may omit the password
  // just verified by login. The snapshot is checked again under the User lock.
  let proof:Awaited<ReturnType<UsersService['proof']>>;
  if(b.currentPassword!==undefined&&b.currentPassword!==null)proof=await this.proof(r,b.currentPassword);
  else{
   await this.auth.limit('user-security:'+r.actor.id,5);
   const u=await this.db.user.findFirst({where:{id:r.actor.id,schoolId:r.actor.schoolId,role:{in:['TEACHER','PARENT']},active:true,securityVersion:r.actor.securityVersion,mustChangePassword:true},select:{passwordHash:true,totpEncrypted:true,totpCounter:true,mustChangePassword:true}});
   if(!['TEACHER','PARENT'].includes(r.actor.role)||!u)throw new UserError('USER_STEP_UP',403);
   proof=u;
  }
  if(await argon2.verify(proof.passwordHash,b.password))throw new UserError('USER_PASSWORD');
  const hash=await argon2.hash(b.password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  return this.journal.transaction(r,async tx=>{await this.otp(tx,r,proof,b.code,!!proof.totpEncrypted||['DIRECTOR','DEPUTY','ACCOUNTANT','CASHIER','ADMIN','AUDITOR'].includes((await loginSecurityPolicy(tx,r.actor.id)).role));const [result]=await tx.$queryRaw<{version:number}[]>`SELECT users_change_own_password(${r.actor.id}::uuid,${r.sessionId}::uuid,${r.actor.securityVersion},${proof.passwordHash},${hash}) AS version`;
   await this.record(tx,r,'USER_PASSWORD_CHANGED',r.actor.id,{version:result.version,mustChangePassword:false},undefined,'Foydalanuvchi o‘z parolini almashtirdi');return {ok:true};
  });
 })}
}
@Controller('users') @Director()
export class UsersController {
 constructor(private readonly service:UsersService){}
 @Get() list(@Req()r:AuthRequest,@Query()q:D.UsersQuery){return this.service.list(r,q)}
 @Get('profiles') profiles(@Req()r:AuthRequest,@Query()q:D.ProfileQuery){return this.service.profiles(r,q)}
 @Get('sessions') sessions(@Req()r:AuthRequest,@Query()q:D.UsersQuery){return this.service.sessions(r,q)}
 @Get(':id/permissions') detail(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string){return this.service.detail(r,id)}
 @Post() create(@Req()r:AuthRequest,@Body()b:D.CreateUser){return this.service.create(r,b)}
 @Post(':id/state') state(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.UserState){return this.service.state(r,id,b)}
 @Post(':id/permissions') permissions(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.UserPermission){return this.service.permissions(r,id,b)}
 @Post(':id/password') reset(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.ResetUserPassword){return this.service.reset(r,id,b,'RESET_PASSWORD')}
 @Post(':id/mfa') mfa(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.AdminProof){return this.service.reset(r,id,b,'RESET_MFA')}
 @Post('sessions/:id/revoke') revoke(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.UserVersion){return this.service.revokeOne(r,id,b)}
 @Post(':id/sessions/revoke') revokeAll(@Req()r:AuthRequest,@Param('id',new ParseUUIDPipe())id:string,@Body()b:D.UserVersion){return this.service.revokeAll(r,id,b)}
}
@Controller('auth')
export class PasswordController {
 constructor(private readonly service:UsersService){}
 @Post('password') @Authenticated() @PasswordSetup() change(@Req()r:AuthRequest,@Body()b:D.OwnPassword){return this.service.ownPassword(r,b)}
}
