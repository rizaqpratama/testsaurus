import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import ProjectCard from './ProjectCard';
import type { BambooProject, BambooPlanDetails } from '@/lib/api/expedio-runner';

vi.mock('next/link', () => ({
  default: ({ children, href, className }: any) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('./PlanDetailsTable', () => ({
  default: ({ planDetails }: { planDetails: BambooPlanDetails[] }) => (
    <div data-testid="plan-table">{planDetails.length} plans</div>
  ),
}));

afterEach(cleanup);

function makeProject(overrides: Partial<BambooProject> = {}): BambooProject {
  return {
    id: 1,
    name: 'My Project',
    is_valid: true,
    metabase_url: null,
    sprint_name: null,
    sprint_id: null,
    jira_board_id: null,
    jira_filter: null,
    ...overrides,
  };
}

function makePlan(overrides: Partial<BambooPlanDetails> = {}): BambooPlanDetails {
  return {
    bamboo_plan_key: 'PROJ-PLAN',
    bamboo_plan_name: 'Test Plan',
    latest_build_number: 1,
    created_at: Date.now(),
    cucumber_project_id: 1,
    ...overrides,
  };
}

describe('ProjectCard', () => {
  it('renders project name', () => {
    const project = makeProject({ name: 'My Project' });
    render(<ProjectCard project={project} planDetails={[]} projectId={1} />);
    expect(screen.getByText('My Project')).toBeTruthy();
  });

  it('renders plan count with singular', () => {
    const project = makeProject();
    const plans = [makePlan()];
    render(<ProjectCard project={project} planDetails={plans} projectId={1} />);
    expect(screen.getByText('1 plan')).toBeTruthy();
  });

  it('renders plan count with plural', () => {
    const project = makeProject();
    const plans = [makePlan(), makePlan({ bamboo_plan_key: 'PROJ-PLAN2' })];
    render(<ProjectCard project={project} planDetails={plans} projectId={1} />);
    expect(screen.getByText('2 plans')).toBeTruthy();
  });

  it('renders sprint name when available', () => {
    const project = makeProject({ sprint_name: 'Sprint 23' });
    render(<ProjectCard project={project} planDetails={[]} projectId={1} />);
    expect(screen.getByText('Sprint 23')).toBeTruthy();
  });

  it('does not render sprint name when not available', () => {
    const project = makeProject({ sprint_name: null });
    render(<ProjectCard project={project} planDetails={[]} projectId={1} />);
    expect(screen.queryByText('Sprint 23')).toBeNull();
  });

  it('shows chevron right when collapsed', () => {
    const project = makeProject();
    render(<ProjectCard project={project} planDetails={[]} projectId={1} />);
    expect(screen.queryByTestId('plan-table')).toBeNull();
  });

  it('expands to show plan details table when clicked', () => {
    const project = makeProject();
    const plans = [makePlan()];
    render(<ProjectCard project={project} planDetails={plans} projectId={1} />);
    const btn = screen.getByRole('button');
    fireEvent.click(btn);
    expect(screen.getByTestId('plan-table')).toBeTruthy();
  });

  it('collapses when clicked again', () => {
    const project = makeProject();
    const plans = [makePlan()];
    render(<ProjectCard project={project} planDetails={plans} projectId={1} />);
    const btn = screen.getByRole('button');
    fireEvent.click(btn);
    expect(screen.getByTestId('plan-table')).toBeTruthy();
    fireEvent.click(btn);
    expect(screen.queryByTestId('plan-table')).toBeNull();
  });

  it('does not show plan table when expanded but no plans', () => {
    const project = makeProject();
    render(<ProjectCard project={project} planDetails={[]} projectId={1} />);
    const btn = screen.getByRole('button');
    fireEvent.click(btn);
    expect(screen.queryByTestId('plan-table')).toBeNull();
  });
});
