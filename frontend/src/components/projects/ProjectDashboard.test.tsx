import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Project, ProjectStats } from '@/types';
import ProjectDashboard from './ProjectDashboard';

afterEach(cleanup);

const stats = (): ProjectStats => ({
  calculatedAt: '2026-10-09T08:00:00.000Z',
  testCases: { total: 216, byStatus: { active: 125, draft: 91, deprecated: 0 }, byPriority: { critical: 4, high: 129, medium: 83, low: 0 }, recentlyAdded: [] },
  testRuns: { total: 1, byStatus: { not_started: 0, in_progress: 0, completed: 0, failed: 1 }, recent: [], passRateTrend: [] },
  coverage: { eligibleCount: 125, autoCount: 40, manualCount: 1, modifiedCount: 0, staleCount: 84, skippedCount: 0, otherCount: 0, unknownCount: 0, coveragePercent: 32 },
  tags: [], folderBreakdown: [], teamWorkload: [],
});
const project = { id: 4, name: 'CX - Recovery' } as Project;
const execution = (executionId: number, passRate: number | null) => ({
  id: 10, executionId, name: `Execution ${executionId}`, createdAt: '2026-01-01T00:00:00Z',
  finishedAt: `2026-10-0${executionId}T01:00:00Z`, passCount: passRate === null ? 0 : passRate / 10,
  failCount: passRate === null ? 0 : 9 - passRate / 10, errorCount: passRate === null ? 0 : 1,
  executedCount: passRate === null ? 0 : 10, passRate,
});

describe('Project overview', () => {
  it('shows the eligible denominator and explains how stale cases count', () => {
    render(<ProjectDashboard project={project} stats={stats()} />);
    expect(screen.getByText('32.0%')).toBeTruthy();
    expect(screen.getByText('40 of 125 eligible cases automated')).toBeTruthy();
    expect(screen.getByText(/Stale counts as non-automated, like manual/)).toBeTruthy();
    expect(screen.getByText(/Overview calculated/)).toBeTruthy();
    expect(screen.queryByText(/manual\+modified/)).toBeNull();
  });

  it('shows no eligible cases separately from zero coverage', () => {
    const data = stats();
    data.coverage = { ...data.coverage, eligibleCount: 0, autoCount: 0, coveragePercent: null };
    render(<ProjectDashboard project={project} stats={data} />);
    expect(screen.getByText('No eligible test cases.')).toBeTruthy();
    expect(screen.queryByText('0.0%')).toBeNull();
  });

  it('shows 100% for an all-auto population and bounds the progress bar', () => {
    const data = stats();
    data.coverage = { ...data.coverage, eligibleCount: 40, autoCount: 40, coveragePercent: 100 };
    render(<ProjectDashboard project={project} stats={data} />);
    expect(screen.getByText('100.0%')).toBeTruthy();
    const progress = screen.getByRole('progressbar', { name: 'Automation test coverage' });
    expect(progress.getAttribute('aria-valuenow')).toBe('100');
    expect((progress.firstElementChild as HTMLElement).style.width).toBe('100%');
  });

  it('selects the latest finished execution from the chronological trend', () => {
    const data = stats();
    data.testRuns.passRateTrend = [execution(1, 80), execution(2, 50)];
    render(<ProjectDashboard project={project} stats={data} />);
    const card = screen.getByText('Pass Rate').parentElement!;
    expect(within(card).getByText('50.0%')).toBeTruthy();
    expect(within(card).getByText(/from "Execution 2"/)).toBeTruthy();
    expect(screen.getByText(/Pass rate excludes skipped and unexecuted outcomes/)).toBeTruthy();
  });

  it('keeps a latest execution without qualifying outcomes unavailable', () => {
    const data = stats();
    data.testRuns.passRateTrend = [execution(1, 80), execution(2, null)];
    render(<ProjectDashboard project={project} stats={data} />);
    const card = screen.getByText('Pass Rate').parentElement!;
    expect(within(card).getByText('—')).toBeTruthy();
    expect(within(card).getByText(/No passed, failed, or error outcomes in "Execution 2"/)).toBeTruthy();
    expect(within(card).queryByText('80.0%')).toBeNull();
  });
});
