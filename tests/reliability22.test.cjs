'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process'),vm=require('node:vm');
const {createJournal}=require('../launch22.cjs'),{cleanDefinition,pack,checkpoint,register}=require('../projects22.cjs');
const Input=require('../domain/inputs.js'),Host=require('../hosted22.cjs'),Checks=require('../checks22.cjs');
const opt=Input.render({runType:'GEO_OPT',optSteps:77,optMethod:'CG',optStride:3},Input.template).text;
async function sandbox(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'studio-journal-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  return root;
}
const submit=async p=>{
  const job={dir:p.dir,file:path.join(p.dir,'run.out'),started:73,requestId:p.requestId,project:'demo',id:'mock',profileId:'cluster'};
  p.beforeIssue(job);job.jobId=234;
  return {...job,inputSnapshot:'private content',related:{files:[5]},env:{password:'private'},model:{},status:{state:'pending'}};
};
test('separate desktop processes share pending and accepted receipts, including explicit IDs',async t=>{
  const root=await sandbox(t),a=createJournal(root),b=createJournal(root),p={requestId:'R1',text:opt,dir:path.join(root,'one'),modelSnapshot:{atoms:[{kind:'Cu_base'}]}};
  try{
    let unblock,started;const ready=new Promise(r=>started=r);
    const busy=a.submit('local',p,async v=>{await new Promise(r=>{unblock=r;started();});return submit(v);});
    await ready;
    await assert.rejects(b.submit('local',{...p,requestId:'R2',dir:root},submit),/提交中/);
    unblock();await busy;
    const known=await b.submit('local',p,()=>assert.fail('duplicate launch'));
    assert.ok(known.reused);assert.equal(known.modelSnapshot.atoms[0].kind,'Cu_base');
    assert.equal(b.accepted('local')[0].requestId,'R1');
    assert.equal(b.accepted('local',true)[0].jobId,234);
    for(const key of ['modelSnapshot','model','env','related','inputSnapshot'])assert.ok(!Object.hasOwn(b.accepted('local')[0],key));
    await assert.rejects(b.submit('local',{...p,requestId:'R3',dir:root},submit),/刚刚已提交/);
    await assert.rejects(b.submit('local',{...p,text:'different'},submit),/其他输入/);
  }finally{a.close();b.close();}
});
test('a batch may reuse content in distinct directories, never the same destination',async t=>{
  const root=await sandbox(t),j=createJournal(root),p={text:opt,workflowRunId:'flow1'};
  try{
    for(let i=0;i<35;i++)await j.submit('cluster',{...p,requestId:'item'+i,dir:'/batch/'+i},submit);
    assert.equal(j.accepted('cluster').length,35);
    // Force only this receipt past the transient duplicate window on fast and slow machines.
    const db=new (require('node:sqlite').DatabaseSync)(path.join(root,'submissions.sqlite'));
    try{db.prepare('UPDATE request SET created=? WHERE id=?').run(Date.now()-60000,'item2');}finally{db.close();}
    assert.ok((await j.submit('cluster',{...p,requestId:'item2',dir:'/batch/2'},()=>assert.fail('duplicate launch'))).reused);
    await assert.rejects(j.submit('cluster',{...p,text:'another input',requestId:'otherInput',dir:'/batch/2'},submit),/刚刚已提交/);
    await assert.rejects(j.submit('cluster',{...p,requestId:'collision',dir:'/batch/2'},submit),/刚刚已提交/);
    await assert.rejects(j.submit('cluster',{...p,requestId:'external',dir:'/new',workflowRunId:'other'},submit),/刚刚已提交/);
  }finally{j.close();}
});
test('a lost acknowledgement survives restart and only the original target can recover it',async t=>{
  const root=await sandbox(t),j=createJournal(root),p={requestId:'flight',dir:'/work/job',text:opt};
  await assert.rejects(j.submit('A',p,async a=>{a.beforeIssue({file:'/work/job/out',id:'x',profileId:'cluster'});throw Error('offline');}),/回执待核实/);
  j.close();const restarted=createJournal(root);
  try{
    assert.equal(restarted.list('A')[0].stage,'unconfirmed');
    await assert.rejects(restarted.submit('A',p,submit),/待核实/);
    await assert.rejects(restarted.reconcile('B','flight',submit),/原计算位置/);
    await assert.rejects(restarted.reconcile('A','flight',async()=>null),/待核实/);
    const result=await restarted.reconcile('A','flight',async job=>({file:'cache',remoteJobId:54,native:{...job,jobId:54}}));
    assert.equal(result.requestId,'flight');assert.equal(restarted.list('A').length,0);
    assert.equal(restarted.accepted('A',true)[0].jobId,54);
    await restarted.submit('A',p,()=>assert.fail());
  }finally{restarted.close();}
});
test('a prelaunch failure releases the reservation',async t=>{
  const root=await sandbox(t),j=createJournal(root),p={dir:root,text:'test',requestId:'safe'};
  try{
    await assert.rejects(j.submit('local',p,async()=>{throw Error('offline');}),/offline/);
    assert.equal(j.list('local').length,0);await j.submit('local',p,submit);
  }finally{j.close();}
});
test('portable projects carry definitions, copy selected files, and omit credentials',async t=>{
  const root=await sandbox(t),a=path.join(root,'a.xyz'),b=path.join(root,'b.out');
  await fs.writeFile(a,'1\nexample\nC 0 0 0\n');await fs.writeFile(b,'synthetic');
  const payload={directory:root,title:'Molecule',files:[{kind:'data',file:a},{kind:'log',file:b}],include:[a],draft:opt,
    workflow:[{name:'studio_project',args:{apiKey:'secret',permissions:['system'],empty:0},resources:{concurrency:2}}]};
  const result=await pack(payload,new Set([a,b]));
  const doc=JSON.parse(await fs.readFile(result.file));
  assert.deepEqual(doc.workflow[0].args,{empty:0});assert.equal(doc.workflow[0].resources.concurrency,2);
  assert.equal(result.copied,1);assert.equal(result.linked.length,1);
  assert.equal(path.resolve(result.directory,doc.files[1].path),b);
  assert.match(await fs.readFile(path.resolve(result.directory,doc.files[0].path),'utf8'),/example/);
  assert.throws(()=>cleanDefinition(['Authorization: Bearer private']),/凭据/);
  await assert.rejects(pack({...payload,files:[{kind:'input',file:path.join(root,'id_rsa')}]},new Set()),/密钥/);
});
test('checkpoint selection distinguishes missing velocities, missing and empty WFN, and preserves source',async t=>{
  const root=await sandbox(t),handlers={};
  assert.ok(checkpoint(Input.template,'m.restart',new Set()).missing.includes('速度'));
  const input=opt.replace('SCF_GUESS ATOMIC','SCF_GUESS RESTART').replace('&DFT','&DFT\n    WFN_RESTART_FILE_NAME orbital.wfn');
  assert.ok(checkpoint(input,'geo.restart',new Set()).missing.includes('orbital.wfn'));
  await fs.writeFile(path.join(root,'geo.restart'),input);await fs.writeFile(path.join(root,'orbital.wfn'),'');
  register({handler:(n,f)=>handlers[n]=f,remote:()=>({scope:()=> 'local'}),getPrefs:()=>({engine:'windows'})});
  const scan=()=>handlers.nativeRestart({operation:'scan',directory:root});
  assert.equal((await scan()).jobs[0].ready,false);
  await fs.writeFile(path.join(root,'orbital.wfn'),'test');
  const picked=await scan();assert.ok(picked.jobs[0].ready);
  const result=await handlers.nativeRestart({operation:'draft',scanId:picked.scanId,index:0,steps:27});
  assert.equal(Input.parse(result.text).optSteps,27);assert.ok(result.text.includes(path.join(root,'orbital.wfn')));
  assert.equal(await fs.readFile(path.join(root,'geo.restart'),'utf8'),input);
  await fs.mkdir(path.join(root,'bank'));
  await fs.writeFile(path.join(root,'bank','seed.wfn'),'seed');
  await fs.writeFile(path.join(root,'geo.restart'),input.replace('orbital.wfn','bank/seed.wfn'));
  const nested=await scan();assert.ok(nested.jobs[0].ready);
  const options={operation:'draft',scanId:nested.scanId,index:0,steps:4};
  assert.ok((await handlers.nativeRestart(options)).text.includes(path.join(root,'bank','seed.wfn')));
  await fs.writeFile(path.join(root,'bank','seed.wfn'),'');
  await assert.rejects(handlers.nativeRestart(options),/更新/);
});
test('optimization settings round-trip, and the preflight worker attaches source lines',async()=>{
  const p=Input.parse(opt);assert.equal(p.optMethod,'CG');assert.equal(p.optStride,3);assert.equal(p.optSteps,77);
  const cell=Input.render({runType:'CELL_OPT',optForce:0.00022,optPressure:85,optSymmetry:true},opt);
  assert.deepEqual(cell.errors,[]);const c=Input.parse(cell.text);
  assert.equal(c.optPressure,85);assert.equal(c.optForce,0.00022);assert.equal(c.optSymmetry,true);
  const report=await Checks.review(opt.replace('SCF_GUESS ATOMIC','SCF_GUESS RESTART'));
  assert.ok(report.issues.some(x=>/WFN/.test(x.message)&&x.line>1));
});
test('hosted preview is bound to the server, input, steps, resources and destination',async()=>{
  let runs=0,ctx=1;
  const env={draft:{},settings:{mpi:2,omp:1},StudioAPI:{input:()=>({config:{runType:'GEO_OPT'},revision:'source'})},
    StudioRemote:{active:()=>({id:'s'}),revision:()=>ctx,scheduler:()=>'Slurm',validFile:()=>false},
    StudioModeling:{bindJob(){},launchSnapshot(){}},prepared:()=>({text:opt}),taskDocument:()=>false,go(){},
    api:{preflight:async()=>({errors:[]}),launch:async()=>{runs++;return {}}},crypto:require('node:crypto')};
  env.window=env;
  vm.runInNewContext(await fs.readFile(path.join(__dirname,'../app/studio22.js'),'utf8'),env);
  const invoke=env.StudioHosted.invoke,args={operation:'preview',next:'MD',steps:5,dir:'/a'};
  const {revision}=await invoke(args);const req={...args,operation:'submit',revision};
  for(const patch of [{dir:'/b'},{mpi:4},{steps:3},{next:'ENERGY'},{revision:'source'}])await assert.rejects(invoke({...req,...patch}),/预览/);
  ctx=2;await assert.rejects(invoke(req),/预览/);ctx=1;
  await invoke(req);assert.equal(runs,1);await assert.rejects(invoke(req),/预览/);
});
test('a simulated two-stage shell transfers coordinates only on clean convergence',{skip:process.platform==='win32'},async t=>{
  const root=await sandbox(t),p=Host.plan({text:opt,guided:true,hosted:{next:'MD',steps:7}}),q=s=>"'"+s.replaceAll("'","'\\''")+"'";
  assert.match(p.first,/FILENAME =studio-optimized.restart/);assert.match(p.second,/RESTART_POS T/);assert.equal(Input.parse(p.second).steps,7);
  for(const [scenario,expected] of [['ok',0],['limit',74],['failed',8],['missing',75],['partial',73],['unfinished',72]]){
    const cwd=path.join(root,scenario);await fs.mkdir(path.join(cwd,p.nextDir),{recursive:true});
    await fs.writeFile(path.join(cwd,'basis file'),'data');
    const mock=path.join(cwd,'mock');
    await fs.writeFile(mock,[
      '#!/bin/bash','if [ "$2" = next.inp ]; then test -s "basis file" && echo yes > second; exit $?; fi',
      scenario==='failed'?'exit 8':':',
      scenario==='unfinished'?':':"echo 'GEOMETRY OPTIMIZATION COMPLETED' > main.out",
      scenario==='limit'?"echo 'MAXIMUM NUMBER OF OPTIMIZATION STEPS REACHED' >> main.out":':',
      scenario==='partial'?':':"echo 'PROGRAM ENDED AT' >> main.out",
      scenario==='missing'?':':"echo ' &COORD' > studio-optimized.restart"
    ].join('\n'),{mode:0o700});
    const script=Host.runner(p,[mock,'-i','main.inp','-o','main.out'],'main.out',['basis file'],q);
    const r=spawnSync('/bin/bash',['-c','set -e\n'+script],{cwd,encoding:'utf8'});
    assert.equal(r.status,expected,scenario+r.stderr);
    assert.equal(!!(await fs.stat(path.join(cwd,p.nextDir,'second')).catch(()=>null)),expected===0);
  }
});
