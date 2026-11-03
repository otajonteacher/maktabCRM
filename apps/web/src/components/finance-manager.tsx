'use client';
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, SidebarItem as UiSidebarItem, StatCard as UiStatCard, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, CheckCircle2, Clock, Plus, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { api } from '@/lib/api';
import { FinanceCommands } from '@/lib/finance-commands';
import { FinanceAccess, FinanceAccount, FinanceApproval, FinanceCatalog, FinanceContract, FinanceDetail, FinanceInvoice, FinanceOverview, FinancePage, FinancePayments, FinanceView, financeNames, formatMoney, minorMoney } from '@/lib/finance';
import { Button } from './button';
import { Dialog } from './student-controls';
import { FinanceAction, FinanceEditor } from './finance-editor';
const label = (s: string) => financeNames[s] || s;
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Ma’lumot ochilmadi.';
export const financeViews: {
    id: FinanceView;
    title: string;
    description: string;
}[] = [{ id: 'overview', title: 'Moliya holati', description: 'Tushum, qarz va avans — bir joyda' }, { id: 'accounts', title: 'Shartnomalar va hisoblar', description: 'O‘quvchi hisobi, to‘lanadigan oylar va oylik hisoblar' }, { id: 'payments', title: 'To‘lovlar', description: 'Qabul qilingan to‘lovlar, qoralamalar va kvitansiyalar' }, { id: 'tariffs', title: 'Tariflar va chegirmalar', description: 'Xizmat narxlari, to‘lov muddati va moliya vakolatlari' }, { id: 'approvals', title: 'Tasdiqlashlar', description: 'Direktor qarorlari va pul qaytarish so‘rovlari' }];
export function FinanceMenu({ view, navigate }: {
    view: FinanceView;
    navigate: (view: FinanceView) => void;
}) { return <div className="finance-menu">{financeViews.map(v => <UiSidebarItem key={v.id} className={'nav-item ' + (v.id === view ? 'active' : '')} aria-current={v.id === view ? 'page' : undefined} onClick={() => navigate(v.id)}>{v.title}</UiSidebarItem>)}</div>; }
async function download(path: string, name: string, body?: Record<string, unknown>) {
    let headers: Record<string, string> = {};
    if (body) {
        const c = await api<{
            token: string;
        }>('/auth/csrf');
        headers = { 'content-type': 'application/json', 'x-csrf-token': c.token };
    }
    const r = await fetch('/api' + path, { method: body ? 'POST' : 'GET', headers, credentials: 'same-origin', cache: 'no-store', ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!r.ok)
        throw Error('Fayl ochilmadi. Vakolat va ulanishni tekshiring.');
    const url = URL.createObjectURL(await r.blob()), a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function FinanceManager({ view = 'overview', personal = false }: {
    view?: FinanceView;
    personal?: boolean;
}) {
    const [catalog, setCatalog] = useState<FinanceCatalog | null>(null), [access, setAccess] = useState<FinanceAccess | null>(null), [resource, setResource] = useState<{
        key: string;
        value: any;
    } | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState(''), [revision, refresh] = useState(0), [page, setPage] = useState(1), [month, setMonth] = useState(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit' }).format(new Date())), [q, setQ] = useState(''), [search, setSearch] = useState(''), [tab, setTab] = useState<'accounts' | 'contracts' | 'invoices'>('accounts'), [year, setYear] = useState(''), [classId, setClassId] = useState(''), [state, setState] = useState('ALL'), [selected, setSelected] = useState<string[]>([]), [action, setAction] = useState<FinanceAction | null>(null), [student, setStudent] = useState<string | null>(null), [detail, setDetail] = useState<FinanceDetail | null>(null), [detailPage, setDetailPage] = useState(1), [users, setUsers] = useState<{
        id: string;
        name: string;
        login: string;
        active: boolean;
        securityVersion: number;
    }[]>([]), [loading, setLoading] = useState(true), [, render] = useState(0);
    useEffect(()=>{if(view==='accounts'){const value=new URLSearchParams(window.location.search).get('state');if(value&&['ALL','DEBT','ADVANCE','FREE','OVERDUE'].includes(value))setState(value)}},[view]);
    const queryKey = JSON.stringify({ view, tab, page, month, search, year, classId, state, personal, revision });
    const data = resource?.key === queryKey ? resource.value : null;
    const controller = useMemo(() => new FinanceCommands((path, body) => api(path, { method: 'POST', body: JSON.stringify(body) }), () => render(v => v + 1), () => { setAction(null); setSelected([]); setNotice('Amal saqlandi. O‘zgarishlar tarixi yozildi.'); refresh(v => v + 1); }), []);
    useEffect(() => {
        const c = new AbortController();
        setCatalog(null);
        setAccess(null);
        const load = personal ? api<{
            access: FinanceAccess;
        }>('/finance/access', { signal: c.signal }).then(r => {
            if (!c.signal.aborted)
                setAccess(r.access);
        }) : api<FinanceCatalog>('/finance/catalog', { signal: c.signal }).then(r => {
            if (!c.signal.aborted) {
                setCatalog(r);
                setAccess(r.access);
            }
        });
        load.catch(e => {
            if (!c.signal.aborted) {
                setError(errorText(e));
                setResource(null);
                setDetail(null);
            }
        });
        return () => c.abort();
    }, [personal, revision]);
    useEffect(() => {
        if (!access)
            return;
        const c = new AbortController();
        setResource(null);
        setLoading(true);
        setError('');
        const params = new URLSearchParams({ page: String(page) });
        if (!personal && ['overview', 'payments', 'reports'].includes(view) || view === 'accounts' && tab === 'invoices')
            params.set('month', month);
        if (!personal && view === 'accounts') {
            if (year)
                params.set('academicYearId', year);
            if (classId)
                params.set('classId', classId);
            if (tab === 'accounts')
                params.set('state', state);
        }
        if ((personal || view === 'accounts') && tab !== 'invoices' && search)
            params.set('q', search);
        const endpoint = personal ? 'accounts' : view === 'overview' || view === 'reports' ? 'overview' : view === 'accounts' ? tab : view === 'tariffs' ? 'catalog' : view;
        api<any>('/finance/' + endpoint + '?' + params, { signal: c.signal }).then(r => {
            if (!c.signal.aborted)
                setResource({ key: queryKey, value: r });
        }).catch(e => {
            if (!c.signal.aborted) {
                setError(errorText(e));
                setResource(null);
                setDetail(null);
            }
        }).finally(() => {
            if (!c.signal.aborted)
                setLoading(false);
        });
        return () => c.abort();
    }, [view, tab, access, page, month, search, personal, revision, year, classId, state]);
    useEffect(() => {
        if (!student || action)
            return;
        const c = new AbortController();
        setDetail(null);
        api<FinanceDetail>('/finance/accounts/' + student + '?page=' + detailPage, { signal: c.signal }).then(r => {
            if (!c.signal.aborted)
                setDetail(r);
        }).catch(e => {
            if (!c.signal.aborted) {
                setError(errorText(e));
                setStudent(null);
            }
        });
        return () => c.abort();
    }, [student, detailPage, action, revision]);
    useEffect(() => {
        if (!catalog?.access.approve || view !== 'tariffs') {
            setUsers([]);
            return;
        }
        const c = new AbortController();
        api<{
            items: typeof users;
        }>('/finance/users', { signal: c.signal }).then(r => {
            if (!c.signal.aborted)
                setUsers(r.items);
        }).catch(e => {
            if (!c.signal.aborted) {
                setUsers([]);
                setError(errorText(e));
            }
        });
        return () => c.abort();
    }, [catalog, view]);
    useEffect(() => {
        if (!controller.blocked)
            return;
        const before = (e: BeforeUnloadEvent) => { e.preventDefault(); };
        const click = (e: MouseEvent) => {
            const target = e.target instanceof Element ? e.target.closest('a,button') : null;
            if (!target || target.closest('dialog') || target.getAttribute('aria-label') === 'Tizimdan chiqish')
                return;
            e.preventDefault();
            e.stopPropagation();
            setNotice('Amal natijasi kutilmoqda. Avval shu so‘rov natijasini tekshiring.');
        };
        window.addEventListener('beforeunload', before);
        document.addEventListener('click', click, true);
        return () => { window.removeEventListener('beforeunload', before); document.removeEventListener('click', click, true); };
    }, [controller, controller.blocked]);
    useEffect(() => { setPage(1); setSelected([]); setSearch(''); setQ(''); }, [view, tab, month, year, classId, state]);
    useEffect(() => setSelected([]), [page, search]);
    const open = (a: FinanceAction) => {
        if (controller.blocked)
            return;
        controller.reset();
        setError('');
        setAction(a);
    };
    const pupil = (id: string) => { setStudent(id); setDetailPage(1); };
    const toggle = (id: string) => setSelected(v => v.includes(id) ? v.filter(x => x !== id) : [...v, id]);
    const money = (s: string) => <span className="finance-money">{formatMoney(s)} <small>UZS</small></span>;
    const status = (s: string) => <span className={'finance-badge ' + s.toLowerCase()}>{label(s)}</span>;
    const button = (title: string, a: FinanceAction) => <Button secondary onClick={() => open(a)}>{title}</Button>;
    const receipt = (id: string) => download('/finance/receipts/' + id, 'kvitansiya.pdf').catch(e => setError(errorText(e)));
    const pager = (d: FinancePage<unknown>) => <div className="finance-pager"><span>{d.total} ta · {d.page}-sahifa · sahifada 50 tagacha</span><div><Button secondary disabled={page === 1} onClick={() => setPage(v => v - 1)}>Oldingi</Button><Button secondary disabled={!d.hasNext} onClick={() => setPage(v => v + 1)}>Keyingi</Button></div></div>;
    const invoiceTable = (items: FinanceInvoice[], selectable = false) => <div data-ui="table-scroll" className="finance-table-wrap"><UiTable kind="default" scroll={false} className="finance-table" data-finance-table="invoices"><thead><UiTableRow>{selectable && <UiTableHeadCell aria-label="Tanlash"/>}<UiTableHeadCell>Hisob / oy</UiTableHeadCell><UiTableHeadCell>O‘quvchi</UiTableHeadCell><UiTableHeadCell>Hisob summasi</UiTableHeadCell><UiTableHeadCell>To‘langan</UiTableHeadCell><UiTableHeadCell>Qarz</UiTableHeadCell><UiTableHeadCell>Holati</UiTableHeadCell><UiTableHeadCell>Amal</UiTableHeadCell></UiTableRow></thead><tbody>{items.map(i => <UiTableRow key={i.id}>{selectable && <UiTableCell><UiInput type="checkbox" aria-label={i.number + ' hisobini tanlash'} checked={selected.includes(i.id)} disabled={i.status !== 'DRAFT' || !access?.write} onChange={() => toggle(i.id)}/></UiTableCell>}<UiTableCell><strong>{i.number}</strong><small>{i.period} · muddat {i.dueDate}</small></UiTableCell><UiTableCell>{i.studentName || detail?.student.name}</UiTableCell><UiTableCell>{money(i.net)}</UiTableCell><UiTableCell>{money(i.paid)}</UiTableCell><UiTableCell>{money(i.balance)}</UiTableCell><UiTableCell>{status(i.status)}{i.status === 'ISSUED' && <small>{minorMoney(i.net) === BigInt(0) ? 'Bepul' : minorMoney(i.balance) === BigInt(0) ? 'To‘liq to‘langan' : minorMoney(i.paid) > BigInt(0) ? 'Qisman to‘langan' : 'To‘lanmagan'}</small>}{i.status === 'ISSUED' && minorMoney(i.balance) > BigInt(0) && (i.overdue || catalog && i.dueDate < catalog.today) && <span className="finance-badge overdue">Muddati o‘tgan</span>}</UiTableCell><UiTableCell><div className="finance-inline-actions">{access?.write && i.status !== 'CANCELLED' && i.kind !== 'OPENING' && <>{i.status === 'ISSUED' && button('Tuzatish', { kind: 'adjustment', invoice: i })}{button('Bekor qilish', { kind: 'cancel', invoice: i })}</>}</div></UiTableCell></UiTableRow>)}</tbody></UiTable>{!items.length && <p className="finance-empty">Bu davrda hisob yo‘q.</p>}</div>;
    return <div className="finance-module">{error && <p className="alert error" role="alert">{error}</p>}{notice && <p className="alert success" role="status">{notice}</p>}
 {!personal && <UiCard as="section" data-ui="filters" className="card finance-toolbar"><div><Clock size={17}/><span>Toshkent vaqti · moliya</span></div><div>{['overview', 'payments', 'reports'].includes(view) || view === 'accounts' && tab === 'invoices' ? <label>Hisobot oyi<UiInput type="month" value={month} onChange={e => {
                    if (e.target.value)
                        setMonth(e.target.value);
                }}/></label> : null}<Button secondary disabled={controller.blocked} onClick={() => refresh(v => v + 1)} aria-label="Yangilash"><RefreshCw size={16}/></Button>{access?.write && <Button onClick={() => open({ kind: 'payment' })}><Plus size={16}/>To‘lov qabul qilish</Button>}</div></UiCard>}
 {personal && <p className="finance-note"><ShieldCheck size={17}/>Faqat amaldagi moliyaviy ruxsatingiz bor farzandlar ko‘rsatiladi.</p>}
 {loading || !access || !data && !error ? <p role="status" className="finance-empty">Moliya ma’lumotlari yuklanmoqda…</p> : !data ? null : (view === 'overview' || view === 'reports') && !personal ? <>{(() => { const d = data as FinanceOverview; return <><div className="finance-metrics">{[['Shu oy chiqarilgan hisob', d.issued, 'Hisob chiqarish oyiga ko‘ra'], ['Shu oy sof tushum', d.netCash, 'To‘lovlar minus qaytarish va bekor qilish'], ['Jami qarz', d.debt, 'Hozirgi qoldiq · barcha davrlar'], ['Jami avans', d.advance, 'Hozirgi qoldiq · taqsimlanmagan pul']].map(([title, value, note]) => <UiStatCard as="section" className="card finance-metric" key={title}><Wallet size={19}/><span>{title}</span><strong>{money(value)}</strong><small>{note}</small></UiStatCard>)}</div><UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>E’tibor talab qiladigan ishlar</h2><p className="muted">Qarz o‘qish va jurnalga kirishni bloklamaydi.</p></div><ShieldCheck size={21}/></UiPageHeader><div className="finance-summary-row"><span>Muddati o‘tgan qarz · {d.overdueStudents} o‘quvchi</span><strong>{money(d.overdue)}</strong></div><div className="finance-summary-row"><span>Tasdiq kutilmoqda</span><strong>{d.pending} ta</strong></div><div className="finance-summary-row"><span>{month} moliyaviy davri</span>{status(d.period?.closedAt ? 'ENDED' : 'ACTIVE')}</div>{access.approve && button(d.period?.closedAt ? 'Davrni qayta ochish' : 'Davrni yopish', { kind: d.period?.closedAt ? 'reopen' : 'close', month, version: d.period?.version ?? 0 })}</UiCard>{view === 'reports' && <UiCard as="section" className="card"><h2>Hisobotni talqin qilish</h2><p className="muted">Oy ko‘rsatkichlari tanlangan oyga tegishli. Qarz va avans bugungi qoldiqdir. Oy yopilganda o‘sha oyning yakuniy qoldiqlari alohida saqlanadi.</p>{d.period?.closedAt && <div className="finance-approved"><strong>Yopilgan davr nusxasi</strong><dl>{Object.entries(d.period.snapshot).map(([k, v]) => <div key={k}><dt>{({ debt: 'Davr oxiridagi qarz', advance: 'Davr oxiridagi avans', cash: 'Shu davrgacha jami sof tushum', operations: 'Shu davrgacha operatsiyalar', asOf: 'Qoldiq sanasi', month: 'Oy', at: 'Yakun vaqti' } as Record<string, string>)[k] || k}</dt><dd>{String(v)}</dd></div>)}</dl></div>}</UiCard>}</>; })()}</> : view === 'tariffs' && !personal ? <><UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>Xizmatlar va tarif versiyalari</h2><p className="muted">Yangi narx belgilangan oydan olinadi. Chiqarilgan hisobning avvalgi summasi saqlanadi.</p></div>{access.approve && <div className="finance-inline-actions">{button('Xizmat qo‘shish', { kind: 'service' })}{button('Yangi tarif', { kind: 'tariff', month })}</div>}</UiPageHeader><div className="finance-services">{catalog?.services.map(s => <article key={s.id}><div><span className="finance-icon"><Wallet size={19}/></span><strong>{s.name}</strong><small>{s.code}</small></div>{access.approve && button('Xizmatni tahrirlash', { kind: 'service-edit', service: s })}{catalog.tariffs.filter(t => t.serviceId === s.id).slice(0, 12).map(t => <div className="finance-tariff" key={t.id}><span>{t.startMonth} dan · v{t.revision}</span><strong>{money(t.amount)}</strong></div>)}{!catalog.tariffs.some(t => t.serviceId === s.id) && <p className="muted">Tarif hali kiritilmagan.</p>}</article>)}</div>{!catalog?.services.length && <p className="finance-empty">Avval xizmat yarating, so‘ng oylik tarif kiriting.</p>}</UiCard><UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>To‘lov muddati</h2><p className="muted">Har oyning {catalog?.policy.dueDay}-kuni. Keyingi kun 00:00 dan qarz muddati o‘tgan hisoblanadi.</p></div>{access.approve && button('Sozlash', { kind: 'policy' })}</UiPageHeader><p className="finance-note">Bir xizmatga bir vaqtning o‘zida bitta faol individual chegirma qo‘llanadi. Chegirma o‘quvchi shartnomasidan beriladi va faqat direktor tasdiqlagach ishlaydi.</p></UiCard>{access.approve&&<UiCard as="section" className="card"><h2>Foydalanuvchilar va moliya vakolatlari</h2><p className="muted">Buxgalter akkauntlari va yordamchi huquqlari yagona boshqaruv bo‘limiga ko‘chirildi.</p><Button secondary asChild><a href="/dashboard/users">Foydalanuvchilarni boshqarish</a></Button></UiCard>}</> : view === 'approvals' && !personal ? <UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>Moliyaviy tasdiqlar</h2><p className="muted">Yakuniy qarorni faqat direktor beradi. Qaytarish tasdig‘i pul qaytarilganini bildirmaydi.</p></div><CheckCircle2 size={22}/></UiPageHeader><div className="finance-approvals">{(data as FinancePage<FinanceApproval>).items.map(a => <article key={a.id}><div className="finance-summary-row"><strong>{label(a.kind)}</strong>{status(a.status)}</div><strong>{a.studentName}</strong><p>{a.reason}</p><small>{new Date(a.createdAt).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}</small><div className="finance-inline-actions">{a.studentId && <Button secondary onClick={() => pupil(a.studentId!)}>O‘quvchi hisobini ko‘rish</Button>}{access.approve && a.status === 'PENDING' && button('Ko‘rib chiqish', { kind: 'decision', approval: a })}{access.write && a.kind === 'REFUND' && a.status === 'APPROVED' && button('Qaytarilgan pulni qayd etish', { kind: 'execute', approval: a, studentId: a.studentId || undefined })}</div>{a.decisionReason && <p className="muted">Qaror sababi: {a.decisionReason}</p>}</article>)}</div>{!data.items.length && <p className="finance-empty">So‘rovlar yo‘q.</p>}{pager(data)}</UiCard> : view === 'payments' && !personal ? <><UiCard as="section" className="card"><h2>To‘lov qoralamalari</h2><p className="muted">Tasdiqlanmaguncha pul hisobi va kvitansiyaga kirmaydi.</p>{(data as FinancePayments).drafts.map(d => <div className="finance-summary-row" key={d.id}><div><strong>{d.studentName}</strong><small>{d.date} · {label(d.method)}</small>{money(d.amount)}</div>{access.write && button('Qoralamani ochish', { kind: 'draft', id: d.id, studentId: d.studentId, version: d.version })}</div>)}{!data.drafts.length && <p className="finance-empty">Qoralamalar yo‘q.</p>}</UiCard><UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><h2>To‘lovlar tarixi</h2><span className="muted">Qaytarish va bekor qilish alohida saqlanadi</span></UiPageHeader><div data-ui="table-scroll" className="finance-table-wrap"><UiTable kind="default" scroll={false} className="finance-table" data-finance-table="payments"><thead><UiTableRow><UiTableHeadCell>Sana / hujjat</UiTableHeadCell><UiTableHeadCell>O‘quvchi</UiTableHeadCell><UiTableHeadCell>Amal</UiTableHeadCell><UiTableHeadCell>Summa</UiTableHeadCell><UiTableHeadCell>Holati</UiTableHeadCell><UiTableHeadCell>Amal</UiTableHeadCell></UiTableRow></thead><tbody>{(data as FinancePayments).items.map(p => <UiTableRow key={p.id}><UiTableCell>{p.date}<small>{p.receiptNumber || '—'} · {p.method ? label(p.method) : '—'}</small></UiTableCell><UiTableCell><UiButton className="text-button" onClick={() => pupil(p.studentId)}>{p.studentName}<ArrowUpRight size={14}/></UiButton></UiTableCell><UiTableCell>{label(p.kind)}</UiTableCell><UiTableCell>{money(p.amount)}</UiTableCell><UiTableCell>{status(p.status)}</UiTableCell><UiTableCell>{p.kind === 'PAYMENT' && <Button secondary onClick={() => receipt(p.id)}>Kvitansiya <ArrowDownToLine size={14}/></Button>}</UiTableCell></UiTableRow>)}</tbody></UiTable></div>{!data.items.length && <p className="finance-empty">Bu oyda to‘lov yo‘q.</p>}{pager(data)}</UiCard></> : <UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>{personal ? 'Farzandlarimning moliyasi' : 'O‘quvchi moliya hisobi'}</h2><p className="muted">Qarz va avans alohida ko‘rsatiladi.</p></div>{!personal && access.write && button('Shartnoma yaratish', { kind: 'contract' })}</UiPageHeader>{!personal && <div className="finance-tabs">{[['accounts', 'O‘quvchilar'], ['contracts', 'Shartnomalar'], ['invoices', 'Hisoblar']].map(([id, title]) => <UiButton key={id} onClick={() => setTab(id as typeof tab)} aria-pressed={tab === id}>{title}</UiButton>)}</div>}
 {!personal && <div data-ui="filters" className="finance-filters"><label>O‘quv yili<UiSelect value={year} onChange={e => { setYear(e.target.value); setClassId(''); }}><option value="">Barcha yillar</option>{catalog?.years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</UiSelect></label><label>Sinf<UiSelect value={classId} onChange={e => setClassId(e.target.value)}><option value="">Barcha sinflar</option>{catalog?.classes.filter(c => !year || c.academicYearId === year).map(c => <option key={c.id} value={c.id}>{c.code} · {catalog.years.find(y => y.id === c.academicYearId)?.name}</option>)}</UiSelect></label>{tab === 'accounts' && <label>Qoldiq<UiSelect value={state} onChange={e => setState(e.target.value)}><option value="ALL">Barchasi</option><option value="DEBT">Qarzi bor</option><option value="OVERDUE">Muddati o‘tgan qarz</option><option value="ADVANCE">Avansi bor</option><option value="FREE">Bepul hisobi bor · qarzsiz</option></UiSelect></label>}</div>}{tab !== 'invoices' && <form className="finance-search" onSubmit={e => { e.preventDefault(); setSearch(q); setPage(1); }}><UiInput aria-label="O‘quvchi qidirish" placeholder="Ism, familiya yoki ichki raqam" maxLength={80} value={q} onChange={e => setQ(e.target.value)}/><Button secondary>Qidirish</Button></form>}
 {!personal && tab === 'invoices' && <label className="finance-month">Hisob oyi<UiInput type="month" value={month} onChange={e => {
                    if (e.target.value)
                        setMonth(e.target.value);
                }}/></label>}
 {tab === 'accounts' || personal ? <><div data-ui="table-scroll" className="finance-table-wrap"><UiTable kind="default" scroll={false} className="finance-table" data-finance-table="accounts"><thead><UiTableRow><UiTableHeadCell>O‘quvchi</UiTableHeadCell><UiTableHeadCell>Sinf</UiTableHeadCell><UiTableHeadCell>Qarz</UiTableHeadCell><UiTableHeadCell>Avans</UiTableHeadCell><UiTableHeadCell /></UiTableRow></thead><tbody>{(data as FinancePage<FinanceAccount>).items.map(s => <UiTableRow key={s.id}><UiTableCell><strong>{s.name}</strong><small>{s.studentNo}</small></UiTableCell><UiTableCell>{s.classCode || '—'}</UiTableCell><UiTableCell>{money(s.debt)}</UiTableCell><UiTableCell>{money(s.advance)}</UiTableCell><UiTableCell><Button secondary onClick={() => pupil(s.id)}>Hisobni ochish<ArrowUpRight size={14}/></Button></UiTableCell></UiTableRow>)}</tbody></UiTable></div>{!data.items.length && <p className="finance-empty">O‘quvchi topilmadi.</p>}{access.export && !personal && <Button secondary onClick={() => download('/finance/export', 'moliya.xlsx', { page, q: search, ...(year ? { academicYearId: year } : {}), ...(classId ? { classId } : {}), state, reason: 'Moliya sahifasining ruxsatli eksporti' }).catch(e => setError(errorText(e)))}>Shu sahifani eksport qilish <ArrowDownToLine size={15}/></Button>}</> : tab === 'contracts' ? <><div data-ui="table-scroll" className="finance-table-wrap"><UiTable kind="default" scroll={false} className="finance-table" data-finance-table="contracts"><thead><UiTableRow><UiTableHeadCell /><UiTableHeadCell>Shartnoma</UiTableHeadCell><UiTableHeadCell>O‘quvchi</UiTableHeadCell><UiTableHeadCell>To‘lanadigan oylar</UiTableHeadCell><UiTableHeadCell>Holati</UiTableHeadCell><UiTableHeadCell>Amal</UiTableHeadCell></UiTableRow></thead><tbody>{(data as FinancePage<FinanceContract>).items.map(c => <UiTableRow key={c.id}><UiTableCell><UiInput type="checkbox" aria-label={c.number + ' ni tanlash'} disabled={c.status !== 'ACTIVE' || !access.write} checked={selected.includes(c.id)} onChange={() => toggle(c.id)}/></UiTableCell><UiTableCell>{c.number}</UiTableCell><UiTableCell><UiButton className="text-button" onClick={() => pupil(c.studentId)}>{c.studentName}</UiButton></UiTableCell><UiTableCell>{c.terms?.billMonths.join(', ')}</UiTableCell><UiTableCell>{status(c.status)}</UiTableCell><UiTableCell>{access.write && button('Tahrirlash', { kind: 'contract-edit', contract: c })}</UiTableCell></UiTableRow>)}</tbody></UiTable></div>{access.write && <div className="finance-batch"><label>Hisob oyi<UiInput type="month" value={month} onChange={e => {
                        if (e.target.value)
                            setMonth(e.target.value);
                    }}/></label><Button disabled={!selected.length} onClick={() => open({ kind: 'generate', contracts: data.items.filter((c: FinanceContract) => selected.includes(c.id)), month })}>{selected.length} shartnomaga qoralama</Button></div>}</> : <>{invoiceTable(data.items, true)}{access.write && <Button disabled={!selected.length} onClick={() => open({ kind: 'issue', invoices: data.items.filter((i: FinanceInvoice) => selected.includes(i.id)) })}>{selected.length} hisobni chiqarish</Button>}</>}{pager(data)}</UiCard>}
 {student && !action && <Dialog title="O‘quvchining moliya hisobi" className="finance-dialog finance-detail" onClose={() => { setStudent(null); setDetail(null); }}>{!detail ? <p role="status">Hisob yuklanmoqda…</p> : <><div className="finance-account-heading"><div><h3>{detail.student.name}</h3><small>{detail.student.studentNo}</small></div><div><span>Qarz<strong>{money(detail.balance.debt)}</strong></span><span>Avans<strong>{money(detail.balance.advance)}</strong></span></div></div>{access?.write && <div className="finance-inline-actions">{button('To‘lov qabul qilish', { kind: 'payment', studentId: student })}{button('Shartnoma yaratish', { kind: 'contract', studentId: student })}{access.approve && button('Boshlang‘ich qoldiq', { kind: 'opening', studentId: student })}</div>}<h3>Shartnomalar</h3>{detail.contracts.map(c => <article className="finance-contract" key={c.id}><div className="finance-summary-row"><strong>{c.number}</strong>{status(c.status)}</div><p>{c.terms?.billMonths.join(' · ')}</p>{access?.write && <div className="finance-inline-actions">{button('Tahrirlash', { kind: 'contract-edit', contract: c })}{button('Chegirma', { kind: 'discount', studentId: student, contract: c })}{access.approve && button('Holatini o‘zgartirish', { kind: 'contract-state', contract: c })}</div>}</article>)}{detail.discounts?.map(d => <div className="finance-note" key={d.id}><span>{catalog?.services.find(s => s.id === d.serviceId)?.name} · {d.kind === 'PERCENT' ? d.value + '%' : formatMoney(d.value) + ' UZS'} · {d.fromMonth} — {d.toMonth} · {d.active ? 'Faol' : 'Tugatilgan'}</span>{access?.write && button('Tahrirlash', { kind: 'discount-edit', discount: d, studentId: student, contract: detail.contracts.find(c => c.id === d.contractId) })}</div>)}<h3>Hisoblar</h3>{invoiceTable(detail.invoices)}<h3>To‘lovlar va avans manbalari</h3>{detail.funding.map(f => <article className="finance-contract" key={f.id}><div className="finance-summary-row"><span><strong>{f.receiptNumber || label(f.kind)}</strong><small>{f.date} · {label(f.kind)}</small></span>{money(f.amount)}</div><p className="muted">Taqsimlanmagan: {money(f.available)}{f.reversed ? ' · Bekor qilingan' : ''}</p><div className="finance-inline-actions">{f.kind === 'PAYMENT' && <Button secondary onClick={() => receipt(f.id)}>Kvitansiya <ArrowDownToLine size={14}/></Button>}{access?.write && !f.reversed && <>{minorMoney(f.available) > BigInt(0) && button('Hisobga taqsimlash', { kind: 'allocate', studentId: student, funding: f })}{button('Qaytarish so‘rovi', { kind: 'refund', studentId: student, funding: f })}{f.kind === 'PAYMENT' && button('Xato yozuvni bekor qilish', { kind: 'reverse', studentId: student, funding: f })}</>}</div></article>)}<h3>Operatsiyalar tarixi</h3>{detail.operations.map(o => <div className="finance-summary-row" key={o.id}><span>{label(o.kind)}<small>{o.date}</small></span>{money(o.amount)}</div>)}<div className="finance-pager"><span>{detail.page}-sahifa · hisoblar va operatsiyalar</span><Button secondary disabled={detailPage === 1} onClick={() => setDetailPage(p => p - 1)}>Oldingi</Button><Button secondary disabled={!detail.hasNext && !detail.operationsHasNext && !detail.fundingHasNext} onClick={() => setDetailPage(p => p + 1)}>Keyingi</Button></div></>}</Dialog>}
 {action && catalog && <FinanceEditor action={action} catalog={catalog} controller={controller} onClose={() => {
                if (!controller.blocked) {
                    controller.reset();
                    setAction(null);
                }
            }}/>}
 </div>;
}
