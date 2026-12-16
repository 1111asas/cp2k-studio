// SPDX-License-Identifier: GPL-2.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parseXYZ,displayCoordinates,inferBonds} = require('./viewer.js');

test('a water molecule across a periodic boundary remains intact on display',()=>{
  const raw=new Float64Array([9.9,0,12, .84,0,12,9.65,.91,12]);
  const syms=['O','H','H'];
  const p=displayCoordinates(raw,syms,{cell:[10,10,10],periodic:'XY',wrap:true});
  assert.equal(p[3],10.84);
  assert.deepEqual(inferBonds(p,syms),[[0,1],[0,2]]);
  assert.strictEqual(displayCoordinates(raw,syms,{}),raw);
});
test('extended XYZ, CP2K notation, comments and CRLF',()=>{
  const m=parseXYZ('\ufeff2\r\n\r\n1 0.0 0 0 foo\r\nH 7.4D-1 0 0\r\n\n2\r\nStep = 30\r\nH 0 0 0\r\nH 0.76 0 0');
  assert.deepEqual(m.meta.steps,[null,30]);
  assert.deepEqual(inferBonds(m.frames[0],m.symbols),[[0,1]]);
});
test('incomplete or incompatible structures fail with a clear error',()=>{
  assert.throws(()=>parseXYZ('1\nframe\nO NaN 0 0\n'),/坐标/);
  assert.throws(()=>parseXYZ('2\nframe\nO 0 0 0\n'),/坐标|完整/);
  assert.throws(()=>parseXYZ('1\n\nO 0 0 0\n1\n\nN 0 0 0\n'),/顺序/);
  assert.throws(()=>parseXYZ(''),/XYZ/);
});
const {basis,cornersOf,enclosingCell,selectionSet}=require('./viewer.js');

test('orthorhombic and skew display keep the real origin and full lattice',()=>{
  const vectors=[[3,0,0],[1,2,0],[1,1,4]],origin=[-2,1,2];
  const b=basis({vectors,origin});
  assert.equal(b.cell,null);
  assert.deepEqual(cornersOf(b).at(-1),[3,4,6]);
  const raw=new Float64Array([3.5,3.5,2]);
  assert.deepEqual(Array.from(displayCoordinates(raw,['C'],{vectors,origin,wrap:true,periodic:'XY'})),[-.5,1.5,2]);
  assert.deepEqual(Array.from(raw),[3.5,3.5,2]);
  const p=displayCoordinates(new Float64Array([-1,8,18]),['Si'],{cell:[4,4,4],origin:[-2,1,0],periodic:'XY',wrap:true});
  assert.deepEqual(Array.from(p),[-1,4,18]);
});
test('empty periodic flags never wrap coordinates and per-frame lattices override the first frame',()=>{
  const raw=new Float64Array([12,4,7]),symbols=['O'],cell=[8,8,8];
  assert.strictEqual(displayCoordinates(raw,symbols,{wrap:true,cell,periodic:''}),raw);
  const b=basis({cell,frameVectors:[null,[[9,0,0],[0,8,0],[0,0,7]]]},1);
  assert.deepEqual(b.cell,[9,8,7]);
  assert.equal(basis({cell:[1,0,1]}),null);
  assert.deepEqual(enclosingCell(new Float64Array([-2,1,3,4,2,2])),{origin:[-3,0,1],cell:[8,3,3]});
});
test('selection box semantics add, subtract, replace and toggle without duplicates',()=>{
  assert.deepEqual(selectionSet([0,1],[1,3,2],'add'),[0,1,3,2]);
  assert.deepEqual(selectionSet([0,1],[1,3,2],'subtract'),[0]);
  assert.deepEqual(selectionSet([0,1],[1,3,2]),[1,3,2]);
  assert.deepEqual(selectionSet([0,1],[1,3,2],'toggle'),[0,3,2]);
});
test('XYZ accepts all 118 atomic numbers, stable species colours and mixed systems outside the demo',()=>{
  const xyz=labels=>labels.length+'\n\n'+labels.map((s,i)=>s+' '+i+' 0 0').join('\n')+'\n';
  const model=parseXYZ(xyz(Array.from({length:118},(_,i)=>i+1)));
  assert.equal(model.meta.elements.length,118);
  assert.deepEqual([model.symbols[0],model.symbols[25],model.symbols[73],model.symbols[117]],['H','Fe','W','Og']);
  assert.equal(new Set(model.meta.elements.map(x=>x.color)).size,118);
  const mixed=parseXYZ(xyz(['Xe','Fe','Fe','Si','W','CL','Au','U','Og']));
  assert.deepEqual(mixed.symbols,['Xe','Fe','Fe','Si','W','Cl','Au','U','Og']);
  assert.equal(mixed.meta.elements.find(x=>x.symbol==='U').color,model.meta.elements[91].color);
});

