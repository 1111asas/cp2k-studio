'use strict';
// Compact dialogs use the same operations and permissions as Studio's tool catalog.
window.StudioRecovery=(()=>{
  const local=()=>StudioRemote.active()?.id;
  const frame=a=>StudioModeling.frameDraft({runType:'GEO_OPT',...a});
  const closed=()=>$('dialog').close();
  let undoState;
  const hasUndo=()=>!!undoState&&draft===undoState.after&&readDraft().text===undoState.text;
  function undo(){
    if(!hasUndo())throw Error('草稿已更改。');
    draft=undoState.before;undoState=null;group='任务';paintEditor();draftSignal();
  }
  function review(body,items,text,original){
    const valid=()=>{if(draft!==original||prepared(true).text!==text)throw Error('草稿已更新，请重新检查。');};
    for(const item of items){
      const row=document.createElement('div');row.className='review22 run-warning';row.textContent=item.message;
      const locate=document.createElement('button');locate.className='link';locate.textContent='第 '+item.line+' 行';
      locate.onclick=wrap(()=>{
        valid();closed();go('input');group=rawGroup;paintEditor();
        const raw=$('raw'),lines=raw.value.split('\n'),line=Math.max(0,item.line-1);
        const start=lines.slice(0,line).reduce((n,s)=>n+s.length+1,0);
        raw.focus();raw.setSelectionRange(start,start+(lines[line]?.length||0));raw.scrollTop=Math.max(0,(line-4)*(parseFloat(getComputedStyle(raw).lineHeight)||19));
      });
      row.append(locate);
      if(item.patch){
        const cfg={...original.config,...item.patch},proposal=CPInputs.render(cfg,original.base);
        if(!proposal.errors.length&&proposal.text!==text){
          const changes=document.createElement('details'),left=text.split(/\r?\n/),right=proposal.text.split(/\r?\n/);
          let first=0,end=0;
          while(first<left.length&&left[first]===right[first])first++;
          while(end<Math.min(left.length,right.length)-first&&left.at(-1-end)===right.at(-1-end))end++;
          changes.innerHTML='<summary>修改预览</summary><pre>'+esc(['− '+left.slice(first,left.length-end).join('\n− '),'+ '+right.slice(first,right.length-end).join('\n+ ')].join('\n'))+'</pre><button class="btn">采用这项修改</button>';
          changes.querySelector('button').onclick=wrap(()=>{
            valid();closed();draft={...original,config:cfg,dirty:true,rawChanged:false};
            undoState={before:original,after:draft,text:readDraft().text};group='任务';go('input');draftSignal();
            toast('已更新草稿，可撤销。运行前请重新检查。');
          });
          row.append(changes);
        }
      }
      body.append(row);
    }
  }
  async function packageProject({operation,directory,include}){
    const owner=project;
    if(operation==='relink'){
      const records=await api.portableProject({operation,directory,files:owner.files.filter(r=>r.missing&&!r.remotePath)});
      if(project!==owner)throw Error('工程已切换。');
      for(const item of records){
        const r=owner.files.find(x=>x.file===item.old&&x.missing);
        if(r)Object.assign(r,{file:item.file,name:item.name,dir:item.dir,missing:false});
      }
      paintLibrary();return {updated:records.length,missing:owner.files.filter(r=>r.missing).length};
    }
    return api.portableProject({operation,directory,include,files:owner.files,title:owner.title,draft:prepared(false).text,guided:draft.guided,
      models:StudioModeling.archive(),workflow:await StudioTasks.exportDefinition()});
  }
  function packDialog(){
    const files=project.files.slice(),owner=project;
    modal('打包工程','<div class="flow22-dialog"><div class="flow22-lead">输入草稿、模型历史与工作流</div><p class="note">勾选的数据复制到新文件夹。未勾选的本机文件保留相对引用。换机后打开文件夹内的工程文件。</p>'+
      '<div class="flow22-list">'+files.map((r,i)=>'<label class="flow22-row"><input type="checkbox" data-pack="'+i+'" '+(r.missing?'disabled':r.remotePath?'checked disabled':'checked')+'><span>'+esc(r.name)+'<small>'+esc(r.missing?'需要重新定位':r.remotePath||r.file)+'</small></span></label>').join('')+'</div>'+
      '<p id="pack-status" class="note" role="status">不包含服务器设置、助手配置或会话授权。</p></div>',
      [['取消'],...(files.some(x=>x.missing)?[['批量重新定位',async()=>{
        const directory=await api.pick('folder');if(!directory)return false;
        if(project!==owner)throw Error('工程已切换。');
        const r=await packageProject({operation:'relink',directory});toast('已恢复 '+r.updated+' 个引用，剩余 '+r.missing+' 个。');packDialog();return false;
      }]]:[]),['选择目标文件夹',async()=>{
        const include=all('[data-pack]:checked').map(b=>files[+b.dataset.pack].file);
        const directory=await api.pick('folder');if(!directory)return false;
        if(project!==owner)throw Error('工程已切换。');
        const status=$('pack-status');status.textContent='正在复制选中的数据，可关闭此窗口继续工作。';
        const r=await packageProject({operation:'pack',directory,include});toast('已打包 '+r.copied+' 个数据文件 · '+r.file,6500);
      },true]]);
  }
  async function invoke(a){
    const options=a.options||{},remoteId=local();
    switch(a.operation){
      case 'pending':case 'reconcile':return api.recoverJob({remoteId,requestId:a.operation==='reconcile'?a.requestId:undefined});
      case 'frame':return frame(options);
      case 'attach':{
        const records=await api.history(),job=records.find(r=>r.file===a.file);
        if(!job||remoteId!==local())throw Error('原任务不在当前计算位置。');
        if(job.remoteId)await StudioRemote.follow(job);else await observe(await api.recent(job.file,'log'),job);
        return {file:job.file,jobId:job.remoteJobId,requestId:job.requestId,attached:source?.file===job.file};
      }
      case 'scan':case 'draft':{
        const result=await api.nativeRestart({...options,operation:a.operation,directory:a.directory,remoteId});
        if(remoteId!==local())throw Error('已切换计算位置。');
        if(a.operation==='draft'&&options.apply){
          if(draft.dirty)throw Error('请先保存草稿。');
          acceptStructureDraft(result);result.applied=true;
        }
        return result;
      }
      default:throw Error('无法识别的恢复操作。');
    }
  }
  async function checkpoints(){
    const selected=local(),directory=selected?(await StudioRemote.browse({mode:'dir'}))?.path:await api.pick('folder');
    if(!directory||selected!==local())return;
    toast('正在核对检查点与引用文件…');
    const scan=await invoke({operation:'scan',directory});
    if(selected!==local())return;
    const {jobs,scanId}=scan;
    if(!jobs.length)return modal('原生检查点','<div class="flow22-dialog"><code>'+esc(directory)+'</code><p>未找到可读取的 .restart 文件。</p><p class="note">'+esc(scan.warnings.join(' '))+'</p></div>',[['返回',center],['重新选择',()=>{closed();return checkpoints();},true]]);
    modal('从检查点续算','<div class="flow22-dialog"><code>'+esc(directory)+'</code><label class="field"><span>核重启文件</span><select id="native-pick">'+jobs.map((j,i)=>'<option value="'+i+'">'+esc(j.name+' · '+j.runType+' · '+(j.runType==='MD'?'第 '+j.step+' 步':'优化')+' · '+(j.ready?'可建草稿':'缺少依赖'))+'</option>').join('')+'</select></label>'+
      '<div class="note" id="native-info"></div><label class="field"><span>追加 MD 步数或最大优化步数</span><input min="1" step="1" required type="number" id="native-steps"></label><div class="note">保留原文件，确认运行时使用独立空目录。请核对波函数与核步的对应关系。</div></div>',
      [['取消'],['建立独立草稿',async()=>{
        const options={scanId,index:+pick.value,steps:steps.valueAsNumber};
        pick.disabled=steps.disabled=true;
        let next;
        try{next=await invoke({operation:'draft',options});}
        finally{pick.disabled=steps.disabled=false;}
        if(!pick.isConnected||!$('dialog').open)return false;
        return acceptStructureDraft(next,pick.closest('.flow22-dialog'));
      },true]]);
    const pick=$('native-pick'),steps=$('native-steps'),submit=$('dialog-actions').querySelector('.primary');
    pick.onchange=()=>{const j=jobs[+pick.value];$('native-info').textContent=[...j.deps,...j.notes,...j.missing.map(n=>'缺少或需核对 · '+n)].join('　')||'已找到核重启输入。';submit.disabled=!j.ready;};
    pick.onchange();
  }
  function center(){
    const choices=[['monitor','radar','接回运行中作业'],['flow','workflow','继续工作流'],['native','rotate-cw','原生检查点'],['frame','scan','从当前帧新建']];
    choices.push(['restart','file-code-2','打开 RESTART 输入']);
    modal('恢复中心','<div class="flow22-dialog"><div class="flow22-options">'+choices.map(([id,g,label])=>'<button class="btn" data-recover="'+id+'">'+icon(g)+label+'</button>').join('')+'</div>'+
      '<div class="note">接回监控沿用原任务。从当前帧新建只使用结构，延续动力学请选检查点。</div><div class="flow22-info" id="pending-jobs" role="status">正在查找待核实的提交…</div></div>',[['关闭']]);
    for(const b of all('[data-recover]'))b.onclick=wrap(async()=>{
      const op=b.dataset.recover;closed();
      if(op==='monitor')return detectComputations();
      if(op==='flow')return go('workflow');
      if(op==='native')return checkpoints();
      if(op==='restart'){const f=local()?await StudioRemote.file('input'):await api.open('input');if(f)offerInput(f);return;}
      return frame({apply:true});
    });
    const pending=$('pending-jobs');
    invoke({operation:'pending'}).then(list=>{
      if(!pending.isConnected)return;
      pending.innerHTML=list.length?list.map((j,i)=>'<div class="flow22-row"><span>'+esc(j.project)+' · 待核实<small>'+esc(j.dir)+'</small></span><button class="link" data-pending="'+i+'">核对回执</button></div>').join(''):'<span class="note">当前计算位置没有待核实的提交。</span>';
      for(const b of pending.querySelectorAll('button'))b.onclick=wrap(async()=>{
        const j=await invoke({operation:'reconcile',requestId:list[+b.dataset.pending].requestId});
        closed();await invoke({operation:'attach',file:j.file});
      });
    }).catch(e=>pending.textContent=displayError(e));
  }
  function mount(){
    if(api.browserPreview){show($('package-project'),false);show($('recovery-center'),false);return;}
    on('package-project',packDialog);on('recovery-center',center);
  }
  return {mount,invoke,review,packageProject,undo,hasUndo};
})();
window.StudioHosted=(()=>{
  const previews=new Map();
  async function invoke(a,signal){
    if(!['preview','submit'].includes(a.operation))throw Error('请选择检查预览或提交。');
    const id=StudioRemote.active()?.id;
    if(!id||StudioRemote.scheduler()!=='Slurm')throw Error('请先连接使用 Slurm 的服务器。');
    if(taskDocument())throw Error('请先切换到独立计算草稿。');
    const input=StudioAPI.input(),original=draft,ctx=StudioRemote.revision(),result=prepared(true);
    if(input.config.runType!=='GEO_OPT')throw Error('请在计算设置选择 GEO_OPT，确认优化参数后再托管。');
    const payload={project:input.config.project,dir:a.dir,mpi:a.mpi||settings.mpi,omp:a.omp||settings.omp,
      env:result.env,text:result.text,guided:true,runType:'GEO_OPT',remoteId:id,sourceDir:draft.dir,
      remoteSource:StudioRemote.validFile(draft)||undefined,hosted:{next:a.next,steps:a.steps},requestId:a.requestId};
    const signature=JSON.stringify([id,ctx,input.revision,payload.dir,payload.mpi,payload.omp,payload.hosted,payload.env,payload.sourceDir,payload.remoteSource]);
    if(a.operation==='submit'&&previews.get(a.revision)!==signature)throw Error('请先预览当前输入、服务器、目录与资源，再使用预览返回的 revision 提交。');
    const report=await api.preflight(payload);
    signal?.throwIfAborted();
    if(original!==draft||ctx!==StudioRemote.revision()||input.revision!==StudioAPI.input().revision)throw Error('输入或服务器已变化，请重新预览。');
    if(report.errors.length)return {...report,submitted:false};
    if(a.operation==='preview'){
      const revision=crypto.randomUUID();
      if(previews.size>=12)previews.delete(previews.keys().next().value);
      previews.set(revision,signature);
      return {...report,submitted:false,revision};
    }
    if(!previews.delete(a.revision))throw Error('这次预览已经提交，请核对任务回执。');
    const job=await api.launch({...payload,modelSnapshot:StudioModeling.launchSnapshot(payload.text)});
    StudioModeling.bindJob(job,payload.text);
    if(ctx===StudioRemote.revision()&&original===draft)go('jobs');
    return {submitted:true,requestId:job.requestId,file:job.file,jobId:job.remoteJobId,dir:job.remoteDir,next:job.hosted?.output};
  }
  function open(){
    const c=StudioAPI.input().config;
    if(!StudioRemote.active()||StudioRemote.scheduler()!=='Slurm'||c.runType!=='GEO_OPT'){
      return modal('服务器托管','<div class="flow22-dialog"><div class="flow22-lead">几何优化 → 单点或分子动力学</div><p class="note">先连接 Slurm 服务器，并将计算类型设为 GEO_OPT。两个阶段共用一次资源申请，工作台关闭后仍会继续。</p></div>',[['关闭'],['计算设置',()=>{go('input');},true]]);
    }
    modal('服务器托管','<div class="flow22-dialog" id="hosted-form"><div class="flow22-lead">几何优化收敛后，读取最终坐标</div>'+
      '<label class="field"><span>下一阶段</span><select id="hosted-next"><option value="ENERGY">单点能</option><option value="ENERGY_FORCE">能量与力</option><option value="MD">分子动力学</option></select></label>'+
      '<div class="flow22-grid">'+[['mpi','MPI',settings.mpi],['omp','OMP',settings.omp],['steps','MD 步数',c.steps]].map(([k,label,n])=>'<label class="field"><span>'+label+'</span><input id="hosted-'+k+'" type="number" value="'+esc(n)+'" min="1" step="1"></label>').join('')+'</div>'+
      '<label class="field"><span>服务器空目录</span><input id="hosted-dir" value="'+esc(StudioRemote.launchDir(c.project))+'"></label>'+
      '<p class="note">共用一个 Slurm 作业。保留初始输入的原子顺序、晶胞和约束，下一阶段使用独立目录。优化未收敛或重启文件缺失时结束。</p><div class="flow22-info" id="hosted-status" role="status"></div></div>',
      [['取消'],['检查并预览',async()=>{
        const initial=read(),target=$('hosted-status');target.textContent='正在检查…';
        const r=await invoke({...initial,operation:'preview'});
        if(!target.isConnected||JSON.stringify(read())!==JSON.stringify(initial))return false;
        target.textContent=[...r.errors,...r.warnings,...(r.issues||[]).map(x=>x.message),...r.details].join('　');
        checked=r.errors.length?null:{...initial,revision:r.revision};submit.disabled=!checked;return false;
      }],['提交两阶段',async()=>{
        if(!checked)throw Error('请先检查。');
        const r=await invoke({...checked,operation:'submit'});
        if(!r.submitted)throw Error(r.errors.join(' '));
        toast('已提交 Slurm #'+r.jobId);
      },true]]);
    let checked=null;
    const submit=$('dialog-actions').querySelector('.primary'),read=()=>({next:$('hosted-next').value,dir:$('hosted-dir').value,
      mpi:$('hosted-mpi').valueAsNumber,omp:$('hosted-omp').valueAsNumber,...($('hosted-next').value==='MD'?{steps:$('hosted-steps').valueAsNumber}:{})});
    const invalidate=()=>{checked=null;submit.disabled=true;$('hosted-steps').disabled=$('hosted-next').value!=='MD';$('hosted-status').textContent='两阶段顺序执行 · '+(read().mpi*read().omp)+' 线程';};
    $('hosted-form').oninput=invalidate;invalidate();
  }
  function mount(el){
    if(!el||api.browserPreview)return;
    const b=document.createElement('button');b.className='btn';b.innerHTML=icon('server')+'服务器托管';b.onclick=wrap(open);el.replaceChildren(b);
  }
  return {invoke,mount};
})();
