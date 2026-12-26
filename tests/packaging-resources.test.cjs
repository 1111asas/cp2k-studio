'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {required,htmlResources}=require('../packaging/app-resources.cjs');

test('Staged resources and local references in every app page exist in the source tree',()=>{
  const root=path.resolve(__dirname,'..');
  const generated=new Set(['ssh-runtime.cjs','agent-runtime.cjs']);
  const sources=required.filter(name=>!generated.has(name));
  const files=new Set([...sources,...htmlResources(root)]);
  const missing=[...files].filter(name=>!fs.statSync(path.join(root,name),{throwIfNoEntry:false})?.isFile());
  assert.deepEqual(missing,[]);
});
