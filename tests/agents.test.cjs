'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {clients,createBridge,configureClient,changeText}=require('../agents.cjs');
const {respond,validate,callStudio}=require('../mcp-stdio.cjs');
const {studioIntent,studioPlan}=require('../app/agent-tools.js');
const launcher={command:'R:\\实验 数据\\CP2K Studio.exe',args:['R:\\实验 数据\\resources\\app.asar\\mcp-stdio.cjs','G:\\用户\\mcp'],env:{ELECTRON_RUN_AS_NODE:'1'}};
function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cp2k-mcp-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('only complete @ commands control views, model and analysis; indices start at 1',()=>{
  for(const [text,name,args] of [
    ['@轨迹','view',{view:'structure'}],[' ＠结构 ','view',{view:'structure'}],['@计算','show_current',{}],
    ['@日志','view',{view:'output'}],['@计算设置','view',{view:'input'}],['@进度','status',{}],
    ['@目录','identify_folder',{}],['@接入 2','attach',{number:2}],['＠接入第 ２ 项','attach',{number:2}],
    ['@第 21 帧','frame',{frame:21}],['@帧 5','frame',{frame:5}],['@选中 3 5，7、9','select',{atoms:[3,5,7,9]}],
    ['@已选','selection',{}],['@只看选中','model',{operation:'isolate'}],['@显示盒子','model',{operation:'box_on'}],
    ['@蓝色','model',{operation:'blue'}],['@rdf','analysis',{analysis:'rdf'}],['@距离','analysis',{analysis:'distance'}],
    ['@晶胞体积','curve',{quantity:'cellVolume'}],['@动能','curve',{quantity:'kineticEnergy'}],['@温度','curve',{quantity:'temperature'}]
  ]){
    const action={name:'studio_'+name,args};
    assert.deepEqual(studioIntent(text),action,text);
    assert.deepEqual(studioPlan(text),[action],text);
    assert.deepEqual(validate(action.name,{...args,command:text}),{name:action.name,args:{...args,command:text}},text);
  }
  assert.deepEqual(studioPlan('@接入 2；@温度').map(a=>a.name),['studio_attach','studio_curve']);
  assert.deepEqual(studioPlan('@选中 2, 4，@盒子 @已选').map(a=>a.name),['studio_select','studio_model','studio_selection']);
});
test('ordinary questions, old keywords, quoted commands and invalid command chains stay in chat',()=>{
  for(const text of [
    '载入我本机正在进行的计算','帮我在软件显示当前计算','显示当前计算','打开轨迹','查看轨迹','分析一下当前的收敛情况',
    '显示温度曲线','总结计算进度','打开选中原子的 RDF 图','Show running calculations','/scan','/jobs','/status',
    '当前计算的 warning 需要处理吗','当前的结构有多少个原子？','我在查看当前计算，残差一直增大',
    '输入 @计算 会发生什么','a@轨迹','@轨迹 这是什么','@结构？','@计算\n请帮我解释','“@轨迹”','@','@未知',
    '@接入 0','@帧 -1','@第0帧','@帧 1.5','@选中 1,,2','@选中 3 和 5','@选中 1000000001','@选中 '+Array(257).fill(1).join(' '),
    '@轨迹，然后显示温度曲线','@轨迹；@选中 0','@轨迹 @计算 @进度 @日志 @任务 @结构'
  ])assert.deepEqual(studioPlan(text),[],text);
});
test('configuration updates are restricted to the managed entry and preserve other clients',t=>{
  const dir=setup(t);
  const targets=clients(dir,{},launcher);
  for(const client of targets){
    const before=client.key==='codex'?'model = "existing"\r\n[mcp_servers.other]\r\ncommand = "other"\r\n':
      '{"other":42,"mcpServers":{"existing":{"command":"hello"}}}';
    fs.mkdirSync(path.dirname(client.file),{recursive:true});fs.writeFileSync(client.file,before);
    configureClient(client);
    assert.equal(fs.readFileSync(client.file+'.cp2k-backup','utf8'),before);
    const first=fs.readFileSync(client.file,'utf8');configureClient(client);
    assert.equal(first,fs.readFileSync(client.file,'utf8'));
    assert.match(first,/ELECTRON_RUN_AS_NODE/);
    if(client.key==='codex'){assert.equal(first.split('[mcp_servers.cp2k_studio]').length,2);assert.ok(first.startsWith(before));}
    else{const config=JSON.parse(first);assert.equal(config.mcpServers.existing.command,'hello');assert.deepEqual(config.mcpServers['cp2k-studio'],launcher);}
    configureClient(client,true);const after=fs.readFileSync(client.file,'utf8');
    if(client.key==='codex')assert.equal(after,before);else assert.deepEqual(JSON.parse(after),JSON.parse(before));
  }
});
test('Codex migrates a managed legacy key once and refuses a colliding manual entry',t=>{
  const [client]=clients(setup(t),{},launcher);
  const keep='[mcp_servers.other]\ncommand = "test"\n';
  const current=changeText(client,keep);
  const legacy=current.replace('mcp_servers.cp2k_studio','mcp_servers.cp2k-studio');
  assert.equal(changeText(client,legacy),current);
  assert.equal(changeText(client,current),current);
  assert.equal(changeText(client,legacy,true),keep);
  assert.throws(()=>changeText(client,legacy+'[mcp_servers.cp2k_studio]\ncommand = "mine"\n'),/手动/);
});
test('conflicting user entries and invalid configuration files are not overwritten',t=>{
  const dir=setup(t);
  const [codex,claude]=clients(dir,{},launcher);
  assert.throws(()=>changeText(codex,'[mcp_servers."cp2k-studio"]\ncommand = "other"'),/手动/);
  assert.throws(()=>changeText(claude,'{"mcpServers":{"cp2k-studio":{"command":"other"}}}'),/同名/);
  for(const before of ['{not-json','[]','{"mcpServers":null}']){
    fs.writeFileSync(claude.file,before);
    assert.throws(()=>configureClient(claude));assert.equal(fs.readFileSync(claude.file,'utf8'),before);
  }
});
test('tool validation does not allow filesystem paths, terminal commands or calculation control',async()=>{
  for(const [name,args] of [['studio_stop',{}],['studio_view',{view:'terminal'}],['studio_select',{atoms:[0]}],
    ['studio_identify_folder',{path:'Q:\\path'}],['studio_attach',{number:-1}],['studio_frame',{frame:1.2}],['studio_curve',{quantity:'anything'}]])
    assert.throws(()=>validate(name,args));
  const call=async()=>{throw Error('should not run');};
  const malformed=await respond({jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'studio_show_current',arguments:{exec:'any'}}},call);
  assert.equal(malformed.error.code,-32602);
  const modern=await respond({jsonrpc:'2.0',id:6,method:'server/discover',params:{_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28'}}},call);
  assert.equal(modern.result.resultType,'complete');assert.ok(modern.result.capabilities.tools);
});
test('stdio handshake, tools/list, tools/call and disconnect reach an isolated local bridge',{timeout:12000},async t=>{
  const dir=setup(t),actions=[];
  const bridge=createBridge(dir,async action=>{actions.push(action);return {message:'已在本机执行',n:1};});
  await bridge.enable();t.after(()=>bridge.stop());
  const child=spawn(process.env.CP2K_TEST_NODE||process.execPath,[process.env.CP2K_TEST_MCP||path.resolve(__dirname,'../mcp-stdio.cjs'),dir],
    {env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},windowsHide:true,stdio:['pipe','pipe','pipe']});
  let stderr='';
  child.stderr.on('data',chunk=>{stderr+=chunk;});t.after(()=>child.stdin.end());
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const send=msg=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  const read=async()=>{const r=await lines.next();assert.equal(r.done,false,stderr);return JSON.parse(r.value);};
  send({id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}});
  assert.equal((await read()).result.protocolVersion,'2025-06-18');
  send({method:'notifications/initialized'});send({id:2,method:'tools/list'});
  const list=(await read()).result.tools;
  assert.ok(list.some(t=>t.name==='studio_show_current'));
  for(const tool of list){
    const check=new RegExp(tool.inputSchema.properties.command.pattern);
    for(const value of ['@计算','＠计算',' @轨迹'])assert.ok(check.test(value),tool.name);
    for(const value of ['显示轨迹','例子 @计算'])assert.equal(check.test(value),false);
  }
  send({id:3,method:'tools/call',params:{name:'studio_show_current',arguments:{command:'@计算'}}});
  const response=await read();assert.equal(response.result.isError,false,JSON.stringify(response));
  assert.equal(JSON.parse(response.result.content[0].text).n,1);
  assert.deepEqual(actions,[{name:'studio_show_current',args:{command:'@计算'}}]);
  bridge.disable();await assert.rejects(callStudio(dir,'studio_status',{command:'@进度'}),/启用连接/);
  send({id:4,method:'tools/call',params:{name:'studio_status',arguments:{command:'@进度'}}});
  assert.equal((await read()).result.isError,true);assert.equal(actions.length,1);
});
