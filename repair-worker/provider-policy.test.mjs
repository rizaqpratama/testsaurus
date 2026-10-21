import test from 'node:test';
import assert from 'node:assert/strict';
import { runWithProviderFallback } from './provider-policy.mjs';
import { classifyProviderError, encodeFailure, decodeFailure } from './provider-failure.mjs';

const configuration = { primary:{provider:'cursor',model:'composer-2.5'},fallback:{provider:'google',model:'fixture-gemini'},minRemainingMs:60_000 };
const ok={structured:{safe:true},usage:null};
async function fixture(results,{remaining=200_000,selection={},stopAfter,advance=0,config=configuration}={}) {
  let time=0,restored=0,active=true;
  const calls=[],records=[],switches=[],sleeps=[];
  const result=await runWithProviderFallback({configuration:config,selection,phase:'triage',deadline:remaining,
    now:()=>time,assertActive(){if(!active)throw new Error('lost lease')},
    restore:async()=>{restored++}, record:async record=>records.push(record),
    sleep:async ms=>{sleeps.push(ms);time+=ms},onSwitch:async event=>switches.push(event),
    execute:async(route,budget)=>{calls.push({route,budget});time+=Array.isArray(advance)?advance[calls.length-1] ?? 0:advance;if(calls.length===stopAfter)active=false;
      const value=results.shift(); if(value instanceof Error)throw value; return value;}});
  return {result,calls,records,switches,sleeps,restored,selection};
}
test('healthy Composer never invokes Gemini',async()=>{
  const value=await fixture([ok]); assert.equal(value.calls.length,1);assert.equal(value.calls[0].budget,120_000);
  assert.equal(value.records[1].status,'completed');assert.equal(value.restored,0);
});

test('DeepSeek vision primary retains bounded retries, workspace rollback and Gemini fallback',async()=>{
  const config={...configuration,primary:{provider:'deepseek',model:'deepseek-flash'}};
  const value=await fixture([{failure:{kind:'transient'}},{failure:{kind:'transient'}},ok],{config});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['deepseek','deepseek','google']);
  assert.equal(value.restored,2);assert.equal(value.calls[0].budget,120_000);
  assert.equal(value.selection.triage,'google');assert.equal(value.switches[0].fromProvider,'deepseek');
  const recovered=await fixture([ok],{config,selection:value.selection});
  assert.deepEqual(recovered.calls.map(call=>call.route.provider),['google']);
});

