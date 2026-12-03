import { Prisma } from '@prisma/client';
import { AuthRequest } from './security';
import { dateOnly } from './student-rules';

export async function directorApprovalCounts(tx: Prisma.TransactionClient, r: AuthRequest) {
  const schoolId = r.actor.schoolId;
  const counts = await Promise.all(['PENDING', 'APPROVED'].map(async status => {
    const rows = await Promise.all([
      tx.financeApproval.count({ where: { schoolId, status } }),
      tx.financeExpense.count({ where: { schoolId, status } }),
      tx.financePayroll.count({ where: { schoolId, status } }),
      status==='PENDING' ? tx.cashierPayout.count({where:{schoolId,status:'DIRECTOR'}}) : Promise.resolve(0),
    ]);
    return rows.reduce((sum, count) => sum + count, 0);
  }));
  return { pendingDecisions: counts[0], awaitingExecution: counts[1] };
}

/** Director-only aggregates. Never return payroll rows, recipients or private notes. */
export async function directorCashOut(tx: Prisma.TransactionClient, r: AuthRequest, from: Date, today: string) {
  const sid = r.actor.schoolId, end = dateOnly(today), month = dateOnly(today.slice(0, 7) + '-01');
  const [trend, categories, payroll] = await Promise.all([
    tx.$queryRaw<{ month: string; expense: Prisma.Decimal; payroll: Prisma.Decimal }[]>`
      SELECT to_char(date,'YYYY-MM') AS month,
        COALESCE(-sum(amount) FILTER(WHERE kind IN('EXPENSE','CASHIER_PETTY')),0)::numeric AS expense,
        COALESCE(-sum(amount) FILTER(WHERE kind IN('PAYROLL','CASHIER_SALARY')),0)::numeric AS payroll
      FROM "FinanceCashEntry" WHERE "schoolId"=${sid} AND date BETWEEN ${from} AND ${end}
        AND kind IN('EXPENSE','CASHIER_PETTY','PAYROLL','CASHIER_SALARY') GROUP BY 1 ORDER BY 1`,
    tx.$queryRaw<{ category: string; amount: Prisma.Decimal }[]>`
      SELECT COALESCE(e.category,'Mayda xarajat') category,-sum(c.amount)::numeric AS amount FROM "FinanceCashEntry" c
      LEFT JOIN "FinanceExpense" e ON e.id=c."sourceId" AND e."schoolId"=c."schoolId" AND c.kind='EXPENSE'
      WHERE c."schoolId"=${sid} AND c.kind IN('EXPENSE','CASHIER_PETTY') AND c.date BETWEEN ${month} AND ${end}
      GROUP BY 1 ORDER BY amount DESC,category`,
    tx.financePayroll.findUnique({
      where: { schoolId_month: { schoolId: sid, month } },
      select: { id:true,total: true, status: true },
    }),
  ]);
  const paid = payroll && ['PAID', 'CLOSED'].includes(payroll.status);
  const distributed = payroll?.status==='APPROVED' ? (await tx.cashierPayout.aggregate({
    where:{schoolId:sid, payrollId:payroll.id,status:'PAID'},_sum:{amount:true},
  }))._sum.amount ?? new Prisma.Decimal(0) : new Prisma.Decimal(0);
  return {
    trend: trend.map(x => ({ month: x.month, expense: x.expense.toFixed(2), payroll: x.payroll.toFixed(2) })),
    expenses: categories.map(x => ({ category: x.category, amount: x.amount.toFixed(2) })),
    payroll: {
      status: payroll?.status ?? null,
      total: payroll?.total.toFixed(2) ?? '0.00',
      paid: paid ? payroll!.total.toFixed(2) : distributed.toFixed(2),
      due: payroll?.status === 'APPROVED' ? payroll.total.sub(distributed).toFixed(2) : '0.00',
    },
  };
}
