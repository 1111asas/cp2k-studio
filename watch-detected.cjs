'use strict';
// One in-memory snapshot per machine. Never take file paths from renderer scan requests.
function catalog({pool,add,bind,describe,local,history}){
  const groups=new Map(),pending=new Map(),observed=new Map();
  const ended=s=>['completed','failed','stopped'].includes(s);
  const xyz=f=>/\.(ext)?xyz$/i.test(f||'')&&!/[-_.](vel|frc|force|velocity)[-_.]/i.test(f);
  function remember(result,s){
    const id=s?.profile.id||'',identity=s?.hostKey||'',at=Date.now();
    const prior=groups.get(id),rows=new Map(),warnings=result.warnings||[];
    const replaced=new Set();
    for(const job of result.jobs){
      const positions=job.outputs?.filter(xyz)||[];
      const trajectory=s?job.remoteTrajectory:positions.length===1?positions[0]:undefined;
      const jobId=JSON.stringify(job.pids);
      replaced.add(jobId);
      const files=job.logs?.length?(job.automatic?job.logs.slice(0,1):job.logs):[{}];
      for(const l of files){
        const log=s?l.remotePath:l.file;
        const title=l.project||job.title||job.exe||'计算';
        const v={title,log,xyz:xyz(trajectory)?trajectory:undefined,runType:l.runType||job.runType};
        const key=(log||v.xyz)?(s?bind(s,v):add(v)):undefined;
        const ref=key||JSON.stringify([job.dir,job.pids,title]);
        if(rows.has(ref))continue;
        const queue=job.queueState||'';
        const status=/^(PD|PENDING|CONFIGURING)$/i.test(queue)?'pending':
          l.ended?'completed':l.failed?'failed':!key?'unlinked':log&&!l.verified?'candidate':'running';
        const row={key,title,status,at,jobId,aux:!!job.shellMode,where:job.location,dir:job.dir};
        rows.set(ref,row);
        if(key&&status==='running'&&ended(observed.get(key)?.status))observed.delete(key);
      }
    }
    if(prior?.identity===identity)for(const [ref,row] of prior.rows){
      if(rows.has(ref)||rows.size>=256)continue;
      if(result.partial){if(row.key||!replaced.has(row.jobId))rows.set(ref,row);continue;}
      if(!row.key)continue;
      rows.set(ref,{...row,status:ended(row.status)?row.status:warnings.length?'unknown':'missing'});
    }
    groups.set(id,{rows,identity,at,warnings});
  }
  function list(){
    const profiles=pool.profiles(),rows=[];
    const records=new Map();
    for(const j of history())if(j.file)records.set(JSON.stringify(['',j.file]),j.status?.state);
    for(const p of profiles)if(p.connected)
      for(const j of pool.jobs(p.id))if(j.remotePath)records.set(JSON.stringify([p.id,j.remotePath]),j.status?.state);
    for(const [id,g] of groups){
      const p=profiles.find(x=>x.id===id);
      if(id&&(!p||p.connected&&g.identity!==pool.session(id).hostKey))continue;
      for(const row of g.rows.values()){
        const src=describe(row.key),live=observed.get(row.key);
        const state=records.get(JSON.stringify([id,src?.name]));
        const status=ended(live?.status)?live.status:ended(state)?state:row.status;
        rows.push({...src,...row,status,remoteId:id,step:live?.step,location:id?p.name||p.host:'本机'});
      }
    }
    return {profiles,rows};
  }
  async function scan(id){
    if(pending.has(id))return pending.get(id);
    const promise=(async()=>{
      const result=id?await pool.discover(id):await local();
      return {count:result.jobs.length,warnings:result.warnings||[]};
    })().finally(()=>pending.delete(id));
    pending.set(id,promise);
    return promise;
  }
  function enriched(file,related){
    if(!related?.trajectory||!xyz(related.trajectory))return;
    const local=groups.get('');
    if(!local)return;
    for(const row of local.rows.values())if(row.key&&describe(row.key)?.name===file){
      add({log:file,xyz:related.trajectory,title:row.title,runType:related.runType,totalSteps:related.totalSteps,startStep:related.startStep});
      break;
    }
  }
  return {list,remember,scan,enriched,update(key,s){if(s)observed.set(key,{step:s.step,status:s.status});}};
}
module.exports={catalog};
