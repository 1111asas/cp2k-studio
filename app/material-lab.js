'use strict';
const StudioMaterials=(()=>{
  const key='cp2k.viewer.custom.v1',shelfKey='cp2k.viewer.presets.v1';
  const defaults={base:'metal',gloss:50,reflection:50,brightness:100,saturation:100,tint:'#9ee7ff',mix:0};
  const controls=[['gloss','光泽',0,100],['reflection','反射',0,100],['brightness','亮度',40,160],['saturation','饱和度',0,160],['mix','着色强度',0,100]];
  function read(k,fallback){
    try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}
  }
  function normalized(raw){
    const cfg={...defaults};
    if(raw&&typeof raw==='object'){
      if(Object.hasOwn(MoleculeViewer.materials,raw.base)&&raw.base!=='custom')cfg.base=raw.base;
      for(const [id,,lo,hi] of controls)if(Number.isFinite(raw[id]))cfg[id]=Math.min(hi,Math.max(lo,Math.round(raw[id])));
      if(/^#[0-9a-f]{6}$/i.test(raw.tint))cfg.tint=raw.tint;
    }
    return cfg;
  }
  let config=normalized(read(key,defaults)),apply;
  function current(){return {...config};}
  function connect(update){
    apply=update;
    window.addEventListener('storage',e=>{
      if(e.key===key||e.key===null){
        config=normalized(read(key,defaults));
        if($('demo-material').value==='custom')apply('custom');
      }
    });
  }
  function edit(){
    if($('dialog').open)return;
    const origin=$('demo-material').value;
    let draft=origin==='custom'?current():{...defaults,base:origin};
    const raw=read(shelfKey,[]);
    const profiles=Array.isArray(raw)?raw.filter(r=>r&&typeof r.name==='string').map(r=>({name:r.name,config:normalized(r.config)})):[];
    const target=window.modelViewer?.(),vp=target?.getViewport();
    const scene=target?.getScene()&&vp?.width>0&&vp?.height>0?target:null;
    if(scene){pause();pausePreview();}
    let preview=null,frame=0,active=true;
    const baseOptions=Object.entries(MoleculeViewer.materials).filter(([k])=>k!=='custom').map(([k,n])=>`<option value="${k}">${n}</option>`).join('');
    const fields=controls.map(([id,title,min,max])=>`<label class="lab-slider" for="lab-${id}">
      <span>${title}</span><input type="range" min="${min}" max="${max}" step="1" id="lab-${id}"><output id="lab-value-${id}"></output></label>`);
    const save=()=>{
      const name=$('lab-name').value.trim();
      const next=normalized(draft);
      if(name){
        const match=profiles.find(p=>p.name===name);
        if(match)match.config=next;else profiles.push({name,config:next});
      }
      try{
        localStorage.setItem(shelfKey,JSON.stringify(profiles));
        localStorage.setItem(key,JSON.stringify(next));
      }catch{throw Error('本机无法保存预设，请检查本地存储空间。');}
      config=next;apply('custom',true);toast(name?'已保存并应用「'+name+'」':'已应用自定义材质');
    };
    modal('编辑材质',`<div id="material-lab">
      <div class="lab-left">
        <div id="lab-preview">${scene?'<img alt="当前结构的材质预览" id="lab-image">':'<div id="lab-sample"></div>'}</div>
        <div class="lab-readout"><span>${scene?'当前视角':'材质样球'}</span><button class="link" id="lab-reset">${icon('rotate-ccw')}重置参数</button></div>
      </div>
      <div class="lab-fields">
        <div class="lab-shelf"><label>我的预设<select id="lab-presets"></select></label>
          <button id="lab-remove" class="icon" title="从我的预设中移除" aria-label="移除预设">${icon('trash-2')}</button></div>
        <label class="lab-base">基础材质<select id="lab-base">${baseOptions}</select></label>
        ${fields.slice(0,4).join('')}
        <div class="lab-tint"><label for="lab-tint">着色</label><input id="lab-tint" type="color"><output id="lab-hex"></output></div>
        ${fields.at(-1)}
        <label class="lab-name">预设名称<input id="lab-name" autocomplete="off" maxlength="36" placeholder="留空仅应用"></label>
      </div></div>`,[['取消'],['应用并保存',save,true]]);
    const dlg=$('dialog'),sel=$('lab-presets');
    if(!scene){
      preview=MoleculeViewer.create($('lab-sample'),{dark:true,axes:false});
      preview.setBackground('#101d31',true,'#385471');
      preview.load('3\nMaterial preview\nO 0.9 0.2 0.2\nC 0 0 0\nH -1 -.15 -.45\n');
      preview.setView('z');preview.setRadius(1.55);
    }
    function populate(index=''){
      sel.replaceChildren(new Option('自定义',''),new Option('上次应用','last'));
      profiles.forEach((p,i)=>sel.add(new Option(p.name,String(i))));
      sel.value=index;$('lab-remove').disabled=!/^\d+$/.test(sel.value);
    }
    function render(){
      frame=0;if(!active||!dlg.open)return;
      if(preview){preview.setMaterial('custom',draft);return;}
      // Only the preview render sees the working copy. Keep the selected preset
      // and the live scene unchanged until the user presses Apply.
      const width=Math.max(1,Math.round(Math.min(700,700*vp.width/vp.height)));
      $('lab-image').src=scene.toDataURL({width,previewMaterial:draft});
    }
    function sync(now=false){
      $('lab-base').value=draft.base;
      $('lab-tint').value=draft.tint;$('lab-hex').textContent=draft.tint.toUpperCase();
      for(const [id,,min,max] of controls){
        const el=$('lab-'+id);el.value=draft[id];
        el.style.setProperty('--fill',100*(draft[id]-min)/(max-min)+'%');
        $('lab-value-'+id).textContent=draft[id]+'%';
      }
      if(now)wrap(render)();else if(!frame)frame=setTimeout(wrap(render),32);
    }
    sel.onchange=()=>{
      const p=profiles[+sel.value];
      draft=sel.value==='last'?current():sel.value===''?{...defaults,base:origin==='custom'?config.base:origin}:normalized(p.config);
      $('lab-name').value=sel.value!==''&&p?p.name:'';
      $('lab-remove').disabled=!/^\d+$/.test(sel.value);sync();
    };
    $('lab-remove').onclick=()=>{
      if(!/^\d+$/.test(sel.value))return;
      profiles.splice(+sel.value,1);populate();$('lab-name').value='';
    };
    $('lab-base').onchange=e=>{draft.base=e.target.value;sync();};
    $('lab-reset').onclick=()=>{draft={...defaults,base:draft.base};sync();};
    $('lab-tint').oninput=e=>{draft.tint=e.target.value;if(!draft.mix)draft.mix=30;sync();};
    for(const [id] of controls)$('lab-'+id).oninput=e=>{draft[id]=+e.target.value;sync();};
    function cleanup(){active=false;if(frame)clearTimeout(frame);preview?.dispose();}
    dlg.addEventListener('close',cleanup,{once:true});populate();sync(true);
  }
  return {edit,current,connect};
})();
