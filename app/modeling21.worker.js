// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
importScripts('../domain/imports.js','../domain/inputs.js','../domain/structure-input.js','../domain/structure-setup.js','../domain/modeling21.js');
self.onmessage=({data:{op,args,model}})=>{
  try{
    const api=self.CPModeling21;
    if(op==='check')return self.postMessage({result:api.check(model,args)});
    if(op==='export')return self.postMessage({result:api.serialize(model,args)});
    if(op==='import')return self.postMessage(api.parse(args));
    if(op==='edit')return self.postMessage({model:api.edit(model,args)});
    throw Error('未知的后台建模操作。');
  }catch(e){self.postMessage({error:e.message});}
};

