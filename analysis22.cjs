// Stream large exports into a private sibling. Only successful, authorized requests publish a file.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
const streams=new Map();
function create(target,overwrite=false,manual=false){
  const id=randomUUID(),tmp=path.join(path.dirname(target),'.studio-'+id+'.part');
  let file,bytes=0,timer;
  async function discard(){
    clearTimeout(timer);streams.delete(id);
    if(file){await file.close().catch(()=>{});await fs.unlink(tmp).catch(()=>{});}
  }
  function touch(){clearTimeout(timer);timer=setTimeout(()=>discard().catch(()=>{}),300000);timer.unref?.();}
  async function write(chunk){
    if(typeof chunk!=='string'||chunk.length>16*1024*1024)throw Error('导出分块无效。');
    touch();
    if(!file){await fs.mkdir(path.dirname(target),{recursive:true});file=await fs.open(tmp,'wx',0o600);}
    await file.writeFile(chunk);bytes+=Buffer.byteLength(chunk);
  }
  async function finish(){
    if(!file||!streams.has(id))throw Error('导出记录已过期。');
    clearTimeout(timer);streams.delete(id);
    try{
      await file.close();
      if(overwrite)await fs.rename(tmp,target);
      else await fs.copyFile(tmp,target,require('node:fs').constants.COPYFILE_EXCL);
      return {savedTo:target,savedBytes:bytes};
    }finally{await discard();}
  }
  const task={id,write,finish,discard,manual};streams.set(id,task);touch();return task;
}
function register({handler,dialog,owner}){
  handler('analysisExport',async(action,id,data)=>{
    if(action==='choose'){
      const choice=await dialog.showSaveDialog(owner(),{defaultPath:path.basename(String(id))});
      if(choice.canceled)return null;
      if(choice.filePath===data)throw Error('请选择不同于原始数据的导出路径。');
      return create(choice.filePath,true,true).id;
    }
    const stream=streams.get(id);
    if(!stream)throw Error('导出已取消或过期。');
    if(action==='write')return stream.write(data);
    if(action==='cancel')return stream.discard();
    if(action==='finish'&&stream.manual)return stream.finish();
    throw Error('导出操作无效。');
  });
}
module.exports={register,create};
