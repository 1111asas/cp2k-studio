'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Input=require('../domain/inputs.js'),Setup=require('../domain/structure-setup.js');
const Reader=require('../domain/imports.js'),Preflight=require('../preflight.cjs');
const restart=['&GLOBAL','  PROJECT_NAME water','  RUN_TYPE MD','&END GLOBAL',
  '&MOTION','  &MD','    STEP_START_VAL 30','    STEPS 100','    TIMESTEP 0.5','  &END MD','&END MOTION',
  '&FORCE_EVAL','  &DFT','    WFN_RESTART_FILE_NAME "water #1.wfn"','    &SCF','      SCF_GUESS RESTART','    &END SCF','  &END DFT',
  '  &SUBSYS','    &VELOCITY','      0.01 0.02 0.03','    &END VELOCITY','  &END SUBSYS','&END FORCE_EVAL',''].join('\n');
test('official H2O default input is editable and has no launch overrides',()=>{
  const cfg=Input.defaults(),result=Input.render(cfg);
  assert.equal(cfg.project,'H2O_OT');
  assert.equal(cfg.steps,5);assert.equal(cfg.timestep,.1);assert.equal(cfg.ensemble,'NVE');
  assert.deepEqual(result.env,{});assert.deepEqual(result.errors,[]);assert.equal(result.text,Input.template);
  assert.deepEqual(Input.kinds(result.text).map(k=>k.name),['H','O']);
});
test('classical FORCE_EVAL and input fragments remain free of extra DFT settings',()=>{
  const raw='&GLOBAL\n  RUN_TYPE ENERGY\n&END GLOBAL\n&FORCE_EVAL\n  METHOD FIST\n  &MM\n    @INCLUDE forcefield.inc\n  &END MM\n&END FORCE_EVAL\n';
  assert.equal(Input.parse(raw).hasDFT,false);
  const edit=Input.render({runType:'ENERGY_FORCE'},raw);
  assert.deepEqual(edit.errors,[]);assert.equal(edit.text,raw.replace('RUN_TYPE ENERGY','RUN_TYPE ENERGY_FORCE'));
  assert.equal(Input.render({},'@INCLUDE global.inc\n').text,'@INCLUDE global.inc\n');
});
test('structure launch creates only the requested task, preserving frame, species, and boundaries',()=>{
  const data=Reader.read('2\n\nC 1 2 3\nO -2.5 3 7\n',{format:'xyz'});
  const frame=Setup.frame(data),opts={project:'carbon',periodic:'XY',unit:'angstrom',values:[10,12,15,90,90,90]};
  for(const runType of ['MD','ENERGY','ENERGY_FORCE','GEO_OPT','CELL_OPT','VIBRATIONAL_ANALYSIS']){
    const {text}=Setup.create(frame,{...opts,runType}),cfg=Input.parse(text);
    assert.equal(cfg.runType,runType);assert.equal(cfg.project,'carbon');
    assert.equal(/&MOTION\b/.test(text),runType==='MD');
    assert.match(text,/C +1 +2 +3\s+O +-2\.5 +3 +7/);
    assert.equal((text.match(/PERIODIC XY\b/g)||[]).length,2);
    assert.deepEqual(Input.kinds(text).map(k=>k.element),['C','O']);
    assert.equal(Input.render(cfg,text).text,text);
  }
});
test('bundled recommendation assigns CPU capacity to OpenMP, MPI builds use ranks',()=>{
  const stats={quota:8,physical:8,logical:16,busy:0,totalGiB:64,availableGiB:60};
  const local=Preflight.recommend(stats,true),external=Preflight.recommend(stats,false);
  assert.equal(local.mpi,1);assert.ok(local.omp>1&&local.omp<=stats.quota);
  assert.equal(external.mpi,local.omp);assert.equal(external.omp,1);
  assert.equal(Preflight.recommend({...stats,quota:1},true).omp,1);
});
test('preflight resolves native wavefunction and EXT_RESTART references without starting an engine',async t=>{
  const engine=require('../engine.cjs');
  t.mock.method(engine,'check',async()=> 'test engine');
  const input=restart+'\n&EXT_RESTART\n  RESTART_FILE_NAME missing-pos.restart\n&END EXT_RESTART\n';
  const result=await Preflight.check({engine:'windows',executable:process.execPath,mpi:1,omp:1},'',__dirname,input);
  assert.deepEqual(result.errors.length,2);
  assert.match(result.errors.join('\n'),/water #1\.wfn/);assert.match(result.errors.join('\n'),/missing-pos\.restart/);
});
test('opening a RESTART fills the editor and SSMP preflight receives the unchanged draft',async()=>{
  const els={},events={},opened=[];
  const el=id=>els[id]??={id,value:'',isConnected:true,open:true,querySelector:()=>el('submit'),
    checkValidity:()=>true,get valueAsNumber(){return +this.value;}};
  const api={open:async kind=>{opened.push(kind);return {file:'water.restart',dir:'C:\\data',name:'water.restart',text:restart};}};
  const ctx=vm.createContext({CPInputs:Input,api,$:el,wrap:x=>x,on:(id,f)=>{events[id]=f;},go:p=>opened.push(p),
    esc:String,icon:()=>'',icons:()=>{},modal:()=>{},setTimeout,clearTimeout,source:null,
    settings:{engine:'bundle',documents:'C:\\work',mpi:6,omp:3}});
  for(const file of ['editor.js','remote.js','run-setup.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..','app',file),'utf8'),ctx);
  vm.runInContext('mountRunSetup()',ctx);
  await events['resume-job']();
  assert.deepEqual(opened,['input','input']);
  assert.equal(vm.runInContext('draft.config.stepStart',ctx),30);
  assert.equal(vm.runInContext('draft.config.guess',ctx),'RESTART');
  assert.equal(vm.runInContext('readDraft().text',ctx),restart);
  el('job-folder').value='C:\\work';el('job-omp').value=3;el('job-mpi').value=6;
  const payload=await new Promise(resolve=>{
    api.preflight=async p=>{resolve(p);return {errors:[],warnings:[]};};
    events.run();
  });
  assert.equal(el('job-mpi').disabled,true);
  assert.equal(payload.mpi,1);assert.equal(payload.omp,3);
  assert.equal(payload.startStep,30);assert.equal(payload.totalSteps,100);
  assert.equal(payload.text,restart);
});
