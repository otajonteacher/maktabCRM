'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Award, BookOpen, Briefcase, CalendarDays, ChartColumn, CheckCircle2,
  ChevronDown, ChevronRight, ClipboardList, GraduationCap, Layers,
  MessagesSquare, Settings, ShieldCheck, TrendingUp,
  Wallet, type LucideIcon,
} from 'lucide-react';
import type { AcademicKind } from '@/lib/academic';
import type { ExamView } from '@/lib/exams';
import type { FinanceView } from '@/lib/finance';
import type { GroupMode } from '@/lib/groups';
import type { ReportSection } from '@/lib/reports';
import type { UserView } from '@/lib/users';

type Entry = {
  id: string;
  label: string;
  icon?: LucideIcon;
  href?: string;
  current?: boolean;
  children?: Entry[];
};
type Section = { id: string; label: string; entries: Entry[] };
type Props = {
  technicalAdmin?: boolean;
  scheduleView?:string;
  page: string;
  groupMode: GroupMode;
  financeView: FinanceView;
  reportSection: ReportSection;
  userView: UserView;
  communityView: string;
  examView: ExamView;
  academicKind: AcademicKind;
  studentStatus: string;
  onNavigate: () => void;
};
const link = (id: string, label: string, path: string, current: boolean, icon?: LucideIcon): Entry =>
  ({ id, label, href: path === '' ? '/dashboard' : '/dashboard/' + path, current, icon });

