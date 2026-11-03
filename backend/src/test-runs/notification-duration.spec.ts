import { notificationDurationMs } from './notification-duration';

describe('notificationDurationMs', () => {
  const startedAt = new Date('2026-01-01T10:00:00Z');
  const finishedAt = new Date('2026-01-01T10:12:34Z');

  it('uses the dispatch span for a single attempt', () => {
    expect(notificationDurationMs({
      startedAt,
      finishedAt,
      githubRunAttempt: 1,
    })).toBe(754_000);
  });

  it('uses the dispatch span when the ingest has no attempt number', () => {
    expect(notificationDurationMs({
      startedAt,
      finishedAt,
      githubRunAttempt: null,
    })).toBe(754_000);
  });

  it('uses the later attempt start on the same day', () => {
    expect(notificationDurationMs({
      startedAt,
      finishedAt: new Date('2026-01-01T12:18:00Z'),
      githubRunAttempt: 2,
      attemptStartedAt: new Date('2026-01-01T12:00:00Z'),
    })).toBe(18 * 60 * 1000);
  });

  it('excludes an overnight wait before the rerun', () => {
    expect(notificationDurationMs({
      startedAt,
      finishedAt: new Date('2026-01-02T10:05:00Z'),
      githubRunAttempt: 3,
      attemptStartedAt: new Date('2026-01-02T09:50:00Z'),
    })).toBe(15 * 60 * 1000);
  });

  it('returns null when a later attempt has no GitHub start', () => {
    expect(notificationDurationMs({
      startedAt,
      finishedAt: new Date('2026-01-02T10:05:00Z'),
      githubRunAttempt: 2,
    })).toBeNull();
  });

  it('returns null when the attempt start is after ingest or the finish time is missing', () => {
    expect(notificationDurationMs({
      startedAt,
      finishedAt,
      githubRunAttempt: 2,
      attemptStartedAt: new Date('2026-01-01T11:00:00Z'),
    })).toBeNull();
    expect(notificationDurationMs({
      startedAt,
      finishedAt: null,
      githubRunAttempt: 1,
    })).toBeNull();
    expect(notificationDurationMs({
      startedAt: null,
      finishedAt,
      githubRunAttempt: 1,
    })).toBeNull();
  });
});
