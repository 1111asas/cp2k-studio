// Geometry and input construction shared by the renderer and offline tests.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./imports.js'),require('./structure-input.js'),require('./inputs.js'));
  else root.StructureSetup=factory(root.CPData,root.StructureInput,root.CPInputs);
})(globalThis,(reader,builder,inputs)=>{
  'use strict';
  const factor={angstrom:1,nm:10,bohr:0.529177210903};
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const times=(v,k)=>v.map(x=>x*k);
  const norm=v=>Math.hypot(...v);
  const normalize=v=>times(v,1/norm(v));
  const cross=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d];
  const diagonal=lengths=>lengths?.map((n,i)=>[0,1,2].map(j=>i===j?n:0));
  function dimensions(vectors){
    if(!vectors)return [null,null,null,90,90,90];
    const length=vectors.map(norm);
    const angle=(i,j)=>Math.acos(Math.min(1,Math.max(-1,dot(vectors[i],vectors[j])/(length[i]*length[j]))))*180/Math.PI;
    return [...length,angle(1,2),angle(0,2),angle(0,1)];
  }
  function cell(vectors,values){
    if(values?.length!==6||!values.every(Number.isFinite)||values.slice(0,3).some(n=>n<=0)||values.slice(3).some(a=>a<=0||a>=180))
      throw Error('请填写三个正边长，三个夹角须在 0° 和 180° 之间。');
    const initial=dimensions(vectors);
    // Unchanged controls preserve the original vectors exactly. Editing a length
    // keeps its direction, including a lattice rotated relative to Cartesian axes.
    if(vectors&&values.slice(3).every((x,i)=>x===initial[i+3]))
      return vectors.map((v,i)=>times(v,values[i]/initial[i]));
    const [a,b,c,alpha,beta,gamma]=values;
    const cosine=x=>x===90?0:Math.cos(x*Math.PI/180);
    const cb=cosine(beta),cg=cosine(gamma),sg=Math.sin(gamma*Math.PI/180);
    const cy=(cosine(alpha)-cb*cg)/sg,cz2=1-cb*cb-cy*cy;
    if(!(cz2>1e-14))throw Error('这些夹角无法构成有效的三维晶胞。');
    const local=[[a,0,0],[b*cg,b*sg,0],[c*cb,c*cy,c*Math.sqrt(cz2)]];
    if(!vectors)return local;
    const x=normalize(vectors[0]),z=normalize(cross(x,vectors[1])),y=cross(z,x);
    return local.map(v=>x.map((n,i)=>n*v[0]+y[i]*v[1]+z[i]*v[2]));
  }
  function frame(data,index=0){
    if(data?.kind!=='structure')throw Error('请打开原子结构文件。');
    if(!Number.isInteger(index)||index<0||index>=(data.totalFrames||data.frames||1))throw Error('请选择轨迹范围内的帧。');
    const seg=data.segments?.find(s=>index>=s.firstFrame-1&&index<s.firstFrame-1+s.frames)||data;
    const lines=seg.xyz.trimEnd().split(/\r?\n/);
    let pos=0;
    for(let i=seg.firstFrame||1;i<=index;i++)pos+=Number(lines[pos])+2;
    const count=Number(lines[pos]),comment=lines[pos+1]||'',rows=lines.slice(pos+2,pos+2+count).map(row=>row.trim().split(/\s+/));
    if(!count||count!==rows.length)throw Error('这一帧的坐标不完整。');
    let vectors=data.frameVectors?data.frameVectors[index]:seg.vectors||diagonal(data.cell);
    let periodic=vectors?seg.periodic||'':'';
    if(['xyz','extxyz'].includes(data.format)&&/\b(?:Lattice|pbc)\s*=/i.test(comment)){
      const parsed=reader.read(lines.slice(pos,pos+2+count).join('\n'),{format:'xyz'});
      vectors=parsed.vectors||vectors;
      periodic=/\bpbc\s*=/i.test(comment)?parsed.periodic||'NONE':'';
    }
    const maps=new Map();
    for(const [i,row] of rows.entries()){
      const symbol=row[0];
      if(data.format!=='lammps'&&symbol!=='X')continue;
      const type=String(seg.types?.[i]??symbol);
      const item=maps.get(type)||{type,symbol:symbol==='X'?'':symbol,count:0};
      item.count++;maps.set(type,item);
    }
    return {format:data.format,vectors,periodic,origin:data.origin||[0,0,0],rows,types:seg.types||[],
      maps:[...maps.values()],warnings:data.warnings||[]};
  }
  function create(f,{unit,periodic,values,mapping={},project,runType='MD'}){
    if(!Object.hasOwn(factor,unit))throw Error('请选择原始坐标的长度单位。');
    if(!periodic)throw Error('请选择计算使用的周期方向。');
    if(!['MD','ENERGY','ENERGY_FORCE','GEO_OPT','CELL_OPT','VIBRATIONAL_ANALYSIS'].includes(runType))throw Error('请选择计算类型。');
    const scale=factor[unit],vectors=cell(f.vectors,values).map(v=>times(v,scale));
    const coords=f.rows.map(([symbol,...xyz],i)=>{
      const type=String(f.types[i]??symbol);
      const name=(f.format==='lammps'||symbol==='X')&&Object.hasOwn(mapping,type)?mapping[type]:symbol;
      if(!name||!/^[a-z]{1,2}$/i.test(name)||/^x$/i.test(name))throw Error('请为类型 '+type+' 设置元素符号。');
      return name+' '+xyz.slice(0,3).map(s=>scale===1?s:String(Number(s.replace(/[dD]/,'e'))*scale)).join(' ');
    });
    // Build a plain one-frame input: the user-confirmed cell and PBC must take
    // precedence here, including when the source comment contained Lattice or pbc.
    const xyz=coords.length+'\n\n'+coords.join('\n')+'\n';
    // A fresh single-point or optimisation draft has no MD output settings.
    const template=runType==='MD'?inputs.structureTemplate:inputs.structureTemplate.replace(/^&MOTION\b[\s\S]*$/m,'');
    const base=builder.build({xyz,project,vectors,periodic,template});
    const result=inputs.render({runType},base.text);
    if(result.errors.length)throw Error(result.errors.join('\n'));
    const warnings=[...base.warnings,...result.warnings];
    if(f.origin.some(x=>x!==0))warnings.unshift('原文件盒原点为 '+f.origin.map(x=>x*scale).join(' / ')+' Å，保留原始绝对坐标。请核对计算晶胞原点。');
    return {text:result.text,warnings};
  }
  return {frame,dimensions,cell,create};
});
