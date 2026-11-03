'use client';
import {useEffect, useRef, useState} from 'react';
import {ArrowRight, X} from 'lucide-react';
import {Audit, actionNames, changeSummary, changes, roleNames} from '@/lib/audit';
import {auditDate} from '@/lib/dates';
export function AuditTable({items, full = false}: {items: Audit[]; full?: boolean}) {
  const [selected, setSelected] = useState<Audit | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {if (selected) dialog.current?.showModal(); else dialog.current?.close();}, [selected]);
  return <>
    <div className={`table-scroll ${full ? 'history-table' : 'recent-table'}`} tabIndex={0} aria-label="O‘zgarishlar jadvali">
      <table><thead><tr><th>Vaqt</th><th>Foydalanuvchi</th><th>Amal</th><th>O‘zgarish</th><th><span className="sr-only">Tafsilotlar</span></th></tr></thead>
        <tbody>{items.map(event => <tr key={event.id}>
          <td className="nowrap"><time dateTime={event.createdAt}>{auditDate(event.createdAt)}</time></td>
          <td><strong>{event.actorName}</strong><small>{roleNames[event.actorRole] ?? event.actorRole}</small></td>
          <td>{actionNames[event.action] ?? event.action}</td>
          <td className="change-cell"><span className="clamp-two">{changeSummary(event)}</span></td>
          <td><button className="text-button detail-button" onClick={() => setSelected(event)} aria-label={`${event.actorName} amali tafsilotlari`}>Batafsil<ArrowRight size={14}/></button></td>
        </tr>)}</tbody>
      </table>
      {!items.length && <p className="empty">Bu mezonlarga mos yozuvlar topilmadi.</p>}
    </div>
    <dialog ref={dialog} className="audit-dialog" onClose={() => setSelected(null)} onClick={e => {if (e.target === e.currentTarget) setSelected(null);}}>
      {selected && <><div className="card-heading"><div><span className="eyebrow">O‘ZGARISH TAFSILOTI</span><h2 data-ui-title="dialog">{actionNames[selected.action] ?? selected.action}</h2></div><button className="icon-button" onClick={() => setSelected(null)} aria-label="Tafsilotlarni yopish"><X size={20}/></button></div>
        <p className="muted">{selected.actorName} · {roleNames[selected.actorRole] ?? selected.actorRole} · {auditDate(selected.createdAt)}</p>
        <dl className="event-meta"><dt>Obyekt</dt><dd>{selected.entityId}</dd></dl>
        {selected.reason&&<dl className="event-meta"><dt>Sabab</dt><dd>{selected.reason}</dd></dl>}
        <div className="change-details">{changes(selected).map(row => <section key={row.key}><h3>{row.label}</h3><div><p><small>Oldingi qiymat</small>{row.before}</p><ArrowRight size={18}/><p><small>Yangi qiymat</small>{row.after}</p></div></section>)}
          {!changes(selected).length && <p className="empty">Ushbu amalda qiymat o‘zgarishi qayd etilmagan.</p>}
        </div>
      </>}
    </dialog>
  </>;
}
