'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {scanFolder}=require('../folder.cjs');
const xyz='2\n i = 81, time = 40.5\nH 0 0 1.0\nO 0 0 0\n';
const log=project=>' PROGRAM STARTED AT 2026\n GLOBAL| Project name  '+project+'\n MD_PAR| Number of time steps  100\n';
const energy='# Step Nr.  Time[fs]  Kin.[a.u.] Temp[K] Pot.[a.u.]\n 81 40.5 0.2 298 -8.2 0.1 5\n';
const input=(project,cell=' ABC [angstrom] 10 12 20',traj='')=>`&GLOBAL
  PROJECT_NAME "${project}"
&END GLOBAL
&MOTION
 &MD
   STEPS 100
   STEP_START_VAL 80
 &END MD
 &PRINT
  &TRAJECTORY ON
    ${traj&&'FILENAME ='+traj}
  &END
 &END
&END
&FORCE_EVAL
 &SUBSYS
  &CELL
${cell}
   PERIODIC XY
  &END
 &END
&END
`;
async function fixture(t,files){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-folder-'));
  t.after(async()=>fs.rm(dir,{recursive:true,force:true}));
  for(const [name,data] of Object.entries(files)){
    const p=path.join(dir,name);
    await fs.mkdir(path.dirname(p),{recursive:true});await fs.writeFile(p,data);
  }
  return dir;
}

test('run directory resolves its actual input, output, energy and declared trajectory, skipping launchers, ranks and vectors',async t=>{
  const dir=await fixture(t,{
    'main.inp':input('水层 A',' A 10 0 0\n B 0 12 0\n C 0 0 2.5D1','runtime/轨迹 文件.xyz'),
    'runtime/cp2k.out':log('水层 A'),'runtime/energy.ener':energy,'runtime/轨迹 文件.xyz':xyz,
    'runtime/motion_forces.xyz':xyz,'runtime/velocities.xyz':xyz,'runtime/水层 A-frc-1.xyz':xyz,
    'runtime/launcher.log':log('launcher'),'runtime/runner.log':log('wrapper'),'水层 A_localLog_p23.out':log('rank'),
    'runtime/random.log':'this log is unrelated to chemistry','runtime/calc.wfn':'state'
  });
  const {jobs,warnings}=await scanFolder(dir);
  assert.equal(jobs.length,1);assert.deepEqual(warnings,[]);
  const j=jobs[0];
  assert.equal(j.title,'水层 A');assert.equal(j.input,path.join(dir,'main.inp'));
  assert.equal(j.trajectory,path.join(dir,'runtime','轨迹 文件.xyz'));
  assert.equal(j.log,path.join(dir,'runtime','cp2k.out'));
  assert.deepEqual(j.files.map(r=>r.name),['cp2k.out','轨迹 文件.xyz','main.inp','energy.ener']);
  assert.deepEqual(j.files.map(r=>r.kind),['log','data','input','log']);
  assert.deepEqual(j.cell,[10,12,25]);assert.equal(j.periodic,'XY');assert.equal(j.totalSteps,100);assert.equal(j.startStep,80);
});

test('parent chooses sibling runs independently even when project and output filenames are identical',async t=>{
  const dir=await fixture(t,{
    'first/input.inp':input('job'),'first/RUN/logs/main.out':log('job'),'first/RUN/output/positions.xyz':xyz,
    'second/input.inp':input('job'),'second/runtime/main.out':log('job'),'second/runtime/positions.xyz':xyz,
    'build/input.inp':input('ignored'),'build/main.out':log('ignored')
  });
  const {jobs}=await scanFolder(dir);assert.equal(jobs.length,2);
  for(const [i,name] of ['first','second'].entries()){
    assert.equal(jobs[i].dir,path.join(dir,name));
    assert.ok(jobs[i].log&&jobs[i].trajectory&&jobs[i].input);
    assert.ok(jobs[i].files.every(r=>r.file.startsWith(jobs[i].dir+path.sep)));
  }
});

test('named trajectories, input files and energy files stay with their own logs in a shared work directory',async t=>{
  const flat={};
  for(const p of ['mix-A','mix-B'])Object.assign(flat,{[p+'.inp']:input(p),[p+'.out']:log(p),[p+'-1.ener']:energy,[p+'-pos-1.xyz']:xyz});
  const dir=await fixture(t,flat),{jobs}=await scanFolder(dir);assert.equal(jobs.length,2);
  for(const j of jobs){assert.equal(j.files.length,4);assert.ok(j.files.every(f=>f.name.startsWith(j.title)));}
});

test('same-project alternatives are presented explicitly and unrelated output files are not forced into pairs',async t=>{
  const dir=await fixture(t,{'Water.out':log('Water'),'Water-pos-1.xyz':xyz,'Water-pos-2.xyz':xyz});
  const result=await scanFolder(dir);assert.equal(result.jobs.length,2);assert.ok(result.warnings.length);
  assert.equal(new Set(result.jobs.map(j=>j.trajectory)).size,2);
  const other=await fixture(t,{'H2.out':log('H2'),'CH4-pos-1.xyz':xyz});
  const unpaired=(await scanFolder(other)).jobs;
  assert.equal(unpaired.length,2);assert.ok(unpaired.every(j=>!j.log||!j.trajectory));
});

test('energy-only runs, bohr and skew cells, unknown dimensions, blank or binary files',async t=>{
  const dir=await fixture(t,{'a/input.inp':input('X',' ABC [bohr] 10 10 20\n ALPHA_BETA_GAMMA 90 90 60'),
    'a/runtime/energy.ener':energy,'a/runtime/positions.xyz':xyz,
    'b/case.inp':input('Y',' ABC $X 0 0'),'b/runtime/cp2k.out':log('Y'),'b/runtime/positions.xyz':'',
    'c/binary.log':'CP2K| data\0binary','c/launcher.log':log('C')});
  const result=await scanFolder(dir);assert.equal(result.jobs.length,2);
  const [a,b]=result.jobs;
  assert.equal(a.cell,null);assert.equal(a.log,path.join(dir,'a','runtime','energy.ener'));
  assert.ok(Math.abs(a.vectors[1][0]-2.645886054515)<1e-9);assert.ok(a.trajectory);
  assert.equal(b.vectors,null);assert.equal(b.cell,null);assert.equal(b.trajectory,null);
});

test('a parent with several generic outputs does not auto-bind a lone unrelated position file',async t=>{
  const dir=await fixture(t,{'one.out':log('one'),'two.out':log('two'),'positions.xyz':xyz});
  const {jobs}=await scanFolder(dir);
  assert.equal(jobs.length,3);assert.ok(jobs.every(j=>!j.log||!j.trajectory));
});

