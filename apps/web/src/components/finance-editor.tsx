"use client";
import { useEffect, useState, ReactNode } from "react";
import { api } from "@/lib/api";
import { FinanceCommands } from "@/lib/finance-commands";
import {
  FinanceAccount,
  FinanceApproval,
  FinanceCatalog,
  FinanceContract,
  FinanceDetail,
  FinanceDiscount,
  FinanceFunding,
  FinanceInvoice,
  FinancePage,
  formatMoney,
  fromMinor,
  minorMoney,
  moneyInput,
  financeNames,
} from "@/lib/finance";
import { FinanceApprovalSummary } from "./finance-approval-summary";
import { Button } from "./button";
import { Dialog } from "./student-controls";
export type FinanceAction = {
  kind: string;
  id?: string;
  discount?: FinanceDiscount;
  service?: FinanceCatalog["services"][number];
  studentId?: string;
  contract?: FinanceContract;
  invoice?: FinanceInvoice;
  funding?: FinanceFunding;
  approval?: FinanceApproval;
  contracts?: FinanceContract[];
  invoices?: FinanceInvoice[];
  month?: string;
  version?: number;
  userId?: string;
  permission?: {
    canRead: boolean;
    canWrite: boolean;
    canExport: boolean;
    version: number;
  };
  active?: boolean;
  directReversal?: boolean;
  documentedDiscount?: boolean;
};
const titles: Record<string, string> = {
  payment: "To‘lov qabul qilish",
  allocate: "Avansni hisobga taqsimlash",
  contract: "Shartnoma yaratish",
  "contract-edit": "Shartnomani tahrirlash",
  discount: "Individual chegirma",
  "discount-edit": "Chegirmani tahrirlash",
  "service-edit": "Xizmatni tahrirlash",
  tariff: "Tarif versiyasi",
  service: "Xizmat yaratish",
  adjustment: "Hisob summasini tuzatish",
  cancel: "Hisobni bekor qilish",
  reverse: "Xato to‘lovni bekor qilish",
  refund: "Pul qaytarish so‘rovi",
  execute: "Pul qaytarilganini qayd etish",
  opening: "Boshlang‘ich qoldiq",
  generate: "Oylik hisoblar qoralamasi",
  issue: "Hisoblarni chiqarish",
  policy: "To‘lov sozlamalari",
  permission: "Yordamchi moliya huquqlari",
  account: "Buxgalter akkaunti",
  "account-state": "Buxgalter kirish holati",
  close: "Moliyaviy davrni yopish",
  reopen: "Moliyaviy davrni qayta ochish",
  decision: "Moliyaviy qaror",
  "contract-state": "Shartnoma holati",
};
const text = (e: unknown) =>
  e instanceof Error ? e.message : "Ma’lumot ochilmadi.";
