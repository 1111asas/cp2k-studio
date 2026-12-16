// SPDX-License-Identifier: GPL-2.0-or-later
// Create an editable input from a *physical* XYZ frame. No display coordinates,
// minimum-image wrapping, centring, atom sorting, or trajectory restart assumptions.
(function(root,factory) {
  if(typeof module==='object' && module.exports)module.exports=factory(require('./imports.js'));
  else root.StructureInput=factory(root.CPData);
})(typeof globalThis==='object'?globalThis:this,function(data) {
  'use strict';
  const symbols='X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  // The entries below are the intersection of the bundled BASIS_MOLOPT and
  // GTH_POTENTIALS files. Require identical q values, including when two PBE
  // potentials exist. Prefer DZVP-MOLOPT-GTH when both basis variants exist.
  const sets = new Map();
  for(const [basis,entries] of [
    ['DZVP-MOLOPT-GTH','H1 C4 N5 O6 F7 Si4 P5 S6 Cl7 U14'],
    ['DZVP-MOLOPT-SR-GTH','He2 Li3 Be4 B3 Ne8 Na9 Mg10 Al3 Ar8 K9 Ca10 Sc11 Ti12 V13 Cr14 Mn15 Fe16 Co17 Ni18 Cu11 Zn12 Ga13 Ge4 As5 Se6 Br7 Kr8 Rb9 Sr10 Y11 Zr12 Nb13 Mo14 Tc15 Ru16 Rh17 Pd18 Ag11 Cd12 In13 Sn4 Sb5 Te6 I7 Xe8 Cs9 Ba10 Hf12 Ta13 W14 Re15 Os16 Ir17 Pt18 Au11 Hg12 Tl13 Pb4 Bi5 Po6 At7 Rn8']
  ]) for(const token of entries.split(' ')) {
    const [,element,q]=/^([A-Z][a-z]?)(\d+)$/.exec(token);
    sets.set(element,{basis:basis+'-q'+q,potential:'GTH-PBE-q'+q});
  }
  function finite(s,label) {
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[dDeE][+-]?\d+)?$/.test(String(s)) || !Number.isFinite(+String(s).replace(/[dD]/,'e')))
      throw Error(label+' 必须是有限数值。');
    return +String(s).replace(/[dD]/,'e');
  }
  function vec(v,label) {
    if(!Array.isArray(v)||v.length!==3)throw Error(label+' 需要三个分量。');
    return v.map(x=>finite(x,label));
  }
  function selected(xyz,frame) {
    if(typeof xyz!=='string'||!Number.isInteger(frame)||frame<0)throw Error('请选择有效的 XYZ 文件和帧号。');
    const lines=xyz.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
    let at=0,nth=0;
    while(at<lines.length){
      if(!lines[at].trim()){at++;continue;}
      const first=at,header=lines[at++].trim(),count=Number(header);
      if(!/^\d+$/.test(header)||!Number.isSafeInteger(count)||count<1||lines.length-at<count+1)
        throw Error('XYZ 第 '+(nth+1)+' 帧的原子数或记录长度有误。');
      if(nth++===frame){
        const comment=lines[at++];
        // Normalized EXTXYZ already has the standard species + x,y,z order.
        // For other property layouts reuse the file importer on just this frame.
        if(/\bProperties\s*=|\bLattice\s*=/i.test(comment) && data) {
          const parsed=data.read(lines.slice(first,at+count).join('\n'),{format:'xyz'});
          return {lines:parsed.xyz.trimEnd().split('\n').slice(2),vectors:parsed.vectors,
            periodic:parsed.vectors || /\bpbc\s*=/i.test(comment) ? parsed.periodic : undefined};
        }
        return {lines:lines.slice(at,at+count)};
      }
      at+=count+1;
    }
    throw Error('XYZ 帧号超出范围。');
  }
  function build({xyz,frame=0,cell,vectors,periodic,template,kindNames,project='structure'}={}) {
    if(typeof template!=='string' || !template.trim())throw Error('需要 CP2K 输入模板。');
    const active=selected(xyz,frame),warnings=[],kinds=new Map(),coord=[];
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    if(kindNames && (!Array.isArray(kindNames)||kindNames.length!==active.lines.length))throw Error('KIND 列表需要与选定帧逐原子对应。');
    for(const [i,row] of active.lines.entries()){
      const [label,...r]=row.trim().split(/\s+/);
      const symbol=/^\d+$/.test(label)?symbols[Number(label)]:label.slice(0,1).toUpperCase()+label.slice(1).toLowerCase();
      if(!symbol||symbol==='X'||!symbols.includes(symbol))throw Error('原子 '+(i+1)+' 的元素“'+label+'”尚未明确，请先设置元素映射。');
      const name=kindNames?.[i]??symbol;
      if(!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name))throw Error('原子 '+(i+1)+' 的 KIND 名称无效。');
      if(kinds.has(name)&&kinds.get(name)!==symbol)throw Error('同一 KIND '+name+' 不能代表两种元素。');
      kinds.set(name,symbol);
      for(let j=0;j<3;j++){
        const x=finite(r[j],'第 '+(i+1)+' 个原子的坐标');
        lo[j]=Math.min(lo[j],x);hi[j]=Math.max(hi[j],x);
      }
      coord.push('      '+name+'  '+r.slice(0,3).join('  '));
    }
    if(!/^[A-Za-z0-9_][\w.-]*$/.test(project))throw Error('请使用有效的项目名称。');
    const cellLines=[];
    // A trajectory-level fallback may describe only frame zero (variable cell MD).
    // A selected frame's own metadata takes precedence for input construction.
    if(active.vectors)vectors=active.vectors;
    const hasCell=Boolean(vectors||cell);
    if(vectors){
      if(!Array.isArray(vectors) || vectors.length!==3)throw Error('晶胞需要 A、B、C 三个矢量。');
      const v=vectors.map(row=>vec(row,'晶胞矢量'));
      const [a,b,c]=v;
      const volume=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
      if(!(volume>1e-12))throw Error('晶胞须为体积非零的右手系，请先检查原始晶胞矢量。');
      v.forEach((r,i)=>cellLines.push('      '+'ABC'[i]+'  '+r.join(' ')));
    }else{
      let lengths;
      if(!cell){
        // Provisional lengths retain the absolute origin. A negative lower
        // coordinate cannot be corrected by changing only the box lengths.
        lengths=hi.map((x,j)=>Math.ceil(Math.max(20,x+8,x-lo[j]+16)));
        warnings.push('缺少晶胞，已填入可编辑的临时 ABC '+lengths.join(' × ')+' Å。计算前请核对晶胞、周期边界和真空层。');
        if(lo.some(x=>x<0))warnings.push('存在负坐标，部分原子位于临时晶胞原点之外。保留原始绝对位置，请检查参考原点。');
      }else{
        lengths=vec(cell,'晶胞长度');if(lengths.some(x=>x<=0))throw Error('晶胞长度需要为正数。');
      }
      cellLines.push('      ABC  '+lengths.join(' '));
    }
    const desired=active.periodic??periodic;
    const boundary=String(desired??(hasCell?'XYZ':'NONE')).trim().toUpperCase()||'NONE';
    if(!['X','Y','Z','XY','XZ','YZ','XYZ','NONE'].includes(boundary))throw Error('请使用 CP2K 支持的周期方向。');
    if(desired==null && hasCell)warnings.push('周期方向未标明，草稿采用 XYZ 周期，请核对。');
    if(boundary!=='XYZ')warnings.push('静电边界与几何边界均为 '+boundary+'，草稿采用 ANALYTIC 泊松求解器。请确认物理边界和收敛要求。');
    const lines=['  &SUBSYS','    &CELL',...cellLines,'      PERIODIC '+boundary,'    &END CELL','    &COORD',...coord,'    &END COORD'];
    for(const [name,element] of kinds){
      lines.push('    &KIND '+name,'      ELEMENT '+element);
      const pair=sets.get(element);
      if(pair){
        lines.push('      BASIS_SET '+pair.basis,'      POTENTIAL '+pair.potential);
      }else{
        lines.push('      ! Select BASIS_SET and POTENTIAL for '+element+' before running.');
        warnings.push('内置 BASIS_MOLOPT 与 GTH_POTENTIALS 缺少 '+element+' 的匹配组合，请为 KIND '+name+' 选择数据文件、基组和赝势。');
      }
      lines.push('    &END KIND');
    }
    lines.push('  &END SUBSYS');
    const eol=template.includes('\r\n')?'\r\n':'\n';
    let text=template.replace(/\r\n/g,'\n');
    const sub=/^[ \t]*&SUBSYS[ \t]*\n[\s\S]*?^[ \t]*&END\s+SUBSYS[ \t]*$/gim;
    if((text.match(sub)||[]).length!==1 || (text.match(/^[ \t]*&DFT[ \t]*$/gim)||[]).length!==1 || /^[ \t]*&POISSON\b/im.test(text))
      throw Error('请使用内置的单一 SUBSYS 新建模板，以免改动已有计算的边界与重启配置。');
    text=text.replace(sub,lines.join('\n')).replace(/^([ \t]*PROJECT(?:_NAME)?[ \t]+).*$/im,(_,prefix)=>prefix+project);
    if(boundary!=='XYZ'){
      text=text.replace(/^[ \t]*&END[ \t]+DFT[ \t]*$/im,
        '    &POISSON\n      PERIODIC '+boundary+'\n      POISSON_SOLVER ANALYTIC\n    &END POISSON\n  &END DFT');
    }
    warnings.push('这是从结构新建的输入。请核对电荷、自旋、基组和赝势。速度和重启波函数需另行设置。');
    return {text:text.replace(/\n/g,eol),warnings};
  }
  return {build};
});

