'use strict';
// This is a data snapshot, not a screenshot or an export of the project.
function assistantStructure(){
  if(isPanel&&panelRoute==='ai')return window.detachedChatStructure??null;
  const preview=page==='project'&&!liveScene&&!project.files.length;
  const tr=preview?sampleMeta:trajectory;
  if(!tr)return null;
  const scene=(preview?samplePreview:view)?.getScene();
  if(!scene?.symbols?.length)return null;
  const elements=Object.create(null);
  for(const symbol of scene.symbols)elements[symbol]=(elements[symbol]||0)+1;
  const frame=preview?previewFrame:currentFrame;
  const selected=scene.indices.slice(0,60).map(i=>({number:i+1,element:scene.symbols[i]}));
  return {origin:preview||tr.example?'内置示例':source?.detected?.origin||'已载入结构',
    atoms:scene.symbols.length,elements,frames:tr.frames,frame:frame+1,step:tr.steps?.[frame]??null,
    periodic:scene.estimated?null:scene.periodic||'NONE',vectorsAngstrom:scene.estimated?null:scene.vectors,
    cellSource:scene.estimated?'缺少实测晶胞':scene.manualCell?'查看器设置':'文件',
    selectionGeometry:scene.indices.length<=3?CPDiagnostics.selectionGeometry(scene,(preview?samplePreview:view).getSelection()):null,
    selected,selectedCount:scene.indices.length};
}
function assistantCurves(){
  const data={};
  for(const [key,[name,unit]] of Object.entries(quantities)){
    const points=snap.series?.[key];
    if(!Array.isArray(points)||!points.length)continue;
    data[key]={name:label(key)||name,unit:key==='energy'?snap.energyUnit||unit:unit,
      count:points.length,tail:points.slice(-12).map(({x,y})=>[x,y])};
  }
  if(page==='tables'&&queryData?.data?.length){
    data.visibleTable={x:queryData.xlabel,y:queryData.ylabel,count:queryData.data.length,
      tail:queryData.data.slice(-12).map(({x,y})=>[x,y])};
  }
  return data;
}
function parameterSummary(text,origin){
  const c=CPInputs.parse(text);
  const names=['runType','solver','maxScf','epsScf','charge','uks','basis','potential','smear','addedMos','xc','cutoff'];
  if(c.runType==='MD')names.push('ensemble','steps','timestep','temperature');
  return {origin,note:'来自输入解析，未显式设置的参数可能显示编辑器默认值。',...Object.fromEntries(names.map(k=>[k,c[k]])),
    kinds:CPInputs.kinds(text).slice(0,48).map(({name,element,basis,potential})=>({name,element,basis,potential}))};
}
async function assistantParameters(){
  const detected=source?.detected;
  const actual=detected?.input||source?.input;
  const explicitDraft=page==='input'&&!taskDocument()||(!source?.file&&!source?.example&&!!(draft.dirty||draft.file));
  const parameters={};
  if(explicitDraft){
    try{parameters.draft=parameterSummary(group===rawGroup&&draft.rawChanged?$('raw').value:readDraft().text,'编辑器草稿');}
    catch{parameters.notice='当前输入草稿未解析。';}
  }
  if(taskDocument())parameters.calculation=parameterSummary(taskDocument().base,'接入时读取的任务输入');
  else if(actual){
    try{
      const file=source?.state&&!detected?await api.recent(source.file,'input'):await api.openPath({file:actual,kind:'input'});
      if(file?.text)parameters.calculation=parameterSummary(file.text,'当前任务关联的输入文件');
    }catch{parameters.notice='无法解析当前任务输入。';}
  }else if(!explicitDraft&&!detected&&draft.file&&project.files.some(f=>f.file===source?.file)&&project.files.some(f=>f.file===draft.file)){
    try{parameters.project=parameterSummary(draft.base,'同一工程的输入文件，需核对是否为本次运行所用。');}catch{}
  }
  if(!Object.keys(parameters).length)parameters.notice='当前计算未关联输入。';
  return parameters;
}
function describeStructure(s){
  if(!s)return '当前没有载入可读结构。';
  const elements=Object.entries(s.elements).map(([k,v])=>k+' '+v).join('、');
  const type=s.frames>1?'共 '+s.frames+' 帧，当前为第 '+s.frame+' 帧。':'当前有一帧结构。';
  const cell=s.vectorsAngstrom?'晶胞边长为 '+s.vectorsAngstrom.map(v=>+Math.hypot(...v).toFixed(5)).join(' × ')+' Å，周期方向为 '+s.periodic+'。':'缺少实际晶胞数据。';
  return s.origin+'有 '+s.atoms+' 个原子，'+elements+'。'+type+cell+
    (s.selectedCount?' 已选原子 '+s.selected.map(x=>x.element+x.number).join('、')+'。':'')+
    (['ENERGY','ENERGY_FORCE'].includes(snap.runType||source?.detected?.runType)?' 当前是单点计算，使用固定结构。':'');
}
function describeParameters(data){
  const c=data.draft||data.calculation||data.project;
  if(!c)return data.notice||'当前未关联输入文件。';
  const kinds=c.kinds.slice(0,10).map(k=>[k.name,k.basis,k.potential].filter(Boolean).join(' · ')).join('\n');
  return c.origin+'采用 '+c.runType+'、'+c.solver+'，MAX_SCF 为 '+c.maxScf+'，EPS_SCF 为 '+c.epsScf+'。'+
    (kinds?'\n\n'+kinds:'')+'\n\n'+c.note;
}
function turnContext(){
  const diagnostics=CPDiagnostics.collect(snap,logText,source);
  return {diagnostics,structure:assistantStructure(),curves:assistantCurves(),analysis:CPDiagnostics.statistics(snap)};
}
function localEvidenceAnswer(text,ctx){
  const analysis=CPDiagnostics.analysis(text,ctx);
  if(analysis)return analysis;
  const diagnostic=CPDiagnostics.answer(text,ctx.diagnostics);
  if(diagnostic)return diagnostic;
  if(/结构|原子|晶胞|周期|轨迹|几帧|盒子|元素|cell\b|atoms?|trajectory/i.test(text)&&!/电子结构|赝势|基组/.test(text))return describeStructure(ctx.structure);
  if(/输入|参数|设置|基组|赝势|求解器|eps_scf|max_scf/i.test(text))return describeParameters(ctx.parameters);
  if(/进度|结果|摘要|状态|时间|温度|能量|总结/i.test(text))return localReply(text);
  return '';
}
// Keep private file paths and credentials out of the compact context, including warning excerpts.
function shareableContext(ctx){
  return JSON.parse(JSON.stringify(ctx,(k,v)=>typeof v==='string'?v
    .replace(/(?:[A-Za-z]:[\\/]|\\\\|\/(?:home|root|tmp|mnt|Users|var|opt|data)\/)[^\s'"<>]*/gi,'[本机路径]')
    .replace(/\b(?:sk-[\w-]{10,}|bearer\s+\S+|(?:api[_-]?key|secret|token|password)\s*[:=]\s*\S+)/gi,'[已隐藏]')
    .slice(0,480):v));
}
function renderChatCode(el,part){
  const raw=part.slice(3,-3),language=raw.match(/^([\w+-]+)\r?\n/)?.[1]||'';
  const source=raw.replace(/^[\w+-]*\r?\n/,'').trimEnd();
  if(!source||source.length>48000){el.textContent=source;return;}
  const head=document.createElement('div');head.className='chat-code-bar';
  const type=document.createElement('small');type.textContent=language||'代码';
  const copy=document.createElement('button');copy.className='link';copy.textContent='复制';
  copy.onclick=wrap(async()=>{
    if(api.chatHistory)await api.chatHistory('copy',{text:source});
    else await navigator.clipboard.writeText(source);
    copy.textContent='已复制';setTimeout(()=>{copy.textContent='复制';},1600);
  });
  head.append(type,copy);el.append(head);
  const tokens=/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|((?:#|\/\/)[^\n]*)|(&[A-Za-z_][A-Za-z_0-9]*|\b(?:import|export|from|as|class|function|def|if|elif|else|in|for|while|return|const|let|var|async|await|raise|new|true|false|null|True|False|None)\b)|(\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
  let start=0;
  for(const m of source.matchAll(tokens)){
    el.append(document.createTextNode(source.slice(start,m.index)));
    const token=document.createElement('span');
    token.className='chat-code-'+(m[1]?'string':m[2]?'comment':m[3]?'keyword':'number');
    token.textContent=m[0];el.append(token);start=m.index+m[0].length;
  }
  el.append(document.createTextNode(source.slice(start)));
}
function renderChatText(body,text){
  body.dataset.raw=text;
  body.replaceChildren();
  // Text nodes only. Web content, HTML and links from the model cannot run in Studio.
  const parts=String(text).split(/(\x60{3}[\s\S]*?\x60{3}|\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g);
  for(const part of parts){
    if(!part)continue;
    const block=part.startsWith('\x60\x60\x60')&&part.endsWith('\x60\x60\x60');
    const bold=part.startsWith('**')&&part.endsWith('**');
    const code=part.startsWith('\x60')&&part.endsWith('\x60');
    if(!block&&!bold&&!code){body.append(document.createTextNode(part));continue;}
    const el=document.createElement(block?'pre':bold?'strong':'code');
    if(block)renderChatCode(el,part);
    else el.textContent=bold?part.slice(2,-2):part.slice(1,-1);
    body.append(el);
  }
}
function assistantLabel(body,text){
  const heading=body.parentElement.querySelector('b');
  if(heading)heading.textContent=text;
}
function unpackReply(reply){
  let proposal;
  function parse(raw){
    let obj;try{obj=JSON.parse(raw);}catch{return false;}
    if(obj?.changes&&typeof obj.changes==='object'||obj?.studioTool||obj?.tool_calls||/^read_(diagnostics|structure|parameters|curves|analysis)$/.test(obj?.name||'')){
      if(obj.changes)proposal=obj;
      return true;
    }
    return false;
  }
  let content=String(reply||'').trim();
  if(parse(content))content='';
  else content=content.replace(/\x60{3}(?:json)?\s*(\{[\s\S]*?\})\s*\x60{3}/gi,(m,raw)=>parse(raw)?'':m).trim();
  return {content,proposal};
}
function autoModeKey(){return 'studio.assistant.auto.'+settings.ai.id;}
function assistantAutoMode(){
  if(settings.ai.protocol==='local')return false;
  try{return localStorage.getItem(autoModeKey())!=='off';}catch{return false;}
}
window.addEventListener('storage',e=>{
  if(settings?.ai&&e.key===autoModeKey()){attached=assistantAutoMode();contextState();}
});
// Only a direct reference to the open task, a data query, or a follow-up can attach a snapshot.
// Page changes have a separate grammar in studioPlan. This function never dispatches actions.
function asksAboutWorkspace(text){
  if(/(?:当前|本次|本轮|这次|这一|这份|这条|这个|我的|刚才|正在|现在|刚刚|这轮|本机|此处|这组|这段|这里|选中|已选|已载入|打开的|显示的|this |current |selected |my )(?:.{0,15})(?:计算|任务|结构|结果|算例|工作台|警告|告警|体系|进度|日志|输出|轨迹|曲线|原子|帧|参数|输入|报错|收敛|残差|温度|动能|压力|晶胞体积|能量漂移|守恒量|能量|SCF|warning|error|run|job|atoms?|log|trajectory|structure|calculation|simulation)/i.test(text))return true;
  if(/(?:检查|分析|看一下|看看|解读|汇总|读取|总结|检查一下|根据|诊断|查一下|解释|识别|检测|统计|提取|比较|计算一下|监控|查看|analy[sz]e|check|show).{0,15}(?:输入|参数|日志|结果|告警|警告|轨迹|结构|曲线|进度|收敛|能量|动能|压力|晶胞体积|能量漂移|守恒量|温度|残差|任务|计算|算例|数据|warning|scf|output|log|run|trajectory|structure)/i.test(text))return true;
  if(/(?:温度.{0,10}(?:没显示|没有|不显示)|(?:怎么|为什么|为啥).{0,8}(?:没|不显示).{0,5}温度|进度|剩余时间|还[要剩]多久|跑完了?吗|哪一帧|多少[个步帧]|几帧|收敛了吗|是否收敛|hit\s+max_cache|一直提示|报错了|出错了|日志里|警告信息|原子间距|选中.{0,6}(?:距离|键长|键角)|(?:能量|温度|动能|压力|晶胞体积|能量漂移|守恒量|残差|SCF).{0,10}(?:平均|范围|最近|变化|趋势|波动|多少|稳定|正常|最高|最低)|(?:平均|最低|最高|最近).{0,8}(?:温度|能量|动能|压力|晶胞体积|能量漂移|守恒量|残差))/i.test(text))return true;
  return !!messages.at(-1)?.workbench&&/^(?:那|这|它|为啥|为什么|怎么|接着|继续|再|具体|还|哪|如何|有没|能否|到底|看到了|what about|why|how|and |explain)/i.test(text);
}
function contextState(){
  const el=$('context'),local=settings.ai.protocol==='local',cli=settings.ai.protocol==='codex';
  el.classList.toggle('attached',attached&&!local);
  el.setAttribute('aria-pressed',String(attached&&!local));
  el.querySelector('span').textContent=local?'本机读取':attached?(cli?'只读分析':'智能体'):'仅对话';
  el.title=local?'本地摘要 · 只使用当前工作台的数据。':
    attached?(cli?'本机 Codex CLI 仅提供只读分析。':'可调用已授权的 Studio 工具。相关数据将发送给所选模型。'):'仅发送对话和主动添加的附件。';
  const label=$('chat-access-assistant')?.closest('label');
  if(label)label.hidden=local||cli||!attached;
  $('question').placeholder=local?'询问当前数据…':attached&&!cli?'描述希望完成的工作…':'输入消息…';
}
function setAssistantContext(value){
  if(settings.ai.protocol==='local')return toast('本地摘要在此电脑读取已载入数据。');
  if(waiting)return toast('请先停止当前任务再切换对话模式。');
  attached=!!value;
  try{localStorage.setItem(autoModeKey(),attached?'on':'off');}catch{}
  contextState();
  toast(attached?$('context').title:'仅对话 · 已关闭工作台访问。');
}
function saveChatTurn(session,text,reply,body,workbench=true,doc=docIdentity(),failed=false){
  if(session!==chatSession)return;
  renderChatText(body,reply);
  const bot=body.parentElement,user=bot.previousElementSibling,files=StudioChat.filesOf(user);
  if(workbench){bot.dataset.workbench='1';user.dataset.workbench='1';}
  if(failed){user.dataset.failed='1';bot.dataset.failed='1';}
  text=user.querySelector(':scope > span')?.dataset.raw??text;
  const command=!files.length&&studioPlan(text).length>0;
  messages.push({role:'user',content:text,files,workbench,doc,command,failed},{role:'assistant',content:reply,workbench,doc,command,failed});
  return window.chatHistory?.save();
}
function previousMessages(canUseWorkspace,doc){
  const prior=messages.filter(m=>!m.failed&&!m.command&&(!m.workbench||canUseWorkspace&&(!m.doc||m.doc===doc))).slice(-24);
  // Retain the latest image for a follow-up in the same thread. Avoid re-uploading every attachment on every turn.
  const latest=prior.findLast(m=>m.files?.length);
  return prior.map(m=>{
    const text=m.content.slice(-10000);
    const content=m===latest?StudioChat.content(text,m.files):text||(m.files?.length?'[已发送附件]':'');
    return {role:m.role,content};
  }).filter(m=>m.content);
}
async function ask(text,providedFiles){
  if(waiting)return api.cancelChat();
  const origin=chatSession;
  await StudioChat.ready();
  if(origin!==chatSession||waiting)return;
  text=String(text||'').trim();
  // Queued messages and shortcuts supply their own attachments, even when empty.
  const fromComposer=providedFiles===undefined;
  const files=fromComposer?StudioChat.files():providedFiles;
  if(!text&&!files.length)return;
  const profile=settings.ai,local=profile.protocol==='local',cli=profile.protocol==='codex';
  if(files.length&&(local||cli)){
    if(!fromComposer)StudioChat.recover(text,files);
    return toast('该档案不支持附件。请切换到支持附件的模型，草稿已保留。',5200);
  }
  const location=StudioChat.target(),reasoning=StudioChat.reasoning();
  window.chatHistory?.beforeSend(location.workspace);
  const session=chatSession;
  if(fromComposer){$('question').value='';StudioChat.setDraft([]);}
  if(!files.length&&studioPlan(text).length){
    let success=false;
    try{success=await routeStudioRequest(text);return success;}
    finally{if(session===chatSession)await StudioChat.drain(success);}
  }
  const interactive=!local&&!cli&&attached;
  // Legacy snapshot enrichment is optional. Live tools are enabled for any ordinary request, including a blank project.
  const share=cli&&attached&&asksAboutWorkspace(text);
  const user=addMessage('user',text);
  StudioChat.renderFiles(user.parentElement,files);
  const body=addMessage('assistant',local||share?'正在读取工作台…':'正在处理…');
  const turnId=StudioChat.begin(body,interactive);
  waiting=true;sendState(true);
  const startDoc=docIdentity();
  let direct='',success=false;
  const usedWorkspace=interactive||share;
  try{
    let workspace;
    if(local||share){
      const ctx=turnContext();
      if(share||/输入|参数|设置|基组|赝势|求解器|eps_scf|max_scf/i.test(text))ctx.parameters=await assistantParameters();
      if(session!==chatSession)return;
      if(startDoc!==docIdentity())throw Error('计算视图已经切换，请在当前任务中重试。');
      direct=localEvidenceAnswer(text,ctx);
      if(local){
        assistantLabel(body,'本地分析');
        await saveChatTurn(session,text,direct||localReply(text),body);
        success=true;return;
      }
      if(!attached)throw Error('工作台访问已关闭。');
      workspace=shareableContext(ctx);
    }
    const {id:profileId,url,protocol,model}=profile;
    const latest={role:'user',content:StudioChat.content(text,files)};
    body.textContent=(cli?'Codex · ':'')+(share?'正在分析当前任务…':'正在处理…');
    const response=await api.chat({agent:true,interactive,turnId,workspace,cwd:location.cwd,reasoning,profileId,url,protocol,model,
      messages:[{role:'system',content:aiInstruction(text,interactive)},...previousMessages(attached,startDoc),latest]});
    if(session!==chatSession)return;
    StudioChat.finish(turnId,response);
    const used=response.used||[];
    const {content,proposal}=unpackReply(response.text);
    const canEdit=proposal?.changes&&wantsDraftChange(text);
    const author=cli?'Codex':'AI 助手';
    assistantLabel(body,author+(response.mode==='summary'?' · 摘要分析':response.engine==='pi'&&used.length?' · Studio':''));
    let reply=content||(canEdit?'已生成参数草稿，应用前请核对差异。':direct||'模型没有返回文字，请检查服务和协议设置。');
    if(!content&&direct&&!canEdit)assistantLabel(body,'本地分析 · 模型未返回结论');
    if(share&&!interactive&&startDoc!==docIdentity())reply='以下回答对应提问时的任务。当前视图已切换。\n\n'+reply;
    if(canEdit&&startDoc===docIdentity())suggestionButton(body,JSON.stringify(proposal));
    await saveChatTurn(session,text,reply,body,usedWorkspace,interactive?docIdentity():startDoc);
    success=true;
  }catch(e){
    if(session!==chatSession)return;
    StudioChat.finish(turnId);
    const error=displayError(e),stopped=/已停止|已取消|AbortError/.test(error);
    const reason=stopped?'已停止生成。':'请求未完成。'+error;
    const offline=share&&!stopped&&startDoc===docIdentity()?direct:'';
    if(files.length&&!stopped)StudioChat.recover(text,files);
    await saveChatTurn(session,text,reason+(offline?'\n\n本地分析\n'+offline:''),body,usedWorkspace,startDoc,true);
  }finally{
    StudioChat.finish(turnId);
    if(session===chatSession){
      waiting=false;sendState(false);
      $('conversation').scrollTop=$('conversation').scrollHeight;
      await StudioChat.drain(success);
    }
  }
}
