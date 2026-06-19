import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import MessageBubble from './MessageBubble';
import type { ChatMessage } from '@/lib/api/ai-chat';

vi.mock('next/link', () => ({
  default: ({ children, ...props }: any) => <a {...props}>{children}</a>,
}));

afterEach(cleanup);

function createMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: 1,
    role: 'assistant',
    content: 'Hello world',
    references: null,
    knowledgeReferences: null,
    createdAt: '2024-01-01T00:00:00Z',
    feedback: null,
    ...overrides,
  };
}

describe('MessageBubble', () => {
  it('renders user message without markdown', () => {
    render(
      <MessageBubble
        message={createMessage({ role: 'user', content: 'User query' })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText('User query')).toBeTruthy();
    expect(document.querySelector('.items-end')).toBeTruthy();
  });

  it('renders assistant message with markdown content', () => {
    render(
      <MessageBubble
        message={createMessage({ role: 'assistant', content: '**bold** text' })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText('bold')).toBeTruthy();
    expect(document.querySelector('.items-start')).toBeTruthy();
  });

  it('renders reference chips for assistant', () => {
    render(
      <MessageBubble
        message={createMessage({
          references: [
            { id: 10, refId: 'TC-001', title: 'Login Test' },
            { id: 11, refId: 'TC-002', title: 'Logout Test' },
          ],
        })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText('TC-001')).toBeTruthy();
    expect(screen.getByText('TC-002')).toBeTruthy();
    expect(document.querySelector('a[href="/projects/1/test-cases/10"]')).toBeTruthy();
  });

  it('renders knowledge reference chips for assistant', () => {
    render(
      <MessageBubble
        message={createMessage({
          knowledgeReferences: [
            { id: 5, name: 'API Docs' },
          ],
        })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText('API Docs')).toBeTruthy();
    expect(document.querySelector('a[href="/projects/1/knowledge/5"]')).toBeTruthy();
  });

  it('renders model provider info for assistant', () => {
    render(
      <MessageBubble
        message={createMessage({
          usedLlmProvider: 'open_ai',
          usedLlmModelCardLabel: 'GPT-4',
        })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.getByText('open ai · GPT-4')).toBeTruthy();
  });

  it('does not render model info when absent', () => {
    render(
      <MessageBubble
        message={createMessage({ usedLlmProvider: null, usedLlmModelCardLabel: null })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.queryByText(/open ai/)).toBeNull();
  });

  it('does not render references section when references are null', () => {
    render(
      <MessageBubble
        message={createMessage({ references: null })}
        projectId={1}
        onNavigate={vi.fn()}
      />,
    );

    expect(document.querySelector('a[href*="test-cases"]')).toBeNull();
  });
});
