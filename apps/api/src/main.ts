import 'reflect-metadata';
import { createApp } from './app';
import { config } from './config';
async function main() {
  const app = await createApp();
  await app.listen(config.port, '127.0.0.1');
  console.log('MaktabCRM API lokal rejimda ishga tushdi.');
}
main().catch(() => {console.error('API ishga tushmadi. Baza ulanishi va maxfiy konfiguratsiyani tekshiring.'); process.exitCode = 1;});
