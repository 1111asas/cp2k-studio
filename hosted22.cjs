'use strict';
const Input=require('./domain/inputs.js');
const path=require('node:path').posix;
const nextDir='studio-next',restart='studio-optimized.restart';
function plan(payload){
  const {next,steps}=payload.hosted||{},c=Input.parse(payload.text);
  if(!payload.guided||c.runType!=='GEO_OPT'||!['ENERGY','ENERGY_FORCE','MD'].includes(next))throw Error('托管流程需要 GEO_OPT 输入和独立空目录。');
  if(next==='MD'&&(!Number.isSafeInteger(steps)||steps<1||steps>2147483647))throw Error('请设置后续 MD 步数。');
  if(!/^[\w.-]{1,70}$/.test(c.project)||/^\s*(?:@|&EXT_RESTART\b|&CENTER_COORDINATES\b|&MULTIPLE_UNIT_CELL\b|BINARY_RESTART_FILE_NAME\b|MULTIPLE_UNIT_CELL\b|&BINARY_RESTART\b)/im.test(payload.text)||
    (payload.text.match(/^\s*&FORCE_EVAL\b/gim)||[]).length!==1|| (payload.text.match(/^\s*&COORD\b/gim)||[]).length!==1)
    throw Error('托管支持单个 FORCE_EVAL、内嵌坐标及简单项目名。请展开外部重启、居中或预处理指令。');
  if(/^\s*(?:FILENAME|OUTPUT_FILE_NAME)\s+["']?=?(?:\/|[^\r\n]*\.\.\/)/im.test(payload.text))throw Error('请将各阶段输出设置为本目录内的相对路径。');
  const a=Input.hostedRestart(payload.text,restart);
  const b=Input.render({runType:next,project:c.project+'_next',...(next==='MD'?{steps}:{})},payload.text);
  if(b.errors.length)throw Error(b.errors.join(' '));
  const second=b.text.trimEnd()+'\n&EXT_RESTART\n  RESTART_FILE_NAME ../'+restart+'\n  RESTART_DEFAULT F\n  RESTART_POS T\n&END EXT_RESTART\n';
  return {first:a,second,next,steps:next==='MD'?steps:undefined,nextDir,restart,output:path.join(nextDir,'next.out')};
}
function runner(plan,command,output,files,q){
  const run=command.slice(0,-4);
  return [
    command.map(q).join(' '),
    "grep -Fq 'GEOMETRY OPTIMIZATION COMPLETED' "+q(output)+" || { echo 'Studio: optimization not converged' >&2; exit 72; }",
    "grep -Fq 'PROGRAM ENDED AT' "+q(output)+" || exit 73",
    "if grep -Eiq 'MAXIMUM NUMBER OF OPTIMIZATION STEPS REACHED|SCF run NOT converged|ABORT|PROGRAM STOPPED' "+q(output)+"; then echo 'Studio: inspect convergence' >&2; exit 74; fi",
    'test -s '+q(restart)+' && grep -Eiq '+q('^[[:space:]]*&COORD([[:space:]]|$)')+' '+q(restart)+' || exit 75',
    ...[...files].map(file=>'cp --parents -- '+q('./'+file)+' '+q(nextDir)),
    'cd -- '+q(nextDir),
    'printf "%s\\n" '+q(plan.next)+' > stage',
    'exec '+[...run,'-i','next.inp','-o','next.out'].map(q).join(' ')
  ].join('\n');
}
module.exports={plan,runner};
