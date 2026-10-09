import 'reflect-metadata';
async function main() {
  // Configuration errors must reach the safe handler, including module initialization failures.
  const { createApp } = await import('./app');
  const { config } = await import('./config');
  const app = await createApp();
  await app.listen(config.port, '127.0.0.1');
  console.log('MaktabCRM API lokal rejimda ishga tushdi.');
}
main().catch(() => {console.error('API ishga tushmadi. Baza ulanishi va maxfiy konfiguratsiyani tekshiring.'); process.exitCode = 1;});
