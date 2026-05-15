import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SessionList from './SessionList';
import type { ChatSession } from '@/lib/api/ai-chat';

afterEach(cleanup);

function createSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    id: 1,
    projectId: 1,
    title: 'Test Session',
    selectedModelCardId: null,
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    ...overrides,
  };
}

describe('SessionList', () => {
  it('shows spinner when loading', () => {
    render(
      <SessionList
        sessions={[]}
        sessionsLoading={true}
        deletingId={null}
        onStartNewChat={vi.fn()}
        onOpenSession={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('shows empty state with new chat button', () => {
    const onStartNewChat = vi.fn();
    render(
      <SessionList
        sessions={[]}
        sessionsLoading={false}
        deletingId={null}
        onStartNewChat={onStartNewChat}
        onOpenSession={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText('No conversations yet.')).toBeTruthy();
    const btn = screen.getByText('Start a new chat');
    expect(btn).toBeTruthy();

    fireEvent.click(btn);
    expect(onStartNewChat).toHaveBeenCalled();
  });

  it('shows new chat pending text when disabled', () => {
    render(
      <SessionList
        sessions={[]}
        sessionsLoading={false}
        deletingId={null}
        newChatPending={true}
        onStartNewChat={vi.fn()}
        onOpenSession={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText('Starting…')).toBeTruthy();
    const btn = screen.getByText('Starting…') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('renders session list with titles and timestamps', () => {
    const sessions = [
      createSession({ id: 1, title: 'Alpha' }),
      createSession({ id: 2, title: null }),
    ];

    render(
      <SessionList
        sessions={sessions}
        sessionsLoading={false}
        deletingId={null}
        onStartNewChat={vi.fn()}
        onOpenSession={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('New chat')).toBeTruthy();
    expect(screen.getAllByText('10m ago').length).toBe(2);
  });

  it('calls onOpenSession when a session row is clicked', () => {
    const sessions = [createSession({ id: 1, title: 'Alpha' })];
    const onOpenSession = vi.fn();

    render(
      <SessionList
        sessions={sessions}
        sessionsLoading={false}
        deletingId={null}
        onStartNewChat={vi.fn()}
        onOpenSession={onOpenSession}
        onDelete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Alpha'));
    expect(onOpenSession).toHaveBeenCalledWith(sessions[0]);
  });

  it('calls onDelete when delete button is clicked', () => {
    const sessions = [createSession({ id: 1, title: 'Alpha' })];
    const onDelete = vi.fn();
    const onOpenSession = vi.fn();

    render(
      <SessionList
        sessions={sessions}
        sessionsLoading={false}
        deletingId={null}
        onStartNewChat={vi.fn()}
        onOpenSession={onOpenSession}
        onDelete={onDelete}
      />,
    );

    const deleteBtn = screen.getByTitle('Delete');
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledWith(1, expect.anything());
  });

  it('disables delete button when deletingId matches', () => {
    const sessions = [createSession({ id: 1, title: 'Alpha' })];

    render(
      <SessionList
        sessions={sessions}
        sessionsLoading={false}
        deletingId={1}
        onStartNewChat={vi.fn()}
        onOpenSession={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const deleteBtn = screen.getByTitle('Delete') as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);
  });
});
