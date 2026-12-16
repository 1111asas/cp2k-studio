'use strict';
(() => {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const pulse=new WeakMap();
  // Observe native activation, including Enter and Space. Never synthesize a click,
  // capture the pointer, or wait for motion before running a command.
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('button:enabled:not([aria-disabled="true"])');
    if(!button || reduced.matches)return;
    pulse.get(button)?.cancel();
    const effect=button.animate([
      {scale:'var(--press-size)',translate:'0 1px',boxShadow:'inset 0 0 0 1px color-mix(in srgb,var(--accent,#d2f99c) 55%,transparent)',easing:'cubic-bezier(.2,.65,.32,1)'},
      {scale:'var(--rebound-size)',translate:'0 -.45px',offset:.42,easing:'ease-in-out'},
      {scale:'1',translate:'0 0'}
    ],{duration:210,id:'button-release'});
    pulse.set(button,effect);
  },true);
})();
