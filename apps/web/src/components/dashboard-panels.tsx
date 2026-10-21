'use client';
import Link from 'next/link';
import {ReactNode,useState} from 'react';
import {Bar,BarChart,CartesianGrid,ResponsiveContainer,Tooltip,XAxis,YAxis} from 'recharts';
import {ArrowRight,ChartNoAxesCombined,LockKeyhole,ShieldCheck,Trophy} from 'lucide-react';
import {EducationWidgets,HrWidgets,FinanceWidgets,SystemWidgets} from '@/lib/dashboard-widgets';
import {DirectorSummary} from '@/lib/director-home';
import {StudentSummary} from '@/lib/students';
import {Audit,actionNames,changeSummary,roleNames} from '@/lib/audit';
import {auditDate,schoolDate} from '@/lib/dates';
import {formatMoney,financeNames} from '@/lib/finance';
import {minuteText} from '@/lib/schedule';
import {compactMoney,remainingDays,dashboardMonth,dashboardScore} from '@/lib/dashboard-format';
function Card({title,meta,children,className=''}:{title:string;meta?:ReactNode;children:ReactNode;className?:string}){return <section className={'dh-card '+className}><div className="dh-card-heading"><h2>{title}</h2>{meta&&<div className="dh-card-meta">{meta}</div>}</div>{children}</section>}
function More({href,children}:{href:string;children:ReactNode}){return <Link className="dh-more" href={href} prefetch={false}>{children}<ArrowRight size={14}/></Link>}
function Badge({children,tone='neutral'}:{children:ReactNode;tone?:'good'|'danger'|'amber'|'neutral'}){return <span className={'dh-badge '+tone}>{children}</span>}
function Empty({children}:{children:ReactNode}){return <p className="dh-empty">{children}</p>}
function Progress({value,max=100,danger=false,label}:{value:number;max?:number;danger?:boolean;label:string}){return <progress className={'dh-progress'+(danger?' danger':'')} value={Math.max(0,Math.min(max,value))} max={Math.max(1,max)} aria-label={label}/>}
function Unavailable({children,icon='lock'}:{children:ReactNode;icon?:'lock'|'chart'|'trophy'}){return <div className="dh-unavailable">{icon==='chart'?<ChartNoAxesCombined size={26}/>:icon==='trophy'?<Trophy size={26}/>:<LockKeyhole size={24}/>}<p>{children}</p></div>}
const shortDate=(date:string)=>schoolDate(new Date(date.length===10?date+'T12:00:00Z':date),true);
const monthLabel=dashboardMonth;
export function DashboardEducation({data,summary,students,journalLink}:{data:EducationWidgets;summary:DirectorSummary|null;students:StudentSummary|null;journalLink:string}){
 const [scope,setScope]=useState('');
 const lessons=summary?.lessons.items||[],selected=scope?lessons.filter(l=>l.scopeName===scope):lessons,at=data.attendance;
 const minute=summary?Number(summary.time.slice(0,2))*60+Number(summary.time.slice(3)):null;
 const distribution=students?.occupancy||[],distributed=distribution.reduce((n,c)=>n+c.students,0);
 return <div className="dh-grid dh-education-grid">
  <Card title="Bugungi davomat" meta={at.filter(c=>c.known>0&&c.unknown===0).length+' ta sinfda belgilangan'}>
   <div className="dh-list">{at.slice(0,4).map(c=><div className="dh-list-row" key={c.id}><strong>{c.code}</strong><span className="dh-secondary">{c.known+c.unknown?`${c.present} / ${c.known+c.unknown}`:'—'}</span><Badge tone={c.unknown?'danger':c.known?'good':'neutral'}>{c.unknown?'Belgilanmagan':c.known?'Belgilandi':'Yozuv yo‘q'}</Badge></div>)}</div>
   {!at.length&&<Empty>Faol sinflar hali kiritilmagan.</Empty>}<p className="dh-caption">Ochilgan va boshlangan darslar bo‘yicha. Sonlar dars-o‘quvchi yozuvlaridir.</p><More href="/dashboard/attendance">Barcha sinflar</More>
  </Card>
  <Card title="Bugungi dars jadvali" meta={<select className="dh-scope-select" aria-label="Bugungi darslar uchun sinf yoki guruh" value={scope} onChange={e=>setScope(e.target.value)}><option value="">Barcha</option>{[...new Set(lessons.map(l=>l.scopeName))].map(s=><option key={s} value={s}>{s}</option>)}</select>}>
   <div className="dh-list">{selected.slice(0,4).map(l=><div className="dh-list-row dh-lesson-row" key={l.seriesId}><time>{minuteText(l.startMinute)}</time><div><strong>{l.subjectName} · {l.scopeName}</strong><small>{l.teacherName}</small></div>{minute!==null&&minute>=l.startMinute&&minute<l.endMinute?<Badge tone="good">Hozir</Badge>:<span className="dh-secondary">{l.roomName}</span>}</div>)}</div>
   {!selected.length&&<Empty>{summary?'Bugunga dars topilmadi.':'Jadval yuklanmoqda…'}</Empty>}{summary&&summary.lessons.total>50&&<p className="dh-caption">Dastlabki 50 ta darsdan ko‘rsatilmoqda. To‘liq ro‘yxat jadvalda.</p>}<More href="/dashboard/schedule">To‘liq jadval</More>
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
   {!data.classes.length&&<Empty>Joriy chorak uchun hisoblanadigan baholar yo‘q.</Empty>}<p className="dh-caption">Joriy chorakdagi o‘quvchi–fan o‘rtachalari. Baholash siyosati va qayta topshirish qoidalari hisobga olinadi.</p><More href="/dashboard/reports/grades">O‘zlashtirish hisoboti</More>
  </Card>
  <Card title="O‘quvchilar taqsimoti" meta={distributed+' ta biriktiruv'}>
   <div className="dh-distribution" aria-label="Sinf bosqichlari bo‘yicha taqsimot">{distribution.filter(c=>c.students>0).map((c,i)=><span className={'segment-'+i} key={c.label} style={{width:distributed?c.students/distributed*100+'%':'0%'}} title={c.label+': '+c.students}/>)}</div>
   <div className="dh-list">{distribution.map((c,i)=><div className="dh-list-row" key={c.label}><span className={'dh-dot segment-'+i}/><strong>{c.label}</strong><b>{c.students}</b></div>)}</div>
   {!distribution.length&&<Empty>Sinf biriktiruvlari hali mavjud emas.</Empty>}<p className="dh-caption">{summary?.setup.classes.length||0} ta sinf · {data.groupCounts.internal} ta sinf guruhi · {data.groupCounts.level} ta daraja guruhi</p><More href="/dashboard/reports/students">Taqsimot hisoboti</More>
  </Card>
  <Card title="Sinflar jarima ballari" meta="shu oy">
   <div className="dh-list">{data.penalties.map(c=><div className="dh-list-row dh-score-row" key={c.code}><strong>{c.code}</strong><Progress value={c.points} max={Math.max(1,...data.penalties.map(p=>p.points))} danger label={c.code+' jarima ballari'}/><b>{c.points}</b></div>)}</div>{!data.penalties.length&&<Empty>Bu oy jarima ballari qayd etilmagan.</Empty>}<More href="/dashboard/points/penalties">Jarima ballari</More>
  </Card>
  <Card title="Maktabning top-20 o‘quvchisi" meta={<Trophy size={18}/>} className="dh-wide-two"><Unavailable icon="trophy">Reyting uchun hisoblash davri, minimal baholar soni va teng ball qoidalarini kelishamiz. Shundan keyin parallel sinflardan top-5 va maktab top-20 ro‘yxati shu yerda chiqadi.</Unavailable><More href="/dashboard/journal">Elektron jurnal</More></Card>
 </div>;
}
export function DashboardHr({data}:{data:HrWidgets}){
 const ranking=(rows:HrWidgets['highest'],danger=false)=><div className="dh-list dh-kpi-list">{rows.map((p,i)=><div className="dh-list-row dh-score-row" key={i}><div><strong>{p.name}</strong>{p.status==='DRAFT'&&<small>Joriy hisob · tasdiqlanmagan</small>}</div><Progress value={p.score} danger={danger} label={p.name+' KPI bali'}/><b>{dashboardScore(p.score)}</b></div>)}</div>;
 return <div className="dh-grid dh-two-columns">
  <Card title="Ustozlar KPI reytingi" meta={'100 ballik · '+monthLabel(data.month)}>
   <h3 className="dh-subheading">Eng yuqori 5 ta</h3>{ranking(data.highest)}{!data.highest.length&&<Empty>{data.limited?'Qamrov katta. Batafsil KPI bo‘limidan foydalaning.':'Shu oy uchun to‘liq hisoblangan KPI natijalari yo‘q.'}</Empty>}
   <h3 className="dh-subheading">Eng past 5 ta</h3>{ranking(data.lowest,true)}{!data.lowest.length&&<Empty>Natijalar hisoblangach reyting ko‘rinadi.</Empty>}<More href="/dashboard/kpi/results">Barcha KPI natijalari</More>
  </Card>
  <Card title="Jarima va rag‘bat ballari" meta="shu oy"><h3 className="dh-subheading">Eng ko‘p rag‘bat olganlar</h3><Unavailable>Xodimlarning rag‘bat hisobi hali yuritilmaydi.</Unavailable><h3 className="dh-subheading">Eng ko‘p jarima olganlar</h3><Unavailable>Xodimlarning jarima mezonlari va tasdiqlash tartibi belgilanadi. O‘quvchilar ballari bu hisobga qo‘shilmaydi.</Unavailable></Card>
  <Card title="Kechikish va dars qoldirish holatlari" meta="shu hafta" className="dh-full-width"><div className="dh-mini-metrics">{['Kechikishlar','Dars qoldirish','Almashtirish talab qilgan darslar'].map(label=><div key={label}><strong>—</strong><span>{label}</span></div>)}</div><Unavailable>Xodimlar davomati va dars almashtirish hisobi hali yaratilmagan. Shu sabab bu yerda nol yoki taxminiy raqam ko‘rsatilmaydi.</Unavailable><More href="/dashboard/staff">Xodimlar ro‘yxati</More></Card>
 </div>;
}
export function DashboardFinance({data,months,setMonths}:{data:FinanceWidgets;months:number;setMonths:(n:number)=>void}){
 const chart=data.trend.map(x=>({...x,month:monthLabel(x.month).split(' ')[0],netAmount:Number(x.net)}));
 const positive=chart.some(c=>c.netAmount!==0);
 return <div className="dh-grid dh-finance-grid">
  <Card title="Oylik tushum va xarajat" meta={<select aria-label="Moliyaviy grafik davri" className="dh-scope-select" value={months} onChange={e=>setMonths(Number(e.target.value))}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>Oxirgi {n} oy</option>)}</select>} className="dh-finance-trend">
   {positive?<div className="dh-money-chart"><ResponsiveContainer width="100%" height={240}><BarChart data={chart} margin={{top:15,right:4,left:2,bottom:0}}><CartesianGrid vertical={false} stroke="#e7edf5"/><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{fontSize:12,fill:'#6b7d9b'}}/><YAxis hide/><Tooltip formatter={value=>formatMoney(String(value??0))+' so‘m'}/><Bar name="Sof tushum" dataKey="netAmount" fill="#324e91" radius={[7,7,0,0]} maxBarSize={42} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>:<Empty>Tanlangan davrda pul harakati yo‘q.</Empty>}
   <div className="dh-chart-legend"><span className="dh-dot segment-0"/>Sof tushum · so‘m</div><p className="dh-caption">To‘lovlar − qaytarish va bekor qilish. Xarajatlar hisobi hali yaratilmagan; bu foyda yoki kassa qoldig‘i emas.</p>
  </Card>
  <Card title="Bugungi to‘lovlar" meta={data.today.count+' ta to‘lov'}><strong className="dh-big-number">{compactMoney(data.today.receipts)}</strong><p className="dh-caption">so‘m · tasdiqlangan to‘lovlar</p><div className="dh-list">{data.methods.map(m=><div className="dh-list-row" key={m.method}><strong>{financeNames[m.method]||'Boshqa'}</strong><b>{compactMoney(m.amount)}</b></div>)}</div><p className="dh-caption">Bugungi sof tushum: {formatMoney(data.today.net)} so‘m. Kassalar qoldig‘i alohida hisob talab qiladi.</p><More href="/dashboard/finance/payments">Barcha to‘lovlar</More></Card>
  <Card title="Qarzdorlar" meta={<Badge tone="danger">muddati o‘tgan · top 5</Badge>}><div className="dh-list">{data.debtors.map(p=><div className="dh-list-row" key={p.studentNo}><div><strong>{p.name}</strong><small>{p.studentNo}</small></div><b>{compactMoney(p.debt)}</b><Badge tone={p.days>10?'danger':'amber'}>{p.days} kun</Badge></div>)}</div>{!data.debtors.length&&<Empty>Muddati o‘tgan qarz topilmadi.</Empty>}<More href="/dashboard/finance/accounts?state=OVERDUE">Barcha qarzdorlar</More></Card>
  <Card title="Ish haqi holati" meta="shu oy"><strong className="dh-big-number">—</strong><div className="dh-placeholder-line"/><div className="dh-list"><div className="dh-list-row"><span>To‘langan</span><b>—</b></div><div className="dh-list-row"><span>To‘lanishi kerak</span><b>—</b></div></div><Unavailable>Ish haqi hisobi mavjud qulfli «Xarajatlar va Ish haqi» bo‘limida tayyorlanadi.</Unavailable></Card>
  <Card title="Xarajatlar" meta="shu oy"><Unavailable icon="chart">Xarajatlar hisobi hali yuritilmaydi. Ish haqi, ijara, kommunal va boshqa xarajatlar kiritilgach, ularning taqsimoti shu yerda ko‘rinadi.</Unavailable></Card>
  <Card title="Chegirmalar va tasdiqlash" meta={<Badge tone={data.approvals?'danger':'neutral'}>{data.approvals} ta kutilmoqda</Badge>}><div className="dh-list">{data.discounts.map(d=><div className="dh-list-row" key={d.kind}><strong>{d.kind==='PERCENT'?'Foizli chegirmalar':'Aniq summali chegirmalar'}</strong><b>{d.count} ta</b></div>)}</div>{!data.discounts.length&&<Empty>Shu oyga faol chegirmalar yo‘q.</Empty>}<p className="dh-caption">Chegirma turlari shartnomada saqlangan ma’lumotlar asosida. Tasdiqlar faqat chegirmalar bilan cheklanmaydi.</p><More href="/dashboard/finance/approvals">Tasdiqlashlarni ko‘rish</More></Card>
 </div>;
}
export function DashboardSystem({data,summary,events}:{data:SystemWidgets;summary:DirectorSummary|null;events:Audit[]}){
 const year=summary?.setup.year,term=summary?.setup.term,today=summary?.date;
 const elapsed=year&&today?Math.max(0,Math.min(100,(new Date(today).getTime()-new Date(year.startDate).getTime())/Math.max(1,new Date(year.endDate).getTime()-new Date(year.startDate).getTime())*100)):null;
 return <div className="dh-grid dh-system-grid">
  <Card title="E’lonlar va xabarlar" meta={<Badge tone={data.unread?'danger':'neutral'}>{data.unread} ta o‘qilmagan</Badge>}><div className="dh-list">{data.announcements.map(a=><Link className="dh-list-row dh-notice-row" href={a.kind==='ANNOUNCEMENT'?'/dashboard/announcements':'/dashboard/messages'} prefetch={false} key={a.id}><div><strong>{a.title}</strong><small>{shortDate(a.publishAt)} · {a.read} / {a.recipients} o‘qilgan</small></div>{a.recipients>0?<><Progress value={a.read} max={a.recipients} label={a.title+' o‘qilishi'}/><span className="dh-secondary">{Math.round(a.read/a.recipients*100)}%</span></>:<span className="dh-secondary">—</span>}</Link>)}</div>{!data.announcements.length&&<Empty>Faol e’lon yoki xabar yo‘q.</Empty>}<More href="/dashboard/announcements">Barcha e’lonlar</More><p className="dh-caption">O‘qilmaganlar — sizning kiruvchi xabarlaringiz.</p></Card>
  <Card title="O‘quv yili va chorak" meta={year?.name||'Belgilanmagan'}><div className="dh-terms">{data.terms.map(t=><div key={t.id} className={t.id===term?.id?'current':''}><div className="dh-term-track"><span style={{width:t.id===term?.id&&today?Math.max(0,Math.min(100,(new Date(today).getTime()-new Date(t.startDate).getTime())/Math.max(1,new Date(t.endDate).getTime()-new Date(t.startDate).getTime())*100))+'%':t.endDate.slice(0,10)<(today||'')?'100%':'0%'}}/></div><span>{t.name}</span></div>)}</div>{!data.terms.length&&<Empty>Choraklar hali kiritilmagan.</Empty>}<strong className="dh-big-number">{term&&today?remainingDays(term.endDate,today)+' kun':'—'}</strong><p className="dh-caption">{term?'Joriy chorak tugashigacha qoldi':'Bugungi sanada ochiq chorak yo‘q'}{elapsed!==null?' · yilning '+Math.round(elapsed)+'% qismi o‘tdi':''}</p><More href="/dashboard/academic?section=terms">Yil va choraklar</More></Card>
  <Card title="Audit log: oxirgi muhim o‘zgarishlar" meta={<Badge><ShieldCheck size={12}/>Faqat direktor</Badge>}><div className="dh-list">{events.map(e=><Link href="/dashboard/audit" prefetch={false} className="dh-audit-row" key={e.id}><time>{new Intl.DateTimeFormat('uz-UZ',{timeZone:'Asia/Tashkent',hour:'2-digit',minute:'2-digit'}).format(new Date(e.createdAt))}</time><div><strong>{e.actorName} · {actionNames[e.action]||e.action}</strong><small title={changeSummary(e)}>{changeSummary(e)}</small></div><Badge tone={e.action.startsWith('FINANCE')?'amber':e.action.includes('MARK')?'danger':'neutral'}>{e.action.startsWith('FINANCE')?'Moliya':e.action.includes('JOURNAL')?'Jurnal':e.action.includes('POINT')?'Ball':'Tizim'}</Badge></Link>)}</div>{!events.length&&<Empty>O‘zgarishlar hali qayd etilmagan.</Empty>}<More href="/dashboard/audit">To‘liq jurnal</More></Card>
  <Card title="Faol sessiyalar" meta={data.sessionTotal+' ta faol'}><div className="dh-list">{data.sessions.map((s,i)=><div className="dh-list-row dh-session-row" key={i}><div><strong>{s.name}</strong><small>{roleNames[s.role]||s.role} · {auditDate(s.lastSeenAt)}</small></div>{s.current?<Badge tone="good">Joriy</Badge>:<span className="dh-secondary">Faol</span>}</div>)}</div>{!data.sessions.length&&<Empty>Faol sessiya yo‘q.</Empty>}<p className="dh-caption">Oxirgi 30 daqiqada faol kirishlar. Qurilma/IP yig‘ilmaydi; shubhali kirishlarni avtomatik aniqlash hali ulanmagan.</p><More href="/dashboard/users/sessions">Barcha sessiyalar</More></Card>
 </div>;
}
