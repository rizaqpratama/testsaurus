import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TestRunsPage from './page';

const { mockList, mockSuites } = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockSuites: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ projectId: '7' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: { list: (...args: unknown[]) => mockList(...args), remove: vi.fn() },
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: { list: (...args: unknown[]) => mockSuites(...args) },
}));

vi.mock('@/components/test-runs/TestRunList', () => ({
  default: ({ runs }: { runs: { name: string }[] }) => (
    <ul>{runs.map((run) => <li key={run.name}>{run.name}</li>)}</ul>
  ),
}));

function page(data: { name: string }[], meta: { total: number; page: number; pages: number; limit: number }) {
  return { data, meta };
}

describe('test run list sections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSuites.mockResolvedValue({ data: [] });
    mockList.mockImplementation((_projectId: number, filters: { membership?: string; page?: number; status?: string }) => {
      if (filters.membership === 'measured') {
        return Promise.resolve(page([{ name: 'Old measured' }], { total: 1, page: 1, pages: 1, limit: 50 }));
      }
      if (filters.page === 2) {
        return Promise.resolve(page([{ name: 'Older other' }], { total: 25, page: 2, pages: 2, limit: 20 }));
      }
      return Promise.resolve(page([{ name: 'Newest other' }], { total: 25, page: 1, pages: 2, limit: 20 }));
    });
  });
  afterEach(cleanup);

  it('keeps measured runs above other pages and applies the same filters to both', async () => {
    render(<TestRunsPage />);
    expect(await screen.findByText('Old measured')).toBeTruthy();
    expect(screen.getByText('Newest other')).toBeTruthy();
    const measured = screen.getByTestId('measured-test-runs');
    const other = screen.getByTestId('other-test-runs');
    expect(measured.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('26 runs')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Measured test runs (1)' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Other test runs (25)' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('Older other')).toBeTruthy());
    expect(screen.getByText('Old measured')).toBeTruthy();
    expect(mockList).toHaveBeenCalledWith(7, expect.objectContaining({ membership: 'measured', page: 1, limit: 50 }));
    expect(mockList).toHaveBeenCalledWith(7, expect.objectContaining({ membership: 'other', page: 2, limit: 20 }));
  });
});
