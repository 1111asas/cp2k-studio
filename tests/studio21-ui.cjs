'use strict';
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const fs=require('node:fs'),path=require('node:path');
module.exports=async({win,app,run,wait,ready,click,assert,capture})=>{
  const pkg=require('../package.json');
  const a=await run('api.agentStatus()');
  assert.ok(!a.enabled);
  const launcher=Object.values(JSON.parse(a.clients[1].snippet).mcpServers)[0];
  await run("api.agentConfigure('enable')");
  const command=app.isPackaged?path.join(process.resourcesPath,'..',pkg.productName+'.exe'):launcher.command;
  const child=spawn(command,launcher.args,{windowsHide:true,env:{...process.env,...launcher.env},stdio:['pipe','pipe','pipe']});
  const channel=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let seq=0;
  const request=async(method,params)=>{
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',method,id:++seq,params})+'\n');
    let timer;
    try{
      const row=await Promise.race([channel.next(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout '+method)),15000);})]);
      const answer=JSON.parse(row.value);if(answer.error)throw Error(JSON.stringify(answer.error));return answer.result;
    }finally{clearTimeout(timer);}
  };
  async function call(name,args={}){
    const result=await request('tools/call',{name,arguments:args});
    if(result.isError)throw Error(name+' · '+result.content[0].text);
    return JSON.parse(result.content[0].text);
  }
  try{
    await request('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'isolated-test',version:'1'}});
    const list=(await request('tools/list',{})).tools;
    assert.ok(list.length>=18&&list.length<=32);assert.ok(list.every(t=>!t.inputSchema.properties.command));
    const catalog=await call('studio_search_api',{query:''});
    assert.ok(catalog.length>=72);
    for(const name of ['studio_hosted','studio_package','studio_recovery','studio_workflow']){
      assert.ok(catalog.some(t=>t.name===name));
      assert.equal((await call('studio_describe',{name})).name,name);
    }
    const templates=await call('studio_call',{name:'studio_workflow',args:{operation:'templates'}});
    assert.ok(JSON.stringify(templates).includes('geo_energy'));
    console.log('MCP catalog',catalog.length,'packaged executable',app.isPackaged);
    assert.equal((await call('studio_windows')).windows.length,1);
    assert.ok((await call('studio_inspect')).version.includes(pkg.version));
    console.log('PASS real stdio MCP handshake, discovery',list.length);
    await run("api.automationPermissions({mcp:'read'})");
    await assert.rejects(call('studio_appearance',{theme:'mocha'}),/仅查看/);
    await assert.rejects(call('studio_call',{name:'studio_hosted',args:{operation:'submit',dir:'/demo',next:'ENERGY'}}),/仅查看/);
    await run("api.automationPermissions({mcp:'ask'})");
    const before=await call('studio_preferences');
    const change=await call('studio_call',{name:'studio_appearance',args:{theme:'nord',accent:'#5812ab'}});
    assert.equal(change.theme,'nord');
    assert.equal(await run('document.documentElement.dataset.palette'),'nord');
    await call('studio_appearance',{theme:before.appearance.theme,accent:before.appearance.accent});
    const atoms=[{element:'O',x:0,y:0,z:0},{element:'H',x:.9572,y:0,z:0},{element:'H',x:-.239,y:.927,z:0}];
    const created=await call('studio_structure_create',{atoms,name:'QA model'});
    assert.equal(created.atomCount,3);
    await ready("page==='modeling'&&StudioModeling.getViewer().getScene().symbols.length===3");
    await capture('qa21-model');
    const check=await call('studio_structure_check',{indices:[2,1,3]});assert.ok(JSON.stringify(check).includes('104.'));
    const model=await call('studio_structure_edit',{action:'append',atoms:[{element:'He',x:4,y:4,z:4}]});
    assert.equal(model.atomCount,4);
    const restored=await call('studio_structure_history',{action:'undo'});assert.equal(restored.atomCount,3);
    assert.match((await call('studio_structure_export',{format:'extxyz'})).text,/^3/);
    await call('studio_structure_draft',{apply:true,runType:'ENERGY',project:'QAatom'});
    const d=await call('studio_input_get');assert.match(d.text,/QAatom/);
    const keyword=await call('studio_keywords',{query:'FORCE_EVAL/DFT/SCF/MAX_SCF'});
        assert.ok(keyword.keywords>20000);
        const patched=await call('studio_keyword_set',{path:keyword.items[0].path,value:'77',show:false});
        assert.equal(patched.actual,'77');
        await call('studio_input_undo');
        const edited=await call('studio_input_set',{revision:d.revision,patch:{project:'second'}});
    assert.equal(edited.config.project,'second');await call('studio_input_undo');
    assert.equal((await call('studio_input_get')).config.project,d.config.project);
    console.log('PASS native creation, live canvas, measurement, edit, undo, export, input, settings, access');
    await call('studio_view',{view:'workflow'});await ready("!!$('wf-list')");
    await call('studio_workflow',{operation:'set',steps:[{name:'studio_inspect'},{name:'studio_structure_check',args:{indices:[1,2]}}]});
    await click('#wf-run');await ready("StudioTasks.summary().phase==='done'||StudioTasks.summary().phase==='failed'");
    assert.equal((await call('studio_workflow_status')).phase,'done');
    await capture('qa21-workflow');
    const analysis=await call('studio_science',{format:'neb',text:'1 0\n2 1.2\n3 -0.3'});
        assert.equal(analysis.summary.forwardEV,1.2);
        await call('studio_view',{view:'settings'});
    assert.equal(await run("$('check-updates').textContent"),'检查更新');
    await click('[data-settings=agents]');await ready("!!$('chat-access-mcp')");await capture('qa21-settings');
    const result=await run("api.agentConfigure('test')");assert.ok(result.message);
    await win.setSize(1040,710);await wait(500);
    const last=await run("document.querySelector('#ai-toggle').getBoundingClientRect().right");
    console.log('NARROW header end',last,'of',await run('innerWidth'));
    await capture('qa21-narrow');
    assert.ok(last<=await run('innerWidth'));
    await run('draft.dirty=false');
    console.log('PASS workflow, update entry, MCP settings, responsive header');
  }finally{
    child.stdin.end();
    await run("api.agentConfigure('disable')");
  }
};