function entries(p: Props): Section[] {
  const archived = ['WITHDRAWN', 'GRADUATED'].includes(p.studentStatus);
  return [
    { id: 'main', label: 'ASOSIY', entries: [
      link('home', 'Bosh sahifa', '', p.page === 'home', ChartColumn),
      link('director-approvals', 'Tasdiqlashlar', 'approvals', p.page === 'approvals', CheckCircle2),
    ] },
    { id: 'education', label: 'O‘QUV JARAYONI', entries: [
      { id: 'students', label: 'O‘quvchilar', icon: GraduationCap, children: [
        link('student-list', 'Ro‘yxat', 'students', p.page === 'students' && !archived),
        link('parents', 'Ota-onalar', 'parents', p.page === 'parents'),
        link('student-withdrawn', 'Ketganlar', 'students?status=WITHDRAWN', p.page === 'students' && p.studentStatus === 'WITHDRAWN'),
        link('student-archive', 'Arxiv / Bitiruvchilar', 'students?status=GRADUATED', p.page === 'students' && p.studentStatus === 'GRADUATED'),
      ] },
      { id: 'points', label: 'Jarima va rag‘bat', icon: Award, children: [
        link('penalty-criteria', 'Jarima mezonlari', 'points/penalty-criteria', p.page === 'points' && p.communityView === 'penalty-criteria'),
        link('penalties', 'Jarima ball', 'points/penalties', p.page === 'points' && p.communityView === 'penalties'),
        link('reward-criteria', 'Rag‘bat mezonlari', 'points/reward-criteria', p.page === 'points' && p.communityView === 'reward-criteria'),
        link('rewards', 'Rag‘bat ball', 'points/rewards', p.page === 'points' && p.communityView === 'rewards'),
      ] },
      { id: 'classes-groups', label: 'Sinflar va Guruhlar', icon: Layers, children: [
        link('classes', 'Sinflar', 'classes', p.page === 'classes'),
        link('internal', 'Sinf guruhlari', 'groups/internal', p.page === 'groups' && p.groupMode === 'INTERNAL_GROUP'),
        link('level', 'Daraja guruhlari', 'groups/level', p.page === 'groups' && p.groupMode === 'LEVEL_GROUP'),
        link('group-list', 'Guruhlar ro‘yxati', 'groups/list', p.page === 'group-list'),
      ] },
      { id: 'schedule', label: 'Dars jadvali', icon: CalendarDays, children: [
        link('schedule-assignments', 'Fan va o‘qituvchi biriktirish', 'schedule/assignments', p.page === 'schedule' && p.scheduleView === 'assignments'),
        link('schedule-main', 'Asosiy dars jadvali', 'schedule', p.page === 'schedule' && !['assignments', 'substitutions'].includes(p.scheduleView ?? 'main')),
        link('schedule-substitutions', 'Dars almashtirish', 'schedule/substitutions', p.page === 'schedule' && p.scheduleView === 'substitutions'),
      ] },
      link('attendance', 'Davomat', 'attendance', p.page === 'attendance', CheckCircle2),
      { id: 'journal', label: 'Elektron jurnal', icon: BookOpen, children: [
        link('journal-list', 'Jurnal', 'journal', p.page === 'journal'),
        link('grading', 'Baholash siyosati', 'journal/grading', p.page === 'grading'),
      ] },
      { id: 'exams', label: 'Imtihonlar', icon: ClipboardList, children: [
        link('exam-list', 'Imtihonlar ro‘yxati', 'exams', p.page === 'exams' && p.examView === 'list'),
        link('questions', 'Savollar banki', 'exams/questions', p.page === 'exams' && p.examView === 'questions'),
        link('exam-results', 'Natijalar', 'exams/results', p.page === 'exams' && p.examView === 'results'),
      ] },
    ] },
    { id: 'hr', label: 'KADRLAR VA NAZORAT (HR)', entries: [
      link('staff', 'Xodimlar', 'staff', p.page === 'staff', Briefcase),
      { id: 'kpi', label: 'Xodimlar KPI', icon: TrendingUp, children: [
        link('kpi-criteria', 'KPI mezonlari', 'kpi/criteria', p.page === 'kpi' && p.communityView === 'criteria'),
        link('kpi-evaluation', 'Baholash', 'kpi/evaluation', p.page === 'kpi' && p.communityView === 'evaluation'),
        link('kpi-results', 'Natijalar', 'kpi/results', p.page === 'kpi' && p.communityView === 'results'),
      ] },
    ] },
    { id: 'finance-reports', label: 'MOLIYA VA HISOBOT', entries: [
      { id: 'finance', label: 'Moliya', icon: Wallet, children: [
        link('finance-overview', 'Moliya holati', 'finance', p.page === 'finance' && p.financeView === 'overview'),
        link('accounts', 'Shartnomalar va hisoblar', 'finance/accounts', p.page === 'finance' && p.financeView === 'accounts'),
        link('payments', 'To‘lovlar', 'finance/payments', p.page === 'finance' && p.financeView === 'payments'),
        link('expenses-payroll', 'Xarajatlar va ish haqi', 'finance/expenses', p.page === 'finance' && p.financeView === 'expenses'),
        link('tariffs', 'Tariflar va chegirmalar', 'finance/tariffs', p.page === 'finance' && p.financeView === 'tariffs'),
        link('approvals', 'Tasdiqlashlar', 'finance/approvals', p.page === 'finance' && p.financeView === 'approvals'),
      ] },
      { id: 'reports', label: 'Hisobotlar', icon: ChartColumn, current: p.page === 'reports', children: [
        link('report-students', 'O‘quvchilar va guruhlar', 'reports/students', p.page === 'reports' && p.reportSection === 'students'),
        link('report-attendance', 'Davomat', 'reports/attendance', p.page === 'reports' && p.reportSection === 'attendance'),
        link('report-grades', 'O‘zlashtirish', 'reports/grades', p.page === 'reports' && p.reportSection === 'grades'),
        link('report-lessons', 'Darslar va jurnal', 'reports/lessons', p.page === 'reports' && p.reportSection === 'lessons'),
        link('report-finance', 'Moliya hisoboti', 'reports/finance', p.page === 'reports' && p.reportSection === 'finance'),
      ] },
    ] },
    { id: 'system', label: 'TIZIM VA ALOQA', entries: [
      { id: 'communications', label: 'Axborotnoma', icon: MessagesSquare, current: p.page === 'inbox', children: [
        link('messages', 'Xabarlar', 'messages', p.page === 'messages' && p.communityView !== 'settings'),
        link('announcements', 'E’lonlar', 'announcements', p.page === 'announcements'),
      ] },
      { id: 'security', label: 'Xavfsizlik va Huquqlar', icon: ShieldCheck, children: [
        link('users', 'Foydalanuvchilar', 'users', p.page === 'users' && p.userView === 'accounts'),
        link('staff-access', 'Xodimlar · Hisoblar', 'users/staff', p.page === 'staff-access' || p.page === 'users' && p.userView === 'staff'),
        link('permissions', 'Huquqlar', 'users/permissions', p.page === 'users' && p.userView === 'permissions'),
        link('sessions', 'Sessiyalar', 'users/sessions', p.page === 'users' && p.userView === 'sessions'),
        link('audit', 'O‘zgarishlar jurnali', 'audit', p.page === 'audit'),
      ] },
      { id: 'settings', label: 'Maktab sozlamalari', icon: Settings, children: [
        link('general-settings', 'Umumiy sozlamalar', 'settings', p.page === 'settings'),
        link('years', 'O‘quv yillari', 'academic?section=years', p.page === 'academic' && p.academicKind === 'years'),
        link('terms', 'Choraklar', 'academic?section=terms', p.page === 'academic' && p.academicKind === 'terms'),
        link('subjects', 'Fanlar', 'academic?section=subjects', p.page === 'academic' && p.academicKind === 'subjects'),
        link('rooms', 'Xonalar', 'academic?section=rooms', p.page === 'academic' && p.academicKind === 'rooms'),
        link('sms', 'SMS va xabar sozlamalari', 'messages?tab=settings', p.page === 'messages' && p.communityView === 'settings'),
      ] },
    ] },
  ];
}

