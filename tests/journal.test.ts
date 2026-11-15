import {domainFixtureFetch,prepareAccountantFixture} from './fixtures/studio-domain';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';
const require = createRequire(import.meta.url);
require('reflect-metadata');
const { PrismaClient } = require('@prisma/client'), { PrismaPg } = require('@prisma/adapter-pg');
const { createApp } = require('../apps/api/dist/app'), { digest, token } = require('../apps/api/dist/crypto'), { totp } = require('../apps/api/dist/auth');
const { Database } = require('../apps/api/dist/database'), { JournalService } = require('../apps/api/dist/journal');
if (process.env.MAKTABCRM_TEST_DB !== '1' || !/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(new URL(process.env.DATABASE_URL!).pathname))
    throw Error('Separate test database required');
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),errorFormat:'minimal' }), fixtures = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }),errorFormat:'minimal' }), migration = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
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
async function tick(time: string) { vi.setSystemTime(new Date(time)); await fixtures.session.updateMany({ data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 43200000) } }); if(fixture)for(const a of [fixture.a,fixture.teacherAgent,fixture.parent,fixture.student,fixture.assistant,fixture.accountant])await a.prepare(); }
const day = (d: Date) => d.toISOString().slice(0, 10), add = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 86400000);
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
beforeEach(async () => {
    const actualNow=new Date(),realDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(actualNow);
    // Keep the virtual school clock ahead of PostgreSQL's real clock at every UTC hour.
    // Enrollment starts today; lesson/plan dates may legitimately start on the next working day.
    let d = day(add(realDay,1));
    while(add(d,0).getUTCDay()===0)d=day(add(d,1));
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
    await fixtures.studentGuardian.create({ data: { cabinetAccess:true, schoolId: 'school', studentId: students[0].id, guardianId: guardian.id, relationship: 'FATHER', notifications:true, confirmedById: users.DIRECTOR.id, validFrom: start } });
    const a = await agent(users.DIRECTOR.id), teacherAgent = await agent(users.TEACHER.id), parent = await agent(users.PARENT.id), student = await agent(users.STUDENT.id), assistant = await agent(users.ASSISTANT.id), accountant = await agent(users.ACCOUNTANT.id);
    fixture = { d, start, end, until, year, term, subject, room, classes, teacher, plan, bell, slots, source, students, guardian, users, a, teacherAgent, parent, student, assistant, accountant };
});
afterEach(() => vi.useRealTimers());
afterAll(async () => { if (app)
    await app.close(); await db.$disconnect(); await fixtures.$disconnect(); await migration.end(); });
