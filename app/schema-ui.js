/* The parameter browser is owned by the active input document.
 * All edits are staged as a source diff and committed through onApply. */
(function(root){
  'use strict';
  const S=root.CPSchema;
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const typeName={logical:'逻辑值',real:'实数',integer:'整数',keyword:'枚举',word:'单词',string:'字符串','non-standard type':'特殊格式'};
  const label=k=>S.specialNames[k.name]||k.name;
  const fieldTitles={MAX_SCF:'最大 SCF 迭代数',
    NGRIDS:'多重网格层数',EPS_DEFAULT:'默认精度',REL_CUTOFF:'相对截断能',CUTOFF:'截断能',
    SCF_GUESS:'初始猜测',EPS_SCF:'自洽收敛阈值',LINESEARCH:'线搜索',MINIMIZER:'最小化算法',PRECONDITIONER:'预条件器',
    ADDED_MOS:'额外轨道数',ENSEMBLE:'系综',TIMESTEP:'核步步长',ELECTRONIC_TEMPERATURE:'电子温度',STEPS:'模拟步数'};
  const records=new WeakMap();
  let cached=null;
  function readModel(xml){
    if(cached?.xml===xml)return cached.model;
    const model=S.parse(xml);
    cached={xml,model};
    return model;
  }
  const note=(s,css='')=>s?`<div class="sx-note ${css}">${esc(s)}</div>`:'';
  const code=(s,css='')=>`<code class="${css}">${esc(s)}</code>`;
  function mount(container,{xml,text='',readOnly=false,onApply,onImport,onLoaded,origin='bundle'}={}){
    if(!container)throw new Error('缺少输入树容器。');
    records.get(container)?.destroy();
    const el=document.createElement('div');el.className='sx-root';
    container.replaceChildren(el);
    let doc=S.document(text),model,selected,choices=Object.create(null),pending=null,limit=100,searchTimer,hasClosed=false;
    const open=new Set(['GLOBAL']),route=[],pool=new Map();
    const get=name=>el.querySelector('.sx-'+name);
    const key=n=>(n.section?'s:':'k:')+n.path;
    const mark=n=>{pool.set(key(n),n);return esc(key(n));};
    const view={
      destroy(){hasClosed=true;clearTimeout(searchTimer);el.remove();records.delete(container);},
      getModel(){return model;},getText(){return doc.text;}
    };
    records.set(container,view);
    el.innerHTML=`<div class="sx-head"><div class="sx-info">读取内核参数…</div><div class="sx-actions"><button class="btn sx-default" type="button">内置定义</button><button type="button" class="btn sx-import">导入 XML</button></div></div>
      <div class="sx-grid"><div class="sx-nav"><div class="sx-searchbar"><input type="search" class="sx-query" aria-label="搜索完整参数树" placeholder="搜索参数、别名或路径"></div>
      <div class="sx-tree"></div></div><div class="sx-content" tabindex="-1"></div></div>`;
    get('import').hidden=!onImport;get('default').hidden=true;
    function load(data,source=origin){
      const next=readModel(data);
      origin=source;onLoaded?.(data,origin);
      get('default').hidden=!onImport||origin==='bundle';
      model=next;choices=Object.create(null);open.clear();open.add('GLOBAL');pool.clear();
      selected=model.root.children.find(s=>s.name==='GLOBAL')||model.root.children[0];
      get('info').innerHTML=`<b>${esc(model.version.replace(/version /i,''))}</b> ${esc(model.revision)}<span>${model.sections.length.toLocaleString()} 个章节 · ${model.keywords.length.toLocaleString()} 项定义</span>`;
      get('info').title=model.date?'编译时间 '+model.date:'';
      get('query').value='';get('query').disabled=false;
      render();
    }
    function error(msg){
      const pane=get('content');
      let alert=get('alert');
      if(!alert){alert=document.createElement('div');alert.className='sx-alert';alert.setAttribute('role','alert');pane.prepend(alert);}
      alert.textContent=msg;pane.scrollTop=0;
    }
    function choose(n){
      if(!n)return;
      selected=n;for(let a=n.parent;a?.parent;a=a.parent)open.add(a.path);
      render();
    }
    function tree(){
      if(!model)return;
      const q=get('query').value.trim();
      const result=get('tree');const top=result.scrollTop;
      const active=n=>n===selected?' sx-active':'';
      function row(n,level){
        const isGroup=n.section,expanded=isGroup&&open.has(n.path);
        const rowHtml=`<button type="button" class="sx-node${active(n)}" data-node="${mark(n)}" style="padding-left:${10+level*13}px" title="${esc(n.path)}" ${isGroup?'aria-expanded="'+expanded+'"':''}><span>${isGroup?expanded?'▾':'▸':'·'}</span><b>${isGroup?'&amp;':''}${esc(label(n))}</b></button>`;
        return rowHtml+(expanded?[...n.children,...n.keywords].map(child=>row(child,level+1)).join(''):'');
      }
      if(q){
        const list=S.search(model,q,limit+1);
        result.innerHTML=list.length?list.slice(0,limit).map(n=>`<button type="button" data-node="${mark(n)}" class="sx-result${active(n)}" title="${esc(n.path)}"><b>${n.section?'&amp;':''}${esc(label(n))}</b><small>${esc(n.parent.path.replaceAll('/',' / ')||'根章节')}</small></button>`).join('')+(list.length>limit?'<button class="link sx-more" type="button">显示更多匹配项</button>':''):note('无匹配项。可尝试原英文名称。');
      }else result.innerHTML=model.root.children.map(n=>row(n,0)).join('');
      result.scrollTop=top;
    }
    function selectors(ctx){
      const entries=[];
      for(const {node,matches,pos} of ctx.chain){
        if(!matches.length||matches.length===1&&!node.repeats)continue;
        const opt=matches.map((r,i)=>`<option value="${i}" ${pos===i?'selected':''}>${esc('#'+(i+1)+(r.value?' · '+r.value:'')+' · 行 '+r.line)}</option>`);
        if(!readOnly&&node.repeats&&node===selected)opt.push(`<option value="${matches.length}" ${pos===matches.length?'selected':''}>＋ 新增实例</option>`);
        entries.push(`<label>${esc(node.name)}<select data-choice="${esc(node.path)}">${opt.join('')}</select></label>`);
      }
      if(!selected.section&&selected.tag!=='SECTION_PARAMETERS'&&ctx.records.length&&(ctx.records.length>1||selected.repeats)){
        const opt=ctx.records.map((r,i)=>`<option value="${i}" ${ctx.pos===i?'selected':''}>${esc('#'+(i+1)+' · 行 '+r.line+' · '+r.raw.slice(0,60))}</option>`);
        if(!readOnly&&selected.repeats)opt.push(`<option value="${ctx.records.length}" ${ctx.pos===ctx.records.length?'selected':''}>＋ 新增记录</option>`);
        entries.push(`<label>${esc(label(selected))}<select data-choice="${esc(selected.path)}">${opt.join('')}</select></label>`);
      }
      return entries.length?`<div class="sx-choices">${entries.join('')}</div>`:'';
    }
    function widget(n,value){
      const logical=n.type==='logical'&&n.n===1;
      const list=logical?[{name:'T',description:'开启'},{name:'F',description:'关闭'}]:n.values||[];
      if(n.n===1&&(logical||n.strict&&list.length)){
        const values=[...list];
        if(value&&!values.some(v=>v.name.toUpperCase()===value.toUpperCase()))values.unshift({name:value});
        return `<select class="sx-value" aria-label="参数值"><option value="">${n.tag==='SECTION_PARAMETERS'?'无显式段参数':'请选择参数值'}</option>${values.map(v=>`<option value="${esc(v.name)}" title="${esc(v.description)}" ${v.name.toUpperCase()===value.toUpperCase()?'selected':''}>${esc(v.name+(logical&&v.description?' · '+v.description:''))}</option>`).join('')}</select>`;
      }
      return `<input class="sx-value" aria-label="参数值" spellcheck="false" autocomplete="off" value="${esc(value)}" placeholder="${esc(n.unit?'例如 ['+n.unit+'] 数值':n.defaultValue!==undefined?'默认 '+n.defaultValue:n.n>1?'输入 '+n.n+' 个值':'填写参数值')}" />`;
    }
    function keyView(n,ctx){
      const description=typeName[n.type]||n.type;
      const details=[[description,n.n===1?'':n.n>1?n.n+' 个值':'变长'].filter(Boolean).join(' · ')];
      if(n.unit)details.push('单位 '+n.unit);
      if(n.defaultValue!==undefined)details.push('默认 '+(n.defaultValue||'空'));
      if(n.lone!==undefined)details.push('省略值时 '+n.lone);
      if(n.repeats)details.push('可重复');
      if(n.removed)details.push('已移除');
      return `<div class="sx-tags">${details.map(x=>`<span>${esc(x)}</span>`).join('')}</div>
        ${n.alias.length?note('别名 '+n.alias.join('、')):''}
        <div class="sx-edit"><label>${ctx.record?'输入值 · 第 '+ctx.record.line+' 行':'写入输入文件'}</label>
        ${widget(n,ctx.value??'')}
        <div class="sx-current">${ctx.record?'文件中的原值　'+code(ctx.value||'（未写值）'):'原文未指定此项，展示的默认值不会自动写入。'}</div>
        <div class="sx-actions"><button type="button" class="btn primary" data-edit="set" ${n.removed?'disabled':''}>预览修改</button>
        ${ctx.record?'<button type="button" class="btn" data-edit="remove">'+(n.tag==='SECTION_PARAMETERS'?'清除段参数':'移除此项')+'</button>':''}</div></div>
        <div class="sx-preview"></div>
        ${n.usage?`<div class="sx-usage">用法　${code(n.usage)}</div>`:''}
        ${n.description?`<p class="sx-desc">${esc(n.description)}</p>`:''}
        ${n.values.length?`<details class="sx-enum"><summary>查看 ${n.values.length} 个枚举值的说明</summary>${n.values.map(v=>`<p>${code(v.name)} ${esc(v.description)}</p>`).join('')}</details>`:''}`;
    }
    function sectionView(n,ctx){
      const entries=[...n.children,...n.keywords],param=n.keywords.find(k=>k.tag==='SECTION_PARAMETERS');
      let component='';
      if(ctx.current){
        component=`<div class="sx-actions"><span class="sx-line">第 ${ctx.current.line}–${ctx.current.endLine||'?'} 行</span>
          ${n.repeats?'<button type="button" class="link" data-new="1">＋ 新建实例</button>':''}
          <button type="button" class="link sx-remove" data-edit="remove">移除此节</button></div>`;
      }else{
        component=`<div class="sx-create">${param?'<label>新章节的段参数</label>'+widget(param,''):''}
          <button type="button" class="btn" data-edit="set">预览添加章节</button></div>`;
      }
      return `${component}<div class="sx-preview"></div>${n.description?`<p class="sx-desc">${esc(n.description)}</p>`:''}
        <div class="sx-subtitle">子章节与参数<span>${entries.length} 项</span></div>
        <div class="sx-list">${entries.map(child=>{
          const res=S.resolve(doc,child,choices),isSet=child.section?res.current:res.record;
          const summary=child.section?(isSet?res.chain.at(-1).matches.length+' 个实例':'子章节'):isSet?(res.value||'已指定'):(child.defaultValue!==undefined?'默认 '+child.defaultValue:typeName[child.type]||child.type);
          return `<button type="button" class="sx-item" data-jump="${mark(child)}"><b>${child.section?'&amp;':''}${esc(label(child))}</b><span class="${isSet?'sx-set':''}" title="${esc(summary)}">${esc(summary)}</span></button>`;
        }).join('')}</div>`;
    }
    function render(){
      if(!model||!selected||hasClosed)return;
      pending=null;tree();const n=selected;route.length=0;
      for(let p=n.parent;p?.parent;p=p.parent)route.unshift(p);
      // A previous "new instance" choice must not leak into unrelated navigation.
      for(const ancestor of route){
        const part=S.resolve(doc,ancestor,choices).chain.at(-1);
        if(part.matches.length&&part.pos>=part.matches.length)delete choices[ancestor.path];
      }
      const ctx=S.resolve(doc,n,choices);
      const content=get('content');
      content.innerHTML=`<div class="sx-path">${route.map(a=>`<button type="button" data-jump="${mark(a)}">${esc(a.name)}</button> / `).join('')||'CP2K / '}</div>
        <div class="sx-heading"><h3>${n.section?'&amp;':''}${esc(label(n))}</h3>${!n.section&&n.title&&n.tag==='KEYWORD'?'<small>'+esc(fieldTitles[n.name]||n.title.split(' ')[0])+'</small>':''}</div>
        ${selectors(ctx)}
        ${doc.errors.length?note(doc.errors[0]+' 请在原文中修正。','sx-warning'):''}
        ${doc.directives.length?note('输入含预处理指令。仅显示当前文件的字面记录，未展开变量与包含文件。','sx-warning'):''}
        ${n.deprecated?note(n.deprecated,'sx-warning'):''}
        ${n.section?sectionView(n,ctx):keyView(n,ctx)}
        ${n.location?`<div class="sx-source">内核定义　${esc(n.location)}</div>`:''}`;
      if(readOnly){
        for(const el of content.querySelectorAll('[data-edit],[data-new],.sx-create'))el.remove();
        for(const el of content.querySelectorAll('.sx-value'))el.disabled=true;
      }
      content.scrollTop=0;
    }
    function preview(action){
      if(readOnly)return;
      get('alert')?.remove();const holder=get('preview');holder.replaceChildren();pending=null;
      const p=S.patch(doc,selected,choices,get('value')?.value||'',action);
      if(!p.changed){holder.innerHTML=note('参数与当前输入相同。');return;}
      pending=p;
      const lines=(s,sign)=>s.split(/\r\n|\n|\r/).slice(0,50).map(v=>esc(sign+' '+v)).join('\n');
      holder.innerHTML=`<div class="sx-diff"><b>原文差异 · 第 ${p.line} 行起</b>
        ${p.before?'<pre class="sx-old">'+lines(p.before,'−')+'</pre>':''}
        ${p.after?'<pre class="sx-next">'+lines(p.after,'+')+'</pre>':''}
        ${[p.before,p.after].some(s=>s.split(/\r\n|\n|\r/).length>50)?note('长段落预览前 50 行。应用会修改所选整段。','sx-warning'):''}
        <div class="sx-actions"><button type="button" class="btn primary sx-apply">应用到草稿</button><button type="button" class="btn sx-cancel">取消</button></div></div>`;
      holder.scrollIntoView?.({block:'nearest'});
    }
    get('query').oninput=()=>{
      clearTimeout(searchTimer);limit=100;get('tree').scrollTop=0;
      searchTimer=setTimeout(tree,105);
    };
    get('query').onkeydown=e=>{if(e.key==='Enter'){clearTimeout(searchTimer);tree();get('tree').querySelector('button[data-node]')?.click();}};
    el.addEventListener('input',e=>{
      if(e.target.classList.contains('sx-value')){pending=null;get('preview').replaceChildren();get('alert')?.remove();}
    });
    el.addEventListener('change',e=>{
      const p=e.target.dataset.choice;if(!p)return;
      for(const old of Object.keys(choices))if(old.startsWith(p+'/'))delete choices[old];
      choices[p]=Number(e.target.value);render();
    });
    el.addEventListener('click',async e=>{
      const b=e.target.closest('button');if(!b||!el.contains(b)||b.disabled)return;
      try{
        if(b.matches('.sx-import,.sx-default')){
          const source=b.matches('.sx-default')?'bundle':'import';
          b.disabled=true;const imported=await onImport(source);if(imported&&!hasClosed)load(imported.data,source);
        }else if(b.dataset.jump)choose(pool.get(b.dataset.jump));
        else if(b.dataset.node){
          const n=pool.get(b.dataset.node);
          if(n.section){if(open.has(n.path)&&n===selected)open.delete(n.path);else open.add(n.path);}
          choose(n);
        }else if(b.dataset.new){
          choices[selected.path]=S.resolve(doc,selected,choices).chain.at(-1).matches.length;render();
        }else if(b.dataset.edit)preview(b.dataset.edit);
        else if(b.classList.contains('sx-more')){limit+=100;tree();}
        else if(b.classList.contains('sx-cancel')){pending=null;get('preview').replaceChildren();}
        else if(b.classList.contains('sx-apply')&&pending){
          b.disabled=true;const accepted=pending;
          if(await onApply(accepted.text)===false||hasClosed)return;
          doc=S.document(accepted.text);
          const c=S.resolve(doc,selected,choices);
          if(!c.record && !selected.section && c.records.length && c.pos>=c.records.length)choices[selected.path]=c.records.length-1;
          if(selected.section&&!c.current&&c.chain.at(-1).matches.length)choices[selected.path]=0;
          render();const ok=document.createElement('div');ok.className='sx-applied';ok.textContent='已更新输入草稿 · 第 '+accepted.line+' 行起';get('content').prepend(ok);
        }
      }catch(err){error(err.message||String(err));}finally{b.disabled=false;}
    });
    try{load(xml);}catch(err){get('query').disabled=true;get('info').textContent='尚未载入内核定义';error(err.message);}
    return view;
  }
  root.SchemaUI={mount,readModel};
})(window);

