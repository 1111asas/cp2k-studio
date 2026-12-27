'use strict';

function compositing(app){
  const clients=new Set();
  let mode,timer,generation=0;
  function publish(value){
    if(mode===value)return;
    mode=value;
    for(const web of clients)web.send('studio-compositing',mode);
  }
  function update(){
    const status=app.getGPUFeatureStatus().gpu_compositing;
    if(!/^(enabled|disabled|unavailable)(_|$)/.test(status))return;
    ++generation;clearTimeout(timer);
    publish(status.startsWith('enabled')?'hardware':'software');
  }
  // Before the first GPU update even a hardware session can report disabled_software.
  function verify(){
    if(!mode)return;
    clearTimeout(timer);
    const id=++generation;
    timer=setTimeout(async()=>{
      try{
        await app.getGPUInfo('complete');
        if(id===generation)update();
      }catch{}
    },1500);
    timer.unref();
  }
  app.on('gpu-info-update',update);
  app.on('child-process-gone',(_,details)=>{if(details.type==='GPU')verify();});
  function start(power){
    power.on('resume',verify);
  }
  function attach(web){
    web.ipc.on('studio-compositing',e=>{
      if(e.senderFrame!==web.mainFrame)return;
      clients.add(web);
      if(mode)web.send('studio-compositing',mode);
    });
    web.once('destroyed',()=>clients.delete(web));
  }
  return {start,attach};
}
module.exports={compositing};
