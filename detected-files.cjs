// SPDX-License-Identifier: GPL-2.0-or-later
// Attach a read-only view to one log identified by the process scan. Keep the
// user's input editor, project membership and Studio's managed-job list intact.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const Discovery=require('./discovery.cjs'),Live=require('./live-trajectory.cjs');
const {describe}=require('./documents.cjs');
const {inputMeta,nonPositions,sample}=require('./folder.cjs');
const Data=require('./domain/imports.js'),Inputs=require('./domain/inputs.js');
const clean=s=>s?.trim().replace(/^(['"])(.*)\1$/,'$2');
const number=s=>Number(s?.replace(/[dD]/,'e'));
const xyzFile=file=>/\.(?:ext)?xyz$/i.test(file)&&!nonPositions.test(path.basename(file));
const localPath=file=>file&&path.isAbsolute(file)&&(!/^\\\\/.test(file)||/^\\\\(?:wsl\.localhost|wsl\$)\\/i.test(file));
const under=(dir,file)=>{
  const rel=path.relative(dir,file);
  return !!rel&&!path.isAbsolute(rel)&&!rel.split(path.sep).includes('..');
};
async function regular(file){
  if(!localPath(file))return null;
  try{const st=await fs.lstat(file);return st.isFile()?st:null;}catch{return null;}
}
function resolveLocal(dir,name){
  if(!dir||!name||/[\0$]/.test(name))return '';
  let target=name;
  const wsl=/^\\\\(?:wsl\.localhost|wsl\$)\\[^\\]+/i.exec(dir);
  if(wsl&&name.startsWith('/'))target=wsl[0]+name.replaceAll('/','\\');
  const file=path.resolve(dir,target);
  return under(dir,file)?file:'';
}
function elementMap(text){
  try{return Object.fromEntries(Inputs.kinds(text).map(k=>[k.name,clean(k.element)]).filter(([k,v])=>v&&k!==v&&/^[A-Za-z]{1,2}$/.test(v)));}
  catch{return {};}
}
function inlineXYZ(text,meta,typeMap){
  // An incomplete/include-based block must not turn into a partly drawn model.
  const blocks=[...text.matchAll(/^\s*&COORD\b[^\r\n]*\r?\n([\s\S]*?)^\s*&END(?:[ \t]+COORD)?[ \t]*(?:[#!].*)?$/gim)];
  if(blocks.length!==1||/^\s*(?:&CENTER_COORDINATES\b|MULTIPLE_UNIT_CELL\s+(?!1\s+1\s+1\s*(?:[#!].*)?$))/im.test(text))return null;
  let scaled=false,scale=1;
  const rows=[];
  for(const line of blocks[0][1].split(/\r?\n/)){
    const s=line.replace(/(?:^|\s)[!#].*$/,'').trim();
    if(!s)continue;
    const [kind,...v]=s.split(/\s+/);
    if(/^UNIT$/i.test(kind)){
      scale=({angstrom:1,ang:1,bohr:.529177210903,'a.u.':.529177210903,au:.529177210903,nm:10,pm:.01})[clean(v[0])?.replace(/^\[|\]$/g,'').toLowerCase()];
      if(!Number.isFinite(scale))return null;
    }else if(/^SCALED$/i.test(kind)){
      if(v.length&&!/^(?:\.?(?:T|F|TRUE|FALSE)\.?|YES|NO|ON|OFF|0|1)$/i.test(v[0]))return null;
      scaled=!v.length||/^(?:\.?(?:T|TRUE)\.?|YES|ON|1)$/i.test(v[0]);
    }else{
      const r=v.slice(0,3).map(number);
      if(r.length!==3||r.some(x=>!Number.isFinite(x)))return null;
      const k=clean(kind);
      rows.push([Object.hasOwn(typeMap,k)?typeMap[k]:k,r]);
    }
  }
  if(!rows.length||scaled&&!meta.vectors)return null;
  return rows.length+'\nCP2K input\n'+rows.map(([el,r])=>{
    const pos=scaled?[0,1,2].map(j=>r.reduce((t,x,k)=>t+x*meta.vectors[k][j],0)):r.map(x=>x*scale);
    return el+' '+pos.join(' ');
  }).join('\n')+'\n';
}
function printedXYZ(head){
  const count=Number(/^\s*-\s*Atoms:\s*(\d+)\s*$/im.exec(head)?.[1]);
  const block=head.split(/ATOMIC COORDINATES IN ANGSTROM/i)[1];
  if(!count||!block)return null;
  const rows=[];
  for(const line of block.split(/\r?\n/)){
    const a=line.trim().split(/\s+/);
    if(!rows.length&&(!line.trim()||a[0]==='Atom'))continue;
    if(+a[0]!==rows.length+1||!/^[A-Za-z]{1,2}$/.test(a[2])||a.length<7)break;
    const r=a.slice(4,7).map(number);
    if(!r.every(Number.isFinite))break;
    rows.push(a[2]+' '+r.join(' '));
    if(rows.length===count)return count+'\nCP2K printed coordinates\n'+rows.join('\n')+'\n';
  }
  return null;
}
async function readInput(job,log,dir){
  const explicit=localPath(job.inputFile)?job.inputFile:null;
  // Prefer the process argv. A guessed input without an exact project match
  // is unsafe in directories shared by several jobs.
  const hinted=job.input||log.inputName;
  const guesses=hinted?[resolveLocal(dir,hinted)]:[resolveLocal(dir,'input.inp'),resolveLocal(dir,log.project&&log.project+'.inp')];
  for(const file of explicit?[explicit]:guesses){
    if(!file||!/\.(?:inp|in|restart|inc)$/i.test(file)&&!explicit)continue;
    const s=await regular(file);if(!s||s.size>12*1024**2)continue;
    const text=await fs.readFile(file,'utf8'),meta=inputMeta(text);
    if(!meta||text.includes('\0'))continue;
    if(log.project&&meta.project&&meta.project!==log.project)continue;
    if(!explicit&&!hinted&&(!log.project||meta.project!==log.project))continue;
    if(meta.runType&&log.runType&&meta.runType!==log.runType)continue;
    return {file,text,meta};
  }
  return null;
}
async function initialModel(input,log,dir,display){
  let file=input?.file,xyz,origin='输入结构';
  if(input){
    xyz=inlineXYZ(input.text,input.meta,display.typeMap);
    if(!xyz&&input.meta.coordFile){
      const ext=resolveLocal(dir,input.meta.coordFile),s=await regular(ext);
      if(s&&s.size<=12*1024**2&&(xyzFile(ext)||/\.pdb$/i.test(ext))){
        // A file still being written can fail parsing. Try the printed geometry below.
        const parsed=await fs.readFile(ext,'utf8').then(text=>Data.read(text,{name:path.basename(ext),typeMap:display.typeMap})).catch(()=>null);
        if(parsed?.kind==='structure'&&parsed.totalFrames===1){
          file=ext;xyz=parsed.xyz;
          if(!display.vectors&&parsed.vectors)display={...display,vectors:parsed.vectors,periodic:parsed.periodic};
        }
      }
    }
  }
  if(!xyz&&!/\.ener$/i.test(log.file)){
    xyz=printedXYZ(await sample(log.file,512*1024));file=log.file;origin='日志起始结构';
  }
  if(!xyz)return null;
  const data=Data.read(xyz,{format:'xyz'});
  return {...describe(file),text:data.xyz,origin,atoms:data.atoms,display};
}
function candidates(dir,job,log,meta,role){
  const traj=role==='trajectory',direct=traj?meta.trajFile:meta.energyFile;
  const valid=f=>f&&(traj?xyzFile(f):/\.ener$/i.test(f));
  const open=[...new Set((job.outputs||[]).filter(f=>localPath(f)&&valid(f)))];
  if(traj&&(meta.noTrajectory||meta.trajFormat&&!/^(?:XYZ|XMOL|EXTXYZ)$/.test(meta.trajFormat))||!traj&&meta.noEnergy)return [];
  const project=log.project||meta.project;
  const files=[];
  if(direct){
    const f=resolveLocal(dir,direct);
    if(valid(f))files.push(f);
    if(f&&project&&!/[\\/]/.test(project)&&!path.extname(f)){
      const expanded=path.join(path.dirname(f),project+'-'+path.basename(f)+(traj?'-1.xyz':'-1.ener'));
      if(valid(expanded))files.push(expanded);
    }
    if(files.length)return files;
  }
  if(open.length===1)return open;
  if(!project||/[\\/:]/.test(project))return [];
  const standard=project+(traj?'-pos-1.xyz':'-1.ener');
  const paths=[dir,path.dirname(log.file),path.join(dir,'runtime')];
  for(const d of new Set(paths))if(localPath(d)&&valid(standard))files.push(path.join(d,standard));
  return [...new Set(files)];
}
async function matchingFile(files,atoms){
  const found=[];
  for(const file of files){
    const s=await regular(file);if(!s?.size)continue;
    const head=await sample(file,2048).catch(()=>'');
    if(/\.ener$/i.test(file)){
      if(!/^\s*#\s*Step\s+Nr\.?\s+Time\[fs\]/im.test(head))continue;
    }else{
      const count=Number(head.split(/\r?\n/,1)[0].trim());
      if(!Number.isSafeInteger(count)||count<1||atoms&&count!==atoms)continue;
    }
    found.push(file);
  }
  return found.length===1?found[0]:null;
}
async function inspect(job,log){
  const dir=localPath(job.cwd)?job.cwd:localPath(job.dir)?job.dir:path.dirname(log.file);
  const input=await readInput(job,log,dir).catch(()=>null);
  const meta=input?.meta||{},typeMap=elementMap(input?.text||'');
  const display={vectors:meta.vectors,periodic:meta.periodic??(meta.vectors?'XYZ':''),wrap:false,typeMap};
  const model=await initialModel(input,log,dir,display).catch(()=>null);
  const runType=log.runType||meta.runType;
  const moving=runType?['MD','GEO_OPT','CELL_OPT'].includes(runType):!!(meta.trajFile||job.outputs?.some(xyzFile)||log.project);
  const positions=moving?candidates(dir,job,log,meta,'trajectory'):[];
  const energies=moving&&!/\.ener$/i.test(log.file)?candidates(dir,job,log,meta,'energy'):[];
  const [trajectory,energy]=await Promise.all([matchingFile(positions,model?.atoms),matchingFile(energies)]);
  const files=[{...describe(log.file,'log'),role:'log'}];
  if(input)files.push({...describe(input.file,'input'),role:'input'});
  if(model&&model.file!==input?.file&&model.file!==log.file)files.push({...describe(model.file,'data'),role:'structure'});
  if(trajectory)files.push({...describe(trajectory,'data'),role:'trajectory'});
  if(energy)files.push({...describe(energy,'log'),role:'energy'});
  const related={files,runType,dir,project:log.project||meta.project,input:input?.file,energy,trajectory,startStep:meta.startStep,totalSteps:meta.totalSteps};
  if(!model&&!trajectory){
    related.note=!input?'未匹配到当前计算的输入文件，日志开头也没有完整坐标。':
      meta.coordFile?'未能读取输入指定的单帧结构 '+path.basename(meta.coordFile)+'，日志开头也没有完整坐标。':
      '未从输入文件或日志开头读到完整坐标。';
    related.note+=' 可重新检测或手动关联结构。';
  }
  const track={file:log.file,display,positions,energies,energy,trajectory,atoms:model?.atoms};
  // Use the exact text that was checked against the log, even if the file
  // is edited later. Never include this snapshot in MCP responses.
  const inputSnapshot=input?{name:path.basename(input.file),text:input.text}:null;
  return {related,track,model,inputSnapshot};
}
async function follow(track,indexes,allowed,version){
  if(!track)return null;
  const {display,positions,energies,atoms}=track;
  const result={};
  if(!track.energy&&energies.length){
    const energy=await matchingFile(energies);
    if(energy){allowed.add(energy);track.energy=energy;result.energy={...describe(energy,'log'),role:'energy'};}
  }
  if(!track.trajectory&&positions.length)track.trajectory=await matchingFile(positions,atoms);
  const file=track.trajectory;
  if(file){
    const update=await Live.follow({dir:path.dirname(file),live:{file:path.basename(file),display}},indexes,allowed,version);
    if(update){
      if(atoms&&Number(update.text.split(/\r?\n/,1)[0])!==atoms)throw Error('位置轨迹与输入的原子数不同，请手动关联。');
      Object.assign(result,update);
    }
  }
  return Object.keys(result).length?result:null;
}
function registerDetected({handler,allowed,indexes,openFile,getPrefs,scan,enriched}){
  let detected=[],scanning,next=0;
  const tracks=new Map();
  handler('discover',async()=>{
    if(scanning)return scanning;
    scanning=(typeof scan==="function"?scan():Discovery.discover(getPrefs())).then(result=>{
      detected=result.jobs;
      for(const job of detected)job.scanKey=++next;
      return result;
    }).finally(()=>{scanning=null;});
    return scanning;
  });
  handler('attachLog',async(file,scanKey)=>{
    const job=detected.find(j=>j.scanKey===scanKey&&j.logs.some(l=>l.file===file));
    if(!job)throw Error('检测结果已更新，请重新检测计算。');
    const opened=await openFile('log',file),log=job.logs.find(l=>l.file===file);
    const {related,track,model,inputSnapshot}=await inspect(job,log);
    enriched?.(file,related);
    for(const r of related.files)allowed.add(r.file);
    const live=track.positions.length||track.energies.length?++next:null;
    if(live){tracks.set(live,track);if(tracks.size>16)tracks.delete(tracks.keys().next().value);}
    return {...opened,related,live,model,inputSnapshot};
  });
  handler('watchTrajectory',(file,version,token)=>{
    if(token!=null){
      const track=tracks.get(token);return track?.file===file?follow(track,indexes,allowed,version):null;
    }
    return Live.follow(getPrefs().jobs?.find(j=>j.file===file),indexes,allowed,version);
  });
}
module.exports={registerDetected,inspect,follow,inlineXYZ,printedXYZ};
