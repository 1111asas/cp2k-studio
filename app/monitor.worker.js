'use strict';
importScripts('../domain/monitor.js');
let read;
self.onmessage=({data})=>{
  try{
    if(data.options)read=CPMonitor.stream(data.options);
    const result=read(data),transfer=[];
    for(const key of ['snap','energy'])if(result[key]){
      result[key]=CPMonitor.pack(result[key]);
      for(const a of Object.values(result[key].series))if(ArrayBuffer.isView(a))transfer.push(a.buffer);
    }
    self.postMessage(result,transfer);
  }catch(e){self.postMessage({error:e.message});}
};
