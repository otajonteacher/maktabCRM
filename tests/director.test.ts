import {beforeAll, beforeEach, afterAll, describe, expect, it} from 'vitest';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {Client} from 'pg';
const require=createRequire(import.meta.url);
require('reflect-metadata');
const argon2=require('argon2');
const {createApp}=require('../apps/api/dist/app.js');
const {totp}=require('../apps/api/dist/auth.js');
const {digest,token,auditHash}=require('../apps/api/dist/crypto.js');
const {audit}=require('../apps/api/dist/audit.js');
const {PrismaClient}=require('@prisma/client');
const {PrismaPg}=require('@prisma/adapter-pg');
if(process.env.MAKTABCRM_TEST_DB!=='1' || !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(new URL(process.env.DATABASE_URL!).pathname)) throw new Error('Separate test database required');
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
const migration=new Client({connectionString:process.env.MIGRATION_DATABASE_URL});
let app: Awaited<ReturnType<typeof createApp>>; let base=''; let directorId=''; let teacherId='';
const password='Synthetic-test-only-passphrase-2026';
class Agent {
  cookies=new Map<string,string>(); csrf='';
  async send(path:string, method='GET', body?:unknown, overrides:Record<string,string>={}) {
    const headers:Record<string,string>={cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join('; '),origin:process.env.APP_ORIGIN!};
    if(method!=='GET') {headers['content-type']='application/json';headers['x-csrf-token']=this.csrf;}
    const response=await fetch(base+'/api'+path,{method,headers:{...headers,...overrides},...(body===undefined?{}:{body:JSON.stringify(body)})});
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
  await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app;');
  await migration.query(readFileSync('apps/api/prisma/migrations/202610080001_director/migration.sql','utf8'));
  const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  directorId=randomUUID();teacherId=randomUUID();
  await migration.query('INSERT INTO "School" ("id") VALUES ($1)',['school']);
  await migration.query('INSERT INTO "User" ("id","login","name","role","passwordHash") VALUES ($1,$2,$3,$4,$5),($6,$7,$8,$9,$5)',[directorId,'director_test','Sinov direktor','DIRECTOR',hash,teacherId,'teacher_test','Sinov o‘qituvchi','TEACHER']);
  app=await createApp();await app.listen(0,'127.0.0.1');base=await app.getUrl();
});
beforeEach(async()=>{
  await migration.query('DELETE FROM "Session"; DELETE FROM "Challenge"; DELETE FROM "RecoveryCode"; DELETE FROM "RateLimit"; UPDATE "User" SET "totpEncrypted"=NULL,"totpCounter"=NULL,"active"=true,"securityVersion"="securityVersion"+1;');
  await migration.query('UPDATE "School" SET "name"=$1,"shortName"=$2,"slogan"=$2,"color"=$3,"version"="version"+1',['MaktabCRM','','#7049df']);
});
afterAll(async()=>{if(app)await app.close();await db.$disconnect();await migration.end();});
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
    const me=await a.send('/auth/me');expect(Object.keys(me.data).sort()).toEqual(['id','login','name','role']);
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
  it('checks current role, session expiry, revocation and security version',async()=>{
    const {a}=await enrolled();const raw=token();
    const teacher=await db.user.findUnique({where:{id:teacherId}});
    await db.session.create({data:{userId:teacherId,tokenHash:digest(raw),securityVersion:teacher.securityVersion,expiresAt:new Date(Date.now()+3600000)}});
    const b=new Agent();await b.prepare();b.cookies.set('maktab_session',raw);
    for(const path of ['/school','/audit','/audit/actors']) expect((await b.send(path)).status).toBe(403);
    const denial=await db.auditEvent.findFirst({where:{actorId:teacherId,action:'ACCESS_DENIED'},orderBy:{sequence:'desc'}});expect(denial.actorRole).toBe('TEACHER');expect(denial.entityId).toBe('authorization');
    const school=(await a.send('/school')).data;
    expect((await b.send('/school','PATCH',{...school,name:'Forbidden change'})).status).toBe(403);
    await migration.query('UPDATE "Session" SET "lastSeenAt"=NOW()-INTERVAL \'31 minutes\' WHERE "userId"=$1',[directorId]);expect((await a.send('/school')).status).toBe(401);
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
    for(const row of first.data.items) expect(Object.keys(row).sort()).toEqual(['action','actorName','actorRole','after','before','createdAt','entityId','id']);
  });
  it('maintains a verifiable audit hash chain and invalidates logout session',async()=>{
    const {a}=await enrolled();expect((await a.send('/auth/logout','POST')).status).toBe(201);expect((await a.send('/school')).status).toBe(401);
    const rows=await db.auditEvent.findMany({orderBy:{sequence:'asc'}});let previous='GENESIS';
    for(const {sequence,hash,createdAt,...row} of rows) {expect(row.previousHash).toBe(previous);expect(auditHash({...row,createdAt:createdAt.toISOString()})).toBe(hash);previous=hash;}
  });
});
