'use client';
import { Button as UiButton, Card as UiCard, PageHeader as UiPageHeader, SidebarItem as UiSidebarItem } from "./compact-ui";

import {InboxLink} from './community-workspace';
import { CSSProperties, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, GraduationCap, LogOut, Menu, ShieldCheck, Wallet, X } from 'lucide-react';
import { api } from '@/lib/api';
import {StaffAccessLink} from './staff-access';
import { ReportCatalog, ReportSection, reportViews } from '@/lib/reports';
import { ReportsNavigation } from './reports-navigation';
import { ReportsManager } from './reports-manager';
import { Button } from './button';
export function ReportsWorkspace({ name, role, section }: {
    name: string;
    role: string;
    section: ReportSection;
}) {
    const router = useRouter(), [info, setInfo] = useState<ReportCatalog | null>(null), [error, setError] = useState(''), [open, setOpen] = useState(false);
    useEffect(() => { const c = new AbortController(); api<ReportCatalog>('/reports/catalog', { signal: c.signal }).then(d => { if (!c.signal.aborted)
        setInfo(d); }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Hisobot ochilmadi.'); }); return () => c.abort(); }, []);
    useEffect(() => { if (!open)
        return; const close = (e: KeyboardEvent) => { if (e.key === 'Escape')
        setOpen(false); }; document.addEventListener('keydown', close); return () => document.removeEventListener('keydown', close); }, [open]);
    async function logout() { try {
        await api('/auth/logout', { method: 'POST' });
        window.location.assign('/login');
    }
    catch {
        setError('Chiqish bajarilmadi. Qayta urinib ko‘ring.');
    } }
    if (!info)
        return <main className="loading"><p role={error ? 'alert' : 'status'}>{error || 'Hisobot vakolatlari tekshirilmoqda…'}</p><Button secondary onClick={logout}>Tizimdan chiqish</Button></main>;
    const allowed = info.sections.map(s => s.id), navigate = (path: string) => { setOpen(false); router.push('/dashboard/' + path); };
    return <div style={{ '--brand': info.school.color } as CSSProperties}><aside id="reports-workspace-nav" className={'sidebar ' + (open ? 'open' : '')}><UiButton plain type="button" className="sidebar-close" aria-label="Yon menyuni yopish" onClick={() => setOpen(false)}><X size={20}/></UiButton><div className="school-brand"><span className="brand-icon"><GraduationCap size={26}/></span><div><strong>{info.school.shortName || info.school.name}</strong><small>Hisobotlar kabineti</small></div></div><span className="nav-label">{role === 'TEACHER' ? 'O‘QITUVCHI' : role === 'ACCOUNTANT' ? 'BUXGALTER' : 'YORDAMCHI'} KABINETI</span><nav>{role==='ASSISTANT'&&<StaffAccessLink nav/>}<ReportsNavigation active section={section} navigate={navigate} allowed={allowed}/>{allowed.includes('students') && <UiSidebarItem className="nav-item" onClick={() => navigate('journal')}><BookOpen size={18}/>Elektron jurnal</UiSidebarItem>}{allowed.includes('finance') && <UiSidebarItem className="nav-item" onClick={() => navigate('finance')}><Wallet size={18}/>Moliya</UiSidebarItem>}<UiSidebarItem className="nav-item" onClick={()=>router.push('/account/password')}>Parolni o‘zgartirish</UiSidebarItem></nav><div className="profile"><span className="avatar">{name[0]}</span><div><strong>{name}</strong><small>Hisobotlar</small></div><UiButton onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={18}/></UiButton></div></aside>{open && <UiButton className="backdrop" aria-label="Menyuni yopish" onClick={() => setOpen(false)}/>}<div className="workspace"><UiPageHeader level="topbar" className="topbar"><UiButton plain className="menu-button" aria-label="Menyuni ochish" aria-expanded={open} aria-controls="reports-workspace-nav" onClick={() => setOpen(v => !v)}><Menu /></UiButton><span className="muted">{info.school.name}</span><InboxLink/><span className="secure-label"><ShieldCheck size={16}/>Himoyalangan sessiya</span></UiPageHeader><main className="content"><div className="page-heading"><div><span className="eyebrow">HISOBOTLAR</span><h1>{reportViews.find(v => v.id === section)?.title}</h1><p className="muted">{reportViews.find(v => v.id === section)?.description}</p></div></div>{allowed.includes(section) ? <ReportsManager key={section} section={section}/> : <UiCard as="section" className="card"><h2>Bu hisobotga ruxsat berilmagan</h2><p className="muted">Chap menyudan vakolatingiz doirasidagi hisobotni tanlang.</p></UiCard>}</main></div></div>;
}
