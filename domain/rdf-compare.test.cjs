'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const TrajectoryAnalysis=require('./analysis.js'),ScienceMath=require('./science20.js'),MoleculeViewer=require('../viewer/viewer.js');
const box=[[12,0,0],[0,12,0],[0,0,18]];
const opts={mode:'rdf',groupA:[0],groupB:[0,1,2,3],periodic:'XY',cutoff:6,bins:100,compareFrames:1};
test('fixed coordination uses raw distances, excludes equality and does not depend on histogram bins',async()=>{
  const xyz=[0,0,0,10,0,0,0,0,2.12,0,0,2.125];
  for(const bins of [2,25,100,257]){
    const w=TrajectoryAnalysis.series({...opts,bins,coordRadius:2.125});
    await w.add(xyz,1,box);await w.add(xyz,2,box);
    const r=w.result();
    assert.deepEqual(r.reference,{radius:2.125,count:4,coordination:2});
    assert.equal(r.centerSamples,2);assert.equal(r.binWidth,6/bins);
    assert.equal(r.points.at(-1).coordination,3);
    assert.equal(r.peaks.coordination,undefined);
  }
  const plane=TrajectoryAnalysis.series({...opts,mode:'planar',coordRadius:2.125});
  await plane.add(xyz,1,box);assert.equal(plane.result().reference.coordination,3);
  for(const coordRadius of [-1,0,6.1,Infinity,NaN])assert.throws(()=>TrajectoryAnalysis.series({...opts,coordRadius}),/配位半径/);
});
test('layered coordination divides by actual center samples and leaves automatic valley out of comparisons',async()=>{
  const w=TrajectoryAnalysis.series({...opts,groupA:[0,1],groupB:[2],coordRadius:2,layer:{axis:2,min:0,max:3,apply:'a'}});
  await w.add([0,0,0,0,0,5,0,0,1],1,box);
  await w.add([0,0,0,0,0,2,0,0,1],2,box);
  const r=w.result();
  assert.equal(r.centerSamples,3);assert.equal(r.reference.coordination,1);
  const x=TrajectoryAnalysis.series(opts);
  await x.add([0,0,0,1,0,0,2,0,0,3,0,0],1,box);
  const plain=x.result();
  assert.ok(plain.peaks.peak);assert.equal(plain.peaks.coordination,undefined);
  assert.equal(plain.reference,undefined);
});
function sceneFor(rows){
  const raw=rows.length+'\nframe\n'+rows.join('\n')+'\n';
  const scene={symbols:MoleculeViewer.parseXYZ(raw).symbols,indices:[],vectors:box,periodic:'XY'};
  const store=new Map(),window={addEventListener(){}},el={append(){},textContent:''};
  const scope={window,TrajectoryAnalysis,ScienceMath,MoleculeViewer,project:{files:[]},page:'structure',
    view:{getScene:()=>scene},activeStructure:{},trajectory:{name:'molecule.xyz',frames:1,raw},setTimeout,
    localStorage:{getItem:key=>store.get(key),setItem:(key,v)=>store.set(key,v)},
    document:{createElement:()=>({})},MutationObserver:class{observe(){}},$:()=>el,wrap:f=>f};
  vm.runInNewContext(fs.readFileSync(require.resolve('../app/analysis.js'),'utf8'),scope);
  return {api:window.StudioScience,scene,scope};
}
test('groups resolve arbitrary element cases, composition, explicit molecule selectors and manual names',async()=>{
  const {api,scene,scope}=sceneFor(['N 0 0 1','H 0 1 1','H 0 -1 1','H 1 0 1','O 6 0 1','O 7.2 0 1','Na 3 5 3']);
  assert.deepEqual([...(await api.resolveGroup('na'))],[6]);
  assert.deepEqual([...(await api.resolveGroup('NH₃'))],[0,1,2,3]);
  assert.deepEqual([...(await api.resolveGroup('分子：H3N'))],[0,1,2,3]);
  assert.deepEqual([...(await api.resolveGroup('分子:O2'))],[4,5]);
  await assert.rejects(()=>api.resolveGroup('H2O'),/没有可用/);
  assert.throws(()=>api.createGroup('名称','已选'),/请选择/);
  assert.throws(()=>api.createGroup('Na','1'),/元素/);
  assert.throws(()=>api.createGroup('全部','1'),/元素/);
  assert.throws(()=>api.createGroup('样本','9'),/编号/);
  assert.throws(()=>api.createGroup('字'.repeat(37),'2'),/36/);
  assert.deepEqual([...api.createGroup('活性 位点','1-3,5')],[0,1,2,4]);
  assert.deepEqual([...(await api.resolveGroup(' 活性 位点 '))],[0,1,2,4]);
  scene.indices=[5,6];assert.deepEqual([...api.createGroup('NH₃','已选')],[5,6]);
  assert.throws(()=>api.createGroup('NH3','1'),/已存在/);
  assert.deepEqual([...(await api.resolveGroup('NH3'))],[5,6]);
  assert.deepEqual([...(await api.resolveGroup('分子:NH3'))],[0,1,2,3]);
  assert.equal(api.availableGroups().includes('基底'),false);
  assert.equal((await api.availableGroups({infer:true})).includes('溶液'),false);
  api.createGroup('基底','1-4');
  assert.ok(api.availableGroups().includes('溶液'));
  assert.deepEqual([...(await api.resolveGroup('溶液'))],[4,5,6]);
  api.createGroup('溶液','7');assert.deepEqual([...(await api.resolveGroup('溶液'))],[6]);
  scope.trajectory=null;assert.equal(api.availableGroups().length,0);
});
test('completion discovers real water only on request, accepts manual overrides and never changes selection',async()=>{
  const {api,scene}=sceneFor(['O 1 0 0','H 1.96 0 0','H 1 .96 0','O 3 0 0','O 5 0 0']);
  assert.ok(!api.availableGroups().includes('水氧'));
  assert.ok((await api.availableGroups({infer:true})).includes('水氧'));
  assert.deepEqual([...(await api.resolveGroup('水氧'))],[0]);
  api.createGroup('水氧','4-5');assert.deepEqual([...(await api.resolveGroup('水氧'))],[3,4]);
  assert.deepEqual(scene.indices,[]);
});
test('summary, table and export use a common radius for arbitrary groups and retain raw cumulative counts',async()=>{
  const {api,scope}=sceneFor(['Na 0 0 0','Cl 1.4 0 0','Cl 1.6 0 0']);
  scope.trajectory.raw+='3\nsecond\nNa 0 0 0\nCl 1.3 0 0\nCl 1.45 0 0\n';
  scope.trajectory.frames=2;
  Object.assign(scope,{performance,pause(){},pausePreview(){},paintTable(){},StudioGraphs:{overlay(){}},
    CPPlots:{showSeries(name,x,y,points){
      scope.sheet={file:{name},data:{columns:[x,y],rows:points.map(p=>[p.x,p.y])}};
    }}});
  const pair={mode:'rdf',a:'Na',b:'Cl',bins:3,cutoff:6,compareFrames:1};
  const raw=await api.run(pair);
  assert.match(raw.summary,/中心数 1，箱宽 2 Å/);
  assert.match(raw.summary,/累计配位数见数据表/);
  assert.doesNotMatch(raw.summary,/首谷|固定配位数/);
  const r=await api.run({...pair,coordRadius:1.5});
  assert.match(r.summary,/配位数（< 1.5 Å）首段 1，末段 2/);
  assert.equal(r.summary,scope.sheet.science.summary);
  assert.deepEqual(scope.sheet.data.rows[0].slice(-2),[1,2]);
  assert.match(scope.sheet.file.text,/首段 · 固定配位数.*末段 · 固定配位数/);
  assert.equal(r.points[0].coordination,2);
  assert.equal(r.comparison.points[0].coordination,2);
});
