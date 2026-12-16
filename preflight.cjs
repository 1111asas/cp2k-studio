'use strict';
// Read-only checks. Neither the scientific executable nor the MPI launcher is run.
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const {promisify}=require('node:util'),exec=promisify(require('node:child_process').execFile);
const Engine=require('./engine.cjs'),Input=require('./domain/inputs.js'),Catalog=require('./domain/catalog.js');
const GiB=1024**3;
const opts={windowsHide:true,timeout:18000,maxBuffer:6*1024**2};
const rounded=n=>Number.isFinite(n)?Math.round(n*100)/100:null;
const clamp=(n,limit)=>Math.max(0,Math.min(limit,n));
const sharedDistro=(s,res,dir)=>String(s.distro||'').trim()||
  [dir,s.engine==='bundle'?res:s.executable,s.dataDir].map(p=>/^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)/i.exec(p||'')?.[1]).find(Boolean)||'';
async function linux(distro,script,params=[]){
  const args=['-c',script,'studio',...params];
  const result=process.platform==='win32'?
    await exec('wsl.exe',[...(distro?['-d',distro]:[]),'--cd','/','--exec','/bin/sh',...args],opts):
    await exec('/bin/sh',args,opts);
  return result.stdout.replace(/\r/g,'');
}
// Read topology as visible inside the actual guest, not the Windows machine.
// Restrict both CPU load snapshots to the calling process's affinity mask.
const probeLinux=String.raw`
export LC_ALL=C
allowed=$(awk '/^Cpus_allowed_list:/{print $2}' /proc/self/status)
echo "allowed $allowed"
awk '/^Mem(Total|Available):/{print $1,$2}' /proc/meminfo
cg=/sys/fs/cgroup$(awk -F: '$1=="0"{print $3}' /proc/self/cgroup)
if [ -r "$cg/cpu.max" ]; then echo "quota $(cat "$cg/cpu.max")"; fi
if [ -r "$cg/memory.max" ] && [ -r "$cg/memory.current" ]; then
  echo "memory $(cat "$cg/memory.max") $(cat "$cg/memory.current")"
fi
snapshot(){ awk '/^cpu[0-9]+ /{s=0;for(i=2;i<=9;i++)s+=$i; printf "%s %.0f %.0f\n",$1,s,$5+$6}' /proc/stat; }
snapshot
lscpu -p=CPU,CORE,SOCKET 2>/dev/null | awk -F, '/^[0-9]+,/{print "core",$1,$2,$3}'
sleep 0.16
snapshot
`;
function guestStats(output){
  const rows=output.trim().split('\n').map(s=>s.trim().split(/\s+/));
  const field=name=>rows.find(r=>r[0]===name)||[];
  const mask=new Set(),cores=new Set(),sockets=new Set(),samples=new Map();
  for(const part of (field('allowed')[1]||'').split(',')){
    if(!/^\d+(?:-\d+)?$/.test(part))continue;
    const [lo,hi=lo]=part.split('-').map(Number);
    for(let cpu=lo;cpu<=hi;cpu++)mask.add(cpu);
  }
  if(!mask.size)throw Error('缺少 CPU 亲和性信息。');
  let total=0,idle=0;
  for(const [key,i,core,socket] of rows){
    if(key==='core'&&mask.has(+i)&&Number.isFinite(+core)&&Number.isFinite(+socket)){
      cores.add(socket+':'+core);sockets.add(socket);
    }else if(/^cpu\d+$/.test(key)&&mask.has(Number(key.slice(3)))){
      const prev=samples.get(key);
      if(prev){total+=i-prev.total;idle+=core-prev.idle;}
      samples.set(key,{total:+i,idle:+core});
    }
  }
  const [,limit,period]=field('quota'),[,max,current]=field('memory');
  const quota=+limit>0&&+period>0?Math.max(1,Math.floor(limit/period)):mask.size;
  let totalMem=Number(field('MemTotal:')[1])*1024,freeMem=Number(field('MemAvailable:')[1])*1024;
  if(+max>0&&Number.isFinite(+current)){
    totalMem=Math.min(totalMem,+max);freeMem=Math.min(freeMem,Math.max(0,max-current));
  }
  return {logical:mask.size,physical:cores.size||null,sockets:sockets.size||null,quota:Math.min(mask.size,quota),
    totalGiB:rounded(totalMem/GiB),availableGiB:rounded(freeMem/GiB),busy:total>0?clamp(Math.round(100*(1-idle/total)),100):null};
}
async function windowsStats(){
  const logical=os.availableParallelism(),totalGiB=rounded(os.totalmem()/GiB),availableGiB=rounded(os.freemem()/GiB);
  let physical=null,sockets=null,busy=null;
  if(process.platform==='win32'){
    const script='@(Get-CimInstance -ClassName Win32_Processor | Select-Object NumberOfCores,NumberOfLogicalProcessors,LoadPercentage) | ConvertTo-Json -Compress';
    const exe=path.join(process.env.SystemRoot||process.env.windir,'System32','WindowsPowerShell','v1.0','powershell.exe');
    try{
      const cpus=[].concat(JSON.parse((await exec(exe,['-NoProfile','-NonInteractive','-Command',script],opts)).stdout));
      const all=cpus.reduce((n,p)=>n+p.NumberOfLogicalProcessors,0);
      if(all<=logical){
        physical=cpus.reduce((n,p)=>n+p.NumberOfCores,0)||null;sockets=cpus.length;
      }
      if(all>0&&cpus.every(p=>Number.isFinite(p.LoadPercentage)))
        busy=Math.round(cpus.reduce((n,p)=>n+p.NumberOfLogicalProcessors*p.LoadPercentage,0)/all);
    }catch{/* Basic CPU and memory statistics are still available. */}
  }
  return {logical,physical,sockets,totalGiB,availableGiB,busy,quota:logical};
}
function recommend(stats,bundled=false){
  const {logical,physical,quota,totalGiB,availableGiB,busy}=stats;
  const warnings=[];
  if(!physical)warnings.push('物理核拓扑不可用，暂按逻辑处理器的一半估算。');
  if(availableGiB==null||!totalGiB)warnings.push('无法获取可用内存，请手动核对。');
  if(quota<logical)warnings.push('当前 CPU 配额约为 '+quota+' 核。');
  // The bundled SSMP executable uses one OpenMP process.
  const cores=Math.min(quota,physical||Math.ceil(logical/2));
  const free=totalGiB&&availableGiB!=null?clamp(availableGiB/totalGiB,1):.5;
  const idle=busy==null ? .75 : 1-busy/100;
  const workers=Math.max(1,Math.min(4096,Math.floor(cores*Math.min(idle,free,.9))));
  if(free<.25)warnings.push('可用内存低于总量的 25%，请先核对其他任务的占用。');
  if(busy>=75)warnings.push('处理器当前较忙，请避免与已有任务争用资源。');
  return {...stats,mpi:bundled?1:workers,omp:bundled?workers:1,warnings,
    reason:(bundled?'内置 SSMP 使用单进程及 OpenMP 多线程。':'')+'按可用物理核、近期负载及内存余量估算。实际内存需求取决于体系规模。'};
}
async function resources(settings,res,dir){
  const native=settings.engine==='windows',distro=native?'':sharedDistro(settings,res,dir);
  const platform=native?'Windows':'WSL · '+(distro||'默认发行版');
  try{
    const stats=native?await windowsStats():guestStats(await linux(distro,probeLinux));
    return {...recommend(stats,settings.engine==='bundle'),platform};
  }catch{
    return {platform,logical:null,physical:null,sockets:null,totalGiB:null,availableGiB:null,busy:null,mpi:1,omp:1,
      warnings:['无法读取 '+platform+' 的资源，请核对运行环境。']};
  }
}

