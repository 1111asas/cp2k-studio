'use strict';
const pkg=require('./package.json');
const repo='1111asas/cp2k-studio';
const releaseUrl='https://github.com/'+repo+'/releases/latest';
const name=pkg.productName.replaceAll(' ','-');
function candidate(filename,prefix=name,suffix=pkg.versionSuffix){
  if(!filename.startsWith(prefix+'-'))return;
  const fields=filename.slice(prefix.length+1).split(suffix+'-');
  if(fields.length!==2||!/^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/.test(fields[0])||!['Setup.exe','Portable.zip'].includes(fields[1]))return;
  return fields[0];
}
function cmp(a,b){const x=a.split('.').map(Number),y=b.split('.').map(Number);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];}
function latest(files,current=pkg.version){
  const valid=files.map(filename=>({filename,version:candidate(filename)})).filter(f=>f.version).sort((a,b)=>cmp(b.version,a.version));
  if(!valid.length)throw Error('没有找到与当前版本系列匹配的安装包或便携包。');
  const version=valid[0].version;
  return {available:cmp(version,current)>0,version:version+pkg.versionSuffix,files:valid.filter(f=>f.version===version).map(f=>f.filename)};
}
function parseRelease(release){
  if(!release||release.draft||release.prerelease||!Array.isArray(release.assets))throw Error('没有可用的正式发行版。');
  const info=latest(release.assets.map(a=>String(a.name)));
  return {...info,notes:String(release.body||'').slice(0,5000),source:'GitHub Releases'};
}
async function fetchRelease(fetchImpl){
  let lastError;
  for(let attempt=0;attempt<2;attempt++){
    try{
      const res=await fetchImpl('https://api.github.com/repos/'+repo+'/releases/latest',{headers:{Accept:'application/vnd.github+json','User-Agent':'CP2K-Studio'},signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error('GitHub 返回 HTTP '+res.status+'，请稍后重试或直接打开发布页。');
      return parseRelease(await res.json());
    }catch(e){
      lastError=e;
      if(attempt===0&&e?.name!=='SyntaxError')continue;
      throw Error((e?.message||'网络请求失败')+'（可点击“打开发布页”查看最新版本）');
    }
  }
  throw lastError;
}
function registerUpdates({handler,net,shell}){
  handler('updates',async(action='check')=>{
    if(action==='open')return shell.openExternal(releaseUrl);
    return {...await fetchRelease(net.fetch.bind(net)),internal:false};
  });
}
module.exports={candidate,latest,cmp,parseRelease,fetchRelease,registerUpdates,releaseUrl};
