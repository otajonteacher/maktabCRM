'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CSSProperties, useEffect, useState } from 'react';
import { BarChart3, Bell, ChevronDown, GraduationCap, House, LogOut, Menu, Settings, UserRound, Wallet, X } from 'lucide-react';
import { api } from '@/lib/api';
import { brandLogo, brandPalette, type SchoolBrand } from '@/lib/branding';
import { civil, deskTitle, type DeskMeta } from '@/lib/finance-desk';
import type { FinanceView } from '@/lib/finance';
import type { EmployeeCapability } from '@/lib/employee-capabilities';
import { financeAllowed, financeAreaFor } from '@/lib/finance-permissions';
import { AccountantExportHistory, AccountantIncoming, CashierTransferInbox } from "./finance-case-dialogs";
import { CashPayoutManagement } from "./cashier-payouts";
import { FinanceStudio } from './finance-studio';
import { Cash, Metrics } from './finance-studio-ui';
import s from './accountant-workspace.module.css';

const finance = '/dashboard/finance';
const sections = [
  ['overview', '', 'Moliya holati'],
  ['accounts', '', 'Shartnomalar va hisoblar'],
  ['payments', '', 'To‘lovlar'],
  ['reports', '', 'Qarzdorlar'],
  ['expenses', '', 'Xarajatlar'],
  ['expenses', 'payroll', 'Ish haqi'],
  ['tariffs', '', 'Tariflar va chegirmalar'],
  ['approvals', '', 'Tasdiqlashlar'],
] as const;
const currentMonth = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit' }).format(new Date());
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Ma’lumotlar ochilmadi.';
type Home = {
  income: string; overdue: string | null; overdueStudents: number | null;
  chart: { month: string; income: string; expense: string | null }[];
  accountant?: { today: string; todayIncome: string; todayPayments: number; pending: number | null; ageing: { band: number; amount: string }[] };
};
type History = { items: { id: string; createdAt: string; channel: string | null; title: string | null; state: string }[]; hasNext: boolean };

