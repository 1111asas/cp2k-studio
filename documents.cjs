'use strict';
const fs=require('node:fs'),f=fs.promises,path=require('node:path'),zlib=require('node:zlib');
const gunzip=require('node:util').promisify(zlib.gunzip);
const isFile=async file=>{try{return (await f.stat(file)).isFile();}catch{return false;}};
function kindOf(name) {
  if(/^q_native\.txt$/i.test(name))return 'log';
  if(/\.cp2ks$/i.test(name))return 'project';
  if(/\.(inp|in|restart|inc)$/i.test(name))return 'input';
  if(/\.(out|log|err|ener)$/i.test(name))return 'log';
  if(/\.(csv|tsv|dat|txt)$/i.test(name)||/^(?:COLVAR|HILLS)(?:[.-].*)?$/i.test(name))return 'table';
  if(/\.(xyz|extxyz|vasp|poscar|pdb|cif|data|lmp|lammps)$/i.test(name)||/^(POSCAR|CONTCAR)$/i.test(name))return 'data';
  return '';
}
function describe(file,kind){const name=path.basename(file);return {file,name,dir:path.dirname(file),kind:kind||kindOf(name)||'data'};}
function registerDocuments({handler,dialog,owner,allowed,openFile,saveRecent,prefs,indexes=new Map()}){
  async function listFiles(paths,choice){
    const out=[];
    for(const p of paths){
      const s=await f.stat(p);
      if(s.isDirectory()){
        for(const it of await f.readdir(p,{withFileTypes:true})){
          if(!it.isFile()||!kindOf(it.name)||kindOf(it.name)==='project')continue;
          const file=path.join(p,it.name);allowed.add(file);out.push(describe(file));
        }
      }else if(s.isFile()){allowed.add(p);out.push(describe(p,choice));}
    }return out;
  }
  handler('identifyFolder',async directory=>{
    const pick=directory&&path.isAbsolute(directory)?{filePaths:[directory]}:await dialog.showOpenDialog(owner(),{title:'选择计算目录或包含多个算例的上级目录',buttonLabel:'识别计算',properties:['openDirectory']});
    if(pick.canceled)return null;
    const result=await require('./folder.cjs').scanFolder(pick.filePaths[0]);
    for(const job of result.jobs)for(const r of job.files)allowed.add(r.file);
    return result;
  });
  handler('files',async(kind,dropped)=>{
    if(dropped?.length)return listFiles(dropped);
    const folder=kind==='folder',exts={project:['cp2ks'],log:['out','ener','log','err','txt'],input:['inp','in','restart','inc'],data:['xyz','extxyz','pdb','cif','vasp','poscar','lmp','lammps','data','csv','tsv','txt','dat']};
    const r=await dialog.showOpenDialog(owner(),{properties:folder?['openDirectory']:['openFile',...(kind==='project'?[]:['multiSelections'])],
      filters:exts[kind]?[{name:kind==='project'?'CP2K Studio 工程':'支持的文件',extensions:exts[kind]},{name:'所有文件',extensions:['*']}]:[]});
    if(r.canceled)return [];
    return listFiles(r.filePaths,!folder&&kind!=='all'?kind:undefined);
  });
  handler('openPath',async file=>{
    if(!allowed.has(file.file))throw new Error('请重新选择文件。');
    if(file.kind==='log')return openFile('log',file.file);
    if(file.kind==='input')return openFile('input',file.file);
    const size=(await f.stat(file.file)).size;
    if(/\.(xyz|extxyz)$/i.test(file.file)&&size>32*1024**2){
      let idx=indexes.get(file.file);
      if(!idx||idx.size!==size){idx=await require('./xyz-index.cjs').build(file.file);idx.size=size;indexes.set(file.file,idx);}
      while(indexes.size>4)indexes.delete(indexes.keys().next().value);
      return {...describe(file.file),indexed:true,frames:idx.frames,steps:idx.steps,text:await idx.read(0)};
    }
    if(size>90*1024**2)throw new Error('当前格式超过 90 MiB，请拆分数据，或用 VMD / OVITO 查看。');
    return {...describe(file.file),text:await f.readFile(file.file,'utf8')};
  });
  handler('xyzFrame',async(file,i)=>{
    if(!allowed.has(file))throw Error('未打开此文件。');
    let index=indexes.get(file);
    if(!index){index=await require('./xyz-index.cjs').build(file);indexes.set(file,index);}
    return index.read(i);
  });
  handler('definition',async which=>{
    if(which==='import'){
      const r=await dialog.showOpenDialog(owner(),{filters:[{name:'CP2K 输入定义',extensions:['xml']}]});
      if(r.canceled)return;
      const filename=r.filePaths[0],size=(await f.stat(filename)).size;
      if(size>72*1024**2)throw new Error('请选择 CP2K 导出的 XML 定义文件。');
      const data=await f.readFile(filename,'utf8');
      if(!data.includes('<CP2K_INPUT>'))throw new Error('未找到 CP2K_INPUT 根节点。');
      allowed.add(filename);return {data,filename};
    }
    if(which && allowed.has(which))return {data:await f.readFile(which,'utf8'),filename:which};
    const buf=await f.readFile(path.join(__dirname,'domain','bundled.xml.gz'));
    const xml=await gunzip(buf,{chunkSize:1024*1024});
    return {data:xml.toString(),filename:''};
  });
  handler('exportPNG',async (file,data,overwrite)=>{
        if(!path.isAbsolute(file)||!file.toLowerCase().endsWith('.png')||!/^data:image\/png;base64,/.test(data))throw Error('需要 PNG 绝对路径及图片数据。');
        const bytes=Buffer.from(data.split(',')[1],'base64');
        await f.writeFile(file,bytes,{flag:overwrite?'w':'wx'});
        return {file,bytes:bytes.length};
      });
      handler('saveProject',async data=>{
        if(data.saveTo&&(!path.isAbsolute(data.saveTo)||!data.saveTo.toLowerCase().endsWith('.cp2ks')))throw Error('请指定工程文件的绝对路径。');
    const r=data.saveTo?{filePath:data.saveTo}:await dialog.showSaveDialog(owner(),{defaultPath:data.path||((data.title||'工作空间').replace(/[\\/:*?"<>|]/g,'_')+'.cp2ks'),filters:[{name:'CP2K Studio 工程',extensions:['cp2ks']}]});
    if(r.canceled)return;
    const dir=path.dirname(r.filePath);
    const document={format:'cp2k-studio',version:1,title:data.title,draft:data.draft,models:data.models,workflow:data.workflow,env:data.env,guided:data.guided,
      files:data.files.map(item=>({path:path.relative(dir,item.file),kind:item.kind,options:item.options||{}}))};
    await f.writeFile(r.filePath,JSON.stringify(document,null,2),{flag:data.saveTo&&!data.overwrite?'wx':'w'});
    allowed.add(r.filePath);saveRecent(r.filePath);return r.filePath;
  });
  handler('readProject',async filename=>{
    if(!allowed.has(filename)&&!(prefs().recent||[]).includes(filename))throw new Error('请从“打开工程”选择文件。');
    const header=JSON.parse((await f.readFile(filename,'utf8')).replace(/^\uFEFF/,''));
    if(header.format!=='cp2k-studio'||header.version!==1||!Array.isArray(header.files))throw new Error('未知的工程格式。');
    const files=[];
    for(const rec of header.files){
      const file=path.resolve(path.dirname(filename),rec.path);
      const info=describe(file,['data','table','log','input'].includes(rec.kind)?rec.kind:'data');
      files.push({...info,missing:!await isFile(file),options:rec.options||{}});allowed.add(file);
    }
    allowed.add(filename);saveRecent(filename);
    return {title:header.title||path.basename(filename),draft:header.draft,models:header.models,workflow:header.workflow,env:header.env,guided:header.guided,files,path:filename};
  });
}
module.exports={registerDocuments,kindOf,describe};