const libraryKeys={BASIS_SET_FILE_NAME:'basis',POTENTIAL_FILE_NAME:'potential',PARAMETER_FILE_NAME:'data'};
const inputKeys=new Set(['COORD_FILE_NAME','COORD_FILE','COORDINATE_FILE_NAME',
  'WFN_RESTART_FILE_NAME','PLUMED_INPUT_FILE','BIAS_FILE_NAME','HILLS_RESTART_FILE']);
const unquote=s=>s.trim().replace(/^(['"])(.*)\1$/,'$2');
function dependencies(text,config,warnings){
  const files=[],stack=[],periods={},seen=new Set();
  let conditional=0,advanced=false;
  for(const line of text.split(/\r?\n/)){
    const tokens=line.match(/"[^"]*"|'[^']*'|[^\s#!]+|[#!].*$/g);
    if(!tokens?.length)continue;
    const key=tokens[0].toUpperCase();
    if(key.startsWith('@'))advanced=true;
    if(key==='@IF'){conditional++;continue;}
    if(key==='@ENDIF'){conditional=Math.max(0,conditional-1);continue;}
    if(conditional)continue;
    if(key==='&END'){stack.pop();continue;}
    if(key.startsWith('&')){
      stack.push({name:key.slice(1),off:/^(?:F|FALSE|OFF|\.FALSE\.)$/i.test(tokens[1])||!!stack.at(-1)?.off});
      continue;
    }
    if(stack.at(-1)?.off||!tokens[1]||/^[#!]/.test(tokens[1]))continue;
    const section=stack.at(-1)?.name,name=unquote(tokens[1]);
    if(key==='PERIODIC'&&['CELL','POISSON'].includes(section))periods[section]=name.toUpperCase();
    const type=Object.hasOwn(libraryKeys,key)?libraryKeys[key]:'input';
    if(type==='input'&&!inputKeys.has(key)&&key!=='@INCLUDE'&&
      !(section==='EXT_RESTART'&&/^RESTART_(?:FILE|FILE_NAME|FILENAME)$/.test(key)))continue;
    if(!name||/^(?:NONE|DEFAULT)$/i.test(name))continue;
    if(key==='WFN_RESTART_FILE_NAME'&&!['RESTART','HISTORY_RESTART'].includes(config.guess))continue;
    if(/[$*?]/.test(name)||tokens[2]==='\\'||name.endsWith('\\')){advanced=true;continue;}
    const id=key+'\t'+name;
    if(!seen.has(id)){seen.add(id);files.push({key,name,type});}
  }
  if(periods.CELL&&periods.POISSON&&periods.CELL!==periods.POISSON)
    warnings.push('晶胞与泊松的周期方向分别为 '+periods.CELL+' 和 '+periods.POISSON+'，请核对边界条件。');
  if(advanced)warnings.push('含预处理指令、变量或续行，只检查能直接识别的文件。请核对展开后的路径。');
  return {files,advanced};
}
// All paths are positional arguments, never interpolated into the shell program.
// WSL must resolve Linux paths itself (including nonstandard drive mounts).
const probeFiles=String.raw`
export LC_ALL=C
work=$1
shift
while [ ! -e "$work" ] && [ "$work" != / ]; do work=$(dirname -- "$work"); done
if [ -d "$work" ] && [ -w "$work" ] && [ -x "$work" ]; then echo 'work ok'; else echo 'work denied'; fi
while [ "$#" -ge 2 ]; do
  kind=$1
  file=$2
  shift 2
  if [ ! -e "$file" ]; then echo ':missing'; continue; fi
  if [ ! -f "$file" ] || [ ! -r "$file" ]; then echo ':unreadable'; continue; fi
  if [ ! -s "$file" ]; then echo ':empty'; continue; fi
  if [ "$kind" != library ]; then echo ':ok'; continue; fi
  if [ "$(stat -Lc %s -- "$file")" -gt 33554432 ]; then echo ':large'; continue; fi
  echo ':ok'
  awk '/^[ \t]*[A-Za-z][A-Za-z]?[ \t]+[^#!]/ {print substr($0,1,1024)}' "$file"
done
`;
async function probe(plan,files,distro){
  const lib=type=>type==='basis'||type==='potential';
  if(plan.linux){
    const args=files.flatMap(({file,type})=>[lib(type)?'library':'input',file]);
    if(args.join(' ').length>23000)throw Error('输入引用路径过多，请分组核对。');
    const [work,...groups]=(await linux(distro,probeFiles,[plan.cwd,...args])).trimEnd().split('\n:');
    if(groups.length!==files.length)throw Error('路径检测结果不完整。');
    return {writable:work==='work ok',results:groups.map(s=>{
      const [status,...data]=s.split('\n');return {status,data:data.join('\n')};
    })};
  }
  const f=fs.promises;
  let root=plan.cwd,writable=false;
  while(root){
    try{
      if((await f.stat(root)).isDirectory()){await f.access(root,fs.constants.W_OK);writable=true;}
      break;
    }catch(e){
      const parent=path.dirname(root);if(e.code!=='ENOENT'||parent===root)break;root=parent;
    }
  }
  const results=await Promise.all(files.map(async({file,type})=>{
    try{
      const info=await f.stat(file);if(!info.isFile())return {status:'unreadable'};
      await f.access(file,fs.constants.R_OK);
      if(!info.size)return {status:'empty'};
      if(lib(type)&&info.size>32*1024**2)return {status:'large'};
      return {status:'ok',data:lib(type)?await f.readFile(file,'utf8'):''};
    }catch(e){return {status:e.code==='ENOENT'?'missing':'unreadable'};}
  }));
  return {writable,results};
}
async function checkFiles(plan,distro,text,config,report){
  const {warnings,errors,details}=report;
  const {files,advanced}=dependencies(text,config,warnings);
  const paths=plan.linux?path.posix:path,dataDir=plan.vars.CP2K_DATA_DIR||plan.data;
  const candidates=[];
  for(const item of files){
    const dirs=[plan.cwd];
    if(dataDir&&item.type!=='input'&&!paths.isAbsolute(item.name))dirs.push(paths.resolve(plan.cwd,dataDir));
    item.indices=[...new Set(dirs.map(dir=>paths.resolve(dir,item.name)))].map(file=>
      candidates.push({file,type:item.type})-1);
  }
  const {writable,results}=await probe(plan,candidates,distro);
  if(!writable)errors.push('工作目录或其上级目录不可写，请另选目录。');
  const libs={basis:[],potential:[]},incomplete=new Set();
  let found=0;
  for(const {key,name,type,indices} of files){
    const match=indices.map(i=>results[i]).find(s=>s.status!=='missing');
    if(!match||!['ok','large'].includes(match.status)){
      const problem=!match?'找不到':match.status==='empty'?'文件为空':'文件不可读';
      const fallback=type!=='input'&&!dataDir&&!paths.isAbsolute(name);
      (fallback||advanced?warnings:errors).push(key+' · '+problem+' · '+name+(fallback?'，请确认自定义内核的数据目录。':''));
      incomplete.add(type);continue;
    }
    found++;
    if(libs[type]){
      if(match.status==='large'){incomplete.add(type);warnings.push('大型数据文件已核对路径，请自行确认条目 · '+name);}
      else libs[type].push(Catalog.index(match.data));
    }
  }
  if(files.length)details.push('引用文件可读 '+found+' / '+files.length+'，相对路径按工作目录解析。');
  if(advanced)return;
  const kinds=Input.kinds(text);
  let checked=0;
  for(const kind of kinds){
    const el=kind.element;
    if((libs.basis.length&&!kind.basis)||(libs.potential.length&&!kind.potential))
      warnings.push('KIND '+kind.name+' · 请确认基组和赝势已按元素指定，或核对内联定义。');
    if(!/^[A-Za-z]{1,2}$/.test(el))continue;
    for(const [type,label] of [['basis','基组'],['potential','赝势']]){
      if(incomplete.has(type)||!libs[type].length)continue;
      const name=kind[type]?.replace(/^ORB(?:ITAL)?\s+/i,'').trim();
      if(!name||/[\s$]/.test(name)||/^(ALL|NONE|GHOST)$/i.test(name))continue;
      if(!libs[type].some(map=>map[el[0].toUpperCase()+el.slice(1).toLowerCase()]?.some(n=>n.toLowerCase()===name.toLowerCase()))){
        warnings.push('KIND '+kind.name+' · 在已读'+label+'库中未匹配到 '+name+'，请核对元素和库文件。');
      }else checked++;
    }
  }
  if(checked)details.push('已匹配 '+checked+' 项 KIND 基组或赝势。');
}
async function check(settings,res,dir,text,env={}){
  const errors=[],warnings=[],details=[],report={errors,warnings,details,resources:null};
  if(!text?.trim())errors.push('请先准备计算输入。');
  if(!dir||!path.isAbsolute(dir))errors.push('请选择绝对路径作为工作目录。');
  if(errors.length)return report;
  let plan;
  try{plan=Engine.spec(settings,res,dir,env);}catch(e){errors.push(e.message);return report;}
  const distro=plan.linux?sharedDistro(settings,res,dir):'';
  const config=Input.parse(text);
  const threads=Number(plan.vars.OMP_NUM_THREADS)||plan.omp;
  details.push(plan.mpi+' MPI × '+threads+' OMP');
  if(settings.engine==='bundle'&&plan.mpi!==1){
    errors.push('内置 SSMP 仅支持 1 个进程。请调整 OMP 线程数或选择支持 MPI 的外部 CP2K。');
    return report;
  }
  if(threads!==plan.omp)warnings.push('运行环境覆盖了表单中的 OMP 线程数。');
  const [stats,engine]=await Promise.all([
    resources(settings,res,dir),
    Engine.check({...settings,distro},res,plan.linux?'/':dir).then(message=>({message}),e=>({error:e.message})),
    checkFiles(plan,distro,text,config,report).catch(e=>warnings.push('引用文件检测未完成 · '+e.message.slice(0,170)))
  ]);
  if(engine.error)errors.push(engine.error);else details.unshift(engine.message);
  report.resources=stats;warnings.push(...stats.warnings);
  if(stats.logical&&plan.mpi*threads>stats.quota)warnings.push('当前 MPI × OMP 超过可用逻辑处理器或 CPU 配额。');
  else if(stats.logical&&plan.mpi>stats.mpi)warnings.push('当前 MPI 数大于按资源余量估算的 '+stats.mpi+'，请核对内存和并行布局。');
  return report;
}
module.exports={resources,check,guestStats,recommend};
