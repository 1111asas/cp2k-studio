'use strict';
const f=require('node:fs/promises'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {name:format,versionSuffix}=require('./package.json');
const ext='.'+versionSuffix.slice(-4)+'s';
const Input=require('./domain/inputs.js'),{references}=require('./remote-jobs.cjs');
const secret=/^(?:id_(?:rsa|ed25519|ecdsa)|.*\.(?:key|pem|pfx|ppk)|\.env(?:\..*)?|settings\.json|servers\.json|automation-permissions\.json|credentials(?:\..*)?)$/i;
const safeKind=k=>['log','table','data','input'].includes(k);
function cleanDefinition(value){
  if(typeof value==='string'&&/(?:-----BEGIN [^-\n]*PRIVATE KEY|(?:api[_-]?key|password|secret|bearer|authorization|access[_-]?token)\s*[:= ]\s*\S+|\bsk-[\w-]{12,})/i.test(value))throw Error('工程含疑似凭据，请先移除后再打包。');
  if(!value||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(cleanDefinition);
  return Object.fromEntries(Object.entries(value).filter(([k])=>!/^(?:password|passphrase|api[_-]?key|secret|authorization|access[_-]?token|private[_-]?key|permissions?|credentials|resumeToken|token|session|assistant|servers?|aiProfiles|__proto__|constructor)$/i.test(k)).map(([k,v])=>[k,cleanDefinition(v)]));
}
async function pack(data,allowed,materialize){
  const {directory,files=[],include}=data;
  if(!directory||!path.isAbsolute(directory))throw Error('请选择本机的目标目录。');
  const title=String(data.title||'Studio').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,90).replace(/^[. ]+|[. ]+$/g,'')||'Studio';
  const target=path.join(directory,title+'-'+Date.now()),manifest=path.join(target,title+ext);
  const doc=cleanDefinition({format,version:1,title,draft:data.draft,guided:!!data.guided,models:data.models,workflow:data.workflow,files:[]});
  const selected=include?new Set(include):null;
  const copied=[],linked=[];
  for(const r of files){
    if(!safeKind(r.kind)||!r.file||!path.isAbsolute(r.file)||secret.test(path.basename(r.file)))throw Error('工程含不支持的文件或密钥。');
    if(!r.missing&&!allowed.has(r.file))throw Error('请先在工程中打开该文件。');
    const take=!r.missing&&(!selected||selected.has(r.file)||selected.has(r.remotePath));
    if(r.remotePath&&!take)throw Error('远程文件需要勾选下载后才能迁移。');
    const rel=take?path.join('data',String(copied.length+1),path.basename(r.file)):path.relative(target,r.file);
    doc.files.push({kind:r.kind,path:rel,options:cleanDefinition(r.options||{})});
    if(take)copied.push({r,rel});else linked.push(rel);
  }
  await f.mkdir(target);
  for(const {r,rel} of copied){
    if(r.remotePath)await materialize(r);
    const dest=path.join(target,rel);
    const st=await f.lstat(r.file);
    if(!st.isFile())throw Error('请重新定位普通文件 · '+path.basename(r.file));
    const handle=await f.open(r.file,'r');let head;
    try{const buf=Buffer.alloc(4096);head=buf.subarray(0,(await handle.read(buf)).bytesRead).toString();}finally{await handle.close();}
    if(/-----BEGIN [^-\n]*PRIVATE KEY|"(?:apiKey|password|passphrase|privateKey)"\s*:/i.test(head))throw Error('检测到凭据，已停止打包。');
    await f.mkdir(path.dirname(dest),{recursive:true});await f.copyFile(r.file,dest,fs.constants.COPYFILE_EXCL);
  }
  await f.writeFile(manifest,JSON.stringify(doc),{flag:'wx'});
  allowed.add(manifest);return {file:manifest,directory:target,copied:copied.length,linked};
}
function checkpoint(text,name,names){
  const c=Input.parse(text),missing=[],notes=[];
  if(!/^\s*&COORD\b/im.test(text))missing.push('内嵌原子坐标');
  if(!/^\s*&CELL\b/im.test(text))missing.push('晶胞');
  if(!['MD','GEO_OPT','CELL_OPT'].includes(c.runType))missing.push('支持的优化或 MD 类型');
  if(c.runType==='MD'){
    if(!/^\s*&VELOCITY\b/im.test(text))missing.push('速度');
    if(!/^\s*STEP_START_VAL\s+\d+/im.test(text))missing.push('核步号');
    if(!/^\s*&RNG_INIT\b/im.test(text))notes.push('核对随机数状态');
    if(/^(?:NVT|NPT)/i.test(c.ensemble)&&!/^\s*&THERMOSTAT\b/im.test(text))missing.push('恒温器');
    if(/^NPT/i.test(c.ensemble)&&!/^\s*&BAROSTAT\b/im.test(text))missing.push('压强耦合状态');
  }
  if(/^\s*&METADYN\b/im.test(text)&&!/^\s*(?:HILLS_RESTART_FILE|&SPAWNED_HILLS)\b/im.test(text))missing.push('偏置历史');
  let wfn=c.wfn;
  if(!wfn&&/^\s*&DFT\b/im.test(text)&&['RESTART','HISTORY_RESTART'].includes(c.guess)){
    const match=name.match(/\.bak-(\d+)$/i);
    wfn=c.project+'-RESTART.wfn'+(match?'.bak-'+match[1]:'');
    notes.push('按项目及备份号匹配 WFN，请核对保存步。');
  }
  if(!wfn&&/^\s*&DFT\b/im.test(text))notes.push('输入未指定波函数重启，请核对 SCF_GUESS。');
  const deps=references(text).filter(([,lib])=>!lib).map(([key])=>key);
  if(wfn&&!deps.includes(wfn))deps.push(wfn);
  for(const file of deps)if(!names.has(file.replace(/^\.\//,'')))missing.push(file);
  if(/^\s*(?:FILENAME|OUTPUT_FILE_NAME)\s+['"]?=?(?:[\\/]|[a-z]:|.*\.\.[\\/])/im.test(text))missing.push('将输出改为新目录内的相对文件');
  if(Input.render(c,text).errors.length)missing.push('输入段落或参数不完整');
  return {name,runType:c.runType,project:c.project,step:c.stepStart,missing,notes,wfn,deps,ready:!missing.length};
}
function register({handler,allowed,saveRecent,dialog,owner,getPrefs,remote}){
  handler('portableProject',async a=>{
    if(a.operation==='relink'){
      if(!path.isAbsolute(a.directory))throw Error('请提供绝对路径。');
      const out=[];
      for(const r of a.files){
        const name=path.basename(r.file),file=path.join(a.directory,name);
        if(secret.test(name)||!safeKind(r.kind)||!(await f.lstat(file).catch(()=>null))?.isFile())continue;
        if(a.files.filter(q=>path.basename(q.file)===name).length!==1)continue;
        allowed.add(file);out.push({old:r.file,file,name,dir:a.directory,kind:r.kind});
      }
      return out;
    }
    const result=await pack(a,allowed,async r=>{
      remote().scope(r.remoteId);
      const copied=await remote().action('file',{path:r.remotePath,kind:r.kind,materialize:true});
      if(copied.file!==r.file)throw Error('服务器已切换，请重新选择文件。');
    });
    saveRecent(result.file);return result;
  });
  const scans=new Map();
  handler('nativeRestart',async a=>{
    const scope=remote().scope(a.remoteId);
    const load=async file=>{
      if(a.remoteId)return (await remote().action('read',{path:file})).text;
      const stat=await f.lstat(file);
      if(!stat.isFile()||stat.size>12*1024**2)throw Error('重启输入须为 12 MiB 以内的文本。');
      return f.readFile(file,'utf8');
    };
    const paths=a.remoteId?path.posix:path;
    const {engine,distro}=getPrefs();
    function resolveDep(folder,name){
      if(!a.remoteId&&process.platform==='win32'&&engine!=='windows'&&name.startsWith('/')){
        const linuxRoot=require('./engine.cjs').linuxPath(folder,distro);
        const relative=path.posix.relative(linuxRoot,name);
        if(relative.startsWith('../')||relative==='..')return null;
        return paths.resolve(folder,relative);
      }
      const resolved=paths.resolve(folder,name),relative=paths.relative(folder,resolved);
      return !relative||relative==='..'||relative.startsWith('..'+paths.sep)||paths.isAbsolute(relative)?null:resolved;
    }
    async function inspectDeps(text,name,names,folder,recheck=false){
      const item=checkpoint(text,name,names);
      for(const dep of item.deps){
        const file=resolveDep(folder,dep);
        let present=false;
        if(file&&a.remoteId){
          if(!recheck&&paths.dirname(file)===paths.normalize(folder))present=names.has(paths.basename(file));
          else{
            const info=await remote().action('stat',{path:file});
            present=info.exists&&!info.dir&&info.size>0;
          }
        }else if(file){
          const st=await f.lstat(file).catch(()=>null);
          present=st?.isFile()&&st.size>0;
        }
        if(present)item.missing=item.missing.filter(v=>v!==dep);
        else if(!item.missing.includes(dep))item.missing.push(dep);
      }
      item.ready=!item.missing.length;return item;
    }
    if(a.operation==='scan'){
      const folder=a.directory;
      if(!paths.isAbsolute(folder))throw Error('请选择原计算目录。');
      const names=new Set(a.remoteId?(await remote().action('list',{path:folder})).entries.filter(e=>!e.dir&&!e.symlink&&e.size).map(e=>e.name):
        (await f.readdir(folder,{withFileTypes:true})).filter(x=>x.isFile()).map(x=>x.name));
      const scanId=randomUUID(),jobs=[],warnings=[];
      for(const name of [...names].filter(v=>/\.restart(?:\.bak-\d+)?$/i.test(v)).slice(0,60)){
        try{
          const text=await load(paths.join(folder,name));
          jobs.push(await inspectDeps(text,name,names,folder));
        }catch(e){warnings.push(name+' · '+e.message);}
      }
      jobs.sort((x,y)=>y.step-x.step||x.name.localeCompare(y.name));
      scans.set(scanId,{jobs,scope,folder,names});if(scans.size>20)scans.delete(scans.keys().next().value);
      return {jobs,scope:a.remoteId?'remote':'local',folder,scanId,warnings};
    }
    const rec=scans.get(a.scanId),job=rec?.jobs[a.index];
    if(rec?.scope!==scope||!job?.ready)throw Error('请选择同一计算环境中依赖齐全的检查点。');
    const file=paths.join(rec.folder,job.name),text=await load(file),now=await inspectDeps(text,job.name,rec.names,rec.folder,true);
    if(!now.ready||JSON.stringify(job.deps)!==JSON.stringify(now.deps)||now.step!==job.step||now.project!==job.project||now.runType!==job.runType||now.wfn!==job.wfn)throw Error('检查点已更新，请重新扫描。');
    if(!Number.isInteger(a.steps)||a.steps<1||a.steps>2147483647)throw Error('请填写有效的步数。');
    const patch=job.runType==='MD'?{steps:a.steps}:{optSteps:a.steps};
    if(job.wfn)patch.wfn=job.wfn;
    let result=Input.render(patch,text);if(result.errors.length)throw Error(result.errors.join(' '));
    const abs=n=>{
      const file=resolveDep(rec.folder,n);
      return a.remoteId||engine==='windows'?file:require('./engine.cjs').linuxPath(file,distro);
    };
    const deps=new Set(job.deps);
    result.text=result.text.replace(/^([ \t]*(?:WFN_RESTART_FILE_NAME|COORD_FILE(?:_NAME)?|COORDINATE_FILE_NAME|PLUMED_INPUT_FILE|BIAS_FILE_NAME|HILLS_RESTART_FILE|RESTART_(?:FILE|FILE_NAME|FILENAME)|@INCLUDE)[ \t]+)(?:"([^"]+)"|'([^']+)'|([^\s#!]+))/gim,
      (line,prefix,x,y,z)=>deps.has(x||y||z)?prefix+'"'+abs(x||y||z)+'"':line);
    return {text:result.text,name:job.name,dir:rec.folder,resume:true,warnings:[...job.notes,...result.warnings],step:job.step,runType:job.runType,resumeRemoteId:a.remoteId};
  });
}
module.exports={pack,cleanDefinition,checkpoint,register};
