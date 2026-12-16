'use strict';
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();else root.GraphMath=factory();
})(globalThis,()=>{
  const finite=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
  function stats(points){
    let n=0,mean=0,m2=0,min=Infinity,max=-Infinity;
    for(const p of points)if(finite(p)){
      const v=p.y-mean;mean+=v/++n;m2+=v*(p.y-mean);
      min=Math.min(min,p.y);max=Math.max(max,p.y);
    }
    return n?{n,min,max,mean,sigma:Math.sqrt(Math.max(0,m2/n))}:null;
  }
  function segments(points){
    const result=[];let chunk=[],prior;
    for(const p of points){
      if(!finite(p)){prior=null;continue;}
      if(!prior||p.gap||p.cycle!=null&&prior.cycle!==p.cycle){
        chunk=[];result.push(chunk);
      }
      chunk.push(p);prior=p;
    }
    return result;
  }
  function linearFit(points){
    let n=0,mx=0,my=0,xx=0,xy=0,yy=0;
    for(const {x,y} of points){
      const dx=x-mx,dy=y-my;mx+=dx/++n;my+=dy/n;
      xx+=dx*(x-mx);xy+=dx*(y-my);yy+=dy*(y-my);
    }
    if(!xx)throw Error('线性拟合需要至少两个不同的横坐标。');
    const slope=xy/xx;
    return {slope,intercept:my-slope*mx,r2:yy?Math.min(1,(xy/xx)*(xy/yy)):null};
  }
  function derive(points,mode,span=5){
    const pieces=segments(points),out=[],fits=[];
    if(!Number.isInteger(span)||span<1||span>999||span%2!==1)throw Error('窗口请使用 1 至 999 的奇数。');
    for(const piece of pieces){
      if(['fit','derivative','integral'].includes(mode)&&piece.length<2)continue;
      const first=out.length;
      if(mode==='fit'){
        const f=linearFit(piece);fits.push(f);
        for(const p of piece)out.push({...p,y:f.slope*p.x+f.intercept});
      }else if(mode==='smooth'||mode==='band'){
        // Centre deviations to avoid cancellation for energies far from zero.
        const half=(span-1)/2,anchor=piece[0].y;
        let sum=0,sq=0,lo=0,hi=0;
        for(let i=0;i<piece.length;i++){
          while(hi<Math.min(piece.length,i+half+1)){const d=piece[hi++].y-anchor;sum+=d;sq+=d*d;}
          while(lo<Math.max(0,i-half)){const d=piece[lo++].y-anchor;sum-=d;sq-=d*d;}
          const n=hi-lo,y=anchor+sum/n,sigma=Math.sqrt(Math.max(0,sq/n-(sum/n)**2));
          out.push({...piece[i],y,...(mode==='band'?{lo:y-sigma,hi:y+sigma}:{})});
        }
      }else if(mode==='derivative'||mode==='integral'){
        let total=0;
        for(let i=0;i<piece.length;i++){
          const p=piece[i],a=piece[i-1],b=piece[i+1];
          if(a&&a.x>=p.x)throw Error('求导和积分需要严格递增的横坐标，请先分段或去重。');
          if(mode==='integral'){
            if(a)total+=.5*(p.y+a.y)*(p.x-a.x);
            out.push({...p,y:total});
          }else{
            const left=a?(p.y-a.y)/(p.x-a.x):null,right=b?(b.y-p.y)/(b.x-p.x):null;
            out.push({...p,y:a&&b?((b.x-p.x)*left+(p.x-a.x)*right)/(b.x-a.x):left??right});
          }
        }
      }else throw Error('未知的曲线处理方式。');
      if(first>0&&out[first])out[first].gap=true;
    }
    if(!out.length)throw Error('每个连续区间至少需要两个有效数据点。');
    if(!out.every(finite))throw Error('曲线处理超出数值范围，请检查输入。');
    return {points:out,fits};
  }
  function reduce(points,max=5000){
    if(points.length<=max)return points;
    const result=[],stride=Math.ceil(2*points.length/max);
    for(const segment of segments(points)){
      result.push({...segment[0],gap:true});
      for(let i=1;i<segment.length-1;i+=stride){
        let low=i,high=i;
        for(let j=i+1;j<Math.min(segment.length-1,i+stride);j++){
          if(segment[j].y<segment[low].y)low=j;
          if(segment[j].y>segment[high].y)high=j;
        }
        result.push(segment[Math.min(low,high)]);
        if(high!==low)result.push(segment[Math.max(low,high)]);
      }
      if(segment.length>1)result.push(segment.at(-1));
    }
    return result;
  }
  function frameRange(steps,start,end){
    let first=null,last=null;
    for(let i=0;i<steps.length;i++){
      const x=steps[i];if(!Number.isFinite(x)||x<Math.min(start,end)||x>Math.max(start,end))continue;
      if(first===null)first=i+1;last=i+1;
    }
    return first===null?null:[first,last];
  }
  function inputMap(text){
    const entries=new Map(),counts=new Map(),stack=[];
    const unique=label=>{
      const key=stack.join('/')+'/'+label,n=(counts.get(key)||0)+1;
      counts.set(key,n);return label+(n===1?'':' ['+n+']');
    };
    for(const raw of text.split(/\r?\n/)){
      const line=raw.replace(/("[^"]*"|'[^']*')|[#!].*$/g,(s,q)=>q||'').trim();
      if(!line)continue;
      const [,token,rest]=line.match(/^(\S+)\s*(.*)$/);
      const key=token.toUpperCase();
      if(key==='&END'){stack.pop();continue;}
      if(key[0]==='&'){
        stack.push(unique(key.slice(1)+(rest?' '+rest:'')));
        entries.set(stack.join('/'),'&');continue;
      }
      entries.set([...stack,unique(key)].join('/'),rest||'✓');
    }
    return entries;
  }
  function differences(records){
    const maps=records.map(r=>inputMap(r.text)),keys=new Set(maps.flatMap(m=>[...m.keys()]));
    return [...keys].map(key=>({key,values:maps.map(m=>m.get(key)??null)})).filter(r=>new Set(r.values).size>1);
  }
  function jpegPdf(bytes,width,height){
    const enc=new TextEncoder(),chunks=[],offsets=[0];let size=0;
    const add=part=>{const chunk=typeof part==='string'?enc.encode(part):part;chunks.push(chunk);size+=chunk.byteLength;};
    const obj=(num,body)=>{offsets.push(size);add(num+' 0 obj\n'+body+'\nendobj\n');};
    const w=792,h=Math.round(w*height/width);
    add('%PDF-1.4\n');
    obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
    obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
    obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
    const stream=`q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`;
    obj(4,'<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');
    offsets.push(size);
    add(`5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.byteLength} >>\nstream\n`);
    add(bytes);add('\nendstream\nendobj\n');
    const start=size;
    add('xref\n0 6\n0000000000 65535 f \n');
    for(const n of offsets.slice(1))add(String(n).padStart(10,'0')+' 00000 n \n');
    add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
    let at=0;const pdf=new Uint8Array(size);for(const c of chunks){pdf.set(c,at);at+=c.length;}
    return pdf;
  }
  return {stats,derive,segments,reduce,linearFit,frameRange,inputMap,differences,jpegPdf};
});
