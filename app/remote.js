'use strict';
// Mirrors are ordinary Studio documents. The browser keeps server paths separate
// from their cache paths, so all analysis and visualization stays in one place.
const StudioRemote=(()=>{
  let state={profiles:[],aliases:[],jobs:[]},lastPath='',connecting=false,revision=0,switchId=0;
  const active=()=>state.connected&&state.active||null;
  const name=p=>p?.name||p?.host||'本机';
  const scheduler=()=>state.scheduler==='slurm'?'Slurm':state.scheduler==='nohup'?'nohup':'自动调度';
  const address=p=>[p.user&&p.user+'@',p.host,p.port&&Number(p.port)!==22?':'+p.port:''].filter(Boolean).join('');
  const root=()=>state.root||state.home||'/';
  const join=(dir,file)=>dir.replace(/\/+$/,'')+'/'+file;
  const parent=path=>path?.replace(/\/[^/]*$/,'')||'/';
  const launchDir=stem=>join(root(),stem+'-'+Date.now());
  const call=(key,data={})=>api.remote(key,data);
  const validFile=f=>active()&&f?.remoteId===active().id&&f?.remotePath;
  const status=j=>j.status?.state||j.status;
  const busy=j=>['pending','running'].includes(status(j));
  function setState(next){
    const prior=active();
    state={profiles:[],aliases:[],jobs:[],...next};
    const server=active(),remote=!!server,changed=prior?.id!==server?.id||prior?.host!==server?.host||prior?.port!==server?.port||prior?.user!==server?.user;
    if(changed){
      revision++;lastPath='';scanResult=null;jobId=(jobId||0)+1;
      $('scan-state').textContent='尚未检测';paintNoScan();show($('scan-warning'),false);
      if(source?.remoteId&&!source.disconnected){
        ++watchId;source.disconnected=true;refresh();publishContext(true);
      }
      if(page==='jobs')wrap(loadJobs)();
    }
    document.body.classList.toggle('server-mode',remote);
    window.StudioChat?.refreshWorkspace?.();
    const button=$('remote-switch');
    button.innerHTML=icon(remote?'server':'monitor')+'<span>'+esc(name(server))+'</span>'+icon('chevron-down');
    button.title=remote?address(server)+' · '+scheduler()+' · 切换计算位置':'本机 · 连接 SSH 服务器';
    button.setAttribute('aria-label',button.title);
    $('scan-scope').textContent=remote?name(server)+' · SSH / '+scheduler()+' · 外部任务只读':'Windows / WSL · 外部任务只读';
    $('detect-top').title=remote?'检测 '+name(server)+' 上的计算':'检测本机 Windows 和运行中的 WSL 计算';
    $('save-project').title=remote?'保存服务器工程 · Ctrl S':'保存工程 · Ctrl S';
    $('save-input').title=remote?'在本机另存 INP':'保存 INP';
    $('save-input').lastChild.textContent=remote?'保存到本机':'保存 INP';
    $('run').lastChild.textContent=remote?'准备远程运行':'准备运行';
    if(changed&&page==='project')paintLibrary();
    renderMenu();icons();paintStatus();
  }
  function showMenu(open){
    show($('remote-menu'),open);$('remote-switch').setAttribute('aria-expanded',String(open));
    if(open){renderMenu();icons();}
  }
  function renderMenu(){
    const p=active(),menu=$('remote-menu');
    const choice=(label,glyph,selected,title,attr)=>'<button '+attr+' class="remote-choice'+(selected?' selected':'')+'" title="'+esc(title)+'">'+icon(glyph)+'<span>'+esc(label)+'</span>'+(selected?icon('check'):'')+'</button>';
    menu.innerHTML=choice('本机','monitor',!p,'切回本机，服务器上的计算继续运行','id="remote-local"')+
      (state.profiles.length?'<hr><div class="remote-profiles">'+state.profiles.map((s,i)=>'<div class="remote-profile">'+
        choice(name(s),'server',s.id===p?.id,address(s),'data-remote-id="'+i+'"')+
        '<button class="icon" data-remote-edit="'+i+'" title="编辑 '+esc(name(s))+'">'+icon('settings-2')+'</button></div>').join('')+'</div>':'')+
      '<hr><button id="remote-add">'+icon('plus')+'添加服务器<small>SSH</small></button>'+
      (p?'<hr><button id="remote-browse">'+icon('folder-open')+'浏览远程目录</button><button id="remote-terminal">'+icon('square-terminal')+'SSH 终端</button><button id="remote-detect">'+icon('radar')+'检测远程计算<small>'+scheduler()+'</small></button><button id="remote-reconnect">'+icon('refresh-cw')+'重新连接</button>':'');
  }
  async function resumeConnection(records,valid){
    if(!valid())return;
    const candidates=records.filter(busy);
    const same=!!source?.remoteId&&source.remoteId===active()?.id;
    const resume=same&&records.find(j=>j.file===source.file);
    if(!isPanel&&same&&!resume&&source.file){
      if(!source.detected&&!source.state){
        await observe({...source,disconnected:false},source.opts||{},!!trajectory);
        return;
      }
      const previous=source;
      const result=await api.discover().catch(()=>null);
      const match=result?.jobs?.find(j=>j.automatic&&j.logs?.some(l=>l.file===previous.file)&&detectedPids(j)===previous.detected?.pidKey);
      if(valid()&&previous===source&&match){
        source.disconnected=true;
        await connectDetected(match,match.logs.find(l=>l.file===previous.file));
        return;
      }
    }
    if(!isPanel&&(resume||candidates.length&&!source?.file)){
      const job=resume||candidates.length===1&&candidates[0];
      if(job?.file){
        if(valid())await follow(job,null,null,valid);
      }else go('jobs');
    }
  }
  async function connect(profile){
    const token=++switchId,button=$('remote-switch'),prior=page,doc=source;
    connecting=true;paintStatus();button.setAttribute('aria-busy','true');
    button.querySelector('span').textContent='连接中…';
    try{
      const next=await call('connectFast',profile);
      if(token!==switchId)return;
      setState(next);
      if($('dialog').open&&$('remote-config'))$('dialog').close();
      toast('已连接 '+name(active())+' · '+scheduler());
      const id=active()?.id,records=state.jobs||[],valid=()=>token===switchId&&active()?.id===id&&page===prior&&doc===source;
      if(prior!=='board')setTimeout(()=>resumeConnection(records,valid).catch(e=>{
        if(valid())toast('恢复监控失败 · '+displayError(e),6000);
      }),0);
    }catch(e){if(token===switchId)throw e;}
    finally{
      if(token===switchId){connecting=false;paintStatus();button.removeAttribute('aria-busy');button.querySelector('span').textContent=name(active());}
    }
  }
  async function choose(e){
    const b=e.target.closest('button');if(!b)return;showMenu(false);
    if(b.id==='remote-local'){
      if(active()||connecting){
        const token=++switchId;connecting=false;paintStatus();$('remote-switch').removeAttribute('aria-busy');
        const next=await call('disconnect');if(token!==switchId)return;
        setState(next);toast('已切回本机，远程任务继续运行。');
      }
      return;
    }
    if(b.id==='remote-add')return configure();
    if(b.id==='remote-browse')return browse();
    if(b.id==='remote-detect')return detectComputations();
    if(b.id==='remote-terminal')return StudioRemote.terminal();
    if(b.dataset.remoteEdit!==undefined)return configure(state.profiles[+b.dataset.remoteEdit]);
    const retry=b.id==='remote-reconnect',profile=retry?active():state.profiles[+b.dataset.remoteId];if(!profile)return;
    if(!retry&&!connecting&&profile.id===active()?.id)return browse();
    if(profile.auth==='password')return configure(profile);
    try{await connect({...profile,forceReconnect:retry});}catch(err){configure(profile);throw err;}
  }
  function configure(profile={}){
    showMenu(false);
    const saved=!!profile.id,auth=profile.auth||(profile.key?'key':'auto');
    const field=(key,label,placeholder='',attrs='',extra='')=>
      '<label class="field '+extra+'"><span>'+esc(label)+'</span><input id="ssh-'+key+'" autocomplete="off" spellcheck="false" value="'+esc(profile[key]??'')+'" placeholder="'+esc(placeholder)+'" '+attrs+'></label>';
    modal(saved?'服务器设置':'连接服务器',
      '<div id="remote-config"><div class="ssh-grid">'+
      field('name','名称','默认使用主机名','','ssh-name')+
      field('host','主机地址','主机名、IP 或 SSH 别名','list="remote-hosts" required','ssh-host')+
      '<datalist id="remote-hosts">'+(state.aliases||[]).map(s=>'<option value="'+esc(s)+'"></option>').join('')+'</datalist>'+
      field('port','端口','22','type="number" min="1" max="65535"','ssh-port')+
      field('user','用户名','SSH 默认用户','','ssh-user')+
      '<label class="field ssh-auth"><span>认证方式</span><select id="ssh-auth">'+options([{value:'auto',label:'OpenSSH 配置 / Agent'},{value:'key',label:'私钥文件'},{value:'password',label:'密码'}],auth)+'</select></label>'+
      '<label id="ssh-key-row" class="field ssh-full"><span>本机私钥文件</span><div class="row"><input id="ssh-key" spellcheck="false" value="'+esc(profile.key||'')+'"><button class="btn" id="ssh-key-pick">选择文件</button></div></label>'+
      '<label id="ssh-secret-row" class="field ssh-full"><span id="ssh-secret-label">密码</span><input type="password" id="ssh-password" placeholder="仅用于本次连接" autocomplete="new-password"></label>'+
      '</div><details id="ssh-engine"><summary>'+icon('sliders-horizontal')+'计算与调度<span id="ssh-engine-summary"></span>'+icon('chevron-down')+'</summary>'+
        '<div class="ssh-options">'+field('root','远程工作目录','默认用户主目录','','ssh-full')+
        '<label class="field"><span>作业调度</span><select id="ssh-scheduler">'+options([{value:'auto',label:'自动检测'},{value:'nohup',label:'普通服务器 · nohup'},{value:'slurm',label:'Slurm · sbatch'}],profile.scheduler||'auto')+'</select></label>'+
        field('executable','CP2K 可执行文件','自动查找')+
        field('mpiExe','MPI 启动程序','自动选择')+field('dataDir','CP2K 数据目录','使用服务器环境')+
        '<div id="ssh-slurm" class="ssh-full">'+field('partition','分区','默认分区')+field('account','计费账户','默认账户')+field('walltime','最长时间','HH:MM:SS')+
        field('extraArgs','sbatch 参数','例如 --nodes=1','','ssh-full')+'</div>'+
        '<label class="field ssh-full"><span>环境初始化 · Bash</span><textarea spellcheck="false" id="ssh-env" rows="3" placeholder="module load cp2k">'+esc(profile.env||'')+'</textarea></label>'+
      '</div></details><div id="ssh-progress" role="status"></div></div>',
      [...(saved?[['删除配置',removeProfile]]:[]),['取消'],['保存配置',()=>submit(false)],['连接',()=>submit(true),true]]);
    const body=$('remote-config'),get=k=>$('ssh-'+k),value=k=>get(k).value.trim(),actions=$('dialog-actions');
    const connectBtn=actions.querySelector('.primary');connectBtn.id='remote-connect';
    if(saved)actions.firstElementChild.id='remote-remove';
    $('dialog-body').scrollTop=0;
    function authFields(){
      get('user').placeholder=value('auth')==='auto'?'SSH 默认用户':'登录用户名';
      get('user').required=value('auth')!=='auto';
      show(get('key-row'),value('auth')==='key');
      show(get('secret-row'),value('auth')!=='auto');
      get('secret-label').textContent=value('auth')==='key'?'密钥口令（可选）':'密码';
    }
    function scheduleFields(){
      show(get('slurm'),value('scheduler')!=='nohup');
      get('engine-summary').textContent=get('scheduler').selectedOptions[0].textContent;
    }
    get('auth').onchange=()=>{get('password').value='';authFields();};
    get('scheduler').onchange=scheduleFields;authFields();scheduleFields();
    get('key-pick').onclick=wrap(async()=>{const key=await call('key');if(key&&body.isConnected)get('key').value=key;});
    body.onkeydown=e=>{if(e.ctrlKey&&['s','o','n'].includes(e.key.toLowerCase())){e.preventDefault();e.stopPropagation();return;}if(e.key==='Enter'&&!e.isComposing&&e.target.tagName==='INPUT'){e.preventDefault();connectBtn.click();}};
    if(saved&&auth==='password')get('password').focus();else get('host').focus();
    async function removeProfile(){
      modal('删除 '+name(profile)+'？','只移除本机保存的连接配置，保留服务器上的文件与计算。',[
        ['返回',()=>configure(profile)],['删除配置',async()=>setState(await call('remove',{id:profile.id})),'danger']]);
      return false;
    }
    async function submit(now){
      const a=value('auth');
      for(const k of ['host','port','user'])if(!get(k).reportValidity())return false;
      if(!value('host'))throw Error('请输入主机地址或 SSH 别名。');
      if(a==='key'&&!value('key'))throw Error('请选择密钥文件。');
      if(now&&a==='password'&&!get('password').value)throw Error('请输入本次连接的密码。');
      const profileData={id:profile.id||crypto.randomUUID(),auth:a};
      for(const key of ['name','host','user','port','root','scheduler','executable','mpiExe','dataDir','partition','account','walltime','extraArgs','env'])profileData[key]=value(key);
      profileData.key=a==='key'?value('key'):'';
      if(a!=='auto'&&now)profileData.password=get('password').value;
      const dlg=$('dialog'),controls=all('button,input,select,textarea',dlg);
      const cancel=connectBtn.previousElementSibling.previousElementSibling;
      const events=new AbortController();
      const stop=()=>{
        if(!connecting)return;
        events.abort();
        const token=++switchId;
        connecting=false;paintStatus();$('remote-switch').removeAttribute('aria-busy');
        $('remote-switch').querySelector('span').textContent=name(active());
        call('cancelConnect',{id:profileData.id}).then(next=>{if(token===switchId)setState(next);}).catch(e=>toast(displayError(e)));
      };
      const progress=get('progress');$('dialog-error')?.remove();
      const {signal}=events;
      dlg.addEventListener('cancel',now?stop:e=>e.preventDefault(),{signal});
      if(now){cancel.addEventListener('click',stop,{signal});$('dismiss').addEventListener('click',stop,{signal});}
      controls.forEach(b=>b.disabled=!now||b!==cancel&&b!==$('dismiss'));
      progress.textContent=now?'正在建立 SSH 连接…':'正在保存…';
      try{
        if(now)await connect(profileData);
        else{setState(await call('save',profileData));toast('已保存服务器配置。');}
      }finally{
        if(!signal.aborted)controls.forEach(b=>b.disabled=false);
        events.abort();progress.textContent='';
        if(body.isConnected)get('password').value='';
      }
    }
  }
  function fileSize(n){
    if(!Number.isFinite(n))return '';
    const i=Math.min(4,Math.floor(Math.log(Math.max(1,n))/Math.log(1024)));
    return (n/1024**i).toFixed(i?1:0)+' '+['B','KB','MB','GB','TB'][i];
  }
  function displayTime(n){
    if(!n)return '';
    const date=new Date(typeof n==='number'&&n<1e11?n*1000:n);
    return isNaN(date)?'':date.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  }
  function sheetDialog(title,fields,buttons,extra=''){
    const dlg=document.createElement('dialog');
    dlg.className='remote-sheet '+extra;
    dlg.innerHTML='<div class="dialog-head"><h2>'+esc(title)+'</h2><span class="push"></span><button class="icon" data-close aria-label="关闭">'+icon('x')+'</button></div>'+
      fields+'<div class="remote-error" role="alert"></div><div class="remote-foot">'+buttons+'</div>';
    document.body.append(dlg);dlg.querySelector('[data-close]').onclick=()=>dlg.close();
    dlg.addEventListener('close',()=>dlg.remove(),{once:true});
    dlg.addEventListener('keydown',e=>{
      if(e.ctrlKey&&['s','o','n'].includes(e.key.toLowerCase())){
        e.preventDefault();e.stopPropagation();
        if(e.key.toLowerCase()==='s'&&dlg.classList.contains('remote-text-editor'))dlg.querySelector('[data-ok]').click();
      }
    });
    icons();dlg.showModal();
    dlg.querySelector('input:not([type=hidden]),textarea,select')?.focus();
    return dlg;
  }
  function guarded(dlg,fn){
    return async(...args)=>{
      const msg=dlg.querySelector('.remote-error');msg.textContent='';
      try{return await fn(...args);}
      catch(err){msg.textContent=displayError(err);}
    };
  }
  function promptRemote({title,label,initial='',action='确定',large=false,note='',commit}){
    return new Promise(resolve=>{
      const dlg=sheetDialog(title,'<div class="remote-entry"><label class="field"><span>'+esc(label)+'</span>'+
        (large?'<textarea spellcheck="false" id="remote-text"></textarea>':'<input id="remote-text" spellcheck="false" autocomplete="off">')+
        '</label>'+(note?'<div class="note">'+esc(note)+'</div>':'')+'</div>',
        '<button class="btn" data-back>取消</button><button class="btn primary" data-ok>'+esc(action)+'</button>',large?'remote-text-editor':'');
      const input=dlg.querySelector('#remote-text'),go=dlg.querySelector('[data-ok]');
      input.value=initial;input.focus();if(!large)input.select();
      let done=false;
      dlg.querySelector('[data-back]').onclick=()=>dlg.close();
      dlg.addEventListener('close',()=>resolve(done),{once:true});
      const hold=e=>{if(go.disabled)e.preventDefault();};
      dlg.oncancel=hold;
      go.onclick=guarded(dlg,async()=>{
        if(go.disabled)return;
        try{
          for(const b of all('button',dlg))b.disabled=true;
          await commit(input.value);
          done=true;dlg.close();
        }finally{for(const b of all('button',dlg))b.disabled=false;}
      });
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&(!large||e.ctrlKey)){e.preventDefault();go.click();}};
    });
  }
  function browse({mode='workspace',path=lastPath||root(),filename=''}={}){
    if(!active())return Promise.resolve(null);
    const id=active().id,folder=['dir','scan','folder','structures'].includes(mode),save=mode==='save',multi=mode==='all';
    const openFolder=mode==='workspace'||folder;
    const primary=save?'保存到此目录':mode==='dir'?'选择此目录':mode==='folder'?'导入此目录':mode==='structures'?'查找结构':openFolder?'识别此目录':'打开文件';
    const onServer=()=>active()?.id===id;
    return new Promise(resolve=>{
      const dlg=sheetDialog('远程目录 · '+name(active()),'<div class="remote-toolbar">'+
        '<button class="icon" id="remote-home" title="工作目录">'+icon('house')+'</button>'+
        '<button class="icon" id="remote-up" title="上级目录">'+icon('arrow-up')+'</button>'+
        '<input id="remote-path" aria-label="服务器路径，按 Enter 跳转" spellcheck="false" autocomplete="off">'+
        '<button class="icon" id="remote-refresh" title="刷新">'+icon('refresh-cw')+'</button>'+
        '<i class="sep"></i><button class="icon" id="remote-mkdir" title="新建目录">'+icon('folder-plus')+'</button>'+
        '<button class="icon" id="remote-upload" title="上传本机文件">'+icon('upload')+'</button></div>'+
        '<div class="remote-headers"><span>名称</span><span>大小</span><span>修改时间</span><span></span></div>'+
        '<div id="remote-list" role="list" aria-label="远程文件"></div>'+
        (save?'<label class="row remote-filename"><span>文件名</span><input id="remote-filename" spellcheck="false" value="'+esc(filename)+'"></label>':''),
        '<span id="remote-summary" role="status"></span><span class="push"></span>'+
        '<button class="btn" id="remote-cancel">取消</button><button class="btn primary" id="remote-open">'+primary+'</button>');
      dlg.id='remote-picker';
      const get=id=>dlg.querySelector('#'+id);
      const input=get('remote-path'),list=get('remote-list'),summary=get('remote-summary'),open=get('remote-open');
      let location=null,seq=0,result=null,selection=new Set(),working=false;
      input.value=path;
      const finish=value=>{result=value;dlg.close();dlg.remove();resolve(result);};
      dlg.addEventListener('close',()=>resolve(result),{once:true});
      const button=(id,fn)=>{get(id).onclick=guarded(dlg,fn);};
      function update(){
        const items=location?.entries||[];
        open.disabled=working||!location||(!openFolder&&!save&&!selection.size);
        open.textContent=!save&&selection.size?(multi?'打开 '+selection.size+' 个文件':'打开文件'):primary;
        summary.textContent=working?'正在读取…':location?items.length+' 项'+(selection.size?' · 已选 '+selection.size+' 项':''):'';
        get('remote-up').disabled=working||!location?.parent||location.path==='/';
        for(const r of all('[data-index]',list))r.setAttribute('aria-pressed',String(selection.has(+r.dataset.index)));
        for(const k of ['remote-mkdir','remote-upload'])get(k).disabled=working||!location;
      }
      function paint(){
        const glyphs={data:'box',input:'file-code-2',table:'table-2',log:'chart-no-axes-combined',project:'panels-top-left'};
        list.innerHTML=location.entries.map(({name,dir,kind,size,mtime},i)=>
          '<div role="listitem" class="remote-file'+(dir?' is-dir':'')+'"><button class="remote-item" data-index="'+i+'" title="'+esc(name)+'"'+(folder&&!dir?' disabled':'')+'>'+
          '<span>'+icon(dir?'folder':glyphs[kind]||'file')+'<span>'+esc(name)+'</span></span><span>'+esc(dir?'':fileSize(size))+'</span><span>'+esc(displayTime(mtime))+'</span></button>'+
          '<div class="remote-row-actions">'+(dir?icon('chevron-right'):
            '<button class="icon" title="编辑文本" data-edit="'+i+'">'+icon('pencil')+'</button><button class="icon" title="下载文件" data-get="'+i+'">'+icon('download')+'</button>')+
          '</div></div>').join('')||'<div class="remote-empty">'+icon('folder-open')+'空目录</div>';
        list.scrollTop=0;icons();
      }
      async function visit(path){
        const request=++seq;working=true;selection.clear();update();
        try{
          const next=await call('list',{path});
          if(request!==seq||!dlg.open||!onServer())return;
          location=next;lastPath=next.path;input.value=lastPath;paint();
        }catch(err){if(request===seq){input.value=location?.path||path;throw err;}}
        finally{if(request===seq&&dlg.open){working=false;update();}}
      }
      const refresh=()=>visit(location?.path||input.value.trim());
      button('remote-cancel',()=>finish(null));button('remote-home',()=>visit(root()));
      button('remote-up',()=>visit(location?.parent||'/'));button('remote-refresh',refresh);
      input.onkeydown=guarded(dlg,e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();return visit(input.value.trim()||root());}});
      button('remote-mkdir',async()=>{
        if(await promptRemote({title:'新建远程目录',label:location.path,action:'新建',commit:async value=>{
          if(!value.trim()||value.includes('/')||/^\.{1,2}$/.test(value.trim()))throw Error('请填写单个目录名。');
          await call('mkdir',{path:join(location.path,value.trim())});
        }}))await refresh();
      });
      button('remote-upload',async()=>{
        const b=get('remote-upload');b.disabled=true;
        try{
          const count=await call('upload',{path:location.path});
          if(dlg.open&&count){await refresh();summary.textContent='已上传 '+count+' 个文件';}
        }finally{b.disabled=false;}
      });
      async function openSelection(){
        if(!location||working||open.disabled)return;
        if(!onServer())throw Error('连接已改变，请重新打开目录。');
        if(input.value.trim()!==location.path){await visit(input.value.trim()||root());return;}
        if(save){
          const base=get('remote-filename').value.trim();
          if(!base||base.includes('/')||/^\.{1,2}$/.test(base))throw Error('请填写单个文件名。');
          const exists=location.entries.find(e=>e.name===base);
          if(exists?.dir)throw Error('此名称已用于目录，请更换文件名。');
          return finish({path:join(location.path,base),overwrite:!!exists});
        }
        if(selection.size)return finish([...selection].map(i=>location.entries[i]));
        if(openFolder)return finish(location);
      }
      button('remote-open',openSelection);
      list.onclick=guarded(dlg,async e=>{
        const b=e.target.closest('button');if(!b||working||!location)return;
        const index=+(b.dataset.index??b.dataset.edit??b.dataset.get),f=location.entries[index];
        if(!f)return;
        if(b.dataset.get!==undefined){
          b.disabled=true;
          try{
            const dest=await call('download',{path:f.path});
            if(dest)summary.textContent='已下载 '+f.name;
          }finally{b.disabled=false;}
          return;
        }
        if(b.dataset.edit!==undefined){
          const {text}=await call('read',{path:f.path});if(!dlg.open||!onServer())return;
          if(await promptRemote({title:'编辑远程文件',label:f.path,large:true,initial:text,action:'保存修改',commit:value=>call('write',{path:f.path,text:value,overwrite:true})}))await refresh();
          return;
        }
        if(f.dir)return visit(f.path);
        if(save){get('remote-filename').value=f.name;return;}
        if(!multi)selection.clear();
        if(selection.has(index)&&e.detail<2)selection.delete(index);else selection.add(index);
        update();if(e.detail===2||!multi&&e.detail===0)await openSelection();
      });
      guarded(dlg,()=>visit(path))();
    }).then(result=>{
      if(!result||!onServer())return null;
      if(mode!=='workspace')return result;
      return Array.isArray(result)?openRemote(result,'all'):identifyFolder(result.path);
    });
  }
  async function mirror(list,kind){
    const records=[],id=active()?.id;
    for(const entry of list){
      if(!id||active()?.id!==id)throw Error('服务器已切换，请重新选择文件。');
      const selected=['all','folder'].includes(kind)?entry.kind:kind;
      const rec=await call('file',{path:entry.path,kind:selected||undefined});
      records.push({...rec,remoteId:id,remotePath:entry.path});
    }
    return records;
  }
  async function openRemote(entries,kind){
    const records=await mirror(entries,kind);
    if(!records.length){toast('此目录没有可导入的文件。');return;}
    return importRecords(records,kind);
  }
  async function pick(kind){
    const result=await browse({mode:kind});
    if(!result)return [];
    const entries=!Array.isArray(result)?result.entries.filter(r=>!r.dir&&r.kind&&r.kind!=='project'):result;
    return mirror(entries,kind);
  }
  async function file(kind){
    const [rec]=await pick(kind);if(!rec)return;
    return {...rec,...await api.openPath(rec)};
  }
  async function structures(mode){
    const list=await browse({mode:mode==='folder'?'structures':'data'});
    if(!list)return;
    const entries=Array.isArray(list)?list:list.entries.filter(f=>!f.dir&&f.kind==='data');
    // Defer mirroring a large XYZ until the user selects that structure.
    return {files:entries.map(r=>({...r,remotePath:r.path,format:r.name.split('.').at(-1)})),warnings:[]};
  }
  async function getStructure(entry){
    const rec=entry.remotePath?(await mirror([entry],'data'))[0]:entry;
    return api.openPath(rec);
  }
  async function scan(path){
    const choice=path||((await browse({mode:'scan'}))?.path);
    return choice?call('scan',{path:choice}):null;
  }
  async function saveInput(){
    if(!active()||taskDocument())return;
    const out=prepared(false),current=draft,origin=validFile(draft),id=active().id;
    const filename=origin?origin.split('/').at(-1):(draft.config.project||'input').replace(/[^\w.-]/g,'_')+'.inp';
    const target=await browse({mode:'save',path:origin?parent(origin):lastPath||root(),filename});
    if(!target||current!==draft||id!==active()?.id)return;
    const write=async()=>{
      if(id!==active()?.id||current!==draft||prepared(false).text!==out.text)throw Error('连接或草稿已改变，请重新保存。');
      await call('write',{...target,text:out.text});
      const rec=await call('file',{path:target.path,kind:'input'});
      if(current===draft&&prepared(false).text===out.text){
        Object.assign(draft,{remoteId:id,remotePath:target.path,file:rec.file,dir:rec.dir,name:rec.name,dirty:false});
        editorHint();
      }
      toast('已保存 '+target.path);
    };
    if(target.overwrite)modal('覆盖服务器上的输入？','<code>'+esc(target.path)+'</code>',[['取消'],['覆盖保存',write,'danger']]);
    else await write();
  }
  async function follow(record,job,workflowContext,valid){
    const id=active()?.id;
    const rec=job||await api.recent(record.file,'log');
    if(valid&&!valid())return;
    if(rec.attachError)toast('任务已提交，关联文件暂不可用 · '+rec.attachError,6000);
    if(!id||id!==active()?.id||record.remoteId&&id!==record.remoteId)return;
    const {model,related,inputSnapshot,...opened}=rec;
    const detected=related?{location:record.remoteHost||name(active()),count:record.mpi||1,pidKey:String(record.remoteJobId||''),...related}:null;
    if(page==='input')rememberRaw();
    if(detected)rememberTaskInput(detected,inputSnapshot);
    const keep=!!(detected&&model&&displayDetectedModel(model,detected,opened.live));
    sheet=null;paintTable();
    const files=related?.files||[['input',opened.input],['log',opened.file]].filter(([,path])=>path).map(([kind,file])=>({
      kind,file,name:file.split(/[\\/]/).pop(),dir:opened.dir,remoteId:id,remotePath:join(record.remoteDir||root(),file.split(/[\\/]/).pop())}));
    if(job||!project.files.length||project.remoteId===id){
      const owner=project;
      const next={title:opened.project||record.project,dir:record.dir,remoteDir:record.remoteDir,remoteId:id,files:files.slice()};
      if(job&&record.file===job.file){
        if(workflowContext)StudioTasks.assertActive(workflowContext);
        CPWorkflow.transfer(owner,next);
        window.StudioModeling?.transfer(owner,next);
      }
      project=next;recentTab=false;paintLibrary();
    }
    await observe({...opened,...(detected?{detected}:{})},{startStep:record.startStep,totalSteps:record.totalSteps},keep);
  }
  function stop(job){
    const id=active()?.id;
    if(!job.remoteId||job.remoteId!==id)throw Error('请先连接该任务所在的服务器。');
    modal('停止远程计算？','<div class="remote-stop">'+esc(name(active()))+' · '+esc(job.project)+'<br><code>'+esc(job.remoteDir)+'</code><br>'+
      esc((job.remoteScheduler==='slurm'?'Slurm Job ID ':'PID ')+(job.remoteJobId||''))+'</div>',
      [['取消'],['停止计算',async()=>{
        if(id!==active()?.id)throw Error('服务器已切换，请重新选择作业。');
        await api.stop(job.file);toast('已发送远程停止请求。');await loadJobs();
      },'danger']]);
  }
  function normalized(base,file){
    const result=[];
    for(const segment of (file.startsWith('/')?file:join(base,file)).split('/')){
      if(segment==='..')result.pop();
      else if(segment&&segment!=='.')result.push(segment);
    }
    return '/'+result.join('/');
  }
  function relative(base,file){
    const a=base.split('/').filter(Boolean),b=file.split('/').filter(Boolean);
    while(a.length&&a[0]===b[0]){a.shift();b.shift();}
    return [...a.map(()=>'..'),...b].join('/');
  }
  const projectType='cp2k-studio',projectExt='.cp2ks';
  async function readProject(rec){
    const host=active(),path=validFile(rec);
    if(!host||!path)throw Error('请连接工程所在服务器。');
    const {text}=await call('read',{path});
    const doc=JSON.parse(text.replace(/^\uFEFF/,''));
    if(doc.format!==projectType||doc.version!==1||!Array.isArray(doc.files))throw Error('未知的工程格式。');
    const dir=parent(path),folders=new Map(),files=[];
    for(const entry of doc.files){
      if(typeof entry?.path!=='string'||!entry.path||/^[A-Za-z]:[\\/]/.test(entry.path)||entry.path.startsWith('\\\\'))continue;
      const abs=normalized(dir,entry.path.replaceAll('\\','/'));
      const kind=['data','table','log','input'].includes(entry.kind)?entry.kind:'data';
      if(!folders.has(parent(abs)))folders.set(parent(abs),[]);
      folders.get(parent(abs)).push({abs,kind,entry});
    }
    // Resolve entries as remote paths only. Do not open cached files or
    // interpret a server-supplied pathname as a native Windows filename.
    for(const [dir,items] of folders){
      const listing=await call('list',{path:dir}).catch(()=>null);
      const present=new Set((listing?.entries||[]).filter(i=>!i.dir).map(i=>i.path));
      for(const {abs,kind,entry} of items){
        if(active()?.id!==host.id)throw Error('计算位置发生变化，请重新打开工程。');
        const exists=listing?present.has(abs):await call('stat',{path:abs}).then(s=>s.exists&&!s.dir,()=>false);
        const item=exists?await call('file',{path:abs,kind}):{name:abs.split('/').at(-1),file:'',remotePath:abs,remoteId:host.id,kind,missing:true};
        files.push({...item,options:entry.options||{}});
      }
    }
    return {title:doc.title||rec.name,models:doc.models,workflow:doc.workflow,draft:typeof doc.draft==='string'?doc.draft:undefined,env:doc.env,guided:!!doc.guided,files,
      path:rec.file,remotePath:path,remoteDir:dir,remoteId:host.id};
  }
  async function saveProjectFile(data,direct){
    const server=active(),owner=project,snapshot=JSON.stringify(draft);
    if(!server)throw Error('请先连接目标服务器。');
    if(direct&&(!direct.path?.startsWith('/')||!direct.path.toLowerCase().endsWith(projectExt)))throw Error('请指定服务器工程绝对路径和 '+projectExt+' 扩展名。');
    if(data.files.some(f=>!validFile(f))){
      if(direct)throw Error('请先上传并关联工程文件，或选择保存本机副本。');
      return modal('工程包含本机或其他服务器的文件','请先上传并关联到当前服务器，或将工程文件保存在本机。',[['取消'],['保存到本机',()=>saveProject(true),true]]);
    }
    const current=validFile(data);
    const filename=current?current.split('/').at(-1):(data.title||'工作空间').replace(/[\\/:*?"<>|]/g,'_')+projectExt;
    const path=current?parent(current):data.remoteDir||lastPath||root();
    const target=direct||await browse({mode:'save',path,filename});
    if(!target)return;
    const save=async()=>{
      if(server.id!==active()?.id||snapshot!==JSON.stringify(draft))throw Error('连接或草稿已改变，请重新保存工程。');
      const dir=parent(target.path);
      const doc={format:projectType,version:1,title:data.title,draft:data.draft,models:data.models,workflow:data.workflow,guided:data.guided,env:data.env,
        files:data.files.map(it=>({kind:it.kind,path:relative(dir,it.remotePath),options:it.options||{}}))};
      await call('write',{...target,text:JSON.stringify(doc,null,2)});
      const rec=await call('file',{path:target.path,kind:'project'});
      if(server.id!==active()?.id||snapshot!==JSON.stringify(draft))return;
      if(project!==owner)return;
      project={title:data.title,files:data.files,path:rec.file,dir:rec.dir,remoteDir:dir,remotePath:target.path,remoteId:server.id};
      window.CPWorkflow?.transfer(owner,project);window.StudioModeling?.transfer(owner,project);
      draft.dirty=false;draft.newStandalone=false;paintLibrary();toast('工程已保存到 '+target.path);
    };
    if(!direct&&target.overwrite)return modal('覆盖服务器上的工程？','<code>'+esc(target.path)+'</code>',[['取消'],['覆盖保存',save,'danger']]);
    await save();return target.path;
  }
  async function visual(){
    const result=await browse({mode:'data'});
    if(!result?.length)return;
    const record=await call('file',{path:result[0].path,kind:'data',materialize:true});
    return record.file;
  }
  function mount(){
    if(api.browserPreview||!api.remote)return;
    show($('remote-location'),!isPanel);
    on('remote-switch',()=>showMenu($('remote-menu').classList.contains('hide')));
    $('remote-menu').onclick=wrap(choose);
    on('remote-save',saveInput);
    on('remote-open-local',()=>{show($('open-options'),false);return importFiles('all',undefined,true);});
    on('remote-project-local',()=>{show($('open-options'),false);return importFiles('project',undefined,true);});
    on('remote-files',()=>{show($('open-options'),false);return browse();});
    document.addEventListener('click',e=>{if(!e.target.closest('#remote-location'))showMenu(false);});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')showMenu(false);});
    const token=switchId;return call('summary').then(data=>{if(token===switchId)setState(data);}).catch(e=>toast(displayError(e),5000));
  }
  return {connecting:()=>connecting,mount,mirror,readProject,saveProjectFile,visual,configure,setState,active,launchDir,browse,pick,file,structures,getStructure,scan,saveInput,follow,stop,validFile,
    scheduler,root,revision:()=>revision,name:()=>name(active()),terminal:()=>TerminalDock.create('ssh',source?.remoteId===active()?.id&&source?.remoteDir||lastPath||root())};
})();
