import {domainFixtureFetch,prepareAccountantFixture} from './fixtures/studio-domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }), errorFormat: 'minimal' }), fixtures = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.MIGRATION_DATABASE_URL }), errorFormat: 'minimal' }), migration = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
let app: any, base = '', fixture: any;
const syntheticPassword = 'Synthetic-finance-test-only-2026!';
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
    const link = await fixtures.studentGuardian.create({ data: { cabinetAccess:true, schoolId: 'school', studentId: students[0].id, guardianId: guardian.id, relationship: 'FATHER', financialAccess: true, notifications:true, validFrom: new Date(Date.now() - 60000), confirmedById: users.DIRECTOR.id } });
    fixture = { today, month, year, students, schoolClass, guardian, link, users, ...agents, a: agents.DIRECTOR, b: agents.ACCOUNTANT };
});
afterAll(async () => {
    if (app)
        await app.close();
    await db.$disconnect();
    await fixtures.$disconnect();
    await migration.end();
});
async function billing(amount = '2000000.00') { const f = fixture, service = await ok(f.a, '/services', command({ code: 'TUITION', name: 'Synthetic tuition' })); await ok(f.a, '/tariffs', command({ serviceId: service.id, amount, startMonth: f.month })); const c = await ok(f.a, '/contracts', command({ studentId: f.students[0].id, academicYearId: f.year.id, payerId: f.guardian.id, billMonths: [f.month], serviceIds: [service.id] })); return { f, service, contract: c.contract }; }
async function issued(discount = true, amount = '2000000.00') {
    const { f, service, contract } = await billing(amount);
    if (discount)
        await ok(f.a, '/discounts', command({ contractId: contract.id, serviceId: service.id, kind: 'PERCENT', value: '10', fromMonth: f.month, toMonth: f.month }));
    const generated = await ok(f.b, '/invoices/generate', command({ contractIds: [contract.id], month: f.month }));
    await ok(f.b, '/invoices/issue', command({ invoices: generated.items.map((i: any) => ({ id: i.id, version: i.version })) }));
    return { f, service, contract, invoice: generated.items[0] };
}
function payment(studentId: string, amount: string, invoiceId?: string, allocated?: string) { return command({ studentId, payerName: 'Synthetic payer', amount, date: stamp(fixture.today), method: 'CASH', reference: '', note: '', confirmed: true, allocations: invoiceId ? [{ invoiceId, amount: allocated || amount }] : [] }); }
describe('finance: real API, immutable money and authorization', () => {
    it('issues the exact 10 percent example, separates partial debt and advance, and reverses only the selected payment', async () => {
        const { f, invoice } = await issued();
        expect(invoice.total).toBe('1800000.00');
        const p1 = await ok(f.b, '/payments', payment(f.students[0].id, '1000000.00', invoice.id));
        let detail = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(detail.balance).toEqual({ debt: '800000.00', advance: '0.00' });
        const p2 = await ok(f.b, '/payments', payment(f.students[0].id, '1000000.00', invoice.id, '800000.00'));
        detail = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(detail.balance).toEqual({ debt: '0.00', advance: '200000.00' });
        await ok(f.a, '/requests', command({ kind: 'REVERSE', approveNow: true, data: { sourceId: p2.id } }));
        detail = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(detail.balance).toEqual({ debt: '800000.00', advance: '0.00' });
        expect(await db.financeOperation.count({ where: { id: p1.id } })).toBe(1);
        expect(await db.financeOperation.count({ where: { kind: 'REVERSE', sourceId: p2.id } })).toBe(1);
    });
    it('denies anonymous, unrelated roles, unauthorized writes and overposting', async () => {
        const f = fixture, anonymous = new Agent();
        await anonymous.prepare();
        expect((await anonymous.send('/finance/catalog')).status).toBe(401);
        for (const a of [f.TEACHER, f.STUDENT, f.ASSISTANT])
            expect((await a.send('/finance/catalog')).status).toBe(403);
        expect((await f.b.send('/finance/services', 'POST', command({ code: 'BAD', name: 'Forbidden' }))).status).toBe(403);
        expect((await f.a.send('/finance/services', 'POST', command({ code: 'BAD', name: 'Hidden actor', actorId: f.users.PARENT.id }))).status).toBe(400);
    });
    it('keeps parents within current financial guardianship and removes access immediately', async () => {
        const { f } = await issued();
        const own = await ok(f.PARENT, '/accounts');
        expect((await ok(f.PARENT, '/accounts?state=DEBT')).total).toBe(1);
        expect(own.items.map((p: any) => p.id)).toEqual([f.students[0].id]);
        expect((await f.PARENT.send('/finance/accounts/' + f.students[1].id)).status).toBe(404);
        expect((await f.PARENT.send('/finance/catalog')).status).toBe(403);
        await fixtures.studentGuardian.update({ where: { id: f.link.id }, data: { validTo: new Date() } });
        expect((await f.PARENT.send('/finance/accounts/' + f.students[0].id)).status).toBe(401);
    });
    it('replays concurrent identical requests once and rejects a reused key with changed money', async () => {
        const { f, invoice } = await issued(false), body = payment(f.students[0].id, '500000', invoice.id);
        const results = await Promise.all([f.a.send('/finance/payments', 'POST', body), f.b.send('/finance/payments', 'POST', { ...body, key: randomUUID() })]);
        expect(results.map(r => r.status)).toEqual([201, 201]);
        const replay = await ok(f.a, '/payments', body);
        expect(replay.id).toBe(results[0].data.id);
        expect(await db.financeOperation.count({ where: { kind: 'PAYMENT' } })).toBe(2);
        expect((await f.a.send('/finance/payments', 'POST', { ...body, amount: '1' })).status).toBe(409);
        expect((await ok(f.a, '/accounts/' + f.students[0].id)).balance).toEqual({ debt: '1000000.00', advance: '0.00' });
    });
    it('rolls the entire payment and its audit back when allocations exceed debt or cross pupils', async () => {
        const { f, invoice } = await issued(false), before = await db.auditEvent.count();
        const r = await f.b.send('/finance/payments', 'POST', payment(f.students[1].id, '100', invoice.id));
        expect(r.status).toBe(400);
        expect(await db.financeOperation.count({ where: { kind: 'PAYMENT' } })).toBe(0);
        expect(await db.financeRequest.count({ where: { actorId: f.users.ACCOUNTANT.id } })).toBe(2);
        expect(await db.auditEvent.count()).toBe(before);
        expect((await f.b.send('/finance/payments', 'POST', payment(f.students[0].id, '3000000', invoice.id))).status).toBe(400);
        expect(await db.financeOperation.count({ where: { kind: 'PAYMENT' } })).toBe(0);
    });
    it('requires director approval before a refund, executes once and reopens exactly the paid debt', async () => {
        const { f, invoice } = await issued(false), p = await ok(f.b, '/payments', payment(f.students[0].id, '2000000', invoice.id));
        const requested = await ok(f.b, '/requests', command({ kind: 'REFUND', data: { sourceId: p.id, amount: '400000' } })), a = requested.approval;
        expect((await f.b.send('/finance/approvals/' + a.id + '/decision', 'POST', command({ version: 0, action: 'APPROVE' }))).status).toBe(403);
        expect((await f.b.send('/finance/approvals/' + a.id + '/execute', 'POST', command({ version: 0, method: 'CASH', reference: 'Synthetic return proof' }))).status).toBe(409);
        const approved = await ok(f.a, '/approvals/' + a.id + '/decision', command({ version: 0, action: 'APPROVE' }));
        expect(approved.approval.status).toBe('APPROVED');
        expect(await db.financeOperation.count({ where: { kind: 'REFUND' } })).toBe(0);
        const body = command({ version: 1, method: 'CASH', reference: 'Synthetic return proof' }), done = await ok(f.b, '/approvals/' + a.id + '/execute', body);
        expect(done.reopenedDebt).toBe('400000.00');
        expect((await ok(f.b, '/approvals/' + a.id + '/execute', body)).id).toBe(done.id);
        expect((await f.b.send('/finance/approvals/' + a.id + '/execute', 'POST', { ...body, key: randomUUID() })).status).toBe(409);
        expect((await ok(f.a, '/accounts/' + f.students[0].id)).balance).toEqual({ debt: '400000.00', advance: '0.00' });
        expect((await f.a.send('/finance/requests', 'POST', command({ kind: 'REVERSE', approveNow: true, data: { sourceId: p.id } }))).status).toBe(400);
    });
    it('keeps invoice snapshots immutable while an approved reduction returns excess paid money to advance', async () => {
        const { f, invoice } = await issued(false);
        await ok(f.b, '/payments', payment(f.students[0].id, '2000000', invoice.id));
        expect((await f.b.send('/finance/requests', 'POST', command({ kind: 'ADJUSTMENT', approveNow: true, data: { invoiceId: invoice.id, direction: 'REDUCE', amount: '200000' } }))).status).toBe(403);
        await ok(f.a, '/requests', command({ kind: 'ADJUSTMENT', approveNow: true, data: { invoiceId: invoice.id, direction: 'REDUCE', amount: '200000' } }));
        const d = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(d.balance).toEqual({ debt: '0.00', advance: '200000.00' });
        expect(d.invoices[0]).toMatchObject({ total: '2000000.00', net: '1800000.00', paid: '1800000.00' });
        await ok(f.a, '/requests', command({ kind: 'CANCEL_INVOICE', approveNow: true, data: { invoiceId: invoice.id } }));
        expect((await ok(f.a, '/accounts/' + f.students[0].id)).balance).toEqual({ debt: '0.00', advance: '2000000.00' });
    });
    it('creates opening balances once without treating them as new cash, and supports allocating opening advance', async () => {
        const f = fixture;
        await ok(f.a, '/requests', command({ kind: 'OPENING', approveNow: true, data: { studentId: f.students[0].id, debt: '500', advance: '200', date: stamp(f.today) } }));
        const d = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(d.balance).toEqual({ debt: '500.00', advance: '200.00' });
        const source = d.funding[0];
        await ok(f.b, '/allocations', command({ fundingId: source.id, allocations: [{ invoiceId: d.invoices[0].id, amount: '200' }] }));
        expect((await ok(f.a, '/accounts/' + f.students[0].id)).balance).toEqual({ debt: '300.00', advance: '0.00' });
        expect((await ok(f.a, '/overview?month=' + f.month)).netCash).toBe('0.00');
        expect((await f.a.send('/finance/requests', 'POST', command({ kind: 'OPENING', approveNow: true, data: { studentId: f.students[0].id, debt: '1', advance: '0', date: stamp(f.today) } }))).status).toBe(400);
        expect((await f.a.send('/finance/receipts/' + source.id)).status).toBe(404);
    });
    it('blocks duplicate discounts and contracts, unselected billing months, and stale pricing', async () => {
        const { f, service, contract } = await billing();
        const discount = command({ contractId: contract.id, serviceId: service.id, kind: 'PERCENT', value: '10', fromMonth: f.month, toMonth: f.month });
        await ok(f.a, '/discounts', discount);
        expect((await f.a.send('/finance/discounts', 'POST', { ...discount, key: randomUUID() })).status).toBe(409);
        expect((await f.b.send('/finance/contracts', 'POST', command({ studentId: f.students[0].id, academicYearId: f.year.id, payerId: f.guardian.id, billMonths: [f.month], serviceIds: [service.id] }))).status).toBe(400);
        // The contract covers only the current month, including in December.
        const unselectedMonth = stamp(new Date(Date.UTC(f.today.getUTCFullYear(), f.today.getUTCMonth() + 1, 1))).slice(0, 7);
        expect((await f.b.send('/finance/invoices/generate', 'POST', command({ contractIds: [contract.id], month: unselectedMonth }))).status).toBe(400);
        const drafts = await ok(f.b, '/invoices/generate', command({ contractIds: [contract.id], month: f.month }));
        await ok(f.a, '/policy', command({ dueDay: 9, version: 0 }));
        expect((await f.b.send('/finance/invoices/issue', 'POST', command({ invoices: drafts.items.map((i: any) => ({ id: i.id, version: i.version })) }))).status).toBe(409);
        expect(await db.financeOperation.count()).toBe(0);
    });
    it('keeps draft pricing and financial balances unchanged when the director hides parent cabinet payments', async () => {
        const {f,contract}=await billing(),drafts=await ok(f.b,'/invoices/generate',command({contractIds:[contract.id],month:f.month})),invoice=await db.financeInvoice.findUniqueOrThrow({where:{id:drafts.items[0].id}}),policy=(await ok(f.a,'/catalog')).policy,before=await db.financeOperation.count();
        await ok(f.a,'/policy',command({dueDay:policy.dueDay,version:policy.version,parentPaymentsVisible:false}));
        expect(await db.financeOperation.count()).toBe(before);
        expect((await db.financeInvoice.findUniqueOrThrow({where:{id:invoice.id}})).pricingHash).toBe(invoice.pricingHash);
        expect((await db.financePolicy.findUniqueOrThrow({where:{schoolId:'school'}})).dueDayVersion).toBe(0);
        const issued=await ok(f.b,'/invoices/issue',command({invoices:[{id:invoice.id,version:invoice.version}]}));expect(issued.items[0].id).toBe(invoice.id);
    });
    it('does not book drafts until confirmation, and enforces unique external payment references', async () => {
        const f = fixture, body = { ...payment(f.students[0].id, '100'), confirmed: false, method: 'BANK', reference: 'synthetic-bank-001' }, draft = await ok(f.b, '/payments', body);
        expect(await db.financeOperation.count()).toBe(0);
        const p = await ok(f.b, '/payment-drafts/' + draft.id, command({ version: 0, action: 'CONFIRM', allocations: [] }));
        expect(p.amount).toBe('100.00');
        expect((await f.b.send('/finance/payments', 'POST', { ...body, key: randomUUID(), confirmed: true })).status).toBe(409);
        expect(await db.financeOperation.count({ where: { kind: 'PAYMENT' } })).toBe(1);
    });
    it('closes and reopens months with version checks and blocks money writes in a closed posting month', async () => {
        const f = fixture;
        await ok(f.a, '/periods', command({ month: f.month, version: 0, action: 'CLOSE' }));
        expect((await f.b.send('/finance/payments', 'POST', payment(f.students[0].id, '100'))).status).toBe(409);
        expect((await f.b.send('/finance/periods', 'POST', command({ month: f.month, version: 1, action: 'REOPEN' }))).status).toBe(403);
        await ok(f.a, '/periods', command({ month: f.month, version: 1, action: 'REOPEN' }));
        await ok(f.b, '/payments', payment(f.students[0].id, '100'));
    });
    it('applies assistant grants and revocation immediately, including idempotent replay and export', async () => {
        const f = fixture;
        await ok(f.a, '/permissions/' + f.users.ASSISTANT.id, command({ version: 0, canRead: true, canWrite: true, canExport: false }));
        const body = payment(f.students[0].id, '100');
        await ok(f.ASSISTANT, '/payments', body);
        expect((await f.ASSISTANT.send('/finance/export', 'POST', { reason: 'Synthetic authorized export', page: 1 })).status).toBe(403);
        await ok(f.a, '/permissions/' + f.users.ASSISTANT.id, command({ version: 1, canRead: true, canWrite: false, canExport: false }));
        expect((await f.ASSISTANT.send('/finance/payments', 'POST', body)).status).toBe(401);
        const fresh = await agent(f.users.ASSISTANT.id);
        expect((await fresh.send('/finance/payments', 'POST', body)).status).toBe(403);
        expect((await ok(fresh, '/accounts')).total).toBe(2);
    });
    it('protects private receipts and exports, and keeps parent projections minimal', async () => {
        const { f, invoice } = await issued(false), p = await ok(f.b, '/payments', payment(f.students[0].id, '100', invoice.id));
        const receipt = await f.PARENT.send('/finance/receipts/' + p.id);
        expect(receipt.status).toBe(200);
        expect(receipt.data.subarray(0, 5).toString()).toBe('%PDF-');
        expect(receipt.headers.get('cache-control')).toBe('no-store');
        const other = await ok(f.b, '/payments', payment(f.students[1].id, '50'));
        expect((await f.PARENT.send('/finance/receipts/' + other.id)).status).toBe(404);
        expect((await f.TEACHER.send('/finance/receipts/' + p.id)).status).toBe(403);
        const d = await ok(f.PARENT, '/accounts/' + f.students[0].id);
        expect(d.payers).toBeUndefined();
        expect(d.discounts).toBeUndefined();
        for (const o of d.operations) {
            expect(o.reference).toBeUndefined();
            expect(o.note).toBeUndefined();
            expect(o.actorId).toBeUndefined();
        }
        expect((await f.PARENT.send('/finance/export', 'POST', { reason: 'Synthetic forbidden export', page: 1 })).status).toBe(403);
        const exp = await f.b.send('/finance/export', 'POST', { reason: 'Synthetic bounded finance export', page: 1 });
        expect(exp.status, JSON.stringify(exp.data)).toBe(403);
        expect(exp.data.code).toBe('SECURITY_APPROVAL_REQUIRED');
        const decision = await f.a.send('/director-approvals/' + exp.data.requestId + '/decide', 'POST',
          {key:randomUUID(), kind:'SECURITY', version:0, action:'APPROVE', reason:'Synthetic director finance approval'});
        expect(decision.status, JSON.stringify(decision.data)).toBe(201);
        expect((await fixtures.securityChange.findUnique({where:{id:exp.data.requestId}})).state).toBe('APPROVED');
        const file = await f.b.send('/finance/export', 'POST', { reason: 'Synthetic bounded finance export', page: 1 });
        expect(file.status).toBe(201);
        expect(file.data.subarray(0, 2).toString()).toBe('PK');
    });
    it('keeps accountant report downloads queued until the director approves and consumes the exact request', async()=>{
        const f=fixture;
        const path='/finance/desk/export/contracts?'+new URLSearchParams({month:f.month,format:'XLSX'});
        const pending=await f.b.send(path);
        expect(pending.data.code).toBe('SECURITY_APPROVAL_REQUIRED');
        const before=await ok(f.b,'/desk/accountant-exports');
        expect(before[0]).toMatchObject({id:pending.data.requestId,state:'PENDING'});
        expect(before[0].download).toBeUndefined();
        const approve=await f.a.send('/director-approvals/'+pending.data.requestId+'/decide','POST',
          command({kind:'SECURITY',version:0,action:'APPROVE'}));
        expect(approve.status,JSON.stringify(approve.data)).toBe(201);
        const after=await ok(f.b,'/desk/accountant-exports');
        expect(after[0]).toMatchObject({id:pending.data.requestId,state:'APPROVED',download:path});
        const file=await f.b.send(after[0].download);
        expect(file.status,JSON.stringify(file.data)).toBe(200);
        expect(file.data.subarray(0,2).toString()).toBe('PK');
        expect((await ok(f.b,'/desk/accountant-exports'))[0]).toMatchObject({id:pending.data.requestId,state:'COMPLETED'});
        expect((await f.b.send(path)).data.code).toBe('SECURITY_APPROVAL_REQUIRED');
    });
    it('binds a documented accountant discount to its own attachment and exposes it only in authorized review',async()=>{
        const {f,contract,service}=await billing();
        const data={contractId:contract.id,serviceId:service.id,kind:'PERCENT',value:'10',fromMonth:f.month,toMonth:f.month,documented:true};
        expect((await f.b.send('/finance/requests','POST',command({kind:'DISCOUNT',data}))).status).toBe(400);
        expect((await f.b.send('/finance/requests','POST',command({kind:'DISCOUNT',data:{...data,attachmentId:randomUUID()}}))).status).toBe(404);
        const doc=await fixtures.financeAttachment.create({data:{schoolId:'school',authorId:f.users.ACCOUNTANT.id,encrypted:'synthetic unused',name:'proof.pdf',mime:'application/pdf',bytes:32}});
        const request=await ok(f.b,'/requests',command({kind:'DISCOUNT',data:{...data,attachmentId:doc.id}}));
        const url='/director-approvals/FINANCE/'+request.approval.id;
        const details=await f.a.send(url);
        expect(details.status,JSON.stringify(details.data)).toBe(200);
        expect(details.data.attachmentId).toBe(doc.id);
        expect((await f.PARENT.send(url)).status).toBe(403);
    });
    it('rolls money back if the required audit cannot be written and denies direct ledger mutation', async () => {
        const f = fixture, service = app.get(FinanceService), spy = vi.spyOn(service, 'record').mockRejectedValueOnce(new Error('Synthetic audit failure'));
        try {
            expect((await f.b.send('/finance/payments', 'POST', payment(f.students[0].id, '100'))).status).toBe(500);
        }
        finally {
            spy.mockRestore();
        }
        expect(await db.financeOperation.count()).toBe(0);
        expect(await db.financeRequest.count()).toBe(0);
        const p = await ok(f.b, '/payments', payment(f.students[0].id, '100'));
        await expect(db.financeOperation.update({ where: { id: p.id }, data: { amount: '999' } })).rejects.toThrow();
        await expect(db.financeOperation.delete({ where: { id: p.id } })).rejects.toThrow();
        await expect(db.financePolicy.create({ data: { schoolId: 'school', dueDay: 1 } })).rejects.toThrow();
    });
    it('creates only an accountant, stores no plaintext secret, and revokes sessions on blocking', async () => {
        const f = fixture, body = command({ login: 'Synthetic_New_Accountant', name: 'Synthetic new accountant', password: syntheticPassword });
        const u = await ok(f.a, '/users', body);
        expect(u.role).toBe('ACCOUNTANT');
        expect(u.login).toBe('synthetic_new_accountant');
        const row = await fixtures.user.findUnique({ where: { id: u.id } });
        expect(row.passwordHash).toMatch(/^\$argon2id\$/);
        expect(JSON.stringify(await db.auditEvent.findMany({ select: { before: true, after: true, reason: true } }))).not.toContain(syntheticPassword);
        expect(JSON.stringify(await db.financeRequest.findMany())).not.toContain(syntheticPassword);
        const a = await agent(u.id);
        await ok(f.a, '/users/' + u.id + '/state', command({ active: false, version: 0 }));
        expect((await a.send('/finance/catalog')).status).toBe(401);
        expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
        expect((await f.b.send('/finance/users', 'POST', { ...body, key: randomUUID(), login: 'forbidden_account' })).status).toBe(403);
    });
    it('serializes identical submissions and competing full-debt allocations without duplicates or negative balances', async () => {
        const { f, invoice } = await issued(false), body = payment(f.students[0].id, '2000000', invoice.id);
        const same = await Promise.all([f.b.send('/finance/payments', 'POST', body), f.b.send('/finance/payments', 'POST', body)]);
        expect(same.map(r => r.status)).toEqual([201, 201]);
        expect(same[0].data.id).toBe(same[1].data.id);
        const competing = await f.a.send('/finance/payments', 'POST', payment(f.students[0].id, '2000000', invoice.id));
        expect(competing.status).toBe(400);
        expect(await db.financeOperation.count({ where: { kind: 'PAYMENT' } })).toBe(1);
        expect((await ok(f.a, '/accounts/' + f.students[0].id)).balance).toEqual({ debt: '0.00', advance: '0.00' });
    });
    it('rechecks the refundable source when multiple approved refunds compete', async () => {
        const f = fixture, p = await ok(f.b, '/payments', payment(f.students[0].id, '100'));
        const a = await ok(f.a, '/requests', command({ kind: 'REFUND', approveNow: true, data: { sourceId: p.id, amount: '80' } })), b = await ok(f.a, '/requests', command({ kind: 'REFUND', approveNow: true, data: { sourceId: p.id, amount: '80' } }));
        const results = await Promise.all([f.a.send('/finance/approvals/' + a.approval.id + '/execute', 'POST', command({ version: 1, method: 'CASH', reference: 'synthetic-return-one' })), f.b.send('/finance/approvals/' + b.approval.id + '/execute', 'POST', command({ version: 1, method: 'CASH', reference: 'synthetic-return-two' }))]);
        expect(results.map(r => r.status).sort()).toEqual([201, 400]);
        expect(await db.financeOperation.count({ where: { kind: 'REFUND' } })).toBe(1);
        expect((await ok(f.a, '/accounts/' + f.students[0].id)).balance.advance).toBe('20.00');
    });
    it('blocks earlier postings that would alter a later closed snapshot', async () => {
        const f = fixture, previous = new Date(f.today);
        previous.setUTCMonth(previous.getUTCMonth() - 1);
        const prev = stamp(previous).slice(0, 7);
        await ok(f.a, '/periods', command({ month: f.month, version: 0, action: 'CLOSE' }));
        const r = await f.b.send('/finance/payments', 'POST', { ...payment(f.students[0].id, '100'), date: prev + '-01' });
        expect(r.status).toBe(409);
        expect(await db.financeOperation.count()).toBe(0);
    });
    it('cannot reactivate an old contract over a replacement contract for the same service and month', async () => {
        const { f, service, contract } = await billing();
        await ok(f.a, '/contracts/' + contract.id + '/state', command({ status: 'ENDED', version: 0 }));
        await ok(f.b, '/contracts', command({ studentId: f.students[0].id, academicYearId: f.year.id, payerId: f.guardian.id, billMonths: [f.month], serviceIds: [service.id] }));
        expect((await f.a.send('/finance/contracts/' + contract.id + '/state', 'POST', command({ status: 'ACTIVE', version: 1 }))).status).toBe(400);
        expect((await db.financeContract.findUnique({ where: { id: contract.id } })).status).toBe('ENDED');
    });
    it('lets SQL require financial audit even when application audit callbacks are missing', async () => {
        const f = fixture, service = app.get(FinanceService), spy = vi.spyOn(service, 'record').mockResolvedValue(undefined);
        try {
            expect((await f.b.send('/finance/payments', 'POST', payment(f.students[0].id, '100'))).status).not.toBe(201);
        }
        finally {
            spy.mockRestore();
        }
        expect(await db.financeOperation.count()).toBe(0);
        expect(await db.financeRequest.count()).toBe(0);
    });
    it('requires MFA for finance accounts and permits finance-only assistants to reach the same protected login flow', async () => {
        const f = fixture, a = new Agent();
        await a.prepare();
        const login = await a.send('/auth/login', 'POST', { login: f.users.ACCOUNTANT.login, password: syntheticPassword });
        expect(login.status).toBe(201);
        expect(login.data.next).toBe('enroll');
        expect((await a.send('/finance/catalog')).status).toBe(401);
        await ok(f.a, '/permissions/' + f.users.ASSISTANT.id, command({ version: 0, canRead: true, canWrite: false, canExport: false }));
        await fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,employeeNo:'FINANCE_DEPUTY',firstName:'Synthetic',lastName:'Deputy',kind:'STAFF',staffType:'OIBDO',position:'Deputy',startDate:new Date('2020-01-01')}});
        const assistant = new Agent();
        await assistant.prepare();
        const r = await assistant.send('/auth/login', 'POST', { login: f.users.ASSISTANT.login, password: syntheticPassword });
        expect(r.status).toBe(201);
        expect(r.data.next).toBe('enroll');
        expect((await assistant.send('/finance/accounts')).status).toBe(401);
    });
    it('rejects CSRF, parent writes, cross-school identifiers and unsafe amount payloads', async () => {
        const f = fixture;
        expect((await f.b.send('/finance/payments', 'POST', payment(f.students[0].id, '100'), { 'x-csrf-token': '' })).status).toBe(403);
        expect((await f.PARENT.send('/finance/payments', 'POST', payment(f.students[0].id, '100'))).status).toBe(403);
        await migration.query('ALTER TABLE "School" DROP CONSTRAINT "School_singleton"');
        try {
            await fixtures.school.create({ data: { id: 'synthetic-other-school' } });
            const other = await fixtures.student.create({ data: { schoolId: 'synthetic-other-school', lastName: 'Synthetic other', firstName: 'Private finance pupil', status: 'ACTIVE', birthDate: new Date('2012-01-01') } });
            expect((await f.a.send('/finance/accounts/' + other.id)).status).toBe(404);
            expect((await f.b.send('/finance/payments', 'POST', payment(other.id, '100'))).status).toBe(404);
            expect((await ok(f.a, '/accounts?q=Private')).items).toHaveLength(0);
        }
        finally {
            await migration.query('DELETE FROM "Student" WHERE "schoolId"=$1', ['synthetic-other-school']);
            await migration.query('DELETE FROM "StudentCreationReceipt" WHERE "schoolId"=$1', ['synthetic-other-school']);
            await migration.query('DELETE FROM "StudentNumberCounter" WHERE "schoolId"=$1', ['synthetic-other-school']);
            await migration.query('DELETE FROM "School" WHERE "id"=$1', ['synthetic-other-school']);
            await migration.query("ALTER TABLE \"School\" ADD CONSTRAINT \"School_singleton\" CHECK (\"id\"='school')");
        }
        for (const amount of ['1.001', '-1', '1e3', 100])
            expect((await f.b.send('/finance/payments', 'POST', { ...payment(f.students[0].id, '100'), amount })).status).toBe(400);
        expect(await db.financeOperation.count()).toBe(0);
    });
    it('rounds the final invoice line, keeping base minus discount equal to its exact saved total', async () => {
        const { f, invoice } = await issued(true, '0.05');
        expect(invoice.total).toBe('0.05');
        const d = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(d.invoices[0].lines[0]).toMatchObject({ base: '0.05', discount: '0.00', total: '0.05' });
        expect(d.balance.debt).toBe('0.05');
    });
    it('issues a fully discounted zero invoice without inventing debt or overdue reminders', async () => {
        const { f, service, contract } = await billing();
        await ok(f.a, '/discounts', command({ contractId: contract.id, serviceId: service.id, kind: 'PERCENT', value: '100', fromMonth: f.month, toMonth: f.month }));
        const generated = await ok(f.b, '/invoices/generate', command({ contractIds: [contract.id], month: f.month }));
        expect(generated.items[0].total).toBe('0.00');
        await ok(f.b, '/invoices/issue', command({ invoices: generated.items.map((i: any) => ({ id: i.id, version: i.version })) }));
        const d = await ok(f.a, '/accounts/' + f.students[0].id);
        expect(d.balance).toEqual({ debt: '0.00', advance: '0.00' });
        expect(d.invoices[0].overdue).toBe(false);
        expect((await ok(f.a, '/overview?month=' + f.month)).overdueStudents).toBe(0);
    });
    it('corrects a tariff through a new same-month revision, preserving issued invoices and invalidating old drafts', async () => {
        const { f, service, invoice } = await issued(false);
        await fixtures.studentGuardian.create({ data: { cabinetAccess:true, schoolId: 'school', studentId: f.students[1].id, guardianId: f.guardian.id, relationship: 'FATHER', financialAccess: true, notifications:true, validFrom: new Date(Date.now() - 60000), confirmedById: f.users.DIRECTOR.id } });
        const c = await ok(f.b, '/contracts', command({ studentId: f.students[1].id, academicYearId: f.year.id, payerId: f.guardian.id, billMonths: [f.month], serviceIds: [service.id] })), before = await ok(f.b, '/invoices/generate', command({ contractIds: [c.contract.id], month: f.month }));
        const tariff = await ok(f.a, '/tariffs', command({ serviceId: service.id, amount: '3000000', startMonth: f.month }));
        expect(tariff.revision).toBe(2);
        expect((await f.b.send('/finance/invoices/issue', 'POST', command({ invoices: before.items.map((i: any) => ({ id: i.id, version: i.version })) }))).status).toBe(409);
        const after = await ok(f.b, '/invoices/generate', command({ contractIds: [c.contract.id], month: f.month }));
        expect(after.items[0].total).toBe('3000000.00');
        expect((await db.financeInvoice.findUnique({ where: { id: invoice.id } })).total.toFixed(2)).toBe('2000000.00');
        expect(await db.financeTariff.count()).toBe(2);
    });
});

