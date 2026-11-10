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

// Password card issuance was deliberately retired. These HTTP checks retain the
// migration boundary: no caller can retrieve or choose another user's password.
describe('retired staff credential delivery and personal password authentication',()=>{
 it.each(['/staff-access','/staff-access/teachers','/staff-access/teachers/reissue','/staff-access/issued/export','/staff-access/export','/staff-access/permissions/00000000-0000-4000-8000-000000000000'])('closes legacy credential route %s without returning secrets or changing users',async path=>{const before=await fixtures.user.findMany({select:{id:true,passwordHash:true,securityVersion:true}});const r=await f.a.send(path,path==='/staff-access'?'GET':'POST',path==='/staff-access'?undefined:{profileIds:[f.teacher.id],reason});expect(r.status).toBe(410);expect(JSON.stringify(r.data)).not.toMatch(/argon2|cards|temporaryPassword/);expect(await fixtures.user.findMany({select:{id:true,passwordHash:true,securityVersion:true}})).toEqual(before)});
 it('requires authentication even for a retired credential route',async()=>{const a=new Agent();await a.prepare();expect((await a.send('/staff-access')).status).toBe(401)});
 it('keeps CSRF enforcement before retired credential writes',async()=>{expect((await f.a.send('/staff-access/teachers','POST',{profileIds:[f.teacher.id],reason},{'x-csrf-token':'bad'})).status).toBe(403)});
 it('lets a linked teacher choose a new private password and invalidates old sessions',async()=>{const a=new Agent();await a.prepare();expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).data.next).toBe('dashboard');const changed=await a.send('/auth/password','POST',{currentPassword:password,password:'Synthetic-personal-teacher-2026!'});expect(changed.status,JSON.stringify(changed.data)).toBe(201);expect((await a.send('/auth/me')).status).toBe(401);expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(401);expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password:'Synthetic-personal-teacher-2026!'})).data.next).toBe('dashboard');expect((await fixtures.user.findUnique({where:{id:f.users.TEACHER.id}})).totpEncrypted).toBeNull()});
 it('denies password login after employment ends without issuing a session',async()=>{await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{active:false,employmentStatus:'LEFT',endDate:new Date()}});const a=new Agent();await a.prepare();expect((await a.send('/auth/login','POST',{login:f.users.TEACHER.login,password})).status).toBe(401);expect(a.cookies.get('maktab_session')).toBeUndefined()});
 it('prevents direct SQL permission grants without director/session/audit or broad table privileges',async()=>{
  const id=f.users.ASSISTANT.id,s=await db.session.findFirst({where:{userId:f.users.DIRECTOR.id}});
  await expect(db.staffAccessPermission.create({data:{userId:id,schoolId:'school',canRead:true}})).rejects.toBeDefined();
  await expect(db.$transaction((tx:any)=>tx.$queryRaw`SELECT set_staff_access(${f.users.DIRECTOR.id}::uuid,${s.id}::uuid,${id}::uuid,0,true,true)`)).rejects.toBeDefined();expect(await db.staffAccessPermission.count()).toBe(0);
  const ts=await db.session.findFirst({where:{userId:f.users.TEACHER.id}});await expect(db.$queryRaw`SELECT set_staff_access(${f.users.TEACHER.id}::uuid,${ts.id}::uuid,${id}::uuid,0,true,true)`).rejects.toBeDefined();
  await fixtures.session.update({where:{id:s.id},data:{expiresAt:new Date(Date.now()-1000)}});await expect(db.$queryRaw`SELECT set_staff_access(${f.users.DIRECTOR.id}::uuid,${s.id}::uuid,${id}::uuid,0,true,true)`).rejects.toBeDefined();expect(await db.staffAccessPermission.count()).toBe(0);
 });
});
