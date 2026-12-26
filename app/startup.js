'use strict';
const assistantWidth=matchMedia('(min-width: 1440px)');
function defaultAssistant(){setAssistant(assistantWidth.matches);}
function setAssistant(open,save=false){
  $('layout').classList.toggle('collapsed',!open);
  $('ai-toggle').classList.toggle('active',open);
  $('ai-toggle').setAttribute('aria-expanded',String(open));
  if(save){
    assistantWidth.removeEventListener('change',defaultAssistant);
    try{localStorage.setItem('cp2k.assistant.open',open?'1':'0');}catch{}
  }
}
function showOpenMenu(open){
  show($('open-options'),open);
  $('open-menu').setAttribute('aria-expanded',String(open));
}
function setup(){
  if(!isPanel&&StudioBoot.automatic){
    assistantWidth.addEventListener('change',defaultAssistant);
    defaultAssistant();
  }else setAssistant(isPanel||StudioBoot.open);
  window.addEventListener('studio-resume',()=>resumeWatch?.());
  mountPlot();
  for(const b of all('[data-analysis]'))b.onclick=()=>go(b.dataset.analysis);
  queueInput=mountInputPreview();
  mountLibrary();
  mountDocks();
  mountDiscovery();
  const {bg,dark,glow}=StudioAppearance.stageTheme();
  view=MoleculeViewer.create($('canvas'),{dark,background:bg,
    onOrientation:name=>{liveAxis=name;if(liveScene)markAxis(name);},
    onPick:selection=>{
    if(liveScene)inspectSelection(selection);
    const {atoms,distance}=selection,m=$('measure');
    m.textContent=atoms.length>2?'已选 '+atoms.length+' 个原子':atoms.map(a=>a.symbol+a.index).join(' – ')+(distance!=null?'   '+val(distance,3)+' Å':'');show(m,!!atoms.length);
  }});
  view.setBackground(bg,dark,glow);
  mountModelTools();mountStudioTools();mountAgentTools();mountRunSetup();StudioRecovery.mount();
  const observer=new ResizeObserver(([{target}])=>{
    // Page changes already paint the graph after moving it. A following resize
    // notification for that same size must not build the SVG a second time.
    const w=target.clientWidth,h=target.clientHeight;
    if(!w||!h)return;
    const svg=target.querySelector(':scope > svg');
    if(svg&&+svg.getAttribute('width')===w&&+svg.getAttribute('height')===h)return;
    plot();
  });observer.observe($('plot'));
  $('quantity').onchange=e=>CPPlots.choose(e.target.value);
  $('style').onchange=e=>view.setStyle(e.target.value);
  on('view-grid',()=>togglePlane('view-grid',view));
  $('frame').oninput=e=>{pause();setFrame(+e.target.value);};
  on('reset-view',()=>view.reset());on('zoom-in',()=>view.zoom(1.2));on('zoom-out',()=>view.zoom(1/1.2));
  on('play',()=>StudioTimeline.play(false));
  on('back-frame',()=>{pause();setFrame(currentFrame-1);});on('next-frame',()=>{pause();setFrame(currentFrame+1);});
  mountEclipse();
  mountRenderExport();
  StudioWorkbench.mount();
  StudioPanes.mount();
  const toggleView=(card,route)=>$(card).classList.contains('wb-max')?StudioWorkbench.exitMax():go(page===route?'overview':route);
  on('graph-full',()=>toggleView('graph-card','output'));
  on('log-full',()=>go(page==='output'?'overview':'output'));
  on('view-full',()=>toggleView('view-card','structure'));
  on('refresh-jobs',loadJobs);on('dismiss',()=>$('dialog').close());
  on('copy-log',async()=>{await navigator.clipboard.writeText(logText.trimEnd().split(/\r?\n/).slice(-280).join('\n'));toast('日志片段已复制。');});
  on('open-menu',()=>showOpenMenu($('open-options').classList.contains('hide')));
  on('ai-toggle',()=>setAssistant($('layout').classList.contains('collapsed'),true));
  on('structure-timeline',()=>StudioTimeline.open());
  on('structure-render',()=>StudioRender.open());
  on('open-graphs',()=>StudioGraphs.open());
  on('open-trajectory-analysis',()=>openTrajectoryAnalysis());
  on('open-compare',()=>StudioGraphs.compare());
  on('range-btn',()=>{
    const opts=source.opts||{};
    modal('监控范围',`<label class="field"><span>起始基准步 · 首个新步的前一步</span><input id="start-step" type="number" min="0" value="${esc(opts.startStep)}" placeholder="从首个 MD 步自动识别"></label>
      <label class="field"><span>本段计划步数</span><input id="step-count" type="number" min="1" value="${esc(opts.totalSteps)}" placeholder="跟随日志，或手动指定"></label>
      <p class="note">设置只影响数据显示。剩余时间根据最近最多五个核步的耗时中位数估算。</p>`,
      [['取消'],['更新',async()=>{
        const range={startStep:$('start-step').value,totalSteps:$('step-count').value};
        if(!['start-step','step-count'].every(id=>$(id).checkValidity()))throw new Error('请检查步数。');
        await observe(source,range,true);go('output');
      },true]]);
  });
  for(const b of all('[data-page]'))b.onclick=wrap(()=>go(b.dataset.page==='overview'?lastAnalysis:b.dataset.page));
  for(const b of all('[data-preview]'))b.onclick=()=>{
    const model=sceneViewer();if(!model)return;
    if(b.dataset.preview==='iso')model.reset();
    else model.setView(b.dataset.preview);
  };
  document.addEventListener('click',wrap(async e=>{
    if(!e.target.closest('#open-menu'))showOpenMenu(false);
    const act=e.target.closest('[data-action]')?.dataset.action;if(!act)return;
    if(act==='identify')return identifyFolder();
    if(act==='project-choice')return projectChoice();
    if(act==='sample')return loadSample(e.target.closest('#sample-tile')?previewFrame:0);
    if(act==='active-structure')return go('structure');
    if(act==='new')return newCalculation();
    if(act==='ai-settings'){if(isPanel)return api.broadcast({type:'openAI'});settingsTab='ai';return go('settings');}
    if(act==='csv')return csv();
    if(act==='visual'){
      return modal('使用外部程序打开文件','选择程序后，可打开 DCD、PDB、CUBE、XYZ 等结构或轨迹文件。',[['取消'],['VMD',()=>launchViewer('vmd',null)],['OVITO',()=>launchViewer('ovito',null),true]]);
    }
    if(['vmd','ovito'].includes(act))return launchViewer(act,trajectory?.file);
    if(['all','project','folder','table'].includes(act))return importFiles(act);
    if(act?.startsWith('open-'))return importFiles(act==='open-trajectory'?'data':act.slice(5));
  }));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')showOpenMenu(false);
    if(e.ctrlKey&&e.key.toLowerCase()==='s'){e.preventDefault();$(page==='input'?'save-input':'save-project').click();}
    if(e.ctrlKey&&e.key.toLowerCase()==='o'){e.preventDefault();wrap(importFiles)(e.shiftKey?'folder':'all');}
    if(e.ctrlKey&&e.key.toLowerCase()==='n'&&!$('dialog').open){e.preventDefault();newCalculation();}
  });
  window.addEventListener('beforeunload',ev=>{
    if(isPanel){if(panelRoute==='input'&&!taskDocument()){rememberRaw();api.broadcast({type:'draft',draft,forRoute:'input'});}return;}
    if(draft.dirty){ev.preventDefault();ev.returnValue=false;
      modal('关闭工作台？','当前输入草稿尚未保存。已启动的后台任务会继续运行。',[['取消'],['放弃草稿并关闭',()=>{draft.dirty=false;window.close();},true]]);}
  });
}
window.addEventListener('error',e=>{
  if(!/^ResizeObserver loop/.test(e.message))toast('界面出错 · '+e.message,7000);
});
wrap(async()=>{
  // Read the two startup values together. Remote history, chat history and the
  // sample preview are deliberately allowed to continue after the first frame.
  const shell=new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  const [initialSettings,initial]=await Promise.all([api.init(),api.getWindow()]);
  settings=initialSettings;isPanel=!!initial;
  $('brand-version').textContent=settings.version;
  $('brand').title='CP2K Studio '+settings.version;
  document.title='CP2K Studio '+settings.version;
  if(!isPanel)await shell;
  StudioAppearance.apply();setup();
  const remoteReady=Promise.resolve(StudioRemote.mount()).catch(e=>toast(displayError(e),5000));
  welcome();updateModel();clearContext();mountPanels(initial);
  if(!isPanel){
    if(api.board){
      show($('board-current'),true);
      on('board-current',()=>StudioBoard.current());
    }
    go('project');
  }
  document.body.dataset.ready='yes';
  StudioAppearance.syncFinish();
  setTimeout(()=>Promise.resolve(mountChatHistory()).catch(e=>console.error(e)),0);

  if(!isPanel)requestIdleCallback(()=>{if(!document.hidden)StudioModeling.prepare();});
  void remoteReady;
})();