export function AccountantWorkspace({ name, page, view, grant }: { name: string; page: string; view: FinanceView; grant?: EmployeeCapability }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = params.get('tab') ?? '';
  const settings = page === 'finance' && params.get('desk') === 'settings';
  const [school, setSchool] = useState<SchoolBrand | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    api<SchoolBrand>('/school/identity', { signal: c.signal }).then(setSchool).catch(e => {
      if (!c.signal.aborted) setError(errorText(e));
    });
    return () => c.abort();
  }, []);
  async function logout() {
    try { await api('/auth/logout', { method: 'POST' }); window.location.assign('/login'); }
    catch (e) { setError(errorText(e)); }
  }
  if (!school) return <main className="loading">{error || 'Buxgalter kabineti yuklanmoqda…'}</main>;
  const palette = brandPalette(school.color, school.menuTheme, school.menuBackground, school.menuActiveColor, school.buttonColor, school.logoBackground);
  const selected = sections.find(([key, sectionTab]) => key === view && (sectionTab === 'payroll' ? tab === 'payroll' : key !== 'expenses' || tab !== 'payroll'));
  const primary = (href: string, label: string, icon: React.ReactNode, active: boolean) =>
    <Link className={`nav-item${active ? " active" : ""}`} href={href} aria-current={active ? 'page' : undefined} onClick={() => setOpen(false)}>{icon}{label}</Link>;
  return <div className={`finance-layout ${s.shell}`} style={{ '--brand': palette.color, '--sidebar-bg': palette.menu,
    '--sidebar-text': palette.menuInk, '--sidebar-muted': palette.muted, '--sidebar-active': palette.active,
    '--sidebar-active-ink': palette.activeInk, '--sidebar-line': palette.line } as CSSProperties}>
    <aside className={`sidebar director-sidebar ${open ? 'open' : ''}`} id="accountant-navigation">
      <button className="sidebar-close" aria-label="Yon menyuni yopish" onClick={() => setOpen(false)}><X size={19}/></button>
      <div className="school-brand">
        {school.hasSquare || school.hasWide ? <img className={s.logo} src={brandLogo(school, school.hasSquare ? 'square' : 'wide')} alt=""/>
          : <span className="brand-icon"><GraduationCap size={23}/></span>}
        <div><strong>{school.shortName || school.name}</strong><small>Buxgalter kabineti</small></div>
      </div>
      <nav className={s.menu} aria-label="Buxgalter menyusi">
        <span className="nav-label">Asosiy boshqaruv</span>
        {primary('/dashboard', 'Bosh sahifa', <House size={16}/>, page === 'home')}
        <span className="nav-label">Moliya va hisobotlar</span>
        <details open>
          <summary className="nav-item"><Wallet size={16}/>Moliya<ChevronDown className={s.chevron} size={13}/></summary>
          <div className={s.subnav}>{sections.filter(([key, sectionTab]) => financeAllowed(grant, financeAreaFor(key, sectionTab))).map(([key, sectionTab, label]) =>
            <Link className={`nav-item${page === 'finance' && !settings && selected?.[2] === label ? " active" : ""}`} key={label} href={finance + (key === 'overview' ? '' : '/' + key) + (sectionTab ? '?tab=' + sectionTab : '')}
              aria-current={page === 'finance' && !settings && selected?.[2] === label ? 'page' : undefined} onClick={() => setOpen(false)}>{label}</Link>)}</div>
        </details>
        <details open>
          <summary className="nav-item"><BarChart3 size={16}/>Hisobotlar<ChevronDown className={s.chevron} size={13}/></summary>
          <div className={s.subnav}>{primary('/dashboard/reports', 'Moliya hisoboti', null, page === 'reports')}</div>
        </details>
        <span className="nav-label">O‘quv jarayoni</span>
        {primary('/dashboard/students', 'O‘quvchilar', <GraduationCap size={16}/>, page === 'students')}
        <span className="nav-label">Tizim va aloqa</span>
        <details open>
          <summary className="nav-item"><Bell size={16}/>Axborotnoma<ChevronDown className={s.chevron} size={13}/></summary>
          <div className={s.subnav}>{primary('/dashboard/messages', 'Xabarlar', null, page === 'messages')}</div>
        </details>
        {primary(finance + '?desk=settings', 'To‘lov turlari va kassalar', <Settings size={16}/>, settings)}
        {primary('/dashboard/profile', 'Profil', <UserRound size={16}/>, page === 'profile')}
      </nav>
      <div className="profile"><span className="avatar">{name[0]}</span><div><strong>{name}</strong><small>Buxgalter</small></div>
        <button onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={16}/></button></div>
    </aside>
    {open && <button className="backdrop" aria-label="Menyuni yopish" onClick={() => setOpen(false)}/>}
    <div className="workspace">
      <header className="topbar director-topbar"><button className="menu-button" aria-label="Menyuni ochish" aria-expanded={open}
        aria-controls="accountant-navigation" onClick={() => setOpen(v => !v)}><Menu size={20}/></button><strong>{school.name}</strong>
        <Link className={s.topProfile} href="/dashboard/profile" aria-label="Profil"><UserRound size={16}/></Link></header>
      <main className={`content ${s.content}`}>
        {error && <p className="alert error" role="alert">{error}</p>}
        {page === 'home' ? <AccountantHome name={name} grant={grant}/>
          : settings ? financeAllowed(grant, "wallets") ? <AccountantSettings/> : <p role="alert">Kassalarni ko‘rish huquqi berilmagan.</p>
          : page === 'messages' ? <FinanceMessages/>
          : page === 'students' ? financeAllowed(grant, 'accounts') ? <FinanceStudents/> : <p role="alert">Moliyaviy hisoblarni ko‘rish huquqi berilmagan.</p>
          : page === 'profile' ? <section className={s.card}><h1>Profil</h1><p>{name}</p><Link className={s.button} href="/account/password">Parolni o‘zgartirish</Link></section>
          : page === 'finance' && view === 'approvals' ? <>
            <nav className={s.approvalTabs} aria-label="Tasdiqlash yo‘nalishi">
              <Link href={finance + '/approvals'} aria-current={params.get('desk') !== 'incoming' ? 'page' : undefined}>Men yuborgan</Link>
              <Link href={finance + '/approvals?desk=incoming'} aria-current={params.get('desk') === 'incoming' ? 'page' : undefined}>Menga kelgan</Link>
            </nav>
            {params.get('desk') === 'incoming' ? <><AccountantIncoming/><CashierTransferInbox/></> : <><FinanceStudio view="approvals" grant={grant} accountant/><CashPayoutManagement/><AccountantExportHistory/></>}
          </> : <FinanceStudio key={pathname + ':' + tab} view={page === 'reports' ? 'overview' : view} grant={grant} accountant
              workspaceTitle={page === 'reports' ? 'Moliya hisoboti' : selected?.[2]}/>}
      </main>
    </div>
  </div>;
}

