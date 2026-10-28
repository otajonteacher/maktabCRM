'use strict';
// Local-only diagnosis. The normal confirmation is run inside its existing
// guarded transaction, deferred checks are forced, and the transaction ALWAYS
// rejects before COMMIT. No raw exception, row, key, actor or identifier is output.
const path=require('node:path');
const {createRequire}=require('node:module');

async function jobChecks(tx,req,id,root){
 // Only booleans leave this helper. Inspect the same bound identity, session,
 // actor school and job used by the failing function, before any writes.
 const [row]=await tx.$queryRaw`SELECT "schoolId"=${req.actor.schoolId} AS "schoolMatches",
  "schoolId"=(SELECT "schoolId" FROM public."User" WHERE id=${req.actor.id}::uuid) AS "actorSchoolMatches",
  "actorId"=${req.actor.id}::uuid AS "actorMatches", "sessionId"=${req.sessionId}::uuid AS "sessionMatches",
  status='READY' AS ready, "templateVersion"='maktabcrm:pupils:v1' AS "templateMatches",
  CASE WHEN pg_typeof("expiresAt")='timestamp without time zone'::regtype
   THEN "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') ELSE "expiresAt">clock_timestamp() END AS "notExpired",
  "encryptedPreview" IS NOT NULL AS "hasPreview"
  FROM public."TeacherImport" WHERE id=${id}::uuid`;
 const [fn]=await tx.$queryRaw`SELECT p.prosrc AS source, n.nspname='public' AS "publicSchema"
  FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE p.oid=to_regprocedure('import_pupil_directory(uuid,uuid,uuid,jsonb)')`;
 const fs=require('node:fs'),directory=path.join(root,'apps/api/prisma/migrations');
 let expected;
 // A later migration can replace this function alongside unrelated helpers.
 // Compare the named function, never the first SQL body in that migration.
 const migrations=fs.readdirSync(directory,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort().reverse();
 for(const name of migrations){
  const file=path.join(directory,name,'migration.sql');if(!fs.existsSync(file))continue;
  expected=/CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?import_pupil_directory\([^;]*?\bAS \$\$([\s\S]*?)\$\$;/i.exec(fs.readFileSync(file,'utf8'))?.[1];
  if(expected)break;
 }
 const normalized=value=>typeof value==='string'?value.replace(/\r\n/g,'\n').trim():null;
 return {found:!!row,...Object.fromEntries(Object.entries(row??{}).map(([key,value])=>[key,value===true])),publicFunction:fn?.publicSchema===true,functionMatches:!!expected&&normalized(fn?.source)===normalized(expected)};
}

function safeFailure(error){
 const meta=error?.meta,cause=meta?.driverAdapterError?.cause;
 const sql=meta?.code??cause?.originalCode??error?.code;
 const sqlState=['P0001','23503','23505','23514','23P01','42501','42883','42703','42P01','57014','55P03','40P01','40001'].includes(sql)?sql:'UNKNOWN';
 const clientCode=['P2010','P2002','P2003','P2028','P2034'].includes(error?.code)?error.code:'UNKNOWN';
 const text=[error?.message,meta?.message,cause?.originalMessage].filter(v=>typeof v==='string').join('\n');
 const rules={
  'Student number is server assigned':'NUMBER_INPUT',
  'Student identity is immutable':'NUMBER_IMMUTABLE',
  'Birth date required for enrollment':'BIRTH_DATE',
  'Active student class required':'ENROLLMENT_STATE',
  'Enrollment dates invalid':'ENROLLMENT_DATES',
  'Class capacity exceeded':'CLASS_CAPACITY',
  'Director confirmed active guardian required':'GUARDIAN_CONFIRMATION',
  'Two contacts maximum':'GUARDIAN_LIMIT',
  'One current guardian required':'LEGACY_GUARDIAN_LIMIT',
  'Guardian link immutable':'GUARDIAN_HISTORY',
  'Required pupil import audit missing':'PUPIL_AUDIT',
  'User administration denied':'SESSION',
  'Import unavailable':'IMPORT_JOB',
  'Invalid import rows':'IMPORT_PAYLOAD',
  'Invalid import size':'IMPORT_SIZE',
  'Active year required':'ACTIVE_YEAR',
  'Invalid import data':'IMPORT_DATA',
  '"Student_fields"':'STUDENT_FIELDS',
  '"Guardian_fields"':'GUARDIAN_FIELDS',
  '"Guardian_contacts"':'GUARDIAN_CONTACTS',
  '"ClassEnrollment_dates"':'ENROLLMENT_DATE_CHECK',
  '"TeacherImport_limits"':'IMPORT_JOB_LIMIT',
  '"StudentNumberCounter_range"':'NUMBER_COUNTER_RANGE',
  '"Student_schoolId_studentNo_key"':'NUMBER_DUPLICATE',
  '"StudentGuardian_one_primary"':'PRIMARY_CONTACT',
  '"StudentGuardian_one_current"':'DUPLICATE_CONTACT',
  '"Student_departure_note"':'DEPARTURE_NOTE',
 };
 const rule=Object.entries(rules).find(([needle])=>text.includes(needle))?.[1]??'UNKNOWN';
 return {clientCode,sqlState,rule};
}

async function diagnose({root=path.resolve(__dirname,'..'),jobId}={}){
 const localRequire=createRequire(path.join(root,'package.json'));
 localRequire('dotenv').config({path:path.join(root,'.env'),quiet:true});
 let url;try{url=new URL(process.env.DATABASE_URL)}catch{return {result:'CONFIG_INVALID'}}
 // Use the driver's effective settings: URL query parameters can override the
 // hostname/user written before the slash.
 let connection;try{connection=new(localRequire('pg').Client)({connectionString:url.href}).connectionParameters}catch{return {result:'CONFIG_INVALID'}}
 if(process.env.NODE_ENV==='production'||!['localhost','127.0.0.1','::1','[::1]'].includes(connection.host)||connection.user!=='maktabcrm_app')return {result:'LOCAL_ONLY'};
 if(!localRequire('node:fs').existsSync(path.join(root,'apps/api/dist/pupil-import.js')))return {result:'API_BUILD_REQUIRED'};
 localRequire('reflect-metadata');
 const load=name=>localRequire(path.join(root,'apps/api/dist',name+'.js'));
 let db,service,phase='CONNECT',raw,checks,rollbackReached=false;
 try{
  const {Database}=load('database'),{AcademicService}=load('academic'),{StudentService}=load('students'),{StudentDirectoryService}=load('student-directory'),{ImportUploadSlots}=load('import-upload'),{PupilImportService}=load('pupil-import');
  db=new Database();await db.onModuleInit();
  const [clock]=await db.$queryRawUnsafe('SELECT EXTRACT(EPOCH FROM clock_timestamp())::double precision * 1000 AS milliseconds');
  const clocksAligned=Math.abs(clock.milliseconds-Date.now())<300000;
  const job=await db.teacherImport.findFirst({where:{...(jobId?{id:jobId}:{}),templateVersion:'maktabcrm:pupils:v1',status:'READY',expiresAt:{gt:new Date()}},orderBy:{createdAt:'desc'}});
  if(!job){
   const latest=await db.teacherImport.findFirst({where:{templateVersion:'maktabcrm:pupils:v1'},orderBy:{createdAt:'desc'},select:{status:true,total:true,errors:true,accepted:true,expiresAt:true}});
   if(!latest)return {result:'NO_ACTIVE_PREVIEW',previewState:'MISSING',clocksAligned};
   const previewState=['VALIDATING','READY','INVALID','COMPLETED','CANCELLED','FAILED'].includes(latest.status)?latest.status:'OTHER';
   return {result:'NO_ACTIVE_PREVIEW',previewState,total:latest.total,errors:latest.errors,accepted:latest.accepted,expired:latest.expiresAt<=new Date(),clocksAligned};
  }
  const actor=await db.user.findUnique({where:{id:job.actorId},select:{id:true,schoolId:true,name:true,role:true,securityVersion:true}});
  if(!actor||actor.role!=='DIRECTOR'||actor.schoolId!==job.schoolId)return {result:'SESSION_INVALID'};
  const academic=new AcademicService(db),students=new StudentService(db,academic),pupils=new StudentDirectoryService(db,academic,students);
  service=new PupilImportService(db,academic,pupils,new ImportUploadSlots(db));
  service.onModuleDestroy(); // No timer or application/background worker runs.
  const snapshot=async()=>({job:await db.teacherImport.findUnique({where:{id:job.id},select:{status:true,accepted:true,encryptedPreview:true}}),students:await db.student.count({where:{schoolId:job.schoolId,importId:job.id}}),audits:await db.auditEvent.count({where:{entityId:job.id}})});
  const before=await snapshot(),write=academic.write.bind(academic),batch=service.createBatch.bind(service);
  service.createBatch=async(...args)=>{phase='SAVE';checks=await jobChecks(args[0],args[1],args[2],root);const result=await batch(...args);phase='FINALIZE';return result};
  academic.write=(req,work,timeout)=>write(req,async tx=>{
   try{
    // Bound lock waits and use the SAME authentication/school checks and work.
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '2s'");
    phase='RECHECK';await work(tx);phase='DEFERRED_CHECKS';
    await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
   }catch(error){raw=safeFailure(error);throw error}
   rollbackReached=true;
   throw new Error('DIAGNOSTIC_ROLLBACK');
  },timeout);
  try{await service.confirm({actor,sessionId:job.sessionId},job.id)}catch(error){if(!rollbackReached&&!raw)raw=safeFailure(error)}
  const after=await snapshot(),unchanged=JSON.stringify(before)===JSON.stringify(after);
  if(!unchanged)return {result:'CONCURRENT_CHANGE_DETECTED'};
  return rollbackReached?{result:'CONFIRMATION_VALID',clocksAligned,rolledBack:true}:{result:'FAILED',phase,...raw,...(raw?.rule==='IMPORT_JOB'&&checks?{jobChecks:checks}:{}),clocksAligned,rolledBack:true};
 }catch(error){return {result:'DIAGNOSTIC_UNAVAILABLE',phase,...safeFailure(error)}}
 finally{service?.onModuleDestroy();if(db)await db.$disconnect().catch(()=>{})}
}
module.exports={diagnose,safeFailure};
if(require.main===module||module.id==='[stdin]')diagnose({root:process.cwd()}).then(result=>{process.stdout.write(JSON.stringify(result)+'\n')}).catch(()=>{process.stdout.write('{"result":"DIAGNOSTIC_UNAVAILABLE"}\n');process.exitCode=1});
