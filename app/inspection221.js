'use strict';
(async()=>{
  const info=await window.studio.getWindow();
  const el=document.querySelector('main'),root=document.documentElement;
  document.querySelector('strong').textContent=info.title;
  document.getElementById('close').onclick=()=>window.close();
  root.style.setProperty('--bg',info.bg);root.style.setProperty('--ink',info.ink);
  let model,node,scale=1;
  if(info.frame){
    model=MoleculeViewer.create(el,{dark:info.frame.dark});model.loadRenderFrame(info.frame);
    new ResizeObserver(()=>model.resize()).observe(el);
  }else if(info.image){
    node=new Image();node.alt=info.title;node.src=info.image;el.append(node);
  }else{
    node=document.createElement('pre');node.textContent=info.text;el.append(node);
  }
  function zoom(step){
    if(model){if(!step)model.loadRenderFrame(info.frame);else model.zoom(step);return;}
    scale=step?Math.max(.5,Math.min(6,scale*step)):1;
    if(info.image)node.style.width=node.style.height=scale*100+'%';
    else node.style.fontSize=scale*14+'px';
  }
  document.getElementById('fit').onclick=()=>zoom(0);
  document.getElementById('minus').onclick=()=>zoom(.8);
  document.getElementById('plus').onclick=()=>zoom(1.25);
  document.body.dataset.ready='yes';
})();