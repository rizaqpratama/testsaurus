import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import JiraCommentModal from './JiraCommentModal';

const { mockPostJiraComment } = vi.hoisted(() => ({ mockPostJiraComment: vi.fn() }));
vi.mock('@/lib/api/test-runs', () => ({ testRunsApi: { postJiraComment: mockPostJiraComment } }));

beforeEach(() => {
  vi.clearAllMocks();
  mockPostJiraComment.mockResolvedValue({ data: { id: 9 } });
});

afterEach(cleanup);

const item = {
  id: 9,
  executionStatus: 'passed',
  jiraTicketId: null,
  testCase: { refId: 'TC-1', title: 'Login', content: 'Given user' },
  snapshotTitle: null,
  snapshotSteps: null,
  stepStatuses: null,
  notes: null,
  artifacts: [],
} as any;

describe('JiraCommentModal', () => {
  it('does not render when closed', () => {
    render(<JiraCommentModal item={item} open={false} onClose={vi.fn()} onPosted={vi.fn()} />);
    expect(screen.queryByText('Post to JIRA')).toBeNull();
  });

  it('shows validation when ticket id is empty', async () => {
    render(<JiraCommentModal item={item} open onClose={vi.fn()} onPosted={vi.fn()} />);
    fireEvent.click(screen.getByTestId('jira-modal-submit'));
    expect(await screen.findByText('Please enter a JIRA ticket ID.')).toBeTruthy();
    expect(mockPostJiraComment).not.toHaveBeenCalled();
  });

  it('posts comment and calls onPosted', async () => {
    const onPosted = vi.fn();
    render(<JiraCommentModal item={item} open onClose={vi.fn()} onPosted={onPosted} />);
    fireEvent.change(screen.getByTestId('jira-modal-ticket-id'), { target: { value: 'PROJ-1' } });
    fireEvent.click(screen.getByTestId('jira-modal-submit'));

    await waitFor(() => expect(mockPostJiraComment).toHaveBeenCalledWith(9, expect.objectContaining({ ticketId: 'PROJ-1' })));
    expect(onPosted).toHaveBeenCalledWith({ id: 9 });
  });

  it('maps token error message', async () => {
    mockPostJiraComment.mockRejectedValueOnce(new Error('JIRA token not configured'));
    render(<JiraCommentModal item={item} open onClose={vi.fn()} onPosted={vi.fn()} />);
    fireEvent.change(screen.getByTestId('jira-modal-ticket-id'), { target: { value: 'PROJ-1' } });
    fireEvent.click(screen.getByTestId('jira-modal-submit'));

    expect(await screen.findByText(/JIRA token not configured/)).toBeTruthy();
  });

  it('cancel closes modal', () => {
    const onClose = vi.fn();
    render(<JiraCommentModal item={item} open onClose={onClose} onPosted={vi.fn()} />);
    fireEvent.click(screen.getByTestId('jira-modal-cancel'));
    expect(onClose).toHaveBeenCalled();
  });
});
