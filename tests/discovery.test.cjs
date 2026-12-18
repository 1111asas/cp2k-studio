'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {discover}=require('../discovery.cjs');
const {decodeProcesses}=require('../discover-windows.cjs');

function rank(changes={}){
  return {platform:'wsl',distro:'Research-01',pid:70,ppid:11,launchPid:11,
    exe:'cp2k.psmp',argv:['cp2k.psmp','-i','job.inp','-o','job.out'],
    cwd:'/scratch/项目 1',stdout:'',stderr:'',files:[],...changes};
}
const prefix='\\\\wsl.localhost\\Research-01\\scratch\\项目 1\\';
const start=' PROGRAM STARTED AT 12:00\n GLOBAL| Project name  simulation A\n';
const scanner=(processes,warnings=[])=>async()=>({processes,warnings});
function reader(logs,seen=[]){
  return async file=>{
    seen.push(file);
    if(!Object.hasOwn(logs,file))return null;
    return {head:'',tail:'',...logs[file]};
  };
}

test('WSL uses the actual distribution, working directory and launcher to group MPI ranks',async()=>{
  const peers=[rank(),rank({pid:71}),rank({pid:70,distro:'Second distro'}),
    rank({pid:72,cwd:'/mnt/external/other'}),rank({pid:73,launchPid:12}),
    rank({pid:74,argv:['cp2k.psmp','-i','other.inp','-o','job.out']})];
  const seen=[];
  const {jobs}=await discover({},[scanner(peers)],reader({},seen));
  assert.deepEqual(jobs.map(j=>j.pids),[[70,71],[70],[72],[73],[74]]);
  assert.equal(jobs[1].location,'WSL · Second distro');
  assert.deepEqual(seen,[prefix+'job.out','\\\\wsl.localhost\\Second distro\\scratch\\项目 1\\job.out',
    '\\\\wsl.localhost\\Research-01\\mnt\\external\\other\\job.out',prefix+'job.out',prefix+'job.out']);
  assert.equal(jobs[4].title,'other');
});

test('independent shell launches are distinct, including when both invocation strings match',async()=>{
  const peers=[rank({launchPid:null}),rank({pid:71,launchPid:null})];
  const {jobs}=await discover({},[scanner(peers)],reader({}));
  assert.deepEqual(jobs.map(j=>j.pids),[[70],[71]]);
  assert.ok(jobs.every(j=>!j.automatic&&!j.logs.length));
});

test('redirected stdout from a single MPI rank takes precedence over open files and stderr',async()=>{
  const argv=['cp2k.psmp','trajectory.restart'];
  const peers=[rank({argv,files:['/scratch/项目 1/x.ener','/scratch/项目 1/localLog_p123.out']}),
    rank({pid:71,argv,stdout:'/scratch/项目 1/运行记录',stderr:'/scratch/项目 1/error.log'})];
  const seen=[];
  const logs={
    [prefix+'运行记录']:{head:start},[prefix+'error.log']:{head:'CP2K| warning only'},
    [prefix+'x.ener']:{head:'# Step Nr. Time[fs] Kin.[a.u.]'}
  };
  const {jobs:[job]}=await discover({jobs:[{file:prefix+'运行记录'}]},[scanner(peers)],reader(logs,seen));
  assert.deepEqual(job.pids,[70,71]);
  assert.equal(job.title,'simulation A');
  assert.equal(job.input,'trajectory.restart');
  assert.equal(job.automatic,true);
  assert.equal(job.managed,true);
  assert.deepEqual(job.logs.map(l=>l.name),['运行记录','x.ener','error.log']);
  assert.equal(job.logs[0].reason,'标准输出');
  assert.equal(job.logs.at(-1).verified,false);
  assert.ok(!seen.some(f=>f.endsWith('localLog_p123.out')));
});

test('an explicit output resolves relative to the process and avoids sampling unrelated logs',async()=>{
  const seen=[];
  const p=rank({argv:['cp2k.psmp','--input=../体系.inp','--output=./logs/../输出 2.log'],
    files:['/scratch/other.out'],stdout:'/scratch/other.log'});
  const file=prefix+'输出 2.log';
  const {jobs:[job]}=await discover({},[scanner([p])],reader({[file]:{tail:'MD| Step number 101'}},seen));
  assert.deepEqual(seen,[file]);
  assert.equal(job.automatic,true);
  assert.equal(job.logs[0].file,file);
  assert.equal(job.title,'体系');
});

