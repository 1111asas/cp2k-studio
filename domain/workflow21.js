'use strict';
((root,factory)=>{
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CPWorkflow=api;
})(globalThis,()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  // Runtime identity protects queued operations. Durable project/location keys live in StudioTasks.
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
    from:'上游步骤',action:'动作',operation:'操作',view:'页面',frame:'帧号',first:'起始帧',last:'结束帧',stride:'帧间隔',step:'步号',steps:'步骤',format:'格式',label:'标签',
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
  const localSteps=[
    {name:'studio_converged_structure',description:'核对上游几何优化的收敛与最后一步，保留原输入的 KIND 和约束。',inputSchema:{properties:{runType:{type:'string',enum:['ENERGY','ENERGY_FORCE','MD','GEO_OPT']},from:{type:'string'}},required:['runType']}},
    {name:'studio_collect_results',description:'按真实作业汇总能量、收敛、用时及输入来源。',inputSchema:{properties:{},required:[]}}
  ];
  function prepare(steps,catalog){
    if(!Array.isArray(steps)||!steps.length||steps.length>120)throw Error('工作流需包含 1 至 120 步。');
    const known=new Set();
    return steps.map((s,i)=>{
      if(!object(s))throw Error('第 '+(i+1)+' 步无效。');
      const id=s.id||'step'+(i+1);
      if(!/^[a-zA-Z][\w-]{0,48}$/.test(id)||known.has(id)||['constructor','prototype','variable'].includes(id))throw Error('无效或重复的步骤标识：'+id);
      const t=catalog.find(t=>t.name===s.name)||localSteps.find(t=>t.name===s.name);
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
      if(s.name==='studio_launch'&&s.values?.length>1&&s.wait===false)throw Error('批量任务需等待完成，才能执行并发上限。');
      if(s.name==='studio_launch'&&s.values?.length>1&&args.dir&&!args.dir.includes('{{variable'))throw Error('批量计算请留空目录或在目录中引用批量变量。');
      if(s.name==='studio_launch'&&s.values?.length>1&&args.requestId)throw Error('工作流会为每个算例独立分配请求号。');
      if(s.name==='studio_converged_structure'&&args.from&&!known.has(args.from))throw Error('请指定上游计算步骤标识。');
      known.add(id);return {...s,id,args};
    });
  }
  function sameJob(expected,job){
    if(!job?.file||job.file!==expected.file)return false;
    const same=(left,right)=>left==null||right!=null&&String(left)===String(right);
    // A missing known identifier is a failed match, even for an identical path.
    return same(expected.jobId??expected.remoteJobId,job.remoteJobId??job.jobId)&&
      same(expected.remoteId,job.remoteId)&&same(expected.remoteDir,job.remoteDir)&&
      same(expected.remoteHostKey,job.remoteHostKey)&&same(expected.remotePath,job.remotePath)&&
      same(expected.localDir,job.dir)&&same(expected.date,job.date)&&
      same(expected.pid,job.pid??job.status?.pid)&&same(expected.started,job.started??job.status?.started)&&
      same(expected.requestId,job.requestId);
  }
  function limits(steps,opts={}){
    const concurrency=opts.concurrency??1,cores=opts.maxCores??Number.MAX_SAFE_INTEGER;
    if(!Number.isSafeInteger(concurrency)||concurrency<1||concurrency>16||!Number.isSafeInteger(cores)||cores<1)throw Error('并发须为 1 至 16，核心上限须为正整数。');
    let jobs=0,peak=0;
    for(const step of steps.filter(s=>s.name==='studio_launch')){
      const list=step.values||[null];jobs+=list.length;
      const counts=list.map(variable=>{
        const n=k=>{const raw=step.args?.[k]??opts[k]??1;return typeof raw==='string'?resolve(raw,{variable}):raw;};
        const mpi=n('mpi'),omp=n('omp');
        if(![mpi,omp].every(v=>Number.isSafeInteger(v)&&v>0))throw Error('请为计算设置有效的 MPI 和 OMP 数量。');
        return mpi*omp;
      });
      if(Math.max(...counts)>cores)throw Error('单项 MPI × OMP 超过核心上限。');
      peak=Math.max(peak,Math.min(cores,counts.sort((a,b)=>b-a).slice(0,concurrency).reduce((a,b)=>a+b,0)));
    }
    return {jobs,concurrency,maxCores:cores,peak};
  }
  function safeLabel(v){
    if(v==null)return '';
    if(typeof v!=='object')return String(v).slice(0,100);
    return String(v.name||v.label||Object.entries(v).filter(([k,t])=>k!=='text'&&typeof t!=='object').slice(0,6).map(([k,t])=>k+'='+String(t).slice(0,40)).join(', ')).slice(0,100);
  }
  function compare(results,reference={}){
    const valid=r=>r.state==='completed'&&r.scfConverged!==false&&
      (!['GEO_OPT','CELL_OPT'].includes(r.runType)||r.geometryStatus==='converged')&&Number.isFinite(r.energy);
    const accepted=results.filter(valid),base=accepted[0];
    const equal=!!base?.comparisonKey&&accepted.every(r=>r.comparisonKey===base.comparisonKey);
    // A reference is specified per row in Hartree; units is the stoichiometric divisor.
    const calibrated=accepted.length>0&&accepted.every(r=>{
      const x=reference?.[r.id];return Number.isFinite(x?.energyHa)&&Number.isFinite(x?.units)&&x.units>0;
    });
    const energy=r=>calibrated?(r.energy-reference[r.id].energyHa)/reference[r.id].units:r.energy;
    const minimum=(equal||calibrated)?Math.min(...accepted.map(energy)):null;
    return results.map(r=>({...r,deltaEV:minimum!=null&&valid(r)?(energy(r)-minimum)*27.211386245988:null,
      comparison:!valid(r)?'未纳入':calibrated?'指定参考态':equal?'同组成与计算设置':'待指定参考态'}));
  }
  function revise(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    return text.length+'-'+(h>>>0).toString(16);
  }
  function coordinates(text){
    const lines=text.split(/\r?\n/),entries=[],elements={},settings=[],counts=new Map();
    let block='',kind='',blocks=0;
    for(const [i,raw] of lines.entries()){
      const line=raw.replace(/[!#].*/,'').trim();
      if(!line)continue;
      const section=/^&(\w+)\s*(.*)$/i.exec(line);
      if(section){
        block=section[1].toUpperCase();
        if(block==='COORD')blocks++;
        if(block==='KIND')kind=section[2].trim().toUpperCase();
      }
      if(block==='KIND'&&/^ELEMENT\s+/i.test(line))elements[kind]=line.split(/\s+/)[1].toUpperCase();
      if(block==='COORD'&&!section){
        if(/^UNIT\s+(?:ANGSTROM|ANGSTROEM|ANG|A)$/i.test(line)||/^SCALED\s+(?:F|\.FALSE\.|FALSE|OFF)$/i.test(line))continue;
        const [label,...xyz]=line.split(/\s+/);
        if(xyz.length!==3||!xyz.every(t=>Number.isFinite(Number(t.replace(/[dD]/,'e')))))return null;
        entries.push({i,label,xyz:xyz.map(t=>Number(t.replace(/[dD]/,'e')))});
        counts.set(label,(counts.get(label)||0)+1);
      }else if(!/^(?:PROJECT(?:_NAME)?|PRINT_LEVEL)\s/i.test(line))settings.push(line.replace(/\s+/g,' '));
    }
    if(blocks!==1||!entries.length||/^\s*(?:@|&EXT_RESTART\b|COORD_FILE_NAME\b|&CENTER_COORDINATES\b)/im.test(text))return null;
    return {lines,entries,elements,key:revise(JSON.stringify([settings,[...counts].sort()]))};
  }
  function finalInput(text,update,report){
    if(report?.status!=='completed'||report.geometryStatus!=='converged'||report.scfConverged===false)throw Error('上游几何优化尚未确认收敛。');
    if(report.runType==='CELL_OPT')throw Error('变胞优化需先匹配最终晶胞，请从检查点建立后续输入。');
    const frame=String(update?.text||'').trimEnd().split(/\r?\n/);
    const step=update?.steps?.at(-1)??Number(/\bi\s*=\s*(\d+)/i.exec(frame[1]||'')?.[1]);
    if(!Number.isSafeInteger(step)||step!==report.step)throw Error('最终构型与优化步号未匹配，请等待轨迹同步。');
    const model=coordinates(text);
    if(!model||+frame[0]!==model.entries.length||frame.length!==2+model.entries.length)
      throw Error('原子数量或坐标格式不匹配。请检查原始输入和末帧。');
    const {lines,entries,elements}=model;
    for(const [j,{i,label}] of entries.entries()){
      const [tag,...xyz]=frame[j+2].trim().split(/\s+/),name=label.toUpperCase(),symbol=elements[name]||name;
      if(![name,symbol].includes(tag.toUpperCase())||xyz.length<3||xyz.slice(0,3).some(x=>!Number.isFinite(+x)))throw Error('末帧第 '+(j+1)+' 个原子的元素或坐标不匹配。');
      lines[i]=(lines[i].match(/^\s*/)?.[0]||'')+label+' '+xyz.slice(0,3).join(' ');
    }
    return lines.join('\n');
  }
  function pending(cp){
    const batch=cp.batch;
    if(!batch)return;
    const item=batch.items.findIndex(v=>v&&['sending','waiting','reading'].includes(v.state));
    cp.pendingJob=item<0?undefined:{step:batch.step,item,result:batch.items[item].result,requestId:batch.items[item].requestId};
    cp.retrySafe=!batch.items.some(x=>x?.state==='sending');
  }
  async function launches(s,i,cp,call,hooks){
    const values=s.values||[null],opts=hooks.limits||{},concurrency=opts.concurrency||1;
    const batch=cp.batch??={step:i,items:[]};
    if(batch.step!==i)throw Error('待跟踪的作业与流程步骤不匹配。');
    const save=async()=>{pending(cp);await hooks.save?.();};
    const jobs=batch.items,abort=()=>{if(hooks.cancel?.())throw Error('已停止跟踪，已提交的计算继续运行。');};
    const notify=(state,item)=>hooks.progress?.(i,state,{item:item+1,total:values.length,file:jobs[item]?.result?.file,jobId:jobs[item]?.result?.jobId});
    const directions=new Set();
    const prepared=values.map((variable,index)=>{
      const args=resolve(s.args,{...cp.data,variable});
      if(args.dir){
        const k=args.dir.replace(/[\\/]+$/,'');
        if(directions.has(k))throw Error('批量变量生成了重复目录。');
        directions.add(k);
      }
      const cores=(args.mpi||opts.mpi||1)*(args.omp||opts.omp||1);
      if(!Number.isSafeInteger(cores)||cores<1||cores>(opts.maxCores??Infinity))throw Error('单项资源超出核心上限。');
      return {args,index,cores};
    });
    while(true){
      abort();
      while(hooks.pause?.()){abort();await wait(150);}
      let active=jobs.filter(x=>x?.state==='waiting');
      for(const {args,index:j,cores} of prepared){
        if(jobs[j]&&!['queued','rejected'].includes(jobs[j].state))continue;
        if(active.length>=concurrency||active.reduce((n,x)=>n+x.cores,cores)>(opts.maxCores??Infinity))break;
        abort();if(hooks.pause?.())break;
        const task=jobs[j]={state:'sending',requestId:crypto.randomUUID(),cores,startedAt:Date.now(),label:safeLabel(values[j]),
          attempt:(jobs[j]?.attempt||0)+1,previous:jobs[j]?.previous};
        notify('running',j);
        await save(); // Write-ahead intent, including the item number, before the scheduler can be called.
        abort();
        let out;
        try{out=await call('studio_launch',args,{requestId:task.requestId,background:!!s.values||!!s.background,item:j,step:i,variable:values[j]});}
        catch(e){
          if(/用户取消了本次操作|权限已收回|当前权限为仅查看/.test(e.message)){task.state='rejected';await save();}
          throw e;
        }
        if(out?.submitted===false){
          task.state='rejected';task.error=out.errors?.join('\n')||'计算未提交。';await save();throw Error(task.error);
        }
        if(!out?.submitted||!out.file)throw Error('提交回执待核实，请检查原任务，禁止自动重复提交。');
        task.result={...out,attempt:task.attempt,previous:task.previous};task.state=s.wait===false?'submitted':'waiting';
        if(task.state==='waiting')active.push(task);
        notify('waiting',j);await save();
      }
      if(active.length){
        await wait(hooks.interval??2500);abort();
        const history=await call('studio_jobs',{});
        for(const task of active){
          const matches=history.filter(j=>sameJob(task.result,j));
          if(matches.length!==1)throw Error('当前计算位置找不到身份一致的已提交作业，请核对原任务。');
          const job=matches[0],state=job.status?.state||job.status;
          if(['pending','running'].includes(state))continue;
          if(!['completed','failed','stopped','cancelled'].includes(state))throw Error('作业状态待核实 · '+(state||'未知'));
          task.state=state==='completed'?'reading':'failed';
          task.result={...task.result,state,finishedAt:Date.now(),exitCode:job.status?.code};
          if(task.state==='failed')task.error=state;
          await save();
        }
      }
      for(const [j,task] of jobs.entries()){
        if(task?.state!=='reading')continue;
        abort();
        const metrics=await hooks.metrics?.(task.result,{step:i,item:j});
        const result={...task.result,...metrics};
        task.result=result;task.state='done';notify('running',j);await save();
      }
      if(values.every((v,j)=>['done','failed','submitted'].includes(jobs[j]?.state)))break;
    }
    if(jobs.some(x=>x.state==='failed'))throw Error('作业状态 · '+jobs.filter(x=>x.state==='failed').map(x=>x.error).join(', ')+'。可单独重试失败项。');
    const results=jobs.map(x=>x.result);
    delete cp.pendingJob;delete cp.batch;
    return s.values?results:results[0];
  }
  async function execute(steps,call,hooks={}){
    const cp=hooks.checkpoint||{next:0,data:Object.create(null),states:Object.create(null)};
    if(cp.retrySafe===false)throw Error('上次操作的执行状态需要核对，禁止自动重复提交。');
    const signature=revise(JSON.stringify(steps));
    if(cp.signature&&cp.signature!==signature)throw Error('流程已更改，无法沿用上次进度。');
    cp.signature=signature;
    const {data,states}=cp;
    for(const [i,s] of steps.entries()){
      if(i<cp.next)continue;
      if(hooks.cancel?.())throw Error('工作流已停止。');
      if((s.after||[]).some(id=>states[id]!=='done')||s.when&&field(data,s.when.path)!==s.when.equals){
        states[s.id]='skipped';cp.next=i+1;hooks.progress?.(i,'skipped');await hooks.save?.();continue;
      }
      if(s.name==='studio_launch'){
        data[s.id]=await launches(s,i,cp,call,hooks);
        cp.artifact=Array.isArray(data[s.id])?null:data[s.id];
        cp.multiple=Array.isArray(data[s.id]);
      }else{
        const result=cp.partial||[];
        cp.partial=result;
        for(const variable of (s.values||[null]).slice(result.length)){
          while(hooks.pause?.()&&!hooks.cancel?.())await wait(150);
          if(hooks.cancel?.())throw Error('工作流已停止。');
          const args=resolve(s.args,{...data,variable});
          cp.retrySafe=s.name!=='studio_stop_job'&&(s.name==='studio_preflight'||hooks.canRetry?.(s.name)===true);
          hooks.progress?.(i,'running',result.length);
          if(!cp.retrySafe)await hooks.save?.();
          const out=await call(s.name,args,{artifact:cp.artifact,multiple:cp.multiple,variable,item:result.length,step:i});
          if(s.name==='studio_preflight'&&out?.errors?.length)throw Error(out.errors.join('\n'));
          result.push(out);cp.retrySafe=true;await hooks.save?.();
        }
        data[s.id]=s.values?result:result[0];delete cp.partial;
      }
      states[s.id]='done';cp.next=i+1;
      hooks.progress?.(i,'done',data[s.id]);await hooks.save?.();
    }
    return data;
  }
  return {prepare,execute,resolve,title,formatField,readField,validate,workspace,transfer,revise,limits,localSteps,
    sameJob,pending,compare,coordinates,finalInput};
});
