'use client';
import {TodaySubstitutions} from './substitutions';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,CalendarDays,Clock,Layers,RefreshCw} from 'lucide-react';
import {api} from '@/lib/api';
import {auditDate} from '@/lib/dates';
import {DirectorSummary,Readiness} from '@/lib/director-home';
import {StudentSummary} from '@/lib/students';
import {StaffSummary} from '@/lib/staff';
import {DashboardAudit} from './dashboard-audit';
import {compactMoney,remainingDays,dashboardDay} from '@/lib/dashboard-format';
import {useHomeData} from '@/lib/use-dashboard-data';
import {DashboardTab,DashboardWidgets} from '@/lib/dashboard-widgets';
import {DashboardEducation,DashboardHr,DashboardFinance,DashboardSystem} from './dashboard-panels';
import {Button} from './button';
import {StaffTodayBirthdays} from './staff-today-birthdays';
import {SchoolBrand} from '@/lib/branding';
const directorTabs:{id:DashboardTab;label:string}[]=[{id:'education',label:'O‘quv jarayoni'},{id:'hr',label:'Kadrlar'},{id:'finance',label:'Moliya'},{id:'system',label:'Tizim va xavfsizlik'}];
export function DirectorOverview({students,staff,technicalAdmin=false}:{students:StudentSummary|null;staff:StaffSummary|null;technicalAdmin?:boolean}){
 const tabs=technicalAdmin?directorTabs.filter(t=>t.id==='education'||t.id==='hr'):directorTabs;
 const [tab,setTab]=useState<DashboardTab>('education'),[classId,setClassId]=useState(''),[months,setMonths]=useState(6),[revision,setRevision]=useState(0);
 const {data,error}=useHomeData<DirectorSummary>('/dashboard/summary'+(classId?'?classId='+encodeURIComponent(classId):''),revision);
 const widget=useHomeData<DashboardWidgets[DashboardTab]>('/dashboard/widgets?'+new URLSearchParams({section:tab,...(tab==='finance'?{months:String(months)}:{})}),revision);
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]),year=data?.setup.year,term=data?.setup.term,finance=data?.finance;
 const today=data?.date||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date());
 const dateLabel=dashboardDay(today);
 const journalLink=year?'/dashboard/reports/lessons?'+new URLSearchParams({academicYearId:year.id,from:year.startDate.slice(0,10),to:today<year.endDate.slice(0,10)?today:year.endDate.slice(0,10),lessonState:'INCOMPLETE'}):'/dashboard/journal';
 return <div className="director-home" aria-label={technicalAdmin?"Texnik administrator bosh sahifasi":"Direktor bosh sahifasi"}><StaffTodayBirthdays/>
  <div className="dh-heading"><div><h1>Bosh sahifa</h1><p>{tab==='education'?dateLabel:tabs.find(t=>t.id===tab)?.label+' · '+dateLabel}{data?' · Toshkent vaqti':''}</p></div><div className="dh-heading-badges">{tab==='education'?<><span>{term?term.name+' · '+remainingDays(term.endDate,today)+' kun qoldi':'Joriy chorak belgilanmagan'}</span><span>{year?year.name+' o‘quv yili':'O‘quv yili belgilanmagan'}</span></>:<span>Faqat direktor ko‘radi</span>}<button className="dh-refresh" aria-label="Bosh sahifani yangilash" title="Yangilash" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17}/></button></div></div>
  {error&&<p className="alert error" role="alert">{error} Ko‘rsatilgan qiymatlarning yangilanish vaqtini tekshiring.</p>}
  {technicalAdmin&&tab==='education'&&<section className="dh-card">
   <div className="dh-card-heading"><h2>Hisoblar va jurnal holati</h2></div>
   <div className="dh-metrics">{[
    ['Faol hisoblar',data?.accountStatus?.active,'/dashboard/users'],
    ['Bloklangan hisoblar',data?.accountStatus?.blocked,'/dashboard/users'],
    ['Kirishdagi muammolar',data?.accountStatus?.loginProblems,'/dashboard/users'],
    ['Baho qo‘ymagan ustozlar',data?.journalQuality?.ungradedTeachers,journalLink],
    ['Kech yuritilgan jurnallar',data?.journalQuality?.late,journalLink],
    ['Bahosiz jurnallar',data?.journalQuality?.ungraded,journalLink],
   ].map(([label,count,href])=><Link className="dh-metric" key={label} href={String(href)} prefetch={false}>
    <span>{label}</span><strong>{count??'—'}</strong>
   </Link>)}</div>
   <div className="dh-card-heading">
    <Link href="/dashboard/users/staff">Xodim hisoblari</Link>
    <Link href="/dashboard/schedule">Jadval qoralamasi</Link>
    <Link href="/dashboard/exams">Imtihonlar</Link>
   </div>
  </section>}
  {tab==='education'&&<div className="dh-top-grid"><div className="dh-metrics">{[
   {label:'Faol o‘quvchilar',value:students?String(students.total):'—',hint:students?`${students.boys} o‘g‘il · ${students.girls} qiz`:'Yuklanmoqda…',href:'/dashboard/students?status=ACTIVE',tone:''},
   {label:'Shu oy sof tushum',value:finance?compactMoney(finance.netCash):'—',hint:finance?'so‘m · qaytarish va bekor qilish ayrilgan':data?'Moliya bo‘limida ko‘rish':'Yuklanmoqda…',href:'/dashboard/finance/payments',tone:''},
   {label:'Umumiy qarzdorlik',value:finance?compactMoney(finance.debt):'—',hint:finance?`so‘m · muddati o‘tgan: ${compactMoney(finance.overdue)}`:data?'Moliya bo‘limida ko‘rish':'Yuklanmoqda…',href:'/dashboard/finance/accounts',tone:'danger'},
   {label:'Xodimlar',value:staff?String(staff.total):'—',hint:staff?`${staff.teachers} o‘qituvchi · ${staff.others} boshqa xodim`:'Yuklanmoqda…',href:'/dashboard/staff',tone:''},
  ].filter(c=>!technicalAdmin||!c.href.startsWith('/dashboard/finance')).map(c=><Link className={'dh-metric '+c.tone} href={c.href} prefetch={false} key={c.label}><span>{c.label}</span><strong>{c.value}</strong><small>{c.hint}</small></Link>)}</div>
  <section className="dh-card dh-attendance"><div className="dh-card-heading"><h2>7 kunlik davomat</h2><label className="dh-select"><span className="sr-only">Davomat uchun sinf</span><select aria-label="Davomat uchun sinf" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Butun maktab</option>{data?.setup.classes.map(c=><option key={c.id} value={c.id}>{c.code}</option>)}</select></label></div>
   {!data?<p className="dh-empty" role="status">Davomat yuklanmoqda…</p>:<div className="dh-attendance-chart" aria-label="7 kunlik davomat qiymatlari">{data.attendance.chart.map(d=>{const label=d.date===today?'Bugun':dashboardDay(d.date,true);return <div className={'dh-chart-column'+(d.date===today?' is-today':'')} key={d.date}><div className="dh-chart-bar-area"><div className={'dh-chart-bar '+(d.rate===null?'no-data':'')} style={{height:d.rate===null?'5px':Math.max(d.rate,1)+'%'}}><strong>{d.rate===null?'—':d.rate+'%'}</strong></div></div><time dateTime={d.date}>{label}</time><span className="sr-only">{d.known} ta belgilangan yozuv; {d.rate===null?'davomat ma’lumoti yo‘q':d.rate+' foiz'}</span></div>})}</div>}
   <p className="dh-caption">Keldi va kechikdi / belgilangan dars-o‘quvchi yozuvlari. Belgilanmagan yozuvlar foizga kirmaydi.</p>
  </section></div>}
  <TodaySubstitutions/><div className="dh-tabs" role="tablist" aria-label="Bosh sahifa bo‘limlari">{tabs.map((t,i)=><button type="button" role="tab" key={t.id} id={'home-tab-'+t.id} aria-controls={'home-panel-'+t.id} aria-selected={tab===t.id} tabIndex={tab===t.id?0:-1} ref={n=>{tabRefs.current[i]=n}} onClick={()=>setTab(t.id)} onKeyDown={e=>{let next=i;if(e.key==='ArrowRight')next=(i+1)%tabs.length;else if(e.key==='ArrowLeft')next=(i+tabs.length-1)%tabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=tabs.length-1;else return;e.preventDefault();setTab(tabs[next].id);tabRefs.current[next]?.focus()}}>{t.label}</button>)}</div>
  {tabs.map(t=><div key={t.id} id={'home-panel-'+t.id} role="tabpanel" aria-labelledby={'home-tab-'+t.id} hidden={tab!==t.id} tabIndex={0}>
   {tab===t.id&&<>{widget.error?<div className="dh-card dh-load-error" role="alert"><p>{widget.error}</p><button onClick={()=>setRevision(v=>v+1)}>Qayta urinish</button></div>:!widget.data?<section className="dh-card dh-empty" role="status">{t.label} ma’lumotlari yuklanmoqda…</section>:t.id==='education'?<DashboardEducation data={widget.data as DashboardWidgets['education']} summary={data} students={students} journalLink={journalLink} revision={revision}/>:t.id==='hr'?<DashboardHr data={widget.data as DashboardWidgets['hr']}/>:t.id==='finance'?<DashboardFinance data={widget.data as DashboardWidgets['finance']} months={months} setMonths={setMonths}/>:<DashboardSystem data={widget.data as DashboardWidgets['system']} summary={data} revision={revision}/>}</>}
  </div>)}
  {!technicalAdmin&&tab==='education'&&<DashboardAudit today={today} revision={revision}/>}
  <div className="dh-footer"><span><Clock size={13}/>{data?'Yangilangan: '+auditDate(data.generatedAt):'Ma’lumotlar yuklanmoqda…'}</span><Link href="/dashboard/reports" prefetch={false}>Batafsil hisobotlar <ArrowUpRight size={14}/></Link></div>
  {!technicalAdmin&&data&&!year&&<p className="dh-setup-note">Jadval va o‘quv ko‘rsatkichlari uchun <Link href="/dashboard/academic?section=years">faol o‘quv yilini belgilang</Link>.</p>}
  {!!data?.setup.missingBell.length&&<p className="dh-setup-note">{data.setup.missingBell.length} ta sinfga <Link href="/dashboard/schedule">dars vaqti tartibi</Link> yetishmaydi.</p>}
 </div>;
}
export function DirectorReadiness({brand}:{brand?:SchoolBrand}){
 const [data,setData]=useState<Readiness|null>(null),[error,setError]=useState(''),[expanded,setExpanded]=useState(false),[termCount,setTermCount]=useState(0),[nextTerm,setNextTerm]=useState<{name:string;startDate:string}|null>(null);
 useEffect(()=>{const c=new AbortController();api<Readiness>('/dashboard/readiness',{signal:c.signal}).then(async d=>{if(c.signal.aborted)return;setData(d);if(d.year){const terms=await api<{items:{name:string;startDate:string}[]}>('/settings/years/'+d.year.id+'/terms',{signal:c.signal});if(!c.signal.aborted){setTermCount(terms.items.length);setNextTerm(terms.items.sort((a,b)=>a.startDate.localeCompare(b.startDate)).find(t=>t.startDate.slice(0,10)>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent'}).format(new Date()))||null)}}}).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[]);
 const done=[brand?.brandingConfigured,!!data?.year,termCount===4,!!data?.subjects,!!data?.rooms].filter(Boolean).length,complete=done===5;
 return <section className="ss-card ss-readiness home-readiness"><div className="ss-card-heading"><div><h2>{complete?'Hammasi tayyor':'Sozlash holati'}</h2><p className="ss-help">Tizim to‘liq ishlashi uchun barcha qadamlarni bajaring</p></div><div className="ss-setup-progress"><strong>{done} / 5 qadam bajarildi</strong><div><i style={{width:done/5*100+'%'}}/></div>{complete&&<button className="ss-text-button" onClick={()=>setExpanded(v=>!v)}>{expanded?'Qisqartirish':'Batafsil ko‘rish'}</button>}</div></div>{error?<p className="alert error" role="alert">{error}</p>:!data?<p className="empty">Tekshirilmoqda…</p>:(!complete||expanded)&&<><div className="ss-readiness-grid"><div><span>Brend</span><strong>{brand?.shortName||brand?.name||'Belgilanmagan'}</strong><b className={'ss-tag '+(brand?.brandingConfigured?'green':'')}>{brand?.brandingConfigured?'✓ Tayyor':'Sozlash kerak'}</b><small>Nom, logo va brend rangi</small><a href="#school-brand-form">Tahrirlash →</a></div><div><span>Faol o‘quv yili</span><strong>{data.year?.name||'Belgilanmagan'}</strong><b className={'ss-tag '+(data.year?'green':'')}>{data.year?'✓ Faol':'Yaratish kerak'}</b><small>{data.year?data.year.startDate.slice(0,10)+' — '+data.year.endDate.slice(0,10):'Avval o‘quv yilini kiriting'}</small><Link href="/dashboard/academic?section=years">Yil va choraklar →</Link></div><div className="ss-term-ready"><span>Bugungi chorak</span><strong>{data.term?.name||(termCount?'Ta’til / choraklar oralig‘i':'Belgilanmagan')}</strong><b className="ss-tag">{data.term?'Joriy · ochiq':nextTerm?'Keyingi: '+nextTerm.name:termCount+' / 4 chorak'}</b><small>{data.term?'Joriy chorak tugashi: '+data.term.endDate.slice(0,10):nextTerm?'Boshlanishi: '+nextTerm.startDate.slice(0,10):'Chorak sanalari o‘quv yiliga mos bo‘lsin'}</small><Link href="/dashboard/academic?section=terms">Choraklar →</Link></div><div className={!data.subjects||!data.rooms?'ss-catalog-missing':''}><span>Sinflar · fanlar · xonalar</span><div className="ss-setup-counts"><span>Sinflar <b>{data.classes.length}</b></span><span>Fanlar <b>{data.subjects}</b></span><span>Xonalar <b>{data.rooms}</b></span></div><b className={'ss-tag '+(data.subjects&&data.rooms?'green':'')}>{data.subjects&&data.rooms?'✓ Tayyor':'Qo‘shish kerak'}</b><div className="ss-readiness-actions"><Link href="/dashboard/academic?section=subjects">+ Fan</Link><Link href="/dashboard/academic?section=rooms">+ Xona</Link></div></div></div><p className="ss-help">Barcha qadamlar bajarilgach, bu karta bitta qatorga qisqaradi: “Hammasi tayyor”.</p></>}{data&&<div className="ss-readiness-bells"><span>Vaqt tartibi yetishmaydigan sinflar: <b>{data.missingBell.length}</b>{!!data.missingBell.length&&' · '+data.missingBell.map(c=>c.code).join(', ')}</span><Link href="/dashboard/schedule">Vaqt tartiblari →</Link></div>}</section>;
}
