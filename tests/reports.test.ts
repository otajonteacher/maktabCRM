import {domainFixtureFetch,prepareAccountantFixture} from './fixtures/studio-domain';
import { readXlsx, sheetCells } from './fixtures/read-xlsx';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';
import {inflateSync} from 'node:zlib';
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
        const response = await domainFixtureFetch(fixtures,base + '/api' + path, { method, headers: { cookie: [...this.cookies].map(([k, v]) => k + '=' + v).join('; '), origin: process.env.APP_ORIGIN!, ...(method !== 'GET' ? { 'content-type': 'application/json', 'x-csrf-token': this.csrf } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        for (const cookie of response.headers.getSetCookie()) {
            const pair = cookie.split(';')[0], at = pair.indexOf('=');
            this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
        }
        const type = response.headers.get('content-type') || '';
        return { status: response.status, headers: response.headers, data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
    }
}
async function agent(id: string) {await prepareAccountantFixture(fixtures,id); const u = await fixtures.user.findUnique({ where: { id } }), raw = token(); await fixtures.session.create({ data: { userId: id, tokenHash: digest(raw), securityVersion: u.securityVersion, lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 43200000) } }); const a = new Agent(); await a.prepare(); a.cookies.set('maktab_session', raw); return a; }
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
    for (const [module, name] of [['attendance-worker','AttendanceWorker'],['sms-dispatcher','SmsDispatcher'],['report-studio','ReportStudio'],['staff-notifications','StaffNotificationWorker'],['kpi-studio-worker','KpiStudioWorker'],['level-groups','LevelGroupService'],['pupil-import','PupilImportService'],['staff-import', 'StaffImportService'], ['teacher-import', 'TeacherImportService'], ['student-import', 'StudentImportService'], ['group-import', 'GroupImportService'], ['schedule-import', 'ScheduleImportService']])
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
    await fixtures.studentGuardian.create({ data: { cabinetAccess:true, schoolId: 'school', studentId: students[0].id, guardianId: guardian.id, relationship: 'FATHER', financialAccess: true, confirmedById: users.DIRECTOR.id, validFrom: new Date(Date.now() - 60000) } });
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
        const overview=await f.a.send('/dashboard/summary');expect(overview.status).toBe(200);expect(JSON.stringify(overview.data).length).toBeLessThan(30000);expect(JSON.stringify(overview.data)).not.toContain('ReportBulk_');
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

describe('director home: live aggregates and final workflow checks',()=>{
 async function home(extra='',who=fixture.a){const r=await who.send('/dashboard/summary'+extra);expect(r.status,JSON.stringify(r.data)).toBe(200);return r.data}
 it('returns real empty states without inventing attendance or requiring an active academic year for finance',async()=>{
  const f=fixture;let h=await home();expect(h.lessons.total).toBe(1);expect(h.journal).toMatchObject({unopened:1,missingTopic:0,total:1});const onlyMissing=await report('lessons',{from:f.d,to:f.d,lessonState:'INCOMPLETE'});expect(onlyMissing.tables[0].total).toBe(h.journal.unopened+h.journal.missingTopic);expect(h.attendance.chart).toHaveLength(7);expect(h.attendance.today.rate).toBeNull();expect(h.finance.overdue).toBe('0.00');expect(h.setup.missingBell).toEqual([]);
  await migration.query('TRUNCATE "School" CASCADE');await fixtures.school.create({data:{id:'school'}});const emptyDirector=await fixtures.user.create({data:{schoolId:'school',login:'empty_director',name:'Synthetic empty director',role:'DIRECTOR',passwordHash:f.users.DIRECTOR.passwordHash}});h=await home('',await agent(emptyDirector.id));expect(h.setup.year).toBeNull();expect(h.journal).toBeNull();expect(h.lessons).toEqual({total:0,items:[]});expect(h.attendance.chart.every((x:any)=>x.rate===null)).toBe(true);expect(h.finance.overdue).toBe('0.00');
 });
 it('uses school time, excludes unfinished/future lessons from missing journals and crosses midnight correctly',async()=>{
  const f=fixture;await tick(f.d+'T03:00:00Z');let h=await home();expect(h.time).toBe('08:00');expect(h.journal.total).toBe(0);expect(h.lessons.total).toBe(1);expect((await report('lessons',{from:f.d,to:f.d,lessonState:'INCOMPLETE'})).tables[0].total).toBe(0);
  await tick(f.d+'T04:16:00Z');h=await home();expect(h.journal.unopened).toBe(1);
  await tick(f.d+'T19:01:00Z');h=await home();expect(h.date).toBe(day(add(f.d,1)));expect(h.time).toBe('00:01');expect(h.attendance.chart[6].date).toBe(h.date);expect(h.journal.unopened).toBe(1);
 });
 it('matches report attendance, filters the chart without changing the school KPI and keeps private notes out',async()=>{
  const f=fixture;await seedJournal();const before=await db.journalLesson.count(),h=await home();expect(h.attendance.today).toMatchObject({present:1,known:1,unknown:1,rate:100});expect(h.journal).toMatchObject({recorded:1,missingTopic:0,unopened:0});expect(h.lessons.total).toBe(1);expect(h.attendance.today.rate).toBe(metric(await report('attendance'),'Davomat'));
  const filtered=await home('?classId='+f.classes[1].id);expect(filtered.attendance.today).toEqual(h.attendance.today);expect(filtered.attendance.chart.every((x:any)=>x.rate===null)).toBe(true);
  for(const value of ['Private teacher note','Synthetic private attendance note','Synthetic private comment','passwordHash','totpEncrypted','birthDate'])expect(JSON.stringify(h)).not.toContain(value);expect(await db.journalLesson.count()).toBe(before);
 });
 it('counts a multi-class level group once and preserves saved snapshots after timetable revisions and cancellation',async()=>{
  const f=fixture;await levelGroup();let h=await home();expect(h.lessons.total).toBe(2);expect(h.journal.unopened).toBe(2);expect(h.lessons.items.some((x:any)=>x.mode==='LEVEL_GROUP')).toBe(true);
  const l=await open();await fixtures.scheduleLesson.update({where:{id:f.source.id},data:{endDate:add(f.d,1),version:{increment:1}}});h=await home();expect(h.lessons.total).toBe(2);expect(h.journal).toMatchObject({unopened:1,missingTopic:1});
  await fixtures.journalLesson.update({where:{id:l.lesson.id},data:{cancelled:true}});h=await home();expect(h.lessons.total).toBe(1);expect(h.journal.total).toBe(1);expect(h.attendance.today.known).toBe(0);
 });
 it('reuses overdue invoice balances and provides the exact filtered account list without granting parent access',async()=>{
  const f=fixture;const C=(data:any)=>({key:randomUUID(),reason:'Synthetic home finance verification',...data});
  const fin=async(path:string,data:any)=>{const r=await f.a.send('/finance'+path,'POST',C(data));expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data};
  await fin('/requests',{kind:'OPENING',approveNow:true,data:{studentId:f.students[0].id,debt:'100.01',advance:'20.00',date:f.d}});
  await fin('/requests',{kind:'OPENING',approveNow:true,data:{studentId:f.students[1].id,debt:'0.00',advance:'50.00',date:f.d}});
  await tick(day(add(f.d,1))+'T10:00:00Z');const h=await home(),overview=await f.a.send('/finance/overview');expect(h.finance.overdue).toBe('100.01');expect(h.finance.students).toBe(1);expect(h.finance.netCash).toBe('0.00');expect(overview.data.overdue).toBe(h.finance.overdue);
  const accounts=await f.a.send('/finance/accounts?state=OVERDUE');expect(accounts.status).toBe(200);expect(accounts.data.items.map((x:any)=>x.id)).toEqual([f.students[0].id]);expect((await f.parent.send('/finance/accounts?state=OVERDUE')).data.items.map((x:any)=>x.id)).toEqual([f.students[0].id]);expect((await f.parent.send('/finance/accounts?state=OVERDUE&studentId='+f.students[1].id)).data.items).toEqual([]);
 });
 it('validates mandatory role, school, query fields, session expiry and revocation for summary and setup',async()=>{
  const f=fixture,n=new Agent();await n.prepare();for(const path of ['/dashboard/summary','/dashboard/readiness']){expect((await n.send(path)).status).toBe(401);for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await who.send(path)).status).toBe(403)}
  for(const q of ['?classId=invalid','?schoolId=foreign','?actorId='+f.users.DIRECTOR.id,'?date=2026-01-01'])expect((await f.a.send('/dashboard/summary'+q)).status).toBe(400);
  expect((await f.a.send('/dashboard/summary?classId='+randomUUID())).status).toBe(404);expect((await f.a.send('/dashboard/readiness?schoolId=foreign')).status).toBe(400);expect((await f.a.send('/reports/data?'+new URLSearchParams(rq('attendance',{lessonState:'INCOMPLETE'}) as any))).status).toBe(400);
  await fixtures.session.updateMany({where:{userId:f.users.DIRECTOR.id},data:{expiresAt:new Date(Date.now()-1)}});expect((await f.a.send('/dashboard/summary')).status).toBe(401);
  const fresh=await agent(f.users.DIRECTOR.id);await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{securityVersion:{increment:1}}});expect((await fresh.send('/dashboard/readiness')).status).toBe(401);
 });
 it('keeps another school out of aggregate money, lessons, readiness and class selection beyond the singleton guard',async()=>{
  const f=fixture;await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{await fixtures.school.create({data:{id:'foreign'}});const y=await fixtures.academicYear.create({data:{schoolId:'foreign',name:'Private foreign year',startDate:f.start,endDate:f.end,status:'ACTIVE'}}),c=await fixtures.schoolClass.create({data:{schoolId:'foreign',academicYearId:y.id,code:'PRIVATE',grade:8,label:'Z',capacity:20,shift:'MORNING'}});const foreignUser=await fixtures.user.create({data:{schoolId:'foreign',login:'foreign_home_accountant',name:'Synthetic foreign accountant',role:'ACCOUNTANT',passwordHash:f.users.DIRECTOR.passwordHash}}),foreignStudent=await fixtures.student.create({data:{schoolId:'foreign',firstName:'Secret foreign pupil',lastName:'Synthetic',birthDate:new Date('2012-01-01')}});await fixtures.$transaction(async(tx:any)=>{const invoice=await tx.financeInvoice.create({data:{schoolId:'foreign',studentId:foreignStudent.id,period:new Date(f.d.slice(0,7)+'-01'),kind:'OPENING',number:'FOREIGN-1',status:'ISSUED',issuedAt:new Date(),dueDate:add(f.d,0),total:'99999.99',lines:[],pricingHash:'synthetic'}});await tx.financeOperation.create({data:{schoolId:'foreign',studentId:foreignStudent.id,kind:'OPENING',amount:'99999.99',invoiceDelta:'0.00',cashDelta:'0.00',debtDelta:'99999.99',advanceDelta:'0.00',invoiceId:invoice.id,paidAt:add(f.d,0),actorId:foreignUser.id}})});await tick(day(add(f.d,1))+'T10:00:00Z');const h=await home();for(const section of ['education','hr','finance','system']){const w=await f.a.send('/dashboard/widgets?section='+section);expect(w.status,JSON.stringify(w.data)).toBe(200);expect(JSON.stringify(w.data)).not.toContain('Secret foreign pupil');expect(JSON.stringify(w.data)).not.toContain('PRIVATE');expect(JSON.stringify(w.data)).not.toContain('99999.99')}for(const path of ['/dashboard/ranking','/dashboard/points?period=TERM']){const r=await f.a.send(path);expect(r.status,JSON.stringify(r.data)).toBe(200);expect(JSON.stringify(r.data)).not.toContain('Secret foreign pupil');expect(JSON.stringify(r.data)).not.toContain('PRIVATE')}expect(h.finance.overdue).toBe('0.00');expect(JSON.stringify(h)).not.toContain('Secret foreign pupil');expect(JSON.stringify(h)).not.toContain('Private foreign');expect(JSON.stringify(h)).not.toContain('PRIVATE');expect((await f.a.send('/dashboard/summary?classId='+c.id)).status).toBe(404)}finally{await migration.query('TRUNCATE "School" CASCADE;ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK(id=\'school\')')}
 });
 it('checks class-specific profiles, shifts, 5/6-day weeks and saved per-day times without changing settings on read',async()=>{
  const f=fixture;await fixtures.schoolClass.update({where:{id:f.classes[1].id},data:{shift:'AFTERNOON'}});let ready=await f.a.send('/dashboard/readiness');expect(ready.status).toBe(200);expect(ready.data.missingBell.map((x:any)=>x.id)).toEqual([f.classes[1].id]);
  const b=await fixtures.bellSchedule.create({data:{schoolId:'school',academicYearId:f.year.id,name:'Synthetic second shift',shift:'AFTERNOON',weekDays:5,startDate:f.start,endDate:f.until,allClasses:false}});await fixtures.bellScheduleClass.create({data:{schoolId:'school',scheduleId:b.id,classId:f.classes[1].id}});await fixtures.bellSlot.createMany({data:[{schoolId:'school',scheduleId:b.id,weekday:1,ordinal:1,startMinute:800,endMinute:845},{schoolId:'school',scheduleId:b.id,weekday:1,ordinal:2,startMinute:885,endMinute:930}]});ready=await f.a.send('/dashboard/readiness');expect(ready.data.missingBell).toEqual([]);const before=await db.bellSlot.findMany({where:{scheduleId:b.id}});await home();expect(await db.bellSlot.findMany({where:{scheduleId:b.id}})).toEqual(before);
 });
 it('completes real admission, roster, attendance, grading, contract, invoice, partial payment and matching dashboard/report flow',async()=>{
  const f=fixture,reason='Synthetic director final end-to-end acceptance';const post=async(path:string,body:any)=>{const r=await f.a.send(path,'POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data};
  const pupil=await post('/students',{lastName:'Synthetic',firstName:'Final acceptance',birthDate:'2012-01-01',gender:'MALE',guardian:{lastName:'Synthetic',firstName:'Guardian',phone:'+998900000001',relationship:'FATHER'},enrollment:{classId:f.classes[0].id,startDate:day(f.start)}});
  expect(pupil.status).toBe('ACTIVE');const link=(await f.a.send('/students/'+pupil.id+'/guardians')).data.items[0];let version=(await f.a.send('/students/'+pupil.id)).data.version;
  await post('/students/'+pupil.id+'/guardians/'+link.id+'/revoke',{version,reason});version=(await f.a.send('/students/'+pupil.id)).data.version;await post('/students/'+pupil.id+'/guardians',{version,guardianId:link.guardian.id,relationship:'FATHER',primaryContact:true,financialAccess:true,notifications:false,reason});
  const l=await open();expect(l.students.some((p:any)=>p.id===pupil.id)).toBe(true);await post('/journal/lessons/'+l.lesson.id+'/save',{...saveBody(l,pupil.id),attendance:[{studentId:pupil.id,attendance:'PRESENT',attendanceNote:''}]});await post('/journal/policies',policy(f));
  const fin=async(path:string,b:any)=>post('/finance'+path,{key:randomUUID(),reason,...b});const service=await fin('/services',{code:'FINAL',name:'Synthetic final tuition'});await fin('/tariffs',{serviceId:service.id,amount:'100.01',startMonth:f.d.slice(0,7)});const contract=await fin('/contracts',{studentId:pupil.id,academicYearId:f.year.id,payerId:link.guardian.id,billMonths:[f.d.slice(0,7)],serviceIds:[service.id],dueDay:1});const invoice=(await fin('/invoices/generate',{contractIds:[contract.contract.id],month:f.d.slice(0,7)})).items[0];await fin('/invoices/issue',{invoices:[{id:invoice.id,version:invoice.version}]});await fin('/payments',{studentId:pupil.id,payerName:'Synthetic guardian',amount:'25.00',date:f.d,method:'CASH',reference:'',note:'',confirmed:true,allocations:[{invoiceId:invoice.id,amount:'25.00'}]});
  const nextDay=day(add(f.d,1)),thisMonthCash=nextDay.slice(0,7)===f.d.slice(0,7)?'25.00':'0.00';
  // The home card covers the current month; this flow can cross a month boundary.
  await tick(nextDay+'T10:00:00Z');const h=await home();expect(h.finance.overdue).toBe('75.01');expect(h.finance.netCash).toBe(thisMonthCash);expect(metric(await report('finance',{to:nextDay}),'Davrdagi sof tushum')).toBe('25.00');expect(h.attendance.chart.find((x:any)=>x.date===f.d)).toMatchObject({present:1,known:1,rate:100});expect(metric(await report('finance',{to:day(add(f.d,1))}),'Qarz')).toBe('75.01');expect((await report('grades')).tables[0].rows.some((r:any)=>r.name.includes('Final acceptance'))).toBe(true);
  const actions=(await db.auditEvent.findMany({select:{action:true}})).map((a:any)=>a.action);for(const action of ['STUDENT_CREATED','STUDENT_ENROLLED','JOURNAL_SAVED','FINANCE_POSTED'])expect(actions).toContain(action);await fin('/requests',{kind:'CANCEL_INVOICE',approveNow:true,data:{invoiceId:invoice.id}});const cancelled=await home();expect(cancelled.finance.overdue).toBe('0.00');expect(cancelled.finance.netCash).toBe(thisMonthCash);
 });
});

