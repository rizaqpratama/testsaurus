import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateProviderUsage } from './provider-usage.mjs';
test('includes failed primary counters and marks mixed/unknown usage partial',()=>{
  const primary={inputTokens:50,cachedInputTokens:20,outputTokens:5,cacheWriteTokens:0,model:'composer-2.5'};
  const gemini={inputTokens:30,cachedInputTokens:0,outputTokens:2,cacheWriteTokens:0,model:'gemini-fixture'};
  assert.deepEqual(aggregateProviderUsage([{usage:primary},{usage:null},{usage:gemini}]),{
    inputTokens:80,cachedInputTokens:20,outputTokens:7,cacheWriteTokens:0,modelUncertain:true,
    accounting:{source:'opencode_provider',coverage:'partial'}});
  assert.equal(aggregateProviderUsage([{usage:null}]),null);
});
