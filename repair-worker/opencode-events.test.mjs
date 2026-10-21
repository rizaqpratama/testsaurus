import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpenCodeCollector } from './opencode-events.mjs';
import { encodeFailure } from './provider-failure.mjs';

const line=event=>JSON.stringify({sessionID:'session-1',...event})+'\n';
const text=value=>line({type:'text',part:{id:'text-1',text:JSON.stringify(value)}});
const finish=line({type:'step_finish',part:{reason:'stop',tokens:{input:10000000,output:1}}});
test('accepts only final step text, never a tool result or synthetic context tokens',()=>{
  const collector=createOpenCodeCollector({provider:'cursor',model:'composer-2.5'});
  collector.push(text({wrong:true}));collector.push(line({type:'step_finish',part:{reason:'tool-calls'}}));
  collector.push(line({type:'step_start'}));collector.push(text({safe:true})+finish);collector.end();
  assert.deepEqual(JSON.parse(collector.report),{safe:true});assert.equal(collector.usage,null);
});
test('typed adapter failure overrides even valid JSON and exit-success-like stream',()=>{
  const collector=createOpenCodeCollector();collector.push(text({safe:true})+finish);
  collector.push(line({type:'error',error:{data:{responseHeaders:{'x-testsaurus-failure':encodeFailure({kind:'quota'})}}}}));
  collector.end();assert.equal(collector.report,null);assert.equal(collector.failure.kind,'quota');
});
test('native OpenCode provider errors retain bounded request diagnostics in activity events',()=>{
  const activity=[];const collector=createOpenCodeCollector({onEvent:event=>activity.push(event)});
  collector.push(line({type:'error',error:{name:'APIError',data:{statusCode:429,
    responseBody:JSON.stringify({error:{type:'server_error',message:'Upstream request failed: Endpoint is unavailable.'}}),
    responseHeaders:{'cf-ray':'ray-123-PDX','x-request-id':'request-123','retry-after':'10'}}}}));
  collector.end();
  assert.deepEqual(collector.failure,{kind:'rate_limit',retryAfterMs:10_000,status:429,errorType:'server_error',
    errorMessage:'Upstream request failed: Endpoint is unavailable.',requestId:'request-123',cfRay:'ray-123-PDX'});
  assert.match(activity[0].text,/HTTP 429.*Endpoint is unavailable.*Cloudflare ray-123-PDX.*retry after 10000ms/);
  assert.doesNotMatch(activity[0].text,/authorization|secret/i);
});
test('truncated streams, duplicate final, malformed JSON and mixed sessions fail closed',()=>{
  for(const output of [text({safe:true})+finish+finish,text({safe:true})+finish.slice(0,-1),
    text({safe:true})+finish+'not json\n',text({safe:true})+line({type:'step_finish',sessionID:'other',part:{reason:'stop'}})]){
    const collector=createOpenCodeCollector();collector.push(output);collector.end();assert.equal(collector.report,null);
  }
});
test('preserves Unicode across byte chunks and rejects a second result after stop',()=>{
  const collector=createOpenCodeCollector();
  const output=Buffer.from(text({title:'日本語 🦖'})+finish);
  for(const byte of output)collector.push(Buffer.from([byte]));collector.end();
  assert.equal(JSON.parse(collector.report).title,'日本語 🦖');
  const duplicate=createOpenCodeCollector();
  duplicate.push(text({safe:true})+finish+line({type:'step_start'})+text({other:true})+finish);duplicate.end();
  assert.equal(duplicate.report,null);
});
test('sums actual provider counters and rejects a cross-provider measurement',()=>{
  const collector=createOpenCodeCollector({provider:'google',model:'fixture'});
  const event={type:'repair_provider_usage',provider:'google',model:'fixture',usage:{inputTokens:50,cachedInputTokens:20,cacheWriteTokens:0,outputTokens:5}};
  collector.push(line(event)+line(event));collector.end();assert.equal(collector.usage.inputTokens,100);
  collector.push(line({...event,provider:'cursor'}));assert.equal(collector.usage,null);
});
test('collects native OpenCode token counters across tool steps',()=>{
  const collector=createOpenCodeCollector({provider:'opencode',model:'deepseek-v4.1-flash-free'});
  collector.push(line({type:'step_finish',part:{reason:'tool-calls',tokens:{input:100,output:20,cache:{read:30,write:0}}}}));
  collector.push(line({type:'step_finish',part:{reason:'stop',tokens:{input:80,output:10,cache:{read:20,write:5}}}}));
  collector.end();
  assert.deepEqual(collector.usage,{inputTokens:235,outputTokens:30,cachedInputTokens:50,cacheWriteTokens:5,maxContextTokens:130,requestCount:2,textOutputTokens:30,
    model:'deepseek-v4.1-flash-free',accounting:{source:'opencode_provider',coverage:'partial'}});
});
test('diagnostics distinguish bounded stream failures without retaining event contents',()=>{
  for(const [output,reason] of [
    ['PRIVATE MALFORMED EVENT\n','malformed_event'],
    ['null\n','malformed_event'],
    [text({safe:true})+finish.slice(0,-1),'truncated_event'],
    [text({safe:true})+line({type:'step_finish',sessionID:'other',part:{reason:'stop'}}),'mixed_sessions'],
    [line({type:'step_finish',part:{reason:'length'}}),'output_limit'],
    [line({type:'step_start'}),'missing_completion'],
    [finish,'empty_report'],
    [text({safe:true})+text({safe:true})+finish,'duplicate_text'],
  ]){
    const collector=createOpenCodeCollector();collector.push(output);collector.end();
    assert.equal(collector.report,null);assert.equal(collector.diagnostics.reason,reason);
    assert.doesNotMatch(JSON.stringify(collector.diagnostics),/PRIVATE|safe/);
  }
});