describe('finance desk: cash accounts, expense approval and private payroll',()=>{
 const desk=(a:any,path:string,body?:unknown)=>ok(a,'/desk'+path,body);
 const date=()=>stamp(fixture.today);
 async function wallet(opening='1000000',who=fixture.a){return desk(who,'/wallets',command({name:'Synthetic cash account',kind:'CASH',opening,date:date()}))}
 async function employee(role='TEACHER',type='TEACHER'){const f=fixture;return fixtures.staffProfile.create({data:{schoolId:'school',userId:f.users[role].id,employeeNo:'F_'+role,firstName:'Synthetic',lastName:'Employee',position:type,kind:type==='TEACHER'?'TEACHER':'STAFF',staffType:type,startDate:new Date(f.today.getFullYear(),0,1)}})}
 async function receipt(who=fixture.b) {
  const userId=who===fixture.a ? fixture.users.DIRECTOR.id : fixture.users.ACCOUNTANT.id;
  const file=await fixtures.financeAttachment.create({data:{schoolId:'school',authorId:userId,encrypted:'synthetic unused fixture',name:'receipt.pdf',mime:'application/pdf',bytes:32}});
  return file.id;
 }
 async function expense(w:any,status='PENDING',who=fixture.b){return desk(who,'/expenses',command({category:'Synthetic supplies',recipient:'Synthetic supplier',amount:'100000',walletId:w.id,date:date(),status,...(who===fixture.b&&status==='PENDING'?{attachmentId:await receipt(who)}:{})}))}

 it('allows the accountant to reverse an erroneous payment directly and preserves the original ledger', async()=>{
  const {f,invoice}=await issued(false,'1000'),w=await wallet('0');
  const original=await desk(f.b,'/payments',{...payment(f.students[0].id,'1000',invoice.id,'1000'),walletId:w.id});
  const summaryPath='/students?month='+f.month+'&studentView=SUMMARY&studentId='+f.students[0].id;
  const summary=await desk(f.b,summaryPath);
  expect(summary.items).toMatchObject([{id:f.students[0].id,contractStatus:'ACTIVE',tariff:'1000.00',lastPayment:{amount:'1000.00'}}]);
  expect(summary.items[0]).not.toHaveProperty('invoices');
  expect((await f.TEACHER.send('/finance/desk'+summaryPath)).status).toBe(403);
  const body=command({sourceId:original.id});
  expect((await f.TEACHER.send('/finance/payments/reversal','POST',body)).status).toBe(403);
  expect((await f.b.send('/finance/payments/reversal','POST',{...body,reason:''})).status).toBe(400);
  const reversed=await ok(f.b,'/payments/reversal',body);
  expect(await ok(f.b,'/payments/reversal',body)).toEqual(reversed);
  expect(await db.financeApproval.count()).toBe(0);
  expect(await db.financeOperation.count({where:{sourceId:original.id,kind:'REVERSE'}})).toBe(1);
  expect((await desk(f.b,'/students/'+f.students[0].id+'?month='+f.month)).balance.debt).toBe('1000.00');
  expect((await desk(f.b,summaryPath)).items[0]).toMatchObject({debt:'1000.00',lastPayment:null});
  expect((await desk(f.b,'/list/payments?month='+f.month+'&paymentView=REVERSED')).items).toMatchObject([{id:original.id,status:'REVERSED'}]);
  expect((await desk(f.b,'/overview?month='+f.month)).accountant.todayIncome).toBe('0.00');
 });
 it('requires expense documents and lets the accountant record only documented low-value payments directly',async()=>{
  const f=fixture,w=await wallet('9000000');
  const values={category:'Supplies',recipient:'Synthetic',amount:'5000000',walletId:w.id,date:date(),status:'PENDING'};
  expect((await f.b.send('/finance/desk/expenses','POST',command(values))).status).toBe(400);
  const attachmentId=await receipt(),low=await desk(f.b,'/expenses',command({...values,attachmentId})),
    high=await desk(f.b,'/expenses',command({...values,attachmentId,amount:'5000000.01'}));
  const pay=command({version:0,action:'PAY',date:date(),reference:'Synthetic documented payout',walletId:w.id});
  expect((await f.b.send('/finance/desk/expenses/'+high.id+'/decision','POST',pay)).status).toBe(409);
  expect((await desk(f.b,'/expenses/'+low.id+'/decision',pay)).status).toBe('PAID');
  expect(await db.financeCashEntry.count()).toBe(1);
 });
 it('routes cashier requests to the accountant and checks wallet ownership',async()=>{
  const f=fixture,w=await wallet('0'),other=await wallet();
  await employee('ASSISTANT','CASHIER');
  await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:w.id}));
  await desk(f.ASSISTANT,'/cashier/shifts/open',command({walletId:w.id}));
  const difference=command({kind:'CASH_DIFFERENCE',walletId:w.id,difference:'-10'});
  expect((await f.ASSISTANT.send('/finance/desk/cashier-reviews','POST',{...difference,walletId:other.id})).status).toBe(404);
  const request=await desk(f.ASSISTANT,'/cashier-reviews',difference);
  expect((await f.TEACHER.send('/finance/desk/cashier-reviews')).status).toBe(403);
  expect((await desk(f.b,'/cashier-reviews'))[0]).toMatchObject({id:request.id,difference:'-10.00',status:'PENDING'});
  const decision=command({action:'APPROVE'});
  expect((await f.ASSISTANT.send('/finance/desk/cashier-reviews/'+request.id+'/resolve','POST',decision)).status).toBe(403);
  expect((await desk(f.b,'/cashier-reviews/'+request.id+'/resolve',decision)).status).toBe('APPROVED');
  expect(await db.financeCashEntry.count()).toBe(0);
  const original=await desk(f.ASSISTANT,'/payments',{...payment(f.students[0].id,'100'),walletId:w.id});
  const cancel=await desk(f.ASSISTANT,'/cashier-reviews',command({kind:'PAYMENT_REVERSAL',walletId:w.id,sourceId:original.id}));
  expect((await desk(f.b,'/cashier-reviews/'+cancel.id+'/resolve',command({action:'APPROVE'}))).status).toBe('APPROVED');
  expect(await db.financeOperation.count({where:{kind:'REVERSE',sourceId:original.id}})).toBe(1);
  expect((await desk(f.b,'/list/payments?month='+f.month+'&paymentView=REVERSED')).items[0].id).toBe(original.id);
 });

 it('stores a payment plan using current outstanding debt and exact idempotency', async()=>{
  const f=fixture,p=f.students[0],old=new Date(f.today);
  old.setUTCDate(old.getUTCDate()-45);
  await ok(f.a,'/requests',command({kind:'OPENING',approveNow:true,data:{studentId:p.id,debt:'600',advance:'0',date:stamp(old)}}));
  const day=stamp(f.today);
  const plan=command({studentId:p.id,installments:[{due:day,amount:'600.00'}]});
  expect((await f.PARENT.send('/finance/desk/payment-plans','POST',plan)).status).toBe(403);
  expect((await f.b.send('/finance/desk/payment-plans','POST',{...plan,key:randomUUID(),installments:[{due:day,amount:'601'}]})).status).toBe(409);
  const created=await desk(f.b,'/payment-plans',plan);
  expect(await desk(f.b,'/payment-plans',plan)).toEqual(created);
  expect((await desk(f.b,'/payment-plans/'+p.id)).plan).toMatchObject({total:'600.00',installments:[{due:day,amount:'600.00'}]});
  expect(await fixtures.auditEvent.count({where:{entityId:created.id,action:'FINANCE_DESK_PAYMENT_PLAN_SAVED'}})).toBe(1);
 });
 it('opens accountant finance reads with the existing session and rejects card numbers in new payments',async()=>{
  const f=fixture,p=f.students[0];
  const response=await fetch(base+'/api/finance/desk/overview?month='+f.month,{headers:{cookie:[...f.b.cookies].map(([k,v]:any)=>k+'='+v).join('; ')}});
  expect(response.status).toBe(200);
  const result=await response.json();
  expect(result.accountant.todayPayments).toBe(0);
  const denied=await f.b.send('/finance/payments','POST',{...payment(p.id,'100'),note:'Synthetic card 4111 1111 1111 1111'});
  expect(denied.data.code).toBe('FINANCE_CARD_NUMBER');
  expect(await db.financeOperation.count()).toBe(0);
 });
 it('keeps posted cash separate from pending expenses and records exactly one real outflow',async()=>{
  const f=fixture,w=await wallet(),x=await expense(w);let o=await desk(f.a,'/overview?month='+f.month);expect(o.balance).toBe('1000000.00');expect(o.expense).toBe('0.00');
  expect((await f.a.send('/dashboard/widgets?section=finance')).data.approvals).toBe(1);
  expect((await f.b.send('/finance/desk/expenses/'+x.id+'/decision','POST',command({version:0,action:'APPROVE'}))).status).toBe(403);
  await desk(f.a,'/expenses/'+x.id+'/decision',command({version:0,action:'APPROVE'}));o=await desk(f.a,'/overview?month='+f.month);expect(o.balance).toBe('1000000.00');
  const pay=command({version:1,action:'PAY',date:date(),reference:'Synthetic payout reference',walletId:w.id});const paid=await desk(f.b,'/expenses/'+x.id+'/decision',pay);expect(paid.status).toBe('PAID');expect(await desk(f.b,'/expenses/'+x.id+'/decision',pay)).toEqual(paid);
  expect((await f.b.send('/finance/desk/expenses/'+x.id+'/decision','POST',command({version:1,action:'PAY',date:date(),reference:'Must not pay twice',walletId:w.id}))).status).toBe(409);
  o=await desk(f.a,'/overview?month='+f.month);expect(o.balance).toBe('900000.00');expect(o.expense).toBe('100000.00');expect(await db.financeCashEntry.count()).toBe(1);
  const home=await f.a.send('/dashboard/widgets?section=finance');expect(home.status,JSON.stringify(home.data)).toBe(200);expect(home.data.expenses).toEqual([{category:'Synthetic supplies',amount:'100000.00'}]);expect(home.data.trend.at(-1)).toMatchObject({expense:'100000.00',payroll:'0.00'});expect(JSON.stringify(home.data)).not.toContain('Synthetic supplier');
 });
 it('allows active employees to submit only their own expense requests without finance or payroll data',async()=>{
  const f=fixture;await employee();const w=await wallet(),own=await expense(w,'DRAFT',f.TEACHER),other=await expense(w);
  expect((await desk(f.TEACHER,'/access')).access.mode).toBe('REQUESTOR');expect((await desk(f.TEACHER,'/access')).journalAllowed).toBe(true);const rows=await desk(f.TEACHER,'/list/expenses?month='+f.month);expect(rows.items.map((r:any)=>r.id)).toEqual([own.id]);expect(rows.budgets).toBeUndefined();
  expect((await f.TEACHER.send('/finance/desk/expenses/'+other.id)).status).toBe(404);
  for(const path of ['/overview?month='+f.month,'/list/payroll?month='+f.month,'/list/approvals?month='+f.month,'/export/payroll?month='+f.month])expect((await f.TEACHER.send('/finance/desk'+path)).status).toBe(403);
  await desk(f.TEACHER,'/expenses/'+own.id+'/decision',command({version:0,action:'SUBMIT'}));expect((await f.TEACHER.send('/finance/desk/expenses/'+own.id+'/decision','POST',command({version:1,action:'APPROVE'}))).status).toBe(403);
  const meta=await desk(f.TEACHER,'/access');expect(meta.wallets.every((x:any)=>x.balance===undefined)).toBe(true);
 });
 it('enforces assigned cashier wallets even when broad legacy permission exists',async()=>{
  const f=fixture;await employee('ASSISTANT','CASHIER');const one=await wallet('0'),two=await wallet('0');await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:one.id}));
  await fixtures.financePermission.create({data:{schoolId:'school',userId:f.users.ASSISTANT.id,canRead:true,canWrite:true,canExport:true}});
  await desk(f.ASSISTANT,'/cashier/shifts/open',command({walletId:one.id}));
  const paid=await desk(f.ASSISTANT,'/payments',{...payment(f.students[0].id,'500'),walletId:one.id});expect(paid.status).toBe('CONFIRMED');
  expect((await f.ASSISTANT.send('/finance/desk/payments','POST',{...payment(f.students[0].id,'500'),walletId:two.id})).status).toBe(404);
  const privatePayment=await desk(f.a,'/payments',{...payment(f.students[1].id,'700'),walletId:two.id});expect((await f.ASSISTANT.send('/finance/desk/payments/'+privatePayment.id)).status).toBe(404);expect((await f.ASSISTANT.send('/finance/desk/receipts/'+privatePayment.id)).status).toBe(404);
  expect((await desk(f.ASSISTANT,'/list/payments?month='+f.month)).items.map((r:any)=>r.id)).toEqual([paid.id]);
  for(const path of ['/finance/catalog','/finance/payments','/finance/desk/list/payroll?month='+f.month])expect((await f.ASSISTANT.send(path)).status).toBe(403);
  expect((await f.ASSISTANT.send('/finance/payments','POST',payment(f.students[0].id,'100'))).status).toBe(403);
  expect((await desk(f.ASSISTANT,'/access')).wallets.map((x:any)=>x.id)).toEqual([one.id]);const grant=await db.financeWalletGrant.findFirst({where:{walletId:one.id,userId:f.users.ASSISTANT.id}});await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:one.id,version:grant.version,active:false}));expect((await f.ASSISTANT.send('/finance/desk/receipts/'+paid.id)).status).toBe(404);expect((await desk(f.ASSISTANT,'/access')).wallets).toEqual([]);
 });
 it('posts immutable cashier orders only in the assigned shift, with separate handover acceptance',async()=>{
  const f=fixture,w=await wallet('0'),other=await wallet('0');
  await employee('ASSISTANT','CASHIER');
  await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:w.id}));
  const post=command({walletId:w.id,kind:'OTHER',amount:'10000',party:'Synthetic contributor'});
  expect((await f.ASSISTANT.send('/finance/desk/cashier/orders','POST',post)).status).toBe(409);
  expect((await f.ASSISTANT.send('/finance/desk/cashier/shifts/open','POST',command({walletId:other.id}))).status).toBe(404);
  const opened=await desk(f.ASSISTANT,'/cashier/shifts/open',command({walletId:w.id}));
  const income=await desk(f.ASSISTANT,'/cashier/orders',post);
  expect(await desk(f.ASSISTANT,'/cashier/orders',post)).toEqual(income);
  const transfer=await desk(f.ASSISTANT,'/cashier/orders',command({walletId:w.id,kind:'HANDOVER',amount:'5000',denominations:[{note:5000,count:1}]}));
  expect(transfer.status).toBe('PENDING');
  expect(await db.financeCashEntry.count()).toBe(1);
  const decision=command({result:'ACCEPT',counterpartWalletId:other.id});
  expect((await f.ASSISTANT.send('/finance/desk/cashier/orders/'+transfer.id+'/resolve','POST',decision)).status).toBe(403);
  await desk(f.b,'/cashier/orders/'+transfer.id+'/resolve',decision);
  expect(await db.financeCashEntry.count()).toBe(3);
  const state=await desk(f.ASSISTANT,'/cashier?view=BOOK');
  expect(state).toMatchObject({walletId:w.id,balance:'5000.00',income:'10000.00',outflow:'5000.00',
    movements:[{kind:'TRANSFER'},{kind:'CASHIER_OTHER'}]});
  const report=await f.ASSISTANT.send('/finance/desk/cashier/statement?walletId='+w.id);
  expect(report.status).toBe(200);
  expect(report.data.subarray(0,5).toString()).toBe('%PDF-');
  expect((await f.PARENT.send('/finance/desk/cashier/orders/'+income.id+'/document')).status).toBe(403);
  expect((await f.ASSISTANT.send('/finance/desk/cashier/statement?walletId='+other.id)).status).toBe(404);
  expect(await desk(f.ASSISTANT,'/cashier/shifts/close',command({walletId:w.id,denominations:[{note:5000,count:1}]})))
   .toEqual({id:opened.id,difference:'0.00'});
  expect((await f.ASSISTANT.send('/finance/desk/cashier/orders','POST',{...post,key:randomUUID()})).status).toBe(409);
 });
 it('posts cashier advances only after the recipient acknowledges and balances the documented return',async()=>{
  const f=fixture,w=await wallet('100000');
  await employee('ASSISTANT','CASHIER');
  await employee();
  await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:w.id}));
  await desk(f.ASSISTANT,'/cashier/shifts/open',command({walletId:w.id}));
  const data=command({kind:'ADVANCE',walletId:w.id,cashierId:f.users.ASSISTANT.id,recipientId:f.users.TEACHER.id,amount:'10000'});
  const advance=await desk(f.b,'/cashier/payouts/assign',data);
  expect(advance.status).toBe('READY');
  expect(await desk(f.b,'/cashier/payouts/assign',data)).toEqual(advance);
  const pay='/finance/desk/cashier/payouts/'+advance.id+'/pay';
  expect((await f.ASSISTANT.send(pay,'POST',command())).status).toBe(409);
  expect((await f.PARENT.send('/cash-receipts/'+advance.id+'/acknowledge','POST',{})).status).toBe(404);
  expect((await f.TEACHER.send('/cash-receipts/'+advance.id+'/acknowledge','POST',{})).data.status).toBe('CONFIRMED');
  const recorded=command();
  expect((await f.ASSISTANT.send(pay,'POST',recorded)).data.status).toBe('PAID');
  expect((await f.ASSISTANT.send(pay,'POST',recorded)).data.status).toBe('PAID');
  const bill=await fixtures.financeAttachment.create({data:{schoolId:'school',authorId:f.users.ASSISTANT.id,
    encrypted:'synthetic unused',name:'proof.pdf',mime:'application/pdf',bytes:32}});
  const closed=await desk(f.ASSISTANT,'/cashier/payouts/'+advance.id+'/settle',command({spent:'8000',attachmentId:bill.id}));
  expect(closed).toMatchObject({status:'SETTLED',spent:'8000.00'});
  expect((await desk(f.ASSISTANT,'/cashier')).balance).toBe('92000.00');
  expect(await db.financeCashEntry.count({where:{sourceId:advance.id}})).toBe(2);
 });
 it('requires a confirmed cash refund recipient and posts approved refund only once', async()=>{
  const f=fixture,w=await wallet('0'), student=f.students[0], recipient=f.users.PARENT.id;
  await employee('ASSISTANT','CASHIER');
  await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:w.id}));
  await desk(f.ASSISTANT,'/cashier/shifts/open',command({walletId:w.id}));
  const original=await desk(f.ASSISTANT,'/payments',{...payment(student.id,'1000'),walletId:w.id});
  const requested=await ok(f.b,'/requests',command({kind:'REFUND',data:{sourceId:original.id,amount:'500'}}));
  const approval=requested.approval;
  await ok(f.a,'/approvals/'+approval.id+'/decision',command({version:0,action:'APPROVE'}));
  const assigned=await desk(f.b,'/cashier/payouts/assign',command({kind:'REFUND',sourceId:approval.id,recipientId:recipient,
    cashierId:f.users.ASSISTANT.id,walletId:w.id}));
  const blocked=await f.b.send('/finance/approvals/'+approval.id+'/execute','POST',command({version:1,method:'CASH',reference:'Synthetic approved refund'}));
  expect(blocked.data.code).toBe('FINANCE_APPROVAL');
  expect((await f.PARENT.send('/cash-receipts/'+assigned.id+'/acknowledge','POST',{})).data.status).toBe('CONFIRMED');
  const body=command();
  const paid=await desk(f.ASSISTANT,'/cashier/payouts/'+assigned.id+'/pay',body);
  expect(paid.status).toBe('PAID');
  expect(await desk(f.ASSISTANT,'/cashier/payouts/'+assigned.id+'/pay',body)).toEqual(paid);
  expect(await db.financeOperation.count({where:{kind:'REFUND',sourceId:original.id}})).toBe(1);
  expect((await desk(f.ASSISTANT,'/cashier')).balance).toBe('500.00');
 });
 it('subtracts completed cashier salary payments from the accountant’s remaining payroll',async()=>{
  const f=fixture,w=await wallet('100000');
  const teacher=await employee();
  const cashier=await employee('ASSISTANT','CASHIER');
  for(const [staffId,base] of [[teacher.id,'10000'],[cashier.id,'20000']])
    await desk(f.b,'/salaries',command({staffId,month:f.month,base,version:0}));
  const payroll=await desk(f.b,'/payroll/calculate',command({month:f.month,adviceIds:[],version:0}));
  const decision='/payroll/'+payroll.id+'/decision';
  await desk(f.b,decision,command({version:0,action:'SUBMIT'}));
  await desk(f.a,decision,command({version:1,action:'APPROVE'}));
  await desk(f.a,'/grants',command({userId:f.users.ASSISTANT.id,walletId:w.id}));
  await desk(f.ASSISTANT,'/cashier/shifts/open',command({walletId:w.id}));
  const assignment=await desk(f.b,'/cashier/payouts/assign',command({kind:'SALARY',sourceId:payroll.id,walletId:w.id,
    cashierId:f.users.ASSISTANT.id,recipientId:f.users.TEACHER.id}));
  expect(assignment.amount).toBe('10000.00');
  const finish=command({version:2,action:'PAY',walletId:w.id,date:date(),reference:'Synthetic payroll remainder'});
  expect((await f.b.send('/finance/desk'+decision,'POST',finish)).status).toBe(409);
  await f.TEACHER.send('/cash-receipts/'+assignment.id+'/acknowledge','POST',{});
  await desk(f.ASSISTANT,'/cashier/payouts/'+assignment.id+'/pay',command());
  await desk(f.b,decision,finish);
  expect(await db.financePayroll.findUnique({where:{id:payroll.id}})).toMatchObject({status:'PAID'});
  const entries=await db.financeCashEntry.findMany({orderBy:{kind:'asc'}});
  expect(entries.map(row=>[row.kind,row.amount.toFixed(2)])).toEqual([['CASHIER_SALARY','-10000.00'],['PAYROLL','-20000.00']]);
 });
 it('counts internal transfers without inflating income or expenditure and rejects unavailable funds',async()=>{
  const f=fixture,one=await wallet(),two=await wallet('0');const transfer=command({fromId:one.id,toId:two.id,amount:'250000',date:date()});await desk(f.b,'/transfers',transfer);await desk(f.b,'/transfers',transfer);const o=await desk(f.a,'/overview?month='+f.month);expect(o.balance).toBe('1000000.00');expect(o.income).toBe('0.00');expect(o.expense).toBe('0.00');expect(o.transfers).toBe('0.00');
  expect((await f.b.send('/finance/desk/transfers','POST',command({fromId:one.id,toId:two.id,amount:'900000',date:date()}))).status).toBe(409);expect(await db.financeCashEntry.count()).toBe(2);
 });
 it('preserves student debt, allocation, advance and originating wallet through a refund',async()=>{
  const {f,invoice}=await issued(false,'1000'),w=await wallet('0');const p=await desk(f.b,'/payments',{...payment(f.students[0].id,'1200',invoice.id,'1000'),walletId:w.id});const detail=await desk(f.a,'/students/'+f.students[0].id+'?month='+f.month);expect(detail.balance).toEqual({debt:'0.00',advance:'200.00'});expect(detail.totals).toEqual({charged:'1000.00',paid:'1000.00'});
  const requested=await ok(f.a,'/requests',command({kind:'REFUND',approveNow:true,data:{sourceId:p.id,amount:'200'}}));
  const approval=await db.financeApproval.findUnique({where:{id:requested.approval.id}});await ok(f.b,'/approvals/'+approval.id+'/execute',command({version:approval.version,method:'CASH',reference:'Synthetic returned cash'}));
  expect((await desk(f.a,'/overview?month='+f.month)).balance).toBe('1000.00');const refund=await db.financeOperation.findFirst({where:{kind:'REFUND'}});expect(refund.walletId).toBe(w.id);
 });
 it('calculates private payroll, locks approval, posts once and reopens closure without a second payout',async()=>{
  const f=fixture,p=await employee(),w=await wallet();await desk(f.b,'/salaries',command({staffId:p.id,month:f.month,base:'500000',extra:'20000',deduction:'10000',version:0}));const run=await desk(f.b,'/payroll/calculate',command({month:f.month,adviceIds:[],version:0}));let list=await desk(f.a,'/list/payroll?month='+f.month);expect(list.items[0].total).toBe('510000.00');expect(list.items[0].rows[0].bonus).toBe('0.00');
  await desk(f.b,'/payroll/'+run.id+'/decision',command({version:0,action:'SUBMIT'}));expect((await desk(f.a,'/list/approvals?month='+f.month+'&category=PAYROLL')).items.every((x:any)=>x.kind==='PAYROLL')).toBe(true);expect((await desk(f.a,'/list/approvals?month='+f.month+'&category=EXPENSE')).items).toEqual([]);expect((await f.b.send('/finance/desk/payroll/'+run.id+'/decision','POST',command({version:1,action:'APPROVE'}))).status).toBe(403);
  await desk(f.a,'/payroll/'+run.id+'/decision',command({version:1,action:'APPROVE'}));expect((await f.b.send('/finance/desk/salaries','POST',command({staffId:p.id,month:f.month,base:'1',extra:'0',deduction:'0',version:0}))).status).toBe(409);
  const approved=await f.a.send('/dashboard/widgets?section=finance');expect(approved.status).toBe(200);expect(approved.data.payroll).toEqual({status:'APPROVED',total:'510000.00',paid:'0.00',due:'510000.00'});
  const pay=command({version:2,action:'PAY',walletId:w.id,date:date(),reference:'Synthetic payroll transfer'});await desk(f.b,'/payroll/'+run.id+'/decision',pay);await desk(f.b,'/payroll/'+run.id+'/decision',pay);
  await desk(f.a,'/payroll/'+run.id+'/decision',command({version:3,action:'CLOSE'}));await desk(f.a,'/payroll/'+run.id+'/decision',command({version:4,action:'REOPEN'}));expect((await desk(f.a,'/overview?month='+f.month)).balance).toBe('490000.00');expect(await db.financeCashEntry.count({where:{kind:'PAYROLL'}})).toBe(1);expect((await desk(f.a,'/list/payroll?month='+f.month)).items[0].status).toBe('PAID');
  const home=await f.a.send('/dashboard/widgets?section=finance');expect(home.status).toBe(200);expect(home.data.payroll).toEqual({status:'PAID',total:'510000.00',paid:'510000.00',due:'0.00'});expect(home.data.trend.at(-1)).toMatchObject({payroll:'510000.00',expense:'0.00'});expect(home.data.payroll).not.toHaveProperty('rows');
 });
 it('requires accepted current KPI advice and rejects fabricated bonus references',async()=>{
  const f=fixture,p=await employee();await desk(f.b,'/salaries',command({staffId:p.id,month:f.month,base:'100',version:0}));expect((await f.b.send('/finance/desk/payroll/calculate','POST',command({month:f.month,version:0,adviceIds:[randomUUID()]}))).status).toBe(400);expect(await db.financePayroll.count()).toBe(0);
 });
 it('checks CSRF, unknown fields, closed months, unauthenticated requests and foreign identifiers',async()=>{
  const f=fixture,anonymous=new Agent();await anonymous.prepare();expect((await anonymous.send('/finance/desk/access')).status).toBe(401);expect((await f.PARENT.send('/finance/desk/access')).status).toBe(403);
  expect((await f.a.send('/finance/desk/wallets','POST',command({name:'Synthetic',kind:'CASH',opening:'0',date:date()}),{'x-csrf-token':''})).status).toBe(403);
  const w=await wallet();expect((await f.b.send('/finance/desk/expenses','POST',command({category:'Supplies',recipient:'Synthetic',amount:'100',walletId:w.id,date:date(),status:'PENDING',approvedById:f.users.DIRECTOR.id}))).status).toBe(400);
  expect((await f.b.send('/finance/desk/expenses','POST',command({category:'Supplies',recipient:'Synthetic',amount:'100',walletId:randomUUID(),date:date(),status:'PENDING'}))).status).toBe(404);
  await ok(f.a,'/periods',command({month:f.month,action:'CLOSE',version:0}));expect((await f.b.send('/finance/desk/salaries','POST',command({staffId:randomUUID(),month:f.month,base:'100',version:0}))).status).toBe(409);
 });
 it('exports the filtered full result and never turns cell text into executable formulas',async()=>{
  const f=fixture,w=await wallet();await desk(f.b,'/expenses',command({category:'Supplies',recipient:'=Synthetic text',amount:'100',walletId:w.id,date:date(),status:'PENDING',attachmentId:await receipt()}));await expense(w,'DRAFT');const result=await f.a.send('/finance/desk/export/expenses?'+new URLSearchParams({month:f.month,status:'PENDING',format:'XLSX'}));expect(result.status).toBe(200);const {readXlsx,sheetCells}=await import('./fixtures/read-xlsx');const parts=await readXlsx(result.data);const rows=sheetCells(parts['xl/worksheets/sheet1.xml']);expect(rows).toHaveLength(2);expect(rows[1].map(x=>x.value).join(' ')).toContain('=Synthetic text');expect(parts['xl/worksheets/sheet1.xml']).not.toContain('<f>');
 });
 it('requires fresh payroll snapshots and complete staff rates before submission',async()=>{
  const f=fixture,p=await employee();await desk(f.b,'/salaries',command({staffId:p.id,month:f.month,base:'100',version:0}));const run=await desk(f.b,'/payroll/calculate',command({month:f.month,version:0}));
  await desk(f.b,'/salaries',command({staffId:p.id,month:f.month,base:'200',version:0}));expect((await f.b.send('/finance/desk/payroll/'+run.id+'/decision','POST',command({version:0,action:'SUBMIT'}))).status).toBe(409);
  await employee('ASSISTANT','CASHIER');expect((await f.b.send('/finance/desk/payroll/calculate','POST',command({month:f.month,version:0}))).status).toBe(400);expect((await db.financePayroll.findUnique({where:{id:run.id}})).status).toBe('DRAFT');
 });
 it('serializes competing real payouts and rolls all changes back if required audit is missing',async()=>{
  const f=fixture,w=await wallet('150000'),x=await expense(w),y=await expense(w);for(const row of [x,y])await desk(f.a,'/expenses/'+row.id+'/decision',command({version:0,action:'APPROVE'}));
  const results=await Promise.all([x,y].map(row=>f.b.send('/finance/desk/expenses/'+row.id+'/decision','POST',command({version:1,action:'PAY',date:date(),walletId:w.id,reference:'Synthetic competing payout'}))));expect(results.map(x=>x.status).sort()).toEqual([201,409]);expect(await db.financeCashEntry.count()).toBe(1);
  const {FinanceDesk}=require('../apps/api/dist/finance-desk'),service=app.get(FinanceDesk),spy=vi.spyOn(service,'record').mockResolvedValue(undefined);try{expect((await f.a.send('/finance/desk/wallets','POST',command({name:'Synthetic audit rollback',kind:'CASH',opening:'0',date:date()}))).status).not.toBe(201)}finally{spy.mockRestore()}expect(await db.financeWallet.count()).toBe(1);
 });
 it('prepares reminders without sending and rechecks debt, guardian access and idempotency',async()=>{
  const {f,invoice}=await issued(false,'100');const due=new Date(f.today.getTime()-86400000);await fixtures.financeInvoice.update({where:{id:invoice.id},data:{dueDate:due}});
  const preview=await desk(f.a,'/reminders?month='+f.month);expect(preview.messages).toHaveLength(1);expect(await db.communication.count()).toBe(0);
  const send=command({month:f.month,studentIds:preview.studentIds,fingerprint:preview.fingerprint});expect((await desk(f.a,'/reminders/send',send)).sent).toBe(1);await desk(f.a,'/reminders/send',send);expect(await db.communication.count()).toBe(1);
  const recipient=await db.communicationRecipient.findFirst();const list=await f.PARENT.send('/community/inbox');expect(list.status).toBe(200);expect(JSON.stringify(list.data)).toContain('To‘lov bo‘yicha eslatma');
  await fixtures.studentGuardian.update({where:{id:f.link.id},data:{validTo:new Date()}});expect((await f.a.send('/finance/desk/reminders/send','POST',command({month:f.month,studentIds:preview.studentIds,fingerprint:preview.fingerprint}))).status).toBe(409);
  const revoked=await f.PARENT.send('/community/inbox');expect(JSON.stringify(revoked.data)).not.toContain('To‘lov bo‘yicha eslatma');expect((await f.PARENT.send('/community/inbox/'+recipient.id+'/read','POST',{})).status).not.toBe(201);
 });
 it('scopes grade tariffs and expiry without changing already issued totals',async()=>{
  const {f,service,contract,invoice}=await issued(false,'100');await ok(f.a,'/tariffs',command({serviceId:service.id,amount:'50',startMonth:f.month,endMonth:f.month,grades:[1,2,3,4]}));
  const detail=await desk(f.a,'/students/'+f.students[0].id+'?month='+f.month);expect(detail.totals.charged).toBe('100.00');
  const list=await desk(f.a,'/list/tariffs?month='+f.month+'&classId='+f.schoolClass.id);expect(list.items.some((x:any)=>x.amount==='50.00')).toBe(false);
  const statement=await f.a.send('/finance/desk/statements/'+f.students[0].id);expect(statement.status).toBe(200);expect(Buffer.from(statement.data).subarray(0,4).toString()).toBe('%PDF');expect((await f.PARENT.send('/finance/desk/statements/'+f.students[0].id)).status).toBe(403);
 });
 it('sorts the full filtered result before pagination and keeps budgets independent of search',async()=>{
  const f=fixture,w=await wallet();await desk(f.a,'/budgets',command({month:f.month,category:'Synthetic supplies',amount:'200000',version:0}));const x=await expense(w);await desk(f.a,'/expenses/'+x.id+'/decision',command({version:0,action:'APPROVE'}));await desk(f.b,'/expenses/'+x.id+'/decision',command({version:1,action:'PAY',walletId:w.id,date:date(),reference:'Synthetic budget expense'}));
  const q=await desk(f.a,'/list/expenses?'+new URLSearchParams({month:f.month,q:'Missing result',sort:'AMOUNT_DESC'}));expect(q.items).toEqual([]);expect(q.budgetSpent).toBe('100000.00');expect(q.budgets[0].amount).toBe('200000.00');
  await desk(f.a,'/payments',{...payment(f.students[0].id,'10'),walletId:w.id});await desk(f.a,'/payments',{...payment(f.students[1].id,'20'),walletId:w.id});const sorted=await desk(f.a,'/list/payments?month='+f.month+'&sort=AMOUNT_DESC');expect(sorted.items.map((x:any)=>x.amount)).toEqual(['20.00','10.00']);
 });

 it('sanitizes private documents and enforces attachment ownership, lifetime and file type',async()=>{
  const f=fixture;await employee();const w=await wallet();
  async function upload(a:any,bytes:Buffer,filename:string){const form=new FormData();form.append('file',new Blob([new Uint8Array(bytes)]),filename);const r=await domainFixtureFetch(fixtures,base+'/api/finance/desk/attachments',{method:'POST',headers:{cookie:[...a.cookies].map(([k,v]:any)=>k+'='+v).join('; '),origin:process.env.APP_ORIGIN!,'x-csrf-token':a.csrf},body:form});return{status:r.status,data:await r.json()}}
  const sharp=require('sharp'),png=await sharp({create:{width:8,height:8,channels:3,background:'#ffffff'}}).png().toBuffer();const file=await upload(f.TEACHER,png,'synthetic.png');expect(file.status).toBe(201);
  const saved=await desk(f.TEACHER,'/expenses',command({category:'Supplies',recipient:'Synthetic',amount:'100',walletId:w.id,date:date(),status:'DRAFT',attachmentId:file.data.id}));expect((await f.b.send('/finance/desk/attachments/'+file.data.id)).status).toBe(200);expect((await f.PARENT.send('/finance/desk/attachments/'+file.data.id)).status).toBe(403);
  expect((await f.b.send('/finance/desk/expenses','POST',command({category:'Supplies',recipient:'Synthetic',amount:'100',walletId:w.id,date:date(),status:'DRAFT',attachmentId:file.data.id}))).status).toBe(404);
  await fixtures.financeAttachment.update({where:{id:file.data.id},data:{createdAt:new Date(Date.now()-172800000)}});await desk(f.TEACHER,'/expenses',command({id:saved.id,version:0,category:'Supplies',recipient:'Synthetic updated',amount:'100',walletId:w.id,date:date(),status:'DRAFT',attachmentId:file.data.id}));
  expect((await upload(f.TEACHER,Buffer.from('<script>unsafe()</script>'),'synthetic.png')).status).toBe(400);expect((await upload(f.PARENT,png,'synthetic.png')).status).toBe(403);expect(await db.financeAttachment.count()).toBe(1);
 });

 it('uses accepted current KPI amounts exactly once and invalidates a reopened KPI revision',async()=>{
  const f=fixture,p=await employee();await desk(f.b,'/salaries',command({staffId:p.id,month:f.month,base:'100',extra:'10',deduction:'5',version:0}));
  const term=await fixtures.term.create({data:{schoolId:'school',academicYearId:f.year.id,name:'Synthetic term',order:1,startDate:f.year.startDate,endDate:f.year.endDate,status:'OPEN'}});
  const template=await fixtures.kpiTemplateVersion.create({data:{schoolId:'school',templateKey:'SYNTHETIC',revision:1,effectiveTermId:term.id,spec:{},status:'APPROVED',createdById:f.users.DIRECTOR.id}});
  const cycle=await fixtures.kpiCycle.create({data:{schoolId:'school',requestKey:randomUUID(),termId:term.id,templateVersionId:template.id,title:'Synthetic closed KPI',stage:'CLOSED',deadline:f.today,approverIds:[f.users.DIRECTOR.id],createdById:f.users.DIRECTOR.id}});
  const advice=await fixtures.kpiPayrollAdvice.create({data:{schoolId:'school',cycleId:cycle.id,revision:0,requestKey:randomUUID(),items:[{staffId:p.id,amount:'7.50'}],status:'ACCEPTED',reason:'Synthetic accepted advice',createdById:f.users.DIRECTOR.id,decidedById:f.users.ACCOUNTANT.id}});
  const run=await desk(f.b,'/payroll/calculate',command({month:f.month,version:0,adviceIds:[advice.id]}));const stored=await db.financePayroll.findUnique({where:{id:run.id}});expect(stored.total.toFixed(2)).toBe('112.50');expect(stored.rows.find((x:any)=>x.staffId===p.id).bonus).toBe('7.50');
  const previous=new Date(f.today);previous.setUTCMonth(previous.getUTCMonth()-1);const prev=stamp(previous).slice(0,7);await desk(f.b,'/salaries',command({staffId:p.id,month:prev,base:'100',version:0}));expect((await f.b.send('/finance/desk/payroll/calculate','POST',command({month:prev,version:0,adviceIds:[advice.id]}))).status).toBe(409);
  await fixtures.kpiCycle.update({where:{id:cycle.id},data:{revision:1,stage:'REVIEW'}});expect((await f.b.send('/finance/desk/payroll/'+run.id+'/decision','POST',command({version:0,action:'SUBMIT'}))).status).toBe(409);
 });
 it('keeps payroll export search identical to the visible employee filter',async()=>{
  const f=fixture,p=await employee();await desk(f.b,'/salaries',command({staffId:p.id,month:f.month,base:'100',version:0}));await desk(f.b,'/payroll/calculate',command({month:f.month,version:0}));
  const r=await f.a.send('/finance/desk/export/payroll?'+new URLSearchParams({month:f.month,q:'Missing employee',format:'XLSX'}));expect(r.status).toBe(200);const {readXlsx,sheetCells}=await import('./fixtures/read-xlsx');const parts=await readXlsx(r.data);expect(sheetCells(parts['xl/worksheets/sheet1.xml'])).toHaveLength(1);
 });

});

