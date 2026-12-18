const {test}=require('node:test'),assert=require('node:assert/strict');
const {tools,coreTools,validate,respond}=require('../mcp-stdio.cjs');
const {runScript}=require('../script-host.cjs');
const {access}=require('../automation-host.cjs');
const flow=require('../domain/workflow21.js');
test('native schemas, aliases, access boundaries and untrusted objects',()=>{
  assert.ok(tools.length>=55);
  assert.ok(coreTools.length>=18&&coreTools.length<=32);
  assert.ok(!coreTools.some(t=>t.name==='studio_execute'||t.name==='studio_file'));
  assert.equal(new Set(tools.map(t=>t.name)).size,tools.length);
  for(const t of tools)assert.ok(!t.inputSchema.properties.command);
  assert.throws(()=>validate('studio_status',{command:'@进度'}));
  assert.throws(()=>validate('studio_structure_create',{atoms:[{element:'Pt',x:'bad',y:2,z:3}]}));
  assert.throws(()=>validate('studio_call',{name:'studio_call',args:{}}));
  assert.throws(()=>validate('studio_input_set',JSON.parse('{"patch":{"__proto__":{"x":2}}}')));
  const alias=validate('studio_call',{name:'studio_execute',args:{language:'javascript',code:'return 12'}});
  assert.equal(access(alias.name,alias.args),'system');
  assert.equal(access('studio_structure_create',{}),'edit');
  assert.equal(access('studio_structure_get',{}),'read');
});
for(const language of ['python','javascript'])test('local '+language+' API round trip in child interpreter',async()=>{
  const code=language==='python'?'print(studio.call("studio_inspect",{})["value"])':'return (await studio.call("studio_inspect",{})).value';
  const r=await runScript({language,code},async name=>{assert.equal(name,'studio_inspect');return {value:3274};});
  assert.equal(+r.stdout.trim(),3274);assert.equal(r.exitCode,0);
});
test('workflow value binding, conditions and missing fields',async()=>{
  const steps=flow.prepare([{name:'studio_inspect',id:'x'},{name:'studio_frame',args:{frame:'{{variable}}'},values:[1,2,3],after:['x']},
    {name:'studio_view',args:{view:'input'},when:{path:'x.ok',equals:false}}],tools);
  const r=await flow.execute(steps,async(name,args)=>({ok:true,...args}));
  assert.deepEqual(r.step2.map(v=>v.frame),[1,2,3]);assert.equal(r.step3,undefined);
  assert.throws(()=>flow.resolve('{{bad.x}}',{}));
  assert.throws(()=>flow.prepare([{name:'studio_frame'}],tools));
  assert.throws(()=>flow.prepare([{name:'studio_workflow_run'}],tools));
});
test('workflow waits for the submitted job and stops on failure without a retry',async()=>{
  const s=flow.prepare([{name:'studio_launch'},{name:'studio_inspect'}],tools);let submits=0;
  await assert.rejects(flow.execute(s,async name=>{
    if(name==='studio_launch'){submits++;return {file:'id',submitted:true};}
    if(name==='studio_jobs')return [{file:'id',status:{state:'failed'}}];
    throw Error('must not continue');
  },{interval:1}),/failed/);
  assert.equal(submits,1);
});

test('tiered MCP tools/list returns core tools while studio_call reaches full catalog',async()=>{
  const list=await respond({jsonrpc:'2.0',id:1,method:'tools/list',params:{}},async()=>{});
  assert.equal(list.result.tools.length,coreTools.length);
  const res=validate('studio_call',{name:'studio_structure_check',args:{indices:[1,2]}});
  assert.equal(res.name,'studio_structure_check');
});
