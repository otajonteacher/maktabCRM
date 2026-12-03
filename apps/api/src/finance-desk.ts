import { financeAreaAllowed, hasScopedFinance } from "./finance-page-permissions";
import {employeeGrant} from "./delegated-access";
import { financeBankReference } from "./finance-bank-reference";
import { financeTransaction } from "./finance-scope";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuthRequest } from "./security";
import { JournalService } from "./journal";
import { FinanceService } from "./finance";
import { FinanceCommand } from "./finance-dto";
import {
  canonical,
  money,
  textMoney,
  zero,
  monthDate,
  afterMonth,
} from "./finance-rules";
import { digest, encrypt, decrypt } from "./crypto";
import { dateOnly, schoolToday } from "./student-rules";
import { SettingsError } from "./settings-rules";
import { sanitizeExcuseDocument } from "./excuse-document";
import * as D from "./finance-desk-dto";
type Tx = Prisma.TransactionClient;
type DeskAccess = {
  mode: "MANAGER" | "CASHIER" | "REQUESTOR";
  approve: boolean;
  payroll: boolean;
  write?: boolean;
  create?: boolean;
  update?: boolean;
  export?: boolean;
  walletIds: string[];
};
const fail = (message: string, status = 400): never => {
  throw new SettingsError(message, status);
};
const json = (x: unknown) =>
  JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const named = (p: { lastName: string; firstName: string }) =>
  p.lastName + " " + p.firstName;
