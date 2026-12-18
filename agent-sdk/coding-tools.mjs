// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {Minimatch} from 'minimatch';
import {getShellConfig,getPowerShellConfig,SHELL_COMMAND_ENV_VAR} from 'pi-shell-utils';
import {resolveToCwd} from 'pi-path-utils';
import {
  createReadTool, createEditTool, createWriteTool, createLsTool,
  createGrepTool, createFindTool, createBashTool, createPowerShellTool
} from 'pi-coding-tools';

const SKIP_DIRS=new Set(['.git','node_modules','.build','__pycache__']);

async function walkFiles(root,limit,signal){
  const out=[];
  let skipped=0,truncated=false;
  async function visit(dir){
    signal?.throwIfAborted();
    if(out.length>=limit){truncated=true;return;}
    let entries;
    try{entries=await fs.readdir(dir,{withFileTypes:true});}catch{skipped++;return;}
    for(const d of entries){
      signal?.throwIfAborted();
      if(out.length>=limit){truncated=true;return;}
      if(d.isDirectory()){
        if(!SKIP_DIRS.has(d.name))await visit(path.join(dir,d.name));else skipped++;
      }else if(d.isFile()){
        out.push(path.join(dir,d.name));
      }else skipped++;
    }
  }
  await visit(root);
  return {files:out,skipped,truncated};
}

function indicate(result,{skipped=0,truncated=false}){
  if(skipped||truncated){
    const note=[skipped?'已跳过 '+skipped+' 个目录、链接或文件':'',truncated?'达到扫描或结果上限':''].filter(Boolean).join('，');
    result.content.push({type:'text',text:'搜索范围不完整。'+note+'。'});
    result.details={...result.details,skipped,truncated:true};
  }
  return result;
}

function createNodeFindOperations(stats,signal){
  return {
    exists:async p=>{try{await fs.access(p);return true;}catch{return false;}},
    glob:async (pattern,searchCwd,{ignore=[],limit=1000})=>{
      const {files:all,skipped,truncated}=await walkFiles(searchCwd,Math.min(40000,Math.max(limit*6,5000)),signal);
      Object.assign(stats,{skipped,truncated});
      const matcher=new Minimatch(pattern,{dot:true,matchBase:!pattern.includes('/')});
      const ignores=(ignore||[]).map(g=>new Minimatch(g,{dot:true}));
      const matched=[];
      for(const abs of all){
        const rel=path.relative(searchCwd,abs).split(path.sep).join('/');
        if(ignores.some(im=>im.match(rel)))continue;
        if(matcher.match(rel)){matched.push(abs);if(matched.length>=limit)break;}
      }
      return matched;
    }
  };
}

function createOfflineGrepTool(cwd){
  const base=createGrepTool(cwd);
  return {
    ...base,
    async execute(id,params,signal){
      const target=path.resolve(cwd,params.path||'.');
      const st=await fs.stat(target);
      const flags=params.ignoreCase?'gi':'g';
      const src=params.literal?params.pattern.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'):params.pattern;
      const re=new RegExp(src,flags);
      const limit=Math.max(1,Math.min(200,Math.floor(params.limit??80)));
      const stats=st.isDirectory()?await walkFiles(target,4000,signal):{files:[target],skipped:0};
      const {files}=stats;
      const globMatcher=params.glob?new Minimatch(params.glob,{dot:true,matchBase:true}):null;
      const results=[];
      for(const abs of files){
        if(signal?.aborted)throw Error('Operation aborted');
        if(globMatcher){
          const rel=path.relative(target,abs).split(path.sep).join('/');
          if(!globMatcher.match(rel))continue;
        }
        let info;
        try{info=await fs.stat(abs);if(!info.isFile()||info.size>4*1024*1024){stats.skipped++;continue;}}catch{stats.skipped++;continue;}
        let buf;
        try{buf=await fs.readFile(abs);}catch{stats.skipped++;continue;}
        if(buf.subarray(0,2048).includes(0)){stats.skipped++;continue;}
        const lines=buf.toString('utf8').split(/\r?\n/);
        const rel=path.relative(cwd,abs).split(path.sep).join('/')||path.basename(abs);
        for(let i=0;i<lines.length;i++){
          re.lastIndex=0;
          if(re.test(lines[i])){
            results.push(`${rel}:${i+1}:${lines[i].slice(0,400)}`);
            if(results.length>=limit)break;
          }
        }
        if(results.length>=limit)break;
      }
      const text=results.length?results.join('\n'):'No matches found.';
      if(results.length>=limit)stats.truncated=true;
      return indicate({content:[{type:'text',text}],details:{count:results.length}},stats);
    }
  };
}

