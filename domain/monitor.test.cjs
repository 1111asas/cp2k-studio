'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { create } = require('./monitor.js');

test('browser global and CommonJS expose the same API', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('./monitor.js'), 'utf8'), context);
  assert.equal(context.CPMonitor.create().snapshot().status, 'idle');
  assert.equal(create().snapshot().etaSeconds, null);
});

test('explicit start and total apply to partial tails', () => {
  const s = create({ startStep: 10, totalSteps: 200 }).feed('MD_PAR| Number of time steps 19\nMD| Step number 110\n').snapshot();
  assert.equal(s.progress, 0.5);
  assert.equal(s.etaSeconds, null);
});

test('MD metrics use instantaneous values and the same-step mechanical sum, keeping conserved energy distinct',()=>{
  const p=create().feed([
    'GLOBAL| Run type MD','MD| Step number 72','MD| Time [fs] 36',
    'MD| Conserved quantity [hartree] -19.123',
    'MD| Potential energy [hartree] -20.0 -21.2','MD| Kinetic energy [hartree] 0.25 0.28',
    'MD| Temperature [K] 301.2 298.6','MD| Pressure [bar] 2.50D+00 10',
    'MD| Cell volume [bohr^3] 200','MD| Cell volume [ang^3] 29.6 27.3',
    'MD| Energy drift per atom [K] -1.25e-6 1.35e-3',''
  ].join('\n'));
  const s=p.snapshot();
  for(const [k,n] of Object.entries({temperature:301.2,energy:-20,kineticEnergy:.25,totalEnergy:-19.75,
    conservedEnergy:-19.123,pressure:2.5,cellVolume:29.6,energyDrift:-1.25e-6,timeFs:36})){
    assert.equal(s[k],n,k);assert.deepEqual(s.series[k],[{x:72,y:n}],k);
  }
  const next=p.feed('MD| Step number 73\nMD| Potential energy [hartree] -21\n').snapshot();
  assert.equal(next.temperature,null);assert.equal(next.totalEnergy,null);assert.equal(next.series.totalEnergy.length,1);
  const qmmm=p.feed('MD| Total kinetic energy [hartree] 0.35\nMD| Total temperature [K] 295\nMD| QM temperature [K] 408\n').snapshot();
  assert.equal(qmmm.totalEnergy,-20.65);assert.equal(qmmm.temperature,295);
});
test('.ener converts no thermostat columns into mechanical energy and leaves missing measurements absent',()=>{
  const p=create({format:'ener'});
  p.feed('0 0 0.4 300 -21 -19.8 1.3\n1 0.5 **** 302 -20 -19.7 1.4\n');
  const s=p.snapshot();
  assert.deepEqual(s.series.totalEnergy,[{x:0,y:-20.6}]);
  assert.equal(s.totalEnergy,null);assert.equal(s.kineticEnergy,null);
  assert.equal(s.conservedEnergy,-19.7);assert.equal(s.temperature,302);
});
test('SCF energy, time and change preserve local iteration and cumulative record order across cycles',()=>{
  const h='Step Update method Time Convergence Total energy Change\n';
  const p=create().feed('GLOBAL| Run type ENERGY_FORCE\n'+h+'9 OT DIIS 1.2 1e-7 -11.33 -2e-5\n'+
    h+'1 OT DIIS 3.2 0.25 -12.2 *****\n2 OT DIIS 4.3 0.2 -12.33 -0.13\n');
  const s=p.snapshot();
  assert.deepEqual(s.series.scf.map(p=>[p.x,p.cycle,p.iteration]),[[1,1,9],[2,2,1],[3,2,2]]);
  assert.deepEqual(s.series.scfEnergy.map(p=>p.y),[-11.33,-12.2,-12.33]);
  assert.deepEqual(s.series.scfSeconds.map(p=>p.y),[1.2,3.2,4.3]);
  assert.deepEqual(s.series.scfDelta.map(p=>p.y),[-2e-5,-.13]);
  assert.equal(s.temperature,null);assert.equal(s.step,null);
});

test('native energy stream keeps instantaneous values and supports step 0', () => {
  const m = create({ totalSteps: 2 }).feed(
    '#     Step Nr.          Time[fs]        Kin.[a.u.]          Temp[K]            Pot.[a.u.]        Cons Qty[a.u.]        UsedTime[s]\n' +
    '0 0 0.3 299 -10.05 -10.02 0\n' +
    '1 0.5 0.3 300 -10.06 -10.04 2.5\n'
  );
  const s = m.snapshot();
  assert.equal(s.completed, 1);
  assert.equal(s.progress, 0.5);
  assert.equal(s.energy, -10.06);
  assert.equal(s.etaSeconds, 2.5);
  assert.equal(s.residual, null);
  const body = '2'.padStart(10) + ['1.0', '0.3', '301.12', '-1234567890.12345678', '-1234567890.12345677', '3'].map(v => v.padStart(20)).join('');
  const f = m.feed(body).end('completed');
  assert.equal(f.energy, -1234567890.12345678);
  assert.equal(f.etaSeconds, 0);
  assert.equal(f.completed, 2);
});

test('abort takes precedence over trailer, warnings and diagnostic thresholds do not end a run', () => {
  const m = create().feed('*** WARNING in qs_mo_types.F:590 :: Fermi-Dirac smearing includes the ***\nSCF run NOT converged\n');
  assert.equal(m.snapshot().status, 'running');
  assert.equal(m.snapshot().warnings, 1);
  assert.equal(m.feed('[ABORT]\nPROGRAM ENDED AT\n').end('completed').status, 'failed');
  assert.equal(create().feed('**** **** ******  **  PROGRAM ENDED AT 2025-01-12').end().status, 'completed');
  assert.equal(create().feed('*** MD run terminated by external request ***\nPROGRAM ENDED AT\n').end('completed').status, 'stopped');
  assert.equal(create().feed('*** MD run terminated - exceeded requested execution time: 3600 seconds\n').end().status, 'stopped');
});

test('CP2K warning and SCF status stay consistent when the next cycle starts',()=>{
  const header='Step Update method Time Convergence Total energy Change\n';
  const parser=create().feed(header+'1 OT DIIS 1.0 1.2e-4 -8.3 -0.1\n'+
    '*** WARNING in qs_scf.F:230 :: SCF run NOT converged ***\n');
  const first=parser.snapshot();
  assert.equal(first.warnings,1);assert.equal(first.scfConverged,false);assert.equal(first.residual,1.2e-4);
  const next=parser.feed(header).snapshot();
  assert.equal(next.scfConverged,null);assert.equal(next.residual,null);assert.equal(next.series.scf.length,1);
  assert.equal(parser.feed('SCF run did not converge\n').snapshot().scfConverged,false);
  assert.equal(parser.feed('SCF run converged in 2 steps\n').snapshot().scfConverged,true);
});
test('stream framing preserves MD progress and median step time across restart offsets',()=>{
  const log=['MD_PAR| Number of time steps 10','MD| Step number 31','MD| CPU time per MD step [s] 1 5',
    'MD| Step number 32','MD| CPU time per MD step [s] 12 8','MD| Step number 33',
    'MD| CPU time per MD step [s] 3 6','MD| Temperature [K] 300.0 304.0'].join('\r\n');
  const parser=create();
  for(let i=0;i<log.length;i+=7)parser.feed(log.slice(i,i+7));
  assert.equal(parser.snapshot().temperature,null);
  const s=parser.flush().snapshot();
  assert.equal(s.temperature,300);assert.equal(s.step,33);assert.equal(s.completed,3);
  assert.equal(s.secondsPerStep,3);assert.equal(s.etaSeconds,21);
});
