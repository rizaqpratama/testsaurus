import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TestRunReportTreeResponse } from '@/types';
import { testRunReportsApi } from '@/lib/api/test-run-reports';
import TestRunReportsPage, { formatPassRate, formatReportDuration, formatScenarioDuration } from './TestRunReportsPage';

const reportMeta = { timestamp: '2026-01-01T00:00:00.000Z' };

const nav = vi.hoisted(() => ({ search: 'build=3&view=overview', replace: vi.fn(), push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.push, refresh: vi.fn() }),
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
  nav.replace.mockClear();
  nav.push.mockClear();
  vi.unstubAllGlobals();
});

describe('formatReportDuration', () => {
  it('floors a multi-hour span to hours and minutes', () => {
    expect(formatReportDuration(3 * 3600_000 + 60_000)).toBe('3h 1min');
    expect(formatReportDuration(3755_000)).toBe('1h 2min');
    expect(formatReportDuration(45_000)).toBe('45s');
  });
});

describe('formatPassRate', () => {
  it('counts passed against failed and leaves skipped and error out', () => {
    expect(formatPassRate({ passed: 66, failed: 0, total: 66 })).toBe('100%');
    expect(formatPassRate({ passed: 2, failed: 1, total: 11 })).toBe('66.66%');
    expect(formatPassRate({ passed: 0, failed: 0, total: 4 })).toBe('0%');
    expect(formatPassRate({ passed: 0, failed: 0, total: 0 })).toBe('—');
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
        behaviors: [
          { name: 'CS Case Detail', counts: { ...counts, passed: 7, total: 7 } },
          ...Array.from({ length: 10 }, (_, index) => ({ name: `Feature ${index + 1}`, counts })),
        ],
      },
      meta: reportMeta,
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('Duration: 1h 2min')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Outcome split. passed 66/ })).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.queryByText(/Commit/)).toBeNull();
    expect(screen.queryByText('(root)')).toBeNull();
    expect(screen.queryByText(/not grouped into suites/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Suites' })).toBeNull();
    expect(screen.getByText('CS Case Detail')).toBeTruthy();
    expect(screen.getByText('Feature 10')).toBeTruthy();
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
      meta: reportMeta,
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: {
        status: 'ready',
        view: 'suites',
        total: 2,
        filtered: 2,
        offset: 0,
        limit: 100,
        counts: { passed: 2, failed: 0, skipped: 0, error: 0, total: 2 },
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
      meta: reportMeta,
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('2s 353ms')).toBeTruthy();
    expect(screen.getByText('5s 871ms')).toBeTruthy();
    const row = screen.getByRole('button', { name: /Agent cannot access dashboard/ });
    expect(row.parentElement?.className).toContain('border-b');
  });

  it('collapses behavior groups and filters the list from the status counts', async () => {
    nav.search = 'build=3&view=behaviors';
    const counts = { passed: 2, failed: 0, skipped: 0, error: 0, total: 2 };
    const overviewData = {
      status: 'ready' as const,
      generationId: 'gen',
      revision: 1,
      diagnostic: null,
      summary: counts,
      durationMs: null,
      startedAt: null,
      finishedAt: null,
      execution: { executionIndex: 3, executionId: 2, workflowName: null, branch: null, commit: null, trigger: 'github' as const },
      environment: null,
      executor: null,
      suites: [{ name: '(root)', counts }],
      behaviors: [{ name: 'CS Case Detail', counts: { ...counts, passed: 1, total: 1 } }],
    };
    vi.mocked(testRunReportsApi.overview).mockResolvedValueOnce({ data: overviewData, meta: reportMeta }).mockResolvedValueOnce({ data: overviewData, meta: reportMeta });
    const treeData: TestRunReportTreeResponse = {
        status: 'ready',
        view: 'behaviors',
        total: 2,
        filtered: 2,
        offset: 0,
        limit: 100,
        counts,
        nodes: [
          {
            id: 'feature',
            kind: 'group',
            name: 'CS Case Detail',
            path: [],
            counts: { passed: 1, failed: 0, skipped: 0, error: 0, total: 1 },
            children: [
              {
                id: 'case-1',
                kind: 'scenario',
                name: 'Edit case from detail page',
                path: ['CS Case Detail'],
                outcome: 'passed',
                durationMs: 7678,
                scenarioUuid: 'case-1',
              },
            ],
          },
        ],
    };
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({ data: treeData, meta: reportMeta }).mockResolvedValueOnce({ data: treeData, meta: reportMeta });

    const view = render(<TestRunReportsPage projectId={1} runId={10} />);
    const group = await screen.findByRole('button', { name: /CS Case Detail/ });
    expect(group.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Edit case from detail page')).toBeNull();
    fireEvent.click(group);
    expect(screen.getByText('Edit case from detail page')).toBeTruthy();
    fireEvent.click(group);
    expect(screen.queryByText('Edit case from detail page')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'passed 2' }));
    expect(nav.push).toHaveBeenCalledWith(expect.stringContaining('outcome=passed'), { scroll: false });

    nav.search = 'build=3&view=behaviors&outcome=passed';
    view.rerender(<TestRunReportsPage projectId={1} runId={10} />);
    fireEvent.click(await screen.findByRole('button', { name: 'passed 2', pressed: true }));
    expect(nav.push).toHaveBeenLastCalledWith(expect.not.stringContaining('outcome='), { scroll: false });
  });

  it('opens a linked feature and clears the search when the view changes', async () => {
    nav.search = 'build=3&view=behaviors&q=CS+Case+Detail&tag=P0&group=CS+Case+Detail';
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
        behaviors: [{ name: 'CS Case Detail', counts }],
      },
      meta: reportMeta,
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: {
        status: 'ready',
        view: 'behaviors',
        total: 1,
        filtered: 1,
        offset: 0,
        limit: 100,
        counts,
        nodes: [
          {
            id: 'feature',
            kind: 'group',
            name: 'CS Case Detail',
            path: [],
            counts,
            children: [
              {
                id: 'case-1',
                kind: 'scenario',
                name: 'Edit case from detail page',
                path: ['CS Case Detail'],
                outcome: 'passed',
                durationMs: 7678,
                scenarioUuid: 'case-1',
              },
            ],
          },
        ],
      },
      meta: reportMeta,
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    const group = await screen.findByRole('button', { name: /CS Case Detail/, expanded: true });
    expect(group.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Edit case from detail page')).toBeTruthy();
    expect(testRunReportsApi.tree).toHaveBeenCalledWith(1, 10, 'behaviors', expect.objectContaining({
      build: 3,
      q: 'CS Case Detail',
      tag: 'P0',
    }));
    expect(vi.mocked(testRunReportsApi.tree).mock.calls.at(-1)?.[3]).not.toHaveProperty('group');
    expect(vi.mocked(testRunReportsApi.tree).mock.calls.at(-1)?.[3]).not.toHaveProperty('limit');
    fireEvent.click(screen.getByRole('button', { name: /^Suites$/ }));
    const nextUrl = String(nav.push.mock.calls.at(-1)?.[0]);
    expect(nextUrl).toContain('view=suites');
    expect(nextUrl).not.toContain('q=');
    expect(nextUrl).not.toContain('tag=');
  });

  it('opens a nested overview group down to its scenarios', async () => {
    nav.search = 'build=3&view=behaviors&group=Web+%2F+Auth';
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
        behaviors: [{ name: 'Web / Auth', counts }],
      },
      meta: reportMeta,
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: {
        status: 'ready',
        view: 'behaviors',
        total: 4,
        filtered: 1,
        offset: 0,
        limit: 500,
        counts,
        nodes: [
          {
            id: 'epic',
            kind: 'group',
            name: 'Web',
            path: ['Web'],
            counts,
            children: [
              {
                id: 'feature',
                kind: 'group',
                name: 'Auth',
                path: ['Web', 'Auth'],
                counts,
                children: [
                  {
                    id: 'case-1',
                    kind: 'scenario',
                    name: 'Sign in',
                    path: ['Web', 'Auth'],
                    outcome: 'passed',
                    durationMs: 10,
                    scenarioUuid: 'case-1',
                  },
                ],
              },
            ],
          },
        ],
      },
      meta: reportMeta,
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('Sign in')).toBeTruthy();
    expect(vi.mocked(testRunReportsApi.tree).mock.calls.at(-1)?.[3]).not.toHaveProperty('group');
  });

  it('says when a status filter matches nothing', async () => {
    nav.search = 'build=3&view=behaviors&outcome=failed';
    const counts = { passed: 2, failed: 0, skipped: 0, error: 0, total: 2 };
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
      meta: reportMeta,
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: {
        status: 'ready',
        view: 'behaviors',
        total: 2,
        filtered: 0,
        offset: 0,
        limit: 100,
        counts,
        nodes: [],
      },
      meta: reportMeta,
    });

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('No failed scenarios.')).toBeTruthy();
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
      meta: reportMeta,
    });
    vi.mocked(testRunReportsApi.tree).mockResolvedValueOnce({
      data: { status: 'ready', view: 'suites', total: 1, filtered: 1, offset: 0, limit: 100, counts: { passed: 1, failed: 0, skipped: 0, error: 0, total: 1 }, nodes: [] },
      meta: reportMeta,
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
      meta: reportMeta,
    });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => 'POST /cases' })));

    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByRole('button', { name: 'P0' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'web' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'case_detail' })).toBeTruthy();
    expect(screen.queryByText('nv_context')).toBeNull();
    expect(screen.queryByText(/host:/)).toBeNull();
    expect(screen.queryByText(/pytest-bdd/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Operator open cases page/ }));
    expect(screen.getByText('NvContext(page=...)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Request' }));
    expect(await screen.findByText('POST /cases')).toBeTruthy();
  });
});
