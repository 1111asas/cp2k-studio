// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
window.StudioScience21=(()=>{
  const kinds={pdos:'投影态密度',dos:'总态密度',charges:'原子电荷',cube:'三维网格',neb:'反应路径',hills:'偏置历史',fes:'自由能面'};
  const palette=['#7fc6d3','#edb46c','#b59ce4','#92c697','#e18b83','#b2c6e6'];
  const fields={
    pdos:[['sigma','σ (eV)','.12'],['orbital','轨道','all'],['reference','能量参考',{auto:'自动',absolute:'原能轴',fermi:'费米能'}]],
    dos:[['unit','输入能量',{auto:'按表头 / eV',Ha:'Hartree',eV:'eV'}],['reference','能量参考',{absolute:'原能轴',fermi:'费米能'}]],
    charges:[['method','布居分析',{auto:'最后一组',Mulliken:'Mulliken',Hirshfeld:'Hirshfeld'}]],
    cube:[['iso','等值（文件单位）','']],
    neb:[['unit','两列表能量',{eV:'eV',Ha:'Hartree'}]],
    hills:[['cv','CV 编号','1']],
    fes:[['dimensions','列数',{1:'一个 CV',2:'两个 CV'}],['temperature','温度 (K)','300'],['bins','分箱','40'],['logWeights','权重',{no:'等权平衡样本',yes:'末列为对数权重'}]]
  };
  const help={pdos:'CP2K .pdos · 轨道逐态权重或展宽曲线',dos:'CP2K .dos · 能量与态密度',charges:'CP2K 输出、.mulliken 或 .hirshfeld',
    cube:'单标量 CUBE · 差分按主网格减去参考网格',neb:'CP2K BAND 输出，或两列副本编号与能量',
    hills:'CP2K HILLS.metadynLog 或 PLUMED HILLS',fes:'每行一个平衡或已重加权样本 · CV 列后可附对数权重 · 空箱留白'};
  const id=s=>$('sci-'+s);
  const fmt=x=>!Number.isFinite(x)?'—':x===0?'0':Math.abs(x)<.001||Math.abs(x)>1e5?x.toExponential(3):String(+x.toFixed(5));
  let result=null,input=null,refs=[],mounted=false,token=0,worker=null,rejectWorker=null,plotFrame=0;
  const camera={yaw:.44,pitch:-.46,zoom:1};
  function optionsForm(kind,values={}){
    id('opts').innerHTML=fields[kind].map(([k,label,d])=>{
      const ctrl=typeof d==='object'?'<select>'+Object.entries(d).map(([key,name])=>'<option value="'+esc(key)+'">'+esc(name)+'</option>').join('')+'</select>':
        '<input value="'+esc(d)+'" '+(k==='orbital'?'placeholder="all"':'type="number" step="any"')+'>';
      return '<label data-option="'+k+'">'+esc(label)+ctrl+'</label>';
    }).join('');
    for(const el of id('opts').children){
      const key=el.dataset.option;
      if(values[key]!==undefined)el.lastElementChild.value=key==='logWeights'?(values[key]?'yes':'no'):String(values[key]);
    }
    id('hint').textContent=help[kind];
    show(id('ref'),kind==='cube');show(id('setup'),['hills','neb'].includes(kind));show(id('link'),kind==='charges');
  }
  function options(){
    const o={};
    for(const el of id('opts').children){
      const k=el.dataset.option,v=el.lastElementChild.value.trim();
      if(v!=='')o[k]=k==='logWeights'?v==='yes':v;
    }
    if(id('kind').value==='cube'){o.subtract=refs[0];o.subtract2=refs[1];}
    return o;
  }
  function textSummary(r){
    const s=r.summary;
    if(r.format==='cube')return [s.dims.join(' × ')+' 格点','等值 '+fmt(s.iso),s.triangles+' 个三角面','预览步长 '+s.steps.join(' × '),s.difference?'差分网格':'原始网格'];
    if(r.format==='charges')return [s.method,s.atoms+' 个原子','电荷和 '+fmt(s.totalCharge)+' e',s.range.map(fmt).join(' … ')+' e'];
    if(r.format==='neb')return [s.replicas+' 个副本','最高点 #'+s.highestImage,'相对初态 '+fmt(s.forwardEV)+' eV','相对末态 '+fmt(s.reverseEV)+' eV','末态 ΔE '+fmt(s.reactionEV)+' eV'];
    if(r.format==='hills')return [s.source,s.hills+' 个高斯',s.ncv+' 个 CV','高度 '+s.heightRange.map(fmt).join(' … ')+' '+s.heightUnit];
    if(r.format==='fes')return [s.samples+' 条样本',s.occupied+' 个有样本的箱',s.temperature+' K',s.weighted?'对数权重':'等权'];
    return [s.rows+' 行',s.reference==='Fermi'?'Eꜰ = 0':'文件能轴',s.fermiEV!=null?'Eꜰ '+fmt(s.fermiEV)+' eV':'',s.sigmaEV?'σ '+fmt(s.sigmaEV)+' eV':'',s.blocks>1?'第 '+s.blocks+' 段':''].filter(Boolean);
  }
  function current(){
    if(!result)return null;
    const {format,label,summary,xLabel,yLabel,series}=result;
    const first=series.slice(0,40),cap=Math.max(1,Math.floor(1500/first.length));
    return {format,label,summary,xLabel,yLabel,series:first.map(s=>({name:s.name,count:s.points.length,points:s.points.slice(0,cap)})),
      truncated:first.some(s=>s.points.length>cap)||first.length<series.length};
  }
  function stop(){
    token++;worker?.terminate();worker=null;
    rejectWorker?.(new Error('已取消分析。'));rejectWorker=null;
    if(mounted)show(id('stop'),false);
  }
  async function load(req){
    if(!req||!Object.hasOwn(kinds,req.format))throw Error('请选择支持的专业分析类型。');
    mount();stop();
    const seq=token;
    const payload={format:req.format,label:req.label,text:req.text,options:req.options||{}};
    id('hint').textContent='正在分析…';show(id('stop'),true);
    try{
      const r=await new Promise((resolve,reject)=>{
        rejectWorker=reject;
        if(typeof Worker==='undefined'){resolve(CPScience21.analyze(payload));return;}
        worker=new Worker('../domain/science21.js');
        worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.result);
        worker.onerror=e=>reject(Error(e.message||'分析线程启动失败。'));
        worker.postMessage(payload);
      });
      if(seq!==token)throw Error('数据已切换。');
      input=payload;result=r;refs=[payload.options.subtract,payload.options.subtract2].filter(Boolean);
      id('kind').value=r.format;optionsForm(r.format,{...payload.options,iso:r.summary.iso});
      id('file').textContent=r.label;id('file').title=r.label;
      id('status').textContent=textSummary(r).join('    ·    ');
      id('legend').innerHTML=r.series.map((s,i)=>'<span><i style="background:'+palette[i%palette.length]+'"></i>'+esc(s.name)+'</span>').join('');
      id('export').disabled=id('run').disabled=id('link').disabled=false;
      id('chart').classList.remove('sci-stale');
      id('plot').hidden=!['dos','pdos','neb'].includes(r.format);id('plot').disabled=false;
      id('legend').hidden=r.format==='cube';id('ref').textContent='参考网格'+(refs.length?' × '+refs.length:'');
      if(r.format==='cube'&&!r.mesh.length)id('hint').textContent='该等值没有交面，请调整等值。';
      if(r.format==='pdos'&&r.summary.orbitals)id('hint').textContent='轨道可选 all、'+r.summary.orbitals.join('、');
      if(r.format==='neb')id('hint').textContent='显示最后一组完整路径，收敛状态须结合原始输出核对。';
      const table=id('data');
      table.innerHTML='<thead><tr><th>序列</th><th>'+esc(r.xLabel)+'</th><th>'+esc(r.yLabel)+'</th>'+(r.summary.dimensions===2?'<th>ΔF (eV)</th>':'')+'</tr></thead><tbody>'+
        r.series.slice(0,30).flatMap(s=>s.points.slice(0,Math.floor(200/Math.min(r.series.length,30))).map((p,k)=>
          '<tr><td>'+esc(r.atoms?r.atoms[k].element:s.name)+'</td>'+p.map(v=>'<td>'+fmt(v)+'</td>').join('')+'</tr>')).join('')+'</tbody>';
      if(req.show!==false&&page!=='science')go('science');
      redraw();return current();
    }catch(error){if(seq===token)id('hint').textContent=error.message;throw error;}
    finally{if(seq===token){worker?.terminate();worker=null;rejectWorker=null;show(id('stop'),false);}}
  }
  function plotCurves(){
    const r=result;
    if(!r||!['dos','pdos','neb'].includes(r.format)||r.format!==id('kind').value)return;
    const lines=r.series.filter(s=>s.points.length).map((s,i)=>({
      name:s.name,xLabel:r.xLabel,yLabel:r.yLabel,color:palette[i%palette.length],
      points:s.points.map(([x,y])=>({x,y}))
    }));
    if(!lines.length)throw Error('没有可绘制的数据。');
    StudioGraphs.overlay(lines,{title:r.label,xLabel:r.xLabel,yLabel:r.yLabel});
  }
  function stale(){
    if(!result)return;
    id('export').disabled=id('link').disabled=id('plot').disabled=true;
    id('status').textContent='上次分析 · 参数已更改，请重新分析后再导出。';
    id('chart').classList.add('sci-stale');
  }
  function redraw(){
    cancelAnimationFrame(plotFrame);
    plotFrame=requestAnimationFrame(()=>{
      const canvas=id('chart'),w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h||!result)return;
      const d=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
      const c=canvas.getContext('2d');c.scale(d,d);
      if(result.format==='cube')volume(c,w,h,result);
      else chart(c,w,h,result);
    });
  }
  function chart(c,w,h,r){
    const heat=r.summary.dimensions===2,bar=r.format==='charges';
    let xmin=Infinity,xmax=-Infinity,ymin=bar?0:Infinity,ymax=bar?0:-Infinity,zmax=0;
    for(const s of r.series)for(const [x,y,z] of s.points){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);if(heat)zmax=Math.max(zmax,z);}
    if(heat)[[xmin,xmax],[ymin,ymax]]=r.summary.bounds;
    if(xmin===xmax){xmin-=.5;xmax+=.5;}
    if(ymin===ymax){ymin-=.5;ymax+=.5;}
    if(!heat){const extra=.05*(ymax-ymin);ymin-=extra;ymax+=extra;}
    if(bar){xmin-=.5;xmax+=.5;}
    const l=78,t=26,W=Math.max(40,w-l-28),H=Math.max(40,h-t-56);
    const X=x=>l+W*(x-xmin)/(xmax-xmin),Y=y=>t+H*(ymax-y)/(ymax-ymin);
    c.font='12px "Segoe UI",sans-serif';c.fillStyle=getComputedStyle(id('status')).color;
    c.strokeStyle='#8198b433';c.lineWidth=1;c.textAlign='right';
    for(let i=0;i<=4;i++){const y=t+H*i/4;c.fillText(fmt(ymax-(ymax-ymin)*i/4),l-10,y+4);c.beginPath();c.moveTo(l,y);c.lineTo(l+W,y);c.stroke();}
    c.textAlign='center';
    const ticks=W<370?3:5;
    for(let i=0;i<=ticks;i++)c.fillText(fmt(xmin+(xmax-xmin)*i/ticks),l+W*i/ticks,t+H+20);
    c.fillText(r.xLabel,l+W/2,h-9);c.textAlign='left';c.fillText(r.yLabel,10,15);
    if(heat){c.textAlign='right';c.fillText('ΔF   0 → '+fmt(zmax)+' eV',w-16,15);}
    for(const [i,s] of r.series.entries()){
      c.beginPath();c.lineWidth=1.65;c.strokeStyle=c.fillStyle=palette[i%palette.length];
      let last;
      for(const [x,y,z] of s.points){
        const px=X(x),py=Y(y);
        if(heat){const a=W/r.summary.bins,b=H/r.summary.bins;c.fillStyle='hsl('+(210-185*z/(zmax||1))+',65%,55%)';c.fillRect(px-a/2,py-b/2,a,b);}
        else if(bar){c.fillStyle=y<0?palette[0]:palette[1];const a=Math.max(.8,W/(xmax-xmin)*.76);c.fillRect(px-a/2,Y(0),a,py-Y(0));}
        else if(r.format==='hills'||s.points.length===1){c.fillRect(px-1.5,py-1.5,3,3);}
        else if(!last||r.format==='fes'&&Math.abs(last[0]-x)>1.2*(r.summary.bounds[0][1]-r.summary.bounds[0][0])/r.summary.bins)c.moveTo(px,py);
        else c.lineTo(px,py);
        last=[x,y];
      }
      if(!heat&&!bar)c.stroke();
      if(['neb','fes'].includes(r.format))for(const [x,y] of s.points){c.beginPath();c.arc(X(x),Y(y),2.5,0,Math.PI*2);c.fill();}
    }
  }
  function volume(c,w,h,r){
    const {mesh:m,summary:s}=r,center=s.originAngstrom.map((v,j)=>s.gridVectorsAngstrom.reduce((a,row,i)=>a+row[j]*(s.dims[i]-1)/2,v));
    const span=Math.hypot(...s.gridVectorsAngstrom.map((row,i)=>Math.hypot(...row)*(s.dims[i]-1)));
    const size=camera.zoom*.94*Math.min(w,h)/(span||1),cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw),cx=Math.cos(camera.pitch),sx=Math.sin(camera.pitch);
    const project=(x,y,z)=>{
      x-=center[0];y-=center[1];z-=center[2];
      const X=cy*x+sy*z,Z=-sy*x+cy*z;
      return [w/2+size*X,h/2-size*(cx*y-sx*Z),sx*y+cx*Z];
    };
    const faces=[];
    for(let i=0;i<m.length;i+=9){
      const a=project(m[i],m[i+1],m[i+2]),b=project(m[i+3],m[i+4],m[i+5]),d=project(m[i+6],m[i+7],m[i+8]);
      faces.push({z:(a[2]+b[2]+d[2])/3,a,b,d});
    }
    for(const [n,x,y,z] of r.nuclei){const a=project(x,y,z);faces.push({a,n,z:a[2]});}
    faces.sort((a,b)=>a.z-b.z);
    for(const {a,b,d,n} of faces){
      c.beginPath();
      if(n!==undefined){
        c.arc(a[0],a[1],Math.max(2.2,Math.min(14,size*.16)),0,Math.PI*2);
        c.fillStyle=({1:'#f2f4ef',6:'#858c9a',7:'#647bcf',8:'#eb7765'})[n]||'#eabe71';c.fill();continue;
      }
      const u=b.map((v,k)=>v-a[k]),v=d.map((v,k)=>v-a[k]);
      u[2]*=size;v[2]*=size;
      const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2],nz=u[0]*v[1]-u[1]*v[0];
      const light=Math.abs((-.35*nx-.5*ny+.79*nz)/(Math.hypot(nx,ny,nz)||1));
      c.fillStyle=c.strokeStyle='hsl('+(s.iso<0?22:188)+',48%,'+(35+light*32)+'%)';
      c.lineWidth=.5;c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.lineTo(d[0],d[1]);c.closePath();c.fill();c.stroke();
    }
    c.fillStyle=getComputedStyle(id('status')).color;c.font='12px sans-serif';c.fillText('拖动旋转 · 滚轮缩放 · 双击重置',16,h-15);
  }
  function mapCharges(){
    const v=window.modelViewer?.(),scene=v?.getScene(),atoms=result?.atoms;
    if(!scene||!atoms||atoms.length!==scene.symbols.length||atoms.some((a,i)=>a.id!==i+1||a.element.toLowerCase()!==scene.symbols[i].toLowerCase()))
      throw Error('当前轨迹与电荷表的原子数、元素或顺序不匹配。');
    const span=Math.max(...result.summary.range.map(Math.abs))||1;
    const visual=v.getVisualState();
    visual.colors=atoms.map((a,i)=>{
      const target=a.charge<0?[66,147,209]:[236,105,79],f=Math.abs(a.charge)/span;
      return [i,'#'+target.map(n=>Math.round(230*(1-f)+n*f).toString(16).padStart(2,'0')).join('')];
    });
    v.restoreVisualState(visual);go('structure');
  }
  function openSetup(){
    const mode=id('kind').value;
    const fields=mode==='neb'?[['type','方法','CI-NEB'],['images','副本数','7'],['start','初态 XYZ',''],['end','末态 XYZ','']]:
      [['atoms','距离 / 角度原子编号',(window.modelScene?.()?.indices||[]).map(i=>i+1).join(' ')],['colvar','COLVAR 序号','1'],
       ['scale','宽度（内部单位）',''],['height','高度 (eV)',''],['stride','间隔（步）',''],['gamma','WT 偏置因子（可选）','']];
    const markup='<div class="wb-fields">'+fields.map(([key,label,v])=>'<label>'+esc(label)+(key==='type'?'<select id="sci-p-type"><option>CI-NEB</option><option>IT-NEB</option></select>':'<input id="sci-p-'+key+'" value="'+esc(v)+'">')+'</label>').join('')+
      '</div><textarea id="sci-snippet" readonly rows="13" placeholder="按片段注释放入对应输入区段"></textarea>';
    const generate=()=>id('snippet').value=CPScience21.setup(mode,Object.fromEntries(fields.map(([k])=>[k,id('p-'+k).value])));
    modal(mode==='neb'?'NEB 输入片段':'MetaD / WTMetaD 输入片段',markup,[['关闭'],['生成',()=>{generate();return false;}],['保存片段',async()=>{await api.save(mode+'.inc',generate());return false;},true]]);
  }
  const catFormats={elec:['pdos','dos','charges','cube'],barrier:['neb','hills','fes']};
  let category='elec';
  function setCategory(cat,initial,restore){
    if(!mounted)mount();
    category=cat;
    for(const b of all('[data-sci-cat]'))b.classList.toggle('active',b.dataset.sciCat===cat);
    const isTraj=cat==='traj';
    show(id('panel-21'),!isTraj);
    show($('science-traj'),isTraj);
    if(isTraj){
      window.StudioScience?.mountInline?.($('science-traj'),initial,restore);
    }else{
      const allowed=catFormats[cat]||Object.keys(kinds);
      for(const opt of id('kind').options)opt.hidden=!allowed.includes(opt.value);
      if(!allowed.includes(id('kind').value)){
        id('kind').value=allowed[0];
        id('kind').onchange();
      }
      redraw();
    }
    requestAnimationFrame(()=>document.dispatchEvent(new Event('wb-refresh')));
  }
  function mount(){
    if(mounted){
      if(category==='traj')window.StudioScience?.mountInline?.($('science-traj'));
      else redraw();
      return;
    }
    const root=document.createElement('section');
    root.id='science';root.className='page'+(page==='science'?'':' hide');$('main').append(root);
    root.innerHTML=`<div class="sci-cats">
      <button type="button" class="btn active" data-sci-cat="elec">电子与网格</button>
      <button type="button" class="btn" data-sci-cat="barrier">势垒与自由能</button>
      <button type="button" class="btn" data-sci-cat="traj">轨迹统计</button>
      <span class="push"></span><span class="sci-cat-note">电子结构、自由能与轨迹统计统一工作台</span>
      </div>
      <div id="sci-panel-21">
      <div class="sci-controls">
      <select id="sci-kind" aria-label="分析类型">${Object.entries(kinds).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join('')}</select>
      <button class="btn primary" id="sci-open">打开数据</button><input hidden type="file" id="sci-browse">
      <button class="btn hide" id="sci-ref">参考网格</button><input hidden type="file" id="sci-refs" multiple>
      <button class="btn hide" id="sci-setup">输入片段</button>
      <button class="btn hide" id="sci-link" disabled>映射到结构</button>
      <span class="push"></span><button class="btn" id="sci-stop">取消</button>
      <button class="btn" id="sci-plot" hidden disabled>科研绘图</button><button class="btn" id="sci-export" disabled>导出 CSV</button>
      </div><div class="sci-controls"><div id="sci-opts"></div><button id="sci-run" class="btn" disabled>重新分析</button></div>
      <div class="card sci-body"><div class="sci-head"><strong id="sci-file">数据分析</strong><div id="sci-legend"></div></div>
      <div id="sci-status"></div><div class="sci-stage"><canvas id="sci-chart"></canvas></div>
      <div id="sci-hint" role="status"></div></div>
      <details class="card sci-detail"><summary>数值预览 · 前 200 行</summary><div><table id="sci-data"></table></div></details>
      </div>
      <div id="science-traj" class="hide"></div>`;
    mounted=true;show(id('stop'),false);optionsForm(id('kind').value);
    for(const b of all('[data-sci-cat]',root))b.onclick=()=>setCategory(b.dataset.sciCat);
    id('kind').onchange=()=>{stop();refs=[];optionsForm(id('kind').value);id('ref').textContent='参考网格';id('run').disabled=input?.format!==id('kind').value;id('link').disabled=result?.format!=='charges';stale();};
    id('opts').oninput=stale;
    id('opts').onchange=stale;
    id('plot').onclick=wrap(plotCurves);
    id('open').onclick=()=>id('browse').click();
    id('browse').onchange=wrap(async()=>{
      const file=id('browse').files[0];id('browse').value='';if(!file)return;
      const format=id('kind').value,opts=options();
      await load({format,text:await file.text(),label:file.name,options:opts});
    });
    id('ref').onclick=()=>id('refs').click();
    id('refs').onchange=wrap(async()=>{
      const files=[...id('refs').files];id('refs').value='';
      if(files.length>2)throw Error('最多选择两份参考网格。');
      refs=await Promise.all(files.map(f=>f.text()));stale();id('ref').textContent='参考网格 × '+refs.length;
    });
    id('ref').oncontextmenu=e=>{e.preventDefault();refs=[];stale();id('ref').textContent='参考网格';};
    id('ref').title='选择一到两份参考网格，右键清空。';
    id('run').onclick=wrap(()=>load({...input,options:options()}));id('stop').onclick=()=>{stop();id('hint').textContent='已取消。';};
    id('export').onclick=wrap(()=>api.save(result.format+'-analysis.csv',CPScience21.csv(result)));
    id('link').onclick=wrap(mapCharges);id('setup').onclick=wrap(openSetup);
    const canvas=id('chart');let drag;
    canvas.oncontextmenu=e=>{
      if(id('plot').hidden||id('plot').disabled||!result)return;
      e.preventDefault();e.stopPropagation();
      const items=[['sliders-horizontal','科研绘图与导出',plotCurves],['download','导出数据 · CSV',()=>id('export').click()]];
      if(window.StudioPanes)items.push(null,['panels-top-left','在独立窗口查看',()=>StudioPanes.detach('sci-chart')],['palette','面板外观',()=>StudioPanes.edit('sci-chart')]);
      StudioWorkbench.menu(e.clientX,e.clientY,items);
    };
    canvas.onpointerdown=e=>{if(result?.format==='cube'){drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}};
    canvas.onpointermove=e=>{if(!drag)return;camera.yaw+=(e.clientX-drag.x)*.01;camera.pitch+=(e.clientY-drag.y)*.01;drag={x:e.clientX,y:e.clientY};redraw();};
    canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;};
    canvas.onwheel=e=>{if(result?.format!=='cube')return;e.preventDefault();camera.zoom=Math.max(.1,Math.min(25,camera.zoom*Math.exp(-.001*e.deltaY)));redraw();};
    canvas.ondblclick=()=>{Object.assign(camera,{yaw:.44,pitch:-.46,zoom:1});redraw();};
    new ResizeObserver(redraw).observe(canvas);
    setCategory(category);
  }
  return {mount,setCategory,load:req=>{const cat=catFormats.barrier.includes(req?.format)?'barrier':'elec';setCategory(cat);return load(req);},stop,current,mapCharges,setup:CPScience21.setup,csv:()=>{if(!result)throw Error('尚未加载分析数据。');return CPScience21.csv(result);}};
})();