test('Windows handles Chinese paths, flags and unknown cwd without using the Studio directory',async()=>{
  const rows=['-i "D:\\计算 1\\样本.inp" -o "E:\\数据 2\\输出.log"',
    '-i "D:\\计算 1\\样本.inp" --output="输出 2.log"','-i local.inp -o relative.log']
    .map((args,i)=>({pid:i+5,ppid:1,name:'cp2k.exe',line:'"D:\\程序 Files\\cp2k.exe" '+args}));
  const seen=[];
  const logs={'E:\\数据 2\\输出.log':{head:start},'D:\\计算 1\\输出 2.log':{head:start}};
  const {jobs}=await discover({},[async()=>decodeProcesses(rows)],reader(logs,seen));
  assert.deepEqual(seen,Object.keys(logs));
  assert.equal(jobs[0].location,'Windows');
  assert.equal(jobs[0].automatic,true);
  assert.equal(jobs[0].logs[0].file,'E:\\数据 2\\输出.log');
  assert.equal(jobs[1].automatic,false);
  assert.match(jobs[1].logs[0].reason,/需确认/);
  assert.equal(jobs[2].automatic,false);
  assert.equal(jobs[2].dir,'');
  assert.deepEqual(jobs[2].logs,[]);
});

test('missing, binary, unrecognized, completed and aborted outputs never auto-attach',async()=>{
  for(const data of [null,{head:start+'\0'},{head:'ordinary log'},
    {head:start,tail:' PROGRAM ENDED AT 13:25'},{head:start,tail:' [ABORT] '},{head:start,tail:'MPI_ABORT'}]){
    const {jobs:[job]}=await discover({},[scanner([rank()])],reader(data?{[prefix+'job.out']:data}:{}));
    assert.equal(job.automatic,false);
    if(!data||data.head.includes('\0'))assert.deepEqual(job.logs,[]);
    else assert.equal(job.logs[0].verified,false);
  }
});

test('equally plausible logs require selection, while stderr alone needs confirmation',async()=>{
  const argv=['cp2k.psmp','-i','local.inp'];
  const logs={[prefix+'a.log']:{head:start},[prefix+'b.log']:{head:'MD| Step number 1'}};
  const peers=[rank({argv,files:['a.log','b.log']}),rank({pid:71,launchPid:null,argv,stderr:'a.log'})];
  const {jobs:[first,second]}=await discover({},[scanner(peers)],reader(logs));
  assert.equal(first.automatic,false);
  assert.equal(first.logs.length,2);
  assert.ok(first.logs.every(l=>l.verified));
  assert.equal(second.automatic,false);
  assert.equal(second.logs[0].verified,false);
});

test('non-computing commands are skipped and one failed platform does not lose other results',async()=>{
  const processes=['--version','--check','--echo','--xml','--help'].map(flag=>rank({argv:['cp2k.psmp',flag]}));
  const executable='custom engine';
  const {jobs,warnings}=await discover({executable},[
    async()=>{throw Error('CIM unavailable');},
    async opts=>{
      assert.equal(opts.executable,executable);
      return {processes:[...processes,rank()],warnings:['partial access']};
    }
  ],reader({}));
  assert.equal(jobs.length,1);
  assert.deepEqual(jobs[0].pids,[70]);
  assert.match(warnings.join(' '),/Windows.*partial access/);
});

test('shell workers keep their own files; ordinary ENERGY_FORCE and MD ranks stay primary',async()=>{
  const workers=['S','T','D','U'].map((dir,i)=>rank({pid:20+i,launchPid:null,
    cwd:'/scratch/screen/'+dir,argv:['cp2k.psmp',i===3?'--shell':'-s'],files:['local.out']}));
  const md=[70,71,72,73].map(pid=>rank({pid}));
  const task=rank({pid:90,launchPid:null,argv:['cp2k.psmp','-i','local.inp','-o','local.out']});
  const {jobs}=await discover({},[scanner([...workers,...md,task])],async file=>({
    head:start.replace('simulation A',file.endsWith('local.out')?'local':'main')+
      ' GLOBAL| Run type  '+(file.endsWith('local.out')?'ENERGY_FORCE':'MD')+'\n',tail:''}));
  assert.equal(jobs.filter(j=>j.shellMode).length,4);
  assert.equal(new Set(jobs.filter(j=>j.shellMode).map(j=>j.logs[0].file)).size,4);
  assert.deepEqual(jobs.filter(j=>!j.shellMode).map(j=>j.pids),[[70,71,72,73],[90]]);
  assert.equal(jobs.at(-1).title,'local');
});
