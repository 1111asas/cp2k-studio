'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('watchBoard',{
  board:(op,data)=>ipcRenderer.invoke('board',op,data),
  onBoard:callback=>ipcRenderer.on('board-update',(_e,data)=>callback(data))
});
