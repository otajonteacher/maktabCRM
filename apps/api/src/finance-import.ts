import { financeAreaAllowed, hasScopedFinance, type FinanceArea } from "./finance-page-permissions";
import type { SecurityAction } from "./security-catalog";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  HttpException,
} from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { Prisma } from "@prisma/client";
import { randomUUID, createHash } from "node:crypto";
import { FinanceDesk } from "./finance-desk";
import { FinanceService } from "./finance";
import * as D from "./finance-dto";
import * as DD from "./finance-desk-dto";
import { FinanceImportQuery, FinanceImportConfirm } from "./finance-import-dto";
import {
  financeImports,
  financeKinds,
  financeVersion,
  financeSheets,
  FinanceImportKind,
} from "./finance-import-schema";
import {
  financeArithmetic,
  inputDecimal,
  ArithmeticError,
} from "./finance-import-arithmetic";
import { financeScope } from "./finance-scope";
import { AuthRequest } from "./security";
import { encrypt, decrypt, digest } from "./crypto";
import { canonical, money, textMoney, monthDate, zero } from "./finance-rules";
import { schoolToday, dateOnly } from "./student-rules";
import { parseInWorker, zipParts } from "./teacher-xlsx";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { SettingsError } from "./settings-rules";
type Tx = Prisma.TransactionClient;
type Access = Awaited<ReturnType<FinanceDesk["access"]>>;
type Options = { update: boolean };
type View = {
  row: number;
  values: string[];
  status: "NEW" | "UPDATE" | "DUPLICATE" | "ERROR";
  amount: string;
  cashDelta: string;
  message: string;
  subject: string;
  basis: unknown;
  formulas: ReturnType<typeof financeArithmetic>[];
};
type Applied = { id?: string; code?: string };
const json = (x: unknown) =>
  JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue;
function fail(s: string, status = 400): never {
  throw new SettingsError(s, status);
}
const key = (job: string, row: number, part = "row") => {
  const h = createHash("sha256")
    .update(job + ":" + row + ":" + part)
    .digest("hex");
  return (
    h.slice(0, 8) +
    "-" +
    h.slice(8, 12) +
    "-4" +
    h.slice(13, 16) +
    "-8" +
    h.slice(17, 20) +
    "-" +
    h.slice(20, 32)
  );
};
const iso = (d: Date) => d.toISOString().slice(0, 10);
const named = (x: { firstName: string; lastName: string }) =>
  x.lastName + " " + x.firstName;
const date = (s: string) => {
  const v = s.trim();
  if (!v) return schoolToday();
  const d = /^(\d{2})\.(\d{2})\.(20\d{2})$/.exec(v),
    out = d ? d[3] + "-" + d[2] + "-" + d[1] : v;
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(out) ||
    !Number.isFinite(Date.parse(out + "T00:00:00Z")) ||
    iso(new Date(out + "T00:00:00Z")) !== out
  )
    fail("Sana YYYY-MM-DD yoki DD.MM.YYYY ko‘rinishida bo‘lsin.");
  return out;
};
const month = (s: string) => {
  monthDate(s);
  return s;
};
const list = (s: string) =>
  s
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
const labelError = (e: unknown) => {
  if (e instanceof ArithmeticError) return e.message;
  if (e instanceof HttpException) {
    const x = e.getResponse();
    if (typeof x === "string") return x;
    const m = (x as { message?: unknown }).message;
    if (
      typeof m === "string" &&
      !["Not Found", "Forbidden", "Bad Request"].includes(m)
    )
      return m;
    return e.getStatus() === 403
      ? "Bu amalga ruxsat yo‘q."
      : "Ma’lumot topilmadi yoki maydonlar noto‘g‘ri.";
  }
  return "Yozuvni saqlash shartlari mos emas. Ma’lumotlar va takrorlarni tekshiring.";
};
async function checked<T extends object>(
  type: new () => T,
  data: unknown,
): Promise<T> {
  const obj = plainToInstance(type, data);
  if (
    (
      await validate(obj, {
        whitelist: true,
        forbidNonWhitelisted: true,
        forbidUnknownValues: true,
      })
    ).length
  )
    fail(
      "Majburiy maydon, qiymat yoki format noto‘g‘ri. Namuna ustunlarini tekshiring.",
    );
  return obj;
}
// A bulk operation may only use the same submodule rights as its single-record equivalent.
const importRequirements: Record<FinanceImportKind, [FinanceArea, SecurityAction][]> = {
  PAYMENTS: [["payments", "create"], ["accounts", "read"]],
  CONTRACTS: [["accounts", "create"], ["tariffs", "read"]],
  INVOICES: [["accounts", "create"], ["tariffs", "read"]],
  OPENINGS: [["accounts", "create"], ["accounts", "approve"]],
  EXPENSES: [["expenses", "create"]],
  OUTFLOW: [["expenses", "update"], ["expenses", "approve"], ["wallets", "read"]],
  RATES: [["payroll", "create"], ["payroll", "update"]],
  SALARIES: [["payroll", "create"], ["payroll", "update"]],
  PAYROLL_PAY: [["payroll", "update"], ["payroll", "approve"]],
  SERVICES: [["tariffs", "create"], ["tariffs", "approve"]],
  TARIFFS: [["tariffs", "create"]],
  DISCOUNTS: [["tariffs", "create"], ["accounts", "read"]],
  WALLETS: [["wallets", "create"], ["wallets", "approve"]],
  TRANSFERS: [["wallets", "update"]],
  BUDGETS: [["expenses", "approve"]],
  REFUNDS: [["refunds", "create"], ["payments", "read"]],
};

