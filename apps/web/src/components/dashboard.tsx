'use client';
import { StudentWorkspace } from "./student-workspace";
import { canOpenOperationalPage, operationalPageKey } from "@/lib/operational-pages";
import {DelegatedWorkspace,EmployeeModulePage} from "./delegated-workspace";
import {EmployeeCapability,employeePageModule,expandedEmployeeGrant} from "@/lib/employee-capabilities";
import {DirectorApprovalCenter} from './director-approvals';
import {DeputyWorkspace} from './deputy-workspace';
import {ParentPortalWorkspace} from './parent-portal-workspace';
import {TeacherWorkspace} from './teacher-workspace';
import {SecurityStudio,SecurityWorkspace} from './security-studio';
import {BulletinHomeBanner} from './bulletin-inbox';
import {Attendance,AttendanceWorkspace} from './attendance-workspace';
import {DashboardBack} from './dashboard-back';
import {Substitutions,SubstitutionWorkspace} from './substitutions';
import {TimetableManager,TimetablePersonal} from './timetable-manager';
import {ParentDirectory,ParentWorkspace} from './parent-directory';
import {ClassManager} from './class-manager';
import {SchoolSettings} from './school-settings';
import {SettingsCatalog} from './settings-catalog';
import {SchoolBrand,brandPalette,brandLogo,monogram} from '@/lib/branding';
import {ExamManager,ExamWorkspace} from './exam-manager';
import type {ExamView} from '@/lib/exams';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {CommunityManager,CommunityWorkspace,InboxLink,CommunityPage,communityTitles} from './community-workspace';
import {DirectorOverview} from './director-overview';
import {StaffManager} from '@/components/staff-manager';
import type {StaffSummary} from '@/lib/staff';
import type { AcademicKind } from '@/lib/academic';
import { DirectorNavigation } from './director-navigation';
import { CSSProperties, useEffect, useState } from 'react';
import { GraduationCap, Layers, CalendarDays, ShieldCheck, LogOut, Menu, X, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import {GroupDirectory,GroupDirectoryWorkspace} from './group-directory';
import {LevelGroupPersonal} from './level-group-workspace';
import {GroupManager} from './group-manager';
import {StaffOfficeWorkspace} from './staff-office-workspace';
import {UserView,userViews} from '@/lib/users';
import {ReportsManager} from './reports-manager';
import {ReportsWorkspace} from './reports-workspace';
import {ReportSection,reportViews} from '@/lib/reports';
import type {GroupMode} from '@/lib/groups';
import {StudentManager} from './student-manager';
import {StudentSummary,StudentStatus} from '@/lib/students';
import { schoolDate } from '@/lib/dates';
import { UnavailableWorkspace } from './unavailable-workspace';
import {JournalManager} from './journal-manager';
import {GradingSettings} from './grading-settings';
import {JournalWorkspace} from './journal-workspace';
import {FinanceManager,financeViews} from './finance-manager';
import {AccountantWorkspace} from './accountant-workspace';
import {CashierWorkspace} from './cashier-workspace';
import {CashPayoutManagement} from './cashier-payouts';
import {FinanceWorkspace} from './finance-workspace';
import type {FinanceView} from '@/lib/finance';
type School = SchoolBrand;
type EmployeeAccess = {grants: EmployeeCapability[]; name: string};
type User = {staffType?:string;securityRole?:string;id: string; name: string; login: string; role: string};
function ink(hex: string) {const c = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(n => n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4); return .2126*c[0]+.7152*c[1]+.0722*c[2] > .179 ? '#111111' : '#ffffff';}
export function Dashboard({page = 'home', groupMode = 'INTERNAL_GROUP', financeView = 'overview', reportSection = 'overview',userView='accounts',communityView='',examView='list',academicKind='years',studentStatus='',studentAccess=false,accessPupil,scheduleView='main'}: {page?: 'approvals' | 'parent'|'homeroom' | 'profile' | 'home' | 'settings' | 'audit' | 'academic' | 'classes' | 'staff' | 'students' | 'parents' | 'groups' | 'plans' | 'group-list' | 'schedule' | 'journal' | 'attendance' | 'grading' | 'users' | 'finance' | 'reports' | 'staff-access' | 'exams' | CommunityPage; scheduleView?:'main'|'times'|'assignments'|'substitutions'; examView?:ExamView; academicKind?:AcademicKind; studentStatus?:StudentStatus|''; studentAccess?:boolean; accessPupil?:string; communityView?:string; groupMode?: GroupMode; financeView?: FinanceView; reportSection?:ReportSection;userView?:UserView}) {
  const router = useRouter();
  const [permissions,setPermissions]=useState<EmployeeAccess|null>(null);
  const [user,setUser] = useState<User|null>(null); const [school,setSchool] = useState<School|null>(null); const [draft,setDraft] = useState<School|null>(null);
  const [students,setStudents]=useState<StudentSummary|null>(null);
  const [staff,setStaff]=useState<StaffSummary|null>(null);
  const [open,setOpen] = useState(false); const [error,setError] = useState('');
  async function refresh(background = false, signal?: AbortSignal, technical = false) {
    const options = {signal, ...(background ? {headers: {'x-background-refresh':'1'}} : {})};
    const [branding,personnel,learners] = await Promise.all([api<School>(technical?'/school/identity':'/school/brand',options), page === 'home' ? api<StaffSummary>('/staff/summary',options) : Promise.resolve(null),page==='home'?api<StudentSummary>('/students/summary',options):Promise.resolve(null)]);
    if (!signal?.aborted) {setSchool(branding); if(personnel) setStaff(personnel);if(learners)setStudents(learners);} return branding;
  }
  useEffect(() => {
    const controller = new AbortController();
    let directorReady = false, technical = false;
    async function start() {try {const me = await api<User>('/auth/me', {signal: controller.signal}); if (controller.signal.aborted) return; if((me as User&{mustChangePassword?:boolean}).mustChangePassword){window.location.assign('/account/password');return}if(!['DIRECTOR','PARENT','STUDENT'].includes(me.role)){const own=await api<{access:EmployeeAccess}>('/security-studio/access',{signal:controller.signal});if(controller.signal.aborted)return;setPermissions(own.access)}setUser(me); technical=me.securityRole==='ADMIN'; if (me.role !== 'DIRECTOR'&&!technical) return; const s = await refresh(false, controller.signal,technical); if (!controller.signal.aborted) {setDraft(s); directorReady = true;}} catch {if (!controller.signal.aborted) window.location.assign('/login');}}
    start(); const interval = setInterval(() => {if (directorReady && !document.hidden) refresh(true, controller.signal,technical).catch(() => {if (!controller.signal.aborted) setError('Yangilash amalga oshmadi. Qayta kiring yoki ulanishni tekshiring.');});},10000);
    return () => {controller.abort(); clearInterval(interval);};
  },[page]);
  useEffect(() => {if (school) {document.title = `${school.shortName||school.name} — ${user?.securityRole==='ADMIN'?'Texnik administrator':'direktor paneli'}`;const icon=document.querySelector<HTMLLinkElement>('link[rel=icon]');if(icon)icon.href=brandLogo(school,'favicon')}},[school,user?.securityRole]);
  useEffect(()=>{if(user?.role!=='DIRECTOR'||!school||!draft)return;const selected=document.querySelectorAll<HTMLElement>('#dashboard-sidebar nav [aria-current=page]'),item=selected[selected.length-1],nav=item?.closest('nav');if(item&&nav)nav.scrollTop=Math.max(0,item.offsetTop-nav.offsetTop-nav.clientHeight/2+item.clientHeight/2)},[page,communityView,academicKind,studentStatus,financeView,reportSection,userView,examView,groupMode,user?.role,!!school,!!draft,open]);
  useEffect(() => {if (!open) return; const close = (e: KeyboardEvent) => {if(e.key === 'Escape') {setOpen(false); document.querySelector<HTMLButtonElement>('.menu-button')?.focus();}}; document.addEventListener('keydown',close); return () => document.removeEventListener('keydown',close);},[open]);
  function go(value: string) {setOpen(false); router.push(value === 'home' ? '/dashboard' : `/dashboard/${value}`);}
  async function logout() {try {await api('/auth/logout',{method:'POST'}); window.location.assign('/login');} catch {setError('Chiqish bajarilmadi. Qayta urinib ko‘ring.');}}
  const employeeGrant = permissions?.grants.find((grant) => grant.module === employeePageModule[page]);
  const employeePage = user && employeeGrant && (
    employeeGrant.deniedActions?.includes("read") ||
    (employeeGrant.pagePermissions != null && !canOpenOperationalPage(employeeGrant, operationalPageKey(page, examView, reportSection, communityView, studentStatus))) ||
    (user.role !== 'DIRECTOR' && (expandedEmployeeGrant(employeeGrant) ||
      employeeGrant.module === "finance" && employeeGrant.financePermissions != null))
  ) ? (
    <EmployeeModulePage role={user.role} grant={employeeGrant} page={page}
      financeView={financeView} examView={examView} reportSection={reportSection} communityView={communityView} studentStatus={studentStatus}/>
  ) : null;
  const technicalAdmin=user?.securityRole==='ADMIN';
  if(user?.securityRole==='CASHIER' && user.staffType==='CASHIER') {
    if (['home','finance','students','profile','announcements','kpi'].includes(page))
      return <CashierWorkspace name={user.name} page={page}/>;
    return <UnavailableWorkspace name={user.name} role={user.role}/>;
  }
  if(user?.role==='ACCOUNTANT' && !technicalAdmin) {
    if (['home','finance','reports','students','messages','profile'].includes(page))
      return <AccountantWorkspace name={user.name} page={page} view={financeView} grant={permissions?.grants.find(grant => grant.module==='finance')}/>;
    return <UnavailableWorkspace name={user.name} role={user.role}/>;
  }
  if(!technicalAdmin){
  if(user?.role==='ASSISTANT'&&user.securityRole==='DEPUTY'&&user.staffType==='OIBDO')
    return <DeputyWorkspace name={user.name} page={page} employeeGrants={permissions?.grants ?? []}
      scheduleView={scheduleView} communityView={communityView} reportSection={reportSection}>
      {employeePage}
    </DeputyWorkspace>;
  if(user&&permissions&&employeePage)
    return <DelegatedWorkspace name={user.name} roleName={permissions.name} grants={permissions.grants} page={page}>
      {employeePage}
    </DelegatedWorkspace>;
  if(user&&permissions&&page==='home'&&((user.role==='ACCOUNTANT'&&permissions.grants.some(g=>g.module==='finance'&&g.financePermissions!=null))||(permissions.grants.some(expandedEmployeeGrant)&&((user.role==='ACCOUNTANT'&&!permissions.grants.find(g=>g.module==='finance')?.read)||(user.role==='ASSISTANT'&&user.staffType!=='OIBDO')))))return <DelegatedWorkspace name={user.name} roleName={permissions.name} grants={permissions.grants} page="home"/>;
  if(user?.role==='STUDENT'){
    const section=page==='schedule'?'schedule':page==='journal'||page==='grading'?'grades':page==='attendance'?'attendance':
      page==='points'?'discipline':page==='exams'?'exams':['messages','announcements','inbox'].includes(page)?'messages':page==='profile'?'profile':'home';
    return <StudentWorkspace section={section}/>;
  }
  if(user?.role==='PARENT')return <ParentPortalWorkspace name={user.name} page={page} section={communityView}/>;
  if(user&&page==='parent')return <UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user?.role==='TEACHER')return <TeacherWorkspace name={user.name} permissions={permissions?.grants} page={page} communityView={communityView} reportSection={reportSection} scheduleView={scheduleView}/>;
  if(user&&page==='homeroom')return <UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='home'&&user.securityRole==='AUDITOR')return <SecurityWorkspace name={user.name} section="audit"/>;
  if(user&&page==='attendance'&&user.role==='PARENT')return <JournalWorkspace name={user.name} role={user.role} attendanceOnly/>;
  if(user&&page==='attendance'&&user.role!=='DIRECTOR')return ['TEACHER','ASSISTANT'].includes(user.role)?<AttendanceWorkspace name={user.name}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='schedule'&&scheduleView==='substitutions'&&user.role!=='DIRECTOR')return <SubstitutionWorkspace name={user.name}/>;
  if(user&&page==='schedule'&&user.role!=='DIRECTOR')return <TimetablePersonal role={user.role} name={user.name} view={scheduleView==='substitutions'?'main':scheduleView}/>;
  if(user&&page==='parents'&&user.role!=='DIRECTOR')return ['TEACHER','ACCOUNTANT','ASSISTANT'].includes(user.role)?<ParentWorkspace name={user.name}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='groups'&&groupMode==='LEVEL_GROUP'&&user.role!=='DIRECTOR')return user.role==='ASSISTANT'?<LevelGroupPersonal name={user.name}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='group-list'&&user.role!=='DIRECTOR')return ['TEACHER','ASSISTANT'].includes(user.role)?<GroupDirectoryWorkspace name={user.name} role={user.role}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='exams'&&user.role!=='DIRECTOR')return ['TEACHER','PARENT','STUDENT','ASSISTANT'].includes(user.role)?<ExamWorkspace name={user.name} role={user.role} view={examView}/>:<UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&['messages','announcements','points','kpi','inbox'].includes(page)&&user.role!=='DIRECTOR')return <CommunityWorkspace name={user.name} role={user.role} page={page as CommunityPage} view={communityView}/>;
  if(user&&['users','staff-access','audit'].includes(page)&&user.role!=='DIRECTOR')return <SecurityWorkspace name={user.name} section={page==='audit'?'audit':page==='staff-access'||userView==='staff'?'staff':userView==='permissions'?'rights':userView==='sessions'?'sessions':userView==='audit'?'audit':'users'}/>;
  if(user&&['staff','staff-access'].includes(page)&&user.role==='ASSISTANT')return <StaffOfficeWorkspace name={user.name}/>;
  if(user&&page==='reports'&&user.role!=='DIRECTOR')return <ReportsWorkspace name={user.name} role={user.role} section={reportSection}/>;
  if (user && (user.role==='ACCOUNTANT'||['ASSISTANT','PARENT','TEACHER'].includes(user.role)&&page==='finance')) return <FinanceWorkspace name={user.name} role={user.role} view={financeView}/>;
  if(user&&page==='grading'&&!['DIRECTOR','ASSISTANT'].includes(user.role))return <UnavailableWorkspace name={user.name} role={user.role}/>;
  if(user&&page==='grading'&&user.role==='ASSISTANT')return <main className="journal-personal"><GradingSettings/></main>;
  if (user && ['TEACHER','ASSISTANT','PARENT','STUDENT'].includes(user.role)) return <JournalWorkspace name={user.name} role={user.role} attendanceOnly={page==='attendance'}/>;
  if (user && user.role !== 'DIRECTOR') return <UnavailableWorkspace name={user.name} role={user.role}/>;
  }
  if (!user || !school || !draft) return <main className="loading" role="status">Himoyalangan kabinet ochilmoqda…</main>;
  const style = {'--brand':school.color,'--brand-ink':ink(school.color)} as CSSProperties;
  const date = schoolDate(new Date());
  const initials = user.name.split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase();
  const palette=brandPalette(school.color,school.menuTheme,school.menuBackground,school.menuActiveColor,school.buttonColor,school.logoBackground);
  const custom=school.brandingConfigured?{'--sidebar-bg':palette.menu,'--sidebar-active':palette.active,'--sidebar-active-ink':palette.activeInk,'--sidebar-text':palette.menuInk,'--sidebar-muted':palette.muted,'--sidebar-line':palette.line,'--sidebar-surface':palette.menu,'--brand':palette.color,'--brand-ink':palette.ink,'--dh-amber':palette.color,'--button-color':palette.button,'--button-ink':palette.buttonInk,'--logo-background':palette.logo,'--logo-ink':palette.logoInk}:{};
  return <div className={(school.brandingConfigured?'branded-dashboard ':'')+(page==='finance'?'finance-layout':'')} style={{...style,...custom} as CSSProperties}><aside id="dashboard-sidebar" className={`sidebar director-sidebar ${open ? 'open':''}`}><button type="button" className="sidebar-close" onClick={() => setOpen(false)} aria-label="Yon menyuni yopish"><X size={20}/></button><div className="school-brand"><span className="brand-icon">{school.hasSquare?<img src={brandLogo(school)} alt="Maktab logosi"/>:school.brandingConfigured?monogram(school.shortName||school.name):<GraduationCap size={26}/>}</span><div><strong>{school.shortName || school.name}</strong><small>{school.slogan || 'Maktab boshqaruvi'}</small></div></div><DirectorNavigation technicalAdmin={technicalAdmin} scheduleView={scheduleView} page={page} groupMode={groupMode} financeView={financeView} reportSection={reportSection} userView={userView} communityView={communityView} examView={examView} academicKind={academicKind} studentStatus={studentStatus} onNavigate={()=>setOpen(false)}/><div className="profile"><span className="avatar">{initials}</span><div><strong>{user.name}</strong><small>{technicalAdmin?'Texnik administrator':'Direktor'}</small></div><button onClick={logout} aria-label="Tizimdan chiqish"><LogOut size={18}/></button></div></aside>{open && <button className="backdrop" onClick={() => setOpen(false)} aria-label="Menyuni yopish"/>}
  <div className="workspace"><header className="topbar director-topbar"><button className="menu-button" onClick={() => setOpen(!open)} aria-label={open ? "Menyuni yopish" : "Menyuni ochish"} aria-expanded={open} aria-controls="dashboard-sidebar"><Menu/></button><span className="muted">{school.name}</span><div><InboxLink/><span className="secure-label"><ShieldCheck size={16}/>Himoyalangan sessiya</span><span className="avatar">{initials}</span></div></header><main className={'content'+(page==='home'?' director-home-content':page==='exams'&&['list','questions','results'].includes(examView)?' exam-list-content':['journal','grading'].includes(page)?' electronic-journal-content':['users','staff-access','audit','reports','messages','announcements','inbox','approvals'].includes(page)?' reports-content':'')}>{!['users','staff-access','audit','journal','grading','finance','reports','messages','announcements','inbox','approvals'].includes(page)&&!(page==='exams'&&['list','questions','results'].includes(examView))&&<DashboardBack/>}{!['users','staff-access','audit','journal','grading','home','settings','academic','classes','staff','students','parents','group-list','schedule','attendance','exams','kpi','points','finance','reports','messages','announcements','inbox','approvals'].includes(page)&&!(page==='groups')&&<div className="page-heading"><div><span className="eyebrow">DIREKTOR PANELI</span><h1>{['messages','announcements','points','kpi','inbox'].includes(page)?communityTitles[page as CommunityPage]:page==='finance'?(financeViews.find(v=>v.id===financeView)?.title||'Moliya'):page==='reports'?(reportViews.find(v=>v.id===reportSection)?.title||'Hisobotlar'):page==='exams'?'Imtihonlar':page==='grading' ? 'Baholash siyosati' : page==='journal' ? 'Elektron jurnal' : page==='attendance' ? 'Davomat' : page==='staff-access' ? 'Xodimlarning kirish ma’lumotlari' : page==='users' ? (userViews.find(v=>v.id===userView)?.title||'Foydalanuvchilar') : page==='settings' ? 'Maktab sozlamalari' : page==='audit' ? 'O‘zgarishlar jurnali' : page==='academic' ? 'O‘quv tuzilmasi' : page==='classes' ? 'Sinflar' : page==='staff' ? 'Xodimlar' : page==='students'?'O‘quvchilar':page==='schedule'?'Dars jadvali':page==='plans'?'Fan rejasi':'Bosh sahifa'}</h1><p className="muted">{page==='exams'?'Imtihonlar, savollar va tasdiqlangan natijalar':['messages','announcements','points','kpi','inbox'].includes(page)?'Ruxsatlar, aniq auditoriya va o‘zgarishlar tarixi bilan boshqaruv':page==='finance'?(financeViews.find(v=>v.id===financeView)?.description||'Moliya'):page==='reports'?(reportViews.find(v=>v.id===reportSection)?.description||'Maktab faoliyati tahlili'):page==='grading' ? '100 ballik baholash, formula versiyalari va hisoblash qoidalari' : page==='journal' ? 'Darslar, baholar va avtomatik natijalar' : page==='attendance' ? 'Elektron jurnal bilan yagona dars davomati' : page==='staff-access' ? 'Login kartalari, vaqtinchalik parollar va xavfsiz tarqatish' : page==='users' ? (userViews.find(v=>v.id===userView)?.description||'Akkauntlar va vakolatlar') : page==='settings' ? 'Maktab nomi va yagona brend ko‘rinishi':page==='academic' ? 'O‘quv yillari, choraklar, fanlar va xonalar':page==='classes' ? 'O‘quv yili bo‘yicha sinflar, smena va sig‘im':page==='staff' ? 'Xodim kartalari, o‘qituvchilar va fan biriktirishlari':page==='students'?'O‘quvchi kartalari, sinflar va vasiylar':page==='schedule'?'Hafta, smena, sinf, guruh, o‘qituvchi va xona':page==='plans'?'Sinf, fan, o‘qitish tartibi va o‘qituvchi davrlari':'Muhim amallar va oldingi/yangi qiymatlar'}</p></div><span className="date"><CalendarDays size={16}/>{date}</span></div>}{error && <p role="alert" className="alert error">{error}</p>}
  {page==='home'&&<BulletinHomeBanner/>}
  {technicalAdmin&&(!['home','users','staff-access','audit','students','parents','exams','journal','attendance','schedule','reports','messages','announcements','inbox','groups','group-list','kpi','points','staff','classes'].includes(page)||
    page==='reports'&&reportSection==='finance'||page==='users'&&userView==='permissions'||page==='schedule'&&['times','assignments'].includes(scheduleView??'')||page==='messages'&&communityView==='settings'||page==='kpi'&&communityView==='results')
    ? <p className="alert error" role="alert">Bu sahifa texnik administrator vakolatiga kirmaydi.</p>
    : page==='approvals'?<><DirectorApprovalCenter/><CashPayoutManagement director/></>:['messages','announcements','points','kpi','inbox'].includes(page)?<CommunityManager page={page as CommunityPage} view={communityView} role={user.role}/>:page==='staff-access'?<SecurityStudio section="staff"/>:page==='reports'?<ReportsManager key={reportSection} section={reportSection}/>:page==='finance'?<FinanceManager view={financeView}/>:page==='exams'?<ExamManager view={examView} draftOnly={technicalAdmin}/>:page==='journal'?<JournalManager readOnly={technicalAdmin}/>:page==='attendance'?<Attendance readOnly={technicalAdmin}/>:page==='grading'?<GradingSettings/>:page==='users'?<SecurityStudio key={userView} section={userView==='permissions'?'rights':userView==='sessions'?'sessions':userView==='staff'?'staff':userView==='audit'?'audit':'users'}/>:page==='schedule'?scheduleView==='substitutions'?<Substitutions readOnly={technicalAdmin}/>:<TimetableManager view={scheduleView} draftOnly={technicalAdmin}/>:page==='group-list'?<GroupDirectory role={user.role}/>:page==='plans'?<GroupManager plansOnly/>:page==='groups'?<GroupManager mode={groupMode} technicalAdmin={technicalAdmin}/>:page==='parents'?<ParentDirectory technicalAdmin={technicalAdmin}/>:page==='students'?<StudentManager key={studentStatus} initialStatus={studentStatus} canIssueLogin={user.role==='DIRECTOR'} accessView={studentAccess} accessPupil={accessPupil}/>:page==='staff' ? <StaffManager delegated={technicalAdmin}/> : page==='academic' ? <SettingsCatalog key={academicKind} kind={academicKind==='classes'?'years':academicKind}/> : page==='classes' ? <ClassManager/> : page==='settings' ? <SchoolSettings school={school} onSaved={s=>{setSchool(s);setDraft(s)}}/>
  : page==='audit' ? <SecurityStudio section="audit"/>
  : <DirectorOverview students={students} staff={staff} technicalAdmin={technicalAdmin}/>}
  <footer className="muted">{school.name} · Maktab boshqaruvi</footer></main></div></div>;
}
