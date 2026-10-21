import test from 'node:test';
import assert from 'node:assert/strict';
import { createRepairTraceLog, redactRepairTraceText, REPAIR_TRACE_LIMITS as LIMITS } from './execution-trace.mjs';

const args = { phase:'triage',group:1,requestedModel:'composer-2.5',evidence:[{id:1,itemId:2,name:'failed.png',mimeType:'image/png'}] };
const records = (lines) => lines.map((line) => JSON.parse(line.slice(line.indexOf('{'))));
const prompt = (lines) => records(lines).filter((e)=>e.event==='prompt').map((e)=>e.text).join('');
function fixture(options={}) {
 const lines=[];const log=createRepairTraceLog({jobId:21,attemptNumber:2,enabled:true,write:(line)=>lines.push(line),...options});
 return {lines,log};
}
test('logs correlated input, evidence, live tools, models and final explanation without private messages or command output', () => {
 let now=1000;const {log,lines}=fixture({now:()=>now});const call=log.begin(args);
 call.input('Classify these failures');now=2000;
 call.event({kind:'tool',tool:'readToolCall',status:'completed',arguments:'PRIVATE ARGUMENT',result:'PRIVATE RESULT'});
 call.event({kind:'progress',text:'PRIVATE MESSAGE'});call.model('composer-2.5');
 call.finish({exitCode:0,structured:{diagnosis:'The selector is stale',attemptedCommands:['PRIVATE COMMAND'],patchDiff:'PRIVATE PATCH'}});
 const data=records(lines);assert.ok(lines.every((l)=>l.startsWith('[repair 21][trace] ')));
 assert.ok(data.every((e)=>e.attempt===2 && e.call===1 && e.phase==='triage' && e.group===1 && e.at));
 assert.equal(data.find((e)=>e.event==='tool').elapsedMs,1000);
 assert.equal(data.find((e)=>e.event==='complete').outcome,'completed');
 assert.equal(data.find((e)=>e.event==='complete').confirmedModel,'composer-2.5');
 assert.equal(data.find((e)=>e.event==='evidence').id,1);
 assert.match(data.find((e)=>e.event==='explanation').text,/selector is stale/);
 assert.doesNotMatch(lines.join(''),/PRIVATE/);
 const disabled=fixture({enabled:false});assert.equal(disabled.log.begin(args),undefined);assert.deepEqual(disabled.lines,[]);
});
test('redacts secrets and header/JSON/URL credentials before truncation', () => {
 const secret='SYNTHETIC-CONFIGURED-KEY';
 const value=`${secret} Authorization: Bearer hidden-bearer\nCookie: session=hidden-cookie; secure=other\n`+
  JSON.stringify({api_key:'hidden-api',access_token:'hidden-access',content:'Cookie: session=hidden-embedded\npassword=hidden-password'})+
  '\nREPAIR_GITHUB_READ_TOKEN=hidden-env\n'+JSON.stringify(JSON.stringify({password:'hidden-escaped'}))+
  '\nhttps://user:pass@example.com/path?token=hidden-query#hidden-fragment\n'+
  'eyJabc.abc.abc crsr_01234567890123456789 ghp_012345678901234567890123456';
 const safe=redactRepairTraceText(value,[secret]);
 for(const word of [secret,'hidden-bearer','hidden-cookie','hidden-api','hidden-access','hidden-password','hidden-env','hidden-escaped','hidden-query','hidden-fragment','user:pass','eyJabc.abc.abc','crsr_01234567890123456789','hidden-embedded'])assert.ok(!safe.includes(word),`Not redacted: ${word}`);
 const {log,lines}=fixture({secrets:[secret]});const call=log.begin(args);call.input('x'.repeat(LIMITS.prompt-5)+secret);
 assert.ok(!prompt(lines).includes('SYNTH'));assert.ok(prompt(lines).length<=LIMITS.prompt);
});
test('chunks escaped multiline prompts for reconstruction without spoofing log lines', () => {
 const {log,lines}=fixture();const call=log.begin(args);
 const text='First line\n[repair 999][trace] fake\n'+('Unicode あ and "quotes"\n'.repeat(300));call.input(text);
 const chunks=records(lines).filter((e)=>e.event==='prompt');
 assert.ok(chunks.length>1);assert.equal(prompt(lines),text);
 assert.deepEqual(chunks.map((c)=>c.part),Array.from({length:chunks.length},(_,i)=>i+1));
 assert.ok(chunks.every((c)=>c.parts===chunks.length && !c.truncated));
 assert.ok(lines.every((line)=>!line.includes('\n')));
});
test('bounds calls, prompt, evidence, tools and explanations and reports omissions', () => {
 const {log,lines}=fixture({maxBytes:1_000_000});
 const call=log.begin({...args,evidence:Array.from({length:22},(_,i)=>({...args.evidence[0],id:i+1}))});call.input('a'.repeat(LIMITS.prompt+10));
 for(let i=0;i<LIMITS.tools+3;i++)call.event({kind:'tool',tool:'readToolCall',status:'started'});
 call.finish({exitCode:0,structured:{reasoning:'b'.repeat(LIMITS.explanation+10)}});
 for(let i=0;i<LIMITS.calls+1;i++)log.begin(args);
 const data=records(lines);
 assert.equal(data.filter((e)=>e.event==='start').length,LIMITS.calls);
 assert.equal(data.filter((e)=>e.event==='limit'&&e.reason==='call_limit').length,1);
 assert.equal(data.filter((e)=>e.event==='tool').length,LIMITS.tools);
 assert.equal(data.find((e)=>e.event==='complete').toolsOmitted,3);
 assert.equal(data.find((e)=>e.event==='evidence_summary').omitted,2);
 assert.equal(prompt(lines).length,LIMITS.prompt);assert.ok(data.filter((e)=>e.event==='prompt').every((e)=>e.truncated));
 const explanation=data.filter((e)=>e.event==='explanation');assert.equal(explanation.map((e)=>e.text).join('').length,LIMITS.explanation);assert.ok(explanation.every((e)=>e.truncated));
});
test('enforces the byte budget with one notice and retains completion metadata', () => {
 const {log,lines}=fixture({maxBytes:1000});const call=log.begin(args);call.input('あ'.repeat(LIMITS.prompt));
 for(let i=0;i<100;i++)call.event({kind:'tool',tool:'readToolCall',status:'completed'});
 call.finish({failed:true});const data=records(lines);
 assert.equal(data.filter((e)=>e.event==='limit'&&e.reason==='byte_budget').length,1);
 assert.equal(data.at(-1).outcome,'interrupted');
 assert.ok(lines.filter((l)=>!['limit','complete'].includes(JSON.parse(l.slice(l.indexOf('{'))).event)).reduce((n,l)=>n+Buffer.byteLength(l),0)<=1000);
});
test('redacts credential-shaped tool names and never fails a repair when logging fails', () => {
 const {log,lines}=fixture();const call=log.begin(args);call.event({kind:'tool',tool:'ghp_012345678901234567890123456',status:'completed'});
 assert.equal(records(lines).find((e)=>e.event==='tool').tool,'redactedTool');
 const broken=fixture({write:()=>{throw Error('unavailable log sink');}}).log;
 assert.doesNotThrow(()=>{const c=broken.begin(args);c.input('input');c.model('composer-2.5');c.event({kind:'tool',tool:'readToolCall',status:'started'});c.finish({exitCode:0,structured:{diagnosis:'test'}});});
});
test('retains numeric metrics and completion after call and byte detail budgets',()=>{
 const {log,lines}=fixture({maxBytes:1});
 for(let i=0;i<LIMITS.calls+2;i++){
  const call=log.begin(args);
  call.metrics({requestCount:3,toolCount:7,promptCharacters:1200,providerWaitMs:4,durationMs:99,private:'SECRET'});
  call.finish({exitCode:0,structured:{}});
 }
 const data=records(lines);
 assert.equal(data.filter(e=>e.event==='metrics').length,LIMITS.calls+2);
 assert.equal(data.filter(e=>e.event==='complete').length,LIMITS.calls+2);
 assert.doesNotMatch(lines.join(''),/SECRET/);
});
test('saves bounded report-validation metadata after the normal trace budget is exhausted',()=>{
 const {log,lines}=fixture({maxBytes:1000});const call=log.begin(args);call.input('x'.repeat(LIMITS.prompt));
 call.event({kind:'report_validation',reason:'schema_validation',finishReason:'stop',reportCharacters:1234,report:'PRIVATE REPORT',error:'PRIVATE PARSER ERROR'});
 const diagnostic=records(lines).find(value=>value.event==='report_validation');
 assert.equal(diagnostic.reason,'schema_validation');assert.equal(diagnostic.reportCharacters,1234);
 assert.doesNotMatch(lines.join(''),/PRIVATE/);
});

test('display normalization diagnostics retain only field paths and lengths, without model wording',()=>{
 const {log,lines}=fixture();const call=log.begin(args);
 call.event({kind:'report_display_normalized',changes:[
  {path:'/findings/0/triage/summary',originalLength:340,displayLength:239,text:'PRIVATE SUMMARY'},
  {path:'/unexpected/private',originalLength:400,displayLength:240},
 ]});
 const diagnostic=records(lines).find(value=>value.event==='report_display_normalized');
 assert.deepEqual(diagnostic.changes,[{path:'/findings/0/triage/summary',originalLength:340,displayLength:239}]);
 assert.doesNotMatch(lines.join(''),/PRIVATE SUMMARY|unexpected/);
});
