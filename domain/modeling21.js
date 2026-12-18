// SPDX-License-Identifier: GPL-2.0-or-later
// The editor, local agent and the MCP adapter share this model and tool schema.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./imports.js'),require('./structure-setup.js'),require('./structure-input.js'),require('./inputs.js'));
  else root.CPModeling21=factory(root.CPData,root.StructureSetup,root.StructureInput,root.CPInputs);
})(globalThis,(Data,Setup,Builder,Inputs)=>{
  'use strict';
  const names='H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og D T'.split(' ');
  const valid=new Set(names), limit=100000, formats=['xyz','extxyz','cif','poscar','pdb','lammps','inp','xsf','gro','mol','sdf','mol2','dump','json'];
  const str={type:'string'}, num={type:'number'}, bool={type:'boolean'}, integer={type:'integer',minimum:1};
  const options=(...values)=>({type:'string',enum:values});
  const trio=items=>({type:'array',items,minItems:3,maxItems:3}), vec=trio(num), cell=trio(vec), periodic=trio(bool);
  const ids={type:'array',items:integer,minItems:1,uniqueItems:true,description:'1-based atom indices in the current model version.'};
  const atoms={type:'array',minItems:1,maxItems:limit,items:{type:'object',properties:{element:str,x:num,y:num,z:num,kind:str,group:str,fixed:bool,fixedAxes:options('X','Y','Z','XY','XZ','YZ','XYZ')},required:['element','x','y','z'],additionalProperties:false}};
  const version={...integer,description:'Expected model version. Reject the edit if it has changed.'};
  const display={type:'boolean',description:'Open in the modeling workspace. Defaults to true for changes.'};
  const scaleOptions=options('angstrom','bohr','nm','fractional');
  const getSchema={version,includeAtoms:bool,offset:{type:'integer',minimum:0},limit:integer};
  const tool=(suffix,description,properties,required=[],read=false)=>({name:'studio_structure_'+suffix,description,
    inputSchema:{type:'object',properties,required,additionalProperties:false},annotations:{readOnlyHint:read,destructiveHint:false,openWorldHint:false}});
  const tools=[
    tool('create','Create and show a new editable structure from arbitrary element symbols and finite Cartesian coordinates in Å, or fractional coordinates with a cell. Cell vectors are the rows A, B, C in the chosen length unit. Previous model remains in history. This does not run a calculation.',{atoms,name:str,unit:scaleOptions,cell,periodic,display,version},['atoms']),
    tool('get','Read model, current version, selection, cell and atomic coordinates (Å). Read pages using zero-based offset, limit. Atom identifiers in operations start at 1.',getSchema,[],true),
    tool('edit','Edit model using 1-based indices. translate/copy: vector. rotate: axis, degrees, optional pivot. set: one atom and vector. replace: element. append: atoms with optional vector offset. repeat: counts. cell: lattice vectors, periodic, optional scaleAtoms. slab: Miller indices, layers, vacuum Å. adsorb: indices for site, atoms for fragment, height, optional anchor and axis. interface: upper layer atoms and cell, height, optional in-plane vector, vacuum, scaleAtoms to strain upper lattice. pack: atoms, count, minDistance and seed. bond: two indices, order 1–3 or 0 to hide the inferred bond. draw: append one atom and bond it to anchor. geometry: 2–4 ordered indices, value in Å or degrees. saturate: add hydrogens to neutral C/N/O/Si using explicit bond orders and unambiguous single bonds. Omitting indices targets the entire model. relax: remove severe overlaps by translating inferred fragments, not energy minimization. Preview either with studio_structure_check first. group/fix: group or fixed, optional fixedAxes for fractional directions. wrap and center require a cell. Selection defaults to all for translate, wrap and rotate only.',
      {action:options('translate','rotate','copy','set','replace','delete','append','repeat','cell','center','wrap','fix','group','rename','slab','pack','adsorb','interface','geometry','saturate','relax','draw','bond'),order:{type:'integer',minimum:0,maximum:3},value:num,indices:ids,anchor:integer,height:num,vector:vec,pivot:vec,axis:vec,degrees:num,element:str,atoms,counts:trio(integer),cell,periodic,scaleAtoms:bool,group:str,fixed:bool,fixedAxes:options('X','Y','Z','XY','XZ','YZ','XYZ'),name:str,miller:trio({type:'integer'}),layers:integer,vacuum:num,count:integer,seed:integer,minDistance:num,version,display},['action']),
    tool('import','Load a model from structured file TEXT or copy the current physical frame without changing a monitored calculation. Specify source=current for the latter. If reordered, atomOrder maps each current row to its 1-based submitted index. LAMMPS requires explicit length unit and typeMap when symbols are unavailable.',{text:str,name:str,source:options('text','current'),format:options('auto',...formats),unit:options('angstrom','bohr','nm'),frame:integer,atomOrder:ids,typeMap:{type:'object',additionalProperties:str},atomStyle:options('atomic','charge','full'),display,version}),
    tool('export','Serialize the current model to text, returning format, name, text, atom order and data-loss notes. This does not save to disk. JSON retains model metadata.',{format:options(...formats),indices:ids,version,runType:options('ENERGY','ENERGY_FORCE','GEO_OPT','CELL_OPT','MD')},['format'],true),
    tool('history','Undo or redo modeling, or restore a retained model version. Does not modify the source or a live job.',{action:options('undo','redo','restore'),targetVersion:integer,version,display},['action']),
    tool('check','Inspect geometry and short contacts. Supply 2, 3 or 4 ordered 1-based indices to measure distance, angle or signed torsion. Threshold is in Å. Use preview=saturate or relax for a non-mutating summary of proposed changes.',{indices:ids,threshold:num,preview:options('saturate','relax'),minDistance:num,version},[],true),
    tool('draft','Generate a native input from the current model without starting any job. apply=true opens it as an editable calculation draft unless the user has unsaved changes.',{version,project:str,apply:bool,runType:options('ENERGY','ENERGY_FORCE','GEO_OPT','CELL_OPT','MD')}),
  ];
  const axes=options('X','Y','Z','XY','XZ','YZ','XYZ');
  const arrayOf=(items,maxItems=100)=>({type:'array',items,minItems:1,maxItems});
  const range={type:'array',items:num,minItems:2,maxItems:2};
  const rule={type:'object',additionalProperties:false,properties:{
    element:str,kind:str,group:str,layer:integer,tolerance:num,z:range,around:integer,cutoff:num,coordination:{type:'integer',minimum:0},
    neighbor:str,connected:integer
  }};
  const fillPart={type:'object',additionalProperties:false,properties:{atoms,template:str,element:str,count:integer,density:num,mass:num}};
  const computation={runtime:options('python','wsl'),version,display};
  const modernTools=[
    tool('rules','Query atoms by combined element/KIND/group, 1-based layer from bottom, z range (Å), distance around atom, coordination with optional neighbor and cutoff (Å), or covalent connectivity to an atom. Save a named frame-dependent rule with operation=save. source=current evaluates the actual loaded frame. operation=series recomputes membership for each trajectory frame and returns count extrema, changes and paged counts.',{
      operation:options('select','save','get','evaluate','series','color','fix'),first:integer,last:integer,stride:integer,offset:{type:'integer',minimum:0},limit:integer,rule,name:str,source:options('model','current'),color:str,fixedAxes:axes,version,display}),
    tool('candidates','Generate vacancy, substitution or adsorption candidates from 1-based indices or sites. Without indices use top-layer atoms. Heights in Å and rotations in degrees. Preview, accept, export or send a subset to the workflow. Candidate IDs are 1-based and local to the current model revision.',{
      action:options('generate','list','accept','export','batch','discard'),type:options('vacancy','replace','adsorb'),indices:ids,sites:arrayOf(ids),siteType:options('top','bridge','hollow'),neighborCutoff:num,
      element:str,atoms,heights:arrayOf(num),angles:arrayOf(num),anchor:integer,axis:vec,selected:ids,index:integer,runType:options('GEO_OPT','ENERGY','MD','CELL_OPT'),version,display},['action']),
    tool('fill','Pack a mixture. For each component use atoms or template (h2o, ch4, nh3, etc.) or element for an ion site, and either count or partial mass density (g/cm³). Optional molar mass in g/mol. Region and exclusion are fractional C-axis intervals, distance in Å. Ion charge is configured in the calculation.',{
      components:arrayOf(fillPart,16),region:range,exclude:range,minDistance:num,seed:integer,version,display},['components']),
    tool('optimize','Preview energy minimization using local Python, never submitting a job. MMFF94/UFF require an isolated molecule with explicit H, specified net charge and verified topology. Supply 1-based [i,j,order] bonds or explicitly allow bond perception. EMT supports selected metals. Accept the preview by its token or cancel the running preview.',{
      action:options('detect','preview','accept','discard','cancel','status'),method:options('MMFF94','UFF','EMT'),charge:{type:'integer'},perceive:bool,bonds:arrayOf(trio(integer),10000),steps:integer,fmax:num,token:str,...computation},['action']),
    tool('crystal','Local spglib crystallography for fully periodic structures. Inspect symmetry, equivalent sites and Wyckoff labels or preview primitive/conventional cells. Expand an ordered CIF with ASE. Accept by token to create a revision.',{
      action:options('detect','symmetry','primitive','conventional','expand','accept','discard','cancel','status'),tolerance:num,token:str,text:str,name:str,...computation},['action']),
  ];
  for(const spec of modernTools.slice(-2))spec.annotations.openWorldHint=true;
  tools.push(...modernTools);
  const err=s=>{throw Error(s);};
  const n=(v,what='坐标')=>typeof v==='number'&&Number.isFinite(v)?v:err(what+'需要有限数值。');
  const positive=(v,what='参数')=>Number.isSafeInteger(v)&&v>0?v:err(what+'需要正整数。');
  const bounded=count=>count>limit?err('单个编辑模型最多 '+limit+' 个原子。'):count;
  const triple=(v,label='坐标')=>Array.isArray(v)&&v.length===3?v.map(k=>n(k,label)):err(label+'需要三个分量。');
  const text=(v,def='')=>String(v??def).replace(/[\x00-\x1f]/g,' ').trim().slice(0,100);
  const scale=(v,s)=>v.map(x=>x*s),dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
  const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
  const norm=v=>Math.hypot(...v);
  const unit=v=>norm(v)>1e-12?scale(v,1/norm(v)):err('几何方向未定义。');
  const det=([a,b,c])=>dot(a,cross(b,c));
  const dual=([a,b,c])=>[cross(b,c),cross(c,a),cross(a,b)].map(v=>scale(v,1/dot(a,cross(b,c))));
  const frac=(p,recip)=>recip.map(v=>dot(p,v));
  const cart=(p,c)=>c[0].map((_,j)=>p[0]*c[0][j]+p[1]*c[1][j]+p[2]*c[2][j]);
  const pos=a=>[a.x,a.y,a.z], at=(a,[x,y,z])=>({...a,x,y,z});
  const centroid=points=>scale(points.reduce(add,[0,0,0]),1/points.length);
  const wrap=x=>x-Math.floor(x+1e-11);
  const rotate=(v,axis,rad)=>add(add(scale(v,Math.cos(rad)),scale(cross(axis,v),Math.sin(rad))),scale(axis,dot(axis,v)*(1-Math.cos(rad))));
  const labelPbc=p=>['X','Y','Z'].filter((_,i)=>p[i]).join('')||'NONE';
  function element(value){
    const raw=text(value),symbol=raw.slice(0,1).toUpperCase()+raw.slice(1).toLowerCase();
    if(!valid.has(symbol))err('无效元素符号 “'+raw+'”。');
    return symbol;
  }
  function lattice(v,s=1){
    if(v==null)return null;
    if(!Array.isArray(v)||v.length!==3)err('晶胞需要 A、B、C 三个矢量。');
    const out=v.map(row=>scale(triple(row,'晶胞矢量'),s)),volume=det(out);
    if(!Number.isFinite(volume)||volume<=1e-10)err('请选择体积为正的右手晶胞。');
    return out;
  }
  function normalize(a){
    const el=element(a?.element),v=triple(pos(a),'原子坐标');
    const result=at({element:el},v);
    if(a.kind){if(!/^[A-Za-z][\w-]*$/.test(a.kind))err('无效 KIND 名称。');result.kind=a.kind;}
    if(a.group)result.group=text(a.group);
    if(a.fixed||a.fixedAxes)result.fixed=true;
    if(a.fixedAxes&&validAxes(a.fixedAxes)!=='XYZ')result.fixedAxes=a.fixedAxes;
    return result;
  }
  // Sparse overrides on the geometric bond preview. 1-based atom IDs match the
  // model, history and JSON representation. Order zero suppresses auto-bonding.
  function bondList(rows,count){
    if(!Array.isArray(rows)||rows.length>400000)err('键记录数量无效。');
    const pairs=new Map();
    for(const record of rows){
      if(!Array.isArray(record)||record.length!==3)err('每条键记录需要两个原子编号和键级。');
      let [a,b,order]=record;
      if(a>b)[a,b]=[b,a];
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||a===b||b>count)err('请选择两个不同的有效原子。');
      if(!Number.isInteger(order)||order<0||order>3)err('键级应为 1、2、3，删除键用 0。');
      pairs.set(a+':'+b,[a,b,order]);
    }
    return [...pairs.values()];
  }
  function remapBonds(m,original,offset=0){
    if(!m.bondEdits?.length)return [];
    const ids=new Map(original.map((i,j)=>[i+1,j+1+offset]));
    return m.bondEdits.filter(([a,b])=>ids.has(a)&&ids.has(b)).map(([a,b,o])=>[ids.get(a),ids.get(b),o]);
  }
  function tileBonds(m,copies){
    if(!m.bondEdits?.length)return {};
    if(m.bondEdits.length*copies>400000)err('复制后的键记录过多，请减少复制倍数。');
    const bondEdits=[];
    for(let k=0;k<copies;k++){
      const shift=k*m.atoms.length;
      for(const [a,b,o] of m.bondEdits)bondEdits.push([a+shift,b+shift,o]);
    }
    return {bondEdits};
  }
  function create(input){
    if(!Array.isArray(input?.atoms)||!input.atoms.length)err('至少需要一个原子。');
    bounded(input.atoms.length);
    const factor={angstrom:1,bohr:0.529177210903,nm:10,fractional:1}[input.unit||'angstrom'];
    if(!Number.isFinite(factor))err('未识别的坐标单位。');
    const cell=lattice(input.cell,factor),periodic=input.periodic??[!!cell,!!cell,!!cell];
    if(!Array.isArray(periodic)||periodic.length!==3||periodic.some(v=>typeof v!=='boolean'))err('周期方向需要三个布尔值。');
    if(!cell&&(periodic.some(Boolean)||input.unit==='fractional'))err('周期边界和分数坐标需要晶胞。');
    const kinds=new Map();
    const atoms=input.atoms.map(a=>{
      const b=normalize(a),key=b.kind||b.element;
      if(kinds.has(key)&&kinds.get(key)!==b.element)err('同一 KIND 不能代表不同元素。');
      kinds.set(key,b.element);
      return at(b,triple(input.unit==='fractional'?cart(pos(b),cell):scale(pos(b),factor)));
    });
    const model={name:text(input.name)||'Model',atoms,cell,periodic:[...periodic]};
    if(input.bondEdits!=null){
      const edits=bondList(input.bondEdits,atoms.length);
      if(edits.length)model.bondEdits=edits;
    }
    if(input.parentVersion)model.parentVersion=positive(input.parentVersion);
    if(input.frameSource)model.frameSource={...input.frameSource};
    if(input.rules&&typeof input.rules==='object'&&!Array.isArray(input.rules))model.rules=structuredClone(input.rules);
    if(input.packing?.components&&Array.isArray(input.packing.components)&&Number.isFinite(input.packing.volume))model.packing=structuredClone(input.packing);
    return model;
  }
  function indices(m,list,all=false){
    if(list==null&&all)return m.atoms.map((_,i)=>i);
    if(!Array.isArray(list)||!list.length||new Set(list).size!==list.length)err('请选择原子，编号不可重复。');
    return list.map(i=>positive(i,'原子编号')<=m.atoms.length?i-1:err('原子编号超出模型范围。'));
  }
  function repeat(m,counts){
    if(!m.cell)err('扩胞需要晶胞。');
    const [a,b,c]=triple(counts,'扩胞倍数').map(v=>positive(v,'扩胞倍数'));
    bounded(m.atoms.length*a*b*c);
    const atoms=[];
    for(let k=0;k<c;k++)for(let j=0;j<b;j++)for(let i=0;i<a;i++){
      const d=cart([i,j,k],m.cell);
      for(const atom of m.atoms)atoms.push(at(atom,add(pos(atom),d)));
    }
    return {...m,...tileBonds(m,a*b*c),atoms,cell:m.cell.map((r,i)=>scale(r,counts[i]))};
  }
  // Integer change of basis with det=1. Two columns lie in (hkl); the
  // third traverses one family spacing. Preserve absolute in-plane registry.
  function bezout(a,b){
    const x=Math.abs(a),y=Math.abs(b);
    if(!y)return [x,Math.sign(a),0];
    const [d,s,t]=bezout(y,x%y);
    return [d,t*Math.sign(a),(s-Math.floor(x/y)*t)*Math.sign(b)];
  }
  function slab(m,{miller,layers=1,vacuum=10}){
    if(!m.cell)err('切面需要晶胞。');
    const hkl=triple(miller,'晶面指数');
    if(hkl.some(v=>!Number.isSafeInteger(v)||Math.abs(v)>999)||!hkl.some(Boolean))err('请填写非零整数晶面指数。');
    if(n(vacuum)<0)err('真空层不可为负。');
    positive(layers,'层数');bounded(m.atoms.length*layers);
    const [h,k,l]=hkl,[g,x,y]=bezout(h,k),[d,s,t]=bezout(g,l);
    let rows=g?[[k/g,-h/g,0],[x*l/d,y*l/d,-g/d],[x*s,y*s,t]]:[[1,0,0],[0,Math.sign(l),0],[0,0,Math.sign(l)]];
    const basis=rows.map(r=>cart(r,m.cell));
    // Reduce the in-plane lattice without changing its oriented area.
    for(let q=0;q<60;q++){
      if(norm(basis[0])>norm(basis[1]))[basis[0],basis[1]]=[basis[1],scale(basis[0],-1)];
      const j=Math.round(dot(basis[0],basis[1])/dot(basis[0],basis[0]));
      if(!j)break;
      basis[1]=sub(basis[1],scale(basis[0],j));
    }
    const z=unit(cross(basis[0],basis[1])),ex=unit(basis[0]),rot=[ex,cross(z,ex),z],r=dual(basis);
    const thickness=dot(z,basis[2])*layers,cell=[...basis.slice(0,2).map(v=>frac(v,rot)),[0,0,thickness+vacuum]],inv=dual(cell);
    const atoms=[];
    for(let i=0;i<layers;i++)for(const atom of m.atoms){
      const uvw=frac(pos(atom),r).map(wrap);
      uvw[2]+=i;
      const out=frac(cart(uvw,basis),rot);
      out[2]+=vacuum/2;
      const q=frac(out,inv);q[0]=wrap(q[0]);q[1]=wrap(q[1]);
      atoms.push(at(atom,cart(q,cell)));
    }
    return {...m,...tileBonds(m,layers),atoms,cell,periodic:[true,true,false]};
  }
  // For a vector shorter than r its fractional component i cannot exceed
  // r * |reciprocal_i|. This also bounds image enumeration in skew cells.
  function images(bounds,fn){
    const size=bounds.reduce((v,[a,b])=>v*(b-a+1),1);
    if(size>4096)err('晶胞过小或倾斜度过高，请减小距离阈值或约化晶胞。');
    for(let a=bounds[0][0];a<=bounds[0][1];a++)for(let b=bounds[1][0];b<=bounds[1][1];b++)for(let c=bounds[2][0];c<=bounds[2][1];c++)fn([a,b,c]);
  }
  function minimum(m,v){
    if(!m.cell||!m.periodic.some(Boolean))return v;
    const r=dual(m.cell),s=frac(v,r);
    let best=sub(v,cart(s.map((x,i)=>m.periodic[i]?Math.round(x):0),m.cell));
    const length=norm(best);
    images(s.map((x,i)=>{
      const d=norm(r[i])*length+1e-9;
      return m.periodic[i]?[Math.ceil(x-d),Math.floor(x+d)]:[0,0];
    }),shift=>{
      const trial=sub(v,cart(shift,m.cell));
      if(norm(trial)<norm(best))best=trial;
    });
    return best;
  }
  function measure(m,ids){
    const p=indices(m,ids).map(i=>pos(m.atoms[i])),sep=(j,i)=>minimum(m,sub(p[j],p[i]));
    if(p.length===2)return {property:'distance',value:norm(sep(0,1)),unit:'Å'};
    if(p.length===3)return {property:'angle',value:Math.acos(Math.max(-1,Math.min(1,dot(unit(sep(0,1)),unit(sep(2,1))))))*180/Math.PI,unit:'°'};
    if(p.length!==4)err('测量需要 2 至 4 个有序原子编号。');
    const axis=unit(sep(2,1)),a=unit(cross(axis,sep(0,1))),b=unit(cross(axis,sep(3,2)));
    return {property:'dihedral',value:Math.atan2(dot(axis,cross(a,b)),dot(a,b))*180/Math.PI,unit:'°'};
  }
  function spatial(m,cutoff){
    if(!(n(cutoff)>0))err('距离阈值必须大于零。');
    const grid=new Map(),r=m.cell&&m.periodic.some(Boolean)?dual(m.cell):null;
    let registered=0;
    const coord=v=>v.map(x=>Math.floor(x/cutoff)),key=(i,j,k)=>i+','+j+','+k;
    const wrapped=v=>r?frac(v,r).map((x,i)=>m.periodic[i]?wrap(x):x):v;
    function insert(atom,i){
      const f=wrapped(pos(atom));
      const register=p=>{
        if(++registered>2000000)err('晶胞过小，周期镜像过多，请检查晶胞和坐标单位。');
        const id=key(...coord(p));if(!grid.has(id))grid.set(id,[]);
        grid.get(id).push({p,i});
      };
      if(!r)return register(f);
      images(f.map((x,j)=>{
        const bound=norm(r[j])*cutoff;
        return m.periodic[j]?[Math.ceil(-bound-x),Math.floor(1+bound-x)]:[0,0];
      }),offset=>register(cart(add(f,offset),m.cell)));
    }
    function nearby(atom,cb){
      const p=r?cart(wrapped(pos(atom)),m.cell):pos(atom),[x,y,z]=coord(p);
      for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++){
        for(const q of grid.get(key(i,j,k))||[]){
          const d=norm(sub(p,q.p));
          if(d<cutoff&&cb(q.i,d,sub(q.p,p)))return true;
        }
      }
      return false;
    }
    return {insert,nearby};
  }
  function check(m,{threshold=.55,indices:ids,preview,minDistance}={}){
    if(preview){
      if(!['saturate','relax'].includes(preview))err('未知建模预览操作。');
      const proposal=edit(m,{action:preview,indices:ids,minDistance});
      const sample=[];
      let moved=0,maxShift=0;
      for(const [i,a] of proposal.atoms.entries()){
        const before=m.atoms[i],shift=before?norm(sub(pos(a),pos(before))):0;
        if(before&&shift<1e-9)continue;
        if(before)moved++;
        maxShift=Math.max(maxShift,shift);
        if(sample.length<12)sample.push({index:i+1,element:a.element,position:pos(a),shift});
      }
      return {preview,added:proposal.atoms.length-m.atoms.length,moved,maxShift,unit:'Å',sample};
    }
    const contacts=[],grid=spatial(m,threshold);
    let shortPairs=0,truncated=false;
    for(const [i,a] of m.atoms.entries()){
      const seen=new Map();
      grid.nearby(a,(j,d)=>{seen.set(j,Math.min(d,seen.get(j)??Infinity));return seen.size>=300;});
      for(const [j,d] of seen){
        shortPairs++;
        if(contacts.length<300)contacts.push({indices:[j+1,i+1],distance:d});
      }
      if(shortPairs>=300){truncated=true;break;}
      grid.insert(a,i);
    }
    return {threshold,unit:'Å',shortPairs,contacts,truncated,volume:m.cell?det(m.cell):null,measurement:ids?measure(m,ids):null};
  }
  function pack(m,args){
    if(!m.cell)err('填充分子需要晶胞。');
    const count=positive(args.count,'填充数量'),fragment=create({atoms:args.atoms}).atoms;
    bounded(m.atoms.length+fragment.length*count);
    const cutoff=args.minDistance??1.6,grid=spatial(m,cutoff),atoms=m.atoms.slice();
    let state=positive(args.seed??1,'随机种子')>>>0;
    const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    const center=centroid(fragment.map(pos)),r=dual(m.cell);
    atoms.forEach(grid.insert);
    let made=0;
    for(let trial=0;trial<Math.min(100000,Math.max(200,count*80))&&made<count;trial++){
      const [lo,hi]=args.region||[0,1];
      const target=cart([random(),random(),lo+(hi-lo)*random()],m.cell);
      const a=random()*Math.PI*2,b=Math.acos(2*random()-1),c=random()*Math.PI*2;
      const next=fragment.map(atom=>{
        const p=rotate(rotate(rotate(sub(pos(atom),center),[0,0,1],a),[0,1,0],b),[0,0,1],c);
        return at(atom,add(target,p));
      });
      if(next.some(atom=>{
        const p=frac(pos(atom),r),z=m.periodic[2]?wrap(p[2]):p[2];
        return p.some((x,i)=>!m.periodic[i]&&(x<0||x>1))||z<lo||z>hi||
          (args.exclude&&z>=args.exclude[0]&&z<=args.exclude[1])||grid.nearby(atom,()=>true);
      }))continue;
      for(const atom of next){grid.insert(atom,atoms.length);atoms.push(atom);}
      made++;
    }
    if(made!==count)err('指定间距下只容纳了 '+made+' 组，未修改模型。请调整数量或晶胞。');
    return {...m,atoms};
  }
  function adsorb(m,args){
    const base=indices(m,args.indices),local=m.atoms[base[0]],o=pos(local);
    const points=base.map(i=>add(o,minimum(m,sub(pos(m.atoms[i]),o))));
    const fragment=create({atoms:args.atoms}),anchor=positive(args.anchor??1)-1;
    if(!fragment.atoms[anchor])err('请选择有效的片段锚点。');
    const dir=args.axis?unit(triple(args.axis)):(m.cell?unit(cross(m.cell[0],m.cell[1])):[0,0,1]);
    const height=n(args.height,'吸附高度');
    const target=add(centroid(points),scale(dir,height)),ref=pos(fragment.atoms[anchor]),rad=n(args.degrees??0)*Math.PI/180;
    return {...m,atoms:m.atoms.concat(fragment.atoms.map(a=>at(a,add(target,rotate(sub(pos(a),ref),dir,rad)))))};
  }
  function stackLayers(m,args){
    if(!m.cell)err('底层结构需要晶胞。');
    const top=create({atoms:args.atoms,cell:args.cell});
    if(!top.cell)err('上层结构需要晶胞。');
    const [a,b]=m.cell,normal=unit(cross(a,b)),basis=[a,b,normal],upper=[top.cell[0],top.cell[1],unit(cross(top.cell[0],top.cell[1]))];
    const [x,y]=[basis,upper].map(Setup.dimensions);
    const mismatch=[x[0]/y[0]-1,x[1]/y[1]-1,x[5]-y[5]];
    if(!args.scaleAtoms&&mismatch.some(t=>Math.abs(t)>1e-5))err('面内晶格失配 '+mismatch.slice(0,2).map(t=>(t*100).toFixed(2)+'%').join(' / ')+'，夹角差 '+mismatch[2].toFixed(2)+'°。请确认是否允许上层应变。');
    const r=dual(upper),basePoints=m.atoms.map(pos),topPoints=top.atoms.map(a=>cart(frac(pos(a),r),basis));
    const lo=ps=>ps.reduce((v,p)=>Math.min(v,dot(p,normal)),Infinity),hi=ps=>ps.reduce((v,p)=>Math.max(v,dot(p,normal)),-Infinity);
    const distance=n(args.height,'层间距'),vacuum=n(args.vacuum??10,'真空层');
    if(!(distance>0&&vacuum>=0))err('层间距需要正数，真空层不能为负。');
    const z=hi(basePoints)-lo(basePoints),h=z+distance+hi(topPoints)-lo(topPoints)+vacuum;
    const offset=triple(args.vector??[0,0,0]);
    if(Math.abs(dot(offset,normal))>1e-6)err('仅允许平行于界面的横向位移。');
    const d=scale(normal,vacuum/2-lo(basePoints)),dt=add(offset,scale(normal,vacuum/2+z+distance-lo(topPoints)));
    return {...m,cell:[a,b,scale(normal,h)],periodic:[true,true,false],
      atoms:m.atoms.map((atom,i)=>at(atom,add(basePoints[i],d))).concat(top.atoms.map((atom,i)=>at(atom,add(topPoints[i],dt))))};
  }
  const templates=[
    {id:'h2o',name:'水分子 H₂O',category:'小分子',atoms:[{element:'O',x:0,y:0,z:0},{element:'H',x:0.9572,y:0,z:0},{element:'H',x:-0.239,y:0.927,z:0}]},
    {id:'co2',name:'二氧化碳 CO₂',category:'小分子',atoms:[{element:'C',x:0,y:0,z:0},{element:'O',x:1.16,y:0,z:0},{element:'O',x:-1.16,y:0,z:0}]},
    {id:'co',name:'一氧化碳 CO',category:'小分子',atoms:[{element:'C',x:0,y:0,z:0},{element:'O',x:1.128,y:0,z:0}]},
    {id:'o2',name:'氧气 O₂',category:'小分子',atoms:[{element:'O',x:0,y:0,z:0},{element:'O',x:1.21,y:0,z:0}]},
    {id:'h2',name:'氢气 H₂',category:'小分子',atoms:[{element:'H',x:0,y:0,z:0},{element:'H',x:0.74,y:0,z:0}]},
    {id:'oh',name:'羟基 OH',category:'小分子',atoms:[{element:'O',x:0,y:0,z:0},{element:'H',x:0.97,y:0,z:0}]},
    {id:'ch4',name:'甲烷 CH₄',category:'小分子',atoms:[{element:'C',x:0,y:0,z:0},{element:'H',x:0.629,y:0.629,z:0.629},{element:'H',x:-0.629,y:-0.629,z:0.629},{element:'H',x:-0.629,y:0.629,z:-0.629},{element:'H',x:0.629,y:-0.629,z:-0.629}]},
    {id:'nh3',name:'氨分子 NH₃',category:'小分子',atoms:[{element:'N',x:0,y:0,z:0.38},{element:'H',x:0.94,y:0,z:0},{element:'H',x:-0.47,y:0.814,z:0},{element:'H',x:-0.47,y:-0.814,z:0}]},
    {id:'benzene',name:'苯环 C₆H₆',category:'小分子',atoms:[
      ...[0,1,2,3,4,5].map(k=>({element:'C',x:1.39*Math.cos(k*Math.PI/3),y:1.39*Math.sin(k*Math.PI/3),z:0})),
      ...[0,1,2,3,4,5].map(k=>({element:'H',x:2.48*Math.cos(k*Math.PI/3),y:2.48*Math.sin(k*Math.PI/3),z:0}))
    ]},
    ...(()=>{
      const a=2.46,ax=[a,0,0],ay=[a*.5,a*Math.sqrt(3)/2,0],atoms=[];
      for(let i=0;i<3;i++)for(let j=0;j<3;j++){
        const p=[i*ax[0]+j*ay[0],i*ax[1]+j*ay[1],7.5];
        atoms.push({element:'C',x:p[0],y:p[1],z:p[2]},{element:'C',x:p[0]+(ax[0]+ay[0])/3,y:p[1]+(ax[1]+ay[1])/3,z:p[2]});
      }
      return [{id:'graphene',name:'石墨烯 3×3',category:'表面与晶体',cell:[[3*ax[0],0,0],[3*ay[0],3*ay[1],0],[0,0,15]],periodic:[true,true,false],atoms}];
    })(),
    ...(['Pt','Cu','Au'].map((sym,idx)=>{
      const a0=[3.924,3.615,4.078][idx],d=a0/Math.SQRT2,dz=a0/Math.sqrt(3),v1=[d,0,0],v2=[d*.5,d*Math.sqrt(3)/2,0],atoms=[];
      for(let l=0;l<3;l++)for(let i=0;i<3;i++)for(let j=0;j<3;j++){
        const sh=l%3;
        atoms.push({element:sym,x:(i+sh/3)*v1[0]+(j+sh/3)*v2[0],y:(i+sh/3)*v1[1]+(j+sh/3)*v2[1],z:2+l*dz,fixed:l===0});
      }
      return {id:sym.toLowerCase()+'111',name:sym+'(111) 3×3×3',category:'表面与晶体',cell:[[3*v1[0],0,0],[3*v2[0],3*v2[1],0],[0,0,18]],periodic:[true,true,false],atoms};
    })),
    ...(()=>{
      const a=5.431,basis=[[0,0,0],[0,.5,.5],[.5,0,.5],[.5,.5,0],[.25,.25,.25],[.25,.75,.75],[.75,.25,.75],[.75,.75,.25]];
      return [{id:'si_diamond',name:'Si 金刚石单胞',category:'表面与晶体',cell:[[a,0,0],[0,a,0],[0,0,a]],periodic:[true,true,true],
        atoms:basis.map(([x,y,z])=>({element:'Si',x:x*a,y:y*a,z:z*a}))}];
    })()
  ];
  const covRad={H:.31,D:.31,T:.31,He:.28,B:.84,C:.76,N:.71,O:.66,F:.57,Ne:.58,Si:1.11,P:1.07,S:1.05,Cl:1.02,Ar:1.06,Fe:1.32,Cu:1.32,Pt:1.36,Au:1.36,Br:1.2,I:1.39};
  const radius=atom=>covRad[atom.element]??.9;
  const valence={C:4,N:3,O:2,Si:4};
  function setGeometry(m,ids,target){
    const list=indices(m,ids),value=n(target,'目标几何值');
    if(list.length<2||list.length>4)err('调节几何参数需要选择 2 至 4 个原子。');
    // Reversing the full chain leaves the signed torsion invariant.
    if(m.atoms[list.at(-1)].fixed)list.reverse();
    const moving=list.at(-1);
    if(m.atoms[moving].fixed)err('两端原子均已固定，请先解锁一个端点。');
    const points=list.map(i=>pos(m.atoms[i])),sep=(j,i)=>minimum(m,sub(points[j],points[i]));
    const arm=sep(list.length-1,list.length-2);
    let next;
    if(list.length===2){
      if(!(value>0))err('键长必须大于 0。');
      next=norm(arm)>1e-8?scale(unit(arm),value):[value,0,0];
    }else if(list.length===3){
      if(!(value>0&&value<180))err('键角需在 0 至 180 度之间。');
      const u=unit(sep(0,1)),v=unit(arm),cur=Math.acos(Math.max(-1,Math.min(1,dot(u,v))));
      let ax=cross(u,v);
      if(norm(ax)<1e-10)ax=cross(u,Math.abs(u[0])<.9?[1,0,0]:[0,1,0]);
      next=rotate(arm,unit(ax),value*Math.PI/180-cur);
    }else{
      if(value<-180||value>180)err('二面角需在 -180 至 180 度之间。');
      next=rotate(arm,unit(sep(2,1)),(value-measure(m,ids).value)*Math.PI/180);
    }
    // Move within the original image and verify the value as the viewer sees it.
    const atoms=m.atoms.slice();
    atoms[moving]=at(atoms[moving],add(points.at(-1),sub(next,arm)));
    const result={...m,atoms},actual=measure(result,ids).value;
    let delta=actual-value;
    if(list.length===4)delta-=360*Math.round(delta/360);
    if(!Number.isFinite(delta)||Math.abs(delta)>1e-6)err('当前晶胞的最近周期像无法达到目标几何值，未修改模型。');
    return result;
  }

  // Use specified bond orders first. A missing edge within a drawn fragment
  // stays missing even when a bent sketch places its ends close together.
  function bondTopology(m){
    const rows=new Map(),parents=new Map();
    const find=i=>{
      let r=i;
      while(parents.has(r)&&parents.get(r)!==r)r=parents.get(r);
      while(parents.has(i)&&parents.get(i)!==r){const next=parents.get(i);parents.set(i,r);i=next;}
      return r;
    };
    for(const [a,b,order] of m.bondEdits||[]){
      for(const [i,j] of [[a-1,b-1],[b-1,a-1]]){
        if(!rows.has(i))rows.set(i,new Map());
        rows.get(i).set(j,order);
      }
      if(order)parents.set(find(a-1),find(b-1));
    }
    const groups=Array(m.atoms.length);
    for(const [i,list] of rows)if([...list.values()].some(Boolean))groups[i]=find(i);
    const related=(i,j)=>groups[i]!=null&&groups[i]===groups[j];
    return {rows,related,groups};
  }
  function manualGroups(m){
    if(m.bondEdits?.length)return bondTopology(m).groups;
  }
  const lightAtom=s=>s==='H'||s==='D'||s==='T';
  const commonPartner=s=>lightAtom(s)||['C','N','O','Si','F','Cl','Br','I'].includes(s);
  function perpendicular(u,reference){
    const v=reference&&sub(reference,scale(u,dot(reference,u)));
    if(v&&norm(v)>1e-5)return unit(v);
    return unit(cross(Math.abs(u[2])<.85?[0,0,1]:[0,1,0],u));
  }
  function hydrogenDirections(sym,links,need,reference){
    const neighbors=links.map(l=>l.dir);
    const multiple=links.find(l=>l.order>1);
    const cos=multiple?-.5:sym==='O'?Math.cos(104.5*Math.PI/180):sym==='N'?Math.cos(107*Math.PI/180):-1/3;
    if(!neighbors.length){
      if(need===4)return [[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]].map(unit);
      if(need===2)return [[1,0,0],[cos,Math.sqrt(1-cos*cos),0]];
      const z=Math.sqrt((1+2*cos)/3),r=Math.sqrt(1-z*z);
      return [0,1,2].map(i=>[r*Math.cos(i*2*Math.PI/3),r*Math.sin(i*2*Math.PI/3),z]);
    }
    if(neighbors.length===1){
      const u=neighbors[0];
      if(multiple?.order===3)return [scale(u,-1)];
      const v=perpendicular(u,reference),w=cross(u,v);
      const step=need===3?2*Math.PI/3:Math.acos(cos/(1+cos));
      return Array.from({length:need},(_,i)=>add(scale(u,cos),scale(add(scale(v,Math.cos(step*i)),scale(w,Math.sin(step*i))),Math.sqrt(1-cos*cos))));
    }
    const toward=scale(neighbors.reduce(add,[0,0,0]),-1);
    const normal=cross(neighbors[0],neighbors[1]);
    if(neighbors.length===3&&Math.abs(det(neighbors))<.15){
      if(!links.every(l=>l.explicit)||norm(normal)<1e-5)err('局部配位接近平面，请核对键级。');
      return [unit(normal)];
    }
    if(norm(toward)<.15){
      if(!links.every(l=>l.explicit)||multiple)err('局部配位接近直线，请核对键级或先调整键角。');
      const u=neighbors[0],v=perpendicular(u),w=cross(u,v);
      if(need===1)return [v];
      return [-1,1].map(side=>add(scale(v,Math.sqrt(1/3)),scale(w,side*Math.sqrt(2/3))));
    }
    const axis=unit(toward);
    if(need===1)return [axis];
    return [-1,1].map(side=>add(scale(axis,Math.sqrt(1/3)),scale(unit(normal),side*Math.sqrt(2/3))));
  }
  function saturateH(m,ids){
    const targets=ids?.length?indices(m,ids):m.atoms.map((_,i)=>i);
    const grid=spatial(m,3.1),atoms=m.atoms.slice(),bondEdits=[...(m.bondEdits||[])];
    const {rows,related}=bondTopology(m),sites=new Map(),hOwner=new Map();
    const problem=(i,why)=>err('原子 '+(i+1)+' 的键级或配位不明确。'+why);
    atoms.forEach(grid.insert);
    function site(i){
      if(sites.has(i))return sites.get(i);
      const a=m.atoms[i],sym=a.element,orders=rows.get(i),links=[],seen=new Set();
      const connect=(j,order,v,explicit)=>{
        const d=norm(v),b=m.atoms[j];
        if(d<.35)problem(i,'键端点过近，请调整坐标。');
        if(!commonPartner(b.element))problem(i,'涉及非常规配位，请手动检查。');
        if(order>1&&(lightAtom(b.element)||['F','Cl','Br','I'].includes(b.element)))problem(i,'氢或卤素只能使用单键。');
        if(order>valence[b.element])problem(i,'键级超过相邻原子的常见中性价态。');
        if(lightAtom(b.element)){
          if(rows.get(j)?.size>1&&[...rows.get(j).values()].filter(Boolean).length>1)problem(i,'同一氢原子被连接到多个中心。');
          if(hOwner.has(j)&&hOwner.get(j)!==i)problem(i,'同一氢原子连接多个中心。');
          hOwner.set(j,i);
        }
        links.push({j,order,dir:scale(v,1/d),explicit});
      };
      if(orders)for(const [j,order] of orders){
        if(!order)continue;
        connect(j,order,minimum(m,sub(pos(m.atoms[j]),pos(a))),true);
      }
      grid.nearby(a,(j,d,direction)=>{
        if(j>=m.atoms.length||j===i&&d<1e-8)return;
        const b=m.atoms[j],sum=radius(a)+radius(b);
        if(!commonPartner(b.element)){
          if(d<sum+.55)problem(i,'靠近金属或其他非常规配位中心，请手动检查。');
          return;
        }
        if(d>1.20*sum)return;
        if(j===i||seen.has(j))problem(i,'同一编号出现多个周期近邻，请先核对晶胞。');
        seen.add(j);
        if(d<.35)problem(i,'相邻原子过近，请调整坐标。');
        if(orders?.has(j)||related(i,j))return;
        // Hydrogen with a specified owner is not a second site's ligand.
        if(lightAtom(b.element)&&rows.get(j)&&[...rows.get(j).values()].some(Boolean))return;
        const assignedDouble=links.some(l=>l.order===2)&&rows.get(j)&&[...rows.get(j).values()].includes(2);
        if(!assignedDouble&&!lightAtom(b.element)&&links.some(l=>l.explicit&&!lightAtom(m.atoms[l.j].element))
          &&rows.get(j)&&[...rows.get(j)].some(([k,o])=>o&&!lightAtom(m.atoms[k].element)))return;
        if(d<.72*sum||(!lightAtom(b.element)&&d<.97*sum&&!assignedDouble))
          problem(i,'短键可能包含多重键，请先指定键级。');
        connect(j,1,direction,false);
      });
      const used=links.reduce((sum,l)=>sum+l.order,0),need=valence[sym]-used;
      if(need<0)problem(i,'键级总和为 '+used+'，超过 '+sym+' 的中性常见价态。');
      for(let p=0;p<links.length;p++)for(let q=0;q<p;q++)
        if(dot(links[p].dir,links[q].dir)>.97)problem(i,'两条键几乎重合，请先调整键角。');
      const result={links,need};sites.set(i,result);return result;
    }
    for(const i of targets){
      const a=m.atoms[i],sym=a.element;
      if(!valence[sym])continue;
      const {links,need}=site(i);
      if(!need)continue;
      const length={C:1.09,N:1.01,O:.96,Si:1.48}[sym];
      let reference;
      if(links.length===1&&links[0].order===2&&valence[m.atoms[links[0].j].element]){
        const other=site(links[0].j).links.find(l=>l.j!==i);
        reference=other?.dir;
      }
      const dirs=hydrogenDirections(sym,links,need,reference);
      const vary=links.length===0||links.length===1&&links[0].order===1;
      let chosen;
      for(let trial=0;trial<(vary?12:1);trial++){
        const axis=links[0]?.dir||unit([1,2,3]);
        const hs=dirs.map(v=>at({element:'H'},add(pos(a),scale(trial?rotate(v,axis,trial*Math.PI/6):v,length))));
        if(hs.some(h=>grid.nearby(h,(j,d)=>j===i?d<length-1e-5:d<Math.max(.8,1.03*(radius(atoms[j])+.31)))))continue;
        if(m.periodic.some(Boolean)&&hs.some((h,j)=>hs.slice(0,j).some(other=>norm(minimum(m,sub(pos(h),pos(other))))<.8)))continue;
        chosen=hs;break;
      }
      if(!chosen)problem(i,'拟添加的氢与已有原子或周期像重叠，请调整构型。');
      bounded(atoms.length+chosen.length);
      for(const h of chosen){
        atoms.push(h);grid.insert(h,atoms.length-1);
        bondEdits.push([i+1,atoms.length,1]);
      }
    }
    if(atoms.length===m.atoms.length)err('没有可补氢的中性位点（C、N、O、Si），请检查选区或已有氢。');
    return {...m,atoms,bondEdits};
  }

  // Rigid fragment translation only. This geometric cleanup is not a force-field
  // minimizer. Contacts are seeded only for extreme overlaps, never all short bonds.
  function relaxContacts(m,{threshold=1.15,steps=24}={}){
    if(!(n(threshold)>0))err('松弛阈值需大于零。');
    const atoms=m.atoms.slice(),parent=atoms.map((_,i)=>i),inert=new Set(['He','Ne','Ar','Kr','Xe','Rn','Og']);
    function root(i){
      while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}
      return i;
    }
    const pairs=new Map(),grid=spatial(m,3.4),removed=new Set();
    for(const [a,b,order] of m.bondEdits||[]){
      if(order)parent[root(a-1)]=root(b-1);
      else removed.add((a-1)+':'+(b-1));
    }
    for(const [i,a] of atoms.entries()){
      grid.nearby(a,(j,d)=>{
        const b=atoms[j],sum=radius(a)+radius(b);
        if(d<.68*sum&&d<threshold){
          if(pairs.size>=300000)err('重叠原子对过多，请先检查坐标和长度单位。');
          pairs.set(j+':'+i,{i,j,goal:Math.min(sum,threshold)});
        }else if(d>=.68*sum&&d<=1.20*sum&&!removed.has(j+':'+i)&&!inert.has(a.element)&&!inert.has(b.element)){
          parent[root(i)]=root(j);
        }
      });
      grid.insert(a,i);
    }
    if(!pairs.size)return m;
    const parts=atoms.map((_,i)=>root(i)),locked=new Set(parts.filter((_,i)=>atoms[i].fixed));
    const shifts=new Map();
    for(const {i,j} of pairs.values()){
      if(parts[i]===parts[j]||locked.has(parts[i])&&locked.has(parts[j]))
        err('短接触位于同一成键片段或两个固定片段内，请手动检查原子 '+(i+1)+'、'+(j+1)+'。');
      for(const k of [i,j])if(!locked.has(parts[k]))shifts.set(parts[k],[0,0,0]);
    }
    const shifted=i=>add(pos(atoms[i]),shifts.get(parts[i])||[0,0,0]);
    for(let pass=0;pass<steps;pass++){
      let moved=false;
      for(const {i,j,goal} of pairs.values()){
        const v=minimum(m,sub(shifted(j),shifted(i))),d=norm(v);
        if(d>=goal-1e-6)continue;
        const share=locked.has(parts[i])||locked.has(parts[j])?1:.5;
        const push=scale(d>1e-8?scale(v,1/d):[1,0,0],(goal-d)*share);
        if(!locked.has(parts[i]))shifts.set(parts[i],sub(shifts.get(parts[i]),push));
        if(!locked.has(parts[j]))shifts.set(parts[j],add(shifts.get(parts[j]),push));
        moved=true;
      }
      if(!moved)break;
    }
    for(const {i,j,goal} of pairs.values()){
      if(norm(minimum(m,sub(shifted(i),shifted(j))))<goal-1e-5)err('在当前晶胞和固定约束下无法消除重叠，未修改模型。');
    }
    const moved=atoms.map((a,i)=>shifts.has(parts[i])?at(a,shifted(i)):a);
    const verify=spatial(m,2);
    for(const [i,a] of moved.entries()){
      if(verify.nearby(a,(j,d)=>d<Math.min(threshold,.68*(radius(a)+radius(moved[j])))-1e-6))
        err('移动会引入新的重叠，请手动调整片段。');
      verify.insert(a,i);
    }
    return {...m,atoms:moved};
  }
  function edit(m,args){
    const action=args.action;
    if(action==='repeat')return repeat(m,args.counts);
    if(action==='slab')return slab(m,args);
    if(action==='pack')return pack(m,args);
    if(action==='adsorb')return adsorb(m,args);
    if(action==='interface')return stackLayers(m,args);
    if(action==='geometry')return setGeometry(m,args.indices,args.value);
    if(action==='saturate')return saturateH(m,args.indices);
    if(action==='relax')return relaxContacts(m,{threshold:args.minDistance??1.15});
    if(action==='rename')return {...m,name:text(args.name)||err('请填写名称。')};
    if(action==='draw'||action==='bond'){
      const draw=action==='draw';
      if(draw&&(args.atoms?.length!==1||args.order===0))err('从原子拖出新键时请指定一个新原子和键级。');
      if(draw)indices(m,[args.anchor]);
      else if(args.indices?.length!==2)err('请选择键的两个端点。');
      const next=draw?edit(m,{action:'append',atoms:args.atoms}):m;
      const pair=draw?[args.anchor,next.atoms.length]:args.indices;
      return {...next,bondEdits:bondList([...(m.bondEdits||[]),[...pair,args.order??1]],next.atoms.length)};
    }
    if(action==='append'){
      const more=create({atoms:args.atoms}).atoms,v=triple(args.vector||[0,0,0]);
      bounded(m.atoms.length+more.length);
      return {...m,atoms:m.atoms.concat(more.map(a=>at(a,add(pos(a),v))))};
    }
    if(action==='cell'){
      const cell=lattice(args.cell??m.cell),periodic=args.periodic??m.periodic;
      if(!cell)err('请指定晶胞。');
      if(args.scaleAtoms&&!m.cell)err('旧模型缺少晶胞，无法保留分数坐标。');
      if(args.scaleAtoms&&m.atoms.some(a=>a.fixed))err('缩放坐标会移动固定原子，请先解锁或保留原坐标。');
      const old=args.scaleAtoms?dual(m.cell):null;
      return {...m,cell,periodic,atoms:old?m.atoms.map(a=>at(a,cart(frac(pos(a),old),cell))):m.atoms};
    }
    const list=indices(m,args.indices,['translate','rotate','center','wrap'].includes(action)),set=new Set(list);
    const points=list.map(i=>pos(m.atoms[i])),middle=centroid(points);
    const change=fn=>({...m,atoms:m.atoms.map((a,i)=>set.has(i)?fn(a):a)});
    if(['set','rotate','translate','center','wrap'].includes(action)&&list.some(i=>m.atoms[i].fixed))
      err('选区含固定原子，请先解锁，或只选择可移动的原子。');
    if(action==='set'&&list.length!==1)err('设置坐标时请选择单个原子。');
    if(action==='delete'){
      if(set.size===m.atoms.length)err('删除后模型为空，请新建结构。');
      const keep=m.atoms.flatMap((_,i)=>set.has(i)?[]:[i]);
      return {...m,atoms:keep.map(i=>m.atoms[i]),bondEdits:remapBonds(m,keep)};
    }
    if(action==='fix')return change(a=>({...a,fixed:args.fixed??true,fixedAxes:args.fixed===false?undefined:args.fixedAxes&&validAxes(args.fixedAxes)}));
    if(action==='group')return change(a=>({...a,group:text(args.group)}));
    if(action==='replace')return change(a=>({...a,element:element(args.element),kind:undefined}));
    if(action==='rotate'){
      const axis=unit(triple(args.axis,'旋转轴')),pivot=triple(args.pivot||middle),rad=n(args.degrees,'角度')*Math.PI/180;
      return change(a=>at(a,add(pivot,rotate(sub(pos(a),pivot),axis,rad))));
    }
    if(['wrap','center'].includes(action)&&!m.cell)err('该操作需要晶胞。');
    if(action==='wrap'){
      const r=dual(m.cell);
      return change(a=>at(a,cart(frac(pos(a),r).map((x,j)=>m.periodic[j]?wrap(x):x),m.cell)));
    }
    const v=action==='center'?sub(cart([.5,.5,.5],m.cell),middle):triple(args.vector);
    if(action==='copy'){
      bounded(m.atoms.length+list.length);
      return {...m,atoms:m.atoms.concat(list.map(i=>at(m.atoms[i],add(pos(m.atoms[i]),v)))),
        bondEdits:[...(m.bondEdits||[]),...remapBonds(m,list,m.atoms.length)]};
    }
    if(action==='set')return change(a=>at(a,v));
    if(action==='translate'||action==='center')return change(a=>at(a,add(pos(a),v)));
    return err('未知的编辑操作。');
  }
  const compact=v=>String(+v.toPrecision(14)),row=v=>v.map(compact).join(' ');
  const safeName=name=>text(name).replace(/[^\w.-]/g,'_').replace(/^[.-]+/,'').slice(0,68)||'Model';
  function xyz(m,extended=false){
    const metadata=extended?[(m.cell?'Lattice="'+row(m.cell.flat())+'"':''),'Properties=species:S:1:pos:R:3','pbc="'+m.periodic.map(x=>x?'T':'F').join(' ')+'"'].filter(Boolean).join(' '):safeName(m.name);
    return m.atoms.length+'\n'+metadata+'\n'+m.atoms.map(a=>a.element+' '+pos(a).join(' ')).join('\n')+'\n';
  }
  function draft(m,{project,runType='ENERGY'}={}){
    if(!['ENERGY','ENERGY_FORCE','GEO_OPT','CELL_OPT','MD'].includes(runType))err('请选择支持的计算类型。');
    const template=Inputs.structureTemplate||Inputs.template;
    const built=Builder.build({xyz:xyz(m),vectors:m.cell,periodic:labelPbc(m.periodic),kindNames:m.atoms.map(a=>a.kind||a.element),project:project||safeName(m.name),
      template:runType==='MD'?template:template.replace(/^&MOTION\b[\s\S]*$/im,'')});
    const result=Inputs.render({runType},built.text);
    if(result.errors.length)err(result.errors.join('\n'));
    const warnings=[...built.warnings,...result.warnings],frozen=new Map();
    m.atoms.forEach((a,i)=>{
      const axes=axesOf(a);if(!axes)return;
      if(!frozen.has(axes))frozen.set(axes,[]);
      frozen.get(axes).push(i+1);
    });
    let body=result.text;
    if(frozen.size){
      const rows=['  &CONSTRAINT'];
      for(const [axes,ids] of frozen){
        rows.push('    &FIXED_ATOMS','      COMPONENTS_TO_FIX '+axes);
        for(let i=0;i<ids.length;i+=24)rows.push('      LIST '+ids.slice(i,i+24).join(' '));
        rows.push('    &END FIXED_ATOMS');
      }
      const constraints=rows.concat('  &END CONSTRAINT').join('\n');
      if(/^&MOTION\b/im.test(body))body=body.replace(/^&MOTION\b/im,'&MOTION\n'+constraints);
      else body+='\n&MOTION\n'+constraints+'\n&END MOTION\n';
    }
    return {text:body,warnings};
  }
  function parseInput(raw,name){
    const cleaned=raw.split(/\r?\n/).map(l=>l.replace(/[!#].*$/,'').trim()).filter(Boolean);
    const blocks={COORD:[],CELL:[],KIND:[],FIXED_ATOMS:[]},stack=[];
    for(const l of cleaned){
      const w=l.split(/\s+/),first=w[0].toUpperCase();
      if(first==='&END'){stack.pop();continue;}
      if(first.startsWith('&')){
        const section=first.slice(1),obj={key:w[1],lines:[]};
        stack.push(obj);if(Object.hasOwn(blocks,section))blocks[section].push(obj);continue;
      }
      if(stack.length)stack.at(-1).lines.push(w);
    }
    if(blocks.COORD.length!==1||blocks.CELL.length>1)err('需要一段明确的 COORD 和至多一段 CELL。');
    const kinds=Object.fromEntries(blocks.KIND.map(k=>[k.key,k.lines.find(w=>w[0].toUpperCase()==='ELEMENT')?.[1]||k.key]));
    const vectors=[],periodic=[false,false,false],cellLines=blocks.CELL[0]?.lines||[];
    let cell=null,abc=null,angles=[90,90,90],unit='angstrom';
    const numeric=v=>n(+String(v).replace(/[dD]/,'e'));
    const length=w=>{
      let factor=1;
      if(w[0]?.startsWith('[')){
        factor=({'[angstrom]':1,'[bohr]':0.529177210903,'[nm]':10})[w.shift().toLowerCase()];
        if(!factor)err('未知的 CELL 长度单位。');
      }
      return scale(triple(w.map(numeric)),factor);
    };
    if(cellLines.length)periodic.fill(true);
    for(const [key,...values] of cellLines){
      const k=key.toUpperCase();
      if(k==='ABC')abc=length(values);
      if(k==='ALPHA_BETA_GAMMA')angles=triple(values.filter(v=>!/^\[deg\]$/i.test(v)).map(numeric));
      if(/^[ABC]$/.test(k))vectors['ABC'.indexOf(k)]=length(values);
      if(k==='PERIODIC')'XYZ'.split('').forEach((s,i)=>periodic[i]=values[0].toUpperCase().includes(s));
      if(k==='MULTIPLE_UNIT_CELL'&&values.some(v=>+v!==1))err('请展开 MULTIPLE_UNIT_CELL 后再导入。');
    }
    if(abc)cell=Setup.cell(null,[...abc,...angles]);else if(vectors.length)cell=lattice(vectors);
    const atoms=[];
    for(const [kind,...v] of blocks.COORD[0].lines){
      if(/^scaled$/i.test(kind)){if(!v.length||/^(t|true|\.true\.|yes|1)$/i.test(v[0]))unit='fractional';continue;}
      if(/^unit$/i.test(kind)){
        if(unit!=='fractional')unit=v[0].replace(/[\[\]]/g,'').toLowerCase();
        continue;
      }
      atoms.push(at({element:kinds[kind]||kind,kind},triple(v.slice(0,3).map(numeric))));
    }
    for(const block of blocks.FIXED_ATOMS){
      const axes=validAxes(block.lines.find(([k])=>k.toUpperCase()==='COMPONENTS_TO_FIX')?.[1]?.toUpperCase()||'XYZ');
      for(const [k,...values] of block.lines)if(k.toUpperCase()==='LIST')for(const s of values){
        const [i,j=i]=s.split('..').map(Number);
        if(!Number.isSafeInteger(i)||!Number.isSafeInteger(j)||i<1||j<i||j>atoms.length)err('FIXED_ATOMS 编号无效。');
        for(let a=i-1;a<j;a++){
          if(atoms[a].fixed)err('FIXED_ATOMS 编号重复。');
          atoms[a].fixed=true;if(axes!=='XYZ')atoms[a].fixedAxes=axes;
        }
      }
    }
    if(unit==='a.u.')unit='bohr';
    if(unit!=='fractional'&&unit!=='angstrom'){
      const scaleFactor={bohr:.529177210903,nm:10}[unit]||err('COORD 单位未知。');
      for(const a of atoms)Object.assign(a,at(a,scale(pos(a),scaleFactor)));
      unit='angstrom';
    }
    return create({name,atoms,cell,unit,periodic});
  }
  function molecularFile(source,fmt,name,frame){
    const raw=source.replace(/\r\n?/g,'\n');
    if(fmt==='mol2'){
      const chunk=raw.split(/^@<TRIPOS>MOLECULE\s*$/im)[frame];
      if(!chunk)err('MOL2 分子编号超出范围。');
      const atomText=chunk.split(/^@<TRIPOS>ATOM\s*$/im)[1]?.split(/^@<TRIPOS>/im)[0];
      if(!atomText?.trim())err('MOL2 缺少 ATOM 记录。');
      const atoms=atomText.trim().split('\n').filter(l=>l.trim()&&!l.trim().startsWith('#')).map(l=>{
        const fields=l.trim().split(/\s+/);
        if(fields.length<6)err('MOL2 原子记录不完整。');
        return at({element:fields[5].split('.')[0]},fields.slice(2,5).map(Number));
      });
      return {model:create({name,atoms}),warnings:['仅提取元素和坐标。未保留 MOL2 力场类型、电荷及拓扑。']};
    }
    const block=raw.split(/^\$\$\$\$[ \t]*$/m)[frame-1];
    if(!block?.trim())err('SDF 分子编号超出范围。');
    const lines=block.split('\n'),idx=lines.findIndex(l=>/V2000\s*$/i.test(l));
    if(idx<0)err('仅支持 MDL V2000。');
    const count=positive(+lines[idx].slice(0,3),'原子数');
    const atoms=lines.slice(idx+1,idx+count+1).map(l=>{
      if(l.length<34)err('MDL 原子记录过短。');
      return at({element:l.slice(31,34).trim()},[0,10,20].map(i=>+l.slice(i,i+10)));
    });
    if(atoms.length!==count)err('MDL 文件原子数不一致。');
    return {model:create({name,atoms}),warnings:['仅提取元素和坐标。未保留键级、电荷、立体化学与 SDF 属性。']};
  }
  function dumpFrame(source,opts,name){
    if(!opts.unit)err('LAMMPS DUMP 需要指定长度单位。');
    const frame=positive(opts.frame??1),record=source.replace(/\r\n?/g,'\n').split(/^ITEM: TIMESTEP\s*$/m)[frame];
    if(!record)err('LAMMPS DUMP 帧号超出范围。');
    const lines=record.trim().split('\n'),lineOf=k=>lines.findIndex(l=>l.startsWith('ITEM: '+k));
    const box=lineOf('BOX BOUNDS'),header=lineOf('ATOMS '),countLine=lineOf('NUMBER OF ATOMS');
    if(box<0||header<0||countLine<0)err('DUMP 需包含完整的 BOX BOUNDS、NUMBER OF ATOMS、ATOMS。');
    const count=positive(+lines[countLine+1]),fields=lines[header].trim().split(/\s+/).slice(2);
    const split=s=>s.trim().split(/\s+/);
    const tags=split(lines[box]).slice(3),tilted=tags[0]==='xy';
    if(tags.includes('abc'))err('DUMP 通用三斜盒未支持，请先导出为常规三斜盒。');
    const flags=tags.slice(-3),periodic=flags.map(v=>v==='pp');
    const limits=lines.slice(box+1,box+4).map(l=>split(l).map(Number));
    const [[ax,bx,xy=0],[ay,by,xz=0],[az,bz,yz=0]]=limits;
    if(!tilted&&(xy||xz||yz))err('DUMP 倾斜因子缺少列名。');
    const origin=[ax-Math.min(0,xy,xz,xy+xz),ay-Math.min(0,yz),az];
    const cell=[[bx-Math.max(0,xy,xz,xy+xz)-origin[0],0,0],[xy,by-Math.max(0,yz)-origin[1],0],[xz,yz,bz-az]];
    const mode=['','u','s','su'].find(q=>['x','y','z'].every(k=>fields.includes(k+q)));
    if(mode===undefined)err('DUMP 缺少三列坐标。');
    const rows=lines.slice(header+1,header+1+count).map(l=>{
      const cols=split(l),get=k=>cols[fields.indexOf(k)];
      const v=['x','y','z'].map(k=>Number(get(k+mode)));
      const element=get('element')||opts.typeMap?.[get('type')];
      if(!element)err('请指定 DUMP 原子类型与元素的对应关系。');
      return {id:get('id')?+get('id'):null,atom:at({element},mode.includes('s')?add(origin,cart(v,cell)):v)};
    });
    if(rows.length!==count)err('DUMP 帧未写完。');
    if(fields.includes('id'))rows.sort((a,b)=>a.id-b.id);
    const warnings=['仅提取指定帧的结构，未导入速度和力。'];
    if(origin.some(Boolean))warnings.push('DUMP 原点为 '+origin.join(' ')+'。保留绝对坐标。');
    return {model:create({name,atoms:rows.map(r=>r.atom),cell,periodic,unit:opts.unit}),warnings};
  }
  function parse(args){
    const raw=args.text?.trim();
    if(!raw)err('请提供模型文本。');
    const name=text(args.name,'Model'),suffix=name.split('.').pop().toLowerCase();
    let format=args.format||'auto';
    if(format==='auto')format=/^\{/.test(raw)?'json':/^\s*&COORD\b/im.test(raw)?'inp':/^ITEM: TIMESTEP/m.test(raw)?'dump':/^@<TRIPOS>MOLECULE/m.test(raw)?'mol2':/\bV2000\s*$/im.test(raw)?'sdf':['xsf','gro','mol','sdf','mol2','dump'].includes(suffix)?suffix:Data.detect(raw,{name});
    if(['mol','sdf','mol2'].includes(format))return molecularFile(raw,format,name,positive(args.frame??1));
    if(format==='dump')return dumpFrame(raw,args,name);
    if(format==='json')return {model:create(JSON.parse(raw)),warnings:[]};
    if(format==='inp')return {model:parseInput(raw,name),warnings:['已提取内嵌结构。输入中的计算设置请用原文编辑器打开。']};
    if(format==='xsf'){
      const lines=raw.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#'));
      const p=lines.indexOf('PRIMVEC'),c=lines.indexOf('PRIMCOORD'),a=lines.indexOf('ATOMS');
      if(c<0&&a<0)err('XSF 文件缺少原子坐标。');
      const cell=p<0?null:lines.slice(p+1,p+4).map(l=>l.split(/\s+/).map(Number));
      const rows=c>=0?lines.slice(c+2,c+2+positive(+lines[c+1].split(/\s+/)[0])):lines.slice(a+1);
      const atoms=rows.map(l=>{const [k,...v]=l.split(/\s+/);return at({element:/^\d+$/.test(k)?names[+k-1]:k},v.slice(0,3).map(Number));});
      return {model:create({name,atoms,cell,periodic:cell?{POLYMER:[true,false,false],SLAB:[true,true,false],CRYSTAL:[true,true,true]}[lines[0]]:undefined}),warnings:[]};
    }
    if(format==='gro'){
      const rows=raw.split(/\r?\n/),count=positive(+rows[1]),atoms=rows.slice(2,count+2).map(l=>{
        const tag=l.slice(10,15).trim().replace(/\d/g,'');
        return at({element:args.typeMap?.[tag]||tag},[20,28,36].map(i=>Number(l.slice(i,i+8))));
      });
      const v=(rows[count+2]||'').trim().split(/\s+/).map(Number);
      if(![3,9].includes(v.length)||atoms.length!==count)err('GRO 原子数或晶胞无效。');
      const cell=v.some(Boolean)?[[v[0],v[3]??0,v[4]??0],[v[5]??0,v[1],v[6]??0],[v[7]??0,v[8]??0,v[2]]]:null;
      return {model:create({name,atoms,cell,unit:'nm'}),warnings:['GRO 原子名按元素解析，请核对元素映射。']};
    }
    if(format==='lammps'&&!args.unit)err('请为 LAMMPS DATA 指定长度单位。');
    const typeMap=args.typeMap||(format==='lammps'&&/^Studio atomic coordinates \|/.test(raw)?Object.fromEntries(raw.split(/\r?\n/)[0].split('|')[1].trim().split(/\s+/).map(s=>s.split('='))):undefined);
    const data=Data.read(raw,{name,format,atomStyle:args.atomStyle,typeMap});
    const f=Setup.frame(data,positive(args.frame??1)-1);
    const atoms=f.rows.map(([element,...v])=>at({element},v.slice(0,3).map(s=>Number(s.replace(/[dD]/,'e')))));
    const periodic='XYZ'.split('').map(s=>!!f.vectors&&f.periodic.includes(s));
    const warnings=[...f.warnings];
    if(f.origin?.some(Boolean))warnings.push('源文件晶胞原点为 '+f.origin.join(' ')+'。保留原始坐标，编辑器的晶胞原点为零。');
    if(format==='xyz'||format==='extxyz')warnings.push('独立 XYZ 缺少任务映射，未继承原模型的 KIND、分组和固定方向。'+(f.vectors?'':'请核对晶胞和周期边界。'));
    if(format==='lammps')warnings.push('请根据源文件的边界条件确认周期方向。');
    if(format==='poscar'){
      const lines=raw.split(/\r?\n/);
      const index=lines.findIndex((s,i)=>i>=6&&i<=7&&/^\s*s/i.test(s));
      if(index>=0)atoms.forEach((a,i)=>{
        const flags=lines[index+2+i]?.trim().split(/\s+/).slice(3,6).map(s=>s.toUpperCase());
        if(flags?.length===3&&flags.includes('F')){
          a.fixed=true;a.fixedAxes='XYZ'.split('').filter((_,i)=>flags[i]==='F').join('');
        }
      });
    }
    return {model:create({name,atoms,cell:f.vectors,periodic,unit:args.unit||'angstrom'}),warnings};
  }
  function serialize(model,{format='extxyz',indices:list,runType}={}){
    const original=indices(model,list,true);
    const m={...model,atoms:original.map(i=>model.atoms[i])};
    if(model.bondEdits)m.bondEdits=bondList(remapBonds(model,original),m.atoms.length);
    const {atoms,cell,periodic}=m,warnings=[],base=safeName(m.name);
    let body,order=original;
    if(!formats.includes(format))err('未知导出格式。');
    if(!cell&&['cif','poscar','lammps','dump'].includes(format))err('所选格式需要先定义晶胞。');
    if(format!=='json'&&m.bondEdits?.length)warnings.push('手动键级仅保存在工程和 JSON 中，计算输入使用实际元素与坐标。');
    if(format!=='json'&&atoms.some(a=>a.group||(a.fixed&&!['inp','poscar'].includes(format))||(a.kind&&a.kind!==a.element&&format!=='inp')))
      warnings.push('目标格式不会保留全部分组、KIND 或固定约束，完整结构可另存 JSON。');
    if(cell&&!['extxyz','json','inp'].includes(format)&&(!periodic.every(Boolean)||format==='xyz'))warnings.push('该格式无法完整保留当前周期方向。');
    const dims=Setup.dimensions(cell),recip=cell?dual(cell):null;
    if(format==='json')body=JSON.stringify(m,null,2)+'\n';
    if(format==='xyz'||format==='extxyz')body=xyz(m,format==='extxyz');
    if(format==='inp'){
      const result=draft(m,{runType});body=result.text;warnings.push(...result.warnings);
    }
    if(format==='cif'){
      body=['data_'+base,"_symmetry_space_group_name_H-M 'P 1'",'_symmetry_Int_Tables_number 1',
        ...['length_a','length_b','length_c','angle_alpha','angle_beta','angle_gamma'].map((k,i)=>'_cell_'+k+' '+compact(dims[i])),
        'loop_','_atom_site_label','_atom_site_type_symbol','_atom_site_fract_x','_atom_site_fract_y','_atom_site_fract_z',
        ...atoms.map((a,i)=>a.element+(i+1)+' '+a.element+' '+row(frac(pos(a),recip)))].join('\n')+'\n';
      warnings.push('CIF 使用 P1 显式列出原子，重新读取时晶胞可能整体旋转。');
    }
    if(format==='poscar'){
      const groups=new Map();
      for(const i of original){
        const key=model.atoms[i].element;if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(i);
      }
      const fixed=atoms.some(a=>a.fixed);order=[...groups.values()].flat();
      if(order.some((i,j)=>i!==original[j]))warnings.push('按元素分组写入，原编号顺序为 '+order.slice(0,30).map(i=>i+1).join(' ')+(order.length>30?' …':''));
      body=[base,'1.0',...cell.map(row),[...groups.keys()].join(' '),[...groups.values()].map(a=>a.length).join(' '),...(fixed?['Selective dynamics']:[]),'Cartesian',
        ...order.map(i=>row(pos(model.atoms[i]))+(fixed?('XYZ'.split('').map(k=>axesOf(model.atoms[i]).includes(k)?' F':' T').join('')):''))].join('\n')+'\n';
    }
    if(format==='xsf'){
      const period=labelPbc(periodic),mode={XYZ:'CRYSTAL',XY:'SLAB',X:'POLYMER'}[period];
      if(cell&&!mode)warnings.push('XSF 使用 CRYSTAL 保存完整晶胞。');
      body=[...(cell?[mode||'CRYSTAL','PRIMVEC',...cell.map(row),'PRIMCOORD',atoms.length+' 1']:['ATOMS']),...atoms.map(a=>a.element+' '+row(pos(a)))].join('\n')+'\n';
    }
    if(format==='gro'){
      if(atoms.length>99999)err('GRO 导出支持最多 99999 个原子。');
      const field=x=>{const s=(x/10).toFixed(3);return s.length<=8?s.padStart(8):err('GRO 坐标超出字段范围。');};
      const line=cell?[cell[0][0],cell[1][1],cell[2][2],cell[0][1],cell[0][2],cell[1][0],cell[1][2],cell[2][0],cell[2][1]]:[0,0,0];
      body=[base,atoms.length,...atoms.map((a,i)=>'    1MOL  '+a.element.padStart(5)+String(i+1).padStart(5)+pos(a).map(field).join('')),row(scale(line,.1))].join('\n')+'\n';
      warnings.push('GRO 坐标按 nm 保留三位小数，未写入力场拓扑与速度。');
    }
    if(format==='pdb'){
      if(atoms.length>99999)err('PDB 导出支持最多 99999 个原子。');
      const field=(v,w=8,d=3)=>{const s=v.toFixed(d);return s.length<=w?s.padStart(w):err('PDB 坐标或晶胞超出字段范围。');};
      const orient=cell?Setup.cell(null,dims):null;
      body=[...(cell?['CRYST1'+dims.map((x,i)=>i<3?field(x,9):field(x,7,2)).join('')+' P 1           1']:[]),
        ...atoms.map((a,i)=>'HETATM'+String(i+1).padStart(5)+' '+a.element.padEnd(4)+' MOL A   1    '+(cell?cart(frac(pos(a),recip),orient):pos(a)).map(x=>field(x)).join('')+'  1.00  0.00          '+a.element.padStart(2)),
        'END'].join('\n')+'\n';
      warnings.push('PDB 坐标精度为 0.001 Å，按标准晶胞方向写入，不含原始拓扑。');
    }
    if(format==='dump'){
      const c=Setup.cell(null,dims),[a,b,d]=c,xy=b[0],xz=d[0],yz=d[1];
      const bounds=[[Math.min(0,xy,xz,xy+xz),a[0]+Math.max(0,xy,xz,xy+xz),xy],[Math.min(0,yz),b[1]+Math.max(0,yz),xz],[0,d[2],yz]];
      body=['ITEM: TIMESTEP','0','ITEM: NUMBER OF ATOMS',atoms.length,'ITEM: BOX BOUNDS xy xz yz '+periodic.map(v=>v?'pp':'ff').join(' '),
        ...bounds.map(row),'ITEM: ATOMS id element x y z',...atoms.map((a,i)=>(i+1)+' '+a.element+' '+row(cart(frac(pos(a),recip),c)))].join('\n')+'\n';
      warnings.push('单帧坐标，长度单位 Å。按常规三斜盒方向输出。');
    }
    if(['mol','sdf','mol2'].includes(format)){
      warnings.push('只写元素和笛卡尔坐标，无化学键、拓扑、晶胞、电荷和立体化学。');
      if(format==='mol2'){
        body=['@<TRIPOS>MOLECULE',base,atoms.length+' 0 0 0 0','SMALL','NO_CHARGES','','@<TRIPOS>ATOM',
          ...atoms.map((a,i)=>(i+1)+' '+a.element+(i+1)+' '+row(pos(a))+' '+a.element)].join('\n')+'\n';
      }else{
        if(atoms.length>999)err('MDL V2000 最多可写 999 个原子。');
        const field=x=>x.toFixed(4).length>10?err('坐标超出 MDL V2000 字段长度。'):x.toFixed(4).padStart(10);
        body=[base,'  Studio               3D','',String(atoms.length).padStart(3)+'  0  0  0  0  0            999 V2000',
          ...atoms.map(a=>pos(a).map(field).join('')+' '+a.element.padEnd(3)+' 0  0  0  0  0  0  0  0  0  0  0  0'),'M  END',...(format==='sdf'?['$$$$']:[])].join('\n')+'\n';
      }
    }
    if(format==='lammps'){
      const c=Setup.cell(null,dims),tags=[...new Set(atoms.map(a=>a.element))],map=new Map(tags.map((s,i)=>[s,i+1]));
      body=['Studio atomic coordinates | '+tags.map((s,i)=>(i+1)+'='+s).join(' '),'',atoms.length+' atoms',tags.length+' atom types','',
        ...c.map((v,i)=>'0 '+compact(v[i])+' '+'xyz'[i]+'lo '+'xyz'[i]+'hi'),row([c[1][0],c[2][0],c[2][1]])+' xy xz yz','','Atoms # atomic','',
        ...atoms.map((a,i)=>(i+1)+' '+map.get(a.element)+' '+row(cart(frac(pos(a),recip),c))+' # '+a.element)].join('\n')+'\n';
      warnings.push('仅坐标与晶胞，单位 Å。类型映射见首行，运行前须配置质量、边界和力场。');
    }
    return {name:format==='poscar'?'POSCAR':base+'.'+(format==='lammps'?'data':format),text:body,format,atomOrder:order.map(i=>i+1),warnings};
  }
  const axesOf=a=>a.fixed?a.fixedAxes||'XYZ':'';
  function validAxes(value){
    if(!/^(?:X|Y|Z|XY|XZ|YZ|XYZ)$/.test(value))err('固定方向请选择 X、Y、Z 或它们的组合。');
    return value;
  }
  function linkedSnapshot(source,m,version){
    // Input atom order is authoritative. A changed geometry cannot borrow group labels by element alone.
    let input;
    try{input=parseInput(source,m?.name||'Input');}catch{return null;}
    const linked=m&&m.atoms.length===input.atoms.length&&m.atoms.every((a,i)=>{
      const b=input.atoms[i];
      return a.element===b.element&&(a.kind||a.element)===b.kind&&norm(sub(pos(a),pos(b)))<1e-7;
    });
    if(linked){
      input.atoms.forEach((a,i)=>{if(m.atoms[i].group)a.group=m.atoms[i].group;});
      if(m.rules)input.rules=m.rules;
    }
    return {schema:1,model:input,version:linked?version:null};
  }
  function frameModel(frame,snapshot,{managed=false,atomOrder,source}={}){
    const current=create(frame),meta=snapshot?.model;
    const warnings=[];
    if(atomOrder&&!meta)err('未找到当前任务的原子编号快照。');
    if(!meta||(!managed&&!atomOrder)){
      warnings.push('独立坐标缺少任务编号映射，未继承 KIND、分组和固定方向。'+(current.cell?'':'请核对晶胞和周期边界。'));
    }else{
      const order=atomOrder?indices(meta,atomOrder):current.atoms.map((_,i)=>i);
      if(order.length!==current.atoms.length||order.length!==meta.atoms.length)err('帧与提交结构原子数不同，请核对轨迹分段和编号映射。');
      current.atoms=current.atoms.map((a,i)=>{
        const b=meta.atoms[order[i]];
        if(a.element!==b.element)err('原子 #'+(i+1)+' 为 '+a.element+'，提交结构 #'+(order[i]+1)+' 为 '+b.element+'。请核对顺序或指定 atomOrder。');
        return at(b,pos(a));
      });
      if(!current.cell&&meta.cell)current.cell=meta.cell;
      current.periodic=meta.periodic.slice();
      if(snapshot.version)current.parentVersion=snapshot.version;
      if(meta.rules&&!atomOrder)current.rules=meta.rules;
    }
    if(source)current.frameSource=source;
    return {model:create(current),warnings};
  }
  function layersOf(m,tol=.35){
    if(n(tol)<=0)err('分层容差须为正值。');
    const axis=m.cell?unit(cross(m.cell[0],m.cell[1])):[0,0,1];
    const levels=m.atoms.map((a,i)=>[i,dot(pos(a),axis)]).sort((a,b)=>a[1]-b[1]);
    const layers=[];let low=-Infinity;
    for(const [i,z] of levels){if(z-low>tol){low=z;layers.push([]);}layers.at(-1).push(i);}
    return layers;
  }
  function selectRule(m,rule={}){
    const {element:el,kind,group,layer,tolerance,z,around,connected,coordination,neighbor,cutoff=2.5}=rule;
    if(coordination!=null&&(!Number.isInteger(coordination)||coordination<0))err('配位数需要非负整数。');
    if(neighbor&&coordination==null)err('请同时填写配位数和近邻元素。');
    if(el)element(el);if(neighbor)element(neighbor);
    const base=layer!=null?new Set(layersOf(m,tolerance)[positive(layer)-1]||[]):null;
    if(z&&(!Array.isArray(z)||z.length!==2||n(z[0])>n(z[1])))err('请核对高度范围。');
    let selected=m.atoms.flatMap((a,i)=>(!el||a.element===el)&&(!kind||(a.kind||a.element)===kind)&&(!group||a.group===group)&&
      (!base||base.has(i))&&(!z||(a.z>=z[0]&&a.z<=z[1]))?[i]:[]);
    if(around!=null||coordination!=null){
      const grid=spatial(m,cutoff),center=around==null?null:indices(m,[around])[0];
      m.atoms.forEach(grid.insert);
      selected=selected.filter(i=>{
        const seen=new Set();let near=false;
        grid.nearby(m.atoms[i],j=>{
          if(i===j)return;
          if(j===center)near=true;
          if(!neighbor||m.atoms[j].element===neighbor)seen.add(j);
          return coordination==null&&near;
        });
        return (center===null||near)&&(coordination==null||seen.size===coordination);
      });
    }
    if(connected!=null){
      const grid=spatial(m,3.5),queue=indices(m,[connected]),seen=new Set(queue);
      m.atoms.forEach(grid.insert);
      const overrides=new Map();
      for(const [a,b,o] of m.bondEdits||[])for(const [u,v] of [[a-1,b-1],[b-1,a-1]]){
        if(!overrides.has(u))overrides.set(u,new Map());
        overrides.get(u).set(v,o);
      }
      for(let k=0;k<queue.length;k++){
        const i=queue[k],links=overrides.get(i);
        if(links)for(const [j,order] of links)if(order&&!seen.has(j)){seen.add(j);queue.push(j);}
        grid.nearby(m.atoms[i],(j,d)=>{
          if(!seen.has(j)&&!links?.has(j)&&d<1.18*(radius(m.atoms[i])+radius(m.atoms[j]))){seen.add(j);queue.push(j);}
        });
      }
      selected=selected.filter(i=>seen.has(i));
    }
    return selected.map(i=>i+1);
  }
  function candidateModels(m,args){
    const {type,element:el,heights=[2],angles=[0],siteType='top',neighborCutoff=3.5}=args;
    if(!['vacancy','replace','adsorb'].includes(type))err('请选择空位、替换或吸附。');
    const chosen=args.indices?indices(m,args.indices):layersOf(m).at(-1);
    if(type==='adsorb'&&heights.some(h=>!(n(h)>0)))err('吸附高度应大于零。');
    let sites=args.sites||chosen.map(i=>[i+1]);
    const cap=Math.min(100,Math.floor(300000/(m.atoms.length+(args.atoms?.length||0))));
    const tooMany=()=>err('候选过多。请缩小选区或减少高度、角度组合，本次最多 '+cap+' 个。');
    if(type==='adsorb'&&!args.sites&&siteType!=='top'){
      sites=[];
      const space=spatial(m,neighborCutoff),links=new Map();
      for(const i of chosen){
        const neighbors=new Set();
        space.nearby(m.atoms[i],j=>{neighbors.add(j);});
        for(const j of neighbors){
          if(siteType==='bridge')sites.push([i+1,j+1]);
          else for(const k of links.get(j))if(neighbors.has(k)){sites.push([i+1,j+1,k+1]);if(sites.length>cap)tooMany();}
          if(sites.length>cap)tooMany();
        }
        links.set(i,neighbors);space.insert(m.atoms[i],i);
      }
    }
    const variants=[],seen=new Set();
    const addCandidate=(model,label,site)=>{
      // Compare coordinates at 10^-4 Å after fractional wrapping; do not merge chemically different KINDs.
      const reciprocal=m.cell&&dual(m.cell);
      const key=model.atoms.map(a=>{
        const p=reciprocal?cart(frac(pos(a),reciprocal).map((q,d)=>m.periodic[d]?wrap(q):q),m.cell):pos(a);
        return [a.kind||a.element,axesOf(a),a.group,...p.map(x=>Math.round(1e4*x))].join('/');
      }).sort().join('|');
      if(seen.has(key))return;
      seen.add(key);
      const index=variants.length+1;
      variants.push({index,site,label,model:{...model,name:m.name+'-'+type+'-'+index}});
    };
    if(sites.length*(type==='adsorb'?heights.length*angles.length:1)>cap)tooMany();
    for(const site of sites){
      if(type==='adsorb'){
        for(const height of heights)for(const degrees of angles){
          const next=edit(m,{...args,action:'adsorb',indices:site,height,degrees});
          addCandidate(next,'#'+site.join('+')+' · '+height+' Å · '+degrees+'°',site);
        }
      }else{
        const idx=indices(m,site);
        if(type==='replace'&&idx.every(i=>m.atoms[i].element===element(el)))continue;
        const next=edit(m,{action:type==='vacancy'?'delete':'replace',indices:site,element:el});
        addCandidate(next,(type==='vacancy'?'空位':el)+' · #'+site.join('+'),site);
      }
    }
    if(!variants.length)err('未找到候选，请检查选区、替换元素或近邻距离。');
    return variants;
  }
  const molarMass={H:1.008,D:2.014,C:12.011,N:14.007,O:15.999,F:18.998,Li:6.94,Na:22.99,Mg:24.305,Al:26.982,Si:28.085,P:30.974,S:32.06,Cl:35.45,K:39.098,Ca:40.078,Br:79.904,I:126.904};
  function fillMixture(m,args){
    if(!m.cell)err('请先设置晶胞。');
    if(!Array.isArray(args.components)||!args.components.length||args.components.length>16)err('请指定 1 至 16 种组分。');
    const interval=r=>Array.isArray(r)&&r.length===2&&n(r[0])>=0&&n(r[1])<=1&&r[0]<r[1]?r:err('区域需要 0 到 1 内递增的两个分数坐标。');
    const [lo,hi]=interval(args.region||[0,1]),ex=args.exclude&&interval(args.exclude);
    const width=hi-lo-(ex?Math.max(0,Math.min(hi,ex[1])-Math.max(lo,ex[0])):0);
    if(width<=0)err('所选区域完全位于排除区内。');
    const volume=width*det(m.cell),components=[];
    let next=m,total=m.atoms.length,seed=positive(args.seed??1,'随机种子');
    for(const [index,part] of args.components.entries()){
      const atoms=part.atoms||templates.find(t=>t.id===part.template)?.atoms||(part.element?[{element:part.element,x:0,y:0,z:0}]:null);
      if(!atoms?.length)err('请核对第 '+(index+1)+' 种分子或离子的名称。');
      if((part.count!=null)===(part.density!=null))err('每种组分请指定数量或质量密度，二选一。');
      const mass=part.mass??atoms.reduce((s,a)=>s+molarMass[a.element],0);
      if(part.density!=null&&(!Number.isFinite(mass)||mass<=0||n(part.density)<=0))err('密度和摩尔质量须为正值，未知元素请填写 mass。');
      const count=part.count==null?Math.round(part.density*volume*.602214076/mass):positive(part.count);
      if(!count)err('该密度对应的分子数小于半个，请扩大区域或指定数量。');
      bounded(total+=count*atoms.length);
      next=pack(next,{atoms,count,region:[lo,hi],exclude:ex,seed:seed+index,minDistance:args.minDistance});
      components.push({name:part.template||part.element||'fragment-'+(index+1),count,density:Number.isFinite(mass)?count*mass/(volume*.602214076):null});
    }
    const report={seed,volume,region:[lo,hi],exclude:ex||null,components,minDistance:args.minDistance??1.6};
    return {model:{...next,packing:report},report};
  }
  function session(){
    let current=null,serial=0,items=[],cursor=-1;
    const guard=version=>{if(version!=null&&version!==items[cursor]?.version)err('模型已更改，请重新读取后再操作。');};
    const requireModel=()=>current||err('请先创建模型，或从结构文件及当前帧导入。');
    function summary({includeAtoms=false,offset=0,limit=500}={}){
      const history=items.map(({version,action,model})=>({version,action,name:model?.name||'空白画布',atomCount:model?.atoms.length||0}));
      const canUndo=cursor>0||(cursor===0&&serial>=1&&items[0].version===1&&items[0].action==='place'),canRedo=cursor<items.length-1;
      if(!current)return {version:items[cursor]?.version||0,atomCount:0,history,canUndo,canRedo};
      if(!Number.isSafeInteger(offset)||offset<0)err('偏移量需要非负整数。');
      const z=positive(limit),composition={};
      for(const a of current.atoms)composition[a.element]=(composition[a.element]||0)+1;
      return {version:items[cursor].version,name:current.name,atomCount:current.atoms.length,cell:current.cell?.map(v=>v.slice())||null,periodic:current.periodic.slice(),composition,
        ...(current.bondEdits?.length?{bondEditCount:current.bondEdits.length}:{}),
        parentVersion:current.parentVersion,frameSource:current.frameSource,packing:current.packing,rules:current.rules,
        fixedCount:current.atoms.reduce((sum,a)=>sum+(a.fixed?1:0),0),
        history,canUndo,canRedo,
        ...(includeAtoms?{offset,atoms:current.atoms.slice(offset,offset+z).map((a,i)=>({...a,index:i+1+offset})),hasMore:offset+z<current.atoms.length}:{})};
    }
    function commit(model,action){
      const next=action==='clear'&&model===null?null:create(model);
      items=items.slice(0,cursor+1);items.push({model:next,action,version:++serial});
      while(items.length>50||items.length>2&&items.reduce((s,item)=>s+(item.model?.atoms.length||0),0)>300000)items.shift();
      cursor=items.length-1;current=next;
    }
    function invoke(op,args={}){
      guard(args.version);
      const key=op.replace(/^studio_structure_/,'');
      let warnings=[];
      if(key==='get')return summary({includeAtoms:true,...args});
      if(key==='check')return {...summary(),...check(requireModel(),args)};
      if(key==='export')return {...summary(),...serialize(requireModel(),args)};
      if(key==='draft')return {...summary(),...draft(requireModel(),args)};
      if(key==='create')commit(args,'create');
      else if(key==='place'&&!current)commit(args,'place');
      else if(key==='clear'&&current)commit(null,'clear');
      else if(key==='edit')commit(edit(requireModel(),args),args.action);
      else if(key==='import'){
        const imported=parse(args);commit(imported.model,'import');warnings=imported.warnings;
      }else if(key==='history'){
        const next=args.action==='undo'?cursor-1:args.action==='redo'?cursor+1:args.action==='restore'?items.findIndex(item=>item.version===args.targetVersion):-1;
        const blank=next===-1&&args.action==='undo'&&cursor===0&&items[0].version===1&&items[0].action==='place';
        if(!blank&&(next<0||next>=items.length))err('未找到保留的模型版本。');
        cursor=next;current=items[cursor]?.model||null;
      }else err('未知的建模方法。');
      return {...summary(),warnings};
    }
    function archive(){
      return items.length?{schema:1,cursor,serial,items:items.slice()}:undefined;
    }
    function restore(doc){
      if(!doc)return;
      if(doc.schema!==1||!Array.isArray(doc.items)||!doc.items.length||doc.items.length>50||
        !Number.isInteger(doc.cursor)||doc.cursor< -1||(doc.cursor===-1&&doc.items[0]?.action!=='place')||doc.cursor>=doc.items.length)err('无效的建模历史。');
      let last=0,total=0;
      const next=doc.items.map(item=>{
        if(positive(item.version)<=last)err('模型版本顺序无效。');
        last=item.version;total+=item.model?.atoms?.length||0;
        if(total>300000)err('建模历史过大。');
        return {version:item.version,action:text(item.action),model:item.action==='clear'&&item.model===null?null:create(item.model)};
      });
      items=next;cursor=doc.cursor;serial=Math.max(last,positive(doc.serial));current=items[cursor]?.model||null;
    }
    function applyWorkerResult(model,action,version){
      guard(version);commit(model,action);return {...summary(),warnings:[]};
    }
    return {invoke,summary,archive,restore,applyWorkerResult,model:()=>current};
  }
  return {elements:names.slice(),manualGroups,linkedSnapshot,frameModel,selectRule,candidateModels,fillMixture,layersOf,tools,formats,templates,session,create,edit,parse,serialize,measure,check,xyz,draft,labelPbc,indices,cart,dual,frac,setGeometry,saturateH,relaxContacts};
});

