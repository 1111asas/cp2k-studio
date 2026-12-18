// SPDX-License-Identifier: GPL-2.0-or-later
// Numeric analysis shared by the desktop worker, browser preview and tests.
'use strict';
(function(root,factory){
  const lib=factory();
  if(typeof module==='object'&&module.exports)module.exports=lib;
  else if(typeof WorkerGlobalScope!=='undefined'&&root instanceof WorkerGlobalScope){
    root.onmessage=({data})=>{
      try{root.postMessage({result:lib.analyze(data)});}
      catch(e){root.postMessage({error:e.message});}
    };
  }else root.CPScience21=lib;
})(globalThis,()=>{
  const HA=27.211386245988,BOHR=.529177210903,KB=8.617333262145e-5;
  const num=x=>typeof x==='string'&&x.trim()?Number(x.replace(/[dD]/,'e')):typeof x==='number'?x:NaN;
  const nums=s=>s.trim().split(/[\s,]+/).map(num);
  const range=values=>{
    let min=Infinity,max=-Infinity;
    for(const v of values){if(!Number.isFinite(v))throw Error('数据中存在无效数值。');if(v<min)min=v;if(v>max)max=v;}
    if(!Number.isFinite(min))throw Error('没有可用数据。');
    return [min,max];
  };
  const valid=(v,lo,hi,what,int=false)=>{
    v=num(v);if(!(v>=lo&&v<=hi&&Number.isFinite(v))||(int&&!Number.isInteger(v)))throw Error(what+'超出范围。');return v;
  };
  const series=(name,points)=>({name,points});
  const table=(s,m=2)=>{
    const rows=s.split(/\r?\n/).filter(x=>x.trim()&&!/^\s*[#;!]/.test(x)).map(nums);
    if(!rows.length||rows[0].length<m||rows.some(r=>r.length!==rows[0].length||!r.every(Number.isFinite)))
      throw Error('请检查数值表的列数、表头和缺失值。');
    return rows;
  };
  const make=(xLabel,yLabel,series,summary,extra={})=>({xLabel,yLabel,series,summary,...extra});
  function spectrum(text,o,pdos){
    // CP2K appends successive iterations. Read the last data block independently.
    const blocks=text.trim().split(/\r?\n(?=\s*#\s*(?:Projected DOS|DOS at iteration)\b)/i);
    const block=blocks.at(-1),lines=block.split(/\r?\n/),headers=lines.filter(s=>/^\s*#/.test(s));
    const data=table(block),width=data[0].length;
    const hdr=headers.findLast(s=>/occupation|density|\btotal\b/i.test(s))||'';
    const fermiMatch=block.match(/E\s*\(\s*Fermi\s*\)\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[dDeE][+-]?\d+)?)(?:\s+([+-]?[\d.]+))?\s*(a\.?u\.?|Ha|eV)/i);
    const fermi=fermiMatch?num(fermiMatch[1])*(/ev/i.test(fermiMatch[3])?1:HA):null;
    const isStates=pdos&&(/(?:\bMO\b|eigenvalue).*occupation/i.test(hdr)||(!hdr&&o.states===true));
    const headerUnit=/\[\s*(a\.?u\.?|ha|hartree)\s*\]/i.test(hdr)?'Ha':/\[\s*ev\s*\]/i.test(hdr)?'eV':null;
    const unit=o.unit&&o.unit!=='auto'?o.unit:headerUnit||(isStates?'Ha':'eV');
    const scale=unit==='Ha'?HA:1;
    const offset=o.reference==='fermi'||(isStates&&o.reference!=='absolute'&&fermi!==null);
    if(offset&&!Number.isFinite(fermi))throw Error('文件中缺少费米能。请选择原能轴。');
    if(offset&&/Energy zero:(?!.*ABSOLUTE)/i.test(block)&&!isStates)throw Error('文件的能量零点已经平移，请选择原能轴。');
    if(offset&&fermiMatch?.[2]&&num(fermiMatch[2])!==num(fermiMatch[1]))throw Error('自旋通道费米能不同，请使用原能轴。');
    const ref=offset?fermi:0;
    const summary={rows:data.length,blocks:blocks.length,unit,fermiEV:fermi,reference:offset?'Fermi':'file'};
    const xLabel=offset?'E − Eꜰ (eV)':'E (eV)';
    if(isStates){
      if(width<4)throw Error('PDOS 缺少投影权重。');
      const sigma=valid(o.sigma??.12,.00001,100,'高斯宽度 σ');
      const labels=hdr.split(/occupation/i).at(-1).trim().split(/\s+/);
      const columns=Array.from({length:width-3},(_,i)=>labels[i]||'轨道 '+(i+1));
      const total=columns.findIndex(s=>/^total$/i.test(s));
      const energies=data.map(r=>r[1]*scale-ref);
      let [left,right]=range(energies);left-=5*sigma;right+=5*sigma;
      const resolution=Math.min(12000,Math.max(401,Math.ceil((right-left)*6/sigma)+1));
      const dx=(right-left)/(resolution-1),norm=1/(sigma*Math.sqrt(2*Math.PI));
      const out=[],names=total<0?['Total',...columns]:columns;
      for(const [j,name] of names.entries()){
        if(o.orbital&&o.orbital!=='all'&&name!==o.orbital)continue;
        const ys=new Float64Array(resolution);
        for(let i=0;i<data.length;i++){
          const e=energies[i],r=data[i];
          const weight=total<0&&j===0?r.slice(3).reduce((a,b)=>a+b,0):r[j+(total<0?2:3)];
          const start=Math.max(0,Math.ceil((e-left-5*sigma)/dx)),stop=Math.min(resolution-1,Math.floor((e-left+5*sigma)/dx));
          for(let k=start;k<=stop;k++)ys[k]+=weight*norm*Math.exp(-.5*((left+k*dx-e)/sigma)**2);
        }
        out.push(series(name,Array.from(ys,(y,k)=>[left+k*dx,y])));
      }
      if(!out.length)throw Error('所选轨道在文件中不存在。');
      return make(xLabel,'投影权重 / eV',out,{...summary,sigmaEV:sigma,orbitals:names,dxEV:dx});
    }
    // Already broadened or binned data: do not include occupation columns as DOS.
    const spin=/Alpha_Density/i.test(hdr);
    const specs=spin?[[0,1,'Alpha'],[width===6?3:0,width===6?4:3,'Beta']]:[];
    if(!spin){
      const labels=hdr.replace(/^\s*#\s*/,'').replace(/\s*\[[^\]]+\]/g,'').trim().split(/\s+/);
      for(let k=1;k<width;k++)if(!/occup/i.test(labels[k]||''))specs.push([0,k,labels[k]||'DOS '+k]);
    }
    if(!specs.length||specs.some(([i,j])=>i>=width||j>=width))throw Error('无法匹配 DOS 表头与数据列。');
    // Legacy CP2K histograms contain per-bin weights. Only broadened curves are
    // a density per energy, and consequently require a Jacobian on unit changes.
    const density=/Energy zero:|Broadening/i.test(block)||o.density===true||pdos;
    const selected=specs.filter(([, ,name])=>!o.orbital||o.orbital==='all'||name===o.orbital);
    if(!selected.length)throw Error('文件不包含该轨道。');
    const out=selected.map(([i,j,name])=>series(name,data.map(r=>[r[i]*scale-ref,r[j]/(density?scale:1)])));
    return make(xLabel,density?'DOS / eV':'DOS（文件权重）',out,{...summary,density,...(pdos?{orbitals:specs.map(s=>s[2])}:{})});
  }
  function charges(text,o){
    const blocks=[];let method='',header='',atoms=[];
    const flush=()=>{if(atoms.length)blocks.push({method,atoms});atoms=[];header='';};
    for(const raw of text.split(/\r?\n/)){
      const line=raw.trim();
      if(/\bMulliken\b.*(?:charges|population)|\bHirshfeld\b.*charges/i.test(line)){
        flush();method=/Hirshfeld/i.test(line)?'Hirshfeld':'Mulliken';continue;
      }
      if(/Atom\s+Element\s+Kind.*Net\s+charge/i.test(line)){
        flush();header=line;if(/Ref\s+Charge/i.test(line))method='Hirshfeld';continue;
      }
      if(!header)continue;
      if(/^(?:#\s*)?Total\s+charge/i.test(line)){flush();continue;}
      const row=line.split(/\s+/);
      if(!/^\d+$/.test(row[0])||!/^[a-z]{1,3}$/i.test(row[1])){
        if(atoms.length&&line)flush();continue;
      }
      const spin=/Spin\s+moment/i.test(header),lastSpin=spin&&/Net\s+charge.+Spin/i.test(header);
      const q=num(row.at(lastSpin?-2:-1)),moment=spin?num(row.at(lastSpin?-1:-2)):null;
      if(row.length<5||!Number.isFinite(q)||spin&&!Number.isFinite(moment))throw Error('原子电荷表缺少数据。');
      atoms.push({id:+row[0],element:row[1],kind:+row[2],charge:q,spin:moment});
    }
    flush();
    const selected=blocks.filter(b=>!o.method||o.method==='auto'||b.method.toLowerCase()===o.method.toLowerCase()).at(-1);
    if(!selected)throw Error('未找到所选 Mulliken 或 Hirshfeld 原子电荷表。');
    atoms=selected.atoms;
    const out=[series('净电荷',atoms.map(r=>[r.id,r.charge]))];
    return make('原子编号','净电荷 (e)',out,{method:selected.method||'Net charge',atoms:atoms.length,blocks:blocks.length,
      totalCharge:atoms.reduce((a,b)=>a+b.charge,0),range:range(atoms.map(a=>a.charge))},{atoms});
  }
  function neb(text,o){
    const lines=text.split(/\r?\n/),blocks=[];let count,step;
    for(let i=0;i<lines.length;i++){
      const line=lines[i],n=line.match(/NUMBER OF NEB REPLICA\s*=\s*(\d+)/i),k=line.match(/STEP NUMBER\s*=\s*(\d+)/i);
      if(n)count=+n[1];if(k)step=+k[1];
      let energy=[];
      if(/^\s*ENERGIES\s*\[(?:au|a\.u\.)\]\s*=/i.test(line)){
        energy=nums(line.split('=').at(-1));
        while(i+1<lines.length&&/^\s*[-+.\d]/.test(lines[i+1])&&nums(lines[i+1]).every(Number.isFinite))energy.push(...nums(lines[++i]));
      }else if(/REPLICA\s+ENERGY\s*\[au\]/i.test(line)){
        for(let j=i+1;j<lines.length;j++){
          const r=lines[j].trim().split(/\s+/);
          if(/^\d+$/.test(r[0])&&+r[0]===energy.length+1)energy.push(num(r[1]));
          else if(!/DISTANCE\s*=/.test(lines[j]))break;
        }
      }else continue;
      if(energy.length>=2&&(!count||energy.length===count)&&energy.every(Number.isFinite))
        blocks.push({step,rows:energy.map((v,j)=>[j+1,v*HA])});
    }
    if(!blocks.length){
      const rows=table(text);
      if(rows.length<2||rows[0].length!==2)throw Error('需完整的 NEB 能量输出，或两列副本编号与能量。');
      blocks.push({rows:rows.map(([x,y])=>[x,y*(o.unit==='Ha'?HA:1)])});
    }
    const b=blocks.at(-1),base=b.rows[0][1],points=b.rows.map(([x,y])=>[x,y-base]);
    const peak=points.reduce((a,b)=>a[1]>=b[1]?a:b);
    return make('副本编号','相对能量 (eV)',[series('能量路径',points)],{replicas:points.length,blocks:blocks.length,
      step:b.step,highestImage:peak[0],forwardEV:peak[1],reverseEV:peak[1]-points.at(-1)[1],reactionEV:points.at(-1)[1]});
  }
  function hills(text,o){
    const data=table(text,4),fields=text.match(/^\s*#!\s*FIELDS\s+(.+)$/im)?.[1].trim().split(/\s+/);
    const width=data[0].length,ncv=fields?fields.findIndex(f=>/^sigma_/i.test(f))-1:(width-2)/2;
    const height=fields?fields.indexOf('height'):width-1;
    if(fields&&fields.length!==width||!Number.isInteger(ncv)||ncv<1||height<1)throw Error('无法识别 HILLS 列。需要 CP2K metadynLog 或含 FIELDS 的 HILLS。');
    if(data.some(r=>r.slice(ncv+1,ncv*2+1).some(w=>w<=0)))throw Error('HILLS 包含非正宽度。');
    const names=Array.from({length:ncv},(_,i)=>fields?.[i+1]||'CV '+(i+1));
    const index=valid(o.cv??1,1,ncv,'CV 编号',true);
    const output=[series(names[index-1],data.map(r=>[r[0],r[index]]))];
    return make(fields?'时间（文件单位）':'时间 (fs)','中心位置（文件单位）',output,{hills:data.length,ncv,names,
      heightUnit:fields?'file':'Ha',heightRange:range(data.map(r=>r[height])),source:fields?'PLUMED':'CP2K'},
      {columns:fields||['time_fs',...names,...names.map(s=>'sigma_'+s),'height_Ha'],rows:data});
  }
  // A normalized histogram, optionally using explicit per-sample log weights.
  // Raw hill centers are not an equilibrium sample and are never used here.
  function fes(text,o){
    if(/#!\s*FIELDS.*sigma_/i.test(text))throw Error('请提供平衡样本或已重加权的 CV 样本，不能使用 HILLS 沉积点。');
    const t=valid(o.temperature,1e-6,1e8,'温度'),n=valid(o.bins??40,2,400,'分箱数',true);
    const dim=valid(o.dimensions??1,1,2,'维数',true),rows=table(text,dim);
    if(rows[0].length!==dim+(o.logWeights?1:0))throw Error('每行应按顺序提供各 CV 和可选的末列对数权重。');
    const bounds=Array.from({length:dim},(_,j)=>range(rows.map(r=>r[j])));
    if(bounds.some(([a,b])=>a===b))throw Error('CV 取值范围为零。');
    const bins=new Float64Array(n**dim).fill(-Infinity);
    for(const r of rows){
      const index=bounds.reduce((s,[a,b],j)=>s*n+Math.min(n-1,Math.floor(n*(r[j]-a)/(b-a))),0);
      const w=o.logWeights?r.at(-1):0,hi=Math.max(bins[index],w);
      bins[index]=hi+Math.log(Math.exp(bins[index]-hi)+Math.exp(w-hi));
    }
    let peak=-Infinity;for(const a of bins)peak=Math.max(peak,a);
    const points=[];
    bins.forEach((v,i)=>{
      if(!Number.isFinite(v))return;
      const p=bounds.map(([a,b],j)=>a+(Math.floor(i/n**(dim-j-1))%n+.5)*(b-a)/n);
      points.push([...p,(peak-v)*KB*t]);
    });
    return make('CV 1',dim===1?'ΔF (eV)':'CV 2',[series('ΔF (eV)',points)],
      {samples:rows.length,dimensions:dim,bins:n,bounds,temperature:t,weighted:!!o.logWeights,occupied:points.length});
  }
  const det=(a,b,c)=>a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  function grid(text){
    let offset=0;
    const read=()=>{
      const end=text.indexOf('\n',offset);if(end<0)throw Error('CUBE 文件头不完整。');
      const s=text.slice(offset,end);offset=end+1;return s;
    };
    read();read();const [nat,...start]=nums(read());
    if(!Number.isInteger(nat)||nat<0||nat>1e6||start.length<3||(start[3]??1)!==1)
      throw Error('请选择单标量 CUBE 文件。多轨道文件需先拆分。');
    const axes=[nums(read()),nums(read()),nums(read())],sign=Math.sign(axes[0][0]),scale=sign>0?BOHR:1;
    if(axes.some(r=>r.length!==4||Math.sign(r[0])!==sign||!Number.isInteger(r[0])||Math.abs(r[0])<2||!r.every(Number.isFinite))||
      !start.slice(0,3).every(Number.isFinite))throw Error('CUBE 网格轴或单位错误。');
    const dims=axes.map(r=>Math.abs(r[0])),vectors=axes.map(r=>r.slice(1).map(x=>x*scale)),origin=start.slice(0,3).map(x=>x*scale);
    if(Math.abs(det(...vectors))<1e-16)throw Error('CUBE 网格轴线性相关。');
    const atoms=[];
    for(let i=0;i<nat;i++){
      const a=nums(read());if(a.length<5||!a.every(Number.isFinite))throw Error('CUBE 原子坐标无效。');
      atoms.push([a[0],...a.slice(2,5).map(x=>x*scale)]);
    }
    const count=dims[0]*dims[1]*dims[2];
    if(count>64*1024*1024||count>text.length-offset)throw Error('CUBE 网格尺寸与文件不符，或超出 6400 万格点上限。');
    const values=new Float64Array(count),re=/\S+/g;re.lastIndex=offset;
    let i=0,m;
    while((m=re.exec(text))){
      const v=num(m[0]);if(i>=count||!Number.isFinite(v))throw Error('CUBE 标量数量或格式不正确。');values[i++]=v;
    }
    if(i!==count)throw Error('CUBE 格点数量与数据长度不符。');
    return {origin,dims,vectors,atoms,values,bohr:sign>0};
  }
  function subtract(a,b){
    if(a.dims.some((v,j)=>v!==b.dims[j])||a.bohr!==b.bohr||
       [...a.origin,...a.vectors.flat()].some((v,j)=>Math.abs(v-[...b.origin,...b.vectors.flat()][j])>1e-7))
      throw Error('差分要求两份 CUBE 的原点、单位、网格数和步进向量一致。');
    for(let i=0;i<a.values.length;i++)a.values[i]-=b.values[i];
    return a;
  }
  // Marching tetrahedra over a bounded preview grid. The source field and
  // plane averages use all points. Grid coordinates can be non-orthogonal.
  function surface(g,level){
    const {dims:[nx,ny,nz],origin:O,vectors:A,values}=g;
    const steps=g.dims.map(n=>Math.ceil((n-1)/48)),triangles=[],limit=45000;
    const split=[[0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7]];
    const pos=(x,y,z)=>O.map((v,j)=>v+A[0][j]*x+A[1][j]*y+A[2][j]*z);
    const nodes=g.dims.map((n,i)=>Array.from({length:Math.ceil((n-1)/steps[i])+1},(_,k)=>Math.min(n-1,k*steps[i])));
    for(let i=0;i<nodes[0].length-1;i++)for(let j=0;j<nodes[1].length-1;j++)for(let k=0;k<nodes[2].length-1;k++){
      const pts=[],s=[];
      for(let b=0;b<8;b++){
        const x=nodes[0][i+(b&1)],y=nodes[1][j+((b>>1)&1)],z=nodes[2][k+(b>>2)];
        s.push(values[(x*ny+y)*nz+z]);pts.push([x,y,z]);
      }
      if(Math.min(...s)>=level||Math.max(...s)<level)continue;
      const cut=(a,b)=>{const f=(level-s[a])/(s[b]-s[a]);return pos(...pts[a].map((v,l)=>v+f*(pts[b][l]-v)));};
      for(const tetra of split){
        let hi=tetra.filter(b=>s[b]>=level),lo=tetra.filter(b=>s[b]<level);
        if(!hi.length||!lo.length)continue;
        if(hi.length>lo.length)[hi,lo]=[lo,hi];
        if(hi.length===1)triangles.push(...lo.map(b=>cut(hi[0],b)).flat());
        else{
          const [a,b]=hi,[c,d]=lo,P=cut(a,c),Q=cut(a,d),R=cut(b,c),S=cut(b,d);
          triangles.push(...P,...Q,...R,...Q,...S,...R);
        }
        if(triangles.length/9>=limit)throw Error('等值面过于复杂，请提高等值或裁剪网格。');
      }
    }
    return {triangles:new Float32Array(triangles),steps};
  }
  function cube(text,o){
    const g=grid(text);
    if(o.subtract)subtract(g,grid(o.subtract));
    if(o.subtract2)subtract(g,grid(o.subtract2));
    const limits=range(g.values),iso=valid(o.iso??(limits[0]+limits[1])/2,-1e200,1e200,'等值');
    const [nx,ny,nz]=g.dims;
    const ave=new Float64Array(nz);
    for(let i=0;i<g.values.length;i++)ave[i%nz]+=g.values[i]/(nx*ny);
    const {triangles,steps}=surface(g,iso);
    return make('第三网格轴 · 层号','平面平均值',[series('平面平均',Array.from(ave,(v,i)=>[i+1,v]))],
      {dims:g.dims,limits,iso,triangles:triangles.length/9,steps,atoms:g.atoms.length,difference:!!o.subtract,
        originAngstrom:g.origin,gridVectorsAngstrom:g.vectors},{mesh:triangles,nuclei:g.atoms});
  }
  function analyze({format,text,label,options={}}){
    if(typeof text!=='string'||!text.trim())throw Error('请输入数据或打开文件。');
    const fn={pdos:(s,o)=>spectrum(s,o,true),dos:(s,o)=>spectrum(s,o,false),charges,neb,hills,cube,fes};
    if(!Object.hasOwn(fn,format))throw Error('未支持的数据格式。');
    return {format,label:String(label||format.toUpperCase()).slice(0,300),...fn[format](text.replace(/^\uFEFF/,''),options)};
  }
  function csv(result){
    const quote=x=>typeof x==='number'?String(x):'"'+String(x??'').replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"';
    let rows;
    if(result.rows)rows=[result.columns,...result.rows];
    else if(result.atoms)rows=[['atom','element','kind','charge_e','spin'],...result.atoms.map(a=>[a.id,a.element,a.kind,a.charge,a.spin])];
    else if(result.summary.dimensions===2)rows=[['CV1','CV2','deltaF_eV'],...result.series[0].points];
    else rows=[['series',result.xLabel,result.yLabel],...result.series.flatMap(s=>s.points.map(p=>[s.name,...p]))];
    return '\uFEFF'+rows.map(r=>r.map(quote).join(',')).join('\r\n');
  }
  function setup(mode,o={}){
    const atomIds=String(o.atoms||'').trim().split(/[\s,]+/).map(Number);
    if(mode==='neb'){
      const kind=o.type||'CI-NEB',n=valid(o.images,3,10000,'副本数',true);
      if(!['CI-NEB','IT-NEB'].includes(kind))throw Error('请选择 NEB 方法。');
      const files=[o.start,o.end].map(s=>String(s||'').trim());
      if(files.some(f=>!f||/[\r\n"#!&]/.test(f))||files[0]===files[1])throw Error('请填写不同的初末态 XYZ 文件名。');
      return ['! GLOBAL / RUN_TYPE BAND','! MOTION','&BAND','  BAND_TYPE '+kind,'  NUMBER_OF_REPLICA '+n,
        ...files.flatMap(f=>['  &REPLICA','    COORD_FILE_NAME "'+f+'"','  &END REPLICA']),'&END BAND'].join('\n');
    }
    if(mode!=='hills')throw Error('未知的输入片段。');
    if(![2,3].includes(atomIds.length)||new Set(atomIds).size!==atomIds.length||!atomIds.every(i=>i>=1&&Number.isSafeInteger(i)))
      throw Error('距离选两个原子，夹角选三个不同的原子，编号从 1 开始。');
    const type=atomIds.length===2?'DISTANCE':'ANGLE';
    const width=valid(o.scale,1e-12,1e8,'高斯宽度'),ww=valid(o.height,1e-12,1e6,'高度');
    const stride=valid(o.stride,1,1e9,'间隔',true),id=valid(o.colvar??1,1,1e5,'COLVAR 序号',true);
    return ['! FORCE_EVAL / SUBSYS','&COLVAR','  &'+type,'    ATOMS '+atomIds.join(' '),'  &END '+type,'&END COLVAR',
      '','! MOTION / FREE_ENERGY','&METADYN','  DO_HILLS .TRUE.','  NT_HILLS '+stride,'  WW [eV] '+ww,
      ...(o.gamma?['  WELL_TEMPERED .TRUE.','  WTGAMMA '+valid(o.gamma,1.000000001,1e8,'偏置因子')]:[]),
      '  &METAVAR','    COLVAR '+id,'    SCALE '+width,'  &END METAVAR','  &PRINT','    &HILLS ON','    &END HILLS',
      '  &END PRINT','&END METADYN'].join('\n');
  }
  return {analyze,grid,subtract,surface,setup,csv,HA,BOHR,KB};
});
