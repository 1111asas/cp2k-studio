'use strict';
// A small, line-delimited MCP server. No dependencies on the developer's Node installation.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {createInterface}=require('node:readline');
const {version}=require('./package.json');
const serverInfo={name:'cp2k-studio',version};
const legacy=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
const modern='2026-07-28';
const {curveKeys}=require('./app/agent-tools.js');
const instructions='Operate the live Studio workspace through structured MCP tools. Core live-Studio tools are listed directly; discover all 60+ operations via studio_search_api and invoke via studio_call or direct name. For large trajectory/curve datasets, read compact summaries or pass saveTo to export files on disk rather than pulling thousands of raw rows into context. For multi-window use studio_windows and pass workspaceId.';
    const enumOf=(...values)=>({type:'string',enum:values});
const index={type:'integer',minimum:1,maximum:1000000000};
function tool(name,description,properties={},required=[],readOnlyHint=false){
  return {name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
    annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false}};
}
const tools=[
  tool('studio_show_current','在 Studio 显示当前计算位置正在运行的 CP2K 计算。自动接入唯一匹配，多个任务则返回编号并显示列表。'),
  tool('studio_attach','接入上次检测的指定计算，编号从 1 开始。仅跟踪可靠匹配的日志。',{number:index},['number']),
  tool('studio_status','读取当前显示的核步、剩余时间、能量、收敛指标等摘要。不返回日志和文件路径。',{},[],true),
  tool('studio_view','在 Studio 切换到工程、任务、综合视图、轨迹、曲线、数据表或计算设置。',{view:enumOf('project','jobs','overview','structure','output','tables','input','settings','modeling','workflow','science')},['view']),
  tool('studio_curve','显示当前计算的一条实测曲线。',{quantity:enumOf(...curveKeys)},['quantity']),
  tool('studio_selection','读取当前选择的原子编号和元素，编号从 1 开始。',{},[],true),
  tool('studio_select','按编号选择当前模型中的原子。只改变可视化选择，编号从 1 开始。',{atoms:{type:'array',items:index,minItems:1,maxItems:256}},['atoms']),
  tool('studio_model','修改当前模型的可见性、选中原子的颜色或晶胞边框。仅影响显示。',{operation:enumOf('isolate','show_all','hide','box_on','box_off','red','green','blue','amber','reset_colors')},['operation']),
  tool('studio_frame','显示指定轨迹帧，编号从 1 开始。',{frame:index},['frame']),
  tool('studio_analysis','打开当前轨迹的 RDF、距离、键角、配位数或分布分析设置，由用户核对参数。',{analysis:enumOf('rdf','distance','angle','coordination','distribution')},['analysis']),
  tool('studio_identify_folder','识别指定计算目录，提供绝对路径。',{directory:{type:'string',minLength:1},candidateId:{type:'string'},replace:{type:'boolean'},target:{type:'string',enum:['local','remote']}},['directory'])
];
const contracts=require('./automation-api.cjs');
    tools.push(...contracts.tools,...require('./domain/modeling21.js').tools,
      tool('studio_windows','List active Studio workspace IDs for targeting a specific instance.',{},[],true));
    for(const spec of tools)spec.inputSchema.properties.workspaceId={type:'string',pattern:'^[a-f0-9]{32}$',description:'Optional workspace ID from studio_windows'};
