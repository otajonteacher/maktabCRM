import {domainFixtureFetch} from './fixtures/studio-domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';

function target(value: string | undefined, role: string) {
    try {
        const u = new URL(value || '');
        return ['postgres:', 'postgresql:'].includes(u.protocol) && ['localhost', '127.0.0.1'].includes(u.hostname) && /^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) && u.username === role ? u : null;
    } catch { return null; }
}
const runtime = target(process.env.DATABASE_URL, 'maktabcrm_app'), owner = target(process.env.MIGRATION_DATABASE_URL, 'maktabcrm_migrator');
if (process.env.MAKTABCRM_TEST_DB !== '1' || !runtime || !owner || runtime.pathname !== owner.pathname || (runtime.port || '5432') !== (owner.port || '5432')) throw Error('Separate LOCAL test database required');
const require = createRequire(import.meta.url);
require('reflect-metadata');
const { PrismaClient } = require('@prisma/client'), { PrismaPg } = require('@prisma/adapter-pg');
const { createApp } = require('../apps/api/dist/app'), { totp } = require('../apps/api/dist/auth');
const { digest, token } = require('../apps/api/dist/crypto'), { audit } = require('../apps/api/dist/audit');
const { UserCreationError } = require('../apps/api/dist/user-creation-errors');
const migration = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL, options: '-c TimeZone=UTC' });
const name = '202610180002_auth_utc', password = 'Synthetic-auth-timezone-password-2026!';
const reason = 'Synthetic timezone security verification';
let hash: string;
let importMigrationPreserved=false;
beforeAll(async () => {
    await migration.connect();
    await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app');
    for (const d of readdirSync('apps/api/prisma/migrations', { withFileTypes: true }).filter(d => d.isDirectory() && d.name !== name).sort((a, b) => a.name.localeCompare(b.name))) {
        let before:any;
        if(d.name==='202610250003_pupil_import_utc'){
            const actor=randomUUID();await migration.query('INSERT INTO "School"(id) VALUES ($1) ON CONFLICT DO NOTHING',['school']);
            await migration.query('INSERT INTO "User"(id,login,name,role,"passwordHash") VALUES ($1,$2,$3,\'DIRECTOR\',$4)',[actor,'import_clock_fixture','Synthetic migrator','synthetic-unusable']);
            for(const [status,version]of [['COMPLETED','maktabcrm:pupils:v1'],['READY','maktabcrm:pupils:v1'],['READY','maktabcrm:staff:v1']])await migration.query('INSERT INTO "TeacherImport"(id,"actorId","sessionId",status,"sourceHash","templateVersion",total,accepted,"encryptedPreview","createdAt","expiresAt") VALUES ($1,$2,$3,$4,$5,$6,2,$7,$8,$9,$10)',[randomUUID(),actor,randomUUID(),status,'0'.repeat(64),version,status==='COMPLETED'?2:0,status==='READY'?'synthetic-private-preview':null,'2026-01-01T00:00:00Z','2099-01-01T00:00:00Z']);
            const payload={id:randomUUID(),actorId:null,actorName:'Synthetic migrator',actorRole:'DIRECTOR',action:'SYNTHETIC_IMPORT_CLOCK_MIGRATION',entityId:'synthetic-clock',before:null,after:null,reason:null,correlationId:randomUUID(),createdAt:'2026-01-01T00:00:00.000Z',previousHash:'GENESIS'};
            await migration.query('INSERT INTO "AuditEvent"(id,"actorId","actorName","actorRole",action,"entityId","correlationId","createdAt","previousHash",hash) VALUES ($1,NULL,$2,$3,$4,$5,$6,$7,$8,$9)',[payload.id,payload.actorName,payload.actorRole,payload.action,payload.entityId,payload.correlationId,payload.createdAt,payload.previousHash,require('../apps/api/dist/crypto').auditHash(payload)]);
            before={completed:(await migration.query(`SELECT to_jsonb(j)-'createdAt'-'expiresAt' data,extract(epoch FROM "createdAt") created,extract(epoch FROM "expiresAt") expires FROM "TeacherImport" j WHERE status='COMPLETED'`)).rows,audit:(await migration.query('SELECT to_jsonb(a) data FROM "AuditEvent" a')).rows};
        }
        await migration.query(readFileSync('apps/api/prisma/migrations/' + d.name + '/migration.sql', 'utf8'));
        if(before){
            const after={completed:(await migration.query(`SELECT to_jsonb(j)-'createdAt'-'expiresAt' data,extract(epoch FROM "createdAt" AT TIME ZONE 'UTC') created,extract(epoch FROM "expiresAt" AT TIME ZONE 'UTC') expires FROM "TeacherImport" j WHERE status='COMPLETED'`)).rows,audit:(await migration.query('SELECT to_jsonb(a) data FROM "AuditEvent" a')).rows};
            importMigrationPreserved=JSON.stringify(before)===JSON.stringify(after)&&(await migration.query(`SELECT count(*)::int n FROM "TeacherImport" WHERE status='CANCELLED' AND "encryptedPreview" IS NULL`)).rows[0].n===2;
            await migration.query('TRUNCATE "School" CASCADE');
        }
    }
    hash = await require('argon2').hash(password, { type: require('argon2').argon2id, memoryCost: 65536, timeCost: 3 });
});
afterAll(() => migration.end());