async function spawnDetached(isPowerShell,command,cwd,signal){
  const {shell,args,commandTransport}=isPowerShell?getPowerShellConfig():getShellConfig();
  const env={...process.env};
  if(commandTransport==='stdin')throw Error('后台 Bash 需要 Git Bash。WSL 可通过 PowerShell 调用 wsl.exe。');
  if(commandTransport==='env')env[SHELL_COMMAND_ENV_VAR]=command;
  else args.push(command);
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const child=spawn(shell,args,{cwd,env,detached:true,windowsHide:true,stdio:'ignore'});
    child.once('error',reject);
    child.once('spawn',()=>{
      child.unref();
      resolve({pid:child.pid,background:true,cwd,state:'started',shell:path.basename(shell)});
    });
  });
}

function wrapShellTool(baseTool,isPowerShell,cwd,authorize,notify){
  const schema={
    ...baseTool.parameters,
    properties:{
      ...(baseTool.parameters?.properties||{}),
      background:{type:'boolean',description:'Start detached in the background and return immediately with its PID (for GUI apps or long-lived servers).'}
    }
  };
  return {
    ...baseTool,
    description:baseTool.description+' Supports optional background=true for detached processes and defaults timeout to 120s.',
    parameters:schema,
    async execute(id,params,signal,onUpdate){
      await authorize(baseTool.name,params);
      signal?.throwIfAborted();
      if(params.background){
        const cmd=String(params.command||'');
        const info=await spawnDetached(isPowerShell,cmd,cwd,signal);
        return {content:[{type:'text',text:JSON.stringify(info)}],details:info};
      }
      const effective={...params,timeout:params.timeout??120};
      return baseTool.execute(id,effective,signal,update=>{
        const chunk=update?.content?.find?.(c=>c.type==='text')?.text;
        if(chunk)notify?.({type:'tool-output',name:baseTool.name,text:chunk.slice(-1200)});
        onUpdate?.(update);
      });
    }
  };
}

export function createStudioCodingTools({cwd,readOnly,authorize,notify}){
  if(!cwd||!path.isAbsolute(cwd))return [];
  const root=cwd;
  const guard=(tool,mode)=>({
    ...tool,
    async execute(id,params,signal,onUpdate){
      signal?.throwIfAborted();
      const target=resolveToCwd(params.path||'.',root);
      const canonical=await authorize(tool.name,{...params,path:target});
      signal?.throwIfAborted();
      const safe={...params,path:mode==='read'&&canonical?canonical:target};
      // Pi normalizes paths internally. Deny ambiguous names rather than read
      // a second, unapproved path after Unicode-space or home expansion.
      if(resolveToCwd(safe.path,root)!==safe.path)throw Error('路径标准化后发生变化，请明确指定目标。');
      if(tool.name==='find'){
        const stats={};
        const find=createFindTool(root,{operations:createNodeFindOperations(stats,signal)});
        return indicate(await find.execute(id,safe,signal,onUpdate),stats);
      }
      return tool.execute(id,safe,signal,onUpdate);
    }
  });
  const readTools=[
    guard(createReadTool(root,{autoResizeImages:false}),'read'),
    guard(createLsTool(root),'read'),
    guard(createFindTool(root),'read'),
    guard(createOfflineGrepTool(root),'read')
  ];
  if(readOnly)return readTools;
  const writeTools=[
    guard(createEditTool(root),'system'),
    guard(createWriteTool(root),'system')
  ];
  if(process.platform==='win32'){
    writeTools.push(wrapShellTool(createPowerShellTool(root),true,root,(name,p)=>authorize(name,p),notify));
    const bashBase=createBashTool(root);
    writeTools.push(wrapShellTool({
      ...bashBase,
      description:bashBase.description+' On Windows without Git Bash, use powershell instead.',
      async execute(id,params,signal,onUpdate){
        try{return await bashBase.execute(id,params,signal,onUpdate);}
        catch(e){
          if(/No bash shell found/i.test(String(e?.message)))
            throw Error('本机未安装 Git Bash，请改用 powershell 工具执行命令。');
          throw e;
        }
      }
    },false,root,(name,p)=>authorize(name,p),notify));
  }else{
    writeTools.push(wrapShellTool(createBashTool(root),false,root,(name,p)=>authorize(name,p),notify));
  }
  return [...readTools,...writeTools];
}
