'use strict';
// The active model can be the standalone example, a moved file-backed canvas,
// or the viewer hosted in an analysis panel. Always resolve it at action time.
window.modelViewer=()=>page==='project'?sceneViewer()||null:trajectory?view:null;
window.modelScene=()=>window.modelViewer()?.getScene()||null;

function mountModelTools(){
  const getViewer=()=>window.modelViewer();
  const needViewer=()=>{
    const viewer=getViewer();
    if(!viewer?.getScene()){toast('请先载入结构或轨迹。');return null;}
    return viewer;
  };
  const insert=(ref,id,title,glyph)=>{
    const b=document.createElement('button');
    b.type='button';b.id=id;b.title=title;b.className='icon';
    b.setAttribute('aria-label',title);b.innerHTML=icon(glyph);ref.before(b);return b;
  };
  const toggle=insert($('demo-grid'),'demo-cell','显示或隐藏晶胞','box-select');
  const boxEditor=insert($('demo-grid'),'demo-cell-settings','晶胞尺寸、周期与包裹','chevron-down');
  const actions=insert($('demo-fit'),'demo-actions','选择、隐藏、颜色与显示设置','mouse-pointer-2');
  const analysisToggle=insert($('view-grid'),'view-cell','显示或隐藏晶胞 · 右击设置尺寸与周期','box-select');
  const analysisActions=insert($('zoom-in'),'view-actions','选择、隐藏、颜色与晶胞设置','mouse-pointer-2');
  actions.setAttribute('aria-haspopup','menu');analysisActions.setAttribute('aria-haspopup','menu');
  // Geometry and surface appearance are independent. Both viewers (including
  // the sample, which is created asynchronously) use one window preference.
  const materialKey='cp2k.viewer.material.v1',materials=MoleculeViewer.materials;
  let material='metal';
  try{
    const stored=localStorage.getItem(materialKey);
    if(Object.hasOwn(materials,stored))material=stored;
  }catch{}
  function applyMaterial(name,persist=false){
    if(!Object.hasOwn(materials,name))return;
    material=name;
    const config=name==='custom'?StudioMaterials.current():undefined;
    view?.setMaterial(name,config);samplePreview?.setMaterial(name,config);window.StudioModeling?.getViewer()?.setMaterial(name,config);
    for(const el of all('.material-picker select')){
      el.value=name;
      el.parentElement.dataset.material=name;
      el.parentElement.querySelector('span').textContent=materials[name];
      el.title='渲染材质 · '+materials[name];
    }
    for(const b of all('#material-options [data-render]'))b.setAttribute('aria-pressed',String(b.dataset.render===name));
    if(persist)try{localStorage.setItem(materialKey,name);}
    catch{toast('材质已在当前窗口生效。');}
  }
  function materialPicker(id,menu=false){
    const label=document.createElement('label');
    label.className='material-picker';
    const select=document.createElement('select');
    select.id=id;select.setAttribute('aria-label','渲染材质');
    for(const [key,text] of Object.entries(materials))select.add(new Option(text,key));
    select.add(new Option('编辑材质…','edit'));
    label.innerHTML='<i aria-hidden="true"></i><span></span>'+icon('chevron-down');
    label.append(select);
    select.onchange=()=>{
      const next=select.value;
      if(menu)closeMenu(true);
      if(next==='edit'){
        select.value=material;StudioMaterials.edit();return;
      }
      applyMaterial(next,true);
    };
    return label;
  }
  $('demo-style').after(materialPicker('demo-material'));
  $('view-actions').before(materialPicker('view-material'));
  applyMaterial(material);
  StudioMaterials.connect(applyMaterial);
  window.addEventListener('storage',e=>{
    if(e.key===materialKey||e.key===null)applyMaterial(e.newValue||'metal');
  });
  const toolbar=document.createElement('div');toolbar.id='selection-tools';
  toolbar.innerHTML=`<button id="model-isolate" title="仅显示选中的原子 · I">${icon('scan-eye')}仅看选中</button>
    <button id="model-hide" title="隐藏选中的原子 · H">${icon('eye-off')}隐藏</button>
    <label title="为选中的原子改色" id="selection-palette">${icon('palette')}<input type="color" aria-label="选中原子颜色" id="model-color" value="#efad62"></label>
    <button id="model-all" title="恢复所有隐藏原子 · Shift H">全部</button>`;
  $('preview-selection').before(toolbar);
  const menu=document.createElement('div');
  menu.id='model-menu';menu.setAttribute('role','menu');menu.className='hide';
  document.body.append(menu);
  let openFor=null,trigger=null;
  function closeMenu(refocus=false){
    if(!openFor)return;
    show(menu,false);openFor=null;
    if(trigger){trigger.setAttribute('aria-expanded','false');if(refocus)trigger.focus();}
    trigger=null;
  }
  function colorMarkup(value,attr,title){
    return `<label class="model-chip" title="${title}"><input type="color" aria-label="${title}" value="${value}" ${attr}></label>`;
  }
  function stopPlayback(){
    if(page==='project')pausePreview();
    else if(player!==null)pause();
  }
  function editCell(v){
    const scene=v.getScene();
    if(!scene)return;
    stopPlayback();closeMenu();
    const lengths=scene.lengths||scene.suggested.cell;
    const origin=scene.vectors?scene.origin:scene.suggested.origin;
    const skew=scene.vectors&&!scene.cell,labels=skew?'ABC':'XYZ';
    const fields=(prefix,values)=>values.map((n,d)=>`<label><span>${prefix==='axis' ? labels[d]:'XYZ'[d]}</span>
      <input id="model-${prefix}-${d}" type="number" aria-label="${prefix==='axis'?'边长':'原点'} ${labels[d]}" value="${+n.toPrecision(12)}" required step="any" ${prefix==='axis'?'min="0.000001"':''}></label>`).join('');
    const note=scene.estimated||!scene.vectors?'文件没有可用晶胞。下方为当前原子范围外扩 1 Å 的参考框，做定量分析前请填写实际尺寸。':
      scene.manualCell?'当前使用手动设置的晶胞。可恢复文件中的原始晶胞。':
      scene.frameVectors?.length>1?'晶胞数据来自各轨迹帧。修改边长或原点后，全部帧使用同一个手动晶胞。':
      '晶胞来自当前结构。设置只作用于查看器，不改写结构、计算输入或原始坐标。';
    modal('晶胞与周期边界',`<div id="model-cell-form">
      <div class="model-top"><label><input type="checkbox" id="model-box-visible" ${scene.showBox||!scene.vectors?'checked':''}>显示晶胞边框</label>
        <label><input type="checkbox" id="model-wrap" ${scene.wrap?'checked':''}>按周期包裹原子</label></div>
      <div class="model-caption">${skew?'晶格矢量长度':'晶胞边长'} · Å</div><div class="model-triple">${fields('axis',lengths)}</div>
      <div class="model-caption">周期方向</div>
      <div class="model-pbc">${[0,1,2].map(d=>`<label><input id="model-pbc-${d}" type="checkbox" ${scene.periodic.includes('XYZ'[d])?'checked':''}>${labels[d]}</label>`).join('')}
        <span class="push"></span><button data-pbc="" class="btn">无周期</button><button data-pbc="XY" class="btn">${labels.slice(0,2)} 平面</button><button data-pbc="XYZ" class="btn">全周期</button></div>
      <details><summary>晶胞原点 · Å</summary><div class="model-triple">${fields('origin',origin)}</div></details>
      <p class="note">${esc(note)}${skew?' 保持现有夹角，沿三个晶格矢量设置周期。':''} 实线标出周期方向，虚线标出非周期方向。</p></div>`,
      [['恢复原始设置',()=>v.resetCell()],['取消'],['应用',()=>{
        const values=prefix=>[0,1,2].map(d=>{
          const field=$('model-'+prefix+'-'+d);
          if(!field.checkValidity()||!Number.isFinite(field.valueAsNumber))throw Error('请填写有效的晶胞尺寸和原点，边长须大于零。');
          return field.valueAsNumber;
        });
        const sides=values('axis'),offsets=values('origin');
        const periodic=[...'XYZ'].filter((_,d)=>$('model-pbc-'+d).checked).join('');
        const patch={showBox:$('model-box-visible').checked,periodic,wrap:!!periodic&&$('model-wrap').checked};
        const changed=(a,b)=>a.some((x,i)=>x!==+b[i].toPrecision(12));
        const resized=changed(sides,lengths);
        if(!scene.vectors||resized||changed(offsets,origin)){
          patch.origin=offsets;
          patch.estimated=(!scene.vectors||scene.estimated)&&!resized;
          if(skew)patch.vectors=scene.vectors.map((row,i)=>row.map(x=>x*sides[i]/lengths[i]));
          else patch.cell=sides;
        }
        v.setCell(patch);
      },true]]);
    const update=()=>{
      const hasPeriod=[0,1,2].some(d=>$('model-pbc-'+d).checked);
      $('model-wrap').disabled=!hasPeriod;if(!hasPeriod)$('model-wrap').checked=false;
    };
    for(const b of all('[data-pbc]',$('model-cell-form')))b.onclick=()=>{
      for(const d of [0,1,2])$('model-pbc-'+d).checked=b.dataset.pbc.includes('XYZ'[d]);
      update();
    };
    for(const d of [0,1,2])$('model-pbc-'+d).onchange=update;
    update();
  }
  function toggleBox(){
    const v=needViewer();if(!v)return;
    const s=v.getScene();
    if(!s.vectors)return editCell(v);
    v.setCell({showBox:!s.showBox});
  }
  for(const b of [toggle,analysisToggle]){
    b.onclick=wrap(toggleBox);
    b.oncontextmenu=e=>{e.preventDefault();const v=needViewer();if(v)editCell(v);};
  }
  boxEditor.onclick=wrap(()=>{const v=needViewer();if(v)editCell(v);});
  function openMenu(v,x,y,anchor){
    closeMenu();
    const s=v.getScene();if(!s)return;
    const n=s.indices.length,one=n===1?s.indices[0]:null,first=s.indices[0],element=s.symbols[first];
    const heading=one!==null?element+' '+(one+1):'已选 '+n+' 个原子';
    const activeColor=s.colors[first]||s.elementColors[element]||'#edb46c';
    const row=(id,glyph,name,key='',disabled=false)=>`<button role="menuitem" data-model-op="${id}" ${disabled?'disabled':''}>${icon(glyph)}<span>${esc(name)}</span><kbd>${esc(key)}</kbd></button>`;
    const ops={isolate:()=>v.showOnlySelected(),hide:()=>v.hideSelected(),all:()=>v.showAll(),fit:()=>v.fitSelection(),
      element:()=>v.selectElement(element),invert:()=>v.invertSelection(),clear:()=>v.clearSelection(),
      cell:()=>editCell(v),restore:()=>{v.showAll();v.resetColors();v.setRadius(1);v.clearSelection();}};
    menu.innerHTML=`<div class="model-menu-head"><b>${esc(heading)}</b><small>可见 ${s.symbols.length-s.hidden.length} / ${s.symbols.length}</small></div>
      ${row('isolate','scan-eye','仅显示选中','I',!n)}
      ${row('hide','eye-off','隐藏选中','H',!n)}
      ${row('all','eye','显示全部','Shift H',!s.hidden.length)}
      ${row('fit','focus','聚焦选中','F',!n)}
      <hr>${row('element','circle-dot','选择同元素'+(element?' · '+element:''),'',!element)}
      ${row('invert','flip-horizontal-2','反选可见原子')}
      ${row('clear','x','清空选择','Esc',!n)}
      <hr><div class="model-menu-line">${icon('palette')}<span>选中颜色</span>
      ${['#ec6068','#eeb569','#78c7a1','#79acd9','#b294db'].map(c=>`<button class="model-swatch" style="--paint:${c}" data-model-color="${c}" title="${c}" ${n?'':'disabled'}></button>`).join('')}
      ${colorMarkup(activeColor,'id="model-menu-color" '+(n?'':'disabled'),'自定义颜色')}</div>
      <div class="model-menu-line">${icon('circle')}<span>原子大小</span><input type="range" id="model-radius" aria-label="原子大小" min="35" max="250" step="5" value="${Math.round(s.radiusScale*100)}"><output>${Math.round(s.radiusScale*100)}%</output></div>
      ${row('restore','rotate-ccw','恢复显示与配色')}
      ${row('cell','box','晶胞尺寸与周期…')}
      <div class="model-menu-line" id="material-menu-row">${icon('orbit')}<span>渲染材质</span></div>`;
    $('material-menu-row').append(materialPicker('menu-material',true));
    applyMaterial(material);
    menu.querySelectorAll('[data-model-op]').forEach(b=>b.onclick=wrap(()=>{closeMenu(true);ops[b.dataset.modelOp]();}));
    menu.querySelectorAll('[data-model-color]').forEach(b=>b.onclick=()=>{v.setColor(b.dataset.modelColor);closeMenu(true);});
    $('model-menu-color').onchange=e=>{v.setColor(e.target.value);closeMenu(true);};
    $('model-radius').oninput=e=>{v.setRadius(+e.target.value/100);e.target.nextElementSibling.value=e.target.value+'%';};
    openFor=v;trigger=anchor||null;if(trigger)trigger.setAttribute('aria-expanded','true');
    icons();show(menu,true);menu.scrollTop=0;
    menu.style.left=Math.max(5,Math.min(x,innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=Math.max(5,Math.min(y,innerHeight-menu.offsetHeight-6))+'px';
  }
  for(const b of [actions,analysisActions])b.onclick=wrap(()=>{
    if(trigger===b)return closeMenu(true);
    const v=needViewer();if(!v)return;
    const r=b.getBoundingClientRect();openMenu(v,r.left,r.bottom+3,b);
  });
  document.addEventListener('model-menu',e=>{
    const v=e.target.id==='m21-canvas'?window.StudioModeling?.getViewer():e.target.id==='mini-view'?samplePreview:view;
    if(v)openMenu(v,e.detail.x,e.detail.y);
  });
  document.addEventListener('pointerdown',e=>{
    if(openFor&&!menu.contains(e.target)&&!trigger?.contains(e.target))closeMenu();
  },true);
  document.addEventListener('keydown',e=>{
    if(!openFor)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMenu(true);}
    else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      if(e.target.type==='range'||e.target.tagName==='SELECT')return;
      const choices=all('[role=menuitem]:not(:disabled)',menu);
      const i=choices.indexOf(document.activeElement);
      choices[(i+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length]?.focus();
      e.preventDefault();e.stopPropagation();
    }
  },true);
  window.addEventListener('resize',()=>closeMenu());
  on('model-isolate',()=>getViewer()?.showOnlySelected());on('model-hide',()=>getViewer()?.hideSelected());
  on('model-all',()=>getViewer()?.showAll());
  $('model-color').onchange=e=>getViewer()?.setColor(e.target.value);
  function selectSpecies(v,sym,e){
    if(!v)return;
    v.selectElement(sym,e.ctrlKey||e.metaKey?'add':e.altKey?'subtract':'replace');
  }
  function enhanceRows(){
    for(const r of all('#demo-elements tr')){
      if(r.dataset.element)continue;
      const name=r.cells[0],sym=name.textContent.trim(),dot=name.querySelector('i');
      if(!dot)continue;
      const original=dot.style.backgroundColor,parts=original.match(/\d+/g);
      const color=parts?.length===3?'#'+parts.map(n=>(+n).toString(16).padStart(2,'0')).join(''):'#9babc1';
      r.dataset.element=sym;r.dataset.defaultColor=color;r.tabIndex=0;r.title='选中 '+sym+' 原子 · Ctrl 增选 · Alt 减选';
      dot.outerHTML=colorMarkup(color,'data-element-color="'+esc(sym)+'"','修改 '+esc(sym)+' 的颜色');
      const eye=document.createElement('button');eye.innerHTML=icon('eye');eye.title='显示或隐藏 '+sym;
      eye.className='element-eye';eye.setAttribute('aria-label',eye.title);name.append(eye);
      eye.onclick=()=>getViewer()?.toggleElement(sym);
      name.querySelector('input').onchange=e=>getViewer()?.setColor(e.target.value,sym);
      r.onclick=e=>{if(!e.target.closest('button,label,input'))selectSpecies(getViewer(),sym,e);};
      r.onkeydown=e=>{if(e.target===r&&['Enter',' '].includes(e.key)){e.preventDefault();selectSpecies(getViewer(),sym,e);}};
    }
    icons();sync();
  }
  function enhanceLegend(){
    for(const el of all('#legend span')){
      if(el.dataset.element)continue;
      const sym=el.textContent.trim();el.dataset.element=sym;
      el.dataset.color=el.querySelector('i')?.style.backgroundColor||'';
      el.title='选择 '+sym+' · 右击隐藏或显示';el.tabIndex=0;el.setAttribute('role','button');
      el.onclick=e=>selectSpecies(view,sym,e);
      el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();selectSpecies(view,sym,e);}};
      el.oncontextmenu=e=>{e.preventDefault();view.toggleElement(sym);};
    }
    sync();
  }
  function sync(){
    const s=getViewer()?.getScene();
    const live=!!trajectory;
    for(const b of [analysisToggle,analysisActions])b.disabled=!live;
    for(const b of [toggle,boxEditor,actions])b.disabled=!sceneViewer();
    (page==='project'?toggle:analysisToggle).setAttribute('aria-pressed',String(!!s?.showBox));
    if(!s)return;
    for(const id of ['model-isolate','model-hide','model-color'])$(id).disabled=!s.indices.length;
    $('model-all').disabled=!s.hidden.length;
    $('selection-palette').classList.toggle('muted',!s.indices.length);
    const covered=new Map(),active=new Set(s.indices.map(i=>s.symbols[i])),totals=new Map();
    if(s.hidden.length)for(const symbol of s.symbols)totals.set(symbol,(totals.get(symbol)||0)+1);
    for(const i of s.hidden)covered.set(s.symbols[i],(covered.get(s.symbols[i])||0)+1);
    if(page==='project'){
      for(const r of all('#demo-elements tr[data-element]')){
        const sym=r.dataset.element,hidden=(covered.get(sym)||0)===+r.cells[1].textContent;
        r.classList.toggle('model-hidden',hidden);r.classList.toggle('model-selected',active.has(sym));
        const chip=r.querySelector('input');chip.value=s.elementColors[sym]||r.dataset.defaultColor;
        r.style.setProperty('--element',chip.value);
        const eye=r.querySelector('button');
        if(eye.getAttribute('aria-pressed')!==String(!hidden)){
          eye.setAttribute('aria-pressed',String(!hidden));eye.innerHTML=icon(hidden?'eye-off':'eye');
        }
      }
      if($('demo-elements').querySelector('[data-lucide]:not(svg)'))icons();
    }
    if(page!=='project'||liveScene){
      const pbc=s.periodic?(s.cell?s.periodic:s.periodic.replaceAll('X','A').replaceAll('Y','B').replaceAll('Z','C'))+' 周期':'非周期';
      $('traj-mode').textContent=[s.vectors?pbc:'',s.wrap?'周期包裹':''].filter(Boolean).join(' · ');
      $('traj-mode').title='按显示坐标测距，连线按共价半径估算。';
    }
    if(page!=='project'||liveScene)for(const el of all('#legend span[data-element]')){
      const sym=el.dataset.element;
      el.querySelector('i').style.backgroundColor=s.elementColors[sym]||el.dataset.color;
      el.classList.toggle('model-selected',active.has(sym));
      el.classList.toggle('model-hidden',covered.has(sym)&&covered.get(sym)===totals.get(sym));
    }
  }
  let pending=false;
  function later(){
    if(pending)return;pending=true;
    queueMicrotask(()=>{pending=false;sync();});
  }
  document.addEventListener('model-state',e=>{
    if(e.detail.kind==='load'){closeMenu();applyMaterial(material);}
    if(e.detail.kind==='cell'&&e.target.id==='canvas'&&trajectory&&!isPanel){
      const state=view.getVisualState();
      trajectory.display={...state.options};
    }
    if(e.detail.kind!=='frame')later();
  });
  new MutationObserver(enhanceRows).observe($('demo-elements'),{childList:true});
  new MutationObserver(enhanceLegend).observe($('legend'),{childList:true});
  for(const id of ['project','overview','structure'])new MutationObserver(later).observe($(id),{attributes:true,attributeFilter:['class']});
  enhanceRows();enhanceLegend();
}

