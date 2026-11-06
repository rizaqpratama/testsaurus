'use client';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { useState } from 'react';
import ExecutionLayoutEditor from './ExecutionLayoutEditor';
import type { ExecutionLayout, JobPlanEnvEntry, TestCase } from '@/types';
import { buildDefaultExecutionLayout, JOB_PLAN_PHASES, JOB_PLAN_AUTOMATION_MODES } from '@/types';

const testCases: TestCase[] = [
  {
    id: 10,
    refId: 'POC-1',
    title: 'Smoke login',
    content: 'Scenario: Smoke login',
  } as TestCase,
  {
    id: 20,
    refId: 'POC-2',
    title: 'Checkout',
    content: 'Scenario: Checkout',
  } as TestCase,
];

const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

const { mockListTestDataProfiles } = vi.hoisted(() => ({
  mockListTestDataProfiles: vi.fn(),
}));

vi.mock('@/lib/api/github', () => ({
  githubApi: {
    listTestDataProfiles: mockListTestDataProfiles,
  },
}));

vi.mock('./ExecutionLayoutAssignmentDialog', () => ({
  default: ({ open }: { open: boolean }) => (
    open ? <div data-testid="execution-layout-assignment-dialog" /> : null
  ),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ExecutionLayoutEditor', () => {
  it.each(JOB_PLAN_AUTOMATION_MODES)('hides priority in existing %s layouts and removes it on edit', (mode) => {
    const onChange = vi.fn();
    const legacyLayout = buildDefaultExecutionLayout('5', mode, 'run-plan');
    legacyLayout.planEnv.push({ key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' });
    render(<ExecutionLayoutEditor projectId={5} layout={legacyLayout} onChange={onChange} folders={[]} testCases={testCases} selectedTestCaseIds={[10, 20]} outlineSelections={{}} showValidation={false} />);
    expect(screen.queryByText('NV_QA_PRIORITY')).toBeNull();
    expect(screen.queryByDisplayValue('P0 or HighPriority')).toBeNull();
    fireEvent.change(screen.getByDisplayValue(legacyLayout.planKey), { target: { value: 'updated-plan' } });
    expect(onChange.mock.lastCall?.[0].planEnv.some((entry: JobPlanEnvEntry) => entry.key === 'NV_QA_PRIORITY')).toBe(false);
    expect(onChange.mock.lastCall?.[0].jobs.map((job: ExecutionLayout['jobs'][number]) => job.assignments))
      .toEqual(legacyLayout.jobs.map((job) => job.assignments));
  });

  it('renders compact job cards without per-job case checkbox lists', () => {
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
      />,
    );

    expect(screen.getByTestId('execution-layout-summary')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-manage-assignments')).toBeTruthy();
    expect(screen.queryByText('ASSIGNED CASES')).toBeNull();
    expect(screen.getByTestId('execution-layout-job-0')).toBeTruthy();
  });

  it('hides validation until showValidation is enabled', () => {
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
      />,
    );

    expect(screen.queryByTestId('execution-layout-validation')).toBeNull();
  });

  it('shows aggregated validation instead of one line per unassigned case', () => {
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
      />,
    );

    const validation = screen.getByTestId('execution-layout-validation');
    expect(validation.textContent).toContain('executable scenarios not assigned');
    expect(validation.textContent).not.toContain('POC-1');
  });

  it('opens the assignment dialog with unassigned-only picker', async () => {
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-manage-job-0'));
    await waitFor(() => expect(screen.getByTestId('execution-layout-assignment-dialog')).toBeTruthy());
  });

  it('renders a plain input for NV_QA_TEST_DATA when no workflow repository is configured', () => {
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
      />,
    );

    expect(screen.getByTestId('execution-layout-test-data-input')).toBeTruthy();
    expect(screen.queryByTestId('execution-layout-test-data-select')).toBeNull();
    expect(mockListTestDataProfiles).not.toHaveBeenCalled();
  });

  it('adds jobs with fixed phase choices and preserves existing custom jobs', () => {
    const onChange = vi.fn();
    const customLayout: ExecutionLayout = {
      ...layout,
      phases: [...layout.phases!, { id: 'regression', name: 'Regression' }],
      jobs: [...layout.jobs, { ...layout.jobs[0], name: 'Job 2', phaseId: 'regression', phase: 'Regression' }],
    };
    function Harness() {
      const [current, setCurrent] = useState(customLayout);
      return <ExecutionLayoutEditor projectId={5} layout={current} onChange={(next) => { onChange(next); setCurrent(next); }} folders={[]} testCases={testCases} selectedTestCaseIds={[10, 20]} outlineSelections={{}} showValidation={false} />;
    }
    render(<Harness />);

    expect(screen.queryByTestId('execution-layout-add-phase')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Add job' })).toHaveLength(1);
    expect(screen.getByText('Regression jobs')).toBeTruthy();
    fireEvent.click(screen.getByTestId('execution-layout-add-job'));
    expect(onChange.mock.lastCall?.[0].jobs[2].phase).toBe('P2');

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Phase for Job 3' }), { key: 'Enter' });
    for (const phase of JOB_PLAN_PHASES) {
      expect(screen.getByRole('option', { name: phase })).toBeTruthy();
    }
    expect(screen.getByRole('option', { name: 'Regression' })).toBeTruthy();
    fireEvent.click(screen.getByRole('option', { name: 'P0' }));
    expect(onChange.mock.lastCall?.[0].jobs[2].phase).toBe('P0');
    expect(onChange.mock.lastCall?.[0].jobs[1].phaseId).toBe('regression');
    expect(onChange.mock.lastCall?.[0].phases.map((phase: { name: string }) => phase.name)).toEqual(['P0', 'P2', 'Regression']);
  });

  it('adds jobs to a phase and reorders jobs within that phase', () => {
    const onChange = vi.fn();
    function Harness() {
      const [current, setCurrent] = useState(layout);
      return <ExecutionLayoutEditor projectId={5} layout={current} onChange={(next) => { onChange(next); setCurrent(next); }} folders={[]} testCases={testCases} selectedTestCaseIds={[10, 20]} outlineSelections={{}} showValidation={false} />;
    }
    render(<Harness />);

    fireEvent.click(screen.getByTestId('execution-layout-add-job'));
    fireEvent.click(screen.getByTestId('execution-layout-add-job'));
    expect(onChange.mock.lastCall?.[0].jobs).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Move Job 3 up in P2' }));
    expect(onChange.mock.lastCall?.[0].jobs.map((job: { name: string }) => job.name)).toEqual(['Job 1', 'Job 3', 'Job 2']);
  });

  it('loads test data profiles from GitHub and renders a select', async () => {
    mockListTestDataProfiles.mockResolvedValue({
      data: [
        { name: 'default', path: 'tests/data/default.yml' },
        { name: 'demo', path: 'tests/data/demo.yml' },
        { name: 'sg/foo', path: 'tests/data/sg/foo.yml' },
      ],
    });

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(mockListTestDataProfiles).toHaveBeenCalledWith(5, 'qa-qax-automation-poc---py', 'master');
    });
    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-select')).toBeTruthy();
    });
  });

  it('keeps the profile picker visible when GitHub profile loading fails', async () => {
    mockListTestDataProfiles.mockRejectedValue(new Error('GitHub unavailable'));

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-select')).toBeTruthy();
    });
    expect(screen.getByText('Enter manually')).toBeTruthy();
  });

  it('switches NV_QA_TEST_DATA to manual entry when requested', async () => {
    mockListTestDataProfiles.mockResolvedValue({
      data: [{ name: 'demo', path: 'tests/data/demo.yml' }],
    });

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-select')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Enter manually'));

    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-input')).toBeTruthy();
    });
  });

  it('keeps a legacy NV_QA_TEST_DATA value visible in the select', async () => {
    mockListTestDataProfiles.mockResolvedValue({
      data: [{ name: 'demo', path: 'tests/data/demo.yml' }],
    });

    const legacyLayout = {
      ...layout,
      jobs: layout.jobs.map((job, index) => (
        index === 0
          ? {
            ...job,
            env: job.env.map((entry) => (
              entry.key === 'NV_QA_TEST_DATA'
                ? { ...entry, value: 'legacy-custom' }
                : entry
            )),
          }
          : job
      )),
    };

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={legacyLayout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-select')).toBeTruthy();
      expect(screen.getByText('legacy-custom')).toBeTruthy();
    });
  });

  it('shows an empty profile picker when the repository has no test data profiles', async () => {
    mockListTestDataProfiles.mockResolvedValue({ data: [] });

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-select')).toBeTruthy();
    });
    expect(screen.getByText('No tests/data/*.yml in qa-qax-automation-poc---py@master')).toBeTruthy();
    expect(screen.getByText('Enter manually')).toBeTruthy();
  });

  it('updates layout when NV_QA_TEST_DATA is edited manually', async () => {
    const onChange = vi.fn();

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={layout}
        onChange={onChange}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('execution-layout-test-data-select')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Enter manually'));

    const input = await screen.findByTestId('execution-layout-test-data-input');
    fireEvent.change(input, { target: { value: 'demo' } });

    expect(onChange).toHaveBeenCalled();
    const nextLayout = onChange.mock.calls.at(-1)?.[0];
    expect(nextLayout.jobs[0].env.find((entry: JobPlanEnvEntry) => entry.key === 'NV_QA_TEST_DATA')?.value).toBe('demo');
  });

  it('only switches manual entry for the job that requested it', async () => {
    mockListTestDataProfiles.mockResolvedValue({
      data: [{ name: 'demo', path: 'tests/data/demo.yml' }],
    });

    const multiJobLayout = {
      ...layout,
      jobs: [
        layout.jobs[0],
        {
          ...layout.jobs[0],
          name: 'Job 2',
          env: layout.jobs[0].env.map((entry) => (
            entry.key === 'NV_QA_TEST_DATA'
              ? { ...entry, value: 'other' }
              : entry
          )),
        },
      ],
    };

    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={multiJobLayout}
        onChange={vi.fn()}
        folders={[]}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        showValidation={false}
        githubRepoName="qa-qax-automation-poc---py"
        branch="master"
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByTestId('execution-layout-test-data-select')).toHaveLength(2);
    });

    fireEvent.click(screen.getAllByText('Enter manually')[0]);

    await waitFor(() => {
      expect(screen.getAllByTestId('execution-layout-test-data-input')).toHaveLength(1);
      expect(screen.getAllByTestId('execution-layout-test-data-select')).toHaveLength(1);
    });
  });
  it('does not expose a separate failed-rerun protocol setting', () => {
    const onChange = vi.fn();
    render(<ExecutionLayoutEditor projectId={5} layout={layout} onChange={onChange} folders={[]} testCases={testCases} selectedTestCaseIds={[10, 20]} outlineSelections={{}} showValidation={false} />);
    expect(screen.queryByText('Failed-test reruns for new builds')).toBeNull();
    expect(screen.queryByText('NV_QA_TESTSAURUS_ATTEMPTS')).toBeNull();
    fireEvent.change(screen.getByDisplayValue(layout.planKey), { target: { value: 'updated-plan' } });
    const planEnv = onChange.mock.lastCall?.[0].planEnv as Array<{ key: string; value: string }>;
    expect(planEnv.some((entry) => entry.key === 'NV_QA_TESTSAURUS_ATTEMPTS')).toBe(false);
  });

});


