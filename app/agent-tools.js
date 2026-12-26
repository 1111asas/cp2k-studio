'use strict';
const commandGrammar=typeof module==='object'&&module.exports?require('../domain/commands20.js'):CPCommands;
const studioViewNames={project:'工程',jobs:'任务',overview:'综合视图',structure:'结构与轨迹',output:'曲线与日志',tables:'数据表',input:'计算设置',modeling:'建模',workflow:'工作流',science:'专业分析',settings:'设置'};
const studioAnalyses={rdf:'径向分布函数',distance:'原子距离',angle:'键角',coordination:'配位数',distribution:'距离分布'};
const studioActions={studio_command:'工作台指令',studio_show_current:'检测并显示当前计算',studio_attach:'接入检测结果',studio_status:'读取计算摘要',
  studio_view:'切换视图',studio_curve:'显示计算曲线',studio_selection:'查看已选原子',studio_select:'选择原子',studio_model:'调整模型显示',studio_frame:'跳转轨迹帧',
  studio_analysis:'打开轨迹分析',studio_identify_folder:'选择计算目录'};

// Shared by the composer and parser. Only complete, explicit @ commands can control the UI.
const studioCommands=[
  ['轨迹|结构|trajectory','打开结构与轨迹','view',{view:'structure'}],
  ['计算|检测|当前计算|scan','检测并接入后台计算','show_current'],
  ['进度|状态|摘要|status','读取计算摘要','status'],
  ['日志|曲线|输出|log','打开曲线与日志','view',{view:'output'}],
  ['概览|综合视图|overview','打开综合视图','view',{view:'overview'}],
  ['接入|attach','按检测编号接入任务','attach',null,'2'],
  ['帧|frame','定位到指定帧','frame',null,'5'],
  ['选中|选择|select','按编号选择原子','select',null,'3 5'],
  ['已选|选择信息','查看已选原子','selection'],
  ['目录|文件夹|folder','识别计算文件夹','identify_folder'],
  ['任务|作业|jobs','打开任务列表','view',{view:'jobs'}],
  ['数据表|表格|table','打开数据表','view',{view:'tables'}],
  ['工程|project','打开工程页','view',{view:'project'}],
  ['计算设置|输入参数|输入|input','打开计算设置','view',{view:'input'}],
  ...[
    ['优化能量|optEnergy','optEnergy'],['优化用时|optSeconds','optSeconds'],
    ['最大力|maxForce','maxForce'],['均方根力|rmsForce','rmsForce'],['最大位移|maxDisplacement','maxDisplacement'],['均方根位移|rmsDisplacement','rmsDisplacement'],
    ['最大力阈值|maxForceLimit','maxForceLimit'],['均方根力阈值|rmsForceLimit','rmsForceLimit'],
    ['最大位移阈值|maxDisplacementLimit','maxDisplacementLimit'],['均方根位移阈值|rmsDisplacementLimit','rmsDisplacementLimit'],
    ['残差|收敛|residual','residual'],['能量|势能|energy','energy'],['温度|temperature','temperature'],
    ['动能|kineticEnergy','kineticEnergy'],['总能量|totalEnergy','totalEnergy'],['守恒量|conservedEnergy','conservedEnergy'],
    ['模拟时间|timeFs','timeFs'],['能量漂移|energyDrift','energyDrift'],['压力|pressure','pressure'],['晶胞体积|cellVolume','cellVolume'],
    ['SCF','scf'],['SCF能量|scfEnergy','scfEnergy'],['SCF能量变化|scfDelta','scfDelta'],['SCF用时|scfSeconds','scfSeconds'],
    ['单步用时|耗时|secondsPerStep','secondsPerStep']
  ].map(([keys,quantity])=>[keys,'显示计算曲线','curve',{quantity}]),
  ...[
    ['RDF|径向分布|径向分布函数','rdf'],['距离|原子距离|distance','distance'],['键角|angle','angle'],
    ['配位数|coordination','coordination'],['距离分布|distribution','distribution']
  ].map(([keys,analysis])=>[keys,studioAnalyses[analysis]+'分析','analysis',{analysis}]),
  ...[
    ['只看选中|仅显示选中','isolate','仅显示已选原子'],['隐藏选中','hide','隐藏已选原子'],
    ['显示全部|显示全部原子','show_all','显示全部原子'],['盒子|晶胞|显示盒子|显示晶胞','box_on','显示晶胞边框'],
    ['隐藏盒子|隐藏晶胞','box_off','隐藏晶胞边框'],['恢复颜色','reset_colors','恢复原子默认颜色'],
    ['红色','red','选中原子改为红色'],['绿色','green','选中原子改为绿色'],
    ['蓝色','blue','选中原子改为蓝色'],['橙色','amber','选中原子改为橙色']
  ].map(([keys,operation,description])=>[keys,description,'model',{operation}])
].map(([keys,description,name,args,example])=>({keys:keys.split('|'),description,name:'studio_'+name,args,example}));

