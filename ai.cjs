'use strict';
const {randomUUID}=require('node:crypto');
const {sendWithReasoning}=require('./reasoning.cjs');
const protocols = {
  chat: '/chat/completions', responses: '/responses', anthropic: '/messages', ollama:'/api/chat'
};
function provider(obj) {
  const a = obj.ai || obj;
  const protocol=String(a.protocol||'chat').toLowerCase();
  return {
    protocol: ['openai-compatible','openai','chat-completions'].includes(protocol)?'chat':protocol,
    url:String(a.url || a.baseURL || a.base_url || a.apiUrl || a.api_url || a.OPENAI_BASE_URL || '').trim(),
    model:String(a.model || a.model_name || a.OPENAI_MODEL || '').trim(), apiKey:String(a.apiKey || a.api_key || a.apikey || a.OPENAI_API_KEY || '').trim()
  };
}
function endpoint(a) {
  if (!Object.hasOwn(protocols,a.protocol)) throw new Error('请选择支持的接口格式。');
  let u;
  try {u=new URL(a.url.trim());} catch {throw new Error('请填写服务的完整 URL。');}
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.hash ||
      [...u.searchParams.keys()].some(k=>/key|token|auth|secret|password|signature/i.test(k))) throw new Error('请使用 HTTP(S) 地址，并在密钥栏填写凭据。');
  let p=u.pathname.replace(/\/+$/,'');
  if (p==='' && a.protocol!=='ollama') p='/v1';
  if (a.protocol==='ollama' && p.endsWith('/api')) p+='/chat';
  else if (!p.endsWith(protocols[a.protocol])) p+=protocols[a.protocol];
  u.pathname=p;
  return u;
}
async function send(a,key,messages,signal) {
  const url = endpoint(a);
  if (!a.model?.trim()) throw new Error('请先填写模型名称。');
  const headers={'Content-Type':'application/json','Accept':'application/json'};
  if (key) {
    if (a.protocol==='anthropic') headers['x-api-key']=key;
    else headers.Authorization='Bearer '+key;
  }
  let body={model:a.model,messages,stream:false};
  if (a.protocol==='anthropic') {
    headers['anthropic-version']='2023-06-01';
    body={model:a.model,max_tokens:2048,system:messages[0].content,messages:messages.slice(1)};
  }
  if (a.protocol==='responses') body={model:a.model,input:messages,store:false};
  const deadline=signal||AbortSignal.timeout(90000);
  const result=await sendWithReasoning(a,body,request=>fetch(url,{method:'POST',redirect:'error',headers,body:JSON.stringify(request),signal:deadline}));
  if (!result.ok) throw new Error('服务返回 HTTP '+result.status+'，请检查接口路径、模型和授权。');
  const d=await result.json();
  const reply=d.choices?.[0]?.message?.content || d.message?.content || d.output_text ||
    d.content?.map(v=>v.text).join('\n') || d.output?.flatMap(v=>v.content||[]).map(v=>v.text).join('\n');
  if (!reply) throw new Error('接口未返回可显示的内容，请核对协议。');
  return Array.isArray(reply)?reply.map(x=>x.text).join('\n'):reply;
}
const local=()=>({id:'local',name:'本地摘要',protocol:'local',url:'',model:''});
const reasoningLevels=new Set(['','low','medium','high','xhigh']);
function cleanProfile(p){
  const {protocol,url,model}=provider(p);
  if(protocol==='local')return local();
  if(protocol==='codex')return {id:p.id||randomUUID(),name:String(p.name||'Codex').trim()||'Codex',protocol,url:'',model};
  const reasoning=reasoningLevels.has(p.reasoning)?p.reasoning:'';
  const out={id:p.id||randomUUID(),name:String(p.name||model||'服务').trim(),protocol,url,model,...(reasoning?{reasoning}:{})};
  if(!out.model||!out.name)throw Error('请为每个服务填写名称和模型 ID。');
  endpoint(out);
  return out;
}
function stored(prefs){
  if(prefs.aiProfiles?.length)return prefs.aiProfiles;
  const a=prefs.ai;
  return !a||a.protocol==='local'?[local()]:[local(),{...cleanProfile({...a,id:a.id||'legacy'}),secret:prefs.secret}];
}
function publicProfiles(prefs){
  const profiles=stored(prefs).map(p=>({...cleanProfile(p),hasKey:!!p.secret}));
  const ai=profiles.find(p=>p.id===(prefs.ai?.id||(prefs.ai?.protocol==='local'?'local':'legacy')))||profiles[0];
  return {ai,aiProfiles:profiles,hasKey:ai.hasKey};
}
function importConfig(obj){
  if(!obj||typeof obj!=='object')throw Error('请选择 AI 服务配置 JSON。');
  const src=Array.isArray(obj.profiles)?obj.profiles:[obj.ai||obj];
  if(!src.length)throw Error('配置中没有服务。');
  const profiles=src.map(v=>{
    if(!v||typeof v!=='object')throw Error('服务档案格式有误。');
    const p=cleanProfile({...v,id:randomUUID()});
    return ['local','codex'].includes(p.protocol)?p:{...p,apiKey:provider(v).apiKey};
  });
  return {profiles,active:profiles.find(p=>p.name===obj.active)?.id||profiles[0].id};
}
function exportConfig(obj){
  const src=obj.profiles||obj.aiProfiles||[obj];
  const profiles=src.filter(p=>p.protocol!=='local').map(v=>{
    const p=cleanProfile(v);
    return {name:p.name,protocol:p.protocol==='chat'?'openai-compatible':p.protocol,base_url:p.url,model:p.model,api_key:'',...(p.reasoning?{reasoning:p.reasoning}:{})};
  });
  if(!profiles.length)profiles.push({name:'Cockpit',protocol:'openai-compatible',base_url:'https://your-server.example/v1',model:'your-model',api_key:''});
  return {profiles,active:src.find(p=>p.id===obj.active)?.name||profiles[0].name};
}
function updateProfiles(copy,patch,storage){
  if(!patch.ai&&!patch.aiProfiles&&!patch.activeAI)return;
  const old=stored(copy),list=patch.aiProfiles||(!patch.ai?old:patch.ai.protocol==='local'?old:[{...patch.ai,id:patch.ai.id||'legacy'}]);
  const next=[local()],ids=new Set(['local']);
  for(const value of list){
    if(value.protocol==='local')continue;
    const p=cleanProfile(value);
    if(!/^[\w-]{1,90}$/.test(p.id)||ids.has(p.id))throw Error('AI 服务标识冲突，请重新导入配置。');
    ids.add(p.id);
    const previous=old.find(o=>o.id===p.id);
    if(p.protocol!=='codex'&&!value.clearKey){
      const raw=provider(value).apiKey;
      if(raw){
        if(!storage.isEncryptionAvailable())throw Error('Windows 凭据加密不可用，密钥未保存。');
        p.secret=storage.encryptString(raw).toString('base64');
      }else if(previous?.url===p.url&&previous.protocol===p.protocol&&previous.secret)p.secret=previous.secret;
    }
    next.push(p);
  }
  const selected=patch.activeAI||patch.ai?.id||(patch.ai?.protocol==='local'?'local':'legacy');
  const current=next.find(p=>p.id===selected);
  if(!current)throw Error('所选档案已经移除，请刷新设置。');
  copy.ai=cleanProfile(current);copy.aiProfiles=next;delete copy.secret;
}
// A few chat proxies stringify a tool call in the assistant's content. Only map
// approved readers to the frozen turn. Never dispatch UI navigation from model text.
function legacyReaders(text){
  const raw=String(text||'').trim();
  const json=raw.match(/^\x60{3}(?:json)?\s*(\{[\s\S]*\})\s*\x60{3}$/i)?.[1]||raw;
  let request;
  try{request=JSON.parse(json);}catch{return [];}
  const readers={read_diagnostics:'diagnostics',read_structure:'structure',read_curves:'curves',
    read_parameters:'parameters',read_analysis:'analysis',studio_status:'diagnostics',
    studio_selection:'structure',studio_curve:'curves',studio_analysis:'analysis'};
  const calls=Array.isArray(request?.tool_calls)?request.tool_calls:[request];
  return [...new Set(calls.map(call=>{
    const name=call?.function?.name||call?.name||call?.studioTool;
    if(name==='studio_view'){
      const view=(call.args||call.arguments||{}).view;
      return view==='structure'?'structure':view==='input'?'parameters':view==='output'?'curves':'diagnostics';
    }
    return Object.hasOwn(readers,name)?readers[name]:null;
  }).filter(Boolean))];
}
// Only local, explicitly attached image bytes may reach the model. In particular
// never pass a remote URL to an SDK that might download it in the main process.
function normalizeAttachments(messages){
  return messages.map(({role,content})=>{
    if(!Array.isArray(content))return {role,content};
    if(role!=='user'||!content.length)throw Error('附件消息格式有误。');
    const parts=content.map(part=>{
      if(part?.type==='text'&&typeof part.text==='string')return {type:'text',text:part.text};
      if(part?.type==='image'&&typeof part.image==='string'){
        const match=/^data:(image\/(?:png|jpeg|webp|gif));base64,([a-zA-Z0-9+/]+={0,2})$/.exec(part.image);
        if(match)return {type:'file',data:Buffer.from(match[2],'base64'),mediaType:match[1]};
      }
      throw Error('图片附件格式无效，请重新粘贴或选择图片。');
    });
    return {role,content:parts};
  });
}
async function sendFromPrefs(prefs,storage,payload,signal,bridge){
  const target=Array.isArray(payload)?{}:payload;
  const request=target.messages||payload;
  const multipart=request.some(m=>Array.isArray(m.content));
  const id=target.profileId||publicProfiles(prefs).ai.id;
  const item=stored(prefs).find(p=>p.id===id);
  if(!item||item.protocol==='local'||target.url!==undefined&&(target.url!==item.url||target.protocol!==item.protocol||target.model!==item.model))
    throw Error('对话档案已更新，请重新选择服务后发送。');
  if(item.protocol==='codex'){
    if(multipart)throw Error('当前旧版 CLI 档案仅支持文本。请切换到支持看图的模型接口。');
    const {runCodex}=require('./codex-agent.cjs');
    return runCodex({messages:target.messages||payload,workspace:target.workspace,model:item.model,signal});
  }
  const key=item.secret?storage.decryptString(Buffer.from(item.secret,'base64')):'';
  const reqProfile=typeof target?.reasoning==='string'&&reasoningLevels.has(target.reasoning)?{...item,reasoning:target.reasoning}:item;
  if(target.agent||multipart){
    const {runAgent}=require(__dirname.endsWith('.asar')?'./agent-runtime.cjs':'./.build/assistant/agent-runtime.cjs');
    const {workspace}=target;
    const messages=multipart?normalizeAttachments(request):request;
    const active=target.agent&&target.interactive!==false?bridge:undefined;
    const result=await runAgent({profile:reqProfile,endpoint:endpoint(reqProfile).href,key,messages,workspace,signal,bridge:active});
    if(result.engine==='pi')return result;
    if(multipart){
      if(result.mode==='unsupported')throw Error('当前接口无法同时接收图片和工具。请切换模型或选择仅对话。');
      return target.agent?result:result.text;
    }
    if(result.mode==='unsupported'){
      // Only include the same turn's opt-in, already compacted data.
      const copy=messages.slice(),last=copy.pop();
      copy.push({...last,content:last.content+'\n\n当前工作台数据（仅供分析）\n'+JSON.stringify(workspace)});
      return {text:await send(reqProfile,key,copy,signal),used:[],mode:'summary'};
    }
    const keys=workspace&&legacyReaders(result.text);
    if(keys?.length){
      const evidence=Object.fromEntries(keys.map(k=>[k,workspace[k]??{available:false}]));
      const last=messages.at(-1);
      const follow=[...messages.slice(0,-1),{...last,content:last.content+
        '\n\n已完成只读查询。直接根据以下数据作答，禁止返回工具指令或建议点击操作。\n'+JSON.stringify(evidence)}];
      const text=await send(reqProfile,key,follow,signal);
      return {text,used:[...new Set([...result.used,...keys.map(k=>'read_'+k)])],mode:'agent'};
    }
    return result;
  }
  return send(reqProfile,key,Array.isArray(payload)?payload:payload.messages,signal);
}
module.exports={provider,endpoint,send,publicProfiles,updateProfiles,importConfig,exportConfig,sendFromPrefs};