test('material changes preserve geometry, selections and cell, and PNG rendering uses the selected lighting',()=>{
  const vm=require('node:vm'),canvasData=[],stops=[];
  // Only capture the drawing operations of interest, without a native GPU or a global DOM.
  const noop=()=>{};
  const context=new Proxy({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData:image=>canvasData.push(Buffer.from(image.data)),
    createLinearGradient:()=>({addColorStop:noop}),
    createRadialGradient:()=>({addColorStop:(...args)=>stops.push(args)}),
    measureText:()=>({width:20})
  },{get:(obj,key)=>obj[key]??noop});
  const document={createElement:()=>({style:{},addEventListener:noop,setAttribute:noop,getContext:()=>context,
    toDataURL:()=>'',remove:noop})};
  const window={addEventListener:noop,removeEventListener:noop,devicePixelRatio:1};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'viewer.js'),'utf8'),
    {document,window,CustomEvent:class{},requestAnimationFrame:noop});
  const v=window.MoleculeViewer.create({appendChild:noop,dispatchEvent:noop,clientWidth:420,clientHeight:300},{dark:true});
  v.load('3\n\nW 3 1 1\nH 1 1 1\nH 1.74 1 1\n',{cell:[8,8,8],periodic:'XYZ',showBox:true});
  v.selectAtoms([0]);v.hideSelected();v.selectAtoms([1,2]);v.setColor('#538dcb');v.setRadius(.9);
  const initial=v.getVisualState(),selection=v.getSelection();
  assert.equal(v.getMaterial(),'metal');
  const presets=['metal','prism','ceramic','classic','satin','chrome','opal','toon'];
  assert.deepEqual(Object.keys(window.MoleculeViewer.materials),[...presets,'custom']);
  const renders=new Set();
  for(const name of presets){
    v.setMaterial(name);
    assert.equal(v.getScene().material,name);
    assert.deepEqual(v.getVisualState(),initial);
    assert.deepEqual(v.getSelection(),selection);
    v.toDataURL();
    const count=canvasData.length;
    renders.add(canvasData.at(-1).toString('base64'));
    v.toDataURL();
    assert.equal(canvasData.length,count,'cached sprites are reused');
  }
  assert.equal(renders.size,8);
  const defaults={base:'metal',gloss:50,reflection:50,brightness:100,saturation:100,tint:'#9ee7ff',mix:0};
  assert.deepEqual({...v.getCustomMaterial()},defaults);
  for(const base of presets){
    v.setMaterial(base);v.toDataURL();
    const reference=canvasData.at(-1);
    v.setMaterial('custom',{...defaults,base});v.toDataURL();
    assert.ok(reference.equals(canvasData.at(-1)),base+' with neutral settings must match the preset');
    for(const patch of [{brightness:74},{gloss:0},{reflection:0},{saturation:0},{tint:'#2952e3',mix:64}]){
      v.setMaterial('custom',{...defaults,base,...patch});v.toDataURL();
      assert.ok(!reference.equals(canvasData.at(-1)),base+' must respond to '+Object.keys(patch)[0]);
    }
  }
  v.setMaterial('custom',{...defaults,base:'chrome',tint:'#BEEFC0',mix:51});
  v.setMaterial('custom',{brightness:233,gloss:-45,saturation:190,reflection:125,mix:102,base:'custom',tint:'invalid'});
  assert.deepEqual({...v.getCustomMaterial()},{...defaults,base:'chrome',brightness:160,gloss:0,saturation:160,reflection:100,mix:100,tint:'#beefc0'});
  const settings=v.getCustomMaterial();settings.base='classic';
  v.setMaterial('satin');v.setMaterial('custom');
  assert.equal(v.getCustomMaterial().base,'chrome');
  assert.deepEqual(v.getVisualState(),initial);
  assert.deepEqual(v.getSelection(),selection);
  v.setMaterial('classic');
  v.setMaterial('invalid');assert.equal(v.getMaterial(),'classic');
  v.setBackground('#292938',true,'#505264');v.toDataURL();
  assert.deepEqual(stops,[[0,'#505264'],[1,'#292938']]);
  v.setBackground('#292938',true);v.toDataURL();assert.equal(stops.length,2);
  v.replaceFrame('3\n\nW 3 1 1\nH 1 1 1\nH 1.85 1 1\n');
  assert.ok(Math.abs(v.getSelection().distance-.85)<1e-9);
  assert.equal(v.getMaterial(),'classic');
  v.dispose();
});

