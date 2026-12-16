'use strict';
// Run this file with the development Electron executable. Load the actual ASAR in a separate profile.
const {app}=require('electron'),path=require('node:path'),os=require('node:os'),fs=require('node:fs');
const pkg=require('../package.json'),wanted=pkg.version+pkg.versionSuffix;
const build=path.resolve(__dirname,'../.build');
const candidates=fs.readdirSync(build).filter(n=>/^pack-[a-f0-9]{12}$/.test(n)).map(n=>path.join(build,n))
  .filter(d=>fs.existsSync(path.join(d,'manifest.json'))&&require(path.join(d,'manifest.json')).displayVersion===wanted)
  .sort((a,b)=>fs.statSync(path.join(b,'manifest.json')).mtimeMs-fs.statSync(path.join(a,'manifest.json')).mtimeMs);
if(!candidates.length)throw Error('Build a candidate first.');
const resources=path.join(candidates[0],'payload/resources');
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'cp2k-studio-archive-')));
Object.defineProperty(app,'isPackaged',{value:true});
Object.defineProperty(process,'resourcesPath',{value:resources});
app.once('browser-window-created',(_,win)=>{
  win.show=()=>{};
  win.webContents.once('did-finish-load',async()=>{
    try{await require('./ui.cjs')(win,app);}catch(e){console.error(e);app.exit(1);}
  });
});
setTimeout(()=>{console.error('Packaged UI test timeout');app.exit(1);},100000);
require(path.join(resources,'app.asar/main.cjs'));
