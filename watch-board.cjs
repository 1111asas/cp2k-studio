'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {createHub,localBlock}=require('./watch-hub.cjs');
const kinds=['summary','curve','log','structure','status'];
const isXYZ=f=>/\.(ext)?xyz$/i.test(f||'');
const isLog=f=>/\.(out|ener|log|txt|err|output|stdout)(\.\d+)?$/i.test(f||'');
const short=(s,n=100)=>String(s||'').slice(0,n);
function register({app,root,ipcMain,BrowserWindow,main,background,protect,allowed,remote,jobs,choose,scanLocal}){
  const file=path.join(app.getPath('userData'),'monitor-board.json');
  const pool=remote.monitor,known=new Map(),windows=new Map();
  let persisted,items=[],focused='',visible=false,layout='quad',loading,writeQueue=Promise.resolve(),closed=false;
  const valid=w=>w&&!w.isDestroyed()&&!w.webContents.isDestroyed();
  const send=(w,data)=>{if(valid(w))w.webContents.send('board-update',data);};
  let delivered=new WeakMap();
  function deliver(w,key,data,views){
    if(!valid(w))return;
    let sent=delivered.get(w);
    if(!sent)delivered.set(w,sent=new Map());
    const signature=JSON.stringify([data.revision,views.map(c=>[c.kind,c.metric])]);
    if(sent.get(key)===signature)return;
    send(w,forScreen(key,data,views));sent.set(key,signature);
  }
  function add(s){
    if(!s.log&&!s.xyz&&!s.sample)return;
    const key=createHash('sha256').update(JSON.stringify([s.remoteId||'',s.identity||'',s.log||s.xyz||'sample'])).digest('hex').slice(0,32);
    const prior=known.get(key);
    const obj={...prior,...s,key};
    if(prior?.xyz&&!s.xyz)obj.xyz=prior.xyz;
    if(!prior||JSON.stringify(obj)!==JSON.stringify(prior))known.set(key,obj);
    return key;
  }
  function describe(k){
    const s=known.get(k);
    if(!s)return;
    return {key:k,remoteId:s.remoteId||'',location:s.location||'本机',title:s.title||path.basename(s.log||s.xyz||'示例'),
      name:s.log||s.xyz||'随附示例',hasXYZ:!!s.xyz||!!s.sample,hasLog:!!s.log||!!s.sample,sample:s.sample};
  }
  function saved(){
    return {version:1,layout,items,sources:[...new Set(items.map(c=>c.key))].map(k=>known.get(k)).filter(Boolean)};
  }
  async function load(){
    if(!loading)loading=(async()=>{
      let disk;
      try{disk=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')console.warn('无法载入监控布局',e.message);}
      if(disk?.version===1&&Array.isArray(disk.sources)){
        for(const s of disk.sources)if(s&&(s.sample||typeof s.log==='string'||typeof s.xyz==='string'))add(s);
        items=normalize(disk.items);layout=disk.layout||layout;
      }
      const key=add({sample:true,title:'内置示例',location:'示例'});
      if(!disk)items=normalize(['summary','curve','structure','log'].map((kind,i)=>({
        id:'demo-'+kind,key,kind,metric:'auto',title:['计算概览','指标变化','三维结构','输出日志'][i],
        tint:['#64c7bb','#86a7ff','#ac97ed','#e9b16a'][i]
      })));
      persisted=JSON.stringify(saved());
      retain();
    })();
    return loading;
  }
  function save(){
    const text=JSON.stringify(saved());if(text===persisted)return writeQueue;
    persisted=text;
    writeQueue=writeQueue.catch(()=>{}).then(async()=>{
      const tmp=file+'.'+process.pid+'.new';await fs.writeFile(tmp,text,{mode:0o600});await fs.rename(tmp,file);
    }).catch(e=>{if(persisted===text)persisted=null;throw e;});
    return writeQueue;
  }
  function normalize(rows){
    const ids=new Set();
    return (Array.isArray(rows)?rows:[]).filter(c=>{
      if(!c||typeof c.id!=='string'||!known.has(c.key)||!kinds.includes(c.kind)||!/^[\w-]{1,60}$/.test(c.id)||ids.has(c.id))return false;
      ids.add(c.id);return true;
    }).map(c=>({id:c.id,key:c.key,kind:c.kind,title:short(c.title,64),metric:short(c.metric,64),
      hidden:!!c.hidden,w:Math.max(3,Math.min(12,Math.round(+c.w||6))),h:Math.max(3,Math.min(24,Math.round(+c.h||6))),
      seconds:+c.seconds||5,tint:/^#[a-f\d]{6}$/i.test(c.tint)?c.tint:'',alpha:Math.max(0,Math.min(100,Number.isFinite(c.alpha)?c.alpha:30))}));
  }
  const bind=(s,v)=>add({...v,remoteId:s.profile.id,location:s.profile.name,identity:s.hostKey});
  let localPending;
  function scan(){
    if(!localPending)localPending=Promise.resolve().then(scanLocal).then(result=>{
      detected.remember(result);return result;
    }).finally(()=>{localPending=null;});
    return localPending;
  }
  const detected=require('./watch-detected.cjs').catalog({pool,add,bind,describe,local:scan,history:jobs});
  pool.listen?.(detected.remember);
  function retain(){pool.retain(new Set(items.map(c=>known.get(c.key)?.remoteId).filter(Boolean)));}
  function registry(){
    const keys=new Set(items.map(c=>c.key));
    return new Map([...keys].map(k=>[k,known.get(k)]));
  }
  function forScreen(k,d,views){
    const metrics=new Set(views.map(c=>c.metric)),need=views.some(c=>c.kind==='summary'||c.kind==='curve');
    const {series={},...rest}=d.snap||{},used={};
    if(need){
      for(const key of metrics)if(series[key]?.length)used[key]=series[key];
      if(metrics.has('auto')||metrics.has('')){
        const key=['energy','temperature','optEnergy','scfEnergy','residual'].find(k=>series[k]?.length)||Object.keys(series).find(k=>series[k]?.length);
        if(key)used[key]=series[key];
      }
    }
    return {type:'feed',key:k,value:{snap:{...rest,series:used},available:Object.keys(series).filter(k=>series[k]?.length),
      xyz:views.some(c=>c.kind==='structure')?d.xyz:undefined,log:views.some(c=>c.kind==='log')?d.log:undefined,
      error:d.error,updated:d.updated,frameNote:d.frameNote,recent:d.recent,catchingUp:d.catchingUp}};
  }
  const shown=c=>visible&&!c.hidden&&!windows.has(c.id)&&(!focused||focused===c.id);
  const hub=createHub({
    async block(s,f,offset,n,id){
      if(!s.remoteId)return localBlock(f,offset,n,id);
      const conn=pool.session(s.remoteId);
      if(s.identity!==conn.hostKey)throw Error('服务器身份已改变，请重新选择任务。');
      return conn.files.block(f,offset,n,id);
    },
    async sample(){
      const snap=JSON.parse(await fs.readFile(path.join(root,'domain/sample.json'),'utf8'));
      const xyz=await fs.readFile(path.join(root,'viewer/sample.xyz'),'utf8');
      for(const [k,a] of Object.entries(snap.series))if(!a?.length)delete snap.series[k];
      return {snap,log:snap.log||'示例仅含轨迹与曲线',xyz:require('./watch-feed.cjs').lastFrame(xyz)};
    },
    send(key,data){
      detected.update(key,data.snap);
      const selected=items.filter(c=>c.key===key),primary=selected.filter(shown);
      if(primary.length)deliver(main(),key,data,primary);
      for(const c of selected){
        const p=windows.get(c.id);
        if(p?.visible&&!p.occluded)deliver(p.w,key,data,[c]);
      }
    }
  });
  function sync(){
    if(closed)return;
    hub.sync(registry(),items.filter(c=>shown(c)||windows.get(c.id)?.visible).map(c=>({key:c.key,id:c.id,metric:c.metric,kind:c.kind,seconds:c.seconds,pop:windows.has(c.id)})));
  }
  const state=()=>({items,layout,detached:[...windows.keys()],sources:[...registry().keys()].map(describe),profiles:pool.profiles()});
  const announce=()=>send(main(),{type:'layout',value:state()});
  function fromJob(j,s){
    if(!j.file)return;
    const log=s?j.remotePath:j.file;
    let xyz;
    if(j.live?.file&&isXYZ(j.live.file))xyz=s?path.posix.resolve(j.remoteDir,j.live.file):path.resolve(j.dir,j.live.file);
    const v={title:j.project||j.name,log,xyz,runType:j.runType,startStep:j.startStep,totalSteps:j.totalSteps};
    return s?bind(s,v):add(v);
  }
  function scanned(result,s){
    const keys=[];
    for(const j of result?.jobs||[]){
      const abs=f=>f&&(s?s.files.remote(f):f);
      const log=abs(j.log||j.energy),xyz=isXYZ(j.trajectory)?abs(j.trajectory):undefined;
      if(!log&&!xyz)continue;
      const v={log,xyz,title:j.project||j.title,runType:j.runType,totalSteps:j.totalSteps,startStep:j.startStep};
      keys.push(s?bind(s,v):add(v));
      for(const r of j.files||[])if(/\.ener$/i.test(r.file)&&r.file!==j.log){
        const energy={...v,log:abs(r.file),title:r.name};
        keys.push(s?bind(s,energy):add(energy));
      }
    }
    return [...new Set(keys)].map(describe);
  }
  function authorized({file,xyz,remoteId,title,runType,startStep,totalSteps}){
    const s=remoteId?pool.session(remoteId):null;
    function resolve(f){
      if(!f)return;
      if(!allowed.has(f))throw Error('请先在工作台选择该文件。');
      if(!s){if(!path.isAbsolute(f))throw Error('请选择本机文件。');return f;}
      const name=s.files.remote(f);if(!name)throw Error('文件与所选服务器不匹配。');return name;
    }
    if(!file&&!isXYZ(xyz))throw Error('请先打开日志或轨迹。');
    const v={log:resolve(file),xyz:isXYZ(xyz)?resolve(xyz):undefined,title:short(title),runType:short(runType),startStep,totalSteps};
    return describe(s?bind(s,v):add(v));
  }
  async function popup(c,metrics){
    const old=windows.get(c.id);
    if(old){old.w.restore();old.w.focus();return;}
    const w=new BrowserWindow({width:c.kind==='status'?418:720,height:c.kind==='status'?285:465,minWidth:300,minHeight:192,
      autoHideMenuBar:true,show:false,backgroundColor:background(),title:(c.title||describe(c.key).title)+' · 监控台',icon:path.join(root,'assets/mark.ico'),
      webPreferences:{preload:path.join(root,'watch-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}});
    const p={w,id:c.id,visible:false,metrics};windows.set(c.id,p);protect(w);sync();
    w.on('page-title-updated',e=>e.preventDefault());
    for(const name of ['minimize','hide'])w.on(name,()=>{p.visible=false;sync();});
    for(const name of ['show','restore'])w.on(name,()=>{p.visible=true;sync();hub.refresh(c.key);});
    w.once('closed',()=>{windows.delete(c.id);if(!closed){sync();announce();hub.refresh(c.key);}});
    try{await w.loadFile(path.join(root,'app/watch-window.html'));if(valid(w)){w.show();p.visible=true;sync();announce();hub.refresh(c.key);}}
    catch(e){if(valid(w))w.destroy();throw e;}
  }

  const metadata=p=>{
    const item=items.find(c=>c.id===p.id);
    return item&&{item,source:describe(item.key),metrics:p.metrics,pinned:p.w.isAlwaysOnTop()};
  };
  async function commit(){
    delivered=new WeakMap();
    const batch=save();retain();sync();
    for(const p of windows.values()){
      const info=metadata(p);
      if(!info){if(valid(p.w))p.w.destroy();continue;}
      send(p.w,{type:'card',value:info});
    }
    announce();await batch;return state();
  }
  function refreshProfile(id){
    for(const s of registry().values())if(s.remoteId===id)hub.refresh(s.key);
  }
  ipcMain.handle('board',async(e,op,data={})=>{
    if(closed)return;
    if(e.senderFrame!==e.sender.mainFrame)throw Error('不支持的窗口');
    const m=main(),p=[...windows.values()].find(v=>v.w.webContents===e.sender);
    if(!p&&(!valid(m)||e.sender!==m.webContents))throw Error('不支持的窗口');
    await load();
    const c=items.find(c=>c.id===(p?.id||data.id));
    if(p){
      if(!c)throw Error('监控视图已关闭');
      if(op==='popupInit')return metadata(p);
      if(op==='screen'){
        p.occluded=!data.value;
        if(!p.occluded)return hub.check([c.key]);
        return;
      }
      if(op==='pin'){p.w.setAlwaysOnTop(!!data.value);return p.w.isAlwaysOnTop();}
      if(op==='dock'){
        send(m,{type:'dock',id:p.id});
        setImmediate(()=>{if(valid(p.w))p.w.close();if(valid(m)){m.show();m.focus();}});return true;
      }
      if(op==='patch'){
        if(Object.hasOwn(data,'kind')){
          const src=describe(c.key);
          if(!kinds.includes(data.kind))throw Error('未知的监控视图类型。');
          if(data.kind==='structure'?!src.hasXYZ:!src.hasLog)throw Error(data.kind==='structure'?'来源没有轨迹。':'来源没有日志。');
        }
        for(const k of ['kind','metric','tint','alpha'])if(Object.hasOwn(data,k))c[k]=data[k];
        items=normalize(items);await commit();return true;
      }
      if(op==='refresh'){hub.refresh(c.key);return true;}
      throw Error('该操作需要在主窗口完成。');
    }
    if(op==='init')return state();
    if(op==='detected')return detected.list();
    if(op==='detect')return detected.scan(data.id||'');
    if(op==='visible'){
      visible=!!data.value;focused=visible&&items.some(c=>c.id===data.focused)?data.focused:'';
      sync();
      if(visible&&data.check)return hub.check(items.filter(shown).map(c=>c.key));
      return;
    }
    if(op==='commit'){
      items=normalize(data.items);layout=['single','dual','quad','six','custom'].includes(data.layout)?data.layout:'quad';
      if(focused&&!items.some(x=>x.id===focused&&!x.hidden))focused='';
      return commit();
    }
    if(op==='choices'){
      const list=new Set([...registry().keys()]);
      const records=new Map();
      function record(j,s){
        const key=fromJob(j,s);if(!key)return;
        list.add(key);records.set(key,{...describe(key),status:j.status?.state});
      }
      for(const j of jobs())if(j.file)record(j);
      for(const s of known.values())if(s.sample)list.add(s.key);
      for(const p of pool.profiles())if(p.connected)for(const j of pool.jobs(p.id))if(j.remotePath)record(j,pool.session(p.id));
      return {sources:[...list].map(describe).filter(Boolean),profiles:pool.profiles(),records:[...records.values()]};
    }
    if(op==='current')return authorized(data);
    if(op==='file'){
      const xyz=data.kind==='structure',selected=await choose(xyz?'trajectory':'log');
      if(!selected)return;
      if(xyz&&!isXYZ(selected))throw Error('请选择 XYZ 或 EXTXYZ 文件。');
      return describe(add({[xyz?'xyz':'log']:selected,title:path.basename(selected)}));
    }
    if(op==='folder'){
      const dir=await choose('folder',true);
      if(!dir)return;
      return scanned(await require('./folder.cjs').scanFolder(dir));
    }
    if(op==='connect'){
      await pool.connect(data.id,data.password);refreshProfile(data.id);
      return pool.profiles();
    }
    if(op==='list'||op==='scan'||op==='select'){
      const s=pool.session(data.id),folder=data.path||s.root;
      if(op==='list')return s.files.list(folder);
      if(op==='scan')return scanned(await s.files.scan(folder),s);
      const file=s.files.resolve(data.path);
      if(!isLog(file)&&!isXYZ(file))throw Error('请选择输出日志、能量或 XYZ 文件。');
      return describe(bind(s,{[isXYZ(file)?'xyz':'log']:file,title:path.posix.basename(file)}));
    }
    if(!c)throw Error('请重新选择监控视图。');
    if(op==='refresh'){hub.refresh(c.key);return;}
    if(op==='popup'){await popup(c,data.metrics);return state();}
    if(op==='dock'){const child=windows.get(c.id);if(child&&valid(child.w))child.w.close();return;}
    throw Error('未知的监控操作。');
  });
  function close(){
    if(closed)return;
    closed=true;hub.close();for(const p of windows.values())if(valid(p.w))p.w.destroy();
  }
  app.once('before-quit',close);
  return {close,scanLocal:scan,enriched:detected.enriched};
}
module.exports={register};
