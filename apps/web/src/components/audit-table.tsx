'use client';
import { Button as UiButton, Modal as UiModal, PageHeader as UiPageHeader, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import {useEffect, useRef, useState} from 'react';
import {ArrowRight, X} from 'lucide-react';
import {Audit, actionNames, changeSummary, changes, roleNames} from '@/lib/audit';
import {auditDate} from '@/lib/dates';
export function AuditTable({items, full = false}: {items: Audit[]; full?: boolean}) {
  const [selected, setSelected] = useState<Audit | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {if (selected) dialog.current?.showModal(); else dialog.current?.close();}, [selected]);
  return <>
    <div data-ui="table-scroll" className={`table-scroll ${full ? 'history-table' : 'recent-table'}`} tabIndex={0} aria-label="O‘zgarishlar jadvali">
      <UiTable kind="default" scroll={false}><thead><UiTableRow><UiTableHeadCell>Vaqt</UiTableHeadCell><UiTableHeadCell>Foydalanuvchi</UiTableHeadCell><UiTableHeadCell>Amal</UiTableHeadCell><UiTableHeadCell>O‘zgarish</UiTableHeadCell><UiTableHeadCell><span className="sr-only">Tafsilotlar</span></UiTableHeadCell></UiTableRow></thead>
        <tbody>{items.map(event => <UiTableRow key={event.id}>
          <UiTableCell className="nowrap"><time dateTime={event.createdAt}>{auditDate(event.createdAt)}</time></UiTableCell>
          <UiTableCell><strong>{event.actorName}</strong><small>{roleNames[event.actorRole] ?? event.actorRole}</small></UiTableCell>
          <UiTableCell>{actionNames[event.action] ?? event.action}</UiTableCell>
          <UiTableCell className="change-cell"><span className="clamp-two">{changeSummary(event)}</span></UiTableCell>
          <UiTableCell><UiButton className="text-button detail-button" onClick={() => setSelected(event)} aria-label={`${event.actorName} amali tafsilotlari`}>Batafsil<ArrowRight size={14}/></UiButton></UiTableCell>
        </UiTableRow>)}</tbody>
      </UiTable>
      {!items.length && <p className="empty">Bu mezonlarga mos yozuvlar topilmadi.</p>}
    </div>
    <UiModal ref={dialog} className="audit-dialog" onClose={() => setSelected(null)} onClick={e => {if (e.target === e.currentTarget) setSelected(null);}}>
      {selected && <><UiPageHeader level="card" as="div" className="card-heading"><div><span className="eyebrow">O‘ZGARISH TAFSILOTI</span><h2 data-ui-title="dialog">{actionNames[selected.action] ?? selected.action}</h2></div><UiButton plain className="icon-button" onClick={() => setSelected(null)} aria-label="Tafsilotlarni yopish"><X size={20}/></UiButton></UiPageHeader>
        <p className="muted">{selected.actorName} · {roleNames[selected.actorRole] ?? selected.actorRole} · {auditDate(selected.createdAt)}</p>
        <dl className="event-meta"><dt>Obyekt</dt><dd>{selected.entityId}</dd></dl>
        {selected.reason&&<dl className="event-meta"><dt>Sabab</dt><dd>{selected.reason}</dd></dl>}
        <div className="change-details">{changes(selected).map(row => <section key={row.key}><h3>{row.label}</h3><div><p><small>Oldingi qiymat</small>{row.before}</p><ArrowRight size={18}/><p><small>Yangi qiymat</small>{row.after}</p></div></section>)}
          {!changes(selected).length && <p className="empty">Ushbu amalda qiymat o‘zgarishi qayd etilmagan.</p>}
        </div>
      </>}
    </UiModal>
  </>;
}