describe('director dashboard widgets: protected read projections',()=>{
 async function widgets(section:string,extra=''){const r=await fixture.a.send('/dashboard/widgets?section='+section+extra);expect(r.status,JSON.stringify(r.data)).toBe(200);expect(r.headers.get('cache-control')).toBe('no-store');return r.data}
 it('requires the director role on every tab and rejects forged selectors and stale sessions',async()=>{
  const f=fixture,n=new Agent();await n.prepare();
  for(const section of ['education','hr','finance','system']){const path='/dashboard/widgets?section='+section;expect((await n.send(path)).status).toBe(401);for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await who.send(path)).status).toBe(403)}
  for(const query of ['', '?section=unknown','?section=finance&months=0','?section=finance&months=7','?section=finance&months=1.5','?section=finance&months=1&months=6','?section=system&section=finance','?section=system&schoolId=foreign','?section=education&classId='+f.classes[0].id,'?section=system&actorId='+f.users.DIRECTOR.id])expect((await f.a.send('/dashboard/widgets'+query)).status).toBe(400);
  await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{securityVersion:{increment:1}}});expect((await f.a.send('/dashboard/widgets?section=finance')).status).toBe(401);
 });
 it('uses existing grading policy, marks unknown attendance, counts missing journals and never returns private notes',async()=>{
  let d=await widgets('education');expect(d.attendance).toHaveLength(2);expect(d.attendance.every((c:any)=>c.known===0)).toBe(true);expect(d.incomplete).toHaveLength(1);expect(d.classes).toEqual([]);
  await seedJournal();expect((await fixture.a.send('/journal/policies','POST',policy())).status).toBe(201);const before=await db.journalLesson.count();
  d=await widgets('education');expect(d.incomplete).toEqual([]);expect(d.attendance.find((c:any)=>c.code==='8A')).toMatchObject({known:1,unknown:1,present:1});expect(d.classes).toEqual([{code:'8A',average:80,count:1}]);expect(await db.journalLesson.count()).toBe(before);
  for(const secret of ['Private teacher note','Synthetic private comment','Synthetic private attendance note','passwordHash','totpEncrypted','birthDate'])expect(JSON.stringify(d)).not.toContain(secret);
 });
 it('shows weighted daily scores while quarter controls are missing and never changes the final calculation',async()=>{
  const f=fixture;
  const created=await f.a.send('/journal-workspace/policy','POST',{academicYearId:f.year.id,termId:f.term.id,minimumCount:5,currentWeight:40,controlWeight:35,finalWeight:25,passingScore:56,correctionDays:3,notifyParents:true,blockAbsent:true,types:[{code:'KN',name:'Synthetic daily',group:'CURRENT'},{code:'NI',name:'Synthetic control',group:'CONTROL'},{code:'CI',name:'Synthetic final',group:'FINAL'}],reason:'Synthetic weighted source verification'});
  expect(created.status,JSON.stringify(created.data)).toBe(201);
  const lesson=await seedJournal(),d=await open();
  const grid=await f.a.send('/journal/grid?'+query());expect(grid.status).toBe(200);
  expect(grid.data.averages.find((x:any)=>x.studentId===f.students[0].id)).toMatchObject({value:null,status:'INSUFFICIENT',components:{CURRENT:{average:80}}});
  expect((await widgets('education')).classes).toEqual([{code:'8A',average:80,count:1}]);
  const matrix=await studio('grades','matrix');expect(studioMetric(matrix,'average')).toBe(80);
  const card=await studio('grades','card',{studentId:f.students[0].id});expect(studioMetric(card,'average')).toBe(80);
  for(let i=0;i<4;i++){const a=await fixtures.journalAssessment.create({data:{schoolId:'school',lessonId:d.lesson.id,kind:'CURRENT',name:'Synthetic daily '+i}});await fixtures.journalMark.create({data:{schoolId:'school',lessonId:d.lesson.id,assessmentId:a.id,studentId:f.students[0].id,score:80,status:'SCORED',authorId:f.users.DIRECTOR.id}});}
  const ranking=await f.a.send('/dashboard/ranking');expect(ranking.status).toBe(200);expect(ranking.data.items[0]).toMatchObject({score:80,count:5});
  const raw=await report('grades');expect(raw.tables[0].rows[0]).toMatchObject({dailyAverage:80,average:null,final:null});
  expect(await db.journalLesson.count()).toBe(1);expect(lesson).toBeTruthy();
 });
 it('uses first-lesson attendance consistently before opening and after a second lesson is marked differently',async()=>{
  const f=fixture,initial=await widgets('education');expect(initial.attendance.find((c:any)=>c.id===f.classes[0].id)).toMatchObject({known:0,unknown:2,present:0});
  await seedJournal();
  const second=await fixtures.scheduleLesson.create({data:{schoolId:'school',termId:f.term.id,slotId:f.slots[1].id,planId:f.plan.id,teacherId:f.teacher.id,roomId:f.room.id,startDate:add(f.d,0),endDate:f.until,seriesId:randomUUID()}});
  const opened=await f.a.send('/journal/lessons/open','POST',{date:f.d,sourceId:second.id});expect(opened.status).toBe(201);
  await fixtures.journalParticipant.updateMany({where:{lessonId:opened.data.id},data:{attendance:'ABSENT'}});
  const data=await widgets('education'),home=await f.a.send('/dashboard/summary');
  const c=data.attendance.find((c:any)=>c.id===f.classes[0].id);expect(c).toMatchObject({known:1,unknown:1,present:1});expect(home.data.attendance.today).toMatchObject({known:c.known,unknown:c.unknown,present:c.present});
 });
 it('projects saved security alerts and masked session metadata without secret evidence or a write',async()=>{
  const f=fixture,session=await fixtures.session.findFirstOrThrow({where:{userId:f.users.DIRECTOR.id}});
  await fixtures.session.update({where:{id:session.id},data:{device:'Chrome · Windows',ipMasked:'192.0.*.*',ipHash:'private-network-hash'}});
  await fixtures.securityAlert.create({data:{schoolId:'school',key:randomUUID(),kind:'LOGIN',severity:'HIGH',summary:'Synthetic repeated login failures',evidence:{private:'Secret alert evidence'}}});
  await fixtures.securityAlert.create({data:{schoolId:'school',key:randomUUID(),kind:'LOGIN',severity:'HIGH',state:'RESOLVED',summary:'Closed synthetic alert',evidence:{}}});
  const before=await db.auditEvent.count(),data=await widgets('system');expect(data.alertTotal).toBe(1);expect(data.alerts).toHaveLength(1);expect(data.alerts[0].summary).toBe('Synthetic repeated login failures');
  expect(data.sessions.find((x:any)=>x.current)).toMatchObject({device:'Chrome · Windows',ipMasked:'192.0.*.*'});
  for(const secret of ['private-network-hash','Secret alert evidence','tokenHash','passwordHash','evidence'])expect(JSON.stringify(data)).not.toContain(secret);
  expect(await db.auditEvent.count()).toBe(before);
 });
 it('keeps exact money, top overdue balances and a bounded trend without inventing expenses or cash balances',async()=>{
  const f=fixture,send=async(path:string,body:any)=>{const r=await f.a.send('/finance'+path,'POST',{key:randomUUID(),reason:'Synthetic dashboard money',...body});expect(r.status,JSON.stringify(r.data)).toBe(201);return r.data};
  await send('/requests',{kind:'OPENING',approveNow:true,data:{studentId:f.students[0].id,debt:'100.01',advance:'0.00',date:f.d}});await tick(day(add(f.d,1))+'T10:00:00Z');
  const date=day(add(f.d,1));await send('/payments',{studentId:f.students[0].id,payerName:'Synthetic payer',amount:'25.03',date,method:'CASH',reference:'',note:'Private financial note',confirmed:true,allocations:[]});
  const d=await widgets('finance');expect(d.trend).toHaveLength(6);expect(d.trend.at(-1)).toMatchObject({net:'25.03',receipts:'25.03',refunds:'0.00'});expect(d.today).toEqual({net:'25.03',receipts:'25.03',count:1});expect(d.methods).toEqual([{method:'CASH',amount:'25.03'}]);expect(d.debtors[0]).toMatchObject({debt:'100.01',days:1});expect((await widgets('finance','&months=1')).trend).toHaveLength(1);
  expect(JSON.stringify(d)).not.toContain('Private financial note');expect(d.expenses).toEqual([]);expect(d.payroll).toEqual({status:null,total:'0.00',paid:'0.00',due:'0.00'});expect(d).not.toHaveProperty('cashBalance');expect((await f.a.send('/dashboard/summary')).data.finance.debt).toBe('100.01');
 });
 it('ranks latest teacher KPI revisions rather than a paginated subset and excludes voided/incomplete results',async()=>{
  const f=fixture,month=f.d.slice(0,7),p=await fixtures.kpiPolicy.create({data:{schoolId:'school',effectiveMonth:month,criteria:[],createdById:f.users.DIRECTOR.id}});
  for(let i=0;i<28;i++){const staff=await fixtures.staffProfile.create({data:{schoolId:'school',employeeNo:'DASH_'+i,firstName:'Dashboard_'+i,lastName:'Synthetic',kind:'TEACHER',position:'Teacher',startDate:f.start}});await fixtures.kpiResult.create({data:{schoolId:'school',staffId:staff.id,month,policyId:p.id,snapshot:{score:i+60,complete:true},createdById:f.users.DIRECTOR.id,reason:'Synthetic KPI'}});if(i===27)await fixtures.kpiResult.create({data:{schoolId:'school',staffId:staff.id,month,policyId:p.id,revision:2,snapshot:{score:20,complete:true},createdById:f.users.DIRECTOR.id,reason:'Synthetic corrected KPI'}})}
  for(const kind of ['voided','incomplete','non-teacher']){const staff=await fixtures.staffProfile.create({data:{schoolId:'school',employeeNo:'DASH_'+kind.toUpperCase(),firstName:'Excluded '+kind,lastName:'Synthetic',kind:kind==='non-teacher'?'STAFF':'TEACHER',position:'Teacher',startDate:f.start}});await fixtures.kpiResult.create({data:{schoolId:'school',staffId:staff.id,month,policyId:p.id,status:kind==='voided'?'VOIDED':'DRAFT',snapshot:{score:99,complete:kind!=='incomplete'},createdById:f.users.DIRECTOR.id,reason:'Synthetic excluded KPI'}})}
  const d=await widgets('hr');expect(d.total).toBe(28);expect(d.highest[0].score).toBe(86);expect(d.lowest[0].score).toBe(20);expect(d.highest).toHaveLength(5);expect(d.lowest).toHaveLength(5);expect(d.highest.every((x:any)=>Object.keys(x).sort().join(',')==='name,score,status')).toBe(true);
 });
 it('projects communications and valid sessions without secrets, device guesses or implicit inbox writes',async()=>{
  const f=fixture,c=await fixtures.communication.create({data:{schoolId:'school',requestKey:randomUUID(),kind:'ANNOUNCEMENT',channel:'PLATFORM',title:'Synthetic dashboard announcement',body:'Private message body',audience:{type:'STAFF',ids:[]},status:'PUBLISHED',publishAt:new Date(Date.now()-60000),expiresAt:new Date(Date.now()+60000),createdById:f.users.DIRECTOR.id}});
  await fixtures.communicationRecipient.create({data:{schoolId:'school',communicationId:c.id,recipientKey:'USER:'+f.users.DIRECTOR.id,profileKind:'USER',profileId:f.users.DIRECTOR.id,userId:f.users.DIRECTOR.id,studentIds:[],phoneEncrypted:'Private encrypted phone',phoneHash:'f'.repeat(64)}});
  const d=await widgets('system');expect(d.announcements[0]).toMatchObject({title:c.title,read:0,recipients:1});expect(d.unread).toBe(1);expect(d.sessionTotal).toBe(6);expect(d.sessions).toHaveLength(4);expect(d.terms[0].id).toBe(f.term.id);expect(await db.communicationRecipient.count({where:{readAt:{not:null}}})).toBe(0);
  for(const field of ['tokenHash','passwordHash','phoneEncrypted','Private message body','Private encrypted phone','tokenHash','ipHash','ipAddress'])expect(JSON.stringify(d)).not.toContain(field);
  await tick(new Date(Date.now()+120000).toISOString());expect((await widgets('system')).unread).toBe(0);
 });
});

describe('director final dashboard: ranking, points and ongoing lessons',()=>{
 async function ranking(q=''){const r=await fixture.a.send('/dashboard/ranking'+q);expect(r.status,JSON.stringify(r.data)).toBe(200);expect(r.headers.get('cache-control')).toBe('no-store');return r.data}
 async function fiveMarks(){const f=fixture;await seedJournal();const d=await open();for(let i=0;i<4;i++){const a=await fixtures.journalAssessment.create({data:{schoolId:'school',lessonId:d.lesson.id,kind:'CONTROL',name:'Synthetic work '+i,createdAt:new Date(Date.now()+i+1)}});await fixtures.journalMark.create({data:{schoolId:'school',lessonId:d.lesson.id,assessmentId:a.id,studentId:f.students[0].id,score:90,status:'SCORED',authorId:f.users.TEACHER.id,comment:'Never disclose private comment'}})}return d}
 it('denies every non-director and stale session, rejects forged filters and scopes terms to the active school/year',async()=>{
  const f=fixture,n=new Agent();await n.prepare();for(const path of ['/dashboard/ranking','/dashboard/points?period=TERM']){expect((await n.send(path)).status).toBe(401);for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await who.send(path)).status).toBe(403)}
  for(const q of ['?grade=0','?grade=12','?grade=1.5','?grade=8&grade=9','?termId=invalid','?schoolId=foreign','?actorId='+f.users.DIRECTOR.id,'?date='+f.d])expect((await f.a.send('/dashboard/ranking'+q)).status).toBe(400);
  for(const q of ['', '?period=YEAR','?period=TERM&period=MONTH','?period=TERM&schoolId=foreign'])expect((await f.a.send('/dashboard/points'+q)).status).toBe(400);
  expect((await f.a.send('/dashboard/ranking?termId='+randomUUID())).status).toBe(404);
  const other=await fixtures.academicYear.create({data:{schoolId:'school',name:'Synthetic other year',startDate:add(f.d,40),endDate:add(f.d,70),status:'DRAFT'}}),t=await fixtures.term.create({data:{schoolId:'school',academicYearId:other.id,name:'Private other quarter',order:1,startDate:add(f.d,40),endDate:add(f.d,70),status:'PLANNED'}});expect((await f.a.send('/dashboard/ranking?termId='+t.id)).status).toBe(404);
  await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{securityVersion:{increment:1}}});for(const path of ['/dashboard/ranking','/dashboard/points?period=TERM'])expect((await f.a.send(path)).status).toBe(401);
 });
 it('counts effective works, respects policy and quarter/parallel filters, and sends only the minimal pupil projection',async()=>{
  const f=fixture;await fiveMarks();expect((await ranking()).items).toEqual([]);expect((await f.a.send('/journal/policies','POST',policy())).status).toBe(201);
  const d=await ranking();expect(d.items).toHaveLength(1);expect(d.items[0]).toMatchObject({rank:1,studentNo:f.students[0].studentNo,score:88,count:5,grade:8,attendance:100,penalty:0});expect(d.terms).toEqual([{id:f.term.id,name:f.term.name}]);expect((await ranking('?grade=7')).items).toEqual([]);
  const allowed=['rank','studentNo','name','classCode','grade','score','count','attendance','penalty'];expect(Object.keys(d.items[0]).sort()).toEqual(allowed.sort());for(const secret of ['Never disclose private comment','Private teacher note','Synthetic private attendance note','passwordHash','birthDate','studentId','subjectId'])expect(JSON.stringify(d)).not.toContain(secret);
  const before=await fixtures.journalMark.count();await ranking('?termId='+f.term.id+'&grade=8');expect(await fixtures.journalMark.count()).toBe(before);
 });
 it('does not inflate the minimum with retakes, ignores pending/voided/cancelled marks and preserves frozen averages',async()=>{
  const f=fixture,d=await fiveMarks();expect((await f.a.send('/journal/policies','POST',policy())).status).toBe(201);
  const works=await fixtures.journalAssessment.findMany({where:{lessonId:d.lesson.id},orderBy:{createdAt:'asc'}});const retake=await fixtures.journalAssessment.create({data:{schoolId:'school',lessonId:d.lesson.id,kind:'CONTROL',name:'Synthetic retake',rootId:works[0].id,createdAt:new Date(Date.now()+1000)}});await fixtures.journalMark.create({data:{schoolId:'school',lessonId:d.lesson.id,assessmentId:retake.id,studentId:f.students[0].id,score:100,status:'SCORED',authorId:f.users.TEACHER.id}});
  expect((await ranking()).items[0]).toMatchObject({count:5,score:92});await fixtures.journalMark.updateMany({where:{assessmentId:works[1].id},data:{score:null,status:'PENDING'}});expect((await ranking()).items).toEqual([]);
  await fixtures.journalMark.updateMany({where:{assessmentId:works[1].id},data:{status:'VOIDED'}});expect((await ranking()).items).toEqual([]);
  await fixtures.journalTermState.create({data:{schoolId:'school',termId:f.term.id,closedAt:new Date(),results:[{studentId:f.students[0].id,subjectId:f.subject.id,average:87.3,value:87,count:5,status:'READY'}]}});expect((await ranking()).items[0]).toMatchObject({count:5,score:87.3});
  await fixtures.journalTermState.deleteMany();await fixtures.journalLesson.update({where:{id:d.lesson.id},data:{cancelled:true}});expect((await ranking()).items).toEqual([]);
 });
 it('averages valid points over the whole enrolled class and applies week/month/quarter dates without private notes',async()=>{
  const f=fixture;await seedJournal();const d=await open(),criteria=await Promise.all(['PENALTY','REWARD'].map(kind=>fixtures.studentPointCriterion.create({data:{schoolId:'school',kind,name:'Synthetic '+kind,points:6}})));
  for(const [i,points] of [6,10,100].entries())await fixtures.studentPoint.create({data:{schoolId:'school',requestKey:randomUUID(),lessonId:d.lesson.id,studentId:f.students[0].id,criterionId:criteria[i===1?1:0].id,kind:i===1?'REWARD':'PENALTY',criterionName:'Synthetic criterion',points,createdById:f.users.TEACHER.id,note:'Private point note',...(i===2?{voidedAt:new Date(),voidReason:'Synthetic cancellation'}:{})}});
  for(const period of ['WEEK','MONTH','TERM']){const r=await f.a.send('/dashboard/points?period='+period);expect(r.status,JSON.stringify(r.data)).toBe(200);expect(r.data.items).toEqual([{code:'8A',students:2,penalty:3,reward:5}]);expect(r.data.to).toBe(f.d);expect(r.headers.get('cache-control')).toBe('no-store');expect(JSON.stringify(r.data)).not.toContain('Private point note')}
  await tick(day(add(f.d,8))+'T10:00:00Z');expect((await f.a.send('/dashboard/points?period=WEEK')).data.items).toEqual([]);expect((await f.a.send('/dashboard/points?period=TERM')).data.items).toHaveLength(1);
  await fixtures.journalLesson.update({where:{id:d.lesson.id},data:{cancelled:true}});expect((await f.a.send('/dashboard/points?period=TERM')).data.items).toEqual([]);
 });
 it('selects ongoing lessons before pagination and respects inclusive starts, exclusive ends and cancelled snapshots',async()=>{
  const f=fixture;await tick(f.d+'T03:29:00Z');expect((await f.a.send('/dashboard/summary')).data.ongoing).toEqual({total:0,items:[]});await tick(f.d+'T03:30:00Z');let r=await f.a.send('/dashboard/summary');expect(r.status).toBe(200);expect(r.data.ongoing.total).toBe(1);expect(r.data.ongoing.items[0].seriesId).toBe(f.source.seriesId);
  await tick(f.d+'T04:15:00Z');expect((await f.a.send('/dashboard/summary')).data.ongoing.total).toBe(0);await tick(f.d+'T03:45:00Z');const d=await open();await fixtures.journalLesson.update({where:{id:d.lesson.id},data:{cancelled:true}});expect((await f.a.send('/dashboard/summary')).data.ongoing.total).toBe(0);
 });
});

describe('home audit: ten entries, safe projection and school boundaries',()=>{
 const record=async(action:string,extra:Record<string,unknown>={},user=fixture.users.DIRECTOR)=>fixtures.$transaction((tx:any)=>require('../apps/api/dist/audit').audit(tx,{actorId:user.id,actorName:user.name,actorRole:user.role,action,entityId:'synthetic-object',after:extra}));
 it('requires a director, denies stale sessions and rejects unbounded or forged selectors',async()=>{
  const f=fixture,n=new Agent();await n.prepare();expect((await n.send('/audit/recent')).status).toBe(401);for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await who.send('/audit/recent')).status).toBe(403);
  for(const q of ['limit=50','cursor='+randomUUID(),'schoolId=foreign','actorId=invalid','action=BAD%27SQL','action=LOGIN&action=LOGOUT','from=2026-02-30','from=2026-10-21&to=2026-10-01','q='+('x'.repeat(101)),'q=one&q=two'])expect((await f.a.send('/audit/recent?'+q)).status).toBe(400);
  await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{securityVersion:{increment:1}}});expect((await f.a.send('/audit/recent')).status).toBe(401);
 });
 it('returns the latest ten by immutable sequence and filters the whole history rather than only those ten',async()=>{
  const f=fixture,ids=[];for(let i=0;i<14;i++)ids.push((await record('SCHOOL_UPDATED',{name:i===0?'Unique historical marker':'Synthetic school '+i,privateNote:'Private note'},i%2?f.users.TEACHER:f.users.DIRECTOR)).id);
  const before=await fixtures.auditEvent.count(),r=await f.a.send('/audit/recent');expect(r.status,JSON.stringify(r.data)).toBe(200);expect(r.headers.get('cache-control')).toBe('no-store');expect(r.data.items.map((e:any)=>e.id)).toEqual(ids.slice(-10).reverse());expect(r.data.items.some((e:any)=>e.actorRole==='TEACHER')).toBe(true);
  const search=await f.a.send('/audit/recent?q=Unique%20historical');expect(search.data.items.map((e:any)=>e.id)).toEqual([ids[0]]);expect((await f.a.send('/audit/recent?actorId='+f.users.TEACHER.id+'&action=SCHOOL_UPDATED')).data.items).toHaveLength(7);
  expect(Object.keys(r.data.items[0]).sort()).toEqual(['id','actorName','actorRole','action','createdAt','object','summary','category'].sort());expect(JSON.stringify(r.data)).not.toContain('Private note');expect(await fixtures.auditEvent.count()).toBe(before);
 });
 it('uses inclusive Tashkent dates and literal search characters, without widening SQL patterns',async()=>{
  const f=fixture;await tick(f.d+'T18:59:59Z');const before=await record('SCHOOL_UPDATED',{name:'Literal %_ marker'});await tick(f.d+'T19:00:00Z');await record('SCHOOL_UPDATED',{name:'Next local day'});
  const r=await f.a.send('/audit/recent?from='+f.d+'&to='+f.d+'&action=SCHOOL_UPDATED');expect(r.status).toBe(200);expect(r.data.items.map((e:any)=>e.id)).toEqual([before.id]);expect((await f.a.send('/audit/recent?q=%25_')).data.items.map((e:any)=>e.id)).toEqual([before.id]);expect((await f.a.send('/audit/recent?q='+encodeURIComponent("' OR 1=1 --"))).data.items).toEqual([]);
 });
 it('keeps foreign actors, event IDs and cursors out of both preview and full audit history',async()=>{
  const f=fixture;await record('SCHOOL_UPDATED',{name:'Primary school marker'});await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{await fixtures.school.create({data:{id:'foreign'}});const u=await fixtures.user.create({data:{schoolId:'foreign',name:'Private foreign actor',login:'foreign_audit_director',role:'ACCOUNTANT',passwordHash:f.users.DIRECTOR.passwordHash}}),event=await record('SCHOOL_UPDATED',{name:'Private foreign object'},u);
   await fixtures.$transaction((tx:any)=>require('../apps/api/dist/audit').audit(tx,{actorId:null,actorName:'Anonymous primary marker',actorRole:'ANONYMOUS',action:'LOGIN_DENIED',entityId:'login'}));
   for(const path of ['/audit','/audit/recent','/audit/actors']){const a=await f.a.send(path);expect(a.status).toBe(200);expect(JSON.stringify(a.data)).not.toContain('Private foreign');}
   expect((await f.a.send('/audit/recent?actorId='+u.id)).data.items).toEqual([]);expect((await f.a.send('/audit?cursor='+event.id)).status).toBe(404);
   // Rebuild the fixture with the only active director in the other school.
   // This lets both directions run through the real HTTP guard.
   await migration.query('TRUNCATE "School" CASCADE');
   await fixtures.school.createMany({data:[{id:'school'},{id:'foreign'}]});
   const primary=await fixtures.user.create({data:{schoolId:'school',name:'Primary school marker',login:'primary_audit_actor',role:'TEACHER',passwordHash:f.users.DIRECTOR.passwordHash}});
   await record('SCHOOL_UPDATED',{name:'Primary school marker'},primary);
   const replacement=await fixtures.user.create({data:{schoolId:'foreign',name:'Synthetic replacement director',login:'foreign_replacement_director',role:'DIRECTOR',passwordHash:f.users.DIRECTOR.passwordHash}});
   const foreignEvent=await record('SCHOOL_UPDATED',{name:'Foreign school positive marker'},replacement);
   const foreign=await agent(replacement.id);
   for(const path of ['/audit','/audit/recent','/audit/actors']){
    const b=await foreign.send(path);expect(b.status).toBe(200);
    expect(JSON.stringify(b.data)).not.toContain('Primary school marker');
    expect(JSON.stringify(b.data)).not.toContain('Anonymous primary marker');
    expect(b.data.items).toEqual(expect.arrayContaining([expect.objectContaining({id:path==='/audit/actors'?replacement.id:foreignEvent.id})]));
   }
  }finally{await migration.query('TRUNCATE "School" CASCADE;ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK(id=\'school\')')}
 });
 it('resolves real journal context and returns a compact score transition without teacher/pupil notes',async()=>{
  const f=fixture,d=await seedJournal(),r=await f.a.send('/audit/recent?action=JOURNAL_SAVED');expect(r.status).toBe(200);expect(r.data.items[0]).toMatchObject({object:'8A · '+f.subject.name,summary:'— → 80 · 1 ta davomat yozuvi · Dars mavzusi yangilandi',category:'Baho'});for(const secret of ['Private teacher note','Synthetic private attendance note','Synthetic private comment','studentId','passwordHash'])expect(JSON.stringify(r.data)).not.toContain(secret);
 });
});

