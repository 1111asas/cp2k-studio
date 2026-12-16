'use strict';
// The renderer reserves the pane in the normal layout. The native xterm view
// follows this rectangle and can move to a separate window without a replay.
const TerminalDock=(()=>{
  const tabs=new Map(),labels={ssh:'SSH',powershell:'PowerShell',cmd:'CMD',wsl:'WSL'};
  let dock,slot,active,visible=false,opening=false,preferred='powershell',focus=false,frame,previous='',dragging=false;
  const side=()=>page==='overview'||page==='output';
  const directory=()=>source?.detected?.dir||project.dir||source?.dir||activeStructure?.file?.dir||draft?.dir||project.files[0]?.dir||'';
  function place(){
    frame=0;
    if(!active)return;
    const box=slot.getBoundingClientRect(),main=$('main').getBoundingClientRect();
    const y=Math.max(box.top,side()?main.top:0),bottom=Math.min(box.bottom,side()?main.bottom:innerHeight);
    const shown=visible&&!dragging&&!document.querySelector('dialog[open],.wb-max')&&box.width>85&&bottom-y>55;
    const options=shown?{x:box.left,y,width:box.width,height:bottom-y,focus}:null;
    const key=JSON.stringify([active,options]);
    if(key===previous&&!focus)return;
    previous=key;
    if(shown)focus=false;
    api.terminalDock('place',active,options).catch(e=>toast(displayError(e)));
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(place);}
  function layout(){
    const host=side()?$(page==='output'?'big-log':'log-home'):$('layout');
    for(const el of [$('layout'),$('big-log'),$('log-home')])el.classList.toggle('has-terminal',visible&&el===host);
    if(visible&&dock.parentElement!==host)host.append(dock);
    show(dock,visible);
    $('terminal-btn').classList.toggle('active',visible);
    $('terminal-btn').setAttribute('aria-expanded',String(visible));
    $('terminal-split').setAttribute('aria-orientation',side()?'vertical':'horizontal');
    if(visible&&side())dock.scrollIntoView({block:'nearest'});
    schedule();
  }
  function select(id){
    active=id;visible=!!id;focus=visible;previous='';
    $('terminal-tabs').innerHTML=[...tabs].map(([key,shell])=>
      '<button role="tab" data-session="'+key+'" aria-selected="'+(key===id)+'" title="'+labels[shell]+' · 拖出为独立窗口">'+labels[shell]+'</button>').join('');
    layout();
    $('terminal-tabs').querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  async function create(shell,dir=directory()){
    if(opening)return;
    if(shell==='ssh'&&!StudioRemote.active())shell='powershell';
    if(shell==='ssh'&&!String(dir).startsWith('/'))dir=StudioRemote.root();
    opening=true;
    try{
      const id=await api.terminal(shell,dir);
      preferred=shell;
      tabs.set(id,shell);select(id);
    }finally{opening=false;}
  }
  function toggle(){
    if(!active)return create(preferred);
    visible=!visible;focus=visible;layout();
    if(!visible)$('terminal-btn').focus();
  }
  async function remove(action,point){
    const id=active;
    if(!id||!await api.terminalDock(action,id,point))return;
    tabs.delete(id);
    if(active===id)select([...tabs.keys()].at(-1));
  }
  function drag(e){
    if(e.button!==0||e.target.closest('button:not([data-session])'))return;
    const bar=e.currentTarget,tab=e.target.closest('[data-session]');
    if(tab&&+tab.dataset.session!==active)select(+tab.dataset.session);
    const startX=e.clientX,startY=e.clientY;
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove=move=>{
      const distance=Math.hypot(move.clientX-startX,move.clientY-startY);
      dragging=distance>=44;
      dock.classList.toggle('pulling',dragging);schedule();
    };
    const end=wrap(async up=>{
      bar.onpointermove=bar.onpointerup=bar.onpointercancel=bar.onlostpointercapture=null;
      const pop=dragging&&up.type==='pointerup';
      dragging=false;dock.classList.remove('pulling');
      if(pop)await remove('pop',{x:up.screenX,y:up.screenY});
      else focus=true;
      schedule();
    });
    bar.onpointerup=bar.onpointercancel=bar.onlostpointercapture=end;
  }
  function split(e){
    if(e.button!==0)return;
    const handle=e.currentTarget,rect=dock.parentElement.getBoundingClientRect(),vertical=side();
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove=move=>{
      const n=vertical?100*(rect.right-move.clientX)/rect.width:rect.bottom-move.clientY;
      dock.style.setProperty(vertical?'--term-width':'--term-height',vertical?
        Math.max(32,Math.min(66,n))+'%':Math.round(Math.max(145,Math.min(rect.height*.65,n)))+'px');
    };
    handle.onlostpointercapture=()=>{handle.onpointermove=null;};
  }
  function mount(){
    if(api.browserPreview||isPanel)return;
    dock=document.createElement('section');dock.id='terminal-dock';dock.className='hide';dock.setAttribute('aria-label','终端');
    dock.innerHTML='<div id="terminal-split" role="separator" aria-label="调整终端大小" title="拖动调整大小，双击恢复"></div>'+
      '<div id="terminal-head" title="拖出终端到独立窗口">'+icon('grip-vertical')+'<div id="terminal-tabs" role="tablist"></div><span class="push"></span>'+
      [['new','plus','新建 PowerShell、CMD 或 WSL 终端'],['pop','panels-top-left','在独立窗口打开'],['hide','minus','隐藏终端并保留会话'],['close','x','关闭当前终端']].map(([id,glyph,label])=>
        '<button id="terminal-'+id+'" class="icon" title="'+label+'" aria-label="'+label+'">'+icon(glyph)+'</button>').join('')+
      '</div><div id="terminal-slot"><span>松开后在独立窗口中打开</span></div>';
    $('layout').append(dock);slot=$('terminal-slot');
    $('terminal-btn').title='显示或隐藏终端 · Ctrl + `　右键选择终端类型';
    $('terminal-btn').setAttribute('aria-controls',dock.id);
    $('terminal-btn').oncontextmenu=e=>{e.preventDefault();terminalPicker();};
    on('terminal-btn',toggle);on('terminal-new',terminalPicker);on('terminal-hide',toggle);
    on('terminal-pop',()=>remove('pop'));on('terminal-close',()=>remove('close'));
    $('terminal-head').onpointerdown=drag;
    $('terminal-tabs').onclick=e=>{const tab=e.target.closest('[data-session]');if(tab)select(+tab.dataset.session);};
    $('terminal-split').onpointerdown=split;
    $('terminal-split').ondblclick=()=>dock.style.removeProperty(side()?'--term-width':'--term-height');
    const size=new ResizeObserver(schedule);
    for(const el of [slot,$('layout'),$('main')])size.observe(el);
    $('main').addEventListener('scroll',schedule,{passive:true});
    const route=new MutationObserver(()=>{if(visible)layout();});
    for(const el of all('.page'))route.observe(el,{attributes:true,attributeFilter:['class']});
    new MutationObserver(schedule).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
    document.addEventListener('wb-refresh',schedule);
    api.listen(e=>{
      if(e.type==='terminal-return'){tabs.set(e.id,e.shell);select(e.id);}
      if(e.type==='terminal-toggle'&&e.id===active)toggle();
      if(e.type==='terminal-picker'&&e.id===active)terminalPicker();
    });
    icons();
  }
  return {mount,create,toggle,directory};
})();
