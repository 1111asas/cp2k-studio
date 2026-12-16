'use strict';
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();else root.TrajectoryAnalysis=factory();
})(globalThis,()=>{
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const scale=(a,k)=>a.map(x=>x*k);
  const norm=a=>Math.sqrt(dot(a,a));
  const subtract=(a,b,k)=>{for(let i=0;i<3;i++)a[i]-=k*b[i];};
  function geometry(vectors,periodic=''){
    const axes=[0,1,2].filter(d=>periodic.includes('XYZ'[d]));
    const base=axes.map(d=>vectors?.[d]),dim=axes.length;
    if(base.some(b=>b?.length!==3||!b.every(Number.isFinite)))throw Error('请先提供实际晶胞和周期。');
    let size=0,dual=[],normal;
    if(dim===1){size=norm(base[0]);dual=[scale(base[0],1/size**2)];}
    if(dim===2){
      const [a,b]=base,n=cross(a,b);size=norm(n);normal=scale(n,1/size);
      dual=[scale(cross(b,n),1/size**2),scale(cross(n,a),1/size**2)];
    }
    if(dim===3){
      const [a,b,c]=base,volume=dot(a,cross(b,c));size=Math.abs(volume);
      dual=[cross(b,c),cross(c,a),cross(a,b)].map(v=>scale(v,1/volume));
    }
    if(dim&&!(size>1e-10&&Number.isFinite(size)))throw Error('晶胞面积或体积无效。');
    const reciprocal=dual.map(norm),limit=dim ? .5/Math.max(...reciprocal) : Infinity;
    const orthogonal=base.every((a,i)=>base.every((b,j)=>i===j||Math.abs(dot(a,b))<1e-10));
    function delta(coords,i,j,project=false,other=coords){
      const d=[coords[3*i]-other[3*j],coords[3*i+1]-other[3*j+1],coords[3*i+2]-other[3*j+2]];
      if(project&&normal)subtract(d,normal,dot(d,normal));
      if(!dim)return d;
      // Reciprocal directions give integer search bounds even for skew lattices.
      for(let k=0;k<dim;k++)subtract(d,base[k],Math.round(dot(d,dual[k])));
      if(orthogonal)return d;
      let best=dot(d,d),chosen=d;
      const radius=Math.sqrt(Math.max(0,best-(normal?dot(d,normal)**2:0)));
      if(radius<limit)return d;
      const bounds=dual.map((q,k)=>{const v=dot(q,d),r=radius*reciprocal[k];return [Math.ceil(v-r-1e-10),Math.floor(v+r+1e-10)];});
      if(bounds.reduce((n,[a,b])=>n*(b-a+1),1)>4096)throw Error('晶胞过于扁斜，请先转换为约化晶胞。');
      function visit(k,v){
        if(k===dim){const r=dot(v,v);if(r<best){chosen=v;best=r;}return;}
        for(let x=bounds[k][0];x<=bounds[k][1];x++){
          const next=v.slice();subtract(next,base[k],x);visit(k+1,next);
        }
      }
      visit(0,d);return chosen;
    }
    return {delta,size,dim,limit,dual,normal};
  }
  function angle(u,v){
    const length=norm(u)*norm(v);
    if(!(length>0))throw Error('角度向量长度为零，请核对原子编号。');
    return 180/Math.PI*Math.acos(Math.max(-1,Math.min(1,dot(u,v)/length)));
  }
  function peakInfo(points){
    // Locate the first resolved maximum and following minimum. Only the search
    // uses a triangular 5-bin kernel. Raw counts and the plotted series stay intact.
    const sm=points.map((_,i)=>{
      let s=0,n=0;
      for(let k=-2;k<=2;k++)if(points[i+k]){s+=(3-Math.abs(k))*points[i+k].y;n+=3-Math.abs(k);}
      return s/n;
    });
    const max=Math.max(...sm),info={};
    if(!max)return info;
    let p=-1;
    for(let i=1;i<sm.length-1;i++){
      if(sm[i]>=.1*max&&sm[i-1]<sm[i]&&sm[i]>=sm[i+1]){p=i;break;}
    }
    if(p<0)return info;
    let best=p;
    for(let k=Math.max(0,p-2);k<=Math.min(p+2,sm.length-1);k++)if(points[k].y>points[best].y)best=k;
    info.peak=points[best];
    for(let k=best+1;k<sm.length-1;k++){
      if(sm[k]<.85*sm[p]&&sm[k-1]>sm[k]&&sm[k]<=sm[k+1]){
        info.valley=points[k];info.coordination=points[k].coordination;break;
      }
    }
    return info;
  }
  function series(opts){
    const {mode,groupA=[],groupB=[],cutoff,bins,indices=[],periodic=''}=opts;
    const planar=mode==='planar',rdf=mode==='rdf'||planar;
    const hist=rdf||mode==='distribution'||mode==='bondLength',points=[];
    const atoms=mode==='angle'?3:mode==='distance'?2:0;
    if(!atoms&&!hist&&mode!=='coordination')throw Error('分析类型无效。');
    if(atoms&&(indices.length!==atoms||new Set(indices).size!==atoms))throw Error('请选择 '+atoms+' 个不同的原子。');
    if(!atoms&&(!(cutoff>0)||!Number.isFinite(cutoff)))throw Error('请输入正的截断半径。');
    if(hist&&(!Number.isInteger(bins)||bins<2||bins>2000))throw Error('分箱数范围为 2 至 2000。');
    const radius=rdf?opts.coordRadius:null;
    if(radius!=null&&(!Number.isFinite(radius)||radius<=0||radius>cutoff))throw Error('配位半径应大于 0，且不超过截断半径。');
    const counts=hist?new Float64Array(bins):null,weighted=hist?new Float64Array(bins):null;
    const members=new Set(groupB);
    const pairCount=atoms?0:groupA.length*groupB.length-groupA.reduce((n,i)=>n+Number(members.has(i)),0);
    if(!atoms&&!pairCount)throw Error('两组中需要至少一对不同的原子。');
    const samples=[],plane=opts.plane||((periodic||'').length===2?periodic:'XY');
    if(planar&&(!['XY','XZ','YZ'].includes(plane)||![...plane].every(c=>periodic.includes(c))))throw Error('平面 RDF 需要所选平面的两个周期方向。');
    const density=rdf&&!planar&&(periodic.length!==3||opts.layer||opts.normalization==='density'||opts.normalization==='local');
    const local=density&&opts.normalization==='local';
    let frames=0,events=0,dimension,totalA=0,totalPairs=0,closest=null,validFrames=0,inside=0;
    async function add(coords,x,vectors,allowYield,frame=frames+1){
      const {delta,limit,size,dim}=geometry(vectors,planar?plane:periodic);
      dimension=dim;
      if(rdf&&cutoff>limit+1e-7)throw Error('第 '+frame+' 帧的截断半径超过最小周期面间距的一半，请降至 '+(Math.floor(limit*1000)/1000)+' Å 以内。');
      if(atoms){
        const [i,j,k]=indices;
        const a=delta(coords,i,j),y=mode==='angle'?angle(a,delta(coords,k,j)):norm(a);
        points.push({x,y,frame,indices});frames++;return;
      }
      const layer=opts.layer;
      function inLayer(i){
        const v=coords[3*i+layer.axis];return v>=layer.min&&v<layer.max;
      }
      const A=layer&&layer.apply!=='b'?groupA.filter(inLayer):groupA;
      const B=layer&&layer.apply!=='a'?groupB.filter(inLayer):groupB;
      const both=layer?new Set(B):members;
      const pairs=layer?A.length*B.length-A.reduce((n,i)=>n+Number(both.has(i)),0):pairCount;
      totalA+=A.length;totalPairs+=pairs;
      if(pairs)validFrames++;
      let count=0,checks=0;
      for(const a of A)for(const b of B){
        if(a===b)continue;
        if(allowYield&&++checks%40000===0)await allowYield();
        const distance=norm(delta(coords,a,b,planar));
        if(!closest||distance<closest.distance)closest={distance,indices:[a,b],frame,x};
        if(distance>=cutoff)continue;
        count++;
        // Count at the requested physical radius before binning. The boundary
        // and the population of eligible centers are identical in both windows.
        if(radius!=null&&distance<radius)inside++;
        if(hist){
          const k=Math.min(bins-1,Math.floor(distance/cutoff*bins)),error=Math.abs(distance-(k+.5)*cutoff/bins);
          counts[k]++;weighted[k]+=rdf&&!density?size/pairs:1;
          if(!samples[k]||error<samples[k].error)samples[k]={error,distance,indices:[a,b],frame,x};
        }
      }
      if(mode==='coordination'&&A.length)points.push({x,y:count/A.length,frame});
      events+=count;frames++;
    }
    function result(){
      if(!frames)throw Error('所选范围没有可分析的帧。');
      if(!atoms&&!totalA)throw Error('所选范围内没有中心原子。');
      if(hist&&!points.length){
        let cumulative=0;
        for(let i=0;i<bins;i++){
          const lo=cutoff*i/bins,hi=cutoff*(i+1)/bins;
          const shell=planar?Math.PI*(hi**2-lo**2):4*Math.PI/3*(hi**3-lo**3);
          const denom=local?events/(4*Math.PI/3*cutoff**3)*shell:
            rdf?(density?totalA:validFrames)*shell:(mode==='bondLength'?events:totalPairs)*(hi-lo);
          const y=denom?weighted[i]/denom:0;cumulative+=counts[i];
          points.push({x:+((hi+lo)/2).toPrecision(14),y,count:counts[i],coordination:cumulative/totalA,upper:hi,...(samples[i]?{sample:samples[i]}:{})});
        }
      }
      const peaks=rdf?peakInfo(points):{};
      // A separate local minimum in each window is not a shared shell boundary.
      if(opts.compareFrames||radius!=null)delete peaks.coordination;
      return {points,frames,pairCount,totalPairs,events,dimension,closest,peaks,
        ...(rdf?{centerSamples:totalA,binWidth:cutoff/bins}:{}),
        ...(radius!=null?{reference:{radius,count:inside,coordination:inside/totalA}}:{}),
        normalization:planar?'plane':local?'local':density?'density':rdf?'volume':mode,validFrames};
    }
    return {add,result};
  }
  return {geometry,series,angle,norm,dot,cross,peakInfo};
});
