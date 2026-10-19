import { describe, expect, it } from 'vitest';
import { rankRepairEvidenceForCase, selectRepairEvidenceAttachments, type RepairEvidenceArtifact } from './automation-repair-evidence-selection';

const failure = (itemId: number) => ({ itemId, stepStatuses: [{ index: 8, stepKey: 'then warning#1', status: 'failed' }] });
const artifact = (id: number, itemId = 1, mimeType = 'image/png', overrides: Partial<RepairEvidenceArtifact> = {}): RepairEvidenceArtifact =>
  ({ id, testRunItemId: itemId, originalName: `attachment-${id}`, mimeType, size: 100, stepIndex: null, stepKey: null, ...overrides });

describe('failure evidence selection', () => {
  it('reserves screenshot coverage for each case even when early IDs belong to a different case', () => {
    const first = Array.from({ length: 40 }, (_, i) => artifact(i+1,1));
    const second = [artifact(22899,2)];
    const selected = selectRepairEvidenceAttachments([failure(1),failure(2)],[first,second]);
    expect(selected.map(a=>a.id)).toEqual([40,22899,39,38,37,36]);
    expect(selected).toHaveLength(6);
  });
  it('prefers explicit failed-step identity, and uses recent screenshots only as a fallback', () => {
    const records = [artifact(100),artifact(2,1,'image/png',{stepKey:'then warning#1'}),artifact(3,1,'image/png',{stepIndex:8}),artifact(200,1,'image/png',{stepKey:'passed step'})];
    expect(rankRepairEvidenceForCase(failure(1),records).map(a=>a.id)).toEqual([3,2,100,200]);
    expect(rankRepairEvidenceForCase(failure(1),[artifact(300,1,'image/png',{stepKey:'passed step',stepIndex:8}),artifact(100)])[0].id).toBe(100);
    expect(records[0].id).toBe(100); // Sorting must not change the stored snapshot.
  });
  it('keeps the loading budget and prioritizes failed assertion datatables and diagnostic text', () => {
    const groups = [1,2].map(itemId=>[
      artifact(itemId*100,itemId),
      ...Array.from({length:20},(_,i)=>artifact(itemId*100+i+1,itemId,'text/plain')),
      artifact(itemId*100+40,itemId,'text/csv',{stepKey:'then warning#1'}),
      artifact(itemId*100+41,itemId,'application/json',{originalName:'browser-network'}),
    ]);
    const selected = selectRepairEvidenceAttachments([failure(1),failure(2)],groups);
    expect(selected).toHaveLength(20);
    expect(selected.slice(0,4).map(a=>a.id)).toEqual([100,200,140,240]);
    expect(selected.some(a=>a.id===141)).toBe(true);
    expect(selected.some(a=>a.id===241)).toBe(true);
  });
  it('excludes foreign-case records, oversized content, and unsupported formats from loading', () => {
    const selected=selectRepairEvidenceAttachments([failure(1)],[[artifact(1,2),artifact(2,1,'image/png',{size:2_000_001}),artifact(3,1,'application/zip'),artifact(4,1,'text/csv')]]);
    expect(selected.map(a=>a.id)).toEqual([4]);
  });
});
