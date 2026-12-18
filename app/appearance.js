'use strict';
const StudioAppearance=(()=>{
  const key='cp2k.appearance.v1';
  // Presets keep the original palette identifiers for saved personal themes.
  // Studio's original graphite, followed by dark workbench palettes adapted
  // from Nord, Catppuccin Mocha, and a low-saturation green.
  const presets={
    orbit:['轨道舱 · 极光','#101620','#0b1019','#171f2c','#222e41','#3f5068','#a6b5c8','#edf3ff','#9ee7ff','#111e34'],
    iris:['鸢尾灰 · 1.8','#252533','#21212e','#30303f','#393947','#515161','#bcbccc','#f0f0f6','#d2f99c','#292938'],
    graphite:['石墨灰','#1b1d20','#202225','#25272b','#2e3034','#3b3e43','#a3abb5','#e1e4e8','#edb46c','#303338'],
    nord:['北境蓝 · Nord','#242933','#2e3440','#343c4a','#3b4252','#4c566a','#bcc8d8','#eceff4','#88c0d0','#303947'],
    mocha:['摩卡 · Mocha','#11111b','#181825','#1e1e2e','#29293d','#454560','#bac2de','#cdd6f4','#cba6f7','#28283d'],
    fir:['云杉绿','#101d1c','#172625','#1d2d2c','#243937','#36504c','#a5bdb5','#e2eeeb','#83d5ae','#243431'],
    coal:['碳黑','#101113','#161719','#1b1d1f','#242628','#393b3f','#a4a9b0','#e7e9ec','#9cc8ff','#1e2023'],
    abyss:['深海青岚','#0b1522','#070f1a','#101d2e','#182a42','#2c476b','#9cb8d4','#eaf7ff','#57e2e5','#0b1829'],
    amber:['暮光琥珀','#161213','#0e0c0d','#1e1819','#2a2123','#4c3a3e','#c4aeb2','#fff5ee','#ffb870','#1a1416'],
    nebula:['星云暗紫','#131120','#0b0a15','#1a172c','#25203d','#423a66','#b2abd6','#f2eeff','#b8a4ff','#151226'],
    frostlight:['晴霜明镜','#e8eff8','#dde6f3','#f5f8fd','#e7eef8','#b5c7df','#4e617c','#162235','#2563eb','#f4f7fc']
  };
  const props=['bar','light','dock','strip','line','muted','ink','accent','scene'];
  const accents=['#9ee7ff','#b2b7ff','#d2f99c','#edb46c','#88c0d0','#cba6f7','#83d5ae','#9cc8ff','#ef9d9f'];
  const scenes=['#15171a','#303338','#414955','#d9dfe5','#ffffff'];
  const valid=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
  function read(){
    let v={};try{v=JSON.parse(localStorage.getItem(key))||{};}catch{}
    return {theme:Object.hasOwn(presets,v.theme)?v.theme:'orbit',
      finish:['glass','frost','solid'].includes(v.finish)?v.finish:'glass',
      scene:valid(v.scene)?v.scene:'',accent:valid(v.accent)?v.accent:''};
  }
  let state=read(),lastBar,lastStage={bg:'#111e34',dark:true,glow:'#385471'};
  function apply(){
    const el=document.documentElement,colors=presets[state.theme].slice(1);
    if(state.accent)colors[7]=state.accent;
    if(state.scene)colors[8]=state.scene;
    const rgb=colors[8].slice(1).match(/../g).map(n=>parseInt(n,16));
    const dark=rgb[0]*.213+rgb[1]*.715+rgb[2]*.072<150;
    props.forEach((name,i)=>el.style.setProperty('--'+name,colors[i]));
    el.dataset.palette=state.theme;
    el.dataset.finish=state.finish;
    el.classList.toggle('theme-active',state.theme!=='orbit'||!!state.accent);
    el.classList.toggle('scene-flat',!!state.scene||state.theme!=='orbit');
    el.classList.toggle('scene-bright',!dark);
    const glowMap={orbit:'#385471',iris:'#505264',abyss:'#235e6e',amber:'#5e3d34',nebula:'#493d75',frostlight:'#bfd5f2'};
    const glow=state.scene?null:(glowMap[state.theme]||null);
    lastStage={bg:colors[8],dark,glow};
    view?.setBackground(colors[8],dark,glow);
    samplePreview?.setBackground(colors[8],dark,glow);
    window.StudioModeling?.setTheme?.(colors[8],dark,glow);
    if(lastBar!==colors[0]&&!isPanel){
      lastBar=colors[0];
      api.themeBar?.(lastBar).catch(()=>{});
    }
  }
  function save(patch){
    state={...state,...patch};apply();
    try{localStorage.setItem(key,JSON.stringify(state));}catch{toast('外观已更新，本次设置仅在当前窗口生效。');}
    sync();
  }
  function sync(){
    const root=$('appearance-editor');if(!root)return;
    for(const b of all('button[data-pref]',root))
      b.setAttribute('aria-pressed',String(state[b.dataset.pref]===b.dataset.value));
    for(const b of all('button[data-render]',root))b.setAttribute('aria-pressed',String(b.dataset.render===$('demo-material').value));
    const bg=state.scene||presets[state.theme][9];
    $('scene-picker').value=bg;$('scene-hex').value=bg.toUpperCase();
    $('scene-hex').setCustomValidity('');
  }
  function swatches(pref,colors){
    return `<button class="btn follow-color" data-pref="${pref}" data-value="">跟随主题</button>`+
      colors.map(color=>`<button class="color-swatch" data-pref="${pref}" data-value="${color}" aria-label="${color}" title="${color}" style="--swatch:${color}"></button>`).join('');
  }
  function render(){
    const choices=Object.entries(presets).map(([name,[label,bar,base,dock,strip,line,muted,ink,accent,scene]])=>`
      <button class="theme-option" data-pref="theme" data-value="${name}" style="--demo-accent:${accent};--demo-dock:${dock};--demo-bar:${bar};--demo-strip:${strip};--demo-ink:${ink};--demo-muted:${muted};--demo-line:${line};--demo-scene:${scene}">
        <span class="theme-demo" aria-hidden="true"><span></span><i></i><svg viewBox="0 0 90 42" preserveAspectRatio="none">
        <path d="M0 10H90 M0 22H90 M0 34H90" stroke="var(--demo-line)"/>
        <path d="M0 6 8 17 14 9 21 27 28 21 35 25 41 18 49 30 55 27 60 33 68 31 77 35 90 35" stroke="var(--demo-accent)" stroke-width="1.6" fill="none"/></svg></span>
        <span>${label} ${icon('check')}</span></button>`).join('');
    $('setting-fields').innerHTML=`<section id="appearance-editor">
      <div class="row"><h2>工作区配色</h2><span class="push"></span><button class="btn" id="appearance-reset">${icon('rotate-ccw')}恢复默认</button></div>
      <div class="theme-options">${choices}</div>
      <div class="appearance-row"><h3>面板材质</h3><div class="finish-options">
        <button data-pref="finish" data-value="glass">光谱玻璃</button>
        <button data-pref="finish" data-value="frost">柔雾</button>
        <button data-pref="finish" data-value="solid">纯色</button>
      </div></div>
      <div class="appearance-row"><h3>强调色</h3><div>${swatches('accent',accents)}</div></div>
      <div class="appearance-row"><h3>三维视图背景</h3><div>${swatches('scene',scenes)}
        <label class="custom-scene" title="自定义颜色"><input type="color" id="scene-picker" aria-label="自定义视图背景">自定义</label>
        <input id="scene-hex" maxlength="7" aria-label="背景色十六进制值" spellcheck="false"></div></div>
      <div class="appearance-row"><h3>原子材质</h3><div class="finish-options" id="material-options"></div></div>
    </section>`;
    for(const b of all('#appearance-editor [data-pref]'))b.onclick=()=>save({[b.dataset.pref]:b.dataset.value});
    const selector=$('demo-material');
    const options=$('material-options');
    for(const option of selector.options){
      if(option.value==='edit')continue;
      const b=document.createElement('button');
      b.dataset.render=option.value;
      b.textContent=option.text;
      b.onclick=()=>{
        selector.value=option.value;
        selector.dispatchEvent(new Event('change',{bubbles:true}));
      };
      options.append(b);
    }
    const edit=document.createElement('button');
    edit.id='appearance-edit-material';edit.innerHTML=icon('sliders-horizontal')+'编辑材质';
    edit.onclick=wrap(()=>StudioMaterials.edit());
    options.append(edit);
    $('appearance-reset').onclick=()=>{
      save({theme:'orbit',scene:'',accent:'',finish:'glass'});
      selector.value='metal';selector.dispatchEvent(new Event('change',{bubbles:true}));
    };
    $('scene-picker').oninput=e=>save({scene:e.target.value});
    const hex=$('scene-hex');
    hex.oninput=()=>hex.setCustomValidity('');
    hex.onchange=()=>{
      const value=hex.value.trim().replace(/^#?/,'#').toLowerCase();
      if(!valid(value)){hex.setCustomValidity('请输入六位十六进制颜色，例如 #303338');hex.reportValidity();return;}
      save({scene:value});
    };
    hex.onkeydown=e=>{if(e.key==='Enter')hex.blur();if(e.key==='Escape'){sync();hex.blur();}};
    sync();icons();
  }
  window.addEventListener('storage',e=>{if(e.key===key){state=read();apply();sync();}});
  document.addEventListener('change',e=>{if(e.target.closest('.material-picker'))sync();});
  window.addEventListener('storage',e=>{if(e.key==='cp2k.viewer.material.v1')queueMicrotask(sync);});
  return {apply,render,stageTheme:()=>({...lastStage}),inspect:()=>({...state,themes:Object.fromEntries(Object.entries(presets).map(([k,v])=>[k,v[0]]))}),update:patch=>{
        if(patch.theme&&!Object.hasOwn(presets,patch.theme))throw Error('未知主题。');
        if([patch.accent,patch.scene].some(c=>c&&!valid(c)))throw Error('颜色格式应为 #RRGGBB。');
        save(patch);
      }};
})();
