'use strict';
window.WatchViews=(()=>{
  const kinds={summary:'综合',curve:'曲线',log:'日志',structure:'三维结构',status:'状态'};
  const names={loaded:'已载入',completed:'已完成',running:'计算中',pending:'准备中',stopped:'已停止',idle:'等待数据',failed:'异常退出',unknown:'状态未知'};
  const esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  const views=new WeakMap();
  function release(el){
    const prev=views.get(el);
    if(prev){prev.viewer.dispose();views.delete(el);}
    el.replaceChildren();
  }
  function number(n){
    return !Number.isFinite(n)?'—':n!==0&&(Math.abs(n)<.001||Math.abs(n)>1e7)?n.toExponential(3):String(+n.toFixed(6));
  }
  function info(k,s,m){
    const [name,unit]=m[k]||[k,''];
    return k==='energy'?[s.energyLabel||name,s.energyUnit||unit]:k==='distance'?[s.distanceLabel||name,s.distanceUnit||unit]:[name,unit];
  }
  function options(metrics,metric,available){
    const keys=Object.keys(metrics),order=available?.length?[...new Set([...available,...keys])]:keys;
    return '<option value="auto">自动选择</option>'+order.map(k=>{
      const [n,u]=metrics[k]||[k,''];
      return '<option value="'+esc(k)+'" '+(metric===k?'selected':'')+'>'+esc(n+(u?' · '+u:''))+'</option>';
    }).join('');
  }
  function chart(host,data,key,s,m){
    const [name,unit]=info(key,s,m),last=data.at(-1);
    let min=Infinity,max=-Infinity;
    for(const a of data){min=Math.min(min,a.y);max=Math.max(max,a.y);}
    const x=i=>i*600/Math.max(1,data.length-1),y=v=>max===min?55:100-(v-min)*90/(max-min);
    const axis=key.startsWith('ah')?'电子帧':key.startsWith('scf')?'迭代':s.runType==='MD'?'MD 步':s.runType==='REFTRAJ'?'构型':'记录';
    let path='';
    data.forEach((p,i)=>{
      const prev=data[i-1];
      path+=(!i||prev.cycle!==p.cycle||prev.x>p.x?'M':'L')+x(i).toFixed(1)+' '+y(p.y).toFixed(2);
    });
    host.innerHTML='<div class="mb-value"><span>'+esc(name)+'</span><b>'+number(last.y)+'</b><small>'+esc(unit)+'</small></div>'+
      '<div class="mb-plot"><div class="mb-ticks"><span>'+number(max)+'</span><span>'+number(min)+'</span></div>'+
      '<div class="mb-line"><svg viewBox="0 0 600 110" preserveAspectRatio="none"><path class="mb-lines" d="M0 10H600 M0 55H600 M0 100H600"/>'+
      '<path d="'+path+'" class="mb-path"/></svg><i aria-hidden="true" style="left:'+x(data.length-1)/6+'%;top:'+y(last.y)/1.1+'%"></i></div><output hidden></output></div>'+
      '<div class="mb-axis"><span>'+esc(data[0].x)+'</span><span>'+axis+' · 按记录顺序</span><span>'+esc(last.x)+'</span></div>';
    const plot=host.querySelector('.mb-plot'),svg=plot.querySelector('svg'),tip=plot.querySelector('output');
    plot.onpointermove=e=>{
      const r=svg.getBoundingClientRect(),i=Math.max(0,Math.min(data.length-1,Math.round((e.clientX-r.left)/Math.max(1,r.width)*(data.length-1))));
      tip.hidden=false;tip.textContent=axis+' '+data[i].x+'  ·  '+number(data[i].y)+' '+unit;
    };
    plot.onpointerleave=()=>tip.hidden=true;
  }
  function render(el,d={},c,m){
    const s=d.snap||{},series=s.series||{},wrap=el.closest('.watch-card'),foot=wrap.querySelector('.watch-card-foot');
    const msg=d.error||(c.kind==='structure'&&d.frameNote)||'';
    const state=d.catchingUp?'读取中':names[s.status]||'';
    foot.textContent=msg||[state,d.recent?'大文件 · 最近片段':'',d.updated?'数据更新于 '+new Date(d.updated).toLocaleTimeString('zh-CN',{hour12:false}):''].filter(Boolean).join('  ·  ');
    foot.title=foot.textContent;foot.classList.toggle('mb-error',!!msg);
    const key=c.metric&&c.metric!=='auto'?c.metric:['energy','temperature','optEnergy','scfEnergy','residual'].find(k=>series[k]?.length)||Object.keys(series).find(k=>series[k]?.length);
    el.dataset.step=s.step??'';el.dataset.metric=key||'';
    const empty=t=>{release(el);el.innerHTML='<div class="watch-placeholder">'+esc(t)+'</div>';};
    if(c.kind==='structure'){
      if(!d.xyz){empty(msg||'等待完整的位置轨迹');return;}
      try{
        let v=views.get(el);
        const dark=document.documentElement.dataset.palette!=='frostlight';
        if(v&&v.dark!==dark){v.viewer.setBackground('transparent',dark);v.dark=dark;}
        if(v?.raw===d.xyz)return;
        if(!v){
          release(el);const canvas=document.createElement('div');canvas.className='mb-model';el.append(canvas);
          v={dark,viewer:MoleculeViewer.create(canvas,{background:'transparent',dark})};views.set(el,v);
          const meta=v.viewer.load(d.xyz);v.viewer.setMaterial('toon');v.viewer.resize();
          canvas.title=meta.atoms+' 个原子 · 拖动旋转，滚轮缩放';
        }else v.viewer.replaceFrame(d.xyz);
        v.raw=d.xyz;
      }catch(e){empty(e.message);}
      return;
    }
    if(c.kind==='log'){
      let pre=el.querySelector('pre');
      if(!pre){release(el);pre=document.createElement('pre');el.append(pre);}
      const old=pre.textContent,txt=d.log||msg||'等待日志';
      if(old===txt)return;
      const follow=!old||pre.scrollHeight-pre.scrollTop-pre.clientHeight<35;
      pre.textContent=txt;if(follow)pre.scrollTop=pre.scrollHeight;return;
    }
    release(el);
    if(c.kind!=='curve'){
      const stats=[[s.geometryStatus?'优化步':s.runType==='MD'?'MD 步':s.step==null&&s.scfIteration!=null?'SCF 迭代':'步数',s.step??s.scfIteration??'—'],
        ['状态',msg?'数据暂停':state||'等待数据'],['温度',s.temperature!=null?number(s.temperature)+' K':null],
        ['已完成',s.progress!=null?number(100*s.progress)+'%':null],['单步用时',s.secondsPerStep!=null?number(s.secondsPerStep)+' s':null],
        ['剩余时间',s.etaSeconds!=null?Math.round(s.etaSeconds)+' s':null]].filter(a=>a[1]!=null);
      if(s.runType==='REFTRAJ')stats[0]=['参考构型',Math.max(0,...Object.values(series).map(a=>a.length))||'—'];
      const band=document.createElement('div');band.className='mb-stats';
      band.innerHTML=stats.slice(0,c.kind==='status'?6:3).map(([k,v])=>'<div><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('');
      el.append(band);if(c.kind==='status')return;
    }
    const area=document.createElement('div');area.className='mb-chart';el.append(area);
    if(!series[key]?.length){area.innerHTML='<div class="watch-placeholder">'+esc(msg||(key?'暂无「'+info(key,s,m)[0]+'」记录':'等待曲线数据'))+'</div>';return;}
    chart(area,series[key],key,s,m);
  }
  function changedFields(item,values){
    return Object.fromEntries(Object.entries(values).filter(([k,v])=>item[k]!==v&&!(k==='tint'&&!item.tint&&v==='#83aaff')));
  }
  function tint(el,c){
    el.style.setProperty('--watch-tint',c.tint||'#83aaff');
    el.style.setProperty('--tone',String(c.alpha??30)+'%');
  }
  return {render,release,kinds,options,tint,changedFields,esc};
})();
