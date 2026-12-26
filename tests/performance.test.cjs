'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const {createRemote}=require('../remote.cjs');

function sessions(t){
  const userDir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-switch-'));
  const shells=[];
  const connector=async()=>{
    const result=Promise.withResolvers();
    const shell={alive:true,exec:()=>result.promise,finish:()=>result.resolve('/bench\0bench\0nohup'),
      close(){this.alive=false;result.reject(Error('closed'));}};
    shells.push(shell);return shell;
  };
  const remote=createRemote({userDir,allowed:new Set(),indexes:new Map(),connector});
  t.after(()=>{remote.close();fs.rmSync(userDir,{recursive:true,force:true});});
  const profile=()=>({id:randomUUID(),host:'127.0.0.1',user:'bench',auth:'password'});
  return {remote,shells,profile};
}
test('cancelled connection leaves active target intact and can be retried immediately',async t=>{
  const {remote,shells,profile}=sessions(t),a=profile(),b=profile();
  const first=remote.action('connectFast',a);shells[0].finish();await first;
  const slow=remote.action('connectFast',b);await Promise.resolve();
  assert.equal((await remote.action('cancelConnect',b)).active.id,a.id);
  await assert.rejects(slow);assert.equal(shells[1].alive,false);
  const next=remote.action('connectFast',b);shells[2].finish();await next;
  assert.equal((await remote.action('summary')).active.id,b.id);
});
test('cancelling a shared connection cannot disconnect an independent board subscriber',async t=>{
  const {remote,shells,profile}=sessions(t),p=profile();
  await remote.action('save',p);
  const slow=remote.action('connectFast',p),board=remote.monitor.connect(p.id);
  await remote.action('cancelConnect',p);
  shells[0].finish();await board;await assert.rejects(slow);
  assert.equal(remote.monitor.session(p.id).shell.alive,true);
  assert.equal((await remote.action('summary')).active,null);
});
test('older job selection cannot replace a later job or another location',async()=>{
  const text=fs.readFileSync(require.resolve('../app/workspace.js'),'utf8');
  const buttons=[0,1].map(job=>({dataset:{job,op:'log'}})),shown=[],pending=[];
  const ctx={page:'jobs',jobId:0,api:{history:async()=>buttons.map((_,file)=>({file,status:{state:'idle'}})),
    recent:()=>{const request=Promise.withResolvers();pending.push(request);return request.promise;}},
    all:q=>q==='[data-job]'?buttons:[],$:()=>({}),wrap:fn=>fn,observe:v=>shown.push(v),esc:String,states:{},icons(){}};
  vm.runInNewContext(text.slice(text.indexOf('let jobSelection='),text.indexOf('function supplementEnergy')),ctx);
  await ctx.loadJobs();
  const first=buttons[0].onclick(),next=buttons[1].onclick();
  pending[1].resolve('second');await next;pending[0].resolve('first');await first;
  const old=buttons[0].onclick();ctx.jobId++;pending[2].resolve('old');await old;
  assert.deepEqual(shown,['second']);
});
