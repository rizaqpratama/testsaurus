import { describe, it, expect, vi } from 'vitest';
import { newRepairBuild, type AutomationRepairProviderExecution } from '@testsaurus/shared';
import { upsertProviderExecution, assertCheckpointExecution } from './automation-repair-provider-executions';
import { AutomationRepairsService } from './automation-repairs.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { AutomationRepairsWorkerController } from './automation-repairs.controller';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AutomationRepairWorkerTokenGuard } from './automation-repair-worker-token.guard';
import { triage } from './automation-repair-test-fixtures';

const started: AutomationRepairProviderExecution & {status:'started'}={id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa414',phase:'triage',batch:0,sequence:1,
  provider:'cursor',requestedModel:'composer-2.5',status:'started',startedAt:'2026-10-20T00:00:00Z',usage:null};
const failed: AutomationRepairProviderExecution & {status:'failed'}={...started,status:'failed',finishedAt:'2026-10-20T00:00:01Z',failureKind:'quota',
  usage:{inputTokens:50,cachedInputTokens:20,outputTokens:3}};

describe('provider execution lifecycle',()=>{
  it('links accepted checkpoints to the right completed provider call',()=>{
    expect(()=>assertCheckpointExecution([{...failed,status:'completed'}],failed.id,'triage',0,false)).not.toThrow();
    expect(()=>assertCheckpointExecution([failed],failed.id,'triage',0,false)).toThrow('successful');
    expect(()=>assertCheckpointExecution([failed],failed.id,'repair',0,true)).toThrow('batch');
    expect(()=>assertCheckpointExecution([{...failed,phase:'repair'}],failed.id,'repair',0,true)).toThrow('successful');
    expect(()=>assertCheckpointExecution([{...failed,phase:'repair'}],failed.id,'repair',0,false)).not.toThrow();
  });
  it('deduplicates start/finish responses without losing failed-provider usage',()=>{
    const first=upsertProviderExecution([],started,1);
    expect(upsertProviderExecution(first,started,1)).toBe(first);
    const complete=upsertProviderExecution(first,failed,1);
    expect(upsertProviderExecution(complete,failed,1)).toBe(complete);
    expect(upsertProviderExecution(complete,started,1)).toBe(complete);
    expect(complete).toEqual([failed]);
  });
  it('rejects unstarted completion, changing identity, conflicting completion and duplicate sequence',()=>{
    expect(()=>upsertProviderExecution([],failed,1)).toThrow('not started');
    expect(()=>upsertProviderExecution([started],{...failed,provider:'google'},1)).toThrow('identity');
    expect(()=>upsertProviderExecution([failed],{...failed,usage:null},1)).toThrow('differently');
    expect(()=>upsertProviderExecution([started],{...started,id:'another-id'},1)).toThrow('sequence');
  });
  it('bounds batch sequences and rejects impossible accounting',()=>{
    expect(()=>upsertProviderExecution([],{...started,batch:1},1)).toThrow('batch');
    expect(()=>upsertProviderExecution([],{...started,sequence:6},1)).toThrow('sequence');
    expect(()=>upsertProviderExecution([started],{...failed,usage:{inputTokens:1,cachedInputTokens:2,outputTokens:0}},1)).toThrow('usage');
  });
});

