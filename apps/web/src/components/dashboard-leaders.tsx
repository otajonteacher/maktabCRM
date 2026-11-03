'use client';
import { Button as UiButton, Card as UiCard, PageHeader as UiPageHeader, Select as UiSelect } from "./compact-ui";

import {useState} from 'react';
import {Trophy,ArrowRight,ShieldCheck} from 'lucide-react';
import {StudentRanking,ClassPoints} from '@/lib/dashboard-widgets';
import {dashboardScore} from '@/lib/dashboard-format';
import {auditDate} from '@/lib/dates';
import {useHomeData} from '@/lib/use-dashboard-data';
const initials=(name:string)=>name.split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
export function DashboardLeaders({revision}:{revision:number}){
 const [term,setTerm]=useState(''),[grade,setGrade]=useState(''),[expanded,setExpanded]=useState(false),[retry,setRetry]=useState(0);
 const {data,error}=useHomeData<StudentRanking>('/dashboard/ranking'+((term||grade)?'?'+new URLSearchParams({...(term?{termId:term}:{}),...(grade?{grade}:{})}):''),revision+retry);
 const items=data?.items||[],visible=expanded?items.slice(3):items.slice(3,10);
 return <UiCard as="section" className="dh-card dh-leaders"><UiPageHeader level="card" as="div" className="dh-card-heading"><h2>Maktab bo‘yicha top 20 o‘quvchi</h2><div className="dh-card-meta">100 ballik{data?' · '+auditDate(data.generatedAt):''}</div></UiPageHeader>
  <div data-ui="filters" className="dh-leader-filters"><label><span className="sr-only">Reyting uchun parallel sinf</span><UiSelect aria-label="Reyting uchun parallel sinf" value={grade} onChange={e=>{setGrade(e.target.value);setExpanded(false)}}><option value="">Parallel: hammasi</option>{Array.from({length:11},(_,i)=><option key={i+1} value={i+1}>{i+1}-sinflar</option>)}</UiSelect></label><label><span className="sr-only">Reyting uchun chorak</span><UiSelect aria-label="Reyting uchun chorak" value={term||data?.termId||''} disabled={!data?.terms.length} onChange={e=>{setTerm(e.target.value);setExpanded(false)}}>{!data?.terms.length&&<option value="">Chorak belgilanmagan</option>}{data?.terms.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</UiSelect></label><span>Kamida 5 ta bahosi bor o‘quvchilar</span></div>
  {error?<div className="dh-load-error" role="alert"><p>{error}</p><UiButton onClick={()=>setRetry(n=>n+1)}>Reytingni qayta yuklash</UiButton></div>:!data?<p className="dh-empty" role="status">Reyting hisoblanmoqda…</p>:!items.length?<div className="dh-ranking-empty"><Trophy size={35}/><p>Bu tanlovda kamida 5 ta hisobga olinadigan bahosi va yetarli baholash siyosati bo‘lgan o‘quvchilar hali yo‘q.</p></div>:<>
   <div className="dh-podium" aria-label="Eng yuqori uchta natija">{[items[1],items[0],items[2]].map((p,i)=>p?<div className={'dh-podium-person rank-'+p.rank} key={p.studentNo}><span className="dh-podium-avatar" aria-label={p.name+' bosh harflari'}>{initials(p.name)}<Trophy size={15} aria-hidden="true"/></span><strong title={p.name}>{p.name}</strong><small>{p.classCode}</small><div className="dh-podium-step"><b>{p.rank} · {dashboardScore(p.score)}</b></div></div>:<div aria-hidden="true" key={'empty'+i}/>)}</div>
   <ol className="dh-leader-list" start={4} aria-label="Qolgan reyting natijalari">{visible.map(p=><li key={p.studentNo}><span className="dh-rank-number">{p.rank}</span><strong>{p.name} · {p.classCode}</strong><progress value={p.score} max={100} aria-label={p.name+' o‘rtacha bali'}/><b>{dashboardScore(p.score)}</b></li>)}</ol>
   {items.length>10&&<UiButton type="button" className="dh-more dh-expand-ranking" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Ixcham ko‘rinish':'Hammasini ko‘rish ('+items.length+')'}<ArrowRight size={14}/></UiButton>}
  </>}
  <p className="dh-caption dh-ranking-rule">Har bir parallelning top 5 tasidan tanlanadi. Ball teng bo‘lsa: davomat yuqori va jarima kam bo‘lgan o‘quvchi oldinda. Fanlar teng ulushda. <span><ShieldCheck size={12}/>Faqat direktor ko‘radi.</span></p>
 </UiCard>;
}
export function DashboardClassPoints({revision}:{revision:number}){
 const [period,setPeriod]=useState<'WEEK'|'MONTH'|'TERM'>('TERM'),[retry,setRetry]=useState(0);
 const {data,error}=useHomeData<ClassPoints>('/dashboard/points?period='+period,revision+retry),max=Math.max(1,...(data?.items||[]).flatMap(x=>[x.penalty,x.reward]));
 return <UiCard as="section" className="dh-card dh-class-points"><UiPageHeader level="card" as="div" className="dh-card-heading"><h2>Jarima va rag‘bat ballari</h2><UiSelect className="dh-scope-select" aria-label="Jarima va rag‘bat davri" value={period} onChange={e=>setPeriod(e.target.value as typeof period)}><option value="WEEK">Hafta</option><option value="MONTH">Oy</option><option value="TERM">Chorak</option></UiSelect></UiPageHeader><p className="dh-points-hint">Sinfdagi bitta o‘quvchiga o‘rtacha ball</p>
  {error?<div className="dh-load-error" role="alert"><p>{error}</p><UiButton onClick={()=>setRetry(n=>n+1)}>Ballarni qayta yuklash</UiButton></div>:!data?<p className="dh-empty" role="status">Ballar yuklanmoqda…</p>:data.items.length?<div className="dh-point-rows">{data.items.map(c=><div key={c.code} className="dh-point-row"><strong>{c.code}</strong><progress className="dh-progress danger" value={c.penalty} max={max} title={'Jarima: '+dashboardScore(c.penalty)} aria-label={c.code+' jarima: '+dashboardScore(c.penalty)}/><progress className="dh-progress reward" value={c.reward} max={max} title={'Rag‘bat: '+dashboardScore(c.reward)} aria-label={c.code+' rag‘bat: '+dashboardScore(c.reward)}/></div>)}</div>:<p className="dh-empty">Tanlangan davrda jarima yoki rag‘bat ballari qayd etilmagan.</p>}
  <div className="dh-point-legend"><span><i/>Jarima</span><span><i/>Rag‘bat</span></div><p className="dh-caption">Bekor qilingan ballar hisoblanmaydi. Jami ball davrda shu sinfga biriktirilgan o‘quvchilar soniga bo‘linadi.</p>
 </UiCard>;
}
