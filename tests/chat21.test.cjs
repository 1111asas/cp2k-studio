// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openStore}=require('../history-store.cjs');
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const profile={id:'test',name:'test',protocol:'chat',model:'stub'};
const entries=[{role:'user',content:'',files:[{name:'截图.png',image},{name:'a.inp',text:'&GLOBAL\n&END'}]},
 {role:'assistant',content:'已读取',steps:[{name:'studio_inspect',ok:true,args:'SECRET',output:'SECRET'}]}];
test('attachment-only conversations persist, fork, reopen, and remove unused assets',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-attachments-')),file=path.join(dir,'test.db');
  const store=openStore(file),db=new DatabaseSync(file);
  t.after(()=>{store.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});
  const count=()=>db.prepare('SELECT count(*) AS n FROM chat_assets').get().n;
  const first=store.save({entries,profile});
  assert.equal(store.list()[0].title,'截图.png');
  const updated=store.save({...first,entries,profile}),branch=store.save({...first,entries,profile});
  assert.ok(branch.forked);assert.equal(count(),2);
  assert.deepEqual(store.load({...branch,profile}).entries[0],entries[0]);
  assert.deepEqual(store.load({...updated,profile}).entries[1].steps,[{name:'studio_inspect',ok:true}]);
  assert.doesNotMatch(db.prepare('SELECT data FROM threads').get().data,/base64|SECRET/);
  assert.throws(()=>store.save({...updated,entries:[{role:'user',content:'',files:[{name:'x',image:'data:image/svg+xml;base64,eA=='}]}],profile}),/格式/);
  store.remove(updated);assert.equal(count(),2);
  store.remove(branch);assert.equal(count(),0);
});