async function open(f = fixture) { const r = await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d }); expect(r.status, JSON.stringify(r.data)).toBe(201); const detail = await f.a.send('/journal/lessons/' + r.data.id); expect(detail.status, JSON.stringify(detail.data)).toBe(200); return detail.data; }
const query = (f = fixture) => new URLSearchParams({ termId: f.term.id, scopeId: f.plan.id, from: f.d, to: day(add(f.d, 28)) }).toString();
function saveBody(d: any, studentId = fixture.students[0].id, score: number | null = 80) { return { version: d.lesson.version, assessmentId: d.assessments[0].id, topic: 'Synthetic equations', privateNote: 'Private teacher note', marks: [{ studentId, score, status: score === null ? 'PENDING' : 'SCORED', comment: 'Synthetic private comment', visibleComment: false, version: d.marks.find((m: any) => m.studentId === studentId && m.assessmentId === d.assessments[0].id)?.version ?? -1 }], attendance: [] }; }
const policy = (f = fixture, extra = {}) => ({ academicYearId: f.year.id, subjectId: f.subject.id, effectiveFrom: day(f.start), minimumCount: 1, rounding: 'INTEGER', annualPrecision: 'EXACT', retake: 'LAST', reason: 'Synthetic approved grading rule', ...extra });
describe('electronic journal: real APIs, security and immutable history', () => {
    it('records every same-day teacher correction without a reason and closes exactly after three school-calendar days', async () => {
        const f = fixture, body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, version: -1, score: 8 };
        const first = await f.teacherAgent.send('/journal/marks/quick', 'POST', body); expect(first.status).toBe(201);
        await tick(day(add(f.d,3)) + 'T18:59:59.000Z');
        const corrected = await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, score: 88, version: 0 });
        expect(corrected.status, JSON.stringify(corrected.data)).toBe(201);
        expect(corrected.data.mark).toMatchObject({ score: 88, version: 1, authorId: f.users.TEACHER.id });
        const events = await db.auditEvent.findMany({ where: { action: 'JOURNAL_SAVED', entityId: first.data.lessonId }, orderBy: { sequence: 'asc' } });
        expect(events.map((e:any) => e.after.marks[0].after.score)).toEqual([8, 88]);
        expect(events[1].after.marks[0].before.score).toBe(8); expect(events.every((e:any) => e.actorId === f.users.TEACHER.id && !e.reason)).toBe(true);
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, score: 90, version: 0 })).data.code).toBe('JOURNAL_STALE');
        const grid = await f.teacherAgent.send('/journal/grid?' + query());
        expect(grid.data.columns.find((c:any) => c.date === f.d)).toMatchObject({ quickEditable: true, correctionReasonRequired: false });
        expect(grid.data.columns.some((c:any) => c.date > f.d)).toBe(true);
        expect(grid.data.columns.filter((c:any) => c.date > f.d).every((c:any) => !c.quickEditable)).toBe(true);
        const future = grid.data.columns.find((c:any) => c.date > f.d);
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, date: future.date, version: -1 })).data.code).toBe('JOURNAL_FUTURE');
        await tick(day(add(f.d,3)) + 'T19:00:00.000Z');
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, score: 90, version: 1 })).data.code).toBe('JOURNAL_CLOSED');
        expect((await db.journalMark.findUnique({ where: { id: first.data.mark.id } })).score).toBe(88);
        const granted = await f.a.send('/journal/lessons/' + first.data.lessonId + '/grants', 'POST', { userId: f.users.TEACHER.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic late permission' });
        expect(granted.status).toBe(201);
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, score: 90, version: 1 })).data.code).toBe('JOURNAL_REASON');
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, score: 90, version: 1, reason: 'Synthetic authorized late correction' })).status).toBe(201);
    });
    it.each(['DIRECTOR', 'ASSISTANT'])('audits same-day %s numeric corrections without reasons and still protects late edits', async role => {
        const f = fixture;
        if (role === 'ASSISTANT') await fixtures.journalPermission.create({ data: { schoolId: 'school', userId: f.users.ASSISTANT.id, canRead: true, canCorrect: true, canReopen: false } });
        const actor = role === 'DIRECTOR' ? f.a : f.assistant;
        const body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, version: -1, score: 8 };
        const first = await actor.send('/journal/marks/quick', 'POST', body); expect(first.status).toBe(201);
        const grid = await actor.send('/journal/grid?' + query());
        expect(grid.data.columns.find((c:any) => c.date === f.d)).toMatchObject({ quickEditable: true, correctionReasonRequired: false });
        await tick(day(add(f.d,3)) + 'T18:59:59.000Z');
        const correction = await actor.send('/journal/marks/quick', 'POST', { ...body, version: 0, score: 88 });
        expect(correction.status, JSON.stringify(correction.data)).toBe(201);
        expect(correction.data.mark).toMatchObject({ score: 88, version: 1, authorId: f.users[role].id });
        const events = await db.auditEvent.findMany({ where: { action: 'JOURNAL_SAVED', entityId: first.data.lessonId }, orderBy: { sequence: 'asc' } });
        expect(events.map((e:any) => e.after.marks[0].after.score)).toEqual([8, 88]);
        expect(events.every((e:any) => e.actorId === f.users[role].id && !e.reason)).toBe(true);
        expect((await actor.send('/journal/marks/quick', 'POST', { ...body, version: 0, score: 90 })).data.code).toBe('JOURNAL_STALE');
        const future = grid.data.columns.find((c:any) => c.date > f.d);
        expect((await actor.send('/journal/marks/quick', 'POST', { ...body, date: future.date })).data.code).toBe('JOURNAL_FUTURE');
        await tick(day(add(f.d,3)) + 'T19:00:00.000Z');
        expect((await actor.send('/journal/marks/quick', 'POST', { ...body, version: 1, score: 90 })).data.code).toBe('JOURNAL_REASON');
        expect((await db.journalMark.findUnique({ where: { id: first.data.mark.id } })).score).toBe(88);
    });
    it('rechecks the reason exemption at commit even when a live grant spans the three-day deadline', async () => {
        const f = fixture, body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, score: 8, version: -1 };
        const first = await f.teacherAgent.send('/journal/marks/quick', 'POST', body); expect(first.status).toBe(201);
        await tick(day(add(f.d,3)) + 'T18:59:59.000Z');
        expect((await f.a.send('/journal/lessons/' + first.data.lessonId + '/grants', 'POST', { userId: f.users.TEACHER.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic grant spanning deadline' })).status).toBe(201);
        const d = (await f.teacherAgent.send('/journal/lessons/' + first.data.lessonId)).data, service = app.get(JournalService), original = service.record.bind(service);
        const spy = vi.spyOn(service, 'record').mockImplementation(async (...args:any[]) => { await original(...args); if (args[2] === 'JOURNAL_SAVED') vi.setSystemTime(new Date(day(add(f.d,3)) + 'T19:00:00.000Z')); });
        try {
            const requests = [
                ['/journal/marks/quick', { ...body, version: 0, score: 88 }],
                ['/journal/lessons/' + d.lesson.id + '/save', { version: d.lesson.version, assessmentId: d.assessments[0].id, topic: '', privateNote: '', marks: [{ studentId: f.students[0].id, version: 0, score: 88, status: 'SCORED', comment: '', visibleComment: false }], attendance: [] }],
            ] as const;
            for (const [path, payload] of requests) {
                await tick(day(add(f.d,3)) + 'T18:59:59.000Z');
                expect((await f.teacherAgent.send(path, 'POST', payload)).data.code).toBe('JOURNAL_REASON');
                expect(await db.journalMark.findUnique({ where: { id: first.data.mark.id } })).toMatchObject({ score: 8, version: 0 });
                expect(await db.auditEvent.count({ where: { action: 'JOURNAL_SAVED', entityId: first.data.lessonId } })).toBe(1);
            }
        } finally { spy.mockRestore(); }
    });
    it('allows numeric corrections in the detailed editor but retains cancellation and comment reasons', async () => {
        const f = fixture, d = await open();
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).status).toBe(201);
        let current = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(current, undefined, 88))).status).toBe(201);
        current = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        const change = saveBody(current, undefined, 90);
        change.marks[0].comment = 'Synthetic changed private comment';
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', change)).data.code).toBe('JOURNAL_REASON');
        const cancel = saveBody(current, undefined, null); cancel.marks[0].status = 'VOIDED';
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', cancel)).data.code).toBe('JOURNAL_REASON');
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...cancel, reason: 'Synthetic wrong assessment' })).status).toBe(201);
        const voided = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, version: voided.marks[0].version, score: 88 })).data.code).toBe('JOURNAL_REASON');
    });
    it('delivers the bundled PDF only after authentication and current journal read permission', async () => {
        const f = fixture, path = '/journal/policies/guide', anon = new Agent(); await anon.prepare();
        expect((await anon.send(path)).status).toBe(401);
        for (const a of [f.parent, f.student, f.teacherAgent, f.accountant, f.assistant]) expect((await a.send(path)).status).toBe(403);
        const pdf = await f.a.send(path); expect(pdf.status).toBe(200);
        expect(pdf.headers.get('content-type')).toContain('application/pdf'); expect(pdf.headers.get('cache-control')).toContain('no-store');
        expect(pdf.headers.get('x-content-type-options')).toBe('nosniff'); expect(pdf.headers.get('content-disposition')).toContain('baholash-siyosati.pdf');
        expect(pdf.data.subarray(0, 5).toString()).toBe('%PDF-'); expect(pdf.data.length).toBeGreaterThan(10000);
        const permissions = { canRead: true, canCorrect: false, canReopen: false, reason: 'Synthetic guide reader' };
        expect((await f.a.send('/journal/permissions/' + f.users.ASSISTANT.id, 'POST', { ...permissions, version: 0 })).status).toBe(201);
        expect((await f.assistant.send(path)).status).toBe(200);
        expect((await f.a.send('/journal/permissions/' + f.users.ASSISTANT.id, 'POST', { ...permissions, canRead: false, version: 1 })).status).toBe(201);
        expect((await f.assistant.send(path)).status).toBe(401);
        expect((await (await agent(f.users.ASSISTANT.id)).send(path)).status).toBe(403);
    });
    it('creates immutable policy revisions, audits before/after and rejects concurrent stale edits', async () => {
        const f = fixture, first = await f.a.send('/journal/policies', 'POST', policy()); expect(first.status).toBe(201);
        const body = policy(f, { replacesId: first.data.id, minimumCount: 4, retake: 'BEST', reason: 'Synthetic approved policy revision' });
        const pair = await Promise.all([f.a.send('/journal/policies', 'POST', body), f.a.send('/journal/policies', 'POST', body)]);
        expect(pair.map(x => x.status).sort()).toEqual([201, 409]);
        const revised = pair.find(x => x.status === 201)!.data;
        expect(revised.id).not.toBe(first.data.id); expect(await db.gradingPolicy.count()).toBe(2);
        expect(Date.parse(revised.createdAt)).toBeGreaterThan(Date.parse(first.data.createdAt));
        expect(await db.gradingPolicy.findUnique({ where: { id: first.data.id } })).toMatchObject({ minimumCount: 1, retake: 'LAST' });
        const event = await db.auditEvent.findFirst({ where: { entityId: revised.id, action: 'GRADING_POLICY_CREATED' } });
        expect(event).toMatchObject({ actorId: f.users.DIRECTOR.id, reason: body.reason, before: { id: first.data.id, minimumCount: 1 }, after: { id: revised.id, minimumCount: 4, replacesId: first.data.id } });
        expect((await f.a.send('/journal/policies?academicYearId=' + f.year.id)).data.items[0].id).toBe(revised.id);
        expect((await f.a.send('/journal/policies', 'POST', { ...body, replacesId: revised.id, classId: f.classes[1].id })).data.code).toBe('JOURNAL_SOURCE');
        expect((await f.a.send('/journal/policies', 'POST', { ...body, replacesId: randomUUID() })).status).toBe(404);
        for (const a of [f.teacherAgent, f.assistant, f.parent, f.accountant]) expect((await a.send('/journal/policies', 'POST', body)).status).toBe(403);
        for (const extra of [{ replacesId: 'bad-id' }, { minimumCount: 0 }, { reason: '' }, { role: 'DIRECTOR' }, { createdAt: '2099-01-01T00:00:00.000Z' }])
            expect((await f.a.send('/journal/policies', 'POST', { ...body, ...extra })).status).toBe(400);
        await expect(db.gradingPolicy.update({ where: { id: first.data.id }, data: { minimumCount: 99 } })).rejects.toBeDefined();
        await tick(f.d + 'T09:59:59.000Z');
        const afterClockChange = await f.a.send('/journal/policies', 'POST', { ...body, replacesId: revised.id, minimumCount: 5 });
        expect(afterClockChange.status, JSON.stringify(afterClockChange.data)).toBe(201);
        expect(Date.parse(afterClockChange.data.createdAt)).toBeGreaterThan(Date.parse(revised.createdAt));
        expect((await f.a.send('/journal/policies?academicYearId=' + f.year.id)).data.items[0].id).toBe(afterClockChange.data.id);
    });
    it('preserves class overrides and rejects moving a revision onto an existing quarter rule', async () => {
        const f = fixture, d = await open();
        const general = await f.a.send('/journal/policies', 'POST', policy());
        const specific = await f.a.send('/journal/policies', 'POST', policy(f, { classId: f.classes[0].id, minimumCount: 7 }));
        expect((await f.a.send('/journal/policies', 'POST', policy(f, { replacesId: general.data.id, minimumCount: 4 }))).status).toBe(201);
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).status).toBe(201);
        const result = (await f.a.send('/journal/results?' + query())).data.students.find((s:any) => s.id === f.students[0].id).terms[0].result;
        expect(result.policyId).toBe(specific.data.id); expect(result.policy.minimumCount).toBe(7);
        const start = add(day(f.end), 1), end = add(day(f.end), 15);
        await fixtures.academicYear.update({ where: { id: f.year.id }, data: { endDate: end } });
        const next = await fixtures.term.create({ data: { schoolId: 'school', academicYearId: f.year.id, name: 'Synthetic second quarter', order: 2, startDate: start, endDate: end, status: 'PLANNED' } });
        const future = await f.a.send('/journal/policies', 'POST', policy(f, { effectiveFrom: day(next.startDate), classId: f.classes[0].id }));
        expect(future.status, JSON.stringify(future.data)).toBe(201);
        expect((await f.a.send('/journal/policies', 'POST', policy(f, { replacesId: specific.data.id, classId: f.classes[0].id, effectiveFrom: day(next.startDate) }))).data.code).toBe('JOURNAL_POLICY_TARGET');
        expect(await db.gradingPolicy.count()).toBe(4);
    });
    it('rolls back a policy revision when its required audit cannot be written', async () => {
        const f = fixture, first = await f.a.send('/journal/policies', 'POST', policy());
        await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_policy_audit CHECK("action"<>'GRADING_POLICY_CREATED') NOT VALID`);
        try {
            expect((await f.a.send('/journal/policies', 'POST', policy(f, { replacesId: first.data.id, minimumCount: 4 }))).status).toBe(500);
            expect(await db.gradingPolicy.count()).toBe(1);
            expect((await db.gradingPolicy.findUnique({ where: { id: first.data.id } })).minimumCount).toBe(1);
        } finally { await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_policy_audit'); }
    });
    it('quick entry opens and snapshots atomically, preserves other fields, and returns confirmed averages', async () => {
        const f = fixture, body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, score: 0, version: -1 };
        const created = await f.teacherAgent.send('/journal/marks/quick', 'POST', body);
        expect(created.status, JSON.stringify(created.data)).toBe(201); expect(created.data.mark.score).toBe(0); expect(created.data.average).toMatchObject({ average: 0, count: 1 });
        const createdGrid = await f.teacherAgent.send('/journal/grid?' + query());
        expect(created.data.average).toEqual(createdGrid.data.averages.find((row: any) => row.studentId === f.students[0].id));
        let d = (await f.teacherAgent.send('/journal/lessons/' + created.data.lessonId)).data;
        expect(d.lesson.topic).toBe(''); expect(d.lesson.privateNote).toBe(''); expect(d.students[0].attendance).toBe('UNKNOWN');
        const full = { ...saveBody(d, f.students[0].id, 80), reason: 'Synthetic corrected grade and comment', attendance: [{ studentId: f.students[0].id, attendance: 'PRESENT', attendanceNote: 'Synthetic attendance' }] };
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', full)).status).toBe(201);
        d = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        const updated = await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, score: 90, version: d.marks[0].version, assessmentId: d.assessments[0].id });
        expect(updated.status, JSON.stringify(updated.data)).toBe(201); expect(updated.data.average).toMatchObject({ average: 90, count: 1 });
        const updatedGrid = await f.teacherAgent.send('/journal/grid?' + query());
        expect(updated.data.average).toEqual(updatedGrid.data.averages.find((row: any) => row.studentId === f.students[0].id));
        const after = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        expect(after.lesson.topic).toBe(d.lesson.topic); expect(after.lesson.privateNote).toBe(d.lesson.privateNote); expect(after.marks[0].comment).toBe(d.marks[0].comment); expect(after.students[0].attendance).toBe('PRESENT');
        expect(await db.auditEvent.count({ where: { action: 'JOURNAL_SAVED', entityId: d.lesson.id } })).toBe(3);
        const stale = await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...full, version: d.lesson.version }); expect(stale.data.code).toBe('JOURNAL_STALE');
    });
    it('quick entry enforces CSRF, roles, roster, score validation, authors and assessment boundaries', async () => {
        const f = fixture, body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, score: 80, version: -1 };
        for (const a of [f.parent, f.student, f.accountant, f.assistant]) expect((await a.send('/journal/marks/quick', 'POST', body)).status).toBe(403);
        expect((await f.a.send('/journal/marks/quick', 'POST', body, { 'x-csrf-token': '' })).status).toBe(403);
        for (const score of [null, '', -1, 101, 1.5, '80']) expect((await f.a.send('/journal/marks/quick', 'POST', { ...body, score })).status).toBe(400);
        expect((await f.a.send('/journal/marks/quick', 'POST', { ...body, authorId: f.users.DIRECTOR.id })).status).toBe(400);
        // The approved deployment has one school per database; do not weaken that constraint for fixtures.
        await expect(fixtures.school.create({ data: { id: 'foreign-journal-school' } })).rejects.toBeDefined();
        expect(await db.school.count()).toBe(1);
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, sourceId: randomUUID() })).status).toBe(404);
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, studentId: f.students[2].id })).data.code).toBe('JOURNAL_ROSTER'); expect(await db.journalLesson.count()).toBe(0);
        const d = await open(), control = await f.a.send('/journal/lessons/' + d.lesson.id + '/assessments', 'POST', { version: 0, name: 'Synthetic control', kind: 'CONTROL' }); expect(control.status).toBe(201);
        expect((await f.a.send('/journal/marks/quick', 'POST', { ...body, assessmentId: control.data.id })).status).toBe(400);
        const created = await f.a.send('/journal/marks/quick', 'POST', body); expect(created.status).toBe(201);
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, version: created.data.mark.version, score: 90, reason: 'Synthetic forbidden author change' })).data.code).toBe('JOURNAL_AUTHOR');
        expect(await db.journalMark.count({ where: { assessmentId: control.data.id } })).toBe(0);
    });
    it('quick entry respects read-only permission, expiring grants and closed quarters', async () => {
        const f = fixture, d = await open(), body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, score: 80, version: -1 };
        await fixtures.journalPermission.create({ data: { schoolId: 'school', userId: f.users.ASSISTANT.id, canRead: true, canCorrect: false, canReopen: false } });
        expect((await f.assistant.send('/journal/marks/quick', 'POST', body)).status).toBe(403);
        const readOnly = await f.assistant.send('/journal/grid?' + query()); expect(readOnly.status).toBe(200); expect(readOnly.data.columns.every((c:any) => !c.quickEditable)).toBe(true);
        await tick(day(add(f.d,3)) + 'T19:00:00.000Z');
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', body)).data.code).toBe('JOURNAL_CLOSED');
        const grant = await f.a.send('/journal/lessons/' + d.lesson.id + '/grants', 'POST', { userId: f.users.TEACHER.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic quick entry grant' }); expect(grant.status).toBe(201);
        const saved = await f.teacherAgent.send('/journal/marks/quick', 'POST', body); expect(saved.status).toBe(201);
        await tick(day(add(f.d,3)) + 'T19:01:00.000Z');
        const correction = { ...body, version: saved.data.mark.version, score: 90, reason: 'Synthetic expired grant correction' };
        expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', correction)).data.code).toBe('JOURNAL_CLOSED');
        await fixtures.term.update({ where: { id: f.term.id }, data: { status: 'CLOSED' } });
        expect((await f.a.send('/journal/marks/quick', 'POST', correction)).data.code).toBe('JOURNAL_TERM_CLOSED');
        expect((await db.journalMark.findUnique({ where: { id: saved.data.mark.id } })).score).toBe(80);
    });
    it('quick entry serializes concurrent duplicate requests without duplicate marks or audit', async () => {
        const f = fixture, body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, score: 80, version: -1 };
        const responses = await Promise.all([f.teacherAgent.send('/journal/marks/quick', 'POST', body), f.teacherAgent.send('/journal/marks/quick', 'POST', body)]);
        expect(responses.map(x => x.status).sort()).toEqual([201, 409]); expect(await db.journalMark.count()).toBe(1); expect(await db.journalLesson.count()).toBe(1); expect(await db.auditEvent.count({ where: { action: 'JOURNAL_SAVED', entityId: responses.find(x => x.status === 201)!.data.lessonId } })).toBe(1);
        const second = await f.teacherAgent.send('/journal/marks/quick', 'POST', { ...body, studentId: f.students[1].id }); expect(second.status).toBe(201); expect(await db.journalMark.count()).toBe(2);
    });
    it('quick entry rolls back the new snapshot and grade on audit failure or a crossed deadline', async () => {
        const f = fixture, body = { sourceId: f.source.id, date: f.d, studentId: f.students[0].id, score: 80, version: -1 };
        await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_quick_audit CHECK("action"<>'JOURNAL_SAVED') NOT VALID`);
        try { expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', body)).status).toBe(500); expect(await db.journalLesson.count()).toBe(0); expect(await db.journalMark.count()).toBe(0); }
        finally { await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_quick_audit'); }
        await tick(day(add(f.d,3)) + 'T18:59:59.000Z'); const service = app.get(JournalService), original = service.record.bind(service);
        const spy = vi.spyOn(service, 'record').mockImplementation(async (...args:any[]) => { await original(...args); if (args[2] === 'JOURNAL_SAVED') vi.setSystemTime(new Date(day(add(f.d,3)) + 'T19:00:00.000Z')); });
        try { expect((await f.teacherAgent.send('/journal/marks/quick', 'POST', body)).data.code).toBe('JOURNAL_CLOSED'); expect(await db.journalLesson.count()).toBe(0); expect(await db.journalMark.count()).toBe(0); }
        finally { spy.mockRestore(); }
    });
    it('review applies subject and course to topics, grants and missing pupils while school closure remains global', async () => {
        const f = fixture, d = await open(), otherSubject = await fixtures.subject.create({ data: { schoolId: 'school', code: 'J_OTHER', name: 'Synthetic other subject' } });
        await fixtures.staffSubject.create({ data: { schoolId: 'school', staffId: f.teacher.id, subjectId: otherSubject.id } });
        const plan = await fixtures.classTeachingPlan.create({ data: { schoolId: 'school', classId: f.classes[1].id, subjectId: otherSubject.id, teacherId: f.teacher.id, mode: 'WHOLE_CLASS', startDate: f.start, endDate: f.until } });
        const other = await fixtures.scheduleLesson.create({ data: { schoolId: 'school', termId: f.term.id, slotId: f.slots[1].id, planId: plan.id, teacherId: f.teacher.id, roomId: f.room.id, startDate: add(f.d, 0), endDate: f.until, seriesId: randomUUID() } });
        const otherLesson = await f.a.send('/journal/lessons/open', 'POST', { sourceId: other.id, date: f.d }); expect(otherLesson.status).toBe(201);
        await f.a.send('/journal/lessons/' + d.lesson.id + '/grants', 'POST', { userId: f.users.TEACHER.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic selected permission' });
        await f.a.send('/journal/lessons/' + otherLesson.data.id + '/grants', 'POST', { userId: f.users.TEACHER.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic other permission' });
        const scoped = await f.a.send('/journal/review?' + new URLSearchParams({ termId: f.term.id, scopeId: plan.id, subjectId: otherSubject.id }));
        expect(scoped.status, JSON.stringify(scoped.data)).toBe(200); expect(scoped.data.missingCount).toBe(1); expect(scoped.data.schoolMissingCount).toBe(3); expect(scoped.data.missingGrades.map((x:any) => x.studentId)).toEqual([f.students[2].id]); expect(scoped.data.missingTopics.map((x:any) => x.id)).toEqual([otherLesson.data.id]); expect(scoped.data.activeGrantCount).toBe(1); expect(scoped.data.grants.map((x:any) => x.lessonId)).toEqual([otherLesson.data.id]);
        expect((await f.a.send('/journal/review?' + new URLSearchParams({ termId: f.term.id, scopeId: plan.id, subjectId: f.subject.id }))).status).toBe(400);
        expect((await f.a.send('/journal/review?termId=' + f.term.id + '&scopeId=' + randomUUID())).status).toBe(404);
        expect((await f.a.send('/journal/terms/' + f.term.id, 'POST', { version: 0, action: 'CLOSE', reason: 'Synthetic cannot close filtered school' })).data.code).toBe('JOURNAL_POLICY');
    });
    it('denies anonymous, unrelated roles, overposting, invalid identifiers and CSRF', async () => {
        const f = fixture, anon = new Agent();
        await anon.prepare();
        for (const path of ['/journal/catalog', '/journal/grid?' + query(), '/journal/results?' + query(), '/journal/review?termId=' + f.term.id, '/journal/accounts', '/journal/policies']) {
            expect((await anon.send(path)).status).toBe(401);
            expect((await f.accountant.send(path)).status).toBe(403);
            expect((await f.parent.send(path)).status).toBe(403);
        }
        expect((await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d, actorId: f.users.TEACHER.id })).status).toBe(400);
        expect((await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d }, { 'x-csrf-token': '' })).status).toBe(403);
        expect((await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d }, { origin: 'https://evil.invalid' })).status).toBe(403);
        const known=await anon.send('/auth/login','POST',{login:'journal_teacher',password:'Synthetic-wrong-password'}),unknown=await anon.send('/auth/login','POST',{login:'unknown_journal_user',password:'Synthetic-wrong-password'});expect(known.status).toBe(401);expect(unknown.status).toBe(401);expect(known.data).toEqual(unknown.data);
        expect((await f.a.send('/journal/grid?' + query() + '&extra=forbidden')).status).toBe(400);
        expect((await f.a.send('/journal/lessons/invalid')).status).toBe(400);
        expect((await f.a.send('/journal/lessons/' + randomUUID())).status).toBe(404);
    });
    it('opens a dated lesson once, snapshots only eligible pupils and separates periods', async () => {
        const f = fixture, d = await open();
        expect(d.students.map((p: any) => p.studentId).sort()).toEqual(f.students.slice(0, 2).map((p: any) => p.id).sort());
        expect(d.students[0].classCode).toBe('8A');
        const repeat = await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d });
        expect(repeat.data.id).toBe(d.lesson.id);
        expect(await db.journalLesson.count()).toBe(1);
        expect(await db.auditEvent.count({ where: { action: 'JOURNAL_LESSON_OPENED', entityId: d.lesson.id } })).toBe(1);
        const second = await fixtures.scheduleLesson.create({ data: { ...f.source, id: randomUUID(), slotId: f.slots[1].id, seriesId: randomUUID(), createdAt: undefined } });
        const opened = await f.a.send('/journal/lessons/open', 'POST', { sourceId: second.id, date: f.d });
        expect(opened.status).toBe(201);
        expect(opened.data.id).not.toBe(d.lesson.id);
        const grid = await f.a.send('/journal/grid?' + query());
        expect(grid.status, JSON.stringify(grid.data)).toBe(200);
        expect(grid.data.columns.filter((c: any) => c.date === f.d)).toHaveLength(2);
    });
    it('distinguishes zero, blank, absent and not submitted; calculates an equal-weight mean', async () => {
        const f = fixture, d = await open();
        expect((await f.a.send('/journal/policies', 'POST', policy())).status).toBe(201);
        const body = saveBody(d, undefined, 0);
        body.attendance = [{ studentId: f.students[0].id, attendance: 'PRESENT', attendanceNote: 'Synthetic reason' }] as any;
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', body)).status).toBe(201);
        const results = await f.a.send('/journal/results?' + query());
        expect(results.status, JSON.stringify(results.data)).toBe(200);
        const first = results.data.students.find((p: any) => p.id === f.students[0].id);
        expect(first.terms[0].result.value).toBe(0);
        expect(first.terms[0].result.count).toBe(1);
        expect(results.data.students.find((p: any) => p.id === f.students[1].id).terms[0].result).toBeNull();
        expect(await db.journalMark.count()).toBe(1);
        expect((await db.journalParticipant.findFirst({ where: { lessonId: d.lesson.id, studentId: f.students[0].id } })).attendance).toBe('PRESENT');
    });
    it('validates score bounds/types, roster, mass assignment and unchanged versions', async () => {
        const f = fixture, d = await open(), body = saveBody(d);
        for (const score of [-1, 101, 88.5, '90', undefined])
            expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...body, marks: [{ ...body.marks[0], score }] })).status).toBe(400);
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...body, marks: [{ ...body.marks[0], studentId: f.students[2].id }] })).data.code).toBe('JOURNAL_ROSTER');
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...body, role: 'DIRECTOR' })).status).toBe(400);
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...body, marks: [{ ...body.marks[0], status: 'PENDING' }] })).data.code).toBe('JOURNAL_MARK');
        const pair = await Promise.all([f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', body), f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', body)]);
        expect(pair.map(x => x.status).sort()).toEqual([201, 409]);
        expect(await db.journalMark.count()).toBe(1);
    });
    it('allows same-day director numeric corrections but requires reasons to cancel and preserves audit', async () => {
        const f = fixture, d = await open();
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).status).toBe(201);
        let current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(current, undefined, 90))).status).toBe(201);
        current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        const body = saveBody(current);
        body.marks[0].status = 'VOIDED';
        body.marks[0].score = null;
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', body)).data.code).toBe('JOURNAL_REASON');
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...body, reason: 'Synthetic wrong assessment cancellation' })).status).toBe(201);
        expect((await db.journalMark.findFirst()).status).toBe('VOIDED');
        expect(await db.journalMark.count()).toBe(1);
        const history = await f.a.send('/journal/lessons/' + d.lesson.id + '/history');
        expect(history.status).toBe(200);
        expect(history.data.items.some((x: any) => x.reason === 'Synthetic wrong assessment cancellation')).toBe(true);
    });
    it('rolls back grade, attendance, topic and version when required audit fails', async () => {
        const f = fixture, d = await open(), body = saveBody(d);
        body.attendance = [{ studentId: f.students[0].id, attendance: 'PRESENT', attendanceNote: '' }] as any;
        await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_journal_audit CHECK("action"<>'JOURNAL_SAVED') NOT VALID`);
        try {
            expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', body)).status).toBe(500);
            expect(await db.journalMark.count()).toBe(0);
            expect((await db.journalLesson.findUnique({ where: { id: d.lesson.id } })).topic).toBe('');
            expect((await db.journalParticipant.findFirst({ where: { lessonId: d.lesson.id } })).attendance).toBe('UNKNOWN');
        }
        finally {
            await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_journal_audit');
        }
    });
    it('allows only the assigned teacher and locks exactly after three school-calendar days', async () => {
        const f = fixture, d = await open();
        await tick(day(add(f.d,3)) + 'T18:59:59.000Z');
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).status).toBe(201);
        await tick(day(add(f.d,3)) + 'T19:00:00.000Z');
        const current = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        expect(current.editable).toBe(false);
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...saveBody(current), reason: 'Synthetic correction' })).data.code).toBe('JOURNAL_CLOSED');
        expect((await f.teacherAgent.send('/journal/grid?' + query().replace(f.plan.id, randomUUID()))).status).toBe(403);
        expect((await f.teacherAgent.send('/journal/review?termId=' + f.term.id)).status).toBe(403);
    });
    it('does not let grants cross lessons, expire silently or bypass a closed quarter', async () => {
        const f = fixture, d = await open();
        await tick(day(add(f.d,3)) + 'T19:00:00.000Z');
        const g = await f.a.send('/journal/lessons/' + d.lesson.id + '/grants', 'POST', { userId: f.users.TEACHER.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic temporary correction' });
        expect(g.status).toBe(201);
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).status).toBe(201);
        await tick(day(add(f.d,3)) + 'T19:01:00.000Z');
        const latest = (await f.teacherAgent.send('/journal/lessons/' + d.lesson.id)).data;
        expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', { ...saveBody(latest), reason: 'Synthetic late correction' })).data.code).toBe('JOURNAL_CLOSED');
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/grants', 'POST', { userId: f.users.PARENT.id, expiresAt: new Date(Date.now() + 60000).toISOString(), reason: 'Synthetic invalid teacher' })).status).toBe(400);
    });
    it('rechecks cutoff at final save and rolls back a request that crossed the three-day deadline', async () => {
        const f = fixture, d = await open(), service = app.get(JournalService), original = service.record.bind(service);
        await tick(day(add(f.d,3)) + 'T18:59:59.000Z');
        const spy = vi.spyOn(service, 'record').mockImplementation(async (...args: any[]) => { await original(...args); if (args[2] === 'JOURNAL_SAVED')
            vi.setSystemTime(new Date(day(add(f.d,3)) + 'T19:00:00.000Z')); });
        try {
            expect((await f.teacherAgent.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).data.code).toBe('JOURNAL_CLOSED');
            expect(await db.journalMark.count()).toBe(0);
            expect((await db.journalLesson.findUnique({ where: { id: d.lesson.id } })).version).toBe(0);
        }
        finally {
            spy.mockRestore();
        }
    });
    it('keeps parent/student views private, filters comments and revokes guardian access immediately', async () => {
        const f = fixture, d = await open();
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d));
        let current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(current, f.students[1].id, 99));
        for (const a of [f.parent, f.student]) {
            const mine = await a.send('/journal/mine');
            expect(mine.status).toBe(200);
            expect(mine.data.students.map((x: any) => x.id)).toEqual([f.students[0].id]);
            expect(mine.data.items).toHaveLength(1);
            expect(mine.data.items[0].comment).toBe('');
            const s = JSON.stringify(mine.data);
            for (const value of ['Private teacher note', 'Synthetic private comment', f.students[1].id, f.students[2].id, 'passwordHash', 'authorId', 'guardian'])
                expect(s).not.toContain(value);
            expect((await a.send('/journal/lessons/' + d.lesson.id)).status).toBe(403);
            expect((await a.send('/journal/mine?studentId=' + f.students[1].id)).status).toBe(400);
        }
        await fixtures.studentGuardian.updateMany({ where: { guardianId: f.guardian.id }, data: { validTo: new Date() } });
        expect((await f.parent.send('/journal/mine')).status).toBe(401);
    });
    it('fails closed for assistants until granted; permissions take effect in active sessions', async () => {
        const f = fixture, d = await open();
        expect((await f.assistant.send('/journal/catalog')).status).toBe(403);
        expect((await f.a.send('/journal/permissions/' + f.users.ASSISTANT.id, 'POST', { version: 0, canRead: true, canCorrect: false, canReopen: false, reason: 'Synthetic read-only assistant' })).status).toBe(201);
        expect((await f.assistant.send('/journal/catalog')).status).toBe(200);
        expect((await f.assistant.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d))).status).toBe(403);
        expect((await f.assistant.send('/journal/policies', 'POST', policy())).status).toBe(403);
        expect((await f.a.send('/journal/permissions/' + f.users.ASSISTANT.id, 'POST', { version: 1, canRead: false, canCorrect: false, canReopen: false, reason: 'Synthetic revoked permission' })).status).toBe(201);
        expect((await f.assistant.send('/journal/catalog')).status).toBe(401);
        expect((await (await agent(f.users.ASSISTANT.id)).send('/journal/catalog')).status).toBe(403);
    });
    it('does not finalize without a policy or when any expected pupil lacks enough scores', async () => {
        const f = fixture, d = await open();
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d));
        const result = await f.a.send('/journal/results?' + query());
        expect(result.data.students[0].terms[0].result.status).toBe('NO_POLICY');
        expect((await f.a.send('/journal/terms/' + f.term.id, 'POST', { action: 'CLOSE', version: 0, reason: 'Synthetic premature closure' })).data.code).toBe('JOURNAL_POLICY');
        await f.a.send('/journal/policies', 'POST', policy());
        expect((await f.a.send('/journal/terms/' + f.term.id, 'POST', { action: 'CLOSE', version: 0, reason: 'Synthetic missing pupil' })).data.code).toBe('JOURNAL_POLICY');
        expect((await f.a.send('/academic/terms/' + f.term.id, 'PATCH', { name: f.term.name, order: 1, startDate: day(f.start), endDate: day(f.end), status: 'CLOSED', version: f.term.version })).status).toBe(409);
    });
    it('freezes complete results, protects them against new policies and reopens only journal entries', async () => {
        const f = fixture, d = await open();
        const originalPolicy = await f.a.send('/journal/policies', 'POST', policy());
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d));
        let current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(current, f.students[1].id, 90));
        const closed = await f.a.send('/journal/terms/' + f.term.id, 'POST', { action: 'CLOSE', version: 0, reason: 'Synthetic complete quarter' });
        expect(closed.status, JSON.stringify(closed.data)).toBe(201);
        const frozen = await db.journalTermState.findUnique({ where: { termId: f.term.id } });
        expect(frozen.closedAt).toBeTruthy();
        expect((await db.term.findUnique({ where: { id: f.term.id } })).status).toBe('CLOSED');
        expect((await f.a.send('/journal/policies', 'POST', policy(f, { minimumCount: 10, replacesId: originalPolicy.data.id }))).status).toBe(201);
        expect((await db.journalTermState.findUnique({ where: { termId: f.term.id } })).results).toEqual(frozen.results);
        const values = (await f.a.send('/journal/results?' + query())).data.students;
        expect(values[0].annual).toBe(80);
        expect(values[0].terms[0].final).toBe(true);
        expect((await f.a.send('/journal/terms/' + f.term.id, 'POST', { action: 'REOPEN', version: frozen.version, reason: 'Synthetic correction reopen' })).status).toBe(201);
        expect((await db.term.findUnique({ where: { id: f.term.id } })).status).toBe('CLOSED');
        expect((await db.journalTermState.findUnique({ where: { termId: f.term.id } })).closedAt).toBeNull();
        const review = await f.a.send('/journal/review?termId=' + f.term.id);
        expect(review.data.term.status).toBe('OPEN');
    });
    it('uses separate retake attempts and counts the selected active attempt only', async () => {
        const f = fixture, d = await open();
        await f.a.send('/journal/policies', 'POST', policy());
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d, undefined, 50));
        let current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        const retake = await f.a.send('/journal/lessons/' + d.lesson.id + '/assessments', 'POST', { version: current.lesson.version, kind: 'CURRENT', name: 'Synthetic retake', rootId: d.assessments[0].id });
        expect(retake.status, JSON.stringify(retake.data)).toBe(201);
        current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        const body = saveBody(current, undefined, 90);
        body.assessmentId = retake.data.id;
        body.marks[0].version = -1;
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', body)).status).toBe(201);
        const result = (await f.a.send('/journal/results?' + query())).data.students[0].terms[0].result;
        expect(result.count).toBe(1);
        expect(result.value).toBe(90);
        expect(await db.journalMark.count()).toBe(2);
    });
    it('blocks marks and attendance after departure even in a saved lesson, preserving earlier history and trial membership',async()=>{
        const f=fixture;
        await fixtures.student.update({where:{id:f.students[0].id},data:{status:'PROBATION'}});
        const d=await open();expect(d.students.find((p:any)=>p.id===f.students[0].id).status).toBe('PROBATION');
        await fixtures.classEnrollment.updateMany({where:{studentId:f.students[0].id},data:{endDate:add(f.d,0)}});
        const rejected=await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(d));expect(rejected.status).toBe(400);expect(rejected.data.code).toBe('JOURNAL_ROSTER');
        const quick=await f.a.send('/journal/marks/quick','POST',{sourceId:f.source.id,date:f.d,studentId:f.students[0].id,version:-1,score:80});expect(quick.status).toBe(400);expect(quick.data.code).toBe('JOURNAL_ROSTER');
        await expect(db.journalMark.create({data:{schoolId:'school',lessonId:d.lesson.id,assessmentId:d.assessments[0].id,studentId:f.students[0].id,status:'SCORED',score:80,authorId:f.users.DIRECTOR.id}})).rejects.toBeDefined();
        await expect(db.journalParticipant.updateMany({where:{lessonId:d.lesson.id,studentId:f.students[0].id},data:{attendance:'PRESENT'}})).rejects.toBeDefined();
        expect(await db.journalMark.count()).toBe(0);expect(await db.journalParticipant.count({where:{lessonId:d.lesson.id}})).toBe(2);
    });
    it('preserves the dated roster after enrollment changes and rejects direct snapshot mutation/deletion', async () => {
        const f = fixture, d = await open();
        await fixtures.classEnrollment.updateMany({ where: { studentId: f.students[0].id }, data: { endDate: add(f.d, 0) } });
        const detail = await f.a.send('/journal/lessons/' + d.lesson.id);
        expect(detail.data.students.some((p: any) => p.id === f.students[0].id)).toBe(true);
        await expect(db.journalLesson.update({ where: { id: d.lesson.id }, data: { teacherId: randomUUID() } })).rejects.toBeDefined();
        await expect(fixtures.journalParticipant.update({ where: { lessonId_studentId: { lessonId: d.lesson.id, studentId: f.students[0].id } }, data: { classCode: 'Forged' } })).rejects.toBeDefined();
        await expect(db.journalLesson.delete({ where: { id: d.lesson.id } })).rejects.toBeDefined();
    });
    it('creates linked teacher accounts with mandatory password change and no general role-write privilege', async () => {
        const f = fixture, profile = await fixtures.staffProfile.create({ data: { schoolId: 'school', employeeNo: 'JT2', lastName: 'Synthetic', firstName: 'New Teacher', kind: 'TEACHER', position: 'Teacher', startDate: f.start } });
        const body = { role: 'TEACHER', profileId: profile.id, login: 'new_journal_teacher', password: syntheticPassword };
        const r = await f.a.send('/journal/accounts', 'POST', body);
        expect(r.status, JSON.stringify(r.data)).toBe(201);
        expect(JSON.stringify(r.data)).not.toContain(syntheticPassword);
        expect((await fixtures.staffProfile.findUnique({ where: { id: profile.id } })).userId).toBe(r.data.id);
        const a = new Agent();
        await a.prepare();
        expect((await a.send('/auth/login', 'POST', { login: body.login, password: body.password })).status).toBe(201);
        // This suite advances the school clock beyond PostgreSQL's real clock.
        await fixtures.session.updateMany({where:{userId:r.data.id},data:{lastSeenAt:new Date()}});
        expect((await a.send('/auth/me')).data.mustChangePassword).toBe(true);
        expect((await a.send('/auth/setup')).status).toBe(401);
        expect((await a.send('/journal/catalog')).data.code).toBe('PASSWORD_CHANGE_REQUIRED');
        expect((await a.send('/auth/password','POST',{currentPassword:body.password,password:'Synthetic-teacher-personal-2026!'})).status).toBe(201);
        expect((await a.send('/auth/me')).status).toBe(401);
        const ev = await db.auditEvent.findFirst({ where: { action: 'ACADEMIC_ACCOUNT_CREATED', entityId: r.data.id } });
        const auditText = JSON.stringify(ev, (_k, v) => typeof v === 'bigint' ? String(v) : v);
        expect(auditText).not.toContain(syntheticPassword);
        expect(auditText).not.toContain('argon2');
        expect((await f.a.send('/journal/accounts', 'POST', { ...body, role: 'DIRECTOR' })).status).toBe(400);
        await expect(db.user.update({ where: { id: r.data.id }, data: { role: 'DIRECTOR' } })).rejects.toBeDefined();
    });
    it('exports only the authorized page as text and audits the download', async () => {
        const f = fixture, d = await open();
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d));
        const body = Object.fromEntries(new URLSearchParams(query()));
        const exported = await f.a.send('/journal/export', 'POST', { ...body, page: 1 });
        expect(exported.status, JSON.stringify(exported.data)).toBe(201);
        expect(exported.data.subarray(0, 2).toString()).toBe('PK');
        expect(await db.auditEvent.count({ where: { action: 'JOURNAL_EXPORTED' } })).toBe(1);
        expect((await f.parent.send('/journal/export', 'POST', { ...body, page: 1 })).status).toBe(403);
    });
    it('cancels a dated lesson without deleting grades and excludes its results', async () => {
        const f = fixture, d = await open();
        await f.a.send('/journal/lessons/' + d.lesson.id + '/save', 'POST', saveBody(d));
        const current = (await f.a.send('/journal/lessons/' + d.lesson.id)).data;
        expect((await f.a.send('/journal/lessons/' + d.lesson.id + '/cancel', 'POST', { version: current.lesson.version, reason: 'Synthetic cancelled lesson' })).status).toBe(201);
        expect(await db.journalMark.count()).toBe(1);
        expect((await f.a.send('/journal/results?' + query())).data.students[0].terms[0].result).toBeNull();
    });
    it.each(['INTERNAL_GROUP','LEVEL_GROUP'])('keeps %s lesson membership and primary classes distinct',async(mode)=>{
        const f=fixture,subject=await fixtures.subject.create({data:{schoolId:'school',code:'J_LANG',name:'Synthetic language'}});
        await fixtures.staffSubject.create({data:{schoolId:'school',staffId:f.teacher.id,subjectId:subject.id}});
        const scheme=await fixtures.groupScheme.create({data:{schoolId:'school',academicYearId:f.year.id,subjectId:subject.id,code:'J_GROUP',name:'Synthetic grouping',mode,startDate:f.start,endDate:f.until}});
        const classList=mode==='LEVEL_GROUP'?f.classes:[f.classes[0]];
        const plans=[];for(const c of classList)plans.push(await fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:c.id,subjectId:subject.id,schemeId:scheme.id,mode,startDate:f.start,endDate:f.until}}));
        const group=await fixtures.teachingGroup.create({data:{schoolId:'school',schemeId:scheme.id,code:'J_G1',name:'Synthetic language group',capacity:2,startDate:f.start,endDate:f.until}});
        await fixtures.groupTeacherAssignment.create({data:{schoolId:'school',groupId:group.id,teacherId:f.teacher.id,startDate:f.start,endDate:f.until}});
        const children=mode==='LEVEL_GROUP'?[f.students[0],f.students[2]]:f.students.slice(0,2);
        for(const s of children){const e=await fixtures.classEnrollment.findFirst({where:{studentId:s.id}}),p=plans.find(p=>p.classId===e.classId);await fixtures.groupMember.create({data:{schoolId:'school',schemeId:scheme.id,groupId:group.id,planId:p.id,studentId:s.id,enrollmentId:e.id,startDate:f.start,endDate:f.until}})}
        const source=await fixtures.scheduleLesson.create({data:{schoolId:'school',termId:f.term.id,slotId:f.slots[1].id,groupId:group.id,teacherId:f.teacher.id,roomId:f.room.id,startDate:add(f.d,0),endDate:f.until,seriesId:randomUUID()}});
        const result=await f.a.send('/journal/lessons/open','POST',{sourceId:source.id,date:f.d});expect(result.status,JSON.stringify(result.data)).toBe(201);
        const detail=(await f.a.send('/journal/lessons/'+result.data.id)).data;expect(detail.lesson.mode).toBe(mode);expect(detail.students.map((p:any)=>p.id).sort()).toEqual(children.map((p:any)=>p.id).sort());expect(new Set(detail.students.map((p:any)=>p.classCode)).size).toBe(mode==='LEVEL_GROUP'?2:1);expect(await db.journalLesson.count({where:{sourceId:source.id}})).toBe(1);
        const review = await f.a.send('/journal/review?' + new URLSearchParams({ termId: f.term.id, scopeId: group.id, subjectId: subject.id })); expect(review.status, JSON.stringify(review.data)).toBe(200); expect(review.data.missingGrades.map((x:any) => x.studentId).sort()).toEqual(children.map(x => x.id).sort()); expect(review.data.missingCount).toBe(2);
        const grid=await f.teacherAgent.send('/journal/grid?'+new URLSearchParams({termId:f.term.id,scopeId:group.id,from:f.d,to:f.d}));expect(grid.status,JSON.stringify(grid.data)).toBe(200);expect(grid.data.students).toHaveLength(2);
    });
    it('revokes grants immediately and refuses to grant access to another teacher',async()=>{
        const f=fixture,d=await open();await tick(day(add(f.d,3))+'T19:00:00.000Z');
        const g=await f.a.send('/journal/lessons/'+d.lesson.id+'/grants','POST',{userId:f.users.TEACHER.id,expiresAt:new Date(Date.now()+3600000).toISOString(),reason:'Synthetic scope and revocation'});expect(g.status).toBe(201);
        expect((await f.teacherAgent.send('/journal/lessons/'+d.lesson.id)).data.editable).toBe(true);
        expect((await f.a.send('/journal/grants/'+g.data.id+'/revoke','POST',{reason:'Synthetic revoked authorization'})).status).toBe(201);
        expect((await f.teacherAgent.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(d))).data.code).toBe('JOURNAL_CLOSED');
    });
    it('closes across pupil batches and retains formula sources without copying full descriptions',async()=>{
        const f=fixture;await fixtures.room.update({where:{id:f.room.id},data:{capacity:100,version:{increment:1}}});await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{capacity:100,version:{increment:1}}});
        const extra=Array.from({length:49},(_,n)=>({id:randomUUID(),schoolId:'school',lastName:'Synthetic',firstName:'Batch '+n,birthDate:new Date('2012-01-01'),status:'ACTIVE'}));await fixtures.student.createMany({data:extra});await fixtures.classEnrollment.createMany({data:extra.map(s=>({schoolId:'school',studentId:s.id,classId:f.classes[0].id,startDate:f.start,endDate:f.until}))});
        const d=await open();await f.a.send('/journal/policies','POST',policy());expect(d.students).toHaveLength(50);
        for(const page of [1,2]){const detail=(await f.a.send('/journal/lessons/'+d.lesson.id+'?page='+page)).data;const body={...saveBody(detail),marks:detail.students.map((p:any)=>({...saveBody(detail,p.id,80).marks[0]}))};expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',body)).status).toBe(201)}
        const close=await f.a.send('/journal/terms/'+f.term.id,'POST',{action:'CLOSE',version:0,reason:'Synthetic batched finalization'});expect(close.status,JSON.stringify(close.data)).toBe(201);
        const frozen=await db.journalTermState.findUnique({where:{termId:f.term.id}});expect(frozen.results).toHaveLength(51);expect(frozen.results[0].sources).toHaveLength(0);expect(frozen.results[0].sourceIds).toHaveLength(1);
        const result=await f.a.send('/journal/results?'+query());expect(result.status,JSON.stringify(result.data)).toBe(200);expect(result.data.students[0].terms[0].result.sources[0].score).toBe(80);
        const mine=await f.parent.send('/journal/mine');expect(mine.data.annuals).toHaveLength(1);expect(mine.data.annuals[0].value).toBe(80);expect(JSON.stringify(mine.data)).not.toContain(extra[0].id);
    });
    it('blocks academic accounts atomically, invalidates old sessions and never changes roles',async()=>{
        const f=fixture,path='/journal/accounts/'+f.users.TEACHER.id+'/state',body={version:0,active:false,reason:'Synthetic access revocation'};
        const lesson=await open();const grant=await f.a.send('/journal/lessons/'+lesson.lesson.id+'/grants','POST',{userId:f.users.TEACHER.id,expiresAt:new Date(Date.now()+3600000).toISOString(),reason:'Synthetic account-bound reopening'});expect(grant.status).toBe(201);
        expect((await f.teacherAgent.send(path,'POST',body)).status).toBe(403);expect((await f.a.send('/journal/accounts/'+f.users.DIRECTOR.id+'/state','POST',body)).status).toBe(404);
        await migration.query(`ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_account_state_audit CHECK("action"<>'ACADEMIC_ACCOUNT_STATE_CHANGED') NOT VALID`);
        try{expect((await f.a.send(path,'POST',body)).status).toBe(500);expect((await db.user.findUnique({where:{id:f.users.TEACHER.id}})).active).toBe(true);expect((await db.journalGrant.findUnique({where:{id:grant.data.id}})).revokedAt).toBeNull();expect((await f.teacherAgent.send('/auth/me')).status).toBe(200)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_account_state_audit')}
        expect((await f.a.send(path,'POST',body)).status).toBe(201);expect((await f.teacherAgent.send('/auth/me')).status).toBe(401);expect((await db.user.findUnique({where:{id:f.users.TEACHER.id}})).role).toBe('TEACHER');
        expect((await db.journalGrant.findUnique({where:{id:grant.data.id}})).revokedAt).toBeTruthy();
        expect((await f.a.send(path,'POST',{...body,active:true,version:1})).status).toBe(201);expect((await f.teacherAgent.send('/auth/me')).status).toBe(401);expect((await f.a.send(path,'POST',{...body,role:'DIRECTOR',version:2})).status).toBe(400);
    });
});

describe('electronic journal workspace: weighted terms and scoped class views',()=>{
 const schoolPolicy=(f=fixture,extra={})=>({academicYearId:f.year.id,termId:f.term.id,minimumCount:5,currentWeight:40,controlWeight:35,finalWeight:25,passingScore:56,correctionDays:3,notifyParents:true,blockAbsent:true,types:[{code:'KN',name:'Synthetic daily',group:'CURRENT'},{code:'OG',name:'Synthetic oral',group:'CURRENT'},{code:'NI',name:'Synthetic control',group:'CONTROL'},{code:'CI',name:'Synthetic exam',group:'FINAL'}],reason:'Synthetic school grading approval',...extra});
 it('restricts policy management, validates weights and unknown fields, and audits immutable policy snapshots',async()=>{
  const f=fixture;
  expect((await new Agent().send('/journal-workspace/policy')).status).toBe(401);
  for(const a of [f.teacherAgent,f.parent,f.student,f.assistant,f.accountant])expect((await a.send('/journal-workspace/policy')).status).toBe(403);
  expect((await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{finalWeight:30}))).status).toBe(400);
  expect((await f.a.send('/journal-workspace/policy','POST',{...schoolPolicy(),canReopen:true})).status).toBe(400);
  const r=await f.a.send('/journal-workspace/policy','POST',schoolPolicy());expect(r.status,JSON.stringify(r.data)).toBe(201);expect(r.data.subjectId).toBeNull();
  expect((await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{baseId:r.data.id,currentWeight:50,controlWeight:25}))).data.code).toBe('JOURNAL_POLICY_DATE');
  await expect(db.gradingPolicy.update({where:{id:r.data.id},data:{minimumCount:1}})).rejects.toBeDefined();
  const audit=await db.auditEvent.findFirst({where:{action:'GRADING_POLICY_CREATED',entityId:r.data.id}});expect(audit?.after).toMatchObject({settings:{currentWeight:40,controlWeight:35,finalWeight:25}});
 });
 it('calculates 40/35/25 from separate groups, preserves provisional results, and excludes absent controls with retake support',async()=>{
  const f=fixture;expect((await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{minimumCount:2}))).status).toBe(201);
  let d=await open();const first=await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(d,f.students[0].id,90));expect(first.status,JSON.stringify(first.data)).toBe(201);
  d=(await f.a.send('/journal/lessons/'+d.lesson.id)).data;
  const oral=await f.a.send('/journal/lessons/'+d.lesson.id+'/assessments','POST',{version:d.lesson.version,kind:'CURRENT',typeCode:'OG',name:'Synthetic oral'});expect(oral.status,JSON.stringify(oral.data)).toBe(201);
  d=(await f.a.send('/journal/lessons/'+d.lesson.id)).data;let body=saveBody(d,f.students[0].id,70);body.assessmentId=oral.data.id;body.marks[0].version=-1;expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',body)).status).toBe(201);
  d=(await f.a.send('/journal/lessons/'+d.lesson.id)).data;
  const control=await f.a.send('/journal/lessons/'+d.lesson.id+'/assessments','POST',{version:d.lesson.version,kind:'CONTROL',typeCode:'NI',name:'Synthetic control'});expect(control.status).toBe(201);
  d=(await f.a.send('/journal/lessons/'+d.lesson.id)).data;body=saveBody(d,f.students[0].id,60);body.assessmentId=control.data.id;body.marks[0].version=-1;expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',body)).status).toBe(201);
  const final=await fixtures.journalAssessment.create({data:{schoolId:'school',lessonId:d.lesson.id,kind:'FINAL',typeCode:'CI',name:'Synthetic approved exam'}});
  await fixtures.journalMark.create({data:{schoolId:'school',lessonId:d.lesson.id,assessmentId:final.id,studentId:f.students[0].id,status:'SCORED',score:100,authorId:f.users.DIRECTOR.id}});
  const grid=await f.a.send('/journal/grid?'+query());expect(grid.status,JSON.stringify(grid.data)).toBe(200);expect(grid.data.averages.find((x:any)=>x.studentId===f.students[0].id)).toMatchObject({value:78,status:'READY',components:{CURRENT:{count:2,average:80},CONTROL:{average:60},FINAL:{average:100}}});
  expect((await f.teacherAgent.send('/journal/lessons/'+d.lesson.id+'/assessments','POST',{version:(await f.teacherAgent.send('/journal/lessons/'+d.lesson.id)).data.lesson.version,kind:'FINAL',name:'Forged exam'})).status).toBe(400);
 });
 it('blocks absent grades server-side, creates no-show control marks, preserves homework and rejects stale grade writes',async()=>{
  const f=fixture,d=await open();const b=saveBody(d,f.students[0].id,null);b.attendance=[{studentId:f.students[0].id,attendance:'ABSENT',attendanceNote:''}] as any;expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',{...b,marks:[],homework:'Synthetic homework'})).status).toBe(201);
  expect((await f.teacherAgent.send('/journal/marks/quick','POST',{sourceId:f.source.id,date:f.d,studentId:f.students[0].id,score:90,version:-1})).data.code).toBe('JOURNAL_ABSENT');
  const fresh=(await f.a.send('/journal/lessons/'+d.lesson.id)).data;expect(fresh.lesson.homework).toBe('Synthetic homework');
  expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(fresh))).data.code).toBe('JOURNAL_ABSENT');
  const c=await f.a.send('/journal/lessons/'+d.lesson.id+'/assessments','POST',{version:fresh.lesson.version,kind:'CONTROL',name:'Synthetic absent control'});expect(c.status).toBe(201);
  expect(await db.journalMark.findUnique({where:{assessmentId_studentId:{assessmentId:c.data.id,studentId:f.students[0].id}}})).toMatchObject({score:null,status:'NOT_SUBMITTED'});
  expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',{...saveBody(fresh),marks:[]})).data.code).toBe('JOURNAL_STALE');
 });
 it('allows homeroom class summaries and scoped read-only fan views while refusing other classes and fan editing',async()=>{
  const f=fixture;await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{homeroomTeacherId:f.teacher.id}});
  const d=await open();expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(d))).status).toBe(201);
  const own=await f.teacherAgent.send('/journal-workspace/class','POST',{classId:f.classes[0].id,termId:f.term.id});expect(own.status,JSON.stringify(own.data)).toBe(201);expect(own.data.students.some((p:any)=>p.id===f.students[2].id)).toBe(false);expect(own.data.readonly).toBe(true);
  expect((await f.teacherAgent.send('/journal-workspace/class','POST',{classId:f.classes[1].id,termId:f.term.id})).status).toBe(404);
  for(const a of [f.parent,f.student,f.accountant])expect((await a.send('/journal-workspace/class','POST',{classId:f.classes[0].id,termId:f.term.id})).status).toBe(403);
  const view=await f.teacherAgent.send('/journal-workspace/class-subject','POST',{classId:f.classes[0].id,termId:f.term.id,subjectId:f.subject.id});expect(view.status).toBe(201);expect(view.data.readonly).toBe(true);expect(view.data.marks.every((m:any)=>m.comment==='')).toBe(true);expect(view.data.columns.every((c:any)=>c.quickEditable===false)).toBe(true);
  const file=await f.teacherAgent.send('/journal-workspace/class/export','POST',{classId:f.classes[0].id,termId:f.term.id});expect(file.status,JSON.stringify(file.data)).toBe(201);expect(file.data.subarray(0,2).toString()).toBe('PK');expect(file.headers.get('cache-control')).toBe('no-store');
 });
 it('returns all monthly homeroom subject lessons without widening class access or exposing private comments',async()=>{
  const f=fixture;await fixtures.schoolClass.update({where:{id:f.classes[0].id},data:{homeroomTeacherId:f.teacher.id}});
  const detail=await open();expect((await f.a.send('/journal/lessons/'+detail.lesson.id+'/save','POST',saveBody(detail))).status).toBe(201);
  const original=await fixtures.journalLesson.findUniqueOrThrow({where:{id:detail.lesson.id}}), parts=await fixtures.journalParticipant.findMany({where:{lessonId:original.id}});
  const byMonth=new Map<string,string[]>();
  for(let i=0;i<30;i++){const date=day(add(f.d,i));if(date===f.d)continue;const month=date.slice(0,7);byMonth.set(month,[...(byMonth.get(month)||[]),date]);}
  const [month,dates]=[...byMonth].sort((a,b)=>b[1].length-a[1].length)[0];
  for(const date of dates.slice(0,13)){
   const lesson=await fixtures.journalLesson.create({data:{...original,id:randomUUID(),date:add(date,0)}});
   await fixtures.journalParticipant.createMany({data:parts.map((p:any)=>({...p,lessonId:lesson.id}))});
  }
  const body={classId:f.classes[0].id,termId:f.term.id,subjectId:f.subject.id,month};
  const view=await f.teacherAgent.send('/journal-workspace/class-subject','POST',body);
  expect(view.status,JSON.stringify(view.data)).toBe(201);expect(view.data.columns.length).toBeGreaterThanOrEqual(13);
  expect(view.data.columns.every((c:any)=>c.date.startsWith(month)&&!c.quickEditable)).toBe(true);
  expect(view.data.students.some((p:any)=>p.id===f.students[2].id)).toBe(false);
  expect(view.data.marks.every((m:any)=>m.comment===''&&m.authorId==='')).toBe(true);
  expect(view.data.access.correct).toBe(false);expect(view.data.readonly).toBe(true);
  const legacy=await f.teacherAgent.send('/journal-workspace/class-subject','POST',{...body,month:undefined});expect(legacy.status).toBe(201);expect(legacy.data.columns).toHaveLength(11);
  for(const month of ['2026-13','2026-2','1900-01'])expect((await f.teacherAgent.send('/journal-workspace/class-subject','POST',{...body,month})).status).toBe(400);
  expect((await f.teacherAgent.send('/journal-workspace/class-subject','POST',{...body,classId:f.classes[1].id})).status).toBe(404);
  expect((await f.teacherAgent.send('/journal-workspace/class-subject','POST',{...body,subjectId:randomUUID()})).status).toBe(404);
  for(const a of [new Agent(),f.parent,f.student,f.accountant]){if(!a.csrf)await a.prepare();expect([401,403]).toContain((await a.send('/journal-workspace/class-subject','POST',body)).status);}
  const privateMonth=await f.teacherAgent.send('/journal-workspace/class-subject','POST',{...body,month:f.d.slice(0,7)});
  expect(privateMonth.status).toBe(201);expect(privateMonth.data.marks.find((m:any)=>m.studentId===f.students[0].id)).toMatchObject({score:80,comment:'',authorId:''});
 });
 it('honors guardian grade preferences in both outbox and inbox',async()=>{
  const f=fixture;
  await f.parent.prepare();const b={sourceId:f.source.id,date:f.d,studentId:f.students[0].id,score:81,version:-1};const saved=await f.teacherAgent.send('/journal/marks/quick','POST',b);expect(saved.status).toBe(201);
  expect(await db.attendanceNotice.count({where:{event:'GRADE',studentId:f.students[0].id}})).toBe(1);
  expect((await f.parent.send('/community/inbox')).data.items.some((x:any)=>x.title==='Yangi baho')).toBe(true);
  await fixtures.guardian.update({where:{id:f.guardian.id},data:{notifyGrades:false}});
  expect((await f.teacherAgent.send('/journal/marks/quick','POST',{...b,version:0,score:82})).status).toBe(201);
  expect(await db.attendanceNotice.count({where:{event:'GRADE',studentId:f.students[0].id}})).toBe(1);
  expect((await f.parent.send('/community/inbox')).data.items.some((x:any)=>x.title==='Yangi baho')).toBe(false);
 });
 it('keeps ungraded subjects out of grading and leaves attendance records intact',async()=>{
  const f=fixture;await fixtures.subject.update({where:{id:f.subject.id},data:{graded:false}});
  expect((await f.teacherAgent.send('/journal/catalog')).data.scopes).toHaveLength(0);
  expect((await f.teacherAgent.send('/journal/lessons/open','POST',{sourceId:f.source.id,date:f.d})).data.code).toBe('JOURNAL_UNGRADED');
  expect(await db.journalLesson.count()).toBe(0);
 });
 it('applies a new policy only to future quarters and preserves a closed quarter snapshot',async()=>{
  const f=fixture;expect((await f.a.send('/journal/policies','POST',policy())).status).toBe(201);
  const d=await open();expect((await f.a.send('/journal/lessons/'+d.lesson.id+'/save','POST',{...saveBody(d),marks:f.students.slice(0,2).map((p:any)=>({studentId:p.id,status:'SCORED',score:72,version:-1,comment:'',visibleComment:false}))})).status).toBe(201);
  const closed=await f.a.send('/journal/terms/'+f.term.id,'POST',{version:0,action:'CLOSE',reason:'Synthetic close snapshot'});expect(closed.status,JSON.stringify(closed.data)).toBe(201);
  const before=await db.journalTermState.findUnique({where:{termId:f.term.id}});
  const year=await fixtures.academicYear.create({data:{schoolId:'school',name:'Synthetic following year',startDate:add(f.d,31),endDate:add(f.d,120),status:'DRAFT'}});
  const term=await fixtures.term.create({data:{schoolId:'school',academicYearId:year.id,name:'Synthetic future quarter',order:1,startDate:add(f.d,31),endDate:add(f.d,60),status:'PLANNED'}});
  const created=await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{academicYearId:year.id,termId:term.id,currentWeight:50,controlWeight:30,finalWeight:20}));expect(created.status,JSON.stringify(created.data)).toBe(201);
  const wrong=await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{academicYearId:year.id,termId:term.id,baseId:randomUUID()}));expect(wrong.data.code).toBe('JOURNAL_STALE');
  const revised=await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{academicYearId:year.id,termId:term.id,baseId:created.data.id}));expect(revised.status).toBe(201);
  expect((await db.journalTermState.findUnique({where:{termId:f.term.id}})).results).toEqual(before.results);
  const results=await f.a.send('/journal/results?'+query());expect(results.data.students.find((p:any)=>p.id===f.students[0].id).terms[0]).toMatchObject({final:true,result:{value:72}});
  expect((await f.parent.send('/journal-workspace/class/export','POST',{classId:f.classes[0].id,termId:f.term.id})).status).toBe(403);
 });
 it('sends grade SMS through the existing budgeted outbox and rechecks guardian preference before delivery',async()=>{
  const f=fixture,provider=app.get(require('../apps/api/dist/sms-provider').SmsProvider),worker=app.get(require('../apps/api/dist/attendance-worker').AttendanceWorker);
  await fixtures.guardian.update({where:{id:f.guardian.id},data:{phone:'+998900000001'}});
  await fixtures.smsBudget.create({data:{schoolId:'school',month:f.d.slice(0,7),limit:50}});
  const ready=vi.spyOn(provider,'ready').mockReturnValue(true),send=vi.spyOn(provider,'send').mockResolvedValue({state:'ACCEPTED',id:'synthetic-grade-sms'});
  try{
   const b={sourceId:f.source.id,date:f.d,studentId:f.students[0].id,score:81,version:-1};expect((await f.teacherAgent.send('/journal/marks/quick','POST',b)).status).toBe(201);
   expect(await db.attendanceNotice.findFirst({where:{event:'GRADE'}})).toMatchObject({smsState:'QUEUED'});
   await worker.once();expect(send).toHaveBeenCalledTimes(1);expect(await db.attendanceNotice.findFirst({where:{event:'GRADE'}})).toMatchObject({smsState:'ACCEPTED'});
   expect((await f.teacherAgent.send('/journal/marks/quick','POST',{...b,score:82,version:0})).status).toBe(201);
   await fixtures.guardian.update({where:{id:f.guardian.id},data:{notifyGrades:false}});await worker.once();expect(send).toHaveBeenCalledTimes(1);expect(await db.attendanceNotice.count({where:{event:'GRADE',smsState:'SKIPPED'}})).toBe(1);
  }finally{ready.mockRestore();send.mockRestore();}
 });

 it('honors a shortened correction policy in opening, grid, scoped grants and correction reasons',async()=>{
  const f=fixture;expect((await f.a.send('/journal-workspace/policy','POST',schoolPolicy(f,{correctionDays:0}))).status).toBe(201);
  const b={sourceId:f.source.id,date:f.d,studentId:f.students[0].id,score:80,version:-1};const first=await f.teacherAgent.send('/journal/marks/quick','POST',b);expect(first.status).toBe(201);
  await tick(day(add(f.d,1))+'T10:00:00Z');
  expect((await f.teacherAgent.send('/journal/lessons/'+first.data.lessonId)).data.editable).toBe(false);
  const grid=await f.teacherAgent.send('/journal/grid?'+query());expect(grid.data.columns.find((c:any)=>c.date===f.d).quickEditable).toBe(false);
  expect((await f.teacherAgent.send('/journal/marks/quick','POST',{...b,version:0,score:90})).data.code).toBe('JOURNAL_CLOSED');
  expect((await f.a.send('/journal/lessons/'+first.data.lessonId+'/grants','POST',{userId:f.users.TEACHER.id,expiresAt:new Date(Date.now()+60000).toISOString(),reason:'Synthetic limited correction approval'})).status).toBe(201);
  expect((await f.teacherAgent.send('/journal/marks/quick','POST',{...b,version:0,score:90})).data.code).toBe('JOURNAL_REASON');
  expect((await f.teacherAgent.send('/journal/marks/quick','POST',{...b,version:0,score:90,reason:'Synthetic approved grade correction'})).status).toBe(201);
  const source=await fixtures.scheduleLesson.create({data:{schoolId:'school',termId:f.term.id,slotId:f.slots[1].id,planId:f.plan.id,teacherId:f.teacher.id,roomId:f.room.id,startDate:add(f.d,0),endDate:f.until,seriesId:randomUUID()}});
  expect((await f.teacherAgent.send('/journal/lessons/open','POST',{sourceId:source.id,date:f.d})).data.code).toBe('JOURNAL_CLOSED');
 });

 it('applies date-range student excuses to unopened lessons and rejects forged attendance overrides',async()=>{
  const f=fixture;await fixtures.studentExcuse.create({data:{schoolId:'school',studentId:f.students[0].id,startDate:add(f.d,0),endDate:add(f.d,3),reason:'ILLNESS',note:'Synthetic private medical note',application:true,createdById:f.users.DIRECTOR.id}});
  const g=await f.teacherAgent.send('/journal/grid?'+query());expect(g.status).toBe(200);const c=g.data.columns.find((c:any)=>c.date===f.d);expect(g.data.attendance.find((a:any)=>a.studentId===f.students[0].id&&a.lessonId===c.key).attendance).toBe('EXCUSED');expect(JSON.stringify(g.data)).not.toContain('Synthetic private medical note');
  expect((await f.teacherAgent.send('/journal/marks/quick','POST',{sourceId:f.source.id,date:f.d,studentId:f.students[0].id,score:90,version:-1})).data.code).toBe('JOURNAL_ABSENT');expect(await db.journalLesson.count()).toBe(0);
  const d=await open();expect(d.students.find((p:any)=>p.studentId===f.students[0].id).attendance).toBe('EXCUSED');
  const b=saveBody(d);b.attendance=[{studentId:f.students[0].id,attendance:'PRESENT',attendanceNote:''}] as any;
  expect((await f.teacherAgent.send('/journal/lessons/'+d.lesson.id+'/save','POST',{...b,reason:'Synthetic forged excuse override'})).data.code).toBe('JOURNAL_ABSENT');expect(await db.journalMark.count()).toBe(0);
 });

});

describe('teacher workspace: own identity, dashboard and sessions',()=>{
 it('projects only the active teacher identity and rejects other roles and stale employment',async()=>{
  const f=fixture,anon=new Agent();await anon.prepare();expect((await anon.send('/teacher/profile')).status).toBe(401);
  for(const a of [f.a,f.parent,f.student,f.assistant,f.accountant])expect((await a.send('/teacher/profile')).status).toBe(403);
  const profile=await f.teacherAgent.send('/teacher/profile');expect(profile.status).toBe(200);expect(profile.data).toMatchObject({id:f.teacher.id,employeeNo:'JT1',login:f.users.TEACHER.login,subjects:[{id:f.subject.id}]});
  expect(Object.keys(profile.data).sort()).toEqual(['detail','employeeNo','employmentStatus','firstName','id','lastName','login','middleName','phone','position','startDate','subjects'].sort());
  expect(JSON.stringify(profile.data)).not.toMatch(/passwordHash|totp|securityVersion|tokenHash|emergencyPhone/);
  await fixtures.staffProfile.update({where:{id:f.teacher.id},data:{employmentStatus:'ON_LEAVE'}});expect((await f.teacherAgent.send('/teacher/profile')).status).toBeGreaterThanOrEqual(400);
 });
 it('shows only own journal metadata and aggregate attendance without pupils or private notes',async()=>{
  const f=fixture,d=await open();expect((await f.teacherAgent.send('/journal/lessons/'+d.lesson.id+'/save','POST',saveBody(d))).status).toBe(201);
  const home=await f.teacherAgent.send('/teacher/home');expect(home.status).toBe(200);expect(home.data.lessons).toHaveLength(1);expect(home.data.lessons[0]).toMatchObject({sourceId:f.source.id,marks:1,topic:'Synthetic equations'});
  expect(home.data.attendance).toHaveLength(7);expect(JSON.stringify(home.data)).not.toContain('Private teacher note');expect(JSON.stringify(home.data)).not.toContain('Synthetic private comment');expect(JSON.stringify(home.data)).not.toContain(f.students[0].id);
  expect((await f.parent.send('/teacher/home')).status).toBe(403);
 });
 it('lists and revokes only own sessions with atomic audit and no session secrets',async()=>{
  const f=fixture,own=await fixtures.session.create({data:{userId:f.users.TEACHER.id,tokenHash:digest(token()),securityVersion:f.users.TEACHER.securityVersion,expiresAt:new Date(Date.now()+3600000),lastSeenAt:new Date(),device:'Synthetic second device'}}),foreign=await fixtures.session.findFirst({where:{userId:f.users.DIRECTOR.id}}),list=await f.teacherAgent.send('/teacher/sessions');
  expect(list.status).toBe(200);expect(list.data.items.some((x:any)=>x.id===own.id)).toBe(true);expect(list.data.items.some((x:any)=>x.id===foreign.id)).toBe(false);expect(JSON.stringify(list.data)).not.toMatch(/tokenHash|ipHash/);
  const current=list.data.items.find((x:any)=>x.current);expect((await f.teacherAgent.send('/teacher/sessions/'+current.id+'/revoke','POST',{version:current.version})).status).toBe(403);
  expect((await f.teacherAgent.send('/teacher/sessions/'+foreign.id+'/revoke','POST',{version:0})).status).toBe(404);
  expect((await f.teacherAgent.send('/teacher/sessions/'+own.id+'/revoke','POST',{version:0,userId:f.users.DIRECTOR.id})).status).toBe(400);
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_teacher_session_audit CHECK(action<>\'OWN_SESSION_REVOKED\') NOT VALID');
  try{expect((await f.teacherAgent.send('/teacher/sessions/'+own.id+'/revoke','POST',{version:0})).status).toBe(500);expect(await fixtures.session.count({where:{id:own.id}})).toBe(1)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_teacher_session_audit')}
  expect((await f.teacherAgent.send('/teacher/sessions/'+own.id+'/revoke','POST',{version:0})).status).toBe(201);expect(await fixtures.session.count({where:{id:own.id}})).toBe(0);expect(await fixtures.auditEvent.count({where:{action:'OWN_SESSION_REVOKED',entityId:own.id,actorId:f.users.TEACHER.id}})).toBe(1);
 });
});

describe('teacher level recommendations: scoped advice without moving pupils',()=>{
 it('restricts higher levels to an owned active group, persists once with audit, and preserves membership',async()=>{
  const f=fixture,subject=await fixtures.subject.create({data:{code:'SYN_LEVEL',name:'Synthetic level subject'}});await fixtures.staffSubject.create({data:{staffId:f.teacher.id,subjectId:subject.id}});
  const {scheme,low,high,group,member}=await fixtures.$transaction(async(tx:any)=>{
  const scheme=await tx.groupScheme.create({data:{academicYearId:f.year.id,subjectId:subject.id,code:'SYN_LEVEL',name:'Synthetic level scheme',levelManaged:true,workspaceManaged:true,gradeFrom:8,gradeTo:8,mode:'LEVEL_GROUP',startDate:f.start,endDate:f.until}});
  const low=await tx.groupLevel.create({data:{schoolId:'school',schemeId:scheme.id,ordinal:1,name:'Synthetic beginner',code:'LOW',minimum:0,maximum:60}}),high=await tx.groupLevel.create({data:{schoolId:'school',schemeId:scheme.id,ordinal:2,name:'Synthetic advanced',code:'HIGH',minimum:61,maximum:100}});
  const group=await tx.teachingGroup.create({data:{schemeId:scheme.id,code:'SYN_LOW',name:'Synthetic beginner group',levelId:low.id,capacity:15,startDate:f.start,endDate:f.until}}),plan=await tx.classTeachingPlan.create({data:{classId:f.classes[0].id,subjectId:subject.id,schemeId:scheme.id,mode:'LEVEL_GROUP',startDate:f.start,endDate:f.until}});
  await tx.groupTeacherAssignment.create({data:{groupId:group.id,teacherId:f.teacher.id,startDate:f.start,endDate:f.until}});
  const enrollment=await tx.classEnrollment.findFirst({where:{studentId:f.students[0].id,classId:f.classes[0].id}}),member=await tx.groupMember.create({data:{schemeId:scheme.id,groupId:group.id,planId:plan.id,studentId:f.students[0].id,enrollmentId:enrollment.id,startDate:f.start,endDate:f.until}});
  await tx.scheduleLesson.create({data:{termId:f.term.id,slotId:f.slots[1].id,groupId:group.id,teacherId:f.teacher.id,roomId:f.room.id,startDate:add(f.d,0),endDate:f.until,seriesId:randomUUID()}});
   await tx.teachingGroup.create({data:{schemeId:scheme.id,code:'SYN_HIGH',name:'Synthetic advanced group',levelId:high.id,capacity:15,startDate:f.start,endDate:f.until}});
   return {scheme,low,high,group,member};
  });
  const options=await f.teacherAgent.send('/teacher/levels?scopeId='+group.id);expect(options.status,JSON.stringify(options.data)).toBe(200);expect(options.data).toEqual({current:{id:low.id,name:low.name},levels:[{id:high.id,name:high.name}]});
  const body={scopeId:group.id,studentId:f.students[0].id,toLevelId:high.id,reason:'Synthetic evidence for higher level',requestKey:randomUUID()};
  expect((await f.parent.send('/teacher/recommendations','POST',body)).status).toBe(403);
  expect((await f.teacherAgent.send('/teacher/recommendations','POST',{...body,studentId:f.students[2].id})).status).toBe(403);
  expect((await f.teacherAgent.send('/teacher/recommendations','POST',{...body,toLevelId:low.id})).status).toBe(400);
  expect((await f.teacherAgent.send('/teacher/recommendations','POST',{...body,teacherId:f.teacher.id})).status).toBe(400);
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_teacher_recommendation_audit CHECK(action<>\'TEACHER_LEVEL_RECOMMENDED\') NOT VALID');
  try{expect((await f.teacherAgent.send('/teacher/recommendations','POST',body)).status).toBe(500);expect(await fixtures.teacherLevelRecommendation.count()).toBe(0);expect(await fixtures.groupMember.findUnique({where:{id:member.id}})).toEqual(member)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_teacher_recommendation_audit')}
  const result=await f.teacherAgent.send('/teacher/recommendations','POST',body);expect(result.status,JSON.stringify(result.data)).toBe(201);expect((await f.teacherAgent.send('/teacher/recommendations','POST',body)).data.id).toBe(result.data.id);
  expect(await fixtures.teacherLevelRecommendation.count()).toBe(1);expect(await fixtures.groupMember.findUnique({where:{id:member.id}})).toEqual(member);expect(await fixtures.auditEvent.count({where:{action:'TEACHER_LEVEL_RECOMMENDED',entityId:result.data.id,actorId:f.users.TEACHER.id}})).toBe(1);expect(await fixtures.attendanceNotice.count({where:{event:'TEACHER_LEVEL_RECOMMENDED',userId:f.users.DIRECTOR.id}})).toBe(1);
 });
});

describe('teacher quarterly exports: complete authorized roster and audited delivery',()=>{
 it('exports server-calculated quarter results only for the teacher course and with mandatory audit',async()=>{
  const f=fixture,body={scopeId:f.plan.id,termId:f.term.id};
  expect((await f.parent.send('/teacher/quarters/export','POST',body)).status).toBe(403);
  expect((await f.teacherAgent.send('/teacher/quarters/export','POST',{...body,scopeId:randomUUID()})).status).toBe(403);
  expect((await f.teacherAgent.send('/teacher/quarters/export','POST',{...body,userId:f.users.DIRECTOR.id})).status).toBe(400);
  await migration.query('ALTER TABLE "AuditEvent" ADD CONSTRAINT reject_teacher_export_audit CHECK(action<>\'JOURNAL_EXPORTED\') NOT VALID');
  try{expect((await f.teacherAgent.send('/teacher/quarters/export','POST',body)).status).toBe(500)}finally{await migration.query('ALTER TABLE "AuditEvent" DROP CONSTRAINT reject_teacher_export_audit')}
  const result=await f.teacherAgent.send('/teacher/quarters/export','POST',body);expect(result.status,JSON.stringify(result.data)).toBe(201);expect(result.headers.get('content-type')).toContain('spreadsheetml');expect(result.data.subarray(0,2).toString()).toBe('PK');expect(result.headers.get('cache-control')).toContain('no-store');
  const events=await fixtures.auditEvent.findMany({where:{action:'JOURNAL_EXPORTED',entityId:f.plan.id,actorId:f.users.TEACHER.id}});expect(events).toHaveLength(1);expect(events[0].after).toMatchObject({count:2,termId:f.term.id,kind:'QUARTERS'});
 });
});
