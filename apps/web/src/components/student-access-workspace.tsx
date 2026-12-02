'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useUnsaved } from '@/lib/use-unsaved';
import { StaffLoginCards } from './staff-login-cards';
import styles from './student-access-workspace.module.css';

const base = '/student-logins';
const stateLabels = { NONE: 'Hisob ochilmagan', ACTIVE: 'Faol', BLOCKED: 'Bloklangan' };
type AccountState = keyof typeof stateLabels;
type Row = {
  id: string; name: string; employeeNo: string; classCode: string | null;
  state: AccountState; action: 'CREATE' | 'SKIP' | 'CONVERT'; resetVersion: number | null;
};
type ClassOption = { id: string; code: string; academicYear: { id: string; name: string } };
type Directory = { items: Row[]; hasNext: boolean; total: number };
type Roster = { ids: string[]; roster: string };
type Scope = { classId?: string; roster?: string };
type Preview = { snapshot: string; create: number; skipped: number; items: Row[] };
type Batch = { ids: string[]; snapshot: string; requestKey: string; count: number };
type Package = { id: string; count: number };
type Reset = { row: Row; key: string; reason: string };

const post = (body: object) => ({ method: 'POST', body: JSON.stringify(body) });
const message = (e: unknown) => e instanceof Error ? e.message : 'Amal bajarilmadi. Qayta urinib ko‘ring.';

export function StudentTabs({ current, canIssueLogin }: {
  current?: 'list' | 'withdrawn' | 'access'; canIssueLogin: boolean;
}) {
  return <nav className="pd-tabs" aria-label="O‘quvchilar bo‘limlari">
    <Link href="/dashboard/students" aria-current={current === 'list' ? 'page' : undefined}>Ro‘yxat</Link>
    <Link href="/dashboard/students?status=WITHDRAWN" aria-current={current === 'withdrawn' ? 'page' : undefined}>Ketganlar</Link>
    {canIssueLogin && <Link href="/dashboard/students?tab=access" aria-current={current === 'access' ? 'page' : undefined}>Kirish hisoblari</Link>}
  </nav>;
}

