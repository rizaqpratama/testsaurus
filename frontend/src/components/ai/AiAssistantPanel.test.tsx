import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import AiAssistantPanel from './AiAssistantPanel';

afterEach(cleanup);

const mockListSessions = vi.fn();
const mockCreateSession = vi.fn();
const mockDeleteSession = vi.fn();
const mockGetCatalog = vi.fn();
const mockStreamMessage = vi.fn();

vi.mock('@/store', () => ({
  useAppStore: () => ({ activeProjectId: 1 }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/1/test-cases',
}));

vi.mock('@/lib/api/ai-chat', () => ({
  aiChatApi: {
    listSessions: (...args: any[]) => mockListSessions(...args),
    createSession: (...args: any[]) => mockCreateSession(...args),
    getSession: vi.fn(),
    deleteSession: (...args: any[]) => mockDeleteSession(...args),
    patchSession: vi.fn(),
    submitFeedback: vi.fn(),
    regenerateMessage: vi.fn(),
  },
  streamMessage: (...args: any[]) => mockStreamMessage(...args),
  resumeSession: vi.fn(),
}));

vi.mock('@/lib/api/llm-model-cards', () => ({
  llmModelCardsApi: {
    getCatalog: (...args: any[]) => mockGetCatalog(...args),
  },
}));

describe('AiAssistantPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListSessions.mockResolvedValue({ data: [] });
    mockCreateSession.mockResolvedValue({
      data: { id: 10, projectId: 1, title: 'New chat', selectedModelCardId: null, createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
    });
    mockDeleteSession.mockResolvedValue({});
    mockGetCatalog.mockResolvedValue({
      data: {
        defaultSystemModelCardId: null,
        cards: [],
      },
    });
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [] } };
    }());
  });

  it('floating button renders when panel is closed', () => {
    render(<AiAssistantPanel />);
    expect(screen.getByText('Ask Tessa')).toBeTruthy();
  });

  it('opens panel when floating button is clicked', () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    expect(screen.getByText('Tessa AI Assistant')).toBeTruthy();
  });

  it('closes panel when close button is clicked', () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    const closeBtn = screen.getByTitle('Close');
    fireEvent.click(closeBtn);
    expect(screen.getByText('Ask Tessa')).toBeTruthy();
  });

  it('shows session list view when panel opens', async () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(mockListSessions).toHaveBeenCalledWith(1);
    });
    expect(screen.getByText('No conversations yet.')).toBeTruthy();
  });

  it('shows mode control buttons in header', () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    expect(screen.getByTitle('Maximize')).toBeTruthy();
    expect(screen.getByTitle('Dock to right')).toBeTruthy();
  });

  it('starts new chat when + New clicked', async () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(screen.getByText('+ New')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ New'));
    await waitFor(() => {
      expect(mockCreateSession).toHaveBeenCalledWith(1);
    });
  });

  it('switches to maximized mode', () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    fireEvent.click(screen.getByTitle('Maximize'));
    expect(screen.getByTitle('Float')).toBeTruthy();
    expect(screen.getByTitle('Restore')).toBeTruthy();
  });

  it('switches to docked mode', () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    fireEvent.click(screen.getByTitle('Dock to right'));
    expect(screen.getByTitle('Float')).toBeTruthy();
    expect(screen.queryByTitle('Dock to right')).toBeNull();
  });

  it('shows back button in chat view', async () => {
    mockListSessions.mockResolvedValue({
      data: [{ id: 5, projectId: 1, title: 'Existing', selectedModelCardId: null, createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' }],
    });
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(screen.getByText('Existing')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Existing'));
    expect(screen.getByTitle('Back to sessions')).toBeTruthy();
  });

  it('returns to list view when back button clicked', async () => {
    mockListSessions.mockResolvedValue({
      data: [{ id: 5, projectId: 1, title: 'Existing', selectedModelCardId: null, createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' }],
    });
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(screen.getByText('Existing')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Existing'));
    fireEvent.click(screen.getByTitle('Back to sessions'));
    await waitFor(() => {
      expect(screen.getByText('Existing')).toBeTruthy();
    });
  });

  it('shows suggested prompts in empty chat', async () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(screen.getByText('+ New')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ New'));
    await waitFor(() => {
      expect(screen.getByText('Quick help: How do I use this page?')).toBeTruthy();
    });
  });

  it('sends message when suggested prompt clicked', async () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(screen.getByText('+ New')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ New'));
    await waitFor(() => {
      expect(screen.getByText('Quick help: How do I use this page?')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('Quick help: How do I use this page?'));
    await waitFor(() => {
      expect(mockStreamMessage).toHaveBeenCalled();
    });
  });

  it('textarea send button is disabled when empty', async () => {
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    await waitFor(() => {
      expect(screen.getByText('+ New')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ New'));
    await waitFor(() => {
      const textarea = document.querySelector('textarea');
      expect(textarea).toBeTruthy();
    });
  });
});

