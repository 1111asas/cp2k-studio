'use strict';
const {BaseWindow,WebContentsView,ipcMain,dialog,screen}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {linuxPath}=require('./engine.cjs');
const labels={ssh:'SSH',cmd:'CMD',powershell:'PowerShell',wsl:'WSL'};
function plan(name,dir,distro){
  const sys=path.join(process.env.SystemRoot||process.env.windir,'System32');
  const wsl=/^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)/i.exec(dir);
  const wd=dir&&!wsl&&fs.existsSync(dir)?dir:os.homedir();
  if(name==='wsl'){
    const distribution=wsl?.[1]||distro;
    const args=distribution?['-d',distribution]:[];
    const cwd=dir?linuxPath(dir,distribution):'~';
    return {file:path.join(sys,'wsl.exe'),cwd:wd,args:[...args,'--cd',cwd]};
  }
  if(name==='cmd')return {file:path.join(sys,'cmd.exe'),args:['/D'],cwd:wd};
  return {file:path.join(sys,'WindowsPowerShell','v1.0','powershell.exe'),args:['-NoLogo','-NoProfile'],cwd:dir||wd};
}
function registerTerminal({handler,remote,graphics,background,getPrefs,getWindow,root,resources,suite,packaged}){
  const sessions=new Map();
  const get=e=>e.senderFrame===e.sender.mainFrame&&sessions.get(e.sender.id);
  const send=(s,type,value)=>{if(sessions.has(s.id)&&!s.wc.isDestroyed())s.wc.send('terminal-event',type,value);};
  const notify=(s,type)=>{if(!getWindow().isDestroyed())getWindow().webContents.send('workspace-message',{type,id:s.id,shell:s.shell});};
  const confirm=(win,message)=>suite||dialog.showMessageBoxSync(win,{type:'question',buttons:['取消','关闭会话'],defaultId:0,cancelId:0,
    message,detail:'终端内的前台命令可能中断。工作台启动或接入的独立计算不受影响。'})===1;
  function dispose(s){
    if(!sessions.delete(s.id))return;
    const host=s.popup||getWindow();
    if(!host.isDestroyed())host.contentView.removeChildView(s.view);
    if(!s.wc.isDestroyed())s.wc.close();
    if(s.alive){s.alive=false;s.pty.kill();}
  }
  let watching=false;
  function watchOwner(owner){
    if(watching)return;
    watching=true;
    owner.on('close',e=>{
      const count=[...sessions.values()].filter(s=>!s.popup&&s.alive).length;
      if(count&&!confirm(owner,'同时关闭工作台内的 '+count+' 个终端会话？'))e.preventDefault();
    });
    owner.once('closed',()=>{
      for(const s of sessions.values()){
        if(s.popup)send(s,'detached',false);
        else dispose(s);
      }
    });
  }
  // Move one WebContentsView between native parents. Neither the PTY nor
  // the xterm renderer is replaced, so scrollback and running commands survive.
  function pop(s,point){
    const options={width:970,height:590,minWidth:510,minHeight:280,show:false,backgroundColor:background(),
      autoHideMenuBar:true,title:'CP2K Studio · '+labels[s.shell],icon:path.join(root,'assets/mark.ico')};
    if(Number.isFinite(point?.x)&&Number.isFinite(point?.y)){
      const x=Math.round(point.x),y=Math.round(point.y),area=screen.getDisplayNearestPoint({x,y}).workArea;
      options.x=Math.max(area.x,Math.min(x-95,area.x+area.width-options.width));
      options.y=Math.max(area.y,Math.min(y-21,area.y+area.height-options.height));
    }else{
      const area=screen.getDisplayMatching(getWindow().getBounds()).workArea;
      options.x=area.x+Math.round((area.width-options.width)/2);
      options.y=area.y+Math.round((area.height-options.height)/2);
    }
    const popup=new BaseWindow(options);
    popup.setMenu(null);
    const resize=()=>{
      if(s.popup!==popup||popup.isDestroyed())return;
      const [width,height]=popup.getContentSize();
      s.view.setBounds({x:0,y:0,width,height});
    };
    getWindow().contentView.removeChildView(s.view);
    s.popup=popup;
    popup.contentView.addChildView(s.view);
    resize();s.view.setVisible(true);send(s,'detached',true);
    popup.on('resize',resize);
    popup.on('close',e=>{
      if(s.popup===popup&&s.alive&&!confirm(popup,'关闭这个终端？'))e.preventDefault();
    });
    popup.once('closed',()=>{if(s.popup===popup)dispose(s);});
    if(!suite){popup.show();s.view.webContents.focus();}
  }
  ipcMain.on('terminal-return',e=>{
    const s=get(e),owner=getWindow();
    if(!s?.popup||owner.isDestroyed())return;
    const popup=s.popup;
    s.popup=null;s.view.setVisible(false);popup.contentView.removeChildView(s.view);
    owner.contentView.addChildView(s.view);send(s,'docked');notify(s,'terminal-return');
    popup.destroy();
    if(!suite){if(owner.isMinimized())owner.restore();owner.show();owner.focus();}
  });
  handler('terminal',async (shell,dir)=>{
    if(!Object.hasOwn(labels,shell))throw Error('请选择终端。');
    if(shell!=='ssh'&&(!dir||!path.isAbsolute(dir)||!fs.existsSync(dir)))dir='';
    const cmd=shell==='ssh'?remote.terminal(dir):plan(shell,dir,getPrefs().distro),owner=getWindow();
    watchOwner(owner);
    const view=new WebContentsView({webPreferences:{preload:path.join(root,'terminal-preload.cjs'),contextIsolation:true,
      sandbox:true,nodeIntegration:false,backgroundThrottling:!suite}});
    view.setBackgroundColor(background());
    const wc=view.webContents,id=wc.id;
    graphics.attach(wc);
    const s={id,view,wc,shell,cmd,alive:false,popup:null};sessions.set(id,s);
    view.setVisible(false);view.setBounds({x:0,y:0,width:640,height:210});
    owner.contentView.addChildView(view);
    wc.on('will-navigate',e=>e.preventDefault());
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('before-input-event',(e,key)=>{
      if(!s.popup&&key.type==='keyDown'&&key.control&&!key.alt&&key.code==='Backquote'){
        e.preventDefault();if(!key.isAutoRepeat)notify(s,key.shift?'terminal-picker':'terminal-toggle');
      }
    });
    try{await wc.loadFile(path.join(root,'app/terminal.html'));return id;}
    catch(e){dispose(s);throw e;}
  });
  handler('terminalDock',(action,id,options)=>{
    const s=sessions.get(id);
    if(!s||s.popup)return false;
    if(action==='close'){
      if(s.alive&&!confirm(getWindow(),'关闭这个终端？'))return false;
      dispose(s);return true;
    }
    if(action==='pop'){pop(s,options);return true;}
    if(action!=='place')throw Error('未知的终端操作。');
    for(const other of sessions.values())if(!other.popup&&other!==s)other.view.setVisible(false);
    const v=s.view;
    if(!options){v.setVisible(false);return true;}
    const zoom=getWindow().webContents.getZoomFactor();
    const [x,y,width,height]=['x','y','width','height'].map(k=>Math.round(options[k]*zoom));
    if(![x,y,width,height].every(Number.isFinite)||width<1||height<1)return false;
    v.setBounds({x,y,width,height});v.setVisible(true);
    if(options.focus)v.webContents.focus();
    return true;
  });
  ipcMain.handle('terminal-start',async(event,cols,rows)=>{
    const s=get(event);
    if(!s||s.pty)throw Error('会话不可用。');
    const {cmd}=s;
    const pty=require(packaged?path.join(resources,'terminal','node-pty'):path.join(root,'.build','term','node_modules','node-pty'));
    const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
    s.pty=cmd.start?await cmd.start(cols,rows):pty.spawn(cmd.file,cmd.args,{name:'xterm-256color',cols,rows,cwd:cmd.cwd,env,useConpty:true,useConptyDll:true});
    if(!sessions.has(s.id)){s.pty.kill();return 'SSH';}
    s.alive=true;
    s.pty.onData(text=>send(s,'data',text));
    s.pty.onExit(e=>{s.alive=false;send(s,'end',e.exitCode);});
    return s.shell==='ssh'?'SSH':path.basename(cmd.file);
  });
  ipcMain.on('terminal-input',(event,text)=>{const s=get(event);if(s?.alive&&typeof text==='string')s.pty.write(text);});
  ipcMain.on('terminal-size',(event,c,r)=>{const s=get(event);if(s?.alive&&c>0&&r>0&&c<2000&&r<1500)try{s.pty.resize(c,r);}catch{}});
      return async (name,args)=>{
        if(name==='studio_terminals')return [...sessions.values()].map(s=>({id:s.id,shell:s.shell,alive:s.alive,detached:!!s.popup}));
        const s=sessions.get(args.id)||(args.id==null&&sessions.size===1?[...sessions.values()][0]:null);
        if(!s||s.wc.isDestroyed())throw Error('请通过 studio_terminals 选择已打开的终端。');
        if(name==='studio_terminal_write'){
          if(!s.alive)throw Error('终端会话已结束。');
          s.pty.write(args.text);return {id:s.id,sent:true};
        }
        const count=Math.min(1000,Math.max(1,Number(args.lines)||100));
        const raw=await s.wc.executeJavaScript(args.selection?'term.getSelection()':
          '(()=>{const b=term.buffer.active,out=[];for(let i=b.length-1;i>=0&&out.length<'+count+';i--){const v=b.getLine(i)?.translateToString(true)||"";if(v||out.length)out.push(v)}return out.reverse().join("\\n")})()');
        return {id:s.id,shell:s.shell,alive:s.alive,text:raw.slice(-100000).replace(/((?:password|token|api[_-]?key|authorization|bearer)\s*[:= ]\s*)(?:bearer\s+)?[^\s]+/gi,'$1***').replace(/sk-[\w-]{12,}/g,'***')};
      };
}
module.exports={registerTerminal};
