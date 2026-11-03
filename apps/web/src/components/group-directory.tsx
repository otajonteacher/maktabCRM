'use client';
import { StatCard as UiStatCard, Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Pagination as UiPagination, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow, Tabs as UiTabs } from "./compact-ui";

import { NumberInput } from './number-input';
import {UnusedGroupDelete} from './unused-group-delete';
import Link from 'next/link';
import { useEffect, useState, Fragment } from 'react';
import { ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Settings2, Printer, Download, History, CalendarDays, BookOpen, ShieldCheck, LogOut } from 'lucide-react';
import { api } from '@/lib/api';
import { DirGroup, DirMeta, DirFilter, DirResult, DirTeacher, DirPupil, DirStudent, dirName, dirShort, dirBody } from '@/lib/group-directory';
import { cgKinds } from '@/lib/class-groups';
import { staffDownload } from '@/lib/staff-directory';
import { civilDate } from '@/lib/academic';
import { Dialog } from './student-controls';
const message = (e: unknown) => e instanceof Error ? e.message : 'Amal bajarilmadi.';
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
export function GroupDirectoryLink() { const [allowed, setAllowed] = useState(false); useEffect(() => { const c = new AbortController(); api('/group-directory/access', { signal: c.signal }).then(() => setAllowed(true)).catch(() => { }); return () => c.abort(); }, []); return allowed ? <Link className="button secondary" href="/dashboard/groups/list">Guruhlar ro‘yxati</Link> : null; }
export function GroupDirectoryWorkspace({ name, role }: {
    name: string;
    role: string;
}) { return <div className="journal-personal"><UiPageHeader level="topbar" className="topbar"><strong>MaktabCRM</strong><span>{name}</span><Link href="/dashboard/journal">Elektron jurnal</Link><UiButton aria-label="Tizimdan chiqish" className="ss-icon" onClick={() => void api('/auth/logout', post({})).then(() => window.location.assign('/login'))}><LogOut size={18}/></UiButton></UiPageHeader><main><GroupDirectory role={role}/></main></div>; }
export function GroupDirectory({ role = 'DIRECTOR' }: {
    role?: string;
}) {
    const [meta, setMeta] = useState<DirMeta | null>(null), [data, setData] = useState<DirResult | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [saving, setSaving] = useState(false), [revision, setRevision] = useState(0), [page, setPage] = useState(1), [pageSize,setPageSize]=useState(25), [cancel,setCancel]=useState<DirGroup|null>(null), [selected, setSelected] = useState<string[]>([]), [opened, setOpened] = useState(''), [details, setDetails] = useState<Record<string, DirGroup>>({}), [history, setHistory] = useState<DirGroup | null>(null), [edit, setEdit] = useState<DirGroup | null>(null),[remove,setRemove]=useState<DirGroup|null>(null), [action, setAction] = useState<{
        groups: DirGroup[];
        teacherId?: string | null;
        archive?: boolean;
    } | null>(null), [showExport, setShowExport] = useState(false), [printData, setPrintData] = useState<{
        groups: DirGroup[];
    } | null>(null), [showLoad, setShowLoad] = useState(false), [schedule, setSchedule] = useState<DirGroup | null>(null), [board, setBoard] = useState<DirGroup | null>(null);
    const [filter, setFilter] = useState<DirFilter>({ yearId: '', q: '', subjectId: '', classId: '', grade: '', teacherId: '', type: '', status: 'ACTIVE', quick: 'ALL', load: '', view: 'TABLE' });
    useEffect(() => { const c = new AbortController(); api<DirMeta>('/group-directory/meta', { signal: c.signal }).then(d => { setMeta(d); const p = new URLSearchParams(window.location.search); setFilter(f => ({ ...f, yearId: d.years.some(y => y.id === p.get('yearId')) ? p.get('yearId')! : d.years.find(y => y.status === 'ACTIVE')?.id ?? d.years[0]?.id ?? '', classId: d.classes.some(v => v.id === p.get('classId')) ? p.get('classId')! : '', subjectId: d.subjects.some(v => v.id === p.get('subjectId')) ? p.get('subjectId')! : '' })); }).catch(e => { if (!c.signal.aborted)
        setError(message(e)); }); return () => c.abort(); }, []);
    useEffect(() => { if (!meta)
        return; const c = new AbortController(); setBusy(true); setData(null); const timer = setTimeout(() => api<DirResult>('/group-directory/search', { ...post(dirBody(filter, page, pageSize)), signal: c.signal }).then(d => { if (!c.signal.aborted) {
        setData(d);
        setError('');
    } }).catch(e => { if (!c.signal.aborted)
        setError(message(e)); }).finally(() => { if (!c.signal.aborted)
        setBusy(false); }), 250); return () => { clearTimeout(timer); c.abort(); }; }, [meta, filter, page, pageSize, revision]);
    function change(v: Partial<DirFilter>) { setData(null); setFilter(f => ({ ...f, ...v })); setPage(1); setSelected([]); setOpened(''); setDetails({}); setPrintData(null); }
    useEffect(() => { if (!printData)
        return; document.body.classList.add('gd-printing'); const done = () => setPrintData(null); window.addEventListener('afterprint', done); return () => { document.body.classList.remove('gd-printing'); window.removeEventListener('afterprint', done); }; }, [printData]);
    const groups = data?.items.filter((g): g is DirGroup => 'schemeId' in g) ?? [], chosen = groups.filter(g => selected.includes(g.id));
    async function expand(g: DirGroup) { if (opened === g.id) {
        setOpened('');
        return;
    } setOpened(g.id); if (details[g.id])
        return; try {
        const d = await api<DirGroup>('/group-directory/' + g.id + '/detail', post({}));
        setDetails(old => ({ ...old, [g.id]: d }));
    }
    catch (e) {
        setError(message(e));
        setOpened('');
    } }
    async function save(body: unknown) { setSaving(true); try {
        await api('/group-directory/change', post(body));
        setSelected([]);
        setDetails({});
        setOpened('');
        setAction(null);
        setEdit(null);
        setRevision(v => v + 1);
        setError('');
    }
    catch (e) {
        setError(message(e));
    }
    finally {
        setSaving(false);
    } }
    async function download(ids?: string[], format = 'XLSX') { setSaving(true); setError(''); const body = { ...dirBody(filter, 1), ...ids?.length ? { groupIds: ids } : {}, format }; try {
        if (format === 'PRINT') {
            const d = await api<{
                groups: DirGroup[];
            }>('/group-directory/export', post(body));
            setPrintData(d);
            setShowExport(false);
            setTimeout(() => window.print(), 100);
        }
        else {
            await staffDownload('/group-directory/export', 'guruhlar.xlsx', body);
            setShowExport(false);
        }
    }
    catch (e) {
        setError(message(e));
    }
    finally {
        setSaving(false);
    } }
    const teacherSelect = (g: DirGroup) => meta?.access.manage && g.canEdit ? <UiSelect aria-label={(g.type==='LEVEL_GROUP'?g.name:g.code) + ' o‘qituvchisi'} className={!g.teacher ? 'gd-teacher missing' : 'gd-teacher'} value={g.teacher?.id ?? ''} disabled={saving || busy} onClick={e => e.stopPropagation()} onChange={e => setAction({ groups: [g], teacherId: e.target.value || null })}><option value="">Tanlanmagan</option>{meta.teachers.filter(t => t.subjects.some(s => s.subjectId === g.subject.id)).map(t => <option key={t.id} value={t.id}>{dirShort(t)}</option>)}</UiSelect> : <span className={!g.teacher ? 'gd-missing-text' : ''}>{g.teacher ? dirShort(g.teacher) : 'Tanlanmagan'}</span>;
    const openFull = (g: DirGroup) => meta?.access.manage&&(role==='DIRECTOR'||g.type==='LEVEL_GROUP') ? '/dashboard/groups/' + (g.type === 'INTERNAL_GROUP' ? 'internal?schemeId=' : 'level?schemeId=') + g.schemeId : undefined;
    const links = (g:DirGroup) => <div className="gd-row-links"><UiButton onClick={()=>setBoard(g)}>Guruhni to‘liq ochish →</UiButton><Link href={'/dashboard/journal?scope='+g.id+'&year='+filter.yearId}>Jurnal</Link><Link href={'/dashboard/attendance?scope='+g.id+'&year='+filter.yearId}>Davomat</Link><UiButton onClick={()=>setHistory(g)}>A’zolik tarixi</UiButton><details className="gd-more"><summary>Amallar <ChevronDown size={13}/></summary><div className="gd-more-panel">{openFull(g)&&<Link href={openFull(g)!}>Guruhni boshqarish</Link>}<UiButton onClick={()=>setSchedule(g)}><CalendarDays size={14}/> Guruh jadvali</UiButton><UiButton onClick={()=>void download([g.id])}>Excel</UiButton><UiButton onClick={()=>void download([g.id],'PRINT')}>Chop etish</UiButton>{meta?.access.manage&&g.canEdit&&<><UiButton onClick={()=>setEdit(g)}>Sig‘im / xona</UiButton><UiButton className="gd-danger" onClick={()=>setAction({groups:[g],archive:true})}>Arxivlash</UiButton></>}{meta?.access.manage&&g.canDelete&&<UiButton className="gd-danger" onClick={()=>setRemove(g)}>Foydalanilmagan guruhni o‘chirish</UiButton>}{meta?.access.manage&&g.active&&<UiButton className="gd-danger" onClick={()=>setCancel(g)}>Xato yaratilgan guruhni bekor qilish</UiButton>}</div></details></div>;
    function pupilList(g: DirGroup) { const d = details[g.id]; return <div className="gd-expanded"><h3>O‘quvchilar ({d?.students?.length ?? g.count})</h3>{d ? <ol>{d.students?.map(s => <li key={s.id}>{dirName(s)}{s.status === 'PROBATION' && <small className="gd-trial">Sinovda</small>}</li>)}</ol> : <p role="status">Yuklanmoqda…</p>}{links(g)}</div>; }
    return <div data-ui="workspace" className="school-settings settings-design gd-workspace"><UiPageHeader className="gd-header"><div><p className="ss-help">Sinflar va Guruhlar › {role === 'TEACHER' ? 'Mening guruhlarim' : 'Guruhlar ro‘yxati'}</p><h1>{role === 'TEACHER' ? 'Mening guruhlarim' : 'Guruhlar ro‘yxati'}</h1><p className="ss-help">{role === 'TEACHER' ? 'Sizga biriktirilgan' : 'Barcha sinf va daraja'} guruhlari · {data?.year?.name ?? meta?.years.find(y => y.id === filter.yearId)?.name ?? '—'}</p></div><div className="cg-actions"><UiSelect aria-label="O‘quv yili" value={filter.yearId} onChange={e => change({ yearId: e.target.value, classId: '' })}>{meta?.years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</UiSelect><UiButton className="ss-secondary" disabled={saving || busy || !data} onClick={() => setShowExport(true)}>Eksport</UiButton><UiButton className="ss-secondary" disabled={saving || busy || !data} onClick={() => void download(selected, 'PRINT')}>Chop etish</UiButton></div></UiPageHeader>
 {error && <p className="alert error" role="alert">{error}</p>}
 {filter.view !== 'TEACHER' && <div className="gd-stats">{[['active', 'Faol guruhlar'], ['missing', 'O‘qituvchisiz'], ['full', 'To‘lib ketgan'], ['unassigned', 'Biriktirilmagan o‘quvchilar']].map(([key, title]) => <UiStatCard as="button" className={'ss-card gd-stat ' + key} key={key} disabled={busy || key === 'unassigned' || !data} onClick={() => change({ quick: key === 'missing' ? 'MISSING' : key === 'full' ? 'FULL' : 'ALL', status: 'ACTIVE' })}><span>{title}</span><strong>{key === 'unassigned' && meta && !meta.access.manage ? '—' : data?.stats[key as keyof DirResult['stats']] ?? 0}</strong></UiStatCard>)}</div>}
 {filter.view === 'TEACHER' && meta?.access.manage && <section className="gd-missing-panel"><UiPageHeader><h2>O‘qituvchisiz guruhlar <span>{data?.missingTotal ?? 0} ta</span></h2><p>Har biriga shu yerning o‘zida o‘qituvchi tanlang</p></UiPageHeader><div className="gd-missing-grid">{data?.missing.map(g => <article key={g.id}><strong>{g.name}</strong><p>{g.count} o‘quvchi</p>{teacherSelect(g)}</article>)}</div>{data && !data.missing.length && <p>O‘qituvchisiz guruh yo‘q.</p>}{data && data.missingTotal > 25 && <UiButton className="cg-link" onClick={() => change({ view: 'TABLE', quick: 'MISSING' })}>Barcha {data.missingTotal} ta guruhni ko‘rish →</UiButton>}</section>}
 <UiCard as="section" className="ss-card gd-main" aria-busy={busy}><div className="gd-toolbar"><UiTabs as="div" className="gd-tabs" role="tablist" aria-label="Guruhlar ko‘rinishi">{[['TABLE', 'Jadval'], ['TEACHER', 'O‘qituvchi bo‘yicha'], ['STUDENT', 'O‘quvchi bo‘yicha']].map(([v, t]) => <UiButton plain key={v} role="tab" aria-selected={filter.view === v} onClick={() => change({ view: v as DirFilter['view'], q: '', quick: 'ALL', load: '' })}>{t}</UiButton>)}</UiTabs>{filter.view === 'TABLE' && <div className="gd-quick"><div>{[['ALL', 'Hammasi', data?.stats.active ?? 0], ['MISSING', 'O‘qituvchisiz', data?.stats.missing ?? 0], ['FULL', 'To‘lgan', data?.stats.full ?? 0]].map(([v, t, n]) => <UiButton key={v} aria-pressed={filter.quick === v} onClick={() => change({ quick: String(v) })}>{t} {n}</UiButton>)}</div><span>Sahifada {pageSize} ta</span></div>}</div>
 <div data-ui="filters" className={'gd-filters ' + (filter.view === 'TEACHER' ? 'teacher-view' : '')}><UiInput aria-label="Guruhlardan qidirish" maxLength={100} value={filter.q} onChange={e => change({ q: e.target.value })} placeholder={filter.view === 'TEACHER' ? 'O‘qituvchi ismi bo‘yicha qidirish…' : filter.view === 'STUDENT' ? 'O‘quvchi ismi, familiyasi yoki kodi bo‘yicha qidirish…' : 'Guruh kodi, fan, o‘qituvchi yoki o‘quvchi bo‘yicha qidirish…'}/><UiSelect aria-label="Fan" value={filter.subjectId} onChange={e => change({ subjectId: e.target.value })}><option value="">Fan</option>{meta?.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</UiSelect>{filter.view === 'TEACHER' ? <><UiSelect aria-label="Yuklama" value={filter.load} onChange={e => change({ load: e.target.value })}><option value="">Yuklama</option><option value="LOW">Kam</option><option value="NORMAL">Me’yorida</option><option value="HIGH">Yuqori</option></UiSelect>{role === 'DIRECTOR' && <UiButton className="ss-icon" aria-label="Yuklama chegaralarini sozlash" onClick={() => setShowLoad(true)}><Settings2 size={18}/></UiButton>}</> : <><UiSelect aria-label="Sinf" value={filter.classId ? filter.classId : filter.grade ? 'grade:' + filter.grade : ''} onChange={e => change(e.target.value.startsWith('grade:') ? { grade: e.target.value.slice(6), classId: '' } : { classId: e.target.value, grade: '' })}><option value="">Sinf</option>{Array.from({ length: 11 }, (_, i) => <option key={i} value={'grade:' + (i + 1)}>{i + 1}-sinflar</option>)}{meta?.classes.filter(c => c.academicYearId === filter.yearId).map(c => <option key={c.id} value={c.id}>{c.code}</option>)}</UiSelect><UiSelect aria-label="O‘qituvchi" value={filter.teacherId} onChange={e => change({ teacherId: e.target.value })}><option value="">O‘qituvchi</option>{meta?.teachers.map(t => <option key={t.id} value={t.id}>{dirShort(t)}</option>)}</UiSelect><UiSelect aria-label="Tur" value={filter.type} onChange={e => change({ type: e.target.value })}><option value="">Tur</option><option value="INTERNAL_GROUP">Sinf ichida</option><option value="LEVEL_GROUP">Daraja</option></UiSelect><UiSelect aria-label="Holat" value={filter.status} onChange={e => change({ status: e.target.value })}><option value="ACTIVE">Faol</option><option value="ARCHIVED">Arxiv</option><option value="ALL">Barchasi</option></UiSelect></>}</div>
 {filter.view === 'TABLE' && <>{chosen.length > 0 && <div className="gd-selection"><strong>{chosen.length} ta guruh tanlandi</strong><div>{meta?.access.manage && <UiSelect aria-label="Tanlanganlarga o‘qituvchi biriktirish" value="" onChange={e => setAction({ groups: chosen, teacherId: e.target.value || null })}><option value="" disabled>O‘qituvchi biriktirish ▾</option>{meta.teachers.filter(t => chosen.every(g => t.subjects.some(s => s.subjectId === g.subject.id))).map(t => <option key={t.id} value={t.id}>{dirName(t)}</option>)}</UiSelect>}<UiButton disabled={saving} onClick={() => void download(selected)}>Eksport</UiButton>{meta?.access.manage && <UiButton disabled={saving} onClick={() => setAction({ groups: chosen, archive: true })}>Arxivlash</UiButton>}</div></div>}
 <div data-ui="table-scroll" className="gd-table-scroll"><UiTable kind="default" scroll={false} className="gd-table"><thead><UiTableRow><UiTableHeadCell><UiInput type="checkbox" aria-label="Sahifadagi barcha guruhlar" checked={groups.length > 0 && selected.length === groups.length} onChange={e => setSelected(e.target.checked ? groups.map(g => g.id) : [])}/></UiTableHeadCell><UiTableHeadCell>Guruh</UiTableHeadCell><UiTableHeadCell>Fan</UiTableHeadCell><UiTableHeadCell>Sinf</UiTableHeadCell><UiTableHeadCell>Tur</UiTableHeadCell><UiTableHeadCell>O‘qituvchi</UiTableHeadCell><UiTableHeadCell>O‘quvchilar</UiTableHeadCell><UiTableHeadCell>Xona</UiTableHeadCell><UiTableHeadCell>Holat</UiTableHeadCell><UiTableHeadCell /></UiTableRow></thead><tbody>{groups.map(g => <Fragment key={g.id}><UiTableRow className={(opened === g.id ? 'expanded ' : '') + (!g.active ? 'archived' : '')} onClick={() => void expand(g)}><UiTableCell onClick={e => e.stopPropagation()}><UiInput type="checkbox" aria-label={(g.type==='LEVEL_GROUP'?g.name:g.code) + 'ni tanlash'} checked={selected.includes(g.id)} onChange={e => setSelected(v => e.target.checked ? [...v, g.id] : v.filter(id => id !== g.id))}/></UiTableCell><UiTableCell><UiButton className="gd-row-title" aria-expanded={opened === g.id} onClick={e => { e.stopPropagation(); void expand(g); }}><strong>{g.type==='LEVEL_GROUP'?g.name:g.code}</strong>{g.type!=='LEVEL_GROUP'&&<span>{g.name}</span>}<small>{civilDate(g.startDate)} — {civilDate(g.endDate)}</small></UiButton></UiTableCell><UiTableCell>{g.subject.name}</UiTableCell><UiTableCell>{g.classes.map(c => c.code).join(', ') || '—'}</UiTableCell><UiTableCell>{g.type === 'LEVEL_GROUP' ? <span className="gd-type">Daraja</span> : 'Sinf ichida'}</UiTableCell><UiTableCell>{teacherSelect(g)}</UiTableCell><UiTableCell><span className={g.full ? 'gd-full-text' : ''}>{g.count} / {g.capacity}{g.full ? ' · to‘lgan' : ''}</span><progress max={Math.max(1,g.capacity)} value={g.count} className={g.full ? 'full' : ''}/></UiTableCell><UiTableCell><UiButton className="gd-room" disabled={!g.canEdit || !meta?.access.manage} onClick={e => { e.stopPropagation(); setEdit(g); }}>{g.room?.code ?? '—'}</UiButton></UiTableCell><UiTableCell><span className={'gd-status ' + (g.active ? 'active' : '')}>{g.cancelledAt ? 'Bekor qilingan' : g.active ? 'Faol' : 'Arxiv'}</span></UiTableCell><UiTableCell>{opened === g.id ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}</UiTableCell></UiTableRow>{opened === g.id && <UiTableRow className="gd-detail-row"><UiTableCell colSpan={10}>{pupilList(g)}</UiTableCell></UiTableRow>}</Fragment>)}</tbody></UiTable></div></>}
 {filter.view === 'TEACHER' && <div data-ui="table-scroll" className="gd-table-scroll"><UiTable kind="default" scroll={false} className="gd-table gd-teachers"><thead><UiTableRow><UiTableHeadCell>O‘qituvchi</UiTableHeadCell><UiTableHeadCell>Guruhlari</UiTableHeadCell><UiTableHeadCell>Jami o‘quvchi</UiTableHeadCell><UiTableHeadCell>Yuklama</UiTableHeadCell></UiTableRow></thead><tbody>{(data?.items as DirTeacher[] | undefined)?.map(t => <UiTableRow key={t.teacher.id}><UiTableCell><div className="gd-person"><span>{t.teacher.firstName[0]}{t.teacher.lastName[0]}</span><div><strong>{dirShort(t.teacher)}</strong><small>{[...new Set(t.groups.map(g => g.subject.name))].join(', ')}</small></div></div></UiTableCell><UiTableCell><div className="gd-group-chips">{t.groups.map(g => <UiButton key={g.id} onClick={() => void expand(g)}>{g.type === 'LEVEL_GROUP' ? 'Daraja' : g.classes.map(c => c.code).join(', ')} · {g.subject.name} · {g.level || g.code.split('-').at(-1)} <small>{g.count}</small></UiButton>)}</div></UiTableCell><UiTableCell><strong className="gd-student-total">{t.students}</strong> <span>{t.groups.length} guruh</span>{t.seats !== t.students && <small>{t.seats} ta guruh a’zoligi</small>}</UiTableCell><UiTableCell><span className={t.load === 'HIGH' ? 'gd-high' : ''}>{t.load === 'HIGH' ? 'Yuqori' : t.load === 'LOW' ? 'Kam' : 'Me’yorida'}</span></UiTableCell></UiTableRow>)}</tbody></UiTable><p className="ss-help gd-load-note">Yuklama guruhlar soni bo‘yicha: {data?.load.low ?? 2} tadan kam — kam, {data?.load.high ?? 5} tadan boshlab — yuqori. Jami o‘quvchi takrorlanmasdan sanaladi.</p></div>}
 {filter.view === 'STUDENT' && <div className="gd-students">{!filter.q.trim() ? <p className="gd-empty">O‘quvchi ismi, familiyasi yoki kodini kiriting.</p> : (data?.items as DirPupil[] | undefined)?.map(s => <article key={s.student.id}><div className="gd-person"><span>{s.student.firstName[0]}{s.student.lastName[0]}</span><div><strong>{dirName(s.student)}</strong><small>{s.student.classCode} · {s.student.studentNo}</small></div></div><div className="gd-group-chips">{s.groups.map(g => <UiButton key={g.id} onClick={() => void expand(g)}>{g.subject.name} · {g.name}</UiButton>)}</div></article>)}</div>}
 {busy && <p className="gd-empty" role="status">Yuklanmoqda…</p>}{!busy && data?.total === 0 && filter.view !== 'STUDENT' && <p className="gd-empty">Tanlangan filtrlar bo‘yicha guruh topilmadi.</p>}
 <UiPagination as="footer" className="gd-pagination"><span>{data?.total ? ((page - 1) * pageSize + 1) + '–' + Math.min(page * pageSize, data.total) : 0} / {data?.total ?? 0} {filter.view === 'TEACHER' ? 'o‘qituvchi' : filter.view === 'STUDENT' ? 'o‘quvchi' : 'guruh'}</span><div><UiButton className="ss-secondary" disabled={busy || page === 1} onClick={() => {setPage(p=>p-1);setSelected([]);setOpened('');}}><ChevronLeft size={17}/> Oldingi</UiButton><UiButton className="ss-secondary" disabled={busy || page * pageSize >= (data?.total ?? 0)} onClick={() => {setPage(p=>p+1);setSelected([]);setOpened('');}}>Keyingi <ChevronRight size={17}/></UiButton></div><label>Sahifada <UiSelect aria-label="Sahifadagi guruhlar soni" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);setSelected([]);setOpened('');}}>{[25,50,75,100].map(n=><option key={n} value={n}>{n} ta</option>)}</UiSelect></label></UiPagination></UiCard>
 {opened && filter.view !== 'TABLE' && <Dialog title={details[opened]?.name ?? 'Guruh o‘quvchilari'} className="cg-dialog gd-detail-dialog school-settings settings-design" onClose={() => setOpened('')}>{details[opened] ? pupilList(details[opened]) : <p>Yuklanmoqda…</p>}</Dialog>}
 {action && <Dialog title={action.archive ? 'Guruhlarni arxivlash' : 'O‘qituvchini almashtirish'} className="cg-dialog gd-action-dialog school-settings settings-design" onClose={() => !saving && setAction(null)}><p>{action.groups.length} ta guruh · {action.archive ? 'faqat davri tugagan yoki amaldagi o‘quvchisi va kelgusi darsi yo‘q guruhlar arxivlanadi. Tarix saqlanadi.' : action.teacherId ? 'O‘qituvchi bugundan almashtiriladi. Oldingi biriktirish tarixi saqlanadi.' : 'O‘qituvchi biriktiruvi yakunlanadi.'}</p><ul>{action.groups.map(g => <li key={g.id}>{g.type==='LEVEL_GROUP'?g.name:g.code}</li>)}</ul>{error && <p className="alert error">{error}</p>}<footer><UiButton disabled={saving} className="ss-secondary" onClick={() => setAction(null)}>Bekor qilish</UiButton><UiButton disabled={saving} className="ss-primary" onClick={() => void save({ groups: action.groups.map(g => ({ id: g.id, version: g.version })), ...action.archive ? { archive: true } : { teacherId: action.teacherId } })}>{saving ? 'Saqlanmoqda…' : 'Tasdiqlash'}</UiButton></footer></Dialog>}
 {cancel&&<UnusedGroupDelete cancel id={cancel.id} version={cancel.version} onClose={()=>setCancel(null)} onSaved={()=>{setCancel(null);setSelected([]);setOpened('');setDetails({});setRevision(v=>v+1);}}/>}{remove&&<UnusedGroupDelete id={remove.id} version={remove.version} onClose={()=>setRemove(null)} onSaved={()=>{setRemove(null);setOpened('');setDetails({});setSelected([]);setRevision(v=>v+1)}}/>}
 {edit && meta && <GroupEdit group={edit} rooms={meta.rooms} busy={saving} error={error} close={() => setEdit(null)} save={save}/>}
 {schedule && <DirectorySchedule group={schedule} close={() => setSchedule(null)}/>}
 {board && <DirectoryBoard group={board} close={() => setBoard(null)}/>}
 {history && <DirectoryHistory group={history} close={() => setHistory(null)}/>}
 {showExport && <Dialog title="Guruhlarni eksport qilish" className="cg-dialog gd-action-dialog school-settings settings-design" onClose={() => setShowExport(false)}><p>{selected.length ? selected.length + ' ta tanlangan guruh' : filter.view==='TABLE'?data?.total+' ta joriy filtrdagi guruh':'Joriy filtrdagi guruhlar'} · o‘quvchilar ro‘yxati bilan Excel (.xlsx).</p><p className="ss-help">Bir eksportda 100 tagacha guruh, 5000 tagacha a’zolik.</p>{error && <p className="alert error">{error}</p>}<footer><UiButton disabled={saving} className="ss-secondary" onClick={() => setShowExport(false)}>Bekor qilish</UiButton><UiButton disabled={saving} className="ss-primary" onClick={() => void download(selected)}>{saving ? 'Tayyorlanmoqda…' : 'Yuklab olish'}</UiButton></footer></Dialog>}
 {showLoad && data && <LoadSettings value={data.load} close={() => setShowLoad(false)} saved={() => { setShowLoad(false); setRevision(v => v + 1); }}/>}
 {printData && <div className="gd-print-data" aria-hidden="true">{printData.groups.map(g => <section key={g.id}><h1>{g.subject.name} · {g.name}</h1><p>{g.code} · {g.teacher ? dirName(g.teacher) : 'O‘qituvchi tanlanmagan'} · {g.startDate} — {g.endDate}</p><UiTable kind="default"><thead><UiTableRow><UiTableHeadCell>№</UiTableHeadCell><UiTableHeadCell>O‘quvchi</UiTableHeadCell><UiTableHeadCell>Sinf</UiTableHeadCell><UiTableHeadCell>Sana: ______</UiTableHeadCell><UiTableHeadCell>Davomat</UiTableHeadCell></UiTableRow></thead><tbody>{g.students?.map((s, i) => <UiTableRow key={s.id}><UiTableCell>{i + 1}</UiTableCell><UiTableCell>{dirName(s)}</UiTableCell><UiTableCell>{s.classCode}</UiTableCell><UiTableCell /><UiTableCell /></UiTableRow>)}</tbody></UiTable></section>)}</div>}
 </div>;
}
function GroupEdit({ group, rooms, busy, error, close, save }: {
    group: DirGroup;
    rooms: DirMeta['rooms'];
    busy: boolean;
    error: string;
    close: () => void;
    save: (b: unknown) => Promise<void>;
}) { const [capacity, setCapacity] = useState(group.capacity), [roomId, setRoom] = useState(group.roomId ?? ''); return <Dialog title="Sig‘im va xona" className="cg-dialog gd-action-dialog school-settings settings-design" onClose={() => !busy && close()}><p>{group.name}</p><form onSubmit={e => { e.preventDefault(); void save({ groups: [{ id: group.id, version: group.version }], ...(!group.capacityManaged?{capacity}:{}), roomId: roomId || null }); }}><label>Guruh sig‘imi{group.capacityManaged&&<small>Daraja sahifasida o‘rinlarni taqsimlash orqali hisoblanadi.</small>}<NumberInput disabled={busy||group.capacityManaged} required  min={Math.max(0, group.count)} max={500} value={capacity} onChange={e => setCapacity(Number(e.target.value))}/></label><label>Xona<UiSelect value={roomId} onChange={e => setRoom(e.target.value)}><option value="">Tanlanmagan</option>{rooms.map(r => <option key={r.id} value={r.id} disabled={r.capacity < capacity}>{r.code} · {r.capacity} o‘rin</option>)}</UiSelect></label><p className="ss-help">Xona guruh uchun asosiy xona sifatida saqlanadi. Avvalgi dars jadvalidagi xonalar o‘zgarmaydi.</p>{error && <p className="alert error">{error}</p>}<footer><UiButton type="button" className="ss-secondary" disabled={busy} onClick={close}>Bekor qilish</UiButton><UiButton className="ss-primary" disabled={busy}>Saqlash</UiButton></footer></form></Dialog>; }
function DirectoryHistory({ group, close }: {
    group: DirGroup;
    close: () => void;
}) { type R = {
    id: string;
    date: string;
    kind: string;
    student?: DirStudent;
    from: string | null;
    to: string | null;
    actorName: string;
}; const [q, setQ] = useState(''), [page, setPage] = useState(1), [pageSize,setPageSize]=useState(25), [cancel,setCancel]=useState<DirGroup|null>(null), [data, setData] = useState<{
    items: R[];
    total: number;
} | null>(null), [error, setError] = useState(''); useEffect(() => { const c = new AbortController(); setData(null); const t = setTimeout(() => api<{
    items: R[];
    total: number;
}>('/group-directory/' + group.id + '/history', { ...post({ q, page }), signal: c.signal }).then(setData).catch(e => { if (!c.signal.aborted)
    setError(message(e)); }), 250); return () => { c.abort(); clearTimeout(t); }; }, [group.id, q, page]); return <Dialog title="A’zolik tarixi" className="cg-dialog cg-history-dialog school-settings settings-design" onClose={close}><p>{group.name}</p><UiInput aria-label="A’zolik tarixidan qidirish" maxLength={100} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="O‘quvchi ismi yoki kodi bo‘yicha qidirish…"/>{error && <p className="alert error">{error}</p>}<div data-ui="table-scroll" className="gd-table-scroll"><UiTable kind="default" scroll={false} className="gd-table"><thead><UiTableRow><UiTableHeadCell>Sana</UiTableHeadCell><UiTableHeadCell>O‘quvchi</UiTableHeadCell><UiTableHeadCell>Amal</UiTableHeadCell><UiTableHeadCell>Guruh</UiTableHeadCell><UiTableHeadCell>Kim</UiTableHeadCell></UiTableRow></thead><tbody>{data?.items.map(r => <UiTableRow key={r.id}><UiTableCell>{civilDate(r.date)}</UiTableCell><UiTableCell>{r.student ? dirName(r.student) : '—'} <small>{r.student?.studentNo}</small></UiTableCell><UiTableCell>{cgKinds[r.kind] ?? r.kind}</UiTableCell><UiTableCell>{r.from && r.to ? r.from + ' → ' + r.to : r.to ?? r.from ?? '—'}</UiTableCell><UiTableCell>{r.actorName}</UiTableCell></UiTableRow>)}</tbody></UiTable></div>{data && !data.items.length && <p className="gd-empty">Tarix yozuvi yo‘q.</p>}<footer className="gd-history-footer"><span>{data?.total ?? 0} yozuv · tarix o‘zgarmaydi va o‘chirilmaydi</span><UiButton className="ss-secondary" disabled={page === 1 || !data} onClick={() => setPage(p => p - 1)}>‹ Oldingi</UiButton><UiButton className="ss-secondary" disabled={!data || page * 25 >= data.total} onClick={() => setPage(p => p + 1)}>Keyingi ›</UiButton></footer></Dialog>; }
