import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { executeOpenCode, withUnsupportedImageLimitation, UNSUPPORTED_IMAGE_LIMITATION } from './opencode-runner.mjs';
import { encodeFailure } from './provider-failure.mjs';
import { REPAIR_TRIAGE_SCHEMA, parseRepairTriage, permitsAutomationRepair } from '../shared/src/automation-repair-triage.ts';
import { caseTriageSchema, parseCaseTriages } from './build-runner.mjs';

const event=value=>JSON.stringify({sessionID:'session-fixture',...value})+'\n';
const terminal=value=>event({type:'step_start'})+event({type:'text',part:{id:'text',text:JSON.stringify(value)}})+event({type:'step_finish',part:{reason:'stop'}});
async function fixture(callback) {
  const cwd=await mkdtemp(join(tmpdir(),'opencode-runner-'));const schemaPath=join(cwd,'schema.json');
  try {await writeFile(schemaPath,JSON.stringify({type:'object',additionalProperties:false,properties:{diagnosis:{type:'string'},limitations:{type:'array',items:{type:'string'}}},required:['diagnosis']}));
    await callback({cwd,schemaPath,prompt:'Private evidence',provider:'cursor',model:'composer-2.5',
      runnerArgs:['repair-agent','bwrap','/opt/opencode/opencode'],env:{OPENCODE_AUTH_CONTENT:'secret-in-environment'},secrets:['secret-in-environment'],
      parseReport:value=>{if(!value.diagnosis.trim())throw new Error('Empty diagnosis');return value;}});
  } finally {await rm(cwd,{recursive:true,force:true})}
}
test('invokes OpenCode with explicit route/agent and stdin; credentials stay out of args/input',()=>fixture(async options=>{
  let call;const result=await executeOpenCode({...options,images:['/work/evidence.png'],run:async(...args)=>{
    call=args;return {exitCode:0,stdout:terminal({diagnosis:'Source evidence'}),stderr:''};}});
  assert.equal(call[0],'/usr/sbin/gosu');assert.ok(call[1].includes('cursor/composer-2.5'));
  assert.ok(call[1].includes('--format'));assert.ok(call[1].includes('json'));assert.ok(call[1].includes('repair'));
  assert.equal(JSON.stringify(call[1]).includes('secret-in-environment'),false);
  assert.equal(call[2].input.includes('secret-in-environment'),false);assert.ok(call[2].input.includes('evidence.png'));
  assert.deepEqual(result.structured,{diagnosis:'Source evidence'});
}));
test('a provider error on successful CLI exit cannot authorize a report or patch',()=>fixture(async options=>{
  const error=event({type:'error',error:{data:{responseHeaders:{'x-testsaurus-failure':encodeFailure({kind:'auth'})}}}});
  const result=await executeOpenCode({...options,run:async()=>({exitCode:0,stdout:terminal({diagnosis:'valid'})+error})});
  assert.equal(result.exitCode,1);assert.equal(result.structured,null);assert.equal(result.report,'');assert.equal(result.failure.kind,'auth');
}));
for(const value of [{wrong:true},{diagnosis:' '},{diagnosis:'secret-in-environment'}])test('rejects invalid/domain/secret-bearing output',()=>fixture(async options=>{
  await assert.rejects(executeOpenCode({...options,run:async()=>({exitCode:0,stdout:terminal(value)})}),/invalid structured report/);
}));
test('session ids cannot leak a configured credential into execution persistence',()=>fixture(async options=>{
  await assert.rejects(executeOpenCode({...options,run:async()=>({exitCode:0,stdout:terminal({diagnosis:'valid'}).replaceAll('session-fixture','secret-in-environment')})}),/invalid structured report/);
}));
test('failed schema validation retains observed provider usage for the durable ledger',()=>fixture(async options=>{
  const usage={inputTokens:50,cachedInputTokens:20,cacheWriteTokens:0,outputTokens:5};
  let observed;
  await assert.rejects(executeOpenCode({...options,onUsage:value=>{observed=value},run:async()=>({exitCode:0,
    stdout:event({type:'repair_provider_usage',provider:'cursor',model:'composer-2.5',usage})+terminal({wrong:true})})}),
    error=>error.repairUsage?.inputTokens===50);
  assert.equal(observed.inputTokens,50);
}));
test('unsupported screenshots are never requested and their limitation is saved even if the model omits it',()=>fixture(async options=>{
  const result=await executeOpenCode({...options,images:['/work/hidden.png'],unsupportedImages:true,run:async(_command,_args,config)=>{
    assert.ok(config.input.includes(UNSUPPORTED_IMAGE_LIMITATION));
    assert.equal(config.input.includes('Read these evidence images'),false);
    return {exitCode:0,stdout:terminal({diagnosis:'Text-based evidence',limitations:Array(30).fill('Other limitation')})};
  }});
  assert.equal(result.structured.limitations[0],UNSUPPORTED_IMAGE_LIMITATION);
  assert.equal(result.structured.limitations.length,30);
  assert.deepEqual(JSON.parse(result.report),result.structured);
}));
test('every per-case finding retains its own screenshot limitation',()=>{
  const result=withUnsupportedImageLimitation({findings:[1,2].map(itemId=>({itemId,triage:{limitations:[]}}))});
  assert.deepEqual(result.findings.map(entry=>entry.triage.limitations),[[UNSUPPORTED_IMAGE_LIMITATION],[UNSUPPORTED_IMAGE_LIMITATION]]);
});
test('accepts only a whole JSON fence and returns canonical JSON',()=>fixture(async options=>{
  const stdout=event({type:'step_start'})+event({type:'text',part:{id:'text',text:'```json\n{"diagnosis":"Source evidence"}\n```'}})+event({type:'step_finish',part:{reason:'stop'}});
  const result=await executeOpenCode({...options,run:async()=>({exitCode:0,stdout})});
  assert.equal(result.report,'{"diagnosis":"Source evidence"}');
}));
for(const [reason,output] of [
  ['json_syntax','Here is the answer: {"diagnosis":"valid"}'],
  ['json_syntax','```json\n{"diagnosis":"valid"}\n```\nExtra commentary'],
  ['schema_validation','{"wrong":"PRIVATE MODEL VALUE"}'],
  ['domain_validation','{"diagnosis":" "}'],
])test(`reports ${reason} without saving raw output or parser messages`,()=>fixture(async options=>{
  const events=[];
  const stdout=event({type:'text',part:{id:'text',text:output}})+event({type:'step_finish',part:{reason:'stop'}});
  await assert.rejects(executeOpenCode({...options,onEvent:value=>events.push(value),run:async()=>({exitCode:0,stdout})}),error=>{
    assert.equal(error.code,'REPAIR_REPORT_INVALID');assert.match(error.message,new RegExp(reason));
    assert.equal(error.repairReportDiagnostics.reason,reason);assert.equal(error.repairSessionId,'session-fixture');
    assert.doesNotMatch(error.message,/PRIVATE MODEL VALUE|Unexpected token/);return true;
  });
  assert.equal(events.at(-1).kind,'report_validation');assert.equal(events.at(-1).reason,reason);
}));
test('distinguishes missing completion and output limit from JSON syntax',()=>fixture(async options=>{
  for(const [reason,stdout] of [['missing_completion',event({type:'step_start'})],['output_limit',event({type:'step_finish',part:{reason:'length'}})]]){
    await assert.rejects(executeOpenCode({...options,run:async()=>({exitCode:0,stdout})}),error=>error.repairReportDiagnostics.reason===reason);
  }
}));
test('schema diagnostics identify the constraint and required field without echoing unexpected property values',()=>fixture(async options=>{
  await assert.rejects(executeOpenCode({...options,run:async()=>({exitCode:0,stdout:terminal({})})}),/schema_validation.*required \(diagnosis\)/);
  await assert.rejects(executeOpenCode({...options,run:async()=>({exitCode:0,stdout:terminal({diagnosis:7})})}),/schema_validation.*\/diagnosis: type/);
  await assert.rejects(executeOpenCode({...options,run:async()=>({exitCode:0,stdout:terminal({diagnosis:'valid','secret-in-environment':7})})}),error=>!error.message.includes('secret-in-environment'));
}));
test('per-case coverage failures remain distinguishable without trusting the parser message',()=>fixture(async options=>{
  await assert.rejects(executeOpenCode({...options,parseReport:()=>{throw Object.assign(new Error('PRIVATE PARSER MESSAGE'),{code:'REPAIR_CASE_COVERAGE'})},
    run:async()=>({exitCode:0,stdout:terminal({diagnosis:'valid'})})}),error=>error.message.includes('[case_coverage]')&&!error.message.includes('PRIVATE'));
}));

