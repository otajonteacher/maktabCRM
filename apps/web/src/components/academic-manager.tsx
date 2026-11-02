'use client';
import {FormEvent, useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw, Search, X, Archive, Trash2} from 'lucide-react';
import {Button} from '@/components/button';
import {CatalogDeleteDialog, DeleteTarget} from '@/components/catalog-delete-dialog';
import {api} from '@/lib/api';
import {AcademicKind, AcademicPage, AcademicRecord, academicNames, civilDate, dateInput, recordName, roomNames, shiftNames, statusNames} from '@/lib/academic';
type Field = {key:string;label:string;type?:string;min?:number;max?:number;maxLength?:number;options?:Record<string,string>;optional?:boolean};
const nameField:Field={key:'name',label:'Nomi',maxLength:100};
const codeField:Field={key:'code',label:'Kod',maxLength:40};
const dates:Field[]=[{key:'startDate',label:'Boshlanish sanasi',type:'date'},{key:'endDate',label:'Tugash sanasi',type:'date'}];
const fields:Record<AcademicKind,Field[]>={
  years:[nameField,...dates],terms:[nameField,{key:'order',label:'Chorak tartibi',type:'number',min:1,max:4},...dates],
  subjects:[codeField,nameField],rooms:[codeField,nameField,{key:'capacity',label:'Xona sig‘imi',type:'number',min:1,max:5000},{key:'type',label:'Xona turi',options:roomNames}],
  classes:[codeField,{key:'grade',label:'Sinf bosqichi',type:'number',min:1,max:11},{key:'label',label:'Sinf belgisi',maxLength:20},{key:'shift',label:'Smena',options:shiftNames},{key:'capacity',label:'Sinf sig‘imi',type:'number',min:1,max:500}],
};
async function allOptions(path:string,signal?:AbortSignal):Promise<AcademicRecord[]> {
  const items:AcademicRecord[]=[];let cursor:string|null=null;
  do {const params=new URLSearchParams({limit:'100'});if(cursor)params.set('cursor',cursor);const result:AcademicPage=await api(`${path}?${params}`,{signal});items.push(...result.items);cursor=result.nextCursor;if(cursor&&items.length>=1000)throw new Error('Tanlov ro‘yxati juda katta. Ma’lumotni filtrlash kerak.');}while(cursor);
  return items;
}
export function AcademicManager({classes=false,initialKind='years',onSectionChange,onStructure}:{classes?:boolean;initialKind?:AcademicKind;onSectionChange?:(kind:AcademicKind)=>void;onStructure:()=>void}) {
  const [kind,setKind]=useState<AcademicKind>(classes?'classes':initialKind);
  const [years,setYears]=useState<AcademicRecord[]>([]);const [rooms,setRooms]=useState<AcademicRecord[]>([]);const [yearId,setYearId]=useState('');const [optionsReady,setOptionsReady]=useState(false);
  const [rows,setRows]=useState<AcademicRecord[]>([]);const [total,setTotal]=useState(0);const [next,setNext]=useState<string|null>(null);const [cursors,setCursors]=useState<(string|null)[]>([null]);
  const [query,setQuery]=useState('');const [queryDraft,setQueryDraft]=useState('');const [filter,setFilter]=useState('');const [revision,setRevision]=useState(0);
  const [optionsError,setOptionsError]=useState('');
  const [busy,setBusy]=useState(true);const [saving,setSaving]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [deleting,setDeleting]=useState<DeleteTarget|null>(null);
  const [editing,setEditing]=useState<AcademicRecord|null>(null);const [formOpen,setFormOpen]=useState(false);const [dirty,setDirty]=useState(false);const [formError,setFormError]=useState('');const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(!classes){setKind(initialKind);setQuery('');setQueryDraft('');setFilter('');setCursors([null]);setBusy(true);setNotice('');}},[classes,initialKind]);
  const selectedYear=years.find(row=>row.id===yearId);const lockedYear=['CLOSED','ARCHIVED'].includes(selectedYear?.status??'');
  useEffect(()=>{
    const controller=new AbortController();setOptionsReady(false);setOptionsError('');
    async function load(){try{const [yearRows,roomRows]=await Promise.all([allOptions('/academic/years',controller.signal),classes?allOptions('/academic/rooms',controller.signal):Promise.resolve([])]);if(controller.signal.aborted)return;setYears(yearRows);setRooms(roomRows);setYearId(value=>yearRows.some(row=>row.id===value)?value:yearRows.find(row=>row.status==='ACTIVE')?.id??yearRows[0]?.id??'');setOptionsReady(true);}catch{if(!controller.signal.aborted){setOptionsError('Tanlovlar yuklanmadi. Yangilab ko‘ring.');setOptionsReady(true);}}}
    load();return()=>controller.abort();
  },[revision,classes]);
  useEffect(()=>{
    const controller=new AbortController();setBusy(true);setError('');
    if((kind==='terms'||kind==='classes')&&!yearId){setRows([]);setTotal(0);setNext(null);setBusy(false);return()=>controller.abort();}
    const params=new URLSearchParams({limit:'25'});if(query)params.set('q',query);if(cursors.at(-1))params.set('cursor',cursors.at(-1)!);
    if(kind==='classes')params.set('yearId',yearId);if(filter&&kind!=='terms')params.set(kind==='years'?'status':'active',filter);
    const path=kind==='terms'?`/academic/years/${yearId}/terms`:`/academic/${kind}?${params}`;
    api<AcademicPage>(path,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted){setRows(result.items);setTotal(result.total??result.items.length);setNext(result.nextCursor??null);}}).catch(e=>{if(!controller.signal.aborted){setRows([]);setTotal(0);setNext(null);setError(e instanceof Error?e.message:'Yuklanmadi.');}}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return()=>controller.abort();
  },[kind,yearId,query,filter,cursors,revision]);
  useEffect(()=>{if(formOpen)dialog.current?.showModal();else dialog.current?.close();},[formOpen]);
  useEffect(()=>{if(!formOpen||!dirty)return;const handle=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',handle);return()=>window.removeEventListener('beforeunload',handle);},[formOpen,dirty]);
  function close(){if(saving)return;if(dirty&&!window.confirm('Saqlanmagan o‘zgarishlar bor. Oynani yopasizmi?'))return;setFormOpen(false);setDirty(false);}
  function changeKind(value:AcademicKind){setKind(value);setQuery('');setQueryDraft('');setFilter('');setCursors([null]);setBusy(true);setNotice('');if(!classes)onSectionChange?.(value);}
  function open(row:AcademicRecord|null){setEditing(row);setFormError('');setDirty(false);setFormOpen(true);}
  function refresh(){setBusy(true);setCursors([null]);setRevision(value=>value+1);}
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setSaving(true);setFormError('');const data=new FormData(e.currentTarget);const body:Record<string,unknown>={};
    for(const field of fields[kind])body[field.key]=field.type==='number'?Number(data.get(field.key)):String(data.get(field.key)??'');
    if(kind==='classes'){body.mainRoomId=String(data.get('mainRoomId')??'')||null;if(!editing)body.academicYearId=String(data.get('academicYearId')??'');}
    if(editing){body.version=editing.version;if(kind==='years'||kind==='terms')body.status=String(data.get('status'));else body.active=data.get('active')==='true';}
    if(editing&&(body.status==='CLOSED'||body.status==='ARCHIVED'||body.active===false)&&!window.confirm(`«${recordName(editing)}» holatini o‘zgartirasizmi? Yopilgan yil va chorakni hozircha qayta ochib bo‘lmaydi.`)){setSaving(false);return;}
    const path=editing?`/academic/${kind}/${editing.id}`:kind==='terms'?`/academic/years/${yearId}/terms`:`/academic/${kind}`;
    try{const saved=await api<AcademicRecord>(path,{method:editing?'PATCH':'POST',body:JSON.stringify(body)});setFormOpen(false);setDirty(false);setNotice('Saqlandi. O‘zgarish jurnalga yozildi.');if(kind==='classes'&&saved.academicYearId)setYearId(saved.academicYearId);refresh();}catch(e){setFormError(e instanceof Error?e.message:'Saqlanmadi.');}finally{setSaving(false);}
  }
  async function archive(row:AcademicRecord){if(!window.confirm(`«${recordName(row)}» yilini arxivlaysizmi? Tarix saqlanadi.`))return;setSaving(true);setError('');try{await api(`/academic/years/${row.id}`,{method:'PATCH',body:JSON.stringify({name:row.name,startDate:dateInput(row.startDate),endDate:dateInput(row.endDate),status:'ARCHIVED',version:row.version})});setNotice('O‘quv yili arxivlandi.');refresh();}catch(e){setError(e instanceof Error?e.message:'Arxivlanmadi.');}finally{setSaving(false);}}
  const canCreate=kind==='terms'?optionsReady&&!optionsError&&Boolean(yearId)&&!lockedYear&&rows.length<4:kind==='classes'?optionsReady&&!optionsError&&Boolean(yearId)&&!lockedYear:true;
  return <>
    {!classes&&<div className="academic-tabs" role="group" aria-label="O‘quv tuzilmasi">{(['years','terms','subjects','rooms'] as AcademicKind[]).map(value=><button key={value} aria-pressed={kind===value} className={kind===value?'selected':''} onClick={()=>changeKind(value)}>{academicNames[value]}</button>)}</div>}
    <section className="card academic-card">
      <div className="card-heading"><div><h2>{academicNames[kind]}</h2><p className="muted">{kind==='classes'?'Sinf tarkibi keyingi o‘quvchilar bosqichida ulanadi.':kind==='terms'?'Chorak sanalari o‘quv yiliga mos va ustma-ust tushmagan bo‘lsin.':'Maktabning asosiy o‘quv ma’lumotlari'}</p></div><div className="inline-actions"><Button secondary disabled={busy||saving} onClick={refresh} aria-label="Ro‘yxatni yangilash"><RefreshCw size={16}/></Button><Button disabled={busy||saving||!canCreate} onClick={()=>open(null)}><Plus size={16}/>Qo‘shish</Button></div></div>
      {(kind==='terms'||kind==='classes')&&<label className="year-selector">O‘quv yili<select aria-label="O‘quv yili" value={yearId} disabled={!optionsReady} onChange={e=>{setBusy(true);setYearId(e.target.value);setCursors([null]);}}><option value="">O‘quv yilini tanlang</option>{years.map(row=><option key={row.id} value={row.id}>{row.name} · {statusNames[row.status??'']}</option>)}</select></label>}
      {selectedYear&&(kind==='terms'||kind==='classes')&&<p className={`academic-note ${lockedYear?'warning':''}`}>{civilDate(selectedYear.startDate)} — {civilDate(selectedYear.endDate)}{lockedYear?' · Yil yopilgan: ma’lumotlar faqat ko‘riladi.':''}</p>}
      {kind!=='terms'&&<form className="catalog-filters" onSubmit={e=>{e.preventDefault();setBusy(true);setQuery(queryDraft);setCursors([null]);}}><label>Qidirish<input aria-label="Qidirish" value={queryDraft} maxLength={100} placeholder="Nom yoki kod" onChange={e=>setQueryDraft(e.target.value)}/></label><label>Holat<select aria-label="Holat filtri" value={filter} onChange={e=>{setBusy(true);setFilter(e.target.value);setCursors([null]);}}><option value="">Barchasi</option>{kind==='years'?Object.entries(statusNames).filter(([key])=>['DRAFT','ACTIVE','CLOSED','ARCHIVED'].includes(key)).map(([key,label])=><option key={key} value={key}>{label}</option>):<><option value="true">Faol</option><option value="false">Arxiv</option></>}</select></label><Button secondary disabled={busy}><Search size={16}/>Qidirish</Button></form>}
      {optionsError&&<p className="alert error" role="alert">{optionsError}</p>}{error&&<p className="alert error" role="alert">{error}</p>}{notice&&<p className="alert success" role="status">{notice}</p>}
      {busy?<p className="empty" role="status">Ma’lumotlar yuklanmoqda…</p>:!rows.length?<div className="academic-empty"><p>{!years.length&&(kind==='classes'||kind==='terms')?'Avval o‘quv yilini yarating.':query||filter?'Tanlangan filtr bo‘yicha yozuv topilmadi.':'Hozircha yozuvlar yo‘q.'}</p>{!years.length&&(kind==='classes'||kind==='terms')&&<Button secondary onClick={onStructure}>O‘quv yilini sozlash</Button>}</div>:<div className="table-scroll"><table><thead><tr><th>{kind==='classes'?'Sinf':'Nomi'}</th><th>{kind==='years'||kind==='terms'?'Davr':'Kod'}</th>{kind==='classes'&&<><th>Smena</th><th>Sig‘im / xona</th></>}{kind==='rooms'&&<><th>Sig‘im</th><th>Turi</th></>}<th>Holat</th><th>Amallar</th></tr></thead><tbody>{rows.map(row=>{const readOnly=kind==='years'?['CLOSED','ARCHIVED'].includes(row.status??''):kind==='terms'?lockedYear||row.status==='CLOSED':kind==='classes'?lockedYear:false;return <tr key={row.id}><td><strong>{recordName(row)}</strong>{kind==='terms'&&<small>{row.order}-chorak</small>}</td><td>{kind==='years'||kind==='terms'?`${civilDate(row.startDate)} — ${civilDate(row.endDate)}`:row.code}</td>{kind==='classes'&&<><td>{shiftNames[row.shift??'']}</td><td>{row.capacity} o‘rin<small>{rooms.find(room=>room.id===row.mainRoomId)?.name??'Xona biriktirilmagan'}</small></td></>}{kind==='rooms'&&<><td>{row.capacity} o‘rin</td><td>{roomNames[row.type??'']}</td></>}<td><span className={`status-pill ${row.active===false||['CLOSED','ARCHIVED'].includes(row.status??'')?'quiet':''}`}>{row.status?statusNames[row.status]:row.active?'Faol':'Arxiv'}</span></td><td><div className="row-actions"><button className="text-button" disabled={saving||readOnly} onClick={()=>open(row)} aria-label={`${recordName(row)} ni tahrirlash`}><Pencil size={14}/>{readOnly?'Yopilgan':'Tahrirlash'}</button>{(kind==='subjects'||kind==='rooms')&&<button className="text-button danger-text" disabled={saving||busy} onClick={()=>setDeleting({kind,record:row})} aria-label={`${recordName(row)} ni o‘chirish`}><Trash2 size={14}/>O‘chirish</button>}{kind==='years'&&<button className="text-button" onClick={()=>{setYearId(row.id);changeKind('terms');}}>Choraklar</button>}{kind==='years'&&row.status==='CLOSED'&&<button className="text-button" disabled={saving} onClick={()=>archive(row)}><Archive size={14}/>Arxivlash</button>}</div></td></tr>;})}</tbody></table></div>}
      <div className="pagination"><p className="muted" aria-live="polite">Jami: {total} · {cursors.length}-sahifa</p>{kind!=='terms'&&<div><Button secondary disabled={busy||cursors.length===1} onClick={()=>{setBusy(true);setCursors(value=>value.slice(0,-1));}}><ChevronLeft size={16}/>Oldingi</Button><Button secondary disabled={busy||!next} onClick={()=>{setBusy(true);setCursors(value=>[...value,next]);}}>Keyingi<ChevronRight size={16}/></Button></div>}</div>
    </section>
    {deleting&&<CatalogDeleteDialog key={deleting.record.id} target={deleting} onClose={()=>setDeleting(null)} onDeleted={()=>{setDeleting(null);setNotice('O‘chirildi. Amal o‘zgarishlar jurnaliga yozildi.');refresh();}}/>}
    <dialog className="academic-dialog" ref={dialog} onClose={()=>setFormOpen(false)} onCancel={e=>{e.preventDefault();close();}}>
      {formOpen&&<><div className="card-heading"><div><span className="eyebrow">{academicNames[kind]}</span><h2 data-ui-title="dialog">{editing?'Yozuvni tahrirlash':'Yangi yozuv qo‘shish'}</h2></div><button className="icon-button" onClick={close} disabled={saving} aria-label="Formani yopish"><X size={20}/></button></div>
      <form key={`${kind}-${editing?.id??'new'}`} onSubmit={save} onChange={()=>setDirty(true)}>
        {kind==='classes'&&!editing&&<label>O‘quv yili<select name="academicYearId" aria-label="Yangi sinf o‘quv yili" required defaultValue={yearId}>{years.filter(year=>!['CLOSED','ARCHIVED'].includes(year.status??'')).map(year=><option key={year.id} value={year.id}>{year.name}</option>)}</select></label>}
        <div className="academic-fields">{fields[kind].map(field=>{const value=editing?.[field.key as keyof AcademicRecord];const defaultValue=field.type==='date'?dateInput(typeof value==='string'?value:undefined):value??(field.key==='type'?'GENERAL':field.key==='shift'?'MORNING':field.key==='grade'?'7':field.key==='label'?'A':field.key==='capacity'?'30':field.key==='order'?String([1,2,3,4].find(order=>!rows.some(row=>row.order===order))??4):'');return <label key={field.key}>{field.label}{field.options?<select name={field.key} aria-label={field.label} required defaultValue={String(defaultValue)}>{Object.entries(field.options).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>:<input name={field.key} aria-label={field.label} type={field.type??'text'} required={!field.optional} defaultValue={String(defaultValue)} maxLength={field.maxLength} min={field.type==='date'?kind==='terms'?dateInput(selectedYear?.startDate):'2000-01-01':field.min} max={field.type==='date'?kind==='terms'?dateInput(selectedYear?.endDate):'2099-12-31':field.max} pattern={field.key==='code'?'[A-Za-z0-9]([A-Za-z0-9]|_|-){0,39}':undefined}/>}</label>;})}</div>
        {kind==='classes'&&<label>Asosiy xona<select name="mainRoomId" aria-label="Asosiy xona" defaultValue={editing?.mainRoomId??''}><option value="">Biriktirilmagan</option>{rooms.filter(room=>room.active||room.id===editing?.mainRoomId).map(room=><option key={room.id} value={room.id}>{room.name} · {room.capacity} o‘rin</option>)}</select></label>}
        {editing&&(kind==='years'||kind==='terms'?<label>Holat<select name="status" aria-label="Yozuv holati" defaultValue={editing.status}>{(kind==='years'?['DRAFT','ACTIVE','CLOSED','ARCHIVED']:['PLANNED','OPEN','CLOSED']).map(value=><option key={value} value={value}>{statusNames[value]}</option>)}</select></label>:<label>Holat<select name="active" aria-label="Yozuv holati" defaultValue={String(editing.active)}><option value="true">Faol</option><option value="false">Arxiv</option></select></label>)}
        <p className="academic-note">{kind==='years'||kind==='terms'?'Tugash kuni davrga kiradi. Yopilgan yil va chorakni hozircha qayta ochib bo‘lmaydi.':kind==='classes'?'Kod Excel namunasidagi sinf_kodi bilan bir xil bo‘ladi. Asosiy xona barcha darslar shu xonada o‘tishini anglatmaydi.':'Kod Excel importi va biriktirishlarda ishlatiladi.'}</p>
        {formError&&<p role="alert" className="alert error">{formError}</p>}
        <div className="form-actions"><Button disabled={saving}>{saving?'Saqlanmoqda…':'Saqlash'}</Button><Button type="button" secondary disabled={saving} onClick={close}>Bekor qilish</Button></div>
      </form></>}
    </dialog>
  </>;
}
