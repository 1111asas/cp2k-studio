// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
importScripts('../domain/imports.js','../domain/inputs.js','../domain/structure-input.js','../domain/structure-setup.js','../domain/modeling21.js');
self.onmessage=async({data:{op,args,model}})=>{
  try{
    const api=self.CPModeling21;
    if(op==='series')return self.postMessage(await scanRules(args));
    if(op==='rules')return self.postMessage({ids:api.selectRule(model,args.rule)});
    if(op==='candidates')return self.postMessage({rows:api.candidateModels(model,args)});
    if(op==='fill')return self.postMessage(api.fillMixture(model,args));
    if(op==='draft')return self.postMessage({result:api.draft(model,args)});
    if(op==='batch')return self.postMessage({rows:args.models.map(model=>({name:model.name,model,text:api.draft(model,{runType:args.runType}).text}))});
    if(op==='check')return self.postMessage({result:api.check(model,args)});
    if(op==='export')return self.postMessage({result:api.serialize(model,args)});
    if(op==='import')return self.postMessage(api.parse(args));
    if(op==='edit')return self.postMessage({model:api.edit(model,args)});
    throw Error('未知的后台建模操作。');
  }catch(e){self.postMessage({error:e.message});}
};


// Indexed files send one frame at a time. Retain bounded count summaries and membership changes.
async function scanRules(o){
  const M=self.CPModeling21;
  self.window=self;importScripts('../viewer/viewer.js');
  const parsed=o.indexed?null:self.MoleculeViewer.parseXYZ(o.raw);
  let ready;
  const oneFrame=i=>new Promise(resolve=>{ready=resolve;self.postMessage({frame:i});});
  self.onmessage=event=>{const accept=ready;ready=null;accept?.(event.data.frameText);};
  let low=null,high=null,prior=null,samples=0,changed=0,lastProgress=0,offset=o.offset||0;
  const points=[],members=[];
  for(let index=o.first-1;index<o.last;index+=o.stride){
    const data=o.indexed?self.CPData.read(await oneFrame(index),{name:o.name,typeMap:o.typeMap}):null;
    const frame=o.indexed?self.MoleculeViewer.parseXYZ(data.xyz):parsed;
    const coords=frame.frames[o.indexed?0:index];
    if(!coords||frame.symbols.length!==o.atoms.length||frame.symbols.some((s,i)=>s!==o.atoms[i].element))throw Error('第 '+(index+1)+' 帧编号或元素顺序变化，请分段处理。');
    const cell=(o.manualCell?o.cell:data?.vectors||o.frameVectors?.[index])||o.cell;
    if((o.requiresCells||o.frameVectors)&&!o.manualCell&&!data?.vectors&&!o.frameVectors?.[index])throw Error('第 '+(index+1)+' 帧缺少对应晶胞。');
    const atoms=o.atoms.map((a,i)=>({...a,x:coords[i*3],y:coords[i*3+1],z:coords[i*3+2]}));
    const ids=M.selectRule({atoms,cell,periodic:o.periodic},o.rule);
    const count=ids.length,point={frame:index+1,step:o.steps?.[index]??null,count};
    if(!low||count<low.count)low=point;
    if(!high||count>high.count)high=point;
    if(prior&&(prior.length!==ids.length||prior.some((id,i)=>id!==ids[i]))){
      changed++;
      if(members.length<50)members.push({...point,indices:ids.slice(0,40),truncated:ids.length>40});
    }
    if(samples>=offset&&points.length<o.limit)points.push(point);
    prior=ids;samples++;
    if(Date.now()-lastProgress>100){lastProgress=Date.now();self.postMessage({progress:samples});}
  }
  return {points,samples,minimum:low,maximum:high,changes:changed,firstChanges:members,hasMore:offset+points.length<samples};
}
