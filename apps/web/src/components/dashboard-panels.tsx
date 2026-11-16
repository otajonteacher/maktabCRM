'use client';
import Link from 'next/link';
import {DashboardAuditSnapshot} from './dashboard-audit';
import {DashboardLeaders,DashboardClassPoints} from './dashboard-leaders';
import {ReactNode,useState} from 'react';
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {ArrowRight,ShieldCheck} from 'lucide-react';
import {EducationWidgets,HrWidgets,FinanceWidgets,SystemWidgets} from '@/lib/dashboard-widgets';
import {DirectorSummary} from '@/lib/director-home';
import {StudentSummary} from '@/lib/students';
import {roleNames} from '@/lib/audit';
import {auditDate,schoolDate} from '@/lib/dates';
import {formatMoney,financeNames,minorMoney,fromMinor} from '@/lib/finance';
import {compactMoney,remainingDays,dashboardMonth,dashboardScore} from '@/lib/dashboard-format';
function Card({title,meta,children,className=''}:{title:string;meta?:ReactNode;children:ReactNode;className?:string}){return <section className={'dh-card '+className}><div className="dh-card-heading"><h2>{title}</h2>{meta&&<div className="dh-card-meta">{meta}</div>}</div>{children}</section>}
function More({href,children}:{href:string;children:ReactNode}){return <Link className="dh-more" href={href} prefetch={false}>{children}<ArrowRight size={14}/></Link>}
function Badge({children,tone='neutral'}:{children:ReactNode;tone?:'good'|'danger'|'amber'|'neutral'}){return <span className={'dh-badge '+tone}>{children}</span>}
function Empty({children}:{children:ReactNode}){return <p className="dh-empty">{children}</p>}
function Progress({value,max=100,danger=false,label}:{value:number;max?:number;danger?:boolean;label:string}){return <progress className={'dh-progress'+(danger?' danger':'')} value={Math.max(0,Math.min(max,value))} max={Math.max(1,max)} aria-label={label}/>}

