import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {Client} from 'pg';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url),root=resolve('.'),repair='202610280001_repair_level_children',target='202610280002_level_selection_budget';
const url=process.env.MIGRATION_DATABASE_URL!,appUrl=process.env.DATABASE_URL!;
if(process.env.MAKTABCRM_TEST_DB!=='1'||![url,appUrl].every(v=>{const u=new URL(v);return ['127.0.0.1','localhost'].includes(u.hostname)&&/^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname)}))throw Error('Separate local test database required');
const db=new Client({connectionString:url}),runtime=new Client({connectionString:appUrl});
const directory=mkdtempSync(join(tmpdir(),'maktabcrm-level-upgrade-')),migrations=join(directory,'migrations'),config=join(directory,'prisma.config.ts');
const oldSql=readFileSync(join(root,'apps/api/prisma/migrations',target,'migration.sql'),'utf8');
let before:Record<string,unknown>,orphan:any,partial:any,complete:any,expired:any;
function cli(args:string[]){return spawnSync(process.execPath,[require.resolve('prisma/build/index.js'),...args,'--config',config],{cwd:root,env:process.env,encoding:'utf8',timeout:120000,maxBuffer:1024*1024})}
const code=(r:any)=>((r.stdout??'')+'\n'+(r.stderr??'')).match(/\bP\d{4}\b/)?.[0]??'NO_PRISMA_CODE';
async function snapshot(){const result:Record<string,unknown>={};for(const table of ['Student','ClassEnrollment','GroupScheme','GroupLevel','ClassTeachingPlan','GroupMember','GroupTeacherAssignment','ClassGroupEvent','AuditEvent','TeachingGroup','GroupCapacityHistory'])result[table]=(await db.query('SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY id),\'[]\'::jsonb) rows FROM public."'+table+'" t')).rows[0].rows;return result;}
async function fixture(index:number,count:number,missing:number[],past=false){
 const s=randomUUID(),subject=randomUUID(),c=randomUUID(),plan=randomUUID(),levelIds=[randomUUID(),randomUUID(),randomUUID()];
 await db.query('BEGIN');
 try{
  const {rows:[year]}=await db.query('SELECT id,"startDate","endDate" FROM public."AcademicYear" LIMIT 1');
  await db.query('INSERT INTO public."Subject"(id,"schoolId",code,name,"levelGroups") VALUES($1,\'school\',$2,$3,true)',[subject,'REPAIR_'+index,'Synthetic repair '+index]);
  await db.query('INSERT INTO public."SchoolClass"(id,"schoolId","academicYearId",code,grade,label,capacity) VALUES($1,\'school\',$2,$3,5,$4,100)',[c,year.id,'5'+String.fromCharCode(65+index),String.fromCharCode(65+index)]);
  const {rows:[dates]}=await db.query(`SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date-30 first,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date+330 last,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date-1 yesterday`);
  const end=past?dates.yesterday:dates.last;
  await db.query('INSERT INTO public."GroupScheme"(id,"schoolId","academicYearId","subjectId",code,name,mode,"workspaceManaged","levelManaged","gradeFrom","gradeTo","startDate","endDate") VALUES($1,\'school\',$2,$3,$4,$5,\'LEVEL_GROUP\',true,true,5,5,$6,$7)',[s,year.id,subject,'REPAIR_S'+index,'Synthetic scheme '+index,dates.first,end]);
  await db.query('INSERT INTO public."ClassTeachingPlan"(id,"schoolId","classId","subjectId","schemeId",mode,"startDate","endDate") VALUES($1,\'school\',$2,$3,$4,\'LEVEL_GROUP\',$5,$6)',[plan,c,subject,s,dates.first,end]);
  const groups=[];
  for(let i=0;i<count;i++){
   await db.query('INSERT INTO public."GroupLevel"(id,"schoolId","schemeId",ordinal,code,name,minimum,maximum) VALUES($1,\'school\',$2,$3,$4,$5,$6,$7)',[levelIds[i],s,i+1,'D'+(i+1),'Synthetic level '+(i+1),i*34,i===count-1?100:(i+1)*34-1]);
   const g=randomUUID();groups.push(g);
   await db.query('INSERT INTO public."TeachingGroup"(id,"schoolId","schemeId","levelId",level,code,name,capacity,"startDate","endDate") VALUES($1,\'school\',$2,$3,$4,$5,$4,15,$6,$7)',[g,s,levelIds[i],'Synthetic level '+(i+1),'R'+index+'_D'+(i+1),dates.first,end]);
  }
  if(index===0){
   const pupil=randomUUID(),enrollment=randomUUID(),teacher=randomUUID();
   await db.query('INSERT INTO public."Student"(id,"schoolId","lastName","firstName","birthDate",status) VALUES($1,\'school\',\'Synthetic\',\'Preserved\',DATE \'2014-01-01\',\'ACTIVE\')',[pupil]);
   await db.query('INSERT INTO public."ClassEnrollment"(id,"schoolId","studentId","classId","startDate","endDate") VALUES($1,\'school\',$2,$3,$4,$5)',[enrollment,pupil,c,dates.first,dates.last]);
   await db.query('INSERT INTO public."GroupMember"(id,"schoolId","schemeId","groupId","planId","studentId","enrollmentId","startDate","endDate") VALUES($1,\'school\',$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),s,groups[0],plan,pupil,enrollment,dates.first,dates.yesterday]);
   await db.query('INSERT INTO public."StaffProfile"(id,"schoolId","employeeNo","lastName","firstName",kind,position,"staffType","startDate") VALUES($1,\'school\',\'SYN_REPAIR\',\'Synthetic\',\'Teacher\',\'TEACHER\',\'Teacher\',\'TEACHER\',$2)',[teacher,dates.first]);
   await db.query('INSERT INTO public."StaffSubject"(id,"schoolId","staffId","subjectId") VALUES($1,\'school\',$2,$3)',[randomUUID(),teacher,subject]);
   await db.query('INSERT INTO public."GroupTeacherAssignment"(id,"schoolId","groupId","teacherId","startDate","endDate") VALUES($1,\'school\',$2,$3,$4,$5)',[randomUUID(),groups[0],teacher,dates.first,dates.yesterday]);
  }
  for(const i of missing)await db.query('UPDATE public."TeachingGroup" SET active=false,"deletedAt"=CURRENT_TIMESTAMP,version=version+1 WHERE id=$1',[groups[i]]);
  await db.query('COMMIT');return {id:s,groups,levels:levelIds.slice(0,count)};
 }catch(error){await db.query('ROLLBACK');throw error;}
}
beforeAll(async()=>{
 await db.connect();await runtime.connect();
 await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC;');
 mkdirSync(migrations);
 for(const entry of readdirSync('apps/api/prisma/migrations',{withFileTypes:true}).filter(e=>e.isDirectory()&&e.name!==repair&&e.name!==target)){
  mkdirSync(join(migrations,entry.name));writeFileSync(join(migrations,entry.name,'migration.sql'),readFileSync(join(root,'apps/api/prisma/migrations',entry.name,'migration.sql')));
 }
 writeFileSync(join(migrations,'migration_lock.toml'),'provider = "postgresql"\n');
 writeFileSync(config,`const {defineConfig}=require(${JSON.stringify(join(root,'node_modules/prisma/config'))});module.exports=defineConfig({schema:${JSON.stringify(join(root,'apps/api/prisma/schema.prisma'))},migrations:{path:${JSON.stringify(migrations)}},datasource:{url:process.env.MIGRATION_DATABASE_URL}});`);
 const migrated=cli(['migrate','deploy']);expect(migrated.status,code(migrated)).toBe(0);
 await db.query('INSERT INTO public."School"(id) VALUES(\'school\')');
 await db.query(`INSERT INTO public."AcademicYear"(id,"schoolId",name,"startDate","endDate",status) VALUES($1,'school','Synthetic upgrade year',(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date-30,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date+329,'ACTIVE')`,[randomUUID()]);
 orphan=await fixture(0,3,[0,1,2]);partial=await fixture(1,3,[1]);complete=await fixture(2,3,[]);expired=await fixture(3,3,[0,1,2],true);
 before=await snapshot();
},120000);
afterAll(async()=>{await db.end();await runtime.end();rmSync(directory,{recursive:true,force:true});});
describe('level legacy migration recovery',()=>{
 it('reproduces the exact P3018 LEVEL_LAST_CHILD failure and confirms that transactional DDL rolled back',async()=>{
  mkdirSync(join(migrations,target));writeFileSync(join(migrations,target,'migration.sql'),oldSql);
  const result=cli(['migrate','deploy']);expect(result.status).not.toBe(0);expect(code(result)).toBe('P3018');expect(result.stdout+result.stderr).toContain('LEVEL_LAST_CHILD');
  const row=(await db.query('SELECT finished_at,rolled_back_at,logs FROM public._prisma_migrations WHERE migration_name=$1',[target])).rows[0];expect(row.finished_at).toBeNull();expect(row.rolled_back_at).toBeNull();expect(row.logs).toContain('LEVEL_LAST_CHILD');
  expect((await db.query(`SELECT count(*)::int n FROM information_schema.columns WHERE table_schema='public' AND table_name='GroupScheme' AND column_name='levelBudgetManaged'`)).rows[0].n).toBe(0);
  expect(await snapshot()).toEqual(before);
 },120000);
 it('recovers through supported Prisma resolve/deploy, restores only missing children and preserves every old record',async()=>{
  const result=spawnSync(process.execPath,[join(root,'scripts/recover-level-migration.cjs')],{cwd:root,env:process.env,encoding:'utf8',timeout:120000,maxBuffer:1024*1024});expect(result.status,result.stderr).toBe(0);expect(JSON.parse(result.stdout)).toEqual({result:'OK',resolvedRollback:true,restored_groups:4,schemes:2});
  for(const [table,rows]of Object.entries(before)){
   const removed=table==='GroupScheme'?`-'levelBudgetManaged'-'levelClassIds'-'levelPool'`:table==='GroupLevel'?`-'active'-'cancelledAt'-'cancellationReason'-'seats'`:'';
   const originalIds=(rows as {id:string}[]).map(r=>r.id),filter=['TeachingGroup','GroupCapacityHistory'].includes(table)?' WHERE id=ANY($1::uuid[])':'';
   const after=(await db.query('SELECT COALESCE(jsonb_agg(to_jsonb(t)'+removed+' ORDER BY id),\'[]\'::jsonb) rows FROM public."'+table+'" t'+filter,filter?[originalIds]:[])).rows[0].rows;expect(after,table).toEqual(rows);
  }
  const repairs=(await db.query('SELECT "schemeId","levelId","groupId",actor FROM public."LevelGroupRepair"')).rows;expect(repairs.filter(r=>r.schemeId===orphan.id)).toHaveLength(3);expect(repairs.filter(r=>r.schemeId===partial.id)).toHaveLength(1);expect(repairs.some(r=>r.schemeId===expired.id||r.schemeId===complete.id)).toBe(false);expect(repairs.every(r=>r.actor==='maktabcrm_migrator')).toBe(true);
  expect((await db.query('SELECT count(*)::int n FROM public."GroupMember" WHERE "groupId"=ANY($1::uuid[])',[repairs.map(r=>r.groupId)])).rows[0].n).toBe(0);
  expect((await db.query('SELECT count(*)::int n FROM public."GroupTeacherAssignment" WHERE "groupId"=ANY($1::uuid[])',[repairs.map(r=>r.groupId)])).rows[0].n).toBe(0);
  const oldGroups=(await db.query('SELECT id,active,"deletedAt" FROM public."TeachingGroup" WHERE id=ANY($1::uuid[])',[orphan.groups])).rows;expect(oldGroups.every(r=>!r.active&&r.deletedAt)).toBe(true);
 },120000);
 it('is safe to repeat and leaves the old migration checksum unchanged',async()=>{
  const count=(await db.query('SELECT count(*)::int n FROM public."TeachingGroup"')).rows[0].n;
  const r=spawnSync(process.execPath,[join(root,'scripts/recover-level-migration.cjs')],{cwd:root,env:process.env,encoding:'utf8',timeout:120000,maxBuffer:1024*1024});expect(r.status,r.stderr).toBe(0);expect(JSON.parse(r.stdout).resolvedRollback).toBe(false);expect((await db.query('SELECT count(*)::int n FROM public."TeachingGroup"')).rows[0].n).toBe(count);
  const checksum=createHash('sha256').update(oldSql).digest('hex');expect((await db.query('SELECT checksum FROM public._prisma_migrations WHERE migration_name=$1 AND finished_at IS NOT NULL',[target])).rows[0].checksum).toBe(checksum);
 },120000);
 it('keeps the runtime unable to write repair receipts or remove the last group of an active level',async()=>{
  await expect(runtime.query('DELETE FROM public."LevelGroupRepair"')).rejects.toMatchObject({code:'42501'});
  await expect(runtime.query(`UPDATE public."LevelGroupRepair" SET reason='Forged'`)).rejects.toMatchObject({code:'42501'});
  const g=(await db.query('SELECT "groupId" FROM public."LevelGroupRepair" LIMIT 1')).rows[0].groupId;
  await expect(db.query('UPDATE public."TeachingGroup" SET active=false,version=version+1 WHERE id=$1',[g])).rejects.toMatchObject({message:'LEVEL_LAST_CHILD'});
  await expect(db.query('DELETE FROM public."LevelGroupRepair"')).rejects.toMatchObject({message:'Level repair history immutable'});
 });
 it('refuses unrelated failures, edited SQL and partial DDL instead of bypassing checks',()=>{
  const {validateRecovery}=require('../scripts/recover-level-migration.cjs'),valid={checksum:'same',logs:'Database error: LEVEL_LAST_CHILD',finished_at:null,rolled_back_at:null},shape={old_tables:true,new_scheme:false,new_level:false,new_function:false,new_trigger:false};
  expect(validateRecovery([valid],[{migration_name:target}],shape,'same')).toBe(true);
  for(const field of ['new_scheme','new_level','new_function','new_trigger'])expect(()=>validateRecovery([valid],[{migration_name:target}],{...shape,[field]:true},'same')).toThrow('ROLLBACK_NOT_CONFIRMED');
  expect(()=>validateRecovery([valid],[{migration_name:'unrelated'}],shape,'same')).toThrow('OTHER_MIGRATION_FAILED');
  expect(()=>validateRecovery([valid],[{migration_name:target}],shape,'edited')).toThrow('FAILURE_REVIEW_REQUIRED');
  expect(()=>validateRecovery([{...valid,logs:'different failure'}],[{migration_name:target}],shape,'same')).toThrow('FAILURE_REVIEW_REQUIRED');
 });
 it('rejects concurrent recovery and runtime database credentials before altering migration history',async()=>{
  await db.query('SELECT pg_advisory_lock(781452399)');
  try{const r=spawnSync(process.execPath,[join(root,'scripts/recover-level-migration.cjs')],{cwd:root,env:process.env,encoding:'utf8',timeout:30000});expect(r.status).toBe(1);expect(JSON.parse(r.stderr)).toEqual({result:'STOPPED',code:'RECOVERY_BUSY'});}finally{await db.query('SELECT pg_advisory_unlock(781452399)');}
  const r=spawnSync(process.execPath,[join(root,'scripts/recover-level-migration.cjs')],{cwd:root,env:{...process.env,MIGRATION_DATABASE_URL:appUrl},encoding:'utf8',timeout:30000});expect(r.status).toBe(1);expect(JSON.parse(r.stderr)).toEqual({result:'STOPPED',code:'MIGRATOR_ROLE_REQUIRED'});
 });
 it('also supports installations where the published budget migration already succeeded',async()=>{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; REVOKE ALL ON SCHEMA public FROM PUBLIC;');
  rmSync(join(migrations,target),{recursive:true});
  const base=cli(['migrate','deploy']);expect(base.status,code(base)).toBe(0);
  await db.query("INSERT INTO public.\"School\"(id) VALUES('school')");
  await db.query(`INSERT INTO public."AcademicYear"(id,"schoolId",name,"startDate","endDate",status) VALUES($1,'school','Synthetic healthy upgrade',(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date-30,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date+329,'ACTIVE')`,[randomUUID()]);
  await fixture(2,3,[]);
  mkdirSync(join(migrations,target));writeFileSync(join(migrations,target,'migration.sql'),oldSql);
  const budget=cli(['migrate','deploy']);expect(budget.status,code(budget)).toBe(0);
  const healthy=await snapshot(),result=spawnSync(process.execPath,[join(root,'scripts/recover-level-migration.cjs')],{cwd:root,env:process.env,encoding:'utf8',timeout:120000,maxBuffer:1024*1024});
  expect(result.status,result.stderr).toBe(0);expect(JSON.parse(result.stdout)).toEqual({result:'OK',resolvedRollback:false,restored_groups:0,schemes:0});expect(await snapshot()).toEqual(healthy);
 },120000);

});
