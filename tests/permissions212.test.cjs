'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHost,access}=require('../automation-host.cjs');
const {tools,coreTools}=require('../mcp-stdio.cjs');
function fixture(t,legacy=false){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-perms-'));
  t.after(async()=>{
        const link=path.join(dir,'project','linked');
        if(fs.existsSync(link))fs.unlinkSync(link);
        await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:160});
      });
  if(legacy)fs.writeFileSync(path.join(dir,'studio-access.json'),'{"mcp":"read","assistant":"read"}');
  const f={dir,h:{},prompts:[],runs:[],yes:false};
  f.host=createHost({app:{getPath:()=>dir},handler:(k,v)=>{f.h[k]=v;},dialog:{
    showMessageBox:async(_,o)=>{f.prompts.push(o.message);return {response:f.yes?1:0};}},
    getWindow(){},terminal:()=>{throw Error('unexpected terminal access');},
    dispatch:async a=>{f.runs.push(a);return f.answer||{ok:true};}});
  f.set=mode=>f.h.automationPermissions({mcp:mode,assistant:mode});
  f.agent=(cwd=dir)=>f.host.agent(new AbortController().signal,()=>{},cwd);
  f.call=(name,args)=>f.host.external({name,args});
  return f;
}
test('MCP core and API are discoverable. Every system operation defaults to approval',async t=>{
  const f=fixture(t);
  assert.equal(coreTools.length,30);
  const available=await f.call('studio_search_api',{});
  assert.equal(available.length,tools.length);
  for(const tool of tools){
    assert.equal((await f.call('studio_describe',{name:tool.name})).name,tool.name);
    if(tool.annotations.openWorldHint)assert.equal(access(tool.name,{}),'system',tool.name);
  }
  for(const [name,args] of [['studio_launch',{}],['studio_stop_job',{file:'mock'}],['studio_configure',{mpi:4}],
      ['studio_preflight',{}],['studio_workflow_run',{resume:true}],['studio_remote',{action:'mkdir',path:'/mock'}],
      ['studio_remote',{action:'disconnect'}],['studio_file',{operation:'list',path:f.dir}]]){
    await assert.rejects(f.call(name,args),/取消/);
    await assert.rejects(f.call('studio_call',{name,args}),/取消/);
    await assert.rejects(f.agent().call('studio_call',{name,args}),/取消/);
    if(name!=='studio_workflow_run')await assert.rejects(f.h.workflowAction(name,args,'manual'),/取消/);
  }
  assert.equal(f.runs.length,0);
  f.yes=true;
  const context={runId:'one',workspace:'test'};
  await f.h.workflowAction('studio_launch',{},'mcp',context);
  assert.equal(f.runs.length,1);
  assert.deepEqual(f.runs[0].workflowContext,context);
});
test('read mode survives upgrade, allows structured queries, rejects side effects and local presets',async t=>{
  const f=fixture(t,true);
  assert.deepEqual(await f.h.automationPermissions(),{assistant:'read',mcp:'read'});
  const agent=f.agent();
  assert.ok(agent.tools.some(t=>t.name==='studio_call'));
  await agent.call('studio_call',{name:'studio_structure_check',args:{indices:[1,2]}});
  await agent.call('studio_viewer',{method:'state'});
  await agent.call('studio_remote',{action:'state'});
  assert.equal(f.runs.length,3);
  for(const [name,args] of [['studio_workflow',{operation:'set',steps:[{}]}],['studio_remote',{action:'disconnect'}],
    ['studio_remote',{action:'mkdir',path:'/mock'}],['studio_appearance',{theme:'iris'}],['studio_launch',{}],
    ['studio_data',{kind:'log',saveTo:path.join(f.dir,'output.log')}]]){
    await assert.rejects(agent.call('studio_call',{name,args}),/仅查看/);
    await assert.rejects(f.call(name,args),/仅查看/);
  }
  assert.throws(()=>f.host.preset({name:'studio_model'}),/仅查看/);
  assert.equal(f.runs.length,3);assert.equal(f.prompts.length,0);
});
test('export approval binds operation, destination and overwrite; existing files survive denial',async t=>{
  const f=fixture(t),file=path.join(f.dir,'data.json'),other=path.join(f.dir,'unapproved');
  const data={kind:'series',saveTo:file};
  const output=(p,overwrite=false)=>({_saveTo:{targetPath:p,overwrite,content:'qa'}});
  f.answer=output(file);
  await assert.rejects(f.call('studio_data',data),/取消/);
  assert.ok(!fs.existsSync(file));f.yes=true;
  for(const bad of [output(other),output(file,true)]){
    f.answer=bad;await assert.rejects(f.call('studio_data',data),/不一致/);
  }
  f.answer=output(other);await assert.rejects(f.call('studio_inspect',{}),/不一致/);
  assert.ok(!fs.existsSync(other));f.answer=output(file);
  await f.call('studio_data',data);
  assert.equal(fs.readFileSync(file,'utf8'),'qa');f.answer=output(file);
  await assert.rejects(f.call('studio_data',data),/EEXIST/);
});
test('approved local files follow the active directory and canonical path, not the home directory',async t=>{
  const f=fixture(t);const child=path.join(f.dir,'project'),outside=path.join(f.dir,'outside.txt');
  fs.mkdirSync(child);fs.writeFileSync(outside,'fixture');fs.writeFileSync(path.join(child,'ok'),'ok');
  const dangling=path.join(child,'linked');
  fs.symlinkSync(f.dir,dangling,process.platform==='win32'?'junction':'dir');
  assert.equal(f.agent('').coding,false);
  await f.set('read');
  const a=f.agent(child);
  assert.equal(await a.authorize('read',{path:'ok'}),fs.realpathSync(path.join(child,'ok')));
  for(const name of ['read','ls','find','grep']){
    for(const p of [outside,'../outside.txt',path.join(dangling,'outside.txt')])
      await assert.rejects(a.authorize(name,{path:p}),/仅查看/);
  }
  assert.equal(f.prompts.length,0);await f.set('ask');
  await assert.rejects(f.agent(child).authorize('read',{path:outside}),/取消/);
  assert.equal(f.prompts.length,1);
  f.yes=true;await f.set('full');
  assert.equal(await f.agent(child).authorize('read',{path:outside}),fs.realpathSync(outside));
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.dir,'automation-permissions.json'))).assistant,'ask');
  await f.set('read');await assert.rejects(a.authorize('bash',{command:'mock'}),/仅查看/);
});
