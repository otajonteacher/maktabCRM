import { financeAreaAllowed, financeLedgerArea, hasScopedFinance, visibleFinanceApprovalKinds } from "./finance-page-permissions";
import { BulletinCore } from "./bulletin-core";
import { BulletinPosts } from "./bulletin-posts";
import { bulletinAccess, requireSender } from "./bulletin-access";
import { BulletinWrite, BulletinSelector } from "./bulletin-dto";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { FinanceDesk } from "./finance-desk";
import { AuthRequest } from "./security";
import { DeskPaymentPlan, DeskQuery, DeskReminder } from "./finance-desk-dto";
import { digest } from "./crypto";
import { randomUUID } from "node:crypto";
import { canonical } from "./finance-rules";
import { dateOnly, schoolToday } from "./student-rules";
import {
  money,
  textMoney,
  zero,
  monthDate,
  afterMonth,
  discounted,
} from "./finance-rules";
import { overdueBalances } from "./finance-overdue";
import { SettingsError } from "./settings-rules";
import { FinanceQuery } from "./finance-dto";
import { receiptPdf } from "./finance-pdf";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { approvalView, discountView } from "./finance-views";
type Tx = Prisma.TransactionClient;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const named = (p: { lastName: string; firstName: string }) =>
  p.lastName + " " + p.firstName;
const sum = (items: (Prisma.Decimal | string)[]) =>
  items.reduce<Prisma.Decimal>((s, v) => s.add(v), zero());
const check = (items: unknown[], limit = 5000) => {
  if (items.length > limit)
    throw new SettingsError(
      "Ma’lumot hajmi katta. Filtrlarni toraytiring.",
      413,
    );
};
const normal = (x: string) => x.toLocaleLowerCase("uz");
const includes = (text: string, query?: string) =>
  !query || normal(text).includes(normal(query));
