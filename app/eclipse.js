'use strict';
// The controls stay attached to the original viewers and event handlers.
function mountEclipse(){
  const tools=document.querySelector('.scene-tools'),stage=$('stage');
  const group=(className,label,children)=>{
    const el=document.createElement('div');
    el.className=className;el.setAttribute('role','group');el.setAttribute('aria-label',label);
    el.append(...children);return el;
  };
  const button=(id,label,glyph)=>{
    const b=document.createElement('button');b.className='icon';b.type='button';b.id=id;b.title=label;
    b.setAttribute('aria-label',label);b.innerHTML=icon(glyph);return b;
  };
  const edit=button('edit-material','编辑材质','sliders-horizontal');
  edit.onclick=wrap(()=>StudioMaterials.edit());
  const shot=button('demo-export','导出渲染图 · PNG','camera');
  const axes=group('view-axes','观察方向',all('.scene-tools [data-preview]'));
  const ops=group('view-controls','操作结构',[
    $('demo-actions'),group('view-cell-pair','晶胞',[$('demo-cell'),$('demo-cell-settings')]),$('demo-grid'),
    document.createElement('hr'),$('demo-fit'),$('demo-plus'),$('demo-minus')
  ]);
  const style=group('view-style','渲染',[$('demo-style'),$('demo-material').parentElement,edit]);
  const output=group('view-output','图像与视图',[shot,$('demo-focus')]);
  tools.replaceChildren(style,output,ops,axes);
  const row=document.querySelector('#transport .transport-row');
  row.prepend(group('play-keys','帧控制',['demo-first','demo-prev','demo-play','demo-next','demo-last','demo-position'].map($)));
  const ruler=document.createElement('div');ruler.id='view-ruler';ruler.setAttribute('aria-hidden','true');
  ruler.innerHTML='<span></span><i></i>';stage.append(ruler);
  const bar=ruler.querySelector('i'),label=ruler.firstElementChild;
  let pending=0;
  function measure(){
    pending=0;
    if(sceneViewer()?.getRender?.().projection==='perspective'){ruler.hidden=true;return;}
    const vp=sceneViewer()?.getViewport?.();
    if(!vp||!(vp.pixelsPerAngstrom>0)||!vp.width||!vp.height){ruler.hidden=true;return;}
    const target=Math.max(48,Math.min(108,vp.width*.14));
    const ideal=target/vp.pixelsPerAngstrom,unit=10**Math.floor(Math.log10(ideal));
    const span=unit*[5,2,1].find(m=>m*unit<=ideal+Number.EPSILON);
    bar.style.width=Math.round(span*vp.pixelsPerAngstrom)+'px';
    label.textContent=Number(span.toPrecision(5))+' Å';ruler.hidden=false;
  }
  function schedule(){
    if(!pending&&page==='project')pending=requestAnimationFrame(measure);
  }
  for(const type of ['click','wheel','keyup','dblclick','model-state','change','pointerup'])$('sample-tile').addEventListener(type,schedule,{passive:true});
  new ResizeObserver(schedule).observe(stage);
  new MutationObserver(schedule).observe($('project'),{attributes:true,attributeFilter:['class']});
  // A stacked colour key shares the actual counts and editable element colours.
  const strip=document.createElement('div');strip.id='composition-strip';strip.setAttribute('aria-hidden','true');
  $('demo-elements').closest('table').before(strip);
  function composition(){
    const pieces=[];
    for(const row of $('demo-elements').rows){
      const s=document.createElement('i');
      s.style.flexGrow=Number(row.cells[1].textContent)||0;
      s.style.backgroundColor=row.style.getPropertyValue('--element')||row.querySelector('i')?.style.backgroundColor||'var(--accent)';
      pieces.push(s);
    }
    strip.replaceChildren(...pieces);
  }
  new MutationObserver(composition).observe($('demo-elements'),{childList:true,subtree:true,attributes:true,attributeFilter:['style']});
  const trends=$('demo-trends');
  try{trends.setAttribute('aria-pressed',String(localStorage.getItem('cp2k.trends')!=='hidden'));}catch{}
  on('demo-trends',()=>{
    const open=trends.getAttribute('aria-pressed')!=='true';
    trends.setAttribute('aria-pressed',String(open));
    try{localStorage.setItem('cp2k.trends',open?'shown':'hidden');}catch{}
    updateFrameCards();
  });
  composition();icons();
}


