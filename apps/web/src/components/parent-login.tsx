'use client';
import { Button as UiButton, Input as UiInput } from "./compact-ui";

import {FormEvent,useEffect,useState} from 'react';
import {api} from '@/lib/api';
import {parentPhone,parentPost} from '@/lib/parents';
import {Button} from './button';
export function ParentLogin({back}:{back:()=>void}){
 const [phone,setPhone]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[wait,setWait]=useState(0);
 useEffect(()=>{if(!wait)return;const timer=setTimeout(()=>setWait(n=>Math.max(0,n-1)),1000);return()=>clearTimeout(timer)},[wait]);
 async function request(){setBusy(true);setError('');try{const result=await api<{message:string}>('/auth/parent/request',parentPost({phone:parentPhone(phone)}));setNotice(result.message);setCode('');setSent(true);setWait(60);}catch(e){setError(e instanceof Error?e.message:'SMS-kod so‘ralmadi.')}finally{setBusy(false)}}
 async function submit(e:FormEvent){e.preventDefault();if(!sent){await request();return;}setBusy(true);setError('');try{await api('/auth/parent/verify',parentPost({phone:parentPhone(phone),code}));setCode('');window.location.assign('/dashboard');}catch(e){setCode('');setError(e instanceof Error?e.message:'Kodni tekshiring.')}finally{setBusy(false)}}
 return <form onSubmit={submit} aria-busy={busy}><h2>Ota-ona kabineti</h2><p className="muted">Telefon raqamingizga yuborilgan bir martalik SMS-kod bilan kiring.</p><label>Telefon raqami<UiInput required type="tel" autoComplete="tel" maxLength={24} placeholder="+998 90 123 45 67" value={phone} disabled={sent||busy} onChange={e=>setPhone(e.target.value)}/></label>{sent&&<label>6 xonali SMS-kod<UiInput required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label>}{notice&&<p role="status" className="muted">{notice}</p>}{error&&<p role="alert" className="error">{error}</p>}<Button disabled={busy}>{busy?'Tekshirilmoqda…':sent?'Kabinetga kirish':'SMS-kod olish'}</Button>{sent&&<><UiButton type="button" className="text-button" disabled={busy||wait>0} onClick={()=>void request()}>{wait?`${wait} soniyadan keyin qayta yuborish`:'SMS-kodni qayta yuborish'}</UiButton><UiButton type="button" className="text-button" disabled={busy} onClick={()=>{setSent(false);setCode('');setNotice('');setError('')}}>Telefon raqamini o‘zgartirish</UiButton></>}<UiButton type="button" className="text-button" disabled={busy} onClick={back}>Xodim sifatida kirish</UiButton></form>;
}
