'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm');
const path=require('node:path');
const fs=require('node:fs');
const Catalog=require('../domain/catalog.js');

test('CP2K aliases retain spelling and input order, blank rows and comments are excluded',()=>{
  const raw=['\uFEFF  h  6-31+G(d,p) ALT-H  # comment','  1',' 2 0 1 7 2 1',
    ' 1.92836d-02 1 0',' O\tDZVP-MOLOPT-GTH  DZVP-MOLOPT-GTH-q6 ! note',
    '   # Si GTH-PBE-q4',' H ALT-H 6-31G**','Si 0.2 2.2','XX NOPE','! Li OTHER',''].join('\r\n');
  assert.deepEqual(Catalog.index(raw),{H:['6-31+G(d,p)','ALT-H','6-31G**'],O:['DZVP-MOLOPT-GTH','DZVP-MOLOPT-GTH-q6']});
  assert.deepEqual(Catalog.index(''),{});
  assert.throws(()=>Catalog.index(null),/原始文本/);
});
test('browser UMD interface and Node interface agree',()=>{
  const context=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','domain','catalog.js'),'utf8'),context);
  const raw='Si GTH-PBE-q4 GTH-PBE\n 2 2\n';
  assert.deepEqual(JSON.parse(JSON.stringify(context.Catalog.index(raw))),Catalog.index(raw));
});
