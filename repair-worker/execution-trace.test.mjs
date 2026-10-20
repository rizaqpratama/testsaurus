import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepairTraceRecorder, redactRepairTraceText, sanitizeRepairExecutionTrace, REPAIR_TRACE_LIMITS as LIMITS } from '../shared/src/automation-repair-trace.ts';

const args = { phase:'triage',group:1,requestedModel:'composer-2.5',evidence:[{id:1,itemId:2,name:'failed.png',mimeType:'image/png'}] };
test('debug opt-in captures safe diagnostic fields and omits commands, results and private messages', () => {
  let now=1000;
  const recorder=createRepairTraceRecorder({enabled:true,now:()=>now});
  const call=recorder.begin(args);
  call.input('Classify these failures');
  now=2000; call.event({kind:'tool',tool:'readToolCall',status:'completed',arguments:'PRIVATE ARGUMENT',result:'PRIVATE RESULT'});
  call.event({kind:'progress',text:'PRIVATE MESSAGE'});
  call.model('composer-2.5');
  call.finish({exitCode:0,structured:{diagnosis:'The selector is stale',attemptedCommands:['PRIVATE COMMAND'],patchDiff:'PRIVATE PATCH'}});
  const snapshot=recorder.snapshot();
  assert.equal(snapshot.calls[0].outcome,'completed');
  assert.equal(snapshot.calls[0].confirmedModel,'composer-2.5');
  assert.equal(snapshot.calls[0].tools[0].elapsedMs,1000);
  assert.match(snapshot.calls[0].explanation,/selector is stale/);
  assert.doesNotMatch(JSON.stringify(snapshot),/PRIVATE/);
  const disabled=createRepairTraceRecorder({enabled:false});
  assert.equal(disabled.begin(args),undefined);
  assert.deepEqual(disabled.snapshot().calls,[]);
});
test('redacts configured secrets, header credentials, JSON credentials, token formats and URL secrets before truncation', () => {
  const secret='SYNTHETIC-CONFIGURED-KEY';
  const value=`${secret} Authorization: Bearer hidden-bearer\nCookie: session=hidden-cookie; secure=other\n`+
    JSON.stringify({api_key:'hidden-api',access_token:'hidden-access',content:'Cookie: session=hidden-embedded\npassword=hidden-password'})+
    '\nREPAIR_GITHUB_READ_TOKEN=hidden-env\n'+JSON.stringify(JSON.stringify({password:'hidden-escaped'}))+
    '\nhttps://user:pass@example.com/path?token=hidden-query#hidden-fragment\n'+
    'eyJabc.abc.abc crsr_01234567890123456789 ghp_012345678901234567890123456';
  const safe=redactRepairTraceText(value,[secret]);
  for(const word of [secret,'hidden-bearer','hidden-cookie','hidden-api','hidden-access','hidden-password','hidden-env','hidden-escaped','hidden-query','hidden-fragment','user:pass','eyJabc.abc.abc','crsr_01234567890123456789','hidden-embedded'])assert.ok(!safe.includes(word),`Not redacted: ${word}`);
  const recorder=createRepairTraceRecorder({enabled:true,secrets:[secret]});
  const call=recorder.begin(args);call.input('x'.repeat(LIMITS.prompt-5)+secret);
  assert.ok(!recorder.snapshot().calls[0].promptPreview.includes('SYNTH'));
});
test('bounds calls, prompt, tools and explanations and marks omitted diagnostics', () => {
  const recorder=createRepairTraceRecorder({enabled:true});
  const call=recorder.begin(args);call.input('a'.repeat(LIMITS.prompt+10));
  for(let i=0;i<LIMITS.tools+3;i++)call.event({kind:'tool',tool:'readToolCall',status:'started'});
  call.finish({exitCode:0,structured:{reasoning:'b'.repeat(LIMITS.explanation+10)}});
  for(let i=0;i<LIMITS.calls+1;i++)recorder.begin(args);
  const snapshot=recorder.snapshot();
  assert.equal(snapshot.calls.length,LIMITS.calls);assert.equal(snapshot.omittedCalls,2);
  assert.equal(snapshot.calls[0].promptPreview.length,LIMITS.prompt);assert.equal(snapshot.calls[0].promptTruncated,true);
  assert.equal(snapshot.calls[0].tools.length,LIMITS.tools);assert.equal(snapshot.calls[0].toolsOmitted,3);
  assert.equal(snapshot.calls[0].explanationTruncated,true);
  const clone=recorder.snapshot();clone.calls[0].tools=[];assert.equal(recorder.snapshot().calls[0].tools.length,LIMITS.tools);
});
test('allowlists incoming fields, rejects malformed data and records interruption without raw errors', () => {
  const recorder=createRepairTraceRecorder({enabled:true});const call=recorder.begin(args);call.finish({failed:true});
  const snapshot=recorder.snapshot();snapshot.rawTranscript='PRIVATE';snapshot.calls[0].toolArguments='PRIVATE';
  assert.doesNotMatch(JSON.stringify(sanitizeRepairExecutionTrace(snapshot)),/PRIVATE/);
  assert.equal(snapshot.calls[0].outcome,'interrupted');
  assert.throws(()=>sanitizeRepairExecutionTrace({...snapshot,omittedCalls:-1}));
  assert.throws(()=>sanitizeRepairExecutionTrace({...snapshot,calls:[{...snapshot.calls[0],promptPreview:'x'.repeat(LIMITS.prompt+1)}]}));
  assert.throws(()=>sanitizeRepairExecutionTrace({...snapshot,calls:[{...snapshot.calls[0],tools:[{elapsedMs:1,tool:'shell(argument)',status:'started'}]}]}));
});

test('a tool name that resembles a credential is redacted too', () => {
 const recorder=createRepairTraceRecorder({enabled:true});const call=recorder.begin(args);
 call.event({kind:'tool',tool:'ghp_012345678901234567890123456',status:'completed'});
 assert.equal(recorder.snapshot().calls[0].tools[0].tool,'redactedTool');
});
