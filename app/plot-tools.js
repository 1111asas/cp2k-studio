'use strict';
// One chart component is moved between overview, detached windows and the data table.
const CPPlots=(()=>{
  let viewport=null,identity='',drag=null,skipClick=false,overview=null,scanController=null;
  const isPartial=()=>source?.recentOnly||snap.truncatedSeries?.includes(chartKey);
  async function allSource(){
    if(scanController){scanController.abort();return;}
    if(!globalThis.StudioAnalysis22?.available()||!isPartial())return reset();
    const item=chartKey,log=source,button=$('plot-all'),controller=scanController=new AbortController();
    button.textContent='取消';
    try{
      const r=await StudioAnalysis22.overview(item,controller.signal);
      if(chartKey!==item||log!==source||controller.signal.aborted)return;
      if(!r.totalCount)throw Error('全程源文件中没有该指标。');
      overview={item,log,points:r.envelope,count:r.totalCount};reset();
    }catch(e){if(!controller.signal.aborted)throw e;}
    finally{button.textContent='全程';scanController=null;}
  }
  const round=n=>+n.toFixed(2);
  const fit=(v,min,max)=>Math.min(max,Math.max(min,v));
  const prefKey='cp2k.plot.preferences.v1';
  const hasData=k=>!!snap.series?.[k]?.length;
  const reference=k=>k==='distance'&&source?.example&&snap.runType==='REFTRAJ'&&hasData(k);
  const offered=k=>k!=='distance'||reference(k);
  const curveUnit=k=>reference(k)?snap.distanceUnit||'Å':k==='energy'&&snap.energyUnit||quantities[k]?.[1]||'';
  const scfKey=k=>k.startsWith('scf')||k==='residual'&&snap.residualKind==='scf';
  const runType=()=>snap.runType||source?.detected?.runType||'';
  const mdKey=k=>['temperature','kineticEnergy','totalEnergy','conservedEnergy','pressure','cellVolume','energyDrift','timeFs','secondsPerStep'].includes(k);
  const defaults=['energy','temperature','residual','scf','secondsPerStep'];
  let sessionKey='',explicit=false,optionsText='',preferred,enabled,mode,windowSize;
  function readPreferences(){
    let value;
    try{value=JSON.parse(localStorage.getItem(prefKey));}catch{}
    enabled=Array.isArray(value?.enabled)?value.enabled.filter(k=>Object.hasOwn(quantities,k)):null;
    if(!enabled?.length)enabled=null;
    preferred=Object.hasOwn(quantities,value?.preferred)?value.preferred:null;
    mode=['full','follow'].includes(value?.mode)?value.mode:null;
    windowSize=Number.isInteger(value?.windowSize)?fit(value.windowSize,2,100000):50;
  }
  function remember(){
    try{localStorage.setItem(prefKey,JSON.stringify({enabled,preferred,mode,windowSize}));}catch{}
  }
  readPreferences();
  function temperatureNote(){
    const type=runType();
    if(['ENERGY','ENERGY_FORCE'].includes(type))return '单点计算无离子温度';
    if(type&&type!=='MD')return '当前任务未输出 MD 温度';
    if(source?.example||snap.status==='completed')return '未记录离子温度';
    if(snap.step!=null)return '等待本步温度记录';
    return type==='MD'?'等待首条 MD 温度记录':'等待 MD 输出';
  }
  function unavailable(k){
    if(k==='temperature')return temperatureNote();
    if(source?.example)return '示例未记录此项';
    if(mdKey(k)){
      if(runType()&&runType()!=='MD')return '仅 MD';
      if(k==='totalEnergy')return '等待同一步动能和势能';
      if(k==='cellVolume'||k==='pressure')return 'MD 日志未输出';
      return '等待 MD 记录';
    }
    if(scfKey(k))return '等待 SCF 迭代表';
    if(k==='energy')return '等待能量输出';
    return '暂无记录';
  }
  const optimizationKey=k=>/^(?:optEnergy|optSeconds|(?:max|rms)(?:Force|Displacement)(?:Limit)?)$/.test(k);
  function group(k){
    if(optimizationKey(k))return '几何优化';
    if(reference(k))return '参考构型';
    if(scfKey(k))return '帧内 · SCF 迭代';
    if(mdKey(k)||k==='energy'&&!snap.geometryStatus&&(runType()==='MD'||snap.step!=null))return '帧间 · MD 步';
    if(k==='energy')return ['ENERGY','ENERGY_FORCE'].includes(runType())?'单点 · FORCE_EVAL':'能量 · FORCE_EVAL';
    if(k==='residual'&&!snap.residualKind)return '收敛与残差';
    return '计算记录';
  }
  function availability(k){
    return hasData(k)?snap.series[k].length+' 点':unavailable(k);
  }
  const standard=()=>{
    const loaded=Object.keys(quantities).filter(hasData);
    return source?.example&&loaded.length?loaded:Object.keys(quantities).filter(k=>defaults.includes(k)||hasData(k));
  };
  function groupsFor(keys){
    const groups=new Map();
    for(const k of keys){
      const name=group(k);
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(k);
    }
    return [...groups];
  }
  function canonical(k){
    if(k==='scf'&&snap.residualKind==='scf')return 'residual';
    return k;
  }
  function updateQuantities(){
    const id=JSON.stringify([watchId,source?.file,source?.project]);
    if(sessionKey!==id){sessionKey=id;explicit=false;}
    const saved=enabled?.filter(offered);
    const list=!saved?.length||(source?.example&&!saved.some(hasData))?standard():saved;
    const keys=[...new Set(list.map(canonical))];
    if(!explicit&&preferred&&keys.includes(canonical(preferred))&&hasData(canonical(preferred)))chartKey=canonical(preferred);
    if(!explicit&&(!keys.includes(chartKey)||!hasData(chartKey)))chartKey=keys.find(hasData)||keys[0];
    if(!keys.includes(chartKey))keys.push(chartKey);
    const opts=groupsFor(keys).map(([name,items])=>'<optgroup label="'+esc(name)+'">'+items.map(k=>
      '<option value="'+k+'" title="'+esc(hasData(k)?group(k):unavailable(k))+'">'+esc(label(k))+
      (hasData(k)?'':mdKey(k)&&runType()&&runType()!=='MD'?' · 仅 MD':' · 暂无')+'</option>').join('')+'</optgroup>').join('')+
      '<option value="__edit__">编辑指标…</option>';
    const select=$('quantity');
    if(opts!==optionsText){select.innerHTML=opts;optionsText=opts;}
    select.value=chartKey;select.title=group(chartKey)+' · '+label(chartKey)+' · '+availability(chartKey);
  }
  function editQuantities(){
    const chosen=new Set((source?.example&&!enabled?.some(hasData)?standard():enabled||standard()).map(canonical));
    const keys=[...new Set(Object.keys(quantities).filter(offered).map(canonical))];
    const columns=[[],[]];
    for(const [name,items] of groupsFor(keys)){
      const rows=items.map(k=>{
        const unit=curveUnit(k);
        const checkbox='<input type="checkbox" value="'+k+'" '+(chosen.has(k)?'checked':'')+'>';
        return '<label>'+checkbox+'<span>'+esc(label(k))+'</span>'+(unit?'<em>'+esc(unit)+'</em>':'')+
          '<small'+(hasData(k)?' class="measured"':'')+'>'+esc(availability(k))+'</small></label>';
      }).join('');
      const col=name.startsWith('帧间')?1:0;
      columns[col].push('<section><h3>'+esc(name)+'</h3>'+rows+'</section>');
    }
    const body=columns.map(items=>'<div>'+items.join('')+'</div>').join('');
    const apply=next=>{
      enabled=next;explicit=false;
      if(next&&!next.map(canonical).includes(chartKey))preferred=null;
      remember();updateQuantities();render();
    };
    modal('编辑曲线指标','<div id="plot-picker">'+body+'</div>',
      [['恢复默认',()=>apply(null)],['取消'],['保存',()=>{
        const selection=all('#plot-picker input:checked').map(el=>el.value);
        if(!selection.length)throw Error('请至少选择一项指标。');
        apply(selection);
      },true]]);
  }
  function choose(key){
    if(key==='__edit__'){$('quantity').value=chartKey;editQuantities();return;}
    // MCP can request a curve outside the user's shortlist. Show it without changing the saved list.
    if(!Object.hasOwn(quantities,key))key=chartKey;
    explicit=true;chartKey=key;preferred=key;remember();updateQuantities();render();
  }
  function axis(key){
    if(optimizationKey(key))return '优化步';
    if(key==='energy'&&snap.geometryStatus)return '力评估';
    if(reference(key))return '构型编号';
    if(scfKey(key))return 'SCF 迭代';
    if(mdKey(key))return 'MD 步';
    return snap.step!=null?'MD 步':'记录';
  }
  function tick(v,span){
    if(v===0)return '0';
    const digits=fit(1+Math.floor(Math.log10(Math.abs(v)))-Math.floor(Math.log10(span/4)),2,12);
    if(Math.abs(v)>1e7||Math.abs(v)<1e-4)return v.toExponential(digits-1);
    return String(+v.toFixed(fit(1-Math.floor(Math.log10(span/4)),0,13)));
  }
  function bounds(data){
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    for(const {x,y} of data){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);}
    if(xmin===xmax){const pad=Number.isInteger(xmin)?0.5:Math.abs(xmin)*.01||1;xmin-=pad;xmax+=pad;}
    const pad=(ymax-ymin)*.1||Math.abs(ymin)*.01||1;
    const nonnegative=ymin>=0&&(page==='tables'?!!sheet?.science&&/g\(r\)|概率密度|配位数|MSD/.test(sheet.yLabel):['scf','residual'].includes(chartKey));
    return {xmin,xmax,ymin:nonnegative?Math.max(0,ymin-pad):ymin-pad,ymax:ymax+pad};
  }
  function showInfo(data,table,fmt,xlabel,unit){
    const info=$('graph-info'),end=data.at(-1);
    const count=data.length<=2?' · '+data.length+' 个实测点':'';
    const at=end.iteration!=null?'SCF 迭代 '+end.iteration:xlabel+' '+end.x;
    info.innerHTML='<span class="value">'+esc(fmt(end.y))+'<small>'+esc(unit)+'</small></span><span>'+esc(at+count)+'</span>';
    if(table)info.textContent=sheet.yLabel+'  ·  '+fmt(end.y)+'   /   '+sheet.xLabel+'  ·  '+fmt(end.x)+count;
    info.title=info.textContent;
  }
  function curvePath(points,gap,left,right){
    const n=points.length,dense=n>4*Math.max(1,right-left);
    const column=x=>x<left?-1:x>right?right+1:Math.floor(x);
    let path='';
    for(let i=0;i<n;){
      let last=i,min=i,max=i;
      const col=column(points[i][0]);
      if(dense)while(last+1<n&&column(points[last+1][0])===col&&!gap(last+1)){
        last++;
        if(points[last][1]<points[min][1])min=last;
        if(points[last][1]>points[max][1])max=last;
      }
      path+=(!i||gap(i)?'M':'L')+points[i][0]+' '+points[i][1];
      // Emit both extrema in acquisition order, preserving starts and ends too.
      const a=Math.min(min,max),b=Math.max(min,max);
      if(a>i&&a<last)path+='L'+points[a][0]+' '+points[a][1];
      if(b>a&&b<last)path+='L'+points[b][0]+' '+points[b][1];
      if(last>i)path+='L'+points[last][0]+' '+points[last][1];
      i=last+1;
    }
    return path;
  }
  function render(){
    if(typeof window!=='undefined'&&window.StudioRenderGate?.defer('plot-tools-render',render))return;
    const el=$('plot'),w=el.clientWidth,h=el.clientHeight;
    if(!w||!h)return;
    const table=page==='tables';
    if(overview&&(overview.item!==chartKey||overview.log!==source||mode==='follow'))overview=null;
    const fullSource=!table&&overview;
    const raw=table?sheet?.points||[]:fullSource?overview.points:snap.series?.[chartKey]||[];
    const scf=!table&&scfKey(chartKey);
    const key=JSON.stringify(table?['table',sheet?.file.file,sheet?.file.name,sheet?.xLabel,sheet?.yLabel]:
      ['curve',source?.file,source?.project,watchId,chartKey,axis(chartKey)]);
    if(key!==identity){identity=key;viewport=null;drag=null;}
    const following=!table&&!viewport&&(mode==='follow'||mode===null&&scf);
    const currentCycle=scf&&(viewport?.cycle??raw.at(-1)?.cycle);
    const localIteration=!fullSource&&scf&&(viewport?.localIteration??(following||raw[0]?.cycle===currentCycle))&&raw.at(-1)?.iteration!=null;
    let data=following?raw.slice(-windowSize):raw;
    if(localIteration){
      data=data.filter(p=>p.cycle===currentCycle).map(p=>({...p,x:p.iteration}));
    }
    const title=table?sheet?.yLabel||'':label(chartKey);
    const unit=table?'':curveUnit(chartKey),color='var(--d-'+(table?'energy':(quantities[chartKey]||quantities.energy)[2])+')';
    const xlabel=table?sheet?.xLabel:scf&&!localIteration?'SCF 迭代（累计）':axis(chartKey);
    show($('plot-window'),!table);
    $('plot-all').setAttribute('aria-pressed',String(!viewport&&!following&&(!isPartial()||!!fullSource)));
    $('plot-follow').setAttribute('aria-pressed',String(following));
    if(document.activeElement!==$('plot-count'))$('plot-count').value=windowSize;
    const axisText=(viewport?'手动 · ':'')+xlabel+' · '+(fullSource?'全程快照 '+overview.count+' 条 / 显示 '+data.length+' 点':
      (!table&&!following&&isPartial()?'缓存 ':'')+data.length+' 点');
    $('plot-axis').textContent=axisText;
    $('plot-axis').title=table?'':group(chartKey)+' · '+axisText+'，已载入 '+raw.length+' 点'+(following&&scf?'，跟随当前 SCF 循环':'');
    show($('tooltip'),false);queryData=null;
    $('plot-range').disabled=!data.length;$('plot-reset').disabled=!viewport&&!following;
    $('plot-xlsx').disabled=!data.length;
    $('plot-xlsx').title=table?'导出当前 X、Y 列的全部有效数据为 Excel':'导出 Excel 工作簿，每条监控曲线单独一页，当前曲线排在首位';
    if(!data.length){
      $('graph-info').textContent=table?'':label(chartKey);
      $('graph-info').title='';
      el.textContent='等待可绘制的数据';
      if(!table){
        const detail=mdKey(chartKey)&&runType()&&runType()!=='MD'?runType()+' 不产生逐步 MD 数据。':
          mdKey(chartKey)?'可读取含有相应记录的 MD 日志或 .ener 文件。':'请检查当前输出中是否记录了该项数据。';
        el.innerHTML='<div class="plot-missing"><span>'+esc(unavailable(chartKey))+'</span><small>'+esc(detail)+'</small></div>';
      }
      return;
    }
    const scientific=['residual','scf','scfDelta','energyDrift'].includes(chartKey);
    const fmt=v=>table?String(+v.toPrecision(8)):scientific||v!==0&&Math.abs(v)<1e-5?sci(v):val(v,unit==='Ha'?7:chartKey==='temperature'?2:5);
    showInfo(data,table,fmt,xlabel,unit);
    if(h<64||w<100){el.replaceChildren();return;}
    const threshold=!table&&optimizationKey(chartKey)?snap[chartKey+'Limit']:null;
    const full=bounds(Number.isFinite(threshold)?data.concat({x:data[0].x,y:threshold}):data),range=viewport||full;
    const {xmin,xmax,ymin,ymax}=range,dx=xmax-xmin,dy=ymax-ymin;
    const b=h-30,t=11,r=w-16;
    const yCount=Math.max(2,Math.min(5,Math.floor((b-t)/27)+1));
    const ticks=Array.from({length:yCount},(_,i)=>tick(ymax-dy*i/(yCount-1),dy));
    const l=Math.min(w*.44,Math.max(36,Math.max(...ticks.map(n=>n.length))*6.6+15));
    const xx=x=>l+(r-l)*(x-xmin)/dx,yy=y=>t+(b-t)*(ymax-y)/dy;
    const pts=data.map(p=>[round(xx(p.x)),round(yy(p.y))]);
    let svg='<svg width="'+w+'" height="'+h+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(title+'，横轴 '+xlabel)+'"><defs>'+
      '<linearGradient id="chart-shade" x1="0" x2="0" y1="0" y2="1"><stop style="stop-color:'+color+'" stop-opacity=".115"/><stop offset="1" style="stop-color:'+color+'" stop-opacity=".01"/></linearGradient>'+
      '<clipPath id="chart-area"><rect x="'+(l-5)+'" y="'+(t-5)+'" width="'+(r-l+10)+'" height="'+(b-t+10)+'"/></clipPath></defs>'+
      '<g style="fill:var(--muted);font:11.5px var(--sans)">';
    ticks.forEach((v,i)=>{
      const y=round(t+(b-t)*i/(yCount-1));
      svg+='<path d="M'+l+' '+y+'H'+r+'" style="stroke:var(--l1)"/><text text-anchor="end" x="'+(l-8)+'" y="'+(y+4)+'">'+v+'</text>';
    });
    const n=Math.max(2,Math.min(6,Math.floor((r-l)/84)+1));
    const labels=[];
    if(data.length===1&&!viewport)labels.push(data[0].x);
    else if(!table&&dx>=1&&Math.ceil(xmin)<=Math.floor(xmax)){
      const a=Math.ceil(xmin),z=Math.floor(xmax),count=Math.min(n,z-a+1);
      for(let i=0;i<count;i++)labels.push(Math.round(a+(z-a)*i/Math.max(1,count-1)));
    }else for(let i=0;i<n;i++)labels.push(xmin+dx*i/(n-1));
    labels.forEach((x,i)=>{
      const align=labels.length===1?'middle':i===0?'start':i===labels.length-1?'end':'middle';
      svg+='<text text-anchor="'+align+'" x="'+round(xx(x))+'" y="'+(h-9)+'">'+(table||dx<1?tick(x,dx):x)+'</text>';
    });
    svg+='</g><g clip-path="url(#chart-area)">';
    const gap=i=>i>0&&(data[i].segment!==data[i-1].segment||scf&&data[i].cycle!==data[i-1].cycle);
    if(Number.isFinite(threshold)){
      const y=round(yy(threshold));
      svg+='<path d="M'+l+' '+y+' H'+r+'" stroke="#edb46c" stroke-dasharray="5 4"/><text x="'+(r-4)+'" y="'+Math.max(t+12,y-5)+'" text-anchor="end" fill="#edb46c" font-size="11">阈值 '+sci(threshold)+'</text>';
    }
    const d=curvePath(pts,gap,l,r);
    if(pts.length>2&&(!scf||localIteration))svg+='<path fill="url(#chart-shade)" d="'+d+' V'+b+' H'+pts[0][0]+' Z"/>';
    if(pts.length>=2)svg+='<path class="curve-line" fill="none" style="stroke:'+color+'" stroke-width="1.65" stroke-linejoin="round" d="'+d+'"/>';
    for(let i=0;i<pts.length;i++){
      const [x,y]=pts[i];
      if(pts.length>12&&i!==pts.length-1&&!gap(i)&&!(i+1<pts.length&&gap(i+1)))continue;
      if(x<l-1||x>r+1||y<t-1||y>b+1)continue;
      svg+='<circle class="curve-point" cx="'+x+'" cy="'+y+'" r="'+(pts.length<=2||i===pts.length-1?4.3:2.6)+'" style="fill:'+color+';stroke:var(--panel)" stroke-width="1.3"/>';
    }
    svg+='<g id="target" visibility="hidden"><path d="M0 '+t+'V'+b+'" style="stroke:'+color+'" opacity=".6" stroke-dasharray="3 3"/><circle cy="0" r="4.3" style="fill:'+color+';stroke:var(--panel)" stroke-width="1.3"/></g></g>';
    svg+='<rect class="axis-hit axis-x" x="'+l+'" y="'+b+'" width="'+(r-l)+'" height="'+(h-b)+'"><title>左右拖动缩放横轴，双击复位</title></rect>'+
      '<rect class="axis-hit axis-y" x="0" y="0" width="'+l+'" height="'+b+'"><title>上下拖动缩放纵轴，双击复位</title></rect></svg>';
    el.innerHTML=svg;
    queryData={pts,data,fmt,unit,xlabel,range,full,l,r,t,b,following,localIteration,currentCycle,envelope:!!fullSource};
    if(!table||sheet?.science)drawCursor();
  }
  function setMode(next){
    if(next==='follow'){scanController?.abort();overview=null;}
    if(page!=='tables'){mode=next;remember();}
    viewport=null;render();
  }
  function reset(){setMode('full');}
  function scaleAt(q,anchorX,anchorY,fx,fy,moveX=0,moveY=0){
    const out={};
    for(const [k,a,f,delta] of [['x',anchorX,fx,moveX],['y',anchorY,fy,moveY]]){
      const min=k+'min',max=k+'max',lo=q.range[min],hi=q.range[max],span=hi-lo;
      const original=q.full[max]-q.full[min];
      const width=fit(span*f,original*1e-8,original*8);
      let low=lo+(span-width)*a+span*delta;
      low=fit(low,q.full[min]-width*.95,q.full[max]-width*.05);
      out[min]=low;out[max]=low+width;
      if(!Number.isFinite(out[min])||!Number.isFinite(out[max])||out[max]<=out[min])return;
    }
    viewport={...out,localIteration:q.localIteration,cycle:q.currentCycle};render();
  }
  function modeAt(x,y,q){return x<q.l?'y':y>=q.b?'x':'pan';}
  function local(e){
    const rect=$('plot').getBoundingClientRect();
    return [e.clientX-rect.left,e.clientY-rect.top];
  }
  function nearest(x,y){
    const {pts,l,r,t,b}=queryData;
    if(x<l-4||x>r+4||y<t-4||y>b+4)return -1;
    let idx=-1,dist=Infinity;
    for(let i=0;i<pts.length;i++){
      const [px,py]=pts[i];
      if(px<l-1||px>r+1||py<t-1||py>b+1)continue;
      const d=Math.abs(px-x)+Math.abs(py-y)*.00001;
      if(d<dist){idx=i;dist=d;}
    }
    return idx;
  }
  function tipOff(){show($('tooltip'),false);$('target')?.setAttribute('visibility','hidden');}
  function hover(e){
    if(!queryData)return;
    const i=nearest(...local(e));
    if(i<0)return tipOff();
    const {data,pts,fmt,unit,xlabel}=queryData,p=data[i],[x,y]=pts[i],tip=$('tooltip'),mark=$('target');
    const rect=$('plot').getBoundingClientRect();
    mark.setAttribute('visibility','visible');mark.setAttribute('transform','translate('+x+' 0)');mark.lastChild.setAttribute('cy',y);
    tip.textContent=(p.iteration!=null?'循环 '+p.cycle+' · SCF 迭代 '+p.iteration:xlabel+' '+p.x)+'\n'+fmt(p.y)+' '+unit;
    show(tip,true);
    tip.style.left=Math.max(0,x+tip.offsetWidth+14>rect.width?x-tip.offsetWidth-11:x+11)+'px';
    tip.style.top=Math.max(0,Math.min(rect.height-tip.offsetHeight,y-18))+'px';
  }
  function rangeDialog(){
    const q=queryData;if(!q)return;
    const key=identity;
    const inputs=[['xmin','横轴最小值'],['xmax','横轴最大值'],['ymin','纵轴最小值'],['ymax','纵轴最大值']];
    const body=inputs.map(([id,text])=>'<label class="field"><span>'+text+'</span><input type="number" step="any" id="axis-'+id+'" value="'+q.range[id]+'"></label>').join('');
    modal('坐标轴范围','<div class="form-grid">'+body+'</div><p class="note">拖动坐标轴刻度可单独缩放，拖动图内可平移。用滚轮缩放，双击图表恢复全图。</p>',
      [['取消'],['恢复全图',reset],['应用',()=>{
        if(key!==identity)throw Error('当前曲线已更换，请重新设置范围。');
        const next=Object.fromEntries(inputs.map(([id])=>[id,$('axis-'+id).valueAsNumber]));
        for(const name of ['x','y']){
          const a=next[name+'min'],b=next[name+'max'],span=b-a,original=q.full[name+'max']-q.full[name+'min'];
          if(!Number.isFinite(span)||span<original*1e-10||span<=0)throw Error('请填写有效范围，最大值需要大于最小值。');
        }
        viewport={...next,localIteration:q.localIteration,cycle:q.currentCycle};render();
      },true]]);
  }
  function showSeries(name,xLabel,yLabel,points,{reveal=true}={}){
    const rows=points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(({x,y})=>[x,y]);
    if(!rows.length)return toast('当前没有可画的有效数据。');
    const quoted=s=>'"'+String(s).replaceAll('"','""')+'"';
    const text=[quoted(xLabel)+','+quoted(yLabel),...rows.map(row=>row.join(','))].join('\n');
    sheet={file:{name,text},rec:{options:{}},data:{kind:'table',columns:[xLabel,yLabel],rows,numericColumns:[0,1],warnings:[]}};
    currentTablePage=0;paintTable();if(reveal)go('tables');
  }
  function curveSheet(name,xLabel,yLabel,points){
    if(points.some(p=>p.iteration!=null))return {name,columns:['累计记录',yLabel,'SCF 循环','循环内迭代'],
      rows:points.map(p=>[p.x,p.y,p.cycle,p.iteration])};
    return {name,columns:[xLabel,yLabel],rows:points.map(p=>[p.x,p.y])};
  }
  async function saveWorkbook(name,sheets){
    const file=await api.save(name.replace(/[\\/:*?"<>|]/g,'_')+'.xlsx',CPExcel.write(sheets));
    if(file)toast('已保存 Excel 数据  ·  '+file);
    return file;
  }
  async function exportSeries(name,xLabel,yLabel,points){
    return saveWorkbook(name,[curveSheet(name,xLabel,yLabel,points)]);
  }
  async function exportCurrent(){
    if(page!=='tables'&&globalThis.StudioAnalysis22?.available()&&api.analysisExport)return StudioAnalysis22.exportFile('xlsx');
    if(page==='tables'){
      const points=sheetSeries();
      if(!points.length)return toast('当前没有可导出的数据。');
      return exportSeries('cp2k-curve',sheet.xLabel,sheet.yLabel,points);
    }
    const keys=[...new Set([chartKey,...Object.keys(quantities).map(canonical)])].filter(hasData);
    const books=keys.map(k=>{
      const unit=curveUnit(k),name=label(k);
      return curveSheet(name,axis(k),name+(unit?' ('+unit+')':''),snap.series[k]);
    });
    return saveWorkbook('cp2k-monitor',books);
  }
  function mount(){
    const el=$('plot'),info=$('graph-info');
    const strip=document.createElement('div');strip.id='plot-strip';
    info.before(strip);strip.append(info);
    strip.insertAdjacentHTML('beforeend','<div class="plot-buttons">'+
      '<button class="icon" id="plot-range" title="设置坐标轴范围，可直接拖动刻度缩放" aria-label="坐标轴范围">'+icon('scaling')+'</button>'+
      '<button class="icon" id="plot-reset" title="恢复全图 · 双击图表" aria-label="恢复全图">'+icon('rotate-ccw')+'</button>'+
      '<button class="icon" id="plot-xlsx" title="导出 Excel 工作簿" aria-label="导出 Excel">'+icon('sheet')+'<span>Excel</span></button></div>');
    $('plot-range').insertAdjacentHTML('beforebegin','<button class="icon" id="plot-studio" title="科研绘图与算例对比" aria-label="科研绘图">'+icon('chart-no-axes-combined')+'</button>');
    on('plot-studio',()=>window.StudioGraphs.open());
    on('plot-range',rangeDialog);on('plot-reset',reset);
    strip.insertAdjacentHTML('afterend','<div id="plot-window"><span id="plot-axis"></span>'+
      '<div class="plot-switch"><button id="plot-all" type="button" title="从原始文件读取全程曲线，长序列保留各区间的极值">全程</button>'+
      '<button id="plot-follow" type="button" title="随新记录自动调整横轴与纵轴。SCF 只跟随当前循环。">跟随</button></div>'+
      '<label for="plot-count">最近 <input id="plot-count" type="number" min="2" max="100000" step="1" aria-label="跟随最近的记录数" title="输入记录数并回车，范围 2 至 100000"> 点</label></div>');
    on('plot-all',allSource);on('plot-follow',()=>setMode('follow'));
    const count=$('plot-count');
    count.onchange=()=>{
      const n=Number(count.value);
      if(!Number.isInteger(n)||n<2||n>100000){count.value=windowSize;return toast('请输入 2 至 100000 之间的整数。');}
      windowSize=n;setMode('follow');
    };
    count.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();count.blur();}};
    if(typeof window!=='undefined')window.addEventListener('storage',e=>{
      if(e.key!==prefKey)return;
      readPreferences();updateQuantities();render();
    });
    on('plot-xlsx',async()=>{const b=$('plot-xlsx');b.disabled=true;try{await exportCurrent();}finally{b.disabled=!queryData;}});
    el.title='拖动平移 · 按住 Ctrl 拖动逐帧查看 · 按住 Shift 框选播放区间 · 滚轮缩放 · 双击复位';
    function stepAt(q,x){
      return q.range.xmin+fit((x-q.l)/(q.r-q.l),0,1)*(q.range.xmax-q.range.xmin);
    }
    function framePositions(q){
      if(q.xlabel==='构型编号'&&trajectory?.example)return Array.from({length:trajectory.frames},(_,i)=>i+1);
      return ['MD 步','优化步'].includes(q.xlabel)?trajectory?.steps:null;
    }
    function followCursor(q,x){
      const at=stepAt(q,x),steps=framePositions(q);
      if(!steps?.length)return;
      let frame=-1,delta=Infinity;
      for(let i=0;i<steps.length;i++)if(Number.isFinite(steps[i])&&steps[i]>=q.range.xmin&&steps[i]<=q.range.xmax&&Math.abs(steps[i]-at)<delta){
        frame=i;delta=Math.abs(steps[i]-at);
      }
      if(frame>=0&&frame!==currentFrame){pause();setFrame(frame);}
    }
    el.onpointerdown=e=>{
      if(!queryData||e.button!==0)return;
      const [x,y]=local(e);
      drag={x,y,q:queryData,mode:modeAt(x,y,queryData),id:e.pointerId};skipClick=false;
      if(drag.mode==='pan'&&framePositions(queryData)?.some(Number.isFinite)&&(page!=='tables'||sheet?.science)){
        if(e.shiftKey){
          drag.mode='range';
          const box=document.createElement('div');box.className='plot-time-range';
          Object.assign(box.style,{top:queryData.t+'px',height:(queryData.b-queryData.t)+'px'});
          el.append(box);drag.box=box;
        }else if(e.ctrlKey||e.metaKey){drag.mode='scrub';followCursor(queryData,x);}
      }
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove=e=>{
      if(!drag||drag.id!==e.pointerId)return hover(e);
      const [x,y]=local(e),{q,mode}=drag,dx=x-drag.x,dy=y-drag.y;
      if(!skipClick&&Math.hypot(dx,dy)<3)return;
      skipClick=true;el.classList.toggle('moving',mode==='pan');
      if(mode==='scrub'){followCursor(q,x);hover(e);return;}
      if(mode==='range'){
        const edge=fit(x,q.l,q.r);
        drag.box.style.left=Math.min(edge,drag.x)+'px';drag.box.style.width=Math.abs(edge-drag.x)+'px';
        return;
      }
      if(mode==='pan')scaleAt(q,.5,.5,1,1,-dx/(q.r-q.l),dy/(q.b-q.t));
      else if(mode==='x')scaleAt(q,.5,.5,Math.exp(-dx/155),1);
      else scaleAt(q,.5,.5,1,Math.exp(dy/155));
    };
    el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const prior=drag;drag=null;el.classList.remove('moving');prior.box?.remove();
      if(prior.mode==='range'&&skipClick&&e.type==='pointerup'){
        const result=GraphMath.frameRange(framePositions(prior.q)||[],stepAt(prior.q,prior.x),stepAt(prior.q,local(e)[0]));
        if(!result)return toast('框选区间内没有已保存的轨迹帧。');
        if(window.StudioTimeline?.setRange)wrap(()=>window.StudioTimeline.setRange(...result))();
        else toast('请在主窗口设置播放区间。');
      }
    };
    el.onpointerleave=tipOff;
    el.addEventListener('wheel',e=>{
      if(!queryData)return;
      e.preventDefault();
      const q=queryData,[x,y]=local(e),mode=modeAt(x,y,q);
      const factor=Math.exp(fit(e.deltaY*(e.deltaMode?16:1),-160,160)*.0023);
      scaleAt(q,fit((x-q.l)/(q.r-q.l),0,1),fit((q.b-y)/(q.b-q.t),0,1),mode==='y'?1:factor,mode==='x'?1:factor);
    },{passive:false});
    el.ondblclick=()=>{if(queryData)reset();};
    el.onclick=e=>{
      if(!queryData||skipClick||e.ctrlKey||e.metaKey||e.shiftKey)return;
      const idx=nearest(...local(e));if(idx<0)return;
      const point=queryData.data[idx];
      if(page==='tables'){
        if(sheet?.science?.pick&&$('x-col').value==='0')wrap(()=>sheet.science.pick(point.x))();
        else if(sheet?.onPoint)wrap(()=>sheet.onPoint(point))();
        return;
      }
      if(queryData.xlabel==='构型编号'&&trajectory?.example){pause();setFrame(point.x-1);}
      else if(['MD 步','优化步'].includes(queryData.xlabel))selectStep(point.x);
    };
  }
  return {axis,render,mount,showSeries,exportSeries,exportCurrent,reset,choose,updateQuantities,temperatureNote};
})();
