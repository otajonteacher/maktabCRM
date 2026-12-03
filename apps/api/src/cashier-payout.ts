import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type CashierPayout } from '@prisma/client';
import { AuthRequest } from './security';
import { FinanceDesk } from './finance-desk';
import { CashierDesk } from './cashier-desk';
import { financeAreaAllowed, type FinanceArea } from './finance-page-permissions';
import { money, textMoney, rejectCardNumber } from './finance-rules';
import { dateOnly, schoolToday } from './student-rules';
import { SettingsError } from './settings-rules';
import { receiptPdf } from './finance-pdf';
import * as D from './cashier-dto';
import type { FinanceCommand } from './finance-dto';

type Tx = Prisma.TransactionClient;
const area: Record<string, FinanceArea> = { SALARY:'payroll', ADVANCE:'expenses', REFUND:'refunds' };
const view = (p:CashierPayout) => ({
  id:p.id, number:p.number.toString(), kind:p.kind, status:p.status, amount:textMoney(p.amount), recipient:p.recipientName,
  reason:p.reason, createdAt:p.createdAt, confirmedAt:p.confirmedAt, paidAt:p.paidAt, dueAt:p.dueAt,
  spent:p.spent===null?null:textMoney(p.spent), settledAt:p.settledAt,
});

@Injectable()
export class CashierPayouts {
  constructor(private readonly desk:FinanceDesk, private readonly cashier:CashierDesk) {}

  options(r:AuthRequest,q:D.PayoutQuery) {
    return this.desk.run(r,async(tx)=>{
      const kind=q.kind ?? 'ADVANCE';
      if (r.actor.role!=='ACCOUNTANT'||!financeAreaAllowed(r,area[kind])) throw new ForbiddenException();
      const schoolId=r.actor.schoolId;
      const [people, grants, wallets] = await Promise.all([
        tx.user.findMany({where:{schoolId,active:true,role:kind==='REFUND'?'PARENT':{in:['TEACHER','ASSISTANT','ACCOUNTANT','DIRECTOR']}},
          select:{id:true,name:true},orderBy:{name:'asc'},skip:(q.page-1)*40,take:41}),
        tx.financeWalletGrant.findMany({where:{schoolId,active:true},select:{walletId:true,userId:true},take:201}),
        tx.financeWallet.findMany({where:{schoolId,active:true,kind:'CASH'},select:{id:true,name:true},orderBy:{name:'asc'},take:101}),
      ]);
      const cashiers=await tx.staffProfile.findMany({
        where:{schoolId,active:true,staffType:'CASHIER',userId:{in:grants.map(g=>g.userId)}},
        select:{userId:true,firstName:true,lastName:true},take:101,
      });
      const sources=kind==='SALARY' ? (await tx.financePayroll.findMany({where:{schoolId,status:'APPROVED'},
        select:{id:true,month:true},orderBy:{month:'desc'},take:24})).map(row=>({id:row.id,name:row.month.toISOString().slice(0,7)})) :
        kind==='REFUND' ? (await tx.financeApproval.findMany({where:{schoolId,kind:'REFUND',status:'APPROVED'},
          select:{id:true,reason:true},orderBy:{createdAt:'desc'},take:50})).map(row=>({id:row.id,name:row.reason})) : [];
      return {people:people.slice(0,40),hasNext:people.length>40,
        cashiers:cashiers.map(p=>({id:p.userId,name:p.lastName+' '+p.firstName})),grants,wallets,sources};
    });
  }

