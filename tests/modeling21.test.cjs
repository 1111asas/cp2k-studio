'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../domain/modeling21.js');
const cell=[[10,0,0],[2,9,0],[1,-1,11]];
const atom=(element,x,y,z)=>({element,x,y,z});
const model=()=>M.create({name:'tests',cell,atoms:[atom('Fe',1,2,3),atom('N',2,2,3),atom('Fe',2,3,3),atom('F',2,3,4)]});
test('Structure protocol validates creation and isolates revisions',()=>{
  const s=M.session();
  const m=model();
  assert.equal(s.invoke('studio_structure_create',m).atomCount,4);
  m.atoms[0].x=20;
  const out=s.invoke('studio_structure_get');assert.equal(out.atoms[0].x,1);
  assert.throws(()=>s.invoke('create',{atoms:[atom('Xx',0,0,0)]}));
  assert.throws(()=>s.invoke('create',{atoms:[atom('C',0,1,NaN)]}));
  assert.throws(()=>s.invoke('create',{...m,cell:cell.map(()=>[0,0,0])}));
  const shifted=s.invoke('edit',{action:'translate',indices:[1,2],vector:[2,0,0],version:1});
  assert.equal(shifted.version,2);assert.equal(s.model().atoms[0].x,3);
  assert.throws(()=>s.invoke('edit',{action:'rename',name:'changed',version:1}));
  s.invoke('history',{action:'undo'});assert.equal(s.model().atoms[0].x,1);
  s.invoke('history',{action:'redo'});assert.equal(s.model().atoms[0].x,3);
  assert.equal(s.invoke('edit',{action:'repeat',counts:[2,4,3]}).atomCount,96);
  assert.deepEqual(s.model().cell,[[20,0,0],[8,36,0],[3,-3,33]]);
  assert.throws(()=>s.invoke('edit',{action:'repeat',counts:[100,100,100]}));
});
test('Triclinic fractional coordinates, distances, minimum-image contact and torsion',()=>{
  const m=model();
  assert.equal(M.measure(m,[1,2,3]).value,90);
  assert.equal(Math.abs(M.measure(m,[1,2,3,4]).value),90);
  const s=M.create({cell,unit:'fractional',atoms:[atom('H',0,.99,0),atom('C',0,.01,0)]});
  const result=M.check(s,{threshold:.25,indices:[1,2]});
  assert.equal(result.shortPairs,1);
  assert.ok(Math.abs(result.measurement.value-.02*Math.sqrt(85))<1e-10);
  const rotated=M.edit(m,{action:'rotate',indices:[2],degrees:90,pivot:[1,2,3],axis:[0,0,1]});
  assert.ok(Math.abs(rotated.atoms[1].y-3)<1e-10);
});
test('General slab cutting preserves stoichiometry, volume of material and in-plane periodicity',()=>{
  const m=model();
  for(const miller of [[0,0,1],[0,1,0],[1,0,0],[1,1,1],[-2,1,0],[3,4,-1],[0,0,-1],[2,2,2]]){
    const s=M.edit(m,{action:'slab',miller,layers:3,vacuum:8});
    assert.equal(s.atoms.length,12);assert.deepEqual(s.periodic,[true,true,false]);
    assert.ok(Math.abs(s.cell[0][0]*s.cell[1][1]*(s.cell[2][2]-8)-2970)<1e-7);
  }
});
test('Seeded fragment placement is reproducible, preserves intramolecular distances and fails atomically',()=>{
  const m=model(),args={action:'pack',count:8,seed:2,minDistance:1,atoms:[atom('C',0,0,0),atom('N',1.5,0,0)]};
  const a=M.edit(m,args);assert.deepEqual(a,M.edit(m,args));
  assert.equal(a.atoms.length,20);assert.ok(Math.abs(M.measure(a,[5,6]).value-1.5)<1e-10);
  assert.throws(()=>M.edit(m,{...args,minDistance:20}));assert.equal(m.atoms.length,4);
});
test('Adsorbates use nearest image and upper layers require explicit strain permission',()=>{
  const m=model();
  const ligand=[atom('Cl',0,0,0),atom('F',0,0,1.2)];
  const covered=M.edit(m,{action:'adsorb',indices:[1],height:1.9,atoms:ligand});
  assert.ok(Math.abs(M.measure(covered,[1,5]).value-1.9)<1e-10);
  assert.ok(Math.abs(M.measure(covered,[5,6]).value-1.2)<1e-10);
  const params={action:'interface',atoms:ligand,cell:[[8,0,0],[0,8,0],[0,0,8]],height:2,vacuum:12};
  assert.throws(()=>M.edit(m,params),/失配/);
  const stack=M.edit(m,{...params,scaleAtoms:true});
  assert.equal(stack.atoms.length,6);
  assert.equal(stack.atoms[4].z-stack.atoms[3].z,2);
  assert.ok(Math.abs(stack.cell[2][2]-16.2)<1e-10);
});
test('A saved project restores the selected revision, metadata, redo state and next serial',()=>{
  const s=M.session(),t=M.session();
  s.invoke('create',model());s.invoke('edit',{action:'group',indices:[2],group:'surface'});s.invoke('history',{action:'undo'});
  t.restore(JSON.parse(JSON.stringify(s.archive())));
  assert.deepEqual(t.summary(),s.summary());assert.equal(t.summary().canRedo,true);
  t.invoke('history',{action:'redo'});assert.equal(t.model().atoms[1].group,'surface');
  assert.equal(t.invoke('edit',{action:'rename',name:'continued'}).version,3);
  assert.throws(()=>t.restore({schema:1,items:[]}));
  assert.equal(t.model().name,'continued');
});
for(const format of M.formats)test('Format round trip: '+format,()=>{
  const m=model(),out=M.serialize(m,{format}),restored=M.parse({...out,unit:'angstrom'}).model;
  assert.equal(restored.atoms.length,m.atoms.length);
  for(const [i,a] of restored.atoms.entries()){
    const old=m.atoms[out.atomOrder[i]-1];
    assert.equal(a.element,old.element);
    for(const k of ['x','y','z'])assert.ok(Math.abs(a[k]-old[k])<1e-5,k+' '+a[k]+' '+old[k]);
  }
  if(format==='extxyz')assert.deepEqual(restored.cell,m.cell);
});
test('Fixed constraints and distinct KINDs persist through generated native input',()=>{
  const m=model();m.atoms[0].kind='Fe1';m.atoms[0].fixed=true;
  const d=M.draft(m,{runType:'GEO_OPT'});
  assert.match(d.text,/RUN_TYPE\s+GEO_OPT/);
  assert.match(d.text,/&FIXED_ATOMS/);
  const parsed=M.parse({format:'inp',text:d.text}).model;
  assert.equal(parsed.atoms[0].kind,'Fe1');assert.equal(parsed.atoms[0].fixed,true);
});


