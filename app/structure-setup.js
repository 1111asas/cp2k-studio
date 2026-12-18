'use strict';
window.openStructureSetup=(()=>{
  const get=k=>$('ss-'+k);
  const field=(label,control)=>'<label class="ss-field"><span>'+esc(label)+'</span>'+control+'</label>';
  const choose=(id,label,arr,v)=>field(label,'<select id="ss-'+id+'" required>'+options(arr,v)+'</select>');
  const input=(id,label,value,type='text',extra='')=>field(label,'<input id="ss-'+id+'" type="'+type+'" value="'+esc(value)+'" '+extra+' required>');
  const number=(id,label,value,min)=>input(id,label,value,'number','min="'+min+'" step="1"');
  const warning=rows=>rows.length?'<div class="ss-note">'+rows.map(esc).join('<br>')+'</div>':'';
  const later=fn=>{setTimeout(wrap(fn),0);};
  const projectName=name=>name.replace(/\.[^.]*$/,'').replace(/[^a-zA-Z0-9_.-]+/g,'_').replace(/^[_.-]+/,'').slice(0,54)||'structure';
  const unitOptions=[{value:'',label:'请选择原始单位'},{value:'angstrom',label:'Å · 埃'},{value:'nm',label:'nm · 纳米'},{value:'bohr',label:'Bohr'}];
  const pbcOptions=[{value:'',label:'请确认边界'},'XYZ','XY','XZ','YZ','X','Y','Z',{value:'NONE',label:'无周期'}];
  const runTypes=['MD','ENERGY','ENERGY_FORCE','GEO_OPT','CELL_OPT','VIBRATIONAL_ANALYSIS'];
  const axes=['a','b','c','alpha','beta','gamma'];
  const format=n=>n==null?'':+n.toPrecision(13);
  function linkedDraft(frame,params){
    const {unit,periodic,values,project}=params;
    // The wizard owns the chosen cell and method. Keep the submitted atom order,
    // KIND and fractional constraints when rebuilding the physical frame.
    const model=CPModeling21.create({...frame.linked,unit,cell:StructureSetup.cell(frame.vectors,values),
      periodic:'XYZ'.split('').map(axis=>periodic.includes(axis))});
    const {runType}=params;
    const original=CPModeling21.draft(model,{project,runType:runType==='VIBRATIONAL_ANALYSIS'?'ENERGY':runType});
    const result=runType==='VIBRATIONAL_ANALYSIS'?CPInputs.render({runType},original.text):original;
    if(result.errors?.length)throw Error(result.errors.join('\n'));
    return {text:result.text,warnings:[...new Set([...frame.warnings,...original.warnings,...result.warnings])]};
  }
  function setup(frame,file,index,scene=null,style=''){
    const lamp=frame.format==='lammps',initial=StructureSetup.dimensions(frame.vectors);
    const identity=frame.format.toUpperCase()+'　·　'+frame.rows.length+' 原子'+(file.frames>1?'　·　第 '+(index+1)+' / '+file.frames+' 帧':'');
    const values=initial.map((n,k)=>input(axes[k],['A','B','C','α','β','γ'][k],format(n),'number','step="any" min="0.00000001"'+(k>2?' max="179.99999999"':'')));
    const types=frame.maps.map((m,i)=>input('map-'+i,'类型 '+m.type+'　× '+m.count,m.symbol,'text','maxlength="2" placeholder="元素" autocomplete="off"'));
    const sum=new Map();
    for(const row of frame.rows)sum.set(row[0],(sum.get(row[0])||0)+1);
    const composition=[...sum].map(([k,n])=>esc(k)+' '+n).join('　');
    const canUseScene=scene?.vectors&&!scene.estimated;
    const changed=canUseScene&&(scene.manualCell||!frame.vectors||scene.periodic!==(frame.periodic==='NONE'?'':frame.periodic));
    const notes=frame.warnings.filter(w=>!/LAMMPS DATA 通常|元素映射|未映射|按 X 显示|停用正交包裹|晶胞随帧变化/.test(w));
    modal('从结构新建计算','<div id="ss-form">'+
      '<div class="ss-header"><b title="'+esc(file.file||file.name)+'">'+esc(file.name)+'</b><span>'+esc(identity)+'</span></div>'+
      '<div class="ss-grid ss-pair">'+input('project','工程名',projectName(file.name),'text','maxlength="76"')+choose('run-type','计算类型',runTypes,'MD')+'</div>'+
      '<div class="ss-divider"><b>结构与边界</b>'+(lamp?'<button class="link" id="ss-style-link" type="button">Atoms 格式'+(style?' · '+esc(style):'')+'</button>':'')+'</div>'+
      (types.length?'<div class="ss-grid ss-mapping">'+types.join('')+'</div>':'<div class="ss-composition">'+composition+'</div>')+
      (changed?'<label class="ss-tick"><input type="checkbox" id="ss-viewcell">采用查看器中设置的晶胞和周期方向</label>':'')+
      '<div class="ss-grid ss-pair">'+choose('unit','坐标与边长单位',unitOptions,lamp?'':'angstrom')+choose('pbc','周期方向',pbcOptions,frame.periodic)+'</div>'+
      '<div class="ss-grid ss-cell">'+values.slice(0,3).join('')+'</div>'+
      '<details id="ss-angles" '+(initial.slice(3).some(x=>Math.abs(x-90)>1e-8)?'open':'')+'><summary>晶胞夹角 · °</summary><div class="ss-grid ss-cell">'+values.slice(3).join('')+'</div></details>'+
      '<div class="ss-note" id="ss-hint"></div>'+
      '<label class="ss-tick hide" id="ss-origin-row"><input type="checkbox" id="ss-origin-agree"><span></span></label>'+
      warning(notes)+
      '<div class="ss-foot">用原始位置新建计算。速度和波函数需另行指定。</div></div>',
      [['取消'],['建立草稿',submit,true]]);
    $('dialog-body').scrollTop=0;
    const form=get('form'),isViewer=()=>!!get('viewcell')?.checked;
    let valuesRef=initial;
    const geometry=()=>isViewer()?{...frame,vectors:scene.vectors,origin:scene.origin||frame.origin}:frame;
    function update(){
      const f=geometry(),hints=[];
      if(!f.vectors)hints.push('源文件缺少晶胞，请填写实际边长。');
      if(lamp)hints.push('请按原文件填写单位和边长，建立草稿时统一换算为 Å。');
      if(get('pbc').value&&get('pbc').value!=='XYZ')hints.push('静电边界与晶胞同步，使用 ANALYTIC 泊松求解器。');
      get('hint').textContent=hints.join(' ');show(get('hint'),!!hints.length);
      const offset=f.origin.some(x=>x!==0);
      show(get('origin-row'),offset);get('origin-agree').required=offset;
      get('origin-row').querySelector('span').textContent='盒原点为 ('+f.origin.map(format).join(', ')+')。确认保留绝对坐标，不做平移。';
    }
    if(lamp&&file.text)get('style-link').onclick=()=>pickStyle(file,style);
    else if(lamp)get('style-link').remove();
    get('pbc').onchange=update;
    if(get('viewcell'))get('viewcell').onchange=()=>{
      const f=geometry();valuesRef=StructureSetup.dimensions(f.vectors);
      axes.forEach((k,i)=>{get(k).value=format(valuesRef[i]);});
      get('pbc').value=isViewer()?scene.periodic||'NONE':frame.periodic;
      get('origin-agree').checked=false;update();
    };
    update();
    async function submit(){
      for(const el of all('input,select',form)){
        if(el.closest('.hide'))continue;
        if(!el.checkValidity()){
          if(el.closest('details'))el.closest('details').open=true;
          el.reportValidity();return false;
        }
      }
      const values=axes.map((k,i)=>{
        const value=get(k).valueAsNumber;
        return value===format(valuesRef[i])?valuesRef[i]:value;
      });
      const mapping=Object.fromEntries(frame.maps.map((m,i)=>[m.type,get('map-'+i).value.trim()]));
      const result=(frame.linked?linkedDraft:StructureSetup.create)(geometry(),{project:get('project').value.trim(),unit:get('unit').value,periodic:get('pbc').value,values,mapping,
        runType:get('run-type').value});
      $('dialog').close();
      await acceptStructureDraft({...result,name:file.name,dir:file.dir||''});
      return false;
    }
  }
  function pickStyle(file,style='',message=''){
    modal('LAMMPS 原子格式','<div class="ss-grid">'+choose('style','Atoms 列格式',['atomic','charge','full'],style||'atomic')+'</div>'+
      '<p class="note">atomic 使用编号、类型和坐标。charge 增加电荷。full 另含分子编号。计算电荷请在编辑器中设置。</p>'+warning(message?[message]:[]),
      [['取消'],['读取结构',async()=>{await parseFile(file,get('style').value);return false;},true]]);
  }
  async function parseFile(file,atomStyle=''){
    let data;
    try{data=CPData.read(file.text,{name:file.name,atomStyle});}
    catch(e){
      if(!atomStyle&&CPData.detect(file.text,{name:file.name})==='lammps')return pickStyle(file,'',displayError(e));
      throw e;
    }
    const frames=file.indexed?file.frames:data.totalFrames||data.frames||1;
    const sourceFile={...file,frames};
    if(frames===1)return setup(StructureSetup.frame(data),sourceFile,0,null,atomStyle);
    modal('选择起始帧','<div class="ss-header"><b>'+esc(file.name)+'</b><span>'+frames+' 帧</span></div>'+
      '<div class="ss-grid ss-frame">'+number('frame','起始帧',1,1)+'<button class="btn" id="ss-first">首帧</button><button class="btn" id="ss-last">末帧</button></div>'+
      '<p class="note">将选定帧的位置用于新计算。续算请直接打开 CP2K 的 RESTART 文件。</p>',
      [['取消'],['核对结构',async()=>{
        const input=get('frame');if(!input.reportValidity())return false;
        const i=input.valueAsNumber-1;
        const frame=file.indexed?StructureSetup.frame(CPData.read(await api.xyzFrame(file.file,i),{name:file.name})):StructureSetup.frame(data,i);
        if(input.isConnected&&$('dialog').open)setup(frame,sourceFile,i);
        return false;
      },true]]);
    get('frame').max=frames;
    get('first').onclick=()=>{get('frame').value=1;};get('last').onclick=()=>{get('frame').value=frames;};
  }
  async function fromCurrent(){
    if(!trajectory)return modal('选择结构','请先打开一份结构或轨迹。',[['取消'],['选择结构文件',()=>later(()=>open('file')),true]]);
    pause();pausePreview();
    const ref=trajectory,index=currentFrame,active=activeStructure,scene=view.getScene();
    const original=active?.result,segment=original?.segments?.[active.segment];
    let frame;
    if(ref.managed&&source?.modelSnapshot?.model){
      const owner=project,job=source;
      const linked=await StudioModeling.frameDraft({runType:'MD',apply:false});
      if(owner!==project||job!==source||ref!==trajectory||index!==currentFrame)return;
      const m=linked.model,trace=m.frameSource;
      if(!trace||trace.file!==ref.file||trace.frame!==index+1||trace.job!==job.file)throw Error('轨迹位置已变，请重新选择当前帧。');
      const fixed=m.atoms.filter(a=>a.fixed).length;
      frame={format:'xyz',rows:m.atoms.map(a=>[a.element,a.x,a.y,a.z]),vectors:m.cell,periodic:CPModeling21.labelPbc(m.periodic),
        origin:[0,0,0],maps:[],linked:m,warnings:['已按提交顺序恢复 KIND 与 '+fixed+' 个原子的固定约束。',...linked.warnings.filter(w=>w.includes('变胞')||w.includes('映射'))]};
    }else if(ref.indexed){
      const raw=await api.xyzFrame(ref.file,index);
      frame=StructureSetup.frame(CPData.read(raw,{name:ref.name,typeMap:ref.display?.typeMap}));
      if(!frame.vectors&&original?.vectors&&!original.frameVectors){frame.vectors=original.vectors;frame.periodic=original.periodic||'';}
    }else if(original)frame=StructureSetup.frame(original,index+(segment?.firstFrame||1)-1);
    else frame=StructureSetup.frame(CPData.read(ref.raw,{name:ref.name}),index);
    if(ref!==trajectory||index!==currentFrame)return;
    setup(frame,{name:ref.name,file:ref.file,frames:ref.frames,dir:active?.file?.dir,text:active?.file?.text},index,scene,active?.rec?.options?.atomStyle);
  }
  async function open(mode){
    if(mode==='current')return fromCurrent();
    if(!api.structureSources)return toast('请在桌面版选择本机结构。');
    const result=StudioRemote.active()?await StudioRemote.structures(mode):await api.structureSources(mode);
    if(!result)return;
    const {files,warnings}=result;
    if(!files.length)return modal('未找到结构','请选择包含 LAMMPS DATA、XYZ、CIF、PDB 或 POSCAR 的目录。'+warning(warnings),[['取消'],['选择结构文件',()=>later(()=>open('file')),true]]);
    const load=async rec=>parseFile(await StudioRemote.getStructure(rec));
    if(files.length===1&&!warnings.length)return load(files[0]);
    const choices=files.map((rec,i)=>({value:String(i),label:(rec.label||rec.name)+'　·　'+rec.format.toUpperCase()}));
    modal('选择起始结构','<div class="ss-pick">'+choose('source','找到 '+files.length+' 份结构',[{value:'',label:'请选择文件'},...choices],'')+'</div>'+
      warning(warnings)+'<p class="note">此入口从坐标建立新草稿。查看已完成的计算请使用「打开 → 识别计算目录」。</p>',
      [['取消'],['核对结构',async()=>{
        const input=get('source');if(!input.reportValidity())return false;
        const file=await StudioRemote.getStructure(files[+input.value]);
        if(input.isConnected&&$('dialog').open)await parseFile(file);
        return false;
      },true]]);
  }
  return open;
})();
