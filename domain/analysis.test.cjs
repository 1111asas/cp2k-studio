'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {geometry,series}=require('./analysis.js');
const box=[[10,0,0],[0,10,0],[0,0,10]],near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
const base={mode:'rdf',periodic:'XYZ',groupA:[0],groupB:[1],indices:[0,1],cutoff:5,bins:5};
test('selected-pair 3D RDF uses shell volume and the instantaneous cell volume',async()=>{
  const w=series(base);
  await w.add([0,0,0,9.5,0,0],1,box);
  await w.add([0,0,0,0.5,0,0],2,[[12,0,0],...box.slice(1)]);
  near(w.result().points[0].y,1100/(4*Math.PI/3));
  near(w.result().points[1].y,0);
  await assert.rejects(()=>w.add([0,0,0,1,0,0],3,[[9,0,0],...box.slice(1)]),/截断/);
});
test('XY periodicity keeps the normal distance unless planar RDF was requested',async()=>{
  const w=series({...base,mode:'planar',periodic:'XY'}),d=series({...base,mode:'distance',periodic:'XY'});
  const xy=[0,0,0,9.5,0,8];
  await w.add(xy,1,box);await d.add(xy,1,box);
  near(w.result().points[0].y,100/Math.PI);
  near(d.result().points[0].y,Math.hypot(.5,8));
  for(const periodic of ['XY','']){
    const n=series({...base,periodic});await n.add(xy,1,box);
    assert.equal(n.result().normalization,'density');assert.equal(n.result().events,0);
  }
  assert.throws(()=>series({...base,periodic:'X',mode:'planar'}),/两个周期/);
});
test('skew cells search neighbouring lattice translations and use perpendicular heights',()=>{
  const g=geometry([[10,0,0],[9,2,0],[0,0,9]],'XY');
  const v=g.delta([0,0,0,9.31,.98,0],1,0);
  near(Math.hypot(...v),Math.hypot(.31,-1.02));near(g.limit,1);
});
test('same-element RDF and coordination exclude self pairs',async()=>{
  const opt={...base,groupA:[0,1],groupB:[0,1]};
  for(const mode of ['rdf','coordination','distribution']){
    const w=series({...opt,mode});await w.add([0,0,0,.5,0,0],2,box);
    const r=w.result();assert.equal(r.pairCount,2);assert.equal(r.events,2);
    near(r.points[0].y,mode==='rdf'?1000/(4*Math.PI/3):1);
  }
});
test('angles place B at the vertex and reject degenerate vectors',async()=>{
  const a=series({...base,mode:'angle',indices:[0,1,2]});
  await a.add([1,0,0,0,0,0,0,1,0],22,box);near(a.result().points[0].y,90);
  await assert.rejects(()=>a.add([1,0,0,0,0,0,0,0,0],23,box),/长度为零/);
  assert.throws(()=>series({...base,groupA:[1]}),/不同/);
});
