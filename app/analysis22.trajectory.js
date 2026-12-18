// A single pass over either an in-memory XYZ or the selected frames of an indexed trajectory.
'use strict';
if(typeof importScripts==='function'){
  self.window=self;
  importScripts('../domain/analysis.js','../domain/science20.js','../domain/imports.js','../viewer/viewer.js');
}
function cellTable(text){
  const table=new Map();
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim();
    if(!line)continue;
    if(/^[#!]/.test(line)){
      if(/\b(?:bohr|a\.u\.)\b/i.test(line))throw Error('请使用晶格向量单位为 Å 的 CP2K .cell 文件。');
      continue;
    }
    const row=line.split(/\s+/).map(s=>Number(s.replace(/[Dd]/,'e')));
    if(!Number.isSafeInteger(row[0])||row.length<11||!row.slice(0,11).every(Number.isFinite))throw Error('晶胞表需要步号、时间和三个晶格向量（Å）。');
    const [step]=row;
    table.set(step,table.has(step)?null:[row.slice(2,5),row.slice(5,8),row.slice(8,11)]);
  }
  if(!table.size)throw Error('晶胞文件中没有有效数据。');
  return table;
}
function evaluator(o,A){
  const rules=o.rules||[],min=o.minFrames??1;
  if(!Array.isArray(rules)||!rules.length||rules.length>12)throw Error('请设置 1 至 12 条事件条件。');
  if(!Number.isInteger(min)||min<1)throw Error('最短持续帧数应为正整数。');
  const indices=new Set(),events=[];
  const id=n=>{
    if(!Number.isSafeInteger(n)||n<1||n>o.symbols.length)throw Error('原子编号应在 1 至 '+o.symbols.length+' 之间。');
    indices.add(n);return n-1;
  };
  function compile(r){
    const type=r.type,i=id(r.i),j=['region','coordination','neighbors'].includes(type)?null:id(r.j);
    const k=type==='hbond'?id(r.k):null,limit=r.cutoff;
    if(i===j||k!==null&&(k===i||k===j))throw Error('一条事件条件中的原子编号需要互不相同。');
    if(type!=='region'&&!(Number.isFinite(limit)&&limit>0))throw Error('请填写正的距离阈值。');
    if(type==='hbond'&&!['H','D','T'].includes(o.symbols[j]))throw Error('氢键条件的第二个原子应为氢。');
    if(type==='hbond'&&(!Number.isFinite(r.dh??1.2)||(r.dh??1.2)<=0||!Number.isFinite(r.minAngle??150)||(r.minAngle??150)<0||(r.minAngle??150)>180))throw Error('请检查氢键长度和角度阈值。');
    const axis='XYZ'.indexOf(r.axis||'Z');
    if(type==='region'&&(axis<0||![r.min,r.max].every(Number.isFinite)||r.min>=r.max))throw Error('请核对区域方向与坐标上下限。');
    const op=r.op||({region:'outside',bond:'formed',hbond:'formed',coordination:'changed',neighbors:'changed',distance:'lt'}[type]);
    if(!({region:['outside','inside','leave','enter'],bond:['formed','broken','present','absent'],hbond:['formed','broken','present','absent'],
      coordination:['lt','gt','eq','changed'],neighbors:['changed'],distance:['lt','gt']}[type]||[]).includes(op))throw Error('事件条件或比较方式无效。');
    if(type==='coordination'&&op!=='changed'&&(!Number.isInteger(r.value)||r.value<0))throw Error('配位数应为非负整数。');
    const group=r.members;
    if(['coordination','neighbors'].includes(type)&&(!Array.isArray(group)||!group.length))throw Error('请选择邻居原子组。');
    let previous,latched=false;
    return {reset(){previous=undefined;latched=false;},test(p,g){
      const dist=(a,b)=>A.norm(g.delta(p,a,b));
      let value,ok;
      if(type==='distance'){value=dist(i,j);ok=op==='lt'?value<limit:value>limit;}
      if(type==='region'){
        const x=p[3*i+axis];value=x>=r.min&&x<r.max;
        ok=op==='inside'?value:!value;
      }
      if(type==='bond'||type==='hbond'){
        value=type==='bond'?dist(i,j)<limit:dist(i,k)<limit&&dist(i,j)<(r.dh??1.2)&&A.angle(g.delta(p,i,j),g.delta(p,k,j))>=(r.minAngle??150);
        ok=op==='present'?value:!value;
      }
      if(type==='coordination'||type==='neighbors'){
        const neighbors=group.filter(n=>n!==i&&dist(i,n)<limit);
        value=type==='neighbors'?neighbors.map(n=>n+1).join(','):neighbors.length;
        ok=op==='lt'?value<r.value:op==='gt'?value>r.value:value===r.value;
      }
      const change=previous!==undefined&&previous!==value;
      if(op==='changed'){
        if(change)latched=true;
        ok=latched;
      }else if(['formed','broken','enter','leave'].includes(op)){
        const target=op==='formed'||op==='enter';
        if(change)latched=value===target;
        ok=latched&&value===target;
      }
      const restart=op==='changed'&&change;
      const result={ok,previous,value,restart};previous=value;return result;
    }};
  }
  const tests=rules.map(compile);
  let current;
  function close(){if(current&&current.samples>=min)events.push(current);current=null;}
  function gap(){close();for(const t of tests)t.reset();}
  function add(coords,vectors,frame,step){
    const geometry=A.geometry(vectors,o.periodic),values=tests.map(t=>t.test(coords,geometry));
    if(values.some(v=>v.restart))close();
    if(!values.every(v=>v.ok))return close();
    if(!current)current={first:frame,firstStep:step??null,samples:0,indices:[...indices],values:values.map(({previous,value})=>({previous,value}))};
    current.last=frame;current.lastStep=step??null;current.samples++;
  }
  return {gap,add,result(){close();return events;}};
}
function blockStats(result,parts){
  const usable=parts.filter(p=>p.validFrames>0&&(p.normalization!=='local'||p.events>0));
  result.blocks=parts.map(({range,validFrames,events,centerSamples})=>({range,validFrames,events,centerSamples}));
  if(usable.length<2)return;
  result.points.forEach((p,i)=>{
    const ys=usable.map(t=>t.points[i].y),mean=ys.reduce((a,b)=>a+b,0)/ys.length;
    p.blockMean=mean;p.blockSD=Math.sqrt(ys.reduce((a,y)=>a+(y-mean)**2,0)/(ys.length-1));
  });
}
// Non-radial metrics use the same frame order and physical conventions as the
// foreground fallback. Cancellation terminates this worker even inside a long pair loop.
async function trajectorySeries(o,read,progress,A,S){
  const {first,last,stride}=o.range,n=Math.floor((last-first)/stride)+1;
  const w=['distribution','distance','angle','coordination','bondLength'].includes(o.mode)?A.series(o):S.advanced(o);
  const timeSeries=['msd','diffusion','vacf','vdos','rmsd','rmsf'].includes(o.mode);
  let timed,lastProgress=0;
  for(let k=0;k<n;k++){
    const i=first-1+k*stride,d=await read(i);
    if(!d.coords)throw Error('读取第 '+(i+1)+' 帧失败，请重新打开轨迹。');
    const time=o.dt!=null?i*o.dt:d.time;
    if(timed===undefined)timed=Number.isFinite(time);
    if(timeSeries&&timed!==Number.isFinite(time))throw Error('轨迹时间戳不完整，请填写帧间隔。');
    const cell=o.manualCell?o.lattice:d.vectors||o.frameVectors?.[i]||o.lattice;
    await w.add(d.coords,o.stepAxis?o.steps[i]:i+1,cell,null,i+1,time);
    if(k+1===n||Date.now()-lastProgress>=75){progress(k+1,n);lastProgress=Date.now();}
  }
  const result=await w.result();
  if(!result.points.length)throw Error('所选范围没有有效样本。');
  return {...result,timed,range:{first,last:first+(n-1)*stride,stride}};
}
async function calculate(o,read,progress,A,S){
  if(!['rdf','planar','events'].includes(o.mode))return trajectorySeries(o,read,progress,A,S);
  const {first,last,stride}=o.range,count=o.compareFrames||0,n=Math.floor((last-first)/stride)+1,len=count||n;
  const events=o.mode==='events'?evaluator(o,A):null,blocks=o.blocks??1;
  if(!Number.isInteger(blocks)||blocks<1||blocks>32||blocks>len)throw Error('统计块数需在 1 至 32 之间，且不超过每段的采样帧数。');
  const cells=o.cellText!=null?cellTable(o.cellText):null,seen=new Set(),duplicates=new Set();
  if(cells)for(const step of o.steps||[]){if(seen.has(step))duplicates.add(step);seen.add(step);}
  const frameRange=(start,end)=>({first:first+start*stride,last:first+end*stride,stride});
  const result=[],skipped=[],cellUse=new Set(),allFrames=count?2*count:n;
  let completed=0,lastProgress=0,prevStep;
  for(const start of count?[0,n-count]:[0]){
    const work=!events&&A.series(o),parts=[],r=frameRange(start,start+len-1);
    let valid=0;
    for(let t=0;t<len;t++){
      const k=start+t,index=first-1+k*stride,step=o.steps?.[index],frame=index+1;
      const d=await read(index),which=Math.floor(t*blocks/len);
      let vectors=d.vectors,reason;
      if(cells){
        if(!Number.isInteger(step)||!cells.has(step))reason='缺少步号或晶胞';
        else if(duplicates.has(step)||!cells.get(step))reason='轨迹或晶胞步号重复';
        else{vectors=cells.get(step);cellUse.add('按步号匹配 .cell');}
      }else if(o.manualCell){vectors=o.lattice;cellUse.add('手动晶胞');}
      else if(vectors)cellUse.add('逐帧晶胞');
      else if(o.frameVectors||o.requiresCells&&o.periodic)reason='缺少逐帧晶胞';
      else{vectors=o.lattice;cellUse.add(o.periodic?'固定晶胞':'无周期');}
      if(reason){
        const previous=skipped.at(-1);
        if(previous?.reason===reason&&previous.last+stride===frame)previous.last=frame;
        else skipped.push({first:frame,last:frame,reason});
        events?.gap();
      }else{
        if(events){
          if(Number.isFinite(prevStep)&&Number.isFinite(step)&&step<=prevStep)events.gap();
          events.add(d.coords,vectors,frame,step);prevStep=step;
        }else{
          await work.add(d.coords,step??frame,vectors,null,frame);
          if(blocks>1){
            const part=parts[which]??={work:A.series(o),range:frameRange(k,k)};
            part.range.last=frame;
            await part.work.add(d.coords,step??frame,vectors,null,frame);
          }
        }
        valid++;
      }
      completed++;
      if(completed===allFrames||Date.now()-lastProgress>=75){progress(completed,allFrames);lastProgress=Date.now();}
    }
    if(!valid)throw Error('第 '+r.first+'–'+r.last+' 帧无可用数据。'+(skipped.at(-1)?.reason||'请核对晶胞。'));
    const report=events?{events:events.result(),frames:valid}:work.result();
    report.range=r;
    if(!events&&blocks>1){
      const stats=parts.filter(Boolean).map(p=>{
        try{return {...p.work.result(),range:p.range};}
        catch(e){if(!/没有中心原子/.test(e.message))throw e;return {range:p.range,validFrames:0,events:0,centerSamples:0};}
      });
      blockStats(report,stats);
    }
    result.push(report);
  }
  for(const report of result)report.provenance={sourceFile:o.sourceFile,segment:o.segment,cellSource:o.cellSource||[...cellUse].join(' / '),
    cellIssues:skipped,periodic:o.periodic,range:report.range,units:{distance:'Å',angle:'°'},stepRange:[o.steps?.[report.range.first-1]??null,o.steps?.[report.range.last-1]??null],
    ...(events?{rules:o.rules.map(({members,...r})=>r),minFrames:o.minFrames??1}:
      {groupA:o.groupA.map(i=>i+1),groupB:o.groupB.map(i=>i+1),normalization:report.normalization,cutoff:o.cutoff,binWidth:report.binWidth,
       layer:o.layer,bins:o.bins,validFrames:report.validFrames,pairSamples:report.totalPairs,centerSamples:report.centerSamples,hits:report.events,plane:o.plane})};
  if(result.length===2)result[0].comparison=result[1];
  return result[0];
}
if(typeof module==='object'&&module.exports)module.exports={calculate,cellTable,evaluator,blockStats};
else{
  let waiting;
  self.onmessage=async({data})=>{
    if(data.frame!=null){waiting(data.raw);return;}
    try{
      const o=data.init,xyz=o.indexed?null:MoleculeViewer.parseXYZ(o.raw);
      const stamp=comment=>Number(comment?.match(/\btime\s*[:=]\s*([-+\d.eEdD]+)/i)?.[1]?.replace(/[Dd]/,'E'));
      const read=async i=>{
        if(xyz)return {coords:xyz.frames[i],vectors:o.frameVectors?.[i],time:stamp(xyz.meta.comments[i])};
        const raw=await new Promise(resolve=>{waiting=resolve;self.postMessage({frame:i});});
        const file=CPData.read(raw,{name:o.name,typeMap:o.typeMap}),parsed=MoleculeViewer.parseXYZ(file.xyz);
        if(parsed.symbols.length!==o.symbols.length||parsed.symbols.some((s,j)=>s!==o.symbols[j]))throw Error('第 '+(i+1)+' 帧的元素顺序或原子数有变化，请分段分析。');
        return {coords:parsed.frames[0],vectors:file.vectors,time:stamp(parsed.meta.comments[0])};
      };
      const result=await calculate(o,read,(done,total)=>self.postMessage({done,total}),TrajectoryAnalysis,ScienceMath);
      self.postMessage({result});
    }catch(e){self.postMessage({error:e.message});}
  };
}