function LoadSettings({ value, close, saved }: {
    value: DirMeta['load'];
    close: () => void;
    saved: () => void;
}) { const [low, setLow] = useState(value.low), [high, setHigh] = useState(value.high), [busy, setBusy] = useState(false), [error, setError] = useState(''); return <Dialog title="Yuklama chegaralari" className="cg-dialog gd-action-dialog school-settings settings-design" onClose={close}><p>Guruhlar soniga qarab belgilanadi; haftalik dars soatlari hisoblanmaydi.</p><form onSubmit={async (e) => { e.preventDefault(); setBusy(true); try {
    await api('/group-directory/load-settings', post({ low, high, version: value.version }));
    saved();
}
catch (e) {
    setError(message(e));
}
finally {
    setBusy(false);
} }}><label>Shu sondan kam — kam yuklama<NumberInput  min={1} max={99} value={low} onChange={e => setLow(Number(e.target.value))}/></label><label>Shu sondan boshlab — yuqori yuklama<NumberInput  min={low + 1} max={100} value={high} onChange={e => setHigh(Number(e.target.value))}/></label>{error && <p className="alert error">{error}</p>}<footer><UiButton className="ss-secondary" type="button" onClick={close}>Bekor qilish</UiButton><UiButton className="ss-primary" disabled={busy}>Saqlash</UiButton></footer></form></Dialog>; }
function DirectoryBoard({ group, close }: {
    group: DirGroup;
    close: () => void;
}) { const [data, setData] = useState<{
    groups: DirGroup[];
} | null>(null), [error, setError] = useState(''); useEffect(() => { const c = new AbortController(); api<{
    groups: DirGroup[];
}>('/group-directory/' + group.id + '/board', { ...post({}), signal: c.signal }).then(d => { if (!c.signal.aborted)
    setData(d); }).catch(e => { if (!c.signal.aborted)
    setError(message(e)); }); return () => c.abort(); }, [group.id]); return <Dialog title={group.subject.name + ' · ' + group.classes.map(c => c.code).join(', ')} className="cg-dialog gd-board-dialog school-settings settings-design" onClose={close}>{error && <p className="alert error">{error}</p>}{!data && !error && <p>Yuklanmoqda…</p>}<div className="gd-read-board">{data?.groups.map(g => <section key={g.id}><h3>{g.name}</h3><p>{g.count} / {g.capacity} · {g.teacher ? dirName(g.teacher) : 'O‘qituvchi tanlanmagan'}</p><ol>{g.students?.map(s => <li key={s.id}>{dirName(s)} <small>{s.studentNo}</small></li>)}</ol></section>)}</div><footer><UiButton className="ss-secondary" onClick={close}>Yopish</UiButton></footer></Dialog>; }
