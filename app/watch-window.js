'use strict';
(async()=>{
  const api=window.watchBoard,$=k=>document.getElementById('watch-'+k);
  const body=$('body'),box=body.closest('.watch-card'),select=$('metric');
  let info,value;
  window.addEventListener('storage',e=>{
    if(e.key!=='cp2k.appearance.v1')return;
    StudioBoot.paint(StudioBoot.read());paint();
  });
  function paint(){
    if(!info||document.hidden)return;
    const {item,source,metrics}=info;
    $('title').textContent=item.title||source.title;
    $('source').textContent=(source.sample?'内置示例':source.location)+'  ·  '+source.name;
    $('kind').textContent=WatchViews.kinds[item.kind]+' ▾';
    $('pin').setAttribute('aria-pressed',String(info.pinned));
    box.dataset.kind=item.kind;WatchViews.tint(box,item);
    select.hidden=!['curve','summary'].includes(item.kind);
    if(!select.hidden&&!select.options.length)select.innerHTML=WatchViews.options(metrics,item.metric,value?.available);
    select.value=item.metric||'auto';
    $('pin').textContent=info.pinned?'取消置顶':'置顶';
    WatchViews.render(body,value||{},item,metrics);
  }
  const onError=e=>{$('foot').classList.add('mb-error');$('foot').textContent=e.message;};
  api.onBoard(d=>{
    if(d.type==='card'){if(d.value.item.key!==info?.item.key)value=null;info=d.value;}
    else if(d.type==='feed'&&(!info||d.key===info.item.key))value=d.value;
    paint();
  });
  info=await api.board('popupInit');paint();
  document.addEventListener('visibilitychange',()=>{
    const update=api.board('screen',{value:!document.hidden});
    if(!document.hidden){window.StudioPerf?.track(update);paint();}
    update.catch(onError);
  });
  $('pin').onclick=async()=>{try{info.pinned=await api.board('pin',{value:!info.pinned});paint();}catch(e){onError(e);}};
  $('dock').onclick=()=>api.board('dock').catch(onError);
  select.onchange=()=>api.board('patch',{metric:select.value}).catch(onError);
  let menu;
  function closeMenu(){
    menu?.remove();menu=null;$('kind').setAttribute('aria-expanded','false');
  }
  function openMenu(x,y,full=false){
    closeMenu();
    menu=document.createElement('div');menu.className='wb-menu';menu.role='menu';
    function add(text,action,enabled=true,selected){
      const b=document.createElement('button');b.type='button';b.textContent=text;
      b.disabled=!enabled;b.role=selected==null?'menuitem':'menuitemradio';
      if(selected!=null)b.setAttribute('aria-checked',String(selected));
      b.onclick=()=>{closeMenu();$('kind').focus();action();};menu.append(b);
    }
    const {item,source}=info;
    for(const [kind,name] of Object.entries(WatchViews.kinds)){
      add(name,()=>api.board('patch',{kind}).catch(onError),kind==='structure'?source.hasXYZ:source.hasLog,item.kind===kind);
    }
    if(full){
      menu.append(document.createElement('hr'));
      if(!select.hidden)add('曲线指标…',()=>openDialog('metric'));
      add('卡片配色与强度',()=>openDialog('color'));
      add($('pin').textContent,()=>$('pin').click());
      add('停靠到监控台',()=>$('dock').click());
    }
    document.body.append(menu);
    menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-6))+'px';
    $('kind').setAttribute('aria-expanded','true');
    menu.querySelector('button:enabled').focus();
    menu.onkeydown=e=>{
      if(e.key==='Escape'){closeMenu();$('kind').focus();return;}
      if(!['ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();const buttons=[...menu.querySelectorAll('button:enabled')];
      buttons[(buttons.indexOf(e.target)+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();
    };
  }
  $('kind').onclick=()=>{
    if(menu)return closeMenu();
    const r=$('kind').getBoundingClientRect();openMenu(r.left,r.bottom+3);
  };
  box.oncontextmenu=e=>{
    if(e.target.closest('pre')&&String(getSelection()))return;
    e.preventDefault();openMenu(e.clientX,e.clientY,true);
  };
  window.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target)&&e.target!==$('kind'))closeMenu();});
  window.addEventListener('focusin',e=>{if(menu&&!menu.contains(e.target)&&e.target!==$('kind'))closeMenu();});
  window.addEventListener('resize',closeMenu);
  function openDialog(type){
    const d=document.createElement('dialog'),changes={},item=info.item;
    d.className='mb-pop-style';d.setAttribute('aria-label',type==='metric'?'曲线指标':'卡片配色与强度');
    if(type==='metric'){
      d.innerHTML='<label>曲线指标<select>'+select.innerHTML+'</select></label>';
      const input=d.querySelector('select');input.value=select.value;
      input.onchange=()=>changes.metric=input.value;
    }else{
      d.innerHTML='<label>卡片颜色 <input type="color"></label><label>着色强度 <input type="range"></label>';
      const [t,a]=d.querySelectorAll('input');t.value=info.item.tint||'#83aaff';a.value=info.item.alpha;
      t.oninput=()=>changes.tint=t.value;a.oninput=()=>changes.alpha=+a.value;
    }
    d.insertAdjacentHTML('beforeend','<div class="row"><span class="push"></span><button class="btn">取消</button><button class="btn primary">应用</button></div>');
    const [cancel,apply]=d.querySelectorAll('button');
    cancel.onclick=()=>d.close();
    apply.onclick=async()=>{
      apply.disabled=true;apply.ariaBusy='true';
      const delta=WatchViews.changedFields(item,changes);
      try{if(Object.keys(delta).length)await api.board('patch',delta);d.close();}
      catch(e){
        let error=d.querySelector('[role=alert]');
        if(!error){error=document.createElement('small');error.role='alert';d.prepend(error);}
        error.textContent=e.message;
      }
      finally{apply.disabled=false;apply.removeAttribute('aria-busy');}
    };
    d.onclose=()=>d.remove();document.body.append(d);d.showModal();
  }
  await api.board('refresh');
})().catch(e=>document.getElementById('watch-foot').textContent=e.message);
