require('dotenv').config({quiet:true});
const {spawnSync} = require('node:child_process');
const {mkdtempSync,readFileSync,rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
function safe(value, role) {
  if (!value) return false;
  try {const u=new URL(value); return ['localhost','127.0.0.1'].includes(u.hostname) && /^\/maktabcrm_test(?:_[a-z0-9]+)?$/.test(u.pathname) && u.username===role;} catch {return false;}
}
if (!safe(process.env.TEST_DATABASE_URL,'maktabcrm_app') || !safe(process.env.TEST_MIGRATION_DATABASE_URL,'maktabcrm_migrator')) {
  console.error('Tests require a separate LOCAL maktabcrm_test database. The application database will not be changed.'); process.exit(1);
}
// Large end-to-end benchmarks create thousands of records. Run them in fresh
// processes so a timed-out request/large heap cannot affect subsequent cases.
// Every assertion, parser budget, transaction budget and test timeout stays intact.
const volumes = [
 'commits 5000 distinct profiles/qualifications atomically and records only counts in import audit',
 'handles 5000 new READY cards and 200 admissions with atomic confirmation',
 'handles a 5000-row group allocation atomically within the transaction budget',
 'previews and copies 720 class lessons within the strict transaction budget without per-row source reads',
];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const patterns=volumes.map(escape);
const phases=[{name:'functional/security',args:['-t','^(?!.*(?:'+patterns.join('|')+')).*$']},...patterns.map((pattern,i)=>({name:'isolated volume '+(i+1),args:['tests/director.test.ts','-t',pattern+'$']}))];
const directory=mkdtempSync(join(tmpdir(),'maktabcrm-tests-'));
const expected=new Set(),passed=new Set();
let exitCode=1;
try {
 for(let i=0;i<phases.length;i++) {
  const phase=phases[i],path=join(directory,'phase-'+i+'.json');
  console.log('\nTest phase: '+phase.name);
  const result=spawnSync(process.execPath,['node_modules/vitest/vitest.mjs','run',...phase.args,'--reporter=default','--reporter=json','--outputFile='+path],{stdio:'inherit',env:{...process.env,NODE_ENV:'test',DATABASE_URL:process.env.TEST_DATABASE_URL,MIGRATION_DATABASE_URL:process.env.TEST_MIGRATION_DATABASE_URL,MAKTABCRM_TEST_DB:'1'}});
  if(result.status!==0)throw Error('A test phase failed; remaining phases were not run.');
  const report=JSON.parse(readFileSync(path,'utf8'));
  let count=0;
  for(const file of report.testResults||[])for(const [index,assertion] of (file.assertionResults||[]).entries()) {
   // Some existing parameterized tests intentionally have identical titles.
   // Declaration order is stable, including pattern-skipped tests in JSON.
   const id=file.name+'\n'+index+'\n'+assertion.fullName;
   if(i===0)expected.add(id);
   if(assertion.status==='passed') {
    if(passed.has(id))throw Error('A test was counted twice.');
    passed.add(id);count++;
   }
  }
  if(!count||(i>0&&count!==1))throw Error('A test phase selected zero or unexpected tests.');
 }
 if(!expected.size||passed.size!==expected.size||[...expected].some(id=>!passed.has(id)))throw Error('Not every discovered test was executed successfully.');
 console.log('\nPASS '+passed.size+' distinct tests across '+phases.length+' sequential phases; none left skipped.');
 exitCode=0;
} catch(error) {
 console.error(error.message);
} finally {
 rmSync(directory,{recursive:true,force:true});
}
process.exit(exitCode);
