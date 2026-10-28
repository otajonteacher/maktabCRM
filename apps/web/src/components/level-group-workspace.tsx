'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, GripVertical, Settings2, Pencil } from 'lucide-react';
import { api } from '@/lib/api';
import { today, SchoolYear } from '@/lib/students';
import { LGMeta, LGBoard, LGPreview, LGStudent, LGGroup, levelTemplates, levelDefaults } from '@/lib/level-groups';
import { cgError } from '@/lib/class-groups';
import { staffDownload } from '@/lib/staff-directory';
import { catalog, Dialog } from './student-controls';
import { UnusedGroupDelete } from './unused-group-delete';
const post = (b: unknown) => ({ method: 'POST', body: JSON.stringify(b) });
const name = (s: {
    lastName: string;
    firstName: string;
}) => s.lastName + ' ' + s.firstName;
export function LevelGroupPersonal({name}:{name:string}){return <div className="journal-personal"><header className="topbar"><strong>MaktabCRM</strong><span>{name}</span><Link href="/dashboard/groups/list">Guruhlar ro‘yxati</Link><button className="ss-secondary" onClick={()=>void api('/auth/logout',{method:'POST'}).then(()=>window.location.assign('/login'))}>Chiqish</button></header><main><LevelGroupWorkspace/></main></div>;}
export function LevelGroupWorkspace() {
    const [years, setYears] = useState<SchoolYear[]>([]), [yearId, setYear] = useState(''), [data, setData] = useState<LGMeta | null>(null), [error, setError] = useState(''), [revision, setRevision] = useState(0), [create, setCreate] = useState(false), [settings, setSettings] = useState(false), [board, setBoard] = useState(''), [initialEdit, setInitialEdit] = useState(false), [initialRecommendations, setInitialRecommendations] = useState(false);
    useEffect(() => { const c = new AbortController(); catalog<SchoolYear>('/level-groups/years', c.signal).then(v => { setYears(v); setYear(v.find(y => y.status === 'ACTIVE')?.id ?? v[0]?.id ?? ''); const p = new URLSearchParams(window.location.search); if (p.get('schemeId'))
        setBoard(p.get('schemeId')!); }).catch(e => !c.signal.aborted && setError(cgError(e))); return () => c.abort(); }, []);
    useEffect(() => { if (!yearId)
        return; const c = new AbortController(); setData(null); api<LGMeta>('/level-groups/meta/' + yearId, { signal: c.signal }).then(v => { setData(v); setError(''); }).catch(e => !c.signal.aborted && setError(cgError(e))); return () => c.abort(); }, [yearId, revision]);
    const refresh = () => setRevision(v => v + 1);
    if (board)
        return <LevelBoard id={board} initialEdit={initialEdit} initialRecommendations={initialRecommendations} back={() => { setBoard(''); setInitialEdit(false); setInitialRecommendations(false); refresh(); }}/>;
    return <div className="lg-workspace school-settings settings-design"><header className="lg-heading"><div><p>Sinflar va Guruhlar › Daraja guruhlari</p><h1>Daraja guruhlari</h1><p>Fan bo‘yicha bilim darajasiga qarab, turli sinf o‘quvchilari bir guruhda</p></div><div><select aria-label="O‘quv yili" value={yearId} onChange={e => setYear(e.target.value)}>{years.map(y => <option key={y.id} value={y.id}>O‘quv yili: {y.name}{y.status === 'ACTIVE' ? ' · Faol' : ''}</option>)}</select><button className="ss-primary" disabled={!data || data.year.status !== 'ACTIVE'} onClick={() => setCreate(true)}>+ Daraja guruhlariga bo‘lish</button></div></header>
 {error && <p role="alert" className="alert error">{error}</p>}
 <div className="lg-stats">{[['Daraja sxemalari', data?.stats.schemes], ['Jami guruhlar', data?.stats.groups], ['Biriktirilgan o‘quvchilar', data?.stats.assigned], ['Biriktirilmagan', data?.stats.unassigned]].map(([t, n], i) => <article key={t} className={'lg-stat stat-' + i}><p>{t}</p><strong>{n ?? '—'}</strong></article>)}</div>
 {data?.recommendations && <div className="lg-recommend-banner"><strong>Chorak yakuniga {data.recommendations.days} kun qoldi. {data.recommendations.count} ta o‘quvchi uchun yuqori darajaga o‘tkazish tavsiyasi bor.</strong><button onClick={() => { setInitialRecommendations(true); setBoard(data.recommendations!.schemeId); }}>Tavsiyalarni ko‘rish</button></div>}
 <div className="lg-tools"><span>Faol sxemalar · tanlangan sinflar</span><button className="ss-secondary" onClick={() => setSettings(true)} disabled={!data}><Settings2 size={17}/> Fanlarni sozlash</button></div>
 {!data && !error && <p role="status">Yuklanmoqda…</p>}{data && !data.cards.length && <section className="lg-card lg-empty">Hali daraja sxemasi yo‘q. Fanni daraja bo‘yicha bo‘linadigan qilib belgilang va sxema yarating.</section>}
 {data?.cards.map(s => <section className="lg-card" key={s.id}><header><div><h2>{s.subject.name} <code>{s.code}</code></h2><p>{s.gradeFrom}–{s.gradeTo}-sinflar · {s.classes} sinf ({s.classCodes?.join(', ')}) · {s.period.toLocaleLowerCase('uz')} · {s.levels.length} daraja · {s.groups} guruh</p></div><div className="lg-card-total"><span className={'lg-badge ' + (s.assigned < s.total ? 'warning' : 'success')}>{s.total - s.assigned ? `${s.total - s.assigned} ta biriktirilmagan` : '✓ Tayyor'}</span><p><strong>{s.assigned}</strong> / {s.total} biriktirilgan</p></div></header><div className={'lg-progress ' + (s.assigned < s.total ? 'warning' : 'success')}><i style={{ width: (s.total ? s.assigned / s.total * 100 : 0) + '%' }}/></div><footer><div className="lg-level-chips">{s.levels.map(l => <span key={l.id}><strong>{l.name}</strong> {l.count} · {l.groups} guruh</span>)}</div>{s.managed && <button className="cg-link" onClick={() => { setInitialEdit(true); setBoard(s.id); }}>Tahrirlash</button>}<button className={s.assigned < s.total ? 'ss-primary' : 'ss-secondary'} onClick={() => setBoard(s.id)}>{s.assigned < s.total ? 'Taqsimlash' : 'Ochish'} →</button></footer>{!s.managed && <p className="ss-help">Avvalgi sxema. Tarix va mavjud guruhlar saqlangan. <Link href="/dashboard/groups/list">Guruhlar ro‘yxatidan boshqaring →</Link></p>}</section>)}
 <p className="lg-note">Daraja guruhi fani sxemadagi hamma sinflarning jadvalida <strong>bir vaqtda</strong> qo‘yiladi. Barcha guruhlar <Link href="/dashboard/groups/list">“Guruhlar ro‘yxati”</Link>da “Daraja” turi bilan ko‘rinadi.</p>
 {create && data && <LevelCreateDialog meta={data} close={() => setCreate(false)} saved={id => { setCreate(false); setBoard(id); refresh(); }}/>}
 {settings && data && <LevelSubjects subjects={data.subjects} close={() => {setSettings(false);refresh();}}/>}

 </div>;
}
function LevelSubjects({subjects,close}:{subjects:LGMeta['subjects'];close:()=>void}){
 const [items,setItems]=useState(subjects),[busy,setBusy]=useState(''),[error,setError]=useState(''),[q,setQ]=useState('');
 async function toggle(id:string,checked:boolean){const s=items.find(s=>s.id===id)!;setBusy(id);setError('');try{const v=await api<{version:number}>('/level-groups/subjects/'+id,{method:'PATCH',body:JSON.stringify({version:s.version,levelGroups:checked})});setItems(items.map(x=>x.id===id?{...x,levelGroups:checked,version:v.version}:x));}catch(e){setError(cgError(e));}finally{setBusy('');}}
 return <Dialog title="Daraja bo‘yicha bo‘linadigan fanlar" onClose={()=>!busy&&close()} className="lg-dialog lg-subject-dialog school-settings settings-design"><p>Faqat belgilangan fanlar daraja sxemasi yaratishda ko‘rinadi.</p><input aria-label="Fan qidirish" placeholder="Fan qidirish…" value={q} onChange={e=>setQ(e.target.value)}/>{error&&<p role="alert" className="alert error">{error}</p>}<div className="lg-subject-list">{items.filter(s=>s.name.toLocaleLowerCase('uz').includes(q.toLocaleLowerCase('uz'))).map(s=><label className="lg-subject-check" key={s.id}><input type="checkbox" disabled={!!busy} checked={s.levelGroups} onChange={e=>void toggle(s.id,e.target.checked)}/><span>{s.name}{busy===s.id?' · Saqlanmoqda…':''}</span></label>)}</div><footer><span className="ss-help">{items.filter(s=>s.levelGroups).length} ta fan tanlangan · avtomatik saqlanadi</span><button className="ss-secondary" disabled={!!busy} onClick={close}>Tayyor</button></footer></Dialog>;
}
function LevelCreateDialog({ meta, close, saved }: {
    meta: LGMeta;
    close: () => void;
    saved: (id: string) => void;
}) {
    const [subjectId, setSubject] = useState(meta.subjects.find(s => s.levelGroups)?.id ?? ''), [from, setFrom] = useState(5), [to, setTo] = useState(7), [anchor, setAnchor] = useState<number | null>(null), [term, setTerm] = useState(''), [capacity, setCapacity] = useState(15), [count, setCount] = useState(4), [template, setTemplate] = useState(0), [levels, setLevels] = useState(levelDefaults(4, 0)), [method, setMethod] = useState('TEST'), [preview, setPreview] = useState<LGPreview | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [classIds,setClassIds]=useState<string[]>([]),[seats,setSeats]=useState<number[]|null>(null);
    const available=meta.classes.filter(c=>c.grade>=from&&c.grade<=to),classes=available.filter(c=>classIds.includes(c.id)),pupils=classes.reduce((n,c)=>n+c.pupils,0),quotas=seats??Array.from({length:count},(_,i)=>Math.min(capacity,Math.floor(pupils/count)+(i<pupils%count?1:0)));
    useEffect(()=>{setSeats(null);setPreview(null);},[pupils,count,capacity]);
    function reset() { setPreview(null); setError(''); }
    async function check() { setBusy(true); setError(''); try {
        setPreview(await api('/level-groups/create-preview', post({ yearId: meta.year.id, subjectId, classIds:classes.map(c=>c.id), gradeFrom: from, gradeTo: to, ...term ? { termId: term } : {}, capacity, levels:levels.map((l,i)=>({...l,...['MANUAL','TEST'].includes(method)?{seats:quotas[i]}:{}})), method })));
    }
    catch (e) {
        setError(cgError(e));
    }
    finally {
        setBusy(false);
    } }
    async function confirm() { if (!preview)
        return; setBusy(true); try {
        const r = await api<{
            id: string;
        }>('/level-groups/confirm', post({ previewId: preview.previewId }));
        saved(r.id);
    }
    catch (e) {
        setError(cgError(e));
        setPreview(null);
    }
    finally {
        setBusy(false);
    } }
    return <Dialog title="Daraja guruhlariga bo‘lish" onClose={() => !busy && close()} className="lg-dialog lg-create school-settings settings-design"><p>O‘quv yili: {meta.year.name} · sxema, darajalar va guruhlar birdan yaratiladi</p><form aria-busy={busy} onSubmit={e => { e.preventDefault(); void (preview ? confirm() : check()); }}><fieldset className="lg-fields" disabled={busy}>
 <LevelStep n={1} title="Fan" hint="faqat daraja bo‘yicha bo‘linadigan fanlar"/><div className="lg-choices">{meta.subjects.filter(s => s.levelGroups).map(s => <button type="button" key={s.id} aria-pressed={subjectId === s.id} onClick={() => { setSubject(s.id); reset(); }}>{s.name}{subjectId === s.id ? ' ✓' : ''}</button>)}</div>{!meta.subjects.some(s => s.levelGroups) && <p className="alert warning">Avval “Fanlarni sozlash”dan fan belgilang.</p>}
 <LevelStep n={2} title="Sinflarni tanlash" hint={`${classes.length} sinf · ${pupils} o‘quvchi (${classes.map(c => c.code).join(', ')})`}/><div className="lg-choices lg-grades">{Array.from({ length: 11 }, (_, i) => i + 1).map(g => <button type="button" key={g} className={g > from && g < to ? 'between' : ''} aria-pressed={g === from || g === to} onClick={() => { if (anchor === null) {
        setAnchor(g);
        setFrom(g);
        setTo(g);
    }
    else {
        setFrom(Math.min(anchor, g));
        setTo(Math.max(anchor, g));
        setAnchor(null);
    } reset(); }}>{g}</button>)}</div><p className="ss-help">Bosqich oralig‘i faqat ro‘yxatni toraytiradi. Kerakli sinflarni quyida alohida belgilang.</p><div className="lg-class-actions"><button type="button" className="cg-link" onClick={()=>{setClassIds(available.map(c=>c.id));reset();}}>Ko‘rinib turgan barcha sinflar</button><button type="button" className="cg-link" onClick={()=>{setClassIds([]);reset();}}>Tozalash</button></div><div className="lg-choices lg-class-choices">{available.map(c=><button type="button" key={c.id} aria-pressed={classIds.includes(c.id)} onClick={()=>{setClassIds(v=>v.includes(c.id)?v.filter(id=>id!==c.id):[...v,c.id]);reset();}}>{c.code} <small>{c.pupils} o‘quvchi</small></button>)}</div>
 <div className="lg-two"><div><LevelStep n={3} title="Davr"/><div className="lg-choices"><button type="button" aria-pressed={!term} onClick={() => { setTerm(''); reset(); }}>Butun yil</button>{meta.terms.filter(t => ['PLANNED', 'OPEN'].includes(t.status)).map(t => <button type="button" key={t.id} aria-pressed={term === t.id} onClick={() => { setTerm(t.id); reset(); }}>{t.order}-chorak</button>)}</div></div><div><LevelStep n={4} title="Ichki guruh uchun mo‘ljal" hint="standart 15"/><label className="lg-capacity"><input aria-label="Guruh sig‘imi" type="number" min={1} max={500} required value={capacity} onChange={e => { setCapacity(Number(e.target.value)); reset(); }}/> o‘quvchi</label></div></div>
 <LevelStep n={5} title="Darajalar" hint="2 dan 6 gacha"/><div className="lg-choices">{[2, 3, 4, 5, 6].map(n => <button type="button" key={n} aria-pressed={count === n} onClick={() => { setCount(n); setLevels(levelDefaults(n, template)); reset(); }}>{n} ta</button>)}</div><p className="ss-help">Nomlar shabloni</p><div className="lg-methods">{levelTemplates.map((t, i) => <button type="button" key={i} aria-pressed={template === i} onClick={() => { setTemplate(i); setLevels(levelDefaults(count, i)); reset(); }}>{t.slice(0, Math.min(count, 4)).join(' · ')}</button>)}</div><LevelNames compact levels={levels} setLevels={v => { setLevels(v); reset(); }}/>
 <LevelStep n={6} title="O‘quvchilarni darajaga biriktirish"/><div className="lg-methods">{[['TEST', 'Test natijasi (Excel)', 'Sxema yaratilgach fayl yuklanadi'], ['GRADES', 'Fan o‘rtacha bahosi', 'Ball oraliqlari bo‘yicha'], ['PREVIOUS', 'O‘tgan yilgi daraja', 'Oxirgi darajadan nusxa'], ['MANUAL', 'Keyin qo‘lda', 'Hammasi biriktirilmaganda']].map(([v, t, h]) => <button key={v} type="button" aria-pressed={method === v} onClick={() => { setMethod(v); reset(); }}><strong>{t}</strong><small>{h}</small></button>)}</div>
 {['MANUAL','TEST'].includes(method)&&<div className="lg-budget-inputs"><h3>Darajalarga ajratiladigan o‘rinlar</h3><p>Jami {quotas.reduce((a,n)=>a+n,0)} / {pupils} · ajratilmagan {Math.max(0,pupils-quotas.reduce((a,n)=>a+n,0))}. Bo‘sh daraja 0 o‘rin bilan qolishi mumkin.</p><div className="lg-quota-grid">{levels.map((l,i)=><label key={i}>{l.name}<input aria-label={l.name+' uchun o‘rin'} type="number" min={0} max={pupils} required value={quotas[i]} onChange={e=>{setSeats(quotas.map((n,k)=>k===i?Number(e.target.value):n));reset();}}/></label>)}</div></div>}
 <div className="lg-result"><strong>NATIJA (SAQLASHDAN OLDIN)</strong><h3>1 sxema · {count} daraja · {classes.length} sinf · {pupils} o‘quvchi{preview ? ` · ${preview.groups} guruh` : ''}</h3>{preview ? <><p>{preview.assigned} o‘quvchi biriktiriladi; {preview.total - (preview.assigned ?? 0)} ta biriktirilmaganda qoladi.</p><div className="lg-level-chips">{preview.levels.map((l, i) => <span key={i}>{l.name}: {l.count} o‘quvchi · {l.seats} o‘rin · {l.groups} guruh ({l.capacities?.join(' + ')})</span>)}</div></> : <p>Har darajada kamida bitta ichki guruh. O‘rinlar yig‘indisi tanlangan sinflardagi o‘quvchilar sonidan oshmaydi. Saqlashdan oldin “Natijani tekshirish”ni bosing.</p>}</div><p className="lg-warning">Dars jadvali: bu fan tanlangan barcha sinflarda bir vaqtda qo‘yiladi. O‘quvchining asosiy sinfi o‘zgarmaydi.</p>{error && <p role="alert" className="alert error">{error}</p>}
 <footer><button type="button" className="ss-secondary" disabled={busy} onClick={close}>Bekor qilish</button><button className="ss-primary" disabled={busy || !subjectId || !classes.length || ['MANUAL','TEST'].includes(method)&&quotas.reduce((a,n)=>a+n,0)>pupils}>{busy ? 'Tekshirilmoqda…' : preview ? 'Sxemani yaratish' : 'Natijani tekshirish'}</button></footer></fieldset></form></Dialog>;
}
function LevelStep({ n, title, hint }: {
    n: number;
    title: string;
    hint?: string;
}) { return <h3 className="lg-step"><b>{n}</b>{title} {hint && <small>{hint}</small>}</h3>; }
type LevelDraft = {
    name: string;
    minimum: number;
    maximum: number;
};
function LevelNames({ levels, setLevels, compact=false }: {
    compact?:boolean;
    levels: LevelDraft[];
    setLevels: (v: LevelDraft[]) => void;
}) { if(compact)return <><div className="lg-name-chips">{levels.map((l,i)=><label key={i}><span>{i+1}</span><input aria-label={`${i+1}-daraja nomini o‘zgartirish`} required maxLength={60} style={{width:Math.max(8,l.name.length+1)+'ch'}} value={l.name} onChange={e=>setLevels(levels.map((x,n)=>n===i?{...x,name:e.target.value}:x))}/></label>)}<small>· nomini bosib o‘zgartirsa bo‘ladi</small></div><details className="lg-score-settings"><summary>Ball oraliqlarini sozlash</summary><LevelNames levels={levels} setLevels={setLevels}/></details></>;
 return <div className="lg-level-inputs">{levels.map((l, i) => <div key={i}><span>{i + 1}</span><input aria-label={`${i + 1}-daraja nomi`} required maxLength={60} value={l.name} onChange={e => setLevels(levels.map((x, n) => n === i ? { ...x, name: e.target.value } : x))}/><label>Ball <input aria-label={`${i + 1}-daraja eng kam ball`} type="number" required min={0} max={100} value={l.minimum} onChange={e => setLevels(levels.map((x, n) => n === i ? { ...x, minimum: Number(e.target.value) } : x))}/>–<input aria-label={`${i + 1}-daraja eng yuqori ball`} type="number" required min={0} max={100} value={l.maximum} onChange={e => setLevels(levels.map((x, n) => n === i ? { ...x, maximum: Number(e.target.value) } : x))}/></label></div>)}</div>; }
