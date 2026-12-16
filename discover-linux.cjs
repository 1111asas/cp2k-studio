'use strict';

const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {posix,win32} = require('node:path');
const execute = promisify(execFile);

// NUL-separated metadata preserves spaces, quotes and non-ASCII filenames.
// The executable filter runs before reading cmdline. No /proc/*/environ or
// log contents are used. Only standard shell and coreutils/BusyBox are needed.
const probe = String.raw`
LC_ALL=C
export LC_ALL
root=/proc
custom=$1
command -v readlink >/dev/null && command -v base64 >/dev/null || exit 3
parent_pid() {
  while read -r field value rest; do
    if [ "$field" = PPid: ]; then printf '%s' "$value"; return; fi
  done < "$1/status"
}
redirect() {
  [ -f "$1" ] && readlink "$1"
}
engine() {
  case "$1" in
    [Cc][Pp]2[KkGg]|[Cc][Pp]2[KkGg][-._0-9]*) return 0 ;;
  esac
  [ -n "$custom" ] && [ "$1" = "$custom" ]
}
printf 'CPST1\0'
for dir in "$root"/[0-9]*; do
  IFS= read -r comm < "$dir/comm" || continue
  if ! engine "$comm"; then
    # A Linux comm can be a 15-byte prefix of a longer executable name.
    case "$custom" in
      "$comm"?*) case "$comm" in ???????????????) ;; *) continue ;; esac ;;
      *) continue ;;
    esac
  fi
  target=$(readlink "$dir/exe") || {
    [ ! -d "$dir" ] || printf 'D\0'
    continue
  }
  name=$(basename "$target")
  engine "$name" || continue
  cwd=$(readlink "$dir/cwd") || continue
  parent=$(parent_pid "$dir") || continue
  argv=$(base64 < "$dir/cmdline") || continue
  [ -n "$argv" ] || continue
  stdout=$(redirect "$dir/fd/1")
  stderr=$(redirect "$dir/fd/2")
  ancestor=$parent
  launch=
  depth=0
  while [ "$depth" -lt 8 ] && [ "$ancestor" -gt 1 ]; do
    launcher=$root/$ancestor
    IFS= read -r comm < "$launcher/comm" || break
    case "$comm" in
      mpirun*|mpiexec*|orterun*|orted|prterun*|prted|hydra_pmi_proxy|hydra_bstrap_pr*|pmi_proxy|srun|jsrun) ;;
      *) break ;;
    esac
    launch=$ancestor
    [ -n "$stdout" ] || stdout=$(redirect "$launcher/fd/1")
    [ -n "$stderr" ] || stderr=$(redirect "$launcher/fd/2")
    ancestor=$(parent_pid "$launcher") || break
    depth=$((depth+1))
  done
  set --
  for fd in "$dir"/fd/[0-9]*; do
    case "$fd" in */0|*/1|*/2) continue ;; esac
    [ -f "$fd" ] || continue
    num=$(basename "$fd")
    while read -r field value rest; do
      [ "$field" = flags: ] || continue
      # fdinfo flags are octal. O_WRONLY and O_RDWR end in 1 and 2.
      case "$value" in
        *[12]) file=$(readlink "$fd") && set -- "$@" "$file" ;;
      esac
      break
    done < "$dir/fdinfo/$num"
  done
  [ -d "$dir" ] || continue
  printf '%s\0' P "$(basename "$dir")" "$parent" "$name" "$cwd" "$stdout" "$stderr" "$launch" "$argv" "$#" "$@"
done 2>/dev/null
exit 0
`;

