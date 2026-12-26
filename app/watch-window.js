'use strict';
(async()=>{
  const api=window.watchBoard,$=k=>document.getElementById('watch-'+k);
  const body=$('body'),box=body.closest('.watch-card'),select=$('metric');
  let info,value;
  function theme(){
    const T=StudioThemeData;
    let s;try{s=JSON.parse(localStorage.getItem('cp2k.appearance.v1'));}catch{}
    const c=T.resolve(T.normalize(s)).colors;
    for(const [k,v] of Object.entries(c))document.documentElement.style.setProperty('--'+k,v);
  }
  theme();window.addEventListener('storage',theme);
  function paint(){
    if(!info||document.hidden)return;
    const {item,source,metrics}=info;
    $('title').textContent=item.title||source.title;
    $('source').textContent=(source.sample?'内置示例':source.location)+'  ·  '+source.name;
    box.dataset.kind=item.kind;WatchViews.tint(box,item);
    select.hidden=!['curve','summary'].includes(item.kind);
    if(!select.hidden&&!select.options.length)select.innerHTML=WatchViews.options(metrics,item.metric,value?.available);
    select.value=item.metric||'auto';
    $('pin').textContent=info.pinned?'取消置顶':'置顶';
    WatchViews.render(body,value,item,metrics);
  }
  const onError=e=>$('foot').textContent=e.message;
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
  box.oncontextmenu=e=>{
    if(e.target.closest('pre'))return;
    e.preventDefault();let d=document.querySelector('dialog');
    if(!d){d=document.createElement('dialog');d.className='mb-pop-style';document.body.append(d);}
    d.innerHTML='<label>卡片颜色 <input type="color" value="'+(info.item.tint||'#83aaff')+'"></label><label>着色强度 <input type="range" value="'+info.item.alpha+'"></label><button class="btn">应用</button>';
    const changes={},[t,a]=d.querySelectorAll('input');
    t.oninput=()=>changes.tint=t.value;a.oninput=()=>changes.alpha=+a.value;
    d.querySelector('button').onclick=()=>{api.board('patch',changes).catch(onError);d.close();};
    d.showModal();
  };
  await api.board('refresh');
})().catch(e=>document.getElementById('watch-foot').textContent=e.message);