studioCommands.push(...commandGrammar.examples.map(([key,description,example])=>({keys:[key],name:'studio_command',description,example})));
function studioIntent(text){
  if(typeof text!=='string'||/[\r\n\u2028\u2029]/.test(text))return;
  if(commandGrammar.parse(text))return {name:'studio_command',args:{command:text.trim()}};
  let t=text.normalize('NFKC').trim().toLowerCase();
  if(!t.startsWith('@')||t.length>4096||/[\r\n]/.test(t))return;
  if(/^@(?:请)?(?:帮我)?(?:在(?:软件|studio)(?:里|中)?)?(?:检测并显示|显示|检测)(?:当前|正在运行的)计算[。.]?$/.test(t))return {name:'studio_show_current',args:{}};
  t=t.replace(/^@第 *(\d+) *帧$/,'@帧 $1').replace(/^@接入 *第 *(\d+) *项$/,'@接入 $1');
  const [key,...rest]=t.slice(1).split(/[ \t]+/);
  const cmd=studioCommands.find(c=>c.keys.some(k=>k.toLowerCase()===key));
  if(!cmd||cmd.name==='studio_command')return;
  const {name,args,example}=cmd;
  if(!example)return rest.length?undefined:{name,args:{...args}};
  const raw=rest.join(' ');
  if(!/^\d+(?:(?: *[,、] *| +)\d+)*$/.test(raw))return;
  const ids=raw.split(/[ ,、]+/).map(Number);
  if(ids.length>256||ids.some(n=>n<1||n>1e9))return;
  if(name==='studio_select')return {name,args:{atoms:ids}};
  if(ids.length!==1)return;
  return {name,args:name==='studio_frame'?{frame:ids[0]}:{number:ids[0]}};
}
function studioPlan(text){
  if(typeof text!=='string'||/[\r\n\u2028\u2029]/.test(text))return [];
  const line=text.trim();
  if(!/^[@＠]/.test(line)||line.length>4096)return [];
  const parts=line.normalize('NFKC').split(/(?:[,;。]\s*|\s+)(?=@)/);
  if(parts.length>5)return [];
  const plan=parts.map(studioIntent);
  return plan.every(Boolean)?plan:[];
}
function studioSnapshot(){
  const values={};
  if(snap.geometryStatus){
    values.geometryStatus=snap.geometryStatus;values.programStatus=snap.status;values.scfConverged=snap.scfConverged;
    if(source?.taskStatus)values.taskStatus=source.taskStatus;
    for(const key of ['optEnergy','optSeconds','maxForce','rmsForce','maxDisplacement','rmsDisplacement','maxForceLimit','rmsForceLimit','maxDisplacementLimit','rmsDisplacementLimit'])
      if(snap[key]!=null)values[key]=snap[key];
  }
  for(const key of ['runType','step','completed','total','startStep','etaSeconds','energyLabel','residualLabel','residualKind','scfIteration','scfConverged','scfConvergence',...Object.keys(quantities)]){
    if(snap[key]!=null)values[key]=snap[key];
  }
  const state=source?.disconnected?'已断开':source?.unavailable?'日志暂不可用':source?.catchingUp?'正在读取日志':states[snap.status]||'等待数据';
  let message=source?.file||source?.example?summary():'尚未接入计算。';
  if(source?.disconnected||source?.unavailable||source?.catchingUp)message=state+'。'+message;
  return {message,view:page,example:!!source?.example,state,values};
}
function studioSelection(){
  const scene=window.modelScene?.(),list=scene?.indices||[];
  const atoms=list.slice(0,256).map(i=>({number:i+1,element:scene.symbols?.[i]||''}));
  const first=atoms.slice(0,30).map(a=>a.element+' '+a.number);
  return {message:list.length?'已选 '+list.length+' 个原子，'+first.join('、')+(list.length>first.length?'…':'。'):'当前没有选中原子。',count:list.length,atoms};
}
async function performStudioAction({name,args}){
  if(document.querySelector('dialog[open]')&&!['studio_status','studio_selection'].includes(name))throw Error('请先处理 Studio 里打开的对话框。');
  if(name==='studio_command'){
    const intent=studioIntent(args.command);
    if(!intent)throw Error('请输入完整的 @ 指令。');
    if(intent.name!=='studio_command')return performStudioAction(intent);
    return executeStudioCommand(commandGrammar.parse(args.command));
  }
  if(name==='studio_status')return studioSnapshot();
  if(name==='studio_selection')return studioSelection();
  if(name==='studio_show_current'){
    if(api.browserPreview)throw Error('要检测正在运行的进程，请在桌面版打开这一功能。');
    if(detecting)throw Error('正在检测计算，请稍后再试。');
    await detectComputations();
    if(!scanResult)throw Error('检测未完成，请在任务页查看提示。');
    const {main,workers}=scanCounts(scanResult.jobs);
    const jobs=scanResult.jobs.map((j,i)=>({number:i+1,title:scanLabel(j).split(/[\\/]/).at(-1).slice(0,96),location:j.location,processes:j.isSlurm?null:j.pids.length,cpus:j.cpus,canAttach:j.automatic,auxiliary:!!j.shellMode,runType:j.logs[0]?.runType}));
    const joined=jobs.length===1&&!workers&&page==='overview'&&!source?.disconnected&&source?.detected?.pidKey===detectedPids(scanResult.jobs[0])&&scanResult.jobs[0].logs.some(l=>l.file===source?.file);
    const note=scanResult.warnings.length?' 部分进程信息不可用，可在任务页查看。':'';
    let message=joined?'已接入 '+jobs[0].title+' · '+jobs[0].location:
      !jobs.length?'未发现可访问的后台计算。可选择计算目录或手动打开日志。':
      '检测到 '+main+' 项主计算'+(workers?'，另有 '+workers+' 项辅助计算（CP2K Shell，单独列出）':'')+'。请在任务页选择。';
    if(!joined&&jobs.length)message+='\n'+jobs.slice(0,20).map(j=>j.number+'. '+(j.auxiliary?'[辅助] ':'')+j.title+' · '+[j.runType,j.location,j.processes&&j.processes+' 进程',j.canAttach?'可接入':'手选日志'].filter(Boolean).join(' · ')).join('\n');
    return {message:message+note,jobs:jobs.slice(0,100),mainCount:main,auxiliaryCount:workers,attached:joined};
  }
  if(name==='studio_attach'){
    const job=scanResult?.jobs[args.number-1];
    if(!job||detecting)throw Error('请先检测计算，再使用任务列表中对应的编号。');
    if(!job.automatic||!job.logs[0]?.verified)throw Error('输出文件需要手动确认，请在任务页选择日志。');
    await connectDetected(job,job.logs[0]);
    if(source?.disconnected||source?.file!==job.logs[0].file||source?.detected?.pidKey!==detectedPids(job))
      throw Error('工作区已更改，请重新选择要接入的任务。');
    return {message:'已接入第 '+args.number+' 项计算，正在读取输出。'};
  }
  if(name==='studio_view'){
    if(!Object.hasOwn(studioViewNames,args.view))throw Error('该视图不存在。');
    if(args.view==='input'&&source?.detected){
      if(!taskBinding())throw Error('未匹配到本次计算的输入，已保留编辑草稿。');
      toggleTaskInput(true);
    }
    go(args.view);return {message:'已打开「'+studioViewNames[args.view]+'」。'};
  }
  if(name==='studio_curve'){
    let key=args.quantity;
    if(page==='project'&&!liveScene&&!project.files.length&&!source?.file&&exampleCache?.sample?.series?.[key]?.length)
      await loadSample(previewFrame);
    if(key==='scf'&&snap.residualKind==='scf')key='residual';
    if(!Object.hasOwn(quantities,key)||!snap.series?.[key]?.length)throw Error('当前输出没有这条曲线的数据。请先载入包含相应记录的文件。');
    go('output');CPPlots.choose(key);
    return {message:'已显示「'+label(key)+'」，共 '+snap.series[key].length+' 个数据点。'};
  }
  if(name==='studio_frame'){
    const preview=page==='project'&&!liveScene;
    const count=preview?previewMeta?.frames:trajectory?.frames;
    if(!count||args.frame<1||args.frame>count)throw Error(count?'帧编号范围为 1 至 '+count+'。':'请先打开一条轨迹。');
    if(preview){pausePreview();seekPreview(args.frame-1);}
    else{pause();go('structure');setFrame(args.frame-1);}
    return {message:'已定位到第 '+args.frame+' 帧，共 '+count+' 帧。'};
  }
  if(name==='studio_model'){
    const v=window.modelViewer?.(),s=v?.getScene();
    if(!s)throw Error('请先打开一个模型。');
    if(!['project','overview','structure','modeling'].includes(page))go('structure');
    const op=args.operation,colors={red:'#e85a54',blue:'#5a9ee8',green:'#63ba85',amber:'#f2af58'};
    if((op==='hide'||op==='isolate'||Object.hasOwn(colors,op))&&!s.indices.length)throw Error('请先选中原子。');
    if(op==='show_all')v.showAll();
    else if(op==='hide')v.hideSelected();
    else if(op==='isolate')v.showOnlySelected();
    else if(op==='box_on'||op==='box_off')v.setCell({showBox:op==='box_on'});
    else if(op==='reset_colors')v.resetColors();
    else if(Object.hasOwn(colors,op))v.setColor(colors[op]);
    else throw Error('未识别的显示操作。');
    return {message:({show_all:'已显示全部原子。',hide:'已隐藏选中的原子。',isolate:'当前只显示选中的原子。',box_on:'已显示晶胞边框。',box_off:'已隐藏晶胞边框。',reset_colors:'已恢复原子默认颜色。'})[op]||'已更新选中原子的颜色。'};
  }
  if(name==='studio_select'){
    if(page!=='project'&&page!=='modeling'&&!trajectory)throw Error('请先打开结构或轨迹。');
    if(!['project','overview','structure','modeling'].includes(page))go('structure');
    const scene=window.modelScene?.(),model=window.modelViewer?.()||(page==='project'?sceneViewer():view);
    if(!model?.selectAtoms||!scene?.symbols?.length)throw Error('当前视图没有可选模型。');
    if(args.atoms.some(i=>i>scene.symbols.length||i<1))throw Error('原子编号范围为 1 至 '+scene.symbols.length+'。');
    model.selectAtoms([...new Set(args.atoms.map(i=>i-1))]);return studioSelection();
  }
  if(name==='studio_analysis'){
    if(!Object.hasOwn(studioAnalyses,args.analysis)||typeof openTrajectoryAnalysis!=='function')throw Error('当前版本未提供这项分析。');
    if(!trajectory&&page!=='project')throw Error('请先打开轨迹。');
    await openTrajectoryAnalysis(args.analysis);
    if(page!=='science'||!$('ta-form')||$('ta-mode')?.value!==args.analysis||$('science-traj')?.classList.contains('hide'))
      throw Error('请载入适合这项分析的轨迹，并按界面提示选择原子。');
    return {message:'已打开「'+studioAnalyses[args.analysis]+'」，请核对分析范围。'};
  }
  if(name==='studio_identify_folder'){
    if(api.browserPreview||typeof identifyFolder!=='function')throw Error('识别计算目录需要桌面版。');
    wrap(identifyFolder)();return {message:'请在弹出的窗口中选择计算目录，Studio 会匹配输入、日志和轨迹。'};
  }
  throw Error('此操作未开放。');
}
function runStudioAction(action,command){
  return api.browserPreview?performStudioAction(action):api.agentAction(action.name,{...action.args,command});
}
async function routeStudioRequest(text){
  const plan=studioPlan(text);
  if(!plan.length)return false;
  $('question').value='';
  addMessage('user',text);
  const answer=addMessage('assistant','正在操作工作台…');
  answer.parentElement.querySelector('b').textContent='Studio · 本机操作';
  const session=chatSession;waiting=true;sendState(true);
  let failed=false;
  try{
    const completed=[];
    for(const [i,action] of plan.entries()){
      if(session!==chatSession)break;
      const command=text.trim().normalize('NFKC').split(/(?:[,;。]\s*|\s+)(?=@)/)[i];
      const result=await runStudioAction(action,command);
      completed.push(result.message);
      answer.textContent=completed.join('\n');
      if((action.name==='studio_show_current'&&!result.attached&&plan[i+1]?.name!=='studio_attach')||
         action.name==='studio_identify_folder'||action.name==='studio_analysis'||document.querySelector('dialog[open]'))break;
    }
  }catch(e){failed=true;answer.textContent=(answer.textContent==='正在操作工作台…'?'':answer.textContent+'\n')+displayError(e);}
  finally{
    if(chatSession===session){
      const reply=answer.textContent;
      await saveChatTurn(session,text,reply,answer,true,docIdentity(),failed);
      if(chatSession===session){waiting=false;sendState(false);$('conversation').scrollTop=$('conversation').scrollHeight;}
    }
  }
  return !failed;
}
function mountAgentTools(){
  mountMentionMenu();
  const requests=new Map();
  if(!isPanel)api.listen?.(async data=>{
    if(data.type==='studio-agent-cancel'){requests.get(data.id)?.abort();return;}
    if(data.type!=='studio-agent')return;
    const controller=new AbortController();
    requests.set(data.id,controller);
    try{
      const result=data.preset?await performStudioAction(data):await window.StudioAPI.dispatch(data.name,data.args,data.origin,
        {workflowContext:data.workflowContext,signal:controller.signal});
      await api.agentResult(data.id,result);
    }catch(e){await api.agentResult(data.id,null,displayError(e));}
    finally{requests.delete(data.id);}
  });
  const top=document.querySelector('.ai-head .row.narrow');
  if(!top)return;
  const b=document.createElement('button');
  b.className='icon';b.id='studio-tools';b.title='工作台操作与外部智能体';b.innerHTML=icon('plug');
  top.prepend(b);
  b.onclick=()=>modal('工作台操作','<div class="agent-shortcuts">'+
    ['@计算','@进度','@目录','@已选','@残差','@RDF','@可用参数','@时间轴','@诊断','@原子分组','@科研绘图','@论文图'].map(t=>'<button class="btn" data-tool-request="'+t+'">'+t+'</button>').join('')+'</div><p class="note">输入 @ 选择工作台指令，发送后在本机执行。</p>',
    [['关闭'],['连接外部智能体',()=>{if(isPanel){api.broadcast({type:'open-agent-settings'});return;}settingsTab='agents';go('settings');},true]]);
  $('dialog-body').addEventListener('click',wrap(async e=>{
    const request=e.target.closest('[data-tool-request]')?.dataset.toolRequest;
    if(!request)return;
    $('dialog').close();if(!waiting)await ask(request);
  }));
  if(!isPanel)api.listen?.(data=>{if(data.type==='open-agent-settings'){settingsTab='agents';go('settings');}});
  $('question').placeholder='输入消息…';
}
async function renderAgentSettings(){
  const target=$('setting-fields');
  if(api.browserPreview){target.innerHTML='<p class="note">请在桌面版连接外部智能体。网页预览可使用部分本地视图操作。</p>';return;}
  target.innerHTML='<div class="note">正在读取本机连接状态…</div>';
  try{
    const info=await api.agentStatus();
    if(settingsTab!=='agents')return;
    target.innerHTML=`<section class="agent-config">
      <h2 class="section-title">内置助手</h2>
      <p>对话可直接调用工作台工具。操作权限在输入框下方设置。</p>
      <h2 class="section-title">外部智能体 · MCP</h2>
      <div class="agent-state"><b>${info.enabled?'本机连接已启用':'本机连接已关闭'}</b><span>${info.lastCall?'最近调用 '+esc(info.lastCall.name)+' · '+new Date(info.lastCall.time).toLocaleTimeString():'尚无调用'}</span>
        <button class="btn" id="agent-toggle">${info.enabled?'关闭连接':'启用连接'}</button>
        <button class="btn" id="agent-test" ${info.enabled?'':'disabled'}>测试连接</button></div>
      <p>连接后可用自然语言操作当前工作台，权限与内置助手分开设置。</p>
      <div id="agent-clients">${info.clients.map(client=>`<div class="agent-client">
        <div><b>${esc(client.label)}</b><code>${esc(client.file)}</code></div>
        <button class="btn" data-install="${client.key}">${icon('plug')}连接</button>
        <button class="btn" data-copy-agent="${client.key}">复制配置</button>
        <button class="link" data-remove-agent="${client.key}">移除</button>
      </div>`).join('')}</div>
      <p>点击“连接”写入或更新工作台条目，保留原有设置并在同目录备份。手动合并时先启用连接。配置后重启客户端或刷新 MCP 列表，使用时保持 Studio 开启。移动便携版后重新连接。</p>
      <div role="status" class="note" id="agent-feedback"></div></section>`;
    window.StudioChat?.permissions("mcp",target.querySelector(".agent-state"));
    const report=(txt,err=false)=>{const el=$('agent-feedback');if(el){el.textContent=txt;el.className=err?'flash error':'flash ok';}};
    const apply=async(action,key)=>{
      try{
        const r=await api.agentConfigure(action,key);
        if(action==='test'){await renderAgentSettings();return report('已通过本机通道读取当前视图。'+r.message);}
        await renderAgentSettings();
        report(({install:'已写入配置。请刷新客户端的 MCP 列表或重启客户端。',remove:'已移除这个客户端中的 Studio 条目。',disable:'已关闭本机连接，客户端配置保留。',enable:'本机连接已启用。'})[action]);
      }catch(e){report(displayError(e),true);}
    };
    on('agent-toggle',()=>apply(info.enabled?'disable':'enable'));
    on('agent-test',()=>apply('test'));
    for(const el of all('[data-install]'))el.onclick=wrap(async()=>{
      el.disabled=true;try{await apply('install',el.dataset.install);}finally{el.disabled=false;}
    });
    for(const el of all('[data-copy-agent]'))el.onclick=wrap(async()=>{
      const c=info.clients.find(c=>c.key===el.dataset.copyAgent);
      await navigator.clipboard.writeText(c.snippet);report('已复制 '+c.label+' 的 Studio 配置。');
    });
    for(const el of all('[data-remove-agent]'))el.onclick=()=>modal('移除连接','从该客户端的用户配置中移除 Studio 的 MCP 条目？',[['取消'],['移除',()=>apply('remove',el.dataset.removeAgent),true]]);
    icons();
  }catch(e){target.textContent=displayError(e);}
}
if(typeof module==='object'&&module.exports)module.exports={studioIntent,studioPlan,curveKeys:studioCommands.filter(c=>c.name==='studio_curve').map(c=>c.args.quantity)};
