'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {findCodex,findCodexAsync,runCodex}=require('../codex-agent.cjs');

const messages=[{role:'system',content:'分析工作台数据'},{role:'user',content:'先看收敛'},{role:'assistant',content:'已查看'},{role:'user',content:'现在有几帧？'}];
function mockCLI(t,reply){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cp2k-cli-mock-')),before=process.env.PATH;
  const exe=path.join(dir,process.platform==='win32'?'codex.exe':'codex');
  fs.writeFileSync(exe,'mock',{mode:0o755});process.env.PATH=dir;
  t.after(()=>{process.env.PATH=before;fs.rmSync(dir,{recursive:true,force:true});});
  assert.equal(findCodex(),exe);
  const calls=[];
  t.mock.method(cp,'spawn',(file,args,options)=>{
    const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});
    const call={file,args,options,input:'',killed:false,orig:fs.readdirSync(options.cwd)};
    calls.push(call);
    function exit(code){
      child.stdout.end();child.stderr.end();
      setImmediate(()=>child.emit('close',code));
    }
    child.kill=()=>{call.killed=true;exit(null);};
    child.stdin.setEncoding('utf8');
    child.stdin.on('data',chunk=>{call.input+=chunk;});
    child.stdin.on('end',()=>reply(child,exit));
    return child;
  });
  return {calls,exe};
}
function success(child,exit){
  for(const event of [
    {type:'thread.started',thread_id:'hidden'},
    {type:'item.completed',item:{type:'agent_message',text:'正在看记录'}},
    {type:'item.completed',item:{type:'reasoning',text:'不要输出'}},
    {type:'item.completed',item:{type:'agent_message',text:'共有 38 帧。'}},
    {type:'turn.completed'}
  ]){
    const data=Buffer.from(JSON.stringify(event)+'\n');
    child.stdout.write(data.subarray(0,data.length-5));child.stdout.write(data.subarray(data.length-5));
  }
  exit(0);
}
test('Codex receives only chat and the shared snapshot over stdin in an empty read-only workspace',async t=>{
  const {calls,exe}=mockCLI(t,success);
  assert.equal(await findCodexAsync(),exe);
  const workspace={diagnostics:{step:12},structure:{frames:38},analysis:{mean:8.5},parameters:{solver:'OT'},curves:{temperature:{count:30}},
    file:'never-send-path',logText:'never-send-raw',apiKey:'never-send-auth'};
  const result=await runCodex({messages,workspace,model:'gpt-5.4'});
  assert.deepEqual(result,{text:'共有 38 帧。',mode:'codex',used:[]});
  const {file,args,options,input,orig}=calls[0];
  assert.equal(file,exe);assert.deepEqual(orig,[]);assert.equal(fs.existsSync(options.cwd),false);
  assert.equal(options.shell,false);assert.equal(options.windowsHide,true);
  assert.equal(args[0],'exec');assert.equal(args.at(-1),'-');
  assert.ok(args.includes('--ignore-user-config')&&args.includes('--ephemeral')&&args.includes('--json'));
  assert.ok(args.includes('web_search="disabled"')&&args.includes('mcp_servers={}'));
  assert.equal(args[args.indexOf('-s')+1],'read-only');assert.equal(args[args.indexOf('-m')+1],'gpt-5.4');
  for(const flag of ['shell_tool','unified_exec','view_image','apps','plugins','hooks','multi_agent','computer_use'])
    assert.equal(args[args.indexOf(flag)-1],'--disable',flag);
  assert.doesNotMatch(args.join(' '),/先看收敛|现在有几帧/);
  assert.doesNotMatch(input,/never-send-/);
  const body=JSON.parse(input.split('\n').at(-1));
  assert.deepEqual(body.messages,messages);assert.equal(body.workspace.structure.frames,38);
  assert.equal(body.workspace.analysis.mean,8.5);assert.equal(body.workspace.parameters.solver,'OT');
});
test('Codex supports chat without sharing and defaults to the CLI model',async t=>{
  const {calls}=mockCLI(t,success);
  await runCodex({messages});
  assert.ok(!calls[0].args.includes('-m'));
  assert.ok(!Object.hasOwn(JSON.parse(calls[0].input.split('\n').at(-1)),'workspace'));
  await assert.rejects(runCodex({messages,model:'--dangerously-bypass-approvals-and-sandbox'}),/模型 ID/);
  assert.equal(calls.length,1);
});
test('Codex cancellation kills only the current CLI and releases its scratch directory',async t=>{
  const controller=new AbortController(),{calls}=mockCLI(t,()=>controller.abort());
  await assert.rejects(runCodex({messages,signal:controller.signal}),{name:'AbortError'});
  assert.equal(calls[0].killed,true);assert.equal(fs.existsSync(calls[0].options.cwd),false);
  await assert.rejects(runCodex({messages,signal:controller.signal}),{name:'AbortError'});
  assert.equal(calls.length,1);
});
test('a failed turn never returns partial text, raw stderr, or credentials',async t=>{
  mockCLI(t,(child,exit)=>{
    child.stdout.write('{"type":"item.completed","item":{"type":"agent_message","text":"半截回复"}}\n');
    child.stderr.write('untrusted stderr sk-secret');
    child.stdout.write('{"type":"turn.failed","error":{"message":"401 Unauthorized secret"}}\n');
    exit(1);
  });
  await assert.rejects(runCodex({messages}),error=>{
    assert.match(error.message,/codex login/);
    assert.doesNotMatch(error.message,/secret|stderr|半截回复/);
    return true;
  });
});
