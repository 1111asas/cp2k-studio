// SPDX-License-Identifier: GPL-2.0-or-later
// User-local transcript storage. Keep provider credentials, attachments and tool traces out of it.
'use strict';
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path');

function serviceKey(profile){
  return createHash('sha256').update(JSON.stringify(
    ['id','protocol','url','model'].map(key=>String(profile?.[key]||''))
  )).digest('hex');
}
function serviceName(profile){
  if(profile?.protocol==='local')return '本地摘要';
  return [profile?.name,profile?.model].filter(Boolean).join(' · ').slice(0,120)||'AI 助手';
}
function normalize(entries){
  if(!Array.isArray(entries)||!entries.length)throw Error('没有可保存的消息。');
  const items=entries.map(row=>{
    if(!['user','assistant'].includes(row?.role)||typeof row.content!=='string')throw Error('对话内容不完整。');
    const item={role:row.role,content:row.content};
    if(row.workbench===true)item.workbench=true;
    if(row.role==='assistant'&&typeof row.label==='string')item.label=row.label.slice(0,120);
    return item;
  });
  const title=(items.find(x=>x.role==='user')||items[0]).content.replace(/\s+/g,' ').trim();
  return {title:Array.from(title).slice(0,84).join('')||'新对话',data:JSON.stringify(items)};
}
function openStore(filename){
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout=1500; PRAGMA secure_delete=ON;'+
    'CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,updated INTEGER NOT NULL,'+
    'title TEXT NOT NULL,provider TEXT NOT NULL,service TEXT NOT NULL,data TEXT NOT NULL);'+
    'CREATE INDEX IF NOT EXISTS thread_order ON threads(updated DESC);');
  const fields='id,revision,updated,title,provider';
  const get=db.prepare('SELECT '+fields+',service,data FROM threads WHERE id=?');
  const create=db.prepare('INSERT INTO threads (id,revision,updated,title,provider,service,data) VALUES (?,1,?,?,?,?,?)');
  const update=db.prepare('UPDATE threads SET revision=revision+1,updated=?,title=?,provider=?,data=? WHERE id=? AND revision=? AND service=?');
  const remove=db.prepare('DELETE FROM threads WHERE id=? AND revision=?');
  const all=db.prepare('SELECT '+fields+' FROM threads ORDER BY updated DESC,rowid DESC');
  const find=db.prepare('SELECT '+fields+' FROM threads t WHERE instr(lower(t.provider),lower(?)) OR EXISTS '+
    "(SELECT 1 FROM json_each(t.data) m WHERE instr(lower(json_extract(m.value,'$.content')),lower(?))) ORDER BY updated DESC,t.rowid DESC");
  return {
    list({query=''}={}){
      const q=String(query).trim();
      return q?find.all(q,q):all.all();
    },
    load({id,profile}){
      const row=get.get(id);
      if(!row)throw Error('这条对话已在其他窗口删除。');
      const {data,service,...meta}=row;
      return {...meta,sameService:service===serviceKey(profile),entries:JSON.parse(data)};
    },
    save({id,revision,profile,entries}){
      const {title,data}=normalize(entries),key=serviceKey(profile),provider=serviceName(profile),updated=Date.now();
      if(id){
        const changed=update.run(updated,title,provider,data,id,revision,key);
        if(changed.changes)return {id,revision:revision+1};
        const old=get.get(id);
        if(!old)throw Error('这条对话已删除。请新建对话。');
        if(old.service!==key)throw Error('对话服务已切换，请新建对话。');
        // A different process or a detached panel has continued the same thread.
        // Save this branch under its own identity instead of overwriting that reply.
      }
      const next=randomUUID();
      create.run(next,updated,title,provider,key,data);
      return {id:next,revision:1,forked:!!id};
    },
    remove({id,revision}){
      if(!remove.run(id,revision).changes)throw Error('该对话已更新或删除，请重新打开历史记录。');
      return true;
    },
    close(){db.close();}
  };
}
function registerChatHistory({app,handler}){
  let store;
  handler('chatHistory',(action,params)=>{
    if(action==='copy'&&typeof params?.text==='string'){
      require('electron').clipboard.writeText(params.text);return true;
    }
    if(action==='paste'){
      // Route the native edit command to the focused textarea. Never read clipboard
      // contents into IPC or grant a document permission to inspect the clipboard.
      const target=require('electron').BrowserWindow.getFocusedWindow();
      if(!target)return false;
      target.webContents.paste();return true;
    }
    if(!['list','load','save','remove'].includes(action))throw Error('不支持的对话操作。');
    store??=openStore(path.join(app.getPath('userData'),'chat-history.sqlite'));
    return store[action](params);
  });
  app.once('will-quit',()=>store?.close());
}
module.exports={openStore,registerChatHistory};
