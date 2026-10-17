import { readXlsx, sheetCells } from './fixtures/read-xlsx';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';
// Validate BOTH endpoints before importing application code or creating clients.
function localTestTarget(value: string | undefined, role: string) {
    try {
        const u = new URL(value || '');
        return ['postgres:', 'postgresql:'].includes(u.protocol) && ['localhost', '127.0.0.1'].includes(u.hostname) && /^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) && u.username === role ? u : null;
    }
    catch {
        return null;
    }
}
const runtimeTarget = localTestTarget(process.env.DATABASE_URL, 'maktabcrm_app'), migrationTarget = localTestTarget(process.env.MIGRATION_DATABASE_URL, 'maktabcrm_migrator');
if (process.env.MAKTABCRM_TEST_DB !== '1' || !runtimeTarget || !migrationTarget || runtimeTarget.pathname !== migrationTarget.pathname || (runtimeTarget.port || '5432') !== (migrationTarget.port || '5432'))
    throw Error('Separate LOCAL test database required');
const require = createRequire(import.meta.url);
require('reflect-metadata');
const { PrismaClient } = require('@prisma/client'), { PrismaPg } = require('@prisma/adapter-pg');
const { createApp } = require('../apps/api/dist/app'), { digest, token } = require('../apps/api/dist/crypto');
const { JournalService } = require('../apps/api/dist/journal');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }), errorFormat: 'minimal' }), fixtures = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }), errorFormat: 'minimal' }), migration = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
let app: any, base = '', fixture: any;
const syntheticPassword = 'Synthetic-journal-test-only-2026!';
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
async function tick(time: string) { vi.setSystemTime(new Date(time)); await fixtures.session.updateMany({ data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 43200000) } }); }
const day = (d: Date) => d.toISOString().slice(0, 10), add = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400000);
beforeAll(async () => {
    await migration.connect();
    await migration.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO maktabcrm_app;');
    for (const e of readdirSync('apps/api/prisma/migrations', { withFileTypes: true }).filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name)))
        await migration.query(readFileSync('apps/api/prisma/migrations/' + e.name + '/migration.sql', 'utf8'));
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    for (const [module, name] of [['teacher-import', 'TeacherImportService'], ['student-import', 'StudentImportService'], ['group-import', 'GroupImportService'], ['schedule-import', 'ScheduleImportService']])
        app.get(require('../apps/api/dist/' + module)[name]).onModuleDestroy();
});
beforeEach(async () => {
    const actualNow = new Date(), realDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(actualNow);
    // Keep the virtual school clock ahead of PostgreSQL's real clock at every UTC hour.
    // Enrollment starts today; lesson/plan dates may legitimately start on the next working day.
    let d = day(add(realDay, 1));
    while (add(d, 0).getUTCDay() === 0)
        d = day(add(d, 1));
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(d + 'T10:00:00Z'));
    await migration.query('TRUNCATE "School" CASCADE');
    await fixtures.school.create({ data: { id: 'school' } });
    const hash = await require('argon2').hash(syntheticPassword, { type: require('argon2').argon2id, memoryCost: 65536, timeCost: 3 });
    const users: any = {};
    for (const role of ['DIRECTOR', 'TEACHER', 'ASSISTANT', 'PARENT', 'STUDENT', 'ACCOUNTANT'])
        users[role] = await fixtures.user.create({ data: { login: 'journal_' + role.toLowerCase(), name: 'Synthetic ' + role, role, passwordHash: hash } });
    const end = add(d, 29), until = add(d, 30), start = add(realDay, 0);
    const year = await fixtures.academicYear.create({ data: { schoolId: 'school', name: 'Synthetic journal year', startDate: start, endDate: end, status: 'ACTIVE' } }), term = await fixtures.term.create({ data: { schoolId: 'school', academicYearId: year.id, name: 'Synthetic first quarter', order: 1, startDate: start, endDate: end, status: 'OPEN' } });
    const subject = await fixtures.subject.create({ data: { schoolId: 'school', code: 'J_MATH', name: 'Synthetic matematika' } }), room = await fixtures.room.create({ data: { schoolId: 'school', code: 'J1', name: 'Synthetic room', capacity: 30, type: 'GENERAL' } });
    const classes = [];
    for (const label of ['A', 'B'])
        classes.push(await fixtures.schoolClass.create({ data: { schoolId: 'school', academicYearId: year.id, code: '8' + label, grade: 8, label, capacity: 30, shift: 'MORNING', mainRoomId: room.id } }));
    const teacher = await fixtures.staffProfile.create({ data: { schoolId: 'school', userId: users.TEACHER.id, employeeNo: 'JT1', lastName: 'Synthetic', firstName: 'Teacher', kind: 'TEACHER', position: 'Teacher', startDate: start } });
    await fixtures.staffSubject.create({ data: { schoolId: 'school', staffId: teacher.id, subjectId: subject.id } });
    const plan = await fixtures.classTeachingPlan.create({ data: { schoolId: 'school', classId: classes[0].id, subjectId: subject.id, teacherId: teacher.id, mode: 'WHOLE_CLASS', startDate: add(d, 0), endDate: until } });
    const bell = await fixtures.bellSchedule.create({ data: { schoolId: 'school', academicYearId: year.id, name: 'Synthetic bell', shift: 'MORNING', weekDays: 6, startDate: add(d, 0), endDate: until } });
    const slots = await Promise.all([1, 2].map(ordinal => fixtures.bellSlot.create({ data: { schoolId: 'school', scheduleId: bell.id, weekday: add(d, 0).getUTCDay() || 7, ordinal, startMinute: 510 + (ordinal - 1) * 55, endMinute: 555 + (ordinal - 1) * 55 } })));
    const source = await fixtures.scheduleLesson.create({ data: { schoolId: 'school', termId: term.id, slotId: slots[0].id, planId: plan.id, teacherId: teacher.id, roomId: room.id, startDate: add(d, 0), endDate: until, seriesId: randomUUID() } });
    const students = [];
    for (let n = 0; n < 3; n++) {
        const s = await fixtures.student.create({ data: { schoolId: 'school', ...(n === 0 ? { userId: users.STUDENT.id } : {}), lastName: 'Synthetic', firstName: 'Pupil ' + n, birthDate: new Date('2012-01-01'), status: 'ACTIVE' } });
        students.push(s);
        await fixtures.classEnrollment.create({ data: { schoolId: 'school', studentId: s.id, classId: classes[n === 2 ? 1 : 0].id, startDate: start, endDate: until } });
    }
    const guardian = await fixtures.guardian.create({ data: { schoolId: 'school', userId: users.PARENT.id, lastName: 'Synthetic', firstName: 'Guardian' } });
    await fixtures.studentGuardian.create({ data: { schoolId: 'school', studentId: students[0].id, guardianId: guardian.id, relationship: 'FATHER', financialAccess: true, confirmedById: users.DIRECTOR.id, validFrom: new Date(Date.now() - 60000) } });
    const a = await agent(users.DIRECTOR.id), teacherAgent = await agent(users.TEACHER.id), parent = await agent(users.PARENT.id), student = await agent(users.STUDENT.id), assistant = await agent(users.ASSISTANT.id), accountant = await agent(users.ACCOUNTANT.id);
    fixture = { d, start, end, until, year, term, subject, room, classes, teacher, plan, bell, slots, source, students, guardian, users, a, teacherAgent, parent, student, assistant, accountant };
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
    if (app)
        await app.close();
    await db.$disconnect();
    await fixtures.$disconnect();
    await migration.end();
});
async function open(f = fixture) { const r = await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d }); expect(r.status, JSON.stringify(r.data)).toBe(201); const detail = await f.a.send('/journal/lessons/' + r.data.id); expect(detail.status, JSON.stringify(detail.data)).toBe(200); return detail.data; }
const query = (f = fixture) => new URLSearchParams({ termId: f.term.id, scopeId: f.plan.id, from: f.d, to: day(add(f.d, 28)) }).toString();
function saveBody(d: any, studentId = fixture.students[0].id, score: number | null = 80) { return { version: d.lesson.version, assessmentId: d.assessments[0].id, topic: 'Synthetic equations', privateNote: 'Private teacher note', marks: [{ studentId, score, status: score === null ? 'PENDING' : 'SCORED', comment: 'Synthetic private comment', visibleComment: false, version: d.marks.find((m: any) => m.studentId === studentId && m.assessmentId === d.assessments[0].id)?.version ?? -1 }], attendance: [] }; }
const policy = (f = fixture, extra = {}) => ({ academicYearId: f.year.id, subjectId: f.subject.id, effectiveFrom: day(f.start), minimumCount: 1, rounding: 'INTEGER', annualPrecision: 'EXACT', retake: 'LAST', reason: 'Synthetic approved grading rule', ...extra });
const rq = (section = 'overview', extra: Record<string, unknown> = {}) => ({ section, academicYearId: fixture.year.id, from: day(fixture.start), to: day(fixture.end), ...extra });
async function report(section = 'overview', extra: Record<string, unknown> = {}, who = fixture.a) { const r = await who.send('/reports/data?' + new URLSearchParams(rq(section, extra) as Record<string, string>)); expect(r.status, JSON.stringify(r.data)).toBe(200); return r.data; }
const metric = (data: any, label: string) => data.metrics.find((m: any) => m.label === label)?.value;
async function seedJournal() { const f = fixture, d = await open(); const result = await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...saveBody(d), attendance: [{ studentId: f.students[0].id, attendance: 'PRESENT', attendanceNote: 'Synthetic private attendance note' }] }); expect(result.status, JSON.stringify(result.data)).toBe(201); return result.data; }
describe('reports: real API, scope, calculations and protected artifacts', () => {
    it('serves six distinct director reports without turning them into financial mutation screens', async () => {
        const f = fixture, c = await f.a.send('/reports/catalog');
        expect(c.status).toBe(200);
        expect(c.data.sections.map((x: any) => x.id)).toEqual(['overview', 'students', 'attendance', 'grades', 'lessons', 'finance']);
        const titles = [];
        for (const s of ['overview', 'students', 'attendance', 'grades', 'lessons', 'finance']) {
            const d = await report(s);
            titles.push(d.title);
            expect(d.section).toBe(s);
            expect(d.filterLabels).toContain(f.year.name);
        }
        expect(new Set(titles).size).toBe(6);
    });
    it('denies anonymous, parent, student and an assistant with no report permission', async () => {
        const n = new Agent();
        await n.prepare();
        expect((await n.send('/reports/catalog')).status).toBe(401);
        for (const a of [fixture.parent, fixture.student, fixture.assistant]) {
            expect((await a.send('/reports/catalog')).status).toBe(403);
            expect((await a.send('/reports/data?section=overview')).status).toBe(403);
            expect((await a.send('/reports/export', 'POST', { ...rq(), format: 'xlsx' })).status).toBe(403);
        }
    });
    it('does not leak another teacher class, pupils, subject, group or financial counters through catalogs or direct IDs', async () => {
        const f = fixture, c = await f.teacherAgent.send('/reports/catalog');
        expect(c.data.classes.map((x: any) => x.id)).toEqual([f.classes[0].id]);
        expect(c.data.teachers.map((x: any) => x.id)).toEqual([f.teacher.id]);
        expect(c.data.sections.some((x: any) => x.id === 'finance')).toBe(false);
        const d = await report('students', {}, f.teacherAgent);
        expect(d.tables[0].rows.map((x: any) => x.studentNo)).toEqual(f.students.slice(0, 2).map((s: any) => s.studentNo));
        expect((await f.teacherAgent.send('/reports/data?' + new URLSearchParams(rq('students', { classId: f.classes[1].id }) as any))).status).toBe(404);
        expect((await f.teacherAgent.send('/reports/data?section=finance')).status).toBe(403);
        expect((await f.teacherAgent.send('/reports/export', 'POST', { ...rq('finance'), format: 'xlsx' })).status).toBe(403);
        const overview = await report('overview', {}, f.teacherAgent);
        expect(overview.metrics.every((x: any) => x.kind !== 'money')).toBe(true);
    });
    it('treats UNKNOWN as incomplete rather than absent, excludes future and cancelled attendance, and never returns private notes', async () => {
        await seedJournal();
        let d = await report('attendance');
        expect(metric(d, 'Davomat')).toBe(100);
        expect(metric(d, 'Belgilanmagan')).toBe(1);
        expect(metric(d, 'Sababsiz qoldirish')).toBe(0);
        expect(JSON.stringify(d)).not.toContain('Synthetic private');
        expect(JSON.stringify(d)).not.toContain('Private teacher note');
        const f = fixture, saved = await db.journalLesson.findFirst();
        await fixtures.journalLesson.update({ where: { id: saved.id }, data: { cancelled: true } });
        d = await report('attendance');
        expect(metric(d, 'Davomat')).toBeNull();
        expect(d.tables[0].total).toBe(0);
    });
    it('uses the existing retake policy, keeps missing marks visible and distinguishes provisional from frozen results', async () => {
        const f = fixture;
        await seedJournal();
        const p = await f.a.send('/journal/policies', 'POST', policy());
        expect(p.status).toBe(201);
        let d = await report('grades');
        expect(d.tables[0].rows).toHaveLength(2);
        const marked = d.tables[0].rows.find((x: any) => x.studentNo === f.students[0].studentNo);
        expect(marked).toMatchObject({ average: 80, count: 1, final: null, annual: null, readiness: 'Yetarli' });
        expect(d.tables[0].rows.find((x: any) => x.studentNo === f.students[1].studentNo).average).toBeNull();
        await fixtures.journalTermState.create({ data: { schoolId: 'school', termId: f.term.id, closedAt: new Date(), results: [{ studentId: f.students[0].id, subjectId: f.subject.id, status: 'READY', value: 91, sum: 91, count: 1, policy: { annualPrecision: 'EXACT', rounding: 'INTEGER' } }] } });
        d = await report('grades');
        expect(d.tables[0].rows.find((x: any) => x.studentNo === f.students[0].studentNo)).toMatchObject({ average: 80, final: 91, annual: 91, finalState: 'Yakunlangan' });
    });
    it('applies class and date filters to metrics and details and rejects mismatched or injected filters', async () => {
        expect(metric(await report('students', { classId: fixture.classes[0].id }), 'Davrda qatnashgan o‘quvchilar')).toBe(2);
        expect(metric(await report('students', { classId: fixture.classes[1].id }), 'Davrda qatnashgan o‘quvchilar')).toBe(1);
        for (const extra of [{ classId: "' OR 1=1 --" }, { schoolId: 'other' }, { actorId: fixture.users.DIRECTOR.id }, { to: '2026-02-30' }, { from: '2020-01-01' }, { from: day(fixture.end), to: day(fixture.start) }, { section: 'bogus' }])
            expect((await fixture.a.send('/reports/data?' + new URLSearchParams({ ...rq(), ...extra } as any))).status).toBe(400);
        expect((await fixture.a.send('/reports/data?' + new URLSearchParams(rq('students', { academicYearId: randomUUID() }) as any))).status).toBe(404);
        expect((await fixture.a.send('/reports/data?' + new URLSearchParams(rq('attendance', { termId: randomUUID() }) as any))).status).toBe(404);
    });
    it('keeps academic and financial assistant permissions independent and rechecks export permission after revocation', async () => {
        const f = fixture;
        await fixtures.financePermission.create({ data: { schoolId: 'school', userId: f.users.ASSISTANT.id, canRead: true, canExport: false } });
        const c = await f.assistant.send('/reports/catalog');
        expect(c.data.sections.map((x: any) => x.id)).toEqual(['overview', 'finance']);
        expect((await report('overview', {}, f.assistant)).metrics.some((x: any) => x.kind === 'money')).toBe(true);
        expect((await f.assistant.send('/reports/data?section=students')).status).toBe(403);
        expect((await f.assistant.send('/reports/export', 'POST', { ...rq('finance'), format: 'xlsx' })).status).toBe(403);
        await fixtures.financePermission.update({ where: { userId: f.users.ASSISTANT.id }, data: { canExport: true } });
        expect((await f.assistant.send('/reports/export', 'POST', { ...rq('finance'), format: 'xlsx' })).status).toBe(201);
        await fixtures.financePermission.update({ where: { userId: f.users.ASSISTANT.id }, data: { canRead: false, canExport: false } });
        expect((await f.assistant.send('/reports/export', 'POST', { ...rq('finance'), format: 'xlsx' })).status).toBe(403);
        await fixtures.journalPermission.create({ data: { schoolId: 'school', userId: f.users.ASSISTANT.id, canRead: true } });
        const a = await report('overview', {}, f.assistant);
        expect(a.metrics.every((x: any) => x.kind !== 'money')).toBe(true);
    });
    it('exports every filtered row rather than the visible page, neutralizes formulas and records only filter metadata', async () => {
        const f = fixture;
        await fixtures.room.update({ where: { id: f.room.id }, data: { capacity: 100 } });
        await fixtures.schoolClass.update({ where: { id: f.classes[0].id }, data: { capacity: 100 } });
        for (let i = 0; i < 53; i++) {
            const s = await fixtures.student.create({ data: { schoolId: 'school', lastName: '=SUM(1,2)', firstName: 'Sun’iy ' + i, birthDate: new Date('2012-01-01'), status: 'ACTIVE' } });
            await fixtures.classEnrollment.create({ data: { schoolId: 'school', studentId: s.id, classId: f.classes[0].id, startDate: f.start, endDate: f.until } });
        }
        const d = await report('students', { classId: f.classes[0].id });
        expect(d.tables[0].total).toBe(55);
        expect(d.tables[0].rows).toHaveLength(50);
        const file = await f.a.send('/reports/export', 'POST', { ...rq('students', { classId: f.classes[0].id, page: 2 }), format: 'xlsx' });
        expect(file.status, JSON.stringify(file.data)).toBe(201);
        expect(file.headers.get('cache-control')).toContain('no-store');
        const parts = await readXlsx(file.data);
        expect(sheetCells(parts['xl/worksheets/sheet2.xml'])).toHaveLength(56);
        expect(parts['xl/worksheets/sheet2.xml']).not.toContain('<f>');
        expect(parts['xl/worksheets/sheet2.xml']).toContain('=SUM(1,2)');
        expect(sheetCells(parts['xl/worksheets/sheet2.xml']).flat().map(c => c.value)).not.toContain(f.students[2].studentNo);
        const log = await db.auditEvent.findFirst({ where: { action: 'REPORT_EXPORTED' }, orderBy: { sequence: 'desc' } });
        expect(log.actorId).toBe(f.users.DIRECTOR.id);
        expect(log.after.rows).toBe(55);
        expect(JSON.stringify(log.after)).not.toContain('Sun’iy');
        const pdf = await f.teacherAgent.send('/reports/export', 'POST', { ...rq('students'), format: 'pdf' });
        expect(pdf.status).toBe(201);
        expect(pdf.data.subarray(0, 5).toString()).toBe('%PDF-');
        expect(pdf.headers.get('content-disposition')).toContain('attachment');
    });
    it('requires CSRF for exports and rejects revoked sessions without creating artifacts or export audits', async () => {
        const f = fixture, before = await db.auditEvent.count({ where: { action: 'REPORT_EXPORTED' } });
        expect((await f.a.send('/reports/export', 'POST', { ...rq(), format: 'xlsx' }, { 'x-csrf-token': 'wrong' })).status).toBe(403);
        await fixtures.user.update({ where: { id: f.users.DIRECTOR.id }, data: { securityVersion: { increment: 1 } } });
        expect((await f.a.send('/reports/export', 'POST', { ...rq(), format: 'xlsx' })).status).toBe(401);
        expect(await db.auditEvent.count({ where: { action: 'REPORT_EXPORTED' } })).toBe(before);
    });
    it('shows scheduled dates and records saved lesson status without duplicating the occurrence', async () => {
        let d = await report('lessons');
        const before = metric(d, 'Jadvaldagi darslar');
        expect(d.tables[0].rows.some((r: any) => r.state === 'Kelajakdagi dars')).toBe(true);
        expect(metric(d, 'Jurnal ochilmagan')).toBe(1);
        await seedJournal();
        d = await report('lessons');
        expect(metric(d, 'Jadvaldagi darslar')).toBe(before);
        expect(metric(d, 'O‘tilgani qayd etilgan')).toBe(1);
        expect(metric(d, 'Jurnal ochilmagan')).toBe(0);
    });
    it('limits accountant access to financial reports and never sends unrelated academic names', async () => {
        const f = fixture, c = await f.accountant.send('/reports/catalog');
        expect(c.data.sections.map((x: any) => x.id)).toEqual(['overview', 'finance']);
        expect(c.data.subjects).toEqual([]);
        expect(c.data.groups).toEqual([]);
        expect(c.data.teachers).toEqual([]);
        expect((await f.accountant.send('/reports/data?section=grades')).status).toBe(403);
        expect((await report('overview', {}, f.accountant)).metrics.every((x: any) => x.kind === 'money')).toBe(true);
    });
});
async function levelGroup() {
    const f = fixture, subject = await fixtures.subject.create({ data: { schoolId: 'school', code: 'REPORT_LEVEL', name: 'Synthetic level language' } });
    await fixtures.staffSubject.create({ data: { schoolId: 'school', staffId: f.teacher.id, subjectId: subject.id } });
    const scheme = await fixtures.groupScheme.create({ data: { schoolId: 'school', academicYearId: f.year.id, subjectId: subject.id, code: 'REPORT_POOL', name: 'Synthetic level pool', mode: 'LEVEL_GROUP', startDate: f.start, endDate: f.until } });
    const plans = [];
    for (const sc of f.classes)
        plans.push(await fixtures.classTeachingPlan.create({ data: { schoolId: 'school', classId: sc.id, schemeId: scheme.id, subjectId: subject.id, mode: 'LEVEL_GROUP', startDate: f.start, endDate: f.until } }));
    const group = await fixtures.teachingGroup.create({ data: { schoolId: 'school', schemeId: scheme.id, code: 'REPORT_G', name: 'Synthetic shared level group', capacity: 5, startDate: f.start, endDate: f.until } });
    await fixtures.groupTeacherAssignment.create({ data: { schoolId: 'school', groupId: group.id, teacherId: f.teacher.id, startDate: f.start, endDate: f.until } });
    for (const n of [0, 2]) {
        const e = await fixtures.classEnrollment.findFirst({ where: { studentId: f.students[n].id } });
        await fixtures.groupMember.create({ data: { schoolId: 'school', schemeId: scheme.id, groupId: group.id, planId: plans[n === 0 ? 0 : 1].id, enrollmentId: e.id, studentId: f.students[n].id, startDate: f.start, endDate: f.until } });
    }
    const source = await fixtures.scheduleLesson.create({ data: { schoolId: 'school', termId: f.term.id, slotId: f.slots[1].id, groupId: group.id, teacherId: f.teacher.id, roomId: f.room.id, startDate: add(f.d, 0), endDate: f.until, seriesId: randomUUID() } });
    return { group, source, subject };
}
describe('reports: group, history and financial cutoffs', () => {
    it('counts a shared level-group lesson once and preserves full group occupancy under a class filter', async () => {
        const f = fixture, { group } = await levelGroup();
        let d = await report('lessons', { from: f.d, to: f.d });
        expect(metric(d, 'Jadvaldagi darslar')).toBe(2);
        d = await report('lessons', { from: f.d, to: f.d, classId: f.classes[1].id });
        expect(metric(d, 'Jadvaldagi darslar')).toBe(1);
        d = await report('students', { classId: f.classes[0].id });
        expect(d.tables[1].rows.find((g: any) => g.id === group.id)).toMatchObject({ occupied: 2, free: 3 });
        const groupRoster = await report('students', { groupId: group.id });
        expect(metric(groupRoster, 'Davrda qatnashgan o‘quvchilar')).toBe(2);
        expect(groupRoster.tables[0].rows.map((s: any) => s.studentNo)).toEqual([f.students[0].studentNo, f.students[2].studentNo]);
        expect((await f.a.send('/reports/data?' + new URLSearchParams(rq('students', { groupId: group.id, subjectId: f.subject.id }) as any))).status).toBe(400);
    });
    it('does not grant a group teacher access to unassigned classmates or their marks', async () => {
        const f = fixture, { group, source } = await levelGroup();
        const extra = await fixtures.student.create({ data: { schoolId: 'school', lastName: 'Hidden', firstName: 'Unassigned classmate', birthDate: new Date('2012-01-01'), status: 'ACTIVE' } });
        await fixtures.classEnrollment.create({ data: { schoolId: 'school', studentId: extra.id, classId: f.classes[1].id, startDate: f.start, endDate: f.until } });
        const d = await report('students', { classId: f.classes[1].id }, f.teacherAgent);
        expect(d.tables[0].rows.map((s: any) => s.studentNo)).toEqual([f.students[2].studentNo]);
        expect(JSON.stringify(d)).not.toContain(extra.studentNo);
        const opened = await f.a.send('/journal/lessons/open', 'POST', { sourceId: source.id, date: f.d });
        expect(opened.status).toBe(201);
        const lessons = await report('lessons', { groupId: group.id }, f.teacherAgent);
        expect(lessons.tables[0].rows.filter((l: any) => l.date === f.d)).toHaveLength(1);
    });
    it('uses exact money, separates cash from opening balance and reconstructs the pre-cancellation cutoff', async () => {
        const f = fixture, C = (data: any) => ({ key: randomUUID(), reason: 'Synthetic report financial verification', ...data });
        async function fin(path: string, b: any) { const r = await f.a.send('/finance' + path, 'POST', C(b)); expect(r.status, JSON.stringify(r.data)).toBe(201); return r.data; }
        const service = await fin('/services', { code: 'R_TUITION', name: 'Synthetic report tuition' });
        await fin('/tariffs', { serviceId: service.id, amount: '2000000.01', startMonth: f.d.slice(0, 7) });
        const contract = await fin('/contracts', { studentId: f.students[0].id, academicYearId: f.year.id, payerId: f.guardian.id, billMonths: [f.d.slice(0, 7)], serviceIds: [service.id] });
        await fin('/discounts', { contractId: contract.contract.id, serviceId: service.id, kind: 'PERCENT', value: '10', fromMonth: f.d.slice(0, 7), toMonth: f.d.slice(0, 7) });
        const generated = await fin('/invoices/generate', { contractIds: [contract.contract.id], month: f.d.slice(0, 7) }), invoice = generated.items[0];
        await fin('/invoices/issue', { invoices: [{ id: invoice.id, version: invoice.version }] });
        await fin('/payments', { studentId: f.students[0].id, payerName: 'Synthetic report payer', amount: '500000.00', date: f.d, method: 'CASH', reference: '', note: '', confirmed: true, allocations: [{ invoiceId: invoice.id, amount: '500000.00' }] });
        let d = await report('finance', { to: f.d });
        expect(metric(d, 'Chiqarilgan hisoblar')).toBe('1800000.01');
        expect(metric(d, 'Davrdagi sof tushum')).toBe('500000.00');
        expect(metric(d, 'Qarz')).toBe('1300000.01');
        expect(metric(d, 'Hisoblardagi chegirma')).toBe('200000.00');
        const earlier = day(add(f.d, -1));
        d = await report('finance', { to: earlier });
        expect(metric(d, 'Qarz')).toBe('0.00');
        expect(metric(d, 'Chiqarilgan hisoblar')).toBe('0.00');
        await tick(day(add(f.d, 1)) + 'T10:00:00Z');
        await fin('/requests', { kind: 'CANCEL_INVOICE', approveNow: true, data: { invoiceId: invoice.id } });
        d = await report('finance', { to: f.d });
        expect(metric(d, 'Qarz')).toBe('1300000.01');
        expect(metric(d, 'Chiqarilgan hisoblar')).toBe('1800000.01');
        d = await report('finance', { to: day(add(f.d, 1)) });
        expect(metric(d, 'Qarz')).toBe('0.00');
        expect(metric(d, 'Avans')).toBe('500000.00');
        expect(metric(d, 'Chiqarilgan hisoblar')).toBe('0.00');
        await fin('/requests', { kind: 'OPENING', approveNow: true, data: { studentId: f.students[1].id, debt: '100.01', advance: '20.00', date: day(add(f.d, 1)) } });
        d = await report('finance', { to: day(add(f.d, 1)) });
        expect(metric(d, 'Davrdagi sof tushum')).toBe('500000.00');
        expect(metric(d, 'Qarz')).toBe('100.01');
        expect(metric(d, 'Avans')).toBe('500020.00');
    });
    it('rejects foreign academic years and terms even when both IDs exist', async () => {
        const f = fixture, start = add(f.d, 400), end = add(f.d, 450), y = await fixtures.academicYear.create({ data: { schoolId: 'school', name: 'Synthetic future report year', startDate: start, endDate: end } }), t = await fixtures.term.create({ data: { schoolId: 'school', academicYearId: y.id, name: 'Synthetic future term', order: 1, startDate: start, endDate: end } });
        expect((await f.a.send('/reports/data?' + new URLSearchParams(rq('grades', { termId: t.id }) as any))).status).toBe(404);
        expect((await f.a.send('/reports/catalog?academicYearId=' + f.year.id + '&termId=' + t.id)).status).toBe(404);
    });
});
describe('reports: isolation, audit and volume boundaries', () => {
    it('enforces school isolation for catalogs, counters, direct filters and exports beyond the singleton database constraint', async () => {
        const f = fixture, sid = 'synthetic-report-other-school';
        await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
        try {
            await fixtures.school.create({ data: { id: sid } });
            const y = await fixtures.academicYear.create({ data: { schoolId: sid, name: 'Hidden other school year', startDate: f.start, endDate: f.end, status: 'ACTIVE' } }), sub = await fixtures.subject.create({ data: { schoolId: sid, code: 'HIDDEN', name: 'Hidden other school subject' } }), sc = await fixtures.schoolClass.create({ data: { schoolId: sid, academicYearId: y.id, code: 'HIDDEN8', grade: 8, label: 'Z', capacity: 20 } }), s = await fixtures.student.create({ data: { schoolId: sid, lastName: 'Hidden', firstName: 'Other school pupil', status: 'ACTIVE', birthDate: new Date('2012-01-01') } });
            await fixtures.classEnrollment.create({ data: { schoolId: sid, studentId: s.id, classId: sc.id, startDate: f.start, endDate: f.until } });
            const c = await f.a.send('/reports/catalog');
            expect(JSON.stringify(c.data)).not.toContain('Hidden');
            expect(metric(await report('students'), 'Davrda qatnashgan o‘quvchilar')).toBe(3);
            for (const extra of [{ academicYearId: y.id }, { classId: sc.id }, { subjectId: sub.id }]) {
                expect((await f.a.send('/reports/data?' + new URLSearchParams(rq('students', extra) as any))).status).toBe(404);
                expect((await f.a.send('/reports/export', 'POST', { ...rq('students', extra), format: 'xlsx' })).status).toBe(404);
            }
        }
        finally {
            await migration.query('TRUNCATE "School" CASCADE; ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK ("id" = \'school\');');
        }
    });
    it('does not return a file when mandatory export audit fails and exposes no database details', async () => {
        const before = await db.auditEvent.count({ where: { action: 'REPORT_EXPORTED' } });
        await migration.query(`CREATE FUNCTION reports_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."action"='REPORT_EXPORTED' THEN RAISE EXCEPTION 'Synthetic private SQL failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reports_test_audit_failure BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION reports_test_audit_failure()`);
        try {
            const r = await fixture.a.send('/reports/export', 'POST', { ...rq('students'), format: 'xlsx' });
            expect(r.status).toBe(500);
            expect(r.data).toEqual({ message: 'Amal bajarilmadi.' });
            expect(await db.auditEvent.count({ where: { action: 'REPORT_EXPORTED' } })).toBe(before);
        }
        finally {
            await migration.query('DROP TRIGGER reports_test_audit_failure ON "AuditEvent"; DROP FUNCTION reports_test_audit_failure()');
        }
    });
    it('pages a 5000-pupil school accurately and rejects oversized exports without silently truncating them', async () => {
        const f = fixture, classes = [];
        for (let i = 0; i < 10; i++)
            classes.push(await fixtures.schoolClass.create({ data: { schoolId: 'school', academicYearId: f.year.id, code: '7R' + i, grade: 7, label: 'R' + i, capacity: 500 } }));
        await migration.query(`INSERT INTO "Student" ("id","schoolId","studentNo","lastName","firstName","birthDate","status") SELECT gen_random_uuid(),'school','RP'||n,'Synthetic','ReportBulk_'||n,DATE '2012-01-01','ACTIVE'::"StudentStatus" FROM generate_series(1,5000) n`);
        await migration.query(`INSERT INTO "ClassEnrollment" ("id","schoolId","studentId","classId","startDate","endDate") SELECT gen_random_uuid(),'school',s."id",($1::uuid[])[((substring(s."studentNo" from 3)::int-1)/500)+1],$2::date,$3::date FROM "Student" s WHERE s."studentNo" LIKE 'RP%'`, [classes.map(c => c.id), f.start, f.until]);
        const started = performance.now(), d = await report('students', { page: 101 });
        expect(metric(d, 'Davrda qatnashgan o‘quvchilar')).toBe(5003);
        expect(d.tables[0].total).toBe(5003);
        expect(d.tables[0].rows).toHaveLength(3);
        expect(performance.now() - started).toBeLessThan(10000);
        const before = await db.auditEvent.count({ where: { action: 'REPORT_EXPORTED' } });
        for (const format of ['xlsx', 'pdf']) {
            const r = await f.a.send('/reports/export', 'POST', { ...rq('students'), format });
            expect(r.status).toBe(413);
            expect(r.data.message).toContain('Filtrlarni toraytiring');
        }
        expect(await db.auditEvent.count({ where: { action: 'REPORT_EXPORTED' } })).toBe(before);
    }, 60000);
});
