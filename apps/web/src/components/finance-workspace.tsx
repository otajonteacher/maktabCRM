'use client';
import { Button as UiButton, Card as UiCard, PageHeader as UiPageHeader, SidebarItem as UiSidebarItem } from "./compact-ui";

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
    useEffect(() => { const c = new AbortController(); api<FinanceInfo>('/finance/access', { signal: c.signal }).then(r => { if (!c.signal.aborted)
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
    const parent = role === 'PARENT';
    return <div style={{ '--brand': info.school.color } as CSSProperties}><aside className={'sidebar ' + (open ? 'open' : '')} id="finance-workspace-nav"><UiButton plain className="sidebar-close" aria-label="Yon menyuni yopish" onClick={() => setOpen(false)}><X size={20}/></UiButton><div className="school-brand"><span className="brand-icon"><GraduationCap size={26}/></span><div><strong>{info.school.shortName || info.school.name}</strong><small>Moliya kabineti</small></div></div><span className="nav-label">{parent ? 'OTA-ONA' : role === 'ACCOUNTANT' ? 'BUXGALTER' : 'YORDAMCHI'} KABINETI</span><nav>{role==='ACCOUNTANT'&&<Link href="/dashboard/schedule/substitutions">Zamena soatlari</Link>}<TimetableLink/>{role==='ACCOUNTANT'&&<ParentDirectoryLink/>}{role==='ASSISTANT'&&<StaffAccessLink nav/>}{parent ? <p className="finance-note">Farzandlarimning moliyasi</p> : <FinanceMenu view={view} navigate={v => { setOpen(false); router.push('/dashboard/finance' + (v === 'overview' ? '' : '/' + v)); }}/>}{!parent&&<UiSidebarItem className="nav-item" onClick={()=>router.push('/dashboard/reports')}><BookOpen size={18}/>Hisobotlar</UiSidebarItem>}{!parent&&<UiSidebarItem className="nav-item" onClick={()=>router.push('/account/password')}>Parolni o‘zgartirish</UiSidebarItem>}{info.journalAllowed && <UiSidebarItem className="nav-item" onClick={() => router.push('/dashboard/journal')}><BookOpen size={18}/>Elektron jurnal</UiSidebarItem>}</nav><div className="profile"><span className="avatar">{name[0]}</span><div><strong>{name}</strong><small>{parent ? 'Ota-ona' : role === 'ACCOUNTANT' ? 'Buxgalter' : 'Yordamchi'}</small></div><UiButton onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={18}/></UiButton></div></aside>{open && <UiButton className="backdrop" aria-label="Menyuni yopish" onClick={() => setOpen(false)}/>}
 <div className="workspace"><UiPageHeader level="topbar" className="topbar"><UiButton plain className="menu-button" aria-label="Menyuni ochish" aria-expanded={open} aria-controls="finance-workspace-nav" onClick={() => setOpen(v => !v)}><Menu /></UiButton><span className="muted">{info.school.name}</span><InboxLink/><span className="secure-label"><ShieldCheck size={16}/>Himoyalangan sessiya</span></UiPageHeader><main className="content"><div className="page-heading"><div><span className="eyebrow">MOLIYA KABINETI</span><h1>{parent ? 'Farzandlarimning moliyasi' : financeViews.find(v => v.id === view)?.title || 'Moliya hisobotlari'}</h1><p className="muted">{parent ? 'Hisoblar, to‘lovlar va kvitansiyalar' : financeViews.find(v => v.id === view)?.description}</p></div></div>{error && <p role="alert" className="alert error">{error}</p>}{info.allowed ? <FinanceManager view={parent ? 'accounts' : view} personal={parent}/> : <UiCard as="section" className="card"><h2>Moliyaviy kirish berilmagan</h2><p>Farzandga moliyaviy ruxsatli bog‘lanishni maktab ma’muriyati tekshiradi.</p></UiCard>}</main></div></div>;
}
