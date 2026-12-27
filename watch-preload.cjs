'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('watchBoard',{
  onCompositing:fn=>{ipcRenderer.on('studio-compositing',(_,mode)=>fn(mode));ipcRenderer.send('studio-compositing');},
  timing:(key,at)=>ipcRenderer.send('studio-timing',key,at),
  onWake:fn=>ipcRenderer.on('studio-wake',()=>fn()),
  board:(op,data)=>ipcRenderer.invoke('board',op,data),
  onBoard:callback=>ipcRenderer.on('board-update',(_e,data)=>callback(data))
});