const coreMcpNames=new Set([
  'studio_windows','studio_inspect','studio_search_api','studio_describe','studio_call',
  'studio_status','studio_show_current','studio_view','studio_viewer','studio_appearance',
  'studio_curve','studio_plot','studio_select','studio_model','studio_frame',
  'studio_structure_get','studio_structure_create','studio_structure_edit','studio_structure_export',
  'studio_input_get','studio_input_set','studio_keywords','studio_keyword_set',
  'studio_jobs','studio_remote','studio_workflow','studio_render_save','studio_import',
  'studio_data','studio_trajectory'
]);
const coreTools=tools.filter(t=>coreMcpNames.has(t.name));
    function validate(name,args={}){
      const spec=tools.find(t=>t.name===name);
      if(!spec)throw Error('未知的 Studio API 操作。');
      contracts.validateValue(spec.inputSchema,args);
      if(name==='studio_call'){
        if(['studio_call','studio_windows'].includes(args.name)||args.args?.workspaceId)throw Error('请直接指定目标操作与窗口。');
        return validate(args.name,{...args.args,...(args.workspaceId?{workspaceId:args.workspaceId}:{})});
      }
      return {name,args};
    }
    function pipeName(id,dir){
  if(!/^[a-f0-9]{32}$/.test(id))throw Error('无效的本地会话。');
  return process.platform==='win32'?'\\\\.\\pipe\\cp2k-studio-'+id:path.join(dir,id+'.sock');
}
function exchange(dir,id,request){
  return new Promise((resolve,reject)=>{
    const socket=net.createConnection(pipeName(id,dir));
    let data='',sent=false;
    socket.setEncoding('utf8');
    socket.on('error',err=>{if(sent)err.sent=true;reject(err);});
    socket.setTimeout(300000,()=>socket.destroy(Error('Studio 响应超时。')));
    socket.once('connect',()=>{sent=true;socket.write(JSON.stringify(request)+'\n');});
    socket.on('data',chunk=>{
      data+=chunk;
      if(data.length>32*1024*1024)return socket.destroy(Error('Studio 应答过长。'));
      if(!data.includes('\n'))return;
      try{resolve(JSON.parse(data.split('\n',1)[0]));}catch{reject(Error('Studio 应答格式错误。'));}
      socket.destroy();
    });
    socket.once('close',()=>reject(Error('Studio 连接已关闭。')));
  });
}
async function callStudio(dir,name,args){
  const action=validate(name,args);
  const offline='请在同一台 Windows 电脑上打开 CP2K Studio，并在「设置 → 智能体 · MCP」启用连接。';
  if(!dir||!fs.existsSync(path.join(dir,'enabled')))throw Error(offline);
  // Each open workspace has its own random local pipe. Route to the last focused window.
  const sessions=fs.readdirSync(dir).filter(n=>/^[a-f0-9]{32}\.json$/.test(n)).map(name=>{
    const file=path.join(dir,name);
    try{return {id:name.slice(0,-5),mtime:fs.statSync(file).mtimeMs,token:JSON.parse(fs.readFileSync(file,'utf8')).token};}catch{return null;}
  }).filter(Boolean).sort((a,b)=>b.mtime-a.mtime);
  if(name==='studio_windows'){
        const windows=[];
        for(const {id,token} of sessions)try{
          const r=await exchange(dir,id,{name:'studio_inspect',args:{},token});
          if(r.data)windows.push({workspaceId:id,title:r.data.project,page:r.data.page});
        }catch{}
        return {windows};
      }
      const {workspaceId,...params}=action.args;
      action.args=params;
      if(!workspaceId&&sessions.length>1){
        const {windows}=await callStudio(dir,'studio_windows',{});
        if(windows.length>1)throw Error('存在多个工作区，请通过 studio_windows 选择 workspaceId。');
      }
      for(const {id,token} of sessions){
        if(workspaceId&&id!==workspaceId)continue;
    try{
      const reply=await exchange(dir,id,{...action,token});
      if(reply.error)throw Error(reply.error);
      return reply.data;
    }catch(e){
      if(e.sent||!['ENOENT','ECONNREFUSED'].includes(e.code))throw e;
    }
  }
  throw Error(workspaceId?"指定的工作区已关闭。":offline);
}
async function respond(req,call){
  const {id,method,params={}}=req||{};
  const error=(code,message,data)=>({jsonrpc:'2.0',id:id??null,error:{code,message,...(data?{data}:{})}});
  if(req?.jsonrpc!=='2.0'||typeof method!=='string')return error(-32600,'Invalid request');
  if(id===undefined)return null;
  const requested=params?._meta?.['io.modelcontextprotocol/protocolVersion'];
  if(requested&&requested!==modern)return error(-32022,'Unsupported protocol version',{supported:[modern],requested});
  const recent=requested===modern||method==='server/discover';
  const ok=result=>({jsonrpc:'2.0',id,result:recent?{resultType:'complete',_meta:{'io.modelcontextprotocol/serverInfo':serverInfo},...result}:result});
  const capabilities={tools:{listChanged:false}};
  if(method==='server/discover')return ok({supportedVersions:[modern],capabilities,instructions,ttlMs:60000,cacheScope:'private'});
  if(method==='initialize')return ok({protocolVersion:legacy.includes(params?.protocolVersion)?params.protocolVersion:legacy[0],serverInfo,capabilities,instructions});
  if(method==='ping')return ok({});
  if(method==='resources/list')return ok({resources:[]});
  if(method==='resources/templates/list')return ok({resourceTemplates:[]});
  if(method==='tools/list')return ok({tools:coreTools,...(recent?{ttlMs:60000,cacheScope:'private'}:{})});
  if(method!=='tools/call')return error(-32601,'Method not found');
  let action;
  try{action=validate(params?.name,params?.arguments);}catch(e){return error(-32602,e.message);}
  try{
    const result=await call(action.name,action.args);
    return ok({content:[{type:'text',text:JSON.stringify(result)}],isError:false});
  }catch(e){return ok({content:[{type:'text',text:e.message}],isError:true});}
}
if(require.main===module){
  const write=r=>{if(r)process.stdout.write(JSON.stringify(r)+'\n');};
  const reader=createInterface({input:process.stdin,crlfDelay:Infinity});
  reader.on('line',line=>{
    if(!line.trim())return;
    let req;
    try{req=JSON.parse(line);}catch{write({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});return;}
    respond(req,(name,args)=>callStudio(process.argv[2],name,args)).then(write,()=>write({jsonrpc:'2.0',id:req?.id??null,error:{code:-32603,message:'Internal error'}}));
  });
}
module.exports={tools,coreTools,validate,pipeName,callStudio,respond};
