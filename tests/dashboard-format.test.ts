import {describe,it,expect} from 'vitest';
import {compactMoney,remainingDays,dashboardDay,dashboardMonth,dashboardScore} from '../apps/web/src/lib/dashboard-format';
describe('dashboard presentation values',()=>{
 it('uses explicit Uzbek month/day names and comma scores even when browser locale data is missing',()=>{expect(dashboardDay('2026-10-21')).toBe('Chorshanba, 21-oktabr 2026');expect(dashboardDay('2026-10-21',true)).toBe('Chor 21');expect(dashboardMonth('2026-10')).toBe('oktabr 2026');expect(dashboardScore(64)).toBe('64,0');expect(dashboardScore(97.2)).toBe('97,2')});
 it('keeps exact decimal rounding and signs without floating point currency calculations',()=>{
  expect(compactMoney('412500000.00')).toBe('412,5 mln');expect(compactMoney('86300000.00')).toBe('86,3 mln');expect(compactMoney('-1250000.00')).toBe('−1,3 mln');expect(compactMoney('999999999999.99')).toBe('1000 mlrd');expect(compactMoney('0.01')).toBe('0,01');expect(compactMoney('0.00')).toBe('0');
 });
 it('uses calendar dates across month/year boundaries and never shows negative remaining days',()=>{
  expect(remainingDays('2027-01-02T00:00:00.000Z','2026-12-31')).toBe(2);expect(remainingDays('2026-10-26','2026-10-20')).toBe(6);expect(remainingDays('2026-10-20','2026-10-21')).toBe(0);
 });
});