function AccountantHome({ name, grant }: { name: string; grant?: EmployeeCapability }) {
  const [data, setData] = useState<Home>();
  const [meta, setMeta] = useState<DeskMeta>();
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    const info = api<DeskMeta>('/finance/desk/access', { signal: c.signal });
    const overview = financeAllowed(grant, 'overview')
      ? api<Home>('/finance/desk/overview?month=' + currentMonth(), { signal: c.signal })
      : Promise.resolve(undefined);
    Promise.all([info, overview]).then(([m, d]) => { setMeta(m); setData(d); }).catch(e => {
      if (!c.signal.aborted) setError(errorText(e));
    });
    return () => c.abort();
  }, [grant]);
  const sizes = data?.chart.flatMap(row => [Number(row.income), Number(row.expense ?? 0)]) ?? [];
  const scale = Math.max(1, ...sizes);
  const home = data?.accountant;
  return <>
    <div className={s.heading}><div><small>Bosh sahifa</small><h1>Xayrli kun, {name.split(' ')[0]}</h1>{home && <span>{civil(home.today)}</span>}</div>
      <div className={s.actions}><Link className={s.button} href="/dashboard/reports"><BarChart3 size={14}/>Hisobotlar</Link>
        {financeAllowed(grant, 'payments', 'create') && <Link className={`${s.button} ${s.primary}`} href={finance + '/payments?open=payment'}>To‘lov qabul qilish</Link>}</div>
    </div>
    {error && <p role="alert" className="alert error">{error}</p>}
    {data && <>
      <Metrics items={[
        { title: 'Oy tushumi', value: <Cash value={data.income}/>, tone: 'green' },
        { title: 'Muddati o‘tgan qarz', value: <Cash value={data.overdue}/>, note: data.overdueStudents !== null ? data.overdueStudents + ' nafar o‘quvchi' : undefined, tone: 'red' },
        { title: 'Bugungi tushum', value: <Cash value={home?.todayIncome}/>, note: home ? home.todayPayments + ' ta to‘lov' : undefined, tone: 'green' },
        { title: 'Direktor tasdig‘ida', value: home?.pending ?? '—', tone: 'amber' },
      ]}/>
      <div className={s.homeGrid}>
        <section className={s.card}><h2>Tushum va xarajat</h2>
          <p className={s.legend}><span>Tushum</span><span>Xarajat</span></p>
          <div className={s.chart}>{data.chart.map(row =>
            <div className={s.month} key={row.month} title={row.month + ' · ' + row.income + ' / ' + (row.expense ?? '—')}>
              <div className={s.bars}><i style={{ height: Number(row.income) / scale * 100 + '%' }}/>
                {row.expense !== null && <i style={{ height: Number(row.expense) / scale * 100 + '%' }}/>}</div>
              <small>{row.month.slice(5)}.{row.month.slice(0, 4)}</small>
            </div>)}</div>
        </section>
        <section className={s.card}><h2>Mening vazifalarim</h2>
          <ul className={s.tasks}>
            {financeAllowed(grant, 'reports') && data.overdueStudents ? <li><Link href={finance + '/reports'}>Qarz eslatmalarini yuborish</Link><span>{data.overdueStudents}</span></li> : null}
            {home?.pending ? <li><Link href={finance + '/approvals'}>Tasdiqdagi so‘rovlarni kuzatish</Link><span>{home.pending}</span></li> : null}
            {!data.overdueStudents && !home?.pending && <li>Faol vazifa yo‘q.</li>}
          </ul>
        </section>
        <section className={s.card}><h2>Kassalar qoldig‘i</h2>
          {meta?.wallets.length ? <dl className={s.balances}>{meta.wallets.map(w => <div key={w.id}><dt>{w.name}</dt><dd><Cash value={w.balance}/></dd></div>)}</dl>
            : <p>Kassalar mavjud emas.</p>}
        </section>
        <section className={s.card}><h2>Qarz muddati</h2>
          {home?.ageing.length ? <dl className={s.balances}>{home.ageing.map(b => <div key={b.band}><dt>{['1–30 kun', '31–60 kun', '60 kundan ortiq'][b.band-1]}</dt><dd><Cash value={b.amount}/></dd></div>)}</dl>
            : <p>Muddati o‘tgan qarz bo‘yicha yozuv yo‘q.</p>}
        </section>
      </div>
    </>}
  </>;
}