test('PNG export redraws the camera at the requested resolution without changing viewport or atom state',()=>{
  const vm=require('node:vm'),noop=()=>{},renders=[];
  const document={createElement:()=>{
    const ops=[],record=op=>(...args)=>ops.push([op,...args]);
    const makeRamp=()=>({addColorStop:record('stop')});
    const ctx=new Proxy({
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      setTransform:record('scale'),fillText:record('text'),setLineDash:record('dash'),
      fillRect:record('fillRect'),clearRect:record('clearRect'),drawImage:record('sprite'),
      createLinearGradient:makeRamp,createRadialGradient:makeRamp,measureText:()=>({width:20})
    },{get:(obj,key)=>obj[key]??noop});
    return {style:{},addEventListener:noop,setAttribute:noop,getContext:()=>ctx,remove:noop,
      toDataURL(type){renders.push({width:this.width,height:this.height,type,ops:ops.slice()});return 'data:image/png;base64,AA';}};
  }};
  const window={addEventListener:noop,removeEventListener:noop,devicePixelRatio:1.5};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'viewer.js'),'utf8'),
    {document,window,CustomEvent:class{},requestAnimationFrame:noop});
  const container={appendChild:noop,dispatchEvent:noop,clientWidth:421,clientHeight:300};
  const v=window.MoleculeViewer.create(container,{dark:true,grid:true});
  v.setBackground('#111e34',true,'#385471');
  v.load('2\n\nH 1 1 1\nH 1.74 1 1\n',{cell:[4,4,4],showBox:true,periodic:'XY'});
  v.selectAtoms([0,1]);
  const original=v.getViewport();v.zoom(1.25);
  const viewport=v.getViewport(),state=v.getVisualState();
  assert.equal(viewport.pixelsPerAngstrom,original.pixelsPerAngstrom*1.25);
  assert.deepEqual({...viewport},{width:421,height:300,pixelWidth:632,pixelHeight:450,pixelsPerAngstrom:viewport.pixelsPerAngstrom});
  assert.deepEqual({...v.getExportSize(632)},{width:632,height:450});
  assert.deepEqual({...v.getExportSize(2526)},{width:2526,height:1800});
  for(const width of [-1,0,1.2,NaN,18272,14330])assert.throws(()=>v.getExportSize(width),/宽度|高度/);
  assert.match(v.toDataURL({width:2526,transparent:true}),/^data:image\/png/);
  const out=renders.at(-1);
  assert.equal(out.width,2526);assert.equal(out.height,1800);
  assert.equal(out.type,'image/png');
  assert.ok(out.ops.some(([op,n])=>op==='scale'&&n===6));
  assert.ok(!out.ops.some(([op])=>op==='fillRect'));
  assert.equal(out.ops.filter(a=>a[0]==='dash'&&a[1][0]===5).length,4,'non-periodic box edges remain');
  assert.deepEqual(out.ops.filter(a=>a[0]==='text').map(a=>a[1]),['H 1','H 2','0.740 Å']);
  assert.ok(out.ops.some(a=>a[0]==='sprite'&&a[1].width>192),'resample atom lighting at export density');
  v.toDataURL({width:842,background:'#1b2246',glowColor:'#bdceff'});
  const solid=renders.at(-1);
  assert.ok(solid.ops.some(a=>a[0]==='stop'&&a[2]==='#bdceff'));
  assert.ok(solid.ops.some(a=>a[0]==='text'&&a[1]==='X'));
  assert.ok(solid.ops.some(a=>a[0]==='fillRect'));
  v.toDataURL();
  assert.equal(renders.at(-1).width,632);
  assert.ok(renders.at(-1).ops.some(a=>a[0]==='stop'&&a[2]==='#385471'));
  assert.deepEqual(v.getViewport(),viewport);assert.deepEqual(v.getVisualState(),state);
  v.fit();assert.equal(v.getViewport().pixelsPerAngstrom,original.pixelsPerAngstrom);
  container.clientWidth=210;container.clientHeight=110;v.resize();
  assert.equal(v.getViewport().pixelWidth,315);assert.equal(v.getViewport().pixelHeight,165);
  assert.ok(v.getViewport().pixelsPerAngstrom<original.pixelsPerAngstrom);
  v.dispose();assert.throws(()=>v.getExportSize(300),/可见/);
});

