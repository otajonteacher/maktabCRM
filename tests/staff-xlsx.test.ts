import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),xlsx=require('../apps/api/dist/teacher-xlsx');
describe('staff Excel template and bounded parser',()=>{
 const row=['Suniy','Xodim','','+998900000001','o‘qituvchi','','math','faol',''];
 it('provides server-owned codes and an optional middle name in the nine-field staff schema',async()=>{
  expect(xlsx.STAFF_HEADERS).toHaveLength(9);expect(xlsx.STAFF_HEADERS.join(' ')).not.toContain('Xodim kodi');
  expect(await xlsx.parseInWorker(await xlsx.zipParts(xlsx.templateParts([row],'staff')),'staff')).toEqual([row]);expect(await xlsx.parseTeacherXlsx(await xlsx.zipParts(xlsx.templateParts([],'staff')),'staff')).toEqual([]);
 });
 it('rejects formulas, legacy templates, macros, external links and 501 staff rows',async()=>{
  const formula=xlsx.templateParts([row],'staff');formula['xl/worksheets/sheet2.xml']=formula['xl/worksheets/sheet2.xml'].replace('</sheetData>','<f>1+1</f></sheetData>');
  const macro=xlsx.templateParts([row],'staff');macro['xl/vbaProject.bin']='unsupported';const external=xlsx.templateParts([row],'staff');external['xl/_rels/workbook.xml.rels']=external['xl/_rels/workbook.xml.rels'].replace('Target="worksheets/sheet1.xml"','TargetMode="External" Target="https://evil.invalid/source"');
  for(const parts of [formula,macro,external,xlsx.templateParts([row]),xlsx.templateParts(Array.from({length:501},()=>row),'staff')])await expect(xlsx.parseInWorker(await xlsx.zipParts(parts),'staff')).rejects.toThrow();
 });
});
