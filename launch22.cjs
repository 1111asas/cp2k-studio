'use strict';
// The journal is shared by independent desktop processes. A row is durable
// before the scheduler or detached helper can see a launch request.
const {createHash,randomUUID}=require('node:crypto');
const path=require('node:path'),fs=require('node:fs/promises');
const digest=x=>createHash('sha256').update(x).digest('hex');
const compact=job=>{
  // Receipts contain the identity and paths needed to reconnect, never file contents or environment.
  const keys='requestId id profileId jobId jobName scheduler pid startTicks bootId started dir file input state stderr remoteState project runType name startStep totalSteps date mpi omp live managed executable hosted remoteId remoteDir remotePath remoteHost remoteJobId remoteScheduler'.split(' ');
  return Object.fromEntries(keys.filter(k=>job[k]!==undefined).map(k=>[k,job[k]]));
};
function createJournal(root){
  const db=new (require('node:sqlite').DatabaseSync)(path.join(root,'submissions.sqlite'));
  db.exec('PRAGMA busy_timeout=120; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS request (id TEXT PRIMARY KEY,scope TEXT,dir TEXT,fingerprint TEXT,stage TEXT,created INTEGER,project TEXT,job TEXT); CREATE INDEX IF NOT EXISTS timeline ON request(scope,stage,created DESC); CREATE INDEX IF NOT EXISTS destination ON request(scope,dir); CREATE INDEX IF NOT EXISTS content ON request(scope,fingerprint)');
  for(const name of ['runId','native']){
    if(!db.prepare('PRAGMA table_info(request)').all().some(x=>x.name===name)){
      try{db.exec('ALTER TABLE request ADD COLUMN '+name+' TEXT');}catch(e){if(!/duplicate column/i.test(e.message))throw e;}
    }
  }
  const accepted=(scope,native=false,limit=256)=>db.prepare("SELECT "+(native?'native':'job')+" AS data FROM request WHERE scope=? AND stage='accepted' ORDER BY created DESC LIMIT ?").all(scope,limit).filter(r=>r.data).map(r=>JSON.parse(r.data));
  const get=id=>db.prepare('SELECT * FROM request WHERE id=?').get(id);
  const list=scope=>db.prepare("SELECT id AS requestId,dir,created,project,stage FROM request WHERE scope=? AND stage!='accepted' ORDER BY created DESC").all(scope);
  const finalize=(id,job,native)=>db.prepare("UPDATE request SET stage='accepted',job=?,native=? WHERE id=?")
    .run(JSON.stringify(compact(job)),native?JSON.stringify(compact(native)):null,id);
  const snapshotPath=id=>path.join(root,'models',digest(id)+'.json');
  async function snapshot(job){
    if(!job?.requestId)return job;
    try{return {...job,modelSnapshot:JSON.parse(await fs.readFile(snapshotPath(job.requestId),'utf8'))};}
    catch(e){if(e.code==='ENOENT')return job;return {...job,modelWarning:'建模快照读取失败，请核对原子编号。'};}
  }
  async function submit(scope,p,launch){
    const id=p.requestId||randomUUID();
    if(typeof id!=='string'||id.length>256||!id.trim())throw Error('提交标识无效。');
    const dir=scope==='local'?path.resolve(p.dir).toLowerCase():path.posix.normalize(p.dir);
    const fingerprint=digest(JSON.stringify([p.text,p.env,p.mpi,p.omp,p.hosted||null]));
    const start=Date.now();
    db.exec('BEGIN IMMEDIATE');
    try{
      db.prepare("DELETE FROM request WHERE stage='preparing' AND created<?").run(start-600000);
       const known=get(id);
      if(known){
        if(known.scope!==scope||known.fingerprint!==fingerprint||known.dir!==dir)throw Error('该请求已关联其他输入或目录。');
        if(known.stage!=='accepted')throw Error('上次提交待核实，请在任务页核对回执。');
        db.exec('COMMIT');return snapshot({...JSON.parse(known.job),reused:true});
      }
      const runId=typeof p.workflowRunId==='string'&&p.workflowRunId.length<=256?p.workflowRunId:'';
      // A batch can outlast the double-click guard. Keep its chosen directories
      // reserved for the same run, including after restoring a checkpoint.
      const conflict=db.prepare(`SELECT dir,stage FROM request WHERE scope=? AND
        ((dir=? AND (stage!='accepted' OR created>? OR (? != '' AND runId=?)))
         OR (fingerprint=? AND (?='' OR COALESCE(runId,'')!=?) AND (stage!='accepted' OR created>?))) LIMIT 1`)
        .get(scope,dir,start-4500,runId,runId,fingerprint,runId,runId,start-4500);
      if(conflict)throw Error((conflict.stage==='accepted'?'刚刚已提交':'已有相同任务提交中或待核实')+' · '+conflict.dir+'，请在任务页查看。');
      db.prepare('INSERT INTO request(id,scope,dir,fingerprint,stage,created,project,runId) VALUES(?,?,?,?,?,?,?,?)').run(id,scope,dir,fingerprint,'preparing',start,String(p.project||''),runId);
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}
    let issued=false,native;
    const mark=job=>{
      if(!db.prepare("UPDATE request SET stage='unconfirmed',job=? WHERE id=? AND stage='preparing' AND created=?").run(JSON.stringify(compact({...job,requestId:id})),id,start).changes)
         throw Error('提交准备已超时，请重新检查。');
      native=job;issued=true;
    };
    try{
      const {modelSnapshot,...data}=p;
      if(modelSnapshot){
        await fs.mkdir(path.join(root,'models'),{recursive:true});
        await fs.writeFile(snapshotPath(id),JSON.stringify(modelSnapshot),{mode:0o600});
      }
      const job=await launch({...data,requestId:id,beforeIssue:mark});
      const {modelSnapshot:ignored,...receipt}=job;
      receipt.requestId=id;
      finalize(id,receipt,native);
      return {...receipt,modelSnapshot};
    }catch(e){
      if(!issued){db.prepare("DELETE FROM request WHERE id=? AND stage='preparing'").run(id);throw e;}
      throw Error('提交回执待核实，请在「任务 → 恢复中心」查找原作业。'+e.message);
    }
  }
  async function reconcile(scope,id,recover){
    const row=get(id);
    if(!row||row.scope!==scope)throw Error('请选择原计算位置。');
    if(row.stage==='accepted')return snapshot(JSON.parse(row.job));
    if(!row.job)throw Error('仍在准备提交，尚无调度记录。');
    const receipt=await recover(JSON.parse(row.job));
    if(!receipt?.file)throw Error('待核实，未找到匹配的原始回执。');
    const {native,...result}=receipt;
    result.requestId=id;
    finalize(id,result,native);return snapshot(result);
  }
  return {submit,list,accepted,reconcile,snapshot,close:()=>db.close()};
}
module.exports={createJournal};
