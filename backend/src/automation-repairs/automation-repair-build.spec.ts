import { describe,it,expect } from 'vitest';
import { newRepairBuild, repairBuildProgress } from '@testsaurus/shared';
import { acceptBuildCheckpoint } from './automation-repair-build';
import { triage } from './automation-repair-test-fixtures';
import type { AutomationRepairJob } from './automation-repair-job.entity';
const job = () => ({ protocolVersion: 2,buildState:newRepairBuild([1,2,3]),patchDiff:null } as AutomationRepairJob);
describe('build checkpoint gates', () => {
  it('requires one finding for each exact saved item, with no duplicate or foreign IDs', () => {
    for (const ids of [[1,2],[1,1,3],[1,2,4]]) expect(() => acceptBuildCheckpoint(job(),{ leaseToken:'lease',stage:'triage',revision:0,batchIndex:0, findings: ids.map((itemId)=>({itemId,triage})) })).toThrow(/Every case/);
  });
  it('fences replay, premature repair and unsupported classifications', () => {
    expect(()=>acceptBuildCheckpoint(job(),{leaseToken:'lease',stage:'repair',revision:0,batchIndex:0,outcomes:[]})).toThrow(/Diagnose every/);
    const saved = job(); saved.buildState = acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage:{...triage,cause:itemId===2?'environment':'automation_defect'}}))}).state;
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[]})).toThrow(/Stale/);
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes:[1,2,3].map(itemId=>({itemId,status:'blocked',summary:'No edit'}))})).toThrow(/authorized/);
    expect(repairBuildProgress(saved.buildState)).toMatchObject({reviewed:3,needsAction:1,prepared:0,complete:false});
  });
  it('rejects disallowed patches and prepared outcomes without an actual patch', () => {
    const saved = job();saved.buildState = acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'triage',revision:0,batchIndex:0,findings:[1,2,3].map(itemId=>({itemId,triage}))}).state;
    const outcomes = [1,2,3].map(itemId=>({itemId,status:'prepared' as const,summary:'Changed selector'}));
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes})).toThrow(/requires a cumulative/);
    expect(()=>acceptBuildCheckpoint(saved,{leaseToken:'lease',stage:'repair',revision:1,batchIndex:0,outcomes,patchDiff:'diff --git a/.env b/.env\n--- a/.env\n+++ b/.env\n@@ -1 +1 @@\n-a\n+b\n'})).toThrow(/Invalid cumulative/);
  });
});
