'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const CPTimeline=require('./timeline20.js'),monitor=require('./monitor.js');
const appFile=file=>fs.readFileSync(path.join(__dirname,'../app',file),'utf8');
function harness(snap,steps){
  const positions=[],ctx={window:{},CPTimeline,snap,trajectory:steps?{steps,frames:steps.length}:null,page:'structure',
    view:{},currentFrame:0,pause(){},pausePreview(){},setFrame(n){positions.push(n);}};
  // Exercise the same translated labels, units and MD channels as the renderer.
  const definitions=appFile('workspace.js').match(/const quantities=\{[\s\S]+?\n\};/)[0];
  const keys=appFile('workbench20.js').match(/const keys=(\[[^\n]+\]);/)[1];
  vm.runInNewContext(definitions+'\nconst StudioWorkbench={keys:'+keys+'};\n'+appFile('timeline20.js'),ctx);
  return {api:ctx.window.StudioTimeline,positions,ctx};
}
test('MD extrema use the exact saved steps, translated quantities, units and last restart',async()=>{
  const data=monitor.create({format:'ener'}).feed('7 3.5 0.1 300 -21 -20.9 1\n8 4 1 500 -99 -98 9\n9 4.5 0.3 320 -23 -22.7 2\n').snapshot();
  const {api,positions}=harness(data,[7,9,9]);
  const list=Array.from(api.availableMetrics());
  assert.equal(list.length,7);
  assert.equal(list.find(a=>a.key==='kineticEnergy').unit,'Ha');
  assert.equal(list.find(a=>a.key==='totalEnergy').label,'总能量');
  const p=await api.extreme('势能',false);
  assert.equal(p.step,9);assert.equal(p.frame,3);assert.equal(p.value,-23);assert.match(p.message,/-23 Ha/);
  assert.equal(p.matched,2);assert.equal(p.records,3);
  assert.equal((await api.extreme('KINETICenergy')).value,.3);
  assert.equal((await api.extreme('总能量')).step,7);
  assert.equal((await api.extreme('耗时')).value,2);
  assert.match((await api.temperature(false)).message,/300\.00 K/);
  assert.equal((await api.extreme('温度')).step,9);
  assert.deepEqual(positions,[2,2,0,2,0,2]);
});
test('no scene, non-MD run and unmatched steps never trigger a frame change',async()=>{
  const snap={runType:'ENERGY_FORCE',series:{energy:[{x:1,y:0}],temperature:[{x:3,y:70}]}};
  const {api,positions,ctx}=harness(snap,null);
  assert.equal(api.availableMetrics().length,0);
  ctx.trajectory={steps:[1,2],frames:2};
  assert.equal(api.availableMetrics().length,0);
  snap.runType='MD';snap.energyLabel='FORCE_EVAL 总能量';
  assert.equal(api.availableMetrics().length,0);
  await assert.rejects(api.temperature(),/MD 步/);
  assert.deepEqual(positions,[]);
});
test('the sample overview uses actual saved times, frame count, cell and measured channels',()=>{
  const ctx={window:{}};
  vm.runInNewContext(appFile('workspace.js')+'\nthis.cards=sampleMetrics;',ctx);
  const ref={frames:3,atoms:8,steps:[2,7,12]};
  const record={runType:'MD',cell:[6,7,8],series:{timeFs:[{x:2,y:1},{x:7,y:3.5},{x:12,y:6}],energy:[{x:2,y:-10},{x:12,y:-11}]}};
  const cards=ctx.cards(record,ref);
  assert.match(cards,/MD 2 – 12/);assert.match(cards,/-11\.00000/);assert.match(cards,/5\.00<small>fs/);
  assert.match(cards,/6 × 7 × 8 Å/);assert.doesNotMatch(cards,/温度|SCF|等待/);
  const other=ctx.cards({series:{temperature:[{x:2,y:301.5}]}},ref);
  assert.match(other,/301\.50/);assert.doesNotMatch(other,/势能|等待/);
});
test('the official reference trajectory has no invented MD steps, and extrema navigate by structure index',async()=>{
  const sample=require('./sample.json');
  const {api,positions}=harness(sample,Array(sample.frameCount).fill(null));
  const list=Array.from(api.availableMetrics());
  assert.equal(list.length,1);assert.equal(list[0].label,sample.distanceLabel);
  const min=await api.extreme('distance',false);
  assert.equal(min.frame,sample.series.distance.find(d=>d.y===Math.min(...sample.series.distance.map(p=>p.y))).x);
  assert.equal(min.step,undefined);assert.doesNotMatch(min.message,/MD|核步/);
  assert.deepEqual(positions,[min.frame-1]);
});
test('the reference card follows the preview frame, opens the graph and leaves MD preferences intact',async()=>{
  const sample=require('./sample.json'),actual=require('../viewer/viewer.js').parseXYZ(fs.readFileSync(require.resolve('../viewer/sample.xyz'),'utf8')).meta;
  const value={},properties=new Map(),path={setAttribute(name,value){this[name]=value;}};
  const graph={style:{setProperty:(k,v)=>properties.set(k,v)},querySelector:()=>path};
  const card={dataset:{curve:'distance'},style:{},classList:{toggle(){}},querySelector:k=>k==='strong'?value:graph};
  const host={dataset:{},children:[card]},toggle={getAttribute:()=> 'true'};
  const actions=[];
  const ctx={window:{},liveScene:false,source:null,exampleCache:{sample},previewMeta:actual,previewFrame:0,
    localStorage:{getItem:k=>k==='cp2k.studio.workbench.2'?JSON.stringify({order:['temperature']}):null},
    $:id=>id==='frame-cards'?host:toggle,show:(el,shown)=>{el.visible=shown;},esc:String,icon:()=>'',icons(){},
    wrap:f=>f,pausePreview(){},val:(n,d)=>n.toFixed(d),loadSample:i=>actions.push(i),CPPlots:{choose:k=>actions.push(k)}};
  const defs=appFile('workspace.js').match(/const quantities=\{[\s\S]+?\n\};/)[0];
  vm.runInNewContext(defs+'\n'+appFile('workbench20.js')+'\nconst StudioWorkbench=window.StudioWorkbench;\n'+appFile('eclipse.js'),ctx);
  ctx.updateFrameCards();
  assert.equal(host.visible,true);assert.equal(value.textContent,sample.series.distance[0].y.toFixed(3));
  assert.ok(host.innerHTML.includes(sample.distanceLabel));assert.match(card.title,/构型 1/);
  ctx.previewFrame=actual.frames-1;ctx.updateFrameCards();
  assert.equal(value.textContent,sample.series.distance.at(-1).y.toFixed(3));
  assert.equal(properties.get('--cx'),'100%');assert.ok(path.d.startsWith('M'));
  await card.onclick();assert.deepEqual(actions,[actual.frames-1,'distance']);
  const picked=ctx.window.StudioWorkbench.pick([{key:'energy'},{key:'temperature'}]);
  assert.deepEqual(Array.from(picked,x=>x.key),['temperature']);
});
