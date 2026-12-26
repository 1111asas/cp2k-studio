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
    previousFrame=captureFrame(v);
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
      id('element').value=sym;id('pen').value=sym;
      $('dialog').close();
      id('element').focus();
    });
  }
  function modelOptions(){
    return panel('规则选区',
      line([field('r-element','','元素'),field('r-kind','','KIND'),field('r-layer','','层号')])+
      line([field('r-z','','高度范围 / Å'),field('r-near','','中心原子编号')])+
      line([field('r-cn','','配位数'),field('r-neighbor','','近邻元素'),field('r-distance','2.5','截断 / Å')])+
      line([field('r-conn','','同一分子的原子编号'),button('ruleSelect','选择'),button('ruleColor','着色')])+
      '<div class="m21-muted">组合条件取交集。沿 A × B 从低到高分层，连通性按共价半径估算。</div>'+
      line([field('r-name','','规则名'),button('ruleSave','保存规则')])+
      line(['<select id="m21-r-saved" aria-label="已保存的规则"></select>',button('ruleApply','应用'),button('ruleFrame','当前帧'),button('ruleSeries','逐帧统计')]))+
      panel('候选构型',
      line(['<select id="m21-variant" aria-label="生成类型"><option value="vacancy">空位</option><option value="replace">替换</option><option value="adsorb">吸附</option></select>',
        field('dopant','','替换元素')])+
      '<div id="m21-ads-options" hidden><div class="m21-muted">片段取自坐标区。高度 / Å 与旋转角 / ° 可填多个值。</div>'+
      line(['<select id="m21-site" aria-label="位点"><option value="top">顶位</option><option value="bridge">桥位</option><option value="hollow">三重空位</option></select>',field('site-cut','3.5','近邻上限 / Å')])+
      line([field('heights','1.8 2.2','高度 / Å'),field('angles','0 90','角度 / °')])+'</div>'+
      '<div class="m21-muted">在选区生成，留空使用最上层。周期像按坐标去重。</div>'+
      line([button('generate','生成并比较'),button('review','查看候选')]))+
      panel('混合填充',
      '<div class="m21-muted">每行写组分和数量。@ 后为质量密度 / g·cm⁻³。可用 h2o、ch4、nh3、元素符号或 * 代表坐标片段。</div>'+
      '<textarea id="m21-components" aria-label="填充组分" placeholder="h2o @0.8&#10;Na 1&#10;Cl 1">h2o 4</textarea>'+
      '<div class="m21-muted">沿晶胞 C 方向设置填充区与排除区，分数坐标范围为 0–1。</div>'+
      line([field('region','0 1','填充区'),field('exclude','','排除区')])+
      '<div class="m21-muted">最小间距 / Å　·　随机种子</div>'+
      line([field('mix-gap','1.8','最小间距 / Å'),field('seed','1','随机种子'),button('mixture','填充')])+
      '<div class="m21-muted" id="m21-fill-report"></div>')+
      panel('晶体学',
      line(['<select id="m21-python" aria-label="Python 环境"><option value="python">本机 Python</option><option value="wsl">WSL Python</option></select>',button('detect','检测组件')])+
      '<div class="m21-muted" id="m21-tools">spglib 识别三维空间群，ASE 展开有序 CIF。</div>'+
      line([field('symprec','0.0001','容差 / Å'),button('symmetry','空间群')])+
      line([button('primitive','原胞'),button('conventional','常规胞'),button('expand','展开 CIF')])+
      '<input type="file" id="m21-cif" accept=".cif" hidden>');
  }
  const fixedSelect=()=>'<select id="m21-axes" title="固定分数坐标方向" aria-label="固定分数坐标方向">'+opt(['XYZ','X','Y','Z','XY','XZ','YZ'])+'</select>';
  function ruleArgs(){
    const rule={};
    for(const [name,key] of Object.entries({element:'element',kind:'kind',neighbor:'neighbor'}))if(raw('r-'+key))rule[name]=raw('r-'+key);
    for(const [name,key] of Object.entries({layer:'layer',around:'near',coordination:'cn',connected:'conn'}))if(raw('r-'+key))rule[name]=val('r-'+key);
    if(raw('r-z'))rule.z=readVector(raw('r-z'));
    if(rule.around||rule.coordination!=null)rule.cutoff=val('r-distance');
    return rule;
  }
  function modelPreview(container,model,prior){
    const theme=StudioAppearance.stageTheme()||{dark:true,bg:'#111e34'};
    const v=MoleculeViewer.create(container,{dark:theme.dark,background:theme.bg,glow:theme.glow});
    const show=overlay=>{
      const all=overlay?{...model,atoms:[...model.atoms,...prior.atoms]}:model;
      v.load(M.xyz(all),{bondEdits:model.bondEdits,bondGroups:M.manualGroups(model),vectors:model.cell,periodic:M.labelPbc(model.periodic),wrap:false,showBox:!!model.cell});
      if(overlay)v.styleAtoms(prior.atoms.map((_,i)=>model.atoms.length+i),{color:'#75a0ce',opacity:.36});
      v.fit();v.resize();
    };
    show(false);
    const cleanup=()=>{v.dispose();$('dialog').removeEventListener('close',cleanup);};
    $('dialog').addEventListener('close',cleanup);
    return {show,viewer:v,dispose:cleanup};
  }
  function modelChart(curve){
    if(!curve?.length)return '';
    const y=curve.map(v=>v.energy),lo=Math.min(...y),hi=Math.max(...y);
    return '<svg viewBox="0 0 380 48" class="m22-curve" role="img" aria-label="预优化能量随迭代变化"><polyline points="'+
      y.map((v,i)=>(3+i*374/Math.max(1,y.length-1))+','+(44-39*(v-lo)/(hi-lo||1))).join(' ')+'"/></svg>';
  }
  async function showComputed(key,args){
    const state=session(),original=state.model();
    const info=await invoke('studio_structure_'+key,args);
    if(page!=='modeling'||session()!==state||state.model()!==original)return;
    if(args.action==='detect'){
      id('tools').textContent='Python '+info.python+'  ·  '+['rdkit','ase','spglib'].map(k=>k+' '+(info[k]?'✓':'未安装')).join('  /  ');
      return;
    }
    const symmetry=info.symbol?info.symbol+'  ·  No. '+info.number+(info.pointGroup?'  ·  '+info.pointGroup:''):'';
    if(args.action==='symmetry'){
      const eq=info.equivalent;
      modal('空间群与等价位点','<p>'+esc(symmetry)+'　·　'+eq.length+' 组</p><p class="note">按元素识别，容差 '+esc(info.tolerance)+' Å。选择一组可在模型中定位。</p>'+
        '<select id="m22-orbit" aria-label="等价位点">'+eq.map((ids,i)=>'<option value="'+i+'">'+esc(ids.length+info.wyckoffs[ids[0]-1]+'  ·  #'+ids.slice(0,10).join(', ')+(ids.length>10?' …':''))+'</option>').join('')+'</select>',
        [['关闭'],['选择位点',()=>{assertCurrent(state,original);viewer.selectAtoms(eq[+$('m22-orbit').value].map(i=>i-1));},true]]);
      return;
    }
    const proposal=previews.get(state);
    if(proposal?.summary.token!==info.token)return;
    const opt=key==='optimize';
    const header=opt?info.method+'  ·  '+info.reason+'  ·  固定 '+info.fixedCount+' 个原子':symmetry+'  ·  '+info.atomCount+' 个原子';
    const detail=opt?'<div class="m22-measure"><span>能量　'+info.initialEnergy.toFixed(5)+' → '+info.energy.toFixed(5)+' eV</span><span>最大力　'+info.maxForce.toPrecision(4)+' eV/Å</span></div>'+
      modelChart(info.curve)+(info.topology?'<p class="note">请核对识别的拓扑　'+esc(info.topology)+'</p>':'')+
      '<label class="m21-tick"><input id="m22-overlay" type="checkbox"> 叠加原结构（蓝色）</label>':'';
    modal(opt?'预优化结果':'晶胞预览','<p>'+esc(header)+'</p><div class="m22-view" id="m22-preview"></div>'+detail,
      [['放弃',()=>invoke('studio_structure_'+key,{action:'discard'})],['接受为新版本',()=>invoke('studio_structure_'+key,{action:'accept',token:info.token}),true]]);
    const v=modelPreview($('m22-preview'),proposal.model,original);
    if(opt)$('m22-overlay').onchange=e=>v.show(e.target.checked);
  }
  function openOptimizer(){
    const state=session(),ref=state.model();
    const metal=ref.atoms.every(a=>['Al','Ni','Cu','Pd','Ag','Pt','Au'].includes(a.element));
    modal('快速预优化',
      '<div class="m22-params"><label>计算方法<select id="m22-method">'+opt(metal?['EMT','MMFF94','UFF']:['MMFF94','UFF','EMT'])+'</select></label>'+
      '<label>运行环境<select id="m22-runtime">'+id('python').innerHTML+'</select></label>'+
      '<label>最大步数<input type="number" id="m22-steps" value="100" min="1" max="1000"></label>'+
      '<label>最大力 / eV·Å⁻¹<input type="number" id="m22-force" value="0.05" min="0" step="0.01"></label>'+
      '<label id="m22-charge-label">总电荷<input type="number" id="m22-charge" value="0" step="1"></label></div>'+
      '<p id="m22-method-note" class="note"></p><label class="m21-tick" id="m22-perceive"><input type="checkbox" id="m22-infer"> 从显式氢与净电荷识别键级，预览后核对</label>'+
      '<p class="note" id="m22-detection">原结构保持不变，接受后可撤销。</p>',
      [['取消'],['检测组件',async()=>{
        const info=await invoke('studio_structure_optimize',{action:'detect',runtime:$('m22-runtime').value});
        if($('m22-detection'))$('m22-detection').textContent='Python '+info.python+'  ·  RDKit '+(info.rdkit?'✓':'未安装')+'  ·  ASE '+(info.ase?'✓':'未安装');
        return false;
      }],['开始预览',()=>{
        assertCurrent(state,ref);
        const method=$('m22-method').value;
        if(method!=='EMT'&&!$('m22-infer').checked)throw Error('请先确认按显式氢和净电荷识别键级。');
        const payload={action:'preview',method,runtime:$('m22-runtime').value,charge:$('m22-charge').valueAsNumber,perceive:$('m22-infer').checked,steps:$('m22-steps').valueAsNumber,fmax:$('m22-force').valueAsNumber};
        $('dialog').close();showComputed('optimize',payload).catch(report);
      },true]]);
    $('m22-runtime').value=raw('python');
    const update=()=>{
      const emt=$('m22-method').value==='EMT';
      $('m22-charge-label').hidden=emt;$('m22-perceive').hidden=emt;
      $('m22-method-note').textContent=emt?'ASE 金属势适用于 Al、Ni、Cu、Pd、Ag、Pt、Au，可保留周期边界和方向约束。':'RDKit 适用于带显式氢的单个非周期闭壳层分子，可固定整个原子。周期界面请转几何优化。';
    };
    $('m22-method').onchange=update;update();
  }
  async function reviewCandidates(generate){
    const state=session(),ref=state.model(),kind=raw('variant');
    const params=generate?{action:'generate',type:kind,indices:ids(),element:raw('dopant'),
      ...(kind==='adsorb'?{siteType:raw('site'),neighborCutoff:val('site-cut'),atoms:coords(),angles:readVector(raw('angles')),heights:readVector(raw('heights')),anchor:val('anchor')}:{})}:{action:'list'};
    const list=(await invoke('studio_structure_candidates',params)).candidates;
    if(page!=='modeling'||session()!==state||state.model()!==ref)return;
    const rows=candidates.get(state).rows;
    const choices=list.map(r=>'<option value="'+r.index+'">'+esc(r.index+' · '+r.label)+'</option>').join('');
    modal('候选构型 · '+list.length+' 个',
      '<div class="m22-compare">'+[0,1].map(i=>'<div><select id="m22-choice-'+i+'" aria-label="候选 '+(i+1)+'">'+choices+'</select><div id="m22-v-'+i+'" class="m22-view"></div></div>').join('')+'</div>'+
      '<label class="m22-batch">送入批量几何优化的编号<input id="m22-batch-id" placeholder="1, 3, 5" value="'+list.map(r=>r.index).join(', ')+'"></label>',
      [['关闭'],['送入工作流',async()=>{
        assertCurrent(state,ref);
        const selected=readVector($('m22-batch-id').value);
        await invoke('studio_structure_candidates',{action:'batch',selected,runType:'GEO_OPT'});
        go('workflow');
      }],['采用左侧构型',()=>{assertCurrent(state,ref);return invoke('studio_structure_candidates',{action:'accept',index:+$('m22-choice-0').value});},true]]);
    for(let i=0;i<2;i++){
      const choice=$('m22-choice-'+i);choice.selectedIndex=Math.min(i,list.length-1);
      let preview;
      const update=()=>{preview?.dispose();preview=modelPreview($('m22-v-'+i),rows[choice.selectedIndex].model);};
      choice.onchange=update;update();
    }
  }
  function fillParts(){
    return raw('components').split(/\r?\n/).filter(s=>s.trim()).map(row=>{
      const words=row.trim().split(/\s+/);
      if(words.length!==2)throw Error('每行请填写组分和数量或 @密度。');
      const [key,value]=words;
      const part=key==='*'?{atoms:coords()}:M.templates.some(t=>t.id===key)?{template:key}:{element:key};
      return {...part,...(value.startsWith('@')?{density:+value.slice(1)}:{count:+value})};
    });
  }

  const toolSpecs=[
    ['select','选择','mouse-pointer-2','单击选原子，Ctrl 增选，Shift 框选。拖动空白处旋转视角。'],
    ['draw','绘制','pencil','单击放原子，从原子拖出新键和新原子，拖到已有原子可连键。'],
    ['bond','成键','link-2','从一个原子拖到另一个原子成键，单击已有键应用所选键级。'],
    ['move','移动','move','拖动原子或选区平移。按住 Ctrl 增选，Shift 框选。'],
    ['turn','旋转','rotate-3d','选中两个以上原子，拖动选区绕中心旋转。拖动空白处只旋转视角。'],
    ['erase','删除','eraser','单击删除原子或化学键，Ctrl + Z 撤销。']
  ];
  const drawingViews=new WeakMap();
  let editMode='select',stroke=null,previewId=0;
  const xyzOf=a=>[a.x,a.y,a.z];
  function toolRow(){
    return '<div class="m23-tools" role="toolbar" aria-label="鼠标建模">'+
      toolSpecs.map(([key,label,symbol,help])=>'<button type="button" class="btn" data-draw="'+key+'" title="'+help+'" aria-label="'+label+'" aria-pressed="'+(key==='select')+'">'+icon(symbol)+'<span>'+label+'</span></button>').join('')+
      '<button type="button" class="btn m222-h-trigger" data-m21="hydrogenAll" title="为整个模型补氢，右键原子可只补选区" aria-label="为整个模型补氢">'+icon('sparkles')+'<span>补氢</span></button>'+
      '<span class="m23-divider"></span><select aria-label="绘制元素" title="绘制元素" id="m21-pen">'+
      [...new Set(['C','H','O','N','S','P','Si',...commonElements.map(([sym])=>sym),...M.elements])].map(sym=>'<option>'+sym+'</option>').join('')+'</select>'+
      '<select aria-label="绘制键级" title="绘制键级，仅保存在工程与 JSON 中" id="m21-order"><option value="1">单键</option><option value="2">双键</option><option value="3">三键</option></select></div>';
  }
  function setEditMode(next){
    cancelStroke();
    editMode=next;
    for(const b of root.querySelectorAll('[data-draw]'))b.setAttribute('aria-pressed',String(b.dataset.draw===next));
    root.dataset.tool=next;
    id('gesture').textContent=toolSpecs.find(([name])=>name===next)[3];
    if(['draw','bond'].includes(next)&&raw('style')==='space'){id('style').value='ball';viewer.setStyle('ball');}
  }
  async function applyStroke(s,op,args,selection=[]){
    if(busy||currentWorker||running)return;
    assertCurrent(s.state,s.model);
    busy=true;
    try{
      if(s.model&&s.view)drawingViews.set(s.model,s.view);
      if(args.action==='delete'&&args.indices.length===s.model.atoms.length)op='clear';
      const out=await invoke('studio_structure_'+op,{...args,display:false,version:s.version||undefined});
      if(page!=='modeling'||s.state!==active||active.model()!==shownModel||painted!==out.version)return;
      if(s.view&&shownModel){viewer.editor.restore(s.view);drawingViews.set(shownModel,s.view);}
      if(selection.length)viewer.selectAtoms(selection.map(i=>i-1));
      if(args.action==='bond'||args.action==='draw')result('手动键级保存在工程和 JSON 中');
    }finally{busy=false;}
  }
  const strokeState=()=>({model:shownModel,state:active,version:painted,view:shownModel?viewer.editor.view():null});
  function setBond(s,indices,order){
    return applyStroke(s,'edit',{action:'bond',indices,order},indices);
  }
  function bondMenu(x,y,s,b){
    const items=[1,2,3,0].map(order=>[order===0?'unlink':b.order===order?'check':'link-2',
      ['删除键','单键','双键','三键'][order]+'　'+b.indices.join(' – '),()=>setBond(s,b.indices,order)]);
    StudioWorkbench.menu(x,y,items);
  }
  function atomProperties(s,idx){
    const a=s.model.atoms[idx-1];
    const fields=xyzOf(a).map((val,d)=>'<label class="field"><span>'+'XYZ'[d]+' / Å</span><input required id="m23-'+d+'" type="number" step="any" value="'+val+'"></label>').join('');
    modal('编辑原子 #'+idx,'<div class="m22-params"><label class="field"><span>元素</span><input id="m23-element" value="'+a.element+'"></label>'+fields+'</div>'+
      '<label class="m21-tick"><input type="checkbox" id="m23-fixed" '+(a.fixed?'checked':'')+'> 固定原子'+(a.fixedAxes?'（'+a.fixedAxes+'）':'')+'</label>',
      [['取消'],['应用',()=>{
        assertCurrent(s.state,s.model);
        const element=$('m23-element').value.trim(),fixed=$('m23-fixed').checked;
        const vector=[0,1,2].map(d=>$('m23-'+d).valueAsNumber);
        let model=s.model;
        const update=(action,patch)=>{model=M.edit(model,{action,indices:[idx],...patch});};
        if(a.fixed&&!fixed)update('fix',{fixed:false});
        if(vector.some((v,i)=>v!==xyzOf(a)[i]))update('set',{vector});
        if(a.element!==element)update('replace',{element});
        if(fixed&&!a.fixed)update('fix',{fixed:true});
        if(model!==s.model){
          shown(s.state,model,'atom',s.version,true);
          viewer.editor.restore(s.view);viewer.selectAtoms([idx-1]);
        }
      },true]]);
  }
  function editMenu(e){
    e.stopPropagation();
    if(!shownModel||busy||currentWorker||running)return;
    const {x,y}=e.detail,s=strokeState(),rect=id('canvas').getBoundingClientRect();
    const {atom,bond}=viewer.editor.pick(x-rect.left,y-rect.top,true);
    if(bond)return bondMenu(x,y,s,bond);
    if(atom>=0&&!selected.includes(atom+1))viewer.selectAtoms([atom]);
    const ids=selected.slice(),target=atom>=0?atom+1:ids[0];
    const items=[];
    if(target)items.push(['pencil','编辑原子 #'+target,()=>atomProperties(s,target)],
      ['move','移动选区',()=>setEditMode('move')]);
    if(ids.length>1)items.push(['rotate-3d','旋转选区',()=>setEditMode('turn')]);
    if(ids.length===2)items.push(['link-2','编辑两原子之间的键',()=>bondMenu(x,y,s,{indices:ids})]);
    if(ids.length){
      const edit=(action,extra={})=>applyStroke(s,'edit',{action,indices:ids,...extra},action==='delete'?[]:ids);
      items.push(null,['sparkles','预览补氢',()=>{assertCurrent(s.state,s.model);return previewEdit('saturate',{indices:ids});}],
        ['lock','固定选中原子',()=>edit('fix',{fixed:true})],['unlock','解锁选中原子',()=>edit('fix',{fixed:false})],
        ['trash-2','删除选中原子',()=>edit('delete')],null);
    }
    items.push(['scan','居中复位',()=>viewer.reset()],['box','显示 / 隐藏晶胞',()=>manual('box')],
      ['check-square','全选原子',()=>manual('all')],['x','取消选择',()=>viewer.clearSelection()],
      ['activity','预览去重叠',()=>previewEdit('relax',{})],
      ['palette','显示与材质',()=>{const host=id('canvas');host.dispatchEvent(new CustomEvent('model-menu',{detail:{x,y,appearance:true},bubbles:true}));}]);
    StudioWorkbench.menu(x,y,items);
  }
  function cancelStroke(){
    if(!stroke)return;
    const s=stroke;stroke=null;
    if(previewId){cancelAnimationFrame(previewId);previewId=0;}
    if(s.preview&&shownModel===s.model)viewer.editor.preview(null);
    if(s.host.hasPointerCapture(s.pointer))s.host.releasePointerCapture(s.pointer);
    id('guide').hidden=true;id('gesture').textContent=toolSpecs.find(([name])=>name===editMode)[3];
  }
  function transformStroke(s,x,y,preview){
    const dx=x-s.x,dy=y-s.y,m=s.view.matrix;
    const delta=Math.hypot(dx,dy);
    let args;
    if(s.tool==='move'){
      const now=viewer.editor.unproject(x,y,s.anchor);
      const vector=now.map((v,i)=>v-s.start[i]);
      args={action:'translate',vector,indices:s.ids};
      if(preview){
        for(let p=0;p<s.xyz.length;p++)s.preview[p]=s.xyz[p]+vector[p%3];
        id('gesture').textContent='平移 '+Math.hypot(...vector).toFixed(3)+' Å';
      }
    }else{
      const axis=[0,1,2].map(i=>(dy*m[i]+dx*m[i+3])/(delta||1)),degrees=delta*180/Math.max(180,Math.min(s.rect.width,s.rect.height));
      args={action:'rotate',axis,degrees,pivot:s.center,indices:s.ids};
      if(preview){
        const t=degrees*Math.PI/180,c=Math.cos(t),u=Math.sin(t),[a,b,d]=axis,h=s.center;
        for(let p=0;p<s.xyz.length;p+=3){
          const X=s.xyz[p]-h[0],Y=s.xyz[p+1]-h[1],Z=s.xyz[p+2]-h[2],q=(a*X+b*Y+d*Z)*(1-c);
          s.preview[p]=h[0]+X*c+(b*Z-d*Y)*u+a*q;
          s.preview[p+1]=h[1]+Y*c+(d*X-a*Z)*u+b*q;
          s.preview[p+2]=h[2]+Z*c+(a*Y-b*X)*u+d*q;
        }
        id('gesture').textContent='旋转 '+degrees.toFixed(1)+'°';
      }
    }
    if(preview)viewer.editor.preview(s.zero,s.preview);
    return args;
  }
  function showPreview(){
    previewId=0;
    const s=stroke;
    if(!s||!s.moved||page!=='modeling')return;
    if(s.preview){transformStroke(s,s.cx,s.cy,true);return;}
    if(!s.anchor||!['bond','draw'].includes(s.tool))return;
    const guide=id('guide'),[x,y]=viewer.editor.point(s.anchor),dx=s.cx-x,dy=s.cy-y;
    guide.hidden=false;guide.style.left=x+'px';guide.style.top=y+'px';
    guide.style.width=Math.hypot(dx,dy)+'px';guide.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
    const point=viewer.editor.unproject(s.cx,s.cy,s.anchor);
    id('gesture').textContent='投影平面距离 '+Math.hypot(...point.map((v,i)=>v-s.anchor[i])).toFixed(3)+' Å';
  }
  function beginStroke(e){
    if(e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey||e.altKey||editMode==='select'||e.target.closest('.m21-geo-bar'))return;
    if(stroke||busy||running||currentWorker){e.stopPropagation();return;}
    const host=e.currentTarget,rect=host.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const {atom=-1,bond}=shownModel?viewer.editor.pick(x,y,true):{};
    if(atom<0&&!bond&&editMode!=='draw')return;
    if(atom<0&&['move','turn'].includes(editMode))return;
    e.preventDefault();e.stopPropagation();
    const s={...strokeState(),host,pointer:e.pointerId,tool:editMode,rect,x,y,atom,bond,order:val('order'),element:raw('pen')};
    if(atom>=0)s.anchor=xyzOf(s.model.atoms[atom]);
    if(['move','turn'].includes(s.tool)){
      if(!selected.includes(atom+1))viewer.selectAtoms([atom]);
      s.ids=selected.slice();s.zero=s.ids.map(i=>i-1);
      if(s.zero.some(i=>s.model.atoms[i].fixed))return toast('选区含固定原子，请先解锁或取消选中。');
      if(s.tool==='turn'&&s.ids.length<2)return toast('请先用 Ctrl 单击或 Shift 框选至少两个原子。');
      s.start=viewer.editor.unproject(x,y,s.anchor);s.center=[0,0,0];
      s.xyz=new Float64Array(3*s.zero.length);s.preview=new Float64Array(s.xyz.length);
      for(let j=0;j<s.zero.length;j++){
        const v=xyzOf(s.model.atoms[s.zero[j]]);
        s.xyz.set(v,3*j);
        for(let d=0;d<3;d++)s.center[d]+=v[d]/s.zero.length;
      }
    }
    stroke=s;host.setPointerCapture(e.pointerId);
  }
  async function endStroke(e){
    const s=stroke;if(!s||s.pointer!==e.pointerId)return;
    e.preventDefault();e.stopPropagation();
    const x=e.clientX-s.rect.left,y=e.clientY-s.rect.top,moved=Math.hypot(x-s.x,y-s.y)>3;
    cancelStroke();
    if(page!=='modeling'||x<0||y<0||x>s.rect.width||y>s.rect.height)return;
    assertCurrent(s.state,s.model);
    if(s.preview)return moved?applyStroke(s,'edit',transformStroke(s,x,y,false),s.ids):undefined;
    if(s.bond&&!moved)return setBond(s,s.bond.indices,s.tool==='erase'?0:s.order);
    if(s.tool==='erase')return !moved&&s.atom>=0?applyStroke(s,'edit',{action:'delete',indices:[s.atom+1]}):undefined;
    if(s.atom>=0&&!moved)return viewer.selectAtoms([s.atom]);
    const target=s.model?viewer.editor.pick(x,y).atom:-1;
    if(s.atom>=0&&target>=0)return target!==s.atom?setBond(s,[s.atom+1,target+1],s.order):undefined;
    if(s.tool==='bond')return toast('请将连线拖到另一个原子。');
    if(s.tool!=='draw'||s.bond||target>=0)return;
    if(!s.model){
      const k=Math.max(1,Math.min(s.rect.width,s.rect.height)/8);
      s.view={matrix:[1,0,0,0,1,0,0,0,1],origin:[0,0,0],scale:k,extent:4,panX:0,panY:0,magnification:1};
      const atoms=[{element:s.element,x:(x-s.rect.width/2)/k,y:(s.rect.height/2-y)/k,z:0}];
      return applyStroke(s,'place',{name:raw('name')||'Model',atoms,...geometry()},[1]);
    }
    const [X,Y,Z]=viewer.editor.unproject(x,y,s.anchor);
    const atoms=[{element:s.element,x:X,y:Y,z:Z}];
    const args=s.atom>=0?{action:'draw',anchor:s.atom+1,order:s.order,atoms}:{action:'append',atoms};
    return applyStroke(s,'edit',args,[s.model.atoms.length+1]);
  }
  function bindDrawing(){
    const host=root.querySelector('.m21-view');
    for(const b of root.querySelectorAll('[data-draw]'))b.onclick=()=>setEditMode(b.dataset.draw);
    id('pen').onchange=()=>setEditMode('draw');
    id('order').onchange=()=>setEditMode(editMode==='draw'?'draw':'bond');
    id('canvas').addEventListener('model-menu',e=>{if(!e.detail.appearance)editMenu(e);});
    host.addEventListener('pointerdown',beginStroke,true);
    host.addEventListener('pointermove',e=>{
      const s=stroke;if(!s||s.pointer!==e.pointerId)return;
      e.stopPropagation();s.cx=e.clientX-s.rect.left;s.cy=e.clientY-s.rect.top;
      s.moved ||= Math.hypot(s.cx-s.x,s.cy-s.y)>3;
      if(!previewId)previewId=requestAnimationFrame(showPreview);
    },true);
    host.addEventListener('pointerup',e=>endStroke(e).catch(report),true);
    for(const event of ['pointercancel','lostpointercapture'])host.addEventListener(event,e=>{if(stroke?.pointer===e.pointerId)cancelStroke();},true);
    host.addEventListener('wheel',e=>{if(stroke){e.preventDefault();e.stopPropagation();}},{capture:true,passive:false});
    host.addEventListener('dblclick',e=>{if(editMode!=='select')e.stopPropagation();},true);
    document.addEventListener('keydown',e=>{
      if(page==='modeling'&&e.key==='Escape'&&(stroke||editMode!=='select')&&!$('dialog').open){
        e.stopPropagation();e.preventDefault();setEditMode('select');
      }
    },true);
    window.addEventListener('blur',cancelStroke);
    setEditMode('select');
  }

  function prepare(){
    if(root.firstElementChild)return;
    const tplOptions=(M.templates||[]).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.category+' · '+t.name)+'</option>').join('');
    root.innerHTML='<div class="m21-head">'+line([button('import','导入','folder-open'),button('current','当前帧','scan'),button('undo','撤销','undo-2'),button('redo','重做','redo-2'),button('optimize','预优化','activity'),button('geometryDraft','几何优化','move-3d'),'<button class="btn" id="m21-cancel" data-m21="cancel" hidden>取消处理</button>'])+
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
        line([button('saturate','补氢'),button('relax','去重叠'),button('measure','测量')])+line([fixedSelect(),button('fix','固定'),button('unfix','解锁')]),true)+
      panel('晶胞与周期','<textarea id="m21-cell" aria-label="晶胞矢量" placeholder="A、B、C 三行矢量 · Å"></textarea>'+
        line(['<select aria-label="周期方向" id="m21-pbc">'+opt(['NONE','XYZ','XY','XZ','YZ','X','Y','Z'])+'</select>',button('cell','更新晶胞')])+
        line([field('counts','2 2 1','扩胞倍数'),button('repeat','扩胞')])+line([button('center','居中'),button('wrap','周期包裹')]))+
      panel('表面与填充','<div class="m21-muted">晶面指数 · 层数 · 真空 / Å</div>'+line([field('miller','0 0 1','晶面指数'),field('layers','3','层数'),field('vacuum','15','真空层 Å')])+button('slab','生成表面')+
        '<div class="m21-muted">使用上方坐标片段 · 数量与最小间距 / Å</div>'+line([field('count','1','数量'),field('cutoff','1.6','间距'),button('pack','填充')]))+
      panel('吸附与界面','<div class="m21-muted">吸附片段沿用坐标区，位点使用当前选区</div>'+line([field('height','2.0','间距 Å'),field('anchor','1','锚点编号'),button('adsorb','放置片段')])+
        '<div class="m21-muted">界面 · 沿用上方间距和真空值</div><label class="m21-tick"><input type="checkbox" id="m21-strain"> 允许上层匹配底层晶格</label>'+
        '<input type="file" hidden id="m21-upper">'+button('interface','导入上层结构','layers-3'))+
      modelOptions()+panel('版本与检查','<select id="m21-history" aria-label="模型版本"></select>'+line([button('restore','切换版本'),button('check','检查短接触')]))+
      '</div><article class="card m21-stage"><div class="m21-stagehead"><div class="m21-line">'+ '<button class="btn" type="button" data-m21="togglePanel" title="显示或隐藏编辑栏" aria-label="显示或隐藏编辑栏">'+icon('panel-left-close')+'</button>' +'<strong id="m21-title">建模</strong></div>'+
      '<div class="m21-line"><select id="m21-style" aria-label="模型样式"><option value="ball">球棍</option><option value="space">空间填充</option><option value="stick">棍状</option></select>'+
      button('fit','复位')+button('box','晶胞')+'</div></div>'+toolRow()+
      '<div class="m21-view"><div id="m21-canvas"></div><div id="m21-empty"><span>'+icon('box')+'</span>选择「绘制」放置第一个原子，也可使用模板或导入结构</div>'+
      '<div id="m21-guide" hidden></div><div id="m21-gesture"></div>'+
      '<div id="m21-geo-bar" class="m21-geo-bar" hidden><span id="m21-geo-label"></span><input id="m21-geo-range" type="range"><input id="m21-geo-val" type="number" step="any"><small id="m21-geo-unit"></small><button type="button" class="btn primary" data-m21="geoApply">调整</button></div>'+
      '</div>'+
      '<div class="m21-foot"><span id="m21-summary"></span><span id="m21-result" role="status"></span></div></article></div>';
    lucide.createIcons({root});
  }
  function build(){
    prepare();
    const stageTheme=StudioAppearance.stageTheme()||{bg:'#111e34',dark:true,glow:'#385471'};
    viewer=MoleculeViewer.create(id('canvas'),{editable:true,dark:stageTheme.dark,background:stageTheme.bg,glow:stageTheme.glow,onPick:()=>{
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
    bindDrawing();
    const setVariant=()=>{id('dopant').hidden=raw('variant')!=='replace';id('ads-options').hidden=raw('variant')!=='adsorb';};
    id('variant').onchange=setVariant;setVariant();
    id('cif').onchange=wrap(async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      if(file.size>4000000)throw Error('请选择小于 4 MB 的 CIF 文件。');
      await showComputed('crystal',{action:'expand',text:await file.text(),name:file.name,runtime:raw('python')});
    });
    root.addEventListener('click',e=>{
      const b=e.target.closest('[data-m21]');if(!b||b.disabled)return;
      if(b.dataset.m21==='cancel'){
        if(running)api.modelCompute({action:'cancel'}).catch(report);
        else currentWorker?.cancel();
        return;
      }
      if(busy)return;
      busy=true;Promise.resolve().then(()=>manual(b.dataset.m21)).catch(report).finally(()=>{busy=false;});
    });
    id('upper').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      const original=active,version=active.summary().version;
      try{
        if(file.size>16000000)throw Error('请导入单帧结构。');
        const upper=(await background('import',{text:await file.text(),name:file.name})).model;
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
  }
  document.addEventListener('keydown',e=>{
    if(page!=='modeling'||$('dialog')?.open||!active||busy||e.defaultPrevented||e.isComposing||e.altKey)return;
    const tag=document.activeElement?.tagName;
    if(['INPUT','TEXTAREA','SELECT'].includes(tag)||document.activeElement?.isContentEditable||document.activeElement?.closest('#ai'))return;
    const mod=e.ctrlKey||e.metaKey;
    if(mod&&e.key.toLowerCase()==='z'&&!e.shiftKey){e.preventDefault();wrap(()=>invoke('studio_structure_history',{action:'undo'}))();return;}
    if((mod&&e.key.toLowerCase()==='y')||(mod&&e.shiftKey&&e.key.toLowerCase()==='z')){e.preventDefault();wrap(()=>invoke('studio_structure_history',{action:'redo'}))();return;}
    if(mod&&e.key.toLowerCase()==='a'){e.preventDefault();const m=active.model();if(m&&viewer)viewer.selectAtoms(m.atoms.map((_,i)=>i));return;}
    if((e.key==='Delete'||e.key==='Backspace')&&!e.repeat&&!mod&&selected.length){e.preventDefault();wrap(()=>applyStroke(strokeState(),'edit',{action:'delete',indices:selected.slice()}))();return;}
    if(e.key==='Escape'&&selected.length&&viewer){e.preventDefault();viewer.clearSelection();selected=[];id('ids').value='';id('hint').textContent='';syncGeoPill();}
  });
  function report(err){toast(displayError(err),5500);}
  function result(s){if(id('result')){id('result').textContent=s;id('result').title=s;}}
  function mount(){
    if(!viewer)build();
    active=session();
    paint();
    requestAnimationFrame(()=>{if(page==='modeling'){viewer.resize();$('crumb').textContent=active.model()?.name||'建模';}});
  }
  function open(){
    if(page!=='modeling'){
      const prior=window.modelViewer?.();
      previousFrame=captureFrame(prior);
      go('modeling');
    }
    if(!viewer||active!==session())mount();
  }
  function paint(){
    const state=active.summary(),model=active.model();
    if(painted===state.version&&shownModel===model)return;
    cancelStroke();
    const current=viewer.getScene(),keep=shownModel&&model&&current&&current.symbols.length===model.atoms.length&&shownModel.name===model.name;
    const camera=keep?viewer.getCamera():null,editingCamera=drawingViews.get(model);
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
    const named=Object.keys(model?.rules||{});
    id('r-saved').innerHTML=named.length?named.map(k=>'<option>'+esc(k)+'</option>').join(''):'<option value="">已保存的规则</option>';
    const report=model?.packing;
    id('fill-report').textContent=report?'区域 '+report.volume.toFixed(1)+' Å³　·　种子 '+report.seed+'　·　'+report.components.map(p=>p.name+' × '+p.count).join('，')+'。离子总电荷请在计算设置中核对。':'';
    if(!model){id('title').title='';$('crumb').textContent='建模';return;}
    if(state.fixedCount)id('summary').textContent+='　·　固定 '+state.fixedCount;
    viewer.load(M.xyz(model),{bondEdits:model.bondEdits,bondGroups:M.manualGroups(model),vectors:model.cell,periodic:model.periodic.map((v,i)=>v?'XYZ'[i]:'').join(''),showBox:!!model.cell,wrap:false});
    if(editingCamera)viewer.editor.restore(editingCamera);else if(camera)viewer.setCamera(camera);else viewer.fit();
    id('title').title=model.name;
    $('crumb').textContent=model.name;
  }
  const candidates=new WeakMap(),previews=new WeakMap(),jobs=new Map();
  let running=null,sequence=0,currentWorker;
  function launchSnapshot(text){
    const state=session(),model=state.model();
    return M.linkedSnapshot(text,model,state.summary().version);
  }
  function bindJob(job,text){
    const snapshot=job.modelSnapshot||launchSnapshot(text);
    if(!job.file||!snapshot)return;
    job.modelSnapshot=snapshot;
    jobs.set(job.file,snapshot);if(jobs.size>5)jobs.delete(jobs.keys().next().value);
  }
  function captureFrame(v){
    if(!v?.getScene())return null;
    const frame=v.getRenderFrame(),tracked=v===view&&trajectory;
    const managed=!!tracked?.managed;
    const snapshot=managed?(source?.modelSnapshot||jobs.get(source?.file)):null;
    const trace=tracked?{file:tracked.file||tracked.name,frame:currentFrame+1,step:tracked.steps?.[currentFrame]??null,
      segment:(activeStructure?.segment||0)+1,job:managed?source?.file:undefined}:null;
    return {frame,managed,snapshot,trace,project:projectKey(),runType:managed?source?.runType:null,
      indexed:!!tracked?.indexed,typeMap:tracked?.display?.typeMap,
      actualCell:!!tracked?.display?.frameVectors?.[currentFrame]};
  }
  async function currentFrameArgs(args={}){
    const saved=page==='modeling'&&previousFrame?.project===projectKey()?previousFrame:null;
    const context=saved||captureFrame(page==='modeling'?view:window.modelViewer?.()||view);
    if(!context)throw Error('当前没有可读取的结构或轨迹。');
    const {frame,managed,snapshot,trace}=context;
    const opts=frame.visual.options;
    // Reading the indexed frame again avoids mixing the slider's new index with a pending render.
    const sourceText=context.indexed?await api.xyzFrame(trace.file,trace.frame-1):frame.xyz;
    const input={text:sourceText,format:'xyz',typeMap:context.typeMap,name:trace?'Frame-'+trace.frame:'Model'};
    const m=(sourceText.length>200000?await background('import',input):M.parse(input)).model;
    const actualCell=!!m.cell||context.actualCell;
    if(!m.cell&&opts.vectors&&!opts.estimated){m.cell=opts.vectors;m.periodic='XYZ'.split('').map(k=>(opts.periodic||'').includes(k));}
    if(context.project!==projectKey())throw Error('工程已切换，请重新选择轨迹。');
    const out=M.frameModel(m,snapshot,{managed,atomOrder:args.atomOrder,source:trace});
    if(context.runType==='CELL_OPT'&&!actualCell)out.warnings.push('本帧缺少独立的晶胞记录，请核对变胞轨迹对应步号和晶胞。');
    return out;
  }
  async function frameDraft({runType='GEO_OPT',apply=false,atomOrder}={}){
    const owner=projectKey(),before=draft,frame=await currentFrameArgs({atomOrder}),model=frame.model;
    const generated=typeof Worker==='function'?(await background('draft',{runType},model)).result:M.draft(model,{runType});
    const out={name:model.name,text:generated.text,model,warnings:frame.warnings.concat(generated.warnings),applied:false};
    if(apply){
      if(projectKey()!==owner||draft!==before)throw Error('工程或输入已切换，请重新选择帧。');
      if(draft.dirty)throw Error('请先保存当前输入草稿。');
      session().invoke('create',model);acceptStructureDraft({...out,dir:''});out.applied=true;
    }
    return out;
  }
  function shown(state,model,action,version,display){
    if(session()!==state)throw Error('工程已切换，请重试。');
    const out=state.applyWorkerResult(model,action,version||undefined);
    if(display!==false)open();
    if(page==='modeling'){active=state;paint();}
    return {...out,viewUpdated:page==='modeling'};
  }
  function assertCurrent(state,ref){
    if(state!==session()||state.model()!==ref)throw Error('工程或模型已更改，请重新生成预览。');
  }
  function activity(label=''){
    if(!id('cancel'))return;
    id('cancel').hidden=!label;
    if(label)result(label);
  }
  async function previewTask(key,args,state){
    if(!api.modelCompute)throw Error('请使用桌面版进行预优化与空间群分析。');
    const ref=state.model(),version=state.summary().version,prior=previews.get(state);
    const current=prior?.ref===ref&&prior?.key===key?prior:null;
    if(args.action==='cancel')return api.modelCompute({action:'cancel'});
    if(args.action==='status')return {running:running?.state===state,preview:current?.summary||null};
    if(args.action==='discard'){if(current)previews.delete(state);return {discarded:!!current};}
    if(args.action==='accept'){
      if(!current||current.summary.token!==args.token)throw Error('预览已失效，请重新生成并核对。');
      const out=shown(state,current.model,key,version,args.display);
      previews.delete(state);return out;
    }
    if(running||currentWorker)throw Error('另一个建模任务正在执行。');
    if(!ref&&!['detect','expand'].includes(args.action))throw Error('请先创建或导入结构。');
    const task={state,ref,key};running=task;
    activity(args.action==='detect'?'正在检测可选组件…':key==='optimize'?'正在预优化…':'正在分析晶体结构…');
    try{
      const {model,...summary}=await api.modelCompute({...args,action:args.action==='preview'?'preopt':args.action,
        model:['expand','detect'].includes(args.action)?undefined:ref});
      assertCurrent(state,ref);
      if(!model)return summary;
      summary.token='preview-'+(++sequence)+'-'+version;summary.atomCount=model.atoms.length;
      summary.sourceVersion=version;
      if(summary.curve?.length>70){
        const curve=summary.curve;
        summary.curve=curve.filter((v,i)=>i%Math.ceil(curve.length/64)===0||i===curve.length-1);
      }
      previews.set(state,{model:{...model,...(version?{parentVersion:version}:{})},ref,key,summary});
      return summary;
    }finally{running=null;activity();if(active===state)result('');}
  }
  async function dynamicSeries(rule,args,state){
    const tr=trajectory,scene=view?.getScene(),ref=state.model();
    if(!tr||!scene)throw Error('请先在分析页载入轨迹。');
    const first=args.first??1,last=args.last??tr.frames,stride=args.stride??1;
    if(![first,last,stride].every(x=>Number.isSafeInteger(x)&&x>0)||first>last||last>tr.frames)throw Error('请核对帧区间与步长。');
    const snapshot=tr.managed&&(source?.modelSnapshot||jobs.get(source?.file));
    if((rule.group||rule.kind)&&!snapshot)throw Error('此轨迹缺少已核对的 KIND 或原子分组，请改用元素或几何规则。');
    const atoms=snapshot?.model?.atoms||scene.symbols.map(element=>({element}));
    const options={first,last,stride,rule,name:tr.name,indexed:!!tr.indexed,raw:tr.indexed?undefined:tr.raw,
      typeMap:tr.display?.typeMap,steps:tr.steps,offset:args.offset??0,limit:Math.min(2000,args.limit??100),atoms,
      manualCell:scene.manualCell,frameVectors:scene.frameVectors,requiresCells:tr.managed&&source?.runType==='CELL_OPT',
      cell:scene.estimated?null:scene.vectors,periodic:'XYZ'.split('').map(k=>!scene.estimated&&scene.periodic.includes(k))};
    const out=await background('series',options,null,tr);
    assertCurrent(state,ref);
    if(tr!==trajectory)throw Error('轨迹已更换，请重新分析。');
    return {...out,sourceFile:tr.file||tr.name,first,last,stride,rule};
  }
  async function analyzeRule(){
    const name=raw('r-saved');
    const info=await invoke('studio_structure_rules',{operation:'series',name,limit:2000});
    if(page!=='modeling')return;
    const tr=trajectory;
    const toFrame=async point=>{
      if(trajectory!==tr)throw Error('轨迹已更换，请重新分析。');
      go('structure');await setFrame(point.frame-1);
      const m=(await currentFrameArgs()).model;
      const {ids}=await background('rules',{rule:info.rule},m);
      if(trajectory===tr&&currentFrame===point.frame-1)view.selectAtoms(ids.map(i=>i-1));
    };
    modal('动态分组 · '+name,
      '<p>统计 '+info.samples+' 帧，成员变化 '+info.changes+' 次。每帧重新筛选。</p>'+
      '<p class="note">最少 '+info.minimum.count+' 个原子（第 '+info.minimum.frame+' 帧），最多 '+info.maximum.count+' 个原子（第 '+info.maximum.frame+' 帧）。</p>'+
      (info.firstChanges.length?'<select id="m22-change" aria-label="成员变更">'+info.firstChanges.map((p,i)=>'<option value="'+i+'">第 '+p.frame+' 帧 · '+p.count+' 个原子</option>').join('')+'</select>':'')+
      (info.changes>50?'<p class="note">列出前 50 次变更。</p>':''),
      [['关闭'],['导出 CSV',async()=>{
        const lines=['frame,step,count'];
        let pageData=info;
        while(true){
          lines.push(...pageData.points.map(p=>[p.frame,p.step,p.count].join(',')));
          if(pageData.points.at(-1).frame>=info.last)break;
          if(trajectory!==tr)throw Error('轨迹已更换，请重新导出。');
          pageData=await invoke('studio_structure_rules',{operation:'series',name,first:pageData.points.at(-1).frame+1,last:Math.min(info.last,pageData.points.at(-1).frame+2000),limit:2000});
        }
        await api.save('group-counts.csv',lines.join('\n')+'\n');return false;
      }],['查看最多帧',()=>toFrame(info.maximum)],...(info.firstChanges.length?[['查看变化',()=>toFrame(info.firstChanges[+$('m22-change').value]),true]]:[])]);
  }
  async function advanced(key,args,state){
    const ref=state.model(),version=state.summary().version;
    if(args.version!=null&&args.version!==version)throw Error('模型版本已改变。');
    if(key==='optimize'||key==='crystal')return previewTask(key,args,state);
    if(!ref)throw Error('请先创建或导入结构。');
    if(key==='candidates'){
      let set=candidates.get(state);
      if(args.action==='discard'){candidates.delete(state);return {discarded:true};}
      if(args.action==='generate'){
        const response=await background('candidates',args,ref);
        assertCurrent(state,ref);
        set={ref,rows:response.rows};candidates.set(state,set);
      }
      if(set?.ref!==ref)throw Error('请先为当前版本生成候选构型。');
      const {rows}=set;
      if(['generate','list'].includes(args.action))return {version,candidates:rows.map(({index,label,site,model})=>({index,label,site,name:model.name,atomCount:model.atoms.length}))};
      if(args.action==='batch'){
        const selected=args.selected||rows.map(r=>r.index),runType=args.runType||'GEO_OPT';
        const chosen=M.indices({atoms:rows},selected).map(i=>({...rows[i].model,parentVersion:version}));
        const data=await background('batch',{runType,models:chosen});
        assertCurrent(state,ref);
        if(!window.StudioTasks?.importCandidates)throw Error('请先打开工作流。');
        return await StudioTasks.importCandidates(data.rows,{runType});
      }
      const row=rows[(args.index??1)-1];
      if(!row)throw Error('请选择有效的候选编号。');
      if(args.action==='export')return {...row,version};
      return shown(state,{...row.model,parentVersion:version},key,version,args.display);
    }
    if(key==='fill'){
      const response=await background('fill',args,ref);
      assertCurrent(state,ref);
      return {...shown(state,response.model,key,version,args.display),report:response.report};
    }
    if(key==='rules'){
      if(args.operation==='get')return {version,rules:ref.rules||{}};
      const name=String(args.name||'').trim(),rule=args.rule||(Object.hasOwn(ref.rules||{},name)&&ref.rules[name]);
      if(!rule||!Object.keys(rule).length)throw Error('请指定一项筛选条件或选择已保存的分组规则。');
      if(args.operation==='series')return await dynamicSeries(rule,args,state);
      const model=args.source==='current'?(await currentFrameArgs(args)).model:ref;
      const {ids}=await background('rules',{rule},model);assertCurrent(state,ref);
      const out={version,indices:ids,count:ids.length,rule,source:model.frameSource};
      if(args.operation==='save'){
        if(!name||name.length>36||['constructor','prototype','__proto__'].includes(name))throw Error('请使用 1 至 36 个字符的规则名称。');
        if(Object.keys(ref.rules||{}).length>=100&&!Object.hasOwn(ref.rules,name))throw Error('每个模型最多保留 100 条规则。');
        const next={...ref,rules:{...ref.rules,[name]:rule}};
        Object.assign(out,shown(state,next,'rule',version,args.display));
      }
      if(args.operation==='evaluate')return out;
      if(args.source==='current'){
        if(args.operation==='fix')throw Error('请将当前帧导入建模后再编辑约束。');
        return out;
      }
      if(args.operation==='fix'){
        if(!ids.length)throw Error('没有符合条件的原子。');
        return {...out,...await action('fix',{indices:ids,fixedAxes:args.fixedAxes||'XYZ',version,display:args.display})};
      }
      if(args.display!==false)open();
      if(page==='modeling'){
        viewer.selectAtoms(ids.map(i=>i-1));
        if(args.operation==='color'&&ids.length)viewer.styleAtoms(ids.map(i=>i-1),{color:args.color||'#f1ae50'});
        result('已选 '+ids.length+' 个原子');
      }
      return out;
    }
  }
  function background(op,args,model,tr){
    return new Promise((resolve,reject)=>{
      if(currentWorker||running)throw Error('已有建模任务正在处理，请等待或取消。');
      const worker=new Worker('modeling21.worker.js');
      const finish=(fn,value)=>{
        if(currentWorker?.worker!==worker)return;
        worker.terminate();currentWorker=null;
        if(!running){activity();result('');}fn(value);
      };
      currentWorker={worker,cancel:()=>finish(reject,Error('已取消后台处理。'))};
      activity('正在处理…');
      worker.onerror=e=>finish(reject,Error(e.message||'建模后台进程启动失败。'));
      worker.onmessage=async e=>{
        if(e.data.progress){result('已分析 '+e.data.progress+' 帧…');return;}
        if(tr&&Number.isInteger(e.data.frame)){
          try{
            if(tr!==trajectory)throw Error('轨迹已切换。');
            const frameText=await api.xyzFrame(tr.file,e.data.frame);
            if(currentWorker?.worker===worker)worker.postMessage({frameText});
          }catch(error){finish(reject,error);}
          return;
        }
        e.data.error?finish(reject,Error(e.data.error)):finish(resolve,e.data);
      };
      try{worker.postMessage({op,args,model});}catch(e){finish(reject,e);}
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
    return ['check','export','draft'].includes(op)&&state.model().atoms.length>1000;
  }
  async function invoke(name,args={}){
    const state=session(),key=name.replace(/^studio_structure_/,'');
    let out;
    if(['optimize','crystal','rules','candidates','fill'].includes(key))return await advanced(key,args,state);
    if(key==='import'&&args.source==='current'){
      const ref=state.model(),frame=await currentFrameArgs(args);
      assertCurrent(state,ref);
      out=state.invoke('create',{...frame.model,version:args.version});out.warnings=frame.warnings;
    }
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
    if(['create','place','clear','edit','import','history'].includes(key)){
      if(args.display!==false)open();
      if(page==='modeling'){
        active=state;paint();
        out.viewUpdated=shownModel===state.model()&&(shownModel?viewer.getScene()?.symbols.length===out.atomCount:id('canvas').hidden);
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
  async function previewHydrogens(indices){
    const state=session(),ref=state.model(),version=state.summary().version;
    if(!ref)throw Error('请先绘制或导入结构。');
    const {model}=await background('edit',{action:'saturate',indices},ref);
    assertCurrent(state,ref);
    if(page!=='modeling')return;
    const before=ref.atoms.length,added=model.atoms.length-before,links=model.bondEdits.slice(-added);
    const sites=new Set(links.map(([i])=>i)),scope=indices?'选区 · '+indices.length+' 个原子':'整个模型';
    const details=links.slice(0,12).map(([i,j])=>{
      const h=model.atoms[j-1],host=ref.atoms[i-1];
      return host.element+i+' → H'+j+'    '+xyzOf(h).map(x=>x.toFixed(4)).join('    ');
    });
    const large=model.atoms.length>3500;
    const tag=ref.bondEdits?.length?'手动键级优先':'按已有配位推断单键';
    const active=()=>page==='modeling'&&session()===state&&state.model()===ref;
    modal('补氢预览','<section class="m222-hydrogen"><div class="m222-h-summary"><span>'+scope+
      '</span><strong>'+sites.size+' 个位点</strong><b>＋ '+added+' H</b></div>'+
      (large?'':'<div class="m22-view" id="m222-h-model"></div>')+
      '<div class="m222-h-legend">'+(large?'仅显示新增氢的坐标样例':'<i></i>新增氢原子　·　拖动旋转，滚轮缩放')+'</div>'+
      '<div class="note">'+tag+'，按 C、N、O、Si 的中性价态补氢。请核对质子化状态。</div>'+
      '<details><summary>新增坐标 · Å'+(added>12?'（前 12 个）':'')+'</summary><pre class="m21-proposal">'+esc(details.join('\n'))+'</pre></details></section>',
      [['取消'],['添加 '+added+' 个氢',()=>{
        if(!active())throw Error('模型已变化，请重新预览。');
        drawingViews.set(ref,viewer.editor.view());
        const next=shown(state,model,'saturate',version,true);
        result('已添加 '+added+' 个氢原子　·　Ctrl + Z 撤销');
        return next;
      },true]]);
    if(!large){
      const preview=modelPreview($('m222-h-model'),model);
      preview.viewer.styleAtoms(links.map(([,j])=>j-1),{color:'#58d9ce'});
      preview.viewer.setView('z');preview.viewer.zoom(.89);
    }
  }
  async function previewEdit(kind,args){
    if(kind==='saturate')return previewHydrogens(args.indices);
    const target=session(),version=target.summary().version;
    const out=await invoke('studio_structure_check',{...args,version,preview:kind});
    const valid=()=>page==='modeling'&&target===session()&&target.summary().version===version;
    if(!valid())throw Error('模型已变化，请重新预览。');
    if(!out.added&&!out.moved)return toast('未发现需要调整的明显重叠。');
    const title='移动 '+out.moved+' 个原子',detail='按片段平移去除重叠，最大位移 '+out.maxShift.toFixed(3)+' Å。';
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
    if(k==='hydrogenAll')return previewHydrogens();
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
    if(k==='current'){
      try{return await invoke('studio_structure_import',{source:'current'});}
      catch(error){
        if(!error.message.includes('atomOrder'))throw error;
        const owner=projectKey(),version=active.summary().version;
        return modal('核对原子顺序','<p class="note">'+esc(error.message)+'</p><label class="field"><span>按照当前帧的原子顺序，填写每个原子在提交输入中的原编号</span><textarea id="m22-remap" placeholder="2, 3, 1"></textarea></label>',
          [['取消'],['按映射载入',()=>{
            if(projectKey()!==owner)throw Error('工程已切换，请重新选择轨迹。');
            return invoke('studio_structure_import',{source:'current',atomOrder:readVector($('m22-remap').value),version:version||undefined});
          },true]]);
      }
    }
    if(k==='expand')return id('cif').click();
    if(k==='detect')return showComputed('crystal',{action:'detect',runtime:raw('python')});
    if(k==='create')return invoke('studio_structure_create',{atoms:coords(),name:raw('name'),...geometry()});
    if(['undo','redo','restore'].includes(k))return invoke('studio_structure_history',{action:k,targetVersion:val('history')});
    if(!m)throw Error('请先创建或导入结构。');
    if(k==='optimize')return openOptimizer();
    if(['primitive','conventional','symmetry'].includes(k))return showComputed('crystal',{action:k,runtime:raw('python'),tolerance:val('symprec')});
    if(k==='generate'||k==='review')return reviewCandidates(k==='generate');
    if(k==='mixture')return invoke('studio_structure_fill',{components:fillParts(),region:readVector(raw('region')),exclude:raw('exclude')?readVector(raw('exclude')):undefined,seed:val('seed'),minDistance:val('mix-gap')});
    if(k==='ruleSeries')return analyzeRule();
    if(k.startsWith('rule')){
      const useSaved=k==='ruleApply'||k==='ruleFrame';
      const data=await invoke('studio_structure_rules',{operation:k==='ruleSave'?'save':k==='ruleFrame'?'evaluate':k==='ruleColor'?'color':'select',
        source:k==='ruleFrame'?'current':'model',name:raw(useSaved?'r-saved':'r-name'),rule:useSaved?undefined:ruleArgs()});
      if(k==='ruleFrame')result('当前帧 '+data.count+' 个原子　'+data.indices.slice(0,16).join(', ')+(data.count>16?' …':''));
      return;
    }
    if(k==='draft'||k==='geometryDraft'){
      const file=await invoke('studio_structure_draft',{runType:k==='geometryDraft'?'GEO_OPT':'ENERGY'});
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
    if(k==='delete'&&args.indices?.length===m.atoms.length){M.indices(m,args.indices);return invoke('studio_structure_clear');}
    if(k==='repeat')return action(k,{counts:readVector(raw('counts'))});
    if(k==='cell')return action(k,geometry());
    if(k==='rename')return action(k,{name:raw('name')});
    if(k==='rotate')return action(k,{...args,axis:readVector(raw('axis')),degrees:val('degrees')});
    if(k==='group')return action(k,{...args,group:raw('group')});
    if(k==='fix'||k==='unfix')return action('fix',{...args,fixed:k==='fix',fixedAxes:raw('axes')});
    if(k==='replace')return action(k,{...args,element:raw('element')});
    return action(k,{...args,vector:readVector(raw('vector'))});
  }
  function setTheme(bg,dark,glow){viewer?.setBackground?.(bg,dark,glow);}
  return {open,mount,prepare,invoke,launchSnapshot,bindJob,frameDraft,archive:()=>session().archive(),restore,transfer,tools:M.tools,getViewer:()=>shownModel&&viewer||null,viewer:()=>shownModel&&viewer||null,summary:()=>session().summary(),setTheme};
})();
