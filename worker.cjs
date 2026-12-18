'use strict';
// This detached helper owns the child and its exit record after the window closes.
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const [manifest,work]=process.argv.slice(2);
const plan=JSON.parse(fs.readFileSync(manifest,'utf8'));
const record=(state,extra={})=>fs.writeFileSync(path.join(work,plan.state),JSON.stringify({state,started:plan.started,requestId:plan.requestId,...extra,time:new Date().toISOString()}));
try {
  const fd=fs.openSync(path.join(work,plan.stderr),'ax');
  const child=spawn(plan.command,plan.argv,{cwd:work,env:{...process.env,...plan.env},windowsHide:true,stdio:['ignore',fd,fd]});
  child.on('spawn',()=>record('running',{pid:child.pid}));
  child.on('error',e=>record('failed',{error:e.message}));
  child.on('exit',(code,signal)=>record(code===0?'completed':'failed',{code,signal}));
} catch(e){record('failed',{error:e.message});process.exitCode=1;}
