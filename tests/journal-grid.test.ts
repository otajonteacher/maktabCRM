import { describe, expect, it, vi } from 'vitest';
import { loadJournalGrid } from '../apps/web/src/lib/journal-grid';
import type { JournalGrid } from '../apps/web/src/lib/journal';

function page(n: number, total = 63): JournalGrid {
    const students = Array.from({ length: Math.min(50, Math.max(0, total - (n - 1) * 50)) }, (_, i) => ({
        id: 'pupil-' + ((n - 1) * 50 + i), studentNo: String(i), lastName: 'Synthetic', firstName: String(i), middleName: '', eligibleKeys: ['lesson'],
    }));
    return {
        page: n, total, hasNext: n * 50 < total, students,
        term: { id: 'term', name: 'Quarter', startDate: '2026-09-01', endDate: '2026-10-31', status: 'OPEN', version: 0 },
        columns: [], assessments: [], marks: [], attendance: [],
        averages: students.map(p => ({ studentId: p.id, average: 88, count: 1, status: 'READY' })),
        access: { read: true, correct: false, reopen: false, manage: false, staffId: 'teacher' }, serverNow: new Date().toISOString(),
    };
}
describe('complete authorized journal roster', () => {
    it('loads every student in bounded requests and preserves confirmed averages and marks', async () => {
        const fetchPage = vi.fn(async n => ({ ...page(n), marks: [{ id: 'mark-' + n }], attendance: [{ studentId: 'pupil-' + n }] }) as JournalGrid);
        const grid = await loadJournalGrid(fetchPage, new AbortController().signal);
        expect(fetchPage.mock.calls).toEqual([[1], [2]]);
        expect(grid.students).toHaveLength(63); expect(grid.averages).toHaveLength(63);
        expect(grid.marks.map(m => m.id)).toEqual(['mark-1', 'mark-2']); expect(grid.attendance).toHaveLength(2);
        expect(grid).toMatchObject({ total: 63, page: 1, hasNext: false });
    });
    it('discards all pages when permission is lost or a later request fails', async () => {
        const denied = new Error('Permission revoked');
        await expect(loadJournalGrid(async n => { if (n === 2) throw denied; return page(n); }, new AbortController().signal)).rejects.toBe(denied);
    });
    it('stops on cancellation even if an in-flight response arrives after the filter changes', async () => {
        const controller = new AbortController(), fetchPage = vi.fn(async n => { controller.abort(); return page(n); });
        await expect(loadJournalGrid(fetchPage, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
        expect(fetchPage).toHaveBeenCalledTimes(1);
    });
    it.each(['access', 'roster', 'term', 'duplicate', 'missing'])('rejects inconsistent %s instead of showing a partial or mixed roster', async kind => {
        await expect(loadJournalGrid(async n => {
            const part = page(n);
            if (n === 2) {
                if (kind === 'access') part.access = { ...part.access, correct: true };
                if (kind === 'roster') part.total++;
                if (kind === 'term') part.term = { ...part.term, id: 'other-term' };
                if (kind === 'duplicate') part.students[0].id = 'pupil-0';
                if (kind === 'missing') part.students.pop();
            }
            return part;
        }, new AbortController().signal)).rejects.toThrow('Qayta yangilang');
    });
    it('bounds the total roster and handles an empty authorized scope', async () => {
        await expect(loadJournalGrid(async n => page(n, 10001), new AbortController().signal)).rejects.toThrow();
        const empty = await loadJournalGrid(async n => page(n, 0), new AbortController().signal);
        expect(empty.students).toEqual([]); expect(empty.hasNext).toBe(false);
    });
});
