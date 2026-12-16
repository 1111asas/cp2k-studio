'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const D=require('./imports.js');
const V=require('../viewer/viewer.js');
const parse=d=>V.parseXYZ(d.xyz);
const coords=d=>Array.from(parse(d).frames[0]);
function near(a,b){
  assert.equal(a.length,b.length);
  a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<1e-10,x+' != '+b[i]));
}

test('plain multi-frame XYZ, CP2K comments, D syntax and browser UMD',()=>{
  const ctx=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'imports.js'),'utf8'),ctx);
  const text='\uFEFF2\r\ni = 5, time = 0.5\r\nH 1D-1 2 3\r\nO 1 2 4\r\n2\r\nstep=10\r\nH 1 2 3\r\nO 1 2 4';
  const d=D.read(text);
  assert.equal(ctx.CPData.read(text).xyz,d.xyz);
  assert.equal(d.kind,'structure');assert.equal(d.frames,2);assert.equal(d.atoms,2);
  assert.deepEqual(parse(d).meta.steps,[5,10]);near(coords(d),[.1,2,3,1,2,4]);
  assert.throws(()=>D.read(text.slice(0,-2),{name:'broken.xyz'}),/列数/);
});
test('EXTXYZ properties may precede positions, use atomic numbers or IDs, and change across frames',()=>{
  const data='2\nProperties=charge:R:1:pos:R:3:species:S:1:id:I:1 Lattice="10 0 0 0 12 0 0 0 18" pbc="T T F"\n-0.2 2 3 4 O 17\n0.2 6 7 8 H 26\n';
  const d=D.read(data,{name:'traj.extxyz'});
  assert.equal(d.format,'extxyz');assert.equal(d.periodic,'XY');assert.deepEqual(d.cell,[10,12,18]);
  assert.deepEqual(d.atomIds,['17','26']);assert.deepEqual(parse(d).symbols,['O','H']);
  assert.match(d.xyz,/Properties=species:S:1:pos:R:3 /);near(coords(d),[2,3,4,6,7,8]);
  const z=D.read('1\nProperties=Z:I:1:pos:R:3\n14 0 0 1\n');assert.equal(parse(z).symbols[0],'Si');
  const multi=D.read(data+data.replace('10 0','11 0'));
  assert.equal(multi.cell,undefined);assert.equal(multi.frameVectors.length,2);
});
test('changed atom counts, type order or IDs start an independent segment',()=>{
  const d=D.read('1\n\nH 0 0 0\n1\n\nC 2 0 0\n2\n\nC 0 0 0\nH 1 0 0\n',{name:'var.xyz'});
  assert.deepEqual(d.segments.map(s=>s.firstFrame),[1,2,3]);assert.equal(parse(d).frames.length,1);
  assert.equal(parse(d.segments[2]).meta.atoms,2);
});
test('PDB reads CRYST1 and multiple MODELs with element fallback and alternate locations',()=>{
  const lines=['CRYST1    8.000   12.000   19.000  90.00  90.00  90.00 P 1           1','MODEL        1',
    'ATOM      1  CA AGLY A   1       3.500   4.000  -3.125  0.60  0.00',
    'ATOM      1  CA BGLY A   1       4.500   4.000  -3.125  0.40  0.00',
    'HETATM   17 ZN    ZN A   5       2.000   6.000   1.000  1.00  0.00          ZN','ENDMDL'];
  const d=D.read(lines.concat(lines.slice(1)).join('\n'));
  assert.deepEqual(d.cell,[8,12,19]);assert.deepEqual(parse(d).symbols,['C','Zn']);assert.equal(d.frames,2);
  near(coords(d),[3.5,4,-3.125,2,6,1]);assert.match(d.warnings.join(' '),/备用构象/);
});
const crystal=['data_tiny','_cell_length_a 5.0(2)','_cell_length_b 6.0','_cell_length_c 7',
  '_cell_angle_alpha 90','_cell_angle_beta 90','_cell_angle_gamma 60',
  'loop_','_space_group_symop_operation_xyz',"'x,y,z'","'-x, -y, -z'",
  'loop_','_atom_site_label','_atom_site_fract_x','_atom_site_fract_y','_atom_site_fract_z',
  'O1 0 0 0','Si1 0.25 0.50 0.10'].join('\n');
