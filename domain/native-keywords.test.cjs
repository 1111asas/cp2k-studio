'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const inputs=require('./inputs.js');
const source=['&GLOBAL','  PROJECT water','  RUN_TYPE MOLECULAR_DYNAMICS','&END GLOBAL',
  '&FORCE_EVAL','  &DFT','    &QS','      EPS_DEFAULT 1.0D-11  ! precision','    &END QS',
  '    &MGRID','      NGRIDS 5  # levels','      CUTOFF [Ry] 300.5','    &END MGRID',
  '    &SCF','      &OT','        LINESEARCH 3PNT','        MINIMIZER SD',
  '        PRECONDITIONER FULL_S_INVERSE','      &END OT','    &END SCF',
  '  &END DFT','&END FORCE_EVAL','&MOTION','  &MD','    STEPS 50','  &END MD','&END MOTION',''].join('\r\n');
test('native fields preserve aliases, comments, fractional cutoffs and line endings',()=>{
  const cfg=inputs.parse(source);
  assert.equal(cfg.runType,'MD');assert.equal(cfg.epsDefault,1e-11);assert.equal(cfg.nGrids,5);
  assert.equal(cfg.cutoff,300.5);assert.equal(cfg.lineSearch,'3PNT');
  assert.equal(cfg.minimizer,'SD');assert.equal(cfg.preconditioner,'FULL_S_INVERSE');
  const copy=inputs.render(cfg,source);
  assert.deepEqual(copy.errors,[]);assert.equal(copy.text,source);
  const changes=inputs.render({nGrids:6,epsDefault:1e-12,lineSearch:'GOLD',steps:75},source);
  assert.deepEqual(changes.errors,[]);
  assert.equal(changes.text,source.replace('NGRIDS 5','NGRIDS 6').replace('EPS_DEFAULT 1.0D-11','EPS_DEFAULT 1e-12')
    .replace('LINESEARCH 3PNT','LINESEARCH GOLD').replace('STEPS 50','STEPS 75'));
});
test('partial inputs gain only explicitly edited native sections',()=>{
  const bare='&FORCE_EVAL\n  &DFT\n  &END DFT\n&END FORCE_EVAL\n';
  assert.equal(inputs.parse(bare).runType,'ENERGY_FORCE');
  assert.equal(inputs.render({},bare).text,bare);
  const grid=inputs.render({nGrids:6},bare);
  assert.match(grid.text,/&MGRID\s+NGRIDS 6\s+&END MGRID/);
  assert.doesNotMatch(grid.text,/&QS|&SCF|&GLOBAL|&MOTION/);
  const qs=inputs.render({epsDefault:1e-13},bare);
  assert.match(qs.text,/&QS\s+EPS_DEFAULT 1e-13\s+&END QS/);
  assert.doesNotMatch(qs.text,/&MGRID|&SCF/);
  for(const invalid of [{nGrids:1.5},{nGrids:0},{epsDefault:0},{cutoff:-1}])assert.ok(inputs.render(invalid,bare).errors.length);
});
test('native selectors and wavefunction restart round trip',()=>{
  const options=k=>inputs.fields.find(f=>f.key===k).options;
  for(const [key,value] of [['runType','BAND'],['runType','BSSE'],['runType','PINT'],['guess','EHT'],
    ['guess','HISTORY_RESTART'],['mixing','MULTISECANT_MIXING'],['algorithm','LANCZOS'],
    ['lineSearch','ADAPT'],['minimizer','SD'],['preconditioner','FULL_SINGLE']])assert.ok(options(key).includes(value));
  const update=inputs.render({guess:'HISTORY_RESTART',wfn:'start #1.wfn',runType:'BAND'},source);
  assert.deepEqual(update.errors,[]);assert.match(update.text,/WFN_RESTART_FILE_NAME "start #1\.wfn"/);
  const parsed=inputs.parse(update.text);
  assert.equal(parsed.guess,'HISTORY_RESTART');assert.equal(parsed.runType,'BAND');
  assert.equal(inputs.render(parsed,update.text).text,update.text);
});
