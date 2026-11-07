'use client';
import {DisciplineQuick} from './discipline-quick';
import { NumberInput } from './number-input';
import { FormEvent, useEffect, useState } from 'react';
import { LockKeyhole, MessageSquare, Plus, Save, ShieldCheck, BookOpen, History, CalendarX2 } from 'lucide-react';
import { api } from '@/lib/api';
import { civilDate } from '@/lib/academic';
import { actionNames } from '@/lib/audit';
import { JournalDetail, JournalMark, attendanceNames, journalName, markNames } from '@/lib/journal';
import { Button } from './button';
import { Dialog, Pagination } from './student-controls';
import s from './electronic-journal.module.css';
type Draft = {
    studentId: string;
    score: string;
    status: string;
    comment: string;
    visibleComment: boolean;
    version: number;
};
const errorText = (e: unknown) => e instanceof Error ? e.message : 'Amal bajarilmadi.';
export function JournalEditor({ id, onClose, onSaved, attendanceOnly = false, startWithAssessment=false }: {
    id: string;
    onClose: () => void;
    onSaved: () => void;
    attendanceOnly?: boolean;
    startWithAssessment?:boolean;
}) {
    const [history, setHistory] = useState<{
        id: string;
        actorName: string;
        action: string;
        createdAt: string;
        reason: string | null;
        after: {
            marks?: {
                studentId: string;
                before: {
                    score: number | null;
                } | null;
                after: {
                    score: number | null;
                    status: string;
                };
            }[];
        };
    }[] | null>(null);
    const [data, setData] = useState<JournalDetail | null>(null), [page, setPage] = useState(1), [assessmentId, setAssessmentId] = useState(''), [draft, setDraft] = useState<Record<string, Draft>>({}), [attendance, setAttendance] = useState<Record<string, string>>({}), [topic, setTopic] = useState(''), [homework,setHomework]=useState(''), [note, setNote] = useState(''), [reason, setReason] = useState(''), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [commentId, setCommentId] = useState(''), [newWork, setNewWork] = useState(startWithAssessment), [typeCode,setTypeCode]=useState('NI'), [kind, setKind] = useState('CONTROL'), [workName, setWorkName] = useState(''), [rootId, setRootId] = useState(''), [grant, setGrant] = useState(false), [minutes, setMinutes] = useState(60), [grantReason, setGrantReason] = useState('');
    function fill(d: JournalDetail, selected = assessmentId) { const current = d.assessments.find(x => x.id === selected)?.id || d.assessments[0]?.id || ''; setData(d); setAssessmentId(current); const type=d.gradingSettings?.types.find(t=>t.group==='CONTROL');if(type){setTypeCode(type.code);setKind(type.group);} setTopic(d.lesson.topic); setHomework(d.lesson.homework||''); setNote(d.lesson.privateNote); setDraft(Object.fromEntries(d.students.map(p => { const m = d.marks.find(x => x.assessmentId === current && x.studentId === p.id); return [p.id, { studentId: p.id, score: m?.score?.toString() ?? '', status: m?.status || 'PENDING', comment: m?.comment || '', visibleComment: m?.visibleComment || false, version: m?.version ?? -1 }]; }))); setAttendance(Object.fromEntries(d.students.map(p => [p.id, p.attendance || 'UNKNOWN']))); setDirty(false); setReason(''); }
    async function load(p = page, selected = assessmentId) { const d = await api<JournalDetail>('/journal/lessons/' + id + '?page=' + p); fill(d, selected); }
    useEffect(() => { const controller = new AbortController(); api<JournalDetail>('/journal/lessons/' + id + '?page=' + page, { signal: controller.signal }).then(d => { if (!controller.signal.aborted)
        fill(d); }).catch(e => { if (!controller.signal.aborted)
        setError(errorText(e)); }); return () => controller.abort(); }, [id, page]);
    useEffect(() => { if (!dirty)
        return; const leave = (e: BeforeUnloadEvent) => { e.preventDefault(); }; window.addEventListener('beforeunload', leave); return () => window.removeEventListener('beforeunload', leave); }, [dirty]);
    useEffect(()=>{if(!data?.editable||!data.access.staffId)return;const serverNow=Date.parse(data.serverNow);const todayCutoff=Date.parse(data.correctionUntil||new Date(Date.parse(data.lesson.date.slice(0,10)+'T00:00:00+05:00')+4*86400000).toISOString());const grants=data.grants.filter(g=>g.userId===data.teacherUserId).map(g=>Date.parse(g.expiresAt));const until=Math.max(todayCutoff,...grants);const timer=setTimeout(()=>setData(previous=>previous?{...previous,editable:false,lockMessage:'Jurnal oynasi yopildi. Kiritilgan ma’lumot saqlanmadi; vaqtli ruxsat so‘rang.'}:previous),Math.max(0,until-serverNow));return()=>clearTimeout(timer)},[data?.serverNow,data?.editable]);
    function mayLeave() { return !dirty || window.confirm('Saqlanmagan o‘zgarishlar bor. Ularni bekor qilasizmi?'); }
    function changeStudent(studentId: string, patch: Partial<Draft>) { setDraft(x => ({ ...x, [studentId]: { ...x[studentId], ...patch } })); setDirty(true); }
    function selectAssessment(next: string) { if (!data || !mayLeave())
        return; fill(data, next); setCommentId(''); }
    function changedMark(d: Draft, m: JournalMark | undefined) { return d.score !== (m?.score?.toString() ?? '') || d.status !== (m?.status || 'PENDING') || d.comment !== (m?.comment || '') || d.visibleComment !== (m?.visibleComment || false); }
    async function save(e: FormEvent) {
        e.preventDefault();
        if (!data)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const marks = Object.values(draft).filter(d => changedMark(d, data.marks.find(m => m.studentId === d.studentId && m.assessmentId === assessmentId))).map(d => { if (d.status === 'SCORED' && (d.score === '' || !/^\d{1,3}$/.test(d.score) || Number(d.score) > 100))
                throw Error('Ball 0–100 oralig‘idagi butun son bo‘lsin.'); return { ...d, score: d.status === 'SCORED' ? Number(d.score) : null }; });
            const attendanceChanges = data.students.filter(p => attendance[p.id] !== p.attendance).map(p => ({ studentId: p.id, attendance: attendance[p.id], attendanceNote: p.attendanceNote || '' }));
            await api('/journal/lessons/' + id + '/save', { method: 'POST', body: JSON.stringify({ version: data.lesson.version, assessmentId, topic, homework, privateNote: note, marks, attendance: attendanceChanges, ...(reason.trim() ? { reason: reason.trim() } : {}) }) });
            await load();
            setNotice('Saqlandi. O‘zgarishlar jurnalga yozildi.');
            onSaved();
        }
        catch (e) {
            setError(errorText(e));
        }
        finally {
            setBusy(false);
        }
    }
    async function createAssessment() { if (!data || !mayLeave())
        return; setBusy(true); setError(''); try {
        const row = await api<{
            id: string;
        }>('/journal/lessons/' + id + '/assessments', { method: 'POST', body: JSON.stringify({ version: data.lesson.version, kind,typeCode, name: workName, ...(rootId ? { rootId } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) }) });
        await load(page, row.id);
        setNewWork(false);
        setWorkName('');
        setRootId('');
        onSaved();
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    async function createGrant() { if (!data?.teacherUserId)
        return; setBusy(true); setError(''); try {
        await api('/journal/lessons/' + id + '/grants', { method: 'POST', body: JSON.stringify({ userId: data.teacherUserId, expiresAt: new Date(Date.now() + minutes * 60000).toISOString(), reason: grantReason }) });
        await load();
        setGrant(false);
        setNotice('Vaqtli ruxsat berildi.');
        onSaved();
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    async function showHistory() { if (history) {
        setHistory(null);
        return;
    } setBusy(true); setError(''); try {
        setHistory((await api<{
            items: NonNullable<typeof history>;
        }>('/journal/lessons/' + id + '/history')).items);
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    async function cancelLesson() { if (!data || reason.trim().length < 5) {
        setError('Bekor qilish sababini kiriting (kamida 5 belgi).');
        return;
    } if (!window.confirm('Shu sanali dars bekor qilinsinmi? Baholar tarixda qoladi, hisoblashdan chiqariladi.'))
        return; setBusy(true); setError(''); try {
        await api('/journal/lessons/' + id + '/cancel', { method: 'POST', body: JSON.stringify({ version: data.lesson.version, reason }) });
        await load();
        setNotice('Sanali dars bekor qilindi. Baholar va tarix saqlandi.');
        onSaved();
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    const examId=data?.assessments.find(a=>a.id===assessmentId)?.examId;
    return <Dialog title={attendanceOnly ? 'Dars davomati' : 'Darsni baholash'} className={'journal-editor' + (attendanceOnly ? '' : ' ' + s.editor)} onClose={() => { if (!busy && mayLeave())
        onClose(); }}>
  {error && <p role="alert" className="alert error">{error}</p>}{notice && <p role="status" className="alert success">{notice}</p>}
  {!data ? <p className="muted">Dars ma’lumotlari yuklanmoqda…</p> : <>
   <p className="muted journal-editor-meta">{data.lesson.scopeName} · {data.lesson.subjectName}<br />{civilDate(data.lesson.date)} · {data.lesson.ordinal}-dars · {data.lesson.teacherName}</p>
   <div className={'journal-lock ' + (data.editable ? 'open' : 'closed')}><LockKeyhole size={15}/><span>{!data.editable ? data.lockMessage : data.grants.length ? 'Vaqtli ruxsat mavjud · server saqlashda qayta tekshiradi' : data.access.staffId ? `Bahoni tuzatish: darsdan keyin ${data.gradingSettings?.correctionDays??3} kun ichida` : 'Ma’mur tuzatishi · yopiq sanada sabab majburiy'}</span></div>
   <form onSubmit={save} aria-busy={busy}>
    <fieldset disabled={!data.editable || busy} className="journal-fieldset">
     <label>Uy vazifasi<textarea aria-label="Uy vazifasi" maxLength={1000} value={homework} onChange={e=>{setHomework(e.target.value);setDirty(true);}} placeholder="Uyga berilgan topshiriq"/></label>
     <label>Dars mavzusi<input maxLength={500} value={topic} onChange={e => { setTopic(e.target.value); setDirty(true); }} placeholder="O‘tilgan dars mavzusini kiriting"/></label>
     {!attendanceOnly && <div className="journal-work-row"><label>Baholash ishi<select value={assessmentId} onChange={e => selectAssessment(e.target.value)}>{data.assessments.map(a => <option value={a.id} key={a.id}>{a.name}{a.rootId ? ' · qayta topshirish' : ''}</option>)}</select></label><Button type="button" secondary onClick={() => setNewWork(!newWork)} title="Nazorat yoki qayta topshirish qo‘shish"><Plus size={16}/></Button></div>}
     {newWork && !attendanceOnly && <div className="journal-inset"><h3>Baholash ishini yaratish</h3><label>Turi<select value={typeCode} onChange={e=>{setTypeCode(e.target.value);setKind(data.gradingSettings?.types.find(t=>t.code===e.target.value)?.group||'CONTROL');setRootId('');}}>{(data.gradingSettings?.types||[{code:'NI',name:'Nazorat ishi',group:'CONTROL'},{code:'KN',name:'Kundalik baho',group:'CURRENT'}]).filter(t=>t.group!=='FINAL').map(t=><option value={t.code} key={t.code}>{t.name}</option>)}</select></label><label>Nomi<input value={workName} maxLength={150} onChange={e => setWorkName(e.target.value)} placeholder="Masalan: Tenglamalar bo‘yicha nazorat"/></label><label>Qayta topshirish<select value={rootId} onChange={e => setRootId(e.target.value)}><option value="">Yangi ish</option>{data.retakeRoots?.filter(x => x.kind === kind).map(x => <option value={x.id} key={x.id}>{x.name} · {x.id.slice(0, 6)}</option>)}</select></label><Button type="button" disabled={busy || !workName.trim()} onClick={createAssessment}>Ishni yaratish</Button><small>Asosiy ishning oldingi urinishlari tarixda qoladi.</small></div>}
     {examId&&<p className="alert info">Bu baholar Imtihonlar bo‘limida direktor tasdig‘i orqali boshqariladi. Davomat va dars mavzusini shu yerda yuritishingiz mumkin.</p>}
     <div className="journal-roster-heading"><strong>O‘quvchilar</strong><span className="muted">{data.total} ta · 0–100 ball</span></div>
     <div className="journal-editor-roster">{data.students.map(p => <div className="journal-grade-row" key={p.id}><div><strong>{journalName(p)}{p.status==='PROBATION'&&<small className="status-pill">Sinovda</small>}</strong><small>{p.studentNo} · {p.classCode}</small><DisciplineQuick studentId={p.id} classCode={p.classCode} lessonId={id} date={data.lesson.date.slice(0,10)}/>{!data.editable&&draft[p.id]?.status!=='SCORED'&&<small>{markNames[draft[p.id]?.status||'PENDING']}</small>}{!data.editable&&draft[p.id]?.comment&&<small>{draft[p.id].comment}</small>}</div><select aria-label={journalName(p) + ' davomati'} title="Davomat" value={attendance[p.id]} onChange={e => { setAttendance(x => ({ ...x, [p.id]: e.target.value })); setDirty(true); }}>{Object.entries(attendanceNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>{!attendanceOnly && <><input data-journal-score onKeyDown={e=>{if(e.key!=='Enter'||e.nativeEvent.isComposing)return;e.preventDefault();const inputs=Array.from(e.currentTarget.closest('.journal-editor-roster')?.querySelectorAll<HTMLInputElement>('input[data-journal-score]:not(:disabled)')||[]);const index=inputs.indexOf(e.currentTarget);const next=inputs[index+1];if(next){next.focus();next.select()}else e.currentTarget.closest('form')?.querySelector<HTMLTextAreaElement>('textarea[data-journal-reason]')?.focus()}} aria-label={journalName(p) + ' bahosi'} type="number" inputMode="numeric" min={0} max={100} step={1} placeholder="—" value={draft[p.id]?.score ?? ''} disabled={!!examId || draft[p.id]?.status === 'VOIDED' || draft[p.id]?.status === 'NOT_SUBMITTED'} onChange={e => changeStudent(p.id, { score: e.target.value, status: e.target.value === '' ? 'PENDING' : 'SCORED' })}/><button type="button" className={'icon-button ' + (commentId === p.id ? 'active' : '')} disabled={!!examId} aria-label={journalName(p) + ' izohi va holati'} title="Izoh va holat" onClick={() => setCommentId(commentId === p.id ? '' : p.id)}><MessageSquare size={16}/></button>{commentId === p.id && <div className="journal-student-comment"><label>Holat<select value={draft[p.id]?.status} onChange={e => changeStudent(p.id, { status: e.target.value, score: e.target.value === 'SCORED' ? draft[p.id].score : '' })}>{Object.entries(markNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>Shu o‘quvchining bahosiga izoh<textarea maxLength={500} value={draft[p.id]?.comment || ''} onChange={e => changeStudent(p.id, { comment: e.target.value })} placeholder="Bahoga qisqa tushuntirish"/></label><label className="journal-checkbox"><input type="checkbox" checked={draft[p.id]?.visibleComment || false} onChange={e => changeStudent(p.id, { visibleComment: e.target.checked })}/>O‘quvchi va tasdiqlangan ota-onasiga ko‘rinsin</label></div>}</>}</div>)}</div>
     {!data.students.length && <p className="muted">Shu sanada darsga biriktirilgan o‘quvchi yo‘q.</p>}
     {!attendanceOnly && <label>O‘qituvchining shaxsiy qaydi<textarea maxLength={1000} value={note} onChange={e => { setNote(e.target.value); setDirty(true); }} placeholder="Ota-ona va o‘quvchiga ko‘rinmaydi"/></label>}
     <label>O‘zgartirish sababi<textarea data-journal-reason minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="3 kun ichida raqamli ballni tuzatishda shart emas. Bekor qilish yoki boshqa maydon tuzatilsa, sabab kiriting."/></label>
    </fieldset>
    <div className="journal-savebar"><span role="status" className="muted">{dirty ? 'Saqlanmagan o‘zgarishlar bor' : 'Barcha ma’lumotlar saqlangan'}</span><Button type="submit" disabled={busy || !data.editable || !dirty}><Save size={16}/>{busy ? 'Saqlanmoqda…' : 'Saqlash'}</Button></div>
   </form>
   <Pagination total={data.total} count={data.students.length} index={page} busy={busy} previous={page > 1 ? () => { if (mayLeave())
            setPage(page - 1); } : undefined} next={data.hasNext ? () => { if (mayLeave())
            setPage(page + 1); } : undefined}/>
   {data.access.reopen && <section className="journal-grant-section"><Button type="button" secondary onClick={() => setGrant(!grant)} disabled={!data.teacherUserId || busy || dirty}><ShieldCheck size={16}/>Vaqtli ruxsat berish</Button>{!data.teacherUserId && <small>Avval o‘qituvchiga akkaunt yarating.</small>}{grant && <div className="journal-inset"><label>Ruxsat davomiyligi (daqiqa)<NumberInput  min={1} max={1440} value={minutes} onChange={e => setMinutes(Number(e.target.value))}/></label><label>Sabab<textarea minLength={5} maxLength={300} value={grantReason} onChange={e => setGrantReason(e.target.value)}/></label><p className="muted">Faqat shu dars, uning baholari va davomati uchun. Yopilgan chorak alohida qayta ochiladi.</p><Button type="button" disabled={busy || grantReason.trim().length < 5 || minutes < 1 || minutes > 1440} onClick={createGrant}>Ruxsatni tasdiqlash</Button></div>}</section>}
   <section className="journal-history"><div className="journal-actions"><Button type="button" secondary disabled={busy || dirty} onClick={showHistory}><History size={16}/>Dars tarixi</Button>{data.access.correct && data.editable && <Button type="button" secondary disabled={busy || dirty} onClick={cancelLesson}><CalendarX2 size={16}/>Sanali darsni bekor qilish</Button>}</div>{history && <div className="journal-policy-list">{history.map(h => <div key={h.id}><strong>{actionNames[h.action] || 'Jurnal o‘zgardi'}</strong><small>{h.actorName} · {new Intl.DateTimeFormat('uz-UZ', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }).format(new Date(h.createdAt))}</small>{h.reason && <p>{h.reason}</p>}{h.after?.marks?.map(m => <small key={m.studentId}>{data.students.find(p => p.id === m.studentId) ? journalName(data.students.find(p => p.id === m.studentId)!) : 'O‘quvchi'}: {m.before?.score ?? '—'} → {m.after.status === 'SCORED' ? m.after.score : markNames[m.after.status]}</small>)}</div>)}</div>}</section>
   <p className="journal-footnote"><BookOpen size={14}/>Bo‘sh katak va kelmaganlik avtomatik nol ballga aylanmaydi.</p>
  </>}
 </Dialog>;
}
