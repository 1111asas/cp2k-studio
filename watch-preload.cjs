'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('watchBoard',{
  timing:(key,at)=>ipcRenderer.send('studio-timing',key,at),
  onWake:fn=>ipcRenderer.on('studio-wake',()=>fn()),
  board:(op,data)=>ipcRenderer.invoke('board',op,data),
  onBoard:callback=>ipcRenderer.on('board-update',(_e,data)=>callback(data))
});
