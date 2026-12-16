/* CP2K --xml metadata and source-preserving single-site edits.
 * No solver or preprocessor execution, no XML entity/network expansion. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.CPSchema=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const attrs=(s,k)=>s.match(new RegExp('\\b'+k+'\\s*=\\s*["\']([^"\']*)["\']','i'))?.[1];
  const decode=s=>s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[a-fA-F0-9]+);/g,(_,c)=>
    c[0]==='#'?String.fromCodePoint(c[1]==='x'?parseInt(c.slice(2),16):Number(c.slice(1))):
      ({lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"})[c]);
  const up=s=>String(s||'').trim().toUpperCase();
  const makeSection=(parent,repeats=false)=>({section:true,parent,repeats,name:'',path:'',children:[],keywords:[],alias:[]});
  const keywordTypes=new Set(['KEYWORD','SECTION_PARAMETERS','DEFAULT_KEYWORD']);
  const displays={DESCRIPTION:'description',LOCATION:'location',USAGE:'usage',DEFAULT_UNIT:'unit',DEFAULT_VALUE:'defaultValue',
    LONE_KEYWORD_VALUE:'lone',DEPRECATION_NOTICE:'deprecated'};
  const specialNames={SECTION_PARAMETERS:'段参数',DEFAULT_KEYWORD:'自由输入行'};
  const chinese={METHOD:'方法',CUTOFF:'截断能',
    SCF:'自洽迭代',EPS_SCF:'收敛阈值',MAX_SCF:'迭代上限 最大迭代',BASIS_SET:'基组',BASIS_SET_FILE_NAME:'基组文件',
    POTENTIAL:'赝势',POTENTIAL_FILE_NAME:'赝势文件',STEPS:'模拟步数',TIMESTEP:'时间步长',TEMPERATURE:'温度',
    COORD:'坐标',KIND:'种类 元素',CELL:'晶胞',PERIODIC:'周期边界',MOTION:'运动 动力学',MD:'分子动力学',
    ELECTRONIC_TEMPERATURE:'电子温度 展宽',RESTART:'重启',PRINT:'输出',XC:'交换关联',
    DIAGONALIZATION:'对角化',RUN_TYPE:'计算类型',PROJECT_NAME:'项目名称',
    NGRIDS:'多重网格层数 网格数',EPS_DEFAULT:'默认精度 数值阈值',REL_CUTOFF:'相对截断能',MGRID:'多重网格',
    EPS_PGF_ORB:'轨道高斯函数精度',EPS_FILTER_MATRIX:'矩阵过滤阈值',SCF_GUESS:'初始猜测 初猜 波函数重启',
    OT:'轨道变换',MINIMIZER:'最小化算法 优化器',PRECONDITIONER:'预条件器',LINESEARCH:'线搜索',MIXING:'密度混合',
    SMEAR:'展宽 电子占据',ADDED_MOS:'额外空轨道',KPOINTS:'布里渊区 采样 K点',GEO_OPT:'几何优化 结构弛豫',
    CELL_OPT:'变胞优化 晶胞优化',THERMOSTAT:'恒温器 热浴',BAROSTAT:'恒压器 压浴',ENSEMBLE:'系综',
    VIBRATIONAL_ANALYSIS:'振动分析 频率',BAND:'过渡态 弹性带',METADYN:'元动力学',COLVAR:'集体变量',
    POISSON:'泊松方程',VDW_POTENTIAL:'范德华 色散校正',XC_FUNCTIONAL:'交换关联泛函',DFT:'密度泛函',
    EXT_RESTART:'外部重启',TRAJECTORY:'结构轨迹',VELOCITIES:'速度',FORCES:'原子力',STRESS_TENSOR:'应力张量',
    ...specialNames};
  // A SAX-style tokenizer retains only the CP2K schema, not a DOM of descriptions and bibliography entries.
  function parse(xml){
    if(typeof xml!=='string'||!xml.trim()) throw new Error('缺少内核 XML 定义。');
    if(/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('只读取 CP2K 导出的纯 XML 定义。');
    const root=makeSection(null),sections=[],keywords=[],index=new Map(),stack=[];
    const model={root,sections,keywords,index,sectionIndex:new Map(),keywordIndex:new Map(),version:'未知版本',revision:'',date:''};
    let current=root,field=null,entry=null,seen=false,start=0,count=0;
    const re=/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([\w.-]+)([^>]*?)\s*(\/?)>/g;
    function nameNode(o,t){
      o.name=up(t);
      if(!/^[\w+.-]+(?:\[\d+\])*$/.test(o.name))throw new Error('XML 中出现无效的章节或关键词名称。');
      o.path=(o.parent?.path?o.parent.path+'/':'')+o.name;
      o.title=chinese[o.name]||'';
      (o.section?model.sectionIndex:model.keywordIndex).set(o.path,o);
      if(!index.has(o.path)||!o.section)index.set(o.path,o);
    }
    for(let m;(m=re.exec(xml));){
      if(!m[2]){start=re.lastIndex;continue;}
      const [,end,tag,a,self]=m;
      const content=xml.slice(start,m.index);start=re.lastIndex;
      if(!end){
        if(stack.length===0){
          if(tag!=='CP2K_INPUT'||seen)throw new Error('请选择 CP2K --xml 导出的 cp2k_input.xml。');
          seen=true;
        }
        if(stack.length>64)throw new Error('XML 层级过深。');
        if(tag==='SECTION'){
          const node=makeSection(current,attrs(a,'repeats')==='yes');current.children.push(node);sections.push(node);current=node;
        } else if(keywordTypes.has(tag)){
          field={parent:current,tag,section:false,repeats:attrs(a,'repeats')==='yes',removed:attrs(a,'removed')==='yes',
            type:'string',n:1,values:[],alias:[],strict:false};
          current.keywords.push(field);keywords.push(field);
        } else if(tag==='DATA_TYPE' && field)field.type=attrs(a,'kind')||'string';
        else if(tag==='ENUMERATION' && field)field.strict=attrs(a,'strict')==='yes';
        else if(tag==='ITEM' && field){entry={name:'',description:''};field.values.push(entry);}
        stack.push(tag);if(!self)continue;
      }
      if(stack.pop()!==tag)throw new Error('XML 标签不匹配，请重新选择内核定义。');
      const parent=stack.at(-1);
      const raw=self?'':content.trim();
      if(tag==='SECTION'){
        if(!current.name||!current.parent)throw new Error('XML 章节缺少名称。');
        current=current.parent;
      }else if(keywordTypes.has(tag)){
        if(!field?.name)throw new Error('XML 关键词缺少名称。');
        count++;field=null;
      }else if(tag==='ITEM')entry=null;
      else if(tag==='CP2K_VERSION')model.version=decode(raw);
      else if(tag==='COMPILE_REVISION')model.revision=decode(raw);
      else if(tag==='COMPILE_DATE')model.date=decode(raw);
      else if(tag==='NAME'){
        if(parent==='ITEM' && entry)entry.name=decode(raw);
        else if(parent==='SECTION')nameNode(current,decode(raw));
        else if(keywordTypes.has(parent)&&field){
          if(!field.name)nameNode(field,decode(raw));else field.alias.push(up(decode(raw)));
        }
      }else if(tag==='N_VAR'&&field)field.n=Number(raw);
      else if(tag==='DESCRIPTION'&&parent==='ITEM'&&entry)entry.description=decode(raw);
      else if(Object.hasOwn(displays,tag)&&(parent==='SECTION'||keywordTypes.has(parent))){
        const owner=field||current;owner[displays[tag]]=decode(raw);
      }
    }
    if(!seen||stack.length||!sections.length||count!==keywords.length||xml.slice(start).trim())throw new Error('内核 XML 不完整或没有可读取的章节。');
    return model;
  }
  function search(model,pattern,limit=90){
    const q=up(pattern).replace(/[&]/g,'').replace(/\s*[>%/]\s*/g,'/').trim();
    if(!q)return [];
    const exact=[],byName=[],others=[],tokens=q.split(/\s+/);
    function match(v){
      if(v.name===q||v.path===q||v.alias.includes(q)){exact.push(v);return;}
      if(byName.length<limit && (v.name.startsWith(q)||v.alias.some(a=>a.startsWith(q))||v.title.includes(q))){
        byName.push(v);return;
      }
      if(others.length<limit && tokens.every(t=>v.path.includes(t)||v.title.includes(t)||v.alias.some(a=>a.includes(t))))others.push(v);
    }
    model.keywords.forEach(match);model.sections.forEach(match);
    return exact.concat(byName,others).slice(0,limit);
  }

  // Raw input is never regenerated. Each record points to one original interval.
  function bodyEnd(line){
    let quote='';
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(quote){if(c===quote&&line[i-1]!=='\\')quote='';}
      else if(c==='"'||c==="'")quote=c;
      else if(c==='!'||c==='#')return i;
    }
    return line.length;
  }
  function document(text){
    const root={name:'',line:0,indent:'',children:[],items:[],offset:0,close:text.length};
    const doc={text,root,eol:text.match(/\r\n|\r|\n/)?.[0]||'\n',errors:[],directives:[]};
    let current=root,offset=0,lineNo=0,conditional=0,cont=false;
    const matched=/[^\r\n]*(?:\r\n?|\n|$)/y;
    while(offset<text.length){
      const start=offset;
      matched.lastIndex=offset;const full=matched.exec(text)[0];offset=matched.lastIndex;
      const line=full.replace(/[\r\n]+$/,''),body=line.slice(0,bodyEnd(line)).trimEnd();lineNo++;
      const previous=cont;cont=/\\$/.test(body);
      if(previous||!body.trim())continue;
      const trim=body.trimStart(),indent=body.slice(0,body.length-trim.length);
      if(trim.startsWith('@')){
        doc.directives.push({line:lineNo,body:trim});
        if(/^@IF\b/i.test(trim))conditional++;if(/^@ENDIF\b/i.test(trim))conditional=Math.max(0,conditional-1);
        continue;
      }
      const parts=/^(&?)([^\s=]+)(?:\s*=\s*|\s+)?(.*)$/.exec(trim);
      if(!parts)continue;
      const [,amp,key,value]=parts;
      const rec={name:up(key),value,raw:trim,indent,start,after:offset,end:start+body.length,
        valueStart:start+body.length-value.length,line:lineNo,guarded:!!(cont||conditional)};
      if(amp && rec.name==='END'){
        if(current===root||value && up(value)!==current.name)doc.errors.push('第 '+lineNo+' 行的 &END 章节不匹配。');
        if(current!==root){current.close=start;current.after=offset;current.endLine=lineNo;current=current.parent;}
      }else if(amp){
        const block={...rec,parent:current,children:[],items:[]};current.children.push(block);current=block;
      }else current.items.push(rec);
    }
    if(current!==root)doc.errors.push('&'+current.name+' 缺少 &END。');
    return doc;
  }
  function resolve(doc,target,choices={}){
    const route=[];for(let p=target.section?target:target.parent;p?.parent;p=p.parent)route.unshift(p);
    const chain=[];let current=doc.root;
    for(const node of route){
      const matches=current?.children.filter(n=>n.name===node.name)||[];
      const pos=Number(choices[node.path]??0),record=matches[pos]||null;
      chain.push({node,matches,pos,record});current=record;
    }
    let records=[];
    if(!target.section&&current){
      if(target.tag==='SECTION_PARAMETERS')records=[current];
      else if(target.tag==='DEFAULT_KEYWORD'){
        const names=new Set(target.parent.keywords.flatMap(x=>[x.name,...x.alias]));
        records=current.items.filter(x=>!names.has(x.name));
      }else records=current.items.filter(r=>r.name===target.name||target.alias.includes(r.name));
    }
    const pos=Number(choices[target.path]??0),record=records[pos]||null;
    const value=record?(target.tag==='DEFAULT_KEYWORD'?record.raw:record.value):null;
    return {chain,current,records,pos,record,value};
  }
  function validate(node,value){
    if(node.removed)throw new Error('此关键词已由内核移除。');
    if(/[\r\n\0]/.test(value)||bodyEnd(value)!==value.length)throw new Error('请输入单行值。含有 # 或 ! 的字符串需要加引号。');
    if(!value&&node.lone===undefined&&node.tag!=='SECTION_PARAMETERS')throw new Error('请填写参数值。');
    if(node.section||node.tag==='DEFAULT_KEYWORD'||!value)return;
    const core=value.replace(/^\[[^\]]+\]\s*/,'').trim();
    if(!core)throw new Error('单位后需要填写参数值。');
    if(/[$@\\]/.test(core))throw new Error('预处理变量或续行请在输入文本中编辑。');
    const parts=core.split(/\s+/);
    if(['integer','real','logical','keyword'].includes(node.type)&&node.n>0&&parts.length!==node.n)
      throw new Error('需要 '+node.n+' 个值。');
    const re={integer:/^[+-]?\d+$/,real:/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?$/,logical:/^(?:T|F|TRUE|FALSE|\.TRUE\.|\.FALSE\.|YES|NO|ON|OFF|0|1)$/i}[node.type];
    if(re && parts.some(v=>!re.test(v)))throw new Error('输入值与 '+node.type+' 类型不符。');
    if(node.strict && node.values.length && parts.some(v=>!node.values.some(e=>up(e.name)===up(v))))
      throw new Error('请选择定义中允许的枚举值。');
  }
  function patch(doc,target,choices={},input='',action='set'){
    if(doc.errors.length)throw new Error(doc.errors[0]);
    const value=String(input).trim();
    const {chain,current,record}=resolve(doc,target,choices);
    if(chain.some(c=>c.record?.guarded)||record?.guarded||record?.value.includes('$'))
      throw new Error('该记录包含条件、变量或续行，请在原始输入中定位来源。');
    const eol=doc.eol,src=doc.text;
    function result(from,to,insert){
      const text=src.slice(0,from)+insert+src.slice(to);
      let lo=from;while(lo>0&&!/[\r\n]/.test(src[lo-1]))lo--;
      let hi=to;while(hi<src.length && !/[\r\n]/.test(src[hi]) && (to===lo||!/\r|\n/.test(src[to-1]||'')))hi++;
      const left=src.slice(lo,from),right=src.slice(to,hi);
      const line=src.slice(0,lo).split(/\r\n|\n|\r/).length;
      return {text,line,before:src.slice(lo,hi).replace(/[\r\n]+$/,''),after:(left+insert+right).replace(/[\r\n]+$/,''),changed:text!==src};
    }
    if(action==='remove'){
      const rec=target.section?current:record;
      if(!rec||rec===doc.root)throw new Error('请先选择输入中已有的记录。');
      if(target.section && doc.directives.some(d=>d.line>rec.line&&d.line<rec.endLine))
        throw new Error('本节包含预处理指令，请先在输入文本中核对指令范围。');
      if(target.tag==='SECTION_PARAMETERS')return result(rec.start+rec.indent.length+rec.name.length+1,rec.end,'');
      return result(rec.start,rec.after,'');
    }
    if(target.section){
      if(current)throw new Error('请选择“新增实例”再添加章节。');
      const arg=target.keywords.find(k=>k.tag==='SECTION_PARAMETERS');
      if(value && !arg)throw new Error('该章节没有段参数。');
      if(arg)validate(arg,value);
    }else validate(target,value);
    if(record){
      if(target.tag==='DEFAULT_KEYWORD')return result(record.start+record.indent.length,record.end,value);
      return result(record.valueStart,record.end,(!record.value && value?' ':'')+value);
    }
    let parent=doc.root;
    const missing=[];
    for(const item of chain){
      if(item.record)parent=item.record;else missing.push(item.node);
    }
    const at=parent.close,forward=[],back=[];
    let indent=parent===doc.root?'':parent.indent+'  ';
    for(const sec of missing){
      const arg=(sec===target||target.tag==='SECTION_PARAMETERS'&&sec===target.parent)?value:'';
      if(!arg && sec.name==='KIND')throw new Error('请先新建并命名 KIND 实例。');
      forward.push(indent+'&'+sec.name+(arg?' '+arg:''));back.unshift(indent+'&END '+sec.name);indent+='  ';
    }
    if(!target.section&&target.tag!=='SECTION_PARAMETERS')
      forward.push(indent+(target.tag==='DEFAULT_KEYWORD'?value:target.name+(value?' '+value:'')));
    const suffix=at<src.length||!src||/[\r\n]$/.test(src)?eol:'';
    const prefix=at>0&&!/[\r\n]/.test(src[at-1])?eol:'';
    return result(at,at,prefix+[...forward,...back].join(eol)+suffix);
  }
  return {parse,search,document,resolve,patch,validate,specialNames};
});

