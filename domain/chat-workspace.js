// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
((root,create)=>{
  const api=create();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ChatWorkspace=api;
})(globalThis,()=>{
  function parent(file){
    if(!file)return '';
    const path=String(file).replace(/[\\/]+$/,'');
    const i=Math.max(path.lastIndexOf('/'),path.lastIndexOf('\\'));
    if(i<0)return '';
    return path.slice(0,i===0||i===2&&path[1]===':'?i+1:i);
  }
  function normalize(value){
    if(!value)return '';
    const s=String(value);
    if(/^ssh:\/\//.test(s))return s;
    const drive=/^[a-z]:[\\/]/i.test(s),unc=/^[\\/]{2}/.test(s);
    if(!drive&&!unc)return s.replace(/\/+$/,'')||(s.startsWith('/')?'/':'');
    let p=s.replace(/\//g,'\\').replace(/\\+$/,'');
    if(drive&&p.length===2)p+='\\';
    // Paths inside a WSL filesystem may differ only in case.
    if(/^\\\\(?:wsl\$|wsl\.localhost)\\/i.test(p)){
      const parts=p.slice(2).split('\\');
      return '\\\\wsl.localhost\\'+(parts[1]||'').toLowerCase()+(parts.length>2?'\\'+parts.slice(2).join('\\'):'');
    }
    return p.toLowerCase();
  }
  function local(cwd=''){return {cwd,workspace:normalize(cwd)};}
  function target({project={},source,draft,server}={}){
    const record=project.files?.at(-1);
    const documents=[project,source,draft,record].filter(Boolean);
    const host=server?.id||documents.find(d=>d.remoteId)?.remoteId;
    if(host){
      const linked=documents.filter(d=>d.remoteId===host);
      const folder=linked.map(d=>d.remoteDir||parent(d.remotePath)).find(Boolean)||'/';
      return {cwd:'',workspace:'ssh://'+encodeURIComponent(host)+folder};
    }
    const dir=doc=>doc?.dir||parent(doc?.path||doc?.file);
    const cwd=(draft?.newStandalone&&dir(draft))||dir(project)||dir(source)||dir(draft)||dir(record)||'';
    return local(cwd);
  }
  return {normalize,local,target};
});