describe('school settings: protected catalog, calendar and brand',()=>{
 it('denies every settings entry point to anonymous and other roles and rejects overposting and missing CSRF',async()=>{
  const f=fixture,n=new Agent();await n.prepare();for(const path of ['/school/brand','/settings/subjects','/settings/rooms','/settings/years/'+f.year.id+'/terms']){expect((await n.send(path)).status).toBe(401);for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await who.send(path)).status).toBe(403)}
  for(const body of [{name:'Ona tili',state:'ACTIVE',code:'forged'},{name:'Ona tili',state:'ACTIVE',schoolId:'foreign'}])expect((await f.a.send('/settings/subjects','POST',body)).status).toBe(400);
  expect((await f.a.send('/settings/subjects','POST',{name:'Ona tili',state:'ACTIVE'},{'x-csrf-token':''})).status).toBe(403);
  expect((await f.a.send('/settings/subjects?limit=1001')).status).toBe(400);expect((await f.a.send('/settings/subjects?cursor='+randomUUID())).status).toBe(404);
 });
 it('assigns collision-safe immutable subject codes, preserves legacy identities and rejects stale writes',async()=>{
  const f=fixture;const [a,b]=await Promise.all([f.a.send('/settings/subjects','POST',{name:'Ona tili',state:'ACTIVE'}),f.a.send('/settings/subjects','POST',{name:'Ona tilidan',state:'PLANNED'})]);expect(a.status,JSON.stringify(a.data)).toBe(201);expect(b.status,JSON.stringify(b.data)).toBe(201);expect(new Set([a.data.code,b.data.code])).toEqual(new Set(['ona_til','ona_til2']));expect(b.data.active).toBe(false);expect((await f.a.send('/settings/code-preview','POST',{name:'Ona tilini',kind:'subjects'})).data.code).toBe('ona_til3');
  const changed=await f.a.send('/settings/subjects/'+a.data.id,'PATCH',{name:'Yangi nom',state:'ACTIVE',version:0});expect(changed.status).toBe(200);expect(changed.data.code).toBe(a.data.code);
  expect((await f.a.send('/settings/subjects/'+a.data.id,'PATCH',{name:'Stale',state:'ACTIVE',version:0})).status).toBe(409);
  expect((await f.a.send('/academic/subjects/'+a.data.id,'PATCH',{name:'Attack',code:'OTHER',active:true,version:1})).status).toBe(409);
  await expect(db.subject.update({where:{id:a.data.id},data:{code:'changed'}})).rejects.toThrow();expect((await db.subject.findUnique({where:{id:f.subject.id}})).code).toBe('J_MATH');
  expect((await f.a.send('/settings/subjects?state=PLANNED&q=tilidan')).data.items.map((x:any)=>x.id)).toEqual([b.data.id]);
 });
 it('rolls catalog creation back when its audit fails and rechecks revoked sessions',async()=>{
  const f=fixture;await migration.query('CREATE FUNCTION settings_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION \'synthetic audit failure\'; END $$; CREATE TRIGGER settings_fail BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION settings_fail_audit()');
  try{expect((await f.a.send('/settings/subjects','POST',{name:'Synthetic rollback',state:'ACTIVE'})).status).toBe(500);expect(await db.subject.count({where:{name:'Synthetic rollback'}})).toBe(0)}finally{await migration.query('DROP TRIGGER settings_fail ON "AuditEvent"; DROP FUNCTION settings_fail_audit()')}
  const r=await agent(f.users.DIRECTOR.id);await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{securityVersion:{increment:1}}});expect((await r.send('/settings/rooms','POST',{name:'101-xona',capacity:24,type:'GENERAL',state:'ACTIVE'})).status).toBe(401);
 });
 it('creates typed rooms with generated codes and atomically binds current-year classes without changing history',async()=>{
  const f=fixture;const result=await f.a.send('/settings/rooms','POST',{name:'7-D sinf xonasi',capacity:30,type:'COMPUTER',state:'ACTIVE',classId:f.classes[1].id,classVersion:0});expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.data.code).toBe('room7d');expect((await db.schoolClass.findUnique({where:{id:f.classes[1].id}})).mainRoomId).toBe(result.data.id);
  const list=await f.a.send('/settings/rooms?type=COMPUTER');expect(list.data.items[0].classes).toEqual([{id:f.classes[1].id,code:'8B',version:1,mainRoomId:result.data.id}]);
  expect((await f.a.send('/settings/rooms/'+result.data.id,'PATCH',{name:result.data.name,capacity:29,type:'COMPUTER',state:'ACTIVE',version:0})).status).toBe(409);
  const repaired=await f.a.send('/settings/rooms/'+result.data.id,'PATCH',{name:result.data.name,capacity:30,type:'COMPUTER',state:'REPAIR',classId:null,version:0});expect(repaired.status,JSON.stringify(repaired.data)).toBe(200);expect(repaired.data.active).toBe(false);expect((await db.schoolClass.findUnique({where:{id:f.classes[1].id}})).mainRoomId).toBeNull();
  expect((await f.a.send('/academic/classes','POST',{academicYearId:f.year.id,code:'9C',label:'C',grade:9,capacity:20,shift:'MORNING',mainRoomId:result.data.id})).status).toBe(400);
 });
 it('rejects invalid, foreign and stale class assignments without leaving a partially created room',async()=>{
  const f=fixture;for(const [id,version]of [[randomUUID(),0],[f.classes[0].id,99]]){const r=await f.a.send('/settings/rooms','POST',{name:'Synthetic atomic room',capacity:30,type:'GENERAL',state:'ACTIVE',classId:id,classVersion:version});expect([404,409]).toContain(r.status);expect(await db.room.count({where:{name:'Synthetic atomic room'}})).toBe(0)}
  const r=await f.a.send('/settings/rooms','POST',{name:'Small room',capacity:5,type:'GENERAL',state:'ACTIVE',classId:f.classes[0].id,classVersion:0});expect(r.status).toBe(409);expect(await db.room.count({where:{name:'Small room'}})).toBe(0);
 });
 it('enforces year ranges and one active year without silently archiving existing live data',async()=>{
  const f=fixture,b={name:'Future year',startDate:day(add(f.d,60)),endDate:day(add(f.d,360)),status:'DRAFT'};expect((await f.a.send('/settings/years','POST',{...b,startDate:f.d})).status).toBe(409);expect((await f.a.send('/settings/years','POST',{...b,endDate:b.startDate})).status).toBe(400);expect((await f.a.send('/settings/years','POST',{...b,status:'ACTIVE'})).status).toBe(409);expect((await db.academicYear.findUnique({where:{id:f.year.id}})).status).toBe('ACTIVE');expect((await f.a.send('/settings/years','POST',b)).status).toBe(201);
 });
 it('calculates current calendar terms while retaining journal cutoff, closure and expired reopening controls',async()=>{
  const f=fixture;await fixtures.term.update({where:{id:f.term.id},data:{autoCalendar:true,status:'PLANNED'}});
  const terms=await f.a.send('/settings/years/'+f.year.id+'/terms');expect(terms.data.items[0]).toMatchObject({autoCalendar:true,phase:'CURRENT',status:'PLANNED'});
  expect((await f.a.send('/dashboard/readiness')).data.term.id).toBe(f.term.id);expect((await f.teacherAgent.send('/journal/catalog')).data.terms[0].status).toBe('OPEN');
  const d=await open();await tick(day(add(f.d,3))+'T19:00:00Z');await f.teacherAgent.prepare();expect((await f.teacherAgent.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(d))).status).toBe(409);
  await tick(day(add(f.d,30))+'T10:00:00Z');let review=await f.a.send('/journal/review?termId='+f.term.id);expect(review.data.term.status).toBe('CLOSED');
  expect((await f.assistant.send('/settings/terms/'+f.term.id+'/reopen','POST',{action:'REOPEN',version:0,reason:'Synthetic reopen',expiresAt:new Date(Date.now()+3600000).toISOString()})).status).toBe(403);
  expect((await f.a.send('/settings/terms/'+f.term.id+'/reopen','POST',{action:'REOPEN',version:0,reason:'Synthetic reopen'})).status).toBe(400);
  const reopened=await f.a.send('/settings/terms/'+f.term.id+'/reopen','POST',{action:'REOPEN',version:0,reason:'Synthetic reopen',expiresAt:new Date(Date.now()+3600000).toISOString()});expect(reopened.status,JSON.stringify(reopened.data)).toBe(201);
  review=await f.a.send('/journal/review?termId='+f.term.id);expect(review.data.term.status).toBe('OPEN');await tick(day(add(f.d,30))+'T12:00:00Z');review=await f.a.send('/journal/review?termId='+f.term.id);expect(review.data.term.status).toBe('CLOSED');
  expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',{...saveBody(d),reason:'Synthetic correction'})).status).toBe(409);
 });
 it('creates planned calendar terms, rejects overlaps and preserves existing journal dates',async()=>{
  const f=fixture,y=await f.a.send('/settings/years','POST',{name:'Next year',startDate:day(add(f.d,50)),endDate:day(add(f.d,350)),status:'DRAFT'}),body={name:'1-chorak',order:1,startDate:day(add(f.d,50)),endDate:day(add(f.d,110))};expect(y.status).toBe(201);
  const t=await f.a.send('/settings/years/'+y.data.id+'/terms','POST',body);expect(t.status,JSON.stringify(t.data)).toBe(201);expect(t.data.autoCalendar).toBe(true);expect((await f.a.send('/settings/terms/'+f.term.id+'/finalize-empty','POST',{version:0,reason:'Synthetic empty close'})).status).toBe(409);const emptyClose=await f.a.send('/settings/terms/'+t.data.id+'/finalize-empty','POST',{version:0,reason:'Synthetic empty close'});expect(emptyClose.status,JSON.stringify(emptyClose.data)).toBe(201);expect((await db.journalTermState.findUnique({where:{termId:t.data.id}})).closedAt).not.toBeNull();expect((await f.a.send('/settings/years/'+y.data.id+'/terms')).data.items[0].phase).toBe('PLANNED');expect((await f.a.send('/settings/years/'+y.data.id+'/terms','POST',{...body,order:2})).status).toBe(409);
  await open();expect((await f.a.send('/settings/terms/'+f.term.id,'PATCH',{name:f.term.name,order:1,startDate:f.d,endDate:day(f.end),version:0})).status).toBe(409);
 });
 async function unusedCalendar(){
  const f=fixture,y=await f.a.send('/settings/years','POST',{name:'Synthetic unused year',startDate:day(add(f.d,60)),endDate:day(add(f.d,360)),status:'DRAFT'});expect(y.status).toBe(201);
  const t=await f.a.send('/settings/years/'+y.data.id+'/terms','POST',{name:'1-chorak',order:1,startDate:day(add(f.d,60)),endDate:day(add(f.d,110))});expect(t.status).toBe(201);return {year:y.data,term:t.data};
 }
 const deleteBody=(row:any)=>({version:row.version,confirmation:row.name,reason:'Synthetic unused correction'});
 it('denies calendar deletion to anonymous and every other role, missing CSRF and forged fields',async()=>{
  const f=fixture,{year,term}=await unusedCalendar(),anon=new Agent();await anon.prepare();
  for(const [kind,row]of [['years',year],['terms',term]]as const){const path='/settings/'+kind+'/'+row.id,body=deleteBody(row);expect((await anon.send(path,'DELETE',body)).status).toBe(401);for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await who.send(path,'DELETE',body)).status).toBe(403);expect((await f.a.send(path,'DELETE',body,{'x-csrf-token':''})).status).toBe(403);expect((await f.a.send(path,'DELETE',{...body,schoolId:'forged'})).status).toBe(400);expect((await f.a.send(path,'DELETE',{...body,confirmation:'wrong'})).status).toBe(400);expect((await f.a.send(path,'DELETE',{...body,version:99})).status).toBe(409);expect((await f.a.send(path,'DELETE',{...body,reason:' '})).status).toBe(400);expect((await f.a.send('/settings/'+kind+'/'+randomUUID(),'DELETE',body)).status).toBe(404)}
  expect(await db.term.count({where:{id:term.id}})).toBe(1);expect(await db.academicYear.count({where:{id:year.id}})).toBe(1);
 });
 it('deletes only unused calendar records once and keeps their actor, reason and snapshot in audit',async()=>{
  const f=fixture,{year,term}=await unusedCalendar();expect((await f.a.send('/settings/years/'+year.id,'DELETE',deleteBody(year))).status).toBe(409);
  const double=await Promise.all([f.a.send('/settings/terms/'+term.id,'DELETE',deleteBody(term)),f.a.send('/settings/terms/'+term.id,'DELETE',deleteBody(term))]);expect(double.map(r=>r.status).sort()).toEqual([200,404]);expect((await f.a.send('/settings/years/'+year.id,'DELETE',deleteBody(year))).status).toBe(200);
  expect(await db.term.count({where:{id:term.id}})).toBe(0);expect(await db.academicYear.count({where:{id:year.id}})).toBe(0);
  for(const [action,row]of [['TERM_DELETED',term],['ACADEMIC_YEAR_DELETED',year]]as const){const events=await db.auditEvent.findMany({where:{actorId:f.users.DIRECTOR.id,action,entityId:row.id}});expect(events).toHaveLength(1);expect(events[0]).toMatchObject({actorName:f.users.DIRECTOR.name,actorRole:'DIRECTOR',reason:'Synthetic unused correction',before:{id:row.id,name:row.name}})}
  await expect(db.$executeRawUnsafe('DELETE FROM "AcademicYear"')).rejects.toThrow();await expect(db.$executeRawUnsafe('DELETE FROM "Term"')).rejects.toThrow();
 });
 it('preserves lessons, journal and finalized calendar history and rolls failed deletion audit back',async()=>{
  const f=fixture;await open();for(const [kind,row]of [['years',f.year],['terms',f.term]]as const)expect((await f.a.send('/settings/'+kind+'/'+row.id,'DELETE',deleteBody(row))).status).toBe(409);expect(await db.scheduleLesson.count({where:{id:f.source.id}})).toBe(1);expect(await db.journalLesson.count({where:{termId:f.term.id}})).toBe(1);
  const {year,term}=await unusedCalendar();await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT synthetic_calendar_audit CHECK (action NOT IN ('TERM_DELETED','ACADEMIC_YEAR_DELETED')) NOT VALID`);
  try{expect((await f.a.send('/settings/terms/'+term.id,'DELETE',deleteBody(term))).status).toBe(500);expect(await db.term.count({where:{id:term.id}})).toBe(1)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT synthetic_calendar_audit')}
  expect((await f.a.send('/settings/terms/'+term.id+'/finalize-empty','POST',{version:0,reason:'Synthetic history close'})).status).toBe(201);expect((await f.a.send('/settings/terms/'+term.id,'DELETE',deleteBody({...term,version:1}))).status).toBe(409);expect((await db.journalTermState.findUnique({where:{termId:term.id}})).closedAt).not.toBeNull();
  const closed=await fixtures.academicYear.create({data:{name:'Synthetic finalized empty year',startDate:add(f.d,400),endDate:add(f.d,500),status:'CLOSED'}});expect((await f.a.send('/settings/years/'+closed.id,'DELETE',deleteBody(closed))).status).toBe(409);expect((await db.$queryRaw`SELECT public.settings_delete_calendar('years',${closed.id}::uuid,'school',0) AS deleted`)[0].deleted).toBe(-1);expect(await db.academicYear.count({where:{id:closed.id}})).toBe(1);
 });
 it('rejects deletion of another school calendar without exposing its name or changing it',async()=>{
  const f=fixture,sid='synthetic-calendar-foreign',yid=randomUUID(),tid=randomUUID();await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{
   await fixtures.school.create({data:{id:sid}});await fixtures.academicYear.create({data:{id:yid,schoolId:sid,name:'Synthetic private year',startDate:add(f.d,60),endDate:add(f.d,360)}});await fixtures.term.create({data:{id:tid,schoolId:sid,academicYearId:yid,name:'Synthetic private term',order:1,startDate:add(f.d,60),endDate:add(f.d,100)}});
   for(const [kind,id]of [['years',yid],['terms',tid]]){const r=await f.a.send('/settings/'+kind+'/'+id,'DELETE',{version:0,confirmation:'anything',reason:'Synthetic rejection'});expect(r.status).toBe(404);expect(JSON.stringify(r.data)).not.toContain('Synthetic private')}
   expect(await db.term.count({where:{id:tid}})).toBe(1);expect(await db.academicYear.count({where:{id:yid}})).toBe(1);
  }finally{for(const table of ['Term','AcademicYear'])await migration.query('DELETE FROM "'+table+'" WHERE "schoolId"=$1',[sid]);await migration.query('DELETE FROM "School" WHERE id=$1',[sid]);await migration.query(`ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK (id='school')`)}
 });
 it('keeps a concurrent child creation and year deletion consistent without dangling records',async()=>{
  const f=fixture,year=await f.a.send('/settings/years','POST',{name:'Synthetic race year',startDate:day(add(f.d,60)),endDate:day(add(f.d,360)),status:'DRAFT'});expect(year.status).toBe(201);
  const [child,removed]=await Promise.all([f.a.send('/settings/years/'+year.data.id+'/terms','POST',{name:'1-chorak',order:1,startDate:day(add(f.d,60)),endDate:day(add(f.d,110))}),f.a.send('/settings/years/'+year.data.id,'DELETE',deleteBody(year.data))]);expect([[201,409],[404,200]]).toContainEqual([child.status,removed.status]);const remains=await db.academicYear.count({where:{id:year.data.id}});expect(await db.term.count({where:{academicYearId:year.data.id}})).toBe(remains);expect(await db.auditEvent.count({where:{action:'ACADEMIC_YEAR_DELETED',entityId:year.data.id}})).toBe(remains?0:1);
 });
 it('stores independent brand, menu, button and logo colors with validation, stale-write protection and audit metadata',async()=>{
  const f=fixture,fields={name:'Synthetic palette',shortName:'Synthetic',slogan:'',color:'#324e91',menuTheme:'DARK',menuBackground:'#14213D',menuActiveColor:'#FCA311',buttonColor:'#B91C1C',logoBackground:'#FFFFFF',version:'0'};
  expect((await f.a.send('/school/brand')).data).toMatchObject({menuBackground:'#14213d',menuActiveColor:'#fca311'});
  for(const key of ['menuBackground','menuActiveColor','buttonColor','logoBackground'])expect((await multipart(f.a,'/school/brand','PATCH',{...fields,[key]:'url(https://example.invalid)'})).status).toBe(400);
  const anon=new Agent();await anon.prepare();expect((await multipart(anon,'/school/brand','PATCH',fields)).status).toBe(401);
  for(const who of [f.teacherAgent,f.assistant,f.parent,f.student,f.accountant])expect((await multipart(who,'/school/brand','PATCH',fields)).status).toBe(403);
  expect((await multipart(f.a,'/school/brand','PATCH',{...fields,schoolId:'foreign'})).status).toBe(400);
  const csrf=f.a.csrf;f.a.csrf='';try{expect((await multipart(f.a,'/school/brand','PATCH',fields)).status).toBe(403)}finally{f.a.csrf=csrf}
  const saved=await multipart(f.a,'/school/brand','PATCH',fields);expect(saved.status,JSON.stringify(saved.data)).toBe(200);expect(saved.data).toMatchObject({color:'#324e91',menuBackground:'#14213d',menuActiveColor:'#fca311',buttonColor:'#b91c1c',logoBackground:'#ffffff'});
  const changed=await multipart(f.a,'/school/brand','PATCH',{...fields,color:'#0f766e',version:'1'});expect(changed.status).toBe(200);expect(changed.data).toMatchObject({color:'#0f766e',menuBackground:'#14213d',menuActiveColor:'#fca311',buttonColor:'#b91c1c',logoBackground:'#ffffff'});expect((await multipart(f.a,'/school/brand','PATCH',fields)).status).toBe(409);
  const {buttonColor:unusedButton,logoBackground:unusedLogo,...legacyFields}=fields;const legacy=await multipart(f.a,'/school/brand','PATCH',{...legacyFields,color:'#7c3aed',version:'2'});expect(legacy.status).toBe(200);expect(legacy.data).toMatchObject({buttonColor:'#b91c1c',logoBackground:'#ffffff'});
  const favicon=await new Agent().send('/branding/logo?kind=favicon');expect(favicon.status).toBe(200);expect(Buffer.from(favicon.data).toString()).toContain('fill="#ffffff"');
  const events=await db.auditEvent.findMany({where:{actorId:f.users.DIRECTOR.id,action:'SCHOOL_UPDATED'},orderBy:{sequence:'asc'}});expect(events).toHaveLength(3);expect(events[1].after).toMatchObject({menuBackground:'#14213d',menuActiveColor:'#fca311',buttonColor:'#b91c1c',logoBackground:'#ffffff'});
 });
 async function multipart(who:Agent,path:string,method:string,fields:Record<string,string>,file?:{name:string;bytes:Buffer;type:string}){
  const data=new FormData();for(const [k,v]of Object.entries(fields))data.set(k,v);if(file)data.set(file.name,new Blob([new Uint8Array(file.bytes)],{type:file.type}),'synthetic-logo');
  const response=await domainFixtureFetch(fixtures,base+'/api'+path,{method,headers:{cookie:[...who.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':who.csrf},body:data});return {status:response.status,data:await response.json()};
 }
 it('normalizes PNG logos, derives favicon and exposes only intentional public brand fields',async()=>{
  const f=fixture,sharp=require('sharp'),bytes=await sharp({create:{width:64,height:64,channels:4,background:'#0f766e'}}).png().toBuffer(),fields={name:'Synthetic brand',shortName:'Synthetic',slogan:'Synthetic slogan',color:'#0f766e',menuTheme:'DARK',version:'0'};
  const preview=await multipart(f.a,'/school/logo/preview','POST',{kind:'square'},{name:'file',bytes,type:'image/png'});expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.dataUrl).toMatch(/^data:image\/png;base64,/);
  const save=await multipart(f.a,'/school/brand','PATCH',fields,{name:'square',bytes,type:'image/png'});expect(save.status,JSON.stringify(save.data)).toBe(200);expect(save.data).toMatchObject({hasSquare:true,version:1,brandingConfigured:true,menuTheme:'DARK'});expect((await f.a.send('/school/logo/color')).status).toBe(200);expect((await f.teacherAgent.send('/school/logo/color')).status).toBe(403);
  const anon=new Agent(),publicBrand=await anon.send('/branding');expect(Object.keys(publicBrand.data).sort()).toEqual(['name','shortName','slogan','color','menuTheme','menuBackground','menuActiveColor','buttonColor','logoBackground','brandingConfigured','version','hasSquare','hasWide'].sort());expect((await anon.send('/branding?schoolId=foreign')).status).toBe(400);
  const logo=await anon.send('/branding/logo?kind=favicon');expect(logo.status).toBe(200);expect((await sharp(logo.data).metadata()).width).toBe(64);expect(logo.headers.get('cache-control')).toBe('no-store');
  const events=await db.auditEvent.findMany({where:{action:'SCHOOL_UPDATED',actorId:f.users.DIRECTOR.id}});expect(JSON.stringify(events.map((e:any)=>({before:e.before,after:e.after})))).not.toContain(bytes.toString('base64'));expect(events).toHaveLength(1);
  expect((await multipart(f.a,'/school/brand','PATCH',fields)).status).toBe(409);expect((await multipart(f.teacherAgent,'/school/brand','PATCH',fields)).status).toBe(403);
 });
 it('rejects spoofed, oversized and external/active SVG files and accepts drawing-only SVG',async()=>{
  const f=fixture;for(const svg of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>','<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.invalid/private"/></svg>','<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>','<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(https://example.invalid/paint)" d="M0 0"/></svg>','<?xml-stylesheet href="https://example.invalid/style.css"?><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40"/></svg>','<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path fill="u\\72l(https://example.invalid/paint)" d="M0 0"/></svg>','not an image'])expect((await multipart(f.a,'/school/logo/preview','POST',{kind:'square'},{name:'file',bytes:Buffer.from(svg),type:'image/png'})).status).toBe(400);
  const simple='<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#0f766e"/></svg>';
  expect((await multipart(f.a,'/school/logo/preview','POST',{kind:'square'},{name:'file',bytes:Buffer.from(simple),type:'image/svg+xml'})).status).toBe(201);expect((await multipart(f.a,'/school/logo/preview','POST',{kind:'square'},{name:'file',bytes:Buffer.from('<?xml version="1.0" encoding="UTF-8"?>'+simple),type:'image/svg+xml'})).status).toBe(201);
  const transparent='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="10" fill="#0f766e"/></svg>',visible=await multipart(f.a,'/school/logo/preview','POST',{kind:'square'},{name:'file',bytes:Buffer.from(transparent),type:'image/svg+xml'});expect(visible.status).toBe(201);expect(visible.data.color).toBe('#0f766e');
  const oversized=await multipart(f.a,'/school/logo/preview','POST',{kind:'square'},{name:'file',bytes:Buffer.alloc(1048577),type:'image/png'});expect(oversized.status).toBe(413);expect(oversized.data.message).toContain('1 MiB');expect((await db.school.findUnique({where:{id:'school'}})).version).toBe(0);
 });
 it('imports lowercase generated subject codes through the existing strict teacher XLSX workflow',async()=>{
  const f=fixture,subject=await f.a.send('/settings/subjects','POST',{name:'Ona tili',state:'ACTIVE'});expect(subject.status).toBe(201);
  const xlsx=require('../apps/api/dist/teacher-xlsx'),bytes=await xlsx.zipParts(xlsx.templateParts([['AUTO001','Synthetic','Imported','','+998901234567',day(f.start),subject.data.code]]));
  const data=new FormData();data.set('file',new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'teachers.xlsx');
  const response=await domainFixtureFetch(fixtures,base+'/api/imports/teachers',{method:'POST',headers:{cookie:[...f.a.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':f.a.csrf},body:data}),uploaded=await response.json();expect(response.status,JSON.stringify(uploaded)).toBe(201);expect(uploaded.status).toBe('READY');
  const confirmed=await f.a.send('/imports/teachers/'+uploaded.id+'/confirm','POST',{version:1});expect(confirmed.status,JSON.stringify(confirmed.data)).toBe(201);expect(await db.staffSubject.count({where:{subjectId:subject.data.id,staff:{employeeNo:'AUTO001'}}})).toBe(1);
 });
 it('uses only normalized brand images in bounded receipt PDF headers',async()=>{
  const {receiptPdf}=require('../apps/api/dist/finance-pdf'),sharp=require('sharp'),logo=await sharp({create:{width:120,height:40,channels:4,background:'#0f766e'}}).png().toBuffer(),pdf=await receiptPdf(['Synthetic school','Synthetic receipt','Synthetic slogan'],undefined,{logo,color:'#0f766e'});
  expect(pdf.subarray(0,8).toString()).toBe('%PDF-1.7');expect(pdf.toString('ascii')).toContain('/Subtype /Image');expect(pdf.toString('ascii')).toContain('/BrandLogo');await expect(receiptPdf(['Synthetic'],undefined,{logo:Buffer.alloc(1048577),color:'#0f766e'})).rejects.toThrow();
 });
 it('rolls branding and logos back if audit insertion fails',async()=>{
  const f=fixture;await migration.query('CREATE FUNCTION settings_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION \'synthetic audit failure\'; END $$; CREATE TRIGGER settings_fail BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION settings_fail_audit()');
  try{const r=await multipart(f.a,'/school/brand','PATCH',{name:'Synthetic rollback',shortName:'',slogan:'',color:'#14213d',menuTheme:'LIGHT',buttonColor:'#b91c1c',logoBackground:'#ffffff',version:'0'});expect(r.status).toBe(500);expect(await db.school.findUnique({where:{id:'school'}})).toMatchObject({name:'MaktabCRM',buttonColor:'#7049df',logoBackground:'#7049df'})}finally{await migration.query('DROP TRIGGER settings_fail ON "AuditEvent"; DROP FUNCTION settings_fail_audit()')}
 });
});

describe('catalog imports: protected subject and room XLSX workflow',()=>{
 const root=(kind='subjects')=>'/imports/catalog/'+kind;
 const xlsx=()=>require('../apps/api/dist/teacher-xlsx');
 async function uploadCatalog(kind:string,rows:string[][],who=fixture.a,fileName='synthetic.xlsx',bytes?:Buffer){
  const data=new FormData();data.set('file',new Blob([new Uint8Array(bytes??await xlsx().zipParts(xlsx().templateParts(rows,kind)))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),fileName);
  const response=await domainFixtureFetch(fixtures,base+'/api'+root(kind),{method:'POST',headers:{cookie:[...who.cookies].map(([k,v])=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':who.csrf},body:data});const type=response.headers.get('content-type')||'';return {status:response.status,data:type.includes('json')?await response.json():Buffer.from(await response.arrayBuffer())};
 }
 it('provides the agreed columns and default 24 instructions, with server-only generated codes',async()=>{
  for(const kind of ['subjects','rooms']){const response=await fixture.a.send(root(kind)+'/template');expect(response.status).toBe(200);const parts=await readXlsx(response.data),headers=sheetCells(parts['xl/worksheets/sheet2.xml'])[0].map(c=>c.value);expect(headers).toEqual(kind==='subjects'?['Fan nomi','Holati']:['Xona nomi','Xona sig‘imi','Xona turi','Biriktirilgan sinf','Holati']);expect(headers.join(' ')).not.toContain('Kod');expect(await xlsx().parseInWorker(response.data,kind)).toEqual([]);if(kind==='rooms')expect(parts['xl/worksheets/sheet1.xml']).toContain('bo‘sh qoldirilsa 24')}
 });
 it('denies every catalog import endpoint to anonymous and other roles, and rejects CSRF and overposting',async()=>{
  const f=fixture,n=new Agent();await n.prepare();for(const kind of ['subjects','rooms']){for(const who of [n,f.teacherAgent,f.assistant,f.parent,f.student,f.accountant]){const status=who===n?401:403;for(const path of ['/template','/current','/'+randomUUID(),'/'+randomUUID()+'/errors'])expect((await who.send(root(kind)+path)).status).toBe(status);expect((await uploadCatalog(kind,[],who)).status).toBe(status);for(const action of ['confirm','cancel'])expect((await who.send(root(kind)+'/'+randomUUID()+'/'+action,'POST',{version:1})).status).toBe(status)}}
  const j=await uploadCatalog('subjects',[['Fizika','faol']]);expect(j.status).toBe(201);expect((await f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1},{'x-csrf-token':''})).status).toBe(403);for(const extra of [{schoolId:'forged'},{rows:[]},{accepted:100}])expect((await f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1,...extra})).status).toBe(400);expect((await f.a.send(root()+'/template?schoolId=forged')).status).toBe(400);expect((await f.a.send(root()+'/'+j.data.id+'?page=201')).status).toBe(400);
 });
 it('previews mixed rows without writes, skips duplicates and commits only valid new subjects idempotently',async()=>{
  const f=fixture,rows=[['Fizika','faol'],['Fizikadan','rejada'],[f.subject.name,'arxivlangan'],['','faol'],['Fizika','faol'],['=SUM(1)','invalid'],['O‘qish','arxivlangan']],j=await uploadCatalog('subjects',rows);expect(j.status,JSON.stringify(j.data)).toBe(201);expect(j.data).toMatchObject({status:'READY',total:7,fresh:3,existing:2,errors:2,accepted:0});expect(await db.subject.count()).toBe(1);const parallelJob=await uploadCatalog('subjects',rows);expect(parallelJob.status).toBe(201);
  const preview=await f.a.send(root()+'/'+j.data.id);expect(preview.data.rows.map((r:any)=>r.result)).toEqual(['NEW','NEW','EXISTS','ERROR','EXISTS','ERROR','NEW']);expect(preview.data.rows.slice(0,2).map((r:any)=>r.code)).toEqual(['fizik','fizik2']);
  const report=await f.a.send(root()+'/'+j.data.id+'/errors');expect(report.status).toBe(200);const parts=await readXlsx(report.data);expect(parts['xl/worksheets/sheet1.xml']).not.toContain('<f>');const reportRows=sheetCells(parts['xl/worksheets/sheet1.xml']);expect(reportRows).toHaveLength(3);expect(reportRows[2][1]).toMatchObject({type:'inlineStr',value:'=SUM(1)'});
  const [a,b]=await Promise.all([f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1}),f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1})]);expect([a.status,b.status]).toEqual([201,201]);expect(a.data.accepted).toBe(3);expect(b.data.accepted).toBe(3);expect(await db.subject.count()).toBe(4);expect((await db.subject.findUnique({where:{id:f.subject.id}})).state).toBe('ACTIVE');expect(await db.subject.findFirst({where:{name:'Fizikadan'}})).toMatchObject({state:'PLANNED',active:false});expect((await db.catalogImport.findUnique({where:{id:j.data.id}})).encryptedPreview).toBeNull();expect(await db.auditEvent.count({where:{entityId:j.data.id,action:'CATALOG_IMPORT_COMMITTED'}})).toBe(1);
  expect((await f.a.send(root()+'/'+parallelJob.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  const again=await uploadCatalog('subjects',rows);expect(again.data).toMatchObject({fresh:0,existing:5,errors:2,status:'INVALID'});expect((await f.a.send(root()+'/'+again.data.id+'/confirm','POST',{version:1})).status).toBe(409);
 });
 it('rejects inherited object property names as catalog import state and room type values',async()=>{
  for(const [kind,rows] of [
   ['subjects',[['Synthetic invalid subject','constructor']]],
   ['rooms',[['Synthetic invalid type','','constructor','','faol'],['Synthetic invalid state','','dars xona','','constructor']]],
  ] as const){
   const job=await uploadCatalog(kind,rows.map(row=>[...row]));
   expect(job.status).toBe(201);expect(job.data).toMatchObject({status:'INVALID',fresh:0,errors:rows.length});
   const preview=(await fixture.a.send(root(kind)+'/'+job.data.id)).data;
   expect(preview.rows.every((row:any)=>row.result==='ERROR'&&row.issues.length>0)).toBe(true);
   expect((await fixture.a.send(root(kind)+'/'+job.data.id+'/confirm','POST',{version:1})).status).toBe(409);
  }
  expect(await db.subject.count()).toBe(1);expect(await db.room.count()).toBe(1);
 });
 it('validates room defaults, types, active-year class capacity and unique assignments while retaining existing rooms',async()=>{
  const f=fixture;await fixtures.schoolClass.update({where:{id:f.classes[1].id},data:{mainRoomId:null}});
  const j=await uploadCatalog('rooms',[
   ['101-xona','','dars xona','','faol'],['Kompyuter','16','kompyuter xona','','rejada'],['Laboratoriya','30','labaratoriya','','tamirda'],['Sport zali','60','sport xonasi','','faol'],['7-B sinf xonasi','30','dars xona',f.classes[1].code,'faol'],['Ikkinchi xona','30','dars xona',f.classes[1].code,'faol'],['Kichik xona','20','dars xona',f.classes[1].code,'faol'],['Noma’lum tur','30','hovli','','faol'],['Yomon sigim','abc','dars xona','','faol'],['Begona sinf','30','dars xona','9-Z','faol'],[f.room.name,'','','','faol']
  ]);expect(j.status,JSON.stringify(j.data)).toBe(201);expect(j.data).toMatchObject({fresh:5,existing:1,errors:5});const preview=(await f.a.send(root('rooms')+'/'+j.data.id)).data;expect(preview.rows[0]).toMatchObject({code:'room101',capacity:24,type:'GENERAL'});expect(preview.rows[4]).toMatchObject({classCode:f.classes[1].code,result:'NEW'});
  const saved=await f.a.send(root('rooms')+'/'+j.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(5);const assigned=await db.schoolClass.findUnique({where:{id:f.classes[1].id}}),room=await db.room.findUnique({where:{id:assigned.mainRoomId}});expect(room.name).toBe('7-B sinf xonasi');expect(assigned.version).toBe(1);expect((await db.schoolClass.findUnique({where:{id:f.classes[0].id}})).mainRoomId).toBe(f.room.id);expect(await db.room.count()).toBe(6);
 });
 it('rejects stale codes or class versions at confirmation and binds previews to their actor/session/kind and TTL',async()=>{
  const f=fixture,j=await uploadCatalog('subjects',[['Fizika','faol']]);expect(j.status).toBe(201);const other=await agent(f.users.DIRECTOR.id);for(const suffix of ['', '/errors'])expect((await other.send(root()+'/'+j.data.id+suffix)).status).toBe(404);expect((await other.send(root()+'/'+j.data.id+'/confirm','POST',{version:1})).status).toBe(404);expect((await f.a.send(root('rooms')+'/'+j.data.id)).status).toBe(404);expect((await other.send(root()+'/current')).data.job).toBeNull();
  expect((await f.a.send('/settings/subjects','POST',{name:'Fizika',state:'ACTIVE'})).status).toBe(201);expect((await f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.subject.count()).toBe(2);
  await fixtures.schoolClass.update({where:{id:f.classes[1].id},data:{mainRoomId:null}});const r=await uploadCatalog('rooms',[['7-B','30','dars xona',f.classes[1].code,'faol']]);expect(r.data.fresh).toBe(1);await fixtures.schoolClass.update({where:{id:f.classes[1].id},data:{version:{increment:1}}});expect((await f.a.send(root('rooms')+'/'+r.data.id+'/confirm','POST',{version:1})).status).toBe(409);expect(await db.room.count()).toBe(1);
  await tick(f.d+'T10:31:00Z');expect((await f.a.send(root()+'/'+j.data.id)).status).toBe(410);expect((await f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1})).status).toBe(410);
 });
 it('rolls all created rooms, class links, job state and audit back together and supports explicit cancellation',async()=>{
  const f=fixture;await fixtures.schoolClass.update({where:{id:f.classes[1].id},data:{mainRoomId:null}});const j=await uploadCatalog('rooms',[['7-B','30','dars xona',f.classes[1].code,'faol']]);expect(j.status).toBe(201);
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT synthetic_catalog_audit CHECK (action<>'CATALOG_IMPORT_COMMITTED') NOT VALID`);
  try{expect((await f.a.send(root('rooms')+'/'+j.data.id+'/confirm','POST',{version:1})).status).toBe(500);expect(await db.room.count()).toBe(1);expect((await db.schoolClass.findUnique({where:{id:f.classes[1].id}})).mainRoomId).toBeNull();expect((await db.catalogImport.findUnique({where:{id:j.data.id}})).status).toBe('READY');expect(await db.auditEvent.count({where:{entityId:j.data.id,action:'CATALOG_IMPORT_COMMITTED'}})).toBe(0)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT synthetic_catalog_audit')}
  expect((await f.a.send(root('rooms')+'/'+j.data.id+'/cancel','POST',{version:1})).status).toBe(201);expect((await db.catalogImport.findUnique({where:{id:j.data.id}})).encryptedPreview).toBeNull();expect((await f.a.send(root('rooms')+'/'+j.data.id+'/confirm','POST',{version:1})).status).toBe(409);
 });
 it('rejects forged files, extra columns, formulas and missing raw data without creating a job',async()=>{
  const f=fixture;expect((await uploadCatalog('subjects',[['Fizika','faol']],f.a,'wrong.csv')).status).toBe(400);expect((await uploadCatalog('subjects',[],f.a,'spoof.xlsx',Buffer.from('not ZIP'))).status).toBe(400);
  const parts=xlsx().templateParts([['Fizika','faol']],'subjects');parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('<is>','<f>1+1</f><is>');expect((await uploadCatalog('subjects',[],f.a,'formula.xlsx',await xlsx().zipParts(parts))).status).toBe(400);
  const extra=xlsx().templateParts([['Fizika','faol']],'subjects');extra['xl/worksheets/sheet2.xml']=extra['xl/worksheets/sheet2.xml'].replace('Fan nomi','Kod');expect((await uploadCatalog('subjects',[],f.a,'extra.xlsx',await xlsx().zipParts(extra))).status).toBe(400);expect((await uploadCatalog('subjects',[])).status).toBe(400);expect(await db.catalogImport.count()).toBe(0);expect(await db.subject.count()).toBe(1);
 });
 it('isolates another school import beyond the singleton deployment guard and rechecks revoked sessions',async()=>{
  const f=fixture,sid='synthetic-catalog-foreign';
  const j=await uploadCatalog('subjects',[['Fizika','faol']]);
  await fixtures.user.update({where:{id:f.users.DIRECTOR.id},data:{securityVersion:{increment:1}}});
  expect((await f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1})).status).toBe(401);
  expect(await db.subject.count()).toBe(1);
  const director=await agent(f.users.DIRECTOR.id);

  await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
  try{
   await fixtures.school.create({data:{id:sid}});
   const owner=await fixtures.user.create({data:{schoolId:sid,login:'catalog_foreign',name:'Synthetic previous director',role:'DIRECTOR',active:false,passwordHash:f.users.DIRECTOR.passwordHash}});
   const foreign=await fixtures.catalogImport.create({data:{schoolId:sid,actorId:owner.id,sessionId:randomUUID(),kind:'subjects',status:'INVALID',sourceHash:'0'.repeat(64),templateVersion:'maktabcrm:subjects:v1',total:1,fresh:0,existing:0,errors:1,expiresAt:new Date(Date.now()+1800000)}});
   for(const suffix of ['', '/errors'])expect((await director.send(root()+'/'+foreign.id+suffix)).status).toBe(404);
   expect((await director.send(root()+'/'+foreign.id+'/confirm','POST',{version:1})).status).toBe(404);
   expect(await db.catalogImport.count({where:{id:foreign.id}})).toBe(1);
  }finally{
   await migration.query(`TRUNCATE "School" CASCADE; ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK (id='school')`);
  }
 });
 it('previews all 5000 rows in pages and commits their collision-safe codes within the transaction budget',async()=>{
  const f=fixture,j=await uploadCatalog('subjects',Array.from({length:5000},(_,i)=>['Fizika '+String(i+1).padStart(5,'0'),'faol']));expect(j.status,JSON.stringify(j.data)).toBe(201);expect(j.data).toMatchObject({fresh:5000,total:5000,errors:0});const p=await f.a.send(root()+'/'+j.data.id+'?page=200');expect(p.data.rows).toHaveLength(25);expect(p.data.rows.at(-1).row).toBe(5001);const saved=await f.a.send(root()+'/'+j.data.id+'/confirm','POST',{version:1});expect(saved.status,JSON.stringify(saved.data)).toBe(201);expect(saved.data.accepted).toBe(5000);expect(await db.subject.count()).toBe(5001);expect(await db.auditEvent.count({where:{entityId:j.data.id,action:'CATALOG_IMPORT_COMMITTED'}})).toBe(1);
 },30000);
});

