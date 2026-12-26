// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('../domain/appearance222.js');

test('Flagship themes precede all 15 classic palettes',()=>{
  const keys=Object.keys(T.presets);
  assert.equal(keys.length,17);
  assert.deepEqual(keys.slice(0,2),T.flagship);
  assert.equal(T.normalize().theme,'night');
  assert.equal(T.normalize({theme:'orbit'}).theme,'orbit');
  for(const id of ['night','day','orbit','iris','graphite','nord','mocha','fir','coal','abyss','amber','nebula','frostlight','silver','mint','lilac','cream']){
    assert.ok(keys.includes(id),'Missing preset '+id);
    assert.equal(T.presets[id].length,10);
  }
  for(const light of ['day','frostlight','silver','mint','lilac','cream']){
    const r=T.resolve(T.normalize({theme:light}));
    assert.equal(r.pale,true,light+' must be classified as light');
    assert.ok(T.contrast(r.colors.ink,r.colors.dock)>=7,light+' text contrast too low');
  }
});

test('User themes sanitize inputs, compute automatic ink, clamp glass sliders and round-trip selection',()=>{
  const norm=T.normalize({
    theme:'user-bad',
    accent:'not-hex',
    finish:'invalid',
    users:[
      {id:'user-custom1',name:'  自定义玻璃  ',bg:'#1a2433',panel:'#223045',accent:'#67d4ff',alpha:120,blur:-5,power:40},
      {id:'user-custom1',name:'Duplicate id',bg:'#000000',panel:'#111111',accent:'#ffffff'},
      {id:'bad-id',name:'Rejected',bg:'#000000',panel:'#111111',accent:'#ffffff'},
      {id:'user-invalid',name:'Bad hex',bg:'#zzz',panel:'#111111',accent:'#ffffff'}
    ]
  });
  assert.equal(norm.theme,'night');
  assert.equal(norm.accent,'');
  assert.equal(norm.finish,'glass');
  assert.equal(norm.users.length,1);
  assert.equal(norm.users[0].name,'自定义玻璃');
  assert.equal(norm.users[0].alpha,100);
  assert.equal(norm.users[0].blur,0);
  assert.equal(norm.users[0].power,40);

  const selected=T.select(norm,'user-custom1');
  const resolved=T.resolve(selected);
  assert.equal(resolved.name,'自定义玻璃');
  assert.equal(resolved.pale,false);
  assert.equal(resolved.colors.accent,'#67d4ff');
  assert.ok(T.contrast(resolved.colors.ink,resolved.colors.dock)>=7);

  const d=T.draft(norm);
  assert.equal(d.id,'user-preview');
  assert.equal(d.finish,'glass');
  assert.equal(d.alpha,90);
  assert.equal(d.blur,18);
  assert.equal(d.power,80);
});
