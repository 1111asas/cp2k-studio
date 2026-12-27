'use strict';
const StudioThemeData=(()=>{
  const flagship=['night','day'];
  const presets={
    night:['石墨夜','#171722','#0d0d14','#1d1d2a','#2c2c3e','#38394e','#a6a8c0','#eeeff7','#97a5ff','#11111a'],
    day:['日光','#e7e9f3','#f5f6fb','#ffffff','#eef0f8','#d4d7e6','#575d77','#141624','#4450d6','#ebedf5'],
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
    frostlight:['晴霜明镜','#e8eff8','#dde6f3','#f5f8fd','#e7eef8','#b5c7df','#4e617c','#162235','#2563eb','#f4f7fc'],
    silver:['云雾银白','#eff2f5','#e3e8ed','#f8fafb','#e9edf1','#bec9d2','#506273','#1c2a36','#3b6386','#edf1f6'],
    mint:['薄荷晨露','#e4f4ef','#d9ece6','#f5fcf9','#e2f3ec','#adcfc3','#406259','#15382e','#08735e','#edf8f3'],
    lilac:['薰衣草雾','#eeeafa','#e6e1f4','#faf8ff','#eee9fa','#cabfe3','#62567d','#2e2347','#7145b8','#f5f0fd'],
    cream:['暖玉奶油','#f7efe2','#f1e6d4','#fffaf2','#f6edde','#d7c4a7','#6f5b45','#382919','#98501d','#fbf4e7']
  };
  const props=['bar','light','dock','strip','line','muted','ink','accent','scene'];
  const valid=s=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s);
  const rgb=c=>c.slice(1).match(/../g).map(s=>parseInt(s,16));
  function mix(a,b,t){
    const other=rgb(b);
    return '#'+rgb(a).map((v,i)=>Math.round(v+(other[i]-v)*t).toString(16).padStart(2,'0')).join('');
  }
  function luminance(c){
    const [r,g,b]=rgb(c).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*r+.7152*g+.0722*b;
  }
  function contrast(a,b){
    const x=luminance(a)+.05,y=luminance(b)+.05;
    return Math.max(x,y)/Math.min(x,y);
  }
  const bright=bg=>contrast('#172337',bg)>contrast('#f7f9ff',bg);
  const autoInk=bg=>bright(bg)?'#172337':'#f7f9ff';
  const finishes=['glass','frost','solid'];
  function cleanTheme(v){
    if(!v||typeof v!=='object'||typeof v.name!=='string'||!v.name.trim()||
       typeof v.id!=='string'||!/^user-[a-z0-9-]{1,60}$/i.test(v.id)||
       ![v.bg,v.panel,v.accent].every(valid))return null;
    const clamp=(value,lo,hi,d)=>Number.isFinite(value)?Math.round(Math.min(hi,Math.max(lo,value))):d;
    return {id:v.id,name:v.name.trim().slice(0,32),bg:v.bg,panel:v.panel,accent:v.accent,
      ink:valid(v.ink)?v.ink:'',scene:valid(v.scene)?v.scene:'',finish:finishes.includes(v.finish)?v.finish:'glass',
      alpha:clamp(v.alpha,35,100,90),blur:clamp(v.blur,0,32,18),power:clamp(v.power,0,100,80)};
  }
  function normalize(raw){
    const users=[],seen=new Set();
    if(Array.isArray(raw?.users))for(const v of raw.users){
      const p=cleanTheme(v);if(!p||seen.has(p.id))continue;
      users.push(p);seen.add(p.id);
    }
    const theme=typeof raw?.theme==='string'&&(Object.hasOwn(presets,raw.theme)||seen.has(raw.theme))?raw.theme:'night';
    return {theme,users,scene:valid(raw?.scene)?raw.scene:'',accent:valid(raw?.accent)?raw.accent:'',
      finish:finishes.includes(raw?.finish)?raw.finish:'glass',cardGlass:raw?.cardGlass===true};
  }
  function customColors(p){
    const {bg,panel,accent}=p,ink=p.ink||autoInk(panel),pale=bright(panel);
    return [p.name,mix(panel,bg,.52),bg,panel,mix(panel,ink,.068),mix(panel,ink,.25),
      mix(panel,ink,pale?.74:.73),ink,accent,p.scene||mix(panel,bg,.4)];
  }
  function resolve(state){
    const custom=state.users.find(p=>p.id===state.theme);
    const [name,...list]=custom?customColors(custom):presets[state.theme]||presets.night;
    const colors=Object.fromEntries(props.map((p,i)=>[p,list[i]]));
    if(state.scene)colors.scene=state.scene;
    if(state.accent)colors.accent=state.accent;
    return {name,colors,custom,pale:bright(colors.dock)};
  }
  function draft(state){
    const {custom,colors:c,name}=resolve(state);
    return {id:custom?.id||'user-preview',name:custom?.name||name+' · 自定',bg:c.light,panel:c.dock,
      accent:c.accent,ink:custom?.ink||'',scene:state.scene||custom?.scene||'',
      finish:state.finish,alpha:custom?.alpha??90,blur:custom?.blur??18,power:custom?.power??80};
  }
  function select(state,id){
    const p=state.users.find(v=>v.id===id);
    if(!p&&!Object.hasOwn(presets,id))throw Error('未知主题。');
    return {...state,theme:id,accent:'',scene:'',finish:p?.finish||state.finish};
  }
  return {presets,flagship,valid,bright,autoInk,contrast,normalize,customColors,resolve,select,draft,cleanTheme,mix,finishes};
})();
if(typeof module==='object'&&module.exports)module.exports=StudioThemeData;