test('DeepSeek primary time-slice expiry preserves the reserved Gemini budget',async()=>{
  const config={...configuration,primary:{provider:'deepseek',model:'deepseek-flash'}};
  const timeout=Object.assign(new Error('primary slice expired'),{code:'PROCESS_TIMEOUT'});
  const value=await fixture([timeout,ok],{config,advance:[120_000,1000]});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['deepseek','google']);
  assert.equal(value.calls[1].budget,80_000);
});
test('quota falls back once, restoring before Gemini and retaining both executions',async()=>{
  const value=await fixture([{failure:{kind:'quota'},usage:{inputTokens:4}},ok]);
  assert.deepEqual(value.calls.map(c=>c.route.provider),['cursor','google']);assert.equal(value.restored,1);
  assert.equal(value.records[1].usage.inputTokens,4);assert.equal(value.selection.triage,'google');
});
test('transient failure retries primary once, then switches without resetting time budget',async()=>{
  const fail={failure:{kind:'transient'}};
  const value=await fixture([fail,fail,ok]);
  assert.deepEqual(value.calls.map(c=>c.route.provider),['cursor','cursor','google']);
  assert.deepEqual(value.sleeps,[1000]);assert.equal(value.calls[1].budget,119_000);assert.equal(value.calls[2].budget,199_000);
  assert.equal(value.restored,2);assert.equal(new Set(value.records.map(r=>r.id)).size,3);
});
test('long Retry-After switches without sleeping',async()=>{
  const value=await fixture([{failure:{kind:'rate_limit',retryAfterMs:15_001}},ok]);
  assert.deepEqual(value.calls.map(c=>c.route.provider),['cursor','google']);assert.equal(value.sleeps.length,0);
});
for(const kind of ['auth','model','protocol','cancelled','unknown'])test(`${kind} never authorizes fallback`,async()=>{
  const result={failure:{kind}};const value=await fixture([result]);assert.deepEqual(value.result.failure,result.failure);assert.equal(value.calls.length,1);
});
test('invalid report failure is recorded and never retried',async()=>{
  await assert.rejects(fixture([new Error('invalid report')]),/invalid report/);
});
test('failed report execution retains its safe session and observed usage without authorizing fallback',async()=>{
  const records=[];let calls=0;
  await assert.rejects(runWithProviderFallback({configuration,selection:{},phase:'triage',deadline:200_000,now:()=>0,
    assertActive(){},restore:async()=>{},onSwitch:async()=>assert.fail('Report validation is not provider unavailability'),
    record:async value=>records.push(value),execute:async()=>{calls++;throw Object.assign(new Error('invalid report'),{repairSessionId:'session-safe',repairUsage:{inputTokens:5}})}}),/invalid report/);
  assert.equal(calls,1);assert.equal(records[1].sessionId,'session-safe');assert.equal(records[1].usage.inputTokens,5);
});
test('lease cancellation wins over fallback',async()=>{
  await assert.rejects(fixture([{failure:{kind:'quota'}}],{stopAfter:1}),/lost lease/);
});
test('insufficient reserve prevents fallback and does not invent a new deadline',async()=>{
  const value=await fixture([{failure:{kind:'quota'}}],{remaining:50_000});assert.equal(value.calls.length,1);
});
test('recovered phase stays on Gemini and Gemini failure never switches back',async()=>{
  const value=await fixture([{failure:{kind:'transient'}}],{selection:{triage:'google'}});
  assert.equal(value.calls.length,1);assert.equal(value.calls[0].route.provider,'google');
});
test('a trusted primary time-slice expiry uses the reserved fallback time without another primary retry',async()=>{
  const timeout=Object.assign(new Error('primary slice expired'),{code:'PROCESS_TIMEOUT',repairUsage:{inputTokens:9}});
  const value=await fixture([timeout,ok],{advance:[120_000,1000]});
  assert.deepEqual(value.calls.map(c=>c.route.provider),['cursor','google']);
  assert.equal(value.calls[1].budget,80_000);assert.equal(value.records[1].failureKind,'transient');
  assert.equal(value.records[1].usage.inputTokens,9);assert.equal(value.sleeps.length,0);
});
test('total deadline expiry never starts another provider',async()=>{
  await assert.rejects(fixture([Object.assign(new Error('total expired'),{code:'PROCESS_TIMEOUT'})],{advance:200_000}),/time budget/);
});
test('failure classification follows structured causes and does not inspect messages',()=>{
  assert.deepEqual(classifyProviderError(new Error('quota exceeded 429 timeout')), {kind:'unknown'});
  assert.equal(classifyProviderError({statusCode:400,cause:{origin:'server',transient:true,statusCode:503}}).kind,'transient');
  assert.equal(classifyProviderError({statusCode:400,cause:{origin:'auth',statusCode:401}}).kind,'auth');
  assert.equal(classifyProviderError({statusCode:429,responseHeaders:{'retry-after':'90'}}).retryAfterMs,15_001);
  assert.equal(classifyProviderError({code:'insufficient_quota'}).kind,'quota');
  assert.deepEqual(decodeFailure(encodeFailure({kind:'rate_limit',retryAfterMs:1000})),{kind:'rate_limit',retryAfterMs:1000});
  assert.equal(decodeFailure('invalid'),null);
});
test('provider diagnostics preserve safe upstream metadata without retaining arbitrary messages',()=>{
  const failure=classifyProviderError({data:{statusCode:429,responseBody:JSON.stringify({error:{type:'server_error',message:'Upstream request failed: Endpoint is unavailable.'}}),
    responseHeaders:{'retry-after':'12','x-request-id':'request-456','cf-ray':'diagnostic-123-PDX','authorization':'secret'}}});
  assert.deepEqual(failure,{kind:'rate_limit',retryAfterMs:12_000,status:429,errorType:'server_error',
    errorMessage:'Upstream request failed: Endpoint is unavailable.',requestId:'request-456',cfRay:'diagnostic-123-PDX'});
  const encoded=encodeFailure(failure);
  assert.deepEqual(decodeFailure(encoded),failure);
  assert.equal(JSON.stringify(classifyProviderError(new Error('secret prompt and quota exceeded'))).includes('secret prompt'),false);
});

