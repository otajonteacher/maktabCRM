'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { civil, deskDownload, deskPost } from '@/lib/finance-desk';
import { Cash } from './finance-studio-ui';
import base from './accountant-workspace.module.css';
import s from './cashier-workspace.module.css';

const endpoint='/finance/desk/cashier';
const kindLabels={SALARY:'Ish haqi',ADVANCE:'Xarid avansi',REFUND:'To‘lov qaytarish'};
type Kind=keyof typeof kindLabels;
type Option={id:string;name:string};
type Options={people:Option[];cashiers:Option[];wallets:Option[];sources:Option[];grants:{walletId:string;userId:string}[];hasNext:boolean};
type Payout={id:string;number:string;kind:Kind;recipient:string;status:string;amount:string;reason:string;dueAt?:string|null;paidAt?:string|null;confirmedAt?:string|null;spent?:string|null};
const statuses:Record<string,string>={DIRECTOR:'Direktor tasdig‘ida',READY:'Oluvchi tasdig‘i kutilmoqda',CONFIRMED:'Oluvchi tasdiqladi',
  PAID:'Berilgan',SETTLED:'Hisobot yopilgan',RETURNED:'Qaytarilgan'};
const errorText = (e:unknown)=>e instanceof Error?e.message:'Amal bajarilmadi.';

export function CashierPayoutList({kind,walletId,openShift,onSaved}:{kind:Kind;walletId:string;openShift:boolean;onSaved:()=>void}) {
  const [data,setData]=useState<Payout[]>();
  const [tab,setTab]=useState('open');
  const [page,setPage]=useState(1);
  const [next,setNext]=useState(false);
  const [revision,refresh]=useState(0);
  const [selected,select]=useState<Payout>();
  const [error,setError]=useState('');
  useEffect(()=>{
    const c=new AbortController();setError('');
    api<{items:Payout[];hasNext:boolean}>(endpoint+'/payouts?'+new URLSearchParams({kind,walletId,page:String(page)}),{signal:c.signal})
      .then(d=>{if(!c.signal.aborted){setData(d.items);setNext(d.hasNext);}})
      .catch(e=>{if(!c.signal.aborted)setError(errorText(e));});
    return ()=>c.abort();
  },[kind,walletId,page,revision]);
  const tabs=kind==='ADVANCE'?[['open','Xarid so‘rovlari'],['paid','Hisobot kutilmoqda'],['closed','Yopilgan']]:
    [['open',kind==='SALARY'?'Berilishi kerak':'Qaytarilishi kerak'],['paid',kind==='SALARY'?'Berilgan':'Qaytarilgan'],['closed','Bekor qilingan']];
  const rows=data?.filter(row=>tab==='open'?['READY','CONFIRMED'].includes(row.status):
    tab==='paid'?row.status==='PAID':['SETTLED','RETURNED'].includes(row.status));
  return <section className={s.panel}>
    <div className={s.tools}>{tabs.map(([value,label])=><button key={value} className={base.button} aria-pressed={tab===value}
      onClick={()=>setTab(value)}>{label}</button>)}<button className={base.button} onClick={()=>refresh(n=>n+1)}>Yangilash</button>
      {kind==='SALARY'&&<button className={base.button} onClick={()=>window.print()}>Vedomostni chop etish</button>}</div>
    {error&&<p className="alert error" role="alert">{error}</p>}
    <div className={s.table}><table><thead><tr><th>Oluvchi</th><th>Izoh</th><th>Summa</th><th>Holat</th><th>Amal</th></tr></thead>
      <tbody>{rows?.map(row=><tr key={row.id}><td>{row.recipient}</td><td>{row.reason}</td><td><Cash value={row.amount}/></td>
        <td>{statuses[row.status]}{row.dueAt&&row.status==='PAID'&&<small> · {civil(row.dueAt)}</small>}</td>
        <td><div className={base.actions}>
          <button className={base.button} onClick={()=>select(row)}>{row.status==='PAID'&&kind==='ADVANCE'?'Hisobotni yopish':'Ochish'}</button>
          {['PAID','SETTLED'].includes(row.status)&&<button className={base.button} onClick={()=>void deskDownload(endpoint+'/payouts/'+row.id+'/document','chiqim-orderi.pdf')
            .catch(e=>setError(errorText(e)))}>Order PDF</button>}
        </div></td>
      </tr>)}</tbody></table></div>
    {data&&!rows?.length&&<p>Tanlangan holatda topshiriq yo‘q.</p>}
    {(page>1||next)&&<div className={s.tools}><button className={base.button} disabled={page===1} onClick={()=>setPage(v=>v-1)}>Oldingi</button>
      <button className={base.button} disabled={!next} onClick={()=>setPage(v=>v+1)}>Keyingi</button></div>}
    {selected&&<CashierPayoutDialog key={selected.id} row={selected} openShift={openShift} close={()=>select(undefined)}
      saved={()=>{select(undefined);refresh(n=>n+1);onSaved();}}/>}
  </section>;
}

