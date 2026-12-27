'use strict';
window.StudioWorkbench=(()=>{
  const storage='cp2k.studio.workbench.2',shelf='cp2k.studio.layouts.2';
  const presets={
    极光:['#111c35','#5f83ff','#93dcff','#f7fbff'],
    月光:['#273049','#8c9ac8','#d6eeff','#f8fafc'],
    深海:['#0b2537','#176ba6','#62dddc','#ecffff'],
    日落:['#362337','#c85568','#ffbf89','#fff5ec'],
    钛金属:['#292c32','#687481','#d0d7dd','#f5f7ff'],
    黑曜石:['#101218','#393442','#8e81a5','#fbf9fe'],
    极地:['#d4e3ee','#9eb4ec','#c8fcff','#17263a']
  };
  const ranges={alpha:[25,100,91,'底色不透明度'],blur:[0,40,23,'磨砂'],x:[0,100,77,'光斑 X'],y:[0,100,39,'光斑 Y'],size:[10,95,43,'柔光范围'],power:[0,100,88,'亮度'],width:[.5,4,1.4,'线宽'],font:[15,40,27,'字号'],digits:[0,10,3,'小数位']};
  const fields={base:'底色',main:'主色',light:'辅助色',ink:'文字',line:'曲线'};
  const sizes={left:[190,540],inspector:[155,900],strip:[102,320],panel:[25,75],log:[95,700],out:[100,800],table:[130,800],zoom:[80,135],dock:[255,510],modelLeft:[210,560],liveJobs:[108,1120],jobHistory:[108,1120],wfCards:[82,210],wfLeft:[200,520],wfOut:[90,420],sciDetail:[80,460]};
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const keys=['temperature','energy','kineticEnergy','secondsPerStep','totalEnergy','conservedEnergy','cellVolume','pressure','timeFs','energyDrift'];
  const metricKeys=['progress','convergence','thermal','remaining'];
  const defaultDigits=k=>k==='temperature'||k==='secondsPerStep'?1:5;
  function clean(p={}){
    const v={size:{},style:{},overview:{},order:null,palette:Object.hasOwn(presets,p?.palette)?p.palette:'',hidden:!!p?.hidden,hideDistance:!!p?.hideDistance};
    v.panes=window.StudioPanes?.clean(p?.panes)||{};
    if(Array.isArray(p?.order))v.order=[...new Set(p.order.filter(k=>keys.includes(k)))];
    for(const [k,[a,b]] of Object.entries(sizes))if(Number.isFinite(p?.size?.[k]))v.size[k]=clamp(p.size[k],a,b);
    for(const k of metricKeys){
      const src=p?.overview?.[k];if(!src)continue;
      const entry=v.overview[k]={hide:!!src.hide};
      for(const c of ['base','main','light','ink'])if(typeof src[c]==='string'&&/^#[0-9a-f]{6}$/i.test(src[c]))entry[c]=src[c];
    }
    for(const k of [...keys,'distance']){
      const src=p?.style?.[k];if(!src)continue;
      const target=v.style[k]={};
      for(const c in fields)if(typeof src[c]==='string'&&/^#[0-9a-f]{6}$/i.test(src[c]))target[c]=src[c];
      for(const [c,[a,b]] of Object.entries(ranges))if(Number.isFinite(src[c]))target[c]=clamp(src[c],a,b);
      if(['solid','dash','dot'].includes(src.dash))target.dash=src.dash;
    }
    return v;
  }
  let config=clean(read(storage,{})),available=[],drag='',popup,active=null;
  if(localStorage.getItem('cp2k.trends')==='hidden')config.hidden=true;
  function persist(){
    localStorage.setItem(storage,JSON.stringify(config));
    localStorage.setItem('cp2k.trends',config.hidden?'hidden':'shown');
  }
  function ordered(){
    if(available.length===1&&available[0]==='distance')return config.hideDistance?[]:available.slice();
    return config.order===null?available.slice(0,3):config.order.filter(k=>available.includes(k));
  }
  function pick(metrics){
    available=metrics.map(m=>m.key);
    return ordered().map(key=>{
      const m=metrics.find(t=>t.key===key);return {...m,digits:config.style[key]?.digits??m.digits};
    });
  }
  function desc(key){if(key==='distance')return (liveScene?snap:exampleCache?.sample)?.distanceLabel||'原子间距';return quantities[key][0].replace('（动能 + 势能）','');}
  function style(key,palette=config.palette){
    const group=presets[palette]||presets.极光;
    const [base,main,light,ink]=group;
    return {base,main,light,ink,line:ink,dash:'solid',...Object.fromEntries(Object.entries(ranges).map(([k,v])=>[k,v[2]])),digits:defaultDigits(key),...config.style[key]};
  }
  function paint(card,s){
    card.classList.toggle('wb-custom',!!s);
    if(!s)return;
    card.style.setProperty('--wb-blur-px',s.blur+'px');
    for(const key in fields)card.style.setProperty('--wb-'+key,s[key]);
    for(const k of ['x','y','size'])card.style.setProperty('--wb-'+k,s[k]+'%');
    card.style.setProperty('--wb-alpha',s.alpha+'%');
    card.style.setProperty('--wb-blur',s.blur+'%');
    card.style.setProperty('--wb-power',s.power+'%');
    card.style.setProperty('--wb-width',s.width+'px');
    card.style.setProperty('--wb-font',s.font+'px');
    card.style.setProperty('--wb-dash',({solid:'none',dash:'6 4',dot:'1 4'})[s.dash]||'none');
  }
  function decorate(card){
    const k=card.dataset.curve;
    paint(card,config.palette||config.style[k]?style(k):null);
    card.draggable=true;
    card.ondragstart=e=>{drag=k;e.dataTransfer.setData('text/plain',k);e.dataTransfer.effectAllowed='move';};
    card.ondragend=()=>{drag='';};
    card.ondragover=e=>{if(drag)e.preventDefault();};
    card.ondrop=e=>{
      if(!drag||drag===k)return;e.preventDefault();e.stopPropagation();
      const order=ordered(),a=order.indexOf(drag),b=order.indexOf(k);
      if(a<0||b<0)return;
      order.splice(b,0,...order.splice(a,1));drag='';config.order=order;apply();
    };
    card.oncontextmenu=e=>{
      e.preventDefault();e.stopPropagation();
      menu(e.clientX,e.clientY,[
        ['sliders-horizontal','编辑外观',()=>edit(k)],['maximize-2','放大',()=>large(card)],
        ['list-filter','选择指标',cards],['eye-off','隐藏此卡',()=>{if(k==='distance')config.hideDistance=true;else config.order=ordered().filter(x=>x!==k);apply();}],
        ['rotate-ccw','恢复默认指标',()=>{config.order=null;showCards(true);}]
      ],{title:desc(k),target:card});
    };
  }
  function large(card){
    modal(desc(card.dataset.curve),'<div class="wb-large"></div>',[['关闭'],['打开完整曲线',()=>{$('dialog').close();card.click();},true]]);
    const copy=card.cloneNode(true);copy.draggable=false;copy.removeAttribute('data-curve');copy.dataset.curve=card.dataset.curve;document.querySelector('.wb-large').append(copy);
  }
  function showCards(open){
    config.hidden=!open;
    if(open&&!ordered().length){if(available.includes('distance'))config.hideDistance=false;else config.order=null;}
    apply();
  }
  function palette(name){
    if(!Object.hasOwn(presets,name))throw Error('未知配色。');
    config.palette=name;
    for(const s of Object.values(config.style))for(const k in fields)delete s[k];
    apply();
  }
  // Read the active theme once when opening an untouched card, never during playback.
  function cardDefaults(card){
    const css=getComputedStyle(card),values={};
    for(const name of ['base','main','light','ink','alpha','blur','power']){
      const text=css.getPropertyValue('--card-'+name).trim();
      if(/^#[a-f0-9]{6}$/i.test(text))values[name]=text;
      else if(Number.isFinite(parseFloat(text)))values[name]=parseFloat(text);
    }
    return values;
  }
  function edit(key){
    let draft=style(key);
    const card=document.querySelector('#frame-cards [data-curve="'+key+'"]');
    const old=card?.cloneNode(true);
    let customized=!!(config.palette||config.style[key]);
    if(card&&!customized){
      Object.assign(draft,cardDefaults(card));draft.line=draft.ink;
    }
    const initial={...draft};
    modal('卡片外观 · '+desc(key),`<div class="wb-tools" id="wb-edit">
      <div id="wb-sample"></div><div class="wb-palettes">${Object.entries(presets).map(([name,c])=>`<button data-wb-swatch="${name}" style="--a:${c[0]};--b:${c[1]};--c:${c[2]}">${name}</button>`).join('')}</div>
      <div class="wb-fields wb-colors">${Object.entries(fields).map(([k,name])=>`<label>${name}<input data-wb-edit="${k}" type="color"></label>`).join('')}</div>
      <div class="wb-fields">${Object.entries(ranges).map(([k,[a,b,,name]])=>`<label>${name}<input data-wb-edit="${k}" type="range" min="${a}" max="${b}" step="${k==='width'?.1:1}"></label>`).join('')}
      <label>线型<select data-wb-edit="dash"><option value="solid">实线</option><option value="dash">虚线</option><option value="dot">点线</option></select></label></div></div>`,
      [['取消'],['还原',()=>{delete config.style[key];apply();}],['应用',()=>{
        const edits=Object.entries(draft).filter(([k,v])=>initial[k]!==v);
        if(!edits.length)return;
        config.style[key]={...config.style[key],...Object.fromEntries(edits)};apply();
      },true]]);
    if(old){old.draggable=false;$('wb-sample').append(old);}
    const controls=all('[data-wb-edit]');
    function sync(changed=true){
      if(changed)customized=true;
      for(const c of controls)c.value=draft[c.dataset.wbEdit];
      if(!old)return;
      if(customized)paint(old,draft);
      const point=indexFrames((liveScene?snap:exampleCache.sample).series[key]).steps.get(key==='distance'?previewFrame+1:previewMeta.steps[previewFrame]);
      old.querySelector('strong').textContent=val(point,draft.digits);
    }
    for(const b of all('[data-wb-swatch]'))b.onclick=()=>{
      const [base,main,light,ink]=presets[b.dataset.wbSwatch];
      Object.assign(draft,{base,main,light,ink,line:ink});sync();
    };
    for(const c of controls)c.oninput=()=>{draft[c.dataset.wbEdit]=c.type==='range'?+c.value:c.value;sync();};
    sync(false);
  }
  function cards(){
    const selected=ordered(),choices=[...selected,...available.filter(k=>!selected.includes(k))];
    modal('帧间曲线',`<div class="wb-tools" id="wb-cards"><div class="wb-row"><label><input type="checkbox" id="wb-shown" ${config.hidden?'':'checked'}> 显示帧间曲线卡</label><span class="push"></span><button class="link" id="wb-default">恢复默认</button></div>
      <div class="wb-list">${choices.map(k=>`<div class="wb-row"><label><input type="checkbox" data-wb-card="${k}" ${selected.includes(k)?'checked':''}> ${desc(k)}</label><span class="push"></span>${selected.includes(k)?`<button class="link" data-wb-detail="${k}">外观</button>`:''}</div>`).join('')||'当前没有能与轨迹帧匹配的指标。'}</div>
      <label>整组配色<select id="wb-palette"><option value="">默认</option>${Object.keys(presets).map(k=>`<option ${k===config.palette?'selected':''}>${k}</option>`).join('')}</select></label></div>`,[['取消'],['应用',()=>{
        const next=all('[data-wb-card]:checked').map(el=>el.dataset.wbCard);
        if(choices.includes('distance'))config.hideDistance=!next.includes('distance');else if(choices.length)config.order=next;
        config.hidden=!$('wb-shown').checked;
        const p=$('wb-palette').value;
        if(p!==config.palette){if(p)palette(p);else{config.palette='';config.style={};}}
        apply();
      },true]]);
    on('wb-default',()=>{config.order=null;config.palette='';config.style={};showCards(true);$('dialog').close();});
    for(const b of all('[data-wb-detail]'))b.onclick=()=>edit(b.dataset.wbDetail);
  }

  function apply(save=true){
    if(save)persist();
    const size=config.size;
    for(const k of Object.keys(sizes)){
      const prop='--wb-'+k;
      if(size[k])document.documentElement.style.setProperty(prop,size[k]+(k==='panel'?'%':'px'));
      else document.documentElement.style.removeProperty(prop);
      document.body.classList.toggle('wb-size-'+k,!!size[k]);
    }
    if(size.dock)$('layout').style.setProperty('--dock-size',size.dock+'px');
    else $('layout').style.removeProperty('--dock-size');
    applyZoom();
    window.StudioPanes?.refresh();
    $('demo-trends').setAttribute('aria-pressed',String(!config.hidden));
    $('frame-cards').dataset.keys='';updateFrameCards();metrics();
  }
  function savePanes(values,reset=[]){
    config.panes=StudioPanes.clean(values);
    for(const key of reset)delete config.size[key];
    if(reset.length)apply();else persist();
  }
  function layout(){
    let saved=read(shelf,[]);if(!Array.isArray(saved))saved=[];
    saved=saved.filter(x=>typeof x?.name==='string'&&x.data).slice(0,50);
    const capture=()=>{
      const dock=parseFloat($('layout').style.getPropertyValue('--dock-size'));
      if(dock)config.size.dock=dock;
      config.size.zoom=+$('wb-zoom').value;config.panes=capturePanes();return clean(config);
    };
    modal('工作区布局',`<div class="wb-tools" id="wb-layout">
      <div class="wb-row"><label>界面与字号</label><input id="wb-zoom" type="range" min="80" max="135" step="5" value="${config.size.zoom||100}"><output id="wb-percentage">${config.size.zoom||100}%</output></div>
      <div id="wb-pages"></div>
      <div class="wb-row"><input id="wb-name"  placeholder="布局名称" maxlength="40"><button class="btn" id="wb-store">保存当前布局</button></div>
      <div class="wb-list">${saved.map((item,i)=>`<div class="wb-row"><button class="link" data-wb-restore="${i}">${esc(item.name)}</button><span class="push"></span><button class="icon" data-wb-delete="${i}" title="移除">${icon('x')}</button></div>`).join('')}</div>
      <div class="wb-row"><button class="link" id="wb-import">导入布局与配色</button><input hidden type="file" accept=".json" id="wb-file"><button class="link" id="wb-export">导出 JSON</button><span class="push"></span><button class="link" id="wb-reset">恢复默认</button></div></div>`,
      [['取消'],['应用',()=>{config=capture();apply();},true]]);
    const capturePanes=StudioPanes.layoutFields($('wb-pages'));
    $('wb-zoom').oninput=()=>{$('wb-percentage').textContent=$('wb-zoom').value+'%';};
    const restore=data=>{config=clean(data);apply();$('dialog').close();};
    on('wb-reset',()=>{
      StudioPanes.exitMax();
      document.dispatchEvent(new CustomEvent('studio-reset-panes',{detail:'science'}));
      restore({});
    });
    on('wb-store',()=>{
      const name=$('wb-name').value.trim();if(!name)throw Error('请输入布局名称。');
      saved=[{name,data:capture()},...saved.filter(x=>x.name!==name)].slice(0,50);
      localStorage.setItem(shelf,JSON.stringify(saved));apply();layout();
    });
    for(const b of all('[data-wb-restore]'))b.onclick=()=>restore(saved[+b.dataset.wbRestore].data);
    for(const b of all('[data-wb-delete]'))b.onclick=()=>{saved.splice(+b.dataset.wbDelete,1);localStorage.setItem(shelf,JSON.stringify(saved));layout();};
    on('wb-export',()=>api.save('studio-layout.json',JSON.stringify({schema:'CP2K-Layout-2',data:capture()},null,2)));
    on('wb-import',()=>$('wb-file').click());
    $('wb-file').onchange=wrap(async()=>{
      const f=$('wb-file').files[0];if(!f)return;
      if(f.size>1048576)throw Error('布局文件过大。');
      const json=JSON.parse(await f.text());
      if(json.schema!=='CP2K-Layout-2'||!json.data?.size)throw Error('请选择 Studio 导出的布局文件。');
      restore(json.data);
    });
  }
  function metrics(){
    const list=all('#metrics .metric');
    let visible=0;
    list.forEach((card,i)=>{
      const k=metricKeys[i],cfg=config.overview[k]||{};
      show(card,!cfg.hide);if(!cfg.hide)visible++;
      card.style.removeProperty('background');
      for(const prop of ['wash','pool','bloom','reflex','ink','copy','muted'])card.style.removeProperty('--'+prop);
      if(cfg.base||cfg.main||cfg.ink||cfg.light||config.palette){
        const [wash,pool,bloom,ink]=presets[config.palette]||presets.极光;
        const values={wash:cfg.base||wash,pool:cfg.main||pool,bloom:cfg.light||bloom,reflex:cfg.main||pool,ink:cfg.ink||ink};
        values.copy=values.muted=values.ink;
        for(const [prop,value] of Object.entries(values))card.style.setProperty('--'+prop,value);
        card.style.background='var(--wash)';
        card.classList.add('wb-metric');
      }else card.classList.remove('wb-metric');
      card.oncontextmenu=e=>{
        e.preventDefault();
        menu(e.clientX,e.clientY,[
          ['palette','配色',()=>metricEditor(k)],['eye-off','隐藏此卡',()=>{config.overview[k]={...cfg,hide:true};persist();metrics();}],
          ['layout-grid','管理概览指标',()=>metricEditor(k)]
        ],{title:card.querySelector('.metric-top').textContent.trim(),target:card});
      };
    });
    show($('metrics'),!list.length||!!visible);
    $('metrics').style.gridTemplateColumns=visible&&visible<4?'repeat('+visible+',minmax(0,1fr))':'';
  }
  function metricEditor(selected=metricKeys[0]){
    const copy=structuredClone(config.overview);
    const labels=metricKeys.map((k,i)=>all('#metrics .metric-top')[i]?.textContent||['步数','收敛','温度','剩余时间'][i]);
    const current=k=>{const [base,main,light,ink]=presets[config.palette]||presets.极光;return {base,main,light,ink,...copy[k]};};
    modal('概览指标',`<div class="wb-tools" id="wb-metric-edit">
      <div class="wb-list">${metricKeys.map((k,i)=>`<div class="wb-row"><label><input type="checkbox" data-metric-show="${k}" ${copy[k]?.hide?'':'checked'}> ${esc(labels[i])}</label><span class="push"></span><button class="link" data-metric-edit="${k}">配色</button></div>`).join('')}</div>
      <b id="wb-metric-name"></b><div class="wb-fields">${['base','main','light','ink'].map(k=>`<label>${fields[k]}<input type="color" data-metric-color="${k}"></label>`).join('')}</div>
      <div class="wb-palettes">${Object.entries(presets).map(([name,c])=>`<button data-metric-theme="${name}" style="--a:${c[0]};--b:${c[1]};--c:${c[2]}">${name}</button>`).join('')}</div>
      </div>`,[['取消'],['恢复默认',()=>{config.overview={};persist();metrics();}],['应用',()=>{config.overview=copy;persist();metrics();},true]]);
    function refreshEditor(){
      $('wb-metric-name').textContent=labels[metricKeys.indexOf(selected)];
      for(const input of all('[data-metric-color]'))input.value=current(selected)[input.dataset.metricColor];
    }
    for(const b of all('[data-metric-edit]'))b.onclick=()=>{selected=b.dataset.metricEdit;refreshEditor();};
    for(const b of all('[data-metric-theme]'))b.onclick=()=>{
      const [base,main,light,ink]=presets[b.dataset.metricTheme];
      copy[selected]={...copy[selected],base,main,light,ink};refreshEditor();
    };
    for(const b of all('[data-metric-show]'))b.onchange=()=>{const k=b.dataset.metricShow;copy[k]={...copy[k],hide:!b.checked};};
    for(const input of all('[data-metric-color]'))input.oninput=()=>{copy[selected]={...copy[selected],[input.dataset.metricColor]:input.value};};
    refreshEditor();
  }
  let menuTarget,previousFocus;
  function closeMenu(){
    if(!popup)return;
    popup.remove();popup=null;
    menuTarget?.classList.remove('ctx-target');menuTarget=null;
    previousFocus?.focus({preventScroll:true});previousFocus=null;
  }
  function navigate(e,box,close){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return;}
    if(!['ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'].includes(e.key))return;
    const list=all('button:enabled',box).filter(b=>b.checkVisibility()),i=list.indexOf(document.activeElement);
    if(!list.length)return;
    const end=list.length-1,back=e.key==='ArrowUp'||e.key==='ArrowLeft';
    const next=e.key==='Home'?0:e.key==='End'?end:back?(i<=0?end:i-1):(i+1)%list.length;
    e.preventDefault();e.stopPropagation();list[next].focus();
  }
  function menu(x,y,items,{title,target,anchor}={}){
    closeMenu();
    previousFocus=document.activeElement;menuTarget=target;
    target?.classList.add('ctx-target');
    popup=document.createElement('div');popup.className='wb-menu';popup.setAttribute('role','menu');
    function group(cls){
      const el=document.createElement('div');el.className=cls;popup.append(el);return el;
    }
    function button(parent,label,callback){
      const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');
      b.textContent=label;b.onclick=wrap(()=>{closeMenu();return callback();});parent.append(b);return b;
    }
    if(title){group('menu-title').textContent=title;popup.setAttribute('aria-label',title);}
    for(const item of items){
      if(!item){popup.append(document.createElement('hr'));continue;}
      if(item.title){group('menu-title').textContent=item.title;continue;}
      if(item.swatches){
        const row=group('menu-swatches');
        for(const [name,[base,main,light]] of item.swatches){
          const b=button(row,'',()=>item.pick(name));
          b.title='配色 '+name;b.setAttribute('aria-label',b.title);
          b.style.cssText='--a:'+base+';--b:'+main+';--c:'+light;
        }
        continue;
      }
      if(item.choices){
        const row=group('segment menu-kinds');row.setAttribute('role','group');row.setAttribute('aria-label','显示内容');
        for(const [,name,fn,opt] of item.choices){
          const b=button(row,name==='三维结构'?'三维':name,fn);
          b.setAttribute('role','button');b.setAttribute('aria-pressed',String(opt.checked));
          b.disabled=!!opt.disabled;b.title=opt.disabled||name;
        }
        continue;
      }
      const [glyph,label,callback,opt={}]=item,b=button(popup,label,callback);
      b.innerHTML=icon(opt.checked?'check':glyph)+'<span>'+esc(label)+'</span>';
      if(opt.checked!=null){b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(opt.checked));}
      if(opt.danger)b.className='danger';
      if(opt.disabled){b.disabled=true;b.title=opt.disabled;}
      if(opt.key||opt.disabled){
        const note=document.createElement('small');note.textContent=opt.key||opt.disabled;b.append(note);
      }
    }
    popup.onkeydown=e=>navigate(e,popup,closeMenu);
    const slot=$('terminal-slot')?.getBoundingClientRect();
    const bottom=slot?.height?Math.max(110,slot.top):innerHeight;
    popup.style.maxHeight=(bottom-16)+'px';
    document.body.append(popup);icons();
    const {width,height}=popup.getBoundingClientRect();
    popup.style.left=clamp(x,8,innerWidth-width-8)+'px';
    popup.style.top=clamp(anchor==='bottom'?y-height:y,8,bottom-height-8)+'px';
    popup.querySelector('button:enabled')?.focus({preventScroll:true});
  }
  function tools(){
    const r=$('wb-tools').getBoundingClientRect();
    menu(r.right+10,r.bottom,[
      {title:'分析'},['atom','原子分组',()=>StudioScience.editGroups()],['route','轨迹分析',()=>openTrajectoryAnalysis()],
      ['chart-no-axes-combined','科研绘图',()=>StudioGraphs.open()],['columns-2','对比工作区',()=>StudioGraphs.compare()],
      ['activity','异常诊断',()=>StudioTimeline.diagnostics()],
      {title:'轨迹与渲染'},['gallery-horizontal-end','时间轴与书签',()=>StudioTimeline.open()],['film','导出轨迹',()=>StudioTimeline.movie()],
      ['aperture','渲染工作室',()=>StudioRender.open()],
      {title:'显示与布局'},['chart-spline','帧间曲线卡',cards],['gauge','概览指标',()=>metricEditor()],['layout-template','工作区布局',layout,{key:'Ctrl+Shift+L'}]
    ],{anchor:'bottom'});
  }
  // A resize, scroll or page change can invalidate all dividers at once.
  // Read their bounds together before changing a single style.
  const dividerPages={left:'project',inspector:'project',strip:'project',panel:'overview',log:'overview',out:'output',table:'tables',liveJobs:'jobs',jobHistory:'jobs',modelLeft:'modeling',wfLeft:'workflow',wfCards:'workflow',wfOut:'workflow',sciDetail:'science'};
  const dividers=[];
  let dividerObserver,dividerFrame=0;
  function layoutDividers(){
    if(dividerFrame)return;
    if(window.StudioRenderGate?.defer('dividers',layoutDividers))return;
    dividerFrame=requestAnimationFrame(()=>{
      dividerFrame=0;
      if(window.StudioRenderGate?.defer('dividers',layoutDividers))return;
      const placements=dividers.map(({measure})=>measure());
      dividers.forEach(({handle},i)=>{
        const position=placements[i];
        if(handle.hidden!==!position)handle.hidden=!position;
        if(position)Object.assign(handle.style,position);
      });
    });
  }
  function split(name,label,anchor,edge,measure,valid=()=>true){
    const h=document.createElement('div'),vert=edge==='right';h.className='wb-split '+(vert?'right':'top');
    h.dataset.split=name;h.title=label+' · 双击复位';h.setAttribute('role','separator');h.tabIndex=0;
    h.setAttribute('aria-orientation',vert?'vertical':'horizontal');h.setAttribute('aria-label',label);
    document.body.append(h);
    let currentAnchor;
    function draw(){
      if(isPanel||dividerPages[name]!==page)return;
      const el=document.querySelector(anchor),r=el?.getBoundingClientRect();
      if(el!==currentAnchor){
        if(currentAnchor)dividerObserver.unobserve(currentAnchor);
        if(el)dividerObserver.observe(el);
        currentAnchor=el;
      }

      if(!r?.width||!r.height||!valid()||active||isPanel||el.closest('.pn-fold,.pn-max')||document.querySelector('.pn-max')||el.closest('.wf-grid,.m21-grid')?.querySelector(':scope > .pn-hide,:scope > .pn-fold')&&vert)return;
      const limit=el.closest('.wf-pane,#workflow,#modeling,#science,#jobs');
      const y=edge==='bottom'?r.bottom+3:r.top;
      let top=r.top,bottom=r.bottom,left=r.left,right=r.right;
      if(limit){
        const bounds=limit.getBoundingClientRect(),main=$('main').getBoundingClientRect();
        top=Math.max(top,bounds.top,main.top);bottom=Math.min(bottom,bounds.bottom,main.bottom);
        left=Math.max(left,bounds.left,main.left);right=Math.min(right,bounds.right,main.right);
        if(vert ? bottom<=top||r.right<left||r.right>right+1 :
          right<=left||y<Math.max(bounds.top-1,main.top)||y>Math.min(bounds.bottom+2,main.bottom)){
          return;
        }
      }
      return vert?{left:(r.right+1)+'px',top:top+'px',height:(bottom-top)+'px'}:{left:left+'px',top:y+'px',width:(right-left)+'px'};
    }
    dividers.push({handle:h,measure:draw});
    if(!dividerObserver){
      dividerObserver=new ResizeObserver(layoutDividers);
      for(const e of [$('main'),$('project'),$('panels'),$('layout'),$('sample-tile')])if(e)dividerObserver.observe(e);
      document.addEventListener('scroll',layoutDividers,true);window.addEventListener('resize',layoutDividers);
      document.addEventListener('wb-refresh',layoutDividers);
    }
    let startY=0,startHeight=0;
    h.onpointerdown=e=>{
      if(e.button)return;
      startY=e.clientY;startHeight=document.querySelector(anchor)?.offsetHeight||0;
      e.preventDefault();h.setPointerCapture(e.pointerId);h.classList.add('dragging');
    };
    let changing=false;
    h.onpointermove=e=>{
      if(!h.hasPointerCapture(e.pointerId))return;
      const n=edge==='bottom'?startHeight+e.clientY-startY:measure(e.clientX,e.clientY);config.size[name]=clamp(Math.round(n),...sizes[name]);sizing();
    };
    function sizing(){
      document.body.classList.add('wb-size-'+name);
      document.documentElement.style.setProperty('--wb-'+name,config.size[name]+(name==='panel'?'%':'px'));
      if(!changing){changing=true;requestAnimationFrame(()=>{changing=false;document.dispatchEvent(new Event('wb-refresh'));});}
    }
    h.onlostpointercapture=()=>{h.classList.remove('dragging');persist();};
    h.ondblclick=()=>{delete config.size[name];apply();};
    h.onkeydown=e=>{
      if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();const r=h.getBoundingClientRect(),d=['ArrowLeft','ArrowUp'].includes(e.key)?-10:10;
      config.size[name]=clamp(Math.round(measure(r.x+d,r.y+d)),...sizes[name]);sizing();persist();
    };
  }
  function maximize(el){
    const button=(active||el).querySelector('#view-full,#graph-full');
    if(button){
      expandButton(button,!active||page==='structure'||page==='output');icons();
    }
    if(active){active.classList.remove('wb-max');active=null;}
    else{
      active=el;const r=$('main').getBoundingClientRect();
      active.style.setProperty('--wb-right',Math.max(0,innerWidth-r.right)+'px');
      active.classList.add('wb-max');
    }
    document.dispatchEvent(new Event('wb-refresh'));
  }
  function applyZoom(){
    if(!api.zoomUI||isPanel)return;
    const base=innerWidth*(api.zoomLevel?.()||1);
    api.zoomUI(Math.min((config.size.zoom||100)/100,Math.max(1,base/1040)));
  }
  function mount(){
    window.addEventListener('resize',applyZoom);
    const insert=(target,id,label,glyph,callback)=>{
      const b=document.createElement('button');b.id=id;b.className='icon';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=icon(glyph);
      target.before(b);b.onclick=wrap(callback);return b;
    };
    $('wb-tools').onclick=wrap(tools);
    for(const [id,trigger] of [['open-options','open-menu'],['remote-menu','remote-switch']]){
      const box=$(id),b=$(trigger);
      const keys=e=>navigate(e,box,()=>{b.click();b.focus();});
      box.addEventListener('keydown',keys);
      b.addEventListener('keydown',e=>{
        if(box.classList.contains('hide')){
          if(!['ArrowDown','ArrowUp'].includes(e.key))return;
          b.click();
        }
        keys(e);
      });
    }
    insert($('demo-position'),'wb-timeline','时间轴、书签与导出','timer',()=>StudioTimeline.open());
    insert($('frame-index'),'wb-time-view','时间轴、书签与导出','timer',()=>StudioTimeline.open());
    $('demo-trends').addEventListener('click',()=>{config.hidden=$('demo-trends').getAttribute('aria-pressed')!=='true';if(!config.hidden&&!ordered().length){if(available.includes('distance'))config.hideDistance=false;else config.order=null;updateFrameCards();}persist();});
    document.addEventListener('keydown',e=>{
      if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='l'&&!$('dialog').open){e.preventDefault();layout();}
    });
    $('demo-trends').oncontextmenu=e=>{e.preventDefault();cards();};
    $('demo-trends').title='帧间曲线 · 右键设置';
    $('resize-ai').addEventListener('lostpointercapture',()=>{config.size.dock=parseFloat($('layout').style.getPropertyValue('--dock-size'))||undefined;persist();});
    $('resize-ai').addEventListener('dblclick',()=>{delete config.size.dock;persist();});
    document.addEventListener('pointerdown',e=>{if(popup&&!popup.contains(e.target))closeMenu();},true);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('dialog').open){if(popup)closeMenu();else if(active)maximize();}});
    for(const el of all('#view-card,#graph-card,#log-card,#project .library')){
      el.querySelector('.card-head').addEventListener('dblclick',e=>{if(!e.target.closest('button,input,select'))maximize(el);});
    }
    document.querySelector('#sample-tile .view-title').ondblclick=()=>$('demo-focus').click();
    const rect=id=>$(id).getBoundingClientRect();
    split('left','工程栏宽度','#project .library','right',x=>x-rect('project').left,()=>$('main').clientWidth>680&&!$('project').matches('.focus-view,.has-files'));
    split('inspector','结构信息高度','#inspector','top',(_,y)=>rect('project').bottom-y,()=>$('main').clientWidth>680&&$('main').clientWidth<1060);
    split('strip','帧间曲线卡高度','#frame-cards','top',(_,y)=>rect('sample-tile').bottom-y-14);
    split('panel','模型与曲线','#viewer-home','right',x=>100*(x-rect('panels').left)/rect('panels').width,()=>rect('graph-home').left>rect('viewer-home').left+100);
    for(const [name,id,label] of [['log','log-home','概览日志'],['out','big-log','日志'],['table','table-content','数据表']])
      split(name,label+'高度','#'+id,'top',(_,y)=>rect(id).bottom-y);
    for(const [name,label,anchor] of [['liveJobs','当前作业','#live-jobs'],['jobHistory','启动记录','#jobs .task-section:not(#live-jobs)']]){
      split(name,label+'高度',anchor,'bottom',(_,y)=>y-document.querySelector(anchor).getBoundingClientRect().top-3,()=>page==='jobs');
    }
    split('modelLeft','建模栏宽度','#modeling .m21-editor','right',x=>x-rect('modeling').left-14,()=>$('modeling')&&!$('modeling').classList.contains('hide')&&!$('modeling').classList.contains('m21-collapsed')&&$('main').clientWidth>680);
    split('wfLeft','步骤栏宽度','#workflow .wf-sequence','right',x=>x-rect('workflow').left-18,()=>$('workflow')&&!$('workflow').classList.contains('hide')&&$('main').clientWidth>760);
    split('wfCards','状态卡高度','#workflow .wf-summary','bottom',(_,y)=>y-document.querySelector('#workflow .wf-summary').getBoundingClientRect().top-3,()=>$('main').clientWidth>730);
    split('wfOut','执行结果高度','#workflow #wf-response','bottom',(_,y)=>y-rect('wf-response').top-3,()=>$('workflow')&&!$('workflow').classList.contains('hide'));
    split('sciDetail','数值表高度','#science .sci-detail','top',(_,y)=>rect('science').bottom-y-12,()=>$('science')&&!$('science').classList.contains('hide')&&!!document.querySelector('#science .sci-detail[open]'));
    if(!isPanel)apply(false);
    icons();
  }
  return {presets,cardDefaults,menu,savePanes,readPanes:()=>config.panes,inspect:()=>({config:structuredClone(config),sizes,palettes:Object.keys(presets),keys}),patch:value=>{
          config=clean({...config,...value,size:{...config.size,...value.size}});apply();
        },mount,pick,decorate,showCards,palette,layout,cards,keys,desc,metrics,metricEditor,available:()=>available,exitMax:()=>{if(active)maximize();}};
})();
