'use client';
import { SidebarItem as UiSidebarItem } from "./compact-ui";

import { useEffect, useRef, useState } from 'react';
import { ChartColumn, ChevronDown, ChevronRight } from 'lucide-react';
import { ReportSection, reportViews } from '@/lib/reports';
export function ReportsNavigation({ active, section, navigate, allowed = reportViews.map(x => x.id) }: {
    active: boolean;
    section: ReportSection;
    navigate: (path: string) => void;
    allowed?: ReportSection[];
}) {
    const [open, setOpen] = useState(true), root=useRef<HTMLDivElement>(null);
    useEffect(()=>{if(!active||!open)return;const el=root.current,nav=el?.closest('nav');if(el&&nav&&nav.scrollHeight>nav.clientHeight)nav.scrollTop=Math.max(0,el.offsetTop-nav.offsetTop-12)},[active,section,open]);
    return <div ref={root}><UiSidebarItem type="button" className={'nav-item ' + (active ? 'active' : '')} aria-expanded={open} aria-controls="reports-submenu" onClick={() => setOpen(v => !v)}><ChartColumn size={18}/><span>Hisobotlar</span>{open ? <ChevronDown className="nav-chevron" size={15}/> : <ChevronRight className="nav-chevron" size={15}/>}</UiSidebarItem>{open && <div className="nav-submenu" id="reports-submenu">{reportViews.filter(v => allowed.includes(v.id)).map(v => <UiSidebarItem type="button" key={v.id} className={'nav-item ' + (active && section === v.id ? 'active' : '')} aria-current={active && section === v.id ? 'page' : undefined} onClick={() => navigate('reports' + (v.id === 'overview' ? '' : '/' + v.id))}>{v.title}</UiSidebarItem>)}</div>}</div>;
}
