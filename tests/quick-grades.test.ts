import { afterEach, describe, expect, it, vi } from 'vitest';
import { QuickGrades, QuickSeed } from '../apps/web/src/lib/quick-grades';
import type { QuickMarkResult } from '../apps/web/src/lib/journal';
const seed: QuickSeed = { sourceId: 'source', date: '2026-10-16', studentId: 'pupil', score: null, version: -1, reasonRequired: false };
function result(score: number, version = 0): QuickMarkResult { return { lessonId: 'lesson', assessment: { id: 'assessment', lessonId: 'lesson', kind: 'CURRENT', name: 'Current', rootId: null }, mark: { id: 'mark', studentId: 'pupil', lessonId: 'lesson', assessmentId: 'assessment', score, version, status: 'SCORED', comment: '', visibleComment: false, authorId: 'teacher' }, average: { studentId: 'pupil', average: score, count: 1, status: 'READY' } }; }
afterEach(() => vi.useRealTimers());
describe('quick grade queue', () => {
    it('saves 8 then 88 without a reason when the server permits same-day numeric corrections', async () => {
        vi.useFakeTimers();
        const send = vi.fn(async b => result(b.score, b.version + 1)), saved = vi.fn(), queue = new QuickGrades(send, () => {}, saved);
        const today = { ...seed, correctionReasonRequired: false };
        queue.change('cell', today, '8'); await vi.advanceTimersByTimeAsync(700);
        expect(queue.get('cell', today).phase).toBe('saved');
        queue.change('cell', today, '88'); await vi.advanceTimersByTimeAsync(700);
        expect(send.mock.calls.map(([b]) => [b.score, b.version, b.reason])).toEqual([[8, -1, undefined], [88, 0, undefined]]);
        expect(saved).toHaveBeenCalledTimes(2); expect(queue.pending).toBe(false);
    });
    it('honors a new server reason requirement without losing or rebasing the draft', async () => {
        const send = vi.fn().mockRejectedValueOnce(Object.assign(new Error('Reason now required'), { code: 'JOURNAL_REASON' })).mockResolvedValue(result(88, 1));
        const queue = new QuickGrades(send, () => {}, () => {}), today = { ...seed, score: 8, version: 0, correctionReasonRequired: false };
        queue.change('cell', today, '88'); await queue.flush('cell');
        expect(queue.get('cell', today)).toMatchObject({ value: '88', saved: '8', phase: 'reason', seed: { version: 0 } });
        await queue.confirmReason('cell', 'Authorized late correction');
        expect(send.mock.calls[1][0]).toMatchObject({ score: 88, version: 0, reason: 'Authorized late correction' });
        expect(queue.pending).toBe(false);
    });
    it('debounces typing, saves real zero and only reports a confirmed average', async () => {
        vi.useFakeTimers(); const send = vi.fn(async b => result(b.score)), saved = vi.fn(), queue = new QuickGrades(send, () => {}, saved);
        queue.change('cell', seed, '8'); await vi.advanceTimersByTimeAsync(500); queue.change('cell', seed, '80');
        await vi.advanceTimersByTimeAsync(699); expect(send).not.toHaveBeenCalled(); expect(saved).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1); expect(send).toHaveBeenCalledTimes(1); expect(send.mock.calls[0][0].score).toBe(80); expect(queue.pending).toBe(false); expect(saved).toHaveBeenCalledOnce();
        const zero = new QuickGrades(send, () => {}, saved); zero.change('zero', seed, '0'); await zero.flush('zero'); expect(send.mock.calls[1][0].score).toBe(0);
    });
    it('keeps newer typing while saving and requires a reason before changing the created mark', async () => {
        let resolve!: (r: QuickMarkResult) => void; const send = vi.fn(() => new Promise<QuickMarkResult>(r => { resolve = r; })), queue = new QuickGrades(send, () => {}, () => {});
        queue.change('cell', seed, '8'); const request = queue.flush('cell'); await Promise.resolve(); queue.change('cell', seed, '80'); await queue.flush('cell'); expect(send).toHaveBeenCalledOnce();
        resolve(result(8)); await request; expect(queue.get('cell', seed).value).toBe('80'); expect(queue.get('cell', seed).saved).toBe('8'); expect(queue.get('cell', seed).phase).toBe('reason');
        const correction = queue.confirmReason('cell', 'Typing correction'); await Promise.resolve(); expect(send).toHaveBeenCalledTimes(2); resolve(result(80, 1)); await correction; expect(queue.pending).toBe(false);
        let finish!: (r: QuickMarkResult) => void;
        const orderedSend = vi.fn(() => new Promise<QuickMarkResult>(r => { finish = r; })), ordered = new QuickGrades(orderedSend, () => {}, () => {});
        ordered.change('lesson-a', seed, '60'); const first = ordered.flush('lesson-a'); await Promise.resolve();
        ordered.change('lesson-b', { ...seed, sourceId: 'second-source' }, '90'); const second = ordered.flush('lesson-b'); await Promise.resolve();
        expect(orderedSend).toHaveBeenCalledOnce(); finish(result(60)); await first; await Promise.resolve();
        expect(orderedSend).toHaveBeenCalledTimes(2); finish(result(90)); await second; expect(ordered.pending).toBe(false);
    });
    it('retains failed drafts and original versions until an explicit retry, with no silent overwrite', async () => {
        vi.useFakeTimers(); const send = vi.fn().mockRejectedValueOnce(new Error('Stale version')).mockResolvedValue(result(90)), saved = vi.fn(), queue = new QuickGrades(send, () => {}, saved);
        queue.change('cell', seed, '80'); await queue.flush('cell'); expect(queue.pending).toBe(true); expect(saved).not.toHaveBeenCalled();
        queue.change('cell', seed, '90'); await vi.advanceTimersByTimeAsync(1000); await queue.flush('cell'); expect(send).toHaveBeenCalledOnce(); expect(queue.get('cell', seed).value).toBe('90');
        await queue.flush('cell', true); expect(send.mock.calls[1][0].version).toBe(-1); expect(queue.pending).toBe(false); expect(saved).toHaveBeenCalledOnce();
    });
    it('rejects blanks, fractions and out of range scores without turning them into zero or deleting', async () => {
        const send = vi.fn(), queue = new QuickGrades(send, () => {}, () => {}), existing = { ...seed, score: 80, version: 0 };
        for (const value of ['', '101', '-1', '2.5', 'abc']) { queue.change('cell', existing, value); await queue.flush('cell', true); expect(queue.get('cell', existing).phase).toBe('error'); queue.reset('cell'); expect(queue.get('cell', existing).value).toBe('80'); }
        expect(send).not.toHaveBeenCalled(); expect(queue.pending).toBe(false);
    });
    it('requires reasons for existing and late marks, and cancels scheduled work on unmount', async () => {
        vi.useFakeTimers(); const send = vi.fn(async () => result(70, 1)), queue = new QuickGrades(send, () => {}, () => {});
        queue.change('cell', { ...seed, score: 80, version: 0 }, '70'); await queue.flush('cell'); expect(queue.get('cell', seed).phase).toBe('reason'); expect(send).not.toHaveBeenCalled();
        await queue.confirmReason('cell', 'Approved correction'); expect(send.mock.calls[0][0]).toMatchObject({ score: 70, version: 0, reason: 'Approved correction' });
        queue.change('other', seed, '90'); queue.dispose(); await vi.advanceTimersByTimeAsync(1000); expect(send).toHaveBeenCalledOnce();
    });
});