const shortDate=(date:string)=>schoolDate(new Date(date.length===10?date+'T12:00:00Z':date),true);
const monthLabel=dashboardMonth;
export function DashboardEducation({data,summary,students,journalLink,revision}:{data:EducationWidgets;summary:DirectorSummary|null;students:StudentSummary|null;journalLink:string;revision:number}){
 const [scope,setScope]=useState('');
 const lessons=summary?.ongoing?.items||[],selected=scope?lessons.filter(l=>l.scopeName===scope):lessons,at=data.attendance;
 const distribution=students?.occupancy||[],distributed=distribution.reduce((n,c)=>n+c.students,0);
 return <><div className="dh-education-leading"><DashboardLeaders revision={revision}/><DashboardClassPoints revision={revision}/></div><div className="dh-grid dh-education-grid">
  <Card title="Bugungi davomat" meta={at.filter(c=>c.known>0&&c.unknown===0).length+' ta sinfda belgilangan'}>
   <div className="dh-list">{at.slice(0,4).map(c=><div className="dh-list-row" key={c.id}><strong>{c.code}</strong><span className="dh-secondary">{c.known+c.unknown?`${c.present} / ${c.known+c.unknown}`:'—'}</span><Badge tone={c.unknown?'danger':c.known?'good':'neutral'}>{c.unknown?'Belgilanmagan':c.known?'Belgilandi':'Yozuv yo‘q'}</Badge></div>)}</div>
   {!at.length&&<Empty>Faol sinflar hali kiritilmagan.</Empty>}<p className="dh-caption">Har bir o‘quvchining bugungi birinchi darsi bo‘yicha. Ochilmagan darsdagi davomat ham belgilanmagan hisoblanadi.</p><More href="/dashboard/attendance">Barcha sinflar</More>
  </Card>
  <Card title="Hozir davom etayotgan darslar" meta={<select className="dh-scope-select" aria-label="Bugungi darslar uchun sinf yoki guruh" value={scope} onChange={e=>setScope(e.target.value)}><option value="">Barcha</option>{[...new Set(lessons.map(l=>l.scopeName))].map(s=><option key={s} value={s}>{s}</option>)}</select>}>
   <div className="dh-list">{selected.slice(0,4).map(l=><div className="dh-list-row dh-lesson-row" key={l.seriesId}><span className="dh-lesson-scope">{l.scopeName}</span><div><strong>{l.subjectName}</strong><small>{l.teacherName}</small></div><span className="dh-secondary">{l.roomName}</span></div>)}</div>
   {!selected.length&&<Empty>{summary?'Hozir davom etayotgan dars yo‘q.':'Jadval yuklanmoqda…'}</Empty>}{summary&&<p className="dh-caption">Jami {summary.ongoing.total} ta dars · Toshkent vaqti {summary.time}{summary.ongoing.total>50?' · dastlabki 50 tasidan ko‘rsatilmoqda':''}</p>}<More href="/dashboard/schedule">Butun maktab jadvali</More>
  </Card>
  <Card title="Jurnali to‘ldirilmagan" meta={<Badge tone={data.incomplete.length?'danger':'neutral'}>{summary?.journal?summary.journal.unopened+summary.journal.missingTopic:'—'} dars</Badge>}>
   <div className="dh-list">{data.incomplete.slice(0,4).map(l=><Link className="dh-list-row dh-journal-row" href={journalLink} prefetch={false} key={l.seriesId+l.date}><div><strong>{l.subjectName} · {l.scopeName}</strong><small>{shortDate(l.date)} · {l.opened?'Mavzu kiritilmagan':'Jurnal ochilmagan'}</small></div><ArrowRight size={14}/></Link>)}</div>
   {!data.incomplete.length&&<Empty>To‘ldirilmagan jurnal topilmadi.</Empty>}<More href={journalLink}>Barcha darslarni ko‘rish</More><p className="dh-caption">Vaqti tugagan darslar tekshiriladi. Bahosiz katak kamchilik hisoblanmaydi.</p>
  </Card>
  <Card title="Imtihonlar" meta="yaqin va yangi natijalar">
   <div className="dh-list">{data.exams.map(e=><Link className="dh-list-row" href={'/dashboard/exams'+(e.status==='PUBLISHED'?'/results':'')} prefetch={false} key={e.id}><strong>{e.name}</strong>{e.status==='PUBLISHED'?<Badge tone="good">Natija chiqdi</Badge>:<span className="dh-secondary">{shortDate(e.startsAt)}</span>}</Link>)}</div>
   {!data.exams.length&&<Empty>Yaqin imtihon yoki e’lon qilingan natija yo‘q.</Empty>}<More href="/dashboard/exams">Imtihonlar ro‘yxati</More>
  </Card>
  <Card title="Eng past o‘zlashtirgan sinflar" meta="o‘rtacha /100">
   <div className="dh-list">{data.classes.map(c=><div className="dh-list-row dh-score-row" key={c.code}><strong>{c.code}</strong><Progress value={c.average} danger label={c.code+' o‘rtacha bali'}/><b>{dashboardScore(c.average)}</b></div>)}</div>
   {!data.classes.length&&<Empty>Joriy chorak uchun hisoblanadigan baholar yo‘q.</Empty>}<p className="dh-caption">Joriy chorakdagi kundalik o‘quvchi–fan o‘rtachalari. Chorak yakuni jurnalda alohida hisoblanadi.</p><More href="/dashboard/reports/grades">O‘zlashtirish hisoboti</More>
  </Card>
  <Card title="O‘quvchilar taqsimoti" meta={distributed+' ta biriktiruv'}>
   <div className="dh-distribution" aria-label="Sinf bosqichlari bo‘yicha taqsimot">{distribution.filter(c=>c.students>0).map((c,i)=><span className={'segment-'+i} key={c.label} style={{width:distributed?c.students/distributed*100+'%':'0%'}} title={c.label+': '+c.students}/>)}</div>
   <div className="dh-list">{distribution.map((c,i)=><div className="dh-list-row" key={c.label}><span className={'dh-dot segment-'+i}/><strong>{c.label}</strong><b>{c.students}</b></div>)}</div>
   {!distribution.length&&<Empty>Sinf biriktiruvlari hali mavjud emas.</Empty>}<p className="dh-caption">{summary?.setup.classes.length||0} ta sinf · {data.groupCounts.internal} ta sinf guruhi · {data.groupCounts.level} ta daraja guruhi</p><More href="/dashboard/reports/students">Taqsimot hisoboti</More>
  </Card>
 </div></>;
}

