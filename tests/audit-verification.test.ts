import {describe, expect, it} from 'vitest';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {auditHash}=require('../apps/api/dist/crypto.js');
const {verifyAudit,failureMessage,AuditVerificationError}=require('../scripts/verify-audit.cjs');

function event(previousHash='GENESIS', id='00000000-0000-4000-8000-000000000001') {
  const payload={id,actorId:null,actorName:'Synthetic audit',actorRole:'DIRECTOR',action:'SYNTHETIC_TEST',entityId:'school',before:null,after:{name:'Synthetic school'},reason:null,correlationId:id,createdAt:'2026-10-20T04:00:00.123Z',previousHash};
  return {...payload,sequence:1n,createdAt:new Date(payload.createdAt),hash:auditHash(payload)};
}
function database(rows:Record<string,unknown>[], allowed:unknown=true) {
  return {$queryRaw:async()=>[{allowed}],auditEvent:{findMany:async()=>rows}};
}

describe('audit verification diagnostics and integrity',()=>{
  it('rejects a missing schema grant before reading even an empty audit',async()=>{
    let read=false;
    const db={$queryRaw:async()=>[{allowed:false}],auditEvent:{findMany:async()=>{read=true;return []}}};
    await expect(verifyAudit(db,auditHash)).rejects.toHaveProperty('code','AUDIT_SCHEMA_USAGE');
    expect(read).toBe(false);
    expect(failureMessage(new AuditVerificationError('AUDIT_SCHEMA_USAGE'))).toContain('npm run db:migrate');
  });
  it('does not treat a missing or nonboolean permission result as authorization',async()=>{
    await expect(verifyAudit({$queryRaw:async()=>[],auditEvent:{findMany:async()=>[]}},auditHash)).rejects.toHaveProperty('code','AUDIT_SCHEMA_USAGE');
    for(const value of [null,0,'true']) await expect(verifyAudit(database([],value),auditHash)).rejects.toHaveProperty('code','AUDIT_SCHEMA_USAGE');
  });
  it('accepts an accessible empty chain and a valid multi-record signed chain',async()=>{
    expect(await verifyAudit(database([]),auditHash)).toBe(0);
    const first=event(),second=event(first.hash,'00000000-0000-4000-8000-000000000002');
    expect(await verifyAudit(database([first,{...second,sequence:2n}]),auditHash)).toBe(2);
  });
  it('rejects changed audit contents without accepting a matching predecessor alone',async()=>{
    const original=event();
    await expect(verifyAudit(database([{...original,after:{name:'Changed synthetic school'}}]),auditHash)).rejects.toHaveProperty('code','AUDIT_HASH_MISMATCH');
  });
  it('rejects a broken link even when the record has a valid signature',async()=>{
    await expect(verifyAudit(database([event('unrelated-predecessor')]),auditHash)).rejects.toHaveProperty('code','AUDIT_CHAIN_MISMATCH');
  });
  it('fails with a hash mismatch when a different audit key is used',async()=>{
    await expect(verifyAudit(database([event()]),()=> 'different-key-signature')).rejects.toHaveProperty('code','AUDIT_HASH_MISMATCH');
  });
  it('does not print driver errors, audit contents, URLs or unknown diagnostic values',()=>{
    const secret='SYNTHETIC-PRIVATE-VALUE';
    const errors=[new Error('postgresql://synthetic:'+secret+'@private.invalid/database'),{message:secret,code:secret},new AuditVerificationError(secret)];
    for(const error of errors){const output=failureMessage(error);expect(output).toContain('AUDIT_VERIFY_FAILED');expect(output).not.toContain(secret);expect(output).not.toContain('postgresql://');}
    expect(failureMessage(new AuditVerificationError('AUDIT_CHAIN_MISMATCH'))).toContain('AUDIT_CHAIN_MISMATCH');
    expect(failureMessage(new AuditVerificationError('AUDIT_HASH_MISMATCH'))).toContain('AUDIT_HASH_MISMATCH');
  });
});
