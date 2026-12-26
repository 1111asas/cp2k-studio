'use strict';
let isPanel=false,panelRoute='',locked=false,frameKey='',peerCount=0,cursorStep=null,lastDoc='',draftBaseId='',editsFromRemote=false,draftTimer;
const names={structure:'结构与轨迹',log:'计算日志',output:'计算曲线',overview:'综合视图',input:'计算设置',ai:'AI 助手'};
function docIdentity(){return (source?.file||source?.project||'')+'|'+(trajectory?.file||'')+'|'+(activeStructure?.segment??0);}
function captureContext(route,light=false){
  const pack={route,identity:docIdentity(),title:names[route]+' · '+(source?.project||project.title),source,snap,logText,chartKey,currentFrame};
  if(source?.file&&!source.example&&snap.series)pack.snap=CPMonitor.pack(snap);
  if(route==='ai'||!route){pack.chatStructure=assistantStructure();pack.chatTarget=window.StudioChat?.target?.();}
  if(!light && !['ai','input'].includes(route))pack.trajectory=trajectory;
  if(route==='input'||route==='ai'){rememberRaw();pack.draft=draft;pack.group=group;pack.baseId=draftBaseId;}
  if(route==='input'&&taskBinding())pack.taskInput={name:taskBinding().doc.name,text:taskBinding().doc.base,show:!!taskDocument()};
  return pack;
}
async function pop(route){
  if(route==='project')return api.newWorkspace();
  if(route==='tables')return toast('可通过“工程”右上角打开另一个工作空间。');
  const panel=captureContext(route);await api.popup(panel);peerCount++;
}
function publishContext(light=false){
  if(isPanel||!peerCount)return;
  api.broadcast({...captureContext('',light),type:'context',light});
}
function draftSignal(){
  if(editsFromRemote||(!isPanel&&!peerCount)||isPanel&&panelRoute!=='input')return;
  clearTimeout(draftTimer);
  draftTimer=setTimeout(()=>{
    const current=group===rawGroup&&draft.rawChanged?{...draft,base:$('raw').value,config:CPInputs.parse($('raw').value),rawChanged:false}:draft;
    const serialized=JSON.stringify(current);
    if(lastDoc===serialized)return;lastDoc=serialized;
    api.broadcast({type:'draft',draft:current,forRoute:'input'});
  },175);
}
function applyDraft(data){
  if(JSON.stringify(data.draft)===lastDoc)return;
  const binding=taskBinding(),follow=!!taskDocument();
  editsFromRemote=true;draft=data.draft;if(follow)binding.selectedFor=draft;lastDoc=JSON.stringify(draft);if(page==='input')paintEditor();editsFromRemote=false;
}
function loadContext(ctx,first){
  if(locked && !first)return;
  const previous=frameKey;frameKey=ctx.identity;
  source=ctx.source;snap=CPMonitor.unpack(ctx.snap);logText=ctx.logText;
  if(panelRoute==='ai'){
    window.detachedChatStructure=ctx.chatStructure||null;
    window.detachedChatTarget=ctx.chatTarget;
    window.StudioChat?.refreshWorkspace?.();
  }
  if(first||previous!==frameKey)chartKey=ctx.chartKey;
  if(!ctx.light && panelRoute!=='input'&&panelRoute!=='ai'){
    const tr=ctx.trajectory;
    if(tr){
      if(first||previous!==frameKey||!trajectory||tr.frames!==trajectory.frames){
        loadXYZ(tr.raw,tr.name,tr.file,tr.example,tr.display);
        if(tr.indexed){
          trajectory=tr;currentFrame=-1;$('frame').max=tr.frames-1;for(const id of ['frame','play','back-frame','next-frame'])$(id).disabled=false;
        }
      }
      setFrame(ctx.currentFrame||0,true);
    }else clearXYZ();
  }
  if(ctx.draft && first){
    draft=ctx.draft;group=ctx.group||'任务';lastDoc=JSON.stringify(draft);
    if(ctx.taskInput){rememberTaskInput(source?.detected,ctx.taskInput);if(!ctx.taskInput.show&&taskBinding())taskBinding().selectedFor=null;}
  }
  $('panel-title').textContent=names[panelRoute]+'  /  '+(panelRoute==='input'?displayedInput().config.project:panelRoute==='structure'?trajectory?.name||'未加载结构':source?.project||'工作空间');
  refresh();
}
function drawCursor(){
  if(typeof window!=='undefined'&&window.StudioRenderGate?.defer('plot-cursor',drawCursor))return;
  const svg=$('plot')?.querySelector('svg');if(!svg||!queryData||!['MD 步','优化步','构型编号'].includes(queryData.xlabel))return;
  const step=queryData.xlabel==='构型编号'&&trajectory?.example?currentFrame+1:trajectory?.steps?.[currentFrame]??cursorStep;
  svg.querySelector('.step-cursor')?.remove();
  if(step==null)return;
  const i=queryData.data.findIndex(d=>d.x===step);if(i<0)return;
  const [x,y]=queryData.pts[i];
  svg.insertAdjacentHTML('beforeend',`<g class="step-cursor"><path d="M${x} 9 V${$('plot').clientHeight-31}" stroke="#7dced0" stroke-dasharray="3 4"/><circle cx="${x}" cy="${y}" r="4" fill="#7dced0" stroke="#202226" stroke-width="1.6"/></g>`);
}
function syncFrame(){
  if(locked||!trajectory)return;
  if(!isPanel&&!peerCount)return;
  api.broadcast({type:'frame',identity:docIdentity(),index:currentFrame,step:trajectory.steps?.[currentFrame]});
}
function selectStep(step,broadcast=true){
  cursorStep=step;
  const i=trajectory?.steps?.indexOf(step)??-1;
  if(i>=0&&trajectory.steps.lastIndexOf(step)!==i){if(broadcast)toast('轨迹中步号重复，请按帧号定位。');return;}
  if(i>=0){pause();setFrame(i,true);}
  else if(trajectory&&broadcast)toast('轨迹中没有第 '+step+' 步的精确帧，保留当前画面。');
  const row=all('#log .num').find(el=>new RegExp('(?:^\\s*|Step number\\s+)'+step+'(?:\\s|$)').test(el.nextElementSibling.textContent));
  for(const m of all('#log .located'))m.classList.remove('located');
  if(row){row.nextElementSibling.classList.add('located');$('log').scrollTop=row.offsetTop-$('log').offsetTop-20;}
  drawCursor();if(broadcast&&!locked)api.broadcast({type:'step',identity:docIdentity(),step});
}
function mountPanels(initial){
  api.listen(wrap(async data=>{
    if(data.type==='window-visibility'){window.StudioRenderGate?.setNativeHidden(!!data.hidden);window.StudioBoard?.hidden(!!data.hidden);return;}
    if(data.type==='job-started'&&!isPanel){const job=await api.recent(data.job.file,'log');return observe(job,{startStep:job.startStep,totalSteps:job.totalSteps});}
    if(data.type==='closed'){if(data.route==='inspection')return;peerCount=Math.max(0,peerCount-1);return;}
    if(data.type==='dock'){if(data.route==='ai'){$('layout').classList.remove('collapsed');$('ai-toggle').classList.add('active');return;}
      return go(data.route==='log'?'output':data.route);}
    if(data.type==='openAI') {settingsTab='ai';go('settings');return;}
    if(data.type==='draft'){applyDraft(data);if(!isPanel)api.broadcast(data);return;}
    if(data.type==='context'&&isPanel){if(panelRoute!=='input')loadContext(data);return;}
    if(data.type==='resync'&&!isPanel)return publishContext();
    if(locked||data.identity!==(isPanel?frameKey:docIdentity()))return;
    if(data.type==='frame'&&trajectory&&data.index!==currentFrame)setFrame(data.index,true);
    if(data.type==='step')selectStep(data.step,false);
    if(!isPanel&&['frame','step'].includes(data.type))api.broadcast(data);
  }));
  on('pop-current',()=>pop(page));
  for(const b of all('[data-pop]'))b.onclick=wrap(()=>pop(b.dataset.pop));
  if(!initial)return;
  panelRoute=initial.route;document.body.classList.add('detached','panel-'+panelRoute);
  show($('panel-bar'),true);show($('pin-panel'),panelRoute!=='input');
  on('pin-panel',()=>{
    locked=!locked;$('pin-panel').innerHTML=icon(locked?'lock-keyhole':'link-2')+(locked?'已锁定数据':'跟随主窗口');
    $('pin-panel').classList.toggle('active',locked);icons();
    if(!locked)api.broadcast({type:'resync'});
  });
  on('dock',async()=>{if(panelRoute==='input'&&!taskDocument()){rememberRaw();api.broadcast({type:'draft',draft,forRoute:'input'});}await api.dock();});
  loadContext(initial,true);
  go(panelRoute==='log'?'output':panelRoute==='ai'?'overview':panelRoute);
}

