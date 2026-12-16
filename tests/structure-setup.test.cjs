'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {scanStructures,registerStructureFolder}=require('../structure-folder.cjs');
const D=require('../domain/imports.js'),S=require('../domain/structure-setup.js'),I=require('../domain/inputs.js');
const sample='slab\n\n2 atoms\n2 atom types\n-1 9 xlo xhi\n0 11 ylo yhi\n0 20 zlo zhi\n2 1 3 xy xz yz\n\nMasses\n\n1 15.999 # O\n2 28.085\n\nAtoms # full\n\n31 1 2 0.1 -0.42 0 1\n13 1 1 -0.1 1.2 3 4\n';
const parsed=()=>S.frame(D.read(sample,{name:'slab.data'}));
const options=f=>({unit:'angstrom',periodic:'XY',mapping:{2:'Si'},project:'slab',values:S.dimensions(f.vectors)});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,JSON.stringify({a,b}));
test('separate new calculation scan selects structural DATA, excludes tables, force and velocity files, and never changes the folder',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-structure-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const xyz='1\nstep 3\nO 1 2 3\n';
  const fixtures={'表面.data':sample,'table.data':'iteration energy\n1 2\n2 3\n','other/positions.xyz':xyz,'deep/inner/third.xyz':xyz,
    'run.out':'MD| Step number 3\n PROGRAM ENDED AT 00:00\n','motion_forces.xyz':xyz,'sample-vel-1.xyz':xyz,'scratch-frc-1.xyz':xyz,'trash/retired.data':sample};
  for(const [file,content] of Object.entries(fixtures)){
    const full=path.join(dir,file);await fs.mkdir(path.dirname(full),{recursive:true});await fs.writeFile(full,content);
  }
  const result=await scanStructures(dir);
  assert.deepEqual(result.files.map(f=>[f.name,f.kind,f.format]),[['表面.data','data','lammps'],['positions.xyz','data','xyz']]);
  assert.deepEqual(result.warnings,[]);
  const handlers={},allowed=new Set(),dialog={showOpenDialog:async()=>({canceled:false,filePaths:[dir]})};
  registerStructureFolder({handler:(id,fn)=>handlers[id]=fn,dialog,owner:()=>null,allowed});
  const a=await handlers.structureSources('folder');assert.equal(a.files.length,2);assert.deepEqual([...allowed],a.files.map(f=>f.file));
  dialog.showOpenDialog=async()=>({canceled:true});assert.equal(await handlers.structureSources('file'),null);
  for(const [file,content] of Object.entries(fixtures))assert.equal(await fs.readFile(path.join(dir,file),'utf8'),content);
});
test('DATA requires explicit physical units, PBC and missing element types, preserves position order and cell tilt',()=>{
  const f=parsed(),o=options(f);
  assert.equal(f.periodic,'');assert.deepEqual(f.origin,[-1,0,0]);
  assert.deepEqual(f.maps.map(m=>[m.type,m.symbol]),[['2',''],['1','O']]);
  assert.throws(()=>S.create(f,{...o,unit:''}),/单位/);
  assert.throws(()=>S.create(f,{...o,periodic:''}),/周期/);
  assert.throws(()=>S.create(f,{...o,mapping:{}}),/元素/);
  const {text,warnings}=S.create(f,o),cfg=I.parse(text);
  assert.match(text,/A  10 0 0\n +B  2 11 0\n +C  1 3 20/);
  assert.match(text,/Si  -0\.42  0  1\n +O  1\.2  3  4/);
  assert.match(warnings.join(' '),/原点/);assert.equal((text.match(/PERIODIC XY\b/g)||[]).length,2);
  assert.equal(cfg.runType,'MD');
  assert.doesNotMatch(text,/CENTER_COORDINATES|WFN_RESTART_FILE_NAME/);
});
test('DATA unit conversion scales vectors and positions together',()=>{
  const f=parsed(),o={...options(f),periodic:'XYZ',unit:'nm'};
  const {text}=S.create(f,o);
  assert.match(text,/A  100 0 0\n +B  20 110 0\n +C  10 30 200/);
  assert.match(text,/Si  -4\.2  0  10/);
});
test('current frame keeps its own vectors and PBC and explicit edits override EXTXYZ comments',()=>{
  const d=D.read('1\nLattice="10 0 0 0 11 0 0 0 12" pbc="T T T"\nC 1 2 3\n'+
    '1\nLattice="13 0 0 1 15 0 0 0 20" pbc="T T F"\nC 4 5 6\n');
  const f=S.frame(d,1),o=options(f);
  assert.equal(f.periodic,'XY');assert.deepEqual(f.vectors,[[13,0,0],[1,15,0],[0,0,20]]);
  o.values[2]=30;o.periodic='XYZ';
  const {text}=S.create(f,o);
  assert.match(text,/C  0 0 30/);assert.match(text,/C  4  5  6/);assert.match(text,/PERIODIC XYZ/);
  assert.doesNotMatch(text,/PERIODIC XY\b/);
});
test('explicit length and angle edits preserve lattice orientation; invalid boxes and unknown lengths stay blocked',()=>{
  const vectors=[[0,6,0],[-3,1,0],[0,0,4]],params=S.dimensions(vectors);
  assert.deepEqual(S.cell(vectors,params),vectors);
  const changed=[8,9,10,75,82,112],v=S.cell(vectors,changed);
  assert.deepEqual(v[0],[0,8,0]);S.dimensions(v).forEach((q,i)=>near(q,changed[i]));
  assert.throws(()=>S.cell(null,[1,1,1,10,10,170]),/夹角/);
  const f=S.frame(D.read('1\n\nC 4 4 4\n',{name:'c.xyz'}));
  assert.throws(()=>S.create(f,options(f)),/边长/);
});
test('multi-segment frames preserve global frame numbering and originating atom labels',()=>{
  const d=D.read('2\n\naaa 1 1 1\nH 2 2 2\n1\n\nB 2 3 4\n1\n\nB 5 6 7\n',{name:'segments.xyz'});
  const f=S.frame(d,2);assert.equal(f.rows.length,1);assert.deepEqual(f.rows[0],['B','5','6','7']);
  assert.throws(()=>S.frame(d,3),/范围/);assert.equal(S.frame(d,0).maps[0].type,'aaa');
});

test('an unlabelled XYZ frame never silently reuses another frame’s variable cell',()=>{
  const d=D.read('1\nLattice="10 0 0 0 10 0 0 0 10" pbc="T T T"\nH 1 2 3\n1\nstep=2\nH 1 2 4\n');
  const f=S.frame(d,1);
  assert.equal(f.vectors,undefined);assert.equal(f.periodic,'');
  assert.throws(()=>S.create(f,options(f)),/边长/);
});
