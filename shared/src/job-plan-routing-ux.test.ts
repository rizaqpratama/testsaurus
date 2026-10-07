import { describe, expect, it } from 'vitest';
import {
  analyzeRoutingGroups,
  formatEffectiveRoutingSummary,
  selectPrimaryJobPlanBranch,
  simplifyRoutingGroups,
} from './job-plan';

const tagNameById = {
  1: 'HighPriority',
  2: 'LowPriority',
  10: 'AutoFDM',
  11: 'AutoMissing',
  20: 'SG',
  30: 'A',
  31: 'B',
  32: 'C',
};

describe('simplifyRoutingGroups', () => {
  it('removes strict superset groups', () => {
    expect(simplifyRoutingGroups([[1, 2], [2]])).toEqual([[2]]);
  });

  it('keeps groups that share a required tag but differ otherwise', () => {
    expect(simplifyRoutingGroups([[10, 20], [11, 20]])).toEqual([[10, 20], [11, 20]]);
  });

  it('removes duplicate groups', () => {
    expect(simplifyRoutingGroups([[2], [2]])).toEqual([[2]]);
  });

  it('returns empty for no tags', () => {
    expect(simplifyRoutingGroups([[1], []])).toEqual([[1]]);
    expect(simplifyRoutingGroups([[]])).toEqual([]);
  });
});

describe('analyzeRoutingGroups', () => {
  it('flags strict superset groups as redundant', () => {
    expect(analyzeRoutingGroups([[1, 2], [2]])).toEqual([
      { kind: 'redundant-group', groupIndex: 0, coveredByGroupIndex: 1 },
    ]);
  });

  it('does not flag valid shared-tag OR groups', () => {
    expect(analyzeRoutingGroups([[10, 20], [11, 20]])).toEqual([]);
  });

  it('flags duplicate groups', () => {
    expect(analyzeRoutingGroups([[2], [2]])).toEqual([
      { kind: 'redundant-group', groupIndex: 1, coveredByGroupIndex: 0 },
    ]);
  });

  it('returns no issues for a single group', () => {
    expect(analyzeRoutingGroups([[30, 32]])).toEqual([]);
  });
});

describe('formatEffectiveRoutingSummary', () => {
  it('collapses redundant groups in the summary', () => {
    expect(formatEffectiveRoutingSummary([[1, 2], [2]], tagNameById)).toBe('LowPriority');
  });

  it('shows both branches for shared required tags', () => {
    expect(formatEffectiveRoutingSummary([[10, 20], [11, 20]], tagNameById)).toBe(
      'AutoFDM + SG  or  AutoMissing + SG',
    );
  });

  it('shows separate OR branches for single-tag groups', () => {
    expect(formatEffectiveRoutingSummary([[1], [2]], tagNameById)).toBe(
      'HighPriority  or  LowPriority',
    );
  });

  it('returns placeholder when no tags are configured', () => {
    expect(formatEffectiveRoutingSummary([[]], tagNameById)).toBe('No routing tags');
  });
});

describe('selectPrimaryJobPlanBranch', () => {
  it('prefers master when multiple branches are stored', () => {
    const branch = selectPrimaryJobPlanBranch({
      id: '5',
      env: [],
      branches: [
        { branchName: 'develop', jobs: [{ name: 'Dev job', phase: 'P2', routingGroups: [[1]], env: [] }] },
        { branchName: 'master', jobs: [{ name: 'Master job', phase: 'P2', routingGroups: [[2]], env: [] }] },
      ],
    });
    expect(branch.branchName).toBe('master');
    expect(branch.jobs[0]?.name).toBe('Master job');
  });
});
