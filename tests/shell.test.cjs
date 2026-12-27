'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const T=require('../domain/appearance222.js'),commands=require('../domain/commands20.js');
const source=name=>fs.readFileSync(require.resolve('../app/'+name+'.js'),'utf8');
function boot(innerWidth,preferences){
  const root={dataset:{},style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}},classList:{toggle(){}}};
  const automatic=vm.runInNewContext(source('boot')+'\nStudioBoot.automatic',{innerWidth,document:{documentElement:root},StudioThemeData:T,
    localStorage:{getItem:key=>preferences[key]??null}});
  assert.equal(automatic,!Object.hasOwn(preferences,'cp2k.assistant.open'));
  return root;
}
test('First paint uses the saved palette and assistant preference before applying the width default',()=>{
  assert.equal(boot(1439,{}).dataset.ai,'closed');
  assert.equal(boot(1440,{}).dataset.ai,'open');
  assert.equal(boot(1040,{'cp2k.assistant.open':'1'}).dataset.ai,'open');
  const root=boot(2560,{'cp2k.assistant.open':'0','cp2k.appearance.v1':'{"theme":"cream","accent":"#36589a"}'});
  assert.equal(root.dataset.ai,'closed');
  assert.equal(root.dataset.palette,'frostlight');
  assert.equal(root.style['--bar'],T.presets.cream[1]);
  assert.equal(root.style['--accent'],'#36589a');
  assert.equal(boot(1440,{'cp2k.appearance.v1':'{' }).dataset.themeId,'night');
});
test('Frame commands retain existing aliases without advertising old names',()=>{
  for(const prefix of ['','显示','隐藏']){
    const cmd=commands.parse('@'+prefix+'帧间曲线卡');
    assert.ok(cmd?.op);
    assert.deepEqual(cmd,commands.parse('@'+prefix+'玻璃卡'));
  }
  assert.ok(!JSON.stringify(commands.examples).includes('玻璃'));
});
test('Footer distinguishes current monitoring, detection and the last scan per location',()=>{
  const elements={},context={isPanel:false,source:null,on(){},show:(e,v)=>e.visible=v,draft:{},detecting:false,scanResult:null,
    $:id=>elements[id]??={dataset:{},querySelector(){return this;}},snap:{status:'running'},scanCounts:()=>({main:2,workers:1}),
    StudioRemote:{active:()=>true,name:()=>'节点 A',connecting:()=>false}};
  vm.runInNewContext(source('statusbar'),context);
  context.paintStatus();
  const scan=elements['v3-scan'];
  assert.match(scan.textContent,/正在监控/);
  assert.equal(elements['v3-link'].textContent,'节点 A · 已连接');
  context.source={disconnected:true};context.paintStatus();
  assert.equal(scan.dataset.live,'false');
  assert.match(scan.textContent,/尚未检测/);
  context.detecting=true;context.paintStatus();assert.match(scan.textContent,/正在检测/);
  context.detecting=false;context.draft.dirty=true;context.scanResult={jobs:[],time:'09:21'};
  context.paintStatus();assert.match(scan.textContent,/运行中 2 项，辅助 1 项 · 09:21/);
  assert.equal(elements['v3-draft'].visible,true);
});

test('Input preview keeps matching spans around edits, insertions and deletions',()=>{
  const ctx={};vm.runInNewContext(source('input-preview'),ctx);
  for(const [a,b,expected] of [['ABC','ADC',[1,2,2]],['AB','AXB',[1,2,1]],['AXB','AB',[1,1,2]],['AAA','AAA',[3,3,3]],['','AB',[0,2,0]]])
    assert.deepEqual(Object.values(ctx.previewRange([...a],[...b])),expected);
});
test('Off-thread input preview uses the same renderer, diagnostics and original text as Save',()=>{
  const CPInputs=require('../domain/inputs.js'),ctx={CPInputs,onmessage:null,importScripts(){},postMessage:v=>ctx.result=v};
  vm.runInNewContext(source('input-preview.worker'),ctx);
  const base=CPInputs.template,config={...CPInputs.defaults(),project:'TEST'};
  ctx.onmessage({data:{id:7,base,config}});
  assert.equal(ctx.result.id,7);
  assert.deepEqual(ctx.result.out,CPInputs.render(config,base));
});

