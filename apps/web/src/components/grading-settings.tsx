'use client';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, Calculator, Pencil, ShieldCheck, X } from 'lucide-react';
import { api } from '@/lib/api';
import { AcademicRecord, civilDate } from '@/lib/academic';
import { GradingPolicy, JournalCatalog } from '@/lib/journal';
import { Button } from './button';
import { catalog as readCatalog } from './student-controls';
const sameScope = (a: GradingPolicy, b: GradingPolicy) => a.academicYearId === b.academicYearId && a.subjectId === b.subjectId && a.classId === b.classId && a.effectiveFrom === b.effectiveFrom;
export function GradingSettings() {
    const form = useRef<HTMLFormElement>(null);
    const [data, setData] = useState<JournalCatalog | null>(null), [year, setYear] = useState(''), [subject, setSubject] = useState(''), [classes, setClasses] = useState<AcademicRecord[]>([]), [subjects, setSubjects] = useState<AcademicRecord[]>([]), [classId, setClassId] = useState(''), [term, setTerm] = useState(''), [minimum, setMinimum] = useState(''), [rounding, setRounding] = useState('INTEGER'), [precision, setPrecision] = useState('EXACT'), [retake, setRetake] = useState('LAST'), [reason, setReason] = useState(''), [policies, setPolicies] = useState<GradingPolicy[]>([]), [editing, setEditing] = useState<GradingPolicy | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [revision, setRevision] = useState(0);
    useEffect(() => {
        const c = new AbortController(); setError('');
        Promise.all([api<JournalCatalog>('/journal/catalog' + (year ? '?academicYearId=' + year : ''), { signal: c.signal }), readCatalog<AcademicRecord>('/academic/subjects', c.signal)]).then(([d, s]) => {
            if (c.signal.aborted) return;
            setData(d); setSubjects(s); if (!year && d.yearId) setYear(d.yearId);
            setTerm(previous => d.terms.some(x => x.id === previous) ? previous : d.terms.find(t => t.status === 'OPEN')?.id || d.terms[0]?.id || '');
            if (!subject) setSubject(s[0]?.id || '');
        }).catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Sozlamalar ochilmadi.'); });
        return () => c.abort();
    }, [year]);
    useEffect(() => {
        if (!year) return;
        const c = new AbortController(); setPolicies([]);
        Promise.all([readCatalog<AcademicRecord>('/academic/classes?yearId=' + year, c.signal), api<{ items: GradingPolicy[] }>('/journal/policies?academicYearId=' + year, { signal: c.signal })]).then(([candidates, p]) => {
            if (c.signal.aborted) return; setClasses(candidates); setPolicies(p.items);
        }).catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Yuklanmadi.'); });
        return () => c.abort();
    }, [year, revision]);
    function edit(p: GradingPolicy) {
        const selected = data?.terms.find(t => t.startDate.slice(0, 10) === p.effectiveFrom.slice(0, 10));
        if (!selected) { setError('Siyosatning amal qilish choragi topilmadi. Ma’lumotni yangilang.'); return; }
        setEditing(p); setSubject(p.subjectId); setClassId(p.classId || ''); setTerm(selected.id);
        setMinimum(String(p.minimumCount)); setRounding(p.rounding); setPrecision(p.annualPrecision); setRetake(p.retake); setReason(''); setError(''); setNotice('');
        form.current?.scrollIntoView({ block: 'start' });
        form.current?.querySelector<HTMLInputElement>('input[name="minimumCount"]')?.focus({ preventScroll: true });
    }
    function cancelEdit() { setEditing(null); setReason(''); setMinimum(''); setError(''); }
    async function save(e: React.FormEvent) {
        e.preventDefault(); if (busy) return; setBusy(true); setError(''); setNotice('');
        try {
            const date = data?.terms.find(t => t.id === term)?.startDate.slice(0, 10);
            if (!date) throw Error('Chorakni tanlang.');
            await api('/journal/policies', { method: 'POST', body: JSON.stringify({ academicYearId: year, subjectId: subject, ...(classId ? { classId } : {}), effectiveFrom: date, minimumCount: Number(minimum), rounding, annualPrecision: precision, retake, reason, ...(editing ? { replacesId: editing.id } : {}) }) });
            setNotice(editing ? 'Tahrir yangi versiya sifatida saqlandi. Oldingi siyosat va yopilgan chorak natijalari saqlandi.' : 'Baholash siyosatining yangi versiyasi tasdiqlandi.');
            setEditing(null); setReason(''); setMinimum(''); setRevision(x => x + 1);
        } catch (e) { setError(e instanceof Error ? e.message : 'Saqlanmadi.'); }
        finally { setBusy(false); }
    }
    return <>
        <section className="card grading-settings">
            <div className="card-heading"><div><h2>Baholash siyosati</h2><p className="muted">100 ballik tizim · sozlash va tahrirlash faqat direktor uchun</p></div><Button asChild secondary><a href="/api/journal/policies/guide" target="_blank" rel="noopener noreferrer"><BookOpen size={17}/>Qo‘llanma · PDF</a></Button></div>
            <p className="journal-hint">Avval qo‘llanmadagi misollarni ko‘rib chiqing. Har bir fan uchun barcha sinflarga umumiy qoida yaratishingiz mumkin; tanlangan sinfning alohida qoidasi ustun turadi.</p>
            {error && <p className="alert error" role="alert">{error}</p>}{notice && <p className="alert success" role="status">{notice}</p>}
            <form ref={form} id="grading-policy-form" onSubmit={save} aria-busy={busy}>
                {editing && <div className="grading-edit-banner" role="status"><Pencil size={17}/><span><strong>Siyosatni tahrirlash · {editing.id.slice(0, 8)}</strong><small>O‘quv yili, fan va sinf qamrovi saqlanadi. Tasdiqlaganda yangi versiya yaratiladi.</small></span><button type="button" className="icon-button" disabled={busy} onClick={cancelEdit} aria-label="Siyosat tahririni bekor qilish"><X size={17}/></button></div>}
                <fieldset className="journal-fieldset" disabled={busy || !data?.access.manage}>
                    <div className="journal-policy-grid">
                        <label>O‘quv yili<select value={year} disabled={!!editing} onChange={e => { setYear(e.target.value); setClassId(''); }} required>{data?.years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
                        <label>Fan<select value={subject} disabled={!!editing} onChange={e => setSubject(e.target.value)} required>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                        <label>Sinf bo‘yicha qoida<select value={classId} disabled={!!editing} onChange={e => setClassId(e.target.value)}><option value="">Shu fandagi barcha sinflar</option>{classes.map(c => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label>
                        <label>Qaysi chorakdan amal qiladi?<select required value={term} onChange={e => setTerm(e.target.value)}>{data?.terms.map(t => <option key={t.id} value={t.id}>{t.name} · {civilDate(t.startDate)}{t.status === 'CLOSED' ? ' · yopilgan' : ''}</option>)}</select></label>
                        <label>Chorakdagi minimal baholar soni<input name="minimumCount" required min={1} max={100} step={1} type="number" value={minimum} onChange={e => setMinimum(e.target.value)} placeholder="Maktab qoidasiga ko‘ra kiriting"/></label>
                        <label>Yakuniy ballni yaxlitlash<select value={rounding} onChange={e => setRounding(e.target.value)}><option value="INTEGER">Butun songa · 87.5 → 88</option><option value="ONE_DECIMAL">1 kasrgacha · 87.55 → 87.6</option></select></label>
                        <label>Yillik hisoblash manbasi<select value={precision} onChange={e => setPrecision(e.target.value)}><option value="EXACT">Choraklarning aniq qiymatlari</option><option value="ROUNDED">Choraklarning yaxlitlangan baholari</option></select></label>
                        <label>Qayta topshirishda<select value={retake} onChange={e => setRetake(e.target.value)}><option value="LAST">Oxirgi faol urinish</option><option value="BEST">Eng yaxshi faol urinish</option></select></label>
                    </div>
                    <label>Tasdiqlash / o‘zgartirish sababi<textarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="Maktab tasdiqlagan baholash qoidasini qayd eting"/></label>
                    <div className="journal-actions">{editing && <Button secondary type="button" onClick={cancelEdit}>Bekor qilish</Button>}<Button disabled={!subject || !year || !term}><ShieldCheck size={16}/>{busy ? 'Saqlanmoqda…' : editing ? 'Tahrirni yangi versiya sifatida saqlash' : 'Formulani tasdiqlash va saqlash'}</Button></div>
                    <small>Ochiq chorak natijalari yangi qoida asosida hisoblanadi. Yopilgan chorak natijalari qayta ochilmaguncha o‘zgarmaydi.</small>
                </fieldset>
            </form>
        </section>
        <section className="card"><div className="card-heading"><div><h2>Saqlangan formula versiyalari</h2><p className="muted">Qalam belgisini bosib sozlamalarni formaga oling. Oldingi versiyalar tarixda qoladi.</p></div><Calculator size={23}/></div>
            <div className="journal-policy-list">{policies.map((p, index) => {
                const older = policies.slice(0, index).some(newer => sameScope(newer, p));
                return <div key={p.id} className="grading-policy-version"><div><strong>{subjects.find(s => s.id === p.subjectId)?.name || 'Fan'} · {p.classId ? classes.find(c => c.id === p.classId)?.code : 'Barcha sinflar'}</strong><small>{civilDate(p.effectiveFrom)} dan · kamida {p.minimumCount} baho · {p.retake === 'LAST' ? 'oxirgi urinish' : 'eng yaxshi urinish'} · {p.rounding === 'INTEGER' ? 'butun son' : '1 kasr'}</small><small>Versiya: {p.id.slice(0, 8)}{older ? ' · oldingi versiya' : ''}</small></div><button type="button" className="icon-button" disabled={busy || older || !data?.access.manage} onClick={() => edit(p)} title={older ? 'Tarixiy versiya; shu sananing so‘nggi versiyasini tahrirlang' : 'Siyosatni tahrirlash'} aria-label={'Siyosatni tahrirlash · ' + p.id.slice(0, 8)}><Pencil size={17}/></button></div>;
            })}{!policies.length && <p className="muted">Formula hali tasdiqlanmagan. Yakuniy natijalar shakllantirilmaydi.</p>}</div>
        </section>
    </>;
}
