'use strict';
window.StudioBoard=(()=>{
  const {kinds}=WatchViews,call=(op,data)=>api.board(op,data);
  const visible=()=>active&&!document.hidden&&!nativeHidden;
  let ui={items:[],sources:[],layout:'quad',detached:[]},active=false,nativeHidden=false,init,focus='',drawn='',scheduled=0,subscription;
  const hosts=new Map(),feeds=new Map(),pending=new Set();
  const grid=()=>$('board-grid'),meta=c=>ui.sources.find(s=>s.key===c.key)||{};
  const label=c=>c.title||meta(c).title||kinds[c.kind];
  const choices=a=>a.map(([k,n])=>'<option value="'+esc(k)+'">'+esc(n)+'</option>').join('');
  const btn=(id,title,glyph)=>'<button class="icon watch-'+id+'" title="'+title+'" aria-label="'+title+'">'+icon(glyph)+'</button>';
  const idOf=()=>crypto.randomUUID();
  const save=(items=ui.items,layout=ui.layout)=>call('commit',{items,layout});
  const patch=(c,d,layout)=>save(ui.items.map(x=>x.id===c.id?{...x,...d}:x),layout);
  const popup=c=>call('popup',{id:c.id,metrics:quantities});
  function queue(id){
    if(!visible()||!hosts.has(id))return;
    pending.add(id);
    if(!scheduled)scheduled=requestAnimationFrame(paint);
  }
  function paint(){
    scheduled=0;
    if(!visible()){pending.clear();return;}
    const t=performance.now();
    for(const id of pending){
      pending.delete(id);const a=hosts.get(id);
      if(a){
        const data=feeds.get(a.c.key);
        if(!Object.hasOwn(a,'painted')||a.painted!==data){
          WatchViews.render(a.body,data,a.c,quantities);
          a.painted=data;
        }
      }
      if(performance.now()-t>7)break;
    }
    if(pending.size)scheduled=requestAnimationFrame(paint);
  }
  function updateVisibility(){
    if(!init)return;
    const value=visible(),next=value?focus:null;
    if(next===subscription)return;
    const check=value&&subscription===null;
    subscription=next;
    const update=init.then(()=>call('visible',{value,focused:next,check}));
    if(check)window.StudioPerf?.track(update);
    update.catch(e=>toast(displayError(e)));
    if(value){draw();for(const id of hosts.keys())queue(id);}
    else{pending.clear();cancelAnimationFrame(scheduled);scheduled=0;}
  }
  async function removeViews(remaining){
    const before=ui.items;
    await save(remaining);
    toast('已移除视图',6000,{label:'撤销',run:()=>{
      const items=ui.items.slice();
      before.forEach((c,i)=>{if(!remaining.some(x=>x.id===c.id)&&!items.some(x=>x.id===c.id))items.splice(i,0,c);});
      return save(items);
    }});
  }
  function maximize(c){
    focus=focus===c.id?'':c.id;draw();updateVisibility();
  }
  function style(c){
    const colors=['#86a7ff','#6bd9bf','#b196f4','#fbad76','#ea8aaf','#65cee7','#adb9cc'];
    const changes={};
    function apply(values){
      const delta=WatchViews.changedFields(c,values);
      if(Object.keys(delta).length)return call('patch',{id:c.id,...delta});
    }
    modal('卡片配色','<div class="mb-settings"><div class="mb-swatches">'+colors.map(k=>'<button data-tone="'+k+'" style="background:'+k+'" aria-label="'+k+'"></button>').join('')+'</div>'+
      '<label>自定义颜色 <input type="color" id="mb-color" value="'+(c.tint||'#83aaff')+'"></label><label>着色强度 <input type="range" min="0" max="100" id="mb-alpha" value="'+c.alpha+'"></label></div>',
      [['取消'],['恢复默认',()=>apply({tint:'',alpha:30})],['应用',()=>apply(changes),true]]);
    $('mb-color').oninput=e=>changes.tint=e.target.value;
    $('mb-alpha').oninput=e=>changes.alpha=+e.target.value;
    for(const b of all('[data-tone]',$('dialog-body')))b.onclick=()=>changes.tint=$('mb-color').value=b.dataset.tone;
  }
  function kindChoices(c){
    const src=meta(c),glyphs={summary:'layout-list',curve:'chart-spline',log:'file-text',structure:'box',status:'activity'};
    return Object.entries(kinds).map(([kind,name])=>{
      const disabled=kind==='structure'?!src.hasXYZ&&'来源没有轨迹':!src.hasLog&&'来源没有日志';
      return [glyphs[kind],name,()=>kind!==c.kind&&patch(c,{kind}),{checked:kind===c.kind,disabled}];
    });
  }
  function menu(c,x,y){
    const opts=[{choices:kindChoices(c)},['settings-2','编辑来源和视图',()=>edit(c)],['palette','配色与强度',()=>style(c)],
      ['copy','复制视图',()=>save([...ui.items,{...c,id:idOf()}])],['refresh-cw','立即刷新',()=>call('refresh',{id:c.id})],
      null,[focus?'minimize-2':'maximize-2',focus?'还原':'放大',()=>maximize(c)],['external-link','弹出独立窗口',()=>popup(c)],
      ['eye-off','隐藏',()=>patch(c,{hidden:true})],['x','移除视图',()=>removeViews(ui.items.filter(x=>x.id!==c.id)),{danger:true}]];
    StudioWorkbench.menu(x,y,opts,{title:label(c),target:hosts.get(c.id).el});
  }
  function tile(c,signature){
    const el=document.createElement('article'),s=meta(c),location=s.sample?'内置示例':s.location;
    el.className='watch-card';el.dataset.id=c.id;el.dataset.kind=c.kind;
    const name=s.sample?'':s.name?.split(/[\\/]/).at(-1);
    const metric=['curve','summary'].includes(c.kind);
    el.innerHTML='<header class="watch-card-head" draggable="true"><strong>'+esc(label(c))+'</strong>'+
      '<span class="watch-source"><span>'+esc(location)+'</span>'+esc(name)+'</span><span class="push"></span>'+
      '<button type="button" class="v3-kind" aria-haspopup="menu" title="切换这个视图显示的内容">'+kinds[c.kind]+icon('chevron-down')+'</button>'+
      (metric?'<select class="v3-metric" aria-label="曲线指标">'+WatchViews.options(quantities,c.metric,feeds.get(c.key)?.available)+'</select>':'')+
      btn('pop','弹出独立窗口','external-link')+btn('max',focus?'还原':'放大',focus?'minimize-2':'maximize-2')+btn('more','视图设置','ellipsis')+'</header>'+
      '<div class="watch-card-body"></div><footer class="watch-card-foot"></footer><span class="watch-resize" title="拖动调整大小"></span>';
    const q=k=>el.querySelector('.watch-'+k),h=q('card-head');
    h.title=[label(c),location,s.name].filter(Boolean).join(' · ');
    h.querySelector('.v3-kind').onclick=e=>{
      const r=e.currentTarget.getBoundingClientRect();
      StudioWorkbench.menu(r.left,r.bottom+4,kindChoices(c),{target:el});
    };
    if(metric)h.querySelector('.v3-metric').onchange=wrap(e=>patch(c,{metric:e.target.value}));
    q('pop').onclick=wrap(()=>popup(c));q('max').onclick=()=>maximize(c);
    q('more').onclick=e=>menu(c,e.clientX,e.clientY);
    el.oncontextmenu=e=>{e.preventDefault();menu(c,e.clientX,e.clientY);};
    el.ondblclick=e=>{if(!e.target.closest('button,select,canvas,pre,.watch-resize'))maximize(c);};
    h.ondragstart=e=>{e.dataTransfer.setData('application/x-studio-card',c.id);e.dataTransfer.effectAllowed='move';};
    const after=e=>{const r=el.getBoundingClientRect();return e.clientX>r.left+r.width/2;};
    const clearDrop=()=>el.classList.remove('drag-over','drop-after');
    el.ondragover=e=>{
      if(!e.dataTransfer.types.includes('application/x-studio-card'))return;
      e.preventDefault();el.classList.add('drag-over');el.classList.toggle('drop-after',after(e));
    };
    el.ondragleave=e=>{if(!el.contains(e.relatedTarget))clearDrop();};
    el.ondrop=wrap(e=>{
      const from=e.dataTransfer.getData('application/x-studio-card');clearDrop();
      if(!from)return;
      e.preventDefault();e.stopPropagation();
      const a=ui.items.slice(),i=a.findIndex(v=>v.id===from),j=a.findIndex(v=>v.id===c.id);
      if(i<0||i===j)return;
      const at=j+Number(after(e))-Number(i<j);
      if(at===i)return;
      a.splice(at,0,...a.splice(i,1));return save(a);
    });
    const grip=q('resize');let drag;
    grip.onpointerdown=e=>{
      if(focus||e.button)return;
      e.preventDefault();grip.setPointerCapture(e.pointerId);
      const r=el.getBoundingClientRect(),col=(grid().clientWidth+12)/12,row=parseFloat(getComputedStyle(grid()).gridAutoRows)+12;
      drag={col,row,x:r.left,y:r.top,items:ui.items.map(v=>{
        const rect=hosts.get(v.id)?.el.getBoundingClientRect();
        return rect?{...v,w:Math.round((rect.width+12)/col),h:Math.round((rect.height+12)/row)}:{...v};
      })};
      grid().className='board-grid layout-custom';
      for(const v of drag.items)size(v);
    };
    grip.onpointermove=e=>{
      if(!drag)return;
      const p=drag.items.find(x=>x.id===c.id);
      p.w=Math.max(3,Math.min(12,Math.round((e.clientX-drag.x+12)/drag.col)));
      p.h=Math.max(4,Math.min(24,Math.round((e.clientY-drag.y+12)/drag.row)));size(p);
    };
    grip.onlostpointercapture=wrap(()=>{if(!drag)return;const a=drag.items;drag=null;return save(a,'custom');});
    const body=q('card-body');hosts.set(c.id,{el,body,c,signature});grid().append(el);size(c);WatchViews.tint(el,c);queue(c.id);
  }
  function size(c){
    const el=hosts.get(c.id)?.el;if(!el)return;
    el.style.gridColumn='span '+c.w;el.style.gridRow='span '+c.h;
  }
  function clearFocus(){
    if(focus){focus='';updateVisibility();}
  }
  async function restoreAll(){
    clearFocus();
    const detached=ui.detached.slice();
    if(ui.items.some(c=>c.hidden))await save(ui.items.map(c=>({...c,hidden:false})));
    for(const id of detached)await call('dock',{id});
  }
  function tray(cards){
    const host=$('v3-tray'),toggle=$('board-hide-all'),shown=cards.length>0;
    const off=ui.items.filter(c=>c.hidden||ui.detached.includes(c.id));
    $('board-manage').lastChild.textContent='管理'+(off.length?' ('+off.length+')':'');
    toggle.disabled=!ui.items.length;
    toggle.title=shown?'隐藏所有视图，可从底部恢复':'恢复所有视图';
    toggle.innerHTML=icon(shown?'eye-off':'eye')+'<span class="t">'+(shown?'全部隐藏':'全部显示')+'</span>';
    toggle.onclick=wrap(shown?()=>save(ui.items.map(c=>ui.detached.includes(c.id)?c:{...c,hidden:true})):restoreAll);
    show($('v3-back'),!shown&&!!off.length);
    $('board-add-first').classList.toggle('primary',!off.length);
    host.replaceChildren();
    if(!off.length)return;
    host.append('已收起');
    for(const c of off){
      const out=ui.detached.includes(c.id),b=document.createElement('button');
      b.title=(out?'停靠回监控台':'恢复显示')+' · '+meta(c).location;
      b.innerHTML=icon(out?'external-link':'eye');
      b.append(label(c)+' · '+kinds[c.kind]+(out?'（独立窗口）':''));
      b.onclick=wrap(()=>{
        clearFocus();
        return out?call('dock',{id:c.id}):patch(c,{hidden:false});
      });
      host.append(b);
    }
    const all=document.createElement('button');all.className='all';all.textContent='全部恢复';
    all.onclick=wrap(restoreAll);host.append(all);
  }
  function draw(){
    if(!visible())return;
    const cards=ui.items.filter(c=>!c.hidden&&!ui.detached.includes(c.id));
    if(!cards.some(c=>c.id===focus))focus='';
    const key=JSON.stringify([ui.items,ui.layout,focus,ui.sources,ui.detached]);
    if(key===drawn)return;drawn=key;
    tray(cards);
    $('board-layout').value=ui.layout;$('board-layout').disabled=!!focus;
    for(const b of $('board-layouts').children){
      b.setAttribute('aria-pressed',String(b.dataset.v===ui.layout));b.disabled=!!focus;
    }
    const rows=focus?cards.filter(c=>c.id===focus):cards;
    const signatures=new Map(rows.map(c=>[c.id,JSON.stringify([c,meta(c),focus===c.id])]));
    for(const [id,a] of hosts){
      if(signatures.get(id)===a.signature)continue;
      WatchViews.release(a.body);a.el.remove();pending.delete(id);hosts.delete(id);
    }
    const root=grid();
    root.className='board-grid layout-'+(focus?'focus':ui.layout);
    show($('board-empty'),!rows.length);show(root,!!rows.length);
    $('board-empty').querySelector('h2').textContent=ui.items.length?'当前视图已隐藏或弹出':'添加第一个视图';
    $('board-empty').querySelector('p').textContent=ui.items.length?'':'可以选择本机文件、任务记录或已保存的服务器。';
    rows.forEach((c,i)=>{
      if(!hosts.has(c.id))tile(c,signatures.get(c.id));
      const {el}=hosts.get(c.id);
      if(root.children[i]!==el)root.insertBefore(el,root.children[i]);
    });
    icons();
  }
  function apply(next){
    const prior=focus;ui=next;
    for(const k of feeds.keys())if(!ui.sources.some(s=>s.key===k))feeds.delete(k);
    draw();if(prior!==focus)updateVisibility();
  }
  function manage(){
    const rows=ui.items.map(c=>'<div class="mb-manager"><b>'+esc(label(c))+'</b><small>'+esc(meta(c).location)+' · '+kinds[c.kind]+'</small>'+
      (ui.detached.includes(c.id)?'<button class="link" data-dock="'+c.id+'">停靠</button>':'<label><input type="checkbox" data-show="'+c.id+'" '+(c.hidden?'':'checked')+'> 显示</label>')+
      '<button class="link" data-remove="'+c.id+'">移除</button></div>').join('');
    modal('管理视图','<div id="mb-manager">'+(rows||'还没有视图')+'</div>',[['取消'],['全部显示',restoreAll],['应用',()=>{
      const a=ui.items.filter(c=>$('mb-manager').querySelector('[data-remove="'+c.id+'"]')).map(c=>{
        const b=document.querySelector('[data-show="'+c.id+'"]');return b?{...c,hidden:!b.checked}:c;
      });return a.length===ui.items.length?save(a):removeViews(a);
    },true]]);
    for(const b of all('[data-remove]',$('mb-manager')))b.onclick=()=>b.closest('.mb-manager').remove();
    for(const b of all('[data-dock]'))b.onclick=wrap(async()=>{await call('dock',{id:b.dataset.dock});$('dialog').close();});
  }
  const tabs=mode=>'<nav class="mb-tabs" aria-label="视图来源">'+['已识别计算','检测计算','任务记录','文件或目录'].map((s,i)=>'<button type="button" data-source-tab="'+i+'" aria-pressed="'+(i===mode)+'">'+s+'</button>').join('')+'</nav>';
  function wireTabs(change){
    for(const b of all('[data-source-tab]',$('dialog-body')))b.onclick=wrap(()=>change(+b.dataset.sourceTab));
  }
  async function pick(mode){
    let catalog=await call('detected'),history=[],picked=new Set(),busy=false;
    mode??=catalog.rows.length?0:1;
    const field=(label,body)=>'<label class="field"><span>'+label+'</span>'+body+'</label>';
    const selector=(id,a)=>'<select id="mb-'+id+'">'+choices(a)+'</select>';
    const stateNames={running:'运行中',pending:'排队中',missing:'本次未检出',failed:'异常退出',stopped:'已停止',completed:'已完成',unknown:'待确认',candidate:'候选日志',unlinked:'未关联日志'};
    let entries=[],shownRows=[];
    modal('添加视图','<div class="mb-settings mb-picker" id="mb-picker">'+tabs(mode)+
      '<div id="mb-target" class="mb-target">'+field('计算位置',selector('where',[['','本机'],...catalog.profiles.map(p=>[p.id,p.name||p.host])]))+
      '<input class="hide" id="mb-auth" type="password" autocomplete="new-password" aria-label="连接密码或私钥口令">'+
      '<button class="btn" id="mb-scan">开始检测</button></div>'+
      '<p class="note" id="mb-note" role="status"></p><div id="mb-results"></div>'+
      '<div class="mb-fields">'+field('显示内容',selector('kind',Object.entries(kinds)))+
      field('刷新间隔',selector('delay',[1,2,3,5,10,15,30,60].map(s=>[s,s+' 秒'])))+'</div>'+
      '<div id="mb-series">'+field('曲线指标','<select id="mb-metric">'+WatchViews.options(quantities)+'</select>')+'</div></div>',
      [['取消'],['添加',async()=>{
        if(!live()||busy||!picked.size)return false;
        const k=kind.value,metric=$('mb-metric').value,seconds=+$('mb-delay').value;
        const next=entries.filter(r=>picked.has(r.key));
        if(next.length!==picked.size||next.some(r=>!usable(r)))throw Error('请选择可用的任务和显示内容。');
        focus='';await save([...ui.items,...next.map(r=>({id:idOf(),key:r.key,kind:k,metric,seconds,w:6,h:6}))]);
        updateVisibility();
      },true]]);
    const editor=$('mb-picker'),live=()=>editor.isConnected&&$('dialog').open;
    const at=$('mb-where'),kind=$('mb-kind'),auth=$('mb-auth'),box=$('mb-results'),scan=$('mb-scan'),note=$('mb-note');
    const action=$('dialog-actions').lastElementChild;
    $('mb-delay').value='5';
    const profile=id=>catalog.profiles.find(p=>p.id===id);
    const online=r=>!r.remoteId||profile(r.remoteId)?.connected;
    const usable=r=>r.key&&online(r)&&(kind.value==='structure'?r.hasXYZ:r.hasLog);
    function count(){
      action.disabled=busy||!picked.size;
      action.textContent=picked.size?'添加 '+picked.size+' 个视图':'添加';
    }
    function target(){
      const p=profile(at.value);
      show($('mb-target'),mode===1||mode===2||!!scan.dataset.reconnect);
      show(auth,!!p&&!p.connected&&p.auth!=='auto');
      auth.placeholder=p?.auth==='password'?'连接密码':'私钥口令（可选）';
      scan.textContent=scan.dataset.reconnect?'重新连接':mode===2?'连接并读取':p&&!p.connected?'连接并检测':'开始检测';
      show(scan,mode===1||!!p&&!p.connected);
    }
    function render(){
      target();
      show($('mb-series'),['curve','summary'].includes(kind.value));
      const rows=mode===2?history:catalog.rows;
      entries=[...new Map(rows.filter(r=>r.key).map(r=>[r.key,r])).values()];
      shownRows=mode===0?rows:rows.filter(r=>r.remoteId===at.value);
      for(const k of picked)if(!entries.some(r=>r.key===k&&usable(r)))picked.delete(k);
      const groups=new Map();
      for(const [i,r] of shownRows.entries()){
        if(!groups.has(r.remoteId))groups.set(r.remoteId,[]);
        groups.get(r.remoteId).push([i,r]);
      }
      box.innerHTML=[...groups].map(([id,rows])=>{
        const remote=profile(id);
        const timestamp=rows[0][1].at;
        const time=timestamp?' · '+new Date(timestamp).toLocaleTimeString('zh-CN',{hour12:false})+' 检测':'';
        const heading='<div class="mb-group"><b>'+esc(id?remote?.name||remote?.host:'本机')+'</b><small>'+rows.length+' 项'+time+'</small>'+
          (id&&!remote?.connected?'<button class="link" data-reconnect="'+esc(id)+'">重新连接</button>':'')+'</div>';
        return heading+rows.map(([i,r])=>{
          const label=r.aux?'辅助计算 · ':'';
          const file=r.name||r.dir||'';
          const line=[r.where,r.step!=null?'第 '+r.step+' 步':'',file.split(/[\\/]/).slice(-2).join('/')].filter(Boolean).join(' · ');
          const st=!r.key?'未关联日志':!online(r)?'未连接':!usable(r)?'缺少'+(kind.value==='structure'?'轨迹':'日志'):stateNames[r.status]||'';
          return '<label class="mb-result"><input type="checkbox" data-pick="'+i+'" '+(usable(r)?'':'disabled ')+(picked.has(r.key)?'checked':'')+'><span><b>'+esc(label+r.title)+'</b><small title="'+esc(file)+'">'+esc(line)+'</small></span><span class="mb-state" data-live="'+(r.status==='running'&&online(r))+'">'+esc(st)+'</span></label>';
        }).join('');
      }).join('')||'<div class="mb-noresult">'+(mode===0?'还没有识别记录。点击「检测计算」选择本机或服务器。':mode===2?'这里暂无任务记录。':'暂无识别记录')+'</div>';
      count();
    }
    box.onchange=e=>{
      const row=shownRows[e.target.dataset.pick];if(!row||!usable(row))return;
      if(e.target.checked)picked.add(row.key);else picked.delete(row.key);count();
    };
    box.onclick=e=>{
      const b=e.target.closest('[data-reconnect]');if(!b||busy)return;
      at.value=b.dataset.reconnect;auth.value='';target();show($('mb-target'),true);
      scan.textContent='重新连接';scan.dataset.reconnect='yes';show(scan,true);
      note.textContent='连接后可选择已有结果，无需重新检测。';
    };
    async function switchMode(next){
      if(busy)return;
      if(next===3)return edit(null,null,true);
      if(next===2){
        const v=await call('choices');if(!live())return;
        history=v.records;catalog.profiles=v.profiles;
      }
      if(mode===2||next===2)picked.clear();mode=next;auth.value='';delete scan.dataset.reconnect;
      for(const b of all('[data-source-tab]',editor))b.setAttribute('aria-pressed',String(+b.dataset.sourceTab===mode));
      note.textContent=['本次打开软件后识别的计算，可跨机器多选。','仅检测所选位置，主窗口保持不变。','选择由 Studio 提交的任务。'][mode];
      render();
    }
    wireTabs(switchMode);
    at.onchange=()=>{auth.value='';delete scan.dataset.reconnect;if(mode===2)picked.clear();
      note.textContent=mode===1?'仅检测所选位置，主窗口保持不变。':'选择由 Studio 提交的任务。';render();};
    kind.onchange=render;
    scan.onclick=async()=>{
      if(busy)return;
      const id=at.value,reconnect=!!scan.dataset.reconnect,p=profile(id);
      busy=scan.disabled=at.disabled=kind.disabled=true;count();
      box.inert=true;note.textContent=id&&!p?.connected?'正在连接服务器…':'正在检测…';
      try{
        const password=auth.value;auth.value='';
        if(id&&!p?.connected)await call('connect',{id,password});
        if(!live())return;
        if(mode===2){
          const v=await call('choices');if(!live())return;
          history=v.records;catalog.profiles=v.profiles;note.textContent='已读取任务记录。';
        }else{
          let result;
          if(!reconnect){note.textContent='正在检测…';result=await call('detect',{id});}
          if(!live())return;
          catalog=await call('detected');if(!live())return;
          note.textContent=reconnect?'已重新连接。':('本次检出 '+result.count+' 项。'+result.warnings.join(' '));
        }
        delete scan.dataset.reconnect;render();
      }catch(e){if(live())note.textContent=displayError(e);}
      finally{box.inert=false;busy=scan.disabled=at.disabled=kind.disabled=false;if(live())count();}
    };
    await switchMode(mode);
  }

  async function edit(c,custom,filesOnly=false){
    const list=await call('choices'),sources=new Map(list.sources.map(s=>[s.key,s]));
    if(custom)sources.set(custom.key,custom);
    const initial=custom||meta(c||{}),profiles=list.profiles;
    let ticket=0;
    const field=(label,html)=>'<label class="field"><span>'+label+'</span>'+html+'</label>';
    const picker=(id,data)=>'<select id="mb-'+id+'">'+choices(data)+'</select>';
    const local=[['','本机'],['sample','内置示例']];
    modal(c?'编辑视图':'添加视图','<div class="mb-settings" id="mb-editor">'+(filesOnly?tabs(3):'')+
      field('计算位置',picker('where',local.concat(profiles.map(p=>[p.id,p.name||p.host]))))+
      '<div id="mb-actions" class="row"></div><div id="mb-remote"></div>'+
      field('任务或文件',picker('source',[]))+
      '<div class="mb-fields">'+field('显示内容',picker('kind',Object.entries(kinds)))+
      field('刷新间隔',picker('delay',[1,2,3,5,10,15,30,60].map(s=>[s,s+' 秒'])))+'</div>'+
      '<div id="mb-series">'+field('曲线指标','<select id="mb-metric">'+WatchViews.options(quantities,c?.metric,feeds.get(initial.key)?.available)+'</select>')+'</div>'+
      field('标题','<input id="mb-name" maxlength="64" placeholder="默认使用文件名">')+
      '<p class="note">只读监控。添加服务器请先在顶部计算位置保存 SSH 配置。</p></div>',
      [['取消'],[c?'保存':'添加',async()=>{
        const src=sources.get($('mb-source').value),kind=$('mb-kind').value;
        if(!src)throw Error('请先选择任务或文件。');
        if(kind==='structure'?!src.hasXYZ:!src.hasLog)throw Error('该来源没有所需数据。');
        const v={id:idOf(),w:6,h:6,...c,key:src.key,kind,title:$('mb-name').value.trim(),metric:$('mb-metric').value,seconds:+$('mb-delay').value};
        await save(c?ui.items.map(x=>x.id===c.id?v:x):[...ui.items,v]);
      },true]]);
    if(filesOnly)wireTabs(n=>n===3?undefined:pick(n));
    const loc=$('mb-where'),sel=$('mb-source'),kind=$('mb-kind'),actions=$('mb-actions'),remote=$('mb-remote'),editor=$('mb-editor');
    const live=n=>editor.isConnected&&$('dialog').open&&ticket===n;
    loc.value=initial.sample?'sample':initial.remoteId||'';
    kind.value=c?.kind||'summary';$('mb-delay').value=c?.seconds||5;$('mb-name').value=c?.title||'';
    function fields(){
      const src=sources.get(sel.value);
      for(const op of kind.options)op.disabled=!!src&&!(op.value==='structure'?src.hasXYZ:src.hasLog);
      if(kind.selectedOptions[0]?.disabled)kind.value=src?.hasLog?'summary':'structure';
      show($('mb-series'),['curve','summary'].includes(kind.value));sel.title=src?.name||'';
    }
    function fill(key){
      const rows=[...sources.values()].filter(s=>(s.sample?'sample':s.remoteId||'')===loc.value);
      sel.innerHTML=choices(rows.map(s=>[s.key,s.title+' · '+s.name]))||'<option value="">请选择文件或识别目录</option>';
      if(rows.some(s=>s.key===key))sel.value=key;
      fields();
    }
    function accept(v,n){
      if(!live(n)||!v)return;
      const rows=Array.isArray(v)?v:[v];if(!rows.length)throw Error('没有识别到计算文件，可以单独选择日志或轨迹。');
      for(const s of rows)sources.set(s.key,s);fill(rows[0].key);
    }
    function button(name,fn,target=actions){
      const b=document.createElement('button');b.className='btn';b.textContent=name;target.append(b);
      b.onclick=wrap(async()=>{b.disabled=true;$('dialog-error')?.remove();try{await fn();}finally{b.disabled=false;}});
    }
    async function visit(path){
      const n=++ticket,id=loc.value;remote.textContent='正在读取远程目录…';
      const a=await call('list',{id,path});if(!live(n))return;
      remote.innerHTML='<div class="row"><input id="mb-path" aria-label="远程目录"></div><div class="mb-list"></div>';
      const bar=remote.firstChild,input=$('mb-path'),box=remote.lastChild;input.value=a.path;
      input.onkeydown=wrap(e=>{if(e.key==='Enter'){e.preventDefault();return visit(input.value);}});
      button('上级',()=>visit(a.parent),bar);button('打开',()=>visit(input.value),bar);
      button('识别此目录',async()=>accept(await call('scan',{id,path:a.path}),n),bar);
      const rows=a.entries.filter(x=>x.dir||/\.(out|output|log|err|stdout|ener|txt|(?:ext)?xyz)(\.\d+)?$/i.test(x.name));
      let i=0;function next(){
        const end=Math.min(i+100,rows.length);
        for(;i<end;i++){
          const x=rows[i];button((x.dir?'▸  ':'')+x.name,async()=>x.dir?visit(x.path):accept(await call('select',{id,path:x.path}),n),box);
        }
        if(i<rows.length)button('显示更多',()=>{box.lastChild.remove();next();},box);
      }next();if(!rows.length)box.textContent='此目录没有日志或 XYZ 文件';
    }
    function locationChanged(key){
      const n=++ticket;actions.replaceChildren();remote.replaceChildren();fill(key);
      if(!loc.value){
        button('选择日志',async()=>accept(await call('file',{kind:'log'}),n));
        button('选择轨迹',async()=>accept(await call('file',{kind:'structure'}),n));
        button('识别目录',async()=>accept(await call('folder'),n));return;
      }
      const p=profiles.find(p=>p.id===loc.value);if(!p)return;
      if(p.auth!=='auto')actions.innerHTML='<input id="mb-secret" type="password" autocomplete="new-password" placeholder="'+(p.auth==='password'?'本次连接密码':'私钥口令（可选）')+'">';
      button(p.connected?'浏览服务器':'连接并浏览',async()=>{
        const password=$('mb-secret')?.value;if($('mb-secret'))$('mb-secret').value='';
        await call('connect',{id:p.id,password});
        if(!live(n))return;
        p.connected=true;const records=await call('choices');if(!live(n))return;
        for(const s of records.sources)sources.set(s.key,s);fill(sel.value);
        await visit();
      });
    }
    loc.onchange=()=>locationChanged();sel.onchange=fields;kind.onchange=fields;locationChanged(initial.key);
  }
  async function current(rec=source){
    if(!rec?.file&&!trajectory?.file&&!rec?.example)return toast('请先打开计算日志或轨迹。');
    let src;
    if(rec?.example||!rec?.file&&trajectory?.example)src=(await call('choices')).sources.find(s=>s.sample);
    else {
      const data={file:rec?.file,remoteId:rec?.remoteId,title:rec?.project||trajectory?.name,runType:rec?.runType||snap.runType,startStep:rec?.startStep,totalSteps:rec?.totalSteps};
      if(rec===source&&trajectory?.file&&(!rec?.file||trajectory.managed))data.xyz=trajectory.file;
      try{src=await call('current',data);}catch(e){if(!data.file||!data.xyz)throw e;delete data.xyz;src=await call('current',data);}
    }
    go('board');await init;await edit(null,src);
  }
  function mount(){
    $('board-add').onclick=$('board-add-first').onclick=wrap(()=>pick());
    $('board-detect').onclick=wrap(()=>pick(1));
    $('board-manage').onclick=wrap(manage);
    $('board-layout').onchange=wrap(e=>save(ui.items,e.target.value));
    for(const b of $('board-layouts').children)b.onclick=wrap(()=>save(ui.items,b.dataset.v));
    $('v3-back').onclick=wrap(restoreAll);
    document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'&&!document.querySelector('.wb-menu')&&!$('dialog').open)clearFocus();});
    document.addEventListener('visibilitychange',updateVisibility);
    api.onBoard(d=>{
      if(d.type==='layout')apply(d.value);
      if(d.type==='dock'){clearFocus();go('board');}
      if(d.type==='feed'){feeds.set(d.key,d.value);for(const [id,h] of hosts)if(h.c.key===d.key)queue(id);}
    });
    return call('init').then(apply);
  }
  function page(on){
    if(!api.board||active===on)return;
    active=on;if(on&&!init)init=mount();
    updateVisibility();
  }
  function hidden(v){nativeHidden=v;if(active)updateVisibility();}
  async function addSource(src){go('board');await init;await edit(null,src);}
  function wake(){
    if(visible())window.StudioPerf.track(call('visible',{value:true,focused:focus,check:true}));
  }
  return {page,current,hidden,addSource,wake,get painting(){return pending.size>0;}};
})();
