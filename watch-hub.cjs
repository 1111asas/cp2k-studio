'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {Worker}=require('node:worker_threads');
const KiB=1024;
const still=(r)=>r?.missing?null:r;
const interval=n=>[1,2,3,5,10,15,30,60].includes(n)?n:5;
async function localBlock(file,offset,n,id){
  let fd;
  try{
    fd=await fs.open(file,'r');const st=await fd.stat();if(!st.isFile())throw Error('请选择普通文件。');
    const key=st.dev+'-'+st.ino+(/^\\\\(?:wsl\.localhost|wsl\$)\\/i.test(file)?'':'-'+st.birthtimeMs);
    const start=key===id&&offset<=st.size?offset:0;
    const b=Buffer.allocUnsafe(Math.min(n,st.size-start));
    const size=b.length?(await fd.read(b,0,b.length,start)).bytesRead:0;
    return {id:key,size:st.size,mtime:st.mtimeMs,start,buf:b.subarray(0,size)};
  }catch(e){if(e.code==='ENOENT')return {missing:true};throw e;}
  finally{await fd?.close();}
}
function parsePool(){
  let worker,ticket=0;const pending=new Map();
  function ask(m){
    if(!worker){
      const w=worker=new Worker(path.join(__dirname,'watch-feed.cjs'));
      w.on('message',({ticket,error,result})=>{
        const req=pending.get(ticket);if(!req)return;
        pending.delete(ticket);if(error)req.reject(Error(error));else req.resolve(result);
      });
      const crashed=e=>{
        if(worker!==w)return;worker=null;
        for(const v of pending.values())v.reject(e);
        pending.clear();
      };
      w.on('error',crashed);w.on('exit',()=>crashed(Error('监控读取器已退出，请刷新。')));
    }
    return new Promise((resolve,reject)=>{
      pending.set(++ticket,{resolve,reject});worker.postMessage({...m,ticket});
    });
  }
  return {ask,forget:key=>{if(worker)ask({key,forget:true}).catch(()=>{});},
    close:()=>{worker?.terminate();worker=null;for(const p of pending.values())p.reject(Error('监控已关闭。'));pending.clear();}};
}
function createHub({block,send,sample,readers=parsePool()}){
  const feeds=new Map();let seq=0,closed=false;
  const emit=f=>{if(feeds.get(f.src.key)===f&&f.wants.length)send(f.src.key,f.data);};
  function schedule(f,delay){
    clearTimeout(f.timer);
    if(!closed&&f.wants.length&&feeds.get(f.src.key)===f){
      f.timer=setTimeout(()=>poll(f),delay);f.timer.unref?.();
    }
  }
  async function latest(f){
    const src=f.src;if(!src.xyz)return;
    const meta=still(await block(src,src.xyz,0,0,''));
    if(!meta){delete f.data.xyz;f.frameId=null;f.data.frameNote='等待位置轨迹';return;}
    const sig=[meta.id,meta.size,meta.mtime].join('/');
    if(f.frameId===sig)return;
    // Only transfer the last complete frame, even for a many-GB trajectory.
    let n=Math.min(meta.size,f.frameBytes||65536),xyz='';
    while(n){
      const r=await block(src,src.xyz,Math.max(0,meta.size-n),n,meta.id);
      if(!r||r.missing||r.id!==meta.id)break;
      if(closed||feeds.get(src.key)!==f)return;
      xyz=await readers.ask({frame:r.buf.toString('utf8')});
      if(xyz||n>=meta.size||n>=8*1024*KiB)break;
      n=Math.min(meta.size,n*4);
    }
    f.frameId=sig;f.frameBytes=n;
    if(xyz){f.data.xyz=xyz;f.data.frameNote='';}else{delete f.data.xyz;f.data.frameNote='等待完整 XYZ 帧（预览上限 8 MiB）';}
  }
  async function read(f){
    const src=f.src,p=f.position||{};
    const base=256*KiB,limit=(src.remoteId?4096:1024)*KiB;
    const size=p.size>p.offset?Math.min(limit,Math.max(base,p.size-p.offset)):base;
    let r=still(await block(src,src.log,p.offset||0,size,p.id));
    if(!r)throw Error('等待日志文件');
    let reset=!p.id||r.id!==p.id||r.start!==p.offset||(p.offset===r.size&&r.mtime!==p.mtime&&!r.buf.length);
    if(reset&&p.offset&&r.start!==0)r=still(await block(src,src.log,0,base,''));
    if(!r)throw Error('等待日志文件');
    if(!reset&&!r.buf.length)return false;
    let chunk=reset?r.buf.subarray(0,base):r.buf,offset=r.start+chunk.length;
    if(reset)f.data.recent=false;
    // Keep the header (run type, step baseline) plus a bounded tail for long runs.
    if(reset&&r.size-offset>2*1024*KiB){
      const tail=await block(src,src.log,r.size-1024*KiB,1024*KiB,r.id);
      if(tail.id!==r.id||tail.start!==r.size-1024*KiB)throw Error('文件已更换，正在重新读取。');
      const first=tail.buf.indexOf(10),body=tail.buf.subarray(first<0?tail.buf.length:first+1);
      chunk=Buffer.concat([chunk.subarray(0,chunk.lastIndexOf(10)+1),body]);
      f.data.recent=true;offset=tail.start+tail.buf.length;
    }
    const options={format:/\.ener$/i.test(src.log)?'ener':'out',runType:src.runType,startStep:src.startStep,totalSteps:src.totalSteps};
    if(closed||feeds.get(src.key)!==f)return false;
    if(reset||!f.decoder)f.decoder=new TextDecoder();
    const result=await readers.ask({key:f.id,reset,chunk:f.decoder.decode(chunk,{stream:true}),options});
    Object.assign(f.data,result);
    f.position={offset,size:r.size,id:r.id,mtime:r.mtime};return offset<r.size;
  }
  async function poll(f){
    if(closed||f.busy||!f.wants.length||feeds.get(f.src.key)!==f)return;
    clearTimeout(f.timer);f.busy=true;
    const old=f.data.snap,prevError=f.data.error,prevFrame=f.frameId,prevNote=f.data.frameNote;
    let more=false;
    try{
      const kinds=new Set(f.wants.map(w=>w.kind));
      if(f.src.sample){if(!f.data.snap)Object.assign(f.data,await sample());}
      else{
        if(f.src.log&&[...kinds].some(k=>k!=='structure'))more=await read(f);
        if(kinds.has('structure')&&f.src.xyz)try{await latest(f);}catch(e){f.data.frameNote=e.message;}
      }
      f.data.error='';f.failed=0;
    }catch(e){f.failed=(f.failed||0)+1;f.data.error=e.message;}
    finally{
      f.busy=false;
      if(closed||feeds.get(f.src.key)!==f){if(!closed)readers.forget(f.id);return;}
      const changed=old!==f.data.snap||prevError!==f.data.error||prevFrame!==f.frameId||prevNote!==f.data.frameNote||f.data.catchingUp!==more;
      f.data.catchingUp=more;
      if(changed||!f.sent||f.force){
        if(!f.data.error&&(old!==f.data.snap||prevFrame!==f.frameId||!f.sent))f.data.updated=Date.now();
        if(changed||!f.sent)f.data.revision=++seq;
        f.sent=true;emit(f);
      }
      if(!more&&!f.again)settle(f,!f.data.error&&(!f.data.frameNote||!f.wants.some(w=>w.kind==='structure')));
      const delay=f.again||more?0:f.src.sample?null:f.failed?Math.min(45000,2500*2**Math.min(f.failed,4)):f.period;
      f.again=f.force=false;
      if(delay!==null)schedule(f,delay);
    }
  }
  function sync(sources,wants){
    const grouped=new Map();
    for(const w of wants){
      if(!sources.has(w.key))continue;
      if(!grouped.has(w.key))grouped.set(w.key,[]);
      grouped.get(w.key).push(w);
    }
    for(const [key,f] of feeds)if(!sources.has(key)){
      clearTimeout(f.timer);settle(f,false);feeds.delete(key);readers.forget(f.id);
    }else if(!grouped.has(key)){clearTimeout(f.timer);settle(f,false);f.wants=[];}
    for(const [key,rows] of grouped){
      let f=feeds.get(key);
      if(!f){f={id:++seq,src:sources.get(key),wants:[],data:{},busy:false};feeds.set(key,f);}
      const change=JSON.stringify(f.wants)!==JSON.stringify(rows)||f.src!==sources.get(key);
      f.src=sources.get(key);f.wants=rows;f.period=Math.min(...rows.map(r=>interval(r.seconds)))*1000;
      if(change){if(f.sent)emit(f);if(f.busy)f.again=true;else schedule(f,0);}
    }
  }
  function refresh(key){
    const f=feeds.get(key);if(!f)return;
    f.force=true;if(f.busy)f.again=true;else schedule(f,0);
  }
  function settle(f,ok){
    f.check?.resolve(ok);f.check=null;
  }
  async function check(keys){
    const checks=[];
    for(const key of new Set(keys)){
      const f=feeds.get(key);if(!f?.wants.length)continue;
      if(!f.check){f.check=Promise.withResolvers();refresh(key);}
      checks.push(f.check.promise);
    }
    return (await Promise.all(checks)).every(Boolean);
  }
  function close(){
    closed=true;for(const f of feeds.values()){clearTimeout(f.timer);settle(f,false);}feeds.clear();readers.close();
  }
  return {sync,refresh,check,close,inspect:()=>[...feeds.values()].map(f=>({key:f.src.key,views:f.wants.length,busy:f.busy,offset:f.position?.offset}))};
}
module.exports={localBlock,createHub};
