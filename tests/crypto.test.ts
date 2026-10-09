import {describe,expect,it} from 'vitest';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
require('ts-node').register({project:'apps/api/tsconfig.json'});
const {encrypt,decrypt,equal,auditHash,canonical}=require('../apps/api/src/crypto.ts');
describe('secret protection and input confidentiality',()=>{
  it('encrypts a TOTP secret with random nonces and rejects tampering',()=>{
    const text='SYNTHETIC-TEST-SECRET';const first=encrypt(text),second=encrypt(text);
    expect(first).not.toBe(second);expect(first).not.toContain(text);expect(decrypt(first)).toBe(text);
    const parts=first.split('.');const tag=Buffer.from(parts[1],'base64');tag[0]^=1;parts[1]=tag.toString('base64');
    expect(()=>decrypt(parts.join('.'))).toThrow();
  });
  it('compares tokens exactly, including different lengths',()=>{
    expect(equal('token-a','token-a')).toBe(true);expect(equal('token-a','token-b')).toBe(false);expect(equal('token-a','token')).toBe(false);
  });
  it('canonicalizes nested audit fields and detects changed values',()=>{
    const a={z:2,a:{b:1,a:null}},b={a:{a:null,b:1},z:2};
    expect(canonical(a)).toBe(canonical(b));expect(auditHash(a)).toBe(auditHash(b));expect(auditHash(a)).not.toBe(auditHash({...a,z:3}));
  });
  it('never echoes a password entered into the CLI prompt',()=>{
    const synthetic='Synthetic-password-should-not-be-echoed';
    const result=spawnSync(process.execPath,['-e',"const p=require('./scripts/prompts.cjs')();p.ask('Secret: ',true).then(v=>{console.log('Read '+v.length);p.close()});"],{input:synthetic+'\n',encoding:'utf8'});
    expect(result.status).toBe(0);expect(result.stdout).toContain('Read '+synthetic.length);expect(result.stdout).not.toContain(synthetic);expect(result.stderr).not.toContain(synthetic);
  });
});
