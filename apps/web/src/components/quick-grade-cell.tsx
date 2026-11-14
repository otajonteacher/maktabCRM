'use client';
import { Check, LoaderCircle, TriangleAlert, Ellipsis } from 'lucide-react';
import type { JournalColumn, JournalGrid, JournalPerson } from '@/lib/journal';
import { journalName } from '@/lib/journal';
import { QuickGrades, QuickSeed } from '@/lib/quick-grades';

export function QuickGradeCell({ grid, pupil, column, controller, details, detailsDisabled, onNavigate, mobile = false, compact = false }: {
    grid: JournalGrid; pupil: JournalPerson; column: JournalColumn; controller: QuickGrades;
    details: () => void; detailsDisabled: boolean; onNavigate: (input: HTMLInputElement) => void; mobile?: boolean; compact?: boolean;
}) {
    const assessment = grid.assessments.find(a => a.lessonId === column.id && a.kind === 'CURRENT' && !a.rootId);
    const mark = grid.marks.find(m => m.studentId === pupil.id && m.assessmentId === assessment?.id);
    const extras = grid.marks.filter(m => m.studentId === pupil.id && m.lessonId === column.id && m.assessmentId !== assessment?.id);
    const key = pupil.id + '|' + column.key;
    const seed: QuickSeed = { sourceId: column.sourceId, date: column.date, studentId: pupil.id, score: mark?.status === 'SCORED' ? mark.score : null, version: mark?.version ?? -1, assessmentId: assessment?.id, reasonRequired: column.reasonRequired, correctionReasonRequired: column.correctionReasonRequired !== false || mark?.status === 'VOIDED' };
    const draft = controller.get(key, seed);
    const label = journalName(pupil) + ', ' + column.date + ', ' + column.ordinal + '-dars, joriy ball';
    return <div className={'journal-quick-cell ' + draft.phase}>
        <div className="journal-quick-input-wrap"><input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={3} autoComplete="off" aria-label={label} aria-invalid={draft.phase === 'error'}
            data-quick-row={pupil.id} data-quick-column={column.key} data-quick-view={mobile ? 'mobile' : 'desktop'}
            disabled={!column.quickEditable} value={draft.value} placeholder={mark?.status === 'NOT_SUBMITTED' ? 'T' : mark?.status === 'VOIDED' ? '×' : '＋'}
            title={!column.quickEditable ? 'Bu darsni tez tahrirlash yopiq. Tafsilotlardan holatini ko‘ring.' : label + ' · 0–100'}
            onFocus={e => e.currentTarget.select()} onChange={e => controller.change(key, seed, e.target.value)} onBlur={() => void controller.flush(key)}
            onKeyDown={e => {
                if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
                const vertical = e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown';
                const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
                if (!vertical && !horizontal && e.key !== 'Tab') return;
                void controller.flush(key);
                const board = e.currentTarget.closest('.journal-board');
                if (!board) return;
                const inputs = [...board.querySelectorAll<HTMLInputElement>('input[data-quick-view="' + (mobile ? 'mobile' : 'desktop') + '"]:not(:disabled)')].filter(input => input.getClientRects().length > 0);
                const candidates = vertical ? inputs.filter(input => input.dataset.quickColumn === column.key)
                    : horizontal ? inputs.filter(input => input.dataset.quickRow === pupil.id) : inputs;
                const backwards = e.key === 'ArrowUp' || e.key === 'ArrowLeft' || ((e.key === 'Enter' || e.key === 'Tab') && e.shiftKey);
                const next = candidates[candidates.indexOf(e.currentTarget) + (backwards ? -1 : 1)];
                if (e.key !== 'Tab' || next) e.preventDefault();
                if (next) {
                    if (controller.get(key, seed).phase === 'reason') onNavigate(next);
                    next.focus(); next.select();
                    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                }
            }}/>
            <span className="journal-quick-status" role="status" aria-label={draft.phase === 'saving' ? 'Saqlanmoqda' : draft.phase === 'saved' ? 'Saqlandi' : draft.phase === 'error' ? 'Saqlanmadi' : undefined}>
                {draft.phase === 'saving' ? <LoaderCircle size={10}/> : draft.phase === 'saved' ? <Check size={10}/> : draft.phase === 'error' ? <TriangleAlert size={10}/> : null}
            </span>
        </div>
        {!compact && extras.length > 0 && <button type="button" disabled={detailsDisabled} className="journal-extra-marks" onClick={details} title={'Nazorat va boshqa baholar: ' + extras.map(m => m.status === 'SCORED' ? m.score : m.status === 'NOT_SUBMITTED' ? 'T' : '·').join(' / ')} aria-label={label + ', yana ' + extras.length + ' ta baho: tafsilotlar'}>+{extras.length}</button>}
        {!compact && <button type="button" className="journal-cell-details" disabled={detailsDisabled} onClick={details} aria-label={label + ', tafsilotlar'} title="Mavzu, nazorat ishi, izoh va tarix"><Ellipsis size={12}/></button>}
    </div>;
}
