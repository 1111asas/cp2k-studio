'use strict';
function newCalculation(){
  if(api.browserPreview)return offerInput(null);
  const choices=[
    ['folder','folder-search','从文件夹选结构','自动查找 DATA、XYZ、CIF、POSCAR 等结构文件'],
    ['file','box','从结构文件开始','选择单个文件，核对元素、晶胞和周期方向'],
    ...(trajectory?[['current','scan','从当前帧开始',trajectory.name+'　·　第 '+(currentFrame+1)+' 帧']]:[]),
    ['input','file-code-2','使用已有输入','打开 CP2K 输入或 RESTART 文件'],
    ['template','file-plus-2','官方示例 · H₂O','单个水分子 · NVE · 5 步'],
    ['benchmark','library','官方基准 · H₂O-32','32 个水分子 · NVE · 10 步']
  ];
  modal('新建计算',`<div class="open-choices" id="new-sources">${choices.map(([key,glyph,label,detail])=>
    `<button data-create="${key}">${icon(glyph)}<span><b>${esc(label)}</b><small>${esc(detail)}</small></span>${icon('chevron-right')}</button>`).join('')}</div>
    <p class="note">查看已有结果请用“打开 → 识别计算目录”。接入运行中的任务请用“检测计算”。</p>`,
    [...(!isPanel&&(source?.file||project.files.length||draft.dirty)?[['新建独立窗口',()=>api.newWorkspace()]]:[]),['取消']]);
  for(const el of all('[data-create]'))el.onclick=wrap(async()=>{
    $('dialog').close();
    const k=el.dataset.create;
    if(k==='template')return offerInput(null);
    if(k==='benchmark')return offerInput(await api.benchmarkInput());
    if(k==='input'){const f=StudioRemote.active()?await StudioRemote.file('input'):await api.open('input');if(f)offerInput(f);return;}
    return openStructureSetup(k);
  });
}
async function confirmStructureDraft(form,title,message,replace){
  const dialog=$('draft-confirm');
  $('draft-confirm-title').textContent=title;
  $('draft-confirm-body').textContent=message;
  dialog.returnValue='cancel';
  await new Promise(resolve=>{
    dialog.addEventListener('close',resolve,{once:true});
    dialog.showModal();
  });
  if(!form.isConnected||!$('dialog').open)return false;
  if(dialog.returnValue!=='replace'){
    form.querySelector('input:not(:disabled),select:not(:disabled)').focus({preventScroll:true});
    return false;
  }
  replace();
}
function acceptStructureDraft({text,name,dir,warnings=[],resumeRemoteId},form){
  const apply=()=>{
    group='任务';
    const next=CPInputs.parse(text),known=new Set(CPInputs.render(next,text).warnings);
    draft={base:text,config:next,name,dir,resumeRemoteId,dirty:true,guided:true,newStandalone:true,
      setupWarnings:warnings.filter(msg=>!known.has(msg))};
    go('input');
    toast('已建立计算草稿。请核对电子结构、计算类型与并行设置。',4700);
  };
  if(!draft.dirty)return apply();
  const title='替换未保存的输入草稿？',message='已有结果和后台任务会保留。当前编辑器内未保存的改动将被替换。';
  const original=draft,task=taskDocument();
  const snapshot=()=>JSON.stringify([draft,draft.rawChanged&&$('raw').value]);
  const before=snapshot();
  const replace=()=>{
    if(draft!==original||taskDocument()!==task||snapshot()!==before)throw Error('草稿或任务输入已更改，请重新核对后再替换。');
    apply();
  };
  if(form)return confirmStructureDraft(form,title,message,replace);
  modal(title,message,[['取消'],['替换草稿',replace,true]]);
}
function hardwareLine(r){
  if(!r)return '';
  const numbers=[r.physical? r.physical+' 个物理核':'',r.logical?r.logical+' 个逻辑处理器':'',r.sockets?r.sockets+' 个插槽':'',
    r.availableGiB!=null?'内存可用 '+val(r.availableGiB,1)+(r.totalGiB?' / '+val(r.totalGiB,1):'')+' GiB':'',r.busy!=null?'CPU 占用 '+r.busy+'%':''];
  return numbers.filter(Boolean).join('　·　');
}
async function inspectEngineResources(){
  if(!api.resourcesInfo)return toast('请使用桌面版检测本机资源。');
  const panel=$('engine-hardware'),button=$('measure-resources'),form=formSettings;
  panel.textContent='正在读取计算环境中的 CPU 和内存…';button.disabled=true;
  try{
    const r=await api.resourcesInfo(form,readDraft().text);
    if(!panel.isConnected||form!==formSettings)return;
    panel.innerHTML=`<div class="run-hardware"><b>${esc(hardwareLine(r))}</b>
      <div class="row"><span>建议　${r.mpi} MPI × ${r.omp} OMP</span><button id="set-recommendation" class="btn">采用建议</button></div>
      ${[r.reason,...(r.warnings||[])].filter(Boolean).map(w=>`<div>${esc(w)}</div>`).join('')}</div>`;
    on('set-recommendation',()=>{
      for(const k of ['mpi','omp']){form[k]=r[k];$('setting-'+k).value=r[k];}
      toast('已填入并行设置，点击“保存设置”设为默认值。');
    });
  }catch(e){panel.textContent=displayError(e);}finally{button.disabled=false;}
}
function proposeRun(){
  if(!api.preflight)return toast('运行计算需要桌面版。');
  const result=prepared(true),original=draft,c=draft.config;
  const base=draft.guided&&draft.dir?draft.dir:settings.documents;
  const stem=(c.project||'job').replace(/[^\w.-]/g,'_').slice(0,64);
  const remote=StudioRemote.active(),origin=StudioRemote.validFile(original);
  if(original.resumeRemoteId&&original.resumeRemoteId!==remote?.id)throw Error('请切回原检查点所在服务器。');
  const dir=remote?StudioRemote.launchDir(stem):base.replace(/[\\/]+$/,'')+'\\CP2K-Studio\\'+stem+'-'+Date.now();
  const engine=remote?'SSH · '+StudioRemote.name()+' · '+StudioRemote.scheduler():settings.engine==='bundle'?'内置 CP2K · SSMP · WSL':settings.engine==='windows'?'Windows':'自定义 WSL';
  const brief=[engine,c.runType,
    c.runType==='MD'?c.steps+' 步 × '+c.timestep+' fs':'',c.stepStart?'从第 '+c.stepStart+' 步之后开始':''].filter(Boolean).join('　·　');
  const bundled=!remote&&settings.engine==='bundle';
  const field=(key,label)=>`<label class="field"><span>${label}</span><input type="number" step="1" min="1" max="4096" required id="job-${key}" value="${esc(settings[key])}"></label>`;
  modal(remote?'准备远程运行':'准备运行',`<div id="launch-form">
    <div class="run-title"><b>${esc(c.project)}</b><span>${esc(brief)}</span></div>
    <label class="field"><span>${remote?'服务器工作目录':'工作目录'}</span><div class="row"><input required id="job-folder" value="${esc(dir)}"><button class="btn" id="job-browse">浏览</button>${!original.guided&&(remote?origin:original.dir)?'<button class="btn" id="job-source-dir">输入文件目录</button>':''}</div></label>
    <div class="note">${original.guided?'本次计算写入新的空目录，保留源文件。':'相对路径从工作目录解析。请核对已有目录中与项目同名的输出。'}</div>
    <div id="job-parallel">${field('mpi','MPI 进程') }<span>×</span>${field('omp','每进程 OMP 线程')}<span id="job-threads"></span><button id="job-recommend" class="btn" disabled>采用建议</button></div>
    <div id="job-hardware" class="note"></div>
    <div class="run-header"><b>运行前检查</b><button class="link" id="job-recheck">${icon('refresh-cw')}重新检查</button></div>
    <div id="job-report" role="status"></div>
    <div class="note">${source?.file&&['running','pending'].includes(snap.status)?'此窗口将切换到新任务，原计算继续运行。':''}${remote?'确认后上传输入并提交到服务器，关闭工作台后计算继续。':'确认后启动后台进程。本次并行设置不会更改全局默认值。'}</div>
  </div>`,[['取消'],['确认启动',start,true]]);
  const form=$('launch-form'),submit=$('dialog-actions').querySelector('.primary'),body=$('job-report');
  const mpi=$('job-mpi'),omp=$('job-omp'),folder=$('job-folder'),hardware=$('job-hardware'),recommend=$('job-recommend');
  const lockMpi=()=>{
    if(!bundled)return;
    mpi.value=1;mpi.max=1;mpi.disabled=true;
    mpi.title='内置 SSMP 使用单进程，可调整 OMP 线程数。多进程请在设置中选择支持 MPI 的 CP2K。';
  };
  lockMpi();
  const active=()=>form.isConnected&&$('dialog').open;
  let version=0,approved='',timer,latest,starting=false;
  const payload=()=>({...(remote?{remoteId:remote.id,sourceDir:original.dir,remoteSource:origin||undefined}:{}),dir:folder.value.trim(),project:c.project,runType:c.runType,text:result.text,env:result.env,
    startStep:c.runType==='MD'?c.stepStart:null,totalSteps:c.runType==='MD'?c.steps:null,
    guided:!!original.guided,mpi:mpi.valueAsNumber,omp:omp.valueAsNumber});
  const signature=()=>JSON.stringify([folder.value,mpi.value,omp.value]);
  function plan(delay=0){
    const seq=++version;clearTimeout(timer);approved='';submit.disabled=true;
    const valid=mpi.checkValidity()&&omp.checkValidity()&&folder.value.trim();
    $('job-threads').textContent=valid?'共 '+mpi.valueAsNumber*omp.valueAsNumber+' 线程':'';
    if(!valid){body.textContent='请填写工作目录和有效的并行进程数。';return;}
    body.textContent='检查计算环境、输入和引用文件…';
    timer=setTimeout(async()=>{
      if(!active()||seq!==version)return;
      const sig=signature();
      try{
        const report=await api.preflight(payload());
        if(!active()||seq!==version||sig!==signature())return;
        latest=report.resources;
        if(remote&&!latest)show(recommend,false);
        if(latest){
          hardware.textContent=hardwareLine(latest);
          recommend.disabled=!latest.mpi;
          recommend.textContent=latest.mpi?'采用建议 '+latest.mpi+' × '+latest.omp:'暂无建议';
        }
        const errors=report.errors||[],warnings=[...new Set([...(original.setupWarnings||[]),...result.warnings,...(report.warnings||[])])];
        const lines=(items,style)=>items.map(x=>`<div class="${style}">${esc(x)}</div>`).join('');
        const extra=[...(latest?.reason?[latest.reason]:[]),...(report.details||[]),...Object.entries(result.env).map(([k,v])=>k+'='+v)];
        body.innerHTML=`<div class="run-verdict ${errors.length?'bad':'good'}">${icon(errors.length?'circle-alert':'circle-check')}${errors.length?'有 '+errors.length+' 项需要处理':'启动条件检查通过'}${warnings.length||report.issues?.length?'　·　'+(warnings.length+(report.issues?.length||0))+' 条提示':''}</div>
          ${lines(errors,'run-error')}${lines(warnings,'run-warning')}
          ${extra.length?`<details><summary>检查明细与运行环境</summary>${lines(extra,'run-detail')}</details>`:''}`;
        if(report.issues?.length)StudioRecovery.review(body,report.issues,result.text,original);
         icons();if(!errors.length){approved=sig;submit.disabled=false;}
      }catch(e){if(active()&&seq===version){body.textContent=displayError(e);}}
    },delay);
  }
  async function start(){
    if(remote?.id!==StudioRemote.active()?.id)throw Error('计算位置已改变，请重新核对运行设置。');
    if(starting||!approved||approved!==signature()||original!==draft||prepared(true).text!==result.text)throw Error('参数有变化，请重新打开“准备运行”核对。');
    starting=true;
    const controls=all('button,input',$('dialog'));controls.forEach(el=>el.disabled=true);
    const prevent=e=>e.preventDefault();$('dialog').addEventListener('cancel',prevent);
    submit.textContent='正在启动…';
    try{
      const job=await api.launch({...payload(),modelSnapshot:window.StudioModeling?.launchSnapshot?.(result.text)});
       window.StudioModeling?.bindJob?.(job,result.text);
      original.dirty=false;
      if(original.guided&&!remote){
        const files=[{kind:'input',file:job.input,name:job.input.split(/[\\/]/).pop(),dir:job.dir},
          {kind:'log',file:job.file,name:job.name,dir:job.dir}];
        const previous=project;project={title:job.project,dir:job.dir,files};
         window.StudioModeling?.transfer(previous,project);window.CPWorkflow?.transfer(previous,project);
         recentTab=false;paintLibrary();
        original.newStandalone=false;
      }
      if(isPanel){api.broadcast({type:'job-started',job});}
      else if(remote)await StudioRemote.follow(job,job);
      else await observe(job,{startStep:job.startStep,totalSteps:job.totalSteps});
    }finally{
      starting=false;submit.textContent='确认启动';controls.forEach(el=>el.disabled=false);lockMpi();
      $('dialog').removeEventListener('cancel',prevent);
    }
  }
  on('job-browse',async()=>{const choice=remote?(await StudioRemote.browse({mode:'dir'}))?.path:await api.pick('folder');if(choice&&active()){folder.value=choice;plan();}});
  if($('job-source-dir'))on('job-source-dir',()=>{folder.value=remote?(origin.slice(0,origin.lastIndexOf('/'))||'/'):original.dir;plan();});
  on('job-recheck',()=>plan());
  on('job-recommend',()=>{if(latest){mpi.value=bundled?1:latest.mpi;omp.value=latest.omp;plan();}});
  form.oninput=()=>plan(400);
  $('dialog-body').scrollTop=0;plan();
}
function mountRunSetup(){
  if(api.browserPreview){for(const id of ['release-notes','resume-job'])if($(id))show($(id),false);return;}
  on('run',proposeRun);
  if($('resume-job'))on('resume-job',async()=>{const file=StudioRemote.active()?await StudioRemote.file('input'):await api.open('input');if(file)offerInput(file);});
  on('release-notes',async()=>{
    const text=await api.releaseNotes();
    const html=text.split(/\r?\n/).map(s=>s.startsWith('## ')?'<h3>'+esc(s.slice(3))+'</h3>':s.startsWith('- ')?'<p>'+esc(s.slice(2))+'</p>':'').join('');
    modal('更新日志','<div id="change-list">'+html+'</div>',[['关闭']]);$('dialog-body').scrollTop=0;
  });
}
