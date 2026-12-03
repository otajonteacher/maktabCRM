'use client';

import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Banknote, Bell, BookOpen, ChartColumn, CircleCheck, GraduationCap, House, LogOut, Menu, Receipt, ShoppingBag, UserRound, Wallet, X } from 'lucide-react';
import { api } from '@/lib/api';
import { brandLogo, brandPalette, type SchoolBrand } from '@/lib/branding';
import { deskDownload, deskPost } from '@/lib/finance-desk';
import { Cash, Metrics } from './finance-studio-ui';
import { BulletinInbox } from './bulletin-inbox';
import { TeacherKpi } from './teacher-kpi';
import { CashierPayoutList } from './cashier-payouts';
import base from './accountant-workspace.module.css';
import s from './cashier-workspace.module.css';

const root = '/finance/desk/cashier';
const path = (screen:string, tab?:string) => '/dashboard/finance?cash='+screen+(tab?'&tab='+tab:'');
const labels: Record<string,string> = {
  STUDENT:'O‘quvchi to‘lovi', OTHER:'Boshqa naqd kirim', PETTY:'Mayda xarajat', HANDOVER:'Naqd topshirish',
  ACCOUNTANT_RECEIPT:'Buxgalterdan kassaga', POSTED:'Qayd etilgan', PENDING:'Tasdiq kutilmoqda', RETURNED:'Qaytarilgan',
  PAYMENT:'O‘quvchi to‘lovi', REFUND:'To‘lov qaytarish', REVERSE:'Bekor qilish', TRANSFER:'Topshirish',
  CASHIER_PETTY:'Mayda xarajat', CASHIER_OTHER:'Boshqa naqd kirim', EXPENSE:'Xarajat', PAYROLL:'Ish haqi',
  CASHIER_SALARY:'Ish haqi', CASHIER_ADVANCE:'Xarid avansi', CASHIER_ADVANCE_RETURN:'Avans qoldig‘i',
};
const denominations = [200000,100000,50000,20000,10000,5000,2000,1000,500,200,100,50];
const stamp = (value:string) => new Date(value).toLocaleString('uz-UZ',{timeZone:'Asia/Tashkent',dateStyle:'short',timeStyle:'short'});
const fmt = (value:number) => new Intl.NumberFormat('uz-UZ').format(value);
const message = (e:unknown) => e instanceof Error ? e.message : 'Amal bajarilmadi.';
type Count = { note:number; count:number };
type Shift = {id:string; businessDay:string; openedAt:string; closedAt:string|null; opening:string;
  income:string|null; outflow:string|null; expected:string|null; counted:string|null; denominations:Count[]|null};
type Order = { id:string; number:string; kind:string; status:string; amount:string; party:string; date:string; reason:string; decision?:string };
type Data = {wallets:{id:string;name:string;code:string;pettyCash?:boolean;cashLimit?:string|null}[];walletId?:string;today:string;from?:string;balance?:string;
  shift:Shift|null;shifts:Shift[];orders:Order[];shiftNext?:boolean;orderNext?:boolean;
  income?:string;outflow?:string;parts?:{kind:string;amount:string}[];
  movements?:{id:string;kind:string;at:string;amount:string;balance:string}[];bookNext?:boolean;
  chart?:{day:string;income:string;outflow:string}[];};
type ModalState = 'open'|'close'|'other'|'petty'|'handover'|Order;

const nav = [
  ['shift','Kassa smenasi',CircleCheck], ['income','Naqd kirim',Banknote], ['salary','Ish haqini berish',UserRound],
  ['advances','Xarid va avanslar',ShoppingBag], ['refunds','To‘lov qaytarish',Receipt], ['book','Kassa kitobi',BookOpen],
  ['handover','Bankka topshirish',Wallet], ['petty','Kichik kassa',Wallet],
] as const;

