'use strict';
const fs=require('node:fs/promises');

function recorder(limit=128){
  const rows=new Array(limit);
  let next=0;
  function add(row){rows[next++%limit]=row;return row;}
  function snapshot(){
    return {unit:'unix-ms',exported:Date.now(),entries:Array.from({length:Math.min(next,limit)},(_,i)=>rows[(Math.max(0,next-limit)+i)%limit])};
  }
  function window(id){
    let pending,current,hidden=false;
    const begin=(reason,main)=>add({kind:'return',window:id,reason,main});
    function visibility(value,reason,at=Date.now()){
      if(value){hidden=true;pending=current=null;}
      else if(hidden||reason==='power'){
        hidden=false;pending=begin(reason,at);
      }
    }
    function mark(key,at){
      if(!Number.isFinite(at))return;
      if(key==='visible'){
        current=pending||begin('visibility',Date.now());
        current.visible=at;pending=null;
      }else if(current&&['frame','input','feedback','caughtUp','viewReady','unavailable'].includes(key)){
        current[key]??=at;
      }
    }
    return {visibility,mark};
  }
  return {window,snapshot,stall:(at,ms)=>add({kind:'main-stall',at,ms})};
}
const log=recorder(),windows=new Map();
function start(powerMonitor){
  const period=250;
  let prev=Date.now();
  setInterval(()=>{
    const now=Date.now(),delay=now-prev-period;
    if(delay>=50)log.stall(prev+period,delay);
    prev=now;
  },period).unref();
  powerMonitor.on('resume',()=>{
    prev=Date.now();
    for(const [w,record] of windows)if(w.isVisible()&&!w.isMinimized()){
      record.visibility(false,'power',prev);
      w.webContents.send('studio-wake');
    }
  });
}
async function exportFile(w,dialog){
  const result=await dialog.showSaveDialog(w,{title:'导出性能记录',defaultPath:'studio-performance.json',filters:[{name:'JSON',extensions:['json']}]});
  if(!result.canceled)await fs.writeFile(result.filePath,JSON.stringify(log.snapshot(),null,2));
}
function attach(w,dialog){
  const record=log.window(w.id),web=w.webContents;
  windows.set(w,record);
  w.once('closed',()=>windows.delete(w));
  web.ipc.on('studio-timing',(event,key,at)=>{
    if(event.senderFrame===web.mainFrame)record.mark(key,at);
  });
  web.on('before-input-event',(event,input)=>{
    if(input.type!=='keyDown'||input.isAutoRepeat||!input.control||!input.alt||!input.shift||input.code!=='KeyP')return;
    event.preventDefault();
    exportFile(w,dialog).catch(e=>dialog.showErrorBox('导出失败',e.message));
  });
  return record.visibility;
}
module.exports={recorder,start,attach,snapshot:log.snapshot};
