'use strict';
module.exports=async({run,click,ready,wait,assert,capture,checkFinish})=>{
  const state=()=>run("({frame:currentFrame,atoms:trajectory?.atoms,step:snap.step,selected:view.getScene()?.indices})");
  const before=await state();
  const prefix='cp2k';
  assert.ok(await run("$('brand-version').textContent===settings.version && document.title.includes(settings.version)"));
  await click('[data-page=workflow]');await ready("!!$('wf-sum-card')");
  await click('[data-page=settings]');await click('[data-settings=appearance]');
  await ready("!!$('appearance-editor')&&!!$('theme-card')");
  const select=(key,value)=>click('#appearance-editor [data-pref="'+key+'"][data-value="'+value+'"]');
  try{
    assert.ok(await run("document.documentElement.dataset.palette==='night'"));
    await checkFinish('glass');
    assert.equal(await run("document.querySelectorAll('#appearance-editor [data-pref=theme]').length"),0);
    await capture('qa222-appearance-settings');

    // Exercise real CSS in Electron, including the fallback even on GPU-less CI.
    const glass=()=>run("StudioBoot.read().cardGlass && $('card-glass').checked");
    const blur=()=>run("getComputedStyle($('wf-sum-card')).backdropFilter");
    const mode=await run("document.documentElement.dataset.compositing");
    const reduced=await run("matchMedia('(prefers-reduced-transparency: reduce)').matches");
    assert.equal(await glass(),false);
    assert.equal(await blur(),'none');
    await click('#card-glass');
    assert.equal(await glass(),true);
    const composite=m=>run("document.documentElement.dataset.compositing="+JSON.stringify(m)+";window.dispatchEvent(new Event('studio-compositing'));true");
    try{
      await composite('hardware');
      if(reduced)assert.equal(await blur(),'none');
      else assert.match(await blur(),/blur\(14px\)/);
      await select('finish','solid');assert.equal(await blur(),'none');
      await select('finish','frost');
      if(!reduced)assert.match(await blur(),/blur\(22px\)/);
      await composite('software');assert.equal(await blur(),'none');
      assert.equal(await glass(),true);
      await composite('hardware');
      if(!reduced)assert.match(await blur(),/blur\(22px\)/);
      await click('#card-glass');assert.equal(await blur(),'none');
      assert.equal(await glass(),false);
    }finally{
      if(mode)await composite(mode);
      else await run("delete document.documentElement.dataset.compositing;StudioAppearance.syncFinish()");
    }
    for(const finish of ['frost','solid','glass']){
      await select('finish',finish);
      await checkFinish(finish);
    }
    for(const material of ['ceramic','prism','classic']){
      await click('#material-options [data-render="'+material+'"]');
      assert.equal(await run("view.getMaterial()"),material);
      assert.equal(await run("$('view-material').value"),material);
      assert.equal(await run("localStorage.getItem('"+prefix+".viewer.material.v1')"),material);
      assert.deepEqual(await state(),before);
    }

    // 1. Open theme gallery window, verify filters, light presets, live preview + Cancel rollback
    await click('#theme-browse');
    await ready("!!$('theme-window')?.open");
    assert.equal(await run("document.querySelectorAll('#theme-choices .theme-tile').length"),17);
    await click('#theme-filters [data-filter="classic"]');
    await ready("document.querySelectorAll('#theme-choices .theme-tile').length===15");
    await click('#theme-filters [data-filter="light"]');
    await ready("document.querySelectorAll('#theme-choices .theme-tile').length===6");
    await capture('qa222-theme-window');
    await click('#theme-choices [data-value="mint"]');
    await ready("document.documentElement.dataset.themeId==='mint'");
    await click('#theme-cancel');
    await ready("!$ ('theme-window')");
    assert.equal(await run("StudioAppearance.inspect().theme"),'night');
    assert.equal(await run("document.documentElement.dataset.themeId"),'night');

    // 2. Apply bright preset mint and inspect rendered page
    await click('#theme-browse');
    await ready("!!$('theme-window')?.open");
    await click('#theme-filters [data-filter="light"]');
    await click('#theme-choices [data-value="mint"]');
    await click('#theme-apply');
    await ready("!$('theme-window')&&StudioAppearance.inspect().theme==='mint'");
    assert.equal(await run("document.documentElement.dataset.palette"),'frostlight');
    assert.equal(await run("document.documentElement.dataset.themeId"),'mint');
    await capture('qa222-theme-light');

    // 3. Apply nord and test accent / scene colour checks
    await click('#theme-browse');
    await ready("!!$('theme-window')?.open");
    await click('#theme-choices [data-value="nord"]');
    await click('#theme-apply');
    await ready("!$('theme-window')&&StudioAppearance.inspect().theme==='nord'");
    assert.ok(await run("getComputedStyle($('ai')).backgroundColor==='rgb(52, 60, 74)'"));
    await select('accent','#83d5ae');await select('scene','#ffffff');
    assert.ok(await run("document.documentElement.classList.contains('scene-bright') && $('scene-hex').value==='#FFFFFF'"));
    await run("$('scene-hex').value='#D5DBDF';$('scene-hex').dispatchEvent(new Event('change'))");
    assert.ok(await run("JSON.parse(localStorage.getItem('"+prefix+".appearance.v1')).scene==='#d5dbdf'"));
    await select('accent','');await select('scene','');
    await capture('qa-appearance');
    await click('[data-page=overview]');
    await ready("!!$('canvas').querySelector('canvas') && $('canvas').clientWidth>60");
    assert.deepEqual(await state(),before);
    await capture('qa-nord');

    // 4. Create DIY theme with custom colors & glass sliders, verify CSS vars & persistence, then edit and delete
    await click('[data-page=settings]');await click('[data-settings=appearance]');
    await ready("!!$('appearance-editor')");
    assert.ok(await run("$('scene-hex').value==='#303947'"));
    await click('#theme-diy');
    await ready("!!$('theme-window')?.open && !!$('ct-name')");
    await run(`(()=>{
      $('ct-name').value='极夜青晶';$('ct-name').dispatchEvent(new Event('input'));
      $('hex-bg').value='#101B27';$('hex-bg').dispatchEvent(new Event('input'));
      $('hex-panel').value='#182838';$('hex-panel').dispatchEvent(new Event('input'));
      $('hex-accent').value='#64E3FF';$('hex-accent').dispatchEvent(new Event('input'));
      $('ct-alpha').value='18';$('ct-alpha').dispatchEvent(new Event('input'));
      $('ct-blur').value='22';$('ct-blur').dispatchEvent(new Event('input'));
      $('ct-power').value='92';$('ct-power').dispatchEvent(new Event('input'));
    })()`);
    await wait(120);
    await ready("!$('theme-save').disabled");
    await capture('qa222-theme-diy');
    await click('#theme-save');
    await ready("!$('theme-window')&&StudioAppearance.inspect().users.length===1");
    assert.ok(await run("document.documentElement.classList.contains('user-theme')"));
    assert.equal(await run("document.documentElement.style.getPropertyValue('--studio-glass-alpha')"),'82%');
    assert.equal(await run("document.documentElement.style.getPropertyValue('--studio-glass-blur')"),'22px');
    assert.equal(await run("document.documentElement.style.getPropertyValue('--studio-glass-power')"),'92%');

    // Edit & delete via '我的主题'
    await click('#theme-mine');
    await ready("!!$('theme-window')?.open && !!$('theme-change')");
    await click('#theme-change');
    await ready("!!$('ct-name')");
    await run("$('ct-name').value='极夜青晶 v2';$('ct-name').dispatchEvent(new Event('input'))");
    await wait(80);
    await click('#theme-save');
    await ready("!$('theme-window')&&StudioAppearance.inspect().users[0].name==='极夜青晶 v2'");
    await click('#theme-mine');
    await ready("!!$('theme-window')?.open && !!$('theme-delete')");
    await click('#theme-delete');
    await click('#theme-remove');
    await ready("!!document.querySelector('#theme-choices .theme-empty')");
    await click('#theme-apply');
    await ready("!$('theme-window')&&StudioAppearance.inspect().users.length===0");

    await click('#appearance-reset');
    assert.ok(await run("view.getMaterial()==='metal' && document.documentElement.dataset.palette==='night'"));
    await checkFinish('glass');
    assert.deepEqual(await state(),before);
    assert.ok(await run("document.documentElement.classList.contains('theme-active')"));
    await click('[data-settings=ai]');
    await run("$('setting-protocol').value='codex';$('setting-protocol').dispatchEvent(new Event('change'))");
    assert.ok(await run("!$('setting-apiKey') && !$('setting-url') && $('setting-model').value==='' && $('setting-name').value==='Codex'"));
    await click('#remove-ai');
    await click('[data-settings=engine]');
  }finally{
    await run("if(document.getElementById('theme-window'))document.getElementById('theme-window').close();formSettings=null;go('overview')");
  }
  console.log('PASS theme window, 4 bright presets, DIY editor, scene colour, version and optional Codex profile');
};
