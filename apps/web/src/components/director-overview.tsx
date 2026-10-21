'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,CalendarDays,Clock,Layers,RefreshCw} from 'lucide-react';
import {api} from '@/lib/api';
import {auditDate} from '@/lib/dates';
import {DirectorSummary,Readiness} from '@/lib/director-home';
import {StudentSummary} from '@/lib/students';
import {StaffSummary} from '@/lib/staff';
import {Audit} from '@/lib/audit';
import {compactMoney,remainingDays,dashboardDay} from '@/lib/dashboard-format';
import {DashboardTab,DashboardWidgets} from '@/lib/dashboard-widgets';
import {DashboardEducation,DashboardHr,DashboardFinance,DashboardSystem} from './dashboard-panels';
import {Button} from './button';
const tabs:{id:DashboardTab;label:string}[]=[{id:'education',label:'O‘quv jarayoni'},{id:'hr',label:'Kadrlar'},{id:'finance',label:'Moliya'},{id:'system',label:'Tizim va xavfsizlik'}];
function useHomeData<T>(path:string,revision:number){
 const [result,setResult]=useState<{path:string;data:T}|null>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();let pending=false;setError('');
  async function load(background=false){if(pending)return;pending=true;try{const data=await api<T>(path,{signal:c.signal,...(background?{headers:{'x-background-refresh':'1'}}:{})});if(!c.signal.aborted){setResult({path,data});setError('')}}catch(e){if(!c.signal.aborted)setError(e instanceof Error?e.message:'Ko‘rsatkichlar yangilanmadi.')}finally{pending=false}}
  load();const timer=setInterval(()=>{if(!document.hidden)load(true)},30_000);return()=>{c.abort();clearInterval(timer)};
 },[path,revision]);
 return {data:result?.path===path?result.data:null,error};
}
export function DirectorOverview({students,staff,events}:{students:StudentSummary|null;staff:StaffSummary|null;events:Audit[]}){
 const [tab,setTab]=useState<DashboardTab>('education'),[classId,setClassId]=useState(''),[months,setMonths]=useState(6),[revision,setRevision]=useState(0);
 const {data,error}=useHomeData<DirectorSummary>('/dashboard/summary'+(classId?'?classId='+encodeURIComponent(classId):''),revision);
 const widget=useHomeData<DashboardWidgets[DashboardTab]>('/dashboard/widgets?'+new URLSearchParams({section:tab,...(tab==='finance'?{months:String(months)}:{})}),revision);
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]),year=data?.setup.year,term=data?.setup.term;
 const today=data?.date||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 const dateLabel=dashboardDay(today);
 const j=data?.journal;
 const journalLink=year?'/dashboard/reports/lessons?'+new URLSearchParams({academicYearId:year.id,from:year.startDate.slice(0,10),to:today<year.endDate.slice(0,10)?today:year.endDate.slice(0,10),lessonState:'INCOMPLETE'}):'/dashboard/journal';
 return <div className="director-home" aria-label="Direktor bosh sahifasi">
  <div className="dh-heading"><div><h1>Bosh sahifa</h1><p>{dateLabel}{data?' · Toshkent vaqti':''}</p></div><div className="dh-heading-badges"><span>{term?term.name+' · '+remainingDays(term.endDate,today)+' kun qoldi':'Joriy chorak belgilanmagan'}</span><span>{year?year.name+' o‘quv yili':'O‘quv yili belgilanmagan'}</span><button className="dh-refresh" aria-label="Bosh sahifani yangilash" title="Yangilash" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17}/></button></div></div>
  {error&&<p className="alert error" role="alert">{error} Ko‘rsatilgan qiymatlarning yangilanish vaqtini tekshiring.</p>}
  <div className="dh-metrics">{[
   {label:'Faol o‘quvchilar',value:students?String(students.total):'—',hint:students?`${students.boys} o‘g‘il · ${students.girls} qiz`:'Yuklanmoqda…',href:'/dashboard/students?status=ACTIVE',tone:''},
   {label:'Shu oy sof tushum',value:data?compactMoney(data.finance.netCash):'—',hint:'so‘m · qaytarish va bekor qilish ayrilgan',href:'/dashboard/finance/payments',tone:''},
   {label:'Umumiy qarzdorlik',value:data?compactMoney(data.finance.debt):'—',hint:data?`so‘m · muddati o‘tgan: ${compactMoney(data.finance.overdue)}`:'Yuklanmoqda…',href:'/dashboard/finance/accounts',tone:'danger'},
   {label:'Xodimlar',value:staff?String(staff.total):'—',hint:staff?`${staff.teachers} o‘qituvchi · ${staff.others} boshqa xodim`:'Yuklanmoqda…',href:'/dashboard/staff',tone:''},
  ].map(c=><Link className={'dh-metric '+c.tone} href={c.href} prefetch={false} key={c.label}><span>{c.label}</span><strong>{c.value}</strong><small>{c.hint}</small></Link>)}</div>
  <section className="dh-card dh-attendance"><div className="dh-card-heading"><h2>7 kunlik davomat</h2><label className="dh-select"><span className="sr-only">Davomat uchun sinf</span><select aria-label="Davomat uchun sinf" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Butun maktab</option>{data?.setup.classes.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label></div>
   {!data?<p className="dh-empty" role="status">Davomat yuklanmoqda…</p>:<div className="dh-attendance-chart" aria-label="7 kunlik davomat qiymatlari">{data.attendance.chart.map(d=>{const label=d.date===today?'Bugun':dashboardDay(d.date,true);return <div className={'dh-chart-column'+(d.date===today?' is-today':'')} key={d.date}><div className="dh-chart-bar-area"><div className={'dh-chart-bar '+(d.rate===null?'no-data':'')} style={{height:d.rate===null?'5px':Math.max(d.rate,1)+'%'}}><strong>{d.rate===null?'—':d.rate+'%'}</strong></div></div><time dateTime={d.date}>{label}</time><span className="sr-only">{d.known} ta belgilangan yozuv; {d.rate===null?'davomat ma’lumoti yo‘q':d.rate+' foiz'}</span></div>})}</div>}
   <p className="dh-caption">Keldi va kechikdi / belgilangan dars-o‘quvchi yozuvlari. Belgilanmagan yozuvlar foizga kirmaydi.</p>
  </section>
  <div className="dh-tabs" role="tablist" aria-label="Bosh sahifa bo‘limlari">{tabs.map((t,i)=><button type="button" role="tab" key={t.id} id={'home-tab-'+t.id} aria-controls={'home-panel-'+t.id} aria-selected={tab===t.id} tabIndex={tab===t.id?0:-1} ref={n=>{tabRefs.current[i]=n}} onClick={()=>setTab(t.id)} onKeyDown={e=>{let next=i;if(e.key==='ArrowRight')next=(i+1)%tabs.length;else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;e.preventDefault();setTab(tabs[next].id);tabRefs.current[next]?.focus()}}>{t.label}</button>)}</div>
  {tabs.map(t=><div key={t.id} id={'home-panel-'+t.id} role="tabpanel" aria-labelledby={'home-tab-'+t.id} hidden={tab!==t.id} tabIndex={0}>
   {tab===t.id&&<>{widget.error?<div className="dh-card dh-load-error" role="alert"><p>{widget.error}</p><button onClick={()=>setRevision(v=>v+1)}>Qayta urinish</button></div>:!widget.data?<section className="dh-card dh-empty" role="status">{t.label} ma’lumotlari yuklanmoqda…</section>:t.id==='education'?<DashboardEducation data={widget.data as DashboardWidgets['education']} summary={data} students={students} journalLink={journalLink}/>:t.id==='hr'?<DashboardHr data={widget.data as DashboardWidgets['hr']}/>:t.id==='finance'?<DashboardFinance data={widget.data as DashboardWidgets['finance']} months={months} setMonths={setMonths}/>:<DashboardSystem data={widget.data as DashboardWidgets['system']} summary={data} events={events}/>}</>}
  </div>)}
  <div className="dh-footer"><span><Clock size={13}/>{data?'Yangilangan: '+auditDate(data.generatedAt):'Ma’lumotlar yuklanmoqda…'}</span><Link href="/dashboard/reports" prefetch={false}>Batafsil hisobotlar <ArrowUpRight size={14}/></Link></div>
  {data&&!year&&<p className="dh-setup-note">Jadval va o‘quv ko‘rsatkichlari uchun <Link href="/dashboard/academic?section=years">faol o‘quv yilini belgilang</Link>.</p>}
  {!!data?.setup.missingBell.length&&<p className="dh-setup-note">{data.setup.missingBell.length} ta sinfga <Link href="/dashboard/schedule">dars vaqti tartibi</Link> yetishmaydi.</p>}
 </div>;
}
export function DirectorReadiness(){
 const [data,setData]=useState<Readiness|null>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();api<Readiness>('/dashboard/readiness',{signal:c.signal}).then(d=>{if(!c.signal.aborted)setData(d)}).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[]);
 return <section className="card home-readiness"><div className="card-heading"><div><h2>Maktab sozlamalari holati</h2><p className="muted">Joriy yil, chorak va sinflarning dars vaqtlariga bog‘lanishi</p></div><Layers size={20}/></div>{error?<p className="alert error" role="alert">{error}</p>:!data?<p className="empty">Tekshirilmoqda…</p>:<><div className="home-readiness-grid"><div><span>Faol o‘quv yili</span><strong>{data.year?.name||'Belgilanmagan'}</strong></div><div><span>Bugungi ochiq chorak</span><strong>{data.term?.name||'Mavjud emas'}</strong></div><div><span>Faol sinflar / fanlar / xonalar</span><strong>{data.classes.length} / {data.subjects} / {data.rooms}</strong></div><div><span>Vaqt tartibi yetishmaydigan sinflar</span><strong>{data.missingBell.length}</strong></div></div>{!!data.missingBell.length&&<p className="home-help">{data.missingBell.map(c=>c.code).join(', ')} — bugungi sana va smenaga mos vaqt tartibini belgilang.</p>}<div className="user-inline"><Button secondary asChild><Link href="/dashboard/academic" prefetch={false}>Yil va choraklar<ArrowUpRight size={14}/></Link></Button><Button secondary asChild><Link href="/dashboard/schedule" prefetch={false}>Vaqt tartiblari<CalendarDays size={14}/></Link></Button></div></>}</section>;
}
