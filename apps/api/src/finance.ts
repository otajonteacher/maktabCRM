import type { FinanceApproval } from '@prisma/client';
import { financeApprovalAllowed, financeAreaAllowed, hasScopedFinance, visibleFinanceApprovalKinds } from "./finance-page-permissions";
import {employeeGrant} from "./delegated-access";
import {sessionIdleMs} from './security-policy';
import {financeBankReference} from './finance-bank-reference';
import {financeTransaction} from './finance-scope';
import {overdueBalances} from './finance-overdue';
import { contractView, approvalView, discountView, serviceView, policyView, permissionView, periodView } from './finance-views';
import { Body, Controller, Get, Post, Param, ParseUUIDPipe, Query, Req, Res, Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, FinanceOperation, FinanceInvoice } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { digest } from './crypto';
import { canonical } from './finance-rules';
import * as argon2 from 'argon2';
import type { Response } from 'express';
import { Database } from './database';
import { Authenticated, AuthRequest } from './security';
import { audit } from './audit';
import {revokeUserSessions} from './user-revocation';
import { schoolToday, dateOnly } from './student-rules';
import { FinanceError, money, sum, zero, textMoney, monthDate, monthOf, dateStamp, afterMonth, dueDate, discounted, fingerprint } from './finance-rules';
import * as D from './finance-dto';
import { workbookParts, worksheet, XLSX_MIME } from './xlsx-workbook';
import { zipParts } from './teacher-xlsx';
type Tx = Prisma.TransactionClient;
type Access = {
    read: boolean;
    write: boolean;
    approve: boolean;
    export: boolean;
    parent: boolean;
};
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const person = { id: true, studentNo: true, lastName: true, firstName: true, middleName: true } as const;
const name = (p: {
    lastName: string;
    firstName: string;
    middleName: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(' ');
const cap = (items: unknown[], limit: number) => {
    if (items.length > limit)
        throw new FinanceError('FINANCE_LIMIT', 400);
};
const todayDate = () => dateOnly(schoolToday());
const payloadClasses = { TARIFF: D.FinanceTariffBody, DISCOUNT: D.FinanceDiscountBody, CONTRACT: D.FinanceContractBody, ADJUSTMENT: D.FinanceAdjustmentBody, CANCEL_INVOICE: D.FinanceTargetBody, REVERSE: D.FinanceSourceBody, REFUND: D.FinanceRefundBody, OPENING: D.FinanceOpeningBody } as const;
@Injectable()
export class FinanceService {
    private readonly files = new Set<string>();
    private readonly accountJobs = new Set<string>();
    constructor(private readonly db: Database) { }
    async transaction<T>(r: AuthRequest, work: (tx: Tx, a: Access) => Promise<T>, write = false, otherUserId?: string) {
        const scoped=financeTransaction(r);if(scoped){const a=await this.access(scoped,r);if(write&&!a.write)throw new ForbiddenException();return work(scoped,a);}
        try {
            return await this.db.$transaction(async (tx) => {
                if (otherUserId)
                    await tx.$queryRaw(Prisma.sql `SELECT "id" FROM "User" WHERE "id" IN (${r.actor.id}::uuid,${otherUserId}::uuid) ORDER BY "id" FOR UPDATE`);
                else
                    await tx.$queryRaw `SELECT "id" FROM "User" WHERE "id"=${r.actor.id}::uuid FOR UPDATE`;
                await tx.$queryRaw `SELECT "id" FROM "Session" WHERE "id"=${r.sessionId}::uuid FOR UPDATE`;
                const u = await tx.user.findUnique({ where: { id: r.actor.id }, select: { active: true, role: true, schoolId: true, securityVersion: true } }), s = await tx.session.findUnique({ where: { id: r.sessionId } }), now = new Date();
                if (!u?.active || u.role !== r.actor.role || u.schoolId !== r.actor.schoolId || u.securityVersion !== r.actor.securityVersion || !s || s.userId !== r.actor.id || s.securityVersion !== u.securityVersion || s.expiresAt <= now || s.lastSeenAt.getTime() <= now.getTime() - await sessionIdleMs(tx,r.actor,true))
                    throw new ForbiddenException();
                if (write)
                    await tx.$queryRaw `SELECT "id" FROM "School" WHERE "id"=${r.actor.schoolId} FOR UPDATE`;
                else
                    await tx.$queryRaw `SELECT "id" FROM "School" WHERE "id"=${r.actor.schoolId} FOR SHARE`;
                const a = await this.access(tx, r);
                if (write && !a.write)
                    throw new ForbiddenException();
                if (write)
                    await tx.$queryRaw `SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;
                return work(tx, a);
            }, { maxWait: 5000, timeout: 10000 });
        }
        catch (e) {
            if (e instanceof ForbiddenException)
                await this.db.$transaction(tx => audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action: 'ACCESS_DENIED', entityId: 'finance-authorization' }));
            if (e instanceof Prisma.PrismaClientKnownRequestError) {
                if (['P2002', 'P2025', 'P2034'].includes(e.code))
                    throw new FinanceError(e.code === 'P2002' ? 'FINANCE_DUPLICATE' : 'FINANCE_STALE');
                if (['P2004', 'P2010'].includes(e.code))
                    throw new FinanceError('FINANCE_RECONCILE');
            }
            throw e;
        }
    }
    async access(tx: Tx, r: AuthRequest): Promise<Access> {
        if (['ASSISTANT','TEACHER'].includes(r.actor.role) && await tx.staffProfile.count({
            where:{schoolId:r.actor.schoolId,userId:r.actor.id,staffType:'CASHIER'},
        })) throw new ForbiddenException();
        const delegated = await employeeGrant(tx,r,'finance');
        if(delegated && ['ALL','FINANCE'].includes(delegated.scope))return {read:true,write:delegated.create||delegated.update||delegated.approve,approve:r.actor.role !== 'ACCOUNTANT' && delegated.approve,export:delegated.export,parent:false};
        if (r.actor.role === 'DIRECTOR')
            return { read: true, write: true, approve: true, export: true, parent: false };
        if (r.actor.role === 'ACCOUNTANT')
            return { read: true, write: true, approve: false, export: true, parent: false };
        if (r.actor.role === 'PARENT')
            return { read: true, write: false, approve: false, export: false, parent: true };
        if (r.actor.role === 'ASSISTANT') {
            const p = await tx.financePermission.findFirst({ where: { schoolId: r.actor.schoolId, userId: r.actor.id } });
            if (p?.canRead)
                return { read: true, write: p.canWrite, approve: false, export: p.canExport, parent: false };
        }
        throw new ForbiddenException();
    }
    staff(a: Access) {
        if (a.parent)
            throw new ForbiddenException();
    }
    async command<T>(r: AuthRequest, kind: string, b: D.FinanceCommand, required: 'write' | 'approve', work: (tx: Tx, a: Access) => Promise<T>, otherUserId?: string, authorize?: (tx: Tx) => Promise<void>) {
        return this.transaction(r, async (tx, a) => {
            if (!a[required])
                throw new ForbiddenException();
            await authorize?.(tx);
            const requestHash = digest('finance-request:' + canonical({ kind, body: b })), key = { schoolId: r.actor.schoolId, actorId: r.actor.id, key: b.key };
            const previous = await tx.financeRequest.findUnique({ where: { schoolId_actorId_key: key } });
            if (previous) {
                if (previous.requestHash !== requestHash)
                    throw new FinanceError('FINANCE_IDEMPOTENCY');
                return previous.result as T;
            }
            const result = await work(tx, a);
            await tx.financeRequest.create({ data: { ...key, requestHash, result: json(result) } });
            return result;
        }, true, otherUserId);
    }
    async record(tx: Tx, r: AuthRequest, action: string, id: string, after: unknown, before?: unknown, reason?: string) { await audit(tx, { actorId: r.actor.id, actorName: r.actor.name, actorRole: r.actor.role, action, entityId: id, after: json(after), ...(before === undefined ? {} : { before: json(before) }), ...(reason ? { reason } : {}) }); }
    async number(tx: Tx, r: AuthRequest, kind: string) { const c = await tx.financeCounter.upsert({ where: { schoolId_kind: { schoolId: r.actor.schoolId, kind } }, create: { schoolId: r.actor.schoolId, kind, nextValue: 2n }, update: { nextValue: { increment: 1 } } }); return kind + '-' + (c.nextValue - 1n).toString().padStart(7, '0'); }
    async openPeriod(tx: Tx, r: AuthRequest, date: Date) {
        if (await tx.financePeriod.count({ where: { schoolId: r.actor.schoolId, month: { gte: monthDate(monthOf(date)) }, closedAt: { not: null } } }))
            throw new FinanceError('FINANCE_CLOSED');
    }
    async pupil(tx: Tx, r: AuthRequest, id: string, a?: Access) {
        if (a?.parent && !await this.parentIds(tx, r).then(ids => ids.includes(id)))
            throw new NotFoundException();
        const p = await tx.student.findFirst({ where: { id, schoolId: r.actor.schoolId }, select: { ...person, status: true } });
        if (!p)
            throw new NotFoundException();
        return p;
    }
    async parentIds(tx: Tx, r: AuthRequest) { const now = new Date(); const links = await tx.studentGuardian.findMany({ where: { schoolId: r.actor.schoolId, financialAccess: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }], cabinetAccess: true, guardian: { active: true, userId: r.actor.id } }, select: { studentId: true }, take: 101 }); cap(links, 100); return [...new Set(links.map(x => x.studentId))]; }
    async payer(tx: Tx, r: AuthRequest, studentId: string, payerId: string) {
        const now = new Date();
        if (!await tx.studentGuardian.count({ where: { schoolId: r.actor.schoolId, studentId, guardianId: payerId, financialAccess: true, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }], guardian: { active: true } } }))
            throw new FinanceError('FINANCE_PAYER', 400);
    }
    async catalog(r: AuthRequest) {
        return this.transaction(r, async (tx, a) => {
            this.staff(a);
            const sid = r.actor.schoolId;
            const [years, services, tariffs, policy, assistants, permissions, classes] = await Promise.all([
                tx.academicYear.findMany({ where: { schoolId: sid }, select: { id: true, name: true, status: true, startDate: true, endDate: true }, orderBy: { startDate: 'desc' }, take: 30 }),
                (financeAreaAllowed(r, "accounts") || financeAreaAllowed(r, "tariffs")) ? tx.financeService.findMany({ where: { schoolId: sid }, select: { id: true, code: true, name: true, active: true, version: true }, orderBy: { name: 'asc' }, take: 101 }) : [],
                financeAreaAllowed(r, "tariffs") ? tx.financeTariff.findMany({ where: { schoolId: sid }, select: { id: true, serviceId: true, amount: true, startMonth: true, endMonth:true, grades:true, revision: true, reason: true }, orderBy: [{ startMonth: 'desc' }, { revision: 'desc' }, { id: 'asc' }], take: 1001 }) : [],
                tx.financePolicy.findUnique({ where: { schoolId: sid }, select: { dueDay: true, parentPaymentsVisible: true, version: true } }),
                a.approve && !hasScopedFinance(r) ? tx.user.findMany({ where: { schoolId: sid, role: 'ASSISTANT', active: true }, select: { id: true, name: true }, take: 100 }) : [],
                a.approve && !hasScopedFinance(r) ? tx.financePermission.findMany({ where: { schoolId: sid }, select: { userId: true, canRead: true, canWrite: true, canExport: true, version: true }, take: 100 }) : [], tx.schoolClass.findMany({ where: { schoolId: sid }, select: { id: true, code: true, academicYearId: true, grade:true }, orderBy: { code: 'asc' }, take: 501 })
            ]);
            cap(classes, 500);
            cap(services, 100);
            cap(tariffs, 1000);
            return { years, classes, services, tariffs: tariffs.map(t => ({ ...t, amount: textMoney(t.amount), startMonth: monthOf(t.startMonth),endMonth:t.endMonth?monthOf(new Date(t.endMonth.getTime()-86400000)):null })), policy: policy || { dueDay: 5, parentPaymentsVisible: true, version: 0 }, assistants, permissions, access: a, today: schoolToday() };
        });
    }
    async policy(r: AuthRequest, b: D.FinancePolicyBody) {
        if(r.actor.role!=='DIRECTOR')throw new ForbiddenException();
        return this.command(r, 'POLICY', b, 'approve', async (tx) => {
            const old = await tx.financePolicy.findUnique({ where: { schoolId: r.actor.schoolId } });
            if ((old?.version ?? 0) !== b.version)
                throw new FinanceError('FINANCE_STALE');
            const data = { dueDay: b.dueDay, parentPaymentsVisible: b.parentPaymentsVisible ?? old?.parentPaymentsVisible ?? true, dueDayVersion: (old?.dueDayVersion ?? 0) + (b.dueDay !== (old?.dueDay ?? 5) ? 1 : 0) };
            const next = await tx.financePolicy.upsert({ where: { schoolId: r.actor.schoolId }, create: { schoolId: r.actor.schoolId, ...data, version: 1 }, update: { ...data, version: { increment: 1 } } });
            await this.record(tx, r, 'FINANCE_POLICY_CHANGED', r.actor.schoolId, next, old, b.reason);
            return policyView(next);
        });
    }
    async permission(r: AuthRequest, id: string, b: D.FinancePermissionBody) {
        if(r.actor.role!=='DIRECTOR')throw new ForbiddenException();
        return this.command(r, 'PERMISSION:' + id, b, 'approve', async (tx) => {
            if (!await tx.user.count({ where: { id, schoolId: r.actor.schoolId, role: 'ASSISTANT' } }) || !b.canRead && (b.canWrite || b.canExport))
                throw new FinanceError('FINANCE_INPUT', 400);
            const old = await tx.financePermission.findUnique({ where: { userId: id } });
            if ((old?.version ?? 0) !== b.version)
                throw new FinanceError('FINANCE_STALE');
            const data = { canRead: b.canRead, canWrite: b.canWrite, canExport: b.canExport };
            const next = await tx.financePermission.upsert({ where: { userId: id }, create: { schoolId: r.actor.schoolId, userId: id, ...data, version: 1 }, update: { ...data, version: { increment: 1 } } });
            await this.record(tx, r, 'FINANCE_PERMISSION_CHANGED', id, next, old, b.reason);
            if(old&&Object.entries(data).some(([k,v])=>!!old[k as keyof typeof data]&&!v))await revokeUserSessions(tx,r,id,b.reason);
            return permissionView(next);
        }, id);
    }
    async service(r: AuthRequest, b: D.FinanceServiceBody, id?: string) {
        return this.command(r, 'SERVICE:' + id, b, 'approve', async (tx) => {
            const old = id ? await tx.financeService.findFirst({ where: { id, schoolId: r.actor.schoolId } }) : null;
            if (id && !old)
                throw new NotFoundException();
            if (old && old.version !== b.version)
                throw new FinanceError('FINANCE_STALE');
            const data = { name: b.name, code: b.code, active: b.active ?? true };
            const next = old ? await tx.financeService.update({ where: { id: old.id, version: b.version }, data: { ...data, version: { increment: 1 } } }) : await tx.financeService.create({ data: { ...data, schoolId: r.actor.schoolId } });
            await this.record(tx, r, 'FINANCE_SERVICE_CHANGED', next.id, next, old, b.reason);
            return serviceView(next);
        });
    }
    async makeTariff(tx: Tx, r: AuthRequest, b: D.FinanceTariffBody) {
        if(b.endMonth && b.endMonth < b.startMonth) throw new FinanceError("FINANCE_INPUT",400);
        await this.openPeriod(tx, r, monthDate(b.startMonth));
        if (!await tx.financeService.count({ where: { id: b.serviceId, schoolId: r.actor.schoolId, active: true } }))
            throw new NotFoundException();
        const latest = await tx.financeTariff.findFirst({ where: { schoolId: r.actor.schoolId, serviceId: b.serviceId, startMonth: monthDate(b.startMonth) }, orderBy: { revision: 'desc' }, select: { revision: true } });
        const row = await tx.financeTariff.create({ data: { revision: (latest?.revision ?? 0) + 1, schoolId: r.actor.schoolId, serviceId: b.serviceId, amount: money(b.amount, true), grades:b.grades,endMonth:b.endMonth?afterMonth(b.endMonth):null, startMonth: monthDate(b.startMonth), createdById: r.actor.id, reason: b.reason } });
        await this.record(tx, r, 'FINANCE_TARIFF_CREATED', row.id, row, undefined, b.reason);
        return { id: row.id, serviceId: row.serviceId, amount: textMoney(row.amount), startMonth: b.startMonth,grades:row.grades,endMonth:b.endMonth??null, revision: row.revision, reason: row.reason };
    }
    async tariff(r: AuthRequest, b: D.FinanceTariffBody) { return this.command(r, 'TARIFF', b, 'approve', tx => this.makeTariff(tx, r, b)); }
    async validateContract(tx: Tx, r: AuthRequest, b: D.FinanceContractBody) {
        await this.pupil(tx, r, b.studentId);
        const year = await tx.academicYear.findFirst({ where: { id: b.academicYearId, schoolId: r.actor.schoolId, status: { notIn: ['CLOSED', 'ARCHIVED'] } } });
        if (!year || b.billMonths.some(m => m < monthOf(year.startDate) || m > monthOf(year.endDate)))
            throw new FinanceError('FINANCE_CONTRACT', 400);
        await this.payer(tx, r, b.studentId, b.payerId);
        if (await tx.financeService.count({ where: { schoolId: r.actor.schoolId, id: { in: b.serviceIds }, active: true } }) !== b.serviceIds.length)
            throw new FinanceError('FINANCE_CONTRACT', 400);
        const other = await tx.financeContract.findMany({ where: { schoolId: r.actor.schoolId, studentId: b.studentId, academicYearId: b.academicYearId, status: 'ACTIVE' }, take: 101 });
        cap(other, 100);
        return other;
    }
    async makeContract(tx: Tx, r: AuthRequest, b: D.FinanceContractBody, a: Access, id?: string) {
        const old = id ? await tx.financeContract.findFirst({ where: { id, schoolId: r.actor.schoolId } }) : null;
        if (id && !old)
            throw new NotFoundException();
        if (old && (old.version !== b.version || old.studentId !== b.studentId || old.academicYearId !== b.academicYearId))
            throw new FinanceError('FINANCE_STALE');
        if (!a.approve && (id || b.dueDay !== undefined))
            throw new ForbiddenException();
        const others = await this.validateContract(tx, r, b), versions = await tx.financeContractVersion.findMany({ where: { schoolId: r.actor.schoolId, contractId: { in: others.filter(x => x.id !== id).map(x => x.id) } }, orderBy: { revision: 'desc' }, take: 1001 });
        cap(versions, 1000);
        const latest = new Map<string, typeof versions[number]>();
        for (const v of versions)
            if (!latest.has(v.contractId))
                latest.set(v.contractId, v);
        if ([...latest.values()].some(v => v.billMonths.some(m => b.billMonths.includes(m)) && v.serviceIds.some(s => b.serviceIds.includes(s))))
            throw new FinanceError('FINANCE_CONTRACT', 400);
        const contract = old ? await tx.financeContract.update({ where: { id: old.id, version: b.version }, data: { version: { increment: 1 } } }) : await tx.financeContract.create({ data: { schoolId: r.actor.schoolId, studentId: b.studentId, academicYearId: b.academicYearId, number: await this.number(tx, r, 'SH'), createdById: r.actor.id } });
        const version = await tx.financeContractVersion.create({ data: { schoolId: r.actor.schoolId, contractId: contract.id, revision: contract.version + 1, payerId: b.payerId, billMonths: [...b.billMonths].sort(), serviceIds: b.serviceIds, dueDay: b.dueDay ?? null, reason: b.reason, createdById: r.actor.id } });
        await this.record(tx, r, 'FINANCE_CONTRACT_CHANGED', contract.id, { contract, version }, old, b.reason);
        return { contract: contractView(contract), version: { revision: version.revision, payerId: version.payerId, billMonths: version.billMonths, serviceIds: version.serviceIds, dueDay: version.dueDay } };
    }
    async contract(r: AuthRequest, b: D.FinanceContractBody, id?: string) { return this.command(r, 'CONTRACT:' + id, b, id ? 'approve' : 'write', (tx, a) => this.makeContract(tx, r, b, a, id)); }
    async contractState(r: AuthRequest, id: string, b: D.FinanceContractStateBody) {
        return this.command(r, 'CONTRACT_STATE:' + id, b, 'approve', async (tx, a) => {
            const old = await tx.financeContract.findFirst({ where: { id, schoolId: r.actor.schoolId } });
            if (!old)
                throw new NotFoundException();
            if (old.version !== b.version || old.status === b.status)
                throw new FinanceError('FINANCE_STALE');
            const v = await tx.financeContractVersion.findFirstOrThrow({ where: { contractId: id }, orderBy: { revision: 'desc' } });
            if (b.status === 'ACTIVE') {
                await this.makeContract(tx, r, { ...b, studentId: old.studentId, academicYearId: old.academicYearId, payerId: v.payerId, billMonths: v.billMonths, serviceIds: v.serviceIds, ...(v.dueDay ? { dueDay: v.dueDay } : {}) }, a, id);
                const c = await tx.financeContract.update({ where: { id }, data: { status: 'ACTIVE' } });
                await this.record(tx, r, 'FINANCE_CONTRACT_CHANGED', id, c, old, b.reason);
                return contractView(c);
            }
            const c = await tx.financeContract.update({ where: { id, version: b.version }, data: { status: b.status, version: { increment: 1 } } });
            await tx.financeContractVersion.create({ data: { schoolId: c.schoolId, contractId: id, revision: c.version + 1, payerId: v.payerId, billMonths: v.billMonths, serviceIds: v.serviceIds, dueDay: v.dueDay, reason: b.reason, createdById: r.actor.id } });
            await this.record(tx, r, 'FINANCE_CONTRACT_CHANGED', id, c, old, b.reason);
            return contractView(c);
        });
    }
    async makeDiscount(tx: Tx, r: AuthRequest, b: D.FinanceDiscountBody, id?: string) {
        const c = await tx.financeContract.findFirst({ where: { id: b.contractId, schoolId: r.actor.schoolId } });
        if (!c)
            throw new NotFoundException();
        const cv = await tx.financeContractVersion.findFirstOrThrow({ where: { contractId: c.id }, orderBy: { revision: 'desc' } });
        if (!cv.serviceIds.includes(b.serviceId) || b.fromMonth > b.toMonth)
            throw new FinanceError('FINANCE_DISCOUNT', 400);
        const value = money(b.value, true);
        if (b.kind === 'PERCENT' && value.gt(100))
            throw new FinanceError('FINANCE_DISCOUNT', 400);
        await this.openPeriod(tx, r, id ? todayDate() : monthDate(b.fromMonth));
        const old = id ? await tx.financeDiscount.findFirst({ where: { id, schoolId: r.actor.schoolId } }) : null;
        if (id && !old)
            throw new NotFoundException();
        if (old && (old.version !== b.version || old.contractId !== b.contractId || old.serviceId !== b.serviceId))
            throw new FinanceError('FINANCE_STALE');
        if ((b.active ?? true) && await tx.financeDiscount.count({ where: { schoolId: r.actor.schoolId, contractId: c.id, serviceId: b.serviceId, active: true, startMonth: { lt: afterMonth(b.toMonth) }, endMonth: { gt: monthDate(b.fromMonth) }, ...(id ? { id: { not: id } } : {}) } }))
            throw new FinanceError('FINANCE_DISCOUNT');
        const data = { kind: b.kind, value, startMonth: monthDate(b.fromMonth), endMonth: afterMonth(b.toMonth), active: b.active ?? true, reason: b.reason };
        const row = old ? await tx.financeDiscount.update({ where: { id: old.id, version: b.version }, data: { ...data, version: { increment: 1 } } }) : await tx.financeDiscount.create({ data: { ...data, schoolId: r.actor.schoolId, contractId: c.id, serviceId: b.serviceId, createdById: r.actor.id } });
        await this.record(tx, r, 'FINANCE_DISCOUNT_CHANGED', row.id, row, old, b.reason);
        return discountView(row);
    }
    async discount(r: AuthRequest, b: D.FinanceDiscountBody, id?: string) { return this.command(r, 'DISCOUNT:' + id, b, 'approve', tx => this.makeDiscount(tx, r, b, id)); }
    async pricing(tx: Tx, r: AuthRequest, contractId: string, month: string) {
        const c = await tx.financeContract.findFirst({ where: { id: contractId, schoolId: r.actor.schoolId, status: 'ACTIVE' } });
        if (!c)
            throw new FinanceError('FINANCE_CONTRACT', 400);
        if (!await tx.academicYear.count({ where: { id: c.academicYearId, schoolId: r.actor.schoolId, status: { notIn: ['CLOSED', 'ARCHIVED'] } } }))
            throw new FinanceError('FINANCE_CONTRACT', 400);
        const v = await tx.financeContractVersion.findFirstOrThrow({ where: { contractId }, orderBy: { revision: 'desc' } });
        if (!v.billMonths.includes(month))
            throw new FinanceError('FINANCE_CONTRACT', 400);
        await this.payer(tx, r, c.studentId, v.payerId);
        const policy = await tx.financePolicy.findUnique({ where: { schoolId: r.actor.schoolId } }), services = await tx.financeService.findMany({ where: { schoolId: r.actor.schoolId, id: { in: v.serviceIds }, active: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
        if (services.length !== v.serviceIds.length)
            throw new FinanceError('FINANCE_CONTRACT', 400);
        const enrollment = await tx.classEnrollment.findFirst({where:{schoolId:r.actor.schoolId,studentId:c.studentId,schoolClass:{academicYearId:c.academicYearId},startDate:{lt:afterMonth(month)},endDate:{gt:monthDate(month)}},select:{schoolClass:{select:{grade:true}}},orderBy:{startDate:'desc'}});
        const tariffs = await tx.financeTariff.findMany({ where: { schoolId: r.actor.schoolId, serviceId: { in: v.serviceIds }, startMonth: { lte: monthDate(month) } }, orderBy: [{ startMonth: 'desc' }, { revision: 'desc' }], take: 1001 });
        cap(tariffs, 1000);
        const discounts = await tx.financeDiscount.findMany({ where: { schoolId: r.actor.schoolId, contractId, active: true, startMonth: { lte: monthDate(month) }, endMonth: { gt: monthDate(month) } } });
        const lines = services.map(s => {
            const t = tariffs.find(x => x.serviceId === s.id && (!x.endMonth || x.endMonth > monthDate(month)) && (enrollment ? x.grades.includes(enrollment.schoolClass.grade) : x.grades.length===11)), d = discounts.find(x => x.serviceId === s.id);
            if (!t)
                throw new FinanceError('FINANCE_TARIFF', 400);
            const values = discounted(t.amount, d?.kind, d?.value);
            return { serviceId: s.id, name: s.name, tariffId: t.id, discountId: d?.id || null, discountVersion: d?.version ?? null, base: textMoney(values.base), discount: textMoney(values.discount), total: textMoney(values.total) };
        });
        return { contract: c, version: v, lines, total: sum(lines.map(x => x.total)), dueDate: dueDate(month, v.dueDay ?? policy?.dueDay ?? 5), hash: fingerprint({ contractVersion: v.id, lines, dueDay: v.dueDay ?? policy?.dueDay ?? 5, policyVersion: policy?.dueDayVersion ?? 0 }) };
    }
    async post(tx: Tx, r: AuthRequest, input: {
        studentId: string;
        walletId?: string | null;
        kind: string;
        amount: Prisma.Decimal;
        debtDelta: Prisma.Decimal;
        advanceDelta: Prisma.Decimal;
        invoiceDelta?: Prisma.Decimal;
        cashDelta?: Prisma.Decimal;
        invoiceId?: string;
        sourceId?: string;
        approvalId?: string;
        receiptNumber?: string;
        payerName?: string;
        paidAt?: Date;
        method?: string;
        reference?: string;
        note?: string;
    }, reason: string) {
        const paidAt = input.paidAt ?? todayDate();
        if (paidAt > todayDate())
            throw new FinanceError('FINANCE_INPUT', 400);
        await this.openPeriod(tx, r, paidAt);
        const walletId = input.walletId ?? (input.sourceId ? (await tx.financeOperation.findFirst({where:{id:input.sourceId,schoolId:r.actor.schoolId},select:{walletId:true}}))?.walletId : null);
        if(walletId){
            const wallet=await tx.financeWallet.findFirst({where:{id:walletId,schoolId:r.actor.schoolId,active:true}});if(!wallet)throw new NotFoundException();
            if(paidAt<wallet.openingDate)throw new FinanceError('FINANCE_INPUT',400);
            if(input.cashDelta?.gt(0)&&((wallet.kind==='CASH')!==(input.method==='CASH')))throw new FinanceError('FINANCE_INPUT',400);
            if(input.cashDelta?.lt(0)){
                for(const end of [paidAt,todayDate()]){
                    const [ops,entries]=await Promise.all([tx.financeOperation.aggregate({where:{schoolId:r.actor.schoolId,walletId,paidAt:{lte:end}},_sum:{cashDelta:true}}),tx.financeCashEntry.aggregate({where:{schoolId:r.actor.schoolId,walletId,date:{lte:end}},_sum:{amount:true}})]);
                    if(wallet.opening.add(ops._sum.cashDelta??0).add(entries._sum.amount??0).add(input.cashDelta).lt(0))throw new FinanceError('FINANCE_BALANCE',400);
                }
            }
        }
        if(walletId&&input.kind==='PAYMENT')await financeBankReference(tx,r.actor.schoolId,walletId,input.reference);
        const op = await tx.financeOperation.create({ data: { ...input, walletId, schoolId: r.actor.schoolId, actorId: r.actor.id, invoiceDelta: input.invoiceDelta ?? zero(), cashDelta: input.cashDelta ?? zero(), paidAt } });
        await this.record(tx, r, 'FINANCE_POSTED', op.id, op, undefined, reason);
        return op;
    }
    async invoiceState(tx: Tx, r: AuthRequest, id: string) {
        const i = await tx.financeInvoice.findFirst({ where: { id, schoolId: r.actor.schoolId } });
        if (!i)
            throw new NotFoundException();
        const [paid, adjust] = await Promise.all([tx.financeAllocation.aggregate({ where: { invoiceId: id }, _sum: { amount: true } }), tx.financeOperation.aggregate({ where: { invoiceId: id, kind: 'ADJUSTMENT' }, _sum: { invoiceDelta: true } })]);
        const net = i.total.plus(adjust._sum.invoiceDelta ?? 0), allocated = new Prisma.Decimal(paid._sum.amount ?? 0);
        return { invoice: i, net, allocated, balance: i.status === 'ISSUED' ? net.minus(allocated) : zero() };
    }
    async fundingState(tx: Tx, r: AuthRequest, id: string) {
        const root = await tx.financeOperation.findFirst({ where: { id, schoolId: r.actor.schoolId, kind: { in: ['PAYMENT', 'OPENING'] } } });
        if (!root)
            throw new NotFoundException();
        const [alloc, returned, reverse] = await Promise.all([tx.financeAllocation.aggregate({ where: { fundingId: id }, _sum: { amount: true } }), tx.financeOperation.aggregate({ where: { sourceId: id, kind: { in: ['REFUND', 'REVERSE'] } }, _sum: { amount: true } }), tx.financeOperation.count({ where: { sourceId: id, kind: 'REVERSE' } })]);
        const original = root.kind === 'PAYMENT' ? root.amount : root.advanceDelta, allocated = new Prisma.Decimal(alloc._sum.amount ?? 0), returnedAmount = new Prisma.Decimal(returned._sum.amount ?? 0);
        return { root, original, allocated, returned: returnedAmount, reversed: reverse > 0, available: original.minus(allocated).minus(returnedAmount) };
    }
    async allocateMoney(tx: Tx, r: AuthRequest, fundingId: string, items: D.FinanceAllocationItem[], reason: string) {
        if (!items.length)
            return null;
        if (new Set(items.map(x => x.invoiceId)).size !== items.length)
            throw new FinanceError('FINANCE_INPUT', 400);
        const f = await this.fundingState(tx, r, fundingId), total = sum(items.map(x => money(x.amount)));
        if (f.reversed || total.gt(f.available))
            throw new FinanceError('FINANCE_BALANCE', 400);
        for (const item of items) {
            const i = await this.invoiceState(tx, r, item.invoiceId);
            if (i.invoice.studentId !== f.root.studentId || i.invoice.status !== 'ISSUED' || money(item.amount).gt(i.balance))
                throw new FinanceError('FINANCE_BALANCE', 400);
        }
        const op = await this.post(tx, r, { studentId: f.root.studentId, kind: 'ALLOCATE', sourceId: fundingId, amount: total, debtDelta: total.neg(), advanceDelta: total.neg() }, reason);
        await tx.financeAllocation.createMany({ data: items.map(item => ({ id: randomUUID(), schoolId: r.actor.schoolId, studentId: f.root.studentId, fundingId, invoiceId: item.invoiceId, operationId: op.id, amount: money(item.amount) })) });
        return op;
    }
    async unallocate(tx: Tx, r: AuthRequest, op: FinanceOperation, amount: Prisma.Decimal, filter: {
        invoiceId?: string;
        fundingId?: string;
    }) {
        let remaining = amount;
        const rows = await tx.financeAllocation.findMany({ where: { schoolId: r.actor.schoolId, studentId: op.studentId, amount: { gt: 0 }, ...filter }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: 1001 });
        cap(rows, 1000);
        const reversals = await tx.financeAllocation.groupBy({ by: ['reversalOfId'], where: { reversalOfId: { in: rows.map(x => x.id) } }, _sum: { amount: true } }), data: Prisma.FinanceAllocationCreateManyInput[] = [];
        for (const row of rows) {
            if (remaining.isZero())
                break;
            const live = row.amount.plus(reversals.find(x => x.reversalOfId === row.id)?._sum.amount ?? 0), part = Prisma.Decimal.min(live, remaining);
            if (part.lte(0))
                continue;
            data.push({ id: randomUUID(), schoolId: r.actor.schoolId, studentId: op.studentId, invoiceId: row.invoiceId, fundingId: row.fundingId, operationId: op.id, reversalOfId: row.id, amount: part.neg() });
            remaining = remaining.minus(part);
        }
        if (!remaining.isZero())
            throw new FinanceError('FINANCE_BALANCE', 400);
        if (data.length)
            await tx.financeAllocation.createMany({ data });
    }
    async generate(r: AuthRequest, b: D.FinanceGenerateBody) {
        return this.command(r, 'GENERATE', b, 'write', async (tx) => {
            await this.openPeriod(tx, r, monthDate(b.month));
            const rows = [];
            for (const contractId of b.contractIds) {
                const p = await this.pricing(tx, r, contractId, b.month);
                if (p.total.gt('999999999999.99'))
                    throw new FinanceError('FINANCE_AMOUNT', 400);
                const old = await tx.financeInvoice.findFirst({ where: { schoolId: r.actor.schoolId, contractId, period: monthDate(b.month), status: { not: 'CANCELLED' } } });
                if (old?.status === 'ISSUED') {
                    rows.push({ id: old.id, number: old.number, status: old.status, version: old.version, total: textMoney(old.total) });
                    continue;
                }
                const data = { total: p.total, lines: json(p.lines), pricingHash: p.hash, dueDate: p.dueDate };
                const i = old ? await tx.financeInvoice.update({ where: { id: old.id, version: old.version }, data: { ...data, version: { increment: 1 } } }) : await tx.financeInvoice.create({ data: { ...data, schoolId: r.actor.schoolId, studentId: p.contract.studentId, contractId, period: monthDate(b.month), number: await this.number(tx, r, 'HF') } });
                await this.record(tx, r, 'FINANCE_INVOICE_DRAFTED', i.id, i, old, b.reason);
                rows.push({ id: i.id, number: i.number, status: i.status, version: i.version, total: textMoney(i.total) });
            }
            return { items: rows };
        });
    }
    async issue(r: AuthRequest, b: D.FinanceIssueBody) {
        return this.command(r, 'ISSUE', b, 'write', async (tx) => {
            if (new Set(b.invoices.map(x => x.id)).size !== b.invoices.length)
                throw new FinanceError('FINANCE_INPUT', 400);
            const rows = [];
            for (const item of b.invoices) {
                const i = await tx.financeInvoice.findFirst({ where: { id: item.id, schoolId: r.actor.schoolId } });
                if (!i)
                    throw new NotFoundException();
                if (i.version !== item.version || i.status !== 'DRAFT' || !i.contractId)
                    throw new FinanceError('FINANCE_STALE');
                await this.openPeriod(tx, r, i.period);
                const price = await this.pricing(tx, r, i.contractId, monthOf(i.period));
                if (price.hash !== i.pricingHash)
                    throw new FinanceError('FINANCE_STALE');
                const next = await tx.financeInvoice.update({ where: { id: i.id, version: item.version }, data: { status: 'ISSUED', issuedAt: new Date(), version: { increment: 1 } } });
                await this.post(tx, r, { studentId: i.studentId, kind: 'INVOICE', invoiceId: i.id, amount: i.total, invoiceDelta: i.total, debtDelta: i.total, advanceDelta: zero() }, b.reason);
                await this.record(tx, r, 'FINANCE_INVOICE_ISSUED', i.id, next, i, b.reason);
                rows.push({ id: i.id, version: next.version });
            }
            return { items: rows };
        });
    }
    private protectPaymentText(b: Pick<D.FinancePaymentBody, 'payerName' | 'reference' | 'note' | 'reason'>) {
        // Card data never enters the ledger, drafts, request audit, or receipt.
        const possibleCardNumber = /(?:^|[^0-9])(?:[0-9][ -]?){12,18}[0-9](?=$|[^0-9])/;
        if ([b.payerName, b.reference, b.note, b.reason].some(value => possibleCardNumber.test(value)))
            throw new FinanceError('FINANCE_CARD_NUMBER', 400);
    }
    async confirmedPayment(tx: Tx, r: AuthRequest, b: D.FinancePaymentBody) {
        this.protectPaymentText(b);
        await this.pupil(tx, r, b.studentId);
        const amount = money(b.amount), date = dateOnly(b.date);
        if (date > todayDate())
            throw new FinanceError('FINANCE_INPUT', 400);
        if (b.method !== 'CASH' && b.reference.length < 3)
            throw new FinanceError('FINANCE_REFERENCE', 400);
        const root = await this.post(tx, r, { studentId: b.studentId, walletId:b.walletId, kind: 'PAYMENT', amount, paidAt: date, payerName: b.payerName, method: b.method, reference: b.reference, note: b.note, receiptNumber: await this.number(tx, r, 'KV'), cashDelta: amount, debtDelta: zero(), advanceDelta: amount }, b.reason);
        await this.allocateMoney(tx, r, root.id, b.allocations, b.reason);
        return { id: root.id, receiptNumber: root.receiptNumber, status: 'CONFIRMED', amount: textMoney(root.amount) };
    }
    async payment(r: AuthRequest, b: D.FinancePaymentBody) {
        this.protectPaymentText(b);
        return this.command(r, 'PAYMENT', b, 'write', async (tx) => {
            if (b.confirmed)
                return this.confirmedPayment(tx, r, b);
            if (b.allocations.length)
                throw new FinanceError('FINANCE_INPUT', 400);
            await this.pupil(tx, r, b.studentId);
            const draft = await tx.financePaymentDraft.create({ data: { schoolId: r.actor.schoolId, studentId: b.studentId, payerName: b.payerName, amount: money(b.amount), paidAt: dateOnly(b.date), method: b.method, reference: b.reference, note: b.note, createdById: r.actor.id } });
            await this.record(tx, r, 'FINANCE_PAYMENT_DRAFTED', draft.id, draft, undefined, b.reason);
            return { id: draft.id, status: 'DRAFT', version: draft.version, amount: textMoney(draft.amount) };
        });
    }
    async paymentDraft(r: AuthRequest, id: string, b: D.FinanceDraftBody) {
        return this.command(r, 'PAYMENT_DRAFT:' + id, b, 'write', async (tx) => {
            const draft = await tx.financePaymentDraft.findFirst({ where: { id, schoolId: r.actor.schoolId } });
            if (!draft)
                throw new NotFoundException();
            if (draft.status !== 'DRAFT' || draft.version !== b.version)
                throw new FinanceError('FINANCE_STALE');
            let result: {
                id: string;
                receiptNumber: string | null;
                status: string;
                amount: string;
            } | null = null;
            if (b.action === 'CONFIRM')
                result = await this.confirmedPayment(tx, r, { ...b, studentId: draft.studentId, payerName: draft.payerName, amount: textMoney(draft.amount), date: dateStamp(draft.paidAt), method: draft.method, reference: draft.reference, note: draft.note, confirmed: true, allocations: b.allocations });
            else if (b.allocations.length)
                throw new FinanceError('FINANCE_INPUT', 400);
            const next = await tx.financePaymentDraft.update({ where: { id, version: b.version }, data: { status: result ? 'CONFIRMED' : 'CANCELLED', operationId: result?.id ?? null, version: { increment: 1 } } });
            await this.record(tx, r, 'FINANCE_PAYMENT_DRAFT_CHANGED', id, next, draft, b.reason);
            return result || { id, status: next.status, version: next.version };
        });
    }
    async allocate(r: AuthRequest, b: D.FinanceAllocateBody) { return this.command(r, 'ALLOCATE', b, 'write', async (tx) => { const op = await this.allocateMoney(tx, r, b.fundingId, b.allocations, b.reason); return { id: op!.id }; }); }
    async adjustment(tx: Tx, r: AuthRequest, b: D.FinanceAdjustmentBody, approvalId?: string) {
        const state = await this.invoiceState(tx, r, b.invoiceId), i = state.invoice;
        if (i.status !== 'ISSUED')
            throw new FinanceError('FINANCE_STALE');
        await this.openPeriod(tx, r, i.period);
        const amount = money(b.amount), delta = b.direction === 'INCREASE' ? amount : amount.neg(), net = state.net.plus(delta);
        if (net.lt(0) || net.gt('999999999999.99'))
            throw new FinanceError('FINANCE_BALANCE', 400);
        const excess = Prisma.Decimal.max(zero(), state.allocated.minus(net));
        const op = await this.post(tx, r, { studentId: i.studentId, kind: 'ADJUSTMENT', invoiceId: i.id, approvalId, amount, invoiceDelta: delta, debtDelta: delta.plus(excess), advanceDelta: excess }, b.reason);
        if (excess.gt(0))
            await this.unallocate(tx, r, op, excess, { invoiceId: i.id });
        return { id: op.id, net: textMoney(net), returnedToAdvance: textMoney(excess) };
    }
    async cancelInvoice(tx: Tx, r: AuthRequest, b: D.FinanceTargetBody, approvalId?: string) {
        const state = await this.invoiceState(tx, r, b.invoiceId), i = state.invoice;
        await this.openPeriod(tx, r, i.period);
        if (i.status === 'CANCELLED')
            throw new FinanceError('FINANCE_STALE');
        if (i.kind === 'OPENING')
            throw new FinanceError('FINANCE_APPROVAL', 400);
        if (i.status === 'ISSUED') {
            const op = await this.post(tx, r, { studentId: i.studentId, kind: 'CANCEL_INVOICE', invoiceId: i.id, approvalId, amount: state.net, invoiceDelta: state.net.neg(), debtDelta: state.balance.neg(), advanceDelta: state.allocated }, b.reason);
            if (state.allocated.gt(0))
                await this.unallocate(tx, r, op, state.allocated, { invoiceId: i.id });
        }
        const next = await tx.financeInvoice.update({ where: { id: i.id, version: i.version }, data: { status: 'CANCELLED', version: { increment: 1 } } });
        await this.record(tx, r, 'FINANCE_INVOICE_CANCELLED', i.id, next, i, b.reason);
        return { id: i.id, version: next.version };
    }
    async reverse(tx: Tx, r: AuthRequest, b: D.FinanceSourceBody, approvalId?: string) {
        const f = await this.fundingState(tx, r, b.sourceId);
        if (f.root.kind !== 'PAYMENT' || f.reversed || !f.returned.isZero())
            throw new FinanceError('FINANCE_BALANCE', 400);
        const op = await this.post(tx, r, { studentId: f.root.studentId, kind: 'REVERSE', sourceId: f.root.id, approvalId, amount: f.original, cashDelta: f.original.neg(), debtDelta: f.allocated, advanceDelta: f.available.neg() }, b.reason);
        if (f.allocated.gt(0))
            await this.unallocate(tx, r, op, f.allocated, { fundingId: f.root.id });
        return { id: op.id, sourceId: f.root.id };
    }
    reverseAccountantPayment(r: AuthRequest, b: D.FinanceSourceBody) {
        if (r.actor.role !== 'ACCOUNTANT' || !financeAreaAllowed(r, 'refunds', 'create'))
            throw new ForbiddenException();
        return this.command(r, 'ACCOUNTANT_REVERSE', b, 'write', (tx) => this.reverse(tx, r, b));
    }
    async opening(tx: Tx, r: AuthRequest, b: D.FinanceOpeningBody, approvalId?: string) {
        await this.pupil(tx, r, b.studentId);
        if (await tx.financeOperation.count({ where: { schoolId: r.actor.schoolId, studentId: b.studentId } }) || await tx.financeInvoice.count({ where: { schoolId: r.actor.schoolId, studentId: b.studentId } }))
            throw new FinanceError('FINANCE_OPENING', 400);
        const debt = money(b.debt, true), advance = money(b.advance, true), date = dateOnly(b.date);
        if (debt.plus(advance).lte(0) || debt.plus(advance).gt('999999999999.99') || date > todayDate())
            throw new FinanceError('FINANCE_AMOUNT', 400);
        await this.openPeriod(tx, r, date);
        const invoice = await tx.financeInvoice.create({ data: { schoolId: r.actor.schoolId, studentId: b.studentId, kind: 'OPENING', number: await this.number(tx, r, 'BQ'), period: monthDate(monthOf(date)), dueDate: date, total: debt, status: 'ISSUED', issuedAt: new Date(), lines: json([{ name: 'Tasdiqlangan boshlang‘ich qarz', total: textMoney(debt) }]), pricingHash: fingerprint(b) } });
        const op = await this.post(tx, r, { studentId: b.studentId, kind: 'OPENING', invoiceId: invoice.id, approvalId, amount: debt.plus(advance), debtDelta: debt, advanceDelta: advance, paidAt: date }, b.reason);
        await this.record(tx, r, 'FINANCE_OPENING_RECORDED', invoice.id, invoice, undefined, b.reason);
        return { id: op.id, invoiceId: invoice.id };
    }
    validatedApproval(b: D.FinanceApprovalBody) {
        if ('key' in b.data || 'reason' in b.data)
            throw new FinanceError('FINANCE_INPUT', 400);
        const C = payloadClasses[b.kind as keyof typeof payloadClasses] as new () => D.FinanceCommand;
        if (!C)
            throw new FinanceError('FINANCE_INPUT', 400);
        const data = plainToInstance(C, { ...b.data, key: b.key, reason: b.reason });
        if (validateSync(data, { whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true }).length)
            throw new FinanceError('FINANCE_INPUT', 400);
        const { key, reason, ...clean } = data;
        return clean as Record<string, any>;
    }
    async approvalContext(tx: Tx, r: AuthRequest, b: D.FinanceApprovalBody, data: Record<string, any>) {
        let studentId: string | undefined, targetId = b.targetId;
        if (b.kind === 'TARIFF') {
            if (targetId || !await tx.financeService.count({ where: { id: data.serviceId, schoolId: r.actor.schoolId, active: true } }))
                throw new NotFoundException();
            money(data.amount, true);
        }
        if (b.kind === 'CONTRACT') {
            if (!targetId)
                throw new FinanceError('FINANCE_CONTRACT', 400);
            const c = await tx.financeContract.findFirst({ where: { id: targetId, schoolId: r.actor.schoolId } });
            if (!c)
                throw new NotFoundException();
            if (c.version !== data.version || c.studentId !== data.studentId || c.academicYearId !== data.academicYearId)
                throw new FinanceError('FINANCE_STALE');
            await this.validateContract(tx, r, data as D.FinanceContractBody);
            studentId = c.studentId;
        }
        if (b.kind === 'DISCOUNT') {
            if (data.documented && !data.attachmentId)
                throw new FinanceError('FINANCE_DOCUMENT_REQUIRED', 400);
            if (data.attachmentId && !await tx.financeAttachment.count({ where: {
                id: data.attachmentId, authorId: r.actor.id, schoolId: r.actor.schoolId,
                createdAt: { gte: new Date(Date.now()-86400000) },
            } })) throw new NotFoundException();
            const c = await tx.financeContract.findFirst({ where: { id: data.contractId, schoolId: r.actor.schoolId } });
            if (!c)
                throw new NotFoundException();
            if (targetId && !await tx.financeDiscount.count({ where: { id: targetId, schoolId: r.actor.schoolId, contractId: c.id, serviceId: data.serviceId, version: data.version } }))
                throw new FinanceError('FINANCE_STALE');
            const v = money(data.value, true);
            if (data.kind === 'PERCENT' && v.gt(100) || data.fromMonth > data.toMonth)
                throw new FinanceError('FINANCE_DISCOUNT', 400);
            studentId = c.studentId;
        }
        if (['ADJUSTMENT', 'CANCEL_INVOICE'].includes(b.kind)) {
            const i = await this.invoiceState(tx, r, data.invoiceId);
            if (targetId && targetId !== i.invoice.id)
                throw new FinanceError('FINANCE_INPUT', 400);
            targetId = i.invoice.id;
            studentId = i.invoice.studentId;
            if (b.kind === 'ADJUSTMENT')
                money(data.amount);
        }
        if (['REFUND', 'REVERSE'].includes(b.kind)) {
            const f = await this.fundingState(tx, r, data.sourceId);
            if (targetId && targetId !== f.root.id)
                throw new FinanceError('FINANCE_INPUT', 400);
            targetId = f.root.id;
            studentId = f.root.studentId;
            if (f.reversed || b.kind === 'REFUND' && money(data.amount).gt(f.original.minus(f.returned)) || b.kind === 'REVERSE' && (f.root.kind !== 'PAYMENT' || !f.returned.isZero()))
                throw new FinanceError('FINANCE_BALANCE', 400);
        }
        if (b.kind === 'OPENING') {
            if (targetId)
                throw new FinanceError('FINANCE_INPUT', 400);
            await this.pupil(tx, r, data.studentId);
            studentId = data.studentId;
            money(data.debt, true);
            money(data.advance, true);
        }
        return { studentId, targetId };
    }
    async request(r: AuthRequest, b: D.FinanceApprovalBody) {
        return this.command(r, 'REQUEST', b, b.approveNow ? 'approve' : 'write', async (tx, a) => {
            if (await tx.financeApproval.count({ where: { schoolId: r.actor.schoolId, createdById: r.actor.id, status: 'PENDING' } }) >= 100)
                throw new FinanceError('FINANCE_LIMIT', 400);
            const data = this.validatedApproval(b), context = await this.approvalContext(tx, r, b, data);
            const row = await tx.financeApproval.create({ data: { schoolId: r.actor.schoolId, kind: b.kind, ...context, attachmentId: b.kind === 'DISCOUNT' ? data.attachmentId : undefined, payload: json(data), reason: b.reason, createdById: r.actor.id } });
            await this.record(tx, r, 'FINANCE_APPROVAL_REQUESTED', row.id, row, undefined, b.reason);
            if (b.approveNow)
                return this.decideWithin(tx, r, row.id, { key: b.key, version: row.version, reason: b.reason, action: 'APPROVE' }, a);
            return { approval: approvalView(row) };
        });
    }
    async decideWithin(tx: Tx, r: AuthRequest, id: string, b: D.FinanceDecisionBody, a: Access) {
        if (!a.approve)
            throw new ForbiddenException();
        const old = await tx.financeApproval.findFirst({ where: { id, schoolId: r.actor.schoolId } });
        if (!old || !financeApprovalAllowed(r, old.kind, 'approve'))
            throw new NotFoundException();
        if (r.actor.role !== 'DIRECTOR' && ['TARIFF', 'DISCOUNT'].includes(old.kind) &&
            await tx.user.count({ where: { id: old.createdById, schoolId: r.actor.schoolId, role: 'ACCOUNTANT' } }))
            throw new ForbiddenException();
        if (old.version !== b.version || old.status !== 'PENDING')
            throw new FinanceError('FINANCE_STALE');
        let next = await tx.financeApproval.update({ where: { id, version: b.version }, data: { status: b.action === 'APPROVE' ? 'APPROVED' : 'REJECTED', decidedById: r.actor.id, decidedAt: new Date(), decisionReason: b.reason, version: { increment: 1 } } });
        await this.record(tx, r, 'FINANCE_APPROVAL_DECIDED', id, next, old, b.reason);
        if (next.status === 'REJECTED' || next.kind === 'REFUND')
            return { approval: approvalView(next) };
        const body = { ...(next.payload as Record<string, unknown>), key: b.key, reason: next.reason };
        let applied: unknown;
        if (next.kind === 'TARIFF')
            applied = await this.makeTariff(tx, r, body as D.FinanceTariffBody);
        else if (next.kind === 'DISCOUNT')
            applied = await this.makeDiscount(tx, r, body as D.FinanceDiscountBody, next.targetId ?? undefined);
        else if (next.kind === 'CONTRACT')
            applied = await this.makeContract(tx, r, body as D.FinanceContractBody, a, next.targetId!);
        else if (next.kind === 'ADJUSTMENT')
            applied = await this.adjustment(tx, r, body as D.FinanceAdjustmentBody, next.id);
        else if (next.kind === 'CANCEL_INVOICE')
            applied = await this.cancelInvoice(tx, r, body as D.FinanceTargetBody, next.id);
        else if (next.kind === 'REVERSE')
            applied = await this.reverse(tx, r, body as D.FinanceSourceBody, next.id);
        else if (next.kind === 'OPENING')
            applied = await this.opening(tx, r, body as D.FinanceOpeningBody, next.id);
        else
            throw new FinanceError('FINANCE_INPUT', 400);
        const previous = next;
        next = await tx.financeApproval.update({ where: { id, version: next.version }, data: { status: 'EXECUTED', executedAt: new Date(), version: { increment: 1 } } });
        await this.record(tx, r, 'FINANCE_APPROVAL_EXECUTED', id, next, previous, b.reason);
        return { approval: approvalView(next), applied };
    }
    async decide(r: AuthRequest, id: string, b: D.FinanceDecisionBody) {
        return this.command(r, 'DECIDE:' + id, b, 'approve', (tx, a) => this.decideWithin(tx, r, id, b, a), undefined,
            hasScopedFinance(r) ? async tx => {
                const row = await tx.financeApproval.findFirst({ where: { id, schoolId: r.actor.schoolId }, select: { kind: true } });
                if (!row || !financeApprovalAllowed(r, row.kind, 'approve')) throw new NotFoundException();
            } : undefined);
    }
    async execute(r: AuthRequest, id: string, b: D.FinanceExecuteBody) {
        return this.command(r, 'EXECUTE:' + id, b, 'write', async (tx) => {
            const approval = await tx.financeApproval.findFirst({ where: { id, schoolId: r.actor.schoolId } });
            if (!approval || !financeApprovalAllowed(r, approval.kind, 'update'))
                throw new NotFoundException();
            if (approval.version !== b.version || approval.status !== 'APPROVED' || approval.kind !== 'REFUND' ||
                await tx.cashierPayout.count({where:{approvalId:id,status:{not:'RETURNED'}}}))
                throw new FinanceError('FINANCE_APPROVAL');
            return this.executeRefundWithin(tx,r,approval,b);
        });
    }
    async executeRefundWithin(tx:Tx,r:AuthRequest,approval:FinanceApproval,b:Pick<D.FinanceExecuteBody,'version'|'method'|'reference'|'reason'>,walletId?:string) {
        const id=approval.id;
        const data = approval.payload as Record<string, string>, f = await this.fundingState(tx, r, data.sourceId), amount = money(data.amount);
        if (f.reversed || amount.gt(f.original.minus(f.returned)))
            throw new FinanceError('FINANCE_BALANCE', 400);
        const unallocated = Prisma.Decimal.max(zero(), amount.minus(f.available));
        const op = await this.post(tx, r, { studentId: f.root.studentId, kind: 'REFUND', sourceId: f.root.id, approvalId: id, amount, walletId, method: b.method, reference: b.reference, payerName: f.root.payerName, cashDelta: amount.neg(), debtDelta: unallocated, advanceDelta: unallocated.minus(amount) }, approval.reason);
        if (unallocated.gt(0))
            await this.unallocate(tx, r, op, unallocated, { fundingId: f.root.id });
        const next = await tx.financeApproval.update({ where: { id, version: b.version }, data: { status: 'EXECUTED', executedAt: new Date(), version: { increment: 1 } } });
        await this.record(tx, r, 'FINANCE_APPROVAL_EXECUTED', id, { approval: next, reference: b.reference, method: b.method, operationId: op.id }, approval, b.reason);
        return { id: op.id, approval: approvalView(next), reopenedDebt: textMoney(unallocated) };
    }
    async period(r: AuthRequest, b: D.FinancePeriodBody) {
        return this.command(r, 'PERIOD', b, 'approve', async (tx) => {
            if (b.action === 'REOPEN' && await tx.financePeriod.count({ where: { schoolId: r.actor.schoolId, month: { gt: monthDate(b.month) }, closedAt: { not: null } } }))
                throw new FinanceError('FINANCE_CLOSED');
            if (b.month > monthOf(todayDate()))
                throw new FinanceError('FINANCE_INPUT', 400);
            const where = { schoolId_month: { schoolId: r.actor.schoolId, month: monthDate(b.month) } }, old = await tx.financePeriod.findUnique({ where });
            if ((old?.version ?? 0) !== b.version || (b.action === 'CLOSE') === Boolean(old?.closedAt))
                throw new FinanceError('FINANCE_STALE');
            if (b.action === 'CLOSE' && await tx.financeInvoice.count({ where: { schoolId: r.actor.schoolId, period: monthDate(b.month), status: 'DRAFT' } }))
                throw new FinanceError('FINANCE_DRAFTS');
            const balances = await tx.financeOperation.aggregate({ where: { schoolId: r.actor.schoolId, paidAt: { lt: afterMonth(b.month) } }, _sum: { debtDelta: true, advanceDelta: true, cashDelta: true }, _count: { id: true } });
            const [entries,accounts]=await Promise.all([tx.financeCashEntry.aggregate({where:{schoolId:r.actor.schoolId,date:{lt:afterMonth(b.month)}},_sum:{amount:true}}),tx.financeWallet.aggregate({where:{schoolId:r.actor.schoolId,openingDate:{lt:afterMonth(b.month)}},_sum:{opening:true}})]);
            const snapshot = { actualBalance:textMoney(new Prisma.Decimal(balances._sum.cashDelta??0).add(entries._sum.amount??0).add(accounts._sum.opening??0)), debt: textMoney(balances._sum.debtDelta ?? 0), advance: textMoney(balances._sum.advanceDelta ?? 0), cash: textMoney(balances._sum.cashDelta ?? 0), operations: balances._count.id, asOf: dateStamp(new Date(afterMonth(b.month).getTime() - 86400000)) };
            const data = { closedAt: b.action === 'CLOSE' ? new Date() : null, closedById: b.action === 'CLOSE' ? r.actor.id : null, reason: b.reason, snapshot: json(snapshot) };
            const next = await tx.financePeriod.upsert({ where, create: { schoolId: r.actor.schoolId, month: monthDate(b.month), ...data, version: 1 }, update: { ...data, version: { increment: 1 } } });
            await this.record(tx, r, 'FINANCE_PERIOD_CHANGED', dateStamp(next.month), next, old, b.reason);
            return periodView(next);
        });
    }
    async accessInfo(r: AuthRequest) { return this.transaction(r, async (tx, a) => { const school = await tx.school.findUniqueOrThrow({ where: { id: r.actor.schoolId }, select: { name: true, shortName: true, color: true, slogan: true } }); const children = a.parent ? await this.parentIds(tx, r) : []; const journalAllowed = a.parent || r.actor.role === 'ASSISTANT' && Boolean(await tx.journalPermission.count({ where: { userId: r.actor.id, schoolId: r.actor.schoolId, canRead: true } })); return { school, access: a, allowed: !a.parent || children.length > 0, journalAllowed }; }); }
    async users(r: AuthRequest) {
        return this.transaction(r, async (tx, a) => {
            if (!a.approve)
                throw new ForbiddenException();
            return { items: await tx.user.findMany({ where: { schoolId: r.actor.schoolId, role: 'ACCOUNTANT' }, select: { id: true, name: true, login: true, active: true, securityVersion: true }, orderBy: { createdAt: 'asc' }, take: 100 }) };
        });
    }
    async createAccount(r: AuthRequest, b: D.FinanceAccountBody) {
        if (r.actor.role !== 'DIRECTOR')
            throw new ForbiddenException();
        if (this.accountJobs.has(r.actor.id) || this.accountJobs.size >= 2)
            throw new FinanceError('FINANCE_LIMIT', 429);
        this.accountJobs.add(r.actor.id);
        try {
            const hash = await argon2.hash(b.password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3 });
            return await this.command(r, 'ACCOUNT_CREATE', b, 'approve', async (tx) => { const id = randomUUID(), login = b.login.toLowerCase(); await tx.$queryRaw `SELECT create_finance_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${login},${b.name},${hash})`; await this.record(tx, r, 'FINANCE_ACCOUNT_CREATED', id, { id, login, name: b.name, role: 'ACCOUNTANT' }, undefined, b.reason); return { id, login, name: b.name, role: 'ACCOUNTANT' }; });
        }
        finally {
            this.accountJobs.delete(r.actor.id);
        }
    }
    async accountState(r: AuthRequest, id: string, b: D.FinanceAccountStateBody) {
        return this.command(r, 'ACCOUNT_STATE:' + id, b, 'approve', async (tx) => {
            const old = await tx.user.findFirst({ where: { id, schoolId: r.actor.schoolId, role: 'ACCOUNTANT' }, select: { id: true, active: true, securityVersion: true } });
            if (!old)
                throw new NotFoundException();
            if (old.securityVersion !== b.version || old.active === b.active)
                throw new FinanceError('FINANCE_STALE');
            const [next] = await tx.$queryRaw<{
                version: number;
            }[]> `SELECT set_finance_account_state(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.active}) version`;
            await this.record(tx, r, 'FINANCE_ACCOUNT_STATE_CHANGED', id, { active: b.active, version: next.version }, old, b.reason);
            return { id, active: b.active, version: next.version };
        }, id);
    }
    async accountRows(tx: Tx, r: AuthRequest, q: D.FinanceQuery, a: Access) {
        let ids: string[] | undefined = a.parent ? await this.parentIds(tx, r) : undefined;
        if (q.state && q.state !== 'ALL') {
            const privateScope = a.parent ? (ids!.length ? Prisma.sql `AND \"studentId\" IN (${Prisma.join(ids!.map(id => Prisma.sql `${id}::uuid`))})` : Prisma.sql `AND FALSE`) : Prisma.empty;
            const condition = q.state === 'DEBT' ? Prisma.sql `sum("debtDelta")>0` : q.state === 'ADVANCE' ? Prisma.sql `sum("advanceDelta")>0` : Prisma.sql `sum("debtDelta")=0`;
            const found = await tx.$queryRaw<{
                studentId: string;
            }[]>(q.state==='OVERDUE'?Prisma.sql`SELECT DISTINCT "studentId" FROM (${overdueBalances(r.actor.schoolId,schoolToday())}) due WHERE balance>0 ${privateScope} LIMIT 10001`:Prisma.sql `SELECT "studentId" FROM "FinanceOperation" WHERE "schoolId"=${r.actor.schoolId} ${privateScope} GROUP BY "studentId" HAVING ${condition} LIMIT 10001`);
            cap(found, 10000);
            const wanted = new Set(found.map(x => x.studentId));
            ids = ids ? ids.filter(id => wanted.has(id)) : [...wanted];
            if (q.state === 'FREE') {
                const free = await tx.financeInvoice.findMany({ where: { schoolId: r.actor.schoolId, total: 0, status: 'ISSUED', kind: 'MONTHLY', ...(a.parent ? { studentId: { in: ids! } } : {}), ...(q.month ? { period: monthDate(q.month) } : {}) }, select: { studentId: true }, take: 10001 });
                cap(free, 10000);
                const freeIds = new Set(free.map(x => x.studentId));
                ids = ids.filter(id => freeIds.has(id));
            }
        }
        const where: Prisma.StudentWhereInput = { schoolId: r.actor.schoolId, ...(ids ? { id: { in: ids } } : {}), ...(q.studentId ? { AND: [{ id: q.studentId }] } : {}), ...(q.q ? { OR: [{ lastName: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }, { studentNo: { contains: q.q, mode: 'insensitive' } }] } : {}), ...((q.academicYearId || q.classId) ? { enrollments: { some: { schoolId: r.actor.schoolId, ...(q.classId ? { classId: q.classId } : {}), ...(q.academicYearId ? { schoolClass: { academicYearId: q.academicYearId } } : {}) } } } : {}) };
        const [total, students] = await Promise.all([tx.student.count({ where }), tx.student.findMany({ where, select: { ...person, enrollments: { where: { ...(q.academicYearId ? { schoolClass: { academicYearId: q.academicYearId } } : {}) }, select: { startDate: true, endDate: true, schoolClass: { select: { code: true } } }, orderBy: { startDate: 'desc' }, take: 1 } }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 })]);
        const studentIds = students.map(x => x.id), balances = await tx.financeOperation.groupBy({ by: ['studentId'], where: { schoolId: r.actor.schoolId, studentId: { in: studentIds } }, _sum: { debtDelta: true, advanceDelta: true } }), contracts = await tx.financeContract.findMany({ where: { schoolId: r.actor.schoolId, studentId: { in: studentIds }, ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}) }, select: { studentId: true, id: true, status: true }, take: 1001 });
        cap(contracts, 1000);
        return { items: students.map(s => { const b = balances.find(x => x.studentId === s.id); return { id: s.id, studentNo: s.studentNo, name: name(s), classCode: s.enrollments[0]?.schoolClass.code || '—', debt: textMoney(b?._sum.debtDelta ?? 0), advance: textMoney(b?._sum.advanceDelta ?? 0), contracts: contracts.filter(c => c.studentId === s.id) }; }), total, page: q.page, hasNext: q.page * 50 < total };
    }
    async accounts(r: AuthRequest, q: D.FinanceQuery) { return this.transaction(r, (tx, a) => this.accountRows(tx, r, q, a)); }
    async detailsWithin(tx: Tx, r: AuthRequest, id: string, q: D.FinanceQuery, a: Access) {
        return this.detailsForPupil(tx, r, await this.pupil(tx, r, id, a), q, a);
    }
    async parentPortalDetailsWithin(tx: Tx, r: AuthRequest, id: string, q: D.FinanceQuery, a: Access) {
        if (r.actor.role !== 'PARENT' || !a.parent || !a.read) throw new ForbiddenException();
        const policy = await tx.financePolicy.findUnique({where:{schoolId:r.actor.schoolId},select:{parentPaymentsVisible:true}});
        if (policy?.parentPaymentsVisible === false) throw new ForbiddenException();
        // Cabinet read access is intentionally distinct from billing/payer rights.
        // Recheck the live school-confirmed child scope before sharing any finance rows.
        const now = new Date(), link = await tx.studentGuardian.findFirst({where:{
            schoolId:r.actor.schoolId, studentId:id, cabinetAccess:true,
            validFrom:{lte:now}, OR:[{validTo:null},{validTo:{gt:now}}],
            guardian:{schoolId:r.actor.schoolId,userId:r.actor.id,active:true,cabinetBlocked:false,deletedAt:null,mergedIntoId:null},
            student:{schoolId:r.actor.schoolId,status:{in:['ACTIVE','PROBATION']}},
        },select:{student:{select:{...person,status:true}}}});
        if (!link) throw new NotFoundException();
        return this.detailsForPupil(tx, r, link.student, q, a);
    }
    private async detailsForPupil(tx: Tx, r: AuthRequest, pupil: Prisma.StudentGetPayload<{select:typeof person & {status:true}}>, q: D.FinanceQuery, a: Access) {
        const id = pupil.id, sid = r.actor.schoolId;
        const payments = financeAreaAllowed(r, "payments"), refunds = financeAreaAllowed(r, "refunds");
        const visibleKinds = ["OPENING", "ADJUSTMENT", "CANCEL_INVOICE",
            ...(payments ? ["PAYMENT", "ALLOCATE"] : []), ...(refunds ? ["REFUND", "REVERSE"] : [])];
        const [balance, contracts, invoiceTotal, invoices, operations, payerLinks] = await Promise.all([
            tx.financeOperation.aggregate({ where: { schoolId: sid, studentId: id }, _sum: { debtDelta: true, advanceDelta: true } }),
            tx.financeContract.findMany({ where: { schoolId: sid, studentId: id, ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}) }, orderBy: { createdAt: 'desc' }, take: 101 }),
            tx.financeInvoice.count({ where: { schoolId: sid, studentId: id, ...(q.month ? { period: monthDate(q.month) } : {}) } }),
            tx.financeInvoice.findMany({ where: { schoolId: sid, studentId: id, ...(q.month ? { period: monthDate(q.month) } : {}) }, orderBy: [{ period: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 }),
            tx.financeOperation.findMany({ where: { schoolId: sid, studentId: id, ...(hasScopedFinance(r) ? { kind: { in: visibleKinds } } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (q.page - 1) * 50, take: 51 }),
            a.parent ? [] : tx.studentGuardian.findMany({ where: { schoolId: sid, studentId: id, financialAccess: true, validFrom: { lte: new Date() }, OR: [{ validTo: null }, { validTo: { gt: new Date() } }], guardian: { active: true } }, select: { guardian: { select: { id: true, lastName: true, firstName: true, middleName: true } } }, take: 51 })
        ]);
        cap(contracts, 100);
        cap(payerLinks, 50);
        const versions = await tx.financeContractVersion.findMany({ where: { schoolId: sid, contractId: { in: contracts.map(c => c.id) } }, orderBy: { revision: 'desc' }, take: 1001 });
        cap(versions, 1000);
        const discounts = financeAreaAllowed(r, "tariffs") ? await tx.financeDiscount.findMany({ where: { schoolId: sid, contractId: { in: contracts.map(c => c.id) } }, orderBy: [{ startMonth: 'desc' }, { id: 'asc' }], take: 1001 }) : [];
        cap(discounts, 1000);
        const invoiceRows = [];
        for (const i of invoices) {
            const state = await this.invoiceState(tx, r, i.id);
            invoiceRows.push({ id: i.id, number: i.number, contractId: i.contractId, period: monthOf(i.period), kind: i.kind, status: i.status, dueDate: dateStamp(i.dueDate), total: textMoney(i.total), net: textMoney(state.net), paid: textMoney(state.allocated), balance: textMoney(state.balance), lines: i.lines, version: i.version, overdue: i.status === 'ISSUED' && i.dueDate < todayDate() && state.balance.gt(0) });
        }
        const funding = await tx.financeOperation.findMany({ where: { schoolId: sid, studentId: id, kind: { in: payments ? ['PAYMENT', 'OPENING'] : ['OPENING'] } }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 51 });
        const funds = [];
        for (const f of funding.slice(0, 50)) {
            const state = await this.fundingState(tx, r, f.id);
            if (state.available.gt(0) || f.kind === 'PAYMENT')
                funds.push({ id: f.id, kind: f.kind, receiptNumber: f.receiptNumber, amount: textMoney(state.original), available: textMoney(state.available), returned: refunds ? textMoney(state.returned) : undefined, reversed: refunds ? state.reversed : undefined, date: dateStamp(f.paidAt), method: f.method });
        }
        const currentClass=await tx.classEnrollment.findFirst({where:{schoolId:sid,studentId:id,startDate:{lte:todayDate()},endDate:{gt:todayDate()}},select:{schoolClass:{select:{grade:true,code:true}}}});
        const base = { student: { id: pupil.id, studentNo: pupil.studentNo, name: name(pupil), grade:currentClass?.schoolClass.grade, classCode:currentClass?.schoolClass.code, status:pupil.status }, balance: { debt: textMoney(balance._sum.debtDelta ?? 0), advance: textMoney(balance._sum.advanceDelta ?? 0) }, contracts: contracts.map(c => { const v = versions.find(v => v.contractId === c.id); return { id: c.id, number: c.number, studentId: c.studentId, academicYearId: c.academicYearId, status: c.status, version: c.version, terms: v ? { id: v.id, payerId: v.payerId, billMonths: v.billMonths, serviceIds: v.serviceIds, dueDay: v.dueDay } : null }; }), invoices: invoiceRows, total: invoiceTotal, page: q.page, hasNext: q.page * 50 < invoiceTotal, funding: funds, fundingHasNext: funding.length > 50,
            operations: operations.slice(0, 50).map(o => ({ id: o.id, kind: o.kind, amount: textMoney(o.amount), debtDelta: textMoney(o.debtDelta), advanceDelta: textMoney(o.advanceDelta), date: dateStamp(o.paidAt), receiptNumber: o.receiptNumber, ...(a.parent ? {} : { reference: o.reference, note: o.note, sourceId: o.sourceId, approvalId: o.approvalId }) })), operationsHasNext: operations.length > 50, access: a };
        return a.parent ? base : { ...base, payers: payerLinks.map(x => ({ id: x.guardian.id, name: name(x.guardian) })), discounts: discounts.map(discountView) };
    }
    async details(r: AuthRequest, id: string, q: D.FinanceQuery) { return this.transaction(r, (tx, a) => this.detailsWithin(tx, r, id, q, a)); }
    async contracts(r: AuthRequest, q: D.FinanceQuery) { return this.transaction(r, async (tx, a) => { this.staff(a); const students = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, ...(q.q ? { OR: [{ studentNo: { contains: q.q, mode: 'insensitive' } }, { lastName: { contains: q.q, mode: 'insensitive' } }, { firstName: { contains: q.q, mode: 'insensitive' } }] } : {}), ...(q.classId ? { enrollments: { some: { classId: q.classId } } } : {}) }, select: { id: true }, take: 10001 }); cap(students, 10000); const where = { schoolId: r.actor.schoolId, studentId: { in: students.map(s => s.id) }, ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}) }; const [total, rows] = await Promise.all([tx.financeContract.count({ where }), tx.financeContract.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 })]); const terms = await tx.financeContractVersion.findMany({ where: { contractId: { in: rows.map(c => c.id) } }, orderBy: { revision: 'desc' }, take: 1001 }); cap(terms, 1000); const pupils = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, id: { in: rows.map(c => c.studentId) } }, select: person }); return { items: rows.map(c => ({ id: c.id, number: c.number, studentId: c.studentId, studentName: name(pupils.find(s => s.id === c.studentId)!), academicYearId: c.academicYearId, status: c.status, version: c.version, terms: (() => { const v = terms.find(v => v.contractId === c.id); return v ? { payerId: v.payerId, billMonths: v.billMonths, serviceIds: v.serviceIds, dueDay: v.dueDay } : null; })() })), total, page: q.page, hasNext: q.page * 50 < total }; }); }
    async invoices(r: AuthRequest, q: D.FinanceQuery) {
        return this.transaction(r, async (tx, a) => {
            this.staff(a);
            const c = await tx.financeContract.findMany({ where: { schoolId: r.actor.schoolId, ...(q.academicYearId ? { academicYearId: q.academicYearId } : {}) }, select: { id: true }, take: 10001 });
            cap(c, 10000);
            const where: Prisma.FinanceInvoiceWhereInput = { schoolId: r.actor.schoolId, ...(q.studentId ? { studentId: q.studentId } : {}), ...(q.classId ? { studentId: { in: (await tx.classEnrollment.findMany({ where: { schoolId: r.actor.schoolId, classId: q.classId }, select: { studentId: true }, take: 10001 })).map(e => e.studentId) } } : {}), ...(q.month ? { period: monthDate(q.month) } : {}), ...(q.academicYearId ? { OR: [{ contractId: { in: c.map(c => c.id) } }, { kind: 'OPENING' }] } : {}) };
            const [total, rows] = await Promise.all([tx.financeInvoice.count({ where }), tx.financeInvoice.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 })]);
            const pupils = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, id: { in: rows.map(i => i.studentId) } }, select: person });
            const items = [];
            for (const i of rows) {
                const state = await this.invoiceState(tx, r, i.id);
                items.push({ id: i.id, number: i.number, studentId: i.studentId, studentName: name(pupils.find(p => p.id === i.studentId)!), period: monthOf(i.period), kind: i.kind, status: i.status, total: textMoney(i.total), net: textMoney(state.net), paid: textMoney(state.allocated), balance: textMoney(state.balance), dueDate: dateStamp(i.dueDate), version: i.version, lines: i.lines });
            }
            return { items, total, page: q.page, hasNext: q.page * 50 < total };
        });
    }
    async payments(r: AuthRequest, q: D.FinanceQuery) {
        return this.transaction(r, async (tx, a) => {
            this.staff(a);
            const where: Prisma.FinanceOperationWhereInput = { schoolId: r.actor.schoolId, kind: { in: hasScopedFinance(r) ? ['PAYMENT', ...(financeAreaAllowed(r, 'refunds') ? ['REFUND', 'REVERSE'] : [])] : ['PAYMENT', 'REFUND', 'REVERSE', 'OPENING'] }, ...(q.studentId ? { studentId: q.studentId } : {}), ...(q.month ? { paidAt: { gte: monthDate(q.month), lt: afterMonth(q.month) } } : {}) };
            const [total, rows, drafts] = await Promise.all([tx.financeOperation.count({ where }), tx.financeOperation.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 }), tx.financePaymentDraft.findMany({ where: { schoolId: r.actor.schoolId, status: 'DRAFT', ...(q.studentId ? { studentId: q.studentId } : {}), ...(q.month ? { paidAt: { gte: monthDate(q.month), lt: afterMonth(q.month) } } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 51 })]);
            const draftsHasNext = drafts.length > 50;
            drafts.splice(50);
            const pupils = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, id: { in: [...rows.map(x => x.studentId), ...drafts.map(x => x.studentId)] } }, select: person });
            const items = [];
            for (const o of rows) {
                const f = o.kind === 'PAYMENT' || o.kind === 'OPENING' ? await this.fundingState(tx, r, o.id) : null;
                items.push({ id: o.id, studentId: o.studentId, studentName: name(pupils.find(p => p.id === o.studentId)!), kind: o.kind, amount: textMoney(o.amount), cashDelta: textMoney(o.cashDelta), date: dateStamp(o.paidAt), method: o.method, receiptNumber: o.receiptNumber, reference: o.reference, note: o.note, sourceId: o.sourceId, status: f?.reversed ? 'REVERSED' : f?.original.gt(0) && f.returned.eq(f.original) ? 'REFUNDED' : f?.returned.gt(0) ? 'PARTIAL_REFUND' : 'CONFIRMED', available: f ? textMoney(f.available) : null });
            }
            return { items, drafts: drafts.map(d => ({ id: d.id, studentId: d.studentId, studentName: name(pupils.find(p => p.id === d.studentId)!), payerName: d.payerName, amount: textMoney(d.amount), date: dateStamp(d.paidAt), method: d.method, reference: d.reference, note: d.note, version: d.version })), total, page: q.page, hasNext: q.page * 50 < total || draftsHasNext };
        });
    }
    async approvals(r: AuthRequest, q: D.FinanceQuery) {
        return this.transaction(r, async (tx, a) => {
            this.staff(a);
            const where = { schoolId: r.actor.schoolId, ...(hasScopedFinance(r) ? { kind: { in: visibleFinanceApprovalKinds(r) } } : {}), ...(q.studentId ? { studentId: q.studentId } : {}) };
            const [total, rows] = await Promise.all([tx.financeApproval.count({ where }), tx.financeApproval.findMany({ where, select: { id: true, kind: true, targetId: true, studentId: true, payload: true, status: true, version: true, reason: true, decisionReason: true, createdAt: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 50, take: 50 })]);
            const pupils = await tx.student.findMany({ where: { schoolId: r.actor.schoolId, id: { in: rows.flatMap(a => a.studentId ? [a.studentId] : []) } }, select: person });
            const items = [];
            for (const row of rows) {
                let current: Record<string, string> | null = null;
                const p = row.payload as Record<string, string>;
                if (['ADJUSTMENT', 'CANCEL_INVOICE'].includes(row.kind)) {
                    const i = await this.invoiceState(tx, r, p.invoiceId);
                    current = { number: i.invoice.number, total: textMoney(i.net), paid: textMoney(i.allocated), balance: textMoney(i.balance) };
                }
                if (['REFUND', 'REVERSE'].includes(row.kind)) {
                    const f = await this.fundingState(tx, r, p.sourceId);
                    current = { number: f.root.receiptNumber || 'Boshlang‘ich qoldiq', total: textMoney(f.original), available: textMoney(f.available), returned: textMoney(f.returned) };
                }
                items.push({ ...row, studentName: row.studentId ? name(pupils.find(s => s.id === row.studentId)!) : null, current });
            }
            return { items, total, page: q.page, hasNext: q.page * 50 < total };
        });
    }
    async overview(r: AuthRequest, q: D.FinanceQuery) {
        return this.transaction(r, async (tx, a) => {
            this.staff(a);
            const month = q.month || schoolToday().slice(0, 7), sid = r.actor.schoolId;
            const [cash, balances, period, pending] = await Promise.all([
                tx.financeOperation.aggregate({ where: { schoolId: sid, paidAt: { gte: monthDate(month), lt: afterMonth(month) } }, _sum: { cashDelta: true } }),
                tx.financeOperation.aggregate({ where: { schoolId: sid }, _sum: { debtDelta: true, advanceDelta: true } }), tx.financePeriod.findUnique({ where: { schoolId_month: { schoolId: sid, month: monthDate(month) } } }), financeAreaAllowed(r, 'approvals') ? tx.financeApproval.count({ where: { schoolId: sid, status: { in: ['PENDING', 'APPROVED'] }, ...(hasScopedFinance(r) ? { kind: { in: visibleFinanceApprovalKinds(r) } } : {}) } }) : 0
            ]);
            const [issued] = await tx.$queryRaw<{
                amount: Prisma.Decimal;
            }[]> `SELECT COALESCE(sum(i."total"+COALESCE((SELECT sum(o."invoiceDelta") FROM "FinanceOperation" o WHERE o."invoiceId"=i."id" AND o."kind"='ADJUSTMENT'),0)),0)::numeric AS amount FROM "FinanceInvoice" i WHERE i."schoolId"=${sid} AND i."period"=${monthDate(month)}::date AND i."kind"='MONTHLY' AND i."status"='ISSUED'`;
            const [overdue] = await tx.$queryRaw<{
                amount: Prisma.Decimal;
                students: bigint;
            }[]>(Prisma.sql`SELECT COALESCE(sum(balance),0)::numeric amount,count(DISTINCT "studentId") FILTER(WHERE balance>0) students FROM (${overdueBalances(sid,schoolToday())}) x`);
            return { month, asOf: schoolToday(), issued: textMoney(issued.amount), netCash: textMoney(cash._sum.cashDelta ?? 0), debt: textMoney(balances._sum.debtDelta ?? 0), advance: textMoney(balances._sum.advanceDelta ?? 0), overdue: textMoney(overdue.amount), overdueStudents: Number(overdue.students), pending, period: period ? { month, closedAt: period.closedAt, version: period.version, snapshot: period.snapshot } : null, access: a };
        });
    }
    async receipt(r: AuthRequest, id: string) {
        if (this.files.has(r.actor.id) || this.files.size >= 2)
            throw new FinanceError('FINANCE_LIMIT', 429);
        this.files.add(r.actor.id);
        try {
            return await this.transaction(r, async (tx, a) => {
                const f = await this.fundingState(tx, r, id);
                if (f.root.kind !== 'PAYMENT')
                    throw new NotFoundException();
                const pupil = await this.pupil(tx, r, f.root.studentId, a), school = await tx.school.findUniqueOrThrow({ where: { id: r.actor.schoolId }, select: { name: true,slogan:true,color:true,logoSquare:true,logoWide:true } }), actor = await tx.user.findUniqueOrThrow({ where: { id: f.root.actorId }, select: { name: true } });
                const { receiptPdf } = await import('./finance-pdf');
                const methodNames: Record<string, string> = { CASH: 'Naqd', BANK: 'Bank o‘tkazmasi', TERMINAL: 'Terminal' };
                const refundsVisible = financeAreaAllowed(r, 'refunds');
                const lines = [school.name, 'ICHKI TO‘LOV KVITANSIYASI', f.root.receiptNumber!, 'Holat: ' + (refundsVisible && f.reversed ? 'BEKOR QILINGAN' : refundsVisible && f.returned.eq(f.original) ? 'TO‘LIQ QAYTARILGAN' : refundsVisible && f.returned.gt(0) ? 'QISMAN QAYTARILGAN' : 'TASDIQLANGAN'), '', 'O‘quvchi: ' + name(pupil), 'O‘quvchi raqami: ' + pupil.studentNo, 'To‘lovchi: ' + f.root.payerName, 'Qabul qilingan summa: ' + textMoney(f.root.amount) + ' UZS', 'To‘lov sanasi: ' + dateStamp(f.root.paidAt), 'Usul: ' + methodNames[f.root.method!], ...(a.parent ? [] : ['Hujjat/reference: ' + (f.root.reference || '—')]), 'Qayd etgan: ' + actor.name, ...(refundsVisible ? ['Qaytarilgan summa: ' + textMoney(f.returned) + ' UZS'] : []), '', 'Ushbu ichki kvitansiya fiskal chek o‘rnini bosmaydi.', 'Joriy holat ruxsatli shaxsiy kabinetda tekshiriladi.'];
                if(school.slogan)lines.push('',school.slogan);
                const bytes = await receiptPdf(lines,undefined,{logo:school.logoWide||school.logoSquare,color:school.color});
                await this.record(tx, r, 'FINANCE_RECEIPT_DOWNLOADED', id, { studentId: pupil.id, receiptNumber: f.root.receiptNumber });
                return { bytes, number: f.root.receiptNumber! };
            });
        }
        finally {
            this.files.delete(r.actor.id);
        }
    }
    async export(r: AuthRequest, q: D.FinanceExportBody) {
        if (this.files.has(r.actor.id) || this.files.size >= 2)
            throw new FinanceError('FINANCE_LIMIT', 429);
        this.files.add(r.actor.id);
        try {
            return await this.transaction(r, async (tx, a) => {
                if (!a.export || a.parent)
                    throw new ForbiddenException();
                const data = await this.accountRows(tx, r, q, a), rows = [['oquvchi_raqami', 'oquvchi', 'sinf', 'qarz_UZS', 'avans_UZS'], ...data.items.map(s => [s.studentNo, s.name, s.classCode, s.debt, s.advance])];
                const bytes = await zipParts(workbookParts([{ name: 'Moliya', xml: worksheet(rows, [24, 40, 12, 24, 24], 1024 * 1024) }]));
                await this.record(tx, r, 'FINANCE_EXPORTED', r.actor.schoolId, { page: q.page, students: data.items.length, academicYearId: q.academicYearId ?? null, month: q.month ?? null }, undefined, q.reason);
                return bytes;
            });
        }
        finally {
            this.files.delete(r.actor.id);
        }
    }
}
@Controller('finance')
@Authenticated()
export class FinanceController {
    constructor(private readonly service: FinanceService) { }
    @Get('access')
    accessInfo(
    @Req()
    r: AuthRequest) { return this.service.accessInfo(r); }
    @Get('users')
    users(
    @Req()
    r: AuthRequest) { return this.service.users(r); }
    @Post('users')
    createAccount(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceAccountBody) { return this.service.createAccount(r, b); }
    @Post('users/:id/state')
    accountState(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceAccountStateBody) { return this.service.accountState(r, id, b); }
    @Get('catalog')
    catalog(
    @Req()
    r: AuthRequest) { return this.service.catalog(r); }
    @Get('overview')
    overview(
    @Req()
    r: AuthRequest,
    @Query()
    q: D.FinanceQuery) { return this.service.overview(r, q); }
    @Get('accounts')
    accounts(
    @Req()
    r: AuthRequest,
    @Query()
    q: D.FinanceQuery) { return this.service.accounts(r, q); }
    @Get('accounts/:id')
    details(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Query()
    q: D.FinanceQuery) { return this.service.details(r, id, q); }
    @Get('contracts')
    contracts(
    @Req()
    r: AuthRequest,
    @Query()
    q: D.FinanceQuery) { return this.service.contracts(r, q); }
    @Get('invoices')
    invoices(
    @Req()
    r: AuthRequest,
    @Query()
    q: D.FinanceQuery) { return this.service.invoices(r, q); }
    @Get('payments')
    payments(
    @Req()
    r: AuthRequest,
    @Query()
    q: D.FinanceQuery) { return this.service.payments(r, q); }
    @Get('approvals')
    approvals(
    @Req()
    r: AuthRequest,
    @Query()
    q: D.FinanceQuery) { return this.service.approvals(r, q); }
    @Post('policy')
    policy(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinancePolicyBody) { return this.service.policy(r, b); }
    @Post('permissions/:id')
    permission(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinancePermissionBody) { return this.service.permission(r, id, b); }
    @Post('services')
    serviceCreate(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceServiceBody) { return this.service.service(r, b); }
    @Post('services/:id')
    serviceEdit(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceServiceBody) { return this.service.service(r, b, id); }
    @Post('tariffs')
    tariff(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceTariffBody) { return this.service.tariff(r, b); }
    @Post('discounts')
    discountCreate(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceDiscountBody) { return this.service.discount(r, b); }
    @Post('discounts/:id')
    discountEdit(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceDiscountBody) { return this.service.discount(r, b, id); }
    @Post('contracts')
    contractCreate(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceContractBody) { return this.service.contract(r, b); }
    @Post('contracts/:id')
    contractEdit(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceContractBody) { return this.service.contract(r, b, id); }
    @Post('contracts/:id/state')
    contractState(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceContractStateBody) { return this.service.contractState(r, id, b); }
    @Post('invoices/generate')
    generate(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceGenerateBody) { return this.service.generate(r, b); }
    @Post('invoices/issue')
    issue(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceIssueBody) { return this.service.issue(r, b); }
    @Post('payments')
    payment(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinancePaymentBody) { return this.service.payment(r, b); }
    @Post('payment-drafts/:id')
    paymentDraft(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceDraftBody) { return this.service.paymentDraft(r, id, b); }
    @Post('allocations')
    allocate(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceAllocateBody) { return this.service.allocate(r, b); }
    @Post('payments/reversal')
    reverseAccountantPayment(@Req() r: AuthRequest, @Body() b: D.FinanceSourceBody) {
        return this.service.reverseAccountantPayment(r, b);
    }
    @Post('requests')
    request(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinanceApprovalBody) { return this.service.request(r, b); }
    @Post('approvals/:id/decision')
    decide(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceDecisionBody) { return this.service.decide(r, id, b); }
    @Post('approvals/:id/execute')
    execute(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Body()
    b: D.FinanceExecuteBody) { return this.service.execute(r, id, b); }
    @Post('periods')
    period(
    @Req()
    r: AuthRequest,
    @Body()
    b: D.FinancePeriodBody) { return this.service.period(r, b); }
    @Get('receipts/:id')
    async receipt(
    @Req()
    r: AuthRequest,
    @Param('id', ParseUUIDPipe)
    id: string,
    @Res()
    res: Response) { const result = await this.service.receipt(r, id); res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="' + result.number + '.pdf"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.send(result.bytes); }
    @Post('export')
    async export(
    @Req()
    r: AuthRequest,
    @Body()
    q: D.FinanceExportBody,
    @Res()
    res: Response) { const bytes = await this.service.export(r, q); res.set({ 'Content-Type': XLSX_MIME, 'Content-Disposition': 'attachment; filename="moliya.xlsx"', 'Cache-Control': 'no-store' }); res.send(bytes); }
}
