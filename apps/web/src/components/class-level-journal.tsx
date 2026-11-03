'use client';
import { Button as UiButton, Select as UiSelect, Table as UiTable, TableCell as UiTableCell, TableHeadCell as UiTableHeadCell, TableRow as UiTableRow } from "./compact-ui";

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Dialog } from './student-controls';
import { civilDate } from '@/lib/academic';
type Grid = {
    schoolClass: {
        id: string;
        code: string;
    };
    students: {
        id: string;
        lastName: string;
        firstName: string;
        studentNo: string;
    }[];
    columns: {
        id: string;
        date: string;
        subjectName: string;
        scopeName: string;
    }[];
    marks: {
        lessonId: string;
        studentId: string;
        score: number;
    }[];
};
export function ClassLevelJournal({ termId }: {
    termId: string;
}) {
    const [classes, setClasses] = useState<{
        id: string;
        code: string;
    }[]>([]), [opened, setOpen] = useState(false), [classId, setClass] = useState(''), [data, setData] = useState<Grid | null>(null), [error, setError] = useState('');
    useEffect(() => { if (!termId)
        return; const c = new AbortController(); setClasses([]); setClass(''); setData(null); api<{
        items: {
            id: string;
            code: string;
        }[];
    }>('/level-class-journal/' + termId + '/classes', { signal: c.signal }).then(d => { setClasses(d.items); setClass(d.items[0]?.id ?? ''); }).catch(() => { }); return () => c.abort(); }, [termId]);
    useEffect(() => { if (!opened || !classId)
        return; const c = new AbortController(); setData(null); setError(''); api<Grid>('/level-class-journal/' + termId + '/grid', { method: 'POST', body: JSON.stringify({ classId }), signal: c.signal }).then(setData).catch(e => !c.signal.aborted && setError(e instanceof Error ? e.message : 'Yuklanmadi.')); return () => c.abort(); }, [opened, classId, termId]);
    if (!classes.length)
        return null;
    return <><UiButton className="button secondary" onClick={() => setOpen(true)}>Sinf bo‘yicha daraja baholari</UiButton>{opened && <Dialog title="Sinf jurnalidagi daraja baholari" onClose={() => { setOpen(false); setData(null); }} className="cg-dialog cg-history-dialog school-settings settings-design"><p>Daraja guruhlarida qo‘yilgan baholar. Sinf rahbari faqat o‘z sinfini ko‘radi; bu oyna faqat o‘qish uchun.</p><label>Sinf<UiSelect aria-label="Daraja baholari uchun sinf" value={classId} onChange={e => setClass(e.target.value)}>{classes.map(c => <option key={c.id} value={c.id}>{c.code}</option>)}</UiSelect></label>{error && <p className="alert error" role="alert">{error}</p>}{data ? <div data-ui="table-scroll" className="gd-table-scroll"><UiTable kind="default" scroll={false} className="gd-table"><thead><UiTableRow><UiTableHeadCell>O‘quvchi</UiTableHeadCell>{data.columns.map(c => <UiTableHeadCell key={c.id}>{civilDate(c.date)}<br />{c.subjectName}<br /><small>{c.scopeName}</small></UiTableHeadCell>)}</UiTableRow></thead><tbody>{data.students.map(s => <UiTableRow key={s.id}><UiTableCell>{s.lastName} {s.firstName}<small> · {s.studentNo}</small></UiTableCell>{data.columns.map(c => <UiTableCell key={c.id}>{data.marks.filter(m => m.studentId === s.id && m.lessonId === c.id).map(m => m.score).join(' / ') || '—'}</UiTableCell>)}</UiTableRow>)}</tbody></UiTable>{!data.columns.length && <p>Tanlangan chorakda daraja baholari hali yo‘q.</p>}</div> : !error && <p>Yuklanmoqda…</p>}</Dialog>}</>;
}
