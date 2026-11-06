import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it,vi} from 'vitest';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {Client} from 'pg';
function target(value:string|undefined,role:string){try{const u=new URL(value||'');return ['postgres:','postgresql:'].includes(u.protocol)&&['localhost','127.0.0.1'].includes(u.hostname)&&/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname)&&u.username===role?u:null}catch{return null}}
const appTarget=target(process.env.DATABASE_URL,'maktabcrm_app'),ownerTarget=target(process.env.MIGRATION_DATABASE_URL,'maktabcrm_migrator');
if(process.env.MAKTABCRM_TEST_DB!=='1'||!appTarget||!ownerTarget||appTarget.pathname!==ownerTarget.pathname||(appTarget.port||'5432')!==(ownerTarget.port||'5432'))throw Error('Separate LOCAL test database required');
const require=createRequire(import.meta.url);require('reflect-metadata');
const {PrismaClient}=require('@prisma/client'),{PrismaPg}=require('@prisma/adapter-pg'),argon2=require('argon2');
const {createApp}=require('../apps/api/dist/app'),{digest,token,encrypt}=require('../apps/api/dist/crypto'),{totp,AuthService}=require('../apps/api/dist/auth');
const {UsersService}=require('../apps/api/dist/users'),{temporaryPassword,teacherLoginStem}=require('../apps/api/dist/staff-credentials');
const fixtures=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.MIGRATION_DATABASE_URL}),errorFormat:'minimal'}),db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL}),errorFormat:'minimal'}),migration=new Client({connectionString:process.env.MIGRATION_DATABASE_URL});
const password='Synthetic-staff-access-tests-2026!',reason='Synthetic reviewed staff access action',secret='JBSWY3DPEHPK3PXP';
let app:any,base:string,hash:string,f:any;
class Agent{
 cookies=new Map<string,string>();csrf='';
 async prepare(){this.csrf=(await this.send('/auth/csrf')).data.token}
 async send(path:string,method='GET',body?:unknown,extra:Record<string,string>={}){
  const r=await fetch(base+'/api'+path,{method,headers:{origin:process.env.APP_ORIGIN!,cookie:[...this.cookies].map(([k,v])=>k+'='+v).join('; '),...(method==='GET'?{}:{'content-type':'application/json','x-csrf-token':this.csrf}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
  for(const c of r.headers.getSetCookie()){const p=c.split(';')[0],at=p.indexOf('=');this.cookies.set(p.slice(0,at),p.slice(at+1))}
  return {status:r.status,headers:r.headers,data:r.headers.get('content-type')?.includes('json')?await r.json():Buffer.from(await r.arrayBuffer())};
 }
}
async function agent(user:any){const a=new Agent();await a.prepare();const raw=token();await fixtures.session.create({data:{userId:user.id,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+43200000)}});a.cookies.set('maktab_session',raw);return a}
async function profile(firstName='Shohijahon',extra:any={}){return fixtures.staffProfile.create({data:{schoolId:'school',employeeNo:'S'+randomUUID().slice(0,10).toUpperCase(),lastName:'Synthetic',firstName,kind:'TEACHER',position:'Teacher',startDate:new Date('2026-01-01'),...extra}})}
async function ok(a:Agent,path:string,body?:unknown){const r=await a.send(path,body===undefined?'GET':'POST',body);expect(r.status,JSON.stringify(r.data)).toBe(body===undefined?200:201);return r.data}
beforeAll(async()=>{
 await migration.connect();await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app');
 for(const d of readdirSync('apps/api/prisma/migrations',{withFileTypes:true}).filter(d=>d.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name)))await migration.query(readFileSync('apps/api/prisma/migrations/'+d.name+'/migration.sql','utf8'));
 hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});app=await createApp();await app.listen(0,'127.0.0.1');base=await app.getUrl();
 for(const [m,n] of [['level-groups','LevelGroupService'],['pupil-import','PupilImportService'],['staff-import','StaffImportService'],['teacher-import','TeacherImportService'],['student-import','StudentImportService'],['group-import','GroupImportService'],['schedule-import','ScheduleImportService']])app.get(require('../apps/api/dist/'+m)[n]).onModuleDestroy();
});
beforeEach(async()=>{
 await migration.query('TRUNCATE "School" CASCADE');await migration.query('TRUNCATE "RateLimit"');await fixtures.school.create({data:{id:'school'}});
 const users:any={},agents:any={};for(const role of ['DIRECTOR','ASSISTANT','ACCOUNTANT','TEACHER','PARENT','STUDENT']){users[role]=await fixtures.user.create({data:{schoolId:'school',login:'staff_'+role.toLowerCase(),name:'Synthetic '+role,role,passwordHash:hash,...(role==='DIRECTOR'?{totpEncrypted:encrypt(secret)}:{})}});agents[role]=await agent(users[role])}
 const teacher=await profile('Teacher',{userId:users.TEACHER.id});await profile('Assistant',{userId:users.ASSISTANT.id,kind:'STAFF'});f={users,...agents,a:agents.DIRECTOR,teacher};
});
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers()});
afterAll(async()=>{if(app)await app.close();await db.$disconnect();await fixtures.$disconnect();await migration.end()});
describe('staff account cards and teacher password authentication',()=>{
 it('creates independent cryptographic 14-character passwords and safe Latin/Cyrillic login stems',()=>{
  const values=Array.from({length:100},()=>temporaryPassword());expect(new Set(values).size).toBe(100);for(const value of values){expect(value).toHaveLength(14);expect(value).toMatch(/[A-Z]/);expect(value).toMatch(/[a-z]/);expect(value).toMatch(/[0-9]/);expect(value).toMatch(/[@#%!?]/)}
  expect(teacherLoginStem('SHohijahon')).toBe('shohijahonteacher');expect(teacherLoginStem('O‘tkir')).toBe('otkirteacher');expect(teacherLoginStem('Шоҳижахон')).toBe('shohijaxonteacher');expect(teacherLoginStem('***')).toBe('xodimteacher');expect(teacherLoginStem('A'.repeat(100)).length).toBeLessThan(64);
 });
 it('allows teacher password login, forces the initial change, revokes old sessions and needs no MFA for later changes',async()=>{
  const p=await profile(),issued=await ok(f.a,'/staff-access/teachers',{profileIds:[p.id],reason}),c=issued.cards[0],a=new Agent();await a.prepare();
  expect((await a.send('/auth/login','POST',{login:c.login,password:c.password})).data.next).toBe('password-change');expect((await a.send('/auth/me')).data.mustChangePassword).toBe(true);expect((await a.send('/auth/setup')).status).toBe(401);expect(await db.challenge.count({where:{userId:c.id}})).toBe(0);
  expect((await a.send('/journal/catalog')).data.code).toBe('PASSWORD_CHANGE_REQUIRED');expect((await a.send('/staff-access')).data.code).toBe('PASSWORD_CHANGE_REQUIRED');
  expect((await a.send('/auth/password','POST',{password:c.password})).status).toBe(400);
  await ok(a,'/auth/password',{password:'Synthetic-personal-teacher-2026!'});expect((await a.send('/auth/me')).status).toBe(401);
  expect((await a.send('/auth/login','POST',{login:c.login,password:c.password})).status).toBe(401);
  expect((await a.send('/auth/login','POST',{login:c.login,password:'Synthetic-personal-teacher-2026!'})).data.next).toBe('dashboard');expect((await a.send('/journal/catalog')).status).toBe(200);
  expect((await a.send('/auth/password','POST',{password:'Synthetic-new-teacher-2026!'})).status).toBe(403);
  expect((await a.send('/auth/password','POST',{currentPassword:'wrong',password:'Synthetic-new-teacher-2026!'})).status).toBe(403);
  await ok(a,'/auth/password',{currentPassword:'Synthetic-personal-teacher-2026!',password:'Synthetic-new-teacher-2026!'});
  expect((await f.a.send('/staff-access/issued/export','POST',{cards:[{id:c.id,version:c.version}]})).status).toBe(409);
 });
 it('limits passwordless-current setup to authenticated mandatory teachers and rolls back on audit failure or stale proof',async()=>{
  const body={password:'Synthetic-first-setup-new-2026!'},anonymous=new Agent();await anonymous.prepare();
  expect((await anonymous.send('/auth/password','POST',body)).status).toBe(401);
  for(const role of ['DIRECTOR','ASSISTANT','ACCOUNTANT','TEACHER','PARENT','STUDENT'])expect((await f[role].send('/auth/password','POST',body)).status).toBe(role==='PARENT'?401:403);
  for(const role of ['DIRECTOR','ASSISTANT','ACCOUNTANT','PARENT','STUDENT']){await fixtures.user.update({where:{id:f.users[role].id},data:{mustChangePassword:true}});expect((await f[role].send('/auth/password','POST',body)).status).toBe(role==='PARENT'?401:403);await fixtures.user.update({where:{id:f.users[role].id},data:{mustChangePassword:false}})}
  await fixtures.user.update({where:{id:f.users.TEACHER.id},data:{mustChangePassword:true}});
  expect((await f.TEACHER.send('/auth/password','POST',body,{'x-csrf-token':'invalid'})).status).toBe(403);
  const service=app.get(UsersService);vi.spyOn(service,'record').mockRejectedValueOnce(Error('Synthetic audit unavailable'));
  expect((await f.TEACHER.send('/auth/password','POST',body)).status).toBe(500);expect((await db.user.findUnique({where:{id:f.users.TEACHER.id}})).passwordHash).toBe(hash);expect((await f.TEACHER.send('/auth/me')).status).toBe(200);vi.restoreAllMocks();
  const original=argon2.hash;vi.spyOn(argon2,'hash').mockImplementationOnce(async(...args:any[])=>{const h=await original(...args);await fixtures.user.update({where:{id:f.users.TEACHER.id},data:{mustChangePassword:false}});return h});
  expect((await f.TEACHER.send('/auth/password','POST',body)).status).toBe(409);expect((await db.user.findUnique({where:{id:f.users.TEACHER.id}})).passwordHash).toBe(hash);
 });
 it('reissues only unchanged active teacher passwords, skips changed teachers and never returns another staff password',async()=>{
  const p1=await profile('PendingOne'),p2=await profile('PendingTwo'),old=await ok(f.a,'/staff-access/teachers',{profileIds:[p1.id,p2.id],reason}),cards=old.cards.map((c:any)=>({id:c.id,version:c.version}));
  const changed=old.cards[1],a=new Agent();await a.prepare();await ok(a,'/auth/login',{login:changed.login,password:changed.password});await ok(a,'/auth/password',{password:'Synthetic-teacher-personal-safe-2026!'});
  await fixtures.user.update({where:{id:f.users.ACCOUNTANT.id},data:{mustChangePassword:true}});
  const list=await ok(f.a,'/staff-access/teachers/pending');expect(list.items.map((u:any)=>u.id)).toEqual([old.cards[0].id]);expect(JSON.stringify(list)).not.toContain('passwordHash');expect(JSON.stringify(list)).not.toContain(old.cards[0].password);
  const teacher=await agent(await db.user.findUnique({where:{id:old.cards[0].id}})),before=await db.user.findUnique({where:{id:changed.id}}),accountant=await db.user.findUnique({where:{id:f.users.ACCOUNTANT.id}}),body={cards,reason,currentPassword:password,code:totp(secret).generate()};
  expect((await f.a.send('/staff-access/teachers/reissue','POST',{...body,currentPassword:'wrong'})).status).toBe(403);
  const issued=await ok(f.a,'/staff-access/teachers/reissue',body);expect(issued.cards).toHaveLength(1);expect(issued.skipped).toBe(1);const c=issued.cards[0];expect(c.id).toBe(old.cards[0].id);expect(c.password).toHaveLength(14);expect(c.password).not.toBe(old.cards[0].password);expect(c.version).toBe(1);expect(await argon2.verify((await db.user.findUnique({where:{id:c.id}})).passwordHash,c.password)).toBe(true);expect((await teacher.send('/auth/me')).status).toBe(401);
  expect(await db.user.findUnique({where:{id:changed.id}})).toEqual(before);expect(await db.user.findUnique({where:{id:f.users.ACCOUNTANT.id}})).toEqual(accountant);
  expect((await f.a.send('/staff-access/issued/export','POST',{cards:issued.cards.map((c:any)=>({id:c.id,version:c.version}))})).status).toBe(201);
  expect((await f.a.send('/staff-access/teachers/reissue','POST',body)).status).toBe(409);
  expect((await f.a.send('/staff-access/teachers/reissue','POST',{...body,cards:[{id:c.id,version:c.version}]})).status).toBe(403);
  const audits=JSON.stringify(await db.auditEvent.findMany(),(_k,v)=>typeof v==='bigint'?String(v):v);expect(audits).not.toContain(c.password);expect(audits).not.toContain(old.cards[0].password);
 });
 it('denies unauthorized, non-teacher, inactive, oversized and forged teacher reissue requests',async()=>{
  await fixtures.user.update({where:{id:f.users.TEACHER.id},data:{mustChangePassword:true}});const body={cards:[{id:f.users.TEACHER.id,version:0}],reason,currentPassword:password,code:totp(secret).generate()},a=new Agent();await a.prepare();
  expect((await a.send('/staff-access/teachers/pending')).status).toBe(401);expect((await a.send('/staff-access/teachers/reissue','POST',body)).status).toBe(401);
  for(const role of ['ASSISTANT','ACCOUNTANT','PARENT','STUDENT']){expect((await f[role].send('/staff-access/teachers/pending')).status).toBe(403);expect((await f[role].send('/staff-access/teachers/reissue','POST',body)).status).toBe(403)}
  expect((await f.TEACHER.send('/staff-access/teachers/reissue','POST',body)).status).toBe(403);
  for(const extra of [{cards:[]},{cards:Array.from({length:26},()=>({id:randomUUID(),version:0}))},{role:'DIRECTOR'},{cards:[{id:f.users.TEACHER.id,version:0,password:'forged'}]}])expect((await f.a.send('/staff-access/teachers/reissue','POST',{...body,...extra})).status).toBe(400);
  expect((await f.a.send('/staff-access/teachers/reissue','POST',{...body,cards:[...body.cards,...body.cards]})).status).toBe(409);
  expect((await f.a.send('/staff-access/teachers/reissue','POST',body,{'x-csrf-token':'invalid'})).status).toBe(403);
  for(const id of [f.users.ACCOUNTANT.id,randomUUID()])expect((await f.a.send('/staff-access/teachers/reissue','POST',{...body,cards:[{id,version:0}]})).status).toBe(404);
  await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{active:false,endDate:new Date('2026-10-18')}});expect((await ok(f.a,'/staff-access/teachers/pending')).items).toEqual([]);expect((await f.a.send('/staff-access/teachers/reissue','POST',body)).status).toBe(404);
 });
 it('revalidates teacher changes after hashing and atomically rolls back all reset hashes, sessions and TOTP on PDF failure',async()=>{
  const p1=await profile('ReissueOne'),p2=await profile('ReissueTwo'),old=await ok(f.a,'/staff-access/teachers',{profileIds:[p1.id,p2.id],reason}),cards=old.cards.map((c:any)=>({id:c.id,version:c.version})),body={cards,reason,currentPassword:password,code:totp(secret).generate()},before=await db.user.findMany({where:{id:{in:cards.map((c:any)=>c.id)}}});
  const pdf=require('../apps/api/dist/staff-credentials');vi.spyOn(pdf,'staffCardsPdf').mockRejectedValueOnce(Error('Synthetic PDF unavailable'));
  expect((await f.a.send('/staff-access/teachers/reissue','POST',body)).status).toBe(500);expect(await db.user.findMany({where:{id:{in:cards.map((c:any)=>c.id)}}})).toEqual(before);expect((await db.user.findUnique({where:{id:f.users.DIRECTOR.id}})).totpCounter).toBeNull();vi.restoreAllMocks();
  const original=argon2.hash;let n=0;vi.spyOn(argon2,'hash').mockImplementation(async(...args:any[])=>{const h=await original(...args);if(++n===1)await fixtures.user.update({where:{id:cards[0].id},data:{mustChangePassword:false,securityVersion:{increment:1}}});return h});
  const issued=await ok(f.a,'/staff-access/teachers/reissue',body);expect(issued.cards.map((c:any)=>c.id)).toEqual([cards[1].id]);expect(issued.skipped).toBe(1);expect((await db.user.findUnique({where:{id:cards[0].id}})).passwordHash).toBe(before.find((u:any)=>u.id===cards[0].id).passwordHash);
 });
 it('keeps MFA for directors/accountants/assistants and denies blocked, archived, unlinked and incorrect teacher logins',async()=>{
  for(const role of ['DIRECTOR','ACCOUNTANT','ASSISTANT']){if(role==='ASSISTANT')await fixtures.staffAccessPermission.create({data:{userId:f.users[role].id,schoolId:'school',canRead:true}});const a=new Agent();await a.prepare();const r=await ok(a,'/auth/login',{login:f.users[role].login,password});expect(['enroll','verify']).toContain(r.next);expect((await a.send('/auth/me')).status).toBe(401)}
  const a=new Agent();await a.prepare();expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password:'wrong'})).status).toBe(401);
  await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{active:false,endDate:new Date('2026-10-18')}});expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(401);
  await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{active:true,endDate:null,userId:null}});expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(401);
  await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{userId:f.users.TEACHER.id}});await fixtures.user.update({where:{id:f.users.TEACHER.id},data:{active:false}});expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(401);
 });
 it('allocates base/1/2 logins atomically, preserves existing accounts and returns printable PDF only at issuance',async()=>{
  const profiles=[await profile(),await profile(),await profile()],issued=await ok(f.a,'/staff-access/teachers',{profileIds:profiles.map(p=>p.id),reason});
  expect(new Set(issued.cards.map((c:any)=>c.login))).toEqual(new Set(['shohijahonteacher','shohijahonteacher1','shohijahonteacher2']));expect(Buffer.from(issued.pdf,'base64').subarray(0,8).toString()).toBe('%PDF-1.7');
  const original=await db.user.findUnique({where:{id:f.users.TEACHER.id}});for(const c of issued.cards){const saved=await db.user.findUnique({where:{id:c.id}});expect(saved.mustChangePassword).toBe(true);expect(await argon2.verify(saved.passwordHash,c.password)).toBe(true);expect(saved.passwordHash).not.toBe(c.password)}
  const audits=await db.auditEvent.findMany(),text=JSON.stringify(audits,(_k,v)=>typeof v==='bigint'?String(v):v);for(const c of issued.cards)expect(text).not.toContain(c.password);expect(text).not.toContain('$argon2');
  expect((await f.a.send('/staff-access/teachers','POST',{profileIds:profiles.map(p=>p.id),reason})).status).toBe(409);expect(await db.user.findUnique({where:{id:f.users.TEACHER.id}})).toEqual(original);
  const list=await ok(f.a,'/staff-access');expect(JSON.stringify(list)).not.toMatch(/passwordHash|totp|"password"|tokenHash|"pdf"/);await ok(f.a,'/staff-access/issued/export',{cards:issued.cards.map((c:any)=>({id:c.id,version:c.version}))});
 });
 it('rejects anonymous, every non-director creation, overposted roles, duplicate/oversized IDs, archived and missing profiles',async()=>{
  const p=await profile(),body={profileIds:[p.id],reason},anon=new Agent();await anon.prepare();expect((await anon.send('/staff-access')).status).toBe(401);
  for(const role of ['TEACHER','ASSISTANT','ACCOUNTANT','PARENT','STUDENT']){expect((await f[role].send('/staff-access')).status).toBe(role==='PARENT'?401:403);expect((await f[role].send('/staff-access/teachers','POST',body)).status).toBe(403);expect((await f[role].send('/staff-access/'+f.users.TEACHER.id+'/temporary-password','POST',{version:0,reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(403)}
  for(const extra of [{profileIds:[p.id,p.id]},{profileIds:[]},{profileIds:Array.from({length:26},()=>randomUUID())},{role:'DIRECTOR'},{password:'malicious'}])expect((await f.a.send('/staff-access/teachers','POST',{...body,...extra})).status).toBe(400);
  expect((await f.a.send('/staff-access/teachers','POST',body,{'x-csrf-token':'invalid'})).status).toBe(403);await fixtures.staffProfile.update({where:{id:p.id},data:{active:false,endDate:new Date('2026-10-18')}});expect((await f.a.send('/staff-access/teachers','POST',body)).status).toBe(409);expect((await f.a.send('/staff-access/teachers','POST',{profileIds:[randomUUID()],reason})).status).toBe(409);
 });
 it('serializes parallel profile creation and rolls the complete batch back if the second required audit fails',async()=>{
  const p=await profile(),results=await Promise.all([f.a.send('/staff-access/teachers','POST',{profileIds:[p.id],reason}),f.a.send('/staff-access/teachers','POST',{profileIds:[p.id],reason})]);expect(results.map(r=>r.status).sort()).toEqual([201,429]);expect(await db.user.count({where:{staff:{id:p.id}}})).toBe(1);
  const p1=await profile('Rollback'),p2=await profile('Rollback'),service=app.get(UsersService),original=service.record.bind(service);let count=0;
  vi.spyOn(service,'record').mockImplementation(async(...args:any[])=>{if(args[2]==='USER_CREATED'&&++count===2)throw Error('Synthetic audit unavailable');return original(...args)});
  expect((await f.a.send('/staff-access/teachers','POST',{profileIds:[p1.id,p2.id],reason})).status).toBe(500);expect(await db.user.count({where:{login:{startsWith:'rollbackteacher'}}})).toBe(0);expect((await db.staffProfile.findUnique({where:{id:p1.id}})).userId).toBeNull();
 });
 it('gives assistants only separately granted login viewing/export and revokes sessions on permission reduction',async()=>{
  const id=f.users.ASSISTANT.id;expect((await f.ASSISTANT.send('/staff-access')).status).toBe(403);
  await ok(f.a,'/staff-access/permissions/'+id,{version:0,permissionVersion:0,canRead:true,canExport:false,reason});expect((await f.ASSISTANT.send('/staff-access')).status).toBe(200);expect((await f.ASSISTANT.send('/staff-access/export','POST',{ids:[f.users.TEACHER.id]})).status).toBe(403);
  await ok(f.a,'/staff-access/permissions/'+id,{version:0,permissionVersion:1,canRead:true,canExport:true,reason});const exported=await f.ASSISTANT.send('/staff-access/export','POST',{ids:[f.users.TEACHER.id]});expect(exported.status).toBe(201);expect(exported.data.subarray(0,8).toString()).toBe('%PDF-1.7');expect(exported.headers.get('cache-control')).toBe('no-store');
  expect((await f.ASSISTANT.send('/staff-access/teachers/pending')).status).toBe(403);expect((await f.ASSISTANT.send('/staff-access/teachers/reissue','POST',{cards:[{id:f.users.TEACHER.id,version:0}],reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(403);
  expect((await f.ASSISTANT.send('/staff-access/issued/export','POST',{cards:[{id:f.users.TEACHER.id,version:0}]})).status).toBe(403);
  expect((await f.a.send('/staff-access/export','POST',{ids:[f.users.DIRECTOR.id]})).status).toBe(404);expect((await f.a.send('/staff-access/export','POST',{ids:[randomUUID()]})).status).toBe(404);
  await ok(f.a,'/staff-access/permissions/'+id,{version:0,permissionVersion:2,canRead:true,canExport:false,reason});expect((await f.ASSISTANT.send('/staff-access')).status).toBe(401);
  const current=await db.user.findUnique({where:{id}}),a=await agent(current);expect((await a.send('/staff-access')).status).toBe(200);expect((await a.send('/staff-access/export','POST',{ids:[f.users.TEACHER.id]})).status).toBe(403);
 });
 it('prevents direct SQL permission grants without director/session/audit or broad table privileges',async()=>{
  const id=f.users.ASSISTANT.id,s=await db.session.findFirst({where:{userId:f.users.DIRECTOR.id}});
  await expect(db.staffAccessPermission.create({data:{userId:id,schoolId:'school',canRead:true}})).rejects.toBeDefined();
  await expect(db.$transaction((tx:any)=>tx.$queryRaw`SELECT set_staff_access(${f.users.DIRECTOR.id}::uuid,${s.id}::uuid,${id}::uuid,0,true,true)`)).rejects.toBeDefined();expect(await db.staffAccessPermission.count()).toBe(0);
  const ts=await db.session.findFirst({where:{userId:f.users.TEACHER.id}});await expect(db.$queryRaw`SELECT set_staff_access(${f.users.TEACHER.id}::uuid,${ts.id}::uuid,${id}::uuid,0,true,true)`).rejects.toBeDefined();
  await fixtures.session.update({where:{id:s.id},data:{expiresAt:new Date(Date.now()-1000)}});await expect(db.$queryRaw`SELECT set_staff_access(${f.users.DIRECTOR.id}::uuid,${s.id}::uuid,${id}::uuid,0,true,true)`).rejects.toBeDefined();expect(await db.staffAccessPermission.count()).toBe(0);
 });
 it('returns a single initial card only on explicit request and rolls the account back if PDF generation fails',async()=>{
  const p=await profile('Single'),initial=temporaryPassword(),body={role:'TEACHER',profileId:p.id,login:'single_initial_teacher',password:initial,includeCard:true,reason};
  const created=await ok(f.a,'/users',body);expect(created.issued.cards[0]).toMatchObject({id:created.id,password:initial});expect(Buffer.from(created.issued.pdf,'base64').subarray(0,8).toString()).toBe('%PDF-1.7');expect(JSON.stringify(await ok(f.a,'/staff-access'))).not.toContain(initial);
  const p2=await profile('PdfRollback');vi.spyOn(require('../apps/api/dist/staff-credentials'),'staffCardsPdf').mockRejectedValueOnce(Error('Synthetic PDF failure'));vi.spyOn(console,'error').mockImplementation(()=>{});
  expect((await f.a.send('/users','POST',{...body,profileId:p2.id,login:'single_pdf_rollback'})).status).toBe(500);expect(await db.user.count({where:{login:'single_pdf_rollback'}})).toBe(0);expect((await db.staffProfile.findUnique({where:{id:p2.id}})).userId).toBeNull();
  expect((await f.a.send('/users','POST',{...body,profileId:randomUUID(),role:'PARENT',login:'parent_no_card'})).status).toBe(400);
 });
 it('excludes another school from roster, cards, creation, reset, permissions and both exports',async()=>{
  await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  const schoolId='synthetic-staff-other-school';
  try{
   await fixtures.school.create({data:{id:schoolId}});const u=await fixtures.user.create({data:{schoolId,login:'foreign_staff_private',name:'Foreign synthetic staff',role:'ASSISTANT',passwordHash:hash}}),p=await profile('Foreign',{schoolId});
   expect((await ok(f.a,'/staff-access?q=Foreign')).items).toEqual([]);expect((await ok(f.a,'/staff-access/teachers?q=Foreign')).items).toEqual([]);
   expect((await f.a.send('/staff-access/teachers','POST',{profileIds:[p.id],reason})).status).toBe(409);
   for(const path of ['/staff-access/permissions/'+u.id])expect((await f.a.send(path)).status).toBe(404);
   expect((await f.a.send('/staff-access/'+u.id+'/temporary-password','POST',{version:0,reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(404);
   expect((await f.a.send('/staff-access/export','POST',{ids:[u.id]})).status).toBe(404);
   expect((await f.a.send('/staff-access/issued/export','POST',{cards:[{id:u.id,version:0}]})).status).toBe(409);
   expect((await f.a.send('/staff-access/teachers/reissue','POST',{cards:[{id:u.id,version:0}],reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(404);
   const foreignTeacher=await fixtures.user.create({data:{schoolId,login:'foreign_pending_teacher',name:'Foreign pending teacher',role:'TEACHER',passwordHash:hash,mustChangePassword:true}});await fixtures.staffProfile.update({where:{id:p.id},data:{userId:foreignTeacher.id}});
   expect((await f.a.send('/staff-access/teachers/reissue','POST',{cards:[{id:foreignTeacher.id,version:0}],reason,currentPassword:password,code:totp(secret).generate()})).status).toBe(404);expect((await db.user.findUnique({where:{id:foreignTeacher.id}})).securityVersion).toBe(0);
   expect((await ok(f.a,'/staff-access/teachers/pending?q=Foreign')).items).toEqual([]);
   expect(await db.staffAccessPermission.count({where:{userId:u.id}})).toBe(0);
  }finally{
   await migration.query('DELETE FROM "StaffProfile" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "StaffAccountSecurity" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "User" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "School" WHERE "id"=$1',[schoolId]);await migration.query('ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"=\'school\')');
  }
 });
 it('handles the documented 25-teacher boundary without hashing inside the strict transaction budget',async()=>{
  const profiles=[];for(let n=0;n<25;n++)profiles.push(await profile('Boundary'+n));const issued=await ok(f.a,'/staff-access/teachers',{profileIds:profiles.map(p=>p.id),reason});expect(issued.cards).toHaveLength(25);expect(new Set(issued.cards.map((c:any)=>c.password)).size).toBe(25);expect(await db.user.count({where:{mustChangePassword:true}})).toBe(25);expect(Buffer.from(issued.pdf,'base64').length).toBeGreaterThan(1000);
  const replacement=await ok(f.a,'/staff-access/teachers/reissue',{cards:issued.cards.map((c:any)=>({id:c.id,version:c.version})),reason,currentPassword:password,code:totp(secret).generate()});expect(replacement.cards).toHaveLength(25);expect(replacement.cards.every((c:any)=>c.version===1&&c.password.length===14)).toBe(true);
 });
 it('rejects a teacher whose state changed after password verification and rolls back a failed login audit',async()=>{
  const original=argon2.verify;vi.spyOn(argon2,'verify').mockImplementationOnce(async(...args:any[])=>{const valid=await original(...args);await fixtures.user.update({where:{id:f.users.TEACHER.id},data:{active:false}});return valid});const a=new Agent();await a.prepare();expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(401);vi.restoreAllMocks();await fixtures.user.update({where:{id:f.users.TEACHER.id},data:{active:true}});
  const count=await db.session.count({where:{userId:f.users.TEACHER.id}});vi.spyOn(require('../apps/api/dist/audit'),'audit').mockRejectedValueOnce(Error('Synthetic login audit unavailable'));expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(500);expect(await db.session.count({where:{userId:f.users.TEACHER.id}})).toBe(count);expect(a.cookies.has('maktab_session')).toBe(false);
 });
 it('issues a random replacement only after fresh director proof and preserves MFA, profile and audit secrecy',async()=>{
  const id=f.users.TEACHER.id;await fixtures.user.update({where:{id},data:{totpEncrypted:encrypt(secret)}});const before=await db.staffProfile.findUnique({where:{id:f.teacher.id}}),body={version:0,reason,currentPassword:password,code:totp(secret).generate()};
  expect((await f.a.send('/staff-access/'+id+'/temporary-password','POST',{...body,currentPassword:'wrong'})).status).toBe(403);
  const issued=await ok(f.a,'/staff-access/'+id+'/temporary-password',body),c=issued.cards[0],saved=await db.user.findUnique({where:{id}});expect(c.password).toHaveLength(14);expect(await argon2.verify(saved.passwordHash,c.password)).toBe(true);expect(saved.totpEncrypted).not.toBeNull();expect(saved.mustChangePassword).toBe(true);expect((await f.TEACHER.send('/auth/me')).status).toBe(401);expect(await db.staffProfile.findUnique({where:{id:f.teacher.id}})).toEqual(before);
  const audits=await db.auditEvent.findMany();expect(JSON.stringify(audits,(_k,v)=>typeof v==='bigint'?String(v):v)).not.toContain(c.password);
  expect((await f.a.send('/staff-access/'+id+'/temporary-password','POST',{...body,version:1})).status).toBe(403);
 });
});
