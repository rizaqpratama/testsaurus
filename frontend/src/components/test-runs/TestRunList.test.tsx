import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import TestRunList from './TestRunList';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

afterEach(cleanup);

function createRun(overrides: Record<string, unknown> = {}) {
  return {
    id: 101,
    name: 'Nightly Regression',
    description: 'Smoke and critical path checks',
    status: 'running',
    executionMode: 'automated',
    testSuiteWorkflowId: 7,
    testSuiteWorkflow: null,
    scopeFilter: undefined,
    createdAt: '2026-05-16T00:00:00.000Z',
    items: [
      { executionStatus: 'passed' },
      { executionStatus: 'failed' },
      { executionStatus: 'not_executed' },
    ],
    ...overrides,
  } as any;
}

describe('TestRunList', () => {
  it('renders empty state when no runs are provided', () => {
    render(<TestRunList runs={[]} projectId={7} onDelete={vi.fn()} />);

    expect(screen.getByText('No test runs yet')).toBeTruthy();
    expect(screen.getByText('Create your first test run to start executing tests.')).toBeTruthy();
  });

  it('renders run details, provider badge, and execution summary', () => {
    render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);

    expect(screen.getByRole('link', { name: 'Nightly Regression' })).toBeTruthy();
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.getByText('3 TCs')).toBeTruthy();
    expect(screen.getByText('2/3 executed')).toBeTruthy();
    expect(screen.getByText('1 passed')).toBeTruthy();
    expect(screen.getByText('1 failed')).toBeTruthy();
  });

  it('calls onDelete with run id when delete button is clicked', () => {
    const onDelete = vi.fn();
    render(<TestRunList runs={[createRun({ id: 55 })]} projectId={7} onDelete={onDelete} />);

    fireEvent.click(screen.getByTestId('test-run-delete-55'));

    expect(onDelete).toHaveBeenCalledWith(55);
  });

  it('hides provider badge for manual runs', () => {
    render(<TestRunList runs={[createRun({ executionMode: 'manual' })]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.queryByText('GitHub')).toBeNull();
  });

  it('falls back to raw status for unknown status', () => {
    render(<TestRunList runs={[createRun({ status: 'queued_unknown' })]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.getByText('queued_unknown')).toBeTruthy();
  });

  it('shows no test cases text for empty items', () => {
    render(<TestRunList runs={[createRun({ items: [] })]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.getByText('No test cases')).toBeTruthy();
  });

  it('counts flattened Scenario Outline children when computing run progress', () => {
    const twoRowOutline = [
      'Scenario Outline: feed',
      '  Given I feed <food>',
      '  Examples:',
      '  | food |',
      '  | apple |',
      '  | banana |',
    ].join('\n');
    const run = createRun({
      items: [
        {
          id: 10,
          executionStatus: 'not_executed',
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotSteps: { rawContent: twoRowOutline },
        },
        { id: 11, executionStatus: 'not_executed', parentOutlineId: 10, outlineIdx: 0, tcRefId: 'FEED#0' },
        { id: 12, executionStatus: 'not_executed', parentOutlineId: 10, outlineIdx: 1, tcRefId: 'FEED#1' },
        { executionStatus: 'passed' },
      ],
    });
    render(<TestRunList runs={[run]} projectId={7} onDelete={vi.fn()} />);

    // 2 outline rows + 1 plain = 3 total scenarios; 1 executed (the plain one).
    expect(screen.getByText('1/3 executed')).toBeTruthy();
    expect(screen.getByText('1 passed')).toBeTruthy();
  });

  it('counts each flattened outline child individually by status', () => {
    const twoRowOutline = [
      'Scenario Outline: feed',
      '  Given I feed <food>',
      '  Examples:',
      '  | food |',
      '  | apple |',
      '  | banana |',
    ].join('\n');
    const run = createRun({
      items: [
        {
          id: 20,
          executionStatus: 'completed',
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotSteps: { rawContent: twoRowOutline },
        },
        { id: 21, executionStatus: 'passed', parentOutlineId: 20, outlineIdx: 0, tcRefId: 'FEED#0' },
        { id: 22, executionStatus: 'failed', parentOutlineId: 20, outlineIdx: 1, tcRefId: 'FEED#1' },
        { executionStatus: 'passed' },
      ],
    });
    render(<TestRunList runs={[run]} projectId={7} onDelete={vi.fn()} />);

    // 3 scenarios total: 2 outline rows + 1 plain; all executed.
    expect(screen.getByText('3/3 executed')).toBeTruthy();
    expect(screen.getByText('2 passed')).toBeTruthy();
    expect(screen.getByText('1 failed')).toBeTruthy();
  });

  it('renders created date footer', () => {
    render(<TestRunList runs={[createRun()]} projectId={7} onDelete={vi.fn()} />);
    expect(screen.getByText(/Created/)).toBeTruthy();
  });
});
