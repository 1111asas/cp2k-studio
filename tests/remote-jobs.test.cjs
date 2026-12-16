'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawn,execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {createJobs,references}=require('../remote-jobs.cjs');
const linux=process.platform==='linux'?test:test.skip;
const sample='&GLOBAL\n PROJECT unit\n RUN_TYPE MD\n&END GLOBAL\n&MOTION\n &MD\n STEPS 5\n &END MD\n &PRINT\n &TRAJECTORY ON\n FILENAME =results/positions.xyz\n &END TRAJECTORY\n &END PRINT\n&END MOTION\n';
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t){
  const home=await fs.mkdtemp(path.join(os.tmpdir(),'studio-job-test-'));
  t.after(()=>fs.rm(home,{recursive:true,force:true}));
  const dir=path.join(home,"例 子's ; $USER");
  const bin=path.join(home,'bin');
  await fs.mkdir(bin);
  const exe=async (name,content)=>{
    const file=path.join(bin,name);
    await fs.writeFile(file,'#!/bin/bash\nset -e\n'+content+'\n',{mode:0o700});
    return file;
  };
  const profile={id:'test',scheduler:'nohup',executable:await exe('mock-engine',String.raw`
printf '%s\n' "$OMP_NUM_THREADS" > threads
[ -f "$2" ] && echo 'PROGRAM ENDED AT' > "$4"
`)};
  // Only temporary local scripts are run here. No SSH or CP2K invocation.
  async function exec(script){
    return (await promisify(execFile)('/bin/bash',['-c',script],{
      cwd:home,env:{HOME:home,PATH:bin+':/usr/bin:/bin',LC_ALL:'C.UTF-8'},timeout:10000
    })).stdout;
  }
  const connect=()=>createJobs({home,profile,exec,put:(p,b)=>fs.writeFile(p,b,{flag:'wx'})});
  const payload={text:sample,dir,mpi:1,omp:2,project:'unit',runType:'MD'};
  return {profile,payload,dir,bin,home,exe,connect};
}
async function terminal(jobs,record){
  for(let i=0;i<50;i++){
    const result=await jobs.status(record);
    if(!['running','pending'].includes(result.state))return result;
    await sleep(30);
  }
  throw Error('mock did not exit');
}
test('remote dependency list distinguishes libraries, coordinates, includes and restart guesses',()=>{
  const text='&TOPOLOGY\nCOORD_FILE_NAME "one two.xyz" ! source\n&END TOPOLOGY\n@INCLUDE dir/common.inc\nBASIS_SET_FILE_NAME BASIS\nPOTENTIAL_FILE_NAME "POTENTIAL"\nWFN_RESTART_FILE_NAME initial.wfn\n';
  assert.deepEqual(references(text),[['one two.xyz',false],['dir/common.inc',false],['BASIS',true],['POTENTIAL',true]]);
  assert.deepEqual(references(text+'SCF_GUESS RESTART').at(-1),['initial.wfn',false]);
});
test('invalid remote paths and parallelism fail before any network call',async()=>{
  const jobs=createJobs({profile:{},home:'/home/example',exec:()=>{throw Error('unexpected network access');}});
  for(const [data,error] of [[{dir:'relative'},/绝对路径/],[{mpi:0},/MPI/],[{dir:'/a\nb'},/换行/],
    [{files:[{name:'../key',data:Buffer.alloc(3)}]},/相对路径/],[{env:{LD_PRELOAD:'ignore'}},/环境变量/]]){
    const report=await jobs.check({text:sample,dir:'/a',...data});
    assert.match(report.errors[0],error);
  }
});
linux('fresh remote directory, upload, short process and state survive a new connection',async t=>{
  const {connect,payload,dir,profile}=await fixture(t);
  payload.text+='@INCLUDE "inputs/coords.inc"\n';
  payload.files=[{name:'inputs/coords.inc',data:Buffer.from('&COORD\n&END COORD\n')}];
  payload.guided=true;
  const jobs=connect(),report=await jobs.check(payload);
  assert.deepEqual(report.errors,[]);
  assert.equal(report.dependencies[0].upload,true);
  assert.ok(report.details.some(s=>s.includes('inputs/coords.inc')));
  await assert.rejects(fs.stat(dir),{code:'ENOENT'});
  const job=await jobs.launch(payload);
  assert.ok(job.pid>1);
  assert.equal(job.totalSteps,5);
  assert.equal(job.executable,profile.executable);
  const clone=JSON.parse(JSON.stringify(job));
  assert.equal((await terminal(connect(),clone)).state,'completed');
  assert.equal((await fs.readFile(job.file,'utf8')).trim(),'PROGRAM ENDED AT');
  assert.equal((await fs.readFile(path.join(dir,'threads'),'utf8')).trim(),'2');
  assert.equal(await fs.readFile(job.input,'utf8'),payload.text);
  assert.ok((await fs.stat(path.join(dir,'results'))).isDirectory());
  assert.ok((await fs.stat(path.join(dir,'inputs/coords.inc'))).isFile());
  assert.match((await jobs.check(payload)).errors.join(' '),/空工作目录/);
});
linux('preflight validates remote dependencies and leaves server files untouched',async t=>{
  const {connect,payload,dir,home,profile}=await fixture(t);
  const jobs=connect();
  payload.text+='COORD_FILE_NAME coord.xyz\n';
  assert.match((await jobs.check(payload)).errors.join(' '),/coord\.xyz/);
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir,'coord.xyz'),'original');
  payload.files=[{name:'coord.xyz',data:Buffer.from('new')}];
  const report=await jobs.check(payload);
  assert.ok(report.warnings.some(w=>w.includes('保留已有')));
  await terminal(jobs,await jobs.launch(payload));
  assert.equal(await fs.readFile(path.join(dir,'coord.xyz'),'utf8'),'original');
  await fs.symlink(home,path.join(dir,'escape'));
  payload.files=[{name:'escape/no',data:Buffer.from('new')}];
  await assert.rejects(jobs.launch(payload),/符号链接/);
  await assert.rejects(fs.stat(path.join(home,'no')),{code:'ENOENT'});
  profile.executable='/unavailable/engine';
  assert.match((await connect().check(payload)).errors.join(' '),/找不到可执行/);
});
linux('no signal for stale PID, different account profile or external task; verified group stops',async t=>{
  const {profile,connect,exe,payload}=await fixture(t);
  profile.executable=await exe('mock-wait','sleep 12');
  const jobs=connect(),job=await jobs.launch(payload);
  try{
    assert.equal((await connect().status(job)).state,'running');
    if(job.scheduler==="nohup")assert.match((await jobs.check(payload)).errors.join(" "),/已有 Studio/);
    await assert.rejects(jobs.stop({...job,startTicks:'1'}),/未发送停止/);
    await assert.rejects(jobs.stop({...job,profileId:'other'}),/不匹配/);
    await assert.rejects(jobs.stop({...job,managed:false}),/仅可停止/);
    await assert.rejects(jobs.stop({...job,jobName:job.jobName.slice(0,13)+'0123456789abcde'}),/身份/);
    assert.equal((await jobs.status(job)).state,'running');
  }finally{
    await connect().stop(job);
  }
  assert.equal((await terminal(connect(),job)).state,'stopped');
});
linux('failure status includes the remote launcher diagnostic',async t=>{
  const {profile,connect,exe,payload}=await fixture(t);
  profile.executable=await exe('mock-fail','echo mock-failure >&2; exit 23');
  const jobs=connect(),result=await terminal(jobs,await jobs.launch(payload));
  assert.equal(result.state,'failed');assert.match(result.details,/mock-failure/);
});
linux('same-user external process is detected and read-only',async t=>{
  const {home,profile,connect,bin}=await fixture(t);
  profile.executable=path.join(bin,'mock-sleeper');
  await fs.copyFile('/bin/sleep',profile.executable);
  const log=await fs.open(path.join(home,'run.out'),'w');
  const child=spawn(profile.executable,['10'],{cwd:home,stdio:['ignore',log.fd,'ignore']});
  await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail);});
  try{
    const jobs=connect(),active=await jobs.discover(),row=active.find(job=>job.pid===child.pid);
    assert.ok(row);assert.equal(row.file,path.join(home,'run.out'));
    assert.equal((await jobs.status(row)).state,'running');
    await assert.rejects(jobs.stop(row),/仅可停止/);
  } finally {child.kill();await log.close();}
});
async function slurm(t){
  const f=await fixture(t);
  const {home,exe,profile}=f;
  await fs.writeFile(path.join(home,'queue'),'');
  Object.assign(profile,{scheduler:'auto',partition:'general',account:'project',walltime:'00:10:00',extraArgs:'--mem=3G --nodes=1 --gres=none'});
  await exe('sbatch',String.raw`
echo "$@" > "$HOME/args"
name=$(printf '%s' "$2" | cut -d= -f2)
printf '4123|%s|PENDING|%s|simulation\n' "$name" "$PWD" > "$HOME/queue"
printf '4123;cluster\n'
`);
  await exe('srun','exit 0');
  await exe('squeue',String.raw`
case "$*" in
  *%T*%1024Z*) cat "$HOME/queue" ;;
  *%1024Z*) cut -d'|' -f1,2,4 "$HOME/queue" ;;
  *) cut -d'|' -f1-3 "$HOME/queue" ;;
esac
`);
  await exe('sacct','cat "$HOME/accounting"');
  await exe('scancel',String.raw`
printf '%s\n' "$@" > "$HOME/cancel"
: > "$HOME/queue"
`);
  return f;
}
linux('Slurm queue discovery, reconnect, status, scoped cancellation and resource options',async t=>{
  const {connect,payload,home,profile}=await slurm(t);
  payload.mpi=4;
  const jobs=connect(),report=await jobs.check(payload);
  assert.deepEqual(report.errors,[]);
  assert.equal(report.resources.platform,'SSH · Slurm');
  const job=await jobs.launch(payload);
  assert.equal(job.jobId,'4123');assert.equal(job.scheduler,'slurm');
  const args=await fs.readFile(path.join(home,'args'),'utf8');
  for(const flag of ['--ntasks=4','--cpus-per-task=2','--account=project','--partition=general','--time=00:10:00','--gres=none'])assert.ok(args.includes(flag));
  assert.equal((await connect().status(job)).state,'pending');
  const remote=(await connect().discover()).find(r=>r.jobId===job.jobId);
  assert.equal(remote.jobName,job.jobName);assert.equal(remote.file,job.file);assert.equal(remote.input,job.input);
  assert.equal((await jobs.status(remote)).state,'pending');
  await assert.rejects(jobs.stop(remote),/仅可停止/);
  await fs.writeFile(path.join(home,'queue'),'4123|other|RUNNING\n');
  await assert.rejects(jobs.stop(job),/身份已变化/);
  await assert.rejects(fs.stat(path.join(home,'cancel')),{code:'ENOENT'});
  await fs.writeFile(path.join(home,'queue'),'4123|'+job.jobName+'|RUNNING\n');
  assert.equal((await connect().status(job)).state,'running');
    if(job.scheduler==="nohup")assert.match((await jobs.check(payload)).errors.join(" "),/已有 Studio/);
  assert.equal((await connect().stop(job)).state,'stopped');
  assert.match(await fs.readFile(path.join(home,'cancel'),'utf8'),new RegExp('--name='+job.jobName+'\\n4123'));
  profile.extraArgs='--wrap="ignored"';assert.match((await connect().check(payload)).errors.join(' '),/资源选项/);
});
linux('accounting recovers completed and failed Slurm jobs after queue exit',async t=>{
  const {connect,payload,home}=await slurm(t);
  const jobs=connect(),job=await jobs.launch(payload);
  await fs.writeFile(path.join(home,'queue'),'');
  for(const [status,result] of [['COMPLETED','completed'],['OUT_OF_MEMORY','failed'],['CANCELLED by owner','stopped']]){
    await fs.writeFile(path.join(home,'accounting'),'4123|'+job.jobName+'|'+status+'|\n');
    assert.equal((await jobs.status(job)).state,result);
  }
});
linux('Slurm padded names and clipped queue names are verified against full scheduler records',async t=>{
  const {connect,home,payload,exe,dir}=await slurm(t);
  const jobs=connect(),job=await jobs.launch(payload),queue=path.join(home,'queue');
  const clipped=job.jobName.slice(0,14);
  await fs.writeFile(queue,'  4123 |  '+job.jobName.padEnd(128)+'  | RUNNING   | '+dir+'   | x\n');
  assert.equal((await jobs.status(job)).state,'running');
  await fs.writeFile(queue,'4123|'+clipped+'|COMPLETING|'+dir+'|x\n');
  await assert.rejects(jobs.stop(job),/身份/);
  await assert.rejects(fs.stat(path.join(home,'cancel')),{code:'ENOENT'});
  await fs.writeFile(path.join(home,'accounting'),'4123|'+job.jobName+'|RUNNING|\n');
  assert.equal((await jobs.status(job)).state,'running');
  assert.equal((await jobs.discover()).find(r=>r.jobId==='4123').jobName,job.jobName);
  assert.match((await jobs.check(payload)).errors.join(' '),/队列任务/);
  await fs.unlink(path.join(home,'accounting'));
  await exe('scontrol','echo "JobId=4123 JobName='+job.jobName+' UserId=test"');
  assert.equal((await jobs.status(job)).state,'running');
  assert.equal((await jobs.stop(job)).state,'stopped');
});

