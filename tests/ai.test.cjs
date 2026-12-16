'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('node:http');
const AI=require('../ai.cjs');
const safe={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from('encrypted:'+[...s].reverse().join('')),decryptString:b=>[...b.toString().slice(10)].reverse().join('')};
const profile=(extra={})=>({name:'Provider',protocol:'openai-compatible',base_url:'https://example.invalid/v1',model:'lab',api_key:'test-secret',...extra});
test('single and multi-service JSON import, protocol aliases and redacted export',()=>{
  const single=AI.importConfig(profile()).profiles[0];
  assert.equal(single.protocol,'chat');assert.equal(single.apiKey,'test-secret');
  assert.equal(AI.endpoint(single).href,'https://example.invalid/v1/chat/completions');
  const cfg=AI.importConfig({active:'second',profiles:[profile(),profile({name:'second',protocol:'responses'})]});
  assert.equal(cfg.active,cfg.profiles[1].id);
  const out=AI.exportConfig(cfg);
  assert.equal(out.active,'second');assert.equal(out.profiles.length,2);assert.equal(out.profiles[0].protocol,'openai-compatible');
  assert.equal(out.profiles[0].api_key,'');assert.doesNotMatch(JSON.stringify(out),/test-secret|encrypted/);
  assert.equal(AI.endpoint(AI.provider({protocol:'ollama',url:'http://localhost:11434/api'})).pathname,'/api/chat');
  assert.throws(()=>AI.importConfig(profile({base_url:'https://user:password@example.invalid'})));
  assert.throws(()=>AI.importConfig(profile({base_url:'https://example.invalid/v1?api_key=bad'})));
  assert.throws(()=>AI.importConfig(profile({protocol:'bad'})));
});
test('credential migration, independent profiles, endpoint change, deletion and key removal',()=>{
  const prefs={ai:{protocol:'chat',model:'legacy-model',url:'https://example.invalid/v1'},secret:safe.encryptString('previous').toString('base64')};
  const orig=AI.publicProfiles(prefs);assert.equal(orig.ai.id,'legacy');assert.ok(orig.hasKey);assert.doesNotMatch(JSON.stringify(orig),/secret|encrypted/);
  const next=AI.importConfig(profile()).profiles[0];
  AI.updateProfiles(prefs,{aiProfiles:[...orig.aiProfiles,next],ai:next},safe);
  assert.doesNotMatch(JSON.stringify(prefs),/test-secret/);assert.equal(prefs.secret,undefined);
  assert.equal(AI.publicProfiles(prefs).ai.id,next.id);
  AI.updateProfiles(prefs,{activeAI:'legacy'},safe);
  assert.equal(AI.publicProfiles(prefs).ai.id,'legacy');
  assert.equal(safe.decryptString(Buffer.from(prefs.aiProfiles[1].secret,'base64')),'previous');
  assert.equal(safe.decryptString(Buffer.from(prefs.aiProfiles[2].secret,'base64')),'test-secret');
  const copy=AI.publicProfiles(prefs);
  copy.aiProfiles[1].url='https://changed.invalid';copy.aiProfiles[2].clearKey=true;
  AI.updateProfiles(prefs,copy,safe);assert.equal(prefs.aiProfiles.filter(a=>a.secret).length,0);
  AI.updateProfiles(prefs,{aiProfiles:[copy.aiProfiles[0]],activeAI:'local'},safe);
  assert.equal(prefs.aiProfiles.length,1);
  assert.throws(()=>AI.updateProfiles(prefs,{aiProfiles:[next],ai:next},{isEncryptionAvailable:()=>false}),/加密/);
});
test('four protocols use exactly the requested loopback mock endpoint and body',async t=>{
  const seen=[];
  const server=createServer((req,res)=>{
    const data=[];req.on('data',b=>data.push(b));req.on('end',()=>{
      seen.push({url:req.url,headers:req.headers,json:JSON.parse(Buffer.concat(data).toString())});
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({
        '/v1/chat/completions':{choices:[{message:{content:'chat'}}]},
        '/v1/responses':{output:[{content:[{text:'responses'}]}]},
        '/v1/messages':{content:[{text:'anthropic'}]},
        '/api/chat':{message:{content:'ollama'}}
      }[req.url]));
    });
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const base_url='http://127.0.0.1:'+server.address().port;
  const messages=[{role:'system',content:'system-message'},{role:'user',content:'hello'}];
  for(const protocol of ['chat','responses','anthropic','ollama']){
    const prefs={};const a=AI.importConfig(profile({protocol,base_url})).profiles[0];
    AI.updateProfiles(prefs,{ai:a,aiProfiles:[a]},safe);
    const params={messages,profileId:a.id,url:a.url,model:a.model,protocol};
    assert.equal(await AI.sendFromPrefs(prefs,safe,params),protocol);
    await assert.rejects(()=>AI.sendFromPrefs(prefs,safe,{...params,url:base_url+'/different'}),/档案/);
  }
  assert.equal(seen.length,4);assert.equal(seen[0].headers.authorization,'Bearer test-secret');
  assert.equal(seen[1].json.store,false);assert.deepEqual(seen[1].json.input,messages);
  assert.equal(seen[2].headers['x-api-key'],'test-secret');assert.equal(seen[2].json.system,'system-message');
  assert.deepEqual(seen[2].json.messages,messages.slice(1));assert.equal(seen[3].json.stream,false);
});

test('Codex profile uses installed CLI identity only, never imported service URLs, keys or paths',()=>{
  const {profiles}=AI.importConfig({name:'本机 Codex',protocol:'codex',url:'https://example.invalid',api_key:'example-key',executable:'injected.exe'});
  const prefs={};AI.updateProfiles(prefs,{aiProfiles:profiles,activeAI:profiles[0].id},safe);
  assert.equal(prefs.ai.protocol,'codex');assert.equal(prefs.ai.model,'');assert.equal(prefs.ai.url,'');
  assert.doesNotMatch(JSON.stringify(prefs),/example-key|injected|secret|example.invalid/);
});
