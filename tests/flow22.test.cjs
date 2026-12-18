'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const CPWorkflow=require('../domain/workflow21.js'),CPInputs=require('../domain/inputs.js'),CPMonitor=require('../domain/monitor.js');
const {tools}=require('../mcp-stdio.cjs');
function desktop(map=new Map(),jobs=[]){
  const app={page:'overview',project:{title:'offline',files:[],path:'P.sproj'},draft:{config:CPInputs.defaults(),base:CPInputs.template},
    crypto,structuredClone,setTimeout,clearTimeout,CPInputs,CPMonitor,CPWorkflow:{...CPWorkflow,execute:(s,c,h)=>CPWorkflow.execute(s,c,{...h,interval:0})},
    localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)},
    document:{createElement:()=>({})},$:()=>({append(){}}),displayError:e=>e.message,toast(){},settings:{mpi:2,omp:1,documents:'C:\\QA'},
    StudioRemote:{active:()=>null,revision:()=>0},source:{file:'OLD.out'},taskDocument:()=>null,rememberRaw(){},
    readDraft:()=>({text:CPInputs.template,errors:[]}),observe(){throw Error('offline monitor');},submissions:[],jobs,map};
  app.window=app;
  app.api={automationCatalog:async()=>tools,preflight:async()=>({errors:[]}),
    launch:async p=>{
      const n=jobs.length+1,job={file:'run'+n+'.out',input:'run'+n+'.inp',date:Date.now(),dir:p.dir,project:p.project,
        runType:p.runType,requestId:p.requestId,started:Date.now(),status:{state:'completed'}};
      app.submissions.push(p);jobs.push(job);return job;
    },
    recent:async(file,kind)=>{
      const i=jobs.findIndex(j=>j.file===file);assert.ok(i>=0);
      return kind==='input'?{text:app.submissions[i]?.text||CPInputs.template}:jobs[i];
    },
    watch:async file=>{
      assert.notEqual(file,'OLD.out');const chunk='GLOBAL| Run type GEO_OPT\nSCF run converged in 6 steps\nOPT| Step number 7\nENERGY| total [a.u.] -1.25\nGEOMETRY OPTIMIZATION COMPLETED\nPROGRAM ENDED AT 12:00\n';
      return {offset:chunk.length,size:chunk.length,chunk,id:file};
    },
    watchTrajectory:async file=>({file:file+'.xyz',frames:8,steps:[0,7],text:'3\ni = 7\nO 1 2 3\nH 4 5 6\nH 7 8 9\n'}),
    history:async()=>jobs,workflowAction:(name,args,origin,workflowContext)=>app.StudioAPI.dispatch(name,args,origin,{workflowContext})};
  vm.createContext(app);
  for(const file of ['workspace21','automation21'])vm.runInContext(fs.readFileSync(require.resolve('../app/'+file+'.js'),'utf8'),app);
  app.define=steps=>app.StudioTasks.invoke('studio_workflow',{operation:'set',...(Array.isArray(steps)?{steps}:{template:steps})},'mcp');
  app.start=async(opts={})=>{
    await app.StudioTasks.invoke('studio_workflow_run',opts,'assistant');
    for(let i=0;i<200&&app.StudioTasks.summary().busy;i++)await new Promise(r=>setTimeout(r,5));
    const status=app.StudioTasks.summary();assert.equal(status.busy,false);return status;
  };
  return app;
}
test('restart reuses a pending job and upstream data without repeating completed operations',async()=>{
  const a=desktop();
  a.api.history=async()=>{throw Error('offline');};
  await a.define([{id:'config',name:'studio_input_get'},{name:'studio_launch'},{name:'studio_project'}]);
  const failed=await a.start();assert.equal(failed.phase,'failed');assert.equal(failed.canResume,true);
  const b=desktop(a.map,a.jobs);
  assert.equal(b.StudioTasks.summary().runId,failed.runId);
  const done=await b.start({resume:true});
  assert.equal(done.phase,'done',done.error);assert.equal(b.submissions.length,0);
  assert.equal(done.rows[0].state,'done');assert.equal(done.rows[2].state,'done');
});
test('a lost receipt stays blocked across restart until an exact request is found',async()=>{
  const a=desktop(),real=a.api.launch;
  a.api.launch=async p=>{await real(p);throw Error('lost');};
  await a.define([{name:'studio_launch'}]);
  const failed=await a.start();assert.ok(failed.needsReview);
  await assert.rejects(a.start(),/重复提交/);
  const b=desktop(a.map,[]);await assert.rejects(b.start(),/重复提交/);
  assert.match((await b.start({resume:true})).error,/待核实/);
  b.jobs.push({...a.jobs[0],requestId:'WRONG'});
  assert.match((await b.start({resume:true})).error,/待核实/);
  b.jobs.push(a.jobs[0]);assert.match((await b.start({resume:true})).error,/身份/);
  b.jobs.shift();const done=await b.start({resume:true});
  assert.equal(done.phase,'done',done.error);assert.equal(b.submissions.length,0);
});
test('task identity requires every known identifier, directory and launch time',()=>{
  const expected={file:'x',jobId:'123',remoteId:'ssh',remoteDir:'/p',requestId:'r',started:100,date:100};
  const row={...expected,jobId:undefined,remoteJobId:'123'};
  assert.equal(CPWorkflow.sameJob(expected,row),true);
  for(const key of ['file','remoteJobId','remoteId','remoteDir','requestId','started','date']){
    const changed={...row};delete changed[key];assert.equal(CPWorkflow.sameJob(expected,changed),false,key);
  }
});
test('delayed log stays bound to the completed task, never the old visible log',async()=>{
  const app=desktop(),watch=app.api.watch;
  let delayed=true;app.api.watch=async file=>delayed?{missing:true}:watch(file);
  app.StudioAnalysis22={query:async(a,signal,job)=>({sourceFile:job.file,lines:['new result']})};
  await app.define([{name:'studio_launch'},{name:'studio_data',args:{kind:'log'}}]);
  const failed=await app.start();assert.equal(failed.phase,'failed');assert.match(failed.error,/等待/);
  delayed=false;
  const done=await app.start({resume:true});assert.equal(done.phase,'done',done.error);
  assert.equal(app.submissions.length,1);assert.match(done.rows[1].text,/run1\.out/);assert.doesNotMatch(done.rows[1].text,/OLD/);
});
for(const [template,type] of [['geo_energy','ENERGY'],['geo_md','MD']])test('end-to-end template '+template+' hands off the exact final step and keeps draft intact',async()=>{
  const app=desktop();
  await app.define(template);
  const result=await app.start();
  assert.equal(result.phase,'done',result.error);assert.equal(app.submissions.length,2);
  assert.equal(app.submissions[0].runType,'GEO_OPT');
  assert.equal(app.submissions[1].runType,type);assert.match(app.submissions[1].text,/O 1 2 3/);
  assert.equal(app.draft.base,CPInputs.template);
  assert.notEqual(app.submissions[0].requestId,app.submissions[1].requestId);
  assert.equal(app.submissions[0].workflowRunId,app.submissions[1].workflowRunId);
  assert.equal(result.resultCount,2);
});
test('max steps, late frames and mismatched atom identities block handoff',async()=>{
  const app=desktop();
  const watch=app.api.watch;
  app.api.watch=async file=>{const p=await watch(file);p.chunk=p.chunk.replace('GEOMETRY OPTIMIZATION COMPLETED','MAXIMUM NUMBER OF OPTIMIZATION STEPS REACHED');return p;};
  await app.define('geo_energy');const failed=await app.start();
  assert.match(failed.error,/收敛/);assert.equal(app.submissions.length,1);
  const frame=await app.api.watchTrajectory('x'),report={status:'completed',geometryStatus:'converged',step:7,runType:'GEO_OPT'};
  assert.throws(()=>CPWorkflow.finalInput(CPInputs.template,{...frame,steps:[6]},report),/步号/);
  assert.throws(()=>CPWorkflow.finalInput(CPInputs.template,{...frame,text:frame.text.replace('O 1','H 1')},report),/元素/);
  const input=CPInputs.template.replace(/(&COORD\s+)O\s+/,'$1Ox  ').replace('&KIND O','&KIND Ox\n      ELEMENT O')+'\n&FIXED_ATOMS\n LIST 1\n&END FIXED_ATOMS\n';
  const next=CPWorkflow.finalInput(input,frame,report);
  assert.match(next,/Ox 1 2 3/);assert.match(next,/LIST 1/);
});
test('batch budgets, original results, failure verification and targeted retry',async()=>{
  const app=desktop(),history=app.api.history;
  await app.define('convergence');
  await assert.rejects(app.start({maxCores:1}),/核心/);
  const sizes=[];
  app.api.history=async()=>{const out=await history();sizes.push(out.length);if(out[1])out[1].status.state='failed';return out;};
  const result=await app.start({concurrency:3,maxCores:4});assert.equal(result.phase,'failed');
  assert.deepEqual(sizes,[2,3]);assert.equal(app.submissions.length,3);
  const retry=()=>app.StudioTasks.invoke('studio_workflow',{operation:'retry',step:1,item:2},'mcp');
  app.api.history=async()=>[];await assert.rejects(retry(),/核实/);
  app.api.history=history;await retry();const done=await app.start({resume:true});
  assert.equal(done.phase,'done',done.error);assert.equal(app.submissions.length,4);
  assert.equal(app.submissions[1].text,app.submissions[3].text);
  const list=await app.StudioTasks.invoke('studio_workflow',{operation:'results'},'mcp');
  assert.equal(list.rows[1].attempt,2);assert.equal(list.rows[1].previous.length,1);
  assert.equal(list.rows[0].deltaEV,null);
  const csv=await app.StudioTasks.invoke('studio_workflow',{operation:'export',format:'csv'},'mcp');
  assert.match(csv.content,/run4\.out/);assert.match(csv.content,/run1\.out/);
});
test('comparison excludes unverified optimizations and requires references for unlike inputs',()=>{
  const a={id:'A',state:'completed',runType:'GEO_OPT',geometryStatus:'converged',energy:-1,comparisonKey:'a'};
  const b={...a,id:'B',comparisonKey:'b',energy:-.9};
  assert.equal(CPWorkflow.compare([a,b])[1].deltaEV,null);
  assert.equal(CPWorkflow.compare([a,{...b,geometryStatus:'max_steps'}])[1].deltaEV,null);
  const list=CPWorkflow.compare([a,b],{A:{energyHa:0,units:1},B:{energyHa:0,units:1}});
  assert.ok(Math.abs(list[1].deltaEV-2.7211386)<1e-5);
});
test('workflow definition carries explicit resource limits and legacy projects reset to input checks',async()=>{
  const a=desktop(),b=desktop();
  await a.define([{name:'studio_launch',resources:{concurrency:3,maxCores:12},values:[1,2],args:{mpi:'{{variable}}'}}]);
  const exported=await a.StudioTasks.exportDefinition();
  assert.equal(exported[0].resources.maxCores,12);
  await b.StudioTasks.importDefinition(exported,{path:'other.sproj'});
  const report=await b.StudioTasks.invoke('studio_workflow',{operation:'check'},'assistant');
  assert.equal(report.concurrency,3);assert.equal(report.maxCores,12);
  await b.StudioTasks.importDefinition(undefined,{path:'legacy.sproj'});
  const blank=await b.StudioTasks.exportDefinition();
  assert.equal(blank[0].name,'studio_input_get');assert.equal(blank[1].name,'studio_preflight');
  assert.equal(b.StudioTasks.summary().resources.concurrency,1);
  await assert.rejects(b.define([{name:'studio_project',resources:{concurrency:32}}]),/并发/);
  assert.equal((await b.StudioTasks.exportDefinition())[0].name,'studio_input_get');
});
test('project replacement while active is rejected before mutating the working definition',async()=>{
  const app=desktop();let finish;
  const waiting=new Promise(resolve=>{finish=resolve;});
  app.api.history=async()=>{await waiting;return app.jobs;};
  await app.define([{name:'studio_launch'}]);
  await app.StudioTasks.invoke('studio_workflow_run',{},'manual');
  assert.throws(()=>app.StudioTasks.assertCanSwitch(),/停止工作流/);
  await assert.rejects(app.StudioTasks.importDefinition([{name:'studio_project'}],{path:'other.sproj'}),/停止工作流/);
  assert.equal((await app.StudioTasks.exportDefinition())[0].name,'studio_launch');
  finish();
  for(let i=0;i<100&&app.StudioTasks.summary().busy;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(app.StudioTasks.summary().phase,'done');
});
