// SPDX-License-Identifier: GPL-2.0-or-later
// Browser/Node import adapters. Only derived display coordinates are converted.
// No code from a data file is executed. The original file remains authoritative.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CPData = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const atoms = 'X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  const symbols = new Set([...atoms, 'D', 'T']);
  const floatToken = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[ED][+-]?\d+)?$/i;
  const numeric = s => typeof s === 'number' ? s :
    typeof s === 'string' && floatToken.test(s.trim()) ? +s.replace(/[dD]/, 'e') : NaN;
  const words = line => String(line ?? '').trim().split(/\s+/).filter(Boolean);
  function number(value, where) {
    const n = numeric(value);
    if (!Number.isFinite(n)) throw Error(where + ' 数值有误（' + (value ?? '空') + '）。');
    return n;
  }
  function triple(arr, pos, where) {
    return [0,1,2].map(i => number(arr[pos+i],where));
  }
  function normalize(id) {
    const s = String(id ?? '').trim();
    const name = s[0]?.toUpperCase()+s.slice(1).toLowerCase();
    return symbols.has(name) ? name : '';
  }
  function lookup(map, key) {
    if(!map || !Object.hasOwn(map, key))return '';
    const el = normalize(map[key]);
    if(!el)throw Error('类型 '+key+' 的映射不是有效元素符号。');
    return el;
  }
  const asVectors = lengths => lengths.map((n,i) => [0,1,2].map(j => i===j ? n : 0));
  const dot = (x,y) => x.reduce((sum,v,i) => sum+v*y[i],0);
  const det = ([a,b,c]) => a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);
  const cart = (r,v) => [0,1,2].map(k => r[0]*v[0][k]+r[1]*v[1][k]+r[2]*v[2][k]);
  const degrees = n => n*Math.PI/180;
  function cellVectors([a,b,c,alpha,beta,gamma]) {
    if([a,b,c].some(x=>!(x>0)) || [alpha,beta,gamma].some(x=>!(x>0 && x<180))) throw Error('晶胞长度或角度有误。');
    const cos = n => n===90 ? 0 : Math.cos(degrees(n));
    const u=cos(gamma), s=Math.sin(degrees(gamma)), x=cos(beta), y=(cos(alpha)-u*x)/s;
    const z=1-x*x-y*y;
    if (z<=0) throw Error('三条晶胞矢量线性相关，或晶胞角度不相容。');
    return [[a,0,0],[b*u,b*s,0],[c*x,c*y,c*Math.sqrt(z)]];
  }
  function structure(format,xyz,details={}) {
    const out={kind:'structure',format,xyz,periodic:'',warnings:[],units:'Å',...details};
    const v=out.vectors;
    if (v) {
      if (!Number.isFinite(det(v))||Math.abs(det(v))<1e-12) throw Error('晶胞体积为零或无效。');
      out.lengths=v.map(p=>Math.hypot(...p));
      // A length-only box is safe for an axis-aligned display cell only.
      if (v.every((row,i)=>row.every((x,j)=>i===j ? x>0 : Math.abs(x)<1e-10))) out.cell=out.lengths;
      else out.warnings.push('保留完整晶胞矢量与笛卡尔坐标。倾斜或旋转晶胞停用正交包裹。');
    }
    return out;
  }
  function xyzLines(tags,positions,comment='') {
    return tags.length+'\n'+comment.replace(/[\r\n]/g,' ')+'\n'+tags.map((s,i)=>s+' '+positions[i].join(' ')).join('\n')+'\n';
  }
  function segmented(format,frames,warnings) {
    const segments=[];
    let current, last;
    for(const [i,f] of frames.entries()) {
      if (!last || last.tags.length!==f.tags.length || f.tags.some((s,j)=>s!==last.tags[j]) ||
         (f.ids && last.ids && f.ids.some((s,j)=>s!==last.ids[j]))) {
        current={firstFrame:i+1,frames:0,atoms:f.tags.length,xyz:'',vectors:f.vectors,periodic:f.periodic||'',atomIds:f.ids,types:f.types};
        segments.push(current);
      }
      current.xyz+=f.xyz;
      current.frames++;last=f;
    }
    if(!segments.length) throw Error('未找到原子坐标。');
    if(segments.length>1)warnings.push('原子数、元素顺序或编号发生变化，已分为 '+segments.length+' 段，默认显示第 1 段。');
    const first=segments[0];
    return structure(format,first.xyz,{...first,warnings,totalFrames:frames.length,
      ...(segments.length>1?{segments}:{}),...(frames.some(f=>f.vectors)?{frameVectors:frames.map(f=>f.vectors)}:{})});
  }
  function xyz(text,o) {
    const lines=text.split('\n'), frames=[],warnings=[],unmapped=new Set();
    let at=0,extended=false,sawMap=false;
    while(at<lines.length) {
      if(!lines[at].trim()){at++;continue;}
      const n=number(lines[at++],'XYZ 第 '+at+' 行');
      if(!Number.isSafeInteger(n)||n<=0||n>lines.length-at-1) throw Error('XYZ 第 '+at+' 行原子数无效或帧未写完。');
      const comment=lines[at++],properties=comment.match(/\bProperties\s*=\s*["']?([^\s"']+)/i)?.[1];
      const lattice=comment.match(/\bLattice\s*=\s*["']([^"']+)["']/i)?.[1];
      const pbc=comment.match(/\bpbc\s*=\s*["']([^"']+)["']/i)?.[1];
      const frame={tags:[],types:[],periodic:''};const positions=[];
      let species=0,pos=1,z=-1,id=-1,width=4;
      if(properties) {
        extended=true;species=pos=-1;width=0;
        const spec=properties.split(':');
        if(spec.length%3!==0)throw Error('EXTXYZ 的 Properties 必须由名称、类型和列数组成。');
        for(let j=0;j<spec.length;j+=3){
          const name=spec[j].toLowerCase(), count=numeric(spec[j+2]);
          if(!Number.isSafeInteger(count)||count<1)throw Error('EXTXYZ 属性 '+name+' 的列数无效。');
          if(['species','symbol','element','symbols'].includes(name))species=width;
          if(['z','atomic_number','numbers'].includes(name))z=width;
          if(['pos','positions','position'].includes(name)&&count===3)pos=width;
          if(name==='id')id=width;
          width+=count;
        }
        if(pos<0 || (species<0 && z<0))throw Error('EXTXYZ 缺少三列 pos 或 species / Z 元素属性。');
        if(id>=0)frame.ids=[];
        sawMap ||= pos!==1 || species!==0 || width!==4;
      }
      if(lattice){
        const v=words(lattice);
        if(v.length!==9)throw Error('EXTXYZ 的 Lattice 需要 9 个数。');
        const vectors=[0,3,6].map(j=>triple(v,j,'EXTXYZ 晶胞'));
        if(vectors.some(row=>row.some(Boolean))){
          if(Math.abs(det(vectors))<1e-12) warnings.push('EXTXYZ 晶胞不完整，保留坐标并停用周期包裹。');
          else frame.vectors=vectors;
        }
      }
      if(pbc){
        const flags=words(pbc);
        if(flags.length!==3 || flags.some(x=>!/^(?:true|false|t|f|0|1)$/i.test(x)))throw Error('EXTXYZ 的 pbc 需要 3 个布尔值。');
        frame.periodic='XYZ'.split('').filter((_,i)=>/^(true|t|1)$/i.test(flags[i])).join('');
      }else if(frame.vectors)frame.periodic='XYZ';
      for(let k=0;k<n;k++){
        const row=words(lines[at++]);
        if(row.length<width)throw Error('XYZ 第 '+at+' 行列数不足，需要 '+width+' 列。');
        const raw=row[species>=0?species:z];
        const name=lookup(o.typeMap,raw)||(/^\d+$/.test(raw)?atoms[Number(raw)]:normalize(raw));
        if(!name)unmapped.add(raw);
        frame.tags.push(name||'X');frame.types.push(raw);if(id>=0)frame.ids.push(row[id]);
        positions.push(triple(row,pos,'XYZ 第 '+at+' 行'));
      }
      // Dropping non-coordinate columns also requires dropping the old Properties map.
      frame.xyz=xyzLines(frame.tags,positions,comment.replace(/\bProperties\s*=\s*["']?[^\s"']+["']?/i,'Properties=species:S:1:pos:R:3'));
      frames.push(frame);
    }
    if(sawMap)warnings.push('按 EXTXYZ 的 Properties 提取元素与坐标。其他属性保留在源文件。');
    if(unmapped.size)warnings.push('未映射的原子标签 '+[...unmapped].slice(0,12).join('、')+' 按 X 显示。可用 typeMap 指定元素。');
    if(frames.some(f=>JSON.stringify(f.vectors)!==JSON.stringify(frames[0].vectors)))warnings.push('晶胞随帧变化，静态晶胞只对应首帧。');
    const result=segmented(extended?'extxyz':'xyz',frames,[...new Set(warnings)]);
    if(result.warnings.some(x=>x.includes('晶胞随帧')))delete result.cell;
    return result;
  }

  function pdb(text,o){
    const frames=[],warnings=[],unknown=new Set();
    let tags=[],positions=[],ids=[],types=[],vectors,model='',alternates=0,seen=new Set();
    function finish(){
      if(!tags.length)return;
      frames.push({tags,ids,types,xyz:xyzLines(tags,positions,'PDB model '+(model||frames.length+1)),vectors,periodic:vectors?'XYZ':''});
      tags=[];positions=[];ids=[];types=[];seen=new Set();
    }
    for(const [i,line] of text.split('\n').entries()){
      const key=line.slice(0,6).trim().toUpperCase();
      if(key==='CRYST1'){
        const dims=[[6,15],[15,24],[24,33],[33,40],[40,47],[47,54]].map(([a,b])=>number(line.slice(a,b),'PDB CRYST1'));
        if(dims.slice(0,3).every(x=>x===1)&&dims.slice(3).every(x=>x===90))warnings.push('PDB 的 1 Å 单位盒按占位信息处理。');
        else vectors=cellVectors(dims);
      } else if(key==='MODEL') {finish();model=line.slice(6).trim();}
      else if(key==='ENDMDL'||key==='END')finish();
      else if(key==='ATOM'||key==='HETATM'){
        const serial=line.slice(6,11).trim(),raw=line.slice(12,16),alt=line.slice(16,17).trim();
        const atomKey=raw+line.slice(17,27);
        if(alt && seen.has(atomKey)){alternates++;continue;}
        seen.add(atomKey);
        const atom=raw.trim(),element=line.slice(76,78).trim();
        const candidate=/^\s|\d/.test(raw[0])?atom.replace(/^\d+/,'').slice(0,1):atom.slice(0,2).trim().replace(/\d+$/,'');
        const name=lookup(o.typeMap,atom)||normalize(element||candidate);
        if(!name)unknown.add(atom);
        tags.push(name||'X');ids.push(serial);types.push(atom);
        positions.push([30,38,46].map(j=>number(line.slice(j,j+8),'PDB 第 '+(i+1)+' 行')));
      }
    }
    finish();
    if(alternates)warnings.push('同一位点的备用构象取首条记录，跳过 '+alternates+' 条重复构象。');
    if(unknown.size)warnings.push('未识别的 PDB 原子名按 X 显示：'+[...unknown].join('、'));
    return segmented('pdb',frames,warnings);
  }

  function poscar(text,o) {
    const lines=text.split('\n'),title=lines[0]||'POSCAR';
    let at=1;
    const read=()=>words((lines[at++]||'').split(/[!#]/)[0]);
    const values=read().map(x=>number(x,'POSCAR 缩放'));
    if(![1,3].includes(values.length) || values.some(x=>x===0) || (values.length===3&&values.some(x=>x<0)))throw Error('POSCAR 缩放应为单个非零值或三个正值。');
    const base=[0,1,2].map(()=>triple(read(),0,'POSCAR 晶胞'));
    const scaling=values[0]<0?Math.cbrt(-values[0]/Math.abs(det(base))):values[0];
    const scale=values.length===3?values:Array(3).fill(scaling);
    const expand=v=>v.map((x,i)=>x*scale[i]);
    const vectors=base.map(expand),warnings=[];
    let names=read(),counts;
    if(names.every(v=>/^\d+$/.test(v))){
      counts=names;names=counts.map((_,i)=>String(i+1));
      warnings.push('缺少元素行，按物种顺序保留类型编号。可通过 typeMap 指定元素。');
    }else counts=read();
    if(!counts.length || counts.length!==names.length||counts.some(v=>!/^\d+$/.test(v)))throw Error('POSCAR 元素名称与原子数列表不匹配。');
    let mode=read()[0]||'';
    if(/^s/i.test(mode)){warnings.push('仅显示坐标，选择性动力学标志保留在原文件。');mode=read()[0]||'';}
    if(!/^[dck]/i.test(mode))throw Error('POSCAR 需要 Direct 或 Cartesian 坐标标记。');
    const direct=/^d/i.test(mode),tags=[],positions=[],types=[];
    for(let j=0;j<names.length;j++){
      const el=lookup(o.typeMap,names[j])||lookup(o.typeMap,j+1)||normalize(names[j]);
      if(!el)warnings.push('类型 '+names[j]+' 按 X 显示。');
      for(let k=0;k<Number(counts[j]);k++){
        const p=triple(read(),0,'POSCAR 原子 '+(positions.length+1));tags.push(el||'X');types.push(names[j]);
        positions.push(direct?cart(p,vectors):expand(p));
      }
    }
    if(!tags.length)throw Error('POSCAR 中未找到原子。');
    return structure('poscar',xyzLines(tags,positions,title),{vectors,periodic:'XYZ',types,warnings,atoms:tags.length,frames:1,
      conversion:direct?'按缩放后的三条晶胞矢量将分数坐标转换为 Å。':'对笛卡尔坐标应用 POSCAR 缩放因子，单位 Å。'});
  }

  // CIF data names are case-insensitive; quoted symmetry expressions may contain spaces.
  function cifTokens(text) {
    const out=[];let block=false;
    for(const line of text.split('\n')){
      if(line.startsWith(';')){if(!block)out.push('?');block=!block;continue;}
      if(block)continue;
      for(let i=0;i<line.length;){
        if(/\s/.test(line[i])){i++;continue;}
        if(line[i]==='#')break;
        if(/['"]/.test(line[i])){
          const quote=line[i++],start=i;
          while(i<line.length&&(line[i]!==quote||(i+1<line.length&&!/\s/.test(line[i+1]))))i++;
          out.push(line.slice(start,i++));continue;
        }
        const start=i;
        while(i<line.length&&!/\s/.test(line[i]))i++;
        out.push(line.slice(start,i));
      }
    }
    return out;
  }
  function symop(expr){
    const chunks=expr.toLowerCase().replace(/\s/g,'').split(',');
    if(chunks.length!==3)throw Error('CIF 对称操作需要三个坐标分量。');
    return chunks.map(chunk=>{
      const terms=chunk.match(/[+-]?[^+-]+/g)||[];
      if(!terms.length||terms.join('')!==chunk)throw Error('CIF 对称操作格式有误。');
      const result=[0,0,0,0];
      for(const term of terms){
        const m=/^([+-]?)(?:(\d+(?:\.\d+)?)(?:\/(\d+))?\*?)?([xyz]?)$/.exec(term);
        if(!m||(!m[2]&&!m[4])||m[3]==='0')throw Error('不支持的 CIF 对称操作 '+expr+'，请先展开晶胞。');
        result[m[4]?'xyz'.indexOf(m[4]):3]+=(m[1]==='-'?-1:1)*Number(m[2]||1)/Number(m[3]||1);
      }
      return result;
    });
  }
  function cif(text,o){
    const tokens=cifTokens(text), scalar=Object.create(null),loops=[],warnings=[];
    const asKey=s=>String(s).toLowerCase().replaceAll('.','_');
    const reserved=t=>/^(?:_|loop_|stop_|data_|save_|global_)/i.test(t);
    let block=null;
    for(let i=0;i<tokens.length;){
      const key=asKey(tokens[i++]);
      if(key.startsWith('data_')){
        if(block!==null){warnings.push('CIF 含多个数据块，当前显示首块。');break;}
        block=key.slice(5);continue;
      }
      if(key==='loop_'){
        const keys=[],rows=[];
        while(i<tokens.length&&tokens[i].startsWith('_'))keys.push(asKey(tokens[i++]));
        if(!keys.length)throw Error('CIF loop_ 缺少列定义。');
        while(i<tokens.length&&!reserved(tokens[i])){
          if(i+keys.length>tokens.length)throw Error('CIF loop_ 末行列数不足。');
          rows.push(tokens.slice(i,i+keys.length));i+=keys.length;
        }
        loops.push({keys,rows});
      }else if(key.startsWith('_')&&i<tokens.length)scalar[key]=tokens[i++];
    }
    const cifNum=(x,where)=>number(x?.replace(/\(\d+\)(?=[eEdD]|$)/,''),where);
    const dimKeys=['length_a','length_b','length_c','angle_alpha','angle_beta','angle_gamma'].map(k=>'_cell_'+k);
    const vectors=dimKeys.every(k=>scalar[k]&&!['.','?'].includes(scalar[k]))?cellVectors(dimKeys.map(k=>cifNum(scalar[k],'CIF 晶胞'))):null;
    const sc=['_space_group_symop_operation_xyz','_symmetry_equiv_pos_as_xyz'];
    const operations=[];
    for(const k of sc) {
      if(scalar[k])operations.push(scalar[k]);
      for(const loop of loops){
        const i=loop.keys.indexOf(k);if(i!==-1)for(const r of loop.rows)operations.push(r[i]);
      }
      if(operations.length)break;
    }
    const site=loops.find(l=>l.keys.includes('_atom_site_fract_x')||l.keys.includes('_atom_site_cartn_x'));
    if(!site?.rows.length)throw Error('CIF 缺少 atom_site 原子坐标表。');
    const index=k=>site.keys.indexOf('_atom_site_'+k);
    const frac=index('fract_x')!==-1;
    if(frac&&!vectors)throw Error('CIF 分数坐标需要完整晶胞长度和角度。');
    const dims=['x','y','z'].map(k=>index((frac?'fract_':'cartn_')+k));
    if(dims.some(i=>i<0))throw Error('CIF 原子坐标必须同时包含 x、y、z。');
    const ops=frac?operations.map(symop):[];
    if(ops.length>384)throw Error('CIF 对称操作过多，请先展开晶胞。');
    if(!ops.length)warnings.push('仅显示 atom_site 记录的位点，未根据空间群名称补齐晶胞。');
    const tags=[],positions=[],types=[],atomIds=[];
    let partial=false,unmapped=false;
    for(const row of site.rows){
      const type=row[index('type_symbol')]||row[index('label')]||row[index('label_atom_id')]||'X';
      const id=row[index('label')]||row[index('id')]||String(atomIds.length+1);
      const el=lookup(o.typeMap,type)||normalize(type.replace(/[0-9+\-].*$/,''));
      if(!el)unmapped=true;
      const p=dims.map(j=>cifNum(row[j],'CIF 原子 '+id));
      const occ=row[index('occupancy')];
      if(occ && occ!=='.'&&occ!=='?' && cifNum(occ,'CIF 占据')!==1)partial=true;
      const images=ops.length?ops.map(matrix=>matrix.map(r=>dot(r,[...p,1]))):[p];
      const unique=[];
      for(const q of images){
        if(unique.some(u=>q.every((x,j)=>Math.abs(x-u[j]-Math.round(x-u[j]))<1e-6)))continue;
        unique.push(q);
        const rp=ops.length>1?q.map(x=>x-Math.floor(x+1e-10)):q;
        tags.push(el||'X');positions.push(frac?cart(rp,vectors):rp);types.push(type);atomIds.push(id);
      }
    }
    if(partial)warnings.push('含部分占据位点，显示所有列出的位置，不生成无序构型。');
    if(unmapped)warnings.push('未识别的 CIF 类型按 X 显示，可通过 typeMap 指定元素。');
    return structure('cif',xyzLines(tags,positions,'CIF '+(block||'')),{vectors,periodic:vectors?'XYZ':'',types,atomIds,warnings,frames:1,atoms:tags.length,
      conversion:frac?'分数坐标乘以晶胞矩阵得到 Å。'+(ops.length>1?'已按文件中 '+ops.length+' 个显式对称操作展开晶胞。':''):'使用 atom_site 的笛卡尔坐标（Å）。'});
  }

  function lammps(text,o){
    const positions=[],atomIds=[],types=[],tags=[],bounds={},masses=new Map(),seen=new Set(),rows=[];
    const warnings=[],unknown=new Set(), lines=text.split('\n');
    let count,style=o.atomStyle?.toLowerCase(),section='',tilt=[0,0,0];
    if(style==='auto')style='';
    for(const [i,line] of lines.entries()){
      const [main,remark='']=line.split('#'),s=main.trim();
      if(!s)continue;
      const w=words(s);
      if(/^\d+\s+atoms$/i.test(s)){count=Number(w[0]);continue;}
      const axis=/\s([xyz])lo\s+\1hi$/i.exec(s);
      if(axis){bounds[axis[1].toLowerCase()]=[number(w[0],'LAMMPS 盒下界'),number(w[1],'LAMMPS 盒上界')];continue;}
      if(/\sxy\s+xz\s+yz$/i.test(s)){tilt=triple(w,0,'LAMMPS 倾斜因子');continue;}
      if(/^[a-z]/i.test(s)){section=s.toLowerCase();if(section==='atoms'&&!style)style=words(remark)[0]?.toLowerCase()||'';continue;}
      if(section==='masses'){
        const element=normalize(words(remark)[0]);
        if(element)masses.set(w[0],element);
      }else if(section==='atoms')rows.push([w,i+1]);
    }
    if(!rows.length)throw Error('LAMMPS DATA 缺少 Atoms 段或坐标。');
    if(count!==undefined && count!==rows.length)throw Error('LAMMPS 声明 '+count+' 个原子，实际读取 '+rows.length+' 行。');
    if(!style){
      style=({5:'atomic',6:'charge',7:'full',8:'atomic',9:'charge',10:'full'})[rows[0][0].length];
      warnings.push('Atoms 未标明样式，按列数作为 '+(style||'未知')+' 读取。若实际格式不同，请指定 atomStyle。');
    }
    if(!['atomic','charge','full'].includes(style))throw Error('暂不支持 LAMMPS 的 '+style+' 样式。可选择 atomic、charge 或 full。');
    const offset={atomic:2,charge:3,full:4}[style];
    for(const [row,line] of rows){
      if(![offset+3,offset+6].includes(row.length))throw Error('LAMMPS 第 '+line+' 行与 '+style+' 的列数不符。');
      const type=row[style==='full'?2:1],id=row[0];
      if(!/^[1-9]\d*$/.test(id)||seen.has(id))throw Error('LAMMPS 原子编号无效或重复：'+id+'。');
      seen.add(id);
      const symbol=lookup(o.typeMap,type)||masses.get(type);
      if(!symbol)unknown.add(type);
      const xyz=triple(row,offset,'LAMMPS 第 '+line+' 行');
      tags.push(symbol||'X');positions.push(xyz);types.push(type);atomIds.push(id);
    }
    if(unknown.size)warnings.push('缺少类型 '+[...unknown].join('、')+' 的元素映射，按 X 显示。可提供 typeMap 或在 Masses 行尾注明元素。');
    let vectors,origin;
    if(['x','y','z'].every(d=>bounds[d])){
      origin=['x','y','z'].map(d=>bounds[d][0]);const sizes=['x','y','z'].map(d=>bounds[d][1]-bounds[d][0]);
      if(sizes.some(n=>n<=0))throw Error('LAMMPS 晶胞上界须大于下界。');
      vectors=asVectors(sizes);vectors[1][0]=tilt[0];vectors[2][0]=tilt[1];vectors[2][1]=tilt[2];
    }
    warnings.push('LAMMPS DATA 通常不含 units 和 boundary。请确认长度单位为 Å，默认关闭周期包裹。');
    return structure('lammps',xyzLines(tags,positions,'LAMMPS '+style),{vectors,origin,periodic:'',units:'输入长度单位（待确认）',types,atomIds,warnings,atomStyle:style,frames:1,atoms:tags.length,
      conversion:'保留原子编号、原文件顺序与原始笛卡尔坐标，不按 image flags 展开。'});
  }

  const separators={whitespace:'whitespace',space:'whitespace',' ':'whitespace',tab:'\t','\\t':'\t',comma:',',semicolon:';',pipe:'|'};
  function splitRow(line,sep){
    if(sep==='whitespace'&&!line.includes('"'))return words(line);
    let field='',quote=false;
    const row=[];
    for(let j=0;j<line.length;j++){
      const c=line[j];
      if(c==='"'){
        if(quote&&line[j+1]==='"'){field+='"';j++;}else quote=!quote;
      }else if(!quote && (sep==='whitespace'?/\s/.test(c):c===sep)){
        if(sep!=='whitespace'||field.length)row.push(field.trim());field='';
      }else field+=c;
    }
    if(quote)throw Error('表格引号未闭合，请检查原文。');
    if(sep!=='whitespace'||field.length)row.push(field.trim());
    return row;
  }
  function table(text,o){
    let fields,comment='',delimiter=o.delimiter||'auto',header=o.header;
    const lines=[],warnings=[];
    const prefix=o.comment??'#';
    let pending='',openQuote=false;
    for(const line of text.split('\n')){
      const trimmed=line.trim();
      if(!openQuote){
        if(!trimmed)continue;
        if(/^#!\s*FIELDS\s+/i.test(trimmed)){
          const names=words(trimmed.replace(/^#!\s*FIELDS\s+/i,''));
          if(fields && fields.join('\t')!==names.join('\t'))throw Error('表格中途改变了 FIELDS 列定义，请按段分别打开。');
          fields=names;continue;
        }
        if(trimmed.startsWith('#!'))continue;
        if(prefix && trimmed.startsWith(prefix)){
          if(!lines.length)comment=trimmed.slice(prefix.length).trim();
          continue;
        }
        if(trimmed.startsWith('//'))continue;
      }
      for(const c of line)if(c==='"')openQuote=!openQuote;
      pending+=(pending?'\n':'')+line;
      if(!openQuote){lines.push(pending);pending='';}
    }
    if(openQuote)throw Error('表格中有未闭合的双引号。');
    if(!lines.length)throw Error('表格没有数据行。');
    if(delimiter==='auto'){
      const sample=lines.slice(0,10);
      let best=-1;delimiter='whitespace';
      for(const sep of ['\t',',',';','|','whitespace']){
        const widths=sample.map(row=>splitRow(row,sep).length);
        const most=widths.filter(n=>n===widths[0]).length;
        const score=widths[0]>1?most/sample.length*100+Math.min(widths[0],32)/100:-1;
        if(score>best){best=score;delimiter=sep;}
      }
    }else delimiter=Object.hasOwn(separators,delimiter)?separators[delimiter]:delimiter;
    if(delimiter!=='whitespace'&&delimiter.length!==1)throw Error('请选择一个分隔字符。');
    const rows=lines.map(row=>splitRow(row,delimiter)),first=rows[0];
    const isNum=x=>Number.isFinite(numeric(x));
    if(header==='true')header=true;if(header==='false')header=false;
    if(typeof header!=='boolean'){
      const subsequent=rows.slice(1,15);
      header=Boolean(!fields && !first.some(isNum) && subsequent.some(r=>r.some(isNum)));
    }
    const keys=header?rows.shift():fields;
    if(!rows.length)throw Error('只有表头，没有数据行；无表头文件可关闭表头选项。');
    const width=rows.reduce((max,r)=>Math.max(max,r.length),0);
    if(!width)throw Error('没有识别到数据列。');
    let labels=keys||[];
    if(!labels.length&&comment){
      const candidates=splitRow(comment,delimiter);
      if(candidates.length===width&&!candidates.some(isNum))labels=candidates;
    }
    if(Array.isArray(o.columns))labels=o.columns;
    let ragged=0;
    const used=new Set(),columns=Array.from({length:width},(_,i)=>{
      const raw=String(labels[i]||'').trim()||'列 '+(i+1);
      let name=raw,j=2;while(used.has(name))name=raw+' ('+(j++)+')';
      used.add(name);return name;
    });
    const numericColumns=new Set();
    for(const r of rows){
      if(r.length!==width)ragged++;
      for(let i=0;i<width;i++){
        const raw=r[i];
        if(raw===undefined||raw===''){r[i]=null;continue;}
        const num=numeric(raw);
        if(Number.isFinite(num)){r[i]=num;numericColumns.add(i);}
      }
    }
    if(ragged)warnings.push('有 '+ragged+' 行列数不齐，空位保留为缺失值。请核对分隔符。');
    if(!numericColumns.size)warnings.push('未识别到可作图的数值列，请确认文件格式、表头和分隔符。');
    return {kind:'table',columns,rows,format:'table',delimiter,header,warnings,numericColumns:[...numericColumns].sort((a,b)=>a-b)};
  }
  function series(data,xCol,yCol) {
    if(data?.kind!=='table')throw Error('请选择表格数据。');
    const col=v=>typeof v==='string'&&data.columns.includes(v)?data.columns.indexOf(v):Number(v);
    const x=col(xCol),y=col(yCol),n=data.columns.length;
    if(!Number.isInteger(x)||!Number.isInteger(y)||x< -1||y<0||x>=n||y>=n)throw Error('横纵轴列号超出表格范围。');
    const result=[];
    data.rows.forEach((r,i)=>{
      const a=x===-1?i+1:numeric(r[x]),b=numeric(r[y]);
      if(Number.isFinite(a)&&Number.isFinite(b))result.push({x:a,y:b});
    });
    return result;
  }
  function detect(text,o={}){
    const requested=String(o.format||'auto').toLowerCase();
    if(requested!=='auto'){
      if(['csv','tsv','txt','dat','data','colvar','hills'].includes(requested))return 'table';
      if(['lammps-data','lammpsdata'].includes(requested))return 'lammps';
      if(requested==='vasp'||requested==='contcar')return 'poscar';
      return requested;
    }
    const name=String(o.name||'').split(/[\\/]/).pop().toLowerCase(),ext=name.split('.').pop();
    const head=text.slice(0,131072).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    if(/^\s*Atoms\s*(?:#.*)?$/im.test(head)&&(/^\s*\d+\s+atoms\s*$/im.test(head)||/^[ \t]*Masses[ \t]*$/im.test(head)))return 'lammps';
    if(/^\s*\d+\s+atoms\s*$/im.test(head)&&/\s+xlo\s+xhi\s*$/im.test(head))return 'lammps';
    if(/^(?:ATOM  |HETATM|CRYST1)/m.test(head)||['pdb','ent'].includes(ext))return 'pdb';
    if(/^\s*_atom_site[_.]/im.test(head)||['cif','mcif'].includes(ext))return 'cif';
    if(['poscar','contcar','vasp'].includes(ext)||/^(poscar|contcar)(?:\.|$)/.test(name))return 'poscar';
    if(['xyz','extxyz'].includes(ext))return ext;
    const first=head.trimStart().split('\n',10);
    if(/^\s*\d+\s*$/.test(first[0]) && (/\bProperties\s*=/i.test(first[1])||/^\s*(?:[a-z]{1,3}|\d+)\s+[-+.\d]+\S*\s+[-+.\d]+\S*\s+[-+.\d]+\S*/i.test(first[2])))return /\bProperties\s*=/i.test(first[1])?'extxyz':'xyz';
    if(first.length>=8 && Number.isFinite(numeric(first[1])) && first.slice(2,5).every(l=>words(l).length===3&&words(l).every(v=>Number.isFinite(numeric(v)))) && first.slice(6,9).some(l=>/^\s*(?:direct|cartesian)\b/i.test(l)))return 'poscar';
    return 'table';
  }
  function read(text,options={}){
    if(typeof text!=='string'||!text.trim())throw Error('请选择非空文本数据。');
    if(text.slice(0,4096).includes('\0'))throw Error('检测到二进制或非 UTF-8 数据，请选择对应读取器。');
    text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    const o=typeof options==='string'?{name:options}:options;
    const format=detect(text,o),readers={xyz,extxyz:xyz,pdb,cif,poscar,lammps,table};
    if(!Object.hasOwn(readers,format))throw Error('没有该格式的读取器：'+format);
    return readers[format](text,o);
  }
  return {read,series,detect};
});

