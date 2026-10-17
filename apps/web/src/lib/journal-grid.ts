import type { JournalGrid } from './journal';

// Keep API requests bounded and authorized individually. Publish only a complete
// roster; an abort, lost permission or changed roster must discard every page.
export async function loadJournalGrid(
    fetchPage: (page: number) => Promise<JournalGrid>, signal: AbortSignal,
): Promise<JournalGrid> {
    const changed = () => new Error('Jurnal ro‘yxati yuklash paytida o‘zgardi. Qayta yangilang.');
    let grid: JournalGrid | undefined, signature = '';
    const seen = new Set<string>();
    for (let page = 1; page <= 200; page++) {
        signal.throwIfAborted();
        const part = await fetchPage(page);
        signal.throwIfAborted();
        if (part.page !== page || !Number.isInteger(part.total) || part.total < 0 || part.total > 10000 || part.students.length > 50)
            throw changed();
        const current = JSON.stringify([part.term, part.columns, part.assessments, part.access, part.total]);
        if (grid && current !== signature) throw changed();
        signature = current;
        for (const pupil of part.students) {
            if (seen.has(pupil.id)) throw changed();
            seen.add(pupil.id);
        }
        if (part.students.length !== Math.min(50, Math.max(0, part.total - (page - 1) * 50)) || part.hasNext !== (page * 50 < part.total)) throw changed();
        grid = grid ? { ...grid, students: [...grid.students, ...part.students], marks: [...grid.marks, ...part.marks],
            averages: [...grid.averages, ...part.averages], attendance: [...grid.attendance, ...part.attendance], serverNow: part.serverNow } : part;
        if (!part.hasNext) {
            if (grid.students.length !== part.total) throw changed();
            return { ...grid, page: 1, hasNext: false };
        }
    }
    throw changed();
}
