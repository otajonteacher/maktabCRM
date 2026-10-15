import {describe, expect, it} from 'vitest';
import {spawnSync} from 'node:child_process';
const synthetic = 'SYNTHETIC-CONFIG-PASSWORD-NOT-FOR-PRODUCTION';
const environment = {...process.env, NODE_ENV: 'production', APP_ORIGIN: 'https://school.invalid', DATABASE_URL: `postgresql://maktabcrm_app:${synthetic}@localhost:invalid/maktabcrm`, ENCRYPTION_KEY: '11'.repeat(32), AUTH_HMAC_KEY: '22'.repeat(32), AUDIT_HMAC_KEY: '33'.repeat(32)};
describe('startup configuration privacy', () => {
  it('rejects malformed database URLs without including credentials in the error', () => {
    const result = spawnSync(process.execPath, ['-e', "require('./apps/api/dist/config.js')"], {env: environment, encoding: 'utf8'});
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('DATABASE_URL: manzil noto‘g‘ri.');
    expect(result.stderr + result.stdout).not.toContain(synthetic);
    expect(result.stderr + result.stdout).not.toContain(environment.DATABASE_URL);
  });
  it('fails production startup with a safe message and no stack trace or private URL', () => {
    const result = spawnSync(process.execPath, ['apps/api/dist/production.js'], {env: environment, encoding: 'utf8'});
    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe('API ishga tushmadi. Baza ulanishi va maxfiy konfiguratsiyani tekshiring.');
    expect(result.stderr + result.stdout).not.toContain(synthetic);
    expect(result.stderr + result.stdout).not.toContain(environment.DATABASE_URL);
  });
  it('rejects invalid production configuration before loading application resources', () => {
    const probe = `const Module = require('node:module');
      const load = Module._load;
      Module._load = function(name, ...rest) {
        if (name === './app') { process.stderr.write('APPLICATION_LOADED_BEFORE_VALIDATION'); throw Error('Application resource probe'); }
        return load.call(this, name, ...rest);
      };
      require('./apps/api/dist/production.js');`;
    const result = spawnSync(process.execPath, ['-e', probe], {env: environment, encoding: 'utf8'});
    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe('API ishga tushmadi. Baza ulanishi va maxfiy konfiguratsiyani tekshiring.');
    expect(result.stderr + result.stdout).not.toContain(synthetic);
    expect(result.stderr + result.stdout).not.toContain(environment.DATABASE_URL);
  });
});

describe('explicit production ingress configuration',()=>{
 const valid={...environment,DATABASE_URL:'postgresql://maktabcrm_app:synthetic@127.0.0.1:1/maktabcrm'};
 it('requires the loopback ingress mode before production can start',()=>{
  for(const mode of ['', 'direct', 'trust-everything']){
   const result=spawnSync(process.execPath,['-e',"require('./apps/api/dist/config.js')"],{env:{...valid,LOGIN_PROXY_MODE:mode},encoding:'utf8'});
   expect(result.status).not.toBe(0);expect(result.stderr).toContain('LOGIN_PROXY_MODE');
  }
  const result=spawnSync(process.execPath,['-e',"require('./apps/api/dist/config.js')"],{env:{...valid,LOGIN_PROXY_MODE:'loopback'},encoding:'utf8'});
  expect(result.status).toBe(0);
 });
});
