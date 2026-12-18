'use strict';
window.StudioTimeline=(()=>{
  const configs=new WeakMap(),models=new WeakMap();
  function context(){
    const demo=page==='project'&&!liveScene&&!project.files.length;
    const ref=demo?sampleMeta:trajectory;
    if(!ref?.frames)throw Error('请先载入结构或位置轨迹。');
    return {ref,demo,v:demo?samplePreview:view,record:demo?exampleCache.sample:snap,frame:(demo?previewFrame:currentFrame)+1};
  }
  function state(ref=context().ref){
    if(!configs.has(ref))configs.set(ref,{first:1,last:ref.frames,auto:true,loop:false,reverse:false,fps:7});
    const cfg=configs.get(ref);
    if(cfg.auto||cfg.last>ref.frames)cfg.last=ref.frames;
    if(cfg.first>cfg.last)cfg.first=1;
    return cfg;
  }
  function setRange(first,last){
    const {ref}=context(),cfg=state(ref);
    Object.assign(cfg,CPTimeline.range(ref.frames,first,last),{auto:false});
    return {first,last};
  }
  function stop(){pause();pausePreview();}
  function locate(frame){
    const {ref,demo}=context();
    CPTimeline.range(ref.frames,frame,frame);stop();
    if(!demo&&(!['project','structure','overview'].includes(page)||page==='project'&&!liveScene))go('structure');
    if(demo)seekPreview(frame-1);else return setFrame(frame-1);
  }
  async function step(n){
    const i=context().ref.steps?.lastIndexOf(n)??-1;
    if(i<0)throw Error('轨迹中没有保存 MD '+n+' 的结构。');
    await locate(i+1);return i+1;
  }
  function metrics({ref,record}){
    if(record?.runType==='REFTRAJ'&&record.series?.distance?.length)
      return [{key:'distance',label:record.distanceLabel||'原子间距',unit:record.distanceUnit||'Å',points:record.series.distance}];
    return CPTimeline.frameMetrics(record,ref.steps,quantities,StudioWorkbench.keys);
  }
  function availableMetrics(){
    let ctx;try{ctx=context();}catch{return [];}
    return metrics(ctx).map(({key,label,unit})=>({key,label,unit}));
  }
  async function extreme(metric,maximum=true,signal){
    const ctx=context();
    if(!ctx.demo&&window.StudioAnalysis22?.available()&&ctx.record?.runType!=='REFTRAJ'){
      const original=source,r=await StudioAnalysis22.matched(metric,maximum,ctx.ref,signal);
      if(signal?.aborted||source!==original||context().ref!==ctx.ref)throw Error('当前数据已切换，已取消定位。');
      await locate(r.frame);return r;
    }
    const {key,label,unit,points}=CPTimeline.findMetric(metrics(ctx),metric);
    const reference=key==='distance'&&ctx.record.runType==='REFTRAJ';
    const result=CPTimeline.extreme(reference?Array.from({length:ctx.ref.frames},(_,i)=>i+1):ctx.ref.steps,points,maximum);
    await locate(result.frame);
    const formatted=key==='temperature'?result.value.toFixed(2):String(+result.value.toPrecision(12));
    if(reference)return {frame:result.frame,value:result.value,matched:result.matched,records:result.records,message:'已定位到构型 '+result.frame+' · '+label+' '+formatted+' '+unit+'。'};
    return {...result,message:'已定位到第 '+result.frame+' 帧 · MD '+result.step+' · '+formatted+(unit?' '+unit:'')+'。按 '+result.matched+' 个有对应结构的核步比较，'+label+'记录共 '+result.records+' 条。'};
  }
  function temperature(maximum=true){return extreme('temperature',maximum);}
  function play(projectView){
    if(projectView?previewTimer!==null:player!==null)return stop();
    const {ref,frame,demo}=context(),cfg=state(ref);
    if(ref.frames<2)return;
    stop();
    const btn=$(projectView?'demo-play':'play');
    btn.title='暂停';btn.innerHTML=icon('pause');icons();
    let busy=false;
    const tick=async first=>{
      if(typeof window!=='undefined'&&window.StudioRenderGate?.blocked)return;
      if(busy)return;
      if((demo?sampleMeta:trajectory)!==ref)return stop();
      const n=CPTimeline.next((demo?previewFrame:currentFrame)+1,state(ref),first);
      if(n==null)return stop();
      busy=true;
      try{if(demo)seekPreview(n-1);else await setFrame(n-1);}
      finally{busy=false;}
    };
    const timer=setInterval(wrap(()=>tick(false)),1000/cfg.fps);
    if(projectView)previewTimer=timer;else player=timer;
    return tick(true);
  }
  function bookKey(ref){
    const id=[ref.file||ref.name||'sample',ref.atoms,ref.steps?.[0],ref.comments?.[0]?.slice(0,80)];
    return 'cp2k.marks.2.'+JSON.stringify(id);
  }
  function bookmarks(ref){
    try{return (JSON.parse(localStorage.getItem(bookKey(ref)))||[]).filter(b=>Number.isInteger(b.frame)&&b.frame<=ref.frames&&b.frame>=1&&typeof b.note==='string');}catch{return [];}
  }
  function number(id,label,value,min,max){return `<label>${label}<input id="tm-${id}" type="number" step="1" min="${min}" max="${max}" value="${value}"></label>`;}
  function controls(ref,cfg){
    return `<div class="wb-fields">${number('a','起始帧 A',cfg.first,1,ref.frames)}${number('b','结束帧 B',cfg.last,1,ref.frames)}${number('fps','帧 / 秒',cfg.fps,1,60)}</div>`;
  }
  function values(ref){
    const fps=$('tm-fps').valueAsNumber;
    if(!Number.isInteger(fps)||fps<1||fps>60)throw Error('速度应为每秒 1 至 60 帧。');
    const pos=CPTimeline.range(ref.frames,$('tm-a').valueAsNumber,$('tm-b').valueAsNumber);
    return {...pos,fps,auto:pos.first===1&&pos.last===ref.frames};
  }
  function open(){
    const {ref,frame,v}=context(),cfg=state(ref),marks=bookmarks(ref);stop();
    const md=ref.steps?.[frame-1],reference=context().record?.runType==='REFTRAJ';
    modal('时间轴',`<div class="wb-tools" id="timeline-settings"><div class="wb-row"><b>第 ${frame} / ${ref.frames} 帧</b><span class="push"></span><button class="link" id="tm-full">全程</button><button class="link" id="tm-movie">导出区间</button></div>
      ${controls(ref,cfg)}<div class="wb-row"><label><input type="checkbox" id="tm-reverse" ${cfg.reverse?'checked':''}> 反向</label><label><input type="checkbox" id="tm-loop" ${cfg.loop?'checked':''}> A–B 循环</label><span class="push"></span><button class="link" id="tm-path">选中原子轨迹</button><button class="link" id="tm-clear">清除</button></div>
      <div class="wb-row"><input type="number" min="0" step="1" id="tm-step" placeholder="MD 步" value="${md??''}"><button class="btn" id="tm-jump">跳转</button><button class="btn" id="tm-high">最高温度</button></div>
      <div class="wb-row"><input id="tm-note" maxlength="100" placeholder="当前帧备注"><button id="tm-add" class="btn">添加书签</button></div><div id="tm-marks" class="wb-list"></div></div>`,
      [['取消'],['应用',()=>save()],['应用并播放',()=>{save();if(!['project','structure','overview'].includes(page))go('structure');play(page==='project');},true]]);
    function save(){
      if(context().ref!==ref)throw Error('当前轨迹已切换。');
      Object.assign(cfg,values(ref),{reverse:$('tm-reverse').checked,loop:$('tm-loop').checked});
    }
    on('tm-full',()=>{$('tm-a').value=1;$('tm-b').value=ref.frames;});
    on('tm-movie',()=>{save();movie();});
    if(reference){$('tm-step').placeholder='构型编号';$('tm-step').min='1';$('tm-step').max=ref.frames;$('tm-step').value=frame;}
    on('tm-jump',async()=>{const n=$('tm-step').valueAsNumber;await (reference?locate(n):step(n));$('dialog').close();});
    const available=availableMetrics();
    const target=available.find(m=>m.key==='temperature')||available.find(m=>m.key==='energy')||available.find(m=>m.key==='distance');
    show($('tm-high'),!!target);
    if(target){
      $('tm-high').textContent=target.key==='distance'?'最大间距':'最高'+target.label;
      on('tm-high',async()=>{const r=await extreme(target.key);$('dialog').close();toast(r.message);});
    }
    on('tm-path',async()=>{save();await trails();$('dialog').close();});
    on('tm-clear',()=>{v.setTrails([],[]);$('dialog').close();});
    function paint(){
      $('tm-marks').innerHTML=marks.map((b,i)=>`<div class="wb-row"><button class="link" data-mark="${i}">${b.frame}　${esc(b.note)}</button><span class="push"></span><button data-remove-mark="${i}" class="icon" title="删除书签">${icon('x')}</button></div>`).join('');
      icons();
      for(const b of all('[data-mark]'))b.onclick=wrap(async()=>{await locate(marks[+b.dataset.mark].frame);$('dialog').close();});
      for(const b of all('[data-remove-mark]'))b.onclick=()=>{marks.splice(+b.dataset.removeMark,1);storeMarks();};
    }
    function storeMarks(){localStorage.setItem(bookKey(ref),JSON.stringify(marks));paint();}
    on('tm-add',()=>{marks.push({frame,note:$('tm-note').value.trim()||('第 '+frame+' 帧')});marks.sort((a,b)=>a.frame-b.frame);$('tm-note').value='';storeMarks();});
    paint();
  }
  async function read(ref,i){
    if(ref.indexed){
      const raw=await api.xyzFrame(ref.file,i);
      const file=CPData.read(raw,{name:ref.name,typeMap:ref.display?.typeMap});
      return {xyz:file.xyz,coords:MoleculeViewer.parseXYZ(file.xyz).frames[0],geometry:file.vectors||file.cell?file:ref.display};
    }
    if(!models.has(ref))models.set(ref,MoleculeViewer.parseXYZ(ref===sampleMeta?exampleCache.xyz:ref.raw));
    const m=models.get(ref),coords=m.frames[i];
    if(!coords)throw Error('缺少第 '+(i+1)+' 帧坐标。');
    const xyz=m.symbols.length+'\n'+m.meta.comments[i]+'\n'+m.symbols.map((s,j)=>s+' '+coords[j*3]+' '+coords[j*3+1]+' '+coords[j*3+2]).join('\n')+'\n';
    return {xyz,coords,geometry:ref.display?.frameVectors?.[i]?{vectors:ref.display.frameVectors[i]}:null};
  }
  async function trails(){
    const {ref,v}=context(),indices=v.getScene().indices;
    if(!indices.length)throw Error('请先选择要追踪的原子。');
    const cfg=state(ref),frames=[];
    const stride=Math.max(1,Math.ceil((cfg.last-cfg.first)/499));
    for(let i=cfg.first-1;i<cfg.last;i+=stride)frames.push((await read(ref,i)).coords);
    if((cfg.last-cfg.first)%stride)frames.push((await read(ref,cfg.last-1)).coords);
    if(context().ref!==ref)throw Error('当前轨迹已切换。');
    if(!['project','structure','overview'].includes(page))go('structure');
    v.setTrails(frames,indices);
    return {message:'已显示 '+indices.length+' 个原子的历史轨迹 · '+frames.length+' 个采样帧。'};
  }

  async function encoderFor(width,height,fps){
    if(!window.VideoEncoder)throw Error('此设备无视频编码器，可导出 PNG 序列。');
    const h=height-height%2,bitrate=Math.min(25000000,Math.max(1200000,width*h*fps*.24));
    for(const codec of ['avc1.42002a','vp09.00.40.08']){
      const avc=codec.startsWith('avc'),config={codec,width,height:h,bitrate:Math.round(bitrate),framerate:fps,...(avc?{avc:{format:'avc'}}:{})};
      if(!(await VideoEncoder.isConfigSupported(config)).supported)continue;
      const target=new Mp4Muxer.ArrayBufferTarget(),mux=new Mp4Muxer.Muxer({target,fastStart:'in-memory',video:{codec:avc?'avc':'vp9',width,height:h,frameRate:fps}});
      let failure;
      const enc=new VideoEncoder({output:(chunk,meta)=>{try{mux.addVideoChunk(chunk,meta);}catch(e){failure=e;}},error:e=>{failure=e;}});
      enc.configure(config);
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=h;
      const g=canvas.getContext('2d',{alpha:false});
      return {
        async add(url,i){
          const img=new Image();img.src=url;await img.decode();
          g.drawImage(img,0,0,width,h);
          if(failure)throw failure;
          const timestamp=Math.round(i*1e6/fps),duration=Math.round((i+1)*1e6/fps)-timestamp;
          const frame=new VideoFrame(canvas,{timestamp,duration});
          try{enc.encode(frame,{keyFrame:i%(2*fps)===0});}finally{frame.close();}
          if(enc.encodeQueueSize>4)await enc.flush();
        },
        async finish(){await enc.flush();if(failure)throw failure;mux.finalize();return new Uint8Array(target.buffer);},
        close(){if(enc.state!=='closed')enc.close();}
      };
    }
    throw Error('此电脑不支持当前 MP4 分辨率。请降低宽度或导出 PNG 序列。');
  }
  async function generate({first,last,fps,width,format},progress=()=>{},active=()=>true){
    const {ref,v}=context(),entries=[],texts=[];
    CPTimeline.range(ref.frames,first,last);
    if(!['xyz','png','mp4'].includes(format))throw Error('请选择导出格式。');
    let off,renderer,encoder,bytes=0;
    try{
      if(format!=='xyz'){
        const shot=v.getRenderFrame(),vp=v.getViewport();
        if(!vp.width||!vp.height)throw Error('请先打开模型视图。');
        off=document.createElement('div');off.style.cssText=`position:fixed;left:-20000px;top:0;width:${vp.width}px;height:${vp.height}px;pointer-events:none;visibility:hidden`;
        document.body.append(off);
        renderer=MoleculeViewer.create(off);renderer.loadRenderFrame(shot);
        if(format==='mp4')encoder=await encoderFor(width,renderer.getExportSize(width).height,fps);
      }
      for(let i=first-1;i<last;i++){
        if(!active())return;
        const data=await read(ref,i);
        if(format==='xyz'){texts.push(data.xyz.trimEnd()+'\n');bytes+=data.xyz.length*2;}
        else{
          renderer.replaceFrame(data.xyz,data.geometry);
          const png=renderer.toDataURL({width,transparent:false});
          if(encoder)await encoder.add(png,i-first+1);
          else{
            const binary=atob(png.split(',')[1]),part=new Uint8Array(binary.length);
            for(let j=0;j<part.length;j++)part[j]=binary.charCodeAt(j);
            entries.push(['frame-'+String(i+1).padStart(6,'0')+'.png',part]);bytes+=part.length;
          }
        }
        if(bytes>384*1024**2||entries.length>65534)throw Error('序列过大，请缩短区间后分批导出。');
        progress(i-first+2,last-first+1);
        if(format!=='xyz'||i%25===0)await new Promise(r=>setTimeout(r,0));
      }
      if(!active())return;
      return encoder?await encoder.finish():format==='xyz'?texts.join(''):CPExcel.zip(entries);
    }finally{encoder?.close();renderer?.dispose();off?.remove();}
  }
  function movie(){
    const {ref}=context(),cfg=state(ref);stop();
    if(!['project','structure','overview'].includes(page))go('structure');
    modal('导出轨迹',`<div class="wb-tools" id="tm-export">${controls(ref,cfg)}
      <div class="wb-fields"><label>文件格式<select id="tm-kind"><option value="xyz">XYZ 坐标</option><option value="mp4">MP4 视频</option><option value="png">PNG 序列 · ZIP</option></select></label>
      <label>画面宽度<select id="tm-width" disabled><option>1280</option><option>1920</option><option>2560</option><option>3840</option></select></label></div>
      <output id="tm-progress" role="status"></output></div>`,[['取消'],['导出',async()=>{
        const node=$('tm-export'),kind=$('tm-kind').value,opts={...values(ref),format:kind,width:+$('tm-width').value};
        const active=()=>$('dialog').open&&node.isConnected&&context().ref===ref;
        const data=await generate(opts,(i,n)=>{if(active())$('tm-progress').textContent='正在生成　'+i+' / '+n;},active);
        if(!active()||!data)return false;
        if(!await api.save('trajectory-'+opts.first+'-'+opts.last+'.'+(kind==='png'?'zip':kind),data))return false;
        toast('已导出 '+(opts.last-opts.first+1)+' 帧。');
      },true]]);
    $('tm-kind').onchange=()=>{$('tm-width').disabled=$('tm-kind').value==='xyz';$('tm-fps').disabled=$('tm-kind').value!=='mp4';};
    $('tm-kind').onchange();
  }
  function diagnostics(){
    let ctx;try{ctx=context();}catch{}
    const record=ctx?.record||snap,steps=ctx?.ref.steps||[],rows=CPTimeline.diagnose(record,steps,ctx?.demo?record.log:logText);
    const frame=ctx?.frame;
    modal('诊断',`<div class="wb-tools"><div class="wb-row"><b id="tm-count"></b><span class="push"></span>${ctx?'<button class="link" id="tm-contact">检查当前帧近接</button>':''}</div><div id="tm-alerts" class="wb-list"></div><small>仅标记异常。能量与温度按相邻差分筛查，耗时按中位数筛查。</small></div>`,[['关闭']]);
    function paint(){
      $('tm-count').textContent=rows.length?'载入记录中有 '+rows.length+' 条标记':'载入记录中未发现异常标记';
      $('tm-alerts').innerHTML=rows.slice(-250).map((r,i)=>`<button class="wb-event" data-event="${i}"><b>${esc(r.type)}</b><span>${esc(r.detail)}</span><em>${r.frame?'第 '+r.frame+' 帧':r.step!=null?'MD '+r.step:'查看曲线'}</em></button>`).join('');
      for(const el of all('[data-event]',$('tm-alerts')))el.onclick=wrap(async()=>{
        const r=rows.slice(-250)[+el.dataset.event];
        $('dialog').close();
        if(r.frame){await locate(r.frame);if(r.indices)ctx.v.selectAtoms(r.indices);}
        else{if(ctx?.demo)await loadSample(frame-1);go('output');if(r.key&&snap.series?.[r.key]?.length)CPPlots.choose(r.key);}
      });
    }
    paint();
    if(ctx)on('tm-contact',async()=>{
      const {ref,v}=ctx,scene=v.getScene(),geo=TrajectoryAnalysis.geometry(scene.vectors,scene.estimated?'':scene.periodic),p=(await read(ref,frame-1)).coords;
      let count=0;
      const symbol=scene.symbols;
      for(let i=0;i<symbol.length;i++){
        if(i%64===0){await new Promise(r=>setTimeout(r,0));if(!$('tm-contact')||!$('dialog').open)return;}
        for(let j=0;j<i;j++){
          const threshold=.55*(MoleculeViewer.covalentRadius(symbol[i])+MoleculeViewer.covalentRadius(symbol[j]));
          const d=TrajectoryAnalysis.norm(geo.delta(p,i,j));
          if(d<threshold&&count++<200)rows.push({type:'原子近接',frame,indices:[j,i],detail:symbol[j]+(j+1)+'–'+symbol[i]+(i+1)+'　'+d.toFixed(3)+' Å'});
        }
      }
      paint();$('tm-contact').textContent=count+' 对近接 · 第 '+frame+' 帧';$('tm-contact').disabled=true;
    });
  }
  return {context,state,locate,step,temperature,extreme,availableMetrics,play,setRange,open,movie,trails,diagnostics,generate};
})();