test('Docking a monitor with a different card maximized resumes the full board subscription',async()=>{
  const nodes={},requests=[],window={};
  function element(){
    const fields={};
    return {children:[],dataset:{},style:{},classList:{toggle(){}},lastChild:{},setAttribute(){},
      replaceChildren(){this.children=[];},append(n){if(typeof n==='object'){this.children.push(n);n.parent=this;}},
      remove(){const a=this.parent.children;a.splice(a.indexOf(this),1);},
      querySelector(s){return fields[s]??=element();}};
  }
  const $=key=>nodes[key]??=element(),card=id=>({id,kind:'log',key:id,title:id,w:6,h:6});
  const state={items:[card('A'),card('B')],sources:[],layout:'dual',detached:['B']};
  let send;
  const api={onBoard:fn=>send=fn,board:async(op,args)=>{
    if(op==='visible')requests.push(args.focused);
    if(op==='init')return state;
  }};
  vm.runInNewContext(source('watch-board'),{window,api,$,document:{createElement:element,addEventListener(){}},
    WatchViews:{kinds:{log:'日志'},release(){},tint(){}},esc:s=>s,icon:()=>'',icons(){},wrap:f=>f,show(){},
    go:page=>window.StudioBoard.page(page==='board'),requestAnimationFrame:()=>1});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  window.StudioBoard.page(true);await tick();
  const grid=$('board-grid');
  grid.children[0].querySelector('.watch-max').onclick();await tick();
  send({type:'dock',id:'B'});send({type:'layout',value:{...state,detached:[]}});await tick();
  assert.deepEqual(requests,['','A','']);
  assert.deepEqual(grid.children.map(el=>el.dataset.id),['A','B']);
});
test('The first paint hands native controls the same saved colors, including custom palettes',()=>{
  const calls=[],root={dataset:{},style:{setProperty(){},removeProperty(){}},classList:{toggle(){}}};
  const ctx={studio:{themeBar:async(...args)=>calls.push(args)},innerWidth:1440,document:{documentElement:root},
    StudioThemeData:T,localStorage:{getItem:k=>k==='cp2k.appearance.v1'?'{"theme":"day"}':null}};
  vm.runInNewContext(source('boot')+'\nStudioBoot.syncNative(StudioThemeData.resolve(StudioBoot.initial).colors)',ctx);
  assert.deepEqual(calls,[['#e7e9f3','#ffffff','#f5f6fb']]);
  vm.runInNewContext("StudioBoot.syncNative({bar:'#e7e9f3',dock:'#fffbee',light:'#ede7df'})",ctx);
  assert.deepEqual(calls[1],['#e7e9f3','#fffbee','#ede7df']);
});
test('All 16 light terminal colors remain legible against every bundled light background',()=>{
  const palette=vm.runInNewContext(source('terminal').split('const term=new Terminal')[0]+'\nterminalTheme',
    {window:{},document:{getElementById(){}},StudioBoot:{paint:T.resolve}});
  for(const theme of Object.keys(T.presets)){
    const s=T.normalize({theme}),{colors,pale}=T.resolve(s);
    const {background,foreground,cursor,selectionBackground,...ansi}=palette(s);
    assert.equal(background,colors.light);assert.equal(foreground,colors.ink);
    assert.equal(Object.keys(ansi).length,pale?16:0);
    for(const c of Object.values(ansi))assert.ok(T.contrast(c,background)>=4.5,theme+' '+c);
  }
});
test('Async button actions mark pending work and reject reentry until they settle',async()=>{
  class Button{
    setAttribute(k,v){if(k==='aria-busy')this.ariaBusy=v;}
    removeAttribute(){this.ariaBusy=null;}
  }
  const ctx={HTMLButtonElement:Button},btn=new Button();
  const code=source('workspace');
  vm.runInNewContext(code.slice(code.indexOf('function wrap('),code.indexOf('function modal(')),ctx);
  let count=0,done;
  const fn=ctx.wrap(()=>new Promise(resolve=>{count++;done=resolve;}));
  const task=fn.call(btn);
  assert.equal(btn.ariaBusy,'true');await fn.call(btn);assert.equal(count,1);
  done();await task;assert.equal(btn.ariaBusy,null);
});
test('Buttons with a second action can stop work while the first click is pending',async()=>{
  class Button{}
  const ctx={HTMLButtonElement:Button},btn=new Button(),code=source('workspace');
  vm.runInNewContext(code.slice(code.indexOf('function wrap('),code.indexOf('function modal(')),ctx);
  let stop;
  const toggle=ctx.wrap(()=>stop?stop('cancelled'):new Promise(resolve=>{stop=resolve;}),{busy:false});
  const pending=toggle.call(btn);
  await toggle.call(btn);
  assert.equal(await pending,'cancelled');
});
function commandChat(){
  const question={value:''},drains=[],failures=[];
  const ctx={window:{},waiting:false,chatSession:1,settings:{ai:{}},$:id=>id==='question'?question:{},sendState(){},
    StudioChat:{ready(){},files:()=>[],setDraft(){},target:()=>({}),reasoning(){},drain:ok=>drains.push(ok)},
    studioPlan:()=>[{name:'studio_analysis'}],addMessage:()=>({parentElement:{querySelector:()=>({})}}),
    displayError:String,docIdentity(){},saveChatTurn:(...args)=>failures.push(args.at(-1)),
    runStudioAction:async()=>({message:'ok'})};
  const tools=source('agent-tools'),assistant=source('assistant');
  vm.runInNewContext(tools.slice(tools.indexOf('async function routeStudioRequest'),tools.indexOf('function mountAgentTools'))+
    assistant.slice(assistant.indexOf('async function ask(')),ctx);
  return {ctx,question,drains,failures};
}
test('Only a direct command consumes the composer, queued commands leave new text and attachments alone',async()=>{
  const {ctx,question,drains}=commandChat();
  question.value='@analysis';
  assert.equal(await ctx.ask(question.value),true);
  assert.equal(question.value,'');
  const files=[{name:'later.txt',text:'not sent'}];
  ctx.StudioChat.files=()=>files;
  ctx.StudioChat.setDraft=()=>assert.fail('queued command changed draft attachments');
  question.value='still typing';
  assert.equal(await ctx.ask('@analysis',[]),true);
  assert.equal(question.value,'still typing');
  assert.deepEqual(drains,[true,true]);
});
test('Failed workspace commands return the queue to the draft in the original chat only',async()=>{
  const {ctx,drains,failures}=commandChat();
  ctx.runStudioAction=async()=>{throw Error('No trajectory');};
  ctx.window.chatHistory={beforeSend(){ctx.chatSession++;}};
  assert.equal(await ctx.ask('@analysis'),false);
  assert.equal(ctx.waiting,false);
  ctx.runStudioAction=async()=>({message:'ok'});
  assert.equal(await ctx.ask('@analysis'),true);
  delete ctx.window.chatHistory;
  ctx.runStudioAction=async()=>{ctx.chatSession++;throw Error('Session changed');};
  await ctx.ask('@analysis');
  assert.deepEqual(drains,[false,true]);assert.deepEqual(failures,[true,false]);
});
function structureWizard(){
  const CPInputs=require('../domain/inputs.js'),prompt=new EventTarget(),raw={value:'original'};
  const form={isConnected:true,querySelector:()=>({focus(){}})};
  const elements={dialog:{open:true},'draft-confirm':prompt,'draft-confirm-title':{},'draft-confirm-body':{},raw};
  const ctx={CPInputs,$:id=>elements[id],draft:{dirty:true,config:{project:'old'}},group:'任务',
    taskDocument:()=>ctx.task,go:page=>{ctx.page=page;},toast(){}};
  prompt.showModal=()=>{prompt.open=true;};
  const answer=value=>{
    if(value)prompt.returnValue=value;
    prompt.open=false;prompt.dispatchEvent(new Event('close'));
  };
  vm.runInNewContext(source('run-setup'),ctx);
  const submit=()=>ctx.acceptStructureDraft({text:CPInputs.template,name:'new.xyz'},form);
  return {ctx,submit,answer,prompt,form,raw};
}
test('Structure wizard waits for explicit replacement, including after Escape, and skips confirmation for a clean draft',async()=>{
  const {ctx,submit,answer,prompt}=structureWizard(),old=ctx.draft;
  for(const value of ['cancel',undefined]){
    prompt.returnValue='replace';
    const pending=submit();assert.ok(prompt.open);assert.equal(ctx.draft,old);
    answer(value);assert.equal(await pending,false);assert.equal(ctx.draft,old);
  }
  const pending=submit();answer('replace');await pending;
  assert.equal(ctx.page,'input');assert.equal(ctx.draft.name,'new.xyz');
  const saved=ctx.draft;saved.dirty=false;submit();
  assert.equal(prompt.open,false);assert.notEqual(ctx.draft,saved);
});
test('An old replacement cannot overwrite a saved, edited, or switched input',async()=>{
  for(const change of [
    c=>{c.draft.dirty=false;},c=>{c.draft={...c.draft};},c=>{c.draft.config.project='edited';},
    (c,raw)=>{raw.value='new text';},c=>{c.task={name:'task.inp'};}
  ]){
    const {ctx,raw,submit,answer}=structureWizard();
    ctx.draft.rawChanged=true;
    const pending=submit();change(ctx,raw);const current=ctx.draft;
    answer('replace');await assert.rejects(pending,/已更改/);
    assert.equal(ctx.draft,current);assert.equal(ctx.page,undefined);
  }
  const {ctx,submit,form,answer}=structureWizard(),old=ctx.draft;
  const pending=submit();form.isConnected=false;answer('replace');
  assert.equal(await pending,false);assert.equal(ctx.draft,old);
});
test('Card editors submit only fields whose final values differ from the original',()=>{
  const window={};vm.runInNewContext(source('watch-views'),{window});
  const {changedFields}=window.WatchViews;
  const a={tint:'#65cee7',alpha:30,metric:'energy'};
  assert.deepEqual({...changedFields(a,{alpha:30,tint:'#65cee7'})},{});
  assert.deepEqual({...changedFields(a,{metric:'energy',alpha:18})},{alpha:18});
  assert.deepEqual({...changedFields({tint:''},{tint:'#83aaff'})},{});
  assert.deepEqual({...changedFields(a,{tint:''})},{tint:''});
});
test('Workflow undo restores the original step and does not overwrite a newer workflow',()=>{
  const code=source('workspace21'),start=code.indexOf("on('wf-remove',"),end=code.indexOf("for(const [id,d]",start);
  const steps=[{name:'first'},{name:'second',args:{atoms:[0,1]}},{name:'third'}];
  const c={busy:false,hasPending:()=>false,runId:'',steps:steps.slice(),chosen:1,update(){},
    on(id,fn){assert.equal(id,'wf-remove');c.remove=fn;},toast(text,delay,action){c.undo=action?.run;}};
  vm.runInNewContext(code.slice(start,end),c);
  c.remove();assert.deepEqual(c.steps,[steps[0],steps[2]]);
  c.undo();assert.equal(c.chosen,1);assert.deepEqual(c.steps,steps);
  c.remove();const draft={name:'edited'};c.steps[0]=draft;c.undo();
  assert.deepEqual(c.steps,[draft,steps[2]]);
  c.chosen=0;c.busy=true;c.remove();assert.deepEqual(c.steps,[draft,steps[2]]);
});

test('card blur is opt-in, survives theme changes and starts in every renderer from the same preference',()=>{
  const pref='cp2k.appearance.v1';
  const saved=T.normalize({theme:'orbit',cardGlass:true,finish:'solid'});
  assert.equal(boot(1280,{}).dataset.cardGlass,'off');
  assert.equal(boot(1280,{[pref]:'{"finish":"glass","cardGlass":"false"}'}).dataset.cardGlass,'off');
  const next=T.select(saved,'day');
  assert.equal(boot(1280,{[pref]:JSON.stringify(next)}).dataset.cardGlass,'on');
  assert.equal(T.normalize(next).finish,'solid');
});