// Snapshots replace the arrays on refresh. Index them once, then only move the
// cursor while scrubbing. A restart can write the same MD step more than once.
const frameSeriesIndex=new WeakMap();
function indexFrames(points){
  if(!frameSeriesIndex.has(points)){
    const steps=new Map();
    for(const point of points)if(Number.isFinite(point.x)&&Number.isFinite(point.y))steps.set(point.x,point.y);
    const sorted=[...steps.keys()].sort((a,b)=>a-b);
    const index=new Map(sorted.map((step,i)=>[step,i]));
    frameSeriesIndex.set(points,{steps,sorted,index});
  }
  return frameSeriesIndex.get(points);
}
function frameTrend(card,series,step){
  const {steps,sorted,index}=series,i=index.get(step);
  const graph=card.querySelector('.frame-line');
  graph.hidden=i==null;
  if(i==null)return;
  const start=Math.max(0,Math.min(i-212,sorted.length-312)),end=Math.min(sorted.length,start+312);
  // x is MD step, including when the output interval changes partway through.
  if(graph._series!==series||graph._start!==start){
    const xs=sorted.slice(start,end),ys=xs.map(x=>steps.get(x));
    const low=Math.min(...ys),high=Math.max(...ys);
    const x=n=>xs.length===1?50:100*(n-xs[0])/(xs.at(-1)-xs[0]);
    const y=n=>low===high?50:87-74*(n-low)/(high-low);
    const d=xs.map((n,j)=>(j?'L':'M')+x(n).toFixed(3)+' '+y(ys[j]).toFixed(2)).join('');
    graph.querySelector('path').setAttribute('d',d);
    graph._series=series;graph._start=start;graph._x=x;graph._y=y;
  }
  graph.style.setProperty('--cx',graph._x(step)+'%');
  graph.style.setProperty('--cy',graph._y(steps.get(step))+'%');
}
function updateFrameCards(){
  const host=$('frame-cards'),toggle=$('demo-trends');
  const record=liveScene?(previewMeta===trajectory?snap:null):(!source?.file||source.example?exampleCache?.sample:null);
  const data=record?.series;
  const reference=record?.runType==='REFTRAJ'&&data?.distance?.length&&(!liveScene||trajectory?.example);
  const step=reference?previewFrame+1:previewMeta?.steps?.[previewFrame];
  let metrics=[];
  if(reference&&previewMeta?.frames>1){
    metrics.push({key:'distance',glyph:'ruler',digits:3,series:indexFrames(data.distance)});
  }else if(data&&previewMeta?.frames>1&&previewMeta.steps?.length&&
      (!record.runType||record.runType==='MD')&&record.step!=null){
    const candidates=[['temperature','thermometer',1],['energy','activity',5],['kineticEnergy','gauge',5],['secondsPerStep','timer',1],...StudioWorkbench.keys.slice(4).map(k=>[k,'chart-spline',5])];
    for(const [key,glyph,digits] of candidates){
      if(!data[key]?.length||(key==='energy'&&record.energyLabel?.includes('FORCE_EVAL')))continue;
      const series=indexFrames(data[key]);
      if(series.frameSteps!==previewMeta.steps||series.length!==previewMeta.steps.length){
        series.frameSteps=previewMeta.steps;series.length=previewMeta.steps.length;
        series.matched=previewMeta.steps.some(n=>series.index.has(n));
      }
      if(series.matched)metrics.push({key,glyph,digits,series});

    }
  }
  const any=!!metrics.length;
  metrics=StudioWorkbench.pick(metrics);
  show(toggle,any);
  const open=!!metrics.length&&toggle.getAttribute('aria-pressed')==='true';
  show(host,open);
  if(!open){host.replaceChildren();host.dataset.keys='';return;}
  const keys=metrics.map(m=>m.key).join(' ');
  if(host.dataset.keys!==keys){
    host.dataset.keys=keys;
    host.innerHTML=metrics.map(({key,glyph})=>`<button type="button" class="frame-card" data-curve="${key}">
      <span class="frame-label">${icon(glyph)}${esc(StudioWorkbench.desc(key))}<span>${icon('arrow-up-right')}</span></span>
      <span class="frame-value"><strong></strong><small>${esc(quantities[key][1])}</small></span>
      <span class="frame-line" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path vector-effect="non-scaling-stroke" fill="none"/></svg></span>
    </button>`).join('');
    for(const card of host.children)StudioWorkbench.decorate(card);
    for(const card of host.children)card.onclick=wrap(async()=>{
      pausePreview();
      if(liveScene)go('overview');else if(!source?.file||source.example)await loadSample(previewFrame);else return;
      CPPlots.choose(card.dataset.curve);
    });
    icons();
  }
  metrics.forEach(({series,key,digits},i)=>{
    const card=host.children[i],n=series.steps.get(step);
    card.querySelector('strong').textContent=val(n,digits).replace(/^-/, '−');
    card.title=StudioWorkbench.desc(key)+' · '+(reference?'构型 '+step:Number.isFinite(step)?'MD '+step:'无核步')+' · '+(n==null?'无对应记录':n+' '+quantities[key][1]);
    frameTrend(card,series,step);
  });
}