export function CashierWorkspace({name,page}:{name:string;page:string}) {
  const params = useSearchParams();
  const screen = page==='finance' ? params.get('cash') || 'shift' : page;
  const tab = params.get('tab') ?? '';
  const [school,setSchool] = useState<SchoolBrand>();
  const [mobile,setMobile] = useState(false);
  const [data,setData] = useState<Data>();
  const [wallet,setWallet] = useState('');
  const [revision,refresh] = useState(0);
  const [pageIndex,setPageIndex] = useState(1);
  const [error,setError] = useState('');
  const [modal,setModal] = useState<ModalState>();
  const personal = ['kpi','announcements','profile'].includes(screen);
  const period = screen==='report' || screen==='book' ? tab==='week'?'WEEK':tab==='month'?'MONTH':'TODAY' : screen==='handover'||screen==='petty'?'MONTH':'TODAY';
  const view = screen==='book'&&tab!=='orders'?'BOOK':screen==='handover'?'HANDOVER':screen==='petty'?'PETTY':screen==='income'?'INCOME':'SHIFT';
  const more = screen==='shift'&&tab==='history'?data?.shiftNext:view==='BOOK'?data?.bookNext:data?.orderNext;
  useEffect(()=>{
    const controller=new AbortController();
    api<SchoolBrand>('/school/identity',{signal:controller.signal}).then(setSchool).catch(e=>{if(!controller.signal.aborted) setError(message(e));});
    return ()=>controller.abort();
  },[]);
  useEffect(()=>{setPageIndex(1);setModal(undefined);},[screen,tab,wallet]);
  useEffect(()=>{
    if(personal) return;
    const controller=new AbortController();
    setError('');
    const query=new URLSearchParams({period,view,page:String(pageIndex),...(wallet?{walletId:wallet}:{})});
    api<Data>(root+'?'+query,{signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setData(value);})
      .catch(e=>{if(!controller.signal.aborted){setData(undefined);setError(message(e));}});
    return ()=>controller.abort();
  },[period,view,pageIndex,wallet,revision,personal]);
  if (!school) return <main className="loading">{error || 'Kassir kabineti yuklanmoqda…'}</main>;
  const palette = brandPalette(school.color, school.menuTheme, school.menuBackground, school.menuActiveColor, school.buttonColor, school.logoBackground);
  function link(href:string,label:string,icon:ReactNode,active:boolean,badge?:string) {
    return <Link key={href} className={'nav-item'+(active?' active':'')} href={href} onClick={()=>setMobile(false)}
      aria-current={active?'page':undefined}>{icon}{label}{badge&&<small className={s.badge}>{badge}</small>}</Link>;
  }
  const title = screen==='home'?'Xayrli kun, '+name.split(' ')[0]:screen==='salary'?'Ish haqini naqd berish':nav.find(([key])=>key===screen)?.[1] ??
    ({report:'Kassa hisoboti',students:'O‘quvchilar',profile:'Profil va xavfsizlik'} as Record<string,string>)[screen];
  const filtered = data?.orders.filter(order=>screen==='handover'?order.kind==='HANDOVER':screen==='petty'?order.kind==='PETTY':
    screen==='income'?['STUDENT','OTHER','ACCOUNTANT_RECEIPT'].includes(order.kind):true) ?? [];
  const walletId = data?.walletId;
  const selectedWallet = data?.wallets.find(w=>w.id===walletId);
  return <div className={'finance-layout '+base.shell+' '+s.shell} style={{'--brand':palette.color,'--sidebar-bg':palette.menu,
    '--sidebar-text':palette.menuInk,'--sidebar-muted':palette.muted,'--sidebar-active':palette.active,
    '--sidebar-active-ink':palette.activeInk,'--sidebar-line':palette.line} as CSSProperties}>
    <aside id="cashier-nav" className={'sidebar director-sidebar'+(mobile?' open':'')}>
      <button className="sidebar-close" aria-label="Yon menyuni yopish" onClick={()=>setMobile(false)}><X size={18}/></button>
      <div className="school-brand">
        {school.hasSquare||school.hasWide?<img className={base.logo} src={brandLogo(school,school.hasSquare?'square':'wide')} alt=""/>:
          <span className="brand-icon"><Banknote size={21}/></span>}
        <div><strong>{school.shortName||school.name}</strong><small>Kassir kabineti · naqd pul</small></div>
      </div>
      <nav className={s.navigation} aria-label="Kassir menyusi">
        <span className="nav-label">Asosiy</span>
        {link('/dashboard','Bosh sahifa',<House size={16}/>,screen==='home')}
        <span className="nav-label">Naqd kassa</span>
        {nav.map(([key,label,Icon])=>link(path(key),label,<Icon size={16}/>,screen===key,key==='shift'&&data?.shift?'ochiq':undefined))}
        <span className="nav-label">Hisobotlar</span>
        {link(path('report'),'Kassa hisoboti',<ChartColumn size={16}/>,screen==='report')}
        <span className="nav-label">O‘quvchilar</span>
        {link('/dashboard/students','O‘quvchilar',<GraduationCap size={16}/>,screen==='students')}
        <span className="nav-label">Aloqa</span>
        {link('/dashboard/announcements','E’lonlar',<Bell size={16}/>,screen==='announcements')}
        <span className="nav-label">Shaxsiy</span>
        {link('/dashboard/kpi','Mening KPI',<ChartColumn size={16}/>,screen==='kpi')}
        {link('/dashboard/profile','Profil va xavfsizlik',<UserRound size={16}/>,screen==='profile')}
      </nav>
      <div className="profile"><span className="avatar">{name[0]}</span><div><strong>{name}</strong><small>Kassir</small></div>
        <button aria-label="Tizimdan chiqish" onClick={()=>void api('/auth/logout',{method:'POST'}).then(()=>location.assign('/login')).catch(e=>setError(message(e)))}><LogOut size={16}/></button></div>
    </aside>
    {mobile&&<button className="backdrop" aria-label="Menyuni yopish" onClick={()=>setMobile(false)}/>}
    <div className="workspace">
      <header className="topbar director-topbar"><button className="menu-button" aria-label="Menyuni ochish" aria-controls="cashier-nav"
        aria-expanded={mobile} onClick={()=>setMobile(true)}><Menu size={20}/></button><strong>{school.name}</strong></header>
      <main className={'content '+base.content}>
        {title&&<div className={base.heading}><div><h1>{title}</h1>{data&&!personal&&<p>{data.today} · {data.wallets.find(w=>w.id===walletId)?.name}</p>}</div>
          {!personal&&!!data?.wallets.length&&<div className={s.tools}>
            <select aria-label="Kassa" value={walletId||''} onChange={e=>{setData(undefined);setWallet(e.target.value);}}>
              {data.wallets.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
            {['home','shift'].includes(screen)&&<button className={base.button+' '+base.primary} onClick={()=>setModal(data.shift?'close':'open')}>{data.shift?'Smenani yopish':'Smena ochish'}</button>}
            {screen==='petty'&&<button className={base.button+' '+base.primary} disabled={!data.shift||!selectedWallet?.pettyCash} onClick={()=>setModal('petty')}>Mayda xarajat</button>}
            {screen==='handover'&&<button className={base.button+' '+base.primary} disabled={!data.shift} onClick={()=>setModal('handover')}>Topshirish akti</button>}
            {['book','report'].includes(screen)&&<button className={base.button} onClick={()=>window.print()}>Chop etish</button>}
            {screen==='report'&&walletId&&<button className={base.button} onClick={()=>void deskDownload(root+'/statement?'+
              new URLSearchParams({walletId,period}),'kassa-hisoboti.pdf').catch(e=>setError(message(e)))}>PDF</button>}
          </div>}
        </div>}
        {error&&<p className="alert error" role="alert">{error}</p>}
        {screen==='profile'&&<section className={s.panel}><h2>{name}</h2><p>Kassir</p><div className={s.tools}>
          <Link className={base.button} href="/account/password">Parolni o‘zgartirish</Link>
          <Link className={base.button} href="/account/preferences">Xavfsizlik sozlamalari</Link>
          <Link className={base.button} href="/account/cash-confirm">Naqd pul tasdiqlari</Link>
        </div></section>}
        {screen==='kpi'&&<TeacherKpi/>}
        {screen==='announcements'&&<BulletinInbox/>}
        {!personal&&data&&!walletId&&<p className="alert">Faol naqd kassa kassir hisobiga biriktirilishi kerak.</p>}
        {!personal&&data&&walletId&&<>
          {screen==='home'&&<><Summary data={data}/><div className={s.grid}><section className={s.panel}><h2>Bugungi amallar</h2>
            <ul className={s.flow}><li><Link href={path('income')}>Naqd to‘lov qabul qilish</Link></li><li><Link href={path('shift')}>Kassa smenasi</Link></li>
              <li><Link href={path('salary')}>Ish haqini naqd berish</Link></li><li><Link href={path('advances')}>Xarid va avanslar</Link></li>
              <li><Link href={path('refunds')}>To‘lov qaytarish</Link></li></ul></section>
            <Limit data={data}/></div><Report data={data}/>
            <Orders rows={filtered} show={setModal}/>
          </>}
          {screen==='shift'&&<><Tabs screen={screen} selected={tab} tabs={ [['','Joriy smena'],['history','Smena tarixi']] }/>
            {tab==='history'?<ShiftTable rows={data.shifts}/>:<><Summary data={data} shift/><Orders rows={filtered} show={setModal}/></>}
          </>}
          {screen==='income'&&<><Tabs screen={screen} selected={tab} tabs={ [['','O‘quvchi to‘lovi'],['other','Boshqa kirim'],['today','Bugungi kirimlar']] }/>
            {tab==='today'?<><Summary data={data}/><Orders rows={filtered} show={setModal}/></>:
              tab==='other'?<section className={s.panel}><h2>Boshqa naqd kirim</h2><button className={base.button+' '+base.primary} disabled={!data.shift} onClick={()=>setModal('other')}>Kirimni qayd etish</button></section>:
                <PupilCash walletId={walletId} today={data.today} openShift={!!data.shift} onSaved={id=>{refresh(n=>n+1);void deskDownload(root+'/orders/'+id+'/document','kirim-kassa-orderi.pdf').catch(e=>setError(message(e)));}}/>}
          </>}
          {screen==='students'&&<PupilCash walletId={walletId} today={data.today} directory openShift={!!data.shift}
            onSaved={()=>refresh(n=>n+1)}/>}
          {['book','report'].includes(screen)&&<><Tabs screen={screen} selected={tab} tabs={
            [['','Bugun'],['week','Hafta'],['month','Oy'],...(screen==='book'?[['orders','Kassa orderlari']]:[])] }/>
            <Summary data={data}/>{screen==='report'?<Report data={data}/>:tab==='orders'?<Orders rows={filtered} show={setModal}/>:<CashBook data={data}/>}
          </>}
          {['handover','petty'].includes(screen)&&<><Summary data={data}/>
            {screen==='handover'?<Limit data={data}/>:!selectedWallet?.pettyCash&&<p className="alert">Mayda xarajat uchun biriktirilgan kichik kassani tanlang.</p>}
            <Orders rows={filtered} show={setModal}/></>}
          {['salary','advances','refunds'].includes(screen)&&<CashierPayoutList key={screen+walletId}
            kind={screen==='salary'?'SALARY':screen==='advances'?'ADVANCE':'REFUND'} walletId={walletId}
            openShift={!!data.shift} onSaved={()=>refresh(v=>v+1)}/>}
          {!['salary','advances','refunds','students'].includes(screen)&&(pageIndex>1||more)&&
            <div className={s.tools}><button className={base.button} disabled={pageIndex===1} onClick={()=>setPageIndex(n=>n-1)}>Oldingi</button>
              <span>{pageIndex}-sahifa</span><button className={base.button} disabled={!more} onClick={()=>setPageIndex(n=>n+1)}>Keyingi</button></div>}
          {modal&&<CashModal modal={modal} data={data} walletId={walletId} close={()=>setModal(undefined)} saved={()=>{setModal(undefined);refresh(n=>n+1);}}/>}
        </>}
      </main>
    </div>
  </div>;
}

function Tabs({screen,selected,tabs}:{screen:string;selected:string;tabs:string[][]}) {
  return <nav className={s.tabs} aria-label="Ichki sahifalar">{tabs.map(([tab,label])=><Link key={tab} href={path(screen,tab)}
    aria-current={tab===selected?'page':undefined}>{label}</Link>)}</nav>;
}
function Amount({value}:{value?:string|number|null}) {
  return <span className={s.money}><Cash value={value}/></span>;
}
function Summary({ data, shift }: {data:Data;shift?:boolean}) {
  return <Metrics items={[
    {title:shift?'Boshlang‘ich qoldiq':'Kassa qoldig‘i',value:<Amount value={shift?data.shift?.opening:data.balance}/>},
    {title:'Naqd kirim',value:<Amount value={shift?data.shift?.income??undefined:data.income}/>,tone:'green'},
    {title:'Naqd chiqim',value:<Amount value={shift?data.shift?.outflow??undefined:data.outflow}/>,tone:'red'},
    {title:shift?'Kutilgan qoldiq':'Smena',value:shift?<Amount value={data.shift?.expected??undefined}/>:data.shift?'Ochiq':'Yopiq'},
  ]}/>;
}
function Orders({rows,show}:{rows:Order[];show:(row:Order)=>void}) {
  return <section className={s.panel}><h2>Kassa orderlari</h2><div className={s.table}>
    <table><thead><tr><th>Order</th><th>Vaqt</th><th>Turi</th><th>Tafsilot</th><th>Summa</th><th>Holat</th><th>Amal</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}><td>№ {row.number}</td><td>{stamp(row.date)}</td><td>{labels[row.kind]}</td>
        <td>{row.party||row.reason}</td><td><Amount value={row.amount}/></td><td>{labels[row.status]}</td>
        <td><button className={base.button} onClick={()=>show(row)}>Ochish</button></td></tr>)}</tbody></table>
  </div>{!rows.length&&<p>Kassa orderlari topilmadi.</p>}</section>;
}
function CashBook({data}:{data:Data}) {
  return <section className={s.panel}><h2>Kassa kitobi</h2><div className={s.table}><table>
    <thead><tr><th>Vaqt</th><th>Turi</th><th>Kirim</th><th>Chiqim</th><th>Qoldiq</th></tr></thead>
    <tbody>{data.movements?.map(row=><tr key={row.id}><td>{stamp(row.at)}</td><td>{labels[row.kind]??row.kind}</td>
      <td>{Number(row.amount)>0?<Amount value={row.amount}/>:'—'}</td>
      <td>{Number(row.amount)<0?<Amount value={row.amount.replace(/^-/, '')}/>:'—'}</td>
      <td><Amount value={row.balance}/></td></tr>)}</tbody>
    </table></div>{!data.movements?.length&&<p>Tanlangan davrda naqd pul harakati bo‘lmagan.</p>}</section>;
}
function ShiftTable({rows}:{rows:Shift[]}) {
  return <section className={s.panel}><h2>Smena tarixi</h2><div className={s.table}>
    <table><thead><tr><th>Ochildi</th><th>Yopildi</th><th>Boshlang‘ich</th><th>Kirim</th><th>Chiqim</th><th>Sanalgan</th><th>Kutilgan</th><th>Farq</th></tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}><td>{stamp(row.openedAt)}</td><td>{row.closedAt?stamp(row.closedAt):'Ochiq'}</td>
        {[row.opening,row.income,row.outflow,row.counted,row.expected].map((value,i)=><td key={i}>{value?<Amount value={value}/>:'—'}</td>)}
        <td>{row.counted!==null&&row.expected!==null?<Amount value={(Number(row.counted)-Number(row.expected)).toFixed(2)}/>:'—'}</td></tr>)}</tbody></table>
  </div>{!rows.length&&<p>Smena tarixi bo‘sh.</p>}</section>;
}
function Report({data}:{data:Data}) {
  const last=data.shifts.find(shift=>shift.denominations?.length);
  return <div className={s.grid}>
    <MovementChart data={data}/>
    <section className={s.panel}><h2>Naqd pul harakati</h2><ul className={s.flow}>{data.parts?.map((part,i)=><li key={part.kind+i}>
      <span>{labels[part.kind]??part.kind}</span><Amount value={part.amount}/></li>)}</ul></section>
    <section className={s.panel}><h2>So‘nggi kupyura sanog‘i</h2><ul className={s.flow}>{last?.denominations?.filter(note=>note.count>0).map(note=><li key={note.note}>
      <span>{fmt(note.note)} × {note.count}</span><span>{fmt(note.note*note.count)} so‘m</span></li>)}</ul>
      {!last&&<p>Yopilgan smena sanog‘i topilmadi.</p>}</section>
  </div>;
}
function Limit({data}:{data:Data}) {
  const limit=Number(data.wallets.find(w=>w.id===data.walletId)?.cashLimit);
  const balance=Number(data.balance??0);
  return <section className={s.panel}><h2>Kassa limiti</h2>
    {limit>0?<><p><Amount value={balance}/> / <Amount value={limit}/></p>
      <progress className={s.limit} value={Math.max(0,Math.min(balance,limit))} max={limit}/>
      <p>{balance>limit?'Limitdan oshgan summa':'Limitgacha qoldi'} · <Amount value={Math.abs(limit-balance)}/></p>
    </>:<p>Ushbu kassa uchun limit belgilanmagan.</p>}
  </section>;
}
function MovementChart({data}:{data:Data}) {
  const points=data.chart??[];
  const max=Math.max(1,...points.flatMap(row=>[Number(row.income),Number(row.outflow)]));
  return <section className={s.panel}><h2>Haftalik naqd harakat</h2>
    {points.length?<><p>Kirim · Chiqim</p><div className={s.chart}>
      {points.map(row=><div key={row.day} className={s.chartDay}>
        <div className={s.bars} role="img" aria-label={row.day.slice(0,10)+', kirim '+row.income+', chiqim '+row.outflow}>
          <i style={{height:Number(row.income)/max*100+'%'}}/><i style={{height:Number(row.outflow)/max*100+'%'}}/>
        </div><small>{row.day.slice(8,10)}.{row.day.slice(5,7)}</small>
      </div>)}
    </div></>:<p>Shu haftada naqd pul harakati bo‘lmagan.</p>}
  </section>;
}

