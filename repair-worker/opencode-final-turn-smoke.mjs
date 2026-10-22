// Offline regression against the real pinned CLI and its built-in OpenCode SDK.
// --baseline reproduces the prose-summary failure without the final-turn guard.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createProcessRunner } from './process-runner.mjs';
import { prepareOpenCodePolicy, openCodeEnvironment, openCodeSandboxArgs } from './opencode-runtime.mjs';
import { executeOpenCode } from './opencode-runner.mjs';
import { caseTriageSchema, parseCaseTriages } from './build-runner.mjs';
import { REPAIR_TRIAGE_SCHEMA, parseRepairTriage } from './automation-repair-triage.mts';
import { OPENCODE_FREE_MODEL } from './deepseek.mjs';

const baseline = process.argv.includes('--baseline');
const { run } = createProcessRunner();
const root = await mkdtemp('/work/final-turn-smoke-'); await chmod(root, 0o711);
try {
  const cwd = join(root, 'candidate'); await mkdir(cwd);
  await writeFile(join(cwd, 'source.txt'), 'Synthetic supporting source evidence.');
  const findings = [1, 2, 3, 4, 5].map(itemId => ({ itemId, triage: {
    headline: 'Synthetic recorded failure', summary: 'Evidence remains inconclusive.', sourceReferences: [],
    baselineState: 'unknown', cause: 'unknown', repeatability: 'unknown', action: 'insufficient_evidence', confidence: 'low',
    reasoning: 'The synthetic source alone does not establish a defect.', evidence: ['source.txt:1'], limitations: ['Investigation budget exhausted.'],
  } }));
  await writeFile(join(cwd, 'fixture-plugin.mjs'), String.raw`
import RepairBudgetPlugin from '/app/opencode-budget-plugin.mjs';
export default async function Fixture() {
 const hooks = await RepairBudgetPlugin();
 const loader = hooks.auth.loader;
 let requests = 0;
 const syntheticFetch = async (url, init) => {
  if (!String(url).startsWith('https://opencode.ai/')) throw Error('Unexpected native provider route');
  const body = JSON.parse(init.body); const turn = ++requests;
  if (turn > 4) throw Error('Request budget exceeded');
  const final = turn === 4;
  const nativeSummary = body.messages.at(-1)?.role === 'assistant' && String(body.messages.at(-1)?.content).startsWith('CRITICAL - MAXIMUM STEPS REACHED');
  if (final && ${baseline} !== nativeSummary) throw Error('Native last-step reminder was not exercised as expected');
  if (final && !${baseline} && (body.tools?.length || body.tool_choice !== 'none')) throw Error('Final tools were not disabled');
  const delta = !final ? {tool_calls:[{index:0,id:'read-'+turn,type:'function',function:{name:'read',arguments:JSON.stringify({filePath:${JSON.stringify(join(cwd, 'source.txt'))}})}}]}
   : {content:nativeSummary ? 'Maximum steps reached. Summary of work completed; remaining tasks and recommendations.' : ${JSON.stringify(JSON.stringify({ findings }))}};
  const chunk = {id:'synthetic-'+turn,object:'chat.completion.chunk',created:1,model:${JSON.stringify(OPENCODE_FREE_MODEL)},choices:[{index:0,delta,finish_reason:null}]};
  const finish = {...chunk,choices:[{index:0,delta:{},finish_reason:final?'stop':'tool_calls'}],usage:{prompt_tokens:100,completion_tokens:5,total_tokens:105,prompt_tokens_details:{cached_tokens:90}}};
  return new Response('data: '+JSON.stringify(chunk)+'\n\ndata: '+JSON.stringify(finish)+'\n\ndata: [DONE]\n\n', {headers:{'content-type':'text/event-stream'}});
 };
 hooks.auth.loader = async (...args) => {
  if (${baseline}) return {fetch:syntheticFetch};
  const original=globalThis.fetch; globalThis.fetch=syntheticFetch;
  try {return await loader(...args);} finally {globalThis.fetch=original;}
 };
 return hooks;
}
`);
  const schemaPath = join(root, 'schema.json'); await writeFile(schemaPath, JSON.stringify(caseTriageSchema(REPAIR_TRIAGE_SCHEMA)));
  const policyPath = await prepareOpenCodePolicy(root, { provider: 'opencode', model: OPENCODE_FREE_MODEL, triage: true, cwd });
  await chmod(policyPath, 0o755);
  const configPath = join(policyPath, 'opencode.json'); const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.agent.repair.steps = 4; config.plugin = ['file://' + join(cwd, 'fixture-plugin.mjs')];
  await writeFile(configPath, JSON.stringify(config)); await chmod(policyPath, 0o555);
  assert.equal((await run('chown', ['-R', 'repair-agent:repair-agent', cwd])).exitCode, 0);
  const execute = () => executeOpenCode({ run, cwd, schemaPath, provider: 'opencode', model: OPENCODE_FREE_MODEL,
    runnerArgs: openCodeSandboxArgs({ cwd, policyPath, triage: true }),
    env: openCodeEnvironment({ provider: 'opencode', apiKey: 'public' }), timeoutMs: 60_000,
    prompt: 'Investigate cases 1 through 5 using source.txt, then return the required JSON.',
    parseReport: value => parseCaseTriages(value, [1, 2, 3, 4, 5], parseRepairTriage) });
  if (baseline) {
    await assert.rejects(execute(), error => error.code === 'REPAIR_REPORT_INVALID' && error.repairReportDiagnostics.reason === 'json_syntax'
      && error.repairDiagnostics.requestCount === 4 && error.repairDiagnostics.toolCount === 3);
    console.log('OPENCODE_NATIVE_FINAL_TURN_BASELINE_REPRODUCED');
  } else {
    const result = await execute();
    assert.deepEqual(result.structured, { findings });
    assert.equal(result.diagnostics.requestCount, 4); assert.equal(result.diagnostics.toolCount, 3);
    assert.equal(result.usage.inputTokens, 400); assert.equal(result.usage.cachedInputTokens, 360);
    assert.equal(result.usage.outputTokens, 20);
    console.log('OPENCODE_NATIVE_FINAL_TURN_FIXED', JSON.stringify({ diagnostics: result.diagnostics, usage: result.usage }));
  }
} finally { await rm(root, { recursive: true, force: true }); }
