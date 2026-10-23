import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {CATALOG_HEADERS,parseTeacherXlsx,parseInWorker,templateParts,zipParts}=require('../apps/api/dist/teacher-xlsx');
describe('class Excel template and secure parser',()=>{
 const row=['1','A','','to‘liq kun','','','',''];
 it('roundtrips the class schema in the isolated parser without importing sample rows',async()=>{
  expect(CATALOG_HEADERS.classes).toHaveLength(8);expect(CATALOG_HEADERS.classes.some((s:string)=>s==='Sinf kodi')).toBe(false);
  expect(await parseInWorker(await zipParts(templateParts([row],'classes')),'classes')).toEqual([row]);
  expect(await parseTeacherXlsx(await zipParts(templateParts([],'classes')),'classes')).toEqual([]);
 });
 it('rejects formulas, foreign templates and more than 500 class rows',async()=>{
  const parts=templateParts([row],'classes');parts['xl/worksheets/sheet2.xml']=parts['xl/worksheets/sheet2.xml'].replace('</sheetData>','<f>1+1</f></sheetData>');
  await expect(parseInWorker(await zipParts(parts),'classes')).rejects.toThrow();
  await expect(parseTeacherXlsx(await zipParts(templateParts([],'subjects')),'classes')).rejects.toThrow();
  await expect(parseTeacherXlsx(await zipParts(templateParts(Array.from({length:501},()=>row),'classes')),'classes')).rejects.toThrow();
 });
});