function DirectorySchedule({ group, close }: {
    group: DirGroup;
    close: () => void;
}) { type Lesson = {
    id: string;
    startDate: string;
    endDate: string;
    termId: string | null;
    slot: {
        weekday: number;
        ordinal: number;
        startMinute: number;
        endMinute: number;
    };
    teacher: {
        id: string;
        firstName: string;
        lastName: string;
    };
    room: {
        code: string;
    };
}; const [data, setData] = useState<{
    items: Lesson[];
    yearId: string;
} | null>(null), [error, setError] = useState(''); useEffect(() => { const c = new AbortController(); api<{
    items: Lesson[];
    yearId: string;
}>('/group-directory/' + group.id + '/schedule', { ...post({}), signal: c.signal }).then(d => { if (!c.signal.aborted)
    setData(d); }).catch(e => { if (!c.signal.aborted)
    setError(message(e)); }); return () => c.abort(); }, [group.id]); const time = (v: number) => String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); return <Dialog title="Guruh jadvali" className="cg-dialog cg-history-dialog school-settings settings-design" onClose={close}><p>{group.name}</p>{error && <p className="alert error">{error}</p>}<div data-ui="table-scroll" className="gd-table-scroll"><UiTable kind="default" scroll={false} className="gd-table"><thead><UiTableRow><UiTableHeadCell>Kun</UiTableHeadCell><UiTableHeadCell>Dars</UiTableHeadCell><UiTableHeadCell>Vaqt</UiTableHeadCell><UiTableHeadCell>O‘qituvchi</UiTableHeadCell><UiTableHeadCell>Xona</UiTableHeadCell><UiTableHeadCell>Davr</UiTableHeadCell></UiTableRow></thead><tbody>{data?.items.map(l => <UiTableRow key={l.id}><UiTableCell>{['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'][l.slot.weekday]}</UiTableCell><UiTableCell>{l.slot.ordinal}</UiTableCell><UiTableCell>{time(l.slot.startMinute)}–{time(l.slot.endMinute)}</UiTableCell><UiTableCell>{dirName(l.teacher)}</UiTableCell><UiTableCell>{l.room.code}</UiTableCell><UiTableCell>{civilDate(l.startDate)}–{civilDate(l.endDate)}</UiTableCell></UiTableRow>)}</tbody></UiTable></div>{data && !data.items.length && <p className="gd-empty">Bu guruhga hali dars biriktirilmagan.</p>}<footer><UiButton className="ss-secondary" onClick={close}>Yopish</UiButton></footer></Dialog>; }
