import { describe, expect, it } from 'vitest';
import { journalCalendar, journalMonthRange, journalMonths } from '../apps/web/src/lib/journal-calendar';
import type { JournalColumn } from '../apps/web/src/lib/journal';

describe('monthly subject journal calendar', () => {
    it('lists the quarter months across a year boundary and bounds requests to the quarter', () => {
        const term = { startDate: '2026-12-15T00:00:00Z', endDate: '2027-02-10T00:00:00Z' };
        expect(journalMonths(term)).toEqual(['2026-12', '2027-01', '2027-02']);
        expect(journalMonthRange(term, '2026-12')).toEqual({ from: '2026-12-15', to: '2026-12-31' });
        expect(journalMonthRange(term, '2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-10' });
        expect(journalMonthRange(term, '2027-03')).toBeNull();
    });
    it.each([['2026-02', 28], ['2028-02', 29], ['2026-04', 30], ['2026-10', 31]])('renders every date in %s without inventing writable lessons', (month, days) => {
        const slots = journalCalendar(month, []);
        expect(slots).toHaveLength(days);
        expect(slots[0].date).toBe(month + '-01');
        expect(slots.at(-1)?.date).toBe(month + '-' + days);
        expect(slots.every(s => s.column === null)).toBe(true);
    });
    it('keeps every lesson, including multiple lessons on the same day, and preserves original IDs and permissions', () => {
        const lessons = Array.from({ length: 20 }, (_, i) => ({ key: 'lesson-' + i, id: 'id-' + i, sourceId: 'source-' + i,
            date: '2026-10-' + String(Math.floor(i / 2) + 1).padStart(2, '0'), ordinal: i % 2 + 1, quickEditable: i === 0,
        } as JournalColumn));
        const calendar = journalCalendar('2026-10', [...lessons].reverse());
        expect(calendar.filter(s => s.column).map(s => s.column)).toEqual(lessons);
        expect(calendar).toHaveLength(41);
        expect(new Set(calendar.map(s => s.key)).size).toBe(41);
        expect(calendar.filter(s => s.column).every(s => lessons.includes(s.column!))).toBe(true);
        expect(journalCalendar('2026-11', lessons).every(s => s.column === null)).toBe(true);
    });
    it('rejects invalid months rather than normalizing them into a different month', () => {
        for (const month of ['2026-00', '2026-13', '2026-2', '2026-02-01', '']) {
            expect(journalCalendar(month, [])).toEqual([]);
            expect(journalMonthRange({ startDate: '2026-01-01', endDate: '2026-12-31' }, month)).toBeNull();
        }
    });
});