linux('Slurm: resolve nested run from job output, keep unknown jobs and reject stale identities',async t=>{
  const {connect,home,exe}=await slurm(t);
  const dir=path.join(home,'custom directory','trial 6'),out=path.join(dir,'logs');
  await fs.mkdir(out,{recursive:true});
  await fs.writeFile(path.join(dir,'cell.inp'),sample);
  await fs.writeFile(path.join(out,'main.log'),' CP2K| version\n PROGRAM STARTED AT test\n');
  await fs.writeFile(path.join(out,'job.id'),'47289\n');
  const batch=path.join(home,'batch.sh');
  await fs.writeFile(batch,'echo unsafe > "$HOME/unexpected"\n');
  await fs.writeFile(path.join(home,'slurm-47289.out'),'Run directory: '+dir+'\n');
  await exe('scontrol','echo "   StdOut=$HOME/slurm-$3.out"');
  await fs.writeFile(path.join(home,'queue'),['47289|arbitrary|RUNNING|'+home+'|'+batch+'|2026-01-01T10:00:00|24','47290|unidentified|PENDING|'+home+'/missing|wrapper|later|2','47291|unrelated|RUNNING|'+home+'|'+batch+'|earlier|1'].join('\n')+'\n');
  const found=await connect().discover();
  const j=found.find(x=>x.jobId==='47289');
  assert.equal(j.dir,dir);assert.equal(j.file,path.join(out,'main.log'));assert.equal(j.input,path.join(dir,'cell.inp'));
  assert.equal(j.verified,true);assert.equal(j.cpus,24);assert.equal(j.managed,false);
  assert.equal(found.find(x=>x.jobId==='47290').queueState,'PENDING');
  assert.equal(found.find(x=>x.jobId==='47291').file,null);
  await fs.writeFile(path.join(out,'job.id'),'older-job\n');
  assert.equal((await connect().discover()).find(x=>x.jobId==='47289').file,null);
  await assert.rejects(fs.stat(path.join(home,'unexpected')),{code:'ENOENT'});
});

