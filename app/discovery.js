'use strict';
let detecting=false,scanResult=null;

function scanCounts(jobs){
  const workers=jobs.filter(j=>j.shellMode).length;
  return {main:jobs.length-workers,workers};
}
function scanLabel(job){
  if(!job.shellMode)return job.title;
  const name=(job.dir||'').split(/[\\/]/).filter(Boolean).at(-1);
  return name&&name!==job.title?job.title+' · '+name:job.title;
}
function paintDetected(){
  paintStatus();
  const list=$('detected-list'),warn=$('scan-warning'),status=$('scan-state');
  const {jobs,warnings}=scanResult;
  const {main,workers}=scanCounts(jobs);
  status.textContent=(workers?'主计算 '+main+' 项 · 辅助计算 '+workers+' 项':jobs.length+' 项')+'  ·  '+scanResult.time;
  warn.textContent=warnings.join('  ');show(warn,!!warnings.length);
  if(!jobs.length&&StudioRemote.active()&&!warnings.length){
    list.innerHTML='<p class="task-note">当前账户没有可见的排队或运行中作业。</p>';return;
  }
  if(!jobs.length){
    list.innerHTML='<p class="task-note">'+(warnings.length?'在可读取的进程中未找到计算。':'未发现正在运行的 CP2K 计算。')+'</p>';
    return;
  }
  const expanded=new Set([...list.querySelectorAll('details[open]')].map(el=>el.dataset.group));
  const buckets=new Map(),primary=[];
  jobs.forEach((job,i)=>{
    const current=job.logs.some(l=>l.file===source?.file)&&!source?.disconnected&&source?.detected?.pidKey===detectedPids(job);
    const label=job.managed?'Studio 启动':'外部计算';
    const info=job.isSlurm?[job.location,job.queueState,job.cpus&&job.cpus+' CPU',job.logs.length?label:'待关联目录'].filter(Boolean):[job.logs[0]?.runType,job.shellMode?'CP2K Shell':job.exe,job.location,job.pids.length+' 进程',label].filter(Boolean);
    const choices=job.logs.map((l,k)=>`<div class="scan-log">
      <span>${esc(l.reason)}</span><code title="${esc(l.remotePath||l.file)}">${esc(l.remotePath||l.file)}</code>
      <button class="link" data-log="${k}">${current&&l.file===source.file?'查看监控':'接入监控'}${icon('arrow-up-right')}</button></div>`).join('');
    const html=`<article class="scan-row" data-scan="${i}">
      <div class="row scan-title">${icon('cpu')}<h3 title="${esc(job.dir||job.title)}">${i+1}. ${esc(scanLabel(job))}</h3>
        ${current?'<span class="scan-live">监控中</span>':''}
        <span class="push"></span>${job.canLink?'<button class="link" data-link-folder>关联目录</button>':''}<button class="link" data-manual>手动选日志</button></div>
      <div class="scan-info" title="${job.isSlurm?'JobID':'PID'} ${esc(job.pids.join(', '))}">${info.map(esc).join('<i>·</i>')}</div>
      ${choices||`<div class="scan-missing">未定位到可读日志${job.output?' · '+esc(job.output):''}。可在输出写入后重新检测，或手动选择文件。</div>`}
      ${job.dir&&!job.logs.length?'<code>'+esc(job.dir)+'</code>':''}
    </article>`;
    if(!job.shellMode){primary.push(html);return;}
    const parts=(job.dir||'').split(/[\\/]/).filter(Boolean);
    const parent=parts.slice(0,-1).join('/');
    const key=JSON.stringify([job.location,parent]);
    if(!buckets.has(key))buckets.set(key,{rows:[],folder:parts.at(-2)||job.location,path:parent});
    const group=buckets.get(key);group.rows.push(html);if(current)group.live=true;
  });
  const secondary=[...buckets].map(([key,g])=>`<details class="scan-workers" data-group="${esc(key)}" ${g.live||expanded.has(key)?'open':''}>
    <summary title="${esc(g.path)}">辅助计算 · ${esc(g.folder)}<span>${g.rows.length} 项　CP2K Shell</span></summary>${g.rows.join('')}</details>`).join('');
  list.innerHTML=primary.join('')+secondary;
  icons();
}

