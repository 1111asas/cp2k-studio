'use strict';
const {randomUUID,createHash}=require('node:crypto');
const path=require('node:path');
const {normalize:normWs}=require('./domain/chat-workspace.js');

function serviceKey(profile){
  return createHash('sha256').update(JSON.stringify(
    ['id','protocol','url','model'].map(key=>String(profile?.[key]||''))
  )).digest('hex');
}
function serviceName(profile){
  if(profile?.protocol==='local')return '本地摘要';
  return [profile?.name,profile?.model].filter(Boolean).join(' · ').slice(0,120)||'AI 助手';
}
function attachmentRef(file,assets){
  const name=String(file?.name||'附件').split(/[\\/]/).at(-1).slice(-180);
  let mime='text/plain',bytes;
  if(typeof file?.image==='string'&&file.image.length<6*1024*1024){
    const match=/^data:(image\/(?:png|jpeg|webp));base64,/.exec(file.image);
    if(!match)throw Error('图片格式不支持。');
    mime=match[1];bytes=Buffer.from(file.image.slice(match[0].length),'base64');
    const valid=mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):
      mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
    if(!valid||bytes.length>4*1024*1024)throw Error('图片数据无效或超过大小限制。');
  }else if(typeof file?.text==='string'&&Buffer.byteLength(file.text)<=256*1024){
    bytes=Buffer.from(file.text,'utf8');
  }else throw Error('附件格式或大小无效。');
  const key=createHash('sha256').update(mime).update(bytes).digest('hex');
  assets.set(key,{mime,bytes});
  return {name,key};
}
function normalize(entries){
  const assets=new Map();
  if(!Array.isArray(entries)||!entries.length)throw Error('没有可保存的消息。');
  const items=entries.map(row=>{
    if(!['user','assistant'].includes(row?.role)||typeof row.content!=='string')throw Error('对话内容不完整。');
    const item={role:row.role,content:row.content};
    if(row.workbench===true)item.workbench=true;
    if(row.role==='assistant'&&typeof row.label==='string')item.label=row.label.slice(0,120);
    if(row.failed===true)item.failed=true;
    if(row.role==='user'&&Array.isArray(row.files)&&row.files.length){
      if(row.files.length>8)throw Error('单条消息最多包含 8 个附件。');
      item.files=row.files.map(f=>attachmentRef(f,assets));
    }
    if(row.role==='assistant'&&Array.isArray(row.steps)&&row.steps.length)
      item.steps=row.steps.slice(0,256).filter(step=>typeof step?.name==='string').map(step=>({name:step.name.slice(0,100),ok:step.ok===true}));
    return item;
  });
  const title=(items.find(x=>x.role==='user')||items[0]).content.replace(/\s+/g,' ').trim();
  return {title:Array.from(title).slice(0,84).join('')||items[0]?.files?.[0]?.name||'新对话',data:JSON.stringify(items),assets};
}
function openStore(filename){
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA busy_timeout=1500; PRAGMA secure_delete=ON;'+
    'CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,updated INTEGER NOT NULL,'+
    "title TEXT NOT NULL,provider TEXT NOT NULL,service TEXT NOT NULL,workspace TEXT NOT NULL DEFAULT '',data TEXT NOT NULL);"+
    'CREATE INDEX IF NOT EXISTS thread_order ON threads(updated DESC);'+
    'PRAGMA foreign_keys=ON;'+
    'CREATE TABLE IF NOT EXISTS chat_assets(key TEXT PRIMARY KEY,mime TEXT NOT NULL,data BLOB NOT NULL);'+
    'CREATE TABLE IF NOT EXISTS chat_asset_refs(thread TEXT REFERENCES threads(id) ON DELETE CASCADE,key TEXT REFERENCES chat_assets(key),PRIMARY KEY(thread,key));'+
    'CREATE INDEX IF NOT EXISTS chat_asset_key ON chat_asset_refs(key);');
  db.function('workspace_key',{deterministic:true},normWs);
  transaction(()=>{
    if(!db.prepare('PRAGMA table_info(threads)').all().some(c=>c.name==='workspace'))
      db.exec("ALTER TABLE threads ADD COLUMN workspace TEXT NOT NULL DEFAULT ''");
  });
  const putAsset=db.prepare('INSERT OR IGNORE INTO chat_assets(key,mime,data) VALUES(?,?,?)');
  const attach=db.prepare('INSERT INTO chat_asset_refs(thread,key) VALUES(?,?)');
  const detach=db.prepare('DELETE FROM chat_asset_refs WHERE thread=?');
  const collect=db.prepare('DELETE FROM chat_assets WHERE NOT EXISTS(SELECT 1 FROM chat_asset_refs WHERE chat_asset_refs.key=chat_assets.key)');
  const read=db.prepare('SELECT mime,data FROM chat_assets WHERE key=?');
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  const fields='id,revision,updated,title,provider,workspace';
  const get=db.prepare('SELECT '+fields+',service,data FROM threads WHERE id=?');
  const create=db.prepare('INSERT INTO threads (id,revision,updated,title,provider,service,workspace,data) VALUES (?,1,?,?,?,?,?,?)');
  const update=db.prepare('UPDATE threads SET revision=revision+1,updated=?,title=?,provider=?,data=? WHERE id=? AND revision=? AND service=? AND workspace_key(workspace)=?');
  const remove=db.prepare('DELETE FROM threads WHERE id=? AND revision=?');
  const all=db.prepare('SELECT '+fields+' FROM threads ORDER BY updated DESC,rowid DESC');
  const byWs=db.prepare('SELECT '+fields+' FROM threads WHERE workspace_key(workspace)=? ORDER BY updated DESC,rowid DESC');
  const find=db.prepare('SELECT '+fields+' FROM threads t WHERE (? IS NULL OR workspace_key(t.workspace)=?) AND (instr(lower(t.provider),lower(?)) OR EXISTS '+
    "(SELECT 1 FROM json_each(t.data) m WHERE instr(lower(json_extract(m.value,'$.content')),lower(?)))) ORDER BY updated DESC,t.rowid DESC");
  return {
    list({query='',workspace}={}){
      const q=String(query).trim(),ws=workspace===undefined?null:normWs(workspace);
      if(q)return find.all(ws,ws,q,q);
      return ws===null?all.all():byWs.all(ws);
    },
    load({id,profile}){
      const row=get.get(id);
      if(!row)throw Error('这条对话已在其他窗口删除。');
      const {data,service,...meta}=row;
      const entries=JSON.parse(data);
      for(const entry of entries)if(entry.files)entry.files=entry.files.map(({name,key})=>{
        const asset=read.get(key);
        if(!asset)throw Error('历史附件丢失。');
        const bytes=Buffer.from(asset.data);
        return asset.mime==='text/plain'?{name,text:bytes.toString('utf8')}:{name,image:'data:'+asset.mime+';base64,'+bytes.toString('base64')};
      });
      return {...meta,sameService:service===serviceKey(profile),entries};
    },
    save({id,revision,profile,entries,workspace=''}){
      const {title,data,assets}=normalize(entries),key=serviceKey(profile),provider=serviceName(profile),ws=normWs(workspace),updated=Date.now();
      return transaction(()=>{
        let result;
        if(id){
          const changed=update.run(updated,title,provider,data,id,revision,key,ws);
          if(changed.changes)result={id,revision:revision+1};
          else{
            const old=get.get(id);
            if(!old)throw Error('这条对话已删除。请新建对话。');
            if(old.service!==key)throw Error('对话服务已切换，请新建对话。');
            if(normWs(old.workspace)!==ws)throw Error('工作目录已切换，请新建对话。');
          }
        }
        if(!result){
          const next=randomUUID();
          create.run(next,updated,title,provider,key,ws,data);
          result={id:next,revision:1,forked:!!id};
        }
        const old=detach.run(result.id).changes;
        for(const [key,{bytes,mime}] of assets){
          putAsset.run(key,mime,bytes);
          attach.run(result.id,key);
        }
        if(old)collect.run();
        return result;
      });
    },
    remove({id,revision}){
      return transaction(()=>{
        if(!remove.run(id,revision).changes)throw Error('该对话已更新或删除，请重新打开历史记录。');
        collect.run();return true;
      });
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
