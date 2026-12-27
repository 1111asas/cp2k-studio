'use strict';
const {BrowserWindow}=require('electron');
const discovery=require('../discovery.cjs');
module.exports=async({win,run,click,wait,ready,assert,capture,checkFinish})=>{
  await ready("page==='project'&&!!document.querySelector('#frame-cards .frame-card')?.offsetWidth");
  const debug=win.webContents.debugger;
  debug.attach('1.3');
  const split=async (name,x,y)=>{
    const point=await run("(()=>{const el=document.querySelector('[data-split="+name+"]'),b=el.getBoundingClientRect();return [Math.round(b.left+b.width/2),Math.round(b.top+b.height/2),el.hidden]})()");
    assert.equal(point[2],false,name);
    assert.equal(await run('document.elementFromPoint('+point[0]+','+point[1]+')?.dataset.split'),name);
    const send=(type,dx=0,dy=0)=>debug.sendCommand('Input.dispatchMouseEvent',{type,x:point[0]+dx,y:point[1]+dy,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    await send('mousePressed');await wait(55);await send('mouseMoved',x,y);await wait(80);await send('mouseReleased',x,y);await wait(120);
    assert.ok(await run('!!StudioWorkbench.inspect().config.size.'+name),name+' drag');
  };
  const orig=discovery.discover;
  const make=(i,mode)=>({title:mode?'local':'surface_md',exe:'cp2k.psmp',location:'WSL · Ubuntu',
    dir:mode?'/samples/screen/'+i:'/samples/md',pids:mode?[i]:[10,11,12,13],shellMode:mode,
    logs:[{file:mode?'/samples/screen/'+i+'/local.out':'/samples/md/cp2k.out',reason:'标准输出',verified:true,runType:mode?'ENERGY_FORCE':'MD'}],automatic:true});
  try{
    discovery.discover=async()=>({jobs:[...Array.from({length:4},(_,i)=>make(i+1,true)),make(5,false)],warnings:[]});
    const msg=await run("performStudioAction({name:'studio_show_current',args:{}})");
    assert.equal(msg.mainCount,1);assert.equal(msg.auxiliaryCount,4);assert.equal(msg.jobs[0].title,'surface_md');assert.ok(!msg.attached);
    await ready("page==='jobs'&&!!document.querySelector('#live-jobs .pn-heading')");
    assert.ok(await run("all('.scan-workers').length===1&&!document.querySelector('.scan-workers').open&&all('.scan-workers .scan-row').length===4&&all('.scan-row')[0].dataset.scan==='0'"));
    await capture('qa221-scan-compact');
    await split('liveJobs',0,36);await split('jobHistory',0,28);
    await run("document.querySelector('[data-split=liveJobs]').ondblclick();document.querySelector('[data-split=jobHistory]').ondblclick()");
    await ready("!StudioWorkbench.inspect().config.size.liveJobs&&!StudioWorkbench.inspect().config.size.jobHistory");
    await click('.scan-workers summary');
    assert.ok(await run("document.querySelector('.scan-workers').innerText.includes('ENERGY_FORCE')"));
    await capture('qa221-scan');
    discovery.discover=async()=>({jobs:[make(2,true)],warnings:[]});await click('#detect-jobs');await ready('!detecting');
    assert.ok(await run("page==='jobs'&&!source?.detected&&$('scan-state').innerText.includes('主计算 0')"));
  }finally{discovery.discover=orig;}
  await click('[data-page=workflow]');await ready("!!document.querySelector('#wf-sum-card .pn-action')");
  const menu=async sel=>{await run("document.querySelector("+JSON.stringify(sel)+").dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:305,clientY:155}))");await ready("!!document.querySelector('.wb-menu')");};
  const choose=async label=>{await run("all('.wb-menu button').find(b=>b.textContent.includes("+JSON.stringify(label)+")||b.getAttribute('aria-label')==="+JSON.stringify('配色 '+label)+").click()");await wait(90);};
  const color=()=>run("getComputedStyle($('wf-sum-card')).background");
  // Compare the rendered layers, including the preview and the frame-card counterpart.
  const material=target=>run("("+function(target){
    let el=document.getElementById(target)||document.querySelector(target.startsWith('#')?target:'#frame-cards [data-curve="'+target+'"]');
    // The two bundled trajectories expose different metrics. Reuse the real card markup for missing curves.
    const probe=!el&&['temperature','energy','kineticEnergy'].includes(target);
    if(probe){
      el=document.querySelector('#frame-cards .frame-card').cloneNode(true);
      el.dataset.curve=target;document.getElementById('frame-cards').append(el);
    }
    const card=getComputedStyle(el),bloom=getComputedStyle(el,'::before'),reflection=getComputedStyle(el,'::after');
    const result={color:card.color,background:card.background,border:card.borderTopColor,blur:card.backdropFilter,
      glow:bloom.display==='none'?'none':bloom.backgroundImage,power:card.getPropertyValue('--pn-power').trim(),spread:bloom.filter,
      sheen:reflection.display==='none'?'none':reflection.backgroundImage};
    if(probe)el.remove();
    return result;
  }.toString()+")("+JSON.stringify(target)+")");
  await run("$('wf-template').value=4;$('wf-template').dispatchEvent(new Event('change'))");
  for(const theme of ['orbit','frostlight']){
    await run("StudioAppearance.update("+JSON.stringify({theme,finish:'glass'})+")");
    for(const [id,curve] of [['wf-sum-card','temperature'],['wf-sum-card-progress','energy'],['wf-sum-card-op','kineticEnergy']]){
      const actual=await material(id);
      assert.deepEqual(actual,await material(curve),theme+' '+curve);
      assert.equal(actual.blur,'none');assert.doesNotMatch(actual.background,/gradient/);
      assert.equal(actual.glow,'none');assert.equal(actual.sheen,'none');assert.equal(actual.spread,'none');
    }
    await capture(theme==='orbit'?'qa222-glass':'qa222-glass-light');
  }
  await menu('#wf-sum-card-progress');await choose('编辑外观');
  assert.deepEqual(await material('pn-preview'),await material('wf-sum-card-progress'));
  await click('#dialog-actions .primary');
  assert.ok(await run("!$('wf-sum-card-progress').classList.contains('pn-painted')"));
  await menu('#wf-sum-card-op');await choose('编辑外观');await click('[data-pn-swatch="日落"]');
  const preset=await material('pn-preview');
  await run("(()=>{const power=document.querySelector('[data-pn-field=power]');power.value=74;power.dispatchEvent(new Event('input'))})()");
  const preview=await material('pn-preview');
  assert.equal(preview.power,'74%');assert.equal(preview.blur,'none');
  if(await checkFinish('glass')==='solid')assert.doesNotMatch(preview.background,/gradient/);
  else{
    assert.notEqual(preview.background,preset.background);
    assert.match(preview.background,/radial-gradient.*linear-gradient/);
  }
  await click('#dialog-actions .primary');assert.deepEqual(await material('wf-sum-card-op'),preview);
  await capture('qa222-glass-custom');
  // Check the actual workflow card, its context-menu preview and the hardware fallback.
  const mode=await run("document.documentElement.dataset.compositing");
  try{
    await run("document.documentElement.dataset.compositing='hardware';StudioAppearance.update({cardGlass:true})");
    const reduced=await run("matchMedia('(prefers-reduced-transparency: reduce)').matches");
    const custom=await material('wf-sum-card-op');
    if(reduced)assert.equal(custom.blur,'none');
    else{
      assert.match(custom.blur,/blur\(16px\)/);
      assert.match((await material('wf-sum-card')).blur,/blur\(14px\)/);
      assert.match((await material('temperature')).blur,/blur\(14px\)/);
    }
    await capture('qa232-card-glass');
    await menu('#wf-sum-card-op');await choose('编辑外观');
    assert.deepEqual(await material('pn-preview'),custom);
    await click('#dialog-actions .primary');
    await run("document.documentElement.dataset.compositing='software';StudioAppearance.syncFinish()");
    assert.equal((await material('wf-sum-card-op')).blur,'none');
  }finally{
    await run((mode?"document.documentElement.dataset.compositing="+JSON.stringify(mode):"delete document.documentElement.dataset.compositing")+";StudioAppearance.update({cardGlass:false})");
  }
  const original=await material('wf-sum-card');
  const originalGlass=await run("['alpha','power','blur'].map(k=>document.documentElement.style.getPropertyValue('--studio-glass-'+k))");
  await run("(()=>{const root=document.documentElement.style;root.setProperty('--studio-glass-alpha','67%');root.setProperty('--studio-glass-power','41%');root.setProperty('--studio-glass-blur','9px')})()");
  const diy=await material('wf-sum-card');
  assert.deepEqual(diy,original);assert.deepEqual(diy,await material('temperature'));
  assert.deepEqual(await material('wf-sum-card-op'),preview);
  await menu('#wf-sum-card-op');
  const menuStyle=await run("(()=>{const s=getComputedStyle(document.querySelector('.wb-menu'));return {blur:s.backdropFilter,bg:s.backgroundColor,opaque:document.documentElement.dataset.compositing==='software'||matchMedia('(prefers-reduced-transparency:reduce)').matches}})()");
  if(menuStyle.opaque)assert.equal(menuStyle.blur,'none');
  else{
    assert.match(menuStyle.blur,/blur\(9px\) saturate\(1\.205\)/);
    assert.match(menuStyle.bg,/0\.75/);
  }
  await choose('默认外观');assert.deepEqual(await material('wf-sum-card-op'),original);
  await run("['alpha','power','blur'].forEach((k,i)=>document.documentElement.style.setProperty('--studio-glass-'+k,"+JSON.stringify(originalGlass)+"[i]))");
  await click('[data-page=project]');await ready("!!document.querySelector('#frame-cards .frame-card')?.offsetWidth");
  const sourceCard=await run("document.querySelector('#frame-cards [data-curve=energy],#frame-cards [data-curve=distance]').dataset.curve");
  await menu('#frame-cards [data-curve='+sourceCard+']');await choose('编辑外观');
  assert.deepEqual(await material('#wb-sample .frame-card'),await material(sourceCard));
  await click('[data-wb-swatch="深海"]');
  const framePreview=await material('#wb-sample .frame-card');
  if(await checkFinish('glass')==='solid')assert.doesNotMatch(framePreview.background,/gradient/);
  else assert.match(framePreview.background,/radial-gradient/);
  assert.equal(framePreview.blur,'none');await click('#dialog-actions .primary');
  assert.deepEqual(await material(sourceCard),framePreview);
  await click('[data-page=workflow]');
  for(const [theme,finish] of [['orbit','frost'],['orbit','glass'],['frostlight','glass'],['orbit','solid']]){
    await run("StudioAppearance.update("+JSON.stringify({theme,finish})+")");
    await menu('#wf-sum-card');await choose('深海');const first=await color();
    await menu('#wf-sum-card');await choose('日落');assert.notEqual(await color(),first,theme+finish);
    assert.equal(await run("getComputedStyle($('wf-sum-card')).getPropertyValue('--pn-main')"),'#c85568');
    const painted=await material('wf-sum-card'),frame=await material(sourceCard);
    const applied=await checkFinish(finish);
    for(const card of [frame,painted]){
      assert.equal(card.blur,'none');assert.equal(card.glow,'none');assert.equal(card.sheen,'none');
      if(applied==='solid')assert.doesNotMatch(card.background,/gradient/);
      else assert.match(card.background,/radial-gradient/);
    }
    if(applied!=='solid')assert.match(painted.background,/linear-gradient/);
  }
  await run("StudioAppearance.update({theme:'orbit',finish:'frost'})");
  await menu('#wf-sum-card');await choose('编辑外观');
  await click('[data-pn-swatch="极光"]');await capture('qa221-palettes');
  await click('#dialog-actions .primary');await menu('#wf-sum-card-progress');await choose('隐藏此面板');
  assert.ok(await run("!$('wf-sum-card-progress').offsetWidth"));
  await click('[data-page=jobs]');await click('[data-page=workflow]');assert.ok(await run("!$('wf-sum-card-progress').offsetWidth"));
  await click('#pn-manage');await choose('步骤进度');
  assert.ok(await run("$('wf-sum-card-progress').offsetWidth>120"));
  await click('.wf-sequence [data-pn-action=fold]');assert.ok(await run("!$('wf-list').offsetHeight"));
  await click('.wf-sequence [data-pn-action=fold]');assert.ok(await run("$('wf-list').offsetHeight>0"));
  await click('.wf-pane [data-pn-action=max]');assert.ok(await run("!$('wf-sum-card').offsetWidth&&document.querySelector('.wf-pane').offsetWidth>$('main').clientWidth*.86"));
  await click('.wf-pane [data-pn-action=max]');
  await run("StudioWorkbench.layout()");await ready("!!$('wb-pages')");await click('[data-pn-check=progress]');await click('#dialog-actions .primary');
  assert.ok(await run("!$('wf-sum-card-progress').offsetWidth"));
  await click('#pn-manage');await choose('重置本页布局');await ready("$('wf-sum-card-progress').offsetWidth>120");
  await run("StudioAppearance.update({theme:'orbit',finish:'glass'});$('wf-template').value=4;$('wf-template').dispatchEvent(new Event('change'))");
  await wait(200);await capture('qa221-flow');
  const [gx,gy,before]=await run("(()=>{const g=document.querySelector('#wf-sum-card .pn-grip').getBoundingClientRect();return [g.left+g.width/2,g.top+g.height/2,$('wf-sum-card').offsetWidth]})()");
  const grip=(type,dx)=>debug.sendCommand('Input.dispatchMouseEvent',{type,x:gx+dx,y:gy,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  await grip('mousePressed',0);await grip('mouseMoved',35);await grip('mouseReleased',35);
  await ready("$('wf-sum-card').offsetWidth>"+(before+15));
  assert.ok(await run('StudioWorkbench.readPanes().state.weight>1'));
  await split('wfLeft',32,0);await split('wfCards',0,24);await split('wfOut',0,28);
  await click('[data-page=modeling]');await ready("!!document.querySelector('.m21-stagehead .pn-actions')");
  await click('[data-m21=togglePanel]');assert.ok(await run("!document.querySelector('.m21-editor').offsetWidth"));
  await click('[data-m21=togglePanel]');await split('modelLeft',22,0);debug.detach();
  await run("StudioModeling.invoke('studio_structure_create',{name:'Demo',atoms:[{element:'H',x:0,y:0,z:0},{element:'H',x:.75,y:0,z:0}]})");
  await ready("!!StudioModeling.getViewer()");
  const id=await run("StudioPanes.detach('model')");
  const pop=BrowserWindow.fromWebContents(require('electron').webContents.fromId(id));
  for(let i=0;i<25&&!await pop.webContents.executeJavaScript("!!document.querySelector('canvas')&&document.body.dataset.ready==='yes'");i++)await wait(100);
  assert.ok(await pop.webContents.executeJavaScript("!!document.querySelector('canvas')&&document.body.dataset.ready==='yes'"));
  pop.destroy();
  const xyz=[1.1,1.3,2.1,2.4].map(d=>'2\nframe\nNa 0 0 0\nCl '+d+' 0 0\n').join('');
  await run("loadXYZ("+JSON.stringify(xyz)+",'test.xyz','test.xyz',false,{cell:[12,12,12],periodic:'XYZ'});StudioScience.open('rdf')");
  await ready("!!$('ta-run')");
  await run("$('ta-a').value='Na';$('ta-b').value='Cl';$('ta-cutoff').value='4'");
  await click('#ta-run');await ready("!!document.querySelector('#ta-plot svg.ta-chart')");
  await menu('.ta-plot-head');await choose('编辑外观');await click('[data-pn-swatch="深海"]');await click('#dialog-actions .primary');
  await menu('.ta-plot-head');
  const existing=new Set(BrowserWindow.getAllWindows().map(w=>w.id));
  await choose('在独立窗口查看');
  const findChart=()=>BrowserWindow.getAllWindows().find(w=>!existing.has(w.id));
  for(let i=0;i<30&&!findChart();i++)await wait(80);
  const chart=findChart();assert.ok(chart,'chart window');
  for(let i=0;i<30&&!await chart.webContents.executeJavaScript("document.querySelector('img')?.naturalWidth>0");i++)await wait(80);
  assert.ok(await chart.webContents.executeJavaScript("document.querySelector('img')?.naturalWidth>0"));
  await chart.webContents.executeJavaScript("document.getElementById('plus').click()");
  assert.equal(await chart.webContents.executeJavaScript("document.querySelector('img').style.width"),'125%');
  chart.destroy();await click('[data-page=workflow]');
  const dims=win.getContentSize();win.setContentSize(1060,705);await wait(250);
  const width=await run("[$('workflow').scrollWidth,$('workflow').clientWidth,document.body.scrollWidth,innerWidth]");console.log('Compact',width);
  assert.ok(width[0]<=width[1]+3&&width[2]<=width[3]+3);
  await capture('qa221-compact');win.setContentSize(...dims);
  console.log('PASS mixed shell discovery / pane styles and visibility / resize / model and chart popups');
};
