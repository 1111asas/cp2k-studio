'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {scanLinux}=require('../discover-linux.cjs');

const reply=(text,encoding='utf8')=>({stdout:Buffer.from(text,encoding)});
function record({pid=42,exe='cp2k.psmp',cwd='/mnt/x/算例 A',argv=[exe],files=[],stdout='',stderr='',launch=''}={}){
  const encoded=Buffer.from(argv.join('\0')+'\0').toString('base64');
  return ['P',pid,15,exe,cwd,stdout,stderr,launch,encoded,files.length,...files,''].join('\0');
}

test('scans running distributions only and preserves paths, MPI metadata and explicit output names',async()=>{
  const dirs=[];
  const cwd='/mnt/x/算例 A', output='子目录/任务 1.记录';
  const exe='cp2k.psmp', argv=['/opt/chem tools/'+exe,'-i','轨迹 1.inp','-o',output];
  const result=await scanLinux({},async (cmd,args,opts)=>{
    assert.equal(cmd,'wsl.exe');
    assert.equal(opts.windowsHide,true);
    if(args[0]==='--list'){
      return args.includes('--running')?reply('\ufeff实验 Linux 1\r\n实验 Linux 1\r\n','utf16le'):reply('实验 Linux 1\nStopped\n');
    }
    dirs.push(args[1]);
    assert.deepEqual(args.slice(2,7),['--cd','/','--exec','/bin/sh','-c']);
    return reply('CPST1\0'+record({exe,argv,cwd,launch:8,stdout:cwd+'/mpi.log',stderr:cwd+'/mpi.err',
      files:[cwd+'/'+output,cwd+'/state.wfn',cwd+'/trace.ener',cwd+'/trace.ener','/dev/null',cwd+'/old.log (deleted)']}));
  });
  assert.deepEqual(dirs,['实验 Linux 1']);
  assert.deepEqual(result,{warnings:[],processes:[{platform:'wsl',distro:dirs[0],pid:42,ppid:15,exe,cwd,argv,
    launchPid:8,stdout:cwd+'/mpi.log',stderr:cwd+'/mpi.err',files:[cwd+'/'+output,cwd+'/trace.ener']}]});
});

test('no WSL or no running distribution leaves native discovery available',async()=>{
  for(const list of [null,'','\r\n','No running distributions found','没有正在运行的分发。']){
    const calls=[];
    const r=await scanLinux({},async (cmd,args)=>{
      calls.push(args[0]);
      if(list===null)throw Object.assign(Error('wsl.exe'),{code:'ENOENT'});
      return reply(args.includes('--running')?list:'Offline');
    });
    assert.deepEqual(r,{warnings:[],processes:[]});
    assert.ok(calls.every(c=>c==='--list'));
  }
});

test('a distribution timeout and inaccessible /proc entries do not hide other matches',async()=>{
  const r=await scanLinux({},async (cmd,args)=>{
    if(args[0]==='--list')return reply('Lab-A\nLab-B\n');
    if(args[1]==='Lab-A')throw Object.assign(new Error('timeout'),{killed:true});
    return reply('CPST1\0D\0'+record());
  });
  assert.deepEqual(r.processes.map(p=>p.distro),['Lab-B']);
  assert.equal(r.warnings.length,2);
  assert.match(r.warnings[0],/Lab-A.*超时/);
  assert.match(r.warnings[1],/Lab-B.*不可读/);
});

test('configured executable is a literal argument and non-computing tools are ignored',async()=>{
  const exe='my engine $(exit 1)';
  const r=await scanLinux({executable:'/opt/chem/'+exe},async(cmd,args)=>{
    if(args[0]==='--list')return reply('CustomOS\n');
    assert.equal(args.at(-1),exe);
    assert.ok(!args[args.indexOf('-c')+1].includes(exe));
    return reply('CPST1\0'+record({exe})+record({pid:43,exe:'cp2k-viewer'})+
      record({pid:44,exe:'cp2k.psmp',argv:['cp2k.psmp','--version']}));
  });
  assert.deepEqual(r.warnings,[]);
  assert.deepEqual(r.processes.map(p=>p.exe),[exe]);
});

test('POSIX probe inherits MPI redirection and distinguishes writable files from read-only inputs',
  {skip:process.platform!=='linux'},async t=>{
    const fs=require('node:fs/promises'), path=require('node:path');
    const execute=require('node:util').promisify(require('node:child_process').execFile);
    const root=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'cp2k-probe-'));
    t.after(()=>fs.rm(root,{recursive:true,force:true}));
    const cwd=path.join(root,'实验 A');
    await fs.mkdir(cwd);
    async function proc(pid,ppid,exe){
      const dir=path.join(root,String(pid));
      await fs.mkdir(path.join(dir,'fd'),{recursive:true});
      await fs.mkdir(path.join(dir,'fdinfo'));
      await fs.writeFile(path.join(dir,'status'),'Name:\t'+exe+'\nPPid:\t'+ppid+'\n');
      await fs.writeFile(path.join(dir,'comm'),exe.slice(0,15)+'\n');
      await fs.symlink('/opt/test binaries/'+exe,path.join(dir,'exe'));
      await fs.symlink(cwd,path.join(dir,'cwd'));
      await fs.writeFile(path.join(dir,'cmdline'),[exe,'-i','sample.inp','-o','run result',''].join('\0'));
      return async (num,name,flags)=>{
        await fs.writeFile(path.join(cwd,name),'');
        await fs.symlink(path.join(cwd,name),path.join(dir,'fd',String(num)));
        await fs.writeFile(path.join(dir,'fdinfo',String(num)),'pos:\t0\nflags:\t'+flags+'\n');
      };
    }
    const launcher=await proc(50,1,'mpiexec.hydra');
    await launcher(1,'launcher.log','01');
    await launcher(2,'launcher.err','01');
    await proc(51,50,'hydra_pmi_proxy');
    await proc(52,51,'some_other_program');
    const exe='special long binary';
    const fd=await proc(53,51,exe);
    await fd(3,'read-only.log','0100000');
    await fd(4,'run result','0100001');
    await fd(5,'energies.ener','0100002');
    await fd(6,'big.wfn','0100001');
    const r=await scanLinux({executable:'/test/'+exe},async(cmd,args,opts)=>{
      if(args[0]==='--list')return reply('TestOS');
      const shell=args.slice(args.indexOf('--exec')+1);
      shell[2]=shell[2].replace('root=/proc','root="$SIMULATED_PROC"');
      return execute(shell[0],shell.slice(1),{...opts,env:{...process.env,SIMULATED_PROC:root}});
    });
    assert.deepEqual(r.warnings,[]);
    assert.deepEqual(r.processes.map(p=>p.pid),[53]);
    const [p]=r.processes;
    assert.equal(p.launchPid,50);
    assert.equal(p.stdout,cwd+'/launcher.log');
    assert.equal(p.stderr,cwd+'/launcher.err');
    assert.deepEqual(p.files,[cwd+'/run result',cwd+'/energies.ener']);
  });
