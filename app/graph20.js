'use strict';
// Standalone chart workspace. Imports never change the active monitor or input draft.
window.StudioGraphs=(()=>{
  const colors=['#68dacf','#abb1ff','#ffb365','#7dbfff','#e69cd4','#d7da76','#fc897c','#79d696'];
  const paper=['#006e79','#6650bd','#b54913','#2662bd','#ac3487','#75692e','#902d46','#206435'];
  const styles={solid:'实线',dash:'虚线',dot:'点线',points:'散点'};
  const modes={smooth:'移动平均',band:'移动均值 ± 1σ',fit:'线性拟合',derivative:'一阶导数',integral:'累计积分'};
  const dashes={solid:'',dash:'9 6',dot:'2 5',points:''};
  const templateKey='cp2k.graph.templates.v2';
  const num=(v,d=6)=>Number.isFinite(v)?String(+v.toPrecision(d)):'—';
  const tag=(v,n=25)=>v.length>n?v.slice(0,n-1)+'…':v;
  const validColor=v=>/^#[0-9a-f]{6}$/i.test(v);
  const button=(id,text,glyph='')=>`<button type="button" class="btn" id="gs-${id}">${glyph?icon(glyph):''}${text}</button>`;
  const opt=(v,text,active)=>`<option value="${esc(v)}" ${v===active?'selected':''}>${esc(text)}</option>`;
  const select=(id,opts,active)=>`<select id="gs-${id}">${Object.entries(opts).map(([k,v])=>opt(k,v,active)).join('')}</select>`;
  const field=(name,markup)=>`<label><span>${name}</span>${markup}</label>`;
  const number=(id,v,min,max,step='any')=>`<input type="number" id="gs-${id}" value="${v}" min="${min}" max="${max}" step="${step}">`;
  const chartKeyAxis=k=>CPPlots.axis(k);
  const unitOf=k=>quantities[k]?.[1]||'';
  const readable=(name,unit)=>unit?name+' ('+unit+')':name;
  function seriesFromMonitor(record,key,name,linked=false){
    const reference=record.runType==='REFTRAJ'&&key==='distance';
    const xLabel=reference?'构型编号':record===snap?chartKeyAxis(key):record.series[key][0]?.iteration!=null?'SCF 迭代':
      record.series[key][0]?.axis||(['temperature','secondsPerStep','energy','kineticEnergy','totalEnergy','pressure','cellVolume','timeFs','energyDrift','conservedEnergy'].includes(key)&&record.step!=null?'MD 步':'记录');
    const labelY=reference?record.distanceLabel:key==='residual'?record.residualLabel:key==='energy'?record.energyLabel:null;
    const expected=trajectory;
    return {name,points:record.series[key],xLabel,yLabel:labelY||quantities[key]?.[0]||key,unit:reference?record.distanceUnit||'Å':unitOf(key),
      pick:reference?x=>{if(record!==(page==='project'&&!liveScene?exampleCache?.sample:snap))throw Error('当前轨迹已经切换。');return StudioTimeline.locate(x);}:linked&&xLabel==='MD 步'?x=>{if(trajectory!==expected)throw Error('当前轨迹已经切换。');selectStep(x);go('overview');}:null};
  }
  const monitorRecord=()=>page==='project'&&!liveScene&&!project.files.length&&!source?.file?exampleCache?.sample:snap;
  const normalized=v=>String(v).normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  function columnInfo(text){
    // Keep mathematical names such as g(r) and importer's "(2)" suffix intact.
    const m=text.match(/^(.+?)(?:(?:\s+|(?<=\p{Script=Han})|(?=\([A-ZÅ°]))\(([^()]+)\)|\s*\[([^\[\]]+)\])$/u);
    const unit=(m?.[2]||m?.[3]||'').trim();
    return unit&&!/^\d+$/.test(unit)?{label:m[1].trim(),unit}:{label:text,unit:''};
  }
  function curveSources(){
    const entries=[],rec=monitorRecord();
    for(const [key,points] of Object.entries(rec?.series||{})){
      if(!Array.isArray(points)||!points.some(p=>Number.isFinite(p?.x)&&Number.isFinite(p.y)))continue;
      const line=seriesFromMonitor(rec,key,key,rec===snap);
      const name=rec===snap?label(key):line.yLabel;
      const short=name.replace('（动能 + 势能）','');
      const unit=key==='energy'&&rec.energyUnit||line.unit;
      if(rec!==snap&&line.xLabel==='MD 步')line.pick=x=>StudioTimeline.step(x);
      entries.push({key,label:short,unit,name,aliases:[name,quantities[key]?.[0],key==='energy'?'能量':null],
        xLabel:line.xLabel,load:()=>({...line,name:short,yLabel:short,unit})});
    }
    const ref=sheet,data=ref?.data,cols=data?.numericColumns;
    if(cols?.length){
      const x=Number(ref.rec?.options?.xCol??(cols.length>1?cols[0]:-1));
      const xLabel=x===-1?'行号':data.columns[x];
      for(const k of cols){
        if(k===x||!data.rows.some(row=>Number.isFinite(row[k])&&(x===-1||Number.isFinite(row[x]))))continue;
        const name=data.columns[k],{label,unit}=columnInfo(name);
        entries.push({key:'col'+(k+1),label,unit,name,aliases:[name],xLabel,load:()=>{
          const points=CPData.series(data,x,k);
          return {name,xLabel,yLabel:label,unit,points,pick:x===0&&ref.science?.pick?v=>ref.science.pick(v):null};
        }});
      }
    }
    return entries;
  }
  function availableCurves(){
    return curveSources().map(({key,label,unit})=>({key,label,unit}));
  }
  function plot(metrics){
    if(!Array.isArray(metrics)||!metrics.length||metrics.length>12)throw Error('请选择 1 至 12 条曲线。');
    const available=curveSources(),units=[],chosen=[];
    for(const metric of metrics){
      const token=normalized(metric);
      const exact=available.filter(c=>normalized(c.key)===token);
      const matches=exact.length?exact:available.filter(c=>[c.label,...c.aliases].some(v=>v&&normalized(v)===token));
      if(!matches.length)throw Error('当前计算和数据表中没有「'+metric+'」的可绘制数据。输入 @可用指标 查看可选曲线。');
      if(matches.length!==1)throw Error('「'+metric+'」对应多条曲线，请用标识 '+matches.map(c=>c.key).join('、')+' 指定。');
      const item=matches[0];
      if(chosen.includes(item))throw Error('重复选择了「'+item.name+'」。');
      if(chosen.length&&item.xLabel!==chosen[0].xLabel)throw Error('横轴「'+chosen[0].xLabel+'」和「'+item.xLabel+'」不同，请分开绘图。');
      if(!units.includes(item.unit))units.push(item.unit);
      if(units.length>2)throw Error('双轴图最多显示两种单位。当前有 '+units.map(s=>s||'无单位').join('、')+'，请分开绘图。');
      chosen.push(item);
    }
    const lines=chosen.map(c=>{
      const line=c.load();
      if(chosen.some(other=>other!==c&&other.label===c.label))line.name+=' · '+c.key;
      return {...line,axis:c.unit===units[0]?'left':'right'};
    });
    const curves=lines.map(s=>s.name);
    launch(lines);
    return {message:'已绘制 '+curves.join('、')+'。横轴为「'+chosen[0].xLabel+'」。',curves};
  }
  function current(){
    if(page==='tables'&&sheet?.points?.length){
      const ref=sheet;
      return {name:sheet.file.name,points:sheetSeries(),xLabel:sheet.xLabel,yLabel:sheet.yLabel,pick:$('x-col').value==='0'&&sheet.science?.pick?x=>ref.science.pick(x):null};
    }
    const rec=monitorRecord();
    const key=[chartKey,'temperature','energy',...Object.keys(quantities)].find(k=>rec?.series?.[k]?.length);
    if(!key)return null;
    return seriesFromMonitor(rec,key,key==='distance'?rec.distanceLabel||label(key):label(key),rec===snap);
  }
  function tidy(s,i){
    const points=(s.points||s.data||[]).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    if(!points.length)throw Error('没有有效数据点。');
    return {...s,points,name:String(s.name||s.label||'曲线 '+(i+1)),color:validColor(s.color)?s.color:colors[i%colors.length],
      axis:s.axis==='right'?'right':'left',width:2.25,dash:'solid',alpha:1,visible:true};
  }
  function templates(){
    try{const entries=JSON.parse(localStorage.getItem(templateKey));return Array.isArray(entries)?entries:[];}catch{return [];}
  }
  // Embedded single-axis charts share the graph editor's palette, reduction and export.
  function inline(view,series,options){
    const {readout,xLabel,yLabel,title,radial,cutoff}=options;
    const lines=series.map((s,i)=>({...tidy(s,i),dash:i?'dash':'solid'}));
    const base={xlabel:xLabel,left:yLabel,font:12,family:'Segoe UI',grid:true,legend:true};
    const cfg={...base};
    let full,range,axes,drag,frame,hit,hover,cancelled=false;
    const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
    const compact=v=>!v?'0':Math.abs(v)>=1e5||Math.abs(v)<.0001?v.toExponential(2):num(v,6);
    const ticks=(a,b,count)=>{
      const rough=(b-a)/count,power=10**Math.floor(Math.log10(rough));
      const step=([1,2,2.5,5,10].find(f=>f*power>=rough)||10)*power;
      const out=[];
      for(let i=0;i<24;i++){
        const v=(Math.ceil(a/step-1e-8)+i)*step;
        if(v>b+step*1e-8)break;
        out.push(v);
      }
      return out;
    };
    const style=()=>getComputedStyle(view);
    const color=(s,i)=>s.localColor||(i?style().getPropertyValue('--ta-second').trim():style().getPropertyValue('--accent').trim())||colors[i];
    const clearHover=()=>{
      hover=null;hit=null;view.querySelector('.ta-cursor')?.remove();
      readout.textContent='悬停读数　·　拖框放大　·　双击复位';
    };
    function bounds(){
      let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
      for(const s of lines){
        let prev=-Infinity;s.ordered=true;
        for(const p of s.points){
          if(p.x<prev)s.ordered=false;prev=p.x;
          x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);
        }
      }
      if(radial){x0=0;x1=cutoff;}
      else if(x0===x1){x0-=.5;x1+=.5;}
      const pad=y1===y0?Math.max(.1,Math.abs(y1)*.1):(y1-y0)*.07;
      y0=y0>=0&&(radial||y0<=pad)?0:y0-pad;
      full={x:[x0,x1],y:[y0,y1+pad]};range=full;
    }
    const lower=(points,value)=>{
      let lo=0,hi=points.length;
      while(lo<hi){const k=(lo+hi)>>>1;if(points[k].x<value)lo=k+1;else hi=k;}
      return lo;
    };
    function draw(){
      if(cancelled||!view.isConnected)return;
      const w=view.clientWidth,h=view.clientHeight;
      if(!w||!h)return;
      clearHover();drag=null;
      const f=Math.min(cfg.font,Math.max(10,Math.floor((h-23)/6))),[a,b]=range.x,[c,d]=range.y;
      const yt=ticks(c,d,clamp(cfg.ticks?cfg.ticks-1:Math.floor((h-64)/(f+20)),2,Math.max(2,Math.min(10,Math.floor(h/(f+9))))));
      const xt=ticks(a,b,clamp(cfg.ticks?cfg.ticks-1:Math.floor((w-92)/(f*5.7)),2,Math.max(2,Math.min(12,Math.floor(w/(f*4.5))))));
      const left=Math.max(36,...yt.map(v=>compact(v).length*f*.62+13));
      const right=w-Math.max(22,compact(b).length*f*.32+5),top=f+19,bottom=h-f*2-16;
      const W=right-left,H=bottom-top;
      if(W<15||H<15){axes=null;view.textContent='请放大绘图区或收起摘要。';return;}
      const X=x=>left+(x-a)/(b-a)*W,Y=y=>bottom-(y-c)/(d-c)*H;
      const ix=x=>a+(x-left)/W*(b-a),iy=y=>c+(bottom-y)/H*(d-c);
      axes={X,Y,ix,iy,left,right,top,bottom};
      const fg=style().color,grid=style().getPropertyValue('--line').trim()||'#52657a';
      const text=(x,y,v,align='middle',attr='')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+align+'" '+attr+'>'+esc(v)+'</text>';
      const path=(d,s,opacity=1)=>'<path d="'+d+'" fill="none" stroke="'+s+'" opacity="'+opacity+'"/>';
      let svg='<svg xmlns="http://www.w3.org/2000/svg" class="ta-chart" role="img" aria-label="'+esc(title+' · '+cfg.left)+'" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" font-size="'+f+'" font-family="'+esc(cfg.family)+', Microsoft YaHei UI, sans-serif" fill="'+fg+'"><defs><clipPath id="ta-clip"><rect x="'+(left-1)+'" y="'+top+'" width="'+(W+2)+'" height="'+(H+2)+'"/></clipPath></defs>';
      svg+=text(5,f+3,tag(cfg.left,Math.max(9,Math.floor((w-145)/f))),'start','font-weight="550"');
      svg+=text(left+W/2,h-3,tag(cfg.xlabel,Math.floor(W/f)));
      for(const v of yt){
        const y=Y(v);
        if(cfg.grid)svg+=path('M'+left+' '+y+'H'+right,grid,.53);
        svg+=text(left-9,y+.34*f,compact(v),'end')+path('M'+left+' '+y+'h-4',fg,.65);
      }
      for(const v of xt){
        const x=X(v);
        if(cfg.grid)svg+=path('M'+x+' '+top+'V'+bottom,grid,.31);
        svg+=text(x,bottom+f+6,compact(v))+path('M'+x+' '+bottom+'v4',fg,.65);
      }
      svg+=path('M'+left+' '+top+'V'+bottom+'H'+right,fg,.55);
      let cursor=w-9;
      for(let i=lines.length-1;i>=0;i--){
        const line=lines[i],stroke=color(line,i);
        if(cfg.legend&&w>=290){
          const label=tag(line.name,Math.max(4,Math.floor((w*.5/lines.length-24)/f)));
          const size=Math.ceil([...label].reduce((n,ch)=>n+(/[^\x00-\x7f]/.test(ch)?1:.62),0)*f);
          svg+=text(cursor,f+3,label,'end');cursor-=size+6;
          svg+='<path d="M'+cursor+' '+(f*.7)+'h-18" stroke="'+stroke+'" stroke-width="2.5" stroke-dasharray="'+(dashes[line.dash]||'none')+'"/>';cursor-=34;
        }
        const points=line.points,lo=line.ordered?Math.max(0,lower(points,a)-1):0,hi=line.ordered?Math.min(points.length,lower(points,b)+2):points.length;
        const windowed=lo===0&&hi===points.length?points:points.slice(lo,hi);
        line.display=GraphMath.reduce(windowed,Math.max(160,Math.round(W*2)));
        svg+='<g clip-path="url(#ta-clip)" fill="'+stroke+'" opacity="'+line.alpha+'">';
        for(const part of GraphMath.segments(line.display)){
          if(part.length===1||line.dash==='points'){
            for(const p of part)svg+='<circle cx="'+X(p.x)+'" cy="'+Y(p.y)+'" r="'+Math.max(2,line.width)+'"/>';
          }else svg+='<polyline fill="none" stroke="'+stroke+'" stroke-width="'+line.width+'" stroke-dasharray="'+(dashes[line.dash]||'none')+'" stroke-linecap="round" stroke-linejoin="round" points="'+part.map(p=>X(p.x).toFixed(2)+','+Y(p.y).toFixed(2)).join(' ')+'"/>';
        }
        svg+='</g>';
      }
      view.innerHTML=svg+'</svg>';
    }
    function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw);}
    const reset=()=>{range=full;draw();};
    const point=e=>{
      const rect=view.getBoundingClientRect();
      return {x:clamp(e.clientX-rect.left,axes.left,axes.right),y:clamp(e.clientY-rect.top,axes.top,axes.bottom)};
    };
    function nearest(p){
      let best=Infinity;hit=null;
      for(const [i,line] of lines.entries()){
        const pts=line.ordered?line.points:line.display;
        const j=line.ordered?lower(pts,axes.ix(p.x)):0;
        const start=Math.max(0,j-1),end=line.ordered?Math.min(pts.length,j+1):pts.length;
        for(let k=start;k<end;k++){
          const v=pts[k],x=axes.X(v.x),y=axes.Y(v.y),d=(x-p.x)**2+(y-p.y)**2;
          if(x<axes.left||x>axes.right||y<axes.top||y>axes.bottom||d>=best)continue;
          best=d;hit={x,y,v,line,i};
        }
      }
      if(!hit)return clearHover();
      const {v,line,x,y,i}=hit;
      view.querySelector('.ta-cursor')?.remove();
      const col=color(line,i);
      view.querySelector('svg').insertAdjacentHTML('beforeend','<g class="ta-cursor"><path d="M'+x+' '+axes.top+'V'+axes.bottom+'" stroke="'+col+'" stroke-dasharray="4 4" opacity=".75"/><circle cx="'+x+'" cy="'+y+'" r="3.5" fill="'+col+'" stroke="'+style().color+'"/></g>');
      readout.textContent=line.name+'　·　'+cfg.xlabel+' '+num(v.x,8)+'　·　'+cfg.left+' '+num(v.y,8);
      return hit;
    }
    view.onpointerdown=e=>{
      if(!axes||e.button!==0)return;
      drag={...point(e),id:e.pointerId};view.setPointerCapture(e.pointerId);clearHover();
    };
    view.onpointermove=e=>{
      if(!axes)return;
      const p=point(e);
      if(!drag){
        if(!hover)requestAnimationFrame(()=>{if(hover&&!cancelled&&!drag)nearest(hover);hover=null;});
        hover=p;return;
      }
      view.querySelector('.ta-box')?.remove();
      view.querySelector('svg').insertAdjacentHTML('beforeend','<rect class="ta-box" x="'+Math.min(p.x,drag.x)+'" y="'+Math.min(p.y,drag.y)+'" width="'+Math.abs(p.x-drag.x)+'" height="'+Math.abs(p.y-drag.y)+'" fill="currentColor" fill-opacity=".12" stroke="currentColor"/>');
    };
    view.onpointerup=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const p=point(e),start=drag;drag=null;view.querySelector('.ta-box')?.remove();
      const dx=Math.abs(p.x-start.x),dy=Math.abs(p.y-start.y);
      if(dx<5&&dy<5){nearest(p);return;}
      const next={...range};
      if(dx>=5)next.x=[axes.ix(Math.min(start.x,p.x)),axes.ix(Math.max(start.x,p.x))];
      if(dy>=5)next.y=[axes.iy(Math.max(start.y,p.y)),axes.iy(Math.min(start.y,p.y))];
      if(['x','y'].every(k=>next[k][1]-next[k][0]>(full[k][1]-full[k][0])*1e-10)){range=next;draw();}
    };
    view.onpointercancel=view.onlostpointercapture=()=>{drag=null;view.querySelector('.ta-box')?.remove();};
    view.onpointerleave=()=>{if(!drag)clearHover();};
    view.ondblclick=reset;
    function editor(){
      launch(lines.map((s,i)=>({...s,color:color(s,i),inlineIndex:i})),{...options,style:cfg,
        bounds:range===full?{}:{x:range.x,left:range.y},
        apply:(next,curves,limits)=>{
          Object.assign(cfg,{xlabel:next.xlabel,left:next.left||yLabel,grid:next.grid,legend:next.legend,font:next.font,ticks:next.ticks,family:next.family});
          const heading=view.parentElement.querySelector('.ta-plot-head strong');
          if(heading){heading.textContent=next.title||title;heading.title=heading.textContent;}
          for(const line of curves){
            const s=lines[line.inlineIndex];if(!s)continue;
            Object.assign(s,{name:line.name,localColor:line.color,width:line.width,dash:line.dash,alpha:line.alpha});
          }
          range={x:limits.x||full.x,y:limits.left||full.y};draw();
        }});
    }
    async function save(){
      const svg=view.querySelector('svg')?.cloneNode(true);
      if(!svg)return;
      svg.querySelector('.ta-box')?.remove();svg.querySelector('.ta-cursor')?.remove();
      const bg=style().getPropertyValue('--dock').trim()||'#162033';
      svg.insertAdjacentHTML('afterbegin','<rect width="100%" height="100%" fill="'+bg+'"/>');
      svg.insertAdjacentHTML('afterbegin','<title>'+esc(title)+'</title>');
      await api.save(title.replace(/[\\/:*?"<>|]/g,'_')+'.svg',new XMLSerializer().serializeToString(svg));
    }
    view.oncontextmenu=e=>{
      e.preventDefault();e.stopPropagation();
      const nearestHit=axes&&nearest(point(e));
      const items=[['sliders-horizontal','编辑曲线与坐标轴',editor],['scan','恢复全图',reset],['download','导出当前图 · SVG',save]];
      if(nearestHit?.line.pick)items.push(['locate','定位对应结构',()=>nearestHit.line.pick(nearestHit.v.x)]);
      if(window.StudioPanes?.detach)items.push(['panels-top-left','在独立窗口查看',()=>StudioPanes.detach('ta-chart')]);
      if(window.StudioPanes?.edit)items.push(null,['palette','面板外观',()=>StudioPanes.edit('ta-chart')]);
      StudioWorkbench.menu(e.clientX,e.clientY,items);
    };
    const observer=new ResizeObserver(schedule);observer.observe(view);
    const theme=new MutationObserver(schedule);theme.observe(view.parentElement,{attributes:true,attributeFilter:['style','class']});theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-palette','data-finish','style']});
    bounds();draw();
    return {editor,reset,save,update(rows){
      rows.forEach((row,i)=>{lines[i].points=row.points;});bounds();draw();
    },dispose(){cancelled=true;cancelAnimationFrame(frame);observer.disconnect();theme.disconnect();}};
  }
  let active;
  function launch(series,options={},compare=false){
    const list=series.map(tidy);
    if(options.apply)for(const [i,s] of list.entries()){
      const src=series[i];Object.assign(s,{width:src.width,dash:src.dash,alpha:src.alpha});
    }
    active?.close();const dialog=document.createElement('dialog');dialog.id='graph20';active=dialog;
    const cfg={title:options.title||'',xlabel:options.xLabel||list[0]?.xLabel||'X',
      left:options.yLabel||'',right:'',font:16,family:'Segoe UI',ticks:6,paper:false,grid:true,legend:true,...options.style};
    let selected=0,range={...options.bounds},axes=null,drag=null,pairs=[],section='',destroyed=false,pairEpoch=0,tabEpoch=0;
    const selectedLine=()=>list[selected];
    const sources=[],inputs=[],models=[],logs=[];
    const el=k=>dialog.querySelector('#gs-'+k);
    const event=(id,type,handler)=>el(id).addEventListener(type,guard(handler));
    const click=(id,handler)=>event(id,'click',handler);
    const message=s=>{if(!destroyed)el('notice').textContent=s;};
    function guard(fn){return async e=>{try{message('');await fn(e);}catch(err){message(displayError(err));}};}
    const close=()=>dialog.close();
    dialog.innerHTML=`<header><nav>${[['plot','科研绘图'],['logs','算例曲线'],['models','并排结构'],['inputs','输入差异']].map(([key,text])=>`<button data-gtab="${key}">${text}</button>`).join('')}</nav>
      <span class="push"></span>${button('import','添加文件','folder-open')}<button class="icon" id="gs-close" title="关闭">${icon('x')}</button></header>
      <div id="gs-body"></div><footer><span id="gs-notice" role="status"></span><span class="push"></span><div id="gs-output">${options.apply?button('apply-style','应用外观到分析页','check'):''}
        ${select('format',{svg:'SVG · 矢量图',png:'PNG · 3200 px',pdf:'PDF · 高清位图',xlsx:'Excel · 曲线数据'},'svg')}${button('export','导出','download')}</div></footer>`;
    document.body.append(dialog);
    function clearModels(){pairEpoch++;pairs.forEach(p=>p.viewer.dispose());pairs=[];}
    dialog.addEventListener('close',()=>{document.dispatchEvent(new Event('wb-refresh'));destroyed=true;clearModels();dialog.remove();if(active===dialog)active=null;},{once:true});
    click('close',close);
    if(options.apply)click('apply-style',()=>{
      if(list.length!==series.length||list.some((s,i)=>s.inlineIndex!==i||s.axis!=='left'||!s.visible))
        throw Error('分析页仅使用原始曲线和共用左轴。请恢复曲线和左轴，或在这里直接导出。');
      options.apply(cfg,list,range);close();
    });
    dialog.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();close();}};
    const table=(head,rows)=>`<div class="gs-table"><table><thead><tr>${head.map(h=>'<th>'+esc(h)+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
    for(const b of dialog.querySelectorAll('[data-gtab]'))b.onclick=guard(()=>tab(b.dataset.gtab));
    function tab(next){
      clearModels();drag=null;section=next;tabEpoch++;
      for(const b of dialog.querySelectorAll('[data-gtab]'))b.setAttribute('aria-pressed',String(b.dataset.gtab===section));
      el('output').hidden=section!=='plot'||!list.length;
      if(next==='plot')plotPane();else if(next==='logs')logPane();else if(next==='models')modelPane();else inputPane();
      icons();
    }
    const empty=label=>`<div class="gs-empty">${icon('folder-open')}<strong>${label}</strong><button class="btn" id="gs-pick">添加文件</button></div>`;
    function suggest(line){
      if(!list.length)return 'left';
      const same=list.find(r=>r.unit===line.unit&&r.yLabel===line.yLabel);
      if(same)return same.axis;
      return !list.some(r=>r.axis==='right')&&line.unit!==list[0].unit?'right':'left';
    }
    function append(line){
      if(!list.length)cfg.xlabel=line.xLabel||'X';
      list.push(tidy({...line,axis:line.axis||suggest(line)},list.length));selected=list.length-1;range={};
    }
    function addSources(){
      sources.length=0;
      for(const item of curveSources())if(!list.length||item.xLabel===list[0].xLabel)sources.push(item);
    }
    function plotPane(){
      addSources();
      if(!list.length){el('body').innerHTML=empty('添加计算日志、能量文件或数值表');click('pick',()=>el('import').click());return;}
      const s=selectedLine(),tpl=templates();
      el('body').innerHTML=`<section class="gs-layout"><div class="gs-canvas">
        <div class="gs-toolbar">${button('reset','全图','scan')}${button('edit-toggle','样式','panel-right')}<span id="gs-status"></span><span class="push"></span>
          <button class="icon" title="切换白底 / 深色" id="gs-theme">${icon(cfg.paper?'moon':'sun')}</button></div>
        <div id="gs-view" title="拖动框选放大，双击恢复。单击数据点查看对应结构。"></div>
        <div id="gs-readout"></div><div id="gs-stats"></div>
      </div><div id="gs-divider" role="separator" tabindex="0" aria-orientation="vertical" aria-label="样式栏宽度" title="拖动调整宽度，双击恢复"></div><aside id="gs-editor">
      <div class="gs-label">曲线</div>
      <div id="gs-series">${list.map((r,i)=>`<div class="gs-series-row" data-i="${i}" data-active="${i===selected}">
        <button data-visibility title="显示或隐藏">${icon(r.visible?'eye':'eye-off')}</button><button data-choose title="${esc(r.name)}"><i style="background:${r.color}"></i><span>${esc(r.name)}</span></button>
        <button data-remove title="移除" ${list.length<2?'disabled':''}>${icon('x')}</button></div>`).join('')}</div>
      ${sources.length?`<div class="gs-add"><select id="gs-source">${sources.map((v,i)=>opt(i,v.name)).join('')}</select>${button('add','叠加','plus')}</div>`:''}
      <div class="gs-settings">${field('名称',`<input id="gs-name" value="${esc(s.name)}" maxlength="100">`)}
      ${field('纵轴',select('axis',{left:'左轴',right:'右轴'},s.axis))}
      ${field('线型',select('dash',styles,s.dash))}
      ${field('颜色',`<input type="color" id="gs-color" value="${s.color}">`)}
      ${field('线宽',number('width',s.width,.5,12,.25))}
      ${field('不透明度',number('alpha',Math.round(s.alpha*100),5,100,1))}</div>
      <details open><summary>数据处理</summary><div class="gs-add">${select('transform',modes,'smooth')}${number('span',5,1,999,2)}${button('apply','生成')}</div><div id="gs-equation"></div></details>
      <details><summary>标题与坐标轴</summary><div class="gs-settings">
      ${Object.entries({title:'图标题',xlabel:'横轴',left:'左轴',right:'右轴'}).map(([k,v])=>field(v,`<input id="gs-${k}" maxlength="100" value="${esc(cfg[k])}">`)).join('')}
      ${field('字体',select('family',{'Segoe UI':'Segoe UI',Arial:'Arial','Times New Roman':'Times New Roman',Consolas:'Consolas'},cfg.family))}
      ${field('字号',number('font',cfg.font,11,24,1))}${field('刻度数',number('ticks',cfg.ticks,3,10,1))}
      ${field('网格',`<input id="gs-grid" type="checkbox" ${cfg.grid?'checked':''}>`)}
      ${field('图例',`<input id="gs-legend" type="checkbox" ${cfg.legend?'checked':''}>`)}</div>
      <div id="gs-range"></div>${button('bounds','应用范围')}</details>
      <details><summary>绘图模板</summary><div class="gs-add"><input id="gs-template" placeholder="模板名称" maxlength="36">${button('save','保存')}</div>
      ${tpl.length?`<div class="gs-add"><select id="gs-templates">${tpl.map((t,i)=>opt(i,t.name)).join('')}</select>${button('load','应用')}${button('delete','','trash-2')}</div>`:''}</details>
      </aside></section>`;

      const pane=el('editor').parentElement,divider=el('divider'),toggle=el('edit-toggle');
      const resize=w=>{
        const width=Math.round(Math.max(244,Math.min(495,w,pane.clientWidth*.58)));
        dialog.style.setProperty('--gs-width',width+'px');
      };
      const drawer=open=>{
        pane.classList.toggle('gs-wide',!open);toggle.setAttribute('aria-pressed',String(open));
      };
      const pref=templateKey+'.editor';
      try{const w=+localStorage.getItem(pref);if(w)resize(w);}catch{}
      drawer(true);
      toggle.onclick=()=>drawer(pane.classList.contains('gs-wide'));
      divider.onpointerdown=e=>{if(!e.button){e.preventDefault();divider.setPointerCapture(e.pointerId);}};
      divider.onpointermove=e=>{if(divider.hasPointerCapture(e.pointerId))resize(pane.getBoundingClientRect().right-e.clientX);};
      const saveWidth=()=>{try{localStorage.setItem(pref,el('editor').clientWidth);}catch{}};
      divider.onlostpointercapture=saveWidth;
      divider.ondblclick=()=>{dialog.style.removeProperty('--gs-width');try{localStorage.removeItem(pref);}catch{}};
      divider.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(el('editor').clientWidth+(e.key==='ArrowLeft'?12:-12));saveWidth();}};
      el('view').oncontextmenu=e=>{e.preventDefault();drawer(true);el('name').focus();el('name').select();};
      for(const row of el('series').children){
        const i=+row.dataset.i;
        row.querySelector('[data-choose]').onclick=guard(()=>{selected=i;tab('plot');});
        row.querySelector('[data-visibility]').onclick=guard(()=>{list[i].visible=!list[i].visible;tab('plot');});
        row.querySelector('[data-remove]').onclick=guard(()=>{list.splice(i,1);selected=Math.max(0,selected-(selected>=i?1:0));range={};tab('plot');});
      }
      if(sources.length)click('add',()=>{append(sources[+el('source').value].load());tab('plot');});
      for(const [keys,obj] of [[['name','axis','color','dash','width','alpha'],s],[['title','xlabel','left','right','font','family','grid','legend','ticks'],cfg]]){
        for(const k of keys)event(k,'change',()=>{
          const input=el(k);
          if(!input.checkValidity()||input.type==='number'&&!input.value)throw Error('请检查数值范围。');
          obj[k]=input.type==='checkbox'?input.checked:input.type==='number'?+input.value/(k==='alpha'?100:1):input.value;
          if(k==='name'||k==='color'){
            const row=el('series').children[selected],label=row.querySelector('[data-choose]');
            label.title=s.name;label.querySelector('span').textContent=s.name;label.querySelector('i').style.background=s.color;
          }
          if(k==='axis')range={};
          draw();
        });
      }
      if(s.fits?.length)el('equation').textContent=s.fits.length===1?
        'y = '+num(s.fits[0].slope)+' x '+(s.fits[0].intercept<0?'− ':'+ ')+num(Math.abs(s.fits[0].intercept))+'   ·   R² '+num(s.fits[0].r2):s.fits.length+' 个区间独立拟合';
      event('transform','change',()=>{el('span').hidden=!['band','smooth'].includes(el('transform').value);});
      click('apply',()=>{
        const mode=el('transform').value,span=el('span').hidden?5:+el('span').value;
        const {points,fits}=GraphMath.derive(s.points.map(({lo,hi,...p})=>p),mode,span);
        const diff=mode==='derivative',mixed=diff||mode==='integral';
        const yLabel=mixed?(diff?'d('+s.yLabel+')/d('+cfg.xlabel+')':'∫ '+s.yLabel+' d('+cfg.xlabel+')'):s.yLabel;
        const unit=mixed?(s.unit||'')+(diff?' / ':' × ')+cfg.xlabel:s.unit;
        const name=s.name+' · '+modes[mode]+(el('span').hidden?'':' ('+span+')');
        append({name,points,fits,xLabel:s.xLabel,yLabel,unit,axis:mixed?(s.axis==='left'?'right':'left'):s.axis,pick:s.pick});
        tab('plot');
      });
      click('theme',()=>{
        cfg.paper=!cfg.paper;
        list.forEach((line,i)=>{if(line.color===(cfg.paper?colors:paper)[i%colors.length])line.color=(cfg.paper?paper:colors)[i%colors.length];});
        tab('plot');
      });
      click('reset',()=>{range={};draw();});
      click('bounds',()=>{
        const next={};
        for(const k of ['x','left','right'])if(el(k+'-0')){
          const a=el(k+'-0').valueAsNumber,b=el(k+'-1').valueAsNumber;
          if(!Number.isFinite(a)||!Number.isFinite(b)||!(b>a))throw Error('每个坐标轴的上限应大于下限。');
          next[k]=[a,b];
        }
        range=next;draw();
      });
      click('save',()=>{
        const name=el('template').value.trim();
        if(!name)throw Error('请输入模板名称。');
        const data={name,cfg,lines:list.map(({color,dash,axis,width,alpha})=>({color,dash,axis,width,alpha}))};
        localStorage.setItem(templateKey,JSON.stringify([data,...tpl.filter(t=>t.name!==name)].slice(0,30)));
        tab('plot');message('已保存模板「'+name+'」。');
      });
      if(tpl.length){
        click('delete',()=>{tpl.splice(+el('templates').value,1);localStorage.setItem(templateKey,JSON.stringify(tpl));tab('plot');});
        click('load',()=>{
          const {cfg:c,lines}=tpl[+el('templates').value];
          for(const k of ['title','xlabel','left','right'])cfg[k]=String(c[k]||'').slice(0,100);
          for(const k of ['paper','grid'])cfg[k]=!!c[k];cfg.legend=c.legend!==false;
          if(['Segoe UI','Arial','Times New Roman','Consolas'].includes(c.family))cfg.family=c.family;
          if(Number.isInteger(c.ticks)&&c.ticks>=3&&c.ticks<=10)cfg.ticks=c.ticks;
          if(Number.isInteger(c.font)&&c.font>=11&&c.font<=24)cfg.font=c.font;
          lines.slice(0,list.length).forEach((v,i)=>{
            if(validColor(v.color)&&Object.hasOwn(styles,v.dash)&&['left','right'].includes(v.axis)&&
              Number.isFinite(v.width)&&v.width>=.5&&v.width<=12&&Number.isFinite(v.alpha)&&v.alpha>=.05&&v.alpha<=1)
              Object.assign(list[i],{color:v.color,dash:v.dash,axis:v.axis,width:v.width,alpha:v.alpha});
          });
          range={};tab('plot');
        });
      }
      draw();interactions();
    }
    function draw(){
      const lines=list.filter(s=>s.visible),view=el('view');
      el('output').hidden=!lines.length;
      if(!lines.length){
        axes=null;view.textContent='所有曲线已隐藏';
        for(const k of ['status','range','readout','stats'])el(k).replaceChildren();
        return;
      }
      const sides=['left','right'].filter(k=>lines.some(s=>s.axis===k));
      const extent=k=>{
        if(range[k])return range[k];
        let min=Infinity,max=-Infinity;
        for(const line of lines)if(k==='x'||k===line.axis)for(const p of line.points){
          min=Math.min(min,k==='x'?p.x:p.lo??p.y);max=Math.max(max,k==='x'?p.x:p.hi??p.y);
        }
        const pad=min===max?Math.max(1,Math.abs(min)*.03):(max-min)*(k==='x'?.01:.055);
        if(options.radial&&k==='x'&&min>=0&&max<=options.cutoff)return [0,options.cutoff];
        if(options.radial&&min>=0&&min<=pad&&k!=='x')return [0,max+pad];
        return [min-pad,max+pad];
      };
      const bounds=Object.fromEntries(['x',...sides].map(k=>[k,extent(k)]));
      const f=cfg.font,columns=Math.max(2,Math.floor(1000/(f*15))),maxLegend=columns*4;
      const legend=cfg.legend?lines.slice(0,maxLegend):[];
      const x0=sides.includes('left')?Math.round(f*6.3+26):40,x1=sides.includes('right')?1040-Math.round(f*6.3+26):1003;
      const y0=(cfg.title?f*2.2:0)+22+Math.ceil(legend.length/columns)*(f+9),y1=600-f*3.6-18;
      const scale=(value,k)=>{
        const [lo,hi]=bounds[k],t=(value-lo)/(hi-lo);
        return k==='x'?x0+t*(x1-x0):y1-t*(y1-y0);
      };
      const inv=(v,k)=>{
        const [lo,hi]=bounds[k];return lo+(hi-lo)*(k==='x'?(v-x0)/(x1-x0):(y1-v)/(y1-y0));
      };
      axes={lines,sides,x0,x1,y0,y1,scale,inv,bounds};
      const fg=cfg.paper?'#1e2830':'#d3e1ec',bg=cfg.paper?'#ffffff':'#131b26',grid=cfg.paper?'#d9dfe5':'#2c3949';
      const text=(x,y,value,anchor='middle',attrs='')=>`<text x="${x}" y="${y}" text-anchor="${anchor}" ${attrs}>${esc(value)}</text>`;
      const path=(d,stroke=fg,width=1,props='')=>`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" ${props}/>`;
      let svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 600" width="1040" height="600" font-family="${esc(cfg.family)}, Microsoft YaHei UI, sans-serif" font-size="${f}" fill="${fg}">
        <rect width="1040" height="600" fill="${bg}"/><defs><clipPath id="gs-clip"><rect x="${x0}" y="${y0}" width="${x1-x0}" height="${y1-y0}"/></clipPath></defs>`;
      if(cfg.title)svg+=text(520,f*1.5,tag(cfg.title,Math.floor(940/f)),'middle','font-weight="600" font-size="'+f*1.3+'"');
      for(const [i,s] of legend.entries()){
        const x=32+(i%columns)*980/columns,y=(cfg.title?f*2.2:0)+f+5+Math.floor(i/columns)*(f+9);
        svg+=path(`M${x} ${y-5}h24`,s.color,Math.max(2,s.width),`stroke-dasharray="${dashes[s.dash]||'none'}"`);
        svg+=text(x+32,y,i+1===maxLegend&&lines.length>maxLegend?'另有 '+(lines.length-maxLegend+1)+' 条曲线':tag(s.name,Math.floor((980/columns-40)/(.83*f))),'start');
      }
      for(const k of ['x',...sides]){
        const [lo,hi]=bounds[k],left=k==='left',x=left?x0:x1;
        for(let i=0;i<cfg.ticks;i++){
          const v=lo+(hi-lo)*i/(cfg.ticks-1),p=scale(v,k);
          const tick=Math.abs(v)<1e-12*(hi-lo)?'0':num(v,Math.min(13,Math.max(4,Math.ceil(Math.log10(Math.abs(v)/(hi-lo)))+3)));
          if(k==='x'){
            if(cfg.grid)svg+=path(`M${p} ${y0}V${y1}`,grid);
            svg+=path(`M${p} ${y1}v6`)+text(p,y1+f+10,tick);
          }else{
            if(cfg.grid&&k===sides[0])svg+=path(`M${x0} ${p}H${x1}`,grid);
            svg+=path(`M${x} ${p}h${left?-6:6}`)+text(x+(left?-10:10),p+.32*f,tick,left?'end':'start');
          }
        }
        if(k==='x')svg+=text((x0+x1)/2,584,cfg.xlabel);
        else{
          const names=[...new Set(lines.filter(s=>s.axis===k).map(s=>readable(s.yLabel||s.name,s.unit)))];
          const label=cfg[k]||names.join(' · '),lx=left?f+6:1033-f,ly=(y0+y1)/2;
          svg+=text(lx,ly,tag(label,Math.floor((y1-y0)/(.7*f))),'middle',`transform="rotate(${left?-90:90} ${lx} ${ly})"`);
        }
      }
      svg+=path(`M${x0} ${y0}V${y1}H${x1}V${y0}Z`,fg,1.1);
      svg+='<g clip-path="url(#gs-clip)">';
      for(const s of lines){
        const coord=(p,k='y')=>scale(p.x,'x').toFixed(2)+' '+scale(p[k],s.axis).toFixed(2);
        svg+=`<g data-curve-line="" fill="${s.color}" opacity="${s.alpha}">`;
        // Bound mouse picking to what was painted, keeping the full series for export and fitting.
        const ordered=s.ordered??=s.points.every((p,i,a)=>!i||p.x>=a[i-1].x);
        const points=ordered&&range.x?s.points.filter((p,i,a)=>(i===0||a[i-1].x<=range.x[1])&&(i===a.length-1||a[i+1].x>=range.x[0])):s.points;
        s.rendered=GraphMath.reduce(points,Math.max(512,Math.round((x1-x0)*3)));
        for(const piece of GraphMath.segments(s.rendered)){
          if(piece[0].lo!=null)svg+=`<path d="M${piece.map(p=>coord(p,'lo')).join('L')}L${piece.slice().reverse().map(p=>coord(p,'hi')).join('L')}Z" fill-opacity=".22"/>`;
          if(piece.length===1||s.dash==='points'){
            for(const p of piece)svg+=`<circle cx="${scale(p.x,'x')}" cy="${scale(p.y,s.axis)}" r="${Math.max(2,s.width)}"/>`;
          }else svg+=path('M'+piece.map(p=>coord(p)).join('L'),s.color,s.width,`stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${dashes[s.dash]||'none'}"`);
        }
        svg+='</g>';
      }
      view.innerHTML=svg+'</g></svg>';view.style.background=bg;
      el('status').textContent=lines.length+' 条曲线';
      const s=selectedLine(),vs=GraphMath.stats(s.points.filter(p=>p.x>=bounds.x[0]&&p.x<=bounds.x[1]));
      el('readout').textContent=tag(s.name,60)+(s.unit?'  ·  '+s.unit:'');
      el('stats').innerHTML=vs?Object.entries({'点数':vs.n,'最小值':vs.min,'最大值':vs.max,'平均值':vs.mean,'标准差 σ':vs.sigma}).map(([k,v])=>`<span>${k}<b>${num(v,8)}</b></span>`).join(''):'区间内无采样点';
      el('range').innerHTML=Object.entries(bounds).map(([k,values])=>field(({x:'横轴',left:'左轴',right:'右轴'})[k],
        values.map((v,i)=>`<input id="gs-${k}-${i}" type="number" step="any" value="${v}" aria-label="${i?'上限':'下限'}">`).join(''))).join('');
    }

    function interactions(){
      const view=el('view');
      const local=e=>{
        const svg=view.querySelector('svg'),p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
        return {x:Math.min(axes.x1,Math.max(axes.x0,p.x)),y:Math.min(axes.y1,Math.max(axes.y0,p.y))};
      };
      function nearest(p){
        let result=null,best=Infinity;
        for(const s of axes.lines)for(const point of s.rendered){
          if(point.x<axes.bounds.x[0]||point.x>axes.bounds.x[1])continue;
          const x=axes.scale(point.x,'x'),y=axes.scale(point.y,s.axis);
          if(y>axes.y1||y<axes.y0)continue;
          const d=(x-p.x)**2+(y-p.y)**2;
          if(d<best){best=d;result={s,point,d};}
        }
        if(result)el('readout').textContent=tag(result.s.name,40)+'    ·    '+cfg.xlabel+'   '+num(result.point.x,9)+'    ·    '+num(result.point.y,9)+' '+(result.s.unit||'');
        return result;
      }
      view.onpointerdown=e=>{
        if(!axes||e.button!==0)return;
        const {x,y}=local(e);drag={x,y,id:e.pointerId};view.setPointerCapture(e.pointerId);
      };
      view.onpointermove=e=>{
        if(!axes)return;
        const p=local(e);
        if(!drag){nearest(p);return;}
        view.querySelector('.gs-selection')?.remove();
        view.querySelector('svg').insertAdjacentHTML('beforeend',`<rect class="gs-selection" x="${Math.min(p.x,drag.x)}" y="${Math.min(p.y,drag.y)}" width="${Math.abs(p.x-drag.x)}" height="${Math.abs(p.y-drag.y)}" fill="#54c9d2" fill-opacity=".18" stroke="#54c9d2"/>`);
      };
      view.onpointerup=guard(async e=>{
        if(!drag||!axes)return;
        const start=drag,p=local(e);drag=null;
        view.querySelector('.gs-selection')?.remove();
        const dx=Math.abs(start.x-p.x),dy=Math.abs(start.y-p.y);
        if(dx>6||dy>6){
          for(const k of ['x',...axes.sides]){
            if(k==='x'?dx<6:dy<6)continue;
            const coord=k==='x'?'x':'y';
            const a=axes.inv(start[coord],k),b=axes.inv(p[coord],k);
            if(a!==b)range[k]=[Math.min(a,b),Math.max(a,b)];
          }
          draw();return;
        }
        const hit=nearest(p);
        if(hit?.s.pick&&hit.d<=225){close();await wrap(()=>hit.s.pick(hit.point.x))();}
      });
      view.onpointercancel=view.onlostpointercapture=()=>{drag=null;view.querySelector('.gs-selection')?.remove();};
      view.ondblclick=()=>{range={};draw();};
    }
    async function graphic(format){
      const svg=el('view').querySelector('svg')?.cloneNode(true);
      if(!svg)throw Error('请先显示要导出的曲线。');
      svg.querySelector('.gs-selection')?.remove();
      const xml=new XMLSerializer().serializeToString(svg);
      if(format==='svg')return xml;
      const image=new Image();
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
      await image.decode();
      const canvas=document.createElement('canvas');
      canvas.width=3200;canvas.height=Math.round(3200*600/1040);
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,format==='pdf'?'image/jpeg':'image/png',.97));
      if(!blob)throw Error('图像导出失败。');
      const bytes=new Uint8Array(await blob.arrayBuffer());
      return format==='pdf'?GraphMath.jpegPdf(bytes,canvas.width,canvas.height):bytes;
    }
    click('export',async()=>{
      const format=el('format').value,file=(cfg.title||'cp2k-plot').replace(/[\\/:*?"<>|]/g,'_')+'.'+format;
      const out=el('export');out.disabled=true;
      try{
        const bytes=format==='xlsx'?CPExcel.write(list.filter(s=>s.visible).map(s=>{
          const extras=['lo','hi','cycle','iteration','frame'].filter(k=>s.points.some(p=>p[k]!=null));
          return {name:s.name,columns:[cfg.xlabel,readable(s.yLabel||s.name,s.unit),...extras],rows:s.points.map(p=>[p.x,p.y,...extras.map(k=>p[k])])};
        })):await graphic(format);
        if(await api.save(file,bytes))message('已导出 '+file);
      }finally{out.disabled=false;}
    });
    function logPane(){
      if(!logs.length){el('body').innerHTML=empty('添加 .out、.log 或 .ener 文件');click('pick',()=>el('import').click());return;}
      const candidates=Object.keys(quantities).filter(k=>logs.some(l=>l.record.series?.[k]?.length));
      const key=candidates.includes(chartKey)?chartKey:candidates[0];
      el('body').innerHTML=`<div class="gs-compare"><div class="gs-toolbar">指标
        ${select('metric',Object.fromEntries(candidates.map(k=>[k,quantities[k][0]])),key)}<span class="push"></span>
        ${button('overlay','对比所选曲线','chart-no-axes-combined')}</div><div id="gs-records"></div></div>`;
      const selectedLogs=new Set(logs);
      const update=()=>{
        const k=el('metric').value;
        el('records').innerHTML=table(['算例','横轴','数据点','末值 · '+(unitOf(k)||'—'),'均值','标准差 σ','平均步时 / s'],
          logs.map(({name,record})=>{
            const p=record.series[k]||[],stats=GraphMath.stats(p);
            return [name,p.length?seriesFromMonitor(record,k,name).xLabel:'—',p.length,num(p.at(-1)?.y,8),num(stats?.mean,8),num(stats?.sigma),num(GraphMath.stats(record.series.secondsPerStep||[])?.mean)];
          }));
        el('records').querySelectorAll('tbody tr').forEach((row,i)=>{
          const check=document.createElement('input');check.type='checkbox';check.checked=selectedLogs.has(logs[i])&&!!logs[i].record.series[k]?.length;
          check.disabled=!logs[i].record.series[k]?.length;check.onchange=()=>check.checked?selectedLogs.add(logs[i]):selectedLogs.delete(logs[i]);
          const label=document.createElement('label');label.append(check,row.cells[0].textContent);row.cells[0].replaceChildren(label);
        });
      };
      update();event('metric','change',update);
      click('overlay',()=>{
        const k=el('metric').value;
        const chosen=logs.filter(l=>selectedLogs.has(l)&&l.record.series[k]?.length);
        if(!chosen.length)throw Error('请勾选至少一个有数据的算例。');
        const curves=chosen.map(l=>seriesFromMonitor(l.record,k,l.name,l.record===snap));
        if(new Set(curves.map(v=>v.xLabel)).size>1||k==='residual'&&new Set(chosen.map(l=>l.record.residualKind)).size>1||
          k==='energy'&&new Set(curves.map(v=>v.yLabel)).size>1)throw Error('所选算例的横轴或物理量定义不同，请分开比较。');
        list.length=0;for(const curve of curves)append(curve);selected=0;
        Object.assign(cfg,{title:'',xlabel:curves[0].xLabel,left:'',right:''});tab('plot');
      });
    }
    function inputPane(){
      if(inputs.length<2){el('body').innerHTML=empty(inputs.length?'已载入 '+esc(inputs[0].name)+'，再添加一份输入文件':'添加两份以上 CP2K 输入文件');click('pick',()=>el('import').click());return;}
      const diff=GraphMath.differences(inputs);
      el('body').innerHTML=`<div class="gs-compare"><div class="gs-toolbar"><strong>${diff.length} 项差异</strong><span class="push"></span>
        <input type="search" placeholder="筛选参数路径" id="gs-filter"></div><div id="gs-diff"></div></div>`;
      const showDiff=()=>{
        const q=el('filter').value.trim().toLowerCase(),found=diff.filter(r=>r.key.toLowerCase().includes(q));
        el('diff').innerHTML=table(['参数路径',...inputs.map(r=>r.name)],found.slice(0,2000).map(r=>[r.key,...r.values]));
        if(found.length>2000)message('共 '+found.length+' 项差异，显示前 2000 项。可按路径筛选。');
      };
      event('filter','input',showDiff);showDiff();
    }
    function modelPane(){
      if(!models.length){el('body').innerHTML=empty('添加结构或轨迹文件');click('pick',()=>el('import').click());return;}
      const indices=[0,models.length-1];
      el('body').innerHTML=`<div class="gs-compare"><div class="gs-toolbar">
        <label><input type="checkbox" id="gs-camera" checked> 同步视角</label>
        <label><input type="checkbox" id="gs-lock"> 同步帧序号</label><span class="push"></span>
        ${button('home','复位','scan')}</div><div id="gs-pair">${indices.map((n,i)=>`<div class="gs-model">
          <select id="gs-model-${i}">${models.map((m,j)=>opt(j,m.name,j===n?j:-1)).join('')}</select>
          <div class="gs-stage" id="gs-stage-${i}"></div>
          <div class="gs-slider"><input type="range" id="gs-slider-${i}" min="1" max="1"><output id="gs-count-${i}"></output></div>
          </div>`).join('')}</div></div>`;
      const epoch=pairEpoch;
      const sync=i=>{
        if(epoch!==pairEpoch||!pairs[1-i]||!el('camera').checked)return;
        pairs[1-i].viewer.setCamera(pairs[i].viewer.getCamera());
      };
      async function setOne(i,n){
        const item=pairs[i],m=item.model,token=++item.tick;
        n=Math.min(Math.max(1,n),m.frames);
        if(m.indexed){
          const data=CPData.read(await api.xyzFrame(m.file,n-1),{name:m.name,typeMap:m.geometry?.typeMap});
          if(epoch!==pairEpoch||token!==item.tick)return;
          item.viewer.replaceFrame(data.xyz,{...m.geometry,...data});
        }else item.viewer.frame(n-1);
        el('slider-'+i).value=n;el('count-'+i).textContent=n+' / '+m.frames;
      }
      function setModel(i){
        const item=pairs[i],m=models[+el('model-'+i).value];
        item.model=m;++item.tick;
        item.viewer.load(m.xyz,m.geometry);
        const slider=el('slider-'+i);slider.max=m.frames;slider.disabled=m.frames<2;
        const n=el('lock').checked&&pairs[1-i]?+el('slider-'+(1-i)).value:m.current||1;
        return setOne(i,n);
      }
      for(const i of [0,1]){
        const slot=el('stage-'+i),viewer=MoleculeViewer.create(slot,{dark:true,material:'metal'});
        pairs.push({viewer,tick:0});
        void guard(()=>setModel(i))();
        for(const type of ['pointermove','wheel','keydown','dblclick'])slot.addEventListener(type,e=>{
          if(type==='pointermove'&&!e.buttons)return;
          requestAnimationFrame(()=>sync(i));
        });
        event('model-'+i,'change',async()=>{await setModel(i);sync(1-i);});
        event('slider-'+i,'input',async()=>{
          const n=+el('slider-'+i).value;
          await Promise.all([setOne(i,n),el('lock').checked?setOne(1-i,n):null]);
        });
      }
      sync(0);
      event('camera','change',()=>sync(0));
      event('lock','change',()=>{if(el('lock').checked)return setOne(1,+el('slider-0').value);});
      click('home',()=>{pairs.forEach(p=>p.viewer.reset());sync(0);});
    }

    const useful=record=>Object.keys(quantities).some(k=>record?.series?.[k]?.length);
    const demo=page==='project'&&!liveScene&&!project.files.length&&!source?.file;
    if(!demo&&useful(snap))logs.push({name:source?.name||source?.project||'当前算例',record:snap});
    if(!demo&&trajectory?.raw)models.push({name:trajectory.name,xyz:trajectory.raw,geometry:trajectory.display||{},frames:trajectory.frames,current:currentFrame+1,indexed:trajectory.indexed,file:trajectory.file});
    if(draft.file||draft.dirty||draft.guided){
      const text=group===rawGroup&&draft.rawChanged?$('raw').value:readDraft().text;
      if(text)inputs.push({name:(draft.name||draft.config.project||'当前输入')+' · 草稿',text});
    }
    async function importRecord(record){
      if(record.kind==='project')throw Error('请选择工程内的日志、轨迹或输入文件。');
      const file=await api.openPath(record),name=file.name;
      if(record.kind==='log'){
        const parser=CPMonitor.create({format:/\.ener$/i.test(name)?'ener':'out',maxPoints:100000});
        let pos={offset:0};
        while(pos.offset<file.size){
          const block=await api.watch(file.file,pos);
          if(destroyed)return;
          if(block.missing||block.offset<=pos.offset||block.reset)throw Error('读取期间文件已改变，请重新载入。');
          parser.feed(block.chunk);pos={offset:block.offset,id:block.id};
        }
        const record=parser.flush().snapshot();
        if(!useful(record))throw Error('未找到可比较的能量、残差或动力学数据。');
        logs.push({name,record});return 'logs';
      }
      if(record.kind==='input'){inputs.push({name,text:file.text});return 'inputs';}
      const data=CPData.read(file.text,{name,...record.options,format:record.kind==='table'?'table':record.options?.format});
      if(data.kind==='table'){
        const [a,b]=data.numericColumns,x=b==null?-1:a,y=b??a;
        if(y==null)throw Error('未找到数值列。');
        const xLabel=x===-1?'行号':data.columns[x],yLabel=data.columns[y];
        if(list.length&&list[0].xLabel!==xLabel)throw Error('横轴「'+xLabel+'」与当前曲线不同，请单独打开该表格。');
        append({name:name+' · '+yLabel,xLabel,yLabel,points:CPData.series(data,x,y)});return 'plot';
      }
      for(const [i,segment] of (data.segments||[data]).entries()){
        const start=(segment.firstFrame||1)-1;
        models.push({name:name+(data.segments?' · 分段 '+(i+1):''),xyz:segment.xyz,frames:file.indexed?file.frames:segment.frames||1,
          indexed:file.indexed,file:file.file,geometry:{cell:data.cell,vectors:segment.vectors||data.vectors,origin:data.origin,
            frameVectors:data.frameVectors?.slice(start,start+segment.frames),periodic:segment.periodic??data.periodic??''}});
      }
      return 'models';
    }
    click('import',async()=>{
      const files=StudioRemote.active()?await StudioRemote.pick('all'):await api.files('all');if(!files.length||destroyed)return;
      const start=tabEpoch,errors=[];let result;
      el('import').disabled=true;
      try{
        for(const [i,file] of files.entries()){
          if(destroyed)return;
          message('正在读取 '+(i+1)+' / '+files.length+' · '+file.name);
          try{result=await importRecord(file)||result;}catch(e){errors.push(file.name+' · '+displayError(e));}
        }
        if(destroyed)return;
        if(result&&start===tabEpoch)tab(result);
        message(errors.length?errors.join('　'):'已添加 '+files.length+' 个文件。');
      }finally{if(!destroyed)el('import').disabled=false;}
    });
    dialog.showModal();tab(compare?'logs':'plot');
  }
  function open(){const line=current();launch(line?[line]:[]);}
  function compare(){launch([],{},true);}
  function overlay(series,options={}){launch(series,options);}
  return {open,compare,overlay,inline,availableCurves,plot};
})();
