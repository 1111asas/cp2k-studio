'use strict';
let lastMonitoring;
function monitoring(){return snap.status==='running'&&!source?.disconnected;}
function paintStatus(){
  if(isPanel)return;
  const busy=StudioRemote.connecting(),remote=StudioRemote.active(),link=$('v3-link');
  link.dataset.state=busy?'busy':remote?'on':'local';
  link.querySelector('.t').textContent=busy?'连接中…':remote?StudioRemote.name()+' · 已连接':'本机';
  const scan=$('v3-scan'),label=scan.querySelector('.t');
  const live=monitoring();
  lastMonitoring=live;
  const counts=scanResult&&scanCounts(scanResult.jobs);
  scan.dataset.live=String(!!counts?.main||live);
  if(detecting)label.textContent='正在检测计算…';
  else if(counts){
    const {main,workers}=counts;
    label.textContent='运行中 '+main+' 项'+(workers?'，辅助 '+workers+' 项':'')+' · '+scanResult.time+' 检测';
  }else label.textContent=live?'正在监控 1 项计算':'尚未检测计算';
  show($('v3-draft'),!!draft.dirty);
}
on('v3-link',e=>{e.stopPropagation();$('remote-switch').click();});
on('v3-scan',()=>go('jobs'));
on('v3-draft',()=>go('input'));
