'use strict';
(window.studio||window.watchBoard||window.consoleSession)?.onCompositing?.(mode=>{
  document.documentElement.dataset.compositing=mode;
  window.dispatchEvent(new Event('studio-compositing'));
});
