"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { FinanceCommands } from "@/lib/finance-commands";
import { deskPost, civil, deskDownload } from "@/lib/finance-desk";
import { Cash, DeskDialog, Notice, Status } from "./finance-studio-ui";
import s from "./finance-studio.module.css";

const base = "/finance/desk";
const message = (e: unknown) => e instanceof Error ? e.message : "Amal bajarilmadi.";
type Installment = { id: number; due: string; amount: string };
type Plan = { installments: Pick<Installment, "due" | "amount">[]; total: string; createdAt: string };
export type CashierCase = { walletId: string; sourceId?: string; label: string };

function useCommand(saved: () => void) {
  const [, render] = useState(0);
  const completed = useRef(saved);
  useEffect(() => { completed.current = saved; }, [saved]);
  return useMemo(() => new FinanceCommands((path, body) => api(path, deskPost(body)), () => render(n => n + 1), () => completed.current()), []);
}
function ErrorNotice({ command }: { command: FinanceCommands }) {
  return command.error && <Notice error>{command.error} {command.uncertain && <button type="button" disabled={command.busy}
    onClick={() => void command.retry()}>Qayta tekshirish</button>}</Notice>;
}

export function PaymentPlanDialog({ id, name, close, saved }: { id: string; name: string; close: () => void; saved: () => void }) {
  const [rows, setRows] = useState<Installment[]>([{ id: 1, due: "", amount: "" }]);
  const [nextId, setNextId] = useState(2);
  const [reason, setReason] = useState("");
  const [plan, setPlan] = useState<Plan | null>();
  const [error, setError] = useState("");
  const cmd = useCommand(saved);
  useEffect(() => {
    const c = new AbortController();
    api<{ plan: Plan | null }>(base + "/payment-plans/" + id, { signal: c.signal }).then(r => setPlan(r.plan))
      .catch(e => { if (!c.signal.aborted) setError(message(e)); });
    return () => c.abort();
  }, [id]);
  return <DeskDialog title="To‘lov rejasi" subtitle={name} close={() => { if (!cmd.blocked) close(); }}>
    {error && <Notice error>{error}</Notice>}
    {plan && <Notice>Oxirgi kelishuv · {civil(plan.createdAt)} · <Cash value={plan.total}/>
      <ul>{plan.installments.map(row => <li key={row.due}>{civil(row.due)} · <Cash value={row.amount}/></li>)}</ul>
    </Notice>}
    <form className={s.form} onSubmit={e => {
      e.preventDefault();
      void cmd.run(base + "/payment-plans", { studentId: id, reason, installments: rows.map(({ due, amount }) => ({ due, amount })) });
    }}>
      <fieldset disabled={cmd.blocked || plan === undefined}>
        {rows.map((row, index) => <div key={row.id} className={s.actions}>
          <label>{index + 1}-to‘lov sanasi<input type="date" required value={row.due} onChange={e => setRows(v => v.map(x => x.id === row.id ? {...x, due:e.target.value} : x))}/></label>
          <label>Summa (so‘m)<input inputMode="decimal" required pattern="[0-9]{1,10}(\.[0-9]{1,2})?" value={row.amount}
            onChange={e => setRows(v => v.map(x => x.id === row.id ? {...x, amount:e.target.value} : x))}/></label>
          {rows.length > 1 && <button type="button" onClick={() => setRows(v => v.filter(x => x.id !== row.id))}>Qatorni olib tashlash</button>}
        </div>)}
        <button type="button" disabled={rows.length >= 24} onClick={() => {
          setRows(v => [...v, { id: nextId, due: "", amount: "" }]);setNextId(v => v + 1);
        }}>Bo‘lib to‘lash sanasini qo‘shish</button>
        <label>Kelishuv izohi<textarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}/></label>
      </fieldset>
      <ErrorNotice command={cmd}/>
      <div className={s.formActions}><button type="button" disabled={cmd.blocked} onClick={close}>Yopish</button>
        <button className={s.primary} disabled={cmd.blocked || plan === undefined}>Kelishuvni saqlash</button></div>
    </form>
  </DeskDialog>;
}
export function CashierCaseDialog({ request, close, saved }: { request: CashierCase; close: () => void; saved: () => void }) {
  const [reason, setReason] = useState("");
  const [difference, setDifference] = useState("");
  const cmd = useCommand(saved);
  return <DeskDialog title={request.sourceId ? "To‘lovni bekor qilish so‘rovi" : "Kassa farqi so‘rovi"} subtitle={request.label}
    close={() => { if (!cmd.blocked) close(); }}>
    <form className={s.form} onSubmit={e => {
      e.preventDefault();
      void cmd.run(base + "/cashier-reviews", { walletId: request.walletId, reason,
        ...(request.sourceId ? {kind:"PAYMENT_REVERSAL",sourceId:request.sourceId} : {kind:"CASH_DIFFERENCE",difference}) });
    }}>
      <fieldset disabled={cmd.blocked}>
        {!request.sourceId && <label>Aniqlangan farq (so‘m)<input required inputMode="decimal" pattern="-?[0-9]{1,10}(\.[0-9]{1,2})?" value={difference} onChange={e => setDifference(e.target.value)}/></label>}
        <label>Izoh<textarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}/></label>
      </fieldset>
      <ErrorNotice command={cmd}/>
      <div className={s.formActions}><button type="button" disabled={cmd.blocked} onClick={close}>Yopish</button>
        <button className={s.primary} disabled={cmd.blocked}>Buxgalterga yuborish</button></div>
    </form>
  </DeskDialog>;
}

