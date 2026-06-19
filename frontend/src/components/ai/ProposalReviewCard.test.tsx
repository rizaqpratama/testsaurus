import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ProposalReviewCard from './ProposalReviewCard';
import type { PendingProposalsPayload } from '@/lib/api/ai-chat';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const mockCreate = vi.fn();
const mockFolderUpdate = vi.fn();

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { create: (...args: any[]) => mockCreate(...args) },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { update: (...args: any[]) => mockFolderUpdate(...args) },
}));

vi.mock('next/link', () => ({
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

function createPayload(overrides: Partial<PendingProposalsPayload> = {}): PendingProposalsPayload {
  return {
    proposals: [
      {
        title: 'Login Test',
        content: 'Given user is on login page\nWhen user enters credentials\nThen user is logged in',
        priority: 'high',
        similarExisting: [],
      },
      {
        title: 'Logout Test',
        content: 'Given user is logged in\nWhen user clicks logout\nThen user is logged out',
        priority: 'medium',
        similarExisting: [],
      },
    ],
    folderId: 10,
    folderName: 'Authentication',
    ...overrides,
  };
}

describe('ProposalReviewCard', () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    mockCreate.mockResolvedValue({ data: { id: 101, projectId: 1, title: 'Created TC' } });
    mockFolderUpdate.mockResolvedValue({});
  });

  it('renders header with proposal count and folder name', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByText('2 proposals · Authentication')).toBeTruthy();
  });

  it('renders ticket ref when present', () => {
    render(<ProposalReviewCard payload={createPayload({ ticketRef: 'PROJ-123' })} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByText('· PROJ-123')).toBeTruthy();
  });

  it('renders each proposal with checkbox, title input and priority buttons', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(2);
    expect(screen.getByDisplayValue('Login Test')).toBeTruthy();
    expect(screen.getByDisplayValue('Logout Test')).toBeTruthy();
    expect(screen.getAllByText('low')).toHaveLength(2);
    expect(screen.getAllByText('medium')).toHaveLength(2);
    expect(screen.getAllByText('high')).toHaveLength(2);
    expect(screen.getAllByText('critical')).toHaveLength(2);
  });

  it('toggles proposal selection via checkbox', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const checkboxes = screen.getAllByRole('checkbox');
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);

    fireEvent.click(checkboxes[0]);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(false);
  });

  it('changes priority when priority button is clicked', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const lowButtons = screen.getAllByText('low');
    fireEvent.click(lowButtons[0]);
    // The button for 'low' on first proposal should now have active styling
    expect(lowButtons[0].className).toContain('bg-');
  });

  it('toggles steps expand via Steps button', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const stepsButtons = screen.getAllByText('Steps ▼');
    expect(stepsButtons).toHaveLength(2);

    fireEvent.click(stepsButtons[0]);
    expect(screen.getByText('Hide ▲')).toBeTruthy();
    expect(screen.getAllByRole('textbox')).toHaveLength(3); // 2 titles + 1 content textarea
  });

  it('shows similar existing warning when similarity > 0.85', () => {
    const payload = createPayload({
      proposals: [
        {
          title: 'Similar Test',
          content: 'content',
          priority: 'low',
          similarExisting: [{ id: 5, refId: 'TC-001', title: 'Existing', similarity: 0.92 }],
        },
      ],
    });
    render(<ProposalReviewCard payload={payload} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByText(/Similar to TC-001/)).toBeTruthy();
    expect(screen.getByText(/92% match/)).toBeTruthy();
  });

  it('does not show similar warning when similarity <= 0.85', () => {
    const payload = createPayload({
      proposals: [
        {
          title: 'Not Similar',
          content: 'content',
          priority: 'low',
          similarExisting: [{ id: 5, refId: 'TC-001', title: 'Existing', similarity: 0.80 }],
        },
      ],
    });
    render(<ProposalReviewCard payload={payload} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.queryByText(/Similar to/)).toBeNull();
  });

  it('select all / deselect all toggles all checkboxes', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const toggleBtn = screen.getByText('Deselect all');
    fireEvent.click(toggleBtn);

    const checkboxes = screen.getAllByRole('checkbox');
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(false);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);

    fireEvent.click(screen.getByText('Select all'));
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(true);
  });

  it('create button is disabled when no proposals selected', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const toggleBtn = screen.getByText('Deselect all');
    fireEvent.click(toggleBtn);

    const createBtn = screen.getByText('Create 0 test cases') as HTMLButtonElement;
    expect(createBtn.disabled).toBe(true);
  });

  it('create button shows correct count label', () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    expect(screen.getByText('Create 2 test cases')).toBeTruthy();
  });

  it('calls testCasesApi.create and foldersApi.update on create', async () => {
    const onSuccess = vi.fn();
    render(<ProposalReviewCard payload={createPayload({ suggestedBackground: 'Some background' })} projectId={1} onDismiss={vi.fn()} onSuccess={onSuccess} />);

    const createBtn = screen.getByText('Create 2 test cases');
    fireEvent.click(createBtn);

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
    expect(mockFolderUpdate).toHaveBeenCalledWith(1, 10, { background: 'Some background' });
    expect(onSuccess).toHaveBeenCalled();
  });

  it('shows success state after creation', async () => {
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    const createBtn = screen.getByText('Create 2 test cases');
    fireEvent.click(createBtn);

    await waitFor(() => {
      expect(screen.getByText('Created 2 test cases')).toBeTruthy();
    });
    expect(screen.getByText('Test cases created successfully')).toBeTruthy();
  });

  it('calls onDismiss when dismiss button clicked', () => {
    const onDismiss = vi.fn();
    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={onDismiss} />);
    const dismissBtn = screen.getAllByText('Dismiss')[0];
    fireEvent.click(dismissBtn);
    expect(onDismiss).toHaveBeenCalled();
  });

  it('skips failed individual creates silently', async () => {
    mockCreate.mockRejectedValueOnce(new Error('fail'));
    mockCreate.mockResolvedValueOnce({ data: { id: 102, projectId: 1, title: 'OK' } });

    render(<ProposalReviewCard payload={createPayload()} projectId={1} onDismiss={vi.fn()} />);
    fireEvent.click(screen.getByText('Create 2 test cases'));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
    // Should still show success for the one that worked
    await waitFor(() => {
      expect(screen.getByText('Created 1 test case')).toBeTruthy();
    });
  });
});
