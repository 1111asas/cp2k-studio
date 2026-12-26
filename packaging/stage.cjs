'use strict';
// Copy only runtime files, isolating generated payloads from source, credentials and tests.
const fs=require('node:fs');
const p=require('node:path');
const asar=require('../.build/node_modules/@electron/asar');
const studio=p.resolve(__dirname,'..');
const build=p.join(studio,'.build');
const win=p.join(build,'win');
const {version,versionSuffix=''}=require('../package.json');
const displayVersion=version+versionSuffix;
const id=process.argv[2];
if(!/^pack-[0-9a-f]{12}$/.test(id)) throw new Error('Invalid staging name');
const dir=p.join(build,id);
const payload=p.join(dir,'payload'),source=p.join(dir,'application');
const copy=(from,to,filter=()=>true)=>fs.cpSync(from,to,{recursive:true,dereference:true,filter});
const requireFile=(file)=>{if(!fs.statSync(file).size)throw new Error('Missing required resource: '+file);};
(async function stage(){
  for(const file of ['electron.exe','resources/engine/bin/cp2k.ssmp','resources/engine/CP2K-LICENSE.txt','resources/engine/data/BASIS_SET','resources/engine/data/POTENTIAL',
                     'resources/engine/data/GTH_POTENTIALS','resources/engine/data/BASIS_MOLOPT','LICENSE','LICENSES.chromium.html'])requireFile(p.join(win,file));
  fs.mkdirSync(dir);
  fs.mkdirSync(payload);
  fs.mkdirSync(source);
  for(const name of fs.readdirSync(win)){
    if(name==='resources')continue;
    copy(p.join(win,name),p.join(payload,name==='electron.exe'?'CP2K Studio.exe':name));
  }
  copy(p.join(win,'resources','engine'),p.join(payload,'resources','engine'));
  const pty=p.join(build,'term','node_modules','node-pty'),native=p.join(payload,'resources','terminal','node-pty');
  for(const file of ['package.json','LICENSE','lib','prebuilds/win32-x64'])copy(p.join(pty,file),p.join(native,file),f=>!/(?:\.test\.js|\.map|\.pdb)$/.test(f));
  for(const license of ['XTERM-LICENSE.txt','FIT-LICENSE.txt'])copy(p.join(studio,'assets','terminal',license),p.join(payload,'resources','terminal',license));
  copy(p.join(studio,'open-vmd.tcl'),p.join(payload,'resources','open-vmd.tcl'));
  copy(p.join(studio,'viewer','sample.xyz'),p.join(payload,'resources','example','sample.xyz'));
  copy(p.join(studio,'AGENT_GUIDE.md'),p.join(payload,'MCP使用指南.md'));
  require('../agent-sdk/bundle.cjs');
  copy(p.join(build,'assistant','ssh-runtime.cjs'),p.join(source,'ssh-runtime.cjs'));
  copy(p.join(build,'assistant','agent-runtime.cjs'),p.join(source,'agent-runtime.cjs'));
  copy(p.join(build,'assistant','AI-SDK-LICENSES.txt'),p.join(payload,'AI-SDK-LICENSES.txt'));
  copy(p.join(studio,'agent-sdk','Pi-MIT.txt'),p.join(payload,'PI-AGENT-LICENSE.txt'));
  const notes=fs.readFileSync(p.join(studio,'CHANGELOG.md'),'utf8');
  if(!notes.split(/\r?\n/).some(line=>line.startsWith('## '+displayVersion+' ')))throw Error('Add a CHANGELOG.md entry for '+displayVersion+' before release.');
  fs.writeFileSync(p.join(source,'CHANGELOG.md'),notes);
  fs.writeFileSync(p.join(payload,'更新日志.md'),notes);
  const guide=fs.readFileSync(p.join(__dirname,'USER_GUIDE.txt'),'utf8').replaceAll('@VERSION@',displayVersion);
  fs.writeFileSync(p.join(payload,'使用说明.txt'),guide,'utf8');
  copy(p.join(studio,'assets','MP4-MUXER-LICENSE.txt'),p.join(payload,'MP4-MUXER-LICENSE.txt'));
  copy(p.join(studio,'assets','LUCIDE-LICENSE'),p.join(payload,'LUCIDE-LICENSE.txt'));
  copy(p.join(studio,'assets','ROBOTO-LICENSE.txt'),p.join(payload,'ROBOTO-LICENSE.txt'));
  copy(p.join(studio,'LICENSE'),p.join(payload,'STUDIO-LICENSE.txt'));
  copy(p.join(studio,'THIRD_PARTY.md'),p.join(payload,'THIRD_PARTY.md'));
  copy(p.join(studio,'examples'),p.join(payload,'examples'));
  for(const name of fs.readdirSync(studio)){
    if(/^(?:package\.json|[\w-]+\.(?:c?js|mjs))$/.test(name)&&!name.endsWith('.test.cjs'))
      copy(p.join(studio,name),p.join(source,name));
  }
  for(const folder of ['app','assets','domain','viewer']){
    copy(p.join(studio,folder),p.join(source,folder),f=>!['browser-data.js','folder.svg'].includes(p.basename(f))&&!/(?:^|\/)(?:[^/]*\.test\.[^/]+|[^/]*\.map|__pycache__|node_modules|tests|[.][^/]+)$/.test(f));
  }
  const archive=p.join(payload,'resources','app.asar');
  require('./dashboard-bundle.cjs')(source);
  await asar.createPackage(source,archive);
  const archived=new Set(asar.listPackage(archive).map(f=>f.replaceAll('\\','/')));
  for(const f of ['domain/appearance222.js','app/themes222.css','app/inspection221.html','app/inspection221.js','app/panes221.js','app/panes221.css','app/studio22.js','app/studio22.css','app/analysis22.js','app/analysis22.worker.js','app/analysis22.trajectory.js','app/flow22.worker.js','domain/model22.py','app/modeling21.worker.js','model22.cjs','launch22.cjs','projects22.cjs','checks22.cjs','hosted22.cjs','analysis22.cjs','package.json','CHANGELOG.md','ssh-runtime.cjs','ssh-connection.cjs','remote-files.cjs','remote.cjs','remote-jobs.cjs','app/remote.js','app/remote.css','agent-runtime.cjs','codex-agent.cjs','assets/MP4-MUXER-LICENSE.txt','app/workbench20.js','domain/commands20.js','app/appearance.css','app/appearance.js','app/orbit.css','app/orbit-parameters.css','app/eclipse.css','app/eclipse.js','app/eclipse-data.css','app/eclipse-panels.css','app/material-lab.js','app/material-lab.css','app/render-export.js','app/render-export.css','app/terminal-dock.js','app/terminal-dock.css','app/mention-menu.js','app/mention-menu.css','history-store.cjs','detected-files.cjs','domain/diagnostics.js','app/chat-history.js','app/assistant.js','structure-folder.cjs','preflight.cjs','live-trajectory.cjs','main.cjs','preload.cjs','worker.cjs','agents.cjs','mcp-stdio.cjs','terminal.cjs','terminal-preload.cjs','app/terminal.html','app/terminal.js','app/viewers.ps1','viewers.cjs','folder.cjs','engine.cjs','discovery.cjs','discover-linux.cjs','discover-windows.cjs','ai.cjs','app/index.html','assets/mark.ico','assets/roboto-latin-wght-normal.woff2','domain/inputs.js','domain/monitor.js','domain/sample.json','viewer/sample.xyz','viewer/viewer.js','automation-api.cjs','automation-host.cjs','script-host.cjs','updates.cjs','app/automation21.js','app/assistant21.js','app/assistant21.css','app/modeling21.js','app/modeling21.css','app/science21.js','app/science21.css','app/workspace21.js','app/workspace21.css','app/update21.js','domain/modeling21.js','domain/science21.js','domain/workflow21.js']){
    if(!archived.has('/'+f))throw new Error('Missing app resource '+f);
  }
  const html=fs.readFileSync(p.join(source,'app','index.html'),'utf8');
  for(const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)){
    if(/^(?:[a-z]+:|#)/i.test(match[1]))continue;
    const key=p.posix.normalize('/app/'+match[1]);
    if(!archived.has(key))throw new Error('Missing HTML resource '+key);
  }
  const paths=fs.readdirSync(payload,{recursive:true}).sort();
  const dirs=[],files=[],keys=new Set();
  for(const rel of paths){
    const name=rel.replaceAll('/','\\');
    if(/[\"$\r\n*?<>|:]/.test(name))throw new Error('Invalid NSIS path '+name);
    if(keys.has(name.toLowerCase()))throw new Error('Windows path collision '+name);
    keys.add(name.toLowerCase());
    if(fs.statSync(p.join(payload,rel)).isDirectory())dirs.push(name);
    else files.push(name);
  }
  // Never recursively delete an installation directory: preserve unrelated files.
  const deletions=files.map(f=>'Delete "$INSTDIR\\'+f+'"');
  for(const d of dirs.sort((a,b)=>b.length-a.length))deletions.push('RMDir "$INSTDIR\\'+d+'"');
  fs.writeFileSync(p.join(dir,'uninstall-files.nsh'),'\uFEFF'+deletions.join('\n')+'\n');
  const manifest={version,displayVersion,electron:fs.readFileSync(p.join(win,'version'),'utf8').trim(),files,archived:[...archived]};
  fs.writeFileSync(p.join(dir,'manifest.json'),JSON.stringify(manifest,null,2));
  console.log('Staged '+files.length+' Windows files and '+archived.size+' app resources in '+id+'.');
})().catch(e=>{console.error(e);process.exitCode=1;});
