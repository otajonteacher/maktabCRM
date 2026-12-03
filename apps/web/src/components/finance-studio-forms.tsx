"use client";
import { FormEvent, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { FinanceCommands } from "@/lib/finance-commands";
import { moneyInput, minorMoney, fromMinor } from "@/lib/finance";
import { DeskMeta, DeskRow, deskPost, deskTitle } from "@/lib/finance-desk";
import { Cash, DeskDialog, Notice, Status } from "./finance-studio-ui";
import s from "./finance-studio.module.css";
export type DeskAction = {
  kind: string;
  row?: DeskRow;
  action?: string;
  staff?: DeskRow[];
  advice?: DeskRow[];
};
const titles: Record<string, string> = {
  payment: "To‘lov qabul qilish",
  wallet: "Kassa yoki bank hisobi",
  budget: "Budjet belgilash",
  salary: "Oylik qo‘shimcha haq va ushlanmalar",
  rate: "Doimiy ish haqi stavkasi",
  expense: "Xarajat so‘rovi",
  decision: "So‘rov bo‘yicha amal",
  calculate: "Ish haqini hisoblash",
  transfer: "Hisoblar orasida o‘tkazma",
  grant: "Kassirga hisob biriktirish",
};
export function FinanceDeskForm({
  action,
  meta,
  month,
  commands,
  close,
  inline = false,
  accountant = false,
}: {
  action: DeskAction;
  meta: DeskMeta;
  month: string;
  commands: FinanceCommands;
  close: () => void;
  inline?: boolean;
  accountant?: boolean;
}) {
  const row = action.row;
  const [v, setV] = useState<Record<string, string>>({
      name: "",
      kind:
        action.kind === "payment" && meta.wallets[0]?.kind === "BANK"
          ? "BANK"
          : "CASH",
      opening: "0",
      cashLimit: "",
      pettyCash: "NO",
      date: meta.today,
      reason: row?.reason || "",
      walletId: row?.walletId || meta.wallets[0]?.id || "",
      amount: row?.amount || "",
      category: row?.category || "",
      recipient: row?.recipient || "",
      reference: "",
      base: "",
      rateMonth: month,
      extra: "0",
      deduction: "0",
      staffId: ["salary", "rate"].includes(action.kind)
        ? row?.id || action.staff?.[0]?.id || ""
        : "",
      toId: meta.wallets[1]?.id || "",
      userId: "",
      grantActive: "YES",
      payerName: "",
      studentId:
        action.kind === "payment" ? row?.studentId || row?.id || "" : "",
      search: "",
    }),
    [error, setError] = useState(""),
    [people, setPeople] = useState<DeskRow[]>([]),
    [query, setQuery] = useState(""),
    [findPage, setFindPage] = useState(1),
    [more, setMore] = useState(false),
    [selected, setSelected] = useState<DeskRow | null>(null),
    [allocations, setAllocations] = useState<Record<string, string>>({}),
    [attachment, setAttachment] = useState<DeskRow | null>(
      row?.attachment ||
        (row?.attachmentId
          ? { id: row.attachmentId, name: "Oldingi hujjat", bytes: 0 }
          : null),
    ),
    [uploading, setUploading] = useState(false),
    [advice, setAdvice] = useState<string[]>([]);
  const locked = commands.blocked || uploading;
  const update = (key: string, value: string) => {
    if (!locked) {
      setV((old) => ({
        ...old,
        [key]: value,
        ...(action.kind === "payment" && key === "kind"
          ? {
              walletId:
                meta.wallets.find(
                  (w) => w.kind === (value === "CASH" ? "CASH" : "BANK"),
                )?.id || "",
            }
          : {}),
      }));
      setError("");
      commands.reset();
    }
  };
  useEffect(() => {
    if (action.kind !== "payment") return;
    const timer = setTimeout(() => setQuery(v.search), 300);
    return () => clearTimeout(timer);
  }, [v.search, action.kind]);
  useEffect(() => {
    if (action.kind !== "payment") return;
    const c = new AbortController();
    api<{ items: DeskRow[]; hasNext: boolean }>(
      "/finance/desk/students?" +
        new URLSearchParams({
          month,
          q: query,
          page: String(findPage),
          ...(row?.studentId || row?.id
            ? { studentId: row?.studentId || row?.id }
            : {}),
        }),
      { signal: c.signal },
    )
      .then((d) => {
        if (c.signal.aborted) return;
        setPeople(d.items);
        setMore(d.hasNext);
        if (v.studentId) {
          const p = d.items.find((p) => p.id === v.studentId);
          if (p) setSelected(p);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [query, findPage, action.kind, month, row?.id, row?.studentId]);
  useEffect(() => {
    if (!["salary", "rate"].includes(action.kind)) return;
    const p = action.staff?.find((x) => x.id === v.staffId) || row;
    setV((old) => ({
      ...old,
      base:
        (action.kind === "rate"
          ? p?.rate?.base
          : p?.salary?.base || p?.rate?.base) || "0",
      extra: p?.salary?.extra || "0",
      deduction: p?.salary?.deduction || "0",
      reason:
        (action.kind === "rate" ? p?.rate?.reason : p?.salary?.reason) || "",
    }));
  }, [v.staffId, action.kind]);
  const input = (
    key: string,
    label: string,
    type = "text",
    required = true,
  ) => (
    <label key={key}>
      {label}
      {required ? " *" : ""}
      <input
        type={type}
        value={v[key] || ""}
        onChange={(e) => update(key, e.target.value)}
        required={required}
        maxLength={key === "reason" ? 300 : 200}
        {...(type === "date"
          ? { max: meta.today }
          : type === "number"
            ? { min: 0, step: "0.01" }
            : {})}
      />
    </label>
  );
  const wallet = (key = "walletId", title = "Hisob (kassa yoki bank)") => (
    <label>
      {title} *
      <select
        value={v[key]}
        onChange={(e) => update(key, e.target.value)}
        required
        disabled={action.kind === "decision" && row?.kind === "EXPENSE"}
      >
        <option value="">Hisobni tanlang</option>
        {meta.wallets
          .filter(
            (w) =>
              action.kind !== "payment" ||
              w.kind === (v.kind === "CASH" ? "CASH" : "BANK"),
          )
          .map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {w.balance !== undefined ? " · " + w.balance + " UZS" : ""}
            </option>
          ))}
      </select>
    </label>
  );
  const reason = (
    <label>
      Sabab / asos *
      <textarea
        value={v.reason}
        onChange={(e) => update("reason", e.target.value)}
        minLength={5}
        maxLength={300}
        required
      />
    </label>
  );
  let allocated = BigInt(0),
    amount = BigInt(0),
    debt = BigInt(0);
  try {
    allocated = Object.values(allocations).reduce(
      (a, b) => a + (b ? minorMoney(b) : BigInt(0)),
      BigInt(0),
    );
    amount = v.amount ? minorMoney(v.amount) : BigInt(0);
    debt = selected ? minorMoney(selected.debt) : BigInt(0);
  } catch {}
  const propose = () => {
    try {
      let left = minorMoney(v.amount);
      const map: Record<string, string> = {};
      for (const i of selected?.invoices || []) {
        const part =
          left < minorMoney(i.balance) ? left : minorMoney(i.balance);
        if (part > 0) map[i.id] = fromMinor(part);
        left -= part;
      }
      setAllocations(map);
    } catch {
      setError("Avval to‘lov summasini kiriting.");
    }
  };
  async function file(file?: File) {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const body = new FormData();
      body.set("file", file);
      setAttachment(
        await api<DeskRow>("/finance/desk/attachments", {
          method: "POST",
          body,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ilova yuklanmadi.");
    } finally {
      setUploading(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (locked) return;
    setError("");
    try {
      const b: Record<string, unknown> = { reason: v.reason };
      if (v.reason.trim().length < 5)
        throw Error("Sabab kamida 5 belgidan iborat bo‘lsin.");
      let path = "";
      if (action.kind === "wallet") {
        path = "wallets";
        Object.assign(b, {
          name: v.name,
          kind: v.kind,
          opening: moneyInput(v.opening),
          date: v.date,
          ...(v.kind==="CASH" && v.cashLimit ? {cashLimit:moneyInput(v.cashLimit)} : {}),
          ...(v.kind==="CASH" && v.pettyCash==="YES" ? {pettyCash:true} : {}),
        });
      }
      if (action.kind === "budget") {
        path = "budgets";
        Object.assign(b, {
          month,
          category: v.category,
          amount: moneyInput(v.amount),
          version: row?.version || 0,
        });
      }
      if (action.kind === "grant") {
        path = "grants";
        Object.assign(b, {
          userId: v.userId,
          walletId: v.walletId,
          active: v.grantActive !== "NO",
          version:
            meta.grants?.find(
              (g) => g.userId === v.userId && g.walletId === v.walletId,
            )?.version || 0,
        });
      }
      if (action.kind === "expense") {
        path = "expenses";
        const button = (e.nativeEvent as SubmitEvent)
          .submitter as HTMLButtonElement | null;
        if (accountant && button?.value === "PENDING" && !attachment) {
          setError("Chiqimni yuborish uchun hujjat biriktiring.");
          return;
        }
        Object.assign(b, {
          category: v.category,
          recipient: v.recipient,
          amount: moneyInput(v.amount),
          walletId: v.walletId,
          date: v.date,
          status: button?.value === "PENDING" ? "PENDING" : "DRAFT",
          ...(row ? { id: row.id, version: row.version } : {}),
          ...(attachment ? { attachmentId: attachment.id } : {}),
        });
      }
      if (action.kind === "rate") {
        path = "salary-rates";
        const p = action.staff?.find((x) => x.id === v.staffId) || row;
        Object.assign(b, {
          staffId: v.staffId,
          month: v.rateMonth,
          base: moneyInput(v.base),
          revision: p?.rate?.month === v.rateMonth ? p.rate.revision : 0,
        });
      }
      if (action.kind === "salary") {
        path = "salaries";
        const p = action.staff?.find((x) => x.id === v.staffId) || row;
        Object.assign(b, {
          staffId: v.staffId,
          month,
          base: moneyInput(v.base),
          extra: moneyInput(v.extra),
          deduction: moneyInput(v.deduction),
          version: p?.salary?.version || 0,
        });
      }
      if (action.kind === "calculate") {
        path = "payroll/calculate";
        Object.assign(b, {
          month,
          version: row?.version || 0,
          adviceIds: advice,
        });
      }
      if (action.kind === "decision") {
        path =
          (row?.kind === "PAYROLL" ? "payroll" : "expenses") +
          "/" +
          row?.id +
          "/decision";
        Object.assign(b, {
          version: row?.version,
          action: action.action,
          ...(action.action === "PAY"
            ? { date: v.date, walletId: v.walletId, reference: v.reference }
            : {}),
        });
      }
      if (action.kind === "transfer") {
        path = "transfers";
        Object.assign(b, {
          fromId: v.walletId,
          toId: v.toId,
          amount: moneyInput(v.amount),
          date: v.date,
        });
      }
      if (action.kind === "payment") {
        if (!selected) throw Error("O‘quvchini tanlang.");
        if (allocated > amount)
          throw Error("Taqsimot to‘lov summasidan katta.");
        path = "payments";
        Object.assign(b, {
          studentId: selected.id,
          payerName: v.payerName,
          amount: moneyInput(v.amount),
          date: v.date,
          method:
            v.kind === "CASH"
              ? "CASH"
              : v.kind === "BANK"
                ? "BANK"
                : "TERMINAL",
          walletId: v.walletId,
          reference: v.reference,
          note: "",
          confirmed: true,
          allocations: Object.entries(allocations)
            .filter(([, n]) => n && minorMoney(n) > 0)
            .map(([invoiceId, n]) => ({ invoiceId, amount: moneyInput(n) })),
        });
      }
      if (!path) throw Error("Amal tanlanmagan.");
      await commands.run("/finance/desk/" + path, b);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Amal bajarilmadi.");
    }
  }
  const form = (
    <form className={s.form} onSubmit={submit}>
      {(error || commands.error) && (
        <Notice error>
          {error || commands.error}
          {commands.uncertain && (
            <>
              <p>
                Amal natijasi noma’lum. Ayni so‘rov qayta tekshirilmaguncha
                yangi pul amali ochilmaydi.
              </p>
              <button
                type="button"
                disabled={commands.busy}
                onClick={() => void commands.retry()}
              >
                Ayni so‘rovni qayta tekshirish
              </button>
            </>
          )}
        </Notice>
      )}
      <fieldset
        disabled={locked}
        style={{
          border: 0,
          padding: 0,
          margin: 0,
          minWidth: 0,
          display: "grid",
          gap: 12,
        }}
      >
        {action.kind === "wallet" && (
          <>
            <div className={s.formGrid}>
              {input("name", "Hisob nomi")}
              <label>
                Turi *
                <select
                  value={v.kind}
                  onChange={(e) => update("kind", e.target.value)}
                >
                  <option value="CASH">Naqd kassa</option>
                  <option value="BANK">Bank hisobi</option>
                </select>
              </label>
              {input("opening", "Boshlang‘ich qoldiq", "number")}
              {input("date", "Hisob ochilgan sana", "date")}
              {v.kind==="CASH" && <>
                <label>Naqd kassa limiti (ixtiyoriy)
                  <input type="number" min="0.01" step="0.01" value={v.cashLimit} onChange={e=>update("cashLimit",e.target.value)}/></label>
                <label><input type="checkbox" checked={v.pettyCash==="YES"} onChange={e=>update("pettyCash",e.target.checked?"YES":"NO")}/> Kichik kassa</label>
              </>}
            </div>
            <Notice>
              Boshlang‘ich qoldiq yangi tushum sifatida sanalmaydi. Valyuta:
              UZS.
            </Notice>
          </>
        )}
        {action.kind === "grant" && (
          <>
            <label>
              Kassir *
              <select
                value={v.userId}
                onChange={(e) => update("userId", e.target.value)}
                required
              >
                <option value="">Kassirni tanlang</option>
                {meta.cashiers?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {wallet()}
            <label className={s.check}>
              <input
                type="checkbox"
                checked={v.grantActive !== "NO"}
                onChange={(e) =>
                  update("grantActive", e.target.checked ? "YES" : "NO")
                }
              />
              Hisob bilan ishlash huquqi faol
            </label>
            <Notice>
              Kassir faqat shu hisobdagi kirim va kvitansiyalar bilan ishlaydi.
              Ish haqi ma’lumotlari ochilmaydi.
            </Notice>
          </>
        )}
        {action.kind === "budget" && (
          <div className={s.formGrid}>
            {input("category", "Budjet toifasi")}
            {input("amount", "Oylik budjet summasi", "number")}
          </div>
        )}
        {["salary", "rate"].includes(action.kind) && (
          <>
            <label>
              Xodim *
              <select
                value={v.staffId}
                onChange={(e) => update("staffId", e.target.value)}
                required
              >
                {action.staff?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.position}
                  </option>
                ))}
              </select>
            </label>
            <div className={s.formGrid}>
              {input("base", "Asosiy haq", "number")}
              {action.kind === "rate" ? (
                input("rateMonth", "Amal boshlanish oyi", "month")
              ) : (
                <>
                  {input("extra", "Qo‘shimcha haq", "number")}
                  {input("deduction", "Asoslangan ushlanma", "number")}
                </>
              )}
            </div>
            <Notice>
              {action.kind === "rate" && (
                <>
                  Asosiy stavka bir marta belgilanadi, o‘zgartirilguncha keyingi
                  oylarga olinadi.{" "}
                </>
              )}
              KPI bonusi bu yerga qo‘lda kiritilmaydi. Hisoblashda tasdiqlangan
              KPI tavsiyasi alohida tanlanadi.
            </Notice>
          </>
        )}
        {action.kind === "calculate" && (
          <>
            <Notice>
              {month} uchun saqlangan stavkalardan hisoblanadi. Tasdiqlanmagan
              KPI tavsiyasi qo‘shilmaydi.
            </Notice>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={!advice.length}
                onChange={() => setAdvice([])}
              />
              KPI bonusisiz hisoblash
            </label>
            {action.advice?.map((x) => (
              <label key={x.id} className={s.check}>
                <input
                  type="checkbox"
                  checked={advice.includes(x.id)}
                  onChange={(e) =>
                    setAdvice((old) =>
                      e.target.checked
                        ? [...old, x.id]
                        : old.filter((id) => id !== x.id),
                    )
                  }
                />
                {x.title} · qabul qilingan tavsiya
              </label>
            ))}
          </>
        )}
        {action.kind === "expense" && (
          <>
            <div className={s.formGrid}>
              {input("category", "Xarajat toifasi")}
              {input("recipient", "Qabul qiluvchi")}
              {input("amount", "Summa", "number")}
              {wallet()}
              {input("date", "Sana", "date")}
            </div>
            <label>
              {accountant ? "Hujjat (yuborish uchun majburiy)" : "Ilova (hujjat)"}
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => void file(e.target.files?.[0])}
              />
              <small>PDF yoki surat · 2 MiBgacha · PDF 10 betgacha</small>
              {attachment && (
                <span>
                  {attachment.name} · {Math.ceil(attachment.bytes / 1024)} KB
                </span>
              )}
            </label>
            <Notice>
              So‘rov tasdiqlashga yuborilishi pul chiqimi emas. Chiqim haqiqiy
              to‘lov qayd etilganda yoziladi.
            </Notice>
          </>
        )}
        {action.kind === "decision" && (
          <>
            <div className={s.preview}>
              <strong>
                {deskTitle(row?.kind || "EXPENSE")} · {row?.number || month}
              </strong>
              <p>
                <Cash value={row?.amount || row?.total} />
              </p>
              <Status value={row?.status || ""} />
            </div>
            {action.action === "PAY" && (
              <>
                <div className={s.formGrid}>
                  {wallet()}
                  {input("date", "Haqiqiy to‘lov sanasi", "date")}
                </div>
                {input("reference", "To‘lovni tasdiqlovchi hujjat raqami")}
                <Notice>
                  Bu amal bankdan pul o‘tkazmaydi. Mablag‘ amalda berilgandan
                  keyin qayd eting.
                </Notice>
              </>
            )}
            {action.action === "REOPEN" && (
              <Notice>
                Qayta ochish sababi tarixga yoziladi. To‘langan hisobni qayta
                yopish ikkinchi pul chiqimini yaratmaydi.
              </Notice>
            )}
          </>
        )}
        {action.kind === "transfer" && (
          <>
            <div className={s.formGrid}>
              {wallet("walletId", "Qaysi hisobdan")}
              {wallet("toId", "Qaysi hisobga")}
              {input("amount", "Summa", "number")}
              {input("date", "Sana", "date")}
            </div>
            <Notice>
              Ichki o‘tkazma umumiy tushum yoki xarajatni oshirmaydi.
            </Notice>
          </>
        )}
        {action.kind === "payment" && (
          <>
            <label>
              O‘quvchini qidirish
              <input
                value={v.search}
                onChange={(e) => {
                  update("search", e.target.value);
                  setFindPage(1);
                }}
                placeholder="Ism, familiya yoki kod"
              />
            </label>
            <label>
              O‘quvchi *
              <select
                value={v.studentId}
                onChange={(e) => {
                  update("studentId", e.target.value);
                  setSelected(
                    people.find((p) => p.id === e.target.value) || null,
                  );
                  setAllocations({});
                }}
                required
              >
                <option value="">O‘quvchini tanlang</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.classCode} · {p.studentNo}
                  </option>
                ))}
              </select>
            </label>
            {(findPage > 1 || more) && (
              <div className={s.actions}>
                <button
                  type="button"
                  disabled={findPage <= 1}
                  onClick={() => setFindPage((p) => p - 1)}
                >
                  ‹ Oldingi
                </button>
                <button
                  type="button"
                  disabled={!more}
                  onClick={() => setFindPage((p) => p + 1)}
                >
                  Keyingi →
                </button>
              </div>
            )}
            {selected && (
              <Notice>
                Joriy qarzdorlik:{" "}
                <strong>
                  <Cash value={selected.debt} />
                </strong>{" "}
                · Avans: <Cash value={selected.advance} />
              </Notice>
            )}
            <div className={s.formGrid}>
              {input("payerName", "To‘lovchi")}
              {input("amount", "To‘lov summasi", "number")}
              {input("date", "To‘lov sanasi", "date")}
              <label>
                To‘lov usuli *
                <select
                  value={v.kind}
                  onChange={(e) => update("kind", e.target.value)}
                >
                  <option value="CASH">Naqd</option>
                  <option value="BANK">Bank o‘tkazmasi</option>
                  <option value="TERMINAL">Karta / terminal</option>
                </select>
              </label>
            </div>
            {wallet()}
            {input(
              "reference",
              v.kind === "CASH"
                ? "Hujjat raqami (ixtiyoriy)"
                : "Bank / terminal hujjati",
              "text",
              v.kind !== "CASH",
            )}
            {selected && (
              <div className={s.preview}>
                <div className={s.actions}>
                  <h3>To‘lov taqsimoti</h3>
                  <button type="button" onClick={propose}>
                    Eng eski qarzga taqsimlash
                  </button>
                </div>
                {selected.invoices.map((i: DeskRow) => (
                  <label key={i.id} style={{ marginBottom: 10 }}>
                    {i.number} · qarz <Cash value={i.balance} />
                    <input
                      inputMode="decimal"
                      value={allocations[i.id] || ""}
                      placeholder="0"
                      onChange={(e) =>
                        setAllocations((old) => ({
                          ...old,
                          [i.id]: e.target.value,
                        }))
                      }
                    />
                  </label>
                ))}
                {selected.invoicesHasNext && (
                  <small>
                    Dastlabki 50 ta hisob ko‘rsatilgan. Qolgan pul avans bo‘lib
                    qoladi; keyingi hisoblar moliyaviy kartada ochiladi.
                  </small>
                )}
                <dl>
                  <div>
                    <dt>Hisoblarga taqsimlanadi</dt>
                    <dd>
                      <Cash value={fromMinor(allocated)} />
                    </dd>
                  </div>
                  <div>
                    <dt>Qoladigan qarz</dt>
                    <dd>
                      <Cash
                        value={fromMinor(
                          debt > allocated ? debt - allocated : BigInt(0),
                        )}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>Yangi taqsimlanmagan avans</dt>
                    <dd>
                      <Cash
                        value={fromMinor(
                          amount > allocated ? amount - allocated : BigInt(0),
                        )}
                      />
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </>
        )}
        {reason}
      </fieldset>
      <div className={s.formActions}>
        <button type="button" disabled={locked} onClick={close}>
          Bekor qilish
        </button>
        {action.kind === "expense" ? (
          <>
            <button type="submit" value="DRAFT" disabled={locked}>
              Qoralama
            </button>
            <button
              className={s.primary}
              type="submit"
              value="PENDING"
              disabled={locked}
            >
              Tasdiqlashga yuborish
            </button>
          </>
        ) : (
          <button
            className={action.action === "APPROVE" ? s.success : s.primary}
            type="submit"
            disabled={locked}
          >
            {commands.busy
              ? "Saqlanmoqda…"
              : action.kind === "payment"
                ? "Qabul qilish"
                : action.kind === "calculate"
                  ? "Hisoblash"
                  : action.kind === "decision"
                    ? {
                        APPROVE: "Tasdiqlash",
                        RETURN: "Sabab bilan qaytarish",
                        PAY: "To‘langanini qayd etish",
                        SUBMIT: "Tasdiqlashga yuborish",
                        CLOSE: "Davrni yopish",
                        REOPEN: "Qayta ochish",
                      }[action.action || ""] || "Saqlash"
                    : "Saqlash"}
          </button>
        )}
      </div>
    </form>
  );
  return inline ? (
    <section className={s.card}>
      <h2>{titles[action.kind]}</h2>
      {form}
    </section>
  ) : (
    <DeskDialog
      title={titles[action.kind] || "Moliyaviy amal"}
      subtitle={month + " · UZS"}
      close={() => {
        if (!locked) close();
      }}
    >
      {form}
    </DeskDialog>
  );
}
