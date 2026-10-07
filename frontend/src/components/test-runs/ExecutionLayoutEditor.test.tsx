'use client';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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

afterEach(cleanup);

describe('ExecutionLayoutEditor', () => {
  it('renders repo fallback copy when layout mode is off', () => {
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={null}
        onChange={vi.fn()}
        testCases={testCases}
        selectedTestCaseIds={[10, 20]}
        outlineSelections={{}}
        useLayout={false}
        onUseLayoutChange={vi.fn()}
      />,
    );

    expect(screen.getByText(/repo job_configs file/i)).toBeTruthy();
  });

  it('creates a default layout when enabling layout mode', () => {
    const onChange = vi.fn();
    render(
      <ExecutionLayoutEditor
        projectId={5}
        layout={null}
        onChange={onChange}
        testCases={testCases}
        selectedTestCaseIds={[10]}
        outlineSelections={{}}
        useLayout={false}
        onUseLayoutChange={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-toggle'));
    expect(onChange).toHaveBeenCalledWith(buildDefaultExecutionLayout('5', 'api', 'run-plan'));
  });
});
