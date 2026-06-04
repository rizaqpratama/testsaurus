import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import PlanDetailsTable from './PlanDetailsTable';
import type { BambooPlanDetails } from '@/lib/api/expedio-runner';

vi.mock('next/link', () => ({
  default: ({ children, href, className }: any) => (
    <a href={href} className={className} data-href={href}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

function makePlan(overrides: Partial<BambooPlanDetails> = {}): BambooPlanDetails {
  return {
    bamboo_plan_key: 'PROJ-PLAN',
    bamboo_plan_name: 'Test Plan',
    latest_build_number: 42,
    created_at: Date.now(),
    cucumber_project_id: 1,
    ...overrides,
  };
}

describe('PlanDetailsTable', () => {
  it('renders plan key', () => {
    const plans = [makePlan({ bamboo_plan_key: 'PROJ-PLAN', bamboo_plan_name: 'My Plan' })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    expect(screen.getByText('PROJ-PLAN')).toBeTruthy();
  });

  it('renders plan name', () => {
    const plans = [makePlan({ bamboo_plan_name: 'My Plan' })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    expect(screen.getByText('My Plan')).toBeTruthy();
  });

  it('renders build number', () => {
    const plans = [makePlan({ latest_build_number: 42 })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    expect(screen.getByText('#42')).toBeTruthy();
  });

  it('renders master badge for master plans', () => {
    const plans = [makePlan({ bamboo_plan_key: 'PROJ-PLAN' })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    expect(screen.getByText('master')).toBeTruthy();
  });

  it('does not render master badge for non-master plans', () => {
    const plans = [makePlan({ bamboo_plan_key: 'PROJ-PLAN1' })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    expect(screen.queryByText('master')).toBeNull();
  });

  it('renders View link with correct href', () => {
    const plans = [makePlan({ bamboo_plan_key: 'PROJ-PLAN', latest_build_number: 42 })];
    render(<PlanDetailsTable planDetails={plans} projectId={5} />);
    const link = screen.getByText('View');
    const anchor = link.closest('a');
    expect(anchor?.getAttribute('data-href')).toBe('/projects/5/expedio-runner/PROJ-PLAN-42');
  });

  it('renders formatted date', () => {
    const plans = [makePlan({ created_at: 1700000000000 })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    const dateCell = screen.getAllByText(/[\d]{2}\/[\d]{2}\/[\d]{4}/)[0];
    expect(dateCell).toBeTruthy();
  });

  it('renders "-" for missing timestamp', () => {
    const plans = [makePlan({ created_at: 0 })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);
  });

  it('sorts master plans before non-master plans', () => {
    const plans = [
      makePlan({ bamboo_plan_key: 'PROJ-PLAN1' }),
      makePlan({ bamboo_plan_key: 'PROJ-PLAN' }),
    ];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    const keys = screen.getAllByText(/PROJ-PLAN/);
    expect(keys[0].textContent).toBe('PROJ-PLAN');
  });

  it('toggles sort direction when header is clicked', () => {
    const plans = [makePlan({ bamboo_plan_key: 'PROJ-PLAN' })];
    render(<PlanDetailsTable planDetails={plans} projectId={1} />);
    const header = screen.getByText('Plan Key').closest('th');
    expect(header).toBeTruthy();
    fireEvent.click(header!);
    const arrow = screen.getByText('↓');
    expect(arrow).toBeTruthy();
  });
});
