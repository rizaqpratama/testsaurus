import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,rm,chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readAgentConfiguration,openCodeEnvironment,openCodeSandboxArgs,prepareOpenCodePolicy,REPOSITORY_AGENT_CONFIG } from './opencode-runtime.mjs';

test('fallback defaults to the pinned low-cost model, requires a key, and permits explicit model overrides',()=>{
  assert.throws(()=>readAgentConfiguration({CURSOR_API_KEY:'synthetic-cursor'}),/GEMINI_API_KEY/);
  for(const model of [undefined,'']) {
    assert.equal(readAgentConfiguration({CURSOR_API_KEY:'synthetic-cursor',GEMINI_API_KEY:'synthetic-google',REPAIR_GEMINI_MODEL:model}).fallback.model,'gemini-2.5-flash-lite');
  }
  assert.throws(()=>readAgentConfiguration({CURSOR_API_KEY:'synthetic-cursor',GEMINI_API_KEY:'synthetic-google',REPAIR_GEMINI_MODEL:'invalid model'}),/exact repair model/);
  assert.equal(readAgentConfiguration({CURSOR_API_KEY:'synthetic-cursor',REPAIR_GEMINI_FALLBACK_ENABLED:'false'}).fallback,null);
  const config=readAgentConfiguration({CURSOR_API_KEY:'synthetic-cursor',GEMINI_API_KEY:'synthetic-google',REPAIR_GEMINI_MODEL:'fixture-gemini'});
  assert.equal(config.primary.model,'composer-2.5');assert.equal(config.fallback.provider,'google');assert.equal(config.fallback.model,'fixture-gemini');
});
test('selected credentials only enter the process environment, not config or command args',()=>{
  const env=openCodeEnvironment({provider:'google',apiKey:'synthetic-google'});
  assert.deepEqual(JSON.parse(env.OPENCODE_AUTH_CONTENT),{google:{type:'api',key:'synthetic-google'}});
  assert.equal(env.CURSOR_API_KEY,undefined);assert.equal(env.AUTOMATION_REPAIR_WORKER_TOKEN,undefined);assert.equal(env.REPAIR_GITHUB_READ_TOKEN,undefined);
  const args=openCodeSandboxArgs({cwd:'/work/job/candidate',policyPath:'/work/job/policy',triage:true});
  assert.equal(args[args.indexOf('/work/job/candidate')-1],'--ro-bind');
  assert.equal(args.includes('/opt/cursor-agent'),false);assert.equal(args.includes('/work/job/trusted'),false);
  assert.throws(()=>openCodeSandboxArgs({cwd:'/root',policyPath:'/work/policy'}),/inside/);
  for(const name of ['.opencode','opencode.json','opencode.jsonc','.cursor','.mcp.json'])assert.ok(REPOSITORY_AGENT_CONFIG.has(name));
});
test('managed policy denies alternate tools/agents and configures the network-isolated code shell',async()=>{
  const root=await mkdtemp(join(tmpdir(),'opencode-policy-'));
  try {
    const path=await prepareOpenCodePolicy(root,{provider:'google',model:'fixture',triage:true});
    const policy=JSON.parse(await readFile(join(path,'opencode.json'),'utf8'));
    assert.deepEqual(policy.enabled_providers,['google']);assert.deepEqual(policy.plugin,[]);
    assert.equal(policy.permission.edit,'deny');assert.equal(policy.permission['*'],'deny');
    assert.equal(policy.shell,'/app/opencode-shell.sh');assert.equal(policy.agent.plan.disable,true);
    assert.equal(policy.agent.title.disable,true);assert.equal(policy.lsp,false);assert.equal(policy.formatter,false);
    assert.equal(JSON.stringify(policy).includes('synthetic-google'),false);
    await chmod(path,0o755);
  } finally {await rm(root,{recursive:true,force:true})}
});
test('text-only primary policy hides screenshots without changing the underlying candidate',async()=>{
  const root=await mkdtemp(join(tmpdir(),'opencode-text-policy-'));
  try {
    const path=await prepareOpenCodePolicy(root,{provider:'cursor',model:'composer-2.5',supportsImages:false});
    const policy=JSON.parse(await readFile(join(path,'opencode.json'),'utf8'));
    assert.equal(policy.provider.cursor.models['composer-2.5'].attachment,false);
    assert.deepEqual(policy.provider.cursor.models['composer-2.5'].modalities.input,['text']);
    const args=openCodeSandboxArgs({cwd:'/work/job/candidate',policyPath:path,hideEvidenceImages:true});
    const masked=args.indexOf('/work/job/candidate/.repair-evidence');
    assert.equal(args[masked-1],'--tmpfs');assert.equal(args[masked+1],'--remount-ro');
    await chmod(path,0o755);
  } finally {await rm(root,{recursive:true,force:true})}
});
