// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../domain/modeling21.js');
const atom=(element,x=0,y=0,z=0)=>({element,x,y,z});
const make=(atoms,bondEdits,extra={})=>M.create({atoms,bondEdits,...extra});
const pair=(a,b,d,order)=>make([atom(a),atom(b,d)],[[1,2,order]]);
const sat=(m,list)=>M.edit(m,{action:'saturate',indices:list});
const nH=m=>m.atoms.filter(a=>a.element==='H').length;
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
test('Hand-drawn single, double and triple bonds take precedence over distances',()=>{
  for(const [order,count,angle] of [[1,6,109.47122],[2,4,120],[3,2,180]]){
    for(const d of [1.21,1.54,2.6]){
      const m=pair('C','C',d,order),p=sat(m);
      assert.equal(nH(p),count);
      assert.deepEqual(p.atoms.slice(0,2),m.atoms);
      assert.deepEqual(p.bondEdits[0],[1,2,order]);
      near(M.measure(p,[2,1,3]).value,angle);
      assert.throws(()=>sat(p),/没有可补氢/);
    }
  }
});
test('Aromatic loop completes one H per site, selection edits exactly the requested sites',()=>{
  const ring=Array.from({length:6},(_,i)=>atom('C',1.39*Math.cos(i*Math.PI/3),1.39*Math.sin(i*Math.PI/3)));
  const links=ring.map((_,i)=>[i+1,(i+1)%6+1,i%2+1]);
  for(const edits of [links,links.filter(edge=>edge[2]===2)]){
    const benzene=sat(make(ring,edits));assert.equal(nH(benzene),6);
    for(let i=0;i<6;i++){
      near(M.measure(benzene,[i+1,i+7]).value,1.09);
      near(Math.hypot(benzene.atoms[i+6].x,benzene.atoms[i+6].y),2.48);
    }
    const selected=sat(make(ring,edits),[1,3]);
    assert.equal(nH(selected),2);
    assert.deepEqual(selected.bondEdits.slice(-2),[[1,7,1],[3,8,1]]);
    assert.equal(nH(sat(selected)),6);
  }
});
test('Explicit nonedges, existing H/D/T, and nearby nonbonded ends are not double-counted',()=>{
  const split=pair('C','C',1.4,0);
  const result=sat(split);assert.equal(nH(result),8);assert.deepEqual(result.bondEdits[0],[1,2,0]);
  const bent=make([atom('C'),atom('C',1.5),atom('C',.6,1.4)],[[1,2,1],[2,3,1]]);
  assert.equal(nH(sat(bent)),8);
  const V=require('../viewer/viewer.js'),parsed=V.parseXYZ(M.xyz(bent));
  assert.deepEqual(V.styledBonds(parsed.frames[0],parsed.symbols,bent.bondEdits,M.manualGroups(bent)),[[0,1,1],[1,2,1]]);
  for(const h of ['H','D','T']){
    const initial=make([atom('C'),atom('O',1.3),atom(h,-.54,.94)],[[1,2,2]]);
    const p=sat(initial);
    assert.equal(p.atoms.length,4);near(p.atoms[3].z,0);near(M.measure(p,[3,1,4]).value,120,.3);
    assert.throws(()=>sat(p),/没有可补氢/);
  }
});
test('Common neutral sites and drawn nitrile, carbonyl, alcohol and amine',()=>{
  for(const [a,b,order,count] of [['C','N',3,1],['C','O',2,2],['C','O',1,4],['C','N',1,5],['C','N',2,3],['N','N',2,2],['C','Cl',1,3]]){
    const m=sat(pair(a,b,1.55,order));assert.equal(nH(m),count,a+' '+b);
  }
  for(const [e,count] of [['N',3],['O',2],['Si',4],['C',4]]){
    assert.equal(nH(sat(make([atom(e)]))),count);
  }
});
test('Repeated images, unsupported ligands, impossible valence and overlapping endpoints leave no partial edit',()=>{
  const cell=[[1.5,0,0],[0,10,0],[0,0,10]];
  for(const m of [make([atom('C')],[],{cell}),pair('C','H',1.09,2),pair('C','O',1.5,3),
      pair('C','Pt',2,1),pair('C','C',0,1),make([atom('C'),atom('C',1.2),atom('C',-1.2)],[[1,2,3],[1,3,2]]),
      make([atom('C'),atom('C',2.18),atom('H',1.09)],[[1,3,1],[2,3,1]])]){
    const s=M.session();s.invoke('create',m);
    assert.throws(()=>s.invoke('edit',{action:'saturate'}),/键级|配位|周期|重叠/);
    assert.equal(s.summary().history.length,1);
    assert.deepEqual(s.model(),m);
  }
});
test('Preview, application, history and full JSON export preserve atom numbers and constraints',()=>{
  const s=M.session(),m=make([{...atom('C'),fixed:true,kind:'C1',group:'mol'},atom('O',1.54)],[[1,2,2]]);
  s.invoke('create',m);
  const p=s.invoke('check',{preview:'saturate',indices:[1]});assert.equal(p.added,2);
  assert.equal(s.summary().history.length,1);
  s.invoke('edit',{action:'saturate',indices:[1],version:p.version});
  const result=s.model();assert.deepEqual(result.atoms[0],m.atoms[0]);
  assert.deepEqual(result.bondEdits,[[1,2,2],[1,3,1],[1,4,1]]);
  for(const a of p.sample){
    const h=result.atoms[a.index-1];assert.deepEqual([h.x,h.y,h.z],a.position);
  }
  const copy=M.parse({format:'json',text:M.serialize(result,{format:'json'}).text}).model;
  assert.deepEqual(copy,result);
  s.invoke('history',{action:'undo'});assert.deepEqual(s.model(),m);
  s.invoke('history',{action:'redo'});assert.deepEqual(s.model(),result);
});
