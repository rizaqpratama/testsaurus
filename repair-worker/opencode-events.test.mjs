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
