'use strict';
// All paths in this module are remote POSIX paths. Only a profile's explicit
// shell initialization is executable text. Project inputs and names are data.
const path=require('node:path').posix;
const {randomBytes}=require('node:crypto');
const {inputMeta}=require('./folder.cjs');
const {plan}=require('./live-trajectory.cjs');
const {variables}=require('./engine.cjs');
const clean=value=>{
  const s=String(value??'');
  if(/[\0\r\n]/.test(s))throw Error('远程路径或参数中含换行或空字符。');
  return s;
};
const q=value=>"'"+clean(value).replaceAll("'","'\\''")+"'";
const count=value=>{
  const n=Number(value??1);
  if(!Number.isInteger(n)||n<1||n>4096)throw Error('MPI 和 OMP 必须是 1 至 4096 的整数。');
  return n;
};
function remotePath(s,home){
  return clean(s).trim().replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/,()=>home);
}
function filesOf(payload){
  const names=new Map();
  for(const item of payload.files||[]){
    const name=clean(item.name).replaceAll('\\','/').replace(/^\.\//,'');
    if(name.split('/').some(x=>!x||x==='..'||x==='.')||/^[A-Za-z]:/.test(name))throw Error('上传文件必须使用工程内相对路径。');
    if(names.has(name))throw Error('重复的远程文件名 · '+name);
    if(!Buffer.isBuffer(item.data)&&!(item.data instanceof Uint8Array))throw Error('缺少上传内容 · '+name);
    names.set(name,Buffer.from(item.data));
  }
  return names;
}
// Extra scheduler options may tune resources, never override job identity,
// working directory, scripts, output routing or the selected task count.
function slurmExtras(value){
  const words=Array.isArray(value)?value.map(clean):clean(value).trim().split(/\s+/).filter(Boolean);
  const options=/^--(?:gres|nodes|mem(?:-per-(?:cpu|gpu))?|ntasks-per-(?:node|socket|core|gpu)|qos|constraint|reservation|gpus(?:-per-(?:node|task|socket))?|gpu-bind|hint|distribution|threads-per-core|sockets-per-node|cores-per-socket|cpus-per-gpu|licenses|nice|exclude|nodelist|wckey|clusters|begin|deadline|tmp|switches|signal|mail-type|mail-user|comment|cpu-freq|tres-per-task|tres-bind)$/;
  const flags=/^--(?:exclusive|oversubscribe|requeue|no-requeue|spread-job|contiguous|use-min-nodes|wait-all-nodes)$/;
  for(let i=0;i<words.length;i++){
    const key=words[i].split('=')[0];
    if(flags.test(words[i]))continue;
    if(!options.test(key)&&!/^-(?:N|C|x|w|q|G)$/.test(key))throw Error('请用 Slurm 资源选项，例如 --mem=4G 或 --gres=none。');
    const v=words[i].includes('=')?words[i].slice(key.length+1):words[++i];
    if(!v||v.startsWith('-')||!/^[\p{L}\p{N}_.@,:/+*%&|[\]()=-]+$/u.test(v))
      throw Error('请检查 Slurm 资源选项的值 · '+key);
  }
  return words;
}
function references(text){
  const deps=new Map();
  const re=/^\s*(BASIS_SET_FILE_NAME|POTENTIAL_FILE_NAME|PARAMETER_FILE_NAME|COORD_FILE(?:_NAME)?|COORDINATE_FILE_NAME|PLUMED_INPUT_FILE|BIAS_FILE_NAME|HILLS_RESTART_FILE|RESTART_(?:FILE|FILE_NAME|FILENAME)|WFN_RESTART_FILE_NAME|@INCLUDE)[ \t]+(?:"([^"]+)"|'([^']+)'|([^\s#!]+))/gim;
  for(const m of text.matchAll(re)){
    const name=m[2]||m[3]||m[4],key=m[1].toUpperCase();
    if(!name||/^(NONE|DEFAULT)$/i.test(name)||/[$?*]/.test(name))continue;
    if(key==='WFN_RESTART_FILE_NAME'&&!/^\s*SCF_GUESS\s+(?:HISTORY_)?RESTART\b/im.test(text))continue;
    deps.set(name,/^(BASIS_SET|POTENTIAL|PARAMETER)_FILE_NAME$/.test(key));
  }
  return [...deps];
}
function outputFolders(text){
  const parents=new Set(); // computed output folders
  for(const m of text.matchAll(/^\s*(?:FILENAME|OUTPUT_FILE_NAME)[ \t]+([^\r\n]+)/gim)){
    let v=m[1].replace(/\s+[#!].*$/,'').trim().replace(/^(['"])(.*)\1$/,'$2');
    v=v.replace(/^=\s*/,'').replace(/^(['"])(.*)\1$/,'$2').replace(/^\.\//,'');
    if(!v.includes('/')||path.isAbsolute(v)||/[\\:$*?]/.test(v)||v.split('/').includes('..'))continue;
    const folder=v.endsWith('/')?v.slice(0,-1):path.dirname(v);
    if(folder&&folder!=='.')parents.add(path.normalize(folder));
  }
  return [...parents];
}
const marker='__CPS_JOB__';
function rows(output){
  return String(output).split(/\r?\n/).filter(l=>l.startsWith(marker)).map(l=>l.slice(marker.length).split('\t'));
}
const emit=String.raw`
_cps_emit(){ printf '__CPS_JOB__%s' "$1"; shift; if [ "$#" -gt 0 ]; then printf '\t%s' "$@"; fi; printf '\n'; }
`;
// Some Slurm installations truncate %j to fourteen characters even in a
// custom format. Request explicit widths and remove Slurm's field padding.
// A clipped Studio name must be resolved in full before it can authorize a stop.
const slurmRead=String.raw`
_cps_queue(){
  local data
  data=$(squeue -h -u "$(id -un)" -o "$1") || return 1
  printf '%s\n' "$data" | sed -E 's/^[[:blank:]]+//;s/[[:blank:]]*\|[[:blank:]]*/|/g;s/[[:blank:]]+$//'
}
_cps_job_name(){
  local jid="$1" name="$2" full=''
  if [[ "$name" =~ ^cps-[0-9a-f]{1,23}[+~]?$ ]] && [[ "$jid" =~ ^[0-9]+(_[0-9]+)?$ ]]; then
    if command -v scontrol >/dev/null 2>&1; then
      full=$(scontrol -o show job "$jid" 2>/dev/null | awk -v target="$jid" '$1=="JobId="target {for(i=2;i<=NF;i++)if($i~/^JobName=/){print substr($i,9);exit}}')
    fi
    if [ -z "$full" ] && command -v sacct >/dev/null 2>&1; then
      full=$(sacct -n -P -j "$jid" -o JobIDRaw,JobName%128,State 2>/dev/null | awk -F'|' -v target="$jid" '$1==target {gsub(/^[[:blank:]]+|[[:blank:]]+$/,"",$2);print $2;exit}')
    fi
    if [ -n "$full" ]; then name="$full"; fi
  fi
  printf '%s' "$name"
}
`;
const identify=String.raw`
_cps_identify(){
  local p="$1" s
  [ -O "/proc/$p" ] && IFS= read -r s < "/proc/$p/stat" || return 1
  s=$(printf '%s' "$s" | sed 's/^.*) //')
  set -- $s
  [ "$1" != Z ] && [ "$1" != X ] && [ "$#" -ge 20 ] || return 1
  _cps_group=$3
  shift 19
  _cps_start=$1
  IFS= read -r _cps_boot < /proc/sys/kernel/random/boot_id || return 1
}
`;
function initialization(profile){
  const env=String(profile.env||'').replace(/\r\n?/g,'\n').trim();
  if(env.includes('\0'))throw Error('环境初始化包含空字符。');
  if(!env)return '';
  return [
    'if ! type module >/dev/null 2>&1 && [ -r /etc/profile ]; then . /etc/profile >/dev/null 2>&1 || :; fi',
    'set -e','{',env,'} >&2','set -e'
  ].join('\n');
}
function settings(profile,home,payload){
  const dir=remotePath(payload.dir,home),text=payload.text;
  if(!path.isAbsolute(dir)||path.normalize(dir)==='/')throw Error('请指定服务器上的工作子目录（绝对路径）。');
  if(typeof text!=='string'||!text.trim())throw Error('请选择有效的计算输入。');
  const mpi=count(payload.mpi),env=payload.env||{};
  const vars={OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',HWLOC_COMPONENTS:'-gl'};
  if(profile.dataDir)vars.CP2K_DATA_DIR=remotePath(profile.dataDir,home);
  for(const [key,value] of Object.entries(env)){
    const row=clean(key)+'='+clean(value);
    if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)||!Object.hasOwn(variables(row),key))throw Error('不支持的运行环境变量。');
    vars[key]=String(value);
  }
  const omp=count(vars.OMP_NUM_THREADS??payload.omp);
  vars.OMP_NUM_THREADS=String(omp);
  const executable=remotePath(profile.executable,home),launcher=remotePath(profile.mpiExe,home);
  if(executable.startsWith('-')||launcher.startsWith('-'))throw Error('程序名不能以短横线开头。');
  if(!['auto','slurm','nohup'].includes(profile.scheduler||'auto'))throw Error('请选择自动、Slurm 或 nohup。');
  const files=filesOf(payload),meta=inputMeta(text)||{};
  const project=clean(meta.project||payload.project||'CP2K');
  const runType=String(meta.runType||payload.runType||'').toUpperCase();
  const live=/^(?:MD|MOLECULAR_DYNAMICS|GEO_OPT|CELL_OPT|GEOMETRY_OPTIMIZATION)$/.test(runType)?plan(text,project):null;
  return {dir:path.normalize(dir).replace(/\/$/,''),mpi,omp,vars,executable,launcher,files,meta,project,runType,live};
}
function createJobs({exec,put,profile,home}){
  const init=initialization(profile);
  const scheduler=profile.scheduler||'auto';
  const selectMode=`mode=${q(scheduler)}
if [ "$mode" = auto ]; then
  if command -v sbatch >/dev/null 2>&1 || command -v squeue >/dev/null 2>&1; then mode=slurm; else mode=nohup; fi
fi`;
  const stats=String.raw`
if [ "$mode" = slurm ]; then
  _cps_emit stats slurm
else
  _cps_emit stats nohup "$(nproc 2>/dev/null)" "$(awk '/^MemTotal:/{print $2}' /proc/meminfo)" "$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)"
fi`;
  function getStats(result){
    const [,mode,n,t,a]=result.find(row=>row[0]==='stats')||[];
    if(mode==='slurm')return {platform:'SSH · Slurm',logical:null,physical:null,sockets:null,mpi:null,omp:null,warnings:[],
      reason:'按队列分配计算节点。核数、内存和时限以所选分区为准。'};
    const gib=k=>Number(k)>0?Math.round(Number(k)/10485.76)/100:null;
    return {platform:'SSH · Linux',logical:Number(n)||null,quota:Number(n)||null,totalGiB:gib(t),availableGiB:gib(a),
      physical:null,sockets:null,mpi:1,omp:1,warnings:[],reason:'读取服务器当前可见的 CPU 和内存。共享服务器请按可用配额设置进程和线程。'};
  }
  async function resources(){
    return getStats(rows(await exec([init,emit,selectMode,stats].join('\n'))));
  }
  async function inspect(payload,report){
    const cfg=settings(profile,home,payload);
     if(payload.hosted)cfg.hosted=require('./hosted22.cjs').plan(payload);
    const {dir,mpi,omp,files,live,vars}=cfg;
    const list=[...files.keys()];
    report.dependencies=references(payload.text).map(([name,library])=>({name,library,upload:files.has(path.normalize(name))}));
    const deps=report.dependencies.filter(item=>!item.upload).map(({name,library})=>[name,library]);
    const checks=[
      init,emit,'set +u','set -e',selectMode,stats,
      `work=${q(dir)}; ancestor="$work"
while [ ! -e "$ancestor" ] && [ "$ancestor" != / ]; do ancestor=$(dirname -- "$ancestor"); done
if [ ! -d "$ancestor" ] || [ ! -w "$ancestor" ] || [ ! -x "$ancestor" ]; then _cps_emit error '工作目录或其上级目录不可写。'; fi
if [ -d "$work" ] && [ ${payload.guided?'1':'0'} = 1 ] && [ -n "$(find "$work" -mindepth 1 -maxdepth 1 -print -quit)" ]; then _cps_emit error '请为结构向导选择新的空工作目录。'; fi
if [ "$mode" = slurm ]; then required='sbatch squeue scancel'; else required='nohup setsid'; fi
for cmd in $required; do command -v "$cmd" >/dev/null 2>&1 || _cps_emit error "找不到 $cmd。请检查调度方式和环境初始化。"; done
engine=${q(cfg.executable)}
if [ -z "$engine" ]; then
  for cmd in cp2k.psmp cp2k.popt cp2k ${mpi===1?'cp2k.ssmp cp2k.sopt':''}; do
    if command -v "$cmd" >/dev/null 2>&1; then engine="$cmd"; break; fi
  done
fi
if [ -z "$engine" ] || ! type -P -- "$engine" >/dev/null 2>&1 || { [[ "$engine" == */* ]] && [ ! -f "$engine" ]; }; then
  _cps_emit error '找不到可执行的 CP2K，请设置服务器内核路径或环境初始化。'
fi
launcher=${q(cfg.launcher)}
if [ ${mpi} -gt 1 ] || [ -n "$launcher" ]; then
  if [ -z "$launcher" ]; then
    if [ "$mode" = slurm ] && command -v srun >/dev/null 2>&1; then launcher=srun
    elif command -v mpirun >/dev/null 2>&1; then launcher=mpirun; else launcher=mpiexec; fi
  fi
  command -v "$launcher" >/dev/null 2>&1 || _cps_emit error "找不到 MPI 启动器 · $launcher"
fi
_cps_emit engine "$mode" "$engine" "$launcher"
${vars.CP2K_DATA_DIR?'export CP2K_DATA_DIR='+q(vars.CP2K_DATA_DIR):''}
if [ -n "$CP2K_DATA_DIR" ] && [ ! -d "$CP2K_DATA_DIR" ]; then _cps_emit error '远程 CP2K 数据目录不存在。'; fi`
    ];
    // The per-connection reservation covers staging. Existing jobs are
    // checked against live kernel / scheduler identity, never a stale lockfile.
    checks.push(identify,slurmRead,String.raw`
if [ -d "$work" ]; then
  for pidfile in "$work"/.studio-*.pid; do
    [ -f "$pidfile" ] && [ ! -L "$pidfile" ] || continue
    read -r p ticks boot < "$pidfile" || continue
    if [[ "$p" =~ ^[0-9]+$ ]] && _cps_identify "$p" && [ "$_cps_start" = "$ticks" ] && [ "$_cps_boot" = "$boot" ]; then
      _cps_emit error '该远程工作目录已有 Studio 后台计算，请另选目录。'
      break
    fi
  done
  if [ "$mode" = slurm ] && command -v squeue >/dev/null 2>&1; then
    if jobs=$(_cps_queue '%i|%128j|%1024Z'); then
      while IFS='|' read -r jid name cwd; do
        name=$(_cps_job_name "$jid" "$name")
        if [[ "$name" =~ ^cps-[a-f0-9]{24}$ ]] && [ "$cwd" -ef "$work" ]; then
          _cps_emit error '该远程工作目录已有 Studio 队列任务，请另选目录。'
          break
        fi
      done <<< "$jobs"
    else
      _cps_emit error '无法核对 Slurm 队列，请检查连接和调度环境。'
    fi
  fi
fi`);
    for(const [i,name] of list.entries()){
      const dest=path.join(dir,name);
      checks.push(`if [ -e ${q(dest)} ] || [ -L ${q(dest)} ]; then
  if [ -f ${q(dest)} ] && [ -r ${q(dest)} ]; then _cps_emit exists ${i}; else _cps_emit error ${q('同名路径不可读 · '+name)}; fi
fi`);
    }
    for(const [name,library] of deps){
      const location=path.resolve(dir,name);
      const lib=library&&!path.isAbsolute(name);
      checks.push(`if [ ! -s ${q(location)} ] || [ ! -r ${q(location)} ]; then
  ${lib?`if [ -z "$CP2K_DATA_DIR" ]; then _cps_emit warning ${q('请核对服务器默认数据目录中是否有 '+name)}
  elif [ ! -s "$CP2K_DATA_DIR"/${q(name)} ] || [ ! -r "$CP2K_DATA_DIR"/${q(name)} ]; then _cps_emit error ${q('缺少引用文件 · '+name)}; fi`:
        `_cps_emit ${/^\s*@(?:IF|SET)/im.test(payload.text)?'warning':'error'} ${q('缺少引用文件 · '+name)}`}
fi`);
    }
    if(live)checks.push(`if [ -e ${q(path.join(dir,live.file))} ] || [ -L ${q(path.join(dir,live.file))} ]; then _cps_emit existingTrajectory; fi`);
    checks.push('exit 0');
    const result=rows(await exec(checks.join('\n'),{timeout:30000}));
    const engine=result.find(row=>row[0]==='engine');
    if(!engine)throw Error('服务器未返回可用的运行环境，请检查初始化脚本。');
    [,cfg.mode,cfg.executable,cfg.launcher]=engine;
    const {errors,warnings,details}=report;
    for(const [kind,v] of result){
      if(kind==='error')errors.push(v);
      if(kind==='warning')warnings.push(v);
      if(kind==='exists'){files.delete(list[v]);warnings.push('保留已有服务器文件 · '+list[v]);}
      if(kind==='existingTrajectory'){cfg.live=null;warnings.push('服务器上已有同名轨迹，已关闭本次自动跟随。建议改用新目录。');}
    }
    if(!cfg.live&&live==null&&cfg.runType==='MD')warnings.push('未识别到可跟随的 XYZ 位置输出，请核对轨迹设置。');
    if(mpi>1&&/\.(?:ssmp|sopt)$/i.test(cfg.executable))errors.push('串行内核只能使用 1 个 MPI 进程。');
    if(cfg.hosted){
       if(cfg.mode!=='slurm')errors.push('服务器托管需要 Slurm。');
       if([...files.keys()].some(x=>x.startsWith('studio-next/')||['studio-optimized.restart','next.inp','next.out','stage','studio-next'].includes(x)))errors.push('依赖文件与托管输出重名。');
       report.hosted={next:cfg.hosted.next,steps:cfg.hosted.steps,output:cfg.hosted.output};
       details.push('托管 · GEO_OPT 收敛后运行 '+cfg.hosted.next+' · 同一份 Slurm 资源，依次执行。');
     }
     if(cfg.mode==='slurm'){
      cfg.extra=slurmExtras(profile.extraArgs);
      for(const field of ['partition','account','walltime'])clean(profile[field]);
    }
    report.resources=getStats(result);
    if(report.resources.logical&&mpi*omp>report.resources.logical)warnings.push('MPI × OMP 高于服务器可见的逻辑处理器数。');
    details.push((cfg.mode==='slurm'?'Slurm':'nohup')+' · '+cfg.executable+' · '+mpi+' MPI × '+omp+' OMP',
      '服务器目录 · '+dir,'上传输入和 '+files.size+' 份依赖文件');
    for(const item of report.dependencies){
      item.upload=files.has(path.normalize(item.name));
      details.push((item.upload?'上传 · ':'服务器 · ')+item.name);
    }
    if(cfg.mode==='slurm')details.push([profile.partition,profile.account,profile.walltime,...cfg.extra].filter(Boolean).join(' · ')||'使用队列默认资源设置');
    return cfg;
  }
  function report(){return {errors:[],warnings:[],details:[],resources:null,dependencies:[]};}
  async function check(payload){
    const r=report();
    try{await inspect(payload,r);}catch(e){r.errors.push(e.message);}
    return r;
  }
  const staging=new Set();
  async function launch(payload){
    const dir=path.normalize(remotePath(payload.dir,home)).replace(/\/$/,'');
    if(staging.has(dir))throw Error('该工作目录有任务正在提交，请稍候。');
    staging.add(dir);
    try{return await submit(payload);}finally{staging.delete(dir);}
  }
  async function submit(payload){
    const r=report(),cfg=await inspect(payload,r);
    if(r.errors.length)throw Error(r.errors.join(' '));
    const {dir,mpi,omp,vars,files,live,project,meta,runType,mode,executable,launcher}=cfg;
    const date=Date.now(),key=randomBytes(12).toString('hex');
    const id='studio-'+date+'-'+key.slice(0,8);
    const file=name=>path.join(dir,name);
    const input=id+'.inp',output=id+'.out',stderr=id+'.launcher.log';
    const script='.'+id+'.job',state='.'+id+'.state',identity='.'+id+'.pid',stopFile='.'+id+'.cancel';
    const jobName='cps-'+key;
    const job={id,requestId:payload.requestId,profileId:profile.id,dir,file:file(output),input:file(input),stderr:file(stderr),remoteState:file(state),
      project,runType,name:output,startStep:payload.startStep??meta.startStep??0,totalSteps:payload.totalSteps??meta.totalSteps??null,
      mpi,omp,date,scheduler:mode,jobName,executable,managed:true};
    if(live)job.live=live;
     if(cfg.hosted)job.hosted={next:cfg.hosted.next,steps:cfg.hosted.steps,output:file(cfg.hosted.output)};
    const command=[executable,'-i',input,'-o',output];
    if(mpi>1||launcher)command.unshift(launcher,/^srun(?:\.|$)/.test(path.basename(launcher))?'-n':'-np',String(mpi));
    const runner=[
      '#!/bin/bash','umask 077','cd -- '+q(dir)+' || exit 113',
      `state=${q(state)}
finish(){
  ec=$?
  trap - EXIT TERM INT
  if [ -e ${q(stopFile)} ]; then result=stopped
  elif [ "$ec" -eq 0 ]; then result=completed
  else result=failed; fi
  printf '%s %s\\n' "$result" "$ec" > "$state.tmp" && mv -f -- "$state.tmp" "$state"
  exit "$ec"
}
trap finish EXIT
trap 'exit 143' TERM INT
printf 'running\\n' > "$state"`,
      mode==='nohup'?identify+`
_cps_identify "$$" && [ "$_cps_group" = "$$" ] || exit 114
printf '%s %s %s\\n' "$$" "$_cps_start" "$_cps_boot" > ${q(identity+'.tmp')} && mv -- ${q(identity+'.tmp')} ${q(identity)} || exit 115`:'',
      '(',init,'set -e','cd -- '+q(dir),
      ...Object.entries(vars).map(([k,v])=>'export '+k+'='+q(v)),
      cfg.hosted?require('./hosted22.cjs').runner(cfg.hosted,command,output,files.keys(),q):'exec '+command.map(q).join(' '),')','exit "$?"',''
    ].join('\n');
    const make=['set -e','umask 077','mkdir -p -- '+q(dir),'cd -- '+q(dir)];
    if(payload.guided)make.push(`[ -z "$(find . -mindepth 1 -maxdepth 1 -print -quit)" ] || { echo '工作目录已经被占用，请重新选择。' >&2; exit 1; }`);
    const parents=new Set();
    for(const name of [...files.keys(),...outputFolders(payload.text).map(v=>v+'/')]){
      let sub='';
      for(const part of name.split('/').slice(0,-1)){
        sub=path.join(sub,part);
        if(parents.has(sub))continue;
        parents.add(sub);
        make.push(`[ ! -L ${q('./'+sub)} ] || { echo '上传子目录含符号链接。' >&2; exit 1; }; mkdir -p -- ${q('./'+sub)}`);
      }
    }
    if(cfg.hosted){
      make.push('mkdir -- '+q(cfg.hosted.nextDir));
      for(const sub of outputFolders(cfg.hosted.second))make.push('mkdir -p -- '+q(path.join(cfg.hosted.nextDir,sub)));
    }
     await exec(make.join('\n'));
    for(const [name,data] of files)await put(file(name),data);
    await put(job.input,Buffer.from(cfg.hosted?.first||payload.text,'utf8'));
     if(cfg.hosted)await put(file(cfg.hosted.nextDir+'/next.inp'),Buffer.from(cfg.hosted.second,'utf8'));
    await put(file(script),Buffer.from(runner,'utf8'));
    let cmd;
    if(mode==='slurm'){
      const args=['sbatch','--parsable','--job-name='+jobName,'--ntasks='+mpi,'--cpus-per-task='+omp,
        '--chdir='+dir,'--output='+stderr,'--error='+stderr];
      for(const [key,arg] of [['partition','partition'],['account','account'],['walltime','time']]){
        if(String(profile[key]||'').trim())args.push('--'+arg+'='+profile[key].trim());
      }
      args.push(...cfg.extra,script);
      cmd=`submission=$(${args.map(q).join(' ')})
printf '%s\\n' "$submission" > ${q('.'+id+'.receipt')}
 _cps_emit slurm "$submission" `;
    }else{
      cmd=`nohup setsid /bin/bash ${q(script)} ${q(jobName)} </dev/null >${q(stderr)} 2>&1 &
for ((i=0;i<120;i++)); do
  if [ -s ${q(identity)} ]; then
    read -r pid start boot < ${q(identity)}
    _cps_emit nohup "$pid" "$start" "$boot"
    exit 0
  fi
  sleep 0.05
done
echo '后台进程未写入 PID，请检查工作目录和启动日志。' >&2
tail -c 800 -- ${q(stderr)} >&2 || :
exit 2`;
    }
    payload.beforeIssue?.(job);
     const response=rows(await exec([emit,'set -e','umask 077',mode==='slurm'?init:'','cd -- '+q(dir),cmd].join('\n'),{timeout:45000}));
    const row=response.find(v=>v[0]===mode);
    if(mode==='slurm'){
      const m=/^(\d+)(?:;[^\s;]+)?$/.exec(row?.[1]?.trim());
      if(!m)throw Error('未收到有效的 Slurm JobID。请先检查队列，避免重复提交。');
      job.jobId=m[1];
    }else{
      if(!row||!/^\d+$/.test(row[1])||!/^\d+$/.test(row[2])||!row[3])throw Error('未收到后台进程标识。请先检测计算，避免重复提交。');
      Object.assign(job,{pid:Number(row[1]),startTicks:row[2],bootId:row[3]});
    }
    return job;
  }
  function validate(job,stopping){
    if(!job||job.profileId!==profile.id||!path.isAbsolute(job.dir||'')||!['nohup','slurm'].includes(job.scheduler))
      throw Error('任务与当前服务器配置不匹配。');
    if(stopping&&!job.managed)throw Error('仅可停止由 Studio 提交且身份已核实的任务。');
    if(job.managed&&(!/^studio-\d+-[a-f0-9]{8}$/.test(job.id)||!/^cps-[a-f0-9]{24}$/.test(job.jobName)||
      !job.id.endsWith(job.jobName.slice(4,12))))throw Error('任务标识不完整。');
    if(job.scheduler==='slurm'){
      if(!/^\d+(?:_\d+)?$/.test(String(job.jobId)))throw Error('缺少有效的 Slurm JobID。');
    }else if(!Number.isSafeInteger(job.pid)||job.pid<2||!/^\d+$/.test(job.startTicks)||!job.bootId)
      throw Error('缺少有效的后台进程身份。');
  }
  const schedulerEnv=init?`if ! command -v squeue >/dev/null 2>&1; then
${init}
fi`:'';
  async function query(job,stopping){
    validate(job,stopping);
    const {managed,id,dir,scheduler:mode,jobName,jobId,pid}=job;
    const statePath=q(path.join(dir,'.'+id+'.state')),cancel=q(path.join(dir,'.'+id+'.cancel'));
    const code=[emit,'set +e','set +u',
      `_cps_done(){ _cps_emit state "$1" "$2"; exit 0; }`];
    if(managed)code.push(`if [ -f ${statePath} ]; then
  read -r result ec < ${statePath} || :
  case "$result" in
    completed|stopped) _cps_done "$result" ;;
    failed) _cps_done failed "$ec" ;;
  esac
fi`);
    if(mode==='nohup'){
      code.push(identify,`if _cps_identify ${pid} && [ "$_cps_start" = ${q(job.startTicks)} ] && [ "$_cps_boot" = ${q(job.bootId)} ]; then`);
      if(stopping)code.push(`  if [ "$_cps_group" != ${pid} ] || ! tr '\\0' '\\n' < /proc/${pid}/cmdline | grep -Fqx -- ${q(jobName)}; then _cps_done mismatch; fi
  (set -C; : > ${cancel}) 2>/dev/null || [ -f ${cancel} ] || exit 1
  kill -TERM -- -${pid} || exit 1
  _cps_done requested`);
      code.push('  _cps_done running','fi');
    }else{
      code.push(schedulerEnv,slurmRead,'set +e',
        `queue=$(_cps_queue '%i|%128j|%T') || exit 1
row=$(printf '%s\\n' "$queue" | awk -F'|' -v target=${q(jobId)} '$1==target {print; exit}')
if [ -n "$row" ]; then
  IFS='|' read -r number name status <<< "$row"
  name=$(_cps_job_name "$number" "$name")
  [ "$name" = ${q(jobName)} ] || _cps_done mismatch
  case "$status" in
    CANCELLED*) _cps_done stopped ;;
    COMPLETED) _cps_done completed ;;
    FAILED|TIMEOUT|NODE_FAIL|OUT_OF_MEMORY|BOOT_FAIL|DEADLINE|REVOKED) _cps_done failed "$status" ;;
  esac`);
      if(stopping)code.push(`  scancel --user="$(id -un)" --name=${q(jobName)} ${q(jobId)} || exit 1
  (set -C; : > ${cancel}) 2>/dev/null || :
  _cps_done requested`);
      code.push(`  case "$status" in PENDING|CONFIGURING|REQUEUED|REQUEUE_HOLD|RESV_DEL_HOLD|SPECIAL_EXIT) _cps_done pending "$status";; esac
  _cps_done running "$status"
fi
if command -v sacct >/dev/null 2>&1; then
  entry=$(sacct -n -P -j ${q(jobId)} -o JobIDRaw,JobName%128,State 2>/dev/null | awk -F'|' -v target=${q(jobId)} '$1==target {print;exit}')
  if [ -n "$entry" ]; then
    IFS='|' read -r number name status rest <<< "$entry"
    [ "$name" = ${q(jobName)} ] || _cps_done mismatch
    case "$status" in
      CANCELLED*) _cps_done stopped ;;
      COMPLETED) _cps_done completed ;;
      PENDING|CONFIGURING|REQUEUED) _cps_done pending "$status" ;;
      RUNNING|COMPLETING|SUSPENDED) _cps_done running "$status" ;;
      *) _cps_done failed "$status" ;;
    esac
  fi
fi`);
    }
    if(managed)code.push(`if [ -f ${cancel} ]; then _cps_done stopped; fi
if [ -r ${statePath} ]; then
  read -r result ec < ${statePath} || :
  case "$result" in completed|failed|stopped) _cps_done "$result" "$ec";; esac
fi`);
    if(job.file&&!job.hosted)code.push(`if [ -f ${q(job.file)} ] && tail -c 12288 -- ${q(job.file)} | grep -Fq 'PROGRAM ENDED AT'; then _cps_done completed; fi`);
    code.push('_cps_done missing');
    const response=rows(await exec(code.join('\n'),{timeout:25000})).find(row=>row[0]==='state');
    const [,state,extra]=response||[];
    if(state==='mismatch')throw Error('任务身份已变化，未发送停止信号。');
    if(state==='requested')return {state:'running',requested:true,details:'已发送停止请求，等待服务器确认。'};
    if(state==='missing'){
      if(stopping)throw Error('服务器上已无匹配任务，未发送停止信号。');
      if(mode==='slurm'&&managed&&Date.now()-job.date<45000)return {state:'pending',details:'等待调度器更新。'};
      return {state:'failed',details:'任务已离开队列或进程已结束，未找到正常完成记录。请核对服务器日志。'};
    }
    if(!['completed','running','pending','failed','stopped'].includes(state))throw Error('未收到有效的远程状态。');
    let details=extra||'';
    if(state==='failed'&&managed){
      const last=await exec(`if [ -f ${q(job.stderr)} ]; then tail -c 1800 -- ${q(job.stderr)}; fi`).catch(()=>null);
      details=[extra?'退出状态 · '+extra:'',last?.trim()].filter(Boolean).join('\n');
    }
    return {state,...(details?{details}:{})};
  }
  async function stop(job){
    const result=await query(job,true);
    if(!result.requested)return result;
    for(const ms of [250,600]){
      await new Promise(resolve=>setTimeout(resolve,ms));
      const next=await query(job,false);
      if(!['pending','running'].includes(next.state))return next;
    }
    return result;
  }
  async function discover(){
    // Read only this account's CP2K command lines. Do not enumerate process
    // environments, log contents or other users' scheduler entries.
    const custom=path.basename(String(profile.executable||''));
    const proc=String.raw`
_cps_file(){
  case "$1" in '') return;; /*) printf '%s' "$1";; *) printf '%s/%s' "$cwd" "$1";; esac
}
for p in /proc/[0-9]*; do
  [ -O "$p" ] || continue
  IFS= read -r comm < "$p/comm" 2>/dev/null || continue
  case "$comm" in
    [cC][pP]2[kK]|[cC][pP]2[kK][-._0-9]*) ;;
    *) [ -n "$custom" ] && [ "$comm" = "$(printf '%.15s' "$custom")" ] || continue ;;
  esac
  pid=$(basename "$p")
  _cps_identify "$pid" || continue
  cwd=$(readlink "$p/cwd") || continue
  [ -d "$cwd" ] || continue
  inp=''; output=''; want=''; skip=0
  while IFS= read -r -d '' arg; do
    if [ -n "$want" ]; then
      if [ "$want" = input ]; then inp="$arg"; else output="$arg"; fi
      want=''; continue
    fi
    case "$arg" in
      -i|-input|--input) want=input ;;
      -o|-output|--output) want=output ;;
      -i=*|-input=*|--input=*) inp=$(printf '%s' "$arg" | cut -d= -f2-) ;;
      -o=*|-output=*|--output=*) output=$(printf '%s' "$arg" | cut -d= -f2-) ;;
      -v|-h|--help|--version|--xml|--check) skip=1 ;;
      *.inp|*.restart) [ -n "$inp" ] || inp="$arg" ;;
    esac
  done < "$p/cmdline"
  [ "$skip" -eq 0 ] || continue
  if [ -z "$output" ] && [ -f "$p/fd/1" ]; then output=$(readlink "$p/fd/1"); fi
  if [ -z "$output" ]; then
    for fd in "$p"/fd/[3-9]* "$p"/fd/[12][0-9]*; do
      [ -f "$fd" ] || continue
      target=$(readlink "$fd") || continue
      case "$target" in *.out|*.log) output="$target"; break;; esac
    done
  fi
  _cps_emit proc "$pid" "$_cps_start" "$_cps_boot" "$cwd" "$comm" "$(_cps_file "$inp")" "$(_cps_file "$output")"
done 2>/dev/null
`;
    const queue=String.raw`
_cps_has_log(){
  [ -f "$1" ] && [ -r "$1" ] && head -c 65536 -- "$1" | grep -Eiq 'CP2K[|]|PROGRAM STARTED AT|SCF WAVEFUNCTION OPTIMIZATION'
}
_cps_probe_dir(){
  local d="$1" f folder first='' found='' inFile='' count=0
  [ -d "$d" ] && [ "$d" != / ] || return
  for f in "$d"/*.inp "$d"/*.in "$d"/*.restart; do
    (( ++count > 40 )) && break
    [ -f "$f" ] && [ -r "$f" ] || continue
    head -c 32768 -- "$f" | grep -Eiq '^[[:space:]]*&(GLOBAL|FORCE_EVAL|MOTION)([[:space:]]|$)' || continue
    if [ -n "$inFile" ]; then inFile=''; break; fi
    inFile="$f"
  done
  if [ -n "$inFile" ]; then
    first=$(printf '%s' "$inFile" | sed -E 's/\.(inp|in|restart)$/.out/')
    if _cps_has_log "$first"; then found="$first"; fi
  fi
  if [ -z "$found" ]; then
    count=0
    for folder in "$d" "$d"/{runtime,output,outputs,log,logs,results,run}; do
      [ -d "$folder" ] || continue
      for f in "$folder"/*.out "$folder"/*.log; do
        case "$f" in *_localLog_p[0-9]*.out|*.launcher.log) continue;; esac
        (( ++count > 64 )) && return
        _cps_has_log "$f" || continue
        if [ -n "$found" ] && [ "$found" != "$f" ]; then return; fi
        found="$f"
      done
    done
  fi
  [ -n "$found" ] || return
  local markerFile
  for markerFile in "$(dirname -- "$found")/job.id" "$d/job.id"; do
    if [ -f "$markerFile" ] && [ -r "$markerFile" ]; then
      [ "$(head -c 96 -- "$markerFile" | tr -d '[:space:]')" = "$jid" ] || return
      matched=1
    fi
  done
  if [ -n "$output" ] && [ "$found" != "$output" ]; then ambiguous=1; return; fi
  output="$found"; inp="$inFile"; rundir="$d"
}
if [ "$mode" != nohup ] && command -v squeue >/dev/null 2>&1; then
  queue=$(_cps_queue '%i|%128j|%T|%1024Z|%o|%V|%C') || exit 1
  shopt -s nullglob
  budget=48
  while IFS='|' read -r jid name status cwd cmd submitted cpus; do
    if [[ "$jid" =~ ^[0-9]+_\[[0-9,:%+-]+\]$ ]]; then
      [[ "$cwd" == /* ]] || cwd="$HOME"
      _cps_emit queue "$jid" "$name" "$status" "$cwd" "" "" "$cwd" "$submitted" "$cpus" 0 "$cmd"
      continue
    fi
    [[ "$jid" =~ ^[0-9]+(_[0-9]+)?$ ]] || continue
    [ -n "$status" ] || continue
    name=$(_cps_job_name "$jid" "$name")
    [[ "$cwd" == /* ]] || cwd="$HOME"
    rundir="$cwd"; inp=''; output=''; stdout=''; matched=0; ambiguous=0
    if [[ "$name" =~ ^cps-([a-f0-9]{8})[a-f0-9]{16}$ ]] && [ -d "$cwd" ]; then
      key=$(printf '%s' "$name" | cut -c5-12)
      set -- "$cwd"/studio-*-"$key".inp
      if [ "$#" -eq 1 ] && [ -f "$1" ]; then
        inp="$1"; output=$(printf '%s' "$inp" | sed 's/\.inp$/.out/'); matched=1
      fi
    fi
    if [ -z "$output" ] && (( budget-- > 0 )) && [[ "$status" =~ ^(RUNNING|COMPLETING|SUSPENDED)$ ]]; then
      if command -v scontrol >/dev/null 2>&1; then
        stdout=$(scontrol show job "$jid" 2>/dev/null | sed -n 's/^[[:space:]]*StdOut=//p' | head -1)
      fi
      [ -n "$stdout" ] || stdout="$cwd/slurm-$jid.out"
      if [ -f "$stdout" ] && [ -r "$stdout" ]; then
        hints=$(head -c 32768 -- "$stdout" | tr -d '\r' | sed -nE 's/^[[:space:]]*(run(ning)?|work(ing)?|output|calculation|project)[ _-]*(directory|dir|path)[[:space:]]*[:=][[:space:]]*(\/.*)/\5/ip' | head -8)
        while IFS= read -r hint; do
          [ -n "$hint" ] || continue
          _cps_probe_dir "$hint"
        done <<< "$hints"
        if [ -n "$output" ] && [[ "$stdout" =~ (^|[^0-9])$jid([^0-9]|$) ]]; then matched=1; fi
        if [ -z "$output" ] && _cps_has_log "$stdout"; then
          output="$stdout"; rundir=$(dirname -- "$stdout")
          [[ "$stdout" =~ (^|[^0-9])$jid([^0-9]|$) ]] && matched=1
          _cps_probe_dir "$rundir"
        fi
      fi
      if [ -z "$output" ] && [[ "$cmd" == /* ]] && [ -f "$cmd" ]; then
        scriptdir=$(dirname -- "$cmd")
        # Interpret simple literal cd directives as data. Never source a submission script.
        while IFS= read -r target; do
          case "$target" in /*) ;; *) target="$cwd/$target";; esac
          _cps_probe_dir "$target"
        done < <(head -c 32768 -- "$cmd" | sed -nE 's/^[[:space:]]*cd[[:space:]]+([^[:space:];&|$]+)[[:space:]]*$/\1/p' | head -6)
        if [ -z "$output" ] && [ "$scriptdir" != "$cwd" ]; then _cps_probe_dir "$scriptdir"; fi
      fi
      if [ -z "$output" ]; then _cps_probe_dir "$cwd"; fi
      if [ "$ambiguous" = 1 ]; then output=''; inp=''; matched=0; rundir="$cwd"; fi
    fi
    _cps_emit queue "$jid" "$name" "$status" "$rundir" "$inp" "$output" "$cwd" "$submitted" "$cpus" "$matched" "$cmd"
  done <<< "$queue"
fi
`;
    const script=[emit,identify,slurmRead,scheduler==='nohup'?'':schedulerEnv,'set +e','set +u',selectMode,'custom='+q(custom),
      queue,proc,'exit 0'].join('\n');
    const entries=rows(await exec(script,{timeout:30000,maxBytes:2*1024*1024}));
    const jobs=[],known=new Map();
    for(const row of entries){
      const [type,number,a,b,dir]=row;
      if(!['proc','queue'].includes(type)||!dir?.startsWith('/'))continue;
      const slurm=type==='queue';
      const [input,file]=row.slice(slurm?5:6);
      const valid=s=>s?.startsWith('/')&&!/^\/(?:sys|dev|proc)\//.test(s)&&!s.endsWith(' (deleted)')?path.normalize(s):null;
      const log=valid(file),inp=valid(input);
      const key=dir+'\0'+(log||inp||number);
      if(known.has(key)){
        const prev=known.get(key);
        if(!slurm)prev.pids.push(Number(number));
        if(!slurm||prev.jobId===number)continue;
      }
      const job={id:'external-'+type+'-'+number,profileId:profile.id,managed:false,external:true,
        scheduler:slurm?'slurm':'nohup',dir,file:log,input:inp,stderr:null,pids:slurm?[]:[Number(number)],
        name:log?path.basename(log):'',project:inp?path.basename(inp,path.extname(inp)):slurm?a:row[5],
        date:Date.now(),executable:slurm?(profile.executable||'cp2k'):row[5]};
      if(slurm)Object.assign(job,{jobId:number,jobName:a,queueState:b,submitDir:valid(row[7])||dir,submitted:row[8]||"",cpus:Number(row[9])||null,verified:row[10]==="1",command:row[11]||""});
      else Object.assign(job,{pid:Number(number),startTicks:a,bootId:b});
      known.set(key,job);jobs.push(job);
    }
    return jobs;
  }
  async function receipt(saved){
     const job={...saved},suffix=job.scheduler==='slurm'?'.receipt':'.pid';
     if(job.profileId!==profile.id||!/^studio-\d+-[a-f0-9]{8}$/.test(job.id)||!job.id.endsWith(job.jobName.slice(4,12)))
       throw Error('原提交身份不匹配。');
     const file=path.join(job.dir,'.'+job.id+suffix);
     const raw=(await exec('if [ -f '+q(file)+' ] && [ ! -L '+q(file)+' ]; then head -c 256 -- '+q(file)+'; fi')).trim();
     if(job.scheduler==='slurm'){
       const m=/^(\d+)(?:;[^\s;]+)?$/.exec(raw);
       if(!m)throw Error('待核实，尚未读取到原目录的 Slurm 回执。');
       job.jobId=m[1];
     }else{
       const m=/^(\d+) (\d+) ([\w-]+)$/.exec(raw);
       if(!m)throw Error('待核实，尚未读取到原进程启动记录。');
       Object.assign(job,{pid:Number(m[1]),startTicks:m[2],bootId:m[3]});
     }
     job.status=await query(job,false);return job;
   }
   return {check,launch,receipt,status:job=>query(job,false),stop,discover,resources};
}
module.exports={createJobs,references};
