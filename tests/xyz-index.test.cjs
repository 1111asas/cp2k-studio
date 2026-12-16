'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {build} = require('../xyz-index.cjs');
const D = require('../domain/imports.js');

async function example(t, data) {
  // Keep test fixtures on the project filesystem.
  const dir = await fs.mkdtemp(path.join(__dirname,'xyz-test-'));
  const file = path.join(dir,'轨迹.xyz');
  t.after(async()=>{await fs.unlink(file);await fs.rmdir(dir);});
  await fs.writeFile(file,data);
  return file;
}

test('random XYZ access honors UTF-8 byte offsets, blank comments, CRLF, and EOF without a newline',async t=>{
  const parts = ['1\r\n第 1 步 i = 70\r\nO 1.0 2 3\r\n','1\n\nH 0 0 4\n','2\nMD Step number 90\nSi 1 2 3\nO 1 2 4'];
  const file=await example(t,'\uFEFF'+parts.join('\r\n'));
  const index=await build(file);
  assert.equal(index.atoms,1);assert.equal(index.frames,3);assert.deepEqual(index.steps,[70,null,90]);
  assert.deepEqual(index.segments,[{firstFrame:1,atoms:1,frames:2},{firstFrame:3,atoms:2,frames:1}]);
  for (const i of [2,0,1,2]) assert.equal(await index.read(i),parts[i]);
  assert.equal(D.read(await index.read(2),{name:'t.xyz'}).atoms,2);
  for (const i of [3,-1,1.1,'1']) await assert.rejects(()=>index.read(i),/范围/);
});

test('reads header and UTF-8 comments straddling 512 KiB chunks',async t=>{
  const a='1\ni = 10\nO 0 0 0\n',b='1\n'+('q'.repeat(512*1024-4))+' 轨迹 i = 40\nH 3 4 5\n';
  const file=await example(t,a+' '.repeat(512*1024-Buffer.byteLength(a)-1)+b);
  const index=await build(file);
  assert.deepEqual(index.steps,[10,40]);assert.equal((await index.read(1)).trim(),b.trim());
});

test('indexed snapshots ignore unfinished trailing frames and detect truncation before reading',async t=>{
  const file=await example(t,'1\nstep 5\nH 1 1 1\n2\nstep 6\nO 0 0 0\n');
  const index=await build(file);
  assert.equal(index.frames,1);assert.match(index.warnings.join(''),/尚未写完/);
  await fs.appendFile(file,'H 0 1 0\n');
  assert.match(await index.read(0),/step 5/);assert.equal((await build(file)).frames,2);
  await fs.truncate(file,4);await assert.rejects(()=>index.read(0),/重新打开/);
  await assert.rejects(()=>build(file),/完整帧/);
});
test('indexing a malformed file gives the exact line',async t=>{
  const file=await example(t,'1\n\nO 0 0 0\nbad header\n');
  await assert.rejects(()=>build(file),/第 4 行/);
});