function detectedPids(job){return [...job.pids].sort((a,b)=>a-b).join(',');}
function displayDetectedModel(model,detected,live){
  try{
    const result=CPData.read(model.text,{format:'xyz'});
    Object.assign(result,model.display);
    const rec=detected.files.find(r=>r.file===model.file);
    activeStructure={result,file:{...model,name:model.origin+' · '+model.name},rec,segment:0};
    renderStructure();
    detected.origin=model.origin;
    // Only a complete position frame can replace these automatic coordinates.
    trajectory.awaitingPositions=!!live;
    $('trajectory-info').textContent=['ENERGY','ENERGY_FORCE'].includes(detected.runType)?
      model.origin+' · 单点计算，显示固定几何':model.origin+(live?' · 等待完整位置帧':'');
    return true;
  }catch(e){toast('结构读取失败 · '+displayError(e));return false;}
}
async function connectDetected(job,choice){
  let file;
  const initial=watchId,pidKey=detectedPids(job),previousPage=page,locationRev=StudioRemote.revision();
  const rescan=choice&&source?.file===choice.file&&!source.disconnected&&source.detected?.pidKey===pidKey;
  if(choice){
    file=await api.attachLog(choice.file,job.scanKey);
  }else{
    file=StudioRemote.active()?await StudioRemote.file('log'):await api.open('log');
    if(!file)return;
  }
  if(initial!==watchId||previousPage!==page||locationRev!==StudioRemote.revision())return;
  const {model,related,inputSnapshot,...opened}=file;
  if(rescan){
    // Keep the existing parser, selected frame, camera and any manual link.
    const active=source.detected;
    if(['project','runType','input','trajectory','energy'].some(k=>active[k]&&related[k]&&active[k]!==related[k])){
      toast('重新检测到不同的计算或输出文件。已保留当前监控，请核对后再断开并接入。',5500);return;
    }
    rememberTaskInput(active,inputSnapshot);
    for(const rec of related.files)noteDetectedFile(rec);
    active.project??=related.project;active.runType??=related.runType;active.note=related.note;
    if(opened.live&&(!active.trajectory||active.trajectory===related.trajectory))source.live=opened.live;
    if(!trajectory&&model)displayDetectedModel(model,active,source.live);
    else if(trajectory&&source.live&&['输入结构','日志起始结构'].includes(active.origin))trajectory.awaitingPositions=true;
    refresh();publishContext(true);
    if(page!=='overview')go('overview');
    if(!trajectory&&active.note)toast(active.note,5500);
    return;
  }
  const detected={location:job.location,count:job.pids.length,pidKey,...related};
  if(page==='input')rememberRaw();
  rememberTaskInput(detected,inputSnapshot);
  const opts={};
  if(related?.startStep!=null)opts.startStep=related.startStep;
  if(related?.totalSteps>0)opts.totalSteps=related.totalSteps;
  sheet=null;paintTable();
  const keep=!!model&&displayDetectedModel(model,detected,opened.live);
  await observe({...opened,project:choice?.project||job.title,detected},opts,keep);
  if(source?.detected===detected&&!trajectory&&detected.note)toast(detected.note,5500);
  if(scanResult)paintDetected();
}
function showDetectedFiles(){
  const d=source?.detected;
  if(!d?.files?.length)return;
  const roles={log:'主日志',input:'计算输入',trajectory:'位置轨迹',structure:'初始结构',energy:'能量记录'};
  const rows=d.files.map((rec,i)=>'<button data-related="'+i+'">'+
    icon(({input:'file-code-2',log:'file-text',trajectory:'box',structure:'box',energy:'chart-no-axes-combined'})[rec.role])+
    '<span><b>'+esc(roles[rec.role]+' · '+rec.name)+'</b><small title="'+esc(rec.remotePath||rec.file)+'">'+esc(rec.remotePath||rec.file)+'</small></span>'+icon('arrow-up-right')+'</button>').join('');
  const single=['ENERGY','ENERGY_FORCE'].includes(d.runType);
  const note=!trajectory&&d.note?d.note:single?'单点计算使用固定结构，没有 MD 时间轨迹。':d.trajectory?'位置轨迹只显示已写完的帧。':'未发现可确认的位置轨迹。可手动关联结构文件。';
  modal('关联文件','<div class="open-choices">'+rows+'</div><p class="note">'+esc(note)+' 仅查看关联文件，后台计算继续运行。</p>',
    [['关闭'],['加入工程',()=>{addRecords(d.files);toast('关联文件已加入工程。');},true]]);
  for(const button of all('[data-related]'))button.onclick=wrap(async()=>{
    const rec=d.files[+button.dataset.related];$('dialog').close();
    if(d!==source?.detected)return;
    if(rec.role==='log')return go('output');
    if(rec.role==='input'&&taskBinding()){toggleTaskInput(true);return go('input');}
    if(rec.role==='input')return offerInput(await api.openPath(rec));
    if(rec.role==='energy')return openRecord({...rec,kind:'table'});
    if(rec.file===trajectory?.file)return go('structure');
    await openRecord(rec);
  });
}
function noteDetectedFile(rec){
  const d=source?.detected;
  if(!d?.files)return;
  const matched=d.files.find(f=>f.file===rec.file);
  if(matched)Object.assign(matched,rec);else d.files.push(rec);
  d[rec.role]=rec.file;
}
function refreshDetectedFiles(){
  const list=source?.detected?.files,button=$('detected-files');
  if(!button)return;
  show(button,!!list?.length&&!isPanel);
  if(list?.length)button.querySelector('span').textContent='关联文件 '+list.length;
}
async function detectComputations(){
  if(detecting)return;
  detecting=true;paintStatus();
  const initial=watchId,previousPage=page,locationRev=StudioRemote.revision();
  const controls=[$('detect-jobs'),$('detect-top')];
  for(const el of controls){el.disabled=true;el.querySelector('span').textContent='检测中…';}
  $('scan-state').textContent='正在检测…';
  show($('scan-warning'),false);
  $('detected-list').innerHTML='<p class="task-note">'+(StudioRemote.active()?'正在查找远程作业和输出文件…':'正在查找本机进程和输出文件…')+'</p>';
  try{
    scanResult=null;
    const result=await api.discover();if(locationRev!==StudioRemote.revision())return;
    scanResult={...result,jobs:[...result.jobs].sort((a,b)=>Number(!!a.shellMode)-Number(!!b.shellMode)),time:new Date().toLocaleTimeString('zh-CN',{hour12:false})};
    paintDetected();
    const {jobs,warnings}=scanResult;
    // A unique result opens the monitor directly. Keep the current page
    // visible during discovery and never navigate over a newer user action.
    if(page!==previousPage||initial!==watchId)return;
    const job=jobs.length===1&&!jobs[0].shellMode&&jobs[0].automatic?jobs[0]:null;
    const busy=source?.file&&!source.disconnected&&['running','pending'].includes(snap.status);
    if(!job||busy&&(source.file!==job.logs[0].file||source.detected&&source.detected.pidKey!==detectedPids(job))){
      if(page!=='jobs')go('jobs');return;
    }
    await connectDetected(job,job.logs[0]);
    if(warnings.length)toast(warnings.join('  '),5500);
  }catch(e){
    if(locationRev!==StudioRemote.revision())return;
    if(initial===watchId&&page===previousPage&&page!=='jobs')go('jobs');
    $('scan-state').textContent='检测或接入失败';
    if(!scanResult)$('detected-list').replaceChildren();
    $('scan-warning').textContent=displayError(e)+'  可重新检测或手动打开日志。';
    show($('scan-warning'),true);
  }finally{
    detecting=false;paintStatus();
    for(const el of controls){el.disabled=false;el.querySelector('span').textContent='检测计算';}
  }
}

