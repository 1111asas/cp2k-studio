'use strict';
// Pack ordered classic scripts and styles locally, keeping separate source files for workers.
const fs=require('node:fs'),path=require('node:path');
module.exports=function bundle(root){
  const dir=path.join(root,'app'),file=path.join(dir,'index.html');
  let html=fs.readFileSync(file,'utf8');
  for(const [ext,re] of [['css',/<link rel="stylesheet" href="([^"]+)">/g],['js',/<script src="([^"]+)"><\/script>/g]]){
    let blocks=[],name='studio-shell.'+ext;
    function write(){
      if(ext==='js')blocks.unshift("'use strict';\n");
      fs.writeFileSync(path.join(dir,name),blocks.join(ext==='js'?';\n':'\n'));
    }
    html=html.replace(re,(_,src)=>{
      if(src==='remote.js'){write();blocks=[];name='studio-workspace.js';}
      const text=fs.readFileSync(path.join(dir,src),'utf8');
      blocks.push('/* '+src+' */\n'+text+'\n');
      if(blocks.length>1)return '';
      return ext==='js'?'<script src="'+name+'"></script>':'<link rel="stylesheet" href="'+name+'">';
    });
    write();
  }
  fs.writeFileSync(file,html);
};