const triage={headline:'A recorded automation failure',summary:'The locator is stale.',sourceReferences:[],baselineState:'defect_present',
  cause:'automation_defect',repeatability:'consistent_failure',action:'repair',confidence:'high',
  reasoning:'The recorded source and failure evidence support this finding.',evidence:['Source reference'],limitations:[]};
const longSummary='The selected automation locator no longer matches the recorded page and the failure occurs before the intended assertion. '.repeat(3);

for (const provider of ['cursor','deepseek']) test(`${provider}: an oversized display summary preserves the full finding without failing the build`,()=>fixture(async options=>{
  await writeFile(options.schemaPath,JSON.stringify(caseTriageSchema(REPAIR_TRIAGE_SCHEMA)));
  const input={findings:[{itemId:1,triage:{...triage,summary:longSummary}},{itemId:2,triage:{...triage,cause:'environment',action:'investigate'}}]};
  const events=[];let calls=0;
  const result=await executeOpenCode({...options,provider,onEvent:value=>events.push(value),
    parseReport:value=>parseCaseTriages(value,[1,2],parseRepairTriage),run:async()=>{calls++;return {exitCode:0,stdout:terminal(input)};}});
  const first=result.structured.findings[0].triage;
  assert.ok(first.summary.length<=240);assert.ok(first.summary.endsWith('…'));
  assert.ok(first.reasoning.startsWith(triage.reasoning));assert.ok(first.reasoning.includes(longSummary));
  for(const field of ['cause','repeatability','action','baselineState','confidence','evidence','limitations','sourceReferences'])assert.deepEqual(first[field],triage[field]);
  assert.equal(permitsAutomationRepair(first),true);assert.equal(permitsAutomationRepair(result.structured.findings[1].triage),false);
  assert.equal(calls,1);assert.deepEqual(JSON.parse(result.report),result.structured);
  assert.deepEqual(events.at(-1),{kind:'report_display_normalized',changes:[{path:'/findings/0/triage/summary',originalLength:longSummary.length,displayLength:first.summary.length}]});
}));

