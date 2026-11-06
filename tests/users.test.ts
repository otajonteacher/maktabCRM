import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';
// Validate BOTH endpoints before importing application code or creating clients.
function localTestTarget(value: string | undefined, role: string) { try {
    const u = new URL(value || '');
    return ['postgres:', 'postgresql:'].includes(u.protocol) && ['localhost', '127.0.0.1'].includes(u.hostname) && /^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) && u.username === role ? u : null;
}
catch {
    return null;
} }
const runtimeTarget = localTestTarget(process.env.DATABASE_URL, 'maktabcrm_app'), migrationTarget = localTestTarget(process.env.MIGRATION_DATABASE_URL, 'maktabcrm_migrator');
if (process.env.MAKTABCRM_TEST_DB !== '1' || !runtimeTarget || !migrationTarget || runtimeTarget.pathname !== migrationTarget.pathname || (runtimeTarget.port || '5432') !== (migrationTarget.port || '5432'))
    throw Error('Separate LOCAL test database required');
const require = createRequire(import.meta.url);
require('reflect-metadata');
const { PrismaClient } = require('@prisma/client'), { PrismaPg } = require('@prisma/adapter-pg');
const { createApp } = require('../apps/api/dist/app'), { digest, token } = require('../apps/api/dist/crypto');
const { FinanceService } = require('../apps/api/dist/finance');
const { UsersService } = require('../apps/api/dist/users');
const {encrypt}=require('../apps/api/dist/crypto'),{totp}=require('../apps/api/dist/auth');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }), errorFormat: 'minimal' }), fixtures = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }), errorFormat: 'minimal' }), migration = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
let app: any, base = '', fixture: any;
const syntheticPassword = 'Synthetic-finance-test-only-2026!';
class Agent {
    cookies = new Map<string, string>();
    csrf = '';
    async prepare() { this.csrf = (await this.send('/auth/csrf')).data.token; }
    async send(path: string, method = 'GET', body?: unknown, extra: Record<string, string> = {}) {
        const response = await fetch(base + '/api' + path, { method, headers: { cookie: [...this.cookies].map(([k, v]) => k + '=' + v).join('; '), origin: process.env.APP_ORIGIN!, ...(method !== 'GET' ? { 'content-type': 'application/json', 'x-csrf-token': this.csrf } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        for (const cookie of response.headers.getSetCookie()) {
            const pair = cookie.split(';')[0], at = pair.indexOf('=');
            this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
        }
        const type = response.headers.get('content-type') || '';
        return { status: response.status, headers: response.headers, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
    }
}
async function agent(id: string) { const u = await fixtures.user.findUnique({ where: { id } }), raw = token(); await fixtures.session.create({ data: { userId: id, tokenHash: digest(raw), securityVersion: u.securityVersion, lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 43200000) } }); const a = new Agent(); await a.prepare(); a.cookies.set('maktab_session', raw); return a; }
beforeAll(async () => {
    await migration.connect();
    await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app;');
    for (const e of readdirSync('apps/api/prisma/migrations', { withFileTypes: true }).filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name)))
        await migration.query(readFileSync('apps/api/prisma/migrations/' + e.name + '/migration.sql', 'utf8'));
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    for (const [module, name] of [['level-groups','LevelGroupService'],['pupil-import','PupilImportService'],['staff-import', 'StaffImportService'], ['teacher-import', 'TeacherImportService'], ['student-import', 'StudentImportService'], ['group-import', 'GroupImportService'], ['schedule-import', 'ScheduleImportService']])
        app.get(require('../apps/api/dist/' + module)[name]).onModuleDestroy();
});
const stamp = (d: Date) => d.toISOString().slice(0, 10);
const command = (data: Record<string, unknown> = {}) => ({ key: randomUUID(), reason: 'Synthetic finance verified action', ...data });
async function ok(a: any, path: string, body?: unknown) { const r = await a.send('/finance' + path, body === undefined ? 'GET' : 'POST', body); expect(r.status, JSON.stringify(r.data)).toBe(body === undefined ? 200 : 201); return r.data; }
beforeEach(async () => {
    await migration.query('TRUNCATE "School" CASCADE');
    await fixtures.school.create({ data: { id: 'school' } });
    const today = new Date(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) + 'T00:00:00Z'), month = stamp(today).slice(0, 7), start = new Date(Date.UTC(today.getUTCFullYear(), 0, 1)), end = new Date(Date.UTC(today.getUTCFullYear() + 1, 11, 31));
    const hash = await require('argon2').hash(syntheticPassword, { type: require('argon2').argon2id, memoryCost: 65536, timeCost: 3 }), users: any = {}, agents: any = {};
    for (const role of ['DIRECTOR', 'ACCOUNTANT', 'ASSISTANT', 'PARENT', 'TEACHER', 'STUDENT']) {
        users[role] = await fixtures.user.create({ data: { login: 'finance_' + role.toLowerCase(), name: 'Synthetic ' + role, role, passwordHash: hash } });
        agents[role] = await agent(users[role].id);
    }
    const year = await fixtures.academicYear.create({ data: { schoolId: 'school', name: 'Synthetic finance year', startDate: start, endDate: end, status: 'ACTIVE' } }), room = await fixtures.room.create({ data: { schoolId: 'school', code: 'F1', name: 'Synthetic finance room', capacity: 30, type: 'GENERAL' } }), schoolClass = await fixtures.schoolClass.create({ data: { schoolId: 'school', academicYearId: year.id, code: '8A', grade: 8, label: 'A', capacity: 30, shift: 'MORNING', mainRoomId: room.id } }), students = [];
    for (let n = 0; n < 2; n++) {
        const s = await fixtures.student.create({ data: { schoolId: 'school', lastName: 'Synthetic', firstName: 'Finance pupil ' + n, status: 'ACTIVE', birthDate: new Date('2012-01-01') } });
        await fixtures.classEnrollment.create({ data: { schoolId: 'school', studentId: s.id, classId: schoolClass.id, startDate: start, endDate: new Date(end.getTime() + 86400000) } });
        students.push(s);
    }
    const guardian = await fixtures.guardian.create({ data: { schoolId: 'school', userId: users.PARENT.id, lastName: 'Synthetic', firstName: 'Financial guardian' } });
    const link = await fixtures.studentGuardian.create({ data: { schoolId: 'school', studentId: students[0].id, guardianId: guardian.id, relationship: 'FATHER', financialAccess: true, validFrom: new Date(Date.now() - 60000), confirmedById: users.DIRECTOR.id } });
    fixture = { today, month, year, students, schoolClass, guardian, link, users, ...agents, a: agents.DIRECTOR, b: agents.ACCOUNTANT };
});
afterAll(async () => {
    if (app)
        await app.close();
    await db.$disconnect();
    await fixtures.$disconnect();
    await migration.end();
});
const secret='JBSWY3DPEHPK3PXP';
const initialPassword='Synthetic-account-initial-2026!',newPassword='Synthetic-account-replaced-2026!';
beforeEach(async()=>{
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date());
 const f=fixture;await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{totpEncrypted:encrypt(secret)}});
 f.teacher=await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.TEACHER.id,employeeNo:'UT1',lastName:'Synthetic',firstName:'Teacher',kind:'TEACHER',position:'Teacher',startDate:new Date('2026-01-01')}});
 f.assistantProfile=await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'UA1',lastName:'Synthetic',firstName:'Assistant',kind:'STAFF',position:'Assistant',startDate:new Date('2026-01-01')}});
 await fixtures.student.update({where:{id:f.students[0].id},data:{userId:f.users.STUDENT.id}});
});
afterEach(()=>vi.useRealTimers());
const reason='Synthetic reviewed account security action';
async function call(a:any,path:string,body?:unknown){const r=await a.send(path,body===undefined?'GET':'POST',body);expect(r.status,JSON.stringify(r.data)).toBe(body===undefined?200:201);return r.data}
const permissions=(extra:any={})=>({version:0,journalVersion:0,financeVersion:0,journalRead:false,journalCorrect:false,journalExport:false,journalReopen:false,financeRead:false,financeWrite:false,financeExport:false,reason,...extra});
async function freeProfile(role:string){const f=fixture;return role==='TEACHER'||role==='ASSISTANT'?fixtures.staffProfile.create({data:{schoolId:'school',employeeNo:'FREE'+randomUUID().slice(0,8).toUpperCase(),lastName:'Synthetic',firstName:'Free '+role,kind:role==='TEACHER'?'TEACHER':'STAFF',position:role,startDate:new Date('2026-01-01')}}):role==='PARENT'?fixtures.guardian.create({data:{schoolId:'school',lastName:'Synthetic',firstName:'Free guardian'}}):fixtures.student.create({data:{schoolId:'school',lastName:'Synthetic',firstName:'Free student',birthDate:new Date('2012-01-01')}})}
async function newUser(role='PARENT',login='new_account'){const p=role==='ACCOUNTANT'?null:await freeProfile(role);const b={role,login,password:initialPassword,reason,...(p?{profileId:p.id}:{name:'Synthetic accountant'})};return {body:b,user:await call(fixture.a,'/users',b),profile:p}}
async function freshCode(){vi.setSystemTime(new Date(Date.now()+30000));return totp(secret).generate()}
describe('user administration: real HTTP, SQL privilege boundaries and sensitive flows',()=>{
 it('lists all six roles with minimal fields and denies every non-director management endpoint',async()=>{
  const f=fixture,n=new Agent();await n.prepare();expect((await n.send('/users')).status).toBe(401);const d=await call(f.a,'/users');expect(d.total).toBe(6);expect(new Set(d.items.map((u:any)=>u.role)).size).toBe(6);expect(JSON.stringify(d)).not.toMatch(/passwordHash|totpEncrypted|totpCounter|tokenHash|recoveryCode/);
  for(const a of [f.ACCOUNTANT,f.ASSISTANT,f.TEACHER,f.PARENT,f.STUDENT]){for(const path of ['/users','/users/sessions','/users/profiles?role=TEACHER','/users/'+f.users.ASSISTANT.id+'/permissions'])expect((await a.send(path)).status).toBe(403);expect((await a.send('/users/'+f.users.TEACHER.id+'/state','POST',{active:false,version:0,reason})).status).toBe(403)}
 });
 it('creates all five supported roles, derives linked names, normalizes login and never returns or audits credentials',async()=>{
  const f=fixture;for(const role of ['TEACHER','ASSISTANT','PARENT','STUDENT','ACCOUNTANT']){const {user,profile}=await newUser(role,'CREATE_'+role);expect(user).toMatchObject({role,login:'create_'+role.toLowerCase(),mustChangePassword:true,version:0});const saved=await db.user.findUnique({where:{id:user.id}});expect(await require('argon2').verify(saved.passwordHash,initialPassword)).toBe(true);if(profile)expect(user.name).not.toBe('');expect(JSON.stringify(user)).not.toMatch(/passwordHash|totpEncrypted|totpCounter/)}
  const audits=await db.auditEvent.findMany({where:{action:'USER_CREATED'}});expect(audits).toHaveLength(5);expect(JSON.stringify(audits,(_k,v)=>typeof v==='bigint'?String(v):v)).not.toContain(initialPassword);expect(JSON.stringify(audits,(_k,v)=>typeof v==='bigint'?String(v):v)).not.toContain('$argon2');
 });
 it('requires first-login MFA and password replacement before private APIs, then rejects the old password and sessions',async()=>{
  const {user}=await newUser('STUDENT');const n=new Agent();await n.prepare();expect((await n.send('/auth/login','POST',{login:user.login,password:initialPassword})).data.next).toBe('enroll');expect(await db.session.count({where:{userId:user.id}})).toBe(0);
  const setup=await n.send('/auth/setup');expect(setup.status).toBe(200);const mfa=await n.send('/auth/mfa','POST',{code:totp(setup.data.secret).generate()});expect(mfa.status).toBe(201);expect((await n.send('/auth/me')).data.mustChangePassword).toBe(true);
  const denied=await n.send('/journal/mine');expect(denied.status).toBe(403);expect(denied.data.code).toBe('PASSWORD_CHANGE_REQUIRED');
  expect((await n.send('/auth/password','POST',{currentPassword:initialPassword,password:initialPassword})).status).toBe(400);
  expect((await n.send('/auth/password','POST',{currentPassword:initialPassword,password:newPassword})).status).toBe(201);
  expect((await n.send('/auth/me')).status).toBe(401);expect(await db.session.count({where:{userId:user.id}})).toBe(0);expect((await db.user.findUnique({where:{id:user.id}})).mustChangePassword).toBe(false);
  expect((await n.send('/auth/login','POST',{login:user.login,password:initialPassword})).status).toBe(401);
  vi.setSystemTime(new Date(Date.now()+30000));expect((await n.send('/auth/login','POST',{login:user.login,password:newPassword})).data.next).toBe('verify');expect((await n.send('/auth/mfa','POST',{code:totp(setup.data.secret).generate()})).status).toBe(201);expect((await n.send('/journal/mine')).status).toBe(200);
 });
 it('prevents self/last-director blocking, role injection, invalid profile linking and duplicate concurrent creation',async()=>{
  const f=fixture;expect((await f.a.send('/users/'+f.users.DIRECTOR.id+'/state','POST',{version:0,active:false,reason})).status).toBe(403);
  const p=await freeProfile('TEACHER'),b={role:'TEACHER',profileId:p.id,login:'same_profile',password:initialPassword,reason};
  expect((await f.a.send('/users','POST',{...b,role:'DIRECTOR'})).status).toBe(400);expect((await f.a.send('/users','POST',{...b,schoolId:'other'})).status).toBe(400);expect((await f.a.send('/users','POST',{...b,permissions:{approve:true}})).status).toBe(400);
  const results=await Promise.all([f.a.send('/users','POST',b),f.a.send('/users','POST',b)]);expect(results.filter(r=>r.status===201)).toHaveLength(1);expect(await db.user.count({where:{login:b.login}})).toBe(1);
  expect((await f.a.send('/users','POST',{...b,login:'other_login'})).status).toBe(400);
  const inactive=await freeProfile('ASSISTANT');await fixtures.staffProfile.update({where:{id:inactive.id},data:{active:false,endDate:fixture.today}});expect((await f.a.send('/users','POST',{...b,role:'ASSISTANT',profileId:inactive.id,login:'inactive_profile'})).status).toBe(400);
 });
 it('keeps journal/finance grants separate, denies approval overposting and invalidates sessions on any reduction',async()=>{
  const f=fixture,id=f.users.ASSISTANT.id;let d=await call(f.a,'/users/'+id+'/permissions',permissions({journalRead:true,journalCorrect:true,journalExport:true,financeRead:true,financeWrite:true,financeExport:true}));
  expect(d.journal.version).toBe(1);expect(d.finance.version).toBe(1);expect((await f.ASSISTANT.send('/reports/catalog')).status).toBe(200);expect(d.matrix.find((r:any)=>r.key==='finance').approve).toBe(false);
  expect((await f.a.send('/users/'+id+'/permissions','POST',{...permissions({journalRead:true}),financeApprove:true})).status).toBe(400);
  await fixtures.challenge.create({data:{userId:id,tokenHash:digest(token()),securityVersion:0,expiresAt:new Date(Date.now()+60000)}});
  d=await call(f.a,'/users/'+id+'/permissions',permissions({journalVersion:1,financeVersion:1,journalRead:true,journalCorrect:true,journalExport:false,financeRead:true,financeWrite:true,financeExport:true}));expect(d.user.version).toBe(1);
  expect((await f.ASSISTANT.send('/reports/catalog')).status).toBe(401);expect(await db.challenge.count({where:{userId:id}})).toBe(0);
  const fresh=await agent(id);expect((await fresh.send('/reports/data?section=students&from='+stamp(f.today)+'&to='+stamp(f.today))).status).toBe(200);expect((await fresh.send('/reports/export','POST',{section:'students',format:'xlsx'})).status).toBe(403);
  expect((await fresh.send('/finance/requests','POST',{key:randomUUID(),reason,kind:'OPENING',approveNow:true,data:{studentId:f.students[0].id,debt:'1',advance:'0',date:stamp(f.today)}})).status).toBe(403);
 });
 it('validates permission dependencies and optimistic versions atomically',async()=>{
  const f=fixture,id=f.users.ASSISTANT.id;expect((await f.a.send('/users/'+id+'/permissions','POST',permissions({journalCorrect:true}))).status).toBe(400);expect((await f.a.send('/users/'+id+'/permissions','POST',permissions({financeExport:true}))).status).toBe(400);
  await call(f.a,'/users/'+id+'/permissions',permissions({journalRead:true}));expect((await f.a.send('/users/'+id+'/permissions','POST',permissions({financeRead:true}))).status).toBe(409);expect(await db.financePermission.count({where:{userId:id}})).toBe(0);
  expect((await f.a.send('/users/'+f.users.TEACHER.id+'/permissions','POST',permissions({financeRead:true}))).status).toBe(403);
 });
 it('applies session invalidation through legacy journal and finance permission endpoints too',async()=>{
  const f=fixture,id=f.users.ASSISTANT.id;await fixtures.journalPermission.create({data:{schoolId:'school',userId:id,canRead:true,canExport:true}});await fixtures.financePermission.create({data:{schoolId:'school',userId:id,canRead:true,canWrite:true}});
  await call(f.a,'/journal/permissions/'+id,{version:0,canRead:true,canCorrect:false,canReopen:false,canExport:false,reason});expect((await f.ASSISTANT.send('/reports/catalog')).status).toBe(401);
  const next=await agent(id);await call(f.a,'/finance/permissions/'+id,{key:randomUUID(),version:0,canRead:true,canWrite:false,canExport:false,reason});expect((await next.send('/reports/catalog')).status).toBe(401);expect(await db.auditEvent.count({where:{action:'USER_SECURITY_CHANGED',entityId:id}})).toBe(2);
 });
 it('blocks and restores an account without erasing its profile or history and rejects a stale state request',async()=>{
  const f=fixture,id=f.users.TEACHER.id;const before=await db.student.count();await call(f.a,'/users/'+id+'/state',{active:false,version:0,reason});expect((await f.TEACHER.send('/journal/catalog')).status).toBe(401);expect((await db.staffProfile.findUnique({where:{id:f.teacher.id}})).userId).toBe(id);
  expect((await f.a.send('/users/'+id+'/state','POST',{active:true,version:0,reason})).status).toBe(409);await call(f.a,'/users/'+id+'/state',{active:true,version:1,reason});expect((await db.user.findUnique({where:{id}})).securityVersion).toBe(2);expect(await db.student.count()).toBe(before);
 });
 it('shows only active version-matching sessions and revokes one without touching another',async()=>{
  const f=fixture,id=f.users.TEACHER.id,second=await agent(id);await fixtures.session.create({data:{userId:id,tokenHash:digest(token()),securityVersion:0,expiresAt:new Date(Date.now()-1000)}});await fixtures.session.create({data:{userId:id,tokenHash:digest(token()),securityVersion:99,expiresAt:new Date(Date.now()+60000)}});
  let list=await call(f.a,'/users/sessions?userId='+id);expect(list.total).toBe(2);expect(JSON.stringify(list)).not.toMatch(/tokenHash|securityVersion|totp|password/);await call(f.a,'/users/sessions/'+list.items[0].id+'/revoke',{version:0,reason});list=await call(f.a,'/users/sessions?userId='+id);expect(list.total).toBe(1);expect((await db.user.findUnique({where:{id}})).securityVersion).toBe(0);
  await call(f.a,'/users/'+id+'/sessions/revoke',{version:0,reason});expect((await call(f.a,'/users/sessions?userId='+id)).total).toBe(0);expect((await second.send('/journal/catalog')).status).toBe(401);
 });
 it('requires both director password and a fresh one-use TOTP for resets and never returns the new secret',async()=>{
  const f=fixture,id=f.users.TEACHER.id;await fixtures.user.update({where:{id},data:{totpEncrypted:encrypt(secret)}});
  expect((await f.a.send('/users/'+id+'/password','POST',{version:0,reason,currentPassword:'wrong',code:totp(secret).generate(),password:initialPassword})).status).toBe(403);
  const first=await call(f.a,'/users/'+id+'/password',{version:0,reason,currentPassword:syntheticPassword,code:totp(secret).generate(),password:initialPassword});expect(first).toEqual({id,version:1});expect((await f.TEACHER.send('/auth/me')).status).toBe(401);let u=await db.user.findUnique({where:{id}});expect(u.mustChangePassword).toBe(true);expect(u.totpEncrypted).not.toBeNull();
  expect((await f.a.send('/users/'+id+'/mfa','POST',{version:1,reason,currentPassword:syntheticPassword,code:totp(secret).generate()})).status).toBe(403);
  await fixtures.recoveryCode.create({data:{userId:id,hash:digest('synthetic-recovery')}});await call(f.a,'/users/'+id+'/mfa',{version:1,reason,currentPassword:syntheticPassword,code:await freshCode()});u=await db.user.findUnique({where:{id}});expect(u.totpEncrypted).toBeNull();expect(await db.recoveryCode.count({where:{userId:id}})).toBe(0);
  const logs=await db.auditEvent.findMany({where:{entityId:id}});expect(JSON.stringify(logs,(_k,v)=>typeof v==='bigint'?String(v):v)).not.toContain(initialPassword);expect(JSON.stringify(logs,(_k,v)=>typeof v==='bigint'?String(v):v)).not.toContain(syntheticPassword);expect(JSON.stringify(logs,(_k,v)=>typeof v==='bigint'?String(v):v)).not.toContain(secret);
 });
 it('requires a fresh MFA for an ordinary self password change and preserves the authenticator',async()=>{
  const f=fixture;expect((await f.a.send('/auth/password','POST',{currentPassword:syntheticPassword,password:newPassword})).status).toBe(403);const result=await call(f.a,'/auth/password',{currentPassword:syntheticPassword,password:newPassword,code:totp(secret).generate()});expect(result.ok).toBe(true);expect((await f.a.send('/auth/me')).status).toBe(401);const u=await db.user.findUnique({where:{id:f.users.DIRECTOR.id}});expect(u.totpEncrypted).not.toBeNull();expect(await require('argon2').verify(u.passwordHash,newPassword)).toBe(true);
 });
 it('enforces CSRF, field validation, search/page filters and does not expose secrets through errors',async()=>{
  const f=fixture;expect((await f.a.send('/users/'+f.users.TEACHER.id+'/state','POST',{active:false,version:0,reason},{'x-csrf-token':'invalid'})).status).toBe(403);
  for(const query of ['page=0','role=ADMIN',"userId=' OR 1=1",'schoolId=other'])expect((await f.a.send('/users?'+query)).status).toBe(400);
  expect((await call(f.a,'/users?role=ACCOUNTANT&q=accountant')).total).toBe(1);expect((await call(f.a,'/users?role=ACCOUNTANT&page=2')).items).toEqual([]);
  expect((await f.a.send('/users/'+randomUUID()+'/state','POST',{active:false,version:0,reason})).status).toBe(404);
 });
 it('does not give runtime general password/role/state privileges and requires an atomic audit for narrow SQL mutations',async()=>{
  const f=fixture;const [rights]=await db.$queryRaw`SELECT has_column_privilege(current_user,'public."User"','passwordHash','UPDATE') AS password,has_column_privilege(current_user,'public."User"','role','UPDATE') AS role,has_column_privilege(current_user,'public."User"','securityVersion','UPDATE') AS version`;
  expect(rights).toEqual({password:false,role:false,version:false});
  await expect(db.$transaction(async(tx:any)=>{await tx.$queryRaw`SELECT users_change_account(${f.users.DIRECTOR.id}::uuid,${(await db.session.findFirst({where:{userId:f.users.DIRECTOR.id}})).id}::uuid,${f.users.TEACHER.id}::uuid,0,'BLOCK',NULL)`})).rejects.toBeDefined();expect((await db.user.findUnique({where:{id:f.users.TEACHER.id}})).active).toBe(true);
 });
 it('rolls account state, password reset and creation back when the application audit fails',async()=>{
  const f=fixture,id=f.users.TEACHER.id,service=app.get(UsersService),spy=vi.spyOn(service,'record').mockRejectedValue(new Error('Synthetic user audit failure'));
  try{
   expect((await f.a.send('/users/'+id+'/state','POST',{active:false,version:0,reason})).status).toBe(500);
   expect((await f.TEACHER.send('/auth/me')).status).toBe(200);
   expect((await f.a.send('/users/'+id+'/password','POST',{version:0,reason,currentPassword:syntheticPassword,code:totp(secret).generate(),password:initialPassword})).status).toBe(500);
   expect(await require('argon2').verify((await db.user.findUnique({where:{id}})).passwordHash,syntheticPassword)).toBe(true);
   const p=await freeProfile('PARENT');expect((await f.a.send('/users','POST',{role:'PARENT',profileId:p.id,login:'audit_rollback',password:initialPassword,reason})).status).toBe(500);
   expect(await db.user.count({where:{login:'audit_rollback'}})).toBe(0);expect((await db.guardian.findUnique({where:{id:p.id}})).userId).toBeNull();
  }finally{spy.mockRestore()}
  expect((await db.user.findUnique({where:{id}})).securityVersion).toBe(0);
 });
 it('reports only a safe SQL code when account functions exist and execute is allowed but an inner SQL write fails',async()=>{
  const f=fixture,p=await freeProfile('PARENT'),log=vi.spyOn(console,'error').mockImplementation(()=>{});
  await migration.query("CREATE FUNCTION synthetic_user_creation_denied() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Synthetic private database message must never leave the server'; END $$; CREATE TRIGGER synthetic_user_creation_denied BEFORE INSERT ON \"User\" FOR EACH ROW EXECUTE FUNCTION synthetic_user_creation_denied()");
  try{
   const [privilege]=await db.$queryRaw`SELECT has_function_privilege(current_user,'public.create_managed_account(uuid,uuid,uuid,text,uuid,text,text,text)','EXECUTE') AS allowed`;expect(privilege.allowed).toBe(true);
   const r=await f.a.send('/users','POST',{role:'PARENT',profileId:p.id,login:'sql_failure',password:initialPassword,reason});
   expect(r.status).toBe(500);expect(r.data).toEqual({code:'USER_CREATE_FAILED',message:'Akkaunt yaratilmadi. Texnik kod: UCR-SAVE-P2010-42501.',diagnostic:'UCR-SAVE-P2010-42501'});
   expect(log.mock.calls).toEqual([['USER_CREATE_FAILED','UCR-SAVE-P2010-42501']]);expect(JSON.stringify(r.data)).not.toMatch(/Synthetic private|password|postgresql|stack|constraint|sql_failure/);
   expect(await db.user.count({where:{login:'sql_failure'}})).toBe(0);expect((await db.guardian.findUnique({where:{id:p.id}})).userId).toBeNull();
  }finally{await migration.query('DROP TRIGGER synthetic_user_creation_denied ON "User"; DROP FUNCTION synthetic_user_creation_denied()');log.mockRestore()}
 });
 it('identifies deferred audit failures at commit while rolling back the account and profile link',async()=>{
  const f=fixture,p=await freeProfile('PARENT'),service=app.get(UsersService),record=vi.spyOn(service,'record').mockResolvedValue(undefined),log=vi.spyOn(console,'error').mockImplementation(()=>{});
  try{
   const r=await f.a.send('/users','POST',{role:'PARENT',profileId:p.id,login:'deferred_audit_failure',password:initialPassword,reason});
   expect(r.status).toBe(500);expect(r.data.diagnostic).toMatch(/^UCR-COMMIT-(P[0-9]{4}|INTERNAL|DRIVER)-P0001-USER_AUDIT$/);expect(log.mock.calls).toEqual([['USER_CREATE_FAILED',r.data.diagnostic]]);
   expect(JSON.stringify(r.data)).not.toMatch(/Required user audit|deferred_audit_failure|password|postgresql|stack/);
   expect(await db.user.count({where:{login:'deferred_audit_failure'}})).toBe(0);expect((await db.guardian.findUnique({where:{id:p.id}})).userId).toBeNull();
  }finally{record.mockRestore();log.mockRestore()}
 });
 it('identifies hash failures without leaking the password and releases the hash slot for a successful retry',async()=>{
  const f=fixture,p=await freeProfile('PARENT'),body={role:'PARENT',profileId:p.id,login:'hash_retry',password:initialPassword,reason},hash=vi.spyOn(require('argon2'),'hash').mockRejectedValueOnce(new Error('Synthetic private password '+initialPassword)),log=vi.spyOn(console,'error').mockImplementation(()=>{});
  try{
   const r=await f.a.send('/users','POST',body);expect(r.status).toBe(500);expect(r.data.diagnostic).toBe('UCR-HASH-INTERNAL');expect(JSON.stringify(r.data)).not.toContain(initialPassword);expect(log.mock.calls).toEqual([['USER_CREATE_FAILED','UCR-HASH-INTERNAL']]);expect(await db.user.count({where:{login:body.login}})).toBe(0);
  }finally{hash.mockRestore();log.mockRestore()}
  expect((await f.a.send('/users','POST',body)).status).toBe(201);
  const denied=await f.PARENT.send('/users','POST',body);expect(denied.status).toBe(403);expect(denied.data.diagnostic).toBeUndefined();
  const duplicate=await f.a.send('/users','POST',body);expect(duplicate.status).toBe(409);expect(duplicate.data.code).toBe('USER_DUPLICATE');expect(duplicate.data.diagnostic).toBeUndefined();
 });
 it('keeps another school out of lists, profile selection, permission details and session mutations',async()=>{
  const f=fixture;await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{
   const schoolId='synthetic-user-other-school';await fixtures.school.create({data:{id:schoolId}});
   const u=await fixtures.user.create({data:{schoolId,role:'ASSISTANT',login:'foreign_private_account',name:'Foreign private account',passwordHash:(await fixtures.user.findUnique({where:{id:f.users.TEACHER.id}})).passwordHash}});
   const p=await fixtures.guardian.create({data:{schoolId,lastName:'Foreign',firstName:'Private guardian'}});
   const s=await fixtures.session.create({data:{userId:u.id,tokenHash:digest(token()),securityVersion:0,expiresAt:new Date(Date.now()+60000)}});
   expect((await call(f.a,'/users?q=Foreign')).total).toBe(0);expect((await call(f.a,'/users/profiles?role=PARENT&q=Foreign')).items).toEqual([]);expect((await call(f.a,'/users/sessions?q=Foreign')).total).toBe(0);
   for(const path of ['/users?userId='+u.id,'/users/sessions?userId='+u.id,'/users/'+u.id+'/permissions'])expect((await f.a.send(path)).status).toBe(404);
   for(const [path,body] of [['/users/'+u.id+'/state',{active:false,version:0,reason}],['/users/'+u.id+'/permissions',permissions()],['/users/sessions/'+s.id+'/revoke',{version:0,reason}],['/users/'+u.id+'/sessions/revoke',{version:0,reason}]])expect((await f.a.send(path as string,'POST',body)).status).toBe(404);
   expect((await f.a.send('/users','POST',{role:'PARENT',profileId:p.id,login:'foreign_link_attempt',password:initialPassword,reason})).data.code).toBe('USER_PROFILE');
   expect((await db.user.findUnique({where:{id:u.id}})).active).toBe(true);expect(await db.session.count({where:{id:s.id}})).toBe(1);
  }finally{
   await migration.query('DELETE FROM "Session" WHERE "userId" IN(SELECT "id" FROM "User" WHERE "schoolId"=$1)',['synthetic-user-other-school']);
   await migration.query('DELETE FROM "Guardian" WHERE "schoolId"=$1',['synthetic-user-other-school']);await migration.query('DELETE FROM "GuardianNumberCounter" WHERE "schoolId"=$1',['synthetic-user-other-school']);await migration.query('DELETE FROM "StaffAccountSecurity" WHERE "schoolId"=$1',['synthetic-user-other-school']);await migration.query('DELETE FROM "User" WHERE "schoolId"=$1',['synthetic-user-other-school']);await migration.query('DELETE FROM "School" WHERE "id"=$1',['synthetic-user-other-school']);
   await migration.query('ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"=\'school\')');
  }
 });
});
