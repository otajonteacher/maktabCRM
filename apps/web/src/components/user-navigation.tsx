'use client';
import { SidebarItem as UiSidebarItem } from "./compact-ui";

import {useEffect,useRef,useState} from 'react';
import {ShieldCheck,ChevronDown,ChevronRight} from 'lucide-react';
import {UserView,userViews} from '@/lib/users';
export function UserNavigation({active,view,navigate}:{active:boolean;view:UserView;navigate:(path:string)=>void}){
 const [open,setOpen]=useState(true),root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!active||!open)return;const el=root.current,nav=el?.closest('nav');if(el&&nav&&nav.scrollHeight>nav.clientHeight)nav.scrollTop=Math.max(0,el.offsetTop-nav.offsetTop-12)},[active,view,open]);
 return <div ref={root}><UiSidebarItem type="button" className={'nav-item '+(active?'active':'')} aria-expanded={open} aria-controls="user-submenu" onClick={()=>setOpen(v=>!v)}><ShieldCheck size={18}/><span>Foydalanuvchilar va huquqlar</span>{open?<ChevronDown className="nav-chevron" size={15}/>:<ChevronRight className="nav-chevron" size={15}/>}</UiSidebarItem>{open&&<div id="user-submenu" className="nav-submenu">{userViews.map(v=><UiSidebarItem type="button" key={v.id} className={'nav-item '+(active&&view===v.id?'active':'')} aria-current={active&&view===v.id?'page':undefined} onClick={()=>navigate('users'+(v.id==='accounts'?'':'/'+v.id))}>{v.title}</UiSidebarItem>)}</div>}</div>;
}
