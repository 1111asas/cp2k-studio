'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const CPWorkflow=require('../domain/workflow21.js'),{tools}=require('../mcp-stdio.cjs');
const code=name=>fs.readFileSync(require.resolve('../app/'+name+'.js'),'utf8');
function harness(){
  const stub={classList:{toggle(){}},lastChild:{},replaceChildren(){},append(){},setAttribute(){}};
  const c={crypto,structuredClone,CPWorkflow:{...CPWorkflow,execute:(s,f,h)=>CPWorkflow.execute(s,f,{...h,interval:0})},
    page:'overview',project:{title:'Untitled',files:[]},jobId:0,source:null,sheet:null,scanResult:null,
    localStorage:{getItem:()=>null,setItem(){}},document:{createElement:()=>({}),body:stub},$:()=>stub,
    setTimeout,paintNoScan(){},show(){},icon:()=>'',icons(){},paintTable(){},paintLibrary(){},paintStatus(){},esc:String,toast(){},displayError:e=>e.message,
    draft:{config:{project:'QA',runType:'ENERGY'},dirty:true},settings:{mpi:2,omp:1},
    taskDocument:()=>null,readDraft:()=>({text:'sample',errors:[]}),rememberRaw(){},recentTab:false,
    StudioModeling:{archive(){return {};},transfer(){}},observe(){},api:{},submissions:0,polls:0};
  c.window=c;
  vm.createContext(c);
  for(const name of ['remote','workspace21','automation21'])vm.runInContext(code(name),c);
  vm.runInContext("StudioRemote.setState({connected:true,active:{id:'qa',host:'offline'}})",c);
  const job={project:'QA',file:'output.log',remoteId:'qa',remoteJobId:'1234',remoteDir:'/case'};
  c.api={
    automationCatalog:async()=>tools,preflight:async()=>({errors:[]}),saveProject:async({saveTo})=>saveTo,
    launch:async()=>{c.submissions++;return job;},
    history:async()=>{c.polls++;return [{...job,status:{state:'completed'}}];},
    workflowAction:(name,args,origin,workflowContext)=>c.StudioAPI.dispatch(name,args,origin,{workflowContext})
  };
  c.configure=steps=>c.StudioTasks.invoke('studio_workflow',{operation:'set',steps},'mcp');
  c.start=async(resume=false)=>{
    await c.StudioTasks.invoke('studio_workflow_run',{resume},'mcp');
    for(let i=0;i<120&&c.StudioTasks.summary().busy;i++)await new Promise(resolve=>setTimeout(resolve,5));
    const r=c.StudioTasks.summary();
    assert.equal(r.busy,false);return r;
  };
  return c;
}
test('remote workflow keeps identity during save and follow, then polls the submitted JobID',async()=>{
  const c=harness(),key=CPWorkflow.workspace(c.project);
  await c.configure([{name:'studio_project_save',args:{path:'test.proj'}},{name:'studio_launch'},{name:'studio_project'}]);
  const result=await c.start();
  assert.equal(result.phase,'done',result.error);assert.equal(c.submissions,1);assert.equal(c.polls,1);
  assert.equal(c.project.remoteId,'qa');assert.equal(CPWorkflow.workspace(c.project),key);
  assert.equal(result.rows.length,3);assert.equal(result.lastFile,'output.log');
});
test('resuming an interrupted poll does not resubmit the same job, nor accept a different JobID',async()=>{
  const c=harness(),history=c.api.history;
  c.api.history=async()=>[{file:'output.log',remoteJobId:'5678',status:'completed'}];
  await c.configure([{name:'studio_launch'},{name:'studio_project'}]);
  const failed=await c.start();
  assert.equal(failed.phase,'failed');assert.equal(failed.canResume,true);assert.equal(failed.pendingJobId,'1234');
  await assert.rejects(c.start(),/重复提交/);
  c.api.history=history;
  const done=await c.start(true);
  assert.equal(done.phase,'done',done.error);assert.equal(c.submissions,1);
  await assert.rejects(c.start(true),/没有可继续/);
});
test('a different project between approval and dispatch prevents launch',async()=>{
  const c=harness(),invoke=c.api.workflowAction;
  c.api.workflowAction=(...args)=>{c.project={...c.project};return invoke(...args);};
  await c.configure([{name:'studio_launch'}]);
  const r=await c.start();
  assert.equal(r.phase,'failed');assert.match(r.error,/工作区已切换/);assert.equal(c.submissions,0);
});
test('stale preflight, cancelled queued operations and ambiguous scheduler responses do not replay',async()=>{
  const c=harness(),controller=new AbortController();
  const queued=c.StudioAPI.dispatch('studio_launch',{},'assistant',{signal:controller.signal});
  controller.abort();await assert.rejects(queued);assert.equal(c.submissions,0);
  c.api.preflight=async()=>{c.project={...c.project};return {errors:[]};};
  await assert.rejects(c.StudioAPI.dispatch('studio_launch',{},'assistant'),/目标已更改/);
  assert.equal(c.submissions,0);
  const checkpoint={next:0,data:{},states:{}},steps=CPWorkflow.prepare([{name:'studio_launch'}],tools);
  let calls=0;
  const run=()=>CPWorkflow.execute(steps,async()=>{calls++;throw Error('lost response');},{checkpoint});
  await assert.rejects(run(),/lost response/);await assert.rejects(run(),/禁止自动重复/);assert.equal(calls,1);
});
test('both RDF windows survive export and have a bounded comparison preview',async()=>{
  const c=harness();
  c.trajectory={file:'a.xyz'};
  const window=(start)=>({frames:3,range:{first:start,last:start+2,stride:1},points:Array.from({length:55},(_,i)=>({x:i,y:i+start}))});
  c.StudioScience={run:async()=>({...window(1),comparison:window(7)})};
  const out=await c.StudioAPI.dispatch('studio_trajectory',{mode:'rdf',compareFrames:3,saveTo:'/tmp/qa.json'},'mcp');
  const full=JSON.parse(out._saveTo.content);
  assert.equal(out._saveTo.overwrite,false);assert.equal(out._saveTo.targetPath,'/tmp/qa.json');
  assert.equal(out.preview.length+out.comparison.preview.length,40);
  assert.deepEqual(full.points,window(1).points);assert.deepEqual(full.comparison.points,window(7).points);
  assert.equal(full.comparison.range.last,9);
  await assert.rejects(c.StudioAPI.dispatch('studio_trajectory',{saveTo:'/tmp/qa.json'},'mcp'),/分析类型/);
  await assert.rejects(c.StudioAPI.dispatch('studio_data',{kind:'log',saveTo:''},'mcp'),/非空/);
  c.assistantParameters=async()=>({param:7});c.turnContext=()=>({analysis:{stat:1},diagnostics:{errors:[]}});c.shareableContext=v=>v;
  for(const kind of ['analysis','diagnostics','parameters']){
    const out=await c.StudioAPI.dispatch('studio_data',{kind,saveTo:'/tmp/qa.json',overwrite:true},'mcp');
    assert.equal(out._saveTo.overwrite,true);
    assert.deepEqual(JSON.parse(out._saveTo.content),kind==='parameters'?{param:7}:c.turnContext()[kind]);
  }
});
