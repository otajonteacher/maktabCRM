'use client';
import {EmployeeModuleLinks} from './employee-module-links';
import {BulletinHomeBanner} from './bulletin-inbox';
import {TimetableLink} from './timetable-manager';
import {ParentDirectoryLink} from './parent-directory';
import {GroupDirectoryLink} from './group-directory';
import {InboxLink} from './community-workspace';
import { useEffect, useState } from 'react';
import { BookOpen, GraduationCap, LogOut, ShieldCheck } from 'lucide-react';
import {FinanceWorkspace,FinanceEntryLink} from './finance-workspace';
import {FinanceInfo} from '@/lib/finance';
import { api } from '@/lib/api';
import { civilDate } from '@/lib/academic';
import { JournalPerson, journalName, markNames } from '@/lib/journal';
import { Button } from './button';
import {StaffAccessLink,StaffAccessWorkspace} from './staff-access';
import {StudentExcuses} from './student-excuses';
import { JournalManager } from './journal-manager';
type Mine = {
    students: JournalPerson[];
    items: {
        id: string;
        studentId: string;
        score: number | null;
        status: string;
        comment: string;
        lesson: {
            date: string;
            subjectName: string;
            topic: string;
            ordinal: number;
        };
        assessment: {
            name: string;
            kind: string;
        };
    }[];
    finals: {
        termId: string;
        studentId: string;
        subjectName: string;
        termName: string;
        value: number;
    }[];
    annuals: {
        studentId: string;
        subjectName: string;
        yearName: string;
        value: number;
    }[];
    page: number;
    hasNext: boolean;
};
export function JournalWorkspace({ name, role, attendanceOnly=false }: {
    name: string;
    role: string;
    attendanceOnly?:boolean;
}) {
    const [finance,setFinance]=useState<FinanceInfo|null>(null),[financeChecked,setFinanceChecked]=useState(!['PARENT','ASSISTANT'].includes(role));
    useEffect(()=>{if(!['PARENT','ASSISTANT'].includes(role))return;const c=new AbortController();api<FinanceInfo>('/finance/access',{signal:c.signal}).then(r=>{if(!c.signal.aborted)setFinance(r)}).catch(()=>{if(!c.signal.aborted)setFinance(null)}).finally(()=>{if(!c.signal.aborted)setFinanceChecked(true)});return()=>c.abort()},[role]);
    const [staffAllowed,setStaffAllowed]=useState(false),[staffChecked,setStaffChecked]=useState(role!=='ASSISTANT');
    useEffect(()=>{if(role!=='ASSISTANT')return;const c=new AbortController();api<{allowed:boolean}>('/staff-access/access',{signal:c.signal}).then(d=>{if(!c.signal.aborted)setStaffAllowed(d.allowed)}).catch(()=>{}).finally(()=>{if(!c.signal.aborted)setStaffChecked(true)});return()=>c.abort()},[role]);
    const personal = role === 'PARENT' || role === 'STUDENT';
    const [data, setData] = useState<Mine | null>(null), [page, setPage] = useState(1), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    useEffect(() => { if (!personal || role==='PARENT'&&attendanceOnly)
        return; const c = new AbortController(); setData(null); api<Mine>('/journal/mine?page=' + page, { signal: c.signal }).then(d => { if (!c.signal.aborted)
        setData(d); }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Baholar ochilmadi.'); }); return () => c.abort(); }, [personal, page, role, attendanceOnly]);
    async function logout() { setBusy(true); try {
        await api('/auth/logout', { method: 'POST' });
        window.location.assign('/login');
    }
    catch {
        setError('Chiqish bajarilmadi. Qayta urinib ko‘ring.');
        setBusy(false);
    } }
    if(role==='ASSISTANT'&&(!financeChecked||!staffChecked))return <main className="loading">Vakolatlar tekshirilmoqda…</main>;
    if(role==='ASSISTANT'&&staffAllowed&&!finance?.allowed&&!finance?.journalAllowed)return <StaffAccessWorkspace name={name} role={role}/>;
    if(role==='ASSISTANT'&&finance?.allowed&&!finance.journalAllowed)return <FinanceWorkspace name={name} role={role} view="expenses"/>;
    return <div className="journal-personal"><header className="topbar"><span className="journal-personal-brand"><GraduationCap size={24}/>MaktabCRM</span><span className="muted">{name}</span><InboxLink/><Button secondary disabled={busy} onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={17}/></Button></header><main>{!personal&&<EmployeeModuleLinks className="button secondary"/>}<BulletinHomeBanner/><div className="page-heading"><div><span className="eyebrow">{role === 'TEACHER' ? 'O‘QITUVCHI KABINETI' : role === 'PARENT' ? 'OTA-ONA KABINETI' : role === 'STUDENT' ? 'O‘QUVCHI KABINETI' : 'YORDAMCHI KABINETI'}</span><h1>{personal ? attendanceOnly?'Davomat':'Baholar va natijalar' : attendanceOnly?'Davomat':'Elektron jurnal'}</h1><p className="muted">{personal ? 'Faqat sizga ruxsat berilgan o‘quvchi ma’lumotlari' : 'Sizga biriktirilgan darslar va jurnal vakolatlari'}</p></div><ShieldCheck size={23}/></div>{['TEACHER','ASSISTANT'].includes(role)&&<p><FinanceEntryLink/></p>}{role!=='PARENT'&&<p><Button secondary asChild><a href="/account/password">Parolni o‘zgartirish</a></Button>{['TEACHER','ASSISTANT'].includes(role)&&<a className="button secondary" href="/account/preferences">Mening sozlamalarim</a>}</p>}{role==='PARENT'&&!attendanceOnly&&<p><Button secondary asChild><a href="/dashboard/attendance">Yo‘qlik haqida xabar berish</a></Button></p>}{finance?.allowed&&<p><Button secondary asChild><a href="/dashboard/finance">Moliya kabinetini ochish</a></Button></p>}<p><TimetableLink/></p>{!personal&&<p><Button secondary asChild><a href="/dashboard/attendance">Davomat · Bugungi darslarim</a></Button></p>}<p><Button secondary asChild><a href="/dashboard/exams">Imtihonlar</a></Button></p><p><Button secondary asChild><a href="/dashboard/inbox">Xabarlar va yangi bo‘limlar</a></Button></p>{!personal&&<p><GroupDirectoryLink/></p>}{role==='TEACHER'&&<p><ParentDirectoryLink/></p>}{!personal&&<p><Button secondary asChild><a href="/dashboard/reports">Hisobotlar</a></Button></p>}{role==='ASSISTANT'&&<p><StaffAccessLink/></p>}{error && <p className="alert error" role="alert">{error}</p>}{!personal ? finance&&!finance.journalAllowed?<p className="finance-note">Sizga moliya vakolatlari berilgan. Moliya kabinetiga o‘ting.</p>:<JournalManager attendanceOnly={attendanceOnly}/> : role==='PARENT'&&attendanceOnly?<StudentExcuses/> : !data ? <p role="status">Baholar yuklanmoqda…</p> : <>{data.students.map(p => <section className="card" key={p.id}><div className="card-heading"><div><h2>{journalName(p)}</h2><p className="muted">{p.studentNo}</p></div><BookOpen size={23}/></div><div className="journal-own-marks">{data.items.filter(m => m.studentId === p.id).map(m => <article key={m.id}><div><strong>{m.lesson.subjectName}</strong><small>{civilDate(m.lesson.date)} · {m.lesson.ordinal}-dars · {m.assessment.name}</small>{m.lesson.topic && <p>{m.lesson.topic}</p>}{m.comment && <p className="journal-own-comment">{m.comment}</p>}</div><span className="journal-own-score">{m.status === 'SCORED' ? m.score : markNames[m.status]}</span></article>)}{!data.items.some(m => m.studentId === p.id) && <p className="muted">Bu sahifada baho yo‘q.</p>}</div><h3>Yakunlangan choraklar</h3><div className="journal-policy-list">{data.finals.filter(f => f.studentId === p.id).map(f => <div key={f.termId + f.subjectName}><strong>{f.subjectName} · {f.termName}</strong><span className="journal-score">{f.value}</span></div>)}{!data.finals.some(f => f.studentId === p.id) && <p className="muted">Yakuniy natijalar chorak yopilgach ko‘rinadi.</p>}{data.annuals?.filter(a => a.studentId === p.id).map(a => <div key={a.yearName + a.subjectName}><strong>{a.subjectName} · {a.yearName} · Yillik</strong><span className="journal-score">{a.value}</span></div>)}</div></section>)}{!data.students.length && <section className="card"><h2>Ko‘rish uchun o‘quvchi bog‘lanmagan</h2><p className="muted">Bog‘lanishni tekshirish uchun maktab ma’muriyatiga murojaat qiling.</p></section>}<div className="journal-actions"><Button secondary disabled={page === 1} onClick={() => setPage(page - 1)}>Oldingi</Button><span>{page}-sahifa</span><Button secondary disabled={!data.hasNext} onClick={() => setPage(page + 1)}>Keyingi</Button></div></>}</main></div>;
}
