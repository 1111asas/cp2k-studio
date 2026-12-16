'use strict';
const {execFile}=require('node:child_process');
const execute=require('node:util').promisify(execFile);
const path=require('node:path').win32;

// Windows quotes can start in the middle of a token. Only backslashes immediately
// before a quote have special meaning, so UNC prefixes must survive unchanged.
function splitCommandLine(command) {
  const args=[];
  let i=0;
  while(i<command.length){
    while(/[ \t]/.test(command[i]))i++;
    if(i===command.length)break;
    let quoted=false,token='';
    while(i<command.length&&(quoted||!/[ \t]/.test(command[i]))){
      const start=i;
      while(command[i]==='\\')i++;
      const n=i-start;
      if(command[i]!=='"'){
        token+='\\'.repeat(n);
        if(i<command.length&&(quoted||!/[ \t]/.test(command[i])))token+=command[i++];
        continue;
      }
      token+='\\'.repeat(Math.floor(n/2));i++;
      if(n%2)token+='"';
      else if(quoted&&command[i]==='"'){token+='"';i++;}
      else quoted=!quoted;
    }
    args.push(token);
  }
  return args;
}

function absoluteOutputs(argv) {
  const outputs=new Set();
  for(let i=1;i<argv.length;i++){
    const match=/^--?o(?:utput)?(?:=(.*))?$/i.exec(argv[i]);
    if(!match)continue;
    const file=match[1]??argv[++i];
    // A leading single backslash is relative to the missing current drive.
    if(file&&/^(?:[a-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+[\\/])/i.test(file))outputs.add(path.normalize(file));
  }
  return [...outputs];
}

function queryScript(executable) {
  const base=path.basename(String(executable||''));
  const custom=/[\\/:*?"<>|\x00-\x1f]/.test(base)?'':base;
  // The custom filename is data, never PowerShell syntax or a WQL wildcard.
  const encoded=Buffer.from(custom,'utf8').toString('base64');
  return [
    "$ErrorActionPreference='Stop'",
    "$ProgressPreference='SilentlyContinue'",
    '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
    "$custom=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+encoded+"'))",
    '$filter="Name LIKE \'cp2k%\'"',
    'if($custom){$filter += \' OR Name = "\'+$custom+\'"\'}',
    // Select names before fetching command lines. This excludes Studio windows
    // and avoids querying arbitrary MPI jobs, scripts, command prompts or IDEs.
    '$names=@(Get-CimInstance Win32_Process -Filter $filter -Property Name |',
    "  Where-Object { $_.Name -eq $custom -or ($_.Name -match '^cp2k(?:[._0-9-]|$)' -and $_.Name -notmatch '^cp2k[._-](?:studio|setup|gui|viewer|launcher|uninstall)(?:[._-]|$)') } |",
    '  Select-Object -ExpandProperty Name -Unique)',
    'if(!$names.Count){[Console]::Write("[]");exit 0}',
    '$target=($names | ForEach-Object {\'Name = "\'+$_+\'"\'}) -join " OR "',
    '$jobs=@(Get-CimInstance Win32_Process -Filter $target -Property ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine)',
    '$parents=@{}',
    'foreach($parentId in ($jobs.ParentProcessId | Sort-Object -Unique)){',
    '  if(!$parentId){continue}',
    '  $p=Get-CimInstance Win32_Process -Filter ("ProcessId="+[uint32]$parentId) -Property Name -ErrorAction SilentlyContinue',
    "  if($p.Name -match '^(?:mpiexec(?:\\.hydra)?|mpirun(?:\\.openmpi)?|orterun|prterun|smpd|hydra_pmi_proxy|hydra_bstrap_proxy)\\.exe$'){$parents[$parentId]=$true}",
    '}',
    '$rows=@(foreach($j in $jobs){',
    '  [pscustomobject]@{pid=$j.ProcessId;ppid=$j.ParentProcessId;name=$j.Name;exe=$j.ExecutablePath;line=$j.CommandLine;mpi=!!$parents[$j.ParentProcessId]}',
    '})',
    '[Console]::Write((ConvertTo-Json -InputObject $rows -Depth 3 -Compress))'
  ].join('\n');
}

function decodeProcesses(rows) {
  const processes=[],warnings=[];
  let inaccessible=0;
  for(const row of rows){
    const exe=row.exe||row.name;
    const argv=splitCommandLine(row.line||'');
    if(!argv.length){argv.push(exe);inaccessible++;}
    if(argv.slice(1).some(s=>/^--?(?:help|version|revision|xml|html-manual|h|v)$/i.test(s)))continue;
    // Win32_Process does not expose a reliable working directory or open
    // stdout handle. Never substitute Studio's cwd or the executable directory.
    processes.push({platform:'windows',pid:row.pid,ppid:row.ppid,exe,argv,
      cwd:'',stdout:'',files:absoluteOutputs(argv),...(row.mpi?{launchPid:row.ppid}:{})});
  }
  if(inaccessible)warnings.push('Windows 有 '+inaccessible+' 个计算进程的启动参数不可读，请手动选择输出日志。');
  return {processes,warnings};
}

async function scanWindows({executable}={}) {
  if(process.platform!=='win32')return {processes:[],warnings:[]};
  const root=process.env.SystemRoot||process.env.windir;
  const shell=root?path.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
  const script=Buffer.from(queryScript(executable),'utf16le').toString('base64');
  try{
    const result=await execute(shell,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',script],
      {windowsHide:true,timeout:12000,maxBuffer:4*1024*1024,encoding:'utf8'});
    return decodeProcesses(JSON.parse(result.stdout.trim()));
  }catch(e){
    return {processes:[],warnings:[e.killed?'Windows 进程检测超时，请重试。':'Windows 进程检测失败，请检查系统 PowerShell 和 CIM 服务，或直接打开输出日志。']};
  }
}
module.exports={scanWindows,splitCommandLine,decodeProcesses};
