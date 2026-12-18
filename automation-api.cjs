'use strict';
// Engine-neutral JSON contracts shared by MCP, the embedded agent and scripts.
const str={type:'string'},num={type:'number'},int={type:'integer',minimum:1,maximum:1000000000},bool={type:'boolean'},obj={type:'object'};
const list=items=>({type:'array',items,minItems:1});
const one=(...values)=>({type:'string',enum:values});
function tool(name,description,properties={},required=[],access='edit'){
  return {name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
    annotations:{readOnlyHint:access==='read',destructiveHint:access==='system',openWorldHint:access==='system'}};
}
const read=(name,d,p,r)=>tool(name,d,p,r,'read');
const sys=(name,d,p,r)=>tool(name,d,p,r,'system');
const tools=[
  read('studio_inspect','Read active workspace, selection, views, current job, draft, connection and tool capabilities.'),
  read('studio_search_api','Find Studio API operations by name or purpose. Empty query lists all.',{query:str}),
  read('studio_describe','Get the complete parameter schema for a Studio API operation.',{name:str},['name']),
  read('studio_events','Get recent tool activity in this workspace without arguments or credentials.',{limit:int}),
  tool('studio_call','Invoke one discovered Studio API operation with its structured arguments.',{name:str,args:obj},['name']),
  sys('studio_execute','Run authorized JavaScript or Python on this computer. JS body can await studio.call(name,args) and return a result. Python uses studio.call(name,args) and print. Full host access. Prefer native tools.',{language:one('javascript','python'),code:{type:'string',minLength:1,maxLength:200000},cwd:str},['language','code']),
  read('studio_keywords','Search installed CP2K XML by keyword or section path. Includes units, allowed values and actual draft values.',{query:str,limit:int,choices:obj},['query']),
      tool('studio_keyword_set','Patch or remove one XML keyword or section. choices maps repeated paths to zero-based occurrence numbers. Read back the result.',{path:str,value:str,remove:bool,section:bool,choices:obj,revision:str,show:bool},['path']),
      tool('studio_layout','Edit workspace sizes and metric cards. Omit patch to inspect available ranges and saved layout.',{patch:obj}),
      tool('studio_trajectory','Analyze a trajectory. RDF supports blocks and cellText from CP2K .cell. mode=events uses 1-based rules [{type:distance|bond|coordination|hbond|region,i,j,k,cutoff,op:lt|gt|eq|formed|broken|changed,value,group,axis,min,max}], minFrames, optional review and locateFrame. saveTo writes full data.',{mode:str,indices:list(int),a:str,b:str,first:int,last:int,stride:int,dt:num,cutoff:num,bins:int,axes:str,plane:str,layer:obj,compareFrames:int,coordRadius:num,normalization:one('auto','local','density'),blocks:int,cellText:str,cellSource:str,rules:list(obj),minFrames:int,review:obj,locateFrame:int,limit:int,offset:{type:'integer',minimum:0},saveTo:str,overwrite:bool}),
      tool('studio_timeline','Read or set the active frame range and playback.',{action:one('state','range','locate','play','pause','step','trails','clearTrails'),first:int,last:int,frame:int,step:int},['action']),
      sys('studio_terminal_open','Open a terminal in Studio.',{shell:one('powershell','cmd','wsl','ssh'),directory:str},['shell']),
      sys('studio_project_save','Save the current project including model history and draft to an absolute project file path. Exclusive by default.',{path:str,overwrite:bool,target:one('local','remote')},['path']),
      sys('studio_render_save','Export a PNG from the current viewer to an absolute path.',{path:str,width:{type:'integer',minimum:100,maximum:8192},background:one('white','transparent','current'),overwrite:bool},['path']),
      read('studio_input_get','Read editable input, parsed config, validation and linked read-only input.'),
  tool('studio_input_set','Edit working draft by providing input text or a patch of current config fields. Returns validation and rendered input.',{text:str,patch:obj,show:bool,revision:str}),
  tool('studio_input_undo','Undo a draft edit made by automation.'),
  read('studio_data','Read a compact preview, sourceFile and statistics. File-backed series and logs default to the complete source. scope=range uses inclusive x or 1-based line numbers, visible uses the current view. saveTo exports independently of pagination.',{kind:one('log','series','structure','diagnostics','analysis','parameters'),quantity:str,scope:one('all','visible','range'),first:num,last:num,limit:int,offset:{type:'integer',minimum:0},saveTo:str,overwrite:bool},['kind']),
  read('studio_available','Discover loaded groups, curves, metrics and trajectory frame count.'),
  tool('studio_plot','Plot curves from current data, using their real names.',{metrics:list(str)},['metrics']),
  tool('studio_extreme','Find an extreme. Default matched locates a uniquely linked saved MD frame. all and range query the source even when no matching frame exists.',{metric:str,maximum:bool,scope:one('matched','all','range'),first:num,last:num},['metric','maximum']),
  tool('studio_rdf','Compute and display RDF or planar distribution of two available groups. Optional first/last ranges and comparison.',{a:str,b:str,first:int,last:int,stride:int,bins:int,cutoff:num,compareFrames:int,coordRadius:num,split:bool,mode:one('rdf','planar')},['a','b']),
  tool('studio_group','Create, select, highlight or style groups, or locate nearest pair. Indices start at 1.',{operation:one('createGroup','selectGroup','focus','style','closest'),group:str,groups:list(str),focus:list(str),ids:list(int),color:str,opacity:{type:'number',minimum:0,maximum:1},a:str,b:str},['operation']),
  tool('studio_viewer','Control the current 3D viewer or export its PNG. Params is a positional argument list in native viewer units. selectAtoms uses zero-based indices.',{method:one('state','image','setStyle','setMaterial','reset','zoom','clearSelection','fit','setView','setWrap','setGrid','setCamera','setRender','styleAtoms','selectAtoms','selectElement','invertSelection','hideSelected','showOnlySelected','showAll','toggleElement','setColor','resetColors','setCell','resetCell','setRadius','fitSelection'),params:{type:'array',items:{}}},['method']),
      read('studio_preferences','Read current appearance, available themes, runtime and parallel settings.'),
  tool('studio_appearance','Apply a theme, accent and scene hex color, finish or palette. Call studio_preferences to discover choices.',{theme:str,accent:str,scene:str,finish:one('glass','frost','solid'),palette:str,cards:bool}),
  sys('studio_configure','Update execution settings. Only supply changed values.',{engine:one('bundle','windows','wsl'),mpi:int,omp:int,distro:str,executable:str,dataDir:str,mpiExe:str,vmd:str,ovito:str}),
  sys('studio_package','Export a portable project folder with selected files, or relink missing files in a local folder. Only workflow definitions are included.',{operation:one('pack','relink'),directory:str,include:{type:'array',items:str}},['operation','directory']),
   sys('studio_recovery','List pending submissions, reconcile a receipt, attach to a job, inspect native checkpoints or create an independent draft. Scan returns scanId, use options {scanId,index,steps} for draft. Frame uses the selected trajectory frame.',{operation:one('pending','reconcile','attach','scan','draft','frame'),file:str,directory:str,options:obj,requestId:str},['operation']),
   sys('studio_hosted','Preview or submit a fixed Slurm sequence from the active GEO_OPT input. The next stage consumes only a converged structure. Submit with the revision from a successful preview and the same server, input, resources, directory and second stage.',{operation:one('preview','submit'),next:one('ENERGY','ENERGY_FORCE','MD'),dir:str,mpi:int,omp:int,steps:int,revision:str,requestId:str},['operation','next','dir']),
   read('studio_project','Read project metadata and files.'),
  sys('studio_import','Load a local absolute path directly into the active workspace.',{paths:list(str),target:one('local','remote'),replace:bool,kind:one('all','input','trajectory','log','table','project')},['paths']),
  sys('studio_file','List, read or create a local UTF-8 file. Writes are exclusive unless overwrite is explicitly requested.',{operation:one('list','read','write'),path:str,text:str,overwrite:bool},['operation','path']),
  read('studio_jobs','List local or connected server job history.'),
  sys('studio_preflight','Check the current input against the actual engine and target directory before submission.',{dir:str,mpi:int,omp:int}),
  sys('studio_launch','Submit the current draft as an independent job after validation. Use a new empty directory.',{dir:str,mpi:int,omp:int,revision:str,requestId:str,patch:obj,text:str}),
  sys('studio_stop_job','Request stop for an identified managed job.',{file:str},['file']),
  sys('studio_remote','Access the connected SSH filesystem or a saved connection. Use action state to inspect profiles.',{action:one('state','list','read','write','mkdir','stat','scan','connect','disconnect'),path:str,id:str,text:str,overwrite:bool},['action']),
  read('studio_terminals','List Studio terminal sessions, including docked and detached terminals.'),
  read('studio_terminal_read','Read actual visible selection or recent scrollback from an existing terminal by session id.',{id:int,lines:{type:'integer',minimum:1,maximum:1000},selection:bool}),
  sys('studio_terminal_write','Send input to an explicitly selected live terminal session. A newline executes input.',{id:int,text:str},['id','text']),
  tool('studio_workflow','Inspect, replace or validate workflow steps. Steps contain name and args.',{operation:one('get','set','check','templates','results','restore','retry','export'),template:str,runId:str,item:int,step:int,format:one('csv','json'),reference:obj,steps:list(obj)},['operation']),
  sys('studio_workflow_run','Run a validated workflow. With resume=true, continue a safe checkpoint without re-submitting a job.',{resume:bool,maxCores:int,concurrency:int}),
  tool('studio_workflow_stop','Stop the workflow before the next step. Submitted jobs continue independently.'),
  read('studio_workflow_status','Read workflow progress, step output and errors.'),
  read('studio_science_result','Read loaded scientific data, CSV or generate a NEB/MetaD input fragment.',{operation:one('current','csv','setup'),mode:str,options:obj},['operation']),
      tool('studio_science','Load a scientific data set and plot it in analysis. Fields are raw input text, format and label.',{format:one('pdos','dos','cube','charges','neb','hills','fes'),text:str,label:str,options:obj},['format','text'])
];
function validateValue(rule,v,label='args',depth=0){
  if(depth>30)throw Error('参数嵌套过深。');
  const fail=()=>{throw Error('工具参数无效：'+label);};
  if(rule.anyOf||rule.oneOf){
    const matches=(rule.anyOf||rule.oneOf).filter(r=>{try{validateValue(r,v,label,depth+1);return true;}catch{return false;}});
    if(!matches.length||rule.oneOf&&matches.length!==1)fail();
  }
  if(rule.enum&&!rule.enum.includes(v)||Object.hasOwn(rule,'const')&&rule.const!==v)fail();
  const t=v===null?'null':Array.isArray(v)?'array':typeof v;
  if(rule.type&&![].concat(rule.type).some(type=>type===t||type==='integer'&&Number.isSafeInteger(v)))fail();
  if(t==='object'){
    for(const k of rule.required||[])if(!Object.hasOwn(v,k))fail();
    for(const [k,value] of Object.entries(v)){
      if(['constructor','prototype','__proto__'].includes(k))fail();
      const sub=Object.hasOwn(rule.properties||{},k)?rule.properties[k]:rule.additionalProperties;
      if(sub===false)fail();
      validateValue(sub&&typeof sub==='object'?sub:{},value,label+'.'+k,depth+1);
    }
  }else if(t==='array'){
    if(v.length<rule.minItems||v.length>rule.maxItems)fail();
    for(const item of v)validateValue(rule.items||{},item,label+'[]',depth+1);
  }else if(t==='number'){
    if(!Number.isFinite(v)||v<rule.minimum||v>rule.maximum)fail();
  }else if(t==='string'){
    if(v.length<rule.minLength||v.length>rule.maxLength||rule.pattern&&!new RegExp(rule.pattern).test(v))fail();
  }
}
module.exports={tools,validateValue};
