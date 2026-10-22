import { describe, expect, it } from 'vitest';
import { buildDefaultExecutionLayout, finalizeExecutionLayoutForSave } from '@/types';
import { buildJobSettingsUpdate, jobSettingsMembership, otherJobAnnotations } from './job-settings-selection';
import { validateLayoutAgainstCaseSelection } from './execution-layout-selection';

const cases = [
  { id: 1, folderId: 10, content: 'Scenario: one' },
  { id: 2, folderId: 10, content: 'Scenario Outline: choose <role>\n Given <role>\n Examples:\n | role |\n | admin |\n | viewer |\n | staff |' },
  { id: 3, folderId: 11, content: 'Scenario: three' },
  { id: 4, folderId: 11, content: 'Scenario: four' },
] as any;
function configuration() {
  const base = buildDefaultExecutionLayout('7');
  base.jobs = [
    { ...base.jobs[0], id: 'alpha', name: 'Alpha', assignments: [{ testCaseId: 1 }, { testCaseId: 2, rowIndexes: [0] }] },
    { ...base.jobs[0], id: 'beta', name: 'Beta', assignments: [{ testCaseId: 2, rowIndexes: [1] }, { testCaseId: 3 }] },
  ];
  return { testRunId: 5, executionLayout: finalizeExecutionLayoutForSave(base, '7', 'api'), testCaseIds: [1, 2, 3], outlineSelections: [{ testCaseId: 2, rowIndexes: [0, 1] }] } as any;
}

describe('Job settings membership', () => {
  it('loads exact saved job membership, including partial outline rows', () => {
    expect(jobSettingsMembership(configuration(), 'alpha', cases)).toEqual({ testCaseIds: [1, 2], outlineSelections: { 2: [0] } });
    expect(otherJobAnnotations(configuration(), 'alpha', cases)).toEqual({ caseAnnotations: { 2: 'Assigned to Beta', 3: 'Assigned to Beta' }, rowAnnotations: { '2:1': 'Assigned to Beta' } });
  });

  it('updates job rows and run membership together while preserving other jobs and plan settings', () => {
    const original = configuration();
    const job = { ...original.executionLayout.jobs[0], name: 'Renamed Alpha' };
    const next = buildJobSettingsUpdate({ configuration: original, job, selected: [2, 4], outlines: { 2: [2] }, cases });
    expect(next.testCaseIds).toEqual([2, 3, 4]);
    expect(next.outlineSelections).toEqual({ 2: [1, 2] });
    expect(next.layout.jobs.find((entry) => entry.id === 'alpha')?.assignments).toEqual([{ testCaseId: 2, rowIndexes: [2] }, { testCaseId: 4 }]);
    expect(next.layout.jobs.find((entry) => entry.id === 'beta')).toEqual(original.executionLayout.jobs[1]);
    expect(next.layout.planEnv).toEqual(original.executionLayout.planEnv);
    expect(next.reassignments).toEqual([]);
    expect(original.testCaseIds).toEqual([1, 2, 3]);
  });

  it('detects deliberate reassignment and removes only those rows from other jobs', () => {
    const original = configuration();
    const next = buildJobSettingsUpdate({ configuration: original, job: original.executionLayout.jobs[0], selected: [1, 2], outlines: { 2: [0, 1] }, cases });
    expect(next.reassignments).toEqual([{ jobName: 'Beta', testCaseId: 2, outlineIdx: 1 }]);
    expect(next.layout.jobs[1].assignments).toEqual([{ testCaseId: 3 }]);
    expect(next.testCaseIds).toEqual([1, 2, 3]);
  });

  it('does not expand another job wildcard when newly selecting more outline rows', () => {
    const original = configuration();
    original.executionLayout.jobs[0].assignments = [{ testCaseId: 1 }];
    original.executionLayout.jobs[1].assignments = [{ testCaseId: 2 }, { testCaseId: 3 }];
    const next = buildJobSettingsUpdate({ configuration: original, job: original.executionLayout.jobs[0], selected: [1, 2], outlines: { 2: [2] }, cases });
    expect(next.layout.jobs[1].assignments).toContainEqual({ testCaseId: 2, rowIndexes: [0, 1] });
    expect(next.outlineSelections[2]).toEqual([0, 1, 2]);
    expect(next.reassignments).toEqual([]);
  });

  it('preserves unrelated unassigned scenarios so normal validation still rejects them', () => {
    const original = configuration(); original.testCaseIds.push(4);
    const next = buildJobSettingsUpdate({ configuration: original, job: original.executionLayout.jobs[0], selected: [1, 2], outlines: { 2: [0] }, cases });
    expect(next.testCaseIds).toContain(4);
    expect(validateLayoutAgainstCaseSelection({ layout: next.layout, testCases: cases, selectedTestCaseIds: next.testCaseIds, outlineSelections: next.outlineSelections })).toContainEqual(expect.objectContaining({ kind: 'unassigned', testCaseId: 4 }));
  });

  it('keeps the saved ID after job rename, phase change and reordering', () => {
    const original = configuration();
    const job = { ...original.executionLayout.jobs[0], name: 'New name', phase: 'P3', phaseId: undefined };
    const next = buildJobSettingsUpdate({ configuration: original, job, selected: [1, 2], outlines: { 2: [0] }, cases });
    const saved = { ...original, executionLayout: finalizeExecutionLayoutForSave(next.layout, '7', 'api') };
    saved.executionLayout.jobs.reverse();
    expect(saved.executionLayout.jobs.find((entry: any) => entry.id === 'alpha')?.name).toBe('New name');
    expect(jobSettingsMembership(saved, 'alpha', cases)).toEqual({ testCaseIds: [1, 2], outlineSelections: { 2: [0] } });
  });
});
