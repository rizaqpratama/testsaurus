import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { buildAllowsPublication, buildDiagnosisComplete, newRepairBuild, type AutomationRepairEvidenceBundle } from '@testsaurus/shared';
import { AutomationRepairEvidenceSnapshotService, repairEvidenceScope } from './automation-repair-evidence-snapshot.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { prepareRepairPass } from './automation-repair-revalidation';
import { acceptBuildCheckpoint, buildUsage } from './automation-repair-build';
import { repairTextBudgets } from './automation-repair-evidence-selection';
import { triage } from './automation-repair-test-fixtures';

const usage = { inputTokens:1000,cachedInputTokens:900,outputTokens:20,reasoningTokens:15,textOutputTokens:5,requestCount:2,maxContextTokens:600 };
function jobFixture(count=20) {
  return {id:10,protocolVersion:2,status:'running',phase:'triaging',attemptCount:1,sourceCommit:'a'.repeat(40),
    executionCommit:'a'.repeat(40),repositoryOwner:'team',repositoryName:'tests',executionId:359,
    testRunId:161,leaseToken:'lease',leaseExpiresAt:new Date(Date.now()+60_000),archivedToJobId:null,
    failures:Array.from({length:count},(_,i)=>({itemId:i+1,refId:`TC-${i+1}`})),
    buildState:newRepairBuild(Array.from({length:count},(_,i)=>i+1)),patchDiff:null} as AutomationRepairJob;
}
function completeReview(job: AutomationRepairJob) {
  for (const batch of job.buildState!.batches) {
    batch.findings=batch.itemIds.map(itemId=>({itemId,triage:{...triage,
      action:itemId>=16&&itemId<=19?'repair':'investigate',confidence:itemId>=16&&itemId<=19?'high':'medium'}}));
    batch.triageAttempt=1;batch.triageUsage={triage:usage};batch.triageExecutionId=`review-${batch.index}`;
    batch.evidenceSnapshot={version:1,key:`snapshot-${batch.index}`,sha256:'b'.repeat(64),
      sourceCommit:job.sourceCommit!,createdAt:new Date().toISOString(),scopeHash:repairEvidenceScope(job,batch.itemIds)};
  }
}

describe('repair-10-shaped targeted revalidation',()=>{
  it('reuses 16 non-repair findings and schedules only the four original candidates, without duplicating usage',()=>{
    const job=jobFixture();completeReview(job);
    const state=prepareRepairPass(job);
    expect(state.batches.map(batch=>batch.itemIds.length-batch.findings.length)).toEqual([0,0,0,4]);
    expect(state.batches.flatMap(batch=>batch.reusedFindings??[])).toHaveLength(16);
    expect(buildUsage(state).triage?.inputTokens).toBe(4000);
    expect(buildUsage(state,2)).toEqual({});
    job.buildState=state;job.attemptCount=2;
    const result=acceptBuildCheckpoint(job,{leaseToken:'lease',stage:'triage',batchIndex:3,revision:0,
      executionId:'new-execution',evidenceSha256:'b'.repeat(64),usage:{triage:usage},
      findings:[16,17,18,19].map(itemId=>({itemId,triage:{...triage,action:'investigate',confidence:'medium'}}))});
    expect(buildDiagnosisComplete(result.state)).toBe(true);
    expect(result.state.batches.flatMap(batch=>batch.findings)).toHaveLength(20);
    expect(buildAllowsPublication(result.state)).toBe(false);
    expect(result.state.batches.every(batch=>batch.repaired)).toBe(true);
    expect(buildUsage(result.state,2).triage?.inputTokens).toBe(1000);
  });
  it.each(['source','failure','schema','missing'] as const)('invalidates reuse when %s changes',kind=>{
    const job=jobFixture();completeReview(job);
    if(kind==='source')job.sourceCommit='c'.repeat(40);
    if(kind==='failure')job.failures[0].refId='changed';
    if(kind==='schema')for(const batch of job.buildState!.batches)batch.evidenceSnapshot!.scopeHash='d'.repeat(64);
    if(kind==='missing')for(const batch of job.buildState!.batches)delete batch.evidenceSnapshot;
    const state=prepareRepairPass(job);
    expect(state.batches.flatMap(batch=>batch.findings)).toEqual([]);
  });
  it('keeps legacy jobs on full reassessment',()=>{
    const job=jobFixture();completeReview(job);delete job.buildState!.optimizationVersion;
    const state=prepareRepairPass(job);
    expect(state.optimizationVersion).toBeUndefined();expect(state.batches.every(batch=>!batch.findings.length)).toBe(true);
  });
});