function renderFixture(){
  const vm=require('node:vm'),noop=()=>{},renders=[];
  const document={createElement:()=>{
    const ops=[],record=op=>(...args)=>ops.push([op,...args]);
    const gradient=()=>({addColorStop:record('stop')});
    const ctx=new Proxy({
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      createRadialGradient:gradient,createLinearGradient:gradient,measureText:()=>({width:20}),
      fillRect(...args){ops.push(['fill',this.fillStyle,...args]);},
      drawImage(...args){ops.push(['draw',this.globalAlpha,this.filter,...args.slice(1)]);},
      rotate:record('rotate'),stroke:record('line'),fillText:record('text'),setLineDash:record('dash')
    },{get:(obj,key)=>obj[key]??noop});
    return {style:{},addEventListener:noop,setAttribute:noop,getContext:()=>ctx,remove:noop,
      toDataURL(){renders.push(ops.slice());return 'data:image/png;base64,AA';}};
  }};
  const window={addEventListener:noop,removeEventListener:noop,devicePixelRatio:1};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'viewer.js'),'utf8'),
    {document,window,CustomEvent:class{},requestAnimationFrame:noop});
  const create=()=>window.MoleculeViewer.create({appendChild:noop,dispatchEvent:noop,clientWidth:540,clientHeight:400},{dark:true,grid:true});
  const v=create(),paper={width:540,clean:true,labels:false,box:false,background:'#ffffff'};
  const render=(viewer=v,options=paper)=>{viewer.toDataURL(options);return renders.at(-1);};
  const xyz='3\n\nC .5 .4 .2\nO 1 .4 .8\nH 2.6 .4 2.2\n';
  v.load(xyz,{vectors:[[3,0,0],[1,2,0],[0,0,3]],periodic:'XYZ',showBox:true});
  v.setStyle('space');v.setView('z');
  return {v,create,render,paper,xyz};
}