test('legacy triage also bounds headline/summary, retaining Unicode without splitting surrogate pairs',()=>fixture(async options=>{
  await writeFile(options.schemaPath,JSON.stringify(REPAIR_TRIAGE_SCHEMA));
  const headline='Observed failure with '+ '😀'.repeat(100),summary='😀'.repeat(250);
  const result=await executeOpenCode({...options,parseReport:parseRepairTriage,run:async()=>({exitCode:0,stdout:terminal({...triage,headline,summary})})});
  assert.ok(result.structured.headline.length<=100);assert.ok(result.structured.summary.length<=240);
  assert.equal(result.structured.headline.isWellFormed(),true);assert.equal(result.structured.summary.isWellFormed(),true);
  assert.ok(result.structured.reasoning.includes(headline));assert.ok(result.structured.reasoning.includes(summary));
}));

for(const [name,changed] of [
  ['unknown classification',{cause:'invented'}],
  ['unknown field',{extra:'PRIVATE MODEL VALUE'}],
  ['oversized reasoning',{reasoning:'r'.repeat(12001)}],
  ['no room to retain original wording',{reasoning:'r'.repeat(11990)}],
  ['blank reasoning',{reasoning:' '}],
  ['blank summary',{summary:' '.repeat(241)}],
  ['oversized evidence',{evidence:['e'.repeat(2001)]}],
  ['credential in text beyond the displayed prefix',{summary:longSummary+'secret-in-environment'}],
])test(`display normalization still rejects ${name}`,()=>fixture(async options=>{
  await writeFile(options.schemaPath,JSON.stringify(caseTriageSchema(REPAIR_TRIAGE_SCHEMA)));
  const input={findings:[{itemId:1,triage:{...triage,summary:longSummary,...changed}}]};
  const events=[];
  await assert.rejects(executeOpenCode({...options,onEvent:value=>events.push(value),
    parseReport:value=>parseCaseTriages(value,[1],parseRepairTriage),run:async()=>({exitCode:0,stdout:terminal(input)})}),/invalid structured report/);
  assert.equal(events.some(event=>event.kind==='report_display_normalized'),false);
}));

test('display normalization cannot conceal wrong or duplicate case IDs',()=>fixture(async options=>{
  await writeFile(options.schemaPath,JSON.stringify(caseTriageSchema(REPAIR_TRIAGE_SCHEMA)));
  const input={findings:[{itemId:99,triage:{...triage,summary:longSummary}}]};
  await assert.rejects(executeOpenCode({...options,parseReport:value=>parseCaseTriages(value,[1],parseRepairTriage),
    run:async()=>({exitCode:0,stdout:terminal(input)})}),/case_coverage/);
}));
