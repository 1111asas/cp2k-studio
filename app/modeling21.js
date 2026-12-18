// SPDX-License-Identifier: GPL-2.0-or-later
// A separate working copy and viewer keep live jobs and analysis frames intact.
'use strict';
window.StudioModeling=(()=>{
  const M=window.CPModeling21,root=document.createElement('section'),sessions=new WeakMap();
  let viewer,active,painted,previousFrame,shownModel,selected=[],busy=false;
  root.id='modeling';root.className='page fullpage hide';$('main').append(root);
  const id=k=>$('m21-'+k),raw=k=>id(k).value.trim(),val=k=>Number(raw(k));
  const projectKey=()=>project;
  function session(){
    const key=projectKey();
    if(!sessions.has(key))sessions.set(key,M.session());
    return sessions.get(key);
  }
  function restore(data,target=project){
    const next=M.session();next.restore(data);sessions.set(target,next);
    if(target===project&&page==='modeling')mount();
  }
  function transfer(source,target){
    const state=sessions.get(source);
    if(state)sessions.set(target,state);
  }
  document.querySelector('[data-page="modeling"]')?.addEventListener('click',()=>{
    const v=page==='project'?window.modelViewer?.()||samplePreview:view;
    previousFrame=v?.getScene()?v.getRenderFrame():null;
  },true);
  const former=window.modelViewer;
  window.modelViewer=()=>page==='modeling'?shownModel&&viewer||null:former?.();
  const button=(key,label,svg='',cls='')=>'<button type="button" class="btn '+cls+'" data-m21="'+key+'">'+(svg?icon(svg):'')+label+'</button>';
  const opt=list=>list.map(v=>'<option value="'+esc(v)+'">'+esc(v.toUpperCase())+'</option>').join('');
  const field=(k,value='',hint='')=>'<input id="m21-'+k+'" aria-label="'+esc(hint||k)+'" value="'+esc(value)+'" placeholder="'+esc(hint)+'">';
  const line=parts=>'<div class="m21-line">'+parts.join('')+'</div>';
  const panel=(title,content,opened=false)=>'<details '+(opened?'open':'')+'><summary>'+title+'</summary><div class="m21-body">'+content+'</div></details>';
  const action=(arg,d)=>invoke('studio_structure_edit',{action:arg,...d});
  const commonElements=[
    ['H','1'],['He','2'],['Li','3'],['Be','4'],['B','5'],['C','6'],['N','7'],['O','8'],['F','9'],['Ne','10'],
    ['Na','11'],['Mg','12'],['Al','13'],['Si','14'],['P','15'],['S','16'],['Cl','17'],['Ar','18'],['K','19'],['Ca','20'],
    ['Ti','22'],['V','23'],['Cr','24'],['Mn','25'],['Fe','26'],['Co','27'],['Ni','28'],['Cu','29'],['Zn','30'],['Br','35'],
    ['Mo','42'],['Ru','44'],['Rh','45'],['Pd','46'],['Ag','47'],['Sn','50'],['I','53'],['Ir','77'],['Pt','78'],['Au','79']
  ];
  function syncGeoPill(){
    const bar=id('geo-bar');if(!bar)return;
    const model=active?.model?.();
    if(!model||selected.length<2||selected.length>4){bar.hidden=true;return;}
    try{
      const m=M.measure(model,selected);
      const labels={distance:'键长',angle:'键角',dihedral:'二面角'};
      id('geo-label').textContent=labels[m.property]+' ('+selected.join('-')+')';
      id('geo-val').value=m.value.toFixed(3);
      id('geo-unit').textContent=m.unit;
      const range=id('geo-range');
      if(m.property==='distance'){range.min='0.4';range.max=String(Math.max(4,Math.ceil(m.value+2)));range.step='0.02';}
      else if(m.property==='angle'){range.min='5';range.max='175';range.step='0.5';}
      else{range.min='-180';range.max='180';range.step='1';}
      range.value=String(m.value);
      bar.hidden=false;
    }catch{bar.hidden=true;}
  }
  function openPeriodicPicker(){
    const cells=commonElements.map(([sym,num])=>'<button type="button" class="m21-pt-cell" data-pt="'+sym+'"><small>'+num+'</small><b>'+sym+'</b></button>').join('');
    modal('选择元素','<div class="m21-pt-grid">'+cells+'</div>',[['取消']]);
    for(const b of all('[data-pt]'))b.onclick=wrap(async()=>{
      const sym=b.dataset.pt;
      id('element').value=sym;
      $('dialog').close();
      id('element').focus();
    });
  }
  function build(){
    const tplOptions=(M.templates||[]).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.category+' · '+t.name)+'</option>').join('');
    root.innerHTML='<div class="m21-head">'+line([button('import','导入','folder-open'),button('current','当前帧','scan'),button('undo','撤销','undo-2'),button('redo','重做','redo-2')])+
      line(['<select id="m21-format" aria-label="导出格式">'+opt(['extxyz',...M.formats.filter(v=>v!=='extxyz')])+'</select>',button('export','导出','download'),button('draft','计算草稿','file-plus-2','primary')])+
      '</div><input type="file" hidden id="m21-file"><div class="m21-grid"><div class="card m21-editor">'+
      panel('原子坐标 · Å',line(['<select id="m21-template" aria-label="结构模板"><option value="">常用结构模板…</option>'+tplOptions+'</select>',button('useTemplate','新建','sparkles'),button('fillTemplate','填坐标')])+
        line([field('name','Model','模型名称'),button('rename','命名')])+
        '<textarea id="m21-coords" spellcheck="false" aria-label="原子坐标" placeholder="元素   X   Y   Z"></textarea>'+
        line([button('create','新建结构','','primary'),button('append','追加'),button('read','读取选区')])+
        '<div class="m21-muted" id="m21-hint"></div>',true)+
      panel('选区与编辑',line([field('ids','','编号  1, 3-6'),button('select','选择'),button('all','全选')])+
        line([field('element','','元素'),button('periodic','元素表'),button('species','按元素选'),button('replace','替换')])+
        line([field('vector','0 0 0','X Y Z · Å'),button('set','坐标')])+
        line([button('translate','平移'),button('copy','复制'),button('delete','删除')])+
        line([field('axis','0 0 1','旋转轴'),field('degrees','90','角度 °'),button('rotate','旋转')])+
        line([field('group','','组名'),button('group','分组'),button('bygroup','选组')])+
        line([button('saturate','补氢'),button('relax','去重叠'),button('fix','固定'),button('unfix','解锁'),button('measure','测量')]),true)+
      panel('晶胞与周期','<textarea id="m21-cell" aria-label="晶胞矢量" placeholder="A、B、C 三行矢量 · Å"></textarea>'+
        line(['<select aria-label="周期方向" id="m21-pbc">'+opt(['NONE','XYZ','XY','XZ','YZ','X','Y','Z'])+'</select>',button('cell','更新晶胞')])+
        line([field('counts','2 2 1','扩胞倍数'),button('repeat','扩胞')])+line([button('center','居中'),button('wrap','周期包裹')]))+
      panel('表面与填充','<div class="m21-muted">晶面指数 · 层数 · 真空 / Å</div>'+line([field('miller','0 0 1','晶面指数'),field('layers','3','层数'),field('vacuum','15','真空层 Å')])+button('slab','生成表面')+
        '<div class="m21-muted">使用上方坐标片段 · 数量与最小间距 / Å</div>'+line([field('count','1','数量'),field('cutoff','1.6','间距'),button('pack','填充')]))+
      panel('吸附与界面','<div class="m21-muted">吸附片段沿用坐标区，位点使用当前选区</div>'+line([field('height','2.0','间距 Å'),field('anchor','1','锚点编号'),button('adsorb','放置片段')])+
        '<div class="m21-muted">界面 · 沿用上方间距和真空值</div><label class="m21-tick"><input type="checkbox" id="m21-strain"> 允许上层匹配底层晶格</label>'+
        '<input type="file" hidden id="m21-upper">'+button('interface','导入上层结构','layers-3'))+
      panel('版本与检查','<select id="m21-history" aria-label="模型版本"></select>'+line([button('restore','切换版本'),button('check','检查短接触')]))+
      '</div><article class="card m21-stage"><div class="m21-stagehead"><div class="m21-line">'+button('togglePanel','','panel-left-close')+'<strong id="m21-title">建模</strong></div>'+
      '<div class="m21-line"><select id="m21-style" aria-label="模型样式"><option value="ball">球棍</option><option value="space">空间填充</option><option value="stick">棍状</option></select>'+
      button('fit','复位')+button('box','晶胞')+'</div></div><div class="m21-view"><div id="m21-canvas"></div><div id="m21-empty"><span>'+icon('box')+'</span>新建或导入结构（可用上方模板或直接拖入文件）</div>'+
      '<div id="m21-geo-bar" class="m21-geo-bar" hidden><span id="m21-geo-label"></span><input id="m21-geo-range" type="range"><input id="m21-geo-val" type="number" step="any"><small id="m21-geo-unit"></small><button type="button" class="btn primary" data-m21="geoApply">调整</button></div>'+
      '</div>'+
      '<div class="m21-foot"><span id="m21-summary"></span><span id="m21-result" role="status"></span></div></article></div>';
    const stageTheme=StudioAppearance.stageTheme()||{bg:'#111e34',dark:true,glow:'#385471'};
    viewer=MoleculeViewer.create(id('canvas'),{dark:stageTheme.dark,background:stageTheme.bg,glow:stageTheme.glow,onPick:()=>{
      selected=viewer?.getScene()?.indices.map(i=>i+1)||[];
      id('ids').value=selected.join(', ');
      id('hint').textContent=selected.length?'已选 '+selected.length+' 个原子':'';
      syncGeoPill();
      if(selected.length>=2&&selected.length<=4)try{measure();}catch{}
    }});
    viewer.setBackground(stageTheme.bg,stageTheme.dark,stageTheme.glow);
    viewer.setMaterial('metal');
    id('style').onchange=e=>viewer.setStyle(e.target.value);
    id('geo-range').oninput=e=>{id('geo-val').value=e.target.value;};
    id('geo-val').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();root.querySelector('[data-m21="geoApply"]')?.click();}};
    root.querySelector('.m21-view')?.addEventListener('contextmenu',e=>{
      if(!active?.model())return;
      e.preventDefault();
      const hasSel=selected.length>0;
      const items=[
        ['scan','居中复位',()=>viewer.reset()],
        ['box','显示 / 隐藏晶胞',()=>manual('box')],
        null,
        ['check-square','全选原子',()=>manual('all')],
        ['x','取消选择',()=>{viewer.clearSelection();selected=[];id('ids').value='';id('hint').textContent='';syncGeoPill();}]
      ];
      if(hasSel){
        items.push(null,
          ['sparkles','预览补氢',()=>previewEdit('saturate',{indices:selected.slice()})],
          ['lock','固定选中原子',()=>action('fix',{indices:selected,fixed:true})],
          ['unlock','解锁选中原子',()=>action('fix',{indices:selected,fixed:false})],
          ['trash-2','删除选中原子',()=>action('delete',{indices:selected})]
        );
      }
      items.push(null,['activity','预览去重叠',()=>previewEdit('relax',{})],['ruler','测量选区',()=>{if(selected.length>=2&&selected.length<=4)measure();else toast('请先选择 2 至 4 个原子');}]);
      if(window.StudioWorkbench?.menu)StudioWorkbench.menu(e.clientX,e.clientY,items);
    });
    root.addEventListener('click',e=>{
      const b=e.target.closest('[data-m21]');if(!b||b.disabled||busy)return;
      busy=true;Promise.resolve().then(()=>manual(b.dataset.m21)).catch(report).finally(()=>{busy=false;});
    });
    id('upper').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      const original=active,version=active.summary().version;
      try{
        if(file.size>16000000)throw Error('请导入单帧结构。');
        const upper=M.parse({text:await file.text(),name:file.name}).model;
        if(session()!==original)throw Error('工程已更换，请重试。');
        await action('interface',{version,atoms:upper.atoms,cell:upper.cell,scaleAtoms:id('strain').checked,height:val('height'),vacuum:val('vacuum')});
      }catch(error){report(error);}
    };
    id('file').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      try{
        if(file.size>32*1024*1024)throw Error('请先提取单帧结构，文件应小于 32 MB。');
        const text=await file.text(),args={text,name:file.name};
        if(CPData.detect(text,args)==='lammps'||/^ITEM: TIMESTEP/m.test(text)){
          modal('LAMMPS 长度单位','<select id="m21-unit">'+opt(['angstrom','nm','bohr'])+'</select><input id="m21-types" placeholder="类型映射（可选） 1=C 2=O">',[['取消'],['导入',()=>{
            args.unit=raw('unit');args.typeMap=raw('types')?Object.fromEntries(raw('types').split(/[\s,]+/).map(k=>k.split('='))):undefined;
            return invoke('studio_structure_import',args);
          },true]]);
        }else await invoke('studio_structure_import',args);
      }catch(error){report(error);}
    };
    icons();
  }
  document.addEventListener('keydown',e=>{
    if(page!=='modeling'||$('dialog')?.open||!active||busy||e.defaultPrevented||e.isComposing||e.altKey)return;
    const tag=document.activeElement?.tagName;
    if(['INPUT','TEXTAREA','SELECT'].includes(tag)||document.activeElement?.isContentEditable||document.activeElement?.closest('#ai'))return;
    const mod=e.ctrlKey||e.metaKey;
    if(mod&&e.key.toLowerCase()==='z'&&!e.shiftKey){e.preventDefault();wrap(()=>invoke('studio_structure_history',{action:'undo'}))();return;}
    if((mod&&e.key.toLowerCase()==='y')||(mod&&e.shiftKey&&e.key.toLowerCase()==='z')){e.preventDefault();wrap(()=>invoke('studio_structure_history',{action:'redo'}))();return;}
    if(mod&&e.key.toLowerCase()==='a'){e.preventDefault();const m=active.model();if(m&&viewer)viewer.selectAtoms(m.atoms.map((_,i)=>i));return;}
    if((e.key==='Delete'||e.key==='Backspace')&&!e.repeat&&!mod&&selected.length){e.preventDefault();wrap(()=>action('delete',{indices:selected}))();return;}
    if(e.key==='Escape'&&selected.length&&viewer){e.preventDefault();viewer.clearSelection();selected=[];id('ids').value='';id('hint').textContent='';syncGeoPill();}
  });
  function report(err){toast(displayError(err),5500);}
  function result(s){if(id('result')){id('result').textContent=s;id('result').title=s;}}
  function mount(){
    if(!viewer)build();
    active=session();
    paint();
    requestAnimationFrame(()=>{if(page==='modeling'){viewer.resize();$('crumb').textContent=active.model()?.name||'建模';document.dispatchEvent(new Event('wb-refresh'));}});
  }
  function open(){
    if(page!=='modeling'){
      const prior=window.modelViewer?.();
      if(prior?.getScene())previousFrame=prior.getRenderFrame();
      go('modeling');
    }
    if(!viewer||active!==session())mount();
  }
  function paint(){
    const state=active.summary(),model=active.model();
    if(painted===state.version&&shownModel===model)return;
    const current=viewer.getScene(),keep=shownModel&&model&&current&&current.symbols.length===model.atoms.length&&shownModel.name===model.name;
    const camera=keep?viewer.getCamera():null;
    painted=state.version;shownModel=model;selected=[];id('ids').value='';id('hint').textContent='';result('');syncGeoPill();
    id('empty').hidden=!!model;id('canvas').hidden=!model;
    root.querySelector('[data-m21="undo"]').disabled=!state.canUndo;root.querySelector('[data-m21="redo"]').disabled=!state.canRedo;
    id('history').innerHTML=state.history.map(item=>'<option value="'+item.version+'">v'+item.version+' · '+esc(item.name)+' · '+item.atomCount+' 原子</option>').join('');
    id('history').value=String(state.version);
    id('name').value=model?.name||'Model';
    id('title').textContent=model?model.name+' · v'+state.version:'建模';
    id('summary').textContent=model?state.atomCount+' 原子　'+Object.entries(state.composition).map(([k,v])=>k+' '+v).join(' · '):'';
    id('cell').value=model?.cell?.map(v=>v.join(' ')).join('\n')||'';
    id('pbc').value=model?M.labelPbc(model.periodic):'NONE';
    if(!model)return;
    viewer.load(M.xyz(model),{vectors:model.cell,periodic:model.periodic.map((v,i)=>v?'XYZ'[i]:'').join(''),showBox:!!model.cell,wrap:false});
    if(camera)viewer.setCamera(camera);else viewer.fit();
    id('title').title=model.name;
    $('crumb').textContent=model.name;
  }
  function currentFrameArgs(){
    const frame=(page!=='modeling'&&window.modelViewer?.()?.getRenderFrame())||previousFrame||view?.getRenderFrame();
    if(!frame)throw Error('当前没有可读取的结构或轨迹。');
    const opts=frame.visual.options,m=M.parse({text:frame.xyz,name:'Current frame'}).model;
    if(opts.vectors&&!opts.estimated){m.cell=opts.vectors;m.periodic='XYZ'.split('').map(k=>(opts.periodic||'').includes(k));}
    return m;
  }
  function background(op,args,model){
    return new Promise((resolve,reject)=>{
      const worker=new Worker('modeling21.worker.js');
      const finish=(fn,value)=>{worker.terminate();fn(value);};
      worker.onerror=e=>finish(reject,Error(e.message||'建模后台进程启动失败。'));
      worker.onmessage=e=>e.data.error?finish(reject,Error(e.data.error)):finish(resolve,e.data);
      worker.postMessage({op,args,model});
    });
  }
  function schedule(op,args,state){
    if(typeof Worker!=='function')return false;
    if(op==='import')return args.text?.length>250000;
    if(!state.model())return false;
    if(op==='edit'){
      if(['pack','saturate','relax'].includes(args.action))return true;
      if(args.action==='repeat'||args.action==='slab')return true;
      return state.model().atoms.length>3000;
    }
    if(op==='check'&&args.preview)return true;
    return ['check','export'].includes(op)&&state.model().atoms.length>1000;
  }
  async function invoke(name,args={}){
    const state=session(),key=name.replace(/^studio_structure_/,'');
    let out;
    if(key==='import'&&args.source==='current')out=state.invoke('create',{...currentFrameArgs(),version:args.version});
    else if(schedule(key,args,state)){
      const ref=state.model(),snapshot=state.summary();
      if(args.version!=null&&args.version!==snapshot.version)throw Error('模型版本已更改，请重新读取后再操作。');
      if(page==='modeling')result('正在处理…');
      try{
        const response=await background(key,args,ref);
        if(state!==session()||ref!==state.model())throw Error('目标工程或模型已改变，保留新的编辑结果。');
        if(response.model)out=state.applyWorkerResult(response.model,args.action||'import',snapshot.version||undefined);
        else out={...snapshot,...response.result};
        if(response.warnings)out.warnings=response.warnings;
      }finally{if(page==='modeling'&&state===active)result('');}
    }else out=state.invoke(name,args);
    if(key==='draft'&&args.apply){
      if(draft.dirty)throw Error('输入编辑器有未保存的内容。请先保存，或用 apply=false 获取输入文本。');
      acceptStructureDraft({...out,name:out.name,dir:''});out.applied=true;
    }
    if(['create','edit','import','history'].includes(key)){
      if(args.display!==false)open();
      if(page==='modeling'){
        active=state;paint();
        out.viewUpdated=viewer.getScene()?.symbols.length===out.atomCount&&shownModel===state.model();
        if(!out.viewUpdated)throw Error('模型视图未完成更新。');
      }else out.viewUpdated=false;
      if(out.warnings?.length&&page==='modeling')result(out.warnings.join(' '));
    }
    if(key==='get')out.selected=state===active?selected.slice():[];
    return out;
  }
  const readVector=s=>s.trim().split(/[\s,，]+/).map(Number);
  function coords(){
    const rawText=raw('coords');
    if(!rawText)throw Error('请填写元素与三列坐标。');
    return rawText.split(/\r?\n/).filter(s=>s.trim()).map((line,i)=>{
      const [element,...p]=line.trim().split(/[\s,，]+/);
      if(p.length!==3)throw Error('第 '+(i+1)+' 行需要元素和 3 个坐标。');
      return {element,x:+p[0],y:+p[1],z:+p[2]};
    });
  }
  function ids(){
    if(!raw('ids'))return undefined;
    return raw('ids').split(/[,\s，]+/).flatMap(s=>{
      const [a,b=a]=s.split('-').map(Number);
      if(!Number.isInteger(a)||!Number.isInteger(b)||a<=0||a>b||b>active.model()?.atoms.length||b>100000)throw Error('原子编号范围无效。');
      return Array.from({length:b-a+1},(_,i)=>a+i);
    });
  }
  function measure(){
    const m=M.measure(active.model(),ids());result(({distance:'距离',angle:'键角',dihedral:'二面角'})[m.property]+' '+m.value.toFixed(4)+' '+m.unit);
  }
  const geometry=()=>({cell:raw('cell')?raw('cell').split(/\r?\n/).map(readVector):null,periodic:'XYZ'.split('').map(k=>raw('pbc').includes(k))});
  async function previewEdit(kind,args){
    const target=session(),version=target.summary().version;
    const out=await invoke('studio_structure_check',{...args,version,preview:kind});
    const valid=()=>page==='modeling'&&target===session()&&target.summary().version===version;
    if(!valid())throw Error('模型已变化，请重新预览。');
    if(!out.added&&!out.moved)return toast('未发现需要调整的明显重叠。');
    const title=kind==='saturate'?'添加 '+out.added+' 个氢原子':'移动 '+out.moved+' 个原子',
      detail=kind==='saturate'?'按中性单键估算，应用前请核对价态。':'按片段平移去除重叠，最大位移 '+out.maxShift.toFixed(3)+' Å。';
    const rows=out.sample.map(a=>[a.element+a.index,...a.position.map(x=>x.toFixed(4))].join('    '));
    modal(title,'<p>'+esc(detail)+'</p><pre class="m21-proposal">原子    X    Y    Z   (Å)\n'+
      esc(rows.join('\n'))+(out.added+out.moved>rows.length?'\n…':'')+'</pre>',[['取消'],['应用',async()=>{
        if(!valid())throw Error('模型已变化，请重新预览。');
        await action(kind,{...args,version});
      },true]]);
  }
  async function manual(k){
    if(k==='togglePanel'){
      const collapsed=root.classList.toggle('m21-collapsed');
      const btn=root.querySelector('[data-m21="togglePanel"]');
      if(btn)btn.innerHTML=icon(collapsed?'panel-left-open':'panel-left-close');
      icons();
      requestAnimationFrame(()=>{viewer?.resize();document.dispatchEvent(new Event('wb-refresh'));});
      return;
    }
    if(k==='periodic')return openPeriodicPicker();
    if(k==='useTemplate'||k==='fillTemplate'){
      const tpl=(M.templates||[]).find(t=>t.id===raw('template'));
      if(!tpl)throw Error('请先选择一个结构模板。');
      if(k==='fillTemplate'){
        id('coords').value=tpl.atoms.map(a=>[a.element,a.x,a.y,a.z].join(' ')).join('\n');
        return;
      }
      return invoke('studio_structure_create',{name:tpl.name,atoms:tpl.atoms,cell:tpl.cell||null,periodic:tpl.periodic||[false,false,false]});
    }
    const m=active.model();
    if(k==='import')return id('file').click();
    if(k==='current')return invoke('studio_structure_import',{source:'current'});
    if(k==='create')return invoke('studio_structure_create',{atoms:coords(),name:raw('name'),...geometry()});
    if(!m)throw Error('请先创建或导入结构。');
    if(['undo','redo','restore'].includes(k))return invoke('studio_structure_history',{action:k,targetVersion:val('history')});
    if(k==='draft'){
      const file=await invoke('studio_structure_draft',{});
      return acceptStructureDraft({...file,name:m.name,dir:''});
    }
    if(k==='export'){
      const file=await invoke('studio_structure_export',{format:raw('format')});
      const save=async()=>{if(await api.save(file.name,file.text))toast('已导出 '+file.name);};
      if(file.warnings.length)return modal('导出 '+file.format.toUpperCase(),file.warnings.map(esc).join('<br>'),[['取消'],['保存',save,true]]);
      return save();
    }
    if(k==='box'){if(!m.cell)throw Error('请先填写晶胞。');return viewer.setCell({showBox:!viewer.getScene().showBox});}
    if(k==='fit')return viewer.reset();
    if(k==='all')return viewer.selectAtoms(m.atoms.map((_,i)=>i));
    if(k==='species')return viewer.selectElement(raw('element'));
    if(k==='bygroup')return viewer.selectAtoms(m.atoms.flatMap((a,i)=>a.group===raw('group')?[i]:[]));
    if(k==='select')return viewer.selectAtoms(M.indices(m,ids()));
    if(k==='measure')return measure();
    if(k==='read'){
      id('coords').value=M.indices(m,ids(),true).map(i=>{const a=m.atoms[i];return [a.element,a.x,a.y,a.z].join(' ');}).join('\n');return;
    }
    if(k==='check'){
      const check=await invoke('studio_structure_check',{});
      result('短接触 < '+check.threshold+' Å　'+check.shortPairs+(check.truncated?'+':'')+' 对');
      if(check.contacts.length)viewer.selectAtoms([...new Set(check.contacts.flatMap(c=>c.indices.map(i=>i-1)))]);
      return;
    }
    const args={indices:ids()};
    if(k==='geoApply')return action('geometry',{...args,value:Number(id('geo-val').value)});
    if(k==='saturate'||k==='relax')return previewEdit(k,k==='saturate'?args:{});
    if(k==='slab')return action(k,{miller:readVector(raw('miller')),layers:val('layers'),vacuum:val('vacuum')});
    if(k==='pack')return action(k,{atoms:coords(),count:val('count'),minDistance:val('cutoff')});
    if(k==='adsorb')return action(k,{...args,atoms:coords(),height:val('height'),anchor:val('anchor')});
    if(k==='interface')return id('upper').click();
    if(k==='append')return action(k,{atoms:coords()});
    if(k==='repeat')return action(k,{counts:readVector(raw('counts'))});
    if(k==='cell')return action(k,geometry());
    if(k==='rename')return action(k,{name:raw('name')});
    if(k==='rotate')return action(k,{...args,axis:readVector(raw('axis')),degrees:val('degrees')});
    if(k==='group')return action(k,{...args,group:raw('group')});
    if(k==='fix'||k==='unfix')return action('fix',{...args,fixed:k==='fix'});
    if(k==='replace')return action(k,{...args,element:raw('element')});
    return action(k,{...args,vector:readVector(raw('vector'))});
  }
  function setTheme(bg,dark,glow){viewer?.setBackground?.(bg,dark,glow);}
  return {open,mount,invoke,archive:()=>session().archive(),restore,transfer,tools:M.tools,getViewer:()=>shownModel&&viewer||null,viewer:()=>shownModel&&viewer||null,summary:()=>session().summary(),setTheme};
})();