@Injectable()
export class FinanceImports {
  constructor(
    readonly desk: FinanceDesk,
    readonly finance: FinanceService,
  ) {}
  allowed(a: Access, r: AuthRequest) {
    if(a.write===false)return [];
    const eligible = a.mode === "CASHIER"
      ? (["PAYMENTS"] as FinanceImportKind[])
      : a.mode === "REQUESTOR"
        ? (["EXPENSES"] as FinanceImportKind[])
        : financeKinds.filter(
            (k) => (a.approve || !["SERVICES", "WALLETS", "BUDGETS"].includes(k)) && (a.payroll || !["RATES","SALARIES","PAYROLL_PAY"].includes(k)),
          );
    if (!hasScopedFinance(r)) return eligible;
    if (!financeAreaAllowed(r, "imports", "create")) return [];
    return eligible.filter((kind) => importRequirements[kind]?.every(
      ([area, action]) => financeAreaAllowed(r, area, action),
    ));
  }
  access(a: Access, r: AuthRequest, kind: FinanceImportKind) {
    if (!this.allowed(a, r).includes(kind)) throw new ForbiddenException();
  }
  preflight(r: AuthRequest, k: unknown) {
    if (typeof k !== "string" || !financeKinds.includes(k as FinanceImportKind))
      fail("Import turini tanlang.");
    return this.desk.run(r, async (_tx, a) =>
      this.access(a, r, k as FinanceImportKind),
    );
  }
  catalog(r: AuthRequest) {
    return this.desk.run(r, async (_tx, a) => ({
      items: this.allowed(a, r).map((kind) => ({
        kind,
        title: financeImports[kind].title,
        headers: financeImports[kind].headers,
      })),
      limit: 100,
    }));
  }
  async references(tx: Tx, r: AuthRequest, a: Access, kind: FinanceImportKind) {
    const rows: string[][] = [];
    const add = (type: string, code: string, name: string, extra = "") =>
      rows.push([type, code, name, extra]);
    const wallets = await tx.financeWallet.findMany({
      where: {
        schoolId: r.actor.schoolId,
        active: true,
        ...(a.mode === "CASHIER" ? { id: { in: a.walletIds } } : {}),
      },
      select: { code: true, name: true, kind: true },
      take: 101,
    });
    for (const w of wallets)
      add("Hisob", w.code, w.name, w.kind === "CASH" ? "Naqd" : "Bank");
    if (["RATES", "SALARIES", "PAYROLL_PAY"].includes(kind)) {
      const staff = await tx.staffProfile.findMany({
        where: { schoolId: r.actor.schoolId, active: true },
        select: {
          employeeNo: true,
          firstName: true,
          lastName: true,
          position: true,
        },
        take: 1001,
      });
      for (const s of staff) add("Xodim", s.employeeNo, named(s), s.position);
    }
    if (["PAYMENTS", "CONTRACTS", "OPENINGS"].includes(kind)) {
      const pupils = await tx.student.findMany({
        where: { schoolId: r.actor.schoolId },
        select: { studentNo: true, firstName: true, lastName: true },
        take: 2001,
      });
      for (const p of pupils) add("O‘quvchi", p.studentNo, named(p));
    }
    if (kind === "CONTRACTS") {
      const guardians = await tx.guardian.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          deletedAt: null,
          mergedIntoId: null,
        },
        select: { guardianNo: true, firstName: true, lastName: true },
        take: 2001,
      });
      for (const p of guardians) add("To‘lovchi", p.guardianNo, named(p));
      const years = await tx.academicYear.findMany({
        where: {
          schoolId: r.actor.schoolId,
          status: { notIn: ["CLOSED", "ARCHIVED"] },
        },
        select: { name: true },
        take: 30,
      });
      for (const y of years) add("O‘quv yili", y.name, y.name);
    }
    if (["SERVICES", "TARIFFS", "DISCOUNTS", "CONTRACTS"].includes(kind)) {
      const services = await tx.financeService.findMany({
        where: { schoolId: r.actor.schoolId, active: true },
        select: { code: true, name: true },
        take: 101,
      });
      for (const x of services) add("Xizmat", x.code, x.name);
    }
    if (["INVOICES", "DISCOUNTS"].includes(kind)) {
      const contracts = await tx.financeContract.findMany({
        where: { schoolId: r.actor.schoolId, status: "ACTIVE" },
        select: { number: true },
        take: 2001,
      });
      for (const x of contracts) add("Shartnoma", x.number, x.number);
    }
    if (kind === "OUTFLOW") {
      const expenses = await tx.financeExpense.findMany({
        where: { schoolId: r.actor.schoolId, status: "APPROVED" },
        select: { number: true, recipient: true, amount: true },
        take: 1001,
      });
      for (const x of expenses)
        add("Tasdiqlangan xarajat", x.number, x.recipient, textMoney(x.amount));
    }
    if (kind === "PAYMENTS") {
      const invoices = await tx.financeInvoice.findMany({
        where: { schoolId: r.actor.schoolId, status: "ISSUED" },
        select: { number: true, studentId: true },
        take: 1001,
      });
      const pupils = await tx.student.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: invoices.map((x) => x.studentId) },
        },
        select: { id: true, studentNo: true },
      });
      for (const x of invoices)
        add(
          "To‘lov hisobi",
          x.number,
          pupils.find((p) => p.id === x.studentId)?.studentNo || "",
        );
    }
    if (kind === "REFUNDS") {
      const payments = await tx.financeOperation.findMany({
        where: { schoolId: r.actor.schoolId, kind: "PAYMENT" },
        select: { receiptNumber: true, studentId: true },
        orderBy: { paidAt: "desc" },
        take: 1001,
      });
      const pupils = await tx.student.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: payments.map((x) => x.studentId) },
        },
        select: { id: true, studentNo: true },
      });
      for (const x of payments)
        if (x.receiptNumber)
          add(
            "Dastlabki to‘lov",
            x.receiptNumber,
            pupils.find((p) => p.id === x.studentId)?.studentNo || "",
          );
    }
    if (rows.length > 5000)
      fail("Ma’lumotnoma katta. Kodlarni tegishli ro‘yxatdan oling.", 413);
    return rows;
  }
  template(r: AuthRequest, q: FinanceImportQuery) {
    return this.desk.run(
      r,
      async (tx, a) => {
        this.access(a, r, q.kind);
        const spec = financeImports[q.kind],
          refs = await this.references(tx, r, a, q.kind);
        await this.desk.record(tx, r, "IMPORT_TEMPLATE", r.actor.schoolId, {
          kind: q.kind,
        });
        return zipParts(
          workbookParts([
            {
              name: financeSheets[0],
              xml: worksheet(
                [
                  [financeVersion(q.kind)],
                  [
                    "100 qatorgacha. Faqat Ma’lumotlar varag‘i import qilinadi. Namuna qatorlari o‘zidan import qilinmaydi.",
                  ],
                  [
                    "Kodlarni Ma’lumotnoma varag‘idan oling. Ism bilan avtomatik bog‘lanmaydi.",
                  ],
                  [
                    "Sana: YYYY-MM-DD yoki DD.MM.YYYY. Sana bo‘sh bo‘lsa tekshirilgan bugungi sana qo‘yiladi. Oy: YYYY-MM.",
                  ],
                  [
                    "Kiritilgan sana-soat va muallif serverda avtomatik yoziladi. Yopilgan davrga pul yozilmaydi.",
                  ],
                  [
                    "Summalar: 2000000 yoki 2000000,50. Faqat son ustunida + - * / va qavsli arifmetika, shu qatordagi oddiy son kataklariga murojaat ruxsat.",
                  ],
                  [
                    "Boshqa qator/varaq/fayl, SUM/IF va boshqa funksiya, makros hamda formulalar zanjiri taqiqlangan. Natija serverda hisoblanadi, yakunda 0,01 so‘mgacha yaxlitlanadi.",
                  ],
                  [
                    "Hisob raqami bo‘sh bo‘lgan kirim avansda qoladi. Hisob raqami bilan taqsimlash summasi ham kiritiladi.",
                  ],
                  [
                    "Naqd / Bank / Karta. Xarajat holati: Qoralama yoki Yuborish. Tasdiq va bajarilgan holat fayldan berilmaydi.",
                  ],
                  [
                    "Ish haqi to‘lovi: bitta tasdiqlangan oy hisobining barcha xodimlari aynan bir marta bo‘lsin; hisob, sana va to‘lov hujjati bir xil.",
                  ],
                  [
                    "KPI, yakuniy oylik, balans va qarz CRM tomonidan tekshiriladi. Hisob va asosiy haq nazorat ustunlari bo‘sh bo‘lishi mumkin.",
                  ],
                  [
                    "Mavjudlarni yangilash faqat doimiy stavka, oylik tuzatmasi va budjetda, ochiq davrda ishlaydi.",
                  ],
                  [
                    "Doimiy stavka amal boshlanish oyidan keyingi oylarga olinadi; qo‘shimcha haq/ushlanma keyingi oyga ko‘chmaydi.",
                  ],
                  [
                    "Asos / sabab: 5–300 belgi. Xizmat kodi 2–20 belgi (lotin, raqam, _ va -).",
                  ],
                  ["Barcha ustunlar: " + spec.headers.join(" | ")],
                  ...spec.headers.map((h, i) => [h + ": " + spec.sample[i]]),
                ],
                [115],
              ),
            },
            {
              name: financeSheets[1],
              xml: worksheet(
                [spec.headers],
                spec.headers.map(() => 26),
              ),
            },
            {
              name: financeSheets[2],
              xml: worksheet(
                [spec.headers, spec.sample],
                spec.headers.map(() => 26),
              ),
            },
            {
              name: financeSheets[3],
              xml: worksheet(
                [["Turi", "Kod", "Nomi", "Qo‘shimcha"], ...refs],
                [25, 26, 38, 30],
              ),
            },
          ]),
        );
      },
      true,
    );
  }
  async entity<T>(promise: Promise<T | null>, name: string) {
    const x = await promise;
    if (!x) fail(name + " kodi topilmadi yoki ruxsat berilmagan.");
    return x!;
  }
  async execute(
    tx: Tx,
    r: AuthRequest,
    a: Access,
    kind: FinanceImportKind,
    raw: string[],
    rn: number,
    job: string,
    options: Options,
    all: string[][],
    paySeen: Set<string>,
  ) {
    const normalizedNumbers = new Map<number, string>();
    const spec = financeImports[kind],
      cells = raw.map((x) => x.trim()),
      formulas: ReturnType<typeof financeArithmetic>[] = [];
    const number = (i: number, defaultValue?: string): string => {
      if (normalizedNumbers.has(i)) return normalizedNumbers.get(i)!;
      if (!cells[i] && defaultValue !== undefined) return defaultValue;
      try {
        if (cells[i]?.startsWith("=")) {
          const f = financeArithmetic(cells[i], cells, rn, spec.numbers);
          formulas.push(f);
          normalizedNumbers.set(i, f.value);
          return f.value;
        }
        const value = inputDecimal(cells[i] || "").toFixed(2);
        normalizedNumbers.set(i, value);
        return value;
      } catch (e) {
        return fail(spec.headers[i] + ": " + labelError(e));
      }
    };
    const reason = cells.at(-1) || "";
    if (reason.length < 5 || reason.length > 300)
      fail("Asos / sabab 5–300 belgi bo‘lsin.");
    const command = { key: key(job, rn), reason },
      view: View = {
        row: rn,
        values: cells,
        status: "NEW",
        amount: "0.00",
        cashDelta: "0.00",
        message: "Yangi yozuv",
        subject: "",
        basis: null,
        formulas,
      };
    let applied: Applied = {};
    const employee = (code: string) =>
      this.entity(
        tx.staffProfile.findFirst({
          where: { schoolId: r.actor.schoolId, employeeNo: code },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeNo: true,
          },
        }),
        "Xodim",
      );
    const pupil = (code: string) =>
      this.entity(
        tx.student.findFirst({
          where: { schoolId: r.actor.schoolId, studentNo: code },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            studentNo: true,
          },
        }),
        "O‘quvchi",
      );
    const wallet = async (code: string) => {
      const w = await this.entity(
        tx.financeWallet.findFirst({
          where: { schoolId: r.actor.schoolId, code, active: true },
        }),
        "Hisob",
      );
      await this.desk.wallet(tx, r, a, w.id);
      return w;
    };
    const service = (code: string) =>
      this.entity(
        tx.financeService.findFirst({
          where: { schoolId: r.actor.schoolId, code, active: true },
          select: { id: true, name: true, code: true, version: true },
        }),
        "Xizmat",
      );
    const contract = (code: string) =>
      this.entity(
        tx.financeContract.findFirst({
          where: { schoolId: r.actor.schoolId, number: code },
        }),
        "Shartnoma",
      );
    const request = async (type: string, data: Record<string, unknown>) => {
      const body = await checked(D.FinanceApprovalBody, {
          ...command,
          kind: type,
          data,
          approveNow: a.approve,
        }),
        normalized = this.finance.validatedApproval(body);
      const old = await tx.financeApproval.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          kind: type,
          status: { in: ["PENDING", "APPROVED"] },
          payload: { equals: json(normalized) },
        },
      });
      if (old) {
        view.status = "DUPLICATE";
        view.message = "Shu mazmundagi tasdiqlash so‘rovi mavjud";
        view.basis = {
          source: view.basis,
          approvalId: old.id,
          version: old.version,
        };
        return {};
      }
      const x = await this.finance.request(r, body);
      view.message = a.approve
        ? "Direktor vakolati bilan tasdiqlanadi"
        : "Tasdiqlashga yuboriladi";
      return { id: x.approval.id };
    };
    if (kind === "SERVICES") {
      const old = await tx.financeService.findFirst({
        where: { schoolId: r.actor.schoolId, code: cells[0] },
      });
      view.subject = cells[1];
      if (old) {
        if (old.name !== cells[1])
          fail(
            "Xizmat kodi boshqa nom bilan mavjud. Xizmatni alohida tahrirlang.",
          );
        view.status = "DUPLICATE";
        view.message = "Xizmat mavjud";
        view.basis = { id: old.id, version: old.version };
      } else
        applied = await this.finance.service(
          r,
          await checked(D.FinanceServiceBody, {
            ...command,
            code: cells[0],
            name: cells[1],
          }),
        );
    } else if (kind === "WALLETS") {
      const old = await tx.financeWallet.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          name: { equals: cells[0], mode: "insensitive" },
        },
      });
      if (old)
        fail(
          "Bu nomli hisob mavjud. Boshlang‘ich mablag‘ ikkinchi marta yozilmaydi.",
        );
      const w = await this.desk.createWallet(
        r,
        await checked(DD.DeskWallet, {
          ...command,
          name: cells[0],
          kind:
            cells[1] === "Naqd"
              ? "CASH"
              : cells[1] === "Bank"
                ? "BANK"
                : fail("Hisob turi Naqd yoki Bank bo‘lsin."),
          opening: number(2, "0.00"),
          date: date(cells[3]),
        }),
      );
      applied = w;
      view.amount = number(2, "0.00");
      view.subject = cells[0];
      view.message = "Hisob ochiladi; boshlang‘ich mablag‘ tushum emas";
    } else if (kind === "RATES") {
      const p = await employee(cells[0]),
        m = month(cells[1]),
        base = number(2),
        old = await tx.financeSalaryRate.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            staffId: p.id,
            month: monthDate(m),
          },
          orderBy: { revision: "desc" },
        });
      view.subject = named(p);
      view.amount = base;
      view.basis = { id: old?.id, revision: old?.revision ?? 0 };
      if (old && (!options.update || old.base.eq(base))) {
        if (!old.base.eq(base)) fail("Stavka mavjud. Yangilashni tanlang.");
        view.status = "DUPLICATE";
        view.message = "Shu oy uchun stavka mavjud";
      } else {
        if (old) view.status = "UPDATE";
        applied = await this.desk.rate(
          r,
          await checked(DD.DeskSalaryRate, {
            ...command,
            staffId: p.id,
            month: m,
            base,
            revision: old?.revision ?? 0,
          }),
        );
        view.message = "Doimiy stavka shu oydan keyingi oylarga ham olinadi";
      }
    } else if (kind === "SALARIES") {
      const p = await employee(cells[0]),
        m = month(cells[1]),
        rates = await this.desk.ratesForMonth(tx, r, m),
        rate = rates.get(p.id),
        old = await tx.financeSalary.findUnique({
          where: {
            schoolId_staffId_month: {
              schoolId: r.actor.schoolId,
              staffId: p.id,
              month: monthDate(m),
            },
          },
        }),
        base = rate
          ? textMoney(rate.base)
          : old
            ? textMoney(old.base)
            : fail("Avval xodimning doimiy stavkasini kiriting.");
      if (cells[2] && number(2) !== base)
        fail(
          "Asosiy haq amaldagi stavkaga mos emas. Stavkani alohida yangilang.",
        );
      view.subject = named(p);
      view.basis = {
        id: old?.id,
        version: old?.version ?? 0,
        rateId: rate?.id,
      };
      view.amount = textMoney(
        money(base, true).add(number(3, "0.00")).sub(number(4, "0.00")),
      );
      if (
        old &&
        (!options.update ||
          (old.base.eq(base) &&
            old.extra.eq(number(3, "0.00")) &&
            old.deduction.eq(number(4, "0.00")) &&
            (!rate || old.sourceRateId === rate.id)))
      ) {
        if (
          !old.base.eq(base) ||
          !old.extra.eq(number(3, "0.00")) ||
          !old.deduction.eq(number(4, "0.00"))
        )
          fail("Bu oy uchun oylik yozuvi mavjud. Yangilashni tanlang.");
        view.status = "DUPLICATE";
        view.message = "Oylik ma’lumoti mavjud";
      } else {
        if (old) view.status = "UPDATE";
        applied = await this.desk.salary(
          r,
          await checked(DD.DeskSalary, {
            ...command,
            staffId: p.id,
            month: m,
            base,
            extra: number(3, "0.00"),
            deduction: number(4, "0.00"),
            version: old?.version ?? 0,
          }),
        );
        if (rate) {
          const next = await tx.financeSalary.update({
            where: { id: applied.id },
            data: { sourceRateId: rate.id },
          });
          await this.desk.record(
            tx,
            r,
            "SALARY_RATE_LINKED",
            next.id,
            next,
            undefined,
            reason,
          );
        }
        view.message = "Shu oyning hisoblash ma’lumoti; haqiqiy to‘lov emas";
      }
    } else if (kind === "EXPENSES") {
      const w = await wallet(cells[3]),
        amount = number(2),
        d = date(cells[4]);
      view.subject = cells[1];
      view.amount = amount;
      view.basis = { walletId: w.id };
      if (cells[5] && !["Qoralama", "Yuborish"].includes(cells[5])) fail("Holat Qoralama yoki Yuborish bo‘lsin.");
      const documentRequired = r.actor.role === "ACCOUNTANT" && cells[5] === "Yuborish";
      applied = await this.desk.expense(
        r,
        await checked(DD.DeskExpense, {
          ...command,
          category: cells[0],
          recipient: cells[1],
          amount,
          walletId: w.id,
          date: d,
          status: !documentRequired && cells[5] === "Yuborish" ? "PENDING" : "DRAFT",
        }),
      );
      view.message = documentRequired ? "Qoralama. Yuborishdan oldin hujjat biriktiring." : "Xarajat so‘rovi; pul chiqimi hali yo‘q";
    } else if (kind === "OUTFLOW") {
      const x = await this.entity(
        tx.financeExpense.findFirst({
          where: { schoolId: r.actor.schoolId, number: cells[0] },
        }),
        "Xarajat",
      );
      view.subject = x.recipient;
      view.amount = number(1);
      view.basis = {
        id: x.id,
        version: x.version,
        status: x.status,
        walletId: x.walletId,
        balance: textMoney(await this.desk.balance(tx, r, x.walletId)),
      };
      if (!x.amount.eq(view.amount))
        fail("Summa tasdiqlangan xarajatga mos emas.");
      if (x.status === "PAID") {
        view.status = "DUPLICATE";
        view.message = "Xarajat oldin to‘langan";
      } else {
        if (x.status !== "APPROVED")
          fail("Xarajat avval direktor tomonidan tasdiqlanishi kerak.");
        await this.assertReference(tx, r, x.walletId, cells[3]);
        applied = await this.desk.decideExpense(
          r,
          x.id,
          await checked(DD.DeskDecision, {
            ...command,
            version: x.version,
            action: "PAY",
            walletId: x.walletId,
            date: date(cells[2]),
            reference: cells[3],
          }),
        );
        view.cashDelta = money(view.amount).neg().toFixed(2);
        view.message = "Tasdiqlangan xarajatning haqiqiy chiqimi";
      }
    } else if (kind === "PAYMENTS") {
      const p = await pupil(cells[0]),
        w = await wallet(cells[5]),
        amount = number(2),
        alloc = cells[7] ? number(8) : "0.00";
      if (!cells[7] && cells[8] && money(number(8), true).gt(0))
        fail("Taqsimlash uchun hisob raqamini kiriting.");
      let invoiceId: string | undefined;
      if (cells[7]) {
        const i = await this.entity(
          tx.financeInvoice.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              number: cells[7],
              studentId: p.id,
              status: "ISSUED",
            },
          }),
          "Hisob",
        );
        invoiceId = i.id;
        const st = await this.finance.invoiceState(tx, r, i.id);
        view.basis = {
          invoiceId: i.id,
          version: i.version,
          balance: textMoney(st.balance),
        };
      }
      const b = await tx.financeOperation.aggregate({
        where: { schoolId: r.actor.schoolId, studentId: p.id },
        _sum: { debtDelta: true, advanceDelta: true },
      });
      view.basis = {
        invoice: view.basis,
        pupil: p.id,
        walletId: w.id,
        cash: textMoney(await this.desk.balance(tx, r, w.id)),
        debt: textMoney(b._sum.debtDelta ?? 0),
        advance: textMoney(b._sum.advanceDelta ?? 0),
      };
      await this.assertReference(tx, r, w.id, cells[6]);
      applied = await this.desk.receive(
        r,
        await checked(DD.DeskPayment, {
          ...command,
          studentId: p.id,
          payerName: cells[1],
          amount,
          date: date(cells[3]),
          method:
            cells[4] === "Naqd"
              ? "CASH"
              : cells[4] === "Bank"
                ? "BANK"
                : cells[4] === "Karta"
                  ? "TERMINAL"
                  : fail("To‘lov usuli Naqd, Bank yoki Karta bo‘lsin."),
          walletId: w.id,
          reference: cells[6],
          note: "Excel import",
          confirmed: true,
          allocations: invoiceId ? [{ invoiceId, amount: alloc }] : [],
        }),
      );
      view.subject = named(p);
      view.amount = amount;
      view.cashDelta = amount;
      view.message =
        "Kirim: " +
        alloc +
        " so‘m hisobga, " +
        money(amount).sub(alloc).toFixed(2) +
        " so‘m avansga";
    } else if (kind === "CONTRACTS") {
      const p = await pupil(cells[0]),
        guardian = await this.entity(
          tx.guardian.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              guardianNo: cells[1],
              active: true,
            },
          }),
          "To‘lovchi",
        ),
        year = await this.entity(
          tx.academicYear.findFirst({
            where: { schoolId: r.actor.schoolId, name: cells[2] },
          }),
          "O‘quv yili",
        ),
        services = [];
      for (const code of list(cells[3]))
        services.push((await service(code)).id);
      const result = await this.finance.contract(
        r,
        await checked(D.FinanceContractBody, {
          ...command,
          studentId: p.id,
          payerId: guardian.id,
          academicYearId: year.id,
          serviceIds: services,
          billMonths: list(cells[4]),
          ...(cells[5] ? { dueDay: Number(cells[5]) } : {}),
        }),
      );
      let total = zero();
      for (const m of list(cells[4]))
        total = total.add(
          (await this.finance.pricing(tx, r, result.contract.id, m)).total,
        );
      applied = { id: result.contract.id, code: result.contract.number };
      view.subject = named(p);
      view.amount = textMoney(total);
      view.message = "Shartnoma rejasi; hisob chiqarish alohida";
      view.basis = { pupil: p.id, payer: guardian.id, year: year.id, services };
    } else if (kind === "INVOICES") {
      const c = await contract(cells[0]),
        m = month(cells[1]),
        old = await tx.financeInvoice.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            contractId: c.id,
            period: monthDate(m),
            status: { not: "CANCELLED" },
          },
        });
      view.subject = c.number;
      view.basis = {
        contract: c.id,
        version: c.version,
        invoiceId: old?.id,
        invoiceVersion: old?.version,
      };
      if (old) {
        view.status = "DUPLICATE";
        view.amount = textMoney(old.total);
        view.message = "Shu oy uchun hisob mavjud";
      } else {
        const result = await this.finance.generate(
          r,
          await checked(D.FinanceGenerateBody, {
            ...command,
            contractIds: [c.id],
            month: m,
          }),
        );
        const i = result.items[0];
        applied = { id: i.id, code: i.number };
        view.amount = i.total;
        view.message = "Hisob qoralamasi; chiqarish alohida";
      }
      if (cells[2] && number(2) !== view.amount)
        fail("Nazorat summasi shartnoma va tarif hisobiga mos emas.");
    } else if (kind === "TARIFFS") {
      const serviceRow = await service(cells[0]),
        grades: number[] = [];
      for (const x of list(cells[1] || "1-11")) {
        const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(x);
        if (!m) fail("Sinf bosqichlari 1-4;5-9;10-11 kabi yozilsin.");
        const from = Number(m![1]),
          to = Number(m![2] ?? m![1]);
        if (from < 1 || to > 11 || from > to)
          fail("Sinf bosqichi 1–11 orasida bo‘lsin.");
        for (let g = from; g <= to; g++) grades.push(g);
      }
      view.amount = number(2);
      view.subject = serviceRow.name;
      const old = await tx.financeTariff.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          serviceId: serviceRow.id,
          startMonth: monthDate(month(cells[3])),
        },
        orderBy: { revision: "desc" },
      });
      view.basis = { serviceId: serviceRow.id, revision: old?.revision ?? 0 };
      if (
        old &&
        old.amount.eq(view.amount) &&
        JSON.stringify([...old.grades].sort()) ===
          JSON.stringify([...new Set(grades)].sort()) &&
        (old.endMonth
          ? iso(new Date(old.endMonth.getTime() - 86400000)).slice(0, 7)
          : "") === cells[4]
      ) {
        view.status = "DUPLICATE";
        view.message = "Tarif mavjud";
      } else {
        const body = await checked(D.FinanceTariffBody, {
          ...command,
          serviceId: serviceRow.id,
          amount: view.amount,
          startMonth: cells[3],
          ...(cells[4] ? { endMonth: month(cells[4]) } : {}),
          grades: [...new Set(grades)],
        });
        applied = await request(
          "TARIFF",
          Object.fromEntries(
            Object.entries(body).filter(
              ([k]) => !["key", "reason"].includes(k),
            ),
          ),
        );
      }
    } else if (kind === "DISCOUNTS") {
      const c = await contract(cells[0]),
        s = await service(cells[1]);
      view.subject = c.number;
      view.amount = number(3);
      view.basis = { contract: c.id, version: c.version, serviceId: s.id };
      const data = {
        contractId: c.id,
        serviceId: s.id,
        kind:
          cells[2] === "Foiz"
            ? "PERCENT"
            : cells[2] === "Summa"
              ? "FIXED"
              : fail("Chegirma turi Foiz yoki Summa bo‘lsin."),
        value: view.amount,
        fromMonth: month(cells[4]),
        toMonth: month(cells[5]),
      };
      await checked(D.FinanceDiscountBody, { ...command, ...data });
      applied = await request("DISCOUNT", data);
    } else if (kind === "BUDGETS") {
      const m = month(cells[0]),
        amount = number(2),
        old = await tx.financeBudget.findUnique({
          where: {
            schoolId_month_category: {
              schoolId: r.actor.schoolId,
              month: monthDate(m),
              category: cells[1],
            },
          },
        });
      view.subject = cells[1];
      view.amount = amount;
      view.basis = { id: old?.id, version: old?.version ?? 0 };
      if (old && (!options.update || old.amount.eq(amount))) {
        if (!old.amount.eq(amount)) fail("Budjet mavjud. Yangilashni tanlang.");
        view.status = "DUPLICATE";
        view.message = "Budjet mavjud";
      } else {
        if (old) view.status = "UPDATE";
        applied = await this.desk.budget(
          r,
          await checked(DD.DeskBudget, {
            ...command,
            month: m,
            category: cells[1],
            amount,
            version: old?.version ?? 0,
          }),
        );
      }
    } else if (kind === "REFUNDS") {
      const p = await this.entity(
        tx.financeOperation.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            receiptNumber: cells[0],
            kind: "PAYMENT",
          },
        }),
        "To‘lov",
      );
      const state = await this.finance.fundingState(tx, r, p.id);
      view.subject = cells[0];
      view.amount = number(1);
      if (money(view.amount).gt(state.original.sub(state.returned)))
        fail("Qaytarish summasi qolgan to‘lovdan katta.");
      view.basis = {
        paymentId: p.id,
        returned: textMoney(state.returned),
        available: textMoney(state.available),
      };
      applied = await request("REFUND", {
        sourceId: p.id,
        amount: view.amount,
      });
      view.message = "Qaytarish so‘rovi; haqiqiy qaytarish alohida";
    } else if (kind === "TRANSFERS") {
      const from = await wallet(cells[0]),
        to = await wallet(cells[1]);
      view.amount = number(2);
      view.subject = from.name + " → " + to.name;
      view.basis = {
        from: from.id,
        to: to.id,
        balance: textMoney(await this.desk.balance(tx, r, from.id)),
      };
      applied = await this.desk.transfer(
        r,
        await checked(DD.DeskTransfer, {
          ...command,
          fromId: from.id,
          toId: to.id,
          amount: view.amount,
          date: date(cells[3]),
        }),
      );
      view.message = "Ichki o‘tkazma; umumiy tushum va xarajat o‘zgarmaydi";
    } else if (kind === "OPENINGS") {
      const p = await pupil(cells[0]);
      if (
        (await tx.financeOperation.count({
          where: { schoolId: r.actor.schoolId, studentId: p.id },
        })) ||
        (await tx.financeInvoice.count({
          where: { schoolId: r.actor.schoolId, studentId: p.id },
        })) ||
        (await tx.financeApproval.count({
          where: {
            schoolId: r.actor.schoolId,
            studentId: p.id,
            kind: "OPENING",
            status: "PENDING",
          },
        }))
      )
        fail(
          "Boshlang‘ich qoldiq mavjud moliyaviy tarixdan oldin bir marta kiritiladi.",
        );
      view.subject = named(p);
      view.amount = number(1, "0.00");
      view.basis = { pupil: p.id };
      applied = await request("OPENING", {
        studentId: p.id,
        debt: view.amount,
        advance: number(2, "0.00"),
        date: date(cells[3]),
      });
      view.message = a.approve
        ? "Boshlang‘ich qarz/avans; pul tushumi emas"
        : "Boshlang‘ich qoldiq tasdiqlashga yuboriladi";
    } else if (kind === "PAYROLL_PAY") {
      const p = await employee(cells[0]),
        m = month(cells[1]),
        w = await wallet(cells[3]),
        run = await this.entity(
          tx.financePayroll.findUnique({
            where: {
              schoolId_month: {
                schoolId: r.actor.schoolId,
                month: monthDate(m),
              },
            },
          }),
          "Ish haqi",
        );
      const saved = run.rows as unknown as { staffId: string; total: string }[],
        person = saved.find((x) => x.staffId === p.id);
      view.amount = number(2);
      view.subject = named(p);
      view.basis = {
        run: run.id,
        version: run.version,
        status: run.status,
        walletId: w.id,
        balance: textMoney(await this.desk.balance(tx, r, w.id)),
      };
      if (!person || person.total !== view.amount)
        fail("Summa tasdiqlangan xodim oyligiga mos emas.");
      const group = all.filter((c) => c[1]?.trim() === m);
      if (
        group.length !== saved.length ||
        new Set(group.map((c) => c[0]?.trim())).size !== saved.length
      )
        fail("Shu oy hisobining barcha xodimlari aynan bir martadan bo‘lsin.");
      const staff = await tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: saved.map((x) => x.staffId) },
        },
        select: { employeeNo: true },
      });
      if (
        staff.some((x) => !group.some((c) => c[0]?.trim() === x.employeeNo)) ||
        group.some(
          (c) =>
            c[3]?.trim() !== cells[3] ||
            date(c[4]) !== date(cells[4]) ||
            c[5]?.trim() !== cells[5],
        )
      )
        fail(
          "Oy to‘plamidagi xodimlar, hisob, sana va to‘lov hujjati mos bo‘lsin.",
        );
      if (["PAID", "CLOSED"].includes(run.status) && !paySeen.has(m)) {
        view.status = "DUPLICATE";
        view.message = "Bu oyning ish haqi oldin to‘langan";
      } else if (!paySeen.has(m)) {
        if (run.status !== "APPROVED")
          fail("Ish haqi avval direktor tomonidan tasdiqlansin.");
        await this.assertReference(tx, r, w.id, cells[5]);
        applied = await this.desk.decidePayroll(
          r,
          run.id,
          await checked(DD.DeskDecision, {
            ...command,
            version: run.version,
            action: "PAY",
            walletId: w.id,
            date: date(cells[4]),
            reference: cells[5],
          }),
        );
        paySeen.add(m);
        view.cashDelta = money(view.amount, true).neg().toFixed(2);
        view.message = "Tasdiqlangan oylik to‘plami to‘lanadi";
      } else {
        view.cashDelta = money(view.amount, true).neg().toFixed(2);
        view.message = "Shu oylik to‘plamining xodimi";
        view.basis = { run: run.id, walletId: w.id };
      }
    }
    return { view, applied };
  }
  async assertReference(
    tx: Tx,
    r: AuthRequest,
    walletId: string,
    reference: string,
  ) {
    if (!reference) return;
    const wallet = await tx.financeWallet.findFirst({
      where: { id: walletId, schoolId: r.actor.schoolId },
      select: { kind: true },
    });
    if (wallet?.kind !== "BANK") return;
    const existing =
      (await tx.financeOperation.count({
        where: {
          schoolId: r.actor.schoolId,
          walletId,
          reference,
          kind: "PAYMENT",
        },
      })) +
      (await tx.financeExpense.count({
        where: {
          schoolId: r.actor.schoolId,
          walletId,
          reference,
          status: "PAID",
        },
      })) +
      (await tx.financePayroll.count({
        where: {
          schoolId: r.actor.schoolId,
          walletId,
          reference,
          status: { in: ["PAID", "CLOSED"] },
        },
      }));
    if (existing) fail("Bu bank to‘lov operatsiyasi raqami oldin kiritilgan.");
  }
  async analyze(
    tx: Tx,
    r: AuthRequest,
    a: Access,
    kind: FinanceImportKind,
    rows: string[][],
    job: string,
    options: Options,
    dry: boolean,
  ) {
    const views: View[] = [],
      created: { row: number; id?: string; code?: string }[] = [],
      seen = new Set<string>(),
      paySeen = new Set<string>();
    await tx.$executeRawUnsafe("SAVEPOINT finance_import_batch");
    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i];
      if (!raw.some((x) => x.trim())) continue;
      await tx.$executeRawUnsafe("SAVEPOINT finance_import_row");
      try {
        if (["RATES", "SALARIES", "PAYROLL_PAY"].includes(kind)) {
          const k = raw[0].trim() + "|" + raw[1].trim();
          if (seen.has(k)) fail("Shu xodim va oy faylda takrorlangan.");
          seen.add(k);
        }
        const result = await this.execute(
          tx,
          r,
          a,
          kind,
          raw,
          i + 2,
          job,
          options,
          rows,
          paySeen,
        );
        await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
        await tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
        await tx.$executeRawUnsafe("RELEASE SAVEPOINT finance_import_row");
        views.push(result.view);
        if (result.applied.id) created.push({ row: i + 2, ...result.applied });
      } catch (e) {
        await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT finance_import_row");
        await tx.$executeRawUnsafe("RELEASE SAVEPOINT finance_import_row");
        views.push({
          row: i + 2,
          values: raw,
          status: "ERROR",
          amount: "0.00",
          cashDelta: "0.00",
          message: labelError(e),
          subject: "",
          basis: null,
          formulas: [],
        });
      }
    }
    if (dry)
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT finance_import_batch");
    await tx.$executeRawUnsafe("RELEASE SAVEPOINT finance_import_batch");
    const summary = {
      new: views.filter((x) => x.status === "NEW").length,
      updated: views.filter((x) => x.status === "UPDATE").length,
      duplicates: views.filter((x) => x.status === "DUPLICATE").length,
      errors: views.filter((x) => x.status === "ERROR").length,
      total: views.length,
      amount: textMoney(
        views
          .filter((x) => ["NEW", "UPDATE"].includes(x.status))
          .reduce((s, x) => s.add(x.amount), zero()),
      ),
      cashDelta: textMoney(
        views
          .filter((x) => x.status === "NEW")
          .reduce((s, x) => s.add(x.cashDelta), zero()),
      ),
    };
    return {
      views,
      summary,
      created,
      fingerprint: digest(
        "finance-preview:" + canonical({ kind, options, views }),
      ),
    };
  }
  async preview(
    r: AuthRequest,
    q: FinanceImportQuery,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.preflight(r, q.kind);
    if (q.update && !["RATES", "SALARIES", "BUDGETS"].includes(q.kind))
      fail("Bu import turida mavjud yozuv ustidan yangilash yo‘q.");
    if (
      !file?.buffer ||
      file.size > 5 * 1024 * 1024 ||
      !/^.+\.xlsx$/i.test(file.originalname)
    )
      fail("Faqat 5 MiBgacha bo‘lgan .xlsx faylni yuklang.");
    let rows: string[][];
    try {
      rows = await parseInWorker(
        file.buffer,
        ("finance-" + q.kind.toLowerCase()) as Parameters<
          typeof parseInWorker
        >[1],
      );
    } catch {
      fail(
        "Excel tuzilishi xavfsiz emas yoki namuna mos kelmadi. To‘g‘ri shablon, sonlar, ruxsatli formula va 100 qator chegarasini tekshiring.",
      );
    } finally {
      file.buffer.fill(0);
    }
    const count = rows!.filter((x) => x.some((y) => y.trim())).length;
    if (!count || count > 100)
      fail("Ma’lumotlar varag‘ida 1–100 ta to‘ldirilgan qator bo‘lsin.");
    const contentHash = digest(
      "finance-file:" +
        r.actor.schoolId +
        ":" +
        q.kind +
        ":" +
        canonical(rows!),
    );
    const dates: Partial<Record<FinanceImportKind, number>> = {
      WALLETS: 3,
      EXPENSES: 4,
      OUTFLOW: 2,
      PAYMENTS: 3,
      PAYROLL_PAY: 4,
      TRANSFERS: 3,
      OPENINGS: 3,
    };
    rows = rows!.map((raw) => {
      const c = raw.map((x) => x.trim());
      if (c.some(Boolean) && dates[q.kind] !== undefined && !c[dates[q.kind]!])
        c[dates[q.kind]!] = schoolToday();
      return c;
    });
    const id = randomUUID(),
      options = { update: q.update };
    return this.desk.run(
      r,
      (tx, a) =>
        financeScope.run(
          {
            tx,
            actorId: r.actor.id,
            schoolId: r.actor.schoolId,
            sessionId: r.sessionId,
          },
          async () => {
            this.access(a, r, q.kind);
            const analysis = await this.analyze(
                tx,
                r,
                a,
                q.kind,
                rows,
                id,
                options,
                true,
              ),
              same = await tx.financeImport.count({
                where: {
                  schoolId: r.actor.schoolId,
                  contentHash,
                  state: "APPLIED",
                },
              });
            const walletIds = [
              ...new Set(
                analysis.views.flatMap((x) => {
                  const b = x.basis as Record<string, unknown> | null;
                  return [b?.walletId, b?.from, b?.to].filter(
                    (s): s is string =>
                      typeof s === "string" && /^[a-f0-9-]{36}$/i.test(s),
                  );
                }),
              ),
            ];
            const stale = await tx.financeImport.findMany({
              where: {
                schoolId: r.actor.schoolId,
                actorId: r.actor.id,
                encrypted: { not: null },
                createdAt: { lt: new Date(Date.now() - 86400000) },
              },
              select: { id: true },
              take: 20,
            });
            for (const row of stale) {
              await tx.financeImport.update({
                where: { id: row.id },
                data: { encrypted: null },
              });
              await this.desk.record(tx, r, "IMPORT_PAYLOAD_EXPIRED", row.id, {
                expired: true,
              });
            }
            const createdAt = new Date(),
              expiresAt = new Date(createdAt.getTime() + 1800000);
            await tx.financeImport.create({
              data: {
                id,
                schoolId: r.actor.schoolId,
                actorId: r.actor.id,
                kind: q.kind,
                encrypted: encrypt(
                  JSON.stringify({
                    rows,
                    views: analysis.views,
                    summary: analysis.summary,
                  }),
                ),
                fingerprint: analysis.fingerprint,
                contentHash,
                options: json(options),
                walletIds,
                rowCount: count,
                expiresAt,
              },
            });
            await this.desk.record(tx, r, "IMPORT_PREVIEW", id, {
              kind: q.kind,
              rowCount: count,
              errors: analysis.summary.errors,
            });
            return {
              id,
              kind: q.kind,
              state: "PREVIEW",
              headers: financeImports[q.kind].headers,
              rows: analysis.views,
              summary: analysis.summary,
              fingerprint: analysis.fingerprint,
              duplicateFile: same > 0,
              canRepeat: ["EXPENSES", "PAYMENTS", "TRANSFERS"].includes(q.kind),
              expiresAt,
              createdAt,
            };
          },
        ),
      true,
    );
  }
  async own(tx: Tx, r: AuthRequest, a: Access, id: string) {
    const job = await tx.financeImport.findFirst({
      where: { id, schoolId: r.actor.schoolId, actorId: r.actor.id },
    });
    if (!job) throw new NotFoundException();
    this.access(a, r, job.kind as FinanceImportKind);
    if (
      a.mode === "CASHIER" &&
      job.walletIds.some((x) => !a.walletIds.includes(x))
    )
      throw new NotFoundException();
    return job;
  }
  get(r: AuthRequest, id: string) {
    return this.desk.run(r, async (tx, a) => {
      const job = await this.own(tx, r, a, id);
      if (job.state === "APPLIED")
        return { state: job.state, result: job.result };
      if (job.expiresAt <= new Date() || !job.encrypted)
        fail("Import muddati tugagan. Faylni qayta tekshiring.", 410);
      const payload = JSON.parse(decrypt(job.encrypted));
      return {
        id: job.id,
        kind: job.kind,
        state: job.state,
        headers: financeImports[job.kind as FinanceImportKind].headers,
        rows: payload.views,
        summary: payload.summary,
        fingerprint: job.fingerprint,
        expiresAt: job.expiresAt,
      };
    });
  }
  errors(r: AuthRequest, id: string) {
    return this.desk.run(
      r,
      async (tx, a) => {
        const job = await this.own(tx, r, a, id);
        if (!job.encrypted || job.expiresAt <= new Date())
          fail("Import muddati tugagan.", 410);
        const data = JSON.parse(decrypt(job.encrypted)) as { views: View[] };
        await this.desk.record(tx, r, "IMPORT_ERRORS_EXPORTED", id, {
          kind: job.kind,
        });
        return zipParts(
          workbookParts([
            {
              name: "Xatolar",
              xml: worksheet(
                [
                  [
                    "Qator",
                    "Xato",
                    ...financeImports[job.kind as FinanceImportKind].headers,
                  ],
                  ...data.views
                    .filter((x) => x.status === "ERROR")
                    .map((x) => [String(x.row), x.message, ...x.values]),
                ],
                [
                  10,
                  65,
                  ...financeImports[job.kind as FinanceImportKind].headers.map(
                    () => 25,
                  ),
                ],
              ),
            },
          ]),
        );
      },
      true,
    );
  }
  confirm(r: AuthRequest, id: string, b: FinanceImportConfirm) {
    return this.desk.run(
      r,
      (tx, a) =>
        financeScope.run(
          {
            tx,
            actorId: r.actor.id,
            schoolId: r.actor.schoolId,
            sessionId: r.sessionId,
          },
          async () => {
            const job = await this.own(tx, r, a, id);
            if (b.fingerprint !== job.fingerprint)
              fail("Import tekshiruvi mos emas.", 409);
            if (job.state === "APPLIED")
              return { state: "APPLIED", result: job.result };
            if (job.expiresAt <= new Date() || !job.encrypted)
              fail("Import muddati tugagan. Faylni qayta tekshiring.", 410);
            const payload = JSON.parse(decrypt(job.encrypted)) as {
                rows: string[][];
                views: View[];
                summary: { errors: number };
              },
              kind = job.kind as FinanceImportKind;
            if (payload.summary.errors)
              fail("Avval xatoli qatorlarni tuzating.");
            const same = await tx.financeImport.count({
              where: {
                schoolId: r.actor.schoolId,
                contentHash: job.contentHash,
                state: "APPLIED",
              },
            });
            if (
              same &&
              [
                "EXPENSES",
                "PAYMENTS",
                "TRANSFERS",
                "OUTFLOW",
                "PAYROLL_PAY",
                "REFUNDS",
                "OPENINGS",
                "WALLETS",
              ].includes(kind) &&
              (!["EXPENSES", "PAYMENTS", "TRANSFERS"].includes(kind) ||
                !b.repeatNew)
            )
              fail(
                "Bu fayl oldin import qilingan. Yangi operatsiya bo‘lsa tegishli tanlovni belgilang yoki tarixni tekshiring.",
                409,
              );
            const result = await this.analyze(
              tx,
              r,
              a,
              kind,
              payload.rows,
              id,
              job.options as Options,
              false,
            );
            if (result.summary.errors || result.fingerprint !== job.fingerprint)
              fail(
                "Ma’lumot, qoldiq yoki vakolat o‘zgargan. Faylni qayta tekshiring.",
                409,
              );
            const receipt = {
              ...result.summary,
              created: result.created,
              registeredAt: new Date().toISOString(),
            };
            await tx.financeImport.update({
              where: { id },
              data: {
                state: "APPLIED",
                result: json(receipt),
                appliedAt: new Date(),
              },
            });
            await this.desk.record(
              tx,
              r,
              "IMPORT_APPLIED",
              id,
              {
                kind,
                summary: result.summary,
                created: result.created,
                formulas: result.views
                  .filter((x) => x.formulas.length)
                  .map((x) => ({ row: x.row, formulas: x.formulas })),
                repeatNew: b.repeatNew,
              },
              undefined,
              b.reason,
            );
            return { state: "APPLIED", result: receipt };
          },
        ),
      true,
    );
  }
}
