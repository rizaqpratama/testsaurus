import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type {
  ReportScenarioDetail,
  ReportScenarioPage,
  ReportScenarioSummary,
  TestRun,
  TestRunExecution,
  TestRunReportOverview,
} from '@/types';
import TestRunReportsPage from './TestRunReportsPage';

const mocks = vi.hoisted(() => ({
  router: (() => {
    const push = vi.fn();
    const replace = vi.fn();
    return { push, replace };
  })(),
  overview: vi.fn(),
  scenarios: vi.fn(),
  scenario: vi.fn(),
  regenerate: vi.fn(),
  attachment: vi.fn(),
  getRun: vi.fn(),
  listExecutions: vi.fn(),
  navigation: { pathname: '/projects/1/test-runs/10/reports', search: '' },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.navigation.pathname,
  useSearchParams: () => new URLSearchParams(mocks.navigation.search),
  useRouter: () => mocks.router,
}));

vi.mock('next/link', async () => {
  const React = await import('react');
  return { default: (props: { href: string; children: ReactNode; [key: string]: unknown }) => React.createElement('a', props, props.children) };
});

vi.mock('@/lib/api/test-run-reports', () => ({
  testRunReportsApi: {
    overview: mocks.overview,
    scenarios: mocks.scenarios,
    scenario: mocks.scenario,
    regenerate: mocks.regenerate,
    attachment: mocks.attachment,
  },
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    get: mocks.getRun,
    listExecutions: mocks.listExecutions,
  },
}));

const run = {
  id: 10,
  projectId: 1,
  name: 'Payment checks',
  description: null,
  status: 'completed',
  executionMode: 'automated',
  currentExecutionId: 20,
  items: [],
  createdAt: '2026-10-20T10:00:00.000Z',
  updatedAt: '2026-10-20T10:00:00.000Z',
} satisfies TestRun;

const execution = {
  id: 20,
  testRunId: 10,
  executionIndex: 1,
  startedAt: '2026-10-20T10:00:00.000Z',
  createdAt: '2026-10-20T10:00:00.000Z',
} as TestRunExecution;

function overview(overrides: Partial<TestRunReportOverview> = {}): TestRunReportOverview {
  return {
    projectId: 1,
    runId: 10,
    runName: 'Payment checks',
    executionId: 20,
    build: 1,
    status: 'ready',
    reason: null,
    generation: 'generation-current',
    previousGeneration: null,
    sourceRevision: 'source-revision',
    generationVersion: 1,
    workflowName: 'CI',
    branch: 'main',
    commit: '0123456789abcdef',
    githubWorkflowUrl: null,
    startedAt: null,
    finishedAt: null,
    summary: {
      total: 1,
      attempts: 1,
      muted: 0,
      byOutcome: { passed: 1, failed: 0, broken: 0, skipped: 0, unknown: 0 },
      durationMs: 120,
      scenarioDurationMs: 120,
    },
    progress: null,
    suites: ['Billing'],
    tags: ['smoke', 'desktop'],
    diagnostics: [],
    canRegenerate: false,
    ...overrides,
  };
}

const scenarioSummary: ReportScenarioSummary = {
  id: 'scenario-1',
  name: 'Customer can pay invoice',
  fullName: 'Billing › Customer can pay invoice',
  uuid: 'uuid-1',
  historyId: 'history-1',
  bundle: 'job-1',
  status: 'failed',
  durationMs: 120,
  start: null,
  stop: null,
  suite: ['Billing'],
  tags: ['smoke', 'desktop'],
  parameters: [],
  mapping: 'unmatched',
  testCaseId: null,
  tcRefId: null,
  attemptCount: 1,
  flaky: false,
  muted: false,
};

const scenarioDetail: ReportScenarioDetail = {
  ...scenarioSummary,
  description: null,
  labels: [],
  links: [],
  message: 'Payment was declined',
  trace: null,
  steps: [],
  fixtures: [],
  attachments: [],
  attempts: [],
  diagnostics: ['report_detail_sanitized'],
};

