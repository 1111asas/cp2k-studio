'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),posix=path.posix;
const crypto=require('node:crypto');
const {q}=require('./ssh-connection.cjs');
const {kindOf,describe}=require('./documents.cjs');
const {scanFolder}=require('./folder.cjs');
const MiB=1024**2,part=4*MiB;
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function resolvePath(base,value,home){
  const p=String(value??'').replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/,()=>home);
  if(/[\0\r\n]/.test(p))throw Error('服务器路径中不能包含换行或空字符。');
  return posix.resolve(base,p);
}
function safeSegment(v){
  if(!v||v==='.'||v==='..'||/[\0-\x1f\\/:*?"<>|]|[. ]$/.test(v)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(v))throw Error('此名称无法映射到 Windows 工作区 · '+v);
  return v;
}
function createFiles({shell,profile,home,root,cache,allowed,indexes}){
  const base=path.join(cache,hash([profile.id,profile.host,profile.user,profile.port,home].join('\0')).slice(0,20));
  const resolve=s=>resolvePath(root,s,home);
  const records=new Map(),serial=new Map(),mapping=new Map();
  function local(input){
    const abs=resolve(input),pieces=abs.split('/').filter(Boolean).map(safeSegment);
    const result=path.join(base,...pieces);
    const key=process.platform==='win32'?result.toLowerCase():result;
    if(mapping.has(key)&&mapping.get(key)!==abs)throw Error('远程文件名仅大小写不同，请分别下载查看。');
    mapping.set(key,abs);return result;
  }
  function remote(filename){
    if(!filename||!path.isAbsolute(filename))return;
    const rel=path.relative(base,filename);
    if(path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))return;
    return '/'+rel.split(path.sep).join('/');
  }
  function record(filename,kind){
    const file=local(filename);
    allowed.add(file);
    return {...describe(file,kind),remoteId:profile.id,remotePath:resolve(filename),remoteDir:posix.dirname(resolve(filename))};
  }
  async function list(folder){
    const dir=resolve(folder);
    const out=await shell.run(`cd -- ${q(dir)} || exit 1
find . -mindepth 1 -maxdepth 1 -printf '%y\\0%Y\\0%f\\0%s\\0%T@\\0'`,{maxBytes:32*MiB});
    const chunks=out.toString().split('\0'),entries=[];
    for(let i=0;i+4<chunks.length;i+=5){
      const [type,linked,name,size,mtime]=chunks.slice(i,i+5);
      if(!['f','d'].includes(linked)||!name||/[\0\r\n]/.test(name))continue;
      entries.push({name,path:posix.join(dir,name),dir:linked==='d',symlink:type==='l',size:+size,mtime:Math.trunc(+mtime*1000),kind:linked==='d'?'':kindOf(name)});
    }
    entries.sort((a,b)=>Number(b.dir)-Number(a.dir)||a.name.localeCompare(b.name,undefined,{numeric:true}));
    return {path:dir,parent:posix.dirname(dir),entries};
  }
  // Server side byte ranges. A small overlap detects same-name truncation
  // and replacement even on file systems that immediately recycle inodes.
  async function block(filename,offset=0,n=MiB,id='',probe){
    const file=resolve(filename);
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(n)||n<0||n>16*MiB)throw Error('读取范围无效。');
    const result=await shell.run(`fp=${q(file)}
[ -f "$fp" ] || { printf 'missing\\n'; exit 0; }
exec 3<"$fp" || exit 1
read -r key size stamp < <(stat -Lc '%d-%i-%W %s %Y' /proc/self/fd/3) || exit 1
start=${offset}
if [ "$key" != ${q(id)} ] || ((start>size)); then start=0; fi
${probe?.length?`if ((start>=${probe.length})); then
  test "$(dd if=/proc/self/fd/3 bs=65536 iflag=skip_bytes,count_bytes skip=$((start-${probe.length})) count=${probe.length} status=none | base64 -w0)" = ${q(probe.toString('base64'))} || start=0
fi`:''}
printf '%s %s %s %s\\n' "$key" "$size" "$stamp" "$start"
if ((size>start)); then dd bs=65536 iflag=skip_bytes,count_bytes skip="$start" count=${n} status=none <&3; fi`,{maxBytes:n+256,timeout:90000});
    const end=result.indexOf(10),header=result.subarray(0,end).toString();
    if(header==='missing')return {missing:true};
    const [key,size,stamp,start]=header.split(' ');
    if(!key||![size,stamp,start].every(v=>Number.isSafeInteger(+v)))throw Error('读取远程文件信息失败。');
    return {id:key,size:+size,mtime:+stamp,start:+start,buf:result.subarray(end+1)};
  }
  async function watch(file,pos={}){
    const r=await block(remote(file),pos.offset||0,MiB,pos.id||'');
    if(r.missing)return r;
    return {id:r.id,size:r.size,reset:r.start===0&&pos.offset>0,offset:r.start+r.buf.length,chunk:pos.bytes?r.buf:r.buf.toString('utf8')};
  }
  async function syncNow(abs,opts){
    const target=local(abs),max=opts.max??Infinity;
    let cached=records.get(target);
    if(cached&&await fs.stat(target).then(s=>s.size!==cached.offset,()=>true))cached=undefined;
    let offset=cached?.offset||0,id=cached?.id||'',last=cached?.last,goal;
    while(true){
      const r=await block(abs,offset,Math.min(part,Math.max(0,max-offset)),id,last);
      if(r.missing){
        if(opts.optional)return null;
        throw Error('服务器文件不存在 · '+abs);
      }
      if(opts.limit&&r.size>opts.limit)throw Error('文件超过读取上限，请选择下载。');
      if(!r.start&&offset&&r.buf.length===0&&r.size>0&&max<=offset){
        offset=0;id='';last=null;continue;
      }
      if(r.start===offset&&r.start>0&&r.size===offset&&cached&&r.mtime!==cached.mtime&&!opts.append){
        offset=0;id='';last=null;cached=null;continue;
      }
      if(!r.start){
        await fs.mkdir(path.dirname(target),{recursive:true});
        await fs.writeFile(target,r.buf,{mode:0o600});indexes.delete(target);
      }else if(r.buf.length)await fs.appendFile(target,r.buf);
      offset=r.start+r.buf.length;id=r.id;
      last=r.buf.length?Buffer.from(r.buf.subarray(-Math.min(128,r.buf.length))):last;
      records.set(target,{offset,id,mtime:r.mtime,last});
      goal=Math.min(goal??r.size,r.size,max);
      if(offset>=goal||!r.buf.length)return target;
      if(!r.start&&r.size>0&&r.buf.length<Math.min(part,goal))throw Error('服务器文件正在替换，请稍后重试。');
    }
  }
  function sync(file,opts={}){
    const abs=resolve(file);
    const next=(serial.get(abs)||Promise.resolve()).then(()=>syncNow(abs,opts));
    const settled=next.catch(()=>{}).finally(()=>{if(serial.get(abs)===settled)serial.delete(abs);});
    serial.set(abs,settled);return next;
  }
  async function put(file,bytes,overwrite=false){
    const filename=resolve(file);
    const tmp=posix.join(posix.dirname(filename),'.upload-'+crypto.randomUUID());
    const write=async(data,first)=>{
      await shell.run((first?'set -C; umask 077; cat > ':'cat >> ')+q(tmp),{input:data,timeout:120000});
    };
    try{
      if(Buffer.isBuffer(bytes)){
        for(let n=0;n<bytes.length||n===0;n+=part)await write(bytes.subarray(n,n+part),n===0);
      }else{
        let first=true;
        for await(const chunk of bytes){await write(chunk,first);first=false;}
        if(first)await write(Buffer.alloc(0),true);
      }
      await shell.exec(`set -e
p=${q(filename)}; t=${q(tmp)}
if [ -L "$p" ] || { [ -e "$p" ] && [ ! -f "$p" ]; }; then echo '目标不是普通文件。' >&2; exit 1; fi
${overwrite?'if [ -e "$p" ]; then chmod --reference="$p" "$t"; fi; mv -fT -- "$t" "$p"':'ln -T -- "$t" "$p" || { echo "同名文件已存在，未覆盖。" >&2; exit 1; }; rm -f -- "$t"'}`);
      try{records.delete(local(filename));}catch{}
    }catch(e){await shell.exec('rm -f -- '+q(tmp)).catch(()=>{});throw e;}
  }
  async function scan(folder){
    // Use precisely the same CP2K recognizer as a local folder. Supply metadata
    // and short samples only; a full XYZ is fetched only when opened.
    const readDir=async dir=>{
      const {entries}=await list(remote(dir));
      return entries.filter(r=>{try{local(r.path);return true;}catch{return false;}}).map(r=>({
        name:r.name,isDirectory:()=>r.dir,isFile:()=>!r.dir,isSymbolicLink:()=>r.symlink
      }));
    };
    const readSample=async (file,bytes,tail)=>{
      const name=q(remote(file));
      return shell.exec(`n=$(stat -Lc %s -- ${name}) || exit 1
head -c ${bytes} -- ${name} || exit 1
${tail?`if ((n>${bytes})); then printf '\\n'; extra=$((n-${bytes})); if ((extra>16384)); then extra=16384; fi; tail -c "$extra" -- ${name}; fi`:''}`);
    };
    const result=await scanFolder(local(folder),{readDir,readSample});
    for(const j of result.jobs){
      j.remoteDir=remote(j.dir);j.remoteId=profile.id;
      j.files=j.files.map(r=>({...r,...record(remote(r.file),r.kind)}));
    }
    return result;
  }
  return {base,resolve,local,remote,record,list,block,watch,sync,put,scan};
}
module.exports={createFiles,resolvePath,safeSegment};
