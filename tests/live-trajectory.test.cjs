'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path');
const {follow,plan,prepare}=require('../live-trajectory.cjs');
const input=require('../domain/inputs.js');
test('guided MD follows only its own position stream and waits for a full line at frame boundaries',async t=>{
  await fs.mkdir(path.join(__dirname,'../.build'),{recursive:true});
  const dir=await fs.mkdtemp(path.join(__dirname,'../.build/live-'));
  const position=path.join(dir,'runtime','positions.xyz');
  await fs.mkdir(path.dirname(position));
  const job={dir,live:plan('&MOTION\n &PRINT\n  &TRAJECTORY\n   FILENAME =runtime/positions.xyz\n  &END TRAJECTORY\n &END PRINT\n&END MOTION\n','water')};
  const indexes=new Map(),allowed=new Set();
  assert.equal(await follow(job,indexes,allowed),null);
  assert.equal(await follow({dir},indexes,allowed),null);
  const first='2\n i = 4, time = 2.0\nH 0 0 0\nH 0 0 1\n';
  await fs.writeFile(position,first+'2\n i = 5, time = 2.5\nH 0 0 0\nH 0 0 1.');
  const one=await follow(job,indexes,allowed);
  assert.equal(one.frames,1);assert.deepEqual(one.steps,[4]);assert.equal(one.text,first);
  assert.equal(await follow(job,indexes,allowed,one.version),null);
  await fs.appendFile(position,'2\n');
  const two=await follow(job,indexes,allowed,one.version);
  assert.deepEqual(two.steps,[4,5]);assert.ok(two.text.endsWith('H 0 0 1.2\n'));
  assert.equal(await indexes.get(position).read(0),first);
  assert.deepEqual([...allowed],[position]);
  await fs.writeFile(position,first);const after=await follow(job,indexes,allowed,two.version);
  assert.equal(after.frames,1);assert.equal(after.text,first);
  assert.equal(plan(input.template,'water').file,'water-pos-1.xyz');
  assert.equal(plan(input.template,'../../escape'),null);
  await fs.unlink(position);await fs.rmdir(path.dirname(position));await fs.rmdir(dir);
});

const motion=body=>'&GLOBAL\n PROJECT demo\n RUN_TYPE MD\n&END GLOBAL\n&MOTION\n &PRINT\n  &TRAJECTORY '+body+'\n  &END TRAJECTORY\n &END PRINT\n&END MOTION\n';
test('ordinary MD, both official examples and the structure wizard resolve only the expected position output',async()=>{
  for(const name of ['H2O','H2O-32']){
    const text=await fs.readFile(path.join(__dirname,'../examples',name,name+'.inp'),'utf8');
    const project=input.parse(text).project;
    assert.equal(plan(text,project).file,project+'-pos-1.xyz');
  }
  assert.equal(plan(input.structureTemplate,'structure').file,'structure-pos-1.xyz');
  for(const [body,expected] of [
    ['ON\n FORMAT XMOL','demo-pos-1.xyz'],['LOW\n FORMAT EXTXYZ','demo-pos-1.xyz'],
    ['ON\n FILENAME =runtime/coord.extxyz','runtime/coord.extxyz'],
    ['ON\n FILENAME ./sample','sample-pos-1.xyz'],['ON\n FILENAME sample','demo-sample-pos-1.xyz'],
    ['ON\n FILENAME output/','output/demo-pos-1.xyz'],
    ['ON\n FILENAME =./coords.xyz','coords.xyz'],
  ])assert.equal(plan(motion(body),'demo').file,expected,body);
});
test('MD leaves disabled, unsupported, unresolved and unsafe trajectory paths untracked',()=>{
  for(const body of ['OFF','F','FALSE','ON\n FORMAT DCD','ON\n FORMAT ATOMIC','ON\n FORMAT PDB',
    'ON\n FILENAME __STD_OUT__','ON\n FILENAME =../elsewhere.xyz','ON\n FILENAME =/tmp/elsewhere.xyz',
    'ON\n FILENAME =C:\\output.xyz','ON\n FILENAME =velocities.xyz','ON\n FILENAME =coords.dcd',
    'ON\n FILENAME =$TRAJ.xyz','ON\n @INCLUDE print-options.inc','ON\n COMMON_ITERATION_LEVELS 2'])
    assert.equal(plan(motion(body),'demo'),null,body);
  assert.equal(plan(motion('ON').replace('RUN_TYPE MD','RUN_TYPE ENERGY_FORCE'),'demo'),null);
});
test('plan before spawn ignores existing same-name streams even if a new run appends to them',async t=>{
  const base=path.join(__dirname,'../.build');
  await fs.mkdir(base,{recursive:true});
  const dir=await fs.mkdtemp(path.join(base,'live-existing-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'demo-pos-1.xyz'),xyz='1\n i = 1\nHe 0 0 0\n';
  await fs.writeFile(path.join(dir,'other-pos-1.xyz'),xyz);
  const fresh=await prepare(dir,motion('ON'),'demo');
  assert.equal(fresh.live.file,'demo-pos-1.xyz');
  await fs.writeFile(file,xyz);
  const update=await follow({dir,...fresh},new Map(),new Set());
  assert.equal(update.frames,1);assert.equal(update.file,file);
  const second=await prepare(dir,motion('ON'),'demo');
  assert.equal(second.live,undefined);assert.match(second.warning,/已有同名/);
  await fs.appendFile(file,xyz);
  assert.equal(await follow({dir,...second},new Map(),new Set()),null);
  assert.equal(await fs.readFile(file,'utf8'),xyz+xyz);
  assert.deepEqual(await prepare(dir,motion('OFF'),'demo'),{});
});
test('do not follow positions through a linked subdirectory created after launch',async t=>{
  const base=path.join(__dirname,'../.build');
  await fs.mkdir(base,{recursive:true});
  const dir=await fs.mkdtemp(path.join(base,'live-link-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const text=motion('ON\n FILENAME =runtime/coord.xyz'),fresh=await prepare(dir,text,'demo');
  assert.equal(fresh.live.file,'runtime/coord.xyz');
  const other=path.join(dir,'other');
  await fs.mkdir(other);await fs.writeFile(path.join(other,'coord.xyz'),'1\n frame\nHe 1 0 0\n');
  try{await fs.symlink(other,path.join(dir,'runtime'),'junction');}
  catch(e){
    if(process.platform==='win32'&&['EPERM','ENOSYS','EINVAL','ENOTSUP','EACCES','EISDIR'].includes(e.code))
      return t.skip('This Windows volume does not support junctions');
    throw e;
  }
  assert.equal((await prepare(dir,text,'demo')).live,undefined);
  assert.equal(await follow({dir,...fresh},new Map(),new Set()),null);
});
