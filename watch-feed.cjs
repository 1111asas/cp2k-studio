'use strict';
// One parser per input. Keep all text scanning and point selection off the UI
// and Electron main threads. The parent sends bytes only when a file grows.
const {isMainThread,parentPort}=require('node:worker_threads');
const Monitor=require('./domain/monitor.js');
function compact(a,limit=720){
  if(a.length<=limit)return a;
  const result=[a[0]],stride=Math.ceil((a.length-2)/(limit/2-1));
  for(let i=1;i<a.length-1;i+=stride){
    let lo=i,hi=i;
    for(let j=i+1;j<Math.min(i+stride,a.length-1);j++){
      if(a[j].y<a[lo].y)lo=j;if(a[j].y>a[hi].y)hi=j;
    }
    result.push(a[Math.min(lo,hi)]);
    if(lo!==hi)result.push(a[Math.max(lo,hi)]);
  }
  result.push(a.at(-1));return result;
}
function lastFrame(text){
  const lines=text.replace(/\r/g,'').split('\n');
  for(let i=lines.length-3;i>=0;i--){
    if(!/^\s*\d+\s*$/.test(lines[i]))continue;
    const n=+lines[i];if(!n||n>100000||i+2+n>lines.length)continue;
    const atoms=lines.slice(i+2,i+2+n);
    if(!atoms.every(line=>{const v=line.trim().split(/\s+/);return v.length>=4&&v.slice(1,4).every(x=>Number.isFinite(Number(x)));}))continue;
    return lines.slice(i,i+2+n).join('\n')+'\n';
  }
  return '';
}
function createReader(){
  const states=new Map();
  return function read({key,chunk,reset,options,forget,frame}){
    if(forget){states.delete(key);return;}
    if(frame!==undefined)return lastFrame(frame);
    if(reset||!states.has(key))states.set(key,{parser:Monitor.create({...options,maxPoints:4096}),log:''});
    const s=states.get(key);
    if(chunk){s.parser.feed(chunk);s.log=(s.log+chunk).slice(-28000);}
    const snap=s.parser.snapshot();
    for(const [k,a] of Object.entries(snap.series)){
      if(a.length)snap.series[k]=compact(a);
      else delete snap.series[k];
    }
    return {snap,log:s.log.split(/\r?\n/).slice(-160).join('\n')};
  };
}
if(!isMainThread){
  const read=createReader();
  parentPort.on('message',m=>{
    try{parentPort.postMessage({ticket:m.ticket,result:read(m)});}
    catch(e){parentPort.postMessage({ticket:m.ticket,error:e.message});}
  });
}
module.exports={compact,lastFrame,createReader};
