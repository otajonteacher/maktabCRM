import {describe,it,expect} from 'vitest';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url),{safeFailure}=require('../scripts/diagnose-pupil-import.cjs');
describe('local pupil diagnostic privacy',()=>{
 it('only returns fixed codes for unknown private database errors',()=>{
  const result=safeFailure({code:'PRIVATE',message:'SELECT private_name, password, +998901234567',meta:{code:'SECRET_CODE',message:'https://secret.invalid/?token=private'}});
  expect(result).toEqual({clientCode:'UNKNOWN',sqlState:'UNKNOWN',rule:'UNKNOWN'});
 });
 it('accepts a piped script and refuses unsafe database credentials before connecting',()=>{
  for(const [NODE_ENV,DATABASE_URL]of [
   ['test','postgresql://administrator:private-password@127.0.0.1:1/private'],
   ['test','postgresql://maktabcrm_app:private-password@127.0.0.1:1/private?host=192.0.2.1'],
   ['test','postgresql://maktabcrm_app:private-password@127.0.0.1:1/private?user=administrator'],
   ['production','postgresql://maktabcrm_app:private-password@127.0.0.1:1/private'],
  ]){const result=spawnSync(process.execPath,[],{input:readFileSync('scripts/diagnose-pupil-import.cjs'),encoding:'utf8',timeout:5000,env:{...process.env,NODE_ENV,DATABASE_URL}});
   expect(result.status).toBe(0);expect(result.stderr).toBe('');expect(JSON.parse(result.stdout)).toEqual({result:'LOCAL_ONLY'});expect(result.stdout).not.toMatch(/private|password|administrator/);
  }
 });
});
