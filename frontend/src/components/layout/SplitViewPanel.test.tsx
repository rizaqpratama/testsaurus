import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import SplitViewPanel from './SplitViewPanel';
import { ApiError } from '@/lib/api/client';

const { mockGet } = vi.hoisted(() => ({
  mockGet: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    get: mockGet,
  },
}));

vi.mock('@/components/test-cases/TestCaseDetail', () => ({
  default: ({ testCase }: { testCase: { id: number; title: string; automationTestCoverage?: string } }) => (
    <div data-testid="test-case-detail">{testCase.title}<span>{testCase.automationTestCoverage}</span></div>
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <div data-testid="spinner" />,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe('SplitViewPanel', () => {
  it('shows spinner while loading', () => {
    mockGet.mockReturnValue(new Promise(() => {}));
    render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    expect(screen.getByTestId('spinner')).toBeTruthy();
  });

  it('shows test case detail after loading', async () => {
    mockGet.mockResolvedValue({ data: { id: 1, title: 'Login Test', projectId: 5 } });
    render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId('test-case-detail')).toBeTruthy();
    });
    expect(screen.getByText('Login Test')).toBeTruthy();
  });

  it('calls onClose when close button is clicked', () => {
    mockGet.mockResolvedValue({ data: { id: 1, title: 'Test', projectId: 5 } });
    const onClose = vi.fn();
    render(<SplitViewPanel testCaseId={1} width={480} onClose={onClose} />);
    screen.getByTitle('Close split view').click();
    expect(onClose).toHaveBeenCalled();
  });

  it('displays "Split View" header', () => {
    mockGet.mockResolvedValue({ data: { id: 1, title: 'Test', projectId: 5 } });
    render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    expect(screen.getByText('Split View')).toBeTruthy();
  });

  it('fetches test case with the correct ID', async () => {
    mockGet.mockResolvedValue({ data: { id: 42, title: 'Test', projectId: 5 } });
    render(<SplitViewPanel testCaseId={42} width={500} onClose={vi.fn()} />);
    expect(mockGet).toHaveBeenCalledWith(42);
  });

  it('resets test case when testCaseId changes', async () => {
    mockGet.mockResolvedValue({ data: { id: 1, title: 'First', projectId: 5 } });
    const { rerender } = render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('First')).toBeTruthy();
    });

    mockGet.mockResolvedValue({ data: { id: 2, title: 'Second', projectId: 5 } });
    rerender(<SplitViewPanel testCaseId={2} width={480} onClose={vi.fn()} />);
    expect(screen.getByTestId('spinner')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('Second')).toBeTruthy();
    });
  });

  it('offers retry after a load failure', async () => {
    mockGet.mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({ data: { id: 1, title: 'Recovered case', projectId: 5 } });
    render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    expect(await screen.findByText('Network unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered case')).toBeTruthy();
  });

  it.each([403, 404])('handles an unavailable case (%s) without an endless spinner', async (status) => {
    mockGet.mockRejectedValueOnce(new ApiError(status, 'Unavailable'));
    render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    expect(await screen.findByText('Case unavailable')).toBeTruthy();
    expect(screen.queryByTestId('test-case-detail')).toBeNull();
    expect(screen.queryByTestId('spinner')).toBeNull();
  });

  it('does not render a case from a different project than the review URL', async () => {
    mockGet.mockResolvedValueOnce({ data: { id: 1, title: 'Other project case', projectId: 99 } });
    render(<SplitViewPanel testCaseId={1} projectId={5} width={480} onClose={vi.fn()} />);
    expect(await screen.findByText('Case unavailable')).toBeTruthy();
    expect(screen.queryByText('Other project case')).toBeNull();
  });

  it('ignores a slow response for a previously selected case', async () => {
    let resolveFirst!: (value: unknown) => void;
    mockGet.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ data: { id: 2, title: 'Second case', projectId: 5 } });
    const view = render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    view.rerender(<SplitViewPanel testCaseId={2} width={480} onClose={vi.fn()} />);
    expect(await screen.findByText('Second case')).toBeTruthy();
    await act(async () => { resolveFirst({ data: { id: 1, title: 'Late first case', projectId: 5 } }); });
    expect(screen.queryByText('Late first case')).toBeNull();
    expect(screen.getByText('Second case')).toBeTruthy();
  });

  it('ignores a late error from a previously selected case', async () => {
    let rejectFirst!: (reason: Error) => void;
    mockGet.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectFirst = reject; }))
      .mockResolvedValueOnce({ data: { id: 2, title: 'Second case', projectId: 5 } });
    const view = render(<SplitViewPanel testCaseId={1} width={480} onClose={vi.fn()} />);
    view.rerender(<SplitViewPanel testCaseId={2} width={480} onClose={vi.fn()} />);
    expect(await screen.findByText('Second case')).toBeTruthy();
    await act(async () => { rejectFirst(new Error('Old request failed')); });
    expect(screen.queryByText('Old request failed')).toBeNull();
    expect(screen.getByText('Second case')).toBeTruthy();
  });

  it('reloads coverage when its targeted refresh version changes', async () => {
    mockGet.mockResolvedValueOnce({ data: { id: 1, title: 'Case', projectId: 5, automationTestCoverage: 'stale' } })
      .mockResolvedValueOnce({ data: { id: 1, title: 'Case', projectId: 5, automationTestCoverage: 'auto' } });
    const view = render(<SplitViewPanel testCaseId={1} refreshVersion={0} width={480} onClose={vi.fn()} />);
    expect(await screen.findByText('stale')).toBeTruthy();
    view.rerender(<SplitViewPanel testCaseId={1} refreshVersion={1} width={480} onClose={vi.fn()} />);
    expect(screen.getByTestId('spinner')).toBeTruthy();
    expect(await screen.findByText('auto')).toBeTruthy();
    expect(mockGet).toHaveBeenCalledTimes(2);
  });
});
