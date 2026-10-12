import { config as dotenv } from 'dotenv';
import { resolve } from 'node:path';
if (process.env.NODE_ENV !== 'production') dotenv({ path: resolve(__dirname, '../../../.env'), quiet: true });
function key(name: string): Buffer {
  const value = process.env[name] || '';
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new Error(`${name}: 32 baytli maxfiy kalit talab qilinadi. npm run setup bajaring.`);
  return Buffer.from(value, 'hex');
}
function parseUrl(value: string, name: string): URL {
  try { return new URL(value); } catch { throw new Error(`${name}: manzil noto‘g‘ri.`); }
}
export const config = {
  origin: process.env.APP_ORIGIN || 'http://localhost:3000',
  port: Number(process.env.API_PORT || 4000),
  production: process.env.NODE_ENV === 'production',
  loginProxyMode: process.env.LOGIN_PROXY_MODE || 'direct',
  database: process.env.DATABASE_URL || '',
  encryptionKey: key('ENCRYPTION_KEY'), authKey: key('AUTH_HMAC_KEY'), auditKey: key('AUDIT_HMAC_KEY'),
};
if (!config.database) throw new Error('DATABASE_URL yo‘q. npm run setup bajaring.');
const database = parseUrl(config.database, 'DATABASE_URL');
if (!['postgresql:', 'postgres:'].includes(database.protocol) || database.username !== 'maktabcrm_app') throw new Error('API faqat cheklangan maktabcrm_app PostgreSQL akkauntida ishlaydi.');
const origin = parseUrl(config.origin, 'APP_ORIGIN');
if (origin.origin !== config.origin) throw new Error('APP_ORIGIN faqat sxema, domen va portdan iborat bo‘lishi kerak.');
if (config.production && origin.protocol !== 'https:') throw new Error('Productionda HTTPS talab qilinadi.');
if (!config.production && !['localhost', '127.0.0.1'].includes(origin.hostname)) throw new Error('Development faqat lokal manzilda ishlaydi.');
if (!Number.isInteger(config.port) || config.port < 1024 || config.port > 65535) throw new Error('API_PORT noto‘g‘ri.');
if (!['direct', 'loopback'].includes(config.loginProxyMode)) throw new Error('LOGIN_PROXY_MODE: direct yoki loopback talab qilinadi.');
if (config.production && config.loginProxyMode !== 'loopback') throw new Error('Productionda LOGIN_PROXY_MODE=loopback va ishonchli lokal ingress talab qilinadi.');
export function cookieName(name: string): string { return `${config.production ? '__Host-' : ''}maktab_${name}`; }
