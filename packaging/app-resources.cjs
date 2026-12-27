'use strict';
const fs=require('node:fs'),path=require('node:path');

const required=[
  'CHANGELOG.md','agent-runtime.cjs','agents.cjs','ai.cjs','analysis22.cjs',
  'app/analysis22.js','app/analysis22.trajectory.js','app/analysis22.worker.js','app/appearance.js',
  'app/assistant.js','app/assistant21.css','app/assistant21.js','app/automation21.js','app/boot.js',
  'app/chat-history.js','app/eclipse.js','app/flow22.worker.js','app/graphics.js','app/index.html',
  'app/input-preview.js','app/input-preview.worker.js','app/inspection221.html','app/inspection221.js',
  'app/material-lab.css','app/material-lab.js','app/mention-menu.css','app/mention-menu.js',
  'app/modeling21.css','app/modeling21.js','app/modeling21.worker.js','app/monitor.worker.js',
  'app/panes221.css','app/panes221.js','app/performance.js','app/remote.css','app/remote.js',
  'app/render-export.css','app/render-export.js','app/science21.css','app/science21.js','app/statusbar.js',
  'app/studio22.css','app/studio22.js','app/terminal-dock.css','app/terminal-dock.js','app/terminal.html',
  'app/terminal.js','app/update21.js','app/v3-analysis.css','app/v3-assistant.css','app/v3-base.css',
  'app/v3-dialogs.css','app/v3-jobs.css','app/v3-layers.css','app/v3-modeling.css','app/v3-pages.css',
  'app/v3-settings.css','app/v3-shell.css','app/v3-tokens.css','app/v3-watch.css','app/v3-windows.css',
  'app/v3-workflow.css','app/viewers.ps1','app/watch-board.js','app/watch-views.js','app/watch-window.html',
  'app/watch-window.js','app/workbench20.js','app/workspace21.css','app/workspace21.js',
  'assets/MP4-MUXER-LICENSE.txt','assets/mark.ico','assets/roboto-latin-wght-normal.woff2',
  'automation-api.cjs','automation-host.cjs','checks22.cjs','codex-agent.cjs','detected-files.cjs',
  'discover-linux.cjs','discover-windows.cjs','discovery.cjs',
  'domain/appearance222.js','domain/bundled.xml.gz','domain/commands20.js','domain/diagnostics.js',
  'domain/inputs.js','domain/model22.py','domain/modeling21.js','domain/monitor.js','domain/sample.json',
  'domain/science21.js','domain/workflow21.js',
  'engine.cjs','folder.cjs','history-store.cjs','hosted22.cjs','launch22.cjs','live-trajectory.cjs',
  'main.cjs','mcp-stdio.cjs','model22.cjs','package.json','preflight.cjs','preload.cjs','projects22.cjs',
  'remote-files.cjs','remote-jobs.cjs','remote.cjs','script-host.cjs','ssh-connection.cjs','ssh-runtime.cjs',
  'structure-folder.cjs','terminal-preload.cjs','terminal.cjs','updates.cjs',
  'viewer/sample.xyz','viewer/viewer.js',
  'viewers.cjs','worker.cjs',
];

// Include the page itself as well as resources before and after dashboard bundling.
function* htmlResources(root){
  for(const file of fs.readdirSync(path.join(root,'app'),{recursive:true})){
    if(!file.endsWith('.html'))continue;
    const page='app/'+file.replaceAll('\\','/');
    yield page;
    const html=fs.readFileSync(path.join(root,page),'utf8');
    for(const [,url] of html.matchAll(/\s(?:src|href)\s*=\s*["']([^"']+)["']/gi)){
      if(/^(?:[a-z]+:|\/\/|#)/i.test(url))continue;
      const local=decodeURIComponent(url.split(/[?#]/,1)[0]);
      yield path.posix.resolve('/',path.posix.dirname(page),local).slice(1);
    }
  }
}
module.exports={required,htmlResources};
