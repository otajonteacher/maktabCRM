'use client';
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Textarea as UiTextarea } from "./compact-ui";

import {ClassLevelJournal} from './class-level-journal';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, CalendarDays, ChevronLeft, ChevronRight, FileSpreadsheet, Download, LockKeyhole, Plus, RefreshCw, ShieldCheck, Calculator, CheckCircle2, Clock3, ArrowUpRight } from 'lucide-react';
import { api } from '@/lib/api';
import { civilDate } from '@/lib/academic';
import { today } from '@/lib/students';
import { minuteText, modes } from '@/lib/schedule';
import { CalculatedResult, JournalCatalog, JournalColumn, JournalGrid, JournalResults, JournalReview, journalName, resultNames, attendanceNames } from '@/lib/journal';
import { Button } from './button';
import { Dialog, Pagination } from './student-controls';
import { JournalEditor } from './journal-editor';
import { QuickGradeCell } from './quick-grade-cell';
import { QuickGrades } from '@/lib/quick-grades';
import { loadJournalGrid } from '@/lib/journal-grid';
import type { QuickMarkResult } from '@/lib/journal';
const message = (e: unknown) => e instanceof Error ? e.message : 'Ma’lumot yuklanmadi.';
const monthNames=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
const short=(d:string)=>Number(d.slice(8,10))+' '+monthNames[Number(d.slice(5,7))-1].slice(0,3);
export function LegacyJournalManager({ attendanceOnly = false }: {
    attendanceOnly?: boolean;
}) {
    const [catalog, setCatalog] = useState<JournalCatalog | null>(null), [year, setYear] = useState(''), [term, setTerm] = useState(''), [scope, setScope] = useState(''), [subject, setSubject] = useState(''), [month, setMonth] = useState(today().slice(0, 7)), [tab, setTab] = useState('JOURNAL'), [page, setPage] = useState(1), [q, setQ] = useState(''), [search, setSearch] = useState(''), [grid, setGrid] = useState<JournalGrid | null>(null), [results, setResults] = useState<JournalResults | null>(null), [review, setReview] = useState<JournalReview | null>(null), [selectedDay, setSelectedDay] = useState(today()), [editor, setEditor] = useState(''), [formula, setFormula] = useState<CalculatedResult | null>(null), [reasonAction, setReasonAction] = useState<{
        kind: 'CLOSE' | 'REOPEN' | 'REVOKE';
        id: string;
        version: number;
    } | null>(null), [reason, setReason] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
    const tableContainer = useRef<HTMLDivElement | null>(null);
    const [tableWidth, setTableWidth] = useState(0);
    useEffect(() => {
        const element = tableContainer.current;
        if (!element) return;
        const observer = new ResizeObserver(entries => setTableWidth(entries[0].contentRect.width));
        observer.observe(element);
        return () => observer.disconnect();
    }, [grid?.columns.length, attendanceOnly]);
    const fillerCount = !attendanceOnly && grid?.columns.length ? Math.max(0, Math.floor((tableWidth - 370) / 64) - grid.columns.length) : 0;
    const fillers = Array.from({ length: fillerCount }, (_, i) => i);
    const quickFocus = useRef<HTMLInputElement | null>(null);
    const [, renderQuick] = useState(0), [quickReason, setQuickReason] = useState('');
    const [quick] = useState(() => new QuickGrades(
        async body => {
            const controller = new AbortController(), deadline = setTimeout(() => controller.abort(), 15000);
            try { return await api<QuickMarkResult>('/journal/marks/quick', { method: 'POST', body: JSON.stringify(body), signal: controller.signal }); }
            finally { clearTimeout(deadline); }
        },
        () => renderQuick(x => x + 1),
        (key, result) => setGrid(previous => {
            if (!previous) return previous;
            const columnKey = key.split('|')[1];
            if (!previous.columns.some(c => c.key === columnKey)) return previous;
            return { ...previous, columns: previous.columns.map(c => c.key === columnKey ? { ...c, id: result.lessonId } : c),
                assessments: previous.assessments.some(a => a.id === result.assessment.id) ? previous.assessments : [...previous.assessments, result.assessment],
                marks: [...previous.marks.filter(m => m.id !== result.mark.id), result.mark],
                averages: result.average ? [...previous.averages.filter(a => a.studentId !== result.average!.studentId), result.average] : previous.averages };
        })
    ));
    const blocked = busy || quick.pending;
    const reasonDraft = [...quick.drafts].find(([, d]) => d.phase === 'reason');
    const reasonKey = reasonDraft?.[0];
    useEffect(() => setQuickReason(''), [reasonKey]);
    useEffect(() => { quick.activate(); return () => quick.dispose(); }, [quick]);
    useEffect(() => {
        const leave = (event: BeforeUnloadEvent) => { if (quick.pending) { event.preventDefault(); event.returnValue = ''; } };
        const click = (event: MouseEvent) => {
            const target = event.target instanceof Element ? event.target.closest('a,button') : null;
            if (quick.pending && target && !target.closest('.journal-manager')) { event.preventDefault(); event.stopImmediatePropagation(); setNotice('Avval kiritilgan baholarni saqlang yoki katakdagi o‘zgarishni qaytaring.'); }
        };
        // The Navigation API also covers browser Back/Forward when supported.
        const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
        const navigate = (event: Event) => { if (quick.pending && event.cancelable) { event.preventDefault(); setNotice('Avval kiritilgan baholarni saqlang yoki o‘zgarishni qaytaring.'); } };
        window.addEventListener('beforeunload', leave); document.addEventListener('click', click, true); navigation?.addEventListener('navigate', navigate);
        return () => { window.removeEventListener('beforeunload', leave); document.removeEventListener('click', click, true); navigation?.removeEventListener('navigate', navigate); };
    }, [quick]);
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
        return; quick.clear(); const c = new AbortController(); setLoading(true); setError(''); setGrid(null); setResults(null); setReview(null); const path = tab === 'JOURNAL' ? '/journal/grid?' + query : tab === 'RESULTS' ? '/journal/results?' + query : '/journal/review?' + new URLSearchParams({ termId: term, ...(scope ? { scopeId: scope, subjectId: subject } : {}) }); (tab === 'JOURNAL' && !attendanceOnly ? loadJournalGrid(p => { const params = new URLSearchParams(query); params.set('page', String(p)); return api<JournalGrid>('/journal/grid?' + params, { signal: c.signal }); }, c.signal) : api<JournalGrid | JournalResults | JournalReview>(path, { signal: c.signal })).then(d => { if (c.signal.aborted)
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
    async function open(column: JournalColumn) { if (quick.pending) return; setBusy(true); setError(''); try {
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
    async function exportPage() { if (quick.pending) return; setBusy(true); setError(''); try {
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
        setNotice(grid && grid.total > 50 ? 'Dastlabki 50 ta o‘quvchi Excelga yuklandi.' : 'Jurnal Excelga yuklandi.');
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
    return <div className="journal-manager">{term&&<ClassLevelJournal termId={term}/>}
  {error && <p className="alert error" role="alert">{error}<UiButton type="button" className="text-button" disabled={blocked} onClick={() => { if (!quick.pending) setRevision(x => x + 1); }}>Qayta urinish</UiButton></p>}{notice && <p className="alert success" role="status">{notice}</p>}
  <div className="journal-tabs" aria-label="Jurnal bo‘limlari">{tabs.map(([key, label]) => <UiButton type="button" key={key} disabled={blocked} aria-pressed={tab === key} className={tab === key ? 'selected' : ''} onClick={() => { setTab(key); setPage(1); }}>{label}</UiButton>)}</div>
  <UiCard as="section" data-ui="filters" className="card journal-toolbar"><div data-ui="filters" className="journal-filters">
   <label>O‘quv yili<UiSelect value={year} onChange={e => { setYear(e.target.value); setTerm(''); setScope(''); setPage(1); }} disabled={blocked}>{!catalog?.years.length && <option value="">Yil mavjud emas</option>}{catalog?.years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</UiSelect></label>
   <label>Davr<UiSelect value={term} onChange={e => { setTerm(e.target.value); setScope(''); setPage(1); }} disabled={blocked}>{!catalog?.terms.length && <option value="">Chorak mavjud emas</option>}{catalog?.terms.map(t => <option key={t.id} value={t.id}>{t.name}{t.status === 'CLOSED' ? ' · yopiq' : ''}</option>)}</UiSelect></label>
   <label>Fan<UiSelect value={subject} onChange={e => { setSubject(e.target.value); setScope(catalog?.scopes.find(s => s.subjectId === e.target.value)?.id || ''); setPage(1); }} disabled={blocked}>{!catalog?.scopes.length && <option value="">Jadvalda fan yo‘q</option>}{[...new Map(catalog?.scopes.map(s => [s.subjectId, s.subjectName]) || []).entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</UiSelect></label>
   <label>Sinf / guruh<UiSelect value={scope} onChange={e => { setScope(e.target.value); setPage(1); }} disabled={blocked}>{!catalog?.scopes.length && <option value="">Jadval mavjud emas</option>}{catalog?.scopes.filter(s => s.subjectId === subject).map(s => <option key={s.id} value={s.id}>{s.name} · {modes[s.mode as keyof typeof modes]}</option>)}</UiSelect></label>
   <label>Ko‘rsatiladigan oy<UiSelect value={month} onChange={e => { setMonth(e.target.value); setPage(1); }} disabled={blocked || tab !== 'JOURNAL'}>{months.map(m => <option key={m} value={m}>{monthNames[Number(m.slice(5,7))-1]+' '+m.slice(0,4)}</option>)}</UiSelect></label>
  </div><div data-ui="filters" className="journal-toolbar-foot"><span><ShieldCheck size={15}/>Faqat ruxsat berilgan sinflar va guruhlar</span><span><Clock3 size={14}/>Toshkent vaqti · bahoni tuzatish: 3 kun</span></div></UiCard>
  {!loading && !catalog?.scopes.length && <UiCard as="section" className="card journal-empty"><BookOpen size={32}/><h2>Jurnal uchun darslar hali yo‘q</h2><p className="muted">Avval fan rejasi, o‘qituvchi va choraklik dars jadvalini tayyorlang.</p></UiCard>}
  {loading && <p role="status" className="journal-loading">Jurnal ma’lumotlari yuklanmoqda…</p>}
  {tab === 'JOURNAL' && grid && <section className={'card journal-board' + (!attendanceOnly ? ' journal-board-inline' : '')}><UiPageHeader level="card" as="div" className="card-heading"><div><h2>{selectedScope?.name} · {selectedScope?.subjectName}</h2><p className="muted">{selectedScope ? modes[selectedScope.mode as keyof typeof modes] : ''} · {grid.total} ta o‘quvchi</p></div><div className="journal-actions"><Button secondary disabled={blocked} onClick={() => setRevision(x => x + 1)} aria-label="Jurnalni yangilash"><RefreshCw size={16}/></Button>{!attendanceOnly && <Button secondary disabled={blocked || !grid.students.length} onClick={exportPage} aria-label={grid.total > 50 ? "Dastlabki 50 ta o‘quvchini Excelga eksport qilish" : "Jurnalni Excelga eksport qilish"} title={grid.total > 50 ? "Dastlabki 50 ta o‘quvchini Excelga eksport qilish" : "Jurnalni Excelga eksport qilish"}><FileSpreadsheet size={17}/><Download size={15}/>{grid.total > 50 && <span>Excel · dastlabki 50</span>}</Button>}<Button disabled={blocked || !grid.columns.some(c => c.date <= today() && !c.cancelled)} onClick={() => { const c = grid.columns.find(c => c.date === selectedDay && c.date <= today() && !c.cancelled) || [...grid.columns].reverse().find(c => c.date <= today() && !c.cancelled); if (c)
            open(c); }}><Plus size={16}/>{attendanceOnly ? 'Davomat' : 'Baholash'}</Button></div></UiPageHeader>
   <form className="journal-search" onSubmit={e => { e.preventDefault(); if (blocked) return; setSearch(q); setPage(1); }}><label>O‘quvchini qidirish<UiInput disabled={blocked} value={q} onChange={e => setQ(e.target.value)} maxLength={80} placeholder="Ism, familiya yoki ichki raqam"/></label><Button secondary disabled={blocked}>Qidirish</Button></form>
   {!attendanceOnly && <p className="journal-inline-hint">Katakka 0–100 ball kiriting · avtomatik saqlanadi · Enter: keyingi o‘quvchi · Tab: keyingi dars. Mavzu, nazorat ishi va izohlar — dars tafsilotlarida.</p>}
   {quick.pending && <p className="journal-draft-notice" role="status">Saqlanmagan baholar bor. Saqlash tugamaguncha filtrlar va sahifadan o‘tish vaqtincha to‘xtatiladi.</p>}
   {[...quick.drafts].filter(([, d]) => d.phase === 'error').map(([key, d]) => <div className="journal-inline-error" role="alert" key={key}><span><strong>{journalName(grid.students.find(p => p.id === d.seed.studentId)!)} · {short(d.seed.date)}</strong><small>{d.error}</small></span><UiButton type="button" className="text-button" onClick={() => void quick.flush(key, true)}>Qayta urinish</UiButton><UiButton type="button" className="text-button" onClick={() => quick.reset(key)}>O‘zgarishni qaytarish</UiButton></div>)}
   <div data-ui="table-scroll" ref={tableContainer} className="journal-desktop table-scroll" tabIndex={0} aria-label="Sanalar bo‘yicha jurnal"><UiTable kind="journal" scroll={false} className={'journal-table' + (!attendanceOnly ? ' journal-entry-table' : '')} style={!attendanceOnly ? { minWidth: 370 + (grid.columns.length + fillerCount) * 64 } : undefined}><thead><UiTableRow><UiTableHeadCell>O‘quvchi</UiTableHeadCell>{grid.columns.map(c => <UiTableHeadCell key={c.key} className={c.date === today() ? 'today journal-date-heading' : 'journal-date-heading'}><UiButton type="button" disabled={blocked || c.date > today() || c.cancelled} onClick={() => open(c)} title={c.topic || 'Darsni ochish'}><strong>{short(c.date)}</strong>{c.substitution&&<small className="status-pill">Zamena</small>}<span>{c.ordinal}-dars · {minuteText(c.startMinute)}</span>{c.date < today() ? <LockKeyhole size={12}/> : <BookOpen size={12}/>}</UiButton></UiTableHeadCell>)}{fillers.map(i => <UiTableHeadCell key={'blank-' + i} className="journal-blank" aria-label="Dars belgilanmagan"/>)}{!attendanceOnly && <UiTableHeadCell className="journal-average-heading">O‘rtacha ball<small>Chorak bo‘yicha</small></UiTableHeadCell>}</UiTableRow></thead><tbody>{grid.students.map(p => <UiTableRow key={p.id}><UiTableCell><strong>{journalName(p)}{p.status==='PROBATION'&&<small className="status-pill">Sinovda</small>}</strong><small>{p.studentNo}</small></UiTableCell>{grid.columns.map(c => { const eligible = p.eligibleKeys?.includes(c.key); return <UiTableCell key={c.key} className={c.date === today() ? 'journal-today-cell' : ''}>{!eligible || c.cancelled ? <span className="muted">—</span> : !attendanceOnly ? <QuickGradeCell grid={grid} pupil={p} column={c} controller={quick} details={() => open(c)} detailsDisabled={blocked || c.date > today() || c.cancelled} onNavigate={input => { quickFocus.current = input; }}/> : <UiButton type="button" className={'journal-cell ' + (c.date === today() ? 'current' : '')} disabled={blocked || c.date > today()} onClick={() => open(c)} aria-label={journalName(p) + ', ' + civilDate(c.date) + ', ' + c.ordinal + '-dars'}><span className="journal-attendance-label">{attendanceNames[grid.attendance?.find(x => x.lessonId === c.id && x.studentId === p.id)?.attendance || 'UNKNOWN']}</span></UiButton>}</UiTableCell>; })}{fillers.map(i => <UiTableCell key={'blank-' + i} className="journal-blank"/>)}{!attendanceOnly && <UiTableCell className="journal-average"><strong>{grid.averages?.find(a => a.studentId === p.id)?.average ?? '—'}</strong><small>{grid.averages?.find(a => a.studentId === p.id)?.count || 0} ta baho · oraliq</small></UiTableCell>}</UiTableRow>)}</tbody></UiTable></div>
   <div className="journal-mobile"><label className="journal-mobile-date">Dars sanasi<UiSelect disabled={blocked} value={selectedDay} onChange={e => setSelectedDay(e.target.value)}>{days.map(d => <option key={d} value={d}>{civilDate(d)}{d === today() ? ' · bugun' : ''}</option>)}</UiSelect></label>{grid.columns.filter(c => c.date === selectedDay).map(c => <div className="journal-day" key={c.key}><div className="journal-day-heading"><div><strong>{c.ordinal}-dars · {minuteText(c.startMinute)}–{minuteText(c.endMinute)}</strong><small>{c.topic || 'Dars mavzusi hali kiritilmagan'}</small><small>{c.teacherName}</small></div><Button secondary disabled={blocked || c.date > today() || c.cancelled} onClick={() => open(c)} aria-label={c.ordinal + '-darsni ochish'}><ArrowUpRight size={16}/></Button></div>{grid.students.filter(p => p.eligibleKeys?.includes(c.key)).map(p => <div className="journal-mobile-student" key={p.id}><span><strong>{journalName(p)}{p.status==='PROBATION'&&<small className="status-pill">Sinovda</small>}</strong><small>{p.studentNo}</small></span>{attendanceOnly ? <UiButton type="button" className="journal-cell" disabled={blocked || c.date > today() || c.cancelled} onClick={() => open(c)}>{attendanceNames[grid.attendance?.find(x => x.lessonId === c.id && x.studentId === p.id)?.attendance || 'UNKNOWN']}</UiButton> : <QuickGradeCell grid={grid} pupil={p} column={c} controller={quick} details={() => open(c)} detailsDisabled={blocked || c.date > today() || c.cancelled} onNavigate={input => { quickFocus.current = input; }} mobile/>}</div>)}</div>)}</div>
   {!grid.columns.length && <p className="journal-empty muted">Tanlangan oyda bu fan uchun dars belgilanmagan.</p>}
   <div className="journal-legend"><span><i />Joriy baho</span><span><i className="control"/>Nazorat ishi</span><span>＋ Baholanmagan</span><span>T Topshirmagan</span><span>× Bekor qilingan</span><span>— Dars ro‘yxatida bo‘lmagan</span></div>
   {attendanceOnly ? <Pagination total={grid.total} count={grid.students.length} index={page} busy={blocked} previous={page > 1 ? () => setPage(page - 1) : undefined} next={grid.hasNext ? () => setPage(page + 1) : undefined}/> : <p className="journal-roster-total">Jami {grid.students.length} ta o‘quvchi · barcha o‘quvchilar ko‘rsatilmoqda</p>}
  </section>}
  {tab === 'RESULTS' && results && <UiCard as="section" className="card journal-results"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>Chorak va yillik natijalar</h2><p className="muted">{selectedScope?.name} · {selectedScope?.subjectName} · natijani bosib hisoblashni ko‘ring</p></div><Calculator size={23}/></UiPageHeader><p className="journal-hint">Ochiq chorak natijasi — oraliq hisob. Yakuniy ball bevosita tahrirlanmaydi.</p><div data-ui="table-scroll" className="table-scroll" tabIndex={0}><UiTable kind="journal" scroll={false} className="journal-table"><thead><UiTableRow><UiTableHeadCell>O‘quvchi</UiTableHeadCell>{results.terms.map(t => <UiTableHeadCell key={t.id}>{t.name}<small>{t.status === 'CLOSED' ? 'Yopilgan' : 'Joriy hisob'}</small></UiTableHeadCell>)}<UiTableHeadCell>Yillik</UiTableHeadCell></UiTableRow></thead><tbody>{results.students.map(p => <UiTableRow key={p.id}><UiTableCell><strong>{journalName(p)}{p.status==='PROBATION'&&<small className="status-pill">Sinovda</small>}</strong><small>{p.studentNo}</small></UiTableCell>{p.terms.map(t => <UiTableCell key={t.termId}>{t.result ? <UiButton className="journal-result-cell" onClick={() => setFormula(t.result)}><strong>{t.result.value ?? t.result.average ?? '—'}</strong><small>{t.final ? 'Yakuniy' : resultNames[t.result.status]}</small></UiButton> : <span className="journal-result-empty">Ma’lumot yetarli emas</span>}</UiTableCell>)}<UiTableCell><strong>{p.annual ?? '—'}</strong><small>{p.annualStatus === 'FINAL' ? 'Yakuniy' : 'Choraklar to‘liq emas'}</small></UiTableCell></UiTableRow>)}</tbody></UiTable></div><Pagination total={results.total} count={results.students.length} index={page} busy={blocked} previous={page > 1 ? () => setPage(page - 1) : undefined} next={results.hasNext ? () => setPage(page + 1) : undefined}/></UiCard>}
  {tab === 'REVIEW' && review && <UiCard as="section" className="card journal-review"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>To‘ldirish nazorati</h2><p className="muted">{selectedScope?.subjectName} · {selectedScope?.name} · {review.term.name} · bahosiz katakning o‘zi kamchilik hisoblanmaydi</p></div><ShieldCheck size={23}/></UiPageHeader><div className="journal-review-summary"><div><span>Mavzusi yo‘q ochilgan darslar</span><strong>{review.missingTopicCount}</strong></div><div><span>Faol vaqtli ruxsatlar</span><strong>{review.activeGrantCount}</strong></div><div><span>Chorak holati</span><strong>{review.term.status === 'CLOSED' ? 'Yopilgan' : 'Ochiq'}</strong></div></div><h3>Tanlangan fan va sinf / guruh · {review.missingCount} ta natija</h3><div className="journal-policy-list">{review.missingGrades.map(m=><div key={m.studentId+m.subjectId}><strong>{m.studentName}</strong><small>{m.classCode} · {m.subjectName} · formula yoki yetarli baholar kerak</small></div>)}{review.missingCount>50&&<p className="muted">Dastlabki 50 ta holat ko‘rsatilmoqda. Sinf va fan jurnallarida qolganlarini tekshiring.</p>}</div><h3>Mavzusi kiritilmagan darslar</h3><div className="journal-review-list">{review.missingTopics.map(l => <UiButton key={l.id} onClick={() => setEditor(l.id)}><span><strong>{l.scopeName} · {l.subjectName}</strong><small>{civilDate(l.date)} · {l.teacherName}</small></span><ArrowUpRight size={16}/></UiButton>)}{!review.missingTopics.length && <p className="muted">Ochilgan darslarda mavzu bo‘yicha kamchilik yo‘q.</p>}</div><h3>Vaqtli ruxsatlar</h3>{review.grants.map(g => <div className="journal-grant-row" key={g.id}><div><strong>{new Intl.DateTimeFormat('uz-UZ', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }).format(new Date(g.expiresAt))} gacha</strong><small>{g.reason}</small></div><Button secondary disabled={blocked || !review.access.reopen} onClick={() => setReasonAction({ kind: 'REVOKE', id: g.id, version: 0 })}>Bekor qilish</Button></div>)}</UiCard>}
  {tab === 'REVIEW' && review && <UiCard as="section" className="card journal-school-close"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>Butun maktab bo‘yicha chorakni yakunlash</h2><p className="muted">{review.term.name} · yuqoridagi fan va sinf filtrlari bu amalga tatbiq etilmaydi.</p></div><ShieldCheck size={23}/></UiPageHeader><p className="journal-hint">Barcha fanlar va sinflar tekshiriladi. Maktab bo‘yicha tayyor bo‘lmagan natijalar: <strong>{review.schoolMissingCount}</strong>. Yakunlashda natijalar va tarix birgalikda saqlanadi.</p><Button disabled={blocked || !review.access.reopen} onClick={() => setReasonAction({ kind: review.term.status === 'CLOSED' ? 'REOPEN' : 'CLOSE', id: term, version: review.state?.version || 0 })}><CheckCircle2 size={16}/>{review.term.status === 'CLOSED' ? 'Maktab choragini qayta ochish' : 'Butun maktabni tekshirish va yakunlash'}</Button></UiCard>}
  {reasonDraft && <Dialog title="Bahoni o‘zgartirish sababi" onClose={() => { quickFocus.current = null; quick.reset(reasonDraft[0]); }}><form onSubmit={e => { e.preventDefault(); quick.confirmReason(reasonDraft[0], quickReason); requestAnimationFrame(() => { const input = quickFocus.current; quickFocus.current = null; input?.focus(); input?.select(); }); }}><p className="muted">Bu tuzatish uchun sabab kerak: muddatidan keyingi ruxsat, bekor qilingan bahoni tiklash yoki boshqa himoyalangan amal. Sabab tarixda saqlanadi. Ball: {reasonDraft[1].saved || '—'} → {reasonDraft[1].value}.</p><label>Sabab<UiTextarea autoFocus required minLength={5} maxLength={300} value={quickReason} onChange={e => setQuickReason(e.target.value)} placeholder="O‘zgartirish sababini yozing"/></label><div className="journal-actions"><Button secondary type="button" onClick={() => { quickFocus.current = null; quick.reset(reasonDraft[0]); }}>O‘zgarishni qaytarish</Button><Button>Tasdiqlash</Button></div></form></Dialog>}
  {editor && <JournalEditor id={editor} attendanceOnly={attendanceOnly} onClose={() => { setEditor(''); setRevision(x => x + 1); }} onSaved={() => setRevision(x => x + 1)}/>}
  {formula && <Dialog title="Natija qanday hisoblandi?" onClose={() => setFormula(null)} className="journal-formula"><p className="journal-hint">{resultNames[formula.status]} · {formula.count} ta faol natija</p><div className="journal-formula-number">{formula.policy?.settings?<>Joriy {formula.policy.settings.currentWeight}% + Nazorat {formula.policy.settings.controlWeight}% + Yakuniy {formula.policy.settings.finalWeight}% = {formula.value??'—'}</>:<>{formula.sum} ÷ {formula.count||'—'} = {formula.value??formula.average??'—'}</>}</div>{formula.policy ? <p className="muted">Minimal baholar: {formula.policy.minimumCount}. Qayta topshirish: {formula.policy.retake === 'LAST' ? 'oxirgi urinish' : 'eng yaxshi urinish'}. Yaxlitlash: {formula.policy.rounding === 'INTEGER' ? 'butun son' : '1 kasr'}. Formula versiyasi: {formula.policyId?.slice(0, 8)}.</p> : <p className="alert error">Formula sozlanmagan. Ko‘rsatilgan o‘rtacha yakuniy baho emas.</p>}<div className="journal-source-list">{formula.sources.map(s => <div key={s.id}><span>{civilDate(s.date)} · {s.name}</span><strong>{s.score}</strong></div>)}</div><p className="muted">Bo‘sh, topshirmagan va bekor natijalar hisobga kirmaydi. Haqiqiy 0 hisobga kiradi.</p>{catalog?.access.manage && <a className="button secondary" href="/dashboard/journal/grading">Baholash siyosati <ArrowUpRight size={16}/></a>}</Dialog>}
  {reasonAction && <Dialog title={reasonAction.kind === 'CLOSE' ? 'Butun maktab choragini yakunlash' : reasonAction.kind === 'REOPEN' ? 'Butun maktab choragini qayta ochish' : 'Ruxsatni bekor qilish'} onClose={() => { if (!busy) {
        setReasonAction(null);
        setReason('');
    } }}><form aria-busy={blocked} onSubmit={e => { e.preventDefault(); act(); }}><p className="muted">Amal, sabab va tegishli natijalar o‘zgarishlar jurnalida saqlanadi.</p><label>Sabab<UiTextarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="Amal sababini tushuntiring"/></label><Button disabled={blocked}>{busy ? 'Tekshirilmoqda…' : 'Tasdiqlash'}</Button>{error && <p className="error" role="alert">{error}</p>}</form></Dialog>}
 </div>;
}
