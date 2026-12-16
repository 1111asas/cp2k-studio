'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const I=require('../domain/inputs.js');
const {build}=require('../domain/structure-input.js');
const template=I.structureTemplate;
const xyz='3\nstep=42\nSi 5 5 4\nO 4 4 5\nO 6 6 5\n3\nstep=43\nSi -1.23456789001234 25 4.3\nO 3.141592653589793 4 5D-2\nO 6 6 5\n';
test('selected physical frame remains in absolute order, independent of original frame',()=>{
  const opts={template,xyz,frame:1,cell:[15,14,30],periodic:'XY',project:'123MyJob'};
  const {text,warnings}=build(opts);
  assert.match(text,/PROJECT 123MyJob/);
  assert.match(text,/ABC +15 14 30/);
  assert.equal((text.match(/PERIODIC XY\b/g)||[]).length,2);
  assert.match(text,/POISSON_SOLVER ANALYTIC/);
  assert.match(text,/Si  -1\.23456789001234  25  4\.3\n +O  3\.141592653589793  4  5D-2\n +O  6  6  5/);
  assert.doesNotMatch(text,/CENTER_COORDINATES|H2O|WFN_RESTART_FILE_NAME/);
  assert.match(warnings.join(' '),/静电边界/);
  const kinds=I.kinds(text);
  assert.deepEqual(kinds.map(x=>x.name),['Si','O']);
  assert.equal(kinds[0].basis,'DZVP-MOLOPT-GTH-q4');assert.equal(kinds[0].potential,'GTH-PBE-q4');
  assert.equal(kinds[1].basis,'DZVP-MOLOPT-GTH-q6');
  assert.deepEqual(I.render(I.parse(text),text).errors,[]);
  assert.equal(I.render(I.parse(text),text).text,text);
});
test('custom KIND per atom, triclinic lattice and first appearance order',()=>{
  const r=build({template,xyz,frame:0,vectors:[[11,0,0],[3,9,0],[2,1,22]],periodic:'XYZ',kindNames:['SiS','Oa','Ob']});
  assert.match(r.text,/A  11 0 0\n +B  3 9 0\n +C  2 1 22/);
  assert.deepEqual(I.kinds(r.text).map(k=>[k.name,k.element]),[['SiS','Si'],['Oa','O'],['Ob','O']]);
  assert.doesNotMatch(r.text,/POISSON_SOLVER ANALYTIC/);
});
test('no box gives a nonperiodic draft with independent caveats and no silent translation',()=>{
  const r=build({template,xyz,frame:1});
  assert.match(r.text,/ABC  24 37 21/);assert.match(r.text,/PERIODIC NONE/);
  assert.match(r.warnings.join(' '),/缺少晶胞/);assert.match(r.warnings.join(' '),/负坐标/);
  assert.match(r.text,/-1\.23456789001234/);
});
test('unresolved, invalid or mismatched data cannot enter an input template',()=>{
  for(const key of ['X','unknown','Zz','0','119'])assert.throws(()=>build({template,xyz:'1\n\n'+key+' 1 2 3'}),/元素/);
  assert.throws(()=>build({template,xyz,frame:2}),/帧号/);
  assert.throws(()=>build({template,xyz,cell:[1,0,3]}),/晶胞长度/);
  assert.throws(()=>build({template,xyz,kindNames:['Si','Si','O']}),/同一 KIND/);
  assert.throws(()=>build({template,xyz:xyz.replace('5 5 4','1 NaN 1')}),/有限数值/);
  assert.throws(()=>build({template,xyz,project:'test\n&END'}),/名称/);
});
test('EXTXYZ attributes and unit cell are respected, unsupported basis remains explicitly unset',()=>{
  const d=build({template,xyz:'2\nProperties=pos:R:3:Z:I:1 Lattice="10 0 0 0 10 0 0 0 21" pbc="T T T"\n1 2 3 79\n2 3 4 57\n'});
  assert.match(d.text,/Au  1  2  3/);assert.match(d.text,/La  2  3  4/);
  assert.match(d.text,/GTH-PBE-q11/);assert.match(d.text,/C  0 0 21/);assert.match(d.warnings.join(' '),/La/);
  assert.equal(I.kinds(d.text)[1].basis,'');
});
test('static browser module works without filesystem access',()=>{
  const ctx=vm.createContext({});
  for(const file of ['imports.js','structure-input.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..','domain',file),'utf8'),ctx);
  assert.equal(ctx.StructureInput.build({xyz,template}).text,build({xyz,template}).text);
});
test('the selected EXTXYZ frame overrides first-frame lattice and periodicity',()=>{
  const raw='1\nLattice="10 0 0 0 11 0 0 0 12" pbc="T T T"\nC 0 0 0\n'+
    '1\nLattice="13 0 0 1 15 0 0 0 20" pbc="T T F"\nC 2 1 0\n';
  const d=build({template,xyz:raw,frame:1,vectors:[[10,0,0],[0,11,0],[0,0,12]],periodic:'XYZ'});
  assert.match(d.text,/A  13 0 0\n +B  1 15 0\n +C  0 0 20/);
  assert.equal((d.text.match(/PERIODIC XY\b/g)||[]).length,2);
});
