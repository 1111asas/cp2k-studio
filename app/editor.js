'use strict';
let draft={config:CPInputs.defaults(),base:CPInputs.template,dirty:false},group='任务';
const rawGroup='输入文本';
const treeGroup='完整参数树',electronic=['模型与网格','基组与赝势','电子结构'],sectionLabels=['电子模型','基组与赝势','SCF 求解'];
let schemaCache,schemaWidget,schemaEpoch=0,schemaOrigin='bundle';
// Keep the validated input separate from the user's working draft. A new
// document starts in edit mode; returning to the task never writes the file.
const taskInputs=new WeakMap();
function rememberTaskInput(owner,file){
  if(!owner||!file?.text||taskInputs.has(owner))return;
  try{
    const doc={base:file.text,config:CPInputs.parse(file.text),name:file.name};
    taskInputs.set(owner,{doc,selectedFor:draft});
  }catch{owner.inputError='当前任务的输入无法解析';}
}
function taskBinding(){return source?.detected&&taskInputs.get(source.detected);}
function taskDocument(){
  const binding=taskBinding();
  return binding?.selectedFor===draft?binding.doc:null;
}
function displayedInput(){return taskDocument()||draft;}
function toggleTaskInput(follow){
  const binding=taskBinding();if(!binding)return;
  if(follow&&!taskDocument())rememberRaw();
  binding.selectedFor=follow?draft:null;
  group='任务';
}
on('toggle-task-input',()=>{toggleTaskInput(!taskDocument());go('input');});
async function paintSchema(){
  const host=$('schema-host'),epoch=++schemaEpoch;
  host.textContent='正在载入内核输入定义…';
  const xml=schemaCache||(await api.definition()).data;
  if(group!==treeGroup||epoch!==schemaEpoch)return;
  schemaCache=xml;
  const linked=taskDocument();
  schemaWidget=SchemaUI.mount(host,{xml,text:linked?.base??readDraft().text,readOnly:!!linked,
    origin:schemaOrigin,
    onImport:async source=>api.definition(source),
    onLoaded:(data,origin)=>{schemaCache=data;schemaOrigin=origin;},
    onApply:text=>{
      if(linked||taskDocument())return false;
      draft.base=text;draft.config=CPInputs.parse(text);
      draft.dirty=true;draft.rawChanged=false;editorHint();toast('已更新输入草稿。');return true;
    }});
}
function readDraft(){
  return CPInputs.render(draft.config,draft.base);
}
function rememberRaw(){
  if(taskDocument()||group!==rawGroup||!draft.rawChanged)return;
  draft.base=$('raw').value;
  draft.config=CPInputs.parse(draft.base);draft.rawChanged=false;
}
function switchDraft(file){
  group='任务';draft={config:file?CPInputs.parse(file.text):CPInputs.defaults(),base:file?.text??CPInputs.template,
    file:file?.file,name:file?.name,dir:file?.dir,remoteId:file?.remoteId,remotePath:file?.remotePath,dirty:false};
  go('input');
}
function offerInput(file){
  if(!draft.dirty)return switchDraft(file);
  modal('替换当前草稿？','当前参数尚未保存，继续会丢弃这份草稿。',[['取消'],['继续',()=>switchDraft(file),true]]);
}
function options(arr,value){
  const a=arr.map(x=>typeof x==='string'?{value:x,label:x}:x);
  if(value!=null&&!a.some(x=>x.value===value))a.unshift({value,label:value||'按原文保留'});
  return a.map(x=>`<option value="${esc(x.value)}" ${x.value===value?'selected':''}>${esc(x.label)}</option>`).join('');
}
// Keep constraints beside their fields. The full help text comes from CPInputs
// and can be expanded for the whole section without repainting the form.
const parameterLimits={
  multiplicity:'0 为自动',dispersion:'需提供 dftd3.dat',addedMos:'−1 为全部轨道',
  basis:'更改将覆盖所有 KIND',potential:'更改将覆盖所有 KIND',
};
function fieldMarkup(f,c,prefix='param-'){
  const v=c[f.key],id=prefix+f.key,parameter=prefix==='param-'&&f.hint;
  const limit=parameter&&parameterLimits[f.key];
  const label=esc(f.label);
  const hint=[limit,f.hint].filter(Boolean).join('。');
  const h=parameter?`<small class="field-help" id="${id}-help">${esc(hint)}</small>`:f.hint?`<small>${esc(f.hint)}</small>`:'';
  const attrs=parameter?`title="${esc(hint)}" aria-label="${esc(f.label)}" aria-describedby="${id}-help"`:'';
  if(f.type==='checkbox')return `<label class="switch-row"><div>${label}${h}</div><input type="checkbox" class="switch" id="${id}" ${attrs} ${v?'checked':''}></label>`;
  let body;
  if(f.type==='select')body=`<select id="${id}" ${attrs}>${options(f.options,v)}</select>`;
  else if(f.type==='textarea')body=`<textarea id="${id}" ${attrs} spellcheck="false" placeholder="${esc(f.placeholder)}">${esc(v)}</textarea>`;
  else body=`<input id="${id}" ${attrs} type="${f.type}" autocomplete="off" value="${esc(v)}" placeholder="${esc(f.placeholder)}" ${['min','max','step'].filter(k=>f[k]!=null).map(k=>k+'="'+f[k]+'"').join(' ')}>`;
  if(f.browse)body=`<div class="row">${body}<button class="btn" type="button" data-browse="${f.browse}" data-for="${id}">浏览</button></div>`;
  return `<label class="field ${f.wide?'wide':''}"><span>${label}</span>${body}${h}</label>`;
}
let queueInput;
function showAdvice(out){
  $('advice').innerHTML=[...out.errors.map(x=>`<div class="flash error">${esc(x)}</div>`),...out.warnings.map(x=>`<div class="flash warn">${esc(x)}</div>`)].join('');
  if(draft.guided && group==='任务'){
    $('advice').innerHTML+='<div class="run-source">'+esc('结构草稿 · 原始文件保留')+'　'+esc(draft.name)+'</div>';
    for(const msg of draft.setupWarnings||[])$('advice').innerHTML+='<div class="flash warn">'+esc(msg)+'</div>';
  }
}
function editorHint(){
  show($('v3-draft'),!!draft.dirty);
  const job=taskDocument();
  if(job){
    $('edit-label').textContent=[job.name,job.config.runType,'当前任务 · 只读'].filter(Boolean).join('   ·   ');
    $('advice').replaceChildren();queueInput(job);return;
  }
  draftSignal();
  const c=draft.config;
  $('edit-label').textContent=[draft.name||'官方示例 · H₂O',c.runType,source?.detected?(taskBinding()?'编辑草稿':(source.detected.inputError||'未匹配任务输入')+' · 编辑草稿'):'CP2K',draft.dirty?'未保存':''].filter(Boolean).join('   ·   ');
  const large=group!==treeGroup&&draft.base.length>128000;
  const out=group!==rawGroup&&!large?readDraft():null;
  if(out)showAdvice(out);
  queueInput(null,out);
}
function paintEditor(){
  const job=taskDocument(),c=displayedInput().config;
  $('input').classList.toggle('task-readonly',!!job);
  $('raw').readOnly=!!job;
  for(const id of ['run','save-input','read-config']){$(id).disabled=!!job;show($(id),!job);}
  show($('toggle-task-input'),!!taskBinding());
  $('toggle-task-input').textContent=job?'返回编辑草稿':'查看任务输入';
  if(!c.hasDFT&&electronic.includes(group))group=treeGroup;
  const raw=group===rawGroup,tree=group===treeGroup,elGroup=electronic.includes(group);
  $('groups').innerHTML=[['任务','计算类型'],...(c.hasDFT?[['模型与网格','电子结构']]:[]),['动力学',c.runType==='CELL_OPT'?'晶胞优化':c.runType==='GEO_OPT'?'几何优化':'运动与采样'],[treeGroup,treeGroup],[rawGroup,rawGroup]].map(([g,title])=>`<button data-group="${g}" class="${(g==='模型与网格'?elGroup:g===group)?'active':''}">${title}</button>`).join('');
  show($('subgroups'),elGroup);
  $('subgroups').innerHTML=elGroup?electronic.map((k,i)=>`<button data-group="${k}" class="${group===k?'active':''}">${sectionLabels[i]}</button>`).join(''):'';
  all('[data-group]').forEach(b=>b.onclick=wrap(()=>{
    if(group===b.dataset.group)return;rememberRaw();group=b.dataset.group;paintEditor();$('form-wrap').scrollTop=0;
  }));
  show($('form-wrap'),!raw&&!tree);show($('raw-wrap'),raw);show($('schema-host'),tree);
  if(tree){wrap(paintSchema)();editorHint();return;}
  if(schemaWidget){schemaWidget.destroy();schemaWidget=null;}
  if(raw){if(job)$('raw').value=job.base;else if(!draft.rawChanged)$('raw').value=readDraft().text;editorHint();return;}
  const section=f=>f.group==='任务'&&!['project','runType','printLevel'].includes(f.key)?'模型与网格':f.group;
  const visible=CPInputs.fields.filter(f=>section(f)===group&&(!f.when||f.when(c)));
  const hintButton=visible.some(f=>f.hint)?`<button id="param-help-toggle" type="button" aria-controls="param-grid" aria-expanded="${$('fields').classList.contains('show-help')}">参数说明</button>`:'';
  $('fields').innerHTML=`<div class="param-heading"><h2 class="section-title">${esc(({动力学:c.runType==='CELL_OPT'?'晶胞优化':c.runType==='GEO_OPT'?'几何优化':'动力学',任务:'基本设置',电子结构:'SCF 求解'})[group]||group)}</h2>${hintButton}</div><div class="form-grid" id="param-grid">${visible.map(f=>fieldMarkup(f,c)).join('')}</div>`;
  if(hintButton)$('param-help-toggle').onclick=e=>{
    e.currentTarget.setAttribute('aria-expanded',String($('fields').classList.toggle('show-help')));
  };
  if(group==='任务'&&c.hasDFT){
    $('fields').insertAdjacentHTML('beforeend','<div class="quick-route"><h3>配置当前方案</h3><div class="row"><button class="btn" data-jump="电子结构">SCF 求解</button><button class="btn" data-jump="模型与网格">模型与网格</button><button class="btn" data-jump="基组与赝势">基组与赝势</button></div></div>');
    for(const b of all('[data-jump]'))b.onclick=()=>{group=b.dataset.jump;paintEditor();};
  }
  if(group==='任务'&&window.StudioRecovery?.hasUndo?.()&&!job){
    const undo=document.createElement('button');undo.className='link';undo.textContent='撤销检查建议';undo.onclick=wrap(StudioRecovery.undo);$('fields').append(undo);
  }
  if(group==='任务'&&['GEO_OPT','CELL_OPT'].includes(c.runType)){
     const b=document.createElement('button');b.className='btn';b.textContent='优化参数';b.onclick=()=>{group='动力学';paintEditor();};
     ($('fields').querySelector('.quick-route .row')||$('fields')).append(b);
   }
   if(group==='动力学'&&!['MD','GEO_OPT','CELL_OPT'].includes(c.runType))$('fields').innerHTML+='<div class="flash">在「计算类型」中选择 MD 后可设置系综、步数、步长和温度。</div>';
  for(const field of visible){
    const el=$('param-'+field.key);
    if(job){el.disabled=true;continue;}
    const modify=()=>{
      if(field.key==='runType'&&['GEO_OPT','CELL_OPT'].includes(el.value)){
         const prior=CPInputs.render(c,draft.base);
         if(!prior.errors.length){draft.base=prior.text;const parsed=CPInputs.parse(CPInputs.render({runType:el.value},prior.text).text);
           for(const key of Object.keys(parsed))if(key.startsWith('opt'))c[key]=parsed[key];}
       }
       draft.dirty=true;c[field.key]=field.type==='checkbox'?el.checked:field.type==='number'&&el.value!==''?Number(el.value):el.value;
      if(field.type==='select'||field.type==='checkbox')paintEditor();else editorHint();
    };
    if(['select','checkbox'].includes(field.type))el.onchange=wrap(modify);
    else el.oninput=wrap(modify);
  }
  if(group==='基组与赝势'){
    const kinds=CPInputs.kinds(job?.base??readDraft().text);
    if(!job)$('fields').insertAdjacentHTML('beforeend','<div class="settings-actions"><button class="btn" id="basis-lib">选择基组库文件</button><button class="btn" id="potential-lib">选择赝势库文件</button></div>');
    if(!job)for(const key of ['basis','potential'])on(key+'-lib',async()=>{
      const lib=await api.chooseLibrary();if(!lib)return;
      libraryCache.set(lib.name,Catalog.index(lib.text));c[key+'File']=lib.name;draft.dirty=true;paintEditor();
    });
    const overrides=JSON.parse(c.kindSettings||'{}');
    if(kinds.length)$('fields').insertAdjacentHTML('beforeend',`<h3 style="margin-top:23px">逐类设置</h3><div class="kind subtle"><span>KIND</span><span>基组</span><span>赝势</span></div>`+kinds.map((k,i)=>`<div class="kind"><b>${esc(k.name)}</b>${['basis','potential'].map(key=>`<input data-kind="${i}" data-prop="${key}" value="${esc(k[key])}" aria-label="${esc(k.name+' '+key)}">`).join('')}</div>`).join(''));
    if(job){for(const e of all('[data-kind]'))e.disabled=true;editorHint();return;}
    for(const e of all('[data-kind]'))e.oninput=wrap(()=>{
      const k=kinds[+e.dataset.kind];overrides[k.name]={...overrides[k.name],[e.dataset.prop]:e.value};
      c.kindSettings=JSON.stringify(overrides);draft.dirty=true;editorHint();
    });
    wrap(loadCatalogs)(kinds,c);
  }
  editorHint();
}
const libraryCache=new Map();
async function loadCatalogs(kinds,c){
  for(const key of ['basis','potential']){
    const name=c[key+'File'];
    if(!name)continue;
    if(!libraryCache.has(name)){
      const lib=await api.readLibrary(key,name);
      if(!lib||lib.name!==name)continue;
      libraryCache.set(name,Catalog.index(lib.text));
    }
    if(group!=='基组与赝势'||draft.config!==c)return;
    const index=libraryCache.get(name);
    for(const el of all('[data-kind][data-prop="'+key+'"]')){
      const item=kinds[+el.dataset.kind],list=index[item.element];
      if(!list?.length)continue;
      const datalist=document.createElement('datalist');datalist.id='catalog-'+key+'-'+el.dataset.kind;
      datalist.replaceChildren(...list.map(x=>new Option(x,x)));
      el.after(datalist);el.setAttribute('list',datalist.id);
    }
  }
}
function prepared(forRun){
  rememberRaw();const d=readDraft();
  if(group===rawGroup&&!taskDocument())d.text=$('raw').value;
  if(d.errors.length && (forRun||group!==rawGroup))throw new Error(d.errors.join('\n'));
  if(!d.text.trim())throw new Error('请先填写输入文本。');
  return d;
}
$('raw').oninput=()=>{if(taskDocument())return;draft.rawChanged=true;draft.dirty=true;editorHint();};
on('read-config',()=>{rememberRaw();group='任务';paintEditor();});
on('save-input',async()=>{
  const out=prepared(false),file=await api.save((draft.config.project||'input').replace(/[^\w.-]/g,'_')+'.inp',out.text);
  if(file){draft.dirty=false;delete draft.remotePath;delete draft.remoteId;draft.name=file.split(/[\\/]/).pop();draft.file=file;draft.dir=file.slice(0,-draft.name.length);editorHint();toast('已保存 '+file);}
});

