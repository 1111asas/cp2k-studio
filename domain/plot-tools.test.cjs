'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm');
function makeChart(storage=new Map()){
  const elements=new Map();
  const fake=()=>({clientWidth:604,clientHeight:261,style:{},classList:{toggle(){},remove(){}},dataset:{},innerHTML:'',
    insertAdjacentHTML(){},addEventListener(name,f){this[name]=f;},setPointerCapture(){},before(){},append(){},remove(){},
    setAttribute(){},getBoundingClientRect:()=>({left:0,top:0,width:604,height:261})});
  const $=id=>{if(!elements.has(id))elements.set(id,fake());return elements.get(id);};
  const state={
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    $,document:{createElement:fake},on:(name,callback)=>{$(name).onclick=callback;},icon:()=>'',icons(){},show(){},
    esc:s=>String(s),drawCursor(){},selectStep:x=>{state.step=x;},val:(x,n)=>x.toFixed(n),sci:x=>x.toExponential(2),
    chartKey:'energy',page:'overview',snap:{step:20,runType:'MD',series:{energy:[{x:0,y:-11.5},{x:20,y:-11.3}]}},
    source:{example:true},watchId:1,quantities:{energy:['势能','Ha','#abc'],residual:['SCF 收敛指标','','#abc']},
    trajectory:null,queryData:null,CPExcel:require('./excel.js'),label:k=>k,toast(){},api:{save:(n,data)=>{state.saved={n,data};return n;}}
  };
  vm.createContext(state);
  vm.runInContext(fs.readFileSync(require.resolve('../app/plot-tools.js'),'utf8')+'\nthis.plot=CPPlots;',state);
  state.plot.mount();state.plot.render();
  return state;
}
test('two measured observations have a line and two markers and preserve the original abscissas',async()=>{
  const s=makeChart(),el=s.$('plot');
  assert.match(el.innerHTML,/class="curve-line"[^>]+d="M[^"]+L/);
  assert.equal(el.innerHTML.match(/class="curve-point"/g).length,2);
  assert.match(s.$('graph-info').innerHTML,/2 个实测点/);
  el.onclick({clientX:s.queryData.r,clientY:99});
  assert.equal(s.step,20);
  s.$('quantity').options=[{value:'residual'},{value:'energy'}];
  await s.plot.exportCurrent();
  assert.equal(s.saved.n,'cp2k-monitor.xlsx');
  const data=Buffer.from(s.saved.data);
  assert.match(data.toString(),/<v>0<\/v>/);
  assert.match(data.toString(),/<v>20<\/v>/);
  assert.equal((data.toString().match(/<row r="/g)||[]).length,3);
});
test('dragging axis zones changes only their scale, panning is distinct from selection and reset restores both',()=>{
  const s=makeChart(),el=s.$('plot'),initial=s.queryData.range;
  const gesture=(x,y,u,v)=>{
    const event={button:0,pointerId:1,clientX:x,clientY:y},end={...event,clientX:u,clientY:v};
    el.onpointerdown(event);el.onpointermove(end);el.onpointerup(end);el.onclick(end);
  };
  gesture(250,250,370,250);
  const afterX=s.queryData.range;
  assert.ok(afterX.xmin>initial.xmin);assert.equal(afterX.ymin,initial.ymin);
  gesture(14,150,14,60);
  assert.ok(s.queryData.range.ymin>afterX.ymin);assert.equal(s.queryData.range.xmin,afterX.xmin);
  gesture(245,119,290,128);
  assert.equal(s.step,undefined);assert.ok(s.queryData.range.xmin<afterX.xmin);
  el.ondblclick();assert.deepEqual(s.queryData.range,initial);
  el.wheel({clientX:250,clientY:100,deltaY:-100,preventDefault(){}});
  assert.ok(s.queryData.range.xmin>initial.xmin&&s.queryData.range.ymin>initial.ymin);
  s.$('plot-reset').onclick();assert.deepEqual(s.queryData.range,initial);
});
test('SCF auto-follow fits both axes to recent small values and preserves the full plot and workbook',async()=>{
  const storage=new Map(),s=makeChart(storage),p=s.$('plot-count');
  const rows=Array.from({length:393},(_,i)=>({x:i+1,y:!i?14:(500-i)*1.e-9,cycle:1,iteration:i+1}));
  s.chartKey='residual';s.snap={series:{residual:rows},residualKind:'scf',runType:'ENERGY_FORCE'};
  s.plot.render();
  assert.equal(s.queryData.following,true);
  assert.equal(s.queryData.range.xmin,344);assert.equal(s.queryData.range.xmax,393);
  assert.ok(s.queryData.range.ymax<1e-6);
  assert.match(s.$('plot').innerHTML,/e-7/);
  assert.match(s.plot.temperatureNote(),/单点/);
  s.$('plot-all').onclick();
  assert.ok(s.queryData.range.ymax>14);assert.equal(s.queryData.data.length,393);
  p.value='20';p.onchange();
  rows.push({x:394,y:6.4e-8,cycle:1,iteration:394});
  s.plot.render();assert.equal(s.queryData.data.length,20);assert.equal(s.queryData.range.xmin,375);
  assert.equal(s.queryData.data.at(-1).x,394);
  await s.plot.exportCurrent();
  const xml=Buffer.from(s.saved.data).toString();
  assert.match(xml,/<v>14<\/v>/);assert.match(xml,/循环内迭代/);assert.match(xml,/<v>394<\/v>/);
  assert.equal(rows.length,394);
  const restored=makeChart(storage);assert.equal(restored.$('plot-count').value,20);
  assert.equal(restored.queryData.following,true);
});
test('SCF follow starts a fresh local axis on a new cycle, with manual pan and full-plot reset',()=>{
  const s=makeChart(),rows=[{cycle:1,iteration:50,x:1,y:12},{cycle:2,iteration:1,x:2,y:1e-7},{cycle:2,iteration:2,x:3,y:2e-7}];
  s.chartKey='residual';s.snap={series:{residual:rows},residualKind:'scf'};s.plot.render();
  assert.equal(s.queryData.data.length,2);assert.equal(s.queryData.range.xmin,1);assert.equal(s.queryData.range.xmax,2);
  const el=s.$('plot');el.wheel({clientX:300,clientY:110,deltaY:-100,preventDefault(){}});
  const held=s.queryData.range;
  assert.equal(s.queryData.following,false);assert.equal(s.queryData.data[0].cycle,2);
  rows.push({cycle:3,iteration:1,x:4,y:1});s.plot.render();
  assert.deepEqual(s.queryData.range,held);assert.equal(s.queryData.data[0].cycle,2);
  s.$('plot-follow').onclick();assert.equal(s.queryData.data.length,1);assert.equal(s.queryData.data[0].cycle,3);
  s.$('plot-reset').onclick();assert.equal(s.queryData.range.xmax,4);assert.match(s.queryData.xlabel,/累计/);
  assert.match(s.$('plot').innerHTML,/class="curve-line"[^>]+d="M[^"]+M[^"]+L[^"]+M/);
});
test('saved shortlists hide unrelated metrics, retain unavailable choices, and allow explicit selection',()=>{
  const storage=new Map([['cp2k.plot.preferences.v1',JSON.stringify({enabled:['residual','energy'],windowSize:12})]]);
  const s=makeChart(storage);
  s.quantities.temperature=['温度','K','#aaa'];s.snap.series.temperature=[{x:1,y:289}];
  s.plot.updateQuantities();
  assert.doesNotMatch(s.$('quantity').innerHTML,/温度/);assert.match(s.$('quantity').innerHTML,/编辑指标/);
  s.plot.choose('energy');assert.equal(s.chartKey,'energy');
  s.plot.updateQuantities();assert.equal(s.chartKey,'energy');
  s.plot.choose('temperature');assert.equal(s.queryData.xlabel,'MD 步');
  assert.deepEqual(JSON.parse(storage.get('cp2k.plot.preferences.v1')).enabled,['residual','energy']);
});

test('Ctrl drag scrubs existing MD frames and Shift brush updates the time range without panning',()=>{
  const s=makeChart(),el=s.$('plot'),q=s.queryData;
  const steps=[0,5,10,15,20];s.$('target').lastChild={setAttribute(){}};
  Object.assign(s,{trajectory:{steps},currentFrame:0,pause(){},setFrame(i){s.currentFrame=i;},GraphMath:require('./graph20.js'),
    window:{StudioTimeline:{setRange(a,b){s.selected=[a,b];}}},wrap:f=>f});
  const event=(t,m)=>({pointerId:5,type:'pointerup',button:0,clientX:q.l+t*(q.r-q.l),clientY:96,...m});
  el.onpointerdown(event(.15,{ctrlKey:true}));el.onpointermove(event(.76));el.onpointerup(event(.76));
  assert.equal(s.currentFrame,3);
  el.onpointerdown(event(.22,{shiftKey:true}));el.onpointermove(event(.8));el.onpointerup(event(.8));
  assert.deepEqual(s.selected,[2,4]);assert.deepEqual(s.queryData.range,q.range);
});
test('reference structures use configuration numbers for picking and workbook export, without adding MD steps',async()=>{
  const s=makeChart(new Map([['cp2k.plot.preferences.v1',JSON.stringify({enabled:['energy']})]]));
  const sample=require('./sample.json');
  s.snap=sample;s.quantities.distance=[sample.distanceLabel,sample.distanceUnit,'#abc'];s.watchId++;
  s.trajectory={frames:sample.frameCount,example:true,steps:Array(sample.frameCount).fill(null)};
  s.label=k=>k==='distance'?sample.distanceLabel:k;s.pause=()=>{};s.setFrame=i=>{s.currentFrame=i;};
  s.plot.updateQuantities();s.plot.render();
  assert.equal(s.chartKey,'distance');assert.equal(s.queryData.xlabel,'构型编号');
  assert.equal(s.queryData.data.length,sample.frameCount);
  assert.match(s.$('quantity').innerHTML,/参考构型/);
  const [x,y]=s.queryData.pts[2];s.$('plot').onclick({clientX:x,clientY:y});
  assert.equal(s.currentFrame,2);assert.equal(s.step,undefined);
  await s.plot.exportCurrent();
  const xml=Buffer.from(s.saved.data).toString();
  assert.ok(xml.includes(sample.distanceLabel));assert.match(xml,/构型编号/);assert.doesNotMatch(xml,/MD 步/);
  s.snap={runType:'MD',step:1,series:{energy:[{x:1,y:-5}]}};
  s.source={file:'md.out'};s.watchId++;s.plot.updateQuantities();
  assert.equal(s.chartKey,'energy');assert.doesNotMatch(s.$('quantity').innerHTML,/distance|参考构型/);
});
