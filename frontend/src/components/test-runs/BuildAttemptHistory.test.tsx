import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BuildAttemptHistory } from './BuildAttemptHistory';

const execution = {
  id: 100,
  ingestHistory: [
    { id: 1, githubRunAttempt: 1, sourceDigest: 'a'.repeat(64), githubRunId: '900', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 2, githubRunAttempt: 2, sourceDigest: 'b'.repeat(64), githubRunId: '900', createdAt: '2026-01-02T00:00:00.000Z' },
  ],
} as any;

describe('BuildAttemptHistory', () => {
  afterEach(() => cleanup());

  it('lists workflow run attempts with friendly labels', () => {
  render(<BuildAttemptHistory runId={1} execution={execution} />);
  expect(screen.getByRole('heading', { name: 'Workflow run attempts' })).toBeTruthy();
  expect(screen.getByText(/First run/)).toBeTruthy();
  expect(screen.getByText(/Re-run #2/)).toBeTruthy();
});

it('labels legacy ingests without githubRunAttempt by order', () => {
  const legacy = {
    id: 100,
    ingestHistory: [
      { id: 1, githubRunAttempt: null, sourceDigest: null, githubRunId: '900', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 2, githubRunAttempt: null, sourceDigest: null, githubRunId: '901', createdAt: '2026-01-02T00:00:00.000Z' },
    ],
  } as any;
  render(<BuildAttemptHistory runId={1} execution={legacy} />);
  const section = screen.getByRole('region', { name: 'Workflow run attempts' });
  expect(within(section).getByText(/^First run —/)).toBeTruthy();
  expect(within(section).getByText(/^Re-run #2 —/)).toBeTruthy();
});
});
