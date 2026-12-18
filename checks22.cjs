'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
function inspect(text){
  const input=require('./domain/inputs.js'),modeling=require('./domain/modeling21.js');
  const c=input.parse(text),issues=[],details=[],lines=text.split(/\r?\n/);
  const at=regex=>lines.findIndex(l=>regex.test(l))+1;
  const note=(message,line,extra)=>issues.push({message,line:line||1,...extra});
  if(/^\s*@(IF|INCLUDE|SET)\b/im.test(text))note('输入含预处理指令。以下检查按当前可见文本进行。',at(/^\s*@/));
  const kinds=new Map(input.kinds(text).map(k=>[k.name.toUpperCase(),k]));
  try{
    const {model}=modeling.parse({format:'inp',text});
    const geo=modeling.check(model),coord=at(/^\s*&COORD\b/i);
    const coords=[];
    for(let i=coord;i<lines.length&&!/^\s*&END\b/i.test(lines[i]);i++)
      if(!/^\s*(?:[!#@]|UNIT\b|SCALED\b|$)/i.test(lines[i]))coords.push(i+1);
    details.push(model.atoms.length+' 个原子 · '+(geo.volume?'晶胞体积 '+Math.abs(geo.volume).toFixed(2)+' Å³':'无晶胞'));
    for(const {indices,distance} of geo.contacts.slice(0,6))note('原子 '+indices.join('、')+' 相距 '+distance.toFixed(3)+' Å，核对近接触。',coords[indices[0]-1]||coord,{atoms:indices});
    if(geo.shortPairs>6)note('共有 '+geo.shortPairs+' 对短接触，在建模页查看完整检查。',coord);
    const missing=new Set();let count=-Number(c.charge);
    for(const [i,a] of model.atoms.entries()){
      const k=kinds.get(a.kind.toUpperCase()),q=/-q(\d+)\s*$/i.exec(k?.potential);
      if(!k&&!missing.has(a.kind)&&kinds.size){
        note('原子 '+(i+1)+' 的 KIND '+a.kind+' 缺少对应定义。',coords[i]||coord,{atoms:[i+1]});missing.add(a.kind);
      }
      if(!q)count=NaN;else count+=Number(q[1]);
    }
    if(/^\s*(?:GHOST|POTENTIAL\s+ALL|&BS|&KIND\s+.*\$|&SMEAR|&CDFT)\b/im.test(text)||!Number.isInteger(count)||c.charge===''){
      note('电子数待核实。请核对赝势价电子数、特殊占据和电荷。',at(/^\s*(?:POTENTIAL\b|CHARGE\b|&DFT\b)/i));
    }else{
      details.push('按赝势 q 值和净电荷计 '+count+' 个电子。');
      if(c.multiplicity>0&&(count<c.multiplicity-1||(count-c.multiplicity+1)%2!==0))
        note('电子数 '+count+' 与多重度 '+c.multiplicity+' 不匹配。',at(/^\s*MULTIP/i));
      if(count%2&&!c.uks)note('奇数电子，核对 UKS 与自旋多重度。',at(/^\s*&DFT\b/i),{patch:{uks:true}});
    }
  }catch(e){note('内嵌结构待核实 · '+e.message,at(/^\s*(?:&COORD|COORD_FILE|&CELL)\b/i));}
  if(c.solver==='OT'&&c.smear)note('OT 与展宽同时启用，核对求解器。',at(/^\s*&OT\b/i),{patch:{solver:'DIAGONALIZATION'}});
  if(c.guess==='RESTART'&&!c.wfn)note('未显式指定 WFN。请核对工作目录同名波函数。',at(/^\s*SCF_GUESS/i));
  if(['MD','GEO_OPT','CELL_OPT'].includes(c.runType)&&!require('./live-trajectory.cjs').plan(text,c.project))
    note('实时位置轨迹未启用或文件名、格式无法自动匹配。',at(/^\s*&TRAJECTORY\b/i),{...(/^\s*&TRAJECTORY\s+(?:OFF|F|FALSE)\b/im.test(text)&&c.runType!=='MD'?{patch:{optStride:1}}:{})});
  if(c.runType==='CELL_OPT'&&!/^\s*&CELL(?:\s|$)/im.test(text))note('晶胞优化需要明确的晶胞定义。',at(/^\s*RUN_TYPE/i));
  return {issues,details};
}
if(!isMainThread&&workerData?.kind==='check'){
  try{parentPort.postMessage(inspect(workerData.text));}catch(e){parentPort.postMessage({issues:[{line:1,message:e.message}],details:[]});}
}
function review(text){
  return new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:{kind:'check',text}});
    w.once('message',resolve);w.once('error',reject);
    w.once('exit',code=>{if(code)reject(Error('检查线程异常退出。'));});
  });
}
module.exports={inspect,review};
