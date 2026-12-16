'use strict';
// This scanner is only used by the new-structure command. It never opens a
// result workspace or invokes the running-process / log discovery code.
const fs=require('node:fs/promises'),path=require('node:path');
const {detect}=require('./domain/imports.js');
const {describe}=require('./documents.cjs');
const nonCoordinates=/(?:^|[._ -])(?:mot(?:ion)?[_-]?)?(?:forces?|frc|vel(?:ocity|ocities|s)?|gradients?|stress|momenta|vibrations?|modes?|veloc|accel|wannier|centers?|dipoles?)(?:[._ -]|$)/i;
const supported=/\.(?:data|lmp|lammps|xyz|extxyz|pdb|cif|mcif|vasp|poscar|contcar)$|^(?:poscar|contcar|data)(?:\.|$)/i;
const ignored=/^(?:trash|node_modules|build|backup[s]?|__pycache__|checkpoint[s]?|vendor|bin|lib|\.git)$/i;
async function candidate(file){
  const name=path.basename(file);
  if(nonCoordinates.test(name))return null;
  // Inspect DATA by content: the extension is shared by arbitrary numeric tables.
  let handle;
  try{
    handle=await fs.open(file,'r');
    const buffer=Buffer.alloc(16384);
    const {bytesRead}=await handle.read(buffer,0,buffer.length,0);
    if(!bytesRead||buffer.subarray(0,bytesRead).includes(0))return null;
    const header=buffer.toString('utf8',0,bytesRead),format=detect(header,{name});
    if(format==='table')return null;
    return {...describe(file,'data'),format};
  }finally{await handle?.close();}
}
async function scanStructures(root){
  const files=[],warnings=[],dirs=[root];
  let examined=0,skipped=0,truncated=false;
  // One level of child folders at most, with a bounded number of header reads.
  outer:for(const dir of dirs){
    let entries;
    try{entries=await fs.readdir(dir,{withFileTypes:true});}
    catch(e){if(dir===root)throw e;skipped++;continue;}
    const names=entries.filter(entry=>!entry.name.startsWith('.')&&entry.isFile()&&supported.test(entry.name)&&!nonCoordinates.test(entry.name));
    names.sort((a,b)=>Number(/\.data$/i.test(b.name))-Number(/\.data$/i.test(a.name))||a.name.localeCompare(b.name,'zh-CN',{numeric:true}));
    for(const entry of names){
      if(++examined>256){truncated=true;break outer;}
      try{
        const file=await candidate(path.join(dir,entry.name));
        if(file)files.push({...file,label:path.relative(root,file.file)});
      }catch{skipped++;}
    }
    if(dir===root)for(const entry of entries){
      if(!entry.isDirectory()||entry.name.startsWith('.')||ignored.test(entry.name))continue;
      if(dirs.length>=65){truncated=true;break;}
      dirs.push(path.join(root,entry.name));
    }
  }
  files.sort((a,b)=>Number(b.format==='lammps')-Number(a.format==='lammps')||
    Number(b.dir===root)-Number(a.dir===root)||a.label.localeCompare(b.label,'zh-CN',{numeric:true}));
  if(skipped)warnings.push('有 '+skipped+' 项无法读取。');
  if(truncated)warnings.push('仅检查前 64 个直接子目录和 256 份候选文件。可选择更具体的目录。');
  return {files,warnings};
}
function registerStructureFolder({handler,dialog,owner,allowed}){
  handler('structureSources',async mode=>{
    if(!['folder','file'].includes(mode))throw Error('请选择结构文件或目录。');
    const folder=mode==='folder';
    const choice=await dialog.showOpenDialog(owner(),folder?
      {title:'从结构目录新建计算',buttonLabel:'查找结构',properties:['openDirectory']}:
      {title:'从结构文件新建计算',buttonLabel:'读取结构',properties:['openFile'],filters:[
        {name:'原子结构',extensions:['data','lmp','lammps','xyz','extxyz','pdb','cif','mcif','vasp','poscar','contcar']},
        {name:'所有文件（含 POSCAR、CONTCAR）',extensions:['*']}]});
    if(choice.canceled||!choice.filePaths?.length)return null;
    const file=choice.filePaths[0];
    let result;
    if(folder)result=await scanStructures(file);
    else{
      const found=await candidate(file);
      if(!found)throw Error('请打开原子位置文件。力、速度和数值表不作为起始结构。');
      result={files:[found],warnings:[]};
    }
    for(const rec of result.files)allowed.add(rec.file);
    return result;
  });
}
module.exports={scanStructures,registerStructureFolder};
