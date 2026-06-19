import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import TestCaseUpdateReviewCard from './TestCaseUpdateReviewCard';
import type { PendingTestCaseUpdatePayload } from '@/lib/api/ai-chat';

afterEach(cleanup);

const mockUpdate = vi.fn();

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { update: (...args: any[]) => mockUpdate(...args) },
}));

vi.mock('next/link', () => ({
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

function createPayload(overrides: Partial<PendingTestCaseUpdatePayload> = {}): PendingTestCaseUpdatePayload {
  return {
    testCase: { id: 42, projectId: 1, refId: 'TC-042', title: 'Old Title' },
    current: {
      title: 'Old Title',
      content: 'Old content',
      status: 'draft',
      priority: 'medium',
      isEmbedded: false,
    },
    proposed: {
      title: 'New Title',
      content: 'New content',
      status: 'active',
      priority: 'high',
      isEmbedded: true,
    },
    changedFields: ['title', 'content', 'status', 'priority', 'isEmbedded'],
    reason: 'Updated based on review feedback',
    ...overrides,
  };
}

describe('TestCaseUpdateReviewCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdate.mockResolvedValue({});
  });

  it('renders header with test case refId and title', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    expect(screen.getByText('Proposed update for TC-042')).toBeTruthy();
    expect(screen.getByText('Old Title')).toBeTruthy();
  });

  it('renders reason when present', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    expect(screen.getByText('Updated based on review feedback')).toBeTruthy();
  });

  it('renders changed fields as badges', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    expect(screen.getByText('title')).toBeTruthy();
    expect(screen.getByText('content')).toBeTruthy();
    expect(screen.getByText('status')).toBeTruthy();
    expect(screen.getByText('priority')).toBeTruthy();
    expect(screen.getByText('isEmbedded')).toBeTruthy();
  });

  it('renders No changes pending when current equals proposed', () => {
    render(
      <TestCaseUpdateReviewCard
        payload={createPayload({
          current: { title: 'Same', content: 'Same', status: 'draft', priority: 'medium', isEmbedded: false },
          proposed: { title: 'Same', content: 'Same', status: 'draft', priority: 'medium', isEmbedded: false },
          changedFields: [],
        })}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByText('No changes pending')).toBeTruthy();
  });

  it('renders form fields with proposed values', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    const titleInput = screen.getByDisplayValue('New Title') as HTMLInputElement;
    expect(titleInput).toBeTruthy();

    const statusSelect = screen.getByDisplayValue('active') as HTMLSelectElement;
    expect(statusSelect).toBeTruthy();

    const prioritySelect = screen.getByDisplayValue('high') as HTMLSelectElement;
    expect(prioritySelect).toBeTruthy();

    const contentTextarea = screen.getByDisplayValue('New content') as HTMLTextAreaElement;
    expect(contentTextarea).toBeTruthy();
  });

  it('renders reusable scenario checkbox checked when isEmbedded is true', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });

  it('update button is disabled when no changes', () => {
    render(
      <TestCaseUpdateReviewCard
        payload={createPayload({
          current: { title: 'Same', content: 'Same', status: 'draft', priority: 'medium', isEmbedded: false },
          proposed: { title: 'Same', content: 'Same', status: 'draft', priority: 'medium', isEmbedded: false },
          changedFields: [],
        })}
        onDismiss={vi.fn()}
      />,
    );
    const updateBtn = screen.getByText('Update test case') as HTMLButtonElement;
    expect(updateBtn.disabled).toBe(true);
  });

  it('update button is enabled when there are changes', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    const updateBtn = screen.getByText('Update test case') as HTMLButtonElement;
    expect(updateBtn.disabled).toBe(false);
  });

  it('calls testCasesApi.update on update and shows success', async () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    fireEvent.click(screen.getByText('Update test case'));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(42, {
        title: 'New Title',
        content: 'New content',
        status: 'active',
        priority: 'high',
        isEmbedded: true,
      });
    });
    expect(screen.getByText('Test case updated successfully')).toBeTruthy();
  });

  it('shows error message when update fails', async () => {
    mockUpdate.mockRejectedValue(new Error('Server error'));
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    fireEvent.click(screen.getByText('Update test case'));

    await waitFor(() => {
      expect(screen.getByText('Server error')).toBeTruthy();
    });
  });

  it('calls onDismiss when cancel button clicked', () => {
    const onDismiss = vi.fn();
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('calls onDismiss from success state dismiss button', async () => {
    const onDismiss = vi.fn();
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={onDismiss} />);
    fireEvent.click(screen.getByText('Update test case'));

    await waitFor(() => {
      expect(screen.getByText('Dismiss')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Dismiss'));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('updates changedFields when user edits form', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    const titleInput = screen.getByDisplayValue('New Title');
    fireEvent.change(titleInput, { target: { value: 'New Title' } });
    // Since value is same as proposed, changedFields should still show title because current is different
    expect(screen.getByText('title')).toBeTruthy();
  });

  it('updates priority via select', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    const prioritySelect = screen.getByDisplayValue('high') as HTMLSelectElement;
    fireEvent.change(prioritySelect, { target: { value: 'critical' } });
    expect(prioritySelect.value).toBe('critical');
  });

  it('updates status via select', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload()} onDismiss={vi.fn()} />);
    const statusSelect = screen.getByDisplayValue('active') as HTMLSelectElement;
    fireEvent.change(statusSelect, { target: { value: 'deprecated' } });
    expect(statusSelect.value).toBe('deprecated');
  });

  it('falls back to #id when refId is absent', () => {
    render(<TestCaseUpdateReviewCard payload={createPayload({ testCase: { id: 99, projectId: 1, title: 'No Ref' } })} onDismiss={vi.fn()} />);
    expect(screen.getByText('Proposed update for #99')).toBeTruthy();
  });
});
