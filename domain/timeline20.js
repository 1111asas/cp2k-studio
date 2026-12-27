'use strict';
(function(root){
  function range(count,first,last){
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<1||last>count||first>last)throw Error('帧范围应在 1 至 '+count+' 之间，起点不超过终点。');
    return {first,last};
  }
  function next(frame,{first,last,reverse,loop},start=false){
    const origin=reverse?last:first,end=reverse?first:last;
    if(frame<first||frame>last||frame===end&&(start||loop))return origin;
    if(frame===end)return null;
    return start?frame:frame+(reverse?-1:1);
  }
  function frameTicks(frames,width,digit){
    if(!frames||!digit)return [];
    if(frames===1)return width>=digit?[{frame:1,left:0}]:[];
    for(let count=Math.min(9,frames);count>=2;count--){
      const ticks=[];
      let end=0;
      for(let j=0;j<count;j++){
        const i=Math.round((frames-1)*j/(count-1)),size=Math.ceil(String(i+1).length*digit);
        // The thumb centre travels between the two 7 px insets.
        const x=7+(width-14)*i/(frames-1);
        const left=i===0?0:i===frames-1?width-size:x-size/2;
        if(left<end)break;
        ticks.push({frame:i+1,left});
        end=left+size+(count===2?2:6);
      }
      if(ticks.length===count)return ticks;
    }
    return [];
  }
  // SCF iteration numbers and saved MD step numbers are separate axes.
  function frameMetrics(record,steps,quantities,frameKeys){
    if(!steps?.length||!record?.series||record.runType&&record.runType!=='MD')return [];
    const saved=new Set(steps),md=new Set(frameKeys),result=[];
    for(const key of new Set([...frameKeys,...Object.keys(record.series)])){
      const series=record.series[key];
      if(!Array.isArray(series)||!series.length)continue;
      if(key==='energy'&&/FORCE_EVAL/i.test(record.energyLabel||''))continue;
      if(/^scf/i.test(key)||key==='residual'&&['scf','scf-cycle'].includes(record.residualKind))continue;
      const untagged=md.has(key);
      const points=series.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p.y)&&p.iteration==null&&p.cycle==null&&
        (p.axis==null?untagged:p.axis==='MD 步'));
      if(!points.some(p=>saved.has(p.x)))continue;
      const [text,unit]=Object.hasOwn(quantities,key)?quantities[key]:[key,''];
      const label=(key==='residual'&&record.residualLabel||text).replace('（动能 + 势能）','');
      result.push({key,label,unit:key==='energy'&&record.energyUnit||unit,points});
    }
    return result;
  }
  const aliases={temperature:['离子温度'],energy:['能量','势能量','potentialEnergy'],kineticEnergy:['动能量','kinetic'],
    totalEnergy:['总能','总能量（动能 + 势能）'],conservedEnergy:['守恒能量','守恒能'],cellVolume:['体积'],timeFs:['时间'],
    energyDrift:['能量漂移'],secondsPerStep:['单步耗时','每步用时','耗时'],residual:['残差']};
  function findMetric(metrics,metric){
    const normalize=k=>String(k).normalize('NFKC').replace(/\s+/g,'').toLowerCase(),name=normalize(metric);
    const direct=metrics.find(m=>normalize(m.key)===name||normalize(m.label)===name);
    if(direct)return direct;
    const alias=metrics.find(m=>Object.hasOwn(aliases,m.key)&&aliases[m.key].some(s=>normalize(s)===name));
    if(alias)return alias;
    const hint=metrics.length?'当前可用指标有'+metrics.map(m=>m.label).join('、')+'。':'请载入带核步编号的轨迹和对应的 MD 日志或 .ener 文件。';
    throw Error('轨迹与“'+metric+'”记录没有可精确匹配的 MD 步。'+hint);
  }
  function extreme(steps,points,maximum=true){
    // Match only actual saved positions. A scalar print interval can be much shorter.
    const map=new Map();
    for(const {x,y} of points||[])if(Number.isFinite(x)&&Number.isFinite(y))map.set(x,y);
    let best;
    const frames=new Set();
    for(let i=steps.length-1;i>=0;i--){
      const step=steps[i],value=map.get(step);
      if(value==null||frames.has(step))continue;
      frames.add(step);
      if(!best||(maximum?value>=best.value:value<=best.value))best={step,value,frame:i+1};
    }
    if(!best)throw Error('轨迹与温度记录没有可精确匹配的 MD 步。');
    return {...best,matched:frames.size,records:map.size};
  }
  const median=a=>{const sorted=a.slice().sort((a,b)=>a-b),i=sorted.length>>1;return (sorted[i]+sorted[sorted.length-1-i])/2;};
  function diagnose(record,steps=[],text=''){
    const result=[],series=record?.series||{},positions=new Map();
    steps.forEach((x,i)=>{if(Number.isFinite(x))positions.set(x,i+1);});
    function push(type,detail,step,key){result.push({type,detail,key,step,frame:positions.get(step)});}
    for(const [key,label] of [['temperature','温度突变'],['energy','势能突变'],['secondsPerStep','单步耗时增加']]){
      const a=(series[key]||[]).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
      if(a.length<6)continue;
      const timing=key==='secondsPerStep',changes=a.slice(1).map((p,i)=>timing?p.y:Math.abs(p.y-a[i].y));
      const baseline=median(changes),mad=median(changes.map(d=>Math.abs(d-baseline)));
      const limit=Math.max(timing?2*baseline:5*baseline,baseline+8*mad,1e-10);
      changes.forEach((d,i)=>{if(d>limit)push(label,Number(d.toPrecision(5))+' '+(timing?'s':key==='energy'?record.energyUnit||'Ha':'K'),a[i+1].x,key);});
    }
    const scf=(series.scf||[]).slice(-12).filter(p=>p.y>0);
    const lastCycle=scf.filter(p=>p.cycle===scf.at(-1)?.cycle);
    if(lastCycle.length>=6){
      const d=lastCycle.slice(1).map((p,i)=>Math.sign(p.y-lastCycle[i].y));
      if(d.filter((x,i)=>i&&x*d[i-1]<0).length>=4&&lastCycle.at(-1).y>=lastCycle[0].y*.75)push('SCF 振荡','最近一轮 · '+lastCycle.length+' 次迭代',undefined,'scf');
    }
    if(/SCF run NOT converged|SCF run did not converge|SCF_NOT_CONVERGED/i.test(text))push('SCF 未收敛','日志含未收敛记录',undefined,'scf');
    const residual=series.residual||[];
    for(let i=1;i<residual.length;i++){
      const p=residual[i],prev=residual[i-1];
      if(Number.isFinite(p.y)&&prev.y>0&&p.y>prev.y*10&&p.cycle===prev.cycle)
        push('残差增大超过 10 倍','SCF · '+Number(p.y.toPrecision(5)),p.step,'residual');
    }
    const basis=series.temperature?.length?series.temperature:record.runType==='MD'?series.energy:null;
    if(basis?.length&&steps.length){
      const known=new Set(basis.map(p=>p.x)),missing=steps.filter(n=>!known.has(n));
      if(missing.length)push('日志与轨迹未对齐',missing.length+' / '+steps.length+' 帧缺少对应记录',missing.find(Number.isFinite));
    }
    return result;
  }
  const lib={range,next,frameTicks,extreme,diagnose,frameMetrics,findMetric};
  if(typeof module==='object'&&module.exports)module.exports=lib;else root.CPTimeline=lib;
})(globalThis);
