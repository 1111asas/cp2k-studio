'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {stats,segments,derive,reduce,frameRange,differences,jpegPdf}=require('./graph20');
const xy=values=>values.map((y,x)=>({x,y}));
test('scientific plot statistics, fit, variance bands and calculus retain raw points',()=>{
  const raw=xy([1,3,5,7,9]),copy=JSON.stringify(raw);
  const result=stats(raw);
  assert.equal(result.mean,5);assert.equal(result.sigma,Math.sqrt(8));
  assert.deepEqual(derive(raw,'fit').fits[0],{slope:2,intercept:1,r2:1});
  assert.deepEqual(derive(raw,'smooth',3).points.map(p=>p.y),[2,3,5,7,8]);
  const band=derive(raw,'band',3).points;
  assert.equal(band[0].lo,1);assert.equal(band[0].hi,3);
  assert.deepEqual(derive(raw,'derivative').points.map(p=>p.y),[2,2,2,2,2]);
  assert.deepEqual(derive(raw,'integral').points.map(p=>p.y),[0,2,6,12,20]);
  assert.equal(JSON.stringify(raw),copy);
  assert.equal(derive([{x:0,y:0},{x:1,y:1},{x:3,y:9}],'derivative').points[1].y,2);
  assert.throws(()=>derive(raw,'smooth',2),/奇数/);
  assert.throws(()=>derive([{x:1,y:1},{x:1,y:3}],'derivative'),/递增/);
  assert.throws(()=>derive([{x:1,y:1},{x:1,y:3}],'fit'),/不同/);
});
test('no filtering, integration or reduction crosses SCF cycles',()=>{
  const a=xy([1,1,1,30,30,30]).map((p,i)=>({...p,cycle:i<3?1:2}));
  assert.deepEqual(derive(a,'smooth',5).points.map(p=>p.y),[1,1,1,30,30,30]);
  assert.deepEqual(derive(a,'integral').points.map(p=>p.y),[0,1,2,0,30,60]);
  assert.equal(segments(a).length,2);
  assert.equal(segments(reduce(a,3)).length,2);
  const big=Array.from({length:10000},(_,i)=>({x:i,y:i===5210?-12:i===5251?26:0}));
  const reduced=reduce(big,100);
  assert.ok(reduced.length<110);assert.equal(stats(reduced).max,26);assert.equal(stats(reduced).min,-12);
});
test('frame brushes use saved one-based frames and repeated CP2K sections retain differences',()=>{
  assert.deepEqual(frameRange([1,3,5,7,11],9,3),[2,4]);
  assert.equal(frameRange([null,1,5,9],2,4),null);
  const a='&SUBSYS\n &KIND O\n BASIS_SET DZVP\n BASIS_SET AUX_FIT old ! note\n &END\n &KIND H\n BASIS_SET DZVP\n &END\n&END';
  const b=a.replace('old','new').replace('! note','! other');
  assert.deepEqual(differences([{text:a},{text:b}]),[{key:'SUBSYS/KIND O/BASIS_SET [2]',values:['AUX_FIT old','AUX_FIT new']}]);
  assert.deepEqual(differences([{text:a},{text:a.toLowerCase().replaceAll('dzvp','DZVP').replaceAll('kind o','kind O').replaceAll('kind h','kind H').replaceAll('aux_fit','AUX_FIT')}]),[]);
});
test('PDF has correct binary offsets and embedded stream length',()=>{
  const pdf=Buffer.from(jpegPdf(Uint8Array.of(255,216,0,255,217),3200,1846)).toString('latin1');
  assert.match(pdf,/^%PDF-1\.4/);assert.match(pdf,/DCTDecode \/Length 5/);
  const offset=Number(pdf.match(/startxref\n(\d+)/)[1]);
  assert.equal(pdf.slice(offset,offset+4),'xref');
  for(const [i,m] of [...pdf.matchAll(/^(\d+) 00000 n /gm)].entries())assert.equal(pdf.slice(+m[1],+m[1]+7),(i+1)+' 0 obj');
});
