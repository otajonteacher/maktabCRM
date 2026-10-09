const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {Client}=require('pg');
(async()=>{
  if(process.env.MAKTABCRM_CI_SETUP!=='1') throw new Error();
  const target=process.env.MAKTABCRM_CI_ENV_FILE || path.resolve(__dirname,'../.env');
  if(fs.existsSync(target)) throw new Error();
  const port=Number(process.env.CI_PG_PORT || 5432);
  const owner=new Client({host:'127.0.0.1',port,user:'postgres',database:'postgres',password:process.env.CI_DB_ADMIN_PASSWORD});
  const passwords={migrator:randomBytes(32).toString('hex'),app:randomBytes(32).toString('hex')};
  const quote=value=>"'"+value.replace(/'/g,"''")+"'";
  await owner.connect();
  try {
    await owner.query(`CREATE ROLE maktabcrm_migrator LOGIN PASSWORD ${quote(passwords.migrator)}; CREATE ROLE maktabcrm_app LOGIN PASSWORD ${quote(passwords.app)};`);
    for(const database of ['maktabcrm','maktabcrm_test']) {
      await owner.query(`CREATE DATABASE ${database} OWNER maktabcrm_migrator`);
      await owner.query(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC; GRANT CONNECT ON DATABASE ${database} TO maktabcrm_migrator,maktabcrm_app`);
      const connection=new Client({host:'127.0.0.1',port,user:'postgres',database,password:process.env.CI_DB_ADMIN_PASSWORD});
      await connection.connect();
      try {await connection.query('REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE,CREATE ON SCHEMA public TO maktabcrm_migrator; GRANT USAGE ON SCHEMA public TO maktabcrm_app;');} finally {await connection.end();}
    }
    const url=(role,pw,database)=>`postgresql://${role}:${pw}@127.0.0.1:${port}/${database}`;
    const values={NODE_ENV:'development',APP_ORIGIN:'http://localhost:3000',API_PORT:'4000',DATABASE_URL:url('maktabcrm_app',passwords.app,'maktabcrm'),MIGRATION_DATABASE_URL:url('maktabcrm_migrator',passwords.migrator,'maktabcrm'),TEST_DATABASE_URL:url('maktabcrm_app',passwords.app,'maktabcrm_test'),TEST_MIGRATION_DATABASE_URL:url('maktabcrm_migrator',passwords.migrator,'maktabcrm_test'),ENCRYPTION_KEY:randomBytes(32).toString('hex'),AUTH_HMAC_KEY:randomBytes(32).toString('hex'),AUDIT_HMAC_KEY:randomBytes(32).toString('hex')};
    fs.writeFileSync(target,Object.entries(values).map(([k,v])=>`${k}=${JSON.stringify(v)}`).join('\n')+'\n',{mode:0o600,flag:'wx'});
    console.log('Isolated CI databases and private test configuration created.');
  } finally {await owner.end();}
})().catch(()=>{console.error('CI database setup failed. Existing configuration was not overwritten.');process.exitCode=1;});
