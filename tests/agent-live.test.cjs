'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const AI=require('../ai.cjs');
const tool={name:'live_write',description:'Change a test property',inputSchema:{type:'object',properties:{value:{type:'integer'}},required:['value'],additionalProperties:false}};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAqhZ7egAAAAASUVORK5CYII=';
const chat=(content,tool_calls)=>({choices:[{message:{role:'assistant',content,tool_calls},finish_reason:tool_calls?'tool_calls':'stop'}]});
const callFor=n=>({id:'tool_'+n,type:'function',function:{name:tool.name,arguments:JSON.stringify({value:n})}});
const response=output=>({id:'resp_1',object:'response',created_at:1770000000,status:'completed',model:'test',error:null,output,
  usage:{input_tokens:15,output_tokens:1,total_tokens:16}});
const responsesText=text=>response([{type:'message',id:'msg_1',role:'assistant',status:'completed',content:[{type:'output_text',text,annotations:[]}]}]);
async function exercise(t,{protocol='chat',respond,execute,content='完成任务',signal,interactive=true,tools=[tool],steer}){
  const requests=[],events=[],calls=[];
  const server=http.createServer(async(req,res)=>{
    const bytes=[];for await(const chunk of req)bytes.push(chunk);
    const value=JSON.parse(Buffer.concat(bytes));requests.push(value);
    const reply=respond(value,requests.length,res);
    if(!reply)return;
    res.writeHead(reply.code||200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(reply.body||reply));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  const item={id:'sample',name:'test',model:'test',protocol,url:'http://127.0.0.1:'+server.address().port};
  const messages=[{role:'system',content:'协助工作。'},{role:'user',content}];
  const bridge={tools,steer,event:data=>events.push(data),call:async(name,args)=>{
    calls.push({name,args});return execute?execute(args):{ok:true,updated:args.value};
  }};
  const result=await AI.sendFromPrefs({ai:item,aiProfiles:[item]},{},{agent:true,interactive,messages},signal||AbortSignal.timeout(10000),bridge);
  return {result,calls,events,requests};
}
test('Pi invokes live Studio tools beyond four steps and passes real results back to the model',async t=>{
  const {result,calls,events,requests}=await exercise(t,{respond:(_,n)=>n<=5?chat(null,[callFor(n)]):chat('已完成')});
  assert.equal(result.engine,'pi');assert.equal(result.text,'已完成');
  assert.equal(requests.length,6);assert.equal(calls.length,5);
  assert.deepEqual(calls.map(c=>c.args.value),[1,2,3,4,5]);
  assert.equal(events.filter(e=>e.type==='tool-start').length,5);
  assert.equal(events.filter(e=>e.type==='tool-end'&&e.ok).length,5);
  assert.equal(requests[0].tools[0].function.name,tool.name);
  assert.match(requests.at(-1).messages.at(-1).content,/"updated":5/);
  assert.equal(requests.at(-1).messages.at(-1).tool_call_id,'tool_5');
});
test('Pi serializes writes, propagates operation failures and can correct model arguments',async t=>{
  const {result,calls,events,requests}=await exercise(t,{respond:(_,n)=>n===1?chat(null,[callFor('invalid'),callFor(2)]):n===2?chat(null,[callFor(3)]):chat('更正成功'),
    execute:args=>{if(args.value===2)throw Error('Value rejected');return {ok:true};}});
  assert.deepEqual(calls.map(c=>c.args.value),[2,3]);assert.equal(requests.length,3);
  assert.ok(events.find(e=>e.type==='tool-end'&&e.error==='Value rejected'));
  assert.match(JSON.stringify(requests[1].messages),/Value rejected/);
  assert.deepEqual(result.steps.map(s=>s.ok),[false,false,true]);
});
test('Responses supports image-only input, live tools, output IDs and non-stored requests',async t=>{
  const {result,requests}=await exercise(t,{protocol:'responses',content:[{type:'image',image:png}],respond:(_,n)=>n===1?
    response([{type:'function_call',name:tool.name,id:'fc_sample',call_id:'call_response',arguments:'{"value":42}',status:'completed'}]):responsesText('完成')});
  assert.equal(requests.length,2);assert.equal(result.text,'完成');
  assert.equal(requests[0].store,false);
  assert.equal(requests[0].input.find(m=>m.role==='user').content[0].image_url,png);
  assert.equal(requests[1].input.find(m=>m.type==='function_call_output').call_id,'call_response');
  assert.match(JSON.stringify(requests[1].input),/updated/);
});
for(const protocol of ['chat','anthropic','ollama'])test('Pi sends image and text via '+protocol,async t=>{
  const reply=protocol==='chat'?chat('ok'):protocol==='ollama'?{done:true,message:{role:'assistant',content:'ok'}}:
    {type:'message',id:'msg_1',role:'assistant',model:'test',content:[{type:'text',text:'ok'}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:12,output_tokens:1}};
  const {result,requests}=await exercise(t,{protocol,content:[{type:'text',text:'请查看'},{type:'image',image:png}],respond:()=>reply});
  const user=requests[0].messages.find(m=>m.role==='user');
  assert.equal(result.text,'ok');assert.equal(requests.length,1);
  assert.match(JSON.stringify(user),/请查看/);
  if(protocol==='chat')assert.equal(user.content.find(c=>c.type==='image_url').image_url.url,png);
  if(protocol==='anthropic')assert.equal(user.content.find(c=>c.type==='image').source.data,png.split(',')[1]);
  if(protocol==='ollama')assert.equal(user.images[0],png.split(',')[1]);
});
test('streaming Chat Completions forwards deltas in order',async t=>{
  const {result,events}=await exercise(t,{respond:(_,n,res)=>{
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    for(const text of ['第','一步'])res.write('data: '+JSON.stringify({choices:[{index:0,delta:{content:text},finish_reason:null}]})+'\n\n');
    res.end('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }});
  assert.deepEqual(events.filter(e=>e.type==='text-delta').map(e=>e.text),['第','一步']);
  assert.equal(result.text,'第一步');
});
test('a rejected provider reports unsupported tools or images and never sends text-only fallback',async t=>{
  const respond=()=>({code:400,body:{error:{message:'tools not supported'}}});
  await assert.rejects(exercise(t,{respond}),/工具/);
  await assert.rejects(exercise(t,{respond,content:[{type:'image',image:png}]}),/图片/);
  await assert.rejects(exercise(t,{respond,content:[{type:'image',image:'https://example.invalid/fake.png'}]}),/附件/);
});
test('cancelling a running sequence prevents later actions',async t=>{
  const ctrl=new AbortController();let called=0;
  await assert.rejects(exercise(t,{signal:ctrl.signal,respond:()=>chat(null,[callFor(1),callFor(2)]),
    execute:()=>{called++;ctrl.abort();}}),err=>err.name==='AbortError');
  assert.equal(called,1);
});
test('chat only does not expose a supplied bridge, even when a prompt requests execution',async t=>{
  const {requests,calls}=await exercise(t,{interactive:false,respond:()=>chat('ok')});
  assert.equal(requests[0].tools,undefined);assert.deepEqual(calls,[]);
});
test('a no-stream gateway can complete a streamed request without replaying a successful operation',async t=>{
  const {result,calls,requests}=await exercise(t,{respond:(body,n)=>body.stream?
    {code:400,body:{error:{message:'streaming is not supported'}}}:n===2?chat(null,[callFor(1)]):chat('ok')});
  assert.equal(result.text,'ok');assert.equal(requests.length,3);assert.equal(calls.length,1);
});
test('steering enters the same conversation before the next model call',async t=>{
  let queued=null;
  const {requests}=await exercise(t,{execute:()=>{queued='测试中途调整';return {ok:true};},
    steer:()=>{const content=queued;queued=null;return content?[{role:'user',content,timestamp:Date.now()}]:[];},
    respond:(_,n)=>n===1?chat(null,[callFor(1)]):chat('ok')});
  assert.equal(requests[1].messages.at(-1).content,'测试中途调整');
});
test('model sees Studio viewer output as image bytes, never base64 text in tool results',async t=>{
  const tools=[{...tool,name:'studio_viewer',inputSchema:{type:'object',properties:{method:{type:'string'}}}}];
  const {requests}=await exercise(t,{tools,execute:()=>({png}),respond:(_,n)=>n===1?
    chat(null,[{type:'function',id:'shot_1',function:{name:'studio_viewer',arguments:'{"method":"image"}'}}]):chat('ok')});
  const messages=requests[1].messages;
  assert.equal(messages.at(-1).content.find(p=>p.type==='image_url').image_url.url,png);
  assert.doesNotMatch(messages.find(m=>m.role==='tool').content,/base64/);
});