describe("finance Excel imports: real APIs and durable salary rates", () => {
  const desk = (a: any, path: string, body?: unknown) =>
    ok(a, "/desk" + path, body);
  async function wallet(kind = "CASH") {
    const x = await desk(
      fixture.a,
      "/wallets",
      command({
        name: "Synthetic import wallet",
        kind,
        opening: "1000000",
        date: stamp(fixture.today),
      }),
    );
    return db.financeWallet.findUnique({ where: { id: x.id } });
  }
  async function employee(role = "TEACHER", type = "TEACHER") {
    return fixtures.staffProfile.create({
      data: {
        schoolId: "school",
        userId: fixture.users[role].id,
        employeeNo: "IMP_" + role,
        firstName: "Synthetic",
        lastName: "Importer",
        position: type,
        kind: type === "TEACHER" ? "TEACHER" : "STAFF",
        staffType: type,
        startDate: new Date(fixture.today.getFullYear(), 0, 1),
      },
    });
  }
  async function xlsx(
    kind: string,
    rows: string[][],
    alter?: (s: string) => string,
  ) {
    const {
        financeImports,
        financeVersion,
        financeSheets,
      } = require("../apps/api/dist/finance-import-schema"),
      { worksheet, workbookParts } = require("../apps/api/dist/xlsx-workbook"),
      { zipParts } = require("../apps/api/dist/teacher-xlsx"),
      h = financeImports[kind].headers;
    const parts = workbookParts([
      {
        name: financeSheets[0],
        xml: worksheet(
          [[financeVersion(kind)], ["Synthetic import test"]],
          [80],
        ),
      },
      {
        name: financeSheets[1],
        xml: worksheet(
          [h, ...rows],
          h.map(() => 25),
        ),
      },
      {
        name: financeSheets[2],
        xml: worksheet(
          [h],
          h.map(() => 25),
        ),
      },
      {
        name: financeSheets[3],
        xml: worksheet(
          [["Turi", "Kod", "Nomi", "Qo‘shimcha"]],
          [25, 25, 25, 25],
        ),
      },
    ]);
    if (alter)
      parts["xl/worksheets/sheet2.xml"] = alter(
        parts["xl/worksheets/sheet2.xml"],
      );
    return zipParts(parts);
  }
  async function upload(
    a: any,
    kind: string,
    rows: string[][],
    options: {
      update?: boolean;
      alter?: (s: string) => string;
      csrf?: string;
    } = {},
  ) {
    const bytes = await xlsx(kind, rows, options.alter),
      form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(bytes)]),
      "synthetic-finance.xlsx",
    );
    const res = await domainFixtureFetch(fixtures,
      base +
        "/api/finance/imports/preview?" +
        new URLSearchParams({ kind, update: String(options.update ?? false) }),
      {
        method: "POST",
        headers: {
          cookie: [...a.cookies].map(([k, v]: any) => k + "=" + v).join("; "),
          origin: process.env.APP_ORIGIN!,
          "x-csrf-token": options.csrf ?? a.csrf,
        },
        body: form,
      },
    );
    return { status: res.status, data: await res.json() };
  }
  async function preview(
    a: any,
    kind: string,
    rows: string[][],
    options?: Parameters<typeof upload>[3],
  ) {
    const r = await upload(a, kind, rows, options);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    return r.data;
  }
  async function confirm(a: any, p: any, extra = {}) {
    const r = await a.send(
      "/finance/imports/" + p.id + "/confirm",
      "POST",
      command({ fingerprint: p.fingerprint, repeatNew: false, ...extra }),
    );
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    return r.data;
  }
  const expenseRow = (w: any) => [
    "Synthetic supplies",
    "Synthetic supplier",
    "=100*2",
    w.code,
    "",
    "Yuborish",
    "Synthetic verified expense",
  ];
  it("previews without side effects, accepts genuinely repeated expenses and keeps each real registration time", async () => {
    const f = fixture,
      w = await wallet(),
      rows = [expenseRow(w), expenseRow(w)],
      p = await preview(f.b, "EXPENSES", rows);
    expect(p.summary).toMatchObject({
      new: 2,
      errors: 0,
      amount: "400.00",
      cashDelta: "0.00",
    });
    expect(await db.financeExpense.count()).toBe(0);
    expect(await db.financeDeskRequest.count()).toBe(1); // only wallet creation
    const saved = await confirm(f.b, p);
    expect(saved.result.new).toBe(2);
    await confirm(f.b, p);
    expect(await db.financeExpense.count()).toBe(2);
    const first = await db.financeExpense.findMany();
    expect(
      first.every(
        (x: any) => x.status === "DRAFT" && x.createdAt instanceof Date,
      ),
    ).toBe(true);
    const again = await preview(f.b, "EXPENSES", rows);
    expect(again.duplicateFile).toBe(true);
    expect(
      (
        await f.b.send(
          "/finance/imports/" + again.id + "/confirm",
          "POST",
          command({ fingerprint: again.fingerprint }),
        )
      ).status,
    ).toBe(409);
    await confirm(f.b, again, { repeatNew: true });
    const all = await db.financeExpense.findMany({
      orderBy: { createdAt: "asc" },
    });
    expect(all).toHaveLength(4);
    expect(all[2].createdAt.getTime()).toBeGreaterThan(
      first[0].createdAt.getTime(),
    );
    expect((await desk(f.a, "/overview?month=" + f.month)).balance).toBe(
      "1000000.00",
    );
  });
  it("carries a permanent base into new months and does not carry monthly additions or deductions", async () => {
    const f = fixture,
      p = await employee();
    const rate = await desk(
      f.b,
      "/salary-rates",
      command({ staffId: p.id, month: f.month, base: "500", revision: 0 }),
    );
    await desk(
      f.b,
      "/salaries",
      command({
        staffId: p.id,
        month: f.month,
        base: "500",
        extra: "20",
        deduction: "10",
        version: 0,
      }),
    );
    const current = await desk(
      f.b,
      "/payroll/calculate",
      command({ month: f.month, version: 0 }),
    );
    expect(
      (
        await db.financePayroll.findUnique({ where: { id: current.id } })
      ).total.toFixed(2),
    ).toBe("510.00");
    const nextDate = new Date(f.today);
    nextDate.setUTCMonth(nextDate.getUTCMonth() + 1);
    const next = stamp(nextDate).slice(0, 7),
      run = await desk(
        f.b,
        "/payroll/calculate",
        command({ month: next, version: 0 }),
      );
    let nextRun = await db.financePayroll.findUnique({ where: { id: run.id } });
    expect(nextRun.total.toFixed(2)).toBe("500.00");
    expect(nextRun.rows[0]).toMatchObject({ extra: "0.00", deduction: "0.00" });
    const salary = await db.financeSalary.findFirst({
      where: { staffId: p.id, month: new Date(next + "-01") },
    });
    expect(salary.sourceRateId).toBe(rate.id);
    await desk(
      f.a,
      "/salary-rates",
      command({ staffId: p.id, month: next, base: "600", revision: 0 }),
    );
    expect(
      (
        await f.b.send(
          "/finance/desk/payroll/" + run.id + "/decision",
          "POST",
          command({ version: 0, action: "SUBMIT" }),
        )
      ).status,
    ).toBe(409);
    await desk(f.b, "/payroll/calculate", command({ month: next, version: 0 }));
    nextRun = await db.financePayroll.findUnique({ where: { id: run.id } });
    expect(nextRun.total.toFixed(2)).toBe("600.00");
    expect(
      (
        await db.financePayroll.findUnique({ where: { id: current.id } })
      ).total.toFixed(2),
    ).toBe("510.00");
  });
  it("supports rate import updates with a new immutable version and rejects duplicate employee/month rows", async () => {
    const f = fixture,
      p = await employee(),
      rows = [[p.employeeNo, f.month, "=1000/2", "Synthetic permanent salary"]];
    const first = await preview(f.b, "RATES", rows);
    expect(first.summary.errors).toBe(0);
    await confirm(f.b, first);
    const duplicate = await preview(f.b, "RATES", rows);
    expect(duplicate.summary.duplicates).toBe(1);
    await confirm(f.b, duplicate);
    expect(await db.financeSalaryRate.count({where:{staffId:p.id}})).toBe(1);
    const updated = await preview(
      f.b,
      "RATES",
      [[p.employeeNo, f.month, "700", "Synthetic rate update"]],
      { update: true },
    );
    expect(updated.summary.updated).toBe(1);
    await confirm(f.b, updated);
    expect(await db.financeSalaryRate.count({where:{staffId:p.id}})).toBe(2);
    const repeated = await preview(f.b, "RATES", [rows[0], rows[0]], {
      update: true,
    });
    expect(repeated.summary.errors).toBeGreaterThan(0);
    expect(
      (
        await f.b.send(
          "/finance/imports/" + repeated.id + "/confirm",
          "POST",
          command({ fingerprint: repeated.fingerprint }),
        )
      ).status,
    ).toBe(400);
  });
  it("evaluates only same-row arithmetic and ignores forged Excel cached results", async () => {
    const f = fixture,
      p = await employee();
    await desk(
      f.b,
      "/salary-rates",
      command({ staffId: p.id, month: f.month, base: "100", revision: 0 }),
    );
    const row = [
      p.employeeNo,
      f.month,
      "100",
      "=C2*0.1",
      "2",
      "Synthetic monthly adjustment",
    ];
    const result = await preview(f.b, "SALARIES", [row], {
      alter: (s) =>
        s.replace(
          /<c r="D2"[^>]*>.*?<\/c>/,
          '<c r="D2"><f>C2*0.1</f><v>9999999</v></c>',
        ),
    });
    expect(result.summary.errors, JSON.stringify(result.rows)).toBe(0);
    expect(result.rows[0].formulas[0].value).toBe("10.00");
    await confirm(f.b, result);
    const salary = await db.financeSalary.findFirst({
      where: { staffId: p.id },
    });
    expect(salary.extra.toFixed(2)).toBe("10.00");
    expect(salary.sourceRateId).not.toBeNull();
    const invalid = await preview(
      f.b,
      "SALARIES",
      [
        [
          p.employeeNo,
          f.month,
          "100",
          "=SUM(C2:C3)",
          "2",
          "Synthetic forbidden formula",
        ],
      ],
      { update: true },
    );
    expect(invalid.summary.errors).toBe(1);
    expect(
      (
        await f.b.send(
          "/finance/imports/" + invalid.id + "/confirm",
          "POST",
          command({ fingerprint: invalid.fingerprint }),
        )
      ).status,
    ).toBe(400);
    const wrongColumn = await upload(f.b, "SALARIES", [row], {
      alter: (s) =>
        s.replace(
          /<c r="A2"[^>]*>.*?<\/c>/,
          '<c r="A2"><f>1+1</f><v>2</v></c>',
        ),
    });
    expect(wrongColumn.status).toBe(400);
  });
  it("preserves allocation and advance, and rechecks the wallet after preview", async () => {
    const { f, invoice } = await issued(false, "100"),
      w = await wallet();
    const rows = [
        [
          f.students[0].studentNo,
          "Synthetic parent",
          "120",
          "",
          "Naqd",
          w.code,
          "",
          invoice.number,
          "100",
          "Synthetic imported payment",
        ],
      ],
      p = await preview(f.b, "PAYMENTS", rows);
    expect(p.summary.errors, JSON.stringify(p.rows)).toBe(0);
    expect(
      await db.financeOperation.count({ where: { kind: "PAYMENT" } }),
    ).toBe(0);
    await confirm(f.b, p);
    expect((await ok(f.a, "/accounts/" + f.students[0].id)).balance).toEqual({
      debt: "0.00",
      advance: "20.00",
    });
    await confirm(f.b, p);
    expect(
      await db.financeOperation.count({ where: { kind: "PAYMENT" } }),
    ).toBe(1);
    const newRows = [
        [
          f.students[1].studentNo,
          "Synthetic parent",
          "10",
          "",
          "Naqd",
          w.code,
          "",
          "",
          "",
          "Synthetic second payment",
        ],
      ],
      stale = await preview(f.b, "PAYMENTS", newRows);
    await desk(f.a, "/payments", {
      ...payment(f.students[1].id, "5"),
      walletId: w.id,
    });
    expect(
      (
        await f.b.send(
          "/finance/imports/" + stale.id + "/confirm",
          "POST",
          command({ fingerprint: stale.fingerprint }),
        )
      ).status,
    ).toBe(409);
    expect(
      await db.financeOperation.count({ where: { kind: "PAYMENT" } }),
    ).toBe(2);
  });
  it("posts imported outflow only for an approved expense and never pays it twice", async () => {
    const f = fixture,
      w = await wallet(),
      x = await desk(
        f.b,
        "/expenses",
        command({
          category: "Supplies",
          recipient: "Synthetic supplier",
          amount: "100",
          walletId: w.id,
          date: stamp(f.today),
          status: "PENDING",
          attachmentId: (await fixtures.financeAttachment.create({data:{schoolId:"school",authorId:f.users.ACCOUNTANT.id,encrypted:"synthetic fixture",name:"receipt.pdf",mime:"application/pdf",bytes:32}})).id,
        }),
      ),
      entity = await db.financeExpense.findUnique({ where: { id: x.id } }),
      rows = [
        [
          entity.number,
          "100",
          "",
          "Synthetic outflow",
          "Synthetic actual paid expense",
        ],
      ];
    const pending = await preview(f.b, "OUTFLOW", rows);
    expect(pending.summary.errors).toBe(1);
    await desk(
      f.a,
      "/expenses/" + x.id + "/decision",
      command({ version: 0, action: "APPROVE" }),
    );
    const approved = await preview(f.b, "OUTFLOW", rows);
    expect(approved.summary.errors, JSON.stringify(approved.rows)).toBe(0);
    await confirm(f.b, approved);
    expect((await desk(f.a, "/overview?month=" + f.month)).balance).toBe(
      "999900.00",
    );
    const again = await preview(f.b, "OUTFLOW", rows);
    expect(again.summary.duplicates).toBe(1);
    expect(await db.financeCashEntry.count()).toBe(1);
    const outflow = await desk(f.a, "/list/outflow?month=" + f.month);
    const entry = await db.financeCashEntry.findFirst();
    expect(outflow.items[0].createdAt).toBe(entry.createdAt.toISOString());
    expect(outflow.items[0].method).toBe("CASH");
  });
  it("validates all staff in an approved payroll and pays one monthly batch exactly once", async () => {
    const f = fixture,
      p = await employee(),
      q = await employee("ASSISTANT", "CASHIER"),
      w = await wallet();
    for (const [staff, amount] of [
      [p, "100"],
      [q, "200"],
    ])
      await desk(
        f.b,
        "/salary-rates",
        command({
          staffId: staff.id,
          month: f.month,
          base: amount,
          revision: 0,
        }),
      );
    const run = await desk(
      f.b,
      "/payroll/calculate",
      command({ month: f.month, version: 0 }),
    );
    await desk(
      f.b,
      "/payroll/" + run.id + "/decision",
      command({ version: 0, action: "SUBMIT" }),
    );
    await desk(
      f.a,
      "/payroll/" + run.id + "/decision",
      command({ version: 1, action: "APPROVE" }),
    );
    const rows = [
      [
        p.employeeNo,
        f.month,
        "100",
        w.code,
        "",
        "Synthetic payroll batch",
        "Synthetic payroll paid",
      ],
      [
        q.employeeNo,
        f.month,
        "200",
        w.code,
        "",
        "Synthetic payroll batch",
        "Synthetic payroll paid",
      ],
    ];
    const linkedAccountant=await fixtures.staffProfile.findUnique({where:{userId:f.users.ACCOUNTANT.id}});rows.push([linkedAccountant.employeeNo,f.month,'0',w.code,'','Synthetic payroll batch','Synthetic unpaid accountant fixture']);
    const missing = await preview(f.b, "PAYROLL_PAY", [rows[0]]);
    expect(missing.summary.errors).toBe(1);
    const full = await preview(f.b, "PAYROLL_PAY", rows);
    expect(full.summary.errors, JSON.stringify(full.rows)).toBe(0);
    expect(full.summary.cashDelta).toBe("-300.00");
    await confirm(f.b, full);
    await confirm(f.b, full);
    expect(
      await db.financeCashEntry.count({ where: { kind: "PAYROLL" } }),
    ).toBe(1);
    expect(
      (await db.financePayroll.findUnique({ where: { id: run.id } })).status,
    ).toBe("PAID");
  });
  it("limits employees and cashiers, blocks CSRF and hides other users import receipts", async () => {
    const f = fixture;
    await employee();
    const w = await wallet(),
      anon = new Agent();
    await anon.prepare();
    expect((await anon.send("/finance/imports/catalog")).status).toBe(401);
    expect((await f.PARENT.send("/finance/imports/catalog")).status).toBe(403);
    const catalog = await f.TEACHER.send("/finance/imports/catalog");
    expect(catalog.data.items.map((x: any) => x.kind)).toEqual(["EXPENSES"]);
    expect((await upload(f.TEACHER, "RATES", [])).status).toBe(403);
    expect(
      (await upload(f.b, "EXPENSES", [expenseRow(w)], { csrf: "" })).status,
    ).toBe(403);
    const own = await preview(f.TEACHER, "EXPENSES", [expenseRow(w)]);
    expect((await f.b.send("/finance/imports/" + own.id)).status).toBe(404);
    expect(
      (await f.b.send("/finance/imports/" + own.id + "/errors")).status,
    ).toBe(404);
    expect(
      (
        await f.b.send(
          "/finance/imports/" + own.id + "/confirm",
          "POST",
          command({ fingerprint: own.fingerprint }),
        )
      ).status,
    ).toBe(404);
    await confirm(f.TEACHER, own);
    await employee("ASSISTANT", "CASHIER");
    await desk(
      f.a,
      "/grants",
      command({ userId: f.users.ASSISTANT.id, walletId: w.id }),
    );
    await desk(f.ASSISTANT,"/cashier/shifts/open",command({walletId:w.id}));
    const cash = await preview(f.ASSISTANT, "PAYMENTS", [
      [
        f.students[0].studentNo,
        "Synthetic parent",
        "10",
        "",
        "Naqd",
        w.code,
        "",
        "",
        "",
        "Synthetic cashier import",
      ],
    ]);
    const grant = await db.financeWalletGrant.findFirst({
      where: { userId: f.users.ASSISTANT.id, walletId: w.id },
    });
    await desk(
      f.a,
      "/grants",
      command({
        userId: f.users.ASSISTANT.id,
        walletId: w.id,
        version: grant.version,
        active: false,
      }),
    );
    expect(
      (
        await f.ASSISTANT.send(
          "/finance/imports/" + cash.id + "/confirm",
          "POST",
          command({ fingerprint: cash.fingerprint }),
        )
      ).status,
    ).toBe(404);
  });
  it("expires preview jobs, blocks closed periods and rolls the whole file back on a changed source", async () => {
    const f = fixture,
      w = await wallet(),
      p = await preview(f.b, "EXPENSES", [expenseRow(w)]);
    await fixtures.financeImport.update({
      where: { id: p.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(
      (
        await f.b.send(
          "/finance/imports/" + p.id + "/confirm",
          "POST",
          command({ fingerprint: p.fingerprint }),
        )
      ).status,
    ).toBe(410);
    expect(await db.financeExpense.count()).toBe(0);
    const current = await preview(f.b, "EXPENSES", [expenseRow(w)]);
    await ok(
      f.a,
      "/periods",
      command({ month: f.month, action: "CLOSE", version: 0 }),
    );
    expect(
      (
        await f.b.send(
          "/finance/imports/" + current.id + "/confirm",
          "POST",
          command({ fingerprint: current.fingerprint }),
        )
      ).status,
    ).toBe(409);
    expect(await db.financeExpense.count()).toBe(0);
  });
  it("downloads Uzbek templates, scoped codes and non-executable error exports", async () => {
    const f = fixture,
      w = await wallet(),
      { readXlsx, sheetCells } = await import("./fixtures/read-xlsx"),
      template = await f.a.send("/finance/imports/template?kind=EXPENSES");
    expect(template.status).toBe(200);
    const parts = await readXlsx(template.data);
    expect(parts["xl/workbook.xml"]).toContain("Ma’lumotnoma");
    expect(parts["xl/worksheets/sheet4.xml"]).toContain(w.code);
    expect(parts["xl/worksheets/sheet1.xml"]).toContain("Yuborish");
    const p = await preview(f.b, "EXPENSES", [
      [
        "=Synthetic text",
        "Synthetic supplier",
        "no amount",
        w.code,
        "",
        "Yuborish",
        "Synthetic invalid row",
      ],
    ]);
    const errors = await f.b.send("/finance/imports/" + p.id + "/errors");
    expect(errors.status).toBe(200);
    const e = await readXlsx(errors.data);
    expect(sheetCells(e["xl/worksheets/sheet1.xml"])).toHaveLength(2);
    expect(e["xl/worksheets/sheet1.xml"]).not.toContain("<f>");
  });
  for (const kind of [
    "SERVICES",
    "WALLETS",
    "BUDGETS",
    "TRANSFERS",
    "OPENINGS",
  ] as const)
    it(
      "imports " + kind + " through its existing financial rules",
      async () => {
        const f = fixture,
          w = await wallet(),
          other = await desk(
            f.a,
            "/wallets",
            command({
              name: "Synthetic destination wallet",
              kind: "CASH",
              opening: "0",
              date: stamp(f.today),
            }),
          ),
          two = await db.financeWallet.findUnique({ where: { id: other.id } });
        const rows = {
          SERVICES: [
            [
              "IMPORT_TUITION",
              "Synthetic import service",
              "Synthetic service creation",
            ],
          ],
          WALLETS: [
            [
              "Synthetic new wallet",
              "Naqd",
              "50",
              "",
              "Synthetic opening balance",
            ],
          ],
          BUDGETS: [[f.month, "Supplies", "500", "Synthetic monthly budget"]],
          TRANSFERS: [
            [w.code, two.code, "50", "", "Synthetic internal transfer"],
          ],
          OPENINGS: [
            [
              f.students[0].studentNo,
              "30",
              "10",
              "",
              "Synthetic opening debt and advance",
            ],
          ],
        }[kind];
        const p = await preview(f.a, kind, rows);
        expect(p.summary.errors, JSON.stringify(p.rows)).toBe(0);
        await confirm(f.a, p);
        if (kind === "SERVICES")
          expect(
            await db.financeService.count({
              where: { code: "IMPORT_TUITION" },
            }),
          ).toBe(1);
        if (kind === "WALLETS")
          expect((await desk(f.a, "/overview?month=" + f.month)).balance).toBe(
            "1000050.00",
          );
        if (kind === "BUDGETS") expect(await db.financeBudget.count()).toBe(1);
        if (kind === "TRANSFERS")
          expect((await desk(f.a, "/overview?month=" + f.month)).balance).toBe(
            "1000000.00",
          );
        if (kind === "OPENINGS")
          expect(
            (await ok(f.a, "/accounts/" + f.students[0].id)).balance,
          ).toEqual({ debt: "30.00", advance: "10.00" });
      },
    );
  it("imports contracts, generates draft invoices and requests refunds without faking cash", async () => {
    const f = fixture,
      service = await ok(
        f.a,
        "/services",
        command({ code: "IMP_TUITION", name: "Synthetic imported tuition" }),
      );
    await ok(
      f.a,
      "/tariffs",
      command({ serviceId: service.id, amount: "100", startMonth: f.month }),
    );
    const c = await preview(f.a, "CONTRACTS", [
      [
        f.students[0].studentNo,
        f.guardian.guardianNo,
        f.year.name,
        service.code,
        f.month,
        "5",
        "Synthetic imported contract",
      ],
    ]);
    expect(c.summary.errors, JSON.stringify(c.rows)).toBe(0);
    await confirm(f.a, c);
    const contract = await db.financeContract.findFirst(),
      i = await preview(f.b, "INVOICES", [
        [contract.number, f.month, "100", "Synthetic monthly invoice"],
      ]);
    expect(i.summary.errors, JSON.stringify(i.rows)).toBe(0);
    await confirm(f.b, i);
    const invoice = await db.financeInvoice.findFirst();
    expect(invoice.status).toBe("DRAFT");
    expect((await ok(f.a, "/accounts/" + f.students[0].id)).balance.debt).toBe(
      "0.00",
    );
    const pay = await ok(f.b, "/payments", payment(f.students[0].id, "20")),
      op = await db.financeOperation.findUnique({ where: { id: pay.id } }),
      refund = await preview(f.b, "REFUNDS", [
        [op.receiptNumber, "10", "Synthetic refund request"],
      ]);
    expect(refund.summary.errors, JSON.stringify(refund.rows)).toBe(0);
    await confirm(f.b, refund);
    expect(
      await db.financeApproval.count({
        where: { kind: "REFUND", status: "PENDING" },
      }),
    ).toBe(1);
    expect(await db.financeOperation.count({ where: { kind: "REFUND" } })).toBe(
      0,
    );
  });
  it("imports tariffs and discounts as accountant approval requests", async () => {
    const { f, service, contract } = await billing("100");
    const tariff = await preview(f.b, "TARIFFS", [
      [service.code, "1-11", "200", f.month, "", "Synthetic imported tariff"],
    ]);
    expect(tariff.summary.errors, JSON.stringify(tariff.rows)).toBe(0);
    await confirm(f.b, tariff);
    expect(
      await db.financeApproval.count({
        where: { kind: "TARIFF", status: "PENDING" },
      }),
    ).toBe(1);
    const d = await preview(f.b, "DISCOUNTS", [
      [
        contract.number,
        service.code,
        "Foiz",
        "10",
        f.month,
        f.month,
        "Synthetic imported discount",
      ],
    ]);
    expect(d.summary.errors, JSON.stringify(d.rows)).toBe(0);
    await confirm(f.b, d);
    expect(
      await db.financeApproval.count({
        where: { kind: "DISCOUNT", status: "PENDING" },
      }),
    ).toBe(1);
    expect(await db.financeDiscount.count()).toBe(0);
  });
  it("requires current audit events inside savepoints and cannot reuse an old committed audit", async () => {
    const f = fixture,
      w = await wallet(),
      budget = await desk(
        f.a,
        "/budgets",
        command({
          month: f.month,
          category: "Synthetic audit category",
          amount: "100",
          version: 0,
        }),
      );
    const { FinanceDesk } = require("../apps/api/dist/finance-desk"),
      service = app.get(FinanceDesk),
      record = service.record.bind(service);
    let spy = vi
      .spyOn(service, "record")
      .mockImplementation((tx: any, r: any, kind: string, ...args: any[]) =>
        kind === "BUDGET_SAVED"
          ? Promise.resolve()
          : record(tx, r, kind, ...args),
      );
    try {
      expect(
        (
          await f.a.send(
            "/finance/desk/budgets",
            "POST",
            command({
              month: f.month,
              category: "Synthetic audit category",
              amount: "200",
              version: 0,
            }),
          )
        ).status,
      ).not.toBe(201);
    } finally {
      spy.mockRestore();
    }
    expect(
      (
        await db.financeBudget.findUnique({ where: { id: budget.id } })
      ).amount.toFixed(2),
    ).toBe("100.00");
    spy = vi
      .spyOn(service, "record")
      .mockImplementation((tx: any, r: any, kind: string, ...args: any[]) =>
        kind === "EXPENSE_SAVED"
          ? Promise.resolve()
          : record(tx, r, kind, ...args),
      );
    try {
      const p = await preview(f.b, "EXPENSES", [expenseRow(w)]);
      expect(p.summary.errors).toBe(1);
      expect(
        (
          await f.b.send(
            "/finance/imports/" + p.id + "/confirm",
            "POST",
            command({ fingerprint: p.fingerprint }),
          )
        ).status,
      ).toBe(400);
    } finally {
      spy.mockRestore();
    }
    expect(await db.financeExpense.count()).toBe(0);
  });
  it("blocks a bank transaction number shared by manual and imported payments", async () => {
    const f = fixture,
      w = await wallet("BANK");
    await desk(f.b, "/payments", {
      ...payment(f.students[0].id, "10"),
      method: "BANK",
      reference: "SYNTHETIC-BANK-001",
      walletId: w.id,
    });
    const old = await preview(f.b, "PAYMENTS", [
      [
        f.students[0].studentNo,
        "Synthetic parent",
        "10",
        "",
        "Bank",
        w.code,
        "SYNTHETIC-BANK-001",
        "",
        "",
        "Synthetic already paid",
      ],
    ]);
    expect(old.summary.errors).toBe(1);
    const fresh = await preview(f.b, "PAYMENTS", [
      [
        f.students[0].studentNo,
        "Synthetic parent",
        "10",
        "",
        "Bank",
        w.code,
        "SYNTHETIC-BANK-002",
        "",
        "",
        "Synthetic new bank payment",
      ],
    ]);
    expect(fresh.summary.errors).toBe(0);
    await confirm(f.b, fresh);
    expect(
      (
        await f.b.send("/finance/desk/payments", "POST", {
          ...payment(f.students[0].id, "10"),
          method: "BANK",
          reference: "SYNTHETIC-BANK-002",
          walletId: w.id,
        })
      ).status,
    ).toBe(400);
    expect(
      await db.financeOperation.count({ where: { kind: "PAYMENT" } }),
    ).toBe(2);
  });
  it("does not create repeated pending requests when an approved import file is uploaded again", async () => {
    const { f, service } = await billing("100"),
      rows = [
        [
          service.code,
          "1-11",
          "200",
          f.month,
          "",
          "Synthetic unchanged tariff proposal",
        ],
      ],
      p = await preview(f.b, "TARIFFS", rows);
    await confirm(f.b, p);
    const again = await preview(f.b, "TARIFFS", rows);
    expect(again.summary.duplicates).toBe(1);
    await confirm(f.b, again);
    expect(await db.financeApproval.count({ where: { kind: "TARIFF" } })).toBe(
      1,
    );
  });
  it("handles the supported 100-row batch atomically and rejects row 101", async () => {
    const f = fixture,
      w = await wallet(),
      rows = Array.from({ length: 100 }, (_, i) => {
        const row = expenseRow(w);
        row[1] = "Synthetic supplier " + i;
        return row;
      });
    const p = await preview(f.b, "EXPENSES", rows);
    expect(
      p.summary.errors,
      JSON.stringify(p.rows.filter((x: any) => x.status === "ERROR")),
    ).toBe(0);
    expect(p.summary.new).toBe(100);
    expect(await db.financeExpense.count()).toBe(0);
    await confirm(f.b, p);
    expect(await db.financeExpense.count()).toBe(100);
    expect(
      (await upload(f.b, "EXPENSES", [...rows, expenseRow(w)])).status,
    ).toBe(400);
  });
});

describe("director approval center legacy finance", () => {
  it("executes an approved discount exactly once and leaves rejected requests unapplied", async () => {
    const { f, service, contract } = await billing(),
      request = await ok(
        f.b,
        "/requests",
        command({
          kind: "DISCOUNT",
          data: {
            contractId: contract.id,
            serviceId: service.id,
            kind: "PERCENT",
            value: "30",
            fromMonth: f.month,
            toMonth: f.month,
          },
        }),
      ),
      row = request.approval,
      body = command({ kind: "FINANCE", version: 0, action: "APPROVE" });
    const read = await f.a.send("/director-approvals?category=finance");
    expect(read.status).toBe(200);
    expect(read.data.items.some((x: any) => x.id === row.id)).toBe(true);
    const detail = await f.a.send("/director-approvals/FINANCE/" + row.id);
    expect(detail.status).toBe(200);
    expect(detail.data.facts.some((x: any) => x.value === "30 %")).toBe(true);
    expect(detail.data.facts.some((x: any) => x.label === "Xizmat")).toBe(true);
    expect(await db.financeDiscount.count()).toBe(0);
    const decision = await f.a.send(
      "/director-approvals/" + row.id + "/decide",
      "POST",
      body,
    );
    expect(decision.status, JSON.stringify(decision.data)).toBe(201);
    expect(await db.financeDiscount.count()).toBe(1);
    expect(
      (await db.financeApproval.findUniqueOrThrow({ where: { id: row.id } }))
        .status,
    ).toBe("EXECUTED");
    expect([404, 409]).toContain(
      (
        await f.a.send(
          "/director-approvals/" + row.id + "/decide",
          "POST",
          body,
        )
      ).status,
    );
    expect(await db.financeDiscount.count()).toBe(1);
    const rejected = await ok(
      f.b,
      "/requests",
      command({
        kind: "DISCOUNT",
        data: {
          contractId: contract.id,
          serviceId: service.id,
          kind: "PERCENT",
          value: "25",
          fromMonth: f.month,
          toMonth: f.month,
        },
      }),
    );
    expect(
      (
        await f.a.send(
          "/director-approvals/" + rejected.approval.id + "/decide",
          "POST",
          command({ kind: "FINANCE", version: 0, action: "REJECT" }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await db.financeApproval.findUniqueOrThrow({
          where: { id: rejected.approval.id },
        })
      ).status,
    ).toBe("REJECTED");
    expect(await db.financeDiscount.count()).toBe(1);
  });
});
