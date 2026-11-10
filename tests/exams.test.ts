import {domainFixtureFetch,prepareAccountantFixture} from './fixtures/studio-domain';
import { readXlsx } from './fixtures/read-xlsx';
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
    for (const [module, name] of [['level-groups','LevelGroupService'],['pupil-import','PupilImportService'],['staff-import', 'StaffImportService'], ['teacher-import', 'TeacherImportService'], ['student-import', 'StudentImportService'], ['group-import', 'GroupImportService'], ['schedule-import', 'ScheduleImportService']])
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
    await fixtures.studentGuardian.create({ data: { cabinetAccess:true, schoolId: 'school', studentId: students[0].id, guardianId: guardian.id, relationship: 'FATHER', financialAccess: true, notifications: true, confirmedById: users.DIRECTOR.id, validFrom: new Date(Date.now() - 60000) } });
    const a = await agent(users.DIRECTOR.id), teacherAgent = await agent(users.TEACHER.id), parent = await agent(users.PARENT.id), student = await agent(users.STUDENT.id), assistant = await agent(users.ASSISTANT.id), accountant = await agent(users.ACCOUNTANT.id);
    fixture = { d, start, end, until, year, term, subject, room, classes, teacher, plan, bell, slots, source, students, guardian, users, a, teacherAgent, parent, student, assistant, accountant };
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
afterAll(async () => {
    if (app)
        await app.close();
    await db.$disconnect();
    await fixtures.$disconnect();
    await migration.end();
});
async function open(f = fixture) { const r = await f.a.send('/journal/lessons/open', 'POST', { sourceId: f.source.id, date: f.d }); expect(r.status, JSON.stringify(r.data)).toBe(201); const detail = await f.a.send('/journal/lessons/' + r.data.id); expect(detail.status, JSON.stringify(detail.data)).toBe(200); return detail.data; }
const reason = 'Synthetic examination authorization';
async function post(path: string, body: unknown, a = fixture.a) { const result = await a.send(path, 'POST', body); expect(result.status, JSON.stringify(result.data)).toBe(201); return result.data; }
async function approvedLargeExport(path: string, body: unknown) {
    const pending = await fixture.a.send(path, 'POST', body);
    expect(pending.status, JSON.stringify(pending.data)).toBe(403);
    expect(pending.data.code).toBe('SECURITY_APPROVAL_REQUIRED');
    const secret='JBSWY3DPEHPK3PXP', u=await fixtures.user.create({data:{login:'synthetic_approver_'+randomUUID(),name:'Synthetic second approver',role:'ASSISTANT',passwordHash:fixture.users.ASSISTANT.passwordHash,totpEncrypted:require('../apps/api/dist/crypto').encrypt(secret)}});
    await fixtures.staffProfile.create({data:{schoolId:'school',userId:u.id,employeeNo:'APP_'+randomUUID().slice(0,8),firstName:'Synthetic',lastName:'Export approver',kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:fixture.start}});
    const reviewer=await agent(u.id),decisionPath='/security-studio/changes/'+pending.data.requestId+'/decision',decisionBody={version:0,action:'APPROVE',reason:'Synthetic large cohort export review'};
    const challenge=await reviewer.send(decisionPath,'POST',decisionBody);
    expect(challenge.data.code).toBe('SECURITY_STEP_UP_REQUIRED');
    const proof=await reviewer.send('/security-studio/proof','POST',{challengeId:challenge.data.detail.challengeId,code:require('../apps/api/dist/auth').totp(secret).generate()});
    expect(proof.status,JSON.stringify(proof.data)).toBe(201);
    expect((await reviewer.send(decisionPath,'POST',decisionBody,{'x-security-proof':proof.data.proofId})).status).toBe(201);
    return post(path,body);
}
async function question(overrides: any = {}) { return post('/exams/questions', { subjectId: fixture.subject.id, grade: 8, topic: 'Synthetic algebra', difficulty: 'MEDIUM', kind: 'CHOICE', text: 'Synthetic private question', options: ['Alpha', 'Beta'], answer: 1, maxPoints: 10, active: true, reason, ...overrides }); }
function examBody(overrides: any = {}) { const f = fixture; return { requestKey: randomUUID(), name: 'Synthetic examination', kind: 'QUARTER', mode: 'PAPER', academicYearId: f.year.id, termId: f.term.id, subjectId: f.subject.id, startsAt: f.d + 'T11:00:00Z', endsAt: f.d + 'T12:00:00Z', duration: 30, roomId: f.room.id, invigilatorId: f.teacher.id, passingPercent: 60, maximumAttempts: 3, retakeRule: 'BEST', countInJournal: false, assessmentKind: 'CONTROL', conflictReason: '', scopes: [{ sourceId: f.plan.id }], reason, ...overrides }; }
async function exam(options: any = {}) { const questions = options.questions || [await question()], body = examBody(options.body), e = await post('/exams', body); await post('/exams/' + e.id + '/variants', { version: 0, name: 'Synthetic variant', questionIds: questions.map((q: any) => q.id) }); return { id: e.id, body, questions }; }
async function detail(e: any, a = fixture.a) { const r = await a.send('/exams/' + e.id); expect(r.status, JSON.stringify(r.data)).toBe(200); return r.data; }
async function plan(e: any) { const d = await detail(e); return post('/exams/' + e.id + '/plan', { version: d.exam.version, reason }); }
async function grading(e: any) { await tick(fixture.d + 'T12:01:00Z'); const d = await detail(e); return post('/exams/' + e.id + '/grading', { version: d.exam.version, reason }); }
async function attempt(e: any, studentId = fixture.students[0].id, a = fixture.teacherAgent) { return post('/exams/' + e.id + '/participants/' + studentId + '/attempt', {}, a); }
async function grade(e: any, studentId: string, rawScore?: number, a = fixture.teacherAgent, extra: any = {}) { const current = await attempt(e, studentId, a); return post('/exams/' + e.id + '/participants/' + studentId + '/grade', { version: current.version, state: rawScore === undefined ? 'ABSENT' : 'GRADED', items: [], ...(rawScore === undefined ? {} : { rawScore }), note: '', ...extra }, a); }
async function decision(e: any, action: string) { const d = await detail(e); return post('/exams/' + e.id + '/' + action, { version: d.exam.version, reason }); }
describe('examinations: authorization, immutable variants and planning', () => {
    it('denies anonymous, accountants and ungranted assistants; never returns question keys to personal accounts', async () => { const f = fixture, anonymous = new Agent(); expect((await anonymous.send('/exams')).status).toBe(401); for (const a of [f.assistant, f.accountant])
        for (const path of ['/exams', '/exams/catalog', '/exams/questions'])
            expect((await a.send(path)).status).toBe(403); for (const a of [f.teacherAgent, f.student, f.parent])
        expect((await a.send('/exams/questions')).status).toBe(403); const q = await question(); for (const a of [f.teacherAgent, f.student, f.parent])
        expect((await a.send('/exams/questions', 'POST', { subjectId: f.subject.id })).status).not.toBe(201); expect((await f.a.send('/exams/questions')).data.items[0].answer).toBe(q.answer); expect(q).not.toHaveProperty('schoolId'); expect(q).not.toHaveProperty('createdById'); });
    it('validates questions, forged fields, stale versions and unsafe ownership', async () => { const f = fixture, q = await question(); const body = { ...q, reason }; for (const k of ['id', 'schoolId', 'createdById', 'createdAt', 'code'])
        delete body[k]; expect((await f.a.send('/exams/questions', 'POST', { ...body, answer: 2 })).status).toBe(400); expect((await f.a.send('/exams/questions', 'POST', { ...body, schoolId: 'foreign' })).status).toBe(400); expect((await f.a.send('/exams/questions/' + q.id, 'PATCH', { ...body, version: 4 })).status).toBe(409); expect((await f.a.send('/exams/questions', 'POST', { ...body, kind: 'WRITTEN', options: [], answer: 0 })).status).toBe(400); expect((await f.a.send('/exams/questions', 'POST', { ...body, subjectId: randomUUID() })).status).toBe(404); expect((await f.a.send('/exams', 'POST', { ...examBody(), createdById: f.users.TEACHER.id })).status).toBe(400); expect((await f.a.send('/exams', 'POST', examBody(), { 'x-csrf-token': '' })).status).toBe(403); });
    it('snapshots variants, preserves bank edits, and makes planned variants and roster immutable', async () => { const f = fixture, e = await exam(), q = e.questions[0]; await f.a.send('/exams/questions/' + q.id, 'PATCH', { subjectId: q.subjectId, grade: q.grade, topic: q.topic, difficulty: q.difficulty, kind: q.kind, text: 'Edited bank question', options: q.options, answer: 0, maxPoints: 10, active: true, version: q.version, reason }); const before = await detail(e); expect(before.variants[0].questions[0].answer).toBe(1); await plan(e); expect(await fixtures.examParticipant.count()).toBe(2); expect((await f.a.send('/exams/' + e.id + '/variants', 'POST', { version: 2, name: 'Forbidden', questionIds: [q.id] })).status).toBe(409); await expect(db.examVariant.delete({ where: { id: before.variants[0].id } })).rejects.toThrow(); await expect(db.examParticipant.updateMany({ data: { studentName: 'Tampered' } })).rejects.toThrow(); expect((await f.a.send('/exams/' + e.id, 'PATCH', { ...e.body, version: 2, name: 'Tampered' })).status).toBe(409); });
    it('supports random/manual variants, rejects shortages, unknown questions and duplicate submissions', async () => { const e = await exam(); await question({ text: 'Second question' }); let d = await detail(e); await post('/exams/' + e.id + '/variants', { version: d.exam.version, name: 'Random', count: 2, grade: 8, topic: 'Synthetic algebra' }); d = await detail(e); expect(d.variants).toHaveLength(2); expect((await fixture.a.send('/exams/' + e.id + '/variants', 'POST', { version: d.exam.version, name: 'Not enough', count: 3 })).status).toBe(400); expect((await fixture.a.send('/exams/' + e.id + '/variants', 'POST', { version: d.exam.version, name: 'Foreign', questionIds: [randomUUID()] })).status).toBe(404); expect((await fixture.a.send('/exams', 'POST', e.body)).status).toBe(409); });
    it('checks real-time room/teacher/pupil collisions and requires an explicit ordinary-lesson acknowledgement', async () => { const f = fixture, e = await exam({ body: { startsAt: f.d + 'T03:30:00Z', endsAt: f.d + 'T04:30:00Z' } }); await tick(f.d + 'T02:00:00Z'); const p = await post('/exams/' + e.id + '/preview', { version: 1 }); expect(p.warnings.length).toBeGreaterThan(0); expect((await f.a.send('/exams/' + e.id + '/plan', 'POST', { version: 1, reason })).status).toBe(409); await f.a.send('/exams/' + e.id, 'PATCH', { ...e.body, version: 1, conflictReason: 'Synthetic ordinary lesson acknowledgement' }); await plan(e); expect(await fixtures.scheduleLesson.count()).toBe(1); const second = await exam({ body: { startsAt: f.d + 'T03:45:00Z', endsAt: f.d + 'T04:45:00Z', conflictReason: 'Synthetic acknowledgement' } }); expect((await f.a.send('/exams/' + second.id + '/plan', 'POST', { version: 1, reason })).status).toBe(409); });
    it('rejects wrong subject/year sources, missing teachers, out-of-period dates and inadequate room capacity', async () => { const f = fixture; expect((await f.a.send('/exams', 'POST', examBody({ subjectId: randomUUID() }))).status).toBe(400); expect((await f.a.send('/exams', 'POST', examBody({ scopes: [{ sourceId: randomUUID() }] }))).status).toBe(400); expect((await f.a.send('/exams', 'POST', examBody({ startsAt: '2020-01-01T08:00:00Z', endsAt: '2020-01-01T09:00:00Z' }))).status).toBe(400); const tiny = await fixtures.room.create({ data: { schoolId: 'school', code: 'EX_TINY', name: 'Synthetic tiny room', capacity: 1, type: 'GENERAL' } }); const e = await exam({ body: { roomId: tiny.id } }); expect((await f.a.send('/exams/' + e.id + '/plan', 'POST', { version: 1, reason })).status).toBe(400); await fixtures.staffSubject.deleteMany(); expect((await f.a.send('/exams/' + e.id + '/preview', 'POST', { version: 1 })).status).toBe(400); });
    it('requires audit for parent and child writes and rolls the entire plan back on audit failure', async () => { const f = fixture, e = await exam(), service = app.get(require('../apps/api/dist/exam-core').ExamCore); await expect(db.exam.update({ where: { id: e.id }, data: { version: { increment: 1 } } })).rejects.toThrow(); await expect(db.examVariant.deleteMany({ where: { examId: e.id } })).rejects.toThrow(); const original = service.record.bind(service); vi.spyOn(service, 'record').mockImplementation(async (...args: any[]) => { if (args[2] === 'EXAM_PLANNED')
        throw Error('Synthetic required audit failure'); return original(...args); }); expect((await f.a.send('/exams/' + e.id + '/plan', 'POST', { version: 1, reason })).status).toBe(500); expect(await db.examParticipant.count()).toBe(0); expect((await db.exam.findUnique({ where: { id: e.id } })).status).toBe('DRAFT'); });
});
describe('examinations: online deadlines, automatic and written grading', () => {
    it('keeps keys and scores private, resumes saved answers and grades written responses only through the assigned teacher', async () => { const f = fixture, choice = await question(), written = await question({ kind: 'WRITTEN', text: 'Explain the method', options: [], answer: undefined, maxPoints: 5 }), e = await exam({ questions: [choice, written], body: { mode: 'ONLINE' } }); await plan(e); expect((await f.student.send('/exams/' + e.id + '/start', 'POST', {})).status).toBe(409); await tick(f.d + 'T11:01:00Z'); let a = await post('/exams/' + e.id + '/start', {}, f.student); expect(a.questions.every((q: any) => !('answer' in q))).toBe(true); expect(a).not.toHaveProperty('grading'); expect(a).not.toHaveProperty('rawScore'); a = await post('/exams/attempts/' + a.id + '/answers', { version: a.version, answers: [{ questionId: choice.id, choice: 1 }, { questionId: written.id, text: 'Synthetic written response' }] }, f.student); const resumed = await post('/exams/' + e.id + '/start', {}, f.student); expect(resumed.answers).toHaveLength(2); a = await post('/exams/attempts/' + a.id + '/submit', { version: a.version, answers: a.answers }, f.student); expect(a.state).toBe('SUBMITTED'); expect((await f.parent.send('/exams/' + e.id)).data.results).toHaveLength(0); expect((await f.parent.send('/exams/' + e.id + '/start', 'POST', {})).status).toBe(403); await grading(e); let review = await attempt(e); expect(review.questions[0].answer).toBe(1); expect((await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/grade', 'POST', { version: review.version, state: 'GRADED', items: [], note: '' })).status).toBe(400); await post('/exams/' + e.id + '/participants/' + f.students[0].id + '/grade', { version: review.version, state: 'GRADED', items: [{ questionId: written.id, points: 5 }], note: '' }, f.teacherAgent); await grade(e, f.students[1].id); await decision(e, 'approve'); await decision(e, 'publish'); const results = (await f.parent.send('/exams/' + e.id)).data.results; expect(results).toHaveLength(1); expect(results[0].percent).toBe(100); expect(JSON.stringify((await f.parent.send('/exams/' + e.id)).data)).not.toContain('Synthetic written response'); });
    it('rejects forged questions, foreign attempts, stale versions and teacher/student grade injection', async () => { const f = fixture, e = await exam({ body: { mode: 'ONLINE' } }); await plan(e); await tick(f.d + 'T11:00:00Z'); const a = await post('/exams/' + e.id + '/start', {}, f.student); for (const body of [{ version: a.version, answers: [{ questionId: randomUUID(), choice: 1 }] }, { version: a.version, answers: [{ questionId: e.questions[0].id, choice: 3 }] }, { version: a.version, answers: [], rawScore: 10 }])
        expect((await f.student.send('/exams/attempts/' + a.id + '/answers', 'POST', body)).status).toBe(400); expect((await f.student.send('/exams/attempts/' + a.id + '/answers', 'POST', { version: 99, answers: [] })).status).toBe(409); expect((await f.parent.send('/exams/attempts/' + a.id + '/answers', 'POST', { version: a.version, answers: [] })).status).toBe(403); expect((await f.student.send('/exams/attempts/' + randomUUID() + '/answers', 'POST', { version: 0, answers: [] })).status).toBe(404); expect((await f.student.send('/exams/' + e.id + '/participants/' + f.students[1].id + '/attempt', 'POST', {})).status).toBe(403); expect((await f.teacherAgent.send('/exams/attempts/' + a.id + '/submit', 'POST', { version: a.version, answers: [] })).status).toBe(403); });
    it('uses the server deadline and never accepts the answer sent after expiry', async () => { const f = fixture, e = await exam({ body: { mode: 'ONLINE', duration: 5 } }); await plan(e); await tick(f.d + 'T11:00:00Z'); let a = await post('/exams/' + e.id + '/start', {}, f.student); const deadline = a.deadline; await tick(deadline); a = await post('/exams/attempts/' + a.id + '/answers', { version: a.version, answers: [{ questionId: e.questions[0].id, choice: 1 }] }, f.student); expect(a.locked).toBe(true); expect(a.answers).toEqual([]); expect(a.state).toBe('GRADED'); expect((await fixtures.examAttempt.findUnique({ where: { id: a.id } })).percent).toBe(0); expect((await f.student.send('/exams/attempts/' + a.id + '/submit', 'POST', { version: a.version, answers: [] })).status).toBe(409); });
    it('rolls back an answer when the request crosses its deadline while saving', async () => { const f = fixture, e = await exam({ body: { mode: 'ONLINE', duration: 5 } }); await plan(e); await tick(f.d + 'T11:00:00Z'); const a = await post('/exams/' + e.id + '/start', {}, f.student), core = app.get(require('../apps/api/dist/exam-core').ExamCore), original = core.record.bind(core); vi.spyOn(core, 'record').mockImplementation(async (...args: any[]) => { const result = await original(...args); if (args[2] === 'EXAM_ATTEMPT_ANSWERS_SAVED')
        vi.setSystemTime(new Date(a.deadline)); return result; }); expect((await f.student.send('/exams/attempts/' + a.id + '/answers', 'POST', { version: a.version, answers: [{ questionId: e.questions[0].id, choice: 1 }] })).status).toBe(409); const stored = await fixtures.examAttempt.findUnique({ where: { id: a.id } }); expect(stored.answers).toEqual([]); expect(stored.version).toBe(a.version); });
    it('bulk-finalizes expired saved attempts without treating non-attendance as zero', async () => { const f = fixture, e = await exam({ body: { mode: 'ONLINE' } }); await plan(e); await tick(f.d + 'T11:01:00Z'); let a = await post('/exams/' + e.id + '/start', {}, f.student); await post('/exams/attempts/' + a.id + '/answers', { version: a.version, answers: [{ questionId: e.questions[0].id, choice: 1 }] }, f.student); await grading(e); const stored = await fixtures.examAttempt.findUnique({ where: { id: a.id } }); expect(stored.state).toBe('GRADED'); expect(stored.percent).toBe(100); const d = await detail(e); expect(d.stats.pending).toBe(1); expect((await f.a.send('/exams/' + e.id + '/approve', 'POST', { version: d.exam.version, reason })).status).toBe(409); await grade(e, f.students[1].id); await decision(e, 'approve'); });
});
describe('examinations: results, journal integration, correction and exports', () => {
    it('autosaves draft grades without reasons, keeps absence separate, and publishes only the linked child', async () => { const f = fixture, e = await exam(); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[0].id, 9); await grade(e, f.students[1].id); let d = await detail(e); expect(d.stats.average).toBe(90); expect(d.stats.absent).toBe(1); expect((await f.parent.send('/exams/' + e.id)).data.results).toHaveLength(0); await decision(e, 'approve'); await decision(e, 'publish'); const own = (await f.student.send('/exams/' + e.id)).data; expect(own.results.map((r: any) => r.studentId)).toEqual([f.students[0].id]); expect(own.results[0].percent).toBe(90); expect(own).not.toHaveProperty('variants'); });
    it('preserves every retake, selects BEST, and requires a reason only after director-approved results are reopened', async () => { const f = fixture, e = await exam(); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[1].id); await post('/exams/' + e.id + '/retakes', { studentId: f.students[0].id, startsAt: f.d + 'T12:10:00Z', endsAt: f.d + 'T13:10:00Z', reason }); const early = await attempt(e); expect((await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/grade', 'POST', { version: early.version, state: 'GRADED', rawScore: 6, items: [], note: '' })).status).toBe(409); await tick(f.d + 'T13:11:00Z'); await grade(e, f.students[0].id, 6); let d = await detail(e); expect(d.results.find((r: any) => r.studentId === f.students[0].id).percent).toBe(80); await decision(e, 'approve'); await decision(e, 'publish'); await decision(e, 'reopen'); const current = await attempt(e); expect((await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/grade', 'POST', { version: current.version, state: 'GRADED', rawScore: 10, items: [], note: '' })).status).toBe(400); expect((await f.parent.send('/exams/' + e.id)).data.results[0].percent).toBe(80); await grade(e, f.students[0].id, 10, f.teacherAgent, { reason }); await decision(e, 'approve'); await decision(e, 'publish'); expect((await f.parent.send('/exams/' + e.id)).data.results[0].percent).toBe(100); const history = (await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/history')).data.items; expect(history.map((h: any) => h.number)).toEqual([2, 1]); const prior = await f.teacherAgent.send('/exams/' + e.id + '/attempts/' + history[1].id); expect(prior.data.percent).toBe(80); expect((await f.student.send('/exams/' + e.id + '/attempts/' + history[1].id)).status).toBe(403); expect(await fixtures.examAttempt.count({ where: { studentId: f.students[0].id } })).toBe(2); expect(await fixtures.examDecision.count({ where: { kind: 'PUBLISHED' } })).toBe(2); await expect(db.examDecision.updateMany({ data: { reason: 'Changed' } })).rejects.toThrow(); });
    it('transfers results atomically once, respects policy/closed terms and prevents journal bypass edits', async () => { const f = fixture, l = await open(), e = await exam({ body: { countInJournal: true, scopes: [{ sourceId: f.plan.id, journalLessonId: l.lesson.id }] } }); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[1].id); let d = await detail(e); expect((await f.a.send('/exams/' + e.id + '/approve', 'POST', { version: d.exam.version, reason })).status).toBe(409); expect(await fixtures.journalMark.count()).toBe(0); await fixtures.gradingPolicy.create({ data: { schoolId: 'school', academicYearId: f.year.id, subjectId: f.subject.id, classId: null, effectiveFrom: f.start, minimumCount: 1, rounding: 'INTEGER', annualPrecision: 'EXACT', retake: 'BEST', createdById: f.users.DIRECTOR.id } }); await decision(e, 'approve'); expect(await fixtures.journalMark.count()).toBe(2); const scope = await fixtures.examScope.findFirst({ where: { examId: e.id } }), marks = await fixtures.journalMark.findMany({ where: { assessmentId: scope.assessmentId } }); expect(marks.find((m: any) => m.studentId === f.students[0].id).score).toBe(80); const current = (await f.a.send('/journal/lessons/' + l.lesson.id)).data; expect((await f.a.send('/journal/lessons/' + l.lesson.id + '/save', 'POST', { version: current.lesson.version, assessmentId: scope.assessmentId, topic: 'Synthetic', privateNote: '', marks: [{ studentId: marks[0].studentId, score: 50, status: 'SCORED', comment: '', visibleComment: false, version: marks[0].version }], attendance: [], reason })).status).toBe(403); await expect(db.journalMark.update({ where: { id: marks[0].id }, data: { score: 50, version: { increment: 1 } } })).rejects.toThrow(); await decision(e, 'reopen'); await grade(e, f.students[0].id, 9, f.teacherAgent, { reason }); await decision(e, 'approve'); expect(await fixtures.journalMark.count()).toBe(2); expect((await fixtures.journalMark.findFirst({ where: { assessmentId: scope.assessmentId, studentId: f.students[0].id } })).score).toBe(90); await fixtures.term.update({ where: { id: f.term.id }, data: { status: 'CLOSED' } }); d = await detail(e); expect((await f.a.send('/exams/' + e.id + '/reopen', 'POST', { version: d.exam.version, reason })).status).toBe(409); expect((await f.a.send('/exams/' + e.id + '/approve', 'POST', { version: d.exam.version, reason })).status).toBe(409); });
    it('cancels linked grades with audit and preserves the exam and grade history', async () => { const f = fixture, l = await open(), e = await exam({ body: { countInJournal: true, scopes: [{ sourceId: f.plan.id, journalLessonId: l.lesson.id }] } }); await fixtures.gradingPolicy.create({ data: { schoolId: 'school', academicYearId: f.year.id, subjectId: f.subject.id, effectiveFrom: f.start, minimumCount: 1, rounding: 'INTEGER', annualPrecision: 'EXACT', retake: 'BEST', createdById: f.users.DIRECTOR.id } }); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[1].id); await decision(e, 'approve'); await decision(e, 'cancel'); expect(await fixtures.examParticipant.count()).toBe(2); expect(await fixtures.examAttempt.count()).toBe(2); expect((await fixtures.journalMark.findMany()).every((m: any) => m.status === 'VOIDED')).toBe(true); expect((await f.student.send('/exams/' + e.id)).status).toBe(404); });
    it('exports bounded PDFs/XLSX, protects keys and filters parent/student exports', async () => { const f = fixture, e = await exam(), d = await detail(e), variantId = d.variants[0].id; for (const kind of ['QUESTIONS', 'KEY', 'ANSWER_SHEET']) {
        const pdf = await post('/exams/' + e.id + '/export', { kind, variantId });
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    } await plan(e); expect((await f.teacherAgent.send('/exams/' + e.id + '/export', 'POST', { kind: 'KEY', variantId })).status).toBe(403); expect((await f.student.send('/exams/' + e.id + '/export', 'POST', { kind: 'QUESTIONS', variantId })).status).toBe(403); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[1].id); await decision(e, 'approve'); await decision(e, 'publish'); const xlsx = await post('/exams/' + e.id + '/export', { kind: 'RESULTS_XLSX' }, f.parent), sheets = await readXlsx(xlsx); expect(JSON.stringify(sheets)).toContain(f.students[0].studentNo); expect(JSON.stringify(sheets)).not.toContain(f.students[1].studentNo); await fixtures.studentGuardian.updateMany({ data: { validTo: new Date() } }); expect((await f.parent.send('/exams/' + e.id + '/export', 'POST', { kind: 'RESULTS_PDF' })).status).toBe(401); });
    it('revokes changed teacher qualifications and expired sessions immediately', async () => { const f = fixture, e = await exam({ body: { invigilatorId: undefined } }); await plan(e); await grading(e); await fixtures.staffSubject.deleteMany(); expect((await f.teacherAgent.send('/exams/' + e.id)).status).toBe(404); expect((await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/grade', 'POST', { version: 0, state: 'GRADED', rawScore: 10, items: [], note: '' })).status).not.toBe(201); await fixtures.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } }); expect((await f.a.send('/exams')).status).toBe(401); });
});
async function groupSource(mode: string) { const f = fixture, subject = await fixtures.subject.create({ data: { schoolId: 'school', code: 'EX_' + mode, name: 'Synthetic group subject' } }); await fixtures.staffSubject.create({ data: { schoolId: 'school', staffId: f.teacher.id, subjectId: subject.id } }); const scheme = await post('/groups/schemes', { academicYearId: f.year.id, subjectId: subject.id, code: 'EX_SCHEME', name: 'Synthetic exam scheme', mode, classIds: mode === 'LEVEL_GROUP' ? f.classes.map((c: any) => c.id) : [f.classes[0].id], startDate: day(f.start), endDate: day(f.end) }); const group = await post('/groups', { schemeId: scheme.id, code: 'EX_GROUP', name: 'Synthetic exam group', level: '', capacity: mode === 'INTERNAL_GROUP' ? 2 : 20, teacherId: f.teacher.id, startDate: day(f.start), endDate: day(f.end) }); const ids = mode === 'LEVEL_GROUP' ? [f.students[0].id, f.students[2].id] : [f.students[0].id]; await post('/groups/' + group.id + '/members', { version: group.version, date: day(f.start), studentIds: ids, reason }); return { subject, group, ids }; }
describe('examinations: grouped courses, scope isolation and concurrency', () => {
    it('batches class snapshots without including inactive or out-of-date pupils and preserves quoted names', async () => {
        const f=fixture, names={lastName:'O‘tkir "Sinov"',firstName:'Yangi',middleName:'Ali o‘g‘li'};
        await fixtures.student.update({where:{id:f.students[0].id},data:names});
        await fixtures.student.update({where:{id:f.students[1].id},data:{status:'WITHDRAWN'}});
        const second=await fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:f.classes[1].id,subjectId:f.subject.id,teacherId:f.teacher.id,mode:'WHOLE_CLASS',startDate:add(f.d,0),endDate:f.until}});
        const expired=await fixtures.student.create({data:{schoolId:'school',lastName:'Synthetic',firstName:'Expired',birthDate:new Date('2012-01-01'),status:'ACTIVE'}});
        await fixtures.classEnrollment.create({data:{schoolId:'school',studentId:expired.id,classId:f.classes[0].id,startDate:f.start,endDate:add(f.d,0)}});
        const e=await exam({body:{scopes:[{sourceId:f.plan.id},{sourceId:second.id}]}});await plan(e);
        const rows=await fixtures.examParticipant.findMany({where:{examId:e.id}});
        expect(rows.map((row:any)=>row.studentId).sort()).toEqual([f.students[0].id,f.students[2].id].sort());
        expect(rows.find((row:any)=>row.studentId===f.students[0].id)).toMatchObject({studentName:[names.lastName,names.firstName,names.middleName].join(' '),studentNo:f.students[0].studentNo,classCode:f.classes[0].code});
        await fixtures.student.update({where:{id:f.students[0].id},data:{lastName:'Changed later'}});
        expect((await fixtures.examParticipant.findFirst({where:{examId:e.id,studentId:f.students[0].id}})).studentName).toContain(names.lastName);
    });
    it('honors group membership end dates and rejects a source with no eligible pupils', async () => {
        const f=fixture,g=await groupSource('LEVEL_GROUP'),q=await question({subjectId:g.subject.id});
        await fixtures.groupMember.updateMany({where:{groupId:g.group.id,studentId:f.students[2].id},data:{endDate:add(f.d,0)}});
        const groupExam=await exam({questions:[q],body:{subjectId:g.subject.id,scopes:[{sourceId:g.group.id}]}});
        expect((await post('/exams/'+groupExam.id+'/preview',{version:1})).students).toBe(1);
        await fixtures.groupMember.updateMany({where:{groupId:g.group.id,studentId:f.students[0].id},data:{endDate:add(f.d,0)}});
        const response=await f.a.send('/exams/'+groupExam.id+'/plan','POST',{version:1,reason});
        expect(response.status).toBe(400);expect(response.data.message).toContain('uchun o‘quvchilar topilmadi');
        expect(await fixtures.examParticipant.count({where:{examId:groupExam.id}})).toBe(0);
        expect((await fixtures.exam.findUnique({where:{id:groupExam.id}})).status).toBe('DRAFT');
    });
    for (const mode of ['INTERNAL_GROUP', 'LEVEL_GROUP'])
        it('uses the dated ' + mode + ' roster without changing permanent classes', async () => { const f = fixture, g = await groupSource(mode), q = await question({ subjectId: g.subject.id }), e = await exam({ questions: [q], body: { subjectId: g.subject.id, scopes: [{ sourceId: g.group.id }] } }); await plan(e); const d = await detail(e); expect(d.scopes[0].mode).toBe(mode); expect(d.results.map((r: any) => r.studentId).sort()).toEqual([...g.ids].sort()); expect(await fixtures.student.count()).toBe(3); expect(await fixtures.classEnrollment.count()).toBe(3); expect(await fixtures.groupMember.count()).toBe(g.ids.length); });
    it('keeps another teacher and pupil out of exams, attempts, counts and exports', async () => { const f = fixture, e = await exam({ body: { invigilatorId: undefined } }); await plan(e); const user = await fixtures.user.create({ data: { schoolId: 'school', login: 'other_exam_teacher', name: 'Synthetic other teacher', role: 'TEACHER', passwordHash: 'synthetic-unusable' } }), teacher = await fixtures.staffProfile.create({ data: { schoolId: 'school', userId: user.id, employeeNo: 'EX_OTHER', lastName: 'Synthetic', firstName: 'Other', kind: 'TEACHER', position: 'Teacher', startDate: f.start } }); await fixtures.staffSubject.create({ data: { schoolId: 'school', staffId: teacher.id, subjectId: f.subject.id } }); const other = await agent(user.id); expect((await other.send('/exams')).data.items).toHaveLength(0); expect((await other.send('/exams/' + e.id)).status).toBe(404); expect((await other.send('/exams/' + e.id + '/export', 'POST', { kind: 'RESULTS_XLSX' })).status).toBe(404); await grading(e); expect((await other.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/attempt', 'POST', {})).status).toBe(404); const otherPupil = await fixtures.user.create({ data: { schoolId: 'school', login: 'other_exam_pupil', name: 'Synthetic other pupil', role: 'STUDENT', passwordHash: 'synthetic-unusable' } }); await fixtures.student.update({ where: { id: f.students[2].id }, data: { userId: otherPupil.id } }); const pupil = await agent(otherPupil.id); expect((await pupil.send('/exams/' + e.id)).status).toBe(404); expect((await pupil.send('/exams')).data.total).toBe(0); });
    it('lets a separately appointed invigilator read paper questions but never grader keys or results', async () => { const f = fixture, e = await exam(); await plan(e); await grading(e); await fixtures.staffSubject.deleteMany(); const d = await detail(e, f.teacherAgent); expect(d.canGrade).toBe(false); expect(d.results).toEqual([]); expect(d.variants[0].questions[0]).not.toHaveProperty('answer'); expect((await f.teacherAgent.send('/exams/' + e.id + '/export', 'POST', { kind: 'RESULTS_XLSX' })).status).toBe(403); expect((await f.teacherAgent.send('/exams/' + e.id + '/export', 'POST', { kind: 'QUESTIONS', variantId: d.variants[0].id })).status).toBe(201); expect((await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/attempt', 'POST', {})).status).toBe(400); });
    it('serializes concurrent plans and submissions without duplicate cohorts or attempts', async () => { const f = fixture, e = await exam({ body: { mode: 'ONLINE' } }); const plans = await Promise.all([f.a.send('/exams/' + e.id + '/plan', 'POST', { version: 1, reason }), f.a.send('/exams/' + e.id + '/plan', 'POST', { version: 1, reason })]); expect(plans.map(p => p.status).sort()).toEqual([201, 409]); expect(await fixtures.examParticipant.count()).toBe(2); await tick(f.d + 'T11:00:00Z'); const starts = await Promise.all([post('/exams/' + e.id + '/start', {}, f.student), post('/exams/' + e.id + '/start', {}, f.student)]); expect(starts[0].id).toBe(starts[1].id); const a = starts[0], results = await Promise.all([f.student.send('/exams/attempts/' + a.id + '/submit', 'POST', { version: a.version, answers: [] }), f.student.send('/exams/attempts/' + a.id + '/submit', 'POST', { version: a.version, answers: [] })]); expect(results.map(r => r.status).sort()).toEqual([201, 409]); expect(await fixtures.examAttempt.count()).toBe(1); });
    it('rolls exam approval and all journal changes back when final audit fails', async () => { const f = fixture, l = await open(), e = await exam({ body: { countInJournal: true, scopes: [{ sourceId: f.plan.id, journalLessonId: l.lesson.id }] } }); await fixtures.gradingPolicy.create({ data: { schoolId: 'school', academicYearId: f.year.id, subjectId: f.subject.id, effectiveFrom: f.start, minimumCount: 1, rounding: 'INTEGER', annualPrecision: 'EXACT', retake: 'BEST', createdById: f.users.DIRECTOR.id } }); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[1].id); const core = app.get(require('../apps/api/dist/exam-core').ExamCore), original = core.record.bind(core); vi.spyOn(core, 'record').mockImplementation(async (...args: any[]) => { if (args[2] === 'EXAM_APPROVED')
        throw Error('Synthetic final audit failure'); return original(...args); }); const d = await detail(e); expect((await f.a.send('/exams/' + e.id + '/approve', 'POST', { version: d.exam.version, reason })).status).toBe(500); expect(await fixtures.journalMark.count()).toBe(0); expect(await fixtures.examDecision.count()).toBe(0); expect((await fixtures.exam.findUnique({ where: { id: e.id } })).status).toBe('GRADING'); expect((await fixtures.examScope.findFirst({ where: { examId: e.id } })).assessmentId).toBeNull(); });
    it('scopes every exam/question/source/export to the school even beyond the singleton deployment guard', async () => { const f = fixture; await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"'); try {
        await fixtures.school.create({ data: { id: 'foreign-exams' } });
        const subject = await fixtures.subject.create({ data: { schoolId: 'foreign-exams', code: 'FOREIGN_EX', name: 'Private foreign subject' } }), q = await fixtures.examQuestion.create({ data: { schoolId: 'foreign-exams', subjectId: subject.id, grade: 8, topic: 'Private foreign topic', difficulty: 'EASY', kind: 'CHOICE', text: 'Private foreign question', options: ['One', 'Two'], answer: 1, maxPoints: 1, createdById: (await fixtures.user.create({ data: { schoolId: 'foreign-exams', login: 'foreign_exam_director', name: 'Synthetic foreign director', role: 'DIRECTOR', active: false, passwordHash: 'synthetic-unusable' } })).id } });
        expect((await f.a.send('/exams/questions?subjectId=' + subject.id)).data.items).toHaveLength(0);
        expect((await f.a.send('/exams/questions?subjectId=' + subject.id)).data.total).toBe(0);
        const e = await exam();
        expect((await f.a.send('/exams/' + e.id + '/variants', 'POST', { version: 1, name: 'Stolen', questionIds: [q.id] })).status).toBe(404);
        expect((await f.a.send('/exams/' + randomUUID())).status).toBe(404);
        expect((await f.a.send('/exams/' + e.id + '/export', 'POST', { kind: 'QUESTIONS', variantId: q.id })).status).toBe(404);
        expect(JSON.stringify((await f.a.send('/exams/catalog')).data)).not.toContain('Private foreign');
    }
    finally {
        await migration.query('TRUNCATE "School" CASCADE;ALTER TABLE "School" ADD CONSTRAINT "School_singleton" CHECK(id=\'school\')');
    } });
});
describe('examinations: large cohort and export budgets', () => {
    it('snapshots and paginates 5000 examination pupils and exports the full cohort without per-pupil queries', async () => {
        const f = fixture, classIds = [], planIds = [];
        for (let n = 0; n < 10; n++) {
            const c = await fixtures.schoolClass.create({ data: { schoolId: 'school', academicYearId: f.year.id, code: '9EX' + n, grade: 9, label: 'EX' + n, shift: 'MORNING', capacity: 500 } });
            classIds.push(c.id);
            const p = await fixtures.classTeachingPlan.create({ data: { schoolId: 'school', classId: c.id, subjectId: f.subject.id, teacherId: f.teacher.id, mode: 'WHOLE_CLASS', startDate: add(f.d, 0), endDate: f.until } });
            planIds.push(p.id);
        }
        await migration.query(`INSERT INTO "Student"(id,"schoolId","studentNo","lastName","firstName","birthDate",status) SELECT gen_random_uuid(),'school','MAKTAB'||(10000+n),'Synthetic','Exam_bulk_'||n,DATE '2013-01-01','ACTIVE'::"StudentStatus" FROM generate_series(1,5000) n`);
        await migration.query(`INSERT INTO "ClassEnrollment"(id,"schoolId","studentId","classId","startDate","endDate") SELECT gen_random_uuid(),'school',s.id,($1::uuid[])[((substring(s."studentNo" from 7)::int-10001)/500)+1],$2::date,$3::date FROM "Student" s WHERE s."firstName" LIKE 'Exam_bulk_%'`, [classIds, day(f.start), day(f.until)]);
        const e = await exam({ body: { roomId: undefined, invigilatorId: undefined, scopes: planIds.map(sourceId => ({ sourceId })) } }), started = performance.now();
        await plan(e);
        expect(performance.now() - started).toBeLessThan(10000);
        expect(await fixtures.examParticipant.count()).toBe(5000);
        const last = await f.a.send('/exams/' + e.id + '?page=200');
        expect(last.status, JSON.stringify(last.data)).toBe(200);
        expect(last.data.total).toBe(5000);
        expect(last.data.results).toHaveLength(25);
        expect(last.data.hasNext).toBe(false);
        expect(last.data.stats.pending).toBe(5000);
        const xlsx = await approvedLargeExport('/exams/' + e.id + '/export', { kind: 'RESULTS_XLSX' }), parts = await readXlsx(xlsx);
        expect((parts['xl/worksheets/sheet1.xml'].match(/<row /g) || []).length).toBe(5001);
        const pdf = await approvedLargeExport('/exams/' + e.id + '/export', { kind: 'RESULTS_PDF' });
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        const extraClass=await fixtures.schoolClass.create({data:{schoolId:'school',academicYearId:f.year.id,code:'9EXL',grade:9,label:'EXL',shift:'MORNING',capacity:1}});
        const extraPlan=await fixtures.classTeachingPlan.create({data:{schoolId:'school',classId:extraClass.id,subjectId:f.subject.id,teacherId:f.teacher.id,mode:'WHOLE_CLASS',startDate:add(f.d,0),endDate:f.until}});
        const extraPupil=await fixtures.student.create({data:{schoolId:'school',lastName:'Synthetic',firstName:'Beyond exam limit',birthDate:new Date('2013-01-01'),status:'ACTIVE'}});
        await fixtures.classEnrollment.create({data:{schoolId:'school',studentId:extraPupil.id,classId:extraClass.id,startDate:f.start,endDate:f.until}});
        const overflow=await exam({questions:e.questions,body:{roomId:undefined,invigilatorId:undefined,startsAt:f.d+'T13:00:00Z',endsAt:f.d+'T14:00:00Z',scopes:[...planIds,extraPlan.id].map(sourceId=>({sourceId}))}});
        const rejected=await f.a.send('/exams/'+overflow.id+'/plan','POST',{version:1,reason});
        expect(rejected.status).toBe(400);expect(rejected.data.message).toContain('5 000');
        expect(await fixtures.examParticipant.count({where:{examId:overflow.id}})).toBe(0);
        expect((await fixtures.exam.findUnique({where:{id:overflow.id}})).status).toBe('DRAFT');
        expect(await fixtures.examParticipant.count({where:{examId:e.id}})).toBe(5000);
    }, 60000);
});
describe('examinations: current eligibility and retake time conflicts', () => {
    it('rejects new online answers immediately after pupil withdrawal', async () => { const f = fixture, e = await exam({ body: { mode: 'ONLINE' } }); await plan(e); await tick(f.d + 'T11:00:00Z'); const a = await post('/exams/' + e.id + '/start', {}, f.student); await fixtures.student.update({ where: { id: f.students[0].id }, data: { status: 'WITHDRAWN' } }); expect((await f.student.send('/exams/attempts/' + a.id + '/answers', 'POST', { version: a.version, answers: [{ questionId: e.questions[0].id, choice: 1 }] })).status).toBe(401); expect(await db.session.count({where:{userId:f.users.STUDENT.id}})).toBe(0); expect((await fixtures.examAttempt.findUnique({ where: { id: a.id } })).answers).toEqual([]); });
    it('preserves the qualification dependency guard and immediately denies a disabled teacher account', async () => { const f = fixture, e = await exam({ body: { invigilatorId: undefined } }); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await expect(fixtures.staffSubject.updateMany({ data: { active: false } })).rejects.toThrow(); expect((await fixtures.staffSubject.findFirst()).active).toBe(true); await fixtures.user.update({ where: { id: f.users.TEACHER.id }, data: { active: false } }); expect((await f.teacherAgent.send('/exams/' + e.id)).status).toBe(401); expect((await f.teacherAgent.send('/exams/' + e.id + '/participants/' + f.students[0].id + '/history')).status).toBe(401); });
    it('blocks a normal exam against an allocated retake and blocks a retake against another planned exam', async () => { const f = fixture, e = await exam(); await plan(e); await grading(e); await grade(e, f.students[0].id, 8); await grade(e, f.students[1].id); await post('/exams/' + e.id + '/retakes', { studentId: f.students[0].id, startsAt: f.d + 'T13:00:00Z', endsAt: f.d + 'T14:00:00Z', reason }); const other = await exam({ body: { startsAt: f.d + 'T13:15:00Z', endsAt: f.d + 'T14:15:00Z' } }); expect((await f.a.send('/exams/' + other.id + '/plan', 'POST', { version: 1, reason })).status).toBe(409); const different = await exam({ body: { startsAt: f.d + 'T14:30:00Z', endsAt: f.d + 'T15:30:00Z' } }); await plan(different); expect((await f.a.send('/exams/' + e.id + '/retakes', 'POST', { studentId: f.students[1].id, startsAt: f.d + 'T14:00:00Z', endsAt: f.d + 'T15:00:00Z', reason })).status).toBe(409); });
});

describe("reference examination workflow", () => {
  const draft = (extra: any = {}) => ({
    ...examBody(),
    purpose: "CONTROL",
    selection: "AUTO",
    recipe: [{ topic: "Synthetic algebra", easy: 0, medium: 1, hard: 0 }],
    pointsPerQuestion: 5,
    lateMinutes: 10,
    shuffleQuestions: true,
    shuffleOptions: true,
    trackFocus: true,
    visibility: "PUBLISHED",
    publishNow: false,
    ...extra,
  });
  it("permits scoped teacher drafts, duplicate warnings and deputy review; denies personal bank/export", async () => {
    const f = fixture;
    const q = await post(
      "/exams/questions",
      {
        subjectId: f.subject.id,
        grade: 8,
        topic: "Synthetic algebra",
        difficulty: "MEDIUM",
        kind: "MULTI",
        text: "Synthetic reusable multiple choice question",
        options: ["Alpha", "Beta", "Gamma"],
        answers: [0, 2],
        maxPoints: 2,
        status: "DRAFT",
        reason,
      },
      f.teacherAgent,
    );
    let bank = await f.teacherAgent.send("/exam-studio/bank");
    expect(bank.status, JSON.stringify(bank.data)).toBe(200);
    expect(bank.data.items[0]).toMatchObject({
      status: "DRAFT",
      canEdit: true,
      canApprove: false,
    });
    expect(bank.data.items[0].code).toMatch(/^q\d+/);
    expect(bank.data.items[0]).not.toHaveProperty("createdById");
    const similar = await post(
      "/exam-studio/similar",
      {
        subjectId: f.subject.id,
        text: "Synthetic reusable multiple choice question",
      },
      f.teacherAgent,
    );
    expect(similar.items[0].id).toBe(q.id);
    expect(
      (
        await f.teacherAgent.send(
          "/exam-studio/bank/" + q.id + "/status",
          "POST",
          { version: 0, status: "APPROVED", reason },
        )
      ).status,
    ).toBe(403);
    await post("/exam-studio/bank/" + q.id + "/status", {
      version: 0,
      status: "APPROVED",
      reason,
    });
    expect(
      (
        await f.a.send("/exam-studio/bank/" + q.id + "/status", "POST", {
          version: 0,
          status: "ARCHIVED",
          reason,
        })
      ).status,
    ).toBe(409);
    for (const a of [f.student, f.parent, f.accountant, f.assistant])
      for (const path of [
        "/exam-studio/bank",
        "/exam-studio/list",
        "/exam-studio/bank/export",
      ])
        expect((await a.send(path)).status).toBe(403);
    const foreign = await fixtures.subject.create({
      data: { schoolId: "school", code: "OTHER", name: "Other subject" },
    });
    expect(
      (
        await f.teacherAgent.send("/exams/questions", "POST", {
          subjectId: foreign.id,
          grade: 8,
          topic: "Other",
          kind: "WRITTEN",
          difficulty: "EASY",
          text: "Denied",
          options: [],
          maxPoints: 1,
          reason,
        })
      ).status,
    ).toBe(403);
  });
  it("creates a bank recipe, counts students, snapshots points, and publishes inbox notices atomically", async () => {
    const f = fixture,
      q = await question();
    const body = draft({ publishNow: true });
    const p = await post("/exam-studio/preview", body);
    expect(p).toMatchObject({
      questions: 1,
      maxPoints: 5,
      students: 2,
      duration: 30,
    });
    const e = await post("/exam-studio/create", body);
    const d = await f.a.send("/exam-studio/" + e.id + "/detail");
    expect(d.status, JSON.stringify(d.data)).toBe(200);
    expect(d.data.exam).toMatchObject({
      status: "PLANNED",
      purpose: "CONTROL",
    });
    expect(d.data.exam).not.toHaveProperty("createdById");
    expect(d.data.questionCount).toBe(1);
    expect(d.data.rows).toHaveLength(2);
    const v = await fixtures.examVariant.findFirst({ where: { examId: e.id } });
    expect(v.questions[0].maxPoints).toBe(5);
    expect(await fixtures.communication.count()).toBe(1);
    expect(await fixtures.communicationRecipient.count()).toBe(3);
    expect((await f.parent.send("/community/inbox")).data.total).toBe(1);
    expect((await post("/exam-studio/create", body)).id).toBe(e.id);
    expect(await fixtures.exam.count()).toBe(1);
    await post("/exam-studio/bank/" + q.id + "/status", {
      version: 0,
      status: "ARCHIVED",
      reason,
    });
    expect((await f.a.send("/exam-studio/bank")).data.items[0].used).toBe(1);
    expect(
      (await fixtures.examVariant.findFirst({ where: { examId: e.id } }))
        .questions[0].answer,
    ).toBe(1);
  });
  it("checks recipe shortage, closed terms, same-day controls and teacher publish/foreign scopes", async () => {
    const f = fixture;
    await question();
    expect(
      (
        await f.a.send(
          "/exam-studio/preview",
          "POST",
          draft({
            recipe: [{ topic: "Missing", easy: 1, medium: 0, hard: 0 }],
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await f.teacherAgent.send(
          "/exam-studio/create",
          "POST",
          draft({ publishNow: true }),
        )
      ).status,
    ).toBe(403);
    const e = await post("/exam-studio/create", draft({ publishNow: true }));
    expect(
      (await f.a.send("/exam-studio/preview", "POST", draft())).status,
    ).toBe(409);
    expect(
      (
        await f.teacherAgent.send(
          "/exam-studio/create",
          "POST",
          draft({ scopes: [{ sourceId: randomUUID() }] }),
        )
      ).status,
    ).toBe(400);
    await fixtures.term.update({
      where: { id: f.term.id },
      data: { status: "CLOSED" },
    });
    expect(
      (await f.a.send("/exam-studio/preview", "POST", draft())).status,
    ).toBe(400);
  });
  it("automatically marks absent online pupils and reports excuse/retake eligibility without assigning zero", async () => {
    const f = fixture;
    await question();
    const e = await post(
      "/exam-studio/create",
      draft({ mode: "ONLINE", publishNow: true }),
    );
    await grading(e);
    const d = (await f.a.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.rows).toHaveLength(2);
    expect(
      d.rows.every(
        (r: any) =>
          r.state === "ABSENT" && r.percent === null && r.retake === "DEPUTY",
      ),
    ).toBe(true);
    expect(d.stats.participated).toBe(0);
    const summary = (await f.a.send("/exam-studio/list?tab=RESULTS")).data.resultSummary;
    expect(summary).toMatchObject({ total: 2, participated: 0, unexcusedAbsent: 2, grading: 1 });
  });
  it("scores all automatic question kinds and preserves a multi-question manual grading queue", async () => {
    const f = fixture;
    const kinds = [
      { kind: "BOOLEAN", options: ["True", "False"], answer: 0 },
      { kind: "MULTI", options: ["A", "B", "C"], answers: [0, 2] },
      { kind: "SHORT", options: [], shortAnswer: "1,5", answerMode: "NUMBER" },
      { kind: "WRITTEN", options: [] },
      { kind: "WRITTEN", options: [] },
    ];
    const ids = [];
    for (const [i, k] of kinds.entries()) {
      const q = await question({
        ...k,
        answer: k.answer,
        text: "Synthetic kind " + i,
      });
      ids.push(q.id);
    }
    const e = await post(
      "/exam-studio/create",
      draft({
        selection: "MANUAL",
        questionIds: ids,
        recipe: [],
        mode: "ONLINE",
        publishNow: true,
        lateMinutes: 20,
        visibility: "IMMEDIATE",
      }),
    );
    await tick(f.d + "T11:01:00Z");
    let a = await post("/exams/" + e.id + "/start", {}, f.student);
    expect(
      a.questions.every(
        (q: any) => q.answer === undefined && q.answerData === undefined,
      ),
    ).toBe(true);
    expect(a.settings.trackFocus).toBe(true);
    await post("/exam-studio/attempts/" + a.id + "/focus", {}, f.student);
    const answers = [
      { questionId: ids[0], choice: 0 },
      { questionId: ids[1], choices: [2, 0] },
      { questionId: ids[2], text: "1.50" },
      { questionId: ids[3], text: "First explanation" },
      { questionId: ids[4], text: "Second explanation" },
    ];
    a = await post(
      "/exams/attempts/" + a.id + "/submit",
      { version: a.version, answers },
      f.student,
    );
    expect(a.state).toBe("SUBMITTED");
    await grading(e);
    let d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail"))
      .data;
    expect(d.queue).toHaveLength(2);
    expect(d.queue.map((q: any) => q.number)).toEqual([4, 5]);
    expect(d.gradingQueue).toHaveLength(2);
    expect(d.questionAnalysis.map((q: any) => q.number)).toEqual([1, 2, 3, 4, 5]);
    expect(d.correctionRequired).toBe(false);
    expect(
      (
        await f.a.send("/exams/" + e.id + "/approve", "POST", {
          version: d.exam.version,
          reason,
        })
      ).status,
    ).toBe(409);
    const first = d.queue[0];
    await post(
      "/exam-studio/" + e.id + "/grade",
      {
        attemptId: first.attemptId,
        questionId: first.questionId,
        version: first.version,
        points: 4,
      },
      f.teacherAgent,
    );
    d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.queue).toHaveLength(1);
    expect(d.gradingQueue).toHaveLength(2);
    expect(d.gradingQueue[0]).toMatchObject({ number: 4, graded: true, points: 4 });
    const second = d.queue[0];
    await post(
      "/exam-studio/" + e.id + "/grade",
      {
        attemptId: second.attemptId,
        questionId: second.questionId,
        version: second.version,
        points: 3,
      },
      f.teacherAgent,
    );
    d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.queue).toHaveLength(0);
    expect(d.rows[0].percent ?? d.rows[1].percent).toBe(88);
    expect(d.gradingQueue.map((q: any) => q.points)).toEqual([4, 3]);
    // Previous can revisit a completed answer without deleting the other mark.
    const previous = d.gradingQueue[0];
    expect((await f.teacherAgent.send("/exam-studio/" + e.id + "/grade", "POST", { attemptId: previous.attemptId, questionId: previous.questionId, version: first.version, points: 5 })).status).toBe(409);
    await post("/exam-studio/" + e.id + "/grade", { attemptId: previous.attemptId, questionId: previous.questionId, version: previous.version, points: 5 }, f.teacherAgent);
    d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.queue).toHaveLength(0);
    expect(d.gradingQueue.map((q: any) => q.points)).toEqual([5, 3]);
    expect(d.rows[0].percent ?? d.rows[1].percent).toBe(92);
    const audit = await fixtures.auditEvent.findFirst({ where: { action: "EXAM_ATTEMPT_GRADED", entityId: previous.attemptId, after: { path: ["version"], equals: previous.version + 1 } }, orderBy: { createdAt: "desc" } });
    expect(audit.before).toMatchObject({ points: 4, state: "GRADED", version: previous.version });
    expect(audit.after).toMatchObject({ points: 5, state: "GRADED", version: previous.version + 1 });
    // Approval closes grading; reopening requires an explicit correction reason.
    await decision(e, "approve");
    let review = d.gradingQueue[0];
    expect((await f.teacherAgent.send("/exam-studio/" + e.id + "/grade", "POST", { attemptId: review.attemptId, questionId: review.questionId, version: review.version, points: 4 })).status).toBe(409);
    await decision(e, "reopen");
    d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.correctionRequired).toBe(true);
    review = d.gradingQueue[0];
    expect((await f.teacherAgent.send("/exam-studio/" + e.id + "/grade", "POST", { attemptId: review.attemptId, questionId: review.questionId, version: review.version, points: 4 })).status).toBe(400);
    await post("/exam-studio/" + e.id + "/grade", { attemptId: review.attemptId, questionId: review.questionId, version: review.version, points: 4, reason }, f.teacherAgent);
    const own = (await f.student.send("/exams/" + e.id)).data;
    expect(own.results[0].percent).toBe(88);
    expect(own.results).toHaveLength(1);
    expect(
      (await f.student.send("/exam-studio/" + e.id + "/detail")).status,
    ).toBe(403);
    d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data;
    const prior = d.gradingQueue[0];
    await post("/exams/" + e.id + "/retakes", { studentId: f.students[0].id, startsAt: f.d + "T12:10:00Z", endsAt: f.d + "T13:10:00Z", reason });
    expect((await f.teacherAgent.send("/exam-studio/" + e.id + "/grade", "POST", { attemptId: prior.attemptId, questionId: prior.questionId, version: prior.version, points: 5, reason })).status).toBe(409);
    expect((await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data.gradingQueue).toEqual([]);
  });
  it("round trips private XLSX, keeps private Word exports and rejects Word imports", async () => {
    const f = fixture;
    await question();
    for (const format of ["xlsx", "docx"]) {
      const x = await f.a.send("/exam-studio/bank/export?format=" + format);
      expect(x.status, JSON.stringify(x.data)).toBe(200);
      expect(x.data.subarray(0, 2).toString()).toBe("PK");
      const b = new FormData();
      b.append("file", new Blob([x.data]), "questions." + format);
      const r = await domainFixtureFetch(fixtures,base + "/api/exam-studio/bank/import", {
        method: "POST",
        headers: {
          cookie: [...f.a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
          origin: process.env.APP_ORIGIN!,
          "x-csrf-token": f.a.csrf,
        },
        body: b,
      });
      const p = await r.json();
      if (format === "docx") {expect(r.status).toBe(400);expect(p.message).toContain(".xlsx");continue;}
      expect(r.status, JSON.stringify(p)).toBe(201);
      expect(p.counts).toMatchObject({ new: 0, exists: 1, errors: 0 });
      expect(
        (
          await f.teacherAgent.send("/exam-studio/bank/confirm", "POST", {
            previewId: p.id,
          })
        ).status,
      ).toBe(404);
      await post("/exam-studio/bank/confirm", { previewId: p.id });
      expect(
        (
          await f.a.send("/exam-studio/bank/confirm", "POST", {
            previewId: p.id,
          })
        ).status,
      ).toBe(409);
    }
  });
});

describe("exam studio publication, review and reporting invariants", () => {
  const studio = (extra: any = {}) => ({
    ...examBody(),
    purpose: "QUARTER",
    selection: "NONE",
    recipe: [],
    questionIds: [],
    pointsPerQuestion: 5,
    lateMinutes: 10,
    shuffleQuestions: true,
    shuffleOptions: true,
    trackFocus: false,
    visibility: "PUBLISHED",
    publishNow: true,
    ...extra,
  });
  it("links a published timetable lesson, rolls failed transfer back, then publishes and archives without duplicate marks", async () => {
    const f = fixture,
      e = await post("/exam-studio/create", studio({ countInJournal: true }));
    await grading(e);
    await grade(e, f.students[0].id, 92);
    await grade(e, f.students[1].id, 66);
    let d = (await f.a.send("/exam-studio/" + e.id + "/detail")).data;
    expect(
      (
        await f.a.send("/exam-studio/" + e.id + "/transfer", "POST", {
          version: d.exam.version,
          reason,
        })
      ).status,
    ).toBe(409);
    expect(await fixtures.journalMark.count()).toBe(0);
    expect(
      (await fixtures.examScope.findFirst({ where: { examId: e.id } }))
        .journalLessonId,
    ).toBeNull();
    await fixtures.gradingPolicy.create({
      data: {
        schoolId: "school",
        academicYearId: f.year.id,
        subjectId: f.subject.id,
        effectiveFrom: f.start,
        minimumCount: 1,
        rounding: "INTEGER",
        annualPrecision: "EXACT",
        retake: "BEST",
        createdById: f.users.DIRECTOR.id,
      },
    });
    await post("/exam-studio/" + e.id + "/transfer", {
      version: d.exam.version,
      reason,
    });
    d = (await f.a.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.exam.status).toBe("PUBLISHED");
    expect(d.transferred).toBe(true);
    const scope = await fixtures.examScope.findFirst({
      where: { examId: e.id },
    });
    expect(scope.journalLessonId).toBeTruthy();
    expect(await fixtures.journalMark.count()).toBe(2);
    expect(
      await fixtures.journalAssessment.findUnique({
        where: { id: scope.assessmentId },
      }),
    ).toMatchObject({ kind: "FINAL", typeCode: "CI" });
    expect(
      (await f.parent.send("/exams/" + e.id)).data.results[0].percent,
    ).toBe(92);
    const report = await f.a.send("/exam-studio/list?tab=RESULTS");
    expect(report.status, JSON.stringify(report.data)).toBe(200);
    expect(report.data.resultSummary).toMatchObject({
      exams: 1,
      total: 2,
      participated: 2,
      average: 79,
      pending: 0,
    });
    const emptyPage = await f.a.send("/exam-studio/list?tab=RESULTS&page=2");
    expect(emptyPage.status).toBe(200);
    expect(emptyPage.data.items).toHaveLength(0);
    expect(emptyPage.data.resultSummary).toEqual(report.data.resultSummary);
    const x = await f.a.send("/exam-studio/results/export");
    expect(x.status, JSON.stringify(x.data)).toBe(200);
    expect(x.data.subarray(0, 2).toString()).toBe("PK");
    expect((await f.parent.send("/exam-studio/results/export")).status).toBe(
      403,
    );
    await post("/exam-studio/" + e.id + "/archive", {
      version: d.exam.version,
      reason,
    });
    expect(
      (await f.student.send("/exams/" + e.id)).data.results[0].percent,
    ).toBe(92);
    expect(await fixtures.journalMark.count()).toBe(2);
    expect(
      (
        await f.a.send("/exam-studio/" + e.id + "/transfer", "POST", {
          version: d.exam.version,
          reason,
        })
      ).status,
    ).toBe(409);
  });
  it("allows a subject leader to approve, preserves leaders when toggling policy and rejects stale/unassigned leaders", async () => {
    const f = fixture;
    await post("/exam-studio/bank-policy", {
      version: 0,
      requireApproval: true,
      leaders: [{ staffId: f.teacher.id, subjectId: f.subject.id }],
    });
    let b = (await f.teacherAgent.send("/exam-studio/bank")).data;
    const q = await question({ status: "DRAFT" });
    b = (await f.teacherAgent.send("/exam-studio/bank")).data;
    expect(b.items[0].canApprove).toBe(true);
    await post(
      "/exam-studio/bank/" + q.id + "/status",
      { version: 0, status: "APPROVED", reason },
      f.teacherAgent,
    );
    await post("/exam-studio/bank-policy", {
      version: 1,
      requireApproval: false,
    });
    expect((await fixtures.staffSubject.findFirst()).approveQuestions).toBe(
      true,
    );
    expect(
      (
        await f.a.send("/exam-studio/bank-policy", "POST", {
          version: 1,
          requireApproval: true,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await f.a.send("/exam-studio/bank-policy", "POST", {
          version: 2,
          requireApproval: true,
          leaders: [{ staffId: randomUUID(), subjectId: f.subject.id }],
        })
      ).status,
    ).toBe(400);
    const own = await post(
      "/exams/questions",
      {
        subjectId: f.subject.id,
        grade: 8,
        topic: "Topic",
        kind: "CHOICE",
        options: ["One", "Two"],
        answer: 0,
        text: "No review required",
        difficulty: "EASY",
        maxPoints: 1,
        status: "REVIEW",
        reason,
      },
      f.teacherAgent,
    );
    expect(
      (await fixtures.examQuestion.findUnique({ where: { id: own.id } }))
        .status,
    ).toBe("APPROVED");
  });
  it("allows a teacher correction for three days and requires the deputy after the window", async () => {
    const f = fixture,
      e = await post("/exam-studio/create", studio());
    await grading(e);
    await grade(e, f.students[0].id, 85);
    await grade(e, f.students[1].id, 72);
    let d = await detail(e);
    await post("/exam-studio/" + e.id + "/transfer", {
      version: d.exam.version,
      reason,
    });
    d = await detail(e);
    await post(
      "/exam-studio/" + e.id + "/reopen",
      { version: d.exam.version, reason },
      f.teacherAgent,
    );
    await grade(e, f.students[0].id, 90, f.teacherAgent, { reason });
    d = await detail(e);
    await post("/exam-studio/" + e.id + "/transfer", {
      version: d.exam.version,
      reason,
    });
    await tick(day(add(f.d, 4)) + "T12:00:00Z");
    d = await detail(e);
    expect(
      (
        await f.teacherAgent.send("/exam-studio/" + e.id + "/reopen", "POST", {
          version: d.exam.version,
          reason,
        })
      ).status,
    ).toBe(403);
    await post("/exam-studio/" + e.id + "/reopen", {
      version: d.exam.version,
      reason,
    });
    expect((await detail(e)).exam.status).toBe("GRADING");
  });
  it("accepts only a currently employed academic deputy and immediately revokes access", async () => {
    const f = fixture;
    const deputy = await fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        userId: f.users.ASSISTANT.id,
        employeeNo: "EXAM_DEPUTY",
        firstName: "Synthetic",
        lastName: "Deputy",
        kind: "STAFF",
        staffType: "OIBDO",
        employmentStatus: "ACTIVE",
        position: "Deputy",
        startDate: f.start,
      },
    });
    expect((await f.assistant.send("/exam-studio/bank")).status).toBe(200);
    const e = await post("/exam-studio/create", studio(), f.assistant);
    expect((await detail(e)).exam.status).toBe("PLANNED");
    await fixtures.staffProfile.update({
      where: { id: deputy.id },
      data: { employmentStatus: "ON_LEAVE" },
    });
    expect((await f.assistant.send("/exam-studio/list")).status).toBe(403);
    expect((await f.assistant.send("/exams/catalog")).status).toBe(403);
  });
  it("distinguishes approved full-day excuses from ended excuses and never exposes hidden results", async () => {
    const f = fixture;
    await question();
    const e = await post(
      "/exam-studio/create",
      studio({
        mode: "ONLINE",
        selection: "AUTO",
        recipe: [{ topic: "Synthetic algebra", easy: 0, medium: 1, hard: 0 }],
        visibility: "HIDDEN",
      }),
    );
    await fixtures.studentExcuse.create({
      data: {
        schoolId: "school",
        studentId: f.students[0].id,
        startDate: add(f.d, 0),
        endDate: add(f.d, 0),
        reason: "FAMILY",
        status: "APPROVED",
        createdById: f.users.DIRECTOR.id,
      },
    });
    await fixtures.studentExcuse.create({
      data: {
        schoolId: "school",
        studentId: f.students[1].id,
        startDate: add(f.d, -1),
        endDate: add(f.d, 0),
        endedOn: add(f.d, -1),
        endedOrdinal: 1,
        reason: "FAMILY",
        status: "ENDED",
        createdById: f.users.DIRECTOR.id,
      },
    });
    await grading(e);
    let d = (await f.a.send("/exam-studio/" + e.id + "/detail")).data;
    expect(
      d.rows.find((r: any) => r.studentId === f.students[0].id),
    ).toMatchObject({ state: "ABSENT", excused: true, retake: "AUTO" });
    expect(
      d.rows.find((r: any) => r.studentId === f.students[1].id),
    ).toMatchObject({ state: "ABSENT", excused: false, retake: "DEPUTY" });
    expect((await f.a.send("/exam-studio/list?tab=RESULTS")).data.resultSummary).toMatchObject({ total: 2, unexcusedAbsent: 1 });
    await post("/exam-studio/" + e.id + "/transfer", {
      version: d.exam.version,
      reason,
    });
    expect((await f.student.send("/exams/" + e.id)).data.results).toHaveLength(
      0,
    );
    expect((await f.parent.send("/exams/" + e.id)).data.results).toHaveLength(
      0,
    );
    expect(
      (
        await f.parent.send("/exams/" + e.id + "/export", "POST", {
          kind: "RESULTS_XLSX",
        })
      ).status,
    ).toBe(403);
  });
  it("rejects executable Word parts, external links, corrupt files and unauthorized uploads", async () => {
    const f = fixture,
      { zipParts } = require("../apps/api/dist/teacher-xlsx");
    async function upload(bytes: Buffer, a = f.a) {
      const b = new FormData();
      b.append("file", new Blob([bytes]), "questions.docx");
      const r = await domainFixtureFetch(fixtures,base + "/api/exam-studio/bank/import", {
        method: "POST",
        headers: {
          cookie: [...a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
          origin: process.env.APP_ORIGIN!,
          "x-csrf-token": a.csrf,
        },
        body: b,
      });
      return r.status;
    }
    expect(await upload(Buffer.from("invalid zip"))).toBe(400);
    expect(await upload(Buffer.from("invalid zip"), f.parent)).toBe(403);
    const bad = await zipParts({
      "word/vbaProject.bin": "synthetic executable",
      "word/document.xml": "<document/>",
      "[Content_Types].xml": "<Types/>",
    });
    expect(await upload(bad)).toBe(400);
    const external = await zipParts({
      "word/document.xml": "<document/>",
      "[Content_Types].xml": "<Types/>",
      "word/_rels/document.xml.rels":
        '<Relationships><Relationship Type="hyperlink" TargetMode="External" Target="https://example.invalid"/></Relationships>',
    });
    expect(await upload(external)).toBe(400);
    expect(await fixtures.examBankImport.count()).toBe(0);
  });
});

describe("editable studio drafts and analytics boundaries", () => {
  it("lets the assigned teacher edit their draft, rejects stale edits and freezes it on publication", async () => {
    const f = fixture;
    const body = {
      ...examBody(),
      purpose: "PRACTICE",
      selection: "NONE",
      mode: "PAPER",
      publishNow: false,
    };
    const e = await post("/exam-studio/create", body, f.teacherAgent);
    let d = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail"))
      .data;
    expect(d.exam.status).toBe("DRAFT");
    const saved = await f.teacherAgent.send("/exam-studio/" + e.id, "PATCH", {
      ...body,
      name: "Updated teacher draft",
      version: 0,
    });
    expect(saved.status, JSON.stringify(saved.data)).toBe(200);
    expect(
      (
        await f.teacherAgent.send("/exam-studio/" + e.id, "PATCH", {
          ...body,
          version: 0,
        })
      ).status,
    ).toBe(409);
    d = await detail(e);
    await plan(e);
    expect(
      (
        await f.teacherAgent.send("/exam-studio/" + e.id, "PATCH", {
          ...body,
          version: d.exam.version + 1,
        })
      ).status,
    ).toBe(409);
    expect((await detail(e)).exam.name).toBe("Updated teacher draft");
    expect((await new Agent().send("/exam-studio/bank")).status).toBe(401);
  });
  it("retains all six choice options during XLSX bank export and detects the correct answer positions", async () => {
    const f = fixture;
    await question({ options: ["A", "B", "C", "D", "E", "F"], answer: 5 });
    const x = await f.a.send("/exam-studio/bank/export?format=xlsx");
    expect(x.status).toBe(200);
    const file = new FormData();
    file.append("file", new Blob([x.data]), "bank.xlsx");
    const r = await domainFixtureFetch(fixtures,base + "/api/exam-studio/bank/import", {
      method: "POST",
      headers: {
        cookie: [...f.a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
        origin: process.env.APP_ORIGIN!,
        "x-csrf-token": f.a.csrf,
      },
      body: file,
    });
    const p = await r.json();
    expect(r.status, JSON.stringify(p)).toBe(201);
    expect(p.counts.errors).toBe(0);
  });
});

describe("bank pagination and final integrations", () => {
  it("paginates a multi-year bank larger than 5000 without loading full question content", async () => {
    const f = fixture;
    await migration.query(
      `INSERT INTO "ExamQuestion"(id,"schoolId","subjectId",grade,topic,difficulty,kind,text,options,answer,"maxPoints",active,"createdById") SELECT gen_random_uuid(),$1,$2::uuid,8,'Synthetic large bank','EASY','CHOICE','Synthetic question '||n,'["One","Two"]'::jsonb,0,1,true,$3::uuid FROM generate_series(1,5001)n`,
      ["school", f.subject.id, f.users.DIRECTOR.id],
    );
    const first = await f.a.send("/exam-studio/bank");
    expect(first.status, JSON.stringify(first.data)).toBe(200);
    expect(first.data.total).toBe(5001);
    expect(first.data.totalBank).toBe(5001);
    expect(first.data.items).toHaveLength(25);
    expect(first.data.hasNext).toBe(true);
    expect(
      (await f.a.send("/exam-studio/bank?page=201")).data.items,
    ).toHaveLength(1);
    expect(
      (await f.a.send("/exam-studio/bank?q=Synthetic%20question%205001")).data
        .total,
    ).toBe(1);
    expect((await f.a.send("/exam-studio/bank/export")).status).toBe(413);
  });
  it("hands published level scores to the existing level allocation preview", async () => {
    const f = fixture,
      body = {
        ...examBody(),
        purpose: "LEVEL",
        selection: "NONE",
        mode: "PAPER",
        publishNow: true,
      };
    const e = await post("/exam-studio/create", body);
    await grading(e);
    await grade(e, f.students[0].id, 90);
    await grade(e, f.students[1].id, 60);
    let d = await detail(e);
    await post("/exam-studio/" + e.id + "/transfer", {
      version: d.exam.version,
      reason,
    });
    const next = add(f.d, 1);
    await tick(day(next) + "T10:00:00Z");
    await fixtures.scheduleLesson.update({
      where: { id: f.source.id },
      data: { endDate: next, version: { increment: 1 } },
    });
    await fixtures.classTeachingPlan.update({
      where: { id: f.plan.id },
      data: { endDate: next, version: { increment: 1 } },
    });
    const scheme = await fixtures.$transaction(async (tx: any) => {
      const scheme = await tx.groupScheme.create({
        data: {
          schoolId: "school",
          academicYearId: f.year.id,
          subjectId: f.subject.id,
          code: "SYN_LEVEL",
          name: "Synthetic levels",
          mode: "LEVEL_GROUP",
          startDate: next,
          endDate: f.until,
          levelManaged: true,
          workspaceManaged: true,
          levelBudgetManaged: true,
          levelPool: 2,
          levelClassIds: [f.classes[0].id],
          gradeFrom: 8,
          gradeTo: 8,
          levelCapacity: 15,
        },
      });
      await tx.classTeachingPlan.create({
        data: {
          schoolId: "school",
          classId: f.classes[0].id,
          subjectId: f.subject.id,
          schemeId: scheme.id,
          mode: "LEVEL_GROUP",
          startDate: next,
          endDate: f.until,
        },
      });
      for (const [i, minimum, maximum] of [
        [1, 0, 70],
        [2, 71, 100],
      ]) {
        const level = await tx.groupLevel.create({
          data: {
            schoolId: "school",
            schemeId: scheme.id,
            ordinal: i,
            code: "L" + i,
            name: "Level " + i,
            minimum,
            maximum,
            seats: 1,
          },
        });
        await tx.teachingGroup.create({
          data: {
            schoolId: "school",
            schemeId: scheme.id,
            levelId: level.id,
            code: "SYN_L" + i,
            name: "Synthetic level " + i,
            level: level.name,
            capacity: 1,
            startDate: next,
            endDate: f.until,
          },
        });
      }
      return scheme;
    });
    const preview = await f.a.send("/exam-studio/" + e.id + "/levels", "POST", {
      schemeId: scheme.id,
      date: day(next),
    });
    expect(preview.status, JSON.stringify(preview.data)).toBe(201);
    expect(preview.data.accepted).toBe(2);
    expect(preview.data.rows.map((r: any) => r.score).sort()).toEqual([
      "60",
      "90",
    ]);
    const confirmed = await f.a.send("/level-groups/confirm", "POST", {
      previewId: preview.data.previewId,
    });
    expect(confirmed.status, JSON.stringify(confirmed.data)).toBe(200);
    expect(await fixtures.groupMember.count()).toBe(2);
    expect(
      (
        await f.teacherAgent.send("/exam-studio/" + e.id + "/levels", "POST", {
          schemeId: scheme.id,
          date: day(next),
        })
      ).status,
    ).toBe(403);
  });
});

describe("monthly examination calendar", () => {
  it("returns the whole month beyond table pagination and applies staff, purpose and subject scope", async () => {
    const f = fixture;
    await fixtures.exam.createMany({
      data: Array.from({ length: 31 }, (_, i) => ({
        ...examBody(),
        schoolId: "school",
        scopes: undefined,
        reason: undefined,
        createdById: f.users.DIRECTOR.id,
        name: "Synthetic calendar " + i,
        settings: { purpose: "CONTROL" },
        invigilatorId: null,
      })).map(({ scopes, reason, ...e }: any) => e),
    });
    const r = await f.a.send("/exam-studio/calendar?month=" + f.d.slice(0, 7));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    expect(r.data.items).toHaveLength(31);
    expect(
      (
        await f.a.send(
          "/exam-studio/calendar?month=" + f.d.slice(0, 7) + "&purpose=LEVEL",
        )
      ).data.items,
    ).toHaveLength(0);
    expect(
      (
        await f.teacherAgent.send(
          "/exam-studio/calendar?month=" + f.d.slice(0, 7),
        )
      ).data.items,
    ).toHaveLength(0);
    expect(
      (await f.parent.send("/exam-studio/calendar?month=" + f.d.slice(0, 7)))
        .status,
    ).toBe(403);
  });
});

describe("final journal category and absence coverage", () => {
  it("maps a final examination to the journal final category", async () => {
    const f = fixture,
      e = await post("/exam-studio/create", {
        ...examBody(),
        purpose: "FINAL",
        selection: "NONE",
        countInJournal: true,
        publishNow: true,
      });
    await grading(e);
    await grade(e, f.students[0].id, 98);
    await grade(e, f.students[1].id, 81);
    await fixtures.gradingPolicy.create({
      data: {
        schoolId: "school",
        academicYearId: f.year.id,
        subjectId: f.subject.id,
        effectiveFrom: f.start,
        minimumCount: 1,
        rounding: "INTEGER",
        annualPrecision: "EXACT",
        retake: "BEST",
        createdById: f.users.DIRECTOR.id,
      },
    });
    const d = await detail(e);
    await post("/exam-studio/" + e.id + "/transfer", {
      version: d.exam.version,
      reason,
    });
    const scope = await fixtures.examScope.findFirst({
      where: { examId: e.id },
    });
    expect(
      (
        await fixtures.journalAssessment.findUnique({
          where: { id: scope.assessmentId },
        })
      ).kind,
    ).toBe("FINAL");
  });
});

describe("Office question bank interoperability", () => {
  async function upload(bytes: Buffer, extension: string, status=201) {
    const f = fixture,
      b = new FormData();
    b.append("file", new Blob([bytes]), "bank." + extension);
    const r = await domainFixtureFetch(fixtures,base + "/api/exam-studio/bank/import", {
      method: "POST",
      headers: {
        cookie: [...f.a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
        origin: process.env.APP_ORIGIN!,
        "x-csrf-token": f.a.csrf,
      },
      body: b,
    });
    const p = await r.json();
    expect(r.status, JSON.stringify(p)).toBe(status);
    return p;
  }
  it("rejects ordinary Word documents even when their package is otherwise valid", async () => {
    const { zipParts } = require("../apps/api/dist/teacher-xlsx");
    await question();
    const x = await fixture.a.send("/exam-studio/bank/export?format=docx"),
      parts = await readXlsx(x.data);
    parts["word/theme/theme1.xml"] =
      '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Synthetic theme"><a:themeElements/></a:theme>';
    parts["word/stylesWithEffects.xml"] =
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>';
    parts["word/_rels/document.xml.rels"] =
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/></Relationships>';
    const p = await upload(await zipParts(parts), "docx", 400);
    expect(p.message).toContain(".xlsx");
    await upload(await zipParts(parts), "xlsx", 400);
  });
  it("preserves numeric short-answer rules when exported and imported", async () => {
    const { zipParts } = require("../apps/api/dist/teacher-xlsx");
    await question({
      kind: "SHORT",
      options: [],
      answer: undefined,
      shortAnswer: "0001.50",
      answerMode: "NUMBER",
      text: "Synthetic numeric import",
    });
    const x = await fixture.a.send("/exam-studio/bank/export?format=xlsx"),
      parts = await readXlsx(x.data);
    parts["xl/worksheets/sheet2.xml"] = parts[
      "xl/worksheets/sheet2.xml"
    ].replace("Synthetic numeric import", "Synthetic numeric import copy");
    const p = await upload(await zipParts(parts), "xlsx");
    expect(p.counts).toMatchObject({ new: 1, exists: 0, errors: 0 });
    await post("/exam-studio/bank/confirm", { previewId: p.id });
    const imported = await fixtures.examQuestion.findFirst({
      where: { text: "Synthetic numeric import copy" },
    });
    expect(imported.answerData).toEqual({ mode: "NUMBER", value: "0001.50" });
  });
});

describe("reconstructed examination list filters", () => {
  it("keeps counters stable across time filters, scopes teachers and rejects invalid/personal queries", async () => {
    const f = fixture;
    await tick(f.d + "T11:00:00Z");
    const entries = [
      {
        status: "PLANNED",
        startsAt: f.d + "T11:00:00Z",
        endsAt: f.d + "T12:00:00Z",
      },
      {
        status: "PLANNED",
        startsAt: f.d + "T13:00:00Z",
        endsAt: f.d + "T14:00:00Z",
      },
      {
        status: "PLANNED",
        startsAt: f.d + "T09:00:00Z",
        endsAt: f.d + "T10:00:00Z",
      },
      {
        status: "DRAFT",
        startsAt: f.d + "T11:00:00Z",
        endsAt: f.d + "T12:00:00Z",
      },
      {
        status: "PUBLISHED",
        startsAt: f.d + "T09:00:00Z",
        endsAt: f.d + "T10:00:00Z",
      },
    ];
    const ids: string[] = [];
    for (const [i, entry] of entries.entries()) {
      const { scopes, reason: ignored, ...body } = examBody();
      const e = await fixtures.exam.create({
        data: {
          ...body,
          ...entry,
          name: "Synthetic lifecycle " + i,
          schoolId: "school",
          invigilatorId: null,
          createdById: f.users.DIRECTOR.id,
        },
      });
      ids.push(e.id);
      if (i !== 4)
        await fixtures.examScope.create({
          data: {
            schoolId: "school",
            examId: e.id,
            sourceId: f.plan.id,
            teacherId: f.teacher.id,
            name: "8A",
            mode: "WHOLE_CLASS",
          },
        });
    }
    const list = (await f.a.send("/exam-studio/list")).data;
    expect(list.summary).toMatchObject({
      total: 5,
      planned: 1,
      running: 1,
      grading: 1,
      today: 4,
      published: 1,
    });
    for (const [state, index] of [
      ["RUNNING", 0],
      ["PLANNED", 1],
      ["GRADING", 2],
      ["DRAFT", 3],
      ["PUBLISHED", 4],
    ] as const) {
      const r = await f.a.send("/exam-studio/list?listState=" + state);
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      expect(r.data.items.map((e: any) => e.id)).toEqual([ids[index]]);
      expect(r.data.summary).toEqual(list.summary);
      expect(r.data.items[0]).not.toHaveProperty("createdById");
      expect(r.data.items[0]).not.toHaveProperty("settings");
    }
    const planned = await f.a.send("/exam-studio/list?tab=PLANNED");
    expect(planned.data.items.map((e: any) => e.id)).toEqual([ids[1]]);
    const own = await f.teacherAgent.send("/exam-studio/list");
    expect(own.data.summary).toMatchObject({ total: 4, published: 0 });
    const calendar = await f.teacherAgent.send(
      "/exam-studio/calendar?month=" + f.d.slice(0, 7) + "&listState=RUNNING",
    );
    expect(calendar.data.items.map((e: any) => e.id)).toEqual([ids[0]]);
    const other = await fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        employeeNo: "JT2",
        lastName: "Synthetic",
        firstName: "Other",
        kind: "TEACHER",
        position: "Teacher",
        startDate: f.start,
      },
    });
    await fixtures.staffSubject.create({data:{schoolId:"school",staffId:other.id,subjectId:f.subject.id}});
    const otherPlan = await fixtures.classTeachingPlan.create({
      data: {
        schoolId: "school",
        classId: f.classes[1].id,
        subjectId: f.subject.id,
        teacherId: other.id,
        mode: "WHOLE_CLASS",
        startDate: add(f.d, 0),
        endDate: f.until,
      },
    });
    await fixtures.examScope.create({
      data: {
        schoolId: "school",
        examId: ids[0],
        sourceId: otherPlan.id,
        teacherId: other.id,
        name: "8B",
        mode: "WHOLE_CLASS",
      },
    });
    expect(
      (
        await f.teacherAgent.send(
          "/exam-studio/calendar?month=" +
            f.d.slice(0, 7) +
            "&classId=" +
            otherPlan.id,
        )
      ).data.items,
    ).toEqual([]);
    expect(
      (
        await f.a.send(
          "/exam-studio/calendar?month=" +
            f.d.slice(0, 7) +
            "&classId=" +
            otherPlan.id,
        )
      ).data.items.map((e: any) => e.id),
    ).toEqual([ids[0]]);
    expect(
      (await f.a.send("/exam-studio/list?listState=UNTRUSTED")).status,
    ).toBe(400);
    expect(
      (await f.a.send("/exam-studio/list?classId=" + randomUUID())).data.summary
        .total,
    ).toBe(0);
    expect(
      (await new Agent().send("/exam-studio/list?listState=RUNNING")).status,
    ).toBe(401);
    for (const agent of [f.parent, f.student, f.accountant, f.assistant])
      expect(
        (await agent.send("/exam-studio/list?listState=RUNNING")).status,
      ).toBe(403);
  });
  it("returns only authorized class counts and validates the actual date roster", async () => {
    const f = fixture;
    const catalog = await f.teacherAgent.send("/exams/catalog");
    expect(catalog.status).toBe(200);
    expect(catalog.data.courses).toHaveLength(1);
    expect(catalog.data.courses[0]).toMatchObject({
      id: f.plan.id,
      studentCount: 2,
    });
    expect(catalog.data.courses[0]).not.toHaveProperty("_count");
    await fixtures.student.update({
      where: { id: f.students[1].id },
      data: { status: "WITHDRAWN" },
    });
    expect(
      (await f.teacherAgent.send("/exams/catalog")).data.courses[0]
        .studentCount,
    ).toBe(1);
    await question();
    const preview = await post(
      "/exam-studio/preview",
      {
        ...examBody(),
        purpose: "CONTROL",
        selection: "AUTO",
        recipe: [{ topic: "Synthetic algebra", easy: 0, medium: 1, hard: 0 }],
        pointsPerQuestion: 5,
      },
      f.teacherAgent,
    );
    expect(preview.students).toBe(1);
    expect(preview.scopeCounts).toEqual([{ sourceId: f.plan.id, students: 1 }]);
    const personal = await f.parent.send("/exams/catalog");
    expect(personal.data.courses).toEqual([]);
    const former = await fixtures.classTeachingPlan.create({
      data: {
        schoolId: "school",
        classId: f.classes[0].id,
        subjectId: f.subject.id,
        teacherId: f.teacher.id,
        mode: "WHOLE_CLASS",
        startDate: f.start,
        endDate: add(f.d, 0),
      },
    });
    expect(
      (await f.teacherAgent.send("/exams/catalog")).data.courses.find(
        (c: any) => c.id === former.id,
      ),
    ).not.toHaveProperty("studentCount");
  });
});

describe("exam loading recovery and settings", () => {
  it("reports outdated exam storage safely, then loads empty lists after the schema is restored", async () => {
    const f = fixture;
    await fixtures.$executeRawUnsafe(
      'ALTER TABLE "Exam" RENAME COLUMN settings TO synthetic_pending_settings',
    );
    try {
      const list = await f.a.send("/exam-studio/list");
      expect(list.status).toBe(503);
      expect(list.data.code).toBe("EXAM_STORAGE_UPGRADE_REQUIRED");
      expect(JSON.stringify(list.data)).not.toMatch(
        /synthetic_pending|SELECT|Prisma|password/,
      );
      expect((await new Agent().send("/exam-studio/list")).status).toBe(401);
    } finally {
      await fixtures.$executeRawUnsafe(
        'ALTER TABLE "Exam" RENAME COLUMN synthetic_pending_settings TO settings',
      );
    }
    await fixtures.$executeRawUnsafe(
      'ALTER TABLE "ExamQuestion" RENAME COLUMN code TO synthetic_pending_code',
    );
    try {
      const bank = await f.a.send("/exam-studio/bank?bankStatus=APPROVED");
      expect(bank.status).toBe(503);
      expect(bank.data.code).toBe("EXAM_STORAGE_UPGRADE_REQUIRED");
      expect(JSON.stringify(bank.data)).not.toMatch(
        /synthetic_pending|SELECT|Prisma|password/,
      );
    } finally {
      await fixtures.$executeRawUnsafe(
        'ALTER TABLE "ExamQuestion" RENAME COLUMN synthetic_pending_code TO code',
      );
    }
    const list = await f.a.send("/exam-studio/list");
    expect(list.status).toBe(200);
    expect(list.data.items).toEqual([]);
    const bank = await f.a.send("/exam-studio/bank?bankStatus=APPROVED");
    expect(bank.status).toBe(200);
    expect(bank.data.items).toEqual([]);
  });
  it("offers only approved active bank topics for automatic selection and returns a useful empty-selection error", async () => {
    const approved = await question({ topic: "Synthetic approved" });
    await question({
      text: "Synthetic draft",
      topic: "Synthetic draft",
      status: "DRAFT",
      active: false,
    });
    await question({
      text: "Synthetic archived",
      topic: "Synthetic archived",
      status: "ARCHIVED",
      active: false,
    });
    const bank = await fixture.teacherAgent.send(
      "/exam-studio/bank?bankStatus=APPROVED&forExam=true",
    );
    expect(bank.status).toBe(200);
    expect((await fixture.a.send("/exam-studio/bank")).data.totalBank).toBe(3);
    expect(
      (await fixture.teacherAgent.send("/exam-studio/bank")).data.totalBank,
    ).toBe(1);
    expect(bank.data.items.map((q: any) => q.id)).toEqual([approved.id]);
    expect(
      bank.data.tree.flatMap((s: any) =>
        s.grades.flatMap((g: any) => g.topics.map((t: any) => t.name)),
      ),
    ).toEqual(["Synthetic approved"]);
    const preview = await fixture.a.send("/exam-studio/preview", "POST", {
      ...examBody(),
      purpose: "PRACTICE",
      selection: "AUTO",
      recipe: [{ topic: "Synthetic approved", easy: 0, medium: 0, hard: 0 }],
    });
    expect(preview.status).toBe(400);
    expect(preview.data.message).toContain("1–100");
  });
  it.each([true, false])(
    "applies shuffle and focus settings (%s), keeps answer identities stable and prevents unauthorized focus records",
    async (enabled) => {
      const f = fixture,
        qs = [];
      for (let i = 0; i < 3; i++)
        qs.push(
          await question({
            text: "Synthetic setting question " + i,
            options: ["One", "Two", "Three", "Four"],
            answer: 1,
          }),
        );
      const e = await post("/exam-studio/create", {
        ...examBody(),
        mode: "ONLINE",
        purpose: "PRACTICE",
        selection: "MANUAL",
        questionIds: qs.map((q) => q.id),
        pointsPerQuestion: 5,
        shuffleQuestions: enabled,
        shuffleOptions: enabled,
        trackFocus: enabled,
        lateMinutes: 10,
        publishNow: true,
        visibility: "IMMEDIATE",
      });
      await tick(f.d + "T11:01:00Z");
      const first = await post("/exams/" + e.id + "/start", {}, f.student);
      const again = await post("/exams/" + e.id + "/start", {}, f.student);
      expect(again.questions).toEqual(first.questions);
      expect(first.questions.map((q: any) => q.id).sort()).toEqual(
        qs.map((q) => q.id).sort(),
      );
      if (!enabled)
        expect(first.questions.map((q: any) => q.id)).toEqual(
          qs.map((q) => q.id),
        );
      for (const q of first.questions) {
        expect(q).not.toHaveProperty("answer");
        expect(q).not.toHaveProperty("answerData");
        if (enabled) expect([...q.optionOrder].sort()).toEqual([0, 1, 2, 3]);
        else expect(q).not.toHaveProperty("optionOrder");
      }
      expect(first.settings.trackFocus).toBe(enabled);
      const focusPath = "/exam-studio/attempts/" + first.id + "/focus";
      expect((await f.student.send(focusPath, "POST", {})).status).toBe(
        enabled ? 201 : 409,
      );
      for (const a of [f.teacherAgent, f.parent])
        expect((await a.send(focusPath, "POST", {})).status).toBe(403);
      expect(
        (
          await f.student.send(
            "/exam-studio/attempts/" + randomUUID() + "/focus",
            "POST",
            {},
          )
        ).status,
      ).toBe(404);
      let details = (
        await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")
      ).data;
      expect(
        details.rows.find((r: any) => r.studentId === first.studentId)
          .focusEvents,
      ).toBe(enabled ? 1 : 0);
      await post(
        "/exams/attempts/" + first.id + "/submit",
        {
          version: first.version,
          answers: first.questions.map((q: any) => ({
            questionId: q.id,
            choice: 1,
          })),
        },
        f.student,
      );
      details = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail"))
        .data;
      expect(
        details.rows.find((r: any) => r.studentId === first.studentId).percent,
      ).toBe(100);
      expect((await f.student.send(focusPath, "POST", {})).status).toBe(409);
    },
  );
});

describe("reference question bank and XLSX-only imports", () => {
  it("creates scoped empty topics once with an audit and preserves zero counts until a question is saved", async () => {
    const f = fixture,
      body = {
        subjectId: f.subject.id,
        grade: 8,
        topic: "Synthetic new topic",
      };
    const anonymous = new Agent();
    await anonymous.prepare();
    expect(
      (await anonymous.send("/exam-studio/topics", "POST", body)).status,
    ).toBe(401);
    for (const a of [f.parent, f.student, f.accountant, f.assistant])
      expect((await a.send("/exam-studio/topics", "POST", body)).status).toBe(
        403,
      );
    const responses = await Promise.all([
      f.teacherAgent.send("/exam-studio/topics", "POST", body),
      f.a.send("/exam-studio/topics", "POST", body),
    ]);
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    expect(responses[0].data.id).toBe(responses[1].data.id);
    expect(await fixtures.examBankTopic.count()).toBe(1);
    expect(
      await fixtures.auditEvent.count({
        where: { action: "EXAM_TOPIC_CREATED" },
      }),
    ).toBe(1);
    const bank = (await f.teacherAgent.send("/exam-studio/bank")).data;
    expect(bank.total).toBe(0);
    expect(bank.totalBank).toBe(0);
    expect(bank.tree[0].grades[0].topics).toContainEqual({
      name: body.topic,
      count: 0,
    });
    expect(JSON.stringify(bank.tree)).not.toContain("createdById");
    expect(
      (await f.teacherAgent.send("/exam-studio/bank?forExam=true")).data.tree[0]
        .grades,
    ).toEqual([]);
    const q = await question({ topic: body.topic });
    expect(q.code).toMatch(/^q\d{5,}$/);
    const after = (await f.teacherAgent.send("/exam-studio/bank")).data;
    expect(after.tree[0].grades[0].topics).toEqual([
      { name: body.topic, count: 1 },
    ]);
    expect(
      (
        await f.teacherAgent.send("/exam-studio/topics", "POST", {
          ...body,
          subjectId: randomUUID(),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await f.a.send("/exam-studio/topics", "POST", {
          ...body,
          subjectId: randomUUID(),
        })
      ).status,
    ).toBe(404);
    for (const extra of [
      { schoolId: "foreign" },
      { createdById: f.users.DIRECTOR.id },
      { grade: 12 },
      { topic: "  " },
    ])
      expect(
        (await f.a.send("/exam-studio/topics", "POST", { ...body, ...extra }))
          .status,
      ).toBe(400);
    await expect(
      db.examBankTopic.create({
        data: {
          schoolId: "school",
          subjectId: f.subject.id,
          grade: 8,
          name: "Synthetic unsigned topic",
          createdById: f.users.DIRECTOR.id,
        },
      }),
    ).rejects.toThrow();
  });
  it("sends drafts for review, keeps them inactive until approval and applies the explicit auto-approval policy", async () => {
    const f = fixture;
    const make = (text: string, status: string) =>
      f.teacherAgent.send("/exams/questions", "POST", {
        subjectId: f.subject.id,
        grade: 8,
        topic: "Synthetic review",
        difficulty: "EASY",
        kind: "CHOICE",
        text,
        options: ["One", "Two"],
        answer: 0,
        maxPoints: 1,
        active: false,
        status,
        reason,
      });
    const draft = await make("Synthetic review draft", "DRAFT");
    expect(draft.status).toBe(201);
    expect(draft.data.status).toBe("DRAFT");
    const sent = await make("Synthetic review submitted", "REVIEW");
    expect(sent.status).toBe(201);
    expect(sent.data.status).toBe("REVIEW");
    expect(
      (await fixtures.examQuestion.findUnique({ where: { id: sent.data.id } }))
        .active,
    ).toBe(false);
    expect(
      (
        await f.teacherAgent.send(
          "/exam-studio/bank/" + sent.data.id + "/status",
          "POST",
          { version: sent.data.version, status: "APPROVED", reason },
        )
      ).status,
    ).toBe(403);
    await post("/exam-studio/bank/" + sent.data.id + "/status", {
      version: sent.data.version,
      status: "APPROVED",
      reason,
    });
    expect(
      (await fixtures.examQuestion.findUnique({ where: { id: sent.data.id } }))
        .active,
    ).toBe(true);
    await post("/exam-studio/bank-policy", {
      version: 0,
      requireApproval: false,
    });
    const automatic = await make("Synthetic auto approval", "REVIEW");
    expect(automatic.status).toBe(201);
    expect(automatic.data.status).toBe("APPROVED");
    expect(
      (
        await fixtures.examQuestion.findUnique({
          where: { id: automatic.data.id },
        })
      ).active,
    ).toBe(true);
  });
  it("never includes another class in teacher question statistics for a shared examination", async () => {
    const f = fixture,
      q = await question();
    const other = await fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        employeeNo: "BANK2",
        lastName: "Synthetic",
        firstName: "Other",
        kind: "TEACHER",
        position: "Teacher",
        startDate: f.start,
      },
    });
    await fixtures.staffSubject.create({
      data: { schoolId: "school", staffId: other.id, subjectId: f.subject.id },
    });
    const plan = await fixtures.classTeachingPlan.create({
      data: {
        schoolId: "school",
        classId: f.classes[1].id,
        subjectId: f.subject.id,
        teacherId: other.id,
        mode: "WHOLE_CLASS",
        startDate: add(f.d, 0),
        endDate: f.until,
      },
    });
    const e = await post("/exam-studio/create", {
      ...examBody(),
      purpose: "PRACTICE",
      selection: "MANUAL",
      questionIds: [q.id],
      pointsPerQuestion: 5,
      scopes: [{ sourceId: f.plan.id }, { sourceId: plan.id }],
      publishNow: true,
    });
    const pupils = await fixtures.examParticipant.findMany({
      where: { examId: e.id },
      orderBy: { studentId: "asc" },
    });
    for (const p of pupils) {
      const correct = p.studentId !== f.students[0].id;
      await fixtures.examAttempt.create({
        data: {
          schoolId: "school",
          examId: e.id,
          studentId: p.studentId,
          variantId: p.variantId,
          number: 1,
          availableFrom: new Date(f.d + "T11:00:00Z"),
          availableUntil: new Date(f.d + "T12:00:00Z"),
          startedAt: new Date(f.d + "T11:00:00Z"),
          deadline: new Date(f.d + "T11:30:00Z"),
          submittedAt: new Date(f.d + "T11:15:00Z"),
          state: "GRADED",
          answers: [],
          grading: [{ questionId: q.id, points: correct ? 5 : 0 }],
          rawScore: correct ? 5 : 0,
          percent: correct ? 100 : 0,
        },
      });
    }
    const own = (
      await f.teacherAgent.send("/exam-studio/bank")
    ).data.items.find((p: any) => p.id === q.id);
    const all = (await f.a.send("/exam-studio/bank")).data.items.find(
      (p: any) => p.id === q.id,
    );
    expect(own.used).toBe(1);
    expect(own.correctPercent).toBe(50);
    expect(all.correctPercent).toBe(67);
  });
});
describe("question batches and Excel topic destinations", () => {
  const item = (extra: any = {}) => ({
    kind: "CHOICE",
    text: "Synthetic first batch question",
    options: ["One", "Two"],
    answer: 0,
    difficulty: "EASY",
    maxPoints: 1,
    ...extra,
  });
  const batch = (extra: any = {}) => ({
    requestKey: randomUUID(),
    subjectId: fixture.subject.id,
    grade: 8,
    topic: "Synthetic batch topic",
    status: "DRAFT",
    questions: [item(), item({ text: "Synthetic second batch question" })],
    ...extra,
  });
  const path = "/exam-studio/questions/batch";
  async function upload(rows: string[][], a = fixture.a) {
    const {
        zipParts,
        templateParts,
      } = require("../apps/api/dist/teacher-xlsx"),
      body = new FormData();
    body.append(
      "file",
      new Blob([await zipParts(templateParts(rows, "exam-questions"))]),
      "synthetic.xlsx",
    );
    const response = await domainFixtureFetch(fixtures,base + "/api/exam-studio/bank/import", {
      method: "POST",
      headers: {
        cookie: [...a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
        origin: process.env.APP_ORIGIN!,
        "x-csrf-token": a.csrf,
      },
      body,
    });
    const data = await response.json();
    expect(response.status, JSON.stringify(data)).toBe(201);
    return data;
  }
  const excelRow = (
    subject: string,
    grade: string,
    topic: string,
    text: string,
  ) => [
    subject,
    grade,
    topic,
    "CHOICE",
    text,
    "One",
    "Two",
    "",
    "",
    "",
    "",
    "A",
    "EASY",
    "2",
    "",
  ];
  it("atomically creates all five question types with distinct server codes and no answer data in the completion receipt", async () => {
    const body = batch({
      questions: [
        item(),
        item({
          kind: "MULTI",
          text: "Synthetic multiple",
          answer: undefined,
          answers: [0, 1],
        }),
        item({
          kind: "BOOLEAN",
          text: "Synthetic boolean",
          options: ["To‘g‘ri", "Noto‘g‘ri"],
          answer: 1,
        }),
        item({
          kind: "SHORT",
          text: "Synthetic numeric",
          options: [],
          answer: undefined,
          shortAnswer: "1,50",
          answerMode: "NUMBER",
        }),
        item({
          kind: "WRITTEN",
          text: "Synthetic written",
          options: [],
          answer: undefined,
          maxPoints: 5,
        }),
      ],
    });
    const result = await post(path, body);
    expect(result.created).toBe(5);
    expect(new Set(result.items.map((q: any) => q.code)).size).toBe(5);
    for (const q of result.items) {
      expect(Object.keys(q).sort()).toEqual(["code", "id", "status"]);
      expect(q.code).toMatch(/^q\d{5,}$/);
      expect(q.status).toBe("DRAFT");
    }
    const saved = await fixtures.examQuestion.findMany();
    expect(saved).toHaveLength(5);
    for (const q of saved)
      expect(q).toMatchObject({
        subjectId: body.subjectId,
        grade: 8,
        topic: body.topic,
        status: "DRAFT",
        active: false,
      });
    expect(saved.find((q: any) => q.kind === "SHORT").answerData).toEqual({
      mode: "NUMBER",
      value: "1,50",
    });
    const receipt = await fixtures.auditEvent.findFirst({
      where: { action: "EXAM_QUESTION_BATCH_SAVED" },
    });
    expect(JSON.stringify(receipt.after)).not.toContain("Synthetic numeric");
    expect(JSON.stringify(receipt.after)).not.toContain("answer");
  });
  it("enforces actor, subject, CSRF, nested fields, shared destination and size boundaries", async () => {
    const body = batch(),
      anonymous = new Agent();
    await anonymous.prepare();
    expect((await anonymous.send(path, "POST", body)).status).toBe(401);
    for (const a of [
      fixture.student,
      fixture.parent,
      fixture.accountant,
      fixture.assistant,
    ])
      expect((await a.send(path, "POST", body)).status).toBe(403);
    expect(
      (await fixture.a.send(path, "POST", body, { "x-csrf-token": "" })).status,
    ).toBe(403);
    const other = await fixtures.subject.create({
      data: {
        schoolId: "school",
        code: "BATCH_OTHER",
        name: "Synthetic other subject",
      },
    });
    expect(
      (
        await fixture.teacherAgent.send(path, "POST", {
          ...body,
          subjectId: other.id,
        })
      ).status,
    ).toBe(403);
    for (const extra of [
      { schoolId: "foreign" },
      { status: "APPROVED" },
      { grade: 12 },
      { questions: [] },
      {
        questions: Array.from({ length: 51 }, (_, i) =>
          item({ text: "Synthetic " + i }),
        ),
      },
    ])
      expect(
        (await fixture.a.send(path, "POST", { ...body, ...extra })).status,
      ).toBe(400);
    for (const forged of [
      { code: "q00001" },
      { subjectId: other.id },
      { topic: "Other" },
      { status: "APPROVED" },
      { createdById: fixture.users.DIRECTOR.id },
      { maxPoints: 0 },
    ])
      expect(
        (
          await fixture.a.send(path, "POST", {
            ...body,
            questions: [item(forged)],
          })
        ).status,
      ).toBe(400);
    expect(await fixtures.examQuestion.count()).toBe(0);
    const sent = await fixture.teacherAgent.send(path, "POST", {
      ...body,
      status: "REVIEW",
    });
    expect(sent.status, JSON.stringify(sent.data)).toBe(201);
    expect(sent.data.items.every((q: any) => q.status === "REVIEW")).toBe(true);
    expect(await fixtures.examQuestion.count({ where: { active: true } })).toBe(
      0,
    );
  });
  it("rolls back an earlier valid question when a later answer is invalid and retains no success receipt", async () => {
    const r = await fixture.a.send(
      path,
      "POST",
      batch({
        questions: [
          item(),
          item({ text: "Synthetic invalid later answer", answer: 5 }),
        ],
      }),
    );
    expect(r.status).toBe(400);
    expect(r.data.message).toContain("2-savol");
    expect(await fixtures.examQuestion.count()).toBe(0);
    expect(
      await fixtures.auditEvent.count({
        where: {
          actorId: fixture.users.DIRECTOR.id,
          action: { in: ["EXAM_QUESTION_SAVED", "EXAM_QUESTION_BATCH_SAVED"] },
        },
      }),
    ).toBe(0);
  });
  it("rolls back every question when the completion audit fails and permits a clean retry", async () => {
    const body = batch(),
      core = app.get(require("../apps/api/dist/exam-core").ExamCore),
      record = core.record.bind(core);
    const spy = vi
      .spyOn(core, "record")
      .mockImplementation(async (...args: any[]) => {
        if (args[2] === "EXAM_QUESTION_BATCH_SAVED")
          throw Error("Synthetic completion failure");
        return record(...args);
      });
    expect((await fixture.a.send(path, "POST", body)).status).toBe(500);
    expect(await fixtures.examQuestion.count()).toBe(0);
    expect(
      await fixtures.auditEvent.count({
        where: {
          actorId: fixture.users.DIRECTOR.id,
          action: "EXAM_QUESTION_SAVED",
        },
      }),
    ).toBe(0);
    spy.mockRestore();
    expect((await post(path, body)).created).toBe(2);
  });
  it("returns the same result for concurrent retries, rejects changed reuse and rechecks a revoked subject assignment", async () => {
    const subject = await fixtures.subject.create({
      data: {
        schoolId: "school",
        code: "BATCH_REVOKE",
        name: "Synthetic revocable subject",
      },
    });
    await fixtures.staffSubject.create({
      data: {
        schoolId: "school",
        staffId: fixture.teacher.id,
        subjectId: subject.id,
      },
    });
    const body = batch({ subjectId: subject.id }),
      a = fixture.teacherAgent;
    const responses = await Promise.all([
      a.send(path, "POST", body),
      a.send(path, "POST", body),
    ]);
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    expect(responses[0].data).toEqual(responses[1].data);
    expect(await fixtures.examQuestion.count()).toBe(2);
    expect(
      await fixtures.auditEvent.count({
        where: {
          actorId: fixture.users.TEACHER.id,
          action: "EXAM_QUESTION_BATCH_SAVED",
        },
      }),
    ).toBe(1);
    expect(
      (await a.send(path, "POST", { ...body, topic: "Changed topic" })).status,
    ).toBe(409);
    await fixtures.staffSubject.updateMany({
      where: { staffId: fixture.teacher.id, subjectId: subject.id },
      data: { active: false, endedAt: new Date() },
    });
    expect((await a.send(path, "POST", body)).status).toBe(403);
    expect(await fixtures.examQuestion.count()).toBe(2);
  });
  it("rejects duplicate text, active images and oversized batches without partial writes and accepts 50 distinct questions", async () => {
    expect(
      (
        await fixture.a.send(
          path,
          "POST",
          batch({
            questions: [
              item(),
              item({ text: " SYNTHETIC FIRST BATCH QUESTION " }),
            ],
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await fixture.a.send(
          path,
          "POST",
          batch({
            questions: [item({ image: "data:image/svg+xml;base64,PHN2Zy8+" })],
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await fixture.a.send(
          path,
          "POST",
          batch({
            questions: Array.from({ length: 8 }, (_, i) =>
              item({ text: "Synthetic huge " + i, image: "x".repeat(399999) }),
            ),
          }),
        )
      ).status,
    ).toBe(413);
    expect(await fixtures.examQuestion.count()).toBe(0);
    const result = await post(
      path,
      batch({
        questions: Array.from({ length: 50 }, (_, i) =>
          item({ text: "Synthetic volume " + i }),
        ),
      }),
    );
    expect(result.created).toBe(50);
    expect(await fixtures.examQuestion.count()).toBe(50);
  });
  it("previews exact subject/grade/topic destinations, marks new topics and confirms all rows as drafts", async () => {
    const f = fixture,
      other = await fixtures.subject.create({
        data: {
          schoolId: "school",
          code: "BATCH_EN",
          name: "Synthetic English",
        },
      });
    await post("/exam-studio/topics", {
      subjectId: f.subject.id,
      grade: 8,
      topic: "Synthetic existing topic",
    });
    const rows = [
      excelRow(
        f.subject.code,
        "8",
        "  synthetic   EXISTING topic  ",
        "Synthetic routed one",
      ),
      excelRow(
        f.subject.code,
        "9",
        "Synthetic new topic",
        "Synthetic routed two",
      ),
      excelRow(other.code, "5", "Synthetic grammar", "Synthetic routed three"),
    ];
    const p = await upload(rows);
    expect(p.counts).toMatchObject({ new: 3, errors: 0 });
    expect(p.items[0].destination).toEqual({
      subject: f.subject.name,
      subjectCode: f.subject.code,
      grade: 8,
      topic: "Synthetic existing topic",
      newTopic: false,
    });
    expect(p.items[1].destination).toMatchObject({
      grade: 9,
      topic: "Synthetic new topic",
      newTopic: true,
    });
    expect(p.items[2].destination).toMatchObject({
      subject: other.name,
      grade: 5,
      newTopic: true,
    });
    expect(await fixtures.examQuestion.count()).toBe(0);
    const teacher = await upload([rows[2]], f.teacherAgent);
    expect(teacher.counts.errors).toBe(1);
    expect(teacher.items[0].message).toContain("biriktirilmagan");
    expect(JSON.stringify(teacher)).not.toContain(other.name);
    expect(
      (
        await f.teacherAgent.send("/exam-studio/bank/confirm", "POST", {
          previewId: p.id,
        })
      ).status,
    ).toBe(404);
    expect(
      (await post("/exam-studio/bank/confirm", { previewId: p.id })).created,
    ).toBe(3);
    const saved = await fixtures.examQuestion.findMany();
    expect(saved).toHaveLength(3);
    expect(saved.every((q: any) => q.status === "DRAFT" && !q.active)).toBe(
      true,
    );
    expect(
      saved.find((q: any) => q.text === "Synthetic routed three"),
    ).toMatchObject({
      subjectId: other.id,
      grade: 5,
      topic: "Synthetic grammar",
    });
    const tree = (await f.a.send("/exam-studio/bank")).data.tree;
    expect(
      tree.find((s: any) => s.id === other.id).grades[0].topics,
    ).toContainEqual({ name: "Synthetic grammar", count: 1 });
  });
  it("blocks the whole import on an invalid destination and includes only authorized codes in template instructions", async () => {
    const f = fixture,
      other = await fixtures.subject.create({
        data: {
          schoolId: "school",
          code: "PRIVATE_BATCH",
          name: "Private unassigned subject",
        },
      });
    const p = await upload([
      excelRow(
        f.subject.code,
        "8",
        "Synthetic valid",
        "Synthetic valid import",
      ),
      excelRow(
        "UNKNOWN",
        "5",
        "Synthetic invalid",
        "Synthetic bad destination",
      ),
    ]);
    expect(p.counts).toMatchObject({ new: 1, errors: 1 });
    expect(
      (await f.a.send("/exam-studio/bank/confirm", "POST", { previewId: p.id }))
        .status,
    ).toBe(400);
    expect(await fixtures.examQuestion.count()).toBe(0);
    const x = await f.teacherAgent.send(
        "/exam-studio/bank/export?template=true&format=xlsx",
      ),
      parts = await readXlsx(x.data);
    expect(parts["xl/worksheets/sheet1.xml"]).toContain(f.subject.code);
    expect(parts["xl/worksheets/sheet1.xml"]).not.toContain(other.code);
    expect(parts["xl/worksheets/sheet1.xml"]).not.toContain(other.name);
    expect(parts["xl/worksheets/sheet3.xml"]).toContain("Tenglamalar");
  });
});
describe("results reference metadata and permissions", () => {
  it("limits teacher question analysis to allocated variants and keeps real snapshot positions", async () => {
    const f = fixture;
    const qs = [];
    for (let i = 0; i < 3; i++)
      qs.push(await question({ text: "Synthetic results variant " + i }));
    const e = await exam({ questions: [qs[0]] });
    for (let i = 1; i < 3; i++) {
      const d = await detail(e);
      await post("/exams/" + e.id + "/variants", {
        version: d.exam.version,
        name: "Synthetic variant " + i,
        questionIds: [qs[i].id],
      });
    }
    await plan(e);
    const allocated = await fixtures.examParticipant.findMany({
      where: { examId: e.id },
    });
    const variants = await fixtures.examVariant.findMany({
      where: { examId: e.id },
    });
    const ownIds = variants
      .filter((v: any) => allocated.some((p: any) => p.variantId === v.id))
      .flatMap((v: any) => v.questions.map((q: any) => q.id));
    const own = await f.teacherAgent.send("/exam-studio/" + e.id + "/detail");
    expect(own.status, JSON.stringify(own.data)).toBe(200);
    expect(own.data.questionAnalysis.map((q: any) => q.id).sort()).toEqual(
      ownIds.sort(),
    );
    expect(
      own.data.questionAnalysis.every(
        (q: any) => q.number === 1 && !("answer" in q) && !("answerData" in q),
      ),
    ).toBe(true);
    expect(
      (await f.a.send("/exam-studio/" + e.id + "/detail")).data
        .questionAnalysis,
    ).toHaveLength(3);
    await grading(e);
    expect((await f.teacherAgent.send("/exam-studio/list?tab=RESULTS")).data.resultSummary.total).toBe(2);
    await f.assistant.send("/exam-studio/list");
    await fixtures.staffSubject.deleteMany();
    const revoked = (await f.teacherAgent.send("/exam-studio/" + e.id + "/detail")).data;
    expect(revoked.rows).toEqual([]);
    expect(revoked.gradingQueue).toEqual([]);
    expect(revoked.queue).toEqual([]);
    expect(revoked.questionAnalysis).toEqual([]);
    expect(revoked.canGrade).toBe(false);
    const revokedList = await f.teacherAgent.send("/exam-studio/list?tab=RESULTS");
    expect(revokedList.status).toBe(200);
    expect(revokedList.data.resultSummary).toMatchObject({ exams: 0, total: 0, pending: 0, grading: 0, average: null });
    expect(revokedList.data.items[0].stats.total).toBe(0);
    expect((await f.teacherAgent.send("/exam-studio/" + e.id + "/grade", "POST", { attemptId: randomUUID(), questionId: qs[0].id, version: 0, points: 5 })).status).toBe(403);
    for (const a of [
      new Agent(),
      f.parent,
      f.student,
      f.accountant,
      f.assistant,
    ]) {
      const denied = await a.send("/exam-studio/" + e.id + "/detail");
      expect([401, 403]).toContain(denied.status);
      expect(denied.data).not.toHaveProperty("gradingQueue");
    }
  });
  it("retains selected questions for a teacher's unpublished draft", async () => {
    const f = fixture,
      q = await question();
    const e = await post(
      "/exam-studio/create",
      {
        ...examBody(),
        selection: "MANUAL",
        questionIds: [q.id],
        publishNow: false,
      },
      f.teacherAgent,
    );
    const d = await f.teacherAgent.send("/exam-studio/" + e.id + "/detail");
    expect(d.status, JSON.stringify(d.data)).toBe(200);
    expect(d.data.selectedQuestionIds).toEqual([q.id]);
    expect(d.data.questionCount).toBe(1);
    expect(d.data.gradingQueue).toEqual([]);
  });
  it("uses ended excuse ordinals consistently in detail and aggregate unexcused counts", async () => {
    const f = fixture,
      q = await question();
    await tick(f.d + "T03:00:00Z");
    const e = await post("/exam-studio/create", {
      ...examBody({
        startsAt: f.d + "T04:00:00Z",
        endsAt: f.d + "T04:30:00Z",
        conflictReason: reason,
      }),
      selection: "MANUAL",
      questionIds: [q.id],
      mode: "ONLINE",
      publishNow: true,
    });
    for (const [i, endedOrdinal] of [2, 1].entries())
      await fixtures.studentExcuse.create({
        data: {
          schoolId: "school",
          studentId: f.students[i].id,
          startDate: add(f.d, 0),
          endDate: add(f.d, 0),
          ordinals: [1],
          endedOn: add(f.d, 0),
          endedOrdinal,
          reason: "FAMILY",
          status: "ENDED",
          createdById: f.users.DIRECTOR.id,
        },
      });
    await grading(e);
    const d = (await f.a.send("/exam-studio/" + e.id + "/detail")).data;
    expect(d.rows.filter((r: any) => r.excused)).toHaveLength(1);
    const summary = await f.a.send("/exam-studio/list?tab=RESULTS");
    expect(summary.status, JSON.stringify(summary.data)).toBe(200);
    expect(summary.data.resultSummary).toMatchObject({
      total: 2,
      participated: 0,
      unexcusedAbsent: 1,
      grading: 1,
    });
  });
});

it('feeds quarterly KPI only from the published exam snapshot and respects subject and teacher scope', async()=>{
 const f=fixture,e=await exam();await plan(e);await grading(e);await grade(e,f.students[0].id,8);await grade(e,f.students[1].id);await decision(e,'approve');await decision(e,'publish');
 const {KpiStudioSources}=require('../apps/api/dist/kpi-studio-sources'),{starterKpi}=require('../apps/api/dist/kpi-studio-rules'),sources=app.get(KpiStudioSources),spec=starterKpi('TEACHER'),criterion=spec.groups[0].criteria.find((c:any)=>c.source==='EXAM'),person=await app.get(require('../apps/api/dist/kpi-studio-core').KpiStudioCore).person(fixtures,'school',f.teacher.id),scope={schoolId:'school',term:f.term,spec},learning={own:[],peers:[],prior:new Map()};
 const value=await sources.raw(fixtures,scope,person,criterion,f.d,f.d,[],learning);expect(value.value).toBe(80);expect(value.count).toBe(1);
 await expect(fixtures.examAttempt.updateMany({where:{examId:e.id},data:{percent:1}})).rejects.toThrow();
 expect((await sources.raw(fixtures,scope,person,{...criterion,subjectIds:[randomUUID()]},f.d,f.d,[],learning)).value).toBeNull();
 expect((await sources.raw(fixtures,scope,{...person,id:randomUUID()},criterion,f.d,f.d,[],learning)).value).toBeNull();
});
