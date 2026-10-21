import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapRepairModel } from './opencode-provider.mjs';
import { decodeFailure } from './provider-failure.mjs';

const provider='cursor',model='composer-2.5';
test('exposes original tool calls but records raw Cursor counters rather than synthetic occupancy',async()=>{
  const parts=[{type:'tool-call',toolCallId:'tool1',toolName:'bash',input:'{"command":"printf ok"}'},
    {type:'finish',usage:{inputTokens:{total:900000,cacheRead:899999},outputTokens:{total:1}},
      providerMetadata:{cursor:{inputTokensRaw:500,outputTokensRaw:20,cacheReadRaw:300,cacheWriteRaw:0}}}];
  const events=[];
  const wrapped=wrapRepairModel({doStream:async()=>({stream:ReadableStream.from(parts)})},{provider,model,write:event=>events.push(event)});
  const result=await wrapped.doStream({});const observed=[];for await(const part of result.stream)observed.push(part);
  assert.equal(observed[0],parts[0]);assert.equal(events.filter(event=>event.type==='repair_provider_usage').length,1);
  const usage = events.find(event=>event.type==='repair_provider_usage');
  assert.deepEqual(usage.usage,{inputTokens:500,outputTokens:20,cachedInputTokens:300,cacheWriteTokens:0,model,
    accounting:{source:'opencode_provider',coverage:'partial'}});
});
test('missing Cursor raw counters never become zero usage from occupancy',async()=>{
  const events=[];
  const wrapped=wrapRepairModel({doStream:async()=>({stream:ReadableStream.from([{type:'finish',usage:{inputTokens:{total:90},outputTokens:{total:1}}}])})},
    {provider,model,write:event=>events.push(event)});
  for await(const _ of (await wrapped.doStream({})).stream){}
  assert.equal(events.filter(event=>event.type==='repair_provider_usage').length,0);
});
test('provider errors become structured nonretryable OpenCode envelopes',async()=>{
  for(const thrown of [true,false]) {
    const failure={statusCode:503,origin:'server',transient:true,message:'unsafe credential or upstream response'};
    const wrapped=wrapRepairModel({doStream:async()=>{if(thrown)throw failure;
      return {stream:ReadableStream.from([{type:'error',error:failure}])}}},{provider,model});
    let error;
    try {for await(const part of (await wrapped.doStream({})).stream)error=part.error;}catch(value){error=value}
    assert.equal(error.statusCode,400);assert.equal(error.isRetryable,false);
    assert.equal(error.message,'Agent provider request ended');assert.equal(error.cause,undefined);
    assert.equal(decodeFailure(error.responseHeaders['x-testsaurus-failure']).kind,'transient');
    assert.equal(/429|500|rate limit|timeout|network|resource exhausted/i.test(JSON.stringify(error)),false);
  }
});
test('a rejected underlying stream is normalized instead of triggering a host retry',async()=>{
  const wrapped=wrapRepairModel({doStream:async()=>({stream:new ReadableStream({start(controller){controller.error({code:'ECONNRESET'})}})})},
    {provider,model});
  const parts=[];for await(const part of (await wrapped.doStream({})).stream)parts.push(part);
  assert.equal(decodeFailure(parts[0].error.responseHeaders['x-testsaurus-failure']).kind,'transient');
});
test('does not drain a held Cursor tool continuation before OpenCode cancels the step',async()=>{
  let pulls=0,cancelled=false;
  const original={doStream:async()=>({stream:new ReadableStream({
    pull(controller){pulls++;if(pulls===1)controller.enqueue({type:'tool-call',toolName:'bash',toolCallId:'call',input:'{}'});
      else if(pulls===2)controller.enqueue({type:'finish',finishReason:{unified:'tool-calls'}});
      else throw new Error('Drained past the host tool handoff');},
    cancel(){cancelled=true;},
  },{highWaterMark:0})})};
  const wrapped=wrapRepairModel(original,{provider,model});
  const reader=(await wrapped.doStream({})).stream.getReader();
  assert.equal((await reader.read()).value.type,'tool-call');
  assert.equal((await reader.read()).value.type,'finish');
  await new Promise(resolve=>setImmediate(resolve));assert.equal(pulls,2);
  await reader.cancel();assert.equal(cancelled,true);
});
