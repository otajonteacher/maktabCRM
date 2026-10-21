import {describe,it,expect} from 'vitest';
import {auditPreview,type AuditRow} from '../apps/api/src/audit-preview';
const row=(action:string,after:Record<string,unknown>,before:Record<string,unknown>|null=null):AuditRow=>({id:'synthetic',actorName:'Synthetic teacher',actorRole:'TEACHER',action,entityId:'synthetic-private-id',createdAt:new Date('2026-10-21T09:32:00Z'),before,after,reason:'Private reason'});
describe('home audit safe projection',()=>{
 it('summarizes one mark and attendance without copying hidden JSON, pupil IDs or notes',()=>{
  const event=auditPreview(row('JOURNAL_SAVED',{marks:[{studentId:'Private pupil id',before:{score:72,comment:'Private old comment'},after:{score:85,comment:'Private new comment',authorId:'Private author id'}}],attendance:[{attendance:'PRESENT',note:'Private attendance note'}],privateNote:'Private teacher note'}),'9-A · Algebra');
  expect(event).toMatchObject({object:'9-A · Algebra',summary:'72 → 85 · 1 ta davomat yozuvi',category:'Baho'});for(const secret of ['Private','before','after','comment','studentId','authorId','entityId','reason'])expect(JSON.stringify(event)).not.toContain(secret);
 });
 it('preserves money precision and marks reward cancellation from the original snapshot',()=>{expect(auditPreview(row('FINANCE_POSTED',{amount:'9007199254740993.01'})).summary).toBe('9 007 199 254 740 993,01 so‘m');expect(auditPreview(row('STUDENT_POINT_VOIDED',{voidedAt:'2026-10-21'}, {kind:'REWARD',points:5}))).toMatchObject({category:'Rag‘bat',summary:'+5 ball · bekor qilindi'})});
 it('does not serialize arbitrary values or pretend an unknown object identifier is a human name',()=>{const event=auditPreview(row('USER_SECURITY_CHANGED',{password:'Private password',token:'Private token',nested:{secret:'Private secret'},canRead:true},{canRead:false}));expect(event.object).toBe('Foydalanuvchi');expect(event.summary).toBe('Ko‘rish: Yo‘q → Ha');expect(JSON.stringify(event)).not.toContain('Private');expect(JSON.stringify(event)).not.toContain('synthetic-private-id')});
});
