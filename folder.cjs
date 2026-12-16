'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {kindOf,describe}=require('./documents.cjs');

// Discovery is scoped to the chosen folder and nearby run/output folders.
// Never follow symlinks or paths referenced by the input for file access.
const outputDir=/^(?:run|runtime|log[s]?|out(?:put)?s?|results?|traj(?:ector(?:y|ies))?|data|print|md|files?)$/i;
const omitDir=/^(?:node_modules|__pycache__|cmakefiles|checkpoint[s]?|backups?|build|vendor|src|bin|lib|include|trash|venv|dist)$/i;
const extra=/^(?:.*[-_.])?(?:launcher|runner|checkpoints?|submit|queue|slurm|build|compiler|mpirun|mpiexec|stderr|stdout[-_]err|localLog[_-]?p\d+|rank[-_.]?\d+|p\d+)(?:[-_.]\d+)?\.(?:log|err|out)$/i;
const nonPositions=/(?:^|[._-])(?:mot(?:ion)?[_-]?)?(?:forces?|frc|vel(?:ocities|ocity|s)?|gradients?|stress|momenta|vibrations?|modes?|veloc|accel|wannier|centers?|dipoles?)(?:[-_.]|$)/i;
const xyz=/\.(?:(?:ext)?xyz|pdb)$/i;
const generic=/^(?:cp2k(?:\.[ps](?:smp|opt))?|run|md|input|output|main|log|job|stdout|traj(?:ectory)?|coord(?:inates?)?|pos(?:itions?)?|energy|energies|simulation|structure)$/i;
const number=s=>Number(String(s).replace(/[dD]/,'e'));
const diagonal=v=>v.map((x,i)=>[0,1,2].map(j=>i===j?x:0));
const numericTriple=a=>a?.length===3&&a.every(Number.isFinite);
const clean=s=>s.trim().replace(/^(['"])(.*)\1$/,'$2');
const key=s=>String(s||'').toLowerCase().trim();
const stem=name=>path.parse(name).name;
const trajectoryStem=name=>stem(name).replace(/(?:^|[-_.])(?:pos(?:itions?)?|traj(?:ectory)?|coords?)(?:[-_.]\d+)?$/i,'');
function validVectors(v){
  if(!Array.isArray(v)||v.length!==3||![0,1,2].every(i=>numericTriple(v[i])))return false;
  const [a,b,c]=v;
  return Math.abs(a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]))>1e-12;
}
function basis(abc,angles){
  if(!numericTriple(abc)||abc.some(v=>v<=0))return null;
  if(!angles||angles.every(x=>x===90))return diagonal(abc);
  if(!numericTriple(angles)||angles.some(x=>x<=0||x>=180))return null;
  const [a,b,c]=abc,[al,be,ga]=angles.map(deg=>deg*Math.PI/180);
  const x=Math.cos(be),y=(Math.cos(al)-x*Math.cos(ga))/Math.sin(ga),z=1-x*x-y*y;
  return z>0?[[a,0,0],[b*Math.cos(ga),b*Math.sin(ga),0],[c*x,c*y,c*Math.sqrt(z)]]:null;
}
function triple(value,angle=false){
  const m=/^(?:\[([^\]]+)\]\s*)?(.+)$/.exec(value);
  if(!m)return null;
  const unit=key(m[1]);
  const scale=angle?({'':1,deg:1,degree:1,rad:180/Math.PI})[unit]:
    ({'':1,angstrom:1,ang:1,bohr:0.529177210903,'a.u.':0.529177210903,nm:10,pm:0.01})[unit];
  const row=m[2].trim().split(/\s+/).map(x=>number(x)*scale);
  return numericTriple(row)?row:null;
}
function inputMeta(text){
  if(!/^\s*&(GLOBAL|FORCE_EVAL|MOTION|SUBSYS|CELL)\b/im.test(text))return null;
  const stack=[],out={},vec=[];
  let abc,angles,repeat,foundCell=false,unresolved=false;
  for(const line of text.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const s=line.replace(/(?:\s|^)[!#].*$/,'').trim();
    if(!s)continue;
    const sec=/^&(\w+)/.exec(s);
    if(sec){
      const tag=sec[1].toUpperCase();
      if(tag==='TRAJECTORY'&&stack.includes('MOTION')&&/^&TRAJECTORY\s+(?:OFF|FALSE|F)\b/i.test(s))out.noTrajectory=true;
      if(tag==='ENERGY'&&stack.includes('MOTION')&&/^&ENERGY\s+(?:OFF|FALSE|F)\b/i.test(s))out.noEnergy=true;
      if(tag==='END'){
        if(stack.at(-1)==='CELL'&&(!stack.at(-2)||stack.at(-2)==='SUBSYS'))foundCell=true;
        stack.pop();
      }else stack.push(tag);
      continue;
    }
    const part=stack.at(-1),parent=stack.at(-2);
    const field=/^(\w+)\s+(.+)$/.exec(s);
    if(!field)continue;
    const k=field[1].toUpperCase(),raw=field[2].trim(),v=clean(raw);
    if(part==='GLOBAL'&&/^(?:PROJECT|PROJECT_NAME)$/.test(k)&&!v.includes('$'))out.project=v;
    if(part==='GLOBAL'&&k==='RUN_TYPE')out.runType=v.toUpperCase();
    if(part==='TOPOLOGY'&&k==='COORD_FILE_NAME'&&!v.includes('$'))out.coordFile=v;
    if(part==='TRAJECTORY'&&stack.includes('MOTION')&&k==='FORMAT')out.trajFormat=v.toUpperCase();
    if(part==='MD'&&parent==='MOTION'&&/^\d+$/.test(v)){
      if(k==='STEPS'&&+v>0)out.totalSteps=+v;
      if(k==='STEP_START_VAL')out.startStep=+v;
    }
    if(part==='CELL'&&(!parent||parent==='SUBSYS')&&!foundCell){
      if(k==='ABC')abc=triple(v);
      if(/^[ABC]$/.test(k))vec['ABC'.indexOf(k)]=triple(v);
      if(k==='ALPHA_BETA_GAMMA'){angles=triple(v,true);if(!angles)unresolved=true;}
      if(k==='MULTIPLE_UNIT_CELL'){repeat=triple(v);if(!repeat?.every(x=>Number.isInteger(x)&&x>0))unresolved=true;}
      if(k==='PERIODIC'&&/^(?:XYZ|XY|XZ|YZ|X|Y|Z|NONE)$/i.test(v))out.periodic=v.toUpperCase()==='NONE'?'':v.toUpperCase();
    }
    if(k==='FILENAME'&&!v.includes('$')){
      const name=clean(v.replace(/^=\s*/,'')).replaceAll('\\','/');
      if(part==='TRAJECTORY'&&stack.includes('MOTION'))out.trajFile=name;
      if(part==='ENERGY'&&stack.includes('MOTION'))out.energyFile=name;
    }
  }
  let vectors=validVectors(vec)?vec:basis(abc,angles);
  if(vectors&&repeat&&!unresolved)vectors=vectors.map((row,d)=>row.map(x=>x*repeat[d]));
  if(!unresolved&&validVectors(vectors))out.vectors=vectors;
  return out;
}
function logMeta(text){
  if(text.includes('\0'))return null;
  const isEnergy=/^\s*#\s*Step\s+Nr\.?\s+Time\[fs\].*(?:Temp\[K\]|Pot\.)/im.test(text);
  if(!isEnergy&&!/(?:\bPROGRAM STARTED AT\b|^\s*(?:CP2K|GLOBAL|MD_PAR|MD|ENERGY|SCF|GEO_OPT)\||^\s*SCF WAVEFUNCTION OPTIMIZATION)/im.test(text))return null;
  const project=/^\s*GLOBAL\|\s+Project name[ \t]+([^\r\n]+)/im.exec(text)?.[1]?.trim();
  const totalSteps=Number(/^\s*MD_PAR\|\s+Number of time steps\s+(\d+)/im.exec(text)?.[1])||null;
  return {project,totalSteps,isEnergy};
}
async function sample(file,bytes,tail=false){
  let fd;
  try{
    fd=await fs.open(file,'r');
    const {size}=await fd.stat(),n=Math.min(size,bytes);
    if(!n)return '';
    const block=async(start,n)=>{
      const buf=Buffer.alloc(n),{bytesRead}=await fd.read(buf,0,n,start);
      return buf.subarray(0,bytesRead).toString('utf8');
    };
    const head=await block(0,n);
    return tail&&size>n?head+'\n'+await block(Math.max(n,size-16384),Math.min(size-n,16384)):head;
  }finally{await fd?.close();}
}
async function classify(rec,readSample=sample){
  const {name,file,kind}=rec;
  let meta,role;
  if(kind==='input'){
    meta=inputMeta(await readSample(file,512*1024));role='input';
  }else if(kind==='log'){
    meta=logMeta(await readSample(file,96*1024,true));role=meta?.isEnergy?'energy':'log';
  }else if(kind==='data'&&xyz.test(name)){
    const head=await readSample(file,8192);
    const matches=/\.pdb$/i.test(name)?/^(?:ATOM  |HETATM)/m.test(head):/^\s*[1-9]\d*[ \t]*\r?\n[^\n]*\n\s*\S+\s+[-+.\d]/.test(head);
    if(!matches||head.includes('\0'))return null;
    role='trajectory';meta={};
  }
  if(!meta)return null;
  const prefix=role==='trajectory'?trajectoryStem(name):role==='energy'?stem(name).replace(/[-_.]\d+$/,''):stem(name);
  return {...rec,role,...meta,prefix,stem:key(prefix)};
}
function score(a,b,allowGeneric=true){
  if(!a||!b)return 0;
  const x=key(a.project),y=key(b.project),p=a.stem,q=b.stem;
  const ref=b.role==='trajectory'?a.trajFile:b.role==='energy'?a.energyFile:null;
  if(ref&&key(path.resolve(a.dir,ref))===key(b.file))return 110;
  if(x&&y&&x!==y)return 0;
  if(p&&q&&p===q)return 95;
  if(y&&p===y||x&&q===x)return 90;
  if(x&&x===y)return 85;
  if(!p||!q||generic.test(p)||generic.test(q))return allowGeneric?15:0;
  return 0;
}
function ties(items,rate){
  let best=0,out=[];
  for(const item of items){
    const n=rate(item);
    if(n>best){best=n;out=[item];}
    else if(n===best&&n>0)out.push(item);
  }
  return out;
}
function buildJobs(dir,records,warnings){
  const byRole=role=>records.filter(r=>r.role===role);
  const logs=byRole('log'),energies=byRole('energy'),trajectories=byRole('trajectory');
  const inputs=byRole('input');
  const paired=new Set(),jobs=[];
  const unique=(items,rate)=>{
    const choices=ties(items,rate);
    return choices.length===1?choices[0]:null;
  };
  function attach({log=null,input=null,trajectory=null,energy=null}){
    const main=log||energy,files=[...new Set([main,trajectory,input,energy].filter(Boolean))];
    if(!files.length)return;
    for(const r of files)paired.add(r);
    const v=input?.vectors||null;
    const cell=v&&v.every((row,i)=>row.every((x,j)=>i===j?x>0:Math.abs(x)<1e-10))?v.map((r,i)=>r[i]):null;
    const title=main?.project||input?.project||[main,trajectory,input].find(a=>a?.stem&&!generic.test(a.stem))?.prefix||path.basename(dir);
    jobs.push({title,dir,files:files.map(r=>describe(r.file,r.kind)),log:main?.file||null,trajectory:trajectory?.file||null,
      input:input?.file||null,cell,vectors:v,periodic:input?.periodic??null,startStep:input?.startStep??null,
      totalSteps:input?.totalSteps??main?.totalSteps??null,hint:files.map(r=>path.relative(dir,r.file)).join(' · ')});
  }
  function addWithTrajectories(log,input,energy,uniqueAnchor){
    const match=t=>{
      const n=Math.max(score(log,t,uniqueAnchor),score(input,t,uniqueAnchor),score(energy,t,uniqueAnchor));
      if(n===15&&(logs.length>1||energies.length>1))return 0;
      return n;
    };
    const choices=ties(trajectories,match);
    if(!choices.length){attach({log,input,energy});return;}
    if(choices.length>1)warnings.push(path.basename(dir)+' 有多个可能的位置轨迹，请按文件名选择。');
    for(const trajectory of choices)attach({log,input,energy,trajectory});
  }
  for(const log of logs){
    const input=unique(inputs,i=>score(log,i,logs.length===1&&inputs.length===1));
    const energy=unique(energies,e=>Math.max(score(log,e,logs.length===1),score(input,e,logs.length===1)));
    addWithTrajectories(log,input,energy,logs.length===1&&inputs.length<=1);
  }
  for(const energy of energies.filter(r=>!paired.has(r))){
    const input=unique(inputs,i=>score(energy,i,!logs.length&&energies.length===1));
    addWithTrajectories(null,input,energy,!logs.length&&energies.length===1);
  }
  for(const input of inputs.filter(r=>!paired.has(r)&&!(/\.restart$/i.test(r.name)&&logs.length))){
    const matches=trajectories.filter(r=>!paired.has(r)&&score(input,r,inputs.length===1&&!logs.length));
    if(matches.length>1)warnings.push(path.basename(dir)+' 有多个可能的位置轨迹，请按文件名选择。');
    if(!matches.length)attach({input});
    else for(const trajectory of matches)attach({input,trajectory});
  }
  for(const trajectory of trajectories.filter(r=>!paired.has(r)))attach({trajectory});
  return jobs;
}
async function scanFolder(dir,{readDir,readSample}={}){
  if(!path.isAbsolute(dir))throw Error('请选择计算目录。');
  dir=path.normalize(dir);
  const warnings=[],groups=new Map(),limit={dirs:180,files:900};
  let limited=false,unreadable=0;
  async function walk(folder,depth,owner){
    if(--limit.dirs<0){limited=true;return;}
    let list;
    try{list=await (readDir?readDir(folder):fs.readdir(folder,{withFileTypes:true}));}
    catch(e){if(!depth)throw e;unreadable++;return;}
    const files=[],children=[];
    for(const entry of list){
      const name=entry.name;
      if(name.startsWith('.')||entry.isSymbolicLink())continue;
      if(entry.isDirectory()){
        if(!omitDir.test(name)&&(depth<1||depth<3&&outputDir.test(name)))children.push(name);
        continue;
      }
      if(!entry.isFile()||extra.test(name)||xyz.test(name)&&nonPositions.test(name))continue;
      const kind=kindOf(name);
      if(kind==='log'&&/\.err$/i.test(name)||kind==='input'&&/\.inc$/i.test(name))continue;
      if(kind!=='input'&&kind!=='log'&&!(kind==='data'&&xyz.test(name)))continue;
      if(--limit.files<0){limited=true;continue;}
      files.push(describe(path.join(folder,name),kind));
    }
    const found=[];
    for(let i=0;i<files.length;i+=6){
      const batch=await Promise.all(files.slice(i,i+6).map(f=>classify(f,readSample).catch(()=>{unreadable++;return null;})));
      found.push(...batch.filter(Boolean));
    }
    const hasInput=found.some(r=>r.role==='input'&&!/\.restart$/i.test(r.name));
    const base=!owner||hasInput||!outputDir.test(path.basename(folder))?folder:owner;
    if(found.length){
      if(!groups.has(base))groups.set(base,[]);
      groups.get(base).push(...found);
    }
    for(const name of children){if(limit.dirs<=0||limit.files<=0){limited=true;break;}await walk(path.join(folder,name),depth+1,base);}
  }
  await walk(dir,0,null);
  if(limited)warnings.push('目录较大，本次只读取部分文件。请选择更具体的计算目录。');
  if(unreadable)warnings.push('有 '+unreadable+' 个目录或文件暂时无法读取。');
  const jobs=[...groups].flatMap(([base,records])=>buildJobs(base,records,warnings));
  jobs.sort((a,b)=>Number(!!b.log)+Number(!!b.trajectory)-Number(!!a.log)-Number(!!a.trajectory)||a.dir.localeCompare(b.dir,undefined,{numeric:true}));
  return {jobs,warnings:[...new Set(warnings)]};
}
module.exports={scanFolder,inputMeta,nonPositions,sample};

