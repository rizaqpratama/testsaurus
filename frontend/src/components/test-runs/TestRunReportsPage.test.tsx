import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testRunReportsApi } from '@/lib/api/test-run-reports';
import TestRunReportsPage, { formatReportDuration, formatScenarioDuration } from './TestRunReportsPage';

const nav = vi.hoisted(() => ({ search: 'build=3&view=overview' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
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
        summary: { passed: 0, failed: 0, skipped: 0, error: 0, total: 0 },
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

afterEach(() => {
  cleanup();
  nav.search = 'build=3&view=overview';
  vi.unstubAllGlobals();
});

describe('formatReportDuration', () => {
  it('floors a multi-hour span to hours and minutes', () => {
    expect(formatReportDuration(3 * 3600_000 + 60_000)).toBe('3h 1min');
    expect(formatReportDuration(3755_000)).toBe('1h 2min');
    expect(formatReportDuration(45_000)).toBe('45s');
  });
});

describe('formatScenarioDuration', () => {
  it('keeps milliseconds on a scenario', () => {
    expect(formatScenarioDuration(2353)).toBe('2s 353ms');
    expect(formatScenarioDuration(68853)).toBe('68s 853ms');
    expect(formatScenarioDuration(90)).toBe('90ms');
    expect(formatScenarioDuration(null)).toBe('—');
  });
});

describe('TestRunReportsPage', () => {
  it('shows unavailable state for non-Allure builds', async () => {
    render(<TestRunReportsPage projectId={1} runId={10} />);
    const node = await screen.findByTestId('report-unavailable');
    expect(node.textContent).toContain('JUnit only');
  });

  it('hides an ungrouped suite bar, the commit, and raw seconds', async () => {
    const counts = { passed: 66, failed: 0, skipped: 0, error: 0, total: 66 };
    vi.mocked(testRunReportsApi.overview).mockResolvedValueOnce({
      data: {
        status: 'ready',
        generationId: 'gen',
        revision: 1,
        diagnostic: null,
        summary: counts,
        durationMs: 3755_000,
        startedAt: null,
        finishedAt: null,
        execution: {
          executionIndex: 3,
          executionId: 2,
          workflowName: 'Regression',
          branch: 'main',
          commit: '1667c20',
          trigger: 'github',
        },
        environment: null,
        executor: null,
        suites: [{ name: '(root)', counts }],
        behaviors: [{ name: 'CS Case Detail', counts: { ...counts, passed: 7, total: 7 } }],
      },
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('Duration: 1h 2min')).toBeTruthy();
    expect(screen.queryByText(/Commit/)).toBeNull();
    expect(screen.queryByText('(root)')).toBeNull();
    expect(screen.getByText('66 scenarios are not grouped into suites.')).toBeTruthy();
    expect(screen.getByText('CS Case Detail')).toBeTruthy();
  });

  it('separates scenarios and shows how long each one ran', async () => {
    nav.search = 'build=3&view=suites';
    const counts = { passed: 1, failed: 0, skipped: 0, error: 0, total: 1 };
    vi.mocked(testRunReportsApi.overview).mockResolvedValueOnce({
      data: {
        status: 'ready',
        generationId: 'gen',
        revision: 1,
        diagnostic: null,
        summary: counts,
        durationMs: 3755_000,
        startedAt: null,
        finishedAt: null,
        execution: {
          executionIndex: 3,
          executionId: 2,
          workflowName: 'Regression',
          branch: 'main',
          commit: null,
          trigger: 'github',
        },
        environment: null,
        executor: null,
        suites: [],
        behaviors: [],
      },
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: {
        status: 'ready',
        view: 'suites',
        total: 2,
        filtered: 2,
        offset: 0,
        limit: 100,
        nodes: [
          {
            id: 'a',
            kind: 'scenario',
            name: 'Agent cannot access dashboard',
            path: [],
            outcome: 'passed',
            durationMs: 2353,
            scenarioUuid: 'a',
          },
          {
            id: 'b',
            kind: 'scenario',
            name: 'Cancel create case dialog',
            path: [],
            outcome: 'passed',
            durationMs: 5871,
            scenarioUuid: 'b',
          },
        ],
      },
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('2s 353ms')).toBeTruthy();
    expect(screen.getByText('5s 871ms')).toBeTruthy();
    const row = screen.getByRole('button', { name: /Agent cannot access dashboard/ });
    expect(row.parentElement?.className).toContain('border-b');
  });

  it('expands a step to its log and opens a text attachment on the page', async () => {
    nav.search = 'build=3&view=suites&scenario=case-1';
    const counts = { passed: 1, failed: 0, skipped: 0, error: 0, total: 1 };
    vi.mocked(testRunReportsApi.overview).mockResolvedValueOnce({
      data: {
        status: 'ready',
        generationId: 'gen',
        revision: 1,
        diagnostic: null,
        summary: counts,
        durationMs: null,
        startedAt: null,
        finishedAt: null,
        execution: { executionIndex: 3, executionId: 2, workflowName: null, branch: null, commit: null, trigger: 'github' },
        environment: null,
        executor: null,
        suites: [],
        behaviors: [],
      },
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: { status: 'ready', view: 'suites', total: 1, filtered: 1, offset: 0, limit: 100, nodes: [] },
    });
    vi.mocked(testRunReportsApi.scenario).mockResolvedValueOnce({
      data: {
        status: 'ready',
        uuid: 'case-1',
        historyId: null,
        name: 'Cascade',
        fullName: null,
        outcome: 'passed',
        statusMessage: null,
        statusTrace: null,
        start: 0,
        stop: 1000,
        durationMs: 1000,
        description: null,
        labels: [
          { name: 'host', value: '70593799194d' },
          { name: 'thread', value: '145-MainThread' },
          { name: 'framework', value: 'pytest-bdd' },
          { name: 'feature', value: 'CS Case Detail' },
          { name: 'tag', value: 'P0' },
          { name: 'tag', value: 'web' },
          { name: 'tag', value: 'case_detail' },
        ],
        links: [],
        parameters: [],
        setup: [],
        teardown: [],
        attachments: [],
        mappingState: 'unmatched',
        testRunItemId: null,
        testCaseId: null,
        attempts: [],
        flags: {},
        steps: [
          {
            name: 'When CS - Operator open cases page',
            status: 'passed',
            start: 0,
            stop: 1148,
            parameters: [{ name: 'nv_context', value: 'NvContext(page=...)' }],
            attachments: [{ id: 'att-1', name: 'Request', mediaType: 'text/plain', size: 641, previewable: true }],
            steps: [],
          },
        ],
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => 'POST /cases' })));

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByRole('button', { name: 'P0' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'web' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'case_detail' })).toBeTruthy();
    expect(screen.queryByText(/host:/)).toBeNull();
    expect(screen.queryByText(/pytest-bdd/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Operator open cases page/ }));
    expect(screen.getByText('NvContext(page=...)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Request' }));
    expect(await screen.findByText('POST /cases')).toBeTruthy();
  });
});
