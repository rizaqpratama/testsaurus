import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DataSource, type FindOperator } from 'typeorm';
import { AutomationRepairPublisherService } from './automation-repair-publisher.service';
import { AutomationRepairsService } from './automation-repairs.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { newRepairBuild, REPAIR_INVESTIGATION_BATCH_SIZE, REPAIR_INVESTIGATION_CASE_LIMIT } from '@testsaurus/shared';

function legacyBuild(count:number) {
  const state=newRepairBuild(Array.from({length:count},(_,i)=>i+1));
  delete state.optimizationVersion;delete state.caseLimit;delete state.excludedItemIds;delete state.stage;
  state.batches=Array.from({length:Math.ceil(count/20)},(_,index)=>({index,itemIds:Array.from({length:Math.min(20,count-index*20)},(_,i)=>index*20+i+1),findings:[],outcomes:[],repaired:false}));
  return state;
}


const databaseUrl = process.env.REPAIR_TEST_DATABASE_URL;
const postgres = databaseUrl ? describe : describe.skip;

postgres('one investigation per build (PostgreSQL)', () => {
  let source: DataSource;
  let admin: DataSource;
  let service: AutomationRepairsService;
  const schema = `repair_once_${randomUUID().replaceAll('-', '')}`;
  const jobs = () => source.getRepository(AutomationRepairJob);
  const execution = (id: number) => ({ id, testRunId: 116, executionIndex: id,
    status: 'failed', finishedAt: new Date(), repairReportsReadyAt: new Date(), branch: 'master', githubRepoOwner: 'team', githubRepoName: 'tests', commit: 'a'.repeat(40) });
  let failureTotal = 18;
  const items = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, testCaseId: index + 1,
    tcRefId: `TC-${index + 1}`, snapshotTitle: `Failed scenario ${index + 1}`, executionStatus: 'failed', artifacts: [] }));

  beforeAll(async () => {
    admin = new DataSource({ type: 'postgres', url: databaseUrl });
    await admin.initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    source = new DataSource({ type: 'postgres', url: databaseUrl,
      entities: [AutomationRepairJob, AutomationRepairAttempt, AutomationRepairJobEvent],
      extra: { options: `-c search_path=${schema},public` } });
    await source.initialize();
    await source.query('CREATE TABLE test_run_executions (id integer PRIMARY KEY, "testRunId" integer NOT NULL)');
    await source.query('INSERT INTO test_run_executions VALUES (1,116), (2,116)');
    await source.query('CREATE TABLE test_runs (id integer PRIMARY KEY, "repairAgentEnabled" boolean NOT NULL)');
    await source.query('INSERT INTO test_runs VALUES (116,true)');
    for (const table of ['automation_repair_jobs', 'automation_repair_attempts', 'automation_repair_job_events']) {
      await source.query(`CREATE TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
      await source.query(`CREATE SEQUENCE ${table}_ids`);
      await source.query(`ALTER TABLE ${table} ALTER COLUMN id SET DEFAULT nextval('${table}_ids')`);
    }
    service = new AutomationRepairsService(source, {} as never,
      { findOne: vi.fn().mockResolvedValue({ id: 116, projectId: 1, executionMode: 'automated', repairAgentEnabled: true }) } as never,
      { findOne: vi.fn(async ({ where }) => where.testRunId === 116 && [1, 2].includes(where.id) ? execution(where.id) : null) } as never,
      { find: vi.fn(async ({ where }) => where.id ? items.filter((item) => (where.id as FindOperator<number[]>).value.includes(item.id)) : items.slice(0,failureTotal)) } as never,
      jobs(), source.getRepository(AutomationRepairJobEvent),
      { recordWorker: vi.fn(), get: vi.fn().mockResolvedValue({ sourceMode: 'latest_branch', baseBranch: 'master', publishingConfigured: true }) } as never,
      { assignment: () => ({ projectIds: [1], repositories: null }), assertJob: vi.fn() } as never, source.getRepository(AutomationRepairAttempt));
  });
  beforeEach(async () => {
    failureTotal = 18;
    await source.query('TRUNCATE automation_repair_jobs, automation_repair_attempts, automation_repair_job_events CASCADE');
  });
  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
    if (admin?.isInitialized) { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.destroy(); }
  });

  // Legacy checkpoint/recovery coverage; optimized concurrency is exercised separately.
  const queue = async (executionId = 1, baseBranch = 'master') => {
    const result = await service.createForExecution(116, 1, { executionId, baseBranch });
    const saved = await jobs().findOneByOrFail({id:result.id});
    delete saved.buildState!.optimizationVersion;
    await jobs().update(saved.id,{buildState:saved.buildState});
    return result;
  };
  it('lets two workers claim different jobs concurrently with independent leases',async()=>{
    const first=await queue(1),second=await queue(2);
    const claims=await Promise.all(['slot-one','slot-two'].map(workerId=>service.claim({workerId,protocolVersion:2})));
    expect(claims.every(Boolean)).toBe(true);
    expect(new Set(claims.map(job=>job!.id))).toEqual(new Set([first.id,second.id]));
    expect(claims[0]!.leaseToken).not.toBe(claims[1]!.leaseToken);
  });
  it.each([18,45,60])('caps investigation work while retaining all %s failure snapshots and deduplicating concurrent triggers', async (count) => {
    failureTotal = count;
    const result = await Promise.all([queue(),queue(1,'another-branch')]);
    expect(result[0].id).toBe(result[1].id);
    expect(await jobs().count()).toBe(1);
    const saved = await jobs().findOneByOrFail({ id: result[0].id });
    expect(saved.failures).toHaveLength(count);
    const selected = Math.min(count, REPAIR_INVESTIGATION_CASE_LIMIT);
    expect(saved.buildState!.batches.map((batch) => batch.itemIds.length)).toEqual(
      Array.from({ length: Math.ceil(selected / REPAIR_INVESTIGATION_BATCH_SIZE) }, (_, index) =>
        Math.min(REPAIR_INVESTIGATION_BATCH_SIZE, selected - index * REPAIR_INVESTIGATION_BATCH_SIZE)),
    );
    expect(saved.buildState!.excludedItemIds).toHaveLength(Math.max(0,count-REPAIR_INVESTIGATION_CASE_LIMIT));
    expect(result[0].progress).toMatchObject({total:selected,totalFailures:count,excluded:Math.max(0,count-REPAIR_INVESTIGATION_CASE_LIMIT)});
    expect(result[0].cases.filter(item=>item.investigationStatus==='excluded_by_limit')).toHaveLength(Math.max(0,Math.min(count,50)-REPAIR_INVESTIGATION_CASE_LIMIT));
    expect(result[0].cases).toHaveLength(Math.min(count,50));
    if (count === 60) {
      expect((await service.getForRun(116,result[0].id,50)).cases).toHaveLength(10);
      expect(result[0].hasMoreCases).toBe(true);
    }
    await queue(2);
    expect(await jobs().count()).toBe(2);
  });
  it.each(['queued','running','failed','needs_human','cancelled','triaged','patch_ready'] as const)('never opens another investigation after %s', async (status) => {
    const first = await queue(); await jobs().update(first.id,{ status });
    expect((await queue(1,'changed')).id).toBe(first.id);
    await expect(service.retryForRun(116,first.id)).rejects.toThrow(/once per build/);
    expect(await jobs().count()).toBe(1);
  });
  it('serializes explicit retry of an unaccepted report and retains the prior attempt',async()=>{
    const first=await queue();
    const claimed=(await service.claim({workerId:'first-worker',protocolVersion:2}))!;
    const diagnosis='OpenCode returned an invalid structured report; no code change was accepted';
    await service.complete(claimed.id,{leaseToken:claimed.leaseToken!,status:'failed',diagnosis,report:''});
    const results=await Promise.allSettled([service.retryForRun(116,first.id),service.retryForRun(116,first.id)]);
    expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);
    expect(await jobs().findOneByOrFail({id:first.id})).toMatchObject({status:'queued',attemptCount:1,errorMessage:null,publicationRequestedAt:null});
    const next=(await service.claim({workerId:'replacement-worker',protocolVersion:2}))!;
    expect(next.id).toBe(first.id);expect(next.leaseToken).not.toBe(claimed.leaseToken);
    expect((await source.getRepository(AutomationRepairAttempt).find({order:{attemptNumber:'ASC'}})).map(attempt=>({number:attempt.attemptNumber,status:attempt.status,diagnosis:attempt.diagnosis})))
      .toEqual([{number:1,status:'failed',diagnosis},{number:2,status:'running',diagnosis:null}]);
    await expect(service.heartbeat(first.id,{leaseToken:claimed.leaseToken!,phase:'triaging'})).rejects.toThrow();
  });
  it.each(['findings','patch','publication','other_error'] as const)('rejects report retry with %s already present',async kind=>{
    const first=await queue();const saved=await jobs().findOneByOrFail({id:first.id});
    saved.status='failed';saved.errorMessage='OpenCode returned an invalid structured report [json_syntax]; no code change was accepted';
    if(kind==='findings'){const {triage}=await import('./automation-repair-test-fixtures');saved.buildState!.batches[0].findings=[{itemId:1,triage}];}
    if(kind==='patch')saved.patchDiff='existing patch';
    if(kind==='publication')saved.publicationRequestedAt=new Date();
    if(kind==='other_error')saved.errorMessage='An unrelated failure';
    await jobs().save(saved);
    await expect(service.retryForRun(116,first.id)).rejects.toThrow(/once per build/);
    expect((await jobs().findOneByOrFail({id:first.id})).status).toBe('failed');
  });
  it('preserves legacy mixed-checkpoint authorization and explicit publication behavior', async () => {
    failureTotal = 45; const first = await queue();
    await jobs().update(first.id,{buildState:legacyBuild(45)});
    const claim = await service.claim({ workerId: 'test', protocolVersion: 2 });
    expect(claim!.id).toBe(first.id);
    // A build already started by the previous orchestration has no review stage.
    // It may finish its saved patch, but publication still requires a QA request.
    await jobs().update(first.id, { buildState: { ...claim!.buildState!, stage: undefined } });
    await service.heartbeat(first.id,{ leaseToken:claim!.leaseToken!,phase:'preparing',resolvedCommit:'a'.repeat(40) });
    let state = claim!.buildState!;
    const { triage } = await import('./automation-repair-test-fixtures');
    for (const batch of state.batches) {
      const result = await service.checkpointBuild(first.id,{ leaseToken: claim!.leaseToken!, batchIndex: batch.index, revision: state.revision, stage: 'triage', findings: batch.itemIds.map((itemId) => ({ itemId, triage: { ...triage, cause: itemId % 2 ? 'automation_defect' : 'environment', action: itemId % 2 ? 'repair' : 'investigate' } })), usage: { triage: { inputTokens: 10,cachedInputTokens: 0,outputTokens: 2 } } });
      state = result.buildState;
    }
    const patchDiff = 'diff --git a/tests/test.py b/tests/test.py\n--- a/tests/test.py\n+++ b/tests/test.py\n@@ -1 +1 @@\n-old\n+new\n';
    for (const batch of state.batches) {
      const result = await service.checkpointBuild(first.id,{ leaseToken: claim!.leaseToken!, batchIndex: batch.index, revision: state.revision, stage: 'repair', patchDiff, outcomes: batch.itemIds.filter((id) => id % 2).map((itemId) => ({ itemId,status: 'prepared', summary: 'Updated the mismatched automation selector.' })), usage: { repair: { inputTokens: 5,cachedInputTokens: 0,outputTokens: 1 } } });
      state = result.buildState;
    }
    await service.finishBuild(first.id,claim!.leaseToken!);
    const saved = await jobs().findOneByOrFail({ id: first.id });
    expect(saved).toMatchObject({ status: 'patch_ready', publicationStatus: 'off', publicationRequestedAt: null, patchDiff });
    expect((await service.getForRun(116,first.id)).progress).toMatchObject({ total: 45,reviewed:45,prepared:23,needsAction:22,complete:true });
    expect(saved.result!.usage).toMatchObject({ triage: { inputTokens:30 },repair: { inputTokens:15 } });
    const credentials = { tokenForRepository: vi.fn().mockRejectedValue(new Error('Synthetic publisher: no external GitHub call')) };
    const publisher = new AutomationRepairPublisherService(source, jobs(), source.getRepository(AutomationRepairJobEvent),
      { get: vi.fn().mockResolvedValue({ publishingConfigured: true }) } as never, {} as never, {} as never,
      { findOneBy: vi.fn().mockResolvedValue({ repairAgentEnabled: true }) } as never, credentials as never);
    await publisher.publishPending();
    expect(credentials.tokenForRepository).not.toHaveBeenCalled();
    await publisher.queueForRun(116, first.id);
    expect(await jobs().findOneByOrFail({ id: first.id })).toMatchObject({ publicationStatus: 'pending', publicationRequestedAt: expect.any(Date) });
    await publisher.publishPending();
    expect(credentials.tokenForRepository).toHaveBeenCalledOnce();
    expect(await jobs().findOneByOrFail({ id: first.id })).toMatchObject({ publicationStatus: 'failed', patchDiff });

    await expect(service.finishBuild(first.id,claim!.leaseToken!)).rejects.toThrow();
    expect(await jobs().count()).toBe(1);
  });
  it('pauses after summary, handles concurrent QA clicks once, and queues publication only after an authorized patch', async () => {
    failureTotal = 2;
    const first = await queue();
    const review = (await service.claim({ workerId: 'review', protocolVersion: 2 }))!;
    await service.heartbeat(first.id,{leaseToken:review.leaseToken!,phase:'preparing',resolvedCommit:'a'.repeat(40)});
    const {triage} = await import('./automation-repair-test-fixtures');
    let state = (await service.checkpointBuild(first.id, { leaseToken: review.leaseToken!, stage:'triage', revision:0, batchIndex:0,
      findings: [1,2].map(itemId=>({itemId,triage})), usage:{triage:{inputTokens:7,cachedInputTokens:0,outputTokens:1}} })).buildState;
    await expect(service.checkpointBuild(first.id,{leaseToken:review.leaseToken!,stage:'repair',revision:state.revision,batchIndex:0,outcomes:[]})).rejects.toThrow(/QA must request/);
    await service.finishBuild(first.id,review.leaseToken!);
    expect(await jobs().findOneByOrFail({id:first.id})).toMatchObject({status:'triaged',patchDiff:null,publicationRequestedAt:null,publicationStatus:'off'});
    await expect(service.requestFixForRun(999,first.id)).rejects.toThrow(/not found/);
    await Promise.all([service.requestFixForRun(116,first.id),service.requestFixForRun(116,first.id)]);
    let saved = await jobs().findOneByOrFail({id:first.id});
    expect(saved.buildState!.reviewedBatches![0].findings).toHaveLength(2);
    expect(saved.buildState!.batches[0].findings).toHaveLength(0);
    expect(saved).toMatchObject({status:'queued',publicationRequestedAt:expect.any(Date)});
    expect((await service.getForRun(116,first.id)).cases[0].finding).toMatchObject({cause:'automation_defect'});
    const repair = (await service.claim({ workerId:'repair',protocolVersion:2 }))!;
    expect(repair.attemptCount).toBe(2);
    state = (await service.checkpointBuild(first.id,{leaseToken:repair.leaseToken!,stage:'triage',revision:repair.buildState!.revision,batchIndex:0,
      findings:[{itemId:1,triage},{itemId:2,triage:{...triage,cause:'api_or_application',action:'investigate'}}],usage:{triage:{inputTokens:10,cachedInputTokens:0,outputTokens:1}}})).buildState;
    const patchDiff='diff --git a/tests/test.py b/tests/test.py\n--- a/tests/test.py\n+++ b/tests/test.py\n@@ -1 +1 @@\n-old\n+new\n';
    await service.checkpointBuild(first.id,{leaseToken:repair.leaseToken!,stage:'repair',revision:state.revision,batchIndex:0,patchDiff,outcomes:[{itemId:1,status:'prepared',summary:'Fixed locator'}],usage:{repair:{inputTokens:5,cachedInputTokens:0,outputTokens:1}}});
    await service.finishBuild(first.id,repair.leaseToken!);
    saved=await jobs().findOneByOrFail({id:first.id});
    expect(saved).toMatchObject({status:'patch_ready',publicationStatus:'pending',publicationRequestedAt:expect.any(Date),patchDiff});
    expect(saved.result!.usage).toMatchObject({triage:{inputTokens:17},repair:{inputTokens:5}});
    const report=await service.getForRun(116,first.id);
    expect(report.repairRequested).toBe(true);
    expect(report.attempts.map(a=>a.result!.usage!.triage!.inputTokens)).toEqual([7,10]);
    expect(await jobs().count()).toBe(1);
  });
  it('records a QA-requested preparation blocker without queuing an empty PR', async () => {
    failureTotal=2; const first=await queue();
    const {triage}=await import('./automation-repair-test-fixtures');
    const explain={...triage,cause:'unknown' as const,action:'investigate' as const};
    const reviewClaim=(await service.claim({workerId:'review',protocolVersion:2}))!;
    await service.heartbeat(first.id,{leaseToken:reviewClaim.leaseToken!,phase:'preparing',resolvedCommit:'a'.repeat(40)});
    await service.checkpointBuild(first.id,{leaseToken:reviewClaim.leaseToken!,stage:'triage',revision:reviewClaim.buildState!.revision,batchIndex:0,
      findings:[{itemId:1,triage},{itemId:2,triage:explain}]});
    await service.finishBuild(first.id,reviewClaim.leaseToken!);
    await service.requestFixForRun(116,first.id);

    const repairClaim=(await service.claim({workerId:'repair',protocolVersion:2}))!;
    await service.heartbeat(first.id,{leaseToken:repairClaim.leaseToken!,phase:'preparing',resolvedCommit:'a'.repeat(40)});
    await service.checkpointBuild(first.id,{leaseToken:repairClaim.leaseToken!,stage:'triage',revision:repairClaim.buildState!.revision,batchIndex:0,
      findings:[1,2].map(itemId=>({itemId,triage:explain}))});
    await service.finishBuild(first.id,repairClaim.leaseToken!);
    expect(await jobs().findOneByOrFail({id:first.id})).toMatchObject({status:'needs_human',publicationStatus:'failed',patchDiff:null,publicationError:expect.stringContaining('No safe automation fix')});
    await service.requestFixForRun(116,first.id);
    expect((await jobs().findOneByOrFail({id:first.id})).status).toBe('needs_human');
  });
  it('rejects a draft PR request when the initial review has no eligible automation fix', async () => {
    failureTotal=2; const first=await queue();
    const {triage}=await import('./automation-repair-test-fixtures');
    const explain={...triage,cause:'unknown' as const,action:'investigate' as const};
    const claim=(await service.claim({workerId:'worker',protocolVersion:2}))!;
    await service.heartbeat(first.id,{leaseToken:claim.leaseToken!,phase:'preparing',resolvedCommit:'a'.repeat(40)});
    await service.checkpointBuild(first.id,{leaseToken:claim.leaseToken!,stage:'triage',revision:claim.buildState!.revision,batchIndex:0,
      findings:[1,2].map(itemId=>({itemId,triage:explain}))});
    await service.finishBuild(first.id,claim.leaseToken!);
    await expect(service.requestFixForRun(116,first.id)).rejects.toThrow(/No automation fix/);
    expect(await jobs().findOneByOrFail({id:first.id})).toMatchObject({status:'triaged',publicationStatus:'off',publicationRequestedAt:null,patchDiff:null});
  });
  it('rolls back the build job when event persistence fails', async () => {
    await source.query(`CREATE FUNCTION reject_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'event write failed'; END $$`);
    await source.query('CREATE TRIGGER reject_event BEFORE INSERT ON automation_repair_job_events FOR EACH ROW EXECUTE FUNCTION reject_event()');
    try { await expect(queue()).rejects.toThrow(/event write failed/); expect(await jobs().count()).toBe(0); }
    finally { await source.query('DROP TRIGGER reject_event ON automation_repair_job_events'); await source.query('DROP FUNCTION reject_event()'); }
    expect((await queue()).caseCount).toBe(18);
  });
  it('fences old workers and resumes checkpoints under a new lease without double-counting usage', async () => {
    failureTotal=45; const first=await queue();
    await jobs().update(first.id,{buildState:legacyBuild(45)});
    expect(await service.claim({workerId:'old',protocolVersion:1})).toBeNull();
    const claim=await service.claim({workerId:'v2',protocolVersion:2});
    await service.heartbeat(first.id,{leaseToken:claim!.leaseToken!,phase:'preparing',resolvedCommit:'b'.repeat(40)});
    const {triage}=await import('./automation-repair-test-fixtures');
    const explain={...triage,cause:'environment' as const,action:'investigate' as const};
    await service.checkpointBuild(first.id,{leaseToken:claim!.leaseToken!,stage:'triage',batchIndex:0,revision:0,findings:claim!.buildState!.batches[0].itemIds.map(itemId=>({itemId,triage:explain})),usage:{triage:{inputTokens:7,cachedInputTokens:0,outputTokens:1}}});
    await jobs().update(first.id,{leaseExpiresAt:new Date(Date.now()-1000)});
    const recovered=await service.claim({workerId:'replacement',protocolVersion:2});
    expect(recovered).toMatchObject({id:first.id,attemptCount:2,sourceCommit:'b'.repeat(40),buildState:{revision:1}});
    expect(recovered!.buildState!.batches[0].findings).toHaveLength(20);
    await expect(service.checkpointBuild(first.id,{leaseToken:claim!.leaseToken!,stage:'triage',batchIndex:1,revision:1,findings:[]})).rejects.toThrow(/lease/);
    let state=recovered!.buildState!;
    for(const batch of state.batches.slice(1))state=(await service.checkpointBuild(first.id,{leaseToken:recovered!.leaseToken!,stage:'triage',batchIndex:batch.index,revision:state.revision,findings:batch.itemIds.map(itemId=>({itemId,triage:explain})),usage:{triage:{inputTokens:5,cachedInputTokens:0,outputTokens:1}}})).buildState;
    await service.finishBuild(first.id,recovered!.leaseToken!);
    const report=await service.getForRun(116,first.id);
    expect(report.result!.usage!.triage!.inputTokens).toBe(17);
    expect(report.attempts.map(attempt=>attempt.result!.usage!.triage!.inputTokens)).toEqual([7,10]);
    expect(report).toMatchObject({status:'triaged',publicationStatus:'off',progress:{reviewed:45,complete:true}});
  });

  it('fences old workers and persists concurrent optimized checkpoints exactly once (PostgreSQL)',async()=>{
    failureTotal=20;
    const created=await service.createForExecution(116,1,{executionId:1,baseBranch:'master'});
    expect(await service.claim({workerId:'old-worker',protocolVersion:2})).toBeNull();
    const claim=(await service.claim({workerId:'optimized-worker',protocolVersion:2,runtimeMetadata:{repairOptimizationVersion:1}}))!;
    await service.heartbeat(created.id,{leaseToken:claim.leaseToken!,phase:'preparing',resolvedCommit:'a'.repeat(40)});
    const saved=await jobs().findOneByOrFail({id:created.id});
    const {repairEvidenceScope}=await import('./automation-repair-evidence-snapshot.service');
    for(const batch of saved.buildState!.batches)batch.evidenceSnapshot={version:1,key:`fixture-${batch.index}`,
      sha256:'b'.repeat(64),scopeHash:repairEvidenceScope(saved,batch.itemIds),sourceCommit:saved.sourceCommit!,createdAt:new Date().toISOString()};
    await jobs().update(saved.id,{buildState:saved.buildState});
    const {triage}=await import('./automation-repair-test-fixtures');
    const bodies=[...saved.buildState!.batches].reverse().map(batch=>({leaseToken:claim.leaseToken!,stage:'triage' as const,
      batchIndex:batch.index,revision:0,evidenceSha256:'b'.repeat(64),
      findings:batch.itemIds.map(itemId=>({itemId,triage:{...triage,action:'investigate' as const}})),
      usage:{triage:{inputTokens:1000,cachedInputTokens:900,outputTokens:20}}}));
    await Promise.all(bodies.map(body=>service.checkpointBuild(saved.id,body)));
    await service.checkpointBuild(saved.id,bodies[0]);
    const complete=await jobs().findOneByOrFail({id:saved.id});
    expect(complete.buildState!.revision).toBe(4);
    expect(complete.buildState!.batches.flatMap(batch=>batch.findings)).toHaveLength(20);
    expect(complete.result!.usage!.triage!.inputTokens).toBe(4000);
    await jobs().update(saved.id,{leaseExpiresAt:new Date(Date.now()-1000)});
    const recovered=(await service.claim({workerId:'replacement',protocolVersion:2,runtimeMetadata:{repairOptimizationVersion:1}}))!;
    expect(recovered.buildState!.batches.every(batch=>batch.findings.length===5)).toBe(true);
    await expect(service.checkpointBuild(saved.id,bodies[0])).rejects.toThrow(/lease/);
  });
  it('does not upgrade an old worker to optimization semantics during legacy batch migration',async()=>{
    const created=await queue();const saved=await jobs().findOneByOrFail({id:created.id});
    delete saved.buildState!.caseLimit;delete saved.buildState!.excludedItemIds;
    await jobs().update(saved.id,{buildState:saved.buildState});
    const claim=(await service.claim({workerId:'legacy-worker',protocolVersion:2}))!;
    expect(claim.buildState!.optimizationVersion).toBeUndefined();
    expect(claim.buildState!.caseLimit).toBe(20);
    expect(claim.buildState!.batches.every(batch=>batch.itemIds.length<=5)).toBe(true);
  });
});
