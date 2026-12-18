'use strict';
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const marker='::studio-rpc::';

function runScript({language,code,cwd},call,signal){
  // Both interpreters run with the OS user's privileges. Authorization belongs
  // to the main process, before starting a child. The script never runs in the UI.
  signal?.throwIfAborted();
  const python=language==='python';
  const py=[
    'import sys,json,base64',
    'class Studio:',
    ' def call(self,name,args=None):',
    '  print("::studio-rpc::"+json.dumps([name,args or {}]), flush=True)',
    '  r=json.loads(sys.stdin.readline())',
    '  if r.get("error"): raise RuntimeError(r["error"])',
    '  return r.get("data")',
    'studio=Studio()',
    'exec(compile(base64.b64decode(sys.stdin.readline().strip()), "<Studio>", "exec"))'
  ].join('\n');
  const js=[
    "const reader=require('node:readline').createInterface({input:process.stdin})[Symbol.asyncIterator]();",
    "const next=async()=> (await reader.next()).value;",
    "(async()=>{const code=Buffer.from(await next(),'base64').toString('utf8');",
    "let serial=Promise.resolve(); const studio={call(name,args={}){",
    "const job=serial.then(async()=>{console.log('::studio-rpc::'+JSON.stringify([name,args]));",
    "const r=JSON.parse(await next()); if(r.error)throw Error(r.error);return r.data;});serial=job.catch(()=>{});return job;}};",
    "const fn=Object.getPrototypeOf(async function(){}).constructor;",
    "const result=await new fn('studio','require',code)(studio,require); await serial;",
    "if(result!==undefined)console.log(JSON.stringify(result));process.stdin.destroy();",
    "})().catch(e=>{console.error(e.message);process.exitCode=1;process.stdin.destroy();});"
  ].join('\n');
  const dir=cwd||os.homedir();
  if(!path.isAbsolute(dir)||!fs.statSync(dir).isDirectory())throw Error('脚本工作目录不存在。');
  const env={...process.env,PYTHONIOENCODING:'utf-8'};
  if(!python)env.ELECTRON_RUN_AS_NODE='1';
  const file=python?(process.platform==='win32'?'python.exe':'python3'):process.execPath;
  return new Promise((resolve,reject)=>{
    const child=spawn(file,python?['-X','utf8','-u','-c',py]:['-e',js],{cwd:dir,env,windowsHide:true,shell:false,stdio:['pipe','pipe','pipe']});
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    let stdout='',stderr='',reason='',finished=false;
    function stop(msg){reason=msg;child.kill();}
    const timer=setTimeout(()=>stop('脚本超时。'),120000),abort=()=>stop('脚本已停止。');
    signal?.addEventListener('abort',abort,{once:true});
    function end(error,exitCode){
      if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);lines.close();
      if(error||reason||exitCode!==0)reject(Error(reason||error?.message||stderr.slice(-3000)||'脚本退出 '+exitCode));
      else resolve({exitCode,stdout,stderr});
    }
    child.on('error',end);child.stdin.on('error',()=>{});
    child.on('close',code=>end(null,code));
    child.stderr.setEncoding('utf8');child.stderr.on('data',x=>stderr=(stderr+x).slice(-30000));
    child.stdin.write(Buffer.from(code).toString('base64')+'\n');
    lines.on('line',async line=>{
      if(!line.startsWith(marker)){stdout=(stdout+line+'\n').slice(-1000000);return;}
      try{
        const [name,args]=JSON.parse(line.slice(marker.length));
        if(name==='studio_execute')throw Error('不支持脚本嵌套。');
        if(reason||finished)return;
        const data=await call(name,args);
        if(!finished)child.stdin.write(JSON.stringify({data})+'\n');
      }catch(e){if(!finished)child.stdin.write(JSON.stringify({error:e.message})+'\n');}
    });
  });
}
module.exports={runScript};
