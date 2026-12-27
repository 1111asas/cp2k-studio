'use strict';
// Pane state is part of the existing saved/exported workbench layout.
window.StudioPanes=(()=>{
  const panes={
    state:['workflow','当前状态','#wf-sum-card','.wf-kpi-label','metric'],
    progress:['workflow','步骤进度','#wf-sum-card-progress','.wf-kpi-label','metric'],
    selected:['workflow','当前选中','#wf-sum-card-op','.wf-kpi-label','metric'],
    steps:['workflow','流程步骤','.wf-sequence',':scope > .wf-section-head','column'],
    params:['workflow','步骤设置','.wf-pane',':scope > .wf-section-head','column'],
    response:['workflow','执行结果','.wf-output','.wf-section-head','row'],
    tools:['modeling','建模工具','.m21-editor','.pn-tools-title','column'],
    model:['modeling','三维画布','.m21-stage','.m21-stagehead','column'],
    'model-bar':['modeling','建模工具栏','.m21-head'],
    'sci-chart':['science','数据绘图','.sci-body','.sci-head','row'],
    'sci-table':['science','数值预览','.sci-detail','summary','details'],
    'ta-form':['science','轨迹参数','#ta-form'],
    'ta-chart':['science','轨迹曲线','#ta-inline-result'],
    'ta-report':['science','统计摘要','#ta-report'],
    live:['jobs','当前作业','#live-jobs','.task-strip','row'],
    history:['jobs','启动记录','.task-section:not(#live-jobs)','.task-strip','row']
  };
  const sizes={workflow:['wfCards','wfLeft','wfOut'],modeling:['modelLeft'],science:['sciDetail'],jobs:['liveJobs','jobHistory']};
  const ids=()=>Object.keys(panes).filter(k=>panes[k][0]===page);
  const element=k=>$(panes[k][0])?.querySelector(panes[k][2]);
  const config=()=>StudioWorkbench.readPanes();
  const picked=k=>config()[k]||{};
  const clamp=(a,min,max)=>Math.min(max,Math.max(min,a));
  const colors={base:'底色',main:'主色',light:'高光',ink:'文字'};
  const scales={alpha:['底色不透明度',25,100,90],blur:['磨砂',0,40,16],power:['光效强度',0,100,65]};
  function clean(raw){
    const result={};
    for(const k of Object.keys(panes)){
      const p=raw?.[k];if(!p||typeof p!=='object')continue;
      const v={};
      if(panes[k][4]&&p.hide)v.hide=true;
      if(panes[k][4]&&p.fold)v.fold=true;
      if(Number.isFinite(p.weight))v.weight=clamp(p.weight,.1,10);
      if(p.style&&Object.keys(colors).every(c=>/^#[\da-f]{6}$/i.test(p.style[c]))){
        const s=v.style={};
        for(const c in colors)s[c]=p.style[c];
        for(const [c,[,lo,hi,d]] of Object.entries(scales))s[c]=Number.isFinite(p.style[c])?clamp(p.style[c],lo,hi):d;
      }
      if(Object.keys(v).length)result[k]=v;
    }
    return result;
  }
  const preset=name=>{
    const [base,main,light,ink]=StudioWorkbench.presets[name];
    return {base,main,light,ink,alpha:91,blur:16,power:70};
  };
  let active,scheduled=false,installed=false;
  function schedule(){
    if(scheduled)return;scheduled=true;
    requestAnimationFrame(()=>{scheduled=false;document.dispatchEvent(new Event('wb-refresh'));});
  }
  function commit(next,reset=[]){
    StudioWorkbench.savePanes(next,reset);refresh();schedule();
  }
  function change(k,patch){
    const next={...config(),[k]:{...picked(k),...patch}};
    if(k==='response'&&patch.hide===false)next.params={...picked('params'),hide:false,fold:false};
    if(k==='tools')$('modeling')?.classList.remove('m21-collapsed');
    commit(next);
  }
  function paint(el,style){
    el.classList.toggle('pn-painted',!!style);
    if(style)el.style.setProperty('--pn-blur-px',style.blur+'px');
    else el.style.removeProperty('--pn-blur-px');
    for(const c in colors)if(style)el.style.setProperty('--pn-'+c,style[c]);else el.style.removeProperty('--pn-'+c);
    for(const c in scales)if(style)el.style.setProperty('--pn-'+c,style[c]+'%');else el.style.removeProperty('--pn-'+c);
  }
  function edit(k){
    const presets=StudioWorkbench.presets;
    const metric=panes[k][4]==='metric',source=element(k),current=picked(k).style;
    const v={...preset(document.documentElement.dataset.palette==='frostlight'?'极地':'极光'),
      ...(current||(metric?StudioWorkbench.cardDefaults(source):{}))};
    let customized=!!current;
    modal('面板外观 · '+panes[k][1],`<div id="pn-edit" class="wb-tools">
      <div id="pn-preview"><small>效果预览</small><b>${panes[k][1]}</b></div>
      <div class="wb-palettes">${Object.entries(presets).map(([n,c])=>`<button data-pn-swatch="${n}" style="--a:${c[0]};--b:${c[1]};--c:${c[2]}">${n}</button>`).join('')}</div>
      <div class="wb-fields pn-colors">${Object.entries(colors).map(([c,n])=>`<label>${n}<input type="color" data-pn-field="${c}"></label>`).join('')}</div>
      <div class="wb-fields">${Object.entries(scales).map(([c,[n,min,max]])=>`<label>${n}<input type="range" min="${min}" max="${max}" data-pn-field="${c}"></label>`).join('')}</div>
      </div>`,[['取消'],['默认外观',()=>change(k,{style:null})],['应用',()=>change(k,{style:customized?v:null}),true]]);
    const inputs=all('[data-pn-field]'),preview=$('pn-preview');
    if(metric)preview.classList.add(...[...source.classList].filter(name=>name.startsWith('wf-kpi')));
    const sync=()=>{for(const n of inputs)n.value=v[n.dataset.pnField];paint(preview,customized?v:null);};
    for(const b of all('[data-pn-swatch]'))b.onclick=()=>{customized=true;Object.assign(v,preset(b.dataset.pnSwatch));sync();};
    for(const n of inputs)n.oninput=()=>{customized=true;v[n.dataset.pnField]=n.type==='color'?n.value:n.valueAsNumber;paint(preview,v);};
    sync();
  }
  function exitMax(){
    if(!active)return;
    active.classList.remove('pn-max');
    for(const el of all('.pn-focus-path'))el.classList.remove('pn-focus-path');
    active=null;refresh();schedule();
  }
  function maximize(k){
    const el=element(k),previous=active;
    exitMax();if(!el||el===previous)return;
    if(picked(k).fold)change(k,{fold:false});
    if(el.tagName==='DETAILS')el.open=true;
    if(k==='response'&&picked('params').fold)change('params',{fold:false});
    for(let p=el.parentElement;p&&p!==$('main');p=p.parentElement)p.classList.add('pn-focus-path');
    active=el;el.classList.add('pn-max');refresh();schedule();
  }
  function reset(k){
    exitMax();const next={...config()};
    const clear=k?[k]:ids();
    for(const id of clear)delete next[id];
    if(clear.includes('tools'))$('modeling')?.classList.remove('m21-collapsed');
    const byPane={state:['wfCards'],progress:['wfCards'],selected:['wfCards'],steps:['wfLeft'],params:['wfLeft'],response:['wfOut'],tools:['modelLeft'],model:['modelLeft'],'sci-table':['sciDetail'],live:['liveJobs'],history:['jobHistory']};
    if(!k)document.dispatchEvent(new CustomEvent('studio-reset-panes',{detail:page}));
    commit(next,k?byPane[k]||[]:sizes[page]||[]);
  }
  function layoutFields(host){
    const copy=structuredClone(config()),keys=ids().filter(k=>panes[k][4]);
    if(!keys.length){host.hidden=true;return ()=>copy;}
    host.innerHTML='<b>本页显示</b><div class="pn-fields">'+keys.map(k=>'<label><input type="checkbox" data-pn-check="'+k+'" '+(picked(k).hide?'':'checked')+'>'+panes[k][1]+'</label>').join('')+'</div>';
    return ()=>{
      for(const n of all('[data-pn-check]',host)){
        const k=n.dataset.pnCheck;copy[k]={...copy[k],hide:!n.checked};
        if(n.checked&&picked(k).hide)copy[k].fold=false;
        if(k==='response'&&n.checked&&picked(k).hide)copy.params={...copy.params,hide:false,fold:false};
      }
      return copy;
    };
  }
  function pageMenu(){
    const trigger=$('pn-manage'),r=trigger.getBoundingClientRect();
    const trajectoryPage=page==='science'&&$('science-traj')&&!$('science-traj').classList.contains('hide');
    const items=trajectoryPage?[]:ids().filter(k=>panes[k][4]).map(k=>{
      const hidden=picked(k).hide||picked(k).fold;
      return [hidden?'eye-off':'check',panes[k][1],()=>{
        exitMax();change(k,{hide:!hidden,fold:false});
      }];
    });
    if(trajectoryPage&&$('ta-toggle')){
      items.push([$('ta-toggle').getAttribute('aria-expanded')==='true'?'check':'eye-off','分析参数',()=>$('ta-toggle').click()]);
      if($('ta-report'))items.push([$('ta-report').open?'check':'eye-off','结果摘要',()=>{$('ta-report').open=!$('ta-report').open;}]);
      if($('ta-focus'))items.push([$('ta-focus').title==='还原'?'minimize-2':'maximize-2',$('ta-focus').title,()=>$('ta-focus').click()]);
    }
    if(items.length)items.push(null);
    StudioWorkbench.menu(r.left,r.bottom+5,items.concat([
      ['panels-top-left','显示本页全部面板',()=>{
        exitMax();const next={...config()};
        for(const k of ids())next[k]={...picked(k),hide:false,fold:false};
        $('modeling')?.classList.remove('m21-collapsed');
        commit(next);document.dispatchEvent(new CustomEvent('studio-show-panes',{detail:page}));
      }],
      ['rotate-ccw','重置本页布局',()=>reset()],['layout-dashboard','工作区布局',StudioWorkbench.layout]
    ]));
  }
  const detached=['model','steps','response','sci-chart','ta-chart','live','history'];
  async function detach(k){
    const el=element(k);if(!el||!detached.includes(k))return;
    const style=getComputedStyle(el),ctx={route:'inspection',title:panes[k][1],ink:style.getPropertyValue('--ink'),bg:style.getPropertyValue('--pn-base')||style.getPropertyValue('--dock'),accent:style.getPropertyValue('--accent')};
    if(k==='model'){
      ctx.frame=StudioModeling.getViewer()?.getRenderFrame();
      if(!ctx.frame)return toast('请先新建或导入结构。');
      ctx.title=$('m21-title').textContent||ctx.title;
    }else if(k==='ta-chart'||k==='sci-chart'){
      const svg=el.querySelector('#ta-plot svg,svg.ta-chart'),canvas=el.querySelector('canvas');
      if(svg){
        const copy=svg.cloneNode(true),box=svg.getBoundingClientRect();
        copy.setAttribute('xmlns','http://www.w3.org/2000/svg');
        if(!copy.hasAttribute('viewBox'))copy.setAttribute('viewBox','0 0 '+box.width+' '+box.height);
        copy.setAttribute('width',box.width);copy.setAttribute('height',box.height);
        const ss=getComputedStyle(svg);copy.style.color=ss.color;copy.style.font=ss.font;
        for(const key of ['muted','ink','copy','line','accent','dock','edge','strip','bar','light'])copy.style.setProperty('--'+key,ss.getPropertyValue('--'+key));
        const original=svg.querySelectorAll('text,path,line,rect,polyline,circle');
        copy.querySelectorAll('text,path,line,rect,polyline,circle').forEach((item,i)=>{
          const cs=getComputedStyle(original[i]);
          for(const key of ['fill','stroke','strokeWidth','font','opacity','textAnchor'])item.style[key]=cs[key];
        });
        copy.querySelector('.ta-cursor')?.remove();copy.querySelector('.ta-box')?.remove();
        ctx.image='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));
      }else if(canvas?.width)ctx.image=canvas.toDataURL('image/png');
      else return toast('请先生成曲线。');
      ctx.title=el.querySelector('strong')?.textContent||ctx.title;
    }else{
      ctx.text=(k==='steps'?$('wf-list'):k==='response'?$('wf-response'):el).innerText.trim()||'暂无记录';
    }
    return api.popup(ctx);
  }
  function openMenu(k,x,y){
    const p=picked(k),type=panes[k][4],items=[['sliders-horizontal','编辑外观',()=>edit(k)]];
    if(type==='metric'){
      items.push({swatches:Object.entries(StudioWorkbench.presets),pick:name=>change(k,{style:preset(name)})});
    }
    items.push(['rotate-ccw','默认外观',()=>change(k,{style:null})]);
    if(k==='ta-chart'&&$('ta-focus')){
      items.push(null,[$('ta-focus').title==='还原'?'minimize-2':'maximize-2',$('ta-focus').title,()=>$('ta-focus').click()]);
      if(!api.browserPreview)items.push(['external-link','在独立窗口查看',()=>detach(k)]);
    }
    if(type){
      items.push(null,[active===element(k)?'minimize-2':'maximize-2',active===element(k)?'还原':'放大',()=>maximize(k)]);
      if(detached.includes(k)&&!api.browserPreview)items.push(['external-link','在独立窗口查看',()=>detach(k)]);
      items.push(['eye-off','隐藏此面板',()=>{exitMax();change(k,{hide:true});}],
        ['layout-panel-left','管理本页面板',pageMenu],['rotate-ccw','重置面板',()=>reset(k)]);
    }
    StudioWorkbench.menu(x,y,items,{title:panes[k][1],target:element(k)});
  }
  function toggle(k){
    const el=element(k);
    if(el.tagName==='DETAILS'){el.open=!el.open;schedule();return;}
    if(active===el)exitMax();
    change(k,{hide:false,fold:!picked(k).fold});
  }
  function button(action,glyph,label){
    const b=document.createElement('button');b.type='button';b.className='icon pn-action';b.title=label;b.setAttribute('aria-label',label);
    b.dataset.pnAction=action;b.innerHTML=icon(glyph);return b;
  }
  function attach(el,k){
    const [,title,,selector,type]=panes[k];el.dataset.pn=k;
    if(!selector)return;
    if(k==='tools'&&!el.querySelector('.pn-tools-title')){
      const bar=document.createElement('div');bar.className='pn-tools-title';bar.innerHTML='<strong>建模工具</strong>';el.prepend(bar);
    }
    const head=el.querySelector(selector);if(!head||head.querySelector(':scope > .pn-actions'))return;
    head.classList.add('pn-heading');
    const bar=document.createElement('span');bar.className='pn-actions';
    if(type!=='metric'&&type!=='details')bar.append(button('fold','chevron-up','折叠'));
    bar.append(button('max','maximize-2','放大'));
    bar.append(button('more','ellipsis','更多操作 · '+title));
    head.append(bar);
    head.addEventListener('dblclick',e=>{
      if(e.target.closest('button,input,select,textarea'))return;
      if(type!=='details'){e.preventDefault();maximize(k);}
    });
    bar.onclick=wrap(e=>{
      e.preventDefault();e.stopPropagation();
      const btn=e.target.closest('[data-pn-action]');if(!btn)return;
      const r=btn.getBoundingClientRect();
      if(btn.dataset.pnAction==='fold')return toggle(k);
      if(btn.dataset.pnAction==='max')return maximize(k);
      openMenu(k,r.left,r.bottom);
    });
    if(type==='metric')attachGrip(el,k);
    el.addEventListener('toggle',schedule);
    icons();
  }
  function attachGrip(el,k){
    const grip=document.createElement('span');
    grip.title='拖动调整卡片宽度，双击复位';grip.className='pn-grip';grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','vertical');
    el.append(grip);
    let drag;
    grip.onpointerdown=e=>{
      if(e.button)return;
      const row=[...el.parentElement.children].filter(n=>n.offsetWidth);
      const next=row[row.indexOf(el)+1];if(!next||Math.abs(next.offsetTop-el.offsetTop)>4)return;
      e.preventDefault();e.stopPropagation();grip.setPointerCapture(e.pointerId);
      const n=next.dataset.pn;
      drag={x:e.clientX,w:el.offsetWidth,total:el.offsetWidth+next.offsetWidth,next,n,weight:(picked(k).weight||1)+(picked(n).weight||1)};
    };
    grip.onpointermove=e=>{
      if(!drag||!grip.hasPointerCapture(e.pointerId))return;
      const width=clamp(drag.w+e.clientX-drag.x,130,drag.total-130);
      drag.a=drag.weight*width/drag.total;drag.b=drag.weight-drag.a;
      el.style.flexGrow=drag.a;drag.next.style.flexGrow=drag.b;
    };
    grip.onlostpointercapture=()=>{
      if(drag?.a)commit({...config(),[k]:{...picked(k),weight:drag.a},[drag.n]:{...picked(drag.n),weight:drag.b}});
      drag=null;
    };
    grip.ondblclick=e=>{
      e.stopPropagation();const v={...config()};
      for(const k of ['state','progress','selected'])v[k]={...picked(k),weight:1};
      commit(v);
    };
  }
  const last=new WeakMap();
  function refresh(){
    if(!installed||isPanel)return;
    if(active&&!active.isConnected)exitMax();
    const trigger=$('pn-manage'),keys=ids();
    trigger.hidden=!keys.length;
    trigger.classList.toggle('pn-has-hidden',keys.some(k=>picked(k).hide));
    for(const k of keys){
      const el=element(k);if(!el)continue;
      if(el.dataset.pn!==k)attach(el,k);
      const v=picked(k),max=el===active;
      const signature=JSON.stringify([v,max]);
      if(last.get(el)===signature)continue;
      last.set(el,signature);
      el.classList.toggle('pn-hide',!!v.hide);
      el.classList.toggle('pn-fold',!!v.fold);
      if(k==='tools'){
        const b=document.querySelector('[data-m21="togglePanel"]');
        if(b){b.innerHTML=icon(v.hide||v.fold?'panel-left-open':'panel-left-close');b.setAttribute('aria-expanded',String(!v.hide&&!v.fold));icons();}
      }
      if(panes[k][4]==='metric')el.style.flexGrow=v.weight||1;
      paint(el,v.style);
      const head=panes[k][3]&&el.querySelector(panes[k][3]);
      if(head){
        for(const b of head.querySelectorAll(':scope > .pn-actions > .pn-action')){
          const op=b.dataset.pnAction;if(op==='more')continue;
          const text=op==='fold'?(v.fold?'展开':'折叠'):(max?'还原':'放大');
          if(op==='max'&&b.title!==text){b.innerHTML=icon(max?'minimize-2':'maximize-2');lucide.createIcons({root:b});}
          b.setAttribute('aria-label',text);b.title=text;
          if(op==='fold')b.setAttribute('aria-expanded',String(!v.fold));
        }
      }
    }
  }
  function mount(){
    if(installed||isPanel)return;
    installed=true;
    $('pn-manage').onclick=pageMenu;
    // Import the old workflow presets once. The existing card order stays intact.
    if(!Object.keys(config()).length&&!localStorage.getItem('studio.panes.v1')){
      let old={};try{old=JSON.parse(localStorage.getItem('studio.workflow.cards.v1'))||{};}catch{}
      const initial={};
      for(const k of ['state','progress','selected']){
        const name=old[panes[k][2].slice(1)];
        if(Object.hasOwn(StudioWorkbench.presets,name))initial[k]={style:preset(name)};
      }
      if(Object.keys(initial).length)StudioWorkbench.savePanes(initial);
      try{localStorage.setItem('studio.panes.v1','1');}catch{}
    }
    document.addEventListener('contextmenu',e=>{
      if(e.defaultPrevented||e.target.closest('input,select,textarea,[contenteditable=true],.m21-view,#ta-plot'))return;
      let el=e.target.closest('[data-pn]');
      if(!el&&ids().length){refresh();el=e.target.closest('[data-pn]');}
      if(!el)return;
      e.preventDefault();openMenu(el.dataset.pn,e.clientX,e.clientY);
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&!$('dialog').open&&!document.querySelector('.wb-menu'))exitMax();
    },true);
    document.addEventListener('wb-refresh',refresh);
    document.addEventListener('click',e=>{
      if(!e.target.closest('[data-m21="togglePanel"]'))return;
      e.preventDefault();e.stopPropagation();exitMax();
      const show=picked('tools').hide||picked('tools').fold||$('modeling').classList.contains('m21-collapsed');
      change('tools',{hide:!show,fold:false});

    },true);
    icons();
  }
  return {mount,clean,refresh,layoutFields,edit,detach,exitMax};
})();