type Review = { id: string; kind: string; status: string; reason: string; decisionReason: string | null;
  author: string; wallet: string; receiptNumber: string | null; difference: string | null; createdAt: string };
export function AccountantIncoming() {
  const [rows, setRows] = useState<Review[]>();
  const [revision, refresh] = useState(0);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Review | null>(null);
  useEffect(() => {
    const c = new AbortController();
    api<Review[]>(base + "/cashier-reviews", { signal: c.signal }).then(setRows)
      .catch(e => { if (!c.signal.aborted) setError(message(e)); });
    return () => c.abort();
  }, [revision]);
  return <section className={s.studio}><div className={s.card}><h2>Menga kelgan so‘rovlar</h2>
    {error && <Notice error>{error}</Notice>}
    <div className={s.tableWrap}><table className={s.table}><thead><tr><th>So‘rov</th><th>Kassir</th><th>Sana</th><th>Holat</th><th>Amal</th></tr></thead>
      <tbody>{rows?.map(row => <tr key={row.id}><td><strong>{row.kind === "PAYMENT_REVERSAL" ? "To‘lovni bekor qilish" : "Kassa farqi"}</strong>
        <small>{row.wallet} · {row.receiptNumber ?? row.difference}</small></td><td>{row.author}</td><td>{civil(row.createdAt)}</td>
        <td><Status value={row.status}/></td><td><button onClick={() => setSelected(row)}>Ko‘rish</button></td></tr>)}</tbody></table></div>
    {rows && !rows.length && <p>So‘rovlar mavjud emas.</p>}
    {selected && <ReviewDialog key={selected.id} row={selected} close={() => setSelected(null)} saved={() => {
      setSelected(null); refresh(n => n + 1);
    }}/>}
  </div></section>;
}
function ReviewDialog({ row, close, saved }: { row: Review; close: () => void; saved: () => void }) {
  const [reason, setReason] = useState("");
  const cmd = useCommand(saved);
  return <DeskDialog title={row.kind === "PAYMENT_REVERSAL" ? "To‘lovni bekor qilish" : "Kassa farqi"} subtitle={row.author + " · " + row.wallet}
    close={() => { if (!cmd.blocked) close(); }}>
    <Notice>{row.reason}</Notice>
    {row.status !== "PENDING" ? <p>{row.decisionReason}</p> : <form className={s.form} onSubmit={e => {
      e.preventDefault();
      const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      if (submitter) void cmd.run(base + "/cashier-reviews/" + row.id + "/resolve", { reason, action: submitter.value });
    }}>
      <label>Qaror izohi<textarea required minLength={5} maxLength={300} disabled={cmd.blocked} value={reason} onChange={e => setReason(e.target.value)}/></label>
      <ErrorNotice command={cmd}/>
      <div className={s.formActions}><button type="submit" value="RETURN" disabled={cmd.blocked}>Qaytarish</button>
        <button className={s.primary} type="submit" value="APPROVE" disabled={cmd.blocked}>Tasdiqlash</button></div>
    </form>}
  </DeskDialog>;
}

