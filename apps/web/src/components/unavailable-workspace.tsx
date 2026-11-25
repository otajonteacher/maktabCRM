'use client';
import {EmployeeModuleLinks} from "./employee-module-links";
import { useState } from 'react';
import { GraduationCap, LogOut, Wallet } from 'lucide-react';
import { Button } from './button';
import { api } from '@/lib/api';

export function UnavailableWorkspace({ name, role }: { name: string; role: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function logout() {
    setBusy(true); setError('');
    try { await api('/auth/logout', { method: 'POST' }); window.location.assign('/login'); }
    catch { setError('Chiqish bajarilmadi. Qayta urinib ko‘ring.'); setBusy(false); }
  }
  return <main className="login-shell"><section className="login-card">
    <div className="login-logo">{role === 'ACCOUNTANT' ? <Wallet size={28}/> : <GraduationCap size={28}/>}</div>
    <h1>{role === 'ACCOUNTANT' ? 'Buxgalter kabineti' : 'Shaxsiy kabinet'}</h1>
    <p>{name}, tizimga muvaffaqiyatli kirdingiz.</p>
    <p className="muted">Bu bo‘lim hozir tayyorlanmoqda. Ishga tushgach, vazifangizga mos imkoniyatlar shu yerda ochiladi.</p>
    <EmployeeModuleLinks inline/>
    {error && <p role="alert" className="error">{error}</p>}
    <Button disabled={busy} onClick={logout}><LogOut size={16}/>{busy ? 'Chiqilmoqda…' : 'Tizimdan chiqish'}</Button>
  </section></main>;
}
