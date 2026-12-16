'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {openStore}=require('../history-store.cjs');
const profile={id:'example',protocol:'chat',name:'测试',url:'https://example.invalid/v1',model:'model',apiKey:'NEVER_STORE_THIS_KEY'};
const entries=[{role:'user',content:'收敛了吗？'},{role:'assistant',label:'AI 助手',content:'检测到 hit max_cache\n\n第 108 步',trace:'NEVER_STORE_THIS_TRACE'}];
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'studio-chat-test-')),file=path.join(root,'test.sqlite');
  const stores=[];
  t.after(()=>{for(const db of stores)db.close();fs.rmSync(root,{recursive:true,force:true});});
  return {file,open:()=>{const db=openStore(file);stores.push(db);return db;}};
}
test('saved visible transcript survives reopening and searches message text without returning it in the list',t=>{
  const {open,file}=fixture(t),a=open(),saved=a.save({profile,entries}),b=open();
  const rows=b.list({query:'MAX_cache'});
  assert.equal(rows.length,1);assert.equal(rows[0].title,'收敛了吗？');
  assert.ok(!('data' in rows[0])&&!('entries' in rows[0]));
  assert.equal(b.list({query:'108 步'}).length,1);
  assert.deepEqual(b.list({query:'missing'}),[]);
  const result=b.load({...saved,profile});assert.equal(result.sameService,true);
  assert.equal(result.entries[1].content,entries[1].content);
  assert.deepEqual(Object.keys(result.entries[1]),['role','content','label']);
  const disk=fs.readFileSync(file,'utf8');
  assert.doesNotMatch(disk,/NEVER_STORE_THIS|example\.invalid/);
  assert.throws(()=>a.save({profile,entries:[{role:'system',content:'secret'}]}),/不完整/);
});
test('another provider, endpoint or model can view but cannot silently continue a thread',t=>{
  const {open}=fixture(t),a=open(),saved=a.save({profile,entries});
  for(const change of [{id:'other'},{model:'newModel'},{url:'https://new.example'},{protocol:'responses'}]){
    const other={...profile,...change};
    assert.equal(a.load({...saved,profile:other}).sameService,false);
    assert.throws(()=>a.save({...saved,profile:other,entries}),/服务已切换/);
  }
  assert.equal(a.list().length,1);
});
test('two windows editing a thread create independent branches and stale deletion cannot lose a newer message',t=>{
  const {open}=fixture(t),a=open(),b=open(),saved=a.save({profile,entries});
  const add=(content)=>[...entries,{role:'user',content}];
  const one=a.save({...saved,profile,entries:add('窗口一')});
  const two=b.save({...saved,profile,entries:add('窗口二')});
  assert.equal(one.id,saved.id);assert.equal(one.revision,2);
  assert.notEqual(two.id,one.id);assert.ok(two.forked);
  assert.equal(a.load({...one,profile}).entries[2].content,'窗口一');
  assert.equal(a.load({...two,profile}).entries[2].content,'窗口二');
  assert.throws(()=>b.remove(saved),/更新/);
  assert.equal(b.remove(one),true);
  assert.throws(()=>a.save({...one,profile,entries}),/已删除/);
  assert.equal(b.list().length,1);
});
