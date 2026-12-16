/* Browser-only file:// compatibility bridge. Native windows already have the
 * isolated Electron preload and must never use browser file pickers or data. */
(function(){
  'use strict';
  if (window.studio) return;
  document.documentElement.classList.add('web-preview');

  const offlineScript=new URL('browser-data.js',document.currentScript.src);
  let packagePromise;
  function resources(){
    return packagePromise ||= new Promise((resolve,reject)=>{
      const tag=document.createElement('script');
      tag.src=offlineScript.href;
      tag.onload=()=>{
        const data=window.CPStudioLocalResources;delete window.CPStudioLocalResources;tag.remove();
        if(!data)reject(Error('未读取到离线资源。请确认 browser-data.js 位于同一目录。'));
        else resolve(data);
      };
      tag.onerror=()=>reject(Error('离线资源文件加载失败，请保留完整的 Studio 目录。'));
      document.head.append(tag);
    });
  }
  async function inflate(key){
    if(typeof DecompressionStream!=='function')throw Error('离线示例需要支持 gzip 的浏览器。请用较新版本的 Edge、Chrome 或桌面版。');
    const encoded=(await resources())[key];
    if(!encoded)throw Error('未找到离线资源 '+key);
    const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  const fileMap=new Map(),projectHistory=[];
  const local={id:'local',protocol:'local',name:'本地摘要',model:'',url:'',hasKey:false};
  const settings={version:'离线预览',engine:'bundle',distro:'',mpi:1,omp:1,env:'',dataDir:'',executable:'',mpiExe:'',vmd:'',ovito:'',
    documents:'桌面版工作目录',cpus:navigator.hardwareConcurrency||1,ai:local,aiProfiles:[local],hasKey:false};
  const init=async()=>structuredClone({...settings,recent:projectHistory});
  const desktop=action=>()=>{throw Error(action+'需要桌面版，请打开 CP2K Studio.exe。网页预览支持本地读取、编辑和导出。');};
  const kindOf=name=>{
    if(/^q_native\.txt$/i.test(name))return 'log';
    if(/\.cp2ks$/i.test(name))return 'project';
    if(/\.(inp|in|restart|inc)$/i.test(name))return 'input';
    if(/\.(out|log|err|ener)$/i.test(name))return 'log';
    if(/\.(csv|tsv|dat|txt)$/i.test(name)||/^(COLVAR|HILLS)(?:[.-].*)?$/i.test(name))return 'table';
    if(/\.(xyz|extxyz|pdb|cif|data|vasp|poscar|lmp|lammps)$/i.test(name)||/^(POSCAR|CONTCAR)$/i.test(name))return 'data';
    return '';
  };
  const accept={project:'.cp2ks',input:'.inp,.in,.restart,.inc',log:'.out,.log,.err,.ener,.txt',xml:'.xml'};
  function pick(kind,multi=false){
    return new Promise(resolve=>{
      const input=document.createElement('input');input.type='file';input.multiple=multi;
      if(accept[kind])input.accept=accept[kind];
      if(kind==='folder')input.webkitdirectory=true;
      input.hidden=true;document.body.append(input);
      const done=files=>{input.remove();resolve(files);};
      input.addEventListener('change',()=>done(Array.from(input.files)),{once:true});
      input.addEventListener('cancel',()=>done([]),{once:true});input.click();
    });
  }
  function get(file){
    const selected=fileMap.get(file);
    if(!selected)throw Error('请重新选择本地文件。');
    return selected;
  }
  async function shortText(file,maxMB=48){
    if(file.size>maxMB*1024**2)throw Error('浏览器预览上限为 '+maxMB+' MiB。大文件请用桌面版分帧打开。');
    return file.text();
  }
  const basename=s=>String(s).split(/[\\/]/).pop();
  const describe=(file,kind)=>({file,name:basename(file),dir:file.slice(0,Math.max(0,file.lastIndexOf('/'))),kind:kind||kindOf(basename(file))||'data'});
  function bind(f){
    const path=f.webkitRelativePath||f.name;
    let key=path,i=1;
    while(fileMap.has(key)&&fileMap.get(key)!==f)key='导入 '+(++i)+'/'+path;
    fileMap.set(key,f);return key;
  }
  async function files(kind,paths){
    const picked=paths?.length?paths:await pick(kind,kind!=='project');
    const out=[];
    for(const f of picked){
      if(!(f instanceof File))continue;
      if(kind==='folder'&&(!kindOf(f.name)||kindOf(f.name)==='project'))continue;
      const key=bind(f),forced=['folder','all'].includes(kind)?undefined:kind;
      out.push(describe(key,forced));
    }
    return out;
  }
  async function openPath(rec){
    const f=get(rec.file);
    const result={...describe(rec.file,rec.kind),size:f.size};
    if(rec.kind==='log'){
      if(typeof toast==='function')toast('浏览器读取已选日志的当前快照。持续跟踪请使用桌面版。',4500);
      return result;
    }
    return {...result,text:await shortText(f)};
  }
  async function watch(file,position){
    const f=get(file),offset=position?.offset||0;
    if(offset>=f.size)return {offset,size:f.size,id:file,chunk:''};
    const end=Math.min(offset+1024*1024,f.size);
    let chunk=await f.slice(offset,end).text();
    if(end===f.size&&!/[\r\n]$/.test(chunk))chunk+='\n';
    return {offset:end,size:f.size,id:file,chunk};
  }
  function save(name,data){
    name=basename(name).replace(/[\\/:*?"<>|]/g,'_')||'export.txt';
    const a=document.createElement('a');a.download=name;
    const blob=data instanceof Blob?data:new Blob([data],{type:'text/plain;charset=UTF-8'});
    const url=URL.createObjectURL(blob);a.href=url;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return name;
  }
  function historyAdd(file){
    const index=projectHistory.indexOf(file);
    if(index>=0)projectHistory.splice(index,1);
    projectHistory.unshift(file);projectHistory.length=Math.min(projectHistory.length,12);
  }
  async function saveProject(data){
    const project={format:'cp2k-studio',version:1,title:data.title,draft:data.draft,env:data.env,
      files:data.files.map(r=>({path:r.file,kind:r.kind,options:r.options||{}}))};
    const name=(data.title||'工作空间').replace(/[\\/:*?"<>|]/g,'_')+'.cp2ks';
    const body=JSON.stringify(project,null,2);
    save(name,body);
    const file=bind(new File([body],name,{type:'application/json'}));historyAdd(file);return file;
  }
  async function readProject(file){
    const d=JSON.parse((await shortText(get(file),12)).replace(/^\uFEFF/,''));
    if(d.format!=='cp2k-studio'||d.version!==1||!Array.isArray(d.files))throw Error('请选择 CP2K Studio 工程文件。');
    const mapped=d.files.map(r=>{
      const path=String(r.path||'').replaceAll('\\','/'),key=path.replace(/^\.\//,'');
      return {...describe(key,['data','input','table','log'].includes(r.kind)?r.kind:'data'),missing:!fileMap.has(key),options:r.options||{}};
    });
    historyAdd(file);
    return {path:file,title:String(d.title||basename(file)),draft:typeof d.draft==='string'?d.draft:'',env:d.env,files:mapped};
  }
  async function definition(mode){
    if(mode==='import'){
      const [file]=await pick('xml');if(!file)return;
      const data=await shortText(file,72);
      if(!data.includes('<CP2K_INPUT>'))throw Error('请选择由 CP2K 导出的输入定义 XML。');
      return {data,filename:file.name};
    }
    return {data:await inflate('xml'),filename:''};
  }
  async function readLibrary(_type,name){
    if(!['BASIS_MOLOPT','GTH_POTENTIALS','BASIS_SET','POTENTIAL'].includes(name))return null;
    return {name,text:await inflate(name)};
  }
  async function chooseLibrary(){
    const [f]=await pick('library');if(!f)return;
    return {name:f.name,text:await shortText(f,24)};
  }
  // Do not register credentials, perform background requests or run local tools.
  window.studio=Object.freeze({
    browserPreview:true,init,getWindow:async()=>null,listen:()=>{},broadcast:()=>{},
    loadSample:async()=>{
      const [sample,xyz]=await Promise.all([inflate('sample'),inflate('xyz')]);return {sample:JSON.parse(sample),xyz};
    },
    dropped:items=>items,files,openPath,watch,definition,readLibrary,chooseLibrary,saveProject,readProject,
    save:async(name,data)=>save(name,data),snapshot:async url=>{
      const a=document.createElement('a');a.download='structure.png';a.href=url;a.click();return a.download;
    },
    history:async()=>[],cancelChat:()=>{},newWorkspace:desktop('新建独立工作空间'),popup:desktop('分离与联动窗口'),
    config:desktop('保存运行环境和 AI 密钥'),check:desktop('检测计算环境'),launch:desktop('启动计算'),stop:desktop('管理计算'),
    external:desktop('调用 VMD 或 OVITO'),pick:desktop('选择可执行程序或运行目录'),reveal:desktop('在资源管理器中定位'),
    showFolder:desktop('打开本机目录'),importAI:desktop('读取 AI 服务密钥'),exportAI:desktop('导出 AI 服务档案'),chat:desktop('连接模型服务'),
    xyzFrame:desktop('索引大文件'),progress:desktop('查询后台进程'),recent:desktop('打开本机运行记录')
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button');
    if(!b)return;
    const dedicated={run:'启动计算','save-settings':'保存配置和凭据','check-engine':'检测运行环境','import-ai':'导入服务配置','export-ai':'导出服务配置'};
    const action=Object.hasOwn(dedicated,b.id)?dedicated[b.id]:b.dataset.action==='vmd'||b.dataset.action==='ovito'||b.dataset.action==='visual'?'调用 VMD 或 OVITO':null;
    if(action){
      e.preventDefault();e.stopImmediatePropagation();
      if(typeof toast==='function')toast(action+'请使用 CP2K Studio.exe。当前为离线浏览器预览。',4800);
    }
  },true);
})();

