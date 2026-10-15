'use client';
import { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, FileSpreadsheet, Download, LockKeyhole, Plus, RefreshCw, ShieldCheck, Calculator, CheckCircle2, Clock3, ArrowUpRight } from 'lucide-react';
import { api } from '@/lib/api';
import { civilDate } from '@/lib/academic';
import { today } from '@/lib/students';
import { minuteText, modes } from '@/lib/schedule';
import { CalculatedResult, JournalCatalog, JournalColumn, JournalGrid, JournalResults, JournalReview, journalName, resultNames, attendanceNames } from '@/lib/journal';
import { Button } from './button';
import { Dialog, Pagination } from './student-controls';
import { JournalEditor } from './journal-editor';
const message = (e: unknown) => e instanceof Error ? e.message : 'Ma’lumot yuklanmadi.';
const monthNames=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
const short=(d:string)=>Number(d.slice(8,10))+' '+monthNames[Number(d.slice(5,7))-1].slice(0,3);
export function JournalManager({ attendanceOnly = false }: {
    attendanceOnly?: boolean;
}) {
    const [catalog, setCatalog] = useState<JournalCatalog | null>(null), [year, setYear] = useState(''), [term, setTerm] = useState(''), [scope, setScope] = useState(''), [subject, setSubject] = useState(''), [month, setMonth] = useState(today().slice(0, 7)), [tab, setTab] = useState('JOURNAL'), [page, setPage] = useState(1), [q, setQ] = useState(''), [search, setSearch] = useState(''), [grid, setGrid] = useState<JournalGrid | null>(null), [results, setResults] = useState<JournalResults | null>(null), [review, setReview] = useState<JournalReview | null>(null), [selectedDay, setSelectedDay] = useState(today()), [editor, setEditor] = useState(''), [formula, setFormula] = useState<CalculatedResult | null>(null), [reasonAction, setReasonAction] = useState<{
        kind: 'CLOSE' | 'REOPEN' | 'REVOKE';
        id: string;
        version: number;
    } | null>(null), [reason, setReason] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
    useEffect(() => { const c = new AbortController(); setLoading(true); setError(''); setGrid(null); setResults(null); setReview(null); api<JournalCatalog>('/journal/catalog?' + new URLSearchParams({ ...year ? { academicYearId: year } : {}, ...term ? { termId: term } : {},...scope?{scopeId:scope}:{} }), { signal: c.signal }).then(d => { if (c.signal.aborted)
        return; setCatalog(d); if (!year && d.yearId)
        setYear(d.yearId); if (!term && d.termId)
        setTerm(d.termId); const selected = d.scopes.find(s => s.id === scope) || d.scopes[0]; setScope(selected?.id || ''); setSubject(selected?.subjectId || ''); const currentTerm = d.terms.find(t => t.id === d.termId); if (currentTerm && (month < currentTerm.startDate.slice(0, 7) || month > currentTerm.endDate.slice(0, 7)))
        setMonth(currentTerm.startDate.slice(0, 7)); }).catch(e => { if (!c.signal.aborted) {
        setCatalog(null);
        setError(message(e));
    } }).finally(() => { if (!c.signal.aborted)
        setLoading(false); }); return () => c.abort(); }, [year, term]);
    const selectedTerm = catalog?.terms.find(t => t.id === term), selectedScope = catalog?.scopes.find(s => s.id === scope);
    const start = selectedTerm ? [month + '-01', selectedTerm.startDate.slice(0, 10)].sort()[1] : month + '-01';
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
    const end = selectedTerm ? [last, selectedTerm.endDate.slice(0, 10)].sort()[0] : last;
    const query = new URLSearchParams({ termId: term, scopeId: scope, from: start, to: end, page: String(page), ...(search ? { q: search } : {}) }).toString();
    useEffect(() => { if (!catalog || !term || (!scope && tab !== 'REVIEW'))
        return; const c = new AbortController(); setLoading(true); setError(''); setGrid(null); setResults(null); setReview(null); const path = tab === 'JOURNAL' ? '/journal/grid?' + query : tab === 'RESULTS' ? '/journal/results?' + query : '/journal/review?termId=' + term; api<JournalGrid | JournalResults | JournalReview>(path, { signal: c.signal }).then(d => { if (c.signal.aborted)
        return; if (tab === 'JOURNAL') {
        const g = d as JournalGrid;
        setGrid(g);
        setSelectedDay(previous => g.columns.some(x => x.date === previous) ? previous : g.columns.find(x => x.date >= today())?.date || g.columns.at(-1)?.date || today());
    }
    else if (tab === 'RESULTS')
        setResults(d as JournalResults);
    else
        setReview(d as JournalReview); }).catch(e => { if (!c.signal.aborted)
        setError(message(e)); }).finally(() => { if (!c.signal.aborted)
        setLoading(false); }); return () => c.abort(); }, [catalog, term, scope, tab, month, page, search, revision]);
    useEffect(() => { const p = new URLSearchParams(window.location.search), id = p.get('lesson'), source = p.get('source'), date = p.get('date'); if (p.get('year'))
        setYear(p.get('year')!); if (p.get('term'))
        setTerm(p.get('term')!); if (p.get('scope'))
        setScope(p.get('scope')!); if (date && /^20\d{2}-\d{2}-\d{2}$/.test(date)) {
        setMonth(date.slice(0, 7));
        setSelectedDay(date);
    } if (id && /^[0-9a-f-]{36}$/i.test(id))
        setEditor(id);
    else if (source && /^[0-9a-f-]{36}$/i.test(source) && date && date <= today())
        api<{
            id: string;
        }>('/journal/lessons/open', { method: 'POST', body: JSON.stringify({ sourceId: source, date }) }).then(x => setEditor(x.id)).catch(e => setError(message(e))); }, []);
    async function open(column: JournalColumn) { setBusy(true); setError(''); try {
        const id = column.id || (await api<{
            id: string;
        }>('/journal/lessons/open', { method: 'POST', body: JSON.stringify({ sourceId: column.sourceId, date: column.date }) })).id;
        setEditor(id);
    }
    catch (e) {
        setError(message(e));
    }
    finally {
        setBusy(false);
    } }
    async function exportPage() { setBusy(true); setError(''); try {
        const csrf = await api<{
            token: string;
        }>('/auth/csrf');
        const response = await fetch('/api/journal/export', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.token }, body: JSON.stringify({ termId: term, scopeId: scope, from: start, to: end, page, ...(search ? { q: search } : {}) }) });
        if (!response.ok) {
            const e = await response.json().catch(() => ({}));
            throw Error(e.message || 'Eksport bajarilmadi.');
        }
        const url = URL.createObjectURL(await response.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = 'elektron-jurnal.xlsx';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice('Ko‘rinayotgan sahifa Excelga yuklandi.');
    }
    catch (e) {
        setError(message(e));
    }
    finally {
        setBusy(false);
    } }
    async function act() { if (!reasonAction)
        return; setBusy(true); setError(''); try {
        await api(reasonAction.kind === 'REVOKE' ? '/journal/grants/' + reasonAction.id + '/revoke' : '/journal/terms/' + reasonAction.id, { method: 'POST', body: JSON.stringify(reasonAction.kind === 'REVOKE' ? { reason } : { reason, action: reasonAction.kind, version: reasonAction.version }) });
        setReasonAction(null);
        setReason('');
        setNotice('Amal bajarildi va o‘zgarishlar jurnaliga yozildi.');
        setRevision(x => x + 1);
    }
    catch (e) {
        setError(message(e));
    }
    finally {
        setBusy(false);
    } }
    function cells(studentId: string, column: JournalColumn) { return grid?.marks.filter(m => m.studentId === studentId && m.lessonId === column.id) || []; }
    const days = [...new Set(grid?.columns.map(x => x.date) || [])];
    const months: string[] = [];
    if (selectedTerm) {
        let d = selectedTerm.startDate.slice(0, 7);
        while (d <= selectedTerm.endDate.slice(0, 7) && months.length < 24) {
            months.push(d);
            const dt = new Date(d + '-01T00:00:00Z');
            dt.setUTCMonth(dt.getUTCMonth() + 1);
            d = dt.toISOString().slice(0, 7);
        }
    }
    const tabs = attendanceOnly ? [['JOURNAL', 'Dars davomati']] : [['JOURNAL', 'Jurnal'], ['RESULTS', 'Chorak va yil'], ...(!catalog?.access.staffId ? [['REVIEW', 'To‘ldirish nazorati']] : [])];
    return <div className="journal-manager">
  {error && <p className="alert error" role="alert">{error}<button type="button" className="text-button" onClick={() => setRevision(x => x + 1)}>Qayta urinish</button></p>}{notice && <p className="alert success" role="status">{notice}</p>}
  <div className="journal-tabs" aria-label="Jurnal bo‘limlari">{tabs.map(([key, label]) => <button type="button" key={key} aria-pressed={tab === key} className={tab === key ? 'selected' : ''} onClick={() => { setTab(key); setPage(1); }}>{label}</button>)}</div>
  <section className="card journal-toolbar"><div className="journal-filters">
   <label>O‘quv yili<select value={year} onChange={e => { setYear(e.target.value); setTerm(''); setScope(''); setPage(1); }} disabled={busy}>{!catalog?.years.length && <option value="">Yil mavjud emas</option>}{catalog?.years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
   <label>Davr<select value={term} onChange={e => { setTerm(e.target.value); setScope(''); setPage(1); }} disabled={busy}>{!catalog?.terms.length && <option value="">Chorak mavjud emas</option>}{catalog?.terms.map(t => <option key={t.id} value={t.id}>{t.name}{t.status === 'CLOSED' ? ' · yopiq' : ''}</option>)}</select></label>
   <label>Fan<select value={subject} onChange={e => { setSubject(e.target.value); setScope(catalog?.scopes.find(s => s.subjectId === e.target.value)?.id || ''); setPage(1); }} disabled={busy}>{!catalog?.scopes.length && <option value="">Jadvalda fan yo‘q</option>}{[...new Map(catalog?.scopes.map(s => [s.subjectId, s.subjectName]) || []).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
   <label>Sinf / guruh<select value={scope} onChange={e => { setScope(e.target.value); setPage(1); }} disabled={busy}>{!catalog?.scopes.length && <option value="">Jadval mavjud emas</option>}{catalog?.scopes.filter(s => s.subjectId === subject).map(s => <option key={s.id} value={s.id}>{s.name} · {modes[s.mode as keyof typeof modes]}</option>)}</select></label>
   <label>Ko‘rsatiladigan oy<select value={month} onChange={e => { setMonth(e.target.value); setPage(1); }} disabled={busy || tab !== 'JOURNAL'}>{months.map(m => <option key={m} value={m}>{monthNames[Number(m.slice(5,7))-1]+' '+m.slice(0,4)}</option>)}</select></label>
  </div><div className="journal-toolbar-foot"><span><ShieldCheck size={15}/>Faqat ruxsat berilgan sinflar va guruhlar</span><span><Clock3 size={14}/>Toshkent vaqti · 20:00 chegarasi</span></div></section>
  {!loading && !catalog?.scopes.length && <section className="card journal-empty"><BookOpen size={32}/><h2>Jurnal uchun darslar hali yo‘q</h2><p className="muted">Avval fan rejasi, o‘qituvchi va choraklik dars jadvalini tayyorlang.</p></section>}
  {loading && <p role="status" className="journal-loading">Jurnal ma’lumotlari yuklanmoqda…</p>}
  {tab === 'JOURNAL' && grid && <section className="card journal-board"><div className="card-heading"><div><h2>{selectedScope?.name} · {selectedScope?.subjectName}</h2><p className="muted">{selectedScope ? modes[selectedScope.mode as keyof typeof modes] : ''} · {grid.total} ta o‘quvchi</p></div><div className="journal-actions"><Button secondary disabled={busy} onClick={() => setRevision(x => x + 1)} aria-label="Jurnalni yangilash"><RefreshCw size={16}/></Button>{!attendanceOnly && <Button secondary disabled={busy || !grid.students.length} onClick={exportPage} aria-label="Shu sahifani Excelga eksport qilish" title="Shu sahifani Excelga eksport qilish"><FileSpreadsheet size={17}/><Download size={15}/></Button>}<Button disabled={busy || !grid.columns.some(c => c.date <= today() && !c.cancelled)} onClick={() => { const c = grid.columns.find(c => c.date === selectedDay && c.date <= today() && !c.cancelled) || [...grid.columns].reverse().find(c => c.date <= today() && !c.cancelled); if (c)
            open(c); }}><Plus size={16}/>{attendanceOnly ? 'Davomat' : 'Baholash'}</Button></div></div>
   <form className="journal-search" onSubmit={e => { e.preventDefault(); setSearch(q); setPage(1); }}><label>O‘quvchini qidirish<input value={q} onChange={e => setQ(e.target.value)} maxLength={80} placeholder="Ism, familiya yoki ichki raqam"/></label><Button secondary>Qidirish</Button></form>
   <div className="journal-desktop table-scroll" tabIndex={0} aria-label="Sanalar bo‘yicha jurnal"><table className="journal-table"><thead><tr><th>O‘quvchi</th>{grid.columns.map(c => <th key={c.key} className={c.date === today() ? 'today' : ''}><button type="button" disabled={busy || c.date > today() || c.cancelled} onClick={() => open(c)} title={c.topic || 'Darsni ochish'}><strong>{short(c.date)}</strong><span>{c.ordinal}-dars · {minuteText(c.startMinute)}</span>{c.date < today() ? <LockKeyhole size={12}/> : <BookOpen size={12}/>}</button></th>)}{!attendanceOnly && <th>Joriy o‘rtacha<small>Chorak bo‘yicha</small></th>}</tr></thead><tbody>{grid.students.map(p => <tr key={p.id}><td><strong>{journalName(p)}</strong><small>{p.studentNo}</small></td>{grid.columns.map(c => { const marks = cells(p.id, c), eligible = p.eligibleKeys?.includes(c.key); return <td key={c.key}>{!eligible || c.cancelled ? <span className="muted">—</span> : <button type="button" className={'journal-cell ' + (c.date === today() ? 'current' : '')} disabled={busy || c.date > today()} onClick={() => open(c)} aria-label={journalName(p) + ', ' + civilDate(c.date) + ', ' + c.ordinal + '-dars'}>{attendanceOnly ? <span className="journal-attendance-label">{attendanceNames[grid.attendance?.find(x => x.lessonId === c.id && x.studentId === p.id)?.attendance || 'UNKNOWN']}</span> : marks.length ? marks.map(m => <span className={'journal-score ' + (m.status === 'VOIDED' ? 'voided' : '') + (grid.assessments.find(a => a.id === m.assessmentId)?.kind === 'CONTROL' ? ' control' : '')} key={m.id} title={m.comment || m.status}>{m.status === 'SCORED' ? m.score : m.status === 'NOT_SUBMITTED' ? 'T' : m.status === 'VOIDED' ? '×' : '＋'}</span>) : <span className="journal-add">＋</span>}</button>}</td>; })}{!attendanceOnly && <td className="journal-average"><strong>{grid.averages?.find(a => a.studentId === p.id)?.average ?? '—'}</strong><small>{grid.averages?.find(a => a.studentId === p.id)?.count || 0} ta baho · oraliq</small></td>}</tr>)}</tbody></table></div>
   <div className="journal-mobile"><label className="journal-mobile-date">Dars sanasi<select value={selectedDay} onChange={e => setSelectedDay(e.target.value)}>{days.map(d => <option key={d} value={d}>{civilDate(d)}{d === today() ? ' · bugun' : ''}</option>)}</select></label>{grid.columns.filter(c => c.date === selectedDay).map(c => <div className="journal-day" key={c.key}><div className="journal-day-heading"><div><strong>{c.ordinal}-dars · {minuteText(c.startMinute)}–{minuteText(c.endMinute)}</strong><small>{c.topic || 'Dars mavzusi hali kiritilmagan'}</small><small>{c.teacherName}</small></div><Button secondary disabled={busy || c.date > today() || c.cancelled} onClick={() => open(c)} aria-label={c.ordinal + '-darsni ochish'}><ArrowUpRight size={16}/></Button></div>{grid.students.filter(p => p.eligibleKeys?.includes(c.key)).map(p => <button className="journal-mobile-student" key={p.id} disabled={busy || c.date > today() || c.cancelled} onClick={() => open(c)}><span><strong>{journalName(p)}</strong><small>{p.studentNo}</small></span><span className="journal-score">{attendanceOnly ? (attendanceNames[grid.attendance?.find(x => x.lessonId === c.id && x.studentId === p.id)?.attendance || 'UNKNOWN']) : cells(p.id, c).filter(m => m.status === 'SCORED').map(m => m.score).join(' / ') || '＋'}</span></button>)}</div>)}</div>
   {!grid.columns.length && <p className="journal-empty muted">Tanlangan oyda bu fan uchun dars belgilanmagan.</p>}
   <div className="journal-legend"><span><i />Joriy baho</span><span><i className="control"/>Nazorat ishi</span><span>＋ Baholanmagan</span><span>T Topshirmagan</span><span>× Bekor qilingan</span><span>— Dars ro‘yxatida bo‘lmagan</span></div>
   <Pagination total={grid.total} count={grid.students.length} index={page} busy={busy} previous={page > 1 ? () => setPage(page - 1) : undefined} next={grid.hasNext ? () => setPage(page + 1) : undefined}/>
  </section>}
  {tab === 'RESULTS' && results && <section className="card journal-results"><div className="card-heading"><div><h2>Chorak va yillik natijalar</h2><p className="muted">{selectedScope?.name} · {selectedScope?.subjectName} · natijani bosib hisoblashni ko‘ring</p></div><Calculator size={23}/></div><p className="journal-hint">Ochiq chorak natijasi — oraliq hisob. Yakuniy ball bevosita tahrirlanmaydi.</p><div className="table-scroll" tabIndex={0}><table className="journal-table"><thead><tr><th>O‘quvchi</th>{results.terms.map(t => <th key={t.id}>{t.name}<small>{t.status === 'CLOSED' ? 'Yopilgan' : 'Joriy hisob'}</small></th>)}<th>Yillik</th></tr></thead><tbody>{results.students.map(p => <tr key={p.id}><td><strong>{journalName(p)}</strong><small>{p.studentNo}</small></td>{p.terms.map(t => <td key={t.termId}>{t.result ? <button className="journal-result-cell" onClick={() => setFormula(t.result)}><strong>{t.result.value ?? t.result.average ?? '—'}</strong><small>{t.final ? 'Yakuniy' : resultNames[t.result.status]}</small></button> : <span className="journal-result-empty">Ma’lumot yetarli emas</span>}</td>)}<td><strong>{p.annual ?? '—'}</strong><small>{p.annualStatus === 'FINAL' ? 'Yakuniy' : 'Choraklar to‘liq emas'}</small></td></tr>)}</tbody></table></div><Pagination total={results.total} count={results.students.length} index={page} busy={busy} previous={page > 1 ? () => setPage(page - 1) : undefined} next={results.hasNext ? () => setPage(page + 1) : undefined}/></section>}
  {tab === 'REVIEW' && review && <section className="card journal-review"><div className="card-heading"><div><h2>To‘ldirish nazorati</h2><p className="muted">{review.term.name} · bahosiz katakning o‘zi kamchilik hisoblanmaydi</p></div><ShieldCheck size={23}/></div><div className="journal-review-summary"><div><span>Mavzusi yo‘q ochilgan darslar</span><strong>{review.missingTopics.length}{review.missingTopics.length === 50 ? '＋' : ''}</strong></div><div><span>Faol vaqtli ruxsatlar</span><strong>{review.grants.length}</strong></div><div><span>Chorak holati</span><strong>{review.term.status === 'CLOSED' ? 'Yopilgan' : 'Ochiq'}</strong></div></div><div className="journal-inset"><h3>Chorakni yakunlash</h3><p className="muted">Barcha tegishli o‘quvchilar uchun formula va minimal baholar tekshiriladi. Natijalar tarix uchun saqlanadi.</p><Button disabled={busy || !review.access.reopen} onClick={() => setReasonAction({ kind: review.term.status === 'CLOSED' ? 'REOPEN' : 'CLOSE', id: term, version: review.state?.version || 0 })}><CheckCircle2 size={16}/>{review.term.status === 'CLOSED' ? 'Chorakni qayta ochish' : 'Tekshirish va yakunlash'}</Button></div><h3>Yakunlashdan oldin tekshiring · {review.missingCount} ta natija</h3><div className="journal-policy-list">{review.missingGrades.map(m=><div key={m.studentId+m.subjectId}><strong>{m.studentName}</strong><small>{m.classCode} · {m.subjectName} · formula yoki yetarli baholar kerak</small></div>)}{review.missingCount>50&&<p className="muted">Dastlabki 50 ta holat ko‘rsatilmoqda. Sinf va fan jurnallarida qolganlarini tekshiring.</p>}</div><h3>Mavzusi kiritilmagan darslar</h3><div className="journal-review-list">{review.missingTopics.map(l => <button key={l.id} onClick={() => setEditor(l.id)}><span><strong>{l.scopeName} · {l.subjectName}</strong><small>{civilDate(l.date)} · {l.teacherName}</small></span><ArrowUpRight size={16}/></button>)}{!review.missingTopics.length && <p className="muted">Ochilgan darslarda mavzu bo‘yicha kamchilik yo‘q.</p>}</div><h3>Vaqtli ruxsatlar</h3>{review.grants.map(g => <div className="journal-grant-row" key={g.id}><div><strong>{new Intl.DateTimeFormat('uz-UZ', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }).format(new Date(g.expiresAt))} gacha</strong><small>{g.reason}</small></div><Button secondary disabled={busy || !review.access.reopen} onClick={() => setReasonAction({ kind: 'REVOKE', id: g.id, version: 0 })}>Bekor qilish</Button></div>)}</section>}
  {editor && <JournalEditor id={editor} attendanceOnly={attendanceOnly} onClose={() => { setEditor(''); setRevision(x => x + 1); }} onSaved={() => setRevision(x => x + 1)}/>}
  {formula && <Dialog title="Natija qanday hisoblandi?" onClose={() => setFormula(null)} className="journal-formula"><p className="journal-hint">{resultNames[formula.status]} · {formula.count} ta faol natija</p><div className="journal-formula-number">{formula.sum} ÷ {formula.count || '—'} = {formula.value ?? formula.average ?? '—'}</div>{formula.policy ? <p className="muted">Minimal baholar: {formula.policy.minimumCount}. Qayta topshirish: {formula.policy.retake === 'LAST' ? 'oxirgi urinish' : 'eng yaxshi urinish'}. Yaxlitlash: {formula.policy.rounding === 'INTEGER' ? 'butun son' : '1 kasr'}. Formula versiyasi: {formula.policyId?.slice(0, 8)}.</p> : <p className="alert error">Formula sozlanmagan. Ko‘rsatilgan o‘rtacha yakuniy baho emas.</p>}<div className="journal-source-list">{formula.sources.map(s => <div key={s.id}><span>{civilDate(s.date)} · {s.name}</span><strong>{s.score}</strong></div>)}</div><p className="muted">Bo‘sh, topshirmagan va bekor natijalar hisobga kirmaydi. Haqiqiy 0 hisobga kiradi.</p>{catalog?.access.manage && <a className="button secondary" href="/dashboard/settings/grading">Baholash siyosati <ArrowUpRight size={16}/></a>}</Dialog>}
  {reasonAction && <Dialog title={reasonAction.kind === 'CLOSE' ? 'Chorakni yakunlash' : reasonAction.kind === 'REOPEN' ? 'Chorakni qayta ochish' : 'Ruxsatni bekor qilish'} onClose={() => { if (!busy) {
        setReasonAction(null);
        setReason('');
    } }}><form aria-busy={busy} onSubmit={e => { e.preventDefault(); act(); }}><p className="muted">Amal, sabab va tegishli natijalar o‘zgarishlar jurnalida saqlanadi.</p><label>Sabab<textarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="Amal sababini tushuntiring"/></label><Button disabled={busy}>{busy ? 'Tekshirilmoqda…' : 'Tasdiqlash'}</Button>{error && <p className="error" role="alert">{error}</p>}</form></Dialog>}
 </div>;
}
