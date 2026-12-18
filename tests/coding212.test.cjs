'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {runAgent}=require('../.build/assistant/agent-runtime.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHost}=require('../automation-host.cjs');

// No model provider, live Studio instance or real profile is used.
async function fixture(t,mode='read'){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-coding-'));
  t.after(()=>fs.promises.rm(dir,{recursive:true,force:true,maxRetries:15,retryDelay:150}));
  const root=path.join(dir,'local');fs.mkdirSync(root);
  const events=[],h={};
  const host=createHost({app:{getPath:()=>dir},handler:(k,v)=>{h[k]=v;},
    dialog:{showMessageBox:async()=>({response:1})},getWindow(){},dispatch:async()=>({})});
  await h.automationPermissions({assistant:mode});
  const signal=AbortSignal.timeout(12000);
  const ask=async(name,args,cwd=root)=>{
    const requests=[];
    const bridge=host.agent(signal,e=>events.push(e),cwd);
    const old=global.fetch;
    global.fetch=async (_,init)=>{
      const req=JSON.parse(init.body);requests.push(req);
      const message=requests.length===1?{role:'assistant',content:null,tool_calls:[{id:'test',type:'function',function:{name,arguments:JSON.stringify(args)}}]}:{role:'assistant',content:'done'};
      return Response.json({choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]});
    };
    try{
      const r=await runAgent({profile:{protocol:'chat',model:'qa'},endpoint:'http://127.0.0.1:1',key:'',bridge,signal,
        messages:[{role:'system',content:'QA'},{role:'user',content:'test'}]});
      return {step:r.steps[0],result:requests[1]?.messages.find(m=>m.role==='tool')?.content};
    }finally{global.fetch=old;}
  };
  return {root,dir,ask};
}
test('bundled Pi constrains files to an authorized directory, and warns for skipped and large files',async t=>{
  const {root,dir,ask}=await fixture(t);
  fs.writeFileSync(path.join(root,'text.md'),'inside');
  fs.writeFileSync(path.join(dir,'outside.txt'),'PRIVATE_FIXTURE');
  fs.writeFileSync(path.join(root,'oversized'),'x'.repeat(4*1024*1024+1));
  fs.mkdirSync(path.join(root,'node_modules'));
  const r=await ask('read',{path:'text.md'});assert.ok(r.step.ok);assert.match(r.result,/inside/);
  for(const [name,extra] of [['read',{}],['ls',{}],['grep',{pattern:'X'}],['find',{pattern:'*'}]]){
    const bad=await ask(name,{path:name==='read'?'../outside.txt':'..',...extra});
    assert.equal(bad.step.ok,false);assert.doesNotMatch(bad.result,/PRIVATE_FIXTURE/);
  }
  const grep=await ask('grep',{pattern:'inside'});
  assert.match(grep.result,/text\.md/);assert.match(grep.result,/搜索范围不完整/);
  const find=await ask('find',{pattern:'*.md'});
  assert.match(find.result,/text\.md/);assert.match(find.result,/搜索范围不完整/);
});
test('bundled shell reports an actual background PID and handles failed starts',async t=>{
  const {root,ask}=await fixture(t,'ask');
  const windows=process.platform==='win32';
  const shell=windows?'powershell':'bash';
  const started=await ask(shell,{command:windows?'exit 0':'exit 0',background:true});
  assert.equal(started.step.ok,true,JSON.stringify(started));
  const out=JSON.parse(started.result);assert.ok(out.pid>0);assert.equal(out.state,'started');
  for(let i=0;i<100;i++){
        try{process.kill(out.pid,0);}catch{break;}
        await new Promise(resolve=>setTimeout(resolve,60));
      }
      const missing=await ask(shell,{command:'exit 0',background:true},path.join(root,'removed'));
  assert.equal(missing.step.ok,false);
});
