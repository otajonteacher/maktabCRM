import {beforeAll, beforeEach, afterAll, describe, expect, it} from 'vitest';
import {createRequire} from 'node:module';
import {readFileSync, readdirSync} from 'node:fs';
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
  for(const entry of readdirSync('apps/api/prisma/migrations',{withFileTypes:true}).filter(entry=>entry.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))) await migration.query(readFileSync(`apps/api/prisma/migrations/${entry.name}/migration.sql`,'utf8'));
  const hash=await argon2.hash(password,{type:argon2.argon2id,memoryCost:65536,timeCost:3});
  directorId=randomUUID();teacherId=randomUUID();
  await migration.query('INSERT INTO "School" ("id") VALUES ($1)',['school']);
  await migration.query('INSERT INTO "User" ("id","login","name","role","passwordHash") VALUES ($1,$2,$3,$4,$5),($6,$7,$8,$9,$5)',[directorId,'director_test','Sinov direktor','DIRECTOR',hash,teacherId,'teacher_test','Sinov o‘qituvchi','TEACHER']);
  app=await createApp();await app.listen(0,'127.0.0.1');base=await app.getUrl();
});
beforeEach(async()=>{
  await migration.query('TRUNCATE "SchoolClass", "Term", "AcademicYear", "Subject", "Room"');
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
    for(const row of first.data.items) expect(Object.keys(row).sort()).toEqual(['action','actorName','actorRole','after','before','createdAt','entityId','id','reason']);
  });
  it('maintains a verifiable audit hash chain and invalidates logout session',async()=>{
    const {a}=await enrolled();expect((await a.send('/auth/logout','POST')).status).toBe(201);expect((await a.send('/school')).status).toBe(401);
    const rows=await db.auditEvent.findMany({orderBy:{sequence:'asc'}});let previous='GENESIS';
    for(const {sequence,hash,createdAt,...row} of rows) {expect(row.previousHash).toBe(previous);expect(auditHash({...row,createdAt:createdAt.toISOString()})).toBe(hash);previous=hash;}
  });
});

const yearBody={name:'2026–2027 sinov',startDate:'2026-09-01',endDate:'2027-05-31'};
const termBody={name:'1-chorak',order:1,startDate:'2026-09-01',endDate:'2026-10-31'};
const subjectBody={name:'Matematika',code:'MATH'};
const roomBody={name:'Sinov xonasi',code:'R101',capacity:30,type:'GENERAL'};
const classFields={code:'7-A',grade:7,label:'A',shift:'MORNING',capacity:25,mainRoomId:null};
function yearUpdate(row:any,status=row.status) {return {name:row.name,startDate:row.startDate.slice(0,10),endDate:row.endDate.slice(0,10),version:row.version,status};}
function termUpdate(row:any,status=row.status) {return {...yearUpdate(row,status),order:row.order};}
function classUpdate(row:any) {const {id,academicYearId,...body}=row;return body;}
async function setupYear(a:Agent) {const result=await a.send('/academic/years','POST',yearBody);expect(result.status).toBe(201);return result.data;}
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
    expect(Object.keys(first.data.items[0]).sort()).toEqual(['active','code','id','name','version']);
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
      const history=await a.send(`/audit?action=${action}`);expect(history.data.items.find(item=>item.id===event.id).reason).toBe(reason);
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