function CashModal({modal,data,walletId,close,saved}:{modal:ModalState;data:Data;walletId:string;close:()=>void;saved:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [reason,setReason]=useState('');
  const [party,setParty]=useState('');
  const [amount,setAmount]=useState('');
  const [otherKind,setOtherKind]=useState('OTHER');
  const [counts,setCounts]=useState<Record<number,number>>({});
  const [file,setFile]=useState<File>();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const retry=useRef({ body:'', key:'' });
  const proof=useRef<{file:File;id:string}>(undefined);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const total=denominations.reduce((sum,note)=>sum+note*(counts[note]??0),0);
  const counted=modal==='close'||modal==='handover';
  const row=typeof modal==='object'?modal:null;
  const title=row ? (row.kind==='HANDOVER'?'Topshirish akti':row.kind==='PETTY'?'Chiqim kassa orderi':'Kirim kassa orderi')+' № '+row.number :
    modal==='open'?'Smena ochish':modal==='close'?'Smenani yopish':modal==='handover'?'Topshirish akti':
      modal==='petty'?'Mayda xarajat':'Boshqa naqd kirim';
  async function submit(e:FormEvent) {
    e.preventDefault();
    if (busy || row) return;
    setBusy(true);setFailure('');
    try {
      const body:Record<string,unknown>={walletId,reason:reason.trim()};
      let endpoint=root+'/orders';
      if (counted) body.denominations=denominations.map(note=>({note,count:counts[note]??0}));
      if(modal==='open'||modal==='close') endpoint=root+'/shifts/'+modal;
      else {
        body.kind=modal==='handover'?'HANDOVER':modal==='petty'?'PETTY':otherKind;
        body.amount=modal==='handover'?String(total):amount;
        if(party.trim()) body.party=party.trim();
        if(file) {
          if(proof.current?.file!==file) {
            const upload=new FormData(); upload.set('file',file);
            const attachment=await api<{id:string}>(root+'/attachments',{method:'POST',body:upload});
            proof.current={id:attachment.id,file};
          }
          body.attachmentId=proof.current.id;
        }
      }
      const fingerprint=JSON.stringify(body);
      if(retry.current.body!==fingerprint) retry.current={body:fingerprint,key:crypto.randomUUID()};
      await api(endpoint,deskPost({...body,key:retry.current.key}));
      saved();
    } catch(e) {setFailure(message(e));}
    finally {setBusy(false);}
  }
  return <dialog className={s.modal} ref={dialog} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <h2>{title}</h2>
    {failure&&<p className="alert error" role="alert">{failure}</p>}
    {row?<><div className={s.panel}><p>{stamp(row.date)} · {labels[row.status]}</p><p>{row.party}</p><p><Amount value={row.amount}/></p>
      <p>{row.reason}</p>{row.decision&&<p>{row.decision}</p>}</div>
      <div className={s.tools}><button className={base.button} onClick={close}>Yopish</button>
      {row.status==='POSTED'&&<button className={base.button+' '+base.primary}
        onClick={()=>void deskDownload(root+'/orders/'+row.id+'/document','kassa-orderi.pdf').catch(e=>setFailure(message(e)))}>Order PDF</button>}
      {row.status==='POSTED'&&row.kind==='STUDENT'&&<button className={base.button}
        onClick={()=>void deskDownload(root+'/orders/'+row.id+'/receipt','kvitansiya.pdf').catch(e=>setFailure(message(e)))}>Kvitansiya</button>}</div></>:
      <form className={s.form} onSubmit={submit}>
        {counted&&<div className={s.split}><div className={s.count}>
          <strong>Kupyura</strong><strong>Soni</strong><strong>Summa</strong>
          {denominations.map(note=><div key={note} style={{display:'contents'}}><span>{fmt(note)}</span>
            <input aria-label={fmt(note)+' so‘mlik soni'} type="number" min={0} max={10000} step={1} value={counts[note]??''}
              placeholder="0" onChange={e=>setCounts(old=>({...old,[note]:Number(e.target.value)}))}/>
            <span>{fmt(note*(counts[note]??0))}</span></div>)}
        </div><div className={s.panel}><p>Sanalgan <strong>{fmt(total)} so‘m</strong></p>
          <p>Kassadagi qoldiq <Amount value={data.balance}/></p>
          {modal==='close'&&<p>Farq <strong>{fmt(total-Number(data.balance??0))} so‘m</strong></p>}
          {modal==='handover'&&<p>Buxgalter tasdiqlagach, summa kassalar o‘rtasida o‘tkaziladi.</p>}
        </div></div>}
        {modal==='open'&&<p>Boshlang‘ich qoldiq <Amount value={data.balance}/></p>}
        {modal==='other'&&<label>Kirim turi<select value={otherKind} onChange={e=>setOtherKind(e.target.value)}>
          <option value="OTHER">Boshqa kirim</option><option value="ACCOUNTANT_RECEIPT">Buxgalterdan kassaga</option>
        </select></label>}
        {(modal==='other'||modal==='petty')&&<div className={s.split}>
          <label>{modal==='petty'?'Kim uchun':'Kimdan'}<input value={party} maxLength={90} required onChange={e=>setParty(e.target.value)}/></label>
          <label>Summa (so‘m)<input type="number" min="0.01" max={modal==='petty'?'500000':'9999999999'} step="0.01" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
        </div>}
        {modal==='petty'&&<label>Chek<input type="file" required accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={e=>setFile(e.target.files?.[0])}/></label>}
        <label>Izoh<textarea required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
        <div className={s.tools}><button type="button" className={base.button} disabled={busy} onClick={close}>Bekor qilish</button>
          <button className={base.button+' '+base.primary} disabled={busy||(modal==='handover'&&total<=0)}>{busy?'Saqlanmoqda…':'Tasdiqlash'}</button></div>
      </form>}
  </dialog>;
}

type Pupil = { id:string; name:string; studentNo:string; classCode?:string; contract?:string;
  hasDebt:boolean; debt?:string; invoices?:{id:string;number:string;due:string;amount:string}[] };
type Pupils = { items:Pupil[]; classes:{id:string;code:string}[]; hasNext:boolean };
function PupilCash({walletId,today,directory,openShift,onSaved}:{walletId:string;today:string;directory?:boolean;openShift:boolean;onSaved:(id:string)=>void}) {
  const [input,setInput]=useState('');
  const [search,setSearch]=useState('');
  const [classId,setClass]=useState('');
  const [page,setPage]=useState(1);
  const [list,setList]=useState<Pupils>();
  const [selected,select]=useState<Pupil>();
  const [payer,setPayer]=useState('');
  const [amount,setAmount]=useState('');
  const [tender,setTender]=useState('');
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const retry=useRef({fingerprint:'',key:''});
  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    api<Pupils>(root+'/students?'+new URLSearchParams({q:search,page:String(page),...(classId?{classId}:{})}),{signal:controller.signal})
      .then(setList).catch(e=>{if(!controller.signal.aborted)setError(message(e));});
    return ()=>controller.abort();
  },[search,classId,page]);
  const pupilId=selected?.id;
  useEffect(()=>{
    if (!pupilId) return;
    const controller=new AbortController();
    api<Pupils>(root+'/students?studentId='+pupilId,{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)select(result.items[0]);})
      .catch(e=>{if(!controller.signal.aborted)setError(message(e));});
    return ()=>controller.abort();
  },[pupilId]);
  async function pay(e:FormEvent) {
    e.preventDefault();
    if(!selected?.invoices||busy||!openShift) return;
    setBusy(true);setError('');setNotice('');
    try {
      let remaining=Math.round(Number(amount)*100);
      const allocations=selected.invoices.flatMap(invoice=>{
        const applied=Math.min(remaining,Math.round(Number(invoice.amount)*100));
        remaining-=applied;
        return applied>0 ? [{invoiceId:invoice.id,amount:(applied/100).toFixed(2)}] : [];
      });
      const body={walletId,studentId:selected.id,payerName:payer,amount,tendered:tender,date:today,method:'CASH',reason,confirmed:true,allocations};
      const fingerprint=JSON.stringify(body);
      if(retry.current.fingerprint!==fingerprint) retry.current={fingerprint,key:crypto.randomUUID()};
      const result=await api<{orderId:string;receiptNumber:string}>('/finance/desk/payments',deskPost({...body,key:retry.current.key}));
      onSaved(result.orderId);setNotice('To‘lov qayd etildi · '+result.receiptNumber);
      select(undefined);setAmount('');setTender('');setPayer('');setReason('');
    } catch(e){setError(message(e));}
    finally{setBusy(false);}
  }
  const change=Math.round((Number(tender)-Number(amount))*100)/100;
  let outstandingChange=Math.max(0,change);
  const suggestedNotes=denominations.flatMap(note=>{
    const count=Math.floor(outstandingChange/note);
    outstandingChange-=count*note;
    return count>0?[fmt(note)+' × '+count]:[];
  });
  return <>
    {error&&<p className="alert error" role="alert">{error}</p>}
    {notice&&<p className="alert" role="status">{notice}</p>}
    <div className={directory&&!selected?s.panel:s.grid}>
      <section className={directory&&!selected?undefined:s.panel}><h2>O‘quvchi qidiruvi</h2>
        <form className={s.tools} onSubmit={e=>{e.preventDefault();setPage(1);setSearch(input.trim());}}>
          <select aria-label="Sinf" value={classId} onChange={e=>{setClass(e.target.value);setPage(1);}}><option value="">Barcha sinflar</option>
            {list?.classes.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select>
          <input value={input} onChange={e=>setInput(e.target.value)} maxLength={80} aria-label="Ism yoki shartnoma" placeholder="Ism yoki shartnoma"/>
          <button className={base.button}>Qidirish</button>
        </form>
        <div className={s.table}><table><thead><tr><th>O‘quvchi</th><th>Sinf</th><th>Shartnoma</th><th>Holat</th><th>Amal</th></tr></thead>
          <tbody>{list?.items.map(row=><tr key={row.id}><td>{row.name}</td><td>{row.classCode??'—'}</td><td>{row.contract??'—'}</td>
            <td>{row.hasDebt?'Qarzi bor':'Qarzi yo‘q'}</td><td><button className={base.button} onClick={()=>{select(row);setPayer(row.name);}}>
            Tanlash</button></td></tr>)}</tbody></table></div>
        {!search&&!classId&&<p>Ism yoki shartnoma raqamidan kamida ikki belgi kiriting.</p>}
        {(page>1||list?.hasNext)&&<div className={s.tools}><button className={base.button} disabled={page===1} onClick={()=>setPage(n=>n-1)}>Oldingi</button>
          <button className={base.button} disabled={!list?.hasNext} onClick={()=>setPage(n=>n+1)}>Keyingi</button></div>}
      </section>
      {selected&&<section className={s.panel}><h2>Naqd to‘lov · {selected.name}</h2>
        <p>{[selected.classCode,selected.contract].filter(Boolean).join(' · ')}</p>
        <div className={s.tools}><strong>Qarz <Amount value={selected.debt}/></strong>
          {Number(selected.debt)>0&&<button className={base.button} onClick={()=>setAmount(selected.debt!)}>To‘liq qarz</button>}
          {!!selected.invoices?.length&&<button className={base.button} onClick={()=>setAmount(selected.invoices![0].amount)}>Eng eski hisob</button>}</div>
        {!!selected.invoices?.length&&<details><summary>Ochiq hisoblar</summary><ul className={s.flow}>
          {selected.invoices.map(item=><li key={item.id}><span>{item.number} · {item.due}</span><Amount value={item.amount}/></li>)}
        </ul></details>}
        {!openShift&&<p>To‘lovni qabul qilish uchun smena oching.</p>}
        <form className={s.form} onSubmit={pay}>
          <label>To‘lovchi<input required maxLength={200} value={payer} onChange={e=>setPayer(e.target.value)}/></label>
          <div className={s.split}><label>Summa<input required type="number" min="0.01" step="0.01" max="9999999999" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
            <label>Berilgan naqd<input required type="number" min={amount||'0.01'} step="0.01" max="9999999999" value={tender} onChange={e=>setTender(e.target.value)}/></label></div>
          <p>Qaytim <strong>{tender&&change>=0?fmt(change)+' so‘m':'—'}</strong></p>
          {tender&&suggestedNotes.length>0&&<small>Tavsiya etilgan kupyuralar · {suggestedNotes.join(', ')}</small>}
          <label>To‘lov asosi<input required minLength={5} maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/></label>
          <button className={base.button+' '+base.primary} disabled={!openShift||busy||!selected.invoices||!amount||!tender||change<0}>Naqd to‘lovni qabul qilish</button>
        </form>
      </section>}
    </div>
  </>;
}
