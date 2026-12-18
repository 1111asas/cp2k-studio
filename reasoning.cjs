'use strict';
// Apply optional inference parameters exactly once, to the body sent over HTTP.
// The SDK may omit or rename provider options before it calls our fetch adapter.
const budgets={low:2048,medium:6144,high:12288,xhigh:24576};
async function sendWithReasoning(profile,body,send,state={}){
  const level=profile.reasoning;
  if(state.disabled||!Object.hasOwn(budgets,level))return send(body);
  let request;
  switch(profile.protocol){
    case 'chat':request={...body,reasoning_effort:level};break;
    case 'responses':request={...body,reasoning:{...body.reasoning,effort:level}};break;
    case 'anthropic':{
      const budget=budgets[level];
      request={...body,thinking:{type:'enabled',budget_tokens:budget},max_tokens:budget+(body.max_tokens||4096)};
      break;
    }
    default:return send(body);
  }
  const response=await send(request);
  if(![400,422].includes(response.status))return response;
  const detail=await response.clone().text();
  const rejected=profile.protocol==='anthropic'
    ?/\b(?:thinking|budget_tokens)\b/i.test(detail)
    :/\breasoning(?:[_. -]?effort)?\b/i.test(detail);
  if(!rejected)return response;
  state.disabled=true;
  return send(body);
}
module.exports={sendWithReasoning};
