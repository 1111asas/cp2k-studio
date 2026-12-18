'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const CPWorkflow=require('./workflow21.js');
const {tools}=require('../mcp-stdio.cjs');

test('workflow21 translates common parameter keys and formats/reads fields',()=>{
  assert.equal(CPWorkflow.title('runType'),'计算类型');
  assert.equal(CPWorkflow.title('indices'),'原子编号');
  assert.equal(CPWorkflow.formatField({type:'array',items:{type:'integer'}},[1,2,3]),'1, 2, 3');
  assert.deepEqual(CPWorkflow.readField({type:'array',items:{type:'integer'}},'1, 4 7','indices'),[1,4,7]);
  assert.equal(CPWorkflow.readField({type:'boolean'},'true','apply'),true);
  assert.equal(CPWorkflow.readField({type:'number'},'{{variable}}','degrees'),'{{variable}}');
  assert.throws(()=>CPWorkflow.readField({type:'integer',minimum:1},'0','frame'));
});

test('workflow21 validates catalog rules and resumes cleanly from failed checkpoint',async()=>{
  assert.throws(()=>CPWorkflow.prepare([{name:'studio_workflow_run',args:{}}],tools));
  assert.throws(()=>CPWorkflow.prepare([{name:'studio_frame',args:{}}],tools));
  const steps=CPWorkflow.prepare([
    {id:'s1',name:'studio_inspect',args:{}},
    {id:'s2',name:'studio_structure_check',args:{indices:[1,2]}}
  ],tools);
  const checkpoint={next:0,data:Object.create(null),states:Object.create(null)};
  let calls=0;
  await assert.rejects(()=>CPWorkflow.execute(steps,async(name)=>{
    calls++;
    if(name==='studio_structure_check')throw Error('temporary error');
    return {ok:true};
  },{checkpoint,canRetry:name=>name!=='studio_launch'}));
  assert.equal(calls,2);
  assert.equal(checkpoint.next,1);
  assert.equal(checkpoint.retrySafe,true);
  const out=await CPWorkflow.execute(steps,async(name,args)=>{
    calls++;
    return {name,args};
  },{checkpoint,canRetry:name=>name!=='studio_launch'});
  assert.equal(calls,3);
  assert.equal(out.s2.name,'studio_structure_check');
});
