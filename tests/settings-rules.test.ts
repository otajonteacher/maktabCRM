import {describe,it,expect} from 'vitest';
import {catalogCode,calendarStatus,effectiveTerm,termLocked} from '../apps/api/src/settings-rules';
import {brandPalette,luminance} from '../apps/web/src/lib/branding';
const t={autoCalendar:true,startDate:new Date('2026-09-01'),endDate:new Date('2026-10-26'),status:'PLANNED'};
describe('school settings rules',()=>{
 it('transliterates subject and room names with the agreed word and numeric rules',()=>{
  for(const [name,code]of [['Matematika','matem'],['Ona tili','ona_til'],['Jahon tarixi va madaniyati','jah_tar'],['O‘qish','oqish'],['Ўқиш','oqish'],['Математика','matem'],['IT','it']])expect(catalogCode(name,'subjects')).toBe(code);
  for(const [name,code]of [['101-xona','room101'],['7-D sinf xonasi','room7d'],['Sport zal','sport_zal'],['Aktlar zali','aktlar_zali']])expect(catalogCode(name,'rooms')).toBe(code);
  expect(()=>catalogCode('💥','subjects')).toThrow();
 });
 it('keeps the final day current, holidays closed and explicit finalization distinct from date phase',()=>{
  expect(calendarStatus(t,'2026-10-26')).toBe('CURRENT');expect(calendarStatus(t,'2026-10-27')).toBe('ENDED');expect(effectiveTerm(t,'2026-10-26').status).toBe('OPEN');expect(effectiveTerm(t,'2026-10-27').status).toBe('CLOSED');expect(effectiveTerm({...t,status:'CLOSED'},'2026-10-26').status).toBe('CLOSED');expect(effectiveTerm({...t,autoCalendar:false},'2026-10-26').status).toBe('PLANNED');
 });
 it('expires a reopened finalized term even while its original calendar interval is current',()=>{
  const now=new Date('2026-10-20T10:00Z'),state={closedAt:null,reopenedUntil:new Date('2026-10-20T11:00Z')},closed={...t,status:'CLOSED'};
  expect(termLocked(closed,state,'2026-10-20',now)).toBe(false);expect(termLocked(closed,state,'2026-10-20',new Date('2026-10-20T11:00Z'))).toBe(true);expect(termLocked(closed,{...state,closedAt:now},'2026-10-20',now)).toBe(true);expect(termLocked(t,null,'2026-11-01',now)).toBe(true);expect(termLocked({...t,academicYear:{status:'DRAFT'}},null,'2026-10-20',now)).toBe(true);
 });
 it('chooses readable text for brand colors and derives safe dark/light menus',()=>{
  for(const color of ['#ffffff','#000000','#fca311','#0f766e','#324e91','#b91c1c']){const p=brandPalette(color,'DARK'),l=luminance(color),ink=luminance(p.ink),contrast=(Math.max(l,ink)+.05)/(Math.min(l,ink)+.05);expect(contrast).toBeGreaterThanOrEqual(4.5);expect(luminance(p.menu)).toBeLessThan(.1);expect(brandPalette(color,'LIGHT').menu).toBe('#ffffff')}
 });
 it('keeps brand, menu background and active colors independent with readable text for each',()=>{
  for(const bg of ['#14213d','#ffffff','#fca311','#324e91','#b91c1c'])for(const active of ['#fca311','#0f766e','#ffffff','#000000']){
   const a=brandPalette('#324e91','DARK',bg,active),b=brandPalette('#0f766e','DARK',bg,active);expect([a.menu,a.active]).toEqual([bg,active]);expect([b.menu,b.active]).toEqual([bg,active]);
   for(const [color,ink]of [[a.menu,a.menuInk],[a.active,a.activeInk]]){const l=luminance(color),il=luminance(ink);expect((Math.max(l,il)+.05)/(Math.min(l,il)+.05)).toBeGreaterThanOrEqual(4.5)}
  }
  expect(brandPalette('#324e91','LIGHT','#14213d','#fca311').menu).toBe('#14213d');
 });

 it('keeps button and logo colors independent from brand/menu colors with readable text and safe fallbacks',()=>{
  for(const color of ['#324e91','#fca311','#ffffff','#000000']){
   const p=brandPalette(color,'DARK','#14213d','#fca311','#b91c1c','#ffffff');
   expect([p.button,p.logo,p.menu,p.active]).toEqual(['#b91c1c','#ffffff','#14213d','#fca311']);
   for(const [bg,fg]of [[p.button,p.buttonInk],[p.logo,p.logoInk]]){const l=luminance(bg),il=luminance(fg);expect((Math.max(l,il)+.05)/(Math.min(l,il)+.05)).toBeGreaterThanOrEqual(4.5)}
  }
  const fallback=brandPalette('#324e91','DARK',undefined,undefined,'url(javascript:alert(1))','bad');expect(fallback.button).toBe('#324e91');expect(fallback.logo).toBe('#324e91');
 });

});
