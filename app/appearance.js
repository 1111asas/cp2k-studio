'use strict';
const StudioAppearance=(()=>{
  const key='cp2k.appearance.v1';
  const T=StudioThemeData,{presets,valid,resolve,select}=T;
  const accents=['#9ee7ff','#b2b7ff','#d2f99c','#edb46c','#88c0d0','#cba6f7','#83d5ae','#9cc8ff','#ef9d9f'];
  const lightAccents=['#2563eb','#36589a','#6e42b0','#995120','#346481','#a03979','#08735e','#396440','#a12c3f'];
  const scenes=['#15171a','#303338','#414955','#d9dfe5','#ffffff'];
  let state=StudioBoot.initial,lastStage=null,editor=null;
  // A preview only changes the renderer. Windows receive the final selection in one storage event.
  function apply(s=state,preview=false){
    const el=document.documentElement,{colors:c,custom,pale}=StudioBoot.paint(s);
    requested=s.finish;
    if(preview)return;
    const dark=!T.bright(c.scene);
    el.classList.toggle('scene-flat',!!s.scene||s.theme!=='orbit');
    el.classList.toggle('scene-bright',!dark);
    const glows={orbit:'#385471',iris:'#505264',abyss:'#235e6e',amber:'#5e3d34',nebula:'#493d75',frostlight:'#bfd5f2'};
    const glow=s.scene||custom?.scene||T.flagship.includes(s.theme)?null:glows[s.theme]||(pale||custom?T.mix(c.scene,c.accent,.22):null);
    if(!lastStage||lastStage.bg!==c.scene||lastStage.glow!==glow||lastStage.dark!==dark){
      lastStage={bg:c.scene,dark,glow};
      view?.setBackground(c.scene,dark,glow);samplePreview?.setBackground(c.scene,dark,glow);
      window.StudioModeling?.setTheme?.(c.scene,dark,glow);
    }
    if(!isPanel)StudioBoot.syncNative(c);
  }
  function save(patch,strict=false){
    const next=T.normalize({...state,...patch});
    try{localStorage.setItem(key,JSON.stringify(next));}
    catch{if(strict)throw Error('本机没有足够的存储空间，主题未保存。');toast('外观仅在当前窗口生效。');}
    state=next;apply();sync();
  }
  const names=s=>[...Object.entries(presets).map(([id,[name]])=>({id,name})),...s.users];
  function sample(s,compact=false){
    const {colors:c,pale,custom}=resolve(s);
    const style=Object.entries(c).map(([k,v])=>'--demo-'+k+':'+v).join(';')+
      ';--ta-alpha:'+(custom?.alpha??90)+'%;--ta-power:'+(custom?.power??82)+'%;--ta-blur:'+(custom?.blur??18)+'%';
    const line='M0 38 8 35 15 41 25 29 33 31 40 23 48 33 57 31 63 35 71 28 79 31 91 16 97 20 105 15 115 23 123 19 132 24 139 18 147 20 154 10 161 12 167 6 176 13 184 9 194 16 200 10';
    return '<div class="theme-mock'+(compact?' mini':'')+(pale?' bright':'')+'" aria-hidden="true" data-surface="'+s.finish+'" style="'+style+'">'+
      '<div class="mock-menu"><i></i><i></i><i></i><b></b></div>'+
      '<div class="mock-sidebar"><i></i><i></i><i></i><i></i></div>'+
      '<div class="mock-grid"><div class="mock-chip"></div><div class="mock-chip"></div><div class="mock-chip"></div>'+
      '<svg viewBox="0 0 200 48" preserveAspectRatio="none"><path d="M0 8H200 M0 24H200 M0 40H200" stroke="var(--demo-line)" opacity=".48"/>'+
      '<path d="'+line+' V48H0Z" fill="var(--demo-accent)" opacity=".08"/><path d="'+line+'" fill="none" stroke="var(--demo-accent)" stroke-linejoin="round" stroke-width="1.7" vector-effect="non-scaling-stroke"/></svg></div></div>';
  }
  function current(s){
    const host=$('theme-current');if(!host)return;
    const {name,custom,pale,colors:c}=resolve(s);
    host.innerHTML='<span class="theme-type">'+(custom?'我的主题':pale?'浅色主题':'深色主题')+'</span><strong>'+esc(name)+'</strong>'+
      '<div class="theme-dots" aria-hidden="true">'+[c.light,c.strip,c.line,c.accent,c.ink].map(v=>'<i style="background:'+v+'"></i>').join('')+'</div>';
    $('theme-sample').innerHTML=sample(s);
  }
  let notified=false,requested=state.finish;
  function applyFinish(finish){
    requested=finish;
    const root=document.documentElement;
    root.dataset.finish=root.dataset.compositing==='software'?'solid':finish;
  }
  const transparency=window.matchMedia?.('(prefers-reduced-transparency: reduce)');
  transparency?.addEventListener('change',syncFinish);
  function syncFinish(){
    applyFinish(requested);
    const software=document.documentElement.dataset.compositing==='software';
    const toggle=$('card-glass');
    if(toggle){
      toggle.checked=state.cardGlass;
      const note=$('card-glass-note');
      note.textContent=!state.cardGlass?'为工程、概览、工作流和监控卡片添加磨砂，高负载时可关闭。':
        software?'软件渲染中，恢复硬件加速后自动启用。':
        transparency?.matches?'系统已开启减少透明效果，暂不显示磨砂。':
        requested==='solid'?'已保存。切换到半透明或柔雾材质后显示。':
        document.documentElement.dataset.compositing!=='hardware'?'等待硬件加速就绪。':
        '已开启。可在自定义配色中调节透明度、磨砂与光效。';
    }
    const status=$('finish-status');
    if(status){
      status.textContent=software?'软件渲染，使用纯色':'';
      status.hidden=!software;
    }
    if(!notified&&software&&state.finish!=='solid'&&document.body.dataset.ready==='yes'&&!isPanel&&!document.hidden){
      notified=true;toast('软件渲染，浮层暂用纯色。');
    }
  }
  window.addEventListener('studio-compositing',syncFinish);
  document.addEventListener('visibilitychange',()=>{if(!notified&&!document.hidden)syncFinish();});
  function sync(){
    const root=$('appearance-editor');if(!root)return;
    const {colors:c,pale}=resolve(state);
    current(state);
    $('theme-accents').innerHTML=swatches('accent',pale?lightAccents:accents);
    for(const b of all('button[data-pref]',root)){
      b.setAttribute('aria-pressed',String(state[b.dataset.pref]===b.dataset.value));
      b.onclick=()=>save({[b.dataset.pref]:b.dataset.value});
    }
    syncFinish();
    for(const b of all('button[data-render]',root))b.setAttribute('aria-pressed',String(b.dataset.render===$('demo-material').value));
    $('scene-picker').value=c.scene;$('scene-hex').value=c.scene.toUpperCase();
    $('scene-hex').setCustomValidity('');
  }
  function swatches(pref,colors){
    return `<button class="btn follow-color" data-pref="${pref}" data-value="">跟随主题</button>`+
      colors.map(color=>`<button class="color-swatch" data-pref="${pref}" data-value="${color}" aria-label="${color}" title="${color}" style="--swatch:${color}"></button>`).join('');
  }

  function openThemes(mode='all'){
    if(editor?.open)return;
    const dlg=editor=document.createElement('dialog');
    dlg.id='theme-window';dlg.setAttribute('aria-labelledby','theme-heading');
    document.body.append(dlg);
    let staged=state,filter=mode==='edit'?'all':mode,frame=0;
    const find=id=>staged.users.find(p=>p.id===id);
    const el=id=>dlg.querySelector('#'+id);
    const button=(id,label,primary=false)=>'<button class="btn'+(primary?' primary':'')+'" id="'+id+'">'+label+'</button>';
    function shell(title,body,footer){
      if(frame){cancelAnimationFrame(frame);frame=0;}
      dlg.innerHTML='<header><h2 id="theme-heading">'+title+'</h2><button id="theme-close" class="icon" title="关闭" aria-label="关闭">'+icon('x')+'</button></header>'+
        '<section class="theme-content">'+body+'</section><footer><span id="theme-message" role="status"></span>'+footer+'</footer>';
      el('theme-close').onclick=()=>dlg.close();
      icons();
    }
    function preview(s){
      apply(s,true);current(s);
      const {colors:c,pale}=resolve(s);
      // An unreadable user colour must not hide the Cancel or Apply controls.
      dlg.style.setProperty('--ink',T.autoInk(c.dock));
      dlg.style.setProperty('--muted',T.mix(c.dock,T.autoInk(c.dock),.74));
      dlg.style.setProperty('--copy',T.mix(c.dock,T.autoInk(c.dock),.87));
      dlg.style.setProperty('--accent',T.contrast(c.accent,c.dock)<2.6?(pale?'#305daa':'#9ee7ff'):c.accent);
      dlg.style.setProperty('--on-accent',T.autoInk(dlg.style.getPropertyValue('--accent')));
      dlg.style.setProperty('--field',T.mix(c.dock,pale?'#ffffff':'#040a14',.58));
    }
    function commit(s){
      try{save(s,true);dlg.close();}
      catch(e){el('theme-message').textContent=displayError(e);}
    }
    function collection(){
      shell('工作区主题','<nav id="theme-filters" aria-label="主题分类">'+
        [['all','全部'],['dark','深色'],['light','浅色'],['classic','经典'],['mine','我的主题']].map(([k,label])=>'<button data-filter="'+k+'">'+label+'</button>').join('')+
        '<span class="push"></span>'+button('theme-new',icon('sliders-horizontal')+'自定义配色')+'</nav><div id="theme-choices"></div>'+
        '<div id="theme-manage" hidden></div>',button('theme-cancel','取消')+button('theme-apply','应用主题',true));
      el('theme-cancel').onclick=()=>dlg.close();
      el('theme-apply').onclick=()=>commit(staged);
      el('theme-new').onclick=()=>edit(false);
      for(const b of all('[data-filter]',dlg))b.onclick=()=>{filter=b.dataset.filter;grid();};
      grid();preview(staged);
      if(dlg.open)focusTheme();
    }
    function focusTheme(){
      (el('ct-name')||dlg.querySelector('.theme-tile[aria-pressed=true]')||el('theme-new')).focus();
    }
    function selected(){
      for(const b of all('[data-pref=theme]',dlg))b.setAttribute('aria-pressed',String(b.dataset.value===staged.theme));
      const {name,custom}=resolve(staged);
      el('theme-message').textContent='预览中 · '+name;
      const row=el('theme-manage');
      row.hidden=!custom||filter!=='mine';
      if(row.hidden){row.replaceChildren();return;}
      row.innerHTML='<strong>'+esc(name)+'</strong><span class="push"></span>'+button('theme-change',icon('pencil')+'编辑与重命名')+button('theme-delete',icon('trash-2')+'删除');
      el('theme-change').onclick=()=>edit(true);
      el('theme-delete').onclick=()=>{
        row.innerHTML='<span>删除「'+esc(custom.name)+'」？</span><span class="push"></span>'+button('theme-keep','保留')+button('theme-remove','确认删除');
        el('theme-keep').onclick=selected;
        el('theme-remove').onclick=()=>{
          const users=staged.users.filter(p=>p.id!==custom.id);
          const next={...staged,users};
          staged=next.theme===custom.id?select(next,users[0]?.id||'night'):next;
          grid();preview(staged);
          el('theme-message').textContent='已标记删除，应用后生效';
        };
      };
      icons();
    }
    function grid(){
      for(const b of all('[data-filter]',dlg))b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
      const cards=names(staged).sort((a,b)=>Number(!!find(b.id))-Number(!!find(a.id))).filter(({id})=>{
        if(filter==='mine')return !!find(id);
        if(filter==='classic')return Object.hasOwn(presets,id)&&!T.flagship.includes(id);
        return filter==='all'||resolve(select(staged,id)).pale===(filter==='light');
      });
      const host=el('theme-choices');
      host.innerHTML=cards.map(({id,name},i)=>{
        const s=select(staged,id);
        const heading=filter==='all'&&(i===0&&find(id)?'我的主题':i===staged.users.length+T.flagship.length?'经典':'');
        return (heading?'<h3 class="theme-group">'+heading+'</h3>':'')+'<button class="theme-tile" data-pref="theme" data-value="'+id+'">'+sample(s,true)+
          '<span><i class="theme-indicator" style="background:'+resolve(s).colors.accent+'"></i><b>'+esc(name)+'</b>'+icon('check')+'</span></button>';
      }).join('')||'<div class="theme-empty">'+icon('palette')+'<b>还没有个人主题</b><span>从当前配色开始，保存后就能在这里找到。</span>'+button('theme-first','自定义配色',true)+'</div>';
      if(el('theme-first'))el('theme-first').onclick=()=>edit(false);
      for(const b of all('[data-pref=theme]',host))b.onclick=()=>{
        if(b.dataset.value!==staged.theme)staged=select(staged,b.dataset.value);
        selected();preview(staged);
      };
      selected();icons();
    }
    function edit(existing){
      const v=T.draft(staged);
      if(!existing){
        v.id='user-'+crypto.randomUUID();
        if(find(staged.theme))v.name=(v.name.slice(0,26)+' · 副本');
        const taken=names(staged).map(p=>p.name);
        const original=v.name;
        for(let i=2;taken.includes(v.name);i++)v.name=original.slice(0,27)+' '+i;
      }
      const field=(k,label)=>'<div class="theme-field"><label for="ct-'+k+'">'+label+'</label>'+
        (k==='ink'?'<label class="theme-auto"><input type="checkbox" id="ct-auto" '+(!v.ink?'checked':'')+'>自动</label>':'')+
        '<div class="theme-hex"><input type="color" id="ct-'+k+'" data-tint="'+k+'" aria-label="'+label+'" value="'+(v[k]||T.autoInk(v.panel))+'">'+
        '<input type="text" aria-label="'+label+'色值" id="hex-'+k+'" maxlength="7" autocomplete="off" spellcheck="false" value="'+(v[k]||T.autoInk(v.panel)).toUpperCase()+'"></div></div>';
      const slider=(k,label,min,max,unit)=>'<label class="theme-level" for="ct-'+k+'"><span>'+label+'</span><input type="range" data-glass="'+k+'" id="ct-'+k+'" min="'+min+'" max="'+max+'" value="'+v[k]+'"><output id="ct-out-'+k+'">'+v[k]+unit+'</output></label>';
      shell(existing?'编辑我的主题':'自定义配色','<div class="theme-design"><section><label class="theme-name" for="ct-name">主题名称</label><input id="ct-name" type="text" value="'+esc(v.name)+'" maxlength="32" autocomplete="off">'+
        '<div class="theme-tints">'+field('bg','工作区背景')+field('panel','面板底色')+field('accent','强调色')+field('ink','文字颜色')+'</div>'+
        '<div class="theme-finishes" aria-label="面板材质">'+[['glass','半透明'],['frost','柔雾'],['solid','纯色']].map(([k,label])=>'<button data-ct-finish="'+k+'">'+label+'</button>').join('')+'</div>'+
        slider('alpha','透明度',0,65,'%')+slider('blur','磨砂',0,32,' px')+slider('power','光效强度',0,100,'%')+
        '</section><aside><div id="ct-preview"></div><div class="theme-note">实时预览 · '+(existing?'保存后更新当前主题':'保存为独立主题')+'</div></aside></div>',
        button('theme-cancel','取消')+button('theme-save',existing?'保存修改':'保存并应用',true));
      el('theme-cancel').onclick=()=>dlg.close();
      el('ct-alpha').value=100-v.alpha;
      const getPreview=()=>select({...staged,users:[...staged.users.filter(p=>p.id!==v.id),{...v}]},v.id);
      function update(){
        frame=0;
        const draft=getPreview(),{colors:c}=resolve(draft);
        preview(draft);
        for(const b of all('[data-ct-finish]',dlg))b.setAttribute('aria-pressed',String(b.dataset.ctFinish===v.finish));
        for(const input of all('[data-glass]',dlg)){
          input.disabled=v.finish==='solid';input.nextElementSibling.textContent=input.value+(input.dataset.glass==='blur'?' px':'%');
        }
        el('ct-preview').innerHTML=sample(draft)+'<div class="theme-live" style="background:'+c.dock+';color:'+c.ink+'"><b>'+esc(v.name||'我的主题')+'</b><span style="color:'+c.accent+'">当前选中</span><small style="color:'+c.muted+'">工作区文字与辅助说明</small></div>';
        const issues=[];
        if(!v.name.trim())issues.push('请填写主题名称');
        if(names(staged).some(p=>p.id!==v.id&&p.name===v.name.trim()))issues.push('此名称已使用');
        if(all('[id^=hex-]',dlg).some(input=>!input.disabled&&!valid(input.value)))issues.push('请输入六位十六进制颜色');
        if(T.contrast(c.ink,c.dock)<3||T.contrast(c.ink,c.bar)<3)issues.push('文字对比度过低，请调整底色或使用自动文字色');
        el('theme-save').disabled=!!issues.length;
        el('theme-message').textContent=issues[0]||(T.contrast(c.accent,c.dock)<2.6?'强调色与底色接近，建议调整':'');
      }
      const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
      const textMode=()=>{
        const auto=el('ct-auto').checked;
        el('ct-ink').disabled=el('hex-ink').disabled=auto;
        if(auto){v.ink='';el('ct-ink').value=T.autoInk(v.panel);el('hex-ink').value=el('ct-ink').value.toUpperCase();}
        else v.ink=el('ct-ink').value;
      };
      el('ct-auto').onchange=()=>{textMode();schedule();};textMode();
      for(const input of all('[data-tint]',dlg)){
        const k=input.dataset.tint,hex=el('hex-'+k);
        const set=value=>{v[k]=value;if(k==='panel'&&el('ct-auto').checked)textMode();schedule();};
        input.oninput=()=>{hex.value=input.value.toUpperCase();set(input.value);};
        hex.oninput=()=>{
          const value=hex.value.trim().replace(/^#?/,'#');
          if(valid(value)){hex.value=value.toUpperCase();input.value=value;set(value.toLowerCase());}else schedule();
        };
      }
      el('ct-name').oninput=e=>{v.name=e.target.value;schedule();};
      for(const b of all('[data-ct-finish]',dlg))b.onclick=()=>{v.finish=b.dataset.ctFinish;update();};
      for(const input of all('[data-glass]',dlg))input.oninput=()=>{
        const k=input.dataset.glass;v[k]=k==='alpha'?100-input.valueAsNumber:input.valueAsNumber;schedule();
      };
      el('theme-save').onclick=()=>{update();if(!el('theme-save').disabled)commit(getPreview());};
      update();
      if(dlg.open)focusTheme();
    }
    dlg.onclose=()=>{
      if(frame)cancelAnimationFrame(frame);dlg.remove();
      if(editor===dlg){editor=null;apply();sync();}
    };
    if(mode==='edit')edit(false);else collection();
    dlg.showModal();focusTheme();
  }
  function render(){
    $('setting-fields').innerHTML=`<section id="appearance-editor">
      <div class="row"><h2>工作区配色</h2><span class="push"></span><button class="btn" id="appearance-reset">${icon('rotate-ccw')}恢复默认</button></div>
      <div id="theme-card">
        <div id="theme-sample"></div>
        <div class="theme-summary">
          <div id="theme-current"></div>
          <div id="theme-actions">
            <button class="btn primary" id="theme-browse">${icon('palette')}更多主题</button>
            <button class="btn" id="theme-diy">${icon('sliders-horizontal')}自定义配色</button>
            <button class="btn" id="theme-mine">${icon('bookmark')}我的主题</button>
          </div>
        </div>
      </div>
      <div class="appearance-row"><h3>面板材质</h3><div class="finish-options">
        <button data-pref="finish" data-value="glass">半透明</button>
        <button data-pref="finish" data-value="frost">柔雾</button>
        <button data-pref="finish" data-value="solid">纯色</button>
      </div><small id="finish-status" role="status" hidden></small></div>
      <div class="appearance-row"><h3><label for="card-glass">卡片玻璃效果</label></h3>
        <div><input type="checkbox" role="switch" id="card-glass" aria-describedby="card-glass-note">
          <small id="card-glass-note" role="status"></small></div></div>
      <div class="appearance-row"><h3>强调色</h3><div id="theme-accents"></div></div>
      <div class="appearance-row"><h3>三维视图背景</h3><div>${swatches('scene',scenes)}
        <label class="custom-scene" title="自定义颜色"><input type="color" id="scene-picker" aria-label="自定义视图背景">自定义</label>
        <input id="scene-hex" maxlength="7" aria-label="背景色十六进制值" spellcheck="false"></div></div>
      <div class="appearance-row"><h3>原子材质</h3><div class="finish-options" id="material-options"></div></div>
    </section>`;
    $('card-glass').onchange=e=>save({cardGlass:e.target.checked});
    $('theme-browse').onclick=()=>openThemes('all');
    $('theme-diy').onclick=()=>openThemes('edit');
    $('theme-mine').onclick=()=>openThemes('mine');
    const selector=$('demo-material');
    const options=$('material-options');
    for(const option of selector.options){
      if(option.value==='edit')continue;
      const b=document.createElement('button');
      b.dataset.render=option.value;
      b.textContent=option.text;
      b.onclick=()=>{
        selector.value=option.value;
        selector.dispatchEvent(new Event('change',{bubbles:true}));
      };
      options.append(b);
    }
    const edit=document.createElement('button');
    edit.id='appearance-edit-material';edit.innerHTML=icon('sliders-horizontal')+'编辑材质';
    edit.onclick=wrap(()=>StudioMaterials.edit());
    options.append(edit);
    $('appearance-reset').onclick=()=>{
      save({theme:'night',scene:'',accent:'',finish:'glass',cardGlass:false});
      selector.value='metal';selector.dispatchEvent(new Event('change',{bubbles:true}));
    };
    $('scene-picker').oninput=e=>save({scene:e.target.value});
    const hex=$('scene-hex');
    hex.oninput=()=>hex.setCustomValidity('');
    hex.onchange=()=>{
      const value=hex.value.trim().replace(/^#?/,'#').toLowerCase();
      if(!valid(value)){hex.setCustomValidity('请输入六位十六进制颜色，例如 #303338');hex.reportValidity();return;}
      save({scene:value});
    };
    hex.onkeydown=e=>{if(e.key==='Enter')hex.blur();if(e.key==='Escape'){sync();hex.blur();}};
    sync();icons();
  }

  window.addEventListener('storage',e=>{if(e.key===key){state=StudioBoot.read();apply();sync();}});
  document.addEventListener('change',e=>{if(e.target.closest('.material-picker'))sync();});
  window.addEventListener('storage',e=>{if(e.key==='cp2k.viewer.material.v1')queueMicrotask(sync);});
  return {apply,render,openThemes,syncFinish,stageTheme:()=>({...lastStage}),inspect:()=>({...state,themes:Object.fromEntries(names(state).map(p=>[p.id,p.name]))}),update:patch=>{
    if(patch.theme&&!Object.hasOwn(presets,patch.theme)&&!state.users.some(u=>u.id===patch.theme))throw Error('未知主题。');
    if([patch.accent,patch.scene].some(c=>c&&!valid(c)))throw Error('颜色格式应为 #RRGGBB。');
    save(patch);
  }};
})();
