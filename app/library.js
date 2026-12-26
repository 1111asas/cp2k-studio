'use strict';
let project={title:'工作空间',files:[]}, recentTab=false, exampleCache, samplePreview, sheet=null, activeStructure=null, currentTablePage=0;
const fileTypes={data:['box','结构 / 数据'],table:['table-2','数值表'],log:['chart-no-axes-combined','计算输出'],input:['file-code-2','输入文件'],project:['folder','工程']};
function addRecords(items){
  for(const rec of items){
    const prior=project.files.find(r=>r.file===rec.file);
    if(prior){Object.assign(prior,rec);delete prior.missing;}else project.files.push(rec);
  }
  recentTab=false;paintLibrary();
}
const emptyProject=$('file-list').innerHTML;
function paintLibrary(){
  show($('v3-draft'),!!draft.dirty);
  window.StudioChat?.refreshWorkspace?.();
  $('project-name').textContent=project.title;
  show($('start-tiles'),true);
  $('project-path').textContent=project.remoteDir||project.path||'本地工作空间  ·  '+project.files.length+' 个文件';
  $('file-tab').classList.toggle('active',!recentTab);$('recent-tab').classList.toggle('active',recentTab);
  const list=recentTab?(settings.recent||[]).map(p=>({kind:'project',file:p,name:p.split(/[\\/]/).pop()})):project.files;
  const live=!!trajectory&&!trajectory.example&&(project.files.some(f=>f.file===trajectory.file)||!project.files.length&&!!source?.detected);
  $('project').classList.toggle('has-files',project.files.length>0&&!live);
  if(page==='project')mountScene(live);
  if(project.files.length&&!live)pausePreview();
  $('project-path').title=project.remoteDir||project.path||'';
  $('project-name').title=project.title;
  $('file-list').classList.toggle('is-empty',!list.length);
  $('file-list').innerHTML=list.length?list.map((r,i)=>{
    const [glyph,type]=fileTypes[r.kind]||fileTypes.data;
    return `<div class="file-row"><button class="file-icon" data-file="${i}" aria-label="打开">${icon(glyph)}</button><button class="file-name" title="${esc(r.remotePath||r.file)}" data-file="${i}"><b>${esc(r.name)}</b><small title="${esc(r.remotePath||r.file)}">${esc(r.remotePath||r.file)}</small></button><span class="file-kind">${esc(r.missing?'路径缺失':type)}</span>
    <button class="link" data-file="${i}">${r.missing?'重新定位':'打开'}</button>
    ${recentTab?'':`<button class="icon" title="在资源管理器中显示" data-reveal="${i}">${icon('folder-open')}</button><button class="icon" title="从列表移除，保留原文件" data-remove="${i}">${icon('x')}</button>`}</div>`;
  }).join(''):recentTab
    ? `<div class="drop-area"><div class="empty-graphic">${icon('history')}</div><h2>暂无最近工程</h2></div>`
    : emptyProject;
  for(const b of all('[data-file]'))b.onclick=wrap(async()=>{
    const r=list[+b.dataset.file];
    if(r.missing){
      const [rebound]=StudioRemote.validFile(r)?await StudioRemote.pick(r.kind):await api.files('all');if(!rebound)return;
      Object.assign(r,{remotePath:undefined,remoteId:undefined},rebound,{missing:false});paintLibrary();
    }
    await openRecord(r);
  });
  for(const b of all('[data-reveal]')){
    const r=list[+b.dataset.reveal],remote=StudioRemote.validFile(r);
    if(remote)b.title='打开服务器目录';
    b.onclick=wrap(()=>remote?StudioRemote.browse({path:remote.slice(0,remote.lastIndexOf('/'))||'/'}):api.reveal(r.file));
  }
  for(const b of all('[data-remove]'))b.onclick=()=>{project.files.splice(+b.dataset.remove,1);paintLibrary();};
  icons();
}
function clearContext(){
  watchId++;clearXYZ();activeStructure=null;source=null;sheet=null;snap=CPMonitor.create().snapshot();
  logText='';chartKey='energy';refresh();paintTable();
}
async function openProject(file,rec,direct=false){
  window.StudioTasks?.assertCanSwitch?.();
  const loaded=rec?.remotePath?await StudioRemote.readProject(rec):await api.readProject(file);
  const apply=async()=>{
    const next={title:loaded.title,files:loaded.files,path:loaded.path,remoteId:loaded.remoteId,remotePath:loaded.remotePath,remoteDir:loaded.remoteDir};
    window.StudioTasks?.assertCanSwitch?.();
    window.StudioModeling?.restore(loaded.models,next);
    await window.StudioTasks?.importDefinition?.(loaded.workflow,next);
    project=next;
    clearContext();recentTab=false;settings=await api.init();
    draft={base:loaded.draft||CPInputs.template,config:CPInputs.parse(loaded.draft||CPInputs.template),dirty:false,
      guided:!!loaded.guided,name:loaded.title,dir:loaded.path.replace(/[\\/][^\\/]+$/,'')};
    group='任务';go('project');paintLibrary();
    const n=loaded.files.filter(r=>r.missing).length;if(n)toast('有 '+n+' 个文件路径失效，点击“重新定位”可修复。');
  };
  if(!direct&&(draft.dirty||project.files.length))modal('打开另一份工程？','会替换当前工作空间，请先保存需要的草稿和文件关联。',[['取消'],['打开',apply,true]]);else await apply();
}
async function saveProject(local=false,direct){
  const result=prepared(false);
  const target=draft.newStandalone&&!direct?{title:draft.config.project||draft.name,files:[]}:project;
  const owner=project;
  const data={...target,draft:result.text,models:window.StudioModeling?.archive(),guided:!!draft.guided};
  data.workflow=await window.StudioTasks?.exportDefinition?.();
  if(data.workflow)data.workflow=await api.cleanWorkflow(data.workflow);
  if(project!==owner)throw Error('工程已切换，请重新保存。');
  if(local!==true&&StudioRemote.active())return StudioRemote.saveProjectFile(data,direct);
  if(direct){data.saveTo=direct.path;data.overwrite=direct.overwrite===true;}
  if(target.remotePath)data.path=undefined;
  const file=await api.saveProject(data);
  if(file&&project===owner){project={...target,path:file,remoteId:undefined,remotePath:undefined,remoteDir:undefined};window.CPWorkflow?.transfer(owner,project);window.StudioModeling?.transfer(owner,project);draft.newStandalone=false;settings=await api.init();draft.dirty=false;paintLibrary();toast('工程已保存。输入草稿已嵌入，数据以相对路径引用。');}
  return file;
}
async function importFiles(kind,paths,local=false){
  const remote=!paths&&!local&&StudioRemote.active();
  const entries=remote?await StudioRemote.pick(kind):await api.files(kind,paths);
  return importRecords(entries,kind,paths);
}
async function importRecords(entries,kind,paths,direct=false){
  if(!entries.length){if(paths?.length)toast('未找到支持的文件。');return;}
  const documents=entries.filter(r=>r.kind!=='project');
  if(!documents.length)return openProject(entries[0].file,entries[0],direct);
  if(direct&&documents.length===1&&kind!=='folder'&&documents[0].kind==='input'){
    const rec=documents[0],file=await api.openPath(rec);addRecords(documents);return switchDraft({...rec,...file});
  }
  addRecords(documents);
  if(!(direct&&source?.file&&documents[0].kind==='data')&&documents.length===1&&kind!=='folder')return openRecord(project.files.find(it=>it.file===documents[0].file));
  go('project');toast('已加入 '+documents.length+' 个文件，选择文件即可查看。');
}
async function openRecord(rec){
  if(rec.kind==='project')return openProject(rec.file,rec);
  const file=await api.openPath(rec);
  if(rec.kind==='input')return offerInput({...rec,...file});
  if(rec.kind==='log'){sheet=null;paintTable();return observe(file);}
  const opts=rec.options||{};
  let result;
  try {result=CPData.read(file.text,{name:file.name,...opts,format:rec.kind==='table'?'table':opts.format});}
  catch(e){
    if(CPData.detect(file.text,{name:file.name})==='lammps')return chooseAtomStyle(rec,displayError(e));
    throw e;
  }
  if(result.kind==='table'){
    rec.kind='table';sheet={file,rec,data:result};currentTablePage=0;paintTable();go('tables');return;
  }
  function useData(link){
    if(!link){watchId++;source={project:file.name};snap=CPMonitor.create().snapshot();logText='';chartKey='energy';}
    if(link&&source?.detected)source.detected.origin='手动关联';
    activeStructure={file,rec,result,segment:0};
    renderStructure();refresh();go('structure');publishContext();
  }
  if(source?.file&&!source.example){
    modal('如何查看这份结构？','当前正在跟踪 '+esc(source.name)+'。若轨迹来自该计算，可以按核步关联。选择独立查看会在当前视图中结束日志跟踪。',[['取消'],['独立查看',()=>useData(false)],['与日志关联',()=>useData(true),true]]);
  }else useData(false);
}
function chooseAtomStyle(rec,message=''){
  modal('LAMMPS 原子设置',`<p class="note">${esc(message)}</p><label class="field"><span>Atoms 格式</span><select id="atom-style">${options(['atomic','charge','full'],rec.options?.atomStyle||'atomic')}</select></label>
    <label class="field"><span>类型对应的元素 · 例如 1=O, 2=H</span><input id="type-map" value="${esc(Object.entries(rec.options?.typeMap||{}).map(p=>p.join('=')).join(', '))}"></label>`,
    [['取消'],['应用',async()=>{
      const map={};for(const part of $('type-map').value.split(/[,，]/).filter(v=>v.trim())){
        const m=/^\s*(\d+)\s*=\s*([A-Z][a-z]?)\s*$/.exec(part);if(!m)throw Error('请填写 1=O, 2=H 这样的映射。');map[m[1]]=m[2];
      }
      rec.options={atomStyle:$('atom-style').value,typeMap:map};await openRecord(rec);
    },true]]);
}
function renderStructure(){
  const {file,result,segment,rec}=activeStructure;
  const xyz=result.segments?.[segment]?.xyz||result.xyz;
  loadXYZ(xyz,file.name,file.file,false,{cell:result.cell,vectors:result.segments?.[segment]?.vectors||result.vectors,
    frameVectors:result.frameVectors?.slice((result.segments?.[segment]?.firstFrame||1)-1),origin:result.origin,
    periodic:result.segments?.[segment]?.periodic??result.periodic??'',wrap:false});
  if(file.indexed){
    Object.assign(trajectory,{indexed:true,frames:file.frames,steps:file.steps});$('frame').max=file.frames-1;
    for(const id of ['frame','play','next-frame','back-frame'])$(id).disabled=file.frames<2;setFrame(0,true);
  }
  const warnings=result.warnings||[];const pieces=[];
  if(result.segments?.length>1)pieces.push(`<select id="segment" class="compact">${result.segments.map((s,i)=>`<option value="${i}" ${i===segment?'selected':''}>分段 ${i+1} · ${s.frames} 帧</option>`).join('')}</select>`);
  if(result.format==='lammps')pieces.push('<button class="link" id="type-settings">类型映射</button>');
  if(result.cell)pieces.push('晶胞 '+result.cell.map(n=>val(n,3)).join(' × ')+' Å');
  if(file.indexed)pieces.push('逐帧读取 · '+file.frames+' 帧');
  if(warnings.length)pieces.push(`<span class="data-warning">${esc(warnings.join(' '))}</span>`);
  $('trajectory-info').innerHTML=pieces.join('　');if($('type-settings'))on('type-settings',()=>chooseAtomStyle(rec));
  if($('segment'))$('segment').onchange=()=>{activeStructure.segment=+$('segment').value;renderStructure();publishContext();};
}
function sheetSeries(){
  if(!sheet)return [];
  return CPData.series(sheet.data,+$('x-col').value,+$('y-col').value);
}
function updateTable(){
  if(!sheet||!sheet.data.numericColumns.length)return;
  const col=+$('x-col').value,y=+$('y-col').value;
  sheet.rec.options={...sheet.rec.options,xCol:col,yCol:y};
  const values=sheetSeries();
  const stride=Math.max(1,Math.ceil(values.length/3500));
  sheet.points=values.filter((_,i)=>i%stride===0||i===values.length-1);
  sheet.xLabel=col===-1?'行号':sheet.data.columns[col];sheet.yLabel=sheet.data.columns[y];
  $('table-desc').textContent=sheet.data.rows.length+' 行 · '+sheet.data.columns.length+' 列 · '+values.length+' 有效点'+(stride>1?' · 曲线抽样显示':'')+'   '+sheet.data.warnings.join(' ');
  plot();
}
function tablePreview(){
  if(!sheet)return;
  const t=sheet.data,start=currentTablePage*100;
  const rows=t.rows.slice(start,start+100);
  $('table-content').innerHTML=`<div class="table-scroll"><table><thead><tr><th>#</th>${t.columns.map(c=>'<th>'+esc(c)+'</th>').join('')}</tr></thead><tbody>${rows.map((row,i)=>`<tr><td>${start+i+1}</td>${row.map(v=>'<td title="'+esc(v)+'">'+esc(typeof v==='number'?Number(v.toPrecision(13)):v)+'</td>').join('')}</tr>`).join('')}</tbody></table></div><div class="table-footer"><button id="prev-rows" class="link" ${!start?'disabled':''}>上一页</button>${start+1}–${start+rows.length} / ${t.rows.length}<button id="next-rows" class="link" ${start+100>=t.rows.length?'disabled':''}>下一页</button></div>`;
  on('prev-rows',()=>{currentTablePage--;tablePreview();});on('next-rows',()=>{currentTablePage++;tablePreview();});
}
function paintTable(){
  show($('table-tools'),!!sheet);show($('table-graph'),!!sheet);show($('remap'),!!sheet);
  $('table-title').textContent=sheet?.file.name||'数据表';
  if(!sheet){$('table-desc').textContent='打开 CSV、TSV、DAT、COLVAR 或 HILLS 文件';$('table-content').innerHTML='<div class="card empty">选择文件即可预览、映射列和作图。</div>';return;}
  const d=sheet.data,n=d.numericColumns,o=sheet.rec.options||{};
  const opts=n.map(i=>`<option value="${i}">${esc(d.columns[i])}</option>`).join('');
  $('x-col').innerHTML='<option value="-1">行号</option>'+opts;$('y-col').innerHTML=opts;
  $('x-col').value=n.includes(o.xCol)||o.xCol===-1?o.xCol:n.length>1?n[0]:-1;
  $('y-col').value=n.includes(o.yCol)?o.yCol:n[1]??n[0];
  if(!n.length){$('table-desc').textContent=d.warnings.join(' ');show($('table-graph'),false);show($('table-tools'),false);}
  tablePreview();updateTable();
}
function remap(){
  const {file,rec}=sheet,o=rec.options||{};
  modal('列与分隔符',`<label class="field"><span>分隔符</span><select id="data-delim">${options([{value:'auto',label:'自动识别'},{value:'comma',label:'逗号'},{value:'tab',label:'制表符'},{value:'whitespace',label:'连续空白'},{value:';',label:'分号'}],o.delimiter||'auto')}</select></label>
  <label class="field"><span>表头</span><select id="data-header">${options([{value:'auto',label:'自动识别'},{value:'yes',label:'首行为表头'},{value:'no',label:'没有表头'}],o.header==null?'auto':o.header?'yes':'no')}</select></label>
  <label class="field"><span>列名和单位，逗号分隔 · 留空自动读取</span><input id="data-names" placeholder="时间 (fs), 能量 (Ha)" value="${esc(o.columns?.join(', '))}"></label>
  <pre class="source-preview">${esc(file.text.slice(0,1500).split(/\r?\n/).slice(0,4).join('\n'))}</pre>`,
  [['取消'],['应用',()=>{
    const h=$('data-header').value,cols=$('data-names').value.trim();
    const opts={delimiter:$('data-delim').value,header:h==='auto'?undefined:h==='yes',columns:cols?cols.split(/[,，]/).map(x=>x.trim()):undefined};
    const data=CPData.read(file.text,{name:file.name,format:'table',...opts});
    rec.options=opts;sheet.data=data;currentTablePage=0;paintTable();
  },true]]);
}
function mountLibrary(){
  on('file-tab',()=>{recentTab=false;paintLibrary();});on('recent-tab',()=>{recentTab=true;paintLibrary();});
  on('save-project',saveProject);
  on('rename-project',()=>modal('重命名工程',`<label class="field"><span>工程名称</span><input id="new-project-name" value="${esc(project.title)}"></label>`,
    [['取消'],['确定',()=>{const name=$('new-project-name').value.trim();if(!name)throw Error('请输入名称');project.title=name;paintLibrary();$('crumb').textContent=name;},true]]));
  $('x-col').onchange=$('y-col').onchange=updateTable;on('remap',remap);
  on('table-csv',async()=>{
    const title=[sheet.xLabel,sheet.yLabel].map(x=>'"'+x.replaceAll('"','""')+'"').join(',');
    await api.save('curve.csv','\uFEFF'+title+'\r\n'+sheetSeries().map(p=>p.x+','+p.y).join('\r\n'));
  });
  on('use-structure',()=>api.browserPreview?legacyStructureDraft():openStructureSetup('current'));
  async function legacyStructureDraft(){
    if(!trajectory)return toast('先打开一份结构或轨迹。');
    const xyz=trajectory.indexed?CPData.read(await api.xyzFrame(trajectory.file,currentFrame),{name:trajectory.name}).xyz:trajectory.raw;
    const r=trajectory.example?exampleCache.sample:activeStructure?.result||{};
    const result=StructureInput.build({xyz,frame:trajectory.indexed?0:currentFrame,cell:r.cell,vectors:r.vectors,periodic:r.periodic,template:CPInputs.structureTemplate});
    modal('从当前帧新建输入',`<p>使用 ${esc(trajectory.name)} 第 ${currentFrame+1} 帧的原始坐标和原子顺序。将替换当前编辑草稿。</p><div class="flash warn">${esc(result.warnings.join('\n')||'运行前请核对晶胞、基组、赝势和边界。')}</div>`,[['取消'],['建立草稿',()=>{
      switchDraft({name:trajectory.name+' · 新草稿',text:result.text});draft.dirty=true;group=rawGroup;paintEditor();
    },true]]);
  }
  document.addEventListener('dragover',e=>{e.preventDefault();if(!isPanel)document.body.classList.add('dragging');});
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('dragging');});
  document.addEventListener('drop',wrap(async e=>{
    e.preventDefault();document.body.classList.remove('dragging');if(isPanel)return;
    const files=api.dropped(Array.from(e.dataTransfer.files));if(files.length)await importFiles('all',files);
  }));
  paintLibrary();paintTable();
}
// The project preview is a separate display of the bundled trajectory. It never
// replaces an open calculation, or the input draft, until the user opens analysis.
let previewFrame=0,previewTimer=null,previewMeta,sampleMeta,liveScene=false;
let sampleStyle='ball',sampleGrid=true,sampleIndex=0,sampleAxis=null,liveAxis=null;
const sceneViewer=()=>liveScene?view:samplePreview;
function markAxis(name){
  for(const b of all('[data-preview]:not([data-preview="iso"])'))b.setAttribute('aria-pressed',String(b.dataset.preview===name));
}
function releaseScene(){
  if(!liveScene)return;
  $('canvas-wrap').prepend($('canvas'));liveScene=false;
}
let tickWidth=0,tickUnit=0;
function drawPreviewTicks(){
  const ticks=CPTimeline.frameTicks(previewMeta?.frames,tickWidth,tickUnit);
  $('tick-labels').replaceChildren(...ticks.map(({frame,left})=>{
    const label=document.createElement('span');
    label.style.left=left+'px';label.textContent=frame;return label;
  }));
}
function setPreviewLength(frames){
  const slider=$('demo-frame');
  if(slider.max===String(frames-1))return;
  slider.max=frames-1;
  slider.disabled=$('demo-play').disabled=frames<2;
  drawPreviewTicks();
}
function mountScene(live){
  if(!sampleMeta)return;
  if(live!==liveScene)pausePreview();
  if(live){
    // Move the actual canvas. Large, indexed files stay in the original viewer.
    if(!liveScene)$('stage').prepend($('canvas'));
    liveScene=true;
  }else releaseScene();
  show($('mini-view'),!liveScene);
  previewMeta=liveScene?trajectory:sampleMeta;
  const {elements,atoms,frames}=previewMeta,{sample}=exampleCache;
  const name=liveScene?trajectory.name:sample.project;
  $('view-name').textContent=liveScene?name:sample.title||sample.project;
  $('view-name').title=$('view-name').textContent;
  $('view-origin').textContent=liveScene?'':'内置示例';
  $('demo-source').textContent=name;$('demo-source').title=name;
  $('meta-type').textContent=liveScene?'文件格式':'方法';
  $('demo-method').textContent=liveScene?(activeStructure?.result.format||'XYZ').toUpperCase():[sample.method||'CP2K',sample.runType].filter(Boolean).join(' · ');
  $('meta-length').textContent=liveScene||sample.completed==null?'轨迹帧数':'模拟步数';
  $('demo-steps').textContent=liveScene||sample.completed==null?frames+' 帧':sample.completed+' 步'+(sample.durationFs==null?'':'  /  '+sample.durationFs+' fs');
  $('demo-atoms').textContent=atoms;
  $('demo-style').value=liveScene?$('style').value:sampleStyle;
  $('demo-grid').setAttribute('aria-pressed',liveScene?$('view-grid').getAttribute('aria-pressed'):String(sampleGrid));
  $('stage-target').textContent=liveScene?'结构与轨迹':'打开分析';
  $('stage-action').dataset.action=liveScene?'active-structure':'sample';
  markAxis(liveScene?liveAxis:sampleAxis);
  inspectSelection(sceneViewer().getSelection());
  const list=$('demo-elements');list.replaceChildren();
  for(const a of elements){
    const row=list.insertRow(),name=row.insertCell(),dot=document.createElement('i');
    dot.style.backgroundColor=a.color;name.append(dot,a.symbol);
    row.insertCell().textContent=a.count;
    const fraction=atoms?100*a.count/atoms:0;
    row.style.setProperty('--share',fraction+'%');
    row.insertCell().textContent=fraction.toFixed(1)+'%';
  }
  setPreviewLength(frames);
  showPreviewPosition(liveScene?currentFrame:sampleIndex);
  sceneViewer().resize();
}
function pausePreview(){
  if(previewTimer===null)return;
  clearInterval(previewTimer);previewTimer=null;
  $('demo-play').title='播放轨迹';$('demo-play').innerHTML=icon('play');icons();
}
function seekPreview(index){
  if(!previewMeta)return;
  const frame=Math.max(0,Math.min(index,previewMeta.frames-1));
  if(liveScene){setFrame(frame);return;}
  sampleIndex=samplePreview.frame(frame);
  showPreviewPosition(sampleIndex);
}
function showPreviewPosition(index){
  const n=previewMeta.frames;previewFrame=index;
  $('demo-frame').value=previewFrame;
  $('transport').style.setProperty('--progress',(n>1?100*previewFrame/(n-1):0)+'%');
  $('demo-position').textContent=(previewFrame+1)+' / '+n+' 帧';
  $('demo-position').style.setProperty('--frame-pad',(String(n).length-String(previewFrame+1).length)+'ch');
  const step=previewMeta.steps?.[previewFrame],time=!liveScene&&previewMeta.comments?.[previewFrame]?.match(/\btime\s*=\s*([0-9.]+)/i)?.[1];
  $('demo-step').textContent=(step!=null?'MD '+step:'')+(time?'    '+Number(time).toFixed(1)+' fs':'');
  $('demo-first').disabled=$('demo-prev').disabled=previewFrame===0;
  $('demo-next').disabled=$('demo-last').disabled=previewFrame===n-1;
  $('demo-frame').setAttribute('aria-valuetext',$('demo-position').textContent+' '+$('demo-step').textContent);

  updateFrameCards();
}
function togglePlane(id,viewer){
  const button=$(id),value=button.getAttribute('aria-pressed')!=='true';
  viewer.setGrid(value);button.setAttribute('aria-pressed',String(value));
}
function inspectSelection({atoms,distance}){
  const el=$('preview-selection');
  if(atoms.length>2){el.textContent='已选 '+atoms.length+' 个原子';return;}
  if(!atoms.length){el.textContent='未选中原子';return;}
  el.replaceChildren();
  for(const a of atoms){
    const line=document.createElement('div');line.className='xyz-readout';
    const name=document.createElement('b');name.textContent=a.symbol+' '+a.index;line.append(name);
    for(const k of ['x','y','z']){
      const v=document.createElement('span');v.title=k.toUpperCase()+' / Å';v.textContent=a[k].toFixed(3);line.append(v);
    }
    el.append(line);
  }
  const readout=document.createElement('div');
  readout.textContent=distance!=null?'距离   '+distance.toFixed(4)+' Å':'显示坐标   X  /  Y  /  Z   (Å)';
  el.append(readout);
}
let previewLoading;
function ensurePreview(){
  if(isPanel||sampleMeta||previewLoading)return;
  previewLoading=Promise.resolve().then(previewExample).catch(e=>{previewLoading=null;toast(displayError(e));});
}
async function previewExample(){
  exampleCache=exampleCache||await api.loadSample();
  if(page!=='project'){previewLoading=null;return;}
  const {bg,dark,glow}=StudioAppearance.stageTheme();
  samplePreview=MoleculeViewer.create($('mini-view'),{dark,grid:true,background:bg,
    onPick:selection=>{if(!liveScene)inspectSelection(selection);},onOrientation:name=>{sampleAxis=name;if(!liveScene)markAxis(name);}
  });
  samplePreview.setBackground(bg,dark,glow);
  sampleMeta=samplePreview.load(exampleCache.xyz,{cell:exampleCache.sample.cell,periodic:exampleCache.sample.periodic,wrap:true});
  const slider=$('demo-frame');
  const ticks=new ResizeObserver(entries=>{
    for(const {target,contentRect} of entries){
      if(target===slider)tickWidth=contentRect.width;
      else tickUnit=contentRect.width;
    }
    drawPreviewTicks();
  });
  ticks.observe(slider);ticks.observe($('tick-unit'));
  slider.oninput=()=>{pausePreview();seekPreview(+slider.value);};
  for(const [action,index] of Object.entries({first:()=>0,prev:()=>previewFrame-1,next:()=>previewFrame+1,last:()=>previewMeta.frames-1})){
    on('demo-'+action,()=>{pausePreview();seekPreview(index());});
  }
  on('demo-play',()=>StudioTimeline.play(true));
  on('demo-grid',()=>{
    togglePlane('demo-grid',sceneViewer());
    const pressed=$('demo-grid').getAttribute('aria-pressed');
    if(liveScene)$('view-grid').setAttribute('aria-pressed',pressed);
    else sampleGrid=pressed==='true';
  });
  on('demo-fit',()=>sceneViewer().fit());
  on('demo-plus',()=>sceneViewer().zoom(1.2));on('demo-minus',()=>sceneViewer().zoom(1/1.2));
  $('demo-style').onchange=e=>{
    if(liveScene)$('style').value=e.target.value;else sampleStyle=e.target.value;
    sceneViewer().setStyle(e.target.value);
  };
  on('demo-focus',()=>{
    const expanded=$('project').classList.toggle('focus-view');
    const button=$('demo-focus');button.setAttribute('aria-pressed',String(expanded));
    button.innerHTML=icon(expanded?'minimize-2':'maximize-2')+'<span class="t">'+(expanded?'还原':'放大')+'</span>';button.title=expanded?'还原':'放大';icons();
  });
  if(page==='project')paintLibrary();
}
function mountDocks(){
  const handle=$('resize-ai'),layout=$('layout');
  function change(width){
    const next=Math.min(Math.max(255,width),Math.min(510,Math.floor(innerWidth*.37)));
    layout.style.setProperty('--dock-size',next+'px');
    handle.setAttribute('aria-valuenow',String(next));
  }
  handle.onpointerdown=e=>{if(e.button===0){handle.setPointerCapture(e.pointerId);e.preventDefault();}};
  handle.onpointermove=e=>{if(handle.hasPointerCapture(e.pointerId))change(innerWidth-e.clientX);};
  handle.ondblclick=()=>{layout.style.removeProperty('--dock-size');handle.removeAttribute('aria-valuenow');};
  handle.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();change($('ai').clientWidth+(e.key==='ArrowLeft'?12:-12));
  };
}
