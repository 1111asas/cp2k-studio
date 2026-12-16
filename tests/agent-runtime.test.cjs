'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const AI=require('../ai.cjs');
const messages=[{role:'system',content:'仅用提供的上下文。'},{role:'user',content:'分析告警。'}];
const workspace={diagnostics:{warnings:[{message:'hit max_cache'}]},structure:{atoms:24},parameters:{solver:'OT'},curves:{temperature:{tail:[[1,298]]}}};
async function service(t,protocol,respond){
  const requests=[];
  const server=http.createServer(async(req,res)=>{
    const data=[];for await(const part of req)data.push(part);
    const body=JSON.parse(Buffer.concat(data));
    requests.push({path:req.url,headers:req.headers,body});
    const result=respond(body,requests.length);
    res.writeHead(result.statusCode||200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(result.json||result));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const url='http://127.0.0.1:'+server.address().port+'/proxy/'+protocol+'?region=test';
  const item={name:'mock',model:'sample-model',protocol,id:'mock',url};
  const prefs={ai:item,aiProfiles:[item]};
  const call=(ctx=workspace)=>AI.sendFromPrefs(prefs,{}, {profileId:item.id,protocol,url,model:item.model,agent:true,workspace:ctx,messages},AbortSignal.timeout(6000));
  return {call,requests};
}
test('SDK Chat Completions receives only the selected endpoint and returns diagnostic evidence to the model',async t=>{
  const {call,requests}=await service(t,'chat',(_,n)=>({choices:[{message:n===1?{role:'assistant',content:null,tool_calls:[
    {id:'call1',type:'function',function:{name:'read_diagnostics',arguments:'{}'}},
    {id:'call2',type:'function',function:{name:'read_structure',arguments:'{}'}}]}:{role:'assistant',content:'完成'},finish_reason:n===1?'tool_calls':'stop'}]}));
  const answer=await call();
  assert.equal(answer.text,'完成');assert.equal(answer.mode,'agent');assert.equal(requests.length,2);
  assert.deepEqual(answer.used.sort(),['read_diagnostics','read_structure']);
  assert.equal(requests[0].path,'/proxy/chat/chat/completions?region=test');assert.equal(requests[0].headers.authorization,undefined);
  assert.ok(!requests[0].body.tools.some(t=>/shell|launch|exec|open_file/.test(t.function.name)));
  assert.match(JSON.stringify(requests[1].body.messages),/hit max_cache/);
  assert.match(JSON.stringify(requests[1].body.messages),/24/);
});
test('a proxy rejecting tools retries once with the same opt-in summary',async t=>{
  const {call,requests}=await service(t,'chat',(b,n)=>n===1?{statusCode:400,json:{error:{message:'tools are not supported'}}}:{choices:[{message:{content:'summary only'}}]});
  const result=await call();
  assert.equal(result.mode,'summary');assert.equal(result.text,'summary only');assert.equal(requests.length,2);
  assert.equal(requests[1].body.tools,undefined);assert.match(JSON.stringify(requests[1].body.messages),/hit max_cache/);
});
test('without attached data no read tools or calculation records reach the service, no credentials inferred',async t=>{
  const {call,requests}=await service(t,'chat',()=>({choices:[{message:{content:'ok'}}]}));
  assert.equal((await call(null)).text,'ok');
  assert.ok(!requests[0].body.tools?.length);assert.doesNotMatch(JSON.stringify(requests[0].body),/max_cache/);
});
test('Anthropic Messages uses the selected URL and typed text reply',async t=>{
  const {call,requests}=await service(t,'anthropic',()=>({type:'message',id:'msg_1',role:'assistant',model:'sample-model',content:[{type:'text',text:'ok'}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:12,output_tokens:1}}));
  assert.equal((await call()).text,'ok');assert.equal(requests[0].path,'/proxy/anthropic/messages?region=test');
  assert.equal(requests[0].headers['x-api-key'],undefined);assert.ok(requests[0].body.tools.some(t=>t.name==='read_structure'));
});
test('Responses does not store results and keeps the custom endpoint',async t=>{
  const {call,requests}=await service(t,'responses',()=>({id:'resp_1',object:'response',created_at:1770000000,status:'completed',model:'sample-model',error:null,output:[{type:'message',id:'msg_1',role:'assistant',status:'completed',content:[{type:'output_text',text:'ok',annotations:[]}]}],usage:{input_tokens:15,output_tokens:1,total_tokens:16}}));
  assert.equal((await call()).text,'ok');assert.equal(requests[0].path,'/proxy/responses?region=test');assert.equal(requests[0].body.store,false);
});
test('Ollama chat converts tool results into a named native response',async t=>{
  const {call,requests}=await service(t,'ollama',(b,n)=>({done:true,message:n===1?{role:'assistant',content:'',tool_calls:[{function:{name:'read_curves',arguments:{}}}]}:{role:'assistant',content:'ok'}}));
  assert.equal((await call()).text,'ok');assert.equal(requests.length,2);assert.equal(requests[0].body.stream,false);
  assert.equal(requests[0].path,'/proxy/ollama/api/chat?region=test');
  const output=requests[1].body.messages.find(m=>m.role==='tool');assert.equal(output.tool_name,'read_curves');assert.match(output.content,/298/);
});
test('a rejected API key never falls back to another call or echoes the response body',async t=>{
  const {call,requests}=await service(t,'chat',()=>({statusCode:401,json:{error:{message:'secret from remote'}}}));
  await assert.rejects(call(),err=>/401/.test(err.message)&&!err.message.includes('secret'));
  assert.equal(requests.length,1);
});
test('legacy Studio tool text is resolved once against the snapshot without routing views',async t=>{
  const {call,requests}=await service(t,'chat',(_,n)=>({choices:[{message:{content:n===1?JSON.stringify({studioTool:'studio_view',args:{view:'structure'}}):'结构有 24 个原子。'}}]}));
  const out=await call();
  assert.deepEqual(out.used,['read_structure']);assert.match(out.text,/24/);
  assert.equal(requests.length,2);assert.match(JSON.stringify(requests[1].body),/24/);
  assert.doesNotMatch(JSON.stringify(requests[1].body),/hit max_cache/);
});
test('the model can read curve statistics and complete a response without a second user message',async t=>{
  const {call,requests}=await service(t,'chat',(_,n)=>({choices:[{message:n===1?{role:'assistant',content:null,tool_calls:[
    {id:'curve_stats',type:'function',function:{name:'read_analysis',arguments:'{}'}}]}:{role:'assistant',content:'平均温度 301 K'},finish_reason:n===1?'tool_calls':'stop'}]}));
  const answer=await call({...workspace,analysis:{curves:{temperature:{all:{mean:301}}}}});
  assert.equal(answer.text,'平均温度 301 K');assert.deepEqual(answer.used,['read_analysis']);
  assert.match(JSON.stringify(requests[1].body),/301/);
});
