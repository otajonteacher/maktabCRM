'use client';
import {ExamManager,ExamWorkspace} from './exam-manager';
import type {ExamView} from '@/lib/exams';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {CommunityManager,CommunityWorkspace,InboxLink,CommunityPage,communityTitles} from './community-workspace';
import {DirectorOverview,DirectorReadiness} from './director-overview';
import { AuditTable } from '@/components/audit-table';
import { AuditHistory } from '@/components/audit-history';
import {StaffManager} from '@/components/staff-manager';
import type {StaffSummary} from '@/lib/staff';
import { AcademicManager } from '@/components/academic-manager';
import type { AcademicKind, AcademicSummary } from '@/lib/academic';
import { DirectorNavigation } from './director-navigation';
import type { Audit, AuditPage } from '@/lib/audit';
import { CSSProperties, FormEvent, useEffect, useState } from 'react';
import { GraduationCap, Briefcase, Layers, CalendarDays, CheckCircle2, BookOpen, Wallet, ChartColumn, ShieldCheck, LogOut, Menu, X, ArrowUpRight, FileText, MessagesSquare, ClipboardList } from 'lucide-react';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import {GroupManager} from './group-manager';
import {UsersManager} from './users-manager';
import {StaffAccessManager,StaffAccessWorkspace} from './staff-access';
import {UserView,userViews} from '@/lib/users';
import {ReportsManager} from './reports-manager';
import {ReportsWorkspace} from './reports-workspace';
import {ReportSection,reportViews} from '@/lib/reports';
import type {GroupMode} from '@/lib/groups';
import {StudentManager} from './student-manager';
import {StudentSummary,StudentStatus} from '@/lib/students';
import { schoolDate } from '@/lib/dates';
import { UnavailableWorkspace } from './unavailable-workspace';
import {ScheduleManager} from './schedule-manager';
import {JournalManager} from './journal-manager';
import {GradingSettings} from './grading-settings';
import {JournalWorkspace} from './journal-workspace';
import {FinanceManager,financeViews} from './finance-manager';
import {FinanceWorkspace} from './finance-workspace';
import type {FinanceView} from '@/lib/finance';
type School = {name: string; shortName: string; slogan: string; color: string; version: number};
type User = {id: string; name: string; login: string; role: string};
function ink(hex: string) {const c = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(n => n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4); return .2126*c[0]+.7152*c[1]+.0722*c[2] > .179 ? '#111111' : '#ffffff';}
export function Dashboard({page = 'home', groupMode = 'INTERNAL_GROUP', financeView = 'overview', reportSection = 'overview',userView='accounts',communityView='',examView='list',academicKind='years',studentStatus=''}: {page?: 'home' | 'settings' | 'audit' | 'academic' | 'classes' | 'staff' | 'students' | 'groups' | 'plans' | 'schedule' | 'journal' | 'attendance' | 'grading' | 'users' | 'finance' | 'reports' | 'staff-access' | 'exams' | CommunityPage; examView?:ExamView; academicKind?:AcademicKind; studentStatus?:StudentStatus|''; communityView?:string; groupMode?: GroupMode; financeView?: FinanceView; reportSection?:ReportSection;userView?:UserView}) {
  const router = useRouter();
  const [user,setUser] = useState<User|null>(null); const [school,setSchool] = useState<School|null>(null); const [draft,setDraft] = useState<School|null>(null);
  const [students,setStudents]=useState<StudentSummary|null>(null);
  const [staff,setStaff]=useState<StaffSummary|null>(null);
  const [academic,setAcademic] = useState<AcademicSummary|null>(null);
  const [events,setEvents] = useState<Audit[]>([]); const [open,setOpen] = useState(false); const [error,setError] = useState(''); const [notice,setNotice] = useState(''); const [busy,setBusy] = useState(false);
  async function refresh(background = false, signal?: AbortSignal) {
    const options = {signal, ...(background ? {headers: {'x-background-refresh':'1'}} : {})};
    const [branding,history,structure,personnel,learners] = await Promise.all([api<School>('/school',options), page === 'home' ? api<AuditPage>('/audit?limit=5',options) : Promise.resolve(null), page === 'home' ? api<AcademicSummary>('/academic/summary',options) : Promise.resolve(null), page === 'home' ? api<StaffSummary>('/staff/summary',options) : Promise.resolve(null),page==='home'?api<StudentSummary>('/students/summary',options):Promise.resolve(null)]);
    if (!signal?.aborted) {setSchool(branding); if (history) setEvents(history.items); if (structure) setAcademic(structure); if(personnel) setStaff(personnel);if(learners)setStudents(learners);} return branding;
  }
  useEffect(() => {
    const controller = new AbortController();
    let directorReady = false;
    async function start() {try {const me = await api<User>('/auth/me', {signal: controller.signal}); if (controller.signal.aborted) return; if((me as User&{mustChangePassword?:boolean}).mustChangePassword){window.location.assign('/account/password');return}setUser(me); if (me.role !== 'DIRECTOR') return; const s = await refresh(false, controller.signal); if (!controller.signal.aborted) {setDraft(s); directorReady = true;}} catch {if (!controller.signal.aborted) window.location.assign('/login');}}
    start(); const interval = setInterval(() => {if (directorReady && !document.hidden) refresh(true, controller.signal).catch(() => {if (!controller.signal.aborted) setError('Yangilash amalga oshmadi. Qayta kiring yoki ulanishni tekshiring.');});},10000);
    return () => {controller.abort(); clearInterval(interval);};
  },[page]);
  useEffect(() => {if (school) document.title = `${school.name} — direktor paneli`;},[school]);
  useEffect(()=>{if(user?.role!=='DIRECTOR'||!school||!draft)return;const selected=document.querySelectorAll<HTMLElement>('#dashboard-sidebar nav [aria-current=page]'),item=selected[selected.length-1],nav=item?.closest('nav');if(item&&nav)nav.scrollTop=Math.max(0,item.offsetTop-nav.offsetTop-nav.clientHeight/2+item.clientHeight/2)},[page,communityView,academicKind,studentStatus,financeView,reportSection,userView,examView,groupMode,user?.role,!!school,!!draft,open]);
  useEffect(() => {if (!open) return; const close = (e: KeyboardEvent) => {if(e.key === 'Escape') {setOpen(false); document.querySelector<HTMLButtonElement>('.menu-button')?.focus();}}; document.addEventListener('keydown',close); return () => document.removeEventListener('keydown',close);},[open]);
  function go(value: string) {setOpen(false); router.push(value === 'home' ? '/dashboard' : `/dashboard/${value}`);}
  async function save(e: FormEvent) {e.preventDefault(); if (!draft) return; setBusy(true); setError(''); setNotice(''); try {const saved = await api<School>('/school',{method:'PATCH',body:JSON.stringify(draft)}); setSchool(saved); setDraft(saved); await refresh(); setNotice('Maktab sozlamalari saqlandi. O‘zgarish auditga yozildi.');} catch(e) {setError(e instanceof Error ? e.message : 'Saqlanmadi.');} finally {setBusy(false);}}
  async function logout() {try {await api('/auth/logout',{method:'POST'}); window.location.assign('/login');} catch {setError('Chiqish bajarilmadi. Qayta urinib ko‘ring.');}}
  if(user&&page==='exams'&&user.role!=='DIRECTOR')return ['TEACHER','PARENT','STUDENT'].includes(user.role)?<ExamWorkspace name={user.name} role={user.role} view={examView}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&['messages','announcements','points','kpi','inbox'].includes(page)&&user.role!=='DIRECTOR')return <CommunityWorkspace name={user.name} role={user.role} page={page as CommunityPage} view={communityView}/>;
  if(user&&page==='staff-access'&&user.role!=='DIRECTOR')return user.role==='ASSISTANT'?<StaffAccessWorkspace name={user.name} role={user.role}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='users'&&user.role!=='DIRECTOR')return <UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='reports'&&user.role!=='DIRECTOR')return <ReportsWorkspace name={user.name} role={user.role} section={reportSection}/>;
  if (user && (user.role==='ACCOUNTANT'||['ASSISTANT','PARENT'].includes(user.role)&&page==='finance')) return <FinanceWorkspace name={user.name} role={user.role} view={financeView}/>;
  if (user && ['TEACHER','ASSISTANT','PARENT','STUDENT'].includes(user.role)) return <JournalWorkspace name={user.name} role={user.role}/>;
  if (user && user.role !== 'DIRECTOR') return <UnavailableWorkspace name={user.name} role={user.role}/>;
  if (!user || !school || !draft) return <main className="loading" role="status">Himoyalangan kabinet ochilmoqda…</main>;
  const style = {'--brand':school.color,'--brand-ink':ink(school.color)} as CSSProperties;
  const date = schoolDate(new Date());
  const initials = user.name.split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase();
  const table = <AuditTable items={events}/>;
  return <div style={style}><aside id="dashboard-sidebar" className={`sidebar director-sidebar ${open ? 'open':''}`}><button type="button" className="sidebar-close" onClick={() => setOpen(false)} aria-label="Yon menyuni yopish"><X size={20}/></button><div className="school-brand"><span className="brand-icon"><GraduationCap size={26}/></span><div><strong>{school.shortName || school.name}</strong><small>{school.slogan || 'Maktab boshqaruvi'}</small></div></div><DirectorNavigation page={page} groupMode={groupMode} financeView={financeView} reportSection={reportSection} userView={userView} communityView={communityView} examView={examView} academicKind={academicKind} studentStatus={studentStatus} onNavigate={()=>setOpen(false)}/><div className="profile"><span className="avatar">{initials}</span><div><strong>{user.name}</strong><small>Direktor</small></div><button onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={18}/></button></div></aside>{open && <button className="backdrop" onClick={() => setOpen(false)} aria-label="Menyuni yopish"/>}
  <div className="workspace"><header className="topbar director-topbar"><button className="menu-button" onClick={() => setOpen(!open)} aria-label={open ? "Menyuni yopish" : "Menyuni ochish"} aria-expanded={open} aria-controls="dashboard-sidebar"><Menu/></button><span className="muted">{school.name}</span><div><InboxLink/><span className="secure-label"><ShieldCheck size={16}/>Himoyalangan sessiya</span><span className="avatar">{initials}</span></div></header><main className="content"><div className="page-heading"><div><span className="eyebrow">DIREKTOR PANELI</span><h1>{['messages','announcements','points','kpi','inbox'].includes(page)?communityTitles[page as CommunityPage]:page==='finance'?(financeViews.find(v=>v.id===financeView)?.title||'Moliya'):page==='reports'?(reportViews.find(v=>v.id===reportSection)?.title||'Hisobotlar'):page==='exams'?'Imtihonlar':page==='grading' ? 'Baholash siyosati' : page==='journal' ? 'Elektron jurnal' : page==='attendance' ? 'Davomat' : page==='staff-access' ? 'Xodimlarning kirish ma’lumotlari' : page==='users' ? (userViews.find(v=>v.id===userView)?.title||'Foydalanuvchilar') : page==='settings' ? 'Maktab sozlamalari' : page==='audit' ? 'O‘zgarishlar jurnali' : page==='academic' ? 'O‘quv tuzilmasi' : page==='classes' ? 'Sinflar' : page==='staff' ? 'Xodimlar' : page==='students'?'O‘quvchilar':page==='schedule'?'Dars jadvali':page==='plans'?'Fan rejasi':page==='groups'?(groupMode==='LEVEL_GROUP'?'Daraja guruhlari':'Sinf guruhlari'):'Bosh sahifa'}</h1><p className="muted">{page==='exams'?'Imtihonlar, savollar va tasdiqlangan natijalar':['messages','announcements','points','kpi','inbox'].includes(page)?'Ruxsatlar, aniq auditoriya va o‘zgarishlar tarixi bilan boshqaruv':page==='finance'?(financeViews.find(v=>v.id===financeView)?.description||'Moliya'):page==='reports'?(reportViews.find(v=>v.id===reportSection)?.description||'Maktab faoliyati tahlili'):page==='home' ? 'Maktabning bugungi holati va muhim vazifalar':page==='grading' ? '100 ballik baholash, formula versiyalari va hisoblash qoidalari' : page==='journal' ? 'Darslar, baholar va avtomatik natijalar' : page==='attendance' ? 'Elektron jurnal bilan yagona dars davomati' : page==='staff-access' ? 'Login kartalari, vaqtinchalik parollar va xavfsiz tarqatish' : page==='users' ? (userViews.find(v=>v.id===userView)?.description||'Akkauntlar va vakolatlar') : page==='settings' ? 'Maktab nomi va yagona brend ko‘rinishi':page==='academic' ? 'O‘quv yillari, choraklar, fanlar va xonalar':page==='classes' ? 'O‘quv yili bo‘yicha sinflar, smena va sig‘im':page==='staff' ? 'Xodim kartalari, o‘qituvchilar va fan biriktirishlari':page==='students'?'O‘quvchi kartalari, sinflar va vasiylar':page==='schedule'?'Hafta, smena, sinf, guruh, o‘qituvchi va xona':page==='plans'?'Sinf, fan, o‘qitish tartibi va o‘qituvchi davrlari':page==='groups'?'Fan rejasi, guruhlar va a’zolik tarixi':'Muhim amallar va oldingi/yangi qiymatlar'}</p></div><span className="date"><CalendarDays size={16}/>{date}</span></div>{error && <p role="alert" className="alert error">{error}</p>}{notice && <p role="status" className="alert success">{notice}</p>}
  {['messages','announcements','points','kpi','inbox'].includes(page)?<CommunityManager page={page as CommunityPage} view={communityView} role={user.role}/>:page==='staff-access'?<StaffAccessManager/>:page==='reports'?<ReportsManager key={reportSection} section={reportSection}/>:page==='finance'?<FinanceManager view={financeView}/>:page==='exams'?<ExamManager view={examView}/>:page==='journal'?<JournalManager/>:page==='attendance'?<JournalManager attendanceOnly/>:page==='grading'?<GradingSettings/>:page==='users'?<UsersManager key={userView} view={userView}/>:page==='schedule'?<ScheduleManager/>:page==='plans'?<GroupManager plansOnly/>:page==='groups'?<GroupManager mode={groupMode}/>:page==='students'?<StudentManager key={studentStatus} initialStatus={studentStatus}/>:page==='staff' ? <StaffManager/> : page==='academic'||page==='classes' ? <AcademicManager key={page} classes={page==='classes'} initialKind={academicKind} onSectionChange={value=>go('academic?section='+value)} onStructure={() => go('academic')}/> : page==='settings' ? <><DirectorReadiness/><section className="card"><div className="card-heading"><div><h2>O‘quv tuzilmasi</h2><p className="muted">Yillar, choraklar, fanlar va xonalarni boshqaring</p></div><Button secondary onClick={() => go('academic')}>Sozlash<ArrowUpRight size={16}/></Button></div></section><section className="card"><div className="card-heading"><div><h2>Baholash siyosati</h2><p className="muted">100 ballik tizim, chorak va yillik hisoblash qoidalari</p></div><Button secondary onClick={() => go('journal/grading')}>Sozlash<ArrowUpRight size={16}/></Button></div></section><section className="card settings-card"><h2>Brend va ko‘rinish</h2><form onSubmit={save}><label>Maktab nomi<input required maxLength={200} value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})}/></label><label>Qisqa nom<input maxLength={40} value={draft.shortName} onChange={e => setDraft({...draft,shortName:e.target.value})}/></label><label>Shior<input maxLength={300} value={draft.slogan} onChange={e => setDraft({...draft,slogan:e.target.value})}/></label><label>Asosiy rang<div className="color-field"><input type="color" value={draft.color} onChange={e => setDraft({...draft,color:e.target.value})}/><span>{draft.color}</span></div></label><div className="brand-preview" style={{borderColor:draft.color}}><GraduationCap style={{color:draft.color}}/><strong>{draft.shortName || draft.name}</strong><small>{draft.slogan}</small></div><Button disabled={busy}>{busy?'Saqlanmoqda…':'Saqlash'}</Button></form></section></>
  : page==='audit' ? <AuditHistory/>
  : <><section className="quick-actions"><strong>Tezkor amallar</strong><div><Button onClick={() => go('academic')}><Layers size={16}/>O‘quv tuzilmasi</Button><Button secondary onClick={()=>go('students')}><GraduationCap size={16}/>O‘quvchilar</Button><Button secondary asChild><Link href="/dashboard/finance/payments" prefetch={false}><Wallet size={16}/>To‘lovlar</Link></Button><Button secondary onClick={()=>go('schedule')}><CalendarDays size={16}/>Jadval</Button></div></section><DirectorOverview students={students} color={school.color}><section className="card"><div className="card-heading"><h2>Sinflar to‘lishi</h2><Button secondary asChild><Link href="/dashboard/classes" prefetch={false}>Sinflarni ochish<ArrowUpRight size={14}/></Link></Button></div><div className="student-occupancy">{students?.occupancy.map(row=><div key={row.label}><div><strong>{row.label}</strong><span>{row.students} / {row.capacity} o‘rin</span></div><progress value={row.students} max={Math.max(row.capacity,1)} aria-label={row.label+' to‘lishi'}/></div>)||<p className="empty">Yuklanmoqda…</p>}</div>{academic&&!academic.year&&<p className="muted">Faol o‘quv yili belgilanganda uning sinflari hisoblanadi.</p>}</section>
  </DirectorOverview><section className="card"><div className="card-heading"><div><h2>So‘nggi o‘zgarishlar <span className="count-badge">{events.length} ta</span></h2><p className="muted">Muallif, vaqt va tegishli oldingi/yangi qiymatlar</p></div><button className="text-button" onClick={() => go('audit')}>Barcha o‘zgarishlar<ArrowUpRight size={14}/></button></div>{table}</section><section className="card"><h2>Bo‘limlarga tez o‘tish</h2><div className="module-grid">{[
    {Icon:GraduationCap,label:'O‘quvchilar',sub:students?`Faol: ${students.total} · O‘g‘il: ${students.boys} · Qiz: ${students.girls}${students.unknown?` · Ko‘rsatilmagan: ${students.unknown}`:''}`:'Yuklanmoqda…',href:'/dashboard/students'},
    {Icon:Briefcase,label:'Xodimlar',sub:staff?`Faol: ${staff.total} · O‘qituvchi: ${staff.teachers}`:'Yuklanmoqda…',href:'/dashboard/staff'},
    {Icon:CalendarDays,label:'Dars jadvali',sub:'Sinf, o‘qituvchi va xona jadvali',href:'/dashboard/schedule'},
    {Icon:CheckCircle2,label:'Davomat',sub:'Darslar bo‘yicha qatnashuv',href:'/dashboard/attendance'},
    {Icon:ClipboardList,label:'Imtihonlar',sub:'Variantlar, onlayn topshirish va natijalar',href:'/dashboard/exams'},
    {Icon:BookOpen,label:'Elektron jurnal',sub:'Baholar va darslar',href:'/dashboard/journal'},
    {Icon:Wallet,label:'Moliya',sub:'To‘lovlar, hisoblar va qarzdorlik',href:'/dashboard/finance'},
    {Icon:MessagesSquare,label:'Xabarlar',sub:'Platforma xabarlari va SMS',href:'/dashboard/messages'},
    {Icon:FileText,label:'E’lonlar',sub:'Maktab va tanlangan auditoriya uchun',href:'/dashboard/announcements'},
    {Icon:CheckCircle2,label:'Jarima va rag‘bat ballari',sub:'O‘quvchilar intizomi va yutuqlari',href:'/dashboard/points/penalties'},
    {Icon:ChartColumn,label:'Xodimlar KPI',sub:'Mezonlar, baholash va natijalar',href:'/dashboard/kpi/results'},
    {Icon:ChartColumn,label:'Hisobotlar',sub:'Maktab faoliyati tahlili',href:'/dashboard/reports'},
  ].map(({Icon,label,sub,href},index)=>{const content=<><span className="module-icon"><Icon size={20}/></span><span><strong>{label}</strong><small>{sub}</small></span><ArrowUpRight size={14} aria-hidden="true"/></>;return href?<Link className={`module-tile home-card-link tone-${index%4}`} key={label} href={href} prefetch={false}>{content}</Link>:<button type="button" className={`module-tile tone-${index%4}`} key={label} disabled title="Keyingi bosqichda ishga tushadi">{content}</button>})}</div></section></>}
  <footer className="muted">{school.name} · Maktab boshqaruvi</footer></main></div></div>;
}
