'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parse,quoteName}=require('./commands20.js');
const {studioPlan}=require('../app/agent-tools.js');
const {validate}=require('../mcp-stdio.cjs');
const inputs=[
  ['@RDF对比 Li F',{op:'run',mode:'rdf',a:'Li',b:'F',split:true}],
  ['＠RDF对比 Na Cl 17 帧=2-95 间隔=2 分箱=53 截断=4.8 配位=2.71',{op:'run',mode:'rdf',a:'Na',b:'Cl',compareFrames:17,first:2,last:95,stride:2,bins:53,cutoff:4.8,coordRadius:2.71}],
  ['@RDF "surface Zn" "O 2" 分箱=20',{op:'run',mode:'rdf',a:'surface Zn',b:'O 2',bins:20}],
  ['@帮我画最后15帧的Mg和配体氧的RDF，和前15帧对比。',{op:'run',mode:'rdf',a:'Mg',b:'配体氧',compareFrames:15}],
  ['@平面RDF对比 Cu 已选 12',{op:'run',mode:'planar',a:'Cu',b:'已选',compareFrames:12}],
  ['@最近距离 Pt 分子:NH₃',{op:'closest',a:'Pt',b:'分子:NH3'}],
  ['@最高 动能',{op:'extreme',metric:'动能',maximum:true}],
  ['@找到势能最低的一帧，在模型中显示出来。',{op:'extreme',metric:'势能',maximum:false}],
  ['@绘图 体积 "My pressure" col3',{op:'plot',metrics:['体积','My pressure','col3']}],
  ['@样式 "site B" #33aA77 27.5%',{op:'style',group:'site B',color:'#33aa77',opacity:.275}],
  ['@把载体原子设为蓝色透明度70%，只突出显示催化剂和吸附分子。',{op:'style',group:'载体',color:'#5a9ee8',opacity:.3,focus:['催化剂','吸附分子']}],
  ['@突出 Ag 分子:O2',{op:'focus',groups:['Ag','分子:O2']}],
  ['@建组 "位点 A" 1-4，9',{op:'createGroup',group:'位点 A',ids:'1-4,9'}],
  ['@论文图 透明 2460px',{op:'paper',background:'transparent',width:2460}]
];
test('general selectors, intervals, metrics and rendering use the same explicit instructions on both paths',()=>{
  for(const [command,expected] of inputs){
    assert.deepEqual(parse(command),expected,command);
    assert.equal(studioPlan(command)[0].name,'studio_command',command);
    assert.equal(validate('studio_command',{command}).args.command,command);
    for(const text of [command.slice(1),'讨论 '+command,'引用「'+command+'」',command+'\n@计算',command+'？']){
      assert.deepEqual(studioPlan(text),[],text);
      assert.throws(()=>validate('studio_command',{command:text}),text);
    }
  }
});
test('unknown arguments do not fall through to a partial command',()=>{
  for(const s of ['@RDF对比 Na Cl 3 分箱=1','@RDF对比 Na Cl 0','@RDF对比 Li F 帧=10-2','@RDF Na F 间隔=0','@RDF对比 Na Cl 分箱=10 分箱=12','@RDF "Pt Fe Bi','@样式 Cu 101%','@样式 Pt #212','@论文图 0','@论文图 16385','@最高温度是什么','@突出分子是什么意思','@绘图 温度 @未知','@建组 Na','@RDF对比 Na Cl 100 后面解释一下']){
    assert.deepEqual(studioPlan(s),[],s);
    assert.throws(()=>validate('studio_command',{command:s}),s);
  }
  for(const name of ['core Pt','A  B','组 "一"','环-2','分子:O2'])assert.equal(parse('@选组 '+quoteName(name)).group,name);
});
test('the GUI, monitor and MCP share the same native curve inventory',()=>{
  const fields=Object.keys(require('./monitor.js').create().snapshot().series).sort();
  const tool=require('../mcp-stdio.cjs').tools.find(t=>t.name==='studio_curve');
  assert.deepEqual([...tool.inputSchema.properties.quantity.enum].sort(),fields);
  for(const quantity of fields){
    const command='@'+quantity;
    assert.deepEqual(studioPlan(command),[{name:'studio_curve',args:{quantity}}]);
    assert.equal(validate('studio_curve',{command,quantity}).args.quantity,quantity);
    assert.deepEqual(studioPlan(command.slice(1)),[]);
  }
  assert.throws(()=>validate('studio_curve',{command:'@压力',quantity:'temperature'}));
});
