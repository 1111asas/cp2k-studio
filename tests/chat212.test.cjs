// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {openStore}=require('../history-store.cjs');
const workspace=require('../domain/chat-workspace.js');
const {sendFromPrefs}=require('../ai.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const profile={id:'qa',protocol:'chat',name:'local mock',model:'mock',url:'http://127.0.0.1:1/v1',reasoning:'high'};
const entries=[{role:'user',content:'workspace test'},{role:'assistant',content:'ok'}];
test('workspace selection follows actual files, distinguishes SSH from local mirrors and handles drive roots',()=>{
  assert.deepEqual(workspace.target(),{cwd:'',workspace:''});
  assert.equal(workspace.target({project:{path:'D:\\a\\b.ext'}}).cwd,'D:\\a');
  assert.equal(workspace.target({draft:{file:'D:\\job.inp'}}).cwd,'D:\\');
  assert.equal(workspace.target({source:{dir:'Q:\\open'}}).cwd,'Q:\\open');
  assert.equal(workspace.target({project:{dir:'D:\\old'},draft:{dir:'D:\\new',newStandalone:true}}).cwd,'D:\\new');
  const remote=workspace.target({source:{remoteId:'alpha',remotePath:'/cluster/job/out',dir:'D:\\mirror'}});
  assert.deepEqual(remote,{cwd:'',workspace:'ssh://alpha/cluster/job'});
  assert.notEqual(workspace.target({server:{id:'beta'}}).workspace,remote.workspace);
  assert.equal(workspace.normalize('C:/folder/A/'),workspace.normalize('c:\\folder\\a'));
  assert.notEqual(workspace.normalize('\\\\wsl.localhost\\Ubuntu\\A'),workspace.normalize('\\\\wsl.localhost\\Ubuntu\\a'));
  assert.equal(workspace.normalize('\\\\wsl$\\Ubuntu\\data'),workspace.normalize('\\\\wsl.localhost\\ubuntu\\data'));
});
test('history migration preserves unscoped messages, isolates searches and rejects a changed workspace on save',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-history-check-'));
  const file=path.join(dir,'history.db');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const legacy=new DatabaseSync(file);
  legacy.exec('CREATE TABLE threads (id TEXT PRIMARY KEY,revision INTEGER NOT NULL,updated INTEGER NOT NULL,title TEXT NOT NULL,provider TEXT NOT NULL,service TEXT NOT NULL,data TEXT NOT NULL)');
  legacy.prepare('INSERT INTO threads VALUES(?,1,1,?,?,?,?)').run('old','saved','local','old',JSON.stringify(entries));
  legacy.close();
  const db=openStore(file);
  try{
    assert.equal(db.load({id:'old',profile}).entries[0].content,'workspace test');
    const a=db.save({profile,entries,workspace:'D:/alpha/'});
    const b=db.save({profile,entries,workspace:'D:/bravo'});
    assert.equal(db.list().length,3);
    for(const query of ['','workspace']){
      assert.deepEqual(db.list({query,workspace:''}).map(r=>r.id),['old']);
      assert.deepEqual(db.list({query,workspace:'d:\\alpha'}).map(r=>r.id),[a.id]);
      assert.deepEqual(db.list({query,workspace:'D:/Bravo/'}).map(r=>r.id),[b.id]);
    }
    assert.throws(()=>db.save({...a,profile,entries,workspace:'D:/bravo'}),/目录/);
    assert.equal(db.save({...a,profile,entries,workspace:'d:\\ALPHA'}).revision,2);
  }finally{db.close();}
});
const replies={
  chat:{choices:[{message:{role:'assistant',content:'ok'},finish_reason:'stop'}]},
  anthropic:{type:'message',id:'msg_1',role:'assistant',model:'mock',content:[{type:'text',text:'ok'}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:9,output_tokens:1}},
  responses:{id:'resp_1',object:'response',created_at:1770000000,status:'completed',model:'mock',error:null,
    output:[{type:'message',role:'assistant',id:'msg_1',status:'completed',content:[{type:'output_text',text:'ok',annotations:[]}]}],
    usage:{input_tokens:9,output_tokens:1,total_tokens:10}}
};
function mock(t,protocol,respond){
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.match(String(url),/^http:\/\/127\.0\.0\.1:1\//);
    const body=JSON.parse(init.body);
    requests.push(body);return respond(body,requests.length);
  });
  const item={...profile,protocol};
  const bridge={tools:[{name:'inspect_test',description:'test',inputSchema:{type:'object',properties:{}}}],call:()=>assert.fail('unexpected tool call')};
  const ask=(options={})=>sendFromPrefs({ai:item,aiProfiles:[item]},{},{agent:true,interactive:true,
    messages:[{role:'system',content:'QA'},entries[0]],...options},AbortSignal.timeout(5000),bridge);
  return {requests,ask};
}
for(const [protocol,field] of Object.entries({chat:'reasoning_effort',responses:'reasoning.effort',anthropic:'thinking'})){
  for(const interactive of [false,true])test(protocol+' '+(interactive?'agent':'chat')+' strips rejected effort once, retaining all other fields',async t=>{
    const {ask,requests}=mock(t,protocol,(_,n)=>n===1?Response.json({error:{message:'Unsupported parameter: '+field}},{status:400}):Response.json(replies[protocol]));
    assert.equal((await ask({interactive})).text,'ok');
    assert.equal(requests.length,2);
    const [first,last]=requests;
    if(protocol==='chat')assert.equal(first.reasoning_effort,'high');
    if(protocol==='responses')assert.equal(first.reasoning.effort,'high');
    if(protocol==='anthropic'){
      assert.equal(first.thinking.budget_tokens,12288);
      assert.equal(first.max_tokens-last.max_tokens,12288);
    }
    for(const k of ['reasoning_effort','reasoning','thinking'])assert.ok(!(k in last));
    assert.deepEqual(first.tools,last.tools);
    assert.deepEqual(first.input||first.messages,last.input||last.messages);
    assert.equal(first.stream,last.stream);
  });
}
test('stream fallback and reasoning fallback compose without replaying prior rejected parameters',async t=>{
  const {ask,requests}=mock(t,'chat',(body,n)=>n===1?Response.json({error:{message:'streaming is not supported'}},{status:400}):
    n===2?Response.json({error:{message:'reasoning_effort unsupported'}},{status:422}):Response.json(replies.chat));
  assert.equal((await ask({reasoning:'low'})).text,'ok');
  assert.deepEqual(requests.map(x=>[x.stream,x.reasoning_effort]),[[true,'low'],[false,'low'],[false,undefined]]);
});
test('unrelated model errors are not retried or reported as disabled tools',async t=>{
  const {ask,requests}=mock(t,'chat',()=>Response.json({error:{message:'unsupported parameter: temperature'}},{status:400}));
  await assert.rejects(ask(),/HTTP 400/);assert.equal(requests.length,1);
});
test('explicit default sends no effort, including legacy text-only requests',async t=>{
  const {ask,requests}=mock(t,'chat',()=>Response.json(replies.chat));
  await ask({reasoning:''});await ask({reasoning:'',agent:false});
  assert.ok(requests.every(r=>!('reasoning_effort' in r)));
});