const studioQuery=(section:string,tab:string,extra:Record<string,unknown>={})=>({...rq(section),tab,...extra});
async function studio(section:string,tab:string,extra:Record<string,unknown>={},who=fixture.a){const r=await who.send('/reports/studio/data?'+new URLSearchParams(studioQuery(section,tab,extra) as Record<string,string>));expect(r.status,JSON.stringify(r.data)).toBe(200);return r.data;}
const studioMetric=(data:any,id:string)=>data.metrics.find((m:any)=>m.id===id)?.value;
describe('report studio: 27 tabs, source consistency and private artifacts',()=>{
 it('keeps teaching-only attendance and grade reports scoped to the actor, independent of homeroom privileges',async()=>{
  const f=fixture;await seedJournal();
  const query={teachingOnly:true};
  const catalog=await f.teacherAgent.send('/reports/studio/catalog?section=attendance&teachingOnly=true');
  expect(catalog.status,JSON.stringify(catalog.data)).toBe(200);
  expect(catalog.data.mode).toBe('TEACHER');
  expect(catalog.data.classes.map((x:any)=>x.id)).toContain(f.classes[0].id);
  expect(catalog.data.classes.map((x:any)=>x.id)).not.toContain(f.classes[1].id);
  const attendance=await studio('attendance','classes',query,f.teacherAgent);
  expect(studioMetric(attendance,'rate')).toBe(metric(await report('attendance',{},f.teacherAgent),'Davomat'));
  for(const section of['attendance','grades']){
   const tab=section==='attendance'?'classes':'matrix';
   expect((await f.teacherAgent.send('/reports/studio/data?'+new URLSearchParams(studioQuery(section,tab,{...query,classId:f.classes[1].id})as any))).status).toBe(404);
  }
  expect((await f.teacherAgent.send('/reports/studio/data?'+new URLSearchParams(studioQuery('attendance','classes',{...query,teacherId:randomUUID()})as any))).status).toBe(404);
  expect((await f.parent.send('/reports/studio/data?'+new URLSearchParams(studioQuery('attendance','classes',query)as any))).status).toBe(403);
  expect((await f.teacherAgent.send('/reports/studio/data?section=attendance&teachingOnly=invalid')).status).toBe(400);
  expect((await f.teacherAgent.send('/reports/studio/data?'+new URLSearchParams(studioQuery('students','parents',query)as any))).status).toBe(403);
  await fixtures.schoolClass.update({where:{id:f.classes[1].id},data:{homeroomTeacherId:f.teacher.id}});
  const grades=await studio('grades','matrix',query,f.teacherAgent);
  for(const d of[attendance,grades])for(const hidden of[f.students[2].studentNo,'Private teacher note','Synthetic private attendance note','passwordHash','totpEncrypted'])expect(JSON.stringify(d)).not.toContain(hidden);
  const exported=await f.teacherAgent.send('/reports/studio/export','POST',{...studioQuery('attendance','classes',query),format:'xlsx',masked:true,background:false});
  expect(exported.status,JSON.stringify(exported.data)).toBe(201);
  const parts=Object.values(await readXlsx(exported.data)).join('\n');
  expect(parts).toContain(f.classes[0].code);expect(parts).not.toContain(f.students[2].studentNo);
  const {queryOnly}=require('../apps/api/dist/report-studio-artifacts');
  expect(queryOnly({...studioQuery('attendance','classes'),teachingOnly:true}).teachingOnly).toBe(true);
 });

 it('serves every requested tab from real scoped sources and keeps legacy reports intact',async()=>{
  const f=fixture;await seedJournal();expect((await f.a.send('/journal/policies','POST',policy())).status).toBe(201);
  const tabs={students:['overview','classes','movements','groups','parents'],attendance:['today','classes','students','problems'],grades:['matrix','ledger','exams','ranking','risk','card'],lessons:['completion','held','workload','quality','rooms'],finance:['income','debt','accrual','discounts','expenses','payroll','balance']};
  for(const [section,names]of Object.entries(tabs))for(const tab of names){const d=await studio(section,tab);expect(d).toMatchObject({section,tab,canExport:true});expect(d.tabs.map((t:any)=>t.id)).toEqual(names);expect(d.panels.length).toBeGreaterThan(0);expect(JSON.stringify(d)).not.toContain('Synthetic private attendance note');}
  expect(studioMetric(await studio('students','overview'),'pupils')).toBe(3);
  const matrix=await studio('grades','matrix');expect(matrix.panels.find((p:any)=>p.id==='matrix').rows.find((p:any)=>p.classCode===f.classes[0].code).s0).toBe(80);
  expect(metric(await report('students'),'Davrda qatnashgan o‘quvchilar')).toBe(3);
  const priorStart=new Date(f.year.startDate),priorEnd=new Date(f.year.endDate);priorStart.setUTCFullYear(priorStart.getUTCFullYear()-1);priorEnd.setUTCFullYear(priorEnd.getUTCFullYear()-1);
  const priorYear=await fixtures.academicYear.create({data:{schoolId:'school',name:'Synthetic previous report year',startDate:priorStart,endDate:priorEnd,status:'DRAFT'}}),priorClass=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:priorYear.id,code:f.classes[0].code,grade:8,label:'A',capacity:30,shift:'MORNING'}});await fixtures.classEnrollment.create({data:{schoolId:'school',studentId:f.students[0].id,classId:priorClass.id,startDate:priorStart,endDate:add(day(priorEnd),1)}});await fixtures.academicYear.update({where:{id:priorYear.id},data:{status:'CLOSED'}});
  const comparison=await studio('students','overview',{compare:'year'});expect(comparison.comparison).toMatchObject({from:day(priorStart),to:day(priorEnd)});expect(comparison.metrics.find((m:any)=>m.id==='pupils').delta).toBe(200);
 });
 it('denies anonymous, overposted and cross-page requests and preserves scoped homeroom and personal views',async()=>{
  const f=fixture;await seedJournal();
  const anon=new Agent();expect((await anon.send('/reports/studio/data?section=students&tab=overview')).status).toBe(401);
  expect((await f.a.send('/reports/studio/data?'+new URLSearchParams(studioQuery('students','income') as any))).status).toBe(400);
  expect((await f.a.send('/reports/studio/data?section=students&tab=overview&schoolId=school')).status).toBe(400);
  expect((await f.teacherAgent.send('/reports/studio/data?'+new URLSearchParams(studioQuery('students','overview')as any))).status).toBe(403);
  await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{homeroomTeacherId:f.teacher.id}});
  const own=await studio('students','overview',{},f.teacherAgent);expect(studioMetric(own,'pupils')).toBe(2);expect(JSON.stringify(own)).not.toContain(f.students[2].studentNo);
  expect((await f.teacherAgent.send('/reports/studio/data?'+new URLSearchParams(studioQuery('students','overview',{classId:f.classes[1].id})as any))).status).toBe(404);
  expect((await f.teacherAgent.send('/reports/studio/data?'+new URLSearchParams(studioQuery('lessons','rooms')as any))).status).toBe(403);
  for(const who of[f.parent,f.student]){const card=await studio('grades','card',{},who);expect(card.tabs.map((t:any)=>t.id)).toEqual(['card']);expect(JSON.stringify(card)).not.toContain(f.students[1].studentNo);expect((await who.send('/reports/studio/data?'+new URLSearchParams(studioQuery('grades','matrix')as any))).status).toBe(403);expect((await who.send('/reports/studio/data?'+new URLSearchParams(studioQuery('grades','card',{studentId:f.students[1].id})as any))).status).toBe(404);}
 });
 it('freezes closed periods, detects corrections and creates audited immutable replacement versions',async()=>{
  const f=fixture;await fixtures.term.update({where:{id:f.term.id},data:{status:'CLOSED'}});
  const q=studioQuery('students','overview',{termId:f.term.id}),first=await studio('students','overview',{termId:f.term.id});expect(first.period).toMatchObject({closed:true,frozen:true,stale:false,revision:1});
  const before=first.panels.find((p:any)=>p.id==='pupils').rows[0].name;
  const id=first.panels.find((p:any)=>p.id==='pupils').rows[0].id;await fixtures.student.update({where:{id},data:{firstName:'Synthetic corrected report pupil'}});
  const stale=await studio('students','overview',{termId:f.term.id});expect(stale.period.stale).toBe(true);expect(stale.panels.find((p:any)=>p.id==='pupils').rows[0].name).toBe(before);
  const updated=await f.a.send('/reports/studio/recalculate','POST',{...q,reason:'Synthetic authorized correction'});expect(updated.status,JSON.stringify(updated.data)).toBe(201);expect(updated.data.period).toMatchObject({revision:2,stale:false});
  const archives=await fixtures.reportArchive.findMany();expect(archives).toHaveLength(2);expect(archives.every((x:any)=>!x.encrypted.includes(before))).toBe(true);expect(await db.auditEvent.count({where:{action:'REPORT_RECALCULATED'}})).toBe(1);
  await expect(db.reportArchive.update({where:{id:archives[0].id},data:{encrypted:'tampered'}})).rejects.toThrow();
 });
 it('exports every applied row with opt-in contact visibility, safe text cells and an atomic audit',async()=>{
  const f=fixture;await fixtures.guardian.update({where:{id:f.guardian.id},data:{phone:'+998901234567'}});
  const q={...studioQuery('students','parents'),format:'xlsx',background:false};
  const masked=await f.a.send('/reports/studio/export','POST',{...q,masked:true});expect(masked.status,JSON.stringify(masked.data)).toBe(201);const hidden=Object.values(await readXlsx(masked.data)).join('\n');expect(hidden).not.toContain('+998901234567');
  const plain=await f.a.send('/reports/studio/export','POST',{...q,masked:false});expect(plain.status,JSON.stringify(plain.data)).toBe(201);expect(Object.values(await readXlsx(plain.data)).join('\n')).not.toContain('+998901234567');expect(Object.values(await readXlsx(plain.data)).join('\n')).toContain('••');
  expect((await f.a.send('/reports/studio/export','POST',{...q,masked:true},{'x-csrf-token':'bad'})).status).toBe(403);
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT synthetic_report_studio_audit CHECK (action<>'REPORT_EXPORTED') NOT VALID`);
  try{expect((await f.a.send('/reports/studio/export','POST',{...q,masked:true})).status).toBe(500);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT synthetic_report_studio_audit');}
  const pdf=await f.a.send('/reports/studio/export','POST',{...q,format:'pdf',masked:true});expect(pdf.status).toBe(201);expect(pdf.data.subarray(0,5).toString()).toBe('%PDF-');
  expect(await db.auditEvent.count({where:{action:'REPORT_EXPORTED',actorId:f.users.DIRECTOR.id}})).toBe(3);
 });
 it('saves and shares query definitions only with the selected authenticated recipient and honors revocation',async()=>{
  const f=fixture;await fixtures.journalPermission.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,canRead:true,canExport:true}});
  const saved=await f.a.send('/reports/studio/saved','POST',{...studioQuery('students','classes'),title:'Synthetic compact report',masked:true});expect(saved.status,JSON.stringify(saved.data)).toBe(201);
  await f.assistant.send('/reports/studio/catalog?section=students');const share=await f.a.send('/reports/studio/saved/'+saved.data.id+'/share','POST',{recipientIds:[f.users.ASSISTANT.id],hours:1});expect(share.status,JSON.stringify(share.data)).toBe(201);const link=share.data.links[0],secret=link.path.split('#share=')[1].split('.');
  expect((await f.assistant.send('/reports/studio/saved/'+saved.data.id+'/open','POST',{})).status).toBe(404);
  expect((await f.teacherAgent.send('/reports/studio/saved/'+saved.data.id+'/open','POST',{shareId:secret[0],token:secret[1]})).status).toBe(404);
  const opened=await f.assistant.send('/reports/studio/saved/'+saved.data.id+'/open','POST',{shareId:secret[0],token:secret[1]});expect(opened.status,JSON.stringify(opened.data)).toBe(201);expect(opened.data.shared).toBe(true);
  expect((await f.a.send('/reports/studio/shares/'+link.id+'/revoke','POST',{})).status).toBe(201);
  expect((await f.assistant.send('/reports/studio/saved/'+saved.data.id+'/open','POST',{shareId:secret[0],token:secret[1]})).status).toBe(404);
  const stored=await fixtures.reportShare.findUnique({where:{id:link.id}});expect(stored.tokenHash).not.toBe(secret[1]);expect(JSON.stringify(await db.auditEvent.findMany({where:{action:'REPORT_SHARED'},select:{action:true,after:true}}))).not.toContain(secret[1]);
 });
 it('persists encrypted background exports, rechecks ownership and refuses revoked permissions',async()=>{
  const f=fixture;const queued=await f.a.send('/reports/studio/export','POST',{...studioQuery('students','classes'),format:'xlsx',masked:true,background:true});expect(queued.status,JSON.stringify(queued.data)).toBe(202);
  expect((await f.teacherAgent.send('/reports/studio/exports/'+queued.data.id)).status).toBe(404);
  await app.get(require('../apps/api/dist/report-studio').ReportStudio).tick();
  expect((await f.a.send('/reports/studio/exports/'+queued.data.id)).data.status).toBe('READY');
  const file=await f.a.send('/reports/studio/exports/'+queued.data.id+'/file');expect(file.status,JSON.stringify(file.data)).toBe(200);expect((await readXlsx(file.data))['xl/workbook.xml']).toBeTruthy();
  const stored=await fixtures.reportExportJob.findUnique({where:{id:queued.data.id}});expect(stored.encrypted).not.toContain('Synthetic');
  const restored=await f.a.send('/reports/studio/exports');expect(restored.status).toBe(200);expect(restored.data.items.map((j:any)=>j.id)).toContain(queued.data.id);expect((await f.teacherAgent.send('/reports/studio/exports')).data.items).toEqual([]);
  await fixtures.journalPermission.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,canRead:true,canExport:true}});
  const other=await f.assistant.send('/reports/studio/export','POST',{...studioQuery('students','classes'),format:'pdf',masked:true,background:true});expect(other.status).toBe(202);
  await fixtures.journalPermission.update({where:{userId:f.users.ASSISTANT.id},data:{canExport:false}});
  await app.get(require('../apps/api/dist/report-studio').ReportStudio).tick();
  expect((await f.assistant.send('/reports/studio/exports/'+other.data.id+'/file')).status).toBe(403);
  expect((await fixtures.reportExportJob.findUnique({where:{id:other.data.id}})).status).toBe('FAILED');
 });
 it('limits cashiers to assigned-wallet income and keeps debt, expense and salary locked',async()=>{
  const f=fixture;await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'REPORT-CASHIER',lastName:'Synthetic',firstName:'Cashier',kind:'STAFF',staffType:'CASHIER',position:'Cashier',startDate:f.start}});
  const wallet=await fixtures.financeWallet.create({data:{schoolId:'school',name:'Synthetic assigned till',kind:'CASH',opening:'0',openingDate:f.start}}),hidden=await fixtures.financeWallet.create({data:{schoolId:'school',name:'Synthetic hidden till',kind:'CASH',opening:'0',openingDate:f.start}});
  await fixtures.financeWalletGrant.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,walletId:wallet.id}});
  const c=await f.assistant.send('/reports/studio/catalog?section=finance&academicYearId='+f.year.id);expect(c.status,JSON.stringify(c.data)).toBe(200);expect(c.data.tabs.finance).toEqual(['income']);expect(c.data.wallets.map((w:any)=>w.id)).toEqual([wallet.id]);expect(c.data.pupils).toEqual([]);
  expect(studioMetric(await studio('finance','income',{},f.assistant),'income')).toBe('0.00');
  for(const tab of['debt','expenses','payroll','balance'])expect((await f.assistant.send('/reports/studio/data?'+new URLSearchParams(studioQuery('finance',tab)as any))).status).toBe(403);
  expect((await f.assistant.send('/reports/studio/data?'+new URLSearchParams(studioQuery('finance','income',{walletId:hidden.id})as any))).status).toBe(404);
 });
});

describe('report studio: financial reconciliation against posted sources',()=>{
 it('reconciles actual receipts, invoice allocations, discounts, paid expenses, payroll and transfers without double counting',async()=>{
  const f=fixture,C=(data:any)=>({key:randomUUID(),reason:'Synthetic report financial reconciliation',...data});
  const command=async(path:string,data:any)=>{const response=await f.a.send('/finance'+path,'POST',C(data));expect(response.status,JSON.stringify(response.data)).toBe(201);return response.data;};
  const cash=await command('/desk/wallets',{name:'Synthetic report cash',kind:'CASH',opening:'5000.00',date:f.d}),bank=await command('/desk/wallets',{name:'Synthetic report bank',kind:'BANK',opening:'0',date:f.d});
  const service=await command('/services',{code:'STUDIO',name:'Synthetic report tuition'});await command('/tariffs',{serviceId:service.id,amount:'100.01',startMonth:f.d.slice(0,7)});
  const contract=await command('/contracts',{studentId:f.students[0].id,academicYearId:f.year.id,payerId:f.guardian.id,billMonths:[f.d.slice(0,7)],serviceIds:[service.id]});
  await command('/discounts',{contractId:contract.contract.id,serviceId:service.id,kind:'PERCENT',value:'10',fromMonth:f.d.slice(0,7),toMonth:f.d.slice(0,7)});
  const generated=await command('/invoices/generate',{contractIds:[contract.contract.id],month:f.d.slice(0,7)}),invoice=generated.items[0];await command('/invoices/issue',{invoices:[{id:invoice.id,version:invoice.version}]});
  await command('/requests',{kind:'OPENING',approveNow:true,data:{studentId:f.students[1].id,debt:'100.01',advance:'0',date:f.d}});
  await command('/desk/payments',{studentId:f.students[0].id,payerName:'Synthetic report payer',walletId:cash.id,amount:'1.23',date:f.d,method:'CASH',reference:'',note:'',confirmed:true,allocations:[{invoiceId:invoice.id,amount:'1.23'}]});
  await command('/desk/payments',{studentId:f.students[1].id,payerName:'Synthetic report payer bank',walletId:bank.id,amount:'2.34',date:f.d,method:'BANK',reference:'SYNTHETIC-STUDIO-001',note:'',confirmed:true,allocations:[]});
  const expense=await command('/desk/expenses',{category:'Synthetic utilities',recipient:'Synthetic provider',amount:'0.20',walletId:cash.id,date:f.d,status:'PENDING'});
  const approval=await command('/desk/expenses/'+expense.id+'/decision',{action:'APPROVE',version:0});await command('/desk/expenses/'+expense.id+'/decision',{action:'PAY',version:approval.version??1,date:f.d,reference:'SYNTHETIC-EXPENSE-001'});
  await command('/desk/salaries',{staffId:f.teacher.id,month:f.d.slice(0,7),base:'1000.03',extra:'0',deduction:'0',version:0});
  const payroll=await command('/desk/payroll/calculate',{month:f.d.slice(0,7),version:0,adviceIds:[]});
  const submit=await command('/desk/payroll/'+payroll.id+'/decision',{action:'SUBMIT',version:0}),approve=await command('/desk/payroll/'+payroll.id+'/decision',{action:'APPROVE',version:submit.version??1});await command('/desk/payroll/'+payroll.id+'/decision',{action:'PAY',version:approve.version??2,walletId:cash.id,date:f.d,reference:'SYNTHETIC-PAYROLL-001'});
  await command('/desk/transfers',{fromId:cash.id,toId:bank.id,amount:'0.50',date:f.d});
  const extra={to:f.d},income=await studio('finance','income',extra),debt=await studio('finance','debt',extra),accrual=await studio('finance','accrual',extra),discounts=await studio('finance','discounts',extra),expenses=await studio('finance','expenses',extra),salary=await studio('finance','payroll',extra),balance=await studio('finance','balance',extra);
  expect(studioMetric(income,'income')).toBe('3.57');expect(studioMetric(income,'income')).toBe(metric(await report('finance',extra),'Davrdagi sof tushum'));
  expect(studioMetric(debt,'debt')).toBe(metric(await report('finance',extra),'Qarz'));expect(studioMetric(accrual,'issued')).toBe('90.01');expect(studioMetric(accrual,'paid')).toBe('1.23');expect(studioMetric(discounts,'discount')).toBe('10.00');
  expect(studioMetric(expenses,'expense')).toBe('1000.23');expect(studioMetric(salary,'fund')).toBe('1000.03');expect(studioMetric(balance,'result')).toBe('-996.66');expect(studioMetric(balance,'balance')).toBe('4003.34');
  const wallets=balance.panels.find((p:any)=>p.id==='balances').rows;expect(wallets.find((w:any)=>w.id===cash.id).balance).toBe('4000.50');expect(wallets.find((w:any)=>w.id===bank.id).balance).toBe('2.84');
  await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'STUDIO-CASH',lastName:'Synthetic',firstName:'Cashier',kind:'STAFF',staffType:'CASHIER',position:'Cashier',startDate:f.start}});await fixtures.financeWalletGrant.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,walletId:cash.id}});
  expect(studioMetric(await studio('finance','income',extra,f.assistant),'income')).toBe('1.23');
 });
});

describe('report studio: scoped notifications and personal aggregates',()=>{
 it('sends finance reminders through the existing source with audit rollback and idempotent retries',async()=>{
  const f=fixture,created=await f.a.send('/finance/requests','POST',{key:randomUUID(),reason:'Synthetic overdue report fixture',kind:'OPENING',approveNow:true,data:{studentId:f.students[0].id,debt:'50.01',advance:'0',date:day(f.start)}});expect(created.status,JSON.stringify(created.data)).toBe(201);
  await fixtures.studentGuardian.updateMany({where:{schoolId:'school',studentId:f.students[0].id,validTo:null},data:{validTo:new Date()}});await fixtures.studentGuardian.create({data:{ cabinetAccess:true,schoolId:'school',studentId:f.students[0].id,guardianId:f.guardian.id,relationship:'FATHER',financialAccess:true,notifications:true,confirmedById:f.users.DIRECTOR.id,validFrom:new Date()}});
  const q={...studioQuery('finance','debt',{studentId:f.students[0].id}),action:'FINANCE_DEBT',key:randomUUID()},preview=await f.a.send('/reports/studio/action-preview','POST',q);expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.count).toBe(1);expect(preview.data.recipients[0].body).toContain('50.01');const request={...q,fingerprint:preview.data.fingerprint,confirmed:true},before=await fixtures.communication.count();
  await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT synthetic_report_action_audit CHECK (action<>'REPORT_ACTION_SENT') NOT VALID`);
  try{expect((await f.a.send('/reports/studio/action-send','POST',request)).status).toBe(500);expect(await fixtures.communication.count()).toBe(before);}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT synthetic_report_action_audit');}
  const sent=await f.a.send('/reports/studio/action-send','POST',request);expect(sent.status,JSON.stringify(sent.data)).toBe(201);expect(sent.data).toMatchObject({count:1,replayed:false});expect((await f.a.send('/reports/studio/action-send','POST',request)).data).toMatchObject({count:1,replayed:true});expect(await fixtures.communication.count()).toBe(before+1);
 });
 it('keeps the personal card private while calculating a real anonymous class average',async()=>{
  const f=fixture;await seedJournal();expect((await f.a.send('/journal/policies','POST',policy())).status).toBe(201);
  const lesson=await fixtures.journalLesson.findFirst({where:{schoolId:'school'}}),detail=(await f.a.send('/journal/lessons/'+lesson.id)).data;
  const saved=await f.a.send('/journal/lessons/'+lesson.id+'/save','POST',saveBody(detail,f.students[1].id,60));expect(saved.status,JSON.stringify(saved.data)).toBe(201);
  const card=await studio('grades','card',{},f.parent);expect(studioMetric(card,'average')).toBe(80);expect(studioMetric(card,'class-average')).toBe(70);expect(JSON.stringify(card)).not.toContain(f.students[1].studentNo);expect(JSON.stringify(card)).not.toContain(f.students[2].studentNo);
 });
 it('previews attendance messages without sending, rechecks consent and delivers only one idempotent notification',async()=>{
  const f=fixture;await open();
  const marking=await f.a.send('/attendance/save','POST',{sourceId:f.source.id,date:f.d,version:0,rows:[{studentId:f.students[0].id,status:'ABSENT',note:''},{studentId:f.students[1].id,status:'PRESENT',note:''}],finalize:true,reason:'Synthetic verified attendance'});expect(marking.status,JSON.stringify(marking.data)).toBe(201);
  await fixtures.studentGuardian.updateMany({where:{schoolId:'school',studentId:f.students[0].id,validTo:null},data:{validTo:new Date()}});await fixtures.studentGuardian.create({data:{ cabinetAccess:true,schoolId:'school',studentId:f.students[0].id,guardianId:f.guardian.id,relationship:'FATHER',financialAccess:true,notifications:true,confirmedById:f.users.DIRECTOR.id,validFrom:new Date()}});
  const request={...studioQuery('attendance','problems',{studentId:f.students[0].id,classId:f.classes[0].id}),action:'ATTENDANCE_PARENT',key:randomUUID()};
  const before=await fixtures.attendanceNotice.count(),preview=await f.a.send('/reports/studio/action-preview','POST',request);expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.count).toBe(1);expect(await fixtures.attendanceNotice.count()).toBe(before);
  await fixtures.guardian.update({where:{id:f.guardian.id},data:{notifyAttendance:false}});
  expect((await f.a.send('/reports/studio/action-send','POST',{...request,fingerprint:preview.data.fingerprint,confirmed:true})).status).toBe(409);expect(await fixtures.attendanceNotice.count()).toBe(before);
  await fixtures.guardian.update({where:{id:f.guardian.id},data:{notifyAttendance:true}});
  const fresh=await f.a.send('/reports/studio/action-preview','POST',request),send={...request,fingerprint:fresh.data.fingerprint,confirmed:true};
  const unprivilegedParent=await agent(f.users.PARENT.id);expect((await unprivilegedParent.send('/reports/studio/action-send','POST',send)).status).toBe(403);
  const [one,two]=await Promise.all([f.a.send('/reports/studio/action-send','POST',send),f.a.send('/reports/studio/action-send','POST',send)]);expect(one.status,JSON.stringify(one.data)).toBe(201);expect(two.status,JSON.stringify(two.data)).toBe(201);expect([one.data.replayed,two.data.replayed].sort()).toEqual([false,true]);expect(await fixtures.attendanceNotice.count({where:{event:'REPORT_ATTENDANCE'}})).toBe(1);
  const currentParent=await agent(f.users.PARENT.id),inbox=await currentParent.send('/community/inbox');expect(inbox.status).toBe(200);expect(JSON.stringify(inbox.data)).toContain('kelmadi');
 });
 it('notifies the current homeroom through the existing inbox and hides that notice after homeroom revocation',async()=>{
  const f=fixture;await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{homeroomTeacherId:f.teacher.id}});await seedJournal();await fixtures.journalParticipant.updateMany({where:{schoolId:'school',studentId:f.students[0].id},data:{attendance:'ABSENT'}});
  const request={...studioQuery('grades','risk',{studentId:f.students[0].id}),action:'RISK_HOMEROOM',key:randomUUID()},preview=await f.a.send('/reports/studio/action-preview','POST',request);expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.count).toBe(1);
  const sent=await f.a.send('/reports/studio/action-send','POST',{...request,fingerprint:preview.data.fingerprint,confirmed:true});expect(sent.status,JSON.stringify(sent.data)).toBe(201);expect(sent.data.count).toBe(1);expect(JSON.stringify((await f.teacherAgent.send('/community/inbox')).data)).toContain('xavf guruhi hisoboti');
  await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{homeroomTeacherId:null}});expect(JSON.stringify((await f.teacherAgent.send('/community/inbox')).data)).not.toContain('xavf guruhi hisoboti');
 });
});

