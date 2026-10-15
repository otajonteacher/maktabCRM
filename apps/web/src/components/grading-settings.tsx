'use client';
import { useEffect, useState } from 'react';
import { Calculator, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { AcademicRecord, civilDate } from '@/lib/academic';
import { GradingPolicy, JournalCatalog } from '@/lib/journal';
import { Button } from './button';
import { catalog as readCatalog } from './student-controls';
export function GradingSettings() {
    const [data, setData] = useState<JournalCatalog | null>(null), [year, setYear] = useState(''), [subject, setSubject] = useState(''), [classes, setClasses] = useState<AcademicRecord[]>([]), [subjects, setSubjects] = useState<AcademicRecord[]>([]), [classId, setClassId] = useState(''), [term, setTerm] = useState(''), [minimum, setMinimum] = useState(''), [rounding, setRounding] = useState('INTEGER'), [precision, setPrecision] = useState('EXACT'), [retake, setRetake] = useState('LAST'), [reason, setReason] = useState(''), [policies, setPolicies] = useState<GradingPolicy[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [revision, setRevision] = useState(0);
    useEffect(() => { const c = new AbortController(); setError(''); Promise.all([api<JournalCatalog>('/journal/catalog' + (year ? '?academicYearId=' + year : ''), { signal: c.signal }), readCatalog<AcademicRecord>('/academic/subjects', c.signal)]).then(([d, s]) => { if (c.signal.aborted)
        return; setData(d); setSubjects(s); if (!year && d.yearId)
        setYear(d.yearId); setTerm(previous => d.terms.some(x => x.id === previous) ? previous : d.terms[0]?.id || ''); if (!subject)
        setSubject(s[0]?.id || ''); }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Sozlamalar ochilmadi.'); }); return () => c.abort(); }, [year]);
    useEffect(() => { if (!year)
        return; const c = new AbortController(); Promise.all([readCatalog<AcademicRecord>('/academic/classes?yearId=' + year, c.signal), api<{
            items: GradingPolicy[];
        }>('/journal/policies?academicYearId=' + year, { signal: c.signal })]).then(([candidates, p]) => { if (c.signal.aborted)
        return; setClasses(candidates); setPolicies(p.items); }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Yuklanmadi.'); }); return () => c.abort(); }, [year, revision]);
    async function save(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); setNotice(''); try {
        const date = data?.terms.find(t => t.id === term)?.startDate.slice(0, 10);
        if (!date)
            throw Error('Chorakni tanlang.');
        await api('/journal/policies', { method: 'POST', body: JSON.stringify({ academicYearId: year, subjectId: subject, ...(classId ? { classId } : {}), effectiveFrom: date, minimumCount: Number(minimum), rounding, annualPrecision: precision, retake, reason }) });
        setNotice('Baholash siyosatining yangi versiyasi tasdiqlandi. Yopilgan choraklar saqlandi.');
        setReason('');
        setRevision(x => x + 1);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Saqlanmadi.');
    }
    finally {
        setBusy(false);
    } }
    return <><section className="card grading-settings"><div className="card-heading"><div><h2>Baholash siyosati</h2><p className="muted">Formulani boshqarishning yagona joyi · faqat direktor</p></div><Calculator size={25}/></div><p className="journal-hint">Chorak — barcha faol joriy va nazorat baholarining teng o‘rtachasi. Yil — barcha rejalashtirilgan, yakunlangan choraklar o‘rtachasi. Quyidagi qoidalarni aniq tanlab tasdiqlang.</p>{error && <p className="alert error" role="alert">{error}</p>}{notice && <p className="alert success" role="status">{notice}</p>}<form onSubmit={save} aria-busy={busy}><div className="journal-policy-grid"><label>O‘quv yili<select value={year} onChange={e => { setYear(e.target.value); setClassId(''); }} required>{data?.years.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label><label>Fan<select value={subject} onChange={e => setSubject(e.target.value)} required>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>Sinf bo‘yicha qoida<select value={classId} onChange={e => setClassId(e.target.value)}><option value="">Shu fandagi barcha sinflar</option>{classes.map(c => <option key={c.id} value={c.id}>{c.code}</option>)}</select></label><label>Qaysi chorakdan amal qiladi?<select required value={term} onChange={e => setTerm(e.target.value)}>{data?.terms.map(t => <option key={t.id} value={t.id}>{t.name} · {civilDate(t.startDate)}</option>)}</select></label><label>Chorakdagi minimal baholar soni<input required min={1} max={100} step={1} type="number" value={minimum} onChange={e => setMinimum(e.target.value)} placeholder="Maktab qoidasiga ko‘ra kiriting"/></label><label>Yakuniy ballni yaxlitlash<select value={rounding} onChange={e => setRounding(e.target.value)}><option value="INTEGER">Butun songa · 87.5 → 88</option><option value="ONE_DECIMAL">1 kasrgacha · 87.55 → 87.6</option></select></label><label>Yillik hisoblash manbasi<select value={precision} onChange={e => setPrecision(e.target.value)}><option value="EXACT">Choraklarning aniq qiymatlari</option><option value="ROUNDED">Choraklarning yaxlitlangan baholari</option></select></label><label>Qayta topshirishda<select value={retake} onChange={e => setRetake(e.target.value)}><option value="LAST">Oxirgi faol urinish</option><option value="BEST">Eng yaxshi faol urinish</option></select></label></div><label>Tasdiqlash / o‘zgartirish sababi<textarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} placeholder="Maktab tasdiqlagan baholash qoidasini qayd eting"/></label><div><Button disabled={busy || !subject || !year || !term}><ShieldCheck size={16}/>{busy ? 'Saqlanmoqda…' : 'Formulani tasdiqlash va saqlash'}</Button></div><small>Qoidalar tahrirlab yo‘qotilmaydi: har safar yangi versiya yaratiladi. Yopilgan chorak natijasi qayta ochilmaguncha o‘zgarmaydi.</small></form></section><section className="card"><h2>Saqlangan formula versiyalari</h2><div className="journal-policy-list">{policies.map(p => <div key={p.id}><strong>{subjects.find(s => s.id === p.subjectId)?.name || 'Fan'} · {p.classId ? classes.find(c => c.id === p.classId)?.code : 'Barcha sinflar'}</strong><small>{civilDate(p.effectiveFrom)} dan · kamida {p.minimumCount} baho · {p.retake === 'LAST' ? 'oxirgi urinish' : 'eng yaxshi urinish'} · {p.rounding === 'INTEGER' ? 'butun son' : '1 kasr'}</small><small>Versiya: {p.id.slice(0, 8)}</small></div>)}{!policies.length && <p className="muted">Formula hali tasdiqlanmagan. Yakuniy natijalar shakllantirilmaydi.</p>}</div></section></>;
}
