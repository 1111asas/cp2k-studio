'use strict';
const fs=require('node:fs/promises');
const {posix,win32}=require('node:path');
const {scanLinux}=require('./discover-linux.cjs');
const {scanWindows}=require('./discover-windows.cjs');

function filesFromArgs(argv) {
  let input='',output='';
  for(let i=1;i<argv.length;i++){
    const arg=argv[i];
    if(/^--?(?:h|v|help|version|revision|xml|html-manual|check|echo)$/i.test(arg))return null;
    const m=/^--?(i(?:nput)?|o(?:utput)?)(?:=(.*))?$/i.exec(arg);
    if(m){
      const value=m[2]??argv[++i];
      if(!value||value==='-')continue;
      if(/^i/i.test(m[1]))input=value;else output=value;
    }else if(!arg.startsWith('-')&&!input)input=arg;
  }
  return {input,output};
}

// Keep the real distribution in the path, including for custom drive mounts.
// win32.resolve must never fill in a missing working directory from Studio.
function resolveFile(p,file){
  if(!file)return '';
  if(p.platform==='wsl'){
    if(!posix.isAbsolute(file)&&!p.cwd)return '';
    const abs=posix.resolve(p.cwd||'/',file);
    if(/^\/(?:dev(?!\/shm(?:\/|$))|proc|sys)(?:\/|$)/.test(abs)||/[\\\0]/.test(abs))return '';
    return '\\\\wsl.localhost\\'+p.distro+abs.replaceAll('/','\\');
  }
  if(/^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+[\\/])/i.test(file))return win32.normalize(file);
  if(p.cwd&&!/^[A-Za-z]:/.test(file))return win32.resolve(p.cwd,file);
  return '';
}

function groupProcesses(processes){
  const groups=new Map();
  for(const p of processes){
    const spec=filesFromArgs(p.argv);
    if(!spec)continue;
    const exe=win32.basename(p.exe);
    // An ordinary shell may start multiple independent copies of the same input.
    const key=JSON.stringify([p.platform,p.distro,p.launchPid?'mpi'+p.launchPid:'pid'+p.pid,
      p.cwd,p.exe,spec.input,spec.output]);
    if(!groups.has(key))groups.set(key,{p,exe,...spec,members:[]});
    groups.get(key).members.push(p);
  }
  return [...groups.values()];
}

async function readSample(file){
  // Do not negotiate a network connection from an arbitrary command line.
  if(/^\\\\/.test(file)&&!/^\\\\(?:wsl\.localhost|wsl\$)\\/i.test(file))return null;
  let fd;
  try{
    if(!(await fs.stat(file)).isFile())return null;
    fd=await fs.open(file,'r');
    const {size}=await fd.stat();
    const block=async (at,length)=>{
      const buf=Buffer.alloc(length);
      const {bytesRead}=await fd.read(buf,0,buf.length,at);
      return buf.subarray(0,bytesRead).toString('utf8');
    };
    const head=await block(0,Math.min(size,65536));
    const tail=size>65536?await block(Math.max(65536,size-32768),Math.min(size-65536,32768)):'';
    return {head,tail};
  }catch{return null;}finally{await fd?.close();}
}

async function describe(group,sample,known){
  const {p,exe,members,input,output}=group;
  const inputFile=resolveFile(p,input),outputFile=resolveFile(p,output);
  const location=p.platform==='wsl'?'WSL · '+p.distro:'Windows';
  const candidates=new Map();
  const add=(file,reason,priority)=>{
    if(!file||candidates.has(file))return;
    candidates.set(file,{file,reason,priority});
  };
  add(outputFile,'指定输出',4);
  if(!outputFile&&output&&inputFile&&!win32.isAbsolute(output)&&!win32.parse(output).root)
    add(win32.resolve(win32.dirname(inputFile),output),'输入文件同目录，需确认',0);
  for(const member of members)add(resolveFile(member,member.stdout),'标准输出',3);
  for(const member of members)for(const f of member.files||[]){
    if(/(?:localLog[_-]p\d+|[_.-]p\d+)\.out$/i.test(f))continue;
    add(resolveFile(member,f),/\.ener$/i.test(f)?'能量文件':'进程打开的输出',/\.ener$/i.test(f)?1:2);
  }
  for(const member of members)add(resolveFile(member,member.stderr),'错误输出',0);
  const logs=[];
  for(const item of [...candidates.values()].slice(0,16)){
    const {file,priority}=item;
    const data=await sample(file);
    if(!data)continue;
    const text=data.head+'\n'+data.tail;
    if(text.includes('\0'))continue;
    const marker=/\bPROGRAM STARTED AT\b|^\s*(?:GLOBAL\||CP2K\||MD(?:_PAR)?\||ENERGY\||SCF WAVEFUNCTION OPTIMIZATION|#\s*Step\s+Nr\.?\s+Time\[fs\])/im.test(text);
    if(!marker&&priority!==4)continue;
    const failed=/\[\s*ABORT\s*\]|\bMPI_ABORT\b/i.test(text);
    const ended=failed||/\bPROGRAM ENDED AT\b/i.test(text);
    const project=/^\s*GLOBAL\|\s+Project name[ \t]+([^\r\n]+)/im.exec(data.head)?.[1].trim();
    const runType=/^\s*GLOBAL\|\s+Run type[ \t]+(\w+)/im.exec(data.head)?.[1].toUpperCase();
    const inputName=/^\s*CP2K\|\s+Input file name[ \t]+([^\r\n]+)/im.exec(data.head)?.[1].trim();
    logs.push({...item,ended:ended&&!failed,failed,name:win32.basename(file),project,runType,inputName,verified:marker&&!ended&&priority>0});
    if(priority===4&&marker&&!ended)break;
  }
  logs.sort((a,b)=>Number(b.verified)-Number(a.verified)||b.priority-a.priority);
  const best=logs[0];
  const automatic=!!best?.verified&&!(logs[1]?.verified&&best.priority===logs[1].priority);
  const knownFile=best&&known.find(j=>j.file===best.file);
  const title=best?.project||knownFile?.project||(input&&win32.parse(input).name)||best?.name||exe;
  const outputs=[...new Set(members.flatMap(m=>[...(m.trajectories||[]),...(m.files||[]).filter(f=>/\.ener$/i.test(f))].map(f=>resolveFile(m,f))).filter(Boolean))];
  // A shell is a long-lived worker controlled by a client. Preserve every
  // process/log and its original scan key, even when projects share a name.
  const shellMode=p.argv.slice(1).some(arg=>/^(?:-s|--?shell)$/i.test(arg));
  return {title,exe,location,shellMode,cwd:resolveFile(p,p.cwd),inputFile,outputs,dir:p.cwd||win32.dirname(inputFile||outputFile||'').replace(/^\.$/,''),
    input:input||'',output:output||'',pids:members.map(m=>m.pid),logs,automatic,managed:!!knownFile};
}

async function discover(settings={},scanners=[scanWindows,scanLinux],sample=readSample){
  const scans=await Promise.allSettled(scanners.map(scan=>Promise.resolve().then(()=>scan({executable:settings.executable}))));
  const processes=[],warnings=[];
  for(const [i,r] of scans.entries()){
    if(r.status==='rejected'){warnings.push((i?'WSL':'Windows')+' 进程检测失败。');continue;}
    processes.push(...r.value.processes);
    warnings.push(...r.value.warnings);
  }
  const jobs=await Promise.all(groupProcesses(processes).map(g=>describe(g,sample,settings.jobs||[])));
  return {jobs,warnings};
}
module.exports={discover,groupProcesses,filesFromArgs,resolveFile};
