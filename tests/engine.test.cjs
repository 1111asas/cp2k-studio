'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spec}=require('../engine.cjs');

test('a relocated bundle uses the resource drive and the system default WSL',()=>{
  const plan=spec({engine:'bundle',distro:'',mpi:1,omp:6},'R:\\移动工作台\\resources','T:\\new folder');
  assert.deepEqual(plan.shell,['--cd','/mnt/t/new folder','--exec']);
  assert.equal(plan.bin,'/mnt/r/移动工作台/resources/engine/bin/cp2k.ssmp');
  assert.equal(plan.program,plan.bin);
  assert.equal(plan.vars.OMP_NUM_THREADS,'6');
  assert.equal(plan.vars.CP2K_DATA_DIR,'/mnt/r/移动工作台/resources/engine/data');
  assert.deepEqual(plan.args,['-i','input.inp','-o','cp2k.out']);
  assert.throws(()=>spec({engine:'bundle',mpi:2,omp:1},'R:\\resources','T:\\test'),/SSMP/);
});

test('a WSL share selects its own distro, preserving user-specified choices',()=>{
  const share='\\\\wsl.localhost\\Lab A\\scratch\\run';
  const config={engine:'wsl',executable:'/bin/cp2k.psmp',mpi:1,omp:1};
  assert.deepEqual(spec(config,'',share).shell,['-d','Lab A','--cd','/scratch/run','--exec']);
  assert.throws(()=>spec({...config,distro:'Other'},'',share),/另一个 WSL/);
  assert.deepEqual(spec({...config,distro:'Research-3'},'','K:\\jobs').shell,
    ['-d','Research-3','--cd','/mnt/k/jobs','--exec']);
});

test('custom Windows engines retain their selected native paths and launcher',()=>{
  const plan=spec({engine:'windows',mpi:4,omp:1,executable:'Y:\\tools\\cp2k.exe',mpiExe:'Z:\\mpi\\runner.exe'},'','G:\\research');
  assert.equal(plan.cwd,'G:\\research');
  assert.equal(plan.command,'Z:\\mpi\\runner.exe');
  assert.equal(plan.argv[2],'Y:\\tools\\cp2k.exe');
});