function CashierPayoutDialog({row,openShift,close,saved}:{row:Payout;openShift:boolean;close:()=>void;saved:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [reason,setReason]=useState('');
  const [spent,setSpent]=useState('');
  const [file,setFile]=useState<File>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const retry=useRef({body:'',key:''});
  const attachment=useRef<{id:string;file:File}>(undefined);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const settle=row.kind==='ADVANCE'&&row.status==='PAID';
  const payable=row.status==='CONFIRMED';
  const left=Math.round((Number(row.amount)-Number(spent))*100)/100;
  async function submit(e:FormEvent) {
    e.preventDefault();
    if(busy||!openShift||(!settle&&!payable))return;
    setBusy(true);setError('');
    try {
      const body:Record<string,string>={reason};
      if(settle) {
        if(!file)return;
        if(attachment.current?.file!==file) {
          const form=new FormData();form.set('file',file);
          const result=await api<{id:string}>(endpoint+'/attachments',{method:'POST',body:form});
          attachment.current={id:result.id,file};
        }
        body.spent=spent;body.attachmentId=attachment.current.id;
      }
      const serialized=JSON.stringify(body);
      if(retry.current.body!==serialized)retry.current={body:serialized,key:crypto.randomUUID()};
      await api(endpoint+'/payouts/'+row.id+(settle?'/settle':'/pay'),deskPost({...body,key:retry.current.key}));
      saved();
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  return <dialog className={s.modal} ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <h2>{settle?'Avans hisobotini yopish':kindLabels[row.kind]+' · '+row.recipient}</h2>
    <p>Summa <Cash value={row.amount}/></p>
    <p>{statuses[row.status]}</p>
    {row.status==='READY'&&<div className={s.panel}><p>Oluvchi o‘z qurilmasida, shaxsiy hisobiga kirib pulni olganini tasdiqlaydi.</p>
      <button className={base.button} onClick={()=>void navigator.clipboard.writeText(new URL('/account/cash-confirm',location.origin).href)
        .catch(()=>setError('Havolani nusxalash amalga oshmadi.'))}>Tasdiq sahifasi havolasini nusxalash</button></div>}
    {(settle||payable)&&<form className={s.form} onSubmit={submit}>
      {settle&&<><div className={s.split}><label>Chek bo‘yicha sarflangan summa
        <input type="number" min="0" max={row.amount} step="0.01" required value={spent} onChange={e=>setSpent(e.target.value)}/></label>
        <div><span>Qaytariladigan qoldiq</span><p><Cash value={left}/></p></div></div>
        <label>Chek<input required type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e=>setFile(e.target.files?.[0])}/></label></>}
      <label>Izoh<textarea minLength={5} maxLength={300} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
      {!openShift&&<p>Avval smena oching.</p>}
      <button className={base.button+' '+base.primary} disabled={busy||!openShift}>{settle?'Hisobotni yopish va qoldiqni qabul qilish':'Naqd berilganini qayd etish'}</button>
    </form>}
    {error&&<p className="alert error" role="alert">{error}</p>}
    <div className={s.tools}><button className={base.button} onClick={close} disabled={busy}>Yopish</button></div>
  </dialog>;
}

export function CashPayoutManagement({director=false}:{director?:boolean}) {
  const [kind,setKind]=useState<Kind>('ADVANCE');
  const [options,setOptions]=useState<Options>();
  const [rows,setRows]=useState<Payout[]>([]);
  const [wallet,setWallet]=useState('');
  const [cashier,setCashier]=useState('');
  const [recipient,setRecipient]=useState('');
  const [source,setSource]=useState('');
  const [reason,setReason]=useState('');
  const [amount,setAmount]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [revision,refresh]=useState(0);
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState<Payout>();
  const retry=useRef({fingerprint:'',key:''});
  const [alerts,setAlerts]=useState<{
    handover:{id:string;number:string;amount:string;status:string}[];
    differences:{id:string;difference:string;status:string}[];
    overdue:{id:string;recipientName:string;amount:string;dueAt:string}[];
  }>();
  useEffect(()=>{
    const control=new AbortController();
    setError('');
    const query=new URLSearchParams({kind,page:String(page)});
    api<{items:Payout[]}>(endpoint+'/payouts?'+query,{signal:control.signal}).then(d=>setRows(d.items)).catch(e=>{if(!control.signal.aborted)setError(errorText(e));});
    if(!director) api<Options>(endpoint+'/payout-options?'+query,{signal:control.signal}).then(setOptions).catch(e=>{if(!control.signal.aborted)setError(errorText(e));});
    if(director)api<NonNullable<typeof alerts>>(endpoint+'/alerts',{signal:control.signal}).then(setAlerts)
      .catch(e=>{if(!control.signal.aborted)setError(errorText(e));});
    return ()=>control.abort();
  },[director,kind,page,revision]);
  async function act(e:FormEvent) {
    e.preventDefault();
    if(busy)return;
    setBusy(true);setError('');
    try {
      const result=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value;
      const path=selected?endpoint+'/payouts/'+selected.id+'/resolve':endpoint+'/payouts/assign';
      const body=selected?{reason,result}:{kind,walletId:wallet,cashierId:cashier,
        recipientId:recipient,reason,...(kind==='ADVANCE'?{amount}:{sourceId:source})};
      const fingerprint=path+JSON.stringify(body);
      if(retry.current.fingerprint!==fingerprint) retry.current={fingerprint,key:crypto.randomUUID()};
      await api(path,deskPost({...body,key:retry.current.key}));
      retry.current={fingerprint:'',key:''};
      setSelected(undefined);setReason('');refresh(n=>n+1);
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  return <section className={s.panel}><h2>{director?'Direktor tasdig‘idagi naqd avanslar':'Kassirga naqd chiqim topshirig‘i'}</h2>
    {error&&<p role="alert" className="alert error">{error}</p>}
    {!director&&options&&!selected&&<form className={s.form} onSubmit={act}>
      <div className={s.split}><label>Turi<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setSource('');setRecipient('');setPage(1);}}>
        {Object.entries(kindLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>Naqd kassa<select value={wallet} required onChange={e=>{setWallet(e.target.value);setCashier('');}}>
          <option value="">Tanlang</option>{options.wallets.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label>Kassir<select value={cashier} required onChange={e=>setCashier(e.target.value)}><option value="">Tanlang</option>
          {options.cashiers.filter(p=>options.grants.some(g=>g.walletId===wallet&&g.userId===p.id)).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label>Oluvchi<select value={recipient} required onChange={e=>setRecipient(e.target.value)}><option value="">Tanlang</option>
          {options.people.filter(p=>p.id!==cashier).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        {kind==='ADVANCE'?<label>Avans summasi<input type="number" min="0.01" max="9999999999" step="0.01" value={amount} required onChange={e=>setAmount(e.target.value)}/></label>:
          <label>{kind==='REFUND'?'Tasdiqlangan qaytarish':'Tasdiqlangan vedomost'}<select value={source} required onChange={e=>setSource(e.target.value)}>
            <option value="">Tanlang</option>{options.sources.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
      </div>
      <label>Asos<textarea value={reason} required minLength={5} maxLength={300} onChange={e=>setReason(e.target.value)}/></label>
      <div className={s.tools}><button className={base.button+' '+base.primary} disabled={busy}>Topshiriq yaratish</button>
        <button type="button" className={base.button} disabled={page===1} onClick={()=>setPage(v=>v-1)}>Oldingi oluvchilar</button>
        <button type="button" className={base.button} disabled={!options.hasNext} onClick={()=>setPage(v=>v+1)}>Keyingi oluvchilar</button></div>
    </form>}
    {selected&&<form className={s.form} onSubmit={act}><p>{selected.recipient} · <Cash value={selected.amount}/> · {selected.reason}</p>
      <label>Qaror izohi<textarea value={reason} required minLength={5} maxLength={300} onChange={e=>setReason(e.target.value)}/></label>
      <div className={s.tools}><button type="button" className={base.button} disabled={busy} onClick={()=>setSelected(undefined)}>Yopish</button>
        <button className={base.button} disabled={busy} value="RETURN">Qaytarish</button>
        {director&&<button className={base.button+' '+base.primary} disabled={busy} value="ACCEPT">Tasdiqlash</button>}</div></form>}
    <div className={s.table}><table><thead><tr><th>Oluvchi</th><th>Summa</th><th>Holat</th><th>Amal</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}><td>{row.recipient}</td><td><Cash value={row.amount}/></td><td>{statuses[row.status]}</td>
        <td>{(director||['READY','CONFIRMED'].includes(row.status))&&<button className={base.button} onClick={()=>{setSelected(row);setReason('');}}>Ko‘rish</button>}</td></tr>)}</tbody></table></div>
    {!rows.length&&<p>Topshiriqlar topilmadi.</p>}
    {director&&alerts&&<><h2>Kassa ogohlantirishlari</h2>
      <ul className={s.flow}>
        {alerts.handover.map(row=><li key={row.id}><span>20 mln so‘mdan yuqori topshirish · № {row.number}</span><Cash value={row.amount}/></li>)}
        {alerts.differences.map(row=><li key={row.id}><span>100 ming so‘mdan yuqori kassa farqi</span><Cash value={row.difference}/></li>)}
        {alerts.overdue.map(row=><li key={row.id}><span>Avans hisoboti kechikkan · {row.recipientName} · {civil(row.dueAt)}</span><Cash value={row.amount}/></li>)}
      </ul>
      {!alerts.handover.length&&!alerts.differences.length&&!alerts.overdue.length&&<p>Ogohlantirishlar yo‘q.</p>}
    </>}
  </section>;
}

export function MyCashReceipts() {
  const [items,setItems]=useState<Payout[]>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    api<Payout[]>('/cash-receipts',{signal:controller.signal}).then(setItems).catch(e=>{if(!controller.signal.aborted)setError(errorText(e));});
    return ()=>controller.abort();
  },[]);
  async function acknowledge(id:string) {
    setBusy(true);setError('');
    try {
      const result=await api<Payout>('/cash-receipts/'+id+'/acknowledge',deskPost({}));
      setItems(old=>old?.map(row=>row.id===id?result:row));
    }catch(e){setError(errorText(e));}finally{setBusy(false);}
  }
  return <main className={'content '+base.content}>
    <div className={base.heading}><h1>Naqd pulni qabul qilish</h1><Link href="/dashboard" className={base.button}>Kabinetga qaytish</Link></div>
    {error&&<p role="alert" className="alert error">{error}</p>}
    {items?.map(row=><section className={s.panel} key={row.id}><h2>{kindLabels[row.kind]} · <Cash value={row.amount}/></h2><p>{row.reason}</p>
      <p>{statuses[row.status]}</p>{row.status==='READY'&&<button className={base.button+' '+base.primary}
        disabled={busy} onClick={()=>void acknowledge(row.id)}>Naqd pulni olganimni tasdiqlayman</button>}</section>)}
    {items&&!items.length&&<p>Sizga tegishli naqd to‘lov topshirig‘i topilmadi.</p>}
  </main>;
}
