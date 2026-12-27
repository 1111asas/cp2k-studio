'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const {EventEmitter}=require('node:events');

function fixture(){
  let next=0,response=0;
  const windows=[],inputs=[],killed=[],api={},ipcMain=new EventEmitter();
  ipcMain.handle=(method,fn)=>{api[method]=fn;};
  class Contents extends EventEmitter{
    id=++next;mainFrame={};messages=[];ipc=new EventEmitter();
    send(...args){this.messages.push(args);}
    setWindowOpenHandler(){}
    async loadFile(){}
    getZoomFactor(){return 1;}
    focus(){}
    close(){this.closed=true;}
    isDestroyed(){return !!this.closed;}
  }
  class View{
    webContents=new Contents();
    setBackgroundColor(color){this.background=color;}
    setVisible(state){this.visible=state;}
    setBounds(bounds){this.bounds=bounds;}
  }
  class NativeWindow extends EventEmitter{
    webContents=new Contents();
    contentView={children:new Set(),addChildView(view){this.children.add(view);},removeChildView(view){this.children.delete(view);}};
    constructor(options){super();this.options=options;windows.push(this);}
    getBounds(){return {x:2060,y:140,width:900,height:500};}
    getContentSize(){return [900,500];}
    setMenu(){}
    isMinimized(){return false;}
    isDestroyed(){return !!this.destroyed;}
    show(){}
    focus(){}
    close(){
      let cancel=false;
      this.emit('close',{preventDefault:()=>{cancel=true;}});
      if(!cancel)this.destroy();
    }
    destroy(){this.destroyed=true;this.emit('closed');}
  }
  const owner=new NativeWindow();
  const electron={screen:{getDisplayMatching:b=>{assert.deepEqual(b,owner.getBounds());return {workArea:{x:1920,y:0,width:1920,height:1040}};}},BaseWindow:NativeWindow,WebContentsView:View,ipcMain,dialog:{showMessageBoxSync:()=>response}};
  const stubRequire=name=>{
    if(name==='electron')return electron;
    if(name.endsWith('node-pty'))return {spawn:()=>{
      const id=inputs.length;inputs.push([]);
      return {write:s=>inputs[id].push(s),kill:()=>killed.push(id),onData(){},onExit(){}};
    }};
    if(name==='./engine.cjs')return require('../engine.cjs');
    return require(name);
  };
  const module={exports:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../terminal.cjs'),'utf8'),{
    module,require:stubRequire,process:{env:{SystemRoot:'C:\\Windows'}}
  });
  const app=new EventEmitter(),graphics=require('../graphics.cjs').compositing(app);
  app.getGPUFeatureStatus=()=>({gpu_compositing:'disabled_software'});
  module.exports.registerTerminal({handler:ipcMain.handle,graphics,background:()=>'#f5f6fb',getPrefs:()=>({}),getWindow:()=>owner,root:__dirname,suite:false});
  async function start(shell){
    const id=await api.terminal(shell,''),view=[...owner.contentView.children].find(v=>v.webContents.id===id);
    const event={sender:view.webContents,senderFrame:view.webContents.mainFrame};
    view.webContents.ipc.emit('studio-compositing',event);
    assert.equal(await api['terminal-start'](event,100,20),shell+'.exe');
    return {id,view,event};
  }
  return {api,app,owner,windows,start,inputs,killed,ipcMain,accept:()=>{response=1;}};
}
test('moving a terminal between native parents retains its single PTY and renderer',async()=>{
  const {api,app,owner,windows,start,inputs,killed,ipcMain,accept}=fixture();
  const {id,view,event}=await start('powershell');
  ipcMain.emit('terminal-input',event,'one');
  assert.ok(api.terminalDock('pop',id));
  const popup=windows[1];
  assert.equal(popup.options.x,2395);assert.equal(popup.options.y,225);
  assert.equal(view.background,'#f5f6fb');assert.equal(popup.options.backgroundColor,view.background);
  assert.ok(popup.contentView.children.has(view)&&!owner.contentView.children.has(view));
  app.emit('gpu-info-update');
  assert.deepEqual(view.webContents.messages.at(-1),['studio-compositing','software']);
  assert.equal(api.terminalDock('close',id),false);
  popup.close();assert.equal(popup.isDestroyed(),false);
  ipcMain.emit('terminal-return',event);
  assert.ok(popup.isDestroyed()&&owner.contentView.children.has(view));
  assert.equal(owner.webContents.messages.at(-1)[1].type,'terminal-return');
  ipcMain.emit('terminal-input',event,'two');
  assert.deepEqual(inputs,[['one','two']]);
  assert.equal(api.terminalDock('close',id),false);
  accept();assert.ok(api.terminalDock('close',id));
  assert.ok(view.webContents.isDestroyed());assert.deepEqual(killed,[0]);
});
test('tabs, main-window shutdown and detached sessions keep separate owners',async()=>{
  const {api,owner,windows,start,inputs,killed,ipcMain,accept}=fixture();
  const a=await start('cmd'),b=await start('wsl');
  const rect={x:180,y:360,width:550,height:150};
  api.terminalDock('place',a.id,rect);
  assert.ok(a.view.visible&&!b.view.visible);
  api.terminalDock('place',b.id,rect);
  assert.ok(b.view.visible&&!a.view.visible);
  ipcMain.emit('terminal-input',a.event,'cmd');
  ipcMain.emit('terminal-input',{...a.event,senderFrame:{}},'ignored');
  ipcMain.emit('terminal-input',b.event,'wsl');
  assert.deepEqual(inputs,[['cmd'],['wsl']]);
  api.terminalDock('pop',a.id);
  owner.close();assert.equal(owner.isDestroyed(),false);
  accept();owner.close();
  assert.deepEqual(killed,[1]);
  assert.equal(a.view.webContents.isDestroyed(),false);
  windows[1].close();assert.deepEqual(killed,[1,0]);
});