describe("homeroom workspace: scoped teacher extension", () => {
  async function assigned() {
    const f = fixture;
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: f.teacher.id },
    });
    return f;
  }
  it("keeps the teacher role and returns real class grades, marks and masked contacts without other class pupils", async () => {
    const f = await assigned();
    await seedJournal();
    await fixtures.guardian.update({
      where: { id: f.guardian.id },
      data: { phone: "+998901234567", lastLoginAt: new Date() },
    });
    const meta = await f.teacherAgent.send("/homeroom/meta");
    expect(meta.status, JSON.stringify(meta.data)).toBe(200);
    expect(meta.data.classes.map((c: any) => c.id)).toEqual([f.classes[0].id]);
    const r = await f.teacherAgent.send(
      "/homeroom/data?classId=" + f.classes[0].id,
    );
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.students.map((p: any) => p.id)).toEqual(
      expect.arrayContaining(f.students.slice(0, 2).map((p: any) => p.id)),
    );
    expect(r.data.students).toHaveLength(2);
    expect(
      r.data.students.find((p: any) => p.id === f.students[0].id).average,
    ).toBe(80);
    expect(r.data.lessons[0].subject).toBe(f.subject.name);
    expect(JSON.stringify(r.data)).not.toContain(f.students[2].id);
    expect(JSON.stringify(r.data)).not.toContain("+998901234567");
    expect(JSON.stringify(r.data)).not.toContain("Private teacher note");
    expect(JSON.stringify(r.data)).not.toContain("Synthetic private comment");
  });
  it("rejects anonymous, other roles, unassigned teachers, foreign classes, surplus fields and direct writes outside the roster", async () => {
    const f = fixture,
      n = new Agent();
    await n.prepare();
    expect((await n.send("/homeroom/meta")).status).toBe(401);
    for (const a of [f.a, f.parent, f.student, f.assistant, f.accountant])
      expect((await a.send("/homeroom/data")).status).toBe(403);
    expect((await f.teacherAgent.send("/homeroom/data")).status).toBe(403);
    await assigned();
    expect(
      (await f.teacherAgent.send("/homeroom/data?classId=" + f.classes[1].id))
        .status,
    ).toBe(404);
    expect(
      (await f.teacherAgent.send("/homeroom/meta?role=DIRECTOR")).status,
    ).toBe(400);
    expect(
      (
        await f.teacherAgent.send("/homeroom/entries", "POST", {
          classId: f.classes[0].id,
          studentId: f.students[2].id,
          kind: "NOTE",
          requestKey: randomUUID(),
          text: "Synthetic private note",
        })
      ).status,
    ).toBe(404);
  });
  it("encrypts append-only private notes, binds replay to author and content, and revokes access when assignment is removed", async () => {
    const f = await assigned(),
      body = {
        classId: f.classes[0].id,
        studentId: f.students[0].id,
        kind: "NOTE",
        requestKey: randomUUID(),
        text: "Synthetic confidential homeroom note",
      };
    const r = await f.teacherAgent.send("/homeroom/entries", "POST", body);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(
      (await f.teacherAgent.send("/homeroom/entries", "POST", body)).data.id,
    ).toBe(r.data.id);
    expect(
      (
        await f.teacherAgent.send("/homeroom/entries", "POST", {
          ...body,
          text: "Changed replay content",
        })
      ).status,
    ).toBe(409);
    const raw = await fixtures.homeroomEntry.findUnique({
      where: { id: r.data.id },
    });
    expect(raw.encrypted).not.toContain(body.text);
    expect(
      await fixtures.auditEvent.count({
        where: { action: "HOMEROOM_ENTRY_CREATED", entityId: r.data.id },
      }),
    ).toBe(1);
    expect(
      (await f.teacherAgent.send("/homeroom/data")).data.notes[0].text,
    ).toBe(body.text);
    await expect(
      fixtures.homeroomEntry.update({
        where: { id: r.data.id },
        data: { encrypted: "tamper" },
      }),
    ).rejects.toThrow();
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: null },
    });
    expect((await f.teacherAgent.send("/homeroom/data")).status).toBe(403);
    expect(
      (await f.teacherAgent.send("/homeroom/entries", "POST", body)).status,
    ).toBe(403);
  });
  it("reveals only a linked current homeroom guardian with an audited reason and denies after link or homeroom revocation", async () => {
    const f = await assigned();
    await fixtures.guardian.update({
      where: { id: f.guardian.id },
      data: { phone: "+998901234567" },
    });
    const challenge = await f.teacherAgent.send(
      "/security-studio/reveal/" + f.guardian.id,
      "POST",
      { reason: "Synthetic attendance phone call" },
    );
    expect(challenge.data.code).toBe("SECURITY_STEP_UP_REQUIRED");
    const proof = await f.teacherAgent.send("/security-studio/proof", "POST", {
      challengeId: challenge.data.detail.challengeId,
      password: syntheticPassword,
    });
    expect(proof.status, JSON.stringify(proof.data)).toBe(201);
    const r = await f.teacherAgent.send(
      "/security-studio/reveal/" + f.guardian.id,
      "POST",
      { reason: "Synthetic attendance phone call" },
      { "x-security-proof": proof.data.proofId },
    );
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data.phone).toBe("+998901234567");
    expect([400, 403]).toContain(
      (
        await f.teacherAgent.send(
          "/security-studio/reveal/" + f.guardian.id,
          "POST",
          { reason: "x" },
        )
      ).status,
    );
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: null },
    });
    expect(
      (
        await f.teacherAgent.send(
          "/security-studio/reveal/" + f.guardian.id,
          "POST",
          { reason: "Synthetic attendance phone call" },
        )
      ).status,
    ).toBe(403);
  });
  it("records task steps with optimistic versions, closes a real system task once and notifies only deputies without the private outcome", async () => {
    const f = await assigned();
    await fixtures.staffProfile.create({
      data: {
        userId: f.users.ASSISTANT.id,
        schoolId: "school",
        employeeNo: "SYNDEPUTY",
        firstName: "Synthetic",
        lastName: "Deputy",
        kind: "STAFF",
        staffType: "OIBDO",
        position: "Deputy",
        startDate: f.start,
      },
    });
    const criterion = await f.a.send("/discipline/criteria", "POST", {
      version: 0,
      kind: "PENALTY",
      name: "Synthetic homeroom penalty",
      category: "Intizom",
      points: 10,
      active: true,
      rules: { maximum: 10, givers: ["HOMEROOM", "DIRECTOR"], grades: [8] },
      reason: "Synthetic homeroom policy",
    });
    expect(criterion.status, JSON.stringify(criterion.data)).toBe(201);
    const point = await f.a.send("/discipline/records", "POST", {
      requestKey: randomUUID(),
      criterionId: criterion.data.id,
      studentIds: [f.students[0].id],
      classId: f.classes[0].id,
      date: f.d,
      note: "Synthetic source",
      duplicateConfirmed: false,
    });
    expect(point.status, JSON.stringify(point.data)).toBe(201);
    const task = await fixtures.disciplineTask.findFirst({
      where: { studentId: f.students[0].id, threshold: 10, kind: "ACTION" },
    });
    expect(task).toBeTruthy();
    expect(task.dueAt).toBeTruthy();
    const body = {
      classId: f.classes[0].id,
      studentId: f.students[0].id,
      sourceId: task.id,
      kind: "TASK_STEP",
      version: task.version,
      requestKey: randomUUID(),
      text: "Synthetic confidential family outcome",
      steps: ["notified"],
    };
    const step = await f.teacherAgent.send("/homeroom/entries", "POST", body);
    expect(step.status, JSON.stringify(step.data)).toBe(201);
    expect(
      (
        await f.teacherAgent.send("/homeroom/entries", "POST", {
          ...body,
          requestKey: randomUUID(),
        })
      ).status,
    ).toBe(409);
    const done = {
      ...body,
      kind: "TASK_DONE",
      version: task.version + 1,
      requestKey: randomUUID(),
      steps: ["notified", "conversation", "meeting"],
      meetingAt: new Date(Date.now() - 3600000).toISOString(),
      participants: "Synthetic parent and pupil",
      notifyDeputy: true,
    };
    expect(
      (
        await f.teacherAgent.send("/homeroom/entries", "POST", {
          ...done,
          requestKey: randomUUID(),
          steps: ["notified"],
        })
      ).status,
    ).toBe(400);
    const closed = await f.teacherAgent.send("/homeroom/entries", "POST", done);
    expect(closed.status, JSON.stringify(closed.data)).toBe(201);
    expect(
      (await fixtures.disciplineTask.findUnique({ where: { id: task.id } }))
        .status,
    ).toBe("DONE");
    expect(
      (await f.teacherAgent.send("/homeroom/entries", "POST", done)).data.id,
    ).toBe(closed.data.id);
    const remaining = await fixtures.disciplineTask.findFirst({
      where: { studentId: f.students[0].id, kind: "ACTION", status: "OPEN" },
    });
    await fixtures.journalTermState.create({
      data: {
        schoolId: "school",
        termId: f.term.id,
        closedAt: new Date(),
        results: [],
      },
    });
    expect(
      (
        await f.teacherAgent.send("/homeroom/entries", "POST", {
          ...body,
          sourceId: remaining.id,
          version: remaining.version,
          requestKey: randomUUID(),
        })
      ).status,
    ).toBe(409);
    const posts = await fixtures.communication.findMany({
      where: { requestKey: closed.data.id },
    });
    expect(posts).toHaveLength(1);
    expect(posts[0].body).not.toContain(done.text);
    const recipients = await fixtures.communicationRecipient.findMany({
      where: { communicationId: posts[0].id },
    });
    expect(recipients.map((r: any) => r.profileKind)).toEqual(["STAFF"]);
  });
  it("exports only the chosen homeroom with masked contacts and rejects a changed class ID or revoked export permission", async () => {
    const f = await assigned();
    await fixtures.guardian.update({
      where: { id: f.guardian.id },
      data: { phone: "+998901234567" },
    });
    const r = await f.teacherAgent.send(
      "/homeroom/export?" +
        new URLSearchParams({
          classId: f.classes[0].id,
          section: "parents",
          format: "xlsx",
        }),
    );
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    const parts = await readXlsx(r.data);
    expect(parts["xl/worksheets/sheet1.xml"]).toContain(f.guardian.firstName);
    expect(JSON.stringify(parts)).not.toContain("+998901234567");
    expect(
      (
        await f.teacherAgent.send(
          "/homeroom/export?" +
            new URLSearchParams({
              classId: f.classes[1].id,
              section: "parents",
              format: "pdf",
            }),
        )
      ).status,
    ).toBe(404);
    const criterion = await f.a.send("/discipline/criteria", "POST", {
      version: 0,
      kind: "REWARD",
      name: "Synthetic approved homeroom award",
      category: "Taqdirlash",
      points: 20,
      active: true,
      rules: { maximum: 20, givers: ["HOMEROOM", "DIRECTOR"], grades: [8] },
      reason: "Synthetic award policy",
    });
    expect(criterion.status).toBe(201);
    expect(
      (
        await f.a.send("/discipline/records", "POST", {
          requestKey: randomUUID(),
          criterionId: criterion.data.id,
          studentIds: [f.students[0].id],
          classId: f.classes[0].id,
          date: f.d,
          note: "Synthetic award source",
          duplicateConfirmed: false,
        })
      ).status,
    ).toBe(201);
    const award = await fixtures.disciplineTask.findFirst({
      where: { studentId: f.students[0].id, kind: "AWARD", status: "OPEN" },
    });
    expect(
      (
        await f.teacherAgent.send("/discipline/tasks/" + award.id, "POST", {
          version: award.version,
          status: "PROPOSED",
          reason: "Synthetic homeroom award proposal",
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await f.a.send("/discipline/tasks/" + award.id, "POST", {
          version: award.version + 1,
          status: "APPROVED",
          reason: "Synthetic director award approval",
        })
      ).status,
    ).toBe(201);
    const certificate =
      "/homeroom/export?" +
      new URLSearchParams({
        classId: f.classes[0].id,
        termId: f.term.id,
        section: "certificates",
        format: "pdf",
      });
    expect((await f.teacherAgent.send(certificate)).status).toBe(403);
    await fixtures.journalTermState.create({
      data: {
        schoolId: "school",
        termId: f.term.id,
        closedAt: new Date(),
        results: [],
      },
    });
    const pdf = await f.teacherAgent.send(certificate);
    expect(pdf.status, JSON.stringify(pdf.data)).toBe(200);
    expect(pdf.data.subarray(0, 4).toString()).toBe("%PDF");
    const role = await fixtures.securityRole.findUnique({
      where: { schoolId_key: { schoolId: "school", key: "HOMEROOM" } },
    });
    await fixtures.securityGrant.updateMany({
      where: { roleId: role.id, module: "reports" },
      data: { export: false },
    });
    const denied = await fetch(
      base +
        "/api/homeroom/export?" +
        new URLSearchParams({
          classId: f.classes[0].id,
          section: "parents",
          format: "xlsx",
        }),
      {
        headers: {
          cookie: [...f.teacherAgent.cookies]
            .map(([k, v]) => k + "=" + v)
            .join("; "),
        },
      },
    );
    expect(denied.status).toBe(403);
  });

  it("rolls an encrypted note back if mandatory audit fails and rejects writes after employment ends", async () => {
    const f = await assigned(),
      body = {
        classId: f.classes[0].id,
        studentId: f.students[0].id,
        kind: "NOTE",
        requestKey: randomUUID(),
        text: "Synthetic confidential audit rollback note",
      };
    await migration.query(
      `CREATE FUNCTION homeroom_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN('HOMEROOM_ENTRY_CREATED','HOMEROOM_EXPORTED') THEN RAISE EXCEPTION 'Synthetic homeroom audit rejected'; END IF; RETURN NEW; END $$; CREATE TRIGGER homeroom_test_audit_failure BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION homeroom_test_audit_failure()`,
    );
    try {
      const exported = await f.teacherAgent.send(
        "/homeroom/export?" +
          new URLSearchParams({
            classId: f.classes[0].id,
            section: "parents",
            format: "xlsx",
          }),
      );
      expect(exported.status).toBe(500);
      expect(exported.headers.get("content-type")).toContain("json");
      const r = await f.teacherAgent.send("/homeroom/entries", "POST", body);
      expect(r.status).toBe(500);
      expect(JSON.stringify(r.data)).not.toContain(body.text);
      expect(await fixtures.homeroomEntry.count()).toBe(0);
    } finally {
      await migration.query(
        'DROP TRIGGER homeroom_test_audit_failure ON "AuditEvent"; DROP FUNCTION homeroom_test_audit_failure()',
      );
    }
    await fixtures.schoolClass.update({
      where: { id: f.classes[0].id },
      data: { homeroomTeacherId: null },
    });
    await fixtures.scheduleLesson.delete({ where: { id: f.source.id } });
    await fixtures.classTeachingPlan.delete({ where: { id: f.plan.id } });
    await fixtures.staffProfile.update({
      where: { id: f.teacher.id },
      data: { active: false, employmentStatus: "LEFT", endDate: add(f.d, -1) },
    });
    expect((await f.teacherAgent.send("/homeroom/meta")).status).toBe(401);
    expect(
      (await f.teacherAgent.send("/homeroom/entries", "POST", body)).status,
    ).toBe(401);
  });
});


