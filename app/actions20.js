'use strict';
// Remember colors hidden by a previous focus so switching the highlighted
// group can reveal the original element or user colors without a global reset.
const studioFocusStyles=new WeakMap();
function focusAtoms(v,scene,bright,rest){
  const previous=studioFocusStyles.get(v);
  const saved=new Map();
  const original=i=>previous?.revision===scene.revision&&previous.colors.has(i)&&
    scene.colors[i]==='#959ba3'&&scene.opacities[i]===.28?previous.colors.get(i):scene.colors[i]??null;
  const restore=new Map();
  for(const i of bright){
    const color=original(i);
    if(color===(scene.colors[i]??null))continue;
    if(!restore.has(color))restore.set(color,[]);
    restore.get(color).push(i);
  }
  for(const i of rest)saved.set(i,original(i));
  v.showAll();v.clearSelection();
  if(rest.length)v.styleAtoms(rest,{color:'#959ba3',opacity:.28});
  v.styleAtoms([...bright],{opacity:1});
  for(const [color,ids] of restore)v.styleAtoms(ids,{color});
  studioFocusStyles.set(v,{revision:scene.revision,colors:saved});
}
async function executeStudioCommand(req){
  if(!req)throw Error('请输入完整的 @ 指令。');
  const {op}=req;
  const openers={
    overviewCards:['概览指标',()=>StudioWorkbench.metricEditor()],timeline:['时间轴',()=>StudioTimeline.open()],movie:['轨迹导出',()=>StudioTimeline.movie()],
    diagnostics:['诊断',()=>StudioTimeline.diagnostics()],groups:['原子分组',()=>StudioScience.editGroups()],
    graphs:['科研绘图',()=>StudioGraphs.open()],compare:['对比',()=>StudioGraphs.compare()],
    render:['渲染',()=>StudioRender.open()],layout:['布局',()=>StudioWorkbench.layout()],cards:['玻璃卡',()=>StudioWorkbench.cards()],
    analysis:['轨迹分析',()=>openTrajectoryAnalysis(req.mode)]
  };
  if(['available','availableGroups','availableMetrics'].includes(op)){
    let frames=0;
    try{frames=StudioTimeline.context().ref.frames;}catch{/* A log or a table can be open on its own. */}
    const result={frames},lines=['当前轨迹 '+frames+' 帧'];
    if(op!=='availableMetrics'){
      result.groups=await StudioScience.availableGroups({infer:true});
      lines.push('可选元素与分组　'+(result.groups.map(commandGrammar.quoteName).join('、')||'未载入结构'));
    }
    if(op!=='availableGroups'){
      result.metrics=StudioTimeline.availableMetrics();
      result.curves=StudioGraphs.availableCurves();
      lines.push('可定位帧的指标　'+(result.metrics.map(m=>m.label).join('、')||'无匹配核步'));
      lines.push('可绘曲线　'+(result.curves.map(m=>m.label).join('、')||'未载入曲线'));
    }
    return {...result,message:lines.join('\n')};
  }
  if(op==='plot')return StudioGraphs.plot(req.metrics);
  if(op==='comparePanel'){
    await StudioScience.open('rdf',{'ta-compare':true});
    return {message:'已打开首尾对比，请选择中心组和邻居组。'};
  }
  if(op==='createGroup'){
    const ids=StudioScience.createGroup(req.group,req.ids);
    return {message:'已建立「'+req.group+'」分组，共 '+ids.length+' 个原子。',group:req.group,count:ids.length};
  }
  if(['paper','render','trails','clearTrails','movie'].includes(op)){
    StudioTimeline.context();
    if(!['project','structure','overview'].includes(page))go('structure');
    await new Promise(r=>requestAnimationFrame(r));
  }
  if(Object.hasOwn(openers,op)){
    const [title,open]=openers[op];await open();
    return {message:'已打开「'+title+'」。'};
  }
  if(op==='run'){
    const {ref}=StudioTimeline.context();
    const first=req.first??1,last=req.last??ref.frames,stride=req.stride??1;
    if(first>last||last>ref.frames)throw Error('帧范围应在 1 至 '+ref.frames+' 之间。');
    const samples=Math.floor((last-first)/stride)+1;
    const count=req.split?Math.floor(samples/2):req.compareFrames;
    if(req.split&&!count)throw Error('首尾对比至少需要 2 帧。');
    if(count&&2*count>samples)throw Error('当前只有 '+samples+' 帧。首尾各 '+count+' 帧需至少 '+2*count+' 帧，请缩小区间。');
    const result=await StudioScience.run({...req,compareFrames:count});
    const message='已绘制 '+req.a+'–'+req.b+(req.mode==='planar'?' 平面 RDF':' 三维径向分布')+(count?'，前后各 '+count+' 帧。':'。');
    const out={message:message+(result.summary||''),frames:result.frames,bins:result.points.length,normalization:result.normalization};
    if(result.comparison){
      out.peaks=[result,result.comparison].map(r=>({peak:r.peaks?.peak?.x??null,closest:r.closest?.distance??null}));
      if(result.reference)out.coordination={radius:result.reference.radius,first:result.reference.coordination,last:result.comparison.reference.coordination};
    }else{
      out.peaks=result.peaks;
      if(result.reference)out.coordination=result.reference;
    }
    return out;
  }
  if(op==='closest'){
    const result=await StudioScience.closest(req.a,req.b);
    await StudioTimeline.locate(result.frame);window.modelViewer().selectAtoms(result.indices);
    return {message:'第 '+result.frame+' 帧最近距离为 '+result.distance.toFixed(4)+' Å。',frame:result.frame,distance:result.distance,atoms:result.indices.map(i=>i+1)};
  }
  if(op==='extreme')return StudioTimeline.extreme(req.metric,req.maximum);
  if(op==='hottest'||op==='coldest')return StudioTimeline.temperature(op==='hottest');
  if(op==='step'){const frame=await StudioTimeline.step(req.step);return {message:'已定位到第 '+frame+' 帧 · MD '+req.step+'。',frame};}
  if(op==='range')return {...StudioTimeline.setRange(req.first,req.last),message:'已设置区间 '+req.first+'–'+req.last+' 帧。'};
  if(op==='trails')return StudioTimeline.trails();
  if(op==='clearTrails'){window.modelViewer().setTrails([],[]);return {message:'已清除历史轨迹。'};}
  if(op==='selectGroup'){await StudioScience.selectGroup(req.group);return studioSelection();}
  if(op==='style'||op==='focus'){
    const ctx=StudioTimeline.context(),v=ctx.v,initial=v.getScene();
    if(!initial)throw Error('请先载入结构或轨迹。');
    // Resolve all targets first. A missing group must not leave a partially styled model.
    const focus=req.groups||req.focus,bright=new Set();
    for(const group of focus||[])for(const i of await StudioScience.resolveGroup(group))bright.add(i);
    const rest=initial.symbols.flatMap((_,i)=>bright.has(i)?[]:[i]);
    const target=op==='focus'?rest:await StudioScience.resolveGroup(req.group);
    if(op==='style'&&focus&&target.some(i=>bright.has(i)))throw Error('样式组与突出组有重叠。请先核对 @原子分组。');
    if(ctx.ref!==StudioTimeline.context().ref||initial.revision!==v.getScene()?.revision)throw Error('当前结构已切换，请重试。');
    if(!['project','structure','overview'].includes(page))go('structure');
    if(v!==window.modelViewer())throw Error('当前结构已切换，请重试。');
    if(focus)focusAtoms(v,initial,bright,rest);
    if(op==='style')StudioRender.apply({indices:target,color:req.color,opacity:req.opacity});
    const info=[];
    if(op==='style')info.push('已设置「'+req.group+'」'+target.length+' 个原子'+
      (req.color===undefined?'':' · '+(req.color||'默认色'))+(req.opacity===undefined?'':' · 不透明度 '+Number((100*req.opacity).toFixed(3))+'%'));
    if(focus)info.push('突出「'+focus.join('、')+'」共 '+bright.size+' 个原子，其他 '+rest.length+' 个已淡化');
    return {message:info.join('。')+'。',count:op==='style'?target.length:bright.size,highlighted:bright.size};
  }
  if(op==='paper'){
    const background=req.background||'white',width=req.width||3840;
    await StudioRender.paper({background,width});
    return {message:'已生成'+({white:'白底',transparent:'透明背景',current:'当前背景'})[background]+width+' px 宽的结构图预览。点击保存 PNG 选择文件位置。',background,width};
  }
  if(op==='palette'){StudioWorkbench.palette(req.palette);return {message:'已应用「'+req.palette+'」玻璃配色。'};}
  if(op==='showCards'||op==='hideCards'){
    StudioWorkbench.showCards(op==='showCards');return {message:op==='showCards'?'已启用工程帧间曲线。':'已隐藏工程帧间曲线。'};
  }
  throw Error('没有对应的工作台操作。');
}
