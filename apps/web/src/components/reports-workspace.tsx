'use client';
import {EmployeeModuleLinks} from "./employee-module-links";
import {InboxLink} from './community-workspace';
import { CSSProperties, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, GraduationCap, LogOut, Menu, ShieldCheck, Wallet, X } from 'lucide-react';
import { api } from '@/lib/api';
import {StaffAccessLink} from './staff-access';
import { ReportSection, reportViews } from '@/lib/reports';
import type {Catalog as ReportCatalog} from '@/lib/reports-studio';
import { ReportsNavigation } from './reports-navigation';
import { ReportsManager } from './reports-manager';
import { Button } from './button';
export function ReportsWorkspace({ name, role, section }: {
    name: string;
    role: string;
    section: ReportSection;
}) {
    const actual=section==='overview'?'students':section;
    const router = useRouter(), [info, setInfo] = useState<ReportCatalog | null>(null), [error, setError] = useState(''), [open, setOpen] = useState(false);
    useEffect(() => { const c = new AbortController(); api<ReportCatalog>('/reports/studio/catalog', { signal: c.signal }).then(d => { if (!c.signal.aborted)
        setInfo(d); }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Hisobot ochilmadi.'); }); return () => c.abort(); }, [actual]);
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
    return <div style={{ '--brand': info.school.color } as CSSProperties}><aside id="reports-workspace-nav" className={'sidebar ' + (open ? 'open' : '')}><button type="button" className="sidebar-close" aria-label="Yon menyuni yopish" onClick={() => setOpen(false)}><X size={20}/></button><div className="school-brand"><span className="brand-icon"><GraduationCap size={26}/></span><div><strong>{info.school.shortName || info.school.name}</strong><small>Hisobotlar kabineti</small></div></div><span className="nav-label">{role === 'TEACHER' ? 'O‘QITUVCHI' : role === 'ACCOUNTANT' ? 'BUXGALTER' : role==='PARENT'?'OTA-ONA':role==='STUDENT'?'O‘QUVCHI':'YORDAMCHI'} KABINETI</span><nav>{role==='ASSISTANT'&&<StaffAccessLink nav/>}<ReportsNavigation active section={actual} navigate={navigate} allowed={allowed}/>{allowed.includes('students') && <button className="nav-item" onClick={() => navigate('journal')}><BookOpen size={18}/>Elektron jurnal</button>}{allowed.includes('finance') && <button className="nav-item" onClick={() => navigate('finance')}><Wallet size={18}/>Moliya</button>}<button className="nav-item" onClick={()=>router.push('/account/password')}>Parolni o‘zgartirish</button><EmployeeModuleLinks className={"nav-item"} exclude={["reports"]}/></nav><div className="profile"><span className="avatar">{name[0]}</span><div><strong>{name}</strong><small>Hisobotlar</small></div><button onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={18}/></button></div></aside>{open && <button className="backdrop" aria-label="Menyuni yopish" onClick={() => setOpen(false)}/>}<div className="workspace"><header className="topbar"><button className="menu-button" aria-label="Menyuni ochish" aria-expanded={open} aria-controls="reports-workspace-nav" onClick={() => setOpen(v => !v)}><Menu /></button><span className="muted">{info.school.name}</span><InboxLink/><span className="secure-label"><ShieldCheck size={16}/>Himoyalangan sessiya</span></header><main className="content reports-content">{allowed.includes(actual) ? <ReportsManager key={actual} section={actual}/> : <section className="card"><h2>Bu hisobotga ruxsat berilmagan</h2><p className="muted">Chap menyudan vakolatingiz doirasidagi hisobotni tanlang.</p></section>}</main></div></div>;
}
