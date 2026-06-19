import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import AiAssistantPanel from './AiAssistantPanel';

const mockGetSession = vi.fn();
const mockCreateSession = vi.fn();

const mockLayout = {
  open: true,
  mode: 'maximized' as 'float' | 'docked' | 'maximized',
  view: 'chat' as 'list' | 'chat',
  setView: vi.fn(),
  setMode: vi.fn(),
  openPanel: vi.fn(),
  closePanel: vi.fn(),
};

const mockSessions = {
  sessions: [],
  sessionsLoading: false,
  deletingId: null as number | null,
  newChatSessionPending: false,
  activeSession: { id: 10, projectId: 1, title: 'Session A', selectedModelCardId: null, createdAt: '', updatedAt: '' },
  setActiveSession: vi.fn(),
  setSessions: vi.fn(),
  setNewChatSessionPending: vi.fn(),
  loadSessions: vi.fn(),
  handleDelete: vi.fn(),
};

const folderOptionsMap = new Map<number, any[]>([[1, [{ id: 33, name: 'Root Folder' }]]]);
const pendingProposalsMap = new Map<number, any>([[1, { proposals: [{ type: 'create' }], folderName: 'Root' }]]);
const pendingTestRunMap = new Map<number, any>([[1, { testCases: [] }]]);
const pendingTestCaseUpdateMap = new Map<number, any>([[1, { update: {} }]]);
const pendingJiraQualityMap = new Map<number, any>();
const thinkingMap = new Map<number, any>();

const mockChat: any = {
  messages: [
    { id: 1, role: 'assistant', content: 'Assistant message', references: null, knowledgeReferences: null, createdAt: '', feedback: null },
  ],
  input: 'hello',
  loading: true,
  streamingContent: '',
  streamingThinking: '',
  streamingThinkingSeconds: 0,
  streamingStatus: 'Thinking...',
  regeneratingMessageId: 1,
  interruptedSession: { sessionId: 10, payload: { proposals: [], folderName: 'Root' }, messageId: 1 },
  pendingFolderOptionsMap: folderOptionsMap,
  pendingProposalsMap,
  pendingTestRunMap,
  pendingTestCaseUpdateMap,
  pendingJiraQualityMap,
  thinkingMap,
  resetChatState: vi.fn(),
  setMessages: vi.fn(),
  setInput: vi.fn(),
  setPendingFolderOptionsMap: vi.fn(),
  setPendingProposalsMap: vi.fn(),
  setPendingTestRunMap: vi.fn(),
  setPendingTestCaseUpdateMap: vi.fn(),
  setPendingJiraQualityMap: vi.fn(),
  setThinkingMap: vi.fn(),
  sendMessage: vi.fn(),
  handleKeyDown: vi.fn(),
  handleFeedback: vi.fn(),
  handleRegenerate: vi.fn(),
  handleProposalDecision: vi.fn(),
  stopStreaming: vi.fn(),
};

const mockModels = {
  modelCatalog: {
    defaultSystemModelCardId: null,
    cards: [
      { id: 101, displayName: 'Model A', provider: 'openai', model: 'gpt-test', isDefault: true, kind: 'system', supportsChatTools: true },
      { id: 102, displayName: 'Model B', provider: 'gemini', model: null, isDefault: false, kind: 'personal', supportsChatTools: false },
    ],
  },
  modelSelectBusy: false,
  handleSessionModelChange: vi.fn(),
};