export function StudentAccessWorkspace({ initialPupil }: { initialPupil?: string }) {
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [year, setYear] = useState('');
  const [classId, setClassId] = useState('');
  const [pupil, setPupil] = useState(initialPupil ?? '');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [state, setState] = useState<AccountState | ''>('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [data, setData] = useState<Directory | null>(null);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [scope, setScope] = useState<Scope>({});
  const [batches, setBatches] = useState<Batch[]>([]);
  const [summary, setSummary] = useState<{ create: number; existing: number; blocked: number; other: number } | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const [packages, setPackages] = useState<Package[]>([]);
  const [openPackage, setOpenPackage] = useState('');
  const [reset, setReset] = useState<Reset | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [directoryError, setDirectoryError] = useState('');
  const held = useRef(false);
  useUnsaved(busy);

  useEffect(() => {
    const controller = new AbortController();
    api<ClassOption[]>(base + '/classes', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) {
        setClasses(result);
        setYear(result[0]?.academicYear.id ?? '');
      }
    }).catch(e => { if (!controller.signal.aborted) setError(message(e)); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const params = new URLSearchParams({ page: String(page) });
    if (classId) params.set('classId', classId);
    if (search) params.set('search', search);
    if (state) params.set('state', state);
    if (pupil) params.set('pupil', pupil);
    setLoading(true);
    setDirectoryError('');
    api<Directory>(base + '?' + params, { signal })
      .then(result => { if (!signal.aborted) setData(result); })
      .catch(e => { if (!signal.aborted) { setData(null); setDirectoryError(message(e)); } })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [classId, search, state, pupil, page, revision]);

  async function run(action: () => Promise<void>) {
    if (held.current) return;
    held.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (e) { setError(message(e)); }
    finally { held.current = false; setBusy(false); }
  }

  function clearPreview() {
    setSummary(null);
    setBatches([]);
    setReviewed(false);
  }

  function changeClass(id: string) {
    setClassId(id);
    setPupil('');
    setPage(1);
    setIds([]);
    setRoster(null);
    setScope({});
    clearPreview();
  }

  async function readRoster() {
    return api<Roster>(base + '/classes/' + classId + '/roster');
  }

  async function preview() {
    const current = classId ? await readRoster() : null;
    if (roster && current?.roster !== roster.roster)
      throw new Error('Sinf ro‘yxati o‘zgargan. Butun sinfni qayta tanlang.');
    const nextScope = current ? { classId, roster: current.roster } : {};
    const epoch = [...ids].sort();
    const next: Batch[] = [];
    const totals = { create: 0, existing: 0, blocked: 0, other: 0 };
    for (let offset = 0; offset < epoch.length; offset += 100) {
      const part = epoch.slice(offset, offset + 100);
      const result = await api<Preview>(base + '/preview', post({ ids: part, ...nextScope, createOnly: true }));
      totals.create += result.create;
      for (const row of result.items) {
        if (row.action === 'CREATE') continue;
        if (row.state === 'BLOCKED') totals.blocked++;
        else if (row.state === 'ACTIVE') totals.existing++;
        else totals.other++;
      }
      if (result.create) next.push({ ids: part, snapshot: result.snapshot, requestKey: crypto.randomUUID(), count: result.create });
    }
    setScope(nextScope);
    setSummary(totals);
    setBatches(next);
    setReviewed(true);
  }

  function addPackage(pack: Package) {
    setPackages(previous => previous.some(p => p.id === pack.id) ? previous : [...previous, pack]);
    setOpenPackage(pack.id);
  }

  async function create() {
    for (const batch of batches) {
      const pack = await api<Package>(base + '/create', post({
        ids: batch.ids, requestKey: batch.requestKey, snapshot: batch.snapshot, ...scope, createOnly: true,
      }));
      addPackage(pack);
      setBatches(previous => previous.filter(part => part.requestKey !== batch.requestKey));
      setIds(previous => previous.filter(id => !batch.ids.includes(id)));
      refresh(n => n + 1);
    }
    setIds([]);
  }

  const years = [...new Map(classes.map(c => [c.academicYear.id, c.academicYear.name]))];
  const allSelected = !!roster?.ids.length && roster.ids.every(id => ids.includes(id));
  const rows = loading ? [] : (data?.items ?? []);

  return <div className={`school-settings settings-design pupil-directory ${styles.root}`}>
    <div className={styles.heading}><div><p className="ss-help">O‘quvchilar</p><h1>Kirish hisoblari</h1></div></div>
    <StudentTabs current="access" canIssueLogin />
    <section className={`ss-card ${styles.panel}`}>
      <form className={styles.filters} onSubmit={e => {
        e.preventDefault(); setPupil(''); setSearch(query.trim()); setPage(1);
      }}>
        <label>O‘quv yili<select className={styles.control} value={year} disabled={busy || !years.length} onChange={e => { setYear(e.target.value); changeClass(''); }}>
          {!years.length && <option value="">Faol o‘quv yili yo‘q</option>}
          {years.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Sinf<select className={styles.control} value={classId} disabled={busy} onChange={e => changeClass(e.target.value)}>
          <option value="">Barcha sinflar</option>
          {classes.filter(c => c.academicYear.id === year).map(c => <option key={c.id} value={c.id}>{c.code}</option>)}
        </select></label>
        <label>Hisob holati<select className={styles.control} value={state} disabled={busy} onChange={e => { setState(e.target.value as AccountState | ''); setPage(1); }}>
          <option value="">Barcha holatlar</option>
          {Object.entries(stateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className={styles.search}><label htmlFor="student-access-search">Qidirish</label><span className={styles.searchField}>
          <input id="student-access-search" className={styles.control} value={query} disabled={busy} onChange={e => setQuery(e.target.value)}
            placeholder="Ism, familiya yoki kod" maxLength={100}/>
          <button className={styles.iconButton} aria-label="Qidirish" disabled={busy}><Search size={15} aria-hidden="true"/></button>
        </span></div>
        {pupil && <button className="ss-secondary" type="button" onClick={() => { setPupil(''); setPage(1); }} disabled={busy}>Barcha o‘quvchilar</button>}
      </form>

      <div className={styles.toolbar}>
        <div className={styles.group}>
          <h2>{classes.find(c => c.id === classId)?.code ?? 'O‘quvchilar'}</h2>
          <span className={styles.count} aria-live="polite">{ids.length} ta tanlandi</span>
        </div>
        <div className={styles.actions}>
          <button className="ss-secondary" type="button" disabled={!classId || busy} onClick={() => void run(async () => {
            const selected = await readRoster();
            setRoster(selected);
            setIds(selected.ids);
            clearPreview();
          })}>{allSelected ? 'Butun sinf tanlangan' : 'Butun sinfni tanlash'}</button>
          <button className="ss-secondary" type="button" disabled={!ids.length || busy} onClick={() => {
            setIds([]); setRoster(null); clearPreview();
          }}>Tanlovni tozalash</button>
          <button className="ss-primary" type="button" disabled={!ids.length || busy} onClick={() => void run(preview)}>Login/parol yaratish</button>
        </div>
      </div>

      {error && <p role="alert" className="alert error">{error}</p>}
      {directoryError && <p role="alert" className="alert error">{directoryError}</p>}
      {summary && <div className={styles.summary}>
        <p role="status">{summary.create} ta yangi hisob · {summary.existing} ta mavjud · {summary.blocked} ta bloklangan · {summary.other} ta boshqa sabab bilan o‘tkaziladi</p>
        {reviewed && batches.length > 0 && <button className="ss-primary" type="button" disabled={busy} onClick={() => void run(create)}>
          {busy ? 'Bajarilmoqda…' : 'Tasdiqlash'} · {batches.reduce((n, b) => n + b.count, 0)} ta qoldi
        </button>}
        {reviewed && !batches.length && summary.create > 0 && <span role="status">Yaratish yakunlandi.</span>}
      </div>}

      {reset && <form className={styles.reset} onSubmit={e => {
        e.preventDefault();
        void run(async () => {
          const pack = await api<Package>(base + '/pupils/' + reset.row.id + '/reset', post({
            version: reset.row.resetVersion, reason: reset.reason.trim(), requestKey: reset.key,
          }));
          addPackage(pack);
          setReset(null);
          clearPreview();
          refresh(n => n + 1);
        });
      }}>
        <p><strong>{reset.row.name}</strong> · {reset.row.employeeNo}<br/>Eski parol va sessiyalar bekor qilinadi.</p>
        <label>Tiklash sababi<input className={styles.control} value={reset.reason} required minLength={5} maxLength={300} disabled={busy}
          onChange={e => setReset({ ...reset, reason: e.target.value, key: crypto.randomUUID() })}/></label>
        <button className="ss-primary" disabled={busy || reset.reason.trim().length < 5}>Yangi bir martalik parol olish</button>
        <button className="ss-secondary" type="button" disabled={busy} onClick={() => setReset(null)}>Bekor qilish</button>
      </form>}

      <div className={styles.tableWrap} aria-busy={loading}><table className={styles.table} aria-label="O‘quvchi kirish hisoblari">
        <colgroup>
          <col className={styles.selectionColumn}/><col/><col className={styles.classColumn}/>
          <col className={styles.codeColumn}/><col className={styles.statusColumn}/><col className={styles.actionColumn}/>
        </colgroup>
        <thead><tr><th className={styles.selection}><span className="sr-only">Tanlash</span></th><th>F.I.Sh.</th><th className={styles.desktopColumn}>Sinf</th><th className={styles.desktopColumn}>O‘quvchi kodi</th><th>Hisob holati</th><th>Amal</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          <td className={styles.selection}><label className={styles.checkHit}><input className={styles.check} type="checkbox" aria-label={row.name + 'ni tanlash'} checked={ids.includes(row.id)} disabled={busy}
            onChange={() => {
              setIds(current => current.includes(row.id) ? current.filter(id => id !== row.id) : [...current, row.id]);
              clearPreview();
            }}/></label></td>
          <td><strong>{row.name}</strong><small className={styles.mobileMeta}>{row.classCode ? row.classCode + ' · ' : ''}{row.employeeNo}</small></td>
          <td className={styles.desktopColumn}>{row.classCode ?? '—'}</td>
          <td className={styles.desktopColumn}><code>{row.employeeNo}</code></td>
          <td><span className={styles.status} data-state={row.state}>{stateLabels[row.state]}</span></td>
          <td>{row.resetVersion !== null && <button className="ss-secondary" type="button" disabled={busy}
            onClick={() => setReset({ row, key: crypto.randomUUID(), reason: '' })}>Parolni tiklash</button>}</td>
        </tr>)}</tbody>
      </table>
      {loading ? <p className="empty" role="status">Yuklanmoqda…</p>
        : !directoryError && !rows.length && <p className="empty">O‘quvchi topilmadi.</p>}
      </div>

      <div className={styles.pagination}>
        <button className="ss-secondary" disabled={page < 2 || busy || loading} onClick={() => setPage(n => n - 1)}><ChevronLeft size={15} aria-hidden="true"/>Oldingi</button>
        <span>{data?.total ?? 0} ta o‘quvchi · {page}-sahifa</span>
        <button className="ss-secondary" disabled={!data?.hasNext || busy || loading} onClick={() => setPage(n => n + 1)}>Keyingi<ChevronRight size={15} aria-hidden="true"/></button>
      </div>
    </section>

    {packages.length > 0 && <section className={`ss-card ${styles.panel}`}>
      <div className={styles.toolbar}>
        <div className={styles.group}>
          <h2>Tayyor kartalar</h2>
          <span className={styles.count} role="status">{packages.reduce((n, pack) => n + pack.count, 0)} ta karta</span>
        </div>
        <div className={styles.actions}>
          {packages.map((pack, index) => <button key={pack.id} type="button" className="ss-secondary"
            aria-pressed={openPackage === pack.id} onClick={() => setOpenPackage(pack.id)}>
            {index + 1}-paket · {pack.count} ta
          </button>)}
        </div>
      </div>
      {openPackage && <StaffLoginCards key={openPackage} id={openPackage} onBack={() => setOpenPackage('')} audience="student" compact />}
    </section>}
  </div>;
}
