'use strict';
(()=>{
  const button=$('check-updates');
  if(!api.updates){button.hidden=true;return;}
  async function check(action){
    button.disabled=true;const old=button.innerHTML;button.textContent='正在检查…';
    try{
      const info=await api.updates(action);
      if(info?.cancelled)return;
      const body='<p>当前版本　'+esc(settings.version)+'</p><p>发布版本　'+esc(info.version)+'</p><p class="meta">'+esc(info.source)+'</p>'+
        (info.notes?'<pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:30vh;overflow:auto">'+esc(info.notes)+'</pre>':'');
      modal(info.available?'发现新版 Studio':'当前已是最新版本',body,[['关闭'],['打开发布页',()=>api.updates('open'),true]]);
    }catch(e){
      modal('检查更新失败','<p>'+esc(displayError(e))+'</p>',[['关闭'],['打开发布页',()=>api.updates('open')],['重试',()=>{setTimeout(()=>check(),0);},true]]);
    }finally{button.innerHTML=old;button.disabled=false;}
  }
  button.onclick=()=>check();
})();