function paintNoScan(){
  const where=StudioRemote.active()?'服务器上当前账户的作业':'本机 Windows 和 WSL 里正在运行的计算';
  const list=$('detected-list');
  list.innerHTML='<div class="v3-empty"><h3>还没有检测过计算</h3><p>检测会查找'+where+'，只读取信息，不影响它们运行。</p><div class="row"></div></div>';
  for(const [glyph,title,id] of [['radar','检测计算','detect-jobs'],['history','恢复中心','recovery-center'],['plus','新建计算']]){
    const b=document.createElement('button');b.className=id==='detect-jobs'?'btn primary':'btn';
    b.innerHTML=icon(glyph)+title;b.onclick=wrap(()=>id?$(id).click():newCalculation());
    list.querySelector('.row').append(b);
  }
  icons();
}
function mountDiscovery(){
  if(api.browserPreview){
    $('scan-scope').textContent='请使用桌面版检测本机计算。网页预览支持手动打开日志。';
    return;
  }
  paintNoScan();
  if($('detected-files'))on('detected-files',showDetectedFiles);
  on('detect-top',detectComputations);on('detect-jobs',detectComputations);
  $('detected-list').onclick=wrap(async e=>{
    const button=e.target.closest('button');
    if(!button||detecting||!scanResult)return;
    const job=scanResult.jobs[Number(button.closest('[data-scan]').dataset.scan)];
    button.disabled=true;
    try{
      if(button.hasAttribute('data-link-folder')){
        const dir=await StudioRemote.browse({mode:'scan',path:job.dir});
        if(!dir)return;
        const link=async choice=>{
          const r=await api.remote('linkFolder',{path:dir.path,scanKey:job.scanKey,file:choice?.file,index:choice?.index});
          if(r.choices){
            modal('选择计算日志','<div class="open-choices">'+r.choices.map((o,i)=>'<button data-link-choice="'+i+'"><span><b>'+esc(o.title)+'</b><small>'+esc(o.hint)+'</small></span></button>').join('')+'</div>',[['取消']]);
            for(const b of all('[data-link-choice]'))b.onclick=wrap(async()=>{$('dialog').close();await link(r.choices[+b.dataset.linkChoice]);});
            return;
          }
          job.logs=[r.log];job.automatic=true;paintDetected();
          await connectDetected(job,r.log);
        };
        return await link();
      }
      await connectDetected(job,job.logs[button.dataset.log]);
    }
    finally{button.disabled=false;}
  });
  for(const button of all('[data-detach]'))button.onclick=()=>{
    if(!source?.detected||isPanel)return;
    watchId++;source.disconnected=true;
    refresh();publishContext(true);
    if(scanResult)paintDetected();
    toast('已断开监控，后台计算继续运行。');
  };
}
