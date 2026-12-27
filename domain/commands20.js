'use strict';
// One grammar for the composer, the desktop bridge and external MCP. Selectors
// stay symbolic until the workspace resolves them against the active document.
(function(root){
  const modes={平面RDF:'planar',平面径向分布:'planar',键长分布:'bondLength',键角分布:'bondAngle',扩散:'diffusion',扩散系数:'diffusion',密度:'density',密度剖面:'density',氢键:'hbond',二维联合分布:'joint',分子数:'molecules',均方位移:'msd',MSD:'msd',RMSD:'rmsd',RMSF:'rmsf',VACF:'vacf',VDOS:'vdos'};
  const panels={概览指标:'overviewCards',时间轴:'timeline',轨迹导出:'movie',诊断:'diagnostics',异常诊断:'diagnostics',原子分组:'groups',科研绘图:'graphs',比较:'compare',对比:'compare',渲染:'render',布局:'layout',帧间曲线卡:'cards',显示帧间曲线卡:'showCards',隐藏帧间曲线卡:'hideCards',历史轨迹:'trails',关闭历史轨迹:'clearTrails',最高温度:'hottest',最低温度:'coldest',论文图:'paper',可用参数:'available',可用分组:'availableGroups',可用指标:'availableMetrics'};
  const examples=[
    ['可用参数','查看当前工程的分组、曲线和帧数'],
    ['RDF对比','首尾两段 · 省略帧数时平分轨迹','中心组 邻居组 [帧数]'],
    ['最高','定位到指标最大值','指标'],['最低','定位到指标最小值','指标'],
    ['突出','淡化分组以外的原子','组名 …'],['淡化','调低分组不透明度','组名 [不透明度]'],['样式','设置组颜色与不透明度','组名 颜色 百分比'],
    ['建组','按编号或当前选择建组','组名 编号或已选'],['选组','选择元素或原子组','组名'],
    ['绘图','叠加当前数据中的曲线','指标 …'],['论文图','预览当前结构 · 可选背景和宽度'],
    ['MD步','按核步定位','步号'],['区间','设置播放区间','起始帧 结束帧'],['配色','切换配色','预设名'],['最近距离','定位最近原子对','中心组 邻居组'],
    ...Object.keys(panels).filter(k=>!['最高温度','最低温度','可用参数','论文图','对比','异常诊断'].includes(k)).map(k=>[k,'工作台 · '+k]),...Object.keys(modes).map(k=>[k,'轨迹分析 · '+k])];
  Object.assign(panels,{玻璃卡:'cards',显示玻璃卡:'showCards',隐藏玻璃卡:'hideCards'});
  const colors={灰:'#959ba3',红:'#e85a54',绿:'#63ba85',蓝:'#5a9ee8',橙:'#f2af58',紫:'#aa80dd',黄:'#ebcc54',白:'#ffffff',黑:'#111111',青:'#57cec5',粉:'#ed93ad'};
  const names=String.raw`[\p{L}\p{N}_+.:·−-]{1,36}?`;
  const compare=new RegExp('^(?:请)?(?:帮我)?(?:画|绘制|对比)(?:出)?(?:最后|末)(\\d+)帧(?:的)?('+names+')(?:和|与|、)('+names+')(?:的)?(?:RDF|径向分布函数),?(?:和|与|跟)前(\\d+)帧(?:进行)?(?:对比|比较)$','iu');
  const int=n=>/^\d{1,9}$/.test(n)&&Number(n)>0;
  const positive=n=>/^(?:\d{1,7}(?:\.\d{1,9})?|\.\d{1,9})$/.test(n)&&Number(n)>0;
  const atomName=new RegExp('^'+names+'$','u');
  const quoteName=s=>atomName.test(s)?s:'"'+s.replace(/["\\]/g,'\\$&')+'"';
  function tokens(s){
    const out=[],part=/"((?:\\["\\]|[^"\\])*)"|([^\s"]+)/gy;
    let i=0;
    while(i<s.length){
      part.lastIndex=i;
      const match=part.exec(s);
      if(!match)return [];
      out.push(match[2]??match[1].replace(/\\(["\\])/g,'$1'));
      i=part.lastIndex;
      if(i<s.length&&!/\s/.test(s[i]))return [];
      while(i<s.length&&/\s/.test(s[i]))i++;
    }
    return out;
  }
  const validName=t=>!!t&&t===t.trim()&&t.length<=48&&!/[@?？!！;\r\n]/.test(t);
  const groupName=t=>validName(t)&&!/[=,]/.test(t);
  function parseRadial(cmd,args){
    const [a,b,...tail]=args;
    if(!groupName(a)||!groupName(b))return;
    if(cmd==='最近距离')return tail.length?undefined:{op:'closest',a,b};
    const out={op:'run',mode:cmd.startsWith('平面')?'planar':'rdf',a,b};
    if(int(tail[0]))out.compareFrames=+tail.shift();
    else if(cmd.includes('对比'))out.split=true;
    const opts={分箱:'bins',箱数:'bins',bins:'bins',截断:'cutoff',半径:'cutoff',cutoff:'cutoff',配位半径:'coordRadius',配位:'coordRadius',coord:'coordRadius',间隔:'stride',stride:'stride'};
    for(const part of tail){
      const range=/^(?:帧|范围|frames)=(\d+)(?:-|:)(\d+)$/.exec(part);
      if(range&&int(range[1])&&int(range[2])&&+range[1]<=+range[2]&&!out.first){
        out.first=+range[1];out.last=+range[2];continue;
      }
      const option=/^([^=]+)=([^=]+)$/.exec(part);
      if(!option||!Object.hasOwn(opts,option[1]))return;
      const key=opts[option[1]],n=option[2];
      if(Object.hasOwn(out,key)||(['bins','stride'].includes(key)?!int(n):!positive(n)))return;
      if(key==='bins'&&(+n<2||+n>2000))return;
      out[key]=+n;
    }
    return out;
  }
  function styleParts(parts,dim=false){
    const style={};
    for(const part of parts){
      const name=part.replace(/色$/,'');
      if(Object.hasOwn(colors,name)||/^#[a-f0-9]{6}$/i.test(part)){
        if(style.color!==undefined)return;
        style.color=colors[name]||part.toLowerCase();continue;
      }
      if(style.opacity!==undefined)return;
      const pct=/^(?:(不透明度|透明度)=?)?(\d{1,3}(?:\.\d{1,3})?)%$/.exec(part);
      if(pct&&+pct[2]<=100)style.opacity=(pct[1]==='透明度'?100-pct[2]:+pct[2])/100;
      else if(part==='半透明')style.opacity=.28;
      else if(part==='不透明')style.opacity=1;
      else if(part==='默认色')style.color=null;
      else return;
    }
    if(dim){style.opacity??=.28;if(style.color===undefined)style.color=colors.灰;}
    if(Object.keys(style).length)return style;
  }
  function parse(text){
    if(typeof text!=='string'||text.length>4096||/[\r\n\u2028\u2029]/.test(text)||!/^[@＠]/.test(text.trim()))return;
    const line=text.normalize('NFKC').trim().slice(1).trim().replace(/[。.]$/,'').trim().replace(/[“”]/g,'"');
    if(!line||line.includes('@')||/[?？!！]|(?:是什么|什么意思|怎么用|怎么做|干什么|怎么回事|为什么|行吗|好吗|可以吗|合适吗|是否合适)$/.test(line))return;
    if(Object.hasOwn(panels,line))return {op:panels[line]};
    if(Object.hasOwn(modes,line.toUpperCase()))return {op:'analysis',mode:modes[line.toUpperCase()]};
    const s=line.replace(/[ \t]/g,'');
    let m=compare.exec(s);
    if(m&&int(m[1])&&+m[1]===+m[4])return {op:'run',mode:'rdf',a:m[2],b:m[3],compareFrames:+m[1]};
    const [cmd,...args]=tokens(line);
    if(!cmd)return;
    if(/^(?:RDF对比|对比RDF|RDF|平面RDF|平面RDF对比|最近距离)$/i.test(cmd)&&args.length)return parseRadial(cmd,args);
    if(/^RDF对比$/i.test(cmd)&&!args.length)return {op:'comparePanel'};
    if(/^(?:选组|突出|突出显示|淡化|样式|着色|绘图|科研绘图|最高|最低)$/.test(cmd)&&args.length){
      if(!args.every(validName))return;
      if(cmd==='选组')return args.length===1?{op:'selectGroup',group:args[0]}:undefined;
      if(cmd==='科研绘图'||cmd==='绘图')return args.length<=12?{op:'plot',metrics:args}:undefined;
      if(cmd==='最高'||cmd==='最低')return args.length===1?extreme(args[0],cmd==='最高'):undefined;
      if(cmd.startsWith('突出'))return args.length<=32?{op:'focus',groups:args}:undefined;
      const style=styleParts(args.slice(1),cmd==='淡化');
      return style?{op:'style',group:args[0],...style}:undefined;
    }
    if((cmd==='建组'||cmd==='原子分组')&&groupName(args[0])&&args.length>=2){
      const ids=args.slice(1).join(' ');
      if(ids==='已选'||/^\d+(?:[-–:]\d+)?(?:(?:[ ,、]+)\d+(?:[-–:]\d+)?)*$/.test(ids))return {op:'createGroup',group:args[0],ids};
    }
    if((m=/^(?:请)?(?:帮我)?(?:找到|定位到?|跳到|显示)?([\p{L}_Γ]{1,32}?)最(高|低|大|小)(?:的)?(?:一帧|帧)?(?:,?(?:并)?在模型(?:里|中)显示(?:出来)?)?$/u.exec(s)))return extreme(m[1],['高','大'].includes(m[2]));
    if((m=/^最(高|低)([\p{L}_Γ]{1,32})$/u.exec(line)))return extreme(m[2],m[1]==='高');
    if((m=/^(?:请)?(?:帮我)?(?:把|将)?([^,]{1,36}?)(?:原子)?(?:设置为|设为|改为)(#[0-9a-f]{6}|[红橙黄绿青蓝紫灰黑白粉]色?)?(半透明|不透明|(?:不透明度|透明度)?\d{1,3}%)?(?:,?(?:只)?突出(?:显示)?(.+))?$/i.exec(s))){
      const style=styleParts([m[2],m[3]].filter(Boolean)),focus=m[4]?.split(/和|与|及|、|,/);
      if(!style||!groupName(m[1])||focus&&(!focus.every(groupName)||focus.length>32))return;
      return {op:'style',group:m[1],...style,...(focus?{focus}:{})};
    }
    if((m=/^(?:请)?(?:帮我)?(?:只)?突出(?:显示)?([^\s,]+)$/.exec(line))){
      const groups=m[1].split(/和|与|及|、/);
      if(groups.length<=32&&groups.every(groupName))return {op:'focus',groups};
    }
    if((m=/^(?:请)?(?:帮我)?(?:将|把)?当前结构(?:渲染成|渲染为|导出为)(白底|透明背景|透明底|当前背景)(?:高清)?论文(?:插图|图)$/.exec(s))){
      return m[1]==='白底'?{op:'paper'}:{op:'paper',background:m[1].startsWith('透明')?'transparent':'current'};
    }
    if(cmd==='论文图'||cmd==='导出图片'){
      const out={op:'paper'};
      for(const token of args){
        const presets={白底:'white',透明:'transparent',透明底:'transparent',透明背景:'transparent',当前:'current',当前背景:'current'};
        if(Object.hasOwn(presets,token)&&!out.background)out.background=presets[token];
        else if(!out.width&&/^\d{1,5}(?:px)?$/i.test(token)&&parseInt(token)>0&&parseInt(token)<=16384)out.width=parseInt(token);
        else return;
      }
      return out;
    }
    if((m=/^配色\s*(极光|月光|深海|日落|钛金属|黑曜石|极地)$/.exec(line)))return {op:'palette',palette:m[1]};
    if((m=/^MD步\s*(\d{1,9})$/i.exec(line)))return {op:'step',step:+m[1]};
    if((m=/^区间\s+(\d+)(?:\s+|[-–])(\d+)$/.exec(line))&&int(m[1])&&int(m[2])&&+m[1]<=+m[2])return {op:'range',first:+m[1],last:+m[2]};
  }
  function extreme(metric,maximum){
    if(metric==='温度')return {op:maximum?'hottest':'coldest'};
    return {op:'extreme',metric,maximum};
  }
  const lib={parse,examples,modes,quoteName,tokens};
  if(typeof module==='object'&&module.exports)module.exports=lib;
  else root.CPCommands=lib;
})(globalThis);
