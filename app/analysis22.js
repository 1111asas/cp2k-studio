'use strict';
window.StudioAnalysis22=(()=>{
  const mdKeys=new Set(['temperature','energy','timeFs','secondsPerStep','conservedEnergy','kineticEnergy','totalEnergy']);
  const available=(job=source)=>!!job?.file&&!job.example&&!job.disconnected&&typeof Worker!=='undefined';
  const labels=()=>Object.fromEntries(Object.entries(quantities).map(([key,[,unit]])=>[key,[label(key),unit]]));
  function thread(init,signal){
    const worker=new Worker('analysis22.worker.js');
    let rejectPending,closed=false;
    function close(){
      if(closed)return;
      closed=true;signal?.removeEventListener('abort',close);worker.terminate();
      rejectPending?.(Error('分析已取消。'));
    }
    function send(data){
      if(closed||signal?.aborted)return Promise.reject(Error('分析已取消。'));
      return new Promise((resolve,reject)=>{
        rejectPending=reject;
        worker.onmessage=({data:r})=>{rejectPending=null;r.error?reject(Error(r.error)):resolve(r);};
        worker.onerror=e=>{rejectPending=null;reject(Error(e.message||'分析线程启动失败。'));};
        worker.postMessage(data);
      });
    }
    signal?.addEventListener('abort',close,{once:true});
    const ready=send({init});
    return {close,send:async data=>{await ready;return send(data);}};
  }
  async function scan(a,signal,job=source,extras={}){
    if(!available(job))throw Error('请先打开计算日志或能量文件。');
    const quantity=extras.all?null:a.kind==='log'?null:a.quantity||chartKey;
    if(quantity&&!Object.hasOwn(quantities,quantity))throw Error('找不到监控指标 '+quantity+'。');
    const file=mdKeys.has(quantity)&&job.detected?.energy||job.file;
    if(a.saveTo&&file===a.saveTo)throw Error('请选择不同于原始数据的导出路径。');
    const stream=a._analysisStream||extras.stream;
    if(a.saveTo&&!stream)throw Error('请通过已授权的工作台接口导出。');
    const output=extras.output||(stream?(a.kind==='log'?'log':'json'):'');
    const sourceFile=file===job.file?job.remotePath||file:file;
    const init={kind:a.kind,format:/\.ener$/i.test(file)?'ener':'out',sourceFile,quantity,unit:quantities[quantity]?.[1],
      scope:a.scope||'all',first:a.first,last:a.last,offset:a.offset??0,limit:Math.min(a.limit||40,200),output,
      parser:{...job.opts,runType:job.runType||job.detected?.runType},steps:extras.steps,
      labels:extras.all||output==='csv'?labels():undefined,preferred:chartKey};
    const w=thread(init,signal);
    let pos={offset:0},size,reply;
    try{
      // Freeze the upper byte boundary even if a running process keeps appending new data.
      do{
        signal?.throwIfAborted();
        const block=await api.watch(file,{...pos,bytes:true});
        if(block.missing||block.reset||pos.id&&pos.id!==block.id||size!=null&&block.size<size)
          throw Error('读取期间源文件被替换或截断，请重新分析。');
        size??=block.size;
        if(block.offset<=pos.offset&&pos.offset<size)throw Error('暂时读不到后续数据，请稍后重试。');
        const end=block.offset>=size;
        let chunk=block.chunk;
        if(block.offset>size)chunk=(typeof chunk==='string'?new TextEncoder().encode(chunk):chunk).subarray(0,size-pos.offset);
        reply=await w.send({chunk,end});
        signal?.throwIfAborted();
        if(stream&&(reply.text||end))await api.analysisExport('write',stream,reply.text);
        extras.progress?.(Math.min(block.offset,size),size);
        pos={offset:block.offset,id:block.id};
      }while(pos.offset<size);
      if(a.saveTo)reply.result._saveTo={targetPath:a.saveTo,overwrite:a.overwrite===true,streamId:stream};
      return reply;
    }finally{w.close();}
  }
  async function query(a,signal,job=source){
    if(a.scope==='visible'&&job!==source)throw Error('上游作业的范围请使用 all 或 range。');
    if(a.scope==='visible'&&a.kind==='series')a={...a,...visibleRange(a.quantity||chartKey)};
    return (await scan(a,signal,job)).result;
  }
  async function overview(quantity,signal){return (await scan({kind:'series',quantity},signal,source,{output:'plot'})).result;}
  function resolve(metric){
    return CPTimeline.findMetric(Object.entries(quantities).map(([key,[label,unit]])=>({key,label,unit})),metric);
  }
  async function extreme(a,signal){
    const {key,unit}=resolve(a.metric),r=await query({...a,kind:'series',quantity:key},signal);
    if(!r.stats)throw Error('在指定范围内未读取到有效记录。');
    const p=a.maximum===false?r.stats.minPoint:r.stats.maxPoint;
    return {metric:key,value:p.y,step:p.x,unit,records:r.totalCount,segment:p.segment,sourceFile:r.sourceFile,scope:r.scope};
  }
  async function matched(metric,maximum,ref,signal){
    const {key,label,unit}=resolve(metric);
    if(!StudioWorkbench.keys.includes(key)&&!snap.series?.[key]?.some(p=>p.axis==='MD 步'))throw Error('此曲线的横轴与 MD 步号不同。');
    const {result:r}=await scan({kind:'series',quantity:key},signal,source,{steps:ref.steps});
    const p=maximum?r.matched.max:r.matched.min,all=maximum?r.stats?.maxPoint:r.stats?.minPoint;
    if(!p)throw Error('没有可唯一匹配的核步。'+(all?'全程极值为 '+all.y+' '+unit+'，位于第 '+all.x+' 步。':''));
    return {...p,matched:r.matched.count,records:r.totalCount,global:all,sourceFile:r.sourceFile,
      message:'已定位第 '+p.frame+' 帧 · MD '+p.step+' · '+label+' '+p.value+' '+unit+'。'+
      '匹配 '+r.matched.count+' 个核步，全程 '+r.totalCount+' 条记录。'+
      (all&&all.x!==p.step?'全程极值 '+all.y+' '+unit+' 位于第 '+all.x+' 步。':'')+
      (r.matched.ambiguous?'已跳过重复或有歧义的步号。':'')};
  }
  async function exportFile(output,options={}){
    const controller=new AbortController(),job=source,extension=output==='log'?'log':output;
    const name='monitor.'+extension;
    let id;
    if(output!=='xlsx'){
      id=await api.analysisExport('choose',name,job?.file);
      if(!id)return;
    }
    const button=$('analysis22-stats'),orig=button?.textContent;
    if(button){button.textContent='取消导出';button.onclick=()=>controller.abort();}
    try{
      const {workbook,result}=await scan({kind:output==='log'?'log':'series',...options},controller.signal,job,{output,all:output!=='log'&&!options.quantity,stream:id});
      if(!result.totalCount)throw Error('所选范围没有记录。');
      const file=workbook?await api.save(name,workbook):(await api.analysisExport('finish',id)).savedTo;
      id=null;if(file)toast('已导出 '+result.totalCount+' 条记录。');
    }finally{
      if(id)await api.analysisExport('cancel',id).catch(()=>{});
      if(button){button.textContent=orig;button.onclick=wrap(open);}
    }
  }
  function open(){
    const job=source,key=chartKey,unit=quantities[key]?.[1]||'',points=snap.series?.[key]||[];
    let controller;
    modal('统计与导出','<div class="wb-tools"><div class="wb-row"><b>'+esc(label(key))+'</b><span class="push"></span><select id="as-scope"><option value="all">全程原始记录</option><option value="visible">图中可见范围</option><option value="range">指定横轴范围</option></select></div>'+
      '<div id="as-range" class="wb-fields hide"><label>起点<input id="as-first" type="number" step="any" value="'+(points[0]?.x??0)+'"></label><label>终点<input id="as-last" type="number" step="any" value="'+(points.at(-1)?.x??0)+'"></label></div>'+
      '<div class="wb-row"><button class="btn primary" id="as-analyze">统计</button><button class="link" id="as-save">导出曲线 CSV</button><button class="link" id="as-log">导出完整日志</button></div><output id="as-result" role="status">全程统计从原始文件分块读取，保留重复步号。</output></div>',[['关闭',()=>controller?.abort()]]);
    const scope=$('as-scope'),status=$('as-result'),run=$('as-analyze');
    $('dialog').addEventListener('close',()=>controller?.abort(),{once:true});
    const options=()=>({kind:'series',quantity:key,scope:scope.value,...(scope.value==='range'?{first:$('as-first').valueAsNumber,last:$('as-last').valueAsNumber}:{})});
    scope.onchange=()=>{show($('as-range'),scope.value==='range');status.textContent='';};
    const visible=()=>visiblePoints(key);
    run.onclick=wrap(async()=>{
      if(controller){controller.abort();return;}
      if(source!==job)throw Error('日志已切换，请重新打开统计。');
      controller=new AbortController();run.textContent='取消';scope.disabled=$('as-save').disabled=$('as-log').disabled=true;
      try{
        const opt=options();
        let r;
        if(scope.value==='visible'&&!queryData?.envelope){
          const p=visible(),minPoint=p.reduce((a,b)=>a.y<b.y?a:b),maxPoint=p.reduce((a,b)=>a.y>b.y?a:b);
          r={totalCount:p.length,stats:{minPoint,maxPoint,mean:p.reduce((n,q)=>n+q.y,0)/p.length}};
        }else r=(await scan(scope.value==='visible'?{...opt,...visibleRange(key)}:opt,controller.signal,job,{progress:(pos,n)=>{status.textContent='已读取 '+Math.round(100*pos/(n||1))+'%';}})).result;
        if(!r.stats){status.textContent='指定范围内暂无有效记录。';return;}
        const fmt=n=>String(+n.toPrecision(9))+(unit?' '+unit:'');
        const {minPoint:lo,maxPoint:hi,mean}=r.stats;
        status.textContent=[r.totalCount+' 条记录','最小 '+fmt(lo.y)+'（'+lo.x+'）','最大 '+fmt(hi.y)+'（'+hi.x+'）','平均 '+fmt(mean)].join('　·　');
      }catch(e){status.textContent=displayError(e);}
      finally{controller=null;run.textContent='统计';scope.disabled=$('as-save').disabled=$('as-log').disabled=false;}
    },{busy:false});
    $('as-save').onclick=wrap(async()=>{
      if(source!==job)throw Error('日志已切换，请重新打开统计。');
      const o=options();
      if(o.scope==='visible'&&queryData?.envelope)Object.assign(o,visibleRange(key));
      if(o.scope==='visible')return api.save('visible.csv','index,value,unit\n'+visible().map(p=>[p.x,p.y,unit].join(',')).join('\n'));
      $('dialog').close();await exportFile('csv',o);
    });
    $('as-log').onclick=wrap(async()=>{$('dialog').close();await exportFile('log');});
  }
  function visibleRange(key){
    if(chartKey!==key||page==='tables'||!queryData)throw Error('请先显示要统计的监控曲线。');
    const {xmin:first,xmax:last}=queryData.range;
    return {scope:'range',first,last};
  }
  function visiblePoints(key){
    if(chartKey!==key||page==='tables'||!queryData)throw Error('请先显示要统计的监控曲线。');
    const {range,data}=queryData,points=data.filter(p=>p.x>=range.xmin&&p.x<=range.xmax);
    if(!points.length)throw Error('图中没有可见数据点。');
    return points;
  }
  function update(){
    if(api.browserPreview)return;
    let b=$('analysis22-stats');
    if(!b){
      b=document.createElement('button');b.className='btn';b.id='analysis22-stats';b.textContent='统计与导出';b.onclick=wrap(open);
      $('range-btn').before(b);
    }
    show(b,available());
  }
  return {available,query,extreme,matched,update,exportFile,visiblePoints,overview};
})();
