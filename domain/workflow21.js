'use strict';
((root,factory)=>{
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CPWorkflow=api;
})(globalThis,()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  // A saved copy and this run's live result belong to the same workspace.
  // Keep identities in memory only, so reopening a project starts a fresh scope.
  const workspaces=new WeakMap();
  function workspace(project){
    if(!workspaces.has(project))workspaces.set(project,crypto.randomUUID());
    return workspaces.get(project);
  }
  function transfer(owner,next){
    if(workspaces.has(owner))workspaces.set(next,workspaces.get(owner));
  }
  function field(data,path){
    for(const key of String(path).split('.')){
      if(!data||!Object.hasOwn(data,key)||['constructor','prototype','__proto__'].includes(key))return;
      data=data[key];
    }
    return data;
  }
  function resolve(data,context){
    if(Array.isArray(data))return data.map(x=>resolve(x,context));
    if(data&&typeof data==='object')return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,resolve(v,context)]));
    if(typeof data!=='string')return data;
    const get=path=>{const v=field(context,path);if(v===undefined)throw Error('缺少上游结果：'+path);return v;};
    const ref=data.match(/^\{\{([\w.-]+)\}\}$/);
    return ref?get(ref[1]):data.replace(/\{\{([\w.-]+)\}\}/g,(_,key)=>String(get(key)));
  }
  const titles={
    action:'动作',operation:'操作',view:'页面',frame:'帧号',first:'起始帧',last:'结束帧',stride:'帧间隔',step:'步号',steps:'步骤',format:'格式',label:'标签',
    runType:'计算类型',project:'工程名',apply:'应用到草稿',display:'在工作台显示',mode:'模式',dir:'工作目录',directory:'目录',mpi:'MPI 进程',omp:'每进程线程数',revision:'输入版本',
    indices:'原子编号',ids:'编号',includeAtoms:'包含坐标',atoms:'原子坐标',element:'元素',axis:'旋转轴',pivot:'旋转中心',degrees:'旋转角度 / °',vector:'向量 / Å',counts:'扩胞倍数',
    fixed:'固定原子',unit:'长度单位',cell:'晶胞矢量',scaleAtoms:'同步缩放原子',periodic:'周期方向',threshold:'距离阈值 / Å',miller:'晶面指数',height:'高度 / Å',vacuum:'真空层 / Å',
    layers:'层数',seed:'随机种子',anchor:'锚点编号',count:'数量',minDistance:'最小间距 / Å',version:'模型版本',targetVersion:'目标版本',atomStyle:'原子格式',typeMap:'元素映射',
    a:'中心组',b:'邻居组',bins:'分箱数',cutoff:'截断距离 / Å',compareFrames:'对比帧数',split:'分段对比',group:'原子组',groups:'原子组列表',color:'颜色',opacity:'不透明度',
    text:'文本',path:'路径',paths:'文件路径',query:'查询',source:'来源',maximum:'取最大值',metric:'指标',metrics:'指标列表',quantity:'物理量',kind:'数据类型',method:'方法',
    dt:'时间间隔',axes:'坐标轴',plane:'平面',layer:'分层参数',options:'其他设置',overwrite:'允许覆盖',value:'值',remove:'移除',section:'区段',choices:'重复区段编号',
    engine:'运行环境',distro:'WSL 发行版',executable:'可执行文件',mpiExe:'MPI 启动器',dataDir:'数据目录',vmd:'VMD 路径',ovito:'OVITO 路径',file:'文件',shell:'终端类型',
    name:'名称',id:'标识',saveTo:'保存路径',offset:'起始偏移',limit:'返回数量',selection:'仅选中内容',lines:'行数',width:'宽度 / px',background:'背景',show:'切换到目标页面',params:'方法参数',
    theme:'主题',accent:'强调色',scene:'场景背景',finish:'面板材质',palette:'配色',cards:'指标卡片',patch:'修改项',number:'序号'
  };
  const title=key=>Object.hasOwn(titles,key)?titles[key]:key;
  const reference=s=>typeof s==='string'&&/^\{\{[\w.-]+\}\}$/.test(s);
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  function validate(rule,value,path,depth=0){
    const fail=why=>{throw Error(path+' · '+why);};
    if(depth>24)fail('参数嵌套过深');
    if(reference(value))return;
    if(rule.enum&&!rule.enum.includes(value))fail('请从列表中选择');
    if(rule.type==='string'){
      if(typeof value!=='string')fail('需要文本');
      if(value.length<rule.minLength||value.length>rule.maxLength)fail('文本长度超出范围');
      if(rule.pattern&&!new RegExp(rule.pattern).test(value))fail('格式不正确');
    }
    if(rule.type==='boolean'&&typeof value!=='boolean')fail('请选择是或否');
    if(['number','integer'].includes(rule.type)){
      if(!Number.isFinite(value))fail('需要数字');
      if(rule.type==='integer'&&!Number.isSafeInteger(value))fail('需要整数');
      if(value<rule.minimum)fail('最小值为 '+rule.minimum);
      if(value>rule.maximum)fail('最大值为 '+rule.maximum);
    }
    if(rule.type==='array'){
      if(!Array.isArray(value))fail('需要列表');
      if(value.length<rule.minItems||value.length>rule.maxItems)fail('数量范围 '+(rule.minItems||0)+' – '+(rule.maxItems||'不限'));
      if(rule.uniqueItems&&new Set(value).size!==value.length)fail('列表中存在重复项');
      value.forEach((x,i)=>validate(rule.items||{},x,path+'['+(i+1)+']',depth+1));
    }
    if(rule.type==='object'){
      if(!object(value))fail('需要一个对象');
      for(const k of rule.required||[])if(!Object.hasOwn(value,k))fail('缺少'+title(k));
      for(const [k,v] of Object.entries(value)){
        if(['__proto__','constructor','prototype'].includes(k))fail('无效字段');
        const child=Object.hasOwn(rule.properties||{},k)?rule.properties[k]:rule.additionalProperties;
        if(child===false)fail('未知字段 '+title(k));
        if(child&&typeof child==='object')validate(child,v,path+' / '+title(k),depth+1);
      }
    }
  }
  function formatField(rule,value){
    if(value===undefined)return '';
    if(rule.type==='array'&&Array.isArray(value)){
      if(['integer','number'].includes(rule.items?.type))return value.join(', ');
      if(rule.items?.type==='string')return value.join('\n');
    }
    return typeof value==='string'?value:typeof value==='object'?JSON.stringify(value,null,2):String(value);
  }
  function readField(rule,source,key){
    const raw=source.trim(),label=title(key);
    if(!raw)return undefined;
    if(reference(raw))return raw;
    let out=source;
    if(rule.type==='boolean'){
      if(raw!=='true'&&raw!=='false')throw Error(label+' · 请选择是或否');
      out=raw==='true';
    }
    if(rule.type==='number'||rule.type==='integer')out=Number(raw);
    if(rule.type==='array'||rule.type==='object'){
      if(rule.type==='array'&&!raw.startsWith('[')&&['number','integer'].includes(rule.items?.type))out=raw.split(/[\s,，]+/).map(x=>reference(x)?x:Number(x));
      else if(rule.type==='array'&&!raw.startsWith('[')&&rule.items?.type==='string')out=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
      else try{out=JSON.parse(raw);}catch{throw Error(label+' · JSON 格式不正确');}
    }
    validate(rule,out,label);return out;
  }
  function prepare(steps,catalog){
    if(!Array.isArray(steps)||!steps.length||steps.length>120)throw Error('工作流需包含 1 至 120 步。');
    const known=new Set();
    return steps.map((s,i)=>{
      if(!object(s))throw Error('第 '+(i+1)+' 步无效。');
      const id=s.id||'step'+(i+1);
      if(!/^[a-zA-Z][\w-]{0,48}$/.test(id)||known.has(id)||['constructor','prototype','variable'].includes(id))throw Error('无效或重复的步骤标识：'+id);
      const t=catalog.find(t=>t.name===s.name);
      if(!t||/^studio_(workflow|call|execute|windows)/.test(s.name))throw Error('第 '+(i+1)+' 步没有可用操作。');
      const args=s.args===undefined?{}:s.args;
      if(!object(args))throw Error('步骤参数需要是对象。');
      for(const key of t.inputSchema.required||[])if(!Object.hasOwn(args,key))throw Error('第 '+(i+1)+' 步缺少 '+title(key));
      for(const key of Object.keys(args))if(key==='workspaceId'||!Object.hasOwn(t.inputSchema.properties,key))throw Error('第 '+(i+1)+' 步参数未知：'+key);
      for(const [key,v] of Object.entries(args))validate(t.inputSchema.properties[key],v,'第 '+(i+1)+' 步 / '+title(key));
      if(s.when!==undefined&&(!object(s.when)||typeof s.when.path!=='string'||!Object.hasOwn(s.when,'equals')||!known.has(s.when.path.split('.')[0])))throw Error('第 '+(i+1)+' 步条件需要引用前面步骤的 path 和比较值 equals。');
      if(s.wait!==undefined&&typeof s.wait!=='boolean')throw Error('等待完成选项需要布尔值。');
      if(s.after!==undefined&&(!Array.isArray(s.after)||s.after.some(a=>!known.has(a))))throw Error('依赖必须位于本步骤之前。');
      if(s.values!==undefined&&(!Array.isArray(s.values)||!s.values.length||s.values.length>100))throw Error('批量变量需为 1 至 100 项。');
      known.add(id);return {...s,id,args};
    });
  }
  async function execute(steps,call,hooks={}){
    const checkpoint=hooks.checkpoint||{next:0,data:Object.create(null),states:Object.create(null)};
    if(checkpoint.retrySafe===false)throw Error('上次操作的执行状态需要核对，禁止自动重复提交。');
    const signature=JSON.stringify(steps);
    if(checkpoint.signature&&checkpoint.signature!==signature)throw Error('流程已更改，无法沿用上次进度。');
    checkpoint.signature=signature;
    const {data,states}=checkpoint;
    for(const [i,s] of steps.entries()){
      if(i<checkpoint.next)continue;
      checkpoint.retrySafe=true;
      if(hooks.cancel?.())throw Error('工作流已停止。');
      if((s.after||[]).some(id=>states[id]!=='done')||s.when&&field(data,s.when.path)!==s.when.equals){
        states[s.id]='skipped';checkpoint.next=i+1;hooks.progress?.(i,'skipped');continue;
      }
      const result=checkpoint.partial||[];
      checkpoint.partial=result;
      for(const variable of (s.values||[null]).slice(result.length)){
        while(hooks.pause?.()&&!hooks.cancel?.())await wait(150);
        if(hooks.cancel?.())throw Error('工作流已停止。');
        hooks.progress?.(i,'running',result.length);
        const args=resolve(s.args,{...data,variable});
        // An interrupted submission may already have reached the scheduler. Once
        // confirmed, a retry can only resume polling this exact batch item.
        const pending=checkpoint.pendingJob;
        if(pending&&(s.name!=='studio_launch'||pending.step!==i||pending.item!==result.length))
          throw Error('已提交作业与当前步骤不匹配。');
        checkpoint.retrySafe=s.name!=='studio_launch'&&s.name!=='studio_stop_job'&&
          (s.name==='studio_preflight'||hooks.canRetry?.(s.name)===true);
        let out=pending?.result||await call(s.name,args);
        if(s.name==='studio_launch')checkpoint.retrySafe=out?.submitted===false;
        if(s.name==='studio_launch'&&!out?.submitted||s.name==='studio_preflight'&&out?.errors?.length)throw Error(out?.errors?.join('\n')||'计算未提交。');
        if(s.name==='studio_launch'&&s.wait!==false){
          if(!out.file)throw Error('计算已提交，缺少任务记录。请在任务页核对，勿重复提交。');
          checkpoint.pendingJob={step:i,item:result.length,result:out};
          checkpoint.retrySafe=true;
          hooks.progress?.(i,'waiting',out);
          let state;
          do{
            if(hooks.cancel?.())throw Error('已停止跟踪，已提交的计算继续运行。');
            await wait(hooks.interval??2500);
            if(hooks.cancel?.())throw Error('已停止跟踪，已提交的计算继续运行。');
            const job=(await call('studio_jobs',{})).find(j=>j.file===out.file&&
              (out.jobId==null||j.remoteJobId==null||String(j.remoteJobId)===String(out.jobId)));
            if(!job)throw Error('当前运行位置找不到已提交的作业。');
            state=job.status?.state||job.status;
            if(!['pending','running','completed'].includes(state)){
              if(['failed','stopped','cancelled'].includes(state)){
                delete checkpoint.pendingJob;checkpoint.retrySafe=false;
              }
              throw Error('作业状态：'+(state||'未知'));
            }
          }while(state!=='completed');
          delete checkpoint.pendingJob;
          out={...out,state};
        }
        result.push(out);
        checkpoint.retrySafe=true;
      }
      data[s.id]=s.values?result:result[0];states[s.id]='done';
      checkpoint.next=i+1;checkpoint.partial=undefined;
      hooks.progress?.(i,'done',data[s.id]);
    }
    return data;
  }
  return {prepare,execute,resolve,title,formatField,readField,validate,workspace,transfer};
});