  assign(r:AuthRequest,b:D.PayoutAssign) {
    return this.desk.command(r,'CASHIER_PAYOUT_ASSIGN',b,async(tx)=>{
      if (r.actor.role!=='ACCOUNTANT'||!financeAreaAllowed(r,area[b.kind],'create')) throw new ForbiddenException();
      const schoolId=r.actor.schoolId, today=dateOnly(schoolToday());
      if (b.cashierId===b.recipientId||b.cashierId===r.actor.id) throw new SettingsError('Kassir va oluvchi alohida hisoblar bo‘lishi kerak.');
      rejectCardNumber(b.reason);
      const [wallet,recipient,cashier,grant]=await Promise.all([
        tx.financeWallet.findFirst({where:{schoolId,id:b.walletId,kind:'CASH',active:true,openingDate:{lte:today}}}),
        tx.user.findFirst({where:{schoolId,id:b.recipientId,active:true},select:{id:true,name:true,role:true}}),
        tx.staffProfile.findFirst({where:{schoolId,userId:b.cashierId,staffType:'CASHIER',active:true,startDate:{lte:today},
          employmentStatus:{in:['ACTIVE','PROBATION']},OR:[{endDate:null},{endDate:{gte:today}}],
        },select:{id:true}}),
        tx.financeWalletGrant.findFirst({where:{schoolId,userId:b.cashierId,walletId:b.walletId,active:true}}),
      ]);
      if (!wallet||!recipient||!cashier||!grant) throw new NotFoundException();
      let amount:Prisma.Decimal, payrollId:string|undefined, approvalId:string|undefined, directorId:string|undefined;
      if(b.kind==='SALARY') {
        const payroll=b.sourceId&&await tx.financePayroll.findFirst({where:{schoolId,id:b.sourceId,status:'APPROVED',decidedById:{not:null}}});
        const person=await tx.staffProfile.findFirst({where:{schoolId,userId:recipient.id},select:{id:true}});
        const line=payroll&&person&&(payroll.rows as {staffId:string;total:string}[]).find(p=>p.staffId===person.id);
        if(!payroll||!line||!payroll.decidedById||b.amount!==undefined) throw new SettingsError('Tasdiqlangan vedomostdagi xodimni tanlang.');
        if(await tx.cashierPayout.count({where:{schoolId,payrollId:payroll.id,recipientId:recipient.id}}))
          throw new SettingsError('Xodim uchun ushbu vedomostdan topshiriq yaratib bo‘lingan.',409);
        amount=money(line.total); payrollId=payroll.id; directorId=payroll.decidedById;
      } else if (b.kind==='REFUND') {
        const approval=b.sourceId&&await tx.financeApproval.findFirst({where:{schoolId,id:b.sourceId,kind:'REFUND',status:'APPROVED'}});
        if(!approval||!approval.targetId||!approval.studentId||!approval.decidedById||
          approval.createdById!==r.actor.id||recipient.role!=='PARENT'||b.amount!==undefined)
          throw new SettingsError('Buxgalter so‘ragan va direktor tasdiqlagan qaytarishni tanlang.');
        if(!await tx.user.count({where:{schoolId,id:approval.decidedById,role:'DIRECTOR'}}))
          throw new SettingsError('Qaytarish uchun direktor tasdig‘i talab qilinadi.');
        const funding=await this.desk.finance.fundingState(tx,r,approval.targetId);
        const eligible=await tx.studentGuardian.count({where:{schoolId,studentId:approval.studentId,
          financialAccess:true,cabinetAccess:true,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}],
          guardian:{schoolId,userId:recipient.id,active:true,cabinetBlocked:false,deletedAt:null,mergedIntoId:null}}});
        amount=money((approval.payload as {amount:string}).amount);
        if(!eligible||funding.root.method!=='CASH'||funding.root.walletId!==wallet.id||funding.reversed||amount.gt(funding.original.minus(funding.returned)))
          throw new SettingsError('Naqd to‘lov, shu kassa va moliyaviy vakolatli oluvchini tekshiring.');
        approvalId=approval.id;directorId=approval.decidedById;
      } else {
        if (b.sourceId || !b.amount || !await tx.staffProfile.count({where:{schoolId,userId:recipient.id,active:true,
          employmentStatus:{in:['ACTIVE','PROBATION']},startDate:{lte:today},OR:[{endDate:null},{endDate:{gte:today}}]}}))
          throw new SettingsError('Avans summasi va amaldagi xodimni tanlang.');
        amount=money(b.amount);
      }
      const status=b.kind==='ADVANCE'&&amount.gt(20000000)?'DIRECTOR':'READY';
      const row=await tx.cashierPayout.create({data:{schoolId,kind:b.kind,status,walletId:wallet.id,cashierId:b.cashierId,
        recipientId:recipient.id,recipientName:recipient.name,managerId:r.actor.id,reason:b.reason,amount,payrollId,approvalId,directorId}});
      await this.desk.record(tx,r,'PAYOUT_ASSIGNED',row.id,{kind:b.kind,status,amount:textMoney(amount)},undefined,b.reason);
      return view(row);
    });
  }

  list(r:AuthRequest,q:D.PayoutQuery) {
    return this.desk.run(r,async(tx,a)=>{
      const schoolId=r.actor.schoolId;
      const scope:Prisma.CashierPayoutWhereInput = r.actor.role==='DIRECTOR' ? {kind:'ADVANCE',status:'DIRECTOR'} :
        r.actor.role==='ACCOUNTANT' ? {kind:{in:Object.keys(area).filter(kind=>financeAreaAllowed(r,area[kind]))}} :
        a.mode==='CASHIER' ? {cashierId:r.actor.id,walletId:{in:a.walletIds},status:{not:'DIRECTOR'}} : {};
      if(!Object.keys(scope).length) throw new ForbiddenException();
      if(a.mode==='CASHIER'&&!financeAreaAllowed(r,'payments')) throw new ForbiddenException();
      const status = q.tab==='OPEN' ? {in:['READY','CONFIRMED']} :
        q.tab==='PAID' ? 'PAID' : q.tab==='CLOSED' ? {in:['SETTLED','RETURNED']} : undefined;
      const rows=await tx.cashierPayout.findMany({where:{schoolId,AND:[scope,{kind:q.kind,walletId:q.walletId,status}]},
        orderBy:[{createdAt:'desc'},{id:'asc'}],skip:(q.page-1)*25,take:26});
      return {items:rows.slice(0,25).map(view),hasNext:rows.length>25};
    });
  }

  decide(r:AuthRequest,id:string,b:D.PayoutDecision) {
    if(!['DIRECTOR','ACCOUNTANT'].includes(r.actor.role)) throw new ForbiddenException();
    rejectCardNumber(b.reason);
    return this.desk.command(r,'CASHIER_PAYOUT_DECISION:'+id,b,async(tx)=>{
      const row=await tx.cashierPayout.findFirst({where:{id,schoolId:r.actor.schoolId}});
      if(!row) throw new NotFoundException();
      if(!financeAreaAllowed(r,area[row.kind],'create')) throw new ForbiddenException();
      const director=r.actor.role==='DIRECTOR' && row.status==='DIRECTOR';
      const withdraw=r.actor.role==='ACCOUNTANT' && b.result==='RETURN' && ['READY','CONFIRMED'].includes(row.status);
      if(!director&&!withdraw) throw new SettingsError('Topshiriqni shu holatda o‘zgartirib bo‘lmaydi.',409);
      const status=b.result==='ACCEPT'?'READY':'RETURNED';
      const next=await tx.cashierPayout.update({where:{id},data:{status,...(director?{directorId:r.actor.id}:{})}});
      await this.desk.record(tx,r,'PAYOUT_DECIDED',id,{status},{status:row.status},b.reason);
      return view(next);
    });
  }

  own(r:AuthRequest) {
    return this.desk.journal.read(r,async(tx)=>{
      if (r.technicalAdmin) throw new ForbiddenException();
      const items=await tx.cashierPayout.findMany({where:{schoolId:r.actor.schoolId,recipientId:r.actor.id,
        status:{in:['READY','CONFIRMED','PAID','SETTLED']}},orderBy:{createdAt:'desc'},take:25});
      return items.map(view);
    });
  }

  acknowledge(r:AuthRequest,id:string) {
    if (r.technicalAdmin) throw new ForbiddenException();
    return this.desk.journal.transaction(r,async(tx)=>{
      const row=await tx.cashierPayout.findFirst({where:{id,schoolId:r.actor.schoolId,recipientId:r.actor.id}});
      if(!row) throw new NotFoundException();
      if(row.status==='CONFIRMED'||row.status==='PAID'||row.status==='SETTLED') return view(row);
      if(row.status!=='READY') throw new SettingsError('Topshiriq tasdiqlash uchun ochiq emas.',409);
      await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;
      const next=await tx.cashierPayout.update({where:{id},data:{status:'CONFIRMED',confirmedAt:new Date()}});
      await this.desk.record(tx,r,'PAYOUT_ACKNOWLEDGED',id,{kind:row.kind,amount:textMoney(row.amount)},undefined,'Naqd pulni shaxsiy kabinetda tasdiqlash');
      return view(next);
    });
  }

  pay(r:AuthRequest,id:string,b:FinanceCommand) {
    rejectCardNumber(b.reason);
    return this.desk.command(r,'CASHIER_PAYOUT_PAY',Object.assign({},b,{id}),async(tx,a)=>{
      const row=await this.assigned(tx,r,a.mode,a.walletIds,id);
      if(row.status!=='CONFIRMED'||!row.confirmedAt) throw new SettingsError('Oluvchining tasdig‘i kerak.',409);
      const today=schoolToday();
      const shift=await this.cashier.activeShift(tx,r,row.walletId);
      if(shift.businessDay.toISOString().slice(0,10)!==today) throw new SettingsError('Bugungi smenani oching.',409);
      if(row.kind==='SALARY'&&!await tx.financePayroll.count({where:{schoolId:row.schoolId,id:row.payrollId!,status:'APPROVED'}}))
        throw new SettingsError('Vedomost amalda tasdiqlangan bo‘lishi kerak.',409);
      if (row.kind==='REFUND') {
        const approval=await tx.financeApproval.findFirst({where:{id:row.approvalId!,schoolId:row.schoolId,status:'APPROVED',kind:'REFUND'}});
        if(!approval||!await tx.studentGuardian.count({where:{schoolId:row.schoolId,studentId:approval.studentId!,
          financialAccess:true,cabinetAccess:true,validFrom:{lte:new Date()},OR:[{validTo:null},{validTo:{gt:new Date()}}],
          guardian:{userId:row.recipientId,active:true,cabinetBlocked:false,deletedAt:null,mergedIntoId:null}}}))
          throw new SettingsError('Tasdiqlangan qaytarish yoki oluvchi vakolati o‘zgargan.',409);
        await this.desk.finance.executeRefundWithin(tx,r,approval,{version:approval.version,method:'CASH',reference:'',reason:b.reason},row.walletId);
      }
      const dueAt=row.kind==='ADVANCE'?new Date(dateOnly(today).getTime()+3*86400000):undefined;
      const next=await tx.cashierPayout.update({where:{id},data:{status:'PAID',paidAt:new Date(),dueAt}});
      await this.desk.record(tx,r,'PAYOUT_PAID',id,{kind:row.kind,amount:textMoney(row.amount)},undefined,b.reason);
      if(row.kind!=='REFUND') await this.desk.spend(tx,r,a,row.walletId,row.amount,today,'CASHIER_'+row.kind,row.id,b.reason);
      return view(next);
    });
  }

  settle(r:AuthRequest,id:string,b:D.AdvanceSettlement) {
    rejectCardNumber(b.reason);
    return this.desk.command(r,'CASHIER_PAYOUT_SETTLE',Object.assign({},b,{id}),async(tx,a)=>{
      const row=await this.assigned(tx,r,a.mode,a.walletIds,id);
      if(row.kind!=='ADVANCE'||row.status!=='PAID') throw new SettingsError('Faol avans hisobotini tanlang.',409);
      const today=schoolToday(), shift=await this.cashier.activeShift(tx,r,row.walletId);
      if(shift.businessDay.toISOString().slice(0,10)!==today) throw new SettingsError('Bugungi smenani oching.',409);
      const file=await tx.financeAttachment.findFirst({where:{id:b.attachmentId,schoolId:row.schoolId,authorId:r.actor.id}});
      if(!file) throw new NotFoundException();
      const spent=money(b.spent,true);
      if(spent.gt(row.amount)) throw new SettingsError('Sarflangan summa berilgan avansdan oshmasin.');
      const next=await tx.cashierPayout.update({where:{id},data:{status:'SETTLED',settledAt:new Date(),spent,attachmentId:file.id}});
      await this.desk.record(tx,r,'ADVANCE_SETTLED',id,{spent:textMoney(spent),attachmentId:file.id},undefined,b.reason);
      const amount=row.amount.sub(spent);
      if(amount.gt(0)) {
        await this.desk.dated(tx,r,today);
        const entry=await tx.financeCashEntry.create({data:{schoolId:row.schoolId,walletId:row.walletId,amount,date:dateOnly(today),
          kind:'CASHIER_ADVANCE_RETURN',sourceId:row.id,actorId:r.actor.id,reason:b.reason}});
        await this.desk.record(tx,r,'CASH_POSTED',entry.id,{payoutId:id,amount:textMoney(amount)},undefined,b.reason);
      }
      return view(next);
    });
  }

  private async assigned(tx:Tx,r:AuthRequest,mode:string,walletIds:string[],id:string) {
    if(mode!=='CASHIER'||!financeAreaAllowed(r,'payments')) throw new ForbiddenException();
    const row=await tx.cashierPayout.findFirst({where:{id,schoolId:r.actor.schoolId,cashierId:r.actor.id,walletId:{in:walletIds}}});
    if(!row||!await tx.financeWallet.count({where:{id:row.walletId,schoolId:row.schoolId,active:true,kind:'CASH'}}))
      throw new NotFoundException();
    return row;
  }

  document(r:AuthRequest,id:string) {
    return this.desk.run(r,async(tx,a)=>{
      const row=await this.assigned(tx,r,a.mode,a.walletIds,id);
      if(!['PAID','SETTLED'].includes(row.status)) throw new NotFoundException();
      const wallet=await this.desk.wallet(tx,r,a,row.walletId);
      await this.desk.record(tx,r,'PAYOUT_PRINTED',id,{kind:row.kind});
      return receiptPdf(['CHIQIM KASSA ORDERI','№ '+row.number.toString(),row.paidAt!.toLocaleString('uz-UZ',{timeZone:'Asia/Tashkent'}),
        wallet.name,row.recipientName,textMoney(row.amount)+' so‘m',row.reason,'Oluvchi tasdig‘i: shaxsiy kabinet','Kassir: '+r.actor.name]);
    },true);
  }
}
