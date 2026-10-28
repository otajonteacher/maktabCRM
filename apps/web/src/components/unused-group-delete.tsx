'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Dialog } from './student-controls';
export type UnusedDeletionResult = {
    deletedIds: string[];
    schemeDeleted: boolean;
    remaining: number;
};
type Preview = {
    context?:string;
    token: string;
    cancelScheme: boolean;
    remaining: number;
    groups: {
        id: string;
        name: string;
        code: string;
    }[];
};
export function UnusedGroupDelete({ id, version, onClose, onSaved, cancel = false }: {
    cancel?: boolean;
    id: string;
    version: number;
    onClose: () => void;
    onSaved: (r: UnusedDeletionResult) => void;
}) {
    const [preview, setPreview] = useState<Preview | null>(null), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [loading, setLoading] = useState(true);
    useEffect(() => { const c = new AbortController(); api<Preview>('/group-deletion/' + id + (cancel ? '/cancel-preview' : '/preview'), { method: 'POST', body: JSON.stringify({ version }), signal: c.signal }).then(p => { if (!c.signal.aborted) {
        setPreview(p);
        setError('');
    } }).catch(e => { if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : 'Guruhni tekshirib bo‘lmadi.'); }).finally(() => { if (!c.signal.aborted)
        setLoading(false); }); return () => c.abort(); }, [id, version, cancel]);
    async function save() { if (!preview || busy || reason.trim().length < 5)
        return; setBusy(true); setError(''); try {
        const r = await api<UnusedDeletionResult>('/group-deletion/' + id + (cancel ? '/cancel-confirm' : '/confirm'), { method: 'POST', body: JSON.stringify({ token: preview.token, reason: reason.trim() }) });
        onSaved(r);
    }
    catch (e) {
        setPreview(null);
        setError(e instanceof Error ? e.message : 'Amal bajarilmadi.');
    }
    finally {
        setBusy(false);
    } }
    return <Dialog title={cancel ? "Xato yaratilgan guruhni bekor qilish" : "Foydalanilmagan guruhni o‘chirish"} className="cg-dialog cg-subject-dialog school-settings settings-design" onClose={() => !busy && onClose()}><form aria-busy={busy || loading} onSubmit={e => { e.preventDefault(); void save(); }}>{loading && <p role="status">Guruh va barcha biriktirishlar tekshirilmoqda…</p>}{error && <p role="alert" className="alert error">{error}</p>}{preview && <>{preview.context&&<p><strong>{preview.context}</strong></p>}<p className="cg-result">{cancel ? (preview.cancelScheme ? 'Quyidagi ikkala guruh va sxema birga bekor qilinadi. Oldingi a’zolik tarixi saqlanadi.' : 'Tanlangan guruh bekor qilinadi. Oldingi a’zolik tarixi saqlanadi; qolgan guruhlar o‘zgarmaydi.') : preview.cancelScheme ? 'Sinf bitta guruh bo‘lib qolmasligi uchun quyidagi guruhlar va ularning bo‘linish sxemasi birgalikda bekor qilinadi. Ikkalasida ham hech qanday biriktirish bo‘lmasligi shart.' : 'Faqat quyidagi foydalanilmagan guruh o‘chiriladi. Boshqa guruhlar o‘z holatida qoladi.'}</p><ul>{preview.groups.map(g => <li key={g.id}><strong>{g.name}</strong> <small>{g.code}</small></li>)}</ul><p className="ss-help">Natija: {preview.remaining} ta guruh qoladi. Saqlangan tarix va audit yozuvlari o‘chirilmaydi.</p><label>{cancel ? "Bekor qilish sababi" : "O‘chirish sababi"}<textarea required minLength={5} maxLength={300} value={reason} disabled={busy} onChange={e => setReason(e.target.value)}/></label></>}<footer><button type="button" className="ss-secondary" disabled={busy} onClick={onClose}>{cancel ? "Ortga" : "Bekor qilish"}</button><button className="ss-primary" disabled={busy || !preview || reason.trim().length < 5}>{busy ? 'Saqlanmoqda…' : cancel ? (preview?.groups.length===2 ? '2 ta guruhni bekor qilish' : 'Guruhni bekor qilish') : (preview?.groups.length ?? 0) + ' ta guruhni o‘chirish'}</button></footer></form></Dialog>;
}
