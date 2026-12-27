'use strict';
window.StudioPerf=(()=>{
  const bridge=window.studio||window.watchBoard;
  let active,earlyInput;
  function drawDone(row){
    if(active!==row||row.waiting||row.finished||!row.frame)return;
    if(window.StudioRenderGate?.blocked||window.StudioBoard?.painting){
      requestAnimationFrame(()=>drawDone(row));return;
    }
    row.finished=true;
    const viewOnly=document.body.classList.contains('detached')||!window.StudioRenderGate&&!window.watchBoard;
    bridge.timing(row.failed?'unavailable':viewOnly?'viewReady':'caughtUp',Date.now());
  }
  function track(promise){
    const row=active;
    if(!row||row.finished)return;
    row.waiting++;
    const done=ok=>{
      if(active!==row)return;
      if(ok===false)row.failed=true;
      if(!--row.waiting)requestAnimationFrame(()=>drawDone(row));
    };
    promise.then(done,()=>done(false));
  }
  function begin(){
    if(document.hidden)return;
    const row=active={waiting:0};
    bridge.timing('visible',Date.now());
    if(earlyInput){recordInput(row,earlyInput);earlyInput=null;}
    requestAnimationFrame(()=>{
      if(active!==row)return;
      row.frame=true;bridge.timing('frame',Date.now());
      drawDone(row);
    });
  }
  function recordInput(row,at){
    row.input=true;bridge.timing('input',at);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(active===row)bridge.timing('feedback',Date.now());
    }));
  }
  function input(e){
    if(!e.isTrusted)return;
    if(active&&!active.input)recordInput(active,Date.now());
    else if(!active&&(document.hidden||window.StudioRenderGate?.blocked))earlyInput??=Date.now();
  }
  if(bridge?.timing){
    window.addEventListener('studio-resume',begin);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){active=null;earlyInput=null;}
      else if(!window.StudioRenderGate)begin();
    });
    bridge.onWake(()=>{
      if(document.hidden)return;
      window.dispatchEvent(new Event('studio-resume'));
      window.StudioBoard?.wake();
      if(window.watchBoard)track(bridge.board('screen',{value:true}));
    });
    for(const type of ['pointerdown','keydown','wheel'])window.addEventListener(type,input,{capture:true,passive:true});
  }
  return {track};
})();
