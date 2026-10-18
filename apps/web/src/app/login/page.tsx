'use client';
import { FormEvent, useState } from 'react';
import { LockKeyhole, ShieldCheck, GraduationCap } from 'lucide-react';
import { Button } from '@/components/button';
import { api } from '@/lib/api';
import {PasswordInput} from '@/components/password-input';
export default function Login() {
  const [step, setStep] = useState<'password'|'enroll'|'verify'|'recovery'>('password');
  const [setup, setSetup] = useState<{secret: string; qr: string}|null>(null);
  const [codes, setCodes] = useState<string[]>([]); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); setBusy(true); setError('');
    try {
      if (step === 'password') {
        const result = await api<{next: 'enroll'|'verify'|'dashboard'|'password-change'}>('/auth/login', {method: 'POST', body: JSON.stringify({login: String(data.get('login')).trim(), password: data.get('password')})});
        form.reset();
        if(result.next==='dashboard'||result.next==='password-change'){window.location.assign(result.next==='dashboard'?'/dashboard':'/account/password');return}
        if (result.next === 'enroll') setSetup(await api('/auth/setup'));
        setStep(result.next);
      } else {
        const result = await api<{recoveryCodes: string[]}>('/auth/mfa', {method: 'POST', body: JSON.stringify({code: String(data.get('code')).trim().replace(/\s/g, '')})});
        setSetup(null); form.reset();
        if (result.recoveryCodes.length) {setCodes(result.recoveryCodes); setStep('recovery');} else window.location.assign('/dashboard');
      }
    } catch (e) {setError(e instanceof Error ? e.message : 'Kirish amalga oshmadi.'); if (step === 'password') form.reset();} finally {setBusy(false);}
  }
  return <main className="login-shell"><section className="login-card"><div className="login-logo"><GraduationCap size={28}/></div><h1>MaktabCRM</h1><p className="muted">Himoyalangan shaxsiy kabinet</p>
    {step === 'password' ? <form onSubmit={submit}><label>Login<input name="login" required autoComplete="username" maxLength={64}/></label><label>Parol<PasswordInput name="password" required autoComplete="current-password" maxLength={128}/></label>{error && <p role="alert" className="error">{error}</p>}<Button disabled={busy}>{busy ? 'Tekshirilmoqda…' : 'Davom etish'}<LockKeyhole size={16}/></Button></form>
    : step === 'recovery' ? <div><h2>Zaxira kodlarini saqlang</h2><p className="muted">Har biri bir marta ishlatiladi. Bu kodlar qayta ko‘rsatilmaydi. Ularni chatga yubormang.</p><div className="recovery-codes">{codes.map(c => <code key={c}>{c}</code>)}</div><Button onClick={() => window.location.assign('/dashboard')}>Saqladim, kabinetga o‘tish</Button></div>
    : <form onSubmit={submit}><h2>{step === 'enroll' ? 'Autentifikatorni ulang' : 'Qo‘shimcha tasdiqlash'}</h2>{setup && <><p className="muted">Authenticator ilovasida QRni skanerlang yoki ushbu kalitni kiriting.</p><img className="qr" src={setup.qr} width="220" height="220" alt="Shaxsiy autentifikator QR kodi"/><code className="setup-key">{setup.secret}</code></>}<label>{step === 'enroll' ? '6 xonali kod' : 'Autentifikator yoki zaxira kodi'}<input name="code" required autoComplete="one-time-code" maxLength={32} inputMode={step === 'enroll' ? 'numeric' : 'text'}/></label>{error && <p role="alert" className="error">{error}</p>}<Button disabled={busy}>{busy ? 'Tekshirilmoqda…' : 'Tasdiqlash'}</Button><button className="text-button" type="button" onClick={() => {setStep('password'); setSetup(null); setError('');}}>Qayta kirish</button></form>}
    <div className="login-foot"><ShieldCheck size={16}/>Ochiq ro‘yxatdan o‘tish mavjud emas</div></section></main>;
}
