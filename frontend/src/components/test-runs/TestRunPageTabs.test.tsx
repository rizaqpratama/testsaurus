import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TestRunPageTabs from './TestRunPageTabs';

const state = vi.hoisted(() => ({ pathname: '/projects/1/test-runs/10', search: 'build=3&executionId=99' }));
vi.mock('next/navigation', () => ({ usePathname: () => state.pathname, useSearchParams: () => new URLSearchParams(state.search) }));
afterEach(cleanup);
beforeEach(() => { state.search = 'build=3&executionId=99'; });

describe('Test run section navigation', () => {
  it('preserves result execution context while keeping section filters local', () => {
    state.pathname = '/projects/1/test-runs/10/review';
    state.search = 'build=3&executionId=99&q=Outline&page=2&outcome=failed&tags=smoke&scenario=scenario-1&generation=generation-a';
    render(<TestRunPageTabs projectId={1} runId={10} />);
    expect(screen.getByTestId('test-run-tab-results').getAttribute('href')).toBe('/projects/1/test-runs/10?build=3&executionId=99');
    expect(screen.getByTestId('test-run-tab-reports').getAttribute('href')).toBe('/projects/1/test-runs/10/reports?build=3');
    expect(screen.getByTestId('test-run-tab-review').getAttribute('href')).toBe('/projects/1/test-runs/10/review?build=3');
  });
  it.each([
    ['/projects/1/test-runs/10', 'results'],
    ['/projects/1/test-runs/10/review', 'review'],
    ['/projects/1/test-runs/10/reports', 'reports'],
    ['/projects/1/test-runs/10/settings', 'settings'],
    ['/projects/1/test-runs/10/settings/jobs/2', 'settings'],
    ['/projects/1/test-runs/10/settings/jobs/job-persisted-id', 'settings'],
    ['/projects/1/test-runs/10/schedule', 'settings'],
  ])('activates %s correctly', (pathname, active) => {
    state.pathname = pathname;
    render(<TestRunPageTabs projectId={1} runId={10} />);
    for (const tab of ['results', 'review', 'reports', 'settings']) {
      expect(screen.getByTestId(`test-run-tab-${tab}`).getAttribute('aria-current')).toBe(tab === active ? 'page' : null);
    }
    expect(screen.getByTestId('test-run-tab-results').getAttribute('href')).toBe('/projects/1/test-runs/10?build=3&executionId=99');
    expect(screen.getByTestId('test-run-tab-review').getAttribute('href')).toBe('/projects/1/test-runs/10/review?build=3');
  });

  it('preserves result context when returning from nested job settings', () => {
    state.pathname = '/projects/1/test-runs/10/settings/jobs/job-persisted-id';
    state.search = 'build=3&executionId=99&q=stale';
    render(<TestRunPageTabs projectId={1} runId={10} />);
    expect(screen.getByTestId('test-run-tab-settings').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('test-run-tab-results').getAttribute('href')).toBe('/projects/1/test-runs/10?build=3&executionId=99');
  });
});
