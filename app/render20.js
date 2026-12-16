'use strict';
window.StudioRender=(()=>{
  const cameraKey='cp2k.camera.v2';
  const params=[
    ['lightAngle','光源角度',-180,180,'°'],['intensity','光照强度',20,180],
    ['ao','环境光遮蔽'],['shadow','柔影'],['blur','景深模糊'],['focus','焦平面'],
    ['clipMin','起点'],['clipMax','终点']
  ];
  const el=id=>$('rs-'+id);
  function target(){
    const v=window.modelViewer?.();
    if(!v?.getScene())throw Error('请先载入结构或轨迹。');
    if(page==='project')pausePreview();
    if(v===view&&player!==null)pause();
    return v;
  }
  function surface(name){
    const menu=$('demo-material');
    if(!Object.hasOwn(MoleculeViewer.materials,name))throw Error('请选择可用的原子材质。');
    menu.value=name;menu.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function apply({indices,color,opacity,material,...options}={}){
    const v=target();
    if(material!==undefined&&!Object.hasOwn(MoleculeViewer.materials,material))throw Error('请选择可用的原子材质。');
    if(color!==undefined||opacity!==undefined)v.styleAtoms(indices??v.getScene().indices,{color,opacity});
    if(Object.keys(options).length)v.setRender(options);
    if(material!==undefined)surface(material);
    return v.getScene();
  }
  function paper({background='white',width=3840}={}){
    const v=target();v.resize();
    if(!v.getViewport().width||!v.getViewport().height)throw Error('请先展开结构视图。');
    v.getExportSize(width);
    window.openRenderExport({paper:background==='white',alpha:background==='transparent',requestedWidth:width});
  }
  function markup(scene){
    const sliders=params.map(([id,label,min=0,max=100])=>`<label class="rs-range"><span>${label}</span><input id="rs-${id}" type="range" min="${min}" max="${max}"><output id="rs-n-${id}"></output></label>`);
    const opts=bond=>Object.entries(MoleculeViewer.materials).filter(([id])=>!bond||id!=='custom')
      .map(([id,name])=>`<option value="${id}">${esc(name)}</option>`).join('');
    return `<div id="rs-studio">
      <div class="rs-left">
        <div id="rs-stage"><div id="rs-preview"></div></div>
        <div class="rs-tools"><div>${[['iso','等轴'],['x','X'],['y','Y'],['z','Z']].map(([id,text])=>`<button data-rs-view="${id}">${text}</button>`).join('')}
          <button id="rs-fit" title="适应窗口" aria-label="适应窗口">${icon('scan')}</button>
        </div><button id="rs-original">${icon('rotate-ccw')}还原预览</button></div>
      </div>
      <div class="rs-fields">
        <div class="rs-tabs">${['光照','材质','视角','剖面'].map((text,i)=>`<button data-rs-tab="${i}" aria-pressed="${!i}">${text}</button>`).join('')}</div>
        <section data-rs-pane="0">
          ${sliders.slice(0,4).join('')}<hr>${sliders.slice(4,6).join('')}
          <button id="rs-neutral" class="btn">重置光照</button>
        </section>
        <section data-rs-pane="1" hidden>
          <label>原子材质<select id="rs-material">${opts(false)}</select></label>
          <label>化学键<select id="rs-bond"><option value="inherit">跟随原子</option>${opts(true)}</select></label>
          <hr>
          <label>原子组<select id="rs-group"></select></label>
          <label>颜色<input type="color" value="#959ba3" id="rs-color"></label>
          <label class="rs-range"><span>不透明度</span><input id="rs-opacity" type="range" min="0" max="100"><output id="rs-n-opacity"></output></label>
          <div class="rs-pair"><button id="rs-dim" class="btn">灰色半透明</button><button id="rs-clear" class="btn">恢复原色</button></div>
        </section>
        <section data-rs-pane="2" hidden>
          <label>投影<select id="rs-projection"><option value="orthographic">正交</option><option value="perspective">透视</option></select></label>
          <hr>
          <label>已存视角<select id="rs-cameras"></select></label>
          <div class="rs-pair"><button id="rs-recall" class="btn">载入视角</button><button id="rs-delete" class="btn">删除</button></div>
          <label>名称<input id="rs-name" maxlength="36" autocomplete="off" placeholder="新视角名称"></label>
          <button class="btn" id="rs-save">保存当前视角</button>
        </section>
        <section data-rs-pane="3" hidden>
          <label>剖面轴<select id="rs-clipAxis"><option value="off">关闭</option><optgroup label="模型范围">
            ${[...'XYZ'].map(x=>`<option>${x}</option>`).join('')}</optgroup>
            <optgroup label="晶胞分数坐标" ${scene.vectors?'':'disabled'}>${[...'ABC'].map(x=>`<option>${x}</option>`).join('')}</optgroup></select></label>
          ${sliders.slice(6).join('')}
          <button id="rs-full" class="btn">完整范围</button>
        </section>
      </div>
    </div>`;
  }
  function open(){
    const v=target();v.resize();
    const vp=v.getViewport(),scene=v.getScene(),shot=v.getRenderFrame();
    if(!vp.width||!vp.height)throw Error('请先展开结构视图。');
    const dlg=$('dialog');
    if(dlg.open)throw Error('请先关闭当前窗口。');
    modal('渲染工作室',markup(scene),[['取消'],['应用',commit,true]]);
    const host=el('preview'),stage=el('stage'),studio=el('studio');
    // Preview picks and shortcuts belong exclusively to this dialog.
    for(const name of ['model-menu','model-state'])host.addEventListener(name,e=>e.stopPropagation());
    const preview=MoleculeViewer.create(host,{dark:shot.dark});
    const viewport=()=>{
      const width=Math.min(stage.clientWidth,stage.clientHeight*vp.width/vp.height);
      host.style.width=width+'px';host.style.height=width*vp.height/vp.width+'px';preview.resize();
    };
    const observer=new ResizeObserver(viewport);
    dlg.addEventListener('close',()=>{observer.disconnect();preview.dispose();},{once:true});
    viewport();observer.observe(stage);
    preview.loadRenderFrame(shot);
    const styles=new Map();
    const groups=window.StudioScience?.groups?.()||[];
    const choices=[['当前选中',null],['全部原子',scene.symbols.map((_,i)=>i)]];
    for(const g of groups)if(g.indices?.length)choices.push([g.name,g.indices]);
    const species=new Map();
    scene.symbols.forEach((s,i)=>{if(!species.has(s))species.set(s,[]);species.get(s).push(i);});
    for(const [s,ids] of species)choices.push(['元素 · '+s,ids]);
    choices.forEach(([name,ids],i)=>el('group').add(new Option(name+' · '+(ids||scene.indices).length,String(i))));
    if(window.StudioScience?.resolveGroup){
      for(const name of ['基底','水氧','水氢','水分子']){
        if(groups.some(g=>g.name===name))continue;
        el('group').add(new Option('自动 · '+name,String(choices.length)));
        choices.push([name,[]]);
      }
    }
    el('group').value=scene.indices.length?'0':'1';
    function slider(id,value){
      const input=el(id);input.value=value;
      input.style.setProperty('--fill',(input.valueAsNumber-Number(input.min))/(Number(input.max)-Number(input.min))*100+'%');
    }
    function selectedIds(){return choices[el('group').selectedIndex][1]||preview.getScene().indices;}
    function groupControls(){
      const ids=selectedIds(),state=preview.getScene();
      el('group').options[0].textContent='当前选中 · '+state.indices.length;
      for(const key of ['color','opacity','dim','clear'])el(key).disabled=!ids.length;
      const opacity=i=>Math.round(100*(state.opacities[i]??1));
      const mixed=ids.some(i=>opacity(ids[0])!==opacity(i));
      slider('opacity',opacity(ids[0]));
      el('n-opacity').textContent=!ids.length?'—':mixed?'混合':el('opacity').value+'%';
      el('color').value=state.colors[ids[0]]||state.elementColors[scene.symbols[ids[0]]]||'#959ba3';
    }
    function style(patch){
      const ids=selectedIds();preview.styleAtoms(ids,patch);
      for(const i of ids)styles.set(i,{...styles.get(i),...patch});
      groupControls();
    }
    host.addEventListener('model-state',e=>{
      if(e.detail.kind==='selection'){el('group').value='0';groupControls();}
    });
    el('group').onchange=wrap(async()=>{
      const menu=el('group'),idx=menu.selectedIndex,[name,ids]=choices[idx];
      $('dialog-error')?.remove();groupControls();
      if(!ids||ids.length)return;
      const active=()=>dlg.open&&host.isConnected&&menu.selectedIndex===idx;
      try{
        const found=await StudioScience.resolveGroup(name);
        if(!active())return;
        if(window.modelViewer()!==v||v.getScene()?.revision!==scene.revision)throw Error('结构已切换，请重新打开渲染工作室。');
        choices[idx][1]=found;menu.options[idx].textContent='自动 · '+name+' · '+found.length;groupControls();
      }catch(error){if(active())throw error;}
    });
    el('opacity').oninput=e=>style({opacity:e.target.valueAsNumber/100});
    el('color').oninput=e=>style({color:e.target.value});
    el('dim').onclick=()=>style({color:'#959ba3',opacity:.28});
    el('clear').onclick=()=>style({color:null,opacity:1});
    function sync(){
      const cfg=preview.getRender();
      for(const [id,,,,unit='%'] of params){
        slider(id,cfg[id]);el('n-'+id).textContent=cfg[id]+unit;
      }
      for(const id of ['projection','bond','clipAxis'])el(id).value=cfg[id];
      el('material').value=preview.getMaterial();
      el('focus').disabled=!cfg.blur;
      el('clipMin').disabled=el('clipMax').disabled=cfg.clipAxis==='off';
    }
    for(const [id] of params)el(id).oninput=()=>{
      const value=el(id).valueAsNumber,patch={[id]:value},cfg=preview.getRender();
      if(id==='clipMin'&&value>cfg.clipMax)patch.clipMax=value;
      if(id==='clipMax'&&value<cfg.clipMin)patch.clipMin=value;
      preview.setRender(patch);sync();
    };
    for(const id of ['projection','bond','clipAxis'])el(id).onchange=()=>{
      preview.setRender({[id]:el(id).value});sync();
    };
    el('material').onchange=()=>preview.setMaterial(el('material').value,StudioMaterials.current());
    el('neutral').onclick=()=>{
      preview.setRender(Object.fromEntries(params.slice(0,6).map(([id])=>[id,MoleculeViewer.renderDefaults[id]])));sync();
    };
    el('full').onclick=()=>{preview.setRender({clipMin:0,clipMax:100,clipAxis:'off'});sync();};
    for(const tab of all('[data-rs-tab]',studio))tab.onclick=()=>{
      for(const btn of all('[data-rs-tab]',studio))btn.setAttribute('aria-pressed',String(tab===btn));
      for(const pane of all('[data-rs-pane]',studio))pane.hidden=pane.dataset.rsPane!==tab.dataset.rsTab;
    };
    for(const btn of all('[data-rs-view]',studio))btn.onclick=()=>preview.setView(btn.dataset.rsView);
    el('fit').onclick=()=>preview.fit();
    el('original').onclick=()=>{
      styles.clear();preview.loadRenderFrame(shot);sync();el('group').value=scene.indices.length?'0':'1';groupControls();
    };
    let cameras=[];
    try{
      const stored=JSON.parse(localStorage.getItem(cameraKey));
      if(Array.isArray(stored))cameras=stored.filter(c=>c?.camera&&typeof c.name==='string');
    }catch{}
    function shelf(index=0){
      const menu=el('cameras');
      menu.replaceChildren(...cameras.map((c,i)=>new Option(c.name,String(i))));
      if(!cameras.length)menu.add(new Option('暂无视角',''));
      menu.selectedIndex=index;
      menu.disabled=el('recall').disabled=el('delete').disabled=!cameras.length;
    }
    function saveShelf(next,index){
      localStorage.setItem(cameraKey,JSON.stringify(next));cameras=next;shelf(index);el('name').value='';
    }
    el('save').onclick=wrap(()=>{
      const name=el('name').value.trim();
      if(!name){el('name').focus();throw Error('请输入视角名称。');}
      const next=cameras.filter(c=>c.name!==name);
      next.push({name,camera:preview.getCamera()});saveShelf(next,next.length-1);$('dialog-error')?.remove();
    });
    el('recall').onclick=wrap(()=>{preview.setCamera(cameras[el('cameras').selectedIndex].camera);sync();});
    el('delete').onclick=wrap(()=>saveShelf(cameras.filter((_,i)=>i!==el('cameras').selectedIndex),0));
    shelf();sync();groupControls();
    function commit(){
      if(window.modelViewer()!==v||v.getScene()?.revision!==scene.revision)throw Error('结构已切换，请重新打开渲染工作室。');
      const batches=new Map();
      for(const [i,patch] of styles){
        const key=JSON.stringify(patch);
        if(!batches.has(key))batches.set(key,{patch,ids:[]});
        batches.get(key).ids.push(i);
      }
      for(const {ids,patch} of batches.values())v.styleAtoms(ids,patch);
      if(preview.getMaterial()!==shot.material)surface(preview.getMaterial());
      v.setRender(preview.getRender());v.setCamera(preview.getCamera());
    }
  }
  return {open,apply,paper};
})();
