import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import MessageActions from './MessageActions';
import type { ChatMessage } from '@/lib/api/ai-chat';

afterEach(cleanup);

function createMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 1,
    role: 'assistant',
    content: 'Hello',
    references: null,
    knowledgeReferences: null,
    createdAt: '2024-01-01T00:00:00Z',
    feedback: null,
    ...overrides,
  };
}

describe('MessageActions', () => {
  it('renders thumbs up and thumbs down buttons', () => {
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={false}
        onFeedback={vi.fn()}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    expect(screen.getByTitle('Helpful')).toBeTruthy();
    expect(screen.getByTitle('Not helpful')).toBeTruthy();
  });

  it('calls onFeedback with thumbs_up', () => {
    const onFeedback = vi.fn();
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={false}
        onFeedback={onFeedback}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    fireEvent.click(screen.getByTitle('Helpful'));
    expect(onFeedback).toHaveBeenCalledWith(1, 'thumbs_up');
  });

  it('calls onFeedback with thumbs_down', () => {
    const onFeedback = vi.fn();
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={false}
        onFeedback={onFeedback}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    fireEvent.click(screen.getByTitle('Not helpful'));
    expect(onFeedback).toHaveBeenCalledWith(1, 'thumbs_down');
  });

  it('does not show regenerate button when not last assistant', () => {
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={false}
        onFeedback={vi.fn()}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    expect(screen.queryByTitle('Regenerate response')).toBeNull();
  });

  it('shows regenerate button when last assistant', () => {
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={true}
        onFeedback={vi.fn()}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    expect(screen.getByTitle('Regenerate response')).toBeTruthy();
  });

  it('calls onRegenerate when regenerate clicked', () => {
    const onRegenerate = vi.fn();
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={true}
        onFeedback={vi.fn()}
        onRegenerate={onRegenerate}
        regenerating={false}
      />,
    );

    fireEvent.click(screen.getByTitle('Regenerate response'));
    expect(onRegenerate).toHaveBeenCalledWith(1);
  });

  it('shows spinner and disables button when regenerating', () => {
    render(
      <MessageActions
        message={createMessage()}
        isLastAssistant={true}
        onFeedback={vi.fn()}
        onRegenerate={vi.fn()}
        regenerating={true}
      />,
    );

    const btn = screen.getByTitle('Regenerate response') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(document.querySelector('svg')).toBeTruthy();
  });

  it('highlights thumbs_up when feedback is thumbs_up', () => {
    render(
      <MessageActions
        message={createMessage({ feedback: 'thumbs_up' })}
        isLastAssistant={false}
        onFeedback={vi.fn()}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    const btn = screen.getByTitle('Helpful');
    expect(btn.className).toContain('text-[var(--accent)]');
  });

  it('highlights thumbs_down when feedback is thumbs_down', () => {
    render(
      <MessageActions
        message={createMessage({ feedback: 'thumbs_down' })}
        isLastAssistant={false}
        onFeedback={vi.fn()}
        onRegenerate={vi.fn()}
        regenerating={false}
      />,
    );

    const btn = screen.getByTitle('Not helpful');
    expect(btn.className).toContain('text-[var(--destructive)]');
  });
});
