// SPDX-License-Identifier: GPL-2.0-or-later
// Local XYZ renderer with orthographic and perspective cameras. All positions in Å. The display copy is
// deliberately separate from parsed coordinates and from the source file.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MoleculeViewer = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const elements = 'X H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  // colour, approximate covalent radius, ball radius, space-filling radius
  const spec = {
    H:['#F6FAFF',.31,.30,1.20], He:['#A0E0EF',.28,.33,1.40],
    Li:['#B087F9',1.28,.57,1.82], Be:['#A6D153',.96,.52,1.53],
    B:['#F7AE8E',.84,.49,1.92], C:['#3E4E60',.76,.50,1.70],
    N:['#3365DB',.71,.47,1.55], O:['#EB4C53',.66,.455,1.52],
    F:['#38BF89',.57,.44,1.47], Ne:['#7DE1EE',.58,.45,1.54],
    Na:['#9865E8',1.66,.62,2.27], Mg:['#72C753',1.41,.59,1.73],
    Al:['#AEB5C5',1.21,.59,1.84], Si:['#D79C5F',1.11,.58,2.10],
    P:['#F8913A',1.07,.56,1.80], S:['#EDBC1F',1.05,.56,1.80],
    Cl:['#46BA57',1.02,.55,1.75], Ar:['#84D2E1',1.06,.56,1.88],
    K:['#985BDA',2.03,.73,2.75], Ca:['#70BE3E',1.76,.70,2.31],
    Ti:['#8FA6BA',1.60,.64,2.11], Cr:['#7998BD',1.39,.63,2.05],
    Mn:['#AA82B8',1.39,.63,2.05], Fe:['#C97441',1.32,.64,2.04],
    Co:['#67759A',1.26,.63,2.00], Ni:['#4DB785',1.24,.62,1.97],
    Cu:['#BD733D',1.32,.62,1.96], Zn:['#6A80B7',1.22,.62,2.01],
    Br:['#A64737',1.20,.57,1.85], Ag:['#AFBECB',1.45,.65,2.11],
    Sn:['#398CD0',1.39,.68,2.17], I:['#915CB1',1.39,.61,1.98],
    Pt:['#A1ACB6',1.36,.64,2.13], Au:['#E7AE29',1.36,.64,2.14],
    Pb:['#6586AE',1.46,.68,2.02], X:['#8CA3B6',.90,.5,1.75]
  };
  // Give species without a custom style a stable display colour. Preserve
  // the previous generic radii rather than treating a palette as chemistry.
  elements.forEach((symbol,z)=>{
    if(spec[symbol])return;
    const hue=z*137.507764/360;
    const rgb=[0,2/3,1/3].map(offset=>Math.round(148+68*Math.cos((hue+offset)*2*Math.PI)));
    const color='#'+rgb.map(x=>x.toString(16).padStart(2,'0')).join('');
    spec[symbol]=[color,...spec.X.slice(1)];
  });
  spec.D=spec.T=spec.H;
  const info = s => spec[s] || spec.X;
  const clamp = (a,lo,hi) => Math.max(lo,Math.min(a,hi));
  const norm = (s) => {
    if (/^\d+$/.test(s)) return elements[Number(s)] || 'X';
    const token = s.match(/^[A-Za-z]{1,2}/);
    if (!token) return 'X';
    const v = token[0][0].toUpperCase() + token[0].slice(1).toLowerCase();
    return elements.includes(v) || v==='D' || v==='T' ? v : v[0];
  };

  // Parse a whole trajectory in one pass without keeping split text per frame.
  function parseXYZ(text) {
    if (typeof text !== 'string') throw new Error('请载入 XYZ 格式的文本。');
    let at = text.charCodeAt(0)===0xfeff ? 1 : 0, line = 0;
    function next() {
      if (at>=text.length) return null;
      const start=at, end=text.indexOf('\n',at);
      at = end<0 ? text.length : end+1;
      line++;
      return text.slice(start,end<0?text.length:end).trim();
    }
    const frames=[], comments=[], steps=[], symbols=[], counts=new Map();
    while(at < text.length) {
      const header=next();
      if(!header) continue;
      const n=Number(header);
      if(!/^\d+$/.test(header) || !Number.isSafeInteger(n) || n<1 || n>(text.length-at)/5)
        throw new Error('第 '+line+' 行的 XYZ 原子数不正确，或该帧数据不完整。');
      if(frames.length && n!==symbols.length)
        throw new Error('第 '+(frames.length+1)+' 帧原子数变化。请分别打开不同体系的轨迹。');
      const comment=next();
      if(comment===null) throw new Error('XYZ 缺少帧注释行。');
      comments.push(comment);
      const step=comment.match(/(?:^|[\s,;])(?:i|(?:md[\s_-]*)?step)(?:[\s_-]+number)?\s*(?:=|:)?\s*(\d+)\b/i);
      steps.push(step?Number(step[1]):null);
      const coords=new Float64Array(3*n);
      for(let i=0;i<n;i++) {
        const row=next();
        if(!row) throw new Error('第 '+(frames.length+1)+' 帧缺少原子 '+(i+1)+' 的坐标。');
        const a=row.split(/\s+/,4), s=norm(a[0]);
        if(!frames.length) {symbols.push(s);counts.set(s,1+(counts.get(s)||0));}
        else if(symbols[i]!==s) throw new Error('第 '+line+' 行原子顺序发生变化。请按体系分开导入。');
        if (a.length<4) throw new Error('第 '+line+' 行需要元素符号和三个坐标。');
        for(let d=0;d<3;d++) {
          const v=Number(a[d+1].replace(/[dD]/,'E'));
          if(!Number.isFinite(v) || Math.abs(v)>1e12) throw new Error('第 '+line+' 行含有无效坐标。');
          coords[i*3+d]=v;
        }
      }
      frames.push(coords);
    }
    if(!frames.length) throw new Error('未找到 XYZ 帧。请检查文件格式。');
    return {frames,symbols,meta:{frames:frames.length,atoms:symbols.length,comments,steps,
      elements:Array.from(counts,([symbol,count])=>({symbol,count,color:info(symbol)[0]}))}};
  }

  const dims=[0,1,2];
  const triple=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
  const diagonal=v=>v.map((x,i)=>dims.map(j=>j===i?x:0));
  function basis(options={},frame=0) {
    const vectors=options.frameVectors?.[frame]||options.vectors||
      (triple(options.cell)&&options.cell.every(x=>x>0)?diagonal(options.cell):null);
    if(!Array.isArray(vectors)||vectors.length!==3||!vectors.every(triple))return null;
    const [a,b,c]=vectors;
    const cross=(x,y)=>dims.map(i=>x[(i+1)%3]*y[(i+2)%3]-x[(i+2)%3]*y[(i+1)%3]);
    const adj=[cross(b,c),cross(c,a),cross(a,b)];
    const det=adj[0].reduce((s,x,i)=>s+x*a[i],0);
    if(!Number.isFinite(det)||Math.abs(det)<1e-12)return null;
    const lengths=vectors.map(v=>Math.hypot(...v));
    const aligned=vectors.every((v,i)=>v.every((x,j)=>i===j?x>0:Math.abs(x)<1e-10));
    return {vectors:vectors.map(v=>v.slice()),cell:aligned?lengths:null,lengths,
      origin:triple(options.origin)?options.origin.slice():[0,0,0],
      inverse:adj.map(row=>row.map(x=>x/det))};
  }
  function enclosingCell(coords) {
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<coords.length;i++){
      const d=i%3;
      lo[d]=Math.min(lo[d],coords[i]);hi[d]=Math.max(hi[d],coords[i]);
    }
    return {origin:lo.map(x=>x-1),cell:hi.map((x,d)=>x-lo[d]+2)};
  }
  function cornersOf({vectors,origin}) {
    return Array.from({length:8},(_,i)=>origin.map((x,d)=>vectors.reduce((n,v,j)=>n+(i&(1<<j)?v[d]:0),x)));
  }
  function selectionSet(current,next,mode='replace'){
    const out=new Set(mode==='replace'?[]:current);
    for(const i of next){
      if(mode==='subtract'||(mode==='toggle'&&out.has(i)))out.delete(i);
      else out.add(i);
    }
    return [...out];
  }

  // Optional orthorhombic display wrapping. Keep nearby hydrogens with their
  // closest heavy atom, even when a water molecule straddles a boundary.
  function displayCoordinates(raw, symbols, options) {
    if(!options?.wrap)return raw;
    const box=basis(options,options.frame||0);
    if(!box)return raw;
    const {cell,origin,vectors,inverse}=box;
    const axes=String(options.periodic ?? 'XYZ').toUpperCase();
    if(!axes)return raw;
    if(!cell){
      // Map the periodic fractional coordinates into [0,1) in the actual
      // lattice basis. Never apply an orthorhombic shortcut to skew cells.
      const q=raw.slice();
      for(let i=0;i<q.length;i+=3){
        for(const d of dims)if(axes.includes('XYZ'[d])){
          const t=Math.floor(inverse[d].reduce((n,x,j)=>n+x*(raw[i+j]-origin[j]),0));
          for(const j of dims)q[i+j]-=vectors[d][j]*t;
        }
      }
      return q;
    }
    const lengths=[0,1,2].map(d=>axes.includes('XYZ'[d]) && Number(cell[d])>0 ? Number(cell[d]) : 0);
    const p=raw.slice();
    for(let i=0;i<p.length;i++) {
      const len=lengths[i%3];
      if(len) p[i]-=len*Math.floor((p[i]-origin[i%3])/len);
    }
    const h = s=>s==='H'||s==='D'||s==='T';
    // Query wrapped heavy atoms in spatial bins. Ghost images are unnecessary
    // here: map each query bin periodically via the orthorhombic bin count.
    const divisions=lengths.map(v=>v ? Math.max(1,Math.floor(v/1.36)):0);
    const width=lengths.map((v,d)=>v ? v/divisions[d] : 1.36);
    const bins=new Map();
    const key=(x,y,z)=>[x,y,z].map((v,d)=>divisions[d]?(v+divisions[d])%divisions[d]:v).join('/');
    function bin(i,d){return Math.floor((p[i*3+d]-origin[d])/width[d]);}
    for(let i=0;i<symbols.length;i++) if(!h(symbols[i])) {
      const k=key(bin(i,0),bin(i,1),bin(i,2));
      if(!bins.has(k)) bins.set(k,[]);
      bins.get(k).push(i);
    }
    for(let i=0;i<symbols.length;i++) if(h(symbols[i])) {
      let min=1.36*1.36, offsets=null;
      const x=bin(i,0),y=bin(i,1),z=bin(i,2);
      for(let a=x-1;a<=x+1;a++) for(let b=y-1;b<=y+1;b++) for(let c=z-1;c<=z+1;c++){
        const list=bins.get(key(a,b,c));
        if(!list) continue;
        for(const j of list) {
          const shift=[0,0,0]; let r=0;
          for(let d=0;d<3;d++) {
            const dx=p[i*3+d]-p[j*3+d], len=lengths[d];
            shift[d]=len ? -len*Math.round(dx/len) : 0;
            r+=(dx+shift[d])**2;
          }
          if (r<min) {min=r;offsets=shift;}
        }
      }
      if(offsets) for(let d=0;d<3;d++) p[i*3+d]+=offsets[d];
    }
    return p;
  }

  // Geometric hints for visualization, not chemical assignments. No periodic
  // bonds are drawn across opposite edges of the displayed cell.
  function inferBonds(coords, symbols) {
    const bins=new Map(), edges=[], radii=symbols.map(s=>info(s)[1]);
    const width=2*radii.reduce((a,b)=>Math.max(a,b),0)+.32;
    const key=(x,y,z)=>x+','+y+','+z;
    for(let i=0;i<symbols.length;i++) {
      const x=coords[3*i], y=coords[3*i+1], z=coords[3*i+2];
      const bx=Math.floor(x/width), by=Math.floor(y/width), bz=Math.floor(z/width);
      for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) for(let c=-1;c<=1;c++) {
        const group=bins.get(key(bx+a,by+b,bz+c));
        if(!group) continue;
        for(const j of group) {
          const d2=(x-coords[j*3])**2+(y-coords[j*3+1])**2+(z-coords[j*3+2])**2;
          const sum=radii[i]+radii[j];
          // Absolute allowance prevents H2 loss and avoids overconnecting
          // large-radius metal sites.
          if(d2<.12 || d2>(sum+Math.min(.32,.16*sum+.09))**2) continue;
          edges.push([j,i]);
        }
      }
      const k=key(bx,by,bz);
      if(!bins.has(k)) bins.set(k,[]);
      bins.get(k).push(i);
    }
    return edges;
  }

  // Keep explicit and suppressed bonds separate from distance-based inference.
  function styledBonds(coords,symbols,edits,groups){
    const inferred=inferBonds(coords,symbols);
    if(!edits?.length)return inferred;
    const manual=new Map(),n=symbols.length;
    for(const [a,b,order] of edits){
      if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b<=a||b>n||!Number.isInteger(order)||order<0||order>3)continue;
      manual.set((a-1)*n+b-1,[a-1,b-1,order]);
    }
    // A fully drawn path already specifies its edges. A nearby pair of
    // endpoints should not grow a spurious shortcut across the fragment.
    const edges=inferred.filter(([a,b])=>!manual.has(a*n+b)&&(groups?.[a]==null||groups[a]!==groups[b]));
    for(const edge of manual.values())if(edge[2])edges.push(edge);
    return edges;
  }
  // Rows are camera right, up, and direction toward the observer.
  function viewMatrix(view) {
    if(view==='x') return [0,1,0,0,0,1,1,0,0];
    if(view==='y') return [-1,0,0,0,0,1,0,1,0];
    if(view==='z') return [1,0,0,0,1,0,0,0,1];
    const a=.55, e=.32, ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
    return rotate([ca,sa,0,-sa*se,ca*se,ce,sa*ce,-ca*ce,se],0,1,-.20);
  }
  function rotate(m,i,j,theta) {
    const n=m.slice(), c=Math.cos(theta),s=Math.sin(theta);
    for(let k=0;k<3;k++) {
      n[3*i+k]=m[3*i+k]*c-m[3*j+k]*s;
      n[3*j+k]=m[3*i+k]*s+m[3*j+k]*c;
    }
    return n;
  }
  const materials=Object.freeze({metal:'金属',prism:'流光',ceramic:'陶瓷',classic:'普通',satin:'磨砂',chrome:'铬镜',opal:'珠光',toon:'插画',custom:'自定义'});
  const validMaterial=name=>Object.hasOwn(materials,name);
  const customDefaults=Object.freeze({base:'metal',gloss:50,reflection:50,brightness:100,saturation:100,tint:'#9ee7ff',mix:0});
  function normalizeMaterial(config,previous=customDefaults){
    const next={...previous};
    if(!config||typeof config!=='object')return next;
    if(validMaterial(config.base)&&config.base!=='custom')next.base=config.base;
    if(typeof config.tint==='string'&&/^#[0-9a-f]{6}$/i.test(config.tint))next.tint=config.tint.toLowerCase();
    for(const key of ['gloss','reflection','brightness','saturation','mix']){
      if(!Number.isFinite(config[key]))continue;
      next[key]=clamp(config[key],key==='brightness'?40:0,key==='brightness'||key==='saturation'?160:100);
    }
    return next;
  }
  const renderDefaults=Object.freeze({projection:'orthographic',bond:'inherit',ao:0,shadow:0,blur:0,focus:50,
    lightAngle:0,intensity:100,clipAxis:'off',clipMin:0,clipMax:100});
  function renderOptions(patch={},previous=renderDefaults){
    const next={...previous};
    if(['orthographic','perspective'].includes(patch.projection))next.projection=patch.projection;
    if(patch.bond==='inherit'||validMaterial(patch.bond)&&patch.bond!=='custom')next.bond=patch.bond;
    if(['off','X','Y','Z','A','B','C'].includes(patch.clipAxis))next.clipAxis=patch.clipAxis;
    for(const k of ['ao','shadow','blur','focus','lightAngle','intensity','clipMin','clipMax']){
      if(!Number.isFinite(patch[k]))continue;
      next[k]=clamp(patch[k],k==='lightAngle'?-180:k==='intensity'?20:0,k==='lightAngle'||k==='intensity'?180:100);
    }
    if(next.clipMin>next.clipMax)throw Error('剖面起点须小于或等于终点。');
    return next;
  }
  const spriteSize=192;
  const lighting=new Map();
  // A material capture is independent of the chemical species. Cache three
  // reflected-light channels and the diffuse term for each surface normal,
  // then tint them with the actual element or user-assigned colour.
  function lightMap(material,n,maps) {
    if(maps.has(material))return maps.get(material);
    const map=new Float32Array(n*n*4),glints=new Float32Array(n*n);
    const ceramic=material==='ceramic',prism=material==='prism';
    const rimRGB=prism?[124,196,255]:[220,222,255];
    const edgeRGB=prism?[255,149,102]:[201,242,161];
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=(2*i+1)/n-1,y=(2*j+1)/n-1,r2=x*x+y*y;
      if(r2>=1)continue;
      const z=Math.sqrt(1-r2),k=4*(j*n+i);
      const key=Math.max(0,-.48*x-.79*y+.39*z),rim=(1-z)**2.4;
      // Keep the pigment, neutral specular highlight and environment light
      // separate so gloss and reflection remain independent in the editor.
      const ix=j*n+i;
      if(material==='satin'){
        const diffuse=Math.max(0,-.52*x-.52*y+.67*z);
        const grain=(Math.sin(73.17*i+28.47*j)*43758.5453)%1;
        map[k]=.52+.50*diffuse+.08*z-.16*rim+.029*grain;
        glints[ix]=20*diffuse**5+5;
        map[k+1]=9*rim;map[k+2]=11*rim;map[k+3]=16*rim;
        continue;
      }
      if(material==='chrome'){
        // Curved studio horizon, overhead strip light and two side reflectors.
        const h=2*y*z+.16*x+.13;
        const sky=1/(1+Math.exp(30*h)),horizon=Math.exp(-((h/.064)**2));
        const ground=Math.exp(-(((h-.82)/.16)**2));
        const left=Math.exp(-(((x+.68+.15*y)/.084)**4+((y+.23)/.64)**4));
        const right=Math.exp(-(((x-.74-.24*y)/.096)**4+((y+.09)/.55)**4));
        const panel=Math.exp(-(((x+.18)/.48)**6+((y+.59-.22*x)/.065)**4));
        map[k]=.32+.35*sky+.15*key+.19*ground;
        glints[ix]=195*panel+185*left+102*right+95*horizon;
        map[k+1]=76*sky+63*ground+150*rim;
        map[k+2]=88*sky+55*ground+156*rim;
        map[k+3]=106*sky+52*ground+165*rim;
        continue;
      }
      if(material==='opal'){
        const soft=Math.max(0,-.39*x-.49*y+.78*z);
        const sheen=(1-z)**.7,phase=8.8*sheen+2.1*x-1.4*y;
        map[k]=.58+.49*soft+.08*z-.15*rim;
        glints[ix]=127*soft**48+42*soft**7+22*rim;
        for(let c=0;c<3;c++)map[k+1+c]=(18+57*sheen)*(1.04+.94*Math.cos(phase+2.094*c));
        continue;
      }
      if(material==='toon'){
        const face=-.46*x-.59*y+.67*z;
        const band=face>.65?1.03:face>.13?.83:.54;
        const edge=r2>.916;
        map[k]=edge?.14:band;
        glints[ix]=!edge&&((x+.35)/.195)**2+((y+.48)/.103)**2<1?159:0;
        map[k+1]=edge?5:8;map[k+2]=edge?6:9;map[k+3]=edge?12:16;
        continue;
      }
      if(ceramic){
        const soft=Math.max(0,-.37*x-.44*y+.82*z);
        map[k]=.42+.62*key+.095*z-.18*rim;
        glints[ix]=59*soft**14+23*soft**46;
        map[k+1]=map[k+2]=18*rim;map[k+3]=25*rim;
        continue;
      }
      const broad=Math.exp(-((x+.31)**2/.13+(y+.5)**2/.072));
      const softbox=Math.exp(-(((x+.30+y*.11)/.32)**6+((y+.50-x*.095)/.104)**4));
      const bounce=Math.exp(-(((y-.67+.15*x)/.135)**2));
      const under=Math.exp(-(((y-.83)/.06)**2))*.30;
      const side=Math.exp(-(((x+.83-.1*y)/.052)**2+((y+.03)/.51)**4));
      const strip=Math.exp(-(((x-.76-.14*y)/.083)**2+((y+.24)/.52)**4));
      const right=Math.exp(-((x-.645)**2/.083+(y+.32)**2/.32));
      const shade=Math.exp(-(((y-.24+.24*x)/.26)**2));
      map[k]=.31+.66*key+.17*broad+.105*z-.16*shade+under;
      glints[ix]=255*(.28*broad+.72*softbox+.46*side);
      for(let c=0;c<3;c++){
        map[k+c+1]=edgeRGB[c]*(.48*strip+.24*right+.22*bounce)
          +rimRGB[c]*(.64*rim+.13*side+.17*bounce);
      }
    }
    const result={map,glints};
    maps.set(material,result);
    return result;
  }
  function shadeSurface(color,material,dark,n,maps,custom) {
    const {map,glints}=lightMap(material,n,maps),pixels=new Uint8ClampedArray(n*n*4);
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    const saturation=(Math.max(...rgb)-Math.min(...rgb))/255;
    const reflection=(dark?1:.87)*(1-.33*saturation);
    // Neutral pigments pick up more of the studio sky than saturated ones.
    const sky=['ceramic','satin','toon','opal','chrome'].includes(material)?0:85*(1-saturation)**2*(1-Math.max(...rgb)/255);
    const gloss=custom.gloss/50,environment=custom.reflection/50;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=4*(j*n+i);
      if(!map[k])continue;
      const x=(2*i+1)/n-1,y=(2*j+1)/n-1;
      const shine=glints[j*n+i]*gloss;
      for(let c=0;c<3;c++)pixels[k+c]=(rgb[c]+sky*environment)*map[k]+reflection*(shine+environment*map[k+1+c]);
      pixels[k+3]=Math.min(255,255*(1-Math.sqrt(x*x+y*y))*n/2);
    }
    return pixels;
  }
  function gradeSurface(pixels,custom){
    if(custom.brightness===100&&custom.saturation===100&&!custom.mix)return;
    const bright=custom.brightness/100,sat=custom.saturation/100,mix=custom.mix/100;
    const tint=[1,3,5].map(i=>parseInt(custom.tint.slice(i,i+2),16));
    for(let k=0;k<pixels.length;k+=4){
      if(!pixels[k+3])continue;
      const luma=.2126*pixels[k]+.7152*pixels[k+1]+.0722*pixels[k+2];
      for(let c=0;c<3;c++){
        const rgb=luma+(pixels[k+c]-luma)*sat;
        // Colour the reflected light while retaining differences between pigments.
        pixels[k+c]=bright*(rgb*(1-.78*mix)+tint[c]*.78*mix*(.19+.81*luma/210));
      }
    }
  }
  function makeSprite(color,dark,material,custom,size,maps) {
    if(material!=='classic'){
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d'),data=ctx.createImageData(size,size);
      data.data.set(shadeSurface(color,material,dark,size,maps,custom));
      gradeSurface(data.data,custom);
      ctx.putImageData(data,0,0);
      return canvas;
    }
    // Precompute continuous directional light, soft fill, two specular lobes
    // and a darkened grazing angle on a true sphere, once per element.
    const canvas=document.createElement('canvas');
    if(size===spriteSize)size=160;
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d'), data=ctx.createImageData(size,size);
    const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
    for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
      const x=(2*i+1)/size-1,y=(2*j+1)/size-1,r2=x*x+y*y;
      if(r2>=1) continue;
      const z=Math.sqrt(1-r2), offset=4*(i+j*size);
      const diffuse=Math.max(0,-.44*x-.59*y+.67*z);
      // In the dark viewport a broad overhead key and a much softer back
      // light separate neighbouring spheres without an outline or glow.
      const key=Math.max(0,-.292*x-.417*y+.861*z);
      const bounce=Math.max(0,.76*x+.38*y+.525*z);
      const rim=dark ? Math.max(0,.935*x-.35*y-.16*z)**3 : 0;
      const gloss=((dark?.64*key**54+.13*key**10:.67*key**37)*custom.gloss+
        (dark?.1*bounce**18+.32*rim:.15*bounce**15)*custom.reflection)/50;
      const light=dark ? .35+.71*diffuse+.085*z+.06*bounce-.12*(1-z)**3
        : .57+.49*diffuse+.10*z-.15*(1-z)**3;
      for(let c=0;c<3;c++) {
        const base=rgb[c]*light+(dark ? 3+c*2 : [1,5,12][c])*(1-diffuse);
        data.data[offset+c]=base+(255-base)*gloss;
      }
      data.data[offset+3]=Math.min(255,255*(1-Math.sqrt(r2))*size/2);
    }
    gradeSurface(data.data,custom);
    ctx.putImageData(data,0,0);
    return canvas;
  }
  function create(container,callbacks={}) {
    if(!container || typeof container.appendChild!=='function') throw new Error('查看器需要一个 DOM 容器。');
    const canvas=document.createElement('canvas'), screen=canvas.getContext('2d');
    if(!screen) throw new Error('当前设备缺少 Canvas 2D 支持。');
    canvas.style.cssText='display:block;width:100%;height:100%;touch-action:none;user-select:none;cursor:grab;outline-offset:-3px;';
    canvas.tabIndex=0;canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','三维结构，左拖旋转，右拖平移，右击菜单，Shift 左拖框选，Ctrl 增选，Alt 减选，滚轮缩放，点两个原子测距，双击复位。');
    container.appendChild(canvas);
    let model=null, current=0, options={}, positions=[], bonds=[], points=[], selected=[], hover=-1;
    let W=0,H=0,ratio=1,renderId=0,disposed=false,drag=null,didMove=false;
    let defaults={},box=null,corners=[],radiusScale=1;
    const hidden=new Set(),colors=new Map(),species=new Map(),opacities=new Map();
    let render=renderOptions(callbacks.render),tracks=[],extent=1,rangeMin=[],rangeMax=[],revision=0;
    function setRender(patch){
      const next=renderOptions(patch,render);
      if(next.intensity!==render.intensity)sprites.clear();
      const projectionChange=next.projection!==render.projection;
      render=next;
      if(projectionChange&&magnification===1)refit();
      emit('model-state',{kind:'render'});schedule();
    }
    function styleAtoms(indices,{color,opacity}={}){
      const ids=Array.from(indices||[]);
      if(!ids.length||!ids.every(valid))throw Error('请选择当前结构中的原子。');
      if(color!=null&&!/^#[0-9a-f]{6}$/i.test(color))throw Error('原子颜色须为六位十六进制色值。');
      if(opacity!==undefined&&!(Number.isFinite(opacity)&&opacity>=0&&opacity<=1))throw Error('不透明度须在 0 和 1 之间。');
      for(const i of ids){
        if(color!==undefined){if(color===null)colors.delete(i);else colors.set(i,color);}
        if(opacity!==undefined){if(opacity===1)opacities.delete(i);else opacities.set(i,opacity);}
      }
      emit('model-state',{kind:'colors'});schedule();
    }
    function setTrails(frames,indices){
      if(!frames?.length||!indices?.length){tracks=[];schedule();return;}
      const ids=[...new Set(indices)],n=model?.symbols.length;
      if(!n||!ids.every(valid)||frames.some(a=>a?.length!==3*n))throw Error('轨迹与当前原子编号不一致。');
      // Retain only the selected sites. Do not join wrapped images through the cell.
      const result=ids.map(i=>({i,path:new Float64Array(frames.length*3)}));
      frames.forEach((frame,t)=>{
        const p=displayCoordinates(frame,model.symbols,{...options,frame:t});
        for(const {i,path} of result)for(let d=0;d<3;d++){
          const x=p[3*i+d];if(!Number.isFinite(x))throw Error('历史轨迹中有无效坐标。');
          path[3*t+d]=x;
        }
      });
      tracks=result;schedule();
    }
    const colorOf=p=>colors.get(p.i)||species.get(p.symbol)||info(p.symbol)[0];
    let matrix=viewMatrix('iso'), origin=[0,0,0], scale=1, magnification=1, panX=0, panY=0;
    let dark=!!callbacks.dark,background=callbacks.background,glow='';
    function setBackground(value,night,glowColor){
      if(value!=='transparent'&&!/^#[a-f\d]{6}$/i.test(value))return;
      const nextGlow=/^#[a-f\d]{6}$/i.test(glowColor)?glowColor:'';
      if(background===value&&dark===night&&glow===nextGlow)return;
      background=value;glow=nextGlow;
      if(dark!==night){dark=night;sprites.clear();plane=null;}
      schedule();
    }
    let style='ball',pendingFit=false,grid=!!callbacks.grid,plane=null;
    let material=validMaterial(callbacks.material)?callbacks.material:'metal';
    let custom=normalizeMaterial(callbacks.customMaterial);
    const sprites=new Map(), cache=new Map();
    const dot=(j,x,y,z)=>matrix[j]*x+matrix[j+1]*y+matrix[j+2]*z;
    const ballRadius=symbol=>radiusScale*(style==='stick'?.173:info(symbol)[style==='space'?3:2]);
    function worldPoint(i) {
      const x=positions[3*i]-origin[0],y=positions[3*i+1]-origin[1],z=positions[3*i+2]-origin[2];
      return [dot(0,x,y,z),dot(3,x,y,z),dot(6,x,y,z)];
    }
    const transform=v=>[0,3,6].map(d=>dot(d,v[0]-origin[0],v[1]-origin[1],v[2]-origin[2]));
    const perspective=z=>render.projection==='perspective'?1/Math.max(.12,1-z/(3.4*extent)):1;
    function cameraPoint(v,k){
      const [x,y,z]=transform(v),q=k*perspective(z);
      return [W/2+panX+q*x,H/2+panY-q*y,z];
    }
    function clipped(v){
      const axis=render.clipAxis;
      if(axis==='off')return false;
      const d='XYZ'.indexOf(axis);
      let frac;
      if(d>=0){
        frac=rangeMax[d]===rangeMin[d] ? .5 : (v[d]-rangeMin[d])/(rangeMax[d]-rangeMin[d]);
      }else{
        if(!box)return false;
        frac=box.inverse['ABC'.indexOf(axis)].reduce((sum,x,j)=>sum+x*(v[j]-box.origin[j]),0);
      }
      return frac*100<render.clipMin-1e-8||frac*100>render.clipMax+1e-8;
    }
    function recenter() {
      if(!model) return;
      const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<positions.length;i++) {
        const d=i%3;
        low[d]=Math.min(low[d],positions[i]);high[d]=Math.max(high[d],positions[i]);
      }
      origin=low.map((x,i)=>(x+high[i])/2);
      rangeMin=low;rangeMax=high;
      extent=Math.max(2,Math.hypot(...high.map((x,i)=>(x-low[i])/2)));
      for(const v of corners)extent=Math.max(extent,Math.hypot(...v.map((x,i)=>x-origin[i])));
    }
    function refit(only=null) {
      if (!model || !W || !H) {pendingFit=true;return;}
      let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
      for(let i=0;i<model.symbols.length;i++) {
        if(hidden.has(i)||only&&!only.has(i))continue;
        if(render.clipAxis!=='off'&&clipped(positions.subarray(3*i,3*i+3)))continue;
        const [u,v,z]=worldPoint(i),q=perspective(z),x=u*q,y=v*q,r=ballRadius(model.symbols[i])*q;
        left=Math.min(left,x-r);right=Math.max(right,x+r);
        bottom=Math.min(bottom,y-r);top=Math.max(top,y+r);
      }
      if(!only)for(const v of corners){
        const [u,w,z]=transform(v),x=u*perspective(z),y=w*perspective(z);
        left=Math.min(left,x);right=Math.max(right,x);
        bottom=Math.min(bottom,y);top=Math.max(top,y);
      }
      if(left===Infinity)return;
      // Leave room for the overlaid title, orientation controls and ruler in the project viewport.
      const inStage=container.parentElement?.id==='stage';
      scale=Math.min((W*(inStage ? .81 : .91))/Math.max(4,right-left),(H*(inStage ? .78 : .90))/Math.max(4,top-bottom));
      panX=-(right+left)*scale/2;panY=(top+bottom)*scale/2;
      magnification=1;pendingFit=false;
    }
    function updateFrame() {
      box=basis(options,current);
      corners=box&&options.showBox?cornersOf(box):[];
      let item=cache.get(current);
      if(!item) {
        const coords=displayCoordinates(model.frames[current],model.symbols,{...options,frame:current});
        item={coords,edges:style==='space'?null:styledBonds(coords,model.symbols,options.bondEdits,options.bondGroups)};
        cache.set(current,item);
        if(cache.size>8) cache.delete(cache.keys().next().value);
      } else if(!item.edges && style!=='space') item.edges=styledBonds(item.coords,model.symbols,options.bondEdits,options.bondGroups);
      positions=item.coords;bonds=item.edges||[];plane=null;
    }
    function project() {
      const k=scale*magnification;
      points=model.symbols.map((symbol,i)=>{
        const [x,y,z]=worldPoint(i);
        const q=perspective(z),alpha=opacities.get(i)??1;
        const invisible=hidden.has(i)||!alpha||(render.clipAxis!=='off'&&clipped(positions.subarray(i*3,i*3+3)));
        return {i,x:W/2+panX+x*k*q,y:H/2+panY-y*k*q,z:z*k,r:Math.max(.65,k*q*ballRadius(symbol)),symbol,q,alpha,invisible};
      });
    }
    // Display guide only. The plane is always below the visible spheres
    // in model Z. Its spacing and extent do not represent a simulation cell.
    function gridPlane() {
      let z=Infinity,x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
      for(let i=0;i<model.symbols.length;i++){
        const x=positions[3*i],y=positions[3*i+1],r=ballRadius(model.symbols[i]);
        x0=Math.min(x0,x-r);x1=Math.max(x1,x+r);
        y0=Math.min(y0,y-r);y1=Math.max(y1,y+r);
        z=Math.min(z,positions[3*i+2]-r);
      }
      const span=Math.max(4,x1-x0,y1-y0);
      // Select a 1/2/5 spacing in Å, with a bounded line count at all scales.
      const unit=10**Math.floor(Math.log10(span/9));
      const spacing=unit*[1,2,5,10].find(v=>unit*v>=span/9);
      return {x:(x0+x1)/2,y:(y0+y1)/2,z:z-.24,span,spacing};
    }
    function drawGrid(ctx,k) {
      const face=Math.abs(matrix[8]);
      if(!grid||face<.025)return;
      if(!plane)plane=gridPlane();
      const {x,y,z,span,spacing}=plane;
      const cx=W/2+panX+k*dot(0,x-origin[0],y-origin[1],z-origin[2]);
      const cy=H/2+panY-k*dot(3,x-origin[0],y-origin[1],z-origin[2]);
      const radius=span*1.08,limit=Math.floor(radius/spacing);
      const opacity=clamp((face-.025)*4,0,1)*clamp(k*spacing/8,0,1);
      ctx.save();
      // Project the two actual XY basis vectors. The shadow is broad and
      // follows the same affine projection as the grid, even while rotating.
      const ux=k*matrix[0],uy=-k*matrix[3],vx=k*matrix[1],vy=-k*matrix[4];
      if(dark && matrix[8]>0 && render.projection==='orthographic') {
        ctx.save();ctx.transform(ux,uy,vx,vy,cx,cy);
        const r=span*.69,shade=ctx.createRadialGradient(0,0,0,0,0,r);
        shade.addColorStop(0,'rgba(0,0,0,.27)');shade.addColorStop(.58,'rgba(0,0,0,.14)');
        shade.addColorStop(1,'rgba(0,0,0,0)');
        ctx.globalAlpha=opacity;ctx.fillStyle=shade;ctx.fillRect(-r,-r,2*r,2*r);
        ctx.restore();
      }
      // Stroke in screen space so the two directions remain equally thin.
      const tint=dark?'200,211,222':'60,80,107';
      ctx.lineWidth=.8;
      function line(dx,dy,ax,ay,offset,axis){
        const mx=cx+dx*offset,my=cy+dy*offset;
        let x0=mx-ax*radius,y0=my-ay*radius,x1=mx+ax*radius,y1=my+ay*radius;
        if(render.projection==='perspective'){
          const end=t=>cameraPoint(axis?[x+t,y+offset,z]:[x+offset,y+t,z],k);
          [x0,y0]=end(-radius);[x1,y1]=end(radius);
        }
        const g=ctx.createLinearGradient(x0,y0,x1,y1);
        g.addColorStop(0,'rgba('+tint+',0)');g.addColorStop(.24,'rgba('+tint+',.8)');
        g.addColorStop(.5,'rgba('+tint+',1)');g.addColorStop(.76,'rgba('+tint+',.8)');
        g.addColorStop(1,'rgba('+tint+',0)');
        ctx.strokeStyle=g;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
      }
      for(let i=-limit;i<=limit;i++){
        const offset=i*spacing;
        ctx.globalAlpha=opacity*(i%5===0 ? .24 : .15)*(1-(offset/radius)**2);
        line(ux,uy,vx,vy,offset,0);line(vx,vy,ux,uy,offset,1);
      }
      ctx.restore();
    }
    function drawBox(ctx,k) {
      if(!corners.length)return;
      const projected=corners.map(v=>cameraPoint(v,k));
      ctx.save();ctx.lineWidth=1.2;
      for(let i=0;i<8;i++)for(const d of dims){
        if(i&(1<<d))continue;
        const a=projected[i],b=projected[i|(1<<d)];
        const periodic=(options.periodic||'').includes('XYZ'[d]);
        ctx.strokeStyle=periodic?(dark?'#a4d9e3':'#206578'):(dark?'#c0c6ce':'#576472');
        ctx.globalAlpha=periodic?.86:.63;
        ctx.setLineDash(periodic?[]:[5,4]);
        ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
      }
      ctx.restore();
    }
    function selection() {
      const atoms=selected.map(i=>({index:i+1,symbol:model.symbols[i],x:positions[3*i],y:positions[3*i+1],z:positions[3*i+2]}));
      const [a,b]=atoms;
      return {atoms,distance:atoms.length===2?Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z):null};
    }
    function emit(type,detail) {
      container.dispatchEvent(new CustomEvent(type,{detail,bubbles:true}));
    }
    function notify(kind='selection') {
      if(typeof callbacks.onPick==='function')callbacks.onPick(selection());
      emit('model-state',{kind});
    }
    function axes(ctx) {
      if (W<128 || H<128 || callbacks.axes===false) return;
      const size=clamp(Math.min(W,H)*.064,16,23), x=19+size,y=H-size-20;
      const dirs=[0,1,2].sort((a,b)=>matrix[6+a]-matrix[6+b]);
      ctx.save();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 10px "Segoe UI", sans-serif';
      ctx.lineWidth=1.65;ctx.lineCap='round';
      for(const d of dirs) {
        const u=size*matrix[d],v=-size*matrix[3+d];
        ctx.strokeStyle=ctx.fillStyle=(dark?['#FF7B78','#81D597','#74B6FF']:['#DA5664','#23A47D','#367CD6'])[d];
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+u,y+v);ctx.stroke();
        ctx.beginPath();ctx.arc(x+u,y+v,2.25,0,Math.PI*2);ctx.fill();
        const f=1+8/Math.max(7,Math.hypot(u,v));
        ctx.fillText('XYZ'[d],x+f*u+(Math.abs(u)+Math.abs(v)<1?8:0),y+f*v);
      }
      ctx.fillStyle=dark?'#B8BDC3':'#6D849A';ctx.beginPath();ctx.arc(x,y,2.8,0,2*Math.PI);ctx.fill();
      ctx.restore();
    }
    function label(ctx,text,x,y,selectedLabel) {
      ctx.save();
      ctx.font='600 11px "Segoe UI", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      const w=ctx.measureText(text).width+14;
      x=clamp(x,w/2+3,W-w/2-3);y=clamp(y,12,H-12);
      ctx.fillStyle=dark?(selectedLabel?'#EDB46C':'#191B1EEF'):(selectedLabel?'#096C9F':'rgba(23,44,65,.93)');
      ctx.beginPath();ctx.roundRect(x-w/2,y-10,w,20,dark?3:5);ctx.fill();
      ctx.fillStyle=dark&&selectedLabel?'#191B1E':'#FFF';ctx.fillText(text,x,y+.5);ctx.restore();
    }
    function overlay(ctx,exporting) {
      const a=points[selected[0]],b=selected.length===2?points[selected[1]]:null;
      const pair=a&&b&&!a.invisible&&!b.invisible;
      ctx.save();
      if(pair) {
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
        ctx.lineWidth=3.5;ctx.strokeStyle=dark?'#191B1E':'#FFFFFF';ctx.stroke();
        ctx.lineWidth=1.7;ctx.setLineDash([4,3]);ctx.strokeStyle=dark?'#EDB46C':'#086AAB';ctx.stroke();ctx.setLineDash([]);
      }
      const activeSet=new Set(selected),ids=new Set(selected);
      if(!exporting&&hover>=0)ids.add(hover);
      for(const i of ids) {
        const p=points[i], active=activeSet.has(i);
        if(!p||p.invisible)continue;
        ctx.beginPath();ctx.arc(p.x,p.y,p.r+2,0,2*Math.PI);
        ctx.strokeStyle=dark?'#191B1E':'white';ctx.lineWidth=3.7;ctx.stroke();
        ctx.strokeStyle=dark?(active?'#EDB46C':'#E1E4E8'):(active?'#0086C7':'#497493');ctx.lineWidth=1.75;ctx.stroke();
        if(selected.length<=4||(!exporting&&i===hover))label(ctx,p.symbol+' '+(i+1),p.x,p.y-p.r-15,active);
      }
      if(pair) label(ctx,selection().distance.toFixed(3)+' Å',(a.x+b.x)/2,(a.y+b.y)/2+12,false);
      if(!exporting&&drag?.box&&didMove){
        const {x0,y0,x,y}=drag;
        ctx.fillStyle=drag.mode==='subtract'?'#e6837422':'#edb46c20';
        ctx.strokeStyle=drag.mode==='subtract'?'#eb9080':'#edb46c';
        ctx.lineWidth=1;ctx.setLineDash([4,3]);
        ctx.fillRect(x0,y0,x-x0,y-y0);ctx.strokeRect(x0,y0,x-x0,y-y0);
      }
      ctx.restore();
    }
    function sprite(color,depth,base,config,size,maps,sprites) {
      if(!sprites.has(color)) sprites.set(color,makeSprite(color,dark,base,config,size,maps));
      const level=Math.round(5*(1-depth));
      if(!level) return sprites.get(color);
      const key=color+'/'+level;
      if(!sprites.has(key)) {
        const source=sprites.get(color),image=document.createElement('canvas');
        image.width=source.width;image.height=source.height;
        const c=image.getContext('2d');c.drawImage(source,0,0);
        c.globalCompositeOperation='source-atop';
        c.globalAlpha=level*(dark ? (base==='classic'?.046:.068) : .036);
        c.fillStyle=dark?(base==='classic'?'#292D32':'#171926'):'#E3EFFB';c.fillRect(0,0,image.width,image.height);
        sprites.set(key,image);
      }
      return sprites.get(key);
    }
    // Contact approximation in 3D: distant atoms sharing the same projected
    // position must not darken one another. Neighbour lookup is grid-based.
    function ambientOcclusion(queue){
      let maxR=0;
      const bins=new Map();
      for(const p of queue){p.rad=ballRadius(p.symbol);maxR=Math.max(maxR,p.rad);}
      const size=4*maxR||1;
      for(const p of queue){
        const i=3*p.i,x=positions[i],y=positions[i+1],z=positions[i+2];
        const a=Math.floor(x/size),b=Math.floor(y/size),c=Math.floor(z/size);
        p.ao=0;p.dx=0;p.dy=0;
        for(let dx=a-1;dx<=a+1;dx++)for(let dy=b-1;dy<=b+1;dy++)for(let dz=c-1;dz<=c+1;dz++){
          const neighbours=bins.get(dx+','+dy+','+dz);if(!neighbours)continue;
          for(const q of neighbours){
            const j=3*q.i,d=Math.hypot(x-positions[j],y-positions[j+1],z-positions[j+2]);
            const sum=p.rad+q.rad;if(d>=2*sum)continue;
            const w=clamp((2*sum-d)/sum,0,1);
            const sx=q.x-p.x,sy=q.y-p.y,dist=Math.hypot(sx,sy)||1;
            const wa=w*q.alpha*q.rad/sum,wb=w*p.alpha*p.rad/sum;
            p.ao+=wa;p.dx+=wa*sx/dist;p.dy+=wa*sy/dist;
            q.ao+=wb;q.dx-=wb*sx/dist;q.dy-=wb*sy/dist;
          }
        }
        const key=a+','+b+','+c;if(!bins.has(key))bins.set(key,[]);
        bins.get(key).push(p);
      }
    }
    function drawOcclusion(ctx,p){
      const power=render.ao/100*(1-Math.exp(-p.ao*.6));
      if(power<.002)return;
      const r=p.r,m=Math.max(.1,Math.hypot(p.dx,p.dy)),x=p.x+r*p.dx/m,y=p.y+r*p.dy/m;
      const shade=ctx.createRadialGradient(x,y,0,x,y,2.2*r);
      shade.addColorStop(0,'rgba(6,10,20,'+(.77*power)+')');
      shade.addColorStop(1,'rgba(6,10,20,'+(.12*power)+')');
      ctx.fillStyle=shade;ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill();
    }
    function drawShadows(ctx,atoms,k,theta){
      if(!render.shadow||!atoms.length||Math.abs(matrix[8])<.025)return;
      if(!plane)plane=gridPlane();
      // The penumbra broadens with the atom-to-plane distance.
      const dx=.36*Math.cos(theta)-.5*Math.sin(theta),dy=.36*Math.sin(theta)+.5*Math.cos(theta);
      for(const p of atoms){
        const i=3*p.i,h=positions[i+2]-plane.z,r=ballRadius(p.symbol);
        if(h>r*18)continue;
        const [x,y,z]=cameraPoint([positions[i]+dx*h,positions[i+1]+dy*h,plane.z],k);
        const radius=(r*1.7+.48*h)*perspective(z)*k;
        const magnitude=render.shadow/100*p.alpha/(1+.6*h/r);
        ctx.save();
        ctx.transform(matrix[0],-matrix[3],matrix[1],-matrix[4],x,y);
        const shade=ctx.createRadialGradient(0,0,0,0,0,radius);
        shade.addColorStop(0,'rgba(4,9,20,'+magnitude+')');
        shade.addColorStop(1,'rgba(4,9,20,0)');ctx.fillStyle=shade;
        ctx.fillRect(-radius,-radius,2*radius,2*radius);
        ctx.restore();
      }
    }
    function drawTrails(ctx,k){
      if(!tracks.length)return;
      ctx.save();ctx.lineCap='round';ctx.lineWidth=2;
      for(const {i,path} of tracks){
        const atom=points[i];if(!atom||atom.invisible)continue;
        let prev=null,old=null;
        ctx.strokeStyle=colorOf(atom);
        for(let j=0;j<path.length;j+=3){
          const v=path.subarray(j,j+3),pos=cameraPoint(v,k);
          const jump=old&&box&&box.inverse.some((row,d)=>options.periodic?.includes('XYZ'[d])&&
            Math.abs(row.reduce((s,x,a)=>s+x*(v[a]-old[a]),0))>.5);
          if(clipped(v)){prev=null;old=null;continue;}
          if(prev&&!jump){
            ctx.globalAlpha=(.15+.85*j/(path.length-3))*atom.alpha;
            ctx.beginPath();ctx.moveTo(prev[0],prev[1]);ctx.lineTo(pos[0],pos[1]);ctx.stroke();
          }
          prev=pos;old=v;
        }
      }
      ctx.restore();
    }
    function draw(ctx=screen,resolution=ratio,output={}) {
      if(disposed||!W||!H) return;
      const exporting=ctx!==screen,transparent=output.transparent===true;
      const override=typeof output.background==='string'&&/^#[a-f\d]{6}$/i.test(output.background);
      const bg=override?output.background:background;
      const lamp=override?(/^#[a-f\d]{6}$/i.test(output.glowColor)?output.glowColor:''):glow;
      ctx.setTransform(resolution,0,0,resolution,0,0);
      if(transparent||bg==='transparent')ctx.clearRect(0,0,W,H);
      else if(lamp){
        const x=W*.49,y=H*.42;
        const light=ctx.createRadialGradient(x,y,0,x,y,Math.max(W,H)*.72);
        light.addColorStop(0,lamp);light.addColorStop(1,bg);
        ctx.fillStyle=light;ctx.fillRect(0,0,W,H);
      }
      else {ctx.fillStyle=bg || (dark?'#27292D':'#F5F8FB');ctx.fillRect(0,0,W,H);}
      if(!model) return;
      project();
      const k=scale*magnification;
      if(!transparent&&!output.clean)drawGrid(ctx,k);
      if(output.box!==false)drawBox(ctx,k);
      // A live material editor may request a single off-screen preview without
      // mutating the camera, screen cache, or committed surface settings.
      const preview=exporting&&output.previewMaterial?normalizeMaterial(output.previewMaterial):null;
      const base=preview?.base||(material==='custom'?custom.base:material);
      const surface=preview||(material==='custom'?custom:customDefaults);
      const config=render.intensity===100?surface:{...surface,brightness:surface.brightness*render.intensity/100};
      const bondBase=render.bond==='inherit'?base:render.bond;
      const theta=render.lightAngle*Math.PI/180;
      const queue=points.filter(p=>!p.invisible&&p.x+p.r>0 && p.y+p.r>0 && p.x-p.r<W && p.y-p.r<H);
      if(render.ao)ambientOcclusion(queue);
      if(!transparent)drawShadows(ctx,queue,k,theta);
      if(output.trails!==false)drawTrails(ctx,k);
      // Export redraws the 3D scene at the requested density. A transient
      // high-resolution light map is shared by every visible element.
      let size=spriteSize;
      if(exporting){
        for(const p of queue)size=Math.max(size,Math.min(768,Math.ceil(2*p.r*resolution)));
      }
      const maps=size>spriteSize?new Map():lighting;
      const atlas=preview||size>spriteSize?new Map():sprites;
      let zmin=Infinity,zmax=-Infinity;
      for (const p of points)if(!p.invisible){zmin=Math.min(zmin,p.z);zmax=Math.max(zmax,p.z);}
      if(style!=='space') for(const [i,j,order=1] of bonds) {
        if(points[i].invisible||points[j].invisible)continue;
        const a=points[i],b=points[j],dx=b.x-a.x,dy=b.y-a.y;
        const len=Math.hypot(dx,dy);
        if(len<.3 || Math.max(a.x,b.x)<-2 || Math.min(a.x,b.x)>W+2 || Math.max(a.y,b.y)<-2 || Math.min(a.y,b.y)>H+2) continue;
        // Two half-cylinders. Both are drawn behind their endpoint sphere.
        const midx=(a.x+b.x)/2,midy=(a.y+b.y)/2;
        for (const p of [a,b]) {
          const trim=Math.min(.93,Math.max(0,(p.r-1)*1.6/len));
          const alpha=Math.min(a.alpha,b.alpha);
          if(order===1){queue.push({a:p,x:midx,y:midy,z:p.z-0.001,trim,alpha});continue;}
          const gap=Math.max(3,Math.min(a.r,b.r)*.54);
          for(let strand=0;strand<order;strand++){
            const shift=gap*(strand-(order-1)/2)/len,sx=-dy*shift,sy=dx*shift;
            queue.push({a:{...p,x:p.x+sx,y:p.y+sy},x:midx+sx,y:midy+sy,z:p.z-.001,trim,alpha,width:gap*.57});
          }
        }
      }
      queue.sort((a,b)=>a.z-b.z);
      const large=points.length>14000;
      // Composite depth bands once instead of blurring individual sprites.
      // Bound the scratch canvas even for large PNG exports.
      const target=ctx;
      const blur=render.blur/100*Math.min(W,H)*.015;
      let band=-1,scratch,layer;
      const density=Math.min(resolution,2050/Math.max(W,H));
      function finishBand(){
        if(!layer||ctx!==layer)return;
        target.save();target.globalAlpha=1;target.filter='blur('+(band*blur/6*resolution)+'px)';
        target.drawImage(scratch,0,0,W,H);target.restore();
        layer.clearRect(0,0,W,H);
      }
      ctx.lineCap='butt';ctx.imageSmoothingEnabled=true;
      for(const item of queue) {
        const depth=(item.z-zmin)/Math.max(1,zmax-zmin);
        if(blur){
          const next=Math.round(Math.max(0,Math.abs(depth-render.focus/100)-.09)*7);
          if(next!==band){
            finishBand();band=next;
            if(band&&!layer){
              scratch=document.createElement('canvas');scratch.width=Math.ceil(W*density);scratch.height=Math.ceil(H*density);
              layer=scratch.getContext('2d');layer.setTransform(density,0,0,density,0,0);
            }
            ctx=band?layer:target;
          }
        }
        ctx.globalAlpha=item.alpha*(item.a ? .82+.18*depth : 1);
        if(item.a) {
          const a=item.a,w=item.width||Math.max(1.15,k*a.q*(style==='stick'?.32:.235));
          const x=item.x-a.x,y=item.y-a.y;
          ctx.beginPath();ctx.moveTo(a.x+x*item.trim,a.y+y*item.trim);ctx.lineTo(item.x+x*.018,item.y+y*.018);
          if(w>1.8&&!large) {
            const f=w*.5/Math.hypot(x,y);
            const g=ctx.createLinearGradient(a.x-y*f,a.y+x*f,a.x+y*f,a.y-x*f);
            const tone=style==='stick'?colorOf(a):'#A5B4C3';
            if(bondBase!=='classic'){
              // The two halves run in opposite directions. Keep their
              // highlights on the same side of the projected cylinder.
              const reverse=(.48*Math.cos(theta)-.79*Math.sin(theta))*y-(.79*Math.cos(theta)+.48*Math.sin(theta))*x>0;
              const stop=(s,c)=>g.addColorStop(reverse?1-s:s,c);
              if(bondBase==='toon'){
                stop(0,'#1B2433');stop(.15,'#1B2433');stop(.15,tone);stop(.77,tone);
                stop(.77,'#CAD7E2');stop(.90,'#CAD7E2');stop(.90,'#1B2433');stop(1,'#1B2433');
              }else if(bondBase==='satin'){
                stop(0,'#6B7786');stop(.5,tone);stop(1,'#8B96A3');
              }else if(bondBase==='chrome'){
                stop(0,'#636B78');stop(.16,'#FCFEFF');stop(.28,'#4B5667');stop(.45,'#1A2231');
                stop(.49,tone);stop(.77,'#E4F1FA');stop(.84,'#FFFFFF');stop(1,'#515965');
              }else if(bondBase==='opal'){
                stop(0,'#A895CD');stop(.24,tone);stop(.50,'#FFC9CD');stop(.68,'#FCFEFF');stop(1,'#7FD4DE');
              }else if(bondBase==='ceramic'){
                stop(0,'#5A687A');stop(.30,tone);stop(.68,style==='stick'?tone:'#D1D8DE');stop(1,'#7A8492');
              }else{
                const iridescent=bondBase==='prism',stick=style==='stick';
                stop(0,iridescent?'#C28167':'#879479');stop(.12,stick?tone:'#68717D');
                stop(.28,stick?tone:'#343A47');stop(.50,stick?tone:'#939CAA');
                stop(.72,iridescent?'#D0E6FD':'#EDF1F3');stop(.83,stick?tone:'#BBC3CE');stop(1,'#555E6E');
              }
            }else if(dark){
              const metal=style!=='stick';
              g.addColorStop(0,'#45505B');g.addColorStop(.28,metal?'#9DA8B2':tone);
              g.addColorStop(.56,metal?'#CFD6DB':tone);g.addColorStop(1,'#555E69');
            }else{
              g.addColorStop(0,'#667C90');g.addColorStop(.32,tone);g.addColorStop(.58,style==='stick'?tone:'#CBD5DF');g.addColorStop(1,'#7B8FA2');
            }
            ctx.strokeStyle=g;
          } else ctx.strokeStyle=style==='stick'?colorOf(a):'#899DB0';
          ctx.lineWidth=w;ctx.stroke();
        } else {
          const p=item, color=colorOf(p);
          if(p.r<1.35 && large) {
            ctx.fillStyle=color;ctx.fillRect(p.x-p.r,p.y-p.r,2*p.r,2*p.r);
          } else {
            const surface=sprite(color,depth,base,config,size,maps,atlas);
            if(theta){
              ctx.save();ctx.translate(p.x,p.y);ctx.rotate(theta);
              ctx.drawImage(surface,-p.r,-p.r,2*p.r,2*p.r);ctx.restore();
            }else ctx.drawImage(surface,p.x-p.r,p.y-p.r,2*p.r,2*p.r);
            if(render.ao&&p.ao>0)drawOcclusion(ctx,p);
            while(atlas.size>(atlas===sprites?160:48))atlas.delete(atlas.keys().next().value);
          }
        }
      }
      finishBand();if(scratch)scratch.width=scratch.height=0;
      target.globalAlpha=1;
      if(!transparent&&!output.clean)axes(target);
      if(output.labels!==false)overlay(target,exporting);
    }
    function schedule() {
      if(!renderId&&!disposed) renderId=requestAnimationFrame(()=>{renderId=0;draw();});
    }
    function resize() {
      if(disposed) return;
      const w=canvas.clientWidth || container.clientWidth, h=canvas.clientHeight || container.clientHeight;
      const dpr=clamp(window.devicePixelRatio||1,1.5,2.5);
      if(w===W && h===H && dpr===ratio && !pendingFit) return;
      const priorScale=scale,priorMag=magnification,px=panX,py=panY;
      const preserve=W>0 && H>0 && !pendingFit;
      W=w;H=h;ratio=dpr;
      canvas.width=Math.round(W*ratio);canvas.height=Math.round(H*ratio);
      if(model && W && H) {
        refit();
        if(preserve) {
          magnification=priorMag;panX=px*scale/priorScale;panY=py*scale/priorScale;
        }
      }
      schedule();
    }
    function hit(x,y) {
      let result=-1,z=-Infinity;
      for(const p of points) {
        if(p.invisible)continue;
        const d=(p.x-x)**2+(p.y-y)**2;
        const depth=p.z+Math.sqrt(Math.max(0,p.r*p.r-d));
        if(d<=(p.r+2.25)**2 && depth>z) {result=p.i;z=depth;}
      }
      return result;
    }
    // The editor operates on a private, unwrapped display buffer. Motion never
    // alters a saved frame, camera, history entry, or the live trajectory.
    const editor={
      view(){return {matrix:matrix.slice(),origin:origin.slice(),scale,extent,panX,panY,magnification};},
      restore(v){
        matrix=v.matrix.slice();origin=v.origin.slice();scale=v.scale;extent=v.extent;
        panX=v.panX;panY=v.panY;magnification=v.magnification;pendingFit=false;schedule();
      },
      point(v){return cameraPoint(v,scale*magnification);},
      unproject(x,y,anchor=origin){
        const z=transform(anchor)[2],k=scale*magnification*perspective(z);
        return dims.map(i=>origin[i]+matrix[i]*(x-W/2-panX)/k-matrix[i+3]*(y-H/2-panY)/k+matrix[i+6]*z);
      },
      pick(x,y,withBond=false){
        if(!model)return {};
        if(!points.length||renderId)project();
        const atom=hit(x,y);
        if(atom>=0||!withBond||style==='space')return {atom};
        let best=null,depth=-Infinity;
        for(const [i,j,order=1] of bonds){
          const a=points[i],b=points[j];
          if(a.invisible||b.invisible)continue;
          const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy;
          if(d<1)continue;
          const t=((x-a.x)*dx+(y-a.y)*dy)/d;
          if(t<=0||t>=1)continue;
          const z=a.z+t*(b.z-a.z),margin=Math.max(6,scale*magnification*.14,(order-1)*Math.min(a.r,b.r)*.36);
          if(z>depth&&Math.hypot(x-a.x-t*dx,y-a.y-t*dy)<=margin){best={indices:[i+1,j+1],order};depth=z;}
        }
        return {atom,bond:best};
      },
      preview(ids,xyz){
        const original=cache.get(current)?.coords;
        if(!original)return;
        if(!ids){positions=original;schedule();return;}
        if(positions===original)positions=original.slice();
        for(let p=0;p<ids.length;p++){
          const j=ids[p]*3;
          positions[j]=xyz[3*p];positions[j+1]=xyz[3*p+1];positions[j+2]=xyz[3*p+2];
        }
        schedule();
      }
    };
    function local(event) {
      const rect=canvas.getBoundingClientRect();
      return [event.clientX-rect.left,event.clientY-rect.top];
    }
    function zoom(factor,x=W/2,y=H/2) {
      if(!Number.isFinite(factor)||factor<=0) return;
      const newMag=clamp(magnification*factor,.12,100);
      const f=newMag/magnification;
      panX=(x-W/2)*(1-f)+panX*f;panY=(y-H/2)*(1-f)+panY*f;
      magnification=newMag;schedule();
    }
    const valid=i=>Number.isInteger(i)&&i>=0&&i<(model?.symbols.length||0);
    function selectAtoms(indices,mode='replace'){
      if(!model)return;
      selected=selectionSet(selected,Array.from(indices||[]).filter(i=>valid(i)&&!hidden.has(i)),mode);
      hover=-1;notify();schedule();
    }
    function idsFor(symbol){
      const result=[];
      model?.symbols.forEach((s,i)=>{if(symbol===undefined||symbol===s)result.push(i);});
      return result;
    }
    function selectElement(symbol,mode='replace'){selectAtoms(idsFor(symbol),mode);}
    function invertSelection(){
      const active=new Set(selected);
      selectAtoms(idsFor().filter(i=>!active.has(i)));
    }
    function updateVisible(reframe){
      selected=selected.filter(i=>!hidden.has(i));
      hover=-1;notify('visibility');if(reframe)fit();else schedule();
    }
    function hideSelected(){
      for(const i of selected)hidden.add(i);
      updateVisible(false);
    }
    function showOnlySelected(){
      if(!selected.length)return;
      const active=new Set(selected);hidden.clear();
      model.symbols.forEach((_,i)=>{if(!active.has(i))hidden.add(i);});
      updateVisible(true);
    }
    function showAll(){hidden.clear();updateVisible(true);}
    function toggleElement(symbol){
      const ids=idsFor(symbol),hide=ids.some(i=>!hidden.has(i));
      for(const i of ids)if(hide)hidden.add(i);else hidden.delete(i);
      updateVisible(!hide);
    }
    function setColor(value,symbol){
      if(value&&!/^#[0-9a-f]{6}$/i.test(value))throw Error('请选择有效的原子颜色。');
      if(symbol){
        if(value)species.set(symbol,value);else species.delete(symbol);
        for(const i of idsFor(symbol))colors.delete(i);
      }else for(const i of selected)if(value)colors.set(i,value);else colors.delete(i);
      sprites.clear();emit('model-state',{kind:'colors'});schedule();
    }
    function resetColors(){colors.clear();species.clear();opacities.clear();sprites.clear();emit('model-state',{kind:'colors'});schedule();}
    function setCell(patch) {
      if(!model)return;
      const next={...options,...patch};
      if(Object.hasOwn(patch,'cell')||Object.hasOwn(patch,'vectors')){
        next.frameVectors=null;
        if(!patch.vectors)next.vectors=null;
        if(!patch.cell)next.cell=null;
        next.manualCell=true;
        if(!basis(next))throw Error('晶胞尺寸须为正数，三个矢量须相互独立。');
      }
      if(patch.origin&&!triple(patch.origin))throw Error('请检查晶胞原点坐标。');
      if((next.wrap||next.showBox)&&!basis(next,current))throw Error('请先设置晶胞尺寸。');
      if(patch.periodic!==undefined)next.periodic='XYZ'.split('').filter(d=>String(patch.periodic).toUpperCase().includes(d)).join('');
      if(!next.periodic)next.wrap=false;
      options=next;refreshCell();
    }
    function refreshCell(){cache.clear();updateFrame();fit();notify('cell');}
    function resetCell(){if(model){options={...defaults};refreshCell();}}
    function setRadius(value){
      if(!Number.isFinite(+value))return;
      radiusScale=clamp(+value,.35,2.5);
      plane=null;schedule();
    }
    function fitSelection(){if(selected.length){refit(new Set(selected));schedule();}}
    function getScene(){
      if(!model)return null;
      return {indices:selected.slice(),symbols:model.symbols.slice(),hidden:[...hidden],render:{...render},opacities:Object.fromEntries(opacities),revision,
        cell:box?.cell?.slice()||null,vectors:box?.vectors.map(v=>v.slice())||null,
        origin:box?.origin.slice()||[0,0,0],lengths:box?.lengths.slice()||null,
        periodic:options.periodic||'',wrap:!!options.wrap,showBox:!!options.showBox,
        manualCell:!!options.manualCell,estimated:!!options.estimated,frameVectors:options.frameVectors,
        radiusScale,material,colors:Object.fromEntries(colors),elementColors:Object.fromEntries(species),
        suggested:box?null:enclosingCell(model.frames[current])};
    }
    function getVisualState(){return {selected:selected.slice(),hidden:[...hidden],species:[...species],colors:[...colors],opacities:[...opacities],render:{...render},radiusScale,options:{...options}};}
    function restoreVisualState(state){
      if(!model||!state)return;
      hidden.clear();species.clear();colors.clear();opacities.clear();sprites.clear();
      render=renderOptions(state.render);for(const [i,v] of state.opacities||[])if(valid(i)&&Number.isFinite(v))opacities.set(i,clamp(v,0,1));
      for(const i of state.hidden||[])if(valid(i))hidden.add(i);
      for(const [i,c] of state.colors||[])if(valid(i))colors.set(i,c);
      for(const [s,c] of state.species||[])species.set(s,c);
      selected=(state.selected||[]).filter(i=>valid(i)&&!hidden.has(i));
      setRadius(state.radiusScale);
      options={...state.options};refreshCell();
    }
    function clearSelection() {selectAtoms([]);}
    function fit() {recenter();refit();schedule();}
    function setView(name) {matrix=viewMatrix(name);fit();callbacks.onOrientation?.(name);}
    function reset() {setView('iso');clearSelection();}
    function frame(index) {
      if(!model || !Number.isFinite(index)) return;
      current=clamp(Math.trunc(index),0,model.frames.length-1);
      updateFrame();hover=-1;if(selected.length)notify('frame');schedule();
      return current;
    }
    function load(text,opts={}) {
      let incoming;
      try {incoming=parseXYZ(text);}
      catch(err) {if(typeof callbacks.onError==='function') callbacks.onError(err); throw err;}
      defaults={...opts};options={...opts};model=incoming;current=0;cache.clear();points=[];
      hidden.clear();colors.clear();species.clear();opacities.clear();selected=[];radiusScale=1;hover=-1;
      tracks=[];revision++;render={...render,clipAxis:'off',clipMin:0,clipMax:100};
      updateFrame();resize();reset();emit('model-state',{kind:'load'});
      return model.meta;
    }
    function replaceFrame(text,data=null){
      const incoming=parseXYZ(text);
      if(data){
        const geometry={vectors:data.vectors||null,cell:data.cell||null,origin:data.origin||null,frameVectors:null};
        Object.assign(defaults,geometry);
        if(!options.manualCell)Object.assign(options,geometry);
      }
      if(!model||model.symbols.length!==incoming.symbols.length||model.symbols.some((v,i)=>v!==incoming.symbols[i]))return load(text,options);
      model=incoming;current=0;cache.clear();updateFrame();hover=-1;
      if(selected.length)notify('frame');schedule();return model.meta;
    }
    function getCamera(){
      return {matrix:matrix.slice(),zoom:magnification,pan:[panX/Math.max(1,W),panY/Math.max(1,H)],
        projection:render.projection,field:scale*extent/Math.max(1,Math.min(W,H))};
    }
    function setCamera(state){
      const m=state?.matrix;
      if(!Array.isArray(m)||m.length!==9||!m.every(Number.isFinite)||
        !Array.isArray(state.pan)||state.pan.length!==2||!state.pan.every(Number.isFinite)||
        !Number.isFinite(state.zoom)||state.zoom<=0)throw Error('视角数据无效。');
      for(let i=0;i<3;i++)for(let j=i;j<3;j++){
        const product=dims.reduce((n,k)=>n+m[3*i+k]*m[3*j+k],0);
        if(Math.abs(product-(i===j?1:0))>1e-5)throw Error('相机旋转矩阵无效。');
      }
      if(!model||!W||!H)return;
      matrix=m.slice();render=renderOptions({projection:state.projection},render);
      if(Number.isFinite(state.field)&&state.field>0)scale=state.field*Math.min(W,H)/extent;
      else refit();
      panX=state.pan[0]*W;panY=state.pan[1]*H;magnification=clamp(state.zoom,.12,100);
      callbacks.onOrientation?.(null);schedule();
    }
    function getRenderFrame(){
      if(!model)return null;
      const raw=model.frames[current],visual=getVisualState();
      if(box)Object.assign(visual.options,{cell:box.cell,vectors:box.vectors,origin:box.origin});
      delete visual.options.frameVectors;
      const xyz=model.symbols.length+'\n\n'+model.symbols.map((s,i)=>s+' '+raw[3*i]+' '+raw[3*i+1]+' '+raw[3*i+2]).join('\n')+'\n';
      return {xyz,visual,camera:getCamera(),style,material,custom:{...custom},dark,background,glow,grid,
        tracks:tracks.map(({i,path})=>({i,path:path.slice()})),
        center:origin.slice(),extent,rangeMin:rangeMin.slice(),rangeMax:rangeMax.slice()};
    }
    function loadRenderFrame(frame){
      load(frame.xyz,frame.visual.options);setStyle(frame.style);
      restoreVisualState(frame.visual);setMaterial(frame.material,frame.custom);
      setBackground(frame.background||(frame.dark?'#27292D':'#F5F8FB'),frame.dark,frame.glow);setGrid(frame.grid);
      tracks=(frame.tracks||[]).filter(t=>valid(t.i)).map(({i,path})=>({i,path:new Float64Array(path)}));
      origin=frame.center.slice();extent=frame.extent;rangeMin=frame.rangeMin.slice();rangeMax=frame.rangeMax.slice();
      setCamera(frame.camera);
    }
    function setStyle(name) {
      if(!['ball','space','stick'].includes(name)) return;
      style=name;
      if(model) {updateFrame();if(magnification===1)refit();}
      schedule();
    }
    function setMaterial(name,config) {
      if(!validMaterial(name))return;
      const next=name==='custom'?normalizeMaterial(config,custom):custom;
      if(material===name&&Object.keys(next).every(k=>next[k]===custom[k]))return;
      custom=next;material=name;sprites.clear();schedule();
    }
    function getViewport(){
      return {width:W,height:H,pixelsPerAngstrom:scale*magnification,pixelWidth:canvas.width,pixelHeight:canvas.height};
    }
    function getExportSize(width=canvas.width){
      if(disposed||!W||!H)throw Error('请先打开可见的结构视图。');
      if(!Number.isInteger(width)||width<1||width>16384)throw Error('图片宽度须为 1 至 16384 的整数。');
      const height=width===canvas.width?canvas.height:Math.max(1,Math.round(width*H/W));
      if(height>16384||width*height>64*1024*1024)throw Error('图片高度超过 16384 或面积超过 67108864 像素，请降低导出宽度。');
      return {width,height};
    }
    function toDataURL(output){
      if(!output){draw();return canvas.toDataURL('image/png');}
      const {width,height}=getExportSize(output.width);
      const image=document.createElement('canvas');
      image.width=width;image.height=height;
      const target=image.getContext('2d');
      if(!target)throw Error('无法创建导出画布，请降低导出宽度。');
      try{
        draw(target,width/W,output);
        const png=image.toDataURL('image/png');
        if(!png||png==='data:,')throw Error('图片导出失败，请降低导出宽度。');
        return png;
      }finally{image.width=image.height=0;}
    }
    function setWrap(wrap) {setCell({wrap:!!wrap});}
    function setGrid(visible) {grid=!!visible;schedule();}
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();zoom(Math.exp(clamp(-e.deltaY*(e.deltaMode===1?.042:.0014),-.5,.5)),...local(e));
    },{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      if(!model || drag) return;
      const [x,y]=local(e);
      const selecting=e.button===0&&(e.shiftKey||e.ctrlKey||e.metaKey||e.altKey);
      drag={x,y,x0:x,y0:y,pan:e.button===2||e.button===1,button:e.button,id:e.pointerId,box:selecting,
        mode:e.altKey?'subtract':e.ctrlKey||e.metaKey?'add':'replace'};
      hover=-1;didMove=false;canvas.setPointerCapture(e.pointerId);canvas.style.cursor=selecting?'crosshair':'grabbing';schedule();
    });
    canvas.addEventListener('pointermove',e=>{
      const [x,y]=local(e);
      if(!drag) {
        const id=hit(x,y);
        if(hover!==id){hover=id;canvas.style.cursor=id<0?'grab':'pointer';schedule();}
        return;
      }
      if(drag.id!==e.pointerId) return;
      if(Math.hypot(x-drag.x0,y-drag.y0)>3) didMove=true;
      if(!didMove)return;
      const dx=x-drag.x,dy=y-drag.y;
      drag.x=x;drag.y=y;
      if(drag.box){schedule();return;}
      if(drag.pan){panX+=dx;panY+=dy;}
      else {
        const f=Math.PI/Math.max(180,Math.min(W,H));
        matrix=rotate(rotate(matrix,0,2,-dx*f),1,2,dy*f);
        if(drag.oriented!==false){callbacks.onOrientation?.(null);drag.oriented=false;}
      }
      schedule();
    });
    canvas.addEventListener('pointerup',e=>{
      if(!drag||drag.id!==e.pointerId) return;
      const [x,y]=local(e),i=hit(x,y);
      if(drag.box&&didMove){
        const picked=points.filter(p=>!p.invisible&&p.x>=Math.min(x,drag.x0)&&p.x<=Math.max(x,drag.x0)&&
          p.y>=Math.min(y,drag.y0)&&p.y<=Math.max(y,drag.y0)).map(p=>p.i);
        selectAtoms(picked,drag.mode);
      }else if(!didMove&&drag.button===2){
        if(i>=0&&!selected.includes(i)&&selected.length<2)selectAtoms([i]);
        emit('model-menu',{x:e.clientX,y:e.clientY,index:i});
      }else if(!didMove&&!drag.pan){
        if(drag.box){if(i>=0)selectAtoms([i],drag.mode==='subtract'?'subtract':'toggle');}
        else if(i<0)clearSelection();
        else if(selected.includes(i))selectAtoms([i],'subtract');
        else selectAtoms([i],selected.length===1?'add':'replace');
      }
      drag=null;canvas.style.cursor='grab';schedule();
    });
    canvas.addEventListener('lostpointercapture',()=>{drag=null;canvas.style.cursor='grab';});
    canvas.addEventListener('pointerleave',()=>{hover=-1;schedule();});
    canvas.addEventListener('dblclick',e=>{if(!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey)reset();});
    canvas.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.altKey||e.metaKey||!model)return;
      if(e.key==='Escape') clearSelection();
      else if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){
        const r=canvas.getBoundingClientRect();emit('model-menu',{x:r.left+r.width/2,y:r.top+r.height/2});
      }
      else if(e.key==='H')showAll();
      else if(e.key==='h')hideSelected();
      else if(e.key==='i')showOnlySelected();
      else if(e.key==='f')fitSelection();
      else if(e.key==='+'||e.key==='=') zoom(1.18);
      else if(e.key==='-') zoom(1/1.18);
      else if(e.key==='Home') reset();
      else if(e.key==='ArrowLeft'||e.key==='ArrowRight') matrix=rotate(matrix,0,2,e.key==='ArrowLeft'?.15:-.15);
      else if(e.key==='ArrowUp'||e.key==='ArrowDown') matrix=rotate(matrix,1,2,e.key==='ArrowUp'?-.15:.15);
      else return;
      if(e.key.startsWith('Arrow'))callbacks.onOrientation?.(null);
      e.preventDefault();schedule();
    });
    const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;
    if(observer) observer.observe(container);
    window.addEventListener('resize',resize);
    resize();
    function dispose() {
      disposed=true;
      if(renderId) cancelAnimationFrame(renderId);
      if(observer) observer.disconnect();
      window.removeEventListener('resize',resize);
      canvas.remove();model=null;positions=[];points=[];bonds=[];tracks=[];cache.clear();sprites.clear();
    }
    return {load,replaceFrame,frame,setStyle,setMaterial,getMaterial:()=>material,setBackground,reset,resize,dispose,zoom,clearSelection,fit,setView,setWrap,setGrid,
      editor:callbacks.editable?editor:undefined,getScene,getVisualState,restoreVisualState,getCamera,setCamera,getRenderFrame,loadRenderFrame,
      setRender,getRender:()=>({...render}),styleAtoms,setTrails,selectAtoms,selectElement,invertSelection,hideSelected,showOnlySelected,showAll,
      toggleElement,setColor,resetColors,setCell,resetCell,setRadius,fitSelection,
      getCustomMaterial:()=>({...custom}),getViewport,getExportSize,toDataURL,getSelection:selection};
  }
  return {create,materials,renderDefaults,covalentRadius:s=>info(s)[1],parseXYZ,displayCoordinates,inferBonds,styledBonds,basis,cornersOf,enclosingCell,selectionSet};
});