const ordered={...configuration,primary:{provider:'opencode',model:'deepseek-v4.1-flash-free'},secondary:{provider:'deepseek',model:'deepseek-flash'}};
test('ordered chain retries each primary once, restores workspaces and records all five executions',async()=>{
  const fail={failure:{kind:'rate_limit'}};
  const value=await fixture([fail,fail,fail,fail,ok],{config:ordered,remaining:400_000});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['opencode','opencode','deepseek','deepseek','google']);
  assert.equal(value.restored,4);assert.equal(value.records.length,10);
  assert.deepEqual(value.switches.map(x=>[x.fromProvider,x.provider]),[['opencode','deepseek'],['deepseek','google']]);
  assert.equal(value.selection.triage,'google');
});
test('direct DeepSeek selection persists across batches without returning to free primary',async()=>{
  const value=await fixture([ok],{config:ordered,selection:{triage:'deepseek'}});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['deepseek']);
});
test('time slices preserve a useful budget for both downstream providers',async()=>{
  const timeout=Object.assign(new Error('slice'),{code:'PROCESS_TIMEOUT'});
  const value=await fixture([timeout,timeout,ok],{config:ordered,remaining:400_000,advance:[240_000,80_000,1000]});
  assert.deepEqual(value.calls.map(call=>call.budget),[240_000,80_000,80_000]);
});
test('quota advances immediately through both DeepSeek routes',async()=>{
  const value=await fixture([{failure:{kind:'quota'}},{failure:{kind:'quota'}},ok],{config:ordered});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['opencode','deepseek','google']);assert.equal(value.sleeps.length,0);
});


const directFirst={...ordered,primary:ordered.secondary,secondary:ordered.primary};
test('healthy direct primary completes without calling the free endpoint',async()=>{
  const value=await fixture([ok],{config:directFirst});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['deepseek']);
});
test('direct-first fallback retries, rolls back, and persists the free selection across batches',async()=>{
  const failure={failure:{kind:'rate_limit'}};
  const value=await fixture([failure,failure,ok],{config:directFirst,remaining:400_000});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['deepseek','deepseek','opencode']);
  assert.equal(value.restored,2);assert.equal(value.selection.triage,'opencode');
  const recovered=await fixture([ok],{config:directFirst,selection:value.selection});
  assert.deepEqual(recovered.calls.map(call=>call.route.provider),['opencode']);
});
test('direct-first chain reserves time for free DeepSeek and Gemini after timeouts',async()=>{
  const timeout=Object.assign(new Error('slice'),{code:'PROCESS_TIMEOUT'});
  const value=await fixture([timeout,timeout,ok],{config:directFirst,remaining:400_000,advance:[240_000,80_000,1000]});
  assert.deepEqual(value.calls.map(call=>call.route.provider),['deepseek','opencode','google']);
  assert.deepEqual(value.calls.map(call=>call.budget),[240_000,80_000,80_000]);
  assert.equal(value.restored,2);assert.equal(value.selection.triage,'google');
});