test('camera, lighting, independent bonds and clean paper output preserve the loaded coordinates',()=>{
  const {v,render}=renderFixture();
  v.selectAtoms([0,1]);
  const raw=v.getRenderFrame().xyz,selection=v.getSelection(),camera=v.getCamera();
  const reference=render();
  assert.equal(reference[0][1],'#ffffff');
  assert.equal(reference.filter(([op])=>op==='draw').length,3);
  assert.ok(!reference.some(([op])=>['text','dash','line'].includes(op)));
  v.setRender({projection:'perspective',bond:'chrome',intensity:108,lightAngle:45,ao:80,shadow:65,blur:36,focus:40});
  const lit=render();
  assert.ok(lit.some(([op,theta])=>op==='rotate'&&theta===Math.PI/4));
  assert.ok(lit.some(([op,,filter])=>op==='draw'&&String(filter).startsWith('blur(')));
  assert.ok(lit.some(([op,,tone])=>op==='stop'&&String(tone).startsWith('rgba(4,9,20,')));
  assert.ok(lit.some(([op,,tone])=>op==='stop'&&String(tone).startsWith('rgba(6,10,20,')));
  assert.equal(v.getRender().bond,'chrome');
  assert.equal(v.getCamera().projection,'perspective');
  v.setCamera(camera);assert.deepEqual(v.getCamera(),camera);
  assert.throws(()=>v.setCamera({...camera,matrix:Array(9).fill(1)}),/矩阵/);
  assert.deepEqual(v.getCamera(),camera);
  v.setStyle('ball');v.setRender({blur:0});
  assert.ok(render().some(([op,,tone])=>op==='stop'&&tone==='#636B78'));
  assert.equal(v.getRenderFrame().xyz,raw);
  assert.deepEqual(v.getSelection(),selection);
  v.dispose();
});
test('cartesian and lattice slices respect skew cells, opacity and explicit visibility independently',()=>{
  const {v,render,xyz}=renderFixture(),count=()=>render().filter(([op])=>op==='draw').length;
  v.selectAtoms([0,1]);
  const coords=v.getRenderFrame().xyz;
  v.setRender({clipAxis:'X',clipMax:15});assert.equal(count(),1);
  // a fractions are (x - y/2) / 3 = 0.1, 0.2666..., 0.8.
  v.setRender({clipAxis:'A',clipMax:29,projection:'perspective'});assert.equal(count(),2);
  v.setRender({clipMin:20});assert.equal(count(),1);
  const cfg=v.getRender();
  assert.throws(()=>v.setRender({clipMax:13}),/起点/);assert.deepEqual(v.getRender(),cfg);
  v.setRender({clipAxis:'off',lightAngle:999,intensity:NaN});
  assert.equal(v.getRender().lightAngle,180);assert.equal(v.getRender().intensity,100);
  assert.throws(()=>v.styleAtoms([1,12],{color:'#123456'}),/原子/);
  assert.throws(()=>v.styleAtoms([1],{opacity:-1}),/不透明度/);
  assert.equal(Object.keys(v.getScene().colors).length,0);
  v.styleAtoms([0],{color:'#222222',opacity:.3});v.styleAtoms([1],{opacity:0});
  assert.equal(count(),2);
  assert.ok(render().some(([op,alpha])=>op==='draw'&&alpha===.3));
  assert.equal(v.getScene().indices.join(','),'0,1');
  assert.equal(v.getScene().hidden.length,0);assert.equal(v.getRenderFrame().xyz,coords);
  const revision=v.getScene().revision;
  v.replaceFrame(xyz);assert.equal(v.getScene().opacities[0],.3);
  assert.equal(v.getScene().revision,revision);
  v.load(xyz);assert.ok(v.getScene().revision>revision);
  assert.equal(Object.keys(v.getScene().opacities).length,0);
  v.dispose();
});
test('snapshot playback copies trails by value and breaks the line at periodic jumps',()=>{
  const {v,create,render,paper}=renderFixture();
  const frame=x=>[x,.4,.2,1,.4,.8,2.6,.4,2.2];
  assert.throws(()=>v.setTrails([[0,0,0]],[0]),/编号/);
  v.setTrails([frame(.3),frame(.5),frame(2.9),frame(2.7)],[0]);
  v.styleAtoms([1],{color:'#123456',opacity:.48});
  v.setRender({projection:'perspective',ao:40,clipAxis:'Z',clipMax:90});
  v.zoom(1.4);
  const shot=v.getRenderFrame(),other=create();
  other.loadRenderFrame(shot);
  assert.deepEqual(other.getCamera(),v.getCamera());
  assert.deepEqual(other.getRender(),v.getRender());
  assert.equal(other.getScene().opacities[1],.48);
  assert.equal(other.getScene().colors[1],'#123456');
  shot.tracks[0].path.fill(3);
  assert.equal(other.getRenderFrame().tracks[0].path[0],.3);
  assert.equal(v.getRenderFrame().tracks[0].path[0],.3);
  assert.equal(render(other).filter(([op])=>op==='line').length,2);
  assert.equal(render(other,{...paper,trails:false}).filter(([op])=>op==='line').length,0);
  other.setTrails([],[]);assert.equal(other.getRenderFrame().tracks.length,0);
  assert.equal(v.getRenderFrame().tracks.length,1);
  v.dispose();other.dispose();
});
