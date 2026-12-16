// SPDX-License-Identifier: GPL-2.0-or-later
// Analyze the monitor's existing snapshot. No file reads, commands or view changes.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./analysis.js'));
  else root.CPDiagnostics=factory(root.TrajectoryAnalysis);
})(globalThis,trajectory=>{
  'use strict';
  const limit=75000;
  const excerpt=(s,n=250)=>String(s??'').replace(/\s+/g,' ').trim()
    .replace(/\b(?:Bearer\s+[\w.\/+=-]+|sk-[A-Za-z0-9_-]{12,})/gi,'[已隐藏]')
    .replace(/\b(api[_-]?key|token|authorization|password)\s*[:=]\s*[^\s,;]+/gi,'$1=[已隐藏]').slice(0,n);
  const leaf=s=>excerpt(String(s??'').split(/[\\/]/).pop(),110);
  const finite=n=>Number.isFinite(n)?n:null;
  const sci=n=>n.toExponential(3).replace(/\.?0+e/,'e');
  const warning=/^(?:\*+\s*)?WARN(?:ING)?\b/i;
  const failure=/\[\s*ABORT\s*\]|\b(?:MPI_ABORT|SIGSEGV|SIGFPE|SIGABRT|Segmentation fault|CP2K FAILED|out of memory|OOM-kill(?:ed|er)?)\b|^\*+\s*(?:FATAL|ERROR)\b|^(?:FATAL(?: ERROR)?|ERROR)(?:\s+in\b|\s*:|\s*$)/i;
  const cache=/\bpw_pool_types\.F(?::\d+)?\b.*?\bhit\s+max_cache\b/i;
  const scfHeader=/^Step\s+Update method\s+Time\s+Convergence/i;
  const scfEnd=/\bSCF run\s+(converged|not\s+converged|did\s+not\s+converge)\b/i;
  const useful=/^(?:MD\|\s*(?:Step number|Time |Temperature|Potential energy)|ENERGY\||\d+\s+(?:[A-Za-z\d._-]+\/)?(?:Diag\.|OT\s|DIIS|Broy\.|Pulay)|\*+\s*SCF run|SCF run|PROGRAM ENDED AT)/i;
  const clean=s=>s.replace(/^\s*(?:\[\d+\]\s*|\[\d+,\d+\]<std(?:out|err)>:\s*)?/,'').trim();
  function logRows(log){
    if(Array.isArray(log))log=log.slice(-5000).map(s=>typeof s==='string'?s:s?.text??s?.line??'').join('\n');
    const raw=String(log??'');
    return raw.slice(-limit).trimEnd().split(/\r\n?|\n/).map(clean);
  }
  // Return only relevant nearby records. Avoid sending unrelated input, filenames or the whole tail.
  function nearby(rows,i,delta){
    for(let n=1;n<=4;n++){
      const s=rows[i+n*delta];
      if(s===undefined)break;
      if(useful.test(s))return excerpt(s,125);
    }
    return '';
  }
  function detail(rows,i){
    const line=rows[i],abort=/\[\s*ABORT\s*\]/i.test(line);
    const pieces=[line];
    for(let j=i+1;j<Math.min(rows.length,i+(abort?8:4));j++){
      const next=rows[j];
      if(!next||warning.test(next)||failure.test(next)||useful.test(next))break;
      // CP2K wraps long messages between *** delimiters and prints fatal errors in a box.
      if(!abort&&!/^\*{3}\s+.+\s+\*{3}$/.test(next))break;
      if(abort&&!/^[*|]/.test(next))break;
      const extra=next.replace(/^[*| \t]+|[*| \t]+$/g,'');
      if(extra&&/[A-Za-z0-9\u4e00-\u9fff]/.test(extra))pieces.push(extra);
    }
    return excerpt(pieces.join(' '),360);
  }
  function diagnose(rows,snap){
    const warnings=new Map(),errors=new Map();
    let count=0,errorCount=0;
    for(let i=0;i<rows.length;i++){
      const s=rows[i];
      const isWarning=warning.test(s);
      if(!isWarning&&!failure.test(s))continue;
      if(isWarning)count++;else errorCount++;
      const map=isWarning?warnings:errors,message=detail(rows,i);
      const entry={message,count:(map.get(message)?.count||0)+1,lastLine:i+1,
        context:[nearby(rows,i,-1),nearby(rows,i,1)].filter(Boolean)};
      if(isWarning&&cache.test(message)){
        // src/pw/pw_pool_types.F, pw_pool_give_back_pw_* and pw_pool_give_back_cr3d
        entry.meaning='平面波工作数组缓存池已满，归还的多余数组会释放。再次分配和重复写日志可能增加开销。';
      }
      map.delete(message);map.set(message,entry);
    }
    // The stream monitor may still know the last warning after it has scrolled out of the tail.
    for(const [map,value] of [[warnings,snap.lastWarning],[errors,snap.error]]){
      if(!value)continue;
      const message=excerpt(clean(String(value)),300);
      if(message&&![...map.keys()].some(k=>k.startsWith(message)||message.startsWith(k)))
        map.set(message,{message,count:null,lastLine:null,context:[],from:'monitor'});
    }
    const recent=map=>[...map.values()].slice(-4).reverse();
    return {warnings:recent(warnings),errors:recent(errors),warningCount:count,errorCount,
      observedWarnings:finite(snap.warnings),diagnostic:excerpt(snap.diagnostic)||null};
  }
  function scfState(snap,rows){
    const iteration=finite(snap.scfIteration);
    // The chart's x axis counts all recorded iterations. Never compare different SCF cycles.
    const n=iteration>0?Math.min(8,snap.scfCycleRows??iteration):0,points=snap.series?.scf;
    const recent=n&&Array.isArray(points)?points.slice(-n).map(p=>p?.y).filter(Number.isFinite):[];
    const convergence=iteration>0?finite(snap.scfConvergence):null;
    if(convergence!==null&&recent.at(-1)!==convergence)recent.splice(0,recent.length,convergence);
    let trend=null,record=null,verdict=null;
    if(recent.length>1){
      const first=recent[0],last=recent.at(-1);
      trend=last===first?'首尾相同':last<first?'首尾下降':'首尾上升';
    }
    for(let i=rows.length-1;i>=0;i--){
      const s=rows[i];
      if(scfHeader.test(s))break;
      const end=scfEnd.exec(s);
      if(end){record=excerpt(s.slice(Math.max(0,end.index-30)),150);verdict=/^converged$/i.test(end[1]);break;}
    }
    const converged=verdict??(typeof snap.scfConverged==='boolean'?snap.scfConverged:null);
    return {iteration,convergence,converged,record,recent,trend};
  }
  function collect(snap={},logText='',source={}){
    snap=snap||{};source=source||{};
    const rows=logRows(logText||snap.log);
    const progress={};
    for(const key of ['step','completed','total','etaSeconds','secondsPerStep','timeFs','temperature','energy',
      'kineticEnergy','totalEnergy','conservedEnergy','pressure','cellVolume','energyDrift']){
      if(Number.isFinite(snap[key]))progress[key]=snap[key];
    }
    if(progress.energy!=null){progress.energyLabel=excerpt(snap.energyLabel,70);progress.energyUnit=excerpt(snap.energyUnit,24);}
    const lineCount=rows.length===1&&!rows[0]?0:rows.length;
    const state=source.disconnected?'disconnected':source.unavailable?'unavailable':source.catchingUp?'reading':snap.status||'idle';
    const scf=scfState(snap,rows);
    return {
      source:{name:leaf(source.name||source.file),project:leaf(source.project||snap.project),status:state,
        runType:excerpt(snap.runType||source.detected?.runType||source.runType,40)||null,example:!!source.example,recentOnly:!!source.recentOnly},
      scope:lineCount?'最近日志片段，共 '+lineCount+' 行。次数和行号均限该片段，每类最多列出最近 4 种。':'当前没有日志片段。',
      progress,scf,residual:{kind:excerpt(snap.residualKind,45)||null,label:excerpt(snap.residualLabel,65)||null,
        value:snap.residualKind==='scf'&&scf.iteration===null&&scf.converged===null?null:finite(snap.residual)},
      ...diagnose(rows,snap)
    };
  }
  function describeSCF(e){
    const {iteration,convergence,converged,recent,trend}=e.scf;
    const result=[];
    if(iteration>0)result.push('最近一轮 SCF 已记录到第 '+iteration+' 次迭代'+
      (convergence===null?'':'，收敛指标为 '+sci(convergence))+'。');
    if(trend)result.push('最近 '+recent.length+' 次迭代的指标'+trend+'（'+sci(recent[0])+' → '+sci(recent.at(-1))+'）。');
    if(converged!==null)result.push(converged?'日志已记录本轮 SCF 收敛。':'日志已记录本轮 SCF 未收敛。');
    else if(iteration>0)result.push('目前还没有本轮的收敛结论。');
    if(e.residual.value!==null&&(e.residual.kind!=='scf'||iteration==null))result.push((e.residual.label||'当前残差')+'为 '+sci(e.residual.value)+'。');
    return result.join('');
  }
  function quote(item){
    return '「'+item.message.replace(/^\*{2,}\s*|\s*\*{2,}$/g,'')+'」'+(item.count==null?'（监控器最近记录）':'（片段内 '+item.count+' 次）');
  }
  function answer(question,e){
    const text=String(question||'');
    const issues=/warn(?:ing)?|waring|warin|报警|警告|告警|报错|错误|异常|故障|有问题|正常吗|出错|失败|分析.*日志|诊断|要管|用管|要紧|需要管|看到了?吗|hit\s+max_cache|abort|fatal|\berror\b/i.test(text);
    const scf=/收敛|残差|\bscf\b|residual|convergence/i.test(text);
    if(!issues&&!scf)return '';
    const state=e.source.status,lines=[];
    if(state==='disconnected')lines.push('监控已断开，以下是断开前的记录。');
    if(state==='unavailable')lines.push('日志暂不可用，以下是上次读取的记录。');
    if(state==='reading')lines.push('正在读取日志，以下是已读到的部分。');
    const name=e.source.name||e.source.project||'当前输出';
    const info=describeSCF(e);
    if(issues){
      if(e.errors.length)lines.push(name+' 中有错误记录。'+e.errors.slice(0,2).map(quote).join('、')+'。');
      else if(state==='failed')lines.push('任务状态为失败，请查看进程退出信息。');
      if(e.warnings.length){
        const pool=e.warnings.find(w=>cache.test(w.message));
        const picked=pool?[pool,...e.warnings.filter(w=>w!==pool)]:e.warnings;
        lines.push(name+' 中的警告为 '+picked.slice(0,2).map(quote).join('、')+'。');
        if(pool){
          lines.push(pool.meaning||'平面波工作数组缓存池已满，CP2K 会释放多余的数组。再次分配和写日志可能增加开销。');
          if(!e.errors.length&&state!=='failed'&&e.scf.converged!==false)
            lines.push('单独这条缓存警告通常无需停算。可以观察迭代是否继续推进、每步耗时是否增加。');
          else lines.push('请单独核对错误和 SCF 收敛记录，缓存警告本身只描述数组复用情况。');
        }
      }else if(!e.errors.length&&state!=='failed'){
        lines.push(e.observedWarnings>0?'监控器累计读到 '+e.observedWarnings+' 条警告，当前片段缺少对应原文。':
          e.scope+(e.scope.startsWith('最近')?'该片段中未匹配到警告或错误。':'请打开计算的 .out 或 .log 文件，或接入后台任务。'));
      }
      if(e.diagnostic)lines.push(e.diagnostic);
    }
    if(info)lines.push(info);
    else if(scf)lines.push('当前记录缺少 SCF 迭代和残差数据。请打开包含 SCF 迭代表的计算输出。');
    return lines.join('\n\n');
  }
  // Fixed keys keep arbitrary tables, file metadata and raw samples out of the agent payload.
  const metrics={
    distance:['原子间距','Å',/原子间距|距离|间距|distance/i],
    energy:['势能','Ha',/(?<!总|守恒|SCF )能量|势能|\benergy\b/i],temperature:['温度','K',/温度|\btemperature\b/i],
    kineticEnergy:['动能','Ha',/动能/],totalEnergy:['动能与势能之和','Ha',/总能量|机械能/],
    conservedEnergy:['守恒量','Ha',/守恒量|守恒能量/],energyDrift:['每原子能量漂移','K',/能量漂移/],
    pressure:['压力','bar',/压力/],cellVolume:['晶胞体积','Å³',/晶胞体积/],timeFs:['模拟时间','fs',/模拟时间/],
    scfEnergy:['SCF 迭代能量','Ha',/SCF\s*(?:迭代)?能量/i],scfDelta:['SCF 能量变化','Ha',/SCF\s*(?:迭代)?能量变化/i],
    scfSeconds:['SCF 迭代用时','s',/SCF\s*(?:迭代)?用时/i],
    secondsPerStep:['单步耗时','s',/单步|每步|步耗时|用时|耗时|step time/i],
    scf:['SCF 收敛指标','',/\bscf\b|收敛指标/i],
    residual:['残差','',/残差|residual/i]
  };
  function summarize(points){
    let count=0,mean=0,m2=0,min=Infinity,max=-Infinity,first,last;
    for(const point of points){
      const y=point?.y;
      if(!Number.isFinite(y))continue;
      if(!count)first=y;
      count++;last=y;min=Math.min(y,min);max=Math.max(y,max);
      const diff=y-mean;
      mean+=diff/count;m2+=diff*(y-mean);
    }
    return count?{count,first,last,min,max,mean,stdDev:Math.sqrt(Math.max(0,m2/count)),delta:last-first}:null;
  }
  // A requested window can exceed the 12-value context excerpt. Retain only a
  // local reference for that turn and never serialize the underlying points.
  const localSeries=new WeakMap();
  function statistics(snap={}){
    const curves={};
    const cycleRows=snap.scfIteration>0?snap.scfCycleRows??snap.scfIteration:0;
    for(const [key,[label,unit]] of Object.entries(metrics)){
      let points=snap.series?.[key];
      if(!Array.isArray(points)||!points.length)continue;
      const scf=key.startsWith('scf')||key==='residual'&&snap.residualKind==='scf';
      if(scf){
        if(!cycleRows)continue;
        points=points.slice(-cycleRows).filter(p=>p.cycle==null||snap.scfCycle==null||p.cycle===snap.scfCycle);
      }
      const all=summarize(points);
      if(!all)continue;
      const name=key==='distance'?snap.distanceLabel:key==='energy'?snap.energyLabel:key==='residual'?snap.residualLabel:null;
      const units=key==='distance'?snap.distanceUnit:key==='energy'?snap.energyUnit:null;
      curves[key]={name:excerpt(name||label,64),unit:excerpt(units||unit,24),all,
        recent:summarize(points.slice(-12)),...(scf?{scope:'当前 SCF 循环'}:{})};
      localSeries.set(curves[key],points);
    }
    const scfCycle=curves.scf?{iteration:snap.scfIteration,rows:curves.scf.all.count,
      first:curves.scf.all.first,last:curves.scf.all.last}:null;
    return {scope:'all 统计当前曲线已载入的有效点，recent 统计末尾 12 个记录中的有效点。标准差为总体标准差。SCF 只统计最近一轮。',curves,scfCycle};
  }
  function selectionGeometry(scene,selection){
    const atoms=selection?.atoms;
    if(!scene||!trajectory||![2,3].includes(atoms?.length))return null;
    const coords=atoms.flatMap(a=>[a.x,a.y,a.z]);
    if(!coords.every(Number.isFinite)||scene.estimated&&scene.wrap)return null;
    const periodic=scene.estimated?'':scene.periodic||'';
    try{
      const geo=trajectory.geometry(scene.vectors,periodic);
      const labels=atoms.map(a=>a.symbol+a.index);
      const a=geo.delta(coords,0,1),ab=Math.hypot(...a);
      const result={labels,periodic:geo.dim?periodic:'NONE',distanceABAngstrom:ab};
      if(atoms.length===3){
        const c=geo.delta(coords,2,1),bc=Math.hypot(...c);
        const cosine=a.reduce((sum,v,i)=>sum+v*c[i],0)/(ab*bc);
        result.distanceBCAngstrom=bc;
        result.angleABCDegrees=ab*bc?Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI:null;
      }
      return result;
    }catch(e){return {notice:excerpt(e.message)};}
  }
  const showNumber=n=>String(Number(n.toPrecision(8)));
  function describeGeometry(s){
    if(!s)return '当前没有载入结构。';
    const g=s.selectionGeometry;
    if(g?.notice)return g.notice;
    if(!g)return '选中两个原子可以测距，按顺序选中三个原子可以测量以第二个原子为顶点的夹角。';
    const [a,b,c]=g.labels;
    const parts=[a+'–'+b+' 距离为 '+showNumber(g.distanceABAngstrom)+' Å'];
    if(c){
      parts.push(b+'–'+c+' 距离为 '+showNumber(g.distanceBCAngstrom)+' Å');
      parts.push(a+'–'+b+'–'+c+' 夹角'+(g.angleABCDegrees==null?'因距离为零而未定义':'为 '+showNumber(g.angleABCDegrees)+'°'));
    }
    const method=g.periodic==='NONE'?'按当前帧的直线距离计算。':'沿 '+g.periodic+' 方向使用最小镜像。';
    return (s.frame?'第 '+s.frame+' 帧，':'')+parts.join('，')+'。'+method;
  }
  function describeMetric(key,ctx,text){
    const curve=ctx.analysis?.curves?.[key],p=ctx.diagnostics.progress;
    if(!curve){
      if(!Number.isFinite(p[key]))return '';
      const [name,unit]=metrics[key];
      return name+'最新值为 '+showNumber(p[key])+(unit?' '+unit:'')+'。';
    }
    const {name,unit,all,recent}=curve;
    const suffix=unit?' '+unit:'';
    const requested=text.match(/(?:最近|末尾|最后|近)\s*(\d+)\s*(?:个|步|帧|点|次)?/);
    let part=all;
    if(requested&&+requested[1]>0){
      const n=+requested[1],tail=ctx.curves?.[key]?.tail;
      if(n<all.count&&localSeries.has(curve))part=summarize(localSeries.get(curve).slice(-n))||all;
      else if(n<all.count&&Array.isArray(tail)&&tail.length>=n)part=summarize(tail.slice(-n).map(pair=>({y:pair[1]})))||all;
      else if(n===12&&recent)part=recent;
    }else if(/近期|最近|近来|最新|刚才/.test(text)&&recent)part=recent;
    const scope=part.count===all.count?'已载入':'最近';
    let line=(curve.scope?'本轮 ':'')+name+'最新值为 '+showNumber(all.last)+suffix+'。';
    if(part.count>1){
      line+=scope+' '+part.count+' 点，均值 '+showNumber(part.mean)+suffix+'，范围 '+showNumber(part.min)+' 至 '+showNumber(part.max)+suffix+
        '，首尾变化 '+(part.delta>0?'+':'')+showNumber(part.delta)+suffix+'。';
      if(/标准差|波动|稳定/.test(text))line+='总体标准差 '+showNumber(part.stdDev)+suffix+'。';
    }
    return line;
  }
  function analysis(text,ctx){
    const e=ctx?.diagnostics;
    if(!e)return '';
    const s=ctx.structure,p=e.progress;
    if(/距离|间距|键长|夹角|键角|测距|distance|angle/i.test(text)&&
       /选中|已选|这[两三23]|selected/i.test(text)&&!/变化|分布|随帧|随时间|rdf/i.test(text))return describeGeometry(s);
    // Keep focused warnings and convergence questions with the log-based explanation.
    if(/警告|告警|报错|错误|warning|warin|abort|fatal|hit\s+max_cache/i.test(text))return '';
    if(/温度|temperature/i.test(text)&&p.temperature==null&&!ctx.analysis?.curves?.temperature&&/为(什么|啥)|怎么|显示|没有|没出|不出|多少|几度/.test(text)){
      if(['ENERGY','ENERGY_FORCE'].includes(e.source.runType))
        return '当前是 '+e.source.runType+' 单点计算，原子位置固定，没有逐步离子温度。SCF 迭代次数反映电子结构求解进度。'+
          (s?.frames&&/帧|结构|轨迹/.test(text)?'已载入 '+s.frames+' 帧结构，共 '+s.atoms+' 个原子。':'');
      if(e.source.example&&e.source.runType==='REFTRAJ')return '当前示例是参考构型序列，只提供原子坐标和从坐标测得的距离。';
      if(e.source.runType==='MD')return '当前 MD 输出还没有离子温度记录。温度来自 MD| Temperature [K] 或配套 .ener 文件的 Temp[K] 列。';
    }
    const numeric=/分析|统计|平均|均值|变化|波动|稳定|范围|趋势|标准差|最[大低小高]|近期|最近|曲线|多少|怎么样|什么情况|trend|mean|average|stats/i.test(text);
    const keys=Object.keys(metrics).filter(k=>metrics[k][2].test(text));
    const drop=k=>{if(keys.includes(k))keys.splice(keys.indexOf(k),1);};
    if(keys.includes('scf'))drop('residual');
    if(keys.includes('scfDelta'))drop('scfEnergy');
    if(keys.includes('scfSeconds'))drop('secondsPerStep');
    if(keys.some(k=>['scfDelta','scfEnergy','scfSeconds'].includes(k)))drop('scf');
    if(keys.some(k=>['energyDrift','scfEnergy','scfDelta'].includes(k)))drop('energy');
    if(keys.includes('totalEnergy')&&e.source.runType!=='MD'&&ctx.analysis?.curves?.energy&&!ctx.analysis.curves.totalEnergy){
      drop('totalEnergy');keys.push('energy');
    }
    if(numeric&&keys.length){
      const body=keys.map(k=>describeMetric(k,ctx,text)||metrics[k][0]+'当前没有可用的数据。');
      if(keys.some(k=>['scf','residual'].includes(k))){
        const scf=describeSCF(e);
        if(scf)body.push(scf);
      }
      return body.join('\n\n');
    }
    if(!/(?:分析|总结|评估|诊断|看一下|看看|汇总|检查|解读).{0,15}(?:计算|运行|任务|模拟|结果|算例|轨迹|工作台|情况|数据)|(?:计算|运行|模拟|任务|轨迹).{0,8}(?:怎么样|如何了|情况|分析|进展|正常吗|有问题吗)|^(?:帮我|请)?(?:分析|总结|诊断)(?:一下|下)?[。！!?？]*$|analy[sz]e (?:this|my|the) (?:run|calculation|simulation)/i.test(text))return '';
    const lines=[],header=[];
    if(e.source.example||s?.origin==='内置示例')header.push('内置示例');
    if(e.source.name)header.push(e.source.name);
    if(e.source.runType)header.push(e.source.runType);
    const status={loaded:'已载入',running:'运行中',completed:'已完成',failed:'失败',stopped:'已停止',reading:'正在读取',unavailable:'日志暂不可用',disconnected:'监控已断开'}[e.source.status];
    if(status)header.push(status);
    if(p.step!=null)header.push('第 '+p.step+' 步'+(p.total!=null&&p.completed!=null?'，本段 '+p.completed+' / '+p.total:''));
    if(p.etaSeconds>0&&e.source.status==='running')header.push('预计剩余 '+Math.round(p.etaSeconds)+' 秒');
    if(header.length)lines.push(header.join(' · ')+'。');
    if(s){
      const elements=Object.entries(s.elements||{}).map(([k,n])=>k+' '+n).join('、');
      lines.push(s.origin+'共 '+s.frames+' 帧，当前第 '+s.frame+' 帧，共 '+s.atoms+' 个原子'+(elements?'（'+elements+'）':'')+'。'+
        (s.frames===1&&/^(ENERGY|ENERGY_FORCE)$/.test(e.source.runType)?'这是固定结构的单点计算。':''));
      if(s.selectionGeometry)lines.push(describeGeometry(s));
    }else if(/轨迹|结构/.test(text))lines.push('当前还没有载入结构或轨迹。');
    if(e.warnings.length||e.errors.length||e.source.status==='failed'||e.diagnostic)lines.push(answer('诊断日志',e));
    else if(describeSCF(e))lines.push(describeSCF(e));
    for(const key of ['energy','temperature','secondsPerStep','distance']){
      const row=describeMetric(key,ctx,text);
      if(row)lines.push(row);
    }
    return lines.filter(Boolean).join('\n\n')||'还没有载入可分析的记录。输入 @检测 可查找本机正在运行的计算。';
  }
  return {collect,answer,statistics,selectionGeometry,analysis};
});
