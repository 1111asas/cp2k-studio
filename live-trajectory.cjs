'use strict';
const path=require('node:path'),fs=require('node:fs/promises');
const {inputMeta,nonPositions}=require('./folder.cjs');
const {build}=require('./xyz-index.cjs');

// Preserve the distinction between "FILENAME =exact.xyz" and CP2K's filename
// prefixes, which inputMeta normalizes for directory matching.
function positionName(text,project){
  const blocks=[];
  let seen=false,name='';
  for(const line of text.split(/\r?\n/)){
    const s=line.replace(/(?:\s|^)[!#].*$/,'').trim();
    const section=/^&(\w+)/.exec(s)?.[1].toUpperCase();
    if(section){
      if(section==='END')blocks.pop();else blocks.push(section);
      if(section==='TRAJECTORY'&&blocks.join('/')==='MOTION/PRINT/TRAJECTORY'){
        if(seen||/^&TRAJECTORY\s+(?:OFF|\.?FALSE\.?|F|0)(?:\s|$)/i.test(s))return null;
        seen=true;
      }
      continue;
    }
    if(blocks.at(-1)!=='TRAJECTORY'||blocks.join('/')!=='MOTION/PRINT/TRAJECTORY')continue;
    if(s.startsWith('@'))return null;
    if(/^FILENAME\b/i.test(s)){
      if(name)return null;
      name=s.slice(8).trim().replace(/^(['"])(.*)\1$/,'$2');
      if(!name||name.includes('$')||name==='__STD_OUT__')return null;
    }
    if(/^COMMON_ITERATION_LEVELS\b/i.test(s))return null;
  }
  if(name.startsWith('='))return name.slice(1).trim().replace(/^(['"])(.*)\1$/,'$2');
  const stem=!name?project:name.endsWith('/')?name+project:name.includes('/')?name:project+'-'+name;
  return stem+'-pos-1.xyz';
}
// Only follow positions requested by a new Studio dynamics or optimization job. No directory search.
function plan(text,project){
  const meta=inputMeta(text);
  if(!meta||meta.noTrajectory||meta.runType&&!['MD','MOLECULAR_DYNAMICS','GEO_OPT','GEOMETRY_OPTIMIZATION','CELL_OPT','CELL_OPTIMIZATION'].includes(meta.runType)||
     meta.trajFormat&&!['XYZ','XMOL','EXTXYZ'].includes(meta.trajFormat))return null;
  if(!project||/[\\/:$]/.test(project)||/^\s*(?:PROJECT(?:_NAME)?|RUN_TYPE)\s+.*\$/im.test(text))return null;
  const file=positionName(text,project)?.replace(/^\.\//,'');
  if(!file||!/\.(?:ext)?xyz$/i.test(file)||/[\\:$]/.test(file)||file.split('/').some(s=>!s||s==='..'||s==='.')||
     meta.trajFile&&nonPositions.test(path.basename(file)))return null;
  return {file,display:{vectors:meta.vectors,periodic:meta.periodic||'',wrap:false}};
}
async function safeParents(dir,file){
  for(const part of file.split('/').slice(0,-1)){
    dir=path.join(dir,part);
    if(!(await fs.lstat(dir)).isDirectory())return false;
  }
  return true;
}
// Check before spawning: a short MD may have written its first frame by the
// time the launcher returns. Existing streams belong to earlier calculations.
async function prepare(dir,text,project){
  const live=plan(text,project);
  if(!live)return {};
  try{
    if(!await safeParents(dir,live.file))return {warning:'轨迹目录含链接或非目录项，已关闭自动跟踪。'};
    await fs.lstat(path.join(dir,live.file));
    return {warning:'已有同名位置轨迹 '+live.file+'，本次不自动跟踪。建议另选工作目录。'};
  }catch(e){
    return e.code==='ENOENT'?{live}:{warning:'无法核对位置轨迹路径，本次不自动跟踪。'};
  }
}
async function follow(job,indexes,allowed,lastVersion){
  if(!job?.live)return null;
  const file=path.resolve(job.dir,job.live.file);
  if(path.relative(job.dir,file).startsWith('..'))return null;
  try{
    if(!await safeParents(job.dir,job.live.file))return null;
    const st=await fs.lstat(file);
    if(!st.isFile()||!st.size)return null;
    // WSL shares can report a different birth time after the first read.
    const version=[st.dev,st.ino,st.size,st.mtimeMs].join('/');
    if(lastVersion===version&&indexes.has(file))return null;
    const previous=indexes.get(file);
    const index=await build(file,{live:true,previous});
    if(!index)return null;
    if(index.segments.length>1)throw Error('轨迹原子数发生变化，请按分段打开。');
    const text=await index.read(index.frames-1);
    indexes.delete(file);indexes.set(file,index);
    while(indexes.size>4)indexes.delete(indexes.keys().next().value);
    allowed.add(file);
    return {version,file,name:path.basename(file),dir:path.dirname(file),frames:index.frames,steps:index.steps,text,display:job.live.display};
  }catch(e){if(e.code==='ENOENT')return null;throw e;}
}
module.exports={plan,prepare,follow};
