"use client";
import { useState } from "react";
import { ParentMeta, ParentFinance } from "@/lib/parent-portal";
import {
  v,
  Header,
  Button,
  Tabs,
  Card,
  Badge,
  Status,
  Table,
  Empty,
  Notice,
  Modal,
  useData,
  Load,
  useAction,
  downloadPersonal,
  fetchDocument,
  saveBlob,
  money,
  shortDate,
  fullDate,
  monthName,
  Pager,
  MoneyLines,
  names,
} from "./parent-reference-ui";
function cents(s: string) {
  return /^-?\d+(\.\d{1,2})?$/.test(s)
    ? BigInt(s.replace("-", "").split(".")[0]) *
        BigInt(100) *
        BigInt(s.startsWith("-") ? -1 : 1) +
        BigInt((s.split(".")[1] ?? "").padEnd(2, "0")) *
          BigInt(s.startsWith("-") ? -1 : 1)
    : BigInt(0);
}
function decimal(n: bigint) {
  const sign = n < BigInt(0) ? "-" : "";
  if (n < BigInt(0)) n = -n;
  return (
    sign + n / BigInt(100) + "." + String(n % BigInt(100)).padStart(2, "0")
  );
}
function sum(lines: unknown, key: string) {
  return decimal(
    Array.isArray(lines)
      ? lines.reduce(
          (total: bigint, line: unknown) =>
            line && typeof line === "object" && key in line
              ? total + cents(String((line as Record<string, unknown>)[key]))
              : total,
          BigInt(0),
        )
      : BigInt(0),
  );
}
function Receipt({
  item,
  child,
  onClose,
}: {
  item: ParentFinance["funding"][number];
  child: ParentMeta["children"][number];
  onClose: () => void;
}) {
  const action = useAction();
  async function share() {
    const blob = await fetchDocument("/parent-portal/receipt", {
        studentId: child.id,
        id: item.id,
        kind: "receipt",
        reason: "Shaxsiy to‘lov kvitansiyasini olish",
      }),
      file = new File([blob], "kvitansiya.pdf", { type: "application/pdf" });
    if (navigator.canShare?.({ files: [file] }))
      await navigator.share({
        files: [file],
        title: "Kvitansiya " + item.receiptNumber,
      });
    else saveBlob(blob, "kvitansiya.pdf");
  }
  return (
    <Modal
      compact
      title={"Kvitansiya № " + (item.receiptNumber || "—")}
      subtitle={
        item.reversed ? "To‘lov bekor qilingan" : "To‘lov qabul qilindi"
      }
      onClose={onClose}
      busy={action.busy}
    >
      <div className={v.checkMark}>{item.reversed ? "×" : "✓"}</div>
      {[
        ["Sana", fullDate(item.date)],
        ["Summa", money(item.amount)],
        ["To‘lov turi", names[item.method] ?? item.method],
        [
          "Davr",
          item.periods?.map(monthName).join(", ") || "Avans / ajratilmagan",
        ],
        ["O‘quvchi", child.name + " · " + (child.class?.code ?? "")],
        ...(cents(item.returned) > BigInt(0)
          ? [["Qaytarilgan", money(item.returned)]]
          : []),
      ].map(([k, val]) => (
        <div className={v.fact} key={k}>
          <span>{k}</span>
          <strong>{val}</strong>
        </div>
      ))}
      {action.error && <Notice tone="red">{action.error}</Notice>}
      <footer>
        <Button disabled={action.busy} onClick={() => void action.run(share)}>
          Ulashish
        </Button>
        <Button
          primary
          disabled={action.busy}
          onClick={() =>
            void action.run(() =>
              downloadPersonal("receipt", child.id, { id: item.id }),
            )
          }
        >
          PDF yuklab olish
        </Button>
      </footer>
    </Modal>
  );
}
export function ParentFinancePage({ meta }: { meta: ParentMeta }) {
  const child = meta.children.find((c) => c.id === meta.childId)!,
    [tab, setTab] = useState("account"),
    [page, setPage] = useState(1),
    [receipt, setReceipt] = useState<ParentFinance["funding"][number] | null>(
      null,
    ),
    [pay, setPay] = useState(false),
    [contractId, setContractId] = useState(""),
    d = useData<ParentFinance>(
      "/parent-portal/finance?studentId=" + child.id + "&page=" + page,
    ),
    action = useAction();
  const invoice =
      d.data?.invoices.find((i) => i.period === meta.today.slice(0, 7)) ??
      d.data?.invoices.find((i) => cents(i.balance) > BigInt(0)) ??
      d.data?.invoices[0],
    contract =
      d.data?.contracts.find((c) => c.id === contractId) ??
      d.data?.contracts.find((c) => c.status === "ACTIVE") ??
      d.data?.contracts[0],
    contractInvoice = d.data?.invoices.find(
      (i) => i.contractId === contract?.id,
    ),
    previousDebt =
      d.data && invoice
        ? decimal(
            cents(d.data.balance.debt) > cents(invoice.balance)
              ? cents(d.data.balance.debt) - cents(invoice.balance)
              : BigInt(0),
          )
        : d.data?.balance.debt;
  const history = (recent = false) => (
    <Table
      heads={[
        "Sana",
        "Davr",
        "Summa",
        "Turi",
        ...(recent ? [] : ["Kvitansiya"]),
        "",
      ]}
    >
      {d.data?.funding.slice(0, recent ? 3 : undefined).map((f) => (
        <tr key={f.id}>
          <td>{shortDate(f.date)}</td>
          <td>{f.periods?.map(monthName).join(", ") || "Avans"}</td>
          <td>
            {money(f.amount)}
            {f.reversed && <small>Bekor qilingan</small>}
          </td>
          <td>{names[f.method] ?? f.method}</td>
          {!recent && <td>№ {f.receiptNumber || "—"}</td>}
          <td>
            <Button onClick={() => setReceipt(f)}>
              {recent ? "Kvitansiya" : "Ochish"}
            </Button>
          </td>
        </tr>
      ))}
    </Table>
  );
  return (
    <div className={v.page}>
      <Header
        title="To‘lovlar"
        subtitle={`${child.name} · ${child.class?.code ?? ""}`}
        actions={
          tab === "account" ? (
            <>
              <Button onClick={() => setTab("contract")}>Shartnoma</Button>
              <Button
                primary
                disabled={!invoice || cents(invoice.balance) <= BigInt(0)}
                onClick={() => setPay(true)}
              >
                To‘lash
              </Button>
            </>
          ) : tab === "contract" ? (
            <Button
              disabled={action.busy || !contract}
              onClick={() =>
                void action.run(() =>
                  downloadPersonal("contract", child.id, { id: contract?.id }),
                )
              }
            >
              Shartnomani yuklab olish (PDF)
            </Button>
          ) : (
            <Button
              disabled={action.busy}
              onClick={() =>
                void action.run(() =>
                  downloadPersonal("finance", child.id, { page }),
                )
              }
            >
              ↓ PDF
            </Button>
          )
        }
      />
      <Tabs
        items={[
          ["account", "Hisob"],
          ["history", "To‘lovlar tarixi"],
          ["contract", "Shartnoma"],
        ]}
        value={tab}
        onChange={setTab}
      />
      {action.error && <Notice tone="red">{action.error}</Notice>}
      <Load {...d} />
      {d.data && (
        <>
          {tab === "account" && (
            <>
              <div className={v.two}>
                <Card
                  title={invoice ? monthName(invoice.period) : "Oylik to‘lov"}
                >
                  {invoice ? (
                    <>
                      <div className={v.amount}>
                        <p>To‘lash kerak</p>
                        <strong>{money(invoice.balance)}</strong>
                        <Badge
                          tone={
                            cents(invoice.balance) > BigInt(0)
                              ? "amber"
                              : "green"
                          }
                        >
                          {cents(invoice.balance) > BigInt(0)
                            ? "Muddat: " + fullDate(invoice.dueDate)
                            : "To‘langan ✓"}
                        </Badge>
                      </div>
                      <div className={v.fact}>
                        <span>Tarif</span>
                        <strong>{money(sum(invoice.lines, "base"))}</strong>
                      </div>
                      <div className={v.fact}>
                        <span>Chegirma</span>
                        <strong>
                          −{money(sum(invoice.lines, "discount"))}
                        </strong>
                      </div>
                      <div className={v.fact}>
                        <span>Boshqa hisoblar qarzi</span>
                        <strong>{money(previousDebt)}</strong>
                      </div>
                      {cents(invoice.paid) > BigInt(0) && (
                        <div className={v.fact}>
                          <span>Shu hisobga to‘langan</span>
                          <strong>{money(invoice.paid)}</strong>
                        </div>
                      )}
                    </>
                  ) : (
                    <Empty>Hisob hali chiqarilmagan.</Empty>
                  )}
                </Card>
                <Card title="To‘lovlar tarixi">
                  {history(true)}
                  {!d.data.funding.length && (
                    <Empty>To‘lovlar topilmadi.</Empty>
                  )}
                </Card>
              </div>
              <Notice>
                Karta raqami tizimda ko‘rsatilmaydi. Boshqa oilalar ma’lumoti
                sizga ko‘rinmaydi.
              </Notice>
            </>
          )}
          {tab === "history" && (
            <Card title="Barcha to‘lovlar">
              {history()}
              {!d.data.funding.length && <Empty />}
              <Pager
                page={page}
                hasNext={d.data.fundingHasNext}
                setPage={setPage}
              />
            </Card>
          )}
          {tab === "contract" && (
            <>
              {d.data.contracts.length > 1 && (
                <select
                  aria-label="Shartnoma"
                  value={contract?.id ?? ""}
                  onChange={(e) => setContractId(e.target.value)}
                >
                  {d.data.contracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.number}
                    </option>
                  ))}
                </select>
              )}
              {contract ? (
                <div className={v.two}>
                  <Card title={"Shartnoma № " + contract.number}>
                    <div className={v.fact}>
                      <span>O‘quvchi</span>
                      <strong>
                        {child.name} · {child.class?.code}
                      </strong>
                    </div>
                    <div className={v.fact}>
                      <span>O‘quv yili</span>
                      <strong>{contract.academicYear ?? "—"}</strong>
                    </div>
                    <div className={v.fact}>
                      <span>Holat</span>
                      <Status value={contract.status} />
                    </div>
                    {contractInvoice ? (
                      <>
                        <div className={v.fact}>
                          <span>Tarif</span>
                          <strong>
                            {money(sum(contractInvoice.lines, "base"))} / oy
                          </strong>
                        </div>
                        <div className={v.fact}>
                          <span>Chegirma</span>
                          <strong>
                            {money(sum(contractInvoice.lines, "discount"))}
                          </strong>
                        </div>
                        <div className={v.fact}>
                          <span>Oylik to‘lov</span>
                          <strong>{money(contractInvoice.net)}</strong>
                        </div>
                      </>
                    ) : (
                      <Empty>Tarif tafsiloti birinchi hisobda ko‘rinadi.</Empty>
                    )}
                  </Card>
                  <Card title="To‘lov jadvali">
                    <Table heads={["Oy", "Holat"]}>
                      {contract.terms?.billMonths.map((month) => {
                        const i = d.data!.invoices.find(
                          (i) =>
                            i.contractId === contract.id && i.period === month,
                        );
                        return (
                          <tr key={month}>
                            <td>{monthName(month)}</td>
                            <td>
                              {i ? (
                                <Badge
                                  tone={
                                    cents(i.balance) <= BigInt(0)
                                      ? "green"
                                      : i.dueDate < meta.today
                                        ? "red"
                                        : "amber"
                                  }
                                >
                                  {cents(i.balance) <= BigInt(0)
                                    ? "to‘landi"
                                    : fullDate(i.dueDate) + " gacha"}
                                </Badge>
                              ) : (
                                <Badge>kutilmoqda</Badge>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </Table>
                    {!contract.terms?.billMonths.length && <Empty />}
                  </Card>
                </div>
              ) : (
                <Card>
                  <Empty>Shartnoma topilmadi.</Empty>
                </Card>
              )}
            </>
          )}
          {tab !== "history" && (
            <Pager page={page} hasNext={d.data.hasNext} setPage={setPage} />
          )}
        </>
      )}
      {receipt && (
        <Receipt
          item={receipt}
          child={child}
          onClose={() => setReceipt(null)}
        />
      )}
      {pay && invoice && (
        <Modal
          title="To‘lash"
          subtitle={monthName(invoice.period)}
          onClose={() => setPay(false)}
        >
          <div className={v.amount}>
            <p>To‘lanadigan summa</p>
            <strong>{money(invoice.balance)}</strong>
          </div>
          <div className={v.fact}>
            <span>Hisob</span>
            <strong>{invoice.number}</strong>
          </div>
          <div className={v.fact}>
            <span>O‘quvchi</span>
            <strong>{child.name}</strong>
          </div>
          <Notice>
            To‘lovni maktab kassasi yoki maktab ko‘rsatgan to‘lov usuli orqali
            amalga oshiring. Maktab to‘lovni qabul qilgach, kvitansiya shu
            sahifada chiqadi.
          </Notice>
          <footer>
            <Button primary onClick={() => setPay(false)}>
              Tushunarli
            </Button>
          </footer>
        </Modal>
      )}
    </div>
  );
}
