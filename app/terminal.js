'use strict';
const api=window.consoleSession,statusLine=document.getElementById('state');
const term=new Terminal({cursorBlink:true,fontSize:14,fontFamily:'Cascadia Mono, Consolas, Microsoft YaHei UI, monospace',
  scrollback:8000,theme:{background:'#0e1520',foreground:'#f0f0f6',cursor:'#9ee7ff',selectionBackground:'#51516b'}});
const fit=new FitAddon.FitAddon();
term.loadAddon(fit);term.open(document.getElementById('terminal'));fit.fit();term.focus();
term.onData(text=>api.write(text));
term.onResize(({cols,rows})=>api.resize(cols,rows));
term.attachCustomKeyEventHandler(e=>{
  if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='c'){
    if(e.type==='keydown'&&term.hasSelection())navigator.clipboard.writeText(term.getSelection());
    return false;
  }
  if(e.ctrlKey&&e.shiftKey&&e.key.toLowerCase()==='v')return false;
  return true;
});
document.getElementById('clear').onclick=()=>{term.clear();term.focus();};
document.getElementById('dock').onclick=()=>api.dock();
window.addEventListener('resize',()=>fit.fit());
api.listen((type,value)=>{
  if(type==='data')term.write(value);
  if(type==='end'){statusLine.textContent='会话已结束 · 退出码 '+value;term.options.disableStdin=true;}
  if(type==='docked'||type==='detached'){
    document.body.classList.toggle('docked',type==='docked');
    document.getElementById('dock').hidden=type==='docked'||!value;
    fit.fit();term.focus();
  }
});
api.start(term.cols,term.rows).then(name=>{statusLine.textContent=name==='SSH'?'SSH · 远程会话':name+' · 本地会话';}).catch(e=>{statusLine.textContent='启动失败';term.writeln(e.message);});
