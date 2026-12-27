'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {compositing}=require('../graphics.cjs');

function setup(){
  const app=new EventEmitter(),power=new EventEmitter();
  let status='disabled_software';
  app.getGPUFeatureStatus=()=>({gpu_compositing:status,rasterization:'disabled_software'});
  const graphics=compositing(app);
  function window(){
    const web=Object.assign(new EventEmitter(),{ipc:new EventEmitter(),mainFrame:{}}),seen=[];
    web.send=(_,value)=>seen.push(value);
    graphics.attach(web);
    web.ipc.emit('studio-compositing',{senderFrame:web.mainFrame});
    return {web,seen};
  }
  return {app,power,window,graphics,set:value=>{status=value;app.emit('gpu-info-update');}};
}
test('only a resolved compositor status reaches current and future windows, independent of rasterization',()=>{
  const {app,set,window}=setup(),main=window();
  assert.deepEqual(main.seen,[]);
  set(undefined);set('enabled');set('enabled_on');
  app.emit('child-process-gone',{}, {type:'GPU',reason:'crashed'});
  assert.deepEqual(main.seen,['hardware']);
  set('unavailable_software');
  const panel=window();
  assert.deepEqual(panel.seen,['software']);
  set('disabled_software');set('enabled');
  panel.web.emit('destroyed');set('disabled_off');
  assert.deepEqual(panel.seen,['software','hardware']);
  assert.deepEqual(main.seen,['hardware','software','hardware','software']);
});
test('GPU restart and resume recheck settled state without downgrading on the crash event',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {app,power,graphics,window,set}=setup(),main=window();
  app.getGPUInfo=async()=>({});
  graphics.start(power);
  power.emit('resume');t.mock.timers.tick(2000);await Promise.resolve();
  assert.deepEqual(main.seen,[]);
  set('enabled');app.getGPUFeatureStatus=()=>({gpu_compositing:'disabled_software'});
  app.emit('child-process-gone',{}, {type:'GPU'});
  assert.deepEqual(main.seen,['hardware']);
  t.mock.timers.tick(1500);await Promise.resolve();
  assert.equal(main.seen.at(-1),'software');
  app.getGPUFeatureStatus=()=>({gpu_compositing:'enabled'});
  power.emit('resume');t.mock.timers.tick(1500);await Promise.resolve();
  assert.equal(main.seen.at(-1),'hardware');
});
test('the same root marker works through all preloads without a theme or storage',()=>{
  const script=require('node:fs').readFileSync(require.resolve('../app/graphics.js'),'utf8');
  for(const name of ['studio','watchBoard','consoleSession']){
    const dataset={},events=[];
    let update;
    const window={[name]:{onCompositing:fn=>update=fn},dispatchEvent:e=>events.push([e.type,dataset.compositing])};
    require('node:vm').runInNewContext(script,{document:{documentElement:{dataset}},window,Event});
    assert.equal(dataset.compositing,undefined);
    update('software');update('hardware');
    assert.deepEqual(events,[['studio-compositing','software'],['studio-compositing','hardware']]);
  }
});
test('software compositing temporarily masks the saved finish and gives a single notice',()=>{
  const window=new EventTarget(),document=new EventTarget(),dataset={},status={},notices=[];
  document.documentElement={dataset,style:{setProperty(){},removeProperty(){}},classList:{toggle(){}}};document.body={dataset:{ready:'yes'}};
  const localStorage={getItem:()=>'{"finish":"frost"}',setItem:()=>assert.fail('rewrote appearance')};
  const script=require('node:fs').readFileSync(require.resolve('../app/appearance.js'),'utf8');
  const context={window,document,localStorage,innerWidth:1440,StudioThemeData:require('../domain/appearance222.js'),
    $:id=>id==='finish-status'?status:null,isPanel:false,toast:text=>notices.push(text)};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../app/boot.js'),'utf8')+script,context);
  for(const mode of ['software','hardware','software','hardware']){
    dataset.compositing=mode;window.dispatchEvent(new Event('studio-compositing'));
    assert.equal(dataset.finish,mode==='software'?'solid':'frost');
    assert.equal(status.hidden,mode==='hardware');
  }
  assert.equal(notices.length,1);
});
