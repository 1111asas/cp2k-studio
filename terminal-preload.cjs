'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('consoleSession',{
  onCompositing:fn=>{ipcRenderer.on('studio-compositing',(_,mode)=>fn(mode));ipcRenderer.send('studio-compositing');},
  start:(cols,rows)=>ipcRenderer.invoke('terminal-start',cols,rows),
  dock:()=>ipcRenderer.send('terminal-return'),
  write:text=>ipcRenderer.send('terminal-input',text),
  resize:(cols,rows)=>ipcRenderer.send('terminal-size',cols,rows),
  listen:fn=>ipcRenderer.on('terminal-event',(_e,...args)=>fn(...args))
});
