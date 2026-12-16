'use strict';
const path=require('node:path'),fs=require('node:fs'),{execFile,spawn}=require('node:child_process');
const exec=require('node:util').promisify(execFile);
async function locate(){
  const found={vmd:[],ovito:[]};
  const lookup=fs.readFileSync(path.join(__dirname,'app/viewers.ps1'),'utf8');
  const root=process.env.SystemRoot||process.env.windir;
  const engine=root?path.join(root,'System32','WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
  const result=await exec(engine,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(lookup,'utf16le').toString('base64')],{windowsHide:true,timeout:15000,encoding:'utf8'});
  for(const file of JSON.parse(result.stdout.trim()||'[]')){
    const name=path.win32.parse(file).name.toLowerCase();
    if(Object.hasOwn(found,name))found[name].push(file);
  }
  return found;
}
function launchPlan(exe,key,file,script,compat=true){
  const cwd=path.win32.dirname(exe),env={...process.env};
  const args=key==='vmd'?['-nt','-e',script.replaceAll('\\','/')]:[file];
  if(key==='vmd'){
    env.VMDDIR=cwd;
    env.CP2K_VISUAL_FILE=file.replaceAll('\\','/');
    if(compat){env.VMDNOCUDA='1';env.VMDSIMPLEGRAPHICS='1';}
  }
  return {exe,args,options:{env,cwd,windowsHide:false,detached:true,stdio:'ignore'}};
}
function registerViewers({handler,getPrefs,resources,root,bundled,choose,types,getWindow}){
  let scan;
  const detect=()=>scan||=(locate().finally(()=>{scan=null;}));
  handler('findViewers',detect);
  handler('external',async(key,file)=>{
    if(!['vmd','ovito'].includes(key))throw Error('选择 VMD 或 OVITO。');
    const prefs=getPrefs();
    let exe=prefs[key];
    if(!exe||!fs.existsSync(exe)){
      const choices=(await detect())[key];
      if(choices.length!==1)return {missing:true,choices};
      exe=choices[0];
    }
    if(!/\.exe$/i.test(exe)||!fs.statSync(exe).isFile())throw Error('请检查外部程序路径。');
    if(file==='sample')file=bundled?path.join(resources,'example','sample.xyz'):path.join(root,'viewer','sample.xyz');
    if(!file)file=await choose('visual');
    if(!file)return null;
    const ext=path.extname(file).slice(1).toLowerCase();
    if(!fs.existsSync(file)||!fs.statSync(file).isFile()||(!types.includes(ext)&&!['extxyz','poscar','lmp','lammps','data'].includes(ext)&&!/^(POSCAR|CONTCAR)$/i.test(path.basename(file))))
      throw Error('请选择支持的结构或轨迹文件。');
    const plan=launchPlan(exe,key,file,path.join(bundled?resources:root,'open-vmd.tcl'),prefs.vmdCompatibility!==false);
    const child=spawn(exe,plan.args,plan.options);
    await new Promise((res,rej)=>{child.once('error',rej);child.once('spawn',res);});
    child.once('exit',code=>{
      const win=getWindow();
      if(code&&!win?.isDestroyed())win?.webContents.send('workspace-message',{type:'viewer-exit',key,code});
    });
    child.unref();return {exe};
  });
}
module.exports={locate,launchPlan,registerViewers};
