'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'..','.build','assistant');
fs.mkdirSync(dir,{recursive:true});
const stub=path.join(__dirname,'cli-stub.cjs');
const alias={
  'pi-shell-utils':path.join(__dirname,'node_modules/@earendil-works/pi-coding-agent/dist/utils/shell.js'),
  'pi-path-utils':path.join(__dirname,'node_modules/@earendil-works/pi-coding-agent/dist/core/tools/path-utils.js'),
  'pi-coding-tools':path.join(__dirname,'node_modules/@earendil-works/pi-coding-agent/dist/core/tools/index.js'),
  '@silvia-odwyer/photon-node':stub
};
const result=require('esbuild').buildSync({absWorkingDir:__dirname,entryPoints:['runtime.mjs'],
  bundle:true,platform:'node',target:'node22',format:'cjs',minify:true,metafile:true,legalComments:'inline',
  alias,banner:{js:'var __studioMetaUrl=require("node:url").pathToFileURL(__filename).href;'},define:{'import.meta.url':'__studioMetaUrl'},outfile:path.join(dir,'agent-runtime.cjs')});
const sshBundle=require('esbuild').buildSync({absWorkingDir:__dirname,entryPoints:['node_modules/ssh2/lib/client.js'],
  bundle:true,platform:'node',target:'node22',format:'cjs',minify:true,metafile:true,legalComments:'inline',
  external:['cpu-features','*.node'],outfile:path.join(dir,'ssh-runtime.cjs')});
const packages=new Set();
for(const file of Object.keys({...result.metafile.inputs,...sshBundle.metafile.inputs})){
  if(!file.startsWith('node_modules/'))continue;
  const parts=file.split('/');
  packages.add(parts.slice(0,parts[1].startsWith('@')?3:2).join('/'));
}
const licenses=['Studio · Pi Agent Core, Pi Coding Agent, AI SDK, SSH2 and bundled dependencies\nhttps://github.com/vercel/ai\nBundled with esbuild for the Electron main process.'];
for(const pkg of [...packages].sort()){
  const root=path.join(__dirname,pkg),m=require(path.join(root,'package.json'));
  const file=fs.readdirSync(root).find(x=>/^licen[cs]e(?:\.(md|txt))?$/i.test(x));
  licenses.push(m.name+' '+m.version+' · '+(m.license||m.licenses?.[0]?.type||'see license')+'\n'+(file?fs.readFileSync(path.join(root,file),'utf8'):m.name.startsWith('@ai-sdk/')?'Copyright Vercel, Inc. Licensed under the Apache License, Version 2.0.':m.repository?.url||''));
}
licenses.push('Pi Agent Core, Pi Coding Agent, Pi AI and Pi Schema\nhttps://github.com/earendil-works/pi\n'+fs.readFileSync(path.join(__dirname,'Pi-MIT.txt'),'utf8'));
const apache=path.join(__dirname,'Apache-2.0.txt');
if(fs.existsSync(apache))licenses.push(fs.readFileSync(apache,'utf8'));
fs.writeFileSync(path.join(dir,'AI-SDK-LICENSES.txt'),licenses.join('\n\n---------------------\n\n')+'\n');
console.log('Studio agent SDK ready · '+packages.size+' bundled packages');
