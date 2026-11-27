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
// Bound the lifetime of the large director test worker. Each case already resets
// its fixtures; a fresh worker per group also releases ORM/parser/HTTP state.
// Every assertion, parser budget, transaction budget and test timeout stays intact.
const volumes = [
 'previews 1000 existing school links without per-parent confirmation and issues them in bounded real-hash batches',
 'commits 5000 distinct profiles/qualifications atomically and records only counts in import audit',
 'handles 5000 new READY cards and 200 admissions with atomic confirmation',
 'handles a 5000-row group allocation atomically within the transaction budget',
 'previews and copies 720 class lessons within the strict transaction budget without per-row source reads',
];
const escape = text => RegExp.escape(text);
const patterns=volumes.map(escape);
// Read literal top-level suite names, rather than maintaining a list which can
// silently omit a new suite. The initial report discovers ALL tests, including
// pattern-skipped cases; the final coverage check requires each to pass once.
const ts=require('typescript');
const director=ts.createSourceFile('tests/director.test.ts',readFileSync('tests/director.test.ts','utf8'),ts.ScriptTarget.Latest,true);
const suites=[];
for(const statement of director.statements) {
 if(!ts.isExpressionStatement(statement)||!ts.isCallExpression(statement.expression))continue;
 const call=statement.expression;
 if(ts.isIdentifier(call.expression)&&call.expression.text==='describe') {
  if(!call.arguments[0]||!ts.isStringLiteralLike(call.arguments[0]))throw Error('Director suites require literal names for isolated execution.');
  suites.push(call.arguments[0].text);
 }
}
if(!suites.length||new Set(suites).size!==suites.length)throw Error('Director suite names must be present and unique.');
const partitions=[];
for(let i=0;i<suites.length;i+=6)partitions.push(suites.slice(i,i+6));
const noVolume='(?!.*(?:'+patterns.join('|')+'))';
// Vitest 5 separates suite names from test names with " > ".
const directorSuites=names=>'(?:^| > )(?:'+names.map(escape).join('|')+') > ';
const remaining=suites.slice(6);
const phases=[
 {name:'functional/security + director part 1',args:['-t','^'+noVolume+(remaining.length?'(?!.*'+directorSuites(remaining)+')':'')+'.*$']},
 ...partitions.slice(1).map((names,i)=>({name:'director part '+(i+2),args:['tests/director.test.ts','-t','^'+noVolume+'.*'+directorSuites(names)]})),
 ...patterns.map((pattern,i)=>({name:'isolated volume '+(i+1),single:true,args:['tests/director.test.ts','-t',pattern+'$']})),
];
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
  if(!count||(phase.single&&count!==1))throw Error('A test phase selected zero or unexpected tests.');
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
