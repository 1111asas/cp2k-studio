'use strict';
// Keep SSH credentials and scheduler ownership records in the main process.
// Renderer documents use the same local file contracts as the native viewer.
const path=require('node:path'),posix=path.posix,fs=require('node:fs'),f=fs.promises;
const {randomUUID}=require('node:crypto');
const {normalize,aliases,connect,q}=require('./ssh-connection.cjs');
const {createFiles,resolvePath}=require('./remote-files.cjs');
const {createJobs,references}=require('./remote-jobs.cjs');
const {inputMeta}=require('./folder.cjs');
const Detected=require('./detected-files.cjs');
const MiB=1024**2;
const done=s=>['completed','failed','stopped'].includes(s?.state);
const contains=(base,file)=>{const s=path.relative(base,file);return s!==''&&!path.isAbsolute(s)&&s!=='..'&&!s.startsWith('..'+path.sep);};
const identity=p=>JSON.stringify([p.host,p.port,p.user]);
async function stageInputs(s,payload,resources,allowed,skip=new Set()){
  const entries=new Map(),dir=payload.sourceDir,from=payload.remoteSource;
  const localDir=dir&&path.isAbsolute(dir)&&!s.files.remote(dir)&&[...allowed].some(p=>path.dirname(p)===path.normalize(dir))?dir:null;
  const source=from&&s.files.remote(s.files.local(from))&&allowed.has(s.files.local(from))?posix.dirname(s.files.resolve(from)):undefined;
  const inputs=references(payload.text);
  if(inputs.length>256)throw Error('依赖文件过多，请先将算例目录上传到服务器。');
  for(const [ref,library] of inputs){
    if(/^[A-Z]:[\\/]|^\\\\/i.test(ref))throw Error('输入含本机绝对路径，请将文件上传后改为远程路径 · '+ref);
    if(posix.isAbsolute(ref)||ref.includes('\\'))continue;
    const name=posix.normalize(ref);
    if(skip.has(name)||!name||name==='.'||name==='..'||name.startsWith('../')||name.split('/').some(p=>p.startsWith('.')))continue;
    const target=posix.join(payload.dir,name);
    let data;
    if(source){
      if(posix.join(source,name)===target)continue;
      const copy=await s.files.sync(posix.join(source,name),{optional:true,limit:96*MiB});
      if(copy)data=await f.readFile(copy);
    }
    if(!data&&localDir&&!from){
      const filename=path.resolve(localDir,...name.split('/'));
      if(contains(localDir,filename)){
        const st=await f.lstat(filename).catch(()=>null);
        if(st?.isFile()&&contains(await f.realpath(localDir),await f.realpath(filename))){
          if(st.size>96*MiB)throw Error('请先通过服务器浏览器上传大型依赖 · '+name);
          data=await f.readFile(filename);
        }
      }
    }
    if(!data&&library&&!s.profile.dataDir&&!name.includes('/')&&/^[a-zA-Z0-9_][a-zA-Z0-9_.+-]*$/.test(name)){
      const bundled=path.join(resources,'engine','data',name);
      if((await f.stat(bundled).catch(()=>null))?.isFile())data=await f.readFile(bundled);
    }
    if(data)entries.set(name,{name,data});
  }
  return [...entries.values()];
}
function createRemote({journal,userDir,resources,allowed,indexes,dialog,owner,connector=connect,resumeFactory}){
  const filename=path.join(userDir,'servers.json'),cache=path.join(userDir,'ssh-cache');
  let store={profiles:[],pins:{},records:[]},current,serial=0;
  if(fs.existsSync(filename)){
    try{const data=JSON.parse(fs.readFileSync(filename,'utf8'));
      if(!Array.isArray(data.profiles)||!Array.isArray(data.records))throw Error();
      store={profiles:data.profiles.map(normalize),pins:data.pins||{},records:data.records,links:Array.isArray(data.links)?data.links:[]};
    }catch{throw Error('服务器配置文件无法读取，请检查 servers.json。');}
  }
  function persist(){
    fs.mkdirSync(userDir,{recursive:true});
    const tmp=filename+'.'+randomUUID()+'.new';
    fs.writeFileSync(tmp,JSON.stringify(store,null,2),{mode:0o600,flag:'wx'});fs.renameSync(tmp,filename);
  }
  function use(){
    if(!current?.shell.alive)throw Error('SSH 已断开，请重新连接服务器。');
    return current;
  }
  function check(s){if(s!==current||!s.shell.alive)throw Error('连接已更换，请重新打开远程任务。');}
  // Active is the one write target. Read-only subscriptions lease *their own*
  // connection and never change that target or invoke the scheduler.
  const sessions=new Map(),opening=new Map(),leases=new Set();
  let disposed=false;
  function cancelOpening(id){
    const token=opening.get(id);
    if(!token)return;
    opening.delete(id);token.controller.abort();token.shell?.close();
  }
  function drop(id){
    const s=sessions.get(id);sessions.delete(id);
    if(s){clearTimeout(s.idleTimer);if(current===s)current=null;s.shell.close();}
    cancelOpening(id);
  }
  function idle(s){
    if(!s||s===current||leases.has(s.profile.id)||s.idleTimer)return;
    s.idleTimer=setTimeout(()=>{if(sessions.get(s.profile.id)===s&&s!==current&&!leases.has(s.profile.id))drop(s.profile.id);},60000);
    s.idleTimer.unref?.();
  }
  function keep(s){clearTimeout(s.idleTimer);s.idleTimer=null;return s;}
  function disconnect(){
    serial++;const old=current;current=null;
    if(old&&!leases.has(old.profile.id))drop(old.profile.id);
  }
  function close(){
    disposed=true;serial++;current=null;
    for(const id of opening.keys())cancelOpening(id);
    for(const id of sessions.keys())drop(id);
  }
  function retain(ids){
    leases.clear();for(const id of ids)leases.add(id);
    for(const [id,s] of sessions)if(leases.has(id))keep(s);else idle(s);
  }
  function session(id){
    const s=sessions.get(id);
    if(!s?.shell.alive)throw Error('连接已断开，点「重新连接」继续监控。');
    return s;
  }
  const profiles=()=>store.profiles.map(({id,name,host,auth})=>({id,name,host,auth,connected:!!sessions.get(id)?.shell.alive}));
  async function monitorConnect(id,password){
    const p=store.profiles.find(x=>x.id===id);
    if(!p)throw Error('请先保存服务器配置。');
    const s=await acquire(p,password||'',false,true);
    idle(s);return {root:s.root,home:s.home};
  }
  function monitorJobs(id){
    const s=session(id);
    return saved(s).map(j=>localJob(s,j));
  }
  async function verify(p,hash,signal){
    signal.throwIfAborted();
    const id=p.host+':'+(p.port||22),known=store.pins[id];
    if(known&&known!==hash)throw Error('SSH 主机指纹已改变，请向管理员核实。');
    if(known)return true;
    const result=await dialog.showMessageBox(owner(),{type:'question',buttons:['取消','信任并连接'],defaultId:0,cancelId:0,
      message:'首次连接 '+id,detail:'请核对服务器主机指纹\n'+hash});
    signal.throwIfAborted();
    if(result.response!==1)return false;
    store.pins[id]=hash;persist();return true;
  }
  function save(profile){
    store.profiles=[profile,...store.profiles.filter(r=>r.id!==profile.id)];persist();
  }
  function saved(s){
    const matches=store.records.filter(r=>r.profileId===s.profile.id&&r.hostKey===s.hostKey);
    if(journal){
      const ids=new Set(matches.map(j=>j.id));
      for(const j of journal.accepted(JSON.stringify([s.profile.id,s.hostKey]),true)){
        if(j.profileId!==s.profile.id||ids.has(j.id))continue;
        j.hostKey=s.hostKey;store.records.push(j);matches.push(j);
      }
    }
    return matches;
  }
  function localJob(s,j){
    const {files,profile}=s;
    return {requestId:j.requestId,hosted:j.hosted,file:j.file?files.local(j.file):null,input:j.input?files.local(j.input):null,dir:files.local(j.dir),
      state:'ssh',name:j.name||posix.basename(j.file||j.dir),project:j.project,runType:j.runType,startStep:j.startStep,totalSteps:j.totalSteps,
      mpi:j.mpi,omp:j.omp,date:j.date,remoteHost:profile.name,remoteId:profile.id,remoteDir:j.dir,remotePath:j.file,
      remoteJobId:j.jobId||j.pid,remoteScheduler:j.scheduler,status:j.status,stopRequested:j.stopRequested,managed:j.managed};
  }
  async function status(s,j,deferSave){
    if(j.managed&&done(j.status))return j.status;
    const result=await s.jobs.status(j);
    if(j.managed&&JSON.stringify(result)!==JSON.stringify(j.status)){
      j.status=result;if(deferSave)deferSave();else persist();
    }
    return result;
  }
  function history(s,limit=256){
    if(!Number.isSafeInteger(limit))limit=256;
    if(s.refresh&&s.limit>=limit)return s.refresh.then(a=>a.slice(0,limit));
    const request=checkHistory(s,limit).finally(()=>{if(request===s.refresh)s.refresh=null;});
    s.limit=limit;return s.refresh=request;
  }
  async function checkHistory(s,limit){
    const out=[];let changed=false;
    for(const j of saved(s).slice(0,limit)){
      if(current!==s||!s.shell.alive)break;
      try{const st=await status(s,j,()=>{changed=true;});out.push({...localJob(s,j),status:st});}
      catch(e){out.push({...localJob(s,j),status:{state:'unknown',details:e.message}});}
    }
    if(changed)persist();
    return out;
  }
  const aliasCache={at:0};
  function aliasList(){
    if(!aliasCache.at||Date.now()-aliasCache.at>30000){aliasCache.value=aliases();aliasCache.at=Date.now();}
    return aliasCache.value;
  }
  async function state(fast=false){
    const s=current;
    if(!s?.shell.alive)return {profiles:store.profiles,active:null,connected:false,jobs:[],aliases:aliasList()};
    const items=fast?saved(s).map(j=>localJob(s,j)):await history(s);check(s);
    return {profiles:store.profiles,active:s.profile,connected:true,aliases:aliasList(),jobs:items,root:s.root,home:s.home,scheduler:s.scheduler};
  }
  async function createSession(p,password,token){
    const {signal}=token.controller;
    const shell=await connector(p,String(password||''),(profile,hash)=>verify(profile,hash,signal),signal);
    let s;
    try{
      token.shell=shell;
      if(opening.get(p.id)!==token)throw Error('连接请求已取消。');
      const answer=await shell.exec(`printf '%s\\0%s\\0%s' "$HOME" "$(id -un)" "$(if command -v sbatch >/dev/null || command -v squeue >/dev/null; then printf slurm; else printf nohup; fi)"`);
      const [home,login,auto]=answer.split('\0');
      if(!home?.startsWith('/')||!login)throw Error('未识别服务器主目录，请确认远端使用 Linux 与 Bash。');
      const root=resolvePath(home,p.root,home),scheduler=p.scheduler==='auto'?auto:p.scheduler;
      const files=createFiles({shell,profile:p,home,root,cache,allowed,indexes});
      const jobs=createJobs({exec:shell.exec,put:files.put,profile:p,home});
      s={home,root,scheduler,profile:p,shell,files,jobs,hostKey:JSON.stringify([identity(p),home,login]),tracked:new Map(),scanned:new Map()};
      if(resumeFactory)s.resume=resumeFactory(s);
      return s;
    }catch(e){shell.close();throw e;}
  }
  function acquire(p,password,force=false,monitor=false){
    const key=JSON.stringify(p),old=sessions.get(p.id),pending=opening.get(p.id);
    if(!force&&old?.shell.alive&&JSON.stringify(old.profile)===key)return Promise.resolve(keep(old));
    if(!force&&pending?.key===key){if(monitor)pending.monitor=true;return pending.promise;}
    if(pending)cancelOpening(p.id);
    const token={key,monitor,controller:new AbortController()};opening.set(p.id,token);
    token.promise=createSession(p,password,token).then(s=>{
      if(disposed||opening.get(p.id)!==token){s.shell.close();throw Error('连接请求已取消。');}
      if(old){clearTimeout(old.idleTimer);old.shell.close();}
      sessions.set(p.id,s);if(old&&current===old)current=s;
      return s;
    }).finally(()=>{if(opening.get(p.id)===token)opening.delete(p.id);});
    return token.promise;
  }
  async function open(data,fast){
    const p=normalize(data),seq=++serial;
    const s=await acquire(p,data.password,!!data.forceReconnect);
    if(seq!==serial){idle(s);throw Error('已取消旧的连接请求。');}
    const previous=current;current=keep(s);idle(previous);
    if(!store.profiles.some(v=>JSON.stringify(v)===JSON.stringify(p)))save(p);
    return state(fast);
  }
  async function action(key,data={}){
    if(key==='state')return state();
    if(key==='summary')return state(true);
    if(key==='connectFast')return open(data,true);
    if(key==='cancelConnect'){
      serial++;
      const token=opening.get(data.id);
      if(!token?.monitor)cancelOpening(data.id);
      return state(true);
    }
    if(key==='key')return (await dialog.showOpenDialog(owner(),{title:'选择 SSH 私钥文件',properties:['openFile']})).filePaths[0]||null;
    if(key==='connect')return open(data);
    if(key==='save'){
      const p=normalize(data);
      if(p.id===current?.profile.id)serial++;
      drop(p.id);
      save(p);return state(true);
    }
    if(key==='remove'){
      if(current?.profile.id===data.id)serial++;
      drop(data.id);
      store.profiles=store.profiles.filter(p=>p.id!==data.id);persist();return state(true);
    }
    if(key==='disconnect'){disconnect();return state(true);}
    const s=use(),{files,shell}=s,p=files.resolve(data.path);
    if(key==='resumeScan'&&s.resume)return s.resume.scan(data);
    if(key==='resumeDraft'&&s.resume)return s.resume.draft(data);
    if(key==='list')return files.list(p);
    if(key==='scan')return files.scan(p);
    if(key==='linkFolder'){
      const j=s.candidates?.get(data.scanKey);
      if(!j?.jobId||j.managed)throw Error('请重新检测远程作业。');
      const result=await files.scan(p);check(s);
      const options=result.jobs.filter(o=>o.log&&!/\.ener$/i.test(o.log));
      if(!options.length)throw Error('目录内没有可识别的计算日志，请选择运行目录。');
      const choices=options.map((o,i)=>({title:o.title,hint:o.hint,file:o.log,index:i}));
      if(!data.file&&choices.length>1)return {choices};
      const selected=data.file?options[data.index]:options[0];
      if(!selected||(data.file&&selected.log!==data.file)||s.candidates.get(data.scanKey)!==j)throw Error('检测结果已变化，请重新关联。');
      const target={dir:selected.remoteDir,input:selected.input?files.remote(selected.input):null,file:files.remote(selected.log),
        trajectory:selected.trajectory?files.remote(selected.trajectory):null,energy:files.remote(selected.files.find(r=>/\.ener$/i.test(r.name))?.file)||null};
      if(!target.file)throw Error('未找到远程日志。');
      if(j.submitted&&j.submitted!=='N/A'){
        const id=linkId(s,j);
        store.links=[{id,...target},...(store.links||[]).filter(v=>v.id!==id)].slice(0,200);persist();
      }
      Object.assign(j,target,{verified:true,name:posix.basename(target.file)});
      s.scanned.set(selected.log,j);
      onDetected?.({partial:true,jobs:[{title:j.jobName||j.name,location:'Slurm #'+j.jobId,
        dir:j.dir,pids:[j.jobId],remoteTrajectory:j.trajectory,logs:[{remotePath:target.file,verified:true}]}]},s);
      return {log:{file:selected.log,remotePath:target.file,verified:true,reason:'已关联目录'}};
    }
    if(key==='file'){
      const rec=files.record(p,data.kind);if(data.materialize)await files.sync(p);return rec;
    }
    if(key==='stat'){
      const answer=(await shell.exec('p='+q(p)+'; if [ -d "$p" ]; then echo d; elif [ -f "$p" ]; then stat -Lc %s -- "$p"; fi')).trim();
      return {exists:!!answer,dir:answer==='d',size:Number(answer)||0};
    }
    if(key==='mkdir')return shell.exec('umask 077; mkdir -- '+q(p));
    if(key==='read'){
      const info=await files.block(p,0,12*MiB);
      if(info.missing)throw Error('服务器上未找到该文件。');
      if(info.size>12*MiB||info.buf.includes(0))throw Error('请选择不超过 12 MiB 的文本文件，其他格式可直接下载。');
      return {text:new TextDecoder('utf-8',{fatal:true}).decode(info.buf)};
    }
    if(key==='write'){
      if(typeof data.text!=='string'||Buffer.byteLength(data.text)>12*MiB)throw Error('请保存不超过 12 MiB 的 UTF-8 文本。');
      await files.put(p,Buffer.from(data.text),data.overwrite===true);return;
    }
    if(key==='upload'){
      const r=await dialog.showOpenDialog(owner(),{title:'上传到服务器',properties:['openFile','multiSelections']});
      if(r.canceled)return;
      for(const file of r.filePaths){check(s);await files.put(posix.join(p,path.basename(file)),fs.createReadStream(file,{highWaterMark:4*MiB}));}
      return r.filePaths.length;
    }
    if(key==='download'){
      const choice=await dialog.showSaveDialog(owner(),{defaultPath:posix.basename(p)});
      if(choice.canceled)return;
      check(s);const local=await files.sync(p);await f.copyFile(local,choice.filePath);return choice.filePath;
    }
    throw Error('不支持的服务器操作。');
  }
  function lookup(s,file){
    const remote=s.files.remote(file);
    const item=saved(s).find(j=>j.file===remote)||s.scanned.get(file);
    if(!item)throw Error('请先在当前服务器上检测或选择任务。');
    return item;
  }
  async function follow(s,file,version){
    const tracked=s.tracked.get(file);if(!tracked)return null;
    const {files}=s,t=tracked.track;
    const list=[...(t.trajectory?[t.trajectory]:t.positions),...(t.energy?[]:t.energies)];
    if(list.length){
      const found=await s.shell.exec(list.map((p,i)=>'if [ -s '+q(files.remote(p))+' ]; then echo '+i+'; fi').join('\n'));
      for(const n of found.trim().split(/\s+/).filter(Boolean)){
        const pathName=list[+n];
        if(pathName)await files.sync(files.remote(pathName),{append:true,optional:true,max:t.energies.includes(pathName)?8192:Infinity});
      }
    }
    check(s);
    const result=await Detected.follow(t,indexes,allowed,version);
    if(result?.file)Object.assign(result,files.record(files.remote(result.file),'data'));
    if(result?.energy)Object.assign(result.energy,files.record(files.remote(result.energy.file),'log'));
    return result;
  }
  async function attach(s,j){
    const {files}=s,job=localJob(s,j);
    if(!job.file)throw Error('任务还未写出日志，请稍后再检测。');
    allowed.add(job.file);
    const input=j.input&&await files.sync(j.input,{optional:true,limit:12*MiB});
    let meta;
    if(input){
      allowed.add(input);
      meta=inputMeta(await f.readFile(input,'utf8'));
      if(meta?.coordFile&&!posix.isAbsolute(meta.coordFile)&&!meta.coordFile.split('/').includes('..'))
        await files.sync(posix.join(j.dir,meta.coordFile),{limit:12*MiB,optional:true});
    }
    if(!await files.sync(j.file,{optional:true,max:512*1024})){
      await f.mkdir(path.dirname(job.file),{recursive:true});await f.writeFile(job.file,'',{flag:'a'});
    }
    const log={file:job.file,project:meta?.project||(j.managed?j.project:undefined),runType:j.runType};
    const detected=await Detected.inspect({cwd:job.dir,inputFile:input,dir:job.dir},log);
    const {track,related}=detected;
    if(!j.managed){
      if(j.trajectory)track.positions=[files.local(j.trajectory)];
      if(j.energy)track.energies=[files.local(j.energy)];
      if(j.trajectory||j.energy){track.trajectory=null;track.energy=null;}
    }
    if(j.managed&&['MD','GEO_OPT','CELL_OPT','GEOMETRY_OPTIMIZATION'].includes(j.runType)){
      track.positions=j.live?[path.join(job.dir,...j.live.file.split('/'))]:[];track.trajectory=null;
      related.files=related.files.filter(f=>f.role!=='trajectory');related.trajectory=null;
    }
    related.files=related.files.map(r=>({...r,...files.record(files.remote(r.file),r.kind)}));
    if(related.project)job.project=related.project;
    if(related.totalSteps)job.totalSteps=related.totalSteps;
    if(related.runType)job.runType=related.runType;
    check(s);
    s.tracked.set(job.file,detected);
    return {...job,related,model:detected.model,inputSnapshot:detected.inputSnapshot,live:track.positions.length||track.energies.length?'ssh':null};
  }
  function linkId(s,j){
    return JSON.stringify([s.profile.id,s.hostKey,j.jobId,j.submitted,j.jobName,j.submitDir,j.command]);
  }
  let onDetected;
  async function discover(s,boardOnly=false){
    const jobs=[],warnings=[],scanned=new Map();
    let live=[];
    try{live=await s.jobs.discover();}catch(e){warnings.push(e.message);}
    for(const j of saved(s)){
      if(done(j.status))continue;
      try{if(!done(await status(s,j)))live.unshift(j);}catch(e){warnings.push(e.message);}
    }
    const seen=new Set(),candidates=new Map();
    const owners=new Map();
    for(const j of live){
      if(j.jobId&&!j.managed&&j.submitted){
        const link=store.links?.find(v=>v.id===linkId(s,j));
        if(link){
          try{
            if(!(await s.files.block(link.file,0,0)).missing)
              Object.assign(j,{file:link.file,input:link.input,dir:link.dir,trajectory:link.trajectory,energy:link.energy,name:posix.basename(link.file),verified:true});
          }catch{warnings.push('上次关联的目录暂时无法访问。');}
        }
      }
      if(j.file&&j.jobId){
        if(!owners.has(j.file))owners.set(j.file,new Set());
        owners.get(j.file).add(j.jobId);
      }
    }
    for(const j of live){
      const key=j.jobId?'j'+j.jobId:j.file||'p'+j.pid;
      if(seen.has(key))continue;seen.add(key);
      const scanKey='ssh:'+randomUUID();
      const item={...j,scanKey};
      if(j.jobId&&!j.managed&&owners.get(j.file)?.size>1)item.file=null;
      let local;
      try{local=localJob(s,item);}catch(e){
        if(!item.jobId)throw e;
        warnings.push('#'+item.jobId+' · '+e.message);
        local={file:null,remoteDir:item.dir};
      }
      if(local.file)scanned.set(local.file,item);
      const canLink=!!j.jobId&&!j.managed&&!j.jobId.includes('[');
      if(canLink)candidates.set(scanKey,item);
      const verified=!!local.file&&!!(j.managed||!j.jobId||j.verified);
      jobs.push({title:j.jobName&&!j.managed?j.jobName:local.project||local.name,dir:local.remoteDir,scanKey,managed:j.managed,
        remoteTrajectory:item.trajectory||(j.live?.file?posix.resolve(j.dir,j.live.file):undefined),runType:j.runType,isSlurm:!!j.jobId,queueState:j.queueState,cpus:j.cpus,canLink,
        pids:j.pids?.length?j.pids:[j.jobId||j.pid],exe:posix.basename(j.executable||'cp2k'),
        location:'SSH · '+(j.jobId?'Slurm #'+j.jobId:'PID '+j.pid),automatic:verified,
        logs:local.file?[{file:local.file,remotePath:j.file,verified,reason:verified?'远程输出':'候选日志 · 请核对',project:j.managed?j.project:undefined}]:[]});
    }
    if(boardOnly){
      if(session(s.profile.id)!==s)throw Error('服务器已更换，请重新检测。');
    }else{check(s);s.scanned=scanned;s.candidates=candidates;}
    const result={jobs,warnings};
    onDetected?.(result,s);
    return result;
  }
  async function prepare(s,payload){
    if(payload.remoteId!==s.profile.id)throw Error('计算位置已改变，请重新核对运行设置。');
    const p={...payload,dir:resolvePath(s.root,payload.dir,s.home)};
    if(!String(payload.dir||'').trim())throw Error('请填写远程工作目录。');
    if(p.resumeToken&&!s.resume)throw Error('请选择当前服务器的输入。');
    const restart=p.resumeToken?await s.resume.prepare(p):[];
    const names=new Set(restart.map(x=>x.name));
    p.files=[...await stageInputs(s,p,resources,allowed,names),...restart];
    check(s);return p;
  }
  async function route(name,args,fallback){
    const [first,second]=args;
    if(name==='remote')return action(...args);
    if(['launch','preflight'].includes(name)){
      if(!first.remoteId){
        if(current||first.resumeToken?.remote)throw Error('计算位置已改变，请重新核对计算设置。');
        return fallback(...args);
      }
      const s=use();
      if(name==='preflight'){
        try{return await s.jobs.check(await prepare(s,first));}catch(e){return {errors:[e.message],warnings:[],details:[]};}
      }
      const j=await s.jobs.launch(await prepare(s,first));
      j.hostKey=s.hostKey;j.status={state:'pending'};store.records.unshift(j);
      persist();check(s);
      try{return await attach(s,j);}catch(e){return {...localJob(s,j),live:null,attachError:e.message};}
    }
    if(name==='history'&&current)return history(use(),args[0]);
    if(name==='discover'&&current)return discover(use());
    if(name==='attachLog'&&String(second).startsWith('ssh:')){
      const s=use(),j=s.scanned.get(first);
      if(!j||j.scanKey!==second)throw Error('检测结果已更新，请重新检测。');
      return attach(s,j);
    }
    if(['openPath','watch','progress','recent','stop','watchTrajectory'].includes(name)){
      const file=name==='openPath'?first?.file:first;
      if(file&&contains(cache,file)){
        const s=use(),{files}=s,abs=files.remote(file);
        if(!abs)throw Error('请连接文件所属的服务器。');
        if(name==='openPath'){
          if(!allowed.has(file))throw Error('请重新选择服务器文件。');
          if(first.kind==='log'){
            const meta=await files.block(abs,0,0);
            if(meta.missing)throw Error('服务器日志不存在。');
            return {...files.record(abs,'log'),size:meta.size};
          }
          await files.sync(abs,{limit:first.kind==='input'?12*MiB:/\.(?:ext)?xyz$/i.test(abs)?undefined:90*MiB});
          const out=await fallback(...args);return {...out,...files.record(abs,first.kind)};
        }
        if(name==='watch'){
          if(!allowed.has(file))throw Error('请先选择要观察的日志。');
          return files.watch(file,second);
        }
        if(name==='watchTrajectory')return follow(s,file,second);
        const j=lookup(s,file);
        if(name==='progress')return status(s,j);
        if(name==='stop'){
          if(!j.managed)throw Error('外部计算仅供监控。');
          const result=await s.jobs.stop(j);j.stopRequested=true;j.status=result;persist();return result;
        }
        if(name==='recent'){
          if(second==='input'){
            if(!j.input)throw Error('任务未关联输入。');
            return route('openPath',[files.record(j.input,'input')],async rec=>({...rec,text:await f.readFile(rec.file,'utf8')}));
          }
          return attach(s,j);
        }
      }
    }
    return fallback(...args);
  }
  function scope(id){
     if(!id){if(current)throw Error('计算位置已切换。');return 'local';}
     const s=use();if(id!==s.profile.id)throw Error('请连接原服务器。');return JSON.stringify([id,s.hostKey]);
   }
   async function reconcile(job){
     const s=use();if(job.profileId!==s.profile.id)throw Error('服务器标识不匹配。');
     let known=saved(s).find(j=>j.requestId===job.requestId&&j.id===job.id);
     if(!known){
       known=await s.jobs.receipt(job);check(s);
       known.hostKey=s.hostKey;store.records.unshift(known);persist();
     }
     return {...localJob(s,known),native:known};
   }
   return {monitor:{profiles,session,connect:monitorConnect,jobs:monitorJobs,retain,
     listen(fn){onDetected=fn;},async discover(id){
       const s=keep(session(id));
       try{return await discover(s,true);}finally{idle(s);}
     }},action,route,close,scope,reconcile,terminal:dir=>{const s=use();return s.shell.terminal(s.files.resolve(dir));}};
}
module.exports={createRemote,stageInputs};