function parentPdfText(bytes: Buffer) {
  const streams: string[] = [];
  for (const m of bytes
    .toString("latin1")
    .matchAll(/\/Length (\d+) \/Filter \/FlateDecode[^]*?stream\n/g)) {
    const offset = m.index! + m[0].length;
    streams.push(
      inflateSync(bytes.subarray(offset, offset + Number(m[1]))).toString(
        "ascii",
      ),
    );
  }
  const cmap = streams.find((s) => s.includes("beginbfchar"))!,
    mapping = new Map<string, string>();
  for (const m of cmap.matchAll(/<([0-9a-f]{4})> <([0-9a-f]+)>/g)) {
    const unicode = Buffer.from(m[2], "hex");
    unicode.swap16();
    mapping.set(m[1], unicode.toString("utf16le"));
  }
  return streams
    .filter((s) => s.startsWith("BT "))
    .flatMap((s) =>
      [...s.matchAll(/<([0-9a-f]*)> Tj/g)].map((m) =>
        (m[1].match(/.{4}/g) || []).map((g) => mapping.get(g) || "").join(""),
      ),
    )
    .join("\n");
}
describe("parent portal: fresh child scope and private projections", () => {
  const url = (part: string, studentId = fixture.students[0].id, extra = {}) =>
    "/parent-portal/" +
    part +
    "?" +
    new URLSearchParams({ studentId, ...extra });
  it("rejects anonymous and every non-parent role on the complete portal surface", async () => {
    const f = fixture,
      n = new Agent();
    await n.prepare();
    for (const part of [
      "meta",
      "grades",
      "attendance",
      "schedule",
      "discipline",
      "messages",
      "finance",
      "exams",
      "security",
      "security/sessions",
      "security/logins",
    ]) {
      expect((await n.send("/parent-portal/" + part)).status).toBe(401);
      for (const a of [
        f.a,
        f.teacherAgent,
        f.student,
        f.assistant,
        f.accountant,
      ])
        expect((await a.send("/parent-portal/" + part)).status).toBe(403);
    }
  });
  it("returns only school-confirmed own children and rejects foreign IDs and unexpected query fields", async () => {
    const f = fixture,
      r = await f.parent.send("/parent-portal/meta");
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.children.map((x: any) => x.id)).toEqual([f.students[0].id]);
    expect(r.data.children[0].confirmed).toBe(true);
    for (const part of [
      "meta",
      "grades",
      "attendance",
      "schedule",
      "discipline",
      "messages",
      "finance",
      "exams",
      "security",
    ])
      expect((await f.parent.send(url(part, f.students[2].id))).status).toBe(
        404,
      );
    expect(
      (await f.parent.send("/parent-portal/meta?role=DIRECTOR")).status,
    ).toBe(400);
    expect(
      (await f.parent.send("/parent-portal/meta?studentId=invalid")).status,
    ).toBe(400);
  });
  it("uses the grading engine and excludes hidden comments, private lesson notes and peer scores", async () => {
    const f = fixture;
    await f.a.send("/journal/policies", "POST", policy());
    await seedJournal();
    const r = await f.parent.send(
      url("grades", undefined, { termId: f.term.id }),
    );
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.average).toBe(80);
    expect(r.data.marks[0].score).toBe(80);
    expect(r.data.marks[0].comment).toBe("");
    expect(
      r.data.rows.every((x: any) => x.studentId === f.students[0].id),
    ).toBe(true);
    expect(JSON.stringify(r.data)).not.toContain("Synthetic private");
    expect(JSON.stringify(r.data)).not.toContain("Private teacher note");
  });
  it("retains recorded attendance after the current class enrollment ends", async () => {
    const f=fixture;await seedJournal();await fixtures.classEnrollment.updateMany({where:{studentId:f.students[0].id},data:{endDate:add(f.d,1)}});await tick(day(add(f.d,2))+'T10:00:00Z');f.parent=await agent(f.users.PARENT.id);
    const meta=await f.parent.send('/parent-portal/meta');expect(meta.status).toBe(200);expect(meta.data.children[0].class).toBeNull();
    const d=await f.parent.send(url('attendance',undefined,{month:f.d.slice(0,7)}));expect(d.status,JSON.stringify(d.data)).toBe(200);expect(d.data.days.find((d:any)=>d.date===f.d)?.status).toBe('PRESENT');expect(d.data.absent).toBe(0);
  });
  it("keeps unknown attendance distinct, projects one pupil and serves effective timetable homework", async () => {
    const f = fixture,
      d = await open();
    await seedJournal();
    await fixtures.journalLesson.update({
      where: { id: d.lesson.id },
      data: { homework: "Synthetic parent homework" },
    });
    const a = await f.parent.send(
      url("attendance", undefined, { month: f.d.slice(0, 7) }),
    );
    expect(a.status, JSON.stringify(a.data)).toBe(200);
    expect(a.data.absent).toBe(0);
    expect(JSON.stringify(a.data)).not.toContain("Synthetic private");
    const r = await f.parent.send(url("schedule", undefined, { date: f.d }));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(
      r.data.items.some(
        (x: any) =>
          x.homework === "Synthetic parent homework" &&
          x.attendance === "PRESENT",
      ),
    ).toBe(true);
  });
  it.each(["cabinetAccess", "cabinetBlocked", "expired", "merged", "inactive"])(
    "revokes all portal projections immediately on %s",
    async (mode) => {
      const f = fixture;
      if (mode === "cabinetAccess") {
        await fixtures.studentGuardian.updateMany({
          where: { guardianId: f.guardian.id },
          data: { validTo: new Date() },
        });
        await fixtures.studentGuardian.create({
          data: {
            schoolId: "school",
            guardianId: f.guardian.id,
            studentId: f.students[0].id,
            relationship: "FATHER",
            cabinetAccess: false,
            confirmedById: f.users.DIRECTOR.id,
          },
        });
      } else if (mode === "expired")
        await fixtures.studentGuardian.updateMany({
          where: { guardianId: f.guardian.id },
          data: { validTo: new Date(Date.now() - 1) },
        });
      else if (mode === "cabinetBlocked")
        await fixtures.guardian.update({
          where: { id: f.guardian.id },
          data: { cabinetBlocked: true },
        });
      else if (mode === "inactive") {
        await fixtures.studentGuardian.updateMany({
          where: { guardianId: f.guardian.id },
          data: { validTo: new Date() },
        });
        await fixtures.guardian.update({
          where: { id: f.guardian.id },
          data: { active: false },
        });
      } else if (mode === "deleted")
        await fixtures.guardian.update({
          where: { id: f.guardian.id },
          data: { deletedAt: new Date() },
        });
      else {
        await fixtures.studentGuardian.updateMany({
          where: { guardianId: f.guardian.id },
          data: { validTo: new Date() },
        });
        const other = await fixtures.guardian.create({
          data: {
            schoolId: "school",
            lastName: "Synthetic",
            firstName: "Merged target",
          },
        });
        await fixtures.guardian.update({
          where: { id: f.guardian.id },
          data: { mergedIntoId: other.id },
        });
      }
      for (const part of [
        "grades",
        "attendance",
        "schedule",
        "discipline",
        "messages",
        "finance",
        "exams",
        "security",
      ])
        expect((await f.parent.send(url(part))).status).toBe(401);
      expect((await f.parent.send("/parent-portal/meta")).status).toBe(401);
    },
  );
  it("paginates child messages after child scoping and permits shared personal announcements only", async () => {
    const f = fixture;
    await fixtures.studentGuardian.updateMany({
      where: { guardianId: f.guardian.id },
      data: { validTo: new Date() },
    });
    await fixtures.studentGuardian.create({
      data: {
        schoolId: "school",
        guardianId: f.guardian.id,
        studentId: f.students[0].id,
        relationship: "FATHER",
        cabinetAccess: true,
        notifications: true,
        confirmedById: f.users.DIRECTOR.id,
        validFrom: new Date(Date.now() - 60000),
      },
    });
    await fixtures.studentGuardian.create({
      data: {
        schoolId: "school",
        guardianId: f.guardian.id,
        studentId: f.students[1].id,
        relationship: "FATHER",
        cabinetAccess: true,
        notifications: true,
        confirmedById: f.users.DIRECTOR.id,
        validFrom: new Date(Date.now() - 60000),
      },
    });
    for (let i = 0; i < 28; i++) {
      const child = f.students[i < 26 ? 1 : 0];
      const c = await fixtures.communication.create({
        data: {
          schoolId: "school",
          requestKey: randomUUID(),
          kind: "MESSAGE",
          channel: "PLATFORM",
          title: "Synthetic child " + child.id + " message " + i,
          body: "Synthetic child-only body",
          audience: { type: "GUARDIAN", ids: [f.guardian.id] },
          status: "PUBLISHED",
          publishAt: new Date(Date.now() - 60000),
          createdById: f.users.DIRECTOR.id,
        },
      });
      await fixtures.communicationRecipient.create({
        data: {
          schoolId: "school",
          communicationId: c.id,
          recipientKey: "GUARDIAN:" + f.guardian.id,
          profileKind: "GUARDIAN",
          profileId: f.guardian.id,
          userId: f.users.PARENT.id,
          studentIds: [child.id],
          renderedBody: "Synthetic child-only body",
        },
      });
    }
    f.parent = await agent(f.users.PARENT.id);
    const r = await f.parent.send(url("messages"));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.items).toHaveLength(2);
    expect(r.data.total).toBe(2);
    expect(r.data.hasNext).toBe(false);
    expect(
      r.data.items.every((x: any) => x.title.includes(f.students[0].id)),
    ).toBe(true);
  });
  it("shows roles without staff identities for verified student read audit", async () => {
    const f = fixture;
    await seedJournal();
    await report("students");
    const r = await f.parent.send(url("security"));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.views.length).toBeGreaterThan(0);
    expect(
      r.data.views.every(
        (x: any) =>
          Object.keys(x).sort().join(",") === "action,actorRole,createdAt",
      ),
    ).toBe(true);
    expect(JSON.stringify(r.data)).not.toContain(f.users.DIRECTOR.name);
    expect(JSON.stringify(r.data)).not.toContain(f.users.DIRECTOR.id);
  });
  it("returns and revokes only own other sessions, with no tokens or actor escalation", async () => {
    const f = fixture,
      raw = token();
    const other = await fixtures.session.create({
      data: {
        userId: f.users.PARENT.id,
        tokenHash: digest(raw),
        securityVersion: f.users.PARENT.securityVersion,
        expiresAt: new Date(Date.now() + 3600000),
        lastSeenAt: new Date(),
      },
    });
    const foreign = await fixtures.session.findFirst({
      where: { userId: f.users.TEACHER.id },
    });
    const r = await f.parent.send("/parent-portal/security/sessions");
    expect(r.status).toBe(200);
    expect(r.data.items).toHaveLength(2);
    expect(JSON.stringify(r.data)).not.toContain(raw);
    expect(JSON.stringify(r.data)).not.toContain("tokenHash");
    expect(
      (
        await f.parent.send(
          "/parent-portal/security/sessions/" + foreign!.id + "/revoke",
          "POST",
          { version: f.users.PARENT.securityVersion },
        )
      ).status,
    ).toBe(404);
    const current = r.data.items.find((x: any) => x.current);
    expect(
      (
        await f.parent.send(
          "/parent-portal/security/sessions/" + current.id + "/revoke",
          "POST",
          { version: current.version },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await f.parent.send(
          "/parent-portal/security/sessions/" + other.id + "/revoke",
          "POST",
          { version: current.version },
        )
      ).status,
    ).toBe(201);
    expect(await fixtures.session.count({ where: { id: other.id } })).toBe(0);
  });
  it("shows cabinet payments by default without granting legacy payer rights and obeys the director hide setting", async () => {
    const f = fixture;
    const old = await fixtures.studentGuardian.findFirstOrThrow({where:{guardianId:f.guardian.id,studentId:f.students[0].id,validTo:null}});
    await fixtures.studentGuardian.update({where:{id:old.id},data:{validTo:new Date()}});
    const {id,...copy}=old;
    await fixtures.studentGuardian.create({data:{...copy,financialAccess:false,validFrom:new Date(),validTo:null}});
    f.parent=await agent(f.users.PARENT.id);
    expect((await f.parent.send(url("finance"))).status).toBe(200);
    expect((await f.parent.send('/parent-portal/meta')).data.children[0].financialAccess).toBe(true);
    expect((await f.parent.send('/finance/accounts/'+f.students[0].id)).status).toBe(404);
    expect((await f.parent.send(url('finance',f.students[2].id))).status).toBe(404);
    const body={key:randomUUID(),reason:'Synthetic director cabinet payment visibility',dueDay:5,parentPaymentsVisible:false,version:0};
    const hidden=await f.a.send('/finance/policy','POST',body);expect(hidden.status,JSON.stringify(hidden.data)).toBe(201);
    expect(hidden.data.parentPaymentsVisible).toBe(false);
    expect((await f.parent.send(url('finance'))).status).toBe(403);
    expect((await f.parent.send('/parent-portal/finance/export','POST',{studentId:f.students[0].id,kind:'finance',reason:'Synthetic hidden payment history'})).status).toBe(403);
    for(const kind of ['receipt','contract'])expect((await f.parent.send('/parent-portal/'+kind,'POST',{studentId:f.students[0].id,kind,id:randomUUID(),reason:'Synthetic hidden personal document'})).status).toBe(403);
    const meta=await f.parent.send('/parent-portal/meta');expect(meta.data.children[0].financialAccess).toBe(false);expect(meta.data.permissions.finance).toBe(false);
    expect((await f.a.send('/finance/policy','POST',{...body,key:randomUUID(),parentPaymentsVisible:true,version:1})).status).toBe(201);
    expect((await f.parent.send(url('finance'))).status).toBe(200);
    expect((await fixtures.studentGuardian.findFirstOrThrow({where:{guardianId:f.guardian.id,studentId:f.students[0].id,validTo:null}})).financialAccess).toBe(false);
  });
  it('lets only the director change cabinet payment visibility with version, CSRF and idempotency checks',async()=>{
    const f=fixture,body={key:randomUUID(),reason:'Synthetic director payment policy',dueDay:7,version:0,parentPaymentsVisible:false};
    for(const actor of [f.parent,f.student,f.teacherAgent,f.assistant,f.accountant])expect((await actor.send('/finance/policy','POST',body)).status).toBe(403);
    expect((await f.a.send('/finance/policy','POST',body,{'x-csrf-token':''})).status).toBe(403);
    expect((await f.a.send('/finance/policy','POST',{...body,userId:f.users.PARENT.id})).status).toBe(400);
    expect((await f.a.send('/finance/policy','POST',{...body,parentPaymentsVisible:'false'})).status).toBe(400);
    const r=await f.a.send('/finance/policy','POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);
    const replay=await f.a.send('/finance/policy','POST',body);expect(replay.status).toBe(201);expect(replay.data.version).toBe(1);
    expect((await f.a.send('/finance/policy','POST',{...body,key:randomUUID(),parentPaymentsVisible:true})).status).toBe(409);
    const keep=await f.a.send('/finance/policy','POST',{key:randomUUID(),reason:'Synthetic due date only update',dueDay:9,version:1});expect(keep.status).toBe(201);expect(keep.data.parentPaymentsVisible).toBe(false);
    expect((await f.a.send('/finance/catalog')).data.policy.parentPaymentsVisible).toBe(false);
    const audits=await fixtures.auditEvent.findMany({where:{action:'FINANCE_POLICY_CHANGED',actorId:f.users.DIRECTOR.id}});expect(audits.filter(a=>typeof a.after?.parentPaymentsVisible==='boolean')).toHaveLength(2);
  });
  it('rolls cabinet visibility back when the mandatory financial policy audit fails',async()=>{
    const f=fixture;
    await migration.query(`CREATE FUNCTION parent_payment_policy_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='FINANCE_POLICY_CHANGED' THEN RAISE EXCEPTION 'Synthetic audit failure';END IF;RETURN NEW;END $$;CREATE TRIGGER parent_payment_policy_fail BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION parent_payment_policy_fail()`);
    try{const r=await f.a.send('/finance/policy','POST',{key:randomUUID(),reason:'Synthetic required policy audit',dueDay:5,version:0,parentPaymentsVisible:false});expect(r.status).toBe(500);expect(await fixtures.financePolicy.count()).toBe(0);expect((await f.parent.send('/parent-portal/meta')).data.children[0].financialAccess).toBe(true);}finally{await migration.query('DROP TRIGGER parent_payment_policy_fail ON "AuditEvent";DROP FUNCTION parent_payment_policy_fail()')}
  });
  it('retains explicit financial field restrictions when cabinet payment visibility is enabled',async()=>{
    const f=fixture;expect((await f.parent.send(url('finance'))).status).toBe(200);
    const role=await fixtures.securityRole.findUniqueOrThrow({where:{schoolId_key:{schoolId:'school',key:'PARENT'}}}),grant=await fixtures.securityGrant.findUniqueOrThrow({where:{roleId_module:{roleId:role.id,module:'finance'}}});
    await fixtures.securityGrant.update({where:{id:grant.id},data:{fields:{...grant.fields,debt:'HIDDEN'}}});
    const headers={cookie:[...f.parent.cookies].map(([k,v])=>k+'='+v).join('; ')};
    expect((await fetch(base+'/api'+url('finance'),{headers})).status).toBe(403);
    const meta=await fetch(base+'/api/parent-portal/meta',{headers});expect(meta.status).toBe(200);const d=await meta.json();expect(d.permissions.finance).toBe(false);expect(d.children[0].financialAccess).toBe(false);
  });
  it("serves exact discounted finance and sanitized receipts/contracts behind financial proof", async () => {
    const f = fixture,
      C = (b: any) => ({
        key: randomUUID(),
        reason: "Synthetic parent finance setup",
        ...b,
      });
    async function fin(path: string, b: any) {
      const r = await f.a.send("/finance" + path, "POST", C(b));
      expect(r.status, JSON.stringify(r.data)).toBe(201);
      return r.data;
    }
    const service = await fin("/services", {
      code: "PARENT_TUITION",
      name: "Synthetic tuition",
    });
    await fin("/tariffs", {
      serviceId: service.id,
      amount: "2000000.01",
      startMonth: f.d.slice(0, 7),
    });
    const contract = await fin("/contracts", {
      studentId: f.students[0].id,
      academicYearId: f.year.id,
      payerId: f.guardian.id,
      billMonths: [f.d.slice(0, 7)],
      serviceIds: [service.id],
    });
    await fin("/discounts", {
      contractId: contract.contract.id,
      serviceId: service.id,
      kind: "PERCENT",
      value: "10",
      fromMonth: f.d.slice(0, 7),
      toMonth: f.d.slice(0, 7),
    });
    const gen = await fin("/invoices/generate", {
        contractIds: [contract.contract.id],
        month: f.d.slice(0, 7),
      }),
      invoice = gen.items[0];
    await fin("/invoices/issue", {
      invoices: [{ id: invoice.id, version: invoice.version }],
    });
    const privateReference = "SYN_PRIVATE_BANK_REFERENCE";
    const privateNote = "SYN_PRIVATE_FINANCE_NOTE";
    const paymentInput = {
      studentId: f.students[0].id,
      payerName: "Synthetic payer",
      amount: "500000.00",
      date: f.d,
      method: "BANK",
      reference: privateReference,
      note: privateNote,
      confirmed: true,
      allocations: [{ invoiceId: invoice.id, amount: "500000.00" }],
    };
    const refused = await f.a.send("/finance/payments", "POST", C({
      ...paymentInput,
      reference: "8600000000000000",
    }));
    expect(refused.status, JSON.stringify(refused.data)).toBe(400);
    expect(refused.data.code).toBe("FINANCE_CARD_NUMBER");
    expect(await fixtures.financeOperation.count({
      where: { studentId: f.students[0].id, kind: "PAYMENT" },
    })).toBe(0);
    const payment = await fin("/payments", paymentInput);
    expect(await fixtures.financeOperation.findUnique({ where: { id: payment.id } }))
      .toMatchObject({ reference: privateReference, note: privateNote });
    const raw = await fetch(base + "/api" + url("finance"), {
      headers: {
        cookie: [...f.parent.cookies].map(([k, v]) => k + "=" + v).join("; "),
      },
    });
    expect(raw.status).toBe(403);
    expect((await raw.json()).code).toBe("SECURITY_STEP_UP_REQUIRED");
    const r = await f.parent.send(url("finance"));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.invoices[0].net).toBe("1800000.01");
    expect(r.data.invoices[0].balance).toBe("1300000.01");
    expect(r.data.balance.debt).toBe("1300000.01");
    expect(r.data.funding[0].amount).toBe("500000.00");
    expect(r.data.funding[0].periods).toEqual([f.d.slice(0,7)]);expect(r.data.funding[0].paidAt).toBeTruthy();
    const history = await f.parent.send("/parent-portal/finance/export", "POST", {
      studentId: f.students[0].id,
      kind: "finance",
      reason: "Synthetic own payment history",
    });
    expect(history.status, JSON.stringify(Buffer.isBuffer(history.data) ? { bytes: history.data.length } : history.data)).toBe(201);
    expect(parentPdfText(history.data)).not.toContain(privateReference);
    expect(parentPdfText(history.data)).not.toContain(privateNote);
    expect(JSON.stringify(r.data)).not.toContain(privateReference);
    expect(JSON.stringify(r.data)).not.toContain(privateNote);
    expect(JSON.stringify(r.data.contracts)).not.toContain("payerId");
    const legacy = await f.parent.send("/finance/receipts/" + payment.id);
    expect(legacy.status).toBe(200);
    expect(parentPdfText(legacy.data)).not.toContain(privateReference);
    expect(parentPdfText(legacy.data)).not.toContain(privateNote);
    const ownLink=await fixtures.studentGuardian.findFirstOrThrow({where:{guardianId:f.guardian.id,studentId:f.students[0].id,validTo:null}});
    await fixtures.studentGuardian.update({where:{id:ownLink.id},data:{validTo:new Date()}});const {id:oldLinkId,...ownCopy}=ownLink;
    await fixtures.studentGuardian.create({data:{...ownCopy,financialAccess:false,validFrom:new Date(),validTo:null}});f.parent=await agent(f.users.PARENT.id);
    expect((await f.parent.send(url('finance'))).data.invoices[0].balance).toBe('1300000.01');
    for (const [kind, id] of [
      ["receipt", payment.id],
      ["contract", contract.contract.id],
    ]) {
      const d = await f.parent.send("/parent-portal/" + kind, "POST", {
        kind,
        id,
        studentId: f.students[0].id,
        reason: "Synthetic own financial document",
      });
      expect(d.status, JSON.stringify(d.data)).toBe(201);
      expect(d.data.subarray(0, 5).toString()).toBe("%PDF-");
      const text = parentPdfText(d.data);
      expect(text).not.toContain(privateReference);
      expect(text).not.toContain(privateNote);
      expect(text).not.toContain(f.users.DIRECTOR.name);
      expect(text).toContain(f.students[0].studentNo);
    }
    expect(
      (
        await f.parent.send("/parent-portal/receipt", "POST", {
          kind: "receipt",
          id: payment.id,
          studentId: f.students[2].id,
          reason: "Synthetic wrong child",
        })
      ).status,
    ).toBe(404);
  });
  it("honors denied grade fields and module grants in fresh requests without creating alternative read paths", async () => {
    const f = fixture;
    await f.parent.send(url("grades"));
    const role = await fixtures.securityRole.findUnique({
      where: { schoolId_key: { schoolId: "school", key: "PARENT" } },
    });
    const grant = await fixtures.securityGrant.findUnique({
      where: { roleId_module: { roleId: role.id, module: "grades" } },
    });
    await fixtures.securityGrant.update({
      where: { id: grant.id },
      data: { fields: { ...grant.fields, grade: "HIDDEN" } },
    });
    const headers = {
      cookie: [...f.parent.cookies].map(([k, v]) => k + "=" + v).join("; "),
    };
    let response = await fetch(base + "/api" + url("grades"), { headers });
    expect(response.status).toBe(403);
    const meta = await fetch(base + "/api/parent-portal/meta", { headers });
    expect(meta.status).toBe(200);
    expect((await meta.json()).permissions.grades).toBe(false);
  });
  it("exports only own quarter PDF and rolls back on audit failure", async () => {
    const f = fixture;
    await seedJournal();
    const b = {
      studentId: f.students[0].id,
      termId: f.term.id,
      kind: "grades",
      reason: "Synthetic own personal PDF",
    };
    let r = await f.parent.send("/parent-portal/grades/export", "POST", b);
    expect(
      r.status,
      Buffer.isBuffer(r.data)
        ? r.data.toString().slice(0, 50)
        : JSON.stringify(r.data),
    ).toBe(201);
    expect(r.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect(
      (
        await f.parent.send("/parent-portal/grades/export", "POST", {
          ...b,
          studentId: f.students[2].id,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await f.parent.send("/parent-portal/grades/export", "POST", {
          ...b,
          kind: "receipt",
        })
      ).status,
    ).toBe(403);
    await migration.query(
      `CREATE FUNCTION parent_document_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='PARENT_PERSONAL_DOCUMENT' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER parent_document_fail BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION parent_document_fail()`,
    );
    try {
      r = await f.parent.send("/parent-portal/grades/export", "POST", b);
      expect(r.status).toBe(500);
      expect(Buffer.isBuffer(r.data)).toBe(false);
    } finally {
      await migration.query(
        'DROP TRIGGER parent_document_fail ON "AuditEvent"; DROP FUNCTION parent_document_fail()',
      );
    }
  });
  it('exports the selected child schedule, attendance and exams without foreign IDs or private lesson fields',async()=>{
    const f=fixture;await seedJournal();const n=new Agent();await n.prepare();
    for(const kind of ['schedule','attendance','exams']){
      const body={kind,studentId:f.students[0].id,date:f.d,month:f.d.slice(0,7),reason:'Synthetic private parent design export'};
      expect((await n.send('/parent-portal/'+kind+'/export','POST',body)).status).toBe(401);
      expect((await f.teacherAgent.send('/parent-portal/'+kind+'/export','POST',body)).status).toBe(403);
      const r=await f.parent.send('/parent-portal/'+kind+'/export','POST',body);expect(r.status,JSON.stringify(Buffer.isBuffer(r.data)?{bytes:r.data.length}:r.data)).toBe(201);expect(r.headers.get('cache-control')).toContain('no-store');
      if(kind==='attendance'){expect(r.data.subarray(0,2).toString()).toBe('PK');expect(Object.values(await readXlsx(r.data)).join(' ')).not.toContain(f.students[2].studentNo);}
      else {expect(r.data.subarray(0,5).toString()).toBe('%PDF-');expect(parentPdfText(r.data)).not.toContain('SYN_PRIVATE');}
      expect((await f.parent.send('/parent-portal/'+kind+'/export','POST',{...body,studentId:f.students[2].id})).status).toBe(404);
      expect((await f.parent.send('/parent-portal/'+kind+'/export','POST',{...body,kind:'finance'})).status).toBe(403);
    }
  });
  it('keeps child-link requests separate from access grants and handles replay, CSRF and actor injection',async()=>{
    const f=fixture,b={requestKey:randomUUID(),childLabel:'Synthetic requested child',note:'Synthetic school confirmation required'},before=await fixtures.studentGuardian.count();
    expect((await f.teacherAgent.send('/parent-portal/profile/link-request','POST',b)).status).toBe(403);
    expect((await f.parent.send('/parent-portal/profile/link-request','POST',b,{'x-csrf-token':''})).status).toBe(403);
    expect((await f.parent.send('/parent-portal/profile/link-request','POST',{...b,userId:f.users.DIRECTOR.id})).status).toBe(400);
    const r=await f.parent.send('/parent-portal/profile/link-request','POST',b);expect(r.status,JSON.stringify(r.data)).toBe(201);
    expect((await f.parent.send('/parent-portal/profile/link-request','POST',b)).status).toBe(201);
    expect((await f.parent.send('/parent-portal/profile/link-request','POST',{...b,childLabel:'Changed request'})).status).toBe(409);
    expect(await fixtures.studentGuardian.count()).toBe(before);
    expect(await fixtures.parentActivity.count({where:{guardianId:f.guardian.id,action:{startsWith:'Farzand ulash so‘rovi:'}}})).toBe(1);
  });
  it('marks only selected-child messages as read and leaves another linked child unread',async()=>{
    const f=fixture;await fixtures.studentGuardian.updateMany({where:{guardianId:f.guardian.id,validTo:null},data:{validTo:new Date()}});
    for(const child of f.students.slice(0,2))await fixtures.studentGuardian.create({data:{schoolId:'school',guardianId:f.guardian.id,studentId:child.id,relationship:'FATHER',cabinetAccess:true,notifications:true,confirmedById:f.users.DIRECTOR.id,validFrom:new Date(Date.now()-60000)}});
    const receipts=[];for(const child of f.students.slice(0,2)){
      const c=await fixtures.communication.create({data:{schoolId:'school',requestKey:randomUUID(),kind:'MESSAGE',channel:'PLATFORM',title:'Synthetic child message',body:'Synthetic child-only text',audience:{type:'GUARDIAN',ids:[f.guardian.id]},status:'PUBLISHED',publishAt:new Date(Date.now()-60000),createdById:f.users.DIRECTOR.id}});
      receipts.push(await fixtures.communicationRecipient.create({data:{schoolId:'school',communicationId:c.id,recipientKey:'GUARDIAN:'+f.guardian.id,profileKind:'GUARDIAN',profileId:f.guardian.id,userId:f.users.PARENT.id,studentIds:[child.id],renderedBody:'Synthetic child-only text'}}));
    }
    f.parent=await agent(f.users.PARENT.id);
    const r=await f.parent.send('/parent-portal/messages/read-all','POST',{studentId:f.students[0].id});expect(r.status,JSON.stringify(r.data)).toBe(201);expect(r.data.marked).toBe(1);
    expect((await fixtures.communicationRecipient.findUnique({where:{id:receipts[0].id}})).readAt).not.toBeNull();
    expect((await fixtures.communicationRecipient.findUnique({where:{id:receipts[1].id}})).readAt).toBeNull();
    expect((await f.parent.send('/parent-portal/messages/read-all','POST',{studentId:f.students[2].id})).status).toBe(404);
  });
  it('returns role-only view counts and own login history, then logs out only the parent own devices',async()=>{
    const f=fixture,teacherSession=await fixtures.session.findFirst({where:{userId:f.users.TEACHER.id}});
    const own=await f.parent.send('/parent-portal/security/logins');expect(own.status,JSON.stringify(own.data)).toBe(200);expect(JSON.stringify(own.data)).not.toMatch(/passwordHash|tokenHash|actorName|ipHash/);
    expect((await f.teacherAgent.send('/parent-portal/security/logins')).status).toBe(403);
    const device=await fixtures.securityDevice.create({data:{schoolId:'school',userId:f.users.PARENT.id,tokenHash:digest(token()),label:'Synthetic own parent device',lastUsedAt:new Date(),expiresAt:new Date(Date.now()+3600000)}});
    f.parent=await agent(f.users.PARENT.id);
    expect((await f.parent.send('/parent-portal/meta')).status).toBe(200);
    const r=await f.parent.send('/parent-portal/security/logout-all','POST',{});expect(r.status,JSON.stringify(r.data)).toBe(201);
    expect(await fixtures.session.count({where:{userId:f.users.PARENT.id}})).toBe(0);expect(await fixtures.session.count({where:{id:teacherSession.id}})).toBe(1);
    expect((await fixtures.securityDevice.findUnique({where:{id:device.id}})).revokedAt).not.toBeNull();expect((await f.parent.send('/parent-portal/meta')).status).toBe(401);
  });

});

describe('deputy portal: academic oversight, school scope and audited decisions',()=>{
 async function deputy(){const f=fixture;const staff=await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'SYN_OIBDO',lastName:'Synthetic',firstName:'Deputy',kind:'STAFF',staffType:'OIBDO',position:'O‘quv ishlari bo‘yicha o‘rinbosar',startDate:f.start}});await fixtures.journalPermission.create({data:{userId:f.users.ASSISTANT.id,schoolId:'school',canRead:true,canExport:true,canReopen:true}});f.assistant=await agent(f.users.ASSISTANT.id);return {...f,deputyStaff:staff}}
 async function correction(f:any){const lesson=await open(f),body={lessonId:lesson.lesson.id,requestKey:randomUUID(),reason:'Synthetic teacher correction request'},r=await f.teacherAgent.send('/journal/correction-requests','POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);return {lesson,body,id:r.data.id}}
 it('loads the school identity from the same database source and class-sorted pupils without financial or private staff fields',async()=>{
  const f=await deputy();await fixtures.school.update({where:{id:'school'},data:{name:'Synthetic renamed school',shortName:'SYN School'}});await seedJournal();
  const m=await f.assistant.send('/deputy/meta');expect(m.status,JSON.stringify(m.data)).toBe(200);expect(m.data.school.name).toBe('Synthetic renamed school');expect(m.data.profile.staffType).toBe('OIBDO');
  const pupils=await f.assistant.send('/deputy/students');expect(pupils.status,JSON.stringify(pupils.data)).toBe(200);expect(pupils.data.items.length).toBe(3);expect(pupils.data.items.map((p:any)=>p.classCode)).toEqual([...pupils.data.items.map((p:any)=>p.classCode)].sort());expect(pupils.data.items.find((p:any)=>p.id===f.students[0].id).average).toBe(80);
  const teachers=await f.assistant.send('/deputy/teachers');expect(teachers.status,JSON.stringify(teachers.data)).toBe(200);const encoded=JSON.stringify(teachers.data);for(const key of ['passwordHash','phone','salary','document','totp','privateNote'])expect(encoded).not.toContain(key);
  const contacts=await f.assistant.send('/deputy/students/'+f.students[0].id+'/contacts');expect(contacts.status,JSON.stringify(contacts.data)).toBe(200);expect(contacts.data.items[0].name).toContain('Synthetic');expect(contacts.data.items[0].phone).not.toMatch(/^\+?998\d{9}$/);
 });
 it('rejects unauthenticated, wrong-role, ordinary assistants and MMIBDO callers on every new deputy data route',async()=>{
  const f=fixture,paths=['meta','home','students','teachers','journal','attendance','risks','approvals','history','exams','sessions'];for(const path of paths){expect((await new Agent().send('/deputy/'+path)).status).toBe(401);for(const who of [f.a,f.teacherAgent,f.parent,f.student,f.accountant,f.assistant])expect((await who.send('/deputy/'+path)).status,'role '+path).toBe(403)}
  await fixtures.staffProfile.updateMany({where:{userId:f.users.ASSISTANT.id},data:{staffType:'MMIBDO'}});f.assistant=await agent(f.users.ASSISTANT.id);expect((await f.assistant.send('/deputy/meta')).status).toBe(403);
 });
 it('returns real attendance and journal statistics and rejects inactive-year and unknown filter IDs',async()=>{
  const f=await deputy();await seedJournal();const a=await f.assistant.send('/deputy/attendance?date='+f.d);expect(a.status,JSON.stringify(a.data)).toBe(200);expect(a.data.summary.present).toBe(1);expect(a.data.classes.find((c:any)=>c.id===f.classes[0].id).present).toBe(1);
  const j=await f.assistant.send('/deputy/journal?month='+f.d.slice(0,7));expect(j.status,JSON.stringify(j.data)).toBe(200);expect(j.data.summary.total).toBeGreaterThan(0);
  const h=await f.assistant.send('/deputy/home');expect(h.status,JSON.stringify(h.data)).toBe(200);expect(h.data).not.toHaveProperty('finance');expect(h.data.attendance.summary.present).toBe(1);
  const foreignYear=await fixtures.academicYear.create({data:{schoolId:'school',name:'Synthetic historical year',startDate:new Date('2024-09-01'),endDate:new Date('2025-08-31'),status:'DRAFT'}}),foreignClass=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:foreignYear.id,grade:8,label:'Z',code:'8Z',shift:'MORNING',capacity:30}});expect((await f.assistant.send('/deputy/students?classId='+foreignClass.id)).status).toBe(404);
  for(const path of ['students','teachers','attendance','journal','risks'])expect((await f.assistant.send('/deputy/'+path+'?classId='+randomUUID())).status).toBe(404);
 });
 it('keeps module/grade-field revocation effective inside composite home and queue reads',async()=>{
  const f=await deputy();await seedJournal();await f.assistant.send('/deputy/journal');
  const role=await fixtures.securityRole.findUniqueOrThrow({where:{schoolId_key:{schoolId:'school',key:'DEPUTY'}}});await fixtures.securityGrant.updateMany({where:{roleId:role.id,module:'grades'},data:{fields:{grade:'HIDDEN'}}});
  const headers={cookie:[...f.assistant.cookies].map(([k,v])=>k+'='+v).join('; ')};
  expect((await fetch(base+'/api/deputy/journal',{headers})).status).toBe(403);expect((await fetch(base+'/api/deputy/teachers',{headers})).status).toBe(403);
  const h=await fetch(base+'/api/deputy/home',{headers}),data=await h.json();expect(h.status).toBe(200);expect(data.journal).toBeNull();
 });
 it('denies finance and personnel-account access even if old delegated finance/staff permissions exist',async()=>{
  const f=await deputy();await fixtures.financePermission.create({data:{userId:f.users.ASSISTANT.id,schoolId:'school',canRead:true,canWrite:true,canExport:true}});await fixtures.staffAccessPermission.create({data:{userId:f.users.ASSISTANT.id,schoolId:'school',canRead:true,canManage:true}});
  for(const path of ['/finance/catalog','/finance/desk/access','/finance/imports/catalog','/reports/data?section=finance','/staff/office/accounts','/staff/hub/meta'])expect((await f.assistant.send(path)).status,path).toBe(403);
  expect((await f.assistant.send('/students','POST',{firstName:'Forged'})).status).not.toBe(201);
 });
 it('does not change MMIBDO finance permission behavior when the academic-only cabinet is added',async()=>{
  const f=await deputy();await fixtures.staffProfile.update({where:{id:f.deputyStaff.id},data:{staffType:'MMIBDO'}});await fixtures.financePermission.create({data:{userId:f.users.ASSISTANT.id,schoolId:'school',canRead:true}});f.assistant=await agent(f.users.ASSISTANT.id);expect((await f.assistant.send('/finance/catalog')).status).toBe(200);expect((await f.assistant.send('/deputy/meta')).status).toBe(403);
 });
 it('creates one scoped teacher request, approves a temporary grant atomically and rejects stale decisions',async()=>{
  const f=await deputy(),q=await correction(f),replay=await f.teacherAgent.send('/journal/correction-requests','POST',q.body);expect(replay.status).toBe(201);expect(replay.data.id).toBe(q.id);expect(await fixtures.journalCorrectionRequest.count()).toBe(1);
  const pending=await f.assistant.send('/deputy/approvals');expect(pending.status,JSON.stringify(pending.data)).toBe(200);expect(pending.data.items.find((x:any)=>x.id===q.id).kind).toBe('journal');
  const b={version:0,decision:'APPROVED',hours:3,reason:'Synthetic bounded correction grant'},r=await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',b);expect(r.status,JSON.stringify(r.data)).toBe(201);const saved=await fixtures.journalCorrectionRequest.findUniqueOrThrow({where:{id:q.id}});expect(saved.state).toBe('APPROVED');const grant=await fixtures.journalGrant.findUniqueOrThrow({where:{id:saved.grantId}});expect(grant.lessonId).toBe(q.lesson.lesson.id);expect(grant.userId).toBe(f.users.TEACHER.id);expect(grant.expiresAt.getTime()-Date.now()).toBe(3*3600000);
  expect((await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',b)).status).toBe(409);expect(await fixtures.journalGrant.count()).toBe(1);expect((await f.assistant.send('/deputy/history')).data.items.some((x:any)=>x.id===q.id)).toBe(true);
 });
 it('rejects forged request scope, wrong actor, CSRF and overposted decision fields',async()=>{
  const f=await deputy(),q=await correction(f),b={version:0,decision:'REJECTED',reason:'Synthetic rejected request'};
  expect((await f.parent.send('/journal/correction-requests','POST',q.body)).status).toBe(403);expect((await f.teacherAgent.send('/journal/correction-requests','POST',{...q.body,requestKey:randomUUID(),lessonId:randomUUID()})).status).toBe(404);
  expect((await f.teacherAgent.send('/deputy/requests/'+q.id+'/decide','POST',b)).status).toBe(403);expect((await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',b,{'x-csrf-token':''})).status).toBe(403);expect((await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',{...b,decidedById:f.users.DIRECTOR.id})).status).toBe(400);
  const r=await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',b);expect(r.status,JSON.stringify(r.data)).toBe(201);expect(await fixtures.journalGrant.count()).toBe(0);
 });
 it('rolls the approval and its grant back when mandatory audit fails',async()=>{
  const f=await deputy(),q=await correction(f);await migration.query(`CREATE FUNCTION deputy_test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='JOURNAL_CORRECTION_DECIDED' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF;RETURN NEW;END $$;CREATE TRIGGER deputy_test_audit_failure BEFORE INSERT ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION deputy_test_audit_failure()`);
  try{expect((await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',{version:0,decision:'APPROVED',reason:'Synthetic required audit'})).status).toBe(500);expect((await fixtures.journalCorrectionRequest.findUniqueOrThrow({where:{id:q.id}})).state).toBe('PENDING');expect(await fixtures.journalGrant.count()).toBe(0)}finally{await migration.query('DROP TRIGGER deputy_test_audit_failure ON "AuditEvent";DROP FUNCTION deputy_test_audit_failure()')}
 });
 it('preserves closed-quarter and revoked-employment checks for request approval',async()=>{
  const f=await deputy(),q=await correction(f);await fixtures.term.update({where:{id:f.term.id},data:{status:'CLOSED'}});expect((await f.assistant.send('/deputy/requests/'+q.id+'/decide','POST',{version:0,decision:'APPROVED',reason:'Synthetic closed quarter'})).status).not.toBe(201);expect(await fixtures.journalGrant.count()).toBe(0);
  await fixtures.staffProfile.update({where:{id:f.deputyStaff.id},data:{employmentStatus:'LEFT',active:false,endDate:new Date(f.d)}});expect((await f.assistant.send('/deputy/home')).status).toBe(401);
 });
 it('exports the actual timetable and exam schedule PDFs without financial or private notes',async()=>{
  const f=await deputy();await seedJournal();for(const[path,body]of [['/deputy/timetable/pdf',{yearId:f.year.id,classId:f.classes[0].id}],['/deputy/exams/export',{date:f.d}]]){const r=await f.assistant.send(path as string,'POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);expect(r.data.subarray(0,5).toString()).toBe('%PDF-');expect(parentPdfText(r.data)).not.toContain('Private teacher note')}
  expect((await f.assistant.send('/deputy/timetable/pdf','POST',{yearId:f.year.id,classId:randomUUID()})).status).toBe(404);
 });
 it('previews timetable conflicts on the server without writing a draft and rejects stale, forged and wrong-role requests',async()=>{
  const f=await deputy();await fixtures.classTeachingPlan.update({where:{id:f.plan.id},data:{weeklyHours:1}});
  const board=await f.assistant.send('/timetable/board','POST',{yearId:f.year.id,termId:f.term.id});expect(board.status,JSON.stringify(board.data)).toBe(201);
  const body={yearId:f.year.id,termId:f.term.id,version:board.data.version,baseHash:board.data.baseHash,entries:board.data.entries};expect(body.entries).toHaveLength(1);
  const cookies=[...f.assistant.cookies].map(([k,v])=>k+'='+v).join('; '),summary=await fetch(base+'/api/substitutions/report',{method:'POST',headers:{cookie:cookies,origin:process.env.APP_ORIGIN!,'content-type':'application/json','x-csrf-token':f.assistant.cookies.get('maktab_csrf')!},body:JSON.stringify({date:f.d})});expect(summary.status,await summary.clone().text()).toBe(201);
  const before=await fixtures.timetableDraft.count(),valid=await f.assistant.send('/timetable/preview','POST',body);expect(valid.status,JSON.stringify(valid.data)).toBe(201);expect(valid.data.issues.filter((i:any)=>i.kind==='ERROR')).toHaveLength(0);
  const duplicate={...body,entries:[...body.entries,{...body.entries[0],id:randomUUID()}]},bad=await f.assistant.send('/timetable/preview','POST',duplicate);expect(bad.status).toBe(201);expect(bad.data.issues.some((i:any)=>i.kind==='ERROR')).toBe(true);expect(await fixtures.timetableDraft.count()).toBe(before);
  expect((await f.assistant.send('/timetable/preview','POST',{...body,version:99})).status).toBe(409);expect((await f.assistant.send('/timetable/preview','POST',{...body,schoolId:'school'})).status).toBe(400);expect((await f.teacherAgent.send('/timetable/preview','POST',body)).status).toBe(403);expect((await f.assistant.send('/timetable/preview','POST',body,{'x-csrf-token':''})).status).toBe(403);
 });
 it('only lists and revokes the deputy’s own device sessions',async()=>{
  const f=await deputy(),other=await fixtures.session.create({data:{userId:f.users.ASSISTANT.id,tokenHash:digest(token()),securityVersion:f.users.ASSISTANT.securityVersion,lastSeenAt:new Date(),expiresAt:new Date(Date.now()+3600000)}}),foreign=await fixtures.session.findFirstOrThrow({where:{userId:f.users.TEACHER.id}}),sessions=await f.assistant.send('/deputy/sessions');expect(sessions.status,JSON.stringify(sessions.data)).toBe(200);expect(sessions.data.items.every((s:any)=>s.id!==foreign.id)).toBe(true);expect(JSON.stringify(sessions.data)).not.toContain('tokenHash');expect((await f.assistant.send('/deputy/sessions/'+foreign.id+'/revoke','POST',{version:f.users.ASSISTANT.securityVersion})).status).toBe(404);expect((await f.assistant.send('/deputy/sessions/'+other.id+'/revoke','POST',{version:f.users.ASSISTANT.securityVersion})).status).toBe(201);expect(await fixtures.session.count({where:{id:other.id}})).toBe(0);
 });
});

// The deputy creates a paper exam through the existing audited exam workflow.
describe('deputy exam scheduling',()=>{
 it('previews and creates a real scoped paper exam, saves its grading deadline and exposes it in the weekly schedule',async()=>{
  const f=fixture;await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'SYNEXAMDEPUTY',lastName:'Synthetic',firstName:'Deputy',kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:f.start}});f.assistant=await agent(f.users.ASSISTANT.id);
  const body={requestKey:randomUUID(),name:'Synthetic deputy control',kind:'INTERIM',purpose:'CONTROL',mode:'PAPER',academicYearId:f.year.id,termId:f.term.id,subjectId:f.subject.id,startsAt:f.d+'T16:00:00+05:00',endsAt:f.d+'T17:00:00+05:00',duration:60,roomId:f.room.id,invigilatorId:f.teacher.id,selection:'NONE',publishNow:true,visibility:'PUBLISHED',scopes:[{sourceId:f.plan.id}],reason:'Synthetic academic exam plan',gradingDeadline:f.d+'T23:59:00+05:00'};
  const preview=await f.assistant.send('/exam-studio/preview','POST',body);expect(preview.status,JSON.stringify(preview.data)).toBe(201);expect(preview.data.maxPoints).toBe(100);
  const r=await f.assistant.send('/exam-studio/create','POST',body);expect(r.status,JSON.stringify(r.data)).toBe(201);const e=await fixtures.exam.findUniqueOrThrow({where:{id:r.data.id}});expect(e.status).toBe('PLANNED');expect(e.settings.gradingDeadline).toBe(body.gradingDeadline);
  const d=await f.assistant.send('/deputy/exams?date='+f.d);expect(d.status,JSON.stringify(d.data)).toBe(200);expect(d.data.items.find((x:any)=>x.id===e.id).classes).toContain(f.classes[0].code);expect(JSON.stringify(d.data)).not.toContain('answerData');
  expect((await f.assistant.send('/exam-studio/create','POST',body)).data.id).toBe(e.id);expect(await fixtures.exam.count()).toBe(1);
  expect((await f.assistant.send('/exam-studio/preview','POST',{...body,requestKey:randomUUID(),gradingDeadline:f.d+'T15:00:00+05:00'})).status).toBe(400);
 });
});

describe('shared authenticated school identity',()=>{
 it('refreshes the same database identity for every authenticated role and rejects arbitrary school selectors',async()=>{
  const f=fixture,branding=require('../apps/api/dist/branding');const red=await branding.brandImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>'),'square'),blue=await branding.brandImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="blue"/></svg>'),'square');
  await fixtures.school.update({where:{id:'school'},data:{name:'Synthetic shared renamed identity',shortName:'SYN',logoSquare:new Uint8Array(red.bytes)}});
  for(const who of [f.a,f.assistant,f.teacherAgent,f.parent,f.student,f.accountant]){const r=await who.send('/school/identity');expect(r.status,JSON.stringify(r.data)).toBe(200);expect(r.data.name).toBe('Synthetic shared renamed identity');const logo=await who.send('/school/identity/logo?kind=square');expect(logo.status).toBe(200);expect(Buffer.from(logo.data).equals(red.bytes)).toBe(true);expect(Buffer.from(logo.data).equals(blue.bytes)).toBe(false)}
  expect((await f.a.send('/school/identity/logo?kind=square&schoolId=foreign_identity')).status).toBe(400);expect((await new Agent().send('/school/identity/logo?kind=square')).status).toBe(401);
  await fixtures.school.update({where:{id:'school'},data:{name:'Synthetic second renamed identity',logoSquare:new Uint8Array(blue.bytes),version:{increment:1}}});const changed=await f.teacherAgent.send('/school/identity'),changedLogo=await f.teacherAgent.send('/school/identity/logo?kind=square');expect(changed.data.name).toBe('Synthetic second renamed identity');expect(Buffer.from(changedLogo.data).equals(blue.bytes)).toBe(true);
  const publicLogo=await new Agent().send('/branding/logo?kind=square');expect(publicLogo.status).toBe(200);expect(Buffer.from(publicLogo.data).equals(blue.bytes)).toBe(true);
 });
});