function decodeList(data) {
  if (!Buffer.isBuffer(data)) return String(data || '').replaceAll('\0','');
  const utf16=data.includes(0) || (data[0]===255 && data[1]===254);
  return data.toString(utf16 ? 'utf16le' : 'utf8');
}
function names(data) {
  return [...new Set(decodeList(data).split(/\r?\n/).map(s=>s.trim()).filter(
    s=>/^[\p{L}\p{N}_][\p{L}\p{N}_. -]*[\p{L}\p{N}_-]$|^[\p{L}\p{N}_]$/u.test(s)
  ))];
}
function usable(file) {
  return file?.startsWith('/') && !file.endsWith(' (deleted)') && !/^\/(?:proc|sys|dev(?!\/shm(?:\/|$)))\//.test(file) ? file : '';
}
function parseProbe(data,distro,custom) {
  const parts=data.toString('utf8').split('\0');
  let i=0,denied=false;
  const processes=[];
  if(parts[i++]!=='CPST1')throw Error('probe');
  while(i<parts.length && parts[i]) {
    const kind=parts[i++];
    if(kind==='D'){denied=true;continue;}
    if(kind!=='P' || i+9>parts.length)throw Error('probe');
    const pid=+parts[i++],ppid=+parts[i++],exe=parts[i++],cwd=usable(parts[i++]);
    const stdout=usable(parts[i++]),stderr=usable(parts[i++]),launchPid=Number(parts[i++])||null;
    const args=Buffer.from(parts[i++],'base64').toString('utf8').replace(/\0$/,'').split('\0');
    const count=Number(parts[i++]);
    if(!Number.isSafeInteger(count)||count<0||count>parts.length-i)throw Error('probe');
    const open=parts.slice(i,i+count).map(usable).filter(Boolean);i+=count;
    if(args.slice(1).some(s=>/^--?(?:help|version|revision|xml|html-manual|h|v)$/i.test(s)))continue;
    if(!pid || !cwd || !(exe===custom || /^cp2k(?:$|\d|[-._](?:[ps](?:opt|smp)|mpi|gpu|cpu|omp|cuda|serial|parallel|\d+)(?:$|[-._]))/i.test(exe)
      || args.slice(1).some(a=>/^(?:-i|-o|--input|--output)(?:=|$)|\.(?:inp|restart)$/i.test(a)) ))continue;
    const outputs=new Set();
    for(let j=1;j<args.length;j++){
      const opt=/^(?:-o|--?output)(?:=(.+))?$/.exec(args[j]);
      const file=opt && (opt[1] || args[j+1]);
      if(file)outputs.add(posix.resolve(cwd,file));
    }
    const files=[...new Set(open.filter(f=>outputs.has(f) || /\.(?:out|log|ener|output|err)(?:\.\d+)?$/i.test(f)))];
    const trajectories=[...new Set(open.filter(f=>/\.(?:ext)?xyz$/i.test(f)))];
    processes.push({...(trajectories.length?{trajectories}:{}),platform:'wsl',distro,pid,ppid,launchPid,exe,argv:args,cwd,stdout,stderr,files});
  }
  return {processes,warnings:denied?[distro+' 中有计算进程的运行信息不可读。']:[]};
}

async function scanLinux({executable}={},run=execute) {
  const opts={windowsHide:true,encoding:'buffer',timeout:8500,maxBuffer:8*1024*1024};
  const list=async args=>names((await run('wsl.exe',['--list',...args,'--quiet'],opts)).stdout);
  let running;
  try{
    running=await list(['--running']);
    // Some WSL versions print a localized sentence when nothing is running.
    // Cross-check ambiguous lines without opening any distribution.
    if(running.some(n=>/\s/.test(n))){
      const installed=new Set(await list([]));
      running=running.filter(n=>installed.has(n));
    }
  }catch(e){
    return {processes:[],warnings:e.code==='ENOENT'?[]:['无法列出运行中的 WSL 发行版。']};
  }
  let custom=win32.basename(String(executable||''));
  if(/^(?:ba|da|z|k)?sh$|^(?:python[\d.]*|perl|node|env|mpirun.*|mpiexec.*)$/i.test(custom))custom='';
  const scans=await Promise.all(running.map(async distro=>{
    try{
      const {stdout}=await run('wsl.exe',['-d',distro,'--cd','/','--exec','/bin/sh','-c',probe,'cp2k-scan',custom],opts);
      return parseProbe(stdout,distro,custom);
    }catch(e){
      return {processes:[],warnings:[distro+(e.killed?' 进程检测超时。':' 进程信息不可用，请检查发行版和访问权限。')]};
    }
  }));
  return {processes:scans.flatMap(r=>r.processes),warnings:scans.flatMap(r=>r.warnings)};
}
module.exports={scanLinux};
