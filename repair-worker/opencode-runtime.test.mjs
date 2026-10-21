import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,rm,chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readAgentConfiguration,selectPrimaryRoute,openCodeEnvironment,openCodeSandboxArgs,prepareOpenCodePolicy,REPOSITORY_AGENT_CONFIG } from './opencode-runtime.mjs';

test('DeepSeek is opt-in, requires its own key, and is primary only for image evidence',()=>{
  const env={CURSOR_API_KEY:'synthetic-cursor',GEMINI_API_KEY:'synthetic-google'};
  const original=readAgentConfiguration({...env,DEEPSEEK_API_KEY:'unused-key'});
  assert.equal(original.imagePrimary,null);
  assert.equal(selectPrimaryRoute(original,{hasImages:true}).provider,'cursor');
  assert.throws(()=>readAgentConfiguration({...env,REPAIR_DEEPSEEK_ENABLED:'yes'}),/REPAIR_DEEPSEEK_ENABLED/);
  assert.throws(()=>readAgentConfiguration({...env,REPAIR_DEEPSEEK_ENABLED:'true'}),/DEEPSEEK_API_KEY/);
  const config=readAgentConfiguration({...env,REPAIR_DEEPSEEK_ENABLED:'true',DEEPSEEK_API_KEY:'synthetic-deepseek'});
  assert.equal(selectPrimaryRoute(config,{hasImages:false}).provider,'cursor');
  assert.equal(selectPrimaryRoute(config,{hasImages:true}).provider,'deepseek');
  assert.equal(config.imagePrimary.model,'deepseek-flash');
  const isolated=openCodeEnvironment(config.imagePrimary);
  assert.deepEqual(JSON.parse(isolated.OPENCODE_AUTH_CONTENT),{deepseek:{type:'api',key:'synthetic-deepseek'}});
  assert.equal(isolated.CURSOR_API_KEY,undefined);assert.equal(isolated.GEMINI_API_KEY,undefined);
});

test('DeepSeek uses the managed vision policy without Cursor plugins or embedded keys',async()=>{
  const root=await mkdtemp(join(tmpdir(),'deepseek-policy-'));
  try {
    const path=await prepareOpenCodePolicy(root,{provider:'deepseek',model:'deepseek-flash',triage:true});
    const policy=JSON.parse(await readFile(join(path,'opencode.json'),'utf8'));
    assert.equal(policy.model,'deepseek/deepseek-flash');assert.deepEqual(policy.plugin,['file:///app/opencode-budget-plugin.mjs']);
    assert.equal(policy.permission.edit,'deny');
    assert.equal(policy.agent.repair.steps,32);
    assert.equal(policy.provider.deepseek.options.repairMaxToolTurns,31);
    assert.equal(policy.provider.deepseek.models['deepseek-flash'].options.reasoningEffort,'high');
    assert.deepEqual(policy.provider.deepseek.models['deepseek-flash'].modalities.input,['text','image']);
    assert.equal(policy.provider.deepseek.npm,'file:///app/opencode-provider.mjs');
    await chmod(path,0o755);
  } finally {await rm(root,{recursive:true,force:true})}
});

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
    assert.deepEqual(policy.enabled_providers,['google']);assert.deepEqual(policy.plugin,['file:///app/opencode-budget-plugin.mjs']);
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

test('free primary uses only the public OpenCode credential and direct secondary requires its own key',()=>{
  const env={REPAIR_PRIMARY_PROVIDER:'opencode',DEEPSEEK_API_KEY:'direct-secret',GEMINI_API_KEY:'gemini-secret'};
  const config=readAgentConfiguration(env);
  assert.equal(config.primary.provider,'opencode');assert.equal(config.primary.model,'deepseek-v4.1-flash-free');
  assert.equal(config.primary.apiKey,'public');assert.equal(config.secondary.apiKey,'direct-secret');assert.equal(config.imagePrimary,null);
  assert.equal(selectPrimaryRoute(config,{hasImages:true}).provider,'opencode');
  assert.throws(()=>readAgentConfiguration({...env,DEEPSEEK_API_KEY:''}),/DEEPSEEK_API_KEY/);
  assert.throws(()=>readAgentConfiguration({...env,REPAIR_PRIMARY_PROVIDER:'arbitrary'}),/PRIMARY_PROVIDER/);
});
test('OpenCode free model resolves through the pinned CLI built-in provider',async()=>{
  const root=await mkdtemp(join(tmpdir(),'opencode-free-policy-'));
  try {
    const path=await prepareOpenCodePolicy(root,{provider:'opencode',model:'deepseek-v4.1-flash-free',triage:true});
    const policy=JSON.parse(await readFile(join(path,'opencode.json'),'utf8'));
    assert.equal(policy.provider.opencode.npm,undefined);
    assert.deepEqual(policy.enabled_providers,['opencode']);
    assert.equal(policy.model,'opencode/deepseek-v4.1-flash-free');
    assert.equal(policy.provider.opencode.models['deepseek-v4.1-flash-free'].tool_call,true);
    assert.equal(policy.permission.edit,'deny');
    await chmod(path,0o755);
  } finally {await rm(root,{recursive:true,force:true})}
});


test('direct primary handles text and images with isolated credentials and free secondary',()=>{
  const env={REPAIR_PRIMARY_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'direct-secret',GEMINI_API_KEY:'gemini-secret'};
  const config=readAgentConfiguration(env);
  assert.deepEqual([config.primary.provider,config.secondary.provider,config.fallback.provider],['deepseek','opencode','google']);
  assert.equal(config.primary.model,'deepseek-flash');
  assert.equal(config.secondary.model,'deepseek-v4.1-flash-free');
  assert.equal(config.secondary.apiKey,'public');assert.equal(config.imagePrimary,null);
  for(const hasImages of [false,true]) assert.equal(selectPrimaryRoute(config,{hasImages}).provider,'deepseek');
  assert.deepEqual(JSON.parse(openCodeEnvironment(config.primary).OPENCODE_AUTH_CONTENT),{deepseek:{type:'api',key:'direct-secret'}});
  assert.deepEqual(JSON.parse(openCodeEnvironment(config.secondary).OPENCODE_AUTH_CONTENT),{opencode:{type:'api',key:'public'}});
  assert.throws(()=>readAgentConfiguration({...env,DEEPSEEK_API_KEY:''}),/DEEPSEEK_API_KEY/);
  const withoutGemini=readAgentConfiguration({...env,REPAIR_GEMINI_FALLBACK_ENABLED:'false',GEMINI_API_KEY:''});
  assert.equal(withoutGemini.secondary.provider,'opencode');assert.equal(withoutGemini.fallback,null);
});