const scenarioPage = (items: ReportScenarioSummary[] = [scenarioSummary]): ReportScenarioPage => ({
  items,
  total: items.length,
  filtered: items.length,
  page: 1,
  limit: 50,
  pages: 1,
});

beforeEach(() => {
  mocks.navigation.search = '';
  mocks.navigation.pathname = '/projects/1/test-runs/10/reports';
  vi.clearAllMocks();
  mocks.getRun.mockResolvedValue({ data: run, meta: { timestamp: 'now' } });
  mocks.listExecutions.mockResolvedValue({
    data: [execution],
    meta: { page: 1, limit: 5, total: 1, pages: 1, timestamp: 'now' },
  });
  mocks.overview.mockResolvedValue({ data: overview() });
  mocks.scenarios.mockResolvedValue({ data: scenarioPage() });
  mocks.scenario.mockResolvedValue({ data: scenarioDetail });
  mocks.regenerate.mockResolvedValue({ data: {}, meta: { timestamp: 'now' } });
});

afterEach(cleanup);

describe('native test-run report page', () => {
  it('distinguishes parallel scenario duration totals from the elapsed report span', async () => {
    mocks.overview.mockResolvedValue({ data: overview({ summary: {
      total: 2, attempts: 2, muted: 0,
      byOutcome: { passed: 2, failed: 0, broken: 0, skipped: 0, unknown: 0 },
      durationMs: 1000, scenarioDurationMs: 2000,
    } }) });
    render(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByText('Muted · summed scenario duration')).toBeTruthy();
    expect(screen.getByText(/Report elapsed span: 1\.00 s/)).toBeTruthy();
    expect(screen.getByText(/· 2\.00 s/)).toBeTruthy();
  });

  it('waits for the same generation to be ready before fetching scenarios and selected detail', async () => {
    const sameGeneration = 'generation-current';
    mocks.navigation.search = 'scenario=scenario-1';
    mocks.overview
      .mockResolvedValueOnce({ data: overview({ status: 'queued', generation: sameGeneration, summary: { total: 0, attempts: 0, muted: 0, byOutcome: { passed: 0, failed: 0, broken: 0, skipped: 0, unknown: 0 }, durationMs: null, scenarioDurationMs: null } }) })
      .mockResolvedValueOnce({ data: overview({ status: 'ready', generation: sameGeneration }) });

    render(<TestRunReportsPage projectId={1} runId={10} />);

    expect(await screen.findByText('Report generation is queued')).toBeTruthy();
    expect(mocks.scenarios).not.toHaveBeenCalled();
    expect(mocks.scenario).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.overview).toHaveBeenCalledTimes(2), { timeout: 7_000 });
    expect(await screen.findByRole('heading', { name: 'Final scenario outcomes' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Customer can pay invoice' })).toBeTruthy();
    expect(screen.getByText('Raw result attempts')).toBeTruthy();
    expect(mocks.scenarios).toHaveBeenCalledWith(1, 10, expect.objectContaining({ generation: sameGeneration }), expect.anything());
    expect(mocks.scenario).toHaveBeenCalledWith(1, 10, 'scenario-1', { build: 1, generation: sameGeneration }, expect.anything());
  }, 10_000);

  it('shows an invalid build URL without requesting or falling back to another build', async () => {
    mocks.navigation.search = 'build=0';

    render(<TestRunReportsPage projectId={1} runId={10} />);

    expect(await screen.findByRole('heading', { name: 'Invalid build number' })).toBeTruthy();
    expect(mocks.overview).not.toHaveBeenCalled();
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it('ignores a late overview response after switching builds', async () => {
    let resolveBuildOne!: (value: { data: TestRunReportOverview }) => void;
    let buildOneSignal: AbortSignal | undefined;
    mocks.navigation.search = 'build=1';
    mocks.overview.mockImplementation((_: number, __: number, build: number, options: { signal?: AbortSignal }) => {
      if (build === 1) {
        buildOneSignal = options.signal;
        return new Promise((resolve) => { resolveBuildOne = resolve; });
      }
      return Promise.resolve({ data: overview({ build: 2, generation: 'generation-two' }) });
    });

    const view = render(<TestRunReportsPage projectId={1} runId={10} />);
    await waitFor(() => expect(mocks.overview).toHaveBeenCalledWith(1, 10, 1, expect.objectContaining({ signal: expect.any(AbortSignal) })));

    mocks.navigation.search = 'build=2';
    view.rerender(<TestRunReportsPage projectId={1} runId={10} />);
    expect(await screen.findByRole('heading', { name: 'Build #2' })).toBeTruthy();
    expect(buildOneSignal?.aborted).toBe(true);

    resolveBuildOne({ data: overview({ build: 1, generation: 'generation-one' }) });
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    const buildHeadings = Array.from(view.container.querySelectorAll('h2')).map((heading) => heading.textContent?.trim());
    expect(buildHeadings).toContain('Build #2');
    expect(buildHeadings).not.toContain('Build #1');
  });

  it('restores URL filters and the selected scenario into scenario and detail requests', async () => {
    mocks.navigation.search = 'build=4&generation=generation-4&q=login&outcome=failed&tags=smoke&tags=desktop&suite=Billing&sort=duration&page=2&scenario=scenario-1';
    mocks.overview.mockResolvedValue({ data: overview({ build: 4, generation: 'generation-4' }) });
    mocks.scenarios.mockResolvedValue({ data: { ...scenarioPage(), page: 2 } });

    render(<TestRunReportsPage projectId={1} runId={10} />);

    expect(await screen.findByRole('heading', { name: 'Customer can pay invoice' })).toBeTruthy();
    await waitFor(() => expect(mocks.scenarios).toHaveBeenCalledWith(
      1,
      10,
      {
        build: 4,
        generation: 'generation-4',
        q: 'login',
        outcome: ['failed'],
        suite: 'Billing',
        tags: ['smoke', 'desktop'],
        sort: 'duration',
        page: 2,
        limit: 50,
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    ));
    expect(mocks.scenario).toHaveBeenCalledWith(
      1,
      10,
      'scenario-1',
      { build: 4, generation: 'generation-4' },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByText('Some scenario evidence was omitted because it could not be displayed safely.')).toBeTruthy();
    expect(screen.queryByText('report_detail_sanitized')).toBeNull();
    expect((screen.getByRole('searchbox', { name: 'Search scenarios' }) as HTMLInputElement).value).toBe('login');
    expect((screen.getByRole('combobox', { name: 'Filter by suite or feature' }) as HTMLSelectElement).value).toBe('Billing');
    expect(screen.getByText('Feature labels are used when a report has no suite.')).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Sort scenarios' }) as HTMLSelectElement).value).toBe('duration');
    expect((screen.getByLabelText('Failed') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('smoke') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('desktop') as HTMLInputElement).checked).toBe(true);
  });

  it('keeps earlier failed-attempt evidence collapsed until inspected', async () => {
    mocks.navigation.search = 'scenario=scenario-1';
    const previousAttempt = {
      ...scenarioSummary,
      id: 'attempt-1',
      status: 'failed' as const,
      message: 'The payment service timed out on the first attempt.',
      steps: [{
        id: 'attempt-step-1',
        name: 'Submit payment',
        status: 'failed' as const,
        start: null,
        stop: null,
        durationMs: 8500,
        message: 'Gateway did not respond before timeout.',
        parameters: [],
        attachments: [],
        steps: [],
      }],
      fixtures: [],
      attachments: [{
        id: 'attempt-attachment-1',
        name: 'gateway-response.txt',
        mimeType: 'text/plain',
        size: 8,
        available: true,
      }],
    };
    const finalAttempt = {
      ...scenarioSummary,
      id: 'attempt-2',
      status: 'passed' as const,
    };
    mocks.scenarios.mockResolvedValue({ data: scenarioPage([{ ...scenarioSummary, status: 'passed', attemptCount: 2 }]) });
    mocks.scenario.mockResolvedValue({
      data: {
        ...scenarioDetail,
        status: 'passed',
        message: null,
        attempts: [previousAttempt, finalAttempt],
      },
    });
    mocks.attachment.mockResolvedValue({ blob: new Blob(['gateway error'], { type: 'text/plain' }), filename: 'gateway-response.txt' });

    render(<TestRunReportsPage projectId={1} runId={10} />);

    expect(await screen.findByRole('heading', { name: 'Customer can pay invoice' })).toBeTruthy();
    const attemptSummary = screen.getByText('Attempt 1').closest('summary');
    expect(attemptSummary).toBeTruthy();
    expect(attemptSummary?.closest('details')?.open).toBe(false);
    expect(screen.queryByRole('heading', { name: 'Attempt failure details' })).toBeNull();
    expect(screen.queryByText('Submit payment')).toBeNull();

    fireEvent.click(attemptSummary!);

    expect(await screen.findByRole('heading', { name: 'Attempt failure details' })).toBeTruthy();
    expect(screen.getByText('The payment service timed out on the first attempt.')).toBeTruthy();
    const stepSummary = screen.getByText('Submit payment').closest('summary');
    expect(stepSummary).toBeTruthy();
    fireEvent.click(stepSummary!);
    expect(screen.getByText('Gateway did not respond before timeout.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    await waitFor(() => expect(mocks.attachment).toHaveBeenCalledWith(
      1,
      10,
      'attempt-attachment-1',
      { build: 1, generation: 'generation-current' },
    ));
  });

  it('labels previous evidence and never presents a failed generation summary as current', async () => {
    mocks.navigation.search = 'build=1&generation=previous-generation';
    mocks.overview.mockResolvedValue({
      data: overview({
        status: 'failed',
        generation: 'failed-generation',
        previousGeneration: 'previous-generation',
        reason: 'parser_failed',
        summary: {
          total: 23,
          attempts: 31,
          muted: 2,
          byOutcome: { passed: 15, failed: 5, broken: 1, skipped: 1, unknown: 1 },
          durationMs: 99_000,
          scenarioDurationMs: 180_000,
        },
      }),
    });
    mocks.scenarios.mockResolvedValue({ data: scenarioPage() });

    render(<TestRunReportsPage projectId={1} runId={10} />);

    expect(await screen.findByRole('heading', { name: 'Report generation failed' })).toBeTruthy();
    expect(screen.getByText(/These scenarios are pinned to a previously published generation/)).toBeTruthy();
    expect(await screen.findByText('Customer can pay invoice')).toBeTruthy();
    expect(screen.queryByText(/previous-generation/)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Report summary' })).toBeNull();
    expect(screen.queryByText('Raw result attempts')).toBeNull();
    expect(mocks.scenarios).toHaveBeenCalledWith(
      1,
      10,
      expect.objectContaining({ generation: 'previous-generation' }),
      expect.anything(),
    );
  });

  it('translates overview notes and keeps parser identifiers out of the report header', async () => {
    mocks.overview.mockResolvedValue({
      data: overview({
        diagnostics: ['report_details_omitted', 'report_detail_sanitized'],
        generation: 'internal-generation-id',
        sourceRevision: 'internal-source-revision',
        generationVersion: 42,
      }),
    });

    const view = render(<TestRunReportsPage projectId={1} runId={10} />);

    expect(await screen.findByRole('heading', { name: 'Build #1' })).toBeTruthy();
    expect(view.container.textContent).toContain('Workflow: CI');
    expect(view.container.textContent).toContain('Branch: main');
    expect(view.container.textContent).toContain('Commit: 0123456789ab');
    expect(screen.queryByText(/internal-generation-id|internal-source-revision|Parser v42/)).toBeNull();

    const notes = screen.getByText('Report notes (2)');
    const notesDetails = notes.closest('details');
    expect(notesDetails?.open).toBe(false);
    fireEvent.click(notes);
    expect(screen.getByText('Some report details were omitted because they could not be displayed safely.')).toBeTruthy();
    expect(screen.getByText('Some scenario evidence was omitted because it could not be displayed safely.')).toBeTruthy();
    expect(screen.queryByText('report_details_omitted')).toBeNull();
    expect(screen.queryByText('report_detail_sanitized')).toBeNull();
  });
});
