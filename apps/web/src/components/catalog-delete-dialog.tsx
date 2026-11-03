'use client';
import { Button as UiButton, Input as UiInput, Modal as UiModal, PageHeader as UiPageHeader, Textarea as UiTextarea } from "./compact-ui";

import {FormEvent, useEffect, useId, useRef, useState} from 'react';
import {Trash2, X} from 'lucide-react';
import {Button} from '@/components/button';
import {api} from '@/lib/api';
import {AcademicRecord, recordName} from '@/lib/academic';

export type DeleteTarget = {kind:'subjects'|'rooms'|'classes'|'staff';record:AcademicRecord};
export function CatalogDeleteDialog({target,onClose,onDeleted}:{target:DeleteTarget;onClose:()=>void;onDeleted:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);const titleId=useId();const pending=useRef(false);
  const [confirmation,setConfirmation]=useState('');const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const valid=confirmation.trim().toUpperCase()===target.record.code?.toUpperCase()&&reason.trim().length>=5&&reason.trim().length<=300;
  useEffect(()=>{dialog.current?.showModal();},[]);
  function close(){if(!pending.current)onClose();}
  async function remove(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(pending.current||!valid)return;pending.current=true;setBusy(true);setError('');
    try {
      await api(`${target.kind==='staff'?'/staff':'/academic/'+target.kind}/${target.record.id}`,{method:'DELETE',body:JSON.stringify({version:target.record.version,confirmation,reason})});
      onDeleted();
    } catch(e) {setError(e instanceof Error?e.message:'O‘chirish bajarilmadi.');}
    finally {pending.current=false;setBusy(false);}
  }
  return <UiModal ref={dialog} className="academic-dialog delete-dialog" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();close();}}>
    <UiPageHeader level="card" as="div" className="card-heading"><h2 data-ui-title="dialog" id={titleId}>{target.kind==='subjects'?'Fanni o‘chirish':target.kind==='classes'?'Sinfni o‘chirish':target.kind==='staff'?'Xodimni o‘chirish':'Xonani o‘chirish'}</h2><UiButton plain className="icon-button" disabled={busy} onClick={close} aria-label="O‘chirish oynasini yopish"><X size={20}/></UiButton></UiPageHeader>
    <p className="delete-warning">«{recordName(target.record)}» ({target.record.code}) butunlay o‘chiriladi. Bu amalni qaytarib bo‘lmaydi. O‘chirish va uning sababi o‘zgarishlar jurnalida saqlanadi.</p>
    {target.kind==='staff'&&<p className="academic-note">Faqat ishlatilmagan xodim kartasi o‘chiriladi. Sinf, guruh, reja, jadval, jurnal, imtihon, xabar yoki kirish akkauntiga bog‘langan xodim o‘chirilmaydi; uning ish holatini o‘zgartiring.</p>}
    {target.kind==='rooms'&&<p className="academic-note">Sinfga biriktirilgan, jumladan eski yoki arxivlangan sinf ishlatgan xona o‘chirilmaydi. Tarixni saqlash uchun arxiv holatidan foydalanishingiz mumkin.</p>}
    {target.kind==='classes'&&<p className="academic-note">Faqat ishlatilmagan sinf o‘chiriladi. Oldin o‘quvchi biriktirilgan yoki reja, jurnal, imtihon va boshqa ma’lumotlarga bog‘langan sinfning tarixi saqlanadi. Bunday sinfni arxivlash mumkin.</p>}
    <form onSubmit={remove}>
      <label>Tasdiqlash kodi<UiInput aria-label="Tasdiqlash kodi" autoComplete="off" autoFocus required maxLength={40} disabled={busy} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/><small>O‘chirishni tasdiqlash uchun <strong>{target.record.code}</strong> kodini kiriting.</small></label>
      <label>O‘chirish sababi<UiTextarea aria-label="O‘chirish sababi" required minLength={5} maxLength={300} rows={3} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}/><small>5–300 belgi. Parol yoki boshqa maxfiy qiymatlarni yozmang.</small></label>
      {error&&<p className="alert error" role="alert">{error}</p>}
      <div className="form-actions"><Button className="danger-button" disabled={busy||!valid}><Trash2 size={16}/>{busy?'O‘chirilmoqda…':'O‘chirishni tasdiqlash'}</Button><Button type="button" secondary disabled={busy} onClick={close}>Bekor qilish</Button></div>
    </form>
  </UiModal>;
}
