import {domainFixtureFetch,prepareAccountantFixture} from './fixtures/studio-domain';
import {beforeAll, beforeEach, afterAll, afterEach, describe, expect, it, vi} from 'vitest';
import {createRequire} from 'node:module';
import {readFileSync, readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {Client} from 'pg';
import {withFilterMetadata,withOfficeMetadata} from './fixtures/office-xlsx';
import {readXlsx,sheetCells} from './fixtures/read-xlsx';
const require=createRequire(import.meta.url);
require('reflect-metadata');
const argon2=require('argon2');
const {createApp}=require('../apps/api/dist/app.js');
const {totp}=require('../apps/api/dist/auth.js');
const {digest,token,auditHash}=require('../apps/api/dist/crypto.js');
const {audit}=require('../apps/api/dist/audit.js');
const {PrismaClient}=require('@prisma/client');
const {PrismaPg}=require('@prisma/adapter-pg');
function localTestDatabase(value: string | undefined, role: string) {
  const url = new URL(value ?? '');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.username !== role || !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(url.pathname))
    throw new Error('Separate LOCAL test database required');
  return url;
}
const runtimeTarget = localTestDatabase(process.env.DATABASE_URL, 'maktabcrm_app');
const migrationTarget = localTestDatabase(process.env.MIGRATION_DATABASE_URL, 'maktabcrm_migrator');
if (process.env.MAKTABCRM_TEST_DB !== '1' || runtimeTarget.port !== migrationTarget.port || runtimeTarget.pathname !== migrationTarget.pathname)
  throw new Error('Separate LOCAL test database required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL}),errorFormat:'minimal'});
const fixtures=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.MIGRATION_DATABASE_URL}),errorFormat:'minimal'});
const migration=new Client({connectionString:process.env.MIGRATION_DATABASE_URL});
let numberMigrationPreserved=false;
let parentMigrationPreserved=false;
let pupilDirectoryMigrationPreserved=true;
let staffDirectoryMigrationPreserved=false;
let app: Awaited<ReturnType<typeof createApp>>; let base=''; let directorId=''; let teacherId='';
const password='Synthetic-test-only-passphrase-2026';
let fixturePasswordHash: string;
class Agent {
  cookies=new Map<string,string>(); csrf='';
  async send(path:string, method='GET', body?:unknown, overrides:Record<string,string>={}) {
    const headers:Record<string,string>={cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!};
    if(method!=='GET') {headers['content-type']='application/json';headers['x-csrf-token']=this.csrf;}
    const response=await domainFixtureFetch(fixtures,base+'/api'+path,{method,headers:{...headers,...overrides},...(body===undefined?{}:{body:JSON.stringify(body)})});
    for(const c of response.headers.getSetCookie()) {const pair=c.split(';')[0];const index=pair.indexOf('=');this.cookies.set(pair.slice(0,index),pair.slice(index+1));}
    return {status:response.status,headers:response.headers,data:await response.json()};
  }
  async prepare() {this.csrf=(await this.send('/auth/csrf')).data.token;}
}
async function enrolled() {
  const a=new Agent();await a.prepare();expect((await a.send('/auth/login','POST',{login:'director_test',password})).status).toBe(201);
  const setup=await a.send('/auth/setup');const secret=setup.data.secret;
  const code=totp(secret).generate();
  const confirmed=await a.send('/auth/mfa','POST',{code});expect(confirmed.status).toBe(201);
  return {a,secret,code,codes:confirmed.data.recoveryCodes as string[]};
}
beforeAll(async()=>{
  await migration.connect();
  // Migration history must restore runtime schema access after a reset. Do not
  // mask a missing grant by supplying it from the fixture bootstrap.
  await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC;');
  for(const entry of readdirSync('apps/api/prisma/migrations',{withFileTypes:true}).filter(entry=>entry.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))) {
    let before:string|undefined;
    let parentsBefore:string|undefined;
    if(entry.name==='202610280003_parent_directory'){
      await migration.query(`INSERT INTO "Guardian"(id,"schoolId","lastName","firstName",phone) VALUES(gen_random_uuid(),'school','Synthetic','Legacy one','+998900009901'),(gen_random_uuid(),'school','Synthetic','Legacy two','+998900009901')`);
      parentsBefore=JSON.stringify((await migration.query(`SELECT id,"firstName","lastName",phone,active,"userId" FROM "Guardian" WHERE phone='+998900009901' ORDER BY id`)).rows);
    }

    if(entry.name==='202610100003_student_numbers') {
      await migration.query('INSERT INTO "School" ("id") VALUES ($1)', ['school']);
      await migration.query(`INSERT INTO "Student" ("id","schoolId","studentNo","lastName","firstName","status") SELECT gen_random_uuid(),'school','MAKTAB'||n,'Suniy','Migration_'||n, (CASE WHEN n%3=0 THEN 'GRADUATED' WHEN n%3=1 THEN 'WITHDRAWN' ELSE 'READY' END)::"StudentStatus" FROM generate_series(1,528) n`);
      before=JSON.stringify((await migration.query('SELECT jsonb_agg(to_jsonb(s) ORDER BY "studentNo") AS rows FROM "Student" s WHERE "schoolId"=$1',['school'])).rows[0].rows);
    }
    let staffBefore:string|undefined;
    if(entry.name==='202610240001_staff_directory'){
      await migration.query(`INSERT INTO "StaffProfile"(id,"schoolId","employeeNo","lastName","firstName",phone,kind,position,"startDate") SELECT gen_random_uuid(),'school',code,'Synthetic','Preserved',phone,'TEACHER','Teacher',DATE '2026-09-01' FROM (VALUES('LEGACY001','+998900000901'),('LEGACY002','+998900000901'),('USTOZ007','+998900000902')) AS v(code,phone)`);
      staffBefore=JSON.stringify((await migration.query('SELECT jsonb_agg(to_jsonb(p) ORDER BY id) rows FROM "StaffProfile" p')).rows[0].rows);
    }
    const pupilSnapshot=['202610240003_student_directory','202610240004_student_photos'].includes(entry.name)?JSON.stringify((await migration.query('SELECT jsonb_agg(to_jsonb(s) ORDER BY id) rows FROM "Student" s')).rows[0].rows):null;
    await migration.query(readFileSync(`apps/api/prisma/migrations/${entry.name}/migration.sql`,'utf8'));
    if(parentsBefore){const after=(await migration.query(`SELECT id,"firstName","lastName",phone,active,"userId" FROM "Guardian" WHERE phone='+998900009901' ORDER BY id`)).rows;const identities=(await migration.query(`SELECT "guardianNo","phoneKey","mergedIntoId","deletedAt" FROM "Guardian" WHERE phone='+998900009901'`)).rows;parentMigrationPreserved=parentsBefore===JSON.stringify(after)&&identities.length===2&&new Set(identities.map((g:any)=>g.guardianNo)).size===2&&identities.every((g:any)=>/^par[0-9]{4,}$/.test(g.guardianNo)&&!g.mergedIntoId&&!g.deletedAt)&&identities.filter((g:any)=>g.phoneKey).length===1;}

    if(pupilSnapshot){const removed=entry.name==='202610240003_student_directory'?"-'departureDate'-'departureNote'":"-'photoBytes'-'photoVersion'";const after=JSON.stringify((await migration.query('SELECT jsonb_agg(to_jsonb(s)'+removed+' ORDER BY id) rows FROM "Student" s')).rows[0].rows);pupilDirectoryMigrationPreserved=pupilDirectoryMigrationPreserved&&after===pupilSnapshot;}
    if(staffBefore){
      const after=JSON.stringify((await migration.query(`SELECT jsonb_agg(to_jsonb(p)-'phoneKey'-'employeeSequence'-'middleNameMissing'-'staffType'-'employmentStatus' ORDER BY id) rows FROM "StaffProfile" p`)).rows[0].rows);
      const {rows}=await migration.query(`SELECT count(*) FILTER(WHERE "employeeNo" IN ('LEGACY001','LEGACY002') AND "phoneKey" IS NULL)::int duplicates FROM "StaffProfile"`);
      staffDirectoryMigrationPreserved=staffBefore===after&&rows[0].duplicates===2&&(await migration.query('SELECT "nextValue" FROM "StaffNumberCounter" WHERE "schoolId"=$1',['school'])).rows[0].nextValue==='8';
    }
    if(before) {
      const after=JSON.stringify((await migration.query('SELECT jsonb_agg(to_jsonb(s) ORDER BY "studentNo") AS rows FROM "Student" s WHERE "schoolId"=$1',['school'])).rows[0].rows);
      const counter=(await migration.query('SELECT "nextValue" FROM "StudentNumberCounter" WHERE "schoolId"=$1',['school'])).rows[0].nextValue;
      numberMigrationPreserved=before===after&&counter==='529';
    }
  }
  fixturePasswordHash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  app=await createApp();await app.listen(0,'127.0.0.1');base=await app.getUrl();
  // These tests own/reset the schema with TRUNCATE. Background expiry DELETEs
  // can otherwise deadlock with that privileged fixture operation. Keep expiry
  // checks and explicit cleanup tests intact; production timers are unchanged.
  for(const [module,service] of [['security-worker','SecurityWorker'],['kpi-studio-worker','KpiStudioWorker'],['staff-notifications','StaffNotificationWorker'],['staff-hub','StaffHubService'],['level-groups','LevelGroupService'],['pupil-import','PupilImportService'],['catalog-import','CatalogImportService'],['staff-import','StaffImportService'],['teacher-import','TeacherImportService'],['student-import','StudentImportService'],['group-import','GroupImportService'],['schedule-import','ScheduleImportService']]) app.get(require('../apps/api/dist/'+module)[service]).onModuleDestroy();
});
beforeEach(async()=>{
  // Reset the isolated school and its dependent fixtures. Audit records are
  // independent of the school rows and still exercise the immutable chain.
  await migration.query(`TRUNCATE "School" CASCADE; TRUNCATE "RateLimit"; INSERT INTO "School" (id) VALUES ('school');`);
  directorId=randomUUID();
  teacherId=randomUUID();
  await migration.query(
    'INSERT INTO "User" ("id","login","name","role","passwordHash") VALUES ($1,$2,$3,$4,$5),($6,$7,$8,$9,$5)',
    [directorId,'director_test','Sinov direktor','DIRECTOR',fixturePasswordHash,teacherId,'teacher_test','Sinov o‘qituvchi','TEACHER'],
  );
});
afterAll(async()=>{if(app)await app.close();await db.$disconnect();await fixtures.$disconnect();await migration.end();});
describe('director authentication, privacy and audit',()=>{
  it('exposes only minimal health and rejects unauthenticated data reads',async()=>{
    const a=new Agent();expect((await a.send('/health')).data).toEqual({status:'ok'});
    for(const path of ['/school','/audit','/audit/actors','/auth/me','/auth/setup']) expect((await a.send(path)).status).toBe(401);
  });
  it('requires signed CSRF and the exact browser origin on login',async()=>{
    const a=new Agent();await a.prepare();const body={login:'director_test',password};
    expect((await a.send('/auth/login','POST',body,{'x-csrf-token':''})).status).toBe(403);
    expect((await a.send('/auth/login','POST',body,{origin:'https://evil.invalid'})).status).toBe(403);
    a.cookies.set('maktab_csrf','forged.forged');a.csrf='forged.forged';
    expect((await a.send('/auth/login','POST',body)).status).toBe(403);
  });
  it('does not reveal account existence and rate-limits attempts',async()=>{
    const a=new Agent();await a.prepare();
    const known=await a.send('/auth/login','POST',{login:'director_test',password:'wrong-password'});
    const unknown=await a.send('/auth/login','POST',{login:'unknown_test',password:'wrong-password'});
    expect(known.status).toBe(401);expect(unknown.data).toEqual(known.data);
    for(let i=0;i<4;i++) await a.send('/auth/login','POST',{login:'unknown_test',password:'wrong-password'});
    expect((await a.send('/auth/login','POST',{login:'unknown_test',password:'wrong-password'})).status).toBe(429);
  });
  it('requires MFA, protects setup secret and stores only encrypted/hashed values',async()=>{
    const a=new Agent();await a.prepare();
    expect((await a.send('/auth/login','POST',{login:'director_test',password})).data).toEqual({next:'enroll'});
    expect(a.cookies.get('maktab_session')).toBeUndefined();expect((await a.send('/school')).status).toBe(401);
    const setup=await a.send('/auth/setup');expect(setup.data.qr).toMatch(/^data:image\/png/);
    const confirmed=await a.send('/auth/mfa','POST',{code:totp(setup.data.secret).generate()});expect(confirmed.status).toBe(201);
    const stored=await db.user.findUnique({where:{id:directorId}});expect(stored.totpEncrypted).not.toContain(setup.data.secret);expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    const session=await db.session.findFirst({where:{userId:directorId}});expect(session.tokenHash).not.toBe(a.cookies.get('maktab_session'));
    expect((await a.send('/auth/setup')).status).toBe(401);expect((await a.send('/school')).status).toBe(200);
    expect(confirmed.headers.getSetCookie().find(x=>x.startsWith('maktab_session='))).toMatch(/HttpOnly/i);
    const me=await a.send('/auth/me');expect(Object.keys(me.data).sort()).toEqual(['id','login','mustChangePassword','name','passwordMfaRequired','role','securityRole']);expect(me.data.mustChangePassword).toBe(false);
  });
  it('invalidates a challenge after five wrong MFA codes',async()=>{
    const a=new Agent();await a.prepare();await a.send('/auth/login','POST',{login:'director_test',password});
    const setup=(await a.send('/auth/setup')).data;
    let wrong='000000';while(totp(setup.secret).validate({token:wrong,window:1})!==null) wrong=String(Number(wrong)+1).padStart(6,'0');
    for(let i=0;i<5;i++) expect((await a.send('/auth/mfa','POST',{code:wrong})).status).toBe(401);
    expect((await a.send('/auth/mfa','POST',{code:totp(setup.secret).generate()})).status).toBe(401);
    expect(await db.session.count()).toBe(0);
  });
  it('prevents TOTP replay and allows a recovery code exactly once',async()=>{
    const {a,code,codes}=await enrolled();expect(codes).toHaveLength(8);
    await a.send('/auth/logout','POST');await a.send('/auth/login','POST',{login:'director_test',password});
    expect((await a.send('/auth/mfa','POST',{code})).status).toBe(401);
    expect((await a.send('/auth/mfa','POST',{code:codes[0]})).status).toBe(201);
    await a.send('/auth/logout','POST');await a.send('/auth/login','POST',{login:'director_test',password});
    expect((await a.send('/auth/mfa','POST',{code:codes[0]})).status).toBe(401);
    const row=await db.recoveryCode.findFirst({where:{userId:directorId,usedAt:{not:null}}});expect(row.hash).not.toBe(codes[0]);
  });
  it('accepts a correct Director TOTP when the two-session limit revokes a session with a level preview',async()=>{
    const first=await enrolled(),session=await fixtures.session.findUniqueOrThrow({where:{tokenHash:digest(first.a.cookies.get('maktab_session'))}});
    await migration.query('ALTER TABLE "LevelGroupPreview" DROP CONSTRAINT "LevelGroupPreview_sessionId_fkey", ADD CONSTRAINT "LevelGroupPreview_sessionId_fkey" FOREIGN KEY("sessionId") REFERENCES "Session"(id)');
    const preview=await fixtures.levelGroupPreview.create({data:{schoolId:'school',actorId:directorId,sessionId:session.id,encryptedPayload:require('../apps/api/dist/crypto').encrypt(JSON.stringify({synthetic:true})),expiresAt:new Date(Date.now()+1800000)}});
    await migration.query(readFileSync('apps/api/prisma/migrations/202611100001_session_preview_cleanup/migration.sql','utf8'));
    expect(await fixtures.levelGroupPreview.findUnique({where:{id:preview.id}})).not.toBeNull();
    const auditId=(await fixtures.auditEvent.findFirstOrThrow({where:{actorId:directorId,action:'MFA_ENABLED'}})).id;
    const initial=Date.now();vi.useFakeTimers({toFake:['Date']});
    try{for(let n=1;n<=2;n++){vi.setSystemTime(new Date(initial+n*31000));const a=new Agent();await a.prepare();expect((await a.send('/auth/login','POST',{login:'director_test',password})).status).toBe(201);const signedIn=await a.send('/auth/mfa','POST',{code:totp(first.secret).generate()});expect(signedIn.status,JSON.stringify(signedIn.data)).toBe(201);expect((await a.send('/auth/me')).status).toBe(200);}
      expect(await fixtures.session.count({where:{userId:directorId}})).toBe(2);expect(await fixtures.session.findUnique({where:{id:session.id}})).toBeNull();expect(await fixtures.levelGroupPreview.findUnique({where:{id:preview.id}})).toBeNull();expect(await fixtures.auditEvent.findUnique({where:{id:auditId}})).not.toBeNull();
    }finally{vi.useRealTimers()}
  });
  it('logs a Director out with a pending level preview and retains the immutable audit',async()=>{
    const {a}=await enrolled(),session=await fixtures.session.findUniqueOrThrow({where:{tokenHash:digest(a.cookies.get('maktab_session'))}});
    const preview=await fixtures.levelGroupPreview.create({data:{schoolId:'school',actorId:directorId,sessionId:session.id,encryptedPayload:require('../apps/api/dist/crypto').encrypt(JSON.stringify({synthetic:true})),expiresAt:new Date(Date.now()+1800000)}});
    await expect(db.levelGroupPreview.delete({where:{id:preview.id}})).rejects.toBeDefined();
    expect((await a.send('/auth/logout','POST')).status).toBe(201);expect(await fixtures.session.findUnique({where:{id:session.id}})).toBeNull();expect(await fixtures.levelGroupPreview.findUnique({where:{id:preview.id}})).toBeNull();expect(await fixtures.auditEvent.count({where:{actorId:directorId,action:'LOGOUT'}})).toBe(1);expect((await a.send('/auth/me')).status).toBe(401);
  });
  it('checks current role, session expiry, revocation and security version',async()=>{
    const {a}=await enrolled();const raw=token();
    const teacher=await db.user.findUnique({where:{id:teacherId}});
    await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
    const b=new Agent();await b.prepare();b.cookies.set('maktab_session',raw);
    for(const path of ['/school','/audit','/audit/actors']) expect((await b.send(path)).status).toBe(403);
    const denial=await db.auditEvent.findFirst({where:{actorId:teacherId,action:'ACCESS_DENIED'},orderBy:{sequence:'desc'}});expect(denial.actorRole).toBe('TEACHER');expect(denial.entityId).toBe('authorization');
    const school=(await a.send('/school')).data;
    expect((await b.send('/school','PATCH',{...school,name:'Forbidden change'})).status).toBe(403);
    await migration.query('UPDATE "Session" SET "lastSeenAt"=NOW()-INTERVAL \'91 minutes\' WHERE "userId"=$1',[directorId]);expect((await a.send('/school')).status).toBe(401);
    await migration.query('UPDATE "Session" SET "lastSeenAt"=NOW(),"expiresAt"=NOW()-INTERVAL \'1 second\' WHERE "userId"=$1',[directorId]);expect((await a.send('/school')).status).toBe(401);
    await migration.query('UPDATE "Session" SET "expiresAt"=NOW()+INTERVAL \'1 hour\' WHERE "userId"=$1;',[directorId]);
    await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE "id"=$1',[directorId]);expect((await a.send('/school')).status).toBe(401);
  });
  it('saves settings and audit atomically, rejects overposting and stale writes',async()=>{
    const {a}=await enrolled();const school=(await a.send('/school')).data;
    expect((await a.send('/school','PATCH',{...school,role:'DIRECTOR'})).status).toBe(400);
    expect((await a.send('/school','PATCH',{...school,color:'javascript:alert(1)'})).status).toBe(400);
    const count=await db.auditEvent.count();const updated=await a.send('/school','PATCH',{...school,name:'Sinov akademiyasi',color:'#087f68'});expect(updated.status).toBe(200);
    expect(await db.auditEvent.count()).toBe(count+1);
    const record=await db.auditEvent.findFirst({orderBy:{sequence:'desc'}});expect(record.actorId).toBe(directorId);expect(record.before.name).toBe('MaktabCRM');expect(record.after.name).toBe('Sinov akademiyasi');
    expect((await a.send('/school','PATCH',{...school,name:'Stale'})).status).toBe(409);expect(await db.auditEvent.count()).toBe(count+1);
    await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_reject_audit CHECK ("action" <> \'SCHOOL_UPDATED\') NOT VALID');
    try {expect((await a.send('/school','PATCH',{...updated.data,name:'Must roll back'})).status).toBe(500);expect((await a.send('/school')).data.name).toBe('Sinov akademiyasi');}
    finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_reject_audit');}
  });
  it('runtime account cannot change roles or update/delete/truncate audit',async()=>{
    const {a}=await enrolled();
    for(const query of ['UPDATE "AuditEvent" SET "action"=\'FORGED\'','DELETE FROM "AuditEvent"','TRUNCATE "AuditEvent"','UPDATE "User" SET "role"=\'DIRECTOR\'']) await expect(db.$executeRawUnsafe(query)).rejects.toBeDefined();
    expect((await a.send('/audit?limit=1000')).status).toBe(400);
    const history=await a.send('/audit');expect(history.status).toBe(200);
    expect(JSON.stringify(history.data)).not.toContain(password);expect(JSON.stringify(history.data)).not.toContain('passwordHash');expect(JSON.stringify(history.data)).not.toContain('totpEncrypted');
  });
  it('filters and paginates audit, validates query inputs and returns only actor identifiers',async()=>{
    const {a}=await enrolled();
    for(const actorId of [directorId,directorId,directorId,teacherId]) await db.$transaction((tx:unknown)=>audit(tx,{actorId,actorName:actorId===directorId?'Sinov direktor':'Sinov o‘qituvchi',actorRole:actorId===directorId?'DIRECTOR':'TEACHER',action:'AUDIT_FILTER_TEST',entityId:'synthetic-filter-fixture',after:{name:'Sun’iy sinov'}}));
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const query=`/audit?action=AUDIT_FILTER_TEST&actorId=${directorId}&limit=2&from=${date}&to=${date}`;
    const first=await a.send(query);expect(first.status).toBe(200);expect(first.data.items).toHaveLength(2);expect(first.data.nextCursor).toBeTruthy();
    const second=await a.send(`${query}&cursor=${first.data.nextCursor}`);expect(second.data.items).toHaveLength(1);expect(second.data.nextCursor).toBeNull();
    expect(new Set([...first.data.items,...second.data.items].map(row=>row.id)).size).toBe(3);
    expect((await a.send(`/audit?action=AUDIT_FILTER_TEST&actorId=${teacherId}`)).data.items).toHaveLength(1);
    expect((await a.send('/audit?action=AUDIT_FILTER_TEST&from=2099-01-01&to=2099-01-02')).data.items).toHaveLength(0);
    for(const query of ['from=2026-02-30','from=2026-10-10&to=2026-10-01','actorId=invalid','action=INVALID%27SQL','cursor=invalid','limit=0','extra=forbidden']) expect((await a.send(`/audit?${query}`)).status).toBe(400);
    const actors=await a.send('/audit/actors');expect(actors.status).toBe(200);expect(actors.data.items.map(row=>row.id)).toContain(teacherId);
    for(const actor of actors.data.items) expect(Object.keys(actor).sort()).toEqual(['id','name']);
    for(const row of first.data.items) expect(Object.keys(row).sort()).toEqual(['action','actorName','actorRole','category','createdAt','id','object','summary']);
  });
  it('maintains a verifiable audit hash chain and invalidates logout session',async()=>{
    const {a}=await enrolled();expect((await a.send('/auth/logout','POST')).status).toBe(201);expect((await a.send('/school')).status).toBe(401);
    const rows=await db.auditEvent.findMany({orderBy:{sequence:'asc'}});let previous='GENESIS';
    for(const {sequence,hash,createdAt,...row} of rows) {expect(row.previousHash).toBe(previous);expect(auditHash({...row,createdAt:createdAt.toISOString()})).toBe(hash);previous=hash;}
  });
  it('restores runtime schema usage after reset without changing audit rows or granting DDL',async()=>{
    await enrolled();
    const grant=readFileSync('apps/api/prisma/migrations/202610200002_runtime_schema_usage/migration.sql','utf8');
    const before=await fixtures.auditEvent.findMany({orderBy:{sequence:'asc'}});
    const run=()=>spawnSync(process.execPath,['scripts/verify-audit.cjs'],{encoding:'utf8',timeout:10000,env:process.env});
    try {
      await migration.query('REVOKE USAGE ON SCHEMA public FROM maktabcrm_app');
      const denied=run();expect(denied.status).toBe(1);expect(denied.stderr).toContain('AUDIT_SCHEMA_USAGE');
      expect(denied.stderr).not.toMatch(/postgres(?:ql)?:\/\/|passwordHash|actorName/);
      await migration.query(grant);
      const access=(await db.$queryRaw`SELECT has_schema_privilege(current_user,'public','USAGE') AS usage, has_schema_privilege(current_user,'public','CREATE') AS create_allowed, has_table_privilege(current_user,'public."AuditEvent"','SELECT') AS audit_read, has_table_privilege(current_user,'public."AuditEvent"','UPDATE') AS audit_update, has_table_privilege(current_user,'public."AuditEvent"','DELETE') AS audit_delete, has_table_privilege(current_user,'public."AuditEvent"','TRUNCATE') AS audit_truncate`)[0];
      expect(access).toEqual({usage:true,create_allowed:false,audit_read:true,audit_update:false,audit_delete:false,audit_truncate:false});
      const verified=run();expect(verified.status).toBe(0);expect(verified.stdout).toContain(`Audit zanjiri tekshirildi: ${before.length} yozuv.`);
      expect(await fixtures.auditEvent.findMany({orderBy:{sequence:'asc'}})).toEqual(before);
    } finally {await migration.query(grant);}
  });
});

const yearBody={name:'2026–2027 sinov',startDate:'2026-09-01',endDate:'2027-05-31'};
type AcademicYearDates = Pick<typeof yearBody, 'startDate' | 'endDate'>;
const termBody={name:'1-chorak',order:1,startDate:'2026-09-01',endDate:'2026-10-31'};
const subjectBody={name:'Matematika',code:'MATH'};
const roomBody={name:'Sinov xonasi',code:'R101',capacity:30,type:'GENERAL'};
const classFields={code:'7-A',grade:7,label:'A',shift:'MORNING',capacity:25,mainRoomId:null};
function yearUpdate(row:any,status=row.status) {return {name:row.name,startDate:row.startDate.slice(0,10),endDate:row.endDate.slice(0,10),version:row.version,status};}
function termUpdate(row:any,status=row.status) {return {...yearUpdate(row,status),order:row.order};}
function classUpdate(row:any) {const {id,academicYearId,...body}=row;return body;}
async function setupYear(a:Agent, dates?:AcademicYearDates) {const result=await a.send('/academic/years','POST',{...yearBody,...dates});expect(result.status).toBe(201);return result.data;}
describe('academic configuration authorization, integrity and audit',()=>{
  it('denies anonymous and teacher access to every academic read and write route',async()=>{
    const id=randomUUID();const a=new Agent();await a.prepare();
    const reads=['/academic/years','/academic/rooms','/academic/subjects','/academic/classes','/academic/summary',`/academic/years/${id}/terms`];
    for(const path of reads)expect((await a.send(path)).status).toBe(401);
    const raw=token();const teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
    const b=new Agent();await b.prepare();b.cookies.set('maktab_session',raw);
    const writes=[['/academic/years',yearBody],['/academic/subjects',subjectBody],['/academic/rooms',roomBody],['/academic/classes',{...classFields,academicYearId:id}],[`/academic/years/${id}/terms`,termBody]];
    for(const path of reads)expect((await b.send(path)).status).toBe(403);
    for(const [path,body] of writes) {expect((await a.send(path as string,'POST',body)).status).toBe(401);expect((await b.send(path as string,'POST',body)).status).toBe(403);}
    for(const path of [`/academic/years/${id}`,`/academic/subjects/${id}`,`/academic/rooms/${id}`,`/academic/classes/${id}`,`/academic/terms/${id}`])expect((await b.send(path,'PATCH',{})).status).toBe(403);
    expect(await db.academicYear.count()).toBe(0);
  });
  it('rejects overposting, invalid fields, CSRF and unknown identifiers without leaking internals',async()=>{
    const {a}=await enrolled();
    for(const extra of [{schoolId:'other'},{actorId:teacherId},{status:'ACTIVE'},{version:0}])expect((await a.send('/academic/years','POST',{...yearBody,...extra})).status).toBe(400);
    for(const dates of [{startDate:'2026-02-30'}, {endDate:'2025-01-01'}])expect((await a.send('/academic/years','POST',{...yearBody,...dates})).status).toBe(400);
    expect((await a.send('/academic/years','POST',yearBody,{'x-csrf-token':''})).status).toBe(403);
    expect((await a.send('/academic/rooms','POST',roomBody,{origin:'https://evil.invalid'})).status).toBe(403);
    expect((await a.send('/academic/rooms','POST',{...roomBody,capacity:0})).status).toBe(400);
    expect((await a.send('/academic/subjects','POST',{...subjectBody,code:'unsafe code'})).status).toBe(400);
    const year=await setupYear(a);
    expect((await a.send('/academic/classes','POST',{...classFields,grade:12,academicYearId:year.id})).status).toBe(400);
    expect((await a.send('/academic/classes','POST',{...classFields,academicYearId:randomUUID()})).status).toBe(404);
    expect((await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,mainRoomId:randomUUID()})).status).toBe(400);
    expect((await a.send(`/academic/years/${randomUUID()}`,'PATCH',yearUpdate(year))).status).toBe(404);
    expect((await a.send('/academic/years/not-uuid/terms')).status).toBe(400);
    expect((await a.send('/academic/rooms?active=anything')).status).toBe(400);
    expect((await a.send('/academic/years?limit=1000')).status).toBe(400);
    expect((await a.send('/academic/subjects?schoolId=other')).status).toBe(400);
  });
  it('creates real catalog and class data with only allowed response fields and correct audit actors',async()=>{
    const {a}=await enrolled();const year=await setupYear(a);
    const subject=await a.send('/academic/subjects','POST',{...subjectBody,code:' math '});expect(subject.status).toBe(201);expect(subject.data.code).toBe('MATH');
    const room=await a.send('/academic/rooms','POST',roomBody);expect(room.status).toBe(201);
    const classroom=await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,mainRoomId:room.data.id});expect(classroom.status).toBe(201);
    expect(Object.keys(classroom.data).sort()).toEqual(['academicYearId','active','capacity','code','grade','id','label','mainRoomId','shift','version']);
    const current=await a.send(`/academic/years/${year.id}`,'PATCH',yearUpdate(year,'ACTIVE'));expect(current.status).toBe(200);
    const summary=await a.send('/academic/summary');expect(summary.data.classes).toBe(1);expect(summary.data.subjects).toBe(1);expect(summary.data.rooms).toBe(1);expect(summary.data.year.id).toBe(year.id);
    const record=await db.auditEvent.findFirst({where:{action:'CLASS_CREATED'},orderBy:{sequence:'desc'}});expect(record.actorId).toBe(directorId);expect(record.actorRole).toBe('DIRECTOR');expect(record.after.code).toBe('7-A');
    expect((await a.send(`/academic/subjects/${subject.data.id}`,'PATCH',{name:'Matematika yangi',code:'MATH',active:true,version:0})).status).toBe(200);
    expect((await a.send(`/academic/subjects/${subject.data.id}`,'PATCH',{...subjectBody,active:true,version:0})).status).toBe(409);
  });
  it('allows one active year even during concurrent activation and prevents destructive transitions',async()=>{
    const {a}=await enrolled();const first=await setupYear(a);const second=(await a.send('/academic/years','POST',{...yearBody,name:'2027–2028',startDate:'2027-09-01',endDate:'2028-05-31'})).data;
    const results=await Promise.all([a.send(`/academic/years/${first.id}`,'PATCH',yearUpdate(first,'ACTIVE')),a.send(`/academic/years/${second.id}`,'PATCH',yearUpdate(second,'ACTIVE'))]);expect(results.map(r=>r.status).sort()).toEqual([200,409]);
    expect(await db.academicYear.count({where:{status:'ACTIVE'}})).toBe(1);
    const active=results.find(r=>r.status===200)!.data;
    for(const status of ['DRAFT','ARCHIVED'])expect((await a.send(`/academic/years/${active.id}`,'PATCH',yearUpdate(active,status))).status).toBe(409);
    const closed=await a.send(`/academic/years/${active.id}`,'PATCH',yearUpdate(active,'CLOSED'));expect(closed.status).toBe(200);
    expect((await a.send(`/academic/years/${active.id}`,'PATCH',yearUpdate(closed.data,'ACTIVE'))).status).toBe(409);
    expect((await a.send('/academic/classes','POST',{...classFields,academicYearId:active.id})).status).toBe(409);
  });
  it('bounds terms to their year, rejects overlaps, locks closed terms and prevents shrinking the year',async()=>{
    const {a}=await enrolled();let year=await setupYear(a);
    expect((await a.send(`/academic/years/${year.id}/terms`,'POST',{...termBody,startDate:'2026-08-31'})).status).toBe(400);
    const first=await a.send(`/academic/years/${year.id}/terms`,'POST',termBody);expect(first.status).toBe(201);
    expect((await a.send(`/academic/years/${year.id}/terms`,'POST',{...termBody,name:'2-chorak',order:2,startDate:'2026-10-31',endDate:'2026-12-31'})).status).toBe(409);
    const second=await a.send(`/academic/years/${year.id}/terms`,'POST',{...termBody,name:'2-chorak',order:2,startDate:'2026-11-01',endDate:'2026-12-31'});expect(second.status).toBe(201);
    expect((await a.send(`/academic/years/${year.id}`,'PATCH',{...yearUpdate(year),startDate:'2026-09-02'})).status).toBe(400);
    expect((await a.send(`/academic/terms/${first.data.id}`,'PATCH',termUpdate(first.data,'OPEN'))).status).toBe(409);
    year=(await a.send(`/academic/years/${year.id}`,'PATCH',yearUpdate(year,'ACTIVE'))).data;
    const opened=await a.send(`/academic/terms/${first.data.id}`,'PATCH',termUpdate(first.data,'OPEN'));expect(opened.status).toBe(200);
    expect((await a.send(`/academic/terms/${second.data.id}`,'PATCH',termUpdate(second.data,'OPEN'))).status).toBe(409);
    expect((await a.send(`/academic/years/${year.id}`,'PATCH',yearUpdate(year,'CLOSED'))).status).toBe(409);
    const closed=await a.send(`/academic/terms/${first.data.id}`,'PATCH',termUpdate(opened.data,'CLOSED'));expect(closed.status).toBe(200);
    expect((await a.send(`/academic/terms/${first.data.id}`,'PATCH',termUpdate(closed.data,'OPEN'))).status).toBe(409);
  });
  it('prevents duplicate classes and unsuitable rooms, and preserves references while archiving',async()=>{
    const {a}=await enrolled();const year=await setupYear(a);const room=(await a.send('/academic/rooms','POST',roomBody)).data;
    const body={...classFields,academicYearId:year.id,mainRoomId:room.id};
    expect((await a.send('/academic/classes','POST',{...body,capacity:31})).status).toBe(400);
    const results=await Promise.all([a.send('/academic/classes','POST',body),a.send('/academic/classes','POST',body)]);expect(results.map(r=>r.status).sort()).toEqual([201,409]);
    const classroom=results.find(r=>r.status===201)!.data;
    expect((await a.send('/academic/classes','POST',{...body,code:'7-OTHER'})).status).toBe(409);
    expect((await a.send(`/academic/classes/${classroom.id}`,'PATCH',{...classUpdate(classroom),academicYearId:randomUUID()})).status).toBe(400);
    expect((await a.send(`/academic/rooms/${room.id}`,'PATCH',{...roomBody,active:false,version:0})).status).toBe(409);
    expect((await a.send(`/academic/rooms/${room.id}`,'PATCH',{...roomBody,capacity:20,active:true,version:0})).status).toBe(409);
    expect((await a.send(`/academic/classes/${classroom.id}`,'PATCH',{...classUpdate(classroom),active:false})).status).toBe(200);
    expect((await a.send(`/academic/rooms/${room.id}`,'PATCH',{...roomBody,active:false,version:0})).status).toBe(200);
    expect((await a.send('/academic/rooms?active=true')).data.total).toBe(0);expect((await a.send('/academic/rooms?active=false')).data.total).toBe(1);
    expect((await a.send('/academic/classes','POST',{...body,code:'8-A',grade:8})).status).toBe(400);
  });
  it('paginates and searches scoped catalogs without exposing internal fields',async()=>{
    const {a}=await enrolled();for(const code of ['A1','A2','A3'])expect((await a.send('/academic/subjects','POST',{name:'Sinov '+code,code})).status).toBe(201);
    const first=await a.send('/academic/subjects?limit=2&q=Sinov');expect(first.data.total).toBe(3);expect(first.data.items).toHaveLength(2);
    const second=await a.send(`/academic/subjects?limit=2&q=Sinov&cursor=${first.data.nextCursor}`);expect(second.data.items).toHaveLength(1);expect(second.data.nextCursor).toBeNull();
    expect(new Set([...first.data.items,...second.data.items].map(row=>row.id)).size).toBe(3);
    expect((await a.send('/academic/subjects?q=missing')).data.total).toBe(0);
    expect(Object.keys(first.data.items[0]).sort()).toEqual(['active','code','graded','id','name','version']);expect(first.data.items[0].graded).toBe(true);
  });
  it('rolls catalog writes back when audit fails and keeps generic infrastructure errors',async()=>{
    const {a}=await enrolled();const count=await db.auditEvent.count();
    await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_reject_academic CHECK ("action" <> \'SUBJECT_CREATED\') NOT VALID');
    try {const result=await a.send('/academic/subjects','POST',subjectBody);expect(result.status).toBe(500);expect(result.data).toEqual({message:'Amal bajarilmadi.'});expect(await db.subject.count()).toBe(0);expect(await db.auditEvent.count()).toBe(count);}
    finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_reject_academic');}
  });
  it('enforces dates and overlap at database level and denies runtime deletion or scope mutation',async()=>{
    const {a}=await enrolled();const year=await setupYear(a);
    await a.send(`/academic/years/${year.id}/terms`,'POST',termBody);
    await expect(db.term.create({data:{academicYearId:year.id,schoolId:'school',name:'Invalid',order:2,startDate:new Date('2026-08-01'),endDate:new Date('2026-09-05')}})).rejects.toBeDefined();
    await expect(db.term.create({data:{academicYearId:year.id,schoolId:'school',name:'Overlap',order:2,startDate:new Date('2026-10-31'),endDate:new Date('2026-12-01')}})).rejects.toBeDefined();
    for(const query of ['DELETE FROM "AcademicYear"','TRUNCATE "Subject"','UPDATE "AcademicYear" SET "schoolId"=\'other\'','UPDATE "Term" SET "academicYearId"=gen_random_uuid()'])await expect(db.$executeRawUnsafe(query)).rejects.toBeDefined();
    const rows=await db.auditEvent.findMany({orderBy:{sequence:'asc'}});let previous='GENESIS';for(const {sequence,hash,createdAt,...row}of rows){expect(row.previousHash).toBe(previous);expect(auditHash({...row,createdAt:createdAt.toISOString()})).toBe(hash);previous=hash;}
  });
});

function deletion(row:any,reason='Xato kiritilgan yozuv') {return {version:row.version,confirmation:row.code,reason};}
describe('director catalog deletion authorization, references and audit',()=>{
  it('denies anonymous users and every non-director role on both deletion routes',async()=>{
    const {a}=await enrolled();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const room=(await a.send('/academic/rooms','POST',roomBody)).data;
    const anon=new Agent();await anon.prepare();
    for(const [path,row] of [['subjects',subject],['rooms',room]])expect((await anon.send(`/academic/${path}/${row.id}`,'DELETE',deletion(row))).status).toBe(401);
    for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT']) {
      const id=randomUUID();
      await migration.query('INSERT INTO "User" ("id","login","name","role","passwordHash") SELECT $1,$2,$3,$4,"passwordHash" FROM "User" WHERE "id"=$5',[id,'delete_'+id,'Sinov rol',role,directorId]);
      const user=await db.user.findUnique({where:{id}});const raw=token();await db.session.create({data:{userId:id,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
      const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);
      for(const [path,row] of [['subjects',subject],['rooms',room]])expect((await other.send(`/academic/${path}/${row.id}`,'DELETE',deletion(row))).status).toBe(403);
    }
    expect(await db.subject.count()).toBe(1);expect(await db.room.count()).toBe(1);
    expect(await db.auditEvent.count({where:{entityId:{in:[subject.id,room.id]},action:{in:['SUBJECT_DELETED','ROOM_DELETED']}}})).toBe(0);
  });
  it('requires CSRF, origin, valid confirmation/reason/version and rejects overposting and revoked sessions',async()=>{
    const {a}=await enrolled();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const room=(await a.send('/academic/rooms','POST',roomBody)).data;
    for(const [kind,row] of [['subjects',subject],['rooms',room]]) {
      const path=`/academic/${kind}/${row.id}`;const body=deletion(row);
      expect((await a.send(path,'DELETE',body,{'x-csrf-token':''})).status).toBe(403);
      expect((await a.send(path,'DELETE',body,{origin:'https://evil.invalid'})).status).toBe(403);
      for(const extra of [{version:-1},{version:'0'},{reason:'    '},{reason:'x'.repeat(301)},{confirmation:'WRONG'},{confirmation:null},{actorId:teacherId},{schoolId:'other'},{role:'DIRECTOR'}])expect((await a.send(path,'DELETE',{...body,...extra})).status).toBe(400);
      for(const field of ['version','reason','confirmation']) {const missing={...body};delete missing[field];expect((await a.send(path,'DELETE',missing)).status).toBe(400);}
      expect((await a.send(`/academic/${kind}/not-uuid`,'DELETE',body)).status).toBe(400);
      expect((await a.send(`/academic/${kind}/${randomUUID()}`,'DELETE',body)).status).toBe(404);
    }
    await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE "id"=$1',[directorId]);
    expect((await a.send(`/academic/subjects/${subject.id}`,'DELETE',deletion(subject))).status).toBe(401);
    expect(await db.subject.count()).toBe(1);expect(await db.room.count()).toBe(1);
  });
  it('deletes unused catalogs with server actor, reason and full permitted before snapshot, preserving audit history',async()=>{
    const {a}=await enrolled();let subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const room=(await a.send('/academic/rooms','POST',roomBody)).data;
    subject=(await a.send(`/academic/subjects/${subject.id}`,'PATCH',{...subjectBody,active:false,version:subject.version})).data;
    const count=await db.auditEvent.count();const reason='Xato kiritilgan <img src=x onerror="window.testXss=true">';
    for(const [kind,row,action] of [['subjects',subject,'SUBJECT_DELETED'],['rooms',room,'ROOM_DELETED']]) {
      const result=await a.send(`/academic/${kind}/${row.id}`,'DELETE',deletion(row,'  '+reason+'  '));expect(result.status).toBe(200);expect(result.data).toEqual({id:row.id,deleted:true});
      const event=await db.auditEvent.findFirst({where:{entityId:row.id,action},orderBy:{sequence:'desc'}});
      expect(event.actorId).toBe(directorId);expect(event.actorRole).toBe('DIRECTOR');expect(event.before).toEqual(row);expect(event.after).toBeNull();expect(event.reason).toBe(reason);
      expect(JSON.stringify(event.before)).not.toContain('schoolId');expect(JSON.stringify(event.before)).not.toContain('password');
      const history=await a.send(`/audit?action=${action}`);expect(history.data.items.find(item=>item.id===event.id).reason).toBeUndefined();expect(history.data.items.find(item=>item.id===event.id).before).toBeUndefined();
      expect((await a.send(`/academic/${kind}/${row.id}`,'DELETE',deletion(row))).status).toBe(404);
      expect(await db.auditEvent.count({where:{entityId:row.id,action}})).toBe(1);
      expect(await db.auditEvent.count({where:{entityId:row.id,action:kind==='subjects'?'SUBJECT_CREATED':'ROOM_CREATED'}})).toBe(1);
    }
    expect(await db.auditEvent.count()).toBe(count+2);expect(await db.subject.count()).toBe(0);expect(await db.room.count()).toBe(0);
    const summary=(await a.send('/academic/summary')).data;expect(summary.subjects).toBe(0);expect(summary.rooms).toBe(0);
    expect((await a.send('/academic/subjects','POST',subjectBody)).status).toBe(201);
  });
  it('preserves room references from active, archived and historical classes, including the database constraint',async()=>{
    const {a}=await enrolled();const year=await setupYear(a);let room=(await a.send('/academic/rooms','POST',roomBody)).data;
    const classroom=(await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,mainRoomId:room.id})).data;
    const remove=()=>a.send(`/academic/rooms/${room.id}`,'DELETE',deletion(room));
    expect((await remove()).data.code).toBe('DELETE_IN_USE');
    await expect(db.room.delete({where:{id:room.id}})).rejects.toBeDefined();
    expect((await a.send(`/academic/classes/${classroom.id}`,'PATCH',{...classUpdate(classroom),active:false})).status).toBe(200);
    expect((await remove()).status).toBe(409);
    expect((await a.send(`/academic/years/${year.id}`,'PATCH',yearUpdate(year,'CLOSED'))).status).toBe(200);
    room=(await a.send(`/academic/rooms/${room.id}`,'PATCH',{...roomBody,active:false,version:room.version})).data;
    expect((await remove()).status).toBe(409);
    expect((await db.schoolClass.findUnique({where:{id:classroom.id}})).mainRoomId).toBe(room.id);
    expect(await db.room.count()).toBe(1);expect(await db.auditEvent.count({where:{entityId:room.id,action:'ROOM_DELETED'}})).toBe(0);
  });
  it('rolls both kinds of deletion back when their audit write fails',async()=>{
    const {a}=await enrolled();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const room=(await a.send('/academic/rooms','POST',roomBody)).data;
    const count=await db.auditEvent.count();
    await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_reject_catalog_delete CHECK ("action" NOT IN (\'SUBJECT_DELETED\',\'ROOM_DELETED\')) NOT VALID');
    try {
      for(const [kind,row] of [['subjects',subject],['rooms',room]]) {const result=await a.send(`/academic/${kind}/${row.id}`,'DELETE',deletion(row));expect(result.status).toBe(500);expect(result.data).toEqual({message:'Amal bajarilmadi.'});}
      expect(await db.subject.count()).toBe(1);expect(await db.room.count()).toBe(1);expect(await db.auditEvent.count()).toBe(count);
    } finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_reject_catalog_delete');}
  });
  it('rejects stale deletion, audits concurrent deletion once and keeps class/delete races consistent',async()=>{
    const {a}=await enrolled();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;
    const updated=(await a.send(`/academic/subjects/${subject.id}`,'PATCH',{...subjectBody,name:'Yangi nom',active:true,version:subject.version})).data;
    const path=`/academic/subjects/${subject.id}`;expect((await a.send(path,'DELETE',deletion(subject))).data.code).toBe('STALE');
    const double=await Promise.all([a.send(path,'DELETE',deletion(updated)),a.send(path,'DELETE',deletion(updated))]);expect(double.map(r=>r.status).sort()).toEqual([200,404]);
    expect(await db.auditEvent.count({where:{entityId:subject.id,action:'SUBJECT_DELETED'}})).toBe(1);
    const year=await setupYear(a);const room=(await a.send('/academic/rooms','POST',roomBody)).data;
    const [create,remove]=await Promise.all([a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,mainRoomId:room.id}),a.send(`/academic/rooms/${room.id}`,'DELETE',deletion(room))]);
    expect([[201,409],[400,200]]).toContainEqual([create.status,remove.status]);
    const remains=await db.room.count();expect(await db.schoolClass.count()).toBe(remains);expect(await db.auditEvent.count({where:{entityId:room.id,action:'ROOM_DELETED'}})).toBe(remains?0:1);
    for(const query of ['DELETE FROM "AcademicYear"','DELETE FROM "Term"','DELETE FROM "SchoolClass"','DELETE FROM "AuditEvent"','TRUNCATE "Subject"','TRUNCATE "Room"'])await expect(db.$executeRawUnsafe(query)).rejects.toBeDefined();
    const events=await db.auditEvent.findMany({orderBy:{sequence:'asc'}});let previous='GENESIS';for(const {sequence,hash,createdAt,...event} of events){expect(event.previousHash).toBe(previous);expect(auditHash({...event,createdAt:createdAt.toISOString()})).toBe(hash);previous=hash;}
  });
});

afterEach(()=>vi.restoreAllMocks());
const staffBody={employeeNo:'00001',lastName:'O‘rinov',firstName:'Sinov',middleName:'Namuna',phone:'+998901234567',kind:'TEACHER',position:'O‘qituvchi',startDate:'2026-09-01',subjectIds:[] as string[]};
function staffUpdate(row:any){return {employeeNo:row.employeeNo,lastName:row.lastName,firstName:row.firstName,middleName:row.middleName,phone:row.phone,kind:row.kind,position:row.position,startDate:row.startDate.slice(0,10),subjectIds:row.subjects.map(s=>s.subject.id),version:row.version};}
async function createStaff(a:Agent,extra:Record<string,unknown>={}){const phone='+'+(998901234567n+BigInt(await db.staffProfile.count())).toString();const result=await a.send('/staff','POST',{...staffBody,phone,...extra});expect(result.status).toBe(201);return result.data;}
async function otherRole(role:string){const id=randomUUID();await migration.query('INSERT INTO "User" ("id","login","name","role","passwordHash") SELECT $1,$2,$3,$4,"passwordHash" FROM "User" WHERE "id"=$5',[id,'staff_'+id,'Sinov foydalanuvchi',role,directorId]);const user=await db.user.findUnique({where:{id}}),raw=token();await db.session.create({data:{userId:id,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const a=new Agent();await a.prepare();a.cookies.set('maktab_session',raw);return a;}
async function fixtureIdentity(a:Agent){const session=await fixtures.session.findUniqueOrThrow({where:{tokenHash:digest(a.cookies.get('maktab_session'))},include:{user:true}});return session.user;}
describe('staff profiles: authorization, privacy, qualifications and history',()=>{
 it('restricts every profile route and summary to a current director',async()=>{
  const anon=new Agent();await anon.prepare();const id=randomUUID();const reads=['/staff','/staff/summary','/staff/'+id];for(const path of reads)expect((await anon.send(path)).status).toBe(401);
  const writes:[string,string,unknown][]=[['/staff','POST',staffBody],['/staff/'+id,'PATCH',{...staffBody,version:0}],['/staff/'+id+'/archive','POST',{version:0,reason:'Sinov sababi',endDate:'2026-10-01'}],['/staff/'+id+'/restore','POST',{version:0,reason:'Sinov sababi'}]];
  for(const [path,method,body]of writes)expect((await anon.send(path,method,body)).status).toBe(401);
  for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT']){const a=await otherRole(role);for(const path of reads)expect((await a.send(path)).status).toBe(403);for(const [path,method,body]of writes)expect((await a.send(path,method,body)).status).toBe(403);}expect(await db.staffProfile.count({where:{employeeNo:{not:{startsWith:'SYN'}}}})).toBe(0);
 });
 it('creates an accountless profile and exposes contact only in authorized details',async()=>{
  const {a}=await enrolled(),users=await db.user.count();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const row=await createStaff(a,{subjectIds:[subject.id]});expect(row.employeeNo).toBe('00001');expect(row.subjects[0].subject.name).toBe('Matematika');expect(await db.user.count()).toBe(users);
  const list=(await a.send('/staff')).data;expect(list.items[0].phone).toBeUndefined();expect(list.items[0].schoolId).toBeUndefined();expect(list.items[0].userId).toBeUndefined();expect(list.items[0]._count.subjects).toBe(1);expect((await a.send('/staff/'+row.id)).data.phone).toContain('••');expect((await fixtures.staffProfile.findUnique({where:{id:row.id}})).phone).toBe(staffBody.phone);
  expect((await a.send('/staff/summary')).data).toEqual({total:1,teachers:1,others:0,archived:0});const record=await db.auditEvent.findFirst({where:{action:'STAFF_CREATED',entityId:row.id}});expect(record.actorId).toBe(directorId);expect(record.after.phone).toBeUndefined();expect(record.after.lastName).toBe(staffBody.lastName);
 });
 it('rejects forged ownership, account/role fields, bad dates/phones, invalid fan IDs and CSRF',async()=>{
  const {a}=await enrolled();for(const extra of [{userId:teacherId},{schoolId:'other'},{role:'DIRECTOR'},{actorId:teacherId},{active:false},{endDate:'2026-10-01'},{version:0},{salary:'1000000'},{startDate:'2026-02-30'},{phone:'998901234567'},{employeeNo:'../unsafe'},{subjectIds:[randomUUID()]},{subjectIds:[teacherId,teacherId]},{kind:'STAFF',subjectIds:[randomUUID()]}])expect((await a.send('/staff','POST',{...staffBody,...extra})).status).toBe(400);
  expect((await a.send('/staff','POST',staffBody,{'x-csrf-token':''})).status).toBe(403);expect((await a.send('/staff','POST',staffBody,{origin:'https://evil.invalid'})).status).toBe(403);
  for(const path of ['/staff?limit=1000','/staff?schoolId=other','/staff?kind=DIRECTOR','/staff?active=wrong','/staff/not-uuid'])expect((await a.send(path)).status).toBe(400);
  expect((await a.send('/staff/'+randomUUID())).status).toBe(404);expect(await db.staffProfile.count()).toBe(0);
 });
 it('uses optimistic locking for updates and unique employee numbers for concurrent creation',async()=>{
  const {a}=await enrolled();const results=await Promise.all([a.send('/staff','POST',staffBody),a.send('/staff','POST',staffBody)]);expect(results.map(r=>r.status).sort()).toEqual([201,409]);const row=results.find(r=>r.status===201)!.data;
  const updates=await Promise.all([a.send('/staff/'+row.id,'PATCH',{...staffUpdate(row),firstName:'Bir'}),a.send('/staff/'+row.id,'PATCH',{...staffUpdate(row),firstName:'Ikki'})]);expect(updates.map(r=>r.status).sort()).toEqual([200,409]);expect(await db.staffProfile.count()).toBe(1);
 });
 it('retires qualifications without deleting history and prevents deleting even a retired subject',async()=>{
  const {a}=await enrolled();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const row=await createStaff(a,{subjectIds:[subject.id]});expect((await a.send('/academic/subjects/'+subject.id,'DELETE',deletion(subject))).status).toBe(409);
  const changed=await a.send('/staff/'+row.id,'PATCH',{...staffUpdate(row),subjectIds:[]});expect(changed.status).toBe(200);const historic=await db.staffSubject.findFirst({where:{staffId:row.id}});expect(historic.active).toBe(false);expect(historic.endedAt).not.toBeNull();expect((await a.send('/academic/subjects/'+subject.id,'DELETE',deletion(subject))).status).toBe(409);
  const again=await a.send('/staff/'+row.id,'PATCH',{...staffUpdate(changed.data),subjectIds:[subject.id]});expect(again.status).toBe(200);expect(await db.staffSubject.count({where:{staffId:row.id}})).toBe(2);
  const archived=(await a.send('/academic/subjects/'+subject.id,'PATCH',{...subjectBody,active:false,version:0})).data;
  expect((await a.send('/staff/'+row.id,'PATCH',{...staffUpdate(again.data),firstName:'Yangilangan'})).status).toBe(200);
  expect((await a.send('/staff','POST',{...staffBody,employeeNo:'00002',subjectIds:[archived.id]})).status).toBe(400);
 });
 it('requires archive reason/date and preserves profiles; restores only employment blocks when returning to work',async()=>{
  const {a}=await enrolled();let row=await createStaff(a);const body={version:row.version,reason:'Mehnat shartnomasi tugadi',endDate:'2026-10-01'};
  for(const extra of [{reason:''},{endDate:'2026-08-31'},{endDate:'2026-02-30'},{role:'TEACHER'}])expect((await a.send('/staff/'+row.id+'/archive','POST',{...body,...extra})).status).toBe(400);
  // The shared teacher survives fixture TRUNCATE; recreate its derived security row.
  await fixtures.staffAccountSecurity.upsert({where:{userId:teacherId},create:{userId:teacherId,schoolId:'school'},update:{employmentBlocked:false}});
  await migration.query('UPDATE "StaffProfile" SET "userId"=$1 WHERE "id"=$2',[teacherId,row.id]);const raw=token(),teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
  const archived=await a.send('/staff/'+row.id+'/archive','POST',body);expect(archived.status).toBe(201);row=archived.data;expect(await db.staffProfile.count()).toBe(1);expect((await db.user.findUnique({where:{id:teacherId}})).active).toBe(false);expect(await db.session.count({where:{userId:teacherId}})).toBe(0);expect((await a.send('/staff/summary')).data.archived).toBe(1);
  expect((await a.send('/staff/'+row.id,'PATCH',staffUpdate(row))).status).toBe(409);expect((await a.send('/staff/'+row.id+'/archive','POST',{...body,version:row.version})).status).toBe(409);
  const restored=await a.send('/staff/'+row.id+'/restore','POST',{version:row.version,reason:'Ishga qayta qabul qilindi'});expect(restored.status).toBe(201);expect(restored.data.active).toBe(true);expect(restored.data.endDate).toBeNull();expect((await db.user.findUnique({where:{id:teacherId}})).active).toBe(true);
 });
 it('keeps business and audit atomic and denies runtime profile deletion, account linking and scope mutation',async()=>{
  const {a}=await enrolled();const count=await db.auditEvent.count();await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_reject_staff CHECK ("action" <> \'STAFF_CREATED\') NOT VALID');
  try{const response=await a.send('/staff','POST',staffBody);expect(response.status).toBe(500);expect(response.data).toEqual({message:'Amal bajarilmadi.'});expect(await db.staffProfile.count()).toBe(0);expect(await db.auditEvent.count()).toBe(count);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_reject_staff');}
  const row=await createStaff(a);for(const sql of ['DELETE FROM "StaffProfile"','DELETE FROM "StaffSubject"','TRUNCATE "StaffProfile"','UPDATE "StaffProfile" SET "schoolId"=\'other\'','UPDATE "StaffProfile" SET "userId"=gen_random_uuid()'])await expect(db.$executeRawUnsafe(sql)).rejects.toBeDefined();
  await expect(db.staffSubject.create({data:{schoolId:'school',staffId:row.id,subjectId:randomUUID()}})).rejects.toBeDefined();
 });
 it('paginates staff with filters and returns empty totals without inventing counts',async()=>{
  const {a}=await enrolled();for(const employeeNo of ['01','02','03'])await createStaff(a,{employeeNo,kind:employeeNo==='03'?'STAFF':'TEACHER'});const first=(await a.send('/staff?limit=1&kind=TEACHER')).data;expect(first.total).toBe(2);const second=(await a.send('/staff?limit=1&kind=TEACHER&cursor='+first.nextCursor)).data;expect(second.items[0].id).not.toBe(first.items[0].id);expect(second.nextCursor).toBeNull();expect((await a.send('/staff?q=not-found')).data.total).toBe(0);expect((await a.send('/staff/summary')).data).toEqual({total:3,teachers:2,others:1,archived:0});
 });
});
const xlsx=require('../apps/api/dist/teacher-xlsx.js');
async function sendFile(a:Agent,bytes:Buffer,name='teachers.xlsx',headers:Record<string,string>={}){const form=new FormData();form.set('file',new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name);const response=await domainFixtureFetch(fixtures,base+'/api/imports/teachers',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...headers},body:form});return {status:response.status,data:await response.json()};}
const teacherRow=['00001','O‘rinov','Sinov','','+998901234567','2026-09-01','MATH'];
describe('teacher import: strict data-only XLSX worker and transactional API without external services',()=>{
 it('imports Office-saved workbooks and reports empty Malumotlar without importing Namuna',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);
  const empty=await sendFile(a,await xlsx.zipParts(withOfficeMetadata(xlsx.templateParts())));
  expect(empty.status).toBe(400);expect(empty.data.code).toBe('IMPORT_EMPTY');expect(empty.data.message).toContain('«Namuna»');expect(await db.staffProfile.count()).toBe(0);expect(await db.teacherImport.count()).toBe(0);
  const uploaded=await sendFile(a,await xlsx.zipParts(withFilterMetadata(withOfficeMetadata(xlsx.templateParts([teacherRow])))));expect(uploaded.status).toBe(201);expect(uploaded.data.status).toBe('READY');
  expect((await a.send('/imports/teachers/'+uploaded.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);expect(await db.staffProfile.count()).toBe(1);
 });
 it('rejects macros, external relationships and XML entities through the actual HTTP upload',async()=>{
  const {a}=await enrolled();
  const macro=xlsx.templateParts([teacherRow]);macro['xl/vbaProject.bin']='unsupported executable payload';
  const external=xlsx.templateParts([teacherRow]);external['xl/_rels/workbook.xml.rels']=external['xl/_rels/workbook.xml.rels'].replace('Target="worksheets/sheet1.xml"','TargetMode="External" Target="https://evil.invalid/worksheet"');
  const entity=xlsx.templateParts([teacherRow]);entity['xl/workbook.xml']=entity['xl/workbook.xml'].replace('<workbook','<!DOCTYPE workbook [<!ENTITY x SYSTEM "file:///private">]><workbook');
  for(const parts of [macro,external,entity]){const result=await sendFile(a,await xlsx.zipParts(parts));expect(result.status).toBe(400);expect(result.data.code).toBe('IMPORT_STRUCTURE');expect(result.data.message).not.toContain('ClamAV');}
  expect(await db.staffProfile.count()).toBe(0);expect(await db.teacherImport.count()).toBe(0);
 });
 it('clears uploaded buffers after both successful parsing and rejected content',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);
  const service=app.get(require('../apps/api/dist/teacher-import').TeacherImportService),upload=service.upload.bind(service);let cleared=0;
  vi.spyOn(service,'upload').mockImplementation(async(req:unknown,file:any)=>{try{return await upload(req,file);}finally{expect(file.buffer.every((byte:number)=>byte===0)).toBe(true);cleared++;}});
  expect((await sendFile(a,await xlsx.zipParts(xlsx.templateParts([teacherRow])))).status).toBe(201);
  expect((await sendFile(a,Buffer.from('%PDF-private-test'),'renamed.xlsx')).status).toBe(400);
  expect(cleared).toBe(2);
 });
 it('denies all import routes to anonymous and every non-director role',async()=>{
  const anon=new Agent();await anon.prepare();const id=randomUUID();const reads=['/imports/teachers/template','/imports/teachers/current','/imports/teachers/'+id];for(const path of reads)expect((await anon.send(path)).status).toBe(401);expect((await sendFile(anon,Buffer.from('PDF'))).status).toBe(401);
  for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT']){const a=await otherRole(role);for(const path of reads)expect((await a.send(path)).status).toBe(403);expect((await sendFile(a,Buffer.from('PDF'))).status).toBe(403);for(const suffix of ['confirm','cancel'])expect((await a.send('/imports/teachers/'+id+'/'+suffix,'POST',{version:1})).status).toBe(403);}
 });
 it('applies exact Origin/CSRF before calling the XLSX worker',async()=>{
  const {a}=await enrolled();const parser=vi.spyOn(xlsx,'parseInWorker');
  expect((await sendFile(a,Buffer.from('PDF'),'file.xlsx',{'x-csrf-token':''})).status).toBe(403);expect((await sendFile(a,Buffer.from('PDF'),'file.xlsx',{origin:'https://evil.invalid'})).status).toBe(403);
  expect(parser).not.toHaveBeenCalled();expect(await db.teacherImport.count()).toBe(0);
 });
 it('rejects wrong extensions, disguised files, formulas, excessive bytes and extra multipart fields',async()=>{
  const {a}=await enrolled();const valid=await xlsx.zipParts(xlsx.templateParts([teacherRow]));expect((await sendFile(a,valid,'file.xlsm')).status).toBe(400);expect((await sendFile(a,Buffer.from('%PDF-fake'),'fake.xlsx')).status).toBe(400);
  const parts=xlsx.templateParts([teacherRow]);parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('<is>','<f>HYPERLINK("https://evil.invalid")</f><is>');expect((await sendFile(a,await xlsx.zipParts(parts))).status).toBe(400);
  expect((await sendFile(a,Buffer.alloc(5*1024*1024+1))).status).toBe(413);expect(await db.staffProfile.count()).toBe(0);
 });
 it('previews encrypted, session-owned rows without writes and commits exactly once under concurrency',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);const bytes=await xlsx.zipParts(xlsx.templateParts([teacherRow]));const uploaded=await sendFile(a,bytes);expect(uploaded.status).toBe(201);expect(uploaded.data.status).toBe('READY');expect(await db.staffProfile.count()).toBe(0);
  const job=await db.teacherImport.findUnique({where:{id:uploaded.data.id}});expect(job.encryptedPreview).not.toContain(teacherRow[1]);expect(job.encryptedPreview).not.toContain(teacherRow[4]);const preview=await a.send('/imports/teachers/'+job.id);expect(preview.data.rows[0].values[0]).toBe('00001');expect(preview.data.rows[0].values[4]).toBe('+998901234567');expect(preview.data.sourceHash).toBeUndefined();expect(preview.data.encryptedPreview).toBeUndefined();
  expect((await a.send('/imports/teachers/'+job.id+'/confirm','POST',{version:1,rows:[]})).status).toBe(400);
  const results=await Promise.all([a.send('/imports/teachers/'+job.id+'/confirm','POST',{version:1}),a.send('/imports/teachers/'+job.id+'/confirm','POST',{version:1})]);expect(results.map(r=>r.status)).toEqual([201,201]);expect(results[0].data).toEqual(results[1].data);expect(await db.staffProfile.count()).toBe(1);expect(await db.staffSubject.count()).toBe(1);expect(await db.auditEvent.count({where:{action:'TEACHER_IMPORT_COMPLETED',entityId:job.id}})).toBe(1);expect((await db.teacherImport.findUnique({where:{id:job.id}})).encryptedPreview).toBeNull();
  const duplicate=await sendFile(a,bytes);expect(duplicate.data.status).toBe('INVALID');expect((await a.send('/imports/teachers/'+duplicate.data.id+'/confirm','POST',{version:1})).status).toBe(409);
 });
 it('reports precise row errors including blanks, duplicate numbers, bad dates and absent subjects',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);const bytes=await xlsx.zipParts(xlsx.templateParts([teacherRow,['','','','','','',''],[...teacherRow.slice(0,5),'2026-02-30','ABSENT']]));const response=await sendFile(a,bytes);expect(response.status).toBe(201);expect(response.data.status).toBe('INVALID');const preview=(await a.send('/imports/teachers/'+response.data.id)).data;expect(preview.total).toBe(2);expect(preview.issues.map(i=>i.column)).toEqual(expect.arrayContaining(['xodim_raqami','ish_boshlash_sana','fan_kodlari']));expect(preview.issues.every(i=>i.row===4)).toBe(true);expect((await a.send('/imports/teachers/'+response.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.staffProfile.count()).toBe(0);
 });
 it('binds jobs to the creating session and rejects expired previews and changed references',async()=>{
  const {a}=await enrolled();const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;const uploaded=await sendFile(a,await xlsx.zipParts(xlsx.templateParts([teacherRow])));expect(uploaded.status).toBe(201);const id=uploaded.data.id;
  const raw=token(),user=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const b=new Agent();await b.prepare();b.cookies.set('maktab_session',raw);expect((await b.send('/imports/teachers/'+id)).status).toBe(404);expect((await b.send('/imports/teachers/'+id+'/confirm','POST',{version:1})).status).toBe(404);
  await a.send('/academic/subjects/'+subject.id,'PATCH',{...subjectBody,active:false,version:0});expect((await a.send('/imports/teachers/'+id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.staffProfile.count()).toBe(0);
  await migration.query('UPDATE "TeacherImport" SET "createdAt"=NOW()-INTERVAL \'1 hour\',"expiresAt"=NOW()-INTERVAL \'1 second\' WHERE "id"=$1',[id]);expect((await a.send('/imports/teachers/'+id)).status).toBe(410);expect((await a.send('/imports/teachers/'+id+'/confirm','POST',{version:1})).status).toBe(410);
 });
 it('rolls back all imported profiles/qualifications when the audit fails',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);const uploaded=await sendFile(a,await xlsx.zipParts(xlsx.templateParts([teacherRow])));expect(uploaded.status).toBe(201);await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_reject_import CHECK ("action" <> \'TEACHER_IMPORT_COMPLETED\') NOT VALID');
  try{expect((await a.send('/imports/teachers/'+uploaded.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.staffProfile.count()).toBe(0);expect(await db.staffSubject.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:uploaded.data.id}})).status).toBe('READY');}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_reject_import');}
 });
 it('bounds concurrent validations, preserves the active lock after a rejected second request, and cleans cancelled rows',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);let release!:()=>void;const realParser=xlsx.parseInWorker;vi.spyOn(xlsx,'parseInWorker').mockImplementationOnce(async(bytes:Buffer)=>{await new Promise<void>(r=>{release=r;});return realParser(bytes);});const bytes=await xlsx.zipParts(xlsx.templateParts([teacherRow]));const first=sendFile(a,bytes);for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,5));expect(release).toBeTypeOf('function');expect((await sendFile(a,bytes)).status).toBe(429);expect((await sendFile(a,bytes)).status).toBe(429);release();const result=await first;expect(result.status).toBe(201);
  expect((await a.send('/imports/teachers/'+result.data.id+'/cancel','POST',{version:1})).status).toBe(201);expect((await db.teacherImport.findUnique({where:{id:result.data.id}})).encryptedPreview).toBeNull();expect((await a.send('/imports/teachers/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(409);
 });
});
describe('teacher import reference integrity and volume boundary',()=>{
 it('rejects silently replacing a referenced subject with a new subject using the same code',async()=>{
  const {a}=await enrolled();const old=(await a.send('/academic/subjects','POST',subjectBody)).data;const uploaded=await sendFile(a,await xlsx.zipParts(xlsx.templateParts([teacherRow])));expect(uploaded.status).toBe(201);
  expect((await a.send('/academic/subjects/'+old.id,'DELETE',deletion(old))).status).toBe(200);expect((await a.send('/academic/subjects','POST',subjectBody)).status).toBe(201);
  expect((await a.send('/imports/teachers/'+uploaded.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.staffProfile.count()).toBe(0);
 });
 it('commits 5000 distinct profiles/qualifications atomically and records only counts in import audit',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);const rows=Array.from({length:5000},(_,i)=>[String(i).padStart(6,'0'),...teacherRow.slice(1,4),'+'+(998900000000n+BigInt(i)).toString(),...teacherRow.slice(5)]);const uploaded=await sendFile(a,await xlsx.zipParts(xlsx.templateParts(rows)));expect(uploaded.status).toBe(201);expect(uploaded.data.status).toBe('READY');
  const result=await a.send('/imports/teachers/'+uploaded.data.id+'/confirm','POST',{version:1});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.accepted).toBe(5000);expect(await db.staffProfile.count({where:{importId:uploaded.data.id}})).toBe(5000);expect(await db.staffSubject.count()).toBe(5000);
  const record=await db.auditEvent.findFirst({where:{entityId:uploaded.data.id,action:'TEACHER_IMPORT_COMPLETED'}});expect(Object.keys(record.after).sort()).toEqual(['accepted','status']);expect(JSON.stringify(record.after)).not.toContain(teacherRow[1]);
 });
 it('rolls back earlier teacher batches after a late database rejection and permits a clean confirmation',async()=>{
  const {a}=await enrolled();await a.send('/academic/subjects','POST',subjectBody);
  const rows=Array.from({length:1001},(_,i)=>[String(i).padStart(6,'0'),...teacherRow.slice(1,4),'+'+(998900000000n+BigInt(i)).toString(),...teacherRow.slice(5)]),uploaded=await sendFile(a,await xlsx.zipParts(xlsx.templateParts(rows)));
  expect(uploaded.status).toBe(201);expect(uploaded.data.status).toBe('READY');
  await migration.query('ALTER TABLE "StaffProfile" ADD CONSTRAINT reject_late_teacher_batch CHECK ("employeeNo"<>\'001000\') NOT VALID');
  try {
   const rejected=await a.send('/imports/teachers/'+uploaded.data.id+'/confirm','POST',{version:1});expect(rejected.status).toBe(500);expect(JSON.stringify(rejected.data)).not.toContain('reject_late_teacher_batch');
   expect(await db.staffProfile.count()).toBe(0);expect(await db.staffSubject.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:uploaded.data.id}})).status).toBe('READY');expect(await db.auditEvent.count({where:{entityId:uploaded.data.id,action:'TEACHER_IMPORT_COMPLETED'}})).toBe(0);
  }finally{await migration.query('ALTER TABLE "StaffProfile" DROP CONSTRAINT reject_late_teacher_batch');}
  expect((await a.send('/imports/teachers/'+uploaded.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1001);expect(await db.staffProfile.count()).toBe(1001);expect(await db.staffSubject.count()).toBe(1001);expect(await db.auditEvent.count({where:{entityId:uploaded.data.id,action:'TEACHER_IMPORT_COMPLETED'}})).toBe(1);
 });
 it('rejects multipart extra fields and checks TTL cleanup without deleting business history',async()=>{
  const {a}=await enrolled();const bytes=await xlsx.zipParts(xlsx.templateParts([teacherRow]));const form=new FormData();form.set('file',new Blob([bytes]),'file.xlsx');form.set('role','DIRECTOR');const response=await domainFixtureFetch(fixtures,base+'/api/imports/teachers',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf},body:form});expect(response.status).toBe(400);
  await a.send('/academic/subjects','POST',subjectBody);const uploaded=await sendFile(a,bytes);expect(uploaded.status).toBe(201);await migration.query('UPDATE "TeacherImport" SET "createdAt"=NOW()-INTERVAL \'1 hour\',"expiresAt"=NOW()-INTERVAL \'1 second\' WHERE "id"=$1',[uploaded.data.id]);await app.get(require('../apps/api/dist/teacher-import').TeacherImportService).cleanup();expect(await db.teacherImport.count({where:{id:uploaded.data.id}})).toBe(0);expect(await db.auditEvent.count({where:{entityId:uploaded.data.id}})).toBe(1);
 });
});

const studentBody={lastName:'Sinov',firstName:'O‘quvchi',middleName:'',birthDate:'2013-01-15',gender:'MALE'};
const guardianBody={lastName:'Sinov',firstName:'Vasiy',middleName:'',phone:'+998900000000'};
const guardianContact={...guardianBody,relationship:'FATHER',secondaryPhone:'',email:'',telegram:''};
const studentCreate={...studentBody,guardian:guardianContact};
const contactRow=['Sinov','Vasiy','','OTA','+998900000000','','',''];
// Simulate profiles created before contacts became required; no real student data.
async function legacyStudent(number='00001'){return fixtures.student.create({data:{schoolId:'school',...studentBody,studentNo:number,birthDate:new Date(studentBody.birthDate)}});}
async function studentClass(a:Agent,capacity=25,code='7-A',dates?:AcademicYearDates){const year=await setupYear(a,dates);expect((await a.send('/academic/years/'+year.id,'PATCH',yearUpdate(year,'ACTIVE'))).status).toBe(200);const result=await a.send('/academic/classes','POST',{...classFields,code,label:code.split('-')[1]||'A',capacity,academicYearId:year.id});expect(result.status).toBe(201);return {year,schoolClass:result.data};}
async function createStudent(a:Agent,fields:Record<string,unknown>={}){const result=await a.send('/students','POST',{...studentCreate,...fields});expect(result.status).toBe(201);return result.data;}
async function admitStudent(a:Agent,student:any,schoolClass:any,date='2026-09-01'){return a.send('/students/'+student.id+'/enroll','POST',{version:student.version,classId:schoolClass.id,startDate:date,reason:'Qabul tasdiqlandi sinov'});}
// Group/roster tests exercise group APIs, not dozens of repeated admissions.
// Seed equivalent pupils, individual confirmed contacts and enrollments in one
// fixture transaction. All DB identity, date, capacity and reference guards run.
// Student creation/admission API and audit assertions remain in their own suites.
async function seedEnrolledStudents(schoolClass:any,firstNames:string[],dates={startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')},notifications=false,cabinetAccess=false) {
 if(!firstNames.length)return [];
 const ids=firstNames.map(()=>randomUUID()),guardianIds=firstNames.map(()=>randomUUID());
 return fixtures.$transaction(async(tx:any)=>{
  const rows=await tx.student.createManyAndReturn({data:firstNames.map((firstName,i)=>({...studentBody,id:ids[i],schoolId:'school',firstName,birthDate:new Date(studentBody.birthDate),status:'ACTIVE',version:1}))});
  await tx.guardian.createMany({data:guardianIds.map(id=>({id,schoolId:'school',...guardianBody,phone:'+998'+(BigInt('0x'+id.replaceAll('-','').slice(0,12))%1000000000n).toString().padStart(9,'0')}))});
  await tx.studentGuardian.createMany({data:ids.map((studentId,i)=>({schoolId:'school',studentId,guardianId:guardianIds[i],relationship:'FATHER',primaryContact:true,notifications,cabinetAccess,confirmedById:directorId}))});
  await tx.classEnrollment.createMany({data:ids.map(studentId=>({schoolId:'school',studentId,classId:schoolClass.id,...dates}))});
  const byId=new Map(rows.map((row:any)=>[row.id,row]));return ids.map(id=>byId.get(id) as any);
 });
}
async function sendStudentFile(a:Agent,bytes:Buffer,yearId:string,name='students.xlsx',headers:Record<string,string>={},mode='CREATE'){const form=new FormData();form.set('file',new Blob([bytes]),name);const response=await domainFixtureFetch(fixtures,base+'/api/imports/students?academicYearId='+yearId+'&mode='+mode,{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...headers},body:form});return {status:response.status,data:await response.json()};}
const studentRow=['','Sinov','O‘quvchi','','2013-01-15','OGIL','7-A','2026-09-01',...contactRow];
const contactStudentRow=['00001',...studentRow.slice(1)];
describe('students: authorization, minimum personal data, admission history and guardians',()=>{
 it('denies anonymous and every non-director role on all profile, contact, history and import routes',async()=>{
  const id=randomUUID(),anonymous=new Agent();await anonymous.prepare();
  const reads=['/students','/students/summary','/students/'+id,'/students/'+id+'/similar','/students/'+id+'/enrollments','/students/'+id+'/guardians','/guardians','/guardians/'+id,'/imports/students/template','/imports/students/current','/imports/students/'+id];
  for(const path of reads)expect((await anonymous.send(path)).status).toBe(401);
  const raw=token(),teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const unauthorized=new Agent();await unauthorized.prepare();unauthorized.cookies.set('maktab_session',raw);
  try{for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT']){await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',[role,teacherId]);for(const path of reads)expect((await unauthorized.send(path)).status).toBe(403);for(const path of ['/students','/students/'+id+'/enroll','/students/'+id+'/state','/guardians','/students/'+id+'/guardians','/students/'+id+'/contact','/students/'+id+'/guardians/'+id+'/revoke','/imports/students/'+id+'/confirm','/imports/students/'+id+'/cancel'])expect((await unauthorized.send(path,'POST',{})).status).toBe(403);for(const path of ['/students/'+id,'/guardians/'+id])expect((await unauthorized.send(path,'PATCH',{})).status).toBe(403);}}
  finally{await migration.query('UPDATE "User" SET "role"=\'TEACHER\' WHERE "id"=$1',[teacherId]);}
 });
 it('rejects CSRF, overposting, invalid dates and malformed query inputs without leaking values',async()=>{
  const {a}=await enrolled();for(const extra of [{schoolId:'foreign'},{role:'DIRECTOR'},{userId:teacherId},{status:'ACTIVE'},{importId:randomUUID()},{phone:guardianBody.phone},{passport:'secret'}])expect((await a.send('/students','POST',{...studentBody,...extra})).status).toBe(400);
  for(const birthDate of ['2013-02-30','2099-01-01'])expect((await a.send('/students','POST',{...studentBody,birthDate})).status).toBe(400);
  expect((await a.send('/students','POST',studentBody,{'x-csrf-token':''})).status).toBe(403);expect((await a.send('/guardians','POST',guardianBody,{origin:'https://evil.invalid'})).status).toBe(403);
  for(const q of ['limit=0','limit=101','classId=invalid','cursor=invalid','status=OTHER','extra=forbidden'])expect((await a.send('/students?'+q)).status).toBe(400);
  expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);
 });
 it('creates a READY profile without an account and keeps birth dates and contacts out of lists/audit',async()=>{
  const {a}=await enrolled(),users=await db.user.count();const row=await createStudent(a);expect(row.status).toBe('READY');expect(row.studentNo).toBe('stud0001');expect(await db.user.count()).toBe(users);
  const list=(await a.send('/students')).data;expect(list.items[0].birthDate).toBeUndefined();expect(list.items[0].userId).toBeUndefined();expect((await a.send('/students/'+row.id)).data.birthDate.slice(0,10)).toBe(studentBody.birthDate);
  const guardian=(await a.send('/students/'+row.id+'/guardians')).data.items[0].guardian;expect((await a.send('/guardians')).data.items[0].phone).toBeUndefined();expect((await a.send('/guardians/'+guardian.id)).data.phone).toContain('••');
  const audits=await db.auditEvent.findMany({where:{entityId:{in:[row.id,guardian.id]}},select:{before:true,after:true,reason:true}});expect(JSON.stringify(audits)).not.toContain(studentBody.birthDate);expect(JSON.stringify(audits)).not.toContain(guardianBody.phone);
  expect((await a.send('/students','POST',studentCreate)).data.studentNo).toBe('stud0002');expect(await db.student.count()).toBe(2);
 });
 it('warns on matching names and birth dates without merging profiles or returning birth dates',async()=>{
  const {a}=await enrolled(),first=await createStudent(a),second=await createStudent(a);const result=(await a.send('/students/'+first.id+'/similar')).data;expect(result.items.map((row:any)=>row.id)).toEqual([second.id]);expect(result.items[0].birthDate).toBeUndefined();expect(await db.student.count()).toBe(2);
  const noDate=(await a.send('/students','POST',{...studentCreate,birthDate:null})).data;expect((await a.send('/students/'+noDate.id+'/similar')).data.items).toEqual([]);
 });
 it('requires birth dates and validates school/calendar/date before admitting',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);const row=(await a.send('/students','POST',{...studentCreate,birthDate:null})).data;
  expect((await admitStudent(a,row,schoolClass)).data.code).toBe('STUDENT_BIRTH');let updated=(await a.send('/students/'+row.id,'PATCH',{...studentBody,version:row.version})).data;
  for(const startDate of ['2026-08-31','2027-06-01','2099-01-01'])expect((await admitStudent(a,updated,schoolClass,startDate)).status).toBe(400);
  const result=await admitStudent(a,updated,schoolClass);expect(result.status).toBe(201);expect(result.data.student.status).toBe('ACTIVE');expect(result.data.enrollment.endDate.slice(0,10)).toBe('2027-06-01');
  const summary=(await a.send('/students/summary')).data;expect(summary.total).toBe(1);expect(summary.boys).toBe(1);expect(summary.occupancy[1].students).toBe(1);
  expect((await a.send('/students?classId='+schoolClass.id)).data.total).toBe(1);expect((await a.send('/students/'+row.id+'/enrollments')).data.items).toHaveLength(1);
 });
 it('preserves half-open class history on transfer, rejects stale/repeated admissions, and counts unknown gender honestly',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a);let row=await createStudent(a);row=(await admitStudent(a,row,schoolClass)).data.student;
  const target=(await a.send('/academic/classes','POST',{...classFields,code:'7-B',label:'B',academicYearId:year.id})).data;
  const moved=await admitStudent(a,row,target,'2026-10-01');expect(moved.status).toBe(201);const history=(await a.send('/students/'+row.id+'/enrollments')).data.items;expect(history).toHaveLength(2);expect(history.find((r:any)=>r.schoolClass.id===schoolClass.id).endDate.slice(0,10)).toBe('2026-10-01');
  expect((await admitStudent(a,row,target,'2026-10-02')).status).toBe(409);expect((await admitStudent(a,moved.data.student,target,'2026-10-02')).status).toBe(400);
  expect((await a.send('/students?classId='+schoolClass.id)).data.total).toBe(0);expect((await a.send('/students?classId='+target.id)).data.total).toBe(1);
  const changed=await a.send('/students/'+row.id,'PATCH',{...studentBody,gender:'UNKNOWN',version:moved.data.student.version});expect(changed.status).toBe(200);const summary=(await a.send('/students/summary')).data;expect(summary.unknown).toBe(1);expect(summary.boys+summary.girls).toBe(0);
 });
 it('serializes last-seat admissions, prevents shrinking and preserves history when archiving',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,1);const one=await createStudent(a),two=await createStudent(a);
  const results=await Promise.all([admitStudent(a,one,schoolClass),admitStudent(a,two,schoolClass)]);
  expect(results.map(r=>r.status).sort()).toEqual([201,409]);expect(await db.classEnrollment.count()).toBe(1);
  // The legacy API keeps its contract; the managed API supports audited archiving.
  expect((await a.send('/academic/classes/'+schoolClass.id,'PATCH',{...classUpdate(schoolClass),active:false})).data.code).toBe('CLASS_IN_USE');
  await fixtures.schoolClass.update({where:{id:schoolClass.id},data:{capacity:3}});
  const waiting=results[0].status===201?two:one;expect((await admitStudent(a,waiting,schoolClass)).status).toBe(201);
  // A positive capacity below the actual roster is rejected by both API and database.
  const body={grade:schoolClass.grade,shift:schoolClass.shift,capacity:3,language:'UZ',mainRoomId:null,homeroomTeacherId:null,active:true,version:schoolClass.version};
  expect((await a.send('/academic/classes/'+schoolClass.id+'/managed','PATCH',{...body,capacity:1})).data.code).toBe('CLASS_IN_USE');
  await expect(db.schoolClass.update({where:{id:schoolClass.id},data:{capacity:1}})).rejects.toBeDefined();
  const history=await db.classEnrollment.findMany({where:{classId:schoolClass.id},orderBy:{id:'asc'}});expect(history).toHaveLength(2);
  const archived=await a.send('/academic/classes/'+schoolClass.id+'/managed','PATCH',{...body,active:false});
  expect(archived.status).toBe(200);expect(archived.data.active).toBe(false);
  expect(await db.classEnrollment.findMany({where:{classId:schoolClass.id},orderBy:{id:'asc'}})).toEqual(history);
  expect(await db.student.count({where:{id:{in:[one.id,two.id]},status:'ACTIVE'}})).toBe(2);
  const event=await db.auditEvent.findFirst({where:{entityId:schoolClass.id,action:'CLASS_UPDATED'},orderBy:{sequence:'desc'}});
  expect(event.before.active).toBe(true);expect(event.after.active).toBe(false);
  // There is still a spare seat: rejection must be caused by the archived state.
  const third=await createStudent(a);const denied=await admitStudent(a,third,schoolClass);
  expect(denied.status).toBe(400);expect(denied.data.code).toBe('STUDENT_CLASS');expect(await db.classEnrollment.count()).toBe(2);
 });
 it('enforces exclusion, minimum DB privileges, birth consistency and calendar history below the API',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a);let row=await createStudent(a);row=(await admitStudent(a,row,schoolClass)).data.student;
  const second=(await a.send('/academic/classes','POST',{...classFields,code:'7-B',label:'B',academicYearId:year.id})).data;
  await expect(db.classEnrollment.create({data:{schoolId:'school',studentId:row.id,classId:second.id,startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}})).rejects.toBeDefined();
  for(const sql of ['DELETE FROM "Student"','TRUNCATE "Student"','DELETE FROM "ClassEnrollment"','UPDATE "Student" SET "userId"=NULL','UPDATE "ClassEnrollment" SET "studentId"=\''+row.id+'\'','UPDATE "StudentGuardian" SET "financialAccess"=true'])await expect(db.$executeRawUnsafe(sql)).rejects.toBeDefined();
  expect((await a.send('/students/'+row.id,'PATCH',{...studentBody,birthDate:null,version:row.version})).status).toBe(400);await expect(db.student.update({where:{id:row.id},data:{birthDate:null}})).rejects.toBeDefined();
  expect((await a.send('/academic/years/'+year.id,'PATCH',{...yearUpdate({...year,version:1},'ACTIVE'),endDate:'2027-05-30'})).data.code).toBe('YEAR_ENROLLMENTS');
 });
 it('withdraws and restores without deleting history; same-day cancellation records an empty interval',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);let row=await createStudent(a);row=(await admitStudent(a,row,schoolClass)).data.student;
  const result=await a.send('/students/'+row.id+'/state','POST',{status:'WITHDRAWN',date:'2026-09-01',reason:'Qabul shu kuni bekor qilindi',version:row.version});expect(result.status).toBe(201);expect((await db.classEnrollment.findFirst({where:{studentId:row.id}})).endDate.toISOString().slice(0,10)).toBe('2026-09-01');expect((await a.send('/students/summary')).data.total).toBe(0);
  expect((await admitStudent(a,result.data,schoolClass,'2026-10-01')).status).toBe(400);
  const restored=(await a.send('/students/'+row.id+'/state','POST',{status:'READY',date:'2026-10-01',reason:'Qayta qabul uchun tiklandi',version:result.data.version})).data;expect((await admitStudent(a,restored,schoolClass,'2026-10-01')).status).toBe(201);expect(await db.classEnrollment.count({where:{studentId:row.id}})).toBe(2);
 });
 it('keeps school scope in service lookups and rejects unknown object references under the one-school constraint',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),row=await createStudent(a),guardian=(await a.send('/students/'+row.id+'/guardians')).data.items[0].guardian;
  const service=app.get(require('../apps/api/dist/students').StudentService);
  await expect(service.get(db,'other-school',row.id)).rejects.toMatchObject({status:404});await expect(service.guardian(db,'other-school',guardian.id)).rejects.toMatchObject({status:404});await expect(service.classFor(db,'other-school',schoolClass.id,'2026-09-01')).rejects.toBeDefined();
  const unknown=randomUUID();for(const path of ['/students/'+unknown,'/students/'+unknown+'/enrollments','/students/'+unknown+'/guardians','/guardians/'+unknown])expect((await a.send(path)).status).toBe(404);
  expect((await a.send('/students/'+row.id+'/guardians','POST',{version:0,guardianId:unknown,relationship:'MOTHER',primaryContact:false,financialAccess:false,notifications:false,reason:'Unknown reference must fail'})).status).toBe(404);expect((await a.send('/students')).data.total).toBe(1);
 });
 it('confirms shared guardians explicitly, blocks duplicate/primary links and preserves revoked history',async()=>{
  const {a}=await enrolled(),first=await legacyStudent('00001'),second=await legacyStudent('00002');const guardian=(await a.send('/guardians','POST',guardianBody)).data,parentAccounts=await db.user.count({where:{role:'PARENT'}});
  const linkBody={guardianId:guardian.id,relationship:'MOTHER',primaryContact:true,financialAccess:false,notifications:false,reason:'Vasiylik hujjati tasdiqlandi'};
  const linked=await a.send('/students/'+first.id+'/guardians','POST',{...linkBody,version:0});expect(linked.status).toBe(201);expect((await a.send('/students/'+second.id+'/guardians','POST',{...linkBody,version:0})).status).toBe(201);expect(await db.user.count({where:{role:'PARENT'}})).toBe(parentAccounts);
  expect((await a.send('/students/'+first.id+'/guardians','POST',{...linkBody,version:1})).status).toBe(409);const links=(await a.send('/students/'+first.id+'/guardians')).data.items;expect(links[0].financialAccess).toBe(false);expect(links[0].guardian.phone).toContain('••');expect(links[0].confirmedById).toBeUndefined();
  const other=(await a.send('/guardians','POST',{...guardianBody,firstName:'Ikkinchi vasiy',phone:'+998900000001'})).data;expect((await a.send('/students/'+first.id+'/guardians','POST',{...linkBody,guardianId:other.id,version:1})).status).toBe(409);expect(await db.studentGuardian.count()).toBe(2);
  expect((await a.send('/guardians/'+guardian.id,'PATCH',{...guardianBody,active:false,version:0})).status).toBe(409);
  expect((await a.send('/students/'+second.id+'/guardians/'+linked.data.id+'/revoke','POST',{version:1,reason:'Wrong student link must fail'})).status).toBe(404);
  expect((await a.send('/students/'+first.id+'/guardians/'+linked.data.id+'/revoke','POST',{version:1,reason:'Vasiylik huquqi tugatildi'})).status).toBe(201);expect((await a.send('/students/'+first.id+'/guardians')).data.items[0].validTo).toBeTruthy();expect(await db.studentGuardian.count()).toBe(2);
 });
 it('rolls back profile, enrollment and guardian changes if required audit fails',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),row=await createStudent(a);await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT student_reject_audit CHECK ("action" NOT IN (\'STUDENT_ENROLLED\',\'GUARDIAN_CREATED\',\'STUDENT_UPDATED\')) NOT VALID');
  try{expect((await admitStudent(a,row,schoolClass)).status).toBe(500);expect(await db.classEnrollment.count()).toBe(0);expect((await db.student.findUnique({where:{id:row.id}})).status).toBe('READY');expect((await a.send('/guardians','POST',{...guardianBody,phone:'+998900000001'})).status).toBe(500);expect(await db.guardian.count()).toBe(1);expect((await a.send('/students/'+row.id,'PATCH',{...studentBody,firstName:'Rollback',version:row.version})).status).toBe(500);expect((await db.student.findUnique({where:{id:row.id}})).firstName).toBe(studentBody.firstName);}
  finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT student_reject_audit');}
 });
 it('paginates 200 cards in eight pages and searches across the full authorized list',async()=>{
  const {a}=await enrolled();await fixtures.student.createMany({data:Array.from({length:200},(_,i)=>({studentNo:String(i).padStart(5,'0'),lastName:'Sinov',firstName:'O‘quvchi_'+i,schoolId:'school'}))});let cursor='',seen=new Set<string>(),pages=0;do{const result=(await a.send('/students?limit=25'+(cursor?'&cursor='+cursor:''))).data;expect(result.total).toBe(200);expect(result.items).toHaveLength(25);result.items.forEach((r:any)=>seen.add(r.id));cursor=result.nextCursor;pages++;}while(cursor);expect(pages).toBe(8);expect(seen.size).toBe(200);expect((await a.send('/students?q=00199')).data.total).toBe(1);
 });
});
describe('student XLSX import: same strict worker, encrypted preview and atomic admission',()=>{
 it('rechecks revoked authority after bounded field preparation and clears its cache',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),uploaded=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id);
  const academic=app.get(require('../apps/api/dist/academic').AcademicService),service=app.get(require('../apps/api/dist/student-import').StudentImportService),real=academic.write.bind(academic);
  vi.spyOn(academic,'write').mockImplementationOnce(async(req:any,work:any)=>{expect(service.preparations.size).toBe(1);await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE "id"=$1',[directorId]);return real(req,work);});
  expect((await a.send('/imports/students/'+uploaded.data.id+'/confirm','POST',{version:1})).status).toBe(403);
  expect(await db.student.count()).toBe(0);
  expect(service.preparations.size).toBe(0);
  expect((await db.studentImport.findUnique({where:{id:uploaded.data.id}})).status).toBe('READY');
  // The job belongs to this session. Refresh the synthetic session version
  // only after checking the stale request was rejected and nothing was saved.
  const actor=await db.user.findUniqueOrThrow({where:{id:directorId}});
  await db.session.update({where:{tokenHash:digest(a.cookies.get('maktab_session'))},data:{securityVersion:actor.securityVersion}});
  expect((await a.send('/imports/students/'+uploaded.data.id+'/confirm','POST',{version:1})).status).toBe(201);
 });
 it('binds prepared checks to the exact encrypted envelope and releases them after rejection',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),uploaded=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id),job=await db.studentImport.findUnique({where:{id:uploaded.data.id}});
  const academic=app.get(require('../apps/api/dist/academic').AcademicService),service=app.get(require('../apps/api/dist/student-import').StudentImportService),real=academic.write.bind(academic);
  vi.spyOn(academic,'write').mockImplementationOnce(async(req:any,work:any)=>{await migration.query('UPDATE "StudentImport" SET "encryptedPreview"=$1 WHERE "id"=$2',[job.encryptedPreview+'changed',job.id]);return real(req,work);});
  try{expect((await a.send('/imports/students/'+job.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect(service.preparations.size).toBe(0);}finally{await migration.query('UPDATE "StudentImport" SET "encryptedPreview"=$1 WHERE "id"=$2',[job.encryptedPreview,job.id]);}
  expect((await a.send('/imports/students/'+job.id+'/confirm','POST',{version:1})).status).toBe(201);expect(service.preparations.size).toBe(0);
 });
 it('handles 5000 new READY cards and 200 admissions with atomic confirmation',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a,250);const rows=Array.from({length:5000},(_,i)=>['','Sinov','Hajm_'+i,'','2013-01-15',i%2?'QIZ':'OGIL',i<200?'7-A':'',i<200?'2026-09-01':'',...contactRow]);const uploaded=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id);expect(uploaded.status,JSON.stringify(uploaded.data)).toBe(201);expect(uploaded.data.status).toBe('READY');const started=performance.now(),saved=await a.send('/imports/students/'+uploaded.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);console.info('5000-pupil confirmation request: '+Math.round(performance.now()-started)+' ms');expect(saved.data.accepted).toBe(5000);expect(await db.student.count()).toBe(5000);expect(await db.classEnrollment.count()).toBe(200);expect(await db.guardian.count()).toBe(1);expect(await db.studentGuardian.count()).toBe(5000);
 },60_000);
 it('previews and confirms Office-saved students with class membership, minimum audit and idempotency',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);const bytes=await xlsx.zipParts(withFilterMetadata(withOfficeMetadata(xlsx.templateParts([studentRow],'students')),'P'));const before=await db.user.count();const result=await sendStudentFile(a,bytes,year.id);expect(result.status).toBe(201);expect(result.data.status).toBe('READY');expect(await db.student.count()).toBe(0);
  const job=await db.studentImport.findUnique({where:{id:result.data.id}});expect(job.encryptedPreview).not.toContain(studentRow[4]);expect(job.encryptedPreview).not.toContain(studentRow[1]);const preview=await a.send('/imports/students/'+job.id);expect(preview.data.rows[0].values).toEqual(studentRow.slice(0,8));
  const confirmations=await Promise.all([a.send('/imports/students/'+job.id+'/confirm','POST',{version:1}),a.send('/imports/students/'+job.id+'/confirm','POST',{version:1})]);expect(confirmations.every(r=>r.status===201&&r.data.accepted===1)).toBe(true);expect(await db.student.count()).toBe(1);expect(await db.classEnrollment.count()).toBe(1);expect(await db.user.count()).toBe(before);expect((await db.studentImport.findUnique({where:{id:job.id}})).encryptedPreview).toBeNull();expect((await a.send('/imports/students/'+job.id)).data.rows).toEqual([]);
  expect((await a.send('/imports/students/'+job.id)).data.academicYear.name).toBe(year.name);
  const record=await db.auditEvent.findFirst({where:{entityId:job.id,action:'STUDENT_IMPORT_COMPLETED'}});expect(Object.keys(record.after).sort()).toEqual(['accepted','mode','status','unchanged']);
 });
 it('allows account-free READY profiles and preserves unknown gender and automatic numbers and empty Malumotlar messages',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);const rows=[['','Sinov','Tayyor','','','','','',...contactRow]];expect((await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([],'students')),year.id)).data.code).toBe('IMPORT_EMPTY');const result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id);expect(result.data.status).toBe('READY');expect((await a.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(201);const row=await db.student.findFirst();expect(row.studentNo).toBe('stud0001');expect(row.status).toBe('READY');expect(row.gender).toBe('UNKNOWN');expect(await db.classEnrollment.count()).toBe(0);
 });
 it('rejects malformed dates, unknown gender, class/year mismatch, duplicate numbers and excess capacity before save',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a,1);const rows=[studentRow,[...studentRow],['','Sinov','Noto‘g‘ri','','2013-02-30','OTHER','9-X','2099-01-01',...contactRow]];let result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id);expect(result.data.status).toBe('INVALID');expect((await a.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow,['','Sinov','Ikkinchi',...studentRow.slice(3)]],'students')),year.id);expect(result.data.status).toBe('INVALID');const preview=(await a.send('/imports/students/'+result.data.id)).data;expect(preview.issues.every((i:any)=>i.column==='sinf_kodi')).toBe(true);expect(await db.student.count()).toBe(0);
 });
 it('rechecks class capacity after preview without partial writes',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,1);const result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id);expect(result.data.status).toBe('READY');const another=await createStudent(a);expect((await admitStudent(a,another,schoolClass)).status).toBe(201);expect((await a.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.student.count()).toBe(1);expect(await db.classEnrollment.count()).toBe(1);
 });
 it('invalidates a preview when the academic calendar changes before confirmation',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);const result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id);expect(result.data.status).toBe('READY');expect((await a.send('/academic/years/'+year.id,'PATCH',{...yearUpdate({...year,version:1},'ACTIVE'),startDate:'2026-09-02'})).status).toBe(200);expect((await a.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.student.count()).toBe(0);expect(await db.classEnrollment.count()).toBe(0);
 });
 it('denies foreign sessions, preserves TTL rules and forbids preview/confirm overposting',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id);const raw=token(),user=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);expect((await other.send('/imports/students/'+result.data.id)).status).toBe(404);expect((await other.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(404);expect((await a.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1,rows:[studentRow],role:'DIRECTOR'})).status).toBe(400);await migration.query('UPDATE "StudentImport" SET "expiresAt"=NOW()-INTERVAL \'1 second\' WHERE "id"=$1',[result.data.id]);expect((await a.send('/imports/students/'+result.data.id)).status).toBe(410);await app.get(require('../apps/api/dist/student-import').StudentImportService).cleanup();expect(await db.studentImport.count()).toBe(0);
 });
 it('rejects teacher templates, formulas, macros and XML entities through the real student upload',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);const variants=[xlsx.templateParts([teacherRow]),xlsx.templateParts([studentRow],'students'),xlsx.templateParts([studentRow],'students'),xlsx.templateParts([studentRow],'students')];variants[1]['xl/vbaProject.bin']='executable';variants[2]['xl/worksheets/sheet2.xml']=variants[2]['xl/worksheets/sheet2.xml'].replace('<sheetData>','<sheetData><f>HYPERLINK("https://evil.invalid")</f>');variants[3]['xl/workbook.xml']='<!DOCTYPE workbook [<!ENTITY x SYSTEM "file:///private">]>'+variants[3]['xl/workbook.xml'];for(const parts of variants)expect((await sendStudentFile(a,await xlsx.zipParts(parts),year.id)).data.code).toBe('IMPORT_STRUCTURE');expect(await db.student.count()).toBe(0);expect(await db.studentImport.count()).toBe(0);
 });
 it('shares parser concurrency limits with teacher imports and clears upload buffers on both outcomes',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);let release!:()=>void;const real=xlsx.parseInWorker;vi.spyOn(xlsx,'parseInWorker').mockImplementationOnce(async(bytes:Buffer,kind:string)=>{await new Promise<void>(r=>{release=r;});return real(bytes,kind);});const bytes=await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),first=sendStudentFile(a,bytes,year.id);for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,5));expect(release).toBeTypeOf('function');expect((await sendFile(a,await xlsx.zipParts(xlsx.templateParts([teacherRow])))).status).toBe(429);release();expect((await first).status).toBe(201);
  const service=app.get(require('../apps/api/dist/student-import').StudentImportService),session=await db.session.findFirst({where:{userId:directorId}}),user=await db.user.findUnique({where:{id:directorId}}),req={actor:{id:user.id,name:user.name,role:user.role,schoolId:user.schoolId,securityVersion:user.securityVersion},sessionId:session.id};const safe=await xlsx.zipParts(xlsx.templateParts([['',...studentRow.slice(1)]],'students'));await service.upload(req,{originalname:'students.xlsx',size:safe.length,buffer:safe},year.id);expect(safe.every(b=>b===0)).toBe(true);const bad=Buffer.from('not xlsx');await expect(service.upload(req,{originalname:'students.xlsx',size:bad.length,buffer:bad},year.id)).rejects.toBeDefined();expect(bad.every(b=>b===0)).toBe(true);
 });
 it('rolls back an entire import if its completion audit fails',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id);await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT student_import_audit_reject CHECK ("action"<>\'STUDENT_IMPORT_COMPLETED\') NOT VALID');try{expect((await a.send('/imports/students/'+result.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.student.count()).toBe(0);expect(await db.classEnrollment.count()).toBe(0);expect((await db.studentImport.findUnique({where:{id:result.data.id}})).status).toBe('READY');}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT student_import_audit_reject');}
 });
});

describe('single guardian contacts and safe student backfill',()=>{
 it('creates pupil and one contact atomically, requires only key contact fields, and exposes contacts only in the card',async()=>{
  const {a}=await enrolled(),users=await db.user.count();
  const guardian={...guardianContact,secondaryPhone:'+998900000001',email:'synthetic.guardian@example.com',telegram:'@synthetic_guardian'};
  const result=await a.send('/students','POST',{...studentCreate,guardian});expect(result.status).toBe(201);
  const links=(await a.send('/students/'+result.data.id+'/guardians')).data;
  expect(links.activeCount).toBe(1);expect(links.items[0].guardian).toMatchObject({...guardianBody,phone:expect.stringContaining('••')});
  expect(links.items[0].guardian).toMatchObject({email:guardian.email,secondaryPhone:expect.stringContaining('••'),telegram:guardian.telegram});
  expect(links.items[0]).toMatchObject({relationship:'FATHER',primaryContact:true,financialAccess:false,notifications:false});
  expect(await db.user.count()).toBe(users);
  for(const path of ['/students','/students/'+result.data.id,'/students/summary','/guardians']){
   const response=JSON.stringify((await a.send(path)).data);for(const value of [guardian.phone,guardian.secondaryPhone,guardian.email,guardian.telegram])expect(response).not.toContain(value);
  }
  const audit=await db.auditEvent.findFirst({where:{entityId:result.data.id,action:'STUDENT_CREATED'}});expect(JSON.stringify(audit.after)).not.toContain(guardian.email);
  expect((await a.send('/students','POST',{...studentCreate,guardian:{lastName:'Sinov',firstName:'Ixtiyoriy',phone:guardian.phone,relationship:'MOTHER'}})).status).toBe(201);
  expect(await db.guardian.count()).toBe(1);
 });
 it('rejects absent/invalid contacts, nested rights injection and unsafe addresses without writes or value leaks',async()=>{
  const {a}=await enrolled();expect((await a.send('/students','POST',studentBody)).status).toBe(400);
  for(const guardian of [null,[],{...guardianContact,phone:''},{...guardianContact,phone:'not-a-phone'},
   {...guardianContact,phone:'x'.repeat(30)},{...guardianContact,relationship:'OTHER'},
   {...guardianContact,email:'invalid-address'},{...guardianContact,secondaryPhone:'not-a-phone'},
   {...guardianContact,telegram:'javascript:alert(1)'},{...guardianContact,telegram:'https://evil.invalid'},
   {...guardianContact,financialAccess:true},{...guardianContact,notifications:true},{...guardianContact,userId:teacherId},
   {...guardianContact,confirmedById:directorId},{...guardianContact,schoolId:'foreign'}]){
    const result=await a.send('/students','POST',{...studentCreate,guardian});expect(result.status).toBe(400);expect(JSON.stringify(result.data)).not.toContain(guardianContact.phone);
  }
  expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);
 });
 it('adds the missing contact to a legacy pupil in one versioned write and guards scope, CSRF and single-contact concurrency',async()=>{
  const {a}=await enrolled(),row=await legacyStudent(),body={guardian:guardianContact,version:row.version,reason:'Sun’iy kontakt tasdiqlash'};
  expect((await a.send('/students/'+row.id+'/contact','POST',body,{'x-csrf-token':''})).status).toBe(403);
  expect((await a.send('/students/'+randomUUID()+'/contact','POST',body)).status).toBe(404);
  expect((await a.send('/students/'+row.id+'/contact','POST',{...body,guardian:{...guardianContact,financialAccess:true}})).status).toBe(400);
  const result=await Promise.all([a.send('/students/'+row.id+'/contact','POST',body),a.send('/students/'+row.id+'/contact','POST',body)]);
  expect(result.map(r=>r.status).sort()).toEqual([201,409]);expect(await db.guardian.count()).toBe(1);expect(await db.studentGuardian.count()).toBe(1);
  expect((await a.send('/students/'+row.id+'/contact','POST',{...body,version:1})).data.code).toBe('GUARDIAN_LINK');
  const other=(await a.send('/guardians','POST',{...guardianBody,firstName:'Ikkinchi',phone:'+998900000001'})).data;
  const secondary={schoolId:'school',studentId:row.id,guardianId:other.id,relationship:'FATHER',primaryContact:false,financialAccess:false,notifications:false,confirmedById:directorId};
  // Legacy backfill still creates only one contact. Managed cards may add a
  // second contact; the database retains one primary and a maximum of two.
  await expect(db.studentGuardian.create({data:{...secondary,primaryContact:true}})).rejects.toBeDefined();
  await expect(db.studentGuardian.create({data:{...secondary,confirmedById:teacherId}})).rejects.toBeDefined();
  expect(await db.studentGuardian.create({data:secondary})).toMatchObject({primaryContact:false,financialAccess:false,notifications:false});
  const third=(await a.send('/guardians','POST',{...guardianBody,firstName:'Uchinchi',phone:'+998900000002'})).data;
  await expect(db.studentGuardian.create({data:{...secondary,guardianId:third.id}})).rejects.toBeDefined();
  expect(await db.studentGuardian.count({where:{studentId:row.id,validTo:null}})).toBe(2);
  expect(await db.studentGuardian.count({where:{studentId:row.id,validTo:null,primaryContact:true}})).toBe(1);
  expect((await a.send('/students/'+row.id+'/guardians','POST',{guardianId:other.id,relationship:'MOTHER',primaryContact:false,financialAccess:false,notifications:false,version:1,reason:'Ikkinchi kontakt kiritish sinovi'})).status).toBe(409);
 });
 it('updates optional contact fields safely, checks guardian version and leaves contact values out of audit',async()=>{
  const {a}=await enrolled(),row=await createStudent(a),link=(await a.send('/students/'+row.id+'/guardians')).data.items[0],id=link.guardian.id;
  const body={...guardianBody,secondaryPhone:'+998900000001',email:'edit.contact@example.com',telegram:'@synthetic_edit',active:true,version:0};
  expect((await a.send('/guardians/'+id,'PATCH',body)).status).toBe(200);expect((await a.send('/guardians/'+id,'PATCH',body)).status).toBe(409);expect((await a.send('/guardians/'+id,'PATCH',{...body,phone:'',version:1})).status).toBe(400);
  expect((await a.send('/students/'+row.id+'/guardians')).data.items[0].guardian.email).toBe(body.email);
  const record=await db.auditEvent.findFirst({where:{entityId:id,action:'GUARDIAN_UPDATED'},orderBy:{sequence:'desc'}});
  expect(record.after.changedFields).toEqual(expect.arrayContaining(['secondaryPhone','email','telegram']));
  for(const value of [body.phone,body.secondaryPhone,body.email,body.telegram])expect(JSON.stringify(record.after)).not.toContain(value);
 });
 it('rolls back both pupil and contact when the create audit fails',async()=>{
  const {a}=await enrolled();await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT guardian_create_atomic CHECK ("action"<>\'STUDENT_CREATED\') NOT VALID');
  try{expect((await a.send('/students','POST',studentCreate)).status).toBe(500);expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect(await db.studentGuardian.count()).toBe(0);}
  finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT guardian_create_atomic');}
 });
 it('fills existing pupils without duplicates or touching profile/class history, with idempotent confirmation and reupload',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a);let pupil=await legacyStudent();pupil=(await admitStudent(a,pupil,schoolClass)).data.student;
  const before=await db.classEnrollment.findMany(),users=await db.user.count();
  const bytes=await xlsx.zipParts(xlsx.templateParts([contactStudentRow],'students'));
  const job=await sendStudentFile(a,bytes,year.id,'contacts.xlsx',{},'CONTACTS');expect(job.data.status).toBe('READY');expect(job.data.mode).toBe('CONTACTS');
  const preview=(await a.send('/imports/students/'+job.data.id)).data;expect(preview.rows[0].values).toHaveLength(8);expect(preview.rows[0].hasGuardian).toBe(true);expect(JSON.stringify(preview)).not.toContain(guardianBody.phone);
  const saved=await Promise.all([a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1}),a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})]);
  expect(saved[0].data).toEqual(saved[1].data);expect(saved[0].data).toMatchObject({accepted:1,unchanged:0,mode:'CONTACTS'});
  expect(await db.student.count()).toBe(1);expect(await db.guardian.count()).toBe(1);expect(await db.studentGuardian.count()).toBe(1);
  expect(await db.classEnrollment.findMany()).toEqual(before);expect(await db.user.count()).toBe(users);
  const again=await sendStudentFile(a,bytes,year.id,'contacts.xlsx',{},'CONTACTS');expect(again.data.status).toBe('READY');
  expect((await a.send('/imports/students/'+again.data.id+'/confirm','POST',{version:1})).data).toMatchObject({accepted:0,unchanged:1});
  expect(await db.guardian.count()).toBe(1);expect(await db.studentGuardian.count()).toBe(1);
 });
 it('does not overwrite another pupil identity, unknown numbers or existing contacts; one invalid row prevents all writes',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);await legacyStudent();const second=await legacyStudent('00002');expect((await a.send('/students/'+second.id+'/contact','POST',{version:0,guardian:guardianContact,reason:'Sun’iy mavjud kontakt'})).status).toBe(201);
  for(const rows of [
   [[...contactStudentRow.slice(0,2),'Boshqa',...contactStudentRow.slice(3)]],
   [['ABSENT',...contactStudentRow.slice(1)]],
   [contactStudentRow,['00002',...contactStudentRow.slice(1,8),'Boshqa',...contactStudentRow.slice(9)]],
   [contactStudentRow,[...contactStudentRow]],
  ]){
   const job=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id,'contacts.xlsx',{},'CONTACTS');expect(job.data.status).toBe('INVALID');expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  }
  expect(await db.student.count()).toBe(2);expect(await db.guardian.count()).toBe(1);expect(await db.studentGuardian.count()).toBe(1);
 });
 it('rejects stale backfill previews after contact assignment or pupil/guardian edits',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),pupil=await legacyStudent(),bytes=await xlsx.zipParts(xlsx.templateParts([contactStudentRow],'students'));
  const job=await sendStudentFile(a,bytes,year.id,'contacts.xlsx',{},'CONTACTS');expect(job.data.status).toBe('READY');
  expect((await a.send('/students/'+pupil.id+'/contact','POST',{version:0,guardian:guardianContact,reason:'Sun’iy parallel to‘ldirish'})).status).toBe(201);
  expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.guardian.count()).toBe(1);
  const next=await sendStudentFile(a,bytes,year.id,'contacts.xlsx',{},'CONTACTS');expect(next.data.status).toBe('READY');
  const guardian=(await a.send('/students/'+pupil.id+'/guardians')).data.items[0].guardian;
  expect((await a.send('/guardians/'+guardian.id,'PATCH',{...guardianBody,phone:'+998900000001',active:true,version:guardian.version})).status).toBe(200);
  expect((await a.send('/imports/students/'+next.data.id+'/confirm','POST',{version:1})).status).toBe(409);
 });
 it('rolls back every backfilled contact and pupil version if import audit fails',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);const pupil=await legacyStudent();await legacyStudent('00002');
  const rows=[contactStudentRow,['00002',...contactStudentRow.slice(1)]],job=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id,'contacts.xlsx',{},'CONTACTS');expect(job.data.status).toBe('READY');
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT contact_import_atomic CHECK ("action"<>\'STUDENT_IMPORT_COMPLETED\') NOT VALID');
  try{expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.guardian.count()).toBe(0);expect(await db.studentGuardian.count()).toBe(0);expect((await db.student.findUnique({where:{id:pupil.id}})).version).toBe(0);expect((await db.studentImport.findUnique({where:{id:job.data.id}})).status).toBe('READY');}
  finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT contact_import_atomic');}
 });
 it('validates all contact columns and keeps formulas forbidden in the extended student worksheet',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);const invalid=[...studentRow];invalid[11]='OTHER';invalid[12]='0123';invalid[13]='invalid';invalid[14]='invalid';invalid[15]='https://evil.invalid';
  const job=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([invalid],'students')),year.id);expect(job.data.status).toBe('INVALID');const preview=(await a.send('/imports/students/'+job.data.id)).data;
  expect(preview.issues.map(i=>i.column)).toEqual(expect.arrayContaining(['vasiy_qarindoshligi','vasiy_telefon','vasiy_qoshimcha_telefon','vasiy_email','vasiy_telegram']));
  const parts=xlsx.templateParts([studentRow],'students');parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('<c r="P2"','<f>HYPERLINK("https://evil.invalid/")</f><c r="P2"');
  expect((await sendStudentFile(a,await xlsx.zipParts(parts),year.id)).data.code).toBe('IMPORT_STRUCTURE');expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);
 });
 it('sorts whole classes numerically across pages, then internal numbers, with unassigned profiles last',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),codes=['11-B','2-B','1-B','10-B','1-A'];
  for(const code of codes){const [grade,label]=code.split('-');expect((await a.send('/academic/classes','POST',{...classFields,grade:Number(grade),label,code,academicYearId:year.id})).status).toBe(201);}
  const rows=codes.flatMap((code,i)=>Array.from({length:7},(_,n)=>['','Sinov','Ism_'+(6-n),'','2013-01-15','OGIL',code,'2026-09-01',...contactRow]));
  const job=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id);expect(job.data.status).toBe('READY');expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(201);await createStudent(a);
  let cursor:string|null=null,items:any[]=[];do{const result=(await a.send('/students?limit=9'+(cursor?'&cursor='+cursor:''))).data;expect(result.total).toBe(36);items.push(...result.items);cursor=result.nextCursor;}while(cursor);
  expect(items.map(r=>r.enrollments[0]?.schoolClass.code||'')).toEqual(['1-A','1-B','2-B','10-B','11-B'].flatMap(c=>Array(7).fill(c)).concat(''));
  expect(new Set(items.map(r=>r.id)).size).toBe(36);expect(items.slice(0,7).map(r=>r.firstName)).toEqual(Array.from({length:7},(_,i)=>'Ism_'+(6-i)));
  const firstClass=(await a.send('/academic/classes?limit=100')).data.items.find(c=>c.code==='1-A');expect((await a.send('/students?classId='+firstClass.id)).data.total).toBe(7);
  for(const q of ["%' OR 1=1 --",'%','_']){const result=(await a.send('/students?q='+encodeURIComponent(q))).data;expect(result.total).toBe(q==='_'?35:0);expect(result.items.length).toBe(q==='_'?25:0);}
  expect((await a.send('/students?cursor='+randomUUID())).data.items).toEqual([]);
 });
});

describe('contact backfill volume and extended schema boundaries',()=>{
 it('fills 528 pre-existing synthetic profiles in one import without creating pupils or class history',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);
  const rows=Array.from({length:528},(_,i)=>[String(i).padStart(6,'0'),'Sun’iy','Oquvchi_'+i,'','2013-01-15','OGIL','7-A','2026-09-01',...contactRow]);
  await fixtures.student.createMany({data:rows.map(r=>({schoolId:'school',studentNo:r[0],lastName:r[1],firstName:r[2],middleName:r[3],birthDate:new Date(r[4]),gender:'MALE'}))});
  const ids=(await db.student.findMany({select:{id:true},orderBy:{id:'asc'}})).map(s=>s.id),users=await db.user.count();
  const job=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id,'contacts.xlsx',{},'CONTACTS');
  expect(job.data.status).toBe('READY');expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).data).toMatchObject({accepted:528,unchanged:0});
  expect((await db.student.findMany({select:{id:true},orderBy:{id:'asc'}})).map(s=>s.id)).toEqual(ids);
  expect(await db.guardian.count()).toBe(1);expect(await db.studentGuardian.count({where:{importId:job.data.id}})).toBe(528);expect(await db.classEnrollment.count()).toBe(0);expect(await db.user.count()).toBe(users);
  expect(await db.studentGuardian.count({where:{OR:[{financialAccess:true},{notifications:true}]}})).toBe(0);
 });
 it('rejects a seventeenth cell and filter scope beyond the new P column',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);
  const parts=xlsx.templateParts([studentRow.concat('unexpected')],'students');
  expect((await sendStudentFile(a,await xlsx.zipParts(parts),year.id)).data.code).toBe('IMPORT_STRUCTURE');
  const extra=withFilterMetadata(xlsx.templateParts([studentRow],'students'),'Q');
  expect((await sendStudentFile(a,await xlsx.zipParts(extra),year.id)).data.code).toBe('IMPORT_STRUCTURE');
  const legacy=xlsx.templateParts([studentRow],'students');legacy['xl/worksheets/sheet1.xml']=legacy['xl/worksheets/sheet1.xml'].replace('maktabcrm:students:v3','maktabcrm:students:v2');
  expect((await sendStudentFile(a,await xlsx.zipParts(legacy),year.id)).data.code).toBe('IMPORT_STRUCTURE');
  expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);
 });
});

describe('permanent database-assigned student numbers',()=>{
 it('migrates 528 existing identities and starts after the highest including inactive pupils',async()=>{
  expect(numberMigrationPreserved).toBe(true);
  const {a}=await enrolled();
  const archived=await legacyStudent('MAKTAB528');
  await fixtures.student.update({where:{id:archived.id},data:{status:'GRADUATED'}});
  await legacyStudent('MAKTAB0009');await legacyStudent('CUSTOM999');
  const created=await createStudent(a);expect(created.studentNo).toBe('stud0529');
  expect((await db.student.findUnique({where:{id:archived.id}})).studentNo).toBe('MAKTAB528');
 });
 it('assigns unique school-scoped numbers even to concurrent database inserts',async()=>{
  const rows=await Promise.all(Array.from({length:30},(_,i)=>db.student.create({data:{schoolId:'school',lastName:'Suniy',firstName:'Concurrent_'+i},select:{studentNo:true}})));
  expect(rows.map(s=>Number(s.studentNo.slice(4))).sort((a,b)=>a-b)).toEqual(Array.from({length:30},(_,i)=>i+1));
  await expect(db.student.create({data:{schoolId:'other-school',lastName:'Suniy',firstName:'OtherSchool'}})).rejects.toBeDefined();
  const {a}=await enrolled();expect((await a.send('/students')).data.total).toBe(30);expect((await createStudent(a)).studentNo).toBe('stud0031');
 });
 it('keeps withdrawn and graduated numbers reserved and restores the same identity',async()=>{
  const {a}=await enrolled();let first=await createStudent(a),second=await createStudent(a);
  first=(await a.send('/students/'+first.id+'/state','POST',{status:'WITHDRAWN',date:'2026-10-01',version:first.version,reason:'Suniy boshqa maktabga ketish'})).data;
  second=(await a.send('/students/'+second.id+'/state','POST',{status:'GRADUATED',date:'2026-10-01',version:second.version,reason:'Suniy bitirgan oquvchi'})).data;
  expect([first.studentNo,second.studentNo]).toEqual(['stud0001','stud0002']);
  expect((await createStudent(a)).studentNo).toBe('stud0003');
  const restored=(await a.send('/students/'+first.id+'/state','POST',{status:'READY',date:'2026-10-02',version:first.version,reason:'Suniy qayta qabul qilish'})).data;
  expect(restored.id).toBe(first.id);expect(restored.studentNo).toBe('stud0001');
  expect((await createStudent(a)).studentNo).toBe('stud0004');expect(await db.student.count()).toBe(4);
 });
 it('denies client-assigned numbers, renumbering and runtime counter/receipt tampering',async()=>{
  const {a}=await enrolled(),row=await createStudent(a);
  expect((await a.send('/students','POST',{...studentCreate,studentNo:'MAKTAB900'})).status).toBe(400);
  expect((await a.send('/students/'+row.id,'PATCH',{...studentBody,version:row.version,studentNo:'MAKTAB900'})).status).toBe(400);
  for(const sql of ['SELECT * FROM "StudentNumberCounter"','UPDATE "StudentNumberCounter" SET "nextValue"=1','DELETE FROM "StudentNumberCounter"','TRUNCATE "StudentNumberCounter"','UPDATE "Student" SET "studentNo"=\'MAKTAB900\'','UPDATE "StudentCreationReceipt" SET "contentHash"=\'forged\'','DELETE FROM "StudentCreationReceipt"','TRUNCATE "StudentCreationReceipt"']) await expect(db.$executeRawUnsafe(sql)).rejects.toBeDefined();
  await expect(db.student.create({data:{...studentBody,birthDate:new Date(studentBody.birthDate),studentNo:'MAKTAB900'}})).rejects.toBeDefined();
  await expect(fixtures.student.update({where:{id:row.id},data:{studentNo:'MAKTAB900'}})).rejects.toBeDefined();
  expect((await createStudent(a)).studentNo).toBe('stud0002');
 });
 it('shares the counter between manual creation and import, assigning only on confirmation',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),first=await createStudent(a);
  const bytes=await xlsx.zipParts(xlsx.templateParts([studentRow,['','Suniy','Ikkinchi',...studentRow.slice(3)]],'students'));
  const job=await sendStudentFile(a,bytes,year.id);expect(job.data.status).toBe('READY');
  expect(await db.student.count()).toBe(1);expect((await createStudent(a)).studentNo).toBe('stud0002');
  expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(2);
  const imported=await db.student.findMany({where:{importId:job.data.id},orderBy:{studentNo:'asc'}});
  expect(imported.map(s=>s.studentNo)).toEqual(['stud0003','stud0004']);
  for(const s of imported)expect(await db.studentGuardian.count({where:{studentId:s.id}})).toBe(1);
  expect(first.studentNo).toBe('stud0001');expect((await createStudent(a)).studentNo).toBe('stud0005');
 });
 it('rejects numbers supplied in CREATE and requires existing numbers in CONTACTS',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a);
  const wrong=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([contactStudentRow],'students')),year.id);
  expect(wrong.data.status).toBe('INVALID');expect((await a.send('/imports/students/'+wrong.data.id)).data.issues[0].column).toBe('oquvchi_raqami');
  const missing=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id,'contacts.xlsx',{},'CONTACTS');expect(missing.data.status).toBe('INVALID');
  expect(await db.student.count()).toBe(0);
 });
 it('prevents concurrent and later replay of an automatic import after preview cleanup',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),bytes=await xlsx.zipParts(xlsx.templateParts([studentRow],'students'));
  const one=await sendStudentFile(a,bytes,year.id),two=await sendStudentFile(a,bytes,year.id);
  const saved=await Promise.all([one,two].map(job=>a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})));
  expect(saved.map(r=>r.status).sort()).toEqual([201,409]);expect(saved.find(r=>r.status===409).data.code).toBe('IMPORT_DUPLICATE');
  expect(await db.student.count()).toBe(1);expect(await db.studentCreationReceipt.count()).toBe(1);
  const edited=[...studentRow];edited[9]='ChangedGuardian';edited[12]='+998900000001';edited[6]='';edited[7]='';
  expect((await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([edited],'students')),year.id)).data.code).toBe('IMPORT_DUPLICATE');
  await migration.query('UPDATE "StudentImport" SET "expiresAt"=NOW()-INTERVAL \'1 second\'');
  await app.get(require('../apps/api/dist/student-import').StudentImportService).cleanup();expect(await db.studentImport.count()).toBe(0);
  const again=await sendStudentFile(a,bytes,year.id);expect(again.status).toBe(409);expect(again.data.code).toBe('IMPORT_DUPLICATE');
  expect(await db.student.count()).toBe(1);expect((await createStudent(a)).studentNo).toBe('stud0002');
 });
 it('rolls back number allocation and replay receipts on required audit failure',async()=>{
  const {a}=await enrolled(),{year}=await studentClass(a),job=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts([studentRow],'students')),year.id);
  expect(job.status,JSON.stringify(job.data)).toBe(201);expect(job.data.status).toBe('READY');
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT number_audit_reject CHECK ("action" NOT IN (\'STUDENT_CREATED\',\'STUDENT_IMPORT_COMPLETED\')) NOT VALID');
  try {
   expect((await a.send('/students','POST',studentCreate)).status).toBe(500);
   expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(500);
   expect(await db.student.count()).toBe(0);expect(await db.studentCreationReceipt.count()).toBe(0);
  } finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT number_audit_reject');}
  expect((await createStudent(a)).studentNo).toBe('stud0001');
  expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);
  expect((await db.student.findFirst({where:{importId:job.data.id}})).studentNo).toBe('stud0002');
 });
 it('sorts legacy internal numbers naturally instead of names and freezes numbers on profile edits',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);
  for(const [number,name] of [['MAKTAB19','A'],['MAKTAB9','Z'],['MAKTAB100','C'],['MAKTAB2','Y'],['MAKTAB10','B']]) {
   let s=await legacyStudent(number);s=await fixtures.student.update({where:{id:s.id},data:{firstName:name}});
   expect((await admitStudent(a,s,schoolClass)).status).toBe(201);
  }
  const one=(await a.send('/students?limit=3')).data,two=(await a.send('/students?limit=3&cursor='+one.nextCursor)).data;
  expect([...one.items,...two.items].map(s=>s.studentNo)).toEqual(['MAKTAB2','MAKTAB9','MAKTAB10','MAKTAB19','MAKTAB100']);
  const row=one.items[0],edit=await a.send('/students/'+row.id,'PATCH',{...studentBody,firstName:'Edited',version:row.version});expect(edit.status).toBe(200);expect(edit.data.studentNo).toBe('MAKTAB2');
 });
});

describe('manual student creation with initial class admission', () => {
  let previousAudits = 0;
  beforeEach(async () => {
    previousAudits = await db.auditEvent.count({where:{action:{in:['STUDENT_CREATED','STUDENT_ENROLLED']}}});
  });
  const admission = (schoolClass: { id: string }, startDate = '2026-09-01') => ({
    classId: schoolClass.id, startDate,
  });
  async function expectNoPartialCreation() {
    expect(await db.student.count()).toBe(0);
    expect(await db.guardian.count()).toBe(0);
    expect(await db.studentGuardian.count()).toBe(0);
    expect(await db.classEnrollment.count()).toBe(0);
    expect((await migration.query('SELECT * FROM "StudentNumberCounter"')).rows).toHaveLength(0);
    expect(await db.auditEvent.count({where:{action:{in:['STUDENT_CREATED','STUDENT_ENROLLED']}}})).toBe(previousAudits);
  }
  it('creates the pupil, guardian, initial history and both audits atomically with one permanent number', async () => {
    const {a} = await enrolled(), {schoolClass} = await studentClass(a), users = await db.user.count();
    const result = await a.send('/students', 'POST', {...studentCreate, enrollment: admission(schoolClass)});
    expect(result.status).toBe(201);
    const row = result.data;
    expect(row.status).toBe('ACTIVE'); expect(row.version).toBe(1); expect(row.studentNo).toBe('stud0001');
    expect(row.guardian).toBeUndefined(); expect(row.schoolId).toBeUndefined(); expect(await db.user.count()).toBe(users);
    const history = (await a.send('/students/'+row.id+'/enrollments')).data.items;
    expect(history).toHaveLength(1); expect(history[0].schoolClass.id).toBe(schoolClass.id);
    expect(history[0].startDate.slice(0,10)).toBe('2026-09-01'); expect(history[0].endDate.slice(0,10)).toBe('2027-06-01');
    const links = (await a.send('/students/'+row.id+'/guardians')).data;
    expect(links.activeCount).toBe(1); expect(links.items[0].guardian.phone).toContain('••');
    expect(links.items[0].financialAccess).toBe(false); expect(links.items[0].notifications).toBe(false);
    const roster = (await a.send('/students?classId='+schoolClass.id)).data;
    expect(roster.total).toBe(1); expect(roster.items[0].id).toBe(row.id);
    expect(JSON.stringify(roster)).not.toContain(guardianContact.phone); expect(roster.items[0].birthDate).toBeUndefined();
    expect((await a.send('/students/summary')).data.total).toBe(1);
    const records = await db.auditEvent.findMany({where:{entityId:row.id},orderBy:{sequence:'asc'},select:{action:true,actorId:true,actorRole:true,before:true,after:true,reason:true}});
    expect(records.map((r:any)=>r.action)).toEqual(['STUDENT_CREATED','STUDENT_ENROLLED']);
    expect(records.every((r:any)=>r.actorId===directorId&&r.actorRole==='DIRECTOR')).toBe(true);
    expect(records[1].after.classId).toBe(schoolClass.id);
    expect(JSON.stringify(records)).not.toContain(guardianContact.phone); expect(JSON.stringify(records)).not.toContain(studentBody.birthDate);
    expect((await a.send('/students/'+row.id,'PATCH',{...studentBody,version:row.version,enrollment:admission(schoolClass)})).status).toBe(400);
    expect((await createStudent(a)).studentNo).toBe('stud0002');
  });
  it('supports an open draft year and leaves omitted admission as READY without a birth date', async () => {
    const {a} = await enrolled(), year = await setupYear(a);
    const schoolClass = (await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id})).data;
    expect((await a.send('/students','POST',{...studentCreate,enrollment:admission(schoolClass)})).data.status).toBe('ACTIVE');
    const ready = await a.send('/students','POST',{...studentCreate,birthDate:null});
    expect(ready.status).toBe(201); expect(ready.data.status).toBe('READY'); expect(ready.data.version).toBe(0);
    expect((await a.send('/students/'+ready.data.id+'/enrollments')).data.items).toEqual([]);
  });
  it('rejects malformed nested admission, missing pairs and client-owned fields without echoing contact data', async () => {
    const {a} = await enrolled(), {schoolClass} = await studentClass(a), valid = admission(schoolClass);
    const malformed = [null, [], [valid], 'class', true, {}, {classId:valid.classId}, {startDate:valid.startDate},
      {...valid,classId:'not-a-uuid'}, {...valid,startDate:'2026-02-30'}, {...valid,startDate:'2026-09-01T00:00:00Z'},
      {...valid,startDate:42}];
    for (const enrollment of malformed) {
      const result = await a.send('/students','POST',{...studentCreate,enrollment});
      expect(result.status).toBe(400); expect(JSON.stringify(result.data)).not.toContain(guardianContact.phone);
    }
    for (const extra of [{schoolId:'foreign'},{academicYearId:randomUUID()},{studentId:randomUUID()},{version:0},
      {reason:'Client controlled audit'},{status:'ACTIVE'},{actorId:directorId},{role:'DIRECTOR'},{financialAccess:true}]) {
      expect((await a.send('/students','POST',{...studentCreate,enrollment:{...valid,...extra}})).status).toBe(400);
    }
    await expectNoPartialCreation();
  });
  it('requires an authenticated director and valid CSRF and origin even with a valid class', async () => {
    const {a} = await enrolled(), {schoolClass} = await studentClass(a), body = {...studentCreate,enrollment:admission(schoolClass)};
    const anonymous = new Agent(); await anonymous.prepare(); expect((await anonymous.send('/students','POST',body)).status).toBe(401);
    expect((await a.send('/students','POST',body,{'x-csrf-token':''})).status).toBe(403);
    expect((await a.send('/students','POST',body,{origin:'https://evil.invalid'})).status).toBe(403);
    const raw=token(), teacher=await db.user.findUnique({where:{id:teacherId}});
    await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
    const unauthorized=new Agent(); await unauthorized.prepare(); unauthorized.cookies.set('maktab_session',raw);
    try {
      for (const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT']) {
        await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',[role,teacherId]);
        expect((await unauthorized.send('/students','POST',body)).status).toBe(403);
      }
    } finally {await migration.query('UPDATE "User" SET "role"=\'TEACHER\' WHERE "id"=$1',[teacherId]);}
    await expectNoPartialCreation();
  });
  it('rejects unknown class IDs and scopes class lookup to the actor school without partial writes', async () => {
    const {a}=await enrolled(), {schoolClass}=await studentClass(a);
    const unknown=await a.send('/students','POST',{...studentCreate,enrollment:admission({id:randomUUID()})});
    expect(unknown.status).toBe(400); expect(unknown.data.code).toBe('STUDENT_CLASS');
    // This installation has a singleton School constraint; verify wrong-school
    // lookup directly without disabling the database's security constraints.
    const service=app.get(require('../apps/api/dist/students').StudentService);
    await expect(service.classFor(db,'foreign',schoolClass.id,'2026-09-01')).rejects.toMatchObject({code:'STUDENT_CLASS'});
    await expectNoPartialCreation();
  });
  it('rechecks archived classes and closed years at saving time', async () => {
    const {a}=await enrolled(), {year,schoolClass}=await studentClass(a), body={...studentCreate,enrollment:admission(schoolClass)};
    await fixtures.schoolClass.update({where:{id:schoolClass.id},data:{active:false}});
    expect((await a.send('/students','POST',body)).data.code).toBe('STUDENT_CLASS');
    await fixtures.schoolClass.update({where:{id:schoolClass.id},data:{active:true}});
    await fixtures.academicYear.update({where:{id:year.id},data:{status:'CLOSED'}});
    expect((await a.send('/students','POST',body)).data.code).toBe('STUDENT_CLASS'); await expectNoPartialCreation();
  });
  it('requires birth date and checks admission against real dates, year boundaries and school today', async () => {
    const {a}=await enrolled(), {schoolClass}=await studentClass(a);
    expect((await a.send('/students','POST',{...studentCreate,birthDate:null,enrollment:admission(schoolClass)})).data.code).toBe('STUDENT_BIRTH');
    expect((await a.send('/students','POST',{...studentCreate,birthDate:'2026-09-02',enrollment:admission(schoolClass)})).data.code).toBe('STUDENT_DATE');
    for (const date of ['2026-08-31','2027-06-01','2099-01-01']) {
      expect((await a.send('/students','POST',{...studentCreate,enrollment:admission(schoolClass,date)})).status).toBe(400);
    }
    const {schoolToday,dateOnly,nextDate}=require('../apps/api/dist/student-rules');
    const tomorrow=nextDate(dateOnly(schoolToday())).toISOString().slice(0,10);
    const future=await a.send('/students','POST',{...studentCreate,enrollment:admission(schoolClass,tomorrow)});
    expect(future.status).toBe(400); expect(['STUDENT_DATE','STUDENT_CLASS']).toContain(future.data.code);
    await expectNoPartialCreation();
  });
  it('admits only one of two concurrent creations competing for the last seat', async () => {
    const {a}=await enrolled(), {schoolClass}=await studentClass(a,1);
    const results=await Promise.all(['First','Second'].map(firstName=>a.send('/students','POST',{...studentCreate,firstName,enrollment:admission(schoolClass)})));
    expect(results.map(r=>r.status).sort()).toEqual([201,409]); expect(results.find(r=>r.status===409)!.data.code).toBe('STUDENT_CAPACITY');
    expect(await db.student.count()).toBe(1); expect(await db.guardian.count()).toBe(1);
    expect(await db.studentGuardian.count()).toBe(1); expect(await db.classEnrollment.count()).toBe(1);
    expect(await db.auditEvent.count({where:{action:{in:['STUDENT_CREATED','STUDENT_ENROLLED']}}})).toBe(previousAudits + 2);
    expect((await createStudent(a)).studentNo).toBe('stud0002');
  });
  it('checks seat availability over the full proposed interval, including later overlapping admissions', async () => {
    const {a}=await enrolled(), {schoolClass}=await studentClass(a,1);
    expect((await a.send('/students','POST',{...studentCreate,enrollment:admission(schoolClass,'2026-10-01')})).status).toBe(201);
    const result=await a.send('/students','POST',{...studentCreate,firstName:'Earlier',enrollment:admission(schoolClass)});
    expect(result.status).toBe(409); expect(result.data.code).toBe('STUDENT_CAPACITY');
    expect(await db.student.count()).toBe(1); expect(await db.guardian.count()).toBe(1); expect(await db.classEnrollment.count()).toBe(1);
    expect((await createStudent(a)).studentNo).toBe('stud0002');
  });
  it('rolls back pupil, guardian, history and number if either required audit fails', async () => {
    const {a}=await enrolled(), {schoolClass}=await studentClass(a), body={...studentCreate,enrollment:admission(schoolClass)};
    for (const action of ['STUDENT_CREATED','STUDENT_ENROLLED']) {
      await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT initial_admission_audit_reject CHECK ("action"<>'${action}') NOT VALID`);
      try {expect((await a.send('/students','POST',body)).status).toBe(500); await expectNoPartialCreation();}
      finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT initial_admission_audit_reject');}
    }
    const saved=await a.send('/students','POST',body); expect(saved.status).toBe(201); expect(saved.data.studentNo).toBe('stud0001');
  });
});

async function exportStudents(a: Agent, body: unknown = {scope:'ALL'}, headers: Record<string,string> = {}, query = '') {
  const response = await domainFixtureFetch(fixtures,base+'/api/students/export'+query, {
    method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'content-type':'application/json','x-csrf-token':a.csrf,...headers},body:JSON.stringify(body),
  });
  const binary=response.headers.get('content-type')?.startsWith('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  return {status:response.status,headers:response.headers,bytes:binary?Buffer.from(await response.arrayBuffer()):undefined,data:binary?undefined:await response.json()};
}
async function approveLargeExport(id:string){const a=await otherRole('ASSISTANT'),session=await fixtures.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session'))}}),secret='JBSWY3DPEHPK3PXP';await fixtures.staffProfile.create({data:{userId:session.userId,employeeNo:'APPROVER_'+randomUUID().slice(0,8).toUpperCase(),firstName:'Synthetic',lastName:'Deputy approver',kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:new Date('2020-01-01')}});await fixtures.user.update({where:{id:session.userId},data:{totpEncrypted:require('../apps/api/dist/crypto').encrypt(secret)}});const path='/security-studio/changes/'+id+'/decision',body={version:0,action:'APPROVE',reason:'Synthetic approved large scoped export'},challenge=await a.send(path,'POST',body);expect(challenge.data.code).toBe('SECURITY_STEP_UP_REQUIRED');const proof=await a.send('/security-studio/proof','POST',{challengeId:challenge.data.detail.challengeId,code:totp(secret).generate()});expect(proof.status,JSON.stringify(proof.data)).toBe(201);expect((await a.send(path,'POST',body,{'x-security-proof':proof.data.proofId})).status).toBe(201)}
describe('private complete student Excel export',()=>{
  it('downloads all pages and statuses with selected safe fields, current class/contact and count-only audit',async()=>{
    const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,35);
    const contact={...guardianContact,secondaryPhone:'+998900000001',email:'synthetic.export@example.com',telegram:'@synthetic_contact'};
    for(let i=0;i<28;i++){
      const result=await a.send('/students','POST',{...studentCreate,firstName:'Export_'+i,guardian:contact,...(i<26?{enrollment:{classId:schoolClass.id,startDate:'2026-09-01'}}:{})});expect(result.status).toBe(201);
      if(i===27)expect((await a.send('/students/'+result.data.id+'/state','POST',{version:result.data.version,status:'WITHDRAWN',date:'2026-10-01',reason:'Suniy sinov chiqarildi'})).status).toBe(201);
    }
    expect((await a.send('/students?limit=25')).data.items).toHaveLength(25);
    const result=await exportStudents(a);expect(result.status).toBe(201);expect(result.headers.get('cache-control')).toBe('no-store');expect(result.headers.get('x-content-type-options')).toBe('nosniff');expect(result.headers.get('content-disposition')).toMatch(/^attachment; filename="oquvchilar-\d{4}-\d{2}-\d{2}\.xlsx"$/);
    const parts=await readXlsx(result.bytes!),cells=sheetCells(parts['xl/worksheets/sheet1.xml']),rows=cells.slice(1).map(row=>row.map(cell=>cell.value));
    expect(rows).toHaveLength(28);expect(rows.map(row=>row[0])).toEqual(Array.from({length:28},(_,i)=>'stud'+String(i+1).padStart(4,'0')));
    expect(cells.flat().every(cell=>cell.type==='inlineStr')).toBe(true);expect(rows[0]).toEqual(['stud0001','Sinov','Export_0','',studentBody.birthDate,'O‘g‘il','7-A',year.name,'2026-09-01','Faol','Sinov','Vasiy','','Otasi',expect.stringContaining('••'),expect.stringContaining('••'),contact.email,contact.telegram,'Ha','Yo‘q','Yo‘q']);
    expect(rows[26][9]).toBe('Qabulga tayyor');expect(rows[27][9]).toBe('Chiqarilgan');expect(rows[27][6]).toBe('');
    // Departure closes the contact link; private contact values are no longer exported.
    expect(rows[27].slice(10)).toEqual(Array(11).fill(''));
    expect(Object.keys(parts).some(name=>/vba|external|activeX|embedding/i.test(name))).toBe(false);
    expect(Object.values(parts).join('')).not.toContain(directorId);expect(Object.values(parts).join('')).not.toContain(teacherId);expect(Object.values(parts).join('')).not.toContain(password);
    const record=await db.auditEvent.findFirst({where:{action:'STUDENT_EXPORT_PREPARED'},orderBy:{sequence:'desc'},select:{actorId:true,actorRole:true,after:true,before:true,reason:true}});
    expect(record.actorId).toBe(directorId);expect(record.actorRole).toBe('DIRECTOR');expect(record.after).toEqual({scope:'ALL',students:28,guardians:27,format:'XLSX'});expect(JSON.stringify(record)).not.toContain(contact.phone);expect(JSON.stringify(record)).not.toContain(studentBody.birthDate);
  });
  it('preserves numeric class/number order, empty values and literal formula-like names',async()=>{
    const {a}=await enrolled(),{year,schoolClass}=await studentClass(a);
    const target=(await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,code:'1-A',grade:1,label:'A'})).data;
    for(const [number,group] of [['MAKTAB19',schoolClass],['MAKTAB9',schoolClass],['MAKTAB10',target],['MAKTAB2',schoolClass]] as const){const s=await legacyStudent(number);expect((await admitStudent(a,s,group)).status).toBe(201);}
    expect((await a.send('/students','POST',{...studentCreate,firstName:'=HYPERLINK("https://evil.invalid","x")',middleName:'A&B <text>',birthDate:null,gender:'UNKNOWN'})).status).toBe(201);
    const result=await exportStudents(a),parts=await readXlsx(result.bytes!),rows=sheetCells(parts['xl/worksheets/sheet1.xml']).slice(1).map(r=>r.map(c=>c.value));
    expect(rows.map(row=>row[0])).toEqual(['MAKTAB10','MAKTAB2','MAKTAB9','MAKTAB19','stud0020']);expect(rows[4][2]).toBe('=HYPERLINK("https://evil.invalid","x")');expect(rows[4][3]).toBe('A&B <text>');expect(rows[4][4]).toBe('');expect(rows[4][5]).toBe('Ko‘rsatilmagan');expect(rows[0].slice(10)).toEqual(Array(11).fill(''));expect(parts['xl/worksheets/sheet1.xml']).not.toMatch(/<(?:f|hyperlink)(?:[\s>])/);
  });
  it('exports one shared guardian for each linked sibling and excludes revoked/unlinked contact values',async()=>{
    const {a}=await enrolled(),first=await createStudent(a),second=await legacyStudent('OLD01');
    const original=(await a.send('/students/'+first.id+'/guardians')).data.items[0];
    expect((await a.send('/students/'+first.id+'/guardians/'+original.id+'/revoke','POST',{version:first.version,reason:'Suniy vasiy almashtirish'})).status).toBe(201);
    const shared=(await a.send('/guardians','POST',{...guardianBody,firstName:'Shared',phone:'+998900000001',email:'shared.synthetic@example.com'})).data;
    await a.send('/guardians','POST',{...guardianBody,phone:'+998900000002',email:'unlinked.synthetic@example.com'});
    for(const [student,version] of [[first,first.version+1],[second,second.version]] as const)expect((await a.send('/students/'+student.id+'/guardians','POST',{version,guardianId:shared.id,relationship:'MOTHER',primaryContact:true,financialAccess:false,notifications:false,reason:'Suniy opa uka boglanishi'})).status).toBe(201);
    const result=await exportStudents(a),parts=await readXlsx(result.bytes!),rows=sheetCells(parts['xl/worksheets/sheet1.xml']).slice(1).map(r=>r.map(c=>c.value));
    expect(rows).toHaveLength(2);expect(rows.every(row=>row[11]==='Shared'&&row[14]===shared.phone&&row[16]===shared.email)).toBe(true);expect(Object.values(parts).join('')).not.toContain(guardianBody.phone);expect(Object.values(parts).join('')).not.toContain('unlinked.synthetic@example.com');
    const current=(await a.send('/students/'+first.id+'/guardians')).data.items.find((link:any)=>!link.validTo),profile=(await a.send('/students/'+first.id)).data;
    expect((await a.send('/students/'+first.id+'/guardians/'+current.id+'/revoke','POST',{version:profile.version,reason:'Suniy boglanish yakunlash'})).status).toBe(201);
    const next=await exportStudents(a),data=sheetCells((await readXlsx(next.bytes!))['xl/worksheets/sheet1.xml']).slice(1).map(r=>r.map(c=>c.value));expect(data.find(row=>row[0]===first.studentNo)!.slice(10)).toEqual(Array(11).fill(''));expect(data.find(row=>row[0]===second.studentNo)![14]).toBe(shared.phone);
  });
  it('returns a styled header-only workbook for an empty roster',async()=>{
    const {a}=await enrolled(),result=await exportStudents(a);expect(result.status).toBe(201);const parts=await readXlsx(result.bytes!);expect(sheetCells(parts['xl/worksheets/sheet1.xml'])).toHaveLength(1);expect(parts['xl/styles.xml']).toContain('FF4472C4');
  });
  it('denies anonymous and all non-director roles without returning any spreadsheet or contacts',async()=>{
    const {a}=await enrolled();await createStudent(a);const anonymous=new Agent();await anonymous.prepare();const absent=await exportStudents(anonymous);expect(absent.status).toBe(401);expect(absent.bytes).toBeUndefined();expect(absent.headers.get('content-disposition')).toBeNull();
    const raw=token(),teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);
    try{for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT']){await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',[role,teacherId]);const result=await exportStudents(other);expect(result.status).toBe(403);expect(result.bytes).toBeUndefined();expect(JSON.stringify(result.data)).not.toContain(guardianBody.phone);}}
    finally{await migration.query('UPDATE "User" SET "role"=\'TEACHER\' WHERE "id"=$1',[teacherId]);}
    expect(await db.auditEvent.count({where:{action:'STUDENT_EXPORT_PREPARED',actorId:teacherId}})).toBe(0);
  });
  it('rejects CSRF/origin, invalid scope, overposted filters/IDs and query parameters',async()=>{
    const {a}=await enrolled();expect((await exportStudents(a,{scope:'ALL'},{'x-csrf-token':''})).status).toBe(403);expect((await exportStudents(a,{scope:'ALL'},{origin:'https://evil.invalid'})).status).toBe(403);
    for(const body of [{},{scope:'FILTERED'},{scope:'ALL',schoolId:'foreign'},{scope:'ALL',q:'private'},{scope:'ALL',classId:randomUUID()},{scope:'ALL',actorId:directorId},{scope:'ALL',fields:['passwordHash']},{scope:'ALL',academicYearId:randomUUID()}])expect((await exportStudents(a,body)).status).toBe(400);
    expect((await exportStudents(a,{scope:'ALL'},{},'?schoolId=foreign')).status).toBe(400);
    await db.session.updateMany({where:{userId:directorId},data:{expiresAt:new Date(Date.now()-1)}});expect((await exportStudents(a)).status).toBe(401);
  });
  it('rechecks a changed security version before opening the export transaction',async()=>{
    const {a}=await enrolled(),academic=app.get(require('../apps/api/dist/academic').AcademicService),real=academic.write.bind(academic);
    vi.spyOn(academic,'write').mockImplementationOnce(async(req:any,work:any)=>{await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE "id"=$1',[directorId]);return real(req,work);});
    const result=await exportStudents(a);expect(result.status).toBe(403);expect(result.bytes).toBeUndefined();
  });
  it('fails closed on mandatory audit errors, clears generated bytes and releases the export slot',async()=>{
    const {a}=await enrolled();await createStudent(a);let captured:Buffer|undefined;const real=xlsx.zipParts;
    vi.spyOn(xlsx,'zipParts').mockImplementationOnce(async(parts:Record<string,string>)=>{captured=await real(parts);return captured;});
    await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT export_audit_reject CHECK ("action"<>\'STUDENT_EXPORT_PREPARED\') NOT VALID');
    try{const result=await exportStudents(a);expect(result.status).toBe(500);expect(result.bytes).toBeUndefined();expect(JSON.stringify(result.data)).not.toContain(guardianBody.phone);expect(captured?.every(byte=>byte===0)).toBe(true);}
    finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT export_audit_reject');}
    expect((await exportStudents(a)).status).toBe(201);
  });
  it('limits concurrent and burst exports without imposing a director daily quota',async()=>{
    const {a}=await enrolled();let release!:()=>void,started!:()=>void;const entered=new Promise<void>(resolve=>started=resolve),held=new Promise<void>(resolve=>release=resolve),real=xlsx.zipParts;
    // Two sessions for the same actor exercise the export slot without waiting
    // on the first session's authenticated lastSeenAt update/transaction lock.
    const second=new Agent();await second.prepare();const raw=token(),actor=await db.user.findUnique({where:{id:directorId}});
    await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:actor.securityVersion,expiresAt:new Date(Date.now()+3600000)}});second.cookies.set('maktab_session',raw);
    vi.spyOn(xlsx,'zipParts').mockImplementationOnce(async(parts:Record<string,string>)=>{started();await held;return real(parts);});
    const first=exportStudents(a);await entered;try{expect((await exportStudents(second)).status).toBe(429);}finally{release();}expect((await first).status).toBe(201);
    for(let i=0;i<4;i++)expect((await exportStudents(a)).status).toBe(201);expect((await exportStudents(a)).status).toBe(429);
    await migration.query('UPDATE "RateLimit" SET "expiresAt"=NOW()-INTERVAL \'1 second\'');expect((await exportStudents(a)).status).toBe(201);
  });
  it('rejects an oversized roster explicitly instead of returning only the first rows',async()=>{
    const {a}=await enrolled(),academic=app.get(require('../apps/api/dist/academic').AcademicService);
    vi.spyOn(academic,'write').mockImplementationOnce(async(_req:any,work:any)=>work({$queryRaw:async()=>Array(50001).fill({})}));
    const result=await exportStudents(a);expect(result.status).toBe(409);expect(result.data.code).toBe('EXPORT_LIMIT');expect(result.bytes).toBeUndefined();
  });
  it('generates a complete 5000-pupil workbook within the transaction budget',async()=>{
    const {a}=await enrolled();
    await migration.query(`INSERT INTO "Student" ("id","schoolId","studentNo","lastName","firstName") SELECT gen_random_uuid(),'school','MAKTAB'||n,'Suniy','Export_'||n FROM generate_series(1,5000) n`);
    const pending=await exportStudents(a);expect(pending.status,JSON.stringify(pending.data)).toBe(403);expect(pending.data.code).toBe('SECURITY_APPROVAL_REQUIRED');await approveLargeExport(pending.data.requestId);
    const result=await exportStudents(a);expect(result.status,JSON.stringify(result.data)).toBe(201);const parts=await readXlsx(result.bytes!),rows=sheetCells(parts['xl/worksheets/sheet1.xml']);expect(rows).toHaveLength(5001);expect(rows[1][0].value).toBe('MAKTAB1');expect(rows[5000][0].value).toBe('MAKTAB5000');expect(rows[5000].slice(10).every(cell=>cell.value==='')).toBe(true);
  });
});

const groupToday=require('../apps/api/dist/student-rules').schoolToday;
const groupDates={startDate:'2026-09-01',endDate:'2027-05-31'};
async function groupFixture(capacity=5){
 const {a}=await enrolled();
 // These are prerequisites for group behavior, not catalog/admission API tests.
 // Keep database reference guards and hydrate the same public DTOs via reads.
 const seeded=await fixtures.$transaction(async(tx:any)=>{
  const year=await tx.academicYear.create({data:{schoolId:'school',...yearBody,startDate:new Date(yearBody.startDate),endDate:new Date(yearBody.endDate),status:'ACTIVE',version:1}});
  const schoolClass=await tx.schoolClass.create({data:{schoolId:'school',...classFields,academicYearId:year.id,capacity:500}});
  const subject=await tx.subject.create({data:{schoolId:'school',...subjectBody}});
  const {subjectIds:_ids,...fields}=staffBody;
  const teacher=await tx.staffProfile.create({data:{schoolId:'school',...fields,startDate:new Date(fields.startDate)}});
  await tx.staffSubject.create({data:{schoolId:'school',staffId:teacher.id,subjectId:subject.id}});
  return {year,schoolClass,subject,teacher};
 });
 const [classes,subjects,staff]=await Promise.all([a.send('/academic/classes?yearId='+seeded.year.id),a.send('/academic/subjects'),a.send('/staff/'+seeded.teacher.id)]);
 for(const result of [classes,subjects,staff])expect(result.status).toBe(200);
 const year=seeded.year,schoolClass=classes.data.items.find((x:any)=>x.id===seeded.schoolClass.id),subject=subjects.data.items.find((x:any)=>x.id===seeded.subject.id),teacher=staff.data;
 const body={academicYearId:year.id,subjectId:subject.id,code:'EN_LEVEL',name:'Suniy daraja sxemasi',mode:'LEVEL_GROUP',classIds:[schoolClass.id],...groupDates};
 const s=await a.send('/groups/schemes','POST',body);expect(s.status).toBe(201);const scheme=s.data;
 const groupBody={schemeId:scheme.id,code:'LEVEL1',name:'Suniy daraja 1',level:'Daraja 1',capacity,teacherId:teacher.id,...groupDates};
 const g=await a.send('/groups','POST',groupBody);expect(g.status).toBe(201);const group=g.data;
 const [student]=await seedEnrolledStudents(schoolClass,[studentBody.firstName]);
 const currentYear=(await a.send('/academic/years')).data.items.find(y=>y.id===year.id);
 return {a,year:currentYear,schoolClass,subject,teacher,scheme,group,student,body,groupBody};
}
const membersBody=(group:any,ids:string[],date='2026-09-01')=>({version:group.version,date,studentIds:ids,reason:'Suniy guruh taqsimlash tasdiqi'});
const groupRow=(student:any,code:string)=>[student.studentNo,student.lastName,student.firstName,student.middleName||'',code];
describe('scheme management: scoped defaults, retained deletion and plan filters',()=>{
 async function emptyScheme(startDate=groupDates.startDate){
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,25);
  const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;
  const body={academicYearId:year.id,subjectId:subject.id,code:'MATE_7A',name:'Matematika — 7A sinf guruhi',mode:'INTERNAL_GROUP',classIds:[schoolClass.id],...groupDates,startDate};
  const result=await a.send('/groups/schemes','POST',body);expect(result.status).toBe(201);
  return {a,year,schoolClass,subject,scheme:result.data,body};
 }
 const remove=(a:Agent,s:any)=>a.send('/groups/schemes/'+s.id+'/delete','POST',{version:s.version,reason:'Suniy sxemani yakunlash'});
 const fresh=async(a:Agent,id:string)=>(await a.send('/groups/schemes')).data.items.find((s:any)=>s.id===id);
 it('removes a never-used scheme, ends only its plans, reserves its code and audits atomically',async()=>{
  const {a,year,schoolClass,subject,scheme,body}=await emptyScheme();
  const other=(await a.send('/academic/subjects','POST',{code:'OTHER',name:'Suniy boshqa fan'})).data,teacher=await createStaff(a,{subjectIds:[other.id]});
  const plan=(await a.send('/groups/plans','POST',{classId:schoolClass.id,subjectId:other.id,teacherId:teacher.id,...groupDates})).data;
  expect((await remove(a,scheme)).status).toBe(201);
  expect((await db.groupScheme.findUnique({where:{id:scheme.id}})).deletedAt).toBeTruthy();
  expect((await db.classTeachingPlan.findUnique({where:{id:scheme.plans[0].id}})).endDate.toISOString().slice(0,10)).toBe(groupToday());
  expect((await db.classTeachingPlan.findUnique({where:{id:plan.id}})).endDate.toISOString().slice(0,10)).toBe('2027-06-01');
  expect((await a.send('/groups/schemes')).data.items).toHaveLength(0);
  expect((await a.send('/groups/plans')).data.items.map((p:any)=>p.id)).toEqual([plan.id]);
  expect((await remove(a,scheme)).status).toBe(404);
  expect((await a.send('/groups/schemes','POST',{...body,startDate:groupToday()})).status).toBe(409);
  expect((await a.send('/groups/schemes','POST',{...body,code:'REPLACEMENT',startDate:groupToday()})).status).toBe(201);
  const event=await db.auditEvent.findFirst({where:{entityId:scheme.id,action:'GROUP_SCHEME_DELETED'}});
  expect(event.actorId).toBe(directorId);expect(event.reason).toBe('Suniy sxemani yakunlash');expect(event.before.code).toBe(scheme.code);expect(event.after.plans[0].oldEndDate).toBe('2027-06-01');expect(event.after.plans[0].endDate).toBe(groupToday());expect(JSON.stringify({before:event.before,after:event.after})).not.toContain(guardianBody.phone);
 });
 it('cancels future plans without deleting them or leaving the class/subject period blocked',async()=>{
  const {a,scheme,body}=await emptyScheme('2027-01-01');expect((await remove(a,scheme)).status).toBe(201);
  const plan=await db.classTeachingPlan.findUnique({where:{id:scheme.plans[0].id}});expect(plan.startDate).toEqual(plan.endDate);
  expect((await a.send('/groups/schemes','POST',{...body,code:'FUTURE_REPLACEMENT'})).status).toBe(201);
 });
 it('blocks empty active groups and archived groups with unfinished teachers',async()=>{
  const {a,scheme,group}=await groupFixture();let s=await fresh(a,scheme.id);
  expect((await remove(a,s)).data.code).toBe('SCHEME_DELETE_USED');
  await fixtures.teachingGroup.update({where:{id:group.id},data:{active:false}});
  const g=(await a.send('/groups/'+group.id)).data;
  s=await fresh(a,scheme.id);expect((await remove(a,s)).data.code).toBe('SCHEME_DELETE_USED');
  const status=(await a.send('/groups/schemes/'+scheme.id+'/deletion')).data;expect(status.activeGroups).toBe(0);expect(status.teachers).toBe(1);expect(Object.keys(status).sort()).toEqual(['activeGroups','id','members','teachers','version']);
  expect((await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy bosh guruh'})).status).toBe(201);
  expect((await remove(a,await fresh(a,scheme.id))).status).toBe(201);
 });
 it('preserves finished pupil/teacher history and prevents writes after removal',async()=>{
  const {a,scheme,group,student,groupBody}=await groupFixture();
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))).status).toBe(201);
  expect((await remove(a,await fresh(a,scheme.id))).data.code).toBe('SCHEME_DELETE_USED');
  let g=(await a.send('/groups/'+group.id)).data;
  expect((await a.send('/groups/'+g.id+'/members/end','POST',membersBody(g,[student.id],groupToday()))).status).toBe(201);
  g=(await a.send('/groups/'+g.id)).data;expect((await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy tugagan guruh'})).status).toBe(201);
  const members=await db.groupMember.findMany({where:{schemeId:scheme.id}}),teachers=await db.groupTeacherAssignment.findMany({where:{groupId:g.id}});
  expect((await remove(a,await fresh(a,scheme.id))).status).toBe(201);
  expect(await db.groupMember.findMany({where:{schemeId:scheme.id}})).toEqual(members);expect(await db.groupTeacherAssignment.findMany({where:{groupId:g.id}})).toEqual(teachers);
  expect((await a.send('/groups/'+g.id+'/history')).data.items).toHaveLength(1);
  for(const path of ['/groups/schemes/'+scheme.id+'/roster','/groups/schemes/'+scheme.id+'/deletion'])expect((await a.send(path)).status).toBe(404);
  expect((await a.send('/groups','POST',{...groupBody,code:'NO_REVIVE'})).status).toBe(404);
  await expect(fixtures.groupScheme.update({where:{id:scheme.id},data:{active:true,deletedAt:null}})).rejects.toBeDefined();
  await expect(fixtures.classTeachingPlan.update({where:{id:scheme.plans[0].id},data:{version:{increment:1}}})).rejects.toBeDefined();
 });
 it('rolls back plan closure, pending preview cancellation and deletion when audit fails',async()=>{
  const {a,scheme,group,student}=await groupFixture();const upload=await groupFile(a,await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups')),scheme.id);expect(upload.data.status).toBe('READY');
  expect((await a.send('/groups/'+group.id+'/delete','POST',{version:group.version,reason:'Suniy guruhni ochirish'})).status).toBe(201);
  const s=await fresh(a,scheme.id),plans=await db.classTeachingPlan.findMany({where:{schemeId:scheme.id}}),job=await db.groupImport.findUnique({where:{id:upload.data.id}});
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT deny_scheme_delete_audit CHECK ("action"<>'GROUP_SCHEME_DELETED') NOT VALID`);
  try{expect((await remove(a,s)).status).toBe(500);expect((await db.groupScheme.findUnique({where:{id:scheme.id}})).deletedAt).toBeNull();expect(await db.classTeachingPlan.findMany({where:{schemeId:scheme.id}})).toEqual(plans);expect(await db.groupImport.findUnique({where:{id:job.id}})).toEqual(job);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT deny_scheme_delete_audit');}
  expect((await remove(a,s)).status).toBe(201);const ended=await db.groupImport.findUnique({where:{id:job.id}});expect(ended.status).toBe('CANCELLED');expect(ended.encryptedPreview).toBeNull();expect((await a.send('/imports/groups/'+job.id+'/confirm','POST',{version:1})).status).toBe(409);expect((await a.send('/imports/groups/'+job.id)).data.items).toHaveLength(0);
 });
 it('rejects missing reasons, stale versions, CSRF, overposting and closed years',async()=>{
  const {a,scheme,year}=await emptyScheme();const path='/groups/schemes/'+scheme.id+'/delete',body={version:scheme.version,reason:'Suniy xavfsizlik tekshiruvi'};
  for(const extra of [{reason:''},{reason:'abc'},{reason:'x'.repeat(301)},{actorId:directorId},{schoolId:'other'},{date:groupToday()},{deletedAt:new Date().toISOString()}])expect((await a.send(path,'POST',{...body,...extra})).status).toBe(400);
  expect((await a.send(path,'POST',{...body,version:99})).status).toBe(409);
  expect((await a.send(path,'POST',body,{'x-csrf-token':''})).status).toBe(403);expect((await a.send(path,'POST',body,{origin:'https://evil.invalid'})).status).toBe(403);
  await a.send('/groups/plans/'+scheme.plans[0].id+'/end','POST',{version:0,date:groupToday(),reason:'Suniy reja yakuni'});
  const y=(await a.send('/academic/years')).data.items.find((v:any)=>v.id===year.id);expect((await a.send('/academic/years/'+y.id,'PATCH',yearUpdate(y,'CLOSED'))).status).toBe(200);
  expect((await remove(a,await fresh(a,scheme.id))).status).toBe(409);
  expect((await db.groupScheme.findUnique({where:{id:scheme.id}})).deletedAt).toBeNull();
 });
 it('enforces dependency guards in PostgreSQL and serializes create against delete',async()=>{
  const {a,scheme,group}=await groupFixture();await expect(fixtures.groupScheme.update({where:{id:scheme.id},data:{active:false,deletedAt:new Date()}})).rejects.toBeDefined();
  expect((await a.send('/groups/'+group.id+'/delete','POST',{version:group.version,reason:'Suniy guruh yakuni'})).status).toBe(201);
  const s=await fresh(a,scheme.id);const teacher=(await a.send('/groups/'+group.id)).data.teachers[0].teacher;
  const results=await Promise.all([remove(a,s),a.send('/groups','POST',{schemeId:s.id,code:'RACING',name:'Synthetic race',capacity:5,teacherId:teacher.id,...groupDates})]);
  expect(results.filter(r=>r.status===201)).toHaveLength(1);
  const removed=(await db.groupScheme.findUnique({where:{id:scheme.id}})).deletedAt;
  expect(await db.teachingGroup.count({where:{schemeId:s.id,deletedAt:null,active:true}})).toBe(removed?0:1);
 });
 it('suggests names/codes from fan and sorted classes, including reserved codes and long selections',async()=>{
  const {a,year,schoolClass,subject,scheme}=await emptyScheme();const body={academicYearId:year.id,subjectId:subject.id,mode:'INTERNAL_GROUP',classIds:[schoolClass.id]};
  const first=await a.send('/groups/schemes/defaults','POST',body);expect(first.status).toBe(201);expect(first.data).toEqual({code:'MATE_7_A',name:'Matematika — 7-A sinf guruhi',startDate:'2026-09-01'});
  const rus=(await a.send('/academic/subjects','POST',{code:'04',name:'Rus tili'})).data,c=(await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,grade:9,label:'B',code:'9B'})).data;
  expect((await a.send('/groups/schemes/defaults','POST',{...body,subjectId:rus.id,classIds:[]})).data.code).toBe('RUS_');
  expect((await a.send('/groups/schemes/defaults','POST',{...body,subjectId:rus.id,classIds:[c.id]})).data).toEqual({code:'RUS_9B',name:'Rus tili — 9B sinf guruhi',startDate:'2026-09-01'});
  const mixed=await a.send('/groups/schemes/defaults','POST',{...body,subjectId:rus.id,mode:'LEVEL_GROUP',classIds:[c.id,schoolClass.id]});expect(mixed.data.code).toBe('RUS_7_A_9B');expect(mixed.data.name).toBe('Rus tili — 7-A, 9B daraja guruhlari');
  await a.send('/groups/schemes/'+scheme.id,'PATCH',{code:first.data.code,name:scheme.name,active:true,version:scheme.version});let s=await fresh(a,scheme.id);expect((await remove(a,s)).status).toBe(201);
  expect((await a.send('/groups/schemes/defaults','POST',body)).data.code).toBe('MATE_7_A_2');
  const long=(await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,grade:8,code:'8'+ 'LONG'.repeat(7),label:'LONG'})).data;
  const longBody={...body,mode:'LEVEL_GROUP',classIds:[long.id,c.id,schoolClass.id]},one=(await a.send('/groups/schemes/defaults','POST',longBody)).data;
  expect(one.code.length).toBeLessThanOrEqual(40);expect(one.name.length).toBeLessThanOrEqual(100);
  expect((await a.send('/groups/schemes/defaults','POST',{...longBody,classIds:[c.id,schoolClass.id,long.id]})).data).toEqual(one);
 });
 it('validates defaults scope and rejects forged fields or incompatible classes',async()=>{
  const {a,year,schoolClass,subject}=await emptyScheme(),body={academicYearId:year.id,subjectId:subject.id,mode:'INTERNAL_GROUP',classIds:[schoolClass.id]};
  for(const extra of [{actorId:directorId},{schoolId:'other'},{mode:'WHOLE_CLASS'},{classIds:[schoolClass.id,schoolClass.id]},{classIds:'not-array'}])expect((await a.send('/groups/schemes/defaults','POST',{...body,...extra})).status).toBe(400);
  for(const extra of [{subjectId:randomUUID()},{academicYearId:randomUUID()},{classIds:[randomUUID()]}])expect((await a.send('/groups/schemes/defaults','POST',{...body,...extra})).status).toBe(404);
  expect((await a.send('/groups/schemes/defaults','POST',body,{'x-csrf-token':''})).status).toBe(403);
 });
 it('filters whole-class and grouped plans on the server with minimal teacher DTOs',async()=>{
  const {a,year,scheme,schoolClass,subject,teacher}=await groupFixture(),c=(await a.send('/academic/classes','POST',{...classFields,academicYearId:year.id,grade:8,code:'8B',label:'B'})).data;
  const whole=(await a.send('/groups/plans','POST',{classId:c.id,subjectId:subject.id,teacherId:teacher.id,...groupDates})).data;
  expect((await a.send('/groups/plans?academicYearId='+year.id+'&mode=WHOLE_CLASS&subjectId='+subject.id+'&classId='+c.id)).data.items.map((p:any)=>p.id)).toEqual([whole.id]);
  const grouped=(await a.send('/groups/plans?schemeId='+scheme.id+'&mode=LEVEL_GROUP&classId='+schoolClass.id)).data;expect(grouped.total).toBe(1);expect(grouped.items[0].teacher).toBeNull();
  const roster=(await a.send('/groups/plans?mode=WHOLE_CLASS')).data;expect(Object.keys(roster.items[0].teacher).sort()).toEqual(['employeeNo','firstName','id','lastName','middleName']);expect(JSON.stringify(roster)).not.toContain(staffBody.phone);
  expect((await a.send('/groups/plans?mode=FORGED')).status).toBe(400);expect((await a.send('/groups/plans?subjectId='+randomUUID())).status).toBe(404);
 });
});
async function groupFile(a:Agent,bytes:Buffer,schemeId:string,name='groups.xlsx',headers:Record<string,string>={}){const form=new FormData();form.set('file',new Blob([bytes]),name);const response=await domainFixtureFetch(fixtures,base+'/api/imports/groups?schemeId='+schemeId,{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...headers},body:form});return {status:response.status,data:await response.json()};}
describe('groups: teaching modes, history, strict imports and private scope',()=>{
 it('requires finishing group teachers before source closure and preserves scheme archive after subject closure',async()=>{
  const {a,year,subject,scheme,group,groupBody}=await groupFixture();const plan=scheme.plans[0];
  expect((await a.send('/groups/plans/'+plan.id+'/end','POST',{version:plan.version,date:groupToday(),reason:'Suniy source plan closure'})).status).toBe(201);
  expect((await a.send('/academic/subjects/'+subject.id,'PATCH',{...subjectBody,active:false,version:subject.version})).status).toBe(409);
  expect((await a.send('/academic/years/'+year.id,'PATCH',{name:year.name,startDate:year.startDate.slice(0,10),endDate:year.endDate.slice(0,10),status:'CLOSED',version:year.version})).status).toBe(409);
  const archived=await a.send('/groups/'+group.id,'PATCH',{code:group.code,name:group.name,level:group.level,capacity:group.capacity,active:false,version:group.version});expect(archived.status).toBe(200);
  expect((await a.send('/academic/subjects/'+subject.id,'PATCH',{...subjectBody,active:false,version:subject.version})).status).toBe(200);
  expect((await a.send('/groups/teachers?subjectId='+subject.id)).data.items).toHaveLength(0);
  expect((await a.send('/groups','POST',{...groupBody,code:'NO_ACTIVE_SOURCE'})).status).toBe(409);
  const fresh=(await a.send('/groups/schemes')).data.items.find(s=>s.id===scheme.id);expect((await a.send('/groups/schemes/'+scheme.id,'PATCH',{code:scheme.code,name:scheme.name,active:false,version:fresh.version})).status).toBe(200);
  expect(await db.classTeachingPlan.count()).toBe(1);expect(await db.groupTeacherAssignment.count()).toBe(1);
  expect((await a.send('/academic/years/'+year.id,'PATCH',{name:year.name,startDate:year.startDate.slice(0,10),endDate:year.endDate.slice(0,10),status:'CLOSED',version:year.version})).status).toBe(200);
 });
 // The end-to-end test also builds ten classes/groups, seeds 5000 pupils and
 // parses/validates the workbook. Allow slower CI runners time for that setup;
 // the server's 10-second transaction limit and confirm timing below stay strict.
 it('handles a 5000-row group allocation atomically within the transaction budget',async()=>{
  const {a,year,schoolClass,scheme,group,teacher,groupBody,student,subject}=await groupFixture(500);
  const classIds=[schoolClass.id],codes=[group.code];
  for(let i=1;i<10;i++){
   const c=(await a.send('/academic/classes','POST',{academicYearId:year.id,code:'7-G'+i,grade:7,label:'G'+i,shift:'MORNING',capacity:500,mainRoomId:null})).data;classIds.push(c.id);
   await fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:c.id,subjectId:subject.id,schemeId:scheme.id,mode:'LEVEL_GROUP',startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}});
   const g=await a.send('/groups','POST',{...groupBody,code:'LEVEL'+(i+1)});expect(g.status).toBe(201);codes.push(g.data.code);
  }
  await migration.query(`INSERT INTO "Student" ("id","schoolId","studentNo","lastName","firstName","birthDate","status") SELECT gen_random_uuid(),'school','MAKTAB'||n,'Suniy','GroupBulk_'||n,DATE '2013-01-15','ACTIVE'::"StudentStatus" FROM generate_series(2,5000) n`);
  await migration.query(`INSERT INTO "ClassEnrollment" ("id","schoolId","studentId","classId","startDate","endDate") SELECT gen_random_uuid(),'school',s."id",($1::uuid[])[((substring(s."studentNo" from 7)::int-1)/500)+1],DATE '2026-09-01',DATE '2027-06-01' FROM "Student" s WHERE s."firstName" LIKE 'GroupBulk_%'`,[classIds]);
  const rows=Array.from({length:5000},(_,i)=>i===0?groupRow(student,codes[0]):['MAKTAB'+(i+1),'Suniy','GroupBulk_'+(i+1),'',codes[Math.floor(i/500)]]);
  // Reproduce the post-import planner state: pupil/enrollment statistics are
  // fresh while membership statistics still describe the empty table. This used
  // to turn the roster join into 25 million comparisons and expire its transaction.
  await migration.query('ALTER TABLE "GroupMember" SET (autovacuum_enabled=false); ANALYZE "GroupMember"');
  try {
  const uploaded=await groupFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'groups')),scheme.id);expect(uploaded.status).toBe(201);expect(uploaded.data.status).toBe('READY');
  const started=performance.now(),saved=await a.send('/imports/groups/'+uploaded.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(5000);expect(performance.now()-started).toBeLessThan(10000);console.info('5000-group confirmation request: '+Math.round(performance.now()-started)+' ms');
  expect(await db.groupMember.count()).toBe(5000);expect(await db.student.count()).toBe(5000);expect(await db.classEnrollment.count()).toBe(5000);expect((await db.groupMember.groupBy({by:['groupId'],_count:true})).every(r=>r._count===500)).toBe(true);
  await migration.query('ANALYZE "Student"; ANALYZE "ClassEnrollment"');
  const relation=require('../apps/api/dist/group-rules').rosterRelation('school',scheme.id,new Date(groupToday()),{q:''});
  const explained=(await migration.query('EXPLAIN (ANALYZE, FORMAT JSON) SELECT s."id",g."code" '+relation.text,relation.values)).rows[0]['QUERY PLAN'][0].Plan;
  const rejectedPairs=(plan:any):number=>(plan['Rows Removed by Join Filter']||0)*(plan['Actual Loops']||0)+(plan.Plans||[]).reduce((sum:number,child:any)=>sum+rejectedPairs(child),0);
  // Bound actual join work, independent of CI CPU speed or elapsed-time noise.
  expect(rejectedPairs(explained),'Roster must not compare all pupils with all memberships').toBeLessThan(500_000);
  // Keep the public 500 response private while exposing only a non-sensitive
  // database error code in this synthetic regression's assertion diagnostics.
  const service=app.get(require('../apps/api/dist/groups').GroupService),roster=service.roster.bind(service);
  let failureCode:string|undefined;
  vi.spyOn(service,'roster').mockImplementationOnce(async(...args:unknown[])=>{
   try{return await roster(...args);}catch(error){
    const e=error as {code?:unknown;meta?:{code?:unknown};message?:unknown};
    failureCode=[e.code,e.meta?.code].filter(code=>typeof code==='string'&&/^(?:P\d{4}|[0-9A-Z]{5})$/.test(code)).join('/')||'UNKNOWN';
    if(typeof e.message==='string'&&/transaction.*(?:closed|expired)|timed out/i.test(e.message))failureCode+=':TRANSACTION_EXPIRED';
    throw error;
   }
  });
  const response=await a.send('/groups/schemes/'+scheme.id+'/roster?page=200');expect(response.status,JSON.stringify({message:response.data.message,failureCode})).toBe(200);const last=response.data;expect(last.total).toBe(5000);expect(last.items).toHaveLength(25);expect(last.hasNext).toBe(false);
  expect(last.items.map((row:any)=>row.studentNo)).toEqual(Array.from({length:25},(_,i)=>'MAKTAB'+(4976+i)));
  } finally {await migration.query('ALTER TABLE "GroupMember" RESET (autovacuum_enabled)');}
 },60_000);
 it('denies foreign-school IDs/cursors and writes without exposing their pupils or groups',async()=>{
  const {a,year,scheme,group,student,subject,schoolClass}=await groupFixture();const schoolId='group-foreign-'+randomUUID();// This isolated test temporarily permits a second synthetic school to prove service scoping beyond the production singleton guard.
  await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{await fixtures.school.create({data:{id:schoolId}});
  const y=await fixtures.academicYear.create({data:{schoolId,name:'Suniy boshqa maktab',startDate:new Date('2026-09-01'),endDate:new Date('2027-05-31'),status:'ACTIVE'}}),s=await fixtures.subject.create({data:{schoolId,code:'SECRET_SUBJECT',name:'Boshqa maktab fani'}}),c=await fixtures.schoolClass.create({data:{schoolId,academicYearId:y.id,code:'FOREIGN7',grade:7,label:'Z',shift:'MORNING',capacity:30}});
  const sc=await fixtures.groupScheme.create({data:{schoolId,academicYearId:y.id,subjectId:s.id,code:'FOREIGN_SCHEME',name:'Boshqa maktab sxemasi',mode:'LEVEL_GROUP',startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}}),g=await fixtures.teachingGroup.create({data:{schoolId,schemeId:sc.id,code:'FOREIGN_GROUP',name:'Boshqa maktab guruhi',capacity:30,startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}}),p=await fixtures.student.create({data:{schoolId,studentNo:'FOREIGN1',lastName:'PrivateOtherSchool',firstName:'Synthetic'}});
  for(const path of ['/groups/'+g.id,'/groups/'+g.id+'/history','/groups/schemes/'+sc.id+'/roster','/groups/schemes/'+sc.id+'/deletion'])expect((await a.send(path)).status).toBe(404);
  for(const path of ['/groups?schemeId='+sc.id,'/groups/schemes?academicYearId='+y.id,'/groups/plans?classId='+c.id,'/groups?cursor='+g.id,'/groups/schemes?cursor='+sc.id]){const result=await a.send(path);expect(result.status).toBe(200);expect(JSON.stringify(result.data)).not.toContain('FOREIGN');expect(result.data.items).toHaveLength(0);}
  expect((await a.send('/groups/schemes/'+sc.id+'/delete','POST',{version:sc.version,reason:'Suniy begona maktab'})).status).toBe(404);
  expect((await a.send('/groups/schemes/defaults','POST',{academicYearId:year.id,subjectId:s.id,mode:'LEVEL_GROUP',classIds:[schoolClass.id]})).status).toBe(404);
  expect((await a.send('/groups/plans?subjectId='+s.id)).status).toBe(404);
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[p.id]))).status).toBe(409);
  expect((await a.send('/groups/'+g.id+'/members','POST',membersBody(g,[student.id]))).status).toBe(404);
  const uploaded=await groupFile(a,await xlsx.zipParts(xlsx.templateParts([['FOREIGN1','Foreign','Student','',group.code]],'groups')),scheme.id);expect(uploaded.data.status).toBe('INVALID');expect(await db.groupMember.count()).toBe(0);
  }finally{for(const table of ['TeachingGroup','GroupScheme','SchoolClass','Subject','AcademicYear','Student','StudentNumberCounter','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',[schoolId]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"='school')`);}
 });
 it('rolls back import/audit together and rechecks the session version after parsing',async()=>{
  const {a,scheme,group,student}=await groupFixture(),bytes=await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups')),uploaded=await groupFile(a,bytes,scheme.id);
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT deny_group_import_audit CHECK ("action"<>'GROUP_IMPORT_COMPLETED') NOT VALID`);
  try{expect((await a.send('/imports/groups/'+uploaded.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.groupMember.count()).toBe(0);expect((await db.groupImport.findUnique({where:{id:uploaded.data.id}})).status).toBe('READY');}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT deny_group_import_audit');}
  expect((await a.send('/imports/groups/'+uploaded.data.id+'/confirm','POST',{version:1})).status).toBe(201);
  const academic=app.get(require('../apps/api/dist/academic').AcademicService),real=academic.write.bind(academic);
  vi.spyOn(academic,'write').mockImplementationOnce(async(req:any,work:any)=>{await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE "id"=$1',[directorId]);return real(req,work);});
  expect((await groupFile(a,bytes,scheme.id)).status).toBe(403);
 });
 it('wipes multipart buffers on both successful and failed parsing',async()=>{
  const {a,scheme,group,student}=await groupFixture(),service=app.get(require('../apps/api/dist/group-import').GroupImportService),real=service.upload.bind(service),captured:Buffer[]=[];
  vi.spyOn(service,'upload').mockImplementation(async(req:any,file:any,id:any)=>{captured.push(file.buffer);return real(req,file,id);});
  expect((await groupFile(a,Buffer.from('not-xlsx'),scheme.id)).status).toBe(400);expect((await groupFile(a,await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups')),scheme.id)).status).toBe(201);expect(captured).toHaveLength(2);expect(captured.every(b=>b.every(n=>n===0))).toBe(true);
 });
 it('protects active teacher sources and year/subject/class metadata with safe domain errors',async()=>{
  const {a,year,schoolClass,subject,teacher}=await groupFixture();
  expect((await a.send('/staff/'+teacher.id+'/archive','POST',{version:teacher.version,endDate:groupToday(),reason:'Suniy archive testing'})).status).toBe(409);
  expect((await a.send('/staff/'+teacher.id,'PATCH',{...staffBody,subjectIds:[],version:teacher.version})).status).toBe(409);
  expect((await a.send('/academic/subjects/'+subject.id,'PATCH',{...subjectBody,active:false,version:subject.version})).status).toBe(409);
  expect((await a.send('/academic/classes/'+schoolClass.id,'PATCH',{code:schoolClass.code,grade:7,label:'A',shift:'MORNING',capacity:500,mainRoomId:null,active:false,version:schoolClass.version})).status).toBe(409);
  expect((await a.send('/academic/years/'+year.id,'PATCH',{name:year.name,startDate:year.startDate.slice(0,10),endDate:year.endDate.slice(0,10),status:'CLOSED',version:year.version})).status).toBe(409);
  expect((await db.staffProfile.findUnique({where:{id:teacher.id}})).active).toBe(true);
 });
 it('requires director authorization on every group/read/history/file/write route',async()=>{
  const id=randomUUID(),read=['/groups','/groups/plans','/groups/schemes','/groups/teachers?subjectId='+id,'/groups/'+id,'/groups/'+id+'/history','/groups/schemes/'+id+'/roster','/groups/schemes/'+id+'/deletion','/imports/groups/current?schemeId='+id,'/imports/groups/'+id];
  const writes=['/groups','/groups/schemes','/groups/schemes/defaults','/groups/schemes/'+id+'/delete','/groups/plans','/groups/plans/'+id+'/end','/groups/'+id+'/teacher','/groups/'+id+'/members','/groups/'+id+'/members/move','/groups/'+id+'/members/end','/imports/groups/'+id+'/confirm','/imports/groups/'+id+'/cancel'];
  const anonymous=new Agent();await anonymous.prepare();for(const path of read)expect((await anonymous.send(path)).status).toBe(401);for(const path of writes)expect((await anonymous.send(path,'POST',{})).status).toBe(401);
  expect((await domainFixtureFetch(fixtures,base+'/api/imports/groups/template')).status).toBe(401);
  await enrolled();const raw=token(),teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);
  try{for(const role of ['TEACHER','ASSISTANT','ACCOUNTANT','PARENT','STUDENT']){await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',[role,teacherId]);for(const path of read)expect((await other.send(path)).status).toBe(403);for(const path of writes)expect((await other.send(path,'POST',{})).status).toBe(403);const r=await domainFixtureFetch(fixtures,base+'/api/imports/groups/template',{headers:{cookie:[...other.cookies].map(([k,v])=>`${k}=${v}`).join('; ')}});expect(r.status).toBe(403);}}
  finally{await migration.query('UPDATE "User" SET "role"=\'TEACHER\' WHERE "id"=$1',[teacherId]);}
 });
 it('creates source plans/group/teacher and pupil membership without altering permanent pupil/class/contact identity',async()=>{
  const {a,scheme,group,teacher,student}=await groupFixture();const before=await db.student.findUnique({where:{id:student.id}}),classes=await db.classEnrollment.findMany(),contacts=await db.studentGuardian.findMany(),users=await db.user.count();
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))).status).toBe(201);
  const list=(await a.send('/groups/schemes/'+scheme.id+'/roster')).data;expect(list.total).toBe(1);expect(list.items[0]).toMatchObject({studentNo:student.studentNo,groupId:group.id,classCode:'7-A'});expect(Object.keys(list.items[0]).sort()).toEqual(['classCode','endDate','firstName','groupCode','groupId','id','lastName','middleName','startDate','status','studentNo']);
  const detail=(await a.send('/groups/'+group.id)).data;expect(detail.members).toBe(1);expect(detail.teachers[0].teacher).toEqual(expect.objectContaining({id:teacher.id}));expect(JSON.stringify(detail)).not.toContain(staffBody.phone);expect(JSON.stringify(list)).not.toContain(guardianBody.phone);expect(JSON.stringify(list)).not.toContain(studentBody.birthDate);
  expect(await db.student.findUnique({where:{id:student.id}})).toEqual(before);expect(await db.classEnrollment.findMany()).toEqual(classes);expect(await db.studentGuardian.findMany()).toEqual(contacts);expect(await db.user.count()).toBe(users);
  const record=await db.auditEvent.findFirst({where:{action:'GROUP_MEMBERS_ADDED',entityId:group.id}});expect(record.actorId).toBe(directorId);expect(record.after.studentIds).toEqual([student.id]);expect(JSON.stringify(record.after)).not.toContain(guardianBody.phone);
 });
 it('supports mixed 7/8/9 level groups and one-class internal groups with separate subject memberships',async()=>{
  const {a,year,schoolClass,scheme,group,student,subject,teacher}=await groupFixture();
  // A second independent scheme uses another fan, so the pupil can join both.
  const other=(await a.send('/academic/subjects','POST',{code:'ENG',name:'Suniy ingliz tili'})).data;
  const t=await createStaff(a,{employeeNo:'00002',subjectIds:[other.id]});const classes=[schoolClass];
  for(const grade of [8,9])classes.push((await a.send('/academic/classes','POST',{...classFields,code:grade+'-A',grade,label:'A',academicYearId:year.id,capacity:25})).data);
  const s=await a.send('/groups/schemes','POST',{...groupDates,academicYearId:year.id,subjectId:other.id,code:'MIXED',name:'Suniy aralash',mode:'LEVEL_GROUP',classIds:classes.map(c=>c.id)});expect(s.status).toBe(201);
  const g=(await a.send('/groups','POST',{...groupDates,schemeId:s.data.id,code:'MIX1',name:'Suniy mixed',level:'1',capacity:20,teacherId:t.id})).data;
  const pupils=[student];for(const c of classes.slice(1)){const p=await createStudent(a);pupils.push((await admitStudent(a,p,c)).data.student);}
  expect((await a.send('/groups/'+g.id+'/members','POST',membersBody(g,pupils.map(p=>p.id)))).status).toBe(201);expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))).status).toBe(201);
  expect((await a.send('/groups/schemes/'+s.data.id+'/roster')).data.items.map((r:any)=>r.classCode)).toEqual(['7-A','8-A','9-A']);
  expect((await a.send('/groups/schemes','POST',{...groupDates,academicYearId:year.id,subjectId:other.id,code:'BAD',name:'Bad',mode:'INTERNAL_GROUP',classIds:classes.map(c=>c.id)})).data.code).toBe('GROUP_INTERNAL');
  const third=(await a.send('/academic/subjects','POST',{code:'INFO',name:'Suniy informatika'})).data;const internal=await a.send('/groups/schemes','POST',{...groupDates,academicYearId:year.id,subjectId:third.id,code:'INTERNAL',name:'Ichki',mode:'INTERNAL_GROUP',classIds:[schoolClass.id]});expect(internal.status).toBe(201);
 });
 it('separates whole-class plans from grouped modes and prevents overlapping class/subject periods',async()=>{
  const {a,year,schoolClass,subject,teacher,body,scheme}=await groupFixture();const another=(await a.send('/academic/classes','POST',{...classFields,code:'7-B',label:'B',academicYearId:year.id})).data;
  const b={...groupDates,classId:another.id,subjectId:subject.id,teacherId:teacher.id};const p=await a.send('/groups/plans','POST',b);expect(p.status).toBe(201);expect(p.data.mode).toBe('WHOLE_CLASS');expect(p.data.schemeId).toBeNull();expect(p.data.teacher.phone).toBeUndefined();
  expect((await a.send('/groups/plans','POST',b)).status).toBe(409);expect((await a.send('/groups/schemes','POST',{...body,code:'OVERLAP',classIds:[another.id]})).data.code).toBe('GROUP_OVERLAP');
  expect((await a.send('/groups/plans','POST',{...b,classId:schoolClass.id})).data.code).toBe('GROUP_OVERLAP');
  const end=await a.send('/groups/plans/'+p.data.id+'/end','POST',{version:0,date:groupToday(),reason:'Suniy rejim almashish'});expect(end.status).toBe(201);const dates={startDate:groupToday(),endDate:groupDates.endDate};
  expect((await a.send('/groups/schemes','POST',{...body,...dates,code:'REPLACED',classIds:[another.id]})).status).toBe(201);expect(await db.classTeachingPlan.count({where:{classId:another.id}})).toBe(2);
 });
 it('rejects malformed fields, forged ownership/roles, CSRF/origin, inactive sources and wrong subject teachers',async()=>{
  const {a,body,groupBody,scheme,group,student,teacher}=await groupFixture();
  for(const extra of [{schoolId:'other'},{actorId:directorId},{role:'DIRECTOR'},{permission:'ALL'},{classIds:[]},{classIds:[randomUUID()]},{classIds:[body.classIds[0],body.classIds[0]]},{mode:'WHOLE_CLASS'},{startDate:'2026-02-30'},{endDate:'2099-05-31'},{startDate:'2027-05-31',endDate:'2026-09-01'}])expect((await a.send('/groups/schemes','POST',{...body,code:'NEW',...extra})).status).not.toBe(201);
  for(const extra of [{teacherId:teacherId},{teacherId:randomUUID()},{schemeId:randomUUID()},{capacity:0},{capacity:501},{schoolId:'other'},{userId:teacherId},{code:'../escape'}])expect((await a.send('/groups','POST',{...groupBody,code:'NEW',...extra})).status).not.toBe(201);
  expect((await a.send('/groups/'+group.id+'/members','POST',{...membersBody(group,[student.id]),studentIds:[student.id,student.id]})).status).toBe(400);expect((await a.send('/groups/'+group.id+'/members','POST',{...membersBody(group,[student.id]),schoolId:'other'})).status).toBe(400);
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]),{'x-csrf-token':''})).status).toBe(403);expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]),{origin:'https://evil.invalid'})).status).toBe(403);
  expect((await a.send('/groups/teachers?subjectId='+body.subjectId+'&schoolId=other')).status).toBe(400);expect((await a.send('/groups/schemes/'+scheme.id+'/roster?limit=1000')).status).toBe(400);expect((await a.send('/groups/schemes/'+scheme.id+'/roster?studentId='+student.id)).status).toBe(400);
  await db.session.updateMany({where:{userId:directorId},data:{expiresAt:new Date(Date.now()-1)}});expect((await a.send('/groups')).status).toBe(401);
 });
 it('enforces aggregate capacity and rolls back an entire manual batch when one pupil is invalid',async()=>{
  const {a,group,schoolClass,student}=await groupFixture(1);const p=(await admitStudent(a,await createStudent(a),schoolClass)).data.student;
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id,p.id]))).data.code).toBe('GROUP_CAPACITY');expect(await db.groupMember.count()).toBe(0);
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id,randomUUID()]))).status).toBe(409);expect(await db.groupMember.count()).toBe(0);
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))).status).toBe(201);
  const now=(await a.send('/groups/'+group.id)).data;expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(now,[p.id]))).data.code).toBe('GROUP_CAPACITY');expect(await db.groupMember.count()).toBe(1);
 });
 it('prevents concurrent double assignments and stale group edits',async()=>{
  const {a,group,student,groupBody}=await groupFixture();const other=(await a.send('/groups','POST',{...groupBody,code:'LEVEL2',name:'Daraja 2'})).data;
  const result=await Promise.all([a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id])),a.send('/groups/'+other.id+'/members','POST',membersBody(other,[student.id]))]);expect(result.map(r=>r.status).sort()).toEqual([201,409]);expect(await db.groupMember.count()).toBe(1);
  const winner=result[0].status===201?group:other;expect((await a.send('/groups/'+winner.id,'PATCH',{version:winner.version,code:winner.code,name:winner.name,level:winner.level,capacity:winner.capacity,active:true})).status).toBe(409);
 });
 it('moves and ends memberships on one boundary while keeping history and class identity',async()=>{
  const {a,group,groupBody,student,scheme}=await groupFixture();await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));const from=(await a.send('/groups/'+group.id)).data,to=(await a.send('/groups','POST',{...groupBody,code:'LEVEL2',name:'Daraja 2'})).data;
  const moved=await a.send('/groups/'+to.id+'/members/move','POST',{...membersBody(to,[student.id],groupToday()),fromGroupId:from.id,fromVersion:from.version});expect(moved.status).toBe(201);const history=await db.groupMember.findMany({where:{studentId:student.id},orderBy:{startDate:'asc'}});expect(history).toHaveLength(2);expect(history[0].endDate.toISOString().slice(0,10)).toBe(groupToday());expect(history[1].startDate.toISOString().slice(0,10)).toBe(groupToday());
  expect((await a.send('/groups/schemes/'+scheme.id+'/roster?date=2026-09-01')).data.items[0].groupId).toBe(from.id);expect((await a.send('/groups/schemes/'+scheme.id+'/roster')).data.items[0].groupId).toBe(to.id);
  const current=(await a.send('/groups/'+to.id)).data;expect((await a.send('/groups/'+to.id+'/members/end','POST',membersBody(current,[student.id],groupToday()))).status).toBe(201);expect((await a.send('/groups/schemes/'+scheme.id+'/roster?state=UNASSIGNED')).data.total).toBe(1);
  const h=(await a.send('/groups/'+to.id+'/history')).data;expect(h.total).toBe(1);expect(h.items[0].student.studentNo).toBe(student.studentNo);expect(h.items[0].plan.schoolClass.code).toBe('7-A');expect(JSON.stringify(h)).not.toContain(guardianBody.phone);
 });
 it('closes memberships automatically when pupil class/status or source teaching plan changes',async()=>{
  const {a,year,group,scheme,student}=await groupFixture();await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));const target=(await a.send('/academic/classes','POST',{...classFields,code:'7-B',label:'B',academicYearId:year.id})).data;
  expect((await admitStudent(a,student,target,groupToday())).status).toBe(201);expect((await db.groupMember.findFirst({where:{studentId:student.id}})).endDate.toISOString().slice(0,10)).toBe(groupToday());expect((await a.send('/groups/'+group.id)).data.members).toBe(0);
  const p=await createStudent(a),first=scheme.plans[0].schoolClass;const active=(await admitStudent(a,p,first)).data.student,g=(await a.send('/groups/'+group.id)).data;await a.send('/groups/'+g.id+'/members','POST',membersBody(g,[active.id]));expect((await a.send('/students/'+active.id+'/state','POST',{version:active.version,status:'WITHDRAWN',date:groupToday(),reason:'Suniy chiqarish'})).status).toBe(201);expect((await a.send('/groups/'+g.id)).data.members).toBe(0);
  const next=(await admitStudent(a,await createStudent(a),first)).data.student,g2=(await a.send('/groups/'+group.id)).data;await a.send('/groups/'+g2.id+'/members','POST',membersBody(g2,[next.id]));expect((await a.send('/groups/plans/'+scheme.plans[0].id+'/end','POST',{version:0,date:groupToday(),reason:'Suniy rejim yakunlash'})).status).toBe(201);expect((await a.send('/groups/'+group.id)).data.members).toBe(0);expect((await a.send('/groups/schemes/'+scheme.id+'/roster')).data.total).toBe(0);
 });
 it('preserves teacher assignment history, denies wrong teachers and prevents archiving a populated group',async()=>{
  const {a,group,student,subject,teacher}=await groupFixture();await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));const current=(await a.send('/groups/'+group.id)).data;
  expect((await a.send('/groups/'+group.id,'PATCH',{version:current.version,code:group.code,name:group.name,level:group.level,capacity:group.capacity,active:false})).data.code).toBe('GROUP_IN_USE');
  const other=await createStaff(a,{employeeNo:'00002',subjectIds:[subject.id]});expect((await a.send('/groups/'+group.id+'/teacher','POST',{version:current.version,teacherId:other.id,date:groupToday(),reason:'Suniy oqituvchi almashdi'})).status).toBe(201);
  const detail=(await a.send('/groups/'+group.id)).data;expect(detail.teachers).toHaveLength(2);expect(detail.teachers[0].teacher.id).toBe(other.id);expect(detail.teachers[1].teacher.id).toBe(teacher.id);expect(detail.teachers[1].endDate.slice(0,10)).toBe(groupToday());
  await expect(db.staffProfile.update({where:{id:other.id},data:{active:false}})).rejects.toBeDefined();await expect(db.staffSubject.updateMany({where:{staffId:other.id},data:{active:false}})).rejects.toBeDefined();await expect(db.subject.update({where:{id:subject.id},data:{active:false}})).rejects.toBeDefined();
 });
 it('fails closed and rolls back members/version when required audit fails',async()=>{
  const {a,group,student}=await groupFixture();await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT group_audit_reject CHECK ("action"<>\'GROUP_MEMBERS_ADDED\') NOT VALID');
  try{const r=await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));expect(r.status).toBe(500);expect(r.data).toEqual({message:'Amal bajarilmadi.'});expect(await db.groupMember.count()).toBe(0);expect((await db.teachingGroup.findUnique({where:{id:group.id}})).version).toBe(group.version);}
  finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT group_audit_reject');}
 });
 it('enforces runtime DB scopes, immutable sources, capacity/overlap and no deletion/truncation',async()=>{
  const {a,group,scheme,student,groupBody}=await groupFixture(1);await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));const m=await db.groupMember.findFirst();
  for(const table of ['GroupScheme','ClassTeachingPlan','TeachingGroup','GroupTeacherAssignment','GroupMember']){await expect(db.$executeRawUnsafe('DELETE FROM "'+table+'"')).rejects.toBeDefined();await expect(db.$executeRawUnsafe('TRUNCATE "'+table+'"')).rejects.toBeDefined();}
  await expect(db.groupMember.update({where:{id:m.id},data:{schoolId:'foreign'}})).rejects.toBeDefined();await expect(db.groupMember.update({where:{id:m.id},data:{studentId:randomUUID()}})).rejects.toBeDefined();await expect(db.groupMember.update({where:{id:m.id},data:{endDate:new Date('2099-01-01')}})).rejects.toBeDefined();
  await expect(db.groupMember.create({data:{...m,id:randomUUID()}})).rejects.toBeDefined();await expect(db.teachingGroup.update({where:{id:group.id},data:{schemeId:randomUUID()}})).rejects.toBeDefined();
  await expect(db.classTeachingPlan.create({data:{schoolId:'school',classId:scheme.plans[0].classId,subjectId:scheme.subjectId,schemeId:scheme.id,mode:'LEVEL_GROUP',startDate:new Date(groupDates.startDate),endDate:new Date('2027-06-01')}})).rejects.toBeDefined();
  await expect(db.groupMember.create({data:{...m,id:randomUUID(),schoolId:'foreign'}})).rejects.toBeDefined();
 });
 it('previews encrypted assignments, confirms atomically/idempotently and repeats as unchanged',async()=>{
  const {a,scheme,group,student}=await groupFixture();const bytes=await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups'));expect(await xlsx.parseInWorker(bytes,'groups')).toEqual([groupRow(student,group.code)]);
  const upload=await groupFile(a,bytes,scheme.id);expect(upload.status).toBe(201);expect(upload.data.status).toBe('READY');expect(await db.groupMember.count()).toBe(0);const stored=await db.groupImport.findUnique({where:{id:upload.data.id}});expect(stored.encryptedPreview).not.toContain(student.studentNo);
  const preview=(await a.send('/imports/groups/'+upload.data.id)).data;expect(preview.items).toEqual([{row:2,studentNo:student.studentNo,lastName:student.lastName,firstName:student.firstName,middleName:student.middleName||'',groupCode:group.code,startDate:'2026-09-01',endDate:'2027-06-01'}]);expect(JSON.stringify(preview)).not.toContain(guardianBody.phone);
  const results=await Promise.all([a.send('/imports/groups/'+upload.data.id+'/confirm','POST',{version:1}),a.send('/imports/groups/'+upload.data.id+'/confirm','POST',{version:1})]);expect(results[0].data).toEqual(results[1].data);expect(results[0].data.accepted).toBe(1);expect(await db.groupMember.count()).toBe(1);expect((await db.groupImport.findUnique({where:{id:upload.data.id}})).encryptedPreview).toBeNull();
  const again=await groupFile(a,bytes,scheme.id);expect(again.data.status).toBe('READY');expect((await a.send('/imports/groups/'+again.data.id+'/confirm','POST',{version:1})).data).toMatchObject({accepted:0,unchanged:1});
 });
 it('rejects invalid rows, conflicting existing groups and aggregate import capacity without saving partial rows',async()=>{
  const {a,scheme,group,student,schoolClass}=await groupFixture(1);const second=(await admitStudent(a,await createStudent(a),schoolClass)).data.student;
  for(const rows of [[groupRow(student,group.code),groupRow(second,group.code)],[groupRow(student,group.code),['ABSENT','Suniy','Missing','',group.code]],[[student.studentNo,'Wrong identity',student.firstName,'',group.code]],[groupRow(student,group.code),groupRow(student,group.code)]]){
   const upload=await groupFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'groups')),scheme.id);expect(upload.data.status).toBe('INVALID');expect((await a.send('/imports/groups/'+upload.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.groupMember.count()).toBe(0);
  }
 });
 it('binds imports to exact actor/session, expires/cancels safely and rechecks changed group versions',async()=>{
  const {a,scheme,group,student}=await groupFixture();const bytes=await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups')),upload=await groupFile(a,bytes,scheme.id);const raw=token(),actor=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:actor.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);
  for(const [path,method] of [['/imports/groups/'+upload.data.id,'GET'],['/imports/groups/'+upload.data.id+'/confirm','POST'],['/imports/groups/'+upload.data.id+'/cancel','POST']])expect((await other.send(path,method,method==='POST'?{version:1}:undefined)).status).toBe(404);
  expect((await a.send('/groups/'+group.id,'PATCH',{version:group.version,code:group.code,name:'Yangilangan suniy',level:group.level,capacity:group.capacity,active:true})).status).toBe(200);expect((await a.send('/imports/groups/'+upload.data.id+'/confirm','POST',{version:1})).data.code).toBe('IMPORT_CHANGED');expect(await db.groupMember.count()).toBe(0);
  const again=await groupFile(a,bytes,scheme.id);expect((await a.send('/imports/groups/'+again.data.id+'/cancel','POST',{version:1})).status).toBe(201);expect((await a.send('/imports/groups/'+again.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect((await db.groupImport.findUnique({where:{id:again.data.id}})).encryptedPreview).toBeNull();
  await fixtures.groupImport.update({where:{id:upload.data.id},data:{expiresAt:new Date(Date.now()-1)}});expect((await a.send('/imports/groups/'+upload.data.id)).status).toBe(410);
 });
 it('rejects forged spreadsheets, formulas, macros and non-Excel types while wiping upload buffers',async()=>{
  const {a,scheme,group,student}=await groupFixture();const valid=await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups'));
  for(const [bytes,name] of [[valid,'groups.csv'],[Buffer.from('pretend excel'),'groups.xlsx'],[await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'students')),'groups.xlsx']] as const)expect((await groupFile(a,bytes,scheme.id,name)).status).toBe(400);
  const formula=xlsx.templateParts([groupRow(student,group.code)],'groups');formula['xl/worksheets/sheet2.xml']=formula['xl/worksheets/sheet2.xml'].replace('<is>','<f>1+1</f><is>');expect((await groupFile(a,await xlsx.zipParts(formula),scheme.id)).data.code).toBe('IMPORT_STRUCTURE');
  const macro=xlsx.templateParts([groupRow(student,group.code)],'groups');macro['xl/vbaProject.bin']='unsafe';expect((await groupFile(a,await xlsx.zipParts(macro),scheme.id)).data.code).toBe('IMPORT_STRUCTURE');
 });
 it('restores import slots after parser errors and enforces shared parallel/rate limits',async()=>{
  const {a,scheme,group,student}=await groupFixture(),service=app.get(require('../apps/api/dist/group-import').GroupImportService),slots=app.get(require('../apps/api/dist/import-upload').ImportUploadSlots),session=await db.session.findFirst({where:{userId:directorId}}),actor=await db.user.findUnique({where:{id:directorId}}),req={actor,sessionId:session.id};
  const bytes=await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups'));
  await slots.reserve(req,'teacher');expect((await groupFile(a,bytes,scheme.id)).status).toBe(429);slots.release(req);
  expect((await groupFile(a,Buffer.from('not zip'),scheme.id)).status).toBe(400);for(let i=0;i<4;i++)expect((await groupFile(a,bytes,scheme.id)).status).toBe(201);expect((await groupFile(a,bytes,scheme.id)).status).toBe(429);
 });
});

async function internalFixture(pupils=4){
 const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,500);
 const subject=(await a.send('/academic/subjects','POST',subjectBody)).data;
 const teachers=[]; for(let i=0;i<5;i++)teachers.push(await createStaff(a,{employeeNo:String(i+1).padStart(5,'0'),subjectIds:[subject.id]}));
 const students=await seedEnrolledStudents(schoolClass,Array(pupils).fill(studentBody.firstName));
 const scheme=(await a.send('/groups/schemes','POST',{academicYearId:year.id,subjectId:subject.id,code:'INTERNAL',name:'Suniy sinf ichida',mode:'INTERNAL_GROUP',classIds:[schoolClass.id],...groupDates})).data;
 const body={schemeId:scheme.id,code:'G1',name:'Guruh 1',capacity:2,teacherId:teachers[0].id,...groupDates};
 return {a,year,schoolClass,subject,teachers,students,scheme,body};
}
const groupUpdate=(g:any,extra:Record<string,unknown>={})=>({code:g.code,name:g.name,level:g.level,capacity:g.capacity,active:g.active,version:g.version,...extra});
describe('internal groups: actual class budget, distinct teachers, deletion and import identity',()=>{
 it('reports zero pupils separately from reserved capacity and refuses empty-class groups at API and database levels',async()=>{
  const {a,scheme,body}=await internalFixture(0),q='?startDate=2026-09-01&endDate=2027-05-31';
  expect((await a.send('/groups/schemes/'+scheme.id+'/availability'+q)).data).toMatchObject({pupils:0,reserved:0,remaining:0});
  const count=await db.auditEvent.count();expect((await a.send('/groups','POST',{...body,capacity:1})).data.code).toBe('GROUP_CLASS_CAPACITY');expect(await db.teachingGroup.count()).toBe(0);expect(await db.auditEvent.count()).toBe(count);
  await expect(db.teachingGroup.create({data:{schoolId:'school',schemeId:scheme.id,code:'RAW_EMPTY',name:'Synthetic empty class',capacity:1,startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}})).rejects.toBeDefined();
 });
 it('reserves 12+12 seats for 24 pupils and refuses a third or an increased capacity',async()=>{
  const {a,scheme,body,teachers}=await internalFixture(24);
  const first=(await a.send('/groups','POST',{...body,capacity:12})).data;
  let budget=(await a.send('/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31')).data;
  expect(budget).toMatchObject({pupils:24,reserved:12,remaining:12});expect(budget.unavailableTeacherIds).toEqual([teachers[0].id]);
  const second=await a.send('/groups','POST',{...body,code:'G2',capacity:12,teacherId:teachers[1].id});expect(second.status).toBe(201);
  expect((await a.send('/groups','POST',{...body,code:'G3',capacity:1,teacherId:teachers[2].id})).data.code).toBe('GROUP_CLASS_CAPACITY');
  expect((await a.send('/groups/'+first.id,'PATCH',groupUpdate(first,{capacity:13}))).data.code).toBe('GROUP_CLASS_CAPACITY');
  budget=(await a.send('/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31')).data;expect(budget.remaining).toBe(0);
  expect((await a.send('/groups/'+first.id,'PATCH',groupUpdate(first,{capacity:6}))).status).toBe(200);
  expect((await a.send('/groups','POST',{...body,code:'G3',capacity:6,teacherId:teachers[2].id})).status).toBe(201);
  expect(await db.teachingGroup.count()).toBe(3);
 });
 it('permits four groups of six for 24 pupils',async()=>{
  const {a,body,teachers}=await internalFixture(24);
  for(let i=0;i<4;i++)expect((await a.send('/groups','POST',{...body,code:'G'+(i+1),capacity:6,teacherId:teachers[i].id})).status).toBe(201);
  expect((await a.send('/groups','POST',{...body,code:'G5',capacity:1,teacherId:teachers[4].id})).data.code).toBe('GROUP_CLASS_CAPACITY');
 });
 it('prevents duplicate internal teachers on create/change and permits the same teacher in another class',async()=>{
  const {a,year,schoolClass,subject,scheme,body,teachers}=await internalFixture();
  const first=(await a.send('/groups','POST',body)).data;
  expect((await a.send('/groups','POST',{...body,code:'G2'})).data.code).toBe('GROUP_TEACHER_DUPLICATE');
  const second=(await a.send('/groups','POST',{...body,code:'G2',teacherId:teachers[1].id})).data;
  expect((await a.send('/groups/'+second.id+'/teacher','POST',{version:second.version,teacherId:teachers[0].id,date:groupToday(),reason:'Suniy boshqa oqituvchi'})).data.code).toBe('GROUP_TEACHER_DUPLICATE');
  expect((await a.send('/groups/'+second.id+'/teacher','POST',{version:second.version,teacherId:teachers[2].id,date:groupToday(),reason:'Suniy boshqa oqituvchi'})).status).toBe(201);
  const another=(await a.send('/academic/classes','POST',{...classFields,code:'7-B',label:'B',academicYearId:year.id})).data;
  await admitStudent(a,await createStudent(a),another);
  const otherScheme=(await a.send('/groups/schemes','POST',{academicYearId:year.id,subjectId:subject.id,code:'OTHER_CLASS',name:'Other',mode:'INTERNAL_GROUP',classIds:[another.id],...groupDates})).data;
  expect((await a.send('/groups','POST',{...body,schemeId:otherScheme.id,capacity:1})).status).toBe(201);
  expect((await a.send('/groups/schemes/'+scheme.id+'/availability?startDate='+groupToday()+'&endDate=2027-05-31&excludeGroupId='+second.id)).data.unavailableTeacherIds).toEqual([teachers[0].id]);
 });
 it('serializes concurrent capacity reservations and checks overlapping rather than disjoint periods',async()=>{
  const {a,body,teachers}=await internalFixture(2);
  const results=await Promise.all([a.send('/groups','POST',body),a.send('/groups','POST',{...body,code:'G2',teacherId:teachers[1].id})]);expect(results.map(r=>r.status).sort()).toEqual([201,409]);
  expect((await a.send('/groups','POST',{...body,code:'LATER',capacity:2,teacherId:teachers[2].id,startDate:'2027-06-01',endDate:'2027-06-02'})).status).toBe(400);
 });
 it('enforces capacity and duplicate teacher rules even through direct runtime database writes',async()=>{
  const {a,scheme,body,teachers}=await internalFixture();const first=(await a.send('/groups','POST',body)).data;
  const second=(await a.send('/groups','POST',{...body,code:'G2',capacity:1,teacherId:teachers[1].id})).data;
  const data={schoolId:'school',schemeId:scheme.id,code:'BAD',name:'Bad',capacity:2,startDate:new Date(groupDates.startDate),endDate:new Date('2027-06-01')};
  await expect(db.teachingGroup.create({data})).rejects.toBeDefined();
  await expect(db.teachingGroup.update({where:{id:first.id},data:{capacity:4}})).rejects.toBeDefined();
  const third=await db.teachingGroup.create({data:{...data,code:'RAW',capacity:1}});
  await expect(db.groupTeacherAssignment.create({data:{schoolId:'school',groupId:third.id,teacherId:teachers[0].id,startDate:new Date(groupToday()),endDate:new Date('2027-06-01')}})).rejects.toBeDefined();
  expect(await db.teachingGroup.count()).toBe(3);expect(await db.groupTeacherAssignment.count()).toBe(2);
 });
 it('deletes empty groups, frees their budget and keeps an auditable teacher history',async()=>{
  const {a,scheme,body}=await internalFixture();const g=(await a.send('/groups','POST',body)).data;
  const deleted=await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy notogri guruhni bekor qilish'});expect(deleted.status).toBe(201);expect(deleted.data.deletedAt).toBeTruthy();
  expect((await a.send('/groups?schemeId='+scheme.id)).data.items).toHaveLength(0);
  const history=(await a.send('/groups/'+g.id)).data;expect(history.teachers).toHaveLength(1);expect(history.teachers[0].startDate.slice(0,10)).toBe('2026-09-01');expect(history.teachers[0].endDate.slice(0,10)).toBe(groupToday());
  expect((await a.send('/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31')).data.remaining).toBe(4);
  expect((await a.send('/groups/'+g.id,'PATCH',groupUpdate(g))).status).toBe(404);
  const record=await db.auditEvent.findFirst({where:{action:'TEACHING_GROUP_DELETED',entityId:g.id}});expect(record.before).toMatchObject({code:g.code,capacity:2,startDate:'2026-09-01',endDate:'2027-06-01',teacherAssignments:[{teacherId:body.teacherId,startDate:'2026-09-01',endDate:'2027-06-01'}]});expect(record.after).toMatchObject({deleted:true,teacherAssignmentsEnded:1,teacherAssignmentsCancelled:0,date:groupToday()});expect(record.reason).toBe('Suniy notogri guruhni bekor qilish');
  await expect(db.teachingGroup.delete({where:{id:g.id}})).rejects.toBeDefined();
  await expect(db.teachingGroup.update({where:{id:g.id},data:{active:true,deletedAt:null}})).rejects.toBeDefined();
 });
 it('rejects occupied deletion, allows ended pupil history and rolls back deletion if audit fails',async()=>{
  const {a,group,student}=await groupFixture();await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));let g=(await a.send('/groups/'+group.id)).data;
  expect((await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy tarixni saqlash'})).data.code).toBe('GROUP_DELETE_USED');
  await a.send('/groups/'+g.id+'/members/end','POST',membersBody(g,[student.id],groupToday()));g=(await a.send('/groups/'+g.id)).data;
  const deletion=await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy tarixni saqlash'});expect(deletion.status).toBe(201);expect(deletion.data.deletedAt).toBeTruthy();expect(await db.groupMember.count({where:{groupId:g.id}})).toBe(1);expect((await a.send('/groups/'+g.id+'/history')).data.items).toHaveLength(1);

  const unused=(await a.send('/groups','POST',{schemeId:g.schemeId,code:'UNUSED',name:'Unused',capacity:5,teacherId:g.teachers[0].teacher.id,...groupDates})).data;
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_delete_audit CHECK ("action"<>'TEACHING_GROUP_DELETED') NOT VALID`);
  try {expect((await a.send('/groups/'+unused.id+'/delete','POST',{version:unused.version,reason:'Suniy audit qaytishi'})).status).toBe(500);expect((await db.teachingGroup.findUnique({where:{id:unused.id}})).deletedAt).toBeNull();expect((await db.groupTeacherAssignment.findFirst({where:{groupId:unused.id}})).endDate.toISOString().slice(0,10)).toBe('2027-06-01');} finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_delete_audit');}
 });
 it('counts actual pupils, permits disjoint periods and preserves pre-existing over-budget data on upgrade',async()=>{
  const {a,body,scheme,teachers}=await internalFixture(2);
  const first=(await a.send('/groups','POST',{...body,endDate:'2026-11-30'})).data;
  expect((await a.send('/groups','POST',{...body,code:'NEXT',startDate:'2026-12-01'})).status).toBe(201);
  // Synthetic old data: migration itself adds no destructive cleanup or validated retroactive budget constraint.
  await migration.query('ALTER TABLE "TeachingGroup" DISABLE TRIGGER internal_group_limits');
  try{await migration.query('UPDATE "TeachingGroup" SET "capacity"=20 WHERE "id"=$1',[first.id]);}finally{await migration.query('ALTER TABLE "TeachingGroup" ENABLE TRIGGER internal_group_limits');}
  const old=(await a.send('/groups/'+first.id)).data;
  expect((await a.send('/groups/'+first.id,'PATCH',groupUpdate(old,{name:'Old data remains'}))).status).toBe(200);
  const fresh=(await a.send('/groups/'+first.id)).data;
  expect((await a.send('/groups/'+first.id,'PATCH',groupUpdate(fresh,{capacity:2}))).status).toBe(200);
  expect((await a.send('/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2026-11-30')).data.remaining).toBe(0);
 });
 it('ignores empty cancelled teacher intervals in both availability and database checks',async()=>{
  const {a,body,scheme,teachers}=await internalFixture();
  const first=(await a.send('/groups','POST',{...body,startDate:groupToday()})).data;
  expect((await a.send('/groups/'+first.id+'/teacher','POST',{version:first.version,date:groupToday(),teacherId:teachers[1].id,reason:'Suniy shu kun qayta tanlash'})).status).toBe(201);
  const available=(await a.send('/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31')).data;
  expect(available.unavailableTeacherIds).toEqual([teachers[1].id]);
  expect((await a.send('/groups','POST',{...body,code:'G2'})).status).toBe(201);
 });
 it('refuses empty-class reservations and raw concurrent writes cannot overbook seats',async()=>{
  const {a,body,scheme,schoolClass}=await internalFixture(0);
  expect((await a.send('/groups','POST',{...body,capacity:1})).data.code).toBe('GROUP_CLASS_CAPACITY');
  await admitStudent(a,await createStudent(a),schoolClass);
  const data={schoolId:'school',schemeId:scheme.id,name:'Raw race',capacity:1,startDate:new Date(groupDates.startDate),endDate:new Date('2027-06-01')};
  const results=await Promise.allSettled([db.teachingGroup.create({data:{...data,code:'RACE1'}}),db.teachingGroup.create({data:{...data,code:'RACE2'}})]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(await db.teachingGroup.count()).toBe(1);
 });
 it('protects new endpoints against anonymous users, wrong roles, CSRF, foreign IDs and forged fields',async()=>{
  const {a,group,scheme}=await groupFixture();const anonymous=new Agent();await anonymous.prepare();
  const paths=['/groups/'+group.id+'/delete','/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31'];
  expect((await anonymous.send(paths[0],'POST',{version:group.version,reason:'Suniy ruxsat nazorati'})).status).toBe(401);expect((await anonymous.send(paths[1])).status).toBe(401);
  for(const extra of [{schoolId:'foreign'},{actorId:teacherId},{deletedAt:'2026-01-01'},{version:group.version+1}])expect((await a.send(paths[0],'POST',{version:group.version,reason:'Suniy ruxsat nazorati',...extra})).status).toBe(extra.version?409:400);
  expect((await a.send(paths[0],'POST',{version:group.version,reason:'Suniy ruxsat nazorati'},{'x-csrf-token':''})).status).toBe(403);
  expect((await a.send('/groups/'+randomUUID()+'/delete','POST',{version:0,reason:'Suniy ruxsat nazorati'})).status).toBe(404);
  expect((await a.send('/groups/schemes/'+randomUUID()+'/availability?startDate=2026-09-01&endDate=2027-05-31')).status).toBe(404);
  expect((await a.send(paths[1]+'&excludeGroupId='+randomUUID())).status).toBe(404);
  const teacher=await otherRole('TEACHER');
  expect((await teacher.send(paths[1])).status).toBe(403);
  expect((await teacher.send(paths[0],'POST',{version:group.version,reason:'Suniy ruxsat nazorati'})).status).toBe(403);
 });
 it('uses group dates for five-column imports and rejects identity mismatches without exposing stored names',async()=>{
  const {a,scheme,group,student}=await groupFixture();student.firstName='SyntheticPrivateIdentity';await fixtures.student.update({where:{id:student.id},data:{firstName:student.firstName}});const row=groupRow(student,group.code);
  row[1]='Different person';const invalid=await groupFile(a,await xlsx.zipParts(xlsx.templateParts([row],'groups')),scheme.id);expect(invalid.data.status).toBe('INVALID');
  const preview=(await a.send('/imports/groups/'+invalid.data.id)).data;expect(preview.issues[0].message).toContain('F.I.Sh.');expect(JSON.stringify(preview.issues)).not.toContain(student.firstName);
  const upload=await groupFile(a,await xlsx.zipParts(xlsx.templateParts([groupRow(student,group.code)],'groups')),scheme.id);expect(upload.data.status).toBe('READY');
  const ready=(await a.send('/imports/groups/'+upload.data.id)).data;expect(ready.items[0]).toMatchObject({startDate:'2026-09-01',endDate:'2027-06-01'});
  expect((await a.send('/imports/groups/'+upload.data.id+'/confirm','POST',{version:1})).status).toBe(201);
  const m=await db.groupMember.findFirst();expect(m.startDate).toEqual(new Date(group.startDate));expect(m.endDate).toEqual(new Date(group.endDate));
  const legacy=xlsx.templateParts([],'groups');legacy['xl/worksheets/sheet1.xml']=legacy['xl/worksheets/sheet1.xml'].replace('maktabcrm:groups:v2','maktabcrm:groups:v1');expect((await groupFile(a,await xlsx.zipParts(legacy),scheme.id)).data.code).toBe('IMPORT_STRUCTURE');
 });
 it('keeps unassigned and each group partition independently paginated without leaking contacts',async()=>{
  const {a,scheme,body,teachers,students}=await internalFixture();const g1=(await a.send('/groups','POST',body)).data,g2=(await a.send('/groups','POST',{...body,code:'G2',teacherId:teachers[1].id})).data;
  await a.send('/groups/'+g1.id+'/members','POST',membersBody(g1,[students[0].id]));await a.send('/groups/'+g2.id+'/members','POST',membersBody(g2,[students[1].id]));
  const upper=(await a.send('/groups/schemes/'+scheme.id+'/roster?state=UNASSIGNED&limit=1')).data,first=(await a.send('/groups/schemes/'+scheme.id+'/roster?state=ASSIGNED&groupId='+g1.id)).data,second=(await a.send('/groups/schemes/'+scheme.id+'/roster?state=ASSIGNED&groupId='+g2.id)).data;
  expect(upper.total).toBe(2);expect(upper.hasNext).toBe(true);expect(first.items.map(r=>r.id)).toEqual([students[0].id]);expect(second.items.map(r=>r.id)).toEqual([students[1].id]);
  for(const payload of [upper,first,second])expect(JSON.stringify(payload)).not.toMatch(/birthDate|guardian|phone|email|password|totp/);
 });
});

async function exportGroups(a:Agent,schemeId:string,body:unknown={scope:'ALL',date:groupToday()},headers:Record<string,string>={},query=''){
 const response=await domainFixtureFetch(fixtures,base+'/api/groups/schemes/'+schemeId+'/export'+query,{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'content-type':'application/json','x-csrf-token':a.csrf,...headers},body:JSON.stringify(body)});
 const binary=response.headers.get('content-type')?.startsWith('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
 return {status:response.status,headers:response.headers,bytes:binary?Buffer.from(await response.arrayBuffer()):undefined,data:binary?undefined:await response.json()};
}
describe('group workflow: scoped Excel exports and level teacher information',()=>{
 it('exports all matching pages as styled import-compatible text with only the five allowed fields',async()=>{
  const {a,year,schoolClass,scheme,group,student}=await groupFixture(40);
  await seedEnrolledStudents(schoolClass,Array.from({length:27},(_,i)=>'Roster_'+i));
  const excludedClass=(await a.send('/academic/classes','POST',{...classFields,code:'8-Z',grade:8,label:'Z',academicYearId:year.id,capacity:30})).data;
  const outsider=await createStudent(a,{firstName:'DoNotExportOutsideScheme'});await admitStudent(a,outsider,excludedClass);
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))).status).toBe(201);
  const all=await exportGroups(a,scheme.id);expect(all.status).toBe(201);expect(all.headers.get('cache-control')).toBe('private, no-store');expect(all.headers.get('x-content-type-options')).toBe('nosniff');expect(all.headers.get('content-disposition')).toMatch(/^attachment; filename="guruhlar-all-\d{4}-\d{2}-\d{2}\.xlsx"$/);
  const parts=await readXlsx(all.bytes!),data=sheetCells(parts['xl/worksheets/sheet2.xml']);expect(data).toHaveLength(29);expect(data[0].map(c=>c.value)).toEqual(xlsx.GROUP_HEADERS);expect(data.slice(1).every(r=>r.length===5&&r.every(c=>c.type==='inlineStr'))).toBe(true);
  expect(data[1].map(c=>c.value)).toEqual(groupRow(student,group.code));expect(data[28][0].value).toBe('stud0028');expect(JSON.stringify(parts)).not.toMatch(/DoNotExportOutsideScheme|birthDate|passwordHash/);expect(JSON.stringify(parts)).not.toContain(guardianBody.phone);expect(JSON.stringify(parts)).not.toContain(studentBody.birthDate);
  expect(parts['xl/worksheets/sheet2.xml']).toContain('state="frozen"');expect(parts['xl/styles.xml']).toContain('FF4472C4');expect(await xlsx.parseInWorker(all.bytes!,'groups')).toHaveLength(28);
  const unassigned=await exportGroups(a,scheme.id,{scope:'UNASSIGNED',date:groupToday()});const u=sheetCells((await readXlsx(unassigned.bytes!))['xl/worksheets/sheet2.xml']).slice(1);expect(u).toHaveLength(27);expect(u.every(r=>r[4].value==='')).toBe(true);
  const assigned=await exportGroups(a,scheme.id,{scope:'GROUP',groupId:group.id,date:groupToday()});expect(await xlsx.parseInWorker(assigned.bytes!,'groups')).toEqual([groupRow(student,group.code)]);
  const imported=await groupFile(a,assigned.bytes!,scheme.id);expect(imported.data.status).toBe('READY');expect((await a.send('/imports/groups/'+imported.data.id+'/confirm','POST',{version:1})).data).toMatchObject({accepted:0,unchanged:1});
  const filtered=await exportGroups(a,scheme.id,{scope:'UNASSIGNED',date:groupToday(),q:'Roster_26'});expect(sheetCells((await readXlsx(filtered.bytes!))['xl/worksheets/sheet2.xml'])).toHaveLength(2);
  const record=await db.auditEvent.findFirst({where:{action:'GROUP_EXPORT_PREPARED',entityId:scheme.id},orderBy:{createdAt:'desc'}});expect(record.actorId).toBe(directorId);expect(record.after).toMatchObject({scope:'UNASSIGNED',students:1,format:'XLSX'});expect(JSON.stringify(record.after)).not.toContain('Roster_26');
 });
 it('keeps dangerous-looking cell values as inert text through export and strict parser',async()=>{
  const {a,scheme,student}=await groupFixture();const names=['=1+1','@SUM(A1)','https://synthetic.example/<x>&'];await fixtures.student.update({where:{id:student.id},data:{lastName:names[0],firstName:names[1],middleName:names[2]}});
  const result=await exportGroups(a,scheme.id),parts=await readXlsx(result.bytes!);expect(parts['xl/worksheets/sheet2.xml']).not.toMatch(/<f(?:>|\s)|<hyperlink/);expect((await xlsx.parseInWorker(result.bytes!,'groups'))[0].slice(1,4)).toEqual(names);
 });
 it('denies anonymous, every other role, CSRF/origin, forged fields, query parameters and expired sessions',async()=>{
  const {a,scheme}=await groupFixture(),anonymous=new Agent();await anonymous.prepare();expect((await exportGroups(anonymous,scheme.id)).status).toBe(401);
  const raw=token(),actor=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:actor.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);
  try{for(const role of ['TEACHER','ASSISTANT','ACCOUNTANT','PARENT','STUDENT']){await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',[role,teacherId]);const r=await exportGroups(other,scheme.id);expect(r.status).toBe(403);expect(r.bytes).toBeUndefined();}}
  finally{await migration.query('UPDATE "User" SET "role"=\'TEACHER\' WHERE "id"=$1',[teacherId]);}
  expect((await exportGroups(a,scheme.id,undefined,{'x-csrf-token':''})).status).toBe(403);expect((await exportGroups(a,scheme.id,undefined,{origin:'https://evil.invalid'})).status).toBe(403);
  for(const body of [{scope:'EVERYTHING',date:groupToday()},{scope:'ALL',date:'2026-02-30'},{scope:'ALL',date:groupToday(),fields:['phone']},{scope:'ALL',date:groupToday(),schoolId:'foreign'},{scope:'GROUP',date:groupToday()},{scope:'ALL',date:groupToday(),groupId:randomUUID()}])expect((await exportGroups(a,scheme.id,body)).status).toBe(400);
  expect((await exportGroups(a,scheme.id,undefined,{},'?limit=100')).status).toBe(400);
  await db.session.updateMany({where:{userId:directorId},data:{expiresAt:new Date(Date.now()-1)}});expect((await exportGroups(a,scheme.id)).status).toBe(401);
 });
 it('checks foreign school and other scheme or deleted group identifiers without returning a file',async()=>{
  const {a,scheme,groupBody,body,year}=await groupFixture(),foreignId=randomUUID();
  await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  let foreignScheme:any,foreignGroup:any;
  try{
   await fixtures.school.create({data:{id:'export-other'}});
   const y=await fixtures.academicYear.create({data:{schoolId:'export-other',name:'Suniy other export',status:'ACTIVE',startDate:new Date('2026-09-01'),endDate:new Date('2027-05-31')}}),sub=await fixtures.subject.create({data:{schoolId:'export-other',code:'OTHER',name:'ForeignPrivateSubject'}});
   foreignScheme=await fixtures.groupScheme.create({data:{id:foreignId,schoolId:'export-other',academicYearId:y.id,subjectId:sub.id,code:'FOREIGN',name:'ForeignPrivateName',mode:'LEVEL_GROUP',startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}});
   foreignGroup=await fixtures.teachingGroup.create({data:{schoolId:'export-other',schemeId:foreignId,code:'FOREIGN_GROUP',name:'ForeignPrivateName',capacity:20,startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}});
   for(const [id,body] of [[foreignId,{scope:'ALL',date:groupToday()}],[scheme.id,{scope:'GROUP',date:groupToday(),groupId:foreignGroup.id}]] as const){const r=await exportGroups(a,id,body);expect(r.status).toBe(404);expect(r.bytes).toBeUndefined();expect(JSON.stringify(r.data)).not.toContain('ForeignPrivate');}
  }finally{for(const table of ['TeachingGroup','GroupScheme','Subject','AcademicYear','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',['export-other']);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"='school')`);}
  const deleted=(await a.send('/groups','POST',{...groupBody,code:'REMOVED'})).data;expect((await a.send('/groups/'+deleted.id+'/delete','POST',{version:deleted.version,reason:'Suniy unused export delete'})).status).toBe(201);
  const result=await exportGroups(a,scheme.id,{scope:'GROUP',date:groupToday(),groupId:deleted.id});expect(result.status).toBe(404);expect(result.bytes).toBeUndefined();
  const c=(await a.send('/academic/classes','POST',{...classFields,code:'9-Z',grade:9,label:'Z',academicYearId:year.id})).data,otherScheme=(await a.send('/groups/schemes','POST',{...body,code:'OTHER_LOCAL',classIds:[c.id]})).data,otherGroup=(await a.send('/groups','POST',{...groupBody,schemeId:otherScheme.id,code:'OTHER_LOCAL_GROUP'})).data;expect((await exportGroups(a,scheme.id,{scope:'GROUP',date:groupToday(),groupId:otherGroup.id})).status).toBe(404);
 });
 it('fails closed on audit errors, clears generated bytes and releases slots',async()=>{
  const {a,scheme}=await groupFixture();let captured:Buffer|undefined;const real=xlsx.zipParts;
  vi.spyOn(xlsx,'zipParts').mockImplementationOnce(async(parts:Record<string,string>)=>{captured=await real(parts);return captured;});
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT group_export_audit_reject CHECK ("action"<>'GROUP_EXPORT_PREPARED') NOT VALID`);
  try{const r=await exportGroups(a,scheme.id);expect(r.status).toBe(500);expect(r.bytes).toBeUndefined();expect(captured?.every(b=>b===0)).toBe(true);}
  finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT group_export_audit_reject');}
  expect((await exportGroups(a,scheme.id)).status).toBe(201);
 });
 it('rechecks revoked director authority under the export transaction locks',async()=>{
  const {a,scheme}=await groupFixture(),academic=app.get(require('../apps/api/dist/academic').AcademicService),real=academic.write.bind(academic);
  vi.spyOn(academic,'write').mockImplementationOnce(async(req:any,work:any)=>{await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE "id"=$1',[directorId]);return real(req,work);});
  const r=await exportGroups(a,scheme.id);expect(r.status).toBe(403);expect(r.bytes).toBeUndefined();
 });
 it('limits duplicate parallel exports per actor and five attempts per fifteen minutes',async()=>{
  const {a,scheme}=await groupFixture(),second=new Agent();await second.prepare();const raw=token(),actor=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:actor.securityVersion,expiresAt:new Date(Date.now()+3600000)}});second.cookies.set('maktab_session',raw);
  let release!:()=>void,started!:()=>void;const held=new Promise<void>(r=>release=r),entered=new Promise<void>(r=>started=r),real=xlsx.zipParts;
  vi.spyOn(xlsx,'zipParts').mockImplementationOnce(async(parts:Record<string,string>)=>{started();await held;return real(parts);});
  const first=exportGroups(a,scheme.id);await entered;try{expect((await exportGroups(second,scheme.id)).status).toBe(429);}finally{release();}expect((await first).status).toBe(201);
  for(let i=0;i<4;i++)expect((await exportGroups(a,scheme.id)).status).toBe(201);expect((await exportGroups(a,scheme.id)).status).toBe(429);
 });
 it('rejects row overflow and excessive worksheet size without silently truncating',async()=>{
  const {a,scheme}=await groupFixture(),groups=app.get(require('../apps/api/dist/groups').GroupService),real=groups.write.bind(groups);
  for(const rows of [Array(5001).fill({}),Array(5000).fill({studentNo:'MAKTAB1',lastName:'X'.repeat(250),firstName:'Y'.repeat(250),middleName:'Z'.repeat(250),groupCode:''})]){
   vi.spyOn(groups,'write').mockImplementationOnce(async(req:any,work:any)=>real(req,async(tx:any)=>work(new Proxy(tx,{get(t,k){return k==='$queryRaw'?async()=>rows:Reflect.get(t,k)}}))));
   const r=await exportGroups(a,scheme.id);expect(r.status).toBe(409);expect(r.data.code).toBe('GROUP_EXPORT_LIMIT');expect(r.bytes).toBeUndefined();
  }
 });
 it('reports overlapping distinct level groups for a reused teacher, permits reuse and excludes removed groups',async()=>{
  const {a,scheme,group,groupBody,teacher}=await groupFixture();const g2=(await a.send('/groups','POST',{...groupBody,code:'LEVEL2'})).data;expect(g2.id).toBeTruthy();
  const path='/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31';
  let r=(await a.send(path)).data;expect(r.unavailableTeacherIds).toEqual([]);expect(r.teacherUsage).toEqual([{teacherId:teacher.id,groups:2}]);expect(JSON.stringify(r)).not.toMatch(/phone|email|birthDate|password/);
  expect((await a.send(path+'&excludeGroupId='+group.id)).data.teacherUsage).toEqual([{teacherId:teacher.id,groups:1}]);
  expect((await a.send('/groups/'+g2.id+'/delete','POST',{version:g2.version,reason:'Suniy remove unused group'})).status).toBe(201);expect((await a.send(path)).data.teacherUsage).toEqual([{teacherId:teacher.id,groups:1}]);
  expect((await a.send(path+'&excludeGroupId='+randomUUID())).status).toBe(404);
 });
 it('filters schemes by teaching mode on the server while keeping whole-class plans accessible',async()=>{
  const {a,year,subject,scheme}=await groupFixture(),c=(await a.send('/academic/classes','POST',{...classFields,code:'8-Z',grade:8,label:'Z',academicYearId:year.id})).data;
  const internal=(await a.send('/groups/schemes','POST',{academicYearId:year.id,subjectId:subject.id,code:'INT',name:'Internal',mode:'INTERNAL_GROUP',classIds:[c.id],...groupDates})).data;
  expect((await a.send('/groups/schemes?mode=LEVEL_GROUP')).data.items.map(r=>r.id)).toEqual([scheme.id]);expect((await a.send('/groups/schemes?mode=INTERNAL_GROUP')).data.items.map(r=>r.id)).toEqual([internal.id]);expect((await a.send('/groups/schemes?mode=WHOLE_CLASS')).status).toBe(400);expect((await a.send('/groups/plans')).data.total).toBe(2);
 });
});


describe('group usability: retained history, automatic names and accurate occupancy',()=>{
 it('deletes a group after transfer while keeping pupil and teacher history and reserved identity',async()=>{
  const {a,group,student,groupBody,scheme}=await groupFixture();
  expect((await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))).status).toBe(201);
  const source=(await a.send('/groups/'+group.id)).data;
  const target=(await a.send('/groups','POST',{...groupBody,code:'TARGET',name:'Suniy maqsad'})).data;
  expect((await a.send('/groups/'+target.id+'/members/move','POST',{...membersBody(target,[student.id],groupToday()),fromGroupId:source.id,fromVersion:source.version})).status).toBe(201);
  const empty=(await a.send('/groups/'+source.id)).data;expect(empty.members).toBe(0);expect(empty.blockingMembers).toBe(0);
  expect((await a.send('/groups/'+source.id+'/delete','POST',{version:empty.version,reason:'Suniy transferdan keyin bekor qilish'})).status).toBe(201);
  expect((await a.send('/groups/'+source.id+'/history')).data.items[0].student.id).toBe(student.id);
  expect((await a.send('/groups/schemes/'+scheme.id+'/roster?date=2026-09-01')).data.items[0].groupId).toBe(source.id);
  expect((await a.send('/groups/schemes/'+scheme.id+'/roster?date='+groupToday())).data.items[0].groupId).toBe(target.id);
  expect((await a.send('/groups','POST',{...groupBody})).status).toBe(409);
  await expect(db.teachingGroup.update({where:{id:source.id},data:{active:true,deletedAt:null}})).rejects.toBeDefined();
  expect((await a.send('/groups/'+source.id+'/members','POST',membersBody(empty,[student.id]))).status).not.toBe(201);
 });
 it('suggests editable class and level names using all reserved groups and respects code/name limits',async()=>{
  const {a,scheme,body}=await internalFixture();const path='/groups/schemes/'+scheme.id+'/availability?startDate=2026-09-01&endDate=2027-05-31';
  const first=(await a.send(path)).data.defaults;expect(first).toEqual({code:'INTERNAL_1',name:'Matematika — 7-A — birinchi guruh',sequence:1});
  const g=(await a.send('/groups','POST',{...body,...{code:first.code,name:first.name}})).data;
  expect((await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy nom ketmaketligi'})).status).toBe(201);
  expect((await a.send(path)).data.defaults).toEqual({code:'INTERNAL_2',name:'Matematika — 7-A — ikkinchi guruh',sequence:2});
  const fresh=(await a.send('/groups/schemes?academicYearId='+scheme.academicYearId)).data.items.find(s=>s.id===scheme.id);
  const rename=await a.send('/groups/schemes/'+scheme.id,'PATCH',{code:'A'.repeat(40),name:fresh.name,active:true,version:fresh.version});expect(rename.status).toBe(200);
  const defaults=(await a.send(path)).data.defaults;expect(defaults.code).toHaveLength(40);expect(defaults.code).toMatch(/_2$/);expect(defaults.name.length).toBeLessThanOrEqual(100);
 });
 it('counts occupancy across all pages and search filters while respecting the roster date',async()=>{
  const {a,group,student,scheme}=await groupFixture();const other=(await a.send('/groups','POST',{schemeId:scheme.id,code:'OTHER',name:'Suniy boshqa',capacity:2,teacherId:(await a.send('/groups/'+group.id)).data.teachers[0].teacher.id,...groupDates})).data;
  await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));
  let rows=(await a.send('/groups?schemeId='+scheme.id)).data.items;expect(rows.find(g=>g.id===group.id).members).toBe(1);expect(rows.find(g=>g.id===other.id).members).toBe(0);expect(rows[0]._count).toBeUndefined();
  const hidden=(await a.send('/groups/schemes/'+scheme.id+'/roster?date='+groupToday()+'&state=ASSIGNED&groupId='+group.id+'&q=AbsentSyntheticName')).data;expect(hidden.total).toBe(0);expect(hidden.members).toBe(1);
  const current=(await a.send('/groups/'+group.id)).data;await a.send('/groups/'+group.id+'/members/end','POST',membersBody(current,[student.id],groupToday()));
  expect((await a.send('/groups/schemes/'+scheme.id+'/roster?date=2026-09-01&state=ASSIGNED&groupId='+group.id)).data.members).toBe(1);
  expect((await a.send('/groups/schemes/'+scheme.id+'/roster?date='+groupToday()+'&state=ASSIGNED&groupId='+group.id)).data.members).toBe(0);
 });
 it('serializes deletion and assignment without losing a membership or an audit record',async()=>{
  const {a,group,student}=await groupFixture();
  const results=await Promise.all([a.send('/groups/'+group.id+'/delete','POST',{version:group.version,reason:'Suniy parallel delete'}),a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]))]);
  expect(results.filter(r=>r.status===201)).toHaveLength(1);
  const g=await db.teachingGroup.findUnique({where:{id:group.id}}),n=await db.groupMember.count({where:{groupId:group.id}});
  expect(Boolean(g.deletedAt)).toBe(n===0);expect(await db.auditEvent.count({where:{entityId:group.id,action:'TEACHING_GROUP_DELETED'}})).toBe(n===0?1:0);
 });
});


describe('empty group deletion guards',()=>{
 it('keeps ended pupil/teacher periods intact on audit failure and cancels future teachers only',async()=>{
  const {a,group,student,groupBody}=await groupFixture();await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));let g=(await a.send('/groups/'+group.id)).data;
  await a.send('/groups/'+g.id+'/members/end','POST',membersBody(g,[student.id],groupToday()));g=(await a.send('/groups/'+g.id)).data;
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_used_delete_audit CHECK ("action"<>'TEACHING_GROUP_DELETED') NOT VALID`);
  try{expect((await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy tarixli rollback'})).status).toBe(500);expect((await db.teachingGroup.findUnique({where:{id:g.id}})).deletedAt).toBeNull();expect((await db.groupTeacherAssignment.findFirst({where:{groupId:g.id}})).endDate.toISOString().slice(0,10)).toBe('2027-06-01');expect(await db.groupMember.count({where:{groupId:g.id}})).toBe(1);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_used_delete_audit');}
  const date=new Date(groupToday()+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);const future=date.toISOString().slice(0,10);
  const next=(await a.send('/groups','POST',{...groupBody,code:'FUTURE',startDate:future})).data;
  expect((await a.send('/groups/'+next.id+'/delete','POST',{version:next.version,reason:'Suniy kelgusi guruhni bekor qilish'})).status).toBe(201);
  const teacher=(await a.send('/groups/'+next.id)).data.teachers[0];expect(teacher.startDate).toBe(teacher.endDate);
  const record=await db.auditEvent.findFirst({where:{entityId:next.id,action:'TEACHING_GROUP_DELETED'}});expect(record.after).toMatchObject({teacherAssignmentsCancelled:1,teacherAssignmentsEnded:0});
 });
 it('blocks current memberships through direct DB deletion markers as well as the API',async()=>{
  const {a,group,student}=await groupFixture();await a.send('/groups/'+group.id+'/members','POST',membersBody(group,[student.id]));const g=(await a.send('/groups/'+group.id)).data;
  await expect(db.teachingGroup.update({where:{id:group.id},data:{active:false,deletedAt:new Date()}})).rejects.toBeDefined();
  expect((await a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy biriktirilgan himoya'})).data.code).toBe('GROUP_DELETE_USED');expect((await a.send('/groups/'+g.id)).data.blockingMembers).toBe(1);expect(await db.auditEvent.count({where:{action:'TEACHING_GROUP_DELETED',entityId:g.id}})).toBe(0);
 });
});

describe('audit fixes: login ingress, roles and isolated school settings',()=>{
 it('separates trusted client IP limits and retains the account limit across addresses',async()=>{
  const {config}=require('../apps/api/dist/config');const previous=config.loginProxyMode;config.loginProxyMode='loopback';
  try {
   const a=new Agent();await a.prepare();
   await db.rateLimit.create({data:{key:digest('limit:ip:192.0.2.10'),hits:30,expiresAt:new Date(Date.now()+900000)}});
   const body={login:'director_test',password};
   expect((await a.send('/auth/login','POST',body,{'x-real-ip':'192.0.2.10','x-forwarded-for':'198.51.100.99'})).status).toBe(429);
   expect((await a.send('/auth/login','POST',body,{'x-real-ip':'192.0.2.11'})).status).toBe(201);
   expect((await a.send('/auth/login','POST',body)).status).toBe(403);
   expect((await a.send('/auth/login','POST',body,{'x-real-ip':'192.0.2.10, 192.0.2.12'})).status).toBe(403);
   await db.rateLimit.update({where:{key:digest('limit:account:director_test')},data:{hits:5}});
   expect((await a.send('/auth/login','POST',body,{'x-real-ip':'192.0.2.12'})).status).toBe(429);
  } finally {config.loginProxyMode=previous;}
 });
 it('cannot evade direct-mode IP limiting with a forged forwarding header',async()=>{
  const a=new Agent();await a.prepare();
  await db.rateLimit.create({data:{key:digest('limit:ip:127.0.0.1'),hits:30,expiresAt:new Date(Date.now()+900000)}});
  expect((await a.send('/auth/login','POST',{login:'director_test',password},{'x-real-ip':'192.0.2.33','x-forwarded-for':'192.0.2.34'})).status).toBe(429);
 });
 it('authenticates an accountant with MFA without granting director data or writes',async()=>{
  await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',['ACCOUNTANT',teacherId]);
  await prepareAccountantFixture(fixtures,teacherId);
  try {
   const a=new Agent();await a.prepare();
   expect((await a.send('/auth/login','POST',{login:'teacher_test',password})).status).toBe(201);
   expect((await a.send('/auth/me')).status).toBe(401);
   const setup=(await a.send('/auth/setup')).data;
   expect((await a.send('/auth/mfa','POST',{code:totp(setup.secret).generate()})).status).toBe(201);
   expect((await a.send('/auth/me')).data.role).toBe('ACCOUNTANT');
   for(const path of ['/school','/students','/staff','/audit','/audit/actors','/groups/schemes']) expect((await a.send(path)).status).toBe(403);
   const school=await db.school.findUnique({where:{id:'school'},select:{name:true,shortName:true,slogan:true,color:true,version:true}});
   expect((await a.send('/school','PATCH',{...school,name:'Forbidden accountant change'})).status).toBe(403);
   expect((await a.send('/auth/logout','POST')).status).toBe(201);expect((await a.send('/auth/me')).status).toBe(401);
  } finally {await migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',['TEACHER',teacherId]);}
 });
 it('retains one school and one active director per database',async()=>{
  await expect(migration.query('INSERT INTO "School" ("id") VALUES ($1)',['another-school'])).rejects.toMatchObject({code:'23514'});
  await expect(migration.query('UPDATE "User" SET "role"=$1 WHERE "id"=$2',['DIRECTOR',teacherId])).rejects.toMatchObject({code:'42501'});
  await expect(migration.query('UPDATE "User" SET active=false WHERE id=$1',[directorId])).rejects.toMatchObject({code:'42501'});
  await expect(migration.query('DELETE FROM "User" WHERE id=$1',[directorId])).rejects.toMatchObject({code:'42501'});
  await expect(migration.query(
    'INSERT INTO "User" (id,login,name,role,"passwordHash") VALUES ($1,$2,$3,$4,$5)',
    [randomUUID(),'another_director','Synthetic additional director','DIRECTOR',fixturePasswordHash],
  )).rejects.toMatchObject({code:'23505'});
  expect(await db.school.count()).toBe(1);
 });
 it('rechecks session ownership, versions, idle expiry and revocation inside school writes',async()=>{
  const {a}=await enrolled();const actor=await db.user.findUnique({where:{id:directorId},select:{id:true,name:true,login:true,role:true,schoolId:true,securityVersion:true}});
  const school=(await a.send('/school')).data, controller=app.get(require('../apps/api/dist/school').SchoolController);
  const before=await db.auditEvent.count({where:{action:'SCHOOL_UPDATED'}});
  for(const change of [{userId:teacherId},{securityVersion:actor.securityVersion-1},{lastSeenAt:new Date(Date.now()-91*60000)},{expiresAt:new Date(Date.now()-1000)},null]){
   const session=await db.session.create({data:{userId:directorId,tokenHash:digest(token()),securityVersion:actor.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
   if(change)await db.session.update({where:{id:session.id},data:change});else await db.session.delete({where:{id:session.id}});
   await expect(controller.update({...school,name:'Must not save'},{actor,sessionId:session.id})).rejects.toMatchObject({status:403});
   await db.session.deleteMany({where:{id:session.id}});
  }
  expect((await a.send('/school')).data).toEqual(school);expect(await db.auditEvent.count({where:{action:'SCHOOL_UPDATED'}})).toBe(before);
 });
 it('serializes concurrent school updates and records exactly one accepted change',async()=>{
  const {a}=await enrolled();const school=(await a.send('/school')).data;
  const count=await db.auditEvent.count({where:{action:'SCHOOL_UPDATED'}});
  const results=await Promise.all(['Concurrent one','Concurrent two'].map(name=>a.send('/school','PATCH',{...school,name})));
  expect(results.map(r=>r.status).sort()).toEqual([200,409]);
  expect(await db.auditEvent.count({where:{action:'SCHOOL_UPDATED'}})).toBe(count+1);
 });
});

const scheduleToday=()=>require('../apps/api/dist/student-rules').schoolToday();
const scheduleAdd=(d:string,n:number)=>new Date(new Date(d+'T00:00:00Z').getTime()+n*86400000).toISOString().slice(0,10);
const nextScheduleMonday=(date:string)=>scheduleAdd(date,(8-(new Date(date+'T00:00:00Z').getUTCDay()||7))%7||7);
const scheduleSlots=(days=5,count=2,start=510)=>Array.from({length:days},(_,d)=>Array.from({length:count},(_,i)=>({weekday:d+1,ordinal:i+1,startMinute:start+i*55,endMinute:start+i*55+45}))).flat();
async function scheduleFixture(forceStart?:string){
 // Future-lesson tests must stay in the future after Monday's first bell too.
 // Tests of today's lessons opt in explicitly with forceStart.
 const {a}=await enrolled(),now=scheduleToday(),start=forceStart??nextScheduleMonday(now),end=scheduleAdd(start,50);
 const post=async(path:string,body:unknown)=>{const r=await a.send(path,'POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data;};
 // Catalog/staff creation has dedicated API suites. Prepare those prerequisites
 // in one guarded fixture transaction; plan/bell creation and every schedule
 // operation under test still use the real authenticated/audited API below.
 const seeded=await fixtures.$transaction(async(tx:any)=>{
  const year=await tx.academicYear.create({data:{schoolId:'school',name:'Suniy jadval yili',startDate:new Date(now),endDate:new Date(end)}});
  const term=await tx.term.create({data:{schoolId:'school',academicYearId:year.id,name:'Suniy chorak',order:1,startDate:new Date(now),endDate:new Date(end)}});
  const subjects=await tx.subject.createManyAndReturn({data:[{schoolId:'school',code:'SCH_MATH',name:'Suniy matematika'},{schoolId:'school',code:'SCH_ENG',name:'Suniy ingliz tili'}]});
  const subject=subjects.find((x:any)=>x.code==='SCH_MATH'),second=subjects.find((x:any)=>x.code==='SCH_ENG');
  const rooms=await tx.room.createManyAndReturn({data:[{schoolId:'school',code:'SCH1',name:'Suniy xona',capacity:30,type:'GENERAL'},{schoolId:'school',code:'SCH2',name:'Suniy xona 2',capacity:30,type:'GENERAL'}]});
  const room=rooms.find((x:any)=>x.code==='SCH1'),room2=rooms.find((x:any)=>x.code==='SCH2');
  const classes=await tx.schoolClass.createManyAndReturn({data:[{schoolId:'school',academicYearId:year.id,code:'3A',grade:3,label:'A',shift:'MORNING',capacity:24,mainRoomId:room.id},{schoolId:'school',academicYearId:year.id,code:'3B',grade:3,label:'B',shift:'MORNING',capacity:24,mainRoomId:room2.id}]});
  const c=classes.find((x:any)=>x.code==='3A'),c2=classes.find((x:any)=>x.code==='3B');
  const teachers=await tx.staffProfile.createManyAndReturn({data:[{schoolId:'school',employeeNo:'SCH1',lastName:'Suniy',firstName:'Teacher',kind:'TEACHER',position:'O‘qituvchi',phone:'',startDate:new Date(now)},{schoolId:'school',employeeNo:'SCH2',lastName:'Suniy',firstName:'Teacher2',kind:'TEACHER',position:'O‘qituvchi',phone:'',startDate:new Date(now)}]});
  await tx.staffSubject.createMany({data:teachers.flatMap((t:any)=>subjects.map((s:any)=>({schoolId:'school',staffId:t.id,subjectId:s.id})))});
  const teacher=teachers.find((x:any)=>x.employeeNo==='SCH1'),teacher2=teachers.find((x:any)=>x.employeeNo==='SCH2');
  return {year,term,subject,second,room,room2,c,c2,teacher:{...teacher,subjectIds:subjects.map((s:any)=>s.id)},teacher2:{...teacher2,subjectIds:subjects.map((s:any)=>s.id)}};
 });
 const {year,term,subject,second,room,room2,c,c2,teacher,teacher2}=JSON.parse(JSON.stringify(seeded));
 const plan=await post('/groups/plans',{classId:c.id,subjectId:subject.id,teacherId:teacher.id,startDate:start,endDate:end});
 const bell=await post('/schedule/times',{academicYearId:year.id,name:'Suniy asosiy vaqtlar',shift:'MORNING',weekDays:5,startDate:start,endDate:end,slots:scheduleSlots()});
 const slot=bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===1),body={termId:term.id,slotId:slot.id,planId:plan.id,roomId:room.id,startDate:start,endDate:end};
 return {a,post,start,end,year,term,subject,second,room,room2,c,c2,teacher,teacher2,plan,bell,slot,body};
}
describe('timetable: scope, weekly resources and retained history',()=>{
 it('requires director, CSRF and exact origin on every schedule route',async()=>{
  const f=await scheduleFixture(),anon=new Agent();await anon.prepare();const paths=['/schedule/times?academicYearId='+f.year.id,'/schedule/week?academicYearId='+f.year.id+'&date='+f.start,'/schedule/choices?scheduleId='+f.bell.id+'&startDate='+f.start+'&endDate='+f.end,'/schedule/lessons/'+randomUUID(),'/schedule/lessons/'+randomUUID()+'/history'];
  const raw=token(),u=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:u.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);
  for(const p of paths){expect((await anon.send(p)).status).toBe(401);expect((await other.send(p)).status).toBe(403);}
  for(const agent of [anon,other]){expect((await agent.send('/schedule/lessons','POST',f.body)).status).toBe(agent===anon?401:403);expect((await agent.send('/schedule/times','POST',{academicYearId:f.year.id,name:'Forbidden',shift:'MORNING',weekDays:5,startDate:f.start,endDate:f.end,slots:scheduleSlots()})).status).toBe(agent===anon?401:403);}
  expect((await f.a.send('/schedule/lessons','POST',f.body,{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send('/schedule/lessons','POST',f.body,{origin:'https://evil.invalid'})).status).toBe(403);
 });
 it('supports six school days with nine periods and independently shorter Saturday',async()=>{
  const f=await scheduleFixture();const r=await f.a.send('/schedule/times/'+f.bell.id+'/revise','POST',{academicYearId:f.year.id,name:'6 kunlik',shift:'MORNING',weekDays:6,startDate:f.start,endDate:f.end,slots:scheduleSlots(6,9).filter((s:any)=>s.weekday!==6||s.ordinal<=6),version:f.bell.version,reason:'Suniy olti kunlik tartib'});expect(r.status).toBe(201);expect(r.data.slots).toHaveLength(51);
  const w=await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+f.start);expect(w.data.schedules).toHaveLength(1);expect(w.data.lessons).toEqual([]);
 });
 it('rejects malformed times, dates, duplicates, overlap, extra fields and foreign IDs',async()=>{
  const f=await scheduleFixture();const base={academicYearId:f.year.id,name:'Invalid',shift:'AFTERNOON',weekDays:5,startDate:f.start,endDate:f.end,slots:scheduleSlots()};
  for(const b of [{...base,weekDays:7},{...base,slots:[]},{...base,slots:scheduleSlots().map((s:any)=>({...s,endMinute:s.startMinute}))},{...base,slots:scheduleSlots().filter((s:any)=>s.weekday!==3)},{...base,slots:[...scheduleSlots(),scheduleSlots()[0]]},{...base,schoolId:'foreign'},{...base,startDate:'2026-02-30'}])expect((await f.a.send('/schedule/times','POST',b)).status).toBe(400);
  expect((await f.a.send('/schedule/times','POST',{...base,shift:'MORNING'})).data.code).toBe('SCHEDULE_OVERLAP');
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,teacherId:f.teacher.id})).status).toBe(400);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,planId:randomUUID()})).status).toBe(409);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,roomId:randomUUID()})).status).toBe(404);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,groupId:randomUUID()})).status).toBe(400);
  expect((await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+f.start+'&targetId='+randomUUID())).status).toBe(404);
  expect((await f.a.send('/schedule/times?academicYearId='+randomUUID())).status).toBe(404);
 });
 it('creates one recurring whole-class rule and exposes only safe calendar fields in all views',async()=>{
  const f=await scheduleFixture(),l=await f.post('/schedule/lessons',f.body);expect(l.teacher.id).toBe(f.teacher.id);
  for(const [view,target] of [['CLASS',f.c.id],['TEACHER',f.teacher.id],['ROOM',f.room.id]]){
   const w=await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,date:f.start,view,targetId:target}));expect(w.status).toBe(200);expect(w.data.lessons).toHaveLength(1);expect(w.data.lessons[0].id).toBe(l.id);expect(w.data.lessons[0].mode).toBe('WHOLE_CLASS');expect(JSON.stringify(w.data)).not.toMatch(/"(?:schoolId|phone|email|telegram|birthDate|passwordHash|sessionId|guardian)"/);
  }
  expect((await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+scheduleAdd(f.start,7))).data.lessons).toHaveLength(1);
  expect((await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+scheduleAdd(f.end,14))).data.lessons).toHaveLength(0);
 });
 it('blocks teacher and room collisions and accepts adjacent non-overlapping periods',async()=>{
  const f=await scheduleFixture(),p=await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.subject.id,teacherId:f.teacher.id,startDate:f.start,endDate:f.end});await f.post('/schedule/lessons',f.body);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,planId:p.id,roomId:f.room2.id})).data.code).toBe('SCHEDULE_TEACHER');
  const p2=await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.second.id,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,planId:p2.id})).data.code).toBe('SCHEDULE_ROOM');
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,planId:p2.id,slotId:f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2).id})).status).toBe(201);
 });
 it('checks actual overlapping time across shifts even when period numbers differ',async()=>{
  const f=await scheduleFixture();await f.post('/schedule/lessons',f.body);
  const c=await f.post('/academic/classes',{academicYearId:f.year.id,code:'4P',grade:4,label:'P',shift:'AFTERNOON',capacity:24,mainRoomId:f.room2.id});
  const p=await f.post('/groups/plans',{classId:c.id,subjectId:f.subject.id,teacherId:f.teacher.id,startDate:f.start,endDate:f.end});
  const times=scheduleSlots(5,2,480).map((s:any)=>s.ordinal===2?{...s,startMinute:530,endMinute:575}:s);
  const b=await f.post('/schedule/times',{academicYearId:f.year.id,name:'Suniy 2-smena',shift:'AFTERNOON',weekDays:5,startDate:f.start,endDate:f.end,slots:times});
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,planId:p.id,roomId:f.room2.id,slotId:b.slots.find((s:any)=>s.weekday===1&&s.ordinal===2).id})).data.code).toBe('SCHEDULE_TEACHER');
 });
 it('rejects parallel whole-class lessons even with different teachers, subjects and rooms',async()=>{
  const f=await scheduleFixture();await f.post('/schedule/lessons',f.body);const p=await f.post('/groups/plans',{classId:f.c.id,subjectId:f.second.id,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,planId:p.id,roomId:f.room2.id})).data.code).toBe('SCHEDULE_PUPIL');
 });
 it('retains ended revisions, stale versions and rollback on a failed edit',async()=>{
  const f=await scheduleFixture(),l=await f.post('/schedule/lessons',f.body),date=scheduleAdd(f.start,7);
  const next=await f.post('/schedule/lessons/'+l.id+'/revise',{...f.body,roomId:f.room2.id,startDate:date,version:l.version,reason:'Suniy xona almashishi'});
  expect(next.seriesId).toBe(l.seriesId);const old=(await f.a.send('/schedule/lessons/'+l.id)).data;expect(old.endDate.slice(0,10)).toBe(date);
  const history=(await f.a.send('/schedule/lessons/'+next.id+'/history')).data;expect(history.items).toHaveLength(2);
  expect((await f.a.send('/schedule/lessons/'+l.id+'/end','POST',{date,version:l.version,reason:'Suniy eskirgan tahrir'})).status).toBe(409);
  const bad=await f.a.send('/schedule/lessons/'+next.id+'/revise','POST',{...f.body,startDate:scheduleAdd(date,7),roomId:randomUUID(),version:next.version,reason:'Suniy xatoda rollback'});expect(bad.status).toBe(404);expect((await f.a.send('/schedule/lessons/'+next.id)).data.version).toBe(next.version);
 });
 it('changes a bell schedule from an effective date and clones remaining rules atomically',async()=>{
  const f=await scheduleFixture(),l=await f.post('/schedule/lessons',f.body),date=scheduleAdd(f.start,7);
  const next=await f.post('/schedule/times/'+f.bell.id+'/revise',{academicYearId:f.year.id,name:'Suniy yangi vaqtlar',shift:'MORNING',weekDays:6,startDate:date,endDate:f.end,slots:scheduleSlots(6,2,600),version:f.bell.version,reason:'Suniy vaqt tartibi yangilandi'});
  expect(next.slots).toHaveLength(12);const w=(await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+date)).data;expect(w.lessons).toHaveLength(1);expect(w.lessons[0].slot.startMinute).toBe(600);expect(w.lessons[0].seriesId).toBe(l.seriesId);
  expect((await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+f.start)).data.lessons[0].slot.startMinute).toBe(510);
 });
 it('preserves records and rolls back on mandatory audit errors',async()=>{
  const f=await scheduleFixture();await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_schedule_audit CHECK ("action" <> \'SCHEDULE_LESSON_CREATED\') NOT VALID');
  try {expect((await f.a.send('/schedule/lessons','POST',f.body)).status).toBe(500);expect(await db.scheduleLesson.count()).toBe(0);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_schedule_audit');}
 });
 it('serializes competing lesson creations and forbids runtime deletion or time mutation',async()=>{
  const f=await scheduleFixture();const responses=await Promise.all([f.a.send('/schedule/lessons','POST',f.body),f.a.send('/schedule/lessons','POST',f.body)]);expect(responses.map(r=>r.status).sort()).toEqual([201,409]);expect(await db.scheduleLesson.count()).toBe(1);
  for(const q of ['DELETE FROM "ScheduleLesson"','TRUNCATE "ScheduleLesson"','UPDATE "BellSlot" SET "startMinute"=600'])await expect(db.$executeRawUnsafe(q)).rejects.toBeDefined();
 });
 it('blocks source archival and qualification removal while future lessons remain',async()=>{
  const f=await scheduleFixture();await f.post('/schedule/lessons',f.body);
  await expect(db.room.update({where:{id:f.room.id},data:{active:false}})).rejects.toBeDefined();
  await expect(db.staffSubject.updateMany({where:{staffId:f.teacher.id},data:{active:false}})).rejects.toBeDefined();
  await expect(db.classTeachingPlan.update({where:{id:f.plan.id},data:{endDate:new Date(f.start+'T00:00:00Z'),version:{increment:1}}})).rejects.toBeDefined();
 });
});

describe('timetable groups and changes to pupil allocation',()=>{
 it('allows separate parallel groups, shows a level lesson in both classes and blocks later pupil overlap',async()=>{
  const f=await scheduleFixture(),now=scheduleToday();
  const students=[];for(let i=0;i<2;i++)students.push(await f.post('/students',{lastName:'Suniy',firstName:'Pupil'+i,birthDate:'2010-01-01',gender:'MALE',guardian:{lastName:'Suniy',firstName:'Contact',phone:'+998901234567',relationship:'FATHER'},enrollment:{classId:f.c.id,startDate:now}}));
  const scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'SCH_LEVEL',name:'Suniy daraja',startDate:now,endDate:f.end});
  const groups=[];for(let i=0;i<2;i++)groups.push(await f.post('/groups',{schemeId:scheme.id,code:'SCH_G'+i,name:'Suniy daraja '+i,capacity:2,teacherId:i?f.teacher2.id:f.teacher.id,startDate:now,endDate:f.end}));
  for(let i=0;i<2;i++)await f.post('/groups/'+groups[i].id+'/members',{version:groups[i].version,date:now,reason:'Suniy taqsimlash',studentIds:[students[i].id]});
  const body={termId:f.term.id,slotId:f.slot.id,roomId:f.room.id,startDate:f.start,endDate:f.end};
  const first=await f.post('/schedule/lessons',{...body,groupId:groups[0].id});await f.post('/schedule/lessons',{...body,groupId:groups[1].id,roomId:f.room2.id});
  for(const c of [f.c,f.c2]){const w=(await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,date:f.start,view:'CLASS',targetId:c.id}))).data;expect(w.lessons).toHaveLength(2);expect(w.lessons[0].mode).toBe('LEVEL_GROUP');}
  const subject=await f.post('/academic/subjects',{code:'SCH_SCI',name:'Suniy fan'}),room=await f.post('/academic/rooms',{code:'SCH3',name:'Suniy xona3',capacity:30,type:'GENERAL'}),teacher=await f.post('/staff',{employeeNo:'SCH3',lastName:'Suniy',firstName:'Teacher3',kind:'TEACHER',position:'O‘qituvchi',phone:'',startDate:now,subjectIds:[subject.id]});
  const s2=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:subject.id,classIds:[f.c.id],mode:'LEVEL_GROUP',code:'SCH_SCI',name:'Suniy boshqa fan',startDate:now,endDate:f.end});
  const g=await f.post('/groups',{schemeId:s2.id,code:'SCI_1',name:'Suniy fan guruhi',capacity:2,teacherId:teacher.id,startDate:now,endDate:f.end});
  await f.post('/schedule/lessons',{...body,groupId:g.id,roomId:room.id});
  const count=await db.groupMember.count(),result=await f.a.send('/groups/'+g.id+'/members','POST',{version:g.version,date:now,reason:'Suniy toqnashuv testi',studentIds:[students[0].id]});expect(result.status).toBe(409);expect(result.data.code).toBe('SCHEDULE_PUPIL');expect(await db.groupMember.count()).toBe(count);
  expect((await f.a.send('/schedule/lessons/'+first.id)).status).toBe(200);
 });
 it('rejects a time revision that removes a used period without changing the old schedule',async()=>{
  const f=await scheduleFixture();const l=await f.post('/schedule/lessons',{...f.body,slotId:f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2).id});
  const count=await db.bellSchedule.count(),r=await f.a.send('/schedule/times/'+f.bell.id+'/revise','POST',{academicYearId:f.year.id,name:'Invalid removed slot',shift:'MORNING',weekDays:5,startDate:scheduleAdd(f.start,7),endDate:f.end,slots:scheduleSlots(5,1),version:f.bell.version,reason:'Suniy yoqolgan vaqt'});expect(r.status).toBe(409);expect(await db.bellSchedule.count()).toBe(count);expect((await f.a.send('/schedule/lessons/'+l.id)).data.endDate).toBe(l.endDate);
 });
});

describe('timetable additional security boundaries',()=>{
 it('rejects valid foreign school IDs without disclosing times or room data',async()=>{
  const f=await scheduleFixture(),sid='schedule-other',yearId=randomUUID(),bellId=randomUUID(),slotId=randomUUID(),roomId=randomUUID();
  await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try {
   await migration.query('INSERT INTO "School" ("id") VALUES ($1)',[sid]);
   await migration.query('INSERT INTO "AcademicYear" ("id","schoolId","name","startDate","endDate") VALUES ($1,$2,$3,$4,$5)',[yearId,sid,'Foreign synthetic year',f.start,f.end]);
   await migration.query('INSERT INTO "Room" ("id","schoolId","code","name","capacity") VALUES ($1,$2,$3,$4,$5)',[roomId,sid,'FOREIGN','Foreign synthetic room',30]);
   await migration.query('INSERT INTO "BellSchedule" ("id","schoolId","academicYearId","name","shift","weekDays","startDate","endDate") VALUES ($1,$2,$3,$4,$5,5,$6,$7::date+1)',[bellId,sid,yearId,'Foreign synthetic times','MORNING',f.start,f.end]);
   await migration.query('INSERT INTO "BellSlot" ("id","schoolId","scheduleId","weekday","ordinal","startMinute","endMinute") VALUES ($1,$2,$3,1,1,510,555)',[slotId,sid,bellId]);
   for(const body of [{...f.body,roomId},{...f.body,slotId}]){const r=await f.a.send('/schedule/lessons','POST',body);expect(r.status).toBe(404);expect(JSON.stringify(r.data)).not.toContain('Foreign');}
   expect((await f.a.send('/schedule/choices?'+new URLSearchParams({scheduleId:bellId,termId:f.term.id,startDate:f.start,endDate:f.end}))).status).toBe(404);
   expect((await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:yearId,date:f.start}))).status).toBe(404);
   const own=await f.a.send('/schedule/times?academicYearId='+f.year.id);expect(JSON.stringify(own.data)).not.toContain('Foreign');
  } finally {
   for(const table of ['BellSlot','BellSchedule','Room','AcademicYear'])await migration.query('DELETE FROM "'+table+'" WHERE "schoolId"=$1',[sid]);
   await migration.query('DELETE FROM "School" WHERE "id"=$1',[sid]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"='school')`);
  }
 });
 it('rolls back a time revision and all lesson closures if its audit fails',async()=>{
  const f=await scheduleFixture(),lesson=await f.post('/schedule/lessons',f.body),before=await db.bellSchedule.count();
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT test_schedule_times CHECK ("action" <> \'SCHEDULE_TIMES_CHANGED\') NOT VALID');
  try {const r=await f.a.send('/schedule/times/'+f.bell.id+'/revise','POST',{academicYearId:f.year.id,name:'Suniy rollback',shift:'MORNING',weekDays:5,startDate:scheduleAdd(f.start,7),endDate:f.end,slots:scheduleSlots(5,2,600),version:f.bell.version,reason:'Suniy audit rollback'});expect(r.status).toBe(500);expect(await db.bellSchedule.count()).toBe(before);expect((await f.a.send('/schedule/lessons/'+lesson.id)).data.version).toBe(lesson.version);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT test_schedule_times');}
 });
 it('ends a recurring rule with a reason and protects time periods on year edits',async()=>{
  const f=await scheduleFixture(),l=await f.post('/schedule/lessons',f.body),date=scheduleAdd(f.start,7);
  expect((await f.a.send('/schedule/lessons/'+l.id+'/end','POST',{date,version:l.version,reason:''})).status).toBe(400);
  const r=await f.post('/schedule/lessons/'+l.id+'/end',{date,version:l.version,reason:'Suniy dars yakunlandi'});expect(r.endDate.slice(0,10)).toBe(date);
  expect((await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+date)).data.lessons).toHaveLength(0);
  expect((await f.a.send('/schedule/week?academicYearId='+f.year.id+'&date='+f.start)).data.lessons).toHaveLength(1);
  await expect(fixtures.academicYear.update({where:{id:f.year.id},data:{endDate:new Date(scheduleAdd(f.end,-1)+'T00:00:00Z')}})).rejects.toBeDefined();
 });
});

describe('statement-level group capacity safety',()=>{
 it('rejects an over-capacity raw batch atomically, including version bumps',async()=>{
  const f=await scheduleFixture(),now=scheduleToday(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id],mode:'LEVEL_GROUP',code:'BATCH_CAP',name:'Suniy sigim',startDate:now,endDate:f.end});
  const group=await f.post('/groups',{schemeId:scheme.id,code:'BATCH_1',name:'Suniy bir orin',capacity:1,teacherId:f.teacher.id,startDate:now,endDate:f.end}),rows=[];
  for(let i=0;i<2;i++){
   const s=await f.post('/students',{lastName:'Suniy',firstName:'Batch'+i,birthDate:'2010-01-01',gender:'MALE',guardian:{lastName:'Suniy',firstName:'Guardian',phone:'+998901234567',relationship:'FATHER'},enrollment:{classId:f.c.id,startDate:now}}),e=await db.classEnrollment.findFirst({where:{studentId:s.id}});
   rows.push({id:randomUUID(),schoolId:'school',schemeId:scheme.id,groupId:group.id,planId:scheme.plans[0].id,studentId:s.id,enrollmentId:e.id,startDate:new Date(now+'T00:00:00Z'),endDate:new Date(scheduleAdd(f.end,1)+'T00:00:00Z')});
  }
  await expect(db.groupMember.createMany({data:rows})).rejects.toBeDefined();expect(await db.groupMember.count()).toBe(0);expect((await db.teachingGroup.findUnique({where:{id:group.id}})).version).toBe(group.version);
  await db.groupMember.create({data:rows[0]});await expect(db.groupMember.create({data:rows[1]})).rejects.toBeDefined();expect(await db.groupMember.count()).toBe(1);
 });
});

const profileBody=(f:any,classIds:string[],slots=scheduleSlots(5,6),startDate=f.start,endDate=f.end)=>({academicYearId:f.year.id,name:'Suniy sinf vaqtlari',shift:'MORNING',weekDays:5,startDate,endDate,classIds,slots});
describe('class bell profiles: scoped breaks, history and atomic moves',()=>{
 it('supports different long breaks in one shift and returns each class own profile',async()=>{
  const f=await scheduleFixture();const first=scheduleSlots(5,9).map(s=>s.ordinal>4?{...s,startMinute:s.startMinute+20,endMinute:s.endMinute+20}:s),second=scheduleSlots(5,9).map(s=>s.ordinal>5?{...s,startMinute:s.startMinute+30,endMinute:s.endMinute+30}:s);
  const a=await f.post('/schedule/times',profileBody(f,[f.c.id],first)),b=await f.post('/schedule/times',profileBody(f,[f.c2.id],second));
  expect(a.allClasses).toBe(false);expect(a.classes[0].classId).toBe(f.c.id);expect(a.slots.find((s:any)=>s.weekday===1&&s.ordinal===5).startMinute).toBe(750);expect(b.slots.find((s:any)=>s.weekday===1&&s.ordinal===6).startMinute).toBe(815);
  for(const [c,profile]of [[f.c,a],[f.c2,b]]){const w=(await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,date:f.start,view:'CLASS',targetId:c.id}))).data;expect(w.schedules.map((x:any)=>x.id)).toEqual([profile.id]);expect(w.schedules[0].visibleDates).toContain(f.start);}
  expect((await f.a.send('/schedule/times?academicYearId='+f.year.id)).data.items).toHaveLength(3);
  const choices=(await f.a.send('/schedule/choices?'+new URLSearchParams({scheduleId:b.id,termId:f.term.id,startDate:f.start,endDate:f.end}))).data;expect(choices.plans).toEqual([]);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,slotId:b.slots[0].id})).status).toBe(409);
 });
 it('rejects duplicate/unknown/wrong-shift scopes, forged flags and concurrent overlap',async()=>{
  const f=await scheduleFixture(),body=profileBody(f,[f.c.id]);
  for(const extra of [{classIds:[f.c.id,f.c.id]},{classIds:[randomUUID()]},{classIds:'invalid'},{allClasses:false},{schoolId:'other'},{shift:'AFTERNOON'}])expect((await f.a.send('/schedule/times','POST',{...body,...extra})).status).toBe(400);
  const result=await Promise.all([f.a.send('/schedule/times','POST',body),f.a.send('/schedule/times','POST',body)]);expect(result.map(r=>r.status).sort()).toEqual([201,409]);expect(await db.bellScheduleClass.count()).toBe(1);
  const created=result.find(r=>r.status===201)!.data;await expect(db.bellScheduleClass.updateMany({where:{scheduleId:created.id},data:{classId:f.c2.id}})).rejects.toBeDefined();await expect(db.bellScheduleClass.deleteMany({where:{scheduleId:created.id}})).rejects.toBeDefined();
 });
 it('moves existing default lessons into a class profile and restores the default after its period',async()=>{
  const f=await scheduleFixture(),old=await f.post('/schedule/lessons',f.body),start=scheduleAdd(f.start,7),end=scheduleAdd(f.start,21),b=await f.post('/schedule/times',profileBody(f,[f.c.id],scheduleSlots(5,2,540),start,end));
  const oldRow=(await f.a.send('/schedule/lessons/'+old.id)).data;expect(oldRow.endDate.slice(0,10)).toBe(start);
  const week=async(date:string)=>(await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,date,view:'CLASS',targetId:f.c.id}))).data;
  expect((await week(f.start)).lessons[0].id).toBe(old.id);const moved=(await week(start)).lessons[0];expect(moved.seriesId).toBe(old.seriesId);expect(moved.slot.startMinute).toBe(540);expect(moved.slot.scheduleId).toBe(b.id);
  const suffix=(await week(scheduleAdd(f.start,28))).lessons[0];expect(suffix.seriesId).toBe(old.seriesId);expect(suffix.slot.scheduleId).toBe(f.bell.id);expect(suffix.slot.startMinute).toBe(510);expect(await db.scheduleLesson.count()).toBe(3);
  const audit=await db.auditEvent.findFirst({where:{action:'SCHEDULE_TIMES_CREATED',entityId:b.id}});expect((audit.after as any).lessons).toHaveLength(1);
  const next=await f.post('/schedule/times/'+b.id+'/revise',{...profileBody(f,[f.c.id],scheduleSlots(5,2,550),scheduleAdd(start,7),end),version:b.version,reason:'Suniy tanaffus tahriri'});expect((await week(scheduleAdd(start,7))).lessons[0].slot.scheduleId).toBe(next.id);expect((await week(start)).lessons[0].slot.startMinute).toBe(540);
 });
 it('rolls back class assignments and moved rules on a room collision or audit failure',async()=>{
  const f=await scheduleFixture(),old=await f.post('/schedule/lessons',f.body),plan=await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.subject.id,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  await f.post('/schedule/lessons',{...f.body,planId:plan.id,slotId:f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2).id});
  let r=await f.a.send('/schedule/times','POST',profileBody(f,[f.c.id],scheduleSlots(5,2,560)));expect(r.status).toBe(409);expect(r.data.code).toBe('SCHEDULE_ROOM');expect(await db.bellSchedule.count()).toBe(1);expect(await db.bellScheduleClass.count()).toBe(0);expect((await f.a.send('/schedule/lessons/'+old.id)).data.version).toBe(old.version);
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT profile_audit_fail CHECK ("action"<>\'SCHEDULE_TIMES_CREATED\') NOT VALID');
  try{r=await f.a.send('/schedule/times','POST',profileBody(f,[f.c.id],scheduleSlots(5,2)));expect(r.status).toBe(500);expect(await db.bellSchedule.count()).toBe(1);expect(await db.bellScheduleClass.count()).toBe(0);expect((await f.a.send('/schedule/lessons/'+old.id)).data.endDate).toBe(old.endDate);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT profile_audit_fail');}
 });
 it('uses one shared level lesson at matching actual times even with different period numbers',async()=>{
  const f=await scheduleFixture(),now=scheduleToday(),a=await f.post('/schedule/times',profileBody(f,[f.c.id],scheduleSlots(5,1))),bs=scheduleSlots(5,2,450).map(s=>s.ordinal===2?{...s,startMinute:510,endMinute:555}:s),b=await f.post('/schedule/times',profileBody(f,[f.c2.id],bs));
  const scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'PROFILE_LEVEL',name:'Suniy umumiy daraja',startDate:now,endDate:f.end}),g=await f.post('/groups',{schemeId:scheme.id,code:'COMMON',name:'Suniy daraja',capacity:5,teacherId:f.teacher.id,startDate:now,endDate:f.end});
  const lesson=await f.post('/schedule/lessons',{termId:f.term.id,slotId:a.slots.find((s:any)=>s.weekday===1).id,groupId:g.id,roomId:f.room.id,startDate:f.start,endDate:f.end});
  for(const [cls,ordinal]of [[f.c,1],[f.c2,2]]){const w=(await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,date:f.start,view:'CLASS',targetId:cls.id}))).data;expect(w.lessons[0].id).toBe(lesson.id);expect(w.lessons[0].slot.ordinal).toBe(ordinal);}
  const r=await f.a.send('/schedule/lessons','POST',{termId:f.term.id,slotId:b.slots.find((s:any)=>s.weekday===1&&s.ordinal===1).id,groupId:g.id,roomId:f.room.id,startDate:f.start,endDate:f.end});expect(r.status).toBe(409);expect(r.data.code).toBe('SCHEDULE_PROFILE');expect(await db.scheduleLesson.count()).toBe(1);
 });
 it('enforces scope compatibility through raw runtime writes and rejects valid foreign class IDs',async()=>{
  const f=await scheduleFixture(),a=await f.post('/schedule/times',profileBody(f,[f.c.id],scheduleSlots(5,2,560)));
  await expect(db.scheduleLesson.create({data:{id:randomUUID(),schoolId:'school',seriesId:randomUUID(),slotId:f.slot.id,planId:f.plan.id,teacherId:f.teacher.id,roomId:f.room.id,startDate:new Date(f.start),endDate:new Date(scheduleAdd(f.end,1))}})).rejects.toBeDefined();
  await expect(db.bellScheduleClass.create({data:{schoolId:'school',scheduleId:a.id,classId:f.c2.id}})).rejects.toBeDefined();
  const sid='profile-foreign',yid=randomUUID(),cid=randomUUID();await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{await fixtures.school.create({data:{id:sid}});await fixtures.academicYear.create({data:{id:yid,schoolId:sid,name:'Suniy begona yil',startDate:new Date(f.start),endDate:new Date(f.end)}});await fixtures.schoolClass.create({data:{id:cid,schoolId:sid,academicYearId:yid,code:'PRIVATE',grade:7,label:'A',shift:'MORNING',capacity:24}});const r=await f.a.send('/schedule/times','POST',profileBody(f,[cid]));expect(r.status).toBe(400);expect(JSON.stringify(r.data)).not.toContain('PRIVATE');}finally{for(const table of ['SchoolClass','AcademicYear','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',[sid]);await migration.query('ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"=\'school\')');}
 });
});

describe('recreating ended schemes without rewriting history',()=>{
 for(const mode of ['INTERNAL_GROUP','LEVEL_GROUP'])it('recreates '+mode+' after ending pupils and deleting its scheme',async()=>{
  const f=await groupFixture(1),date=groupToday();let scheme=f.scheme,group=f.group;
  const deleteGroup=async(g:any)=>{const fresh=(await f.a.send('/groups/'+g.id)).data;expect((await f.a.send('/groups/'+g.id+'/delete','POST',{version:fresh.version,reason:'Suniy sxema almashtirish'})).status).toBe(201);};
  const deleteScheme=async(s:any)=>{const current=(await f.a.send('/groups/schemes')).data.items.find((x:any)=>x.id===s.id);expect((await f.a.send('/groups/schemes/'+s.id+'/delete','POST',{version:current.version,reason:'Suniy sxemani qayta yaratish'})).status).toBe(201);};
  if(mode==='INTERNAL_GROUP'){await deleteGroup(group);await deleteScheme(scheme);scheme=(await f.a.send('/groups/schemes','POST',{...f.body,mode,code:'INTERNAL_NEW',startDate:date})).data;group=(await f.a.send('/groups','POST',{...f.groupBody,schemeId:scheme.id,code:'INTERNAL_1',startDate:date})).data;}
  expect((await f.a.send('/groups/'+group.id+'/members','POST',membersBody(group,[f.student.id],mode==='LEVEL_GROUP'?groupDates.startDate:date))).status).toBe(201);
  const version=(await f.a.send('/groups/'+group.id)).data.version;expect((await f.a.send('/groups/'+group.id+'/members/end','POST',{version,date,studentIds:[f.student.id],reason:'Suniy guruhni yakunlash'})).status).toBe(201);
  await deleteGroup(group);await deleteScheme(scheme);const before=await db.classTeachingPlan.findMany({where:{schemeId:scheme.id}}),members=await db.groupMember.count();
  const defaults=(await f.a.send('/groups/schemes/defaults','POST',{academicYearId:f.year.id,subjectId:f.subject.id,classIds:[f.schoolClass.id],mode})).data;expect(defaults.startDate).toBe(date);
  const created=await f.a.send('/groups/schemes','POST',{...f.body,mode,code:defaults.code,name:defaults.name,startDate:defaults.startDate});expect(created.status).toBe(201);expect(created.data.id).not.toBe(scheme.id);
  expect((await f.a.send('/groups','POST',{...f.groupBody,schemeId:created.data.id,startDate:date})).status).toBe(201);expect(await db.classTeachingPlan.findMany({where:{schemeId:scheme.id}})).toEqual(before);expect(await db.groupMember.count()).toBe(members);
  expect((await f.a.send('/groups/schemes','POST',{...f.body,mode,code:'OVERLAP_NEW',startDate:date})).status).toBe(409);
 });
 it('ignores future zero-length cancelled plans but keeps real historical overlap blocked',async()=>{
  const f=await groupFixture(1);const g=(await f.a.send('/groups/'+f.group.id)).data;expect((await f.a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Suniy foydalanilmagan guruh'})).status).toBe(201);const old=(await f.a.send('/groups/schemes')).data.items[0];expect((await f.a.send('/groups/schemes/'+old.id+'/delete','POST',{version:old.version,reason:'Suniy oldingi tarix'})).status).toBe(201);
  const future=scheduleAdd(groupToday(),10),body={...f.body,code:'FUTURE',startDate:future},s=await f.a.send('/groups/schemes','POST',body);expect(s.status).toBe(201);expect((await f.a.send('/groups/schemes/'+s.data.id+'/delete','POST',{version:s.data.version,reason:'Suniy kelgusi sxema'})).status).toBe(201);
  const cancelled=await db.classTeachingPlan.findFirst({where:{schemeId:s.data.id}});expect(cancelled.startDate).toEqual(cancelled.endDate);
  expect((await f.a.send('/groups/schemes','POST',{...f.body,code:'RECREATE_FUTURE',startDate:groupToday()})).status).toBe(201);
  expect((await f.a.send('/groups/schemes','POST',{...f.body,code:'PAST_OVERLAP'})).status).toBe(409);
 });
});

async function quarterFixture(){
 const f=await scheduleFixture(),firstEnd=scheduleAdd(f.start,20),secondStart=scheduleAdd(f.start,21);
 const changed=await f.a.send('/academic/terms/'+f.term.id,'PATCH',{name:'1-chorak',order:1,startDate:scheduleToday(),endDate:firstEnd,status:'PLANNED',version:f.term.version});expect(changed.status).toBe(200);
 const term=changed.data,target=await f.post('/academic/years/'+f.year.id+'/terms',{name:'2-chorak',order:2,startDate:secondStart,endDate:f.end});
 const body={...f.body,termId:term.id,endDate:firstEnd},copy={sourceTermId:term.id,targetTermId:target.id,sourceDate:firstEnd};
 return {...f,term,target,firstEnd,secondStart,body,copy};
}
describe('quarter timetable: bounds, read-only history and atomic copies',()=>{
 it('requires a quarter for new lessons and protects scoped year/date bounds',async()=>{
  const f=await quarterFixture(),{termId,...missing}=f.body;
  expect((await f.a.send('/schedule/lessons','POST',missing)).status).toBe(400);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,termId:randomUUID()})).status).toBe(404);
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,endDate:f.end})).data.code).toBe('SCHEDULE_TERM');
  const year=await f.post('/academic/years',{name:'Other scoped year',startDate:scheduleAdd(f.end,1),endDate:scheduleAdd(f.end,60)}),other=await f.post('/academic/years/'+year.id+'/terms',{name:'Other term',order:1,startDate:scheduleAdd(f.end,1),endDate:scheduleAdd(f.end,60)});
  expect((await f.a.send('/schedule/lessons','POST',{...f.body,termId:other.id})).data.code).toBe('SCHEDULE_TERM');
  expect((await f.a.send('/schedule/choices?'+new URLSearchParams({scheduleId:f.bell.id,termId:f.term.id,startDate:f.start,endDate:f.end}))).data.code).toBe('SCHEDULE_TERM');
  const lesson=await f.post('/schedule/lessons',f.body);
  await expect(db.scheduleLesson.create({data:{id:randomUUID(),seriesId:randomUUID(),schoolId:'school',slotId:f.slot.id,planId:f.plan.id,teacherId:f.teacher.id,roomId:f.room.id,startDate:new Date(f.start+'T00:00:00Z'),endDate:new Date(scheduleAdd(f.firstEnd,1)+'T00:00:00Z')}})).rejects.toBeDefined();
  expect(lesson.term.id).toBe(f.term.id);expect(await db.scheduleLesson.count()).toBe(1);
 });
 it('expands a typical week without creating per-week rows and limits quarter boundary days',async()=>{
  const f=await quarterFixture(),lesson=await f.post('/schedule/lessons',f.body);
  for(const offset of [0,7,14]){const q=new URLSearchParams({academicYearId:f.year.id,termId:f.term.id,date:scheduleAdd(f.start,offset),view:'CLASS',targetId:f.c.id});const r=await f.a.send('/schedule/week?'+q);expect(r.status).toBe(200);expect(r.data.lessons).toHaveLength(1);expect(r.data.lessons[0].id).toBe(lesson.id);expect(r.data.term.id).toBe(f.term.id);}
  expect(await db.scheduleLesson.count()).toBe(1);
  const bad=await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId:f.target.id,date:f.start}));expect(bad.data.code).toBe('SCHEDULE_TERM');
  const r=await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId:f.target.id,date:f.end}));expect(r.status).toBe(200);expect(r.data.schedules.flatMap((b:any)=>b.visibleDates).every((d:string)=>d>=f.secondStart&&d<=f.end)).toBe(true);expect(r.data.lessons).toHaveLength(0);
 });
 it('keeps a closed quarter readable, blocks UI/API and direct DB writes and guards retained term dates',async()=>{
  const f=await quarterFixture(),l=await f.post('/schedule/lessons',f.body);
  const shrink=await f.a.send('/academic/terms/'+f.term.id,'PATCH',{name:f.term.name,order:1,startDate:scheduleToday(),endDate:scheduleAdd(f.firstEnd,-1),status:'PLANNED',version:f.term.version});expect(shrink.data.code).toBe('SCHEDULE_TERM');
  const closed=await f.a.send('/academic/terms/'+f.term.id,'PATCH',{name:f.term.name,order:1,startDate:scheduleToday(),endDate:f.firstEnd,status:'CLOSED',version:f.term.version});expect(closed.status).toBe(200);
  expect((await f.a.send('/schedule/lessons/'+l.id)).status).toBe(200);
  expect((await f.a.send('/schedule/lessons/'+l.id+'/end','POST',{date:f.start,version:l.version,reason:'Closed term mutation'})).data.code).toBe('SCHEDULE_TERM');
  expect((await f.a.send('/schedule/lessons/'+l.id+'/revise','POST',{...f.body,startDate:scheduleAdd(f.start,7),version:l.version,reason:'Closed term mutation'})).data.code).toBe('SCHEDULE_TERM');
  await expect(db.scheduleLesson.update({where:{id:l.id},data:{endDate:new Date(f.start+'T00:00:00Z'),version:{increment:1}}})).rejects.toBeDefined();
  await expect(db.term.update({where:{id:f.term.id},data:{status:'PLANNED'}})).rejects.toBeDefined();
  expect((await f.a.send('/schedule/lessons','POST',f.body)).data.code).toBe('SCHEDULE_TERM');
  expect((await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId:f.term.id,date:f.start}))).data.lessons).toHaveLength(1);
 });
 it('previews with rollback, copies a closed source into new dates and rejects repeat/parallel confirmations',async()=>{
  const f=await quarterFixture(),l=await f.post('/schedule/lessons',f.body);await f.a.send('/academic/terms/'+f.term.id,'PATCH',{name:f.term.name,order:1,startDate:scheduleToday(),endDate:f.firstEnd,status:'CLOSED',version:f.term.version});
  const auditBefore=await db.auditEvent.count(),preview=await f.post('/schedule/quarters/preview',f.copy);expect(preview.items).toHaveLength(1);expect(await db.scheduleLesson.count()).toBe(1);expect(await db.auditEvent.count()).toBe(auditBefore);
  const responses=await Promise.all([f.a.send('/schedule/quarters/copy','POST',{...f.copy,fingerprint:preview.fingerprint,reason:'Approved quarter copy'}),f.a.send('/schedule/quarters/copy','POST',{...f.copy,fingerprint:preview.fingerprint,reason:'Approved quarter copy'})]);expect(responses.map(r=>r.status).sort()).toEqual([201,409]);
  expect(await db.scheduleLesson.count()).toBe(2);expect(await db.auditEvent.count({where:{action:'SCHEDULE_QUARTER_COPIED',entityId:f.target.id}})).toBe(1);
  const next=await db.scheduleLesson.findFirst({where:{termId:f.target.id}});expect(next!.startDate.toISOString().slice(0,10)).toBe(f.secondStart);expect(next!.seriesId).not.toBe(l.seriesId);
  expect((await f.a.send('/schedule/lessons/'+l.id)).data.endDate).toBe(l.endDate);
 });
 it('copies the chosen revision and applies target class time profiles',async()=>{
  const f=await quarterFixture(),l=await f.post('/schedule/lessons',f.body);
  await f.post('/schedule/lessons/'+l.id+'/revise',{...f.body,startDate:scheduleAdd(f.start,7),roomId:f.room2.id,version:l.version,reason:'Room changes mid quarter'});
  const profile=await f.post('/schedule/times',profileBody(f,[f.c.id],scheduleSlots(5,2,600),f.secondStart,f.end));
  const p=await f.post('/schedule/quarters/preview',f.copy);expect(p.items).toHaveLength(1);expect(p.items[0].room.id).toBe(f.room2.id);expect(p.items[0].slotId).toBe(profile.slots.find((s:any)=>s.weekday===1&&s.ordinal===1).id);
  await f.post('/schedule/quarters/copy',{...f.copy,fingerprint:p.fingerprint,reason:'New quarter with revised rooms'});
  const q=new URLSearchParams({academicYearId:f.year.id,termId:f.target.id,date:f.secondStart,view:'CLASS',targetId:f.c.id}),w=(await f.a.send('/schedule/week?'+q)).data;expect(w.lessons).toHaveLength(1);expect(w.lessons[0].slot.startMinute).toBe(600);
 });
 it('rejects stale preview, forged digest and source dates outside the source quarter',async()=>{
  const f=await quarterFixture();await f.post('/schedule/lessons',f.body);const p=await f.post('/schedule/quarters/preview',f.copy);
  expect((await f.a.send('/schedule/quarters/copy','POST',{...f.copy,fingerprint:'0'.repeat(64),reason:'Forged copy digest'})).data.code).toBe('SCHEDULE_COPY_STALE');
  const rename=await f.a.send('/academic/rooms/'+f.room.id,'PATCH',{code:f.room.code,name:'Changed target room',capacity:30,type:'GENERAL',active:true,version:f.room.version});expect(rename.status).toBe(200);
  expect((await f.a.send('/schedule/quarters/copy','POST',{...f.copy,fingerprint:p.fingerprint,reason:'Stale copy preview'})).data.code).toBe('SCHEDULE_COPY_STALE');
  expect((await f.a.send('/schedule/quarters/preview','POST',{...f.copy,sourceDate:f.secondStart})).data.code).toBe('SCHEDULE_TERM');
  expect(await db.scheduleLesson.count({where:{termId:f.target.id}})).toBe(0);
 });
 it('checks teacher conflicts and inactive target sources during preview without artifacts',async()=>{
  const f=await quarterFixture();await f.post('/schedule/lessons',f.body);
  const p=await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.subject.id,teacherId:f.teacher.id,startDate:f.start,endDate:f.end});
  const target=await f.post('/schedule/lessons',{...f.body,termId:f.target.id,planId:p.id,roomId:f.room2.id,startDate:f.secondStart,endDate:f.end}),count=await db.scheduleLesson.count(),audits=await db.auditEvent.count();
  expect((await f.a.send('/schedule/quarters/preview','POST',f.copy)).data.code).toBe('SCHEDULE_TEACHER');expect(await db.scheduleLesson.count()).toBe(count);expect(await db.auditEvent.count()).toBe(audits);
  await f.post('/schedule/lessons/'+target.id+'/end',{date:f.secondStart,version:target.version,reason:'End conflicting planned lesson'});
  await db.classTeachingPlan.update({where:{id:f.plan.id},data:{endDate:new Date(f.secondStart+'T00:00:00Z'),version:{increment:1}}});
  expect((await f.a.send('/schedule/quarters/preview','POST',f.copy)).data.code).toBe('SCHEDULE_SOURCE');expect(await db.scheduleLesson.count({where:{termId:f.target.id,version:0}})).toBe(0);
 });
 it('rolls back all copied lessons when audit persistence fails',async()=>{
  const f=await quarterFixture();await f.post('/schedule/lessons',f.body);const p=await f.post('/schedule/quarters/preview',f.copy);
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT quarter_audit_fail CHECK ("action" <> \'SCHEDULE_QUARTER_COPIED\') NOT VALID');
  try{expect((await f.a.send('/schedule/quarters/copy','POST',{...f.copy,fingerprint:p.fingerprint,reason:'Atomic audit quarter test'})).status).toBe(500);expect(await db.scheduleLesson.count({where:{termId:f.target.id}})).toBe(0);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT quarter_audit_fail');}
 });
 it('protects quarter endpoints, CSRF, overposting and cross-school term references',async()=>{
  const f=await quarterFixture(),anon=new Agent();await anon.prepare();const others=[];for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT'])others.push(await otherRole(role));
  for(const a of [anon,...others]){expect((await a.send('/schedule/terms?academicYearId='+f.year.id)).status).toBe(a===anon?401:403);for(const path of ['/schedule/quarters/preview','/schedule/quarters/copy'])expect((await a.send(path,'POST',f.copy)).status).toBe(a===anon?401:403);}
  expect((await f.a.send('/schedule/quarters/preview','POST',f.copy,{'x-csrf-token':''})).status).toBe(403);
  expect((await f.a.send('/schedule/quarters/preview','POST',{...f.copy,teacherId:f.teacher.id})).status).toBe(400);
  const sid='quarter-other',yearId=randomUUID(),termId=randomUUID();
  await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try {
  await migration.query('INSERT INTO "School"("id","name") VALUES($1,$2)',[sid,'Foreign school']);await migration.query('INSERT INTO "AcademicYear"("id","schoolId","name","startDate","endDate") VALUES($1,$2,$3,$4,$5)',[yearId,sid,'Foreign year',f.start,f.end]);await migration.query('INSERT INTO "Term"("id","schoolId","academicYearId","name","order","startDate","endDate") VALUES($1,$2,$3,$4,1,$5,$6)',[termId,sid,yearId,'Foreign term',f.start,f.end]);
  for(const path of ['/schedule/quarters/preview','/schedule/quarters/copy']){const r=await f.a.send(path,'POST',{...f.copy,targetTermId:termId,...(path.endsWith('copy')?{fingerprint:'0'.repeat(64),reason:'Foreign scoped copy'}:{})});expect(r.status).toBe(404);expect(JSON.stringify(r.data)).not.toContain('Foreign');}
  const response=await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId,date:f.start}));expect(response.status).toBe(404);
  } finally {for(const table of ['Term','AcademicYear','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',[sid]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"='school')`);}
 });
});

describe('quarter copies of shared groups',()=>{
 it('keeps parallel level lessons single, checks target group assignments and shows matching class periods',async()=>{
  const f=await quarterFixture(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'QUARTER_LEVEL',name:'Suniy daraja choragi',startDate:scheduleToday(),endDate:f.end});
  const groups=[];for(let i=0;i<2;i++)groups.push(await f.post('/groups',{schemeId:scheme.id,code:'QLEVEL_'+i,name:'Suniy daraja '+i,capacity:2,teacherId:i?f.teacher2.id:f.teacher.id,startDate:scheduleToday(),endDate:f.end}));
  for(let i=0;i<2;i++)await f.post('/schedule/lessons',{...f.body,planId:undefined,groupId:groups[i].id,roomId:i?f.room2.id:f.room.id});
  const slots=scheduleSlots(5,2,450).map(s=>s.ordinal===2?{...s,startMinute:510,endMinute:555}:s);await f.post('/schedule/times',profileBody(f,[f.c2.id],slots,f.secondStart,f.end));
  const p=await f.post('/schedule/quarters/preview',f.copy);expect(p.items).toHaveLength(2);
  await f.post('/schedule/quarters/copy',{...f.copy,fingerprint:p.fingerprint,reason:'Shared parallel group quarter copy'});
  const ids=[];for(const [c,ordinal] of [[f.c,1],[f.c2,2]]){const r=await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId:f.target.id,date:f.secondStart,view:'CLASS',targetId:c.id}));expect(r.data.lessons).toHaveLength(2);expect(r.data.lessons.every((l:any)=>l.slot.ordinal===ordinal&&l.mode==='LEVEL_GROUP')).toBe(true);ids.push(r.data.lessons.map((l:any)=>l.id).sort());}expect(ids[0]).toEqual(ids[1]);expect(await db.scheduleLesson.count({where:{termId:f.target.id}})).toBe(2);
 });
});

describe('quarter time boundaries and legacy continuity',()=>{
 it('splits a copied quarter at a temporary class profile and returns to the default',async()=>{
  const f=await quarterFixture();await f.post('/schedule/lessons',f.body);
  const start=scheduleAdd(f.secondStart,7),end=scheduleAdd(f.secondStart,13),profile=await f.post('/schedule/times',profileBody(f,[f.c.id],scheduleSlots(5,2,600),start,end));
  const p=await f.post('/schedule/quarters/preview',f.copy);expect(p.items).toHaveLength(3);expect(await db.scheduleLesson.count()).toBe(1);
  await f.post('/schedule/quarters/copy',{...f.copy,fingerprint:p.fingerprint,reason:'Temporary profile quarter copy'});
  const copied=await db.scheduleLesson.findMany({where:{termId:f.target.id}});expect(new Set(copied.map((x:any)=>x.seriesId)).size).toBe(1);const history=(await f.a.send('/schedule/lessons/'+copied[0].id+'/history')).data;expect(history.items).toHaveLength(3);
  for(const [date,expected] of [[f.secondStart,f.bell.id],[start,profile.id],[scheduleAdd(end,1),f.bell.id]]){const r=await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId:f.target.id,date,view:'CLASS',targetId:f.c.id}));expect(r.data.lessons).toHaveLength(1);expect(r.data.lessons[0].slot.scheduleId).toBe(expected);}
 });
 it('retains legacy IDs/history and lets bell revisions continue an existing legacy series only',async()=>{
  const f=await scheduleFixture(),id=randomUUID();
  // Reproduce an already-migrated pre-quarter row, using the isolated fixture role.
  await migration.query('ALTER TABLE "ScheduleLesson" DISABLE TRIGGER schedule_term_validate');
  try{await migration.query('INSERT INTO "ScheduleLesson"("id","schoolId","seriesId","slotId","planId","teacherId","roomId","startDate","endDate") VALUES($1,$2,$1,$3,$4,$5,$6,$7,$8::date+1)',[id,'school',f.slot.id,f.plan.id,f.teacher.id,f.room.id,f.start,f.end]);}finally{await migration.query('ALTER TABLE "ScheduleLesson" ENABLE TRIGGER schedule_term_validate');}
  const summary=(await f.a.send('/schedule/terms?academicYearId='+f.year.id)).data;expect(summary.legacyCount).toBe(1);
  const original=(await f.a.send('/schedule/lessons/'+id)).data;expect(original.termId).toBeNull();
  const profile=await f.post('/schedule/times',profileBody(f,[f.c.id],scheduleSlots(5,2,600),scheduleAdd(f.start,7),f.end));
  const q=new URLSearchParams({academicYearId:f.year.id,legacy:'1',date:scheduleAdd(f.start,7),view:'CLASS',targetId:f.c.id}),r=await f.a.send('/schedule/week?'+q);expect(r.data.lessons).toHaveLength(1);expect(r.data.lessons[0].seriesId).toBe(id);expect(r.data.lessons[0].termId).toBeNull();expect(r.data.lessons[0].slot.scheduleId).toBe(profile.id);
  const history=(await f.a.send('/schedule/lessons/'+id+'/history')).data.items;expect(history).toHaveLength(2);expect(history.some((l:any)=>l.id===id)).toBe(true);
 });
});

describe('quarter school-wide copy volume',()=>{
 it('previews and copies 720 class lessons within the strict transaction budget without per-row source reads',async()=>{
  const f=await quarterFixture(),slots=Array.from({length:6},(_,d)=>Array.from({length:30},(_,i)=>({weekday:d+1,ordinal:i+1,startMinute:510+i*11,endMinute:520+i*11}))).flat();
  const bell=await f.post('/schedule/times/'+f.bell.id+'/revise',{academicYearId:f.year.id,name:'Suniy hajm vaqtlar',shift:'MORNING',weekDays:6,startDate:f.start,endDate:f.end,slots,version:f.bell.version,reason:'Suniy maktab hajmi jadvali'});
  const combos=[{plan:f.plan,teacher:f.teacher,room:f.room}];
  for(let i=1;i<4;i++){const room=await f.post('/academic/rooms',{code:'QV'+i,name:'Suniy hajm xona '+i,capacity:24,type:'GENERAL'}),c=i===1?f.c2:await f.post('/academic/classes',{academicYearId:f.year.id,code:'4'+String.fromCharCode(63+i),grade:4,label:String.fromCharCode(63+i),shift:'MORNING',capacity:24,mainRoomId:room.id});
   const teacher=i===1?f.teacher2:await f.post('/staff',{employeeNo:'QV'+i,lastName:'Suniy',firstName:'Hajm ustoz '+i,kind:'TEACHER',position:'O‘qituvchi',phone:'',startDate:scheduleToday(),subjectIds:[f.subject.id]});const plan=await f.post('/groups/plans',{classId:c.id,subjectId:f.subject.id,teacherId:teacher.id,startDate:f.start,endDate:f.end});combos.push({plan,teacher,room});}
  await db.scheduleLesson.createMany({data:combos.flatMap(x=>bell.slots.map((s:any)=>{const id=randomUUID();return {id,seriesId:id,schoolId:'school',termId:f.term.id,slotId:s.id,planId:x.plan.id,teacherId:x.teacher.id,roomId:x.room.id,startDate:new Date(f.start+'T00:00:00Z'),endDate:new Date(scheduleAdd(f.firstEnd,1)+'T00:00:00Z')};}))});
  const before=await db.auditEvent.count(),started=performance.now(),p=await f.post('/schedule/quarters/preview',f.copy);expect(p.items).toHaveLength(720);expect(performance.now()-started).toBeLessThan(10000);expect(await db.scheduleLesson.count()).toBe(720);expect(await db.auditEvent.count()).toBe(before);
  const copying=performance.now(),copied=await f.post('/schedule/quarters/copy',{...f.copy,fingerprint:p.fingerprint,reason:'Suniy butun maktab chorak nusxasi'});expect(copied.count).toBe(720);expect(performance.now()-copying).toBeLessThan(10000);expect(await db.scheduleLesson.count({where:{termId:f.target.id}})).toBe(720);expect(await db.auditEvent.count({where:{action:'SCHEDULE_QUARTER_COPIED',entityId:f.target.id}})).toBe(1);
 },60_000);
});

describe('quarter copy target class scope',()=>{
 it('previews the target group classes when a previous class plan has ended',async()=>{
  const f=await quarterFixture(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'TARGET_CLASSES',name:'Suniy yangilangan tarkib',startDate:scheduleToday(),endDate:f.end}),g=await f.post('/groups',{schemeId:scheme.id,code:'TARGET_GROUP',name:'Suniy daraja',capacity:2,teacherId:f.teacher.id,startDate:scheduleToday(),endDate:f.end});
  await f.post('/schedule/lessons',{...f.body,planId:undefined,groupId:g.id});
  const old=await db.classTeachingPlan.findFirst({where:{schemeId:scheme.id,classId:f.c.id}});await db.classTeachingPlan.update({where:{id:old.id},data:{endDate:new Date(f.secondStart+'T00:00:00Z'),version:{increment:1}}});
  const p=await f.post('/schedule/quarters/preview',f.copy);expect(p.items[0].classes.map((c:any)=>c.id)).toEqual([f.c2.id]);await f.post('/schedule/quarters/copy',{...f.copy,fingerprint:p.fingerprint,reason:'Updated target quarter class scope'});
  for(const [c,count] of [[f.c,0],[f.c2,1]]){const w=(await f.a.send('/schedule/week?'+new URLSearchParams({academicYearId:f.year.id,termId:f.target.id,date:f.secondStart,view:'CLASS',targetId:c.id}))).data;expect(w.lessons).toHaveLength(count);}
 });
});

async function scheduleUpload(a:Agent,scope:Record<string,string>,bytes:Buffer,filename='dars-jadvali.xlsx',overrides:Record<string,string>={}){
 const form=new FormData();form.append('file',new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename);
 const response=await domainFixtureFetch(fixtures,base+'/api/imports/schedule?'+new URLSearchParams(scope),{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...overrides},body:form});return {status:response.status,data:await response.json()};
}
const scheduleScope=(f:any)=>({termId:f.term.id,classId:f.c.id,startDate:f.start,endDate:f.body.endDate});
async function matrixBytes(rows:string[][],days=5){const {templateParts,zipParts}=require('../apps/api/dist/teacher-xlsx');return zipParts(templateParts(rows,days===6?'schedule6':'schedule5'));}
describe('simple schedule import: scoped matrix, preview and atomic validation',()=>{
 it('imports fan names and derives teachers, main room, period times and quarter without duplicate weeks',async()=>{
  const f=await quarterFixture(),scope=scheduleScope(f),bytes=await matrixBytes([['1','  SUNIY MATEMATIKA  ','','','',''],['2',f.subject.name,'','','','']]);
  const preview=await scheduleUpload(f.a,scope,bytes);expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.status).toBe('READY');expect(preview.data.items).toHaveLength(2);expect(await db.scheduleLesson.count()).toBe(0);
  expect(preview.data.items.map((x:any)=>[x.startMinute,x.endMinute,x.roomId])).toEqual([[510,555,f.room.id],[565,610,f.room.id]]);
  const stored=await db.scheduleImport.findUnique({where:{id:preview.data.id}});expect(stored.encryptedPreview).not.toContain(f.subject.name);expect(stored.encryptedPreview).not.toContain(f.teacher.firstName);
  const results=await Promise.all([1,2].map(()=>f.a.send('/imports/schedule/'+preview.data.id+'/confirm','POST',{version:1})));expect(results.map(x=>x.status)).toEqual([201,201]);expect(results[0].data.accepted).toBe(2);expect(await db.scheduleLesson.count()).toBe(2);
  expect(await db.auditEvent.count({where:{action:'SCHEDULE_IMPORT_COMPLETED',entityId:preview.data.id}})).toBe(1);expect((await db.scheduleImport.findUnique({where:{id:preview.data.id}})).encryptedPreview).toBeNull();
  const repeat=await scheduleUpload(f.a,scope,bytes);expect(repeat.data.status).toBe('READY');expect(repeat.data.unchanged).toBe(2);expect((await f.a.send('/imports/schedule/'+repeat.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(0);expect(await db.scheduleLesson.count()).toBe(2);
  const text=JSON.stringify(preview.data);for(const name of ['passwordHash','birthDate','phone','guardian','securityVersion','encryptedPreview','schoolId'])expect(text).not.toContain('"'+name+'"');
 });
 it('rejects unknown fan names and another class fan plan without guessing or saving a partial file',async()=>{
  const f=await quarterFixture();await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.second.id,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  const r=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.subject.name,f.second.name,'Unknown fan','','']]));expect(r.data.status).toBe('INVALID');expect(r.data.issues).toHaveLength(2);expect(r.data.cells.find((x:any)=>x.weekday===2).options).toEqual([]);expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.scheduleLesson.count()).toBe(0);
 });
 it('checks file-internal room/teacher conflicts in preview and retains no trial lessons',async()=>{
  const f=await quarterFixture(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'IMPORT_LEVEL',name:'Suniy import darajasi',startDate:f.start,endDate:f.end});
  const gs=[];for(let i=0;i<2;i++)gs.push(await f.post('/groups',{schemeId:scheme.id,code:'LV'+i,name:'Suniy daraja '+i,capacity:5,teacherId:i?f.teacher2.id:f.teacher.id,startDate:f.start,endDate:f.end}));
  const r=await scheduleUpload(f.a,{...scheduleScope(f),roomId:f.room.id},await matrixBytes([['1',f.second.name,'','','','']]));expect(r.data.status).toBe('INVALID');expect(r.data.cells[0].selected).toHaveLength(2);expect(r.data.issues.some((x:any)=>/Xona/.test(x.message))).toBe(true);expect(await db.scheduleLesson.count()).toBe(0);
  const choices=[{cell:'2:1',sources:gs.map(g=>'G:'+g.id),rooms:gs.map((g,i)=>({sourceKey:'G:'+g.id,roomId:i?f.room2.id:f.room.id}))}];
  const review=await f.a.send('/imports/schedule/'+r.data.id+'/review','POST',{version:1,choices});expect(review.status,JSON.stringify(review.data)).toBe(201);expect(review.data.status).toBe('READY');expect(review.data.items).toHaveLength(2);expect(await db.scheduleLesson.count()).toBe(0);
  expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(2);expect(await db.scheduleLesson.count()).toBe(2);
  const other=await scheduleUpload(f.a,{...scheduleScope(f),classId:f.c2.id,roomId:f.room.id},await matrixBytes([['1',f.second.name,'','','','']]));
  const reused=await f.a.send('/imports/schedule/'+other.data.id+'/review','POST',{version:1,choices});expect(reused.data.status).toBe('READY');expect(reused.data.unchanged).toBe(2);expect((await f.a.send('/imports/schedule/'+other.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(0);
 });
 it('supports selecting just one group per cell for nonparallel lessons and rejects foreign source/room IDs',async()=>{
  const f=await quarterFixture(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id],mode:'LEVEL_GROUP',code:'SINGLE_GROUP',name:'Suniy tanlov',startDate:f.start,endDate:f.end}),g=await f.post('/groups',{schemeId:scheme.id,code:'A',name:'Suniy A',capacity:2,teacherId:f.teacher.id,startDate:f.start,endDate:f.end});
  const r=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.second.name,'','','','']]));expect(r.data.status).toBe('INVALID');
  expect((await f.a.send('/imports/schedule/'+r.data.id+'/review','POST',{version:1,choices:[{cell:'2:1',sources:['G:'+randomUUID()],rooms:[]}]})).status).toBe(400);
  const choices=[{cell:'2:1',sources:['G:'+g.id],rooms:[{sourceKey:'G:'+g.id,roomId:randomUUID()}]}];expect((await f.a.send('/imports/schedule/'+r.data.id+'/review','POST',{version:1,choices})).data.status).toBe('INVALID');choices[0].rooms[0].roomId=f.room.id;const p=await f.a.send('/imports/schedule/'+r.data.id+'/review','POST',{version:1,choices});expect(p.data.status).toBe('READY');expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);
 });
 it('derives staggered class pauses from separate profiles in the same shift',async()=>{
  const f=await quarterFixture();await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.subject.id,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  const zero=scheduleSlots().map(s=>s.ordinal===2?{...s,startMinute:555,endMinute:600}:s),late=scheduleSlots().map(s=>s.ordinal===2?{...s,startMinute:585,endMinute:630}:s);
  await f.post('/schedule/times',profileBody(f,[f.c.id],zero));await f.post('/schedule/times',profileBody(f,[f.c2.id],late));
  for(const [classId,expected]of [[f.c.id,555],[f.c2.id,585]]){const r=await scheduleUpload(f.a,{...scheduleScope(f),classId},await matrixBytes([['2',f.subject.name,'','','','']]));expect(r.data.status).toBe('READY');expect(r.data.items[0].startMinute).toBe(expected);await f.post('/imports/schedule/'+r.data.id+'/confirm',{version:1});}expect(await db.scheduleLesson.count()).toBe(2);
 });
 it('partitions a quarter at bell revisions and keeps one series for each recurring imported lesson',async()=>{
  const f=await quarterFixture(),cut=scheduleAdd(f.start,7);await f.post('/schedule/times/'+f.bell.id+'/revise',{academicYearId:f.year.id,name:'Suniy keyingi vaqt',shift:'MORNING',weekDays:5,startDate:cut,endDate:f.end,slots:scheduleSlots(5,2,600),classIds:[],version:f.bell.version,reason:'Suniy import davrini bo‘lish'});
  const r=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.subject.name,'','','','']]));expect(r.data.status).toBe('READY');expect(r.data.items.map((x:any)=>x.startMinute)).toEqual([510,600]);await f.post('/imports/schedule/'+r.data.id+'/confirm',{version:1});const rows=await db.scheduleLesson.findMany();expect(rows).toHaveLength(2);expect(new Set(rows.map(x=>x.seriesId)).size).toBe(1);
 });
 it('supports six days with shorter Saturday and rejects unavailable periods',async()=>{
  const f=await quarterFixture();await f.post('/schedule/times/'+f.bell.id+'/revise',{academicYearId:f.year.id,name:'Suniy 6 kun',shift:'MORNING',weekDays:6,startDate:f.start,endDate:f.end,slots:scheduleSlots(6,9).filter(s=>s.weekday!==6||s.ordinal<=6),classIds:[],version:f.bell.version,reason:'Suniy olti kunlik import'});
  const good=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['6','','','','','',f.subject.name]],6));expect(good.data.status).toBe('READY');expect(good.data.weekDays).toBe(6);
  const bad=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['9','','','','','',f.subject.name]],6));expect(bad.data.status).toBe('INVALID');expect(bad.data.issues[0].column).toBe('Shanba');expect(await db.scheduleLesson.count()).toBe(0);
 });
 it('rejects stale preview after a schedule change and revalidates on review',async()=>{
  const f=await quarterFixture(),r=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.subject.name,'','','','']]));await f.post('/schedule/lessons',{...f.body,endDate:f.firstEnd});
  expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).data.code).toBe('IMPORT_CHANGED');const re=await f.a.send('/imports/schedule/'+r.data.id+'/review','POST',{version:1,choices:[]});expect(re.data.status).toBe('READY');expect(re.data.unchanged).toBe(1);await f.post('/imports/schedule/'+r.data.id+'/confirm',{version:1});expect(await db.scheduleLesson.count()).toBe(1);
 });
 it('rolls back lessons, preview completion and audit when the required audit fails',async()=>{
  const f=await quarterFixture(),r=await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.subject.name,'','','','']]));await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT import_schedule_audit_fail CHECK ("action"<>\'SCHEDULE_IMPORT_COMPLETED\') NOT VALID');
  try{expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.scheduleLesson.count()).toBe(0);expect((await db.scheduleImport.findUnique({where:{id:r.data.id}})).status).toBe('READY');}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT import_schedule_audit_fail');}
  expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);
 });
 it('protects template, upload, preview, review, confirm and cancel with auth, role, CSRF and job ownership',async()=>{
  const f=await quarterFixture(),scope=scheduleScope(f),bytes=await matrixBytes([['1',f.subject.name,'','','','']]),job=(await scheduleUpload(f.a,scope,bytes)).data;
  const anon=new Agent();await anon.prepare();for(const a of [anon,...await Promise.all(['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT'].map(otherRole))]){const expected=a===anon?401:403;expect((await a.send('/imports/schedule/'+job.id)).status).toBe(expected);expect((await a.send('/imports/schedule/current?'+new URLSearchParams({termId:f.term.id,classId:f.c.id}))).status).toBe(expected);expect((await a.send('/imports/schedule/export?'+new URLSearchParams(scope))).status).toBe(expected);expect((await scheduleUpload(a,scope,bytes)).status).toBe(expected);for(const action of ['review','confirm','cancel'])expect((await a.send('/imports/schedule/'+job.id+'/'+action,'POST',{version:1,choices:[]})).status).toBe(expected);const response=await domainFixtureFetch(fixtures,base+'/api/imports/schedule/template?'+new URLSearchParams(scope),{headers:{cookie:[...a.cookies].map(([k,v])=>`${k}=${v}`).join('; ')}});expect(response.status).toBe(expected);}
  expect((await scheduleUpload(f.a,scope,bytes,'safe.xlsx',{'x-csrf-token':''})).status).toBe(403);expect((await scheduleUpload(f.a,scope,bytes,'safe.xlsx',{origin:'https://evil.invalid'})).status).toBe(403);
  expect((await f.a.send('/imports/schedule/'+job.id+'/confirm','POST',{version:1,teacherId:f.teacher.id})).status).toBe(400);
  const raw=token(),u=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:u.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const different=new Agent();await different.prepare();different.cookies.set('maktab_session',raw);expect((await different.send('/imports/schedule/'+job.id)).status).toBe(404);expect((await different.send('/imports/schedule/'+job.id+'/confirm','POST',{version:1})).status).toBe(404);
 });
 it('expires and cancels private previews and blocks closed quarter confirmation',async()=>{
  const f=await quarterFixture(),bytes=await matrixBytes([['1',f.subject.name,'','','','']]),scope=scheduleScope(f),one=(await scheduleUpload(f.a,scope,bytes)).data;await f.post('/imports/schedule/'+one.id+'/cancel',{version:1});expect((await f.a.send('/imports/schedule/'+one.id+'/confirm','POST',{version:1})).status).toBe(409);expect((await db.scheduleImport.findUnique({where:{id:one.id}})).encryptedPreview).toBeNull();
  const two=(await scheduleUpload(f.a,scope,bytes)).data;await fixtures.scheduleImport.update({where:{id:two.id},data:{expiresAt:new Date(Date.now()-1000)}});expect((await f.a.send('/imports/schedule/'+two.id)).status).toBe(410);expect((await f.a.send('/imports/schedule/'+two.id+'/confirm','POST',{version:1})).status).toBe(410);
  const three=(await scheduleUpload(f.a,scope,bytes)).data;await f.a.send('/academic/terms/'+f.term.id,'PATCH',{name:f.term.name,order:1,startDate:scheduleToday(),endDate:f.firstEnd,status:'CLOSED',version:f.term.version});expect((await f.a.send('/imports/schedule/'+three.id+'/confirm','POST',{version:1})).data.code).toBe('SCHEDULE_TERM');expect(await db.scheduleLesson.count()).toBe(0);
 });
 it('rejects renamed files, formulas, duplicate periods, excessive rows and unexpected columns',async()=>{
  const f=await quarterFixture(),scope=scheduleScope(f),{templateParts,zipParts}=require('../apps/api/dist/teacher-xlsx'),parts=templateParts([['1',f.subject.name,'','','','']],'schedule5');parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('<is><t xml:space="preserve">'+f.subject.name+'</t></is>','<f>1+1</f><v>2</v>');
  for(const bytes of [Buffer.from('Executable fake workbook'),await zipParts(parts),await matrixBytes([['1',f.subject.name,'','','',''],['1',f.subject.name,'','','','']]),await matrixBytes(Array.from({length:31},(_,i)=>[String(i+1),f.subject.name,'','','','']))]){const r=await scheduleUpload(f.a,scope,bytes);expect(r.status).toBe(400);expect(r.data.code).toBe('IMPORT_STRUCTURE');}
  const name=await scheduleUpload(f.a,scope,await matrixBytes([['1',f.subject.name,'','','','']]),'bad.xlsm');expect(name.data.code).toBe('IMPORT_TYPE');expect(await db.scheduleLesson.count()).toBe(0);
 });
 it('does not allow runtime changes to an import owner, school, session or scope',async()=>{
  const f=await quarterFixture(),job=(await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.subject.name,'','','','']]))).data;
  for(const field of ['schoolId','actorId','sessionId','termId','classId','sourceHash','templateVersion','expiresAt'])await expect(db.scheduleImport.update({where:{id:job.id},data:{[field]:field==='expiresAt'?new Date():field==='schoolId'?'other':randomUUID()}})).rejects.toBeDefined();expect((await f.a.send('/imports/schedule/'+job.id)).status).toBe(200);
 });
});

describe('simple schedule import: templates, capacity and foreign scope',()=>{
 it('downloads a styled matrix template and exports an import-compatible fan-only snapshot with audit',async()=>{
  const f=await quarterFixture(),scope=scheduleScope(f),cookie=[...f.a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),{parseInWorker}=require('../apps/api/dist/teacher-xlsx');
  const template=await domainFixtureFetch(fixtures,base+'/api/imports/schedule/template?'+new URLSearchParams(scope),{headers:{cookie}});expect(template.status).toBe(200);expect(template.headers.get('cache-control')).toBe('no-store');const bytes=Buffer.from(await template.arrayBuffer()),parts=await readXlsx(bytes),cells=sheetCells(parts['xl/worksheets/sheet2.xml']);expect(cells[0].map(c=>c.value)).toEqual(['Dars','Dushanba','Seshanba','Chorshanba','Payshanba','Juma']);expect(cells.flat().every(c=>c.type==='inlineStr')).toBe(true);expect(parts['xl/styles.xml']).toContain('FF4472C4');expect(parts['xl/worksheets/sheet2.xml']).toContain('state="frozen"');expect(await parseInWorker(bytes,'schedule5')).toEqual([['1','','','','',''],['2','','','','','']]);
  await f.post('/schedule/lessons',f.body);const response=await domainFixtureFetch(fixtures,base+'/api/imports/schedule/export?'+new URLSearchParams(scope),{headers:{cookie}});expect(response.status).toBe(200);const exported=Buffer.from(await response.arrayBuffer());expect(await parseInWorker(exported,'schedule5')).toEqual([['1',f.subject.name,'','','',''],['2','','','','','']]);const checked=await scheduleUpload(f.a,scope,exported);expect(checked.data.status).toBe('READY');expect(checked.data.unchanged).toBe(1);expect(await db.auditEvent.count({where:{action:'SCHEDULE_EXPORT_PREPARED',entityId:f.term.id}})).toBe(1);
  expect((await f.a.send('/imports/schedule/current?'+new URLSearchParams({termId:f.term.id,classId:f.c.id}))).data.job.id).toBe(checked.data.id);
 });
 it('imports 180 cells in a six-day 30-period matrix under the existing transaction budget',async()=>{
  const f=await quarterFixture();const slots=Array.from({length:6},(_,d)=>Array.from({length:30},(_,i)=>({weekday:d+1,ordinal:i+1,startMinute:510+i*11,endMinute:520+i*11}))).flat();await f.post('/schedule/times/'+f.bell.id+'/revise',{academicYearId:f.year.id,name:'Suniy katta import',shift:'MORNING',weekDays:6,startDate:f.start,endDate:f.end,slots,classIds:[],version:f.bell.version,reason:'Suniy katta jadval vaqtlar'});
  const bytes=await matrixBytes(Array.from({length:30},(_,i)=>[String(i+1),...Array(6).fill(f.subject.name)]),6),start=performance.now(),r=await scheduleUpload(f.a,scheduleScope(f),bytes);expect(r.status,JSON.stringify(r.data)).toBe(201);expect(r.data.status).toBe('READY');expect(r.data.items).toHaveLength(180);expect(performance.now()-start).toBeLessThan(10000);expect(await db.scheduleLesson.count()).toBe(0);const confirming=performance.now();expect((await f.a.send('/imports/schedule/'+r.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(180);expect(performance.now()-confirming).toBeLessThan(10000);expect(await db.scheduleLesson.count()).toBe(180);
 });
 it('automatically schedules both internal groups with their own teachers after separate room selection',async()=>{
  const f=await quarterFixture();for(let i=0;i<2;i++)await f.post('/students',{...studentCreate,firstName:'Suniy import pupil '+i,enrollment:{classId:f.c.id,startDate:scheduleToday()}});
  const scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id],mode:'INTERNAL_GROUP',code:'IMPORT_INTERNAL',name:'Suniy ichki import',startDate:f.start,endDate:f.end}),groups=[];for(let i=0;i<2;i++)groups.push(await f.post('/groups',{schemeId:scheme.id,code:'I'+i,name:'Suniy ichki '+i,capacity:1,teacherId:i?f.teacher2.id:f.teacher.id,startDate:f.start,endDate:f.end}));
  const job=(await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.second.name,'','','','']]))).data;expect(job.cells[0].selected).toHaveLength(2);expect(job.status).toBe('INVALID');const choices=[{cell:'2:1',sources:groups.map(g=>'G:'+g.id),rooms:groups.map((g,i)=>({sourceKey:'G:'+g.id,roomId:i?f.room2.id:f.room.id}))}];const re=await f.a.send('/imports/schedule/'+job.id+'/review','POST',{version:1,choices});expect(re.data.status).toBe('READY');expect(re.data.items.map((i:any)=>i.teacher).sort()).toEqual(['Suniy Teacher','Suniy Teacher2']);expect((await f.a.send('/imports/schedule/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(2);
 });
 it('rejects valid foreign school class/quarter IDs and cross-school import foreign keys without leaking names',async()=>{
  const f=await quarterFixture(),sid='schedule-import-foreign',yearId=randomUUID(),termId=randomUUID(),classId=randomUUID();await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{await fixtures.school.create({data:{id:sid}});await fixtures.academicYear.create({data:{id:yearId,schoolId:sid,name:'Private foreign year',startDate:new Date(f.start),endDate:new Date(f.end)}});await fixtures.term.create({data:{id:termId,schoolId:sid,academicYearId:yearId,name:'Private foreign quarter',order:1,startDate:new Date(f.start),endDate:new Date(f.end)}});await fixtures.schoolClass.create({data:{id:classId,schoolId:sid,academicYearId:yearId,code:'PRIVATE',grade:8,label:'A',capacity:24}});for(const scope of [{...scheduleScope(f),termId},{...scheduleScope(f),classId}]){const r=await scheduleUpload(f.a,scope,await matrixBytes([['1',f.subject.name,'','','','']]));expect(r.status).toBe(404);expect(JSON.stringify(r.data)).not.toContain('Private');expect(JSON.stringify(r.data)).not.toContain('PRIVATE');}
   const sessionId=(await db.session.findFirst({where:{userId:directorId}})).id;await expect(db.scheduleImport.create({data:{id:randomUUID(),schoolId:'school',actorId:directorId,sessionId,termId,classId:f.c.id,sourceHash:'synthetic',templateVersion:'maktabcrm:schedule:v1',expiresAt:new Date(Date.now()+1000)}})).rejects.toBeDefined();
  }finally{for(const table of ['SchoolClass','Term','AcademicYear','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',[sid]);await migration.query('ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"=\'school\')');}
  expect(await db.scheduleImport.count()).toBe(0);expect(await db.scheduleLesson.count()).toBe(0);
 });
});

describe('simple schedule import: no guessed source',()=>{
 it('requires an explicit plan when two subjects have the same visible name',async()=>{
  const f=await quarterFixture(),subject=await f.post('/academic/subjects',{code:'SAME_NAME',name:f.subject.name}),teacher=await f.post('/staff',{employeeNo:'SCH3',lastName:'Suniy',firstName:'Teacher3',kind:'TEACHER',position:'O‘qituvchi',startDate:scheduleToday(),subjectIds:[subject.id]}),plan=await f.post('/groups/plans',{classId:f.c.id,subjectId:subject.id,teacherId:teacher.id,startDate:f.start,endDate:f.end}),job=(await scheduleUpload(f.a,scheduleScope(f),await matrixBytes([['1',f.subject.name,'','','','']]))).data;
  expect(job.status).toBe('INVALID');expect(job.cells[0].selected).toEqual([]);expect(job.cells[0].options).toHaveLength(2);expect(await db.scheduleLesson.count()).toBe(0);
  const review=await f.a.send('/imports/schedule/'+job.id+'/review','POST',{version:1,choices:[{cell:'2:1',sources:['P:'+plan.id],rooms:[{sourceKey:'P:'+plan.id,roomId:f.room.id}]}]});expect(review.data.status).toBe('READY');expect((await f.a.send('/imports/schedule/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);expect((await db.scheduleLesson.findFirst()).teacherId).toBe(teacher.id);
 });
 it('does not silently omit a parallel group whose teacher has not been assigned',async()=>{
  const f=await quarterFixture(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id],mode:'LEVEL_GROUP',code:'MISSING_TEACHER',name:'Suniy biriktiruv tekshiruvi',startDate:f.start,endDate:f.end});
  await f.post('/groups',{schemeId:scheme.id,code:'OK',name:'Suniy tayyor guruh',capacity:2,teacherId:f.teacher.id,startDate:f.start,endDate:f.end});const missing=await f.post('/groups',{schemeId:scheme.id,code:'NO_TEACHER',name:'Suniy ustozsiz guruh',capacity:2,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  // Simulate an incomplete legacy fixture in the isolated TEST database; the public create API correctly requires a teacher.
  await fixtures.groupTeacherAssignment.deleteMany({where:{groupId:missing.id}});
  const job=(await scheduleUpload(f.a,{...scheduleScope(f),roomId:f.room.id},await matrixBytes([['1',f.second.name,'','','','']]))).data;expect(job.status).toBe('INVALID');expect(job.cells[0].selected).toEqual([]);expect(job.cells[0].options).toHaveLength(1);expect((await f.a.send('/imports/schedule/'+job.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.scheduleLesson.count()).toBe(0);
 });
});


describe('bell card removal: scope, audit and preserved history',()=>{
 const reason='Suniy ortiqcha vaqt tartibi';
 it('removes an unused default card without deleting slots and allows a new default in that range',async()=>{
  const f=await scheduleFixture(),path='/schedule/times/'+f.bell.id+'/remove',body={version:f.bell.version,reason};
  const result=await Promise.all([f.a.send(path,'POST',body),f.a.send(path,'POST',body)]);expect(result.map(r=>r.status)).toEqual([201,201]);
  expect((await f.a.send('/schedule/times?academicYearId='+f.year.id)).data.items).toEqual([]);
  const stored=await db.bellSchedule.findUnique({where:{id:f.bell.id}});expect(stored.startDate).toEqual(stored.endDate);expect(stored.version).toBe(f.bell.version+1);
  expect(await db.bellSlot.count({where:{scheduleId:f.bell.id}})).toBe(10);expect(await db.bellScheduleRemoval.count()).toBe(1);
  const audit=await db.auditEvent.findMany({where:{action:'SCHEDULE_TIMES_REMOVED',entityId:f.bell.id}});expect(audit).toHaveLength(1);expect(audit[0].reason).toBe(reason);expect(audit[0].actorId).toBe(directorId);
  const next=await f.post('/schedule/times',{academicYearId:f.year.id,name:'Yangi asosiy vaqt',shift:'MORNING',weekDays:5,startDate:f.start,endDate:f.end,slots:scheduleSlots()});expect(next.id).not.toBe(f.bell.id);
 });
 it('frees a removed class profile for the next break profile while preserving its class links',async()=>{
  const f=await scheduleFixture(),first=await f.post('/schedule/times',profileBody(f,[f.c.id]));
  expect((await f.a.send('/schedule/times/'+first.id+'/remove','POST',{version:first.version,reason})).status).toBe(201);
  expect(await db.bellScheduleClass.count({where:{scheduleId:first.id}})).toBe(1);
  const next=await f.post('/schedule/times',profileBody(f,[f.c.id]));expect(next.classes[0].classId).toBe(f.c.id);
  expect((await f.a.send('/schedule/times?academicYearId='+f.year.id)).data.items.map((x:any)=>x.id).sort()).toEqual([f.bell.id,next.id].sort());
 });
 it('blocks a card with a real future lesson, then allows removal after that lesson is ended',async()=>{
  const f=await scheduleFixture(),lesson=await f.post('/schedule/lessons',f.body);
  const blocked=await f.a.send('/schedule/times/'+f.bell.id+'/remove','POST',{version:f.bell.version,reason});expect(blocked.status).toBe(409);expect(blocked.data.code).toBe('SCHEDULE_TIMES_IN_USE');expect(await db.bellScheduleRemoval.count()).toBe(0);
  await f.post('/schedule/lessons/'+lesson.id+'/end',{version:lesson.version,date:f.start,reason:'Suniy darsni yakunlash'});
  expect((await f.a.send('/schedule/times/'+f.bell.id+'/remove','POST',{version:f.bell.version,reason})).status).toBe(201);
  expect(await db.scheduleLesson.count({where:{id:lesson.id}})).toBe(1);expect((await f.a.send('/schedule/lessons/'+lesson.id)).status).toBe(200);expect((await f.a.send('/schedule/lessons/'+lesson.id+'/history')).status).toBe(200);
 });
 it('removes a previously cancelled card without changing its dates or blocking the replacement',async()=>{
  const f=await scheduleFixture(),next=await f.post('/schedule/times/'+f.bell.id+'/revise',{academicYearId:f.year.id,name:'Yangi vaqt',shift:'MORNING',weekDays:5,startDate:f.start,endDate:f.end,slots:scheduleSlots(),version:f.bell.version,reason});
  const old=await db.bellSchedule.findUnique({where:{id:f.bell.id}});
  expect((await f.a.send('/schedule/times/'+old.id+'/remove','POST',{version:old.version,reason})).status).toBe(201);expect(await db.bellSchedule.findUnique({where:{id:old.id}})).toEqual(old);
  expect((await f.a.send('/schedule/times?academicYearId='+f.year.id)).data.items.map((x:any)=>x.id)).toEqual([next.id]);
 });
 it('rolls back the marker and date closure if the required audit cannot be written',async()=>{
  const f=await scheduleFixture(),before=await db.bellSchedule.findUnique({where:{id:f.bell.id}});
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT bell_remove_audit_fail CHECK ("action"<>\'SCHEDULE_TIMES_REMOVED\') NOT VALID');
  try {expect((await f.a.send('/schedule/times/'+f.bell.id+'/remove','POST',{version:f.bell.version,reason})).status).toBe(500);expect(await db.bellScheduleRemoval.count()).toBe(0);expect(await db.bellSchedule.findUnique({where:{id:f.bell.id}})).toEqual(before);} finally {await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT bell_remove_audit_fail');}
 });
 it('rejects unauthenticated users, all other roles, CSRF, extra fields and foreign school IDs',async()=>{
  const f=await scheduleFixture(),path='/schedule/times/'+f.bell.id+'/remove',body={version:f.bell.version,reason},anon=new Agent();await anon.prepare();expect((await anon.send(path,'POST',body)).status).toBe(401);
  const hash=(await db.user.findUnique({where:{id:directorId}})).passwordHash;
  for(const role of ['TEACHER','STUDENT','PARENT','ASSISTANT','ACCOUNTANT'] as const){const id=randomUUID(),raw=token();const user=await fixtures.user.create({data:{id,login:'bell_remove_'+role.toLowerCase(),name:'Suniy rol',role,passwordHash:hash}});await db.session.create({data:{userId:id,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const agent=new Agent();await agent.prepare();agent.cookies.set('maktab_session',raw);expect((await agent.send(path,'POST',body)).status).toBe(403);}
  expect((await f.a.send(path,'POST',body,{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send(path,'POST',{...body,schoolId:'foreign'})).status).toBe(400);expect((await f.a.send(path,'POST',{...body,reason:''})).status).toBe(400);expect((await f.a.send(path,'POST',{...body,version:99})).status).toBe(409);
  const sid='bell_foreign';await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try {
    await fixtures.school.create({data:{id:sid}});const year=await fixtures.academicYear.create({data:{schoolId:sid,name:'Suniy boshqa yil',startDate:new Date(scheduleToday()),endDate:new Date(f.end)}});const other=await fixtures.bellSchedule.create({data:{schoolId:sid,academicYearId:year.id,name:'Suniy boshqa tartib',shift:'MORNING',weekDays:5,startDate:new Date(f.start),endDate:new Date(f.end)}});
    expect((await f.a.send('/schedule/times/'+other.id+'/remove','POST',body)).status).toBe(404);expect(await db.bellScheduleRemoval.count()).toBe(0);
  } finally {
    for(const table of ['BellSchedule','AcademicYear','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',[sid]);
    await migration.query('ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id"=\'school\')');
  }
 });
 it('blocks removal of default coverage required by a shared level lesson stored on another profile',async()=>{
  const f=await scheduleFixture(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'REMOVAL_COVERAGE',name:'Suniy umumiy dars',startDate:f.start,endDate:f.end});
  const group=await f.post('/groups',{schemeId:scheme.id,code:'RC',name:'Suniy daraja',capacity:2,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end});
  const profile=await f.post('/schedule/times',profileBody(f,[f.c2.id]));
  await f.post('/schedule/lessons',{termId:f.term.id,slotId:profile.slots.find((s:any)=>s.weekday===1&&s.ordinal===1).id,groupId:group.id,roomId:f.room2.id,startDate:f.start,endDate:f.end});
  const before=await db.bellSchedule.findUnique({where:{id:f.bell.id}}),r=await f.a.send('/schedule/times/'+f.bell.id+'/remove','POST',{version:f.bell.version,reason});
  expect(r.status).toBe(409);expect(r.data.code).toBe('SCHEDULE_TIMES_IN_USE');expect(await db.bellScheduleRemoval.count()).toBe(0);expect(await db.bellSchedule.findUnique({where:{id:f.bell.id}})).toEqual(before);expect(await db.scheduleLesson.count()).toBe(1);
 });
 it('protects removal markers against direct active inserts and runtime updates/deletes',async()=>{
  const f=await scheduleFixture();await expect(db.bellScheduleRemoval.create({data:{schoolId:'school',scheduleId:f.bell.id}})).rejects.toBeDefined();expect(await db.bellScheduleRemoval.count()).toBe(0);
  await f.post('/schedule/times/'+f.bell.id+'/remove',{version:f.bell.version,reason});
  await expect(db.bellScheduleRemoval.updateMany({data:{removedAt:new Date()}})).rejects.toBeDefined();await expect(db.bellScheduleRemoval.deleteMany({})).rejects.toBeDefined();
 });
});


describe('bounded import number allocation: privileges, rollback and exact arithmetic',()=>{
 async function ready(count=1){const {a}=await enrolled(),{year}=await studentClass(a),rows=Array.from({length:count},(_,i)=>['','Suniy','Batch_'+i,'','2013-01-15','OGIL','','',...contactRow]),result=await sendStudentFile(a,await xlsx.zipParts(xlsx.templateParts(rows,'students')),year.id);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.status).toBe('READY');const job=await db.studentImport.findUnique({where:{id:result.data.id}});return {a,job,year};}
 const profile=()=>({id:randomUUID(),lastName:'Suniy',firstName:'Batch',middleName:'',birthDate:'2013-01-15',gender:'MALE',status:'READY'});
 const receipt=(tx:any,job:any)=>tx.$executeRaw`INSERT INTO "StudentCreationReceipt" ("schoolId","contentHash","importId") VALUES (${'school'},${'b'.repeat(64)},${job.id}::uuid)`;
 const batch=(tx:any,job:any,rows:unknown,extra:{actor?:string,session?:string,school?:string}={})=>tx.$queryRaw`SELECT public.import_student_batch(${extra.school||'school'},${job.id}::uuid,${extra.actor||job.actorId}::uuid,${extra.session||job.sessionId}::uuid,${JSON.stringify(rows)}::jsonb) AS count`;
 it('reserves one exact range and rolls the range and receipt back with the enclosing transaction',async()=>{
  const {job}=await ready(2),stop=new Error('Synthetic rollback'),rows=[profile(),profile()];
  await expect(db.$transaction(async(tx:any)=>{await receipt(tx,job);expect((await batch(tx,job,rows))[0].count).toBe(2);expect((await tx.student.findMany({where:{importId:job.id},orderBy:{studentNo:'asc'},select:{studentNo:true}})).map((x:any)=>x.studentNo)).toEqual(['stud0001','stud0002']);throw stop;},{timeout:10000})).rejects.toBe(stop);
  expect(await db.student.count()).toBe(0);expect(await db.studentCreationReceipt.count()).toBe(0);expect((await migration.query('SELECT count(*)::int n FROM "StudentNumberCounter"')).rows[0].n).toBe(0);
 });
 it('rejects forged row fields, accounts, statuses, malformed values and over-limit/non-array payloads without consuming numbers',async()=>{
  const {job}=await ready(),base=profile();
  for(const rows of [[{...base,studentNo:'MAKTAB900'}],[{...base,userId:teacherId}],[{...base,schoolId:'foreign'}],[{...base,status:'GRADUATED'}],[{...base,lastName:{value:'Bad'}}],[{...base,birthDate:'2013-02-30'}],[base,profile()],[],{},Array(5001).fill(base)]){
   await expect(db.$transaction(async(tx:any)=>{await receipt(tx,job);return batch(tx,job,rows);},{timeout:10000})).rejects.toBeDefined();
   expect(await db.student.count()).toBe(0);expect(await db.studentCreationReceipt.count()).toBe(0);
  }
  expect((await migration.query('SELECT count(*)::int n FROM "StudentNumberCounter"')).rows[0].n).toBe(0);
 });
 it('requires a matching receipt, import owner, session, school and ready CREATE mode',async()=>{
  const {job}=await ready(),rows=[profile()];await expect(batch(db,job,rows)).rejects.toBeDefined();
  for(const extra of [{actor:teacherId},{session:randomUUID()},{school:'foreign'}])await expect(db.$transaction(async(tx:any)=>{await receipt(tx,job);return batch(tx,job,rows,extra);})).rejects.toBeDefined();
  for(const data of [{mode:'CONTACTS'},{templateVersion:'maktabcrm:students:v2'},{status:'CANCELLED'},{expiresAt:new Date(Date.now()-1000)}]){
   await fixtures.studentImport.update({where:{id:job.id},data});await expect(db.$transaction(async(tx:any)=>{await receipt(tx,job);return batch(tx,job,rows);})).rejects.toBeDefined();await fixtures.studentImport.update({where:{id:job.id},data:{mode:'CREATE',templateVersion:'maktabcrm:students:v3',status:'READY',expiresAt:new Date(Date.now()+1800000)}});
  }
  expect(await db.student.count()).toBe(0);expect(await db.studentCreationReceipt.count()).toBe(0);
 });
 it('does not let an accidental column grant turn runtime inserts into chosen-number inserts',async()=>{
  await ready();await migration.query('GRANT INSERT ("studentNo") ON "Student" TO maktabcrm_app');
  try{await expect(db.student.create({data:{lastName:'Suniy',firstName:'Forged',studentNo:'MAKTAB900'}})).rejects.toBeDefined();expect(await db.student.count()).toBe(0);}finally{await migration.query('REVOKE INSERT ("studentNo") ON "Student" FROM maktabcrm_app');}
  expect((await db.$queryRaw`SELECT has_column_privilege(current_user,'public."Student"','studentNo','INSERT') AS allowed`)[0].allowed).toBe(false);
 });
 it('keeps numeric allocations exact above the JavaScript integer boundary and shares them with manual creation',async()=>{
  const {a,job}=await ready(2);expect((await createStudent(a)).studentNo).toBe('stud0001');await migration.query('UPDATE "StudentNumberCounter" SET "nextValue"=$1',['9007199254740993']);
  const result=await a.send('/imports/students/'+job.id+'/confirm','POST',{version:1});expect(result.status,JSON.stringify(result.data)).toBe(201);expect((await db.student.findMany({where:{importId:job.id},orderBy:{studentNo:'asc'},select:{studentNo:true}})).map((x:any)=>x.studentNo)).toEqual(['stud9007199254740993','stud9007199254740994']);expect((await createStudent(a)).studentNo).toBe('stud9007199254740995');
 });
 it('rolls back an allocated range when a later row violates uniqueness and preserves the next manual number',async()=>{
  const {a,job}=await ready(2),row=profile();await expect(db.$transaction(async(tx:any)=>{await receipt(tx,job);return batch(tx,job,[row,row]);})).rejects.toBeDefined();expect(await db.student.count()).toBe(0);expect(await db.studentCreationReceipt.count()).toBe(0);expect((await createStudent(a)).studentNo).toBe('stud0001');
 });
});

describe("group import batch persistence: source guards, versions and rollback", () => {
  async function pair() {
    const f = await groupFixture(5),
      pupil = await createStudent(f.a, { firstName: "Synthetic_second" });
    const admitted = await admitStudent(f.a, pupil, f.schoolClass);
    expect(admitted.status).toBe(201);
    const students = [f.student, admitted.data.student];
    const uploaded = await groupFile(
      f.a,
      await xlsx.zipParts(
        xlsx.templateParts(
          students.map((s) => groupRow(s, f.group.code)),
          "groups",
        ),
      ),
      f.scheme.id,
    );
    expect(uploaded.status).toBe(201);
    expect(uploaded.data.status).toBe("READY");
    return { ...f, students, job: uploaded.data };
  }
  async function snapshot(f: any) {
    return {
      group: await db.teachingGroup.findUnique({ where: { id: f.group.id } }),
      pupils: await db.student.findMany({ orderBy: { id: "asc" } }),
      enrollments: await db.classEnrollment.findMany({
        orderBy: { id: "asc" },
      }),
      teachers: await db.groupTeacherAssignment.findMany({
        orderBy: { id: "asc" },
      }),
    };
  }
  async function unchangedAfterFailure(f: any, before: any) {
    expect(await snapshot(f)).toEqual(before);
    expect(await db.groupMember.count()).toBe(0);
    expect(
      await db.auditEvent.count({
        where: { entityId: f.job.id, action: "GROUP_IMPORT_COMPLETED" },
      }),
    ).toBe(0);
    const job = await db.groupImport.findUnique({ where: { id: f.job.id } });
    expect(job.status).toBe("READY");
    expect(job.encryptedPreview).toBeTruthy();
  }
  it("preserves each source and per-row group versions across multiple groups and idempotent reimports", async () => {
    const f = await groupFixture(5),
      second = await f.a.send("/groups", "POST", {
        ...f.groupBody,
        code: "LEVEL2",
        name: "Synthetic second level",
      });
    expect(second.status).toBe(201);
    const students = [f.student];
    for (let i = 0; i < 2; i++) {
      const pupil = await createStudent(f.a, {
          firstName: "Synthetic_batch_" + i,
        }),
        admitted = await admitStudent(f.a, pupil, f.schoolClass);
      expect(admitted.status).toBe(201);
      students.push(admitted.data.student);
    }
    const rows = students.map((s, i) =>
        groupRow(s, i === 2 ? second.data.code : f.group.code),
      ),
      bytes = await xlsx.zipParts(xlsx.templateParts(rows, "groups"));
    const uploaded = await groupFile(f.a, bytes, f.scheme.id);
    expect(uploaded.status).toBe(201);
    expect(uploaded.data.status).toBe("READY");
    const versions = () =>
        db.teachingGroup.findMany({
          where: { schemeId: f.scheme.id },
          orderBy: { id: "asc" },
          select: { id: true, version: true },
        }),
      before = await versions();
    const confirm = (id: string) =>
      f.a.send("/imports/groups/" + id + "/confirm", "POST", { version: 1 });
    expect((await confirm(uploaded.data.id)).data).toMatchObject({
      accepted: 3,
      unchanged: 0,
      status: "COMPLETED",
    });
    const members = await db.groupMember.findMany({
        orderBy: { studentId: "asc" },
      }),
      enrollments = await db.classEnrollment.findMany();
    expect(members).toHaveLength(3);
    for (const [i, pupil] of students.entries()) {
      const member = members.find((m: any) => m.studentId === pupil.id);
      expect(member).toMatchObject({
        schoolId: "school",
        schemeId: f.scheme.id,
        groupId: i === 2 ? second.data.id : f.group.id,
        planId: f.scheme.plans[0].id,
        enrollmentId: enrollments.find((e: any) => e.studentId === pupil.id).id,
        startDate: new Date("2026-09-01"),
        endDate: new Date("2027-06-01"),
      });
    }
    const after = await versions();
    expect(after).toEqual(
      before.map((g: any) => ({
        ...g,
        version: g.version + (g.id === f.group.id ? 2 : 1),
      })),
    );
    expect((await confirm(uploaded.data.id)).data.accepted).toBe(3);
    const again = await groupFile(f.a, bytes, f.scheme.id);
    expect(again.status).toBe(201);
    expect(again.data.status).toBe("READY");
    expect((await confirm(again.data.id)).data).toMatchObject({
      accepted: 0,
      unchanged: 3,
    });
    expect(
      await db.groupMember.findMany({ orderBy: { studentId: "asc" } }),
    ).toEqual(members);
    expect(await versions()).toEqual(after);
    const events = await db.auditEvent.findMany({
      where: {
        entityId: { in: [uploaded.data.id, again.data.id] },
        action: "GROUP_IMPORT_COMPLETED",
      },
      select: { actorId: true, after: true },
    });
    expect(events).toHaveLength(2);
    expect(events.every((e: any) => e.actorId === directorId)).toBe(true);
    expect(events.map((e: any) => e.after.accepted).sort()).toEqual([0, 3]);
    for (const pupil of students)
      expect(JSON.stringify(events)).not.toContain(pupil.studentNo);
    await db.groupMember.updateMany({
      data: { endDate: new Date("2026-10-01") },
    });
    const closed = await versions();
    expect(closed).toEqual(
      after.map((g: any) => ({
        ...g,
        version: g.version + (g.id === f.group.id ? 2 : 1),
      })),
    );
    expect(
      (
        await db.groupMember.updateMany({
          where: { id: randomUUID() },
          data: { endDate: new Date("2026-10-01") },
        })
      ).count,
    ).toBe(0);
    expect(await versions()).toEqual(closed);
  });
  it("rejects a late mismatched enrollment in the SQL batch without partial members, versions or audit", async () => {
    const f = await pair(),
      before = await snapshot(f),
      service = app.get(require("../apps/api/dist/groups").GroupService),
      insert = service.insertMembers.bind(service);
    vi.spyOn(service, "insertMembers").mockImplementationOnce(
      (tx: any, schoolId: string, bodies: any[]) =>
        insert(
          tx,
          schoolId,
          bodies.map((b, i) =>
            i === 1 ? { ...b, enrollmentId: bodies[0].enrollmentId } : b,
          ),
        ),
    );
    const result = await f.a.send(
      "/imports/groups/" + f.job.id + "/confirm",
      "POST",
      { version: 1 },
    );
    expect(result.status).toBe(500);
    expect(JSON.stringify(result.data)).not.toMatch(
      /INSERT|GroupMember|enrollmentId|Synthetic_second/,
    );
    await unchangedAfterFailure(f, before);
    const retried = await f.a.send(
      "/imports/groups/" + f.job.id + "/confirm",
      "POST",
      { version: 1 },
    );
    expect(retried.status).toBe(201);
    expect(retried.data.accepted).toBe(2);
  });
  it("enforces database capacity after application validation and rolls back the late capacity change too", async () => {
    const f = await pair(),
      before = await snapshot(f),
      service = app.get(require("../apps/api/dist/groups").GroupService),
      insert = service.insertMembers.bind(service);
    vi.spyOn(service, "insertMembers").mockImplementationOnce(
      async (tx: any, schoolId: string, bodies: any[]) => {
        await tx.teachingGroup.update({
          where: { id: f.group.id },
          data: { capacity: 1 },
        });
        return insert(tx, schoolId, bodies);
      },
    );
    const result = await f.a.send(
      "/imports/groups/" + f.job.id + "/confirm",
      "POST",
      { version: 1 },
    );
    expect(result.status).toBe(500);
    await unchangedAfterFailure(f, before);
    const retried = await f.a.send(
      "/imports/groups/" + f.job.id + "/confirm",
      "POST",
      { version: 1 },
    );
    expect(retried.status).toBe(201);
    expect(retried.data.accepted).toBe(2);
  });
});

describe('managed classes and safe Excel class import',()=>{
 const managed=(row:any)=>({grade:row.grade,label:row.label,capacity:row.capacity,shift:row.shift,language:row.language,mainRoomId:row.mainRoomId,homeroomTeacherId:row.homeroomTeacherId,active:row.active,version:row.version});
 async function activeYear(a:Agent){const year=await setupYear(a);expect((await a.send('/academic/years/'+year.id,'PATCH',yearUpdate(year,'ACTIVE'))).status).toBe(200);return year}
 async function upload(a:Agent,rows:string[][],overrides:Record<string,string>={}){
  const data=new FormData();data.set('file',new Blob([await xlsx.zipParts(xlsx.templateParts(rows,'classes'))]),'sinflar.xlsx');
  const response=await domainFixtureFetch(fixtures,base+'/api/imports/catalog/classes',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...overrides},body:data});return {status:response.status,data:await response.json()};
 }
 const valid=['1','A','','to‘liq kun','','','',''];
 it('requires a director and signed CSRF for every new class and import route',async()=>{
  const a=new Agent();await a.prepare();
  for(const path of ['/academic/classes/next-label?grade=1','/imports/catalog/classes/template','/imports/catalog/classes/current'])expect((await a.send(path)).status).toBe(401);
  expect((await a.send('/academic/classes/managed','POST',{grade:1})).status).toBe(401);
  expect((await upload(a,[valid])).status).toBe(401);
  const b=new Agent();await b.prepare();const raw=token(),teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});b.cookies.set('maktab_session',raw);
  expect((await b.send('/academic/classes/next-label?grade=1')).status).toBe(403);
  expect((await upload(b,[valid])).status).toBe(403);
  const {a:director}=await enrolled();await activeYear(director);
  expect((await director.send('/academic/classes/managed','POST',{grade:1},{'x-csrf-token':''})).status).toBe(403);
  expect((await upload(director,[valid],{origin:'https://evil.invalid'})).status).toBe(403);
 });
 it('allocates labels atomically per grade in the active year with server defaults and immutable code/year inputs',async()=>{
  const {a}=await enrolled();expect((await a.send('/academic/classes/managed','POST',{grade:1})).status).toBe(409);const year=await activeYear(a);
  for(const extra of [{code:'FORGED'},{academicYearId:randomUUID()},{schoolId:'other'},{capacity:0},{grade:12},{homeroomTeacherId:randomUUID()}])expect((await a.send('/academic/classes/managed','POST',{grade:1,...extra})).status).toBe(400);
  const created=await Promise.all([a.send('/academic/classes/managed','POST',{grade:1}),a.send('/academic/classes/managed','POST',{grade:1})]);
  expect(created.map(v=>v.status)).toEqual([201,201]);expect(created.map(v=>v.data.code).sort()).toEqual(['1A','1B']);
  for(const v of created)expect(v.data).toMatchObject({academicYearId:year.id,capacity:24,shift:'FULL_DAY',language:'UZ',active:true});
  expect((await a.send('/academic/classes/next-label?grade=1')).data.label).toBe('C');
  expect((await a.send('/academic/classes/next-label?grade=2')).data.label).toBe('A');
  expect((await a.send('/academic/classes/managed','POST',{grade:1,label:'A',shift:'AFTERNOON'})).status).toBe(409);
 });
 it('assigns active rooms and teachers, accepts small-room warnings, counts students and preserves history on archive',async()=>{
  const {a}=await enrolled();await activeYear(a);const teacher=await createStaff(a),room=(await a.send('/academic/rooms','POST',{...roomBody,capacity:10})).data;
  const result=await a.send('/academic/classes/managed','POST',{grade:1,mainRoomId:room.id,homeroomTeacherId:teacher.id,language:'EN'});expect(result.status).toBe(201);
  let row=result.data;const student=await createStudent(a);expect((await admitStudent(a,student,row)).status).toBe(201);
  const list=(await a.send('/academic/classes?grade=1&shift=FULL_DAY&q='+encodeURIComponent(teacher.lastName))).data;
  expect(list.total).toBe(1);expect(list.items[0].studentCount).toBe(1);expect(list.items[0].homeroomTeacher.employeeNo).toBe(teacher.employeeNo);expect(JSON.stringify(list)).not.toContain(staffBody.phone);
  const saved=await a.send('/academic/classes/'+row.id+'/managed','PATCH',{...managed(row),active:false});expect(saved.status).toBe(200);row=saved.data;
  expect(await db.classEnrollment.count({where:{classId:row.id}})).toBe(1);
  expect((await a.send('/academic/classes/'+row.id+'/managed','PATCH',{...managed(row),version:0})).status).toBe(409);
  expect((await a.send('/academic/classes/'+randomUUID()+'/managed','PATCH',managed(row))).status).toBe(404);
 });
 it('previews NEW, EXISTS and ERROR separately, uses defaults and never changes existing classes',async()=>{
  const {a}=await enrolled();await activeYear(a);const existing=(await a.send('/academic/classes/managed','POST',{grade:1})).data;
  const teacher=await createStaff(a),room=(await a.send('/academic/rooms','POST',{...roomBody,capacity:10})).data;
  const rows=[valid,['2','B','','1-smena',room.code,teacher.employeeNo,'rus',''],['12','A','','to‘liq kun','','','',''],['3','','','to‘liq kun','','','',''],['4','A','','','','','',''],['2','B','24','1-smena','','','','']];
  const job=await upload(a,rows);expect(job.status).toBe(201);expect(job.data).toMatchObject({fresh:1,existing:1,errors:4});
  const preview=(await a.send('/imports/catalog/classes/'+job.data.id)).data;
  expect(preview.rows[1]).toMatchObject({code:'2B',capacity:24,language:'RU',shift:'MORNING',result:'NEW'});expect(preview.rows[1].warnings).toHaveLength(1);
  const confirmed=await a.send('/imports/catalog/classes/'+job.data.id+'/confirm','POST',{version:1});expect(confirmed.status).toBe(201);expect(confirmed.data.accepted).toBe(1);
  expect(await db.schoolClass.count()).toBe(2);expect(await db.schoolClass.findUnique({where:{id:existing.id}})).toMatchObject({capacity:24,version:0});
  const imported=await db.schoolClass.findFirst({where:{code:'2B'}});expect(imported).toMatchObject({mainRoomId:room.id,homeroomTeacherId:teacher.id,language:'RU'});
  expect((await a.send('/imports/catalog/classes/'+job.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);expect(await db.schoolClass.count()).toBe(2);
 });
 it('checks session ownership, changed references, stale previews, missing codes and replay races',async()=>{
  const {a}=await enrolled();await activeYear(a);
  const job=await upload(a,[valid]);expect(job.status).toBe(201);
  const other=new Agent();await other.prepare();const raw=token(),actor=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:actor.securityVersion,expiresAt:new Date(Date.now()+3600000)}});other.cookies.set('maktab_session',raw);expect((await other.send('/imports/catalog/classes/'+job.data.id)).status).toBe(404);
  expect((await a.send('/academic/classes/managed','POST',{grade:1})).status).toBe(201);
  expect((await a.send('/imports/catalog/classes/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  const missing=await upload(a,[['2','A','','1-smena','unknown','unknown','','']]);expect(missing.data.status).toBe('INVALID');
  const second=await upload(a,[['2','A','','1-smena','','','','']]);
  const responses=await Promise.all([a.send('/imports/catalog/classes/'+second.data.id+'/confirm','POST',{version:1}),a.send('/imports/catalog/classes/'+second.data.id+'/confirm','POST',{version:1})]);expect(responses.map(v=>v.status)).toEqual([201,201]);expect(await db.schoolClass.count()).toBe(2);
 });
 it('rejects inherited object property names as class import shift and language values',async()=>{
  const {a}=await enrolled();await activeYear(a);
  const job=await upload(a,[['1','A','','constructor','','','',''],['2','A','','to‘liq kun','','','constructor','']]);
  expect(job.status).toBe(201);expect(job.data).toMatchObject({status:'INVALID',fresh:0,errors:2});
  const preview=(await a.send('/imports/catalog/classes/'+job.data.id)).data;
  expect(preview.rows.map((row:any)=>row.result)).toEqual(['ERROR','ERROR']);
  expect(preview.rows[0].issues.join(' ')).toContain('Smena majburiy');
  expect(preview.rows[1].issues.join(' ')).toContain('Ta’lim tili:');
  expect((await a.send('/imports/catalog/classes/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  expect(await db.schoolClass.count()).toBe(0);
 });
 it('orders the complete class list by numeric grade and label across pages and filters',async()=>{
  const {a}=await enrolled(),year=await activeYear(a);
  for(const [grade,label]of [[11,'B'],[2,'B'],[1,'B'],[10,'A'],[11,'A'],[2,'A'],[1,'A']])expect((await a.send('/academic/classes/managed','POST',{grade,label})).status).toBe(201);
  let cursor:string|null=null;const codes:string[]=[];
  do{const result=await a.send('/academic/classes?yearId='+year.id+'&limit=2'+(cursor?'&cursor='+cursor:''));expect(result.status).toBe(200);expect(result.data.total).toBe(7);codes.push(...result.data.items.map((r:any)=>r.code));cursor=result.data.nextCursor}while(cursor);
  expect(codes).toEqual(['1A','1B','2A','2B','10A','11A','11B']);
  const filtered=await a.send('/academic/classes?yearId='+year.id+'&grade=2&shift=FULL_DAY&active=true&q=2');expect(filtered.data.items.map((r:any)=>r.code)).toEqual(['2A','2B']);
  const one=(await a.send('/academic/classes?grade=1&limit=1')).data;
  expect((await a.send('/academic/classes?grade=2&cursor='+one.nextCursor)).status).toBe(404);
  expect((await a.send('/academic/classes?cursor='+randomUUID())).status).toBe(404);
 });
 it('protects class deletion with director authorization, CSRF, origin, strict fields and session revocation',async()=>{
  const {a}=await enrolled();await activeYear(a);const row=(await a.send('/academic/classes/managed','POST',{grade:1})).data,path='/academic/classes/'+row.id,body=deletion(row);
  const anon=new Agent();await anon.prepare();expect((await anon.send(path,'DELETE',body)).status).toBe(401);
  for(const role of ['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT'])expect((await (await otherRole(role)).send(path,'DELETE',body)).status).toBe(403);
  for(const overrides of [{'x-csrf-token':''},{origin:'https://evil.invalid'}])expect((await a.send(path,'DELETE',body,overrides)).status).toBe(403);
  for(const extra of [{schoolId:'foreign'},{actorId:teacherId},{role:'DIRECTOR'},{confirmation:'WRONG'},{reason:' '},{version:'0'},{version:-1}])expect((await a.send(path,'DELETE',{...body,...extra})).status).toBe(400);
  for(const field of ['version','confirmation','reason']){const missing={...body};delete missing[field];expect((await a.send(path,'DELETE',missing)).status).toBe(400)}
  expect((await a.send('/academic/classes/'+randomUUID(),'DELETE',body)).status).toBe(404);
  await migration.query('UPDATE "User" SET "securityVersion"="securityVersion"+1 WHERE id=$1',[directorId]);expect((await a.send(path,'DELETE',body)).status).toBe(401);
  expect(await db.schoolClass.count({where:{id:row.id}})).toBe(1);
 });
 it('deletes only the current version of unused classes, records one audit and reallocates their label',async()=>{
  const {a}=await enrolled();await activeYear(a);const old=(await a.send('/academic/classes/managed','POST',{grade:1})).data;
  const row=(await a.send('/academic/classes/'+old.id+'/managed','PATCH',{...managed(old),capacity:26})).data,path='/academic/classes/'+row.id;
  expect((await a.send(path,'DELETE',deletion(old))).data.code).toBe('STALE');
  const result=await Promise.all([a.send(path,'DELETE',deletion(row)),a.send(path,'DELETE',deletion(row))]);expect(result.map(r=>r.status).sort()).toEqual([200,404]);
  expect(await db.schoolClass.count({where:{id:row.id}})).toBe(0);const events=await db.auditEvent.findMany({where:{entityId:row.id,action:'CLASS_DELETED'}});expect(events).toHaveLength(1);expect(events[0]).toMatchObject({actorId:directorId,actorRole:'DIRECTOR',before:row,after:null,reason:deletion(row).reason});
  expect(await db.auditEvent.count({where:{entityId:row.id,action:'CLASS_CREATED'}})).toBe(1);
  expect((await a.send('/academic/classes/next-label?grade=1')).data.label).toBe('A');
  await expect(db.$executeRawUnsafe('DELETE FROM "SchoolClass"')).rejects.toBeDefined();
 });
 it('preserves current, past and future enrollment history and unrelated teaching references',async()=>{
  const {a}=await enrolled(),year=await activeYear(a);
  const previousDeletions=await db.auditEvent.count({where:{action:'CLASS_DELETED'}});
  const classes=[];for(let grade=1;grade<=3;grade++)classes.push((await a.send('/academic/classes/managed','POST',{grade})).data);
  const today=new Date(groupToday()+'T00:00:00Z');
  for(const [i,row]of classes.entries()){
   const start=i===2?today:new Date(today.getTime()-86400000),end=i===0?today:new Date(today.getTime()+2*86400000);
   await seedEnrolledStudents(row,['Synthetic delete '+i],{startDate:start,endDate:end});
   // PostgreSQL disallows admissions after its current date. Move only the app's
   // test clock back one day to exercise a future row without bypassing that guard.
   if(i===2){vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(today.getTime()-12*3600000))}
   try{
    expect((await a.send('/academic/classes?grade='+row.grade)).data.items[0].studentCount).toBe(i===1?1:0);
    expect((await a.send('/academic/classes/'+row.id,'DELETE',deletion(row))).data.code).toBe('DELETE_IN_USE');
    const [raw]=await db.$queryRaw`SELECT settings_delete_class(${row.id}::uuid,'school',0) AS affected`;expect(raw.affected).toBe(-1);
   }finally{if(i===2){vi.useRealTimers();await fixtures.session.updateMany({where:{userId:directorId},data:{lastSeenAt:new Date()}})}}
  }
  const free=(await a.send('/academic/classes/managed','POST',{grade:4})).data;
  const bid=randomUUID();await fixtures.bellSchedule.create({data:{id:bid,schoolId:'school',academicYearId:year.id,shift:'FULL_DAY',name:'Synthetic class profile',weekDays:5,allClasses:false,startDate:today,endDate:new Date(year.endDate)}});await fixtures.bellScheduleClass.create({data:{scheduleId:bid,classId:free.id,schoolId:'school'}});
  expect((await a.send('/academic/classes/'+free.id,'DELETE',deletion(free))).data.code).toBe('DELETE_IN_USE');
  expect(await db.schoolClass.count()).toBe(4);expect(await db.classEnrollment.count()).toBe(3);expect(await db.auditEvent.count({where:{action:'CLASS_DELETED',entityId:{in:[...classes.map(row=>row.id),free.id]}}})).toBe(0);expect(await db.auditEvent.count({where:{action:'CLASS_DELETED'}})).toBe(previousDeletions);
 });
 it('keeps enrollment/deletion races consistent and rolls deletion back when audit fails',async()=>{
  const {a}=await enrolled();await activeYear(a);const row=(await a.send('/academic/classes/managed','POST',{grade:1})).data,path='/academic/classes/'+row.id;
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_class_delete_audit CHECK(action<>'CLASS_DELETED') NOT VALID`);
  try{expect((await a.send(path,'DELETE',deletion(row))).status).toBe(500);expect(await db.schoolClass.count({where:{id:row.id}})).toBe(1)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_class_delete_audit')}
  const student=await createStudent(a);const [admitted,removed]=await Promise.all([admitStudent(a,student,row),a.send(path,'DELETE',deletion(row))]);
  // A deleted class is an invalid admission source: classFor returns STUDENT_CLASS,
  // while a class already holding an enrollment cannot be deleted.
  expect([[201,409],[400,200]]).toContainEqual([admitted.status,removed.status]);
  if(admitted.status===400)expect(admitted.data.code).toBe('STUDENT_CLASS');else expect(removed.data.code).toBe('DELETE_IN_USE');
  const remains=await db.schoolClass.count({where:{id:row.id}});expect(await db.classEnrollment.count({where:{classId:row.id}})).toBe(remains);expect(await db.auditEvent.count({where:{entityId:row.id,action:'CLASS_DELETED'}})).toBe(remains?0:1);
  expect(await db.student.findUnique({where:{id:student.id},select:{status:true,version:true}})).toEqual({status:remains?'ACTIVE':'READY',version:student.version+remains});expect(await db.auditEvent.count({where:{entityId:student.id,action:'STUDENT_ENROLLED'}})).toBe(remains);
 });
 it('rejects admission after class deletion with its validation code and preserves the ready pupil without partial writes',async()=>{
  const {a}=await enrolled();await activeYear(a);const row=(await a.send('/academic/classes/managed','POST',{grade:1})).data,student=await createStudent(a);
  expect((await a.send('/academic/classes/'+row.id,'DELETE',deletion(row))).status).toBe(200);
  const result=await admitStudent(a,student,row);expect(result.status).toBe(400);expect(result.data.code).toBe('STUDENT_CLASS');
  expect(await db.student.findUnique({where:{id:student.id},select:{status:true,version:true}})).toEqual({status:'READY',version:student.version});expect(await db.classEnrollment.count({where:{studentId:student.id}})).toBe(0);expect(await db.auditEvent.count({where:{entityId:student.id,action:'STUDENT_ENROLLED'}})).toBe(0);expect(await db.auditEvent.count({where:{entityId:row.id,action:'CLASS_DELETED'}})).toBe(1);
 });
 it('refuses finalized classes and hides foreign-school classes from deletion and list cursors',async()=>{
  const {a}=await enrolled(),year=await activeYear(a),row=(await a.send('/academic/classes/managed','POST',{grade:1})).data;
  const closed=await a.send('/academic/years/'+year.id,'PATCH',yearUpdate({...year,version:1},'CLOSED'));expect(closed.status).toBe(200);
  expect((await a.send('/academic/classes/'+row.id,'DELETE',deletion(row))).data.code).toBe('YEAR_READONLY');
  const [raw]=await db.$queryRaw`SELECT settings_delete_class(${row.id}::uuid,'school',0) AS affected`;expect(raw.affected).toBe(-1);
  const sid='synthetic-class-school',yid=randomUUID(),cid=randomUUID();await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{
   await migration.query('INSERT INTO "School" (id) VALUES ($1)',[sid]);await migration.query('INSERT INTO "AcademicYear" (id,"schoolId",name,"startDate","endDate") VALUES ($1,$2,$3,$4,$5)',[yid,sid,'Synthetic foreign year',year.startDate,year.endDate]);await migration.query('INSERT INTO "SchoolClass" (id,"schoolId","academicYearId",code,grade,label) VALUES ($1,$2,$3,$4,2,$5)',[cid,sid,yid,'2A','A']);
   expect((await a.send('/academic/classes/'+cid,'DELETE',{...deletion(row),confirmation:'2A'})).status).toBe(404);expect((await a.send('/academic/classes?cursor='+cid)).status).toBe(404);expect((await a.send('/academic/classes?yearId='+yid)).data.total).toBe(0);
   expect(await fixtures.schoolClass.count({where:{id:cid}})).toBe(1);
  }finally{await migration.query('DELETE FROM "SchoolClass" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "AcademicYear" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "School" WHERE id=$1',[sid]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK (id='school')`)}
 });
 it('rolls back imported classes and status when required audit fails',async()=>{
  const {a}=await enrolled();await activeYear(a);const job=await upload(a,[valid]);
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_class_import_audit CHECK(action<>'CATALOG_IMPORT_COMMITTED') NOT VALID`);
  try{expect((await a.send('/imports/catalog/classes/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.schoolClass.count()).toBe(0);expect((await db.catalogImport.findUnique({where:{id:job.data.id}})).status).toBe('READY')}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_class_import_audit')}
 });
});

describe('managed staff directory, protected export and mixed staff import',()=>{
 afterEach(()=>vi.useRealTimers());
 const body=(n=1,extra:Record<string,unknown>={})=>({firstName:'Suniy',lastName:'Xodim_'+n,middleName:'',middleNameMissing:true,phone:'+'+(998900000000n+BigInt(n)).toString(),staffType:'TEACHER',startDate:groupToday(),subjectIds:[] as string[],employmentStatus:'ACTIVE',endDate:null,...extra});
 const update=(row:any,extra:Record<string,unknown>={})=>({...body(1),firstName:row.firstName,lastName:row.lastName,middleName:row.middleName,middleNameMissing:row.middleNameMissing,phone:row.phone,staffType:row.staffType,startDate:row.startDate.slice(0,10),subjectIds:row.subjects.map((s:any)=>s.subject.id),employmentStatus:row.employmentStatus,endDate:row.endDate?.slice(0,10)||null,version:row.version,...extra});
 const appointmentReason='Synthetic staff appointment';
 async function appoint(a:Agent,secret:string,data:Record<string,unknown>,path='/staff/managed'){
  const body={...data,appointmentReason},method=path==='/staff/managed'?'POST':'PATCH';
  const challenge=await a.send(path,method,body);
  expect(challenge.data.code,JSON.stringify(challenge.data)).toBe('SECURITY_STEP_UP_REQUIRED');
  vi.setSystemTime(new Date(Date.now()+31_000));
  const proof=await a.send('/security-studio/proof','POST',{challengeId:challenge.data.detail.challengeId,code:totp(secret).generate()});
  expect(proof.status,JSON.stringify(proof.data)).toBe(201);
  return a.send(path,method,body,{'x-security-proof':proof.data.proofId});
 }
 async function create(a:Agent,n=1,extra:Record<string,unknown>={}){const r=await a.send('/staff/managed','POST',body(n,extra));expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data}
 async function upload(a:Agent,rows:string[][],extra:Record<string,string>={}){const form=new FormData();form.set('file',new Blob([await xlsx.zipParts(xlsx.templateParts(rows,'staff'))]),'xodimlar.xlsx');const r=await domainFixtureFetch(fixtures,base+'/api/imports/staff',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...extra},body:form});return {status:r.status,data:await r.json()}}
 async function exported(a:Agent,fields:Record<string,unknown>={},headers:Record<string,string>={}){const r=await domainFixtureFetch(fixtures,base+'/api/staff/directory/export',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'content-type':'application/json','x-csrf-token':a.csrf,...headers},body:JSON.stringify({format:'XLSX',scope:'ALL',includeContact:true,...fields})});return {status:r.status,headers:r.headers,bytes:Buffer.from(await r.arrayBuffer())}}
 const row=(n=1,extra:string[]=[])=>['Suniy','Import_'+n,'','+'+(998910000000n+BigInt(n)).toString(),'o‘qituvchi','','','faol',''].map((v,i)=>extra[i]??v);
 it('preserves legacy duplicate contacts, codes and profile data during migration without rewriting them',()=>{expect(staffDirectoryMigrationPreserved).toBe(true)});
 it('requires a director for every directory, mutation, export and staff import route',async()=>{
  const {a}=await enrolled(),profile=await create(a),anon=new Agent();await anon.prepare();
  for(const who of [anon,...await Promise.all(['ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT'].map(otherRole))]){
   const denied=who===anon?401:403;
   for(const path of ['/staff/directory','/staff/directory?limit=100&page=2','/imports/staff/template','/imports/staff/current','/imports/staff/'+randomUUID(),'/imports/staff/'+randomUUID()+'/errors'])expect((await who.send(path)).status).toBe(denied);
   expect((await who.send('/staff/managed','POST',body(2))).status).toBe(denied);expect((await who.send('/staff/'+profile.id+'/managed','PATCH',update(profile))).status).toBe(denied);expect((await who.send('/staff/'+profile.id,'DELETE',deletion({...profile,code:profile.employeeNo}))).status).toBe(denied);
   expect((await exported(who)).status).toBe(denied);expect((await upload(who,[row()])).status).toBe(denied);for(const suffix of ['confirm','cancel'])expect((await who.send('/imports/staff/'+randomUUID()+'/'+suffix,'POST',{version:1})).status).toBe(denied);
  }
  const remove=deletion({...profile,code:profile.employeeNo});expect((await a.send('/staff/'+profile.id,'DELETE',remove,{'x-csrf-token':''})).status).toBe(403);
  for(const extra of [{confirmation:'WRONG'},{reason:' '},{version:-1},{schoolId:'foreign'}])expect((await a.send('/staff/'+profile.id,'DELETE',{...remove,...extra})).status).toBe(400);
  expect((await a.send('/staff/'+profile.id,'DELETE',{...remove,version:999})).status).toBe(409);
  expect(await db.staffProfile.count({where:{employeeNo:{not:{startsWith:"SYN"}}}})).toBe(1);
 });
 it('allocates unique codes atomically, normalizes phones and does not create login accounts or privileges',async()=>{
  const {a,secret}=await enrolled(),users=await db.user.count();const made=await Promise.all([a.send('/staff/managed','POST',body(1,{phone:'+998 90 123 45 67'})),appoint(a,secret,body(2,{staffType:'ACCOUNTANT'}))]);expect(made.map(r=>r.status)).toEqual([201,201]);expect(made.map(r=>r.data.employeeNo).sort()).toEqual(['ustoz001','ustoz002']);expect(made[0].data).toMatchObject({phone:expect.stringContaining('••'),middleName:'',middleNameMissing:true,employmentStatus:'ACTIVE'});expect((await fixtures.staffProfile.findUnique({where:{id:made[0].data.id}})).phone).toBe('+998901234567');expect(made[1].data).toMatchObject({kind:'STAFF',position:'Buxgalter',staffType:'ACCOUNTANT'});expect(await db.user.count()).toBe(users);
  expect((await a.send('/staff/managed','POST',body(3,{phone:'901234567'}))).status).toBe(409);expect((await a.send('/staff/managed','POST',body(3,{phone:'998901234567'}))).status).toBe(409);
  await expect(fixtures.staffProfile.create({data:{employeeNo:'RAW_PHONE',schoolId:'school',firstName:'Synthetic',lastName:'Duplicate',kind:'TEACHER',position:'Teacher',startDate:new Date(groupToday()),phone:'+998901234567'}})).rejects.toBeDefined();
  const next=await create(a,3);expect(next.employeeNo).toBe('ustoz003');const event=await db.auditEvent.findFirst({where:{entityId:made[0].data.id,action:'STAFF_CREATED'}});expect(JSON.stringify(event.after)).not.toContain('+998901234567');
 });
 it('requires director proof, stores the chosen cabinet and activates built-in roles with login cards',async()=>{
  const {a,secret}=await enrolled();
  const denied=await otherRole('ASSISTANT');
  expect((await denied.send('/staff/managed','POST',body(1,{staffType:'ADMIN',appointmentReason}))).status).toBe(403);
  for(const [index,type] of ['ADMIN','AUDITOR','RECEPTION'].entries()){
   const requested=body(index+1,{staffType:type});
   const unverified=await a.send('/staff/managed','POST',{...requested,appointmentReason});
   expect(unverified.data.code).toBe('SECURITY_STEP_UP_REQUIRED');
   expect(await fixtures.staffProfile.findFirst({where:{phone:requested.phone}})).toBeNull();
   const made=await appoint(a,secret,requested);
   expect(made.status,JSON.stringify(made.data)).toBe(201);
   expect(made.data.staffType).toBe(type);
   expect((await fixtures.staffProfile.findUniqueOrThrow({where:{id:made.data.id}})).userId).toBeNull();
   const ids=[made.data.id], preview=await a.send('/staff-logins/preview','POST',{ids});
   expect(preview.status,JSON.stringify(preview.data)).toBe(201);
   const issue=await a.send('/staff-logins/create','POST',{ids,snapshot:preview.data.snapshot,requestKey:randomUUID()});
   expect(issue.status,JSON.stringify(issue.data)).toBe(201);
   const employee=await fixtures.staffProfile.findUniqueOrThrow({where:{id:made.data.id}});
   const assignment=await fixtures.securityAssignment.findFirst({where:{userId:employee.userId!,schoolId:'school',revokedAt:null}});
   expect(assignment).not.toBeNull();
   const role=await fixtures.securityRole.findUniqueOrThrow({where:{id:assignment!.roleId}});
   expect(role).toMatchObject({key:type,base:type,system:true});
   const {profile}= (await migration.query("SELECT security_login_profile($1::uuid) AS profile",[employee.userId])).rows[0];
   expect(profile).toMatchObject({role:type,...(type!=='RECEPTION'?{mfa:true}:{})});
   expect((await fixtures.auditEvent.findFirst({where:{entityId:employee.id,action:'STAFF_CREATED'}}))?.reason).toBe(appointmentReason);
   const card=await a.send('/staff-logins/packages/'+issue.data.id);
   expect(card.status).toBe(200);
   const credentials=card.data.cards[0],employeeAgent=new Agent();
   await employeeAgent.prepare();
   const login=await employeeAgent.send('/auth/login','POST',{login:credentials.login,password:credentials.password});
   expect(login.status).toBe(201);
   expect(login.data.next).toBe(profile.mfa?'enroll':'password-change');
   let employeeSecret:string|undefined;
   if(profile.mfa){
    employeeSecret=(await employeeAgent.send('/auth/setup')).data.secret;
    expect((await employeeAgent.send('/auth/mfa','POST',{code:totp(employeeSecret!).generate()})).status).toBe(201);
   }
   expect((await employeeAgent.send('/auth/me')).data).toMatchObject({securityRole:type,mustChangePassword:true});
   expect((await employeeAgent.send('/finance/overview')).status).toBe(403);
   vi.setSystemTime(new Date(Date.now()+31_000));
   const updated=await employeeAgent.send('/auth/password','POST',{
    currentPassword:credentials.password,password:'Synthetic-new-password-'+type,
    ...(employeeSecret?{code:totp(employeeSecret).generate()}:{}),
   });
   expect(updated.status,JSON.stringify(updated.data)).toBe(201);
   expect((await employeeAgent.send('/auth/me')).status).toBe(401);
   vi.setSystemTime(new Date(Date.now()+31_000));
   const reentry=await employeeAgent.send('/auth/login','POST',{login:credentials.login,password:'Synthetic-new-password-'+type});
   expect(reentry.data.next).toBe(employeeSecret?'verify':'dashboard');
   if(employeeSecret)expect((await employeeAgent.send('/auth/mfa','POST',{code:totp(employeeSecret).generate()})).status).toBe(201);
   expect((await employeeAgent.send('/auth/me')).data).toMatchObject({securityRole:type,mustChangePassword:false});
   expect((await employeeAgent.send('/finance/overview')).status).toBe(403);
   expect((await employeeAgent.send('/staff/directory')).status).toBe(type==='ADMIN'?200:403);
  }
 });
 it('assigns a new homeroom teacher only to a vacant current class and rolls back a conflicting appointment',async()=>{
  const {a,secret}=await enrolled(),{schoolClass}=await studentClass(a,24,'4-A');
  const denied=await otherRole('TEACHER');
  expect((await denied.send('/staff/managed/homeroom-options')).status).toBe(403);
  const list=await a.send('/staff/managed/homeroom-options');
  expect(list.status).toBe(200);
  expect(list.data.items).toContainEqual({id:schoolClass.id,code:schoolClass.code});
  const prepared=body(1,{staffType:'HOMEROOM',homeroomClassId:schoolClass.id});
  const first=await appoint(a,secret,prepared);
  expect(first.status,JSON.stringify(first.data)).toBe(201);
  expect(first.data).toMatchObject({kind:'TEACHER',staffType:'HOMEROOM'});
  expect((await fixtures.schoolClass.findUniqueOrThrow({where:{id:schoolClass.id}})).homeroomTeacherId).toBe(first.data.id);
  expect((await a.send('/staff/managed/homeroom-options')).data.items).not.toContainEqual({id:schoolClass.id,code:schoolClass.code});
  const conflicting=await appoint(a,secret,body(2,{staffType:'HOMEROOM',homeroomClassId:schoolClass.id}));
  expect(conflicting.status).toBe(409);
  expect(await fixtures.staffProfile.findFirst({where:{phone:body(2).phone}})).toBeNull();
  expect((await appoint(a,secret,body(3,{staffType:'HOMEROOM',homeroomClassId:randomUUID()}))).status).toBe(409);
 });
 it('lets only a verified director appoint an existing inactive staff profile before account creation',async()=>{
  const {a,secret}=await enrolled();
  const old=await create(a,1,{staffType:'OTHER',employmentStatus:'LEFT',endDate:groupToday()});
  const path='/staff/'+old.id+'/managed',requested=update(old,{staffType:'ADMIN'});
  const anon=new Agent();await anon.prepare();
  expect((await anon.send(path,'PATCH',{...requested,appointmentReason})).status).toBe(401);
  expect((await (await otherRole('TEACHER')).send(path,'PATCH',{...requested,appointmentReason})).status).toBe(403);
  expect((await a.send(path,'PATCH',requested)).status).toBe(400);
  expect((await a.send(path,'PATCH',{...requested,appointmentReason})).data.code).toBe('SECURITY_STEP_UP_REQUIRED');
  expect((await fixtures.staffProfile.findUniqueOrThrow({where:{id:old.id}})).staffType).toBe('OTHER');
  const saved=await appoint(a,secret,requested,path);
  expect(saved.status,JSON.stringify(saved.data)).toBe(200);
  expect(saved.data).toMatchObject({id:old.id,staffType:'ADMIN',employmentStatus:'LEFT',active:false});
  expect(await fixtures.staffProfile.findUniqueOrThrow({where:{id:old.id}})).toMatchObject({userId:null,staffType:'ADMIN'});
  expect(await fixtures.auditEvent.findFirst({where:{entityId:old.id,action:'STAFF_UPDATED'}})).toMatchObject({reason:appointmentReason,before:{staffType:'OTHER'},after:{staffType:'ADMIN'}});
  const restored=await a.send(path,'PATCH',update(saved.data,{employmentStatus:'ACTIVE',endDate:null}));
  expect(restored.status,JSON.stringify(restored.data)).toBe(200);
  const ids=[old.id],preview=await a.send('/staff-logins/preview','POST',{ids});
  const created=await a.send('/staff-logins/create','POST',{ids,snapshot:preview.data.snapshot,requestKey:randomUUID()});
  expect(created.status,JSON.stringify(created.data)).toBe(201);
  const linked=await fixtures.staffProfile.findUniqueOrThrow({where:{id:old.id}});
  expect((await migration.query("SELECT security_login_profile($1::uuid) AS profile",[linked.userId])).rows[0].profile.role).toBe('ADMIN');
  expect((await a.send(path,'PATCH',update(restored.data,{version:linked.version,staffType:'LIMITED'}))).status).toBe(409);
  expect((await fixtures.staffProfile.findUniqueOrThrow({where:{id:old.id}})).staffType).toBe('ADMIN');
 });
 it('validates and attaches the homeroom class when editing a staff profile without an account',async()=>{
  const {a,secret}=await enrolled(),{schoolClass}=await studentClass(a,24,'4-A');
  const old=await create(a,1,{staffType:'OTHER'}),path='/staff/'+old.id+'/managed';
  const missing=await appoint(a,secret,update(old,{staffType:'HOMEROOM'}),path);
  expect(missing.status).toBe(400);
  const invalid=await appoint(a,secret,update(old,{staffType:'HOMEROOM',homeroomClassId:randomUUID()}),path);
  expect(invalid.status).toBe(409);
  expect((await fixtures.staffProfile.findUniqueOrThrow({where:{id:old.id}})).staffType).toBe('OTHER');
  const saved=await appoint(a,secret,update(old,{staffType:'HOMEROOM',homeroomClassId:schoolClass.id}),path);
  expect(saved.status,JSON.stringify(saved.data)).toBe(200);
  expect(saved.data).toMatchObject({staffType:'HOMEROOM',kind:'TEACHER'});
  expect((await fixtures.schoolClass.findUniqueOrThrow({where:{id:schoolClass.id}})).homeroomTeacherId).toBe(old.id);
  expect((await a.send(path,'PATCH',update(saved.data,{staffType:'TEACHER'}))).status).toBe(409);
 });
 it('validates required fields, unknown fields, conditional dates, references and CSRF/Origin',async()=>{
  const {a}=await enrolled();for(const extra of [{firstName:''},{lastName:' '},{middleNameMissing:false},{middleNameMissing:true,middleName:'Contradiction'},{phone:''},{phone:'not-a-phone'},{staffType:'DIRECTOR'},{employmentStatus:'UNKNOWN'},{employmentStatus:'LEFT'},{endDate:groupToday()},{startDate:'2026-02-30'},{subjectIds:[randomUUID()]},{employeeNo:'forged'},{employeeSequence:1},{phoneKey:'+998900000001'},{role:'DIRECTOR'},{schoolId:'other'},{userId:teacherId},{permissions:{all:true}}])expect((await a.send('/staff/managed','POST',body(1,extra))).status,JSON.stringify(extra)).toBe(400);
  for(const field of ['firstName','lastName','phone','staffType']){const missing:any=body();delete missing[field];expect((await a.send('/staff/managed','POST',missing)).status).toBe(400)}
  for(const headers of [{'x-csrf-token':''},{origin:'https://evil.invalid'}]){expect((await a.send('/staff/managed','POST',body(),headers)).status).toBe(403);expect((await exported(a,{},headers)).status).toBe(403);expect((await upload(a,[row()],headers)).status).toBe(403)}
  for(const q of ['?page=0','?page=10001','?schoolId=other','?employmentStatus=UNKNOWN'])expect((await a.send('/staff/directory'+q)).status).toBe(400);expect((await exported(a,{role:'DIRECTOR'})).status).toBe(400);expect(await db.staffProfile.count()).toBe(0);
 });
 it('keeps four work states, subject history, immutable codes and optimistic versions while revoking a left employee account',async()=>{
  const {a}=await enrolled(),subject=(await a.send('/academic/subjects','POST',subjectBody)).data;let staff=await create(a,1,{middleNameMissing:false,middleName:'Namuna o‘g‘li',subjectIds:[subject.id],startDate:'2026-09-01'});
  for(const employmentStatus of ['ON_LEAVE','PROBATION','ACTIVE']){const saved=await a.send('/staff/'+staff.id+'/managed','PATCH',update(staff,{employmentStatus}));expect(saved.status).toBe(200);expect(saved.data.employeeNo).toBe(staff.employeeNo);staff=saved.data}
  expect((await a.send('/staff/'+staff.id+'/managed','PATCH',update(staff,{version:0}))).status).toBe(409);
  await fixtures.staffProfile.update({where:{id:staff.id},data:{userId:teacherId}});const raw=token(),teacher=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
  let saved=await a.send('/staff/'+staff.id+'/managed','PATCH',update(staff,{employmentStatus:'LEFT',endDate:groupToday(),subjectIds:[]}));expect(saved.status).toBe(200);staff=saved.data;expect(staff.active).toBe(false);expect(await db.staffSubject.count({where:{staffId:staff.id,active:false}})).toBe(1);expect((await db.user.findUnique({where:{id:teacherId}})).active).toBe(false);expect(await db.session.count({where:{userId:teacherId}})).toBe(0);
  saved=await a.send('/staff/'+staff.id+'/managed','PATCH',update(staff,{employmentStatus:'ACTIVE',endDate:null}));expect(saved.status).toBe(200);expect((await db.user.findUnique({where:{id:teacherId}})).active).toBe(true);
 });
 it('paginates by 25, searches phones/names/codes and filters all staff states without leaking account fields',async()=>{
  const {a,secret}=await enrolled(),service=app.get(require('../apps/api/dist/staff-directory').StaffDirectoryService),r:any={actor:await db.user.findUnique({where:{id:directorId}}),sessionId:(await db.session.findFirst({where:{userId:directorId}})).id};
  await app.get(require('../apps/api/dist/academic').AcademicService).write(r,(tx:any)=>service.createRows(tx,r,Array.from({length:27},(_,i)=>Object.assign(new (require('../apps/api/dist/staff-directory').StaffDirectoryBody)(),body(i+1,{employmentStatus:i===26?'ON_LEAVE':'ACTIVE'})))));
  const first=(await a.send('/staff/directory')).data,second=(await a.send('/staff/directory?page=2')).data;expect(first.items).toHaveLength(25);expect(second.items).toHaveLength(2);expect(first.items[0].employeeNo).toBe('ustoz001');expect(second.items[0].employeeNo).toBe('ustoz026');expect(new Set([...first.items,...second.items].map(v=>v.id)).size).toBe(27);
  expect((await a.send('/staff/directory?q=ustoz027')).data.total).toBe(1);expect((await a.send('/staff/directory?q='+encodeURIComponent('+998 90 000 00 27'))).data.total).toBe(1);expect((await a.send('/staff/directory?employmentStatus=ON_LEAVE')).data.total).toBe(1);expect((await a.send('/staff/directory?staffType=ACCOUNTANT')).data.total).toBe(0);
  for(const forbidden of ['passwordHash','securityVersion','userId','schoolId','phoneKey','employeeSequence'])expect(JSON.stringify(first)).not.toContain('"'+forbidden+'"');
  await createStaff(a,{employeeNo:'LEGACY_POSITION',kind:'STAFF',position:'Suniy maxsus lavozim'});const old=(await a.send('/staff/directory?q=LEGACY_POSITION')).data.items[0],edited=await a.send('/staff/'+old.id+'/managed','PATCH',update(old,{lastName:'Tahrirlangan'}));expect(edited.status).toBe(200);expect((await db.staffProfile.findUnique({where:{id:old.id}})).position).toBe('Suniy maxsus lavozim');const changed=await appoint(a,secret,update(edited.data,{staffType:'CASHIER'}),'/staff/'+old.id+'/managed');expect(changed.status).toBe(200);expect((await db.staffProfile.findUnique({where:{id:old.id}})).position).toBe('Kassir');
 });
 it('paginates all allowed staff page sizes without duplicate or omitted rows and rejects unbounded limits',async()=>{
  const {a}=await enrolled(),service=app.get(require('../apps/api/dist/staff-directory').StaffDirectoryService),r:any={actor:await db.user.findUnique({where:{id:directorId}}),sessionId:(await db.session.findFirst({where:{userId:directorId}})).id};
  await app.get(require('../apps/api/dist/academic').AcademicService).write(r,(tx:any)=>service.createRows(tx,r,Array.from({length:127},(_,i)=>Object.assign(new (require('../apps/api/dist/staff-directory').StaffDirectoryBody)(),body(i+1)))));
  for(const limit of [25,50,75,100]){const all:any[]=[];for(let page=1;page<=Math.ceil(127/limit);page++){const result=await a.send('/staff/directory?limit='+limit+'&page='+page);expect(result.status).toBe(200);expect(result.data).toMatchObject({limit,page,total:127,pages:Math.ceil(127/limit)});expect(result.data.items).toHaveLength(Math.min(limit,127-(page-1)*limit));all.push(...result.data.items)}expect(new Set(all.map(v=>v.id)).size).toBe(127);expect(all.map(v=>v.employeeNo)).toEqual(Array.from({length:127},(_,i)=>'ustoz'+String(i+1).padStart(3,'0')))}
  for(const limit of ['0','1','26','101','1000000','1.5','abc','-25',''])expect((await a.send('/staff/directory?limit='+limit)).status).toBe(400);
  expect((await a.send('/staff/directory?limit=100&employmentStatus=ON_LEAVE')).data).toMatchObject({limit:100,total:0,pages:1,items:[]});
 });
 it('exports filtered or all staff with optional phones/codes, safe XLSX/CSV cells and count-only audit',async()=>{
  const {a,secret}=await enrolled(),one=await create(a,1,{firstName:'=HYPERLINK("https://invalid")'});expect((await appoint(a,secret,body(2,{staffType:'CASHIER',employmentStatus:'ON_LEAVE'}))).status).toBe(201);
  const result=await exported(a,{scope:'FILTERED',staffType:'TEACHER',includeContact:false});expect(result.status).toBe(201);expect(result.headers.get('cache-control')).toBe('no-store');expect(result.headers.get('content-type')).toContain('spreadsheetml');const cells=await readXlsx(result.bytes);const text=JSON.stringify(cells);expect(text).toContain('=HYPERLINK');expect(text).not.toContain(one.phone);expect(text).not.toContain(one.employeeNo);
  const csv=await exported(a,{format:'CSV'});expect(csv.status).toBe(201);const contents=csv.bytes.toString();expect(contents).toContain("'=HYPERLINK");expect(contents).toContain('••');expect(contents).not.toContain('+998900000001');expect(contents).toContain('WM-');expect(contents).toContain('ustoz002');
  const events=await db.auditEvent.findMany({where:{action:'STAFF_EXPORTED',actorId:directorId},orderBy:{sequence:'asc'}});expect(events).toHaveLength(2);expect(events[0].after.count).toBe(1);expect(events[1].after.count).toBe(2);expect(JSON.stringify(events.map(e=>({before:e.before,after:e.after,reason:e.reason})))).not.toContain(one.phone);
 });
 it('deletes unused staff and their qualifications once, preserves used/linked cards and rolls deletion back with audit',async()=>{
  const {a}=await enrolled(),subject=(await a.send('/academic/subjects','POST',subjectBody)).data,row=await create(a,1,{subjectIds:[subject.id]}),path='/staff/'+row.id,remove=deletion({...row,code:row.employeeNo});
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_staff_delete CHECK(action<>'STAFF_DELETED') NOT VALID`);
  try{expect((await a.send(path,'DELETE',remove)).status).toBe(500);expect(await db.staffProfile.count({where:{id:row.id}})).toBe(1);expect(await db.staffSubject.count({where:{staffId:row.id}})).toBe(1)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_staff_delete')}
  const double=await Promise.all([a.send(path,'DELETE',remove),a.send(path,'DELETE',remove)]);expect(double.map(v=>v.status).sort()).toEqual([200,404]);expect(await db.staffSubject.count({where:{staffId:row.id}})).toBe(0);expect(await db.auditEvent.count({where:{action:'STAFF_DELETED',entityId:row.id}})).toBe(1);
  const linked=await create(a,2);await fixtures.staffProfile.update({where:{id:linked.id},data:{userId:teacherId}});expect((await a.send('/staff/'+linked.id,'DELETE',deletion({...linked,code:linked.employeeNo}))).status).toBe(409);
  const used=await create(a,3),year=await setupYear(a);expect((await a.send('/academic/years/'+year.id,'PATCH',yearUpdate(year,'ACTIVE'))).status).toBe(200);const c=await a.send('/academic/classes/managed','POST',{grade:1,homeroomTeacherId:used.id});expect(c.status).toBe(201);expect((await a.send('/staff/'+used.id,'DELETE',deletion({...used,code:used.employeeNo}))).status).toBe(409);expect(await db.schoolClass.count({where:{homeroomTeacherId:used.id}})).toBe(1);
  for(const sql of ['DELETE FROM "StaffProfile"','DELETE FROM "StaffSubject"','TRUNCATE "StaffProfile"','UPDATE "StaffNumberCounter" SET "nextValue"=1'])await expect(db.$executeRawUnsafe(sql)).rejects.toBeDefined();expect((await create(a,4)).employeeNo).toBe('ustoz004');
 });
 it('previews NEW/EXISTS/ERROR rows separately, accepts defaults/codes and commits only valid new rows idempotently',async()=>{
  const {a}=await enrolled(),subject=(await a.send('/academic/subjects','POST',subjectBody)).data,existing=await create(a,1,{phone:row(1)[3]}),job=await upload(a,[row(1),row(2,['Suniy','Second','','+998910000002','o‘qituvchi','',subject.code,'sinovda','']),row(3,['Suniy','Bad','','wrong','kassir','','','','']),row(2)]);expect(job.status).toBe(201);expect(job.data).toMatchObject({status:'READY',fresh:1,existing:1,errors:2});
  const preview=(await a.send('/imports/staff/'+job.data.id)).data;expect(preview.rows.map((v:any)=>v.result)).toEqual(['EXISTS','NEW','ERROR','ERROR']);expect(preview.rows[1]).toMatchObject({middleName:'Mavjud emas',startDate:groupToday(),employmentStatus:'PROBATION'});expect((await a.send('/imports/staff/'+job.data.id+'?result=ERROR')).data.filteredTotal).toBe(2);
  expect((await a.send('/imports/teachers/current')).data.job).toBeNull();for(const suffix of ['', '/errors'])expect((await a.send('/imports/teachers/'+job.data.id+suffix)).status).toBe(404);for(const suffix of ['confirm','cancel'])expect((await a.send('/imports/teachers/'+job.data.id+'/'+suffix,'POST',{version:1})).status).toBe(404);
  const stored=await db.teacherImport.findUnique({where:{id:job.data.id}});expect(stored.encryptedPreview).not.toContain('+998910000002');expect(stored.encryptedPreview).not.toContain('Second');
  const results=await Promise.all([a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1}),a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1})]);expect(results.map(v=>v.status)).toEqual([201,201]);expect(results[0].data.accepted).toBe(1);expect(await db.staffProfile.count()).toBe(2);expect((await db.staffProfile.findUnique({where:{id:existing.id}})).version).toBe(0);expect(await db.staffSubject.count({where:{subjectId:subject.id}})).toBe(1);expect((await db.teacherImport.findUnique({where:{id:job.data.id}})).encryptedPreview).toBeNull();
  const completed=(await a.send('/imports/staff/'+job.data.id)).data;expect(completed).toMatchObject({accepted:1,fresh:1,existing:1,errors:2});const auditRow=await db.auditEvent.findFirst({where:{action:'STAFF_IMPORT_COMPLETED',entityId:job.data.id}});expect(JSON.stringify(auditRow.after)).not.toContain('Second');
 });
 it('checks import session ownership, changed phones/fans, replay, malformed files, cancellation and expiry',async()=>{
  const {a}=await enrolled(),subject=(await a.send('/academic/subjects','POST',subjectBody)).data,job=await upload(a,[row(1,['Suniy','Changed','','+998910000001','o‘qituvchi','',subject.code,'faol',''])]);expect(job.status).toBe(201);
  const legacy=await sendFile(a,await xlsx.zipParts(xlsx.templateParts([teacherRow])));expect(legacy.status).toBe(201);expect((await a.send('/imports/teachers/current')).data.job.id).toBe(legacy.data.id);expect((await a.send('/imports/staff/current')).data.job.id).toBe(job.data.id);expect((await a.send('/imports/staff/'+legacy.data.id)).status).toBe(404);expect((await a.send('/imports/staff/'+legacy.data.id+'/confirm','POST',{version:1})).status).toBe(404);
  const other=new Agent();await other.prepare();const user=await db.user.findUnique({where:{id:directorId}}),raw=token();await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});other.cookies.set('maktab_session',raw);expect((await other.send('/imports/staff/'+job.data.id)).status).toBe(404);expect((await other.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(404);
  expect((await a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1,rows:[]})).status).toBe(400);
  await create(a,1,{phone:'+998910000001'});expect((await a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  const second=await upload(a,[row(2,['Suniy','ChangedFan','','+998910000002','o‘qituvchi','',subject.code,'faol',''])]);await a.send('/academic/subjects/'+subject.id,'PATCH',{...subjectBody,active:false,version:0});expect((await a.send('/imports/staff/'+second.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect((await a.send('/imports/staff/'+second.data.id+'/cancel','POST',{version:1})).status).toBe(201);expect((await db.teacherImport.findUnique({where:{id:second.data.id}})).encryptedPreview).toBeNull();
  const third=await upload(a,[row(3)]);await migration.query('UPDATE "TeacherImport" SET "createdAt"=NOW()-INTERVAL \'1 hour\',"expiresAt"=NOW()-INTERVAL \'1 second\' WHERE id=$1',[third.data.id]);expect((await a.send('/imports/staff/'+third.data.id)).status).toBe(410);
 });
 it('rolls profiles, subject links, import status and counter allocations back if required audit fails',async()=>{
  const {a}=await enrolled();await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_staff_create CHECK(action<>'STAFF_CREATED') NOT VALID`);try{expect((await a.send('/staff/managed','POST',body())).status).toBe(500);expect(await db.staffProfile.count()).toBe(0)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_staff_create')}
  expect((await create(a)).employeeNo).toBe('ustoz001');const job=await upload(a,[row(1),row(2)]);await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_staff_import CHECK(action<>'STAFF_IMPORT_COMPLETED') NOT VALID`);try{expect((await a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.staffProfile.count()).toBe(1);expect((await db.teacherImport.findUnique({where:{id:job.data.id}})).status).toBe('READY')}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_staff_import')}
  expect((await a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(2);expect((await create(a,4)).employeeNo).toBe('ustoz004');
 });
 it('retains ended qualification history and skips legacy-prefixed codes without reusing deleted numbers',async()=>{
  const {a}=await enrolled(),subject=(await a.send('/academic/subjects','POST',subjectBody)).data;
  await createStaff(a,{employeeNo:'USTOZ050'});let person=await create(a,1,{subjectIds:[subject.id]});expect(person.employeeNo).toBe('ustoz051');const saved=await a.send('/staff/'+person.id+'/managed','PATCH',update(person,{subjectIds:[]}));expect(saved.status).toBe(200);person=saved.data;
  expect((await a.send('/staff/'+person.id,'DELETE',deletion({...person,code:person.employeeNo}))).status).toBe(409);expect(await db.staffSubject.count({where:{staffId:person.id,active:false}})).toBe(1);
  const unused=await create(a,2);expect(unused.employeeNo).toBe('ustoz052');expect((await a.send('/staff/'+unused.id,'DELETE',deletion({...unused,code:unused.employeeNo}))).status).toBe(200);expect((await create(a,3)).employeeNo).toBe('ustoz053');
 });
 it('isolates another school in staff lists, writes, downloads and import ownership',async()=>{
  const {a}=await enrolled(),own=await create(a),sid='synthetic-staff-school',id=randomUUID(),uid=randomUUID(),jobId=randomUUID();await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{
   await fixtures.school.create({data:{id:sid}});await fixtures.user.create({data:{id:uid,schoolId:sid,login:'foreign_'+uid,name:'Synthetic foreign owner',role:'TEACHER',passwordHash:'synthetic-unusable'}});await fixtures.staffProfile.create({data:{id,schoolId:sid,employeeNo:'FOREIGN_STAFF',firstName:'PRIVATE_FOREIGN',lastName:'Synthetic',kind:'TEACHER',position:'Teacher',phone:body().phone,startDate:new Date(groupToday())}});
   await fixtures.teacherImport.create({data:{id:jobId,schoolId:sid,actorId:uid,sessionId:randomUUID(),sourceHash:'0'.repeat(64),templateVersion:'maktabcrm:staff:v1',expiresAt:new Date(Date.now()+1800000)}});
   expect((await a.send('/staff/directory?q=PRIVATE_FOREIGN')).data.total).toBe(0);expect((await a.send('/staff/'+id+'/managed','PATCH',update(own))).status).toBe(404);expect((await a.send('/staff/'+id,'DELETE',deletion({id,version:0,code:'FOREIGN_STAFF'}))).status).toBe(404);
   for(const path of ['/imports/staff/'+jobId,'/imports/staff/'+jobId+'/errors'])expect((await a.send(path)).status).toBe(404);expect((await a.send('/imports/staff/'+jobId+'/confirm','POST',{version:1})).status).toBe(404);
   const csv=await exported(a,{format:'CSV'});expect(csv.bytes.toString()).not.toContain('PRIVATE_FOREIGN');expect(csv.bytes.toString()).not.toContain('FOREIGN_STAFF');expect(await fixtures.staffProfile.count({where:{id}})).toBe(1);
  }finally{await migration.query('DELETE FROM "TeacherImport" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "StaffProfile" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "StaffAccountSecurity" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "User" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "School" WHERE id=$1',[sid]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK(id='school')`)}
 });
 it('rejects forged files on the new HTTP upload and denies all staff entry points after session revocation',async()=>{
  const {a}=await enrolled();
  async function file(bytes:Buffer,name='file.xlsx'){const data=new FormData();data.set('file',new Blob([new Uint8Array(bytes)]),name);const r=await domainFixtureFetch(fixtures,base+'/api/imports/staff',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf},body:data});return r.status}
  expect(await file(Buffer.from('not xlsx'))).toBe(400);const parts=xlsx.templateParts([row()],'staff');parts['xl/vbaProject.bin']='untrusted';expect(await file(await xlsx.zipParts(parts))).toBe(400);expect(await file(await xlsx.zipParts(xlsx.templateParts([row()],'staff')),'file.csv')).toBe(400);expect(await db.teacherImport.count()).toBe(0);
  const person=await create(a);await fixtures.user.update({where:{id:directorId},data:{securityVersion:{increment:1}}});for(const path of ['/staff/directory','/imports/staff/template','/imports/staff/current'])expect((await a.send(path)).status).toBe(401);expect((await exported(a)).status).toBe(401);expect((await a.send('/staff/'+person.id+'/managed','PATCH',update(person))).status).toBe(401);expect((await a.send('/staff/'+person.id,'DELETE',deletion({...person,code:person.employeeNo}))).status).toBe(401);
 });
 it('imports all 500 allowed staff rows atomically, then paginates the generated codes without gaps',async()=>{
  const {a}=await enrolled(),subject=(await a.send('/academic/subjects','POST',subjectBody)).data;
  const rows=Array.from({length:500},(_,i)=>row(i+1,['Suniy','Batch_'+i,'','+'+(998920000000n+BigInt(i)).toString(),'o‘qituvchi','',subject.code,'faol','']));
  const job=await upload(a,rows);expect(job.status).toBe(201);expect(job.data).toMatchObject({fresh:500,errors:0});const result=await a.send('/imports/staff/'+job.data.id+'/confirm','POST',{version:1});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.accepted).toBe(500);expect(await db.staffSubject.count()).toBe(500);expect((await a.send('/staff/directory?page=20')).data.items.at(-1).employeeNo).toBe('ustoz500');
 });
});

const pupilContact={lastName:'SyntheticGuardian',firstName:'PrivateContact',middleName:'',phone:'+998900001234',secondaryPhone:'',email:'',telegram:'',relationship:'FATHER'};
function pupilBody(classId:string,extra:Record<string,unknown>={}){return {...studentBody,lastName:'SyntheticPupil',firstName:'Directory',gender:'MALE',classId,admissionDate:'2026-09-01',status:'ACTIVE',departureNote:'',departureDate:null,contacts:[pupilContact],...extra}}
function pupilEdit(row:any,extra:Record<string,unknown>={}){return {lastName:row.lastName,firstName:row.firstName,middleName:row.middleName,birthDate:row.birthDate.slice(0,10),gender:row.gender,classId:row.enrollments[0].classId,admissionDate:row.enrollments[0].startDate.slice(0,10),status:row.status,departureNote:'',departureDate:null,contacts:row.guardians.map((g:any)=>({...pupilContact,...g.guardian,guardianId:g.guardian.id,id:undefined,relationship:g.relationship})),version:row.version,...extra}}
async function newPupil(a:Agent,classId:string,extra:Record<string,unknown>={}){const result=await a.send('/students/directory','POST',pupilBody(classId,extra));expect(result.status,JSON.stringify(result.data)).toBe(201);return result.data}
async function pupilFile(a:Agent,rows:string[][],headers:Record<string,string>={}){const form=new FormData();form.set('file',new Blob([await xlsx.zipParts(xlsx.templateParts(rows,'pupils'))]),'pupils.xlsx');const res=await domainFixtureFetch(fixtures,base+'/api/imports/pupils',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,...headers},body:form});return {status:res.status,data:await res.json()}}
function pupilImportRow(code:string,extra:Record<number,string>={}){const row=['SyntheticPupil','Import','','o‘g‘il','15.01.2013',code,'ota','SyntheticGuardian','PrivateContact','','+998900001235','','','01.09.2026','faol','',''];for(const [i,v] of Object.entries(extra))row[Number(i)]=v;return row}
describe('managed pupils: class roster, lifecycle, privacy and Excel',()=>{
 it('accepts private pupil search bodies with scoped filters and signed CSRF and audits only viewed pupil IDs',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),row=await newPupil(a,schoolClass.id,{firstName:'PrivateSearchName',middleName:'PrivateSearchPatronymic',birthDate:'2014-03-14',status:'PROBATION'}),before=await db.auditEvent.count();
  const query={scope:'ALL',q:'PrivateSearchName PrivateSearchPatronymic',birthDate:'2014-03-14',status:'PROBATION',page:1};
  const found=await a.send('/students/directory/search','POST',query);expect(found.status).toBe(200);expect(found.data.items.map((v:any)=>v.id)).toEqual([row.id]);expect(found.data.summary).toMatchObject({total:1,active:0,trial:1,trialBoys:1,trialGirls:0});
  expect((await a.send('/students/directory/search','POST',query,{'x-csrf-token':''})).status).toBe(403);expect((await a.send('/students/directory/search','POST',query,{origin:'https://evil.invalid'})).status).toBe(403);
  const invalid=await a.send('/students/directory/search','POST',{...query,schoolId:'other'});expect(invalid.status).toBe(400);expect(JSON.stringify(invalid.data)).not.toMatch(/PrivateSearchName|PrivateSearchPatronymic|2014-03-14|SELECT|Prisma/);
  const anonymous=new Agent();await anonymous.prepare();expect((await anonymous.send('/students/directory/search','POST',query)).status).toBe(401);
  expect(await db.student.count()).toBe(1);expect(await db.auditEvent.count()).toBe(before+1);
  const view=await db.auditEvent.findFirstOrThrow({where:{action:'STUDENT_DATA_VIEWED',entityId:'/api/students/directory/search'},orderBy:{sequence:'desc'}});
  expect(view.after).toMatchObject({studentIds:[row.id],area:'students',viewerRole:'DIRECTOR'});
  expect(JSON.stringify(view.after)).not.toMatch(/PrivateSearchName|PrivateSearchPatronymic|2014-03-14/);
 });
 it('counts active and trial pupils together and separates trial genders independently of filters',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,30);
  await newPupil(a,schoolClass.id,{firstName:'ActiveBoy',gender:'MALE'});await newPupil(a,schoolClass.id,{firstName:'ActiveGirl',gender:'FEMALE'});
  await newPupil(a,schoolClass.id,{firstName:'TrialBoy',gender:'MALE',status:'PROBATION'});
  for(const firstName of ['TrialGirlOne','TrialGirlTwo'])await newPupil(a,schoolClass.id,{firstName,gender:'FEMALE',status:'PROBATION'});
  const unknown=await newPupil(a,schoolClass.id,{firstName:'LegacyTrial',status:'PROBATION'});await fixtures.student.update({where:{id:unknown.id},data:{gender:'UNKNOWN'}});
  const expected={total:6,active:2,trial:4,boys:1,girls:1,trialBoys:1,trialGirls:2,trialUnknown:1};
  for(const suffix of ['', '?scope=ALL&status=PROBATION','?q=NotFound&birthDate=2015-02-01','?classId='+schoolClass.id+'&status=ACTIVE']){
   const result=await a.send('/students/directory'+suffix);expect(result.status).toBe(200);expect(result.data.summary).toMatchObject(expected);
  }
  expect((await a.send('/students/directory?scope=ALL&status=PROBATION')).data.total).toBe(4);
 });
 it('combines pupil names, patronymic, both date formats, status and class without losing scope',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,30),second=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:schoolClass.academicYearId,code:'8A',grade:8,label:'A',capacity:30,shift:'FULL_DAY'}});
  const trial=await newPupil(a,schoolClass.id,{lastName:'SearchFamily',firstName:'SearchName',middleName:'SearchPatronymic',birthDate:'2014-03-14',status:'PROBATION'});
  const active=await newPupil(a,second.id,{lastName:'SearchFamily',firstName:'SearchName',middleName:'OtherPatronymic',birthDate:'2014-03-14'});
  for(const q of ['SearchFamily SearchName SearchPatronymic','SearchPatronymic','14.03.2014 SearchPatronymic','2014-03-14 SearchPatronymic',trial.studentNo]){
   const result=await a.send('/students/directory?q='+encodeURIComponent(q));expect(result.status).toBe(200);expect(result.data.items.map((v:any)=>v.id)).toEqual([trial.id]);
  }
  for(const date of ['14.03.2014','2014-03-14'])expect((await a.send('/students/directory?q='+date)).data.total).toBe(2);
  expect((await a.send('/students/directory?q=31.02.2014')).data.total).toBe(0);
  const filtered=await a.send('/students/directory?q=SearchName&classId='+schoolClass.id+'&status=PROBATION&birthDate=2014-03-14');expect(filtered.data.items.map((v:any)=>v.id)).toEqual([trial.id]);
  expect((await a.send('/students/directory?q=SearchName&classId='+second.id+'&status=ACTIVE')).data.items.map((v:any)=>v.id)).toEqual([active.id]);
  expect((await a.send('/students/directory?scope=ALL&status=ACTIVE&birthDate=2014-03-15')).data.total).toBe(0);
  expect((await a.send('/students/directory?scope=ALL&status=PROBATION')).data.items.map((v:any)=>v.id)).toEqual([trial.id]);
 });
 it('paginates all-class searches while retaining a full class roster and accurate trial totals',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,100),second=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:schoolClass.academicYearId,code:'8A',grade:8,label:'A',capacity:100,shift:'FULL_DAY'}});
  await seedEnrolledStudents(schoolClass,Array.from({length:52},(_,i)=>'FilterRoster_'+String(i).padStart(3,'0')));await seedEnrolledStudents(second,['FilterRoster_Second']);
  const first=await a.send('/students/directory?scope=ALL'),next=await a.send('/students/directory?scope=ALL&page=2');expect(first.data).toMatchObject({total:53,pages:2,classId:null});expect(first.data.items).toHaveLength(50);expect(next.data.items).toHaveLength(3);expect(new Set([...first.data.items,...next.data.items].map((v:any)=>v.id)).size).toBe(53);
  expect((await a.send('/students/directory?classId='+schoolClass.id)).data.items).toHaveLength(52);
  const search=await a.send('/students/directory?q=FilterRoster&classId='+schoolClass.id+'&page=2');expect(search.data).toMatchObject({total:52,pages:2});expect(search.data.items).toHaveLength(2);expect(search.data.items.every((v:any)=>v.enrollments[0].classId===schoolClass.id)).toBe(true);
 });
 it('rejects invalid pupil filters, conflicting views and out-of-year class references without exposing data',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);
  const year=await fixtures.academicYear.create({data:{schoolId:'school',name:'Out-of-year synthetic',startDate:new Date('2025-09-01'),endDate:new Date('2026-05-31')}}),foreign=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:year.id,code:'1A',grade:1,label:'A',capacity:24,shift:'FULL_DAY'}});
  for(const suffix of ['?status=UNKNOWN','?status=WITHDRAWN','?view=WITHDRAWN&status=ACTIVE','?view=LEGACY&status=PROBATION','?scope=OTHER','?scope=ALL&classId='+schoolClass.id,'?birthDate=2014-02-31','?birthDate=14.03.2014','?scope=ALL&schoolId=filter_other','?q='+ 'x'.repeat(101),...['CURRENT','WITHDRAWN','LEGACY'].map(view=>'?view='+view+'&classId='+foreign.id)]){
   const result=await a.send('/students/directory'+suffix);expect(result.status,suffix).toBe(400);expect(JSON.stringify(result.data)).not.toMatch(/Out-of-year synthetic|passwordHash|SELECT|Prisma/);
  }
 });
 it('counts withdrawn pupils and genders independently of active pupils, search and pagination',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);await newPupil(a,schoolClass.id);
  await fixtures.student.createMany({data:Array.from({length:52},(_,i)=>({schoolId:'school',lastName:'WithdrawnSynthetic',firstName:'Pupil_'+String(i).padStart(2,'0'),gender:i<28?'MALE':i<48?'FEMALE':'UNKNOWN',status:'WITHDRAWN',departureDate:new Date('2026-10-01')}))});
  const current=await a.send('/students/directory');expect(current.data.summary).toMatchObject({active:1,withdrawn:0,boys:1,girls:0,unknown:0});
  for(const suffix of ['', '&page=2','&q=Pupil_00']){const result=await a.send('/students/directory?view=WITHDRAWN'+suffix);expect(result.status).toBe(200);expect(result.data.summary).toMatchObject({active:0,trial:0,withdrawn:52,boys:28,girls:20,unknown:4})}
  expect((await a.send('/students/directory?view=WITHDRAWN&page=2')).data.items).toHaveLength(2);
 });
 it('requires director, school scope and signed CSRF on the whole managed surface',async()=>{
  const anonymous=new Agent();await anonymous.prepare();const id=randomUUID(),reads=['/students/directory','/students/directory?scope=ALL&status=PROBATION&birthDate=2013-01-15&q=Synthetic','/students/directory/contacts?phone=%2B998900001234','/imports/pupils/current','/imports/pupils/template','/imports/pupils/'+id,'/imports/pupils/'+id+'/errors'];for(const path of reads)expect((await anonymous.send(path)).status).toBe(401);
  for(const role of ['TEACHER','ASSISTANT','ACCOUNTANT','PARENT','STUDENT']){const other=await otherRole(role);for(const path of reads)expect((await other.send(path)).status).toBe(403);for(const [path,method] of [['/students/directory/search','POST'],['/students/directory','POST'],['/students/directory/'+id,'PATCH'],['/students/directory/'+id,'DELETE'],['/students/directory/'+id+'/return','POST'],['/students/directory/export','POST'],['/imports/pupils/'+id+'/confirm','POST'],['/imports/pupils/'+id+'/cancel','POST']])expect((await other.send(path,method,{})).status).toBe(403)}
  const {a}=await enrolled();for(const path of ['/students/directory','/students/directory/export']){expect((await a.send(path,'POST',{}, {'x-csrf-token':''})).status).toBe(403);expect((await a.send(path,'POST',{}, {origin:'https://evil.invalid'})).status).toBe(403)}
  expect((await a.send('/students/directory?classId='+id)).status).toBe(400);
 });
 it('shows a whole class in numeric class order, counts trials as seats, and keeps contacts out of audit',async()=>{
  expect(pupilDirectoryMigrationPreserved).toBe(true);
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,100,'2A');await fixtures.schoolClass.update({where:{id:schoolClass.id},data:{grade:2,label:'A'}});
  for(const grade of [11,1,10])expect((await a.send('/academic/classes','POST',{...classFields,code:grade+'A',grade,label:'A',academicYearId:year.id})).status).toBe(201);
  await seedEnrolledStudents(schoolClass,Array.from({length:30},(_,i)=>'Roster_'+i));const trial=await newPupil(a,schoolClass.id,{status:'PROBATION',firstName:'Trial'});expect(trial.studentNo).toBe('stud0031');
  const roster=await a.send('/students/directory?classId='+schoolClass.id);expect(roster.status).toBe(200);expect(roster.data.items).toHaveLength(31);expect(roster.data.classes.map((c:any)=>c.code)).toEqual(['1A','2A','10A','11A']);expect(roster.data.summary).toMatchObject({active:30,trial:1});expect(roster.data.classes.find((c:any)=>c.id===schoolClass.id).students).toBe(31);
  const search=await a.send('/students/directory?q='+encodeURIComponent(pupilContact.phone));expect(search.data.total).toBe(1);expect(search.data.items[0].id).toBe(trial.id);expect(JSON.stringify(roster.data)).not.toMatch(/passwordHash|userId|encryptedPreview/);
  const events=await db.auditEvent.findMany({where:{entityId:trial.id}});expect(JSON.stringify(events,(_,v)=>typeof v==='bigint'?v.toString():v)).not.toContain(pupilContact.phone);expect(JSON.stringify(events,(_,v)=>typeof v==='bigint'?v.toString():v)).not.toContain(pupilContact.lastName);
 });
 it('rejects protected fields, inactive or foreign classes and invalid contacts atomically',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,1);for(const extra of [{studentNo:'stud9999'},{userId:teacherId},{schoolId:'foreign'},{role:'DIRECTOR'},{classId:randomUUID()},{gender:'UNKNOWN'},{contacts:[]},{contacts:[{...pupilContact,financialAccess:true}]},{contacts:[{...pupilContact,telegram:'https://evil.invalid/x'}]},{status:'WITHDRAWN',departureDate:null}]){expect((await a.send('/students/directory','POST',pupilBody(schoolClass.id,extra))).status).toBe(400);expect(await db.student.count()).toBe(0)}
  const trial=await newPupil(a,schoolClass.id,{status:'PROBATION'});expect((await a.send('/students/directory','POST',pupilBody(schoolClass.id,{firstName:'NoSeat'}))).status).toBe(409);expect(await db.student.count()).toBe(1);expect(trial.status).toBe('PROBATION');
 });
 it('withdraws and returns with the same code/history, revokes sessions and preserves administrator blocks',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);let row=await newPupil(a,schoolClass.id);const studentId=randomUUID();await migration.query('INSERT INTO "User"(id,"schoolId",login,name,role,"passwordHash") SELECT $1,\'school\',$2,\'Synthetic student\',\'STUDENT\',"passwordHash" FROM "User" WHERE id=$3',[studentId,'pupil_'+studentId,directorId]);await fixtures.student.update({where:{id:row.id},data:{userId:studentId}});
  const raw=token();await db.session.create({data:{userId:studentId,securityVersion:0,tokenHash:digest(raw),expiresAt:new Date(Date.now()+3600000)}});const learner=new Agent();await learner.prepare();learner.cookies.set('maktab_session',raw);expect((await learner.send('/auth/me')).status).toBe(200);
  const withdrawn=await a.send('/students/directory/'+row.id,'PATCH',pupilEdit(row,{status:'WITHDRAWN',departureDate:'2026-10-01',departureNote:'Synthetic destination'}));expect(withdrawn.status,JSON.stringify(withdrawn.data)).toBe(200);row=withdrawn.data;expect(row.departureNote).toBe('Synthetic destination');expect(await db.session.count({where:{userId:studentId}})).toBe(0);expect((await learner.send('/auth/me')).status).toBe(401);expect((await a.send('/students/directory?classId='+schoolClass.id)).data.items).toHaveLength(0);expect((await a.send('/students/directory?view=WITHDRAWN')).data.items[0].id).toBe(row.id);expect((await db.classEnrollment.findFirst({where:{studentId:row.id}})).endDate.toISOString().slice(0,10)).toBe('2026-10-01');
  await fixtures.user.update({where:{id:studentId},data:{active:false}});const returned=await a.send('/students/directory/'+row.id+'/return','POST',{version:row.version,classId:schoolClass.id,date:'2026-10-24'});expect(returned.status,JSON.stringify(returned.data)).toBe(201);expect(returned.data.studentNo).toBe(row.studentNo);expect(returned.data.status).toBe('ACTIVE');expect(await db.classEnrollment.count({where:{studentId:row.id}})).toBe(2);expect((await db.user.findUnique({where:{id:studentId}})).active).toBe(false);expect((await a.send('/students/directory/'+row.id+'/return','POST',{version:row.version,classId:schoolClass.id,date:'2026-10-24'})).status).toBe(409);
 });
 it('deletes only unused trial cards with confirmation and audit; keeps data when audit fails',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);const active=await newPupil(a,schoolClass.id),trial=await newPupil(a,schoolClass.id,{firstName:'Mistaken',status:'PROBATION'});const body={version:trial.version,confirmation:trial.studentNo.toUpperCase(),reason:'Synthetic mistake correction'};
  expect((await a.send('/students/directory/'+active.id,'DELETE',{...body,version:active.version,confirmation:active.studentNo.toUpperCase()})).status).toBe(409);expect((await a.send('/students/directory/'+trial.id,'DELETE',{...body,confirmation:'WRONG'})).status).toBe(400);
  await migration.query(`CREATE FUNCTION fail_pupil_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='STUDENT_DELETED' THEN RAISE EXCEPTION 'Synthetic failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_pupil_audit BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION fail_pupil_audit()`);
  try{expect((await a.send('/students/directory/'+trial.id,'DELETE',body)).status).toBe(500);expect(await db.student.count({where:{id:trial.id}})).toBe(1);expect(await db.classEnrollment.count({where:{studentId:trial.id}})).toBe(1)}finally{await migration.query('DROP TRIGGER fail_pupil_audit ON "AuditEvent"; DROP FUNCTION fail_pupil_audit()')}
  const session=await db.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session'))}});await expect(db.$queryRaw`SELECT student_delete_unused(${directorId}::uuid,${session.id}::uuid,${trial.id}::uuid,${trial.version}::int)`).rejects.toBeDefined();expect(await db.student.count({where:{id:trial.id}})).toBe(1);
  expect((await a.send('/students/directory/'+trial.id,'DELETE',body)).status).toBe(200);expect(await db.student.count({where:{id:trial.id}})).toBe(0);expect(await db.auditEvent.count({where:{entityId:trial.id,action:'STUDENT_DELETED'}})).toBe(1);await expect(db.student.delete({where:{id:active.id}})).rejects.toBeDefined();
 });
 it('imports NEW/EXISTS/ERROR separately, encrypts preview, skips existing cards and prevents replay',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);const existing=await newPupil(a,schoolClass.id,{firstName:'Import',contacts:[{...pupilContact,phone:'+998900001235'}]});const result=await pupilFile(a,[pupilImportRow(schoolClass.code),pupilImportRow(schoolClass.code,{1:'Fresh',4:'15.01.1998',14:'sinovda'}),pupilImportRow(schoolClass.code,{1:'Bad',10:'123'})]);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data).toMatchObject({fresh:1,existing:1,errors:1});const job=result.data.id;
  expect((await db.teacherImport.findUnique({where:{id:job}})).encryptedPreview).not.toContain('SyntheticPupil');const preview=(await a.send('/imports/pupils/'+job)).data;expect(preview.rows.map((r:any)=>r.result)).toEqual(['EXISTS','NEW','ERROR']);const before=await db.student.findUnique({where:{id:existing.id}});
  const saved=await a.send('/imports/pupils/'+job+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(1);expect(await db.student.count()).toBe(2);expect(await db.student.findUnique({where:{id:existing.id}})).toEqual(before);expect((await db.student.findFirst({where:{firstName:'Fresh'}})).status).toBe('PROBATION');expect((await db.student.findFirst({where:{firstName:'Fresh'}})).birthDate.toISOString().slice(0,10)).toBe('1998-01-15');expect((await a.send('/imports/pupils/'+job+'/confirm','POST',{version:1})).data.accepted).toBe(1);expect(await db.student.count()).toBe(2);expect((await db.teacherImport.findUnique({where:{id:job}})).encryptedPreview).toBeNull();
 });
 it('binds previews to session, rejects stale capacity and invalid files, never exposes private rows cross-school',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,1);const uploaded=await pupilFile(a,[pupilImportRow(schoolClass.code)]);expect(uploaded.status).toBe(201);const job=uploaded.data.id;
  const raw=token(),director=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:director.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const second=new Agent();await second.prepare();second.cookies.set('maktab_session',raw);expect((await second.send('/imports/pupils/'+job)).status).toBe(404);expect((await second.send('/imports/pupils/'+job+'/confirm','POST',{version:1})).status).toBe(404);
  await newPupil(a,schoolClass.id);expect((await a.send('/imports/pupils/'+job+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.student.count()).toBe(1);
  expect((await a.send('/students/directory/export','POST',{format:'XLSX',scope:'CLASSES',classIds:[randomUUID()],includeGuardians:true,includeWithdrawn:true})).status).toBe(400);
  const bytes=await xlsx.zipParts(xlsx.templateParts([pupilImportRow(schoolClass.code)],'pupils'));const malformed=Buffer.from('not-an-excel');for(const [data,name] of [[bytes,'pupils.csv'],[malformed,'pupils.xlsx']] as const){const form=new FormData();form.set('file',new Blob([data]),name);const res=await domainFixtureFetch(fixtures,base+'/api/imports/pupils',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf},body:form});expect(res.status).toBe(400)}
 });
 it('exports only selected classes and opted-in contacts, neutralizes CSV formulas and requires audited exports',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);await newPupil(a,schoolClass.id,{firstName:'=FORMULA()'});const body={format:'CSV',scope:'CLASSES',classIds:[schoolClass.id],includeGuardians:false,includeWithdrawn:false};
  const headers={cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf,'content-type':'application/json'};
  const res=await domainFixtureFetch(fixtures,base+'/api/students/directory/export',{method:'POST',headers,body:JSON.stringify(body)});expect(res.status).toBe(201);expect(res.headers.get('cache-control')).toBe('no-store');const text=await res.text();expect(text).toContain("'=FORMULA()");expect(text).not.toContain(pupilContact.phone);expect(text).not.toContain(pupilContact.firstName);expect(text).not.toContain('password');expect(await db.auditEvent.count({where:{action:'STUDENT_EXPORT_PREPARED',entityId:'students'}})).toBeGreaterThan(0);
 });
});

describe('managed pupil safeguards and private photos',()=>{
 it('isolates an import-job rejection using boolean checks without leaking identities or changing the preview',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  const {diagnose}=require('../scripts/diagnose-pupil-import.cjs');
  const original=(await migration.query("SELECT pg_get_functiondef('import_pupil_directory(uuid,uuid,uuid,jsonb)'::regprocedure) definition")).rows[0].definition;
  // Reproduce a local stored-function mismatch while retaining all real guards.
  await migration.query(original.replace("j.\"templateVersion\"<>'maktabcrm:pupils:v1'","j.\"templateVersion\"<>'maktabcrm:wrong:v1'"));
  try{const result=await diagnose({jobId:job.id});expect(result).toEqual({result:'FAILED',phase:'SAVE',clientCode:'P2010',sqlState:'P0001',rule:'IMPORT_JOB',jobChecks:{found:true,schoolMatches:true,actorSchoolMatches:true,actorMatches:true,sessionMatches:true,ready:true,templateMatches:true,notExpired:true,hasPreview:true,publicFunction:true,functionMatches:false},clocksAligned:true,rolledBack:true});expect(JSON.stringify(result)).not.toMatch(/SyntheticPupil|998900001235|SELECT|Prisma/);expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY')}finally{await migration.query(original)}
  expect(await diagnose({jobId:job.id})).toEqual({result:'CONFIRMATION_VALID',clocksAligned:true,rolledBack:true});
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);
 });
 it('distinguishes missing, completed and all-existing diagnostic previews using only status and counts',async()=>{
  const {diagnose}=require('../scripts/diagnose-pupil-import.cjs');expect(await diagnose()).toEqual({result:'NO_ACTIVE_PREVIEW',previewState:'MISSING',clocksAligned:true});
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).status).toBe(201);
  expect(await diagnose()).toEqual({result:'NO_ACTIVE_PREVIEW',previewState:'COMPLETED',total:1,errors:0,accepted:1,expired:false,clocksAligned:true});
  const repeat=await pupilFile(a,[pupilImportRow(schoolClass.code)]);expect(repeat.data).toMatchObject({fresh:0,existing:1});
  expect(await diagnose()).toEqual({result:'NO_ACTIVE_PREVIEW',previewState:'INVALID',total:1,errors:0,accepted:0,expired:false,clocksAligned:true});
 });
 it('diagnoses a valid pupil confirmation with forced rollback, retaining preview, counter and audit',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  const {diagnose}=require('../scripts/diagnose-pupil-import.cjs');
  expect(await diagnose({jobId:job.id})).toEqual({result:'CONFIRMATION_VALID',clocksAligned:true,rolledBack:true});
  expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect(await db.auditEvent.count({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:job.id}})).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY');
  const saved=await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1});expect(saved.status).toBe(201);expect((await db.student.findFirst()).studentNo).toBe('stud0001');
 });
 it('reports the actual pupil database constraint without exposing rejected data and rolls all writes back',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code,{1:'PrivateDiagnosticPupil',10:'+998900005555'})])).data;
  const {diagnose}=require('../scripts/diagnose-pupil-import.cjs');
  const original=(await migration.query(`SELECT pg_get_constraintdef(oid) definition FROM pg_constraint WHERE conrelid='"Student"'::regclass AND conname='Student_fields'`)).rows[0].definition;
  await migration.query('ALTER TABLE "Student" DROP CONSTRAINT "Student_fields"; ALTER TABLE "Student" ADD CONSTRAINT "Student_fields" CHECK (false) NOT VALID');
  try{const result=await diagnose({jobId:job.id});expect(result).toEqual({result:'FAILED',phase:'SAVE',clientCode:'P2010',sqlState:'23514',rule:'STUDENT_FIELDS',clocksAligned:true,rolledBack:true});expect(JSON.stringify(result)).not.toMatch(/PrivateDiagnostic|998900005555|SELECT|INSERT|Prisma/);expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY')}finally{await migration.query('ALTER TABLE "Student" DROP CONSTRAINT "Student_fields"; ALTER TABLE "Student" ADD CONSTRAINT "Student_fields" '+original)}
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).status).toBe(201);
 });
 it('forces deferred pupil checks before diagnostic rollback and retains the job, counter and mandatory audit',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  const {diagnose}=require('../scripts/diagnose-pupil-import.cjs');
  await migration.query(`CREATE FUNCTION diagnostic_deferred_rule() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Enrollment dates invalid'; END $$; CREATE CONSTRAINT TRIGGER diagnostic_deferred_rule AFTER INSERT ON "Student" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION diagnostic_deferred_rule()`);
  try{expect(await diagnose({jobId:job.id})).toEqual({result:'FAILED',phase:'DEFERRED_CHECKS',clientCode:'P2010',sqlState:'P0001',rule:'ENROLLMENT_DATES',clocksAligned:true,rolledBack:true});expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect(await db.auditEvent.count({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:job.id}})).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY')}finally{await migration.query('DROP TRIGGER diagnostic_deferred_rule ON "Student"; DROP FUNCTION diagnostic_deferred_rule()')}
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).status).toBe(201);expect((await db.student.findFirst()).studentNo).toBe('stud0001');
 });
 it('lets the protected database allocator assign imported numbers without sending explicit identities',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,30),manual=await newPupil(a,schoolClass.id,{firstName:'BeforeProtectedImport'}),job=(await pupilFile(a,Array.from({length:25},(_,i)=>pupilImportRow(schoolClass.code,{1:'AutoNumber_'+i})))).data;
  // This guard observes inputs before the normal number allocator runs. It
  // reproduces the owner-dependent rejection without weakening the real guard.
  await migration.query(`CREATE FUNCTION block_supplied_pupil_number() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."importId" IS NOT NULL AND NEW."studentNo" IS NOT NULL THEN RAISE EXCEPTION 'Student number is server assigned'; END IF; RETURN NEW; END $$; CREATE TRIGGER a_pupil_number_input BEFORE INSERT ON "Student" FOR EACH ROW EXECUTE FUNCTION block_supplied_pupil_number()`);
  try{const saved=await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(25);expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(25);const rows=await db.student.findMany({orderBy:{studentNo:'asc'}});expect(rows).toHaveLength(26);expect(rows[0].id).toBe(manual.id);expect(rows.map((r:any)=>r.studentNo)).toEqual(Array.from({length:26},(_,i)=>'stud'+String(i+1).padStart(4,'0')));expect(await db.auditEvent.count({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:job.id}})).toBe(1)}finally{await migration.query('DROP TRIGGER a_pupil_number_input ON "Student"; DROP FUNCTION block_supplied_pupil_number()')}
 });
 it('reports a missing pupil import migration safely and retries the same preview after repair',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  await migration.query('ALTER FUNCTION import_pupil_directory(uuid,uuid,uuid,jsonb) RENAME TO hidden_pupil_import');
  try{const result=await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1});expect(result.status).toBe(503);expect(result.data.code).toBe('PUPIL_IMPORT_SCHEMA');expect(JSON.stringify(result.data)).not.toMatch(/SELECT|42883|SyntheticPupil|import_pupil_directory|Prisma/);expect(await db.student.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY')}finally{await migration.query('ALTER FUNCTION hidden_pupil_import(uuid,uuid,uuid,jsonb) RENAME TO import_pupil_directory')}
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);
 });
 it('imports 800 new pupils from a mixed 804-row file across forty classes without changing existing pupils',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,24,'1-A');await fixtures.schoolClass.update({where:{id:schoolClass.id},data:{grade:1}});const classes=[schoolClass];
  for(let i=1;i<40;i++)classes.push(await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:schoolClass.academicYearId,code:Math.floor(i/4)+1+String.fromCharCode(65+i%4),grade:Math.floor(i/4)+1,label:String.fromCharCode(65+i%4),capacity:24,shift:'FULL_DAY'}}));
  const before=await newPupil(a,schoolClass.id,{firstName:'ExistingBeforeLargeImport'}),rows=Array.from({length:804},(_,i)=>pupilImportRow(classes[i%40].code,{1:'Large_'+String(i).padStart(4,'0'),3:i%2?'qiz':'o‘g‘il',10:'+99890'+String(1000000+i),11:i%3?'':'https://t.me/synthetic_parent',13:'',14:i<4?'invalid':i%7?'faol':'sinovda'}));
  const upload=await pupilFile(a,rows);expect(upload.status,JSON.stringify(upload.data)).toBe(201);expect(upload.data).toMatchObject({fresh:800,errors:4,existing:0});
  const saved=await a.send('/imports/pupils/'+upload.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(800);expect(await db.student.count()).toBe(801);expect((await db.student.findUnique({where:{id:before.id}})).version).toBe(before.version);
  const repeat=await pupilFile(a,rows);expect(repeat.status).toBe(201);expect(repeat.data).toMatchObject({fresh:0,existing:800,errors:4});expect(await db.student.count()).toBe(801);
 });
 it('rolls a timed-out pupil import back and permits a safe idempotent retry without exposing errors',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  const service=app.get(require('../apps/api/dist/pupil-import.js').PupilImportService),original=service.createBatch.bind(service);
  vi.spyOn(service,'createBatch').mockImplementationOnce(async(...args:any[])=>{await original(...args);throw new (require('@prisma/client').Prisma.PrismaClientKnownRequestError)('PRIVATE_SQL_AND_PERSONAL_DATA',{code:'P2028',clientVersion:'7.10.0'})});
  try{const result=await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1});expect(result.status).toBe(503);expect(result.data.message).toContain('vaqti tugadi');expect(JSON.stringify(result.data)).not.toMatch(/PRIVATE|P2028|Prisma|SQL/);expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY')}finally{vi.restoreAllMocks()}
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(1);expect(await db.student.count()).toBe(1);
 });
 it('reuses a guardian explicitly for siblings, supports two contacts and never transfers access rights',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),parentAccounts=await db.user.count({where:{role:'PARENT'}});const first=await newPupil(a,schoolClass.id),g=first.guardians[0].guardian,contact={...pupilContact,...g,id:undefined,guardianId:g.id};
  const second=await newPupil(a,schoolClass.id,{firstName:'Sibling',contacts:[contact,{...pupilContact,phone:'+998900001236',relationship:'MOTHER'}]});expect(second.guardians).toHaveLength(2);expect(await db.guardian.count()).toBe(2);expect(await db.studentGuardian.count({where:{guardianId:g.id}})).toBe(2);expect(await db.studentGuardian.count({where:{OR:[{financialAccess:true},{notifications:true}]}})).toBe(0);expect(await db.user.count({where:{role:'PARENT'}})).toBe(parentAccounts);
  const changed=await a.send('/students/directory/'+second.id,'PATCH',pupilEdit(second,{firstName:'SiblingChanged'}));expect(changed.status,JSON.stringify(changed.data)).toBe(200);
  expect((await exportStudents(a)).status).toBe(201);await fixtures.guardian.update({where:{id:g.id},data:{version:{increment:1}}});expect((await a.send('/students/directory/'+first.id,'PATCH',pupilEdit(first))).status).toBe(409);expect((await db.student.findUnique({where:{id:first.id}})).version).toBe(first.version);
 });
 it('preserves a historical uppercase STUD identity separately from the new lowercase stud prefix in CONTACTS imports',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a),legacy=await legacyStudent('STUD0001');await admitStudent(a,legacy,schoolClass);const modern=await newPupil(a,schoolClass.id);expect(modern.studentNo).toBe('stud0001');
  const input=[['STUD0001',...contactStudentRow.slice(1)]],bytes=await xlsx.zipParts(xlsx.templateParts(input,'students')),job=await sendStudentFile(a,bytes,year.id,'legacy-contacts.xlsx',{},'CONTACTS');expect(job.data.status,JSON.stringify(job.data)).toBe('READY');expect((await a.send('/imports/students/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(201);
  expect((await db.student.findUnique({where:{id:legacy.id}})).studentNo).toBe('STUD0001');expect((await db.student.findUnique({where:{id:modern.id}})).studentNo).toBe('stud0001');expect((await db.studentGuardian.findFirst({where:{studentId:legacy.id},include:{guardian:true}})).guardian.phone).toBe(guardianBody.phone);expect((await db.studentGuardian.findFirst({where:{studentId:modern.id},include:{guardian:true}})).guardian.phone).toBe(pupilContact.phone);
 });
 it('rechecks pupil withdrawal between password proof and session issuance',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),p=await newPupil(a,schoolClass.id),id=randomUUID();
  await migration.query('INSERT INTO "User"(id,"schoolId",login,name,role,"passwordHash") SELECT $1,\'school\',$2,\'Synthetic student\',\'STUDENT\',"passwordHash" FROM "User" WHERE id=$3',[id,'pupil_race_'+id,directorId]);await fixtures.student.update({where:{id:p.id},data:{userId:id}});
  const runtime=app.get(require('../apps/api/dist/database').Database),count=runtime.student.count.bind(runtime.student);
  vi.spyOn(runtime.student,'count').mockImplementationOnce(async(args:any)=>{const value=await count(args);await fixtures.student.update({where:{id:p.id},data:{status:'WITHDRAWN'}});return value});
  try{const learner=new Agent();await learner.prepare();const result=await learner.send('/auth/login','POST',{login:'pupil_race_'+id,password});expect(result.status).toBe(401);expect(await db.challenge.count({where:{userId:id}})).toBe(0);expect(await db.session.count({where:{userId:id}})).toBe(0);expect(await db.auditEvent.count({where:{entityId:id,action:'LOGIN_DENIED'}})).toBe(1)}finally{vi.restoreAllMocks()}
 });
 it('isolates actual foreign class, pupil, guardian and photo IDs beyond the singleton deployment constraint',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),sid='synthetic-pupil-school';await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{await fixtures.school.create({data:{id:sid}});const year=await fixtures.academicYear.create({data:{schoolId:sid,name:'Private foreign year',status:'ACTIVE',startDate:new Date('2026-09-01'),endDate:new Date('2027-05-31')}}),c=await fixtures.schoolClass.create({data:{schoolId:sid,academicYearId:year.id,code:'PRIVATE_FOREIGN',grade:1,label:'A',capacity:24,shift:'FULL_DAY'}}),p=await fixtures.student.create({data:{schoolId:sid,firstName:'PrivateForeignPupil',lastName:'Synthetic'}});await fixtures.guardian.create({data:{schoolId:sid,firstName:'PrivateForeignGuardian',lastName:'Synthetic',phone:pupilContact.phone}});
   expect((await a.send('/students/directory?classId='+c.id)).status).toBe(400);const roster=await a.send('/students/directory?q=PrivateForeign');expect(roster.data.items).toEqual([]);expect((await a.send('/students/directory/contacts?phone='+encodeURIComponent(pupilContact.phone))).data.items).toEqual([]);expect((await a.send('/students/directory','POST',pupilBody(c.id))).status).toBe(400);expect((await a.send('/students/directory/'+p.id,'PATCH',{...pupilBody(schoolClass.id),version:0})).status).toBe(404);expect((await a.send('/students/directory/'+p.id+'/return','POST',{version:0,classId:schoolClass.id,date:'2026-10-24'})).status).toBe(404);expect((await a.send('/students/directory/'+p.id+'/photo')).status).toBe(404);expect((await a.send('/students/directory/export','POST',{scope:'CLASSES',classIds:[c.id],format:'XLSX',includeGuardians:true,includeWithdrawn:true})).status).toBe(400);
   expect((await a.send('/student-logins/classes/'+c.id+'/roster')).status).toBe(404);
   expect((await a.send('/student-logins?pupil='+p.id)).data.items).toEqual([]);
   expect((await a.send('/student-logins/pupils/'+p.id+'/reset','POST',{version:0,reason:'Synthetic foreign account',requestKey:randomUUID()})).status).toBe(404);
  }finally{for(const table of ['Student','Guardian','SchoolClass','AcademicYear','StudentNumberCounter','GuardianNumberCounter','School'])await migration.query('DELETE FROM "'+table+'" WHERE "'+(table==='School'?'id':'schoolId')+'"=$1',[sid]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK (id='school')`)}
 });
 it('stores only a normalized private PNG and checks photo roles, stale versions, file content and CSRF',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),row=await newPupil(a,schoolClass.id),sharp=require('sharp'),bytes=await sharp({create:{width:32,height:32,channels:4,background:'#123456'}}).png().toBuffer();
  async function send(actor:Agent,data:Buffer,name='synthetic.png',version=row.version,extra:Record<string,string>={}){const form=new FormData();form.set('file',new Blob([data]),name);const res=await domainFixtureFetch(fixtures,base+'/api/students/directory/'+row.id+'/photo?version='+version,{method:'POST',headers:{cookie:[...actor.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':actor.csrf,...extra},body:form});return {status:res.status,data:await res.json()}}
  const anonymous=new Agent();await anonymous.prepare();expect((await anonymous.send('/students/directory/'+row.id+'/photo')).status).toBe(401);const teacher=await otherRole('TEACHER');expect((await teacher.send('/students/directory/'+row.id+'/photo')).status).toBe(403);expect((await send(teacher,bytes)).status).toBe(403);expect((await send(a,bytes,'synthetic.png',row.version,{'x-csrf-token':''})).status).toBe(403);
  expect((await send(a,Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).status).toBe(400);expect((await send(a,Buffer.alloc(1048577)) ).status).toBe(413);const result=await send(a,bytes);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.photoVersion).toBe(1);expect((await send(a,bytes)).status).toBe(409);
  const res=await domainFixtureFetch(fixtures,base+'/api/students/directory/'+row.id+'/photo',{headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; ')}});expect(res.status).toBe(200);expect(res.headers.get('cache-control')).toBe('no-store');expect(res.headers.get('x-content-type-options')).toBe('nosniff');const photo=Buffer.from(await res.arrayBuffer()),metadata=await sharp(photo).metadata();expect(metadata).toMatchObject({format:'png',width:384,height:384});expect(metadata.exif).toBeUndefined();expect(JSON.stringify((await a.send('/students/directory')).data)).not.toContain('photoBytes');
  expect((await a.send('/students/directory/'+row.id+'/photo','DELETE',{version:result.data.version})).status).toBe(200);expect((await a.send('/students/directory/'+row.id+'/photo')).status).toBe(404);
 });
 it('rolls partial import back on mandatory audit failure and preserves the automatic counter',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code)])).data;
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_pupil_import_audit CHECK (action<>\'PUPIL_IMPORT_COMPLETED\') NOT VALID');try{expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.student.count()).toBe(0);expect(await db.guardian.count()).toBe(0);expect((await db.teacherImport.findUnique({where:{id:job.id}})).status).toBe('READY')}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_pupil_import_audit')}
  expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).status).toBe(201);expect((await db.student.findFirst()).studentNo).toBe('stud0001');
 });
 it('imports 496 valid pupils across 22 classes while skipping four invalid rows',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,24,'1-A');await fixtures.schoolClass.update({where:{id:schoolClass.id},data:{grade:1}});const classes=[schoolClass];
  for(let i=1;i<22;i++)classes.push(await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:schoolClass.academicYearId,code:Math.floor(i/2)+1+(i%2?'B':'A'),grade:Math.floor(i/2)+1,label:i%2?'B':'A',capacity:24,shift:'FULL_DAY'}}));
  await newPupil(a,schoolClass.id,{firstName:'ManualBeforeImport'});
  const rows=Array.from({length:500},(_,i)=>pupilImportRow(classes[i%22].code,{1:'Mixed_'+String(i).padStart(4,'0'),10:'+99890'+String(1000000+i),13:'',14:i<4?'invalid':i%7===0?'sinovda':'faol'}));
  const uploaded=await pupilFile(a,rows);expect(uploaded.status,JSON.stringify(uploaded.data)).toBe(201);expect(uploaded.data).toMatchObject({fresh:496,errors:4});
  const saved=await a.send('/imports/pupils/'+uploaded.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(496);expect(await db.student.count()).toBe(497);expect(await db.classEnrollment.count()).toBe(497);
  expect((await a.send('/imports/pupils/'+uploaded.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(496);expect(await db.student.count()).toBe(497);
 });
 it('commits a bounded pupil import when storage exceeds the ordinary write deadline',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a),job=(await pupilFile(a,[pupilImportRow(schoolClass.code,{1:'SlowStorageSynthetic'})])).data;
  // A real slow database write reproduces the former 10-second transaction
  // expiry without extending the test runner or bypassing any database guard.
  await migration.query(`CREATE FUNCTION pupil_slow_storage() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."firstName"='SlowStorageSynthetic' THEN PERFORM pg_sleep(10.1); END IF; RETURN NEW; END $$; CREATE TRIGGER pupil_slow_storage BEFORE INSERT ON "Student" FOR EACH ROW EXECUTE FUNCTION pupil_slow_storage()`);
  try{const saved=await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(1);expect(await db.student.count()).toBe(1);expect(await db.auditEvent.count({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:job.id}})).toBe(1)}finally{await migration.query('DROP TRIGGER pupil_slow_storage ON "Student"; DROP FUNCTION pupil_slow_storage()')}
 });
 it('imports 1000 pupils atomically, previews page 40 and rejects a 1001-row workbook',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a,500),second=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:schoolClass.academicYearId,code:'8A',grade:8,label:'A',capacity:500,shift:'FULL_DAY'}}),rows=Array.from({length:1000},(_,i)=>pupilImportRow(i<500?schoolClass.code:second.code,{1:'Bulk_'+String(i).padStart(4,'0')}));
  expect((await pupilFile(a,[...rows,pupilImportRow(schoolClass.code,{1:'Overflow'})])).status).toBe(400);expect(await db.teacherImport.count()).toBe(0);
  const upload=await pupilFile(a,rows);expect(upload.status,JSON.stringify(upload.data)).toBe(201);expect(upload.data.fresh).toBe(1000);
  const last=await a.send('/imports/pupils/'+upload.data.id+'?page=40');expect(last.status).toBe(200);expect(last.data.rows).toHaveLength(25);expect(last.data.rows[24].firstName).toBe('Bulk_0999');expect((await a.send('/imports/pupils/'+upload.data.id+'?page=41')).status).toBe(400);
  const result=await a.send('/imports/pupils/'+upload.data.id+'/confirm','POST',{version:1});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.accepted).toBe(1000);expect(await db.student.count()).toBe(1000);expect(await db.classEnrollment.count()).toBe(1000);expect(await db.studentGuardian.count()).toBe(1000);expect((await a.send('/students/directory?classId='+schoolClass.id)).data.items).toHaveLength(500);
  expect((await a.send('/imports/pupils/'+upload.data.id+'/confirm','POST',{version:1})).data.accepted).toBe(1000);expect(await db.student.count()).toBe(1000);
 });
});

describe('class group workspace: atomic division, capacity history and privacy',()=>{
 async function fixture(n=22,capacity=24){const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,capacity,'3-B'),subject=(await a.send('/academic/subjects','POST',{code:'CG_ENGLISH',name:'Synthetic English'})).data;expect((await a.send('/class-groups/subjects/'+subject.id,'PATCH',{version:subject.version,splitGroups:true})).status).toBe(200);const pupils=await seedEnrolledStudents(schoolClass,Array.from({length:n},(_,i)=>'Pupil_'+String(i).padStart(3,'0')));return {a,year,schoolClass,subject,pupils}}
 const body=(f:any,extra={})=>({yearId:f.year.id,classIds:[f.schoolClass.id],subjectIds:[f.subject.id],count:2,method:'ALPHABETICAL',...extra});
 const current=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 async function create(f:any,extra={}){const p=await f.a.send('/class-groups/bulk/preview','POST',body(f,extra));expect(p.status,JSON.stringify(p.data)).toBe(201);const r=await f.a.send('/class-groups/confirm','POST',{token:p.data.token});expect(r.status,JSON.stringify(r.data)).toBe(201);const meta=(await f.a.send('/class-groups/years/'+f.year.id)).data;return {preview:p.data,schemeId:meta.cells.find((c:any)=>c.classId===f.schoolClass.id&&c.subjectId===f.subject.id).schemeId}}
 async function apply(a:Agent,id:string,fields:Record<string,unknown>){const p=await a.send('/class-groups/schemes/'+id+'/preview','POST',{kind:'REDISTRIBUTE',method:'ALPHABETICAL',date:current(),keepManual:false,...fields});expect(p.status,JSON.stringify(p.data)).toBe(201);const saved=await a.send('/class-groups/confirm','POST',{token:p.data.token});expect(saved.status,JSON.stringify(saved.data)).toBe(201);return p.data}
 it('creates optional-teacher groups and all pupils atomically, balances class capacity, and rejects replay or stale changes safely',async()=>{
  const f=await fixture(),p=await f.a.send('/class-groups/bulk/preview','POST',body(f));expect(p.status,JSON.stringify(p.data)).toBe(201);expect(p.data).toMatchObject({schemes:1,groups:2,pupils:22});expect(p.data.scopes[0].capacities).toEqual([12,12]);expect(await db.groupScheme.count()).toBe(0);
  const results=await Promise.all([f.a.send('/class-groups/confirm','POST',{token:p.data.token}),f.a.send('/class-groups/confirm','POST',{token:p.data.token})]);expect(results.map(r=>r.status)).toEqual([201,201]);expect(results.some(r=>r.data.replayed)).toBe(true);expect(await db.groupMember.count()).toBe(22);expect(await db.groupScheme.count()).toBe(1);expect(await db.groupTeacherAssignment.count()).toBe(0);expect(await db.classGroupEvent.count()).toBe(22);
  const scheme=await db.groupScheme.findFirst(),board=(await f.a.send('/class-groups/schemes/'+scheme.id)).data;expect(board.students).toHaveLength(22);expect(board.groups).toHaveLength(2);expect(board.students.filter((s:any)=>s.groupId===board.groups[0].id)).toHaveLength(11);expect(board.groups[0].code).toMatch(/^CG_ENGLISH-3-B-/);expect(JSON.stringify(board)).not.toMatch(/password|phone|encryption|transactionKey|actorId/);
  const stale=await f.a.send('/class-groups/schemes/'+scheme.id+'/preview','POST',{kind:'REDISTRIBUTE',method:'RANDOM',date:current(),keepManual:false});await f.a.send('/class-groups/schemes/'+scheme.id+'/groups/'+board.groups[0].id,'PATCH',{version:board.groups[0].version,level:'Changed'});expect((await f.a.send('/class-groups/confirm','POST',{token:stale.data.token})).status).toBe(409);
 });
 it('creates manual groups, fills only unassigned, and uses exact minimal changes when adding a third group',async()=>{
  const f=await fixture(),{schemeId}=await create(f,{method:'NONE'});expect(await db.groupMember.count()).toBe(0);const filled=await apply(f.a,schemeId,{kind:'FILL',method:'FILL'});expect(filled.changes).toHaveLength(22);
  const before=(await f.a.send('/class-groups/schemes/'+schemeId)).data,added=await apply(f.a,schemeId,{kind:'ADD',method:'MINIMAL'});expect(added.groups.map((g:any)=>g.capacity)).toEqual([8,8,8]);expect(added.changes).toHaveLength(7);const after=(await f.a.send('/class-groups/schemes/'+schemeId)).data;expect(after.groups).toHaveLength(3);expect(after.groups.slice(0,2).map((g:any)=>g.id)).toEqual(before.groups.map((g:any)=>g.id));expect(after.students.filter((s:any)=>s.groupId===after.groups[2].id)).toHaveLength(7);expect(await db.groupCapacityHistory.count()).toBe(5);
  for(const sql of ['UPDATE "ClassGroupEvent" SET kind=\'FORGED\'','DELETE FROM "ClassGroupEvent"','TRUNCATE "ClassGroupEvent"','UPDATE "GroupCapacityHistory" SET capacity=500','DELETE FROM "GroupCapacityHistory"'])await expect(db.$executeRawUnsafe(sql)).rejects.toBeDefined();
  const history=await f.a.send('/class-groups/schemes/'+schemeId+'/history','POST',{kind:'MOVED'});expect(history.status,JSON.stringify(history.data)).toBe(201);expect(history.data.total).toBe(7);expect(history.data.items.every((v:any)=>v.actorName&&v.student.studentNo)).toBe(true);
 });
 it('records manual moves, retains pinned pupils on redistribution, and rejects full groups and excess capacity',async()=>{
  const f=await fixture(6,8),{schemeId}=await create(f),before=(await f.a.send('/class-groups/schemes/'+schemeId)).data,student=before.students.find((s:any)=>s.groupId===before.groups[0].id);await apply(f.a,schemeId,{kind:'MOVE',method:'NONE',studentId:student.id,targetGroupId:before.groups[1].id});
  const pinned=await apply(f.a,schemeId,{method:'RANDOM',keepManual:true});expect(pinned.changes.some((v:any)=>v.studentId===student.id)).toBe(false);
  const board=(await f.a.send('/class-groups/schemes/'+schemeId)).data;expect(board.students.find((s:any)=>s.id===student.id).groupId).toBe(before.groups[1].id);expect((await f.a.send('/class-groups/schemes/'+schemeId+'/groups/'+board.groups[0].id,'PATCH',{version:board.groups[0].version,capacity:5})).status).toBe(409);
  await apply(f.a,schemeId,{kind:'MOVE',method:'NONE',studentId:student.id,targetGroupId:null,removal:'REMOVED'});const h=(await f.a.send('/class-groups/schemes/'+schemeId+'/history','POST',{kind:'REMOVED'})).data;expect(h.total).toBe(1);
 });
 it('adds new pupils to unassigned, closes withdrawn membership and records immutable departure history',async()=>{
  const f=await fixture(2,8),{schemeId}=await create(f),newcomer=await newPupil(f.a,f.schoolClass.id,{firstName:'NewArrival',admissionDate:current()});const board=(await f.a.send('/class-groups/schemes/'+schemeId)).data;expect(board.students.find((s:any)=>s.id===newcomer.id).groupId).toBeNull();expect((await f.a.send('/class-groups/schemes/'+schemeId+'/history','POST',{kind:'NEW_CLASS'})).data.total).toBe(1);
  await apply(f.a,schemeId,{kind:'FILL',method:'FILL'});const pupil=(await f.a.send('/students/'+newcomer.id)).data;
  const changed=await f.a.send('/students/directory/'+newcomer.id,'PATCH',pupilEdit({...pupil,enrollments:newcomer.enrollments,guardians:newcomer.guardians},{status:'WITHDRAWN',departureDate:current(),classId:f.schoolClass.id,admissionDate:current()}));expect(changed.status,JSON.stringify(changed.data)).toBe(200);
  expect((await f.a.send('/class-groups/schemes/'+schemeId)).data.students.some((s:any)=>s.id===newcomer.id)).toBe(false);expect((await f.a.send('/class-groups/schemes/'+schemeId+'/history','POST',{kind:'DEPARTED'})).data.total).toBe(1);
 });
 it('enforces authentication, CSRF, overposting, IDs and session-bound encrypted previews',async()=>{
  const f=await fixture(2),unauth=new Agent();await unauth.prepare();expect((await unauth.send('/class-groups/years/'+f.year.id)).status).toBe(401);expect((await f.a.send('/class-groups/bulk/preview','POST',body(f),{'x-csrf-token':'wrong'})).status).toBe(403);expect((await f.a.send('/class-groups/bulk/preview','POST',body(f,{actorId:directorId}))).status).toBe(400);expect((await f.a.send('/class-groups/bulk/preview','POST',body(f,{classIds:[randomUUID()]}))).status).toBe(409);
  const p=await f.a.send('/class-groups/bulk/preview','POST',body(f));expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token.slice(0,-5)+'AAAAA'})).status).toBe(403);await migration.query('UPDATE "User" SET role=$1 WHERE id=$2',['ACCOUNTANT',teacherId]);await prepareAccountantFixture(fixtures,teacherId);try{const other=new Agent();await other.prepare();expect((await other.send('/auth/login','POST',{login:'teacher_test',password})).status).toBe(201);const setup=(await other.send('/auth/setup')).data;expect((await other.send('/auth/mfa','POST',{code:totp(setup.secret).generate()})).status).toBe(201);expect((await other.send('/class-groups/years/'+f.year.id)).status).toBe(403);expect((await other.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(403);expect(await db.groupScheme.count()).toBe(0)}finally{await migration.query('UPDATE "User" SET role=$1 WHERE id=$2',['TEACHER',teacherId])}
 });
 it('restricts teacher choices, rejects full moves and stale edits, and exports only protected history',async()=>{
  const f=await fixture(4,4),{schemeId}=await create(f),board=(await f.a.send('/class-groups/schemes/'+schemeId)).data,teacher=await createStaff(f.a,{employeeNo:'CGTEACHER',subjectIds:[f.subject.id]}),wrong=await createStaff(f.a,{employeeNo:'CGOTHER'});
  expect((await f.a.send('/class-groups/schemes/'+schemeId+'/groups/'+board.groups[0].id,'PATCH',{version:board.groups[0].version,teacherId:wrong.id})).status).toBe(409);expect((await f.a.send('/class-groups/schemes/'+schemeId+'/groups/'+board.groups[0].id,'PATCH',{version:board.groups[0].version,teacherId:teacher.id})).status).toBe(200);
  expect((await f.a.send('/class-groups/schemes/'+schemeId+'/groups/'+board.groups[0].id,'PATCH',{version:board.groups[0].version,level:'Stale'})).status).toBe(409);expect((await f.a.send('/class-groups/schemes/'+schemeId+'/groups/'+board.groups[1].id,'PATCH',{version:board.groups[1].version,teacherId:teacher.id})).status).toBe(409);
  const pupil=board.students.find((s:any)=>s.groupId===board.groups[0].id);expect((await f.a.send('/class-groups/schemes/'+schemeId+'/preview','POST',{kind:'MOVE',method:'NONE',date:current(),keepManual:false,studentId:pupil.id,targetGroupId:board.groups[1].id})).status).toBe(409);
  const qualified=(await f.a.send('/class-groups/schemes/'+schemeId)).data.teachers;expect(qualified.map((t:any)=>t.id)).toEqual([teacher.id]);
  const search=await f.a.send('/class-groups/schemes/'+schemeId+'/history','POST',{q:pupil.studentNo});expect(search.data.total).toBe(1);
  const response=await domainFixtureFetch(fixtures,base+'/api/class-groups/schemes/'+schemeId+'/history/export',{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf,'content-type':'application/json'},body:JSON.stringify({q:pupil.studentNo})});expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('private, no-store');expect(response.headers.get('content-type')).toContain('spreadsheetml');const bytes=Buffer.from(await response.arrayBuffer());expect(bytes.subarray(0,2).toString()).toBe('PK');expect((await db.auditEvent.findFirst({where:{action:'CLASS_GROUP_HISTORY_EXPORTED',entityId:schemeId},orderBy:{sequence:'desc'}})).after).toEqual({rows:1});
  const denied=await otherRole('ACCOUNTANT');expect((await denied.send('/class-groups/schemes/'+schemeId+'/history','POST',{})).status).toBe(403);expect((await denied.send('/class-groups/schemes/'+schemeId+'/history/export','POST',{})).status).toBe(403);
 });
 it('keeps ended plans readable and selects the dated plan when the same scheme continues',async()=>{
  const f=await fixture(2),{schemeId}=await create(f),scheme=await db.groupScheme.findUnique({where:{id:schemeId},include:{plans:true}});const ended=await f.a.send('/groups/plans/'+scheme.plans[0].id+'/end','POST',{version:scheme.plans[0].version,date:current(),reason:'Synthetic dated plan closure'});expect(ended.status,JSON.stringify(ended.data)).toBe(201);const old=await f.a.send('/class-groups/schemes/'+schemeId);expect(old.status,JSON.stringify(old.data)).toBe(200);expect(old.data.readonly).toBe(true);expect((await f.a.send('/class-groups/schemes/'+schemeId+'/history','POST',{})).status).toBe(201);
  await fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:f.schoolClass.id,subjectId:f.subject.id,schemeId,mode:'INTERNAL_GROUP',startDate:new Date(current()),endDate:new Date('2027-06-01')}});const active=await f.a.send('/class-groups/schemes/'+schemeId);expect(active.status,JSON.stringify(active.data)).toBe(200);expect(active.data.readonly).toBe(false);expect(active.data.date).toBe(current());
 });
 it('retains the protected allocation import for managed groups with optional teachers and records its actor',async()=>{
  const f=await fixture(2),{schemeId}=await create(f,{method:'NONE'}),board=(await f.a.send('/class-groups/schemes/'+schemeId)).data,upload=await groupFile(f.a,await xlsx.zipParts(xlsx.templateParts([groupRow(f.pupils[0],board.groups[0].code)],'groups')),schemeId);expect(upload.status,JSON.stringify(upload.data)).toBe(201);expect(upload.data.status,JSON.stringify(upload.data)).toBe('READY');const saved=await f.a.send('/imports/groups/'+upload.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(1);expect(await db.classGroupEvent.count({where:{schemeId,studentId:f.pupils[0].id,kind:'ASSIGNED',actorId:directorId}})).toBe(1);
 });
 it('binds confirmation to the same session and expires the encrypted preview',async()=>{
  const f=await fixture(2),p=await f.a.send('/class-groups/bulk/preview','POST',body(f)),raw=token(),user=await db.user.findUnique({where:{id:directorId}});await db.session.create({data:{userId:directorId,tokenHash:digest(raw),securityVersion:user.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const other=new Agent();await other.prepare();other.cookies.set('maktab_session',raw);expect((await other.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(403);
  vi.useFakeTimers({toFake:['Date']});try{vi.setSystemTime(new Date(Date.now()+11*60000));expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(410)}finally{vi.useRealTimers()};expect(await db.groupScheme.count()).toBe(0);
 });
 it('rejects overlapping plans, more than four groups, and rolls all domain writes back when required audit fails',async()=>{
  const f=await fixture(8,12),{schemeId}=await create(f);expect((await f.a.send('/class-groups/bulk/preview','POST',body(f))).status).toBe(409);await apply(f.a,schemeId,{kind:'ADD',method:'MINIMAL'});await apply(f.a,schemeId,{kind:'ADD',method:'MINIMAL'});expect((await f.a.send('/class-groups/schemes/'+schemeId+'/preview','POST',{kind:'ADD',method:'MINIMAL',date:current(),keepManual:false})).status).toBe(409);
  const p=await f.a.send('/class-groups/schemes/'+schemeId+'/preview','POST',{kind:'REDISTRIBUTE',method:'RANDOM',date:current(),keepManual:false}),snapshot=JSON.stringify(await db.groupMember.findMany({orderBy:{id:'asc'}}));await migration.query('CREATE FUNCTION cg_test_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action=\'CLASS_GROUP_REBALANCED\' THEN RAISE EXCEPTION \'synthetic failure\'; END IF; RETURN NEW; END $$;CREATE TRIGGER cg_test_audit_fail BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION cg_test_audit_fail()');try{expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(500);expect(JSON.stringify(await db.groupMember.findMany({orderBy:{id:'asc'}}))).toBe(snapshot)}finally{await migration.query('DROP TRIGGER cg_test_audit_fail ON "AuditEvent";DROP FUNCTION cg_test_audit_fail()')}
 });
});

describe('class group workspace: calendar and school-wide division',()=>{
 async function base(dates?:AcademicYearDates){const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,24,'CG-A',dates),subject=(await a.send('/academic/subjects','POST',{code:'CG_CALENDAR',name:'Synthetic Calendar'})).data;expect((await a.send('/class-groups/subjects/'+subject.id,'PATCH',{version:subject.version,splitGroups:true})).status).toBe(200);return {a,year,schoolClass,subject}}
 const now=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 it('preserves past capacity periods and original membership rows when adding groups',async()=>{
  const f=await base(),pupils=await seedEnrolledStudents(f.schoolClass,Array.from({length:22},(_,i)=>'Synthetic_'+i));
  const b={yearId:f.year.id,classIds:[f.schoolClass.id],subjectIds:[f.subject.id],count:2,method:'NONE'},p=await f.a.send('/class-groups/bulk/preview','POST',b);expect(p.status,JSON.stringify(p.data)).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);
  const scheme=await db.groupScheme.findFirst(),groups=await db.teachingGroup.findMany({orderBy:{createdAt:'asc'}}),plan=await db.classTeachingPlan.findFirst(),enrollments=await db.classEnrollment.findMany();await fixtures.groupMember.createMany({data:pupils.map((s:any,i:number)=>({schoolId:'school',schemeId:scheme.id,groupId:groups[i<11?0:1].id,planId:plan.id,studentId:s.id,enrollmentId:enrollments.find((e:any)=>e.studentId===s.id).id,startDate:new Date('2026-09-01'),endDate:new Date('2027-06-01')}))});
  const ids=(await db.groupMember.findMany()).map((v:any)=>v.id),op=await f.a.send('/class-groups/schemes/'+scheme.id+'/preview','POST',{kind:'ADD',method:'MINIMAL',date:now(),keepManual:false});expect(op.status,JSON.stringify(op.data)).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:op.data.token})).status).toBe(201);expect(await db.groupMember.count({where:{id:{in:ids}}})).toBe(22);const caps=await db.groupCapacityHistory.findMany({where:{groupId:groups[0].id},orderBy:{startDate:'asc'}});expect(caps.map((c:any)=>c.capacity)).toEqual([12,8]);expect(caps[0].endDate.toISOString().slice(0,10)).toBe(now());
  const shrink=await f.a.send('/academic/classes/'+f.schoolClass.id,'PATCH',{...classFields,code:f.schoolClass.code,label:f.schoolClass.label,capacity:23,version:f.schoolClass.version,active:true});expect(shrink.status).toBeGreaterThanOrEqual(400);expect((await db.schoolClass.findUnique({where:{id:f.schoolClass.id}})).capacity).toBe(24);
 });
 it('uses configured future term dates and assigns every current pupil without requiring teachers',async()=>{
  const today=now(), startDate=scheduleAdd(today,7), endDate=scheduleAdd(today,37);
  const yearDates={startDate:scheduleAdd(today,-7),endDate:scheduleAdd(today,60)};
  const f=await base(yearDates);
  const pupils=await seedEnrolledStudents(f.schoolClass,['Synthetic One','Synthetic Two','Synthetic Three'],{
   startDate:new Date(yearDates.startDate),endDate:new Date(scheduleAdd(yearDates.endDate,1)),
  });
  const term=await f.a.send('/academic/years/'+f.year.id+'/terms','POST',{name:'Future synthetic term',order:2,startDate,endDate});
  expect(term.status,JSON.stringify(term.data)).toBe(201);
  const preview=await f.a.send('/class-groups/bulk/preview','POST',{yearId:f.year.id,classIds:[f.schoolClass.id],subjectIds:[f.subject.id],count:2,method:'ALPHABETICAL',termId:term.data.id});
  expect(preview.status,JSON.stringify(preview.data)).toBe(201);
  const saved=await f.a.send('/class-groups/confirm','POST',{token:preview.data.token});
  expect(saved.status,JSON.stringify(saved.data)).toBe(201);
  const members=await db.groupMember.findMany();
  expect(members).toHaveLength(pupils.length);
  for(const pupil of pupils){
   expect(members.find((member:any)=>member.studentId===pupil.id)).toMatchObject({
    startDate:new Date(startDate),endDate:new Date(scheduleAdd(endDate,1)),
   });
  }
  expect(await db.groupTeacherAssignment.count()).toBe(0);
 });
 it('creates all selected subject/class pairs and every roster without per-pupil API calls',async()=>{
  const f=await base(),classes=[f.schoolClass];for(let i=0;i<21;i++){const c=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:f.year.id,code:'CG'+(i+1),grade:Math.floor(i/2)+1,label:'V'+i,shift:'FULL_DAY',capacity:24}});classes.push(c)}
  const subject2=await fixtures.subject.create({data:{schoolId:'school',code:'CG_SECOND',name:'Synthetic Second',splitGroups:true}});for(const c of classes)await seedEnrolledStudents(c,Array.from({length:22},(_,i)=>'Synthetic_'+i));
  const p=await f.a.send('/class-groups/bulk/preview','POST',{yearId:f.year.id,classIds:classes.map(c=>c.id),subjectIds:[f.subject.id,subject2.id],count:2,method:'ALPHABETICAL'});expect(p.status,JSON.stringify(p.data)).toBe(201);expect(p.data).toMatchObject({schemes:44,groups:88,pupils:968});const saved=await f.a.send('/class-groups/confirm','POST',{token:p.data.token});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(await db.groupMember.count()).toBe(968);expect(await db.classGroupEvent.count()).toBe(968);expect(await db.teachingGroup.count()).toBe(88);expect(await db.classTeachingPlan.count()).toBe(44);
 });
});

describe('class group matrix: historical reservations, visibility and private settings',()=>{
 const current=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 async function base(){const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,24,'4-A'),subject=(await a.send('/academic/subjects','POST',{code:'VIS_ENGLISH',name:'Synthetic English'})).data;expect((await a.send('/class-groups/subjects/'+subject.id,'PATCH',{version:subject.version,splitGroups:true})).status).toBe(200);return {a,year,schoolClass,subject}}
 const bulk=(f:any,extra={})=>({yearId:f.year.id,classIds:[f.schoolClass.id],subjectIds:[f.subject.id],count:2,method:'ALPHABETICAL',...extra});
 async function empty(f:any,startDate='2026-09-01'){const r=await f.a.send('/groups/schemes','POST',{academicYearId:f.year.id,classIds:[f.schoolClass.id],subjectId:f.subject.id,mode:'INTERNAL_GROUP',code:'OLD_VISIBILITY',name:'Synthetic previous plan',startDate,endDate:'2027-05-31'});expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data}
 async function remove(f:any,s:any){const r=await f.a.send('/groups/schemes/'+s.id+'/delete','POST',{version:s.version,reason:'Synthetic unused scheme cancellation'});expect(r.status,JSON.stringify(r.data)).toBe(201)}
 async function subject(f:any){return (await f.a.send('/class-groups/years/'+f.year.id)).data.subjects.find((s:any)=>s.id===f.subject.id)}
 it('releases deleted past plans in the matrix and creates only the replacement period without rewriting history',async()=>{
  const f=await base();await seedEnrolledStudents(f.schoolClass,['Synthetic Alpha','Synthetic Beta']);const old=await empty(f);await remove(f,old);const previous=await db.classTeachingPlan.findFirst({where:{schemeId:old.id}}),snapshot=JSON.stringify(previous);
  const other=(await f.a.send('/academic/classes','POST',{...classFields,academicYearId:f.year.id,code:'4-B',label:'B',capacity:24})).data;await seedEnrolledStudents(other,['Synthetic Gamma']);
  const meta=(await f.a.send('/class-groups/years/'+f.year.id)).data;expect(meta.cells.some((c:any)=>c.planId===previous.id)).toBe(false);expect((await f.a.send('/groups/plans?academicYearId='+f.year.id+'&classId='+f.schoolClass.id)).data.total).toBe(0);
  const preview=await f.a.send('/class-groups/bulk/preview','POST',bulk(f,{classIds:[f.schoolClass.id,other.id]}));expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.scopes.find((s:any)=>s.classId===f.schoolClass.id)).toMatchObject({adjusted:true,startDate:current(),endDate:'2027-05-31'});expect(preview.data.scopes.find((s:any)=>s.classId===other.id)).toMatchObject({adjusted:false,startDate:'2026-09-01'});
  const saved=await f.a.send('/class-groups/confirm','POST',{token:preview.data.token});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(JSON.stringify(await db.classTeachingPlan.findUnique({where:{id:previous.id}}))).toBe(snapshot);expect(await db.groupMember.count()).toBe(3);const replacements=await db.classTeachingPlan.findMany({where:{classId:f.schoolClass.id,schemeId:{not:old.id}}});expect(replacements).toHaveLength(1);expect(replacements[0].startDate.toISOString().slice(0,10)).toBe(current());expect((await db.auditEvent.findFirst({where:{action:'CLASS_GROUP_CREATED',entityId:replacements[0].schemeId}})).after).toMatchObject({startDate:current(),endDate:'2027-05-31'});expect(await db.classGroupEvent.count({where:{kind:'ASSIGNED'}})).toBe(3);
 });
 it('does not let cancelled zero-length reservations truncate a new full-year plan',async()=>{
  const f=await base(),old=await empty(f,current());await remove(f,old);const preview=await f.a.send('/class-groups/bulk/preview','POST',bulk(f));expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.scopes[0]).toMatchObject({adjusted:false,startDate:'2026-09-01'});expect((await f.a.send('/class-groups/confirm','POST',{token:preview.data.token})).status).toBe(201);
 });
 it('permits disabling an empty scheme setting without deleting its plan, and rechecks the flag at confirmation',async()=>{
  const f=await base(),old=await empty(f),before=JSON.stringify(await db.classTeachingPlan.findMany({where:{schemeId:old.id}})),s=await subject(f);expect(s.activeGroups).toBe(0);const off=await f.a.send('/class-groups/subjects/'+s.id,'PATCH',{version:s.version,splitGroups:false});expect(off.status,JSON.stringify(off.data)).toBe(200);expect(JSON.stringify(await db.classTeachingPlan.findMany({where:{schemeId:old.id}}))).toBe(before);expect(await db.groupScheme.count()).toBe(1);
  expect((await f.a.send('/class-groups/bulk/preview','POST',bulk(f))).status).toBe(409);expect((await f.a.send('/class-groups/subjects/'+s.id,'PATCH',{version:s.version,splitGroups:true})).status).toBe(409);
 });
 it('counts actual live groups, protects their setting, and releases the setting after the teaching period ends',async()=>{
  const f=await base();await seedEnrolledStudents(f.schoolClass,['Synthetic Trial']);const p=await f.a.send('/class-groups/bulk/preview','POST',bulk(f));expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);const s=await subject(f);expect(s.activeGroups).toBe(2);const blocked=await f.a.send('/class-groups/subjects/'+s.id,'PATCH',{version:s.version,splitGroups:false});expect(blocked.status).toBe(409);expect(blocked.data.message).toContain('Ko‘rinadigan fanlar');
  const plan=await db.classTeachingPlan.findFirst();expect((await f.a.send('/groups/plans/'+plan.id+'/end','POST',{version:plan.version,date:current(),reason:'Synthetic teaching period end'})).status).toBe(201);const ended=await subject(f);expect(ended.activeGroups).toBe(0);const snapshots=JSON.stringify(await db.groupMember.findMany());expect((await f.a.send('/class-groups/subjects/'+s.id,'PATCH',{version:ended.version,splitGroups:false})).status).toBe(200);expect(JSON.stringify(await db.groupMember.findMany())).toBe(snapshots);expect(await db.teachingGroup.count()).toBe(2);
 });
 it('projects whole-class and level plans explicitly and keeps diagnostics behind director authorization',async()=>{
  const f=await base(),teacher=await createStaff(f.a,{employeeNo:'VISIBLE_TEACHER',subjectIds:[f.subject.id]});const plan=await f.a.send('/groups/plans','POST',{classId:f.schoolClass.id,subjectId:f.subject.id,teacherId:teacher.id,startDate:'2026-09-01',endDate:'2027-05-31'});expect(plan.status,JSON.stringify(plan.data)).toBe(201);const meta=await f.a.send('/class-groups/years/'+f.year.id),cell=meta.data.cells[0];expect(cell).toMatchObject({mode:'WHOLE_CLASS',schemeId:null,sourceState:'ACTIVE',teacherName:teacher.lastName+' '+teacher.firstName});expect(JSON.stringify(meta.data)).not.toContain(teacher.phone);expect((await f.a.send('/class-groups/bulk/preview','POST',bulk(f))).status).toBe(409);const second=(await f.a.send('/academic/subjects','POST',{code:'VISIBLE_LEVEL',name:'Synthetic Level'})).data;expect((await f.a.send('/class-groups/subjects/'+second.id,'PATCH',{version:second.version,splitGroups:true})).status).toBe(200);const level=await f.a.send('/groups/schemes','POST',{academicYearId:f.year.id,subjectId:second.id,classIds:[f.schoolClass.id],mode:'LEVEL_GROUP',code:'VISIBLE_LEVEL_SCHEME',name:'Synthetic Level Scheme',startDate:'2026-09-01',endDate:'2027-05-31'});expect(level.status,JSON.stringify(level.data)).toBe(201);expect((await f.a.send('/class-groups/years/'+f.year.id)).data.cells.find((c:any)=>c.subjectId===second.id)).toMatchObject({mode:'LEVEL_GROUP',schemeId:null,sourceState:'ACTIVE'});
  const anon=new Agent();await anon.prepare();expect((await anon.send('/class-groups/years/'+f.year.id)).status).toBe(401);const other=await otherRole('ACCOUNTANT');expect((await other.send('/class-groups/years/'+f.year.id)).status).toBe(403);expect((await other.send('/class-groups/subjects/'+f.subject.id,'PATCH',{version:1,splitGroups:false})).status).toBe(403);expect((await f.a.send('/class-groups/subjects/'+f.subject.id,'PATCH',{version:1,splitGroups:false},{'x-csrf-token':'wrong'})).status).toBe(403);expect((await f.a.send('/class-groups/subjects/'+f.subject.id,'PATCH',{version:1,splitGroups:false,actorId:directorId})).status).toBe(400);
 });
 it('keeps ended plans available when browsing a read-only academic year',async()=>{
  const f=await base(),old=await empty(f),plan=old.plans[0];expect((await f.a.send('/groups/plans/'+plan.id+'/end','POST',{version:plan.version,date:current(),reason:'Synthetic historical period'})).status).toBe(201);expect((await f.a.send('/class-groups/years/'+f.year.id)).data.cells).toHaveLength(0);
  const year=(await f.a.send('/academic/years')).data.items.find((y:any)=>y.id===f.year.id);const closed=await f.a.send('/academic/years/'+year.id,'PATCH',yearUpdate(year,'CLOSED'));expect(closed.status,JSON.stringify(closed.data)).toBe(200);const meta=await f.a.send('/class-groups/years/'+year.id);expect(meta.status).toBe(200);expect(meta.data.cells.find((c:any)=>c.planId===plan.id)).toMatchObject({schemeId:old.id,mode:'INTERNAL_GROUP'});expect((await f.a.send('/class-groups/bulk/preview','POST',bulk(f))).status).toBe(409);
 });
 it('rechecks reservations created after a preview and never overwrites the competing plan',async()=>{
  const f=await base(),p=await f.a.send('/class-groups/bulk/preview','POST',bulk(f));expect(p.status).toBe(201);const old=await empty(f);const save=await f.a.send('/class-groups/confirm','POST',{token:p.data.token});expect(save.status).toBe(409);expect(await db.groupScheme.count()).toBe(1);expect(await db.classTeachingPlan.count({where:{schemeId:old.id}})).toBe(1);expect(await db.teachingGroup.count()).toBe(0);
 });
});


describe('group directory: scoped everyday management, exports and privacy',()=>{
 const current=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 async function fixture(method='ALPHABETICAL'){
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,8,'3-B'),subject=(await a.send('/academic/subjects','POST',{code:'GD_ENGLISH',name:'Synthetic English'})).data;
  await a.send('/class-groups/subjects/'+subject.id,'PATCH',{version:subject.version,splitGroups:true});
  const pupils=await seedEnrolledStudents(schoolClass,['Sabina','Durdona','Ibrohim','Mahliyo','Nurbek','Ulugbek']);
  const p=await a.send('/class-groups/bulk/preview','POST',{yearId:year.id,classIds:[schoolClass.id],subjectIds:[subject.id],count:2,method});expect(p.status,JSON.stringify(p.data)).toBe(201);expect((await a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);
  const teacher=await createStaff(a,{subjectIds:[subject.id]});await fixtures.staffProfile.update({where:{id:teacher.id},data:{userId:teacherId,staffType:'TEACHER',employmentStatus:'ACTIVE'}});
  const list=await a.send('/group-directory/search','POST',{});expect(list.status,JSON.stringify(list.data)).toBe(200);return {a,year,schoolClass,subject,pupils,teacher,groups:list.data.items as any[]};
 }
 const versions=(groups:any[])=>groups.map(g=>({id:g.id,version:g.version}));
 async function teacherAgent(){const raw=token(),u=await db.user.findUnique({where:{id:teacherId}});await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:u.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const a=new Agent();await a.prepare();a.cookies.set('maktab_session',raw);return a;}
 async function deputy(){const a=await otherRole('ASSISTANT'),u=await db.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session')!)}});await fixtures.staffProfile.create({data:{schoolId:'school',userId:u.userId,employeeNo:'DEP'+u.userId.slice(0,8),lastName:'Synthetic',firstName:'Deputy',staffType:'OIBDO',employmentStatus:'ACTIVE',kind:'STAFF',position:'Deputy',startDate:new Date('2026-09-01')}});return a;}
 it('lists internal groups, derives all statistics and searches pupils without exposing their contacts',async()=>{
  const f=await fixture('NONE'),r=await f.a.send('/group-directory/search','POST',{});expect(r.data.stats).toEqual({active:2,missing:2,full:0,unassigned:6});expect(r.headers.get('cache-control')).toContain('no-store');expect(JSON.stringify(r.data)).not.toMatch(/phone|birthDate|password|schoolId|securityVersion/);expect(r.data.items[0].students).toBeUndefined();
  const detail=await f.a.send('/group-directory/'+f.groups[0].id+'/detail','POST',{});expect(detail.data.students).toEqual([]);
  const filtered=await f.a.send('/group-directory/search','POST',{classId:randomUUID()});expect(filtered.data.total).toBe(0);
  const invalid=await f.a.send('/group-directory/search','POST',{q:'Sabina',schoolId:'other'});expect(invalid.status).toBe(400);
 });
 it('orders the complete authorized directory by class range and natural group number before pagination',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,500,'3-B');
  const createClass=async(grade:number)=>fixtures.schoolClass.create({data:{schoolId:'school',...classFields,academicYearId:year.id,code:grade+'A',grade,label:'A',capacity:500}}),c1=await createClass(1),c2=await createClass(2),c10=await createClass(10);
  async function cohort(code:string,classes:any[],count:number){return fixtures.$transaction(async(tx:any)=>{const subject=await tx.subject.create({data:{schoolId:'school',code,name:'Synthetic '+code}}),scheme=await tx.groupScheme.create({data:{schoolId:'school',academicYearId:year.id,subjectId:subject.id,mode:'LEVEL_GROUP',code:'S_'+code,name:'Synthetic range',startDate:new Date(groupDates.startDate),endDate:new Date('2027-06-01')}});for(const c of classes)await tx.classTeachingPlan.create({data:{schoolId:'school',schemeId:scheme.id,classId:c.id,subjectId:subject.id,mode:'LEVEL_GROUP',startDate:scheme.startDate,endDate:scheme.endDate}});const groups=[];for(let i=1;i<=count;i++)groups.push(await tx.teachingGroup.create({data:{schoolId:'school',schemeId:scheme.id,code:code+'_'+String(count+1-i).padStart(2,'0'),name:i+'-guruh',capacity:1,startDate:scheme.startDate,endDate:scheme.endDate}}));return groups;});}
  // Deliberately create reverse alphabetical codes and reverse plan ordering.
  const ten=await cohort('AA_TEN',[c10],1),three=await cohort('BB_THREE',[schoolClass],1),mixed=await cohort('CC_MIXED',[schoolClass,c2],1),two=await cohort('DD_TWO',[c2],26),one=await cohort('ZZ_ONE',[c1],1);
  const p1=await a.send('/group-directory/search','POST',{limit:25}),p2=await a.send('/group-directory/search','POST',{limit:25,page:2});expect(p1.status,JSON.stringify(p1.data)).toBe(200);expect(p2.status).toBe(200);const rows=[...p1.data.items,...p2.data.items];expect(rows.map((g:any)=>g.id)).toEqual([...one,...two,...mixed,...three,...ten].map(g=>g.id));expect(p1.data.total).toBe(30);expect(rows.find((g:any)=>g.id===mixed[0].id).classes.map((c:any)=>c.code)).toEqual(['2A','3-B']);expect(rows.map((g:any)=>g.name).slice(1,27)).toEqual(Array.from({length:26},(_,i)=>(i+1)+'-guruh'));
 });
 it('keeps teacher metadata, rows, counts, pupil search, history and exports inside assigned groups',async()=>{
  const f=await fixture(),changed=await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),teacherId:f.teacher.id});expect(changed.status,JSON.stringify(changed.data)).toBe(200);const teacher=await teacherAgent(),list=await teacher.send('/group-directory/search','POST',{});expect(list.status).toBe(200);expect(list.data.total).toBe(1);expect(list.data.stats.active).toBe(1);expect(list.data.stats.missing).toBe(0);expect(list.data.items[0].id).toBe(f.groups[0].id);
  const hidden=await teacher.send('/group-directory/'+f.groups[1].id+'/detail','POST',{});expect(hidden.status).toBe(404);expect((await teacher.send('/group-directory/'+f.groups[1].id+'/history','POST',{})).status).toBe(404);expect((await teacher.send('/group-directory/export','POST',{groupIds:[f.groups[1].id],format:'PRINT'})).status).toBe(404);
  const own=(await teacher.send('/group-directory/'+f.groups[0].id+'/detail','POST',{})).data;expect(own.students).toHaveLength(3);expect(JSON.stringify(own)).not.toMatch(/phone|email|telegram|birthDate/);
  expect((await teacher.send('/group-directory/search','POST',{view:'STUDENT',q:own.students[0].firstName})).data.items[0].groups).toHaveLength(1);
  expect((await teacher.send('/group-directory/change','POST',{groups:versions([f.groups[1]]),teacherId:f.teacher.id})).status).toBe(403);
  expect((await teacher.send('/group-directory/load-settings','POST',{low:2,high:6,version:0})).status).toBe(403);
  await f.a.send('/group-directory/change','POST',{groups:versions([(await f.a.send('/group-directory/search','POST',{})).data.items.find((g:any)=>g.id===f.groups[0].id)]),teacherId:null});expect((await teacher.send('/group-directory/search','POST',{})).data.total).toBe(0);expect((await teacher.send('/group-directory/meta')).data.subjects).toEqual([]);
 });
 it('denies anonymous, unrelated roles, generic assistants, forged scope, CSRF and stale sessions',async()=>{
  const f=await fixture(),anon=new Agent();await anon.prepare();expect((await anon.send('/group-directory/meta')).status).toBe(401);
  for(const role of ['ACCOUNTANT','PARENT','STUDENT','ASSISTANT']){const a=await otherRole(role);expect((await a.send('/group-directory/meta')).status).toBe(role==='PARENT'?401:403);expect((await a.send('/group-directory/search','POST',{})).status).toBe(role==='PARENT'?401:403);for(const suffix of ['detail','history','schedule','board'])for(const id of [f.groups[0].id,randomUUID()])expect((await a.send('/group-directory/'+id+'/'+suffix,'POST',{})).status).toBe(role==='PARENT'?401:403);expect((await a.send('/group-directory/export','POST',{format:'PRINT'})).status).toBe(role==='PARENT'?401:403);}
  expect((await f.a.send('/group-directory/search','POST',{}, {'x-csrf-token':''})).status).toBe(403);expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),capacity:4,role:'DIRECTOR'})).status).toBe(400);
  expect((await f.a.send('/group-directory/'+randomUUID()+'/detail','POST',{})).status).toBe(404);expect((await f.a.send('/group-directory/search','POST',{yearId:randomUUID()})).status).toBe(404);
 });
 it('permits only a current linked deputy, audits changes and preserves teacher assignment history',async()=>{
  const f=await fixture(),a=await deputy(),r=await a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),teacherId:f.teacher.id});expect(r.status,JSON.stringify(r.data)).toBe(200);const auditRow=await db.auditEvent.findFirst({where:{action:'GROUP_DIRECTORY_CHANGED',entityId:f.groups[0].id}});expect(auditRow.actorRole).toBe('ASSISTANT');expect(await db.groupTeacherAssignment.count({where:{groupId:f.groups[0].id}})).toBe(1);
  const u=await db.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session')!)}});await fixtures.staffProfile.update({where:{userId:u.userId},data:{employmentStatus:'ON_LEAVE'}});expect((await a.send('/group-directory/meta')).status).toBe(403);
 });
 it('applies bulk edits atomically, rejects stale versions, incompatible teachers, class overflow and unavailable rooms',async()=>{
  const f=await fixture(),before=await db.teachingGroup.findMany({orderBy:{id:'asc'}});const sorted=[...f.groups].sort((a,b)=>a.id.localeCompare(b.id));const r=await f.a.send('/group-directory/change','POST',{groups:versions(sorted).map((v,i)=>({...v,version:v.version+(i===1?1:0)})),teacherId:f.teacher.id});expect(r.status).toBe(409);expect(await db.groupTeacherAssignment.count()).toBe(0);expect(await db.teachingGroup.findMany({orderBy:{id:'asc'}})).toEqual(before);
  expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),capacity:5})).status).toBe(409);expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),capacity:2})).status).toBe(409);
  const room=(await f.a.send('/academic/rooms','POST',{code:'GD_SMALL',name:'Synthetic small',capacity:2,type:'GENERAL'})).data;expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),roomId:room.id})).status).toBe(409);
  const bigger=(await f.a.send('/academic/rooms','POST',{code:'GD_ROOM',name:'Synthetic room',capacity:8,type:'GENERAL'})).data;const good=await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),roomId:bigger.id});expect(good.status,JSON.stringify(good.data)).toBe(200);expect((await f.a.send('/group-directory/'+f.groups[0].id+'/detail','POST',{})).data.room.code).toBe('GD_ROOM');const closedRoom=await f.a.send('/academic/rooms/'+bigger.id,'PATCH',{code:bigger.code,name:bigger.name,capacity:bigger.capacity,type:bigger.type,version:bigger.version,active:false});expect(closedRoom.status).toBe(409);expect(closedRoom.data.code).toBe('ROOM_IN_USE');
  expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),teacherId:f.teacher.id})).status).toBe(409);
 });
 it('refuses archive with members, archives empty groups and retains their definitions and immutable history',async()=>{
  const f=await fixture();expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),archive:true})).status).toBe(409);expect(await db.groupMember.count()).toBe(6);
  const rows=await db.groupMember.findMany({where:{groupId:f.groups[0].id}});await fixtures.groupMember.updateMany({where:{groupId:f.groups[0].id},data:{endDate:new Date(current())}});
  let initial=await db.teachingGroup.findUnique({where:{id:f.groups[0].id}});expect((await f.a.send('/group-directory/change','POST',{groups:versions([initial]),archive:true})).status).toBe(409);
  const scheme=f.groups[0].schemeId,preview=await f.a.send('/class-groups/schemes/'+scheme+'/preview','POST',{kind:'ADD',method:'NONE',date:current(),keepManual:false});expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:preview.data.token})).status).toBe(201);
  const latest=await db.teachingGroup.findUnique({where:{id:f.groups[0].id}}),saved=await f.a.send('/group-directory/change','POST',{groups:versions([latest]),archive:true});expect(saved.status,JSON.stringify(saved.data)).toBe(200);expect((await f.a.send('/group-directory/search','POST',{status:'ARCHIVED'})).data.total).toBe(1);expect(await db.groupMember.count()).toBe(6);expect(await db.classGroupEvent.count()).toBeGreaterThanOrEqual(6);expect(rows).toHaveLength(3);
 });
 it('includes level groups and paginates server-side, computes teacher/pupil views and configurable load',async()=>{
  const f=await groupFixture(5),r=await f.a.send('/groups/'+f.group.id+'/members','POST',membersBody(f.group,[f.student.id],current()));expect(r.status,JSON.stringify(r.data)).toBe(201);
  const list=await f.a.send('/group-directory/search','POST',{view:'TEACHER'});expect(list.status).toBe(200);expect(list.data.items[0]).toMatchObject({students:1,seats:1,load:'LOW'});expect(list.data.items[0].groups[0].type).toBe('LEVEL_GROUP');expect((await f.a.send('/group-directory/search','POST',{view:'STUDENT',q:f.student.firstName})).data.items[0].groups).toHaveLength(1);
  expect((await f.a.send('/group-directory/load-settings','POST',{low:1,high:2,version:0})).status).toBe(200);expect((await f.a.send('/group-directory/search','POST',{view:'TEACHER'})).data.items[0].load).toBe('NORMAL');expect((await f.a.send('/group-directory/load-settings','POST',{low:1,high:2,version:0})).status).toBe(409);
  await fixtures.teachingGroup.createMany({data:Array.from({length:26},(_,i)=>({schoolId:'school',schemeId:f.scheme.id,code:'PAGE'+String(i).padStart(2,'0'),name:'Synthetic '+i,capacity:5,startDate:new Date(groupDates.startDate),endDate:new Date(groupDates.endDate+'T00:00:00Z')}))});const page1=await f.a.send('/group-directory/search','POST',{}),page2=await f.a.send('/group-directory/search','POST',{page:2});expect(page1.data.items).toHaveLength(25);expect(page2.data.items).toHaveLength(2);expect(page1.data.total).toBe(27);expect(page2.data.items.every((g:any)=>!page1.data.items.some((v:any)=>v.id===g.id))).toBe(true);
 });
 it('rejects cross-school IDs and rolls back a batch when its required audit cannot be written',async()=>{
  const f=await fixture(),sid='gd-other-'+randomUUID();await expect(fixtures.school.create({data:{id:sid}})).rejects.toBeDefined();const g={id:randomUUID(),version:0};
  expect((await f.a.send('/group-directory/'+g.id+'/detail','POST',{})).status).toBe(404);expect((await f.a.send('/group-directory/'+g.id+'/schedule','POST',{})).status).toBe(404);expect((await f.a.send('/group-directory/'+g.id+'/board','POST',{})).status).toBe(404);expect((await f.a.send('/group-directory/export','POST',{format:'PRINT',groupIds:[g.id]})).status).toBe(404);expect((await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0],g]),teacherId:f.teacher.id})).status).toBe(404);expect(await db.groupTeacherAssignment.count()).toBe(0);
  const before=await db.teachingGroup.findUnique({where:{id:f.groups[0].id}}),service=app.get(require('../apps/api/dist/groups').GroupService),record=vi.spyOn(service,'record').mockRejectedValueOnce(new Error('Synthetic mandatory audit unavailable'));
  const failed=await f.a.send('/group-directory/change','POST',{groups:versions([f.groups[0]]),teacherId:f.teacher.id});record.mockRestore();expect(failed.status).toBe(500);expect(await db.groupTeacherAssignment.count()).toBe(0);expect(await db.teachingGroup.findUnique({where:{id:f.groups[0].id}})).toEqual(before);
 });
 it('exports explicit text and minimal print rosters, records audit and rejects mixed unauthorized IDs',async()=>{
  const f=await fixture(),headers={cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf,'content-type':'application/json'};
  const response=await domainFixtureFetch(fixtures,base+'/api/group-directory/export',{method:'POST',headers,body:JSON.stringify({groupIds:[f.groups[0].id]})});expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('no-store');const parts=await readXlsx(Buffer.from(await response.arrayBuffer()));expect(sheetCells(parts['xl/worksheets/sheet1.xml'])).toHaveLength(4);expect(parts['xl/worksheets/sheet1.xml']).not.toMatch(/<f>|<hyperlink/);expect(JSON.stringify(parts)).not.toContain(guardianBody.phone);
  const print=await f.a.send('/group-directory/export','POST',{format:'PRINT',groupIds:[f.groups[0].id]});expect(print.status).toBe(200);expect(print.data.groups[0].students).toHaveLength(3);expect(JSON.stringify(print.data)).not.toMatch(/phone|email|status|classId/);expect((await f.a.send('/group-directory/export','POST',{format:'PRINT',groupIds:[f.groups[0].id,randomUUID()]})).status).toBe(404);expect(await db.auditEvent.count({where:{action:'GROUP_DIRECTORY_EXPORTED'}})).toBe(1);expect(await db.auditEvent.count({where:{action:'GROUP_DIRECTORY_PRINTED'}})).toBe(1);
 });
});

describe('unused group deletion: pair cancellation, minimum two and immutable use',()=>{
 const current=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 async function fixture(count=2){const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,12,'5-B'),subject=(await a.send('/academic/subjects','POST',{code:'DELETE_EN',name:'Synthetic deletion subject'})).data;await a.send('/class-groups/subjects/'+subject.id,'PATCH',{version:subject.version,splitGroups:true});const p=await a.send('/class-groups/bulk/preview','POST',{yearId:year.id,classIds:[schoolClass.id],subjectIds:[subject.id],count,method:'NONE'});expect(p.status,JSON.stringify(p.data)).toBe(201);expect((await a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);const groups=await db.teachingGroup.findMany({where:{deletedAt:null},orderBy:{code:'asc'}});return {a,year,schoolClass,subject,groups,schemeId:groups[0].schemeId};}
 const preview=(f:any,g=f.groups[0])=>f.a.send('/group-deletion/'+g.id+'/preview','POST',{version:g.version});
 const confirm=(f:any,p:any,g=f.groups[0])=>f.a.send('/group-deletion/'+g.id+'/confirm','POST',{token:p.data.token,reason:'Synthetic unused group correction'});
 it('cancels both untouched groups and the scheme atomically, releases the teaching period and rejects replay',async()=>{
  const f=await fixture(),p=await preview(f);expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data).toMatchObject({cancelScheme:true,remaining:0});expect(p.data.groups).toHaveLength(2);expect(p.headers.get('cache-control')).toContain('no-store');expect(JSON.stringify(p.data)).not.toMatch(/phone|student|actor|session/);
  const r=await confirm(f,p);expect(r.status,JSON.stringify(r.data)).toBe(200);expect(new Set(r.data.deletedIds)).toEqual(new Set(f.groups.map((g:any)=>g.id)));expect((await db.groupScheme.findUnique({where:{id:f.schemeId}})).deletedAt).toBeTruthy();expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(0);expect(await db.teachingGroup.count()).toBe(2);expect((await confirm(f,p)).status).toBe(404);
  expect((await f.a.send('/class-groups/years/'+f.year.id)).data.cells.filter((c:any)=>c.schemeId===f.schemeId)).toHaveLength(0);const again=await f.a.send('/class-groups/bulk/preview','POST',{yearId:f.year.id,classIds:[f.schoolClass.id],subjectIds:[f.subject.id],count:2,method:'NONE'});expect(again.status,JSON.stringify(again.data)).toBe(201);expect(again.data.scopes[0].startDate).toBe(current());expect((await f.a.send('/class-groups/confirm','POST',{token:again.data.token})).status).toBe(201);
 });
 it.each([3,4])('removes exactly one untouched group out of %i without redistributing peers',async(count)=>{
  const f=await fixture(count),before=await db.teachingGroup.findMany({where:{id:{not:f.groups[0].id}},orderBy:{id:'asc'}}),p=await preview(f);expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data).toMatchObject({cancelScheme:false,remaining:count-1});expect(p.data.groups).toHaveLength(1);const r=await confirm(f,p);expect(r.status,JSON.stringify(r.data)).toBe(200);expect(await db.teachingGroup.findMany({where:{id:{not:f.groups[0].id}},orderBy:{id:'asc'}})).toEqual(before);expect((await db.groupScheme.findUnique({where:{id:f.schemeId}})).deletedAt).toBeNull();expect(await db.teachingGroup.count({where:{active:true,deletedAt:null}})).toBe(count-1);
 });
 it('blocks the whole pair when the other group has a teacher or pupils, including canceled assignment history',async()=>{
  const f=await fixture(),teacher=await createStaff(f.a,{subjectIds:[f.subject.id]});const r=await f.a.send('/class-groups/schemes/'+f.schemeId+'/groups/'+f.groups[1].id,'PATCH',{version:f.groups[1].version,teacherId:teacher.id});expect(r.status).toBe(200);expect((await preview(f)).status).toBe(409);expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);
  const g=await db.teachingGroup.findUnique({where:{id:f.groups[1].id}});expect((await f.a.send('/class-groups/schemes/'+f.schemeId+'/groups/'+g.id,'PATCH',{version:g.version,teacherId:null})).status).toBe(200);expect((await preview(f)).status).toBe(409);
  const [student]=await seedEnrolledStudents(f.schoolClass,['Synthetic assigned pupil']);const p=await f.a.send('/class-groups/schemes/'+f.schemeId+'/preview','POST',{kind:'MOVE',method:'NONE',studentId:student.id,targetGroupId:g.id,date:current(),keepManual:false});expect(p.status).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);expect((await preview(f)).status).toBe(409);expect(await db.groupMember.count()).toBe(1);
 });
 it('keeps both groups when only the peer has a pupil and does not erase membership history to make deletion eligible',async()=>{
  const f=await fixture(),[student]=await seedEnrolledStudents(f.schoolClass,['Synthetic pupil without teacher']);
  async function move(targetGroupId:string|null){const p=await f.a.send('/class-groups/schemes/'+f.schemeId+'/preview','POST',{kind:'MOVE',method:'NONE',studentId:student.id,targetGroupId,date:current(),keepManual:false});expect(p.status,JSON.stringify(p.data)).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);}
  await move(f.groups[1].id);expect(await db.groupTeacherAssignment.count()).toBe(0);const selected=await db.teachingGroup.findUnique({where:{id:f.groups[0].id}});const blocked=await preview(f,selected);expect(blocked.status).toBe(409);expect(blocked.data.message).toContain('Ikki guruhdan');expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);
  await move(null);expect(await db.groupMember.count()).toBe(1);expect((await preview(f,await db.teachingGroup.findUnique({where:{id:selected.id}}))).status).toBe(409);
 });
 it('rechecks assignments, peers and stale previews before confirming and never silently expands a one-group confirmation to two',async()=>{
  const f=await fixture(3),p1=await preview(f),p2=await preview(f,f.groups[1]);expect((await confirm(f,p1)).status).toBe(200);const changed=await confirm(f,p2,f.groups[1]);expect(changed.status,JSON.stringify(changed.data)).toBe(409);expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);
  const fresh=await preview(f,f.groups[1]);expect(fresh.data.groups).toHaveLength(2);const teacher=await createStaff(f.a,{subjectIds:[f.subject.id]}),g=await db.teachingGroup.findUnique({where:{id:f.groups[2].id}});await f.a.send('/class-groups/schemes/'+f.schemeId+'/groups/'+g.id,'PATCH',{version:g.version,teacherId:teacher.id});expect((await confirm(f,fresh,f.groups[1])).status).toBe(409);expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);
 });
 it('cannot leave one active class group through old deletion, archive or raw SQL and rolls back both groups on missing audit',async()=>{
  const f=await fixture(),g=f.groups[0];expect((await f.a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Synthetic legacy bypass'})).status).toBe(409);expect((await f.a.send('/group-directory/change','POST',{groups:[{id:g.id,version:g.version}],archive:true})).status).toBe(409);await expect(fixtures.teachingGroup.update({where:{id:g.id},data:{active:false,deletedAt:new Date()}})).rejects.toBeDefined();expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);
  const legacy=app.get(require('../apps/api/dist/groups').GroupService),bypass=vi.spyOn(legacy,'deleteGroup').mockImplementationOnce((r:any,id:string,b:any)=>db.$transaction(async(tx:any)=>{await tx.teachingGroup.update({where:{id},data:{active:false,deletedAt:new Date()}});await legacy.record(tx,r,'TEACHING_GROUP_DELETED',id,{deleted:true},undefined,b.reason);return {deleted:true};}));
  expect((await f.a.send('/groups/'+g.id+'/delete','POST',{version:g.version,reason:'Synthetic commit constraint test'})).status).toBe(409);bypass.mockRestore();expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);
  const p=await preview(f),service=app.get(require('../apps/api/dist/groups').GroupService),record=vi.spyOn(service,'record').mockRejectedValueOnce(new Error('Synthetic audit failure'));expect((await confirm(f,p)).status).toBe(500);record.mockRestore();expect(await db.teachingGroup.count({where:{deletedAt:null}})).toBe(2);expect((await db.groupScheme.findUnique({where:{id:f.schemeId}})).deletedAt).toBeNull();expect((await confirm(f,p)).status).toBe(200);
 });
 it('binds confirmations to actor/session/group, requires CSRF and reason, and denies every read-only role',async()=>{
  const f=await fixture(),p=await preview(f),anon=new Agent();await anon.prepare();expect((await anon.send('/group-deletion/'+f.groups[0].id+'/preview','POST',{version:f.groups[0].version})).status).toBe(401);
  for(const role of ['TEACHER','ACCOUNTANT','PARENT','STUDENT','ASSISTANT']){const a=await otherRole(role);expect((await a.send('/group-deletion/'+f.groups[0].id+'/preview','POST',{version:0})).status).toBe(role==='PARENT'?401:403);expect((await a.send('/group-deletion/'+f.groups[0].id+'/cancel-preview','POST',{version:0})).status).toBe(role==='PARENT'?401:403);expect((await a.send('/group-deletion/'+f.groups[0].id+'/confirm','POST',{token:p.data.token,reason:'Synthetic forbidden'})).status).toBe(role==='PARENT'?401:403);}
  expect((await f.a.send('/group-deletion/'+f.groups[0].id+'/confirm','POST',{token:p.data.token,reason:'Synthetic missing csrf'},{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send('/group-deletion/'+f.groups[1].id+'/confirm','POST',{token:p.data.token,reason:'Synthetic wrong target'})).status).toBe(403);expect((await f.a.send('/group-deletion/'+f.groups[0].id+'/confirm','POST',{token:p.data.token,reason:'no'})).status).toBe(400);expect((await f.a.send('/group-deletion/'+f.groups[0].id+'/preview','POST',{version:0,deleteBoth:true})).status).toBe(400);expect((await confirm(f,p)).status).toBe(200);
 });
 it('keeps independent unused level groups separate and refuses a level group with prior teacher history',async()=>{
  const f=await groupFixture(),empty=await fixtures.teachingGroup.create({data:{schoolId:'school',schemeId:f.scheme.id,code:'UNTOUCHED_LEVEL',name:'Synthetic untouched level',capacity:5,startDate:new Date(groupDates.startDate),endDate:new Date('2027-06-01')}}),p=await f.a.send('/group-deletion/'+empty.id+'/preview','POST',{version:empty.version});expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data.cancelScheme).toBe(false);expect(p.data.groups).toHaveLength(1);expect((await f.a.send('/group-deletion/'+empty.id+'/confirm','POST',{token:p.data.token,reason:'Synthetic unused level'})).status).toBe(200);expect((await db.teachingGroup.findUnique({where:{id:f.group.id}})).deletedAt).toBeNull();expect((await f.a.send('/group-deletion/'+f.group.id+'/preview','POST',{version:f.group.version})).status).toBe(409);
 });
 it('cancels a previously assigned empty pair, preserves history and exposes cancellation in archive',async()=>{
  const f=await fixture(),[student]=await seedEnrolledStudents(f.schoolClass,['Synthetic cancellation history']);
  async function move(targetGroupId:string|null){const p=await f.a.send('/class-groups/schemes/'+f.schemeId+'/preview','POST',{kind:'MOVE',method:'NONE',studentId:student.id,targetGroupId,date:current(),keepManual:false});expect(p.status,JSON.stringify(p.data)).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:p.data.token})).status).toBe(201);}
  await move(f.groups[0].id);await move(null);const before=await db.groupMember.findMany(),history=await db.classGroupEvent.findMany();const g=await db.teachingGroup.findUnique({where:{id:f.groups[0].id}});
  expect((await f.a.send('/group-deletion/'+g.id+'/preview','POST',{version:g.version})).status).toBe(409);
  const p=await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:g.version});expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data.groups).toHaveLength(2);
  const wrong=await f.a.send('/group-deletion/'+g.id+'/confirm','POST',{token:p.data.token,reason:'Synthetic cancellation'});expect(wrong.status).toBe(403);
  const r=await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',{token:p.data.token,reason:'Synthetic mistaken creation'});expect(r.status,JSON.stringify(r.data)).toBe(200);
  expect(await db.groupMember.findMany()).toEqual(before);expect(await db.classGroupEvent.findMany()).toEqual(history);expect(await db.teachingGroup.count({where:{cancelledAt:{not:null},active:false,deletedAt:null}})).toBe(2);
  expect((await f.a.send('/group-directory/search','POST',{})).data.total).toBe(0);const archived=await f.a.send('/group-directory/search','POST',{status:'ARCHIVED'});expect(archived.data.total).toBe(2);expect(archived.data.items.every((g:any)=>g.cancelledAt&&!g.canEdit)).toBe(true);
  await expect(fixtures.teachingGroup.update({where:{id:g.id},data:{active:true,cancelledAt:null,cancellationReason:null}})).rejects.toBeDefined();
  const again=await f.a.send('/class-groups/bulk/preview','POST',{yearId:f.year.id,classIds:[f.schoolClass.id],subjectIds:[f.subject.id],count:2,method:'NONE'});expect(again.status,JSON.stringify(again.data)).toBe(201);expect((await f.a.send('/class-groups/confirm','POST',{token:again.data.token})).status).toBe(201);
 });
 it.each([3,4])('cancels one historically used empty group of %i without changing peers',async count=>{
  const f=await fixture(count),g=f.groups[0],peers=await db.teachingGroup.findMany({where:{id:{not:g.id}},orderBy:{id:'asc'}}),p=await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:g.version});expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data.groups).toHaveLength(1);expect((await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',{token:p.data.token,reason:'Synthetic empty mistaken group'})).status).toBe(200);expect(await db.teachingGroup.findMany({where:{id:{not:g.id}},orderBy:{id:'asc'}})).toEqual(peers);expect(await db.teachingGroup.count({where:{active:true}})).toBe(count-1);
 });
 it('blocks cancellation for assignments, rechecks stale peers, requires reason and rolls back audit failure',async()=>{
  const f=await fixture(),g=f.groups[0],p=await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:g.version});expect(p.status).toBe(200);expect((await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',{token:p.data.token,reason:'no'})).status).toBe(400);
  const [student]=await seedEnrolledStudents(f.schoolClass,['Synthetic blocking pupil']),move=await f.a.send('/class-groups/schemes/'+f.schemeId+'/preview','POST',{kind:'MOVE',method:'NONE',studentId:student.id,targetGroupId:f.groups[1].id,date:current(),keepManual:false});await f.a.send('/class-groups/confirm','POST',{token:move.data.token});expect((await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',{token:p.data.token,reason:'Synthetic stale peer'})).status).toBe(409);expect(await db.teachingGroup.count({where:{active:true}})).toBe(2);
 });

 it('rolls back both historical cancellations when audit fails, and binds cancellation to session and CSRF',async()=>{
  const f=await fixture(),g=f.groups[0],p=await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:g.version});expect(p.status).toBe(200);
  const body={token:p.data.token,reason:'Synthetic atomic cancellation'};expect((await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',body,{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send('/group-deletion/'+f.groups[1].id+'/cancel-confirm','POST',body)).status).toBe(403);
  const service=app.get(require('../apps/api/dist/groups').GroupService),record=vi.spyOn(service,'record').mockRejectedValueOnce(new Error('Synthetic cancellation audit unavailable'));const failed=await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',body);record.mockRestore();expect(failed.status).toBe(500);expect(await db.teachingGroup.count({where:{active:true,cancelledAt:null}})).toBe(2);expect((await db.groupScheme.findUnique({where:{id:f.schemeId}})).active).toBe(true);
  const results=await Promise.all([f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',body),f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',body)]);expect(results.map(r=>r.status).sort()).toEqual([200,404]);expect(await db.teachingGroup.count({where:{cancelledAt:{not:null}}})).toBe(2);
 });

});

describe('level workspace: safe cross-class placement and previews',()=>{
 const current=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 const levels=[{name:'Boshlang‘ich',minimum:0,maximum:60},{name:'O‘rta',minimum:61,maximum:80},{name:'Yuqori',minimum:81,maximum:100}];
 async function fixture(size=6){const {a}=await enrolled(),{year,schoolClass}=await studentClass(a,500,'7-A'),subject=(await a.send('/academic/subjects','POST',{code:'LEVEL_EN',name:'Synthetic level subject'})).data;
  const fifth=await fixtures.schoolClass.create({data:{schoolId:'school',...classFields,academicYearId:year.id,code:'5B',grade:5,label:'B',capacity:500}}),outside=await fixtures.schoolClass.create({data:{schoolId:'school',...classFields,academicYearId:year.id,code:'8A',grade:8,label:'A',capacity:500}});
  const pupils=[...await seedEnrolledStudents(schoolClass,Array.from({length:Math.ceil(size/2)},(_,i)=>'Level_'+i)),...await seedEnrolledStudents(fifth,Array.from({length:Math.floor(size/2)},(_,i)=>'Other_'+i))],outsiders=await seedEnrolledStudents(outside,['Outside']);
  const on=await a.send('/level-groups/subjects/'+subject.id,'PATCH',{version:subject.version,levelGroups:true});expect(on.status,JSON.stringify(on.data)).toBe(200);
  const body={yearId:year.id,subjectId:subject.id,classIds:[schoolClass.id,fifth.id],gradeFrom:5,gradeTo:7,capacity:15,levels,method:'MANUAL'};return {a,year,schoolClass,fifth,outside,pupils,outsiders,subject,body};
 }
 async function create(f:any,extra={}){const p=await f.a.send('/level-groups/create-preview','POST',{...f.body,...extra});expect(p.status,JSON.stringify(p.data)).toBe(200);const r=await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId});expect(r.status,JSON.stringify(r.data)).toBe(200);const b=await f.a.send('/level-groups/'+r.data.id+'/board');expect(b.status).toBe(200);return {id:r.data.id,b:b.data,preview:p.data};}
 async function move(f:any,id:string,studentId:string,levelId:string|null,groupId?:string){const p=await f.a.send('/level-groups/'+id+'/preview','POST',{method:'MOVE',date:current(),studentId,levelId,...groupId?{groupId}:{}});expect(p.status,JSON.stringify(p.data)).toBe(200);const r=await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId});expect(r.status,JSON.stringify(r.data)).toBe(200);return p;}
 async function upload(f:any,id:string,rows:string[][],options={date:current()}){const {zipParts,templateParts}=require('../apps/api/dist/teacher-xlsx'),bytes=await zipParts(templateParts(rows,'level-results')),form=new FormData();form.set('file',new Blob([bytes]),'synthetic-results.xlsx');form.set('date',options.date);const r=await domainFixtureFetch(fixtures,base+'/api/level-groups/'+id+'/import',{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf},body:form});return {status:r.status,data:await r.json()};}
 it('creates explicitly selected classes with 2–6 named levels, no teacher requirement and no private fields',async()=>{
  const f=await fixture(),s=await create(f);expect(s.b.classes.map((c:any)=>c.id).sort()).toEqual([f.schoolClass.id,f.fifth.id].sort());expect(s.b.students).toHaveLength(6);expect(s.b.levels).toHaveLength(3);expect(s.b.groups).toHaveLength(3);expect(s.b.groups.every((g:any)=>g.capacity===2&&!g.teacher)).toBe(true);expect(s.b.students.every((p:any)=>!p.groupId)).toBe(true);expect(JSON.stringify(s.b)).not.toMatch(/phone|birthDate|password|schoolId|securityVersion/);
  const meta=await f.a.send('/level-groups/meta/'+f.year.id);expect(meta.data.stats).toEqual({schemes:1,groups:3,assigned:0,unassigned:6});expect(meta.headers.get('cache-control')).toContain('no-store');expect((await f.a.send('/group-directory/search','POST',{type:'LEVEL_GROUP'})).data.total).toBe(3);
 });
 it('validates level names, ranges, subject flag, scope conflicts and extra controlled fields',async()=>{
  const f=await fixture();for(const extra of [{gradeFrom:8,gradeTo:5},{levels:[levels[0]]},{levels:[levels[0],{...levels[1],minimum:60},levels[2]]},{levels:[levels[0],{...levels[1],name:levels[0].name},levels[2]]},{subjectId:randomUUID()},{schoolId:'other'},{capacity:0}])expect((await f.a.send('/level-groups/create-preview','POST',{...f.body,...extra})).status).toBeGreaterThanOrEqual(400);
  await create(f);expect((await f.a.send('/level-groups/create-preview','POST',f.body)).status).toBe(409);const subject=await db.subject.findUnique({where:{id:f.subject.id}});expect((await f.a.send('/level-groups/subjects/'+subject.id,'PATCH',{version:subject.version,levelGroups:false})).status).toBe(409);
  expect((await f.a.send('/group-directory/search','POST',{limit:50})).status).toBe(200);expect((await f.a.send('/group-directory/search','POST',{limit:5000})).status).toBe(400);
 });
 it('moves pupils between levels and groups, retains membership history and never changes their main class',async()=>{
  const f=await fixture(),s=await create(f),student=f.pupils[0],before=await db.classEnrollment.findMany({where:{studentId:student.id}});await move(f,s.id,student.id,s.b.levels[0].id);await move(f,s.id,student.id,s.b.levels[1].id);await move(f,s.id,student.id,null);
  expect(await db.classEnrollment.findMany({where:{studentId:student.id}})).toEqual(before);expect(await db.groupMember.count({where:{studentId:student.id}})).toBe(2);expect(await db.classGroupEvent.count({where:{studentId:student.id}})).toBeGreaterThanOrEqual(2);const b=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(b.students.find((p:any)=>p.id===student.id).groupId).toBeNull();
  expect((await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'MOVE',date:current(),studentId:f.outsiders[0].id,levelId:s.b.levels[0].id})).status).toBe(409);expect((await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'MOVE',date:'2027-05-20',studentId:student.id,levelId:s.b.levels[0].id})).status).toBe(409);
 });
 it('keeps level quota when adding a child, blocks overflow and requires explicit seat reallocation',async()=>{
  const f=await fixture(),s=await create(f),l=s.b.levels[0];await move(f,s.id,f.pupils[0].id,l.id);await move(f,s.id,f.pupils[1].id,l.id);
  expect((await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'MOVE',date:current(),studentId:f.pupils[2].id,levelId:l.id})).status).toBe(409);
  const add=await f.a.send('/level-groups/'+s.id+'/groups','POST',{levelId:l.id});expect(add.status,JSON.stringify(add.data)).toBe(201);expect(add.data.capacityChanges.map((g:any)=>g.capacity)).toEqual([1,1]);expect(add.data.changes).toHaveLength(1);expect((await f.a.send('/level-groups/confirm','POST',{previewId:add.data.previewId})).status).toBe(200);
  const b=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(b.groups.filter((g:any)=>g.levelId===l.id).reduce((n:number,g:any)=>n+g.capacity,0)).toBe(2);
  expect((await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'MOVE',date:current(),studentId:f.pupils[2].id,levelId:l.id})).status).toBe(409);
 });
 it('previews test results with green new, yellow existing and red error rows, then commits only valid changes',async()=>{
  const f=await fixture(),s=await create(f);await move(f,s.id,f.pupils[0].id,s.b.levels[0].id);
  const p=await upload(f,s.id,[[f.pupils[0].studentNo,'1',''],[f.pupils[1].studentNo,'','75'],[f.outsiders[0].studentNo,'2',''],[f.pupils[2].studentNo,'','101'],[f.pupils[1].studentNo,'3',''],[f.pupils[3].studentNo,'1','90']]);expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data).toMatchObject({accepted:1,existing:1,errors:4});expect(p.data.rows.map((r:any)=>r.state)).toEqual(['EXISTS','NEW','ERROR','ERROR','ERROR','ERROR']);expect(await db.groupMember.count()).toBe(1);expect((await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId})).status).toBe(200);expect(await db.groupMember.count()).toBe(2);
  const replay=await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId});expect(replay.data.replayed).toBe(true);const job=await db.levelGroupPreview.findUnique({where:{id:p.data.previewId}});expect(job.encryptedPayload).toBeNull();expect(await db.classGroupEvent.count()).toBeGreaterThanOrEqual(2);
 });
 it('imports 800 valid test results atomically, creates enough groups and retains all class enrollments',async()=>{
  const f=await fixture(800),s=await create(f),before=await db.classEnrollment.count(),rows=f.pupils.map((p:any,i:number)=>[p.studentNo,'',String(i%101)]),p=await upload(f,s.id,rows);expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data.accepted).toBe(800);expect(p.data.errors).toBe(0);expect(p.data.newGroups.length).toBeGreaterThan(0);const r=await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId});expect(r.status,JSON.stringify(r.data)).toBe(200);expect(await db.groupMember.count()).toBe(800);expect(await db.classEnrollment.count()).toBe(before);const b=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(b.students.filter((s:any)=>s.groupId)).toHaveLength(800);for(const g of b.groups)expect(b.students.filter((s:any)=>s.groupId===g.id).length).toBeLessThanOrEqual(g.capacity);
 },60000);
 it('detects changed roster and expired previews, isolates sessions, and rolls back a failed required audit',async()=>{
  const f=await fixture(),p=await f.a.send('/level-groups/create-preview','POST',f.body);expect(p.status).toBe(200);await seedEnrolledStudents(f.fifth,['Added after preview']);expect((await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId})).status).toBe(409);expect(await db.groupScheme.count()).toBe(0);
  const fresh=await f.a.send('/level-groups/create-preview','POST',f.body);await fixtures.levelGroupPreview.update({where:{id:fresh.data.previewId},data:{expiresAt:new Date(Date.now()-1000)}});expect((await f.a.send('/level-groups/confirm','POST',{previewId:fresh.data.previewId})).status).toBe(410);
  const good=await f.a.send('/level-groups/create-preview','POST',f.body),service=app.get(require('../apps/api/dist/groups').GroupService),record=vi.spyOn(service,'record').mockRejectedValueOnce(new Error('Synthetic level audit unavailable'));expect((await f.a.send('/level-groups/confirm','POST',{previewId:good.data.previewId})).status).toBe(500);record.mockRestore();expect(await db.groupScheme.count()).toBe(0);expect(await db.groupLevel.count()).toBe(0);expect((await f.a.send('/level-groups/confirm','POST',{previewId:good.data.previewId})).status).toBe(200);
 });
 it('denies anonymous and non-management roles on metadata, board, import, export and mutations; rejects CSRF',async()=>{
  const f=await fixture(),s=await create(f),anon=new Agent();await anon.prepare();expect((await anon.send('/level-groups/'+s.id+'/board')).status).toBe(401);for(const role of ['TEACHER','ACCOUNTANT','PARENT','STUDENT','ASSISTANT']){const a=await otherRole(role);expect((await a.send('/level-groups/meta/'+f.year.id)).status).toBe(role==='PARENT'?401:403);expect((await a.send('/level-groups/'+s.id+'/board')).status).toBe(role==='PARENT'?401:403);expect((await a.send('/level-groups/'+s.id+'/recommendations')).status).toBe(role==='PARENT'?401:403);expect((await a.send('/level-groups/'+s.id+'/export','POST',{})).status).toBe(role==='PARENT'?401:403);expect((await a.send('/level-groups/create-preview','POST',f.body)).status).toBe(role==='PARENT'?401:403);}
  expect((await f.a.send('/level-groups/create-preview','POST',f.body,{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send('/level-groups/'+randomUUID()+'/board')).status).toBe(404);expect((await f.a.send('/level-groups/confirm','POST',{previewId:randomUUID()})).status).toBe(404);
 });
 it('keeps ungraded pupils unassigned and provides explicit empty recommendations without inventing marks',async()=>{
  const f=await fixture(),s=await create(f,{method:'GRADES'});expect(s.preview.assigned).toBe(0);const p=await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'GRADES',date:current()});expect(p.status,JSON.stringify(p.data)).toBe(200);expect(p.data.changes).toHaveLength(0);expect((await f.a.send('/level-groups/'+s.id+'/recommendations')).data.items).toHaveLength(0);
 });
 it('edits level thresholds with stale protection, keeps pupils placed and locks generated identities in SQL',async()=>{
  const f=await fixture(),s=await create(f);await move(f,s.id,f.pupils[0].id,s.b.levels[0].id);const before=await db.groupMember.findMany(),body={version:(await db.groupScheme.findUnique({where:{id:s.id}})).version,levels:levels.map((l,i)=>({...l,name:'Yangi '+(i+1)}))};expect((await f.a.send('/level-groups/'+s.id,'PATCH',body)).status).toBe(200);expect((await f.a.send('/level-groups/'+s.id,'PATCH',body)).status).toBe(409);expect(await db.groupMember.findMany()).toEqual(before);await expect(fixtures.teachingGroup.update({where:{id:s.b.groups[0].id},data:{code:'FORGED'}})).rejects.toBeDefined();await expect(fixtures.groupScheme.update({where:{id:s.id},data:{gradeTo:11}})).rejects.toBeDefined();
 });
 it('exports text-only minimal XLSX data without contacts or test scores',async()=>{
  const f=await fixture(),s=await create(f),headers={cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf,'content-type':'application/json'},r=await domainFixtureFetch(fixtures,base+'/api/level-groups/'+s.id+'/export',{method:'POST',headers,body:'{}'});expect(r.status).toBe(200);expect(r.headers.get('cache-control')).toContain('no-store');const parts=await readXlsx(Buffer.from(await r.arrayBuffer()));expect(sheetCells(parts['xl/worksheets/sheet1.xml'])).toHaveLength(7);expect(JSON.stringify(parts)).not.toMatch(/phone|birthDate|<f>|<hyperlink/);
 });
 it('copies the last prior-year level without changing the main enrollment',async()=>{
  const f=await fixture(),pupil=f.pupils[0];
  await fixtures.$transaction(async(tx:any)=>{
   const y=await tx.academicYear.create({data:{schoolId:'school',name:'Synthetic previous year',startDate:new Date('2025-09-01'),endDate:new Date('2026-05-31')}}),c=await tx.schoolClass.create({data:{schoolId:'school',...classFields,academicYearId:y.id}}),scheme=await tx.groupScheme.create({data:{schoolId:'school',academicYearId:y.id,subjectId:f.subject.id,mode:'LEVEL_GROUP',workspaceManaged:true,levelManaged:true,gradeFrom:7,gradeTo:7,code:'PREVIOUS_LEVEL',name:'Synthetic previous level',startDate:new Date('2025-09-01'),endDate:new Date('2026-06-01')}});
   const a=await tx.groupLevel.create({data:{schoolId:'school',schemeId:scheme.id,ordinal:1,code:'OLD_D1',name:levels[0].name,minimum:0,maximum:60}}),l=await tx.groupLevel.create({data:{schoolId:'school',schemeId:scheme.id,ordinal:2,code:'OLD_D2',name:levels[1].name,minimum:61,maximum:100}}),plan=await tx.classTeachingPlan.create({data:{schoolId:'school',classId:c.id,subjectId:f.subject.id,schemeId:scheme.id,mode:'LEVEL_GROUP',startDate:new Date('2025-09-01'),endDate:new Date('2026-06-01')}}),g=await tx.teachingGroup.create({data:{schoolId:'school',schemeId:scheme.id,levelId:l.id,code:'OLD_D2_G1',name:levels[1].name+' · 1-guruh',level:l.name,capacity:15,startDate:new Date('2025-09-01'),endDate:new Date('2026-06-01')}}),e=await tx.classEnrollment.create({data:{schoolId:'school',studentId:pupil.id,classId:c.id,startDate:new Date('2025-09-01'),endDate:new Date('2026-06-01')}});await tx.groupMember.create({data:{schoolId:'school',schemeId:scheme.id,groupId:g.id,planId:plan.id,studentId:pupil.id,enrollmentId:e.id,startDate:new Date('2025-09-01'),endDate:new Date('2026-06-01')}});
  });
  const before=await db.classEnrollment.findMany(),s=await create(f,{method:'PREVIOUS'});expect(s.preview.assigned).toBe(1);expect(s.b.students.find((p:any)=>p.id===pupil.id).levelId).toBe(s.b.levels[1].id);expect(await db.classEnrollment.findMany()).toEqual(before);
  const oldGroup=await db.teachingGroup.findFirst({where:{code:'OLD_D2_G1'}}),history=await db.groupMember.findMany({where:{groupId:oldGroup.id}}),archived=await f.a.send('/group-directory/change','POST',{groups:[{id:oldGroup.id,version:oldGroup.version}],archive:true,reason:'Synthetic finished level archive'});expect(archived.status,JSON.stringify(archived.data)).toBe(200);expect(await db.groupMember.findMany({where:{groupId:oldGroup.id}})).toEqual(history);
 });
 it('synchronizes level timetable slots, derives levels from real marks and gives homeroom teachers only their class marks',async()=>{
  const placementDate=current(),lessonDate=scheduleAdd(placementDate,new Date(placementDate+'T00:00:00Z').getUTCDay()===0?1:0);
  const f=await fixture(),s=await create(f),pupil=f.pupils[0];await move(f,s.id,pupil.id,s.b.levels[0].id);
  const t1=await createStaff(f.a,{subjectIds:[f.subject.id]}),t2=await createStaff(f.a,{employeeNo:'SYN_LEVEL_2',subjectIds:[f.subject.id]});await fixtures.staffProfile.update({where:{id:t2.id},data:{userId:teacherId}});await fixtures.schoolClass.update({where:{id:f.schoolClass.id},data:{homeroomTeacherId:t2.id}});
  const groups=(await f.a.send('/level-groups/'+s.id+'/board')).data.groups;for(const [i,g]of groups.slice(0,2).entries()){const r=await f.a.send('/group-directory/change','POST',{groups:[{id:g.id,version:g.version}],teacherId:i?t2.id:t1.id});expect(r.status,JSON.stringify(r.data)).toBe(200);}
  const term=await fixtures.term.create({data:{schoolId:'school',academicYearId:f.year.id,name:'Synthetic level term',order:1,startDate:new Date(current()),endDate:new Date('2027-05-31'),status:'OPEN'}});const end=term.endDate.toISOString().slice(0,10),room=(await f.a.send('/academic/rooms','POST',{code:'LEVEL_ROOM1',name:'Synthetic level room 1',capacity:30,type:'GENERAL'})).data,room2=(await f.a.send('/academic/rooms','POST',{code:'LEVEL_ROOM2',name:'Synthetic level room 2',capacity:30,type:'GENERAL'})).data;
  const bell=await f.a.send('/schedule/times','POST',{academicYearId:f.year.id,name:'Synthetic level times',shift:'MORNING',weekDays:6,startDate:current(),endDate:end,slots:scheduleSlots(6,2)});expect(bell.status,JSON.stringify(bell.data)).toBe(201);const weekday=new Date(lessonDate+'T00:00:00Z').getUTCDay(),slot=bell.data.slots.find((x:any)=>x.weekday===weekday&&x.ordinal===1),other=bell.data.slots.find((x:any)=>x.weekday===weekday&&x.ordinal===2);expect(slot,'Teaching day requires a first bell slot').toBeDefined();expect(other,'Teaching day requires a second bell slot').toBeDefined();const body={termId:term.id,slotId:slot.id,groupId:groups[0].id,roomId:room.id,startDate:current(),endDate:end};
  const lesson=await f.a.send('/schedule/lessons','POST',body);expect(lesson.status,JSON.stringify(lesson.data)).toBe(201);const mismatch=await f.a.send('/schedule/lessons','POST',{...body,slotId:other.id,groupId:groups[1].id,roomId:room2.id});expect(mismatch.status,JSON.stringify(mismatch.data)).toBe(409);expect(mismatch.data.code).toBe('SCHEDULE_LEVEL_SYNC');expect((await f.a.send('/schedule/lessons','POST',{...body,groupId:groups[1].id,roomId:room2.id})).status).toBe(201);
  // Sunday has no bell slots. Advance only the journal's school date to the
  // next teaching day; session time and SQL membership dates remain real.
  const schoolClock=vi.spyOn(require('../apps/api/dist/student-rules'),'schoolToday').mockReturnValue(lessonDate);
  const opened=await f.a.send('/journal/lessons/open','POST',{sourceId:lesson.data.id,date:lessonDate});expect(opened.status,JSON.stringify(opened.data)).toBe(201);const detail=(await f.a.send('/journal/lessons/'+opened.data.id)).data;const saved=await f.a.send('/journal/lessons/'+opened.data.id+'/save','POST',{version:detail.lesson.version,assessmentId:detail.assessments[0].id,topic:'Synthetic level lesson',reason:'Synthetic reviewed level marks',privateNote:'Synthetic private note',marks:[{studentId:pupil.id,score:95,status:'SCORED',comment:'Synthetic private comment',visibleComment:false,version:-1}],attendance:[]});expect(saved.status,JSON.stringify(saved.data)).toBe(201);
  const recommendation=await f.a.send('/level-groups/'+s.id+'/recommendations');expect(recommendation.status).toBe(200);expect(recommendation.data.items.find((v:any)=>v.id===pupil.id).levelId).toBe(s.b.levels[2].id);
  const u=await db.user.findUnique({where:{id:teacherId}}),raw=token();await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:u.securityVersion,expiresAt:new Date(Date.now()+3600000)}});const homeroom=new Agent();await homeroom.prepare();homeroom.cookies.set('maktab_session',raw);const list=await homeroom.send('/level-class-journal/'+term.id+'/classes');expect(list.data.items.map((c:any)=>c.id)).toEqual([f.schoolClass.id]);const grid=await homeroom.send('/level-class-journal/'+term.id+'/grid','POST',{classId:f.schoolClass.id});expect(grid.status,JSON.stringify(grid.data)).toBe(200);expect(grid.data.readonly).toBe(true);expect(grid.data.marks[0].score).toBe(95);expect(JSON.stringify(grid.data)).not.toMatch(/private|comment|phone|birthDate/);expect((await homeroom.send('/level-class-journal/'+term.id+'/grid','POST',{classId:f.fifth.id})).status).toBe(404);
  const g=await db.teachingGroup.findUnique({where:{id:groups[0].id}});expect((await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:g.version})).status).toBe(409);
  const before=await db.journalMark.findMany(),allocation=await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'GRADES',date:lessonDate});expect(allocation.status,JSON.stringify(allocation.data)).toBe(200);expect(allocation.data.changes).toHaveLength(1);
  // A future lesson can be simulated, but SQL correctly forbids future pupil
  // placement. Apply its recommended level as a present-day manual move instead.
  if(lessonDate!==placementDate)schoolClock.mockRestore();
  const applied=lessonDate===placementDate?allocation:await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'MOVE',date:placementDate,studentId:pupil.id,levelId:recommendation.data.items.find((v:any)=>v.id===pupil.id).levelId});
  expect(applied.status,JSON.stringify(applied.data)).toBe(200);expect((await f.a.send('/level-groups/confirm','POST',{previewId:applied.data.previewId})).status).toBe(200);expect(await db.journalMark.findMany()).toEqual(before);
  const placed=await db.groupMember.findFirst({where:{studentId:pupil.id,startDate:{lte:new Date(placementDate)},endDate:{gt:new Date(placementDate)}},select:{group:{select:{levelId:true}}}});expect(placed?.group.levelId).toBe(s.b.levels[2].id);
 });

 it('never reuses level group codes across independent schemes of the same subject',async()=>{
  const f=await fixture(),first=await create(f),second=await create(f,{gradeFrom:8,gradeTo:8,classIds:[f.outside.id]}),all=[...first.b.groups,...second.b.groups];expect(new Set(all.map((g:any)=>g.code)).size).toBe(6);expect(await db.teachingGroup.count()).toBe(6);
 });
 it('generates readable class-scoped codes and uses numeric suffixes when the same scope is recreated',async()=>{
  const f=await fixture(),options={levels:[{...levels[0],maximum:60},{...levels[1],maximum:100}]},s=await create(f,options),before=s.b.groups.map((g:any)=>({id:g.id,code:g.code}));expect(s.b.groups.every((g:any)=>/^LEVEL_EN-5B_7-A-D[12]-G1$/.test(g.code))).toBe(true);
  await cancelGroup(f,s.b.groups[0],true);const fresh=await create(f,options);expect(fresh.b.groups.every((g:any)=>/^LEVEL_EN-5B_7-A-D[12]-G1-2$/.test(g.code))).toBe(true);expect(fresh.b.groups.every((g:any)=>g.code.length<=40)).toBe(true);expect((await db.teachingGroup.findMany({where:{id:{in:before.map((g:any)=>g.id)}},select:{id:true,code:true}})).sort((a:any,b:any)=>a.id.localeCompare(b.id))).toEqual(before.sort((a:any,b:any)=>a.id.localeCompare(b.id)));
  const long=await f.a.send('/academic/subjects','POST',{code:'L'.repeat(40),name:'Synthetic long code'});expect(long.status).toBe(201);expect((await f.a.send('/level-groups/subjects/'+long.data.id,'PATCH',{version:long.data.version,levelGroups:true})).status).toBe(200);const other=await create(f,{...options,subjectId:long.data.id});expect(other.b.groups.every((g:any)=>/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(g.code))).toBe(true);
 });
 it('allows a current linked deputy to create and allocate, then immediately revokes access on leave',async()=>{
  const f=await fixture(),a=await otherRole('ASSISTANT'),session=await db.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session')!)}}),staff=await fixtures.staffProfile.create({data:{schoolId:'school',userId:session.userId,employeeNo:'LEVEL_DEPUTY',lastName:'Synthetic',firstName:'Deputy',staffType:'OIBDO',employmentStatus:'ACTIVE',kind:'STAFF',position:'Deputy',startDate:new Date('2026-09-01')}});
  expect((await a.send('/level-groups/years')).status).toBe(200);const s=await create({...f,a});await move({...f,a},s.id,f.pupils[0].id,s.b.levels[0].id);expect(await db.classGroupEvent.count({where:{actorId:session.userId}})).toBeGreaterThan(0);await fixtures.staffProfile.update({where:{id:staff.id},data:{employmentStatus:'ON_LEAVE'}});expect((await a.send('/level-groups/'+s.id+'/board')).status).toBe(403);expect((await a.send('/level-groups/years')).status).toBe(403);
 });

 async function cancelGroup(f:any,g:any,hard=false){const prefix='/group-deletion/'+g.id,p=await f.a.send(prefix+(hard?'/preview':'/cancel-preview'),'POST',{version:g.version});expect(p.status,JSON.stringify(p.data)).toBe(200);const result=await f.a.send(prefix+(hard?'/confirm':'/cancel-confirm'),'POST',{token:p.data.token,reason:'Synthetic level cancellation'});expect(result.status,JSON.stringify(result.data)).toBe(200);return {preview:p.data,result:result.data};}
 async function allocation(f:any,id:string,body:any){const p=await f.a.send('/level-groups/'+id+'/preview','POST',{date:current(),...body});expect(p.status,JSON.stringify(p.data)).toBe(200);const r=await f.a.send('/level-groups/confirm','POST',{previewId:p.data.previewId});expect(r.status,JSON.stringify(r.data)).toBe(200);return p.data;}
 it('excludes unselected parallel classes and validates exact class IDs without silently expanding the range',async()=>{
  const f=await fixture(),parallel=await fixtures.schoolClass.create({data:{schoolId:'school',...classFields,academicYearId:f.year.id,code:'5A',grade:5,label:'A',capacity:30}}),pupils=await seedEnrolledStudents(parallel,['Not selected']);
  for(const classIds of [undefined,[],[f.fifth.id,f.fifth.id],[f.outside.id],[randomUUID()]])expect((await f.a.send('/level-groups/create-preview','POST',{...f.body,classIds})).status).toBeGreaterThanOrEqual(400);
  const s=await create(f);expect(s.b.classes.map((c:any)=>c.id)).not.toContain(parallel.id);expect(s.b.students.map((p:any)=>p.id)).not.toContain(pupils[0].id);
  const invalid=await upload(f,s.id,[[pupils[0].studentNo,'1','']]);expect(invalid.data.errors).toBe(1);expect(invalid.data.accepted).toBe(0);expect(invalid.data.rows[0].name).toBe('—');
  await expect(fixtures.groupScheme.update({where:{id:s.id},data:{levelClassIds:[parallel.id]}})).rejects.toBeDefined();
 });
 it('enforces the actual selected pupil budget in previews, SQL and legacy capacity editors',async()=>{
  const f=await fixture();expect((await f.a.send('/level-groups/create-preview','POST',{...f.body,levels:levels.map(l=>({...l,seats:3}))})).status).toBe(409);const s=await create(f),g=s.b.groups[0];
  expect((await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'BUDGET',date:current(),quotas:s.b.levels.map((l:any)=>({levelId:l.id,seats:3}))})).status).toBe(409);
  expect((await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'BUDGET',date:current(),quotas:s.b.levels.map((l:any)=>({levelId:s.b.levels[0].id,seats:1}))})).status).toBe(400);
  expect((await f.a.send('/group-directory/change','POST',{groups:[{id:g.id,version:g.version}],capacity:20})).status).toBe(409);
  await expect(fixtures.teachingGroup.update({where:{id:g.id},data:{capacity:20}})).rejects.toBeDefined();
  await expect(fixtures.groupLevel.update({where:{id:s.b.levels[0].id},data:{seats:20}})).rejects.toBeDefined();
  expect((await db.teachingGroup.findUnique({where:{id:g.id}})).capacity).toBe(2);
 });
 it('splits eighteen allocated seats into nine plus nine with minimum movements and immutable history',async()=>{
  const f=await fixture(18),s=await create(f,{capacity:30,levels:levels.map((l,i)=>({...l,seats:i?0:18}))}),l=s.b.levels[0];
  const imported=await upload(f,s.id,f.pupils.map((p:any)=>[p.studentNo,'1','']));expect(imported.status,JSON.stringify(imported.data)).toBe(200);expect((await f.a.send('/level-groups/confirm','POST',{previewId:imported.data.previewId})).status).toBe(200);
  const before=await db.classEnrollment.findMany(),p=await allocation(f,s.id,{method:'ADD_GROUP',levelId:l.id});expect(p.capacityChanges.map((g:any)=>g.capacity)).toEqual([9,9]);expect(p.changes).toHaveLength(9);
  const b=(await f.a.send('/level-groups/'+s.id+'/board')).data,groups=b.groups.filter((g:any)=>g.levelId===l.id);expect(groups.map((g:any)=>g.capacity)).toEqual([9,9]);expect(groups.map((g:any)=>b.students.filter((s:any)=>s.groupId===g.id).length)).toEqual([9,9]);expect(await db.classEnrollment.findMany()).toEqual(before);expect(await db.groupMember.count()).toBe(27);
 });
 it('retains at least two active levels, cancels the last pair atomically and reopens the class-subject scope',async()=>{
  const f=await fixture(),s=await create(f),first=await cancelGroup(f,s.b.groups.find((g:any)=>g.levelId===s.b.levels[1].id),true);expect(first.preview.remainingLevels).toBe(2);expect((await f.a.send('/level-groups/'+s.id+'/board')).data.levels.map((l:any)=>l.ordinal)).toEqual([1,3]);
  const b=(await f.a.send('/level-groups/'+s.id+'/board')).data;await move(f,s.id,f.pupils[0].id,b.levels[0].id);const pair=b.groups.find((g:any)=>g.levelId===b.levels[1].id);
  expect((await f.a.send('/group-deletion/'+pair.id+'/cancel-preview','POST',{version:pair.version})).status).toBe(409);expect(await db.teachingGroup.count({where:{schemeId:s.id,active:true}})).toBe(2);
  await move(f,s.id,f.pupils[0].id,null);const fresh=(await f.a.send('/level-groups/'+s.id+'/board')).data,result=await cancelGroup(f,fresh.groups.find((g:any)=>g.id===pair.id));expect(result.result.schemeDeleted).toBe(true);expect(result.preview.groups).toHaveLength(2);expect(result.preview.removedLevels).toHaveLength(2);expect(await db.groupMember.count()).toBe(1);expect(await db.classGroupEvent.count()).toBeGreaterThan(0);expect(await db.groupLevel.count({where:{schemeId:s.id,active:true}})).toBe(0);expect((await db.groupScheme.findUnique({where:{id:s.id}})).active).toBe(false);
  const next=await create(f);expect(next.id).not.toBe(s.id);expect(new Set([...next.b.groups,...fresh.groups].map((g:any)=>g.code)).size).toBe(next.b.groups.length+fresh.groups.length);
 });
 it('deletes an unused child without removing its level, redistributes its existing seats and blocks bypasses',async()=>{
  const f=await fixture(18),s=await create(f),l=s.b.levels[0];await allocation(f,s.id,{method:'ADD_GROUP',levelId:l.id});await allocation(f,s.id,{method:'ADD_GROUP',levelId:s.b.levels[1].id});const other=await db.teachingGroup.findMany({where:{schemeId:s.id,levelId:s.b.levels[1].id,active:true},orderBy:{id:'asc'}});await fixtures.$transaction(async(tx:any)=>{await tx.teachingGroup.update({where:{id:other[0].id},data:{capacity:2}});await tx.teachingGroup.update({where:{id:other[1].id},data:{capacity:4}});});let b=(await f.a.send('/level-groups/'+s.id+'/board')).data;
  const child=b.groups.find((g:any)=>g.levelId===l.id),done=await cancelGroup(f,child,true);expect(done.preview.removedLevels).toHaveLength(0);expect(done.preview.capacityChanges[0].capacity).toBe(6);b=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(b.levels).toHaveLength(3);expect(b.groups.filter((g:any)=>g.levelId===l.id)).toHaveLength(1);expect(other.map((g:any)=>b.groups.find((x:any)=>x.id===g.id).capacity)).toEqual([2,4]);
  const remaining=b.groups.find((g:any)=>g.levelId===l.id);await expect(fixtures.teachingGroup.update({where:{id:remaining.id},data:{active:false}})).rejects.toBeDefined();expect((await f.a.send('/group-directory/change','POST',{groups:[{id:remaining.id,version:remaining.version}],archive:true,reason:'Synthetic bypass'})).status).toBe(409);await allocation(f,s.id,{method:'ADD_GROUP',levelId:l.id});const after=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(other.map((g:any)=>after.groups.find((x:any)=>x.id===g.id).capacity)).toEqual([2,4]);
 });
 it('invalidates cancellation when membership is added after preview and serializes simultaneous last-pair requests',async()=>{
  const f=await fixture(),s=await create(f,{levels:[{...levels[0],maximum:60},{...levels[1],maximum:100}]}),g=s.b.groups[0],p=await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:g.version});expect(p.status).toBe(200);await move(f,s.id,f.pupils[0].id,s.b.levels[1].id);expect((await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',{token:p.data.token,reason:'Synthetic stale request'})).status).toBe(409);expect(await db.teachingGroup.count({where:{schemeId:s.id,active:true}})).toBe(2);
  await move(f,s.id,f.pupils[0].id,null);const b=(await f.a.send('/level-groups/'+s.id+'/board')).data,pair=await f.a.send('/group-deletion/'+b.groups[0].id+'/cancel-preview','POST',{version:b.groups[0].version}),body={token:pair.data.token,reason:'Synthetic parallel cancellation'},results=await Promise.all([f.a.send('/group-deletion/'+b.groups[0].id+'/cancel-confirm','POST',body),f.a.send('/group-deletion/'+b.groups[0].id+'/cancel-confirm','POST',body)]);expect(results.filter(r=>r.status===200)).toHaveLength(1);expect(results.every(r=>[200,404,409].includes(r.status))).toBe(true);expect(await db.teachingGroup.count({where:{schemeId:s.id,active:true}})).toBe(0);
 });
 it('shrinks only spare seats on pupil departure and keeps membership history',async()=>{
  const f=await fixture(5),newcomer=await newPupil(f.a,f.schoolClass.id,{admissionDate:current()}),s=await create(f),before=await db.groupCapacityHistory.count();await move(f,s.id,newcomer.id,s.b.levels[0].id);
  const row=(await f.a.send('/students/directory/'+newcomer.id)).data,pupil=await db.student.findUnique({where:{id:newcomer.id}}),result=await f.a.send('/students/directory/'+newcomer.id,'PATCH',pupilEdit({...row,...pupil,birthDate:pupil.birthDate.toISOString(),enrollments:newcomer.enrollments,guardians:newcomer.guardians},{status:'WITHDRAWN',departureDate:current(),classId:f.schoolClass.id,admissionDate:current()}));expect(result.status,JSON.stringify(result.data)).toBe(200);
  const b=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(b.students).toHaveLength(5);expect(b.groups.reduce((n:number,g:any)=>n+g.capacity,0)).toBe(5);expect(await db.groupMember.count()).toBe(1);expect(await db.groupCapacityHistory.count()).toBeGreaterThan(before);
 });

 it('cancels one of four levels, keeps three intact and prevents reactivation of cancelled definitions',async()=>{
  const f=await fixture(),four=[{name:'Birinchi',minimum:0,maximum:25},{name:'Ikkinchi',minimum:26,maximum:50},{name:'Uchinchi',minimum:51,maximum:75},{name:'To‘rtinchi',minimum:76,maximum:100}],s=await create(f,{levels:four}),g=s.b.groups.find((g:any)=>g.levelId===s.b.levels[1].id),done=await cancelGroup(f,g);expect(done.preview.remainingLevels).toBe(3);expect(done.result.remaining).toBe(3);const b=(await f.a.send('/level-groups/'+s.id+'/board')).data;expect(b.levels.map((l:any)=>l.ordinal)).toEqual([1,3,4]);expect(b.groups.reduce((n:number,g:any)=>n+g.capacity,0)).toBeLessThanOrEqual(f.pupils.length);await expect(fixtures.groupLevel.update({where:{id:s.b.levels[1].id},data:{active:true,cancelledAt:null,cancellationReason:null}})).rejects.toBeDefined();expect(await db.teachingGroup.count({where:{schemeId:s.id,active:true}})).toBe(3);
 });
 it('retains ended teacher history on cancellation and rolls back all changes when the required audit fails',async()=>{
  const f=await fixture(),s=await create(f),g=s.b.groups[0],t=await createStaff(f.a,{subjectIds:[f.subject.id]});const before=new Date(new Date(current()).getTime()-86400000);await fixtures.groupTeacherAssignment.create({data:{schoolId:'school',groupId:g.id,teacherId:t.id,startDate:before,endDate:new Date(current())}});const fresh=await db.teachingGroup.findUnique({where:{id:g.id}}),p=await f.a.send('/group-deletion/'+g.id+'/cancel-preview','POST',{version:fresh.version});expect(p.status,JSON.stringify(p.data)).toBe(200);
  const service=app.get(require('../apps/api/dist/groups').GroupService),record=vi.spyOn(service,'record').mockRejectedValueOnce(new Error('Synthetic cancellation audit failure'));const body={token:p.data.token,reason:'Synthetic cancelled mistake'},failed=await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',body);record.mockRestore();expect(failed.status).toBe(500);expect((await db.teachingGroup.findUnique({where:{id:g.id}})).active).toBe(true);expect((await db.groupLevel.findUnique({where:{id:g.levelId}})).active).toBe(true);expect((await f.a.send('/group-deletion/'+g.id+'/cancel-confirm','POST',body)).status).toBe(200);expect(await db.groupTeacherAssignment.count({where:{groupId:g.id}})).toBe(1);
 });
 it('supports zero-seat empty levels and allows independent schemes for different selected parallels',async()=>{
  const f=await fixture(0),s=await create(f,{classIds:[f.schoolClass.id]}),next=await create(f,{classIds:[f.fifth.id]});expect(s.b.students).toHaveLength(0);expect(s.b.groups.every((g:any)=>g.capacity===0)).toBe(true);expect(next.b.students).toHaveLength(0);expect(s.id).not.toBe(next.id);const add=await f.a.send('/level-groups/'+s.id+'/preview','POST',{method:'ADD_GROUP',date:current(),levelId:s.b.levels[0].id});expect(add.status).toBe(409);
 });

});

describe('parent directory: private contacts, immutable relationships and confirmed cabinets',()=>{
 it('migrates legacy duplicate telephones without auto-merging, deleting or changing their contacts',()=>{expect(parentMigrationPreserved).toBe(true);});
 async function fixture(){const {a}=await enrolled(),{schoolClass}=await studentClass(a),students=await seedEnrolledStudents(schoolClass,['Synthetic_One','Synthetic_Two']);return {a,schoolClass,students};}
 const body=(extra:Record<string,unknown>={})=>({...guardianBody,phone:'+998900008888',secondaryPhone:'',email:'',telegram:'',language:'UZ',children:[],openCabinet:false,...extra});
 async function create(f:any,extra:Record<string,unknown>={}){const result=await f.a.send('/parents','POST',body({...extra,openCabinet:false}));expect(result.status,JSON.stringify(result.data)).toBe(201);let p=(await f.a.send('/parents/'+result.data.id)).data;if(extra.openCabinet){for(const child of p.children){const updated=await f.a.send('/parents/'+p.id+'/children/'+child.linkId+'/edit','POST',{version:p.version,studentId:child.id,relationship:child.relationship,contractOwner:child.contractOwner,notifications:true,cabinetAccess:true,livesWithChild:true,accessReason:'Synthetic school custody confirmation'});expect(updated.status,JSON.stringify(updated.data)).toBe(201);p=(await f.a.send('/parents/'+p.id)).data}expect((await f.a.send('/parents/'+p.id+'/cabinet','POST',{version:p.version,blocked:false,reason:'Synthetic confirmed cabinet opening'})).status).toBe(201);p=(await f.a.send('/parents/'+p.id)).data}return p;}
 it('denies anonymous data and all unauthorized roles, spoofed fields and CSRF',async()=>{
  const a=new Agent();await a.prepare();for(const path of ['/parents/meta','/parents/'+randomUUID()])expect((await a.send(path)).status).toBe(401);expect((await a.send('/parents/search','POST',{})).status).toBe(401);
  for(const role of ['STUDENT','ASSISTANT','TEACHER']){const denied=await otherRole(role);expect((await denied.send('/parents/meta')).status).toBe(403);expect((await denied.send('/parents/search','POST',{})).status).toBe(403);expect((await denied.send('/parents','POST',body())).status).toBe(403);}
  const f=await fixture();expect((await f.a.send('/parents/search','POST',{schoolId:'other'})).status).toBe(400);expect((await f.a.send('/parents','POST',body({guardianNo:'par9999'}))).status).toBe(400);expect((await f.a.send('/parents','POST',body(),{'x-csrf-token':''})).status).toBe(403);
 });
 it('deduplicates siblings by telephone on student creation without editing contacts or granting access',async()=>{
  const {a}=await enrolled();const one=await createStudent(a),two=await createStudent(a,{firstName:'Synthetic sibling'});const links=await db.studentGuardian.findMany({where:{studentId:{in:[one.id,two.id]}}});expect(new Set(links.map((l:any)=>l.guardianId)).size).toBe(1);const parent=await db.guardian.findUnique({where:{id:links[0].guardianId}});expect(parent.guardianNo).toBe('par0001');expect(parent.userId).toBeNull();expect(links.every((l:any)=>!l.financialAccess&&!l.notifications)).toBe(true);expect((await a.send('/parents','POST',body({phone:guardianBody.phone}))).status).toBe(409);
 });
 it('stores child relationship and contract ownership on separate links and includes probation pupils',async()=>{
  const f=await fixture();await fixtures.student.update({where:{id:f.students[1].id},data:{status:'PROBATION'}});
  const p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER',contractOwner:true},{studentId:f.students[1].id,relationship:'GUARDIAN',contractOwner:false}]});expect(p.count).toBe(2);expect(p.active).toBe(true);expect(p.children.map((c:any)=>c.relationship).sort()).toEqual(['FATHER','GUARDIAN']);expect(p.children.filter((c:any)=>c.contractOwner)).toHaveLength(1);expect(p.children.every((c:any)=>c.attendance===null&&c.average===null)).toBe(true);
  const list=await f.a.send('/parents/search','POST',{q:'Synthetic_Two'});expect(list.data.items.some((g:any)=>g.id===p.id)).toBe(true);expect((await f.a.send('/parents/search','POST',{quick:'MULTIPLE'})).data.items.map((g:any)=>g.id)).toEqual([p.id]);expect((await f.a.send('/parents/'+p.id+'/delete','POST',{version:p.version,reason:'Synthetic mistake correction'})).status).toBe(409);
 });
 it('offers explicit reuse and closes each relationship without erasing historical links',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}]});expect((await f.a.send('/parents','POST',body({children:[{studentId:f.students[1].id,relationship:'FATHER'}]}))).status).toBe(409);
  expect((await f.a.send('/parents','POST',body({existingId:p.id,children:[{studentId:f.students[1].id,relationship:'GUARDIAN'}]}))).status).toBe(201);const detail=(await f.a.send('/parents/'+p.id)).data;expect(detail.count).toBe(2);expect(await db.guardian.count({where:{phone:body().phone}})).toBe(1);
  const result=await f.a.send('/parents/'+p.id+'/children/'+detail.children[0].linkId+'/unlink','POST',{version:detail.version,reason:'Synthetic link correction'});expect(result.status).toBe(201);expect((await db.studentGuardian.findUnique({where:{id:detail.children[0].linkId}})).validTo).not.toBeNull();expect((await f.a.send('/parents/'+p.id)).data.children).toHaveLength(2);
 });
 it('scopes class teachers to name and phone only, including search, counts, profile and exports',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}],email:'private@example.invalid',telegram:'@private_parent'}),teacher=await otherRole('TEACHER'),session=await db.session.findUnique({where:{tokenHash:digest(teacher.cookies.get('maktab_session')!)}}),staff=await fixtures.staffProfile.create({data:{schoolId:'school',userId:session.userId,lastName:'Synthetic',firstName:'Teacher',startDate:new Date('2026-09-01'),employeeNo:'PARENT_CLASS_TEACHER',kind:'TEACHER',position:'Teacher'}});await fixtures.schoolClass.update({where:{id:f.schoolClass.id},data:{homeroomTeacherId:staff.id}});
  const rows=await teacher.send('/parents/search','POST',{});expect(rows.status).toBe(201);expect(rows.data.stats).toBeUndefined();const row=rows.data.items.find((x:any)=>x.id===p.id);expect(Object.keys(row).sort()).toEqual(['id','name','phone']);expect(JSON.stringify(rows.data)).not.toContain('private@example');expect((await teacher.send('/parents/'+p.id)).status).toBe(403);expect((await teacher.send('/parents/search','POST',{quick:'DUPLICATES'})).status).toBe(403);
  await fixtures.schoolClass.update({where:{id:f.schoolClass.id},data:{homeroomTeacherId:null}});expect((await teacher.send('/parents/search','POST',{})).status).toBe(403);
 });
 it('projects accountants to finance summaries and rejects edits or private contacts',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}],email:'secret@example.invalid'}),accountant=await otherRole('ACCOUNTANT'),list=await accountant.send('/parents/search','POST',{});expect(list.status).toBe(201);const row=list.data.items.find((x:any)=>x.id===p.id);expect(Object.keys(row).sort()).toEqual(['finance','guardianNo','id','name']);expect(row.finance.debt).toBe('0.00');const detail=(await accountant.send('/parents/'+p.id)).data;expect(detail.phone).toBeUndefined();expect(detail.children).toBeUndefined();expect(detail.preferences).toBeUndefined();expect((await accountant.send('/parents/'+p.id+'/preferences','POST',{version:p.version,attendance:false,grades:false,payments:false,announcements:false,marketing:false})).status).toBe(403);
 });
 it('rejects foreign school IDs, linked deletion and immutable code/history tampering',async()=>{
  const f=await fixture();const service=app.get(require('../apps/api/dist/parent-directory').ParentDirectoryService),p0=await create(f),session=await db.session.findUnique({where:{tokenHash:digest(f.a.cookies.get('maktab_session')!)}}),u=await db.user.findUnique({where:{id:session.userId}});await expect(service.target(db,{actor:{id:u.id,schoolId:'other-school',role:u.role,name:u.name,securityVersion:u.securityVersion},sessionId:session.id},p0.id)).rejects.toMatchObject({status:404});expect((await f.a.send('/parents/'+randomUUID())).status).toBe(404);expect((await f.a.send('/parents/resend','POST',{ids:[randomUUID()]})).status).toBe(404);
  const p=await create(f,{phone:'+998900008889'});expect((await f.a.send('/parents/'+p.id+'/delete','POST',{version:p.version,reason:'Created by mistake'})).status).toBe(201);expect((await f.a.send('/parents/'+p.id)).status).toBe(404);await expect(db.$executeRaw`UPDATE "Guardian" SET "guardianNo"='par9999' WHERE id=${p.id}::uuid`).rejects.toBeDefined();await expect(db.$executeRaw`UPDATE "ParentActivity" SET action='FORGED'`).rejects.toBeDefined();await expect(db.$executeRaw`SELECT * FROM "GuardianNumberCounter"`).rejects.toBeDefined();
 });
 it('closes public SMS login uniformly for known and unknown parent phones',async()=>{const a=new Agent();await a.prepare();const one=await a.send('/auth/parent/request','POST',{phone:'+998900008888'}),two=await a.send('/auth/parent/request','POST',{phone:'+998900009999'});expect(one.status).toBe(410);expect(two.status).toBe(410);expect(one.data).toEqual(two.data);expect((await a.send('/auth/parent/verify','POST',{phone:'+998900008888',code:'123456'})).status).toBe(410);expect(await db.parentOtp.count()).toBe(0)});
 it('never re-enables SMS login through the old environment switch',async()=>{const prior=process.env.PARENT_SMS_LOGIN;process.env.PARENT_SMS_LOGIN='1';try{const a=new Agent();await a.prepare();expect((await a.send('/auth/parent/request','POST',{phone:'+998900008888'})).status).toBe(410);expect((await a.send('/auth/parent/verify','POST',{phone:'+998900008888',code:'123456'})).status).toBe(410);expect(a.cookies.get('maktab_session')).toBeUndefined();expect(await db.parentOtp.count()).toBe(0)}finally{if(prior===undefined)delete process.env.PARENT_SMS_LOGIN;else process.env.PARENT_SMS_LOGIN=prior}});
 it('versions link edits and merges without erasing history or leaving a child without its primary contact',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}]}),source=await create(f,{phone:'+998900008889',children:[{studentId:f.students[1].id,relationship:'GUARDIAN',contractOwner:true}]}),oldLink=p.children[0].linkId;
  expect((await f.a.send('/parents/'+p.id+'/children/'+oldLink+'/edit','POST',{version:p.version,studentId:f.students[0].id,relationship:'MOTHER',contractOwner:true,notifications:false})).status).toBe(201);expect((await db.studentGuardian.findUnique({where:{id:oldLink}})).validTo).not.toBeNull();const edited=(await f.a.send('/parents/'+p.id)).data;expect(edited.children[0].relationship).toBe('MOTHER');expect(edited.children[0].notifications).toBe(false);
  const merged=await f.a.send('/parents/'+p.id+'/merge','POST',{version:edited.version,sourceId:source.id,sourceVersion:source.version,reason:'Same synthetic person verified'});expect(merged.status,JSON.stringify(merged.data)).toBe(201);const after=(await f.a.send('/parents/'+p.id)).data;expect(after.count).toBe(2);expect((await db.guardian.findUnique({where:{id:source.id}})).mergedIntoId).toBe(p.id);expect((await f.a.send('/parents/'+source.id)).status).toBe(404);expect(await db.studentGuardian.count({where:{guardianId:source.id}})).toBe(1);expect(await db.studentGuardian.count({where:{guardianId:source.id,validTo:null}})).toBe(0);expect((await f.a.send('/parents/'+p.id+'/merge','POST',{version:edited.version,sourceId:source.id,sourceVersion:source.version,reason:'Repeated request rejected'})).status).not.toBe(201);
 });
 it('rejects stale/parallel edits, duplicate telephone mutation and duplicate contract owners atomically',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER',contractOwner:true}]}),other=await create(f,{phone:'+998900008889'}),input={...body(),version:p.version};delete (input as any).children;delete (input as any).openCabinet;
  const both=await Promise.all([f.a.send('/parents/'+p.id,'PATCH',input),f.a.send('/parents/'+p.id,'PATCH',input)]);expect(both.map(r=>r.status).sort()).toEqual([200,409]);const before=await db.studentGuardian.count();expect((await f.a.send('/parents/'+other.id+'/children','POST',{version:other.version,studentId:f.students[0].id,relationship:'MOTHER',contractOwner:true})).status).toBe(409);expect(await db.studentGuardian.count()).toBe(before);expect((await f.a.send('/parents/'+other.id,'PATCH',{...input,version:other.version,phone:p.phone})).status).toBe(409);
 });
 it('cannot authenticate with a legacy unconsumed OTP and revokes it on phone correction',async()=>{const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}],openCabinet:true}),g=await db.guardian.findUnique({where:{id:p.id}}),u=await db.user.findUnique({where:{id:g.userId}}),id=randomUUID(),code='123456',phone=body().phone;await fixtures.parentOtp.create({data:{id,guardianId:p.id,schoolId:'school',phoneHash:digest('parent-phone:'+phone),codeHash:digest('parent-code:'+id+':'+code),securityVersion:u.securityVersion,expiresAt:new Date(Date.now()+300000)}});const a=new Agent();await a.prepare();expect((await a.send('/auth/parent/verify','POST',{phone,code})).status).toBe(410);expect(a.cookies.get('maktab_session')).toBeUndefined();expect((await f.a.send('/parents/'+p.id,'PATCH',{...guardianBody,phone:'+998900008887',language:'UZ',version:p.version})).status).toBe(200);expect((await fixtures.parentOtp.findUnique({where:{id}})).consumedAt).not.toBeNull()});
 it('rolls back contacts and relationships when the mandatory audit is rejected',async()=>{
  const f=await fixture(),before=await db.guardian.count();await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT parent_audit_reject CHECK(action<>\'PARENT_CREATED\') NOT VALID');try{expect((await f.a.send('/parents','POST',body({children:[{studentId:f.students[0].id,relationship:'FATHER'}]}))).status).toBe(500);expect(await db.guardian.count()).toBe(before);expect(await db.studentGuardian.count()).toBe(2);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT parent_audit_reject');}
 });
 it('exports only the selected authorized fields and denies hidden-field filters on finance/teacher exports',async()=>{
  const f=await fixture(),p=await create(f,{email:'private-parent@example.invalid',children:[{studentId:f.students[0].id,relationship:'FATHER'}]}),cookie=[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),response=await domainFixtureFetch(fixtures,base+'/api/parents/export',{method:'POST',headers:{cookie,origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf,'content-type':'application/json'},body:JSON.stringify({ids:[p.id]})});expect(response.status).toBe(201);expect(response.headers.get('cache-control')).toBe('no-store');const sheets=await readXlsx(Buffer.from(await response.arrayBuffer()));expect(JSON.stringify(sheets)).toContain(p.guardianNo);expect(JSON.stringify(sheets)).not.toMatch(/codeHash|phoneHash|userId/);
  const accountant=await otherRole('ACCOUNTANT');expect((await accountant.send('/parents/export','POST',{cabinet:'BLOCKED'})).status).toBe(403);expect((await accountant.send('/parents/search','POST',{q:p.phone})).data.total).toBe(0);expect((await f.a.send('/parents/export','POST',{ids:[randomUUID()]})).status).toBe(404);
 });
 it('honors parent announcement preferences and allows password login for an explicitly confirmed custodian',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}],openCabinet:true}),g=await db.guardian.findUnique({where:{id:p.id}}),u=await db.user.findUnique({where:{id:g.userId}}),admin=await db.user.findUnique({where:{id:directorId}});await fixtures.user.update({where:{id:u.id},data:{passwordHash:admin.passwordHash}});const anon=new Agent();await anon.prepare();const signedIn=await anon.send('/auth/login','POST',{login:u.login,password});expect(signedIn.status,JSON.stringify(signedIn.data)).toBe(201);expect((await anon.send('/auth/me')).data.role).toBe('PARENT');expect(await db.challenge.count({where:{userId:u.id}})).toBe(0);

  const draft={requestKey:randomUUID(),kind:'MESSAGE',channel:'PLATFORM',title:'Synthetic parent message',body:'Private synthetic message',audience:{type:'SELECTED',profileKind:'GUARDIAN',ids:[p.id]},publishAt:new Date().toISOString(),pinned:false};expect((await f.a.send('/community/communications/preview','POST',draft)).data.recipients).toBe(1);expect((await f.a.send('/parents/'+p.id+'/preferences','POST',{version:p.version,attendance:true,grades:true,payments:true,announcements:false,marketing:true})).status).toBe(201);expect((await f.a.send('/community/communications/preview','POST',draft)).status).toBe(404);
 });
 it('evaluates current child access using database instants in UTC and Tashkent sessions',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'}],openCabinet:true});for(const zone of ['UTC','Asia/Tashkent'])await db.$transaction(async(tx:any)=>{await tx.$queryRaw`SELECT set_config('TimeZone',${zone},true)`;const [row]=await tx.$queryRaw`SELECT parent_has_current_child(${p.id}::uuid,'school') AS allowed`;expect(row.allowed).toBe(true);});
 });
 it('rejects parallel verification of retired SMS codes without issuing a parent session',async()=>{const a=new Agent(),b=new Agent();await a.prepare();await b.prepare();const result=await Promise.all([a.send('/auth/parent/verify','POST',{phone:'+998900008888',code:'123456'}),b.send('/auth/parent/verify','POST',{phone:'+998900008888',code:'123456'})]);expect(result.map(r=>r.status)).toEqual([410,410]);expect(a.cookies.get('maktab_session')).toBeUndefined();expect(b.cookies.get('maktab_session')).toBeUndefined()});
 it('keeps foreign school parents, students, counters and export selections outside all endpoints',async()=>{
  const f=await fixture(),p=await create(f);await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');const schoolId='parent-other-school';
  try{await fixtures.school.create({data:{id:schoolId}});const foreign=await fixtures.guardian.create({data:{schoolId,...guardianBody,firstName:'Foreign private guardian',phone:'+998900009998'}}),student=await fixtures.student.create({data:{schoolId,...studentBody,birthDate:new Date(studentBody.birthDate),status:'ACTIVE'}});expect((await f.a.send('/parents/'+foreign.id)).status).toBe(404);expect((await f.a.send('/parents/lookup-phone','POST',{phone:foreign.phone})).data.items).toEqual([]);expect((await f.a.send('/parents/resend','POST',{ids:[foreign.id]})).status).toBe(404);expect((await f.a.send('/parents/export','POST',{ids:[foreign.id]})).status).toBe(404);expect((await f.a.send('/parents/'+p.id+'/children','POST',{version:p.version,studentId:student.id,relationship:'FATHER'})).status).toBe(404);expect((await f.a.send('/parents/'+p.id+'/merge','POST',{version:p.version,sourceId:foreign.id,sourceVersion:0,reason:'Must never cross a school'})).status).toBe(404);expect(JSON.stringify((await f.a.send('/parents/search','POST',{q:'Foreign private'})).data)).not.toContain('Foreign private guardian');}
  finally{await migration.query('DELETE FROM "Guardian" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "GuardianNumberCounter" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "Student" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "StudentNumberCounter" WHERE "schoolId"=$1',[schoolId]);await migration.query('DELETE FROM "School" WHERE id=$1',[schoolId]);await migration.query('ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK(id=\'school\')');}
 });
 it('automatically closes departed children while preserving siblings and prior cabinet blocks',async()=>{
  const f=await fixture(),p=await create(f,{children:[{studentId:f.students[0].id,relationship:'FATHER'},{studentId:f.students[1].id,relationship:'FATHER'}]});await fixtures.student.update({where:{id:f.students[0].id},data:{status:'WITHDRAWN',departureDate:new Date('2026-10-28')}});const after=(await f.a.send('/parents/'+p.id)).data;expect(after.active).toBe(true);expect(after.count).toBe(1);expect(after.children.find((c:any)=>c.id===f.students[0].id).current).toBe(false);await fixtures.student.update({where:{id:f.students[1].id},data:{status:'WITHDRAWN',departureDate:new Date('2026-10-28')}});const last=(await f.a.send('/parents/'+p.id)).data;expect(last.active).toBe(false);expect(last.cabinet).toBe('BLOCKED');expect(last.children).toHaveLength(2);expect(await db.studentGuardian.count({where:{guardianId:p.id,validTo:null}})).toBe(0);
 });
});

describe('timetable workspace: private drafts, resource rules and atomic publication',()=>{
 async function setup(){const f=await scheduleFixture();await fixtures.academicYear.update({where:{id:f.year.id},data:{status:'ACTIVE'}});await fixtures.term.update({where:{id:f.term.id},data:{startDate:new Date(f.start)}});await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:2}});const period={yearId:f.year.id,termId:f.term.id};const result=await f.a.send('/timetable/board','POST',period);expect(result.status,JSON.stringify(result.data)).toBe(201);return {...f,period,board:result.data};}
 const entries=(f:any)=>[1,2].map(ordinal=>({id:randomUUID(),sourceId:f.plan.id,weekday:1,ordinal,rooms:[{memberId:f.plan.id,roomId:f.room.id}],manual:true}));
 async function save(f:any,rows=entries(f),board=f.board){const result=await f.a.send('/timetable/save','POST',{...f.period,version:board.version,baseHash:board.baseHash,entries:rows});expect(result.status,JSON.stringify(result.data)).toBe(201);return result.data;}
 const publication=(f:any,b:any)=>({...f.period,version:b.version,effectiveDate:f.start,classIds:[f.c.id],reason:'Synthetic reviewed timetable'});
 it('keeps draft metadata private, denies roles/CSRF/overposting and scopes all IDs',async()=>{const anon=new Agent();await anon.prepare();expect((await anon.send('/timetable/meta','POST',{})).status).toBe(401);const f=await setup();for(const role of ['TEACHER','ACCOUNTANT','ASSISTANT','STUDENT']){const a=await otherRole(role);for(const path of ['meta','board','save','auto','publish','times','hours','policy','reset','export'])expect((await a.send('/timetable/'+path,'POST',{})).status).toBe(403)}expect((await f.a.send('/timetable/board','POST',{...f.period,schoolId:'other'})).status).toBe(400);expect((await f.a.send('/timetable/board','POST',{yearId:randomUUID()})).status).toBe(404);expect((await f.a.send('/timetable/board','POST',{...f.period,termId:randomUUID()})).status).toBe(404);expect((await f.a.send('/timetable/save','POST',{...f.period,version:0,baseHash:f.board.baseHash,entries:entries(f)},{'x-csrf-token':''})).status).toBe(403);expect(JSON.stringify(f.board)).not.toMatch(/phone|passwordHash|tokenHash|birthDate/);});
 it('saves real requirements without inventing weekly hours or exposing a draft as published',async()=>{const f=await setup();expect(await db.timetableDraft.count()).toBe(0);const h=await f.a.send('/timetable/hours','POST',{...f.period,sourceId:f.plan.id,hours:3,plans:f.board.planVersions});expect(h.status,JSON.stringify(h.data)).toBe(201);expect(h.data.sources[0].hours).toBe(3);expect((await f.a.send('/timetable/hours','POST',{...f.period,sourceId:f.plan.id,hours:4,plans:f.board.planVersions})).status).toBe(409);await save({...f,board:h.data},entries(f));expect(await db.scheduleLesson.count()).toBe(0);expect(await db.timetablePublication.count()).toBe(0);});
 it('publishes complete slots atomically, preserves past rules and rejects replay',async()=>{const f=await setup(),b=await save(f);expect(await db.scheduleLesson.count()).toBe(0);const input=publication(f,b);expect((await f.a.send('/timetable/publish','POST',{...input,reason:'      '})).status).toBe(400);const result=await f.a.send('/timetable/publish','POST',input);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(await db.scheduleLesson.count({where:{startDate:{lt:db.scheduleLesson.fields.endDate}}})).toBe(2);expect(await db.timetablePublication.count()).toBe(1);expect((await f.a.send('/timetable/publish','POST',input)).status).toBe(409);const retained=await db.scheduleLesson.findMany();const changed={...f,board:result.data};const draft=await save(changed,entries(f).map((e:any)=>({...e,weekday:2})),result.data);expect((await f.a.send('/timetable/publish','POST',publication(f,draft))).status).toBe(201);for(const old of retained)expect(await db.scheduleLesson.findUnique({where:{id:old.id}})).toMatchObject({seriesId:old.seriesId,endDate:new Date(f.start)});expect(await db.timetablePublication.count()).toBe(2);});
 it('rejects incomplete/over-hours schedules, foreign resources and actual resource conflicts',async()=>{const f=await setup(),one=await save(f,entries(f).slice(0,1));expect((await f.a.send('/timetable/publish','POST',publication(f,one))).status).toBe(409);expect(await db.scheduleLesson.count()).toBe(0);for(const rows of [[...entries(f),{...entries(f)[0],id:randomUUID(),weekday:2}],[...entries(f)].map(e=>({...e,rooms:[{memberId:f.plan.id,roomId:randomUUID()}]})),entries(f).map(e=>({...e,ordinal:1}))])expect((await f.a.send('/timetable/save','POST',{...f.period,version:one.version,baseHash:one.baseHash,entries:rows})).status).toBe(409);});
 it('serializes parallel saves and blocks stale publication after another calendar write',async()=>{const f=await setup(),input={...f.period,version:0,baseHash:f.board.baseHash,entries:entries(f)},results=await Promise.all([f.a.send('/timetable/save','POST',input),f.a.send('/timetable/save','POST',input)]);expect(results.map(r=>r.status).sort()).toEqual([201,409]);const b=results.find(r=>r.status===201)!.data;expect((await f.a.send('/schedule/lessons','POST',f.body)).status).toBe(201);expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(409);expect(await db.timetablePublication.count()).toBe(0);const reset=await f.a.send('/timetable/reset','POST',{...f.period,version:b.version,reason:'Synthetic reviewed draft reset'});expect(reset.status,JSON.stringify(reset.data)).toBe(201);expect((await db.auditEvent.findFirst({where:{action:'TIMETABLE_RESET'}})).reason).toBe('Synthetic reviewed draft reset');});
 it('rolls publication and calendar changes back when mandatory audit fails',async()=>{const f=await setup(),b=await save(f);await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_timetable CHECK(action<>\'TIMETABLE_PUBLISHED\') NOT VALID');try{expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(500);expect(await db.scheduleLesson.count()).toBe(0);expect(await db.timetablePublication.count()).toBe(0);expect((await db.timetableDraft.findFirst()).version).toBe(b.version)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_timetable')}expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(201);await expect(db.$executeRawUnsafe('DELETE FROM "TimetablePublication"')).rejects.toBeDefined();await expect(db.$executeRawUnsafe('UPDATE "TimetablePublication" SET reason=\'forged\'')).rejects.toBeDefined();});
 it('stores days off and returns an honest auto preview without mutating any live schedule',async()=>{const f=await setup();const policy=await f.a.send('/timetable/policy','POST',{...f.period,version:0,daysOff:[{teacherId:f.teacher.id,days:[1]}],roomTypes:[]});expect(policy.status,JSON.stringify(policy.data)).toBe(201);const result=await f.a.send('/timetable/auto','POST',{...f.period,version:0,baseHash:f.board.baseHash,entries:[],classIds:[f.c.id]});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.entries).toHaveLength(2);expect(result.data.entries.every((e:any)=>e.weekday!==1)).toBe(true);expect(result.data.issues.filter((i:any)=>i.kind==='ERROR')).toEqual([]);expect(await db.scheduleLesson.count()).toBe(0);expect(await db.timetableDraft.count()).toBe(0);});
 it('exposes only published, assigned teacher lessons and denies access to the management draft',async()=>{const f=await setup(),teacher=await otherRole('TEACHER'),session=await db.session.findUnique({where:{tokenHash:digest(teacher.cookies.get('maktab_session')!)}});await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{userId:session.userId}});expect((await teacher.send('/timetable/mine','POST',{date:f.start})).data.items).toEqual([]);const empty=await teacher.send('/attendance/day','POST',{date:f.start});expect(empty.status,JSON.stringify(empty.data)).toBe(201);expect(empty.data.lessons).toEqual([]);expect(empty.data.empty.code).toBe('TIMETABLE_REQUIRED');expect(JSON.stringify(empty.data)).not.toMatch(/entries|baseHash|password|phone/);const b=await save(f);expect((await teacher.send('/attendance/day','POST',{date:f.start})).data.empty.code).toBe('TIMETABLE_REQUIRED');expect((await teacher.send('/timetable/mine','POST',{date:f.start})).data.items).toEqual([]);expect((await teacher.send('/timetable/board','POST',f.period)).status).toBe(403);expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(201);const mine=await teacher.send('/timetable/mine','POST',{date:f.start});expect(mine.status).toBe(201);expect(mine.data.items).toHaveLength(2);const attendance=await teacher.send('/attendance/day','POST',{date:f.start});expect(attendance.status,JSON.stringify(attendance.data)).toBe(201);expect(attendance.data.lessons).toHaveLength(2);expect(attendance.data.empty).toBeNull();expect(attendance.data.lessons.every((l:any)=>l.teacherId===f.teacher.id)).toBe(true);expect((await teacher.send('/attendance/day','POST',{date:f.start,classId:f.c2.id})).status).toBe(403);expect(JSON.stringify(mine.data)).not.toMatch(/phone|guardian|entries|baseHash|password/);});
 it('revises both shift clocks from a date and supplies first-shift times to full-day classes',async()=>{const f=await setup();await fixtures.schoolClass.update({where:{id:f.c2.id},data:{shift:'FULL_DAY'}});const dedicated=await f.a.send('/schedule/times','POST',{academicYearId:f.year.id,name:'Synthetic dedicated full-day bells',shift:'FULL_DAY',weekDays:5,classIds:[f.c2.id],startDate:f.start,endDate:f.end,slots:scheduleSlots()});expect(dedicated.status,JSON.stringify(dedicated.data)).toBe(201);const b=(await f.a.send('/timetable/board','POST',f.period)).data;const rows=[{ordinal:1,startMinute:480,endMinute:525},{ordinal:2,startMinute:535,endMinute:580}];const result=await f.a.send('/timetable/times','POST',{...f.period,version:b.version,effectiveDate:f.start,reason:'Synthetic reviewed bell times',weekDays:5,fingerprint:b.timesFingerprint,synchronizeDays:true,shifts:[{shift:'MORNING',rows},{shift:'AFTERNOON',rows:rows.map(r=>({...r,startMinute:r.startMinute+360,endMinute:r.endMinute+360}))}]});expect(result.status,JSON.stringify(result.data)).toBe(201);const profiles=await db.bellSchedule.findMany({where:{startDate:new Date(f.start),endDate:{gt:new Date(f.start)}}});expect(profiles.map((p:any)=>p.shift).sort()).toEqual(['AFTERNOON','FULL_DAY','MORNING']);const full=profiles.find((p:any)=>p.shift==='FULL_DAY'),morning=profiles.find((p:any)=>p.shift==='MORNING');const values=async(id:string)=>(await db.bellSlot.findMany({where:{scheduleId:id},orderBy:[{weekday:'asc'},{ordinal:'asc'}],select:{weekday:true,ordinal:true,startMinute:true,endMinute:true}}));expect(await values(full.id)).toEqual(await values(morning.id));const draft=await save(f,entries(f),result.data);const shrink=await f.a.send('/timetable/times','POST',{...f.period,version:draft.version,effectiveDate:f.start,reason:'Synthetic shorter day',weekDays:5,fingerprint:draft.timesFingerprint,synchronizeDays:true,shifts:[{shift:'MORNING',rows:rows.slice(0,1)},{shift:'AFTERNOON',rows:rows.slice(0,1)}]});expect(shrink.status,JSON.stringify(shrink.data)).toBe(409);expect((await db.bellSchedule.findUnique({where:{id:morning.id}})).version).toBe(morning.version);});
 it('publishes a whole parallel group block and includes all level source classes in one transaction',async()=>{
  const f=await setup();await fixtures.schoolClass.update({where:{id:f.c2.id},data:{shift:'FULL_DAY'}});expect((await f.a.send('/schedule/times','POST',{academicYearId:f.year.id,name:'Synthetic full-day first-shift times',shift:'FULL_DAY',weekDays:5,startDate:f.start,endDate:f.end,slots:Array.from({length:5},(_,i)=>[{weekday:i+1,ordinal:1,startMinute:420,endMinute:465},...scheduleSlots().filter((x:any)=>x.weekday===i+1).map((x:any)=>({...x,ordinal:x.ordinal+1}))]).flat()})).status).toBe(201);await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{endDate:new Date(f.start)}});
  const scheme=(await f.a.send('/groups/schemes','POST',{academicYearId:f.year.id,subjectId:f.subject.id,code:'TT_LEVEL',name:'Synthetic parallel levels',mode:'LEVEL_GROUP',classIds:[f.c.id,f.c2.id],startDate:f.start,endDate:f.end})).data;expect(scheme.id).toBeTruthy();
  const ids=[];for(const [i,t] of [f.teacher,f.teacher2].entries()){const g=await f.a.send('/groups','POST',{schemeId:scheme.id,code:'TT_G'+i,name:'Synthetic group '+i,capacity:12,teacherId:t.id,startDate:f.start,endDate:f.end});expect(g.status,JSON.stringify(g.data)).toBe(201);ids.push(g.data.id)}await fixtures.classTeachingPlan.updateMany({where:{schemeId:scheme.id},data:{weeklyHours:2}});
  const b=(await f.a.send('/timetable/board','POST',f.period)).data;expect(b.sources).toHaveLength(1);expect(b.sources[0].members).toHaveLength(2);const common=b.sources[0].slots.filter((s:any)=>s.weekday===1);expect(common.map((s:any)=>s.startMinute)).toEqual(f.bell.slots.filter((s:any)=>s.weekday===1).sort((a:any,b:any)=>a.ordinal-b.ordinal).map((s:any)=>s.startMinute));const rows=common.map(({ordinal}:any)=>({id:randomUUID(),sourceId:scheme.id,weekday:1,ordinal,manual:true,rooms:ids.map((id,i)=>({memberId:id,roomId:i?f.room2.id:f.room.id}))}));
  const saved=await save(f,rows,b),result=await f.a.send('/timetable/publish','POST',publication(f,saved));expect(result.status,JSON.stringify(result.data)).toBe(201);expect(new Set(result.data.publishedClasses)).toEqual(new Set([f.c.id,f.c2.id]));expect(await db.scheduleLesson.count()).toBe(4);const xlsx=require('../apps/api/dist/teacher-xlsx'),bytes=await xlsx.zipParts(xlsx.templateParts([['2',f.subject.name,'','','',''],['3',f.subject.name,'','','','']],'schedule5'));const imported=await newImport({...f,c:f.c2,board:result.data},bytes);expect(imported.status,JSON.stringify(imported.data)).toBe(201);expect(imported.data.unchanged).toBe(2);expect(imported.data.added).toBe(0);
 });
 it('uses authenticated deputy authority and immediately revokes it on leave',async()=>{const f=await setup(),a=await otherRole('ASSISTANT'),session=await db.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session')!)}}),p=await fixtures.staffProfile.create({data:{schoolId:'school',userId:session.userId,employeeNo:'TT_DEPUTY',lastName:'Synthetic',firstName:'Deputy',kind:'STAFF',position:'Deputy',staffType:'OIBDO',employmentStatus:'ACTIVE',startDate:new Date(scheduleToday())}});expect((await a.send('/timetable/board','POST',f.period)).status).toBe(201);const saved=await a.send('/timetable/save','POST',{...f.period,version:f.board.version,baseHash:f.board.baseHash,entries:entries(f)});expect(saved.status).toBe(201);const published=await a.send('/timetable/publish','POST',publication(f,saved.data));expect(published.status,JSON.stringify(published.data)).toBe(201);await fixtures.staffProfile.update({where:{id:p.id},data:{employmentStatus:'ON_LEAVE'}});expect((await a.send('/timetable/board','POST',f.period)).status).toBe(403);});
 it('keeps a parent inside its own child timetable and never exposes drafts or a foreign child ID',async()=>{const f=await setup(),parent=await otherRole('PARENT'),session=await db.session.findUnique({where:{tokenHash:digest(parent.cookies.get('maktab_session')!)}}),student=await fixtures.student.create({data:{schoolId:'school',firstName:'Synthetic',lastName:'Timetable child',status:'ACTIVE',birthDate:new Date('2015-01-01')}}),g=await fixtures.guardian.create({data:{schoolId:'school',firstName:'Synthetic',lastName:'Timetable parent',phone:'+998900003001',userId:session.userId}});await fixtures.classEnrollment.create({data:{schoolId:'school',studentId:student.id,classId:f.c.id,startDate:new Date(scheduleToday()),endDate:new Date(scheduleAdd(f.end,1))}});await fixtures.studentGuardian.create({data:{ cabinetAccess:true,schoolId:'school',studentId:student.id,guardianId:g.id,relationship:'FATHER',confirmedById:directorId}});const b=await save(f);expect((await parent.send('/timetable/mine','POST',{date:f.start})).data.items).toEqual([]);expect((await parent.send('/timetable/mine','POST',{date:f.start,studentId:randomUUID()})).status).toBe(404);expect((await parent.send('/timetable/board','POST',f.period)).status).toBe(403);expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(201);const rows=(await parent.send('/timetable/mine','POST',{date:f.start})).data;expect(rows.items).toHaveLength(2);expect(rows.items.every((l:any)=>l.classes.every((c:any)=>c.id===f.c.id))).toBe(true);expect(JSON.stringify(rows)).not.toMatch(/phone|baseHash|version|birthDate/);});
 it('applies weekly, room-type and day-off guards to direct legacy schedule writes too',async()=>{const f=await setup(),b=await save(f);expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(201);const extra=await f.a.send('/schedule/lessons','POST',{...f.body,slotId:f.bell.slots.find((s:any)=>s.weekday===2&&s.ordinal===1).id});expect(extra.status).toBe(409);expect(extra.data.code).toBe('SCHEDULE_WEEKLY_HOURS');expect(await db.scheduleLesson.count()).toBe(2);await expect(db.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:3,version:{increment:1}}})).rejects.toBeDefined();});
 it('denies specialist-room relaxation and leaves the published calendar untouched when generation cannot fit',async()=>{const f=await setup();await fixtures.subject.update({where:{id:f.subject.id},data:{name:'Informatika'}});const b=(await f.a.send('/timetable/board','POST',f.period)).data;const result=await f.a.send('/timetable/auto','POST',{...f.period,version:b.version,baseHash:b.baseHash,entries:[]});expect(result.status).toBe(201);expect(result.data.entries).toHaveLength(0);expect(result.data.issues.some((i:any)=>i.code==='UNPLACED')).toBe(true);expect((await f.a.send('/timetable/policy','POST',{...f.period,version:0,daysOff:[],roomTypes:[{subjectId:f.subject.id,type:'GENERAL'}]})).status).toBe(409);expect((await f.a.send('/schedule/lessons','POST',f.body)).data.code).toBe('SCHEDULE_ROOM_REQUIREMENT');expect(await db.scheduleLesson.count()).toBe(0);});
 it('splits a whole-year template into the existing term periods without creating termless rules',async()=>{const f=await setup();await fixtures.academicYear.update({where:{id:f.year.id},data:{startDate:new Date(f.start)}});const period={yearId:f.year.id},b=(await f.a.send('/timetable/board','POST',period)).data;const saved=await save({...f,period,board:b},entries(f),b),result=await f.a.send('/timetable/publish','POST',{...period,version:saved.version,effectiveDate:f.start,classIds:[f.c.id],reason:'Synthetic full-year publication'});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(await db.scheduleLesson.count({where:{termId:null}})).toBe(0);expect(await db.scheduleLesson.count()).toBe(2);});
 it('manages class subject palettes privately with checked IDs and optimistic versions',async()=>{const f=await setup();const input={...f.period,classId:f.c.id,subjectIds:[f.subject.id],version:0};const saved=await f.a.send('/timetable/subjects','POST',input);expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.classSubjects).toContainEqual({classId:f.c.id,subjectIds:[f.subject.id]});expect((await f.a.send('/timetable/subjects','POST',input)).status).toBe(409);expect((await f.a.send('/timetable/subjects','POST',{...input,version:1,subjectIds:[randomUUID()]})).status).toBe(404);expect((await f.a.send('/timetable/subjects','POST',{...input,version:1,classId:randomUUID()})).status).toBe(404);expect(await db.scheduleLesson.count()).toBe(0);const policy=await f.a.send('/timetable/policy','POST',{...f.period,version:1,daysOff:[],roomTypes:[]});expect(policy.status,JSON.stringify(policy.data)).toBe(201);expect(policy.data.classSubjects).toEqual(saved.data.classSubjects);});
 it('creates qualified whole-class assignments with weekly hours and rejects duplicates, scope and overposting',async()=>{const f=await setup();const input={...f.period,classId:f.c2.id,subjectId:f.subject.id,teacherId:f.teacher.id,hours:3,startDate:f.start,endDate:f.end};const saved=await f.a.send('/timetable/assignment','POST',input);expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(await db.classTeachingPlan.findUnique({where:{id:saved.data.id}})).toMatchObject({weeklyHours:3,teacherId:f.teacher.id});expect((await f.a.send('/timetable/assignment','POST',input)).status).toBe(409);expect((await f.a.send('/timetable/assignment','POST',{...input,teacherId:randomUUID()})).status).toBe(409);expect((await f.a.send('/timetable/assignment','POST',{...input,classId:randomUUID()})).status).toBe(400);expect((await f.a.send('/timetable/assignment','POST',{...input,schoolId:'other'})).status).toBe(400);const meta=await f.a.send('/timetable/assignments','POST',f.period);expect(meta.status).toBe(201);expect(meta.data.plans.some((p:any)=>p.id===saved.data.id)).toBe(true);expect(JSON.stringify(meta.data)).not.toMatch(/phone|birthDate|passwordHash|tokenHash/);const board=(await f.a.send('/timetable/board','POST',f.period)).data;await save(f,[{id:randomUUID(),sourceId:saved.data.id,weekday:1,ordinal:1,manual:true,rooms:[{memberId:saved.data.id,roomId:f.room2.id}]}],board);const prior=await db.classTeachingPlan.findUnique({where:{id:saved.data.id}});const revision=await f.a.send('/timetable/assignment','POST',{...input,id:prior.id,version:prior.version,teacherId:f.teacher2.id});expect(revision.status,JSON.stringify(revision.data)).toBe(201);const draft=await db.timetableDraft.findFirst();expect(draft.entries[0].sourceId).toBe(revision.data.id);expect(draft.entries[0].rooms[0].memberId).toBe(revision.data.id);});
 it('replaces teacher assignments from a date while retaining lesson series and history atomically',async()=>{const f=await setup(),b=await save(f);expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(201);const prior=await db.scheduleLesson.findMany(),plan=await db.classTeachingPlan.findUnique({where:{id:f.plan.id}});const input={...f.period,id:plan.id,version:plan.version,classId:f.c.id,subjectId:f.subject.id,teacherId:f.teacher2.id,hours:2,startDate:f.start,endDate:f.end};const result=await f.a.send('/timetable/assignment','POST',input);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.id).not.toBe(plan.id);for(const l of prior){expect(await db.scheduleLesson.findUnique({where:{id:l.id}})).toMatchObject({endDate:new Date(f.start),teacherId:f.teacher.id});expect(await db.scheduleLesson.findFirst({where:{planId:result.data.id,seriesId:l.seriesId}})).toMatchObject({teacherId:f.teacher2.id});}expect((await f.a.send('/timetable/assignment','POST',input)).status).toBe(409);expect(await db.timetablePublication.count()).toBe(1);});
 async function newImport(f:any,bytes:Buffer,overrides:Record<string,string>={}){const query=new URLSearchParams({...f.period,classId:f.c.id,version:String(f.board.version),baseHash:f.board.baseHash}),form=new FormData();form.set('file',new Blob([bytes]),'timetable.xlsx');const result=await domainFixtureFetch(fixtures,base+'/api/timetable/import/preview?'+query,{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf,...overrides},body:form});return {status:result.status,data:await result.json()};}
 it('imports checked Excel into a private draft only, reviews rooms and rejects stale replay',async()=>{const f=await setup(),xlsx=require('../apps/api/dist/teacher-xlsx'),bytes=await xlsx.zipParts(xlsx.templateParts([['1',f.subject.name,'','','',''],['2',f.subject.name,'','','','']],'schedule5'));const p=await newImport(f,bytes);expect(p.status,JSON.stringify(p.data)).toBe(201);expect(p.data.added).toBe(2);expect(p.data.issues.filter((i:any)=>i.kind==='ERROR')).toEqual([]);expect(await db.scheduleLesson.count()).toBe(0);expect(await db.timetableDraft.count()).toBe(0);const input={...f.period,version:p.data.version,baseHash:p.data.baseHash,entries:p.data.entries};expect((await f.a.send('/timetable/import/review','POST',input)).status).toBe(201);expect((await f.a.send('/timetable/save','POST',input)).status).toBe(201);expect(await db.timetableDraft.count()).toBe(1);expect(await db.scheduleLesson.count()).toBe(0);expect((await f.a.send('/timetable/save','POST',input)).status).toBe(409);expect((await f.a.send('/timetable/import/review','POST',{...input,version:1,entries:input.entries.map((e:any)=>({...e,rooms:[{memberId:f.plan.id,roomId:randomUUID()}]}))})).data.issues.some((i:any)=>i.kind==='ERROR')).toBe(true);});
 it('rejects corrupt/formula Excel and CSRF without storing files or touching draft/live lessons',async()=>{const f=await setup(),xlsx=require('../apps/api/dist/teacher-xlsx');expect((await newImport(f,Buffer.from('fake spreadsheet'))).data.code).toBe('IMPORT_STRUCTURE');const parts=xlsx.templateParts([['1',f.subject.name,'','','','']],'schedule5');parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('<is>','<f>1+1</f><is>');expect((await newImport(f,await xlsx.zipParts(parts))).data.code).toBe('IMPORT_STRUCTURE');expect((await newImport(f,Buffer.from('fake'),{'x-csrf-token':''})).status).toBe(403);expect(await db.timetableDraft.count()).toBe(0);expect(await db.scheduleLesson.count()).toBe(0);});
 it('denies all new timetable management paths to non-managers before body validation',async()=>{const f=await setup();for(const role of ['TEACHER','ACCOUNTANT','PARENT','STUDENT','ASSISTANT']){const a=await otherRole(role);for(const path of ['subjects','assignment','assignments','import/template','import/preview','import/review'])expect((await a.send('/timetable/'+path,'POST',{})).status,role+' '+path).toBe(role==='PARENT'?401:403)}expect((await f.a.send('/timetable/assignment','POST',{...f.period},{'x-csrf-token':''})).status).toBe(403);});

 it('rolls back a teacher replacement when required audit fails and rejects an unqualified employee',async()=>{const f=await setup(),b=await save(f);expect((await f.a.send('/timetable/publish','POST',publication(f,b))).status).toBe(201);const old=await db.classTeachingPlan.findUnique({where:{id:f.plan.id}}),lessons=await db.scheduleLesson.findMany({orderBy:{id:'asc'}}),input={...f.period,id:old.id,version:old.version,classId:f.c.id,subjectId:f.subject.id,teacherId:f.teacher2.id,hours:2,startDate:f.start,endDate:f.end};await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_assignment_audit CHECK(action<>\'CLASS_TEACHING_PLAN_CREATED\') NOT VALID');try{expect((await f.a.send('/timetable/assignment','POST',input)).status).toBe(500);expect(await db.classTeachingPlan.findUnique({where:{id:old.id}})).toEqual(old);expect(await db.scheduleLesson.findMany({orderBy:{id:'asc'}})).toEqual(lessons);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_assignment_audit')}await fixtures.staffSubject.deleteMany({where:{staffId:f.teacher2.id}});expect((await f.a.send('/timetable/assignment','POST',input)).status).toBe(409);});

});

describe('substitutions: dated decisions, permission boundaries and immutable teaching history',()=>{
 afterEach(()=>vi.useRealTimers());
 async function setup(today=false){const weekday=new Date(scheduleToday()+'T00:00:00Z').getUTCDay(),actual=today&&weekday>=1&&weekday<=5;const f=await scheduleFixture(actual?scheduleToday():undefined);await fixtures.academicYear.update({where:{id:f.year.id},data:{status:'ACTIVE'}});let date=f.start,slot=f.slot;
  if(actual){date=scheduleToday();slot=f.bell.slots.find((s:any)=>s.weekday===(new Date(date+'T00:00:00Z').getUTCDay()||7)&&s.ordinal===1);if(!slot)throw Error('Weekday test fixture required');}
  const source=await f.post('/schedule/lessons',{...f.body,slotId:slot.id,startDate:date});const absenceBody={requestKey:randomUUID(),teacherId:f.teacher.id,reason:'SICK',startDate:date,endDate:date,ordinals:[],note:'Synthetic private medical note'};const absence=await f.post('/substitutions/absence',absenceBody);return {...f,date,slot,source,absence,absenceBody};
 }
 const choice=(f:any,more={})=>({date:f.date,sourceId:f.source.id,absenceId:f.absence.id,version:0,decision:'TEACHER',teacherId:f.teacher2.id,roomId:f.room.id,...more});
 async function chosen(f:any,more={}){return f.post('/substitutions/choose',choice(f,more))}
 async function confirmed(f:any,more={}){const sub=await chosen(f,more),r=await f.a.send('/substitutions/'+sub.id+'/confirm','POST',{version:sub.version});expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data}
 async function linked(f:any,profile:any){const a=await otherRole('TEACHER'),me=await fixtureIdentity(a);await fixtures.staffProfile.update({where:{id:profile.id},data:{userId:me.id}});return a}
 it('connects weekly director HR figures to real absences and accepted substitutions without exposing medical notes',async()=>{
  const f=await setup(true),instant=Math.max(Date.now()+60000,new Date(f.date+'T10:00:00Z').getTime());vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(instant));
  await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});
  const home=async()=>{const r=await f.a.send('/dashboard/widgets?section=hr');expect(r.status,JSON.stringify(r.data)).toBe(200);expect(JSON.stringify(r.data)).not.toContain('Synthetic private medical note');return r.data.absences};
  expect(await home()).toMatchObject({absentTeachers:1,affected:1,resolved:0,unresolved:1});
  const sub=await confirmed(f);expect(await home()).toMatchObject({affected:1,resolved:1,unresolved:0});
  await f.post('/substitutions/'+sub.id+'/cancel',{version:sub.version,reason:'Synthetic cancellation check'});
  expect(await home()).toMatchObject({affected:1,resolved:0,unresolved:1});
  await f.post('/substitutions/absence/'+f.absence.id+'/cancel',{version:f.absence.version,reason:'Synthetic absence cancellation'});
  expect(await home()).toMatchObject({absentTeachers:0,affected:0,resolved:0,unresolved:0});
 });
 it('keeps acceptance-required assignments closed until the assigned teacher answers, and rejects forged or replayed replies',async()=>{
  const f=await setup(),a=await linked(f,f.teacher2),other=await linked(f,f.teacher),draft=await chosen(f);
  const pending=await f.a.send('/substitutions/'+draft.id+'/confirm','POST',{version:draft.version,teacherAcceptance:true});expect(pending.status,JSON.stringify(pending.data)).toBe(201);expect(pending.data.teacherResponse).toBe('PENDING');
  const before=await a.send('/timetable/mine','POST',{date:f.date});expect(before.status).toBe(201);expect(before.data.items.some((x:any)=>x.sourceId===f.source.id)).toBe(false);
  expect((await other.send('/substitutions/'+draft.id+'/respond','POST',{version:pending.data.version,decision:'ACCEPTED'})).status).toBe(404);
  expect((await a.send('/substitutions/'+draft.id+'/respond','POST',{version:pending.data.version,decision:'ACCEPTED',teacherId:f.teacher.id})).status).toBe(400);
  const accepted=await a.send('/substitutions/'+draft.id+'/respond','POST',{version:pending.data.version,decision:'ACCEPTED'});expect(accepted.status,JSON.stringify(accepted.data)).toBe(201);expect(accepted.data.teacherResponse).toBe('ACCEPTED');
  expect((await a.send('/timetable/mine','POST',{date:f.date})).data.items.some((x:any)=>x.sourceId===f.source.id)).toBe(true);
  expect((await a.send('/substitutions/'+draft.id+'/respond','POST',{version:pending.data.version,decision:'DECLINED',reason:'Synthetic refusal reason'})).status).toBe(409);
  expect(await db.attendanceNotice.count({where:{sourceId:f.source.id,event:'SUBSTITUTION_ACCEPTED'}})).toBe(1);
 });
 it('requires a refusal reason and rolls a teacher reply back when its mandatory audit fails',async()=>{
  const f=await setup(),a=await linked(f,f.teacher2),draft=await chosen(f),pending=await f.a.send('/substitutions/'+draft.id+'/confirm','POST',{version:draft.version,teacherAcceptance:true}),body={version:pending.data.version,decision:'DECLINED',reason:'Synthetic refusal reason'};
  expect((await a.send('/substitutions/'+draft.id+'/respond','POST',{...body,reason:''})).status).toBe(400);
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_teacher_reply_audit CHECK(action<>\'SUBSTITUTION_TEACHER_DECLINED\') NOT VALID');
  try{expect((await a.send('/substitutions/'+draft.id+'/respond','POST',body)).status).toBe(500);expect((await db.lessonSubstitution.findUnique({where:{id:draft.id}})).teacherResponse).toBe('PENDING')}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_teacher_reply_audit')}
  const result=await a.send('/substitutions/'+draft.id+'/respond','POST',body);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data).toMatchObject({teacherResponse:'DECLINED',status:'CANCELLED'});
  expect((await a.send('/timetable/mine','POST',{date:f.date})).data.items.some((x:any)=>x.sourceId===f.source.id)).toBe(false);
 });
 it('requires authentication, approved deputy rights, CSRF and exact DTOs; accountants cannot read absences or candidates',async()=>{const f=await setup(),anon=new Agent();await anon.prepare();expect((await anon.send('/substitutions/day','POST',{date:f.date})).status).toBe(401);for(const role of ['TEACHER','PARENT','STUDENT','ACCOUNTANT','ASSISTANT']){const a=await otherRole(role);for(const [path,body] of [['day',{date:f.date}],['absences',{date:f.date}],['choose',choice(f)],['candidates',choice(f)],['auto',{date:f.date}] ] as const)expect((await a.send('/substitutions/'+path,'POST',body)).status,role+path).toBe(role==='PARENT'?401:403);if(role==='ACCOUNTANT')expect((await a.send('/substitutions/report','POST',{date:f.date})).status).toBe(201)}expect((await f.a.send('/substitutions/day','POST',{date:f.date},{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send('/substitutions/choose','POST',{...choice(f),schoolId:'foreign'})).status).toBe(400);expect((await f.a.send('/substitutions/day','POST',{date:f.date},{origin:'https://evil.invalid'})).status).toBe(403);});
 it('previews actual published lessons, keeps medical data private and refuses forged identifiers',async()=>{const f=await setup(),p=await f.a.send('/substitutions/preview','POST',(({requestKey,...b})=>b)(f.absenceBody));expect(p.status).toBe(201);expect(p.data.count).toBe(1);expect(p.data.lessons[0]).toMatchObject({sourceId:f.source.id,ordinal:1,scopeName:f.c.code});const day=await f.a.send('/substitutions/day','POST',{date:f.date});expect(day.data.stats).toMatchObject({absent:1,total:1,resolved:0,unresolved:1});expect(JSON.stringify(day.data)).not.toContain('medical');expect((await f.a.send('/substitutions/choose','POST',choice(f,{sourceId:randomUUID()}))).status).toBe(404);expect((await f.a.send('/substitutions/choose','POST',choice(f,{absenceId:randomUUID()}))).status).toBe(404);expect((await f.a.send('/substitutions/choose','POST',choice(f,{teacherId:randomUUID()}))).status).toBe(409)});
 it('creates idempotent absences and rejects overlapping and mismatched replay requests',async()=>{const f=await setup();const repeated=await f.a.send('/substitutions/absence','POST',f.absenceBody);expect(repeated.data.id).toBe(f.absence.id);expect(await db.teacherAbsence.count()).toBe(1);expect((await f.a.send('/substitutions/absence','POST',{...f.absenceBody,note:'Different private note'})).status).toBe(409);expect((await f.a.send('/substitutions/absence','POST',{...f.absenceBody,requestKey:randomUUID()})).status).toBe(409);expect((await f.a.send('/substitutions/absence','POST',{...f.absenceBody,requestKey:randomUUID(),endDate:scheduleAdd(f.date,100)})).status).toBe(400)});
 it('ranks qualified familiar teachers, disables absent candidates and rechecks availability at confirmation',async()=>{const f=await setup(),cand=await f.a.send('/substitutions/candidates','POST',choice(f));expect(cand.status).toBe(201);expect(cand.data.items.find((t:any)=>t.id===f.teacher.id).blocked).toBeTruthy();expect(cand.data.items[0]).toMatchObject({id:f.teacher2.id,qualified:true,blocked:''});const sub=await chosen(f);await f.post('/substitutions/absence',{...f.absenceBody,requestKey:randomUUID(),teacherId:f.teacher2.id});const result=await f.a.send('/substitutions/'+sub.id+'/confirm','POST',{version:sub.version});expect(result.status).toBe(409);expect((await db.lessonSubstitution.findUnique({where:{id:sub.id}})).status).toBe('CANCELLED');expect(await db.substitutionNotice.count()).toBe(0)});
 it('detects occupied rooms and actual minute overlaps, while allowing a different free room',async()=>{const f=await setup(),plan=await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.second.id,teacherId:f.teacher2.id,startDate:f.start,endDate:f.end}),other=await f.post('/schedule/lessons',{...f.body,planId:plan.id,roomId:f.room2.id});const cand=await f.a.send('/substitutions/candidates','POST',choice(f));expect(cand.data.items.find((t:any)=>t.id===f.teacher2.id).blocked).toContain('Band');expect((await f.a.send('/substitutions/choose','POST',choice(f))).status).toBe(409);expect((await db.scheduleLesson.findUnique({where:{id:other.id}})).teacherId).toBe(f.teacher2.id)});
 it('confirms exactly once in parallel, allocates a permanent code and preserves the weekly template',async()=>{const f=await setup(),before=await db.scheduleLesson.findUnique({where:{id:f.source.id}}),sub=await chosen(f);expect(sub.code).toBe('zam0001');expect(await db.substitutionNotice.count()).toBe(0);const results=await Promise.all([f.a.send('/substitutions/'+sub.id+'/confirm','POST',{version:sub.version}),f.a.send('/substitutions/'+sub.id+'/confirm','POST',{version:sub.version})]);expect(results.filter(r=>r.status===201)).toHaveLength(1);expect(results.some(r=>r.status===409)).toBe(true);expect(await db.scheduleLesson.findUnique({where:{id:f.source.id}})).toEqual(before);expect(await db.substitutionNotice.count()).toBe(1);const stored=await db.substitutionNotice.findFirst();expect(stored.body).not.toContain('medical');expect(stored.smsState).toBe('NONE');const day=(await f.a.send('/substitutions/day','POST',{date:f.date})).data;expect(day.stats.resolved).toBe(1)});
 it('isolates temporary teacher timetable and inbox from the original teacher and other teachers',async()=>{const f=await setup(),replacement=await linked(f,f.teacher2),original=await linked(f,f.teacher),foreign=await otherRole('TEACHER');await confirmed(f);const mine=await replacement.send('/timetable/mine','POST',{date:f.date});expect(mine.status).toBe(201);expect(mine.data.items.find((l:any)=>l.sourceId===f.source.id)).toMatchObject({substitution:true,teacher:shortSynthetic(f.teacher2)});const orig=await original.send('/timetable/mine','POST',{date:f.date});expect(orig.data.items.some((l:any)=>l.sourceId===f.source.id)).toBe(false);const inbox=await replacement.send('/community/inbox');expect(inbox.status,JSON.stringify(inbox.data)).toBe(200);expect(inbox.data.total).toBe(1);expect(JSON.stringify(inbox.data)).not.toContain('medical');const receipt=inbox.data.items[0].receiptId;expect((await foreign.send('/community/inbox/'+receipt+'/read','POST',{})).status).toBe(404);const read=await replacement.send('/community/inbox/'+receipt+'/read','POST',{});expect(read.status,JSON.stringify(read.data)).toBe(201)});
 it('uses absence requests from teachers only for their own identity, then requires deputy approval',async()=>{const f=await setup(),teacher=await linked(f,f.teacher2),own=await teacher.send('/substitutions/absence','POST',{...f.absenceBody,teacherId:f.teacher2.id,requestKey:randomUUID()});expect(own.status,JSON.stringify(own.data)).toBe(201);expect(own.data.status).toBe('PENDING');expect((await teacher.send('/substitutions/absence','POST',{...f.absenceBody,requestKey:randomUUID()})).status).toBe(403);expect((await teacher.send('/substitutions/absence/'+own.data.id+'/approve','POST',{version:own.data.version})).status).toBe(403);const done=await f.a.send('/substitutions/absence/'+own.data.id+'/approve','POST',{version:own.data.version});expect(done.status,JSON.stringify(done.data)).toBe(201);expect((await db.teacherAbsence.findUnique({where:{id:own.data.id}})).status).toBe('ACTIVE')});
 it('supports date-specific cancellations without hiding sibling weekly lessons',async()=>{const f=await setup(),before=await db.scheduleLesson.findUnique({where:{id:f.source.id}}),sub=await confirmed(f,{decision:'CANCEL',teacherId:undefined}),effective=require('../apps/api/dist/schedule-effective');const today=await db.$transaction((tx:any)=>effective.effectiveDay(tx,'school',f.date)),next=await db.$transaction((tx:any)=>effective.effectiveDay(tx,'school',scheduleAdd(f.date,7)));expect(today.some((l:any)=>l.source.id===f.source.id)).toBe(false);expect(next.some((l:any)=>l.source.id===f.source.id)).toBe(true);expect(sub.teacherId).toBeNull();expect(await db.scheduleLesson.findUnique({where:{id:f.source.id}})).toEqual(before)});
 it('accepts only a qualified teacher for another subject and validates room requirements',async()=>{const f=await setup();await fixtures.staffSubject.updateMany({where:{staffId:f.teacher2.id,subjectId:f.second.id},data:{active:false,endedAt:new Date()}});expect((await f.a.send('/substitutions/choose','POST',choice(f,{decision:'SUBJECT',subjectId:f.second.id}))).status).toBe(400);await fixtures.staffSubject.create({data:{schoolId:'school',staffId:f.teacher2.id,subjectId:f.second.id}});const s=await confirmed(f,{decision:'SUBJECT',subjectId:f.second.id});expect(s.subject).toBe(f.second.name);const source=await db.scheduleLesson.findUnique({where:{id:f.source.id}});expect(source.planId).toBe(f.plan.id)});
 it('moves only a single occurrence to another valid date and refuses days without bell slots',async()=>{const f=await setup(),sunday=scheduleAdd(f.date,6);expect((await f.a.send('/substitutions/choose','POST',choice(f,{decision:'MOVE',targetDate:sunday,ordinal:1}))).status).toBe(400);const target=scheduleAdd(f.date,1),sub=await confirmed(f,{decision:'MOVE',targetDate:target,ordinal:2}),effective=require('../apps/api/dist/schedule-effective');const sourceDay=await db.$transaction((tx:any)=>effective.effectiveDay(tx,'school',f.date)),targetDay=await db.$transaction((tx:any)=>effective.effectiveDay(tx,'school',target));expect(sourceDay.some((l:any)=>l.source.id===f.source.id)).toBe(false);expect(targetDay.find((l:any)=>l.substitutionId===sub.id)).toMatchObject({date:target,ordinal:2,originalDate:f.date})});
 it('automatically proposes drafts only and respects proposed resource occupancy',async()=>{const f=await setup(),result=await f.a.send('/substitutions/auto','POST',{date:f.date});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.created).toBe(1);expect((await db.lessonSubstitution.findFirst()).status).toBe('DRAFT');expect(await db.substitutionNotice.count()).toBe(0);const second=await f.a.send('/substitutions/auto','POST',{date:f.date});expect(second.data.created).toBe(0)});
 it('cancels future confirmed decisions when absence shrinks and never reuses codes',async()=>{const f=await setup(),sub=await confirmed(f),result=await f.a.send('/substitutions/absence/'+f.absence.id+'/cancel','POST',{version:f.absence.version,reason:'Synthetic teacher returned'});expect(result.status,JSON.stringify(result.data)).toBe(201);expect((await db.lessonSubstitution.findUnique({where:{id:sub.id}})).status).toBe('CANCELLED');expect(await db.substitutionNotice.count()).toBe(2);expect(await db.lessonSubstitution.count()).toBe(1);await expect(db.lessonSubstitution.delete({where:{id:sub.id}})).rejects.toBeDefined();const next=await f.post('/substitutions/absence',{...f.absenceBody,requestKey:randomUUID()});const newSub=await chosen({...f,absence:next});expect(newSub.code).toBe('zam0002')});
 it('protects journal data, honors the correction window, and grants the replacement only its single lesson',async()=>{const f=await setup(true),replacement=await linked(f,f.teacher2),original=await linked(f,f.teacher),students=await seedEnrolledStudents(f.c,['Synthetic pupil'],{startDate:new Date(f.year.startDate),endDate:new Date(f.end)}),sub=await confirmed(f);if(f.date>scheduleToday())vi.spyOn(require('../apps/api/dist/student-rules'),'schoolToday').mockReturnValue(f.date);const rules=require('../apps/api/dist/journal-policy'),window=vi.spyOn(rules,'correctionOpen').mockReturnValue(true);const catalog=await replacement.send('/journal/catalog');expect(catalog.status,JSON.stringify(catalog.data)).toBe(200);expect(catalog.data.scopes.some((s:any)=>s.id===f.plan.id)).toBe(true);const opened=await replacement.send('/journal/lessons/open','POST',{sourceId:f.source.id,date:f.date});expect(opened.status,JSON.stringify(opened.data)).toBe(201);const lesson=await db.journalLesson.findUnique({where:{id:opened.data.id}});expect(lesson).toMatchObject({teacherId:f.teacher2.id,substitutionId:sub.id,subjectId:f.subject.id});expect((await original.send('/journal/lessons/'+lesson.id)).status).toBe(403);expect((await replacement.send('/journal/lessons/'+lesson.id)).status).toBe(200);window.mockReturnValue(false);const detail=await replacement.send('/journal/lessons/'+lesson.id);expect(detail.data.editable).toBe(false);expect((await f.a.send('/substitutions/'+sub.id+'/cancel','POST',{version:sub.version,reason:'Synthetic cannot erase recorded lesson'})).status).toBe(409);window.mockRestore();expect(await db.journalParticipant.count({where:{lessonId:lesson.id,studentId:students[0].id}})).toBe(1)});
 it('retains reports and audit snapshots and restricts accountants to hour summaries',async()=>{const f=await setup(),sub=await confirmed(f),accountant=await otherRole('ACCOUNTANT'),report=await f.a.send('/substitutions/report','POST',{date:f.date});expect(report.status,JSON.stringify(report.data)).toBe(201);expect(report.data.items).toHaveLength(1);expect(report.data.teachers.find((t:any)=>t.id===f.teacher2.id)).toMatchObject({taken:1,given:0,hours:0,pay:null});const limited=await accountant.send('/substitutions/report','POST',{date:f.date});expect(limited.status).toBe(201);expect(limited.data.items).toEqual([]);expect(limited.data.accountant).toBe(true);expect(JSON.stringify(limited.data)).not.toContain('medical');expect(await db.auditEvent.count({where:{entityId:sub.id,action:'SUBSTITUTION_CONFIRMED'}})).toBe(1);await expect(db.lessonSubstitution.update({where:{id:sub.id},data:{teacherId:f.teacher.id}})).rejects.toBeDefined()});
 it('rolls confirmation back if audit fails, without creating notices',async()=>{const f=await setup(),sub=await chosen(f),service=app.get(require('../apps/api/dist/substitutions').SubstitutionService),record=vi.spyOn(service,'record').mockRejectedValueOnce(Error('Synthetic audit unavailable'));const result=await f.a.send('/substitutions/'+sub.id+'/confirm','POST',{version:sub.version});record.mockRestore();expect(result.status).toBe(500);expect((await db.lessonSubstitution.findUnique({where:{id:sub.id}})).status).toBe('DRAFT');expect(await db.substitutionNotice.count()).toBe(0)});
 it('protects source schedules while substitution review is pending',async()=>{const f=await setup();await chosen(f);await expect(fixtures.scheduleLesson.update({where:{id:f.source.id},data:{endDate:new Date(f.date)}})).rejects.toBeDefined();expect(await db.scheduleLesson.count({where:{endDate:{gt:new Date(f.date)}}})).toBe(1)});

 it('keeps partial absence scoped to the selected ordinals and previews only affected lessons',async()=>{const f=await setup(),body={teacherId:f.teacher.id,reason:'SICK',startDate:f.date,endDate:f.date,ordinals:[2],note:'Synthetic partial day',version:f.absence.version};expect((await f.a.send('/substitutions/absence/'+f.absence.id+'/edit','POST',body)).status).toBe(201);expect((await f.a.send('/substitutions/day','POST',{date:f.date})).data.stats.total).toBe(0);const slot=f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2);const source=await f.post('/schedule/lessons',{...f.body,slotId:slot.id});const day=await f.a.send('/substitutions/day','POST',{date:f.date});expect(day.data.stats.total).toBe(1);expect(day.data.groups[0].lessons[0].sourceId).toBe(source.id)});
 it('allows an employed OIBDO deputy and revokes access when the profile stops qualifying',async()=>{const f=await setup(),a=await otherRole('ASSISTANT'),me=await fixtureIdentity(a),p=await fixtures.staffProfile.create({data:{schoolId:'school',userId:me.id,kind:'STAFF',staffType:'OIBDO',employmentStatus:'ACTIVE',employeeNo:'SUB_DEPUTY',firstName:'Synthetic',lastName:'Deputy',position:'Deputy',startDate:new Date(scheduleToday())}});expect((await a.send('/substitutions/meta')).status).toBe(200);expect((await a.send('/substitutions/day','POST',{date:f.date})).status).toBe(201);await fixtures.staffProfile.update({where:{id:p.id},data:{staffType:'MMIBDO'}});expect((await a.send('/substitutions/day','POST',{date:f.date})).status).toBe(403)});
 it('serializes competing confirmations for the same replacement teacher across different classes',async()=>{const f=await setup(),t=await fixtures.staffProfile.create({data:{schoolId:'school',kind:'TEACHER',employeeNo:'SUB_THIRD',firstName:'Third',lastName:'Synthetic',position:'Teacher',startDate:new Date(scheduleToday())}});await fixtures.staffSubject.create({data:{schoolId:'school',staffId:t.id,subjectId:f.subject.id}});const plan=await f.post('/groups/plans',{classId:f.c2.id,subjectId:f.subject.id,teacherId:t.id,startDate:f.start,endDate:f.end}),source=await f.post('/schedule/lessons',{...f.body,planId:plan.id,roomId:f.room2.id}),absence=await f.post('/substitutions/absence',{...f.absenceBody,requestKey:randomUUID(),teacherId:t.id}),one=await chosen(f),two=await chosen({...f,source,absence},{roomId:f.room2.id});const result=await Promise.all([f.a.send('/substitutions/'+one.id+'/confirm','POST',{version:one.version}),f.a.send('/substitutions/'+two.id+'/confirm','POST',{version:two.version})]);expect(result.map(r=>r.status).sort()).toEqual([201,409]);expect(await db.lessonSubstitution.count({where:{status:'CONFIRMED',teacherId:f.teacher2.id}})).toBe(1)});
 it('cancels a future replacement when that replacement teacher is also declared absent',async()=>{const f=await setup(),sub=await confirmed(f);await f.post('/substitutions/absence',{...f.absenceBody,requestKey:randomUUID(),teacherId:f.teacher2.id});expect((await db.lessonSubstitution.findUnique({where:{id:sub.id}})).status).toBe('CANCELLED');const day=await f.a.send('/substitutions/day','POST',{date:f.date});expect(day.data.stats).toMatchObject({total:1,resolved:0,unresolved:1});expect(await db.substitutionNotice.count({where:{substitutionId:sub.id}})).toBe(2)});
 it('keeps absence and future replacements intact when cancellation audit fails',async()=>{const f=await setup(),sub=await confirmed(f),service=app.get(require('../apps/api/dist/substitutions').SubstitutionService),record=vi.spyOn(service,'record').mockRejectedValueOnce(Error('Synthetic unavailable audit'));const result=await f.a.send('/substitutions/absence/'+f.absence.id+'/cancel','POST',{version:f.absence.version,reason:'Synthetic rollback validation'});record.mockRestore();expect(result.status).toBe(500);expect((await db.lessonSubstitution.findUnique({where:{id:sub.id}})).status).toBe('CONFIRMED');expect((await db.teacherAbsence.findUnique({where:{id:f.absence.id}})).status).toBe('ACTIVE');expect(await db.substitutionNotice.count()).toBe(1)});
 it('normalizes and encrypts private document images and refuses foreign readers and executable file types',async()=>{const f=await setup();async function upload(file:Buffer,name:string){const data=new FormData();data.set('file',new Blob([new Uint8Array(file)]),name);const response=await domainFixtureFetch(fixtures,base+'/api/substitutions/absence/'+f.absence.id+'/document',{method:'POST',body:data,headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf}});return response.status}expect(await upload(Buffer.from('%PDF-1.7 synthetic'),'synthetic.pdf')).toBe(400);expect(await upload(Buffer.from('<script>synthetic</script>'),'synthetic.png')).toBe(400);const png=await require('sharp')({create:{width:24,height:32,channels:3,background:'#eee'}}).png().toBuffer();expect(await upload(png,'synthetic.png')).toBe(201);const row=await db.teacherAbsence.findUnique({where:{id:f.absence.id}});expect(row.document).not.toContain(png.toString('base64'));const path='/substitutions/absence/'+f.absence.id+'/document',teacher=await linked(f,f.teacher);expect((await teacher.send(path)).status).toBe(403);const get=await domainFixtureFetch(fixtures,base+'/api'+path,{headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; ')}});expect(get.status).toBe(200);expect(get.headers.get('content-type')).toContain('image/png');expect(get.headers.get('cache-control')).toContain('no-store');const saved=Buffer.from(await get.arrayBuffer());expect((await require('sharp')(saved).metadata()).height).toBe(32)});

 it.each(['INTERNAL_GROUP','LEVEL_GROUP'])('replaces only the absent child group for %s and leaves its simultaneous sibling intact',async mode=>{const f=await setup();if(mode==='INTERNAL_GROUP')await seedEnrolledStudents(f.c2,Array.from({length:10},(_,i)=>'Synthetic group child '+i),{startDate:new Date(scheduleToday()),endDate:new Date(f.end)});const scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:mode==='LEVEL_GROUP'?[f.c.id,f.c2.id]:[f.c2.id],mode,code:'SUB_GROUPS',name:'Synthetic substitution groups',startDate:scheduleToday(),endDate:f.end}),groups=[];for(let i=0;i<2;i++)groups.push(await f.post('/groups',{schemeId:scheme.id,code:'SUB_G'+i,name:'Synthetic group '+i,capacity:5,teacherId:i?f.teacher2.id:f.teacher.id,startDate:scheduleToday(),endDate:f.end}));const slot=f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2),one=await f.post('/schedule/lessons',{termId:f.term.id,slotId:slot.id,groupId:groups[0].id,roomId:f.room.id,startDate:f.start,endDate:f.end}),two=await f.post('/schedule/lessons',{termId:f.term.id,slotId:slot.id,groupId:groups[1].id,roomId:f.room2.id,startDate:f.start,endDate:f.end});const t=await fixtures.staffProfile.create({data:{schoolId:'school',kind:'TEACHER',employeeNo:'SUB_FREE',firstName:'Free',lastName:'Synthetic',position:'Teacher',startDate:new Date(scheduleToday())}});await fixtures.staffSubject.create({data:{schoolId:'school',staffId:t.id,subjectId:f.second.id}});const day=await f.a.send('/substitutions/day','POST',{date:f.date});expect(day.data.groups[0].lessons.some((l:any)=>l.sourceId===one.id)).toBe(true);expect(day.data.groups[0].lessons.some((l:any)=>l.sourceId===two.id)).toBe(false);let subRoom=f.room.id;if(mode==='LEVEL_GROUP'){const small=await f.post('/academic/rooms',{code:'SUB_SMALL',name:'Synthetic small replacement room',capacity:5,type:'GENERAL'});subRoom=small.id}const sub=await confirmed({...f,source:one},{teacherId:t.id,roomId:subRoom});if(mode==='LEVEL_GROUP')await expect(fixtures.teachingGroup.update({where:{id:groups[0].id},data:{capacity:6}})).rejects.toThrow('SUBSTITUTION_DEPENDENCY_LOCK');const effective=await db.$transaction((tx:any)=>require('../apps/api/dist/schedule-effective').effectiveDay(tx,'school',f.date));expect(effective.find((l:any)=>l.source.id===one.id)).toMatchObject({teacherId:t.id,substitutionId:sub.id});expect(effective.find((l:any)=>l.source.id===two.id)).toMatchObject({teacherId:f.teacher2.id,substitutionId:null});expect((await db.scheduleLesson.findUnique({where:{id:one.id}})).teacherId).toBe(f.teacher.id)});
 it('shows the dated change only in its own child timetable and sends optional parent notices without absence notes',async()=>{const f=await setup(),pupils=await seedEnrolledStudents(f.c,['Synthetic own child'],{startDate:new Date(scheduleToday()),endDate:new Date(f.end)},true,true),parent=await otherRole('PARENT'),session=await db.session.findUnique({where:{tokenHash:digest(parent.cookies.get('maktab_session')!)}}),link=await db.studentGuardian.findFirst({where:{studentId:pupils[0].id}});await fixtures.guardian.update({where:{id:link.guardianId},data:{userId:session.userId}});const sub=await confirmed(f,{decision:'SUBJECT',subjectId:f.second.id,notifyParents:true});const mine=await parent.send('/timetable/mine','POST',{date:f.date,studentId:pupils[0].id});expect(mine.status,JSON.stringify(mine.data)).toBe(201);expect(mine.data.items[0]).toMatchObject({substitution:true,subject:f.second.name});expect((await parent.send('/timetable/mine','POST',{date:f.date,studentId:randomUUID()})).status).toBe(404);expect((await parent.send('/substitutions/absences','POST',{date:f.date})).status).toBe(403);const inbox=await parent.send('/community/inbox');expect(inbox.status).toBe(200);expect(inbox.data.items.some((n:any)=>n.id===sub.id)).toBe(true);expect(JSON.stringify(inbox.data)).not.toContain('medical');await fixtures.studentGuardian.updateMany({where:{guardianId:link.guardianId},data:{validTo:new Date()}});const closed=await parent.send('/community/inbox');expect([401,200]).toContain(closed.status);if(closed.status===200)expect(closed.data.total).toBe(0)});

 it('completes only elapsed confirmed lessons and never fabricates a journal completion',async()=>{const f=await setup(true),sms=app.get(require('../apps/api/dist/sms-provider').SmsProvider);vi.spyOn(sms,'ready').mockReturnValue(false);const sub=await confirmed(f),worker=app.get(require('../apps/api/dist/substitution-worker').SubstitutionWorker),clock=require('../apps/api/dist/school-clock').schoolClock();await worker.once();const row=await db.lessonSubstitution.findUnique({where:{id:sub.id}}),elapsed=f.date<clock.date||f.date===clock.date&&sub.endMinute<=clock.minute;expect(row.status).toBe(elapsed?'COMPLETED':'CONFIRMED');expect(await db.journalCompletion.count()).toBe(0);await worker.once();expect(await db.auditEvent.count({where:{entityId:sub.id,action:'SUBSTITUTION_COMPLETED'}})).toBe(elapsed?1:0)});
 it('claims SMS jobs once, honors the segment budget and never retries unknown delivery',async()=>{const f=await setup(),sms=app.get(require('../apps/api/dist/sms-provider').SmsProvider);vi.spyOn(sms,'ready').mockReturnValue(true);const send=vi.spyOn(sms,'send').mockResolvedValue({state:'UNKNOWN'});await fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{phone:'+998900099911'}});await fixtures.smsBudget.create({data:{schoolId:'school',month:scheduleToday().slice(0,7),limit:100}});const sub=await confirmed(f),worker=app.get(require('../apps/api/dist/substitution-worker').SubstitutionWorker);expect((await db.substitutionNotice.findFirst()).smsState).toBe('QUEUED');await worker.once();expect(send).toHaveBeenCalledTimes(1);expect((await db.substitutionNotice.findFirst({where:{substitutionId:sub.id}})).smsState).toBe('UNKNOWN');expect((await db.smsBudget.findFirst()).reserved).toBeGreaterThan(0);await worker.once();expect(send).toHaveBeenCalledTimes(1)});
 it('skips queued SMS after sender authorization changes while retaining the platform notice',async()=>{const f=await setup(),sms=app.get(require('../apps/api/dist/sms-provider').SmsProvider);vi.spyOn(sms,'ready').mockReturnValue(true);const send=vi.spyOn(sms,'send').mockResolvedValue({state:'ACCEPTED',id:'SYNTHETIC'});await fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{phone:'+998900099912'}});await fixtures.smsBudget.create({data:{schoolId:'school',month:scheduleToday().slice(0,7),limit:100}});const sub=await confirmed(f);await fixtures.user.update({where:{id:directorId},data:{securityVersion:{increment:1}}});await app.get(require('../apps/api/dist/substitution-worker').SubstitutionWorker).once();expect(send).not.toHaveBeenCalled();expect((await db.substitutionNotice.findFirst({where:{substitutionId:sub.id}})).smsState).toBe('SKIPPED');expect(await db.substitutionNotice.count()).toBe(1)});

 it('rejects moving onto another occurrence of the same weekly source instead of hiding or duplicating it',async()=>{const f=await setup();const r=await f.a.send('/substitutions/choose','POST',choice(f,{decision:'MOVE',targetDate:scheduleAdd(f.date,7),ordinal:2}));expect(r.status).toBe(409);expect(await db.lessonSubstitution.count()).toBe(0)});
 it('retains a visible cancellation badge in the child calendar while excluding the lesson from teaching availability',async()=>{const f=await setup();await confirmed(f,{decision:'CANCEL',teacherId:undefined});const effective=require('../apps/api/dist/schedule-effective'),normal=await db.$transaction((tx:any)=>effective.effectiveDay(tx,'school',f.date)),visible=await db.$transaction((tx:any)=>effective.effectiveDay(tx,'school',f.date,false,true));expect(normal).toHaveLength(0);expect(visible[0]).toMatchObject({cancelled:true,subject:f.subject.name});});
 it('protects approved future teacher and room resources from silently becoming invalid',async()=>{const f=await setup();await confirmed(f);await expect(fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{active:false}})).rejects.toBeDefined();await expect(fixtures.room.update({where:{id:f.room.id},data:{capacity:1}})).rejects.toBeDefined();expect((await db.staffProfile.findUnique({where:{id:f.teacher2.id}})).active).toBe(true)});

 it('skips SMS if the destination phone changed after confirmation',async()=>{const f=await setup(),sms=app.get(require('../apps/api/dist/sms-provider').SmsProvider);vi.spyOn(sms,'ready').mockReturnValue(true);const send=vi.spyOn(sms,'send').mockResolvedValue({state:'ACCEPTED',id:'SYNTHETIC'});await fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{phone:'+998900099913'}});await fixtures.smsBudget.create({data:{schoolId:'school',month:scheduleToday().slice(0,7),limit:100}});await confirmed(f);await fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{phone:'+998900099914'}});await app.get(require('../apps/api/dist/substitution-worker').SubstitutionWorker).once();expect(send).not.toHaveBeenCalled();expect((await db.substitutionNotice.findFirst()).smsState).toBe('SKIPPED')});
 it('rejects two moved occurrences of the same recurring source on a single target day',async()=>{const f=await setup(),end=scheduleAdd(f.date,7);await f.a.send('/substitutions/absence/'+f.absence.id+'/edit','POST',{teacherId:f.teacher.id,reason:'SICK',startDate:f.date,endDate:end,ordinals:[],note:'Synthetic extended absence',version:f.absence.version});const targetDate=scheduleAdd(f.date,8);await chosen(f,{decision:'MOVE',targetDate,ordinal:1});const result=await f.a.send('/substitutions/choose','POST',choice(f,{date:end,decision:'MOVE',targetDate,ordinal:2}));expect(result.status).toBe(409);expect(await db.lessonSubstitution.count()).toBe(1)});

 it('keeps a moved lesson source valid through its future target date',async()=>{const f=await setup(),targetDate=scheduleAdd(f.date,1),sub=await confirmed(f,{decision:'MOVE',targetDate,ordinal:2});await expect(fixtures.scheduleLesson.update({where:{id:f.source.id},data:{endDate:new Date(targetDate),version:{increment:1}}})).rejects.toThrow('SUBSTITUTION_SCHEDULE_LOCK');expect((await db.lessonSubstitution.findUnique({where:{id:sub.id}})).status).toBe('CONFIRMED');expect((await db.scheduleLesson.findUnique({where:{id:f.source.id}})).endDate.getTime()).toBeGreaterThan(new Date(targetDate).getTime())});

 it('aligns moved level groups by actual minutes when class period numbers differ',async()=>{const f=await setup(),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.second.id,classIds:[f.c.id,f.c2.id],mode:'LEVEL_GROUP',code:'SUB_CLOCK',name:'Synthetic common clock',startDate:scheduleToday(),endDate:f.end}),groups=[];for(let i=0;i<2;i++)groups.push(await f.post('/groups',{schemeId:scheme.id,code:'CLOCK_G'+i,name:'Synthetic clock group '+i,capacity:5,teacherId:i?f.teacher2.id:f.teacher.id,startDate:scheduleToday(),endDate:f.end}));const source=await f.post('/schedule/lessons',{...f.body,planId:undefined,groupId:groups[0].id,slotId:f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2).id}),dated=await db.scheduleLesson.findUnique({where:{id:source.id}}),first=f.bell.slots.find((s:any)=>s.weekday===2&&s.ordinal===1),target=f.bell.slots.find((s:any)=>s.weekday===2&&s.ordinal===2);await fixtures.$transaction(async(tx:any)=>{const b=await tx.bellSchedule.create({data:{schoolId:'school',academicYearId:f.year.id,name:'Synthetic ordinal offset',shift:'MORNING',weekDays:5,startDate:dated.startDate,endDate:dated.endDate,allClasses:false}});await tx.bellScheduleClass.create({data:{schoolId:'school',scheduleId:b.id,classId:f.c2.id}});const other=f.bell.slots.filter((s:any)=>s.weekday!==2).map((s:any)=>({schoolId:'school',scheduleId:b.id,weekday:s.weekday,ordinal:s.ordinal,startMinute:s.startMinute,endMinute:s.endMinute}));await tx.bellSlot.createMany({data:[...other,{schoolId:'school',scheduleId:b.id,weekday:2,ordinal:1,startMinute:first.startMinute,endMinute:first.startMinute+20},{schoolId:'school',scheduleId:b.id,weekday:2,ordinal:2,startMinute:first.startMinute+30,endMinute:first.startMinute+50},{schoolId:'school',scheduleId:b.id,weekday:2,ordinal:3,startMinute:target.startMinute,endMinute:target.endMinute}]})});const sub=await confirmed({...f,source},{decision:'MOVE',targetDate:scheduleAdd(f.date,1),ordinal:2});expect(sub).toMatchObject({ordinal:2,startMinute:target.startMinute,endMinute:target.endMinute});expect((await db.scheduleLesson.findUnique({where:{id:source.id}})).teacherId).toBe(f.teacher.id)});
 function shortSynthetic(t:any){return t.lastName+' '+t.firstName.slice(0,1)+'.'}
});

describe('teaching assignment matrix: allocations, temporal history and private import',()=>{
 async function setup(){const f=await scheduleFixture();await fixtures.academicYear.update({where:{id:f.year.id},data:{status:'ACTIVE'}});await fixtures.term.update({where:{id:f.term.id},data:{startDate:new Date(f.start)}});await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:5}});const board=await f.post('/teaching-assignments/board',{yearId:f.year.id});const choice={yearId:f.year.id,classIds:[f.c.id],subjectId:f.subject.id,parts:[{teacherId:f.teacher.id,hours:5}],plannedHours:5,startDate:f.start,endDate:f.end};return {...f,board,choice}}
 it('requires authentication, manager role, CSRF and exact fields on every assignment path',async()=>{const f=await setup(),anon=new Agent();await anon.prepare();expect((await anon.send('/teaching-assignments/board','POST',{yearId:f.year.id})).status).toBe(401);for(const role of ['TEACHER','ACCOUNTANT','PARENT','STUDENT','ASSISTANT']){const a=await otherRole(role),expected=role==='PARENT'?401:403;for(const path of ['board','preview','save','end','copy','commit','template','export','import'])expect((await a.send('/teaching-assignments/'+path,'POST',{})).status,role+' '+path).toBe(expected)}expect((await f.a.send('/teaching-assignments/save','POST',{...f.choice,fingerprint:f.board.fingerprint},{'x-csrf-token':'forged'})).status).toBe(403);expect((await f.a.send('/teaching-assignments/board','POST',{yearId:f.year.id,actorId:directorId})).status).toBe(400)});
 it('atomically assigns multiple classes with two teachers and preserves independent timetable sources',async()=>{const f=await setup(),body={...f.choice,classIds:[f.c.id,f.c2.id],parts:[{teacherId:f.teacher.id,hours:3},{teacherId:f.teacher2.id,hours:2}]},preview=await f.post('/teaching-assignments/preview',body),saved=await f.post('/teaching-assignments/save',{...body,fingerprint:preview.fingerprint});expect(saved.created).toBe(4);const plans=await db.classTeachingPlan.findMany({where:{startDate:{lt:new Date(scheduleAdd(f.end,1))},endDate:{gt:new Date(f.start)}}});expect(plans).toHaveLength(4);expect(new Set(plans.filter((p:any)=>p.classId===f.c.id).map((p:any)=>p.splitKey)).size).toBe(1);expect(plans.filter((p:any)=>p.teacherId===f.teacher.id).map((p:any)=>p.weeklyHours)).toEqual([3,3]);const board=await f.post('/timetable/board',{yearId:f.year.id,termId:f.term.id});expect(board.sources.filter((s:any)=>s.subject.id===f.subject.id)).toHaveLength(4);expect(await db.teachingRequirement.count()).toBe(2);expect((await db.classTeachingPlan.findUnique({where:{id:f.plan.id}})).startDate).toEqual(new Date(f.start))});
 it('counts concurrent weekly load without double-counting replaced assignments and requires overload acknowledgement',async()=>{const f=await setup(),preview=await f.post('/teaching-assignments/preview',f.choice);expect(preview.candidates.find((c:any)=>c.id===f.teacher.id)).toMatchObject({current:5,projected:5});const body={...f.choice,classIds:[f.c.id,f.c2.id],parts:[{teacherId:f.teacher.id,hours:10}],plannedHours:10},over=await f.post('/teaching-assignments/preview',body);expect(over.overloaded).toContain(f.teacher.id);expect((await f.a.send('/teaching-assignments/save','POST',{...body,fingerprint:over.fingerprint})).status).toBe(409);expect((await f.a.send('/teaching-assignments/save','POST',{...body,fingerprint:over.fingerprint,acknowledgeOverload:true})).status).toBe(201)});
 it('rejects stale snapshots, foreign identifiers, duplicate teachers and unqualified employees without partial writes',async()=>{const f=await setup();expect((await f.a.send('/teaching-assignments/save','POST',{...f.choice,fingerprint:'0'.repeat(64)})).status).toBe(409);expect((await f.a.send('/teaching-assignments/preview','POST',{...f.choice,classIds:[randomUUID()]})).status).toBe(400);expect((await f.a.send('/teaching-assignments/preview','POST',{...f.choice,parts:[{teacherId:f.teacher.id,hours:3},{teacherId:f.teacher.id,hours:2}]})).status).toBe(400);await fixtures.staffSubject.deleteMany({where:{staffId:f.teacher2.id}});expect((await f.a.send('/teaching-assignments/preview','POST',{...f.choice,parts:[{teacherId:f.teacher2.id,hours:5}]})).status).toBe(409);expect(await db.classTeachingPlan.count()).toBe(1);expect(await db.teachingRequirement.count()).toBe(0)});
 it('retains both sides of a dated replacement and migrates published lesson series to split sources',async()=>{const f=await setup();for(const ordinal of [1,2])await f.post('/schedule/lessons',{...f.body,slotId:f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===ordinal).id});const originals=await db.scheduleLesson.findMany(),startDate=scheduleAdd(f.start,7),endDate=scheduleAdd(f.start,20),body={...f.choice,startDate,endDate,parts:[{teacherId:f.teacher.id,hours:3},{teacherId:f.teacher2.id,hours:2}]},preview=await f.post('/teaching-assignments/preview',body);await f.post('/teaching-assignments/save',{...body,fingerprint:preview.fingerprint});const plans=await db.classTeachingPlan.findMany(),lessons=await db.scheduleLesson.findMany();expect(plans.filter((p:any)=>p.startDate<=new Date(startDate)&&p.endDate>new Date(startDate))).toHaveLength(2);expect(plans.filter((p:any)=>p.startDate<=new Date(scheduleAdd(endDate,1))&&p.endDate>new Date(scheduleAdd(endDate,1)))).toHaveLength(1);expect(lessons.filter((l:any)=>l.startDate.getTime()===new Date(startDate).getTime())).toHaveLength(2);for(const prior of originals){expect(lessons.find((l:any)=>l.id===prior.id).endDate).toEqual(new Date(startDate));expect(lessons.filter((l:any)=>l.seriesId===prior.seriesId)).toHaveLength(3)}});
 it('ends an assignment from an effective date while retaining its plan and requirement history',async()=>{const f=await setup(),date=scheduleAdd(f.start,7);await f.post('/teaching-assignments/save',{...f.choice,fingerprint:f.board.fingerprint});const board=await f.post('/teaching-assignments/board',{yearId:f.year.id}),p=board.plans.find((p:any)=>p.startDate.slice(0,10)===f.start&&p.endDate.slice(0,10)>f.start);await f.post('/teaching-assignments/end',{yearId:f.year.id,id:p.id,version:p.version,effectiveDate:date,fingerprint:board.fingerprint});expect(await db.classTeachingPlan.count()).toBe(2);expect(await db.teachingRequirement.count()).toBe(1);expect((await db.classTeachingPlan.findUnique({where:{id:p.id}})).endDate).toEqual(new Date(date));await expect(db.classTeachingPlan.delete({where:{id:p.id}})).rejects.toBeDefined()});
 it('rolls the whole batch back when audit fails and guards split identities and unrelated overlaps in PostgreSQL',async()=>{const f=await setup(),service=app.get(require('../apps/api/dist/timetable').TimetableService),record=vi.spyOn(service,'record').mockRejectedValueOnce(new Error('Synthetic audit unavailable'));expect((await f.a.send('/teaching-assignments/save','POST',{...f.choice,classIds:[f.c.id,f.c2.id],fingerprint:f.board.fingerprint})).status).toBe(500);record.mockRestore();expect(await db.classTeachingPlan.count()).toBe(1);expect(await db.teachingRequirement.count()).toBe(0);await expect(fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:f.c.id,subjectId:f.subject.id,mode:'WHOLE_CLASS',teacherId:f.teacher2.id,weeklyHours:2,startDate:new Date(f.start),endDate:new Date(f.end)}})).rejects.toThrow('TEACHING_PLAN_OVERLAP');await expect(db.classTeachingPlan.update({where:{id:f.plan.id},data:{splitKey:randomUUID()}})).rejects.toBeDefined()});
 async function upload(f:any,bytes:Buffer){const form=new FormData();form.set('file',new Blob([bytes]),'assignments.xlsx');const res=await domainFixtureFetch(fixtures,base+'/api/teaching-assignments/import?yearId='+f.year.id,{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf},body:form});return {status:res.status,data:await res.json()}}
 it('previews safe Excel privately, commits once, refuses foreign job readers and preserves original files nowhere',async()=>{const f=await setup(),xlsx=require('../apps/api/dist/teacher-xlsx'),bytes=await xlsx.zipParts(xlsx.templateParts([[f.c2.code,f.subject.code,f.teacher.employeeNo,'3',f.start,f.end,f.teacher2.employeeNo,'2']],'assignments')),preview=await upload(f,bytes);expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.issues).toEqual([]);expect(await db.classTeachingPlan.count()).toBe(1);const other=await otherRole('ASSISTANT'),me=await fixtureIdentity(other);await fixtures.staffProfile.create({data:{schoolId:'school',userId:me.id,kind:'STAFF',staffType:'OIBDO',employeeNo:'ASSIGN_DEPUTY',firstName:'Synthetic',lastName:'Deputy',position:'Deputy',startDate:new Date(scheduleToday())}});expect((await other.send('/teaching-assignments/commit','POST',{id:preview.data.id})).status).toBe(404);const saved=await f.post('/teaching-assignments/commit',{id:preview.data.id});expect(saved.created).toBe(2);expect(await f.post('/teaching-assignments/commit',{id:preview.data.id})).toEqual(saved);expect(await db.classTeachingPlan.count()).toBe(3);expect(JSON.stringify(await db.teachingAssignmentJob.findFirst())).not.toContain('PK\\u0003')});
 it('rejects invalid/formula Excel, invalid rows, expired previews and changes since preview',async()=>{const f=await setup(),xlsx=require('../apps/api/dist/teacher-xlsx');expect((await upload(f,Buffer.from('not xlsx'))).status).toBe(400);const parts=xlsx.templateParts([[f.c2.code,f.subject.code,f.teacher.employeeNo,'5',f.start,f.end,'','']],'assignments');const bad={...parts,'xl/worksheets/sheet2.xml':parts['xl/worksheets/sheet2.xml'].replace('</is>','</is><f>1+1</f>')};expect((await upload(f,await xlsx.zipParts(bad))).status).toBe(400);const preview=await upload(f,await xlsx.zipParts(parts));expect(preview.status).toBe(201);await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:4}});expect((await f.a.send('/teaching-assignments/commit','POST',{id:preview.data.id})).status).toBe(409);await fixtures.teachingAssignmentJob.update({where:{id:preview.data.id},data:{expiresAt:new Date(0)}});expect((await f.a.send('/teaching-assignments/commit','POST',{id:preview.data.id})).status).toBe(409);expect(await db.classTeachingPlan.count()).toBe(1)});
 it('previews the preceding year by grade and parallel without copying group identities or silently saving',async()=>{const f=await setup(),start=scheduleAdd(scheduleToday(),-400),end=scheduleAdd(scheduleToday(),-10);const previous=await fixtures.academicYear.create({data:{schoolId:'school',name:'Synthetic previous year',startDate:new Date(start),endDate:new Date(end)}}),cl=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:previous.id,code:'3A',grade:3,label:'A',shift:'MORNING',capacity:24}}),teacher=await fixtures.staffProfile.create({data:{schoolId:'school',employeeNo:'COPY_TEACHER',firstName:'Synthetic',lastName:'Previous',kind:'TEACHER',position:'Teacher',startDate:new Date(start)}});await fixtures.staffSubject.create({data:{schoolId:'school',staffId:teacher.id,subjectId:f.subject.id}});await fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:cl.id,subjectId:f.subject.id,teacherId:teacher.id,mode:'WHOLE_CLASS',weeklyHours:5,startDate:new Date(start),endDate:new Date(scheduleAdd(end,1))}});const promoted=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:f.year.id,code:'4A',grade:4,label:'A',shift:'MORNING',capacity:24}});const preview=await f.post('/teaching-assignments/copy',{yearId:f.year.id,fromYearId:previous.id});expect(preview.issues).toEqual([]);expect(preview.rows).toHaveLength(1);expect(preview.rows[0].classIds).toEqual([f.c.id]);expect(await db.classTeachingPlan.count()).toBe(2);await f.post('/teaching-assignments/commit',{id:preview.id});expect((await db.classTeachingPlan.findFirst({where:{classId:f.c.id,teacherId:teacher.id}})).weeklyHours).toBe(5);const next=await f.post('/teaching-assignments/copy',{yearId:f.year.id,fromYearId:previous.id,mapping:'NEXT_GRADE'});expect(next.rows[0].classIds).toEqual([promoted.id]);expect((await f.a.send('/teaching-assignments/copy','POST',{yearId:f.year.id,fromYearId:f.year.id})).status).toBe(404)});
 it('imports one subject into both split timetable sources within their individual weekly quotas',async()=>{const f=await setup(),body={...f.choice,plannedHours:2,parts:[{teacherId:f.teacher.id,hours:1},{teacherId:f.teacher2.id,hours:1}]},preview=await f.post('/teaching-assignments/preview',body);await f.post('/teaching-assignments/save',{...body,fingerprint:preview.fingerprint});const period={yearId:f.year.id,termId:f.term.id},board=await f.post('/timetable/board',period),form=new FormData();form.set('file',new Blob([await matrixBytes([['1',f.subject.name,'','','',''],['2',f.subject.name,'','','','']])]),'split-timetable.xlsx');const query=new URLSearchParams({...period,classId:f.c.id,version:String(board.version),baseHash:board.baseHash}),res=await domainFixtureFetch(fixtures,base+'/api/timetable/import/preview?'+query,{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf},body:form}),data=await res.json();expect(res.status,JSON.stringify(data)).toBe(201);expect(data.issues.filter((i:any)=>i.kind==='ERROR')).toEqual([]);expect(data.added).toBe(2);expect(new Set(data.entries.map((e:any)=>e.sourceId)).size).toBe(2)});
 it('rejects closed quarters and immediately revokes deputy management access',async()=>{const f=await setup();await fixtures.term.update({where:{id:f.term.id},data:{status:'CLOSED'}});expect((await f.a.send('/teaching-assignments/preview','POST',f.choice)).status).toBe(409);expect(await db.classTeachingPlan.count()).toBe(1);const t=await otherRole('ASSISTANT'),me=await fixtureIdentity(t),profile=await fixtures.staffProfile.create({data:{schoolId:'school',userId:me.id,employeeNo:'ASSIGN_ALLOWED',firstName:'Synthetic',lastName:'Deputy',staffType:'OIBDO',kind:'STAFF',position:'Deputy',startDate:new Date(scheduleToday())}});expect((await t.send('/teaching-assignments/board','POST',{yearId:f.year.id})).status).toBe(201);await fixtures.staffProfile.update({where:{id:profile.id},data:{employmentStatus:'ON_LEAVE'}});expect((await t.send('/teaching-assignments/board','POST',{yearId:f.year.id})).status).toBe(403)});

 it('keeps curriculum hours independent from allocated hours and reports an under-allocation',async()=>{const f=await setup();await f.post('/teaching-assignments/save',{...f.choice,fingerprint:f.board.fingerprint});const board=await f.post('/teaching-assignments/board',{yearId:f.year.id}),body={...f.choice,parts:[{teacherId:f.teacher.id,hours:4}],plannedHours:5},preview=await f.post('/teaching-assignments/preview',body);expect(preview.mismatch).toBe(true);await f.post('/teaching-assignments/save',{...body,fingerprint:preview.fingerprint});expect((await db.teachingRequirement.findFirst({where:{classId:f.c.id}})).weeklyHours).toBe(5);expect((await db.classTeachingPlan.findMany({where:{classId:f.c.id,startDate:{lte:new Date(f.start)},endDate:{gt:new Date(f.start)}}})).map((p:any)=>p.weeklyHours)).toEqual([4]);const incomplete=await f.post('/timetable/board',{yearId:f.year.id,termId:f.term.id});expect(incomplete.sources[0].problems.join(' ')).toContain('fan rejasi 5');const corrected={...body,plannedHours:4,updatePlannedHours:true},review=await f.post('/teaching-assignments/preview',corrected);await f.post('/teaching-assignments/save',{...corrected,fingerprint:review.fingerprint});expect((await db.teachingRequirement.findFirst({where:{classId:f.c.id}})).weeklyHours).toBe(4)});
 it('returns actual affected lessons and the same teacher workload to the staff profile',async()=>{const f=await setup();await f.post('/schedule/lessons',f.body);const preview=await f.post('/teaching-assignments/preview',{...f.choice,parts:[{teacherId:f.teacher2.id,hours:5}]});expect(preview.affectedLessons).toHaveLength(1);expect(preview.affectedLessons[0]).toMatchObject({classId:f.c.id,teacherId:f.teacher.id,ordinal:1});const summary=await f.post('/teaching-assignments/staff',{yearId:f.year.id,teacherId:f.teacher.id});expect(summary).toMatchObject({load:5,limit:18});expect(JSON.stringify(summary)).not.toMatch(/phone|password|totp/);expect((await f.a.send('/teaching-assignments/staff','POST',{yearId:f.year.id,teacherId:randomUUID()})).status).toBe(404);const a=await otherRole('TEACHER');expect((await a.send('/teaching-assignments/staff','POST',{yearId:f.year.id,teacherId:f.teacher.id})).status).toBe(403)});

 it('previews and commits 200 checked assignments atomically within the bounded import budget',async()=>{const f=await setup(),classes=await fixtures.schoolClass.createManyAndReturn({data:Array.from({length:100},(_,n)=>({schoolId:'school',academicYearId:f.year.id,code:'7'+String.fromCharCode(65+Math.floor(n/26))+String.fromCharCode(65+n%26),grade:7,label:String.fromCharCode(65+Math.floor(n/26))+String.fromCharCode(65+n%26),shift:'MORNING',capacity:24}))}),xlsx=require('../apps/api/dist/teacher-xlsx'),rows=classes.flatMap((c:any)=>[f.subject,f.second].map(sub=>[c.code,sub.code,f.teacher.employeeNo,'1',f.start,f.end,'',''])),preview=await upload(f,await xlsx.zipParts(xlsx.templateParts(rows,'assignments')));expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.rows).toHaveLength(200);expect(preview.data.issues).toEqual([]);const saved=await f.post('/teaching-assignments/commit',{id:preview.data.id,acknowledgeOverload:true});expect(saved.created).toBe(200);expect(await db.teachingRequirement.count()).toBe(200);expect(await db.classTeachingPlan.count()).toBe(201)});

 it('revokes an old teacher scope when the replacement starts before its first actual lesson',async()=>{const f=await setup();await f.post('/schedule/lessons',f.body);const a=await otherRole('TEACHER'),b=await otherRole('TEACHER'),aUser=(await db.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session')!)}})).userId,bUser=(await db.session.findUnique({where:{tokenHash:digest(b.cookies.get('maktab_session')!)}})).userId;await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{userId:aUser}});await fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{userId:bUser}});const body={...f.choice,parts:[{teacherId:f.teacher2.id,hours:5}]},preview=await f.post('/teaching-assignments/preview',body),saved=await f.post('/teaching-assignments/save',{...body,fingerprint:preview.fingerprint});const old=await a.send('/journal/catalog?academicYearId='+f.year.id+'&termId='+f.term.id),current=await b.send('/journal/catalog?academicYearId='+f.year.id+'&termId='+f.term.id);expect(old.status,JSON.stringify(old.data)).toBe(200);expect(current.status,JSON.stringify(current.data)).toBe(200);expect(old.data.scopes.some((s:any)=>s.id===f.plan.id)).toBe(false);expect(current.data.scopes.some((s:any)=>saved.ids.includes(s.id))).toBe(true)});

});

describe('lesson attendance: shared journal, dated scope and daily monitoring',()=>{
 afterEach(()=>vi.useRealTimers());
 async function attendanceRole(role:string){const a=await otherRole(role);await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});await a.prepare();return a;}
 async function setup(start?:string){
  const f=await scheduleFixture(start);await fixtures.academicYear.update({where:{id:f.year.id},data:{status:'ACTIVE'}});await fixtures.term.update({where:{id:f.term.id},data:{status:'OPEN'}});await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:2}});
  const first=await f.post('/schedule/lessons',f.body),second=await f.post('/schedule/lessons',{...f.body,slotId:f.bell.slots.find((s:any)=>s.weekday===1&&s.ordinal===2).id});
  const students=await fixtures.student.createManyAndReturn({data:['One','Two','Three'].map(firstName=>({schoolId:'school',firstName,lastName:'Synthetic',birthDate:new Date('2016-01-01'),status:'ACTIVE'}))});await fixtures.classEnrollment.createMany({data:students.map((p:any)=>({schoolId:'school',studentId:p.id,classId:f.c.id,startDate:new Date(scheduleToday()),endDate:new Date(scheduleAdd(f.end,1))}))});
  const aTeacher=await attendanceRole('TEACHER');
  const tokenHash=digest(aTeacher.cookies.get('maktab_session')),session=await fixtures.session.findUnique({where:{tokenHash}});await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{userId:session.userId}});
  const home=await attendanceRole('TEACHER'),hs=await fixtures.session.findUnique({where:{tokenHash:digest(home.cookies.get('maktab_session'))}});await fixtures.staffProfile.update({where:{id:f.teacher2.id},data:{userId:hs.userId}});await fixtures.schoolClass.update({where:{id:f.c.id},data:{homeroomTeacherId:f.teacher2.id}});
  vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(new Date(f.start+'T07:00:00Z'));await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});
  for(const agent of [f.a,aTeacher,home])await agent.prepare();
  return {...f,secondarySubject:f.second,date:f.start,first,second,students,aTeacher,home};
 }
 const body=(f:any,source=f.first,more={})=>({date:f.date,sourceId:source.id,version:0,rows:f.students.map((p:any)=>({studentId:p.id,status:'PRESENT',note:''})),finalize:true,reason:'',...more});
 async function send(a:any,path:string,b:any){return a.send('/attendance/'+path,'POST',b)}
 it('saves one journal attendance click without marking classmates or the next lesson, and enforces scope, versions and audit',async()=>{
  const f=await setup(),quick=(more={})=>({sourceId:f.first.id,date:f.date,studentId:f.students[0].id,status:'PRESENT',version:0,...more});
  const saved=await send(f.aTeacher,'quick',quick());expect(saved.status,JSON.stringify(saved.data)).toBe(201);
  const first=await send(f.aTeacher,'lesson',{sourceId:f.first.id,date:f.date});expect(first.data.rows.find((p:any)=>p.id===f.students[0].id).status).toBe('PRESENT');expect(first.data.rows.filter((p:any)=>p.status==='UNKNOWN')).toHaveLength(2);
  const second=await send(f.aTeacher,'lesson',{sourceId:f.second.id,date:f.date});expect(second.data.rows.every((p:any)=>p.status==='UNKNOWN')).toBe(true);
  expect((await send(f.aTeacher,'quick',quick())).status).toBe(409);
  expect((await send(f.aTeacher,'quick',quick({studentId:randomUUID(),version:saved.data.version}))).status).toBe(403);
  expect((await send(f.aTeacher,'quick',quick({teacherId:f.teacher2.id,version:saved.data.version}))).status).toBe(400);
  const other=await attendanceRole('ASSISTANT');expect((await send(other,'quick',quick())).status).toBe(403);
  const before=await db.journalLesson.findFirst({where:{sourceId:f.first.id}});
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_quick_attendance CHECK(action<>$$ATTENDANCE_SAVED$$) NOT VALID');
  try{expect((await send(f.aTeacher,'quick',quick({status:'ABSENT',version:saved.data.version}))).status).toBe(500);expect((await db.journalLesson.findUnique({where:{id:before.id}})).version).toBe(before.version);expect((await db.journalParticipant.findFirst({where:{lessonId:before.id,studentId:f.students[0].id}})).attendance).toBe('PRESENT')}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_quick_attendance')}
  const partialRows=f.students.map((p:any,i:number)=>({studentId:p.id,status:i?'UNKNOWN':'PRESENT',note:''}));
  const draft=await send(f.aTeacher,'save',body(f,f.first,{version:saved.data.version,rows:partialRows,finalize:false}));expect(draft.status,JSON.stringify(draft.data)).toBe(201);
  expect((await send(f.aTeacher,'save',body(f,f.first,{version:draft.data.version,rows:partialRows}))).status).toBe(409);
  const complete=await send(f.aTeacher,'save',body(f,f.first,{version:draft.data.version}));expect(complete.status,JSON.stringify(complete.data)).toBe(201);expect(complete.data.finalized).toBe(true);
 });
 it("explains empty dates without exposing other teachers, drafts or closure reasons", async () => {
   const f = await setup();
   const none = await send(f.aTeacher, "day", { date: scheduleAdd(f.date, 1) });
   expect(none.data.lessons).toEqual([]);
   expect(none.data.empty.code).toBe("NO_LESSONS_TODAY");
   const unassignedClass = await send(f.a, "day", {date:f.date,classId:f.c2.id});
   expect(unassignedClass.data.lessons).toEqual([]);
   expect(unassignedClass.data.empty.code).toBe("ASSIGNMENT_REQUIRED");
   await fixtures.schoolClosure.create({
     data: {
       schoolId: "school",
       startDate: new Date(f.date),
       endDate: new Date(f.date),
       reason: "Private administrative reason",
       createdById: directorId,
     },
   });
   const closed = await send(f.aTeacher, "day", { date: f.date });
   expect(closed.data.empty.code).toBe("CLOSED_DAY");
   expect(JSON.stringify(closed.data)).not.toContain(
     "Private administrative reason",
   );
   const outside = await send(f.aTeacher, "day", {
     date: scheduleAdd(f.end, 30),
   });
   expect(outside.data.empty.code).toBe("OUTSIDE_TERM");
   const other = await attendanceRole("TEACHER"),
     session = await fixtures.session.findUnique({
       where: { tokenHash: digest(other.cookies.get("maktab_session")) },
     });
   await fixtures.staffProfile.create({
     data: {
       schoolId: "school",
       userId: session.userId,
       employeeNo: "ATT_UNASSIGNED",
       firstName: "Unassigned",
       lastName: "Synthetic",
       kind: "TEACHER",
       position: "Teacher",
       startDate: new Date(f.date),
     },
   });
   const unassigned = await send(other, "day", {
     date: scheduleAdd(f.date, 1),
   });
   expect(unassigned.data.empty.code).toBe("ASSIGNMENT_REQUIRED");
   expect(JSON.stringify(unassigned.data)).not.toContain(f.teacher2.id);
 });
 it('denies anonymous, wrong roles, CSRF, extra fields and foreign source IDs',async()=>{const f=await setup(),anon=new Agent();await anon.prepare();for(const role of ['ACCOUNTANT','PARENT','STUDENT']){const a=await attendanceRole(role);expect([401,403]).toContain((await send(a,'meta',{})).status);expect([401,403]).toContain((await send(a,'save',body(f))).status)}expect((await send(anon,'day',{date:f.date})).status).toBe(401);expect((await f.a.send('/attendance/save','POST',body(f),{'x-csrf-token':''})).status).toBe(403);expect((await send(f.a,'save',{...body(f),schoolId:'foreign'})).status).toBe(400);expect((await send(f.a,'lesson',{date:f.date,sourceId:randomUUID()})).status).toBe(404);expect((await send(f.aTeacher,'school',{date:f.date})).status).toBe(403);expect((await send(f.aTeacher,'month',{classId:f.c.id,month:f.date.slice(0,7)})).status).toBe(404)});
 it('keeps defaults unpersisted until save, shares final attendance with journal and detects skipped lessons',async()=>{const f=await setup(),detail=await send(f.aTeacher,'lesson',{date:f.date,sourceId:f.first.id});expect(detail.status,JSON.stringify(detail.data)).toBe(201);expect(detail.data.rows.every((p:any)=>p.status==='UNKNOWN')).toBe(true);expect(await db.journalLesson.count()).toBe(0);expect((await send(f.aTeacher,'save',body(f))).status).toBe(201);const b=body(f,f.second);b.rows[0].status='ABSENT';expect((await send(f.aTeacher,'save',b)).status).toBe(201);expect(await db.journalParticipant.count({where:{attendance:'PRESENT'}})).toBe(5);const board=await send(f.a,'school',{date:f.date});expect(board.data.stats).toMatchObject({present:3,known:3,total:3,rate:100,skipped:1,missing:0});const month=await send(f.home,'month',{classId:f.c.id,month:f.date.slice(0,7)});expect(month.status,JSON.stringify(month.data)).toBe(201);expect(month.data.rows.find((p:any)=>p.id===f.students[0].id)).toMatchObject({absent:0,skipped:1,rate:100});expect(month.data.rows[0].days[0].lessons).toHaveLength(2)});
 it('does not infer school attendance from a later lesson when the first is unmarked',async()=>{const f=await setup(),b=body(f,f.second);b.rows[0].status='ABSENT';expect((await send(f.aTeacher,'save',b)).status).toBe(201);const school=await send(f.a,'school',{date:f.date});expect(school.data.stats).toMatchObject({known:0,skipped:0,missing:1});const monthly=await send(f.home,'month',{classId:f.c.id,month:f.date.slice(0,7)});expect(monthly.data.rows.find((p:any)=>p.id===f.students[0].id)).toMatchObject({known:0,absent:0,skipped:0})});
 it('keeps drafts distinct from finalization and rejects stale writes without partial edits',async()=>{const f=await setup(),draft=await send(f.aTeacher,'save',body(f,f.first,{finalize:false}));expect(draft.status,JSON.stringify(draft.data)).toBe(201);expect((await send(f.a,'school',{date:f.date})).data.stats.known).toBe(0);const stale=body(f);stale.rows[0].status='ABSENT';expect((await send(f.aTeacher,'save',stale)).status).toBe(409);expect(await db.journalParticipant.count({where:{attendance:'ABSENT'}})).toBe(0);expect((await send(f.aTeacher,'save',body(f,f.first,{version:draft.data.version}))).status).toBe(201);expect(await db.attendanceSeal.count({where:{finalizedAt:{not:null}}})).toBe(1)});
 it('permits homeroom corrections but denies unrelated teachers and roster injection',async()=>{const f=await setup(),unrelated=await attendanceRole('TEACHER'),us=await fixtures.session.findUnique({where:{tokenHash:digest(unrelated.cookies.get('maktab_session'))}});await fixtures.staffProfile.create({data:{schoolId:'school',userId:us.userId,employeeNo:'ATT_OTHER',firstName:'Other',lastName:'Synthetic',kind:'TEACHER',position:'Teacher',startDate:new Date(f.start)}});expect((await send(unrelated,'lesson',{date:f.date,sourceId:f.first.id})).status).toBe(404);expect((await send(f.home,'save',body(f))).status).toBe(201);const b=body(f,f.second);b.rows[0].studentId=randomUUID();expect((await send(f.home,'save',b)).status).toBe(403);expect(await db.journalLesson.count()).toBe(1)});
 it('enforces lesson start, two-day teacher limit, correction reasons and closed terms',async()=>{const f=await setup();vi.setSystemTime(new Date(f.date+'T02:00:00Z'));await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});await f.aTeacher.prepare();await f.a.prepare();expect((await send(f.aTeacher,'save',body(f))).status).toBe(409);vi.setSystemTime(new Date(scheduleAdd(f.date,2)+'T07:00:00Z'));await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});await f.aTeacher.prepare();await f.a.prepare();expect((await send(f.aTeacher,'save',body(f))).status).toBe(400);expect((await send(f.aTeacher,'save',body(f,f.first,{reason:'Synthetic correction'}))).status).toBe(201);vi.setSystemTime(new Date(scheduleAdd(f.date,3)+'T07:00:00Z'));await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});await f.aTeacher.prepare();await f.a.prepare();expect((await send(f.aTeacher,'save',body(f,f.second,{reason:'Synthetic old change'}))).status).toBe(403);expect((await send(f.a,'save',body(f,f.second,{reason:'Synthetic old change'}))).status).toBe(201);await fixtures.term.update({where:{id:f.term.id},data:{status:'CLOSED'}});expect((await send(f.a,'save',body(f,f.first,{version:1,reason:'Synthetic correction'}))).status).toBe(409)});
 it('requires approved excuse requests and keeps date-range excuses authoritative until cancelled',async()=>{const f=await setup(),bad=body(f);bad.rows[0].status='EXCUSED';expect((await send(f.aTeacher,'save',bad)).status).toBe(400);expect(await db.journalLesson.count()).toBe(0);expect((await send(f.home,'excuse',{date:f.date,endDate:f.date,studentId:f.students[0].id,reason:'ILLNESS',note:'Synthetic excuse',application:true})).status).toBe(409);const e=await f.home.send('/student-excuses/create','POST',{requestKey:randomUUID(),date:f.date,endDate:scheduleAdd(f.date,2),studentId:f.students[0].id,reason:'ILLNESS',note:'Synthetic excuse',ordinals:[],notifyParents:true});expect(e.status,JSON.stringify(e.data)).toBe(201);expect((await f.home.send('/student-excuses/'+e.data.id+'/approve','POST',{version:0,reason:''})).status).toBe(201);const detail=await send(f.aTeacher,'lesson',{date:f.date,sourceId:f.first.id});expect(detail.data.rows.find((p:any)=>p.id===f.students[0].id).excuse).toMatchObject({id:e.data.id});expect((await send(f.aTeacher,'save',body(f))).status).toBe(409);const corrected=body(f);corrected.rows[0].status='EXCUSED';expect((await send(f.aTeacher,'save',corrected)).status).toBe(201);expect((await f.home.send('/student-excuses/'+e.data.id+'/cancel','POST',{version:1,reason:'Synthetic cancellation'})).status).toBe(201);const saved=await db.journalLesson.findFirst({where:{sourceId:f.first.id}});expect((await send(f.aTeacher,'save',body(f,f.first,{version:saved.version}))).status).toBe(201)});

 // Link eligibility uses real database time; capture it before the lesson clock advances.
 it('queues parent alerts once, honours preferences and immediately hides revoked inbox access',async()=>{const linkedAt=new Date(),f=await setup(),parent=await attendanceRole('PARENT'),ps=await fixtures.session.findUnique({where:{tokenHash:digest(parent.cookies.get('maktab_session'))}}),guardian=await fixtures.guardian.create({data:{schoolId:'school',userId:ps.userId,lastName:'Synthetic',firstName:'Parent',phone:'+998900000099'}});await fixtures.studentGuardian.create({data:{ cabinetAccess:true,schoolId:'school',studentId:f.students[0].id,guardianId:guardian.id,relationship:'FATHER',confirmedById:directorId,notifications:true,validFrom:linkedAt}});const b=body(f);b.rows[0].status='ABSENT';expect((await send(f.aTeacher,'save',b)).status).toBe(201);expect(await db.attendanceNotice.count({where:{profileKind:'GUARDIAN'}})).toBe(1);expect((await send(f.aTeacher,'save',{...b,version:1})).status).toBe(201);expect(await db.attendanceNotice.count({where:{profileKind:'GUARDIAN'}})).toBe(1);const inbox=await parent.send('/community/inbox');expect(inbox.status,JSON.stringify(inbox.data)).toBe(200);expect(inbox.data.items).toHaveLength(1);await fixtures.guardian.update({where:{id:guardian.id},data:{notifyAttendance:false,version:{increment:1}}});expect((await parent.send('/community/inbox')).data.items).toHaveLength(0);const n=await db.attendanceNotice.findFirst();expect((await parent.send('/community/inbox/'+n.id+'/read','POST',{})).status).not.toBe(201)});
 it('reopens finalization after an electronic journal attendance correction and audits rollback',async()=>{const f=await setup();expect((await send(f.aTeacher,'save',body(f))).status).toBe(201);const l=await db.journalLesson.findFirst(),assessment=await db.journalAssessment.findFirst({where:{lessonId:l.id}});const result=await f.a.send('/journal/lessons/'+l.id+'/save','POST',{version:l.version,assessmentId:assessment.id,topic:'Synthetic topic',privateNote:'',marks:[],attendance:[{studentId:f.students[0].id,attendance:'ABSENT',attendanceNote:''}],reason:'Synthetic correction'});expect(result.status,JSON.stringify(result.data)).toBe(201);expect((await db.attendanceSeal.findUnique({where:{lessonId:l.id}})).finalizedAt).toBe(null);const service=app.get(require('../apps/api/dist/journal').JournalService),spy=vi.spyOn(service,'record').mockRejectedValueOnce(Error('Synthetic audit failure'));const failed=await send(f.aTeacher,'save',body(f,f.second));spy.mockRestore();expect(failed.status).toBe(500);expect(await db.journalLesson.count()).toBe(1)});
 it('keeps private monthly exports behind scope checks and generates safe text XLSX',async()=>{const f=await setup();expect((await send(f.aTeacher,'save',body(f))).status).toBe(201);const raw=await domainFixtureFetch(fixtures,base+'/api/attendance/export',{method:'POST',headers:{cookie:[...f.home.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.home.csrf,'content-type':'application/json'},body:JSON.stringify({classId:f.c.id,month:f.date.slice(0,7)})});expect(raw.status).toBe(201);expect(raw.headers.get('cache-control')).toContain('no-store');expect(Buffer.from(await raw.arrayBuffer()).subarray(0,2).toString()).toBe('PK');expect((await send(f.aTeacher,'export',{classId:f.c2.id,month:f.date.slice(0,7)})).status).toBe(404);expect((await send(f.aTeacher,'export-school',{date:f.date})).status).toBe(403);const school=await domainFixtureFetch(fixtures,base+'/api/attendance/export-school',{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf,'content-type':'application/json'},body:JSON.stringify({date:f.date})});expect(school.status).toBe(201);expect(Buffer.from(await school.arrayBuffer()).subarray(0,2).toString()).toBe('PK');expect(await db.auditEvent.count({where:{action:'ATTENDANCE_SCHOOL_EXPORTED'}})).toBe(1)});
 it('uses confirmed substitution ownership without exposing the absent teacher lesson',async()=>{const f=await setup(),absence=await f.post('/substitutions/absence',{requestKey:randomUUID(),teacherId:f.teacher.id,reason:'SICK',startDate:f.date,endDate:f.date,ordinals:[1],note:'Synthetic absence'}),choice=await f.post('/substitutions/choose',{date:f.date,absenceId:absence.id,sourceId:f.first.id,version:0,decision:'TEACHER',teacherId:f.teacher2.id,roomId:f.room.id,acknowledgeLimit:false,notifyParents:false,note:''}),confirmed=await f.post('/substitutions/'+choice.id+'/confirm',{version:choice.version});expect(confirmed.status).toBe('CONFIRMED');expect((await send(f.aTeacher,'lesson',{date:f.date,sourceId:f.first.id})).status).toBe(404);const detail=await send(f.home,'lesson',{date:f.date,sourceId:f.first.id});expect(detail.data.substitution).toBe(true);expect((await send(f.home,'save',body(f))).status).toBe(201);expect(await db.journalLesson.findFirst({where:{sourceId:f.first.id}})).toMatchObject({teacherId:f.teacher2.id,substitutionId:choice.id});const next=await send(f.aTeacher,'lesson',{date:f.date,sourceId:f.second.id});expect(next.data.rows.find((p:any)=>p.id===f.students[0].id).firstStatus).toBe('PRESENT')});
 it.each(['INTERNAL_GROUP','LEVEL_GROUP'])('limits %s attendance to dated group membership, including homeroom subsets',async mode=>{const f=await setup(),pupils=await seedEnrolledStudents(f.c2,['Group one','Group two','Group three','Group four'],{startDate:new Date(f.year.startDate),endDate:new Date(f.end)}),scheme=await f.post('/groups/schemes',{academicYearId:f.year.id,subjectId:f.secondarySubject.id,classIds:mode==='LEVEL_GROUP'?[f.c.id,f.c2.id]:[f.c2.id],mode,code:'ATT_GROUPS',name:'Synthetic attendance groups',startDate:f.year.startDate.slice(0,10),endDate:f.end}),groups=[];for(let i=0;i<2;i++)groups.push(await f.post('/groups',{schemeId:scheme.id,code:'ATT_G'+i,name:'Attendance group '+i,startDate:f.year.startDate.slice(0,10),endDate:f.end,capacity:2,teacherId:i?f.teacher2.id:f.teacher.id}));const firstMembers=mode==='LEVEL_GROUP'?[f.students[0].id,pupils[0].id]:[pupils[0].id,pupils[1].id];await f.post('/groups/'+groups[0].id+'/members',{version:groups[0].version,date:f.year.startDate.slice(0,10),reason:'Synthetic group roster',studentIds:firstMembers});await f.post('/groups/'+groups[1].id+'/members',{version:groups[1].version,date:f.year.startDate.slice(0,10),reason:'Synthetic group roster',studentIds:[pupils[2].id]});const date=scheduleAdd(f.date,1),slot=f.bell.slots.find((s:any)=>s.weekday===2&&s.ordinal===1),source=await f.post('/schedule/lessons',{termId:f.term.id,slotId:slot.id,groupId:groups[0].id,roomId:f.room.id,startDate:f.date,endDate:f.end});vi.setSystemTime(new Date(date+'T07:00:00Z'));await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});for(const a of [f.a,f.aTeacher,f.home])await a.prepare();const d=await send(f.aTeacher,'lesson',{date,sourceId:source.id});expect(d.status,JSON.stringify(d.data)).toBe(201);expect(d.data.rows.map((p:any)=>p.id).sort()).toEqual([...firstMembers].sort());expect((await send(f.aTeacher,'save',{date,sourceId:source.id,version:0,rows:firstMembers.map(studentId=>({studentId,status:'PRESENT',note:''})),reason:'',finalize:true})).status).toBe(201);if(mode==='LEVEL_GROUP'){const h=await send(f.home,'lesson',{date,sourceId:source.id});expect(h.data.rows.map((p:any)=>p.id)).toEqual([f.students[0].id]);expect(h.data.classes).toHaveLength(1)}});
 it('deduplicates automatic reminders and excludes not-yet-started lessons',async()=>{const f=await setup(),worker=app.get(require('../apps/api/dist/attendance-worker').AttendanceWorker);await worker.sweep();expect(await db.attendanceNotice.count({where:{event:'REMINDER'}})).toBe(2);await worker.sweep();expect(await db.attendanceNotice.count({where:{event:'REMINDER'}})).toBe(2);const remind=await send(f.a,'remind',{date:f.date});expect(remind.data.count).toBe(0);expect((await send(f.aTeacher,'remind',{date:f.date})).status).toBe(403)});

 it('reserves SMS budget once, rechecks current recipients and never retries unknown delivery',async()=>{const f=await setup(),sms=app.get(require('../apps/api/dist/sms-provider').SmsProvider);vi.spyOn(sms,'ready').mockReturnValue(true);const outgoing=vi.spyOn(sms,'send').mockResolvedValue({state:'UNKNOWN'}),parent=await attendanceRole('PARENT'),ps=await fixtures.session.findUnique({where:{tokenHash:digest(parent.cookies.get('maktab_session'))}}),g=await fixtures.guardian.create({data:{schoolId:'school',userId:ps.userId,firstName:'SMS',lastName:'Synthetic',phone:'+998900000088'}});await fixtures.studentGuardian.create({data:{ cabinetAccess:true,schoolId:'school',studentId:f.students[0].id,guardianId:g.id,relationship:'FATHER',confirmedById:directorId,notifications:true,validFrom:new Date(f.year.startDate)}});await fixtures.smsBudget.create({data:{schoolId:'school',month:f.date.slice(0,7),limit:100}});const b=body(f);b.rows[0].status='ABSENT';expect((await send(f.aTeacher,'save',b)).status).toBe(201);await fixtures.attendanceNotice.updateMany({where:{profileKind:'GUARDIAN'},data:{createdAt:new Date()}});const worker=app.get(require('../apps/api/dist/attendance-worker').AttendanceWorker);await worker.once();expect(outgoing).toHaveBeenCalledTimes(1);expect((await db.attendanceNotice.findFirst({where:{profileKind:'GUARDIAN'}})).smsState).toBe('UNKNOWN');await worker.once();expect(outgoing).toHaveBeenCalledTimes(1);expect((await db.smsBudget.findFirst()).reserved).toBeGreaterThan(0)});
 it('flags three consecutive scheduled school days and keeps the dashboard on first-lesson data',async()=>{
  const nextMonday=nextScheduleMonday(scheduleToday());
  // The monthly report counts only attendance within the requested month.
  const monday=nextMonday.slice(0,7)===scheduleAdd(nextMonday,2).slice(0,7)?nextMonday:scheduleAdd(nextMonday,7);
  const f=await setup(monday);
  await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:4}});
  const tue=await f.post('/schedule/lessons',{...f.body,slotId:f.bell.slots.find((s:any)=>s.weekday===2&&s.ordinal===1).id});
  const wed=await f.post('/schedule/lessons',{...f.body,slotId:f.bell.slots.find((s:any)=>s.weekday===3&&s.ordinal===1).id});
  for(const [i,source] of [f.first,tue,wed].entries()){
   const date=scheduleAdd(f.date,i);
   vi.setSystemTime(new Date(date+'T07:00:00Z'));
   await fixtures.session.updateMany({data:{lastSeenAt:new Date(),expiresAt:new Date(Date.now()+86400000)}});
   await f.aTeacher.prepare();
   await f.a.prepare();
   const b={...body(f,source),date};
   b.rows[0].status='ABSENT';
   expect((await send(f.aTeacher,'save',b)).status).toBe(201);
  }
  const date=scheduleAdd(f.date,2),worker=app.get(require('../apps/api/dist/attendance-worker').AttendanceWorker);
  await worker.sweep();
  expect(await db.attendanceNotice.count({where:{event:'RISK',profileKind:'STAFF'}})).toBe(1);
  expect(await db.attendanceNotice.count({where:{event:'RISK',profileKind:'USER'}})).toBe(1);
  const monthly=await send(f.a,'month',{classId:f.c.id,month:date.slice(0,7)});
  expect(monthly.status).toBe(201);
  expect(monthly.data.risks).toContainEqual(expect.objectContaining({id:f.students[0].id,days:3}));
  const home=await f.a.send('/dashboard/summary');
  expect(home.status,JSON.stringify(home.data)).toBe(200);
  expect(home.data.attendance.today).toMatchObject({present:2,known:3,rate:66.7});
 });

 it('closes configured holidays in attendance, journal and reminders without rewriting the weekly template',async()=>{const f=await setup();expect((await send(f.home,'closure',{date:f.date,endDate:f.date,reason:'Synthetic holiday'})).status).toBe(403);const closure=await send(f.a,'closure',{date:f.date,endDate:f.date,reason:'Synthetic holiday'});expect(closure.status,JSON.stringify(closure.data)).toBe(201);expect((await send(f.aTeacher,'day',{date:f.date})).data.lessons).toEqual([]);expect((await send(f.aTeacher,'save',body(f))).status).toBe(404);expect((await f.a.send('/journal/lessons/open','POST',{date:f.date,sourceId:f.first.id})).status).toBe(404);const worker=app.get(require('../apps/api/dist/attendance-worker').AttendanceWorker);await worker.sweep();expect(await db.attendanceNotice.count()).toBe(0);expect(await db.scheduleLesson.count()).toBe(2);expect((await send(f.a,'void-closure',{id:closure.data.id,version:0,reason:'Synthetic changed holiday'})).status).toBe(201);expect((await send(f.aTeacher,'save',body(f))).status).toBe(201);expect((await send(f.a,'closure',{date:f.date,endDate:f.date,reason:'Synthetic late holiday'})).status).toBe(409)});
 it('requires a currently employed deputy profile for school-wide attendance management',async()=>{const f=await setup(),a=await attendanceRole('ASSISTANT');expect((await send(a,'school',{date:f.date})).status).toBe(403);const session=await fixtures.session.findUnique({where:{tokenHash:digest(a.cookies.get('maktab_session'))}}),profile=await fixtures.staffProfile.upsert({where:{userId:session.userId},create:{schoolId:'school',userId:session.userId,employeeNo:'ATT_DEPUTY',firstName:'Deputy',lastName:'Synthetic',kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:new Date(f.year.startDate)},update:{kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:new Date(f.year.startDate)}});expect((await send(a,'school',{date:f.date})).status).toBe(201);await fixtures.staffProfile.update({where:{id:profile.id},data:{employmentStatus:'PROBATION'}});expect((await send(a,'school',{date:f.date})).status).toBe(403);await fixtures.staffProfile.update({where:{id:profile.id},data:{employmentStatus:'LEFT',active:false,endDate:new Date(f.year.startDate)}});expect((await send(a,'school',{date:f.date})).status).toBe(401)});

 it('rejects substitution decisions on holidays and moves into a closed school day',async()=>{const f=await setup(),absence=await f.post('/substitutions/absence',{requestKey:randomUUID(),teacherId:f.teacher.id,reason:'SICK',startDate:f.date,endDate:f.date,ordinals:[],note:'Synthetic holiday absence'}),choice={date:f.date,absenceId:absence.id,sourceId:f.first.id,version:0,decision:'MOVE',targetDate:scheduleAdd(f.date,1),ordinal:1,teacherId:f.teacher2.id,roomId:f.room.id,acknowledgeLimit:false,notifyParents:false,note:''};expect((await send(f.a,'closure',{date:scheduleAdd(f.date,1),endDate:scheduleAdd(f.date,1),reason:'Synthetic Tuesday holiday'})).status).toBe(201);const move=await f.a.send('/substitutions/choose','POST',choice);expect(move.status,JSON.stringify(move.data)).toBe(409);expect(move.data.message).toContain('dars bo‘lmagan');expect((await send(f.a,'closure',{date:f.date,endDate:f.date,reason:'Synthetic Monday holiday'})).status).toBe(201);const closed=await f.a.send('/substitutions/choose','POST',{...choice,decision:'TEACHER',targetDate:undefined,ordinal:undefined});expect(closed.status).toBe(409);expect(closed.data.message).toContain('dars bo‘lmagan');expect((await f.a.send('/substitutions/day','POST',{date:f.date})).data.stats.total).toBe(0);expect(await db.lessonSubstitution.count()).toBe(0)});

});

describe("parent credential cards: bulk setup, private delivery and recovery", () => {
  const why = "Synthetic parent credential delivery";
  async function setup(n = 2) {
    const { a } = await enrolled(),
      { schoolClass } = await studentClass(a, Math.max(25, n));
    const students = await seedEnrolledStudents(
      schoolClass,
      Array.from({ length: n }, (_, i) => "SyntheticParentCard_" + i),
    );
    const guardians = await fixtures.guardian.findMany({
      where: {
        students: {
          some: { studentId: { in: students.map((s: any) => s.id) } },
        },
      },
      orderBy: { guardianNo: "asc" },
    });
    return { a, students, guardians, schoolClass };
  }
  const issueBody = (rows: any[], mode = "ISSUE", key = randomUUID()) => ({
    requestKey: key,
    parents: rows.map((g) => ({ id: g.id, version: g.version })),
    mode,
    reason: why,
  });
  async function issue(
    a: Agent,
    rows: any[],
    mode = "ISSUE",
    key = randomUUID(),
  ) {
    return a.send(
      mode === "RESET"
        ? "/parent-access/password/reset"
        : "/parent-access/issue",
      "POST",
      issueBody(rows, mode, key),
    );
  }
  async function cards(a: Agent, packageIds: string[], ids: string[] = []) {
    const r = await domainFixtureFetch(
      fixtures,
      base + "/api/parent-access/packages/export",
      {
        method: "POST",
        headers: {
          cookie: [...a.cookies].map(([k, v]) => k + "=" + v).join("; "),
          origin: process.env.APP_ORIGIN!,
          "content-type": "application/json",
          "x-csrf-token": a.csrf,
        },
        body: JSON.stringify({ packageIds, ids, reason: why }),
      },
    );
    return {
      status: r.status,
      headers: r.headers,
      data: r.headers.get("content-type")?.includes("json")
        ? await r.json()
        : Buffer.from(await r.arrayBuffer()),
    };
  }
  async function payload(id: string) {
    const row = await fixtures.parentCredentialPackage.findUniqueOrThrow({
      where: { id },
    });
    return JSON.parse(
      require("../apps/api/dist/crypto").decrypt(row.encrypted),
    );
  }
  it('creates and downloads parent login cards without additional proof or a supplied reason',async()=>{
    const f=await setup(),body=issueBody(f.guardians);delete (body as any).reason;
    const raw=(path:string,data:unknown)=>fetch(base+'/api'+path,{method:'POST',headers:{origin:process.env.APP_ORIGIN!,cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),'content-type':'application/json','x-csrf-token':f.a.csrf},body:JSON.stringify(data)});
    const result=await raw('/parent-access/issue',body);expect(result.status).toBe(201);const issued=await result.json();expect(issued.count).toBe(2);
    const pdf=await raw('/parent-access/packages/export',{ids:[f.guardians[0].id],packageIds:[issued.packageId]});expect(pdf.status).toBe(201);expect(pdf.headers.get('cache-control')).toContain('no-store');expect(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString()).toBe('%PDF-');
    expect((await raw('/parent-access/password/reset',{...issueBody([f.guardians[0]],'RESET')})).status).toBe(403);
  });
  it("denies unauthenticated, non-director, CSRF and injected requests without creating accounts", async () => {
    const f = await setup(),
      n = new Agent();
    await n.prepare();
    expect((await n.send("/parent-access/preview", "POST", {})).status).toBe(
      401,
    );
    for (const role of [
      "TEACHER",
      "ASSISTANT",
      "ACCOUNTANT",
      "PARENT",
      "STUDENT",
    ]) {
      const a = await otherRole(role);
      expect(
        (await a.send("/parent-access/preview", "POST", {})).status,
      ).not.toBe(200);
      expect((await issue(a, f.guardians)).status).not.toBe(201);
    }
    expect(
      (
        await f.a.send("/parent-access/issue", "POST", issueBody(f.guardians), {
          "x-csrf-token": "",
        })
      ).status,
    ).toBe(403);
    expect(
      (await f.a.send("/parent-access/preview", "POST", { role: "DIRECTOR" }))
        .status,
    ).toBe(400);
    expect((await issue(f.a, [{ id: randomUUID(), version: 0 }])).status).toBe(
      404,
    );
    expect(await fixtures.parentCredentialPackage.count()).toBe(0);
  });
  it("creates individual parent logins and one-time cards without per-child checkboxes, widening finance or returning secrets", async () => {
    const f = await setup(),
      before = await fixtures.studentGuardian.findMany({
        where: { guardianId: { in: f.guardians.map((g: any) => g.id) } },
      });
    expect(
      before.every((l: any) => !l.cabinetAccess && !l.financialAccess),
    ).toBe(true);
    const preview = await f.a.send("/parent-access/preview", "POST", {});
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    expect(preview.data.items.filter((g: any) => g.eligible)).toHaveLength(2);
    expect(
      preview.data.items.every(
        (g: any) =>
          g.accountState === "NONE" && g.login === null && !g.resetAllowed,
      ),
    ).toBe(true);
    const b = issueBody(f.guardians),
      r = await f.a.send("/parent-access/issue", "POST", b);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data.count).toBe(2);
    expect(Object.keys(r.data).sort()).toEqual([
      "count",
      "packageId",
      "skipped",
    ]);
    const data = await payload(r.data.packageId);
    const accounts = (await f.a.send("/parent-access/preview", "POST", {})).data
      .items;
    expect(
      accounts.every(
        (g: any) =>
          g.accountState === "PENDING" &&
          g.resetAllowed &&
          data.some((c: any) => c.guardianId === g.id && c.login === g.login),
      ),
    ).toBe(true);
    for (const card of data)
      expect(JSON.stringify(accounts)).not.toContain(card.password);
    expect(new Set(data.map((c: any) => c.password)).size).toBe(2);
    for (const c of data) {
      expect(c.login).toMatch(/^par\d+/);
      expect(c.password).toHaveLength(14);
      const u = await fixtures.user.findUniqueOrThrow({ where: { id: c.id } });
      expect(u.role).toBe("PARENT");
      expect(u.mustChangePassword).toBe(true);
      expect(await argon2.verify(u.passwordHash, c.password)).toBe(true);
      expect(
        JSON.stringify(
          await fixtures.auditEvent.findMany({
            select: { action: true, before: true, after: true },
          }),
        ),
      ).not.toContain(c.password);
    }
    const after = await fixtures.studentGuardian.findMany({
      where: {
        guardianId: { in: f.guardians.map((g: any) => g.id) },
        validTo: null,
      },
    });
    expect(
      after.every(
        (l: any) => l.cabinetAccess && !l.financialAccess && !l.notifications,
      ),
    ).toBe(true);
    expect(await fixtures.studentGuardian.count()).toBe(before.length * 2);
    const pdf = await cards(f.a, [r.data.packageId]);
    expect(pdf.status, JSON.stringify(pdf.data)).toBe(201);
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.headers.get("cache-control")).toContain("no-store");
    const replay = await f.a.send("/parent-access/issue", "POST", b);
    expect(replay.data).toEqual(r.data);
    expect(
      await fixtures.user.count({
        where: { role: "PARENT", guardian: { isNot: null } },
      }),
    ).toBe(2);
    expect(
      (
        await f.a.send("/parent-access/issue", "POST", {
          ...b,
          reason: "Synthetic altered request",
        })
      ).status,
    ).toBe(409);
  });
  it("requires the printed initial password to be replaced, then retains established accounts on repeated bulk creation", async () => {
    const f = await setup(1),
      r = await issue(f.a, f.guardians);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    const [card] = await payload(r.data.packageId),
      p = new Agent();
    await p.prepare();
    const login = await p.send("/auth/login", "POST", {
      login: card.login,
      password: card.password,
    });
    expect(login.status, JSON.stringify(login.data)).toBe(201);
    expect(login.data.next).toBe("password-change");
    expect((await p.send("/auth/me")).data.mustChangePassword).toBe(true);
    expect((await p.send("/parent-portal/meta")).status).toBe(403);
    const next = "Synthetic-new-parent-password-2026!";
    const changed = await p.send("/auth/password", "POST", { password: next });
    expect(changed.status, JSON.stringify(changed.data)).toBe(201);
    expect((await p.send("/auth/me")).status).toBe(401);
    expect(
      (
        await p.send("/auth/login", "POST", {
          login: card.login,
          password: next,
        })
      ).data.next,
    ).toBe("dashboard");
    const meta = await p.send("/parent-portal/meta");
    expect(meta.status).toBe(200);
    expect(meta.data.children.map((c: any) => c.id)).toEqual(
      f.students.map((s: any) => s.id),
    );
    expect((await cards(f.a, [r.data.packageId])).status).toBe(409);
    expect(
      (await f.a.send("/parent-access/preview", "POST", {})).data.items[0]
        .accountState,
    ).toBe("ACTIVE");
    const g = await fixtures.guardian.findUnique({
        where: { id: f.guardians[0].id },
      }),
      u = await fixtures.user.findUnique({ where: { id: card.id } });
    const again = await issue(f.a, [g]);
    expect(again.status, JSON.stringify(again.data)).toBe(201);
    expect(again.data.count).toBe(0);
    expect(
      (await fixtures.user.findUnique({ where: { id: card.id } })).passwordHash,
    ).toBe(u.passwordHash);
  });
  it("resets only the chosen parent and invalidates old passwords, sessions and older PDF cards", async () => {
    const f = await setup(),
      r = await issue(f.a, f.guardians);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    const list = await payload(r.data.packageId),
      p = new Agent();
    await p.prepare();
    expect(
      (
        await p.send("/auth/login", "POST", {
          login: list[0].login,
          password: list[0].password,
        })
      ).status,
    ).toBe(201);
    const invite = await fixtures.securityInvite.create({
        data: {
          schoolId: "school",
          userId: list[0].id,
          ownerId: directorId,
          userVersion: list[0].version,
          tokenHash: digest(token()),
          expiresAt: new Date(Date.now() + 3600000),
        },
      }),
      device = await fixtures.securityDevice.create({
        data: {
          schoolId: "school",
          userId: list[0].id,
          tokenHash: digest(token()),
          label: "Synthetic remembered device",
          lastUsedAt: new Date(),
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
    const g = await fixtures.guardian.findUnique({
      where: { id: list[0].guardianId },
    });
    const reset = await issue(f.a, [g], "RESET");
    expect(reset.status, JSON.stringify(reset.data)).toBe(201);
    const [fresh] = await payload(reset.data.packageId);
    expect(
      (
        await fixtures.securityInvite.findUniqueOrThrow({
          where: { id: invite.id },
        })
      ).state,
    ).toBe("CANCELLED");
    expect(
      (
        await fixtures.securityDevice.findUniqueOrThrow({
          where: { id: device.id },
        })
      ).revokedAt,
    ).not.toBeNull();
    for (const [entityId, action] of [
      [invite.id, "SECURITY_INVITE_CANCELLED"],
      [device.id, "SECURITY_DEVICE_REVOKED"],
    ])
      expect(
        await fixtures.auditEvent.count({ where: { entityId, action } }),
      ).toBe(1);
    expect(fresh.password).not.toBe(list[0].password);
    expect((await p.send("/auth/me")).status).toBe(401);
    expect(
      (
        await p.send("/auth/login", "POST", {
          login: fresh.login,
          password: list[0].password,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await p.send("/auth/login", "POST", {
          login: fresh.login,
          password: fresh.password,
        })
      ).data.next,
    ).toBe("password-change");
    const other = await fixtures.user.findUnique({ where: { id: list[1].id } });
    expect(await argon2.verify(other.passwordHash, list[1].password)).toBe(
      true,
    );
    expect(
      (await cards(f.a, [r.data.packageId, reset.data.packageId], [g.id]))
        .status,
    ).toBe(201);
    expect((await issue(f.a, [g], "RESET")).status).toBe(409);
  });
  it("never activates blocked, departed or merged guardians, rejects stale batches and keeps school-owned links intact", async () => {
    const f = await setup();
    await fixtures.guardian.update({
      where: { id: f.guardians[0].id },
      data: { cabinetBlocked: true },
    });
    await fixtures.student.update({
      where: { id: f.students[1].id },
      data: { status: "WITHDRAWN", departureDate: new Date("2026-11-01") },
    });
    const preview = await f.a.send("/parent-access/preview", "POST", {});
    expect(preview.data.items.every((g: any) => !g.eligible)).toBe(true);
    const r = await issue(f.a, f.guardians);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data.count).toBe(0);
    expect(
      await fixtures.user.count({
        where: { role: "PARENT", guardian: { isNot: null } },
      }),
    ).toBe(0);
    expect(
      await fixtures.studentGuardian.count({ where: { cabinetAccess: true } }),
    ).toBe(0);
  });
  it("rolls accounts, cabinet grants and encrypted packages back if the mandatory delivery audit fails", async () => {
    const f = await setup();
    await migration.query(
      `ALTER TABLE "AuditEvent" ADD CONSTRAINT parent_cards_test_fail CHECK(action<>'PARENT_CREDENTIALS_ISSUED') NOT VALID`,
    );
    try {
      const r = await issue(f.a, f.guardians);
      expect(r.status).toBe(500);
      expect(
        await fixtures.user.count({
          where: { role: "PARENT", guardian: { isNot: null } },
        }),
      ).toBe(0);
      expect(await fixtures.parentCredentialPackage.count()).toBe(0);
      expect(
        await fixtures.studentGuardian.count({
          where: { cabinetAccess: true },
        }),
      ).toBe(0);
      expect(await fixtures.studentGuardian.count()).toBe(2);
    } finally {
      await migration.query(
        'ALTER TABLE "AuditEvent" DROP CONSTRAINT parent_cards_test_fail',
      );
    }
  });
  it("prevents a revoked owner session from retrieving delivery copies", async () => {
    const f = await setup(1),
      r = await issue(f.a, f.guardians);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    const row = await fixtures.parentCredentialPackage.findUnique({
      where: { id: r.data.packageId },
    });
    await fixtures.session.deleteMany({ where: { userId: directorId } });
    expect((await cards(f.a, [row.id])).status).toBe(401);
    expect(await fixtures.parentCredentialPackage.count()).toBe(1);
  });
  it("rejects oversized batches, stale versions and credential field injection", async () => {
    const f = await setup(26);
    expect((await issue(f.a, f.guardians)).status).toBe(400);
    expect(
      (await issue(f.a, [{ ...f.guardians[0], version: 999 }])).status,
    ).toBe(409);
    expect(
      (
        await f.a.send("/parent-access/issue", "POST", {
          ...issueBody([f.guardians[0]]),
          password: "Injected-password-2026!",
        })
      ).status,
    ).toBe(400);
    expect(await fixtures.parentCredentialPackage.count()).toBe(0);
  });
  it("keeps encrypted cards private to their issuing director and enforces expiration with cleanup", async () => {
    const f = await setup(1),
      r = await issue(f.a, f.guardians);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    const original = await fixtures.parentCredentialPackage.findUniqueOrThrow({where:{id:r.data.packageId}});
    const foreignPackageId = await fixtures.$transaction(async(tx:any)=>{
      const owner = await tx.user.create({data:{
        login:'inactive_package_owner',name:'Synthetic previous owner',role:'DIRECTOR',
        active:false,passwordHash:fixturePasswordHash,
      }});
      const id=randomUUID();
      await audit(tx,{actorId:owner.id,actorName:owner.name,actorRole:owner.role,action:'PARENT_CREDENTIALS_ISSUED',entityId:id});
      await tx.parentCredentialPackage.create({data:{
        ...original,id,ownerId:owner.id,ownerVersion:owner.securityVersion,
      }});
      return id;
    });
    expect((await f.a.send("/parent-access/packages")).data.items.map((entry:any)=>entry.id)).not.toContain(foreignPackageId);
    expect((await cards(f.a, [foreignPackageId])).status).toBe(404);
    await migration.query(
      'ALTER TABLE "ParentCredentialPackage" DISABLE TRIGGER parent_credential_immutable',
    );
    try {
      await migration.query(
        `UPDATE "ParentCredentialPackage" SET "createdAt"=clock_timestamp()-interval '25 hours',"expiresAt"=clock_timestamp()-interval '1 hour' WHERE id=$1::uuid`,
        [r.data.packageId],
      );
    } finally {
      await migration.query(
        'ALTER TABLE "ParentCredentialPackage" ENABLE TRIGGER parent_credential_immutable',
      );
    }
    expect((await cards(f.a, [r.data.packageId])).status).toBe(404);
    expect((await f.a.send("/parent-access/packages")).data.items).toEqual([]);
    const worker = app.get(
      require("../apps/api/dist/security-worker").SecurityWorker,
    );
    await worker.tick();
    expect(
      (
        await fixtures.parentCredentialPackage.findUniqueOrThrow({
          where: { id: r.data.packageId },
        })
      ).encrypted,
    ).toBeNull();
  });
  it("replaces an unused legacy invitation account with a printable password while retaining its child scope", async () => {
    const f = await setup(1),
      g = f.guardians[0];
    const u = await fixtures.user.create({
      data: {
        schoolId: "school",
        role: "PARENT",
        login: "parent_" + g.id.replaceAll("-", ""),
        name: "Synthetic legacy parent",
        passwordHash: (
          await fixtures.user.findUniqueOrThrow({ where: { id: directorId } })
        ).passwordHash,
      },
    });
    await fixtures.guardian.update({
      where: { id: g.id },
      data: { userId: u.id },
    });
    const old = await fixtures.studentGuardian.findFirstOrThrow({
      where: { guardianId: g.id, validTo: null },
    });
    await fixtures.studentGuardian.update({
      where: { id: old.id },
      data: { validTo: new Date() },
    });
    const { id, validTo, ...link } = old;
    await fixtures.studentGuardian.create({
      data: { ...link, cabinetAccess: true, validFrom: new Date() },
    });
    const fresh = await fixtures.guardian.findUniqueOrThrow({
        where: { id: g.id },
      }),
      r = await issue(f.a, [fresh]);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data.count).toBe(1);
    const [card] = await payload(r.data.packageId);
    expect(card.id).toBe(u.id);
    expect(card.login).toBe(u.login);
    expect((await cards(f.a, [r.data.packageId])).status).toBe(201);
  });
  it("withholds the PDF when its required export audit cannot be committed", async () => {
    const f = await setup(1),
      r = await issue(f.a, f.guardians);
    expect(r.status).toBe(201);
    await migration.query(
      `ALTER TABLE "AuditEvent" ADD CONSTRAINT parent_export_test_fail CHECK(action<>'PARENT_CARDS_EXPORTED') NOT VALID`,
    );
    try {
      const pdf = await cards(f.a, [r.data.packageId]);
      expect(pdf.status).toBe(500);
      expect(pdf.headers.get("content-type")).toContain("json");
    } finally {
      await migration.query(
        'ALTER TABLE "AuditEvent" DROP CONSTRAINT parent_export_test_fail',
      );
    }
  });
  it("previews 1000 existing school links without per-parent confirmation and issues them in bounded real-hash batches", async () => {
    const { a } = await enrolled(),
      { year, schoolClass } = await studentClass(a, 100);
    await seedEnrolledStudents(
      schoolClass,
      Array.from({ length: 100 }, (_, i) => "ParentVolume_" + i),
    );
    for (let i = 1; i < 10; i++) {
      const cl = await fixtures.schoolClass.create({
        data: {
          schoolId: "school",
          academicYearId: year.id,
          code: "7-" + String.fromCharCode(65 + i),
          grade: 7,
          label: String.fromCharCode(65 + i),
          capacity: 100,
          shift: "MORNING",
        },
      });
      await seedEnrolledStudents(
        cl,
        Array.from({ length: 100 }, (_, j) => "ParentVolume_" + (i * 100 + j)),
      );
    }
    const p = await a.send("/parent-access/preview", "POST", {});
    expect(p.status, JSON.stringify(p.data)).toBe(201);
    const rows = p.data.items.filter((r: any) => r.eligible);
    expect(rows).toHaveLength(1000);
    const packages = [];
    for (let i = 0; i < rows.length; i += 25) {
      const r = await issue(a, rows.slice(i, i + 25));
      expect(r.status, JSON.stringify(r.data)).toBe(201);
      expect(r.data.count).toBe(25);
      packages.push(r.data.packageId);
    }
    expect(
      await fixtures.user.count({
        where: { role: "PARENT", guardian: { isNot: null } },
      }),
    ).toBe(1000);
    expect(
      await fixtures.studentGuardian.count({
        where: { cabinetAccess: true, validTo: null },
      }),
    ).toBe(1000);
    const pdf = await cards(a, packages);
    expect(pdf.status, JSON.stringify(pdf.data)).toBe(201);
    expect(pdf.data.subarray(0, 5).toString()).toBe("%PDF-");
  }, 300000);
});

describe('student cabinet and one-use login cards',()=>{
 it('previews the entire current class across pages and revalidates enrollment before continuing batches',async()=>{
  const {a}=await enrolled(),today=scheduleToday();
  const dates={startDate:scheduleAdd(today,-7),endDate:scheduleAdd(today,50)};
  const {year,schoolClass}=await studentClass(a,110,'7-A',dates);
  const enrollmentDates={startDate:new Date(dates.startDate),endDate:new Date(dates.endDate)};
  const pupils=await seedEnrolledStudents(schoolClass,Array.from({length:101},(_,i)=>'Synthetic_'+i),enrollmentDates);
  const otherClass=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:year.id,code:'7-B',grade:7,label:'B',capacity:25}});
  const [outside]=await seedEnrolledStudents(otherClass,['Synthetic outside'],enrollmentDates);
  const catalog=await a.send('/student-logins/classes');
  expect(catalog.status).toBe(200);
  expect(catalog.data).toEqual(expect.arrayContaining([expect.objectContaining({id:schoolClass.id,code:'7-A'})]));
  const path='/student-logins/classes/'+schoolClass.id+'/roster', roster=await a.send(path);
  expect(roster.status).toBe(200);
  expect(roster.data.ids.toSorted()).toEqual(pupils.map((p:any)=>p.id).toSorted());
  const page=await a.send('/student-logins?classId='+schoolClass.id+'&state=NONE&page=2');
  expect(page.data).toMatchObject({total:101,hasNext:true,items:expect.arrayContaining([expect.objectContaining({classCode:'7-A',state:'NONE'})])});
  const options={classId:schoolClass.id,roster:roster.data.roster,createOnly:true};
  const first={ids:roster.data.ids.slice(0,100),...options},second={ids:roster.data.ids.slice(100),...options};
  expect((await a.send('/student-logins/preview','POST',first)).data.create).toBe(100);
  const preview=await a.send('/student-logins/preview','POST',second);
  expect(preview.data.create).toBe(1);
  expect((await a.send('/student-logins/preview','POST',{ids:[outside.id],...options})).status).toBe(409);
  const issueBody={...second,snapshot:preview.data.snapshot,requestKey:randomUUID()};
  const issue=await a.send('/student-logins/create','POST',issueBody);
  expect(issue.status,JSON.stringify(issue.data)).toBe(201);
  expect((await a.send('/student-logins/create','POST',issueBody)).data).toMatchObject({id:issue.data.id,replayed:true});
  expect((await a.send('/student-logins/preview','POST',second)).data).toMatchObject({create:0,convert:0,skipped:1});
  const recheck=await a.send('/student-logins/preview','POST',first);
  const moving=pupils.find((p:any)=>p.id===first.ids[0]);
  const moved=await a.send('/students/'+moving.id+'/enroll','POST',{classId:otherClass.id,startDate:today,version:moving.version,reason:'Synthetic class transfer'});
  expect(moved.status,JSON.stringify(moved.data)).toBe(201);
  expect((await a.send('/student-logins/create','POST',{...first,snapshot:recheck.data.snapshot,requestKey:randomUUID()})).status).toBe(409);
  const current=(await a.send(path)).data;
  expect(current.ids).toHaveLength(100);
  const remaining={ids:current.ids,classId:schoolClass.id,roster:current.roster,createOnly:true};
  const toCreate=await a.send('/student-logins/preview','POST',remaining);
  expect(toCreate.data).toMatchObject({create:99,skipped:1,convert:0});
  const rest=await a.send('/student-logins/create','POST',{...remaining,snapshot:toCreate.data.snapshot,requestKey:randomUUID()});
  expect(rest.status,JSON.stringify(rest.data)).toBe(201);
  expect(rest.data.count).toBe(99);
  expect(await fixtures.user.count({where:{role:'STUDENT'}})).toBe(100);
  const unauthenticated=new Agent();
  expect((await unauthenticated.send(path)).status).toBe(401);
 },60000);
 it('resets an existing pupil password directly with reason, invalidates old sessions and protects the replacement card',async()=>{
  const {a}=await enrolled(),{schoolClass}=await studentClass(a);
  const [pupil]=await seedEnrolledStudents(schoolClass,['Synthetic reset']);
  const ids=[pupil.id],preview=await a.send('/student-logins/preview','POST',{ids});
  const issued=await a.send('/student-logins/create','POST',{ids,snapshot:preview.data.snapshot,requestKey:randomUUID()});
  expect(issued.status,JSON.stringify(issued.data)).toBe(201);
  const initial=(await a.send('/student-logins/packages/'+issued.data.id)).data.cards[0];
  const pupilAgent=new Agent();await pupilAgent.prepare();
  await pupilAgent.send('/auth/login','POST',{login:initial.login,password:initial.password});
  const oldPassword='Synthetic-personal-password';
  expect((await pupilAgent.send('/auth/password','POST',{currentPassword:initial.password,password:oldPassword})).status).toBe(201);
  expect((await pupilAgent.send('/auth/login','POST',{login:initial.login,password:oldPassword})).data.next).toBe('dashboard');
  const directory=await a.send('/student-logins?pupil='+pupil.id),version=directory.data.items[0].resetVersion;
  const path='/student-logins/pupils/'+pupil.id+'/reset', reason='Synthetic password lost';
  const body={version,reason,requestKey:randomUUID()};
  expect((await pupilAgent.send(path,'POST',body)).status).toBe(403);
  expect((await a.send(path,'POST',{...body,reason:'  '})).status).toBe(400);
  expect((await a.send(path,'POST',{...body,password:'Synthetic client password'})).status).toBe(400);
  expect((await a.send('/student-logins/pupils/'+randomUUID()+'/reset','POST',body)).status).toBe(404);
  const withoutCsrf=await domainFixtureFetch(fixtures,base+'/api'+path,{method:'POST',
   headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'content-type':'application/json'},
   body:JSON.stringify(body)});
  expect(withoutCsrf.status).toBe(403);
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT deny_test_student_reset CHECK (action<>'USER_SECURITY_CHANGED') NOT VALID`);
  try {
   expect((await a.send(path,'POST',body)).status).toBe(500);
   expect((await pupilAgent.send('/student-portal/home')).status).toBe(200);
  } finally { await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT deny_test_student_reset'); }
  const reset=await a.send(path,'POST',body);
  expect(reset.status,JSON.stringify(reset.data)).toBe(201);
  expect(reset.data).toMatchObject({count:1});
  expect((await a.send(path,'POST',body)).data).toMatchObject({id:reset.data.id,replayed:true});
  expect((await a.send(path,'POST',{...body,requestKey:randomUUID()})).status).toBe(409);
  const uri='/student-logins/packages/'+reset.data.id,card=(await a.send(uri)).data.cards[0];
  expect(card).toMatchObject({id:initial.id,login:initial.login,version:version+1});
  expect(card.password).not.toBe(oldPassword);
  const events=await fixtures.auditEvent.findMany({where:{action:'USER_SECURITY_CHANGED',entityId:initial.id,reason}});
  expect(events).toHaveLength(1);
  expect(JSON.stringify({after:events[0].after,reason:events[0].reason})).not.toContain(card.password);
  const raw=token();await fixtures.session.create({data:{userId:directorId,securityVersion:0,tokenHash:digest(raw),expiresAt:new Date(Date.now()+3600000)}});
  const otherSession=new Agent();otherSession.cookies.set('maktab_session',raw);
  expect((await otherSession.send(uri)).status).toBe(404);
  expect((await pupilAgent.send('/student-portal/home')).status).toBe(401);
  const fresh=new Agent();await fresh.prepare();
  expect((await fresh.send('/auth/login','POST',{login:initial.login,password:oldPassword})).status).toBe(401);
  expect((await fresh.send('/auth/login','POST',{login:card.login,password:card.password})).data.next).toBe('password-change');
  expect((await a.send(uri)).data.cards).toEqual([]);
 });

 it('issues a batch to the current director session and confines the pupil cabinet to the signed-in pupil',async()=>{
  const {a}=await enrolled(),{year,schoolClass}=await studentClass(a);
  const term=await fixtures.term.create({data:{schoolId:'school',academicYearId:year.id,order:1,name:'Synthetic autumn term',startDate:new Date('2026-09-01'),endDate:new Date('2026-12-31'),status:'OPEN'}});
  const [own,other]=await seedEnrolledStudents(schoolClass,['Synthetic Own','Synthetic Other']);
  const ids=[own.id,other.id],preview=await a.send('/student-logins/preview','POST',{ids});
  expect(preview.status,JSON.stringify(preview.data)).toBe(201);
  expect(preview.data.create).toBe(2);
  const request={ids,snapshot:preview.data.snapshot,requestKey:randomUUID()};
  const issue=await a.send('/student-logins/create','POST',request);
  expect(issue.status,JSON.stringify(issue.data)).toBe(201);
  expect(issue.data.count).toBe(2);
  expect((await a.send('/student-logins/create','POST',request)).data).toMatchObject({id:issue.data.id,replayed:true});
  const uri='/student-logins/packages/'+issue.data.id;
  const card=await a.send(uri);
  expect(card.status).toBe(200);
  expect(card.headers.get('cache-control')).toContain('no-store');
  const credentials=card.data.cards.find((p:any)=>p.employeeNo===own.studentNo);
  expect(credentials.login).toBe(own.studentNo.toLowerCase());
  expect(credentials.password).toHaveLength(14);
  const copy=await domainFixtureFetch(fixtures,base+'/api'+uri+'/pdf',{headers:{cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; ')}});
  expect(copy.status).toBe(200);
  expect(Buffer.from(await copy.arrayBuffer()).subarray(0,4).toString()).toBe('%PDF');
  const directoryAccount=await fixtures.user.findUniqueOrThrow({where:{id:credentials.id}});
  expect(await argon2.verify(directoryAccount.passwordHash,credentials.password)).toBe(true);
  const raw=token();
  await fixtures.session.create({data:{userId:directorId,securityVersion:0,tokenHash:digest(raw),expiresAt:new Date(Date.now()+3600000)}});
  const secondDirector=new Agent();
  secondDirector.cookies.set('maktab_session',raw);
  expect((await secondDirector.send(uri)).status).toBe(404);
  const student=new Agent(),anonymous=new Agent();
  await student.prepare();await anonymous.prepare();
  expect((await anonymous.send('/student-portal/home')).status).toBe(401);
  expect((await a.send('/student-portal/home')).status).toBe(403);
  expect((await student.send('/auth/login','POST',{login:credentials.login,password:credentials.password})).data.next).toBe('password-change');
  expect((await anonymous.send('/auth/login','POST',{login:credentials.login,password:credentials.password})).status).toBe(401);
  expect((await student.send('/student-portal/home')).data.code).toBe('PASSWORD_CHANGE_REQUIRED');
  const newPassword='Synthetic-new-pupil-password';
  expect((await student.send('/auth/password','POST',{currentPassword:credentials.password,password:newPassword})).status).toBe(201);
  expect((await student.send('/auth/login','POST',{login:credentials.login,password:newPassword})).data.next).toBe('dashboard');
  expect((await student.send(uri)).status).toBe(403);
  const home=await student.send('/student-portal/home');
  expect(home.status,JSON.stringify(home.data)).toBe(200);
  expect(home.data.student).toMatchObject({id:own.id,firstName:own.firstName,classCode:schoolClass.code});
  expect(JSON.stringify(home.data)).not.toContain(other.id);
  for(const section of ['schedule','grades','attendance','exams','discipline','profile','devices','activity','views']){
   const data=await student.send('/student-portal/'+section);
   expect(data.status,section+' '+JSON.stringify(data.data)).toBe(200);
   expect(JSON.stringify(data.data)).not.toMatch(/passwordHash|phoneHash|tokenHash|privateNote/);
   expect(JSON.stringify(data.data)).not.toContain(other.id);
  }
  expect((await student.send('/student-portal/profile')).data.guardians[0].guardian).toEqual(expect.objectContaining({firstName:expect.any(String),lastName:expect.any(String)}));
  expect(JSON.stringify((await student.send('/student-portal/profile')).data)).not.toContain('phone');
  expect((await student.send('/student-portal/grades?studentId='+other.id)).status).toBe(400);
  expect((await student.send('/student-portal/grades?termId='+randomUUID())).status).toBe(404);
  expect((await student.send('/finance/overview')).status).toBe(403);
  expect((await student.send('/bulletin/inbox?tab=announcements')).status).toBe(200);
  const preferences=await student.send('/bulletin/preferences');
  expect(preferences.status).toBe(200);
  const {attendance,grades,discipline,announcements,cabinet,sms,version}=preferences.data;
  expect((await student.send('/bulletin/preferences','POST',{attendance,grades,discipline,announcements:!announcements,cabinet,sms,version})).status).toBe(201);
  expect((await student.send('/student-portal/goal','POST',{termId:term.id,target:94})).status).toBe(201);
  expect((await student.send('/student-portal/grades?termId='+term.id)).data.target).toBe(94);
  expect((await a.send('/student-portal/grades?termId='+term.id)).status).toBe(403);
  expect((await student.send('/student-portal/goal','POST',{termId:term.id,target:101})).status).toBe(400);
  const exportPath=base+'/api/student-portal/grades/export',exportBody=JSON.stringify({termId:term.id});
  const exportHeaders={cookie:[...student.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,
   'content-type':'application/json','x-csrf-token':student.csrf,'x-security-reason':encodeURIComponent('Synthesized personal results')};
  const challenge=await fetch(exportPath,{method:'POST',headers:exportHeaders,body:exportBody});
  expect(challenge.status).toBe(403);
  const confirmation=await challenge.json();
  expect(confirmation.code).toBe('SECURITY_STEP_UP_REQUIRED');
  const proof=await student.send('/security-studio/proof','POST',{challengeId:confirmation.detail.challengeId,password:newPassword});
  expect(proof.status,JSON.stringify(proof.data)).toBe(201);
  const gradesPdf=await fetch(exportPath,{method:'POST',headers:{...exportHeaders,'x-security-proof':proof.data.proofId},body:exportBody});
  expect(gradesPdf.status).toBe(200);
  expect(Buffer.from(await gradesPdf.arrayBuffer()).subarray(0,4).toString()).toBe('%PDF');
  expect((await a.send(uri)).data.cards.map((p:any)=>p.employeeNo)).toEqual([other.studentNo]);
  expect(await fixtures.auditEvent.count({where:{action:'SECURITY_STUDENT_CARDS_CREATED',actorId:directorId}})).toBe(1);
 });
});
