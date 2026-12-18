// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

function loadGate(){
  const src=fs.readFileSync(require.resolve('../app/workspace.js'),'utf8');
  const m=src.match(/const StudioRenderGate=[\s\S]*?\}\)\(\);/);
  assert.ok(m,'StudioRenderGate definition must exist in app/workspace.js');
  const listeners={};
  let dispatches=0;
  const document={
    visibilityState:'visible',
    hidden:false,
    addEventListener(name,fn){(listeners[name]=listeners[name]||[]).push(fn);}
  };
  const window={
    requestAnimationFrame:fn=>{setTimeout(fn,0);return 1;},
    dispatchEvent(e){if(e?.type==='resize')dispatches++;}
  };
  class Event{constructor(type){this.type=type;}}
  const scope={window,document,Event,console,setTimeout,Map};
  vm.runInNewContext(m[0]+';this.__gate=StudioRenderGate;',scope);
  return {gate:scope.__gate,listeners,document,getDispatches:()=>dispatches};
}

test('StudioRenderGate coalesces hidden work and flushes once on restore',async()=>{
  const {gate,document,listeners,getDispatches}=loadGate();
  assert.equal(gate.blocked,false);
  assert.equal(gate.defer('k',()=>{}),false);
  gate.setHidden(true);
  assert.equal(gate.blocked,true);
  let calls=0;
  assert.equal(gate.defer('k',()=>{calls++;}),true);
  assert.equal(gate.defer('k',()=>{calls+=10;}),true);
  assert.equal(gate.inspect().pending,1);
  assert.equal(gate.inspect().skipped,2);
  gate.setHidden(false);
  assert.equal(gate.blocked,true); // still resuming until RAF+setTimeout flush
  await new Promise(r=>setTimeout(r,40));
  assert.equal(calls,10);
  assert.equal(gate.blocked,false);
  assert.equal(gate.inspect().flushes,1);
  assert.equal(gate.inspect().pending,0);
  assert.equal(getDispatches(),1);

  document.visibilityState='hidden';
  document.hidden=true;
  for(const fn of listeners.visibilitychange)fn();
  assert.equal(gate.inspect().hidden,true);
  gate.defer('m',()=>{calls+=2;});
  // Calling setHidden(false) twice must still flush cleanly once
  gate.setHidden(false);
  gate.setHidden(false);
  await new Promise(r=>setTimeout(r,40));
  assert.equal(calls,12);
  assert.equal(gate.inspect().flushes,2);
});