describe('independent durable triage checkpoints',()=>{
  it('accepts later batches first, tolerates stale global revisions, and makes identical replays idempotent',()=>{
    const job=jobFixture();
    const dto={leaseToken:'lease',stage:'triage' as const,batchIndex:3,revision:0,executionId:'call-4',usage:{triage:usage},
      findings:[16,17,18,19,20].map(itemId=>({itemId,triage}))};
    job.buildState=acceptBuildCheckpoint(job,dto).state;
    const revision=job.buildState.revision;
    const replay=acceptBuildCheckpoint(job,{...dto,revision:999});
    expect(replay.state.revision).toBe(revision);expect(buildUsage(replay.state).triage?.inputTokens).toBe(1000);
    expect(()=>acceptBuildCheckpoint(job,{...dto,usage:{triage:{...usage,inputTokens:1001}}})).toThrow(/differently/);
    expect(()=>acceptBuildCheckpoint(job,{...dto,batchIndex:0,findings:[1,2,3,4,5].map(itemId=>({itemId,triage}))})).not.toThrow();
  });
  it('binds acceptance to the immutable evidence checksum',()=>{
    const job=jobFixture();completeReview(job);const batch=job.buildState!.batches[0];batch.findings=[];
    expect(()=>acceptBuildCheckpoint(job,{leaseToken:'lease',stage:'triage',batchIndex:0,revision:0,evidenceSha256:'f'.repeat(64),
      findings:[1,2,3,4,5].map(itemId=>({itemId,triage}))})).toThrow(/saved evidence/);
  });
  it('still requires sequential cumulative patches and complete diagnosis',()=>{
    const job=jobFixture();job.buildState!.stage='repair';
    expect(()=>acceptBuildCheckpoint(job,{leaseToken:'lease',stage:'repair',batchIndex:0,revision:0,outcomes:[]})).toThrow(/Diagnose every/);
    completeReview(job);
    expect(()=>acceptBuildCheckpoint(job,{leaseToken:'lease',stage:'repair',batchIndex:3,revision:0,outcomes:[]})).toThrow(/in order/);
  });
});

function snapshotFixture() {
  const job=jobFixture(5),objects=new Map<string,Buffer>();
  const evidence:AutomationRepairEvidenceBundle={executionContext:null,history:[],attachments:[],limitations:['Recorded evidence only']};
  const collector={collect:vi.fn().mockResolvedValue(evidence)};
  const storage={upload:vi.fn(async(bytes:Buffer,key:string)=>{objects.set(key,bytes);}),
    delete:vi.fn(async(key:string)=>{objects.delete(key);}),
    getObjectStream:vi.fn(async(key:string)=>({body:Readable.from([objects.get(key)!])}))};
  const repo={createQueryBuilder:()=>({setLock(){return this;},where(){return this;},async getOne(){return structuredClone(job);}}),
    update:vi.fn(async(_where:unknown,values:Partial<AutomationRepairJob>)=>{Object.assign(job,values);return{affected:1};})};
  let pending=Promise.resolve<unknown>(undefined);
  const source={transaction:vi.fn((callback:(manager:unknown)=>unknown)=>{const task=pending.then(()=>callback({getRepository:()=>repo}));pending=task.catch(()=>{});return task;})};
  const service=new AutomationRepairEvidenceSnapshotService(source as never,collector as never,storage as never);
  return{job,objects,evidence,collector,storage,source,service};
}
describe('immutable evidence snapshot persistence',()=>{
  it('publishes one snapshot under concurrent requests and reuses it without collecting live evidence again',async()=>{
    const f=snapshotFixture();
    const [first,second]=await Promise.all([f.service.collect(structuredClone(f.job),0),f.service.collect(structuredClone(f.job),0)]);
    expect(first.evidenceSha256).toBe(second.evidenceSha256);expect(f.objects.size).toBe(1);
    const calls=f.collector.collect.mock.calls.length;
    await f.service.collect(f.job,0);expect(f.collector.collect).toHaveBeenCalledTimes(calls);
    const snapshot=f.job.buildState!.batches[0].evidenceSnapshot!;
    expect(snapshot.sha256).toBe(createHash('sha256').update(f.objects.get(snapshot.key)!).digest('hex'));
  });
  it('rejects lost leases, corrupted bytes and changed baseline scope',async()=>{
    const f=snapshotFixture(),stale=structuredClone(f.job);f.job.leaseToken='new-lease';
    await expect(f.service.collect(stale,0)).rejects.toThrow(/lease/);
    await f.service.collect(f.job,0);const snapshot=f.job.buildState!.batches[0].evidenceSnapshot!;
    f.objects.set(snapshot.key,Buffer.from('{}'));await expect(f.service.collect(f.job,0)).rejects.toThrow(/checksum/);
    f.job.sourceCommit='c'.repeat(40);await expect(f.service.collect(f.job,0)).rejects.toThrow(/scope changed/);
  });
  it('keeps the object when the transaction response is lost after persistence',async()=>{
    const f=snapshotFixture(),transaction=f.source.transaction.getMockImplementation()!;
    f.source.transaction.mockImplementationOnce(async callback=>{await transaction(callback);throw Error('commit response lost');});
    await expect(f.service.collect(f.job,0)).rejects.toThrow(/response lost/);
    expect(f.objects.size).toBe(1);expect(f.storage.delete).not.toHaveBeenCalled();
    await expect(f.service.collect(f.job,0)).resolves.toMatchObject({evidence:f.evidence});
  });
});
it('allocates text budgets across cases and evidence types before network logs are read',()=>{
  const records=[1,2,3,4].map((id,index)=>({id,testRunItemId:index<2?1:2,originalName:index%2?'browser-console':'browser-network',mimeType:'text/plain',size:100000}));
  expect([...repairTextBudgets(records).values()]).toEqual([50000,50000,50000,50000]);
});
