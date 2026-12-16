'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {scanWindows,splitCommandLine,decodeProcesses}=require('../discover-windows.cjs');

test('Windows command lines retain quoted Unicode paths, UNC names and empty arguments',()=>{
  const line='  "D:\\程序 Files\\cp2k.psmp.exe"  -i "\\\\host\\share\\测试 1.inp"\t--output="E:\\run 02\\job.out" "" ';
  assert.deepEqual(splitCommandLine(line),[
    'D:\\程序 Files\\cp2k.psmp.exe','-i','\\\\host\\share\\测试 1.inp','--output=E:\\run 02\\job.out',''
  ]);
  assert.deepEqual(splitCommandLine('calc "D:\\dir a\\\\" "a\\"b" "c""d" trailing\\'),[
    'calc','D:\\dir a\\','a"b','c"d','trailing\\'
  ]);
});

test('absolute Windows outputs are normalized and MPI ranks retain a launcher identifier',()=>{
  const row={name:'cp2k.exe',exe:'D:\\bin\\cp2k.exe',pid:42,ppid:17,mpi:true,
    line:'cp2k.exe -i run.inp -o "D:\\测 试\\job.out" --output="D:/测 试/job.out" -output \\\\server\\share\\x.log'};
  const {processes,warnings}=decodeProcesses([row]);
  assert.deepEqual(warnings,[]);
  assert.deepEqual(processes,[{
    platform:'windows',pid:42,ppid:17,launchPid:17,exe:row.exe,argv:splitCommandLine(row.line),
    cwd:'',stdout:'',files:['D:\\测 试\\job.out','\\\\server\\share\\x.log']
  }]);
});

test('relative, drive-relative and rooted paths are never resolved against Studio',()=>{
  const row={name:'cp2k.exe',pid:18,ppid:11,line:'cp2k.exe -o relative.out -o C:drive.out -o \\root.out'};
  const {processes:[job]}=decodeProcesses([row]);
  assert.deepEqual(job.files,[]);
  assert.equal(job.cwd,'');
  assert.equal(job.stdout,'');
  assert.equal(job.launchPid,undefined);
  assert.equal(job.exe,row.name);
});

test('unreadable command lines are reported and non-calculation modes are excluded',()=>{
  const row={name:'cp2k.exe',pid:123,ppid:1,line:null};
  const {processes,warnings}=decodeProcesses([row,...['--version','-h','--help','--xml','--html-manual']
    .map(flag=>({...row,line:'cp2k.exe '+flag}))]);
  assert.equal(processes.length,1);
  assert.deepEqual(processes[0].argv,['cp2k.exe']);
  assert.match(warnings.join(' '),/1 个计算进程/);
});

test('other platforms skip Windows discovery',{skip:process.platform==='win32'},async()=>{
  assert.deepEqual(await scanWindows(),{processes:[],warnings:[]});
});