function EditorShell({
  title,
  onClose,
  className,
  children,
  inline,
}: {
  title: string;
  onClose: () => void;
  className: string;
  children: ReactNode;
  inline?: boolean;
}) {
  return inline ? (
    <section className={className + " finance-embedded"}>
      <h2>{title}</h2>
      {children}
    </section>
  ) : (
    <Dialog title={title} onClose={onClose} className={className}>
      {children}
    </Dialog>
  );
}
export function FinanceEditor({
  action,
  catalog,
  controller,
  onClose,
  inline = false,
}: {
  action: FinanceAction;
  catalog: FinanceCatalog;
  controller: FinanceCommands;
  onClose: () => void;
  inline?: boolean;
}) {
  const [discountFile, setDiscountFile] = useState<{ id: string; name: string } | null>(null);
  const [discountUpload, setDiscountUpload] = useState(false);
  const [discountFileError, setDiscountFileError] = useState("");
  async function uploadDiscount(file: File | undefined) {
    setDiscountFile(null);
    setDiscountFileError("");
    if (!file) return;
    setDiscountUpload(true);
    try {
      const form = new FormData();
      form.set("file", file);
      setDiscountFile(await api<{ id: string; name: string }>("/finance/desk/attachments", { method: "POST", body: form }));
    } catch (e) { setDiscountFileError(e instanceof Error ? e.message : "Hujjat yuklanmadi."); }
    finally { setDiscountUpload(false); }
  }
  const [parentPaymentsVisible, setParentPaymentsVisible] = useState(
    catalog.policy.parentPaymentsVisible ?? true,
  );
  const [values, setValues] = useState<Record<string, string>>({
    reason: "",
    studentId: action.studentId || action.contract?.studentId || "",
    payerName: "",
    amount: action.funding?.amount || "",
    date: catalog.today,
    method: "CASH",
    reference: "",
    note: "",
    serviceId:
      action.discount?.serviceId ||
      action.service?.id ||
      action.contract?.terms?.serviceIds[0] ||
      catalog.services.find((s) => s.active)?.id ||
      "",
    academicYearId:
      action.contract?.academicYearId ||
      catalog.years.find((y) => y.status === "ACTIVE")?.id ||
      catalog.years[0]?.id ||
      "",
    payerId: action.contract?.terms?.payerId || "",
    dueDay:
      action.kind === "policy"
        ? String(catalog.policy.dueDay)
        : action.contract?.terms?.dueDay?.toString() || "",
    startMonth: action.month || catalog.today.slice(0, 7),
    fromMonth:
      action.discount?.fromMonth || action.month || catalog.today.slice(0, 7),
    toMonth:
      action.discount?.toMonth || action.month || catalog.today.slice(0, 7),
    discountKind: action.discount?.kind || "PERCENT",
    discountValue: action.discount?.value || "",
    direction: "REDUCE",
    debt: "0",
    advance: "0",
    code: action.service?.code || "",
    name: action.service?.name || "",
    login: "",
    password: "",
    decision: "APPROVE",
    draftAction: "CONFIRM",
    contractStatus: action.contract?.status === "ACTIVE" ? "ENDED" : "ACTIVE",
  });
  const [months, setMonths] = useState(
      action.contract?.terms?.billMonths || [],
    ),
    [services, setServices] = useState(
      action.contract?.terms?.serviceIds ||
        catalog.services
          .filter((s) => s.active)
          .slice(0, 1)
          .map((s) => s.id),
    ),
    [confirmed, setConfirmed] = useState(true),
    [permission, setPermission] = useState(
      action.permission || {
        canRead: false,
        canWrite: false,
        canExport: false,
        version: 0,
      },
    );
  const [tariffGrades, setTariffGrades] = useState<number[]>([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
  ]);
  const [active, setActive] = useState(
    action.discount?.active ?? action.service?.active ?? true,
  );
  const [search, setSearch] = useState(""),
    [searchTerm, setSearchTerm] = useState(""),
    [pupils, setPupils] = useState<FinanceAccount[]>([]),
    [detail, setDetail] = useState<FinanceDetail | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [allocation, setAllocation] = useState<Record<string, string>>({});
  const needsStudent = [
    "payment",
    "contract",
    "contract-edit",
    "opening",
    "allocate",
    "discount",
    "execute",
    "draft",
    "discount-edit",
  ].includes(action.kind);
  const locked = controller.blocked;
  const update = (key: string, value: string) => {
    if (locked) return;
    setValues((v) => ({
      ...v,
      [key]: value,
      ...(key === "studentId" ? { payerId: "" } : {}),
    }));
    if (key === "academicYearId") setMonths([]);
    setError("");
    controller.reset();
  };
  useEffect(() => {
    if (!needsStudent || action.studentId || action.contract) return;
    const c = new AbortController();
    api<FinancePage<FinanceAccount>>(
      "/finance/accounts?" + new URLSearchParams({ q: searchTerm, page: "1" }),
      { signal: c.signal },
    )
      .then((d) => {
        if (!c.signal.aborted) setPupils(d.items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(text(e));
      });
    return () => c.abort();
  }, [needsStudent, searchTerm, action.studentId, action.contract]);
  useEffect(() => {
    const id = values.studentId || action.approval?.studentId;
    if (!needsStudent || !id) return;
    const c = new AbortController();
    setDetail(null);
    setLoading(true);
    setAllocation({});
    api<FinanceDetail>("/finance/accounts/" + id, { signal: c.signal })
      .then((d) => {
        if (c.signal.aborted) return;
        setDetail(d);
        if (!values.payerId && d.payers?.length)
          setValues((v) => ({ ...v, payerId: d.payers![0].id }));
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(text(e));
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, [values.studentId, action.approval?.studentId, needsStudent]);
  const year = catalog.years.find((y) => y.id === values.academicYearId),
    monthOptions: string[] = [];
  if (year) {
    let current = year.startDate.slice(0, 7);
    while (current <= year.endDate.slice(0, 7) && monthOptions.length < 24) {
      monthOptions.push(current);
      const d = new Date(current + "-01T00:00:00Z");
      d.setUTCMonth(d.getUTCMonth() + 1);
      current = d.toISOString().slice(0, 7);
    }
  }
  const eligible =
    detail?.invoices
      .filter((i) => i.status === "ISSUED" && minorMoney(i.balance) > BigInt(0))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)) || [];
  const source =
    action.funding ||
    detail?.funding.find((f) => f.id === action.approval?.payload.sourceId);
  function propose() {
    try {
      let remaining = minorMoney(
          action.kind === "allocate"
            ? action.funding!.available
            : values.amount,
        ),
        next: Record<string, string> = {};
      for (const i of eligible) {
        const debt = minorMoney(i.balance),
          part = remaining < debt ? remaining : debt;
        if (part > BigInt(0)) next[i.id] = fromMinor(part);
        remaining -= part;
      }
      setAllocation(next);
      setError("");
    } catch (e) {
      setError(text(e));
    }
  }
  async function logout() {
    try {
      await api("/auth/logout", { method: "POST" });
      window.location.assign("/login");
    } catch {
      setError(
        "Chiqish tasdiqlanmadi. Ulanishni tekshirib qayta urinib ko‘ring.",
      );
    }
  }
  const input = (
    key: string,
    label: string,
    options: {
      type?: string;
      required?: boolean;
      placeholder?: string;
      min?: string;
      max?: string;
    } = {},
  ) => (
    <label key={key}>
      {label}
      <input
        value={values[key] || ""}
        onChange={(e) => update(key, e.target.value)}
        type={options.type || "text"}
        required={options.required ?? true}
        placeholder={options.placeholder}
        min={options.min}
        max={options.max}
        maxLength={
          (
            {
              password: 128,
              code: 30,
              name: 100,
              login: 64,
              reference: 150,
              payerName: 200,
            } as Record<string, number>
          )[key] || 500
        }
        inputMode={
          ["amount", "debt", "advance", "discountValue"].includes(key)
            ? "decimal"
            : undefined
        }
        autoComplete={key === "password" ? "new-password" : "off"}
      />
    </label>
  );
  const select = (
    key: string,
    label: string,
    options: {
      id: string;
      name: string;
    }[],
    optional = false,
  ) => (
    <label>
      {label}
      <select
        aria-label={label}
        required={!optional}
        value={values[key] || ""}
        onChange={(e) => update(key, e.target.value)}
      >
        <option value="">Tanlang</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (locked) return;
    try {
      const reason = values.reason.trim();
      if (reason.length < 5) throw Error("Sabab kamida 5 belgi bo‘lsin.");
      let path = "",
        body: Record<string, unknown> = { reason };
      const request = (
        kind: string,
        data: Record<string, unknown>,
        targetId?: string,
      ) => {
        path = "/finance/requests";
        body = {
          reason,
          kind,
          data,
          approveNow: catalog.access.approve,
          ...(targetId ? { targetId } : {}),
        };
      };
      if (["service", "service-edit"].includes(action.kind)) {
        path =
          "/finance/services" + (action.service ? "/" + action.service.id : "");
        body = {
          ...body,
          code: values.code.toUpperCase(),
          name: values.name,
          active,
          ...(action.service ? { version: action.service.version } : {}),
        };
      }
      if (action.kind === "tariff")
        request("TARIFF", {
          serviceId: values.serviceId,
          amount: moneyInput(values.amount),
          startMonth: values.startMonth,
          grades: tariffGrades,
          ...(values.tariffEnd ? { endMonth: values.tariffEnd } : {}),
        });
      if (["contract", "contract-edit"].includes(action.kind)) {
        if (!detail || loading)
          throw Error(
            "O‘quvchi va to‘lovchi ma’lumotlari yuklanishini kuting.",
          );
        if (!months.length || !services.length)
          throw Error("To‘lanadigan oylar va xizmatlarni tanlang.");
        const data = {
          studentId: values.studentId,
          academicYearId: values.academicYearId,
          payerId: values.payerId,
          billMonths: months,
          serviceIds: services,
          ...(values.dueDay ? { dueDay: Number(values.dueDay) } : {}),
          ...(action.contract ? { version: action.contract.version } : {}),
        };
        if (action.kind === "contract-edit")
          request("CONTRACT", data, action.contract!.id);
        else {
          path = "/finance/contracts";
          body = { ...body, ...data };
        }
      }
      if (["discount", "discount-edit"].includes(action.kind)) {
        if (action.documentedDiscount && (!discountFile || discountUpload))
          throw Error("Tasdiqlovchi hujjatni biriktiring.");
        const contract =
          action.contract ||
          detail?.contracts.find(
            (c) =>
              c.status === "ACTIVE" &&
              c.terms?.serviceIds.includes(values.serviceId),
          );
        if (!contract)
          throw Error("Shu xizmat uchun faol shartnoma tanlanishi kerak.");
        request(
          "DISCOUNT",
          {
            contractId: contract.id,
            serviceId: values.serviceId,
            kind: values.discountKind,
            value: moneyInput(values.discountValue),
            fromMonth: values.fromMonth,
            toMonth: values.toMonth,
            active,
            ...(action.documentedDiscount && discountFile ? { documented: true, attachmentId: discountFile.id } : {}),
            ...(action.discount ? { version: action.discount.version } : {}),
          },
          action.discount?.id,
        );
      }
      if (action.kind === "payment" || action.kind === "allocate") {
        if (!detail || loading)
          throw Error("O‘quvchi hisobi yuklanishini kuting.");
        const allocations = Object.entries(allocation)
          .filter(([, v]) => v.trim())
          .map(([invoiceId, amount]) => ({
            invoiceId,
            amount: moneyInput(amount),
          }));
        if (action.kind === "payment") {
          path = "/finance/payments";
          body = {
            ...body,
            studentId: detail.student.id,
            payerName: values.payerName,
            amount: moneyInput(values.amount),
            date: values.date,
            method: values.method,
            reference: values.reference,
            note: values.note,
            confirmed,
            allocations: confirmed ? allocations : [],
          };
        } else {
          path = "/finance/allocations";
          body = { ...body, fundingId: action.funding!.id, allocations };
        }
      }
      if (action.kind === "adjustment")
        request("ADJUSTMENT", {
          invoiceId: action.invoice!.id,
          direction: values.direction,
          amount: moneyInput(values.amount),
        });
      if (action.kind === "cancel")
        request("CANCEL_INVOICE", { invoiceId: action.invoice!.id });
      if (action.kind === "reverse") {
        if (action.directReversal) {
          path = "/finance/payments/reversal";
          body = { ...body, sourceId: action.funding!.id };
        } else request("REVERSE", { sourceId: action.funding!.id });
      }
      if (action.kind === "refund")
        request("REFUND", {
          sourceId: action.funding!.id,
          amount: moneyInput(values.amount),
        });
      if (action.kind === "opening")
        request("OPENING", {
          studentId: values.studentId,
          debt: moneyInput(values.debt),
          advance: moneyInput(values.advance),
          date: values.date,
        });
      if (action.kind === "draft") {
        path = "/finance/payment-drafts/" + action.id;
        body = {
          ...body,
          version: action.version,
          action: values.draftAction,
          allocations: [],
        };
      }
      if (action.kind === "execute") {
        path = "/finance/approvals/" + action.approval!.id + "/execute";
        body = {
          ...body,
          version: action.approval!.version,
          reference: values.reference,
          method: values.method,
        };
      }
      if (action.kind === "generate") {
        const missing = action.contracts?.find(
          (c) => !c.terms?.billMonths.includes(values.startMonth),
        );
        if (missing)
          throw Error(
            missing.number +
              " shartnomasida " +
              values.startMonth +
              " to‘lanadigan oy sifatida belgilanmagan.",
          );
        path = "/finance/invoices/generate";
        body = {
          ...body,
          contractIds: action.contracts!.map((c) => c.id),
          month: values.startMonth,
        };
      }
      if (action.kind === "issue") {
        path = "/finance/invoices/issue";
        body = {
          ...body,
          invoices: action.invoices!.map((i) => ({
            id: i.id,
            version: i.version,
          })),
        };
      }
      if (action.kind === "decision") {
        path = "/finance/approvals/" + action.approval!.id + "/decision";
        body = {
          ...body,
          version: action.approval!.version,
          action: values.decision,
        };
      }
      if (action.kind === "policy") {
        path = "/finance/policy";
        body = {
          ...body,
          dueDay: Number(values.dueDay),
          version: catalog.policy.version,
          parentPaymentsVisible,
        };
      }
      if (action.kind === "permission") {
        path = "/finance/permissions/" + action.userId;
        body = { ...body, ...permission };
      }
      if (action.kind === "account") {
        path = "/finance/users";
        body = {
          ...body,
          login: values.login,
          name: values.name,
          password: values.password,
        };
      }
      if (action.kind === "account-state") {
        path = "/finance/users/" + action.id + "/state";
        body = { ...body, version: action.version, active: !action.active };
      }
      if (action.kind === "close" || action.kind === "reopen") {
        path = "/finance/periods";
        body = {
          ...body,
          month: action.month,
          version: action.version ?? 0,
          action: action.kind === "close" ? "CLOSE" : "REOPEN",
        };
      }
      if (action.kind === "contract-state") {
        path = "/finance/contracts/" + action.contract!.id + "/state";
        body = {
          ...body,
          status: values.contractStatus,
          version: action.contract!.version,
        };
      }
      if (!path) throw Error("Amal tanlanmagan.");
      await controller.run(path, body);
    } catch (e) {
      setError(text(e));
    }
  }
  let totalAllocated = BigInt(0);
  try {
    for (const v of Object.values(allocation))
      if (v.trim()) totalAllocated += minorMoney(v);
  } catch {
    /* Field validation remains visible on submit. */
  }
  let remainder: string | null = null;
  try {
    const budget =
      action.kind === "allocate" ? action.funding?.available : values.amount;
    if (budget) {
      const n = minorMoney(budget) - totalAllocated;
      remainder =
        (n < BigInt(0) ? "−" : "") + fromMinor(n < BigInt(0) ? -n : n);
    }
  } catch {}
  let refundDebt: string | null = null;
  try {
    if (action.kind === "refund" && source && values.amount) {
      const n = minorMoney(values.amount) - minorMoney(source.available);
      refundDebt = fromMinor(n > BigInt(0) ? n : BigInt(0));
    }
  } catch {}
  const previewRows: { label: string; amount: bigint }[] = [];
  try {
    if (["contract", "contract-edit"].includes(action.kind))
      for (const month of [...months].sort()) {
        let total = BigInt(0);
        for (const serviceId of services) {
          const tariff = catalog.tariffs.find(
            (t) => t.serviceId === serviceId && t.startMonth <= month && (!t.endMonth||t.endMonth>=month) && (!detail?.student.grade||!t.grades||t.grades.includes(detail.student.grade)),
          );
          if (!tariff) throw Error("Tarif yetishmaydi");
          total += minorMoney(tariff.amount);
        }
        previewRows.push({ label: month, amount: total });
      }
    if (["discount", "discount-edit", "tariff"].includes(action.kind)) {
      const base =
        action.kind === "tariff"
          ? minorMoney(values.amount || "0")
          : minorMoney(
              catalog.tariffs.find(
                (t) =>
                  t.serviceId === values.serviceId &&
                  t.startMonth <= values.fromMonth,
              )?.amount || "0",
            );
      const discount =
        action.kind === "tariff"
          ? BigInt(0)
          : values.discountKind === "PERCENT"
            ? (base * minorMoney(values.discountValue || "0") + BigInt(5000)) /
              BigInt(10000)
            : minorMoney(values.discountValue || "0");
      previewRows.push(
        { label: "Dastlabki narx", amount: base },
        { label: "Chegirma", amount: discount },
        {
          label: "Yakuniy summa",
          amount: base > discount ? base - discount : BigInt(0),
        },
      );
    }
  } catch {}
  return (
    <EditorShell
      inline={inline}
      title={titles[action.kind] || "Moliyaviy amal"}
      onClose={() => {
        if (!locked) onClose();
      }}
      className="finance-dialog"
    >
      <form onSubmit={submit}>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {controller.error && (
          <div className="alert error" role="alert">
            <p>{controller.error}</p>
            {controller.uncertain && (
              <p>
                Natija hali tasdiqlanmadi. Yangi to‘lov yaratmang; shu so‘rovni
                qayta yuborib tekshiring.
              </p>
            )}
            <button
              type="button"
              className="text-button"
              disabled={controller.busy}
              onClick={() => void controller.retry()}
            >
              Ayni so‘rovni qayta yuborish
            </button>
          </div>
        )}
        <div className={inline ? "finance-editor-columns" : undefined}>
          <fieldset disabled={locked} className="finance-fields">
            {needsStudent && (
              <div className="finance-student-select">
                {!(
                  action.studentId ||
                  action.contract ||
                  action.approval?.studentId
                ) && (
                  <>
                    <label>
                      O‘quvchini topish
                      <div className="finance-search-inline">
                        <input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          maxLength={80}
                          placeholder="Ism yoki ichki raqam"
                        />
                        <Button
                          type="button"
                          secondary
                          onClick={() => setSearchTerm(search)}
                        >
                          Qidirish
                        </Button>
                      </div>
                    </label>
                    {select(
                      "studentId",
                      "O‘quvchi",
                      pupils.map((p) => ({
                        id: p.id,
                        name: p.name + " · " + p.studentNo,
                      })),
                    )}
                  </>
                )}
                {detail && (
                  <div className="finance-selected-student">
                    <strong>{detail.student.name}</strong>
                    <small>
                      {detail.student.studentNo} · Qarz:{" "}
                      {formatMoney(detail.balance.debt)} · Avans:{" "}
                      {formatMoney(detail.balance.advance)} so‘m
                    </small>
                  </div>
                )}
                {loading && (
                  <p role="status" className="muted">
                    O‘quvchi hisobi yuklanmoqda…
                  </p>
                )}
              </div>
            )}
            {["service", "service-edit", "tariff"].includes(action.kind) && (
              <div className="finance-form-grid">
                {["service", "service-edit"].includes(action.kind) ? (
                  <>
                    {input("code", "Xizmat kodi", { placeholder: "TUITION" })}
                    {input("name", "Xizmat nomi", {
                      placeholder: "Asosiy o‘qish",
                    })}
                  </>
                ) : (
                  <>
                    {select(
                      "serviceId",
                      "Xizmat",
                      catalog.services.filter((s) => s.active),
                    )}
                    {input("amount", "Oylik summa, so‘m", {
                      placeholder: "2 000 000",
                    })}
                    {input("startMonth", "Qaysi oydan", { type: "month" })}
                  </>
                )}
              </div>
            )}
            {["contract", "contract-edit"].includes(action.kind) && (
              <>
                <div className="finance-form-grid">
                  {select(
                    "academicYearId",
                    "O‘quv yili",
                    catalog.years.filter(
                      (y) => !["CLOSED", "ARCHIVED"].includes(y.status),
                    ),
                  )}
                  {select(
                    "payerId",
                    "Moliyaviy vakolatli to‘lovchi",
                    detail?.payers || [],
                  )}
                  {catalog.access.approve &&
                    input("dueDay", "Individual to‘lov kuni (ixtiyoriy)", {
                      type: "number",
                      required: false,
                      min: "1",
                      max: "31",
                      placeholder: "Umumiy: " + catalog.policy.dueDay,
                    })}
                </div>
                {detail && !detail.payers?.length && (
                  <p className="alert error">
                    Direktor o‘quvchining vasiy bog‘lanishida moliyaviy kirishni
                    tasdiqlashi kerak.
                  </p>
                )}
                <div className="finance-choice-box">
                  <h3>To‘lanadigan oylar</h3>
                  <p className="muted">
                    Faqat shartnomadagi oylarni belgilang. Yozgi oylar avtomatik
                    qo‘shilmaydi.
                  </p>
                  <div className="finance-month-grid">
                    {monthOptions.map((m) => (
                      <label className="finance-toggle" key={m}>
                        <input
                          type="checkbox"
                          checked={months.includes(m)}
                          onChange={(e) =>
                            setMonths((old) =>
                              e.target.checked
                                ? [...old, m]
                                : old.filter((x) => x !== m),
                            )
                          }
                        />
                        {m}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="finance-choice-box">
                  <h3>Xizmatlar</h3>
                  {catalog.services
                    .filter((s) => s.active)
                    .map((s) => (
                      <label className="finance-toggle" key={s.id}>
                        <input
                          type="checkbox"
                          checked={services.includes(s.id)}
                          onChange={(e) =>
                            setServices((old) =>
                              e.target.checked
                                ? [...old, s.id]
                                : old.filter((x) => x !== s.id),
                            )
                          }
                        />
                        {s.name}
                      </label>
                    ))}
                </div>
              </>
            )}
            {["discount", "discount-edit"].includes(action.kind) && (
              <div className="finance-form-grid">
                {select(
                  "serviceId",
                  "Xizmat",
                  catalog.services.filter(
                    (s) =>
                      action.contract?.terms?.serviceIds.includes(s.id) ||
                      !action.contract,
                  ),
                )}
                {select("discountKind", "Chegirma turi", [
                  { id: "PERCENT", name: "Foiz" },
                  { id: "FIXED", name: "Aniq summa" },
                ])}
                {input(
                  "discountValue",
                  values.discountKind === "PERCENT"
                    ? "Foiz (0–100)"
                    : "Chegirma summasi, so‘m",
                )}
                {input("fromMonth", "Boshlanish oyi", { type: "month" })}
                {input("toMonth", "Oxirgi oy (shu oy ham kiradi)", {
                  type: "month",
                })}
                {action.documentedDiscount && <label>Tasdiqlovchi hujjat
                  <input type="file" accept="application/pdf,image/png,image/jpeg" disabled={discountUpload}
                    onChange={e => void uploadDiscount(e.target.files?.[0])}/>
                  {discountUpload && <small>Hujjat tekshirilmoqda…</small>}
                  {discountFile && <small>{discountFile.name} biriktirildi.</small>}
                  {discountFileError && <small role="alert">{discountFileError}</small>}
                </label>}
              </div>
            )}
            {action.kind === "draft" && (
              <>
                {select("draftAction", "Qoralama amali", [
                  { id: "CONFIRM", name: "Pul kelib tushdi — tasdiqlash" },
                  { id: "CANCEL", name: "Qoralamani bekor qilish" },
                ])}
                <p className="finance-note">
                  Tasdiqlangan qoralama avansga yoziladi. So‘ng o‘quvchi
                  hisobidan kerakli hisoblarga taqsimlang.
                </p>
              </>
            )}
            {["discount-edit", "service-edit"].includes(action.kind) && (
              <label className="finance-toggle">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Faol holatda ishlatish
              </label>
            )}
            {action.kind === "payment" && (
              <>
                <div className="finance-form-grid">
                  {input("payerName", "To‘lovchi ismi")}
                  {input("amount", "Kelgan summa, so‘m")}
                  {input("date", "Pul kelgan sana", {
                    type: "date",
                    max: catalog.today,
                  })}
                  {select("method", "Usul", [
                    { id: "CASH", name: "Naqd" },
                    { id: "BANK", name: "Bank o‘tkazmasi" },
                    { id: "TERMINAL", name: "Terminal" },
                  ])}
                  {input("reference", "Hujjat / reference", {
                    required: values.method !== "CASH",
                  })}
                  {input("note", "Izoh (ixtiyoriy)", { required: false })}
                </div>
                <label className="finance-toggle">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => {
                      setConfirmed(e.target.checked);
                      setAllocation({});
                    }}
                  />
                  Pul kelib tushgani tekshirildi — tasdiqlangan to‘lov sifatida
                  saqlash
                </label>
                {!confirmed && (
                  <p className="finance-note">
                    Qoralama qarzni yopmaydi va tushumga qo‘shilmaydi.
                  </p>
                )}
              </>
            )}
            {((action.kind === "payment" && confirmed) ||
              action.kind === "allocate") &&
              detail && (
                <div className="finance-choice-box">
                  <div className="finance-inline-heading">
                    <h3>Hisoblarga taqsimlash</h3>
                    <Button secondary type="button" onClick={propose}>
                      Eng eski qarzga tavsiya
                    </Button>
                  </div>
                  <p className="muted">
                    Summalarni tekshirib, keyin saqlang. Ortiqcha qism avansda
                    qoladi.
                  </p>
                  {action.kind === "allocate" && (
                    <p>
                      Mavjud pul:{" "}
                      <strong>
                        {formatMoney(action.funding!.available)} so‘m
                      </strong>
                    </p>
                  )}
                  {eligible.map((i) => (
                    <label className="finance-allocation-row" key={i.id}>
                      <span>
                        {i.number} · {i.period}
                        <small>Qarz: {formatMoney(i.balance)} so‘m</small>
                      </span>
                      <input
                        value={allocation[i.id] || ""}
                        onChange={(e) =>
                          setAllocation((v) => ({
                            ...v,
                            [i.id]: e.target.value,
                          }))
                        }
                        inputMode="decimal"
                        placeholder="0"
                        aria-label={i.number + " hisobiga summa"}
                      />
                    </label>
                  ))}
                  {!eligible.length && (
                    <p className="muted">
                      Chiqarilgan qarzli hisob yo‘q; pul avansda qoladi.
                    </p>
                  )}
                  <div className="finance-totals">
                    <span>
                      Taqsimlanadi:{" "}
                      <strong>{formatMoney(fromMinor(totalAllocated))}</strong>
                    </span>
                    <span>
                      Avansda qoladi:{" "}
                      <strong>
                        {remainder ? formatMoney(remainder) : "—"}
                      </strong>
                    </span>
                  </div>
                  {detail.hasNext && (
                    <p className="finance-note">
                      Dastlabki 50 ta hisob ko‘rsatilgan. Qolganlari o‘quvchi
                      kartasining keyingi sahifalarida.
                    </p>
                  )}
                </div>
              )}
            {action.kind === "adjustment" && (
              <>
                <p>
                  {action.invoice?.number} · Joriy hisob:{" "}
                  {formatMoney(action.invoice!.net)} so‘m
                </p>
                <div className="finance-form-grid">
                  {select("direction", "O‘zgarish turi", [
                    { id: "REDUCE", name: "Summani kamaytirish" },
                    { id: "INCREASE", name: "Summani oshirish" },
                  ])}
                  {input("amount", "Tuzatish summasi, so‘m")}
                </div>
                <p className="finance-note">
                  Oldingi hisob saqlanadi. Kamaytirish natijasida ortiqcha
                  to‘langan pul avansga qaytadi.
                </p>
              </>
            )}
            {action.kind === "cancel" && (
              <p className="finance-note">
                {action.invoice?.number} bekor qilinadi. Taqsimlangan to‘lovlar
                avansga qaytadi; pul mijozga avtomatik qaytarilmaydi.
              </p>
            )}
            {action.kind === "reverse" && (
              <p className="finance-note">
                {action.funding?.receiptNumber} ·{" "}
                {formatMoney(action.funding!.amount)} so‘mlik xato yozuv bekor
                qilinadi. Yopilgan qarzlar qayta ochiladi. Bu haqiqiy pul
                qaytarish amali emas.
              </p>
            )}
            {action.kind === "refund" && (
              <>
                {input("amount", "Qaytarilishi so‘ralayotgan summa, so‘m")}
                <p className="finance-note">
                  Faqat direktor tasdig‘idan keyin pulni qaytarish mumkin.
                  Tasdiqning o‘zi pul qaytdi degani emas.
                  {refundDebt && (
                    <>
                      {" "}
                      Hozirgi qoldiq bo‘yicha qaytarish{" "}
                      <strong>
                        {formatMoney(refundDebt)} so‘m qarzni qayta ochadi
                      </strong>
                      ; zarur hisob kamaytirishini alohida tasdiqlang.
                    </>
                  )}
                </p>
              </>
            )}
            {action.kind === "execute" && (
              <>
                <div className="finance-approved">
                  <strong>
                    Direktor tasdiqlagan qaytarish:{" "}
                    {formatMoney(String(action.approval?.payload.amount))} so‘m
                  </strong>
                  <p>{action.approval?.reason}</p>
                </div>
                <div className="finance-form-grid">
                  {select("method", "Pul qaytarilgan usul", [
                    { id: "CASH", name: "Naqd" },
                    { id: "BANK", name: "Bank o‘tkazmasi" },
                    { id: "TERMINAL", name: "Terminal" },
                  ])}
                  {input(
                    "reference",
                    "Bajarilgan qaytarish hujjati / reference",
                  )}
                </div>
                <p className="finance-note">
                  Bu tugma pulni bank orqali o‘tkazmaydi. Pul haqiqatan
                  qaytarilgach, tasdiqlovchi hujjat bilan qayd eting.
                </p>
              </>
            )}
            {action.kind === "opening" && (
              <>
                <div className="finance-form-grid">
                  {input("debt", "Boshlang‘ich qarz, so‘m")}
                  {input("advance", "Boshlang‘ich avans, so‘m")}
                  {input("date", "Qoldiq sanasi", {
                    type: "date",
                    max: catalog.today,
                  })}
                </div>
                <p className="finance-note">
                  Faqat boshqa moliyaviy yozuvlardan oldin, bir marta
                  kiritiladi. Bu yangi tushgan to‘lov sifatida hisoblanmaydi.
                </p>
              </>
            )}
            {action.kind === "tariff" && (
              <>
                <div className="finance-choice-box">
                  <h3>Qaysi sinflarga qo‘llanadi</h3>
                  <div className="finance-month-grid">
                    {Array.from({ length: 11 }, (_, i) => i + 1).map(
                      (grade) => (
                        <label className="finance-toggle" key={grade}>
                          <input
                            type="checkbox"
                            checked={tariffGrades.includes(grade)}
                            onChange={(e) =>
                              setTariffGrades((old) =>
                                e.target.checked
                                  ? [...old, grade]
                                  : old.filter((g) => g !== grade),
                              )
                            }
                          />
                          {grade}-sinf
                        </label>
                      ),
                    )}
                  </div>
                </div>
                {input("tariffEnd", "Amal qilishning oxirgi oyi (ixtiyoriy)", {
                  type: "month",
                  required: false,
                })}
                <p className="finance-note">
                  Shu xizmat va oyda narx bo‘lsa yangi versiya yaratiladi.
                  Tanlangan sinf va davr uchun eng so‘nggi mos tarif olinadi.
                  Eski chiqarilgan hisoblar o‘zgarmaydi.
                </p>
              </>
            )}
            {action.kind === "generate" && (
              <>
                {input("startMonth", "Hisob oyi", { type: "month" })}
                <p>
                  {action.contracts?.length} ta shartnoma uchun qoralama
                  tayyorlanadi. Qoralama tekshirilib chiqarilmaguncha qarz
                  yaratilmaydi.
                </p>
              </>
            )}
            {action.kind === "issue" && (
              <p>
                {action.invoices?.length} ta tekshirilgan qoralama chiqariladi.
                Tasdiqlangan narx o‘zgargan bo‘lsa, avval qoralamani qayta
                tayyorlash so‘raladi.
              </p>
            )}
            {action.kind === "policy" && (
              <>
                {input("dueDay", "Har oyning oxirgi to‘lov kuni", {
                  type: "number",
                  min: "1",
                  max: "31",
                })}
                <label className="finance-toggle">
                  <input
                    type="checkbox"
                    checked={parentPaymentsVisible}
                    onChange={(e) => setParentPaymentsVisible(e.target.checked)}
                  />
                  Ota-ona kabinetida to‘lovlarni ko‘rsatish
                </label>
                <p className="finance-note">
                  Hisob, to‘lov tarixi, kvitansiya va shartnoma barcha
                  ota-onalarda faqat o‘z farzandi uchun ko‘rinadi. O‘chirilsa,
                  bo‘lim va hujjatlar ham yopiladi. Onlayn to‘lov ulanmagan.
                </p>
                <p className="finance-note">
                  Yangi hisoblar uchun ishlaydi. Chiqarilgan hisoblarning
                  muddati o‘zgarmaydi.
                </p>
              </>
            )}
            {action.kind === "permission" && (
              <div className="finance-choice-box">
                {(["canRead", "canWrite", "canExport"] as const).map(
                  (key, i) => (
                    <label className="finance-toggle" key={key}>
                      <input
                        type="checkbox"
                        checked={permission[key]}
                        disabled={i > 0 && !permission.canRead}
                        onChange={(e) =>
                          setPermission((v) => ({
                            ...v,
                            [key]: e.target.checked,
                            ...(key === "canRead" && !e.target.checked
                              ? { canWrite: false, canExport: false }
                              : {}),
                          }))
                        }
                      />
                      {
                        [
                          "Moliyani ko‘rish",
                          "Kundalik moliyaviy amallar",
                          "Moliyaviy eksport",
                        ][i]
                      }
                    </label>
                  ),
                )}
                <p className="muted">
                  Direktorning yakuniy tasdiqlash vakolati berilmaydi.
                </p>
              </div>
            )}
            {action.kind === "account" && (
              <div className="finance-form-grid">
                {input("name", "Buxgalter ismi")}
                {input("login", "Login", { placeholder: "hisobchi_1" })}
                {input("password", "Boshlang‘ich parol (kamida 14 belgi)", {
                  type: "password",
                })}
                <p className="finance-note">
                  Birinchi kirishda autentifikator ulanishi talab qilinadi.
                  Parolni chat yoki izohga yozmang.
                </p>
              </div>
            )}
            {action.kind === "account-state" && (
              <p>
                Buxgalter kirishi {action.active ? "bloklanadi" : "tiklanadi"}.
                Avvalgi sessiyalari bekor qilinadi; moliyaviy tarixi saqlanadi.
              </p>
            )}
            {["close", "reopen"].includes(action.kind) && (
              <p className="finance-note">
                Butun maktabning {action.month} moliyaviy davri{" "}
                {action.kind === "close" ? "yopiladi" : "qayta ochiladi"}.
                Yuqoridagi sinf filtri bu amalga tatbiq etilmaydi.{" "}
                {action.kind === "close"
                  ? "Qoralama hisoblar bo‘lsa yopish bloklanadi."
                  : "Sabab va o‘zgarish tarixi saqlanadi."}
              </p>
            )}
            {action.kind === "decision" && (
              <>
                <FinanceApprovalSummary
                  approval={action.approval!}
                  catalog={catalog}
                />
                {select("decision", "Qaror", [
                  { id: "APPROVE", name: "Tasdiqlash" },
                  { id: "REJECT", name: "Rad etish" },
                ])}
                {action.approval?.kind === "REFUND" && (
                  <p className="finance-note">
                    Tasdiqlangach, buxgalter haqiqiy qaytarishni alohida hujjat
                    bilan qayd etadi.
                  </p>
                )}
              </>
            )}
            {action.kind === "contract-state" &&
              select("contractStatus", "Shartnoma holati", [
                { id: "ACTIVE", name: "Faol" },
                { id: "ENDED", name: "Tugatilgan" },
              ])}
            <label>
              Amal / tasdiqlash sababi
              <textarea
                required
                minLength={5}
                maxLength={300}
                value={values.reason}
                onChange={(e) => update("reason", e.target.value)}
                placeholder="Asosni qisqa yozing; sabab o‘zgarishlar jurnalida saqlanadi"
              />
            </label>
          </fieldset>
          {inline && (
            <aside className="finance-editor-preview">
              <h3>
                {["contract", "contract-edit"].includes(action.kind)
                  ? "To‘lov jadvali (oylik)"
                  : "Hisoblash namunasi"}
              </h3>
              {!previewRows.length ? (
                <p>
                  Tanlovlarni to‘ldiring. Namuna hisob chiqarilgunga qadar
                  oldindan ko‘rishdir.
                </p>
              ) : (
                <>
                  <dl>
                    {previewRows.map((x) => (
                      <div key={x.label}>
                        <dt>{x.label}</dt>
                        <dd>{formatMoney(fromMinor(x.amount))} so‘m</dd>
                      </div>
                    ))}
                  </dl>
                  {["contract", "contract-edit"].includes(action.kind) && (
                    <strong>
                      Jami:{" "}
                      {formatMoney(
                        fromMinor(
                          previewRows.reduce((a, b) => a + b.amount, BigInt(0)),
                        ),
                      )}{" "}
                      so‘m
                    </strong>
                  )}
                </>
              )}
              <p className="muted">
                Chiqarilgan eski hisoblar o‘zgarmaydi. Yakuniy tekshiruv
                serverda bajariladi.
              </p>
            </aside>
          )}
        </div>
        <div className="finance-dialog-actions">
          {locked && (
            <Button
              secondary
              type="button"
              aria-label="Tizimdan chiqish"
              onClick={logout}
            >
              Tizimdan chiqish
            </Button>
          )}
          <Button secondary type="button" disabled={locked} onClick={onClose}>
            Bekor qilish
          </Button>
          <Button disabled={locked || loading}>
            {controller.busy
              ? "Saqlanmoqda…"
              : action.kind === "generate"
                ? "Qoralamani tayyorlash"
                : action.kind === "execute"
                  ? "Bajarilgan qaytarishni qayd etish"
                  : catalog.access.approve &&
                      [
                        "discount",
                        "tariff",
                        "adjustment",
                        "reverse",
                        "opening",
                        "cancel",
                        "contract-edit",
                      ].includes(action.kind)
                    ? "Tasdiqlash va qo‘llash"
                    : "Saqlash"}
          </Button>
        </div>
      </form>
    </EditorShell>
  );
}
