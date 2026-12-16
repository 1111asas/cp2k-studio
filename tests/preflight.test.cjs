'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {check,guestStats,recommend}=require('../preflight.cjs');
const Input=require('../domain/inputs.js');
async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-preflight-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const dataDir=path.join(dir,'data 文件'),work=path.join(dir,'new job');
  await fs.mkdir(dataDir);
  await fs.writeFile(path.join(dataDir,'BASIS_SET'),'H DZVP-GTH-PADE\nO DZVP-GTH-PADE\n');
  await fs.writeFile(path.join(dataDir,'POTENTIAL'),'H GTH-PADE-q1\nO GTH-PADE-q6\n');
  // The Windows checker only tests existence and never invokes its executable.
  const settings={engine:'windows',executable:process.execPath,mpi:1,omp:1,dataDir};
  return {dir,work,settings};
}
test('restricted Linux CPU mask, repeated core IDs, cgroup memory and sampled load',()=>{
  const info=guestStats('allowed 1-2,5\nMemTotal: 16777216\nMemAvailable: 10485760\n'+
    'memory 8589934592 3221225472\nquota 200000 100000\ncore 0 0 0\ncore 1 0 0\ncore 2 0 0\ncore 5 0 1\n'+
    'cpu0 100 0\ncpu1 100 70\ncpu2 100 70\ncpu5 100 70\ncpu0 400 0\ncpu1 200 145\ncpu2 200 145\ncpu5 200 145\n');
  assert.deepEqual(info,{physical:2,logical:3,sockets:2,quota:2,totalGiB:8,availableGiB:5,busy:25});
});
test('SSMP and MPI adapt separately to load and memory headroom',()=>{
  const info={physical:24,logical:48,sockets:2,quota:48,totalGiB:128,availableGiB:120,busy:0};
  const normal=recommend(info,false),bundled=recommend(info,true);
  assert.equal(bundled.mpi,1);assert.equal(normal.omp,1);assert.equal(bundled.omp,normal.mpi);
  assert.ok(recommend({...info,busy:90},true).omp<bundled.omp);
  assert.ok(recommend({...info,availableGiB:10},true).omp<bundled.omp);
  assert.equal(recommend({...info,availableGiB:0,busy:100},true).omp,1);
});
test('cold start resolves both libraries without an existing working folder',async t=>{
  const {settings,work}=await fixture(t);
  const draft=Input.render({});
  const report=await check(settings,'',work,draft.text,draft.env);
  assert.deepEqual(report.errors,[]);
  assert.match(report.details.join('\n'),/4 项 KIND/);
  await assert.rejects(()=>fs.stat(work),e=>e.code==='ENOENT');
});
test('restart paths resolve relative to the work folder, including spaces and hash signs',async t=>{
  const {settings,work}=await fixture(t);
  await fs.mkdir(work);
  const text=Input.render({guess:'RESTART',wfn:'seed #1.wfn'}).text;
  await fs.writeFile(path.join(work,'seed #1.wfn'),'wfn');
  const report=await check(settings,'',work,text);
  assert.deepEqual(report.errors,[]);
  const stale=await check(settings,'',work,text.replace('seed #1.wfn','other.wfn'));
  assert.match(stale.errors.join('\n'),/other\.wfn/);
});
test('explicit coordinate and bias files checked, output sections ignored and kind mismatches reported',async t=>{
  const {settings,work}=await fixture(t);
  const text=Input.template.replace('BASIS_SET DZVP-GTH-PADE','BASIS_SET MissingAlias')+
    '\n&TOPOLOGY\n  COORD_FILE_NAME "pos new.xyz"\n&END\n&METADYN\n  PLUMED_INPUT_FILE plumed.dat\n&END\n'+
    '&EXT_RESTART OFF\n RESTART_FILE_NAME ignored.restart\n&END\n&RESTART\n FILENAME =output.restart\n&END\n';
  const r=await check(settings,'',work,text);
  assert.equal(r.errors.length,2);
  assert.match(r.errors.join('\n'),/pos new\.xyz/);assert.match(r.errors.join('\n'),/plumed\.dat/);
  assert.match(r.warnings.join('\n'),/MissingAlias/);
});
test('inactive and variable-dependent statements cannot cause false missing files',async t=>{
  const {settings,work}=await fixture(t);
  const text='@SET ROOT seed\n@INCLUDE "$ROOT/subsys.inp"\n@IF 0\n COORD_FILE_NAME no.xyz\n@ENDIF\n'+Input.template;
  const r=await check(settings,'',work,text);
  assert.deepEqual(r.errors,[]);assert.match(r.warnings.join('\n'),/预处理/);
});

test('Linux probe uses the real work folder, quoted paths and available catalog aliases without invoking MPI', {skip:process.platform==='win32'},async t=>{
  const {settings,work}=await fixture(t);
  settings.engine='wsl';settings.mpi=4;
  const engine=require('../engine.cjs');
  t.mock.method(engine,'check',async()=> 'fixture engine');
  await fs.mkdir(work);
  const file='coords with space #1.xyz';
  await fs.writeFile(path.join(work,file),'1\n\nH 0 0 0\n');
  const text=Input.template+'\n&TOPOLOGY\n COORD_FILE_NAME "'+file+'"\n&END TOPOLOGY\n';
  const result=await check(settings,'',work,text);
  assert.deepEqual(result.errors,[]);
  assert.equal(result.warnings.some(w=>w.includes('引用文件检测未完成')),false);
  assert.match(result.details.join('\n'),/3 \/ 3/);
  assert.match(result.details.join('\n'),/4 项 KIND/);
  assert.deepEqual(await fs.readdir(work),[file]);
});