function NavigationEntry({ entry, onNavigate }: { entry: Entry; onNavigate: () => void }) {
  const [open, setOpen] = useState(true);
  const active = entry.current || entry.children?.some(child => child.current) || false;
  useEffect(() => { if (active) setOpen(true); }, [active]);
  const Icon = entry.icon;
  if (entry.children) {
    const submenuId = 'director-submenu-' + entry.id;
    return <div className="director-nav-group">
      <button type="button" className={'nav-item director-nav-parent' + (active ? ' is-current-group' : '')}
        aria-expanded={open} aria-controls={submenuId} onClick={() => setOpen(value => !value)}>
        {Icon && <Icon size={18} aria-hidden="true" />}<span>{entry.label}</span>
        {open ? <ChevronDown className="nav-chevron" size={15} aria-hidden="true" /> : <ChevronRight className="nav-chevron" size={15} aria-hidden="true" />}
      </button>
      <div id={submenuId} className="nav-submenu director-nav-submenu" hidden={!open}>
        {entry.children.map(child => <NavigationEntry key={child.id} entry={child} onNavigate={onNavigate} />)}
      </div>
    </div>;
  }
  return <Link href={entry.href!} prefetch={false} onNavigate={onNavigate}
    className={'nav-item' + (entry.current ? ' active' : '')} aria-current={entry.current ? 'page' : undefined}>
    {Icon && <Icon size={18} aria-hidden="true" />}<span>{entry.label}</span>
  </Link>;
}

const technicalAdminHidden = new Set([
  "director-approvals", "finance", "report-finance", "permissions", "settings",
  "grading", "kpi-results", "schedule-assignments",
]);

function technicalAdminNavigation(sections: Section[]) {
  return sections.map(section => ({
    ...section,
    label: section.id === "finance-reports" ? "HISOBOTLAR" : section.label,
    entries: section.entries.filter(entry => !technicalAdminHidden.has(entry.id)).map(entry => ({
      ...entry,
      children: entry.children?.filter(child => !technicalAdminHidden.has(child.id)),
    })),
  })).filter(section => section.entries.length);
}
export function DirectorNavigation(props: Props) {
  const sections = entries(props);
  return <nav className="director-navigation" aria-label={props.technicalAdmin?"Texnik administrator bo‘limlari":"Direktor bo‘limlari"}>
    {(props.technicalAdmin?technicalAdminNavigation(sections):sections).map(section => <section className="director-nav-section" key={section.id} aria-labelledby={'director-section-' + section.id}>
      <h2 id={'director-section-' + section.id} className="director-nav-section-title">{section.label}</h2>
      {section.entries.map(entry => <NavigationEntry key={entry.id} entry={entry} onNavigate={props.onNavigate} />)}
    </section>)}
  </nav>;
}
