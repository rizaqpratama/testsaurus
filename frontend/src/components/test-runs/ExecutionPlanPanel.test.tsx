import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ExecutionPlanPanel from './ExecutionPlanPanel';
import type { ExecutionPlanSummary } from '@/types';

const sampleSummary: ExecutionPlanSummary = {
  planKey: 'TESTSAURUS-PLAN-POC',
  branchName: 'master',
  requestedBranch: 'master',
  phased: true,
  phases: [
    {
      phase: 'P0',
      jobs: [{
        name: 'Phase4 P0 API smoke',
        phase: 'P0',
        routingGroups: [[1]],
        routingGroupLabels: ['smoke'],
        routingTagIds: [1],
        routingTagNames: ['smoke'],
        compiledCaseCount: 1,
        automationMode: 'api',
      }],
    },
    {
      phase: 'P2',
      jobs: [{
        name: 'Phase4 P2 API follow-up',
        phase: 'P2',
        routingGroups: [[2]],
        routingGroupLabels: ['follow-up'],
        routingTagIds: [2],
        routingTagNames: ['follow-up'],
        automationMode: 'api',
      }],
    },
  ],
};

describe('ExecutionPlanPanel', () => {
  it('renders phases in order with routing groups for a preview plan', () => {
    render(<ExecutionPlanPanel variant="preview" summary={sampleSummary} />);

    expect(screen.getByText('Next execution plan')).toBeTruthy();
    expect(screen.getByTestId('execution-plan-phase-P0')).toBeTruthy();
    expect(screen.getByTestId('execution-plan-phase-P2')).toBeTruthy();
    expect(screen.getAllByText('Routes:').length).toBeGreaterThan(0);
    expect(screen.getByText('smoke')).toBeTruthy();
    expect(screen.getByText('1 case compiled for this build')).toBeTruthy();
    expect(screen.getByText(/Phases run sequentially on GitHub/)).toBeTruthy();
  });

  it('shows legacy empty state when no plan is selected', () => {
    render(<ExecutionPlanPanel variant="preview" summary={null} planKey={null} />);

    expect(screen.getByText(/No Testsaurus job plan is selected/)).toBeTruthy();
    expect(screen.getByText(/YAML list order/)).toBeTruthy();
  });

  it('labels snapshot builds with execution index', () => {
    render(
      <ExecutionPlanPanel
        variant="snapshot"
        summary={sampleSummary}
        planKey="TESTSAURUS-PLAN-POC"
        executionIndex={3}
      />,
    );

    expect(screen.getByText('Execution plan — Build #3')).toBeTruthy();
  });
});
