import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type CashierOrder } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuthRequest } from './security';
import { FinanceDesk } from './finance-desk';
import { financeAreaAllowed } from './finance-page-permissions';
import { money, textMoney, zero } from './finance-rules';
import { dateOnly, schoolToday } from './student-rules';
import { SettingsError } from './settings-rules';
import { receiptPdf } from './finance-pdf';
import * as D from './cashier-dto';

type Tx = Prisma.TransactionClient;
const civil = (date: Date) => date.toISOString().slice(0, 10);
const counted = (counts: D.CashCount[]) => money(String(counts.reduce((sum, row) => sum + row.note * row.count, 0)));
const safeText = (...fields: Array<string | undefined>) => {
  if (fields.some(field => field && /(?:^|\D)(?:[0-9][ -]?){12,18}[0-9](?=$|\D)/.test(field)))
    throw new SettingsError('Karta raqamini kiritmang.');
};
const orderView = (order: CashierOrder) => ({
  id: order.id, number: order.number.toString(), kind: order.kind, status: order.status,
  amount: textMoney(order.amount), reason: order.reason, party: order.party,
  date: order.createdAt.toISOString(), finishedAt: order.finishedAt?.toISOString(), decision: order.decision,
});

@Injectable()
export class CashierDesk {
  constructor(private readonly desk: FinanceDesk) {}

