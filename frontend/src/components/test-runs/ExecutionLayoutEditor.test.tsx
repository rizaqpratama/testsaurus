'use client';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ExecutionLayoutEditor from './ExecutionLayoutEditor';
import type { TestCase } from '@/types';
import { buildDefaultExecutionLayout } from '@/types';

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

vi.mock('./ExecutionLayoutAssignmentDialog', () => ({
  default: ({ open }: { open: boolean }) => (
    open ? <div data-testid="execution-layout-assignment-dialog" /> : null
  ),
}));

afterEach(cleanup);

describe('ExecutionLayoutEditor', () => {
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
});