function LevelBoard({ id, back, initialEdit = false, initialRecommendations = false }: {
    id: string;
    back: () => void;
    initialEdit?: boolean;
    initialRecommendations?: boolean;
}) {
    const [b, setBoard] = useState<LGBoard | null>(null), [revision, setRevision] = useState(0), [error, setError] = useState(''), [q, setQ] = useState(''), [classId, setClass] = useState(''), [selected, setSelected] = useState<LGStudent | null>(null), [move, setMove] = useState<{
        student: LGStudent;
        levelId: string | null;
        groupId?: string;
    } | null>(null), [budget,setBudget]=useState(false), [allocate, setAllocate] = useState(false), [edit, setEdit] = useState(initialEdit), [importing, setImport] = useState(false), [add, setAdd] = useState(''), [group, setGroup] = useState<LGGroup | null>(null), [recommend, setRecommend] = useState(initialRecommendations), [cancel, setCancel] = useState<LGGroup | null>(null), [remove, setRemove] = useState<LGGroup | null>(null), [drag, setDrag] = useState<LGStudent | null>(null);
    const importRef = useRef<HTMLElement | null>(null);
    const refresh = () => { setRevision(v => v + 1); setSelected(null); };
    useEffect(() => { const c = new AbortController(); api<LGBoard>('/level-groups/' + id + '/board', { signal: c.signal }).then(v => { setBoard(v); setError(''); }).catch(e => !c.signal.aborted && setError(cgError(e))); return () => c.abort(); }, [id, revision]);
    useEffect(() => { if (importing)
        importRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [importing]);
    const visible = (s: LGStudent) => (!classId || s.classId === classId) && (!q || [s.lastName, s.firstName, s.middleName, s.studentNo].join(' ').toLocaleLowerCase('uz').includes(q.toLocaleLowerCase('uz')));
    if (!b)
        return <div className="lg-workspace"><button onClick={back}>‹ Daraja guruhlari</button>{error ? <p role="alert" className="alert error">{error}</p> : <p>Yuklanmoqda…</p>}</div>;
    const readonly = b.readonly, unassigned = b.students.filter(s => !s.groupId), levelOf = (s: LGStudent) => b.levels.find(l => l.id === s.levelId), row = (s: LGStudent) => <div key={s.id} draggable={!readonly} onDragStart={() => setDrag(s)} onDragEnd={() => setDrag(null)} className={'lg-pupil ' + (selected?.id === s.id ? 'selected' : '')}><GripVertical size={13}/><button className="lg-pupil-name" onClick={() => setSelected(s)}>{name(s)}</button><span className="lg-class-tag">{s.classCode}</span>{!readonly && <button className="lg-move" aria-label={name(s) + ' darajasini o‘zgartirish'} onClick={() => { setSelected(s); setMove({ student: s, levelId: s.levelId }); }}><ArrowLeftRight size={16}/></button>}</div>;
    return <div className="lg-workspace school-settings settings-design"><button className="cg-link" onClick={back}>Daraja guruhlari › {b.subject.name} · {b.gradeFrom}–{b.gradeTo}</button><header className="lg-heading"><div><h1>{b.subject.name} · {b.gradeFrom}–{b.gradeTo}-sinflar</h1><p><span className="lg-badge success">{b.year} · {b.period}</span> {b.students.length} o‘quvchi · {b.levels.length} daraja · {b.groups.length} guruh</p></div><div>{!readonly && <><button className="ss-secondary" onClick={()=>setBudget(true)}>O‘rinlarni taqsimlash</button><button className="ss-secondary" onClick={() => setAllocate(true)}>Qayta taqsimlash ▾</button><button className="ss-secondary" onClick={() => setImport(true)}>Test natijasini import</button><button className="ss-icon" aria-label="Darajalarni tahrirlash" onClick={() => setEdit(true)}><Pencil size={18}/></button></>}<button className="ss-secondary" onClick={() => void staffDownload('/level-groups/' + id + '/export', 'daraja-guruhlar.xlsx', {}).catch(e => setError(cgError(e)))}>Eksport</button></div></header>
 {error && <p role="alert" className="alert error">{error}</p>}{!b.managed && <p className="lg-warning">Bu avvalgi sxema. Mavjud guruhlar va tarix saqlangan. <a href={"/dashboard/groups/level?legacy=1&schemeId="+b.id}>Avvalgi sxemani boshqarish →</a></p>}
 <div className="lg-pool-strip"><strong>Ajratilgan o‘rinlar {b.groups.reduce((n,g)=>n+g.capacity,0)} / {b.pool??b.students.length}</strong><span>Ajratilmagan o‘rin {Math.max(0,(b.pool??b.students.length)-b.groups.reduce((n,g)=>n+g.capacity,0))} · {b.classes.map(c=>c.code).join(', ')}</span></div>
 <div className="lg-board-filters"><input aria-label="O‘quvchi qidirish" maxLength={100} placeholder="O‘quvchi qidirish…" value={q} onChange={e => setQ(e.target.value)}/><div className="lg-choices"><button aria-pressed={!classId} onClick={() => setClass('')}>Hamma sinf</button>{b.classes.map(c => <button key={c.id} aria-pressed={classId === c.id} onClick={() => setClass(c.id)}>{c.code}</button>)}</div><small>Darajani o‘zgartirish: ↑ oshirish, ↓ tushirish, ⇄ boshqa guruhga</small></div>
 <div className="lg-columns"><section className="lg-column lg-unassigned" onDragOver={e => !readonly && e.preventDefault()} onDrop={e => { e.preventDefault(); if (drag && !readonly)
        setMove({ student: drag, levelId: null }); setDrag(null); }}><header><h2>Biriktirilmagan</h2><span className="lg-badge warning">{unassigned.length}</span></header><p>Daraja belgilanmagan</p><div>{unassigned.filter(visible).map(row)}</div>{!readonly && <button className="ss-primary" onClick={() => setImport(true)}>Test bo‘yicha taqsimlash</button>}</section>
 {b.levels.map(l => { const students = b.students.filter(s => s.levelId === l.id), groups = b.groups.filter(g => g.levelId === l.id), capacity = groups.reduce((n, g) => n + g.capacity, 0); return <section key={l.id} className="lg-column" onDragOver={e => !readonly && e.preventDefault()} onDrop={e => { e.preventDefault(); if (drag && !readonly)
        setMove({ student: drag, levelId: l.id }); setDrag(null); }}><header><h2>{l.ordinal} · {l.name}</h2><span className="lg-badge success">{students.length} / {capacity}</span></header><div className="lg-progress"><i style={{ width: Math.min(100, capacity ? students.length / capacity * 100 : 0) + '%' }}/></div><div className="lg-level-chips">{groups.map(g => <button key={g.id} onClick={() => setGroup(g)} title={g.name}>{g.code.split('-').slice(-2).join('-')} · {b.students.filter(s => s.groupId === g.id).length}/{g.capacity}</button>)}</div><p className="lg-teacher-list">{[...new Set(groups.flatMap(g => g.teacher ? [name(g.teacher)] : []))].join(', ') || 'O‘qituvchi tanlanmagan'}</p>{students.filter(visible).map(row)}{!readonly && <button className="lg-add-group" onClick={() => setAdd(l.id)}>+ Guruh qo‘shish</button>}</section>; })}</div>
 {selected && !readonly && <div className="lg-selected"><strong>{name(selected)} · {selected.classCode} · hozir: <em>{levelOf(selected)?.name ?? 'Biriktirilmagan'}</em></strong><div>{b.levels[b.levels.findIndex(l=>l.id===selected.levelId)+1]&&<button onClick={()=>setMove({student:selected,levelId:b.levels[b.levels.findIndex(l=>l.id===selected.levelId)+1].id})}>↑ Yuqori darajaga</button>}{b.levels.findIndex(l=>l.id===selected.levelId)>0&&<button onClick={()=>setMove({student:selected,levelId:b.levels[b.levels.findIndex(l=>l.id===selected.levelId)-1].id})}>↓ Quyi darajaga</button>}<button onClick={()=>setMove({student:selected,levelId:selected.levelId})}>⇄ Boshqa guruhga</button></div></div>}

 <p className="lg-note">Daraja o‘zgartirilganda sana so‘raladi (standart: bugun), eski a’zolik tarixga yoziladi, baholar saqlanadi. <Link href="/dashboard/groups/list">A’zolik tarixi →</Link>{!readonly && <button className="cg-link" onClick={() => setRecommend(true)}>Yuqori darajaga o‘tkazish tavsiyalari</button>}</p>
 {importing && <section ref={importRef} className="lg-import"><LevelImport b={b} close={() => setImport(false)} saved={() => { setImport(false); refresh(); }}/></section>}
 {move && <AllocationDialog b={b} move={move} close={() => setMove(null)} saved={() => { setMove(null); refresh(); }}/>}{allocate && <AllocationDialog b={b} close={() => setAllocate(false)} saved={() => { setAllocate(false); refresh(); }}/>}
 {budget&&<BudgetDialog b={b} close={()=>setBudget(false)} saved={()=>{setBudget(false);refresh();}}/>}
 {edit && <LevelEditDialog b={b} close={() => setEdit(false)} saved={() => { setEdit(false); refresh(); }}/>}
 {add && <AddLevelGroup b={b} levelId={add} close={() => setAdd('')} saved={() => { setAdd(''); refresh(); }}/>}
 {group && <LevelGroupDetails b={b} g={group} close={() => setGroup(null)} saved={() => { setGroup(null); refresh(); }} cancel={() => { setCancel(group); setGroup(null); }} remove={() => { setRemove(group); setGroup(null); }}/>}
 {cancel && <UnusedGroupDelete cancel id={cancel.id} version={cancel.version} onClose={() => setCancel(null)} onSaved={r => { setCancel(null); r.schemeDeleted?back():refresh(); }}/>}{remove && <UnusedGroupDelete id={remove.id} version={remove.version} onClose={() => setRemove(null)} onSaved={r => { setRemove(null); r.schemeDeleted?back():refresh(); }}/>}
 {recommend && <Recommendations b={b} close={() => setRecommend(false)} select={(s, levelId) => { setRecommend(false); setMove({ student: s, levelId }); }}/>}
 </div>;
}
function PreviewResult({ p }: {
    p: LGPreview;
}) { return <div className="lg-result"><strong>NATIJA (SAQLASHDAN OLDIN)</strong><p>{p.changes?.length ?? p.assigned ?? 0} o‘quvchining biriktirishi o‘zgaradi{p.newGroups?.length ? ` · ${p.newGroups.length} yangi guruh yaratiladi` : ''}.</p><div className="lg-level-chips">{p.levels.map((l, i) => <span key={i}>{l.name} · {l.count} o‘quvchi · {l.seats??'—'} o‘rin</span>)}</div>{!!p.capacityChanges?.length&&<ul className="lg-capacity-preview">{p.capacityChanges.map(g=><li key={g.id}>{g.name}: <strong>{g.before} → {g.capacity}</strong> o‘rin</li>)}</ul>}{!!p.changes?.length && <details><summary>O‘zgaradigan o‘quvchilar ({p.changes.length})</summary><ul>{p.changes.map(c => <li key={c.studentId}>{c.name} <small>{c.studentNo}</small></li>)}</ul></details>}</div>; }
function AllocationDialog({ b, move, close, saved }: {
    b: LGBoard;
    move?: {
        student: LGStudent;
        levelId: string | null;
        groupId?: string;
    };
    close: () => void;
    saved: () => void;
}) {
    const [date, setDate] = useState(b.date), [method, setMethod] = useState(move ? 'MOVE' : 'GRADES'), [levelId, setLevel] = useState(move?.levelId ?? ''), [groupId, setGroup] = useState(move?.groupId ?? ''), [preview, setPreview] = useState<LGPreview | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
    async function submit() { setBusy(true); setError(''); try {
        if (preview) {
            await api('/level-groups/confirm', post({ previewId: preview.previewId }));
            saved();
        }
        else
            setPreview(await api('/level-groups/' + b.id + '/preview', post({ date, method, ...move ? { studentId: move.student.id, levelId: levelId || null, ...groupId ? { groupId } : {} } : {} })));
    }
    catch (e) {
        setError(cgError(e));
        setPreview(null);
    }
    finally {
        setBusy(false);
    } }
    return <Dialog title={move ? 'O‘quvchi darajasini o‘zgartirish' : 'Darajalar bo‘yicha qayta taqsimlash'} onClose={() => !busy && close()} className="lg-dialog school-settings settings-design"><form aria-busy={busy} onSubmit={e => { e.preventDefault(); void submit(); }}><fieldset className="lg-fields" disabled={busy}>{move ? <><p><strong>{name(move.student)}</strong> · {move.student.classCode} · {move.student.studentNo}</p><label>Maqsad daraja<select value={levelId} onChange={e => { setLevel(e.target.value); setGroup(''); setPreview(null); }}><option value="">Biriktirilmagan</option>{b.levels.map(l => <option key={l.id} value={l.id}>{l.ordinal} · {l.name}</option>)}</select></label>{levelId && <label>Guruh<select value={groupId} onChange={e => { setGroup(e.target.value); setPreview(null); }}><option value="">Bo‘sh joyi bor guruh avtomatik</option>{b.groups.filter(g => g.levelId === levelId).map(g => <option key={g.id} value={g.id}>{g.name} · {b.students.filter(s => s.groupId === g.id).length}/{g.capacity}</option>)}</select></label>}</> : <div className="lg-methods">{[['GRADES', 'Fan o‘rtacha bahosi'], ['PREVIOUS', 'O‘tgan yilgi daraja']].map(([v, t]) => <button key={v} type="button" aria-pressed={method === v} onClick={() => { setMethod(v); setPreview(null); }}>{t}</button>)}</div>}<label>Ko‘chirish sanasi<input type="date" required value={date} max={b.date > today() ? b.date : today()} onChange={e => { setDate(e.target.value); setPreview(null); }}/></label><p className="ss-help">Eski a’zolik tarixga yoziladi. Baholar va asosiy sinf saqlanadi. Ma’lumoti yetarli bo‘lmagan o‘quvchilar o‘z holatida qoladi.</p>{preview && <PreviewResult p={preview}/>} {error && <p role="alert" className="alert error">{error}</p>}<footer><button type="button" className="ss-secondary" disabled={busy} onClick={close}>Ortga</button><button className="ss-primary" disabled={busy || !!preview&&preview.changes?.length===0&&!preview.capacityChanges?.length&&!preview.newGroups?.length}>{busy ? 'Tekshirilmoqda…' : preview ? preview.changes?.length?`${preview.changes.length} ta o‘quvchini biriktirish`:'Taqsimotni saqlash' : 'Natijani tekshirish'}</button></footer></fieldset></form></Dialog>;
}
function LevelImport({ b, close, saved }: {
    b: LGBoard;
    close: () => void;
    saved: () => void;
}) {
    const [p, setPreview] = useState<LGPreview | null>(null), [filename, setFilename] = useState(''), [date, setDate] = useState(b.date), [busy, setBusy] = useState(false), [error, setError] = useState(''), [filter, setFilter] = useState('ALL');
    const input = useRef<HTMLInputElement>(null);
    async function upload(file?: File) { if (!file)
        return; setPreview(null); setBusy(true); setError(''); try {
        if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024)
            throw Error('5 MB gacha bo‘lgan XLSX faylni tanlang.');
        const f = new FormData();
        f.set('file', file);
        f.set('date', date);
        setPreview(await api('/level-groups/' + b.id + '/import', { method: 'POST', body: f }));
        setFilename(file.name);
    }
    catch (e) {
        setError(cgError(e));
    }
    finally {
        setBusy(false);
        if (input.current)
            input.current.value = '';
    } }
    async function confirm() { if (!p)
        return; setBusy(true); try {
        await api('/level-groups/confirm', post({ previewId: p.previewId }));
        saved();
    }
    catch (e) {
        setError(cgError(e));
        setPreview(null);
    }
    finally {
        setBusy(false);
    } }
    return <div aria-busy={busy}><header className="lg-import-heading"><div><p>Daraja guruhlari › Test natijalarini import</p><h2>Test natijalarini Excel’dan import qilish</h2><p>{b.subject.name} · {b.gradeFrom}–{b.gradeTo}-sinflar</p></div><button className="ss-icon" aria-label="Importni yopish" disabled={busy} onClick={close}>×</button></header><p className="lg-import-steps">✓ Shablon — ✓ Fayl yuklash — <strong>3 Tekshirish va import</strong></p>{error && <p role="alert" className="alert error">{error}</p>}<div className="lg-import-layout"><div><label>Biriktirish sanasi<input type="date" required max={b.date > today() ? b.date : today()} value={date} disabled={busy} onChange={e => { setDate(e.target.value); setPreview(null); }}/></label><div className="lg-upload"><strong>{filename || 'XLSX faylni tanlang'}</strong><span>{p?.rows?.length ?? 0} qator</span><button className="ss-secondary" disabled={busy} onClick={() => input.current?.click()}>{filename ? 'Boshqa fayl' : 'Fayl yuklash'}</button><input ref={input} type="file" accept=".xlsx" hidden onChange={e => void upload(e.target.files?.[0])}/></div><div className="lg-choices">{[['ALL', `Hammasi ${p?.rows?.length ?? 0}`], ['NEW', `Yangi ${p?.accepted ?? 0}`], ['EXISTS', `Mavjud ${p?.existing ?? 0}`], ['ERROR', `Xato ${p?.errors ?? 0}`]].map(([v, t]) => <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>{t}</button>)}</div><div className="lg-import-scroll"><table><thead><tr><th>№</th><th>O‘quvchi</th><th>Sinf</th><th>Daraja / ball</th><th>Tekshiruv</th></tr></thead><tbody>{p?.rows?.filter(r => filter === 'ALL' || r.state === filter).map(r => <tr className={'lg-import-row ' + r.state.toLowerCase()} key={r.row}><td>{r.row}</td><td>{r.name}<small>{r.studentNo}</small></td><td>{r.classCode}</td><td>{r.target}{r.score && <small>{r.score} ball</small>}</td><td>{r.message}</td></tr>)}</tbody></table></div>{p && <PreviewResult p={p}/>}<footer><p>Xato va mavjud qatorlar import qilinmaydi.</p><button className="ss-secondary" disabled={busy} onClick={close}>Bekor qilish</button><button className="ss-primary" disabled={busy || !p?.accepted} onClick={() => void confirm()}>{busy ? 'Saqlanmoqda…' : `${p?.accepted ?? 0} ta natijani import qilish`}</button></footer></div><aside><h3>Shablon</h3><button className="ss-secondary" disabled={busy} onClick={() => void staffDownload('/level-groups/' + b.id + '/template', 'daraja-test-shablon.xlsx').catch(e => setError(cgError(e)))}>Shablonni yuklab olish (.xlsx)</button><h4>Majburiy ustun</h4><p>O‘quvchi kodi.</p><h4>Natija</h4><p>Daraja nomi / tartibi yoki 0–100 oralig‘idagi ball. Ikkalasi kiritilsa bir darajaga mos bo‘lishi kerak. Kasr ball eng yaqin butun songa yaxlitlanadi.</p><h4>Ball oraliqlari</h4>{b.levels.map(l => <p key={l.id}>{l.ordinal} · {l.name}: {l.minimum}–{l.maximum}</p>)}<p>Faqat sxema bosqichlaridagi faol va sinovdagi o‘quvchilar. Sig‘im yetmasa yangi guruh yaratilishi xulosada ko‘rsatiladi.</p><p>Yangi — yashil · Mavjud — sariq · Xato — qizil.</p></aside></div></div>;
}
function LevelEditDialog({ b, close, saved }: {
    b: LGBoard;
    close: () => void;
    saved: () => void;
}) { const [levels, setLevels] = useState(b.levels.map(l => ({ name: l.name, minimum: l.minimum, maximum: l.maximum }))), [error, setError] = useState(''), [busy, setBusy] = useState(false); return <Dialog title="Darajalarni tahrirlash" onClose={() => !busy && close()} className="lg-dialog school-settings settings-design"><form aria-busy={busy} onSubmit={async (e) => { e.preventDefault(); setBusy(true); try {
    await api('/level-groups/' + b.id, { method: 'PATCH', body: JSON.stringify({ version: b.version, levels }) });
    saved();
}
catch (e) {
    setError(cgError(e));
}
finally {
    setBusy(false);
} }}><fieldset className="lg-fields" disabled={busy}><p>Nomlar va ball oraliqlari o‘zgaradi. Mavjud o‘quvchilar avtomatik ko‘chirilmaydi.</p><LevelNames levels={levels} setLevels={setLevels}/>{error && <p role="alert" className="alert error">{error}</p>}<footer><button type="button" className="ss-secondary" onClick={close} disabled={busy}>Ortga</button><button className="ss-primary" disabled={busy}>Saqlash</button></footer></fieldset></form></Dialog>; }
function BudgetDialog({b,close,saved}:{b:LGBoard;close:()=>void;saved:()=>void}){
 const [quotas,setQuotas]=useState(b.levels.map(l=>({levelId:l.id,seats:b.groups.filter(g=>g.levelId===l.id).reduce((n,g)=>n+g.capacity,0)}))),[preview,setPreview]=useState<LGPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const total=quotas.reduce((n,l)=>n+l.seats,0);
 async function submit(){setBusy(true);setError('');try{if(preview){await api('/level-groups/confirm',post({previewId:preview.previewId}));saved();}else setPreview(await api('/level-groups/'+b.id+'/preview',post({method:'BUDGET',date:b.date,quotas})));}catch(e){setError(cgError(e));setPreview(null);}finally{setBusy(false);}}
 return <Dialog title="Darajalar o‘rinlarini taqsimlash" className="lg-dialog school-settings settings-design" onClose={()=>!busy&&close()}><form onSubmit={e=>{e.preventDefault();void submit();}}><fieldset className="lg-fields" disabled={busy}><p>{b.classes.map(c=>c.code).join(', ')} · {b.students.length} o‘quvchi. Har daraja o‘rinlari ichki guruhlari orasida teng bo‘linadi. Mavjud o‘quvchilar sonidan kamaytirib bo‘lmaydi.</p><div className="lg-quota-grid">{quotas.map((l,i)=><label key={l.levelId}>{b.levels[i].name}<input type="number" required min={b.students.filter(s=>s.levelId===l.levelId).length} max={b.students.length} value={l.seats} onChange={e=>{setQuotas(quotas.map((x,n)=>n===i?{...x,seats:Number(e.target.value)}:x));setPreview(null);}}/></label>)}</div><p className={total>b.students.length?'lg-warning':'ss-help'}>Ajratilgan {total} / {b.students.length} · ajratilmagan {Math.max(0,b.students.length-total)}</p>{preview&&<PreviewResult p={preview}/>}<p className="ss-help">O‘zgarish sanasi: {b.date}. Oldingi sig‘im va a’zolik tarixi saqlanadi.</p>{error&&<p role="alert" className="alert error">{error}</p>}<footer><button type="button" className="ss-secondary" onClick={close}>Ortga</button><button className="ss-primary" disabled={total>b.students.length}>{preview?'Taqsimotni saqlash':'Natijani tekshirish'}</button></footer></fieldset></form></Dialog>;
}
function AddLevelGroup({b,levelId,close,saved}:{b:LGBoard;levelId:string;close:()=>void;saved:()=>void}){
 const [date,setDate]=useState(b.date),[preview,setPreview]=useState<LGPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const groups=b.groups.filter(g=>g.levelId===levelId),quota=groups.reduce((n,g)=>n+g.capacity,0),n=groups.length+1,caps=Array.from({length:n},(_,i)=>Math.floor(quota/n)+(i<quota%n?1:0));
 async function submit(){setBusy(true);setError('');try{if(preview){await api('/level-groups/confirm',post({previewId:preview.previewId}));saved();}else setPreview(await api('/level-groups/'+b.id+'/preview',post({method:'ADD_GROUP',date,levelId})));}catch(e){setError(cgError(e));setPreview(null);}finally{setBusy(false);}}
 return <Dialog title="Darajaga ichki guruh qo‘shish" onClose={()=>!busy&&close()} className="lg-dialog school-settings settings-design"><form onSubmit={e=>{e.preventDefault();void submit();}}><fieldset className="lg-fields" disabled={busy}><p>{b.levels.find(l=>l.id===levelId)?.name} · nomi va kodi avtomatik.</p><div className="lg-result"><strong>SIG‘IM QAYTA HISOBLANADI</strong><p>{quota} o‘rin → {caps.join(' + ')} = {quota}. Yangi o‘rin qo‘shilmaydi. O‘quvchilar kam o‘zgarish bilan teng taqsimlanadi.</p></div><label>Ko‘chirish sanasi<input required type="date" value={date} max={b.date} onChange={e=>{setDate(e.target.value);setPreview(null);}}/></label>{preview&&<PreviewResult p={preview}/>}<p className="ss-help">Eski a’zolik tarixga yoziladi, baholar saqlanadi. O‘qituvchi va xonani guruh ustidan tanlaysiz.</p>{error&&<p role="alert" className="alert error">{error}</p>}<footer><button type="button" className="ss-secondary" onClick={close}>Ortga</button><button className="ss-primary">{preview?'Guruhni qo‘shish':'Natijani tekshirish'}</button></footer></fieldset></form></Dialog>;
}
function LevelGroupDetails({ b, g, close, saved, cancel, remove }: {
    b: LGBoard;
    g: LGGroup;
    close: () => void;
    saved: () => void;
    cancel: () => void;
    remove: () => void;
}) {
    const [teacherId, setTeacher] = useState(g.teacher?.id ?? ''), [capacity, setCapacity] = useState(g.capacity), [roomId, setRoom] = useState(g.roomId ?? ''), [rooms, setRooms] = useState<{
        id: string;
        code: string;
        capacity: number;
    }[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
    useEffect(() => { const c = new AbortController(); api<{
        rooms: {
            id: string;
            code: string;
            capacity: number;
        }[];
    }>('/group-directory/meta', { signal: c.signal }).then(v => setRooms(v.rooms)).catch(e => !c.signal.aborted && setError(cgError(e))); return () => c.abort(); }, []);
    return <Dialog title={g.name} onClose={() => !busy && close()} className="lg-dialog school-settings settings-design"><p><code>{g.code}</code> · {b.students.filter(s => s.groupId === g.id).length} o‘quvchi</p><form aria-busy={busy} onSubmit={async (e) => { e.preventDefault(); setBusy(true); try {
        await api('/group-directory/change', post({ groups: [{ id: g.id, version: g.version }], teacherId: teacherId || null, ...(!b.managed?{capacity}:{}), roomId: roomId || null, reason: 'Daraja guruhi sozlamalarini yangilash' }));
        saved();
    }
    catch (e) {
        setError(cgError(e));
    }
    finally {
        setBusy(false);
    } }}><fieldset className="lg-fields" disabled={busy}><label>O‘qituvchi<select disabled={b.readonly} value={teacherId} onChange={e => setTeacher(e.target.value)}><option value="">Tanlanmagan</option>{b.teachers.map(t => <option key={t.id} value={t.id}>{name(t)}</option>)}</select></label><div className="lg-two"><label>Sig‘im{b.managed&&<small>O‘rinlarni taqsimlash oynasida hisoblanadi</small>}<input disabled={b.readonly||b.managed} required min={0} max={500} type="number" value={capacity} onChange={e => setCapacity(Number(e.target.value))}/></label><label>Xona<select disabled={b.readonly} value={roomId} onChange={e => setRoom(e.target.value)}><option value="">Tanlanmagan</option>{rooms.map(r => <option key={r.id} value={r.id}>{r.code} · {r.capacity} o‘rin</option>)}</select></label></div>{roomId && capacity > (rooms.find(r => r.id === roomId)?.capacity ?? 0) && <p className="lg-warning">Xona sig‘imi yetmaydi. Kattaroq xona tanlang yoki guruh sig‘imini kamaytiring.</p>}{error && <p role="alert" className="alert error">{error}</p>}<div className="lg-details-actions"><Link href="/dashboard/groups/list">Guruhlar ro‘yxati va a’zolik tarixi →</Link>{!b.readonly && <><button type="button" className="cg-link" onClick={cancel}>Xato yaratilgan guruhni bekor qilish</button><button type="button" className="cg-link" onClick={remove}>Foydalanilmagan guruhni o‘chirish</button><button type="button" className="cg-link" disabled={busy} onClick={async () => { if (!window.confirm('Guruhni arxivlashni tasdiqlaysizmi?'))
        return; setBusy(true); try {
        await api('/group-directory/change', post({ groups: [{ id: g.id, version: g.version }], archive: true, reason: 'Daraja guruhini arxivlash' }));
        saved();
    }
    catch (e) {
        setError(cgError(e));
    }
    finally {
        setBusy(false);
    } }}>Arxivlash</button></>}</div><footer><button type="button" className="ss-secondary" disabled={busy} onClick={close}>Yopish</button>{!b.readonly && <button className="ss-primary" disabled={busy}>Saqlash</button>}</footer></fieldset></form></Dialog>;
}
function Recommendations({ b, close, select }: {
    b: LGBoard;
    close: () => void;
    select: (s: LGStudent, levelId: string) => void;
}) { const [data, setData] = useState<{
    days: number | null;
    items: {
        id: string;
        name: string;
        classCode: string;
        from: string;
        to: string;
        levelId: string;
    }[];
} | null>(null), [error, setError] = useState(''); useEffect(() => { const c = new AbortController(); api<typeof data>('/level-groups/' + b.id + '/recommendations', { signal: c.signal }).then(setData).catch(e => !c.signal.aborted && setError(cgError(e))); return () => c.abort(); }, [b.id]); return <Dialog title="Yuqori darajaga o‘tkazish tavsiyalari" onClose={close} className="lg-dialog school-settings settings-design">{error && <p role="alert" className="alert error">{error}</p>}{data ? <><p>{data.days === null ? 'Faol chorak yo‘q.' : `Chorak yakuniga ${data.days} kun qoldi.`} Tavsiya avtomatik qo‘llanmaydi, har bir ko‘chirish tasdiqlanadi.</p>{data.items.length ? data.items.map(v => <div className="lg-recommendation" key={v.id}><span>{v.name} · {v.classCode}<small>{v.from} → {v.to}</small></span><button className="ss-secondary" onClick={() => { const s = b.students.find(s => s.id === v.id); if (s)
    select(s, v.levelId); }}>Ko‘rib chiqish →</button></div>) : <p>Hozir yuqori darajaga o‘tkazish tavsiyasi yo‘q.</p>}</> : <p>Hisoblanmoqda…</p>}</Dialog>; }
