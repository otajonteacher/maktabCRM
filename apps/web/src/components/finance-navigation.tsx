'use client';
import { SidebarItem as UiSidebarItem } from "./compact-ui";

import { useState } from 'react';
import { ChevronDown, ChevronRight, Wallet } from 'lucide-react';
import { FinanceView } from '@/lib/finance';
import { financeViews } from './finance-manager';
export function FinanceNavigation({ active, view, navigate }: {
    active: boolean;
    view: FinanceView;
    navigate: (path: string) => void;
}) { const [open, setOpen] = useState(true); return <div><UiSidebarItem type="button" className={'nav-item ' + (active ? 'active' : '')} aria-expanded={open} aria-controls="finance-submenu" onClick={() => setOpen(v => !v)}><Wallet size={18}/><span>Moliya</span>{open ? <ChevronDown className="nav-chevron" size={15}/> : <ChevronRight className="nav-chevron" size={15}/>}</UiSidebarItem>{open && <div id="finance-submenu" className="nav-submenu">{financeViews.map(v => <UiSidebarItem type="button" key={v.id} className={'nav-item ' + (active && view === v.id ? 'active' : '')} aria-current={active && view === v.id ? 'page' : undefined} onClick={() => navigate('finance' + (v.id === 'overview' ? '' : '/' + v.id))}>{v.title}</UiSidebarItem>)}</div>}</div>; }
