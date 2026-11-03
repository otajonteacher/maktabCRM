'use client';
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Pagination as UiPagination, Select as UiSelect, StatCard as UiStatCard, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDownToLine, ArrowUpRight, ChartColumn, ChevronLeft, ChevronRight, FileText, Info, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { api } from '@/lib/api';
import { ReportCatalog, ReportData, ReportSection, ReportTable, reportValue } from '@/lib/reports';
import { Button } from './button';
type Filters = {
    academicYearId: string;
    termId: string;
    classId: string;
    groupId: string;
    subjectId: string;
    teacherId: string;
    from: string;
    to: string;
    lessonState:string;
};
const initial: Filters = { academicYearId: '', termId: '', classId: '', groupId: '', subjectId: '', teacherId: '', from: '', to: '', lessonState:'' };
const query = (filters: Filters, section: ReportSection, page: number) => new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), section, page: String(page) }).toString();
function Table({ table }: {
    table: ReportTable;
}) { return <UiCard as="section" className="card report-table-card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>{table.title}</h2><p className="muted">{table.total.toLocaleString('uz-UZ')} ta yozuv · ko‘rsatilmoqda {table.rows.length} ta</p></div><span className="report-count">{table.total.toLocaleString('uz-UZ')}</span></UiPageHeader>{!table.rows.length ? <p className="report-empty">Bu tanlovda yozuv yo‘q.</p> : <div data-ui="table-scroll" className="report-table-wrap" tabIndex={0} role="region" aria-label={table.title}><UiTable kind="default" scroll={false} className="report-table"><thead><UiTableRow>{table.columns.map(c => <UiTableHeadCell key={c.key} scope="col">{c.label}</UiTableHeadCell>)}</UiTableRow></thead><tbody>{table.rows.map((row, i) => <UiTableRow key={i}>{table.columns.map(c => <UiTableCell key={c.key} data-label={c.label} className={c.kind === 'money' ? 'report-money' : ''}>{reportValue(row[c.key], c.kind)}</UiTableCell>)}</UiTableRow>)}</tbody></UiTable></div>}</UiCard>; }
export function ReportsManager({ section = 'overview' }: {
    section?: ReportSection;
}) {
    const router = useRouter(), [filters, setFilters] = useState<Filters>(initial), [applied, setApplied] = useState<Filters>(initial), [page, setPage] = useState(1), [revision, setRevision] = useState(0), [catalog, setCatalog] = useState<{
        key: string;
        data: ReportCatalog;
    } | null>(null), [resource, setResource] = useState<{
        key: string;
        data: ReportData;
    } | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [exporting, setExporting] = useState(false);
    useEffect(() => { const params = new URLSearchParams(window.location.search), next = { ...initial }; for (const key of Object.keys(next) as (keyof Filters)[]) {
        const value = params.get(key);
        if (value)
            next[key] = value;
    } if(section!=='lessons')next.lessonState=''; if (section === 'finance') {
        next.groupId = '';
        next.subjectId = '';
        next.teacherId = '';
    } setFilters(next); setApplied(next); }, [section]);
    const catalogKey = filters.academicYearId;
    const choices = catalog?.key === catalogKey ? catalog.data : null;
    const dataKey = query(applied, section, page) + '&revision=' + revision;
    const data = resource?.key === dataKey ? resource.data : null;
    useEffect(() => { const c = new AbortController(); setError(''); api<ReportCatalog>('/reports/catalog' + (catalogKey ? '?academicYearId=' + encodeURIComponent(catalogKey) : ''), { signal: c.signal }).then(d => { if (!c.signal.aborted)
        setCatalog({ key: catalogKey, data: d }); }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Hisobot ochilmadi.'); }); return () => c.abort(); }, [catalogKey]);
    useEffect(() => { const c = new AbortController(); setBusy(true); setError(''); api<ReportData>('/reports/data?' + query(applied, section, page), { signal: c.signal }).then(d => { if (!c.signal.aborted)
        setResource({ key: dataKey, data: d }); }).catch(e => { if (!c.signal.aborted) {
        setResource(null);
        setError(e instanceof Error ? e.message : 'Hisobot ochilmadi.');
    } }).finally(() => { if (!c.signal.aborted)
        setBusy(false); }); return () => c.abort(); }, [dataKey]);
    function change(key: keyof Filters, value: string) { setFilters(f => key === 'academicYearId' ? { ...initial, academicYearId: value } : key === 'termId' ? { ...f, termId: value, from: '', to: '', lessonState:'' } : key === 'classId' ? { ...f, classId: value, groupId: '' } : key === 'subjectId' ? { ...f, subjectId: value, groupId: '' } : key === 'groupId' && value ? { ...f, groupId: value, subjectId: choices?.groups.find(g => g.id === value)?.subjectId || f.subjectId } : { ...f, [key]: value }); }
    function submit(e: FormEvent) { e.preventDefault(); setPage(1); setApplied({ ...filters, ...(section === 'finance' ? { groupId: '', subjectId: '', teacherId: '' } : {}) }); setRevision(v => v + 1); }
    async function download(format: 'xlsx' | 'pdf') {
        if (!data || exporting)
            return;
        setExporting(true);
        setError('');
        try {
            const csrf = await api<{
                token: string;
            }>('/auth/csrf'), res = await fetch('/api/reports/export', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.token }, body: JSON.stringify({ ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)), section, format, page: 1 }) });
            if (!res.ok) {
                if (res.status === 401)
                    window.location.assign('/login');
                const err = await res.json().catch(() => ({}));
                throw Error(err.message || 'Eksport bajarilmadi.');
            }
            const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
            a.href = url;
            a.download = 'hisobot-' + section + '.' + format;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Eksport bajarilmadi.');
        }
        finally {
            setExporting(false);
        }
    }
    const activeTerm = choices?.terms.find(t => t.id === filters.termId), year = choices?.years.find(y => y.id === (filters.academicYearId || choices?.year?.id)), min = (activeTerm?.startDate || year?.startDate || '').slice(0, 10), max = (activeTerm?.endDate || year?.endDate || '').slice(0, 10);
    const dirty = JSON.stringify(filters) !== JSON.stringify(applied), maxTotal = Math.max(0, ...(data?.tables.filter(t => t.paginated).map(t => t.total) || []));
    const finance = section === 'finance', academic = choices?.sections.some(s => s.id === 'students');
    return <div className="reports-manager"><UiCard as="section" className="card report-filter-card"><UiPageHeader level="card" as="div" className="card-heading"><div className="report-filter-title"><span className="report-icon"><SlidersHorizontal size={19}/></span><div><h2>Hisobotni tanlang</h2><p className="muted">Davr va kerakli kesim bo‘yicha tahlil</p></div></div><span className="report-protected"><ShieldCheck size={14}/>Ruxsat doirasida</span></UiPageHeader><form onSubmit={submit}><div data-ui="filters" className="report-filters"><label>O‘quv yili<UiSelect aria-label="O‘quv yili" value={filters.academicYearId || choices?.year?.id || ''} disabled={!choices} onChange={e => change('academicYearId', e.target.value)}>{choices?.years.map(y => <option value={y.id} key={y.id}>{y.name}</option>)}</UiSelect></label><label>Chorak<UiSelect aria-label="Chorak" value={filters.termId} disabled={!choices} onChange={e => change('termId', e.target.value)}><option value="">Barcha choraklar</option>{choices?.terms.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</UiSelect></label><label>Sinf<UiSelect aria-label="Sinf" value={filters.classId} disabled={!choices} onChange={e => change('classId', e.target.value)}><option value="">Barcha ruxsatli sinflar</option>{choices?.classes.map(c => <option value={c.id} key={c.id}>{c.code}</option>)}</UiSelect></label>{!finance && academic && <><label>Fan<UiSelect aria-label="Fan" value={filters.subjectId} disabled={!choices} onChange={e => change('subjectId', e.target.value)}><option value="">Barcha ruxsatli fanlar</option>{choices?.subjects.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</UiSelect></label><label>Guruh<UiSelect aria-label="Guruh" value={filters.groupId} disabled={!choices} onChange={e => change('groupId', e.target.value)}><option value="">Butun sinflar va guruhlar</option>{choices?.groups.filter(g => (!filters.classId || g.classIds.includes(filters.classId)) && (!filters.subjectId || g.subjectId === filters.subjectId)).map(g => <option value={g.id} key={g.id}>{g.name}</option>)}</UiSelect></label><label>O‘qituvchi<UiSelect aria-label="O‘qituvchi" value={filters.teacherId} disabled={!choices} onChange={e => change('teacherId', e.target.value)}><option value="">{choices?.staffId ? 'Faqat mening darslarim' : 'Barcha o‘qituvchilar'}</option>{choices?.teachers.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</UiSelect></label></>}{section==='lessons'&&<label>Darslar holati<UiSelect aria-label="Darslar holati" value={filters.lessonState} onChange={e=>change('lessonState',e.target.value)}><option value="">Barcha darslar</option><option value="INCOMPLETE">To‘ldirilmagan jurnal</option></UiSelect></label>}<label>Boshlanish sanasi<UiInput aria-label="Boshlanish sanasi" type="date" value={filters.from || min} min={min} max={filters.to || max} onChange={e => change('from', e.target.value)}/></label><label>Tugash sanasi<UiInput aria-label="Tugash sanasi" type="date" value={filters.to || max} min={filters.from || min} max={max} onChange={e => change('to', e.target.value)}/></label></div><div className="report-filter-bottom"><span className={dirty ? 'report-pending' : 'muted'}>{dirty ? 'Filtrlar o‘zgardi. Natijani yangilash uchun “Ko‘rsatish”ni bosing.' : 'Ko‘rsatkichlar va eksport bir xil filtrlar asosida ishlaydi.'}</span><Button type="submit" disabled={!choices || busy}><ChartColumn size={15}/>Ko‘rsatish</Button></div></form></UiCard>
 {error && <p className="alert error" role="alert">{error}</p>}
 <div data-ui="filters" className="report-result-toolbar"><div><span className="report-kicker">HISOBOT NATIJASI</span><h2>{data?.title || 'Natijalar'}</h2>{data && <p>{data.from} — {data.to}<span> · </span>Toshkent vaqti</p>}</div><div className="report-export-actions"><Button secondary aria-label="Hisobotni yangilash" disabled={busy || exporting} onClick={() => setRevision(v => v + 1)}><RefreshCw size={16}/></Button><Button secondary disabled={!data?.canExport || exporting || busy || dirty} onClick={() => download('xlsx')}><ArrowDownToLine size={15}/>Excel</Button><Button secondary disabled={!data?.canExport || exporting || busy || dirty} onClick={() => download('pdf')}><FileText size={15}/>PDF</Button></div></div>
 {busy ? <UiCard as="section" className="card report-loading" role="status"><span className="report-icon"><ChartColumn size={24}/></span><strong>Hisobot hisoblanmoqda…</strong><p className="muted">Tanlangan davr va ruxsatlar tekshirilmoqda</p></UiCard> : data && <><div className="report-applied" aria-label="Natijaga qo‘llangan filtrlar">{data.filterLabels.map((f, i) => <span key={i}>{f}</span>)}</div><div className="report-metrics">{data.metrics.map((m, i) => { const content = <><span className="report-metric-label">{m.label}</span><strong>{reportValue(m.value, m.kind)}</strong><small>{m.note}</small>{section === 'overview' && m.section && <span className="report-metric-link">Batafsil<ArrowUpRight size={14}/></span>}</>; return section === 'overview' && m.section ? <UiButton type="button" className="card report-metric" key={i} onClick={() => router.push('/dashboard/reports/' + m.section + '?' + query({...applied,lessonState:m.section==='lessons'?applied.lessonState:''}, m.section!, 1))}>{content}</UiButton> : <UiStatCard as="article" className="card report-metric" key={i}>{content}</UiStatCard>; })}</div>
 {data.chart && <UiCard as="section" className="card report-chart"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>{data.chart.title}</h2><p className="muted">Qiymatlar jadvaldagi ruxsatli ma’lumotlar asosida</p></div><ChartColumn size={21}/></UiPageHeader>{data.chart.items.some(x => x.value) ? <div className="report-bars">{data.chart.items.map((x, i) => <div key={i}><span>{x.name}</span><progress max={Math.max(1, ...data.chart!.items.map(i => i.value))} value={x.value} aria-label={x.name}/><strong>{x.value.toLocaleString('uz-UZ')}</strong></div>)}</div> : <p className="report-empty">Diagramma uchun ma’lumot yo‘q.</p>}</UiCard>}
 {data.tables.map(t => <Table key={t.key} table={t}/>)}{maxTotal > 0 && <UiPagination as="div" className="report-pagination"><span>{page}-sahifa · sahifada 50 tagacha · eng katta jadvalda {maxTotal.toLocaleString('uz-UZ')} yozuv</span><div><Button secondary disabled={page === 1 || busy} onClick={() => setPage(p => p - 1)}><ChevronLeft size={15}/>Oldingi</Button><Button secondary disabled={page * 50 >= maxTotal || busy} onClick={() => setPage(p => p + 1)}>Keyingi<ChevronRight size={15}/></Button></div></UiPagination>}
 <section className="report-notes"><div><Info size={18}/><strong>Hisobotni qanday o‘qiymiz?</strong></div>{data.notes.map((n, i) => <p key={i}>{n}</p>)}<p>“—” ma’lumot yoki yetarli natija yo‘qligini bildiradi. Eksport barcha filtrlangan qatorlarni oladi: Excel 5 000, PDF 1 000 qatorgacha.</p><small>Tayyorlandi: {new Date(data.generatedAt).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })} · Kesim sanasi: {data.asOf}</small></section></>}
 </div>;
}
