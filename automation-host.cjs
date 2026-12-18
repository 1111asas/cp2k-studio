'use strict';
const fs=require('node:fs'),f=fs.promises,path=require('node:path');
const {tools:catalog,coreTools,validate}=require('./mcp-stdio.cjs');
const spec=name=>catalog.find(t=>t.name===name);
const {runScript}=require('./script-host.cjs');
const modes=new Set(['read','ask','full']);
// Policies are checked after alias resolution. Only enumerated queries may
// downgrade a system tool. New remote actions require approval by default.
function access(name,args={}){
  const t=spec(name);
  if(!t)throw Error('当前版本未提供此工具。');
  if(Object.hasOwn(args,'saveTo'))return 'system';
  if(name==='studio_remote')return ['state','list','stat','scan'].includes(args.action)?'read':'system';
  if(name==='studio_identify_folder')return 'system';
  if(name==='studio_layout'&&!args.patch||name==='studio_trajectory'&&!args.mode||
     name==='studio_viewer'&&['state','image'].includes(args.method)||
     name==='studio_workflow'&&['get','check','templates','results','export'].includes(args.operation)||
     name==='studio_timeline'&&args.action==='state'||name==='studio_structure_draft'&&!args.apply)return 'read';
  if(t.annotations?.openWorldHint||t.annotations?.destructiveHint)return 'system';
  return t.annotations?.readOnlyHint?'read':'edit';
}
const mixedRead=new Set(['studio_call','studio_remote','studio_workflow','studio_viewer','studio_trajectory','studio_layout','studio_timeline','studio_structure_draft']);
function inside(root,file){
  const rel=path.relative(root,file);
  return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep);
}
async function localAccess(cwd,name,params,signal,request){
  signal?.throwIfAborted();
  if(!cwd)throw Error('请先选择本地工作目录。');
  if(['read','ls','find','grep'].includes(name)){
    const realRoot=await f.realpath(cwd);
    const lexical=path.resolve(cwd,params.path||'.');
    // Do not probe arbitrary network shares or follow links without a grant.
    if(inside(cwd,lexical)){
      const real=await f.realpath(lexical);
      if(inside(realRoot,real)){signal?.throwIfAborted();return real;}
    }
    await request(name,{cwd,path:lexical,scope:'工作目录外读取'});
    signal?.throwIfAborted();
    return await f.realpath(lexical);
  }
  await request(name,{cwd,...params});
  signal?.throwIfAborted();
}
function createHost({app,handler,dialog,getWindow,terminal,dispatch}){
  const permsFile=path.join(app.getPath('userData'),'automation-permissions.json');
  const permissions={assistant:'ask',mcp:'ask'};
  try{
    const saved=JSON.parse(fs.readFileSync(fs.existsSync(permsFile)?permsFile:path.join(app.getPath('userData'),'studio-access.json'),'utf8'));
    for(const k of Object.keys(permissions))if(saved[k]==='read')permissions[k]='read';
  }catch{}
  const events=[];
  const ask=async(message,detail,yes='允许本次')=>(await dialog.showMessageBox(getWindow(),{
    type:'question',buttons:['取消',yes],defaultId:0,cancelId:0,message,detail,noLink:true})).response===1;
  handler('automationPermissions',async patch=>{
    if(!patch)return {...permissions};
    for(const k of Object.keys(permissions)){
      if(!Object.hasOwn(patch,k)||patch[k]===permissions[k])continue;
      if(!modes.has(patch[k]))throw Error('权限档位无效。');
      if(patch[k]==='full'&&!await ask('为'+(k==='mcp'?'所有已连接的 MCP 客户端':'内置助手')+'开启完全访问？',
        '本次应用会话内可直接读写本机文件、启动程序、执行脚本和操作服务器作业。仅向可信来源开放。','开启完全访问'))continue;
      permissions[k]=patch[k];
    }
    fs.writeFileSync(permsFile,JSON.stringify(Object.fromEntries(Object.entries(permissions).map(([k,v])=>[k,v==='full'?'ask':v]))),{mode:0o600});
    return {...permissions};
  });
  handler('automationCatalog',()=>catalog);
  async function authorizeOrigin(origin,name,detail){
    const mode=origin==='manual'?'ask':permissions[origin];
    if(mode==='read')throw Error('当前权限为仅查看。');
    if(mode!=='full'){
      if(detail.length>10000)throw Error('操作内容过长，无法完整预览。请拆分请求。');
      if(!await ask((origin==='mcp'?'外部 MCP':origin==='manual'?'工作流':'内置助手')+' 请求执行 '+name,detail))throw Error('用户取消了本次操作。');
      if(permissions[origin]==='read')throw Error('权限已收回。');
    }
  }
  async function invoke(origin,name,args={},signal,depth=0,workflowContext){
    const a=validate(name,args);name=a.name;args=a.args;
    if(Object.hasOwn(args,'saveTo')&&(!path.isAbsolute(args.saveTo)||!path.basename(args.saveTo)))throw Error('保存路径必须为绝对文件路径。');
    if(args.workspaceId)throw Error('请在外部连接层指定窗口。');
    signal?.throwIfAborted();
    const required=access(name,args);
    const mode=origin==='manual'?'ask':permissions[origin];
    if(mode==='read'&&required!=='read')throw Error('当前权限为仅查看。');
    if(required==='system'&&mode!=='full'){
      const preview=name==='studio_launch'&&args.text?.length>6000?
         {...args,text:args.text.slice(0,3400)+'\n… 输入共 '+args.text.length+' 字符，省略中间部分 …\n'+args.text.slice(-1200)}:args;
       const summary=JSON.stringify(preview,null,2);
      const detail=name==='studio_execute'?'脚本可以访问本机文件、网络及程序。\n'+args.language+'\n'+args.code:summary;
      await authorizeOrigin(origin,name,detail);
    }
    signal?.throwIfAborted();
    const stream=name==='studio_data'&&args.saveTo&&['series','log'].includes(args.kind)
      ?require('./analysis22.cjs').create(args.saveTo,args.overwrite===true):null;
    const record={time:Date.now(),origin,name,state:'running'};
    events.unshift(record);events.length=Math.min(120,events.length);
    try{
      let out;
      if(name==='studio_events')out=events.slice(1,1+Math.min(100,args.limit||20));
      else if(name==='studio_search_api'){
        const q=(args.query||'').toLowerCase();
        out=catalog.filter(t=>(t.name+' '+t.description).toLowerCase().includes(q)).map(t=>({name:t.name,description:t.description}));
      }else if(name==='studio_describe'){
        out=spec(args.name);if(!out)throw Error('未找到此 API。');
      }else if(name==='studio_execute'){
        if(depth>0)throw Error('不允许嵌套执行脚本。');
        out=await runScript(args,(n,v)=>invoke(origin,n,v,signal,depth+1),signal);
      }else if(name==='studio_file'){
        if(!path.isAbsolute(args.path))throw Error('请使用文件的绝对路径。');
        if(args.operation==='list')out=(await f.readdir(args.path,{withFileTypes:true})).slice(0,2000).map(d=>({name:d.name,directory:d.isDirectory()}));
        if(args.operation==='read'){
          const st=await f.stat(args.path);if(!st.isFile()||st.size>12000000)throw Error('请选择不超过 12 MB 的文本文件。');
          out={text:await f.readFile(args.path,'utf8')};
        }
        if(args.operation==='write'){
          if(typeof args.text!=='string')throw Error('缺少写入内容。');
          await f.writeFile(args.path,args.text,{flag:args.overwrite?'w':'wx'});out={path:args.path,bytes:Buffer.byteLength(args.text)};
        }
      }else if(['studio_terminals','studio_terminal_write','studio_terminal_read'].includes(name))out=await terminal(name,args);
      else{
        out=await dispatch({...a,...(stream?{args:{...args,_analysisStream:stream.id}}:{}),origin,workflowContext},origin==='mcp',signal);
        signal?.throwIfAborted();
        if(out&&out._saveTo){
          const {targetPath,overwrite,content,streamId}=out._saveTo;
          delete out._saveTo;
          if(!['studio_data','studio_trajectory'].includes(name)||!args.saveTo||targetPath!==args.saveTo||
             !!overwrite!==(args.overwrite===true)||(streamId!=null?streamId!==stream?.id:typeof content!=='string')||required!=='system')
            throw Error('导出目标或覆盖选项与授权请求不一致。');
          if(permissions[origin]==='read'||mode==='full'&&permissions[origin]!=='full')throw Error('导出权限已收回。');
          signal?.throwIfAborted();
          if(streamId)Object.assign(out,await stream.finish());
          else{
            await f.mkdir(path.dirname(targetPath),{recursive:true});
            signal?.throwIfAborted();
            await f.writeFile(targetPath,content,{flag:overwrite?'w':'wx',encoding:'utf8'});
            out.savedTo=targetPath;out.savedBytes=Buffer.byteLength(content,'utf8');
          }
        }
      }
      record.state='completed';return out??{ok:true};
    }catch(e){record.state='failed';throw e;}
    finally{if(stream)await stream.discard();record.elapsedMs=Date.now()-record.time;}
  }
  handler('workflowAction',(name,args,origin,workflowContext)=>{
    if(!['mcp','assistant','manual'].includes(origin))origin='manual';
    const a=validate(name,args);
    if(a.name.startsWith('studio_workflow')||a.name==='studio_execute')throw Error('工作流不支持嵌套运行。');
    return invoke(origin,a.name,a.args,undefined,0,workflowContext);
  });
  return {
    preset:action=>{
          if(permissions.assistant==='read'&&!['studio_status','studio_selection'].includes(action.name))
            throw Error('当前权限为仅查看。');
          return dispatch(action);
        },
        external:({name,args})=>invoke('mcp',name,args),
    agent:(signal,event,cwd)=>{
      const rootDir=typeof cwd==='string'&&path.isAbsolute(cwd)?path.resolve(cwd):'';
      return {
        coding:!!rootDir,
        cwd:rootDir,
        readOnly:permissions.assistant==='read',
        authorize:async(toolName,params)=>{
          const rec={time:Date.now(),origin:'assistant',name:toolName,state:'running'};
          events.unshift(rec);events.length=Math.min(120,events.length);
          try{
            const resolved=await localAccess(rootDir,toolName,params,signal,(name,details)=>
              authorizeOrigin('assistant',name,JSON.stringify(details,null,2)));
            rec.state='authorized';
            return resolved;
          }catch(e){rec.state='failed';throw e;}
          finally{rec.elapsedMs=Date.now()-rec.time;}
        },
        tools:coreTools.filter(t=>!['studio_windows','studio_file','studio_execute'].includes(t.name)&&(permissions.assistant!=='read'||mixedRead.has(t.name)||access(t.name,{})==='read')).map(t=>{
          const {workspaceId,...properties}=t.inputSchema.properties;
          return {...t,inputSchema:{...t.inputSchema,properties}};
        }),
        event,
        call:(name,args)=>invoke('assistant',name,args,signal)
      };
    }
  };
}
module.exports={createHost,access,localAccess};
