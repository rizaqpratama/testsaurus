import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BuildAttemptHistory } from './BuildAttemptHistory';

const execution = {
  id: 100,
  ingestHistory: [
    { id: 1, githubRunAttempt: 1, sourceDigest: 'a'.repeat(64), githubRunId: '900', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 2, githubRunAttempt: 2, sourceDigest: 'b'.repeat(64), githubRunId: '900', createdAt: '2026-01-02T00:00:00.000Z' },
  ],
} as any;

describe('BuildAttemptHistory', () => {
it('lists native GitHub ingest attempts', () => {
  render(<BuildAttemptHistory runId={1} execution={execution} />);
  expect(screen.getByRole('heading', { name: 'GitHub attempt history' })).toBeTruthy();
  expect(screen.getByText(/Initial GitHub attempt/)).toBeTruthy();
  expect(screen.getByText(/GitHub rerun #1/)).toBeTruthy();
});
});
