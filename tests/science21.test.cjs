'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../domain/science21.js');
const analyze=(format,text,options)=>S.analyze({format,text,options});
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' ≠ '+b);
test('CP2K state PDOS uses Hartree energies, spin-channel weights and a single total, including older files',()=>{
  const raw='# Projected DOS for atomic kind Fe at iteration step i = 1\n# E(Fermi) = 0.2 a.u. = 5.44 eV\n# MO Energy[a.u.] Occupation Total s p d\n1 .2 2 .8 .1 .2 .5\n2 .3 0 .7 .1 .35 .25';
  const r=analyze('pdos',raw,{sigma:.1});
  assert.deepEqual(r.summary.orbitals,['Total','s','p','d']);
  near(r.summary.fermiEV,.2*S.HA);
  const integral=s=>s.points.reduce((a,[,v])=>a+v*r.summary.dxEV,0);
  near(integral(r.series[0]),1.5,.0001);near(integral(r.series[2]),.55,.0001);
  const older=analyze('pdos','# Projected DOS for atomic kind C at iteration step i = 1, E(Fermi) = 0.0 a.u.\n# MO Eigenvalue [a.u.] Occupation s p\n1 -.1 2 .2 .8');
  assert.deepEqual(older.summary.orbitals,['Total','s','p']);
  const selected=analyze('pdos',raw+'\n'+raw.replace('0.2 a.u.','0.21 a.u.'),{orbital:'d'});
  assert.equal(selected.summary.blocks,2);assert.equal(selected.series.length,1);near(selected.summary.fermiEV,.21*S.HA);
  assert.throws(()=>analyze('pdos',raw,{sigma:0}),/宽度/);
});
test('DOS recognizes separate alpha and beta axes, omits occupations and avoids applying the energy offset twice',()=>{
  const r=analyze('dos','# Energy[a.u.] Alpha_Density Occupation Energy[a.u.] Beta_Density Occupation\n.1 2 1 .2 3 1');
  near(r.series[0].points[0][1],2);near(r.series[1].points[0][0],.2*S.HA);
  const curve=analyze('dos','# Energy zero: ABSOLUTE\n# E(Fermi) = 0.1 a.u.\n# Energy[a.u.] Density Occupation\n.1 2 0',{reference:'fermi'});
  near(curve.series[0].points[0][0],0);near(curve.series[0].points[0][1],2/S.HA);
  assert.equal(r.series.length,2);
  const shifted='# E(Fermi) = .1 a.u.\n# Energy zero: AUTO -> FERMI\n# Energy[eV] Density Occupation\n0 2 1\n1 4 0';
  assert.deepEqual(analyze('dos',shifted).series[0].points,[[0,2],[1,4]]);
  assert.throws(()=>analyze('dos',shifted,{reference:'fermi'}),/平移/);
});
test('CP2K Mulliken vs Hirshfeld reverse their spin/charge output order',()=>{
  const raw='Mulliken Population Analysis\n# Atom Element Kind Atomic population (alpha,beta) Net charge  Spin moment\n1 C 2 2.4 2.1 -0.50 0.30\n2 O 1 2.8 2.7 0.50 0.10\n# Total charge 0\nHirshfeld Charges\n#Atom Element Kind Ref Charge Population Spin moment Net charge\n1 C 2 4 2.1 2.2 -0.1 -0.3\n2 O 1 6 2.8 2.9 -0.1 0.3\nTotal Charge 0';
  const m=analyze('charges',raw,{method:'Mulliken'}),h=analyze('charges',raw);
  assert.equal(m.atoms[0].charge,-.5);assert.equal(m.atoms[0].spin,.3);assert.equal(m.summary.totalCharge,0);
  assert.equal(h.atoms[1].charge,.3);assert.equal(h.atoms[1].spin,-.1);
  assert.match(S.csv(h),/O.*0\.3,-0\.1/);
});
test('NEB takes last complete CP2K band across continuation lines; independent forward and reverse differences',()=>{
  const raw=' STEP NUMBER = 7\n NUMBER OF NEB REPLICA = 5\n ENERGIES [au] = -2.000 -1.800 -1.600 -1.700\n            -2.200\n BAND TOTAL ENERGY [au] = -9\n STEP NUMBER = 8\n ENERGIES [au] = -2.0 -1.7';
  const r=analyze('neb',raw);
  assert.equal(r.summary.step,7);assert.equal(r.summary.highestImage,3);
  near(r.summary.forwardEV,.4*S.HA);near(r.summary.reverseEV,.6*S.HA);
  const detailed=analyze('neb','NUMBER OF NEB REPLICA = 3\n REPLICA ENERGY [au] TEMPERATURE [K]\n 1 -2.0 (--) 1.00 | O\n DISTANCE = 2.3 |\n 2 -1.0 (++) 1.00 | X\n DISTANCE = 1.3 |\n 3 -3.0 (--) 1.00 | O');
  near(detailed.summary.forwardEV,S.HA);
  const table=analyze('neb','1 0\n2 1.2\n3 -0.3');near(table.summary.forwardEV,1.2);
});
test('CUBE uses skewed step vectors, converts Bohr, extracts a 3D surface and verifies subtraction grids',()=>{
  const raw='density\ngrid\n 1 0.0 0 0\n2 1 0 0\n2 0 1 0\n2 .5 0 1\n1 1 0 0 0\n0 1 0 1\n 0 1 0 1';
  const r=analyze('cube',raw,{iso:.5});assert.ok(r.mesh.length>0);assert.equal(r.mesh.length%9,0);
  for(let i=2;i<r.mesh.length;i+=3)near(r.mesh[i],S.BOHR/2);
  assert.deepEqual(r.series[0].points,[[1,0],[2,1]]);
  assert.equal(analyze('cube',raw,{subtract:raw}).summary.triangles,0);
  assert.throws(()=>analyze('cube',raw,{subtract:raw.replace('2 .5','2 .4')}),/差分/);
  assert.throws(()=>analyze('cube',raw.slice(0,-3)),/格点/);
});
test('CP2K and PLUMED HILLS report original centers, widths and heights, never an equilibrium distribution',()=>{
  const cp=analyze('hills','1.0 0.3 0.5 0.1 0.2 0.001\n2 0.4 0.9 0.1 0.2 0.003',{cv:2});
  assert.equal(cp.summary.ncv,2);assert.deepEqual(cp.series[0].points,[[1,.5],[2,.9]]);
  const raw='#! FIELDS time x sigma_x height biasf\n0 .5 1.0 .2 10\n1 .8 .9 .1 10';
  const pl=analyze('hills',raw);
  assert.equal(pl.summary.ncv,1);assert.deepEqual(pl.summary.heightRange,[.1,.2]);
  assert.throws(()=>analyze('fes',raw,{temperature:298}),/HILLS/);
});
test('1D and 2D histogram free energies use stable log weights and leave empty bins undefined',()=>{
  const a=analyze('fes','0 1000\n1 999',{temperature:300,bins:3,logWeights:true});
  assert.equal(a.series[0].points.length,2);near(a.series[0].points[1][1],S.KB*300);
  const b=analyze('fes','0 0\n0 0\n1 1',{temperature:300,bins:4,dimensions:2});
  near(b.series[0].points[1][2],S.KB*300*Math.log(2));
  assert.equal(b.summary.occupied,2);assert.match(S.csv(b),/deltaF_eV/);
  assert.throws(()=>analyze('fes','0\n1',{bins:2}),/温度/);
});
test('CP2K BAND and WTMetaD fragments require explicit source data and do not launch calculations',()=>{
  const neb=S.setup('neb',{start:'a.xyz',end:'b.xyz',images:6});
  assert.equal(neb.match(/&REPLICA/g).length,2);assert.match(neb,/NUMBER_OF_REPLICA 6/);
  const meta=S.setup('hills',{atoms:'2 4 5',scale:.1,stride:20,height:.005,gamma:10});
  assert.match(meta,/&ANGLE/);assert.match(meta,/WW \[eV\] 0.005/);assert.match(meta,/WTGAMMA 10/);
  assert.throws(()=>S.setup('hills',{atoms:'1 1'}),/原子/);
});
