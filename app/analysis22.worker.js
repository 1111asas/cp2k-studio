'use strict';
// One request owns one worker. Never send the monitor's growing buffers to the UI during a scan.
if(typeof importScripts==='function')importScripts('../domain/monitor.js','../domain/excel.js');
function scanner(o,monitor,excel){
  const {kind,quantity,scope='all',first,last,format,unit='',offset=0,limit=40,output}=o;
  const page=[],frames=new Map(),matched=new Map(),sheets=new Map();
  let badMatches=0,total=0,minPoint,maxPoint,lastPoint,mean=0,m2=0,rows=0;
  let carry='',text='',lineNo=0,lastCR=false,tailLength=0;
  if(scope==='range'&&(!Number.isFinite(first)||!Number.isFinite(last)||first>last))throw Error('请填写有效的起止范围。');
  if(!Number.isSafeInteger(offset)||offset<0||offset>10000000||!Number.isSafeInteger(limit)||limit<1||limit>200)throw Error('分页范围无效。');
  const selected=x=>scope!=='range'||x>=first&&x<=last;
  (o.steps||[]).forEach((x,i)=>{if(Number.isFinite(x))frames.set(x,frames.has(x)?null:i+1);});
  if(output==='json')text=JSON.stringify({quantity,unit,sourceFile:o.sourceFile,scope,first,last}).slice(0,-1)+',"points":[';
  if(output==='csv')text='\uFEFFmetric,index,value,unit,segment,cycle,iteration,frame,k\r\n';
  // Merge adjacent time bins, retaining minima, maxima and the two end points in source order.
  const bins=[];
  let width=1;
  function sample(p){
    const i=Math.floor(total/width),q={p,order:total};
    if(!bins[i])bins[i]={first:q,last:q,low:q,high:q};
    const b=bins[i];b.last=q;
    if(p.y<b.low.p.y)b.low=q;
    if(p.y>b.high.p.y)b.high=q;
    if(bins.length===1024){
      for(let j=0;j<512;j++){
        const a=bins[2*j],b=bins[2*j+1];
        bins[j]={first:a.first,last:b.last,low:a.low.p.y<b.low.p.y?a.low:b.low,high:a.high.p.y>b.high.p.y?a.high:b.high};
      }
      width*=2;bins.length=512;
    }
  }
  function add(key,point,segment,runType){
    if(quantity&&key!==quantity||!selected(point.x))return;
    if(o.steps&&(runType!=='MD'||point.iteration!=null||point.k!=null||point.axis&&point.axis!=='MD 步'))return;
    const p={...point,segment};
    if(output==='plot')sample(p);
    if(output==='csv'||output==='xlsx'){
      const [name,u]=o.labels[key]||[key,''];
      const row=[p.x,p.y,segment,p.cycle,p.iteration,p.frame,p.k];
      if(output==='csv')text+=[name,p.x,p.y,u,...row.slice(2)].join(',')+'\r\n';
      else{
        if(++rows>300000)throw Error('全程数据超过 30 万行。请用 CSV 分块导出完整记录。');
        if(!sheets.has(key))sheets.set(key,{name,columns:['横轴',name+(u?' ('+u+')':''),'分段','SCF 循环','循环内迭代','帧','k'],rows:[]});
        sheets.get(key).rows.push(row);
      }
    }
    if(output==='json')text+=(total?',':'')+JSON.stringify(p);
    if(total>=offset&&page.length<limit)page.push(p);
    if(!minPoint||p.y<minPoint.y)minPoint=p;
    if(!maxPoint||p.y>maxPoint.y)maxPoint=p;
    lastPoint=p;
    const d=p.y-mean;mean+=d/++total;m2+=d*(p.y-mean);
    if(frames.has(p.x)){
      const frame=frames.get(p.x);
      if(frame==null||matched.has(p.x)){badMatches++;matched.set(p.x,null);}
      else matched.set(p.x,{frame,step:p.x,value:p.y,segment});
    }
  }
  const parser=kind==='log'?null:monitor.create({...o.parser,format,maxPoints:32,onPoint:add});
  const decoder=new TextDecoder('utf-8',{ignoreBOM:true});
  function line(s){
    if(!selected(++lineNo))return;
    total++;
    // Store the requested tail window as blocks, so a large offset does not splice on every record.
    let b=page.at(-1);
    if(!b||b.length===512)page.push(b=[]);
    b.push(s);tailLength++;
    if(tailLength>=offset+limit+512)tailLength-=page.shift().length;
  }
  function feed(chunk,end=false){
    if(typeof chunk!=='string')chunk=decoder.decode(chunk,{stream:!end});
    if(kind==='log'){
      if(output==='log'&&scope!=='range')text+=chunk;
      if(lastCR&&chunk[0]==='\n')chunk=chunk.slice(1);
      lastCR=chunk.endsWith('\r');
      const lines=(carry+chunk).split(/\r\n?|\n/);carry=lines.pop();
      if(end&&carry){lines.push(carry);carry='';}
      if(carry.length>2*1024*1024)throw Error('单行日志超过 2 MiB，请先按文本行分段。');
      for(const s of lines){line(s);if(output==='log'&&scope==='range'&&selected(lineNo))text+=s+'\n';}
    }else{
      parser.feed(chunk);if(end)parser.flush();
    }
    if(end&&output==='json')text+=']}';
    const data={text};text='';
    if(!end)return data;
    if(output==='xlsx'){
      const items=[...sheets.keys()].sort((a,b)=>Number(b===o.preferred)-Number(a===o.preferred));
      data.workbook=excel.write(items.map(key=>sheets.get(key)));
    }
    const part=kind==='log'?{lines:page.flat().slice(-offset-limit,offset?-offset:undefined)}:{points:page,quantity,unit,
      stats:total?{min:minPoint.y,max:maxPoint.y,minPoint,maxPoint,last:lastPoint,mean,standardDeviation:Math.sqrt(Math.max(0,m2/total))}:null};
    const returned=(part.lines||part.points).length;
    data.result={...part,totalCount:total,returned,truncated:total>returned,scope,sourceFile:o.sourceFile};
    if(output==='plot')data.result.envelope=bins.flatMap(b=>Array.from(new Set([b.first,b.low,b.high,b.last])).sort((a,b)=>a.order-b.order).map(t=>t.p));
    if(scope==='range')data.result.range={first,last};
    if(o.steps){
      let min,max,n=0;
      for(const p of matched.values())if(p){
        n++;
        if(!min||p.value<min.value)min=p;
        if(!max||p.value>max.value)max=p;
      }
      data.result.matched={min,max,count:n,ambiguous:badMatches};
    }
    return data;
  }
  return {feed};
}
if(typeof module==='object'&&module.exports)module.exports={scanner};
else{
  let current;
  self.onmessage=({data:d})=>{
    try{
      if(d.init)current=scanner(d.init,CPMonitor,CPExcel);
      const answer=d.init?{}:current.feed(d.chunk,d.end);
      self.postMessage(answer,answer.workbook?[answer.workbook.buffer]:[]);
    }catch(e){self.postMessage({error:e.message});}
  };
}
