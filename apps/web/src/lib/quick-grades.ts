import type { QuickMarkResult } from './journal';

export type QuickSeed = { sourceId: string; date: string; studentId: string; score: number | null; version: number; assessmentId?: string; reasonRequired: boolean; correctionReasonRequired?: boolean };
export type QuickDraft = { seed: QuickSeed; value: string; saved: string; phase: 'idle' | 'dirty' | 'saving' | 'saved' | 'reason' | 'error'; error: string; reason: string; timer?: ReturnType<typeof setTimeout> };
export type QuickPayload = { sourceId: string; date: string; studentId: string; score: number; version: number; assessmentId?: string; reason?: string };

// One shared controller for desktop and mobile. Only one request per cell can run.
// Nothing is persisted to browser storage; confirmed values always come from the API.
export class QuickGrades {
    readonly drafts = new Map<string, QuickDraft>();
    private disposed = false;
    private requests = new Map<string, Promise<void>>();
    constructor(private send: (body: QuickPayload) => Promise<QuickMarkResult>, private changed: () => void, private saved: (key: string, result: QuickMarkResult) => void) {}
    get pending() { return [...this.drafts.values()].some(d => !['idle', 'saved'].includes(d.phase)); }
    get(key: string, seed: QuickSeed): QuickDraft {
        return this.drafts.get(key) || { seed, value: seed.score === null ? '' : String(seed.score), saved: seed.score === null ? '' : String(seed.score), phase: 'idle', error: '', reason: '' };
    }
    change(key: string, seed: QuickSeed, value: string) {
        const d = this.get(key, seed);
        this.drafts.set(key, d);
        clearTimeout(d.timer);
        d.value = value;
        // After failure, the user must explicitly retry. Never silently rebase a stale mark.
        if (d.phase !== 'saving' && d.phase !== 'error') {
            d.phase = value === d.saved ? 'idle' : 'dirty';
            if (d.phase === 'dirty') d.timer = setTimeout(() => void this.flush(key), 700);
        }
        this.changed();
    }
    async flush(key: string, retry = false) {
        const d = this.drafts.get(key);
        if (!d || this.disposed || d.phase === 'saving' || d.phase === 'error' && !retry) return;
        clearTimeout(d.timer);
        if (d.value === d.saved) { d.phase = 'idle'; d.error = ''; this.changed(); return; }
        if (!/^\d{1,3}$/.test(d.value) || Number(d.value) > 100) {
            d.phase = 'error'; d.error = d.value === '' ? 'Bo‘sh katak saqlangan bahoni o‘chirmaydi. Bekor qilish tafsilotlar orqali bajariladi.' : '0 dan 100 gacha butun ball kiriting.'; this.changed(); return;
        }
        if ((d.seed.reasonRequired || d.seed.version >= 0 && d.seed.correctionReasonRequired !== false) && d.reason.trim().length < 5) {
            d.phase = 'reason'; this.changed(); return;
        }
        const value = d.value;
        d.phase = 'saving'; d.error = ''; this.changed();
        try {
            const payload = { sourceId: d.seed.sourceId, date: d.seed.date, studentId: d.seed.studentId, score: Number(value), version: d.seed.version, ...(d.seed.assessmentId ? { assessmentId: d.seed.assessmentId } : {}), ...(d.reason ? { reason: d.reason } : {}) };
            // Two lessons for the same pupil affect the same average. Serialize their
            // responses so an older confirmation cannot replace the newer average.
            const request = (this.requests.get(payload.studentId) || Promise.resolve()).then(() => {
                if (this.disposed) throw new Error('Jurnal yopilgan.');
                return this.send(payload);
            });
            this.requests.set(payload.studentId, request.then(() => {}, () => {}));
            const result = await request;
            if (this.disposed) return;
            d.saved = String(result.mark.score);
            d.seed = { ...d.seed, score: result.mark.score, version: result.mark.version, assessmentId: result.assessment.id };
            d.reason = '';
            d.phase = d.value === value ? 'saved' : 'dirty';
            this.saved(key, result); this.changed();
            if (d.phase === 'dirty') await this.flush(key);
        } catch (e) {
            if (this.disposed) return;
            if (e instanceof Error && 'code' in e && e.code === 'JOURNAL_REASON') { d.seed.reasonRequired = true; d.phase = 'reason'; d.error = ''; this.changed(); return; }
            d.phase = 'error'; d.error = e instanceof Error && ['TypeError', 'TimeoutError', 'AbortError'].includes(e.name)
                ? 'Server tasdig‘i olinmadi. Qiymat katakda qoldi; ulanishni tekshirib, qayta urinib ko‘ring.'
                : e instanceof Error ? e.message : 'Baho saqlanmadi. Qayta urinib ko‘ring.'; this.changed();
        }
    }
    confirmReason(key: string, reason: string) { const d = this.drafts.get(key); if (!d) return; d.reason = reason.trim(); d.phase = 'dirty'; return this.flush(key); }
    reset(key: string) { const d = this.drafts.get(key); if (!d || d.phase === 'saving') return; clearTimeout(d.timer); d.value = d.saved; d.phase = 'idle'; d.error = ''; d.reason = ''; this.changed(); }
    clear() { if (this.pending) return; this.drafts.clear(); this.requests.clear(); }
    activate() { this.disposed = false; }
    dispose() { this.disposed = true; for (const d of this.drafts.values()) clearTimeout(d.timer); }
}
