'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('consoleSession',{
  start:(cols,rows)=>ipcRenderer.invoke('terminal-start',cols,rows),
  dock:()=>ipcRenderer.send('terminal-return'),
  write:text=>ipcRenderer.send('terminal-input',text),
  resize:(cols,rows)=>ipcRenderer.send('terminal-size',cols,rows),
  listen:fn=>ipcRenderer.on('terminal-event',(_e,...args)=>fn(...args))
});
