'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const monitor=require('../domain/monitor.js'),A=require('../domain/analysis.js');
const {scanner}=require('../app/analysis22.worker.js'),{calculate,cellTable}=require('../app/analysis22.trajectory.js');
const {plan}=require('../live-trajectory.cjs'),excel=require('../domain/excel.js');
const streams=require('../analysis22.cjs');
const {createHost}=require('../automation-host.cjs');
const step=n=>n+' '+(n*.5)+' 0.2 '+(n===1?2500:n===4998?250:300)+' -12 -11.8 0.1\n';
const full=Array.from({length:5000},(_,i)=>step(i+1)).join('');
const series={kind:'series',format:'ener',quantity:'temperature',sourceFile:'data.ener',unit:'K'};
test('geometry convergence is independent of process, scheduler and SCF status',()=>{
  for(const runType of ['GEO_OPT','CELL_OPT']){
    const p=monitor.create({runType});
    const raw=['GLOBAL| Run type '+runType,'SCF run converged in 4 steps',
      'OPT| Step number 3','OPT| Total energy [hartree] -12.03','OPT| Maximum step size .001',
      'OPT| Convergence limit for maximum step size .005','OPT| RMS step size .0005',
      'OPT| Maximum gradient 4.2D-04','OPT| Convergence limit for maximum gradient 4.5E-4',
      'OPT| RMS gradient 0.0003','OPT| Convergence limit for RMS gradient 0.0002',
      '*** MAXIMUM NUMBER OF OPTIMIZATION STEPS REACHED ***','PROGRAM ENDED AT NOW'].join('\r\n');
    for(let i=0;i<raw.length;i+=19)p.feed(raw.slice(i,i+19));
    const s=p.end('completed');
    assert.equal(s.geometryStatus,'max_steps');assert.equal(s.status,'completed');assert.equal(s.scfConverged,true);
    assert.equal(s.step,3);assert.equal(s.optEnergy,-12.03);assert.equal(s.maxForce,4.2e-4);
    assert.equal(s.rmsForceLimit,.0002);assert.equal(s.maxDisplacementLimit,.005);
    assert.deepEqual(s.series.maxForceLimit,[{x:3,y:4.5e-4}]);
    assert.equal(plan('&GLOBAL\n PROJECT mol\n RUN_TYPE '+runType+'\n&END GLOBAL\n&MOTION\n&PRINT\n&TRAJECTORY\n FILENAME =last.xyz\n&END\n&END\n&END','mol').file,'last.xyz');
    for(const [line,status] of [['*** GEOMETRY OPTIMIZATION COMPLETED ***','converged'],['STOPPED on user request','stopped'],['[ ABORT ]','failed'],['','unknown']]){
      const state=monitor.create({runType}).feed(line+'\nPROGRAM ENDED AT NOW').end('completed');
      assert.equal(state.geometryStatus,status);assert.equal(state.scfConverged,null);
    }
  }
  assert.equal(monitor.create().feed('GLOBAL| Run type ENERGY\nPROGRAM ENDED AT NOW').end('completed').geometryStatus,null);
});
test('complete source statistics and streamed JSON preserve both tails, independent of the graph cap',()=>{
  const current=monitor.create({format:'ener'}).feed(full).snapshot();
  assert.ok(current.series.temperature.length<=4096);
  const scan=scanner({...series,offset:4998,limit:2,output:'json',steps:[2,5,4998,5000]},monitor);
  let text='',result;
  for(let i=0;i<full.length;i+=4013){const r=scan.feed(full.slice(i,i+4013),i+4013>=full.length);text+=r.text;result=r.result;}
  assert.equal(result.stats.maxPoint.x,1);assert.equal(result.stats.max,2500);
  assert.equal(result.stats.minPoint.x,4998);assert.equal(result.matched.max.value,300);
  assert.equal(result.points[0].x,4999);assert.equal(result.totalCount,5000);
  assert.equal(JSON.parse(text).points.length,5000);
  const ranged=scanner({...series,scope:'range',first:3,last:5},monitor).feed(full,true).result;
  assert.equal(ranged.totalCount,3);assert.equal(ranged.stats.mean,300);
  const plot=scanner({...series,output:'plot'},monitor).feed(full,true).result;
  assert.ok(plot.envelope.length<4096);assert.equal(plot.envelope[0].y,2500);assert.equal(plot.envelope.at(-1).x,5000);
  assert.ok(plot.envelope.some(p=>p.y===250));assert.equal(plot.totalCount,5000);
  const book=scanner({...series,output:'xlsx',labels:{temperature:['温度','K']}},monitor,excel).feed(full,true);
  assert.match(Buffer.from(book.workbook).toString(),/2500<\/v>/);
});
test('repeated steps preserve all observations but cannot be mapped silently to a frame',()=>{
  const data=step(1)+step(2)+step(1)+step(3).trimEnd();
  const r=scanner({...series,steps:[1,2,3,3]},monitor).feed(data,true).result;
  assert.equal(r.totalCount,4);assert.equal(r.points[2].segment,2);assert.equal(r.matched.count,1);
  assert.equal(r.matched.max.frame,2);assert.equal(r.stats.max,2500);
  assert.equal(r.stats.last.x,3);
});
test('source logs retain exact endings and provide bounded tail pagination',()=>{
  const utf8=scanner({kind:'log',output:'log'},monitor);
  const original='\uFEFF优化步 3\r\n能量 ✓',bytes=Buffer.from(original);
  let joined='',tail;
  for(let i=0;i<bytes.length;i++){
    tail=utf8.feed(bytes.subarray(i,i+1),i===bytes.length-1);joined+=tail.text;
  }
  assert.equal(joined,original);assert.equal(tail.result.lines.at(-1),'能量 ✓');
  const reader=scanner({kind:'log',output:'log',limit:2,offset:1},monitor);
  const first=reader.feed('a\r\nb\r'),second=reader.feed('\nc\nd',true);
  assert.deepEqual(second.result.lines,['b','c']);assert.equal(second.result.totalCount,4);
  assert.equal(first.text+second.text,'a\r\nb\r\nc\nd');
  const many=scanner({kind:'log',limit:5,offset:795},monitor).feed(Array.from({length:5000},(_,i)=>i+'\n').join(''),true);
  assert.deepEqual(many.result.lines,['4200','4201','4202','4203','4204']);
});
const traj={range:{first:1,last:6,stride:1},symbols:['O','H','O'],steps:[10,20,30,40,50,60],periodic:'XYZ',lattice:[[10,0,0],[0,10,0],[0,0,10]]};
const read=async i=>({coords:[0,0,0,1,0,0,[4,2.8,2.6,4,2.7,4][i],0,0]});
const compute=(o,f=read)=>calculate({...traj,...o},f,()=>{},A);
test('event rules retain atom IDs and consecutive intervals; gaps and minimum duration split events',async()=>{
  const rules=[{type:'hbond',i:1,j:2,k:3,cutoff:3.1,op:'formed'},{type:'distance',i:1,j:3,cutoff:3,op:'lt'}];
  const r=await compute({mode:'events',rules,minFrames:2});
  assert.equal(r.events.length,1);
  assert.deepEqual([r.events[0].first,r.events[0].last,r.events[0].firstStep],[2,3,20]);
  assert.deepEqual(r.events[0].indices,[1,2,3]);
  const changes=await compute({mode:'events',rules:[{type:'coordination',i:1,members:[1,2],cutoff:3,op:'changed'}],minFrames:2});
  assert.equal(changes.events.length,1);assert.equal(changes.events[0].values[0].previous,1);
  const leaving=await compute({mode:'events',rules:[{type:'region',i:3,axis:'X',min:0,max:3,op:'leave'}]});
  assert.deepEqual(leaving.events.map(e=>e.first),[4,6]);
  await assert.rejects(compute({mode:'events',rules:[{type:'distance',i:1,j:1,cutoff:1}]}),/互不相同/);
});
test('variable cells use exact step matches, report gaps and duplicates, and preserve raw block scatter',async()=>{
  const row=(n,a)=>n+' 0 '+a+' 0 0 0 10 0 0 0 10 1000';
  const cellText=[row(10,10),row(20,11),row(30,10),row(30,10),row(50,10),row(60,11)].join('\n');
  assert.equal(cellTable(cellText).get(30),null);
  const opt={mode:'rdf',groupA:[0],groupB:[2],cutoff:4,bins:8,blocks:2};
  const a=await compute({...opt,cellText}),b=await compute({...opt,blocks:1,cellText});
  assert.equal(a.frames,4);assert.equal(a.provenance.cellIssues.length,2);
  assert.equal(a.blocks.length,2);assert.ok(a.points.some(p=>p.blockSD>0));
  assert.deepEqual(a.points.map(p=>p.y),b.points.map(p=>p.y));
  const pair=await compute({...opt,compareFrames:2});
  assert.equal(pair.comparison.range.first,5);assert.equal(pair.range.last,2);
  assert.equal(pair.provenance.pairSamples,2);
});
test('authorized tokens bind a streamed export to the host-selected target and leave no partial data on cancellation',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-analysis-'));
  const target=path.join(dir,'export.json');t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const h={},handler=(name,fn)=>{h[name]=fn;};
  streams.register({handler});
  let cancel=false;
  const host=createHost({app:{getPath:()=>dir},handler,dialog:{showMessageBox:async()=>({response:1})},getWindow(){},terminal(){},dispatch:async({args})=>{
    const id=args._analysisStream;assert.ok(id);
    await h.analysisExport('write',id,'{"ok":');await h.analysisExport('write',id,'true}');
    await assert.rejects(h.analysisExport('finish',id),/无效/);
    if(cancel)throw Error('cancelled');
    return {_saveTo:{streamId:id,targetPath:args.saveTo,overwrite:args.overwrite}};
  }});
  const call=()=>host.external({name:'studio_data',args:{kind:'series',saveTo:target}});
  const r=await call();assert.equal(r.savedBytes,11);assert.deepEqual(JSON.parse(await fs.readFile(target)),{ok:true});
  await assert.rejects(call(),/EEXIST/);
  cancel=true;await assert.rejects(call(),/cancelled/);
  assert.deepEqual(await fs.readdir(dir),['export.json']);
});

test('trajectory worker preserves step labels, frame selection, timestamps and periodic displacements',async()=>{
  const S=require('../domain/science20.js');
  const payload={...traj,range:{first:2,last:6,stride:2},stepAxis:true,groupA:[0],groupB:[2],indices:[0,2],cutoff:4,axes:'XYZ'};
  const r=await calculate({...payload,mode:'distance'},read,()=>{},A,S);
  assert.deepEqual(r.points.map(p=>p.x),[20,40,60]);
  assert.deepEqual(r.points.map(p=>p.frame),[2,4,6]);
  const positions=async i=>({coords:[(7+i)%10,0,0,1,0,0,2,0,0],time:i*0.5});
  const m=await calculate({...payload,mode:'msd'},positions,()=>{},A,S);
  assert.equal(m.timed,true);
  assert.deepEqual(m.points.map(p=>[p.x,Math.round(p.y)]),[[0,0],[1,4],[2,16]]);
  await assert.rejects(calculate({...payload,mode:'msd'},async i=>({...await positions(i),time:i===3?NaN:i}),()=>{},A,S),/时间戳/);
});
