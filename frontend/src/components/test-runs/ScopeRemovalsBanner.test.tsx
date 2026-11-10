import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ScopeRemovalsBanner from './ScopeRemovalsBanner';

const { mockResolve } = vi.hoisted(() => ({ mockResolve: vi.fn() }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { resolveScope: mockResolve } }));
vi.mock('next/link', () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));

let nextId = 1;
const removal = (testCaseId: number, kind: string, extra: Record<string, unknown> = {}) => ({
  id: nextId++, testCaseId, refId: `TC-${testCaseId}`, title: `Case ${testCaseId}`, kind,
  jobName: null, caseState: 'trashed', ...extra,
}) as any;

describe('ScopeRemovalsBanner', () => {
  beforeEach(() => { vi.clearAllMocks(); nextId = 1; });
  afterEach(() => cleanup());

  it('lists a case once however many places it was removed from', () => {
    const removals = [
      removal(1, 'configured'), removal(1, 'layout_assignment', { jobName: 'Job 2' }),
      removal(2, 'configured'), removal(2, 'layout_assignment', { jobName: 'Job 2' }),
    ];
    render(<ScopeRemovalsBanner projectId={1} removals={removals} emptyJobs={[]} onChanged={vi.fn()} />);

    const rows = screen.getByTestId('trashed-removals').querySelectorAll('li');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('next build, job Job 2');
    expect(screen.getByTestId('trashed-removals').textContent).toContain('2 deleted test cases were removed from this run');
  });

  it('collapses a long list behind Show all', () => {
    const removals = Array.from({ length: 12 }, (_, index) => removal(index + 1, 'configured'));
    render(<ScopeRemovalsBanner projectId={1} removals={removals} emptyJobs={[]} onChanged={vi.fn()} />);

    expect(screen.getByTestId('trashed-removals').querySelectorAll('li')).toHaveLength(5);
    fireEvent.click(screen.getByText('Show all 12'));
    expect(screen.getByTestId('trashed-removals').querySelectorAll('li')).toHaveLength(12);
  });

  it('on a job page hides other jobs\' removals but keeps run-level ones', () => {
    const removals = [
      removal(1, 'configured'),
      removal(2, 'layout_assignment', { jobName: 'Job 1' }),
      removal(3, 'layout_assignment', { jobName: 'Job 2' }),
    ];
    render(<ScopeRemovalsBanner projectId={1} jobName="Job 1" removals={removals} emptyJobs={[{ id: 'a', name: 'Job 1' }, { id: 'b', name: 'Job 2' }]} onChanged={vi.fn()} />);

    const text = screen.getByTestId('trashed-removals').textContent!;
    expect(text).toContain('TC-1');
    expect(text).toContain('TC-2');
    expect(text).not.toContain('TC-3');
    expect(screen.getByTestId('empty-jobs-alert').textContent).toContain('Job 1');
    expect(screen.getByTestId('empty-jobs-alert').textContent).not.toContain('Job 2');
  });

  it('adds a restored case back in one action covering all its places', async () => {
    mockResolve.mockResolvedValue({ data: { applied: 2, skipped: [] } });
    const onChanged = vi.fn();
    const removals = [
      removal(5, 'configured', { caseState: 'restored' }),
      removal(5, 'layout_assignment', { caseState: 'restored', jobName: 'Job 2' }),
    ];
    render(<ScopeRemovalsBanner projectId={1} removals={removals} emptyJobs={[]} onChanged={onChanged} />);

    expect(screen.queryByTestId('trashed-removals')).toBeNull();
    fireEvent.click(screen.getByText('Add back'));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockResolve).toHaveBeenCalledWith(1, [1, 2], true);
  });
});
