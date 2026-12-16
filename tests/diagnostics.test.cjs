'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {collect,answer,statistics,selectionGeometry,analysis}=require('../domain/diagnostics.js');
const {create}=require('../domain/monitor.js');
const warning='*** WARNING in pw/pw_pool_types.F:296 :: hit max_cache ***';
const header='Step     Update method      Time    Convergence         Total energy    Change';
const row=(n,x)=>n+' Kerker/Diag.0.40E-01   21.9     '+x+'     -12.34567890 -1.02E+00';
function sample(lines){
  const log=lines.join('\r\n');
  const snap=create().feed(log).flush().snapshot();
  return collect(snap,log,{file:'/private/root/cp2k.out',project:'example'});
}
test('warning diagnosis uses actual warnings, counts and nearby SCF records without a scan',()=>{
  const evidence=sample(['GLOBAL| Run type ENERGY_FORCE',header,row(107,'0.0006'),
    warning,'',warning,'',warning,row(108,'1.93D-04')]);
  assert.equal(evidence.source.name,'cp2k.out');
  assert.equal(evidence.source.runType,'ENERGY_FORCE');
  assert.equal(evidence.warnings.length,1);
  assert.equal(evidence.warningCount,3);
  assert.equal(evidence.observedWarnings,3);
  assert.equal(evidence.warnings[0].count,3);
  assert.equal(evidence.warnings[0].lastLine,8);
  assert.match(evidence.warnings[0].context.join(' '),/108 Kerker/);
  assert.equal(evidence.scf.iteration,108);
  assert.equal(evidence.scf.converged,null);
  assert.equal(evidence.scf.trend,'首尾下降');
  const text=answer('当前计算重复提示 warning，怎么处理？',evidence);
  for(const m of [/hit max_cache/,/平面波/,/3 次/,/1.93e-4/,/108/,/无需停算/])assert.match(text,m);
  assert.doesNotMatch(text,/已接入|已收敛|已记录本轮 SCF 收敛/);
  assert.doesNotMatch(JSON.stringify(evidence),/private\/root/);
});
test('a new SCF cycle never inherits the previous trend or convergence verdict',()=>{
  const lines=[header,row(1,'1.0'),row(2,'1.0E-6'),'SCF run converged in 2 steps',header];
  const starting=sample(lines);
  assert.equal(starting.scf.iteration,null);assert.equal(starting.scf.convergence,null);
  assert.equal(starting.scf.converged,null);
  assert.doesNotMatch(answer('SCF收敛了吗',starting),/e-6/);
  const current=sample([...lines,row(1,'0.42')]);
  assert.deepEqual(current.scf.recent,[.42]);
  assert.equal(current.scf.trend,null);
  assert.equal(current.scf.converged,null);
  const failed=sample([...lines,row(1,'0.42'),'*** WARNING in qs_scf.F:230 :: SCF run NOT converged ***']);
  assert.equal(failed.scf.converged,false);
  assert.match(answer('有警告吗',failed),/未收敛/);
});
test('errors coexist with cache warnings and are not dismissed by the local answer',()=>{
  const e=sample([warning,'******* [ABORT] ******','* Missing kind definition for atom 3 *','***********','MPI_ABORT was invoked on rank 2']);
  assert.equal(e.source.status,'failed');assert.equal(e.errors.length,2);
  const text=answer('报错原因是什么',e);
  assert.match(text,/Missing kind/);assert.match(text,/MPI_ABORT/);assert.doesNotMatch(text,/无需停算/);
});
test('wrapped warning and retained monitor fallback are reported with bounded, scoped counts',()=>{
  const e=sample(['*** WARNING in qs_mo_types.F:590 :: Fermi-Dirac smearing includes the ***',
    '*** highest orbital. ***','MD| Step number 41']);
  assert.equal(e.warnings.length,1);assert.match(e.warnings[0].message,/highest orbital/);
  assert.equal(e.progress.step,41);
  const previous=collect({warnings:601,lastWarning:warning},'MD| Step number 5\n',{disconnected:true});
  assert.equal(previous.warningCount,0);assert.equal(previous.observedWarnings,601);
  assert.equal(previous.warnings[0].count,null);
  const text=answer('Warning 是什么？',previous);
  assert.match(text,/监控已断开/);assert.match(text,/平面波/);
  assert.doesNotMatch(text,/601 次/);
  const unrelated=sample(['*** WARNING in other.F:3 :: hit max_cache ***']);
  assert.doesNotMatch(answer('分析下 warning',unrelated),/平面波/);
});
test('the browser helper has no node dependencies, omits unrelated log text and redacts secrets',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../domain/diagnostics.js'),'utf8'),ctx);
  const log=[warning,'x'.repeat(76000),'unrelated input text',...Array.from({length:15},(_,i)=>
    '*** WARNING in test.F:'+i+' :: token=keep-private ***')];
  const e=ctx.CPDiagnostics.collect(null,log);
  assert.equal(e.warningCount,15);assert.equal(e.warnings.length,4);
  assert.doesNotMatch(JSON.stringify(e),/hit max_cache|unrelated|keep-private/);
  assert.equal(ctx.CPDiagnostics.answer('打开结构',e),'');
  assert.match(ctx.CPDiagnostics.answer('warning',ctx.CPDiagnostics.collect()),/没有日志片段/);
});
test('bounded summaries report all loaded points and a recent window, without raw arrays or chart metadata',()=>{
  const temperature=Array.from({length:2000},(_,i)=>({x:i,y:300+i,case:'/sensitive/path'}));
  const snap={series:{temperature,other:[{x:1,y:3}]},runType:'MD',step:1999,temperature:2299};
  const a=statistics(snap),ctx={diagnostics:collect(snap),analysis:a};
  assert.deepEqual([a.curves.temperature.all.count,a.curves.temperature.all.mean,a.curves.temperature.all.delta],[2000,1299.5,1999]);
  assert.equal(a.curves.temperature.recent.count,12);
  assert.equal(a.curves.temperature.recent.mean,2293.5);
  assert.doesNotMatch(JSON.stringify(a),/sensitive|other/);
  assert.ok(JSON.stringify(a).length<1000);
  assert.match(analysis('最近温度波动怎么样',ctx),/最近 12 点，均值 2293.5 K.*总体标准差/);
  assert.match(analysis('最近 50 步平均温度',ctx),/最近 50 点，均值 2274.5 K/);
  assert.match(analysis('分析一下当前计算',ctx),/第 1999 步.*\n\n温度最新值为 2299 K/);
  assert.equal(analysis('这个警告是什么',ctx),'');
  assert.match(analysis('温度为什么不显示',{diagnostics:collect({runType:'ENERGY_FORCE'})}),/ENERGY_FORCE 单点计算/);
});
test('a header followed by a partial SCF cycle does not reuse earlier high values',()=>{
  const parser=create().feed([header,row(1,'44.0'),row(2,'11.0'),header,row(107,'0.0002'),row(108,'0.0001'),''].join('\n'));
  const snap=parser.snapshot(),stats=statistics(snap);
  assert.deepEqual(stats.scfCycle,{iteration:108,rows:2,first:.0002,last:.0001});
  for(const k of ['scf','scfSeconds','scfEnergy','scfDelta','residual'])assert.equal(stats.curves[k].all.count,2);
  assert.deepEqual(collect(snap).scf.recent,[.0002,.0001]);
  assert.equal(statistics(parser.feed(header+'\n').snapshot()).scfCycle,null);
  assert.equal(statistics(parser.snapshot()).curves.residual,undefined);
});
test('selected geometry uses the actual periodic cell and never includes coordinates in the model snapshot',()=>{
  const scene={periodic:'XY',vectors:[[10,0,0],[0,10,0],[0,0,10]]};
  const atoms=[{symbol:'H',index:1,x:9.75,y:0,z:0},{symbol:'O',index:7,x:.25,y:0,z:0},{symbol:'H',index:8,x:.25,y:1,z:0}];
  const g=selectionGeometry(scene,{atoms});
  assert.deepEqual(g,{labels:['H1','O7','H8'],periodic:'XY',distanceABAngstrom:.5,distanceBCAngstrom:1,angleABCDegrees:90});
  const ctx={diagnostics:collect(),structure:{frame:8,selectionGeometry:g}};
  assert.match(analysis('这三个已选原子的键角是多少',ctx),/第 8 帧.*0.5 Å.*90°.*XY/);
  assert.equal(selectionGeometry({...scene,estimated:true},{atoms}).distanceABAngstrom,9.5);
  assert.equal(selectionGeometry(scene,{atoms:atoms.slice(0,1)}),null);
  assert.equal(selectionGeometry(scene,{atoms:[atoms[1],atoms[1],atoms[2]]}).angleABCDegrees,null);
});