describe('deputy bulletin approvals',()=>{
 it('reads the actual pending bulletin title behind row security and approves a fresh reviewed audience',async()=>{
  const f=fixture;await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'SYNQUEUEDEPUTY',lastName:'Synthetic',firstName:'Deputy',kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:f.start}});f.assistant=await agent(f.users.ASSISTANT.id);
  const link=await fixtures.studentGuardian.findFirstOrThrow({where:{guardianId:f.guardian.id,validTo:null}});await fixtures.studentGuardian.update({where:{id:link.id},data:{validTo:new Date()}});const{id:oldLinkId,...copy}=link;await fixtures.studentGuardian.create({data:{...copy,validFrom:new Date(),validTo:null,notifications:true}});
  const body={key:randomUUID(),kind:'MESSAGE',category:'URGENT',title:'Synthetic deputy queue title',body:'Synthetic reviewed urgent school notice',selector:{profileKind:'GUARDIAN',classIds:[f.classes[0].id],groupIds:[],ids:[]},sms:false,telegram:false,publishAt:new Date().toISOString(),pinned:false,banner:false,requireAck:false,version:0};
  const p=await f.teacherAgent.send('/bulletin/preview','POST',body);expect(p.status,JSON.stringify(p.data)).toBe(201);const saved=await f.teacherAgent.send('/bulletin/posts','POST',{...body,fingerprint:p.data.fingerprint});expect(saved.status,JSON.stringify(saved.data)).toBe(201);const ready=await f.teacherAgent.send('/bulletin/posts/'+saved.data.id+'/ready','POST',{});expect(ready.status).toBe(201);const sent=await f.teacherAgent.send('/bulletin/posts/'+saved.data.id+'/submit','POST',{key:randomUUID(),version:saved.data.version,reason:'Synthetic urgent notice request',fingerprint:ready.data.fingerprint});expect(sent.status,JSON.stringify(sent.data)).toBe(201);
  const queue=await f.assistant.send('/deputy/approvals');expect(queue.status,JSON.stringify(queue.data)).toBe(200);const item=queue.data.items.find((x:any)=>x.id===saved.data.id);expect(item?.title).toBe(body.title);expect(item.kind).toBe('bulletin');
  const review=await f.assistant.send('/bulletin/posts/'+item.id+'/ready','POST',{});expect(review.status).toBe(201);const r=await f.assistant.send('/bulletin/posts/'+item.id+'/approve','POST',{key:randomUUID(),version:item.version,reason:'Synthetic deputy reviewed audience',fingerprint:review.data.fingerprint});expect(r.status,JSON.stringify(r.data)).toBe(201);expect((await fixtures.bulletinPost.findUniqueOrThrow({where:{id:item.id}})).state).toBe('PUBLISHED');
 });
});

