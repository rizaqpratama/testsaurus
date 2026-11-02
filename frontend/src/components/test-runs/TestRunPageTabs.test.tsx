import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TestRunPageTabs from './TestRunPageTabs';

const state = vi.hoisted(() => ({ pathname: '/projects/1/test-runs/10', search: 'build=2' }));
vi.mock('next/navigation', () => ({ usePathname: () => state.pathname, useSearchParams: () => new URLSearchParams(state.search) }));
afterEach(cleanup);
beforeEach(() => { state.search = 'build=2'; });

describe('Test run section navigation', () => {
  it('carries only build between Results, Review, and Settings', () => {
    state.pathname = '/projects/1/test-runs/10';
    state.search = 'build=3&view=suites&scenario=abc';
    render(<TestRunPageTabs projectId={1} runId={10} />);
    expect(screen.queryByTestId('test-run-tab-reports')).toBeNull();
    expect(screen.getByTestId('test-run-tab-results').getAttribute('href')).toBe('/projects/1/test-runs/10?build=3');
    expect(screen.getByTestId('test-run-tab-review').getAttribute('href')).toBe('/projects/1/test-runs/10/review?build=3');
    expect(screen.getByTestId('test-run-tab-settings').getAttribute('href')).toBe('/projects/1/test-runs/10/settings?build=3');
  });

  it.each([
    ['/projects/1/test-runs/10', 'results'],
    ['/projects/1/test-runs/10/review', 'review'],
    ['/projects/1/test-runs/10/settings', 'settings'],
  ])('activates %s correctly', (pathname, active) => {
    state.pathname = pathname;
    render(<TestRunPageTabs projectId={1} runId={10} />);
    for (const tab of ['results', 'review', 'settings']) {
      expect(screen.getByTestId(`test-run-tab-${tab}`).getAttribute('aria-current')).toBe(tab === active ? 'page' : null);
    }
  });
});