const cap = (rows: unknown[], n = 5000) => {
  if (rows.length > n)
    fail("Ma’lumot hajmi katta. Davr yoki sinf filtrini toraytiring.", 413);
};
const sum = (rows: Prisma.Decimal[]) => rows.reduce((a, b) => a.add(b), zero());
@Injectable()
export class FinanceDesk {
  constructor(
    readonly journal: JournalService,
    readonly finance: FinanceService,
  ) {}
  async access(tx: Tx, r: AuthRequest): Promise<DeskAccess> {
    const employee = ["ASSISTANT","TEACHER"].includes(r.actor.role);
    const p = employee ? await tx.staffProfile.findFirst({
      where:{schoolId:r.actor.schoolId,userId:r.actor.id},select:{staffType:true, active:true,employmentStatus:true,startDate:true,endDate:true},
    }) : null;
    const today = dateOnly(schoolToday());
    const active = p?.active && ["ACTIVE","PROBATION"].includes(p.employmentStatus) && p.startDate<=today &&
      (!p.endDate || p.endDate>=today);
    if(p?.staffType==="CASHIER" && !active) throw new ForbiddenException();
    if(p?.staffType!=="CASHIER") {
      const delegated = await employeeGrant(tx,r,'finance');
      if(delegated && ['ALL','FINANCE'].includes(delegated.scope))return {mode:'MANAGER',approve:r.actor.role !== 'ACCOUNTANT' && delegated.approve,payroll:hasScopedFinance(r) ? financeAreaAllowed(r, "payroll") : delegated.fields.salary==='VISIBLE',export:delegated.export,create:delegated.create,update:delegated.update,write:delegated.create||delegated.update,walletIds:[]};
    }
    if (["DIRECTOR", "ACCOUNTANT"].includes(r.actor.role))
      return {
        mode: "MANAGER",
        approve: r.actor.role === "DIRECTOR",
        payroll: financeAreaAllowed(r, "payroll"),
        walletIds: [],
      };
    if (!p || !active)
      throw new ForbiddenException();
    if (p.staffType === "CASHIER")
      return {
        mode: "CASHIER",
        approve: false,
        payroll: false,
        walletIds: (
          await tx.financeWalletGrant.findMany({
            where: {
              schoolId: r.actor.schoolId,
              userId: r.actor.id,
              active: true,
            },
            select: { walletId: true },
            take: 101,
          })
        ).map((g) => g.walletId),
      };
    return { mode: "REQUESTOR", approve: false, payroll: false, walletIds: [] };
  }
  run<T>(
    r: AuthRequest,
    work: (tx: Tx, a: DeskAccess) => Promise<T>,
    write = false,
  ) {
    const scoped = financeTransaction(r);
    if (scoped) return this.access(scoped, r).then((a) => work(scoped, a));
    return this.journal.transaction(
      r,
      async (tx) => {
        const a = await this.access(tx, r);
        if (write)
          await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;
        return work(tx, a);
      },
      !write,
    );
  }
  command<T>(
    r: AuthRequest,
    kind: string,
    b: FinanceCommand,
    work: (tx: Tx, a: DeskAccess) => Promise<T>,
  ) {
    return this.run(
      r,
      async (tx, a) => {
        const cashierCommand = ["CASHIER_SHIFT_OPEN","CASHIER_SHIFT_CLOSE","CASHIER_ORDER_CREATE",
          "CASHIER_PAYOUT_PAY","CASHIER_PAYOUT_SETTLE"].includes(kind);
        if (cashierCommand) {
          if(a.mode!=="CASHIER" || !financeAreaAllowed(r,"payments","create")) throw new ForbiddenException();
          if ("walletId" in b) await this.wallet(tx,r,a,String(b.walletId));
          if ("id" in b && !await tx.cashierPayout.count({where:{id:String(b.id),schoolId:r.actor.schoolId,
            cashierId:r.actor.id,walletId:{in:a.walletIds}}})) throw new NotFoundException();
        }
        if((['SALARY','SALARY_RATE','CALCULATE'].includes(kind)||kind.startsWith('PAYROLL_'))&&!a.payroll)throw new ForbiddenException();
        const managerKinds = [
          "DEBT_SEND",
          "WALLET",
          "GRANT",
          "BUDGET",
          "SALARY",
          "SALARY_RATE",
          "CALCULATE",
          "TRANSFER",
        ];
        if (managerKinds.includes(kind) || kind.startsWith("PAYROLL_"))
          this.manager(a);
        if (["WALLET", "GRANT", "BUDGET"].includes(kind) && !a.approve)
          throw new ForbiddenException();
        if (a.mode === "CASHIER" && !cashierCommand && !["PAYMENT", "CASHIER_REVIEW_CREATE"].includes(kind))
          throw new ForbiddenException();
        if (kind === "PAYMENT") {
          if (a.mode === "REQUESTOR") throw new ForbiddenException();
          await this.wallet(tx, r, a, (b as D.DeskPayment).walletId);
        }
        if (
          (kind === "EXPENSE_APPROVE" ||
            kind === "EXPENSE_RETURN" ||
            [
              "PAYROLL_APPROVE",
              "PAYROLL_RETURN",
              "PAYROLL_CLOSE",
              "PAYROLL_REOPEN",
            ].includes(kind)) &&
          !a.approve
        )
          throw new ForbiddenException();
        const hash = digest("finance-desk:" + canonical({ kind, body: b })),
          where = {
            schoolId: r.actor.schoolId,
            actorId: r.actor.id,
            key: b.key,
          };
        const prior = await tx.financeDeskRequest.findUnique({
          where: { schoolId_actorId_key: where },
        });
        if (prior) {
          if (prior.requestHash !== hash)
            fail("Bu amal kaliti boshqa mazmun bilan ishlatilgan.", 409);
          return prior.result as T;
        }
        const result = await work(tx, a);
        const receipt = await tx.financeDeskRequest.create({
          data: { ...where, requestHash: hash, result: json(result) },
        });
        await this.record(
          tx,
          r,
          "REQUEST_COMMITTED",
          receipt.id,
          { kind },
          undefined,
          b.reason,
        );
        return result;
      },
      true,
    );
  }
  manager(a: DeskAccess) {
    if (a.mode !== "MANAGER") throw new ForbiddenException();
  }
  record(
    tx: Tx,
    r: AuthRequest,
    kind: string,
    id: string,
    after: unknown,
    before?: unknown,
    reason?: string,
  ) {
    return this.finance.record(
      tx,
      r,
      "FINANCE_DESK_" + kind,
      id,
      after,
      before,
      reason,
    );
  }
  async wallet(tx: Tx, r: AuthRequest, a: DeskAccess, id: string) {
    if (a.mode === "CASHIER" && !a.walletIds.includes(id))
      throw new NotFoundException();
    const w = await tx.financeWallet.findFirst({
      where: { id, schoolId: r.actor.schoolId, active: true },
    });
    if (!w) throw new NotFoundException();
    return w;
  }
  async balance(tx: Tx, r: AuthRequest, id: string, date = schoolToday()) {
    const w = await tx.financeWallet.findFirst({
      where: { id, schoolId: r.actor.schoolId },
    });
    if (!w) throw new NotFoundException();
    const [ops, entries] = await Promise.all([
      tx.financeOperation.aggregate({
        where: {
          schoolId: r.actor.schoolId,
          walletId: id,
          paidAt: { lte: dateOnly(date) },
        },
        _sum: { cashDelta: true },
      }),
      tx.financeCashEntry.aggregate({
        where: {
          schoolId: r.actor.schoolId,
          walletId: id,
          date: { lte: dateOnly(date) },
        },
        _sum: { amount: true },
      }),
    ]);
    return (iso(w.openingDate) <= date ? w.opening : zero())
      .add(ops._sum.cashDelta ?? 0)
      .add(entries._sum.amount ?? 0);
  }
  async dated(tx: Tx, r: AuthRequest, date: string) {
    if (date > schoolToday())
      fail("Kelgusi sanada pul operatsiyasi qayd etilmaydi.");
    await this.finance.openPeriod(tx, r, dateOnly(date));
  }
  async spend(
    tx: Tx,
    r: AuthRequest,
    a: DeskAccess,
    walletId: string,
    amount: Prisma.Decimal,
    date: string,
    kind: string,
    sourceId: string,
    reason: string,
  ) {
    const w = await this.wallet(tx, r, a, walletId);
    await this.dated(tx, r, date);
    if (iso(w.openingDate) > date) fail("Sana hisob ochilgan kundan oldin.");
    if (
      Prisma.Decimal.min(
        await this.balance(tx, r, walletId, date),
        await this.balance(tx, r, walletId),
      ).lt(amount)
    )
      fail("Tanlangan kassa/bank hisobida mablag‘ yetarli emas.", 409);
    const row = await tx.financeCashEntry.create({
      data: {
        schoolId: r.actor.schoolId,
        walletId,
        amount: amount.neg(),
        date: dateOnly(date),
        kind,
        sourceId,
        actorId: r.actor.id,
        reason,
      },
    });
    await this.record(tx, r, "CASH_POSTED", row.id, row, undefined, reason);
    return row;
  }
  meta(r: AuthRequest) {
    return this.run(r, async (tx, a) => {
      const school = await tx.school.findUniqueOrThrow({
          where: { id: r.actor.schoolId },
          select: { name: true, shortName: true, color: true, slogan: true },
        }),
        wallets = !(["payments", "expenses", "payroll", "refunds", "wallets"] as const).some((area) => financeAreaAllowed(r, area)) ? [] : await tx.financeWallet.findMany({
          where: {
            schoolId: r.actor.schoolId,
            active: true,
            ...(a.mode === "CASHIER" ? { id: { in: a.walletIds } } : {}),
          },
          orderBy: { name: "asc" },
          take: 101,
        });
      cap(wallets, 100);
      const years =
        a.mode === "REQUESTOR"
          ? []
          : await tx.academicYear.findMany({
              where: { schoolId: r.actor.schoolId },
              select: { id: true, name: true, status: true },
              orderBy: { startDate: "desc" },
              take: 30,
            });
      const items = [];
      for (const w of wallets)
        items.push({
          id: w.id,
          name: w.name,
          code: w.code,
          kind: w.kind,
          currency: w.currency,
          ...(r.actor.role==="DIRECTOR" ? {version:w.version,cashLimit:w.cashLimit,pettyCash:w.pettyCash} : {}),
          ...(a.mode === "REQUESTOR" || !financeAreaAllowed(r, "wallets")
            ? {}
            : { balance: textMoney(await this.balance(tx, r, w.id)) }),
        });
      const cashiers = a.approve && financeAreaAllowed(r, "wallets", "approve")
        ? await tx.staffProfile.findMany({
            where: {
              schoolId: r.actor.schoolId,
              active: true,
              staffType: "CASHIER",
              employmentStatus: { in: ["ACTIVE", "PROBATION"] },
              userId: { not: null },
            },
            select: { userId: true, firstName: true, lastName: true },
            take: 101,
          })
        : [];
      const grants = a.approve && financeAreaAllowed(r, "wallets", "approve")
        ? await tx.financeWalletGrant.findMany({
            where: { schoolId: r.actor.schoolId },
            select: {
              id: true,
              userId: true,
              walletId: true,
              active: true,
              version: true,
            },
            take: 1001,
          })
        : [];
      return {
        school,
        paymentMethods: [
          ...(wallets.some(w => w.kind === "CASH") ? ["CASH"] : []),
          ...(wallets.some(w => w.kind === "BANK") ? ["BANK", "TERMINAL"] : []),
        ],
        grants,
        cashiers: cashiers.map((c) => ({ id: c.userId, name: named(c) })),
        access: a,
        allowed: true,
        journalAllowed:
          r.actor.role === "TEACHER" ||
          (r.actor.role === "ASSISTANT" &&
            a.mode !== "CASHIER" &&
            Boolean(
              await tx.journalPermission.count({
                where: {
                  schoolId: r.actor.schoolId,
                  userId: r.actor.id,
                  canRead: true,
                },
              }),
            )),
        today: schoolToday(),
        currency: "UZS",
        years,
        wallets: items,
      };
    });
  }
  createWallet(r: AuthRequest, b: D.DeskWallet) {
    return this.command(r, "WALLET", b, async (tx, a) => {
      this.manager(a);
      if (!a.approve) throw new ForbiddenException();
      await this.dated(tx, r, b.date);
      if (
        (await tx.financeWallet.count({
          where: { schoolId: r.actor.schoolId },
        })) >= 100
      )
        fail("100 ta hisob chegarasi.");
      const row = await tx.financeWallet.create({
        data: {
          schoolId: r.actor.schoolId,
          name: b.name,
          kind: b.kind,
          opening: money(b.opening, true),
          openingDate: dateOnly(b.date),
          cashLimit: b.kind==="CASH" && b.cashLimit ? money(b.cashLimit) : null,
          pettyCash: b.kind==="CASH" && !!b.pettyCash,
        },
      });
      await this.record(
        tx,
        r,
        "WALLET_CREATED",
        row.id,
        row,
        undefined,
        b.reason,
      );
      return { id: row.id };
    });
  }
  grant(r: AuthRequest, b: D.DeskGrant) {
    return this.command(r, "GRANT", b, async (tx, a) => {
      if (!a.approve) throw new ForbiddenException();
      await this.wallet(tx, r, a, b.walletId);
      if (
        !(await tx.staffProfile.count({
          where: {
            schoolId: r.actor.schoolId,
            userId: b.userId,
            active: true,
            staffType: "CASHIER",
            employmentStatus: { in: ["ACTIVE", "PROBATION"] },
          },
        }))
      )
        throw new NotFoundException();
      const old = await tx.financeWalletGrant.findUnique({
        where: {
          schoolId_userId_walletId: {
            schoolId: r.actor.schoolId,
            userId: b.userId,
            walletId: b.walletId,
          },
        },
      });
      if (old && old.version !== b.version)
        fail("Kassir huquqi o‘zgargan. Yangilang.", 409);
      const row = old
        ? await tx.financeWalletGrant.update({
            where: { id: old.id, version: b.version },
            data: { active: b.active, version: { increment: 1 } },
          })
        : await tx.financeWalletGrant.create({
            data: {
              schoolId: r.actor.schoolId,
              userId: b.userId,
              walletId: b.walletId,
              active: b.active,
            },
          });
      await this.record(
        tx,
        r,
        "GRANT_CREATED",
        row.id,
        row,
        undefined,
        b.reason,
      );
      return { id: row.id };
    });
  }
  budget(r: AuthRequest, b: D.DeskBudget) {
    return this.command(r, "BUDGET", b, async (tx, a) => {
      if (!a.approve) throw new ForbiddenException();
      await this.finance.openPeriod(tx, r, monthDate(b.month));
      const where = {
          schoolId: r.actor.schoolId,
          month: monthDate(b.month),
          category: b.category,
        },
        old = await tx.financeBudget.findUnique({
          where: { schoolId_month_category: where },
        });
      if ((old?.version ?? 0) !== b.version)
        fail("Budjet o‘zgargan. Yangilang.", 409);
      const row = old
        ? await tx.financeBudget.update({
            where: { id: old.id, version: b.version },
            data: { amount: money(b.amount, true), version: { increment: 1 } },
          })
        : await tx.financeBudget.create({
            data: { ...where, amount: money(b.amount, true) },
          });
      await this.record(tx, r, "BUDGET_SAVED", row.id, row, old, b.reason);
      return { id: row.id };
    });
  }
  cashierRequest(r: AuthRequest, b: D.DeskCashierRequest) {
    return this.command(r, "CASHIER_REVIEW_CREATE", b, async (tx, a) => {
      if (a.mode !== "CASHIER") throw new ForbiddenException();
      const wallet = await this.wallet(tx, r, a, b.walletId);
      if (b.kind === "PAYMENT_REVERSAL") {
        if (!b.sourceId || b.difference !== undefined) fail("To‘lovni tanlang.");
        const { root, reversed, returned } = await this.finance.fundingState(tx, r, b.sourceId!);
        if (root.walletId !== wallet.id || root.actorId !== r.actor.id) throw new NotFoundException();
        if (root.kind !== "PAYMENT" || reversed || !returned.isZero()) fail("To‘lovni bekor qilib bo‘lmaydi.", 409);
      } else if (wallet.kind !== "CASH" || b.sourceId || b.difference === undefined || new Prisma.Decimal(b.difference).isZero()) {
        fail("Naqd kassa va nolga teng bo‘lmagan farqni kiriting.");
      }
      const sid = r.actor.schoolId, id = randomUUID();
      const [queue] = await tx.$queryRaw<{ total: number; duplicate: boolean }[]>`
        SELECT count(*)::int total,COALESCE(bool_or(kind='CASH_DIFFERENCE' AND "walletId"=${wallet.id}::uuid),false) duplicate
        FROM "FinanceCashierReview" WHERE "schoolId"=${sid} AND "authorId"=${r.actor.id}::uuid AND status='PENDING'
      `;
      if (queue.total >= 25) fail("Javobsiz so‘rovlar chegarasiga yetildi.", 429);
      if (b.kind === "CASH_DIFFERENCE" && queue.duplicate) fail("Kassa farqi bo‘yicha so‘rov allaqachon yuborilgan.", 409);
      if (b.sourceId) {
        const [pending] = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM "FinanceCashierReview" WHERE "schoolId"=${sid} AND "sourceId"=${b.sourceId}::uuid AND status='PENDING'
        `;
        if (pending) fail("To‘lov bo‘yicha so‘rov allaqachon yuborilgan.", 409);
      }
      await tx.$executeRaw`
        INSERT INTO "FinanceCashierReview"(id,"schoolId","authorId","walletId","sourceId",kind,difference,reason)
        VALUES(${id}::uuid,${sid},${r.actor.id}::uuid,${wallet.id}::uuid,${b.sourceId ?? null}::uuid,
          ${b.kind},${b.difference ?? null}::numeric,${b.reason})
      `;
      await this.record(tx, r, "CASHIER_REQUESTED", id, { kind: b.kind, walletId: b.walletId, sourceId: b.sourceId, difference: b.difference }, undefined, b.reason);
      return { id, status: "PENDING" };
    });
  }
  cashierReviews(r: AuthRequest) {
    if (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "approvals"))
      throw new ForbiddenException();
    return this.run(r, async (tx, a) => {
      this.manager(a);
      return tx.$queryRaw`
        SELECT x.id,x.kind,x.status,x.reason,x."decisionReason",x."createdAt", u.name AS author,
          w.name AS wallet,o."receiptNumber",x.difference::text
        FROM "FinanceCashierReview" x
        JOIN "User" u ON u.id=x."authorId" AND u."schoolId"=x."schoolId"
        JOIN "FinanceWallet" w ON w.id=x."walletId" AND w."schoolId"=x."schoolId"
        LEFT JOIN "FinanceOperation" o ON o.id=x."sourceId" AND o."schoolId"=x."schoolId"
        WHERE x."schoolId"=${r.actor.schoolId}
          AND (x.kind<>'PAYMENT_REVERSAL' OR ${financeAreaAllowed(r, "refunds")})
        ORDER BY (x.status='PENDING') DESC,x."createdAt" DESC,x.id DESC LIMIT 100
      `;
    });
  }
  cashierDecision(r: AuthRequest, id: string, b: D.DeskCashierDecision) {
    if (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "approvals"))
      throw new ForbiddenException();
    return this.command(r, "CASHIER_REVIEW_DECIDE", b, async (tx, a) => {
      this.manager(a);
      const [row] = await tx.$queryRaw<{ status: string; kind: string; authorId: string; sourceId: string | null }[]>`
        SELECT status,kind,"authorId","sourceId" FROM "FinanceCashierReview"
        WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId}
      `;
      if (!row) throw new NotFoundException();
      if (row.authorId === r.actor.id) throw new ForbiddenException();
      if (row.status !== "PENDING") fail("So‘rov allaqachon ko‘rib chiqilgan.", 409);
      if (row.kind === "PAYMENT_REVERSAL") {
        if (!financeAreaAllowed(r, "refunds", b.action === "APPROVE" ? "create" : "read"))
          throw new ForbiddenException();
        if (b.action === "APPROVE")
          await this.finance.reverse(tx, r, { key: b.key, reason: b.reason, sourceId: row.sourceId! });
      }
      const status = b.action === "APPROVE" ? "APPROVED" : "RETURNED";
      await tx.$executeRaw`
        UPDATE "FinanceCashierReview"
        SET status=${status}, "decidedById"=${r.actor.id}::uuid, "decisionReason"=${b.reason}, "decidedAt"=clock_timestamp()
        WHERE id=${id}::uuid AND "schoolId"=${r.actor.schoolId} AND status='PENDING'
      `;
      await this.record(tx, r, "CASHIER_REQUEST_DECIDED", id, { status }, { status: row.status }, b.reason);
      return { id, status };
    });
  }
  expense(r: AuthRequest, b: D.DeskExpense) {
    return this.command(r, "EXPENSE", b, async (tx, a) => {
      if (a.mode === "CASHIER") throw new ForbiddenException();
      await this.wallet(tx, r, a, b.walletId);
      if (!money(b.amount).gt(0)) fail("Summa noldan katta bo‘lsin.");
      await this.dated(tx, r, b.date);
      let old = b.id
        ? await tx.financeExpense.findFirst({
            where: { id: b.id, schoolId: r.actor.schoolId },
          })
        : null;
      if (b.id && !old) throw new NotFoundException();
      if (
        old &&
        ((a.mode !== "MANAGER" && old.authorId !== r.actor.id) ||
          !["DRAFT", "RETURNED"].includes(old.status) ||
          old.version !== b.version)
      )
        fail(
          "Faqat o‘zingizning qoralama/qaytarilgan so‘rovingizni tahrirlashingiz mumkin.",
          409,
        );
      if (r.actor.role === "ACCOUNTANT" && b.status === "PENDING" && !b.attachmentId)
        fail("Chiqimga chek yoki hisob-faktura biriktiring.");
      if (
        b.attachmentId &&
        b.attachmentId !== old?.attachmentId &&
        !(await tx.financeAttachment.count({
          where: {
            id: b.attachmentId,
            schoolId: r.actor.schoolId,
            authorId: r.actor.id,
            createdAt: { gte: new Date(Date.now() - 86400000) },
          },
        }))
      )
        throw new NotFoundException();
      const values = {
        category: b.category,
        recipient: b.recipient,
        amount: money(b.amount),
        walletId: b.walletId,
        date: dateOnly(b.date),
        reason: b.reason,
        attachmentId: b.attachmentId ?? null,
        status: b.status,
        decisionReason: "",
      };
      const row = old
        ? await tx.financeExpense.update({
            where: { id: old.id, version: b.version },
            data: { ...values, version: { increment: 1 } },
          })
        : await tx.financeExpense.create({
            data: {
              ...values,
              schoolId: r.actor.schoolId,
              number:
                "XP-" +
                schoolToday().replace(/-/g, "") +
                "-" +
                randomUUID().slice(0, 8).toUpperCase(),
              authorId: r.actor.id,
            },
          });
      await this.record(tx, r, "EXPENSE_SAVED", row.id, row, old, b.reason);
      return { id: row.id };
    });
  }
  decideExpense(r: AuthRequest, id: string, b: D.DeskDecision) {
    return this.command(r, "EXPENSE_" + b.action, b, async (tx, a) => {
      const old = await tx.financeExpense.findFirst({
        where: { id, schoolId: r.actor.schoolId },
      });
      if (!old) throw new NotFoundException();
      if (old.version !== b.version)
        fail("So‘rov yangilangan. Qayta oching.", 409);
      const data: Prisma.FinanceExpenseUpdateInput = {
        version: { increment: 1 },
      };
      if (b.action === "SUBMIT") {
        if (old.authorId !== r.actor.id && a.mode !== "MANAGER")
          throw new ForbiddenException();
        if (!["DRAFT", "RETURNED"].includes(old.status))
          fail("So‘rov qoralama emas.", 409);
        if (r.actor.role === "ACCOUNTANT" && !old.attachmentId)
          fail("Chiqimga chek yoki hisob-faktura biriktiring.");
        data.status = "PENDING";
      } else if (["APPROVE", "RETURN"].includes(b.action)) {
        if (!a.approve || (old.amount.gt("5000000") && r.actor.role !== "DIRECTOR"))
          throw new ForbiddenException();
        if (old.status !== "PENDING") fail("So‘rov tasdiq kutmayapti.", 409);
        data.status = b.action === "APPROVE" ? "APPROVED" : "RETURNED";
        data.decidedById = r.actor.id;
        data.decisionReason = b.reason;
      } else if (b.action === "PAY") {
        this.manager(a);
        const accountantPayment = r.actor.role === "ACCOUNTANT" && old.status === "PENDING" &&
          old.amount.lte("5000000") && !!old.attachmentId;
        if (r.actor.role === "ACCOUNTANT" && !old.attachmentId)
          fail("Chiqimga chek yoki hisob-faktura biriktiring.");
        if ((!accountantPayment && old.status !== "APPROVED") || !b.date || b.reference.length < 3)
          fail(
            "Tasdiqlangan so‘rov, haqiqiy sana va to‘lov hujjati kerak.",
            409,
          );
        if (b.walletId && b.walletId !== old.walletId)
          fail(
            "To‘lov hisobi tasdiqlangan so‘rovdagi hisobga mos bo‘lsin.",
            409,
          );
        await financeBankReference(
          tx,
          r.actor.schoolId,
          old.walletId,
          b.reference,
        );
        await this.spend(
          tx,
          r,
          a,
          old.walletId,
          old.amount,
          b.date!,
          "EXPENSE",
          old.id,
          b.reason,
        );
        data.status = "PAID";
        data.paidAt = dateOnly(b.date!);
        data.reference = b.reference;
      } else fail("Bu amal xarajatga mos emas.");
      const row = await tx.financeExpense.update({
        where: { id, version: b.version },
        data,
      });
      await this.record(tx, r, "EXPENSE_" + b.action, id, row, old, b.reason);
      return { id, status: row.status };
    });
  }
  async ratesForMonth(tx: Tx, r: AuthRequest, month: string) {
    const all = await tx.financeSalaryRate.findMany({
      where: { schoolId: r.actor.schoolId, month: { lte: monthDate(month) } },
      orderBy: [{ month: "desc" }, { revision: "desc" }],
      take: 10001,
    });
    cap(all, 10000);
    const rates = new Map<string, (typeof all)[number]>();
    for (const x of all) if (!rates.has(x.staffId)) rates.set(x.staffId, x);
    return rates;
  }
  rate(r: AuthRequest, b: D.DeskSalaryRate) {
    return this.command(r, "SALARY_RATE", b, async (tx, a) => {
      this.manager(a);
      await this.finance.openPeriod(tx, r, monthDate(b.month));
      if (
        !(await tx.staffProfile.count({
          where: {
            id: b.staffId,
            schoolId: r.actor.schoolId,
            active: true,
            employmentStatus: { in: ["ACTIVE", "PROBATION"] },
          },
        }))
      )
        throw new NotFoundException();
      const old = await tx.financeSalaryRate.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          staffId: b.staffId,
          month: monthDate(b.month),
        },
        orderBy: { revision: "desc" },
      });
      if ((old?.revision ?? 0) !== b.revision)
        fail("Stavka o‘zgargan. Qayta tekshiring.", 409);
      const paid = await tx.financePayroll.findMany({
        where: {
          schoolId: r.actor.schoolId,
          month: { gte: monthDate(b.month) },
          status: { in: ["PAID", "CLOSED"] },
        },
        select: { rows: true },
        take: 1001,
      });
      cap(paid, 1000);
      if (
        paid.some((x) =>
          (x.rows as unknown as { staffId: string }[]).some(
            (y) => y.staffId === b.staffId,
          ),
        )
      )
        fail(
          "To‘langan oylikka ta’sir qiluvchi stavka o‘zgartirilmaydi. Keyingi oydan belgilang.",
          409,
        );
      const row = await tx.financeSalaryRate.create({
        data: {
          schoolId: r.actor.schoolId,
          staffId: b.staffId,
          month: monthDate(b.month),
          base: money(b.base, true),
          revision: b.revision + 1,
          reason: b.reason,
          createdById: r.actor.id,
        },
      });
      await this.record(tx, r, "SALARY_RATE_SAVED", row.id, row, old, b.reason);
      return { id: row.id, revision: row.revision };
    });
  }
  async syncRates(tx: Tx, r: AuthRequest, month: string, reason: string) {
    const rates = await this.ratesForMonth(tx, r, month),
      staff = await this.eligibleStaff(tx, r, month);
    const salaries = await tx.financeSalary.findMany({
      where: { schoolId: r.actor.schoolId, month: monthDate(month) },
      take: 1001,
    });
    cap(salaries, 1000);
    for (const p of staff) {
      const rate = rates.get(p.id),
        old = salaries.find((x) => x.staffId === p.id);
      if (!rate || (old && !old.sourceRateId) || old?.sourceRateId === rate.id)
        continue;
      if (old && old.deduction.gt(rate.base.add(old.extra)))
        fail(
          "Yangi stavka ushlanmadan kichik. Oylik tuzatmalarini tekshiring.",
        );
      const values = { base: rate.base, sourceRateId: rate.id, reason },
        row = old
          ? await tx.financeSalary.update({
              where: { id: old.id, version: old.version },
              data: { ...values, version: { increment: 1 } },
            })
          : await tx.financeSalary.create({
              data: {
                schoolId: r.actor.schoolId,
                staffId: p.id,
                month: monthDate(month),
                ...values,
              },
            });
      await this.record(tx, r, "SALARY_INHERITED", row.id, row, old, reason);
    }
  }
  salary(r: AuthRequest, b: D.DeskSalary) {
    return this.command(r, "SALARY", b, async (tx, a) => {
      this.manager(a);
      await this.finance.openPeriod(tx, r, monthDate(b.month));
      if (
        !(await tx.staffProfile.count({
          where: {
            id: b.staffId,
            schoolId: r.actor.schoolId,
            startDate: { lt: afterMonth(b.month) },
            OR: [{ endDate: null }, { endDate: { gte: monthDate(b.month) } }],
          },
        }))
      )
        throw new NotFoundException();
      const payroll = await tx.financePayroll.findUnique({
        where: {
          schoolId_month: {
            schoolId: r.actor.schoolId,
            month: monthDate(b.month),
          },
        },
      });
      if (payroll && !["DRAFT", "RETURNED"].includes(payroll.status))
        fail("Hisob tasdiqlashga yuborilgan yoki yopilgan.", 409);
      const where = {
          schoolId: r.actor.schoolId,
          staffId: b.staffId,
          month: monthDate(b.month),
        },
        old = await tx.financeSalary.findUnique({
          where: { schoolId_staffId_month: where },
        });
      if (!financeAreaAllowed(r, "payroll", old ? "update" : "create")) throw new ForbiddenException();
      if ((old?.version ?? 0) !== b.version) fail("Stavka yangilangan.", 409);
      if (money(b.deduction, true).gt(money(b.base, true).add(b.extra)))
        fail("Ushlanma asosiy va qo‘shimcha haqdan katta bo‘lmasin.");
      const values = {
        sourceRateId: null,
        base: money(b.base, true),
        extra: money(b.extra, true),
        deduction: money(b.deduction, true),
        reason: b.reason,
      };
      const row = old
        ? await tx.financeSalary.update({
            where: { id: old.id, version: b.version },
            data: { ...values, version: { increment: 1 } },
          })
        : await tx.financeSalary.create({ data: { ...where, ...values } });
      await this.record(tx, r, "SALARY_SAVED", row.id, row, old, b.reason);
      return { id: row.id };
    });
  }
  async validAdvice(tx: Tx, r: AuthRequest, ids: string[], month: string) {
    const list = await tx.kpiPayrollAdvice.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: ids },
        status: "ACCEPTED",
      },
      take: 11,
    });
    if (list.length !== ids.length)
      fail("Faqat buxgalter tasdiqlagan KPI tavsiyasini tanlang.");
    for (const advice of list) {
      const cycle = await tx.kpiCycle.findFirst({
        where: {
          id: advice.cycleId,
          schoolId: r.actor.schoolId,
          stage: "CLOSED",
          revision: advice.revision,
        },
      });
      if (!cycle) fail("KPI tavsiyasi eskirgan.", 409);
      const reused = await tx.financePayroll.count({
        where: {
          schoolId: r.actor.schoolId,
          month: { not: monthDate(month) },
          adviceIds: { has: advice.id },
        },
      });
      if (reused)
        fail("KPI tavsiyasi boshqa oy hisobiga allaqachon biriktirilgan.", 409);
    }
    return list;
  }
  calculate(r: AuthRequest, b: D.DeskCalculate) {
    return this.command(r, "CALCULATE", b, async (tx, a) => {
      this.manager(a);
      await this.finance.openPeriod(tx, r, monthDate(b.month));
      const old = await tx.financePayroll.findUnique({
        where: {
          schoolId_month: {
            schoolId: r.actor.schoolId,
            month: monthDate(b.month),
          },
        },
      });
      if (!financeAreaAllowed(r, "payroll", old ? "update" : "create")) throw new ForbiddenException();
      if (
        old &&
        (!["DRAFT", "RETURNED"].includes(old.status) ||
          old.version !== b.version)
      )
        fail("Davrni avval sabab bilan qayta oching.", 409);
      await this.syncRates(tx, r, b.month, b.reason);
      const salaries = await tx.financeSalary.findMany({
        where: { schoolId: r.actor.schoolId, month: monthDate(b.month) },
        take: 1001,
      });
      cap(salaries, 1000);
      if (!salaries.length)
        fail("Avval xodimlarning oylik stavkalarini kiriting.");
      const staff = await this.eligibleStaff(tx, r, b.month);
      cap(staff, 1000);
      const missing = staff.filter(
        (p) => !salaries.some((s) => s.staffId === p.id),
      );
      if (missing.length)
        fail(
          missing.length +
            " ta xodimning stavkasi kiritilmagan. Avval to‘ldiring.",
        );
      const advice = await this.validAdvice(tx, r, b.adviceIds, b.month);
      const bonuses = new Map<string, Prisma.Decimal>();
      for (const list of advice)
        for (const item of list.items as unknown as {
          staffId: string;
          amount: string | null;
        }[]) {
          if (item.amount === null)
            fail("KPI tavsiyasida summa belgilanmagan.");
          if (!staff.some((s) => s.id === item.staffId))
            fail("KPI xodimi uchun shu oy stavkasini kiriting.");
          bonuses.set(
            item.staffId,
            (bonuses.get(item.staffId) ?? zero()).add(money(item.amount, true)),
          );
        }
      const rows = salaries
        .filter((s) => staff.some((p) => p.id === s.staffId))
        .map((s) => {
          const p = staff.find((p) => p.id === s.staffId)!,
            bonus = bonuses.get(s.staffId) ?? zero();
          return {
            staffId: s.staffId,
            salaryId: s.id,
            salaryVersion: s.version,
            name: named(p),
            position: p.position,
            staffType: p.kind === "TEACHER" ? "TEACHER" : p.staffType,
            employeeNo: p.employeeNo,
            base: textMoney(s.base),
            extra: textMoney(s.extra),
            deduction: textMoney(s.deduction),
            bonus: textMoney(bonus),
            total: textMoney(s.base.add(s.extra).add(bonus).sub(s.deduction)),
            reason: s.reason,
          };
        });
      if (!rows.length) fail("Tanlangan oyda ishlagan xodim topilmadi.");
      const data = {
        rows: json(rows),
        total: sum(rows.map((x) => money(x.total, true))),
        adviceIds: b.adviceIds,
        status: "DRAFT",
        reason: b.reason,
      };
      const row = old
        ? await tx.financePayroll.update({
            where: { id: old.id, version: b.version },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.financePayroll.create({
            data: {
              ...data,
              month: monthDate(b.month),
              schoolId: r.actor.schoolId,
              authorId: r.actor.id,
            },
          });
      await this.record(
        tx,
        r,
        "PAYROLL_CALCULATED",
        row.id,
        row,
        old,
        b.reason,
      );
      return { id: row.id };
    });
  }
  async eligibleStaff(tx: Tx, r: AuthRequest, month: string) {
    return tx.staffProfile.findMany({
      where: {
        schoolId: r.actor.schoolId,
        startDate: { lt: afterMonth(month) },
        AND: [
          { OR: [{ endDate: null }, { endDate: { gte: monthDate(month) } }] },
          {
            OR: [
              {
                active: true,
                employmentStatus: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
              },
              { endDate: { gte: monthDate(month) } },
            ],
          },
        ],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        position: true,
        kind: true,
        staffType: true,
        employeeNo: true,
      },
      take: 1001,
    });
  }
  async checkRates(
    tx: Tx,
    r: AuthRequest,
    old: { month: Date; rows: Prisma.JsonValue },
  ) {
    const rows = old.rows as unknown as {
      salaryId: string;
      salaryVersion: number;
      staffId: string;
    }[];
    if (!rows.length) fail("Avval ish haqini hisoblang.");
    const expected = await this.eligibleStaff(
      tx,
      r,
      iso(old.month).slice(0, 7),
    );
    if (
      expected.length !== rows.length ||
      expected.some((p) => !rows.some((x) => x.staffId === p.id))
    )
      fail("Xodimlar ro‘yxati o‘zgargan. Ish haqini qayta hisoblang.", 409);
    const salaries = await tx.financeSalary.findMany({
      where: {
        schoolId: r.actor.schoolId,
        month: old.month,
        id: { in: rows.map((x) => x.salaryId) },
      },
      select: { id: true, version: true, sourceRateId: true, staffId: true },
    });
    const rates = await this.ratesForMonth(tx, r, iso(old.month).slice(0, 7));
    if (
      salaries.some(
        (s) => s.sourceRateId && rates.get(s.staffId)?.id !== s.sourceRateId,
      )
    )
      fail("Doimiy stavka o‘zgargan. Hisobni qayta hisoblang.", 409);
    if (
      rows.some(
        (x) =>
          !salaries.some(
            (s) => s.id === x.salaryId && s.version === x.salaryVersion,
          ),
      )
    )
      fail("Stavka o‘zgargan. Ish haqini qayta hisoblang.", 409);
  }
  decidePayroll(r: AuthRequest, id: string, b: D.DeskDecision) {
    return this.command(r, "PAYROLL_" + b.action, b, async (tx, a) => {
      this.manager(a);
      const old = await tx.financePayroll.findFirst({
        where: { id, schoolId: r.actor.schoolId },
      });
      if (!old) throw new NotFoundException();
      if (old.version !== b.version)
        fail("Hisob yangilangan. Qayta oching.", 409);
      if (["SUBMIT", "APPROVE", "PAY"].includes(b.action))
        await this.checkRates(tx, r, old);
      const data: Prisma.FinancePayrollUpdateInput = {
        version: { increment: 1 },
      };
      if (b.action === "SUBMIT") {
        if (!["DRAFT", "RETURNED"].includes(old.status))
          fail("Hisob qoralama emas.", 409);
        await this.validAdvice(
          tx,
          r,
          old.adviceIds,
          iso(old.month).slice(0, 7),
        );
        data.status = "PENDING";
      } else if (["APPROVE", "RETURN"].includes(b.action)) {
        if (!a.approve || r.actor.role !== "DIRECTOR") throw new ForbiddenException();
        if (old.status !== "PENDING") fail("Hisob tasdiq kutmayapti.", 409);
        await this.validAdvice(
          tx,
          r,
          old.adviceIds,
          iso(old.month).slice(0, 7),
        );
        data.status = b.action === "APPROVE" ? "APPROVED" : "RETURNED";
        data.decidedById = r.actor.id;
        data.decisionReason = b.reason;
      } else if (b.action === "PAY") {
        if (
          old.status !== "APPROVED" ||
          !b.walletId ||
          !b.date ||
          b.reference.length < 3
        )
          fail("Tasdiq, hisob, to‘lov sanasi va hujjati kerak.", 409);
        await this.validAdvice(
          tx,
          r,
          old.adviceIds,
          iso(old.month).slice(0, 7),
        );
        await financeBankReference(
          tx,
          r.actor.schoolId,
          b.walletId!,
          b.reference,
        );
        const assigned = await tx.cashierPayout.findMany({where:{
          schoolId:r.actor.schoolId,payrollId:id,status:{not:"RETURNED"},
        },select:{status:true,amount:true}});
        if (assigned.some(row=>row.status!=="PAID")) fail("Avval kassirga berilgan topshiriqlarni yakunlang.",409);
        const paidInCash = sum(assigned.map(row=>row.amount));
        const remainder = old.total.sub(paidInCash);
        if (remainder.lt(0)) fail("Naqd tarqatilgan summa vedomostga mos emas.",409);
        if (remainder.gt(0) || !assigned.length) await this.spend(
          tx,
          r,
          a,
          b.walletId!,
          remainder,
          b.date!,
          "PAYROLL",
          id,
          b.reason,
        );
        data.status = "PAID";
        data.cashDistributed = paidInCash;
        data.walletId = b.walletId;
        data.paidAt = dateOnly(b.date!);
        data.reference = b.reference;
      } else if (b.action === "CLOSE") {
        if (!a.approve) throw new ForbiddenException();
        if (old.status !== "PAID")
          fail("Avval ish haqi amalda to‘lanishi kerak.", 409);
        data.status = "CLOSED";
      } else if (b.action === "REOPEN") {
        if (!a.approve) throw new ForbiddenException();
        if (old.status==="APPROVED" && await tx.cashierPayout.count({where:{
          schoolId:r.actor.schoolId,payrollId:id,status:{not:"RETURNED"},
        }})) fail("Kassirga berilgan vedomost topshirig‘ini yakunlang.",409);
        if (old.status === "APPROVED" || old.status === "PENDING") {
          data.status = "DRAFT";
          data.decidedById = null;
        } else if (old.status === "CLOSED") data.status = "PAID";
        else
          fail(
            "Bu holat qayta ochilmaydi. To‘langan summa qayta yozilmaydi.",
            409,
          );
        data.decisionReason = b.reason;
      } else fail("Amal mos emas.");
      const row = await tx.financePayroll.update({
        where: { id, version: b.version },
        data,
      });
      await this.record(tx, r, "PAYROLL_" + b.action, id, row, old, b.reason);
      return { id, status: row.status };
    });
  }
  transfer(r: AuthRequest, b: D.DeskTransfer) {
    return this.command(r, "TRANSFER", b, async (tx, a) => {
      this.manager(a);
      if (b.fromId === b.toId || !money(b.amount).gt(0))
        fail("Turli hisoblar va musbat summa kerak.");
      const to = await this.wallet(tx, r, a, b.toId);
      if (iso(to.openingDate) > b.date) fail("Hisob shu sanada ochilmagan.");
      const id = randomUUID();
      await this.spend(
        tx,
        r,
        a,
        b.fromId,
        money(b.amount),
        b.date,
        "TRANSFER",
        id,
        b.reason,
      );
      const row = await tx.financeCashEntry.create({
        data: {
          schoolId: r.actor.schoolId,
          walletId: b.toId,
          amount: money(b.amount),
          date: dateOnly(b.date),
          kind: "TRANSFER",
          sourceId: id,
          actorId: r.actor.id,
          reason: b.reason,
        },
      });
      await this.record(tx, r, "TRANSFER_IN", row.id, row, undefined, b.reason);
      return { id };
    });
  }
  receive(r: AuthRequest, b: D.DeskPayment) {
    return this.command(r, "PAYMENT", b, async (tx, a) => {
      if (a.mode === "REQUESTOR") throw new ForbiddenException();
      if (!b.confirmed) fail("Bu oynada haqiqiy kelgan to‘lov qayd etiladi.");
      const w = await this.wallet(tx, r, a, b.walletId);
      if (w.kind !== (b.method === "CASH" ? "CASH" : "BANK"))
        fail("To‘lov usuliga mos kassa yoki bank hisobini tanlang.");
      if (iso(w.openingDate) > b.date)
        fail("To‘lov sanasi hisob ochilgan kundan oldin.");
      if (a.mode !== "CASHIER") return this.finance.confirmedPayment(tx, r, b);
      const schoolId = r.actor.schoolId;
      const shift = await tx.cashierShift.findFirst({
        where: { schoolId, walletId:w.id, cashierId:r.actor.id, closedAt:null, businessDay:dateOnly(schoolToday()) },
      });
      if (!shift || b.date !== schoolToday() || b.method !== "CASH")
        throw new SettingsError("Naqd to‘lov uchun bugungi smenani oching.", 409);
      const tendered=money(b.tendered??b.amount);
      if(tendered.lt(money(b.amount))) throw new SettingsError("Berilgan naqd to‘lov summasidan kam.");
      const result = await this.finance.confirmedPayment(tx, r, b);
      const row = await tx.cashierOrder.create({ data:{
        schoolId, walletId:w.id, cashierId:r.actor.id, shiftId:shift.id, kind:"STUDENT",
        status:"POSTED", amount:money(result.amount), tendered, reason:b.reason, party:b.payerName,
        sourceId:result.id, finishedAt:new Date(),
      } });
      await this.record(tx,r,"CASH_ORDER",row.id,{paymentId:result.id,amount:result.amount},undefined,b.reason);
      return {...result,orderId:row.id,orderNumber:row.number.toString()};
    });
  }
  async upload(
    r: AuthRequest,
    file?: { buffer: Buffer; size: number; originalname: string },
    cashier = false,
  ) {
    const verify = async (tx:Tx,a:DeskAccess) => {
      if ((a.mode==="CASHIER")!==cashier) throw new ForbiddenException();
      if(cashier&&(!financeAreaAllowed(r,"payments","create")||!await tx.financeWallet.count({
        where:{schoolId:r.actor.schoolId,id:{in:a.walletIds},active:true,kind:"CASH"},
      }))) throw new ForbiddenException();
    };
    try {
      await this.run(r,verify);
      const clean = await sanitizeExcuseDocument(r.actor.id, file);
      return await this.run(
        r,
        async (tx, a) => {
          await verify(tx,a);
          if (
            (await tx.financeAttachment.count({
              where: {
                schoolId: r.actor.schoolId,
                authorId: r.actor.id,
                createdAt: { gte: new Date(Date.now() - 3600000) },
              },
            })) >= 20
          )
            fail("Bir soatda 20 ta ilova chegarasi.", 429);
          const stale = await tx.financeAttachment.findMany({
            where: {
              schoolId: r.actor.schoolId,
              createdAt: { lt: new Date(Date.now() - 86400000) },
            },
            select: { id: true },
            take: 100,
          });
          if (stale.length) {
            const ids = stale.map(row => row.id);
            const [expenses, approvals, orders, payouts] = await Promise.all([
              tx.financeExpense.findMany({ where: { schoolId: r.actor.schoolId, attachmentId: { in: ids } },
                distinct: ["attachmentId"], select: { attachmentId: true } }),
              tx.financeApproval.findMany({ where: { schoolId: r.actor.schoolId, attachmentId: { in: ids } },
                distinct: ["attachmentId"], select: { attachmentId: true } }),
              tx.cashierOrder.findMany({ where: { schoolId: r.actor.schoolId, attachmentId: { in: ids } },
                distinct: ["attachmentId"], select: { attachmentId: true } }),
              tx.cashierPayout.findMany({ where: { schoolId: r.actor.schoolId, attachmentId: { in: ids } },
                distinct: ["attachmentId"], select: { attachmentId: true } }),
            ]);
            const linked = new Set([...expenses, ...approvals, ...orders, ...payouts].map(row => row.attachmentId));
            await tx.financeAttachment.deleteMany({ where: { schoolId: r.actor.schoolId,
              id: { in: ids.filter(id => !linked.has(id)) },
            } });
          }
          const row = await tx.financeAttachment.create({
            data: {
              schoolId: r.actor.schoolId,
              authorId: r.actor.id,
              name:
                clean.mime === "application/pdf" ? "Hujjat.pdf" : "Hujjat.png",
              mime: clean.mime,
              bytes: clean.bytes.length,
              encrypted: encrypt(clean.bytes.toString("base64")),
            },
          });
          clean.bytes.fill(0);
          await this.record(tx, r, "ATTACHMENT_CREATED", row.id, {
            name: row.name,
            bytes: row.bytes,
          });
          return { id: row.id, name: row.name, bytes: row.bytes };
        },
        true,
      );
    } finally {
      file?.buffer.fill(0);
    }
  }
  document(r: AuthRequest, id: string) {
    return this.run(
      r,
      async (tx, a) => {
        const row = await tx.financeAttachment.findFirst({
          where: { id, schoolId: r.actor.schoolId },
        });
        if (
          !row ||
          a.mode === "CASHIER" ||
          (a.mode === "REQUESTOR" && row.authorId !== r.actor.id)
        )
          throw new NotFoundException();
        await this.record(tx, r, "ATTACHMENT_READ", id, { name: row.name });
        return {
          bytes: Buffer.from(decrypt(row.encrypted), "base64"),
          mime: row.mime,
          name: row.name,
        };
      },
      true,
    );
  }
}