  private async wallets(tx: Tx, r: AuthRequest, mode: string, walletIds: string[]) {
    if (mode !== 'CASHIER' || !financeAreaAllowed(r, 'payments')) throw new ForbiddenException();
    return tx.financeWallet.findMany({
      where: { id: { in: walletIds }, schoolId: r.actor.schoolId, kind: 'CASH', active: true },
      select: { id: true, name: true, code: true, cashLimit:true, pettyCash:true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 101,
    });
  }

  async activeShift(tx: Tx, r: AuthRequest, walletId: string) {
    const shift = await tx.cashierShift.findFirst({
      where: { schoolId: r.actor.schoolId, walletId, cashierId: r.actor.id, closedAt: null },
    });
    if (!shift) throw new SettingsError('Avval kassada smena oching.', 409);
    return shift;
  }

  private range(today: Date, period?: string) {
    const start = new Date(today);
    if (period === 'WEEK') start.setUTCDate(today.getUTCDate() - (today.getUTCDay() + 6) % 7);
    if (period === 'MONTH') start.setUTCDate(1);
    return start;
  }

  configure(r:AuthRequest,b:D.CashWalletPolicy) {
    if(r.actor.role!=='DIRECTOR') throw new ForbiddenException();
    safeText(b.reason);
    return this.desk.command(r,'CASH_WALLET_CONFIGURED',b,async(tx)=>{
      const old=await tx.financeWallet.findFirst({where:{id:b.walletId,schoolId:r.actor.schoolId,active:true,kind:'CASH'}});
      if(!old)throw new NotFoundException();
      if(old.version!==b.version)throw new SettingsError('Kassa sozlamasi o‘zgargan. Yangilang.',409);
      const next=await tx.financeWallet.update({where:{id:old.id},data:{
        cashLimit:b.cashLimit?money(b.cashLimit):null,pettyCash:b.pettyCash,version:{increment:1},
      }});
      await this.desk.record(tx,r,'WALLET_POLICY',old.id,{cashLimit:next.cashLimit,pettyCash:next.pettyCash},
        {cashLimit:old.cashLimit,pettyCash:old.pettyCash},b.reason);
      return {id:next.id,version:next.version};
    });
  }

  private async totals(tx: Tx, schoolId: string, walletId: string, start: Date, on: Date, openedAt?: Date) {
    const time = openedAt ? Prisma.sql`AND "createdAt" >= ${openedAt}` : Prisma.empty;
    const parts = await tx.$queryRaw<{kind:string;amount:Prisma.Decimal}[]>`
      SELECT kind, sum(amount) amount FROM (
        SELECT kind, "cashDelta" amount FROM "FinanceOperation"
        WHERE "schoolId"=${schoolId} AND "walletId"=${walletId}::uuid
          AND "paidAt" BETWEEN ${start}::date AND ${on}::date AND "cashDelta"<>0 ${time}
        UNION ALL
        SELECT kind, amount FROM "FinanceCashEntry"
        WHERE "schoolId"=${schoolId} AND "walletId"=${walletId}::uuid
          AND date BETWEEN ${start}::date AND ${on}::date ${time}
      ) movement GROUP BY kind, (amount>0)`;
    return {
      income: parts.reduce((sum, row) => row.amount.gt(0) ? sum.add(row.amount) : sum, zero()),
      outflow: parts.reduce((sum, row) => row.amount.lt(0) ? sum.sub(row.amount) : sum, zero()),
      parts: parts.map(row => ({ kind: row.kind, amount: textMoney(row.amount) })),
    };
  }

  workspace(r: AuthRequest, q: D.CashQuery) {
    return this.desk.run(r, async (tx, a) => {
      const wallets = await this.wallets(tx, r, a.mode, a.walletIds);
      const walletId = q.walletId ?? (q.view==='PETTY' ? wallets.find(w=>w.pettyCash)?.id : undefined) ?? wallets[0]?.id;
      if (!walletId) return { wallets, today: schoolToday(), shift: null, shifts: [], orders: [] };
      if (!wallets.some(wallet => wallet.id === walletId)) throw new NotFoundException();
      const schoolId = r.actor.schoolId, today = dateOnly(schoolToday()), from = this.range(today, q.period);
      const own = { schoolId, walletId, cashierId: r.actor.id };
      const kind = q.view === 'INCOME' ? { in:['STUDENT','OTHER','ACCOUNTANT_RECEIPT'] } :
        q.view === 'HANDOVER' ? 'HANDOVER' : q.view === 'PETTY' ? 'PETTY' : undefined;
      const [shift, shifts, orders, balance, totals] = await Promise.all([
        tx.cashierShift.findFirst({ where: { ...own, closedAt: null } }),
        tx.cashierShift.findMany({ where: own, orderBy: [{ openedAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 25, take: 26 }),
        tx.cashierOrder.findMany({ where: { ...own, kind, createdAt: { gte: new Date(civil(from) + 'T00:00:00+05:00') } },
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (q.page - 1) * 25, take: 26 }),
        this.desk.balance(tx, r, walletId),
        this.totals(tx, schoolId, walletId, from, today),
      ]);
      const current = shift ? await this.totals(tx, schoolId, walletId, shift.businessDay, today, shift.openedAt) : null;
      const week = this.range(today,'WEEK');
      const chart=await tx.$queryRaw<Array<{day:Date;income:Prisma.Decimal;outflow:Prisma.Decimal}>>`
        SELECT posting_day AS day, COALESCE(sum(amount) FILTER(WHERE amount>0),0) income,
          COALESCE(-sum(amount) FILTER(WHERE amount<0),0) outflow FROM (
          SELECT "cashDelta" amount,"paidAt" AS posting_day FROM "FinanceOperation"
          WHERE "schoolId"=${schoolId} AND "walletId"=${walletId}::uuid AND "paidAt" BETWEEN ${week}::date AND ${today}::date AND "cashDelta"<>0
          UNION ALL
          SELECT amount,date AS posting_day FROM "FinanceCashEntry"
          WHERE "schoolId"=${schoolId} AND "walletId"=${walletId}::uuid AND date BETWEEN ${week}::date AND ${today}::date
        ) movement GROUP BY posting_day ORDER BY posting_day`;
      const movements=q.view==='BOOK' ? await tx.$queryRaw<Array<{id:string; kind:string; amount:Prisma.Decimal; at:Date; balance:Prisma.Decimal}>>`
        SELECT id,kind,amount,at, ${balance.minus(totals.income).add(totals.outflow)}::numeric +
          sum(amount) OVER (ORDER BY posting_day,at,id) AS balance FROM (
          SELECT id,kind,"cashDelta" amount,"createdAt" at,"paidAt" AS posting_day FROM "FinanceOperation"
          WHERE "schoolId"=${schoolId} AND "walletId"=${walletId}::uuid AND "paidAt" BETWEEN ${from}::date AND ${today}::date AND "cashDelta"<>0
          UNION ALL
          SELECT id,kind,amount,"createdAt" at,date AS posting_day FROM "FinanceCashEntry"
          WHERE "schoolId"=${schoolId} AND "walletId"=${walletId}::uuid AND date BETWEEN ${from}::date AND ${today}::date
        ) movement ORDER BY posting_day DESC,at DESC,id DESC LIMIT 26 OFFSET ${(q.page-1)*25}` : [];
      return {
        wallets, walletId, today: civil(today), from: civil(from), balance: textMoney(balance),
        shift: shift ? { ...shift, income: textMoney(current!.income), outflow: textMoney(current!.outflow), expected: textMoney(balance) } : null,
        shifts: shifts.slice(0,25), shiftNext: shifts.length > 25,
        orders: orders.slice(0,25).map(orderView), orderNext: orders.length > 25,
        movements: movements.slice(0,25), bookNext:movements.length>25, chart,
        income: textMoney(totals.income), outflow: textMoney(totals.outflow), parts: totals.parts,
      };
    });
  }

  open(r: AuthRequest, b: D.CashShift) {
    safeText(b.reason);
    return this.desk.command(r, 'CASHIER_SHIFT_OPEN', b, async (tx, a) => {
      const wallet = (await this.wallets(tx, r, a.mode, a.walletIds)).find(w => w.id === b.walletId);
      if (!wallet) throw new NotFoundException();
      const schoolId = r.actor.schoolId, today = schoolToday();
      await this.desk.dated(tx, r, today);
      const active = await tx.cashierShift.findFirst({ where: { schoolId, walletId: b.walletId, closedAt: null } });
      if (active) throw new SettingsError('Bu kassada ochiq smena bor.', 409);
      const opening = await this.desk.balance(tx, r, b.walletId);
      const row = await tx.cashierShift.create({ data: { schoolId, walletId:b.walletId, cashierId:r.actor.id,
        businessDay:dateOnly(today), opening, openedAt:new Date() } });
      await this.desk.record(tx,r,'SHIFT_OPENED',row.id,{ walletId: b.walletId, opening:textMoney(opening) },undefined,b.reason);
      return { id:row.id };
    });
  }

  close(r: AuthRequest, b: D.CashShift) {
    safeText(b.reason);
    return this.desk.command(r, 'CASHIER_SHIFT_CLOSE', b, async (tx, a) => {
      const wallets = await this.wallets(tx, r, a.mode, a.walletIds);
      const wallet=wallets.find(w=>w.id===b.walletId);
      if (!wallet) throw new NotFoundException();
      const shift = await this.activeShift(tx, r, b.walletId);
      if (!b.denominations?.length) throw new SettingsError('Naqd pul sanoq natijasini kiriting.');
      const schoolId = r.actor.schoolId, amount = counted(b.denominations), expected = await this.desk.balance(tx, r, b.walletId);
      if (await tx.cashierOrder.count({ where: { schoolId, shiftId:shift.id, status:'PENDING' } }))
        throw new SettingsError('Avval kassa topshirish va qabul qilish so‘rovlarini yakunlang.', 409);
      const totals = await this.totals(tx, schoolId, b.walletId, shift.businessDay, dateOnly(schoolToday()), shift.openedAt);
      const difference = amount.sub(expected);
      await tx.cashierShift.update({ where:{id:shift.id}, data:{closedAt:new Date(), counted:amount, expected,
        ...{income:totals.income,outflow:totals.outflow}, denominations:b.denominations as unknown as Prisma.InputJsonValue, reason:b.reason} });
      await this.desk.record(tx,r,'SHIFT_CLOSED',shift.id,{ counted:textMoney(amount), expected:textMoney(expected), difference:textMoney(difference) },undefined,b.reason);
      if (!difference.isZero()) {
        const id = randomUUID();
        await tx.financeCashierReview.create({ data:{ id, schoolId, authorId:r.actor.id, walletId:b.walletId, kind:'CASH_DIFFERENCE', difference, reason:b.reason } });
        await this.desk.record(tx,r,'SHIFT_DIFFERENCE',id,{ shiftId:shift.id, difference:textMoney(difference) },undefined,b.reason);
      }
      return { id:shift.id, difference:textMoney(difference) };
    });
  }

  order(r: AuthRequest, b: D.CashOrder) {
    safeText(b.reason,b.party);
    return this.desk.command(r,'CASHIER_ORDER_CREATE',b,async(tx,a)=>{
      const wallets = await this.wallets(tx, r, a.mode, a.walletIds);
      const wallet=wallets.find(w=>w.id===b.walletId);
      if (!wallet) throw new NotFoundException();
      const shift = await this.activeShift(tx,r,b.walletId);
      const amount = money(b.amount), schoolId = r.actor.schoolId, today = schoolToday();
      const pending = ['HANDOVER','ACCOUNTANT_RECEIPT'].includes(b.kind);
      if (!amount.gt(0) || (b.kind === 'PETTY' && amount.gt(500000)))
        throw new SettingsError('Summa ruxsat etilgan chegarada bo‘lishi kerak.');
      if (civil(shift.businessDay) !== today) throw new SettingsError('Oldingi smenani yoping.',409);
      await this.desk.dated(tx,r,today);
      if (b.kind === 'HANDOVER' && (!b.denominations?.length || !counted(b.denominations).eq(amount)))
        throw new SettingsError('Sanalgan kupyuralar summasi topshirish summasiga teng bo‘lsin.');
      if (b.kind === 'PETTY' && !wallet.pettyCash) throw new SettingsError('Mayda xarajat uchun kichik kassani tanlang.');
      if (b.kind === 'PETTY' && !b.attachmentId) throw new SettingsError('Chek biriktiring.');
      if (b.attachmentId && !await tx.financeAttachment.findFirst({ where:{id:b.attachmentId,schoolId,authorId:r.actor.id} }))
        throw new NotFoundException();
      if (pending && await tx.cashierOrder.count({where:{shiftId:shift.id,status:'PENDING'}}) >= 10)
        throw new SettingsError('Smenada 10 ta tasdiq kutilmoqda.',409);
      if (['PETTY','HANDOVER'].includes(b.kind) && (await this.desk.balance(tx,r,b.walletId)).lt(amount))
        throw new SettingsError('Kassada yetarli mablag‘ yo‘q.',409);
      const row = await tx.cashierOrder.create({ data:{
        schoolId,walletId:b.walletId,cashierId:r.actor.id,shiftId:shift.id,kind:b.kind,
        status:pending?'PENDING':'POSTED', amount, reason:b.reason, party:b.party?.trim() ?? '',
        finishedAt:pending?null:new Date(), attachmentId:b.attachmentId,
        denominations:b.denominations as unknown as Prisma.InputJsonValue | undefined,
      } });
      await this.desk.record(tx,r,'CASH_ORDER',row.id,{ kind:row.kind, status:row.status, amount:textMoney(amount) },undefined,b.reason);
      if (!pending) await this.post(tx,r,row,b.kind === 'PETTY' ? amount.neg() : amount);
      return orderView(row);
    });
  }

  private async post(tx: Tx,r: AuthRequest,row:CashierOrder,amount:Prisma.Decimal) {
    const entry=await tx.financeCashEntry.create({data:{schoolId:row.schoolId,walletId:row.walletId,amount,
      date:dateOnly(schoolToday()),kind:'CASHIER_'+row.kind,sourceId:row.id,actorId:r.actor.id,reason:row.reason}});
    await this.desk.record(tx,r,'CASH_POSTED',entry.id,{orderId:row.id,amount:textMoney(amount)},undefined,row.reason);
  }

  incoming(r: AuthRequest) {
    return this.desk.run(r,async(tx)=>{
      if (r.actor.role!=='ACCOUNTANT' || !financeAreaAllowed(r,'approvals')) throw new ForbiddenException();
      const schoolId=r.actor.schoolId;
      const [orders,wallets] = await Promise.all([
        tx.cashierOrder.findMany({ where:{schoolId, status:'PENDING'}, orderBy:{createdAt:'asc'},take:25 }),
        tx.financeWallet.findMany({where:{schoolId,active:true,kind:'CASH'},select:{id:true,name:true},orderBy:{name:'asc'},take:101}),
      ]);
      return {items:orders.map(row=>({...orderView(row), walletId:row.walletId})),wallets};
    });
  }

  alerts(r:AuthRequest) {
    if(r.actor.role!=='DIRECTOR') throw new ForbiddenException();
    return this.desk.run(r,async(tx)=>{
      const schoolId=r.actor.schoolId;
      const from=new Date(Date.now()-30*86400000);
      const [handover,differences,overdue]=await Promise.all([
        tx.cashierOrder.findMany({where:{schoolId,kind:'HANDOVER',amount:{gt:20000000},createdAt:{gte:from}},
          orderBy:{createdAt:'desc'},take:15}),
        tx.financeCashierReview.findMany({where:{schoolId,kind:'CASH_DIFFERENCE',OR:[{difference:{gt:100000}},{difference:{lt:-100000}}],
          createdAt:{gte:from}},select:{id:true,difference:true,status:true,createdAt:true},orderBy:{createdAt:'desc'},take:15}),
        tx.cashierPayout.findMany({where:{schoolId,kind:'ADVANCE',status:'PAID',dueAt:{lt:dateOnly(schoolToday())}},
          select:{id:true,recipientName:true,amount:true,dueAt:true},orderBy:{dueAt:'asc'},take:15}),
      ]);
      return {handover:handover.map(orderView),differences,overdue};
    });
  }

  resolve(r: AuthRequest,id:string,b:D.CashDecision) {
    if (r.actor.role!=='ACCOUNTANT' || !financeAreaAllowed(r,'approvals') || !financeAreaAllowed(r,'wallets','update'))
      throw new ForbiddenException();
    safeText(b.reason);
    return this.desk.command(r,'CASHIER_ORDER_RESOLVE:'+id,b,async(tx,a)=>{
      const schoolId=r.actor.schoolId, row=await tx.cashierOrder.findFirst({where:{id,schoolId,status:'PENDING'}});
      if (!row) throw new NotFoundException();
      const today=schoolToday(), status=b.result==='ACCEPT'?'POSTED':'RETURNED';
      if (status==='POSTED') {
        if (!b.counterpartWalletId) throw new SettingsError('Qarshi kassani tanlang.');
        const other=await this.desk.wallet(tx,r,a,b.counterpartWalletId);
        if (other.kind!=='CASH' || other.id===row.walletId || civil(other.openingDate)>today) throw new SettingsError('Boshqa faol naqd kassani tanlang.');
        const shift=await tx.cashierShift.findFirst({where:{id:row.shiftId,schoolId,closedAt:null}});
        if (!shift || civil(shift.businessDay)!==today) throw new SettingsError('Amaldagi smena talab qilinadi.',409);
        const out=row.kind==='HANDOVER'?row.walletId:other.id;
        if ((await this.desk.balance(tx,r,out)).lt(row.amount)) throw new SettingsError('Kassada yetarli mablag‘ yo‘q.',409);
        await this.desk.dated(tx,r,today);
        for (const [walletId,amount] of [[out,row.amount.neg()], [out===other.id?row.walletId:other.id,row.amount]] as const) {
          const entry=await tx.financeCashEntry.create({data:{schoolId,walletId,amount,date:dateOnly(today),kind:'TRANSFER',
             sourceId:row.id,actorId:r.actor.id,reason:b.reason}});
          await this.desk.record(tx,r,'CASH_POSTED',entry.id,{walletId,amount:textMoney(amount)},undefined,b.reason);
        }
      }
      await tx.cashierOrder.update({where:{id},data:{status,finishedAt:new Date(),decisionById:r.actor.id,decision:b.reason}});
      await this.desk.record(tx,r,'CASH_ORDER_DECIDED',id,{status},{status:row.status},b.reason);
      return {status};
    });
  }

  document(r: AuthRequest,id:string,receipt=false) {
    return this.desk.run(r,async(tx,a)=>{
      const wallets=await this.wallets(tx,r,a.mode,a.walletIds);
      const row=await tx.cashierOrder.findFirst({where:{id,schoolId:r.actor.schoolId,cashierId:r.actor.id,
        walletId:{in:wallets.map(w=>w.id)},status:'POSTED'}});
      if (!row) throw new NotFoundException();
      const payment=receipt && row.kind==='STUDENT' && row.sourceId ? await tx.financeOperation.findFirst({where:{
        id:row.sourceId,schoolId:row.schoolId,actorId:r.actor.id,walletId:row.walletId,kind:'PAYMENT',method:'CASH',
      },select:{receiptNumber:true,studentId:true}}) : null;
      if(receipt&&!payment)throw new NotFoundException();
      const pupil=payment ? await tx.student.findFirst({where:{schoolId:row.schoolId,id:payment.studentId},select:{firstName:true,lastName:true}}) : null;
      await this.desk.record(tx,r,receipt?'CASHIER_RECEIPT_PRINTED':'CASH_ORDER_PRINTED',id,{kind:row.kind});
      return receiptPdf([
        receipt?'TO‘LOV KVITANSIYASI':row.kind==='HANDOVER'?'TOPSHIRISH AKTI':row.kind==='PETTY'?'CHIQIM KASSA ORDERI':'KIRIM KASSA ORDERI',
        '№ '+(payment?.receiptNumber ?? row.number.toString()), row.createdAt.toLocaleString('uz-UZ',{timeZone:'Asia/Tashkent'}),
        ...(pupil?[pupil.lastName+' '+pupil.firstName,'Ichki kvitansiya. Fiskal chek emas.']:[]),
        wallets.find(w=>w.id===row.walletId)!.name, row.party, textMoney(row.amount)+' so‘m', row.reason,
        ...(row.tendered ? ['Berilgan naqd '+textMoney(row.tendered),'Qaytim '+textMoney(row.tendered.sub(row.amount))] : []),
        'Kassir: '+r.actor.name, 'Imzo: __________________',
      ]);
    },true);
  }

  statement(r:AuthRequest,q:D.CashQuery) {
    return this.desk.run(r,async(tx,a)=>{
      const wallets=await this.wallets(tx,r,a.mode,a.walletIds);
      const wallet=wallets.find(w=>w.id===q.walletId);
      if(!wallet)throw new NotFoundException();
      const schoolId=r.actor.schoolId,today=dateOnly(schoolToday()),from=this.range(today,q.period);
      const [school,totals,closing,shift]=await Promise.all([
        tx.school.findUniqueOrThrow({where:{id:schoolId},select:{name:true}}),
        this.totals(tx,schoolId,wallet.id,from,today),this.desk.balance(tx,r,wallet.id),
        tx.cashierShift.findFirst({where:{schoolId,walletId:wallet.id,cashierId:r.actor.id,closedAt:{not:null}},
          orderBy:{closedAt:'desc'},select:{closedAt:true,counted:true,denominations:true}}),
      ]);
      const opening=closing.sub(totals.income).add(totals.outflow);
      await this.desk.record(tx,r,'CASH_STATEMENT_PRINTED',wallet.id,{from:civil(from),to:civil(today)});
      const kindText:Record<string,string>={
        PAYMENT:'O‘quvchi to‘lovi',TRANSFER:'Kassalararo o‘tkazma',REFUND:'To‘lov qaytarish',REVERSE:'Bekor qilish',
        CASHIER_OTHER:'Boshqa kirim',CASHIER_PETTY:'Mayda xarajat',CASHIER_SALARY:'Naqd ish haqi',
        CASHIER_ADVANCE:'Xarid avansi',CASHIER_ADVANCE_RETURN:'Avans qoldig‘i',EXPENSE:'Xarajat',PAYROLL:'Ish haqi',
      };
      const counts=Array.isArray(shift?.denominations)?shift.denominations as unknown as D.CashCount[]:[];
      return receiptPdf([
        school.name,'KASSA HISOBOTI',wallet.name,civil(from)+' — '+civil(today),
        'Boshlang‘ich qoldiq '+textMoney(opening)+' so‘m','Kirim '+textMoney(totals.income)+' so‘m',
        'Chiqim '+textMoney(totals.outflow)+' so‘m','Qoldiq '+textMoney(closing)+' so‘m',
        ...totals.parts.map(row=>(kindText[row.kind]??row.kind)+' · '+row.amount+' so‘m'),
        ...(shift?['So‘nggi sanoq '+textMoney(shift.counted??0)+' so‘m',...counts.filter(row=>row.count>0).map(row=>row.note+' × '+row.count)]:[]),
        'Kassir: '+r.actor.name,
      ]);
    },true);
  }

  students(r:AuthRequest,q:D.CashQuery) {
    return this.desk.run(r,async(tx,a)=>{
      if (!(await this.wallets(tx,r,a.mode,a.walletIds)).length) throw new ForbiddenException();
      const schoolId=r.actor.schoolId,today=dateOnly(schoolToday());
      const phrase=q.q?.trim() ?? '';
      const contracts=phrase.length>=2 ? await tx.financeContract.findMany({
        where:{schoolId,number:{contains:phrase,mode:'insensitive'}},select:{studentId:true},take:51,
      }) : [];
      const classes=await tx.schoolClass.findMany({where:{schoolId,academicYear:{status:'ACTIVE'}},
        select:{id:true,code:true},orderBy:{code:'asc'},take:101});
      if (!q.studentId && phrase.length < 2 && !q.classId) return {classes,items:[],hasNext:false};
      const students=await tx.student.findMany({
        where:{schoolId,status:{in:['ACTIVE','PROBATION']}, ...(q.studentId ? {id:q.studentId} : {}),
          ...(phrase.length>=2 ? {OR:[
            {studentNo:{contains:phrase,mode:'insensitive'}},
            {AND:phrase.split(/\s+/).map(word=>({OR:[
              {lastName:{contains:word,mode:'insensitive'}},{firstName:{contains:word,mode:'insensitive'}},
            ]}))},
            {id:{in:contracts.map(row=>row.studentId)}},
          ]} : {}),
          ...(q.classId ? {enrollments:{some:{schoolId,classId:q.classId,startDate:{lte:today},endDate:{gt:today}}}} : {}),
        },
        select:{id:true,studentNo:true,lastName:true,firstName:true,enrollments:{
          where:{schoolId,startDate:{lte:today},endDate:{gt:today}},select:{schoolClass:{select:{code:true}}},take:1,
        }},
        orderBy:[{lastName:'asc'},{firstName:'asc'},{id:'asc'}],skip:q.studentId?0:(q.page-1)*25,take:26,
      });
      const ids=students.slice(0,25).map(p=>p.id);
      const [matches,balances]=await Promise.all([
        tx.financeContract.findMany({where:{schoolId,studentId:{in:ids},status:'ACTIVE'},select:{studentId:true,number:true},
          orderBy:[{createdAt:'desc'},{id:'asc'}],distinct:['studentId'],take:25}),
        tx.financeOperation.groupBy({by:['studentId'],where:{schoolId,studentId:{in:ids}},_sum:{debtDelta:true}}),
      ]);
      let invoices: { id:string; number:string; due:string; amount:string }[] | undefined;
      if (q.studentId && students.length) {
        const related=await tx.financeInvoice.findMany({where:{schoolId,studentId:q.studentId,status:'ISSUED'},
          orderBy:[{dueDate:'asc'},{id:'asc'}], select:{id:true,number:true,dueDate:true,total:true},take:101});
        if (related.length>100) throw new SettingsError('Hisoblar soni chegaradan oshdi. Buxgalterga murojaat qiling.',409);
        const invoiceIds=related.map(row=>row.id);
        const [paid,adjusted]=await Promise.all([
          tx.financeAllocation.groupBy({by:['invoiceId'],where:{schoolId,invoiceId:{in:invoiceIds}},_sum:{amount:true}}),
          tx.financeOperation.groupBy({by:['invoiceId'],where:{schoolId,invoiceId:{in:invoiceIds},kind:'ADJUSTMENT'},_sum:{invoiceDelta:true}}),
        ]);
        const payments=new Map(paid.map(row=>[row.invoiceId,row._sum.amount??zero()]));
        const adjustments=new Map(adjusted.map(row=>[row.invoiceId,row._sum.invoiceDelta??zero()]));
        invoices=related.flatMap(row=>{
          const balance=row.total.add(adjustments.get(row.id)??0).sub(payments.get(row.id)??0);
          return balance.gt(0)?[{id:row.id,number:row.number,due:civil(row.dueDate),amount:textMoney(balance)}]:[];
        });
      }
      return {classes,hasNext:students.length>25,items:students.slice(0,25).map(p=>{
        const balance=balances.find(row=>row.studentId===p.id)?._sum.debtDelta ?? zero();
        return {id:p.id, name:p.lastName+' '+p.firstName, studentNo:p.studentNo,
          classCode:p.enrollments[0]?.schoolClass.code, contract:matches.find(row=>row.studentId===p.id)?.number,
          hasDebt:balance.gt(0), ...(q.studentId ? {debt:textMoney(balance),invoices} : {}),
        };
      })};
    });
  }
}
