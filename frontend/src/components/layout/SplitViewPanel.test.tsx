import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import SplitViewPanel from './SplitViewPanel';

const { mockGet } = vi.hoisted(() => ({
  mockGet: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    get: mockGet,
  },
}));

vi.mock('@/components/test-cases/TestCaseDetail', () => ({
  default: ({ testCase }: { testCase: { id: number; title: string } }) => (
    <div data-testid="test-case-detail">{testCase.title}</div>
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
});