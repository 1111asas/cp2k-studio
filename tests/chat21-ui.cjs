// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
// Real renderer, history IPC and Pi tool loop, synthetic clipboard DataTransfer,
// local test model only. Never mutate the system clipboard or launch a calculation.
const http=require('node:http'),path=require('node:path');
module.exports=async({app,run,click,ready,wait,assert,capture})=>{
  assert.ok(!app.isPackaged&&/studio-qa-/i.test(path.basename(app.getPath('userData'))));
  const requests=[],calls=[['studio_search_api',{query:'studio_inspect'}],['studio_describe',{name:'studio_inspect'}]];
  let behavior='normal',release;
  const server=http.createServer((req,res)=>{
    const parts=[];req.on('data',chunk=>parts.push(chunk));req.on('end',()=>{
      const body=JSON.parse(Buffer.concat(parts).toString());
      requests.push(body);
      if(behavior==='hang')return;
      if(behavior==='reject'){
        res.writeHead(400,{'Content-Type':'application/json'});
        res.end(JSON.stringify({error:{message:'image input not supported',type:'invalid_request_error'}}));return;
      }
      const call=calls.shift(),message=call?
        {role:'assistant',content:null,tool_calls:[{id:'qa-tool-'+requests.length,type:'function',function:{name:call[0],arguments:JSON.stringify(call[1])}}]}:
        {role:'assistant',content:'**已完成** · 本地模拟回复'};
      res.writeHead(200,{'Content-Type':'application/json','Connection':'close'});
      const respond=()=>res.end(JSON.stringify({id:'qa-'+requests.length,object:'chat.completion',created:1717300000,model:body.model,
        choices:[{index:0,message,finish_reason:call?'tool_calls':'stop'}],usage:{prompt_tokens:100,completion_tokens:20,total_tokens:120}}));
      if(behavior==='steer'){release=respond;return;}
      respond();
    });
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const mock={id:'chat-qa',model:'test-model',name:'设备内测试',reasoning:'high',protocol:'chat',url:'http://127.0.0.1:'+server.address().port+'/v1'};
  try{
    await ready("window.StudioChat&&!!$('attach-chat')&&!!$('chat-access-assistant')");
    const paste=async(count=1,mode='paste')=>run(`(async()=>{
      const canvas=document.createElement('canvas');canvas.width=96;canvas.height=36;
      const p=canvas.getContext('2d');p.fillStyle='#33485d';p.fillRect(0,0,96,36);p.fillStyle='#ace';p.fillText('sample',12,20);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      const dt=new DataTransfer();
      for(let i=0;i<${count};i++)dt.items.add(new File([blob],'sample'+i+'.png',{type:'image/png'}));
      const e=${JSON.stringify(mode)}==='drop'?new DragEvent('drop',{dataTransfer:dt,cancelable:true,bubbles:true}):new ClipboardEvent('paste',{clipboardData:dt,cancelable:true,bubbles:true});
      $('question').focus();$('question').dispatchEvent(e);await StudioChat.ready();return e.defaultPrevented;
    })()`);
    assert.equal(await paste(2),true);
    assert.equal(await run("document.querySelectorAll('#chat-files img').length"),2);
    await click('#chat-files .chat-remove');await click('#chat-files .chat-open');
    assert.ok(await run("!!document.querySelector('dialog.chat-preview img')"));
    await click('.chat-preview button');
    await click('#send');
    assert.equal(await run('StudioChat.files().length'),1);
    assert.equal(requests.length,0);
    await run(`(async()=>{settings=await api.config({aiProfiles:[...settings.aiProfiles,${JSON.stringify(mock)}],activeAI:'chat-qa'});switchChatService();updateModel();})()`);
    await ready("!$('chat-access-assistant').disabled");
    assert.equal(await run('StudioChat.reasoning()'),'high');
    const qaDir=app.getPath('userData');
    await run("project.dir="+JSON.stringify(qaDir)+";paintLibrary()");
    assert.equal(await run('StudioChat.workspace()'),qaDir);
    assert.equal(await run("attached && !$('chat-access-assistant').closest('label').hidden"),true);
    await run("$('chat-access-assistant').value='read';$('chat-access-assistant').dispatchEvent(new Event('change'))");
    await ready("!$('chat-access-assistant').disabled&&$('chat-access-assistant').value==='read'");
    assert.equal((await run("api.automationPermissions()")).assistant,'read');
    await click('#send');
    await ready("!waiting&&messages.length===2");
    const result=await run("messages[1].content");
    assert.match(result,/已完成/);
    assert.equal(requests.length,3,'Expected two Studio tool calls and a final answer');
    assert.equal(requests[0].reasoning_effort,'high');
    assert.ok(requests[0].tools.some(t=>t.function.name==='studio_inspect'));
    assert.ok(!requests[0].tools.some(t=>t.function.name==='studio_execute'));
    const parts=requests[0].messages.at(-1).content;
    assert.ok(parts.some(part=>part.type==='image_url'&&part.image_url.url.startsWith('data:image/png;base64,')));
    assert.match(JSON.stringify(requests[1].messages.at(-1)),/studio_inspect/);
    assert.equal(await run("document.querySelectorAll('.chat-steps li').length"),2);
    assert.equal(await run("document.querySelectorAll('.chat-steps li.failed').length"),0);
    assert.equal(await run("document.querySelectorAll('#conversation .message.user img').length"),1);
    await click('#clear-chat');await click('#chat-history-toggle');await ready("!!document.querySelector('.chat-history-open')");
    await click('.chat-history-open');await ready("!!document.querySelector('#conversation .message.user img')&&messages.length===2");
    assert.equal(await run("document.querySelectorAll('.chat-steps li').length"),2);
    assert.equal(await paste(1,'drop'),true);
    await run("$('question').value='文字和图片一起发送'");
    await click('#send');await ready('!waiting&&messages.length===4');
    assert.ok(requests.at(-1).messages.at(-1).content.some(part=>part.type==='text'&&part.text.includes('文字和图片')));
    await run("show($('toast'),false)");await capture('qa-chat21');
    const threadId=await run("(async()=>{const rows=await api.chatHistory('list',{workspace:StudioChat.scope()});return rows[0].id;})()");
    await run("delete project.dir;paintLibrary()");
    assert.equal(await run('StudioChat.workspace()'),'');
    await click('#chat-history-toggle');
    await ready("!!document.querySelector('.chat-history-open')");
    await click('.chat-history-open');
    await ready("!!$('chat-readonly')&&messages.length===0");
    await run("$('question').value='fresh scope';$('send').click()");
    await ready('!waiting&&messages.length===2');
    assert.ok(!requests.at(-1).tools.some(t=>t.function.name==='read'));
    assert.ok(!JSON.stringify(requests.at(-1).messages).includes('文字和图片一起发送'));
    assert.equal(await run("(async()=>{const rows=await api.chatHistory('list',{workspace:"+JSON.stringify(qaDir)+"});return rows[0].id;})()"),threadId);
    assert.equal(await run("(async()=>{const rows=await api.chatHistory('list',{workspace:''});return rows.length;})()"),1);
    console.log('PASS saved reasoning, project scope, read-only cross-folder history and new thread');
    await click('#clear-chat');
    await run("$('chat-access-assistant').value='ask';$('chat-access-assistant').dispatchEvent(new Event('change'))");
    await ready("!$('chat-access-assistant').disabled&&$('chat-access-assistant').value==='ask'");
    calls.push(['studio_appearance',{accent:'#a9dafc'}],['studio_structure_create',{name:'QA molecule',atoms:[
      {element:'O',x:0,y:0,z:0},{element:'H',x:0.96,y:0,z:0},{element:'H',x:-0.24,y:0.93,z:0}]}],['studio_structure_get',{}],
      ['studio_call',{name:'studio_structure_rules',args:{operation:'save',name:'sampleH',rule:{element:'H'}}}],
      ['studio_workflow',{operation:'templates'}]);
    await run("$('question').value='调整主色，创建结构，保存氢原子分组并查看工作流模板';$('send').click()");
    await ready('!waiting&&messages.length===2');
    assert.equal(await run("StudioAppearance.inspect().accent"),'#a9dafc');
    assert.equal(await run('page'),'modeling');
    assert.equal(await run('StudioModeling.getViewer().getScene().symbols.join("")'),'OHH');
    assert.equal(await run("document.querySelectorAll('.chat-steps li').length"),5);
    assert.equal(await run('StudioModeling.summary().rules.sampleH.element'),'H');
    assert.match(JSON.stringify(requests.at(-1).messages),/geo_energy/);
    console.log('PASS Agent rule selection, workflow templates and model readback');
    assert.equal(await run("document.querySelectorAll('.chat-steps li.failed').length"),0);
    assert.equal(await run(`(()=>{const n=document.createElement('span');renderChatText(n,'\\x60\\x60\\x60python\\nprint(123)\\n\\x60\\x60\\x60');return n.querySelector('.chat-code-number')?.textContent})()`),'123');
    console.log('PASS natural-language sidebar → loopback model → live Pi tools → application accent and 3D model readback');
    await click('#clear-chat');
    behavior='steer';
    await run("$('question').value='开始检查';$('send').click()");
    for(let i=0;!release&&i<120;i++)await wait(30);
    assert.ok(release,'The first request must be in flight');
    await run("$('question').value='本轮追加标识 1927';$('question').dispatchEvent(new Event('input'))");
    await ready("!$('chat-steer').parentElement.hidden");
    await click('#chat-steer');await ready("$('chat-steer').disabled");
    behavior='normal';release();
    await ready("!waiting&&messages.length===2");
    assert.equal(requests.at(-1).messages.at(-1).content,'本轮追加标识 1927');
    assert.match(await run("messages[0].content"),/1927/);
    assert.equal(await run("$('question').value"),'');
    console.log('PASS in-flight steering consumed by current Pi agent and persisted with the original request');
    await click('#clear-chat');await paste();
    behavior='reject';await click('#send');await ready("!waiting&&messages.length===2");
    assert.ok(await run("StudioChat.files().length===1&&messages.at(-1).failed"));
    await click('#chat-files .chat-remove');behavior='hang';
    await run("$('question').value='停止测试';$('send').click()");
    await ready('waiting');await wait(220);
    await run("$('question').value='不要丢失后续要求';$('question').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',cancelable:true,bubbles:true}))");
    await ready("!document.querySelector('.chat-queued').hidden");await click('#send');
    await ready("!waiting&&$('question').value==='不要丢失后续要求'");
    assert.match(await run('messages.at(-1).content'),/停止/);
    assert.equal(await run("(()=>{const dt=new DataTransfer();dt.setData('text/plain','原文');const e=new ClipboardEvent('paste',{cancelable:true,clipboardData:dt,bubbles:true});$('question').dispatchEvent(e);return e.defaultPrevented})()"),false);
    console.log('PASS pasted images, preview/remove/drop, image-only and mixed requests, permissions, live tools, history, HTTP rejection, cancellation and follow-up draft');
  }finally{
    server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));
  }
};