test('Templates, direct geometry adjustment, H saturation and contact relaxation work cleanly',()=>{
  assert.ok(M.templates.length>=10);
  const h2o=M.create(M.templates.find(x=>x.id==='h2o'));
  const stretched=M.edit(h2o,{action:'geometry',indices:[1,2],value:1.25});
  assert.ok(Math.abs(M.measure(stretched,[1,2]).value-1.25)<1e-6);
  const bent=M.edit(stretched,{action:'geometry',indices:[2,1,3],value:120});
  assert.ok(Math.abs(M.measure(bent,[2,1,3]).value-120)<1e-6);
  const c1=M.create({atoms:[atom('C',0,0,0)]});
  const ch4=M.edit(c1,{action:'saturate',indices:[1]});
  assert.equal(ch4.atoms.length,5);
  const crowded=M.create({atoms:[atom('Ar',0,0,0),atom('Ar',0.3,0,0)]});
  const relaxed=M.edit(crowded,{action:'relax',minDistance:1.5});
  assert.ok(M.measure(relaxed,[1,2]).value>0.8);
});

const template=id=>M.create(M.templates.find(x=>x.id===id));
test('Hydrogen placement refuses ambiguous multiple, aromatic and periodic sites without a new version',()=>{
  for(const id of ['co2','co','o2','benzene','graphene']){
    const s=M.session(),m=template(id);
    s.invoke('create',m);
    assert.throws(()=>s.invoke('edit',{action:'saturate'}),/键级|配位|无法安全/);
    assert.equal(s.summary().version,1);
    assert.deepEqual(s.model(),m);
  }
  const adsorbate=M.create({atoms:[atom('C',0,0,0),atom('Pt',2,0,0)]});
  assert.throws(()=>M.saturateH(adsorbate),/配位/);
});
test('Preview is non-mutating and predicts the neutral single-bond geometry used for the actual edit',()=>{
  const s=M.session();
  s.invoke('create',{atoms:[atom('C',0,0,0)]});
  const before=s.summary(),preview=s.invoke('check',{preview:'saturate'});
  assert.equal(preview.added,4);
  assert.equal(preview.sample.length,4);
  assert.deepEqual(s.summary(),before);
  s.invoke('edit',{action:'saturate',version:preview.version});
  for(const h of preview.sample){
    const a=s.model().atoms[h.index-1];
    assert.deepEqual(h.position,[a.x,a.y,a.z]);
    assert.ok(Math.abs(M.measure(s.model(),[1,h.index]).value-1.09)<1e-6);
  }
  assert.ok(Math.abs(M.measure(s.model(),[2,1,3]).value-109.47122)<1e-4);
  const m=M.create({atoms:[atom('C',0,0,0),atom('C',1.54,0,0)]});
  const saturated=M.saturateH(m);
  assert.equal(saturated.atoms.length,8);
  assert.equal(M.check(saturated).shortPairs,0);
  assert.throws(()=>M.saturateH(saturated),/没有可补氢/);
});
test('Geometry targets are checked against fixed constraints and the nearest periodic image',()=>{
  const p=M.create({atoms:[atom('C',.25,0,0),atom('C',3.75,0,0)],cell:[[4,0,0],[0,4,0],[0,0,4]]});
  assert.throws(()=>M.setGeometry(p,[1,2],3),/周期像/);
  const moved=M.setGeometry(p,[1,2],1);
  assert.equal(M.measure(moved,[1,2]).value,1);
  assert.equal(moved.atoms[1].x,3.25);
  p.atoms[0].fixed=p.atoms[1].fixed=true;
  assert.throws(()=>M.setGeometry(p,[1,2],1),/固定/);
  assert.throws(()=>M.edit(p,{action:'translate',vector:[1,0,0]}),/固定/);
  assert.throws(()=>M.edit(p,{action:'cell',cell,scaleAtoms:true}),/固定/);
  for(const [ids,val] of [[[1,2],1.3],[[1,2,3],109],[[1,2,3,4],-135]]){
    const m=model();
    m.atoms[ids.at(-1)-1].fixed=true;
    const next=M.setGeometry(m,ids,val);
    assert.deepEqual(next.atoms.slice(1),m.atoms.slice(1));
    assert.ok(Math.abs(M.measure(next,ids).value-val)<1e-5);
    m.atoms[0].fixed=true;
    assert.throws(()=>M.setGeometry(m,ids,val),/固定/);
  }
});
test('Contact cleanup preserves intact molecules, periodic sheets and fixed atoms',()=>{
  for(const t of M.templates){
    const m=M.create(t);
    assert.deepEqual(M.edit(m,{action:'relax'}),m,t.name);
    assert.equal(M.check(m,{preview:'relax'}).moved,0);
  }
  const m=M.create({atoms:[{...atom('Ar',0,0,0),fixed:true},atom('H',.1,0,0),atom('H',.84,0,0)]});
  const next=M.edit(m,{action:'relax'});
  assert.deepEqual(next.atoms[0],m.atoms[0]);
  assert.ok(M.measure(next,[1,2]).value>0.8);
  assert.ok(Math.abs(M.measure(next,[2,3]).value-.74)<1e-8);
  m.atoms[2].fixed=true;
  assert.throws(()=>M.relaxContacts(m),/固定/);
  assert.throws(()=>M.edit(m,{action:'relax',minDistance:0}),/阈值/);
});
