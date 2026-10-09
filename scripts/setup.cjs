const fs = require('node:fs');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const root = path.resolve(__dirname, '..');
class SetupError extends Error {}
(async () => {
  if (fs.existsSync(path.join(root, '.env'))) {console.log('.env mavjud. Maxfiy kalitlar o‘zgartirilmadi.'); return;}
  const p = require('./prompts.cjs')();
  try {
    console.log('Parollar kiritilayotganda ekranda ko‘rinmaydi. Ularni chatga yubormang.');
    const host = (await p.ask('PostgreSQL manzili [localhost]: ')).trim() || 'localhost';
    const port = (await p.ask('PostgreSQL porti [5432]: ')).trim() || '5432';
    if (!['localhost', '127.0.0.1'].includes(host)) throw new SetupError('Manzil localhost yoki 127.0.0.1 bo‘lishi kerak.');
    if (!/^\d+$/.test(port) || +port < 1024 || +port > 65535) throw new SetupError('Port 1024–65535 orasidagi son bo‘lishi kerak. Odatda 5432.');
    const migrator = await p.ask('maktabcrm_migrator paroli: ', true);
    const app = await p.ask('maktabcrm_app paroli: ', true);
    if (!migrator) throw new SetupError('maktabcrm_migrator paroli bo‘sh kiritildi.');
    if (!app) throw new SetupError('maktabcrm_app paroli bo‘sh kiritildi.');
    if (migrator === app) throw new SetupError('Ikki baza akkauntining paroli bir xil. pgAdmin’da ularga alohida parol belgilang.');
    const url = (role, pass) => `postgresql://${role}:${encodeURIComponent(pass)}@${host}:${port}/maktabcrm`;
    const values = {NODE_ENV: 'development', APP_ORIGIN: 'http://localhost:3000', API_PORT: '4000', DATABASE_URL: url('maktabcrm_app', app), MIGRATION_DATABASE_URL: url('maktabcrm_migrator', migrator), ENCRYPTION_KEY: randomBytes(32).toString('hex'), AUTH_HMAC_KEY: randomBytes(32).toString('hex'), AUDIT_HMAC_KEY: randomBytes(32).toString('hex')};
    fs.writeFileSync(path.join(root, '.env'), Object.entries(values).map(([k,v]) => `${k}=${JSON.stringify(v)}`).join('\n') + '\n', {mode: 0o600, flag: 'wx'});
    console.log('Maxfiy konfiguratsiya .env fayliga saqlandi. Uni ulashmang va o‘chirmang.');
  } finally {p.close();}
})().catch(error => {console.error(error instanceof SetupError ? `Sozlash bajarilmadi: ${error.message}` : 'Sozlash bajarilmadi. Lokal konfiguratsiya faylini yaratish imkonini tekshiring.'); process.exitCode = 1;});
