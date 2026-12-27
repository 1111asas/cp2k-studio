'use strict';
const api=window.consoleSession,statusLine=document.getElementById('state');
const lightAnsi={
  black:'#202331',red:'#a31d35',green:'#086034',yellow:'#784800',blue:'#1746a2',magenta:'#752a8c',cyan:'#005664',white:'#454a57',
  brightBlack:'#575b69',brightRed:'#b12b1b',brightGreen:'#096939',brightYellow:'#835400',brightBlue:'#2954bb',brightMagenta:'#93328b',brightCyan:'#006874',brightWhite:'#555a68'
};
function terminalTheme(s){
  const {colors:c,pale}=StudioBoot.paint(s);
  return {background:c.light,foreground:c.ink,cursor:c.accent,selectionBackground:c.line,...pale&&lightAnsi};
}
const term=new Terminal({cursorBlink:true,fontSize:14,fontFamily:'Cascadia Mono, Consolas, Microsoft YaHei UI, monospace',
  scrollback:8000,theme:terminalTheme(StudioBoot.initial)});
window.addEventListener('storage',e=>{
  if(e.key==='cp2k.appearance.v1')term.options.theme=terminalTheme(StudioBoot.read());
});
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
