const test=require('node:test'),assert=require('node:assert/strict');
const {candidate,latest,cmp,parseRelease,fetchRelease,registerUpdates,releaseUrl}=require('../updates.cjs');
const pkg=require('../package.json');
const file=(v,kind='Setup.exe')=>pkg.productName.replaceAll(' ','-')+'-'+v+pkg.versionSuffix+'-'+kind;
test('update channel compares release components, never installs across editions',()=>{
  assert.ok(cmp('2.10.0','2.9.9')>0);
  assert.equal(candidate(file('2.2.0')),'2.2.0');
  for(const f of ['other.exe',file('9.1.0').replace(pkg.versionSuffix,'-ui-other'),file('2.3.0','random.zip'),file('1.5.x')])assert.equal(candidate(f),undefined);
  assert.equal(latest([file('2.9.0'),file('2.10.0','Portable.zip')],'2.9.5').available,true);
  assert.equal(latest([file('2.9.0')],'2.10.0').available,false);
  assert.throws(()=>parseRelease({draft:true,assets:[]}));
  assert.equal(parseRelease({assets:[{name:file('2.10.0')}],body:'notes'}).notes,'notes');
});

test('public update channel retries once and allows direct release-page fallback',async()=>{
  let calls=0;
  const info=await fetchRelease(async()=>{
    calls++;
    if(calls===1)throw Error('temporary timeout');
    return {ok:true,json:async()=>({assets:[{name:file('2.10.0')}],body:'ok'})};
  });
  assert.equal(calls,2);
  assert.equal(info.available,true);
  const handlers={};let opened='';
  registerUpdates({
    handler:(ch,fn)=>{handlers[ch]=fn;},
    net:{fetch:async()=>{throw Error('offline');}},
    shell:{openExternal:url=>{opened=url;return true;}}
  });
  await handlers.updates('open');
  assert.equal(opened,releaseUrl);
});
