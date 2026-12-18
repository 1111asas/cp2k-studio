'use strict';
window.StudioTasks=(()=>{
  const root=document.createElement('section');
  root.id='workflow';root.className='page hide';$('main').append(root);
  const key='studio.workflow.v1',cardsKey='studio.workflow.cards.v1',statusNames={running:'运行中',waiting:'等待计算',paused:'已暂停',ready:'就绪',done:'已完成',failed:'失败',stopped:'已停止',skipped:'已跳过'};
  const labels={structure_create:'新建结构',structure_get:'读取结构',structure_edit:'编辑结构',structure_import:'导入结构',structure_check:'检查几何',structure_draft:'生成计算输入',structure_export:'导出结构',structure_history:'模型历史',input_get:'读取草稿',input_set:'修改草稿',input_undo:'撤销草稿',preflight:'运行前检查',launch:'提交计算',jobs:'任务列表',data:'读取数据',available:'指标与分组',extreme:'定位极值',rdf:'径向分布',plot:'绘图',group:'原子分组',project:'当前工程',appearance:'外观',viewer:'三维视图',status:'计算进度',preferences:'读取偏好',import:'导入文件',file:'文件操作',inspect:'工作台状态',remote:'服务器操作',frame:'定位帧',view:'切换视图',curve:'显示曲线',science:'专业分析',show_current:'检测计算',terminals:'终端列表',terminal_read:'读取终端',terminal_open:'打开终端',select:'选择原子',model:'可见性与颜色',selection:'读取选区',events:'操作记录',configure:'运行设置',identify_folder:'识别工程',attach:'接入作业',stop_job:'停止作业',terminal_write:'终端输入',analysis:'分析设置',keywords:'查询关键词',keyword_set:'设置关键词',layout:'窗口布局',trajectory:'轨迹统计',timeline:'时间轴',project_save:'保存工程',render_save:'导出渲染图'};
  const label=name=>labels[name?.slice(7)]||name||'未知操作';
  const templates=[
    ['输入检查',[{name:'studio_input_get',args:{}},{name:'studio_preflight',args:{}}]],
    ['结构检查与导出',[{name:'studio_structure_check',args:{}},{name:'studio_structure_export',args:{format:'extxyz'}}]],
    ['单点能准备',[{name:'studio_structure_check',args:{}},{name:'studio_structure_draft',args:{runType:'ENERGY',apply:true}},{name:'studio_input_get',args:{}}]],
    ['轨迹统计',[{name:'studio_available',args:{}},{name:'studio_data',args:{kind:'analysis'}}]]
  ];
  let catalog=[],steps=structuredClone(templates[0][1]),rows=[],chosen=0,cancel=false,pause=false,busy=false,phase='ready',error='',runId='',lastFile='',loaded=false,checkpoint=null,formError='';
  try{const saved=JSON.parse(localStorage.getItem(key));if(saved?.steps?.length){steps=saved.steps;rows=saved.rows||[];lastFile=saved.file||'';phase=saved.busy?'stopped':saved.phase||phase;if(saved.busy)error='上次执行已中断。已提交的任务可在任务页查看。';}}catch{}
  function persist(){
    try{localStorage.setItem(key,JSON.stringify({steps,rows,phase,busy,file:lastFile}));}catch{toast('工作流过大，请导出到文件。');}
  }
  async function init(){
    if(!loaded){catalog=await api.automationCatalog();loaded=true;}
    return catalog;
  }
  function canResume(){
    return !!(!busy&&checkpoint&&checkpoint.retrySafe!==false&&
      (phase==='failed'||phase==='stopped'&&checkpoint.pendingJob));
  }
  function summary(){return {runId,phase,busy,paused:pause,error,rows,stepCount:steps.length,lastFile,
    pendingJobId:checkpoint?.pendingJob?.result?.jobId,canResume:canResume()};}
  function sameWorkspace(context){
    return context.workspace===CPWorkflow.workspace(project)&&context.server===StudioRemote.active()?.id;
  }
  function assertActive(context){
    if(!context)return;
    if(!busy||cancel||runId!==context.runId)throw Error('工作流已停止。');
    if(!sameWorkspace(context)||context.revision!==StudioRemote.revision?.())
      throw Error('工作区已切换，后续步骤已暂停。');
  }
  function progress(i,state,value){
    const text=value===undefined?'':JSON.stringify(value,null,2)?.slice(0,7000);
    rows[i]={name:steps[i].name,state,text};
    if(state==='waiting')lastFile=value.file;
    persist();if(page==='workflow')refresh();
  }
  function start(origin,resume=false){
    if(busy)throw Error('工作流正在执行。');
    const sequence=CPWorkflow.prepare(structuredClone(steps),catalog);
    if(resume&&!canResume())throw Error('没有可继续的工作流。');
    if(!resume&&checkpoint?.pendingJob)throw Error('上次计算已提交，请继续跟踪该作业，避免重复提交。');
    if(resume&&!sameWorkspace(checkpoint))throw Error('请返回原工程和计算位置后继续。');
    const activeCheckpoint=resume?checkpoint:{next:0,data:Object.create(null),states:Object.create(null),
      workspace:CPWorkflow.workspace(project),server:StudioRemote.active()?.id};
    checkpoint=activeCheckpoint;
    if(!resume){rows=[];lastFile='';}
    busy=true;pause=cancel=false;error='';formError='';phase='running';runId=crypto.randomUUID();persist();refresh();
    const context={runId,workspace:activeCheckpoint.workspace,server:activeCheckpoint.server,revision:StudioRemote.revision?.()};
    setTimeout(async()=>{
      let current=activeCheckpoint.next||0;
      try{
        await CPWorkflow.execute(sequence,(name,args)=>{
          assertActive(context);
          return api.workflowAction(name,args,origin,context);
        },{checkpoint:activeCheckpoint,canRetry:name=>name!=='studio_launch'&&name!=='studio_stop_job',cancel:()=>cancel,pause:()=>pause,progress:(i,...rest)=>{current=i;progress(i,...rest);}});
        phase=cancel?'stopped':'done';
        if(phase==='done')checkpoint=null;
      }catch(e){
        error=displayError(e);phase=cancel?'stopped':'failed';progress(current,phase,error);
      }finally{busy=pause=false;persist();refresh();toast('工作流 · '+statusNames[phase]+(error?' · '+error:''));}
    },0);
    return {runId,phase};
  }
  async function invoke(name,args,origin){
    await init();
    if(name==='studio_workflow_status')return summary();
    if(name==='studio_workflow_stop'){cancel=true;pause=false;return summary();}
    if(name==='studio_workflow_run')return start(origin,args.resume===true);
    if(args.operation==='get')return {steps,...summary()};
    const next=CPWorkflow.prepare(args.steps||steps,catalog);
    if(args.operation==='check')return {valid:true,count:next.length};
    if(busy)throw Error('请先停止工作流。');
    steps=next;chosen=0;rows=[];phase='ready';error='';formError='';checkpoint=null;persist();refresh();return {steps};
  }
  function update(){
    rows=[];phase='ready';error='';formError='';checkpoint=null;persist();refresh();
  }
  function select(i){chosen=i;formError='';refresh();}
  function setErr(msg){
    formError=msg||'';
    const box=$('wf-err');
    if(!box)return;
    box.textContent=formError;
    box.hidden=!formError;
  }
  function renderForm(s){
    const box=$('wf-form');if(!box)return;
    const spec=catalog.find(t=>t.name===s.name);
    const props=Object.entries(spec?.inputSchema?.properties||{}).filter(([k])=>k!=='workspaceId');
    const req=new Set(spec?.inputSchema?.required||[]);
    if(!props.length){
      box.innerHTML='<div class="wf-form-empty">此操作无需额外参数，可直接加入流程运行。</div>';
      return;
    }
    box.innerHTML=props.map(([k,rule])=>{
      const title=CPWorkflow.title(k);
      const val=s.args&&Object.hasOwn(s.args,k)?s.args[k]:undefined;
      const isReq=req.has(k);
      const wide=rule.type==='object'||(rule.type==='array'&&rule.items?.type==='object')||rule.type==='string'&&/text|patch|content|query|path/i.test(k);
      let ctrl='';
      if(Array.isArray(rule.enum)){
        const opts=(isReq?[]:[['','— 不设置 —']]).concat(rule.enum.map(v=>[String(v),String(v)]));
        ctrl='<select data-edit data-wf-field="'+esc(k)+'">'+opts.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(val??'')===v?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';
      }else if(rule.type==='boolean'){
        const cur=val===true?'true':val===false?'false':typeof val==='string'?val:'';
        ctrl='<select data-edit data-wf-field="'+esc(k)+'"><option value=""'+(cur===''?' selected':'')+'>— 不设置 —</option><option value="true"'+(cur==='true'?' selected':'')+'>是 (true)</option><option value="false"'+(cur==='false'?' selected':'')+'>否 (false)</option></select>';
      }else if(rule.type==='object'||rule.type==='array'){
        const text=CPWorkflow.formatField(rule,val);
        const hint=rule.type==='array'&&['number','integer'].includes(rule.items?.type)?'例如：1, 2 或 {{step1.ids}}':rule.type==='array'&&rule.items?.type==='string'?'每行一项或输入 JSON 数组':'JSON 格式或 {{上游结果}}';
        ctrl='<textarea data-edit rows="2" data-wf-field="'+esc(k)+'" placeholder="'+esc(hint)+'">'+esc(text)+'</textarea>';
      }else{
        const text=CPWorkflow.formatField(rule,val);
        const hint=rule.type==='number'||rule.type==='integer'?'数值或 {{variable}}':'输入内容或 {{variable}}';
        ctrl='<input data-edit type="text" data-wf-field="'+esc(k)+'" value="'+esc(text)+'" placeholder="'+esc(hint)+'">';
      }
      return '<div class="wf-field'+(wide?' wf-wide':'')+'"><div class="wf-field-head"><span>'+esc(title)+'</span>'+(isReq?'<em class="wf-req">必填</em>':'')+'</div>'+ctrl+'</div>';
    }).join('');
    for(const el of box.querySelectorAll('[data-wf-field]')){
      el.onchange=()=>{
        if(busy)return;
        const k=el.dataset.wfField,rule=spec.inputSchema.properties[k];
        try{
          const next=CPWorkflow.readField(rule,el.value,k);
          s.args=s.args||{};
          if(next===undefined){
            if(req.has(k))throw Error(CPWorkflow.title(k)+' · 为必填项');
            delete s.args[k];
          }else s.args[k]=next;
          setErr('');
          $('wf-params').value=JSON.stringify(s.args,null,2);
          persist();
        }catch(e){
          setErr(displayError(e));
        }
      };
    }
  }
  function refresh(){
    if(!$('wf-list')||page!=='workflow')return;
    const s=steps[chosen]||steps[0];if(!s)return;
    const done=rows.filter(r=>r?.state==='done').length;
    const activePhase=pause?'paused':phase;
    $('wf-state').textContent=statusNames[activePhase]+' · '+done+' / '+steps.length;
    if($('wf-sum-state'))$('wf-sum-state').textContent=statusNames[activePhase];
    if($('wf-sum-card'))$('wf-sum-card').dataset.phase=activePhase;
    if($('wf-sum-progress'))$('wf-sum-progress').textContent=done+' / '+steps.length;
    if($('wf-sum-meter'))$('wf-sum-meter').style.width=(steps.length?Math.round(done*100/steps.length):0)+'%';
    if($('wf-sum-op'))$('wf-sum-op').textContent=label(s.name);
    if($('wf-sum-opname'))$('wf-sum-opname').textContent=s.name;
    $('wf-list').innerHTML=steps.map((t,i)=>{
      const st=rows[i]?.state||'';
      return '<button class="wf-row '+(i===chosen?'current':'')+'" draggable="true" data-wf="'+i+'"><span>'+String(i+1).padStart(2,'0')+'</span><b>'+esc(label(t.name))+'</b>'+(st?'<small class="wf-badge state-'+esc(st)+'">'+esc(statusNames[st]||st)+'</small>':'')+'</button>';
    }).join('');
    let dragStep=-1;
    $('wf-list').querySelectorAll('button').forEach(b=>{
      const i=+b.dataset.wf;
      b.onclick=()=>select(i);
      b.ondragstart=e=>{dragStep=i;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move';};
      b.ondragend=()=>{dragStep=-1;b.classList.remove('wf-drag-over');};
      b.ondragover=e=>{if(dragStep>=0&&dragStep!==i){e.preventDefault();b.classList.add('wf-drag-over');}};
      b.ondragleave=()=>b.classList.remove('wf-drag-over');
      b.ondrop=e=>{if(dragStep<0||dragStep===i||busy)return;e.preventDefault();const [moved]=steps.splice(dragStep,1);steps.splice(i,0,moved);chosen=i;dragStep=-1;update();};
    });
    $('wf-op').value=s.name;
    $('wf-doc').textContent=catalog.find(t=>t.name===s.name)?.description||'';
    renderForm(s);
    $('wf-params').value=JSON.stringify(s.args||{},null,2);
    $('wf-values').value=s.values?JSON.stringify(s.values):'';
    $('wf-condition').value=s.when?JSON.stringify(s.when):'';
    $('wf-response').textContent=rows[chosen]?.text||error||'';
    setErr(formError);
    for(const el of root.querySelectorAll('[data-edit]'))el.disabled=busy;
    $('wf-pause').disabled=$('wf-stop').disabled=!busy;
    $('wf-pause').textContent=pause?'继续':'暂停';
    if($('wf-resume')){
      $('wf-resume').hidden=$('wf-resume').disabled=!canResume();
      $('wf-resume').textContent=checkpoint?.pendingJob?'继续跟踪':'继续执行';
    }
  }
  function readStep(){
    if(busy)return;
    const s=steps[chosen];s.name=$('wf-op').value;
    try{
      const parsed=JSON.parse($('wf-params').value||'{}');
      if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('JSON 参数必须是对象 {}');
      s.args=parsed;
      for(const [id,k] of [['wf-values','values'],['wf-condition','when']]){
        const text=$(id).value.trim();
        if(text)s[k]=JSON.parse(text);else delete s[k];
      }
      setErr('');
      persist();
      renderForm(s);
    }catch(e){
      setErr(displayError(e));
      throw e;
    }
  }
  async function mount(){
    if(!api.automationCatalog){root.textContent='请使用桌面版工作流。';return;}
    await init();
    if($('wf-list'))return refresh();
    const button=(id,title,primary=false,edit=true)=>'<button class="btn'+(primary?' primary':'')+'" id="wf-'+id+'" '+(edit?'data-edit':'')+'>'+title+'</button>';
    root.innerHTML='<div class="headline"><h1>工作流</h1><div class="row"><span id="wf-state"></span>'+button('open','导入')+button('save','导出')+button('pause','暂停',false,false)+button('stop','停止',false,false)+button('resume','从失败处继续',false,false)+button('run','运行',true)+'</div></div>'+
      '<div class="wf-summary">'+
        '<div class="wf-kpi" id="wf-sum-card" data-phase="ready"><span class="wf-kpi-label"><i class="wf-dot"></i>当前状态</span><strong class="wf-kpi-val" id="wf-sum-state">就绪</strong><small class="wf-kpi-sub">支持变量 {{variable}} 与条件分支</small></div>'+
        '<div class="wf-kpi wf-kpi-warm" id="wf-sum-card-progress"><span class="wf-kpi-label">步骤进度</span><strong class="wf-kpi-val" id="wf-sum-progress">0 / 0</strong><div class="wf-meter"><div id="wf-sum-meter"></div></div></div>'+
        '<div class="wf-kpi wf-kpi-cyan" id="wf-sum-card-op"><span class="wf-kpi-label">当前选中</span><strong class="wf-kpi-val" id="wf-sum-op">工作流</strong><small class="wf-kpi-sub" id="wf-sum-opname">studio_input_get</small></div>'+
      '</div>'+
      '<div class="wf-grid"><div class="card wf-sequence"><div class="row"><select data-edit id="wf-template"><option value="">模板</option>'+templates.map(([name],i)=>'<option value="'+i+'">'+name+'</option>').join('')+'</select>'+button('add','添加步骤')+'</div><div id="wf-list"></div><div class="row">'+button('up','上移')+button('down','下移')+button('remove','移除')+'</div></div>'+
      '<div class="card wf-pane"><div class="row"><h2>步骤参数</h2><span class="push"></span>'+button('check','检查流程')+'</div><select data-edit id="wf-op">'+catalog.filter(t=>!/^studio_(workflow|execute|call|windows)/.test(t.name)).map(t=>'<option value="'+t.name+'">'+esc(label(t.name))+' · '+t.name+'</option>').join('')+'</select><div class="meta" id="wf-doc"></div>'+
      '<div id="wf-err" class="wf-err" hidden></div><div id="wf-form" class="wf-form"></div>'+
      '<details class="wf-json-box"><summary>高级 JSON 参数</summary><textarea data-edit id="wf-params" aria-label="步骤参数" spellcheck="false"></textarea></details>'+
      '<div class="wf-extra"><label>批量变量<input data-edit id="wf-values" placeholder="[1, 2, 3]  →  {{variable}}"></label><label>执行条件<input data-edit id="wf-condition" placeholder=\'{"path":"step1.valid","equals":true}\'></label></div>'+
      '<h2>执行结果</h2><pre id="wf-response"></pre></div></div><input type="file" hidden id="wf-load" accept=".json">';
    for(const id of ['wf-params','wf-condition','wf-values'])$(id).onchange=()=>{try{readStep();}catch(e){toast(displayError(e));}};
    $('wf-op').onchange=()=>{
      const spec=catalog.find(t=>t.name===$('wf-op').value);
      const args=Object.fromEntries(spec.inputSchema.required.map(k=>{const r=spec.inputSchema.properties[k];return [k,r.enum?.[0]??({string:'',number:1,integer:1,array:[],object:{},boolean:false}[r.type]??null)];}));
      steps[chosen]={name:spec.name,args};update();
    };
    $('wf-template').onchange=e=>{if(e.target.value==='')return;steps=structuredClone(templates[+e.target.value][1]);chosen=0;update();e.target.value='';};
    on('wf-add',()=>{try{readStep();}catch{}steps.push({name:'studio_inspect',args:{}});chosen=steps.length-1;update();});
    on('wf-remove',()=>{if(steps.length===1)return;steps.splice(chosen,1);chosen=Math.min(chosen,steps.length-1);update();});
    for(const [id,d] of [['up',-1],['down',1]])on('wf-'+id,()=>{const next=chosen+d;if(!steps[next])return;[steps[next],steps[chosen]]=[steps[chosen],steps[next]];chosen=next;update();});
    on('wf-check',()=>{readStep();CPWorkflow.prepare(steps,catalog);toast('工作流结构检查通过。');});
    on('wf-save',()=>{readStep();return api.save('workflow.json',JSON.stringify({steps},null,2));});
    on('wf-open',()=>$('wf-load').click());
    $('wf-load').onchange=wrap(async e=>{const f=e.target.files[0];if(f){if(f.size>8000000)throw Error('工作流文件过大。');const doc=JSON.parse(await f.text());if(!Array.isArray(doc.steps))throw Error('无效的工作流。');await invoke('studio_workflow',{operation:'set',steps:doc.steps});}e.target.value='';});
    on('wf-run',()=>{readStep();start('manual',false);});
    on('wf-resume',()=>{readStep();start('manual',true);});
    on('wf-stop',()=>{cancel=true;pause=false;refresh();});
    on('wf-pause',()=>{pause=!pause;refresh();});
    const cardBox=root.querySelector('.wf-summary');
    if(cardBox&&window.StudioWorkbench){
      let cardPrefs={};try{cardPrefs=JSON.parse(localStorage.getItem(cardsKey)||'{}');}catch{}
      const applyCardPrefs=()=>{
        const order=Array.isArray(cardPrefs.order)?cardPrefs.order:[];
        for(const cid of order){const el=$(cid);if(el)cardBox.append(el);}
        for(const card of cardBox.querySelectorAll('.wf-kpi')){
          const p=cardPrefs[card.id];
          if(p&&StudioWorkbench.presets[p]){
            const [base,main,light,ink]=StudioWorkbench.presets[p];
            card.style.setProperty('--kpi-base',base);card.style.setProperty('--kpi-main',main);card.style.setProperty('--kpi-light',light);card.style.setProperty('--kpi-ink',ink);
            card.classList.add('wf-kpi-custom');
          }else{card.classList.remove('wf-kpi-custom');for(const k of ['base','main','light','ink'])card.style.removeProperty('--kpi-'+k);}
        }
      };
      let dragCard='';
      for(const card of cardBox.querySelectorAll('.wf-kpi')){
        card.draggable=true;
        card.ondragstart=e=>{dragCard=card.id;e.dataTransfer.setData('text/plain',card.id);};
        card.ondragover=e=>{if(dragCard&&dragCard!==card.id)e.preventDefault();};
        card.ondrop=e=>{if(!dragCard||dragCard===card.id)return;e.preventDefault();const src=$(dragCard);if(!src)return;const kids=[...cardBox.children];if(kids.indexOf(src)<kids.indexOf(card))card.after(src);else card.before(src);cardPrefs.order=[...cardBox.children].map(x=>x.id);try{localStorage.setItem(cardsKey,JSON.stringify(cardPrefs));}catch{}dragCard='';};
        card.oncontextmenu=e=>{e.preventDefault();const items=[['rotate-ccw','默认玻璃',()=>{delete cardPrefs[card.id];try{localStorage.setItem(cardsKey,JSON.stringify(cardPrefs));}catch{}applyCardPrefs();}],null,...Object.keys(StudioWorkbench.presets).map(name=>['palette',name,()=>{cardPrefs[card.id]=name;try{localStorage.setItem(cardsKey,JSON.stringify(cardPrefs));}catch{}applyCardPrefs();}])];StudioWorkbench.menu(e.clientX,e.clientY,items);};
      }
      applyCardPrefs();
    }
    refresh();
    requestAnimationFrame(()=>document.dispatchEvent(new Event('wb-refresh')));
  }
  return {mount,invoke,summary,assertActive};
})();
