'use strict';
const $=id=>document.getElementById(id), all=(s,root=document)=>[...root.querySelectorAll(s)];
const api=window.studio, esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>`<i data-lucide="${name}"></i>`, icons=()=>{
  // Lucide keeps data-lucide on its SVGs. Only replace new placeholders.
  if(!document.querySelector('i[data-lucide]'))return;
  lucide.createIcons({root:{querySelectorAll:selector=>selector==='[data-lucide]'?document.querySelectorAll('i[data-lucide]'):[]}});
};
const show=(el,value)=>el.classList.toggle('hide',!value);
const val=(n,k=2)=>Number.isFinite(n)?n.toFixed(k):'—';
const sci=n=>Number.isFinite(n)?n.toExponential(2):'—';
const maybe=(n,unit='')=>n==null?'—':n+unit;
const duration=seconds=>{
  if(seconds==null)return '—';
  const t=Math.round(seconds),m=Math.floor(t/60),h=Math.floor(m/60);
  return h>0?h+' 小时 '+m%60+' 分':m>0?m+' 分 '+t%60+' 秒':t+' 秒';
};
let settings, page='', snap={}, trajectory=null, source=null, view, player=null, currentFrame=0, watchId=0, chartKey='energy', logText='', toastId, queryData, jobId;
// Hold only the latest work for each view. No replay of intermediate hidden frames.
const StudioRenderGate=(typeof window!=='undefined'?window:globalThis).StudioRenderGate=(typeof window!=='undefined'?window:globalThis).StudioRenderGate||(()=>{
  let hidden=false,resuming=false,flushes=0,skipped=0,ticket=0,allow='';
  const pending=new Map();
  function schedule(){
    const id=++ticket;
    function wake(){
      if(hidden||ticket!==id)return;
      ++ticket;
      // Higher-level refresh paints the chart and cursor. Drop duplicate hidden callbacks.
      if(pending.has('workspace-refresh')||pending.has('workspace-plot'))pending.delete('plot-tools-render');
      if(pending.has('workspace-refresh'))pending.delete('workspace-plot');
      if(pending.has('workspace-refresh')||pending.has('workspace-plot')||pending.has('plot-tools-render'))pending.delete('plot-cursor');
      const start=performanceNow();
      for(const [key,job] of [...pending]){
        if(!pending.has(key))continue;
        pending.delete(key);allow=key;
        try{job();}catch(e){console.error(e);}finally{allow='';}
        if(performanceNow()-start>=6)break;
      }
      if(pending.size){schedule();return;}
      resuming=false;
      if(typeof window!=='undefined'&&typeof Event==='function')window.dispatchEvent(new Event('resize'));
    }
    if(typeof window!=='undefined'&&window.requestAnimationFrame){
      window.requestAnimationFrame(()=>{
        if(id===ticket)window.requestAnimationFrame(()=>{if(id===ticket)setTimeout(wake,0);});
      });
      setTimeout(wake,60);
    }else setTimeout(wake,0);
  }
  function performanceNow(){return typeof performance!=='undefined'?performance.now():Date.now();}
  let nativeHidden=false;
  function setHidden(value){
    if(value){++ticket;hidden=true;resuming=false;return;}
    if(!hidden)return;
    hidden=false;
    if(typeof window!=='undefined'&&typeof Event==='function')window.dispatchEvent(new Event('studio-resume'));
    if(!pending.size)return;
    resuming=true;flushes++;schedule();
  }
  const update=()=>setHidden(nativeHidden||document.hidden);
  if(typeof document!=='undefined'&&document?.addEventListener)
    document.addEventListener('visibilitychange',update);
  return {get blocked(){return hidden||resuming;},setHidden,setNativeHidden(value){nativeHidden=value;update();},
    defer(key,job){
      if(!hidden&&!resuming||key===allow)return false;
      pending.set(key,job);skipped++;return true;
    },
    inspect:()=>({hidden,pending:pending.size,resuming,flushes,skipped})};
})();
const states={loaded:'已载入',completed:'已完成',running:'计算中',pending:'准备中',failed:'已出错',stopped:'已停止',idle:'等待数据'};
const on=(selector,fn,options)=>$(selector).addEventListener('click',wrap(fn,options));
function displayError(e){return String(e?.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');}
function toast(text,duration=3500,action){
  const el=$('toast');el.textContent=text;show(el,true);clearTimeout(toastId);
  if(action){
    const b=document.createElement('button');b.type='button';b.textContent=action.label;
    b.onclick=wrap(()=>{clearTimeout(toastId);show(el,false);el.replaceChildren();return action.run();});el.append(b);
  }
  toastId=setTimeout(()=>{show(el,false);if(action)el.replaceChildren();},duration);
}
function wrap(fn,{busy=true}={}){return async function(...args){
  const b=busy&&this instanceof HTMLButtonElement?this:null;
  if(b?.ariaBusy==='true')return;
  let pending=false;
  try{
    const result=fn.apply(this,args);
    if(b&&result?.then){pending=true;b.setAttribute('aria-busy','true');}
    return await result;
  }catch(e){
    console.error(e);
    if(!$('dialog').open)return toast(displayError(e),6000);
    let error=$('dialog-error');
    if(!error){
      error=document.createElement('div');error.className='flash error';error.id='dialog-error';error.role='alert';$('dialog-body').append(error);
    }
    error.textContent=displayError(e);error.scrollIntoView({block:'nearest'});
  }finally{if(pending)b.removeAttribute('aria-busy');}
};}
function modal(title,markup,actions){
  const dlg=$('dialog');$('dialog-title').textContent=title;$('dialog-body').innerHTML=markup;$('dialog-actions').replaceChildren();
  for(const [label,callback,primary] of actions){
    const b=document.createElement('button');b.className='btn'+(primary==='danger'?' danger':primary?' primary':'');b.textContent=label;
    b.onclick=wrap(async()=>{b.disabled=true;try{if(callback && await callback()===false)return;if(b.isConnected)dlg.close();}finally{b.disabled=false;}});$('dialog-actions').append(b);
  }
  icons();if(!dlg.open)dlg.showModal();
  const first=all('input:not([type=hidden]),select,textarea',$('dialog-body')).find(e=>!e.disabled&&e.checkVisibility());
  (first||$('dialog-title')).focus({preventScroll:true});
}
function expandButton(b,expanded){
  const label=expanded?'还原':'放大';
  if(b.title===label)return;
  b.title=label;b.setAttribute('aria-label',label);
  b.innerHTML=icon(expanded?'minimize-2':'maximize-2');
}
let pendingPagePaint,resetPageScroll=false,lastAnalysis='overview';
function go(next){
  window.StudioWorkbench?.exitMax();
  window.StudioPanes?.exitMax();
  if(next!=='project'){pausePreview();releaseScene();}
  if(page==='input' && next!=='input') rememberRaw();
  if(next!=='structure'&&next!=='overview')pause();
  const moved=page&&page!==next;page=next;
  const analysis=['overview','structure','output','tables','science'].includes(page);
  if(analysis)lastAnalysis=page;
  document.querySelector('.crumb').classList.toggle('off',page==='board');
  const pop=$('pop-current'),label=page==='project'?'新工程窗口':'独立窗口';
  if(pop.querySelector('.t').textContent!==label)pop.querySelector('.t').textContent=label;
  // Build the model editor while hidden so its canvas doesn't measure a partial layout.
  if(page==='modeling')window.StudioModeling?.mount();
  all('.page').forEach(el=>show(el,el.id===page));
  all('.nav').forEach(el=>el.classList.toggle('active',el.dataset.page===(analysis?'overview':page)));
  window.StudioBoard?.page(page==='board'&&!isPanel);
  all('[data-analysis]').forEach(el=>el.classList.toggle('active',el.dataset.analysis===page));
  show($('analysis-tabs'),analysis&&!isPanel);$('main').classList.toggle('analysis',analysis&&!isPanel);
  if(page==='project'){
    paintLibrary();
    if(!sampleMeta)requestAnimationFrame(()=>setTimeout(()=>{if(page==='project')ensurePreview();},0));
  }
  if(page==='workflow')window.StudioTasks?.mount(page);
  if(page==='science')window.StudioScience21?.mount();
  $('pop-current').title=page==='project'?'新建独立工程窗口':'在独立窗口打开';
  show($('pop-current'),!['settings','jobs','tables','modeling','workflow','science','board'].includes(page));
  for(const [id,home,full,route] of [['view-card','viewer-home','big-view','structure'],['graph-card','graph-home','big-graph','output'],['log-card','log-home','big-log','output']]){
    const dest=$(page==='tables'&&id==='graph-card'?'table-graph':page===route?full:home);if($(id).parentElement!==dest)dest.append($(id));
  }
  expandButton($('view-full'),page==='structure');
  expandButton($('graph-full'),page==='output');
  const logLabel=page==='output'?'返回概览':'查看详情';
  if($('log-full').textContent!==logLabel)$('log-full').innerHTML=logLabel+icon('arrow-up-right');
  if(page==='jobs'){wrap(loadJobs)();if(scanResult&&!detecting)paintDetected();}if(page==='settings')renderSettings();
  if(page==='input')paintEditor();
  if(moved)resetPageScroll=true;
  $('crumb').textContent=page==='project'?project.title:page==='board'?'监控台':page==='tables'?sheet?.file.name||'数据表':page==='input'?(displayedInput().config.project || '输入编辑器'):source?.project || trajectory?.name || project.title;
  updateAssistantDoc();icons();
  if(pendingPagePaint)cancelAnimationFrame(pendingPagePaint);
  pendingPagePaint=requestAnimationFrame(()=>{
    pendingPagePaint=null;
    // Attach pane actions and update readouts before measuring the canvas.
    document.dispatchEvent(new Event('wb-refresh'));
    const plots=page==='overview'||page==='output';
    if(analysisDirty&&plots)refresh();
    else if(plots||page==='tables')plot();
    if(resetPageScroll){resetPageScroll=false;$('main').scrollTop=0;}
    if(['structure','overview'].includes(page)||page==='project'&&liveScene)view?.resize();
    if(plots)$('log').scrollTop=$('log').scrollHeight;
  });
}
function spark(data){
  const a=data?.slice(-36).map(v=>v.y)||[];if(a.length<3)return '';
  const min=Math.min(...a),h=Math.max(...a)-min||1;
  const d=a.map((n,i)=>(i?'L':'M')+(i*84/(a.length-1)).toFixed(1)+' '+(21-18*(n-min)/h).toFixed(1)).join('');
  return `<svg class="mini" viewBox="0 0 84 24" preserveAspectRatio="none"><path d="${d}L84 24H0Z" style="fill:var(--accent)" opacity=".075"/><path d="${d}" style="stroke:var(--accent)" stroke-width="1.5" fill="none" stroke-linejoin="round"/></svg>`;
}
const quantities={
  optEnergy:['优化能量','Ha','energy'],optSeconds:['优化用时','s','temp'],
  maxForce:['最大力分量','Ha/bohr','geo'],rmsForce:['均方根力','Ha/bohr','res'],
  maxDisplacement:['最大位移','bohr','geo'],rmsDisplacement:['均方根位移','bohr','res'],
  maxForceLimit:['最大力阈值','Ha/bohr','geo'],rmsForceLimit:['均方根力阈值','Ha/bohr','res'],
  maxDisplacementLimit:['最大位移阈值','bohr','geo'],rmsDisplacementLimit:['均方根位移阈值','bohr','res'],
  energy:['势能','Ha','energy'],temperature:['温度','K','temp'],residual:['残差','','res'],scf:['SCF 收敛指标','','res'],
  kineticEnergy:['动能','Ha','energy'],totalEnergy:['总能量（动能 + 势能）','Ha','energy'],conservedEnergy:['守恒量','Ha','energy'],
  timeFs:['模拟时间','fs','temp'],energyDrift:['每原子能量漂移','K','energy'],pressure:['压力','bar','geo'],cellVolume:['晶胞体积','Å³','geo'],
  scfEnergy:['SCF 迭代能量','Ha','energy'],scfDelta:['SCF 能量变化','Ha','energy'],scfSeconds:['SCF 迭代用时','s','temp'],
  secondsPerStep:['单步用时','s','temp'],distance:['原子间距','Å','geo']
};
function label(key){
  if(key==='distance'&&snap.distanceLabel)return snap.distanceLabel;
  if(key==='energy'&&['ENERGY','ENERGY_FORCE'].includes(snap.runType||source?.detected?.runType))return 'FORCE_EVAL 总能量';
  return (key==='residual'?snap.residualLabel:key==='energy'?snap.energyLabel:null)||quantities[key]?.[0]||key;
}
function metric(title,glyph,value,unit,footer){
  return `<div class="metric"><div class="metric-top">${icon(glyph)}${esc(title)}</div><div class="value">${esc(value)}<small>${esc(unit)}</small></div><div class="metric-bottom">${footer}</div></div>`;
}
function sampleMetrics(record,ref){
  const data=record.series||{},time=data.timeFs||[],steps=ref?.steps||[];
  const cards=[];
  if(ref?.frames){
    const span=record.runType==='REFTRAJ'?'参考构型':Number.isFinite(steps[0])&&Number.isFinite(steps.at(-1))?'MD '+steps[0]+' – '+steps.at(-1):'已载入';
    cards.push(metric('结构轨迹','layers',ref.frames,'帧',span));
  }
  if(data.distance?.length){
    const values=data.distance.map(p=>p.y).filter(Number.isFinite);
    if(values.length){
      const unit=record.distanceUnit||'Å';
      cards.push(metric(record.distanceLabel||'原子间距','ruler',val(values.at(-1),3),unit,'末构型'+spark(data.distance)));
      cards.push(metric('最小间距','move-horizontal',val(Math.min(...values),3),unit,'共 '+values.length+' 个构型'));
    }
  }
  for(const key of ['energy','temperature','kineticEnergy','conservedEnergy','pressure','cellVolume']){
    const curve=data[key],last=curve?.at(-1);
    if(cards.length>=3)break;
    if(!Number.isFinite(last?.y))continue;
    const [title,unit]=quantities[key];
    cards.push(metric(key==='energy'?record.energyLabel||title:title,'chart-no-axes-combined',val(last.y,unit==='Ha'?5:2),key==='energy'?record.energyUnit||unit:unit,
      esc((record.runType==='MD'?'MD 步 ':'记录 ')+last.x)+spark(curve)));
    if(cards.length>=3)break;
  }
  if(cards.length<4&&time.length>1&&Number.isFinite(time[0].y)&&Number.isFinite(time.at(-1).y)){
    cards.push(metric('模拟时长','clock-3',val(time.at(-1).y-time[0].y,2),'fs',val(time[0].y,2)+' – '+val(time.at(-1).y,2)+' fs'));
  }
  if(ref?.atoms&&cards.length<4){
    const cell=record.cell;
    const box=Array.isArray(cell)&&cell.length===3&&cell.every(Number.isFinite)?cell.map(n=>String(+n.toFixed(4))).join(' × ')+' Å':'';
    cards.push(metric('原子数','box',ref.atoms,'',esc(box)));
  }
  return cards.join('');
}
let analysisDirty=false;
function refresh(){
  if(StudioRenderGate.defer('workspace-refresh',refresh))return;
  if(monitoring()!==lastMonitoring)paintStatus();
  if(page==='project')updateFrameCards();
  if(page!=='overview'&&page!=='output'){
    analysisDirty=true;
    updateAssistantDoc();
    return;
  }
  analysisDirty=false;
  const s=snap, series=s.series || {}, example=source?.example, step=s.step;
  const pct=s.progress==null?null:Math.round(s.progress*1000)/10;
  $('project-title').textContent=source?.project||'计算概览';
  const detected=source?.detected;
  refreshDetectedFiles();
  $('state').textContent=source?.disconnected?'已断开':source?.unavailable?'日志暂不可用':source?.catchingUp?'正在读取日志…':source?.observed && s.status==='running'?(detected?'只读监控':'日志跟踪'):states[s.status]||'等待数据';
  $('state').className='badge '+(source?.disconnected?'idle':s.status);
  $('project-title').title=$('project-title').textContent;
  for(const b of all('[data-detach]'))show(b,!!detected&&!source.disconnected&&!isPanel);
  $('overview').classList.toggle('log-only',!!detected&&!trajectory);
  show($('attach-structure'),!!detected&&!isPanel);
  show($('overview-log'),!detected);
  const meta=[!detected&&source?.remoteHost,'CP2K',s.runType,trajectory?.atoms?trajectory.atoms+' 原子':'',s.timeFs!=null?val(s.timeFs,1)+' fs':''].filter(Boolean);
  if(detected){
    meta.unshift(detected.location,detected.count+' 进程',step!=null?'核步 '+step:'');
    if(trajectory&&detected.origin)meta.push(detected.origin);
  }
  $('project-meta').innerHTML=(example?'<em>示例数据</em>':'')+meta.filter(Boolean).map(esc).join('<i>·</i>');
  const progress=pct==null?'总步数未设':`<div class="meter"><div style="width:${pct}%"></div></div><strong>${pct}%</strong>`;
  const finished=s.status==='completed';
  const singlePoint=['ENERGY','ENERGY_FORCE'].includes(s.runType||detected?.runType);
  const timing=singlePoint?'单点计算无 MD 步数':s.secondsPerStep==null?'等待单步耗时':val(s.secondsPerStep,1)+' s / 步';
  const geometry={converged:'已收敛',max_steps:'达到步数上限',stopped:'已停止',failed:'异常退出',unknown:'缺少收敛记录',running:'优化中'}[s.geometryStatus];
  const axisWord=geometry?'优化步数':s.step==null && s.scfIteration!=null?'SCF 迭代':'MD 步数';
  $('metrics').innerHTML=(example&&sampleMetrics(s,trajectory))||metric(axisWord,'activity',axisWord==='SCF 迭代'?s.scfIteration:(step==null?'—':s.completed),axisWord==='SCF 迭代'?'次':s.total==null?'':'/ '+s.total,axisWord==='SCF 迭代'?(s.scfConverged?'已收敛':'当前 SCF 循环'):progress)+
    metric(s.residualLabel||'收敛指标','chart-no-axes-combined',sci(s.residual),'',s.residual==null?'等待记录':'最近一次记录'+spark(series.residual))+
    (geometry?metric('最大力分量','move-diagonal-2',sci(s.maxForce),'Ha/bohr','阈值 '+sci(s.maxForceLimit)+spark(series.maxForce)):metric('离子温度','thermometer',val(s.temperature,2),'K',s.temperature==null?CPPlots.temperatureNote():'MD 步 '+step+spark(series.temperature)))+
    (geometry?metric('几何优化','scan-line',geometry,'',s.scfConverged==null?'等待 SCF 记录':s.scfConverged?'SCF 已收敛':'SCF 未收敛'):metric('预计剩余时间','clock-3',finished?'00:00:00':s.etaSeconds==null?'—':Math.floor(s.etaSeconds/3600).toString().padStart(2,'0')+':'+new Date(Math.max(0,s.etaSeconds)*1000).toISOString().slice(14,19) ,'',timing));
  if(page==='overview'||page==='output')window.StudioWorkbench?.metrics();
  $('monitor-src').textContent=example?s.source||source.name||'CP2K 示例':source?.remotePath||source?.file||'打开 CP2K 输出或 .ener 文件后自动跟踪';
  $('monitor-src').title=$('monitor-src').textContent;
  const diag=example&&s.runType==='REFTRAJ'?[['构型数',trajectory?.frames],['原子数',trajectory?.atoms],['方法',s.method]]:[['核步',step],['本段',s.total?s.completed+' / '+s.total:null],['剩余时间',s.etaSeconds==null?null:duration(s.etaSeconds)],
    ['SCF 迭代',s.scfIteration],['SCF 收敛指标',s.scfConvergence==null?null:sci(s.scfConvergence)],
    ['SCF 状态',s.scfConverged==null?null:s.scfConverged?'已收敛':'未收敛'],['警告',s.warnings||null],['错误',s.error]];
  if(geometry){
    diag[0]=['优化步',step];
    diag.unshift(['几何优化',geometry],['程序',states[s.status]],['任务',source?.taskStatus&&states[source.taskStatus]]);
    if(!diag.some(([name])=>name==='SCF 状态'))diag.push(['SCF 状态',s.scfConverged==null?'待核实':s.scfConverged?'已收敛':'未收敛']);
    for(const k of ['maxForce','rmsForce','maxDisplacement','rmsDisplacement'])if(s[k]!=null||s[k+'Limit']!=null)
      diag.push([label(k),sci(s[k])+' / '+sci(s[k+'Limit'])+' '+quantities[k][1]]);
  }
  window.StudioAnalysis22?.update();
  $('diagnostics').innerHTML=diag.filter(x=>x[1]!=null).map(x=>`<span>${esc(x[0])}<b>${esc(x[1])}</b></span>`).join('');
  CPPlots.updateQuantities();
  $('range-btn').disabled=!source?.file || example || !!source?.disconnected;
  $('log-label').textContent=example?'示例 · '+(source.name||'CP2K'):(source?.name||'')+(source?.recentOnly?' · 大日志，仅显示最近数据':'');
  if(page==='overview'||page==='output')$('crumb').textContent=source?.project||project.title;
  updateAssistantDoc();
  icons();
  if(!StudioRenderGate.defer('workspace-log',showLog))showLog();
  if(!pendingPagePaint)plot();
}
let lastLogText,previousLogRows=[];
function showLog(){
  if(!['output','overview'].includes(page))return;
  const el=$('log');
  if(lastLogText===logText&&el.childElementCount===2*previousLogRows.length)return;
  const sticky=page!=='output'||el.scrollHeight-el.clientHeight-el.scrollTop<32;
  const rows=logText.trimEnd().split(/\r?\n/).slice(-280);
  const color=line=>/abort|failed|error\s*:|exception/i.test(line)?'error':/PROGRAM ENDED|CONVERGED IN/i.test(line)?'ok':/MD\||^\s*#/.test(line)?'mark':'';
  // Keep existing nodes, selection and scroll position for unchanged lines.
  if(rows.length===previousLogRows.length&&el.childElementCount===2*rows.length){
    const nodes=Array.from(el.children);
    for(let i=0;i<rows.length;i++){
      if(rows[i]===previousLogRows[i])continue;
      const row=nodes[2*i+1],style=color(rows[i]);
      if(row.className!==style)row.className=style;
      if(row.firstChild)row.firstChild.data=rows[i];else row.textContent=rows[i];
    }
  }else el.innerHTML=rows.map((line,i)=>{
    return `<span class="num">${i+1}</span><span class="${color(line)}">${esc(line)}</span>`;
  }).join('\n');
  previousLogRows=rows;lastLogText=logText;
  if(sticky)el.scrollTop=el.scrollHeight;
}
function plot(){
  if(!['overview','output','tables'].includes(page))return;
  if(StudioRenderGate.defer('workspace-plot',plot))return;
  CPPlots.render();
}
function mountPlot(){CPPlots.mount();}
let frameEpoch=0;
function updateFrameSlider(index,count){
  const slider=$('frame');
  slider.value=index;
  slider.style.setProperty('--progress',100*index/Math.max(1,count-1)+'%');
}
function setFrame(n,quiet=false){
  if(!trajectory)return;
  const prev=currentFrame,epoch=++frameEpoch;
  let request;
  currentFrame=Math.max(0,Math.min(n,trajectory.frames-1));
  updateFrameSlider(currentFrame,trajectory.frames);
  if(trajectory.indexed){
    const ref=trajectory;
    if(!quiet||prev!==currentFrame||currentFrame!==0)request=wrap(async()=>{
      const raw=await api.xyzFrame(ref.file,currentFrame);if(trajectory!==ref||epoch!==frameEpoch)return;
      const data=CPData.read(raw,{name:ref.name,typeMap:ref.display?.typeMap});
      // Plain indexed XYZ frames inherit the input cell. EXTXYZ can supply a new cell per frame.
      const geometry=data.vectors||data.cell?data:ref.display;
      if(view.replaceFrame)view.replaceFrame(data.xyz,geometry);else view.load(data.xyz,geometry);
    })();
  }else view.frame(currentFrame);
  if(liveScene&&previewMeta===trajectory)showPreviewPosition(currentFrame);
  $('frame-index').textContent=`${currentFrame+1} / ${trajectory.frames} 帧`;
  const step=trajectory.steps?.[currentFrame]; $('frame-index').title=step!=null?(snap.geometryStatus?'优化步 ':'MD 步 ')+step:'';
  $('traj-src').textContent=trajectory.name+' · '+trajectory.atoms+' 原子'+(step!=null?(snap.geometryStatus?' · 优化步 ':' · MD 步 ')+step:'');
  drawCursor();if(!quiet)syncFrame();return request;
}
function pause(){
  if(player===null&&$('play').title==='播放轨迹')return;
  clearInterval(player);player=null;$('play').title='播放轨迹';$('play').innerHTML=icon('play');icons();
}
function loadXYZ(text,name,file,example=false,display={}){
  const info=view.load(text,display);
  pause();trajectory={...info,file,name,example,raw:text,display};$('trajectory-info').replaceChildren();
  $('frame').max=info.frames-1;$('style').value='ball';view.setStyle('ball');
  for(const id of ['frame','back-frame','play','next-frame'])$(id).disabled=info.frames<2;
  for(const id of ['save-image','reset-view','zoom-in','zoom-out','style'])$(id).disabled=false;
  show($('canvas'),true);show($('add-xyz'),false);
  $('legend').innerHTML=info.elements.slice(0,9).map(a=>`<span title="${esc(a.count)} 个"><i style="background:${a.color}"></i>${esc(a.symbol)}</span>`).join('');
  $('traj-mode').textContent=display.periodic&&display.periodic!=='NONE'?display.periodic+' 周期显示':'';
  setFrame(0,true);view.resize();
}
function clearXYZ(){
  pause();trajectory=null;activeStructure=null;$('trajectory-info').replaceChildren();show($('canvas'),false);show($('measure'),false);show($('add-xyz'),true);
  for(const id of ['frame','back-frame','play','next-frame','style','save-image','reset-view','zoom-in','zoom-out'])$(id).disabled=true;
  $('legend').replaceChildren();$('frame-index').textContent='无轨迹';$('frame-index').title='';updateFrameSlider(0,0);$('traj-src').textContent='可查看单帧结构或多帧 XYZ';$('traj-mode').textContent='';
}
async function loadSample(initialFrame=0){
  const ex=exampleCache||await api.loadSample();++watchId;source={project:ex.sample.project,example:true,name:ex.sample.source};snap=ex.sample;chartKey=Object.keys(quantities).find(key=>snap.series?.[key]?.length)||'energy';logText=snap.log||'';activeStructure=null;
  loadXYZ(ex.xyz,ex.sample.trajectory,'sample',true,{cell:ex.sample.cell,periodic:ex.sample.periodic,wrap:!!ex.sample.periodic&&ex.sample.periodic!=='NONE'});if(samplePreview?.getVisualState)view.restoreVisualState(samplePreview.getVisualState());setFrame(initialFrame,true);refresh();go('overview');publishContext();
}
function monitorReader(options){
  if(api.browserPreview){
    const parse=CPMonitor.stream(options);
    return {read:async data=>parse(data),close(){}};
  }
  let worker;
  function read(data){
    if(!worker){
      worker=new Worker('monitor.worker.js');
      data.options=options;
    }
    return new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
      worker.onerror=e=>reject(Error(e.message));
      const buffers=[data.block.chunk,data.extra?.chunk].filter(b=>b?.byteLength).map(b=>b.buffer);
      worker.postMessage(data,buffers);
    });
  }
  return {read,close:()=>worker?.terminate()};
}
let resumeWatch;
async function observe(file,opts={},keep=false){
  const key=++watchId;
  source={...file,project:file.project||file.name,observed:!file.state,opts};
  if(!keep)clearXYZ();
  const options={...opts,format:/\.ener$/i.test(file.file)?'ener':'out',runType:file.runType||file.detected?.runType};
  let reader=monitorReader(options);
  let position={offset:0},energyPosition={offset:0},oldState;
  chartKey='energy';logText='';source.recentOnly=false;
  snap=CPMonitor.create(options).snapshot();refresh();go('overview');publishContext();
  let liveVersion='',trajectoryWarning=false,timer,again=false,check;
  const autoFrames=()=>!trajectory||trajectory.managed||trajectory.awaitingPositions;
  const later=ms=>{timer=setTimeout(poll,ms);};
  const resume=()=>{
    if(key!==watchId)return;
    check??=Promise.withResolvers();
    window.StudioPerf?.track(check.promise);
    if(!timer){again=true;return;}
    clearTimeout(timer);later(0);
  };
  resumeWatch=resume;
  async function poll(){
    timer=null;
    if(key!==watchId){reader.close();check?.resolve(false);return;}
    try{
      const energy=file.detected?.energy;
      const [p,status,extra]=await Promise.all([api.watch(file.file,{...position,bytes:true}),file.state?api.progress(file.file):null,
        energy?api.watch(energy,{...energyPosition,bytes:true}).catch(()=>null):null]);
      if(key!==watchId)return;
      const more=!p.missing&&p.offset<p.size,extraMore=extra&&!extra.missing&&extra.offset<extra.size;
      const done=!more&&!extraMore&&['completed','failed','stopped'].includes(status?.state);
      const state=status?.state||'watching';
      const changed=source.unavailable!==!!p.missing||source.catchingUp!==more||oldState!==state;
      const publish=!(more&&source.catchingUp&&!p.reset)&&(changed||p.reset||extra?.reset||!!p.chunk?.length||!!extra?.chunk?.length);
      if(publish||p.chunk?.length||extra?.chunk?.length||extra?.reset){
        const result=await reader.read({block:p,extra,done:done&&status.state,publish,detected:!!file.detected}).catch(error=>{
          reader.close();reader=monitorReader(options);
          position={offset:0};energyPosition={offset:0};oldState=null;
          throw error;
        });
        if(key!==watchId)return;
        if(!p.missing)position={offset:result.seek??p.offset,id:p.id};
        if(extra&&!extra.missing)energyPosition={offset:extra.offset,id:extra.id};
        if(publish){
          source.taskStatus=status?.state;source.unavailable=!!p.missing;
          source.catchingUp=more;source.recentOnly=result.recent;
          snap=CPMonitor.unpack(result.snap);logText=result.tail;
          if(result.energy)supplementEnergy(snap,CPMonitor.unpack(result.energy));
          if(done&&status.state==='failed')logText+='\n'+[status.error,status.details,'进程退出码 '+(status.code??'—')].filter(Boolean).join('\n');
          else if(snap.status==='idle'&&status)snap.status=status.state;
          oldState=state;refresh();publishContext(true);
        }
      }
      const live=source.live;
      let frameRead=true;
      if(live&&autoFrames()&&!more){
        try{
          const update=await api.watchTrajectory(file.file,liveVersion,file.detected?live:null);
          if(key!==watchId)return;
          if(live!==source.live){later(0);return;}
          if(update?.energy){noteDetectedFile(update.energy);refreshDetectedFiles();
            if(source.remoteId&&project.dir===source.dir&&!project.files.some(r=>r.file===update.energy.file))addRecords([update.energy]);
          }
          if(update?.file&&autoFrames()){
            updateManagedFrames(update);liveVersion=update.version;
          }
        }catch(e){
          frameRead=false;
          if(key===watchId&&!trajectoryWarning){trajectoryWarning=true;toast('位置轨迹 · '+displayError(e),5000);}
        }
      }
      if(!more&&!extraMore&&(!again||done)){
        check?.resolve(frameRead&&!p.missing&&(!energy||!!extra&&!extra.missing));check=null;
      }
      if(!done)later(again?0:more||extraMore?10:1900);
    }catch(e){
      if(key===watchId){
        check?.resolve(false);check=null;
        if(!source.unavailable){source.unavailable=true;refresh();toast(displayError(e),5000);}
        later(5000);
      }
    }finally{
      again=false;
      if(!timer||key!==watchId){
        check?.resolve(false);
        reader.close();
        if(resumeWatch===resume)resumeWatch=null;
      }
    }
  }
  await poll();
}
async function csv(){
  if(window.StudioAnalysis22?.available()&&api.analysisExport)return StudioAnalysis22.exportFile('csv');
  let rows=['metric,index,value,unit'];
  for(const key of Object.keys(quantities))for(const {x,y} of snap.series?.[key]||[])rows.push([label(key),x,y,key==='distance'?snap.distanceUnit||'Å':quantities[key][1]].join(','));
  if(rows.length===1)return toast('当前没有可导出的数据。');
  const file=await api.save('cp2k-monitor.csv','\uFEFF'+rows.join('\r\n'));if(file)toast('已保存 '+file);
}
let jobSelection=0;
async function loadJobs(limit=30){
  const key=++jobId||1;jobId=key;
  const requested=Math.max(30,Math.min(256,Number.isSafeInteger(limit)?limit:30));
  const history=await api.history(requested+1);if(key!==jobId||page!=='jobs')return;
  const records=history.slice(0,Number.isSafeInteger(limit)?limit:30);
  $('job-list').innerHTML=records.length?records.map((j,i)=>`<article class="card job"><div class="row"><h2>${esc(j.project)}</h2><span class="badge ${j.status.state}">${(j.remoteId&&j.status.state==='pending'&&j.remoteScheduler==='slurm'?'排队中':states[j.status.state])||'等待记录'}</span><span class="push"></span><span class="subtle">${new Date(j.date).toLocaleString()}</span></div><div class="meta">${j.remoteId?esc([j.remoteHost,j.remoteJobId?(j.remoteScheduler==='slurm'?'Slurm #':'PID ')+j.remoteJobId:'',j.remoteDir].filter(Boolean).join(' · ')):esc(j.dir)}</div><div class="row"><button class="link" data-job="${i}" data-op="log">监控输出</button><button class="link" data-job="${i}" data-op="input">打开输入</button><button class="link" data-job="${i}" data-op="folder">查看目录</button></div></article>`).join(''):`<p class="task-note">暂无启动记录</p>`;
  if(history.length>requested&&requested<256){
    const more=document.createElement('button');more.className='btn';
    more.textContent='继续加载任务 · 已显示 '+records.length+' 条';
    more.onclick=wrap(()=>loadJobs(Math.min(256,requested+30)));$('job-list').append(more);
  }
  for(const [i,el] of all('#job-list .job').entries()){
    const j=records[i];
    if(!isPanel&&api.board&&j.file){
      const pin=document.createElement('button');pin.className='link';pin.textContent='加入监控台';
      pin.onclick=wrap(async()=>{
        const list=await api.board('choices'),src=list.sources.find(s=>s.remoteId===(j.remoteId||'')&&s.name===(j.remotePath||j.file));
        if(!src)throw Error('请重新连接任务所在服务器。');
        await StudioBoard.addSource(src);
      });el.lastElementChild.append(pin);
    }
    if(j.hosted){
      const next=document.createElement('button');next.className='link';next.textContent='第二阶段 · '+j.hosted.next;
      next.onclick=wrap(async()=>{
        if(StudioRemote.active()?.id!==j.remoteId)throw Error('请连接原服务器。');
        const stat=await api.remote('stat',{path:j.hosted.output});
        if(!stat.exists)throw Error('下一阶段尚未写出日志。请核对几何收敛或作业状态。');
        const [r]=await StudioRemote.mirror([{path:j.hosted.output}],'log');addRecords([r]);await openRecord(r);
      });el.lastElementChild.append(next);
    }
    if(j.status.state!=='running'&&!(j.remoteId&&j.status.state==='pending'))continue;
    const stop=document.createElement('button');stop.className='link';
    stop.disabled=!!j.stopRequested;stop.textContent=j.stopRequested?'已请求停止':'请求停止';
    stop.onclick=()=>modal('请求停止 '+j.project+'？',j.runType==='MD'?'将写入项目的 .EXIT_MD 文件，等待内核在核步边界响应。':'将写入项目的 .EXIT 文件，等待内核响应。',[['取消'],['请求停止',async()=>{const flag=await api.stop(j.file);toast('已写入 '+flag);await loadJobs();},'danger']]);
    if(j.remoteId){stop.textContent=j.stopRequested?'已请求停止':'停止计算';stop.onclick=wrap(()=>StudioRemote.stop(j));}
    el.lastElementChild.append(stop);
  }
  for(const b of all('[data-job]'))b.onclick=wrap(async()=>{
    const j=records[+b.dataset.job],k=b.dataset.op;
    if(k==='folder')return j.remoteId?StudioRemote.browse({path:j.remoteDir}):api.showFolder(j.dir);
    const selected=++jobSelection;
    const valid=()=>selected===jobSelection&&key===jobId&&page==='jobs';
    try{
      if(j.remoteId&&k==='log')return await StudioRemote.follow(j,null,null,valid);
      const file=await api.recent(j.file,k);
      if(!valid())return;
      if(k==='input')return offerInput(file);
      return observe(file,{startStep:j.startStep,totalSteps:j.totalSteps});
    }catch(e){if(valid())throw e;}
  });
  icons();
}

