'use strict';
async function findViewers(){
  if(!api.findViewers)return toast('请在桌面版检测本机程序。');
  const b=$('find-viewers'),report=$('viewer-report'),list=$('viewer-choices'),target=formSettings;
  b.disabled=true;report.textContent='正在查找已安装的程序…';list.replaceChildren();
  try{
    const found=await api.findViewers(),summary=[];
    if(!b.isConnected||target!==formSettings)return;
    for(const name of ['vmd','ovito']){
      const field=$('setting-'+name),paths=found[name];
      summary.push(name.toUpperCase()+' '+(paths.length?paths.length+' 个':'未找到'));
      if(paths.length===1&&!field.value){field.value=paths[0];target[name]=paths[0];}
      if(paths.length>1||paths.length&&field.value!==paths[0]){
        for(const path of paths){
          const item=document.createElement('button');item.className='link choice-path';item.textContent=path;
          item.onclick=()=>{field.value=path;target[name]=path;report.textContent='已选择 '+name.toUpperCase()+'，请保存设置。';};
          list.append(item);
        }
      }
    }
    report.textContent=summary.join(' · ')+'。核对后保存设置。';
  }catch{report.textContent='读取安装信息失败，可点击浏览手动选择程序。';}
  finally{b.disabled=false;}
}
const opening=new Set();
async function launchViewer(name,file){
  if(api.browserPreview)return toast('外部查看器需要桌面版。');
  if(opening.has(name))return;
  opening.add(name);
  const buttons=all('[data-action="'+name+'"]');
  buttons.forEach(b=>b.disabled=true);
  toast('正在打开 '+name.toUpperCase()+'…',9000);
  try{
    if(!file&&StudioRemote.active()){
      file=await StudioRemote.visual();
      if(!file){show($('toast'),false);return;}
    }
    const r=await api.external(name,file);
    if(!r){show($('toast'),false);return;}
    if(r.missing){
      settingsTab='visual';go('settings');
      toast((r.choices.length?'检测到多个版本，请选择':'请浏览并指定')+' '+name.toUpperCase()+'。');
      if(r.choices.length)await findViewers();
    }else toast('已启动 '+name.toUpperCase()+'，请在独立窗口查看。');
  }finally{buttons.forEach(b=>b.disabled=false);opening.delete(name);}
}
function projectChoice(){
  if(api.browserPreview)return importFiles('project');
  modal('打开工程',`<div class="open-choices">
    <button id="choose-computation">${icon('folder-search')}<span><b>识别计算目录</b><small>选择文件夹，自动匹配计算输入、日志、能量和位置轨迹</small></span>${icon('chevron-right')}</button>
    <button id="choose-project">${icon('folder-open')}<span><b>打开已保存的工程</b><small>选择 .cp2ks 文件，恢复草稿和文件关联</small></span>${icon('chevron-right')}</button>
    <button id="choose-loose">${icon('files')}<span><b>手动添加文件</b><small>可多选结构、轨迹、日志或数据表</small></span>${icon('chevron-right')}</button>
    </div>`,[['取消']]);
  for(const [id,fn] of [['choose-computation',identifyFolder],['choose-project',()=>importFiles('project')],['choose-loose',()=>importFiles('all')]])
    on(id,()=>{$('dialog').close();return fn();});
}
let folderBusy=false;
async function identifyFolder(remotePath){
  if(api.browserPreview)return toast('请在桌面版选择计算目录。');
  if(folderBusy)return;
  folderBusy=true;
  const buttons=all('[data-action="identify"],[data-action="project-choice"]');
  buttons.forEach(b=>b.disabled=true);
  let result;
  try{
    toast('选择目录后将自动识别计算文件…',20000);
    result=StudioRemote.active()?await StudioRemote.scan(typeof remotePath==='string'?remotePath:undefined):await api.identifyFolder();
    show($('toast'),false);
  }finally{buttons.forEach(b=>b.disabled=false);folderBusy=false;}
  if(!result)return;
  const {jobs,warnings=[]}=result;
  if(!jobs.length)return modal('未找到计算',esc(warnings.join(' ')||'可选择更接近计算输出的文件夹，或导入此目录中的单独文件。'),[['关闭'],['重新选择',()=>{setTimeout(wrap(identifyFolder),0);},true]]);
  if(jobs.length===1&&!warnings.length&&!draft.dirty&&!project.files.length&&!source?.file)return loadFolderJob(jobs[0]);
  const rows=jobs.map((j,i)=>{
    const labels=[j.input?'输入':'',j.log?'日志':'',j.trajectory?'结构 / 轨迹':''].filter(Boolean);
    return `<label class="run-choice"><input type="radio" name="case" value="${i}" ${i?'':'checked'}><span>
      <b>${esc(j.title)}</b> <small>${esc(labels.join(' · '))}</small>
      <code>${esc(j.remoteDir||j.dir)}</code><small>${esc(j.hint||[j.log,j.trajectory].filter(Boolean).map(f=>f.split(/[\\/]/).pop()).join('  ·  '))}</small></span></label>`;
  }).join('');
  modal('识别到 '+jobs.length+' 项计算',`<div class="case-list">${rows}</div>
    ${warnings.length?'<p class="note">'+esc(warnings.slice(0,3).join(' '))+'</p>':''}
    ${draft.dirty||project.files.length||source?.file?'<p class="flash warn">打开后将替换当前工作空间和草稿。原始文件与后台计算保持不变。</p>':''}`,
    [['取消'],['打开计算',async()=>loadFolderJob(jobs[+document.querySelector('.run-choice input:checked').value]),true]]);
}
async function loadFolderJob(job){
  const get=file=>job.files.find(r=>r.file===file);
  const errors=[];
  async function read(key){
    const rec=get(job[key]);if(!rec)return null;
    try{return await api.openPath(rec);}
    catch(e){errors.push(rec.name+' · '+displayError(e));return null;}
  }
  const [input,log,tr]=await Promise.all(['input','log','trajectory'].map(read));
  let model;
  if(tr){
    try{
      const result=CPData.read(tr.text,{name:tr.name});
      if(result.kind!=='structure')throw Error('未识别为坐标数据。');
      if(!result.vectors&&!result.cell&&(job.vectors||job.cell)){
        Object.assign(result,{cell:job.cell,vectors:job.vectors,periodic:job.periodic||''});
      }
      model={result,file:tr,rec:get(job.trajectory),segment:0};
    }catch(e){errors.push(tr.name+' · '+displayError(e));}
  }
  if(!input&&!log&&!model&&errors.length)throw Error(errors.join(' '));
  pausePreview();clearContext();project={title:job.title,dir:job.dir,files:job.files,remoteDir:job.remoteDir,remoteId:job.remoteId};recentTab=false;
  group='任务';
  draft={base:input?.text||CPInputs.template,config:input?CPInputs.parse(input.text):CPInputs.defaults(),dirty:false,
    file:input?.file,dir:job.dir,name:input?.name,remoteId:input?.remoteId||job.remoteId,remotePath:input?.remotePath||get(job.input)?.remotePath};
  if(model){activeStructure=model;renderStructure();if(trajectory.frames>1)setFrame(trajectory.frames-1);}
  if(log){
    const opts={};
    if(/\.ener$/i.test(log.name)){
      if(job.startStep!=null)opts.startStep=job.startStep;
      if(job.totalSteps>0)opts.totalSteps=job.totalSteps;
    }
    await observe({...log,project:job.title,folderSource:true,remoteId:job.remoteId,remoteDir:job.remoteDir},opts,!!model);
  }else if(model){source={project:job.title};refresh();go('structure');}
  else go(input?'input':'project');
  paintLibrary();refresh();publishContext();
  toast(errors.length?errors.join(' '):'已打开 '+job.title+' · '+job.files.length+' 个文件',errors.length?8000:3200);
}
function terminalPicker(){
  if(api.browserPreview)return;
  const dir=TerminalDock.directory();
  modal('新建终端',`<div class="open-choices terminal-choices">${[...(StudioRemote.active()?[['ssh','SSH',StudioRemote.name()]]:[]),['powershell','PowerShell','Windows PowerShell'],['cmd','命令提示符','CMD'],['wsl','WSL','按工程路径或引擎设置选择发行版']].map(([key,label,desc])=>`<button data-shell="${key}">${icon('square-terminal')}<span><b>${label}</b><small>${desc}</small></span>${icon('arrow-up-right')}</button>`).join('')}</div>
    <p class="note choice-path">工作目录　${esc(dir||'当前用户的主目录')}${dir.startsWith('\\\\')?'。CMD 使用本机主目录。':''}</p>`,[['取消']]);
  for(const b of all('[data-shell]'))b.onclick=wrap(async()=>{b.disabled=true;try{if(b.dataset.shell==='ssh')await StudioRemote.terminal();else await TerminalDock.create(b.dataset.shell,dir);$('dialog').close();}finally{b.disabled=false;}});
}
function mountStudioTools(){
  TerminalDock.mount();
  if($('analyze-path'))on('analyze-path',()=>openTrajectoryAnalysis());
  if(!api.browserPreview)document.addEventListener('keydown',e=>{
    if(!isPanel&&e.ctrlKey&&!e.altKey&&e.code==='Backquote'&&!$('dialog').open){
      e.preventDefault();if(!e.repeat)wrap(e.shiftKey?terminalPicker:TerminalDock.toggle)();
    }
  });
  api.listen?.(e=>{if(e.type==='viewer-exit')toast(e.key.toUpperCase()+' 退出，代码 '+e.code+'。可在外部查看器设置中切换兼容模式。',6000);});

}
