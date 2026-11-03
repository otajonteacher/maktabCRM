'use client';
import { Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Select as UiSelect, Textarea as UiTextarea } from "./compact-ui";

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button } from './button';
import { Dialog, Pagination } from './student-controls';
type Profile = {
    id: string;
    lastName: string;
    firstName: string;
    middleName: string;
};
type Permission = {
    userId: string;
    canRead: boolean;
    canCorrect: boolean;
    canReopen: boolean;
    version: number;
};
type Accounts = {
    users: {
        id: string;
        name: string;
        login: string;
        role: string;
        active: boolean;
        version:number;
    }[];
    permissions: Permission[];
    profiles: Record<string, Profile[]>;
    page: number;
    hasNext: boolean;
};
const roleNames: Record<string, string> = { TEACHER: 'O‘qituvchi', PARENT: 'Ota-ona / vasiy', STUDENT: 'O‘quvchi', ASSISTANT: 'Yordamchi' };
export function JournalAccounts() {
    const [accountState,setAccountState]=useState<{id:string;name:string;active:boolean;version:number}|null>(null),[stateReason,setStateReason]=useState('');
    const [data, setData] = useState<Accounts | null>(null), [page, setPage] = useState(1), [q, setQ] = useState(''), [search, setSearch] = useState(''), [role, setRole] = useState('TEACHER'), [profile, setProfile] = useState(''), [login, setLogin] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [revision, setRevision] = useState(0), [permission, setPermission] = useState<Permission | null>(null), [reason, setReason] = useState('');
    useEffect(() => { const c = new AbortController(); api<Accounts>('/journal/accounts?' + new URLSearchParams({ page: String(page), ...(search ? { q: search } : {}) }), { signal: c.signal }).then(d => { if (!c.signal.aborted) {
        setData(d);
        setProfile('');
    } }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Akkauntlar ochilmadi.'); }); return () => c.abort(); }, [page, search, revision]);
    async function create(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); setNotice(''); try {
        await api('/journal/accounts', { method: 'POST', body: JSON.stringify({ role, profileId: profile, login, password }) });
        setPassword('');
        setLogin('');
        setNotice('Akkaunt yaratildi. Birinchi kirishda autentifikator ulash talab qilinadi.');
        setRevision(x => x + 1);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Akkaunt yaratilmadi.');
    }
    finally {
        setBusy(false);
    } }
    async function savePermission(e: React.FormEvent) { e.preventDefault(); if (!permission)
        return; setBusy(true); setError(''); try {
        const { userId, ...body } = permission;
        await api('/journal/permissions/' + userId, { method: 'POST', body: JSON.stringify({ ...body, reason }) });
        setPermission(null);
        setReason('');
        setRevision(x => x + 1);
        setNotice('Jurnal huquqlari yangilandi va auditga yozildi.');
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Huquqlar saqlanmadi.');
    }
    finally {
        setBusy(false);
    } }
    async function changeState(e:React.FormEvent){e.preventDefault();if(!accountState)return;setBusy(true);setError('');try{await api('/journal/accounts/'+accountState.id+'/state',{method:'POST',body:JSON.stringify({active:!accountState.active,version:accountState.version,reason:stateReason})});setAccountState(null);setStateReason('');setRevision(x=>x+1);setNotice('Kirish holati yangilandi. Oldingi sessiyalar bekor qilindi.')}catch(e){setError(e instanceof Error?e.message:'Amal bajarilmadi.')}finally{setBusy(false)}}
    return <><UiCard as="section" className="card"><UiPageHeader level="card" as="div" className="card-heading"><div><h2>Jurnal uchun shaxsiy akkauntlar</h2><p className="muted">Profil avtomatik kirish huquqi bermaydi. Tasdiqlangan profilga alohida akkaunt yarating.</p></div></UiPageHeader>{error && <p className="alert error" role="alert">{error}</p>}{notice && <p className="alert success" role="status">{notice}</p>}<form className="journal-search" onSubmit={e => { e.preventDefault(); setSearch(q); setPage(1); }}><label>Profilni qidirish<UiInput maxLength={80} value={q} onChange={e => setQ(e.target.value)} placeholder="Ism yoki familiya"/></label><Button secondary>Qidirish</Button></form><form aria-busy={busy} onSubmit={create}><div className="journal-policy-grid"><label>Akkaunt turi<UiSelect value={role} onChange={e => { setRole(e.target.value); setProfile(''); }}>{['TEACHER', 'PARENT', 'STUDENT'].map(r => <option value={r} key={r}>{roleNames[r]}</option>)}</UiSelect></label><label>Profil<UiSelect required value={profile} onChange={e => setProfile(e.target.value)}><option value="">Profilni tanlang</option>{data?.profiles[role]?.map(p => <option value={p.id} key={p.id}>{p.lastName} {p.firstName} {p.middleName}</option>)}</UiSelect></label><label>Login<UiInput required pattern="[a-z0-9_.\-]{3,64}" minLength={3} maxLength={64} value={login} onChange={e => setLogin(e.target.value)} autoComplete="off"/></label><label>Boshlang‘ich parol<UiInput required type="password" minLength={14} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password"/></label></div><div><Button disabled={busy || !profile}>Akkaunt yaratish</Button></div><p className="muted">Parol serverdan qaytarilmaydi yoki auditga yozilmaydi. Ota-ona faqat tasdiqlangan vasiylik bog‘lanishidagi farzandini ko‘radi.</p></form></UiCard><UiCard as="section" className="card"><h2>Akkauntlar va jurnal vakolatlari</h2><div className="journal-policy-list">{data?.users.map(u => <div key={u.id} className="journal-account-row"><div><strong>{u.name}</strong><small>{u.login} · {roleNames[u.role]} · {u.active ? 'Faol' : 'Yopilgan'}</small></div><Button secondary disabled={busy} onClick={()=>{setStateReason('');setAccountState(u)}}>{u.active?'Kirishni bloklash':'Kirishni tiklash'}</Button>{u.role === 'ASSISTANT' && <Button secondary onClick={() => { setReason(''); setPermission(data.permissions.find(p => p.userId === u.id) || { userId: u.id, version: 0, canRead: false, canCorrect: false, canReopen: false }); }}>Jurnal huquqlari</Button>}</div>)}</div><Pagination total={data?.users.length || 0} count={data?.users.length || 0} index={page} busy={busy} previous={page > 1 ? () => setPage(page - 1) : undefined} next={data?.hasNext ? () => setPage(page + 1) : undefined}/></UiCard>{accountState&&<Dialog title={accountState.active?'Akkauntga kirishni bloklash':'Akkauntga kirishni tiklash'} onClose={()=>{if(!busy)setAccountState(null)}}><form aria-busy={busy} onSubmit={changeState}><p><strong>{accountState.name}</strong></p><p className="muted">Oldingi sessiyalar va tugallanmagan kirish urinishlari bekor qilinadi. Profil, baholar va tarix saqlanadi.</p><label>Sabab<UiTextarea required minLength={5} maxLength={300} value={stateReason} onChange={e=>setStateReason(e.target.value)}/></label><Button disabled={busy}>Tasdiqlash</Button>{error&&<p className="error" role="alert">{error}</p>}</form></Dialog>}{permission && <Dialog title="Yordamchining jurnal huquqlari" onClose={() => { if (!busy)
        setPermission(null); }}><form aria-busy={busy} onSubmit={savePermission}>{(['canRead', 'canCorrect', 'canReopen'] as const).map((key, i) => <label className="journal-checkbox" key={key}><UiInput type="checkbox" checked={permission[key]} onChange={e => setPermission({ ...permission, [key]: e.target.checked, ...(key === 'canRead' && !e.target.checked ? { canCorrect: false, canReopen: false } : {}) })} disabled={key !== 'canRead' && !permission.canRead}/>{['Jurnalni ko‘rish', 'Sababli tuzatish', 'Vaqtli ruxsat va chorakni boshqarish'][i]}</label>)}<label>Sabab<UiTextarea required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}/></label><Button disabled={busy}>Huquqlarni saqlash</Button>{error && <p className="error" role="alert">{error}</p>}</form></Dialog>}</>;
}