function supplementEnergy(log,energy){
  // Preserve SCF diagnostics and the log's own MD data. Never label the
  // previous energy row as a measurement at a later log step.
  if(energy.step==null||log.runType&&log.runType!=='MD')return;
  if(log.step==null){
    for(const k of ['step','startStep','completed','progress','timeFs','secondsPerStep','etaSeconds'])log[k]=energy[k];
    log.runType='MD';log.total??=energy.total;
  }
  for(const k of ['energy','temperature','secondsPerStep','timeFs','kineticEnergy','totalEnergy','conservedEnergy']){
    const extra=energy.series[k];
    if(!extra?.length)continue;
    const current=log.series[k]||[];
    const last=current.at(-1)?.x??-Infinity;
    if(last>=log.step||last>=extra.at(-1).x)continue;
    const added=extra.filter(p=>p.x>last&&p.x<=log.step);
    if(!added.length)continue;
    log.series[k]=current.concat(added);
    if(added.at(-1).x===log.step)log[k]=k==='secondsPerStep'&&energy.step===log.step?energy.secondsPerStep:added.at(-1).y;
  }
  if(log.step===energy.step)log.timeFs??=energy.timeFs;
}
function updateManagedFrames(update){
  const {name,file,frames,steps,display,text,dir}=update;
  const isNew=!trajectory||trajectory.awaitingPositions||trajectory.file!==file||frames<trajectory.frames;
  const follow=isNew||currentFrame===trajectory.frames-1;
  const result=CPData.read(text,{name,typeMap:display?.typeMap});
  const geometry=result.vectors?{vectors:result.vectors,periodic:result.periodic,wrap:false,typeMap:display?.typeMap}:display;
  if(isNew){
    loadXYZ(result.xyz,name,file,false,geometry);
    activeStructure={result:{...result,...geometry},file:{name,file,dir,indexed:true},rec:{kind:'data',file,name,dir},segment:0};
    if(source?.detected){
      const rec={...activeStructure.rec,role:'trajectory',remotePath:update.remotePath,remoteId:source.remoteId};
      noteDetectedFile(rec);
      if(source.remoteId&&project.dir===source.dir&&!project.files.some(r=>r.file===file))addRecords([rec]);
      source.detected.origin='位置轨迹';
    }else if(project.dir===source?.dir&&!project.files.some(r=>r.file===file))addRecords([activeStructure.rec]);
  }
  Object.assign(trajectory,{indexed:true,managed:true,frames,steps});
  $('frame').max=frames-1;
  for(const id of ['frame','play','back-frame','next-frame'])$(id).disabled=frames<2;
  if(follow){
    if(!isNew&&!StudioRenderGate.defer('live-frame',()=>{if(trajectory?.file===file)view.replaceFrame(result.xyz,geometry);}))view.replaceFrame(result.xyz,geometry);
    currentFrame=frames-1;
  }
  updateFrameSlider(currentFrame,frames);
  const step=steps[currentFrame];
  $('frame-index').textContent=(currentFrame+1)+' / '+frames+' 帧';
  $('frame-index').title=step!=null?(snap.geometryStatus?'优化步 ':'MD 步 ')+step:'';
  $('traj-src').textContent=name+' · '+trajectory.atoms+' 原子'+(step!=null?(snap.geometryStatus?' · 优化步 ':' · MD 步 ')+step:'');
  $('trajectory-info').textContent='自动载入新帧 · 拖至最后一帧跟随计算';
  if(liveScene&&previewMeta===trajectory){$('demo-frame').max=frames-1;showPreviewPosition(currentFrame);}
  if(isNew&&source?.detected){refresh();if(page==='project')paintLibrary();}
  drawCursor();publishContext();
}
