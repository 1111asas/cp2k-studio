'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const T=require('./timeline20.js'),Analysis=require('./analysis.js'),Science=require('./science20.js');
const {parse}=require('./commands20.js');
const {studioPlan}=require('../app/agent-tools.js');
const {validate,respond,tools}=require('../mcp-stdio.cjs');
const examples=[
  ['帮我画最后12帧的Na和Cl的RDF，和前12帧对比。',{op:'run',mode:'rdf',a:'Na',b:'Cl',compareFrames:12}],
  ['找到温度最高的一帧，在模型里显示出来。',{op:'hottest'}],
  ['把载体原子设置为灰色半透明，只突出显示配体和H₂。',{op:'style',group:'载体',color:'#959ba3',opacity:.28,focus:['配体','H2']}],
  ['将当前结构渲染成白底高清论文插图。',{op:'paper'}]
];
for(const [line,result] of examples)test('only the local preset parser accepts @ for '+result.op,async()=>{
  for(const prefix of ['@','＠',' @ ']){
    const command=prefix+line;
    assert.deepEqual(parse(command),result);
    assert.equal(studioPlan(command)[0].name,'studio_command');
    assert.throws(()=>validate('studio_command',{command}));
  }
  for(const command of [line,'讨论 @'+line,'「@'+line+'」','@'+line+'\n说明一下','@'+line+' 是否合适？','user@example.com']){
    assert.deepEqual(studioPlan(command),[]);
    const r=await respond({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'studio_command',arguments:{command}}},()=>assert.fail('ordinary conversation must never reach the UI'));
    assert.equal(r.error.code,-32602);
  }
});
test('MCP uses structured arguments only and rejects injected text commands',()=>{
  for(const tool of tools){assert.ok(!('command' in tool.inputSchema.properties));assert.throws(()=>validate(tool.name,{command:'@进度'}));}
  assert.equal(validate('studio_status',{}).name,'studio_status');
  assert.equal(validate('studio_view',{view:'structure'}).args.view,'structure');
  assert.throws(()=>validate('studio_view',{command:'@计算',view:'structure'}));
  assert.throws(()=>validate('studio_select',{command:'@选中 1',atoms:[2]}));
  assert.throws(()=>validate('studio_command',{command:'@轨迹 @帧 2'}));
  assert.throws(()=>validate('studio_command',{command:'@帧 3',path:'elsewhere'}));
  for(const s of ['@RDF对比 Na Cl 0','@RDF对比 Na Cl -1','@区间 8 1','@论文图 我是说之前的图','@诊断\n@计算'])assert.deepEqual(studioPlan(s),[]);
  assert.deepEqual(parse('@RDF对比 Na Cl 12'),examples[0][1]);
  assert.equal(studioPlan('@帮我在软件显示当前计算')[0].name,'studio_show_current');
});
test('temperature navigation matches stored steps, prefers last restart, never interpolates',()=>{
  const a=T.extreme([5,7,9,9],[{x:5,y:298},{x:9,y:320},{x:9,y:310},{x:10,y:410}]);
  assert.deepEqual(a,{step:9,value:310,frame:4,matched:2,records:3});
  assert.throws(()=>T.extreme([7],[{x:3,y:400}]),/匹配/);
  assert.equal(T.extreme([5,8],[{x:5,y:295},{x:8,y:205}],false).frame,2);
});
test('forward and reverse A-B playback end, restart and loop at the saved interval',()=>{
  const p=T.range(6,2,5);
  assert.equal(T.next(1,p,true),2);assert.equal(T.next(3,p),4);assert.equal(T.next(5,p),null);
  assert.equal(T.next(5,{...p,loop:true}),2);assert.equal(T.next(2,{...p,reverse:true,loop:true}),5);
  assert.equal(T.next(3,{...p,reverse:true}),2);assert.throws(()=>T.range(3,1,4));
});
test('frame ticks keep both ends or disappear when the two labels cannot fit',()=>{
  assert.deepEqual(T.frameTicks(1500,31,6),[]);
  assert.deepEqual(T.frameTicks(1500,32,6),[{frame:1,left:0},{frame:1500,left:8}]);
  assert.deepEqual(T.frameTicks(1,50,6),[{frame:1,left:0}]);
  assert.deepEqual(T.frameTicks(40,0,6),[]);
  assert.deepEqual(T.frameTicks(40,50,6).map(t=>t.frame),[1,21,40]);
  assert.equal(T.frameTicks(1500,500,6).length,9);
});
test('frame ticks fit the slider after rounding to real frames at different digit widths',()=>{
  for(const n of [2,9,10,12,40,1500,1000000])for(const digit of [5.9375,8]){
    for(let width=0;width<410;width+=1.25){
      const ticks=T.frameTicks(n,width,digit);
      const ends=Math.ceil(digit)+Math.ceil(String(n).length*digit)+2;
      assert.equal(ticks.length===0,width<ends);
      if(!ticks.length)continue;
      assert.equal(ticks[0].frame,1);assert.equal(ticks.at(-1).frame,n);
      let right=0,prev=0;
      for(const {frame,left} of ticks){
        assert.ok(Number.isInteger(frame)&&frame>prev&&left>=right);
        right=left+String(frame).length*digit;prev=frame;
        assert.ok(right<=width);
      }
    }
  }
});
test('diagnostics report outliers as markers and preserve records',()=>{
  const a=[4,5,4,5,4,5,45].map((y,x)=>({x,y})),r={series:{secondsPerStep:a,temperature:a,residual:[{x:1,y:.01,cycle:1},{x:2,y:.5,cycle:1}]}},before=JSON.stringify(r);
  const items=T.diagnose(r,[0,6,8],'SCF run NOT converged');
  assert.equal(items.length,5);assert.equal(items[0].frame,2);assert.equal(items.find(p=>p.key==='residual').frame,undefined);
  assert.equal(JSON.stringify(r),before);
});
const box=[[12,0,0],[0,14,0],[0,0,16]];
test('bulk, local and shell-density normalizations preserve integrated neighbour counts',async()=>{
  for(const [periodic,normalization,expected] of [['XY','density',3/(4*Math.PI)],['XY','local',125],['XYZ','local',125],['XYZ','volume',12*14*16*3/(4*Math.PI)]]){
    const r=Analysis.series({mode:'rdf',periodic,normalization,groupA:[0],groupB:[1],cutoff:5,bins:5});
    await r.add([0,0,0,.5,0,0],1,box);const data=r.result();
    assert.ok(Math.abs(data.points[0].y-expected)<1e-8);assert.equal(data.points.at(-1).coordination,1);
  }
});
test('motion analysis unwraps periodic crossings and handles sampling times',async()=>{
  for(const [mode,expected] of [['msd',4],['rmsd',2],['rmsf',Math.sqrt(2/3)],['diffusion',4]]){
    const a=Science.advanced({mode,groupA:[0],symbols:['O'],periodic:'XYZ',axes:'X'});
    for(const [i,x] of [9.5,.5,1.5].entries())await a.add([x,0,0],i,[[10,0,0],[0,10,0],[0,0,10]],null,i+1,i);
    const r=await a.result();assert.ok(Math.abs(r.points.at(-1).y-expected)<1e-8);
    if(r.fit)assert.ok(Math.abs(r.fit.d-.1)<1e-9);
  }
  const vel=await Science.velocitySeries([[1],[1],[1]],1,'vacf');assert.deepEqual(vel.map(p=>p.y),[1,1,1]);
  await assert.rejects(()=>Science.velocitySeries([[0],[0],[0]],1,'vdos'),/没有位移/);
});