class Agent {
    cookies = new Map<string, string>();
    csrf = '';
    constructor(readonly base: string, readonly fixtures:any) { }
    async send(path: string, method = 'GET', body?: unknown) {
        const r = await domainFixtureFetch(this.fixtures,this.base + '/api' + path, { method, headers: { origin: process.env.APP_ORIGIN!, cookie: [...this.cookies].map(([k, v]) => k + '=' + v).join('; '), ...(method === 'GET' ? {} : { 'content-type': 'application/json', 'x-csrf-token': this.csrf }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        for (const value of r.headers.getSetCookie()) { const pair = value.split(';')[0], at = pair.indexOf('='); this.cookies.set(pair.slice(0, at), pair.slice(at + 1)); }
        return { status: r.status, data: await r.json() };
    }
    async prepare() { this.csrf = (await this.send('/auth/csrf')).data.token; }
}
describe('UTC authentication state independent of PostgreSQL timezone', () => {
    it('preserves completed import counts, instants and the signed audit while cancelling ambiguous previews',()=>{expect(importMigrationPreserved).toBe(true)});
    it('expires ambiguous old sessions/challenges while preserving users, MFA, recovery codes, profiles and audit exactly', async () => {
        const fixture = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL, options: '-c TimeZone=UTC' }), errorFormat: 'minimal' });
        try {
            await fixture.school.create({ data: { id: 'school' } });
            const user = await fixture.user.create({ data: { login: 'timezone_migration', name: 'Synthetic migration director', role: 'DIRECTOR', passwordHash: hash, totpEncrypted: 'synthetic-encrypted-value' } });
            const profile = await fixture.student.create({ data: { schoolId: 'school', lastName: 'Synthetic', firstName: 'Preserved pupil', birthDate: new Date('2012-01-01') } });
            await fixture.session.create({ data: { userId: user.id, tokenHash: digest(token()), securityVersion: 0, expiresAt: new Date(Date.now() + 3600000) } });
            await fixture.challenge.create({ data: { userId: user.id, tokenHash: digest(token()), securityVersion: 0, expiresAt: new Date(Date.now() + 300000) } });
            const recovery = await fixture.recoveryCode.create({ data: { userId: user.id, hash: digest('synthetic-preserved-recovery') } });
            const event = await fixture.$transaction((tx: any) => audit(tx, { actorId: user.id, actorName: user.name, actorRole: 'DIRECTOR', action: 'SYNTHETIC_TIMEZONE_MIGRATION', entityId: profile.id }));
            await migration.query(readFileSync('apps/api/prisma/migrations/' + name + '/migration.sql', 'utf8'));
            expect(await fixture.session.count()).toBe(0); expect(await fixture.challenge.count()).toBe(0);
            expect(await fixture.user.findUnique({ where: { id: user.id } })).toEqual(user);
            expect(await fixture.student.findUnique({ where: { id: profile.id } })).toEqual(profile);
            expect(await fixture.recoveryCode.findUnique({ where: { id: recovery.id } })).toEqual(recovery);
            expect(await fixture.auditEvent.findUnique({ where: { id: event.id } })).toEqual(event);
            // This test deliberately replays an old migration; restore the later
            // installed function definitions before testing current authentication.
            const studio=readFileSync('apps/api/prisma/migrations/202611090001_security_studio/migration.sql','utf8');
            for(const definition of studio.match(/CREATE OR REPLACE FUNCTION[\s\S]*?AS (\$[A-Za-z0-9_]*\$)[\s\S]*?\1\s*;/g)??[])await migration.query(definition);
        } finally { await fixture.$disconnect(); }
    });
    it.each(['UTC', 'Asia/Tashkent', 'America/New_York'])('preserves real login, account creation, UTC deadlines and SQL denial in %s', async zone => {
        const previous = process.env.PGOPTIONS;
        process.env.PGOPTIONS = '-c TimeZone=' + zone;
        const fixture = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }), errorFormat: 'minimal' });
        const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }), errorFormat: 'minimal' });
        let app: any;
        try {
            await migration.query('TRUNCATE "School" CASCADE');
            await fixture.school.create({ data: { id: 'school' } });
            const director = await fixture.user.create({ data: { login: 'timezone_director', name: 'Synthetic timezone director', role: 'DIRECTOR', passwordHash: hash } });
            const teacher = await fixture.staffProfile.create({ data: { schoolId: 'school', employeeNo: 'TZTEACHER', lastName: 'Synthetic', firstName: 'Timezone teacher', kind: 'TEACHER', position: 'Teacher', startDate: new Date('2026-01-01') } });
            app = await createApp(); await app.listen(0, '127.0.0.1');
            for (const [m, n] of [['level-groups','LevelGroupService'],['pupil-import','PupilImportService'],['staff-import', 'StaffImportService'], ['teacher-import', 'TeacherImportService'], ['student-import', 'StudentImportService'], ['group-import', 'GroupImportService'], ['schedule-import', 'ScheduleImportService']]) app.get(require('../apps/api/dist/' + m)[n]).onModuleDestroy();
            const [{ tz }] = await db.$queryRaw`SELECT current_setting('TimeZone') AS tz`; expect(tz).toBe(zone);
            const a = new Agent(await app.getUrl(),fixture); await a.prepare();
            expect((await a.send('/auth/login', 'POST', { login: director.login, password })).status).toBe(201);
            const challenge = await fixture.challenge.findFirst({ where: { userId: director.id } });
            expect(Math.abs(challenge.expiresAt.getTime() - Date.now() - 300000)).toBeLessThan(10000);
            const setup = await a.send('/auth/setup'); expect(setup.status).toBe(200);
            expect((await a.send('/auth/mfa', 'POST', { code: totp(setup.data.secret).generate() })).status).toBe(201);
            expect((await a.send('/auth/me')).status).toBe(200);
            let session = await fixture.session.findFirst({ where: { userId: director.id } });
            expect(Math.abs(session.lastSeenAt.getTime() - Date.now())).toBeLessThan(10000);
            expect(Math.abs(session.expiresAt.getTime() - Date.now() - 72000000)).toBeLessThan(10000);
            const list = await a.send('/users/sessions'); expect(list.status).toBe(200);
            const visible = list.data.items.find((s: any) => s.current); expect(new Date(visible.createdAt).getTime()).toBe(session.createdAt.getTime()); expect(new Date(visible.expiresAt).getTime()).toBe(session.expiresAt.getTime());
            const service=app.get(require('../apps/api/dist/users').UsersService),context={actor:{...director},sessionId:session.id};
            const created=await service.create(context,{role:'TEACHER',profileId:teacher.id,login:'timezone_teacher',password,reason});
            expect(created.role).toBe('TEACHER');
            const accountant=await service.create(context,{role:'ACCOUNTANT',name:'Synthetic timezone accountant',login:'timezone_accountant',password,reason});expect(accountant.role).toBe('ACCOUNTANT');
            expect((await service.state(context,created.id,{version:0,active:false,reason})).active).toBe(false);
            const assertSqlDenied = async () => {
                let failed = false;
                try { await db.$queryRaw`SELECT create_managed_account(${director.id}::uuid,${session.id}::uuid,${randomUUID()}::uuid,'TEACHER',${teacher.id}::uuid,'denied_timezone_teacher','',${hash})`; }
                catch (error) { failed = true; expect(new UserCreationError('SAVE', error).diagnostic).toContain('P0001-ADMIN_CHECK'); }
                expect(failed).toBe(true);
            };
            await fixture.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
            expect((await a.send('/auth/me')).status).toBe(401); await assertSqlDenied();
            await fixture.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() + 72000000), lastSeenAt: new Date(Date.now() - 5401000) } });
            expect((await a.send('/auth/me')).status).toBe(401); await assertSqlDenied();
            await fixture.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
            expect((await a.send('/auth/me')).status).toBe(200);
            // A new one-use TOTP without a 30-second wall-clock wait.
            vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(Date.now() + 30000));
            expect((await a.send('/auth/password', 'POST', { currentPassword: password, password: 'Synthetic-timezone-new-password-2026!', code: totp(setup.data.secret).generate() })).status).toBe(201);
            expect((await a.send('/auth/me')).status).toBe(401);
            expect(await db.user.count({ where: { login: 'denied_timezone_teacher' } })).toBe(0);
        } finally {
            vi.useRealTimers(); if (app) await app.close(); await fixture.$disconnect(); await db.$disconnect();
            if (previous === undefined) delete process.env.PGOPTIONS; else process.env.PGOPTIONS = previous;
        }
    });
    it.each(['UTC','Asia/Tashkent','America/New_York'])('imports 800 pupils with real unexpired deadlines, audit and expiry denial in %s',async zone=>{
        const {config}=require('../apps/api/dist/config'),{Database}=require('../apps/api/dist/database');
        const previousOptions=process.env.PGOPTIONS,previousDatabase=config.database;
        process.env.PGOPTIONS='-c TimeZone='+zone;
        const url=new URL(config.database);url.searchParams.set('options','-c TimeZone='+zone+' -c application_name=synthetic_timezone');config.database=url.toString();
        const ownerUrl=new URL(process.env.MIGRATION_DATABASE_URL!);ownerUrl.searchParams.set('options','-c TimeZone=UTC');
        const fixture=new PrismaClient({adapter:new PrismaPg({connectionString:ownerUrl.toString()}),errorFormat:'minimal'});
        const probe=new Client({connectionString:config.database});let app:any;
        try{
            await probe.connect();expect((await probe.query("SELECT current_setting('TimeZone') zone")).rows[0].zone).toBe(zone);
            await migration.query('TRUNCATE "School" CASCADE; TRUNCATE "RateLimit"');
            await fixture.school.create({data:{id:'school'}});
            const director=await fixture.user.create({data:{login:'pupil_timezone_director',name:'Synthetic director',role:'DIRECTOR',passwordHash:hash}});
            const year=await fixture.academicYear.create({data:{schoolId:'school',name:'Synthetic active year',startDate:new Date('2026-01-01'),endDate:new Date('2027-05-31'),status:'ACTIVE'}});
            const classes=Array.from({length:40},(_,i)=>({id:randomUUID(),schoolId:'school',academicYearId:year.id,code:(Math.floor(i/4)+1)+String.fromCharCode(65+i%4),grade:Math.floor(i/4)+1,label:String.fromCharCode(65+i%4),capacity:24,shift:'FULL_DAY'}));
            await fixture.schoolClass.createMany({data:classes});
            app=await createApp();await app.listen(0,'127.0.0.1');
            for(const [m,n]of [['pupil-import','PupilImportService'],['catalog-import','CatalogImportService'],['staff-import','StaffImportService'],['teacher-import','TeacherImportService'],['student-import','StudentImportService'],['group-import','GroupImportService'],['schedule-import','ScheduleImportService']])app.get(require('../apps/api/dist/'+m)[n]).onModuleDestroy();
            const runtime=app.get(Database);
            const connections=await Promise.all(Array.from({length:20},()=>runtime.$queryRawUnsafe("SELECT current_setting('TimeZone') zone,current_setting('application_name') name")));
            expect(connections.every(rows=>rows[0].zone===zone&&rows[0].name==='synthetic_timezone')).toBe(true);
            const a=new Agent(await app.getUrl(),fixture);await a.prepare();
            expect((await a.send('/auth/login','POST',{login:director.login,password})).status).toBe(201);
            const setup=await a.send('/auth/setup');expect((await a.send('/auth/mfa','POST',{code:totp(setup.data.secret).generate()})).status).toBe(201);
            const xlsx=require('../apps/api/dist/teacher-xlsx');
            const row=(i:number)=>['Synthetic','Pupil_'+i,'','o‘g‘il','2016-01-01',classes[i%40].code,'ota','Synthetic','Guardian','','+99890'+String(1000000+i),'','','','faol','',''];
            const upload=async(rows:string[][])=>{
                const form=new FormData();form.set('file',new Blob([await xlsx.zipParts(xlsx.templateParts(rows,'pupils'))]),'synthetic.xlsx');
                const res=await fetch(await app.getUrl()+'/api/imports/pupils',{method:'POST',headers:{origin:process.env.APP_ORIGIN!,cookie:[...a.cookies].map(([k,v])=>k+'='+v).join('; '),'x-csrf-token':a.csrf},body:form});
                expect(res.status).toBe(201);return res.json();
            };
            const job=await upload(Array.from({length:800},(_,i)=>row(i)));expect(job.fresh).toBe(800);
            const remaining=Number((await probe.query(`SELECT extract(epoch FROM ("expiresAt" AT TIME ZONE 'UTC'-clock_timestamp()))*1000 ms FROM "TeacherImport" WHERE id=$1`,[job.id])).rows[0].ms);
            expect(remaining).toBeGreaterThan(1780000);expect(remaining).toBeLessThanOrEqual(1800000);
            expect(Math.abs(new Date(job.expiresAt).getTime()-Date.now()-1800000)).toBeLessThan(20000);
            expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(800);
            expect((await a.send('/imports/pupils/'+job.id+'/confirm','POST',{version:1})).data.accepted).toBe(800);
            expect(await runtime.student.count()).toBe(800);expect(await runtime.auditEvent.count({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:job.id}})).toBe(1);
            const event=await runtime.auditEvent.findFirst({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:job.id}}),{sequence,hash:eventHash,createdAt,...signed}=event;
            expect(require('../apps/api/dist/crypto').auditHash({...signed,createdAt:createdAt.toISOString()})).toBe(eventHash);
            const expired=await upload([row(800)]);
            await fixture.teacherImport.update({where:{id:expired.id},data:{createdAt:new Date(Date.now()-2400000),expiresAt:new Date(Date.now()-1000)}});
            expect((await a.send('/imports/pupils/'+expired.id+'/confirm','POST',{version:1})).status).toBe(410);
            const session=await fixture.session.findFirst({where:{userId:director.id}});
            await expect(probe.query("SELECT import_pupil_directory($1::uuid,$2::uuid,$3::uuid,'[]'::jsonb)",[director.id,session.id,expired.id])).rejects.toMatchObject({code:'P0001',message:'Import unavailable'});
            expect(await runtime.student.count()).toBe(800);expect(await runtime.auditEvent.count({where:{action:'PUPIL_IMPORT_COMPLETED',entityId:expired.id}})).toBe(0);
        }finally{
            if(app)await app.close();await fixture.$disconnect();await probe.end();config.database=previousDatabase;
            if(previousOptions===undefined)delete process.env.PGOPTIONS;else process.env.PGOPTIONS=previousOptions;
        }
    });
});
