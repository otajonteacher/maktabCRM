require('dotenv').config({quiet:true});
const {spawnSync} = require('node:child_process');
function safe(value, role) {
  if (!value) return false;
  try {const u=new URL(value); return ['localhost','127.0.0.1'].includes(u.hostname) && /^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) && u.username===role;} catch {return false;}
}
if (!safe(process.env.TEST_DATABASE_URL,'maktabcrm_app') || !safe(process.env.TEST_MIGRATION_DATABASE_URL,'maktabcrm_migrator')) {
  console.error('Tests require a separate LOCAL maktabcrm_test database. The application database will not be changed.'); process.exit(1);
}
const result=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run'],{stdio:'inherit',env:{...process.env,NODE_ENV:'test',DATABASE_URL:process.env.TEST_DATABASE_URL,MIGRATION_DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL,MAKTABCRM_TEST_DB:'1'}});
process.exit(result.status===null ? 1:result.status);