export function AccountantExportDialog({ path, file, initial, close, waiting }: {
  path: string; file: string; initial?: { reason: string; format: string }; close: () => void;
  waiting: (value: { reason: string; format: string } | undefined) => void;
}) {
  const [reason, setReason] = useState(initial?.reason ?? "");
  const [format, setFormat] = useState(initial?.format ?? "XLSX");
  const [pending, setPending] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const held = useRef(false);
  async function submit() {
    if (held.current) return;
    held.current = true; setBusy(true); setError("");
    try {
      await deskDownload(path + "&format=" + format, file + (format === "PDF" ? ".pdf" : ".xlsx"), reason.trim());
      waiting(undefined);
      close();
    } catch (e) {
      if (e instanceof ApiError && e.code === "SECURITY_APPROVAL_REQUIRED") {
        setPending(true);
        waiting({ reason: reason.trim(), format });
      } else setError(message(e));
    } finally { held.current = false; setBusy(false); }
  }
  return <DeskDialog title="Eksport" subtitle="Tasdiqlangan moliya hisoboti" close={() => { if (!busy) close(); }}>
    <form className={s.form} onSubmit={e => { e.preventDefault();void submit(); }}>
      <fieldset disabled={busy || pending}>
        <label>Format<select value={format} onChange={e => setFormat(e.target.value)}><option value="XLSX">Excel</option><option value="PDF">PDF</option></select></label>
        <label>Sabab<textarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}/></label>
      </fieldset>
      <Notice>{pending ? "Eksport so‘rovi saqlandi. Direktor tasdiqlagach, shu yerda faylni yuklab oling."
        : "Eksport direktorga tasdiqlash uchun yuboriladi."}</Notice>
      {error && <Notice error>{error}</Notice>}
      <div className={s.formActions}><button type="button" disabled={busy} onClick={close}>Yopish</button>
        <button className={s.primary} disabled={busy || reason.trim().length < 5}>{pending ? "Yuklab olish" : "Direktorga yuborish"}</button></div>
    </form>
  </DeskDialog>;
}

type ExportRequest = { id: string; state: string; reason: string; createdAt: string; expiresAt: string;
  rows: number | null; format?: string; download?: string };

export function AccountantExportHistory() {
  const [rows, setRows] = useState<ExportRequest[]>([]);
  const [revision, refresh] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const held = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    api<ExportRequest[]>(base + "/accountant-exports", { signal: controller.signal }).then(setRows)
      .catch(e => { if (!controller.signal.aborted) setError(message(e)); });
    return () => controller.abort();
  }, [revision]);
  async function download(row: ExportRequest) {
    if (held.current || !row.download || !/^\/finance\/desk\/(?:export|statements)\//.test(row.download)) return;
    held.current = true; setBusy(true); setError("");
    try {
      await deskDownload(row.download, "moliya." + (row.format === "PDF" ? "pdf" : "xlsx"), row.reason);
      refresh(n => n + 1);
    } catch(e) { setError(message(e)); }
    finally { held.current = false; setBusy(false); }
  }
  return <section className={s.studio}><div className={s.card}>
    <div className={s.actions}><h2>Eksport so‘rovlari</h2><button type="button" disabled={busy} onClick={() => refresh(n => n + 1)}>Yangilash</button></div>
    {error && <Notice error>{error}</Notice>}
    <div className={s.tableWrap}><table className={s.table}>
      <thead><tr><th>Sana</th><th>Sabab</th><th>Qatorlar</th><th>Holat</th><th>Amal</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}><td>{civil(row.createdAt)}</td><td>{row.reason}</td><td>{row.rows ?? "—"}</td>
        <td><Status value={row.state} label={row.state === "COMPLETED" ? "Yuklangan" : Date.parse(row.expiresAt) <= Date.now() ? "Muddati tugagan" : undefined}/></td>
        <td>{row.download && <button type="button" disabled={busy} onClick={() => void download(row)}>Yuklab olish</button>}</td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && <p>Eksport so‘rovlari yo‘q.</p>}
  </div></section>;
}
