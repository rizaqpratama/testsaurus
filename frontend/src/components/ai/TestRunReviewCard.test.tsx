import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import TestRunReviewCard from './TestRunReviewCard';
import type { PendingTestRunPayload } from '@/lib/api/ai-chat';

afterEach(cleanup);

const mockListByProject = vi.fn();
const mockCreate = vi.fn();

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { listByProject: (...args: any[]) => mockListByProject(...args) },
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: { create: (...args: any[]) => mockCreate(...args) },
}));

function createPayload(): PendingTestRunPayload {
  return {
    testCases: [
      { id: 1, refId: 'TC-001', title: 'Login Test' },
      { id: 2, refId: 'TC-002', title: 'Logout Test' },
    ],
    context: 'Authentication release regression',
  };
}

describe('TestRunReviewCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListByProject.mockResolvedValue({ data: [] });
    mockCreate.mockResolvedValue({ data: { id: 50 } });
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    if (vi.isFakeTimers()) vi.useRealTimers();
  });

  it('renders header with test case count', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByText('2 test cases suggested')).toBeTruthy();
  });

  it('renders each test case with refId and title', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByText('TC-001')).toBeTruthy();
    expect(screen.getByText('Login Test')).toBeTruthy();
    expect(screen.getByText('TC-002')).toBeTruthy();
    expect(screen.getByText('Logout Test')).toBeTruthy();
  });

  it('removes a test case when remove button clicked', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const removeButtons = screen.getAllByTitle('Remove');
    fireEvent.click(removeButtons[0]);

    expect(screen.queryByText('TC-001')).toBeNull();
    expect(screen.getByText('TC-002')).toBeTruthy();
    expect(screen.getByText('1 test case suggested')).toBeTruthy();
  });

  it('shows empty message when all test cases removed', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const removeButtons = screen.getAllByTitle('Remove');
    fireEvent.click(removeButtons[0]);
    fireEvent.click(screen.getByTitle('Remove'));

    expect(screen.getByText('No test cases selected')).toBeTruthy();
  });

  it('renders search input', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByPlaceholderText('Search to add test case…')).toBeTruthy();
  });

  it('renders name input with default value from context', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const input = screen.getByPlaceholderText('Test run name') as HTMLInputElement;
    expect(input.value).toBe('Test Run — Authentication release regression');
  });

  it('create button is disabled when name is empty', () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const nameInput = screen.getByPlaceholderText('Test run name');
    fireEvent.change(nameInput, { target: { value: '' } });

    const createBtn = screen.getByText('Create Test Run') as HTMLButtonElement;
    expect(createBtn.disabled).toBe(true);
  });

  it('calls testRunsApi.create on create and shows success', async () => {
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const createBtn = screen.getByText('Create Test Run');
    fireEvent.click(createBtn);

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(1, {
        name: 'Test Run — Authentication release regression',
        testCaseIds: [1, 2],
      });
    });
    expect(screen.getByText('Test run created')).toBeTruthy();
    expect(screen.getByText('Test run created successfully')).toBeTruthy();
    expect(screen.getByText('Open test run →')).toBeTruthy();
  });

  it('shows error message when creation fails', async () => {
    mockCreate.mockRejectedValue(new Error('Network error'));
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    fireEvent.click(screen.getByText('Create Test Run'));

    await waitFor(() => {
      expect(screen.getByText('Network error')).toBeTruthy();
    });
  });

  it('calls onDismiss when dismiss button clicked', () => {
    const onDismiss = vi.fn();
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByText('✕'));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('calls onDismiss from success state dismiss button', async () => {
    const onDismiss = vi.fn();
    render(<TestRunReviewCard payload={createPayload()} projectId={1} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByText('Create Test Run'));

    await waitFor(() => {
      expect(screen.getByText('Dismiss')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Dismiss'));
    expect(onDismiss).toHaveBeenCalled();
  });
});
