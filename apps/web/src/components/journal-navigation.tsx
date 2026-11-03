'use client';
import { SidebarItem as UiSidebarItem } from "./compact-ui";

import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight } from 'lucide-react';
export function JournalNavigation({ page, navigate }: { page: string; navigate: (path: string) => void }) {
    const [open, setOpen] = useState(true);
    return <div><UiSidebarItem type="button" className={'nav-item ' + (['journal', 'grading'].includes(page) ? 'active' : '')} aria-expanded={open} aria-controls="journal-submenu" onClick={() => setOpen(!open)}><BookOpen size={18}/><span>Elektron jurnal</span>{open ? <ChevronDown className="nav-chevron" size={15}/> : <ChevronRight className="nav-chevron" size={15}/>}</UiSidebarItem>
        {open && <div id="journal-submenu" className="nav-submenu">{[['journal', 'Jurnal', 'journal'], ['grading', 'Baholash siyosati', 'journal/grading']].map(([id, label, path]) => <UiSidebarItem key={id} type="button" className={'nav-item ' + (page === id ? 'active' : '')} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(path)}>{label}</UiSidebarItem>)}</div>}
    </div>;
}
