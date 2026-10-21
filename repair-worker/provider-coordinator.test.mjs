import test from 'node:test';
import assert from 'node:assert/strict';
import {createProviderCoordinator} from './provider-coordinator.mjs';
test('DeepSeek has independent bounded capacity and shares its cooldown across slots',()=>{
  const c=createProviderCoordinator({limits:{cursor:1,google:1,deepseek:1}}),answers=[];
  const request=(slot,id,provider)=>c.request(slot,{id,provider},reply=>answers.push({slot,...reply}));
  request(1,'vision1','deepseek');request(2,'vision2','deepseek');request(3,'text','cursor');
  assert.deepEqual(answers.map(answer=>answer.id),['vision1','text']);
  c.release(1,{id:'vision1',failure:{kind:'quota'}});
  assert.equal(answers[2].id,'vision2');assert.equal(answers[2].failure.kind,'quota');
});
test('bounds each provider independently and releases only the owning slot permit',()=>{
  const c=createProviderCoordinator({limits:{cursor:1,google:1}}),answers=[];
  const request=(slot,id,provider)=>c.request(slot,{id,provider},reply=>answers.push({slot,...reply}));
  request(1,'a','cursor');request(2,'b','cursor');request(3,'c','google');
  assert.deepEqual(answers.map(x=>x.id),['a','c']);
  c.release(99,{id:'a'});assert.equal(answers.length,2);
  c.release(1,{id:'a'});assert.equal(answers[2].id,'b');
});
test('one observed quota/rate failure suppresses other primary calls during the shared cooldown',()=>{
  let time=0;const c=createProviderCoordinator({limits:{cursor:1,google:1},cooldownMs:60_000,now:()=>time}),answers=[];
  const request=(slot,id)=>c.request(slot,{id,provider:'cursor'},reply=>answers.push(reply));
  request(1,'first');request(2,'waiting');c.release(1,{id:'first',failure:{kind:'rate_limit',retryAfterMs:1000}});
  assert.deepEqual(answers[1].failure,{kind:'rate_limit',retryAfterMs:60_000});
  request(3,'new');assert.equal(answers[2].failure.kind,'rate_limit');
  time=60_001;request(4,'recovered');assert.equal(answers[3].granted,true);
});
test('worker death reclaims active capacity and cancels its pending requests',()=>{
  const c=createProviderCoordinator({limits:{cursor:1,google:1}}),answers=[];
  c.request(1,{id:'a',provider:'cursor'},x=>answers.push(x));
  c.request(2,{id:'b',provider:'cursor'},x=>answers.push(x));
  c.drop(1);assert.equal(answers[1].id,'b');
  c.request(3,{id:'c',provider:'cursor'},x=>answers.push(x));c.drop(3);c.drop(2);assert.equal(answers.length,2);
});

test('free endpoint cooldown does not consume the direct DeepSeek permit',()=>{
  const c=createProviderCoordinator({limits:{opencode:1,deepseek:1}}),answers=[];
  c.request(1,{id:'free',provider:'opencode'},r=>answers.push(r));
  c.release(1,{id:'free',failure:{kind:'rate_limit'}});
  c.request(2,{id:'next-free',provider:'opencode'},r=>answers.push(r));
  c.request(2,{id:'direct',provider:'deepseek'},r=>answers.push(r));
  assert.equal(answers[1].failure.kind,'rate_limit');assert.equal(answers[2].granted,true);
});
