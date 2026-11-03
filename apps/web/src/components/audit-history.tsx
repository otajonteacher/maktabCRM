'use client';
import { Button as UiButton, Card as UiCard, Input as UiInput, PageHeader as UiPageHeader, Pagination as UiPagination, Select as UiSelect } from "./compact-ui";

import {FormEvent, useEffect, useState} from 'react';
import {ChevronLeft, ChevronRight, Filter, RefreshCw} from 'lucide-react';
import {Button} from '@/components/button';
import {AuditTable} from '@/components/audit-table';
import {api} from '@/lib/api';
import {AuditPage, actionNames} from '@/lib/audit';
type Filters = {from: string; to: string; actorId: string; action: string};
const emptyFilters: Filters = {from: '', to: '', actorId: '', action: ''};
export function AuditHistory() {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [actors, setActors] = useState<{id: string; name: string}[]>([]);
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [page, setPage] = useState<AuditPage>({items: [], nextCursor: null});
  const [busy, setBusy] = useState(true); const [error, setError] = useState(''); const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<{items: typeof actors}>('/audit/actors', {signal: controller.signal}).then(data => setActors(data.items)).catch(() => {if (!controller.signal.aborted) setError('Foydalanuvchilar ro‘yxati yuklanmadi. Yangilab ko‘ring.');});
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController(); const params = new URLSearchParams({limit: '20'});
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    const cursor = cursors.at(-1); if (cursor) params.set('cursor', cursor);
    setBusy(true); setError('');
    api<AuditPage>(`/audit?${params}`, {signal: controller.signal}).then(data => {if (!controller.signal.aborted) setPage(data);}).catch(e => {if (!controller.signal.aborted) {setPage({items: [], nextCursor: null}); setError(e instanceof Error ? e.message : 'Tarix yuklanmadi.');}}).finally(() => {if (!controller.signal.aborted) setBusy(false);});
    return () => controller.abort();
  }, [filters, cursors, revision]);
  function submit(e: FormEvent) {e.preventDefault(); if (draft.from && draft.to && draft.from > draft.to) {setError('Boshlanish sanasi tugash sanasidan keyin bo‘lmasin.'); return;} setBusy(true); setFilters({...draft}); setCursors([null]);}
  function reset() {setBusy(true); setDraft(emptyFilters); setFilters({...emptyFilters}); setCursors([null]);}
  return <UiCard as="section" className="card audit-history">
    <UiPageHeader level="card" as="div" className="card-heading"><div><h2>Barcha o‘zgarishlar</h2><p className="muted">Maktab vaqti bo‘yicha · Har sahifada 20 tagacha yozuv</p></div><Button secondary disabled={busy} onClick={() => {setBusy(true); setCursors([null]); setRevision(value => value + 1);}}><RefreshCw size={16}/>Yangilash</Button></UiPageHeader>
    <form data-ui="filters" className="audit-filters" onSubmit={submit}>
      <label>Boshlanish sanasi<UiInput type="date" min="2000-01-01" max="2099-12-31" value={draft.from} onChange={e => setDraft({...draft, from: e.target.value})}/></label>
      <label>Tugash sanasi<UiInput type="date" min="2000-01-01" max="2099-12-31" value={draft.to} onChange={e => setDraft({...draft, to: e.target.value})}/></label>
      <label>Foydalanuvchi<UiSelect aria-label="Foydalanuvchi" value={draft.actorId} onChange={e => setDraft({...draft, actorId: e.target.value})}><option value="">Barchasi</option>{actors.map(actor => <option key={actor.id} value={actor.id}>{actor.name}</option>)}</UiSelect></label>
      <label>Amal<UiSelect aria-label="Amal" value={draft.action} onChange={e => setDraft({...draft, action: e.target.value})}><option value="">Barcha amallar</option>{Object.entries(actionNames).map(([action, name]) => <option key={action} value={action}>{name}</option>)}</UiSelect></label>
      <div className="filter-actions"><Button disabled={busy}><Filter size={16}/>Filtrlash</Button><UiButton type="button" className="text-button" onClick={reset} disabled={busy}>Tozalash</UiButton></div>
    </form>
    {error && <p role="alert" className="alert error">{error}</p>}
    <div aria-busy={busy}>{busy ? <p className="empty" role="status">Tarix yuklanmoqda…</p> : <AuditTable items={page.items} full/>}</div>
    <UiPagination as="div" className="pagination"><p className="muted" aria-live="polite">{cursors.length}-sahifa · {busy ? '…' : page.items.length} ta yozuv</p><div><Button secondary disabled={busy || cursors.length === 1} onClick={() => {setBusy(true); setCursors(value => value.slice(0, -1));}}><ChevronLeft size={16}/>Oldingi</Button><Button secondary disabled={busy || !page.nextCursor} onClick={() => {setBusy(true); setCursors(value => [...value, page.nextCursor]);}}>Keyingi<ChevronRight size={16}/></Button></div></UiPagination>
  </UiCard>;
}
