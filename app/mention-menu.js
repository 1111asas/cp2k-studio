'use strict';
function mountMentionMenu(){
  const input=$('question'),menu=document.createElement('div');
  menu.id='mention-menu';menu.hidden=true;
  menu.setAttribute('role','listbox');menu.setAttribute('aria-label','工作台指令');
  input.parentElement.append(menu);
  input.setAttribute('aria-controls',menu.id);
  input.setAttribute('aria-autocomplete','list');
  let selected=0,composing=false;
  function close(){
    menu.hidden=true;
    input.removeAttribute('aria-activedescendant');
  }
  function highlight(i){
    menu.children[selected]?.setAttribute('aria-selected','false');
    selected=(i+menu.children.length)%menu.children.length;
    const item=menu.children[selected];
    item.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',item.id);
    item.scrollIntoView({block:'nearest'});
  }
  function update(){
    close();
    if(composing||document.activeElement!==input)return;
    const value=input.value.normalize('NFKC').trimStart().replace(/[“”]/g,'"');
    if(!/^@[^@\r\n]*$/.test(value)||input.selectionStart!==input.value.length)return;
    const items=[];
    function add(command,caption,description){
      const option=document.createElement('div');
      option.id='mention-option-'+items.length;
      option.setAttribute('role','option');
      option.dataset.command=command;
      const label=document.createElement('strong'),desc=document.createElement('span');
      label.textContent=caption;desc.textContent=description;option.title=caption+' · '+description;
      option.append(label,desc);items.push(option);
    }
    const match=/^@(\S+)\s+(.*)$/.exec(value);
    if(!match){
      if(studioIntent(value))return;
      const prefix=value.slice(1).toLowerCase();
      for(const cmd of studioCommands){
        const key=cmd.keys.find(k=>k.toLowerCase().startsWith(prefix));
        if(!key)continue;
        const suffix=cmd.example?' ':'';
        add('@'+key+suffix,'@'+key,cmd.example||cmd.description);
      }
    }else{
      const [,cmd,raw]=match,parts=commandGrammar.tokens(raw.trim());
      if(raw.trim()&&!parts.length)return;
      const prefix=(!raw.endsWith(' ')&&parts.length?parts.pop():'').toLowerCase();
      const stem='@'+cmd+' '+parts.map(p=>commandGrammar.quoteName(p)+' ').join('');
      const complete=!!studioIntent(value);
      let exact=false;
      const suggest=(key,description,more=false,name=key)=>{
        if(!key.toLowerCase().startsWith(prefix)&&!name.toLowerCase().startsWith(prefix))return;
        if(complete&&[key,name].some(s=>prefix===s.toLowerCase()))exact=true;
        add(stem+commandGrammar.quoteName(key)+(more?' ':''),name,description);
      };
      if(['最高','最低'].includes(cmd)&&!parts.length){
        for(const m of StudioTimeline.availableMetrics())suggest(m.label,m.unit||m.key);
      }else if(['绘图','科研绘图'].includes(cmd)){
        for(const m of StudioGraphs.availableCurves())if(!parts.includes(m.key)&&!parts.includes(m.label))suggest(m.key,m.unit||m.key,false,m.label);
      }else if(/^(?:平面)?(?:RDF对比|RDF|对比RDF|最近距离)$/i.test(cmd)||['突出','突出显示','淡化','样式','选组'].includes(cmd)){
        const pair=/RDF|最近距离/i.test(cmd);
        if(pair&&parts.length>1||!pair&&!cmd.startsWith('突出')&&parts.length)return;
        for(const name of StudioScience.availableGroups()){
          if(!pair&&parts.includes(name))continue;
          suggest(name,pair?(parts.length?'邻居组':'中心组'):'当前结构',pair&&!parts.length||cmd==='样式');
        }
      }
      // For a valid line Enter must submit that exact line, never a different suggestion.
      if(exact||complete&&parts.length&&!prefix)return;
    }
    if(!items.length)return;
    menu.replaceChildren(...items);menu.hidden=false;
    highlight(0);
  }
  function fill(item){
    input.value=item.dataset.command;
    input.focus();input.setSelectionRange(input.value.length,input.value.length);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    if(!input.value.endsWith(' '))close();
  }
  menu.addEventListener('mousedown',e=>e.preventDefault());
  menu.addEventListener('click',e=>{
    const item=e.target.closest('[data-command]');
    if(item)fill(item);
  });
  input.addEventListener('input',update);
  input.addEventListener('focus',update);
  input.addEventListener('blur',close);
  input.addEventListener('compositionstart',()=>{composing=true;close();});
  input.addEventListener('compositionend',()=>{composing=false;update();});
  input.addEventListener('keydown',e=>{
    if(menu.hidden||e.isComposing||composing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    if(!['ArrowDown','ArrowUp','Escape','Tab','Enter'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.key==='Escape')close();
    else if(e.key==='ArrowDown'||e.key==='ArrowUp')highlight(selected+(e.key==='ArrowDown'?1:-1));
    else fill(menu.children[selected]);
  },true);
}
