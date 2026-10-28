// Operator-only recovery for the specific, fully rolled-back P3018 failure.
// Uses Prisma's supported resolve/deploy commands; never resets a database,
// edits migration history directly or marks an unexecuted migration as applied.
const {Client}=require('pg');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {readFileSync,existsSync}=require('node:fs');
const {join,resolve}=require('node:path');
const root=resolve(__dirname,'..');
require('dotenv').config({path:join(root,'.env'),quiet:true});
const target='202610280002_level_selection_budget';
const repair='202610280001_repair_level_children';
const failure=code=>Object.assign(new Error(code),{recoveryCode:code});
function validateRecovery(rows,failed,shape,checksum){
 if(failed.some(row=>row.migration_name!==target))throw failure('OTHER_MIGRATION_FAILED');
 const pending=rows.filter(row=>!row.finished_at&&!row.rolled_back_at);
 if(!pending.length)return false;
 if(pending.length!==1||pending[0].checksum!==checksum||!String(pending[0].logs??'').includes('LEVEL_LAST_CHILD'))throw failure('FAILURE_REVIEW_REQUIRED');
 if(!shape.old_tables||shape.new_scheme||shape.new_level||shape.new_function||shape.new_trigger)throw failure('ROLLBACK_NOT_CONFIRMED');
 return true;
}
function prisma(args){
 const result=spawnSync(process.execPath,[require.resolve('prisma/build/index.js'),...args,'--config',join(root,'prisma.config.ts')],{cwd:root,env:process.env,encoding:'utf8',maxBuffer:1024*1024,timeout:120000});
 if(result.status!==0){const code=((result.stdout??'')+'\n'+(result.stderr??'')).match(/\bP\d{4}\b/)?.[0];throw failure(code?'PRISMA_'+code:'PRISMA_COMMAND_FAILED');}
}
async function main(){
 if(!process.env.MIGRATION_DATABASE_URL)throw failure('MIGRATION_DATABASE_URL_REQUIRED');
 if(!existsSync(join(root,'apps/api/prisma/migrations',repair,'migration.sql')))throw failure('UPDATE_CODE_FIRST');
 const checksum=createHash('sha256').update(readFileSync(join(root,'apps/api/prisma/migrations',target,'migration.sql'))).digest('hex');
 const db=new Client({connectionString:process.env.MIGRATION_DATABASE_URL});
 try{
  await db.connect();
  const {rows:[role]}=await db.query('SELECT current_user AS name');
  if(role.name!=='maktabcrm_migrator')throw failure('MIGRATOR_ROLE_REQUIRED');
  const {rows:[lock]}=await db.query('SELECT pg_try_advisory_lock(781452399) AS acquired');
  if(!lock.acquired)throw failure('RECOVERY_BUSY');
  const {rows:failed}=await db.query('SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL');
  const {rows}=await db.query('SELECT checksum,logs,finished_at,rolled_back_at FROM public._prisma_migrations WHERE migration_name=$1 ORDER BY started_at DESC',[target]);
  const {rows:[shape]}=await db.query(`SELECT to_regclass('public."GroupScheme"') IS NOT NULL AND to_regclass('public."GroupLevel"') IS NOT NULL AS old_tables,
   EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='GroupScheme' AND column_name='levelBudgetManaged') AS new_scheme,
   EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='GroupLevel' AND column_name='active') AS new_level,
   to_regprocedure('public.level_scheme_pool(text,uuid)') IS NOT NULL AS new_function,
   EXISTS(SELECT 1 FROM pg_catalog.pg_trigger WHERE tgname='level_final_child' AND tgrelid=to_regclass('public."TeachingGroup"')) AS new_trigger`);
  const recover=validateRecovery(rows,failed,shape,checksum);
  if(recover)prisma(['migrate','resolve','--rolled-back',target]);
  prisma(['migrate','deploy']);
  const {rows:[counts]}=await db.query('SELECT count(*)::int AS restored_groups,count(DISTINCT "schemeId")::int AS schemes FROM public."LevelGroupRepair" WHERE migration=$1',[repair]);
  console.log(JSON.stringify({result:'OK',resolvedRollback:recover,...counts}));
 }finally{await db.end().catch(()=>{});}
}
module.exports={validateRecovery};
if(require.main===module)main().catch(error=>{console.error(JSON.stringify({result:'STOPPED',code:error.recoveryCode??'RECOVERY_CONNECTION_OR_DATABASE_ERROR'}));process.exitCode=1;});
