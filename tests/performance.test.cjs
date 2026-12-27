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

test('cancelling before SSH ready aborts the transport and rejects a late host prompt',async t=>{
  const userDir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-handshake-'));
  let verify,prompted=false;
  const connector=(_p,_secret,check,signal)=>new Promise((_,reject)=>{
    verify=check;signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  });
  const remote=createRemote({userDir,connector,dialog:{showMessageBox(){prompted=true;}}});
  t.after(()=>{remote.close();fs.rmSync(userDir,{recursive:true,force:true});});
  const p={id:randomUUID(),host:'127.0.0.1',user:'bench',auth:'password'};
  const request=remote.action('connectFast',p);
  await remote.action('cancelConnect',p);
  await assert.rejects(request,{name:'AbortError'});
  await assert.rejects(verify(p,'fake'),{name:'AbortError'});
  assert.equal(prompted,false);
});
test('completed sidecar flushes the last row and a large append stays contiguous',()=>{
  const read=monitor.stream({format:'out'});
  read({block:{chunk:'MD| Step number 1',size:17,offset:17},publish:true,detected:true});
  const result=read({block:{chunk:'23\n',size:60*1024**2,offset:20},extra:{chunk:'123 1 0.25 300 -20 -19.8 1'},publish:true,detected:true,done:'completed'});
  assert.equal(result.seek,undefined);assert.equal(result.snap.step,123);assert.equal(result.energy.step,123);
});
test('board consumes all appended blocks after a hidden partial line, including UTF-8 splits',async t=>{
  const {createHub}=require('../watch-hub.cjs');
  const key='log',sources=new Map([[key,{key,log:'md.out'}]]),views=[{key,kind:'log',seconds:60}];
  let file=Buffer.from('MD| Step number 1\nMD| Step number 2'),data;
  const offsets=[];
  const hub=createHub({block:async(_,f,start,n)=>{
    offsets.push([start,n]);
    return {id:'file',start,size:file.length,buf:file.subarray(start,start+n)};
  },send:(_,d)=>data=d});
  t.after(()=>hub.close());
  const keepAlive=setTimeout(()=>{},5000);t.after(()=>clearTimeout(keepAlive));
  hub.sync(sources,views);await hub.check([key]);hub.sync(sources,[]);
  const start=file.length;
  const boundary=256*1024+3*1024**2;
  file=Buffer.concat([file,Buffer.from('3\n'+' '.repeat(boundary-3).replace(/ {1024}/g,s=>s.slice(1)+'\n')+'温度\nMD| Step number 24\n')]);
  hub.sync(sources,views);assert.equal(await hub.check([key]),true);
  assert.deepEqual(offsets[1],[start,256*1024]);
  assert.equal(offsets[2][1],1024*1024);
  assert.equal(offsets.at(-1)[0],start+boundary);
  for(let i=2;i<offsets.length;i++)assert.equal(offsets[i][0],offsets[i-1][0]+offsets[i-1][1]);
  assert.equal(hub.inspect()[0].offset,file.length);
  assert.equal(data.snap.step,24);assert.match(data.log,/温度/);assert.equal(data.recent,false);
});

test('remote catch-up uses bounded ranges and preserves warnings and SCF numbering outside the retained graph',async t=>{
  const {createHub}=require('../watch-hub.cjs');
  const key='remote',sources=new Map([[key,{key,remoteId:'bench',log:'md.out'}]]);
  const first=Buffer.from(' MD| Step number 32\n');
  const rows=Array.from({length:5000},(_,i)=>
    ' Step Update method Time Convergence Total energy Change\n 1 OT DIIS 0.225 1.2E-5 -20.001 -0.01\n MD| Step number '+(33+i)+'\n MD| Potential energy [hartree] -20.1\n'+' '.repeat(950)+'\n').join('');
  const full=Buffer.concat([first,Buffer.from(' *** WARNING in monitor ***\n'+rows)]);
  const reads=[];let file=first,value;
  const hub=createHub({block:async(_,f,start,n)=>{
    const buf=file.subarray(start,start+n);reads.push([start,n,buf.length]);
    return {id:'id1',start,size:file.length,buf};
  },send:(_,d)=>value=d});
  t.after(()=>hub.close());
  const keepAlive=setTimeout(()=>{},5000);t.after(()=>clearTimeout(keepAlive));
  hub.sync(sources,[{key,kind:'log',seconds:60}]);await hub.check([key]);
  file=full;await hub.check([key]);await hub.check([key]);
  assert.equal(reads[2][1],4*1024**2);
  assert.equal(reads.at(-1)[1],256*1024);
  for(let i=1;i<reads.length;i++)assert.equal(reads[i][0],reads[i-1][0]+reads[i-1][2]);
  assert.equal(value.snap.warnings,1);assert.equal(value.snap.scfCycle,5000);assert.equal(value.snap.startStep,31);
  assert.equal(value.snap.step,5032);assert.equal(value.snap.completed,5001);
  assert.equal(value.snap.series.scf.at(-1).x,5000);assert.equal(value.recent,false);
});
