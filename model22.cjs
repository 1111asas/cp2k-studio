// SPDX-License-Identifier: GPL-2.0-or-later
// Only a fixed, packaged Python program is executed. Model data travels via stdin.
'use strict';
const {spawn}=require('node:child_process'),path=require('node:path'),fs=require('node:fs');
const running=new WeakMap();
const model=require('./domain/modeling21.js');
let workerSource;
async function invoke(sender,request){
  const {action,runtime='python'}=request||{};
  if(action==='cancel'){
    const job=running.get(sender);
    if(job){job.cancelled=true;job.child.kill();}
    return {cancelled:!!job};
  }
  if(!['detect','preopt','symmetry','primitive','conventional','expand'].includes(action))throw Error('未知的建模请求。');
  if(!['python','wsl'].includes(runtime))throw Error('请选择本机 Python 或 WSL。');
  if(!['detect','expand'].includes(action)){
    if(!request.model?.atoms?.length||request.model.atoms.length>(action==='preopt'?5000:30000))throw Error('请缩小体系，预优化最多 5000 个原子，晶体识别最多 30000 个原子。');
    request.model=model.create(request.model);
  }
  if(action==='expand'&&(typeof request.text!=='string'||request.text.length>4e6))throw Error('请提供不超过 4 MB 的 CIF 原文。');
  workerSource??=await fs.promises.readFile(path.join(__dirname,'domain','model22.py'),'utf8');
  if(running.has(sender))throw Error('本窗口还有建模任务，请等待完成或取消。');
  const windows=process.platform==='win32',wsl=windows&&runtime==='wsl';
  const args=['-X','utf8','-c',workerSource];
  const command=wsl?'wsl.exe':windows?'python.exe':'python3';
  if(wsl)args.unshift('--exec','python3');
  const max=16*1024*1024;
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
    const job={child};running.set(sender,job);
    const cancelOnClose=()=>{job.cancelled=true;child.kill();};
    sender.once?.('destroyed',cancelOnClose);
    const timer=setTimeout(()=>{job.error='建模任务超时，请缩小体系或降低迭代上限。';child.kill();},action==='detect'?15000:150000);
    let out='',err='';
    child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
    child.stdout.on('data',s=>{if(out.length+s.length>max){job.error='建模结果超出内存限制。';child.kill();}else out+=s;});
    child.stderr.on('data',s=>{err=(err+s).slice(-1000);});
    child.stdin.on('error',()=>{});
    child.on('error',e=>{job.error='无法启动 '+command+'，请检查 Python 环境。'+e.message;});
    child.once('close',()=>{
      clearTimeout(timer);sender.removeListener?.('destroyed',cancelOnClose);
      if(running.get(sender)===job)running.delete(sender);
      try{
        if(job.cancelled)throw Error('已取消预览。');
        if(job.error)throw Error(job.error);
        if(!out.trim())throw Error(err.trim()||'Python 未返回结果，请检查可选建模组件。');
        const data=JSON.parse(out);
        if(data.error)throw Error(data.error);
        if(data.model)data.model=model.create(data.model);
        resolve(data);
      }catch(e){reject(e);}
    });
    child.stdin.end(JSON.stringify(request));
  });
}
module.exports={invoke};
