'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {setTimeout:wait}=require('node:timers/promises');
const {createHub,localBlock}=require('../watch-hub.cjs');
const {lastFrame,compact}=require('../watch-feed.cjs');
const row=i=>i+' '+i+' 0.5 '+(300+i)+' -10 -9.5 .1\n';
async function until(check){
  const start=Date.now();
  while(!check()){
    if(Date.now()-start>5000)throw Error('monitor update timed out');
    await wait(10);
  }
}
test('a curve and log share one incremental read, pause when hidden and reset after truncation',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'studio-hub-'));
  const log=path.join(dir,'test.ener'),key='example';
  const sources=new Map([[key,{key,log}]]),views=['curve','log'].map(kind=>({kind,key,seconds:60}));
  const calls=[],updates=[];
  const hub=createHub({block:async(s,...args)=>{calls.push(args[1]);return localBlock(...args);},
    send:(k,d)=>updates.push([k,d.snap?.step,d.log,d.error])});
  t.after(async()=>{hub.close();await fs.rm(dir,{recursive:true,force:true});});
  await fs.writeFile(log,row(1)+row(2));
  hub.sync(sources,views);hub.sync(sources,views);
  await until(()=>updates.at(-1)?.[1]===2);
  assert.deepEqual(calls,[0]);
  hub.sync(sources,[]);await fs.appendFile(log,row(3));hub.refresh(key);await wait(35);
  assert.equal(calls.length,1);
  hub.sync(sources,views);
  await until(()=>updates.at(-1)?.[1]===3);
  assert.equal(calls.at(-1),Buffer.byteLength(row(1)+row(2)));
  await fs.writeFile(log,row(4));hub.refresh(key);
  await until(()=>updates.at(-1)?.[1]===4);
  assert.equal(updates.at(-1)[2].trim(),row(4).trim());
  hub.sync(new Map(),[]);assert.deepEqual(hub.inspect(),[]);
});
test('closing a view discards a pending slow read, including when its key is reused',async t=>{
  let resolve,old=true;
  const ack=new Promise(r=>resolve=r),snapshots=[];
  const hub=createHub({block:async()=>{const first=old;if(first){old=false;await ack;}
    return {id:'id',size:row(1).length,start:0,buf:Buffer.from(row(first?1:2))};},
    send:(key,d)=>snapshots.push(d.snap?.step)});
  t.after(()=>hub.close());
  const sources=new Map([['id',{key:'id',log:'a.ener'}]]),views=[{key:'id',kind:'log'}];
  hub.sync(sources,views);await until(()=>!old);
  hub.sync(new Map(),[]);hub.sync(sources,views);
  await until(()=>snapshots.length);
  resolve();await wait(30);assert.deepEqual(snapshots,[2]);
});
test('trajectory preview skips incomplete frames and compact curves retain spikes and endpoints',()=>{
  const frame='2\ncomplete\nH 1 2 3\nO 4 5 6\n';
  assert.equal(lastFrame(frame+'3\nincomplete\nH 0 0 0\n'),frame);
  const a=Array.from({length:5000},(_,x)=>({x,y:x===2901?100:x===2902?-60:0}));
  const b=compact(a);
  assert.ok(b.length<=720);assert.equal(b[0],a[0]);assert.equal(b.at(-1),a.at(-1));
  assert.ok(b.includes(a[2901])&&b.includes(a[2902]));assert.ok(b.every((v,i)=>!i||v.x>b[i-1].x));
});
