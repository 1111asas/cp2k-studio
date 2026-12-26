'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {register}=require('../watch-board.cjs');
const {registerDetected}=require('../detected-files.cjs');
async function fixture(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'board-picker-'));
 const app=new EventEmitter();app.getPath=()=>dir;
 let rpc,n=0,detector,local=[],warnings=[];
 const sender={mainFrame:{},isDestroyed:()=>false,send(){}},profiles=[],sessions=new Map(),records=[];
 const pool={retain(){},listen(fn){detector=fn;},profiles:()=>profiles,jobs:()=>[],session:id=>sessions.get(id),
 async discover(id){const s=sessions.get(id),result={jobs:s.jobs,warnings:[]};detector(result,s);return result;}};
 const board=register({app,root:dir,ipcMain:{handle:(_,cb)=>rpc=cb},main:()=>({webContents:sender,isDestroyed:()=>false}),
   remote:{monitor:pool},jobs:()=>records,scanLocal:async()=>{n++;return {jobs:local,warnings};}});
 const api={};
 registerDetected({handler:(k,f)=>api[k]=f,scan:board.scanLocal});
 t.after(async()=>{board.close();await fs.rm(dir,{recursive:true,force:true});});
 return {api,dir,records,board,count:()=>n,local:(rows,w=[])=>{local=rows;warnings=w;},
 remote(id){const s={hostKey:'host-'+id,profile:{id,name:id,connected:true},jobs:[]};profiles.push(s.profile);sessions.set(id,s);return s;},
 call:(op,data)=>rpc({sender,senderFrame:sender.mainFrame},op,data)};
}
function job(title,file,extra={}){return {title,pids:[1],logs:[{verified:true,file,remotePath:file}],...extra};}
test('top detection populates board without polling and board rescans keep the old attach token',async t=>{
 const f=await fixture(t);
 assert.equal((await f.call('detected')).rows.length,0);assert.equal(f.count(),0);
 f.local([job('first','/a.out'),job('second','/b.out')]);
 const top=await f.api.discover();assert.equal(top.jobs[0].scanKey,1);
 const {rows}=await f.call('detected');
 assert.deepEqual(rows.map(r=>r.title),['first','second']);assert.equal(f.count(),1);
 f.board.enriched('/a.out',{trajectory:'/a-pos-1.xyz'});
 assert.equal((await f.call('detected')).rows[0].hasXYZ,true);
 f.local([job('second','/b.out')]);await Promise.all([f.call('detect'),f.call('detect')]);
 assert.equal(f.count(),2);assert.equal(top.jobs[0].scanKey,1);
 const list=(await f.call('detected')).rows;
 assert.deepEqual(list.map(r=>r.status),['running','missing']);
 f.records.push({file:'/a.out',status:{state:'completed'}});
 assert.equal((await f.call('detected')).rows[1].status,'completed');
 assert.equal((await f.call('choices')).records.length,1);
});
test('same path is isolated per machine, reconnecting to another host never reuses a detection',async t=>{
 const f=await fixture(t),a=f.remote('A'),b=f.remote('B');
 f.local([job('Local','/same.out')]);a.jobs=[job('One','/same.out')];b.jobs=[job('Two','/same.out')];
 await Promise.all(['','A','B'].map(id=>f.call('detect',{id})));
 const rows=(await f.call('detected')).rows;
 assert.equal(new Set(rows.map(r=>r.key)).size,3);
 const items=rows.map((r,i)=>({key:r.key,id:'view'+i,kind:'log'}));
 assert.equal((await f.call('commit',{items,layout:'six'})).items.length,3);
 a.profile.connected=false;assert.equal((await f.call('detected')).rows.length,3);
 a.profile.connected=true;a.hostKey='different';
 assert.deepEqual((await f.call('detected')).rows.map(x=>x.title).sort(),['Local','Two']);
});
test('one calculation with alternate logs and multiple MPI ranks has one automatic choice',async t=>{
 const f=await fixture(t);
 const j=job('MPI','/a.out',{pids:[1,2,3],automatic:true,outputs:['/a-pos-1.xyz','/a-frc-1.xyz']});
 j.logs.push({file:'/a.ener',verified:true});
 f.local([j]);await f.api.discover();
 const rows=(await f.call('detected')).rows;
 assert.equal(rows.length,1);assert.equal(rows[0].hasXYZ,true);
 f.local([],['scan failed']);await f.call('detect');
 assert.equal((await f.call('detected')).rows[0].status,'unknown');
});
