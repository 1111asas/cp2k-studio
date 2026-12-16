'use strict';
// A private loopback SSH server accepts the exact Studio transport and no
// other command. The mock program emits deterministic text; no CP2K is run.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {once}=require('node:events');
const {command}=require('../ssh-connection.cjs');
const {createRemote}=require('../remote.cjs');
const delay=n=>new Promise(resolve=>setTimeout(resolve,n));
const linux=process.platform==='linux'?test:test.skip;
const input=`&GLOBAL
  PROJECT water
  RUN_TYPE MD
&END GLOBAL
&MOTION
  &MD
    STEPS 1
    TIMESTEP 0.5
  &END MD
&END MOTION
&FORCE_EVAL
  &SUBSYS
    &CELL
      ABC 10 10 10
    &END CELL
    &COORD
      O 0 0 0
      H 0 0.7 0.5
      H 0 -0.7 0.5
    &END COORD
  &END SUBSYS
&END FORCE_EVAL
`;
const engine=String.raw`#!/bin/bash
set -e
[ "$1" = '-i' ] && [ -f "$2" ] && [ "$3" = '-o' ]
printf ' CP2K| mock test engine\n GLOBAL| Project name water\n PROGRAM STARTED AT mock\n' > "$4"
printf '3\n i = 0, time = 0.0, E = -1.0\n O 0 0 0\n H 0 0.7 0.5\n H 0 -0.7 0.5\n' > water-pos-1.xyz
printf '# Step Nr. Time[fs] Kin.[a.u.] Temp[K] Pot.[a.u.]\n0 0.0 0.0 300 -1.0\n' > water-1.ener
for ((i=0;i<900;i++)); do
  if [ -e continue.flag ]; then
    printf '3\n i = 1, time = 0.5, E = -1.0\n O 0 0 0\n H 0 0.8 0.5\n H 0 -0.8 0.5\n' >> water-pos-1.xyz
    printf '1 0.5 0.0 305 -1.0\n' >> water-1.ener
    printf ' MD| Step number 1\n PROGRAM ENDED AT mock\n' >> "$4"
    exit 0
  fi
  sleep 0.05
done
exit 91
`;
async function harness(t){
  const {Server,utils}=require('../agent-sdk/node_modules/ssh2');
  const host=utils.generateKeyPairSync('ed25519'),user=utils.generateKeyPairSync('ed25519');
  const userKey=utils.parseKey(user.public),password=randomUUID();
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'studio-loopback-'));
  const home=path.join(base,'home'),userDir=path.join(base,'settings'),key=path.join(base,'private.key');
  await fs.mkdir(home);
  await fs.writeFile(key,user.private,{mode:0o600});
  const executable=path.join(home,"Test engine's own");
  await fs.writeFile(executable,engine,{mode:0o700});
  const clients=new Set(),children=new Set(),authenticated=[];
  const server=new Server({hostKeys:[host.private]},client=>{
    clients.add(client);
    client.on('error',()=>{}).on('close',()=>clients.delete(client));
    client.on('authentication',ctx=>{
      if(ctx.username!=='test-user')return ctx.reject();
      if(ctx.method==='password'&&ctx.password===password)return ctx.accept();
      if(ctx.method==='publickey'&&ctx.key.algo===userKey.type&&ctx.key.data.equals(userKey.getPublicSSH())&&
          (!ctx.signature||userKey.verify(ctx.blob,ctx.signature,ctx.hashAlgo)===true))return ctx.accept();
      ctx.reject(['password','publickey']);
    });
    client.on('ready',()=>{authenticated.push(1);
      client.on('session',accept=>{
        accept().on('exec',(allow,reject,info)=>{
          if(info.command!==command)return reject();
          const channel=allow();
          const proc=spawn('/bin/bash',['-c',command],{
            cwd:home,env:{HOME:home,TMPDIR:base,SHELL:'/bin/bash',PATH:'/usr/bin:/bin',LC_ALL:'C.UTF-8'},stdio:'pipe'
          });
          children.add(proc);
          channel.on('error',()=>{});proc.stdin.on('error',()=>{});
          channel.pipe(proc.stdin);proc.stdout.pipe(channel,{end:false});proc.stderr.pipe(channel.stderr,{end:false});
          channel.on('close',()=>proc.stdin.end());
          proc.once('close',code=>{
            children.delete(proc);
            if(!channel.destroyed&&!channel.closed){channel.exit(code||0);channel.end();}
          });
        });
      });
    });
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const profile={host:'127.0.0.1',name:'Local test host',port:server.address().port,user:'test-user',
    auth:'password',password,executable,scheduler:'nohup',id:randomUUID()};
  let approvals=0;
  const dialog={async showMessageBox(_,options){
    assert.match(options.detail,/SHA256:/);approvals++;return {response:1};
  }};
  const remotes=[];
  function fresh(){
    const remote=createRemote({userDir,resources:base,allowed:new Set(),indexes:new Map(),dialog,owner:()=>null});
    remotes.push(remote);return remote;
  }
  t.after(async()=>{
    for(const remote of remotes)remote.close();
    for(const client of clients)client.end();
    for(const child of children)child.stdin.end();
    await new Promise(resolve=>server.close(resolve));
    await fs.rm(base,{recursive:true,force:true});
  });
  return {home,key,profile,fresh,authenticated,approvals:()=>approvals,privateKey:user.private,
    dropConnection:()=>{for(const client of clients)client.end();},
    store:()=>fs.readFile(path.join(userDir,'servers.json'),'utf8')};
}
async function poll(fn){
  for(let i=0;i<35;i++){
    const value=await fn();
    if(value)return value;
    await delay(60);
  }
  assert.fail('Expected mock remote state was not observed');
}
linux('direct password and ephemeral SSH key, host pin, transparent files and incremental mirror',{timeout:30000},async t=>{
  const h=await harness(t),r=h.fresh();
  const session=await r.action('connect',h.profile);
  assert.equal(session.connected,true);assert.equal(session.home,h.home);
  assert.equal(h.approvals(),1);
  assert.equal(session.active.password,undefined);
  assert.equal((await h.store()).includes(h.profile.password),false);
  const dir=path.join(h.home,"O'Hara · 试验 $ROOT ; demo");
  const name="run's $result ; 1.inp",file=path.join(dir,name);
  await r.action('mkdir',{path:dir});
  await r.action('write',{path:file,text:input});
  await assert.rejects(r.action('write',{path:file,text:'do not replace'}));
  assert.equal((await r.action('read',{path:file})).text,input);
  const entries=await r.action('list',{path:dir});
  assert.deepEqual(entries.entries.map(e=>e.name),[name]);
  const mirror=await r.action('file',{path:file,kind:'input',materialize:true});
  assert.equal(await fs.readFile(mirror.file,'utf8'),input);
  const extra='! 增量同步\n';
  await fs.appendFile(file,extra);
  await r.action('file',{path:file,kind:'input',materialize:true});
  assert.equal(await fs.readFile(mirror.file,'utf8'),input+extra);
  await r.action('write',{path:file,text:'replacement',overwrite:true});
  await r.action('file',{path:file,kind:'input',materialize:true});
  assert.equal(await fs.readFile(mirror.file,'utf8'),'replacement');
  await r.action('disconnect');
  await assert.rejects(r.action('list',{path:dir}),/断开/);
  const b=h.fresh(),keyProfile={...h.profile,auth:'key',key:h.key,password:''};
  const second=await b.action('connect',keyProfile);
  assert.equal(second.connected,true);assert.equal(h.approvals(),1);
  assert.equal(h.authenticated.length,2);
  const store=await h.store();
  assert.equal(store.includes(h.profile.password),false);
  assert.equal(store.includes(h.privateKey),false);
  assert.equal(store.includes('BEGIN OPENSSH PRIVATE KEY'),false);
  assert.equal((await b.action('read',{path:file})).text,'replacement');
});
linux('SSH workflow reconnects a live mock MD, updates XYZ, log and energy, then stops a separate owned job',{timeout:45000},async t=>{
  const h=await harness(t);
  let r=h.fresh();
  await r.action('connect',h.profile);
  const route=(name,...args)=>r.route(name,args,()=>assert.fail('unexpected native path · '+name));
  const payload={remoteId:h.profile.id,text:input,dir:path.join(h.home,"run's space"),project:'water',
    runType:'MD',startStep:0,totalSteps:1,mpi:1,omp:1,guided:true};
  let active;
  try{
    const report=await route('preflight',payload);assert.deepEqual(report.errors,[]);
    const job=active=await route('launch',payload);
    assert.equal(job.attachError,undefined);assert.equal(job.model.atoms,3);
    assert.match(job.inputSnapshot.text,/PROJECT water/);assert.equal(job.remoteScheduler,'nohup');
    assert.equal((await route('progress',job.file)).state,'running');
    assert.ok(job.remoteJobId>1);
    const first=await poll(async()=>{
      const frame=await route('watchTrajectory',job.file,null);
      return frame?.frames===1&&frame;
    });
    assert.deepEqual(first.steps,[0]);
    const log=await route('watch',job.file,{offset:0});
    assert.match(log.chunk,/PROGRAM STARTED/);
    // Server-initiated disconnect, with no Studio shutdown or signal hook.
    h.dropConnection();
    await poll(async()=>!(await r.action('state').catch(()=>({connected:false}))).connected);
    r=h.fresh();
    const state=await r.action('connect',h.profile);
    assert.equal(state.jobs.length,1);
    assert.equal(state.jobs[0].status.state,'running');
    assert.equal((await route('history'))[0].remoteJobId,job.remoteJobId);
    const restored=await route('recent',job.file);
    assert.equal(restored.file,job.file);
    assert.equal((await route('recent',job.file,'input')).text,input);
    const start=await route('watchTrajectory',job.file,null);
    assert.equal(start.frames,1);
    assert.ok(start.energy||restored.related.energy);
    await r.action('write',{path:path.join(payload.dir,'continue.flag'),text:'ok'});
    await poll(async()=>(await route('progress',job.file)).state==='completed');
    active=null;
    const next=await route('watchTrajectory',job.file,start.version);
    assert.equal(next.frames,2);assert.deepEqual(next.steps,[0,1]);
    assert.match(next.text,/0\.8/);
    const tail=await route('watch',job.file,{offset:log.offset,id:log.id});
    assert.equal(tail.reset,false);assert.match(tail.chunk,/PROGRAM ENDED/);assert.doesNotMatch(tail.chunk,/PROGRAM STARTED/);
    const scan=await r.action('scan',{path:payload.dir});
    assert.ok(scan.jobs.some(j=>j.input&&j.log&&j.trajectory));
    const stopped=active=await route('launch',{...payload,dir:path.join(h.home,'stop test')});
    const result=await route('stop',stopped.file);
    assert.ok(result.state==='stopped'||result.requested);
    await poll(async()=>(await route('progress',stopped.file)).state==='stopped');
    active=null;
    assert.equal((await route('progress',job.file)).state,'completed');
    assert.equal((await route('history')).length,2);
  }finally{
    if(active)await route('stop',active.file).catch(()=>{});
  }
});

linux('Slurm folder link reopens for the same submission only and remains read-only',async t=>{
  const h=await harness(t),dir=path.join(h.home,'external','目录 A');
  await fs.mkdir(dir,{recursive:true});
  await fs.writeFile(path.join(dir,'water.inp'),input);
  await fs.writeFile(path.join(dir,'water.out'),' CP2K| mock test engine\n GLOBAL| Project name water\n PROGRAM STARTED AT test\n');
  await fs.writeFile(path.join(h.home,'squeue'),'#!/bin/bash\ncat "$HOME/q"\n',{mode:0o700});
  const queue=s=>fs.writeFile(path.join(h.home,'q'),'873|custom|RUNNING|'+h.home+'|wrapper|'+s+'|4\n');
  await queue('first');
  const profile={...h.profile,scheduler:'slurm',env:'export PATH="$HOME:$PATH"'};
  async function scan(){
    const r=h.fresh();await r.action('connect',profile);
    const route=(name,...args)=>r.route(name,args,()=>assert.fail(name));
    const j=(await route('discover')).jobs.find(j=>j.isSlurm);
    assert.ok(j);return {r,route,j};
  }
  const a=await scan();assert.equal(a.j.automatic,false);
  const {log}=await a.r.action('linkFolder',{scanKey:a.j.scanKey,path:dir});
  const task=await a.route('attachLog',log.file,a.j.scanKey);
  assert.equal(task.model.atoms,3);assert.equal(task.managed,false);
  await assert.rejects(a.route('stop',log.file),/外部计算/);
  a.r.close();
  const b=await scan();assert.equal(b.j.automatic,true);assert.equal(b.j.logs[0].file,log.file);b.r.close();
  await queue('reused-id');
  assert.equal((await scan()).j.automatic,false);
});

