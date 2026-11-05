import type { JournalColumn, JournalTerm } from './journal';

type TermDates = Pick<JournalTerm, 'startDate' | 'endDate'>;
export function journalMonths(term: TermDates): string[] {
    const months: string[] = [];
    let cursor = term.startDate.slice(0, 7);
    const end = term.endDate.slice(0, 7);
    while (cursor <= end && months.length < 24) {
        months.push(cursor);
        const next = new Date(cursor + '-01T00:00:00Z');
        next.setUTCMonth(next.getUTCMonth() + 1);
        cursor = next.toISOString().slice(0, 7);
    }
    return months;
}
export function journalMonthRange(term: TermDates, month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
    const end = new Date(month + '-01T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
    const from = [month + '-01', term.startDate.slice(0, 10)].sort().at(-1)!;
    const to = [end.toISOString().slice(0, 10), term.endDate.slice(0, 10)].sort()[0];
    return from <= to ? { from, to } : null;
}
// Empty dates are presentation slots, never synthetic lessons or writable IDs.
// Keep every real lesson on the same day, including parallel group lessons.
export function journalCalendar(month: string, columns: JournalColumn[]) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
    const end = new Date(month + '-01T00:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
    return Array.from({ length: end.getUTCDate() }, (_, i) => {
        const date = month + '-' + String(i + 1).padStart(2, '0');
        const lessons = columns.filter(c => c.date === date).sort((a, b) => a.ordinal - b.ordinal || a.key.localeCompare(b.key));
        return lessons.length ? lessons.map(column => ({ date, key: column.key, column })) : [{ date, key: 'empty-' + date, column: null }];
    }).flat();
}
