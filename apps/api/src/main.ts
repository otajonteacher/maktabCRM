import 'reflect-metadata';
async function main() {
  // Reject invalid configuration before loading application modules or creating
  // resources. Both validation and module failures reach the same safe handler.
  const { config } = await import('./config');
  const { createApp } = await import('./app');
  const app = await createApp();
  await app.listen(config.port, '127.0.0.1');
  console.log('MaktabCRM API lokal rejimda ishga tushdi.');
}
main().catch(() => {console.error('API ishga tushmadi. Baza ulanishi va maxfiy konfiguratsiyani tekshiring.'); process.exitCode = 1;});
