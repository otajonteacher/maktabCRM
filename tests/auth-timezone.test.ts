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
beforeAll(async () => {
    await migration.connect();
    await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app');
    for (const d of readdirSync('apps/api/prisma/migrations', { withFileTypes: true }).filter(d => d.isDirectory() && d.name !== name).sort((a, b) => a.name.localeCompare(b.name))) await migration.query(readFileSync('apps/api/prisma/migrations/' + d.name + '/migration.sql', 'utf8'));
    hash = await require('argon2').hash(password, { type: require('argon2').argon2id, memoryCost: 65536, timeCost: 3 });
});
afterAll(() => migration.end());

class Agent {
    cookies = new Map<string, string>();
    csrf = '';
    constructor(readonly base: string) { }
    async send(path: string, method = 'GET', body?: unknown) {
        const r = await fetch(this.base + '/api' + path, { method, headers: { origin: process.env.APP_ORIGIN!, cookie: [...this.cookies].map(([k, v]) => k + '=' + v).join('; '), ...(method === 'GET' ? {} : { 'content-type': 'application/json', 'x-csrf-token': this.csrf }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        for (const value of r.headers.getSetCookie()) { const pair = value.split(';')[0], at = pair.indexOf('='); this.cookies.set(pair.slice(0, at), pair.slice(at + 1)); }
        return { status: r.status, data: await r.json() };
    }
    async prepare() { this.csrf = (await this.send('/auth/csrf')).data.token; }
}
describe('UTC authentication state independent of PostgreSQL timezone', () => {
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
            for (const [m, n] of [['pupil-import','PupilImportService'],['staff-import', 'StaffImportService'], ['teacher-import', 'TeacherImportService'], ['student-import', 'StudentImportService'], ['group-import', 'GroupImportService'], ['schedule-import', 'ScheduleImportService']]) app.get(require('../apps/api/dist/' + m)[n]).onModuleDestroy();
            const [{ tz }] = await db.$queryRaw`SELECT current_setting('TimeZone') AS tz`; expect(tz).toBe(zone);
            const a = new Agent(await app.getUrl()); await a.prepare();
            expect((await a.send('/auth/login', 'POST', { login: director.login, password })).status).toBe(201);
            const challenge = await fixture.challenge.findFirst({ where: { userId: director.id } });
            expect(Math.abs(challenge.expiresAt.getTime() - Date.now() - 300000)).toBeLessThan(10000);
            const setup = await a.send('/auth/setup'); expect(setup.status).toBe(200);
            expect((await a.send('/auth/mfa', 'POST', { code: totp(setup.data.secret).generate() })).status).toBe(201);
            expect((await a.send('/auth/me')).status).toBe(200);
            let session = await fixture.session.findFirst({ where: { userId: director.id } });
            expect(Math.abs(session.lastSeenAt.getTime() - Date.now())).toBeLessThan(10000);
            expect(Math.abs(session.expiresAt.getTime() - Date.now() - 43200000)).toBeLessThan(10000);
            const list = await a.send('/users/sessions'); expect(list.status).toBe(200);
            const visible = list.data.items.find((s: any) => s.current); expect(new Date(visible.createdAt).getTime()).toBe(session.createdAt.getTime()); expect(new Date(visible.expiresAt).getTime()).toBe(session.expiresAt.getTime());
            const created = await a.send('/users', 'POST', { role: 'TEACHER', profileId: teacher.id, login: 'timezone_teacher', password, reason });
            expect(created.status, created.data.diagnostic || 'Account creation failed').toBe(201);
            const accountant = await a.send('/users', 'POST', { role: 'ACCOUNTANT', name: 'Synthetic timezone accountant', login: 'timezone_accountant', password, reason }); expect(accountant.status).toBe(201);
            expect((await a.send('/users/' + created.data.id + '/state', 'POST', { version: 0, active: false, reason })).status).toBe(201);
            const assertSqlDenied = async () => {
                let failed = false;
                try { await db.$queryRaw`SELECT create_managed_account(${director.id}::uuid,${session.id}::uuid,${randomUUID()}::uuid,'TEACHER',${teacher.id}::uuid,'denied_timezone_teacher','',${hash})`; }
                catch (error) { failed = true; expect(new UserCreationError('SAVE', error).diagnostic).toContain('P0001-ADMIN_CHECK'); }
                expect(failed).toBe(true);
            };
            await fixture.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
            expect((await a.send('/auth/me')).status).toBe(401); await assertSqlDenied();
            await fixture.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() + 43200000), lastSeenAt: new Date(Date.now() - 1801000) } });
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
});
