'use strict';

// Share the active viewer with the project, analysis and detached views. The
// preview is a small render of the same camera, not a crop of the workbench.
function mountRenderExport(){
  function open({paper=false,alpha=false,requestedWidth}={}){
    const viewer=window.modelViewer();
    if(!viewer?.getScene())return toast('请先载入结构或轨迹。');
    if(page==='project')pausePreview();
    if(viewer===view&&player!==null)pause();
    const viewport=viewer.getViewport();
    if(!viewport.width||!viewport.height)return toast('请先展开结构视图。');
    modal('导出结构图',`<section id="render-export">
      <div class="render-stage"><img id="render-preview" alt="当前结构的 PNG 预览" draggable="false"></div>
      <div class="render-controls">
        <div class="render-readout"><span>PNG</span><output id="render-resolution" aria-live="polite"></output></div>
        <label class="render-field"><span>图像尺寸</span>
          <select id="render-size">
            <option value="original">原图</option>
            <option value="1920">1920 px 宽</option>
            <option value="3840">3840 px 宽</option>
            <option value="custom">自定义宽度</option>
          </select>
        </label>
        <label class="render-field hide" id="render-custom"><span>宽度 / px</span>
          <input id="render-width" type="number" min="1" max="16384" step="1" required value="${viewport.pixelWidth}" aria-describedby="render-validation">
        </label>
        <label class="render-check"><input id="render-paper" type="checkbox">论文白底</label>
        <label class="render-check"><input id="render-transparent" type="checkbox">透明背景</label>
        <div id="render-validation" role="status"></div>
      </div>
    </section>`,[['取消'],['保存 PNG',save,true]]);
    const root=$('render-export'),dlg=$('dialog'),size=$('render-size'),width=$('render-width');
    const transparent=$('render-transparent'),image=$('render-preview'),validation=$('render-validation');
    const white=$('render-paper');
    const surface=()=>white.checked?{background:'#ffffff',clean:true,labels:false,box:false,trails:false}:{transparent:transparent.checked};
    const submit=$('dialog-actions').querySelector('.primary');submit.id='render-save';
    const caption=({width:w,height:h})=>w+' × '+h+' px';
    let lastPreview='',lastReadout='',busy=false;
    function dimensions(){
      if(size.value==='custom'&&!width.checkValidity())throw Error('宽度须为 1 至 16384 的整数。');
      const requested=size.value==='custom'?width.valueAsNumber:size.value==='original'?undefined:Number(size.value);
      return viewer.getExportSize(requested);
    }
    function update(){
      if(!root.isConnected||!dlg.open||busy)return;
      show($('render-custom'),size.value==='custom');
      const dims=viewer.getViewport();
      const frame=viewer===view?currentFrame:previewFrame;
      const key=[frame,dims.pixelWidth,dims.pixelHeight,transparent.checked,white.checked,viewer.getMaterial()].join('/');
      const readout=[key,size.value,width.value].join('/');
      if(readout===lastReadout)return;
      lastReadout=readout;
      try{
        if(key!==lastPreview){
          const w=Math.max(1,Math.min(dims.pixelWidth,840,Math.round(720*dims.width/dims.height)));
          image.src=viewer.toDataURL({width:w,...surface()});
          root.classList.toggle('alpha',transparent.checked);
          lastPreview=key;
        }
        $('render-resolution').textContent=caption(dimensions());
        validation.textContent='';submit.disabled=false;
      }catch(e){
        $('render-resolution').textContent='—';validation.textContent=displayError(e);submit.disabled=true;
      }
    }
    async function save(){
      // Monitoring may follow new frames while the regular player is paused.
      // Re-evaluate the live viewport before rendering at the requested size.
      if(window.modelViewer()!==viewer||!viewer.getScene())throw Error('当前结构已切换，请重新打开导出。');
      const dims=dimensions();
      busy=true;
      try{
        const url=viewer.toDataURL({width:dims.width,...surface()});
        if(!url.startsWith('data:image/png;base64,'))throw Error('图像生成失败，请减小导出宽度。');
        if(!await api.snapshot(url))return false;
        toast('已保存 PNG · '+caption(dims));
      }finally{busy=false;}
    }
    size.onchange=()=>{update();if(size.value==='custom'){width.focus();width.select();}};
    width.oninput=update;
    transparent.onchange=()=>{if(transparent.checked)white.checked=false;update();};
    white.onchange=()=>{
      if(white.checked){transparent.checked=false;size.value='3840';}
      update();
    };
    for(const option of size.options){
      if(option.value==='custom')continue;
      try{viewer.getExportSize(option.value==='original'?undefined:Number(option.value));}
      catch(e){option.disabled=true;option.title=displayError(e);}
    }
    if(paper){white.checked=true;size.value='3840';}
    if(alpha)transparent.checked=true;
    if(requestedWidth!==undefined){
      size.value=[1920,3840].includes(requestedWidth)?String(requestedWidth):'custom';
      width.value=String(requestedWidth);
    }
    if(size.selectedOptions[0]?.disabled)size.value='custom';
    update();
    // Resize and live frame changes are infrequent. Avoid re-encoding while
    // the viewport, frame and surface stay unchanged.
    const refresh=setInterval(()=>{
      if(!root.isConnected||!dlg.open){clearInterval(refresh);return;}
      update();
    },400);
    dlg.addEventListener('close',()=>clearInterval(refresh),{once:true});
  }
  window.openRenderExport=open;
  on('save-image',open);
  on('demo-export',open);
}
