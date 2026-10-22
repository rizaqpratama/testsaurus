// Run inside the candidate worker image. No external requests or real keys.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProcessRunner } from './process-runner.mjs';
import { prepareOpenCodePolicy, openCodeEnvironment, openCodeSandboxArgs } from './opencode-runtime.mjs';
import { executeOpenCode } from './opencode-runner.mjs';

const {run}=createProcessRunner();
const root=await mkdtemp('/work/offline-smoke-');await chmod(root,0o711);
try {
  const cwd=join(root,'candidate');await mkdir(cwd);
  await writeFile(join(cwd,'source.txt'),Array.from({length:150},(_,i)=>`${i}: ${'x'.repeat(180)}`).join('\n'));
  await writeFile(join(cwd,'fixture-provider.mjs'),`
import {wrapRepairModel} from '/app/opencode-provider.mjs';
export function createRepairProvider(){return {languageModel(model){return wrapRepairModel({
 specificationVersion:'v3',provider:'deepseek',modelId:model,supportedUrls:{},
 async doStream(input){
  const prior=input.prompt.filter(message=>message.role==='tool');
  const final=prior.length===3;
  const parts=[{type:'stream-start',warnings:[]}];
  if(!final)parts.push({type:'tool-call',toolCallId:'read-'+prior.length,toolName:'read',input:JSON.stringify({filePath:${JSON.stringify(join(cwd,'source.txt'))}})});
  else {
   if(prior.some(message=>!JSON.stringify(message).includes('omitted; read the evidence file')||JSON.stringify(message).length>12000))throw Error('Tool output budget plugin did not apply');
   if(input.tools?.length||input.toolChoice?.type!=='none'||!input.prompt.at(-1).content[0].text.includes('exact required JSON'))throw Error('Final JSON guard did not apply');
   if(JSON.stringify(input.prompt.at(-2)).includes('CRITICAL - MAXIMUM STEPS REACHED'))throw Error('Conflicting native reminder survived');
   parts.push({type:'text-start',id:'final'},{type:'text-delta',id:'final',delta:JSON.stringify({ok:true,toolOutputBounded:true})},{type:'text-end',id:'final'});
  }
  parts.push({type:'finish',finishReason:{unified:final?'stop':'tool-calls',raw:final?'stop':'tool_calls'},
   usage:{inputTokens:{total:100,cacheRead:90,cacheWrite:0},outputTokens:{total:5,reasoning:2,text:3}}});
  return {stream:new ReadableStream({start(controller){for(const part of parts)controller.enqueue(part);controller.close();}})};
 }},{provider:'deepseek',model,maxToolTurns:3});}};}
`);
  const schemaPath=join(root,'schema.json');
  await writeFile(schemaPath,JSON.stringify({type:'object',additionalProperties:false,
    properties:{ok:{const:true},toolOutputBounded:{const:true}},required:['ok','toolOutputBounded']}));
  const policyPath=await prepareOpenCodePolicy(root,{provider:'deepseek',model:'deepseek-flash',triage:true,cwd});
  await chmod(policyPath,0o755);
  const configPath=join(policyPath,'opencode.json');
  const config=JSON.parse(await readFile(configPath,'utf8'));
  config.agent.repair.steps=4;
  config.provider.deepseek.npm=`file://${join(cwd,'fixture-provider.mjs')}`;
  await writeFile(configPath,JSON.stringify(config));await chmod(policyPath,0o555);
  assert.equal((await run('chown',['-R','repair-agent:repair-agent',cwd])).exitCode,0);
  const result=await executeOpenCode({run,cwd,schemaPath,provider:'deepseek',model:'deepseek-flash',
    runnerArgs:openCodeSandboxArgs({cwd,policyPath,triage:true}),
    env:openCodeEnvironment({provider:'deepseek',apiKey:'synthetic-offline-key'}),timeoutMs:30_000,
    prompt:'Read source.txt for evidence, then return the required JSON.',parseReport:value=>value});
  assert.equal(result.exitCode,0,JSON.stringify({failure:result.failure,stdout:result.stdout.slice(-4000),stderr:result.stderr}));
  assert.deepEqual(result.structured,{ok:true,toolOutputBounded:true});
  assert.equal(result.usage.inputTokens,400);assert.equal(result.usage.cachedInputTokens,360);
  assert.equal(result.usage.outputTokens,20);assert.equal(result.usage.reasoningTokens,8);
  assert.equal(result.diagnostics.requestCount,4);assert.equal(result.diagnostics.toolCount,3);
  console.log('OPENCODE_OFFLINE_SMOKE_OK',JSON.stringify({usage:result.usage,diagnostics:result.diagnostics}));
} finally {await rm(root,{recursive:true,force:true});}