function fixture({leased=true}={}) {
  const job={id:1,testRunId:2,attemptCount:1,status:'running',phase:'triaging',leaseToken:leased?'lease':'other',
    leaseExpiresAt:new Date(Date.now()+60000),protocolVersion:2,sourceCommit:'a'.repeat(40),patchDiff:null,
    failures:[{itemId:1}],buildState:{...newRepairBuild([1]),optimizationVersion:undefined},archivedToJobId:null};
  const attempt={id:9,runtimeMetadata:{harness:'opencode',requestedModel:'composer-2.5',fallbackModel:'gemini-fixture',imagePrimaryModel:undefined as string|undefined,executions:[]}};
  const qb={setLock:vi.fn().mockReturnThis(),where:vi.fn().mockReturnThis(),getOne:vi.fn(async()=>job)};
  const jobs={findOneBy:vi.fn(async()=>job),createQueryBuilder:vi.fn(()=>qb),update:vi.fn(async()=>({affected:1}))};
  const attempts={findOneBy:vi.fn(async()=>attempt),update:vi.fn()};
  const events={insert:vi.fn()};
  const transaction=vi.fn(async cb=>cb({getRepository:(entity:unknown)=>entity===AutomationRepairJob?jobs:entity===AutomationRepairAttempt?attempts:events}));
  const service=new AutomationRepairsService({transaction} as never,{} as never,{findOne:async()=>({repairAgentEnabled:true})} as never,
    {} as never,{} as never,jobs as never,events as never,{} as never,{assertJob:vi.fn()} as never,attempts as never);
  return {service,job,attempt,attempts,events,transaction};
}
describe('lease-fenced execution persistence',()=>{
  it('isolates fallback selection from another concurrently active triage batch',async()=>{
    const f=fixture();
    Object.assign(f.job.buildState,{optimizationVersion:1,batches:newRepairBuild([1,2,3,4,5,6]).batches});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:started});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:failed});
    const sibling={...started,id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa499',batch:1};
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:sibling});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage',batchIndex:0});
    expect(f.job.buildState.batches[0].providerSelection).toEqual({triage:'google'});
    expect(f.job.buildState.batches[1].providerSelection).toBeUndefined();
    expect(f.job.buildState.providerSelection).toBeUndefined();
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage',batchIndex:1})).rejects.toThrow(/authorizes/);
  });
  it('requires OpenCode checkpoints to reference an accepted execution while preserving legacy omission',async()=>{
    const f=fixture();
    await expect(f.service.checkpointBuild(1,{leaseToken:'lease',stage:'triage',batchIndex:0,revision:0,
      findings:[{itemId:1,triage}],usage:{triage:{inputTokens:1,cachedInputTokens:0,outputTokens:1}}})).rejects.toThrow(/must reference a provider execution/);

    f.attempt.runtimeMetadata.harness=undefined;
    await expect(f.service.checkpointBuild(1,{leaseToken:'lease',stage:'triage',batchIndex:0,revision:0,
      findings:[{itemId:1,triage}],usage:{triage:{inputTokens:1,cachedInputTokens:0,outputTokens:1}}})).resolves.toMatchObject({buildState:{revision:1}});
  });

  it('records DeepSeek as a separate primary and authorizes fallback only after its availability failure',async()=>{
    const f=fixture();f.attempt.runtimeMetadata.imagePrimaryModel='deepseek-flash';
    const vision={...started,provider:'deepseek' as const,requestedModel:'deepseek-flash'};
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:vision});
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'})).rejects.toThrow('authorizes');
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...failed,provider:'deepseek',requestedModel:'deepseek-flash'}});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'});
    expect(f.job.buildState.providerSelection).toEqual({triage:'google'});
    expect(f.events.insert).toHaveBeenCalledWith(expect.objectContaining({message:expect.stringContaining('DeepSeek unavailable')}));
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...started,id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa415',sequence:2,provider:'google',requestedModel:'gemini-fixture'}});
  });
  it('rejects DeepSeek unless declared by the worker and rejects different image primary models',async()=>{
    const f=fixture();
    const vision={...started,provider:'deepseek' as const,requestedModel:'deepseek-flash'};
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:vision})).rejects.toThrow('configuration');
    f.attempt.runtimeMetadata.imagePrimaryModel='deepseek-flash';
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...vision,requestedModel:'other-model'}})).rejects.toThrow('configuration');
  });
  it('persists failed primary and selects Gemini idempotently before admitting its execution',async()=>{
    const f=fixture();
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:started});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:failed});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'});
    expect(f.job.buildState.providerSelection).toEqual({triage:'google'});
    expect(f.events.insert).toHaveBeenCalledTimes(1);
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...started,id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa415',sequence:2,provider:'google',requestedModel:'gemini-fixture'}});
  });
  it('rejects unsupported fallback, different models and premature code preparation',async()=>{
    const f=fixture();
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'})).rejects.toThrow('authorizes');
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...started,provider:'google',requestedModel:'gemini-fixture'}})).rejects.toThrow('not selected');
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...started,requestedModel:'other'}})).rejects.toThrow('configuration');
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...started,phase:'repair'}})).rejects.toThrow('not authorized');
  });
  it.each(['opencode','deepseek'] as const)('persists the ordered %s primary chain and rejects skipping or returning to primary',async(primaryProvider)=>{
    const f=fixture();
    const secondaryProvider: 'opencode' | 'deepseek'=primaryProvider==='deepseek'?'opencode':'deepseek';
    const requestedModel=primaryProvider==='deepseek'?'deepseek-flash':'deepseek-v4.1-flash-free';
    const secondaryModel=secondaryProvider==='deepseek'?'deepseek-flash':'deepseek-v4.1-flash-free';
    Object.assign(f.attempt.runtimeMetadata,{primaryProvider,requestedModel,secondaryModel});
    const primary={...started,provider:primaryProvider,requestedModel};
    const secondary={...started,id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa415',sequence:3,provider:secondaryProvider,requestedModel:secondaryModel};
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:secondary})).rejects.toThrow('not selected');
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:primary});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...primary,status:'failed',finishedAt:failed.finishedAt,failureKind:'rate_limit'}});
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'})).rejects.toThrow('authorizes');
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage',fallbackProvider:secondaryProvider});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage',fallbackProvider:secondaryProvider});
    expect(f.events.insert).toHaveBeenCalledTimes(1);
    expect(f.job.buildState.providerSelection).toEqual({triage:secondaryProvider});
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...secondary,requestedModel:'other-model'}})).rejects.toThrow('configuration');
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:secondary});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...secondary,status:'failed',finishedAt:failed.finishedAt,failureKind:'quota'}});
    await f.service.recordProviderExecution(1,{leaseToken:'lease',selectFallbackFor:'triage'});
    expect(f.job.buildState.providerSelection).toEqual({triage:'google'});
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...primary,id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa416',sequence:4}})).rejects.toThrow('advanced');
    await f.service.recordProviderExecution(1,{leaseToken:'lease',execution:{...started,id:'759d4e9a-1a4b-4fde-87e7-53b9d50aa416',sequence:4,provider:'google',requestedModel:'gemini-fixture'}});
  });
  it('rejects lost leases before accessing execution state',async()=>{
    const f=fixture({leased:false});
    await expect(f.service.recordProviderExecution(1,{leaseToken:'lease',execution:started})).rejects.toThrow('lease');
    expect(f.transaction).not.toHaveBeenCalled();
  });
  it('advertises capability without weakening the controller worker guard',()=>{
    const c=new AutomationRepairsWorkerController({} as never,{} as never,{} as never);
    expect(c.capabilities()).toMatchObject({providerExecutionVersion:1,providerFallback:true,harnesses:['opencode'],providers:['cursor','google','deepseek','opencode'],orderedProviderFallback:true,directDeepSeekPrimary:true});
    expect(Reflect.getMetadata(GUARDS_METADATA,AutomationRepairsWorkerController)).toContain(AutomationRepairWorkerTokenGuard);
  });
});