export function DashboardHr({data}:{data:HrWidgets}){
 const ranking=(rows:HrWidgets['highest'],danger=false)=><div className="dh-list dh-kpi-list">{rows.map((p,i)=><div className="dh-list-row dh-score-row" key={i}><div><strong>{p.name}</strong>{p.status==='DRAFT'&&<small>Joriy hisob · tasdiqlanmagan</small>}</div><Progress value={p.score} danger={danger} label={p.name+' KPI bali'}/><b>{dashboardScore(p.score)}</b></div>)}</div>;
 return <div className="dh-grid dh-two-columns">
  <Card title="Ustozlar KPI reytingi" meta={'100 ballik · '+(/^\d{4}-\d{2}$/.test(data.month)?monthLabel(data.month):data.month)}>
   <h3 className="dh-subheading">Eng yuqori 5 ta</h3>{ranking(data.highest)}{!data.highest.length&&<Empty>{data.limited?'Qamrov katta. Batafsil KPI bo‘limidan foydalaning.':'Tanlangan davr uchun tasdiqlangan KPI natijalari yo‘q.'}</Empty>}
   <h3 className="dh-subheading">Eng past 5 ta</h3>{ranking(data.lowest,true)}{!data.lowest.length&&<Empty>Natijalar hisoblangach reyting ko‘rinadi.</Empty>}<More href="/dashboard/kpi/results">Barcha KPI natijalari</More>
  </Card>

  <Card title="O‘qituvchi yo‘qligi va dars almashtirish" meta={shortDate(data.absences.from)+' — '+shortDate(data.absences.to)}><div className="dh-mini-metrics">{[
   ['Yo‘qlik qayd etilgan ustozlar',data.absences.absentTeachers],['Ta’sirlangan darslar',data.absences.affected],['Hal qilingan',data.absences.resolved],['Hal qilinmagan',data.absences.unresolved],
  ].map(([label,value])=><div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div><p className="dh-caption">Shu hafta boshidan bugungacha tasdiqlangan yo‘qliklar va amaldagi jadval. Bekor qilingan qarorlar, bayram kunlari va rad etilgan zamenalar hal qilingan hisoblanmaydi. Xodimning ishga kechikishini qayd etuvchi alohida manba yo‘q.</p><More href="/dashboard/schedule/substitutions">Dars almashtirishni ko‘rish</More></Card>
 </div>;
}
export function DashboardFinance({data,months,setMonths}:{data:FinanceWidgets;months:number;setMonths:(n:number)=>void}){
 const chart=data.trend.map(x=>({...x,month:monthLabel(x.month).split(' ')[0],netAmount:Number(x.net),expenseAmount:Number(x.expense)+Number(x.payroll)}));
 const positive=chart.some(c=>c.netAmount!==0||c.expenseAmount!==0);
 return <div className="dh-grid dh-finance-grid">
  <Card title="Oylik tushum va xarajat" meta={<select aria-label="Moliyaviy grafik davri" className="dh-scope-select" value={months} onChange={e=>setMonths(Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>Oxirgi {n} oy</option>)}</select>} className="dh-finance-trend">
   {positive?<div className="dh-money-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={chart} margin={{top:15,right:4,left:2,bottom:0}}><CartesianGrid vertical={false} stroke="#e7edf5"/><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fontSize:12,fill:'#6b7d9b'}}/><YAxis hide/><Tooltip formatter={value=>formatMoney(String(value??0))+' so‘m'}/><Bar name="Sof tushum" dataKey="netAmount" fill="#324e91" radius={[7,7,0,0]} maxBarSize={42} isAnimationActive={false}/><Bar name="Xarajat va ish haqi" dataKey="expenseAmount" fill="#e99555" radius={[7,7,0,0]} maxBarSize={42} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>:<Empty>Tanlangan davrda pul harakati yo‘q.</Empty>}
   <div className="dh-chart-legend"><span className="dh-dot segment-0"/>Sof tushum · so‘m <span className="dh-dot segment-3"/>Xarajat va ish haqi</div><p className="dh-caption">Sof tushum — to‘lovlar minus qaytarish va bekor qilish. Chiqim — haqiqatan to‘langan xarajat va ish haqi; hisoblar orasidagi o‘tkazmalar kirmaydi.</p>
  </Card>
  <Card title="Bugungi to‘lovlar" meta={data.today.count+' ta to‘lov'}><strong className="dh-big-number">{compactMoney(data.today.receipts)}</strong><p className="dh-caption">so‘m · tasdiqlangan to‘lovlar</p><div className="dh-list">{data.methods.map(m=><div className="dh-list-row" key={m.method}><strong>{financeNames[m.method]||'Boshqa'}</strong><b>{compactMoney(m.amount)}</b></div>)}</div><p className="dh-caption">Bugungi sof tushum: {formatMoney(data.today.net)} so‘m. Kassalar qoldig‘i alohida hisob talab qiladi.</p><More href="/dashboard/finance/payments">Barcha to‘lovlar</More></Card>
  <Card title="Qarzdorlar" meta={<Badge tone="danger">muddati o‘tgan · top 5</Badge>}><div className="dh-list">{data.debtors.map(p=><div className="dh-list-row" key={p.studentNo}><div><strong>{p.name}</strong><small>{p.studentNo}</small></div><b>{compactMoney(p.debt)}</b><Badge tone={p.days>10?'danger':'amber'}>{p.days} kun</Badge></div>)}</div>{!data.debtors.length&&<Empty>Muddati o‘tgan qarz topilmadi.</Empty>}<More href="/dashboard/finance/accounts?state=OVERDUE">Barcha qarzdorlar</More></Card>
  <Card title="Ish haqi holati" meta="shu oy"><strong className="dh-big-number">{compactMoney(data.payroll.total)}</strong><p className="dh-caption">so‘m · {data.payroll.status?({DRAFT:'Qoralama',PENDING:'Tasdiq kutilmoqda',RETURNED:'Qaytarilgan',APPROVED:'Tasdiqlangan',PAID:'To‘langan',CLOSED:'Yopilgan'}[data.payroll.status]||data.payroll.status):'Ish haqi qaydnomasi tuzilmagan'}</p><div className="dh-list"><div className="dh-list-row"><span>To‘langan</span><b>{compactMoney(data.payroll.paid)}</b></div><div className="dh-list-row"><span>Tasdiqlangan, to‘lanishi kerak</span><b>{compactMoney(data.payroll.due)}</b></div></div><More href="/dashboard/finance/expenses?tab=payroll">Ish haqi qaydnomasi</More></Card>
  <Card title="Xarajatlar" meta="shu oy · to‘langan"><strong className="dh-big-number">{compactMoney(fromMinor(data.expenses.reduce((n,x)=>n+minorMoney(x.amount),BigInt(0))))}</strong><p className="dh-caption">so‘m · ish haqi alohida ko‘rsatilgan</p><div className="dh-list">{data.expenses.map(e=><div className="dh-list-row" key={e.category}><strong>{e.category}</strong><b>{compactMoney(e.amount)}</b></div>)}</div>{!data.expenses.length&&<Empty>Shu oy to‘langan xarajat yo‘q.</Empty>}<More href="/dashboard/finance/expenses">Xarajatlar ro‘yxati</More></Card>
  <Card title="Chegirmalar va tasdiqlash" meta={<Badge tone={data.approvals?'danger':'neutral'}>{data.approvals} ta kutilmoqda</Badge>}><div className="dh-list">{data.discounts.map(d=><div className="dh-list-row" key={d.kind}><strong>{d.kind==='PERCENT'?'Foizli chegirmalar':'Aniq summali chegirmalar'}</strong><b>{d.count} ta</b></div>)}</div>{!data.discounts.length&&<Empty>Shu oyga faol chegirmalar yo‘q.</Empty>}<p className="dh-caption">Chegirma turlari shartnomada saqlangan ma’lumotlar asosida. Tasdiqlar faqat chegirmalar bilan cheklanmaydi.</p><More href="/dashboard/finance/approvals">Tasdiqlashlarni ko‘rish</More></Card>
 </div>;
}
export function DashboardSystem({data,summary,revision}:{data:SystemWidgets;summary:DirectorSummary|null;revision:number}){
 const year=summary?.setup.year,term=summary?.setup.term,today=summary?.date;
 const elapsed=year&&today?Math.max(0,Math.min(100,(new Date(today).getTime()-new Date(year.startDate).getTime())/Math.max(1,new Date(year.endDate).getTime()-new Date(year.startDate).getTime())*100)):null;
 return <div className="dh-grid dh-system-grid">
  <Card title="E’lonlar va xabarlar" meta={<Badge tone={data.unread?'danger':'neutral'}>{data.unread} ta o‘qilmagan</Badge>}><div className="dh-list">{data.announcements.map(a=><Link className="dh-list-row dh-notice-row" href={(a.kind==='ANNOUNCEMENT'?'/dashboard/announcements':'/dashboard/messages')+'?post='+encodeURIComponent(a.id)} prefetch={false} key={a.id}><div><strong>{a.title}</strong><small>{shortDate(a.publishAt)} · {a.read} / {a.recipients} o‘qilgan</small></div>{a.recipients>0?<><Progress value={a.read} max={a.recipients} label={a.title+' o‘qilishi'}/><span className="dh-secondary">{Math.round(a.read/a.recipients*100)}%</span></>:<span className="dh-secondary">—</span>}</Link>)}</div>{!data.announcements.length&&<Empty>Faol e’lon yoki xabar yo‘q.</Empty>}<More href="/dashboard/announcements">Barcha e’lonlar</More><p className="dh-caption">O‘qilmaganlar — sizning kiruvchi xabarlaringiz.</p></Card>
  <Card title="O‘quv yili va chorak" meta={year?.name||'Belgilanmagan'}><div className="dh-terms">{data.terms.map(t=><div key={t.id} className={t.id===term?.id?'current':''}><div className="dh-term-track"><span style={{width:t.id===term?.id&&today?Math.max(0,Math.min(100,(new Date(today).getTime()-new Date(t.startDate).getTime())/Math.max(1,new Date(t.endDate).getTime()-new Date(t.startDate).getTime())*100))+'%':t.endDate.slice(0,10)<(today||'')?'100%':'0%'}}/></div><span>{t.name}</span></div>)}</div>{!data.terms.length&&<Empty>Choraklar hali kiritilmagan.</Empty>}<strong className="dh-big-number">{term&&today?remainingDays(term.endDate,today)+' kun':'—'}</strong><p className="dh-caption">{term?'Joriy chorak tugashigacha qoldi':'Bugungi sanada ochiq chorak yo‘q'}{elapsed!==null?' · yilning '+Math.round(elapsed)+'% qismi o‘tdi':''}</p><More href="/dashboard/academic?section=terms">Yil va choraklar</More></Card>
  <Card title="Audit log: oxirgi muhim o‘zgarishlar" meta={<Badge><ShieldCheck size={12}/>Faqat direktor</Badge>}><DashboardAuditSnapshot revision={revision}/><More href="/dashboard/audit">To‘liq jurnal</More></Card>
  <Card title="Faol sessiyalar" meta={data.sessionTotal+' ta faol'}><div className="dh-list">{data.sessions.map((s,i)=><div className="dh-list-row dh-session-row" key={i}><div><strong>{s.name}</strong><small>{roleNames[s.role]||s.role} · {auditDate(s.lastSeenAt)} · {s.device}{s.ipMasked?' · '+s.ipMasked:''}</small></div>{s.current?<Badge tone="good">Joriy</Badge>:<span className="dh-secondary">Faol</span>}</div>)}</div>{!data.sessions.length&&<Empty>Faol sessiya yo‘q.</Empty>}<p className="dh-caption">Amaldagi sessiya va bo‘sh turish siyosati bo‘yicha. Qurilma va niqoblangan IP ko‘rsatiladi.</p><More href="/dashboard/users/sessions">Barcha sessiyalar</More></Card>
  <Card title="Xavfsizlik ogohlantirishlari" meta={<Badge tone={data.alertTotal?'danger':'good'}>{data.alertTotal} ta ochiq</Badge>}><div className="dh-list">{data.alerts.map(a=><div className="dh-list-row" key={a.id}><div><strong>{a.summary}</strong><small>{auditDate(a.createdAt)}</small></div><Badge tone={a.severity==='HIGH'?'danger':'amber'}>{a.state==='INVESTIGATING'?'Tekshirilmoqda':'Yangi'}</Badge></div>)}</div>{!data.alerts.length&&<Empty>Ochiq xavfsizlik ogohlantirishi yo‘q.</Empty>}<More href="/dashboard/users/sessions?tab=alerts">Shubhali faollikni tekshirish</More></Card>
 </div>;
}
