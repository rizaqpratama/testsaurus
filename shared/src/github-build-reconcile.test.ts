import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES,
  decideGithubCompletionStatus,
  parseGithubBuildReconcilePayload,
  readGithubBuildReconcileGraceMinutes,
} from './github-build-reconcile';

const now = new Date('2026-01-01T12:00:00Z');
const minutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

const decide = (overrides: Partial<Parameters<typeof decideGithubCompletionStatus>[0]> = {}) =>
  decideGithubCompletionStatus({
    executionStatus: 'running',
    githubStatus: 'completed',
    conclusion: 'failure',
    githubUpdatedAt: minutesAgo(10),
    now,
    graceMinutes: 5,
    ...overrides,
  });

describe('decideGithubCompletionStatus', () => {
  it.each([
    ['failure', 'failed'],
    ['success', 'failed'],
    ['startup_failure', 'failed'],
    ['action_required', 'failed'],
    ['neutral', 'failed'],
    ['skipped', 'failed'],
    ['stale', 'failed'],
    ['timed_out', 'timed_out'],
    ['cancelled', 'cancelled'],
  ])('maps a finished %s run to %s', (conclusion, expected) => {
    expect(decide({ conclusion })).toBe(expected);
  });

  it.each(['pending', 'running', 'stopping'])('reconciles an execution in %s', (executionStatus) => {
    expect(decide({ executionStatus })).toBe('failed');
  });

  it('leaves an unfinished GitHub run alone', () => {
    expect(decide({ githubStatus: 'in_progress', conclusion: null })).toBeNull();
  });

  it('waits out the grace period after GitHub completed', () => {
    expect(decide({ githubUpdatedAt: minutesAgo(2) })).toBeNull();
  });

  it('does nothing without a completion time', () => {
    expect(decide({ githubUpdatedAt: null })).toBeNull();
  });

  it('never overrides an ingest in progress', () => {
    expect(decide({ executionStatus: 'ingesting', conclusion: 'success' })).toBeNull();
  });

  it.each(['completed', 'failed', 'timed_out', 'cancelled', 'created'])('ignores a %s execution', (executionStatus) => {
    expect(decide({ executionStatus })).toBeNull();
  });
});

describe('parseGithubBuildReconcilePayload', () => {
  it('defaults the grace period', () => {
    expect(parseGithubBuildReconcilePayload(undefined)).toEqual({ graceMinutes: DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES });
    expect(parseGithubBuildReconcilePayload({})).toEqual({ graceMinutes: 5 });
  });

  it('accepts whole minutes between 1 and 1440', () => {
    expect(parseGithubBuildReconcilePayload({ graceMinutes: 1 })).toEqual({ graceMinutes: 1 });
    expect(parseGithubBuildReconcilePayload({ graceMinutes: 1440 })).toEqual({ graceMinutes: 1440 });
  });

  it.each([0, 1441, 1.5, -1, '5', null, NaN])('rejects %s', (graceMinutes) => {
    expect(() => parseGithubBuildReconcilePayload({ graceMinutes })).toThrow(/graceMinutes/);
  });

  it('rejects a non-object payload', () => {
    expect(() => parseGithubBuildReconcilePayload([])).toThrow(/graceMinutes/);
  });

  it('falls back to the default when reading an invalid payload', () => {
    expect(readGithubBuildReconcileGraceMinutes({ graceMinutes: 0 })).toBe(5);
    expect(readGithubBuildReconcileGraceMinutes({ graceMinutes: 30 })).toBe(30);
  });
});
