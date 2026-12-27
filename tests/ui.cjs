'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
module.exports=async(win,app)=>{
  const run=script=>win.webContents.executeJavaScript(script,true);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const ready=async expr=>{
    for(let i=0;i<150;i++){if(await run(expr))return;await sleep(100);}
    throw Error('Timed out: '+expr+' | '+await run("document.body.innerText.slice(-500)"));
  };
  const click=async selector=>{await run('document.querySelector('+JSON.stringify(selector)+').click()');await sleep(130);};
  const capture=async name=>{
    await run('document.fonts.ready.then(()=>{for(const a of document.getAnimations())a.finish()})');
    for(let i=0;i<3;i++){
      win.webContents.invalidate();await sleep(160);await win.webContents.capturePage();
    }
    if(name==='official-home'){
      assert.ok(await run("!!document.querySelector('#frame-cards [data-curve=distance]') && $('view-name').textContent.includes('QM/MM')"));
    }
    fs.writeFileSync(path.join(__dirname,'../.build/'+name+'.png'),(await win.webContents.capturePage()).toPNG());
  };
  const checkFinish=async requested=>{
    const {saved,applied,mode}=await run("({saved:StudioAppearance.inspect().finish,applied:document.documentElement.dataset.finish,mode:document.documentElement.dataset.compositing})");
    assert.equal(saved,requested);
    assert.equal(applied,mode==='software'?'solid':requested);
    return applied;
  };
  await ready("document.body.dataset.ready==='yes'");
      const selected=process.env.CP2K_QA_ONLY;
      if(['appearance','draw23','panes221','flow22','model22','studio22','analysis22','chat21','model21','studio21','science21'].includes(selected)){
        if(selected==='appearance'){await click('#stage-action');await ready("trajectory?.frames===12 && page==='overview'");}
        await require('./'+selected+'-ui.cjs')({run,win,app,wait:sleep,ready,click,assert,capture,checkFinish});
        console.log('PASS '+selected);app.exit(0);return;
      }
  assert.equal(await run("settings.version"),require('../package.json').version+require('../package.json').versionSuffix);
  if(await run("StudioBoot.automatic")){
    assert.ok(await run("($('ai').offsetWidth>0)===matchMedia('(min-width: 1440px)').matches"));
  }
  if(!await run("$('ai').offsetWidth>0"))await click('#ai-toggle');
  assert.ok(await run("document.title.includes('CP2K Studio') && getComputedStyle($('ai')).display!=='none'"));
  await ready("!!sampleMeta && !!$('mini-view').querySelector('canvas')");
  assert.ok(await run("sampleMeta.frames===12 && sampleMeta.atoms===15 && $('mini-view').querySelector('canvas').width>0"));
  await run('pausePreview(); seekPreview(0)');await capture('official-home');
  await click('#stage-action');await ready("trajectory?.frames===12 && page==='overview'");
  assert.ok(await run("chartKey==='distance' && snap.series.distance.length===12 && snap.temperature===null"));
  await click('#next-frame');assert.equal(await run('currentFrame'),1);
  assert.match(await run('summary()'),/2\.000/);
  await capture('official-overview');
  assert.ok(await run("studioPlan('帮我看看轨迹和温度').length===0 && studioPlan('@轨迹').length===1"));
  await run("api.agentConfigure('enable')");const status=await run("api.agentConfigure('test')");
  assert.ok(status);await run("api.agentConfigure('disable')");
  console.log('PASS official structures, distance, explicit commands and local MCP');
  await run(`(() => {
    group=rawGroup;go('input');$('raw').value+='\\n# keep-my-notes\\n';$('raw').dispatchEvent(new Event('input'));
    rememberRaw();const owner={input:'task.inp'};
    rememberTaskInput(owner,{text:draft.base.replace('H2O_OT','ATTACHED_TEST').replace('STEPS 5','STEPS 17'),name:'task.inp'});
    source.detected=owner;toggleTaskInput(true);go('input');
  })()`);
  assert.ok(await run("$('param-project').value==='ATTACHED_TEST' && $('param-project').disabled && $('run').disabled"));
  await click('[data-group="动力学"]');assert.equal(await run("$('param-steps').value"),'17');
  await click('[data-group="输入文本"]');assert.ok(await run("$('raw').readOnly && $('raw').value.includes('ATTACHED_TEST')"));
  await click('#toggle-task-input');await click('[data-group="输入文本"]');
  assert.ok(await run("!$('raw').readOnly && $('raw').value.includes('keep-my-notes') && draft.dirty && !draft.base.includes('ATTACHED_TEST')"));
  await run("delete source.detected;draft.dirty=false;switchDraft(null)");
  console.log('PASS read-only task input, MD fields, script and draft restoration');
  await click('[data-page=settings]');await click('[data-settings=engine]');
  assert.ok(await run("$('setting-mpi').disabled && !$('setting-omp').disabled && !$('setting-mpiExe')"));
  const engine=await run('api.check(formSettings)');assert.match(engine,/2026\.2/);console.log('PASS runtime version',engine);
  await run("$('setting-engine').value='wsl';$('setting-engine').dispatchEvent(new Event('change'))");
  assert.ok(await run("!$('setting-mpi').disabled && !!$('setting-mpiExe')"));
  await run("$('setting-engine').value='bundle';$('setting-engine').dispatchEvent(new Event('change'))");
  for(const [id,n] of [['benchmark',10],['template',5]]){
    await click('[data-action="new"]');await click('[data-create="'+id+'"]');
    assert.equal(await run('draft.config.steps'),n);
    await click('#run');await ready("!!document.querySelector('#job-report .run-verdict')");
    const report=await run("$('job-report').innerText");
    assert.ok(await run("$('job-mpi').disabled && !$('dialog-actions').querySelector('.primary').disabled"),report);
    console.log('PASS native preflight only',id,report.slice(0,50));await click('#dismiss');
  }
  await click('[data-jump="模型与网格"]');
  assert.ok(await run("!!$('param-nGrids') && !!$('param-epsDefault')"));
  await click('[data-group="完整参数树"]');await ready("schemaWidget?.getModel()?.keywords.length===75620");
  const query=async term=>{
    await run("document.querySelector('.sx-query').value="+JSON.stringify(term)+";document.querySelector('.sx-query').dispatchEvent(new Event('input'))");
    await ready("document.querySelector('.sx-result')?.innerText.includes("+JSON.stringify(term.split('/').at(-1))+")");await click('.sx-result');
  };
  await query('_PP[0]');assert.ok(await run("!!document.querySelector('.sx-value')"));
  await query('FORCE_EVAL/DFT/MGRID/NGRIDS');
  await run("document.querySelector('.sx-value').value='5'");
  await click('.sx-edit [data-edit=set]');await ready("!!document.querySelector('.sx-apply')");await click('.sx-apply');
  assert.ok(await run("readDraft().text.includes('NGRIDS 5') && draft.dirty"));
  await capture('official-parameters');
  await run('draft.dirty=false');console.log('PASS indexed LibXC, native parameter form, preview and apply');
  assert.ok((await run('api.releaseNotes()')).includes(require('../package.json').version+require('../package.json').versionSuffix));
  app.exit(0);
};