function AccountantSettings() {
  const [meta, setMeta] = useState<DeskMeta>();
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    api<DeskMeta>('/finance/desk/access', { signal: c.signal }).then(setMeta).catch(e => {
      if (!c.signal.aborted) setError(errorText(e));
    });
    return () => c.abort();
  }, []);
  return <><div className={s.heading}><h1>To‘lov turlari va kassalar</h1></div>
    {error && <p className="alert error" role="alert">{error}</p>}
    <div className={s.homeGrid}>
    <section className={s.card}><h2>To‘lov turlari</h2>
      {meta?.paymentMethods?.length ? <ul className={s.tasks}>{meta.paymentMethods.map(method =>
        <li key={method}>{deskTitle(method)}</li>)}</ul> : meta ? <p>Faol kassa uchun to‘lov turi topilmadi.</p> : null}
    </section>
    <section className={s.card}><h2>Kassalar</h2><div className={s.tableWrap}><table><thead><tr><th>Kassa</th><th>Turi</th><th>Valyuta</th></tr></thead>
      <tbody>{meta?.wallets.map(w => <tr key={w.id}><td>{w.name}</td><td>{deskTitle(w.kind)}</td><td>{w.currency}</td></tr>)}</tbody></table></div>
      {meta && !meta.wallets.length && <p>Kassalar mavjud emas.</p>}</section>
    </div>
  </>;
}

