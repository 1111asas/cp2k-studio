'use strict';
const trajectoryKinds=ScienceMath.kinds;
async function openTrajectoryAnalysis(initial){return StudioScience.open(initial);}
window.StudioScience=(()=>{
  const localGroups=new Map(),inferred=new Map(),radial=['rdf','planar'],pairModes=[...radial,'coordination','distribution','bondLength','bondAngle','hbond'];
  const simple=['distance','angle','joint'],binned=[...radial,'distribution','bondLength','bondAngle','density','joint'];
  const fromCoordinates=['msd','diffusion','vacf','vdos','rmsd','rmsf'];
  const reserved=['水氧','水氢','水分子','基底','溶液'],sleep=()=>new Promise(r=>setTimeout(r,0));
  function context(){
    const demo=page==='project'&&!liveScene&&!project.files.length;
    const ref=demo&&sampleMeta?{...sampleMeta,raw:exampleCache.xyz,name:'内置示例',example:true}:trajectory;
    if(!ref)throw Error('请先打开结构或轨迹。');
    const viewer=demo?samplePreview:view,scene=viewer?.getScene();
    if(!scene)throw Error('当前结构尚未就绪。');
    const {symbols,indices}=scene,axes=scene.estimated?'':scene.periodic,lattice=scene.estimated?null:scene.vectors;
    const geo=TrajectoryAnalysis.geometry(lattice,axes);
    let hash=2166136261;
    for(const s of symbols)hash=Math.imul(hash^(s.charCodeAt(0)*128+(s.charCodeAt(1)||0)),16777619);
    const id=[ref.example?'sample':ref.file||ref.name,ref.example?0:activeStructure?.segment||0,symbols.length,hash].join('|');
    const key='cp2k.groups.v2.'+id;
    const n=ref.frames,unique=[...new Set(symbols)],radii=symbols.map(MoleculeViewer.covalentRadius);
    const stepAxis=ref.steps?.length===n&&ref.steps.every((s,i,a)=>Number.isFinite(s)&&(!i||s>a[i-1]));
    const radius=Number.isFinite(geo.limit)?Math.max(.000001,Math.min(6,Math.floor(geo.limit*1000)/1000)):6;
    return {demo,ref,viewer,scene,axes,lattice,geo,id,key,n,symbols,unique,indices,radii,stepAxis,radius};
  }
  function groups(c){
    try{c=c||context();}catch{return [];}
    if(!localGroups.has(c.key)){
      let saved=[];
      try{saved=JSON.parse(localStorage.getItem(c.key)||'[]').filter(g=>typeof g.name==='string'&&Array.isArray(g.indices)&&g.indices.length&&g.indices.every(i=>Number.isInteger(i)&&i>=0&&i<c.symbols.length));}catch{}
      localGroups.set(c.key,saved);
    }
    return localGroups.get(c.key).map(g=>({...g,indices:g.indices.slice()}));
  }
  function save(c,list){
    localGroups.set(c.key,list);
    try{localStorage.setItem(c.key,JSON.stringify(list));}catch{toast('该分组仅在当前窗口保留。');}
  }
  function createGroup(name,ids){
    const c=context(),list=groups(c),key=String(name??'').trim().normalize('NFKC');
    if(!key||key.length>36||/[\r\n\u2028\u2029]/.test(key))throw Error('请填写 1 至 36 个字符的分组名称。');
    if(c.unique.some(s=>s.toLowerCase()===key.toLowerCase())||['全部','已选'].includes(key))throw Error('分组名称请避开元素名、“全部”和“已选”。');
    if(list.some(g=>g.name.normalize('NFKC')===key))throw Error('同名分组已存在。可在 @原子分组 中编辑。');
    const raw=String(ids??'').normalize('NFKC').trim();
    const indices=raw==='已选'?[...new Set(c.indices)]:ScienceMath.parseIds(raw,c.symbols.length);
    if(!indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=c.symbols.length))throw Error('请选择原子或提供有效的原子编号。');
    save(c,[...list,{name:key,indices:indices.slice()}]);
    return indices;
  }
  window.addEventListener('storage',e=>{if(!e.key)localGroups.clear();else localGroups.delete(e.key);});
  function reader(c){
    let cached;
    return async i=>{
      let data,xyz;
      if(c.ref.indexed){
        data=CPData.read(await api.xyzFrame(c.ref.file,i),{name:c.ref.name,typeMap:c.ref.display?.typeMap});
        xyz=MoleculeViewer.parseXYZ(data.xyz);
        if(xyz.symbols.length!==c.symbols.length||c.symbols.some((s,k)=>s!==xyz.symbols[k]))throw Error('第 '+(i+1)+' 帧的元素顺序或原子数发生变化，请分段分析。');
      }else xyz=cached??=MoleculeViewer.parseXYZ(c.ref.raw);
      const j=c.ref.indexed?0:i;
      const vectors=c.scene.manualCell?c.lattice:data?.vectors||c.scene.frameVectors?.[i]||c.lattice;
      const time=Number(xyz.meta.comments[j]?.match(/\btime\s*[:=]\s*([-+\d.eEdD]+)/i)?.[1]?.replace(/[Dd]/,'E'));
      const coords=xyz.frames[j];
      if(!coords)throw Error('读取第 '+(i+1)+' 帧失败，请重新打开轨迹。');
      return {coords,vectors,time,x:c.stepAxis?c.ref.steps[i]:i+1,frame:i+1};
    };
  }
  const identities=new WeakMap(),molecules=new Map();
  let nextIdentity=0;
  function inferenceKey(c){
    const ref=c.demo?sampleMeta:c.ref;
    if(!identities.has(ref))identities.set(ref,++nextIdentity);
    return JSON.stringify([identities.get(ref),c.key,c.lattice,c.axes]);
  }
  async function auto(c,breathe){
    const key=inferenceKey(c);
    if(!inferred.has(key)){
      const data=await reader(c)(0);
      const found=await ScienceMath.autoGroups(c.symbols,data.coords,TrajectoryAnalysis.geometry(data.vectors,c.axes),c.radii,breathe||sleep);
      if(inferred.size>12)inferred.clear();
      inferred.set(key,found);
    }
    return inferred.get(key);
  }
  // Compare element multiplicities rather than display order (e.g. NH3 and H3N).
  function formulaKey(formula,c){
    const text=formula.normalize('NFKC'),counts=new Map();
    if(!/^(?:[A-Z][a-z]?(?:[1-9]\d*)?)+$/.test(text))return;
    for(const [,symbol,digits] of text.matchAll(/([A-Z][a-z]?)(\d*)/g)){
      if(!c.unique.includes(symbol))return;
      const count=(counts.get(symbol)||0)+Number(digits||1);
      if(count>c.symbols.length)return;
      counts.set(symbol,count);
    }
    return [...counts].sort(([a],[b])=>a.localeCompare(b)).map(([s,n])=>s+n).join('');
  }
  async function moleculeIds(formula,c,breathe){
    const wanted=formulaKey(formula,c);
    if(!wanted)return;
    const key=inferenceKey(c);
    if(!molecules.has(key)){
      const d=await reader(c)(0),geo=TrajectoryAnalysis.geometry(d.vectors,c.axes);
      const clusters=await ScienceMath.components(c.symbols.map((_,i)=>i),d.coords,geo,c.radii,1.15,breathe||sleep);
      const byFormula=new Map();
      for(const cluster of clusters){
        const k=formulaKey(ScienceMath.composition(cluster,c.symbols),c);
        if(!k)continue;
        if(!byFormula.has(k))byFormula.set(k,[]);
        for(const i of cluster)byFormula.get(k).push(i);
      }
      if(molecules.size>=4)molecules.clear();
      molecules.set(key,byFormula);
    }
    return molecules.get(key).get(wanted);
  }
  // Completion is synchronous and cheap by default. Only explicitly requested
  // group discovery reads frame 1 and infers connectivity.
  function availableGroups({infer=false}={}){
    let c;
    try{c=context();}catch{return infer?Promise.resolve([]):[];}
    const names=found=>{
      const all=[...groups(c),...found],base=all.find(g=>g.name==='基底');
      return [...new Set([...c.unique,...all.map(g=>g.name),...(base&&base.indices.length<c.symbols.length?['溶液']:[]),
        ...(c.indices.length?['已选']:[]),'全部'])];
    };
    if(!infer)return names(inferred.get(inferenceKey(c))||[]);
    return auto(c).then(found=>{
      try{return context().key===c.key?names(found):[];}catch{return [];}
    });
  }
  async function resolveGroup(name,c=context(),breathe){
    if(typeof name==='string')name=name.trim();
    let ids;
    if(Array.isArray(name))ids=name;
    else if(name==='全部')ids=c.symbols.map((_,i)=>i);
    else if(name==='已选')ids=c.indices;
    else if(c.unique.includes(name))ids=c.symbols.flatMap((s,i)=>s===name?[i]:[]);
    else {
      const saved=groups(c);
      ids=saved.find(g=>g.name===name)?.indices;
      if(!ids&&typeof name==='string'){
        const normalized=name.normalize('NFKC');
        const equivalent=saved.filter(g=>g.name.normalize('NFKC')===normalized);
        if(equivalent.length===1)ids=equivalent[0].indices;
        else if(equivalent.length>1)throw Error('多个分组名称与输入相近，请在原子分组中核对名称。');
        else if(name==='溶液'){
          const base=new Set(await resolveGroup('基底',c,breathe));
          ids=c.symbols.flatMap((_,i)=>base.has(i)?[]:[i]);
        }else if(reserved.includes(name))ids=(await auto(c,breathe)).find(g=>g.name===name)?.indices;
        else if(normalized.startsWith('分子:'))ids=await moleculeIds(normalized.slice(3).trim(),c,breathe);
        else {
          const matches=c.unique.filter(s=>s.toLowerCase()===name.toLowerCase());
          if(matches.length===1){
            if(formulaKey(name,c)&&/[A-Z].*[A-Z]/.test(name))throw Error('请选择元素 '+matches[0]+' 或明确输入 分子:'+name+'。');
            ids=c.symbols.flatMap((s,i)=>s===matches[0]?[i]:[]);
          }else if(!matches.length)ids=await moleculeIds(name,c,breathe);
        }
      }
    }
    if(!ids?.length)throw Error('当前结构没有可用的“'+String(name)+'”原子，请在原子分组中定义。');
    if(!ids.every(i=>Number.isInteger(i)&&i>=0&&i<c.symbols.length))throw Error('选中的原子编号超出当前结构范围。');
    return [...new Set(ids)];
  }
  function reveal(v,ids){
    const hide=new Set(v.getScene().hidden);
    if(ids.some(i=>hide.has(i)))v.showAll();
    v.selectAtoms(ids);
  }
  async function selectGroup(name){
    const c=context(),ids=await resolveGroup(name,c);
    if(context().key!==c.key)throw Error('结构已切换，请重新选择原子组。');
    if(!['project','overview','structure'].includes(page))go('structure');
    reveal(c.viewer,ids);return ids;
  }
  function editGroups(back){
    const c=context();pause();pausePreview();
    const choices=[...c.unique,...reserved,'全部'];
    modal('原子分组',`<div id="sg-form">
      <div class="ta-meta">${esc(c.ref.name)}　·　${c.symbols.length} 原子</div>
      <div class="ta-fields"><label class="field"><span>分组名称</span><input id="sg-name" maxlength="36" placeholder="如 表面氧"></label>
      <label class="field"><span>从已有选择填入</span><select id="sg-source"><option value="">当前选择</option>${options(choices)}</select></label></div>
      <label class="field"><span>原子编号</span><textarea id="sg-ids" rows="3" placeholder="1-8, 12, 18">${ScienceMath.ranges(c.indices)}</textarea></label>
      <div class="ta-fields"><button class="btn" id="sg-select">预览选择</button><button class="btn" id="sg-save">保存分组</button></div>
      <div id="sg-groups"></div>
      <details><summary>自动分组规则</summary>首帧按最近 O–H ≤ 1.2 Å 分配氢，带两个氢的氧归为水氧。基底取其余重原子中的最大连通组，成键上限为共价半径和的 1.15 倍。溶液默认包含基底以外的原子。分子式按首帧共价连通组匹配。可保存同名分组覆盖自动识别。</details>
    </div>`,[[typeof back==='function'?'返回分析':'完成',typeof back==='function'?()=>{back();return false;}:null,true]]);
    const name=$('sg-name'),ids=$('sg-ids'),source=$('sg-source');
    function redraw(){
      const list=groups(c);
      $('sg-groups').innerHTML=list.map(g=>`<div><strong>${esc(g.name)}</strong><span>${g.indices.length} 原子</span><button class="link">选中</button><button class="link">编辑</button><button class="link">删除</button></div>`).join('');
      [...$('sg-groups').children].forEach((el,i)=>{
        const [pick,edit,del]=el.querySelectorAll('button'),g=list[i];
        pick.onclick=()=>{reveal(c.viewer,g.indices);$('dialog').close();};
        edit.onclick=()=>{name.value=g.name;ids.value=ScienceMath.ranges(g.indices);name.focus();};
        del.onclick=()=>{save(c,list.filter(item=>item!==g));redraw();};
      });
    }
    redraw();
    source.onchange=wrap(async()=>{
      const key=source.value;if(!key){ids.value=ScienceMath.ranges(c.indices);return;}
      const selection=await resolveGroup(key,c);
      if(source.value===key){ids.value=ScienceMath.ranges(selection);if(reserved.includes(key))name.value=key;}
    });
    $('sg-select').onclick=wrap(()=>{reveal(c.viewer,ScienceMath.parseIds(ids.value,c.symbols.length));$('dialog').close();});
    $('sg-save').onclick=wrap(()=>{
      const text=name.value.trim(),indices=ScienceMath.parseIds(ids.value,c.symbols.length);
      if(!text||c.unique.includes(text)||['全部','已选'].includes(text))throw Error('请填写分组名称，避开已有元素名、“全部”和“已选”。');
      const list=groups(c).filter(g=>g.name!==text);
      save(c,[...list,{name:text,indices}]);redraw();$('dialog-error')?.remove();
    });
  }
  function range(c,opts){
    const first=opts.first??1,last=opts.last??c.n,stride=opts.stride??1;
    if(![first,last,stride].every(Number.isInteger)||first<1||first>last||last>c.n||stride<1)throw Error('帧范围应在 1 至 '+c.n+' 之间，起始帧不能超过结束帧。');
    return {first,last,stride,frames:Math.floor((last-first)/stride)+1};
  }
  function pulse(opts){
    let last=performance.now();
    return async()=>{
      if(performance.now()-last>30){await sleep();last=performance.now();}
      if(opts.active&&!opts.active())throw Error('分析已取消。');
    };
  }
  async function closest(a,b,opts={}){
    const c=context(),read=reader(c),r=range(c,opts),breathe=pulse(opts);
    const groupA=await resolveGroup(a,c,breathe),groupB=await resolveGroup(b,c,breathe);
    const calc=TrajectoryAnalysis.series({mode:'coordination',groupA,groupB,periodic:c.axes,cutoff:1});
    for(let i=r.first-1;i<r.last;i+=r.stride){
      const d=await read(i);await calc.add(d.coords,d.x,d.vectors,breathe,d.frame);await breathe();
    }
    const answer=calc.result().closest;
    if(!answer)throw Error('没有可比较的原子对。');
    return {...answer,symbols:answer.indices.map(i=>c.symbols[i]),step:c.ref.steps?.[answer.frame-1]??null};
  }
  const short=x=>Number.isFinite(x)?String(+x.toPrecision(5)):'—';
  function describe(mode,r,c,opts){
    const peaks=r.peaks,parts=[];
    if(r.closest)parts.push('最近 '+short(r.closest.distance)+' Å');
    if(peaks?.peak)parts.push('首峰 '+short(peaks.peak.x)+' Å');
    if(peaks?.valley&&!opts.compareFrames&&peaks.coordination!=null){
      parts.push('候选首谷 '+short(peaks.valley.x)+' Å',(mode==='planar'?'投影邻居 ':'配位数 ')+short(peaks.coordination)+'（< '+short(peaks.valley.upper)+' Å）');
    }
    if(r.fit)parts.push('D ≈ '+short(r.fit.d)+' cm²/s','R² '+short(r.fit.r2),'所选时段线性拟合');
    if(r.species)parts.push('末帧 '+Object.entries(r.species).slice(0,8).map(([s,n])=>s+' × '+n).join('，'));
    if(r.interval)parts.push('坐标差分 · Δt '+short(r.interval)+' fs');
    if(opts.layer)parts.push('XYZ'[opts.layer.axis]+' ∈ ['+opts.layer.min+', '+opts.layer.max+') Å');
    if(mode==='rmsf'||mode==='rmsd')parts.push('未拟合旋转或平移');
    if(!parts.length)parts.push(r.points.length+' 个数据点');
    return parts.join('　·　');
  }
  function radialSummary(o,r,other){
    const centers=d=>short(d.centerSamples/d.frames);
    const centerLabel=o.layer&&o.layer.apply!=='b'?'每帧平均中心数 ':'中心数 ';
    const counts=centers(r)+(other&&centers(r)!==centers(other)?' / '+centers(other)+'（首 / 末）':'');
    const pieces=[centerLabel+counts+'，箱宽 '+short(r.binWidth)+' Å'];
    const label=o.mode==='planar'?'投影邻居数':'配位数';
    if(r.reference){
      const ref=r.reference,cn=short(ref.coordination);
      pieces.push(label+'（< '+ref.radius+' Å）'+(other?'首段 '+cn+'，末段 '+short(other.reference.coordination):cn));
    }else if(other)pieces.push('同一半径下的累计'+label+'见数据表，可指定统一半径');
    return pieces.join('。')+'。';
  }

  function resultLabels(c,o,r){
    const key=o.mode;
    const y={rdf:r.normalization==='density'?'球壳数密度 ρ(r) (Å⁻³)':r.normalization==='local'?'局部 g(r)':'g(r)',planar:'平面 g(r)',distribution:'概率密度 (Å⁻¹)',
      coordination:'平均配位数',distance:'距离 (Å)',angle:'角度 (°)',density:'数密度 (Å⁻³)',hbond:'氢键数',bondLength:'概率密度 (Å⁻¹)',bondAngle:'概率密度 (°⁻¹)',
      msd:'MSD (Å²)',diffusion:'MSD (Å²)',rmsd:'RMSD (Å)',rmsf:'RMSF (Å)',vacf:'归一化 VACF',vdos:'谱强度 (a.u.)',molecules:o.formula||'连通组分数',joint:'B–C 距离 (Å)'}[key];
    const x={rdf:'距离 (Å)',distribution:'距离 (Å)',bondLength:'键长 (Å)',planar:'投影距离 (Å)',bondAngle:'键角 (°)',density:'沿 '+('ABC'[o.axis??2])+' 法向 (Å)',joint:'A–B 距离 (Å)',rmsf:'原子编号',vacf:'延迟 (fs)',vdos:'频率 (THz)'}[key]||
      (fromCoordinates.includes(key)&&r.timed?'时间 (fs)':c.stepAxis?'MD 步':'帧');
    return {x,y};
  }
  function makePick(c,r,o){
    const points=r.points;
    if(['density','bondAngle','vacf','vdos'].includes(o.mode))return null;
    return async x=>{
      const p=points.reduce((a,b)=>Math.abs(a.x-x)<=Math.abs(b.x-x)?a:b),hit=p.sample||p;
      if(!hit.frame&&!hit.indices)return toast('这个分箱没有对应的原子对。');
      if(context().key!==c.key)throw Error('轨迹已切换，请重新分析。');
      pause();pausePreview();
      if(!['project','structure'].includes(page))go('structure');
      if(hit.frame)await StudioTimeline.locate(hit.frame);
      const ids=hit.indices||(o.mode==='joint'?o.indices:null);
      if(ids?.length){
        const v=window.modelViewer();reveal(v,ids);v.fitSelection();
        toast((hit.frame?'第 '+hit.frame+' 帧　':'')+ids.map(i=>c.symbols[i]+(i+1)).join('–')+(hit.distance!=null?'　'+(o.mode==='planar'?'投影 ':'')+short(hit.distance)+' Å':''));
      }
    };
  }
  function heatmap(r,locate){
    const {axes,bins,cells}=r.joint,top=cells.reduce((v,p)=>Math.max(v,p.count),1);
    const tick=(axis,k)=>short(axis.min+axis.step*bins*k/4);
    const x=axes[0],y=axes[1];
    let labels='';
    for(let i=0;i<5;i++)labels+='<text text-anchor="middle" x="'+(70+110*i)+'" y="477">'+tick(x,i)+'</text><text text-anchor="end" x="62" y="'+(460-110*i)+'">'+tick(y,i)+'</text>';
    const rects=cells.map((p,k)=>'<rect data-cell="'+k+'" x="'+(70+p.i*440/bins)+'" y="'+(16+(bins-1-p.j)*440/bins)+'" width="'+440/bins+'" height="'+440/bins+'" opacity="'+(.22+.78*p.count/top)+'"><title>'+short(p.x)+' Å × '+short(p.y)+' Å · '+p.count+' 帧</title></rect>').join('');
    modal('二维联合分布',`<div id="ta-heat"><svg viewBox="0 0 540 514" role="img" aria-label="两段距离的联合分布">
      <rect x="70" y="16" width="440" height="440" fill="var(--strip)" stroke="var(--line)"/>${rects}${labels}
      <text x="290" y="506" text-anchor="middle">A–B 距离 (Å)</text><text transform="translate(15,236) rotate(-90)" text-anchor="middle">B–C 距离 (Å)</text></svg>
      <div class="ta-meta">${r.frames} 帧　·　最深色 ${top} 帧　·　点击色块定位首个命中帧</div></div>`,[['导出 Excel',async()=>{
        const rows=cells.map(p=>[p.x,p.y,p.count,p.probability,p.frame]);
        await api.save('joint.xlsx',CPExcel.write([{name:'二维联合分布',columns:['A–B (Å)','B–C (Å)','计数','概率','首帧'],rows}]));
        return false;
      }],['查看数据',null,true]]);
    for(const rect of all('#ta-heat [data-cell]'))rect.onclick=wrap(()=>{$('dialog').close();return locate(cells[+rect.dataset.cell].frame);});
  }
  function chartPreview(series,xLabel,yLabel,escapeHtml){
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    for(const data of series)for(const {x,y} of data.points){
      if(!Number.isFinite(x)||!Number.isFinite(y))continue;
      xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
    }
    if(!Number.isFinite(xmin))return '';
    const xPos=x=>xmax===xmin?355:76+558*(x-xmin)/(xmax-xmin);
    const yPos=y=>ymax===ymin?87:150-124*(y-ymin)/(ymax-ymin);
    let html='<svg class="ta-chart" role="img" aria-label="'+escapeHtml(yLabel)+'" viewBox="0 0 660 198">'+
      '<path d="M76 26V150H634" stroke="currentColor" opacity=".45" fill="none"/>'+
      '<text x="76" y="15">'+escapeHtml(yLabel)+'</text><text x="355" y="190" text-anchor="middle">'+escapeHtml(xLabel)+'</text>';
    const tick=(x,y,v,anchor)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'">'+short(v)+'</text>';
    html+=tick(xPos(xmin),167,xmin,'middle')+tick(68,yPos(ymin)+4,ymin,'end');
    if(xmax!==xmin)html+=tick(634,167,xmax,'middle');
    if(ymax!==ymin)html+=tick(68,30,ymax,'end');
    for(const [i,data] of series.entries()){
      const color=i?'var(--ink)':'var(--accent)';
      const samples=[],step=Math.max(1,Math.ceil(data.points.length/2400));
      for(let k=0;k<data.points.length;k++){
        const {x,y}=data.points[k];
        if(k%step&&k!==data.points.length-1||!Number.isFinite(x)||!Number.isFinite(y))continue;
        samples.push([xPos(x).toFixed(2),yPos(y).toFixed(2)]);
      }
      if(samples.length===1)html+='<circle cx="'+samples[0][0]+'" cy="'+samples[0][1]+'" r="3" fill="'+color+'"/>';
      else html+='<polyline fill="none" stroke="'+color+'" stroke-width="1.8" '+(i?'stroke-dasharray="6 3" ':'')+'points="'+samples.join(' ')+'"/>';
      if(series.length>1){
        const lx=493+i*79;
        html+='<path d="M'+lx+' 11h22" stroke="'+color+'" stroke-width="2" '+(i?'stroke-dasharray="6 3"':'')+'/><text x="'+(lx+28)+'" y="15">'+(i?'末段':'首段')+'</text>';
      }
    }
    return html+'</svg>';
  }
  function publish(c,o,r,other){
    const {x,y}=resultLabels(c,o,r),isRdf=radial.includes(o.mode),pick=makePick(c,r,o);
    const suffix=o.mode==='planar'?' · '+o.plane:fromCoordinates.includes(o.mode)?' · '+o.axes:'';
    const title=trajectoryKinds[o.mode]+suffix+' · '+o.tag+' · '+r.frames+' 帧';
    r.summary=describe(o.mode,r,c,o);
    const extra=[],column=(name,fn)=>extra.push({name,fn});
    const first=other?'首段 · ':'',cn=o.mode==='planar'?'投影邻居数':'配位数';
    if(isRdf||o.mode==='distribution'||o.mode==='bondLength'){
      column(first+'原子对计数',p=>p.count);column(first+'累计'+cn,p=>p.coordination);column('分箱上界 (Å)',p=>p.upper);
    }
    if(r.fit)column('拟合 MSD (Å²)',p=>p.fitted);
    if(o.mode==='joint')column('帧',p=>p.frame);
    if(o.mode==='molecules'){
      const species=[...new Set(r.points.flatMap(p=>Object.keys(p.species)))].slice(0,80);
      for(const s of species)column(s+' 数量',p=>p.species[s]||0);
    }
    let compare,compareCoordination;
    if(other){
      column('末段 · '+y,(_,i)=>other.points[i].y);
      column('末段 · 原子对计数',(_,i)=>other.points[i].count);
      column('末段 · 累计'+cn,(_,i)=>other.points[i].coordination);
      const pair=[r,other].map((data,i)=>({name:(i?'末':'首')+r.frames+' 帧 · '+o.tag,points:data.points,xLabel:x,yLabel:y,pick:makePick(c,data,o)}));
      compare=()=>StudioGraphs.overlay(pair,{title:o.tag+' · 首尾对比',xLabel:x,yLabel:y,radial:true,cutoff:o.cutoff});
      compareCoordination=()=>{
        const xLabel='分箱上界 (Å)',yLabel='累计'+cn;
        const curves=pair.map(d=>({name:d.name,xLabel,yLabel,points:d.points.map(p=>({x:p.upper,y:p.coordination}))}));
        StudioGraphs.overlay(curves,{title:o.tag+' · '+yLabel,xLabel,yLabel,radial:true,cutoff:o.cutoff});
      };
      other.summary=describe(o.mode,other,c,o);
      r.summary='首段 '+r.summary+'。末段 '+other.summary;
    }
    if(isRdf){
      r.summary=radialSummary(o,r,other)+r.summary;
      if(r.reference){
        const name='固定'+cn+' (< '+r.reference.radius+' Å)';
        column(first+name,()=>r.reference.coordination);
        if(other)column('末段 · '+name,()=>other.reference.coordination);
      }
    }
    const inlineResult=o.inline?$('ta-inline-result'):null;
    CPPlots.showSeries((other?'首段 · ':'')+title,x,y,r.points,{reveal:!inlineResult});
    if(other)sheet.data.columns[1]=first+y;
    const note=isRdf?'峰谷用 5 箱三角窗口辅助定位，短轨迹的局部起伏会影响峰谷位置。'+
      (r.reference?'固定半径按原始距离严格小于该值计数。':other?'首尾累计值按相同分箱上界比较。':'候选首谷的邻居数按该箱上界统计。'):'';
    const escapeHtml=v=>typeof esc==='function'?esc(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    if(inlineResult&&typeof inlineResult.querySelector==='function'){
      const btns=[['查看数据表',()=>go('tables'),true]];
      if(compare)btns.push(['首尾对比',()=>compare()]);
      if(compareCoordination)btns.push(['累计'+cn,()=>compareCoordination()]);
      if(r.closest)btns.push(['最近原子对',async()=>{await StudioTimeline.locate(r.closest.frame);const v=window.modelViewer();reveal(v,r.closest.indices);v.fitSelection();}]);
      if(r.peaks?.peak&&pick)btns.push(['定位首峰',()=>pick(r.peaks.peak.x)]);
      if(r.joint)btns.push(['二维热图',()=>openMap()]);
      const chart=r.joint?'':chartPreview(other?[r,other]:[r],x,y,escapeHtml);
      inlineResult.innerHTML='<div class="ta-result"><b>'+escapeHtml(title)+'</b>'+chart+'<p>'+escapeHtml(r.summary)+'</p><div class="ta-meta">'+escapeHtml(note)+'</div><div class="row ta-actions"></div></div>';
      const bar=inlineResult.querySelector('.ta-actions');
      for(const [lbl,fn,pri] of btns){
        const b=document.createElement('button');b.className='btn'+(pri?' primary':'');b.textContent=lbl;b.onclick=wrap(fn);bar.append(b);
      }
      inlineResult.hidden=false;
      inlineResult.scrollIntoView?.({block:'nearest'});
    }
    const detail=()=>{
      const actions=[['关闭']];
      if(compare)actions.push(['首尾对比',()=>{$('dialog').close();compare();return false;},true]);
      if(compareCoordination)actions.push(['累计'+cn,()=>{$('dialog').close();compareCoordination();return false;}]);
      if(r.closest)actions.push(['最近原子对',async()=>{
        await StudioTimeline.locate(r.closest.frame);const v=window.modelViewer();reveal(v,r.closest.indices);v.fitSelection();
      }]);
      if(r.peaks?.peak&&pick)actions.push(['定位首峰',()=>pick(r.peaks.peak.x),true]);
      modal('分析结果','<div id="ta-result"><b>'+esc(title)+'</b><p>'+esc(r.summary)+'</p><div class="ta-meta">'+esc(note)+'</div></div>',actions);
    };
    const openMap=()=>heatmap(r,async frame=>{
      if(context().key!==c.key)throw Error('轨迹已切换，请重新分析。');
      await StudioTimeline.locate(frame);reveal(window.modelViewer(),o.indices);
    });
    sheet.science={pick:o.mode==='joint'?null:pick,summary:r.summary,mode:o.mode,detail:r.joint?openMap:detail};
    if(extra.length){
      const {data}=sheet;
      data.columns.push(...extra.map(col=>col.name));data.numericColumns=data.columns.map((_,i)=>i);
      data.rows.forEach((row,i)=>row.push(...extra.map(col=>col.fn(r.points[i],i))));
      sheet.file.text=[data.columns.map(s=>'"'+s.replaceAll('"','""')+'"').join(','),...data.rows.map(row=>row.join(','))].join('\n');
    }
    sheet.data.warnings=[r.summary];paintTable();
    if(compare&&!inlineResult)compare();
    if(r.joint)openMap();
    if(binned.includes(o.mode)&&!r.events&&o.mode!=='joint')toast('范围内没有命中的样本，请核对分组与截断半径。');
  }
  const resultButton=document.createElement('button');
  resultButton.id='science-detail';resultButton.className='btn hide';resultButton.onclick=wrap(()=>sheet?.science?.detail());
  $('table-tools').append(resultButton);
  new MutationObserver(()=>{
    show(resultButton,!!sheet?.science?.detail);
    resultButton.textContent=sheet?.science?.mode==='joint'?'二维热图':'分析结果';
    resultButton.title=sheet?.science?.summary||'';
  }).observe($('table-title'),{childList:true});
  async function run(opts={}){
    const c=context(),mode=opts.mode||'rdf',r=range(c,opts),read=reader(c),breathe=pulse(opts);
    if($('toast').textContent.startsWith('范围内没有命中'))show($('toast'),false);
    const count=opts.compareFrames??0;
    if(!Object.hasOwn(trajectoryKinds,mode))throw Error('分析类型无效。');
    if(!Number.isInteger(count)||count<0||count*2>r.frames)throw Error('已选 '+r.frames+' 帧，首尾各 '+count+' 帧需要至少 '+2*count+' 帧。');
    if(count&&!radial.includes(mode))throw Error('首尾比较适用于三维与平面 RDF。');
    const byId=simple.includes(mode)||!!opts.indices;
    const indices=opts.indices||c.indices.slice(0,mode==='distance'?2:3);
    if(byId){
      const required=['angle','joint'].includes(mode)?3:2;
      if(indices.length!==required||new Set(indices).size!==required)throw Error('请选择 '+required+' 个不同的原子。');
      await resolveGroup(indices,c);
    }
    const a=opts.a??(pairModes.includes(mode)?c.unique[0]:'全部'),b=opts.b??c.unique[1]??c.unique[0];
    const groupA=byId?[indices[0]]:await resolveGroup(a,c,breathe);
    const groupB=byId?[indices[1]]:pairModes.includes(mode)?await resolveGroup(b,c,breathe):[];
    const tag=byId?indices.map(i=>c.symbols[i]+(i+1)).join('–'):String(a)+(pairModes.includes(mode)?'–'+b:'');
    const defaultR={hbond:3,coordination:2.5,bondLength:2,bondAngle:2};
    const o={...opts,mode,groupA,groupB,indices,tag,periodic:c.axes,symbols:c.symbols,origin:c.scene.origin,radii:c.radii,
      cutoff:opts.cutoff??defaultR[mode]??c.radius,bins:opts.bins??(mode==='joint'?32:100),axes:opts.axes||'XYZ',plane:opts.plane||(c.axes.length===2?c.axes:'XY'),frames:r.frames};
    if(!(o.cutoff>0&&Number.isFinite(o.cutoff)))throw Error('截断半径应为正数。');
    if(binned.includes(mode)&&(!Number.isInteger(o.bins)||o.bins<2||o.bins>(mode==='joint'?200:2000)))throw Error('请检查分箱数。');
    if(o.layer&&(!(o.layer.max>o.layer.min)||![0,1,2].includes(o.layer.axis)))throw Error('请检查分层方向和上下限。');
    if(o.dt!=null&&!(Number.isFinite(o.dt)&&o.dt>0))throw Error('相邻帧的时间间隔应为正数。');
    if(fromCoordinates.includes(mode)&&r.frames<2)throw Error('此项分析至少需要两帧坐标。');
    if(mode==='density'&&!c.lattice)throw Error('数密度需要真实晶胞，请先设置晶胞。');
    pause();pausePreview();
    const make=()=>[...radial,'distribution','distance','angle','coordination','bondLength'].includes(mode)?TrajectoryAnalysis.series(o):ScienceMath.advanced(o);
    const works=count?[make(),make()]:[make()];
    let done=0,timed;
    for(let k=0;k<r.frames;k++){
      if(count&&k>=count&&k<r.frames-count)continue;
      const idx=r.first-1+k*r.stride,d=await read(idx);
      const time=o.dt!=null?idx*o.dt:d.time;
      if(timed===undefined)timed=Number.isFinite(time);
      if(fromCoordinates.includes(mode)&&timed!==Number.isFinite(time))throw Error('轨迹时间戳不完整，请填写帧间隔。');
      const w=works[count&&k>=count?1:0];
      await w.add(d.coords,d.x,d.vectors,breathe,d.frame,time);
      opts.progress?.(++done,count?2*count:r.frames);await breathe();
    }
    const result=await works[0].result(breathe);result.timed=timed;
    const other=count?await works[1].result(breathe):null;
    const frameRange=(start,size)=>({first:r.first+start*r.stride,last:r.first+(start+size-1)*r.stride,stride:r.stride});
    result.range=frameRange(0,count||r.frames);
    if(other){other.range=frameRange(r.frames-count,count);result.comparison=other;}
    if(!result.points.length)throw Error('所选范围没有有效样本。');
    if(opts.active&&!opts.active())throw Error('分析已取消。');
    if(context().key!==c.key)throw Error('读取期间轨迹已切换，请重新分析。');
    if(c.demo&&!source?.file&&(!trajectory||trajectory.example))await loadSample(previewFrame);
    publish(c,o,result,other);return result;
  }

  let mountedSignature='';
  function mountInline(host,initial,restore){
    if(!host)return;
    let c;
    try{c=context();}catch{
      mountedSignature='';host.sheetRef=null;
      host.innerHTML='<div class="card ta-empty"><strong>未载入位置轨迹</strong><p class="meta">请先打开轨迹或带位置数据的计算目录，再运行 RDF、配位、距离、键角或 MSD 统计。</p><button type="button" class="btn primary" id="ta-open-traj">打开结构与轨迹</button></div>';
      host.querySelector('#ta-open-traj').onclick=wrap(()=>importFiles('data'));
      return;
    }
    const {n,symbols,indices:ids,unique}=c;
    const scope=window.StudioTimeline?.state?.(c.demo?sampleMeta:c.ref)||{};
    const signature=JSON.stringify([inferenceKey(c),n,ids,scope.first,scope.last,groups(c).map(g=>g.name)]);
    if(!initial&&!restore&&signature===mountedSignature&&host.querySelector('#ta-form')){
      // Preserve the completed graph and the user's settings while returning from the table.
      if(host.sheetRef!==sheet){
        const prior=host.querySelector('#ta-inline-result');
        if(prior){prior.hidden=true;prior.replaceChildren();}
        host.sheetRef=null;
      }
      return;
    }
    mountedSignature=signature;host.sheetRef=null;
    const mode=initial||(ids.length===3?'angle':c.geo.dim>=2?'rdf':ids.length===2?'distance':'distribution');
    const input=(label,id,v,min,max,step=1,optional=false)=>`<label class="field"><span>${label}</span><input type="number" ${optional?'':'required'} id="ta-${id}" value="${v}" min="${min}" max="${max}" step="${step}"></label>`;
    const select=(label,id,items,value)=>`<label class="field"><span>${label}</span><select id="ta-${id}">${options(items,value)}</select></label>`;
    const choices=items=>Object.entries(items).map(([value,label])=>({value,label}));
    const target=[...new Set([...unique,...groups(c).map(g=>g.name),...(unique.includes('O')&&unique.some(s=>['H','D','T'].includes(s))?reserved:['基底','溶液']),'全部',...(ids.length?['已选']:[])])];
    const atom=i=>Math.min(symbols.length,(ids[i]??i)+1);
    const fmt=c.axes||'无周期';
    const planes=['XY','XZ','YZ'].filter(p=>[...p].every(s=>c.axes.includes(s)));
    const labels=['原子 A','原子 B','原子 C'];
    const defaults={coordination:2.5,bondAngle:2,bondLength:2,hbond:3};
    const pair=pairModes.includes(mode);
    const preferred=mode==='hbond'&&unique.includes('O')?'O':null;
    const min=(c.scene.origin||[0,0,0])[2],max=min+(c.scene.lengths?.[2]||30);
    host.innerHTML=`<div class="card ta-inline-card"><div id="ta-form">
      <div class="ta-meta"><span>${esc(c.ref.name||'当前轨迹')}　·　${n} 帧　·　${symbols.length} 原子　·　${fmt}</span><div class="row"><button type="button" class="link" id="ta-groups">原子分组</button><button type="button" class="btn primary" id="ta-run">生成曲线</button></div></div>
      <div class="ta-fields">${select('分析类型','mode',choices(trajectoryKinds),mode)}
        ${select('统计对象','pair',choices({elements:'元素 / 原子组',indices:'指定原子编号'}),ids.length===2?'indices':'elements')}</div>
      <div class="ta-fields" id="ta-atoms">${labels.map((s,i)=>input(s,'atom'+i,atom(i),1,symbols.length)).join('')}</div>
      <div class="ta-fields" id="ta-elements">${select('中心原子','a',target,preferred||(pair?symbols[ids[0]]||unique[0]:ids.length?'已选':'全部'))}${select('邻居原子','b',target,preferred||symbols[ids[1]]||unique[1]||unique[0])}</div>
      <div class="ta-fields" id="ta-binning">${input('截断半径 / Å','cutoff',defaults[mode]||c.radius,.000001,100000,'any')}${input('分箱数','bins',mode==='joint'?32:100,2,2000)}
      ${select('投影平面','plane',planes.length?planes:['XY'],planes[0]||'XY')}
      ${select('归一化','norm',choices({auto:'按周期自动',density:'球壳数密度',local:'局部密度归一'}),'auto')}
      ${select('晶面法向','axis',choices({0:'A · 垂直于 BC',1:'B · 垂直于 AC',2:'C · 垂直于 AB'}),'2')}</div>
      <div class="ta-fields" id="ta-extra">${input('供体–氢上限 / Å','dh',1.2,.01,10,'any')}${input('D–H···A 下限 / °','min-angle',150,0,180,'any')}
      ${input('成键半径系数','scale',1.15,.1,3,'any')}<label class="field"><span>分子式筛选</span><input id="ta-formula" placeholder="全部组分，如 H2O"></label>
      ${select('坐标方向','axes',['XYZ','XY','XZ','YZ','X','Y','Z'],'XYZ')}${input('原始帧间隔 / fs','dt','',1e-10,1e10,'any',true)}</div>
      <div class="ta-fields">${input('起始帧','first',scope.first||1,1,n)}${input('结束帧','last',scope.last||n,1,n)}${input('帧间隔','stride',1,1,n)}</div>
      <div id="ta-radial"><div class="ta-checks"><label><input type="checkbox" id="ta-layer">按空间分层</label><label><input type="checkbox" id="ta-compare">首尾对比</label></div>
        <div class="ta-fields" id="ta-layers">${select('应用于','apply',choices({both:'两组',a:'中心组',b:'邻居组'}),'both')}${select('方向','layer-axis',['X','Y','Z'],'Z')}${input('下限 / Å','min',min,-1e9,1e9,'any')}${input('上限 / Å','max',max,-1e9,1e9,'any')}</div>
        <div class="ta-fields" id="ta-windows">${input('首段与末段各取多少帧','count','',1,n)}${input('统一配位半径 / Å','coord-radius','',.000001,100000,'any',true)}</div></div>
      <div id="ta-note" class="note"></div><div id="ta-progress" role="status"></div><div id="ta-error" class="flash error" hidden></div>
      <div id="ta-inline-result" hidden></div></div></div>`;
    const form=$('ta-form'),get=id=>$('ta-'+id),number=id=>get(id).valueAsNumber;
    const field=(id,on)=>show(get(id).parentElement,on);
    get('dt').placeholder='读取时间戳';
    get('coord-radius').placeholder='可选，留空查看累计值';
    if(restore)for(const el of form.querySelectorAll('input,select')){
      if(!Object.hasOwn(restore,el.id))continue;
      if(el.type==='checkbox')el.checked=restore[el.id];else if(el.tagName!=='SELECT'||[...el.options].some(o=>o.value===restore[el.id]))el.value=restore[el.id];
    }
    let autoCount=restore?.autoCount??!restore?.['ta-count'];
    function updateWindows(){
      const length=number('last')-number('first'),stride=number('stride');
      if(!Number.isFinite(length)||length<0||!(stride>0))return;
      const half=Math.floor((Math.floor(length/stride)+1)/2);
      get('count').max=String(Math.max(1,half));
      if(autoCount)get('count').value=String(Math.max(1,half));
      get('coord-radius').max=String(number('cutoff')>0?number('cutoff'):100000);
    }
    for(const id of ['first','last','stride','cutoff'])get(id).oninput=updateWindows;
    get('count').oninput=()=>{autoCount=false;};
    function configure(){
      const key=get('mode').value,pair=pairModes.includes(key),rdf=radial.includes(key),time=fromCoordinates.includes(key);
      const byId=simple.includes(key)||(pair&&get('pair').value==='indices'&&key!=='bondAngle');
      field('pair',pair&&key!=='bondAngle');show(get('atoms'),byId);show(get('elements'),!byId);
      field('atom2',['angle','joint'].includes(key));field('b',pair);
      get('a').parentElement.firstChild.textContent=key==='hbond'?'供体原子':pair?'中心原子':'统计原子';
      get('b').parentElement.firstChild.textContent=key==='hbond'?'受体原子':'邻居原子';
      show(get('binning'),pair||binned.includes(key));field('cutoff',pair);field('bins',binned.includes(key));get('bins').max=key==='joint'?200:2000;
      field('plane',key==='planar');field('norm',key==='rdf');field('axis',key==='density');
      show(get('extra'),time||key==='hbond'||key==='molecules');
      for(const id of ['dh','min-angle'])field(id,key==='hbond');
      for(const id of ['scale','formula'])field(id,key==='molecules');
      field('axes',time);field('dt',time&&key!=='rmsf');show(get('radial'),rdf);
      show(get('layers'),get('layer').checked);show(get('windows'),get('compare').checked);
      get('coord-radius').parentElement.firstChild.textContent=key==='planar'?'统一投影半径 / Å':'统一配位半径 / Å';
      updateWindows();
      const local=get('norm').value==='local',density=get('norm').value==='density'||c.geo.dim!==3||get('layer').checked;
      const note={rdf:'三维最小镜像距离 · '+(local?'按截断球内平均邻居密度归一化。':density?'按球壳体积统计邻居数密度 ρ(r)，单位 Å⁻³。':'按每帧晶胞体积与球壳体积归一化。'),
        planar:'忽略法向距离。不同高度的原子投影后也可能重叠。',distance:'三维最小镜像距离。',angle:'以 B 为顶点，计算 A–B–C 夹角。',joint:'统计同一帧 A–B 与 B–C 距离的联合分布。',
        distribution:'按全部原子对与箱宽归一化，截断范围外的样本保留在分母中。',coordination:'每个中心原子的平均邻居数，排除自身。',
        bondLength:'按距离阈值判定成键。只统计截断范围内的样本。',bondAngle:'以中心组原子为顶点，对截断范围内的邻居两两取角。',
        density:'按晶胞等分，取各层单位体积内的平均原子数。',hbond:'按距离和夹角识别氢键，每个氢分配给最近的合格供体。',
        molecules:'按共价半径和判定连通性，孤立原子单独计数。分子式用 Hill 顺序。',msd:'相邻采样帧按最小镜像展开，以首帧为参考。',
        diffusion:'在选定时段对首帧参考的 MSD 做线性拟合。请选扩散线性区，核对时间与采样间隔。',
        rmsd:'以首帧为参考，按最小镜像逐帧展开，保留整体平移和旋转。',rmsf:'以展开后的平均位置为参考，未扣除整体平移和旋转。',
        vacf:'用等间隔坐标差分估算速度，多时间原点平均。',vdos:'用等间隔坐标差分估算速度，显示未加质量权重的相对频谱。'};
      get('note').textContent=note[key]+(rdf&&get('layer').checked?' 分层按每帧原始坐标，含下限、不含上限。':'')+(c.scene.estimated?' 估算参考框未参与周期计算。':'');
    }
    get('mode').onchange=()=>{
      const key=get('mode').value;get('cutoff').value=defaults[key]||c.radius;
      if(key==='joint')get('bins').value=32;
      if(key==='hbond'&&unique.includes('O'))get('a').value=get('b').value='O';
      if(!pairModes.includes(key))get('a').value=ids.length?'已选':'全部';
      configure();
    };
    for(const id of ['pair','norm','layer','compare'])get(id).onchange=configure;
    get('groups').onclick=wrap(()=>{
      const saved=Object.fromEntries([...form.querySelectorAll('input,select')].map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]));
      saved.autoCount=autoCount;
      editGroups(()=>open(get('mode')?.value||saved['ta-mode'],saved));
    });
    configure();
    async function calculate(){
      get('error').hidden=true;
      for(const el of form.querySelectorAll('input'))if(el.offsetWidth&&!el.reportValidity())return false;
      const mode=get('mode').value,rdf=radial.includes(mode),active=()=>page==='science'&&form.isConnected&&!host.classList.contains('hide');
      const byId=!get('atoms').classList.contains('hide');
      const opts={mode,a:get('a').value,b:get('b').value,cutoff:number('cutoff'),bins:number('bins'),plane:get('plane').value,
        first:number('first'),last:number('last'),stride:number('stride'),axis:+get('axis').value,axes:get('axes').value,
        normalization:get('norm').value,dt:get('dt').value&&mode!=='rmsf'?number('dt'):undefined,
        scale:number('scale'),formula:get('formula').value.trim(),dh:number('dh'),minAngle:number('min-angle'),
        compareFrames:rdf&&get('compare').checked?number('count'):0,active,inline:true,
        progress:(i,n)=>{get('progress').textContent='正在分析　'+i+' / '+n;}};
      if(opts.compareFrames&&get('coord-radius').value)opts.coordRadius=number('coord-radius');
      if(rdf&&get('layer').checked)opts.layer={min:number('min'),max:number('max'),apply:get('apply').value,axis:'XYZ'.indexOf(get('layer-axis').value)};
      if(byId)opts.indices=[0,1,2].slice(0,['angle','joint'].includes(mode)?3:2).map(i=>number('atom'+i)-1);
      const controls=[...form.querySelectorAll('input,select,button')];
      controls.forEach(el=>el.disabled=true);
      try{
        get('progress').textContent='正在读取轨迹…';await sleep();
        if(active()){await run(opts);host.sheetRef=sheet;}
      }catch(e){if(!active())return false;get('error').textContent=displayError(e);get('error').hidden=false;}
      finally{if(form.isConnected)get('progress').textContent='';controls.forEach(el=>el.disabled=false);}
    }
    get('run').onclick=calculate;
  }
  async function open(initial,restore){
    pause();pausePreview();
    if(page==='project'&&!liveScene&&!project.files.length&&!trajectory&&sampleMeta)await loadSample(previewFrame);
    go('science');
    window.StudioScience21?.setCategory?.('traj',initial,restore);
  }
  return {open,mountInline,editGroups,groups,createGroup,availableGroups,resolveGroup,selectGroup,run,closest};
})();

