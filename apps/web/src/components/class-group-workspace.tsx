'use client';
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, StatCard as UiStatCard, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import Link from 'next/link';
import {useEffect,useState,useCallback,useMemo,useRef,CSSProperties} from 'react';
import {Plus,Settings2,Columns3,ChevronLeft,ChevronRight} from 'lucide-react';
import {api} from '@/lib/api';
import {SchoolYear,today} from '@/lib/students';
import {CGMeta,CGCell,cgError} from '@/lib/class-groups';
import {catalog,Dialog} from './student-controls';
import {ClassGroupBulkDialog} from './class-group-bulk';
import {ClassGroupBoard} from './class-group-board';
import {GroupSubjectSettingsDialog} from './group-subject-settings-dialog';
const formatDate=(v:string)=>v.slice(0,10).split('-').reverse().join('.');
function planTitle(c:CGCell){
 if(c.sourceState==='DELETED')return 'Eski sxemaga bog‘langan reja';
 if(c.sourceState==='INACTIVE')return 'Faol bo‘lmagan sxema rejasi';
 return c.mode==='WHOLE_CLASS'?'Butun sinf rejasi':c.mode==='LEVEL_GROUP'?'Daraja guruhi rejasi':'Sinf guruhi rejasi';
}
function planHref(yearId:string,c:CGCell){return '/dashboard/groups/list?'+new URLSearchParams({yearId,classId:c.classId,subjectId:c.subjectId})}
export function ClassGroupWorkspace(){
 const [years,setYears]=useState<SchoolYear[]>([]),[yearId,setYearId]=useState(''),[meta,setMeta]=useState<CGMeta|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[loading,setLoading]=useState(true),[filter,setFilter]=useState('ALL'),[grade,setGrade]=useState('');
 const [bulk,setBulk]=useState<{classId?:string;subjectId?:string}|null>(null),[schemeId,setSchemeId]=useState(''),[subjects,setSubjects]=useState(false),[columns,setColumns]=useState(false),[visibleIds,setVisibleIds]=useState<string[]|null>(null),[reservation,setReservation]=useState<CGCell|null>(null),[endReason,setEndReason]=useState(''),[ending,setEnding]=useState(false);
 useEffect(()=>{const p=new URLSearchParams(window.location.search),id=p.get('schemeId');if(id&&/^[0-9a-f-]{36}$/i.test(id))setSchemeId(id)},[]);
 const scroll=useRef<HTMLDivElement>(null),[edges,setEdges]=useState({left:false,right:false});
 const split=useMemo(()=>meta?.subjects.filter(s=>s.splitGroups)??[],[meta]);
 const shown=useMemo(()=>split.filter(s=>visibleIds===null||visibleIds.includes(s.id)),[split,visibleIds]);
 useEffect(()=>{const c=new AbortController();catalog<SchoolYear>('/academic/years',c.signal).then(y=>{setYears(y);setYearId(v=>v||y.find(v=>v.status==='ACTIVE')?.id||y[0]?.id||'')}).catch(e=>{if(!c.signal.aborted)setError(cgError(e))});return()=>c.abort()},[]);
 useEffect(()=>{if(!yearId)return;const c=new AbortController();setLoading(true);api<CGMeta>('/class-groups/years/'+yearId,{signal:c.signal}).then(v=>{setMeta(v);setError('')}).catch(e=>{if(!c.signal.aborted)setError(cgError(e))}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[yearId,revision]);
 const refresh=useCallback(()=>setRevision(v=>v+1),[]);
 const updateEdges=useCallback(()=>{const e=scroll.current;if(e)setEdges({left:e.scrollLeft>1,right:e.scrollLeft+e.clientWidth<e.scrollWidth-1})},[]);
 useEffect(()=>{const e=scroll.current;if(!e)return;const observer=new ResizeObserver(updateEdges);observer.observe(e);const table=e.querySelector('table');if(table)observer.observe(table);updateEdges();return()=>observer.disconnect()},[meta,shown,grade,filter,schemeId,updateEdges]);
 function pan(direction:number){const e=scroll.current;if(e)e.scrollBy({left:direction*Math.max(240,e.clientWidth*.75),behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}
 if(schemeId)return <ClassGroupBoard id={schemeId} onBack={()=>{setSchemeId('');refresh()}}/>;
 const at=meta?(today()<meta.year.startDate.slice(0,10)?meta.year.startDate.slice(0,10):today()>meta.year.endDate.slice(0,10)?meta.year.endDate.slice(0,10):today()):today();
 const historical=!!meta&&(!['ACTIVE','DRAFT'].includes(meta.year.status)||today()>meta.year.endDate.slice(0,10));
 const cell=(classId:string,subjectId:string)=>{
  const all=meta?.cells.filter(c=>c.classId===classId&&c.subjectId===subjectId)??[];
  return all.find(c=>c.startDate<=at&&c.endDate>=at)||all.filter(c=>c.endDate>=at).sort((a,b)=>a.startDate.localeCompare(b.startDate))[0]||(historical?all.sort((a,b)=>b.endDate.localeCompare(a.endDate))[0]:undefined);
 };
 const blocked=(c:CGCell|undefined)=>!!c&&(!c.schemeId||c.mode!=='INTERNAL_GROUP');
 const state=(c:CGCell|undefined)=>!c||blocked(c)||!c.groups?'UNSPLIT':c.unassigned||c.missingTeacher?'UNASSIGNED':'READY';
 const counts={READY:0,UNASSIGNED:0,UNSPLIT:0};meta?.classes.forEach(c=>split.forEach(s=>counts[state(cell(c.id,s.id))]++));
 const locked=!meta||historical;
 return <div data-ui="workspace" className="school-settings settings-design cg-workspace">
  <UiPageHeader className="cg-header"><div><p className="ss-help">Sinflar va Guruhlar › Sinf guruhlari</p><h1>Sinf guruhlari</h1></div>
   <div className="cg-actions"><UiSelect aria-label="O‘quv yili" value={yearId} onChange={e=>{setYearId(e.target.value);setMeta(null)}}>{years.map(y=><option key={y.id} value={y.id}>O‘quv yili: {y.name} · {y.status==='ACTIVE'?'Faol':y.status==='DRAFT'?'Reja':'Yopilgan'}</option>)}</UiSelect>
    <UiButton className="ss-secondary" disabled={!meta||loading} onClick={()=>setSubjects(true)}><Settings2 size={16}/> Fanlarni sozlash</UiButton>
    <UiButton className="ss-primary" disabled={locked||loading||!split.length} onClick={()=>setBulk({})}><Plus size={17}/> Guruhlarga bo‘lish</UiButton>
   </div>
  </UiPageHeader>
  {error&&<p className="alert error" role="alert">{error}</p>}{loading&&<p role="status" className="ss-help">Yuklanmoqda…</p>}
  {meta&&<>
   <div className="cg-stats">{[['READY','Tayyor (hamma o‘quvchi biriktirilgan)'],['UNASSIGNED','Biriktirilmagan o‘quvchi bor'],['UNSPLIT','Hali bo‘linmagan']].map(([key,title])=><UiStatCard as="section" className={'ss-card cg-stat '+key.toLowerCase()} key={key}><p>{title}</p><strong>{counts[key as keyof typeof counts]}</strong></UiStatCard>)}</div>
   <UiCard as="section" className="ss-card cg-matrix-card"><div className="cg-compact-tools"><div data-ui="filters" className="cg-matrix-toolbar"><div><h2>Sinflar × fanlar</h2></div>
     <div className="cg-actions cg-filter">{[['ALL','Hammasi'],['UNASSIGNED','Biriktirilmagan bor'],['UNSPLIT','Bo‘linmagan']].map(([v,label])=><UiButton key={v} aria-pressed={filter===v} onClick={()=>setFilter(v)}>{label}</UiButton>)}<UiSelect aria-label="Bosqich" value={grade} onChange={e=>setGrade(e.target.value)}><option value="">Bosqich</option>{Array.from({length:11},(_,i)=><option key={i+1} value={i+1}>{i+1}-sinflar</option>)}</UiSelect></div>
    </div><div data-ui="filters" className="cg-view-toolbar"><div className="cg-actions"><UiButton className="ss-secondary" disabled={!split.length} onClick={()=>setColumns(true)}><Columns3 size={16}/> Ko‘rinadigan fanlar <span>{shown.length} / {split.length}</span></UiButton>{visibleIds!==null&&<UiButton className="cg-link" onClick={()=>setVisibleIds(null)}>Hammasini ko‘rsatish</UiButton>}</div><div className="cg-actions cg-scroll-controls"><UiButton className="ss-icon" aria-label="Fanlarni chapga surish" disabled={!shown.length||!edges.left} onClick={()=>pan(-1)}><ChevronLeft size={17}/></UiButton><UiButton className="ss-icon" aria-label="Fanlarni o‘ngga surish" disabled={!shown.length||!edges.right} onClick={()=>pan(1)}><ChevronRight size={17}/></UiButton></div></div></div>


    {!split.length?<div className="cg-empty"><h3>Bo‘linadigan fanlarni belgilang</h3><p>Tepadagi “Fanlarni sozlash” tugmasidan guruhlarga bo‘linadigan fanlarni tanlang.</p></div>:!shown.length?<div className="cg-empty"><p>Ko‘rsatish uchun kamida bitta fanni tanlang.</p><UiButton className="ss-secondary" onClick={()=>setColumns(true)}>Fanlarni tanlash</UiButton></div>:
     <div data-ui="table-scroll" ref={scroll} className="cg-matrix-scroll" tabIndex={0} role="region" aria-label="Sinflar va fanlar jadvali" onScroll={updateEdges} style={{'--cg-columns':shown.length} as CSSProperties}>
      <UiTable kind="matrix" scroll={false} className="cg-matrix"><colgroup><col className="cg-class-col"/>{shown.map(s=><col key={s.id}/>)}</colgroup><thead><UiTableRow><UiTableHeadCell scope="col">Sinf</UiTableHeadCell>{shown.map(s=><UiTableHeadCell scope="col" key={s.id} title={s.name}><span>{s.name}</span></UiTableHeadCell>)}</UiTableRow></thead>
       <tbody>{meta.classes.filter(c=>!grade||c.grade===Number(grade)).filter(c=>filter==='ALL'||shown.some(s=>state(cell(c.id,s.id))===filter)).map(c=><UiTableRow key={c.id}>
        <UiTableHeadCell scope="row"><strong>{c.code}</strong><span> · {c.pupils} o‘quvchi</span></UiTableHeadCell>
        {shown.map(s=>{const v=cell(c.id,s.id),status=state(v),reserved=blocked(v);return <UiTableCell key={s.id}><UiButton className={'cg-cell '+status.toLowerCase()+(reserved?' cg-reserved':'')} disabled={loading||(!v&&locked)} onClick={()=>reserved?setReservation(v!):v?.schemeId?setSchemeId(v.schemeId):setBulk({classId:c.id,subjectId:s.id})}>
         {reserved?<><strong>{planTitle(v!)}</strong><span>Tafsilotlarni ko‘rish →</span></>:status==='UNSPLIT'?<strong>+ Bo‘lish</strong>:<><strong>{v!.groups} guruh · {v!.unassigned?v!.unassigned+' ta biriktirilmagan':v!.assigned+' / '+c.pupils}</strong><span>{v!.missingTeacher?'O‘qituvchi tanlanmagan':v!.teachers.join(', ')||'O‘quvchilar biriktirilgan'}</span></>}
        </UiButton></UiTableCell>})}
       </UiTableRow>)}</tbody>
      </UiTable>{!meta.classes.length&&<p className="cg-empty">Faol sinflar yo‘q.</p>}
     </div>}
    <p className="ss-help">Katakni bossangiz, guruhlar yoki reja tafsiloti ochiladi. Ko‘rsatkichlar barcha sozlangan fanlar bo‘yicha.</p><div className="cg-legend"><span className="ready">▪ Tayyor</span><span className="unassigned">▪ Biriktirilmagan o‘quvchi bor yoki o‘qituvchi tanlanmagan</span><span>▪ Hali bo‘linmagan</span><span>▪ Reja band bo‘lsa, katakda sababi ko‘rsatiladi</span></div>
   </UiCard>
   <p className="ss-help cg-footnote">Jadval ichida yon tomonga surish mumkin. “Ko‘rinadigan fanlar” faqat ustunlarni yashiradi; guruhlar, o‘quvchilar va tarix saqlanadi.</p>
  </>}
  {bulk&&meta&&<ClassGroupBulkDialog meta={meta} initial={bulk} onClose={()=>setBulk(null)} onSaved={()=>{setBulk(null);refresh()}}/>}
  {subjects&&meta&&<ClassGroupSubjects meta={meta} onClose={()=>setSubjects(false)} onSaved={refresh}/>}
  {columns&&<Dialog title="Ko‘rinadigan fanlar" className="cg-dialog cg-subject-dialog school-settings settings-design" onClose={()=>setColumns(false)}><p className="ss-help">Bu tanlov faqat jadval ustunlariga ta’sir qiladi. Guruhlarni bo‘lish sozlamasi va saqlangan ma’lumotlar o‘zgarmaydi.</p><div className="cg-actions"><UiButton className="cg-link" onClick={()=>setVisibleIds(null)}>Hammasi</UiButton><UiButton className="cg-link" onClick={()=>setVisibleIds([])}>Tozalash</UiButton></div><div className="cg-subject-list">{split.map(s=><label key={s.id}><UiInput type="checkbox" checked={visibleIds===null||visibleIds.includes(s.id)} onChange={()=>setVisibleIds(ids=>{const current=ids??split.map(s=>s.id);return current.includes(s.id)?current.filter(id=>id!==s.id):[...current,s.id]})}/><span>{s.name}</span></label>)}</div><footer><UiButton className="ss-primary" onClick={()=>setColumns(false)}>Tayyor</UiButton></footer></Dialog>}
  {reservation&&meta&&<Dialog title={(meta.classes.find(c=>c.id===reservation.classId)?.code??'Sinf')+' · '+(meta.subjects.find(s=>s.id===reservation.subjectId)?.name??'Fan')} className="cg-dialog cg-subject-dialog school-settings settings-design" onClose={()=>setReservation(null)}>
   <div className="cg-result"><strong>{planTitle(reservation)}</strong><p>{formatDate(reservation.startDate)} — {formatDate(reservation.endDate)}</p>{reservation.teacherName&&<p>O‘qituvchi: {reservation.teacherName}</p>}</div>
   <p className="ss-help">Shu davrda fan uchun reja mavjud. Ustiga ikkinchi reja yaratilmaydi. Guruhlar ro‘yxatida ushbu sinf va fan bo‘yicha mavjud guruhlar ko‘rinadi.</p>
   <p className="ss-help">Oldingi reja yakunlansa, guruhlarga bo‘lish uning tarixiga tegmasdan bugundan yoki tanlangan kelgusi chorakdan boshlanadi.</p>
   {!locked&&reservation.mode==='WHOLE_CLASS'&&reservation.version!==undefined&&<form onSubmit={async e=>{e.preventDefault();setEnding(true);try{await api('/groups/plans/'+reservation.planId+'/end',{method:'POST',body:JSON.stringify({version:reservation.version,date:today(),reason:endReason})});setReservation(null);setEndReason('');refresh()}catch(e){setError(cgError(e))}finally{setEnding(false)}}}><label>Butun sinf biriktiruvini yakunlash sababi<UiInput required minLength={5} maxLength={300} value={endReason} disabled={ending} onChange={e=>setEndReason(e.target.value)}/></label><UiButton className="ss-secondary" disabled={ending||endReason.trim().length<5}>Biriktiruvni bugundan yakunlash</UiButton></form>}
   <footer><UiButton className="ss-secondary" onClick={()=>setReservation(null)}>Yopish</UiButton><Link className="ss-primary" href={planHref(meta.year.id,reservation)}>Guruhlar ro‘yxatida ko‘rish →</Link></footer>
  </Dialog>}
 </div>
}
export function ClassGroupSubjects({meta,onClose,onSaved}:{meta:CGMeta;onClose:()=>void;onSaved:()=>void}){
 const [rows,setRows]=useState(meta.subjects),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function toggle(id:string){if(busy)return;const s=rows.find(s=>s.id===id)!;setBusy(true);setError('');try{const result=await api<{id:string;splitGroups:boolean;version:number}>('/class-groups/subjects/'+id,{method:'PATCH',body:JSON.stringify({splitGroups:!s.splitGroups,version:s.version})});setRows(r=>r.map(v=>v.id===id?{...v,...result}:v));onSaved()}catch(e){setError(cgError(e))}finally{setBusy(false)}}
 return <GroupSubjectSettingsDialog title="Guruhlarga bo‘linadigan fanlar" description="Bu yerda fanning guruhlarga bo‘linishi sozlanadi. Faqat ustunini yashirish uchun “Ko‘rinadigan fanlar” tanlovidan foydalaning." rows={rows.map(s=>({id:s.id,name:s.name,code:s.code,checked:s.splitGroups,activeGroups:s.activeGroups}))} busy={busy} error={error} onToggle={id=>void toggle(id)} onClose={onClose}/>;
}
export function ClassGroupSubjectSettings({yearId}:{yearId:string}){
 const [meta,setMeta]=useState<CGMeta|null>(null),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){setBusy(true);setError('');try{setMeta(await api<CGMeta>('/class-groups/years/'+yearId));setOpen(true)}catch(e){setError(cgError(e))}finally{setBusy(false)}}
 return <><UiButton className="button secondary" disabled={busy} onClick={()=>void load()}><Settings2 size={16}/> Guruhlarga bo‘linadigan fanlar</UiButton>{error&&<p role="alert" className="alert error">{error}</p>}{open&&meta&&<ClassGroupSubjects meta={meta} onClose={()=>setOpen(false)} onSaved={()=>{}}/>}</>
}
