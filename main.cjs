'use strict';
const {app,BrowserWindow,dialog,ipcMain,safeStorage,shell}=require('electron');
const {spawn}=require('node:child_process');
const fs=require('node:fs'), f=fs.promises, path=require('node:path'), os=require('node:os');
const Engine=require('./engine.cjs'), AI=require('./ai.cjs');
const {registerDocuments}=require('./documents.cjs');
const Preflight=require('./preflight.cjs');
const Live=require('./live-trajectory.cjs');
const Perf=require('./performance.cjs');
const graphics=require('./graphics.cjs').compositing(app);
const panels=new Map();
const owner=()=>BrowserWindow.getFocusedWindow()||win;
const root=__dirname;
const {version,versionSuffix=''}=require('./package.json');
const displayVersion=version+versionSuffix;
const resources=app.isPackaged?process.resourcesPath:path.join(root,'.build','win','resources');
const defaults={engine:'bundle',distro:'',executable:'',dataDir:'',mpi:1,omp:1,mpiExe:'',env:'',vmd:'',ovito:'',vmdCompatibility:true,
  ai:{protocol:'local',model:'',url:''}};
let prefs,win,configFile,codexSeen=false;
const suite=process.env.CP2K_STUDIO_QA==='local' && !app.isPackaged;
if (suite) app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'cp2k-studio-qa-')));
function writePrefs(){
  const tmp=configFile+'.'+process.pid+'.new';
  fs.writeFileSync(tmp,JSON.stringify(prefs,null,2)); fs.renameSync(tmp,configFile);
}
const validColor=c=>typeof c==='string'&&/^#[a-f\d]{6}$/i.test(c);
let chromeColors={bar:'#171722',dock:'#1d1d2a',light:'#0d0d14'};
const nativeReady=Promise.withResolvers();
function titleOverlay(color){
  const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  return {color,symbolColor:.299*r+.587*g+.114*b>140?'#1c2430':'#e1e1e9',height:49};
}
function publicPrefs(){
  const {secret,aiProfiles,...settings}=prefs;
  return {...settings,...AI.publicProfiles(prefs),codexAvailable:codexSeen,documents:app.getPath('documents'),cpus:os.availableParallelism(),version:displayVersion};
}
function updatePreferences(patch){
  const copy={...prefs};
  for(const k of Object.keys(defaults)) if(k!=='ai' && Object.hasOwn(patch,k)) copy[k]=patch[k];
  AI.updateProfiles(copy,patch,safeStorage);
  prefs=copy;writePrefs();return publicPrefs();
}
function localJobs(){
  const jobs=new Map((prefs.jobs||[]).map(j=>[j.file,j]));
  for(const j of journal.accepted('local'))if(!jobs.has(j.file))jobs.set(j.file,j);
  return [...jobs.values()].sort((a,b)=>b.date-a.date).slice(0,256);
}
function saveJob(entry) {
  prefs.jobs=[entry,...localJobs().filter(x=>x.file!==entry.file)].slice(0,256);writePrefs();
}
function saveRecent(file){
  prefs.recent=[file,...(prefs.recent||[]).filter(it=>it!==file)].slice(0,12);writePrefs();
}
const fileKinds={
  library:['CP2K 基组或赝势库',['*']],
  input:['CP2K 输入',['inp','restart','in','inc']],log:['计算日志',['log','out','ener','txt','err']],
  trajectory:['分子轨迹',['xyz','extxyz']],ai:['AI 配置',['json']],exe:['应用程序',['exe']],
  visual:['结构或轨迹',['xyz','extxyz','dcd','pdb','cube','cif','lammpstrj','vasp','xsf','gro','mol2','xtc','trr']]
};
async function choose(kind,folder=false){
  const def=fileKinds[kind]||fileKinds.input;
  const r=await dialog.showOpenDialog(owner(),{properties:folder?['openDirectory','createDirectory']:['openFile'],
    filters:folder?[]:[{name:def[0],extensions:def[1]},{name:'所有文件',extensions:['*']}]});
  return r.canceled?null:r.filePaths[0];
}
async function saveFile(name,data){
  const r=await dialog.showSaveDialog(owner(),{defaultPath:name});
  if(r.canceled)return null;
  await f.writeFile(r.filePath,data);return r.filePath;
}
const allowed=new Set();
async function openFile(kind,file){
  const st=await f.stat(file);
  if(!st.isFile()) throw new Error('请选择文件。');
  const result={file,dir:path.dirname(file),name:path.basename(file),size:st.size};
  if(kind==='log') {allowed.add(file);return result;}
  if(st.size> (kind==='trajectory'?180:12)*1024**2) throw new Error('文件超过内置预览上限，请使用 VMD 或 OVITO 打开完整轨迹。');
  return {...result,text:await f.readFile(file,'utf8')};
}
async function readBlock(file,position) {
  if (!allowed.has(file)) throw new Error('请先选择要观察的日志。');
  let fd;
  try{
    fd=await f.open(file,'r'); const {size,dev,ino,birthtimeMs}=await fd.stat();
    // WSL's UNC bridge can report the modification time as birthtime after append.
    const id=/^\\\\(?:wsl\.localhost|wsl\$)\\/i.test(file)?dev+'-'+ino:ino+'-'+birthtimeMs;
    const offset=position.offset<=size&&position.id===id?position.offset:0;
    const buf=Buffer.alloc(Math.max(0,Math.min(size-offset,1024*1024)));
    const {bytesRead}=buf.length?await fd.read(buf,0,buf.length,offset):{bytesRead:0};
    return {offset:offset+bytesRead,size,id,reset:offset===0&&position.offset>0,chunk:position.bytes?buf.subarray(0,bytesRead):buf.subarray(0,bytesRead).toString('utf8')};
  }catch(e){if(e.code==='ENOENT')return {missing:true};throw e;}finally{await fd?.close();}
}
async function status(job) {
  if (!job?.state) return null;
  try {
    const result=JSON.parse(await f.readFile(job.state,'utf8'));
    if(job.requestId&&(result.requestId!==job.requestId||result.started!==job.started))return {state:'unknown',details:'启动记录与任务身份不符。'};
     if(result.state==='failed'){
      let fd;
      try {fd=await f.open(job.stderr,'r');const {size}=await fd.stat();const buf=Buffer.alloc(Math.min(size,2400));
        await fd.read(buf,0,buf.length,size-buf.length);result.details=buf.toString('utf8');}catch{}finally{await fd?.close();}
    }
    return result;
  } catch {return {state:'pending'};}
}
function jobSettings(payload){
  return {...prefs,mpi:payload.mpi??prefs.mpi,omp:payload.omp??prefs.omp};
}
async function availableOutput(payload){
  if(!payload.guided)return;
  const entries=await f.readdir(payload.dir).catch(e=>{if(e.code!=='ENOENT')throw e;return [];});
  if(entries.length)throw Error('此目录内已有文件。请为新计算选择空目录，或保留自动生成的新路径。');
}
async function checkLaunch(payload){
  const {dir,text,env}=payload;
  if(!dir||!path.isAbsolute(dir))throw Error('请填写工作目录的绝对路径。');
  try{
    await availableOutput(payload);
  }catch(e){return {errors:[e.message],warnings:[],details:[],resources:null};}
  const report=await Preflight.check(jobSettings(payload),resources,dir,text,env);
  if(['MD','GEO_OPT','CELL_OPT','GEOMETRY_OPTIMIZATION'].includes(payload.runType) && !report.errors.length){
    const {warning}=await Live.prepare(dir,text,payload.project);
    if(warning)report.warnings.push(warning);
  }
  return report;
}
async function launch(payload) {
  if(payload.hosted)throw Error('服务器托管需要 Slurm。');
  const {dir,text,project,env,startStep,totalSteps,runType}=payload;
  if(!dir || !path.isAbsolute(dir) || !text?.trim()) throw new Error('请选择工作目录并准备输入。');
  const id='studio-'+Date.now(),names={input:id+'.inp',output:id+'.out'};
  const config=jobSettings(payload);
  await availableOutput(payload);
  const other=localJobs().find(j=>path.resolve(j.dir)===path.resolve(dir)&&j.project===project);
  if(other&&['running','pending'].includes((await status(other)).state))throw Error('该目录中已有同名任务，请为本次计算另选工作目录。');
  const x=Engine.spec(config,resources,dir,env,names);
  await f.mkdir(dir,{recursive:true});
  await Engine.check(config,resources,dir);
  await availableOutput(payload);
  const state=id+'.status.json',stderr=id+'.launcher.log';
  const manifest=path.join(dir,id+'.launch.json');
  const started=Date.now();
  const plan={requestId:payload.requestId,started,command:x.command,argv:x.argv,env:x.linux?{}:x.vars,stderr,state};
  await f.writeFile(path.join(dir,names.input),text,{flag:'wx'});
  await f.writeFile(manifest,JSON.stringify(plan,null,2),{flag:'wx'});
  const {live}=['MD','GEO_OPT','CELL_OPT','GEOMETRY_OPTIMIZATION'].includes(runType)?await Live.prepare(dir,text,project):{};
  const job={file:path.join(dir,names.output),dir,state:path.join(dir,state),stderr:path.join(dir,stderr),
    input:path.join(dir,names.input),project,startStep,totalSteps,runType,date:Date.now(),name:names.output};
  job.mpi=x.mpi;job.omp=Number(x.vars.OMP_NUM_THREADS)||x.omp;
  if(live)job.live=live;
  Object.assign(job,{requestId:payload.requestId,started});payload.beforeIssue?.(job);
  const proc=spawn(process.execPath,[path.join(root,'worker.cjs'),manifest,dir],{
    detached:true,stdio:'ignore',windowsHide:true,cwd:dir,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}});
  await new Promise((ok,fail)=>{proc.once('spawn',ok);proc.once('error',fail);});
  proc.unref();
  saveJob(job);allowed.add(job.file);allowed.add(job.input);return job;
}
let remote,journal,board;
function handler(name,fn) {
  ipcMain.handle(name,async (event,...args)=>{
    if(!trusted(event))throw new Error('不支持的窗口');
    if(name==='launch'){
       const p=args[0],scope=remote.scope(p.remoteId);
       return journal.submit(scope,p,data=>remote.route(name,[data],fn));
     }
     if(name==='preflight'){
       const [report,advice]=await Promise.all([remote.route(name,args,fn),require('./checks22.cjs').review(args[0].text)]);
       report.issues=advice.issues;report.details=[...(report.details||[]),...advice.details];
       return report;
     }
     const result=await remote.route(name,args,fn);
     return name==='recent'&&args[1]!=='input'?journal.snapshot(result):result;
  });
}
function trusted(e){return (e.sender===win?.webContents||panels.has(e.sender.id))&&e.senderFrame===e.sender.mainFrame;}
function protect(w){
  w.setMenu(null);
  graphics.attach(w.webContents);
  const timing=Perf.attach(w,dialog);
  const reportWindowVisibility=(hidden,event)=>{
    if(!w.isDestroyed()&&!w.webContents.isDestroyed()){
      timing(hidden,event);
      w.webContents.send('workspace-message',{type:'window-visibility',hidden:!!hidden});
    }
  };
  for(const event of ['minimize','hide'])w.on(event,()=>reportWindowVisibility(true,event));
  for(const event of ['restore','show'])w.on(event,()=>reportWindowVisibility(false,event));
  w.webContents.on('will-navigate',e=>e.preventDefault());
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  w.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
  if(suite)w.webContents.on('console-message',e=>{if(e.level==='error')console.error(e.message);});
}
function wirePanels(){
  ipcMain.handle('getWindow',e=>{
    if(!trusted(e))throw Error('不支持的窗口');
    const panel=panels.get(e.sender.id);
    if(!panel)return null;
    const state=panel.initial;panel.initial=null;return state;
  });
  ipcMain.handle('dock',e=>{
    if(!trusted(e))return;
    const panel=panels.get(e.sender.id);if(!panel)return;
    win.webContents.send('workspace-message',{type:'dock',route:panel.route});
    setImmediate(()=>{panel.window.close();win.show();win.focus();});
  });
  ipcMain.on('workspace-message',(e,data)=>{
    if(data?.type==='studio-agent'||data?.type==='window-visibility')return;
    if(!trusted(e))return;
    if(e.sender!==win.webContents){win.webContents.send('workspace-message',data);return;}
    for(const p of panels.values()){
      if(data.forRoute && data.forRoute!==p.route)continue;
      if(!p.window.isDestroyed())p.window.webContents.send('workspace-message',data);
    }
  });
  handler('popup',async state=>{
    const route=state.route,small=route==='ai';
    if(!['input','structure','output','log','ai','overview','inspection'].includes(route))throw Error('未知窗口');
    const w=new BrowserWindow({width:small?460:route==='overview'?1190:940,height:small?740:760,
      minWidth:small?355:route==='input'?740:555,minHeight:490,show:false,backgroundColor:chromeColors.dock,
      title:state.title+' · CP2K Studio',icon:path.join(root,'assets','mark.ico'),
      webPreferences:{preload:path.join(root,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:!suite}});
    const id=w.webContents.id;
    panels.set(id,{window:w,route,initial:state});protect(w);
    w.once('closed',()=>{panels.delete(id);if(!win.isDestroyed())win.webContents.send('workspace-message',{type:'closed',route,id});});
    w.on('page-title-updated',e=>e.preventDefault());
    await w.loadFile(path.join(root,'app',route==='inspection'?'inspection221.html':'index.html'));
    if(!suite)w.show();return id;
  });
}
function register() {
  const indexes=new Map();
   handler('cleanWorkflow',data=>require('./projects22.cjs').cleanDefinition(data));
   journal=require('./launch22.cjs').createJournal(app.getPath('userData'));
   app.once('will-quit',journal.close);
   require('./projects22.cjs').register({handler,allowed,saveRecent,dialog,owner,resources,getPrefs:()=>prefs,remote:()=>remote});
   handler('recoverJob',async ({remoteId,requestId})=>{
     const scope=remote.scope(remoteId);
     if(!requestId)return journal.list(scope);
     return journal.reconcile(scope,requestId,async job=>{
       if(remoteId)return remote.reconcile(job);
       const state=await status(job);
       if(state?.requestId!==job.requestId||state.started!==job.started)throw Error('尚未找到与本次启动时间、请求号匹配的状态文件。');
       saveJob(job);allowed.add(job.file);allowed.add(job.input);return job;
     });
   });
  remote=require('./remote.cjs').createRemote({journal,userDir:app.getPath('userData'),resources,allowed,indexes,dialog,owner});
  handler('remote',remote.action);
  board=require('./watch-board.cjs').register({
    app,root,ipcMain,BrowserWindow,main:()=>win,background:()=>chromeColors.dock,protect,allowed,remote,jobs:localJobs,choose,
    scanLocal:()=>require("./discovery.cjs").discover(prefs)
  });
   require('./analysis22.cjs').register({handler,dialog,owner,allowed});
   ipcMain.handle('modelCompute',(event,payload)=>{
     if(!trusted(event))throw Error('不支持的窗口');
     return require('./model22.cjs').invoke(event.sender,payload);
   });
  app.once('before-quit',remote.close);
  wirePanels();
  require('./updates.cjs').registerUpdates({handler,dialog,owner,shell,net:require('electron').net,prefs:()=>prefs,save:writePrefs});
      const automation=require('./agents.cjs').registerAgents({app,handler,getWindow:()=>win,dialog,terminal:(...args)=>termAPI(...args)});
  const termAPI=require('./terminal.cjs').registerTerminal({handler,remote,graphics,background:()=>chromeColors.light,getPrefs:()=>prefs,getWindow:()=>win,root,resources,suite,packaged:app.isPackaged});
  require('./viewers.cjs').registerViewers({handler,getPrefs:()=>prefs,resources,root,bundled:app.isPackaged,choose,types:fileKinds.visual[1],getWindow:()=>win});
  registerDocuments({handler,dialog,owner,allowed,openFile,saveRecent,prefs:()=>prefs,indexes});
  require('./structure-folder.cjs').registerStructureFolder({handler,dialog,owner,allowed});
  require('./detected-files.cjs').registerDetected({handler,allowed,indexes,openFile,getPrefs:()=>prefs,scan:board.scanLocal,enriched:board.enriched});
  require('./history-store.cjs').registerChatHistory({app,handler});
  handler('releaseNotes',()=>f.readFile(path.join(root,'CHANGELOG.md'),'utf8'));
  handler('resourcesInfo',(config,text)=>Preflight.resources(config||prefs,resources,app.getPath('temp'),text));
  handler('preflight',checkLaunch);
  handler('chooseDirectory',async()=>{
    const r=await dialog.showOpenDialog(owner(),{title:'选择助手工作目录',properties:['openDirectory']});
    return r.canceled?null:r.filePaths[0];
  });
  handler('newWorkspace',()=>{
    const child=spawn(process.execPath,app.isPackaged?[]:[root],{detached:true,stdio:'ignore'});
    child.unref();
  });
  handler('init',publicPrefs);
  handler('codexAvailable',async()=>codexSeen=!!await require('./codex-agent.cjs').findCodexAsync());
  ipcMain.handle('themeBar',(e,bar,dock,light)=>{
    if(!trusted(e)||e.sender!==win.webContents||![bar,dock,light].every(validColor))return;
    nativeReady.resolve();
    if(bar===chromeColors.bar&&dock===chromeColors.dock&&light===chromeColors.light)return;
    chromeColors={bar,dock,light};
    win.setBackgroundColor(dock);
    if(process.platform==='win32')win.setTitleBarOverlay(titleOverlay(bar));
    prefs.chromeColors=chromeColors;writePrefs();
  });
  handler('config',updatePreferences);
  handler('benchmarkInput',async()=>{
    const base=app.isPackaged?path.dirname(resources):root;
    const name='H2O-32.inp';
    return {name,text:await f.readFile(path.join(base,'examples','H2O-32',name),'utf8')};
  });
  handler('loadSample',async()=>({
    sample:JSON.parse(await f.readFile(path.join(root,'domain','sample.json'),'utf8')),
    xyz:await f.readFile(path.join(root,'viewer','sample.xyz'),'utf8')
  }));
  handler('open',async kind=>{const file=await choose(kind);return file?openFile(kind,file):null;});
  handler('pick',async kind=>choose(kind,kind==='folder'));
  handler('save',saveFile);
  handler('snapshot',async png=>saveFile('structure.png',Buffer.from(png.split(',')[1],'base64')));
  handler('watch',readBlock);
  handler('progress',async file=>status(localJobs().find(j=>j.file===file)));
  handler('history',async(limit)=>{
    const all=localJobs(),n=Number.isFinite(limit)?Math.max(1,Math.min(256,Math.floor(limit))):all.length;
    return Promise.all(all.slice(0,n).map(async j=>{
      const state=await status(j);return {...j,pid:state.pid,status:state};
    }));
  });
  handler('stop',async file=>{
    const job=localJobs().find(j=>j.file===file);
    if(!job||(await status(job)).state!=='running')throw Error('当前任务已退出或正在准备。');
    if(!/^[\p{L}\p{N}_. -]+$/u.test(job.project))throw Error('项目名含路径或变量，请按实际 CP2K 项目名检查停止文件。');
    const token=path.join(job.dir,job.project+(job.runType==='MD'?'.EXIT_MD':'.EXIT'));
    await f.writeFile(token,'',{flag:'wx'});job.stopRequested=true;saveJob(job);
    return path.basename(token);
  });
  handler('readLibrary',async (key,requested)=>{
    if(!['basis','potential'].includes(key))return;
    const dir=path.join(resources,'engine','data');
    const name=key==='basis'?'BASIS_MOLOPT':'GTH_POTENTIALS';
    const file=typeof requested==='string'&&/^[a-zA-Z0-9_-]+(?:\.[\w-]+)*$/.test(requested)?path.join(dir,requested):path.join(dir,name);
    if(!fs.existsSync(file))return null;
    return {name:path.basename(file),text:await f.readFile(file,'utf8')};
  });
  handler('chooseLibrary',async()=>{
    const file=await choose('library');if(!file)return null;
    if((await f.stat(file)).size>60*1024**2)throw new Error('所选数据文件超过 60 MiB。');
    return {name:prefs.engine==='windows'?file:Engine.linuxPath(file,prefs.distro),text:await f.readFile(file,'utf8')};
  });
  handler('recent',async(file,kind)=>{
    const job=localJobs().find(j=>j.file===file);
    if(!job) throw new Error('找不到这条任务记录。');
    if(kind==='input')return openFile('input',job.input);
    allowed.add(file);return job;
  });
  handler('check',s=>Engine.check(s,resources,app.getPath('temp')));
  handler('launch',launch);
  handler('reveal',file=>shell.showItemInFolder(file));
  handler('showFolder',async dir=>{if(!(await f.stat(dir)).isDirectory())throw new Error('目录不存在。');return shell.openPath(dir);});
  handler('importAI',async()=>{
    const file=await choose('ai');if(!file)return null;
    const a=AI.importConfig(JSON.parse((await f.readFile(file,'utf8')).replace(/^\uFEFF/,'')));
    return a;
  });
  handler('exportAI',async ai=>saveFile('cp2k-ai.json',JSON.stringify(AI.exportConfig(ai),null,2)));
  // A detached chat window controls only its own pending request.
  const requests=new WeakMap(),steering=new WeakMap();
  // A steering request is acknowledged only once the active Pi turn consumes it.
  // If the turn finishes first, the renderer restores the unsent text as a draft.
  ipcMain.handle('steerChat',(e,{turnId,text}={})=>{
    if(!trusted(e))throw Error('不支持的窗口');
    const session=steering.get(e.sender);
    if(!session||session.turnId!==turnId||session.signal.aborted)return false;
    if(typeof text!=='string'||!text.trim()||text.length>32000)throw Error('请用 32000 字以内的文字补充要求。');
    if(session.queue.length)throw Error('上一条补充还在等待接收。');
    return new Promise(resolve=>session.queue.push({text,resolve}));
  });
  ipcMain.handle('chat',async (e,messages)=>{
    if(!trusted(e))throw Error('不支持的窗口');
    const sender=e.sender,controller=new AbortController(),close=()=>controller.abort();
    let session;
    requests.get(sender)?.abort();requests.set(sender,controller);sender.once('destroyed',close);
    try{
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(messages?.interactive?900000:120000)]);
      const bridge=messages?.agent&&messages?.interactive?automation.agent(signal,event=>{
        if(!signal.aborted&&!sender.isDestroyed())sender.send('workspace-message',{type:'agent-progress',turnId:messages.turnId,event});
      },messages?.cwd):undefined;
      if(bridge&&messages.turnId){
        session={turnId:messages.turnId,queue:[],signal};
        steering.set(sender,session);
        bridge.steer=()=>signal.aborted?[]:session.queue.splice(0).map(({text,resolve})=>{
          resolve(true);
          return {role:'user',content:text,timestamp:Date.now()};
        });
      }
      return await AI.sendFromPrefs(prefs,safeStorage,messages,signal,bridge);
    }catch(error){
      if(controller.signal.aborted)throw Error('已停止生成。');
      if(error.name==='TimeoutError')throw Error('模型响应超时，请稍后再试。');
      throw error;
    }finally{
      if(session){
        if(steering.get(sender)===session)steering.delete(sender);
        for(const entry of session.queue.splice(0))entry.resolve(false);
      }
      sender.removeListener('destroyed',close);
      if(requests.get(sender)===controller)requests.delete(sender);
    }
  });
  ipcMain.handle('cancelChat',e=>{if(trusted(e))requests.get(e.sender)?.abort();});
}
app.whenReady().then(async()=>{
  Perf.start(require('electron').powerMonitor);
  graphics.start(require('electron').powerMonitor);
  configFile=path.join(app.getPath('userData'),'settings.json');
  prefs={...defaults};
  if(fs.existsSync(configFile)) {try{Object.assign(prefs,JSON.parse(fs.readFileSync(configFile,'utf8')));}catch{dialog.showErrorBox('配置读取失败','请检查 '+configFile);}}
  const cached=prefs.chromeColors;
  if(cached&&[cached.bar,cached.dock,cached.light].every(validColor))chromeColors=cached;
  register();
  win=new BrowserWindow({width:1512,height:968,minWidth:1040,minHeight:690,show:false,backgroundColor:chromeColors.dock,
    title:'CP2K Studio '+displayVersion,icon:path.join(root,'assets','mark.ico'),autoHideMenuBar:true,
    titleBarStyle:'hidden',titleBarOverlay:titleOverlay(chromeColors.bar),
    webPreferences:{preload:path.join(root,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:!suite}});
  protect(win);
  win.on('closed',()=>{board?.close();for(const p of panels.values())p.window.destroy();});
  win.webContents.once('did-finish-load',nativeReady.resolve);
  win.once('ready-to-show',async()=>{
    await nativeReady.promise;
    if(!suite&&!win.isDestroyed())win.show();
  });
  await win.loadFile(path.join(root,'app','index.html'));
  if (suite) {try{await require('./tests/ui.cjs')(win,app);}catch(e){console.error(e);app.exit(1);}}
});
app.on('window-all-closed',()=>app.quit());
