import { Prisma } from "@prisma/client";
import type { ReportsService } from "./reports";
import type {
  StudioBuild,
  StudioPanel,
  StudioRow,
} from "./report-studio-types";
import {
  cap,
  chart,
  cols,
  filtered,
  grouped,
  ids,
  iso,
  maskPhone,
  metric,
  money,
  moneyItems,
  months,
  monthName,
  palette,
  sumMoney,
  table,
} from "./report-studio-utils";
import { ReportError } from "./reports";

const methodName = (s: string) =>
  (
    ({
      CASH: "Naqd",
      BANK: "O‘tkazma",
      TERMINAL: "Plastik / bank",
      CARD: "Plastik / bank",
    }) as Record<string, string>
  )[s] ?? "Usuli belgilanmagan";
const staffName = (s: string) =>
  (
    ({
      TEACHER: "O‘qituvchi",
      OIBDO: "O‘IBDO‘",
      MMIBDO: "MMIBDO‘",
      ACCOUNTANT: "Buxgalter",
      CASHIER: "Kassir",
      OTHER: "Boshqa",
    }) as Record<string, string>
  )[s] ?? s;
export async function financeReport(core: ReportsService, b: StudioBuild) {
  const { tx, r, q, a, c } = b,
    sid = r.actor.schoolId,
    tab = q.tab ?? "income";
  if (q.classId && ["expenses", "payroll", "balance"].includes(tab))
    throw new ReportError("Bu tabda sinf filtri qo‘llanmaydi.", 400);
  if (q.walletId && ["debt", "payroll"].includes(tab))
    throw new ReportError("Bu tabda kassa filtri qo‘llanmaydi.", 400);
  const eligible = !q.classId
    ? Prisma.sql`SELECT id AS "studentId" FROM "Student" WHERE "schoolId"=${sid} ${q.studentId ? Prisma.sql`AND id=${q.studentId}::uuid` : Prisma.empty}`
    : Prisma.sql`SELECT DISTINCT e."studentId" FROM "ClassEnrollment" e JOIN "SchoolClass" cl ON cl.id=e."classId" AND cl."schoolId"=e."schoolId" WHERE e."schoolId"=${sid} AND cl."academicYearId"=${c.year.id}::uuid AND e."startDate"<=${c.to}::date AND e."endDate">${c.from}::date AND e."startDate"<e."endDate" AND e."classId"=${q.classId}::uuid ${q.studentId ? Prisma.sql`AND e."studentId"=${q.studentId}::uuid` : Prisma.empty}`;
  const walletFilter = (alias: string) => {
    const x = Prisma.raw(alias);
    return Prisma.sql`${q.walletId ? Prisma.sql`AND ${x}."walletId"=${q.walletId}::uuid` : Prisma.empty}${a.mode === "CASHIER" ? Prisma.sql`AND ${x}."walletId" IN (${ids(a.walletIds)})` : Prisma.empty}`;
  };
  const ops = await tx.$queryRaw<StudioRow[]>(
    Prisma.sql`WITH eligible AS(${eligible}) SELECT o.id,o."studentId",o."paidAt"::text AS date,o.method,o."walletId",COALESCE(w.name,'Hisob biriktirilmagan') AS wallet,o."cashDelta"::text AS amount,o.kind,COALESCE((SELECT cl.code FROM "ClassEnrollment" e JOIN "SchoolClass" cl ON cl.id=e."classId" AND cl."schoolId"=e."schoolId" WHERE e."schoolId"=${sid} AND e."studentId"=o."studentId" AND cl."academicYearId"=${c.year.id}::uuid AND e."startDate"<=o."paidAt" AND e."endDate">o."paidAt" ORDER BY e."startDate" DESC,e.id LIMIT 1),'—') AS "classCode",concat_ws(' ',s."lastName",s."firstName") AS name,o."receiptNumber" AS receipt FROM "FinanceOperation" o JOIN "Student" s ON s.id=o."studentId" AND s."schoolId"=o."schoolId" LEFT JOIN "FinanceWallet" w ON w.id=o."walletId" AND w."schoolId"=o."schoolId" WHERE o."schoolId"=${sid} AND o."studentId" IN(SELECT "studentId" FROM eligible) AND o."paidAt" BETWEEN ${c.from}::date AND ${c.to}::date AND o."cashDelta"<>0 ${walletFilter("o")} ORDER BY o."paidAt",o.id LIMIT 10001`,
  );
  cap(ops);
  for (const op of ops) {
    op.amount = money(op.amount);
    op.methodLabel = methodName(String(op.method));
  }
  const income = sumMoney(ops, "amount"),
    monthly = months(c.from, c.to).filter((m) => m <= c.asOf);
  const byMoney = (rows: StudioRow[], key: string) =>
    [...grouped(rows, key)].map(([name, rs]) => ({
      name,
      amount: sumMoney(rs, "amount"),
    }));
  let metrics = [
      metric("income", "Shu davr sof tushumi", income, "money", "green"),
    ],
    panels: StudioPanel[] = [];
  if (tab === "income") {
    const methods = [
        "Naqd",
        "Plastik / bank",
        "O‘tkazma",
        ...(ops.some((o) => o.methodLabel === "Usuli belgilanmagan")
          ? ["Usuli belgilanmagan"]
          : []),
      ].map((name) => ({
        name,
        amount: sumMoney(
          ops.filter((o) => o.methodLabel === name),
          "amount",
        ),
      })),
      wallets = byMoney(ops, "wallet"),
      classes = byMoney(ops, "classCode");
    const ratio = (v: string) =>
      new Prisma.Decimal(income).isZero()
        ? null
        : new Prisma.Decimal(v)
            .div(income)
            .mul(100)
            .toDecimalPlaces(1)
            .toNumber();
    metrics = [
      metrics[0],
      ...methods.map((m, i) =>
        metric(
          "method-" + i,
          m.name,
          ratio(m.amount),
          "percent",
          i === 0 ? "blue" : undefined,
          m.amount + " so‘m",
        ),
      ),
    ];
    panels = [
      chart(
        "monthly",
        "Oylik tushum",
        "line",
        moneyItems(
          monthly.map((m) => ({
            name: monthName(m),
            amount: sumMoney(
              ops.filter((o) => String(o.date).startsWith(m.slice(0, 7))),
              "amount",
            ),
          })),
        ),
        "main",
        { unit: "money" },
      ),
      chart(
        "methods",
        "To‘lov turlari",
        methods.some((m) => new Prisma.Decimal(m.amount).lt(0))
          ? "bars"
          : "donut",
        moneyItems(methods),
        "side",
        { unit: "money" },
      ),
      chart(
        "wallets",
        "Kassalar bo‘yicha",
        "bars",
        moneyItems(wallets),
        "side",
        { unit: "money" },
      ),
      table(
        "classes",
        "Sinflar bo‘yicha tushum",
        cols([
          ["classCode", "Sinf"],
          ["amount", "Tushum", "money"],
          ["share", "Ulushi", "progress"],
        ]),
        classes.map((cl) => ({
          classCode: cl.name,
          amount: cl.amount,
          share: ratio(cl.amount),
        })),
        "main",
      ),
      table(
        "operations",
        "Tushumlar tafsiloti",
        cols([
          ["date", "Sana", "date"],
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["wallet", "Kassa"],
          ["methodLabel", "To‘lov turi"],
          ["amount", "Summa", "money"],
          ["receipt", "Kvitansiya"],
        ]),
        filtered(ops, q.search),
        "full",
      ),
    ];
  } else if (tab === "debt" || tab === "accrual" || tab === "discounts") {
    const invoices = await tx.$queryRaw<
      StudioRow[]
    >(Prisma.sql`WITH eligible AS(${eligible}) SELECT i.id,i."studentId",i.number,i.period::text AS month,i."dueDate"::text AS due,concat_ws(' ',s."lastName",s."firstName") AS name,s."studentNo",COALESCE((SELECT cl.code FROM "ClassEnrollment" e JOIN "SchoolClass" cl ON cl.id=e."classId" AND cl."schoolId"=e."schoolId" WHERE e."schoolId"=${sid} AND e."studentId"=i."studentId" AND cl."academicYearId"=${c.year.id}::uuid AND e."startDate"<=${c.asOf}::date AND e."endDate">${c.asOf}::date ORDER BY e."startDate" DESC,e.id LIMIT 1),'—') AS "classCode",(i.total+COALESCE(ad.delta,0))::text AS issued,COALESCE(al.paid,0)::text AS paid,GREATEST(0,i.total+COALESCE(ad.delta,0)-COALESCE(al.paid,0))::text AS debt,(${c.asOf}::date-i."dueDate")::int AS days
   FROM "FinanceInvoice" i JOIN "Student" s ON s.id=i."studentId" AND s."schoolId"=i."schoolId"
   LEFT JOIN LATERAL(SELECT sum(o."invoiceDelta") AS delta FROM "FinanceOperation" o WHERE o."schoolId"=${sid} AND o."invoiceId"=i.id AND o.kind IN('ADJUSTMENT','CANCEL_INVOICE') AND o."paidAt"<=${c.asOf}::date) ad ON true
   LEFT JOIN LATERAL(SELECT sum(al.amount) AS paid FROM "FinanceAllocation" al JOIN "FinanceOperation" o ON o.id=al."operationId" AND o."schoolId"=al."schoolId" WHERE al."schoolId"=${sid} AND al."invoiceId"=i.id AND o."paidAt"<=${c.asOf}::date ${walletFilter("o")}) al ON true
   WHERE i."schoolId"=${sid} AND i."studentId" IN(SELECT "studentId" FROM eligible) ${tab === "discounts" && q.walletId ? Prisma.sql`AND EXISTS(SELECT 1 FROM "FinanceAllocation" fa JOIN "FinanceOperation" fo ON fo.id=fa."operationId" AND fo."schoolId"=fa."schoolId" WHERE fa."schoolId"=${sid} AND fa."invoiceId"=i.id AND fo."walletId"=${q.walletId}::uuid AND fo."paidAt"<=${c.asOf}::date)` : Prisma.empty} AND EXISTS(SELECT 1 FROM "FinanceOperation" o WHERE o."schoolId"=${sid} AND o."invoiceId"=i.id AND o.kind IN('INVOICE','OPENING') AND o."paidAt"<=${c.asOf}::date) ${tab === "debt" ? Prisma.empty : Prisma.sql`AND i.kind='MONTHLY' AND i.period BETWEEN date_trunc('month',${c.from}::date) AND date_trunc('month',${c.to}::date)`} ORDER BY i.period,i.number,i.id LIMIT 10001`);
    cap(invoices);
    for (const row of invoices)
      for (const k of ["issued", "paid", "debt"]) row[k] = money(row[k]);
    if (tab === "debt") {
      const owing = invoices.filter((i) =>
          new Prisma.Decimal(String(i.debt)).gt(0),
        ),
        pupilRows: StudioRow[] = [...grouped(owing, "studentId")].map(
          ([id, rs]) => ({
            id,
            name: rs[0].name,
            studentNo: rs[0].studentNo,
            classCode: rs[0].classCode,
            debt: sumMoney(rs, "debt"),
            days: Math.max(0, ...rs.map((row) => Number(row.days))),
            phone: "—",
            guardianName: "—",
            message: "Yuborilmagan",
          }),
        );
      const links = await tx.studentGuardian.findMany({
        where: {
          schoolId: sid,
          studentId: { in: pupilRows.map((p) => String(p.id)) },
          financialAccess: true,
          validFrom: { lte: new Date() },
          OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
          guardian: { active: true, deletedAt: null, mergedIntoId: null },
        },
        select: {
          studentId: true,
          primaryContact: true,
          guardian: {
            select: {
              id: true,
              lastName: true,
              firstName: true,
              phone: true,
              secondaryPhone: true,
            },
          },
        },
        orderBy: { primaryContact: "desc" },
        take: 20001,
      });
      cap(links, 20000);
      const recipients = await tx.communicationRecipient.findMany({
        where: {
          schoolId: sid,
          profileKind: "GUARDIAN",
          studentIds: { hasSome: pupilRows.map((p) => String(p.id)) },
        },
        select: {
          studentIds: true,
          userId: true,
          smsState: true,
          communicationId: true,
        },
        take: 10001,
      });
      cap(recipients);
      const communications = await tx.communication.findMany({
        where: {
          schoolId: sid,
          id: { in: recipients.map((x) => x.communicationId) },
          status: "PUBLISHED",
          audience: { path: ["purpose"], equals: "FINANCE" },
        },
        select: { id: true },
        take: 10001,
      });
      cap(communications);
      for (const p of pupilRows) {
        const g = links.find((l) => l.studentId === p.id)?.guardian;
        if (g) {
          p.guardianName = [g.lastName, g.firstName].join(" ");
          p.phone =
            b.masked === false
              ? g.phone || g.secondaryPhone || "—"
              : maskPhone(g.phone || g.secondaryPhone);
        }
        if (
          recipients.some(
            (rec) =>
              rec.studentIds.includes(String(p.id)) &&
              communications.some((cm) => cm.id === rec.communicationId) &&
              (["ACCEPTED", "DELIVERED"].includes(rec.smsState ?? "") ||
                rec.userId),
          )
        )
          p.message = "Yuborildi";
      }
      const debt = sumMoney(pupilRows, "debt"),
        older = pupilRows.filter((p) => Number(p.days) > 60);
      metrics = [
        metric("debt", "Jami qarz", debt, "money", "red"),
        metric("debtors", "Qarzdorlar", pupilRows.length),
        metric("older60", "60+ kun", older.length, "number", "red"),
        metric(
          "average",
          "O‘rtacha qarz",
          pupilRows.length
            ? new Prisma.Decimal(debt).div(pupilRows.length).toFixed(2)
            : "0.00",
          "money",
        ),
      ];
      const ages = [
        { name: "Muddati kelmagan", match: (d: number) => d <= 0 },
        { name: "1–30 kun", match: (d: number) => d >= 1 && d <= 30 },
        { name: "31–60 kun", match: (d: number) => d >= 31 && d <= 60 },
        { name: "60+ kun", match: (d: number) => d > 60 },
      ].map((age) => ({
        name: age.name,
        amount: sumMoney(
          owing.filter((i) => age.match(Number(i.days))),
          "debt",
        ),
      }));
      panels = [
        chart(
          "ages",
          "Qarz muddati bo‘yicha",
          "columns",
          moneyItems(ages),
          "side",
          { unit: "money" },
        ),
        table(
          "debtors",
          "Qarzdorlar",
          cols([
            ["name", "O‘quvchi"],
            ["classCode", "Sinf"],
            ["guardianName", "Ota-ona"],
            ["phone", "Telefon"],
            ["debt", "Qarz", "money"],
            ["days", "Kun", "number"],
            ["message", "Xabar", "badge"],
          ]),
          filtered(pupilRows, q.search),
        ),
        table(
          "debt-invoices",
          "Qarzning hisoblar bo‘yicha tafsiloti",
          cols([
            ["number", "Hisob"],
            ["name", "O‘quvchi"],
            ["month", "Oy", "date"],
            ["due", "To‘lov muddati", "date"],
            ["issued", "Hisoblangan", "money"],
            ["paid", "Taqsimlangan", "money"],
            ["debt", "Qoldiq", "money"],
          ]),
          filtered(owing, q.search),
          "full",
        ),
      ];
    } else if (tab === "accrual") {
      const issued = sumMoney(invoices, "issued"),
        paid = sumMoney(invoices, "paid"),
        remaining = new Prisma.Decimal(issued).sub(paid).toFixed(2),
        rate = new Prisma.Decimal(issued).gt(0)
          ? new Prisma.Decimal(paid)
              .div(issued)
              .mul(100)
              .toDecimalPlaces(1)
              .toNumber()
          : null;
      metrics = [
        metric("issued", "Hisoblangan", issued, "money"),
        metric("paid", "Hisoblarga to‘langan", paid, "money", "green"),
        metric("remaining", "Qoldiq", remaining, "money", "amber"),
        metric("collection", "Yig‘ilish darajasi", rate, "percent", "green"),
      ];
      const max = Prisma.Decimal.max(
        1,
        ...invoices
          .flatMap((i) => [String(i.issued), String(i.paid)])
          .map((x) => new Prisma.Decimal(x)),
      );
      const monthlyRows = monthly.map((month) => {
        const rs = invoices.filter((i) =>
          String(i.month).startsWith(month.slice(0, 7)),
        );
        return {
          month: monthName(month),
          issued: sumMoney(rs, "issued"),
          paid: sumMoney(rs, "paid"),
        };
      });
      const classRows = [...grouped(invoices, "classCode")].map(
        ([classCode, rs]) => {
          const total = sumMoney(rs, "issued"),
            allocated = sumMoney(rs, "paid");
          return {
            classCode,
            issued: total,
            paid: allocated,
            remaining: new Prisma.Decimal(total).sub(allocated).toFixed(2),
            rate: new Prisma.Decimal(total).gt(0)
              ? new Prisma.Decimal(allocated)
                  .div(total)
                  .mul(100)
                  .toDecimalPlaces(1)
                  .toNumber()
              : null,
          };
        },
      );
      const scale = Prisma.Decimal.max(
        1,
        ...monthlyRows.flatMap((i) => [
          new Prisma.Decimal(i.issued),
          new Prisma.Decimal(i.paid),
        ]),
      );
      panels = [
        chart(
          "months",
          "Oylar bo‘yicha",
          "columns",
          monthlyRows.map((m) => ({
            name: m.month,
            value: null,
            values: {
              issued: new Prisma.Decimal(m.issued)
                .div(scale)
                .mul(100)
                .toNumber(),
              paid: new Prisma.Decimal(m.paid).div(scale).mul(100).toNumber(),
            },
            display: JSON.stringify({ issued: m.issued, paid: m.paid }),
          })),
          "half",
          {
            unit: "money",
            series: [
              { key: "issued", label: "Hisoblangan", color: "#b8c3d6" },
              { key: "paid", label: "Hisoblarga to‘langan", color: "#126542" },
            ],
          },
        ),
        table(
          "classes",
          "Sinflar bo‘yicha yig‘ilish",
          cols([
            ["classCode", "Sinf"],
            ["remaining", "Qoldiq", "money"],
            ["rate", "To‘langan", "progress"],
          ]),
          classRows,
          "half",
        ),
        table(
          "accrual",
          "Hisoblangan va to‘langan tafsiloti",
          cols([
            ["name", "O‘quvchi"],
            ["classCode", "Sinf"],
            ["number", "Hisob"],
            ["month", "Oy", "date"],
            ["issued", "Hisoblangan", "money"],
            ["paid", "Hisoblarga to‘langan", "money"],
            ["debt", "Qoldiq", "money"],
          ]),
          filtered(invoices, q.search),
          "full",
        ),
      ];
    } else {
      const lines = await tx.$queryRaw<StudioRow[]>(
        Prisma.sql`SELECT i."studentId",i.number,COALESCE(CASE WHEN d.version::text=line->>'discountVersion' THEN CASE WHEN d.kind='PERCENT' THEN d.value::text||'% chegirma' ELSE 'Summali chegirma' END END,'Hisobdagi chegirma') AS name,(line->>'discount')::numeric::text AS amount,(line->>'base')::numeric::text AS base FROM "FinanceInvoice" i CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i.lines)='array' THEN i.lines ELSE '[]'::jsonb END) line LEFT JOIN "FinanceDiscount" d ON d.id::text=line->>'discountId' AND d."schoolId"=i."schoolId" WHERE i."schoolId"=${sid} AND i.id IN (${ids(invoices.filter((i) => new Prisma.Decimal(String(i.issued)).gt(0)).map((i) => String(i.id)))}) AND line->>'discount' ~ '^[0-9]+([.][0-9]+)?$' AND line->>'base' ~ '^[0-9]+([.][0-9]+)?$' AND (line->>'discount')::numeric>0 ORDER BY i.number LIMIT 10001`,
      );
      cap(lines);
      const discount = sumMoney(lines, "amount"),
        base = sumMoney(lines, "base"),
        students = new Set(lines.map((l) => l.studentId)).size,
        rows = [...grouped(lines, "name")].map(([name, ls]) => ({
          name,
          students: new Set(ls.map((l) => l.studentId)).size,
          amount: sumMoney(ls, "amount"),
          share: new Prisma.Decimal(discount).gt(0)
            ? new Prisma.Decimal(sumMoney(ls, "amount"))
                .div(discount)
                .mul(100)
                .toDecimalPlaces(1)
                .toNumber()
            : null,
        }));
      metrics = [
        metric("discount", "Chegirma jami", discount, "money"),
        metric("students", "Chegirmali o‘quvchi", students),
        metric(
          "rate",
          "Amaldagi chegirma ulushi",
          new Prisma.Decimal(base).gt(0)
            ? new Prisma.Decimal(discount)
                .div(base)
                .mul(100)
                .toDecimalPlaces(1)
                .toNumber()
            : null,
          "percent",
        ),
        metric(
          "impact",
          "Hisoblangan summaga ta’siri",
          new Prisma.Decimal(sumMoney(invoices, "issued")).add(discount).gt(0)
            ? new Prisma.Decimal(discount)
                .div(
                  new Prisma.Decimal(sumMoney(invoices, "issued")).add(
                    discount,
                  ),
                )
                .mul(100)
                .toDecimalPlaces(1)
                .toNumber()
            : null,
          "percent",
          "amber",
        ),
      ];
      panels = [
        chart(
          "discounts",
          "Chegirma turlari",
          "donut",
          moneyItems(
            rows.map((row) => ({ name: String(row.name), amount: row.amount })),
          ),
          "side",
          { unit: "money" },
        ),
        table(
          "discounts",
          "Tariflar va chegirmalar",
          cols([
            ["name", "Chegirma turi"],
            ["students", "O‘quvchi", "number"],
            ["amount", "Summa", "money"],
            ["share", "Ulushi", "progress"],
          ]),
          rows,
        ),
        table(
          "discount-lines",
          "Hisobdagi chegirmalar",
          cols([
            ["number", "Hisob"],
            ["name", "Chegirma turi"],
            ["base", "Asos summa", "money"],
            ["amount", "Chegirma", "money"],
          ]),
          lines,
          "full",
        ),
      ];
    }
  } else {
    const cash = await tx.$queryRaw<StudioRow[]>(
      Prisma.sql`SELECT e.id,e.date::text AS date,e."walletId",w.name AS wallet,e.kind,e."sourceId",(-e.amount)::text AS amount,COALESCE(ex.category,CASE WHEN e.kind='PAYROLL' THEN 'Ish haqi' ELSE e.kind END) AS category,COALESCE(u.name,'—') AS approver FROM "FinanceCashEntry" e JOIN "FinanceWallet" w ON w.id=e."walletId" AND w."schoolId"=e."schoolId" LEFT JOIN "FinanceExpense" ex ON ex.id=e."sourceId" AND ex."schoolId"=e."schoolId" AND e.kind='EXPENSE' LEFT JOIN "FinancePayroll" pr ON pr.id=e."sourceId" AND pr."schoolId"=e."schoolId" AND e.kind='PAYROLL' LEFT JOIN "User" u ON u.id=COALESCE(ex."decidedById",pr."decidedById") AND u."schoolId"=e."schoolId" WHERE e."schoolId"=${sid} AND e.kind IN('EXPENSE','PAYROLL') AND e.date BETWEEN ${c.from}::date AND ${c.to}::date ${walletFilter("e")} ORDER BY e.date,e.id LIMIT 10001`,
    );
    cap(cash);
    const expense = sumMoney(cash, "amount");
    if (tab === "payroll") {
      const payrolls = await tx.financePayroll.findMany({
        where: {
          schoolId: sid,
          status: { in: ["APPROVED", "PAID", "CLOSED"] },
          month: { gte: dateOnlyMonth(c.from), lte: dateOnlyMonth(c.to) },
        },
        select: {
          id: true,
          month: true,
          rows: true,
          status: true,
          total: true,
        },
        orderBy: { month: "asc" },
        take: 101,
      });
      cap(payrolls, 100);
      const payrollRows: StudioRow[] = [];
      const staff = await tx.staffProfile.findMany({
        where: { schoolId: sid },
        select: { id: true, staffType: true, kind: true },
        take: 5001,
      });
      cap(staff, 5000);
      for (const p of payrolls) {
        const rows = Array.isArray(p.rows)
          ? (p.rows as unknown as {
              staffId: string;
              name: string;
              employeeNo: string;
              total: string;
              staffType?: string;
            }[])
          : [];
        cap(rows, 5000);
        for (const row of rows) {
          const profile = staff.find((s) => s.id === row.staffId),
            type =
              row.staffType ??
              (profile?.kind === "TEACHER"
                ? "TEACHER"
                : (profile?.staffType ?? "OTHER"));
          if (q.staffType && q.staffType !== type) continue;
          payrollRows.push({
            id: row.staffId,
            name: row.name,
            employeeNo: row.employeeNo,
            month: iso(p.month),
            type: staffName(type),
            typeCode: type,
            amount: money(row.total),
            status: p.status === "APPROVED" ? "Tasdiqlangan" : "To‘langan",
          });
        }
      }
      cap(payrollRows);
      const fund = sumMoney(payrollRows, "amount"),
        count = new Set(payrollRows.map((p) => p.id)).size,
        types = [...grouped(payrollRows, "type")].map(([type, rs]) => ({
          type,
          employees: new Set(rs.map((p) => p.id)).size,
          amount: sumMoney(rs, "amount"),
          average: rs.length
            ? new Prisma.Decimal(sumMoney(rs, "amount"))
                .div(rs.length)
                .toFixed(2)
            : "0.00",
          share: new Prisma.Decimal(fund).gt(0)
            ? new Prisma.Decimal(sumMoney(rs, "amount"))
                .div(fund)
                .mul(100)
                .toDecimalPlaces(1)
                .toNumber()
            : null,
        }));
      metrics = [
        metric("fund", "Oylik fond", fund, "money"),
        metric("employees", "Xodimlar", count),
        metric(
          "average",
          "O‘rtacha oylik",
          payrollRows.length
            ? new Prisma.Decimal(fund).div(payrollRows.length).toFixed(2)
            : null,
          "money",
        ),
        metric(
          "teacher-share",
          "O‘qituvchilar ulushi",
          types.find((t) => t.type === "O‘qituvchi")?.share ?? null,
          "percent",
        ),
      ];
      panels = [
        chart(
          "types",
          "Xodim turi bo‘yicha fond",
          "bars",
          moneyItems(types.map((t) => ({ name: t.type, amount: t.amount }))),
          "side",
          { unit: "money" },
        ),
        chart(
          "monthly",
          "Oylik fond dinamikasi",
          "line",
          moneyItems(
            monthly.map((m) => ({
              name: monthName(m),
              amount: sumMoney(
                payrollRows.filter((p) =>
                  String(p.month).startsWith(m.slice(0, 7)),
                ),
                "amount",
              ),
            })),
          ),
          "main",
          { unit: "money" },
        ),
        table(
          "payroll-types",
          "Xodim turi bo‘yicha",
          cols([
            ["type", "Turi"],
            ["employees", "Xodim", "number"],
            ["amount", "Fond", "money"],
            ["average", "O‘rtacha", "money"],
            ["share", "Ulushi", "progress"],
          ]),
          types,
          "full",
        ),
        table(
          "payroll",
          "Ish haqi tafsiloti",
          cols([
            ["name", "Xodim"],
            ["employeeNo", "Ichki raqam"],
            ["month", "Oy", "date"],
            ["type", "Turi"],
            ["amount", "Oylik", "money"],
            ["status", "Holat", "badge"],
          ]),
          filtered(payrollRows, q.search),
          "full",
        ),
      ];
    } else if (tab === "expenses") {
      const categories = byMoney(cash, "category"),
        pending = await tx.financeExpense.findMany({
          where: {
            schoolId: sid,
            status: "PENDING",
            date: { gte: new Date(c.from), lte: new Date(c.to) },
            ...(q.walletId ? { walletId: q.walletId } : {}),
          },
          select: {
            id: true,
            date: true,
            category: true,
            amount: true,
            walletId: true,
          },
          take: 10001,
        }),
        largest = [...categories].sort((x, y) =>
          new Prisma.Decimal(y.amount).cmp(x.amount),
        )[0];
      cap(pending);
      metrics = [
        metric("expense", "Jami chiqim", expense, "money", "red"),
        metric("largest", "Eng katta toifa", largest?.name ?? null),
        metric(
          "pending",
          "Tasdiq kutilmoqda",
          pending.length,
          "number",
          "amber",
        ),
        metric(
          "average",
          "O‘rtacha oylik",
          monthly.length
            ? new Prisma.Decimal(expense).div(monthly.length).toFixed(2)
            : null,
          "money",
        ),
      ];
      panels = [
        chart(
          "categories",
          "Toifalar bo‘yicha",
          "bars",
          moneyItems(categories),
          "half",
          { unit: "money" },
        ),
        chart(
          "monthly",
          "Oylik chiqim",
          "line",
          moneyItems(
            monthly.map((m) => ({
              name: monthName(m),
              amount: sumMoney(
                cash.filter((row) =>
                  String(row.date).startsWith(m.slice(0, 7)),
                ),
                "amount",
              ),
            })),
          ),
          "half",
          { unit: "money" },
        ),
        table(
          "expenses",
          "So‘nggi chiqimlar",
          cols([
            ["date", "Sana", "date"],
            ["category", "Toifa"],
            ["wallet", "Kassa"],
            ["amount", "Summa", "money"],
            ["approver", "Tasdiqlagan"],
          ]),
          filtered([...cash].reverse(), q.search),
          "full",
        ),
        table(
          "pending-expenses",
          "Tasdiq kutilayotgan chiqimlar",
          cols([
            ["date", "Sana", "date"],
            ["category", "Toifa"],
            ["amount", "Summa", "money"],
          ]),
          pending.map((p) => ({
            id: p.id,
            date: iso(p.date),
            category: p.category,
            amount: p.amount.toFixed(2),
          })),
          "full",
        ),
      ];
    } else {
      const balances = await tx.$queryRaw<StudioRow[]>(
        Prisma.sql`SELECT w.id,w.name,w.opening::text AS opening,(COALESCE((SELECT sum(o."cashDelta") FROM "FinanceOperation" o WHERE o."schoolId"=${sid} AND o."walletId"=w.id AND o."paidAt"<=${c.asOf}::date),0)+COALESCE((SELECT sum(e.amount) FROM "FinanceCashEntry" e WHERE e."schoolId"=${sid} AND e."walletId"=w.id AND e.date<=${c.asOf}::date),0)+w.opening)::text AS balance FROM "FinanceWallet" w WHERE w."schoolId"=${sid} AND w."openingDate"<=${c.asOf}::date ${q.walletId ? Prisma.sql`AND w.id=${q.walletId}::uuid` : Prisma.empty} ORDER BY w.name,w.id LIMIT 1001`,
      );
      cap(balances, 1000);
      for (const w of balances) {
        w.income = sumMoney(
          ops.filter((o) => o.walletId === w.id),
          "amount",
        );
        w.expense = sumMoney(
          cash.filter((e) => e.walletId === w.id),
          "amount",
        );
        w.balance = money(w.balance);
      }
      const result = new Prisma.Decimal(income).sub(expense).toFixed(2),
        balance = sumMoney(balances, "balance"),
        monthlyRows = monthly.map((m) => {
          const incoming = sumMoney(
              ops.filter((o) => String(o.date).startsWith(m.slice(0, 7))),
              "amount",
            ),
            outgoing = sumMoney(
              cash.filter((e) => String(e.date).startsWith(m.slice(0, 7))),
              "amount",
            );
          return {
            name: monthName(m),
            income: incoming,
            expense: outgoing,
            result: new Prisma.Decimal(incoming).sub(outgoing).toFixed(2),
          };
        });
      const scale = Prisma.Decimal.max(
        1,
        ...monthlyRows.flatMap((row) => [
          new Prisma.Decimal(row.income).abs(),
          new Prisma.Decimal(row.expense).abs(),
        ]),
      );
      metrics = [
        metric("income", "Sof tushum", income, "money", "green"),
        metric("expense", "Xarajat", expense, "money", "red"),
        metric(
          "result",
          "Pul oqimi natijasi",
          result,
          "money",
          new Prisma.Decimal(result).gte(0) ? "green" : "red",
        ),
        metric("balance", "Kassalar qoldig‘i", balance, "money"),
      ];
      panels = [
        chart(
          "income-expense",
          "Tushum va xarajat",
          "line",
          monthlyRows.map((row) => ({
            name: row.name,
            value: null,
            values: {
              income: new Prisma.Decimal(row.income)
                .div(scale)
                .mul(100)
                .toNumber(),
              expense: new Prisma.Decimal(row.expense)
                .div(scale)
                .mul(100)
                .toNumber(),
            },
            display: JSON.stringify({
              income: row.income,
              expense: row.expense,
            }),
          })),
          "main",
          {
            unit: "money",
            series: [
              { key: "income", label: "Sof tushum", color: "#126542" },
              { key: "expense", label: "Xarajat", color: "#c5342d" },
            ],
          },
        ),
        chart(
          "result",
          "Oylik natija",
          "columns",
          moneyItems(
            monthlyRows.map((row) => ({ name: row.name, amount: row.result })),
          ),
          "side",
          { unit: "money" },
        ),
        table(
          "balances",
          "Kassalar qoldig‘i",
          cols([
            ["name", "Kassa"],
            ["opening", "Boshlang‘ich qoldiq", "money"],
            ["income", "Davrdagi sof tushum", "money"],
            ["expense", "Davrdagi chiqim", "money"],
            ["balance", "Kesim qoldig‘i", "money"],
          ]),
          balances,
          "full",
        ),
      ];
    }
  }
  return {
    metrics,
    panels,
    notes: [
      "Pul summalari ikki kasr bilan aniq hisoblanadi. Boshlang‘ich qoldiq va ichki o‘tkazmalar tushum yoki xarajatga qo‘shilmaydi. Sof tushum qaytarish va bekor qilishlarni ham hisobga oladi.",
      "Kassa bo‘yicha chegirma tanlovi shu kassadan to‘lov taqsimlangan hisoblar chegirmalarini oladi; u chegirma kassada berilganini anglatmaydi.",
      "Hisoblangan va to‘langan tabida ayni hisoblarning taqsimlangan to‘lovi taqqoslanadi; avans alohida qoladi. Qarz va kassa qoldig‘i kesim sanasigacha bo‘lgan tarixdan olinadi.",
      "Xarajat faqat haqiqiy kassa chiqimidan; ish haqi fondi tasdiqlangan hisob-kitob nusxasidan olinadi. Pul oqimi natijasi buxgalteriya yoki fiskal foyda deb talqin qilinmaydi.",
      "Oldingi ish haqi nusxasida xodim turi bo‘lmasa, mavjud xodim kartasidagi turi ishlatiladi. Eksportda telefon va ota-ona ma’lumotlarini niqoblash mumkin.",
    ],
  };
}
function dateOnlyMonth(date: string) {
  return new Date(date.slice(0, 7) + "-01T00:00:00Z");
}