const statusNames: Record<string, string> = {
  DRAFT: "Qoralama",
  PENDING: "Kutilmoqda",
  APPROVED: "Tasdiqlangan",
  RETURNED: "Qaytarilgan",
  REJECTED: "Qaytarilgan",
  PAID: "To‘langan",
  CLOSED: "Yopilgan",
  ACTIVE: "Amalda",
  ENDED: "Tugatilgan",
  ISSUED: "Chiqarilgan",
  VOID: "Bekor qilingan",
  PAYMENT: "Kirim",
  REFUND: "Qaytarish",
  REVERSE: "Bekor qilish",
  EXPENSE: "Xarajat",
  PAYROLL: "Ish haqi",
  CASH: "Naqd",
  BANK: "Bank o‘tkazmasi",
  TERMINAL: "Karta/terminal",
};
@Injectable()
export class FinanceDeskRead {
  constructor(
    readonly desk: FinanceDesk,
    readonly bulletin: BulletinCore,
    readonly posts: BulletinPosts,
  ) {}
  async pupilScope(tx: Tx, r: AuthRequest, q: DeskQuery) {
    const rows = await tx.student.findMany({
      where: {
        schoolId: r.actor.schoolId,
        ...(q.studentId ? { id: q.studentId } : {}),
        ...(q.classId || q.yearId
          ? {
              enrollments: {
                some: {
                  ...(q.classId ? { classId: q.classId } : {}),
                  ...(q.yearId
                    ? { schoolClass: { academicYearId: q.yearId } }
                    : {}),
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        studentNo: true,
        firstName: true,
        lastName: true,
        enrollments: {
          where:
            q.classId || q.yearId
              ? {
                  ...(q.classId ? { classId: q.classId } : {}),
                  ...(q.yearId
                    ? { schoolClass: { academicYearId: q.yearId } }
                    : {}),
                }
              : {
                  startDate: { lte: dateOnly(schoolToday()) },
                  endDate: { gt: dateOnly(schoolToday()) },
                },
          select: {
            schoolClass: { select: { id: true, code: true, grade: true } },
          },
          take: 2,
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      take: 5001,
    });
    check(rows);
    return rows.filter((p) => includes(named(p) + " " + p.studentNo, q.q));
  }
  students(r: AuthRequest, q: DeskQuery) {
    return this.desk.run(r, async (tx, a) => {
      if (a.mode === "REQUESTOR") throw new ForbiddenException();
      if (q.studentView === "SUMMARY" &&
          (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "accounts"))) {
        throw new ForbiddenException();
      }
      const all = await this.pupilScope(tx, r, q),
        items = [];
      const page = all.slice((q.page - 1) * 25, q.page * 25);
      const summary = q.studentView === "SUMMARY";
      const schoolId = r.actor.schoolId;
      const pageIds = page.map(p => p.id);
      const summaries = summary && pageIds.length ? await tx.$queryRaw<Array<{
        id: string; contract: string | null; contractStatus: string | null;
        debt: Prisma.Decimal; advance: Prisma.Decimal; paidAt: Date | null;
        paidAmount: Prisma.Decimal | null; lines: Prisma.JsonValue;
      }>>`
        SELECT p.id, c.number contract, c.status "contractStatus",
          COALESCE(balance.debt, 0) debt, COALESCE(balance.advance, 0) advance,
          payment."paidAt", payment.amount "paidAmount", invoice.lines
        FROM unnest(ARRAY[${Prisma.join(pageIds)}]::uuid[]) p(id)
        LEFT JOIN LATERAL (
          SELECT id, number, status FROM "FinanceContract"
          WHERE "schoolId" = ${schoolId} AND "studentId" = p.id
          ORDER BY (status = 'ACTIVE') DESC, "createdAt" DESC, id LIMIT 1
        ) c ON true
        LEFT JOIN LATERAL (
          SELECT SUM("debtDelta") debt, SUM("advanceDelta") advance FROM "FinanceOperation"
          WHERE "schoolId" = ${schoolId} AND "studentId" = p.id
        ) balance ON true
        LEFT JOIN LATERAL (
          SELECT op."paidAt", op.amount FROM "FinanceOperation" op
          WHERE ${financeAreaAllowed(r, "payments")} AND op."schoolId" = ${schoolId}
            AND op."studentId" = p.id AND op.kind = 'PAYMENT'
            AND NOT EXISTS (
              SELECT 1 FROM "FinanceOperation" reversal
              WHERE reversal."schoolId" = ${schoolId} AND reversal."studentId" = p.id
                AND reversal."sourceId" = op.id AND reversal.kind = 'REVERSE'
            )
          ORDER BY op."paidAt" DESC, op."createdAt" DESC, op.id LIMIT 1
        ) payment ON true
        LEFT JOIN LATERAL (
          SELECT lines FROM "FinanceInvoice"
          WHERE ${financeAreaAllowed(r, "tariffs")} AND "schoolId" = ${schoolId}
            AND "studentId" = p.id AND "contractId" = c.id AND kind = 'MONTHLY'
            AND status = 'ISSUED' AND period <= ${monthDate(q.month)}::date
          ORDER BY period DESC, id LIMIT 1
        ) invoice ON true
      ` : [];
      const byPupil = new Map(summaries.map(row => [row.id, row]));
      for (const p of page) {
        const pupil = {
          id: p.id,
          name: named(p),
          studentNo: p.studentNo,
          classCode: p.enrollments[0]?.schoolClass.code || "—",
        };
        if (summary) {
          const row = byPupil.get(p.id)!;
          const lines = (Array.isArray(row.lines) ? row.lines : []).flatMap(line =>
            line && typeof line === "object" && !Array.isArray(line) &&
            typeof line.base === "string" && typeof line.discount === "string" ? [line] : []);
          items.push({
            ...pupil, contract: row.contract, contractStatus: row.contractStatus,
            debt: textMoney(row.debt), advance: textMoney(row.advance),
            tariff: lines.length ? textMoney(sum(lines.map(line => line.base as string))) : null,
            discount: lines.length ? textMoney(sum(lines.map(line => line.discount as string))) : null,
            lastPayment: row.paidAt && row.paidAmount ? { date: iso(row.paidAt), amount: textMoney(row.paidAmount) } : null,
          });
          continue;
        }
        if (a.mode === "CASHIER" || !financeAreaAllowed(r, "accounts")) {
          items.push({ ...pupil, invoices: [], invoicesHasNext: false });
          continue;
        }
        const b = await tx.financeOperation.aggregate({
          where: { schoolId: r.actor.schoolId, studentId: p.id },
          _sum: { debtDelta: true, advanceDelta: true },
        });
        const invoices = await tx.financeInvoice.findMany({
          where: {
            schoolId: r.actor.schoolId,
            studentId: p.id,
            status: "ISSUED",
          },
          orderBy: { dueDate: "asc" },
          take: 51,
        });
        const open = [];
        for (const i of invoices.slice(0, 50)) {
          const state = await this.desk.finance.invoiceState(tx, r, i.id);
          if (state.balance.gt(0))
            open.push({
              id: i.id,
              number: i.number,
              balance: textMoney(state.balance),
              dueDate: iso(i.dueDate),
            });
        }
        items.push({
          ...pupil,
          debt: textMoney(b._sum.debtDelta ?? 0),
          advance: textMoney(b._sum.advanceDelta ?? 0),
          invoices: open,
          invoicesHasNext: invoices.length > 50,
        });
      }
      return {
        items,
        total: all.length,
        page: q.page,
        hasNext: q.page * 25 < all.length,
      };
    });
  }
  expense(r: AuthRequest, id: string) {
    return this.desk.run(r, async (tx, a) => {
      if (a.mode === "CASHIER") throw new ForbiddenException();
      const row = await tx.financeExpense.findFirst({
        where: {
          id,
          schoolId: r.actor.schoolId,
          ...(a.mode === "REQUESTOR" ? { authorId: r.actor.id } : {}),
        },
      });
      if (!row) throw new NotFoundException();
      const author = await tx.user.findUnique({
          where: { id: row.authorId },
          select: { name: true },
        }),
        wallet = await tx.financeWallet.findFirst({
          where: { id: row.walletId, schoolId: r.actor.schoolId },
          select: { name: true },
        }),
        budget = await tx.financeBudget.findUnique({
          where: {
            schoolId_month_category: {
              schoolId: r.actor.schoolId,
              month: monthDate(iso(row.date).slice(0, 7)),
              category: row.category,
            },
          },
        }),
        spent = await tx.financeExpense.aggregate({
          where: {
            schoolId: r.actor.schoolId,
            category: row.category,
            status: "PAID",
            paidAt: {
              gte: monthDate(iso(row.date).slice(0, 7)),
              lt: afterMonth(iso(row.date).slice(0, 7)),
            },
          },
          _sum: { amount: true },
        });
      const attachment = row.attachmentId
        ? await tx.financeAttachment.findFirst({
            where: { id: row.attachmentId, schoolId: r.actor.schoolId },
            select: { id: true, name: true, mime: true, bytes: true },
          })
        : null;
      const history = await tx.auditEvent.findMany({
        where: {
          entityId: id,
          action: { startsWith: "FINANCE_DESK_EXPENSE_" },
        },
        select: {
          action: true,
          createdAt: true,
          actorName: true,
          reason: true,
        },
        orderBy: { sequence: "asc" },
        take: 101,
      });
      return {
        ...row,
        amount: textMoney(row.amount),
        date: iso(row.date),
        author: author?.name || "",
        wallet: wallet?.name || "",
        attachment,
        history,
        budget:
          a.mode === "MANAGER" && budget
            ? {
                amount: textMoney(budget.amount),
                spent: textMoney(spent._sum.amount ?? 0),
                remaining: textMoney(
                  budget.amount
                    .sub(spent._sum.amount ?? 0)
                    .sub(row.status === "PAID" ? 0 : row.amount),
                ),
              }
            : null,
      };
    });
  }
  async reminderRows(tx: Tx, r: AuthRequest, ids: string[], month: string) {
    const a = await this.desk.access(tx, r);
    this.desk.manager(a);
    const all = await this.rows(
      tx,
      r,
      a,
      "debt",
      Object.assign(new DeskQuery(), { month }),
    );
    const selected = all.filter((x) => ids.includes(x.studentId));
    const messages = [];
    for (const studentId of ids) {
      const rows = selected.filter((x) => x.studentId === studentId);
      if (!rows.length) continue;
      const links = await tx.studentGuardian.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId,
          financialAccess: true,
          notifications: true,
          validFrom: { lte: new Date() },
          OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
          guardian: {
            active: true,
            cabinetBlocked: false,
            deletedAt: null,
            mergedIntoId: null,
            user: { active: true },
          },
        },
        select: {
          guardian: {
            select: { id: true, userId: true, firstName: true, lastName: true },
          },
        },
        take: 11,
      });
      check(links, 10);
      const amount = textMoney(sum(rows.map((x) => x.amount))),
        name = rows[0].name;
      messages.push({
        studentId,
        name,
        amount,
        body:
          "Hurmatli to‘lovchi! " +
          name +
          " uchun muddati o‘tgan qarzdorlik " +
          amount +
          " so‘m. Hisoblar: " +
          rows.map((x) => x.number).join(", ") +
          ". Iltimos, to‘lovni amalga oshiring.",
        recipients: links.map((x) => ({
          guardianId: x.guardian.id,
          userId: x.guardian.userId,
          name: named(x.guardian),
        })),
      });
    }
    const fingerprint = digest(
      "finance-reminder:" +
        canonical({ actor: r.actor.id, school: r.actor.schoolId, messages }),
    );
    return { messages, fingerprint, studentIds: ids, month };
  }
  savePaymentPlan(r: AuthRequest, b: DeskPaymentPlan) {
    if (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "reports", "create"))
      throw new ForbiddenException();
    return this.desk.command(r, "PAYMENT_PLAN", b, async (tx, access) => {
      this.desk.manager(access);
      await this.desk.finance.pupil(tx, r, b.studentId);
      const today = schoolToday(), schoolId = r.actor.schoolId, id = randomUUID();
      const installments = b.installments.map(item => ({ due: item.due, amount: textMoney(money(item.amount)) }))
        .sort((a, b) => a.due.localeCompare(b.due));
      if (installments.some((item, index) => item.due < today || !money(item.amount).gt(0) ||
        index > 0 && installments[index - 1].due === item.due))
        throw new SettingsError("To‘lov sanalari takrorlanmasin va har bir summa noldan katta bo‘lsin.");
      const [balance] = await tx.$queryRaw<{ amount: Prisma.Decimal }[]>`
        SELECT COALESCE(sum(b.balance) FILTER(WHERE b.balance>0),0)::numeric AS amount
        FROM (${overdueBalances(schoolId, today)}) b WHERE b."studentId"=${b.studentId}::uuid
      `;
      const total = sum(installments.map(item => item.amount));
      if (total.gt(balance.amount))
        throw new SettingsError("Reja qoldig‘i amaldagi muddati o‘tgan qarzdan oshmasin.", 409);
      await tx.$executeRaw`
        INSERT INTO "FinancePaymentPlan"(id,"schoolId","studentId","actorId",installments,total,reason)
        VALUES(${id}::uuid,${schoolId},${b.studentId}::uuid,${r.actor.id}::uuid,${JSON.stringify(installments)}::jsonb,${total},${b.reason})
      `;
      await this.desk.record(tx, r, "PAYMENT_PLAN_SAVED", id, { studentId: b.studentId, total, installments }, undefined, b.reason);
      return { id };
    });
  }
  paymentPlan(r: AuthRequest, id: string) {
    if (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "reports", "read"))
      throw new ForbiddenException();
    return this.desk.run(r, async (tx, access) => {
      this.desk.manager(access);
      await this.desk.finance.pupil(tx, r, id);
      const [plan] = await tx.$queryRaw<{ installments: unknown; total: Prisma.Decimal; createdAt: Date }[]>`
        SELECT installments,total,"createdAt" FROM "FinancePaymentPlan"
        WHERE "schoolId"=${r.actor.schoolId} AND "studentId"=${id}::uuid
        ORDER BY "createdAt" DESC,id DESC LIMIT 1
      `;
      return { plan: plan ? { ...plan, total: textMoney(plan.total) } : null };
    });
  }
  accountantExports(r: AuthRequest) {
    if (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "approvals"))
      throw new ForbiddenException();
    return this.desk.run(r, async tx => {
      await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),
        set_config('app.security_school',${r.actor.schoolId},true),set_config('app.security_session',${r.sessionId},true)`;
      const rows = await tx.securityChange.findMany({
        where: { schoolId: r.actor.schoolId, ownerId: r.actor.id, ownerVersion: r.actor.securityVersion,
          kind: "LEGACY_EXPORT", payload: { path: ["accountantFinanceReport"], equals: true } },
        select: { id: true, state: true, reason: true, reviewedAt: true, expiresAt: true, createdAt: true, payload: true },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 50,
      });
      return rows.map(({payload, ...row}) => {
        const details = payload as { download?: string; rows?: number; format?: string };
        return { ...row, rows: details.rows ?? null, format: details.format,
          download: row.state === "APPROVED" && row.expiresAt > new Date() ? details.download : undefined };
      });
    });
  }
  reminderHistory(r: AuthRequest, q: DeskQuery) {
    if (r.actor.role !== "ACCOUNTANT" || !financeAreaAllowed(r, "reports", "read"))
      throw new ForbiddenException();
    return this.desk.run(r, async (tx) => {
      const where = { schoolId: r.actor.schoolId, ownerId: r.actor.id, category: "FINANCE",
        kind: "MESSAGE", createdAt: { gte: monthDate(q.month), lt: afterMonth(q.month) } };
      const [posts, total] = await Promise.all([
        tx.bulletinPost.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (q.page - 1) * 25, take: 25,
          select: { id: true, currentId: true, state: true, createdAt: true } }),
        tx.bulletinPost.count({ where }),
      ]);
      const content = await tx.communication.findMany({
        where: { schoolId: r.actor.schoolId, id: { in: posts.map(post => post.currentId) } },
        select: { id: true, title: true, channel: true },
      });
      const byId = new Map(content.map(row => [row.id, row]));
      return { items: posts.map(({ currentId, ...post }) => ({
        ...post, title: byId.get(currentId)?.title ?? null, channel: byId.get(currentId)?.channel ?? null,
      })), total, hasNext: total > q.page * 25 };
    });
  }
  prepareReminder(r: AuthRequest, q: DeskQuery) {
    return this.desk.run(r, async (tx, a) => {
      this.desk.manager(a);
      const rows = await this.rows(tx, r, a, "debt", q),
        ids = [
          ...new Set(
            rows
              .slice((q.page - 1) * 25, q.page * 25)
              .map((x) => x.studentId as string),
          ),
        ];
      const preview = await this.reminderRows(tx, r, ids, q.month);
      const smsAvailable = r.actor.role === "ACCOUNTANT" && this.bulletin.sms.ready() &&
        !!(await this.bulletin.settings(tx, r.actor.schoolId)).version;
      return { ...preview, smsAvailable };
    });
  }
  sendReminder(r: AuthRequest, b: DeskReminder) {
    return this.desk.command(r, "DEBT_SEND", b, async (tx, a) => {
      this.desk.manager(a);
      if (b.sms && (r.actor.role !== "ACCOUNTANT" || !this.bulletin.sms.ready()))
        throw new SettingsError("SMS kanali hozir ishlamaydi.");
      if (!b.studentIds.length)
        throw new SettingsError("Qabul qiluvchini tanlang.");
      const preview = await this.reminderRows(tx, r, b.studentIds, b.month);
      if (preview.fingerprint !== b.fingerprint)
        throw new SettingsError(
          "Qarz yoki to‘lovchi o‘zgargan. Eslatmani qayta tayyorlang.",
          409,
        );
      await this.bulletin.context(tx, r);
      const access = await bulletinAccess(tx, r);
      requireSender({ ...access, finance: access.finance || !!(hasScopedFinance(r) && financeAreaAllowed(r, "reports", "create")) }, "FINANCE");
      const groups = new Map<
        string,
        { userId: string; studentIds: string[]; bodies: string[] }
      >();
      for (const message of preview.messages)
        for (const recipient of message.recipients) {
          if (!recipient.userId) continue;
          const group = groups.get(recipient.guardianId) ?? {
            userId: recipient.userId,
            studentIds: [],
            bodies: [],
          };
          group.studentIds.push(message.studentId);
          group.bodies.push(message.body);
          groups.set(recipient.guardianId, group);
        }
      const settings = await this.bulletin.settings(tx, r.actor.schoolId);
      if (groups.size > settings.approvalThreshold && !access.approve)
        throw new SettingsError(
          "Ommaviy eslatmani Axborotnoma orqali tasdiqqa yuboring.",
          409,
        );
      if (groups.size > 100)
        throw new SettingsError(
          "Katta auditoriya uchun Axborotnomadagi ommaviy xabarni tanlang.",
          413,
        );
      let sent = 0;
      for (const [guardianId, group] of groups) {
        const key = randomUUID(),
          selector = Object.assign(new BulletinSelector(), {
            profileKind: "GUARDIAN",
            ids: [guardianId],
            sourceStudentIds: [...new Set(group.studentIds)],
          }),
          input = Object.assign(new BulletinWrite(), {
            key,
            kind: "MESSAGE",
            category: "FINANCE",
            title: "To‘lov bo‘yicha eslatma",
            body: r.actor.role === "ACCOUNTANT"
              ? "Hurmatli ota-ona, to‘lov bo‘yicha eslatma. Tafsilotlarni shaxsiy kabinetda ko‘ring."
              : group.bodies.join("\n"),
            selector,
            publishAt: new Date().toISOString(),
            sms: b.sms,
          });
        const prepared = await this.posts.prepare(
          tx,
          r,
          access,
          input,
          undefined,
          undefined,
          selector.sourceStudentIds,
        );
        if (!prepared.rows.some((p) => !p.suppressedReason && p.userId))
          continue;
        const c = await this.posts.createContent(tx, r, input, prepared),
          id = randomUUID();
        await tx.bulletinPost.create({
          data: {
            id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            currentId: c.id,
            kind: "MESSAGE",
            category: "FINANCE",
            state: "PUBLISHED",
            selector: JSON.parse(JSON.stringify(selector)),
            mandatory: true,
            sourceKey: "FINANCE_MANUAL:" + b.key + ":" + guardianId,
          },
        });
        await tx.bulletinRevision.create({
          data: {
            schoolId: r.actor.schoolId,
            postId: id,
            communicationId: c.id,
            revision: 1,
            reason: b.reason,
          },
        });
        await this.posts.publishEnvelope(tx, r, c.id, b.reason);
        await this.bulletin.record(
          tx,
          r,
          "FINANCE_REMINDER",
          id,
          {
            recipients: prepared.rows.length,
            students: group.studentIds.length,
          },
          b.reason,
        );
        sent++;
      }
      return {
        sent,
        skipped: preview.messages.filter((x) => !x.recipients.length).length,
      };
    });
  }
  async ledger(tx: Tx, r: AuthRequest, q: DeskQuery, walletIds?: string[]) {
    const from = monthDate(q.month),
      to = afterMonth(q.month),
      wallet = q.walletId
        ? { walletId: q.walletId }
        : walletIds
          ? { walletId: { in: walletIds } }
          : {};
    const ops = await tx.financeOperation.findMany({
      where: {
        schoolId: r.actor.schoolId,
        paidAt: { gte: from, lt: to },
        cashDelta: { not: 0 },
        ...wallet,
      },
      select: {
        id: true,
        walletId: true,
        studentId: true,
        kind: true,
        amount: true,
        cashDelta: true,
        paidAt: true,
        createdAt: true,
        method: true,
        receiptNumber: true,
        sourceId: true,
        reference: true,
        note: true,
        actorId: true,
      },
      orderBy: [{ paidAt: "desc" }, { id: "asc" }],
      take: 5001,
    });
    check(ops);
    const entries = walletIds
      ? []
      : await tx.financeCashEntry.findMany({
          where: {
            schoolId: r.actor.schoolId,
            date: { gte: from, lt: to },
            kind: { not: "TRANSFER" },
            ...wallet,
          },
          orderBy: [{ date: "desc" }, { id: "asc" }],
          take: 5001,
        });
    check(entries);
    const pupils = await tx.student.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: ops.map((o) => o.studentId) },
      },
      select: { id: true, firstName: true, lastName: true, studentNo: true },
    });
    const expenses = await tx.financeExpense.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: {
          in: entries
            .filter((e) => e.kind === "EXPENSE")
            .map((e) => e.sourceId),
        },
      },
      select: { id: true, recipient: true, category: true },
    });
    const wallets = await tx.financeWallet.findMany({
      where: { schoolId: r.actor.schoolId },
      select: { id: true, name: true, kind: true },
    });
    const fundingIds = ops.filter((o) => o.kind === "PAYMENT").map((o) => o.id);
    const [allocationTotals, returnTotals] = fundingIds.length
      ? await Promise.all([
          tx.financeAllocation.groupBy({
            by: ["fundingId"],
            where: {
              schoolId: r.actor.schoolId,
              fundingId: { in: fundingIds },
            },
            _sum: { amount: true },
          }),
          tx.financeOperation.groupBy({
            by: ["sourceId", "kind"],
            where: {
              schoolId: r.actor.schoolId,
              sourceId: { in: fundingIds },
              kind: { in: ["REFUND", "REVERSE"] },
            },
            _sum: { amount: true },
          }),
        ])
      : [[], []];
    const allocatedById = new Map(
      allocationTotals.map((x) => [
        x.fundingId,
        new Prisma.Decimal(x._sum.amount ?? 0),
      ]),
    );
    const returnedById = new Map<string, Prisma.Decimal>(),
      reversedIds = new Set<string>();
    for (const x of returnTotals) {
      if (!x.sourceId) continue;
      returnedById.set(
        x.sourceId,
        (returnedById.get(x.sourceId) ?? zero()).add(x._sum.amount ?? 0),
      );
      if (x.kind === "REVERSE") reversedIds.add(x.sourceId);
    }
    const items: Record<string, any>[] = [];
    for (const o of ops) {
      const p = pupils.find((p) => p.id === o.studentId);
      const returned = returnedById.get(o.id) ?? zero(),
        f =
          o.kind === "PAYMENT"
            ? {
                original: o.amount,
                returned,
                reversed: reversedIds.has(o.id),
                available: o.amount
                  .sub(allocatedById.get(o.id) ?? 0)
                  .sub(returned),
              }
            : null;
      items.push({
        id: o.id,
        sourceId: o.sourceId,
        studentId: o.studentId,
        name: p ? named(p) : "",
        studentNo: p?.studentNo,
        kind: o.kind,
        amount: textMoney(o.amount),
        delta: textMoney(o.cashDelta),
        date: iso(o.paidAt),
        createdAt: o.createdAt,
        method: o.method,
        number: o.receiptNumber || "",
        reference: o.reference,
        note: o.note,
        walletId: o.walletId,
        wallet:
          wallets.find((w) => w.id === o.walletId)?.name ||
          "Hisob biriktirilmagan",
        status: f?.reversed
          ? "REVERSED"
          : f && f.returned.gte(f.original)
            ? "REFUNDED"
            : f && f.returned.gt(0)
              ? "PARTIAL_REFUND"
              : "CONFIRMED",
        available: f ? textMoney(f.available) : null,
      });
    }
    for (const e of entries) {
      const expense = expenses.find((x) => x.id === e.sourceId);
      const kind=e.kind==="CASHIER_SALARY"?"PAYROLL":e.kind==="CASHIER_PETTY"?"EXPENSE":e.kind;
      items.push({
        id: e.id,
        sourceId: e.sourceId,
        name: expense?.recipient || (kind==="PAYROLL"?"Xodimlar ish haqi":statusNames[e.kind] || e.kind),
        kind,
        amount: textMoney(e.amount.abs()),
        delta: textMoney(e.amount),
        date: iso(e.date),
        createdAt: e.createdAt,
        method:
          wallets.find((w) => w.id === e.walletId)?.kind === "CASH"
            ? "CASH"
            : "BANK",
        number: "",
        walletId: e.walletId,
        wallet: wallets.find((w) => w.id === e.walletId)?.name || "",
        status: "PAID",
        category: expense?.category ?? (e.kind==="CASHIER_PETTY"?"Mayda xarajat":undefined),
      });
    }
    return items.sort(
      (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
    );
  }
  overview(r: AuthRequest, q: DeskQuery) {
    return this.desk.run(r, async (tx, a) => {
      if (a.mode === "REQUESTOR") throw new ForbiddenException();
      if (q.walletId) await this.desk.wallet(tx, r, a, q.walletId);
      const allowed = a.mode === "CASHIER" ? a.walletIds : undefined;
      const wallets = await tx.financeWallet.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          ...(q.walletId
            ? { id: q.walletId }
            : allowed
              ? { id: { in: allowed } }
              : {}),
        },
        take: 101,
      });
      check(wallets, 100);
      const end =
          iso(afterMonth(q.month)) <= schoolToday()
            ? iso(new Date(afterMonth(q.month).getTime() - 86400000))
            : schoolToday(),
        before = iso(new Date(monthDate(q.month).getTime() - 86400000));
      let closing = zero(),
        opening = zero();
      for (const w of wallets) {
        closing = closing.add(await this.desk.balance(tx, r, w.id, end));
        opening = opening.add(await this.desk.balance(tx, r, w.id, before));
      }
      const legacy =
        !q.walletId && !allowed
          ? await tx.financeOperation.aggregate({
              where: {
                schoolId: r.actor.schoolId,
                walletId: null,
                paidAt: { lte: dateOnly(end) },
              },
              _sum: { cashDelta: true },
            })
          : null;
      const legacyBefore =
        !q.walletId && !allowed
          ? await tx.financeOperation.aggregate({
              where: {
                schoolId: r.actor.schoolId,
                walletId: null,
                paidAt: { lt: monthDate(q.month) },
              },
              _sum: { cashDelta: true },
            })
          : null;
      closing = closing.add(legacy?._sum.cashDelta ?? 0);
      opening = opening.add(legacyBefore?._sum.cashDelta ?? 0);
      const ledger = await this.ledger(tx, r, q, allowed),
        rows = ledger.filter((row) => row.kind !== "PAYROLL" || a.payroll),
        income = sum(
          rows.filter((x) => ["PAYMENT","CASHIER_OTHER"].includes(x.kind)).map((x) => x.delta),
        ),
        expense = sum(
          rows
            .filter((x) => ["EXPENSE", "PAYROLL"].includes(x.kind))
            .map((x) => x.amount),
        ),
        refund = sum(
          rows
            .filter((x) => ["REFUND", "REVERSE"].includes(x.kind))
            .map((x) => x.amount),
        );
      const overdue =
        a.mode === "MANAGER"
          ? await tx.$queryRaw<{ amount: Prisma.Decimal; students: bigint }[]>(
              Prisma.sql`SELECT COALESCE(sum(balance),0)::numeric amount,count(DISTINCT "studentId") FILTER(WHERE balance>0) students FROM (${overdueBalances(r.actor.schoolId, end)}) x`,
            )
          : [];
      const chart = [];
      for (let n = 5; n >= 0; n--) {
        const d = monthDate(q.month);
        d.setUTCMonth(d.getUTCMonth() - n);
        const m = iso(d).slice(0, 7),
          values =
            n === 0
              ? rows
              : (await this.ledger(tx, r, { ...q, month: m }, allowed)).filter((row) => row.kind !== "PAYROLL" || a.payroll);
        chart.push({
          month: m,
          income: textMoney(
            sum(values.filter((x) => ["PAYMENT","CASHIER_OTHER"].includes(x.kind)).map((x) => x.delta)),
          ),
          expense:
            a.mode === "CASHIER"
              ? null
              : textMoney(
                  sum(
                    values
                      .filter((x) => ["EXPENSE", "PAYROLL"].includes(x.kind))
                      .map((x) => x.amount),
                  ),
                ),
        });
      }
      const transfers = await tx.financeCashEntry.aggregate({
        where: {
          schoolId: r.actor.schoolId,
          kind: "TRANSFER",
          date: { gte: monthDate(q.month), lt: afterMonth(q.month) },
          ...(q.walletId
            ? { walletId: q.walletId }
            : allowed
              ? { walletId: { in: allowed } }
              : {}),
        },
        _sum: { amount: true },
      });
      const opened = wallets
        .filter(
          (w) =>
            w.openingDate >= monthDate(q.month) &&
            w.openingDate < afterMonth(q.month) &&
            iso(w.openingDate) <= end,
        )
        .reduce((s, w) => s.add(w.opening), zero());
      const period = await tx.financePeriod.findUnique({
        where: {
          schoolId_month: {
            schoolId: r.actor.schoolId,
            month: monthDate(q.month),
          },
        },
        select: { closedAt: true, version: true },
      });
      let accountant = null;
      if (r.actor.role === "ACCOUNTANT" && a.mode === "MANAGER") {
        const sid = r.actor.schoolId, today = schoolToday();
        const canReadApprovals = financeAreaAllowed(r, "approvals");
        if (canReadApprovals) await tx.$queryRaw`SELECT set_config('app.security_actor',${r.actor.id},true),
          set_config('app.security_school',${sid},true),set_config('app.security_session',${r.sessionId},true)`;
        const [legacyPending, expensesPending, payrollPending, ageing, exportPending] = await Promise.all([
          financeAreaAllowed(r, "approvals") ? tx.financeApproval.count({
            where: { schoolId: sid, createdById: r.actor.id, status: "PENDING",
              kind: { in: visibleFinanceApprovalKinds(r) } },
          }) : null,
          financeAreaAllowed(r, "expenses") ? tx.financeExpense.count({
            where: { schoolId: sid, authorId: r.actor.id, status: "PENDING", amount: { gt: "5000000" } },
          }) : null,
          a.payroll ? tx.financePayroll.count({ where: { schoolId: sid, status: "PENDING", authorId: r.actor.id } }) : null,
          financeAreaAllowed(r, "reports") ? tx.$queryRaw<{ band: number; amount: Prisma.Decimal }[]>`
            SELECT CASE WHEN ${today}::date-i."dueDate"<=30 THEN 1 WHEN ${today}::date-i."dueDate"<=60 THEN 2 ELSE 3 END band,
              sum(b.balance)::numeric amount
            FROM (${overdueBalances(sid, today)}) b
            JOIN "FinanceInvoice" i ON i.id=b.id AND i."schoolId"=${sid}
            WHERE b.balance>0 GROUP BY 1 ORDER BY 1
          ` : [],
          canReadApprovals ? tx.securityChange.count({ where: { schoolId: sid, ownerId: r.actor.id,
            ownerVersion: r.actor.securityVersion, kind: "LEGACY_EXPORT", state: "PENDING", expiresAt: { gt: new Date() },
            payload: { path: ["accountantFinanceReport"], equals: true } } }) : 0,
        ]);
        const payments = rows.filter(row => row.kind === "PAYMENT" && row.date === today && row.status !== "REVERSED");
        accountant = {
          today,
          todayIncome: textMoney(sum(payments.map(row => row.delta))),
          todayPayments: payments.length,
          pending: legacyPending === null ? null : legacyPending + (expensesPending ?? 0) + (payrollPending ?? 0) + exportPending,
          ageing: ageing.map(row => ({ band: row.band, amount: textMoney(row.amount) })),
        };
      }
      return {
        month: q.month,
        period,
        asOf: end,
        currency: "UZS",
        balance: textMoney(closing),
        opening: textMoney(opening),
        income: textMoney(income),
        expense: a.mode === "CASHIER" ? null : textMoney(expense),
        refund: textMoney(refund),
        transfers: textMoney(transfers._sum.amount ?? 0),
        openingAdjustments: textMoney(opened),
        overdue: overdue[0] ? textMoney(overdue[0].amount) : null,
        overdueStudents: overdue[0] ? Number(overdue[0].students) : null,
        unassigned: textMoney(legacy?._sum.cashDelta ?? 0),
        chart,
        ...(accountant ? { accountant } : {}),
        recent: rows.filter((row) => financeAreaAllowed(r, financeLedgerArea(row.kind))).slice(0, 8),
      };
    });
  }
  async rows(
    tx: Tx,
    r: AuthRequest,
    a: Awaited<ReturnType<FinanceDesk["access"]>>,
    section: string,
    q: DeskQuery,
  ): Promise<Record<string, any>[]> {
    const sid = r.actor.schoolId;
    if (q.walletId) await this.desk.wallet(tx, r, a, q.walletId);
    if (a.mode === "REQUESTOR" && section !== "expenses")
      throw new ForbiddenException();
    if (a.mode === "CASHIER" && !["payments", "refunds"].includes(section))
      throw new ForbiddenException();
    if (["overview", "payments", "refunds", "outflow"].includes(section)) {
      let items = await this.ledger(
        tx,
        r,
        q,
        a.mode === "CASHIER" ? a.walletIds : undefined,
      );
      items = items.filter((row) => (row.kind !== "PAYROLL" || a.payroll) && financeAreaAllowed(r, financeLedgerArea(row.kind)));
      if (section === "payments") {
        const today = schoolToday();
        items = items.filter(x => x.kind === "PAYMENT" &&
          (q.paymentView === "TODAY" ? x.date === today && x.status !== "REVERSED" :
            q.paymentView === "REVERSED" ? x.status === "REVERSED" : true));
      }
      if (section === "refunds")
        items = items.filter((x) => ["REFUND", "REVERSE"].includes(x.kind));
      if (section === "outflow")
        items = items.filter((x) => ["EXPENSE", "PAYROLL"].includes(x.kind));
      if (q.classId || q.yearId) {
        const students = await this.pupilScope(tx, r, { ...q, q: undefined });
        items = items.filter((x) => students.some((p) => p.id === x.studentId));
      }
      return items.filter(
        (x) =>
          includes(x.name + " " + x.number + " " + x.reference, q.q) &&
          (!q.status ||
            q.status === "ALL" ||
            x.status === q.status ||
            x.method === q.status),
      );
    }
    if (section === "expenses") {
      const items = await tx.financeExpense.findMany({
        where: {
          schoolId: sid,
          OR: [
            {
              status: "PAID",
              paidAt: { gte: monthDate(q.month), lt: afterMonth(q.month) },
            },
            {
              status: { not: "PAID" },
              date: { gte: monthDate(q.month), lt: afterMonth(q.month) },
            },
          ],
          ...(a.mode === "REQUESTOR" ? { authorId: r.actor.id } : {}),
          ...(q.walletId ? { walletId: q.walletId } : {}),
          ...(q.category ? { category: q.category } : {}),
        },
        orderBy: [{ date: "desc" }, { id: "asc" }],
        take: 5001,
      });
      check(items);
      const authors = await tx.user.findMany({
        where: { schoolId: sid, id: { in: items.map((x) => x.authorId) } },
        select: { id: true, name: true },
      });
      return items
        .map((x) => ({
          ...x,
          amount: textMoney(x.amount),
          date: iso(x.paidAt ?? x.date),
          requestDate: iso(x.date),
          author: authors.find((u) => u.id === x.authorId)?.name || "",
          kind: "EXPENSE",
        }))
        .filter(
          (x) =>
            includes(x.recipient + " " + x.reason + " " + x.number, q.q) &&
            (!q.status || q.status === "ALL" || x.status === q.status),
        );
    }
    if (section === "payroll") {
      this.desk.manager(a);
      if(!a.payroll)throw new ForbiddenException();
      const items = await tx.financePayroll.findMany({
        where: {
          schoolId: sid,
          month: monthDate(q.month),
          ...(!q.status || q.status === "ALL" ? {} : { status: q.status }),
        },
        take: 2,
      });
      return items.map((x) => ({
        ...x,
        total: textMoney(x.total),
        month: iso(x.month).slice(0, 7),
        kind: "PAYROLL",
      }));
    }
    if (section === "approvals") {
      this.desk.manager(a);
      const [legacy, expenses, payroll] = await Promise.all([
        tx.financeApproval.findMany({
          where: {
            schoolId: sid,
            ...(r.actor.role === "ACCOUNTANT" ? { createdById: r.actor.id } : {}),
            ...(hasScopedFinance(r) ? { kind: { in: visibleFinanceApprovalKinds(r) } } : {}),
            createdAt: { gte: monthDate(q.month), lt: afterMonth(q.month) },
          },
          orderBy: { createdAt: "desc" },
          take: 1001,
        }),
        financeAreaAllowed(r, "expenses") ? tx.financeExpense.findMany({
          where: {
            schoolId: sid,
            ...(r.actor.role === "ACCOUNTANT" ? { authorId: r.actor.id } : {}),
            status: { not: "DRAFT" },
            createdAt: { gte: monthDate(q.month), lt: afterMonth(q.month) },
          },
          take: 1001,
        }) : Promise.resolve([]),
        a.payroll ? tx.financePayroll.findMany({
          where: {
            schoolId: sid,
            ...(r.actor.role === "ACCOUNTANT" ? { authorId: r.actor.id } : {}),
            status: { not: "DRAFT" },
            createdAt: { gte: monthDate(q.month), lt: afterMonth(q.month) },
          },
          take: 101,
        }) : Promise.resolve([]),
      ]);
      check(legacy, 1000);
      check(expenses, 1000);
      const items = [
        ...legacy.map((x) => ({
          ...approvalView(x),
          kind: x.kind,
          origin: "LEGACY",
          amount: String(
            (x.payload as any).amount ?? (x.payload as any).value ?? "0",
          ),
          date: iso(x.createdAt),
          name: statusNames[x.kind] || x.kind,
        })),
        ...expenses.map((x) => ({
          ...x,
          origin: "EXPENSE",
          kind: "EXPENSE",
          amount: textMoney(x.amount),
          date: iso(x.createdAt),
          name: x.recipient,
        })),
        ...payroll.map((x) => ({
          ...x,
          origin: "PAYROLL",
          kind: "PAYROLL",
          amount: textMoney(x.total),
          date: iso(x.createdAt),
          name: iso(x.month).slice(0, 7) + " ish haqi",
        })),
      ];
      return items
        .filter(
          (x) =>
            (!q.category || x.kind === q.category) &&
            includes(x.name + " " + x.reason, q.q) &&
            (!q.status ||
              q.status === "ALL" ||
              x.status === q.status ||
              (q.status === "APPROVED" &&
                ["EXECUTED", "PAID", "CLOSED"].includes(x.status)) ||
              (q.status === "RETURNED" && x.status === "REJECTED")),
        )
        .sort(
          (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
        );
    }
    if (section === "tariffs") {
      this.desk.manager(a);
      let grade: number | undefined;
      if (q.classId) {
        const c = await tx.schoolClass.findFirst({
          where: { id: q.classId, schoolId: sid },
          select: { grade: true },
        });
        if (!c) throw new NotFoundException();
        grade = c.grade;
      }
      const services = await tx.financeService.findMany({
        where: { schoolId: sid },
        select: { id: true, name: true, active: true },
      });
      const tariffs = await tx.financeTariff.findMany({
        where: { schoolId: sid, ...(grade ? { grades: { has: grade } } : {}) },
        orderBy: [{ startMonth: "desc" }, { revision: "desc" }],
        take: 1001,
      });
      check(tariffs, 1000);
      return tariffs
        .map((t) => ({
          ...t,
          name: services.find((s) => s.id === t.serviceId)?.name || "",
          amount: textMoney(t.amount),
          date: iso(t.startMonth).slice(0, 7),
          status: services.find((s) => s.id === t.serviceId)?.active
            ? "ACTIVE"
            : "ENDED",
        }))
        .filter((x) => includes(x.name, q.q));
    }
    const pupils = await this.pupilScope(tx, r, {
        ...q,
        q: ["debt", "contracts", "invoices"].includes(section)
          ? undefined
          : q.q,
      }),
      ids = pupils.map((p) => p.id);
    if (section === "debt") {
      this.desk.manager(a);
      const balances = await tx.$queryRaw<
        { id: string; studentId: string; balance: Prisma.Decimal }[]
      >(overdueBalances(sid, schoolToday()));
      const invoices = await tx.financeInvoice.findMany({
        where: {
          schoolId: sid,
          id: {
            in: balances
              .filter((x) => x.balance.gt(0) && ids.includes(x.studentId))
              .map((x) => x.id),
          },
        },
        select: {
          id: true,
          number: true,
          dueDate: true,
          contractId: true,
          period: true,
        },
        take: 5001,
      });
      check(invoices);
      const contracts = q.yearId
        ? await tx.financeContract.findMany({
            where: { schoolId: sid, academicYearId: q.yearId },
            select: { id: true },
            take: 5001,
          })
        : [];
      const year = q.yearId
        ? await tx.academicYear.findFirst({
            where: { id: q.yearId, schoolId: sid },
            select: { startDate: true, endDate: true },
          })
        : null;
      if (q.yearId && !year) throw new NotFoundException();
      const links = await tx.studentGuardian.findMany({
        where: {
          schoolId: sid,
          studentId: { in: ids },
          financialAccess: true,
          validFrom: { lte: new Date() },
          OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
          guardian: { active: true },
        },
        select: {
          studentId: true,
          guardian: { select: { firstName: true, lastName: true, phone: r.actor.role === "ACCOUNTANT" } },
        },
        take: 10001,
      });
      check(links, 10000);
      const grouped = new Map<string, Record<string, any>>();
      for (const x of balances) {
        if (!x.balance.gt(0) || !ids.includes(x.studentId)) continue;
        const invoice = invoices.find((i) => i.id === x.id);
        if (!invoice) continue;
        if (
          year &&
          !(invoice.contractId
            ? contracts.some((c) => c.id === invoice.contractId)
            : invoice.period >= year.startDate &&
              invoice.period <= year.endDate)
        )
          continue;
        const p = pupils.find((p) => p.id === x.studentId)!;
        let entry = grouped.get(p.id);
        if (!entry) {
          const phone = links.find(l => l.studentId === p.id && l.guardian.phone)?.guardian.phone;
          const digits = phone?.replace(/\D/g, "") ?? "";
          entry = {
            phoneMasked: digits.length >= 7 ? "+" + digits.slice(0, 3) + " •• ••• •• " + digits.slice(-2) : null,
            id: p.id,
            studentId: p.id,
            name: named(p),
            studentNo: p.studentNo,
            classCode: p.enrollments[0]?.schoolClass.code || "—",
            payer: [
              ...new Set(
                links
                  .filter((l) => l.studentId === p.id)
                  .map((l) => named(l.guardian)),
              ),
            ].join(", "),
            dueDate: iso(invoice.dueDate),
            amount: "0.00",
            numbers: [],
          };
          grouped.set(p.id, entry);
        }
        entry.amount = textMoney(
          new Prisma.Decimal(entry.amount).add(x.balance),
        );
        entry.numbers.push(invoice.number);
        if (iso(invoice.dueDate) < entry.dueDate)
          entry.dueDate = iso(invoice.dueDate);
      }
      return [...grouped.values()]
        .map((x) => {
          const days = Math.floor(
              (dateOnly(schoolToday()).getTime() -
                dateOnly(x.dueDate).getTime()) /
                86400000,
            ),
            age =
              days <= 7
                ? "1-7"
                : days <= 30
                  ? "8-30"
                  : days <= 60
                    ? "31-60"
                    : "60+";
          return {
            ...x,
            name: String(x.name),
            studentNo: String(x.studentNo),
            classCode: String(x.classCode),
            payer: String(x.payer),
            days,
            age,
            number:
              x.numbers.slice(0, 5).join(", ") +
              (x.numbers.length > 5
                ? " va yana " + (x.numbers.length - 5) + " ta"
                : ""),
          };
        })
        .filter(
          (x) =>
            (!q.age || q.age === "ALL" || x.age === q.age) &&
            includes(
              x.name + " " + x.studentNo + " " + x.classCode + " " + x.payer,
              q.q,
            ),
        );
    }
    if (section === "contracts") {
      this.desk.manager(a);
      const contracts = await tx.financeContract.findMany({
        where: {
          schoolId: sid,
          studentId: { in: ids },
          ...(q.yearId ? { academicYearId: q.yearId } : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 1001,
      });
      check(contracts, 1000);
      const versions = await tx.financeContractVersion.findMany({
        where: {
          schoolId: sid,
          contractId: { in: contracts.map((c) => c.id) },
        },
        orderBy: { revision: "desc" },
        take: 10001,
      });
      check(versions, 10000);
      const tariffs = await tx.financeTariff.findMany({
        where: { schoolId: sid },
        orderBy: [{ startMonth: "desc" }, { revision: "desc" }],
        take: 1001,
      });
      check(tariffs, 1000);
      const discounts = await tx.financeDiscount.findMany({
        where: {
          schoolId: sid,
          active: true,
          contractId: { in: contracts.map((c) => c.id) },
        },
        take: 1001,
      });
      check(discounts, 1000);
      const invoices = await tx.financeInvoice.findMany({
        where: {
          schoolId: sid,
          contractId: { in: contracts.map((c) => c.id) },
          status: "ISSUED",
        },
        take: 5001,
      });
      check(invoices);
      const enrollments = await tx.classEnrollment.findMany({
        where: {
          schoolId: sid,
          studentId: { in: ids },
          schoolClass: {
            academicYearId: { in: contracts.map((c) => c.academicYearId) },
          },
        },
        select: {
          studentId: true,
          startDate: true,
          endDate: true,
          schoolClass: { select: { academicYearId: true, grade: true } },
        },
        take: 10001,
      });
      check(enrollments, 10000);
      const all = [];
      for (const c of contracts) {
        const p = pupils.find((p) => p.id === c.studentId)!,
          v = versions.find((v) => v.contractId === c.id);
        let planned = zero(),
          missing = false;
        for (const month of v?.billMonths ?? [])
          for (const serviceId of v?.serviceIds ?? []) {
            const t = tariffs.find(
                (t) =>
                  t.serviceId === serviceId &&
                  iso(t.startMonth).slice(0, 7) <= month &&
                  (!t.endMonth || t.endMonth > monthDate(month)) &&
                  t.grades.includes(
                    enrollments.find(
                      (e) =>
                        e.studentId === c.studentId &&
                        e.schoolClass.academicYearId === c.academicYearId &&
                        e.startDate < afterMonth(month) &&
                        e.endDate > monthDate(month),
                    )?.schoolClass.grade || 0,
                  ),
              ),
              d = discounts.find(
                (d) =>
                  d.contractId === c.id &&
                  d.serviceId === serviceId &&
                  d.startMonth <= monthDate(month) &&
                  d.endMonth > monthDate(month),
              );
            if (t)
              planned = planned.add(
                discounted(t.amount, d?.kind, d?.value).total,
              );
            else missing = true;
          }
        let charged = zero(),
          paid = zero(),
          balance = zero();
        for (const i of invoices.filter((i) => i.contractId === c.id)) {
          const state = await this.desk.finance.invoiceState(tx, r, i.id);
          charged = charged.add(state.net);
          paid = paid.add(state.allocated);
          balance = balance.add(state.balance);
        }
        const expired =
          !!v && v.billMonths.every((m) => m < schoolToday().slice(0, 7));
        all.push({
          ...c,
          name: named(p),
          studentNo: p.studentNo,
          classCode: p.enrollments[0]?.schoolClass.code || "—",
          terms: v
            ? {
                payerId: v.payerId,
                billMonths: v.billMonths,
                serviceIds: v.serviceIds,
                dueDay: v.dueDay,
              }
            : null,
          planned: missing ? null : textMoney(planned),
          charged: textMoney(charged),
          paid: textMoney(paid),
          balance: textMoney(balance),
          billingStatus: balance.gt(0) ? "UNPAID" : "PAID",
          expired,
        });
      }
      return all
        .filter((x) =>
          includes(x.name + " " + x.studentNo + " " + x.number, q.q),
        )
        .filter(
          (x) =>
            !q.status ||
            q.status === "ALL" ||
            x.status === q.status ||
            (q.status === "EXPIRED" && x.expired) ||
            (q.status === "UNPAID" && money(x.balance, true).gt(0)),
        );
    }
    if (section === "invoices") {
      this.desk.manager(a);
      const rows = await tx.financeInvoice.findMany({
        where: {
          schoolId: sid,
          studentId: { in: ids },
          period: monthDate(q.month),
        },
        orderBy: [{ dueDate: "asc" }, { id: "asc" }],
        take: 5001,
      });
      check(rows);
      const items = [];
      for (const i of rows) {
        const p = pupils.find((p) => p.id === i.studentId)!,
          s = await this.desk.finance.invoiceState(tx, r, i.id);
        items.push({
          ...i,
          name: named(p),
          classCode: p.enrollments[0]?.schoolClass.code || "—",
          total: textMoney(i.total),
          net: textMoney(s.net),
          paid: textMoney(s.allocated),
          balance: textMoney(s.balance),
          period: iso(i.period).slice(0, 7),
          dueDate: iso(i.dueDate),
          overdue:
            i.status === "ISSUED" &&
            i.dueDate < dateOnly(schoolToday()) &&
            s.balance.gt(0),
        });
      }
      return items.filter(
        (x) =>
          !q.status ||
          q.status === "ALL" ||
          x.status === q.status ||
          (q.status === "OVERDUE" && x.overdue),
      );
    }
    if (section === "discounts") {
      this.desk.manager(a);
      const contracts = await tx.financeContract.findMany({
        where: { schoolId: sid, studentId: { in: ids } },
        select: { id: true, studentId: true },
        take: 1001,
      });
      check(contracts, 1000);
      const rows = await tx.financeDiscount.findMany({
        where: {
          schoolId: sid,
          contractId: { in: contracts.map((c) => c.id) },
        },
        orderBy: { createdAt: "desc" },
        take: 1001,
      });
      check(rows, 1000);
      return rows
        .map((d) => ({
          ...discountView(d),
          studentId: contracts.find((c) => c.id === d.contractId)?.studentId,
          name: named(
            pupils.find(
              (p) =>
                p.id ===
                contracts.find((c) => c.id === d.contractId)?.studentId,
            )!,
          ),
        }))
        .filter(
          (x) =>
            !q.status ||
            q.status === "ALL" ||
            (q.status === "ACTIVE" ? x.active : !x.active),
        );
    }
    throw new NotFoundException();
  }
  sorted(rows: Record<string, any>[], q: DeskQuery) {
    if (!q.sort) return rows;
    return [...rows].sort((a, b) => {
      let cmp = 0;
      if (q.sort === "AMOUNT_DESC")
        cmp = new Prisma.Decimal(b.amount ?? b.total ?? 0).cmp(
          a.amount ?? a.total ?? 0,
        );
      else if (q.sort === "NAME_ASC")
        cmp = String(a.name ?? a.recipient ?? a.number ?? "").localeCompare(
          String(b.name ?? b.recipient ?? b.number ?? ""),
          "uz",
        );
      else
        cmp = String(b.date ?? b.createdAt ?? b.period ?? "").localeCompare(
          String(a.date ?? a.createdAt ?? a.period ?? ""),
        );
      return cmp || String(a.id).localeCompare(String(b.id));
    });
  }
  list(r: AuthRequest, section: string, q: DeskQuery) {
    return this.desk.run(r, async (tx, a) => {
      const all = this.sorted(await this.rows(tx, r, a, section, q), q),
        total = all.length,
        items = all.slice((q.page - 1) * 25, q.page * 25);
      let context: any = {};
      if (section === "approvals") {
        const allStatuses = await this.rows(tx, r, a, section, {
          ...q,
          status: "ALL",
        });
        context.approvalCounts = {
          pending: allStatuses.filter((x) => x.status === "PENDING").length,
          approved: allStatuses.filter((x) =>
            ["APPROVED", "EXECUTED", "PAID", "CLOSED"].includes(x.status),
          ).length,
          returned: allStatuses.filter((x) =>
            ["RETURNED", "REJECTED"].includes(x.status),
          ).length,
          total: allStatuses.length,
        };
      }
      if (section === "expenses") {
        const budgets = await tx.financeBudget.findMany({
          where: {
            schoolId: r.actor.schoolId,
            month: monthDate(q.month),
            ...(q.category ? { category: q.category } : {}),
          },
          take: 101,
        });
        if (a.mode === "MANAGER") {
          context.budgets = budgets.map((b) => ({
            ...b,
            amount: textMoney(b.amount),
          }));
          const spent = await tx.financeExpense.aggregate({
            where: {
              schoolId: r.actor.schoolId,
              status: "PAID",
              paidAt: { gte: monthDate(q.month), lt: afterMonth(q.month) },
              ...(q.category ? { category: q.category } : {}),
            },
            _sum: { amount: true },
          });
          context.budgetSpent = textMoney(spent._sum.amount ?? 0);
        }
      }
      if (section === "payroll") {
        const staff = await this.desk.eligibleStaff(tx, r, q.month);
        check(staff, 1000);
        const salaries = await tx.financeSalary.findMany({
          where: { schoolId: r.actor.schoolId, month: monthDate(q.month) },
          take: 1001,
        });
        const rates = await this.desk.ratesForMonth(tx, r, q.month);
        context.staff = staff.map((p) => ({
          rate: rates.has(p.id)
            ? {
                ...rates.get(p.id),
                base: textMoney(rates.get(p.id)!.base),
                month: iso(rates.get(p.id)!.month).slice(0, 7),
              }
            : null,
          ...p,
          name: named(p),
          salary: (() => {
            const s = salaries.find((s) => s.staffId === p.id);
            return s
              ? {
                  ...s,
                  base: textMoney(s.base),
                  extra: textMoney(s.extra),
                  deduction: textMoney(s.deduction),
                }
              : null;
          })(),
        }));
        const advice = await tx.kpiPayrollAdvice.findMany({
          where: { schoolId: r.actor.schoolId, status: "ACCEPTED" },
          select: { id: true, cycleId: true, revision: true, createdAt: true },
          take: 101,
        });
        context.advice = [];
        for (const row of advice) {
          const c = await tx.kpiCycle.findFirst({
            where: {
              id: row.cycleId,
              schoolId: r.actor.schoolId,
              revision: row.revision,
              stage: "CLOSED",
            },
            select: { title: true },
          });
          if (c) context.advice.push({ ...row, title: c.title });
        }
      }
      return {
        items,
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        summary: {
          count: total,
          amount: textMoney(
            sum(all.map((x) => String(x.amount ?? x.total ?? "0"))),
          ),
          paid: all.filter((x) => x.status === "PAID").length,
          pending: all.filter((x) => x.status === "PENDING").length,
          approved: all.filter((x) =>
            ["APPROVED", "ACTIVE", "CONFIRMED"].includes(x.status),
          ).length,
          returned: all.filter((x) =>
            ["RETURNED", "REJECTED"].includes(x.status),
          ).length,
          spent: textMoney(
            sum(
              all
                .filter((x) => x.status === "PAID")
                .map((x) => x.amount ?? "0"),
            ),
          ),
          active: all.filter((x) => x.status === "ACTIVE").length,
          expired: all.filter((x) => x.expired).length,
          unpaid: all.filter((x) => x.balance && money(x.balance, true).gt(0))
            .length,
          draft: all.filter((x) => x.status === "DRAFT").length,
          overdue: all.filter((x) => x.overdue).length,
          todayAmount: textMoney(
            sum(
              all
                .filter((x) => x.date === schoolToday())
                .map((x) => x.amount ?? "0"),
            ),
          ),
          ages: Object.fromEntries(
            ["1-7", "8-30", "31-60", "60+"].map((age) => [
              age,
              {
                count: new Set(
                  all.filter((x) => x.age === age).map((x) => x.studentId),
                ).size,
                amount: textMoney(
                  sum(all.filter((x) => x.age === age).map((x) => x.amount)),
                ),
              },
            ]),
          ),
        },
        ...context,
      };
    });
  }
  student(r: AuthRequest, id: string, q: DeskQuery) {
    return this.desk.run(r, async (tx, a) => {
      this.desk.manager(a);
      const data = await this.desk.finance.detailsWithin(
        tx,
        r,
        id,
        Object.assign(new FinanceQuery(), { page: q.page }),
        {
          read: true,
          write: true,
          approve: a.approve,
          export: true,
          parent: false,
        },
      );
      const memberships = await tx.classEnrollment.findMany({
        where: {
          schoolId: r.actor.schoolId,
          studentId: id,
          startDate: { lte: dateOnly(schoolToday()) },
          endDate: { gt: dateOnly(schoolToday()) },
        },
        select: { schoolClass: { select: { code: true } } },
        take: 2,
      });
      const invoices = await tx.financeInvoice.findMany({
        where: { schoolId: r.actor.schoolId, studentId: id, status: "ISSUED" },
        select: { id: true, total: true },
        take: 5001,
      });
      check(invoices);
      const invoiceIds = invoices.map((i) => i.id),
        adjust = await tx.financeOperation.aggregate({
          where: {
            schoolId: r.actor.schoolId,
            invoiceId: { in: invoiceIds },
            kind: "ADJUSTMENT",
          },
          _sum: { invoiceDelta: true },
        }),
        alloc = await tx.financeAllocation.aggregate({
          where: { schoolId: r.actor.schoolId, invoiceId: { in: invoiceIds } },
          _sum: { amount: true },
        });
      const totals = {
        charged: textMoney(
          sum(invoices.map((i) => i.total)).add(adjust._sum.invoiceDelta ?? 0),
        ),
        paid: textMoney(alloc._sum.amount ?? 0),
      };
      return {
        ...data,
        totals,
        classCode: memberships[0]?.schoolClass.code || "—",
      };
    });
  }
  payment(r: AuthRequest, id: string) {
    return this.desk.run(r, async (tx, a) => {
      if (a.mode === "REQUESTOR") throw new ForbiddenException();
      const root = await tx.financeOperation.findFirst({
        where: {
          id,
          schoolId: r.actor.schoolId,
          kind: "PAYMENT",
          ...(a.mode === "CASHIER" ? { walletId: { in: a.walletIds }, actorId:r.actor.id, method:"CASH" } : {}),
        },
      });
      if (!root) throw new NotFoundException();
      const p = await tx.student.findFirstOrThrow({
          where: { schoolId: r.actor.schoolId, id: root.studentId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            studentNo: true,
          },
        }),
        state = await this.desk.finance.fundingState(tx, r, id);
      const allocations = financeAreaAllowed(r, "accounts") ? await tx.financeAllocation.findMany({
        where: { schoolId: r.actor.schoolId, operationId: id },
        take: 101,
      }) : [];
      check(allocations, 100);
      const invoices = await tx.financeInvoice.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: allocations.map((x) => x.invoiceId) },
        },
        select: { id: true, number: true, lines: true },
        take: 100,
      });
      const history = await tx.financeOperation.findMany({
        where: { schoolId: r.actor.schoolId, ...(financeAreaAllowed(r, "refunds") ? { OR: [{ id }, { sourceId: id }] } : { id }) },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          kind: true,
          amount: true,
          paidAt: true,
          createdAt: true,
          reference: true,
        },
        take: 101,
      });
      check(history, 100);
      return {
        id: root.id,
        name: named(p),
        studentId: p.id,
        studentNo: p.studentNo,
        amount: textMoney(root.amount),
        available: financeAreaAllowed(r, "refunds") ? textMoney(state.available) : undefined,
        returned: financeAreaAllowed(r, "refunds") ? textMoney(state.returned) : undefined,
        reversed: financeAreaAllowed(r, "refunds") ? state.reversed : undefined,
        date: iso(root.paidAt),
        method: root.method,
        reference: root.reference,
        number: root.receiptNumber,
        payer: root.payerName,
        note: root.note,
        allocations: allocations.map((x) => ({
          id: x.id,
          amount: textMoney(x.amount),
          number: invoices.find((i) => i.id === x.invoiceId)?.number,
          lines: invoices.find((i) => i.id === x.invoiceId)?.lines,
        })),
        history: history.map((x) => ({
          ...x,
          amount: textMoney(x.amount),
          date: iso(x.paidAt),
        })),
      };
    });
  }
  async receipt(r: AuthRequest, id: string) {
    const data = await this.payment(r, id);
    await this.desk.run(
      r,
      async (tx, a) => {
        if (a.mode === "REQUESTOR") throw new ForbiddenException();
        const row = await tx.financeOperation.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            kind: "PAYMENT",
            ...(a.mode === "CASHIER" ? { walletId: { in: a.walletIds }, actorId:r.actor.id, method:"CASH" } : {}),
          },
          select: { id: true },
        });
        if (!row) throw new NotFoundException();
        await this.desk.record(tx, r, "RECEIPT_READ", id, {
          number: data.number,
        });
      },
      true,
    );
    return receiptPdf([
      "TO‘LOV KVITANSIYASI",
      data.number || "",
      data.name,
      data.studentNo,
      "Summa: " + data.amount + " UZS",
      "Sana: " + data.date,
      "Usul: " + (statusNames[data.method || ""] || ""),
      "To‘lovchi: " + data.payer,
      ...(data.returned === undefined ? [] : ["Qaytarilgan: " + data.returned + " UZS"]),
      data.reversed ? "BEKOR QILINGAN" : "Qabul qilingan",
      "Ichki kvitansiya. Fiskal chek emas.",
    ]);
  }
  statement(r: AuthRequest, id: string) {
    return this.desk.run(
      r,
      async (tx, a) => {
        this.desk.manager(a);
        const pupil = await this.desk.finance.pupil(tx, r, id);
        const invoices = await tx.financeInvoice.findMany({
          where: { schoolId: r.actor.schoolId, studentId: id },
          orderBy: [{ period: "asc" }, { id: "asc" }],
          take: 901,
        });
        check(invoices, 900);
        const balance = await tx.financeOperation.aggregate({
          where: { schoolId: r.actor.schoolId, studentId: id },
          _sum: { debtDelta: true, advanceDelta: true },
        });
        const lines = [
          "O‘QUVCHINING MOLIYAVIY KARTASI",
          named(pupil) + " · " + pupil.studentNo,
          "Qarz: " + textMoney(balance._sum.debtDelta ?? 0) + " UZS",
          "Avans: " + textMoney(balance._sum.advanceDelta ?? 0) + " UZS",
          "Hisob · Oy · Summa · To‘langan · Qoldiq · Holat",
        ];
        for (const i of invoices) {
          const state = await this.desk.finance.invoiceState(tx, r, i.id);
          lines.push(
            [
              i.number,
              iso(i.period).slice(0, 7),
              textMoney(state.net),
              textMoney(state.allocated),
              textMoney(state.balance),
              statusNames[i.status] || i.status,
            ].join(" · "),
          );
        }
        await this.desk.record(tx, r, "STATEMENT_EXPORTED", id, {
          invoices: invoices.length,
        });
        return receiptPdf(lines, {
          footer: "Maktab · Moliyaviy karta",
          maxLines: 1000,
          maxWrapped: 11000,
        });
      },
      true,
    );
  }
  export(r: AuthRequest, section: string, q: DeskQuery) {
    return this.desk.run(
      r,
      async (tx, a) => {
        if (a.mode !== "MANAGER") throw new ForbiddenException();
        const records = this.sorted(await this.rows(tx, r, a, section, q), q),
          items =
            section === "payroll"
              ? this.sorted(
                  records
                    .flatMap((p) =>
                      (p.rows as any[]).map((x) => ({
                        ...x,
                        amount: x.total,
                        date: p.month,
                        status: p.status,
                      })),
                    )
                    .filter((x) =>
                      includes(
                        x.name + " " + x.position + " " + x.employeeNo,
                        q.q,
                      ),
                    ),
                  q,
                )
              : records;
        check(items);
        await this.desk.record(tx, r, "EXPORTED", r.actor.schoolId, {
          section,
          rows: items.length,
          filters: q,
        });
        const columns: Record<
          string,
          { headers: string[]; values: (x: Record<string, any>) => unknown[] }
        > = {
          payroll: {
            headers: [
              "Xodim",
              "Kod",
              "Asosiy haq",
              "Qo‘shimcha haq",
              "KPI bonusi",
              "Ushlanma",
              "Jami",
              "Holat",
            ],
            values: (x) => [
              x.name,
              x.employeeNo,
              x.base,
              x.extra,
              x.bonus,
              x.deduction,
              x.total,
              statusNames[x.status] || x.status,
            ],
          },
          contracts: {
            headers: [
              "O‘quvchi",
              "Sinf",
              "Shartnoma",
              "Reja summasi",
              "Hisoblangan",
              "To‘langan",
              "Qoldiq",
              "Holat",
            ],
            values: (x) => [
              x.name,
              x.classCode,
              x.number,
              x.planned ?? "Tarif yetishmaydi",
              x.charged,
              x.paid,
              x.balance,
              statusNames[x.status] || x.status,
            ],
          },
          invoices: {
            headers: [
              "O‘quvchi",
              "Sinf",
              "Hisob",
              "Oy",
              "To‘lov muddati",
              "Hisob summasi",
              "To‘langan",
              "Qoldiq",
              "Holat",
            ],
            values: (x) => [
              x.name,
              x.classCode,
              x.number,
              x.period,
              x.dueDate,
              x.net,
              x.paid,
              x.balance,
              statusNames[x.status] || x.status,
            ],
          },
          debt: {
            headers: [
              "O‘quvchi",
              "Kod",
              "Sinf",
              "To‘lovchi",
              "Hisoblar",
              "Qarz",
              "To‘lov muddati",
              "Kechikish (kun)",
            ],
            values: (x) => [
              x.name,
              x.studentNo,
              x.classCode,
              x.payer,
              x.number,
              x.amount,
              x.dueDate,
              x.days,
            ],
          },
          expenses: {
            headers: [
              "Oluvchi",
              "Toifa",
              "Hujjat",
              "Sana",
              "Summa",
              "Muallif",
              "Holat",
            ],
            values: (x) => [
              x.recipient,
              x.category,
              x.number,
              x.date,
              x.amount,
              x.author,
              statusNames[x.status] || x.status,
            ],
          },
          tariffs: {
            headers: [
              "Xizmat",
              "Sinflar",
              "Narx",
              "Boshlanish",
              "Tugash",
              "Versiya",
              "Holat",
            ],
            values: (x) => [
              x.name,
              x.grades?.join(", "),
              x.amount,
              x.date,
              x.endMonth ? iso(x.endMonth).slice(0, 7) : "Muddatsiz",
              x.revision,
              statusNames[x.status] || x.status,
            ],
          },
        };
        const column = columns[section] || {
          headers: [
            "Nomi / o‘quvchi",
            "Hujjat",
            "Sana / oy",
            "Summa (UZS)",
            "Holat",
          ],
          values: (x: Record<string, any>) => [
            x.name ?? x.recipient,
            x.number,
            x.date ?? x.month ?? x.period,
            x.amount ?? x.planned ?? x.total ?? x.net ?? "0",
            statusNames[x.status] ?? x.status,
          ],
        };
        const headers = ["№", ...column.headers],
          rows = items.map((x, i) => [
            String(i + 1),
            ...column
              .values(x)
              .map((v) => (v === undefined || v === null ? "" : String(v))),
          ]);
        if (q.format === "PDF" && rows.length > 900)
          throw new SettingsError(
            "PDF uchun 900 qatorgacha tanlang yoki Excel eksportidan foydalaning.",
            413,
          );
        if (q.format === "PDF")
          return receiptPdf(
            [
              "MOLIYA · " + section,
              "Davr: " + q.month + " · UZS",
              ...rows.map((x) => x.join(" · ")),
            ],
            { footer: "Maktab · Moliya", maxLines: 1000, maxWrapped: 11000 },
          );
        return zipParts(
          workbookParts([
            {
              name: "Moliya",
              xml: worksheet(
                [headers, ...rows],
                headers.map((_, i) => (i === 0 ? 8 : 25)),
              ),
            },
          ]),
        );
      },
      true,
    );
  }
}
