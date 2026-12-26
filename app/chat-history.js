'use strict';
function mountChatHistory(){
  const box=$('conversation'),dock=$('ai'),question=$('question'),clear=$('clear-chat');
  if(!box||!dock||window.chatHistory)return;
  const persistent=typeof api.chatHistory==='function';
  const menu=document.createElement('div');
  menu.id='chat-menu';menu.setAttribute('role','menu');menu.hidden=true;document.body.append(menu);
  const profile=()=>{
    const {id,name,protocol,model,url}=settings.ai;
    return {id,name,protocol,model,url};
  };
  const blank=()=>({profile:profile(),workspace:StudioChat.scope(),pending:Promise.resolve()});
  let thread=blank(),ticket=0,searchTimer;
  const raw=node=>node?.dataset.raw??node?.innerText??node?.textContent??'';
  function transcript(){
    return all(':scope > .message',box).map(node=>{
      const role=node.classList.contains('user')?'user':'assistant';
      const body=node.querySelector(':scope > span')||node.querySelector('[data-raw]');
      const label=node.querySelector(':scope > b')?.textContent;
      return {role,content:raw(body),label,workbench:node.dataset.workbench==='1',failed:node.dataset.failed==='1',files:StudioChat.filesOf(node),steps:node.chatSteps};
    }).filter(row=>row.content||row.files.length);
  }
  function hideMenu(){menu.hidden=true;menu.replaceChildren();}
  function hideHistory(){
    ++ticket;clearTimeout(searchTimer);
    if(!persistent)return;
    $('chat-history-panel').hidden=true;
    $('chat-history-toggle').setAttribute('aria-expanded','false');
    $('chat-history-toggle').classList.remove('active');
    box.inert=false;$('composer').inert=false;
  }
  function reset(){
    hideMenu();hideHistory();thread=blank();
    $('chat-readonly')?.remove();question.value='';
    if(persistent)$('chat-history-toggle').title='历史对话';
  }
  function beforeSend(workspace=StudioChat.scope()){
    if(thread.readonly||thread.workspace!==workspace||JSON.stringify(thread.profile)!==JSON.stringify(profile()))switchChatService();
    thread.workspace=workspace;
    hideHistory();hideMenu();
  }
  function save(){
    const target=thread;
    if(!persistent||target.readonly)return;
    const entries=transcript();
    if(!entries.length)return;
    // Capture content now and serialize writes per conversation. Starting another
    // chat while the IPC request is pending never redirects its reply to that chat.
    target.pending=target.pending.then(async()=>{
      const {id,revision,profile,workspace}=target;
      const result=await api.chatHistory('save',{id,revision,profile,entries,workspace});
      Object.assign(target,result);
      if(thread!==target)return;
      $('chat-history-toggle').title='历史对话 · 已保存到本机';
      if(result.forked)toast('另一个窗口已接着聊过，本次回复已另存为一条对话。');
    }).catch(e=>{
      if(thread===target)$('chat-history-toggle').title='历史对话 · 此次保存失败';
      toast('本次对话保存失败。'+displayError(e),6000);
    });
    return target.pending;
  }
  function scopeChanged(){
    if(persistent&&$('chat-history-panel')&&!$('chat-history-panel').hidden)list();
  }
  window.chatHistory={reset,beforeSend,save,scopeChanged};
  function newChat(){clear.click();question.focus();}
  async function restore(id){
    if(waiting)return toast('请先等待回复或停止生成。');
    const request=++ticket,current=profile();
    const item=await api.chatHistory('load',{id,profile:current});
    if(ticket!==request||waiting||JSON.stringify(current)!==JSON.stringify(profile()))return;
    welcome();
    const workspace=ChatWorkspace.normalize(item.workspace);
    const sameScope=workspace===StudioChat.scope();
    thread={id,revision:item.revision,profile:current,workspace,readonly:!item.sameService||!sameScope,pending:Promise.resolve()};
    if(thread.readonly){
      const note=document.createElement('div');
      note.id='chat-readonly';note.setAttribute('role','status');
      note.textContent='仅查看 · '+(sameScope?item.provider:'来自其他目录')+'。继续提问会开启新对话。';
      note.title=item.workspace||'未选择目录';
      box.before(note);
    }
    // Restoring plain messages must never replay instructions or old action buttons.
    const prior=document.createDocumentFragment();
    for(const entry of item.entries){
      const node=document.createElement('div');node.className='message '+entry.role;
      if(entry.workbench)node.dataset.workbench='1';
      if(entry.role==='assistant'){
        const label=document.createElement('b');label.textContent=entry.label||item.provider;node.append(label);
      }
      const body=document.createElement('span');node.append(body);
      body.dataset.raw=entry.content;
      if(entry.role==='assistant'&&window.renderChatText)window.renderChatText(body,entry.content);
      else body.textContent=entry.content;
      if(entry.failed)node.dataset.failed='1';
      StudioChat.renderFiles(node,entry.files);StudioChat.renderSteps(node,entry.steps);
      prior.append(node);
    }
    box.replaceChildren(prior);
    let command=false;
    messages=!thread.readonly?item.entries.map(({role,content,workbench,files,failed})=>{
      if(role==='user')command=!files?.length&&studioPlan(content).length>0;
      return {role,content,workbench,command,files,failed};
    }):[];
    box.scrollTop=box.scrollHeight;question.focus();
  }
  function when(ms){
    const date=new Date(ms),now=new Date();
    const two=x=>String(x).padStart(2,'0');
    const prefix=date.toDateString()===now.toDateString()?'今天':
      (date.getFullYear()===now.getFullYear()?'':date.getFullYear()+'/')+two(date.getMonth()+1)+'/'+two(date.getDate());
    return prefix+' '+two(date.getHours())+':'+two(date.getMinutes());
  }
  async function list(){
    const request=++ticket,target=$('chat-history-items'),search=$('chat-history-search');
    await thread.pending;
    if(request!==ticket)return;
    try{
      const scoped=!!$('chat-history-scope')?.dataset.scoped;
      const rows=await api.chatHistory('list',{query:search.value,...(scoped?{workspace:StudioChat.scope()}:{})});
      if(request!==ticket)return;
      $('chat-history-count').textContent=rows.length+' 条';
      target.replaceChildren();
      if(!rows.length){
        const empty=document.createElement('p');empty.className='chat-history-empty';
        empty.textContent=search.value.trim()?'没有匹配的对话。':'还没有历史对话。发送消息后，对话会保存在本机。';
        target.append(empty);return;
      }
      for(const row of rows){
        const line=document.createElement('div');line.className='chat-history-row';
        const open=document.createElement('button');open.className='chat-history-open';open.dataset.chatId=row.id;
        if(row.id===thread.id)open.setAttribute('aria-current','true');
        const title=document.createElement('span');title.textContent=row.title;open.title=row.title;
        const meta=document.createElement('small');meta.textContent=when(row.updated)+'　·　'+row.provider;meta.title=row.workspace||'未选择目录';
        open.append(title,meta);open.onclick=wrap(()=>restore(row.id));
        const remove=document.createElement('button');remove.className='icon chat-history-delete';
        remove.title='删除对话';remove.setAttribute('aria-label','删除对话 '+row.title);remove.innerHTML=icon('trash-2');
        remove.onclick=()=>{
          if(waiting&&thread.id===row.id)return toast('请先等待回复或停止生成。');
          for(const lock of all('.chat-history-confirm',target))lock.remove();
          const confirm=document.createElement('div');confirm.className='chat-history-confirm';
          confirm.innerHTML='<span>删除这条本机记录？</span><button class="btn" data-keep>取消</button><button class="btn" data-remove>删除</button>';
          confirm.querySelector('[data-keep]').onclick=()=>{confirm.remove();remove.focus();};
          const yes=confirm.querySelector('[data-remove]');
          yes.onclick=wrap(async()=>{
            yes.disabled=true;
            try{
              await api.chatHistory('remove',{id:row.id,revision:row.revision});
              if(thread.id===row.id){welcome();await openHistory();}
              else if(!$('chat-history-panel').hidden)await list();
            }finally{yes.disabled=false;}
          });
          line.append(confirm);confirm.querySelector('[data-keep]').focus();
        };
        line.append(open,remove);target.append(line);
      }
      icons();
    }catch(e){
      if(ticket===request){target.textContent='读取历史失败。'+displayError(e);$('chat-history-count').textContent='';}
    }
  }
  async function openHistory(){
    hideMenu();
    const panel=$('chat-history-panel'),toggle=$('chat-history-toggle'),search=$('chat-history-search');
    panel.style.top=(dock.querySelector('.ai-head').offsetHeight+(dock.querySelector('#chat-workspace-bar')?.offsetHeight||0))+'px';
    panel.hidden=false;box.inert=true;$('composer').inert=true;
    toggle.classList.add('active');toggle.setAttribute('aria-expanded','true');
    search.value='';search.focus();$('chat-history-items').textContent='正在读取本机记录…';
    await list();
  }
  if(persistent){
    clear.insertAdjacentHTML('beforebegin','<button class="icon" id="chat-history-toggle" title="历史对话" aria-label="历史对话" aria-expanded="false" aria-controls="chat-history-panel">'+icon('history')+'</button>');
    dock.insertAdjacentHTML('beforeend','<section id="chat-history-panel" hidden aria-label="历史对话">'+
      '<div class="chat-history-head"><b>历史对话</b><span id="chat-history-count"></span><button class="link" id="chat-history-scope" title="切换仅看当前目录或全部对话">全部对话</button><button class="link" id="chat-history-new">'+icon('square-pen')+'新对话</button><button class="icon" id="chat-history-close" aria-label="返回对话" title="返回对话">'+icon('x')+'</button></div>'+
      '<label class="chat-history-search">'+icon('search')+'<input type="search" id="chat-history-search" placeholder="搜索标题或消息" aria-label="搜索标题或消息"></label>'+
      '<div id="chat-history-items"></div><p class="chat-history-note">'+icon('hard-drive')+'对话保存在这台电脑上</p></section>');
    on('chat-history-toggle',()=>$('chat-history-panel').hidden?openHistory():hideHistory());
    on('chat-history-close',()=>{hideHistory();question.focus();});
    on('chat-history-new',newChat);
    on('chat-history-scope',()=>{const b=$('chat-history-scope');const next=!b.dataset.scoped;if(next)b.dataset.scoped='1';else delete b.dataset.scoped;b.textContent=next?'当前目录':'全部对话';list();});
    $('chat-history-search').oninput=()=>{
      ++ticket;clearTimeout(searchTimer);searchTimer=setTimeout(list,140);
    };
    $('chat-history-search').onkeydown=wrap(async e=>{
      if(e.isComposing||!['Enter','ArrowDown'].includes(e.key))return;
      e.preventDefault();clearTimeout(searchTimer);await list();
      if($('chat-history-panel').hidden)return;
      const hit=$('chat-history-items').querySelector('.chat-history-open');
      if(e.key==='Enter')hit?.click();else hit?.focus();
    });
    icons();
  }
  async function copy(text){
    if(persistent)await api.chatHistory('copy',{text});
    else await navigator.clipboard.writeText(text);
    toast('已复制',1300);
  }
  function insert(input,text){
    input.focus();
    if(!document.execCommand('insertText',false,text)){
      input.setRangeText(text,input.selectionStart,input.selectionEnd,'end');
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
  }
  function contextMenu(e){
    const input=e.target.closest('textarea,input'),node=e.target.closest('.message');
    const history=e.target.closest('#chat-history-panel');
    e.preventDefault();hideMenu();
    function item(id,label,fn,disabled=false,shortcut=''){
      const b=document.createElement('button');b.role='menuitem';b.dataset.chatCommand=id;
      b.textContent=label;b.disabled=disabled;b.tabIndex=-1;
      if(shortcut){const key=document.createElement('small');key.textContent=shortcut;b.append(key);}
      b.onclick=wrap(async()=>{hideMenu();await fn();});menu.append(b);
    }
    function sep(){menu.append(document.createElement('hr'));}
    if(input){
      const {selectionStart:start,selectionEnd:end}=input;
      const selected=input.value.slice(start,end);
      const refocus=()=>{input.focus();input.setSelectionRange(start,end);};
      item('cut','剪切',async()=>{await copy(selected);refocus();input.setRangeText('',start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));},!selected,'Ctrl+X');
      item('copy','复制',()=>copy(selected),!selected,'Ctrl+C');
      item('paste','粘贴',async()=>{
        refocus();
        if(persistent){if(!await api.chatHistory('paste'))toast('请先点击输入框，再按 Ctrl+V 粘贴。');}
        else if(input!==question||!await StudioChat.pasteBrowser())insert(input,await navigator.clipboard.readText());
      },false,'Ctrl+V');
      sep();item('select-all','全选',()=>{input.focus();input.select();},!input.value,'Ctrl+A');
    }else if(history){
      const row=e.target.closest('.chat-history-row');
      if(row){
        const entry=row.querySelector('.chat-history-open');
        item('open','打开对话',()=>entry.click());
        item('copy-title','复制标题',()=>copy(entry.title));
        item('delete','删除对话…',()=>row.querySelector('.chat-history-delete').click());
        sep();
      }
      item('new','新对话',newChat);
      item('return','返回对话',()=>{hideHistory();question.focus();});
    }else{
      const selection=window.getSelection(),selected=selection?.rangeCount&&box.contains(selection.anchorNode)&&box.contains(selection.focusNode)?String(selection):'';
      const body=node?.querySelector(':scope > span')||node?.querySelector('[data-raw]'),text=raw(body);
      if(selected)item('copy-selection','复制选中文字',()=>copy(selected),false,'Ctrl+C');
      if(text){
        item('copy-message','复制这条消息',()=>copy(text));
        item('quote','引用到输入框',()=>insert(question,(question.value?'\n':'')+(selected||text).split('\n').map(s=>'> '+s).join('\n')+'\n'));
      }
      if(node?.classList.contains('user')){
        item('edit','重新编辑',()=>{StudioChat.recover(text,StudioChat.filesOf(node));question.focus();});
      }
      if(box.querySelector('.message')){
        item('select-all','全选对话',()=>window.getSelection().selectAllChildren(box));
        item('copy-all','复制完整对话',()=>copy(transcript().map(row=>(row.role==='user'?'我':row.label||'AI 助手')+'\n'+row.content).join('\n\n')));
        sep();
      }
      if(persistent)item('history','历史对话',openHistory);
      item('new','新对话',newChat);
    }
    menu.hidden=false;
    menu.style.left=Math.max(4,Math.min(innerWidth-menu.offsetWidth-5,e.clientX))+'px';
    menu.style.top=Math.max(4,Math.min(innerHeight-menu.offsetHeight-5,e.clientY))+'px';
  }
  menu.onmousedown=e=>e.preventDefault();
  menu.oncontextmenu=e=>e.preventDefault();
  dock.addEventListener('contextmenu',contextMenu);
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target))hideMenu();},true);
  window.addEventListener('blur',hideMenu);
  window.addEventListener('resize',hideMenu);
  document.addEventListener('keydown',e=>{
    if(!menu.hidden){
      if(e.key==='Escape'||e.key==='Tab'){hideMenu();if(e.key==='Escape'){e.preventDefault();e.stopPropagation();}return;}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();e.stopPropagation();
        const buttons=all('button:enabled',menu),index=buttons.indexOf(document.activeElement);
        const next=index<0?(e.key==='ArrowDown'?0:buttons.length-1):(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
        buttons[next]?.focus();return;
      }
    }
    if(e.key==='Escape'&&persistent&&!$('chat-history-panel').hidden&&!$('dialog').open){
      e.preventDefault();e.stopPropagation();
      const cancel=$('chat-history-panel').querySelector('[data-keep]');
      if(cancel)cancel.click();else{hideHistory();question.focus();}
    }
  },true);
}