it('edits plan concurrency and job workers independently', () => {
  const onChange = vi.fn();
  render(<ExecutionLayoutEditor projectId={5} layout={layout} onChange={onChange} folders={[]} testCases={testCases} selectedTestCaseIds={[]} outlineSelections={{}} />);
  const host = screen.getByRole('spinbutton', { name: 'MAX_PARALLEL' });
  const workers = screen.getByRole('spinbutton', { name: 'Job 1: NV_QA_PARALLEL' });
  fireEvent.change(host, { target: { value: '2' } });
  expect(onChange.mock.lastCall?.[0].planEnv).toContainEqual({ key: 'MAX_PARALLEL', value: '2' });
  expect(onChange.mock.lastCall?.[0].jobs[0].env).toContainEqual({ key: 'NV_QA_PARALLEL', value: '1' });
  fireEvent.change(workers, { target: { value: '3' } });
  expect(onChange.mock.lastCall?.[0].jobs[0].env).toContainEqual({ key: 'NV_QA_PARALLEL', value: '3' });
  expect(onChange.mock.lastCall?.[0].planEnv.some((entry: JobPlanEnvEntry) => entry.key === 'NV_QA_PARALLEL')).toBe(false);
});

it('shows legacy worker settings on jobs and introduces a separate host limit', () => {
  const legacy = structuredClone(layout);
  legacy.planEnv = legacy.planEnv.filter((entry) => entry.key !== 'MAX_PARALLEL');
  legacy.planEnv.push({ key: 'NV_QA_PARALLEL', value: '3' });
  legacy.jobs[0].env = legacy.jobs[0].env.filter((entry) => entry.key !== 'NV_QA_PARALLEL');
  render(<ExecutionLayoutEditor projectId={5} layout={legacy} onChange={vi.fn()} folders={[]} testCases={testCases} selectedTestCaseIds={[]} outlineSelections={{}} />);
  expect((screen.getByRole('spinbutton', { name: 'MAX_PARALLEL' }) as HTMLInputElement).value).toBe('1');
  expect((screen.getByRole('spinbutton', { name: 'Job 1: NV_QA_PARALLEL' }) as HTMLInputElement).value).toBe('3');
});