type PupilFinanceRow = {
  id: string; name: string; studentNo: string; classCode: string;
  contract: string | null; contractStatus: string | null;
  tariff: string | null; discount: string | null; debt: string; advance: string;
  lastPayment: { date: string; amount: string } | null;
};
function FinanceStudents() {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<{items:PupilFinanceRow[];hasNext:boolean}>();
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    const params = new URLSearchParams({ month: currentMonth(), page: String(page), studentView: 'SUMMARY', ...(search ? {q:search} : {}) });
    setError('');
    api<NonNullable<typeof data>>('/finance/desk/students?' + params, { signal: c.signal }).then(setData).catch(e => {
      if (!c.signal.aborted) setError(errorText(e));
    });
    return () => c.abort();
  }, [page, search]);
  return <><div className={s.heading}><div><h1>O‘quvchilar</h1><p>Moliyaviy ko‘rinish</p></div></div>
    {error && <p className="alert error" role="alert">{error}</p>}
    <section className={s.card}><form className={s.actions} onSubmit={e => { e.preventDefault(); setSearch(query.trim()); setPage(1); }}>
      <input aria-label="O‘quvchini qidirish" placeholder="Ism yoki o‘quvchi kodi" maxLength={100} value={query} onChange={e => setQuery(e.target.value)}/><button className={s.button}>Qidirish</button>
    </form><div className={s.tableWrap}><table><thead><tr><th>O‘quvchi</th><th>Sinf</th><th>Shartnoma</th><th>Hisobdagi tarif</th><th>Chegirma</th><th>Qarz</th><th>Avans</th><th>Oxirgi to‘lov</th><th>Amal</th></tr></thead>
      <tbody>{data?.items.map(row => <tr key={row.id}><td>{row.name}<br/><small>{row.studentNo}</small></td><td>{row.classCode}</td>
        <td>{row.contract || '—'}{row.contractStatus && <><br/><small>{row.contractStatus === 'ACTIVE' ? 'Amalda' : 'Tugatilgan'}</small></>}</td>
        <td>{row.tariff ? <Cash value={row.tariff}/> : '—'}</td><td>{row.discount ? <Cash value={row.discount}/> : '—'}</td>
        <td><Cash value={row.debt}/></td><td><Cash value={row.advance}/></td>
        <td>{row.lastPayment ? <>{row.lastPayment.date}<br/><Cash value={row.lastPayment.amount}/></> : '—'}</td>
        <td><Link className={s.button} href={finance + '/accounts?student=' + encodeURIComponent(row.id)}>Hisob</Link></td></tr>)}</tbody></table></div>
      {data && !data.items.length && <p>O‘quvchi topilmadi.</p>}
      <div className={s.actions}><button className={s.button} disabled={page===1} onClick={() => setPage(p=>p-1)}>Oldingi</button>
        <span>{page}-sahifa</span><button className={s.button} disabled={!data?.hasNext} onClick={() => setPage(p=>p+1)}>Keyingi</button></div>
    </section></>;
}

function FinanceMessages() {
  const [month, setMonth] = useState(currentMonth);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<History>();
  const [error, setError] = useState('');
  useEffect(() => {
    const c = new AbortController();
    api<History>('/finance/desk/reminder-history?' + new URLSearchParams({ month, page: String(page) }), { signal: c.signal })
      .then(setData).catch(e => { if (!c.signal.aborted) setError(errorText(e)); });
    return () => c.abort();
  }, [month, page]);
  return <><div className={s.heading}><div><small>Axborotnoma</small><h1>Xabarlar</h1><p>Moliya xabarlari</p></div>
    <Link href={finance + '/reports?open=reminder'} className={`${s.button} ${s.primary}`}>Qarz eslatmasi</Link></div>
    {error && <p className="alert error" role="alert">{error}</p>}
    <section className={s.card}><div className={s.actions}><h2>Yuborilganlar</h2><input aria-label="Xabarlar davri" type="month" value={month}
      onChange={e => { if (e.target.value) { setMonth(e.target.value); setPage(1); } }}/></div>
      <div className={s.tableWrap}><table><thead><tr><th>Sana</th><th>Xabar</th><th>Kanal</th><th>Holat</th></tr></thead>
        <tbody>{data?.items.map(x => <tr key={x.id}><td>{civil(x.createdAt)}</td><td>{x.title ?? '—'}</td><td>{x.channel === 'IN_APP' ? 'Kabinet' : deskTitle(x.channel ?? '—')}</td><td>{x.state === 'PUBLISHED' ? 'Yuborilgan' : deskTitle(x.state)}</td></tr>)}</tbody></table></div>
      {data && !data.items.length && <p>Moliya xabarlari mavjud emas.</p>}
      <div className={s.actions}><button className={s.button} disabled={page===1} onClick={() => setPage(p=>p-1)}>Oldingi</button>
        <span>{page}-sahifa</span><button className={s.button} disabled={!data?.hasNext} onClick={() => setPage(p=>p+1)}>Keyingi</button></div>
    </section></>;
}
