'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net');
const {randomBytes}=require('node:crypto');
const {pipeName,validate,callStudio}=require('./mcp-stdio.cjs');
const token=()=>randomBytes(16).toString('hex');
const serverName='cp2k-studio',begin='# CP2K Studio MCP (managed)',end='# End CP2K Studio MCP';

function clients(home,env,launcher){
  const codex=env.CODEX_HOME||path.join(home,'.codex');
  const claude=env.CLAUDE_CONFIG_DIR?path.join(env.CLAUDE_CONFIG_DIR,'.claude.json'):path.join(home,'.claude.json');
  const gemini=path.join(home,'.gemini');
  const current=path.join(gemini,'config','mcp_config.json'),legacy=path.join(gemini,'antigravity','mcp_config.json');
  const json=JSON.stringify({mcpServers:{[serverName]:launcher}},null,2);
  // Codex CLI 0.118 indexes the underscore key in its MCP tool registry.
  const toml=['[mcp_servers.cp2k_studio]','command = '+JSON.stringify(launcher.command),'args = '+JSON.stringify(launcher.args),
    'env = { ELECTRON_RUN_AS_NODE = "1" }'].join('\n');
  return [
    {key:'codex',label:'Codex',file:path.join(codex,'config.toml'),snippet:toml},
    {key:'claude',label:'Claude Code',file:claude,snippet:json},
    {key:'antigravity',label:'Antigravity',file:fs.existsSync(legacy)&&!fs.existsSync(current)?legacy:current,snippet:json}
  ];
}
function changeText(client,original,remove=false){
  if(client.key==='codex'){
    const at=original.indexOf(begin),stop=original.indexOf(end);
    let rest=original;
    if(at>=0||stop>=0){
      if(at<0||stop<at||original.indexOf(begin,at+1)>=0||original.indexOf(end,stop+1)>=0)
        throw Error('Codex 配置中的 Studio 区块标记不完整，请先检查配置。');
      const block=original.slice(at+begin.length,stop).trim().split(/\r?\n/);
      if(block.length!==4||!['[mcp_servers.cp2k-studio]','[mcp_servers.cp2k_studio]'].includes(block[0])||!block[1].startsWith('command = ')||
        !block[2].startsWith('args = ')||block[3]!=='env = { ELECTRON_RUN_AS_NODE = "1" }')
        throw Error('Studio 的 Codex 配置已被手动编辑，请核对后手动更新。');
      rest=original.slice(0,at)+original.slice(stop+end.length).replace(/^\r?\n/,'');
    }
    if(/^\s*(?:\[\s*)?["']?mcp_servers["']?\s*\.\s*["']?cp2k[-_]studio["']?\s*(?:\]|\.|=)/m.test(rest)||
       /^\s*["']?mcp_servers["']?\s*=/m.test(rest))
      throw Error('检测到手动配置的 MCP 条目，原文件已保留。请复制配置并手动合并。');
    const eol=original.includes('\r\n')?'\r\n':'\n';
    return remove?rest:rest+(rest&&!rest.endsWith('\n')?eol:'')+[begin,client.snippet,end,''].join('\n').replaceAll('\n',eol);
  }
  let obj;
  try{obj=original.trim()?JSON.parse(original.replace(/^\uFEFF/,'')):{};}
  catch{throw Error('现有配置含非标准 JSON 内容。请复制配置并手动合并。');}
  const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  if(!record(obj)||(Object.hasOwn(obj,'mcpServers')&&!record(obj.mcpServers)))throw Error('现有配置结构不兼容，请手动合并。');
  obj.mcpServers??={};
  const previous=obj.mcpServers[serverName];
  if(previous!==undefined&&(!Array.isArray(previous?.args)||!/[\\/]mcp-stdio\.cjs$/i.test(previous.args[0])||previous.env?.ELECTRON_RUN_AS_NODE!=='1'))
    throw Error('存在同名自定义 MCP 服务。已保留原配置，请手动合并。');
  if(remove){
    if(!previous)return original;
    delete obj.mcpServers[serverName];
  }else{
    const entry=JSON.parse(client.snippet).mcpServers[serverName];
    obj.mcpServers[serverName]={...previous,...entry,env:{...previous?.env,...entry.env}};
  }
  return JSON.stringify(obj,null,2)+'\n';
}
function configureClient(client,remove=false){
  const {file}=client;
  let before='';
  if(fs.existsSync(file)){
    const st=fs.lstatSync(file);
    if(!st.isFile()||st.size>16*1024**2)throw Error('此配置需手动合并。');
    before=fs.readFileSync(file,'utf8');
  }
  if(remove&&!before)return;
  const next=changeText(client,before,remove);
  if(next===before)return;
  fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const tmp=file+'.'+token()+'.tmp';
  try{
    fs.writeFileSync(tmp,next,{flag:'wx',mode:0o600});
    if((fs.existsSync(file)?fs.readFileSync(file,'utf8'):'')!==before)throw Error('客户端刚刚更新了配置，请再试一次。');
    if(before)fs.writeFileSync(file+'.cp2k-backup',before,{mode:0o600});
    fs.renameSync(tmp,file);
  }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
// The application never exposes an HTTP listener, file path parameter or generic command evaluator.
function createBridge(dir,dispatch){
  const id=token(),secret=token(),session=path.join(dir,id+'.json'),enabled=path.join(dir,'enabled');
  let listener=null,ready=null;
  function touch(){
    if(listener?.listening&&fs.existsSync(enabled)&&fs.existsSync(session)){
      const now=new Date();fs.utimesSync(session,now,now);
    }
  }
  function start(){
    if(ready)return ready;
    fs.mkdirSync(dir,{mode:0o700,recursive:true});
    const server=listener=net.createServer(socket=>{
      let pending='',received=false;
      socket.on('error',()=>{});socket.setEncoding('utf8');socket.setTimeout(305000,()=>socket.destroy());
      socket.on('data',async chunk=>{
        if(received)return;
        pending+=chunk;
        if(pending.length>32*1024*1024)return socket.destroy();
        if(!pending.includes('\n'))return;
        received=true;
        try{
          const req=JSON.parse(pending.split('\n',1)[0]);
          if(req.token!==secret||!fs.existsSync(enabled))throw Error('Studio 未授权此连接。');
          const action=validate(req.name,req.args);
          socket.end(JSON.stringify({data:await dispatch(action,true)})+'\n');
        }catch(e){socket.end(JSON.stringify({error:e.message})+'\n');}
      });
    });
    ready=new Promise((resolve,reject)=>{
      server.on('error',e=>{ready=null;reject(e);});
      server.listen(pipeName(id,dir),()=>{
        try{
          fs.writeFileSync(session,JSON.stringify({token:secret}),{mode:0o600});
          resolve();
        }catch(e){server.close();ready=null;reject(e);}
      });
    });
    return ready;
  }
  function stop(){
    if(listener?.listening)listener.close();
    listener=null;ready=null;
    try{fs.unlinkSync(session);}catch{}
  }
  return {id,start,stop,touch,enabled:()=>fs.existsSync(enabled),
    enable:async()=>{await start();fs.writeFileSync(enabled,'1',{mode:0o600});touch();},
    disable:()=>{if(fs.existsSync(enabled))fs.unlinkSync(enabled);stop();}};
}
function registerAgents({app,handler,getWindow,dialog,terminal}){
  const profile=app.getPath('userData'),dir=path.join(profile,'studio-mcp');
  const qa=!app.isPackaged&&process.env.CP2K_STUDIO_QA==='local';
  const launcher={command:process.execPath,args:[path.join(__dirname,'mcp-stdio.cjs'),dir],env:{ELECTRON_RUN_AS_NODE:'1'}};
  const targets=()=>clients(qa?path.join(profile,'test-clients'):os.homedir(),qa?{}:process.env,launcher);
  let lastCall=null;
  const pending=new Map();
  async function dispatch(action,external=false,signal){
    const win=getWindow();
    if(!win||win.isDestroyed()||win.webContents.isLoadingMainFrame())throw Error('Studio 窗口正在初始化，请稍后再试。');
    if(external){
      lastCall={name:action.name,time:Date.now()};

    }
    const id=token();
    return new Promise((resolve,reject)=>{
      const cancel=reason=>{
            if(!pending.has(id))return;
            if(!win.isDestroyed())win.webContents.send('workspace-message',{type:'studio-agent-cancel',id});
            pending.get(id)(null,reason);
          };
          const onAbort=()=>cancel('操作已取消。');
          const timeout=setTimeout(()=>cancel('Studio 操作超时，请在窗口中查看。'),295000);
          pending.set(id,(result,error)=>{
            signal?.removeEventListener('abort',onAbort);
            clearTimeout(timeout);pending.delete(id);
            if(error)reject(Error(error));else resolve(result);
          });
          signal?.addEventListener('abort',onAbort,{once:true});
          if(signal?.aborted)return onAbort();
          win.webContents.send('workspace-message',{type:'studio-agent',id,...action,external});
    });
  }
  const controls=require('./automation-host.cjs').createHost({app,handler,dialog,getWindow,terminal,dispatch});
      const bridge=createBridge(dir,controls.external);
  const autoStart=()=>{if(bridge.enabled())bridge.start().then(bridge.touch).catch(()=>{});};
  autoStart();app.on('browser-window-focus',autoStart);app.once('before-quit',bridge.stop);
  handler('agentStatus',()=>({enabled:bridge.enabled(),clients:targets(),lastCall}));
  handler('agentConfigure',async(action,key)=>{
    if(action==='test')return callStudio(dir,'studio_status',{workspaceId:bridge.id});
    if(action==='disable')bridge.disable();
    else if(action==='enable')await bridge.enable();
    else{
      const client=targets().find(t=>t.key===key);
      if(!client||!['install','remove'].includes(action))throw Error('未知的客户端操作。');
      if(action==='install')await bridge.start();
      configureClient(client,action==='remove');
      if(action==='install')await bridge.enable();
    }
    return {enabled:bridge.enabled()};
  });
  handler('agentAction',(name,args)=>{
        const parsed=require('./app/agent-tools.js').studioIntent(args?.command);
        if(!parsed||parsed.name!==name)throw Error('预设名称无效。');
        return controls.preset({...parsed,args:{...parsed.args,command:args.command},preset:true});
      });
  handler('agentResult',(id,data,error)=>pending.get(id)?.(data,error));
  return controls;
}
module.exports={registerAgents,createBridge,clients,configureClient,changeText};
