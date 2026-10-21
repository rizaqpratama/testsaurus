import { describe,it,expect } from 'vitest';
import { newRepairBuild, REPAIR_INVESTIGATION_BATCH_SIZE, REPAIR_INVESTIGATION_CASE_LIMIT, repairBuildProgress, type AutomationRepairTokenUsage, type RepairBuildState } from '@testsaurus/shared';
import { acceptBuildCheckpoint, buildUsage, hasInvalidRepairUsage } from './automation-repair-build';
import { triage } from './automation-repair-test-fixtures';
import type { AutomationRepairJob } from './automation-repair-job.entity';
const job = () => ({ protocolVersion: 2,buildState:{...newRepairBuild([1,2,3]),optimizationVersion:undefined,stage:'repair'},patchDiff:null } as AutomationRepairJob);
describe('per-execution investigation limit',()=>{
  it('selects only the first 20 saved failures and explicitly accounts for the remainder',()=>{
    const state=newRepairBuild(Array.from({length:60},(_,index)=>index+1));
    expect(REPAIR_INVESTIGATION_CASE_LIMIT).toBe(20);
    expect(REPAIR_INVESTIGATION_BATCH_SIZE).toBe(5);
    expect(state.batches.map(batch=>batch.itemIds.length)).toEqual([5,5,5,5]);
    expect(state.batches.flatMap(batch=>batch.itemIds)).toEqual(Array.from({length:20},(_,index)=>index+1));
    expect(state.excludedItemIds).toHaveLength(40);
    expect(repairBuildProgress(state)).toMatchObject({total:20,totalFailures:60,excluded:40,caseLimit:20,reviewed:0,complete:false});
    for (const batch of state.batches) batch.findings=batch.itemIds.map(itemId=>({itemId,triage}));
    expect(repairBuildProgress(state)).toMatchObject({reviewed:20,unprocessed:0,complete:true,excluded:40});
  });
  it('never admits an excluded case through a selected-case checkpoint',()=>{
    const capped={protocolVersion:2,buildState:newRepairBuild(Array.from({length:21},(_,i)=>i+1)),patchDiff:null} as AutomationRepairJob;
    expect(()=>acceptBuildCheckpoint(capped,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,
      findings:Array.from({length:20},(_,i)=>({itemId:i+2,triage}))})).toThrow(/Every case/);
  });
});
const probe: AutomationRepairTokenUsage = { inputTokens: 18_025, cachedInputTokens: 12_511, outputTokens: 123, cacheWriteTokens: 0,
  model: 'composer-2.5', accounting: { source: 'cursor_terminal', coverage: 'partial' } };
