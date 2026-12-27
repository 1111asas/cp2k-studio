'use strict';
function previewRange(before,lines){
  let start=0,end=lines.length,oldEnd=before.length;
  while(start<end&&lines[start]===before[start])start++;
  while(end>start&&oldEnd>start&&lines[end-1]===before[oldEnd-1]){end--;oldEnd--;}
  return {start,end,oldEnd};
}
function mountInputPreview(){
  const host=$('v3-inp'),pre=host.querySelector('pre'),editor=host.parentElement,fold=$('v3-inp-fold');
  const chunk=200,limit=20000,key='cp2k.inp.preview';
  let owner,lines=[],marked=[],start=0,end=0,timer,worker,generation=0;
  function line(text,hit){
    const el=document.createElement('div'),token=/^(\s*)(&\S+)(.*)$/.exec(text);
    if(token){
      const name=document.createElement('span');name.className='s';name.textContent=token[2];
      el.append(token[1],name,token[3]);
    }else el.textContent=text;
    if(hit){el.className='hit';marked.push(el);}
    return el;
  }
  function fill(block){
    const from=+block.dataset.from,to=Math.min(from+chunk,lines.length);
    for(let i=from;i<to;i++){
      const old=block.children[i-from],hit=i>=start&&i<end;
      if(old&&old.textContent===lines[i]&&!hit)continue;
      const next=line(lines[i],hit);
      if(old)old.replaceWith(next);else block.append(next);
    }
    while(block.childElementCount>to-from)block.lastChild.remove();
  }
  const visible=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries)if(isIntersecting&&target.isConnected&&!target.childElementCount)fill(target);
  },{root:pre,rootMargin:'400px'});
  function paint(text,doc){
    const all=text.split(/\r?\n/),next=all.slice(0,limit),fresh=owner!==doc;
    const note=all.length+' 行';
    const more=host.querySelector('footer');
    more.hidden=all.length<=limit;
    if(!more.hidden)more.textContent='其余 '+(all.length-limit)+' 行请在输入文本中查看';
    const label=host.querySelector('small');
    if(label.textContent!==note)label.textContent=note;
    const diff=previewRange(lines,next);
    if(!fresh&&diff.start===next.length&&lines.length===next.length)return;
    for(const el of marked)el.classList.remove('hit');
    marked=[];
    const shifted=lines.length!==next.length;
    owner=doc;lines=next;start=diff.start;end=fresh?start:diff.end;
    const count=Math.ceil(lines.length/chunk);
    while(pre.childElementCount>count){visible.unobserve(pre.lastChild);pre.lastChild.remove();}
    for(let i=Math.floor(start/chunk);i<count&&(shifted||i*chunk<diff.end);i++){
      let block=pre.children[i];
      if(!block){
        block=document.createElement('section');block.dataset.from=i*chunk;
        block.style.setProperty('--from',i*chunk);pre.append(block);visible.observe(block);
      }
      block.style.setProperty('--rows',Math.min(chunk,lines.length-i*chunk));
      if(!i||i===Math.floor(start/chunk)||block.childElementCount)fill(block);
    }
    if(fresh)pre.scrollTop=0;
    else if(marked.length){
      const p=pre.getBoundingClientRect(),r=marked[0].getBoundingClientRect();
      if(r.top<p.top||r.bottom>p.bottom)pre.scrollTop+=r.top-p.top-p.height/3;
    }
  }
  function setFolded(value){
    editor.classList.toggle('inp-folded',value);
    fold.title=value?'展开输入文件预览':'收起预览';fold.setAttribute('aria-expanded',String(!value));
    fold.innerHTML=icon(value?'panel-right-open':'panel-right-close');icons();
  }
  let folded=false;
  try{folded=localStorage.getItem(key)==='0';}catch{}
  setFolded(folded);
  fold.onclick=()=>{
    const open=editor.classList.contains('inp-folded');
    setFolded(!open);
    try{localStorage.setItem(key,open?'1':'0');}catch{}
    if(open)editorHint();
  };
  on('v3-inp-edit',()=>document.querySelector('#groups [data-group="输入文本"]').click());
  function queue(job,output){
    const id=++generation,doc=job||draft;
    clearTimeout(timer);
    if(page!=='input'||group===rawGroup||group===treeGroup)return;
    const edit=$('v3-inp-edit'),title=job?'查看文本':'编辑文本';
    if(edit.textContent!==title)edit.textContent=title;
    const current=()=>id===generation&&page==='input'&&displayedInput()===doc;
    const display=text=>{
      if(current()&&!editor.classList.contains('inp-folded'))paint(text,doc);
    };
    if(job||output){
      if(!editor.classList.contains('inp-folded'))timer=setTimeout(()=>display(job?job.base:output.text),60);
      return;
    }
    timer=setTimeout(()=>{
      if(!current())return;
      worker??=new Worker('input-preview.worker.js');
      worker.onmessage=({data})=>{
        if(data.id!==id||!current())return;
        showAdvice(data.out);display(data.out.text);
      };
      worker.postMessage({id,config:doc.config,base:doc.base});
    },60);
  }
  return queue;
}
