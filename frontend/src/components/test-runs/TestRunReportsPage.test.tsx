import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TestRunReportsPage from './TestRunReportsPage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams('build=3&view=overview'),
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    get: vi.fn(async () => ({ data: { name: 'Run A', currentExecution: { executionIndex: 3 } } })),
    listExecutions: vi.fn(async () => ({
      data: [{ id: 1, executionIndex: 1 }, { id: 2, executionIndex: 3 }],
    })),
  },
}));

vi.mock('@/lib/api/test-run-reports', () => ({
  testRunReportsApi: {
    overview: vi.fn(async () => ({
      data: {
        status: 'unavailable',
        generationId: null,
        revision: null,
        diagnostic: 'JUnit only',
        summary: { passed: 0, failed: 0, broken: 0, skipped: 0, unknown: 0, total: 0 },
        durationMs: null,
        startedAt: null,
        finishedAt: null,
        execution: { executionIndex: 3, executionId: 2, workflowName: null, branch: null, commit: null, trigger: 'github' },
        environment: null,
        executor: null,
        suites: [],
        behaviors: [],
      },
    })),
    status: vi.fn(),
    tree: vi.fn(),
    scenario: vi.fn(),
    regenerate: vi.fn(),
    attachmentUrl: vi.fn(),
  },
}));

afterEach(cleanup);

describe('TestRunReportsPage', () => {
  it('shows unavailable state for non-Allure builds', async () => {
    render(<TestRunReportsPage projectId={1} runId={10} />);
    const node = await screen.findByTestId('report-unavailable');
    expect(node.textContent).toContain('JUnit only');
  });
});
