import { describe, it, expect } from 'vitest';
import { calculate, dayOpen, rounded, schoolNow } from '../apps/api/src/journal-rules';
describe('journal grading and Tashkent cutoff', () => {
    it('closes exactly at 20:00 and never reopens previous dates implicitly', () => { expect(dayOpen('2026-10-15', new Date('2026-10-15T14:59:59.999Z'))).toBe(true); expect(dayOpen('2026-10-15', new Date('2026-10-15T15:00:00.000Z'))).toBe(false); expect(dayOpen('2026-10-14', new Date('2026-10-15T10:00:00Z'))).toBe(false); expect(schoolNow(new Date('2026-10-15T19:00:00Z')).date).toBe('2026-10-16'); });
    it('counts individual grades equally, including a real zero, and never invents a policy', () => { const sources = [80, 90, 0].map((score, n) => ({ id: String(n), assessmentId: String(n), rootId: null, score, date: '2026-10-15', updatedAt: String(n), kind: n === 2 ? 'CONTROL' : 'CURRENT', name: 'Synthetic' })); const result = calculate(sources, { minimumCount: 3, retake: 'LAST', rounding: 'ONE_DECIMAL' }); expect(result.value).toBe(56.7); expect(result.count).toBe(3); expect(calculate(sources, null).status).toBe('NO_POLICY'); expect(calculate(sources, { minimumCount: 4, retake: 'LAST', rounding: 'INTEGER' }).value).toBeNull(); });
    it('implements mathematical half-up rounding with integer arithmetic', () => { expect(rounded(175, 2, 'INTEGER')).toBe(88); expect(rounded(1751, 20, 'ONE_DECIMAL')).toBe(87.6); expect(rounded(0, 0, 'INTEGER')).toBeNull(); });
    it('selects the attempt date instead of the time an older attempt was edited',()=>{
        const sources=[{id:'old',assessmentId:'a',rootId:null,score:40,date:'2026-10-15',updatedAt:'2026-10-15T13:00Z',attemptAt:'2026-10-15T09:00Z',kind:'CONTROL',name:'Original'},{id:'new',assessmentId:'b',rootId:'a',score:90,date:'2026-10-15',updatedAt:'2026-10-15T11:00Z',attemptAt:'2026-10-15T10:00Z',kind:'CONTROL',name:'Retake'}];
        expect(calculate(sources,{minimumCount:1,retake:'LAST',rounding:'INTEGER'}).value).toBe(90);
        expect(calculate([...sources,{...sources[1],id:'newest',score:20,attemptAt:'2026-10-15T12:00Z'}],{minimumCount:1,retake:'BEST',rounding:'INTEGER'}).value).toBe(90);
    });
});