describe('deputy journal teacher/subject identity',()=>{
  it('merges cached name variations and preserves lesson totals, completion and scope',async()=>{
    const f=fixture,opened=await open(),first=await fixtures.journalLesson.update({where:{id:opened.lesson.id},data:{topic:'Completed topic'}}),{id,createdAt,version,...copy}=first;
    const {id:sourceId,...sourceCopy}=f.source,source=await fixtures.scheduleLesson.create({data:{...sourceCopy,id:randomUUID(),seriesId:randomUUID(),slotId:f.slots[1].id}});
    const second=await fixtures.journalLesson.create({data:{...copy,id:randomUUID(),seriesId:source.seriesId,sourceId:source.id,ordinal:2,startMinute:f.slots[1].startMinute,endMinute:f.slots[1].endMinute,teacherName:'Different cached teacher',subjectName:'Different cached subject',scopeName:'8B',topic:''}});
    await fixtures.journalParticipant.updateMany({where:{lessonId:first.id},data:{attendance:'PRESENT'}});
    await tick(day(add(f.d,2))+'T10:00:00Z');
    await fixtures.journalCompletion.create({data:{schoolId:'school',lessonId:first.id,teacherId:f.teacher.id,completedById:f.users.TEACHER.id,completedAt:new Date(add(f.d,2).getTime()+6*3600000)}});
    const service=app.get(require('../apps/api/dist/deputy-portal').DeputyPortalService),r={actor:f.users.DIRECTOR};
    const result=await fixtures.$transaction((tx:any)=>service.journalIn(tx,r,{month:f.d.slice(0,7),teacherId:f.teacher.id}));
    expect(result.items).toHaveLength(1);expect(result.items[0]).toMatchObject({teacherId:f.teacher.id,subjectId:f.subject.id,teacher:'Synthetic Teacher',subject:f.subject.name,total:2,missing:1,late:1,rate:50});expect(result.items[0].scope).toContain('8B');expect(result.summary).toMatchObject({total:2,missing:1,late:1,rate:50});
  });
});

describe("student cabinet: journal isolation", () => {
  it("returns own scores and homework while excluding other marks and private notes", async () => {
    const f = fixture, detail = await open(f);
    const own = saveBody(detail, f.students[0].id, 91);
    const peer = saveBody(detail, f.students[1].id, 27);
    const saved = await f.a.send("/journal/lessons/" + detail.lesson.id + "/save", "POST", {
      ...own,
      homework: "Solve the synthetic equations",
      marks: [
        { ...own.marks[0], comment: "Visible own comment", visibleComment: true },
        { ...peer.marks[0], comment: "Private peer comment", visibleComment: true },
      ],
      attendance: [
        { studentId: f.students[0].id, attendance: "PRESENT", attendanceNote: "Own private attendance note" },
        { studentId: f.students[1].id, attendance: "PRESENT", attendanceNote: "Other private attendance note" },
      ],
    });
    expect(saved.status, JSON.stringify(saved.data)).toBe(201);
    const grades = await f.student.send("/student-portal/grades?termId=" + f.term.id);
    expect(grades.status, JSON.stringify(grades.data)).toBe(200);
    expect(grades.data.marks.map((mark: any) => mark.score)).toEqual([91]);
    expect(grades.data.marks[0].comment).toBe("Visible own comment");
    expect(grades.data.homework.map((lesson: any) => lesson.homework)).toEqual(["Solve the synthetic equations"]);
    expect(JSON.stringify(grades.data)).not.toMatch(/Private peer comment|Private teacher note|private attendance note/);
    expect(JSON.stringify(grades.data)).not.toContain(f.students[1].id);
  });
});
