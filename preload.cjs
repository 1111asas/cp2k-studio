const {contextBridge,ipcRenderer,webFrame}=require('electron');
const allowed=['init','config','themeBar','codexAvailable','benchmarkInput','loadSample','open','save','pick','check','launch','progress','watch','reveal','external','chat','cancelChat','importAI','exportAI','snapshot','recent','history','getPath','openPath','showFolder'];
allowed.push('chatHistory','releaseNotes','structureSources','resourcesInfo','preflight','watchTrajectory','findViewers','terminal','identifyFolder','agentStatus','agentConfigure','agentResult','agentAction','discover','attachLog','files','xyzFrame','readProject','saveProject','definition','popup','getWindow','dock','stop','newWorkspace','chooseLibrary','readLibrary');
allowed.push('board');
allowed.push('cleanWorkflow','modelCompute','analysisExport','portableProject','recoverJob','nativeRestart','terminalDock','remote','steerChat','automationPermissions','updates','workflowAction','automationCatalog','exportPNG','chooseDirectory');
contextBridge.exposeInMainWorld('studio',{
 onCompositing:fn=>{ipcRenderer.on('studio-compositing',(_,mode)=>fn(mode));ipcRenderer.send('studio-compositing');},
 timing:(key,at)=>ipcRenderer.send('studio-timing',key,at),
 onWake:fn=>ipcRenderer.on('studio-wake',()=>fn()),
 ...Object.fromEntries(allowed.map(method=>[method,(...params)=>ipcRenderer.invoke(method,...params)])),
 zoomLevel:()=>webFrame.getZoomFactor(),
 zoomUI:value=>{if(Number.isFinite(value)&&value>=.8&&value<=1.35&&Math.abs(webFrame.getZoomFactor()-value)>.001)webFrame.setZoomFactor(value);},
 dropped:files=>files.map(file=>require('electron').webUtils.getPathForFile(file)).filter(Boolean),
 broadcast:data=>ipcRenderer.send('workspace-message',data),
 listen:callback=>ipcRenderer.on('workspace-message',(_e,data)=>callback(data)),
 onBoard:callback=>ipcRenderer.on('board-update',(_e,data)=>callback(data))
});
