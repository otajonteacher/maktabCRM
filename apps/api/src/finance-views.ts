import type { FinanceApproval, FinanceContract, FinanceDiscount, FinanceService, FinancePolicy, FinancePermission, FinancePeriod } from '@prisma/client';
import { textMoney, monthOf } from './finance-rules';
// Explicit response fields; new database columns do not become API fields.
export const contractView = (c: FinanceContract) => ({ id: c.id, number: c.number, studentId: c.studentId, academicYearId: c.academicYearId, status: c.status, version: c.version });
export const approvalView = (a: FinanceApproval) => ({ id: a.id, kind: a.kind, targetId: a.targetId, studentId: a.studentId, payload: a.payload, status: a.status, version: a.version, reason: a.reason, decisionReason: a.decisionReason, createdAt: a.createdAt });
export const discountView = (d: FinanceDiscount) => ({ id: d.id, contractId: d.contractId, serviceId: d.serviceId, kind: d.kind, value: textMoney(d.value), fromMonth: monthOf(d.startMonth), toMonth: monthOf(new Date(d.endMonth.getTime() - 86400000)), active: d.active, version: d.version, reason: d.reason });
export const serviceView = (s: FinanceService) => ({ id: s.id, code: s.code, name: s.name, active: s.active, version: s.version });
export const policyView = (p: FinancePolicy) => ({ dueDay: p.dueDay, parentPaymentsVisible: p.parentPaymentsVisible, version: p.version });
export const permissionView = (p: FinancePermission) => ({ userId: p.userId, canRead: p.canRead, canWrite: p.canWrite, canExport: p.canExport, version: p.version });
export const periodView = (p: FinancePeriod) => ({ month: monthOf(p.month), closedAt: p.closedAt, version: p.version, snapshot: p.snapshot });
