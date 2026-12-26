'use strict';
window.StudioTasks=(()=>{
  const root=document.createElement('section');
  root.id='workflow';root.className='page hide';$('main').append(root);
  const key='studio.workflow.v1',cardsKey='studio.workflow.cards.v1',statusNames={running:'运行中',waiting:'等待计算',paused:'已暂停',ready:'就绪',done:'已完成',failed:'失败',stopped:'已停止',skipped:'已跳过'};
  const labels={structure_create:'新建结构',structure_get:'读取结构',structure_edit:'编辑结构',structure_import:'导入结构',structure_check:'检查几何',structure_draft:'生成计算输入',structure_export:'导出结构',structure_history:'模型历史',input_get:'读取草稿',input_set:'修改草稿',input_undo:'撤销草稿',preflight:'运行前检查',launch:'提交计算',jobs:'任务列表',data:'读取数据',available:'指标与分组',extreme:'定位极值',rdf:'径向分布',plot:'绘图',group:'原子分组',project:'当前工程',appearance:'外观',viewer:'三维视图',status:'计算进度',preferences:'读取偏好',import:'导入文件',file:'文件操作',inspect:'工作台状态',remote:'服务器操作',frame:'定位帧',view:'切换视图',curve:'显示曲线',science:'专业分析',show_current:'检测计算',terminals:'终端列表',terminal_read:'读取终端',terminal_open:'打开终端',select:'选择原子',model:'可见性与颜色',selection:'读取选区',events:'操作记录',configure:'运行设置',identify_folder:'识别工程',attach:'接入作业',stop_job:'停止作业',terminal_write:'终端输入',analysis:'分析设置',keywords:'查询关键词',keyword_set:'设置关键词',layout:'窗口布局',trajectory:'轨迹统计',timeline:'时间轴',project_save:'保存工程',render_save:'导出渲染图'};
  const label=name=>labels[name?.slice(7)]||name||'未知操作';
  const templates=[
    ['输入检查',[{name:'studio_input_get',args:{}},{name:'studio_preflight',args:{}}]],
    ['结构检查与导出',[{name:'studio_structure_check',args:{}},{name:'studio_structure_export',args:{format:'extxyz'}}]],
    ['单点能准备',[{name:'studio_structure_check',args:{}},{name:'studio_structure_draft',args:{runType:'ENERGY',apply:true}},{name:'studio_input_get',args:{}}]],
    ['轨迹统计',[{name:'studio_available',args:{}},{name:'studio_data',args:{kind:'analysis'}}]]
  ];
  const aliases={geo_energy:'几何优化 → 单点能',geo_md:'几何优化 → MD',convergence:'截断能收敛测试'};
  for(const [id,runType] of [['geo_energy','ENERGY'],['geo_md','MD']]){
    templates.push([aliases[id],[
      {id:'optimization',name:'studio_launch',background:true,args:{patch:{runType:'GEO_OPT'}}},
      {id:'geometry',name:'studio_converged_structure',args:{from:'optimization',runType}},
      {id:'production',name:'studio_launch',background:true,args:{text:'{{geometry.text}}'}},
      {id:'results',name:'studio_collect_results',args:{}}
    ],id]);
  }
  templates.push([aliases.convergence,[
    {id:'scan',name:'studio_launch',args:{patch:{runType:'ENERGY',cutoff:'{{variable}}'}},values:[300,400,500]},
    {id:'results',name:'studio_collect_results',args:{}}
  ],'convergence']);
  Object.assign(labels,{structure_candidates:'候选构型',structure_fill:'混合填充',structure_crystal:'晶体学',structure_optimize:'预优化',structure_rules:'规则选区',package:'打包与重新定位',hosted:'服务器托管',converged_structure:'取已收敛结构',collect_results:'汇总结果',recovery:'检查点与续算'});
  let catalog=[],steps=structuredClone(templates[0][1]),rows=[],chosen=0,cancel=false,pause=false,busy=false,phase='ready',error='',runId='',lastFile='',loaded=false,checkpoint=null,formError='';
  let results=[],graph=true,options={concurrency:1},interrupted=[],savedScope='',references={},saveTimer,dbReady,initializing,refreshScheduled=false;
  const prefix='studio.workflow.22',durable=typeof indexedDB!=='undefined';
  const environment=()=>{
    const p=StudioRemote.active();
    return p?JSON.stringify([p.id,p.host,p.user,p.port||22]):'local';
  };
  const scope=(target=project)=>JSON.stringify([environment(),target.remotePath||target.path||target.remoteDir||target.dir||
    target.files?.[0]?.file||draft.file||draft.dir||target.title||'workspace']);
  let switching=false;
  function assertCanSwitch(){
    if(busy||switching)throw Error('请先停止工作流跟踪或等待当前工程载入完成。');
  }
  function resources(value={}){
    const {concurrency=1,maxCores}=value||{};
    CPWorkflow.limits([],{concurrency,maxCores});
    return {concurrency,...(maxCores==null?{}:{maxCores})};
  }
  function definition(){
    const sequence=structuredClone(steps),budget=resources(options);
    // Keep the legacy array format. Runtime settings travel once with the first step.
    for(const step of sequence)delete step.resources;
    if(budget.concurrency!==1||budget.maxCores!=null)sequence[0].resources=budget;
    return sequence;
  }
  async function exportDefinition(){
    if(api.browserPreview)return undefined;
    await init();return definition();
  }
  const revision=()=>StudioAPI.input().revision;
  function record(){
    return {schema:2,runId,steps,rows,phase,busy,file:lastFile,checkpoint,error,results,options,scope:savedScope,updated:Date.now()};
  }
  function restore(doc){
    if(!doc?.steps?.length)return;
    steps=doc.steps;rows=doc.rows||[];lastFile=doc.file||'';runId=doc.runId||'';chosen=0;
    checkpoint=doc.checkpoint||null;phase=doc.busy?'stopped':doc.phase||'ready';savedScope=doc.scope||'';
    error=doc.busy?'上次执行已中断，可核对原作业后继续。':doc.error||'';
    results=doc.results||[];options=doc.options||{concurrency:1};references={};formError='';
    if(checkpoint)checkpoint.workspace=null;
  }
  // Only the selected record key is synchronous. Definitions, results and checkpoints
  // are separate from chat history, credentials and session permission settings.
  if(!durable)try{restore(JSON.parse(localStorage.getItem(key)));}catch{}
  function database(){
    return dbReady??=new Promise((ok,fail)=>{
      const req=indexedDB.open(prefix,2);
      req.onupgradeneeded=()=>{
        for(const name of ['runs','index','definitions'])if(!req.result.objectStoreNames.contains(name))req.result.createObjectStore(name);
      };
      req.onerror=()=>fail(req.error);req.onsuccess=()=>ok(req.result);
    });
  }
  async function dbRead(id){
    if(!durable){
      const doc=JSON.parse(localStorage.getItem(key)||'null');
      return !id?(doc?.checkpoint?[entry(doc)]:[]):doc?.runId===id?doc:null;
    }
    const db=await database();
    return new Promise((ok,fail)=>{
      const tx=db.transaction(id?['runs','definitions']:['index']);
      const req=id?tx.objectStore('runs').get(id):tx.objectStore('index').getAll();
      const definition=id?tx.objectStore('definitions').get(id):null;
      tx.oncomplete=()=>ok(!id||!req.result?req.result:{...req.result,steps:definition.result||req.result.steps});
      tx.onabort=()=>fail(tx.error);
    });
  }
  const entry=doc=>({runId:doc.runId,scope:doc.scope,phase:doc.busy?'stopped':doc.phase,
    step:(doc.checkpoint?.next??0)+1,updated:doc.updated,signature:doc.checkpoint?.signature,
    revision:doc.checkpoint?.revision,jobId:doc.checkpoint?.pendingJob?.result?.jobId,
    requestId:doc.checkpoint?.pendingJob?.requestId,needsReview:doc.checkpoint?.retrySafe===false});
  let persistedId;
  async function commit(){
    globalThis.clearTimeout?.(saveTimer);
    const doc=record();
    if(!durable){localStorage.setItem(key,JSON.stringify(doc));return;}
    const db=await database(),id=doc.runId||'draft';
    await new Promise((ok,fail)=>{
      const tx=db.transaction(['runs','index','definitions'],'readwrite');
      tx.oncomplete=ok;tx.onabort=()=>fail(tx.error||Error('工作流断点写入失败。'));
      // The immutable candidate inputs can be much larger than the changing checkpoint.
      if(id==='draft'||persistedId!==id)tx.objectStore('definitions').put(doc.steps,id);
      const {steps:definition,...progress}=doc;
      tx.objectStore('runs').put(progress,id);
      if(doc.checkpoint)tx.objectStore('index').put(entry(doc),id);
      else tx.objectStore('index').delete(id);
    });
    persistedId=id;localStorage.setItem(prefix+'.current',id);
  }
  function persist(){
    if(busy)return;
    if(runId&&!checkpoint){runId='';results=[];rows=[];phase='ready';}
    globalThis.clearTimeout?.(saveTimer);saveTimer=setTimeout(()=>commit().catch(e=>toast(displayError(e))),180);
  }
  async function init(){
    if(!loaded)await (initializing??=(async()=>{
      catalog=[...(await api.automationCatalog()),...CPWorkflow.localSteps];
      if(durable){
        const last=localStorage.getItem(prefix+'.current');
        if(last)restore(await dbRead(last));
        else try{restore(JSON.parse(localStorage.getItem(key)));}catch{}
      }
      interrupted=await dbRead();loaded=true;
    })());
    return catalog;
  }
  function canResume(){
    return !!(!busy&&checkpoint&&['failed','stopped'].includes(phase)&&
      (checkpoint.retrySafe!==false||checkpoint.batch?.items?.some(v=>v?.state==='sending'))&&
      (!checkpoint.batch?.items?.some(v=>v?.state==='failed')||checkpoint.batch.items.some(v=>['queued','waiting','reading','sending'].includes(v?.state))));
  }
  const hasPending=()=>!!checkpoint&&(!!checkpoint.pendingJob||checkpoint.retrySafe===false||!!checkpoint.batch);
  function summary(){return {runId,phase,busy,paused:pause,error,rows,stepCount:steps.length,lastFile,
    pendingJobId:checkpoint?.pendingJob?.result?.jobId,requestId:checkpoint?.pendingJob?.requestId,
    needsReview:checkpoint?.retrySafe===false,canResume:canResume(),interrupted,
    nextStep:checkpoint?checkpoint.next+1:undefined,batch:checkpoint?.batch?.items?.map((x,i)=>({item:i+1,state:x.state,jobId:x.result?.jobId,file:x.result?.file})),
    resources:{...options},resultCount:results.length};}
  function sameWorkspace(context){
    return context.workspace===CPWorkflow.workspace(project)&&context.environment===environment();
  }
  function assertActive(context){
    if(!context)return;
    if(!busy||cancel||runId!==context.runId)throw Error('工作流已停止。');
    if(!sameWorkspace(context)||context.revision!==StudioRemote.revision?.())
      throw Error('工作区已切换，后续步骤已暂停。');
  }
  function scheduleRefresh(){
    if(page!=='workflow'||refreshScheduled)return;
    refreshScheduled=true;
    (globalThis.requestAnimationFrame||setTimeout)(()=>{refreshScheduled=false;refresh();});
  }
  function preview(value){
    if(value===undefined)return '';
    let budget=180;
    return JSON.stringify(value,(key,v)=>{
      if(--budget<0)return undefined;
      if(typeof v==='string'&&v.length>1500)return v.slice(0,1500)+'…';
      if(Array.isArray(v)&&v.length>24)return [...v.slice(0,24),'… '+v.length+' 项'];
      return v;
    },2)?.slice(0,7000);
  }
  function progress(i,state,value){
    const name=steps[i].name;
    rows[i]={name,state,text:preview(value)};
    if(state==='done'&&value&&!Array.isArray(value)){
      const config=value.config;
      if(name==='studio_input_get'&&config)rows[i].note=[config.project,runNames[config.runType]||config.runType,value.errors?.length?value.errors.length+' 项错误':'',value.warnings?.length?value.warnings.length+' 项提示':''].filter(Boolean).join(' · ');
      if(name==='studio_preflight')rows[i].note='运行前检查完成'+(value.warnings?.length?' · '+value.warnings.length+' 项提示':'');
      if(name==='studio_structure_export'&&value.format)rows[i].note='已生成 '+value.format+' 格式的结构文本';
      if(name==='studio_project'&&value.title)rows[i].note=value.title;
    }
    if(state==='waiting'&&value?.file)lastFile=value.file;
    scheduleRefresh();
  }
  function collect(cp=checkpoint){
    if(!cp)return results;
    const out=[];
    for(const [i,s] of steps.entries()){
      if(s.name!=='studio_launch')continue;
      const id=s.id||'step'+(i+1),data=cp.data[id];
      const items=cp.batch?.step===i?cp.batch.items:(Array.isArray(data)?data:data?[data]:[]).map(result=>({result}));
      for(const [j,task] of items.entries()){
        if(!task)continue;
        const r=task.result||{},v=s.values?.[j],name=task.label||v?.name||(['number','string'].includes(typeof v)?String(v):'')||r.project||id;
        const parameters=s.args?.patch?JSON.stringify(s.args.patch,(k,value)=>value==='{{variable}}'?v:value).slice(0,300):'';
        out.push({id:id+'.'+(j+1),step:i+1,item:j+1,name,parameters,state:r.state||task.state,runType:r.runType,energy:r.energy,
          maxForce:r.maxForce,scfConverged:r.scfConverged,geometryStatus:r.geometryStatus,elapsedSeconds:r.elapsedSeconds,
          input:r.input,file:r.file,dir:r.dir,jobId:r.jobId,revision:r.revision,comparisonKey:r.comparisonKey,
          error:task.error,trace:r.trace,previous:task.previous||r.previous,attempt:task.attempt||r.attempt||1});
      }
    }
    return out;
  }
  const columns=['算例','参数差异','状态','几何收敛','SCF','能量 / Ha','ΔE / eV','最大力 / Ha·bohr⁻¹','用时 / s','任务编号','输入','输出','比较依据'];
  const cells=r=>[r.name,r.parameters,r.state,r.geometryStatus,r.scfConverged==null?'':r.scfConverged?'收敛':'未收敛',r.energy,r.deltaEV,r.maxForce,r.elapsedSeconds,r.jobId,r.input,r.file,r.comparison];
  function table(reference=references){return CPWorkflow.compare(collect(),reference);}
  function csv(list){
    return '\ufeff'+[columns,...list.map(cells)].map(row=>row.map(v=>{
      const s=typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:String(v??'');
      return '"'+s.replaceAll('"','""')+'"';
    }).join(',')).join('\r\n');
  }
  async function metrics(job,context){
    if(!api.watch)return {};
    const rec=await api.recent(job.file,'log');
    if(!CPWorkflow.sameJob(job,rec))throw Error('原始任务身份已变化，请核对作业记录。');
    const worker=typeof Worker==='function'?new Worker('flow22.worker.js'):null;
    const parser=worker?null:CPMonitor.create({runType:job.runType,maxPoints:300});
    let pos={offset:0};
    try{
      while(true){
        assertActive(context);
        const p=await api.watch(job.file,pos);
        if(p.missing||!p.size||p.reset||p.offset<=pos.offset)throw Error('等待该作业的输出文件同步。选择继续后只重读文件。');
        pos={id:p.id,offset:p.offset};
        const last=p.offset>=p.size;
        let result;
        if(worker){
          const data=await new Promise((ok,fail)=>{
            worker.onmessage=e=>e.data.error?fail(Error(e.data.error)):ok(e.data);
            worker.onerror=e=>fail(Error(e.message||'后台解析出错。'));
            worker.postMessage({runType:job.runType,chunk:p.chunk,last});
          });
          result=data.result;
        }else{
          parser.feed(p.chunk);
          if(last){
            const s=parser.end('completed');
            result={geometryStatus:s.geometryStatus,scfConverged:s.scfConverged,step:s.step,energy:s.optEnergy??s.energy,status:s.status,maxForce:s.maxForce};
          }
        }
        if(last){
          if(result.status!=='completed')throw Error('程序输出显示 '+result.status+'，请核对日志。');
          if(['GEO_OPT','CELL_OPT'].includes(job.runType)&&['running','unknown',null,undefined].includes(result.geometryStatus))throw Error('等待几何优化结论写入原任务日志。');
          if(job.date&&job.finishedAt)result.elapsedSeconds=Math.max(0,(job.finishedAt-job.date)/1000);
          return result;
        }
      }
    }finally{worker?.terminate();}
  }
  async function handoff(job,type,context){
    if(!job?.file||job.state!=='completed'||!['GEO_OPT','CELL_OPT'].includes(job.runType))throw Error('请指定一个已完成的优化计算。');
    const linked=await api.recent(job.file,'log');
    if(!CPWorkflow.sameJob(job,linked))throw Error('任务文件已变更。');
    const input=await api.recent(job.file,'input');
    if(job.revision&&CPWorkflow.revise(input.text)!==job.revision)throw Error('原任务输入已变化，已暂停结构交接。');
    const frame=await api.watchTrajectory(job.file,'');
    assertActive(context);
    const base=CPWorkflow.finalInput(input.text,frame,job);
    const rendered=CPInputs.render({...CPInputs.parse(base),runType:type},base);
    if(rendered.errors.length)throw Error(rendered.errors.join('\n'));
    return {text:rendered.text,runType:type,sourceFile:frame.file,step:job.step,frame:frame.frames,jobId:job.jobId};
  }
  async function reconcile(cp,call){
    if(cp.retrySafe!==false)return;
    if(!cp.batch)throw Error('上次写入结果待核实，禁止自动重复执行。');
    const history=await call('studio_jobs',{});
    for(const task of cp.batch.items.filter(x=>x?.state==='sending')){
      if(!history.some(j=>j.requestId===task.requestId)&&api.recoverJob){
        try{
          const recovered=await call('studio_recovery',{operation:'reconcile',requestId:task.requestId});
          if(recovered?.file)history.push(recovered);
        }catch(e){throw Error('提交回执待核实 · '+displayError(e));}
      }
      const matches=history.filter(j=>j.requestId===task.requestId&&j.file&&
        (cp.server?j.remoteId===cp.server&&j.remoteJobId!=null:!j.remoteId)&&
        (!j.date||j.date>=task.startedAt-5000));
      if(matches.length!==1)throw Error('提交回执待核实 · '+task.requestId+'。请检查原账户及任务目录，禁止自动重复提交。');
      const j=matches[0];
      task.result={submitted:true,file:j.file,input:j.input,dir:j.remoteDir||j.dir,remoteId:j.remoteId,jobId:j.remoteJobId,
        requestId:task.requestId,remoteDir:j.remoteDir,localDir:j.dir,runType:j.runType,date:j.date,pid:j.pid,started:j.started};
      task.state='waiting';
    }
    CPWorkflow.pending(cp);await commit();
  }
  const dataBound=new Set(['studio_data','studio_status','studio_trajectory','studio_rdf','studio_plot','studio_extreme','studio_available','studio_timeline','studio_frame','studio_curve','studio_analysis','studio_science_result']);
  const independentRead=(name,a)=>name==='studio_data'&&['series','log'].includes(a.kind);
  function start(origin,resume=false,args={}){
    if(switching)throw Error('请等待当前工程载入完成。');
    if(busy)throw Error('工作流正在执行。');
    const sequence=CPWorkflow.prepare(structuredClone(steps),catalog);
    if(resume&&!canResume())throw Error('没有可继续的工作流。');
    if(!resume&&hasPending())throw Error('上次计算已提交或回执待核实，请先接回原任务，避免重复提交。');
    const currentScope=scope(),environmentKey=environment(),owner=CPWorkflow.workspace(project);
    if(resume&&(checkpoint.environment!==environmentKey||
      (checkpoint.workspace!==owner&&![checkpoint.scope,checkpoint.displayScope].includes(currentScope))))
      throw Error('请返回原工程和计算位置后继续。');
    const rev=revision();
    const limits=CPWorkflow.limits(sequence,{concurrency:args.concurrency??options.concurrency??1,
      maxCores:args.maxCores??options.maxCores,mpi:settings.mpi||1,omp:settings.omp||1});
    const cp=resume?checkpoint:{next:0,data:Object.create(null),states:Object.create(null),scope:currentScope,
      environment:environmentKey,server:StudioRemote.active()?.id,revision:rev,signature:CPWorkflow.revise(JSON.stringify(sequence))};
    options={concurrency:limits.concurrency,maxCores:limits.maxCores===Number.MAX_SAFE_INTEGER?undefined:limits.maxCores};
    cp.workspace=owner;
    const previous=record();
    checkpoint=cp;
    if(!resume){rows=[];results=[];references={};lastFile='';runId=crypto.randomUUID();savedScope=currentScope;}
    busy=true;pause=cancel=false;error='';formError='';phase='running';globalThis.clearTimeout?.(saveTimer);refresh();
    const context={runId,workspace:owner,server:cp.server,environment:cp.environment,revision:StudioRemote.revision?.()};
    const action=(name,a,extra={})=>{assertActive(context);return api.workflowAction(name,a,origin,{...context,...extra});};
    const work=async lock=>{
      if(!lock)throw Error('另一窗口正在执行此工程的工作流。');
      const other=(await dbRead()).find(doc=>doc.runId!==runId&&doc.scope===savedScope&&doc.signature===cp.signature&&doc.revision===rev);
      if(other)throw Error('已保存同一流程的断点，请在恢复列表中接回，避免重复提交。');
      if(resume&&durable){
        const stored=await dbRead(runId);
        if(!stored?.checkpoint||stored.checkpoint.next!==cp.next||stored.checkpoint.signature!==cp.signature||
          stored.checkpoint.pendingJob?.requestId!==cp.pendingJob?.requestId)throw Error('其他窗口已更新断点，请重新载入。');
      }
      let current=cp.next||0;
      const save=async()=>{
        if(sameWorkspace(context))cp.displayScope=scope();
        await commit();
      };
      const invoke=async(name,a,info={})=>{
        assertActive(context);
        const artifact=info.artifact;
        if(name==='studio_collect_results')return {rows:table().map(({trace,...v})=>v)};
        if(name==='studio_converged_structure')return handoff(a.from?cp.data[a.from]:artifact,a.runType,context);
        if(dataBound.has(name)&&(artifact||info.multiple)){
          if(info.multiple)throw Error('请选择一个具体上游任务，或用「汇总结果」读取批次。');
          if(artifact.state!=='completed')throw Error('上游计算尚未完成，请启用等待计算。');
          if(name==='studio_status')return {...artifact,sourceFile:artifact.file};
          if(independentRead(name,a)){
            if(typeof StudioAnalysis22==='undefined')throw Error('等待上游任务日志同步。');
            await api.recent?.(artifact.file,'log');
            const output=await action(name,a,{artifact});
            if(![artifact.file,artifact.remotePath].filter(Boolean).includes(output.sourceFile))throw Error('读取结果与上游任务不一致，请等待原任务文件同步。');
            return output;
          }
          if(source?.file!==artifact.file||source?.unavailable||source?.catchingUp||source?.remoteId!==artifact.remoteId)
            throw Error('请接回上游作业并等待结果同步，再继续读取。');
          if(['studio_trajectory','studio_rdf','studio_frame','studio_timeline'].includes(name)||a.kind==='structure'){
            const currentFrame=await api.watchTrajectory(artifact.file,'');
            if(!currentFrame?.file||!trajectory?.file||currentFrame.file!==trajectory.file)throw Error('当前轨迹不属于上游任务。');
          }
        }
        const extra={};
        if(name==='studio_launch'){
          if(!a.text&&revision()!==cp.revision)return {submitted:false,errors:['计算草稿已更改。请恢复原输入版本再继续。']};
          Object.assign(extra,{requestId:info.requestId,background:info.background});
          if(info.variable?.model&&a.text===info.variable.text)extra.modelSnapshot={schema:1,version:info.variable.model.parentVersion,model:info.variable.model};
          const prior=sequence[info.step-1],upstream=prior&&cp.data[prior.id];
          if(prior?.name==='studio_recovery'&&prior.args.operation==='draft'&&a.text===upstream?.text){
            extra.resumeToken=upstream.resumeToken;extra.sourceDir=upstream.dir;
          }
        }
        const out=await action(name,a,extra);
        if(['studio_structure_draft','studio_input_set','studio_input_undo','studio_keyword_set','studio_import'].includes(name))cp.revision=revision();
        if(dataBound.has(name)&&artifact&&source?.file!==artifact.file)throw Error('分析期间活动任务已切换，请再读取原结果。');
        return out;
      };
      try{
        await save();
        await reconcile(cp,action);
        await CPWorkflow.execute(sequence,invoke,{checkpoint:cp,limits:{...limits,mpi:settings.mpi,omp:settings.omp},save,
          metrics:job=>metrics(job,context),canRetry:name=>catalog.find(t=>t.name===name)?.annotations?.readOnlyHint||
            ['studio_converged_structure','studio_collect_results','studio_structure_check','studio_data','studio_trajectory'].includes(name),
          cancel:()=>cancel,pause:()=>pause,progress:(i,...rest)=>{current=i;progress(i,...rest);}});
        phase=cancel?'stopped':'done';
        if(phase==='done'){results=collect(cp);checkpoint=null;}
      }catch(e){
        error=displayError(e);phase=cancel?'stopped':'failed';progress(current,phase,error);
      }finally{
        busy=pause=false;await save();
        interrupted=await dbRead();
      }
    };
    setTimeout(async()=>{
      try{
        if(globalThis.navigator?.locks)await navigator.locks.request(prefix+'.'+savedScope,{ifAvailable:true},work);
        else await work(true);
      }catch(e){
        if(busy){restore(previous);busy=pause=false;}
        error=displayError(e);phase='failed';
      }finally{refresh();toast('工作流 · '+statusNames[phase]+(error?' · '+error:''));}
    },0);
    return {runId,phase,...limits};
  }
  async function retry(step,item){
    if(busy||!checkpoint?.batch||checkpoint.batch.step+1!==step||checkpoint.retrySafe===false)throw Error('请选择当前批次的已确认失败项。');
    const task=checkpoint.batch.items[item-1];
    if(!task||task.state!=='failed'||!task.result?.file)throw Error('只能重试已确认失败的任务。');
    if(checkpoint.environment!==environment())throw Error('请返回原计算位置核对作业。');
    const expected=task.result,records=(await api.history()).filter(j=>CPWorkflow.sameJob(expected,j));
    const state=records[0]?.status?.state??records[0]?.status;
    if(records.length!==1||!['failed','stopped','cancelled'].includes(state)||state!==expected.state)
      throw Error('原任务的失败状态尚未核实，已保留原记录。');
    if(busy||checkpoint?.batch?.items[item-1]!==task)throw Error('当前工作流已更改，请重新选择。');
    task.previous=[...(task.previous||[]),{...task.result,error:task.error}];
    task.state='queued';delete task.result;delete task.error;phase='stopped';error='';return commit().then(()=>{refresh();return summary();});
  }
  async function invoke(name,args={},origin){
    await init();
    if(name==='studio_workflow_status')return summary();
    if(name==='studio_workflow_stop'){cancel=true;pause=false;return summary();}
    if(name==='studio_workflow_run')return start(origin,args.resume===true,args);
    const op=args.operation;
    if(op==='get')return {steps:definition(),...summary()};
    if(op==='templates')return templates.map(([name,steps,id])=>({name,id:id||name,steps}));
    if(op==='results'||op==='export'){
      const list=table(args.reference);
      if(op==='export')return {format:args.format||'csv',content:args.format==='json'?JSON.stringify(list):csv(list)};
      return {rows:list.map(({trace,...r})=>r)};
    }
    if(op==='restore'){
      if(busy)throw Error('请先停止跟踪。');
      const doc=await dbRead(args.runId);
      if(!doc?.checkpoint)throw Error('未找到对应工作流断点。');
      restore(doc);refresh();return summary();
    }
    if(op==='retry')return retry(args.step,args.item);
    const template=args.template&&templates.find(([name,,id])=>name===args.template||id===args.template);
    if(args.template&&!template)throw Error('未找到工作流模板。');
    const next=CPWorkflow.prepare(structuredClone(args.steps||template?.[1]||steps),catalog);
    const budget=resources(args.steps||template?next[0].resources:options);
    for(const step of next)delete step.resources;
    if(op==='check')return {valid:true,count:next.length,...CPWorkflow.limits(next,{...budget,mpi:settings.mpi,omp:settings.omp})};
    if(op!=='set')throw Error('未知的工作流操作。');
    if(busy)throw Error('请先停止工作流。');
    if(hasPending()&&savedScope===scope())throw Error('仍有待核实的任务，请先恢复原工作流。');
    options=budget;steps=next;chosen=0;update();await commit();return {steps:definition()};
  }
  async function importDefinition(next,target=project){
    if(api.browserPreview)return;
    assertCanSwitch();switching=true;
    try{
      await init();
      const current=scope(target),saved=(await dbRead()).filter(r=>r.scope===current).sort((a,b)=>b.updated-a.updated)[0];
      if(saved){
        const doc=await dbRead(saved.runId);
        if(doc?.checkpoint){
          restore(doc);refresh();
          return {steps:definition(),resumed:false,checkpoint:saved.runId};
        }
      }
      const source=next?.length?next:templates[0][1],nextSteps=CPWorkflow.prepare(structuredClone(source),catalog);
      const budget=resources(nextSteps[0].resources);
      for(const step of nextSteps)delete step.resources;
      options=budget;steps=nextSteps;chosen=0;update();await commit();
      return {steps:definition()};
    }finally{switching=false;}
  }
  async function importCandidates(candidates){
    if(!Array.isArray(candidates)||!candidates.length||candidates.length>100||candidates.some(c=>!c?.text))throw Error('请选择 1 至 100 个含输入的构型。');
    await invoke('studio_workflow',{operation:'set',steps:[{id:'models',name:'studio_launch',values:candidates,args:{text:'{{variable.text}}'}},
      {id:'comparison',name:'studio_collect_results'}]},'manual');
    go('workflow');return {count:candidates.length};
  }
  function update(){
    rows=[];results=[];references={};runId='';phase='ready';error='';formError='';checkpoint=null;savedScope='';persist();refresh();
  }
  function select(i){
    if(chosen!==i){$('wf-advanced').open=false;$('wf-raw').open=false;}
    chosen=i;formError='';refresh();
  }
  function setErr(msg){
    formError=msg||'';
    const box=$('wf-err');
    if(!box)return;
    box.textContent=formError;
    box.hidden=!formError;
  }
  Object.assign(labels,{search_api:'查找操作',describe:'读取操作说明',science_result:'读取分析结果'});
  const runNames={ENERGY:'单点能',ENERGY_FORCE:'能量与力',GEO_OPT:'几何优化',CELL_OPT:'晶胞优化',MD:'分子动力学'};
  const shortNotes={
    studio_input_get:['读取计算设置','查看当前草稿的计算类型、输入和检查提示。'],
    studio_preflight:['核对引擎与目录','检查输入、计算引擎和目标目录。此步骤不会提交计算。'],
    studio_structure_check:['检查原子间距','检查当前模型是否有过近的原子。可填入 2 至 4 个原子编号测量几何。'],
    studio_structure_export:['生成结构文本','按所选格式生成结构文本，在执行结果中查看。'],
    studio_structure_draft:['从模型创建输入','使用当前模型生成计算输入。选择应用后将更新计算草稿。'],
    studio_available:['查看可用数据','列出当前载入的曲线、分组和轨迹帧数。'],
    studio_data:['预览指定数据','从已载入的文件或分析结果中读取数据。'],
    studio_project:['查看工程文件','读取当前工程的文件列表和基本信息。'],
    studio_inspect:['查看工作区','读取当前工程、结构和计算状态。'],
    studio_collect_results:['比较能量与收敛','汇总各项作业的能量、收敛情况和耗时，完成后可打开结果对比。']
  };
  const modelBatch=s=>s?.name==='studio_launch'&&s.args?.text==='{{variable.text}}'&&s.values?.length;
  const cutoffScan=s=>s?.name==='studio_launch'&&s.args?.patch?.cutoff==='{{variable}}'&&s.values?.every(v=>typeof v==='number');
  const stepId=(s,i)=>s.id||'step'+(i+1);
  function stepInfo(s,i){
    const a=s.args||{},p=a.patch||{},up=steps.findIndex((t,j)=>j<i&&a.text==='{{'+stepId(t,j)+'.text}}');
    const prior=up>=0?steps[up]:null;
    const type=p.runType||prior?.args?.runType||(!a.text?draft.config.runType:'');
    const note=shortNotes[s.name];
    let title=label(s.name),hint=note?.[0]||'自定义操作',description=note?.[1]||'可在下方编辑参数，在高级设置中查看完整操作说明。';
    if(s.name==='studio_launch'){
      title=runNames[type]||'提交计算';
      hint=up>=0?'来自第 '+(up+1)+' 步的输入':a.text?'使用指定输入':'使用当前计算草稿';
      description=up>=0?'使用第 '+(up+1)+' 步生成的输入，在独立目录中提交计算。':'以'+(a.text?'指定输入':'当前计算草稿')+'为基础，只在本步骤应用下方设置。';
      if(modelBatch(s)){
        title='批量结构计算';hint=s.values.length+' 个候选构型';
        description='每个候选构型使用独立输入和目录。可在建模页重新选择构型。';
      }else if(cutoffScan(s)){
        title='截断能收敛测试';hint=s.values.length+' 组截断能';
        description='每个截断能生成一个独立算例。输入多个数值，用空格或逗号分隔。';
      }else if(type==='GEO_OPT')hint='优化原子位置';
      else if(s.values)hint=s.values.length+' 组参数';
    }else if(s.name==='studio_converged_structure'){
      const j=steps.findIndex((t,k)=>k<i&&stepId(t,k)===a.from);
      title='提取收敛结构';hint='准备'+(runNames[a.runType]||'下游')+'输入';
      description='核对'+(j>=0?'第 '+(j+1)+' 步':'上游计算')+'的优化收敛状态，取最后一步结构并保留原子类型和约束。';
    }
    return {title,hint,description,type,up};
  }
  function templateValue(){
    if(modelBatch(steps[0]))return 'models';
    const found=templates.findIndex(([,items])=>steps.length===items.length&&steps.every((s,i)=>{
      const t=items[i];
      return t.name===s.name&&(!t.id||t.id===s.id)&&(!t.args?.runType||s.args?.runType===t.args.runType)&&
        (!t.args?.patch?.runType||s.args?.patch?.runType===t.args.patch.runType)&&
        (!t.args?.text||s.args?.text===t.args.text)&&(t.id!=='scan'||cutoffScan(s));
    }));
    return found<0?'':String(found);
  }
  function guidedSettings(s,info){
    if(s.name!=='studio_launch'||modelBatch(s))return '';
    const patch=s.args?.patch||{};
    const number=(key,title,integer=false)=>{
      const v=patch[key];
      if(typeof v==='string'||typeof patch!=='object')return '';
      const inherited=info.up<0&&!s.args?.text?draft.config[key]:null;
      return '<label class="wf-field">'+title+'<input type="number" data-edit data-wf-patch="'+key+'" min="'+(integer?'1':'0')+'" step="'+(integer?'1':'any')+'" value="'+esc(v??'')+'" placeholder="'+esc(inherited??'沿用输入')+'"></label>';
    };
    if(cutoffScan(s))return '<label class="wf-field wf-wide">截断能 / Ry<input data-edit id="wf-cutoffs" value="'+esc(s.values.join(', '))+'"></label>';
    if(info.type==='GEO_OPT'||info.type==='CELL_OPT')return number('optSteps','最大优化步数',true)+number('cutoff','截断能 / Ry');
    if(info.type==='MD')return number('steps','模拟步数',true)+number('timestep','时间步长 / fs')+number('temperature','温度 / K');
    return number('cutoff','截断能 / Ry');
  }
  function syncStep(s){
    $('wf-params').value=JSON.stringify(s.args||{},null,2);
    if(!$('wf-values').readOnly)$('wf-values').value=s.values?JSON.stringify(s.values):'';
    setErr('');persist();drawStatus();
    if(!runId&&!checkpoint)showResult();
    renderOverview();
  }
  function showResult(){
    const row=rows[chosen],details=$('wf-raw'),body=$('wf-response');
    let text=statusNames[row?.state]||'等待执行';
    if(row?.state==='waiting')text='已提交，等待计算完成';
    if(row?.state==='done'){
      const list=collect().filter(x=>x.step===chosen+1);
      if(list.length)text+=' · '+list.length+' 项计算'+(Number.isFinite(list[0].energy)&&list.length===1?' · '+list[0].energy+' Ha':'');
      else if(row.name==='studio_collect_results')text+=' · '+collect().length+' 项结果';
      else if(row.name==='studio_converged_structure')text+=' · 已生成下游计算输入';
      else if(row.note)text+=' · '+row.note;
    }
    const raw=row?.text||'';
    if(!raw)details.open=false;
    details.hidden=!raw;$('wf-raw-text').textContent=raw;
    body.textContent=row?.state==='failed'?error||text:text;
    body.dataset.state=row?.state||'idle';
  }
  function renderForm(s){
    const box=$('wf-form');if(!box)return;
    const spec=catalog.find(t=>t.name===s.name),info=stepInfo(s,chosen);
    const req=new Set(spec?.inputSchema?.required||[]);
    const fields=[],extra=[];
    const plain={mpi:settings.mpi,omp:settings.omp,dir:'自动创建独立目录',indices:'如 1, 2, 3'};
    const names={...runNames,true:'是',false:'否',log:'日志',series:'曲线',analysis:'分析结果',structure:'结构',diagnostics:'诊断',parameters:'参数',saturate:'补氢',relax:'去重叠'};
    for(const [k,rule] of Object.entries(spec?.inputSchema?.properties||{})){
      if(['workspaceId','requestId'].includes(k))continue;
      const val=s.args?.[k],isReq=req.has(k);
      const title=s.name==='studio_converged_structure'&&k==='runType'?'下一步计算类型':CPWorkflow.title(k);
      const advanced=!isReq&&['revision','version','text','patch','cellText','saveTo','overwrite','offset','limit','scope','quantity','first','last','preview','minDistance'].includes(k)
        ||rule.type==='object'||rule.type==='array'&&rule.items?.type==='object'||typeof val==='string'&&val.includes('{{');
      const wide=rule.type==='object'||rule.type==='array'||['dir','text','path'].includes(k);
      let ctrl='',opts;
      if(k==='from'&&s.name==='studio_converged_structure'){
        opts=steps.slice(0,chosen).flatMap((t,i)=>t.name==='studio_launch'?[[stepId(t,i),'第 '+(i+1)+' 步 · '+stepInfo(t,i).title]]:[]);
        if(val&&!opts.some(([v])=>v===val))opts.push([val,'原步骤已不可用']);
        opts.unshift(['','最近一次计算']);
      }else if(Array.isArray(rule.enum)||rule.type==='boolean'){
        opts=(isReq?[]:[['','沿用默认值']]).concat((rule.enum||[true,false]).map(v=>[String(v),names[v]||String(v)]));
        if(val!=null&&!opts.some(([v])=>v===String(val)))opts.unshift([String(val),String(val)]);
      }
      if(opts){
        ctrl='<select data-edit data-wf-field="'+esc(k)+'">'+opts.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(val??'')===v?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';
      }else{
        const text=CPWorkflow.formatField(rule,val);
        const attr=' data-edit data-wf-field="'+esc(k)+'" placeholder="'+esc(plain[k]??(isReq?'请填写':'可选'))+'"';
        ctrl=rule.type==='object'||rule.type==='array'&&k!=='indices'||k==='text'?
          '<textarea rows="2"'+attr+'>'+esc(text)+'</textarea>':'<input type="text"'+attr+' value="'+esc(text)+'">';
      }
      (advanced?extra:fields).push('<label class="wf-field'+(wide?' wf-wide':'')+'"><span class="wf-field-head">'+esc(title)+(isReq?'<em class="wf-req">必填</em>':'')+'</span>'+ctrl+'</label>');
    }
    const guide=guidedSettings(s,info);
    box.innerHTML=guide+fields.join('')||'<div class="wf-form-empty">'+(extra.length?'更多参数可在高级设置中修改。':'这一步无需填写参数。')+'</div>';
    $('wf-extra-form').innerHTML=extra.join('');
    $('wf-doc').textContent=info.description;
    $('wf-tool-info').textContent=s.name+' · '+(spec?.description||'');
    for(const el of root.querySelectorAll('[data-wf-field],[data-wf-patch],#wf-cutoffs')){
      el.disabled=busy||hasPending();
      el.onchange=()=>{
        if(busy||hasPending()||steps[chosen]!==s)return;
        const k=el.dataset.wfField,p=el.dataset.wfPatch;
        try{
          s.args??={};
          if(el.id==='wf-cutoffs'){
            const raw=el.value.trim(),values=raw.split(/[\s,，]+/).map(Number);
            if(!raw||values.length>100||values.some(v=>!Number.isFinite(v)||v<=0))throw Error('请填写 1 至 100 个大于零的截断能。');
            s.values=values;
          }else if(p){
            if(el.validity.badInput||!el.validity.valid||el.value&&el.valueAsNumber<=0&&p!=='temperature')throw Error('请填写有效的正数。');
            if(el.value)(s.args.patch??={})[p]=el.valueAsNumber;
            else if(s.args.patch){delete s.args.patch[p];if(!Object.keys(s.args.patch).length)delete s.args.patch;}
          }else{
            const next=CPWorkflow.readField(spec.inputSchema.properties[k],el.value,k);
            if(next===undefined){
              if(req.has(k))throw Error(CPWorkflow.title(k)+' 为必填项');
              delete s.args[k];
            }else s.args[k]=next;
          }
          syncStep(s);
          if(['runType','from','patch','text'].includes(k))renderForm(s);
          else if(p){
            const patch=$('wf-extra-form').querySelector('[data-wf-field="patch"]');
            if(patch)patch.value=s.args.patch?JSON.stringify(s.args.patch,null,2):'';
          }
          el.removeAttribute('aria-invalid');
          const invalid=root.querySelector('[aria-invalid="true"]');
          if(invalid)setErr(invalid.dataset.wfError);
        }catch(e){el.setAttribute('aria-invalid','true');el.dataset.wfError=displayError(e);setErr(el.dataset.wfError);}
      };
    }
  }
  function resourceInfo(){
    const plan=CPWorkflow.limits(steps,{...options,mpi:settings.mpi,omp:settings.omp});
    return plan.jobs?plan.jobs+' 项计算 · 最多 '+Math.min(plan.jobs,plan.concurrency)+' 项并行 · 预计最多 '+plan.peak+' 线程':'无需提交计算';
  }
  function drawStatus(){
    const list=collect(),count=list.length,total=steps.reduce((n,s)=>n+(s.name==='studio_launch'?(s.values?.length||1):0),0);
    $('wf-results').hidden=!count;
    $('wf-results').textContent='结果对比 · '+list.filter(x=>x.state==='completed').length+' / '+total;
    $('wf-resources').hidden=!total;
    $('wf-cores').value=options.maxCores||'';
    $('wf-concurrency').value=options.concurrency||1;
    try{$('wf-budget').textContent=resourceInfo();}catch(e){$('wf-budget').textContent=displayError(e);}
    $('wf-recover').hidden=!interrupted.length;
    $('wf-recover').textContent='恢复记录 · '+interrupted.length;
    $('wf-recover').disabled=busy;
    $('wf-run').disabled=busy||hasPending();
    $('wf-stop').textContent=checkpoint?.pendingJob?'停止跟踪':'停止';
    const mark=$('wf-notice');
    mark.hidden=!error&&!checkpoint?.pendingJob;
    mark.textContent=error||('跟踪任务 '+(checkpoint?.pendingJob?.result?.jobId||checkpoint?.pendingJob?.result?.file||'· 正在等待提交回执'));
  }
  async function restoreList(){
    interrupted=await dbRead();
    if(!interrupted.length)return refresh();
    const sorted=interrupted.slice().sort((a,b)=>b.updated-a.updated);
    modal('恢复工作流','<div class="note">重新接回原任务后，从未完成的步骤继续。恢复记录不会提交计算。</div><div id="flow22-history">'+
      sorted.map((r,i)=>'<button class="btn" data-restore="'+i+'">'+esc((r.needsReview?'待核实 · ':'')+'第 '+r.step+' 步'+(r.jobId?' · #'+r.jobId:'')+
        ' · '+new Date(r.updated).toLocaleString())+'<small>'+esc(JSON.parse(r.scope)[1])+'</small></button>').join('')+'</div>',[['关闭']]);
    for(const el of $('flow22-history').querySelectorAll('button'))el.onclick=wrap(async()=>{
      await invoke('studio_workflow',{operation:'restore',runId:sorted[+el.dataset.restore].runId},'manual');
      $('dialog').close();
    });
  }
  let overlay;
  async function compareRows(a,b){
    const box=$('flow22-overlay'),label=$('flow22-caption');
    if(!box)return;
    label.textContent='正在读取两份原始构型…';
    const coordinates=async item=>{
      await api.recent(item.file,'log');
      if(['GEO_OPT','CELL_OPT','MD'].includes(item.runType)){
        const frame=await api.watchTrajectory(item.file,'');
        if(!frame?.text)throw Error('暂未读到 '+item.name+' 的轨迹。');
        return frame.text.trimEnd().split(/\r?\n/).slice(2).map(l=>l.trim().split(/\s+/).slice(0,4).join(' '));
      }
      const src=(await api.recent(item.file,'input')).text;
      if(item.revision&&CPWorkflow.revise(src)!==item.revision)throw Error('输入已变化，请核对算例。');
      const model=CPWorkflow.coordinates(src);
      if(!model)throw Error('无法从该输入读取内嵌坐标。');
      return model.entries.map(({label,xyz})=>[model.elements[label.toUpperCase()]||label,...xyz].join(' '));
    };
    const [first,second]=await Promise.all([coordinates(a),coordinates(b)]);
    if($('flow22-overlay')!==box)return;
    const n=first.length+second.length;
    if(n>18000)throw Error('构型超过交互叠加范围，请分别查看原始结果。');
    overlay?.dispose();box.hidden=false;
    overlay=MoleculeViewer.create(box,{dark:true,background:'#192334'});
    overlay.setStyle('space');
    overlay.load([n,'absolute coordinates',...first,...second].join('\n')+'\n',{wrap:false});
    overlay.styleAtoms(first.map((_,i)=>i),{color:'#60c7ff',opacity:.66});
    overlay.styleAtoms(second.map((_,i)=>i+first.length),{color:'#ffb365',opacity:.72});
    overlay.fit();label.textContent='蓝 · '+a.name+'　橙 · '+b.name+'　原始坐标，未做平移或拟合';
    const svg=$('flow22-trace'),items=[a,b].filter(x=>x.trace?.length>1);
    if(!items.length)return;
    const points=items.flatMap(x=>x.trace),ys=points.map(p=>p[1]),xs=points.map(p=>p[0]);
    const minY=Math.min(...ys),minX=Math.min(...xs),dy=Math.max(...ys)-minY||1,dx=Math.max(...xs)-minX||1;
    svg.innerHTML='<svg viewBox="0 0 420 90" role="img" aria-label="两项能量随步骤变化">'+[a,b].map((r,i)=>
      '<polyline fill="none" stroke="'+(i?'#ffb365':'#60c7ff')+'" stroke-width="1.8" points="'+(r.trace||[]).map(([x,y])=>[5+410*(x-minX)/dx,82-76*(y-minY)/dy].join(',')).join(' ')+'"/>').join('')+'</svg><small>步号 '+minX+' – '+Math.max(...xs)+'　·　能量 '+minY.toPrecision(7)+' – '+Math.max(...ys).toPrecision(7)+' Ha（末段）</small>';
  }
  function viewResults(){
    const list=table();
    const status={...statusNames,completed:'进程完成',submitted:'已提交',sending:'等待回执',reading:'等待文件',queued:'待重试',
      rejected:'未提交',converged:'已收敛',max_steps:'达到上限',unknown:'待核实'};
    const value=v=>esc(v==null?'—':typeof v==='number'?Number(v.toPrecision(8)).toString():String(v));
    const data=list.map((r,i)=>'<tr><td><input type="checkbox" aria-label="选择算例 '+(i+1)+'" data-compare="'+i+'" '+(!r.file?'disabled':'')+'></td>'+
      cells(r).map((v,k)=>'<td title="'+value(v)+'">'+value(k===2||k===3?status[v]||v:v)+'</td>').join('')+
      '<td>'+(r.state==='failed'&&!busy?'<button class="btn" data-retry="'+i+'">重试此项</button>':'')+'</td></tr>').join('');
    modal('批量结果 · '+list.length+' 项','<div id="flow22-comparison"><div class="row"><button class="btn" id="flow22-show">叠加两项</button>'+
      '<button class="btn" id="flow22-csv">CSV</button><button class="btn" id="flow22-xlsx">Excel</button></div>'+
      '<div class="flow22-table"><table><thead><tr><th></th>'+columns.map(k=>'<th>'+k+'</th>').join('')+'<th></th></tr></thead><tbody>'+data+'</tbody></table></div>'+
      '<details><summary>能量参考态与计量关系</summary><p class="note">不同组成或设置需逐项填写参考能量和计量数。比较值为（总能量 − 参考能量）÷ 计量数。</p>'+
      '<div class="flow22-table"><table><tr><th>算例</th><th>参考能量 / Ha</th><th>计量数</th></tr>'+
      list.map((r,i)=>'<tr><td>'+esc(r.name)+'</td><td><input type="number" step="any" id="flow22-energy-'+i+'" value="'+value(references[r.id]?.energyHa??'')+'"></td><td><input type="number" step="any" min="0" id="flow22-unit-'+i+'" value="'+value(references[r.id]?.units??1)+'"></td></tr>').join('')+
      '</table></div><button class="btn" id="flow22-recalc">更新比较</button></details><div id="flow22-caption" class="note">相对能量只纳入收敛且口径匹配的算例。用时按提交至完成记录估算，包含排队。</div>'+
      '<div id="flow22-overlay" hidden></div><div id="flow22-trace"></div></div>',[['关闭']]);
    const dlg=$('dialog');dlg.classList.add('flow22-wide');
    dlg.addEventListener('close',()=>{overlay?.dispose();overlay=null;dlg.classList.remove('flow22-wide');},{once:true});
    $('flow22-csv').onclick=wrap(()=>api.save('comparison.csv',csv(list)));
    $('flow22-xlsx').onclick=wrap(()=>api.save('comparison.xlsx',CPExcel.write([{name:'结果对比',columns,rows:list.map(cells)}])));
    $('flow22-show').onclick=wrap(async()=>{
      const rows=[...$('flow22-comparison').querySelectorAll('[data-compare]:checked')].map(el=>list[+el.dataset.compare]);
      if(rows.length!==2)throw Error('请勾选两项。');
      try{await compareRows(...rows);}catch(e){$('flow22-caption').textContent=displayError(e);}
    });
    $('flow22-recalc').onclick=wrap(()=>{
      const next={};
      for(const [i,r] of list.entries()){
        const energyHa=$('flow22-energy-'+i).valueAsNumber,units=$('flow22-unit-'+i).valueAsNumber;
        if(Number.isFinite(energyHa)){
          if(!Number.isFinite(units)||units<=0)throw Error('计量数须为正数。');
          next[r.id]={energyHa,units};
        }
      }
      references=next;dlg.close();setTimeout(viewResults,0);
    });
    for(const el of $('flow22-comparison').querySelectorAll('[data-retry]'))el.onclick=wrap(async()=>{
      const item=list[+el.dataset.retry];
      await retry(item.step,item.item);dlg.close();toast('该项已排入重试队列。点击继续执行，其余已完成任务保持原结果。');
    });
  }
  function graphControls(){
    const s=steps[chosen],before=steps.slice(0,chosen).map((t,i)=>[t.id||'step'+(i+1),label(t.name)]);
    $('wf-graph').textContent=graph?'列表':'流程图';
    $('wf-list').classList.toggle('wf-graph',graph);
    $('wf-after').innerHTML=before.length?before.map(([id,name])=>'<label><input data-edit type="checkbox" value="'+esc(id)+'" '+(s.after?.includes(id)?'checked':'')+'>'+esc(id+' · '+name)+'</label>').join(''):'首步没有上游依赖';
    for(const el of $('wf-after').querySelectorAll('input'))el.onchange=()=>{
      s.after=[...$('wf-after').querySelectorAll('input:checked')].map(x=>x.value);
      if(!s.after.length)delete s.after;
      update();
    };
  }
  let layoutQueued=false;
  function layoutChanged(){
    if(page!=='workflow'||layoutQueued)return;
    layoutQueued=true;
    requestAnimationFrame(()=>{layoutQueued=false;if(page==='workflow')document.dispatchEvent(new Event('wb-refresh'));});
  }
  function renderOverview(){
    layoutChanged();
    const meta=stepInfo(steps[chosen],chosen);
    const preset=templateValue();
    $('wf-template').value=preset;
    $('wf-sum-op').textContent=meta.title;
    $('wf-sum-opname').textContent='第 '+(chosen+1)+' 步 · '+meta.hint;
    $('wf-step-name').textContent=meta.title;
    $('wf-doc').textContent=meta.description;
    $('wf-sum-note').textContent=steps.some(s=>s.name==='studio_launch')?'按步骤提交并跟踪计算':
      preset!==''?'此流程无需提交计算':'按顺序执行已选操作';
    for(const [i,node] of [...$('wf-list').querySelectorAll('.wf-row')].entries()){
      const step=steps[i],info=stepInfo(step,i),status=rows[i]?.state;
      node.querySelector('strong').textContent=info.title;
      node.querySelector('small').textContent=[info.hint,step.when?'有执行条件':'',step.after?.length?'依赖 '+step.after.length+' 步':''].filter(Boolean).join(' · ');
      node.querySelector('small').hidden=!graph;
      node.setAttribute('aria-current',i===chosen?'step':'false');
      node.classList.toggle('current',i===chosen);
      const badge=node.querySelector('.wf-badge');
      badge.hidden=!status;badge.className='wf-badge state-'+(status||'ready');badge.textContent=statusNames[status]||status||'';
    }
  }
  function refresh(){
    if(!$('wf-list')||page!=='workflow')return;
    const s=steps[chosen]||steps[0];if(!s)return;
    drawStatus();graphControls();
    const done=rows.filter(r=>['done','skipped'].includes(r?.state)).length;
    const activePhase=pause?'paused':phase;
    $('wf-state').textContent=statusNames[activePhase]+' · '+done+' / '+steps.length;
    $('wf-sum-state').textContent=statusNames[activePhase];
    $('wf-sum-card').dataset.phase=activePhase;
    $('wf-sum-progress').textContent=done+' / '+steps.length;
    $('wf-sum-meter').style.width=(steps.length?Math.round(done*100/steps.length):0)+'%';
    if($('wf-list').children.length!==steps.length)$('wf-list').innerHTML=steps.map((_,i)=>
      '<button class="wf-row" draggable="true" data-wf="'+i+'"><span>'+String(i+1).padStart(2,'0')+'</span><b><strong></strong><small></small></b><em class="wf-badge" hidden></em></button>').join('');
    renderOverview();
    let dragStep=-1;
    $('wf-list').querySelectorAll('button').forEach(b=>{
      const i=+b.dataset.wf;
      b.onclick=()=>select(i);
      b.oncontextmenu=e=>{
        e.preventDefault();e.stopPropagation();select(i);
        const action=(id,glyph,label)=>{
          const button=$('wf-'+id);
          return [glyph,label,()=>button.click(),{disabled:button.disabled?'当前不可用':''}];
        };
        StudioWorkbench.menu(e.clientX,e.clientY,[action('up','arrow-up','上移'),action('down','arrow-down','下移'),
          action('add','plus','在末尾添加步骤'),null,action('check','list-checks','检查流程'),null,action('remove','trash-2','移除此步骤')],{target:b});
      };
      b.draggable=!busy&&!hasPending();
      const clearDrop=()=>b.classList.remove('wf-drag-over','wf-drop-after');
      const after=e=>e.clientY>b.getBoundingClientRect().top+b.offsetHeight/2;
      b.ondragstart=e=>{dragStep=i;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move';};
      b.ondragend=()=>{dragStep=-1;clearDrop();};
      b.ondragover=e=>{
        if(dragStep<0||dragStep===i)return;
        e.preventDefault();b.classList.add('wf-drag-over');b.classList.toggle('wf-drop-after',after(e));
      };
      b.ondragleave=e=>{if(!b.contains(e.relatedTarget))clearDrop();};
      b.ondrop=e=>{
        clearDrop();if(dragStep<0||dragStep===i||busy||hasPending())return;
        e.preventDefault();const at=i+Number(after(e))-Number(dragStep<i);
        if(at===dragStep)return;
        steps.splice(at,0,...steps.splice(dragStep,1));chosen=at;dragStep=-1;update();
      };
    });
    $('wf-op').value=s.name;
    renderForm(s);
    $('wf-params').value=JSON.stringify(s.args||{},null,2);
    const models=!!modelBatch(s)||!!s.values?.some(v=>v?.model||v?.text?.length>8192);
    $('wf-values').readOnly=models;
    $('wf-values').value=models?s.values.length+' 项独立输入 · 可导出查看':s.values?JSON.stringify(s.values):'';
    $('wf-condition').value=s.when?JSON.stringify(s.when):'';
    showResult();
    $('wf-stop').hidden=$('wf-pause').hidden=!busy;
    setErr(formError);
    for(const el of root.querySelectorAll('[data-edit]'))el.disabled=busy||hasPending()&&el.id!=='wf-save';
    $('wf-pause').disabled=$('wf-stop').disabled=!busy;
    $('wf-up').disabled||=chosen===0;
    $('wf-down').disabled||=chosen===steps.length-1;
    $('wf-remove').disabled||=steps.length===1;
    $('wf-pause').textContent=pause?'继续':'暂停';
    if($('wf-resume')){
      $('wf-resume').hidden=$('wf-resume').disabled=!canResume();
      $('wf-resume').textContent=checkpoint?.retrySafe===false?'核对回执':checkpoint?.pendingJob?'继续跟踪':'继续执行';
    }
  }
  function readStep(){
    if(busy)return;
    const s=steps[chosen];
    try{
      const parsed=JSON.parse($('wf-params').value||'{}');
      if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('JSON 参数必须是对象 {}');
      const next={...s,args:parsed};
      for(const [id,k] of [['wf-values','values'],['wf-condition','when']]){
        if($(id).readOnly)continue;
        const text=$(id).value.trim();
        if(text)next[k]=JSON.parse(text);else delete next[k];
      }
      if(next.values!==undefined&&(!Array.isArray(next.values)||!next.values.length||next.values.length>100))throw Error('批量变量需为 1 至 100 项。');
      if(JSON.stringify(s.args||{})===JSON.stringify(next.args)&&JSON.stringify(s.when)===JSON.stringify(next.when)&&
        ($('wf-values').readOnly||JSON.stringify(s.values)===JSON.stringify(next.values))){setErr('');return;}
      steps[chosen]=next;syncStep(next);renderForm(next);
    }catch(e){
      setErr(displayError(e));
      throw e;
    }
  }
  async function mount(){
    if(!api.automationCatalog){root.textContent='请使用桌面版工作流。';return;}
    await init();
    interrupted=await dbRead();
    if($('wf-list'))return refresh();
    const button=(id,title,primary=false,edit=true)=>'<button class="btn'+(primary?' primary':'')+'" id="wf-'+id+'" '+(edit?'data-edit':'')+'>'+title+'</button>';
    const templateOptions=templates.map(([name],i)=>'<option value="'+i+'">'+esc(name)+'</option>');
    root.innerHTML='<div class="headline"><h1>工作流</h1><div class="row"><span id="wf-state"></span><span id="wf-hosted"></span>'+button('recover','恢复记录',false,false)+button('results','结果对比',false,false)+button('open','导入')+button('save','导出')+button('pause','暂停',false,false)+button('stop','停止',false,false)+button('resume','从失败处继续',false,false)+button('run',icon('play')+'运行流程',true)+'</div></div>'+
      '<div class="wf-summary">'+
        '<div class="wf-kpi" id="wf-sum-card" data-phase="ready"><span class="wf-kpi-label"><i class="wf-dot"></i>当前状态</span><strong class="wf-kpi-val" id="wf-sum-state"></strong><small class="wf-kpi-sub" id="wf-sum-note"></small></div>'+
        '<div class="wf-kpi wf-kpi-warm" id="wf-sum-card-progress"><span class="wf-kpi-label">步骤进度</span><strong class="wf-kpi-val" id="wf-sum-progress"></strong><div class="wf-meter"><div id="wf-sum-meter"></div></div></div>'+
        '<div class="wf-kpi wf-kpi-cyan" id="wf-sum-card-op"><span class="wf-kpi-label">当前选中</span><strong class="wf-kpi-val" id="wf-sum-op"></strong><small class="wf-kpi-sub" id="wf-sum-opname"></small></div>'+
      '</div>'+
      '<div id="wf-notice" class="wf-err" role="status" hidden></div>'+
      '<div id="wf-resources" class="row" hidden><span id="wf-budget" class="meta"></span><span class="push"></span><details class="wf-limits"><summary>并行设置</summary><div class="row"><label>并发上限<input data-edit id="wf-concurrency" type="number" min="1" max="16" value="1"></label><label>线程上限<input data-edit id="wf-cores" type="number" min="1" placeholder="自动"></label></div></details></div>'+
      '<div class="wf-grid"><section class="card wf-sequence" aria-label="流程步骤"><header class="row wf-section-head"><h2>流程步骤</h2><span class="push"></span>'+button('graph','列表',false,false)+'</header>'+
      '<label class="wf-templates">模板<select data-edit id="wf-template" aria-label="工作流模板"><option value="" disabled>自定义流程</option><optgroup label="常用计算">'+templateOptions.slice(4).join('')+'<option value="models">批量结构计算</option></optgroup><optgroup label="检查与准备">'+templateOptions.slice(0,4).join('')+'</optgroup></select></label>'+
      '<div id="wf-list" aria-label="选择步骤"></div><div class="row wf-actions">'+button('add',icon('plus')+'添加步骤')+button('up','上移')+button('down','下移')+button('remove','移除')+'</div></section>'+
      '<section class="card wf-pane" aria-label="步骤参数"><header class="row wf-section-head"><h2 id="wf-step-name">步骤参数</h2><span class="push"></span>'+button('check',icon('list-checks')+'检查流程')+'</header>'+
      '<div id="wf-doc" class="meta"></div><label class="wf-operation">步骤操作<select data-edit id="wf-op">'+catalog.filter(t=>!/^studio_(workflow|execute|call|windows)/.test(t.name)).map(t=>'<option value="'+esc(t.name)+'">'+esc(label(t.name))+'</option>').join('')+'</select></label>'+
      '<div id="wf-err" class="wf-err" hidden></div><div id="wf-form" class="wf-form"></div>'+
      '<details id="wf-advanced" class="wf-json-box"><summary>高级设置</summary><div class="wf-advanced-body"><div class="meta" id="wf-tool-info"></div><div id="wf-extra-form" class="wf-form"></div>'+
      '<label class="wf-field">完整参数 JSON<textarea data-edit id="wf-params" aria-label="步骤参数" spellcheck="false"></textarea></label>'+
      '<div class="wf-extra"><label>批量变量<input data-edit id="wf-values" placeholder="[1, 2, 3]  →  {{variable}}"></label><label>执行条件<input data-edit id="wf-condition" placeholder=\'{"path":"step1.valid","equals":true}\'></label></div>'+
      '<div><h2>上游依赖</h2><div id="wf-after"></div></div></div></details>'+
      '<section class="wf-output" aria-label="执行结果"><header class="row wf-section-head"><h2>执行结果</h2></header><div id="wf-response" role="status"></div><details id="wf-raw" hidden><summary>查看原始摘要</summary><pre id="wf-raw-text"></pre></details></section></section></div><input type="file" hidden id="wf-load" accept=".json">';
    icons();
    for(const id of ['wf-params','wf-condition','wf-values'])$(id).onchange=()=>{try{readStep();}catch(e){toast(displayError(e));}};
    $('wf-op').onchange=()=>{
      const spec=catalog.find(t=>t.name===$('wf-op').value);
      const args=Object.fromEntries(spec.inputSchema.required.map(k=>{const r=spec.inputSchema.properties[k];return [k,r.enum?.[0]??({string:'',number:1,integer:1,array:[],object:{},boolean:false}[r.type]??null)];}));
      steps[chosen]={name:spec.name,args};update();
    };
    $('wf-template').onchange=e=>{
      const value=e.target.value;
      if(!value||busy||hasPending())return;
      if(value==='models'){
        e.target.value=templateValue();
        go('modeling');
        requestAnimationFrame(()=>{
          if(page!=='modeling')return;
          const area=document.querySelector('#modeling [data-m21="generate"]')?.closest('details');
          if($('modeling').classList.contains('m21-collapsed')||document.querySelector('#modeling .m21-editor:is(.pn-fold,.pn-hide)'))document.querySelector('#modeling [data-m21="togglePanel"]')?.click();
          if(area){area.open=true;area.scrollIntoView({block:'nearest'});}
          toast('在「候选构型」中生成并比较，选择构型后点「送入工作流」。',5200);
        });
        return;
      }
      $('wf-advanced').open=false;
      steps=structuredClone(templates[+value][1]);chosen=0;update();
    };
    on('wf-add',()=>{
      if(formError)throw Error(formError);
      readStep();steps.push({name:'studio_inspect',args:{}});chosen=steps.length-1;update();
      $('wf-list').lastElementChild.scrollIntoView({block:'nearest'});$('wf-op').focus();
    });
    on('wf-remove',()=>{
      if(steps.length===1||busy||hasPending())return;
      const before=steps.slice(),index=chosen;
      steps.splice(chosen,1);chosen=Math.min(chosen,steps.length-1);update();
      const remaining=steps.slice();
      toast('已移除步骤',6000,{label:'撤销',run:()=>{
        if(busy||hasPending()||runId||steps.length!==remaining.length||steps.some((s,i)=>s!==remaining[i]))return toast('流程已更改，无法撤销。');
        steps=before;chosen=index;update();
      }});
    });
    for(const [id,d] of [['up',-1],['down',1]])on('wf-'+id,()=>{const next=chosen+d;if(!steps[next])return;[steps[next],steps[chosen]]=[steps[chosen],steps[next]];chosen=next;update();});
    on('wf-check',()=>{if(formError)throw Error(formError);readStep();CPWorkflow.prepare(steps,catalog);toast('工作流结构检查通过。');});
    on('wf-save',()=>{if(formError)throw Error(formError);if(!hasPending())readStep();return api.save('workflow.json',JSON.stringify({steps:definition()},null,2));});
    on('wf-open',()=>$('wf-load').click());
    $('wf-load').onchange=wrap(async e=>{const f=e.target.files[0];if(f){if(f.size>8000000)throw Error('工作流文件过大。');const doc=JSON.parse(await f.text());if(!Array.isArray(doc.steps))throw Error('无效的工作流。');await invoke('studio_workflow',{operation:'set',steps:doc.steps});}e.target.value='';});
    window.StudioHosted?.mount?.($('wf-hosted'));
    on('wf-recover',restoreList);on('wf-results',viewResults);
    on('wf-graph',()=>{graph=!graph;refresh();});
    $('wf-concurrency').onchange=$('wf-cores').onchange=wrap(()=>{
      options={concurrency:$('wf-concurrency').valueAsNumber,maxCores:$('wf-cores').value?$('wf-cores').valueAsNumber:undefined};
      persist();drawStatus();
    });
    on('wf-run',()=>{
      if(formError)throw Error(formError);
      readStep();
      const count=steps.filter(s=>s.name==='studio_launch').reduce((n,s)=>n+(s.values?.length||1),0);
      if(count>1){
        const sequence=CPWorkflow.revise(JSON.stringify(steps)),owner=CPWorkflow.workspace(project),rev=revision(),env=environment();
        modal('运行工作流？','<div class="flow22-dialog"><div class="flow22-lead">'+esc(resourceInfo())+'</div><p class="note">每项计算使用独立目录。暂停或停止跟踪会保留已经提交的计算。</p></div>',[['取消'],['运行',()=>{
          if(sequence!==CPWorkflow.revise(JSON.stringify(steps))||owner!==CPWorkflow.workspace(project)||rev!==revision()||env!==environment())throw Error('流程或计算位置已更改，请重新预览。');
          start('manual',false);
        },true]]);return;
      }
      start('manual',false);
    });
    on('wf-resume',()=>start('manual',true));
    on('wf-stop',()=>{cancel=true;pause=false;refresh();});
    on('wf-pause',()=>{pause=!pause;refresh();});
    const cardBox=root.querySelector('.wf-summary');
    if(cardBox&&window.StudioWorkbench){
      let cardPrefs={};try{cardPrefs=JSON.parse(localStorage.getItem(cardsKey)||'{}');}catch{}
      for(const cid of Array.isArray(cardPrefs.order)?cardPrefs.order:[]){
        const el=$(cid);
        if(el?.parentElement===cardBox)cardBox.append(el);
      }
      let dragCard='';
      for(const card of cardBox.querySelectorAll('.wf-kpi')){
        card.draggable=true;
        card.ondragstart=e=>{dragCard=card.id;e.dataTransfer.setData('text/plain',card.id);};
        card.ondragover=e=>{if(dragCard&&dragCard!==card.id)e.preventDefault();};
        card.ondrop=e=>{if(!dragCard||dragCard===card.id)return;e.preventDefault();const src=$(dragCard);if(!src)return;const kids=[...cardBox.children];if(kids.indexOf(src)<kids.indexOf(card))card.after(src);else card.before(src);cardPrefs.order=[...cardBox.children].map(x=>x.id);try{localStorage.setItem(cardsKey,JSON.stringify(cardPrefs));}catch{}dragCard='';};
      }
    }
    root.addEventListener('toggle',layoutChanged,true);
    refresh();
  }
  return {mount,invoke,summary,assertActive,assertCanSwitch,exportDefinition,importDefinition,importCandidates};
})();