test('CIF skew cell, fractional conversion, uncertainty and symmetry deduplication',()=>{
  const d=D.read(crystal);assert.equal(d.cell,undefined);near(d.lengths,[5,6,7]);
  assert.deepEqual(parse(d).symbols,['O','Si','Si']);
  near(coords(d),[0,0,0,2.75,1.5*Math.sqrt(3),.7,5.25,1.5*Math.sqrt(3),6.3]);
  assert.throws(()=>D.read(crystal.replace('_cell_angle_beta','_beta')),/完整晶胞/);
  assert.throws(()=>D.read(crystal.replace("'-x, -y, -z'","'alert(1),x,z'")),/对称/);
});
test('CIF accepts Cartesian coordinates without a box',()=>{
  const d=D.read('data_a\nloop_\n_atom_site.type_symbol\n_atom_site.Cartn_x\n_atom_site.Cartn_y\n_atom_site.Cartn_z\nFe3+ -1 0 3');
  near(coords(d),[-1,0,3]);assert.equal(d.periodic,'');assert.equal(parse(d).symbols[0],'Fe');
});
test('POSCAR direct selective dynamics, Cartesian scaling, target volume and VASP 4 type map',()=>{
  const data='H2O\n2\n1 0 0\n0 2 0\n0 0 3\nO H\n1 2\nSelective Dynamics\nDirect\n.5 0 .5 F T F\n0 0 0 T T T\n.2 0 .2 F F F\n';
  const d=D.read(data,{name:'POSCAR'});near(coords(d),[1,0,3,0,0,0,.4,0,1.2]);assert.deepEqual(d.cell,[2,4,6]);
  const old=D.read(data.replace('O H\n','').replace('Direct','Cartesian').replace('\n2\n','\n-48\n'),{name:'CONTCAR',typeMap:{1:'O',2:'H'}});
  near(coords(old),[1,0,1,0,0,0,.4,0,.4]);assert.deepEqual(parse(old).symbols,['O','H','H']);
  const anisotropic=D.read(data.replace('\n2\n','\n2 3 4\n'),{format:'vasp'});near(anisotropic.cell,[2,6,12]);
});
const box='LAMMPS simulation box\n\n2 atoms\n2 atom types\n-2 8 xlo xhi\n1 13 ylo yhi\n4 24 zlo zhi\n\nMasses\n\n1 1.008 # H\n2 44.23\n\nAtoms # ';
for(const [style,rows] of Object.entries({
  atomic:'12 2 -1 2 3\n3 1 4 5 6',charge:'12 2 +0.3 -1 2 3 1 0 0\n3 1 -0.3 4 5 6 0 -1 0',full:'12 1 2 0.3 -1 2 3\n3 1 1 -0.3 4 5 6'
})){
  test('LAMMPS DATA '+style+' retains original IDs, unit caveats and unmapped types',()=>{
    const src=box+style+'\n\n'+rows+'\n\nVelocities\n\n12 1 2 3\n3 4 5 6';
    const d=D.read(src,{name:'input.data'});
    assert.equal(d.atomStyle,style);assert.deepEqual(d.cell,[10,12,20]);assert.deepEqual(d.origin,[-2,1,4]);
    assert.deepEqual(d.atomIds,['12','3']);assert.deepEqual(d.types,['2','1']);assert.equal(d.periodic,'');
    near(coords(d),[-1,2,3,4,5,6]);assert.deepEqual(parse(d).symbols,['X','H']);
    const mapped=D.read(src,{typeMap:{2:'Si'}});assert.deepEqual(parse(mapped).symbols,['Si','H']);
  });
}
test('DATA table detection, missing values, duplicates, quotes, comments and Fortran exponents',()=>{
  const data='\uFEFF# export\n"step","E, Ha",E,E,note\n1,3.5D-2,,2,"x, y"\n2,,1,3,"hello ""world"""\n3,0.6,2,4,"one\ntwo"\n';
  const tab=D.read(data,{name:'external.data'});
  assert.deepEqual(tab.columns,['step','E, Ha','E','E (2)','note']);assert.equal(tab.rows[1][4],'hello "world"');
  assert.equal(tab.rows[0][2],null);assert.equal(tab.rows[2][4],'one\ntwo');
  assert.deepEqual(D.series(tab,0,1),[{x:1,y:.035},{x:3,y:.6}]);
  assert.deepEqual(D.series(tab,-1,'E (2)'),[{x:1,y:2},{x:2,y:3},{x:3,y:4}]);
  assert.throws(()=>D.series(tab,0,10),/列号/);
});
test('PLUMED comment fields, unlabelled HILLS and a manual column mapping',()=>{
  const colvar=D.read('#! FIELDS time cv bias\n#! SET kernel X\n2 1 5\n6 3 5\n',{name:'COLVAR'});
  assert.deepEqual(colvar.columns,['time','cv','bias']);assert.deepEqual(D.series(colvar,'time','cv'),[{x:2,y:1},{x:6,y:3}]);
  const hills=D.read('1.5 0 0.01 0.2\n3.0 1.1 0.01 0.3',{name:'HILLS'});
  assert.equal(hills.header,false);assert.equal(hills.rows.length,2);assert.equal(hills.columns.length,4);
  const mapped=D.read('! ignore\n1;2\n3;4\n',{name:'rows.dat',columns:['Time','V'],delimiter:'semicolon',comment:'!',header:false});
  assert.deepEqual(mapped.columns,['Time','V']);assert.deepEqual(D.series(mapped,0,1),[{x:1,y:2},{x:3,y:4}]);
});
test('different steps remain independent and unsupported binary data is rejected',()=>{
  const a=D.read('x\ty\n1\t2\n10\t5\n'), b=D.read('1 1\n7 8\n');
  assert.deepEqual(D.series(a,0,1).map(p=>p.x),[1,10]);assert.deepEqual(D.series(b,0,1).map(p=>p.x),[1,7]);
  assert.throws(()=>D.read('\0data'),/二进制/);
});

