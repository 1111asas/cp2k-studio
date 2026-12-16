'use strict';
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./analysis.js'));
  else root.ScienceMath=factory(root.TrajectoryAnalysis);
})(globalThis,({geometry,norm,dot,angle})=>{
  const kinds={rdf:'三维径向分布 · RDF',planar:'平面投影 RDF',distribution:'距离分布',coordination:'平均配位数',distance:'原子间距',angle:'键角',
    bondLength:'键长分布',bondAngle:'键角分布',density:'分层数密度',hbond:'氢键数',molecules:'分子数与连通组分',joint:'二维联合分布',
    msd:'均方位移 · MSD',diffusion:'扩散系数估计',rmsd:'均方根偏移 · RMSD',rmsf:'均方根涨落 · RMSF',vacf:'速度自相关 · VACF',vdos:'振动态密度 · VDOS'};
  const H=s=>s==='H'||s==='D'||s==='T';
  const directions=axes=>[0,1,2].filter(k=>axes.includes('XYZ'[k]));
  function parseIds(text,n){
    const ids=new Set();
    for(const token of String(text).trim().split(/[,，、\s]+/)){
      const match=token.match(/^(\d+)(?:[-–:](\d+))?$/),start=Number(match?.[1]),end=Number(match?.[2]||match?.[1]);
      if(!match||start<1||end>n||end<start)throw Error('原子编号需在 1 至 '+n+' 之间，可用 1-8, 12。');
      for(let j=start;j<=end;j++)ids.add(j-1);
    }
    return [...ids];
  }
  function ranges(ids){
    const items=[...ids].sort((a,b)=>a-b),parts=[];
    for(let i=0;i<items.length;i++){
      const a=items[i];while(items[i+1]===items[i]+1)i++;
      parts.push((a+1)+(a===items[i]?'':'-'+(items[i]+1)));
    }
    return parts.join(', ');
  }
  async function components(ids,coords,geo,radii,scale,allowYield){
    const parent=new Map(ids.map(i=>[i,i]));
    function root(i){
      while(parent.get(i)!==i){parent.set(i,parent.get(parent.get(i)));i=parent.get(i);}
      return i;
    }
    let checks=0;
    for(let a=0;a<ids.length;a++)for(let b=0;b<a;b++){
      if(allowYield&&++checks%40000===0)await allowYield();
      const i=ids[a],j=ids[b],r=scale*(radii[i]+radii[j]);
      const v=geo.delta(coords,i,j);
      if(dot(v,v)<=r*r)parent.set(root(i),root(j));
    }
    const clusters=new Map();
    for(const i of ids){const k=root(i);if(!clusters.has(k))clusters.set(k,[]);clusters.get(k).push(i);}
    return [...clusters.values()].sort((a,b)=>b.length-a.length);
  }
  function composition(ids,symbols){
    const c=new Map();for(const i of ids)c.set(symbols[i],(c.get(symbols[i])||0)+1);
    const order=s=>c.has('C')?(s==='C'?0:s==='H'?1:2):2;
    return [...c.keys()].sort((a,b)=>order(a)-order(b)||a.localeCompare(b)).map(s=>s+(c.get(s)>1?c.get(s):'')).join('');
  }
  async function autoGroups(symbols,coords,geo,radii,allowYield){
    const oxy=[],hyd=[],groups=[];
    for(let i=0;i<symbols.length;i++){
      if(symbols[i]==='O')oxy.push(i);
      if(H(symbols[i]))hyd.push(i);
    }
    const bonded=new Map(oxy.map(i=>[i,[]]));let checks=0;
    for(const h of hyd){
      let best=1.2,o=null;
      for(const i of oxy){
        if(allowYield&&++checks%40000===0)await allowYield();
        const r=norm(geo.delta(coords,i,h));
        if(r<=best){best=r;o=i;}
      }
      if(o!==null)bonded.get(o).push(h);
    }
    const wo=oxy.filter(i=>bonded.get(i).length===2);
    const wh=wo.flatMap(i=>bonded.get(i)),water=new Set([...wo,...wh]);
    if(wo.length)groups.push({name:'水氧',indices:wo},{name:'水氢',indices:wh},{name:'水分子',indices:[...water]});
    const solids=symbols.flatMap((s,i)=>!water.has(i)&&!H(s)?[i]:[]);
    const [largest=[]]=await components(solids,coords,geo,radii,1.15,allowYield);
    if(largest.length>=4&&largest.length>=solids.length*.4)groups.push({name:'基底',indices:largest});
    return groups;
  }
  function histogram(values,bins,limit){
    const counts=new Float64Array(bins);
    for(const value of values)counts[Math.min(bins-1,Math.floor(value/limit*bins))]++;
    return [...counts].map((n,k)=>({x:(k+.5)*limit/bins,y:n*bins/limit/values.length,count:n}));
  }
  function jointHistogram(samples,bins){
    if(!samples.length)throw Error('所选范围没有可分析的帧。');
    const axes=['x','y'].map(key=>{
      let min=Infinity,max=-Infinity;
      for(const point of samples){min=Math.min(min,point[key]);max=Math.max(max,point[key]);}
      if(min===max){min-=.05;max+=.05;}
      return {min,max,step:(max-min)/bins};
    });
    const cells=new Map();
    for(const p of samples){
      const [i,j]=axes.map((axis,k)=>Math.min(bins-1,Math.floor((p[k?'y':'x']-axis.min)/axis.step)));
      const key=j*bins+i,entry=cells.get(key)||{i,j,frame:p.frame,x:axes[0].min+(i+.5)*axes[0].step,y:axes[1].min+(j+.5)*axes[1].step,count:0};
      entry.count++;cells.set(key,entry);
    }
    return {axes,bins,cells:[...cells.values()].map(p=>({...p,probability:p.count/samples.length}))};
  }
  function linearFit(series){
    if(series.length<3)throw Error('拟合扩散系数至少选择 3 帧，并核对时间间隔。');
    const mx=series.reduce((a,p)=>a+p.x,0)/series.length,my=series.reduce((a,p)=>a+p.y,0)/series.length;
    let xx=0,xy=0,yy=0;
    for(const p of series){xx+=(p.x-mx)**2;xy+=(p.x-mx)*(p.y-my);yy+=(p.y-my)**2;}
    const slope=xy/xx;return {slope,intercept:my-slope*mx,r2:yy?Math.min(1,xy**2/xx/yy):null};
  }
  async function velocitySeries(steps,dt,mode,allowYield){
    if(steps.length<3)throw Error('速度相关分析需要至少 4 帧等时间间隔的坐标。');
    const n=steps.length,m=steps[0].length,values=[];
    // Finite-difference velocities on half steps, averaged over all time origins.
    for(let lag=0;lag<n;lag++){
      let s=0;
      for(let t=0;t<n-lag;t++){
        const a=steps[t],b=steps[t+lag];
        for(let k=0;k<m;k++)s+=a[k]*b[k];
        if(allowYield&&t%256===0)await allowYield();
      }
      values.push(s/(n-lag));
    }
    if(!(values[0]>0))throw Error('所选原子没有位移，无法归一化速度自相关。');
    if(mode==='vacf')return values.map((v,i)=>({x:i*dt,y:v/values[0]}));
    // The unbiased VACF above multiplied by the lag coverage (n-k)/n is
    // the positive-semidefinite biased autocorrelation. Its DFT is a periodogram.
    const spectrum=[];
    for(let i=0;i<=Math.floor(n/2);i++){
      let power=values[0];
      for(let k=1;k<n;k++)power+=2*values[k]*(n-k)/n*Math.cos(2*Math.PI*i*k/n);
      spectrum.push({x:i*1000/(n*dt),y:Math.max(0,power/values[0])});
      if(allowYield&&i%32===0)await allowYield();
    }
    return spectrum;
  }
  function advanced(opts){
    const {mode,symbols,groupA:A,groupB:B,periodic,indices,bins,cutoff,radii}=opts;
    const axes=directions(opts.axes||'XYZ'),angleBins=mode==='bondAngle'?new Float64Array(bins):null;
    const density=mode==='density'?new Float64Array(bins):null;
    let points=[],frames=0,events=0,previous=null,originTime,prevTime,interval,bounds,fit,joint,species;
    const steps=[],displacement=new Float64Array(3*A.length),mean=new Float64Array(3*A.length),m2=new Float64Array(3*A.length);
    const hyd=symbols.flatMap((s,i)=>H(s)?[i]:[]);
    if(mode==='hbond'&&!hyd.length)throw Error('轨迹中没有氢原子。');
    if(mode==='joint'&&new Set(indices).size!==3)throw Error('请选择三个不同的原子。');
    if(['msd','diffusion','rmsd','rmsf','vacf','vdos'].includes(mode)&&!axes.length)throw Error('请选择分析方向。');
    if(['vacf','vdos'].includes(mode)&&opts.frames>1&&((opts.frames-1)**2*A.length*axes.length>4e8||opts.frames*A.length*3>1.5e7))throw Error('速度相关计算规模较大，请缩小帧范围或原子组。');
    async function add(coords,x,vectors,allowYield,frame,time){
      const geo=geometry(vectors,periodic),delta=geo.delta;
      let checks=0;
      if(mode==='density'){
        const k=opts.axis??2,cell=geometry(vectors,'XYZ'),q=cell.dual[k],height=1/norm(q);
        if(!bounds)bounds=height;
        if(Math.abs(bounds-height)>1e-5)throw Error('所选方向晶胞高度发生变化，请分段统计密度。');
        for(const i of A){
          const d=[0,1,2].map(j=>coords[3*i+j]-(opts.origin?.[j]||0));
          let t=dot(q,d);if(periodic.includes('XYZ'[k]))t-=Math.floor(t);
          if(t<0||t>=1)continue;
          density[Math.min(bins-1,Math.floor(t*bins))]+=bins/cell.size;events++;
        }
      }else if(mode==='joint'){
        const [a,b,c]=indices;
        points.push({x:norm(delta(coords,a,b)),y:norm(delta(coords,b,c)),frame});
      }else if(mode==='hbond'){
        let count=0;
        for(const h of hyd){
          let donor=null,d0=opts.dh??1.2;
          for(const d of A){
            if(h===d||H(symbols[d]))continue;
            if(allowYield&&++checks%40000===0)await allowYield();
            const r=norm(delta(coords,h,d));if(r<=d0){donor=d;d0=r;}
          }
          if(donor===null)continue;
          for(const a of B){
            if(a===donor||H(symbols[a]))continue;
            if(allowYield&&++checks%40000===0)await allowYield();
            if(norm(delta(coords,donor,a))<=cutoff&&angle(delta(coords,donor,h),delta(coords,a,h))>=(opts.minAngle??150))count++;
          }
        }
        points.push({x,y:count,frame});events+=count;
      }else if(mode==='molecules'){
        const groups=await components(A,coords,geo,radii,opts.scale??1.15,allowYield);
        species={};for(const ids of groups){const key=composition(ids,symbols);species[key]=(species[key]||0)+1;}
        const count=opts.formula?species[opts.formula]||0:groups.length;
        points.push({x,y:count,frame,species});events+=count;
      }else if(mode==='bondAngle'){
        for(const a of A){
          const neighbours=[];
          for(const i of B){
            if(allowYield&&++checks%40000===0)await allowYield();
            if(i===a)continue;
            const v=delta(coords,i,a);
            if(norm(v)<=cutoff)neighbours.push(v);
          }
          for(let i=0;i<neighbours.length;i++)for(let j=0;j<i;j++){
            if(allowYield&&++checks%40000===0)await allowYield();
            const k=Math.min(bins-1,Math.floor(angle(neighbours[i],neighbours[j])/180*bins));
            angleBins[k]++;events++;
          }
        }
      }else{
        if(!frames){originTime=time;prevTime=time;}
        const timed=Number.isFinite(time)&&Number.isFinite(originTime);
        if(['diffusion','vacf','vdos'].includes(mode)&&!timed)throw Error('没有可靠的时间戳，请填写相邻原始帧的时间间隔（fs）。');
        if(frames&&timed&&time<=prevTime)throw Error('帧时间应严格递增，请按轨迹分段或填写帧间隔。');
        if(frames&&['vacf','vdos'].includes(mode)){
          const dt=time-prevTime;
          if(!interval)interval=dt;
          if(Math.abs(dt-interval)>1e-6*Math.max(1,interval))throw Error('速度分析需要等间隔轨迹。第 '+frame+' 帧间隔变化，请调整结束帧。');
        }
        let sum=0;const velocity=interval?new Float64Array(displacement.length):null;
        for(let j=0;j<A.length;j++){
          const i=A[j],dr=frames?delta(coords,i,i,false,previous):[0,0,0];
          for(const k of axes){
            const idx=3*j+k;
            if(velocity)velocity[idx]=dr[k]/interval;
            const d=(displacement[idx]+=dr[k]),diff=d-mean[idx];
            mean[idx]+=diff/(frames+1);m2[idx]+=diff*(d-mean[idx]);sum+=d*d;
          }
        }
        previous=coords;prevTime=time;
        if(velocity)steps.push(velocity);
        if(['msd','diffusion','rmsd'].includes(mode))points.push({x:timed?time-originTime:x,y:mode==='rmsd'?Math.sqrt(sum/A.length):sum/A.length,frame});
      }
      frames++;
    }
    async function result(allowYield){
      if(!frames)throw Error('所选范围没有可分析的帧。');
      if(mode==='density')points=[...density].map((n,i)=>({x:(i+.5)*bounds/bins,y:n/frames}));
      if(mode==='bondAngle'){
        if(!events)throw Error('截断范围内没有符合条件的夹角，请核对原子组和截断半径。');
        points=[...angleBins].map((n,i)=>({x:(i+.5)*180/bins,y:n/180*bins/events,count:n}));
      }
      if(mode==='rmsf')points=A.map((i,j)=>({x:i+1,y:Math.sqrt(Math.max(0,axes.reduce((s,k)=>s+m2[3*j+k],0)/frames)),indices:[i]})).sort((p,q)=>p.x-q.x);
      if(mode==='diffusion'){
        fit=linearFit(points);fit.d=fit.slope/(2*axes.length)*.1;
        for(const p of points)p.fitted=fit.intercept+fit.slope*p.x;
      }
      if(mode==='vacf'||mode==='vdos')points=await velocitySeries(steps,interval,mode,allowYield);
      if(mode==='joint')joint=jointHistogram(points,bins);
      return {points,frames,events,fit,joint,species,interval};
    }
    return {add,result};
  }
  return {kinds,advanced,autoGroups,components,composition,parseIds,ranges,jointHistogram,velocitySeries};
});
