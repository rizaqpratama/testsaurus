import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOpenCodeCollector } from './opencode-events.mjs';
import { wrapRepairModel } from './opencode-provider.mjs';
import { aggregateProviderUsage } from './provider-usage.mjs';
import { prepareEvidence } from './evidence.mjs';
import { prepareCaseContext } from './investigation-context.mjs';
import { runBuildInvestigation } from './build-runner.mjs';
import RepairBudgetPlugin from './opencode-budget-plugin.mjs';
import { createProcessRunner } from './process-runner.mjs';

const event = value => JSON.stringify(value) + '\n';
test('native cache-heavy counters are inclusive and preserve reasoning; repeated step IDs are not charged again', () => {
  const collector = createOpenCodeCollector({provider:'opencode',model:'fixture'});
  const step = {type:'step_finish',part:{id:'step-1',reason:'tool-calls',tokens:{input:100,output:20,reasoning:30,cache:{read:900,write:10}}}};
  collector.push(event(step) + event(step));
  assert.deepEqual(collector.usage,{inputTokens:1010,cachedInputTokens:900,cacheWriteTokens:10,outputTokens:50,
    reasoningTokens:30,textOutputTokens:20,maxContextTokens:1010,requestCount:1,model:'fixture',accounting:{source:'opencode_provider',coverage:'partial'}});
});
test('request IDs deduplicate usage, reject conflicting measurements, and do not double-count native step events', () => {
  const collector = createOpenCodeCollector({provider:'deepseek',model:'fixture'});
  const usage={inputTokens:100,cachedInputTokens:90,cacheWriteTokens:0,outputTokens:10};
  const record={type:'repair_provider_usage',provider:'deepseek',model:'fixture',requestId:'request-1',usage};
  collector.push(event({type:'repair_provider_request',provider:'deepseek',model:'fixture',requestId:'request-1'})+event(record)+event(record));
  collector.push(event({type:'step_finish',part:{reason:'tool-calls',tokens:{input:10,output:10,cache:{read:90}}}}));
  assert.equal(collector.usage.inputTokens,100);assert.equal(collector.metrics.requestCount,1);
  collector.push(event({...record,usage:{...usage,inputTokens:101}}));assert.equal(collector.usage,null);
});
test('aggregation retains failed-call usage, sums optional counters and deduplicates execution IDs', () => {
  const usage={inputTokens:100,cachedInputTokens:90,cacheWriteTokens:0,outputTokens:10,reasoningTokens:8,textOutputTokens:2,requestCount:2,maxContextTokens:60,model:'fixture'};
  const records=[{id:'failed',usage},{id:'failed',usage},{id:'completed',usage}];
  const total=aggregateProviderUsage(records);
  assert.equal(total.inputTokens,200);assert.equal(total.reasoningTokens,16);assert.equal(total.requestCount,4);assert.equal(total.maxContextTokens,60);
  assert.equal(aggregateProviderUsage([...records,{usage:{inputTokens:1,cachedInputTokens:0,outputTokens:0}}]).reasoningTokens,undefined);
});
test('bounded provider investigation reserves a tool-free final JSON request',async()=>{
  const inputs=[],events=[];
  const wrapped=wrapRepairModel({doStream:async input=>{inputs.push(input);return{stream:ReadableStream.from([{type:'finish',usage:{inputTokens:{total:10,cacheRead:0},outputTokens:{total:3,reasoning:2,text:1}}}])};}},
    {provider:'deepseek',model:'fixture',maxToolTurns:1,write:e=>events.push(e)});
  for(let i=0;i<2;i++)for await(const _ of (await wrapped.doStream({prompt:[],tools:[{name:'read'}]})).stream){}
  assert.equal(inputs[0].tools.length,1);assert.deepEqual(inputs[1].tools,[]);assert.equal(inputs[1].toolChoice.type,'none');
  assert.match(inputs[1].prompt.at(-1).content[0].text,/every supplied case/);
  assert.equal(new Set(events.map(e=>e.requestId)).size,2);
});
test('tool output is bounded without changing image attachments and tool budgets are isolated by session',async()=>{
  const plugin=await RepairBudgetPlugin();
  const output={output:'x'.repeat(20_000),attachments:[{mime:'image/png'}]};
  await plugin['tool.execute.after']({},output);
  assert.ok(output.output.length<8200);assert.match(output.output,/omitted/);assert.equal(output.attachments.length,1);
  for(let i=0;i<120;i++)await plugin['tool.execute.before']({sessionID:'first'});
  await assert.rejects(plugin['tool.execute.before']({sessionID:'first'}),/budget/);
  await plugin['tool.execute.before']({sessionID:'second'});
});
test('large repeated network evidence becomes small prompts with complete redacted files and exact case identities',async()=>{
  const root=await mkdtemp(join(tmpdir(),'repair-context-'));
  try {
    const full='network event\n'.repeat(15_000);
    const evidence={history:[],attachments:[1,2].map(id=>({id,itemId:id,name:'network',mimeType:'text/plain',encoding:'utf8',content:full.slice(0,1000),fullContent:full}))};
    await prepareEvidence(root,evidence,String);
    assert.equal(await readFile(join(root,evidence.attachments[0].path),'utf8'),full);
    assert.match(evidence.attachments[1].content,/Identical to attachment #1/);
    assert.ok(JSON.stringify(evidence).length<4000);
    const failures=[{itemId:1,errorLog:full,errorStack:full,steps:['Given input'],attachments:[]}];
    const context=await prepareCaseContext(root,failures,String);
    assert.ok(JSON.stringify(context).length<4000);
    assert.equal(JSON.parse(await readFile(join(root,context.failures[0].evidencePath),'utf8')).errorLog,full);
  } finally {await rm(root,{recursive:true,force:true});}
});

function orchestrationFixture() {
  const state={optimizationVersion:1,stage:'review',revision:0,batches:Array.from({length:4},(_,index)=>({index,itemIds:[index+1],findings:[],outcomes:[],repaired:false}))};
  let saved=structuredClone(state),active=0,peak=0;const accepted=[];
  const options={state,triageConcurrency:2,assertBudget(){},async load(){return{evidenceSha256:'a'.repeat(64)};},
    async diagnose(batch){active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,batch.index===0?35:1));active--;return{findings:[{itemId:batch.itemIds[0],triage:{cause:'unknown'}}],executionId:`execution-${batch.index}`};},
    async checkpoint(body){accepted.push(body.batchIndex);saved.batches[body.batchIndex].findings=body.findings;saved.revision++;return{buildState:structuredClone(saved)};},
    async finish(){},async restore(){throw Error('Review must not restore patches');}};
  return{options,accepted,get saved(){return saved;},get peak(){return peak;}};
}
test('two triage batches overlap and later results checkpoint before an earlier slow batch',async()=>{
  const f=orchestrationFixture();await runBuildInvestigation(f.options);
  assert.equal(f.peak,2);assert.equal(f.accepted[0],1);assert.equal(f.accepted.length,4);
});
test('a failed batch does not discard a successful sibling; resume skips durable work',async()=>{
  const f=orchestrationFixture(),diagnose=f.options.diagnose;
  f.options.diagnose=async batch=>{if(batch.index===0){await new Promise(r=>setTimeout(r,5));throw Error('interrupted batch');}return diagnose(batch);};
  await assert.rejects(runBuildInvestigation(f.options),/interrupted/);
  assert.ok(f.accepted.includes(1));
  const resumed=orchestrationFixture(),seen=[];
  resumed.options.state=f.saved;
  resumed.options.checkpoint=async body=>{seen.push(body.batchIndex);const s=resumed.options.state;s.batches[body.batchIndex].findings=body.findings;s.revision++;return{buildState:structuredClone(s)};};
  await runBuildInvestigation(resumed.options);assert.ok(!seen.includes(1));assert.ok(seen.includes(0));
});
test('cancellation stops every parallel process tree',async()=>{
  const runner=createProcessRunner({terminationGraceMs:30});let ready=0;
  const command=['-e','process.on("SIGTERM",()=>{});console.log("ready");setInterval(()=>{},1000)'];
  const pending=Array.from({length:2},()=>runner.run(process.execPath,command,{onStdout:chunk=>{if(chunk.toString().includes('ready')&&++ready===2)runner.stop();}}));
  const results=await Promise.allSettled(pending);assert.ok(results.every(r=>r.status==='rejected'));
});
