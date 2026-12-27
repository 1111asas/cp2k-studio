'use strict';
// OpenSSH owns aliases, proxy chains and existing known_hosts. Direct key and
// password sessions instead pin the host key in the application's private state.
const {spawn}=require('node:child_process');
const path=require('node:path'),os=require('node:os'),fs=require('node:fs'),f=fs.promises;
const {randomUUID,createHash}=require('node:crypto');
const sshPath=()=>process.platform==='win32'?path.join(process.env.SystemRoot||process.env.windir,'System32','OpenSSH','ssh.exe'):'ssh';
const q=s=>"'"+String(s).replaceAll("'","'\\''")+"'";
function normalize(row={}){
  const profile={};
  for(const k of ['host','name','user','key','root','executable','mpiExe','env','dataDir','partition','account','walltime','extraArgs']){
    const v=String(row[k]??'').trim();
    if(v.includes('\0')||k!=='env'&&/[\r\n]/.test(v)||v.length>16384)throw Error('请检查服务器配置 · '+k);
    profile[k]=v;
  }
  profile.host=profile.host.replace(/^\[([a-f\d:]+)\]$/i,'$1');
  if(!/^[\p{L}\p{N}_:][\p{L}\p{N}_:.-]*$/u.test(profile.host))throw Error('请填写主机地址或 OpenSSH 别名，用户名与端口请单独填写。');
  if(profile.user&&!/^[\p{L}\p{N}_][\p{L}\p{N}_.@\\-]*$/u.test(profile.user))throw Error('请检查 SSH 用户名。');
  profile.port=row.port==null||row.port===''?'':Number(row.port);
  if(profile.port!==''&&(!Number.isInteger(profile.port)||profile.port<1||profile.port>65535))throw Error('SSH 端口应为 1 至 65535。');
  profile.id=/^[\da-f-]{36}$/i.test(row.id||'')?row.id:randomUUID();
  profile.name||=profile.host;
  profile.auth=['password','key','auto'].includes(row.auth)?row.auth:profile.key?'key':'auto';
  profile.scheduler=['slurm','nohup'].includes(row.scheduler)?row.scheduler:'auto';
  if(profile.auth!=='key')profile.key='';
  if(profile.auth==='key'&&!profile.key)throw Error('请选择本机 SSH 私钥文件。');
  return profile;
}
function aliases(){
  try{
    const s=fs.readFileSync(path.join(os.homedir(),'.ssh','config'),'utf8');
    return [...new Set([...s.matchAll(/^\s*Host\s+([^#\n\r]+)/gim)].flatMap(m=>m[1].trim().split(/\s+/)).filter(s=>/^[\w][\w.-]*$/.test(s)))];
  }catch{return [];}
}
function openArgs(p,terminal){
  const args=[terminal?'-tt':'-T','-o','ConnectTimeout=18','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','-o','ClearAllForwardings=yes','-o','ForwardAgent=no'];
  if(!terminal)args.push('-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','RequestTTY=no');
  if(p.port)args.push('-p',String(p.port));
  if(p.user)args.push('-l',p.user);
  if(p.key)args.push('-i',p.key,'-o','IdentitiesOnly=yes');
  args.push('--',p.host);
  return args;
}
async function direct(p,secret,verify,signal){
  const Client=fs.existsSync(path.join(__dirname,'ssh-runtime.cjs'))?require('./ssh-runtime.cjs'):require('./agent-sdk/node_modules/ssh2/lib/client.js');
  if(!p.user)throw Error('请填写远程用户名。');
  if(p.auth==='password'&&!secret)throw Error('请输入本次连接使用的密码。');
  let verificationError;
  const config={host:p.host,port:p.port||22,username:p.user,readyTimeout:90000,keepaliveInterval:15000,keepaliveCountMax:3,
    hostVerifier:(key,done)=>{
      const hash='SHA256:'+createHash('sha256').update(key).digest('base64').replace(/=+$/,'');
      Promise.resolve(verify(p,hash)).then(yes=>done(!!yes),error=>{verificationError=error;done(false);});
    }};
  if(p.auth==='key'){
    const stat=await f.stat(p.key);
    if(!stat.isFile()||stat.size>1024*1024)throw Error('请选择有效的 SSH 私钥文件。');
    config.privateKey=await f.readFile(p.key);if(secret)config.passphrase=secret;
  }else{config.password=secret;config.tryKeyboard=true;}
  signal?.throwIfAborted();
  const client=new Client(),abort=()=>client.destroy();
  signal?.addEventListener('abort',abort,{once:true});
  try{
    await new Promise((resolve,reject)=>{
      client.on('keyboard-interactive',(_name,_instructions,_lang,prompts,respond)=>{
        respond(prompts.length===1&&!prompts[0].echo?[secret]:[]);
      });
      client.on('error',reject).once('ready',resolve).once('close',()=>reject(Error('SSH 认证连接已关闭。'))).connect(config);
    });
    return client;
  }catch(e){client.destroy();throw verificationError||e;}
  finally{signal?.removeEventListener('abort',abort);}
}
// A private, non-interactive bash loop amortizes authentication and works with
// site ProxyCommand/ProxyJump settings. A request runs in its own child shell.
// The response is framed binary data. The next request is not sent until the
// previous one has completed. Closing SSH never sends a signal to a job.
const bridge=String.raw`
umask 077
workdir=$TMPDIR; [ -n "$workdir" ] || workdir=/tmp
work=$(mktemp -d "$workdir/studio-ssh.XXXXXXXX") || exit 1
trap 'rm -f -- "$work/in" "$work/out" "$work/err" "$work/run"; rmdir -- "$work" 2>/dev/null || :' EXIT
printf 'STUDIO_READY\n'
while IFS=' ' read -r serial code bytes; do
  [[ $serial =~ ^[0-9]+$ && $bytes =~ ^[0-9]+$ ]] || exit 1
  printf %s "$code" | base64 -d > "$work/run" || exit 2
  if ((bytes)); then
    head -c "$bytes" | base64 -d > "$work/in" || exit 2
  else : > "$work/in"; fi
  bash "$work/run" < "$work/in" > "$work/out" 2> "$work/err"
  rc=$?
  printf 'STUDIO %s %s %s %s\n' "$serial" "$rc" "$(wc -c < "$work/out")" "$(wc -c < "$work/err")"
  cat "$work/out" "$work/err" || exit 2
done`;
const command='exec bash --noprofile --norc -c '+q(bridge);
function session(stream,writer,diagnostics,close,onEnd){
  let serial=0,busy,connected=false,errorText='',carry=Buffer.alloc(0),tail=Promise.resolve(),failed;
  let ok,fail;
  const ready=new Promise((a,b)=>{ok=a;fail=b;});
  const watchdog=setTimeout(()=>abort(Error('SSH 连接超时，请核对地址、认证与网络。')),30000);
  function abort(error){
    if(failed)return;
    failed=error;clearTimeout(watchdog);fail(error);
    if(busy){clearTimeout(busy.timer);busy.reject(error);busy=null;}
    close();
  }
  diagnostics.on('data',b=>{errorText=(errorText+b.toString()).slice(-1600);});
  onEnd(err=>abort(err||Error(/host key verification failed/i.test(errorText)?
    'OpenSSH 未通过主机指纹验证。请先用系统 SSH 核对该主机，或选择私钥或密码连接。':errorText.trim()||'SSH 已断开，请重新连接。')));
  writer.on('error',abort);stream.on('error',abort);
  stream.on('data',chunk=>{
    if(failed)return;
    carry=carry.length?Buffer.concat([carry,chunk]):chunk;
    while(carry.length){
      if(!connected||!busy?.body){
        const lf=carry.indexOf(10);
        if(lf<0){if(carry.length>65536)abort(Error('无法读取 SSH 响应。'));return;}
        const line=carry.subarray(0,lf).toString().trim();carry=carry.subarray(lf+1);
        if(!connected){
          if(line==='STUDIO_READY'){connected=true;clearTimeout(watchdog);ok();}
          continue;
        }
        const parts=/^STUDIO (\d+) (\d+) (\d+) (\d+)$/.exec(line);
        if(!busy||!parts||+parts[1]!==busy.serial)return abort(Error('SSH 数据流异常，连接已关闭。'));
        const n=+parts[3],m=+parts[4];
        if(n>busy.max||m>4*1024*1024)return abort(Error('远程响应超出读取上限，请缩小数据范围。'));
        busy.rc=+parts[2];busy.body=Buffer.allocUnsafe(n+m);busy.n=n;busy.offset=0;
      }
      const r=busy;if(!r?.body)continue;
      const take=Math.min(carry.length,r.body.length-r.offset);
      if(take){carry.copy(r.body,r.offset,0,take);r.offset+=take;carry=carry.subarray(take);}
      if(r.offset<r.body.length)return;
      busy=null;clearTimeout(r.timer);
      if(r.rc!==0)r.reject(Error(r.body.subarray(r.n).toString().trim().slice(-2000)||'远程命令退出码 '+r.rc));
      else r.resolve(r.body.subarray(0,r.n));
    }
  });
  function run(script,{timeout=45000,input,maxBytes=16*1024*1024}={}){
    const work=async()=>{
      await ready;
      if(failed)throw failed;
      const data=input?.length?input.toString('base64'):'';
      const encoded=Buffer.from(script).toString('base64');
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>abort(Error('SSH 请求超时，请重新连接并核对远程任务。')),timeout);
        busy={resolve,reject,timer,max:maxBytes,serial:++serial};
        writer.write(serial+' '+encoded+' '+data.length+'\n'+data);
      });
    };
    const result=tail.then(work);tail=result.catch(()=>{});return result;
  }
  return {ready,run,close:()=>abort(Error('SSH 已断开。')),get alive(){return !failed;}};
}
async function connect(profile,secret,verify,signal){
  signal?.throwIfAborted();
  const p=normalize(profile);
  let wire,client;
  const abort=()=>{wire?.close();client?.destroy();};
  signal?.addEventListener('abort',abort,{once:true});
  try{
    if(p.auth==='auto'){
      if(process.platform==='win32'&&!fs.existsSync(sshPath()))throw Error('系统未安装 OpenSSH 客户端，请选择私钥或密码连接。');
      const proc=spawn(sshPath(),[...openArgs(p,false),command],{windowsHide:true,stdio:['pipe','pipe','pipe'],cwd:os.homedir()});
      wire=session(proc.stdout,proc.stdin,proc.stderr,()=>proc.kill(),fn=>{proc.on('error',fn);proc.on('close',()=>fn());});
    }else{
      client=await direct(p,secret,verify,signal);
      try{
        signal?.throwIfAborted();
        const stream=await new Promise((ok,no)=>client.exec(command,(err,s)=>err?no(err):ok(s)));
        wire=session(stream,stream,stream.stderr,()=>client.end(),fn=>{stream.once('close',()=>fn());client.on('close',()=>fn());client.on('error',fn);});
      }catch(err){client.destroy();throw err;}
    }
    await wire.ready;
  }finally{signal?.removeEventListener('abort',abort);}
  const exec=async (s,opts)=>(await wire.run(s,opts)).toString('utf8');
  const terminal=dir=>{
    const cmd='cd -- '+q(dir)+' && exec "$SHELL" -l';
    if(!client)return {file:sshPath(),args:[...openArgs(p,true),cmd],cwd:os.homedir()};
    return {file:'SSH',start:(cols,rows)=>new Promise((ok,no)=>{
      client.exec(cmd,{pty:{cols,rows,term:'xterm-256color'}},(e,ch)=>{
        if(e)return no(e);
        ch.on('error',()=>ch.close());
        ok({write:s=>ch.write(s),resize:(c,r)=>ch.setWindow(r,c,0,0),kill:()=>ch.close(),
          onData:cb=>{ch.setEncoding('utf8');ch.on('data',cb);},onExit:cb=>ch.on('close',code=>cb({exitCode:code??0}))});
      });
    })};
  };
  return {run:wire.run,exec,terminal,close:wire.close,get alive(){return wire.alive;}};
}
module.exports={normalize,aliases,connect,q,openArgs,session,command};