describe('build checkpoint gates', () => {
  it('makes a complete summary reviewable but rejects code preparation before QA requests it', () => {
    const saved = job(); saved.buildState!.stage = 'review';
    saved.buildState = acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage}))}).state;
    expect(repairBuildProgress(saved.buildState)).toMatchObject({ reviewed: 3, recommended: 3, prepared: 0, complete: true });
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes:[1,2,3].map(itemId=>({itemId,status:'blocked',summary:'No edit'}))})).toThrow(/QA must request/);
  });
  it('preserves review usage alongside the requested preparation pass without duplicating attempts', () => {
    const reviewed = twoBatches([probe]).batches;
    const current = twoBatches([probe]); current.batches[0].triageAttempt = 2;
    current.reviewedBatches = reviewed;
    expect(buildUsage(current).triage?.inputTokens).toBe(probe.inputTokens * 2);
    expect(buildUsage(current,1).triage?.inputTokens).toBe(probe.inputTokens);
    expect(buildUsage(current,2).triage?.inputTokens).toBe(probe.inputTokens);
  });
  it('requires one finding for each exact saved item, with no duplicate or foreign IDs', () => {
    for (const ids of [[1,2],[1,1,3],[1,2,4]]) expect(() => acceptBuildCheckpoint(job(),{ leaseToken:'lease',stage:'triage',revision:0,batchIndex:0, findings: ids.map((itemId)=>({itemId,triage})) })).toThrow(/Every case/);
  });
  it('fences replay, premature repair and unsupported classifications', () => {
    expect(()=>acceptBuildCheckpoint(job(),{leaseToken:'lease',stage:'repair',revision:0,batchIndex:0,outcomes:[]})).toThrow(/Diagnose every/);
    const saved = job(); saved.buildState = acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage:{...triage,cause:itemId===2?'environment':'automation_defect'}}))}).state;
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[]})).toThrow(/Stale/);
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes:[1,2,3].map(itemId=>({itemId,status:'blocked',summary:'No edit'}))})).toThrow(/authorized/);
    expect(repairBuildProgress(saved.buildState)).toMatchObject({reviewed:3,recommended:2,needsAction:1,prepared:0,complete:false});
  });
  it('rejects disallowed patches and prepared outcomes without an actual patch', () => {
    const saved = job();saved.buildState = acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage}))}).state;
    const outcomes = [1,2,3].map(itemId=>({itemId,status:'prepared' as const,summary:'Changed selector'}));
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes})).toThrow(/requires a cumulative/);
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes,patchDiff:'diff --git a/.env b/.env\n--- a/.env\n+++ b/.env\n@@ -1 +1 @@\n-a\n+b\n'})).toThrow(/Invalid cumulative/);
  });
  it('rejects unsafe sums and cache-write subsets at checkpoints', () => {
    for (const usage of [
      { triage: { ...probe, inputTokens: 12_000 } },
      { triage: { ...probe, cacheWriteTokens: -1 } },
      { triage: { ...probe, inputTokens: Number.MAX_SAFE_INTEGER, cacheWriteTokens: Number.MAX_SAFE_INTEGER } },
      { triage: { ...probe, modelUncertain: 'yes' as unknown as boolean } },
    ]) expect(()=>acceptBuildCheckpoint(job(),{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage})),usage})).toThrow(/Invalid token usage/);
    expect(()=>acceptBuildCheckpoint(job(),{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage})),usage:{triage:probe}})).not.toThrow();
  });
  it('keeps legacy payloads compatible and shares the same guard with service validation', () => {
    expect(hasInvalidRepairUsage({ triage: { inputTokens: 100, cachedInputTokens: 50, outputTokens: 10, model: 'gpt-6-luna' } })).toBe(false);
    for (const bad of [
      { triage: { inputTokens: 1.5, cachedInputTokens: 0, outputTokens: 10 } },
      { triage: { inputTokens: 100, cachedInputTokens: 200, outputTokens: 10 } },
      { triage: { inputTokens: 100, cachedInputTokens: 50, outputTokens: 10, cacheWriteTokens: 60 } },
    ]) expect(hasInvalidRepairUsage(bad)).toBe(true);
  });
  it('sums measured batches, marks mixed coverage partial, and retains a shared model', () => {
    const second: AutomationRepairTokenUsage = { ...probe, inputTokens: 100, cachedInputTokens: 0, outputTokens: 10, accounting: { source: 'cursor_terminal', coverage: 'partial' } };
    const totals = buildUsage(twoBatches([probe, second]));
    expect(totals.triage).toMatchObject({ inputTokens: 18_125, cachedInputTokens: 12_511, outputTokens: 133, cacheWriteTokens: 0, model: 'composer-2.5' });
    expect(totals.triage!.accounting).toMatchObject({ source: 'cursor_terminal', coverage: 'partial' });
    expect(totals.repair).toBeUndefined();
  });
  it('propagates unmeasured batch coverage and conflicting models as partial rather than silent totals', () => {
    const otherModel: AutomationRepairTokenUsage = { inputTokens: 100, cachedInputTokens: 0, outputTokens: 10, model: 'gpt-6-luna' };
    expect(buildUsage(twoBatches([otherModel, null])).triage).toMatchObject({ inputTokens: 100, accounting: { coverage: 'partial' } });
    const mixed = buildUsage(twoBatches([otherModel, probe])).triage!;
    expect(mixed.model).toBeUndefined();
    expect(mixed.modelUncertain).toBe(true);
    expect(mixed.inputTokens).toBe(18_125);
  });
  it('sums cache writes only when every measured batch reported them', () => {
    const withWrite: AutomationRepairTokenUsage = { inputTokens: 300, cachedInputTokens: 100, outputTokens: 10, cacheWriteTokens: 20 };
    const withoutWrite: AutomationRepairTokenUsage = { inputTokens: 300, cachedInputTokens: 100, outputTokens: 10 };
    expect(buildUsage(twoBatches([withWrite, withWrite])).triage).toMatchObject({ inputTokens: 600, cacheWriteTokens: 40 });
    expect(buildUsage(twoBatches([withWrite, withoutWrite])).triage).toMatchObject({ inputTokens: 600 });
    expect(buildUsage(twoBatches([withWrite, withoutWrite])).triage!.cacheWriteTokens).toBeUndefined();
  });
  it('does not apply a known model to batches whose model is unknown, in either order', () => {
    const unknown = { ...probe, model: undefined };
    for (const batches of [[probe, unknown], [unknown, probe], [unknown, unknown, probe]]) {
      const total = buildUsage(twoBatches(batches)).triage!;
      expect(total.model).toBeUndefined();
      expect(total.modelUncertain).toBe(true);
      expect(total.inputTokens).toBe(probe.inputTokens * batches.length);
    }
  });
  it.each(['inputTokens', 'cachedInputTokens', 'outputTokens'] as const)(
    'keeps %s overflow unavailable even when a later batch has valid usage', (counter) => {
      const large = { ...probe, inputTokens: Number.MAX_SAFE_INTEGER, [counter]: Number.MAX_SAFE_INTEGER };
      expect(buildUsage(twoBatches([large, large, probe])).triage).toBeNull();
      const atLimit = { ...probe, inputTokens: Number.MAX_SAFE_INTEGER, cachedInputTokens: 0, outputTokens: 0 };
      const zero = { ...probe, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 };
      expect(buildUsage(twoBatches([atLimit, zero])).triage?.inputTokens).toBe(Number.MAX_SAFE_INTEGER);
    },
  );
});

/** Two triage batches attributed to attempt 1, for direct aggregation checks. */
function twoBatches(usage: Array<AutomationRepairTokenUsage | null>) {
  return { revision: 2, patchChecksum: null, batches: usage.map((batchUsage, index) => ({
    index, itemIds: [index + 1], findings: [], outcomes: [], repaired: false,
    triageUsage: { triage: batchUsage }, triageAttempt: 1,
  })) } as unknown as RepairBuildState;
}
