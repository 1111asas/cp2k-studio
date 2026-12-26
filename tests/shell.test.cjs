'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const T=require('../domain/appearance222.js'),commands=require('../domain/commands20.js');
const source=name=>fs.readFileSync(require.resolve('../app/'+name+'.js'),'utf8');
function boot(innerWidth,preferences){
  const root={dataset:{},style:{setProperty(k,v){this[k]=v;}},classList:{toggle(){}}};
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
