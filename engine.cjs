'use strict';
const path = require('node:path').win32;
const fs = require('node:fs');
const {execFile} = require('node:child_process');
const execute = require('node:util').promisify(execFile);

function linuxPath(value, distro) {
  if (value.startsWith('/')) return value;
  const unc = /^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)(\\.*)?$/i.exec(value);
  if (unc) {
    if (distro && unc[1].toLowerCase() !== distro.toLowerCase()) throw new Error('所选路径属于另一个 WSL 发行版。');
    return (unc[2] || '/').replaceAll('\\','/');
  }
  if (/^[A-Za-z]:[\\/]/.test(value)) return '/mnt/' + value[0].toLowerCase() + value.slice(2).replaceAll('\\','/');
  throw new Error('请填写绝对路径。WSL 支持 Linux 路径、WSL 共享和本机盘符。');
}
function int(value, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('并行参数需要 1 到 '+max+' 的整数。');
  return n;
}
function variables(text) {
  const env = {};
  for (const row of (text || '').split(/\r?\n/)) {
    if (!row.trim() || row.trim().startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(row.trim());
    if (!m || !/^(CP2K_|OMP_|MKL_|OPENBLAS_|OMPI_MCA_|HWLOC_|GOTO_|MALLOC_)/.test(m[1])) {
      throw new Error('环境变量请逐行填写 CP2K_、OMP_ 等名称及值，例如 OMP_PROC_BIND=close');
    }
    env[m[1]]=m[2];
  }
  return env;
}
function spec(settings, resources, dir, env = {}, names = {}) {
  const s = settings, linux = s.engine !== 'windows', bundle = s.engine === 'bundle';
  const mpi = int(s.mpi, 4096), omp = int(s.omp, 4096);
  if(bundle && mpi!==1) throw new Error('内置 SSMP 仅支持 1 个进程，请调整 OMP 线程数。MPI 需要外部并行版 CP2K。');
  const share=[dir,bundle?resources:s.executable,s.dataDir].map(v=>/^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)/i.exec(v||'')?.[1]).find(Boolean);
  const distro=String(s.distro||'').trim()||share||'';
  if (linux && distro && !/^[\p{L}\p{N}_][\p{L}\p{N}_. -]*$/u.test(distro)) throw new Error('请检查 WSL 发行版名，或留空使用系统默认值。');
  const convert = v => linux ? linuxPath(v,distro) : v;
  const root = bundle ? convert(path.join(resources,'engine')) : '';
  if (!bundle && !s.executable) throw new Error('请先配置 CP2K 可执行文件。');
  const bin = bundle ? root+'/bin/cp2k.ssmp' : convert(s.executable);
  const data = s.dataDir ? convert(s.dataDir) : bundle ? root+'/data' : '';
  const cwd = convert(dir);
  const vars = {
    OMP_NUM_THREADS:String(omp), OPENBLAS_NUM_THREADS:'1', MKL_NUM_THREADS:'1',
    ...(linux ? {HWLOC_COMPONENTS:'-gl'} : {}),
    ...(data ? {CP2K_DATA_DIR:data} : {}), ...env, ...variables(s.env)
  };
  const args = ['-i', names.input || 'input.inp', '-o', names.output || 'cp2k.out'];
  const program = mpi === 1 ? bin : linux ? (s.mpiExe || 'mpirun.openmpi') : (s.mpiExe || 'mpiexec.exe');
  if (mpi > 1) {
    args.unshift('-np',String(mpi),bin);
    if (linux && !s.mpiExe) Object.assign(vars,{OMPI_ALLOW_RUN_AS_ROOT:'1',OMPI_ALLOW_RUN_AS_ROOT_CONFIRM:'1'});
  }
  const shell = [...(distro?['-d',distro]:[]), '--cd', cwd, '--exec'];
  return {linux,bin,data,root,cwd,vars,mpi,omp,program,args,shell,
    command: linux ? 'wsl.exe' : program,
    argv: linux ? [...shell,'/usr/bin/env',...Object.entries(vars).map(([k,v])=>k+'='+v),program,...args] : args};
}
async function check(s,resources,dir) {
  const x = spec(s,resources,dir);
  if (!x.linux) {
    try {await fs.promises.access(x.bin);if(x.data)await fs.promises.access(x.data);}
    catch {throw new Error('Windows 内核或数据目录不存在。');}
    if (x.mpi>1) await execute('where.exe',[x.program],{windowsHide:true}).catch(()=>{throw new Error('找不到 MPI 启动器。');});
    return '已找到 Windows 内核与指定路径。';
  }
  const script = [
    'set -eu',
    'test -x "$1" || { echo "找不到可执行内核 $1，检查挂载和执行权限。"; exit 2; }',
    'test -z "$2" || test -d "$2" || { echo "找不到数据目录 $2"; exit 3; }',
    'test "$3" = 1 || command -v "$4" >/dev/null || { echo "未安装 MPI 启动器 $4"; exit 4; }',
    'if [ -n "$5" ]; then',
    '  test "$(uname -m)" = x86_64 || { echo "内置程序需要 x86-64 Linux。"; exit 5; }',
    '  test -r "$5/data/BASIS_MOLOPT" && test -r "$5/data/GTH_POTENTIALS" || { echo "缺少内置数据文件。"; exit 6; }',
    '  OMP_NUM_THREADS=1 "$1" --version | head -n 1 | grep -F "CP2K version 2026.2" || { echo "内置 CP2K 启动检查失败。"; exit 7; }',
    'fi',
    'printf "%s · %s" "$(uname -m)" "$(nproc) CPUs"'
  ].join('\n');
  try {
    const result = await execute('wsl.exe',[...x.shell,'/bin/sh','-c',script,'check',x.bin,x.data,String(x.mpi),x.program,x.root],{windowsHide:true,timeout:25000});
    return '已找到内核 · '+result.stdout.trim();
  } catch (e) {
    const msg = String(e.stdout || e.stderr || '').replace(/\0/g,'').trim().slice(-480);
    throw new Error(msg || 'WSL 检查失败，请确认发行版、运行库与文件路径。');
  }
}
module.exports = {linuxPath,variables,spec,check};

