'use strict';
// Native workspace operations. Text presets never enter this path.
window.StudioAPI=(()=>{
  const older=[];
  let queued=Promise.resolve();
  const structural=v=>v?.getScene()?v:null;
  function viewer(){
    if(page==='modeling')return structural(window.StudioModeling?.getViewer?.());
    return structural(window.modelViewer?.())||structural(page==='project'?samplePreview:view);
  }
  function revision(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    return text.length+'-'+(h>>>0).toString(16);
  }
  function input(){
    rememberRaw();
    const d=readDraft();
    return {text:d.text,revision:revision(d.text),config:structuredClone(draft.config),errors:d.errors,warnings:d.warnings,
      readOnlyView:!!taskDocument(),linkedInput:taskDocument()?.base,dirty:!!draft.dirty};
  }
  function change({text,patch,revision:expected,show:reveal=true}){
    const prior=input();
    if(expected&&expected!==prior.revision)throw Error('输入已改变，请读取当前草稿。');
    if(text!==undefined&&!text.trim())throw Error('输入文件为空。');
    if(!text&&!patch)throw Error('请提供输入文本或参数改动。');
    const base=text??draft.base,config=text?CPInputs.parse(text):structuredClone(draft.config);
    for(const [k,v] of Object.entries(patch||{})){
      if(!Object.hasOwn(config,k)||v===null||typeof v==='object')throw Error('不可直接修改此字段，请通过完整输入文本设置：'+k);
      if(typeof config[k]==='boolean'&&typeof v!=='boolean'||typeof config[k]==='number'&&!Number.isFinite(v))throw Error('参数类型不匹配：'+k);
      config[k]=v;
    }
    const checked=CPInputs.render(config,base);
    if(checked.errors.length)throw Error(checked.errors.join('\n'));
    const saved=draft;
    draft={...draft,base,config,dirty:true,rawChanged:false};
    if(text){delete draft.resumeToken;delete draft.resumeRemoteId;delete draft.remotePath;delete draft.file;}
    group='任务';
    older.push({before:saved,after:revision(readDraft().text)});if(older.length>30)older.shift();
    if(reveal)go('input');else if(page==='input')paintEditor();else paintStatus();
    draftSignal();return input();
  }
  function preferences(){
    const engine={};
    for(const k of ['engine','mpi','omp','distro','executable','dataDir','mpiExe','ovito','vmd'])engine[k]=settings[k];
    return {appearance:StudioAppearance.inspect(),engine,layout:StudioWorkbench.inspect()};
  }
  function inspect(){
    return {version:settings.version,page,project:project.title,files:project.files.length,
      activeServer:StudioRemote.active()?.name||null,draft:{dirty:!!draft.dirty,project:draft.config.project,runType:draft.config.runType},
      job:studioSnapshot(),structure:assistantStructure(),model:window.StudioModeling?.summary?.()||null,
      views:Object.keys(studioViewNames),workflow:window.StudioTasks?.summary?.()};
  }
  async function run(args,submit,workflowContext,signal){
    const before=input(),independent=args.text!==undefined||args.patch!==undefined;
    if(args.revision&&args.revision!==before.revision)throw Error('草稿已更新，操作取消。');
    if(taskDocument()&&!args.text)throw Error('当前显示已接入任务的输入。请先建立独立草稿。');
    if(!args.text&&before.errors.length)throw Error(before.errors.join('\n'));
    let d=readDraft(),c=draft.config;
    const remote=StudioRemote.active(),original=draft,owner=CPWorkflow.workspace(project);
    if(independent){
      const base=args.text??before.text;
      if(typeof base!=='string'||!base.trim())throw Error('算例输入为空。');
      c=args.text?CPInputs.parse(base):structuredClone(c);
      for(const [k,v] of Object.entries(args.patch||{})){
        if(!Object.hasOwn(c,k)||v==null||typeof v==='object'||typeof v!==typeof c[k]&&!(c[k]===''&&Number.isFinite(v)))throw Error('无效的参数改动 · '+k);
        c[k]=v;
      }
      d=CPInputs.render(c,base);
      if(d.errors.length)return {submitted:false,errors:d.errors};
    }
    const token=workflowContext?.resumeToken??(!args.text?draft.resumeToken:undefined);
    if((token||draft.resumeRemoteId)&&!workflowContext?.resumeToken&&draft.resumeRemoteId!==remote?.id)throw Error('检查点与计算位置不一致。');
    const stem=String(c.project||'run').replace(/[^\w.-]/g,'_').slice(0,60);
    const dir=args.dir||(remote?StudioRemote.launchDir(stem):settings.documents+'\\Studio\\'+stem+'-'+Date.now());
    const payload={dir,mpi:args.mpi||settings.mpi,omp:args.omp||settings.omp,project:c.project,text:d.text,env:d.env,runType:c.runType,
      startStep:c.runType==='MD'?c.stepStart:null,totalSteps:c.runType==='MD'?c.steps:null,resumeToken:token,guided:true,
      requestId:workflowContext?.requestId||args.requestId,workflowRunId:workflowContext?.runId,modelSnapshot:workflowContext?.modelSnapshot||window.StudioModeling?.launchSnapshot?.(d.text),
      ...(remote?{remoteId:remote.id,sourceDir:workflowContext?.sourceDir||draft.dir,remoteSource:!args.text&&StudioRemote.validFile(draft)||undefined}:{})};
    const report=await api.preflight(payload);
    if(!submit||report.errors?.length)return {dir,submitted:false,...report};
    signal?.throwIfAborted();
    if(workflowContext)StudioTasks.assertActive(workflowContext);
    if(original!==draft||owner!==CPWorkflow.workspace(project)||before.revision!==input().revision||StudioRemote.active()?.id!==remote?.id)throw Error('输入或目标已更改。');
    const job=await api.launch(payload);
    if(!workflowContext?.background)window.StudioModeling?.bindJob?.(job,d.text);
    let monitorError=job.attachError;
    if(!workflowContext?.background)try{
      if(workflowContext)StudioTasks.assertActive(workflowContext);
      if(original===draft&&before.revision===input().revision&&owner===CPWorkflow.workspace(project)&&StudioRemote.active()?.id===remote?.id){
        if(remote)await StudioRemote.follow(job,job,workflowContext);
        else await observe(job,{startStep:job.startStep,totalSteps:job.totalSteps});
      }else monitorError='已提交，工作台已切换。';
    }catch(e){monitorError=displayError(e);}
    return {submitted:true,dir:job.remoteDir||job.dir||dir,file:job.file,input:job.input,localDir:job.dir,project:job.project,
      remoteId:job.remoteId,remoteDir:job.remoteDir,remotePath:job.remotePath,jobId:job.remoteJobId,pid:job.pid,started:job.started,date:job.date,
      requestId:job.requestId,runType:job.runType||c.runType,mpi:payload.mpi,omp:payload.omp,revision:revision(d.text),monitorError,
      comparisonKey:workflowContext?CPWorkflow.coordinates(d.text)?.key:undefined};
  }
  async function remoteOperation(a){
    const state=await api.remote('state');
    let next=state;
    if(a.action==='connect'){
      const p=state.profiles.find(p=>p.id===a.id);
      if(!p)throw Error('请选择已保存的服务器档案。');
      next=await api.remote('connect',p);StudioRemote.setState(next);
    }else if(a.action==='disconnect'){next=await api.remote('disconnect');StudioRemote.setState(next);}
    else if(a.action!=='state')return await api.remote(a.action,a)??{ok:true};
    return {connected:next.connected,active:next.active?.id,root:next.root,scheduler:next.scheduler,
      profiles:next.profiles.map(({name,id,host})=>({id,name,host}))};
  }
  function exported(a,out,content){
    if(!a.saveTo)return out;
    return {...out,_saveTo:{targetPath:a.saveTo,overwrite:a.overwrite===true,
      content:typeof content==='string'?content:JSON.stringify(content,null,2)}};
  }
  function seriesInfo(data,previewLimit){
    const {frames,normalization,points,range,reference,summary}=data;
    return {frames,normalization,range,reference,summary,provenance:data.provenance,blocks:data.blocks,count:points.length,
      ...(previewLimit?{preview:points.slice(0,previewLimit),truncated:points.length>previewLimit}:{points})};
  }
  async function invoke(name,a,origin,workflowContext,signal){
    if((name==='studio_data'||name==='studio_trajectory')&&Object.hasOwn(a,'saveTo')&&!a.saveTo?.trim())
      throw Error('请填写非空的绝对保存路径。');
    if(name.startsWith('studio_structure_'))return StudioModeling.invoke(name,a);
    if(name.startsWith('studio_workflow'))return StudioTasks.invoke(name,a,origin);
    switch(name){
      case 'studio_inspect':return inspect();
      case 'studio_preferences':return preferences();
      case 'studio_appearance':{
        const {palette,cards,...patch}=a;
        if(palette)StudioWorkbench.palette(palette);
        if(cards!==undefined)StudioWorkbench.showCards(cards);
        StudioAppearance.update(patch);return preferences().appearance;
      }
      case 'studio_configure':settings=await api.config(a);formSettings={...settings};if(page==='settings')renderSettings();return preferences().engine;
      case 'studio_layout':if(a.patch)StudioWorkbench.patch(a.patch);return StudioWorkbench.inspect();
          case 'studio_keywords':
          case 'studio_keyword_set':{
            const definition=schemaCache||(await api.definition()).data;
            const tree=SchemaUI.readModel(definition),doc=input(),parsed=CPSchema.document(doc.text);
            if(name==='studio_keywords'){
              const nodes=CPSchema.search(tree,a.query,Math.min(a.limit||12,70));
              return {version:tree.version,keywords:tree.keywords.length,revision:doc.revision,items:nodes.map(node=>{
                const value=CPSchema.resolve(parsed,node,a.choices||{});
                return {name:node.name,path:node.path,section:!!node.section,type:node.type,unit:node.unit,default:node.defaultValue,
                  choices:node.values?.map(x=>x.name),description:node.description,current:value.value,occurrences:value.records.length};
              })};
            }
            const target=(a.section?tree.sections:tree.keywords).find(n=>n.path===a.path.toUpperCase());
            if(!target)throw Error('未找到完整关键词路径。');
            if(a.revision&&a.revision!==doc.revision)throw Error('输入已更改。');
            const diff=CPSchema.patch(parsed,target,a.choices||{},a.value||'',a.remove?'remove':'set');
            if(!diff.changed)return {changed:false,revision:doc.revision};
            const saved=change({text:diff.text,revision:doc.revision,show:a.show});
            return {changed:true,before:diff.before,after:diff.after,revision:saved.revision,actual:CPSchema.resolve(CPSchema.document(saved.text),target,a.choices||{}).value};
          }
          case 'studio_trajectory':{
            if(a.mode==='events')return StudioScience.events(a,signal);
            if(!a.mode){
              if(a.saveTo)throw Error('导出轨迹统计时需要指定分析类型。');
              return {modes:{...ScienceMath.kinds,events:'轨迹事件'}};
            }
            const report=await StudioScience.run({...a,...(a.indices?{indices:a.indices.map(i=>i-1)}:{}),
              signal,active:()=>!signal?.aborted});
            const format=limit=>({mode:a.mode,sourceFile:trajectory?.file||null,...seriesInfo(report,limit),
              ...(report.comparison?{comparison:seriesInfo(report.comparison,limit)}:{})});
            // Keep the existing top-level series and add the second window alongside it.
            return exported(a,format(report.comparison?20:40),a.saveTo?format():undefined);
          }
          case 'studio_timeline':{
            if(a.action==='locate')await StudioTimeline.locate(a.frame);
            else if(a.action==='step')await StudioTimeline.step(a.step);
            else if(a.action==='range')StudioTimeline.setRange(a.first,a.last);
            else if(a.action==='play')StudioTimeline.play(false);
            else if(a.action==='pause'){pause();pausePreview();}
            else if(a.action==='trails'||a.action==='clearTrails')return executeStudioCommand({op:a.action});
            return {...StudioTimeline.state(),frame:StudioTimeline.context().frame};
          }
          case 'studio_terminal_open':{
            if(a.shell==='ssh'&&!StudioRemote.active())throw Error('请先连接服务器。');
            await TerminalDock.create(a.shell,a.directory);return {shell:a.shell};
          }
          case 'studio_package':return StudioRecovery.packageProject(a);
          case 'studio_recovery':return StudioRecovery.invoke(a);
          case 'studio_hosted':return StudioHosted.invoke(a,signal);
          case 'studio_project_save':{
            if(typeof saveProject==='function'){
              if(a.target==='remote'&&!StudioRemote.active())throw Error('请先连接服务器。');
              const file=await saveProject(a.target!=='remote',a);return {file,target:a.target||'local'};
            }
            const original=project;
            const data={...project,draft:input().text,models:StudioModeling.archive(),guided:!!draft.guided,saveTo:a.path,overwrite:a.overwrite===true};
            const file=await api.saveProject(data);
            if(project===original&&file){
              project={...original,path:file};
              CPWorkflow.transfer(original,project);StudioModeling.transfer(original,project);
              if(data.draft===input().text)draft.dirty=false;
              paintLibrary();
            }
            return {file};
          }
          case 'studio_render_save':{
            const v=viewer();if(!v)throw Error('暂无可用结构。');
            const output=a.background==='white'?{background:'#ffffff',clean:true,labels:false,box:false,trails:false}:
              a.background==='transparent'?{transparent:true}:{};
            const data=v.toDataURL({width:a.width||2400,...output});
            return api.exportPNG(a.path,data,a.overwrite===true);
          }
          case 'studio_input_get':return input();
      case 'studio_input_set':return change(a);
      case 'studio_input_undo':{
        const last=older.at(-1);
        if(!last||last.after!==input().revision)throw Error('没有可安全回退的草稿版本。');
        draft=older.pop().before;group='任务';if(page==='input')paintEditor();else paintStatus();return input();
      }
      case 'studio_data':{
        if(workflowContext?.artifact&&['log','series'].includes(a.kind))
          return StudioAnalysis22.query({...a,scope:a.scope||'all'},signal,workflowContext.artifact);
        if(['series','log'].includes(a.kind)&&(a.scope!=='visible'||a.kind==='series'&&globalThis.StudioAnalysis22&&queryData?.envelope)&&typeof StudioAnalysis22!=='undefined'&&StudioAnalysis22.available())
          return StudioAnalysis22.query(a,signal);
        const start=a.offset??0,limit=Math.min(a.limit||40,200);
        if(a.kind==='log'){
          const allLines=logText.trimEnd()?logText.trimEnd().split(/\r?\n/):[];
          if(a.scope==='visible')allLines.splice(0,Math.max(0,allLines.length-280));
          const slice=allLines.slice(-start-limit,start?-start:undefined);
          const out={totalCount:allLines.length,returned:slice.length,truncated:allLines.length>slice.length,sourceFile:source?.log||source?.file||null,lines:slice};
          return exported(a,out,a.scope==='visible'?allLines.join('\n'):logText);
        }
        if(a.kind==='series'){
          const q=a.quantity||chartKey,values=a.scope==='visible'&&typeof StudioAnalysis22!=='undefined'?StudioAnalysis22.visiblePoints(q):snap.series?.[q]||[];
          const slice=values.slice(start,start+limit);
          let min=Infinity,max=-Infinity;
          for(const pt of values){const y=Array.isArray(pt)?pt[1]:pt?.y;if(Number.isFinite(y)){if(y<min)min=y;if(y>max)max=y;}}
          const out={quantity:q,unit:quantities[q]?.[1],totalCount:values.length,returned:slice.length,truncated:values.length>slice.length,
            stats:values.length?{min,max,last:values.at(-1)}:null,sourceFile:source?.ener||source?.log||source?.file||null,points:slice};
          return exported(a,out,{quantity:q,unit:out.unit,points:values});
        }
        if(a.kind==='parameters'){
          const out=await assistantParameters();
          return exported(a,out,out);
        }
        if(a.kind==='structure'){
          const v=viewer(),s=v?.getScene();if(!s)throw Error('没有活动结构。');
          const frame=v.getRenderFrame(),atoms=frame.xyz.split('\n').slice(2);
          const slice=atoms.slice(start,start+limit);
          const model=page==='modeling'?window.StudioModeling?.summary?.():null;
          const out={origin:model?'model':'trajectory',modelVersion:model?.version,segment:model?undefined:((typeof activeStructure!=='undefined'&&activeStructure?.segment)||0)+1,
            step:model?undefined:trajectory?.steps?.[currentFrame],frame:model?null:currentFrame+1,atomCount:s.symbols.length,returned:slice.length,truncated:atoms.length>slice.length,
            sourceFile:model?null:trajectory?.file||null,xyzLines:slice,cell:s.vectors,periodic:s.periodic,selection:s.indices.map(i=>i+1)};
          return exported(a,out,frame.xyz);
        }
        const out=shareableContext(turnContext()[a.kind]);
        return exported(a,out,out);
      }
      case 'studio_project':return {title:project.title,files:project.files.map(({file,name,kind})=>({file,name,kind}))};
      case 'studio_import':{
        if(!a.paths.every(p=>typeof p==='string'&&p.length))throw Error('文件路径为空。');
        const remote=a.target==='remote';
        if(remote&&!StudioRemote.active())throw Error('请先连接服务器。');
        if(a.paths.some(p=>remote?!p.startsWith('/'):!/^(?:[a-z]:[\\/]|\\\\|\/)/i.test(p)))throw Error('请选择绝对路径。');
        const kind=a.kind||'all';
        const entries=remote?await StudioRemote.mirror(a.paths.map(path=>({path})),kind):await api.files(kind,a.paths);
        if(!entries.length)throw Error('未找到可导入文件。');
        if(!a.replace&&entries.some(r=>r.kind==='project'&&(project.files.length||draft.dirty)||r.kind==='input'&&draft.dirty))throw Error('请先保存草稿或明确指定 replace。');
        await importRecords(entries,kind,a.paths,true);return inspect();
      }
      case 'studio_identify_folder':{
        const remote=a.target?a.target==='remote':!!StudioRemote.active();
        if(remote&&!StudioRemote.active())throw Error('请先连接服务器。');
        const data=remote?await StudioRemote.scan(a.directory):await api.identifyFolder(a.directory);
        if(!data)return {jobs:[]};
        const jobs=data.jobs.map(j=>({candidateId:JSON.stringify([j.remoteId||null,j.remoteDir||j.dir,j.input||null,j.log||null,j.trajectory||null]),title:j.title,dir:j.remoteDir||j.dir,input:j.input,log:j.log,trajectory:j.trajectory}));
        const empty=!draft.dirty&&!source?.file&&!project.files.length;
        if(a.candidateId||jobs.length===1&&empty){
          const idx=a.candidateId?jobs.findIndex(j=>j.candidateId===a.candidateId):0;
          if(idx<0)throw Error('指定算例已变化，请刷新目录。');
          if(!empty&&!a.replace)throw Error('请先保存当前工作空间或指定 replace。');
          await loadFolderJob(data.jobs[idx]);return {loaded:true,candidateId:jobs[idx].candidateId,...inspect()};
        }
        return {loaded:false,jobs,warnings:data.warnings};
      }
      case 'studio_available':return executeStudioCommand({op:'available'});
      case 'studio_plot':return executeStudioCommand({op:'plot',...a});
      case 'studio_extreme':
        if(a.scope==='all'||a.scope==='range')return StudioAnalysis22.extreme(a,signal);
        return StudioTimeline.extreme(a.metric,a.maximum,signal);
      case 'studio_group':return executeStudioCommand({...a,op:a.operation});
      case 'studio_rdf':return executeStudioCommand({op:'run',mode:'rdf',...a});
      case 'studio_jobs':return api.history();
      case 'studio_preflight':return run(a,false,workflowContext,signal);
      case 'studio_launch':return run(a,true,workflowContext,signal);
      case 'studio_stop_job':return {requested:true,result:await api.stop(a.file)};
      case 'studio_remote':return remoteOperation(a);
      case 'studio_science_result':return a.operation==='setup'?StudioScience21.setup(a.mode,a.options||{}):a.operation==='csv'?StudioScience21.csv():StudioScience21.current();
      case 'studio_science':go('science');return StudioScience21.load(a);
      case 'studio_view':go(a.view);return {view:page,message:'已打开'+studioViewNames[page]};
      case 'studio_viewer':{
        const v=viewer();if(!v)throw Error('此视图没有结构。');
        if(a.method==='state')return {camera:v.getCamera(),scene:v.getScene()};
        if(a.method==='image')return {png:await v.toDataURL()};
        const params=a.params||[];
        if(typeof v[a.method]!=='function')throw Error('不支持的视图操作。');
        await v[a.method](...params);return {camera:v.getCamera(),scene:v.getScene()};
      }
      default:return performStudioAction({name,args:a});
    }
  }
  function dispatch(name,args,origin,{workflowContext,signal}={}){
    const work=queued.then(()=>{
      signal?.throwIfAborted();
      if(workflowContext)StudioTasks.assertActive(workflowContext);
      return invoke(name,args,origin,workflowContext,signal);
    });
    queued=work.catch(()=>{});return work;
  }
  return {dispatch,inspect,input};
})();
