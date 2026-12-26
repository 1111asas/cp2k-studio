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

const monitor=require('../domain/monitor.js');
test('byte boundaries keep the original UTF-8 log, restart baseline, sidecar and SCF coordinates',()=>{
  const read=monitor.stream({format:'out'});
  const text=' GLOBAL| Run type MD\n 输出\n'+Array.from({length:5201},(_,i)=>'MD| Step number '+i+'\nMD| Potential energy [hartree] -'+i+'.5\n').join('')+
    'Step Update method Time Convergence Total energy Change\n1 OT DIIS 1.2 1e-7 -11.33 -2e-5\n用户数据';
  const data=Buffer.from(text);
  let result;
  for(let i=0;i<data.length;i+=4093){
    const end=i+4093>=data.length;
    result=read({block:{chunk:data.subarray(i,i+4093)},extra:i?null:{chunk:'1 0.5 0.25 300 -20 -19.8 1\n'},done:end&&'completed',publish:end});
  }
  assert.equal(result.tail,text.slice(-75000));
  assert.deepEqual(result.snap,monitor.create().feed(text).end('completed'));
  const wire=monitor.pack(result.snap);
  assert.ok(wire.series.energy instanceof Float64Array);
  assert.deepEqual(monitor.unpack(structuredClone(wire)),result.snap);
  assert.equal(result.energy.step,1);
  const reset=read({block:{chunk:'MD| Step number 4\n',reset:true},extra:{chunk:'2 1 0.2 280 -19 -18.8 2\n',reset:true},publish:true});
  assert.equal(reset.tail,'MD| Step number 4\n');assert.equal(reset.snap.step,4);
  assert.deepEqual(reset.energy.series.energy,[{x:2,y:-19}]);
});
test('a split UTF-8 character survives the poll boundary and a partial detected tail starts on a full row',()=>{
  const read=monitor.stream({format:'out'}),bytes=Buffer.from('温度\n');
  read({block:{chunk:bytes.subarray(0,2)},publish:true});
  assert.equal(read({block:{chunk:bytes.subarray(2)},publish:true}).tail,'温度\n');
  const size=50*1024**2;
  const header=read({block:{size,offset:100,chunk:'MD| Step number 7\n'},detected:true,publish:true});
  assert.equal(header.seek,size-4*1024**2);
  read({block:{chunk:'part'},detected:true,publish:false});
  const result=read({block:{chunk:'ial\nMD| Step number 88\n'},detected:true,publish:true});
  assert.equal(result.tail,'MD| Step number 88\n');assert.ok(result.recent);
  assert.equal(result.snap.step,88);
});

test('return timestamps are window-local and bounded, including occlusion and incomplete updates',()=>{
  const log=require('../performance.cjs').recorder(3),a=log.window(1),b=log.window(2);
  a.visibility(true,'minimize',1);a.visibility(false,'restore',2);a.visibility(false,'show',3);
  b.mark('visible',4);a.mark('visible',5);a.mark('frame',6);b.mark('frame',7);
  a.mark('input',10);a.mark('input',11);b.mark('unavailable',12);b.mark('secret',13);
  a.mark('caughtUp',14);
  const [first,second]=log.snapshot().entries;
  assert.deepEqual(first,{kind:'return',window:1,reason:'restore',main:2,visible:5,frame:6,input:10,caughtUp:14});
  assert.equal(second.reason,'visibility');assert.equal(second.frame,7);assert.equal(second.unavailable,12);
  assert.equal(second.secret,undefined);
  log.stall(20,51);log.stall(100,65);
  assert.deepEqual(log.snapshot().entries.map(x=>x.window||x.ms),[2,51,65]);
});
test('a return waits for the final chunk and an obsolete check settles on unsubscribe',async t=>{
  const {createHub}=require('../watch-hub.cjs'),key='log',chunks=['1 1 1 1 ','1 1 1\n'];
  let count=0;
  const hub=createHub({block:async(_,file,start)=>{
    const buf=Buffer.from(chunks[count++]||'');
    return {start,id:'test',size:chunks.join('').length,buf};
  },send(){}});
  t.after(()=>hub.close());
  const sources=new Map([[key,{key,log:'test.ener'}]]);
  hub.sync(sources,[{key,kind:'curve',seconds:60}]);
  const keepAlive=setTimeout(()=>{},5000);t.after(()=>clearTimeout(keepAlive));
  assert.equal(await hub.check([key,key]),true);assert.equal(count,2);
  const pending=hub.check([key]);
  hub.sync(sources,[]);
  assert.equal(await pending,false);
});
