'use strict';
const StudioBoot=(()=>{
  const root=document.documentElement,T=StudioThemeData;
  function preference(key){
    try{return localStorage.getItem(key);}catch{return null;}
  }
  function read(){
    try{return T.normalize(JSON.parse(preference('cp2k.appearance.v1')));}catch{return T.normalize();}
  }
  function paint(s){
    const theme=T.resolve(s),{colors:c,custom,pale}=theme;
    for(const [name,value] of Object.entries(c))root.style.setProperty('--'+name,value);
    root.dataset.palette=pale?'frostlight':custom?'custom':s.theme;
    root.dataset.themeId=s.theme;
    root.dataset.cardGlass=s.cardGlass?'on':'off';
    root.dataset.finish=root.dataset.compositing==='software'?'solid':s.finish;
    root.classList.toggle('theme-active',s.theme!=='orbit'||!!s.accent);
    root.classList.toggle('user-theme',!!custom);
    root.classList.toggle('tinted-theme',!!custom||pale&&s.theme!=='frostlight');
    root.style.setProperty('--on-accent',T.contrast(c.accent,'#ffffff')>T.contrast(c.accent,'#111724')?'#ffffff':'#111724');
    for(const [k,suffix] of [['alpha','%'],['blur','px'],['power','%']]){
      if(custom)root.style.setProperty('--studio-glass-'+k,custom[k]+suffix);
      else root.style.removeProperty('--studio-glass-'+k);
    }
    return theme;
  }
  const kept=preference('cp2k.assistant.open'),open=kept===null?innerWidth>=1440:kept==='1';
  root.dataset.ai=open?'open':'closed';
  const initial=read();
  let sent='';
  function syncNative({bar,dock,light}){
    const key=bar+dock+light;
    if(sent===key)return;
    sent=key;
    globalThis.studio?.themeBar?.(bar,dock,light).catch(()=>{sent='';});
  }
  syncNative(paint(initial).colors);
  return {initial,read,paint,syncNative,open,automatic:kept===null};
})();