vi.mock('@/store', () => ({
  useAppStore: () => ({ activeProjectId: 1 }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/1/test-cases/55',
}));

vi.mock('@/lib/api/ai-chat', () => ({
  aiChatApi: {
    getSession: (...args: any[]) => mockGetSession(...args),
    createSession: (...args: any[]) => mockCreateSession(...args),
  },
}));

vi.mock('./hooks/usePanelLayout', () => ({
  usePanelLayout: () => mockLayout,
}));

vi.mock('./hooks/useSessionManagement', () => ({
  useSessionManagement: () => mockSessions,
}));

vi.mock('./hooks/useChatMessages', () => ({
  useChatMessages: () => mockChat,
}));

vi.mock('./hooks/useModelCatalog', () => ({
  useModelCatalog: () => mockModels,
}));

vi.mock('./MessageBubble', () => ({
  default: ({ message }: any) => <div data-testid={`message-${message.id}`}>{message.content}</div>,
}));

vi.mock('./MessageActions', () => ({
  default: ({ onFeedback, onRegenerate, message }: any) => (
    <div>
      <button onClick={() => onFeedback(message.id, 'thumbs_up')}>feedback</button>
      <button onClick={() => onRegenerate(message.id)}>regenerate</button>
    </div>
  ),
}));

vi.mock('./FolderPickerCard', () => ({
  default: ({ options, onSelect }: any) => (
    <button onClick={() => onSelect(options[0])}>folder-pick</button>
  ),
}));

vi.mock('./ProposalReviewCard', () => ({
  default: ({ onSuccess, onDismiss }: any) => (
    <div>
      <button onClick={() => onSuccess?.()}>proposal-success</button>
      <button onClick={onDismiss}>proposal-dismiss</button>
    </div>
  ),
}));

vi.mock('./TestRunReviewCard', () => ({
  default: ({ onDismiss }: any) => <button onClick={onDismiss}>test-run-dismiss</button>,
}));

vi.mock('./TestCaseUpdateReviewCard', () => ({
  default: ({ onDismiss }: any) => <button onClick={onDismiss}>test-case-update-dismiss</button>,
}));

vi.mock('./SessionList', () => ({
  default: () => <div>session-list</div>,
}));

vi.mock('@/components/ui/Select', () => ({
  Select: ({ children, disabled, value, onValueChange }: any) => (
    <div data-testid="select-root" data-disabled={disabled} data-value={value} onClick={() => onValueChange?.('101')}>
      {children}
    </div>
  ),
  SelectTrigger: ({ children, className, title }: any) => (
    <button data-testid="select-trigger" className={className} title={title}>
      {children}
    </button>
  ),
  SelectValue: ({ placeholder }: any) => <span data-testid="select-value">{placeholder}</span>,
  SelectContent: ({ children }: any) => <div data-testid="select-content">{children}</div>,
  SelectItem: ({ children, value }: any) => (
    <div data-testid="select-item" data-value={value}>{children}</div>
  ),
}));

describe('AiAssistantPanel coverage branches', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockLayout.open = true;
    mockLayout.mode = 'maximized';
    mockLayout.view = 'chat';
    mockChat.loading = true;
    mockChat.streamingContent = '';
    mockChat.streamingStatus = 'Thinking...';
    mockChat.interruptedSession = { sessionId: 10, payload: { proposals: [], folderName: 'Root' }, messageId: 1 };
    mockChat.input = 'hello';
    mockChat.setPendingTestCaseUpdateMap = vi.fn((updater: any) => updater(new Map([[1, { update: {} }]])));
    mockSessions.newChatSessionPending = false;
  });

  it('handles maximized overlay click', () => {
    const { container } = render(<AiAssistantPanel />);
    const overlay = container.querySelector('.fixed.inset-0.z-40');
    expect(overlay).toBeTruthy();
    fireEvent.click(overlay!);
    expect(mockLayout.closePanel).toHaveBeenCalled();
  });

  it('renders pending cards, model selector, and chat controls', () => {
    render(<AiAssistantPanel />);

    expect(screen.getAllByText('Session A').length).toBeGreaterThan(0);
    expect(screen.getByText('folder-pick')).toBeTruthy();
    expect(screen.getByText('proposal-success')).toBeTruthy();
    expect(screen.getByText('test-run-dismiss')).toBeTruthy();
    expect(screen.getByText('test-case-update-dismiss')).toBeTruthy();
    expect(screen.getByTestId('select-root')).toBeTruthy();
    expect(screen.getByText('Thinking...')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Stop'));
    expect(mockChat.stopStreaming).toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'next message' } });
    expect(mockChat.setInput).toHaveBeenCalledWith('next message');

    fireEvent.click(screen.getByText('feedback'));
    expect(mockChat.handleFeedback).toHaveBeenCalledWith(1, 'thumbs_up');

    fireEvent.click(screen.getByText('regenerate'));
    expect(mockChat.handleRegenerate).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByText('folder-pick'));
    expect(mockChat.setPendingFolderOptionsMap).toHaveBeenCalled();
    expect(mockChat.sendMessage).toHaveBeenCalledWith('Use folder: Root Folder (ID: 33)');

    fireEvent.click(screen.getByText('proposal-success'));
    expect(mockChat.handleProposalDecision).toHaveBeenCalledWith('approved');

    fireEvent.click(screen.getByText('proposal-dismiss'));
    expect(mockChat.setPendingProposalsMap).toHaveBeenCalled();
    expect(mockChat.handleProposalDecision).toHaveBeenCalledWith('rejected');

    fireEvent.click(screen.getByText('test-run-dismiss'));
    expect(mockChat.setPendingTestRunMap).toHaveBeenCalled();

    fireEvent.click(screen.getByText('test-case-update-dismiss'));
    expect(mockChat.setPendingTestCaseUpdateMap).toHaveBeenCalled();

    const selectRoot = screen.getByTestId('select-root');
    fireEvent.click(selectRoot);
    expect(mockModels.handleSessionModelChange).toHaveBeenCalledWith('101');
  });

  it('renders streaming bubble branch when content exists', () => {
    mockChat.streamingContent = 'partial answer';
    mockChat.streamingStatus = null;
    render(<AiAssistantPanel />);
    expect(screen.getByTestId('message--1')).toBeTruthy();
    expect(screen.getByText('partial answer')).toBeTruthy();
  });

  it('uses floating button to close when already open in float mode', () => {
    mockLayout.mode = 'float';
    mockLayout.open = true;
    render(<AiAssistantPanel />);
    fireEvent.click(screen.getByText('Ask Tessa'));
    expect(mockLayout.closePanel).toHaveBeenCalled();
  });

  it('shows preparing chat hint and disables model select during new chat', () => {
    mockSessions.newChatSessionPending = true;
    render(<AiAssistantPanel />);
    expect(screen.getByText('Preparing chat…')).toBeTruthy();
    expect(screen.getByTestId('select-root').getAttribute('data-disabled')).toBe('true');
  });

  it('covers textarea onInput resize and send button click', () => {
    mockChat.loading = false;
    mockChat.streamingStatus = null;
    mockChat.interruptedSession = null;
    mockChat.input = 'send this';

    render(<AiAssistantPanel />);

    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    Object.defineProperty(textarea, 'scrollHeight', { value: 120, configurable: true });
    fireEvent.input(textarea);
    expect(textarea.style.height).toBe('96px');

    const sendButtons = screen.getAllByRole('button').filter((b) =>
      b.getAttribute('title') === 'Send'
    );
    fireEvent.click(sendButtons[0]);
    expect(mockChat.sendMessage).toHaveBeenCalledWith('send this');
  });
});

