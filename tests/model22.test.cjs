'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const M=require('../domain/modeling21.js'),calc=require('../model22.cjs');
const tpl=id=>M.create(M.templates.find(t=>t.id===id));
const atom=(element,x,y,z)=>({element,x,y,z});
const cell=[[12,0,0],[0,12,0],[0,0,12]];
test('Managed geometry preserves the submitted KIND order, groups, partial constraints and parent revision',()=>{
  const base=tpl('cu111');
  base.atoms[0].group='surface';base.atoms[0].kind='Cu1';
  const model=M.create(M.edit(base,{action:'fix',indices:[10],fixedAxes:'XZ'}));
  const input=M.draft(model,{runType:'GEO_OPT'}).text;
  assert.match(input,/COMPONENTS_TO_FIX XZ/);
  const snap=M.linkedSnapshot(input,model,7);assert.equal(snap.version,7);
  const frame=M.parse({text:M.xyz(model),format:'xyz'}).model;
  frame.atoms[9].y+=.05;
  const a=M.frameModel(frame,snap,{managed:true,source:{frame:6,step:100,file:'new.xyz'}}).model;
  assert.equal(a.atoms[0].group,'surface');assert.equal(a.atoms[0].kind,'Cu1');
  assert.equal(a.atoms[9].fixedAxes,'XZ');assert.equal(a.atoms[9].y,frame.atoms[9].y);
  assert.equal(a.atoms.filter(a=>a.fixed).length,10);assert.equal(a.parentVersion,7);
  assert.deepEqual(a.cell,model.cell);assert.deepEqual(a.periodic,model.periodic);
  assert.equal(a.frameSource.frame,6);
  const independent=M.frameModel(frame,snap);
  assert.ok(independent.warnings.length);assert.equal(independent.model.atoms[0].fixed,undefined);
  const changed=M.edit(model,{action:'set',indices:[15],vector:[1,3,4]});
  const raw=M.linkedSnapshot(input,changed,9);
  assert.equal(raw.version,null);assert.equal(raw.model.atoms[0].group,undefined);
  const partial=M.parse({text:M.serialize(model,{format:'poscar'}).text,format:'poscar'}).model;
  assert.equal(partial.atoms[9].fixedAxes,'XZ');
  assert.match(M.draft(model,{runType:'CELL_OPT'}).text,/RUN_TYPE\s+CELL_OPT\b/);
});
test('Atom order mismatch requires an explicit 1-based bijection and preserves absolute coordinates',()=>{
  const model=tpl('h2o');model.atoms[0].kind='Ow';
  const snapshot=M.linkedSnapshot(M.draft(model).text,model,3);
  const frame=M.create({atoms:[model.atoms[1],model.atoms[2],atom('O',-4,-1,12)]});
  assert.throws(()=>M.frameModel(frame,snapshot,{managed:true}),/原子 #1/);
  assert.throws(()=>M.frameModel(frame,snapshot,{atomOrder:[2,2,1]}),/重复/);
  const corrected=M.frameModel(frame,snapshot,{atomOrder:[2,3,1]}).model;
  assert.equal(corrected.atoms[2].kind,'Ow');assert.equal(corrected.atoms[2].x,-4);
});
test('Combined rules select surface layers, connected components, neighbors and frame-specific changes',()=>{
  assert.deepEqual(M.selectRule(tpl('cu111'),{layer:1,element:'Cu'}),[1,2,3,4,5,6,7,8,9]);
  const m=tpl('h2o');m.atoms[0].kind='Ow';
  assert.deepEqual(M.selectRule(m,{kind:'Ow',coordination:2,neighbor:'H',cutoff:1.3}),[1]);
  assert.deepEqual(M.selectRule(m,{connected:1}),[1,2,3]);
  assert.deepEqual(M.selectRule(m,{element:'H',around:1,cutoff:1.1,z:[-.1,.1]}),[2,3]);
  m.atoms[1].x=5;assert.deepEqual(M.selectRule(m,{connected:1}),[1,3]);
});
test('Surface candidates are generated independently and equivalent rotations are removed',()=>{
  const m=tpl('cu111'),base=JSON.stringify(m);
  assert.equal(M.candidateModels(m,{type:'vacancy'}).length,9);
  assert.equal(M.candidateModels(m,{type:'replace',element:'Sn',indices:[1,2,3]})[2].model.atoms[2].element,'Sn');
  const ads={type:'adsorb',atoms:tpl('h2o').atoms,indices:[19,20,22],heights:[2,2.5],angles:[0,360],siteType:'hollow',neighborCutoff:3};
  const result=M.candidateModels(m,ads);assert.equal(result.length,2);assert.equal(result[0].model.atoms.length,30);
  assert.equal(JSON.stringify(m),base);assert.throws(()=>M.candidateModels(m,{...ads,angles:new Array(101).fill(0)}),/候选过多/);
});
test('Mixture placement uses fractional C ranges and exclusion slabs, density, salt and reproducible seed',()=>{
  const m=M.create({atoms:[atom('Al',1,1,1)],cell});
  const args={seed:341,region:[.25,.95],exclude:[.55,.7],minDistance:1.4,
    components:[{density:.2,template:'h2o'},{count:1,element:'Na'},{count:1,element:'Cl'}]};
  const a=M.fillMixture(m,args),b=M.fillMixture(m,args);
  assert.deepEqual(a,b);assert.ok(Math.abs(a.report.volume-.55*12**3)<1e-6);
  assert.equal(a.report.components[0].count,6);assert.equal(a.model.atoms.length,21);
  for(const atom of a.model.atoms.slice(1)){
    const z=atom.z/12;assert.ok(z>=.25&&z<=.95&&(z<.55||z>.7));
  }
  assert.throws(()=>M.fillMixture(m,{...args,exclude:[.1,.99]}),/排除/);
  assert.throws(()=>M.fillMixture(m,{...args,minDistance:20}),/未修改模型/);
  assert.equal(m.atoms.length,1);
});
test('Modeling actions are discoverable and validate through the shared MCP catalog',()=>{
  const {validate}=require('../mcp-stdio.cjs'),{access}=require('../automation-host.cjs');
  for(const [name,args] of Object.entries({rules:{rule:{layer:1}},candidates:{action:'generate',type:'vacancy'},fill:{components:[{template:'h2o',count:1}]},optimize:{action:'preview',method:'UFF',charge:0,perceive:true},crystal:{action:'symmetry'}})){
    const method='studio_structure_'+name;
    assert.equal(validate('studio_call',{name:method,args}).name,method);
    if(['optimize','crystal'].includes(name))assert.equal(access(method,args),'system');
  }
  assert.throws(()=>validate('studio_structure_optimize',{action:'preview',code:'arbitrary'}));
  assert.throws(()=>validate('studio_structure_edit',{action:'fix',fixedAxes:'ABC'}));
});
test('Optional workers check method applicability, preview results and preserve fixed atoms',async t=>{
  const sender={};
  let available;
  try{available=await calc.invoke(sender,{action:'detect'});}catch(e){return t.skip('Python unavailable · '+e.message);}
  const preopt=(model,method,options={})=>calc.invoke(sender,{action:'preopt',model,method,charge:0,perceive:true,steps:5,...options});
  await assert.rejects(preopt(tpl('cu111'),'UFF'),/周期/);
  await assert.rejects(preopt(tpl('h2o'),'EMT'),/金属/);
  if(available.ase){
    const m=tpl('cu111'),r=await preopt(m,'EMT');
    assert.equal(r.fixedCount,9);assert.deepEqual(r.model.atoms.slice(0,9),m.atoms.slice(0,9));
    assert.ok(r.energy<=r.initialEnergy);assert.ok(Number.isFinite(r.maxForce));
  }
  if(available.rdkit){
    for(const method of ['MMFF94','UFF']){
      const m=tpl('h2o');m.atoms[0].fixed=true;m.atoms[1].x=1.01;
      const r=await preopt(m,method);assert.ok(r.energy<r.initialEnergy);
      assert.equal(r.energyUnit,'eV');assert.equal(r.model.atoms[0].x,0);
      assert.equal(r.topology,'[H]O[H]');
    }
  }
  if(available.spglib){
    const r=await calc.invoke(sender,{action:'primitive',model:tpl('si_diamond')});
    assert.equal(r.number,227);assert.equal(r.model.atoms.length,2);
    assert.equal((await calc.invoke(sender,{action:'conventional',model:r.model})).model.atoms.length,8);
  }
});
test('Python child cancellation is isolated by window and releases the active slot',async()=>{
  const sender={},pending=calc.invoke(sender,{action:'preopt',model:tpl('cu111'),method:'EMT',steps:1000});
  const expected=assert.rejects(pending,/取消|Python|可选包/);
  await new Promise(r=>setTimeout(r,15));
  assert.equal((await calc.invoke({},{action:'cancel'})).cancelled,false);
  await calc.invoke(sender,{action:'cancel'});await expected;
});
test('Ordered CIF without symmetry operators is expanded with ASE, mixed occupancies stay unresolved',async t=>{
  const sender={};let env;
  try{env=await calc.invoke(sender,{action:'detect'});}catch{return t.skip('Python is optional');}
  if(!env.ase)return t.skip('ASE is optional');
  const text="data_test\n_space_group_name_H-M_alt 'F m -3 m'\n_cell_length_a 3.61\n_cell_length_b 3.61\n_cell_length_c 3.61\n_cell_angle_alpha 90\n_cell_angle_beta 90\n_cell_angle_gamma 90\nloop_\n_atom_site_label\n_atom_site_type_symbol\n_atom_site_fract_x\n_atom_site_fract_y\n_atom_site_fract_z\n_atom_site_occupancy\nCu1 Cu 0 0 0 1\n";
  const expanded=await calc.invoke(sender,{action:'expand',text});
  assert.equal(expanded.number,225);assert.equal(expanded.model.atoms.length,4);
  await assert.rejects(calc.invoke(sender,{action:'expand',text:text.replace('0 0 0 1','0 0 0 0.5')}),/部分占据/);
});
