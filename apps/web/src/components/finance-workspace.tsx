'use client';
import {EmployeeModuleLinks} from "./employee-module-links";
import Link from 'next/link';
import {TimetableLink} from './timetable-manager';
import {ParentDirectoryLink} from './parent-directory';
import {InboxLink} from './community-workspace';
import { CSSProperties, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, GraduationCap, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { api } from '@/lib/api';
import {StaffAccessLink} from './staff-access';
import { FinanceInfo, FinanceView } from '@/lib/finance';
import { FinanceManager, FinanceMenu, financeViews } from './finance-manager';
import { Button } from './button';
export function FinanceWorkspace({ name, role, view = 'overview' }: {
    name: string;
    role: string;
    view?: FinanceView;
}) {
    const router = useRouter(), [info, setInfo] = useState<FinanceInfo | null>(null), [error, setError] = useState(''), [open, setOpen] = useState(false);
    useEffect(() => { const c = new AbortController(); api<FinanceInfo>(role==='PARENT'?'/finance/access':'/finance/desk/access', { signal: c.signal }).then(r => { if (!c.signal.aborted)
        setInfo(r); }).catch(e => { if (!c.signal.aborted) {
        setInfo(null);
        setError(e instanceof Error ? e.message : 'Moliya ochilmadi.');
    } }); return () => c.abort(); }, []);
    async function logout() { try {
        await api('/auth/logout', { method: 'POST' });
        window.location.assign('/login');
    }
    catch {
        setError('Chiqish bajarilmadi. Qayta urinib ko‘ring.');
    } }
    if (!info)
        return <main className="loading">{error || 'Himoyalangan moliya kabineti ochilmoqda…'}<Button secondary onClick={logout}>Tizimdan chiqish</Button></main>;
    const parent = role === 'PARENT', mode=(info.access as unknown as {mode?:string}).mode;
    return <div className="finance-layout" style={{ '--brand': info.school.color } as CSSProperties}><aside className={'sidebar director-sidebar ' + (open ? 'open' : '')} id="finance-workspace-nav"><button className="sidebar-close" aria-label="Yon menyuni yopish" onClick={() => setOpen(false)}><X size={20}/></button><div className="school-brand"><span className="brand-icon"><GraduationCap size={26}/></span><div><strong>{info.school.shortName || info.school.name}</strong><small>Moliya kabineti</small></div></div><span className="nav-label">{parent ? 'OTA-ONA' : role === 'ACCOUNTANT' ? 'BUXGALTER' : role === 'TEACHER' ? 'O‘QITUVCHI' : 'YORDAMCHI'} KABINETI</span><nav>{role==='ACCOUNTANT'&&<Link className="nav-item" href="/dashboard/schedule/substitutions">Zamena soatlari</Link>}<TimetableLink/>{role==='ACCOUNTANT'&&<Link className="nav-item" href="/dashboard/finance/kpi-bonuses">KPI mukofotlari</Link>}{role==='ACCOUNTANT'&&<ParentDirectoryLink/>}{role==='ASSISTANT'&&<StaffAccessLink nav/>}{parent ? <p className="finance-note">Farzandlarimning moliyasi</p> : <FinanceMenu view={view} allowed={mode==='REQUESTOR'?['expenses']:mode==='CASHIER'?['overview','payments']:undefined} navigate={v => { setOpen(false); router.push('/dashboard/finance' + (v === 'overview' ? '' : '/' + v)); }}/>}{!parent&&<button className="nav-item" onClick={()=>router.push('/dashboard/reports')}><BookOpen size={18}/>Hisobotlar</button>}{!parent&&<button className="nav-item" onClick={()=>router.push('/account/password')}>Parolni o‘zgartirish</button>}{info.journalAllowed && <button className="nav-item" onClick={() => router.push('/dashboard/journal')}><BookOpen size={18}/>Elektron jurnal</button>}<EmployeeModuleLinks className={"nav-item"} exclude={["finance"]}/></nav><div className="profile"><span className="avatar">{name[0]}</span><div><strong>{name}</strong><small>{parent ? 'Ota-ona' : role === 'ACCOUNTANT' ? 'Buxgalter' : role === 'TEACHER' ? 'O‘qituvchi' : 'Yordamchi'}</small></div><button onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={18}/></button></div></aside>{open && <button className="backdrop" aria-label="Menyuni yopish" onClick={() => setOpen(false)}/>}
 <div className="workspace"><header className="topbar"><button className="menu-button" aria-label="Menyuni ochish" aria-expanded={open} aria-controls="finance-workspace-nav" onClick={() => setOpen(v => !v)}><Menu /></button><span className="muted">{info.school.name}</span><InboxLink/><span className="secure-label"><ShieldCheck size={16}/>Himoyalangan sessiya</span></header><main className="content">{parent&&<div className="page-heading"><div><span className="eyebrow">MOLIYA KABINETI</span><h1>{parent ? 'Farzandlarimning moliyasi' : financeViews.find(v => v.id === view)?.title || 'Moliya hisobotlari'}</h1><p className="muted">{parent ? 'Hisoblar, to‘lovlar va kvitansiyalar' : financeViews.find(v => v.id === view)?.description}</p></div></div>}{error && <p role="alert" className="alert error">{error}</p>}{info.allowed ? <FinanceManager view={parent ? 'accounts' : view} personal={parent}/> : <section className="card"><h2>Moliyaviy kirish berilmagan</h2><p>Farzandga moliyaviy ruxsatli bog‘lanishni maktab ma’muriyati tekshiradi.</p></section>}</main></div></div>;
}

// Entry is based on server capabilities; finance APIs still recheck every scope.
export function FinanceEntryLink(){
 const router=useRouter(),[mode,setMode]=useState<string|null>(null);
 useEffect(()=>{const c=new AbortController();api<{access:{key:string;grants:{module:string;read:boolean;scope:string}[]}}>('/security-studio/access',{signal:c.signal}).then(async d=>{if(c.signal.aborted)return;const g=d.access.grants.find(g=>g.module==='finance');const mode=g?.read?(g.scope==='OWN_CASH'?'CASHIER':'MANAGER'):(await api<{access:{mode:string}}>('/finance/desk/access',{signal:c.signal})).access.mode;if(c.signal.aborted)return;setMode(mode);if(mode==='CASHIER'&&window.location.pathname==='/dashboard')router.replace('/dashboard/finance')}).catch(()=>{});return()=>c.abort()},[]);
 return mode?<Link className="button secondary" href={mode==='REQUESTOR'?'/dashboard/finance/expenses':'/dashboard/finance'}>{mode==='REQUESTOR'?'Xarajat so‘rovlarim':'Moliya kabineti'}</Link>:null;
}
