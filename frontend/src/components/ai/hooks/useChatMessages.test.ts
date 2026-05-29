import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useChatMessages } from './useChatMessages';

const mockStreamMessage = vi.fn();
const mockSubmitFeedback = vi.fn();
const mockRegenerateMessage = vi.fn();
const mockResumeSession = vi.fn();
const mockCreateSession = vi.fn();

vi.mock('@/lib/api/ai-chat', () => ({
  aiChatApi: {
    createSession: (...args: any[]) => mockCreateSession(...args),
    submitFeedback: (...args: any[]) => mockSubmitFeedback(...args),
    regenerateMessage: (...args: any[]) => mockRegenerateMessage(...args),
  },
  streamMessage: (...args: any[]) => mockStreamMessage(...args),
  resumeSession: (...args: any[]) => mockResumeSession(...args),
}));

describe('useChatMessages', () => {
  let setActiveSession: any;
  let setSessions: any;

  beforeEach(() => {
    vi.clearAllMocks();
    setActiveSession = vi.fn();
    setSessions = vi.fn();
    mockCreateSession.mockResolvedValue({
      data: { id: 10, projectId: 1, title: 'New chat', selectedModelCardId: null, createdAt: '', updatedAt: '' },
    });
    mockSubmitFeedback.mockResolvedValue({});
    mockRegenerateMessage.mockResolvedValue({
      data: {
        reply: ' regenerated',
        references: [],
        knowledgeReferences: [],
        messageId: 2,
        pendingProposals: null,
        pendingFolderOptions: null,
        pendingTestRun: null,
        pendingTestCaseUpdate: null,
      },
    });
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [] } };
    }());
  });

  const setup = (overrides = {}) => renderHook(() => useChatMessages({
    projectId: 1,
    activeSession: null,
    setActiveSession,
    setSessions,
    pathname: '/projects/1/test-cases',
    testCaseId: null,
    newChatSessionPending: false,
    ...overrides,
  }));

  it('initializes with empty state', () => {
    const { result } = setup();
    expect(result.current.messages).toEqual([]);
    expect(result.current.input).toBe('');
    expect(result.current.loading).toBe(false);
    expect(result.current.streamingContent).toBe('');
    expect(result.current.streamingStatus).toBeNull();
    expect(result.current.interruptedSession).toBeNull();
    expect(result.current.pendingProposalsMap.size).toBe(0);
    expect(result.current.pendingFolderOptionsMap.size).toBe(0);
    expect(result.current.pendingTestRunMap.size).toBe(0);
    expect(result.current.pendingTestCaseUpdateMap.size).toBe(0);
  });

  it('resets chat state', () => {
    const { result } = setup();
    act(() => {
      result.current.setInput('hello');
      result.current.setMessages([{ id: 1, role: 'user', content: 'hi', references: null, knowledgeReferences: null, createdAt: '', feedback: null }]);
      result.current.setPendingProposalsMap(new Map([[1, { proposals: [], folderName: 'F' } as any]]));
      result.current.setInterruptedSession({ sessionId: 1, payload: { proposals: [], folderName: 'F' } as any, messageId: 1 });
    });
    act(() => result.current.resetChatState());
    expect(result.current.messages).toEqual([]);
    expect(result.current.input).toBe('');
    expect(result.current.pendingProposalsMap.size).toBe(0);
    expect(result.current.interruptedSession).toBeNull();
  });

  it('does not send message when text is empty', async () => {
    const { result } = setup();
    await act(async () => result.current.sendMessage('   '));
    expect(mockStreamMessage).not.toHaveBeenCalled();
  });

  it('does not send message when projectId is null', async () => {
    const { result } = setup({ projectId: null });
    await act(async () => result.current.sendMessage('hello'));
    expect(mockStreamMessage).not.toHaveBeenCalled();
  });

  it('does not send message when loading', async () => {
    const { result } = setup();
    act(() => result.current.setLoading(true));
    await act(async () => result.current.sendMessage('hello'));
    expect(mockStreamMessage).not.toHaveBeenCalled();
  });

  it('does not send message when newChatSessionPending', async () => {
    const { result } = setup({ newChatSessionPending: true });
    await act(async () => result.current.sendMessage('hello'));
    expect(mockStreamMessage).not.toHaveBeenCalled();
  });

  it('sends message and creates session when none exists', async () => {
    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));

    expect(mockCreateSession).toHaveBeenCalledWith(1);
    expect(setActiveSession).toHaveBeenCalled();
    expect(setSessions).toHaveBeenCalled();
    expect(mockStreamMessage).toHaveBeenCalled();
    expect(result.current.loading).toBe(false);
  });

  it('uses existing session when activeSession is present', async () => {
    const { result } = setup({
      activeSession: { id: 5, projectId: 1, title: 'Existing', selectedModelCardId: null, createdAt: '', updatedAt: '' },
    });
    await act(async () => result.current.sendMessage('hello'));

    expect(mockCreateSession).not.toHaveBeenCalled();
    expect(mockStreamMessage).toHaveBeenCalledWith(5, 'hello', expect.any(Object), expect.any(AbortSignal));
  });

  it('streams tokens', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'token', data: { text: 'Hi' } };
      yield { type: 'token', data: { text: ' there' } };
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [] } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1].content).toBe('Hi there');
  });

  it('handles streaming status events', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'status', data: { text: 'Thinking...' } };
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [] } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));
    expect(result.current.streamingStatus).toBeNull();
    expect(result.current.messages[1].content).toBe('');
  });

  it('handles clear_tokens event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'token', data: { text: 'foo' } };
      yield { type: 'clear_tokens' };
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [] } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));
    expect(result.current.messages[1].content).toBe('');
  });

  it('handles interrupt event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'interrupt', data: { payload: { proposals: [{ name: 'P1' }], folderName: 'Root' } } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));

    expect(result.current.interruptedSession).toBeTruthy();
    expect(result.current.interruptedSession?.payload.folderName).toBe('Root');
    expect(result.current.pendingProposalsMap.size).toBe(1);
  });

  it('handles jira quality interrupt payload without proposal state', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield {
        type: 'interrupt',
        data: {
          payload: {
            readiness: 'PARTIAL_GENERATION_ONLY',
            generationMode: 'HAPPY_PATH_ONLY',
            score: { total: 10, max: 31, breakdown: {} },
            summary: 'Need clarification',
            canGenerate: {
              happyPath: true,
              negativeCases: false,
              permissionCases: false,
              edgeCases: false,
              apiCases: false,
              uiCases: false,
              integrationCases: false,
              regressionCases: false,
            },
            missingInformation: [],
            ambiguousStatements: [],
            riskFlags: [],
            recommendedClarifyingQuestions: ['What role can perform this action?'],
            suggestedImprovedAcceptanceCriteria: [],
            testGenerationGuidance: { recommendedMode: 'HAPPY_PATH_ONLY', instruction: 'Proceed partially' },
            ticketId: 'PROJ-1',
            ticketUrl: 'https://example.atlassian.net/browse/PROJ-1',
          },
        },
      };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));

    expect(result.current.interruptedSession).toBeNull();
    expect(result.current.pendingProposalsMap.size).toBe(0);
    expect(result.current.showQualityPanel).toBe(true);
    expect(result.current.jiraQualityResult?.ticketId).toBe('PROJ-1');
  });

  it('handles error event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'error', data: { message: 'Oops' } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1].content).toBe('Oops');
  });

  it('handles thrown error in stream', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      throw new Error('Stream broken');
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1].content).toBe('Stream broken');
  });

  it('handles feedback', async () => {
    const { result } = setup();
    act(() => result.current.setMessages([
      { id: 1, role: 'assistant', content: 'hi', references: null, knowledgeReferences: null, createdAt: '', feedback: null },
    ]));

    await act(async () => result.current.handleFeedback(1, 'thumbs_up'));
    expect(mockSubmitFeedback).toHaveBeenCalledWith(1, 'thumbs_up');
    expect(result.current.messages[0].feedback).toBe('thumbs_up');
  });

  it('reverts feedback on API error', async () => {
    mockSubmitFeedback.mockRejectedValue(new Error('fail'));
    const { result } = setup();
    act(() => result.current.setMessages([
      { id: 1, role: 'assistant', content: 'hi', references: null, knowledgeReferences: null, createdAt: '', feedback: null },
    ]));

    await act(async () => result.current.handleFeedback(1, 'thumbs_up'));
    expect(result.current.messages[0].feedback).toBeNull();
  });

  it('handles regenerate', async () => {
    const { result } = setup();
    act(() => result.current.setMessages([
      { id: 1, role: 'assistant', content: 'old', references: null, knowledgeReferences: null, createdAt: '', feedback: null },
    ]));

    await act(async () => result.current.handleRegenerate(1));
    expect(mockRegenerateMessage).toHaveBeenCalledWith(1);
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].content).toBe(' regenerated');
  });

  it('handles proposal decision approved', async () => {
    mockResumeSession.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 2, references: [], knowledgeReferences: [] } };
    }());

    const { result } = setup();
    act(() => result.current.setInterruptedSession({ sessionId: 5, payload: { proposals: [], folderName: 'F' } as any, messageId: 99 }));

    await act(async () => result.current.handleProposalDecision('approved'));
    expect(mockResumeSession).toHaveBeenCalledWith(5, 'approved', expect.any(AbortSignal));
    expect(result.current.interruptedSession).toBeNull();
    expect(result.current.messages).toHaveLength(1);
  });

  it('handles proposal decision rejected', async () => {
    mockResumeSession.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 2, references: [], knowledgeReferences: [] } };
    }());

    const { result } = setup();
    act(() => result.current.setInterruptedSession({ sessionId: 5, payload: { proposals: [], folderName: 'F' } as any, messageId: 99 }));

    await act(async () => result.current.handleProposalDecision('rejected'));
    expect(mockResumeSession).toHaveBeenCalledWith(5, 'rejected', expect.any(AbortSignal));
  });

  it('does not handle proposal decision when no interrupted session', async () => {
    const { result } = setup();
    await act(async () => result.current.handleProposalDecision('approved'));
    expect(mockResumeSession).not.toHaveBeenCalled();
  });

  it('handles enter key to send message', () => {
    const { result } = setup();
    act(() => result.current.setInput('hello'));

    const event = { key: 'Enter', shiftKey: false, preventDefault: vi.fn() } as any;
    act(() => result.current.handleKeyDown(event));

    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('does not send on shift+enter', () => {
    const { result } = setup();
    const event = { key: 'Enter', shiftKey: true, preventDefault: vi.fn() } as any;
    act(() => result.current.handleKeyDown(event));
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('sets pending proposals on done event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [], pendingProposals: { proposals: [], folderName: 'F' } } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));
    expect(result.current.pendingProposalsMap.has(1)).toBe(true);
  });

  it('sets pending folder options on done event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [], pendingFolderOptions: [{ id: 1, name: 'Root' }] } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));
    expect(result.current.pendingFolderOptionsMap.has(1)).toBe(true);
  });

  it('sets pending test run on done event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [], pendingTestRun: { testCases: [] } } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));
    expect(result.current.pendingTestRunMap.has(1)).toBe(true);
  });

  it('sets pending test case update on done event', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [], pendingTestCaseUpdate: { update: {} } } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('hello'));
    expect(result.current.pendingTestCaseUpdateMap.has(1)).toBe(true);
  });

  it('formats legacy jira quality JSON response instead of showing raw JSON', async () => {
    mockStreamMessage.mockReturnValue(async function* () {
      yield {
        type: 'token',
        data: {
          text: JSON.stringify({
            requirement_clarity: 'CLEAR',
            acceptance_criteria_testability: 'TESTABLE',
            scope_boundary: 'CLEAR',
            data_and_field_rules: 'PARTIAL',
            test_data_readiness: 'PARTIAL',
            overall_readiness: 'READY',
            comment: 'Ticket is ready for generation',
          }),
        },
      };
      yield { type: 'done', data: { messageId: 1, references: [], knowledgeReferences: [] } };
    }());

    const { result } = setup();
    await act(async () => result.current.sendMessage('check jira quality'));
    expect(result.current.messages[1].content).toContain('Jira quality check result: READY');
    expect(result.current.messages[1].content).toContain('Notes: Ticket is ready for generation');
    expect(result.current.messages[1].content).not.toContain('"overall_readiness"');
  });

  it('prefills clarification template and does not auto-send', () => {
    const { result } = setup();
    const currentMessagesCount = result.current.messages.length;

    act(() => {
      result.current.startClarification(['Who can approve?', 'What is the expected error message?']);
    });

    expect(result.current.input).toContain('Here are my answers to the clarifying questions');
    expect(result.current.input).toContain('1. Who can approve?');
    expect(result.current.input).toContain('Answer:');
    expect(result.current.messages.length).toBe(currentMessagesCount);
    expect(mockStreamMessage).not.toHaveBeenCalled();
  });

  it('stopStreaming appends follow-up and clears loading state', () => {
    const { result } = setup();
    act(() => {
      result.current.setLoading(true);
      result.current.setStreamingContent('partial');
      result.current.setStreamingStatus('Working...');
      result.current.stopStreaming();
    });
    const last = result.current.messages[result.current.messages.length - 1];
    expect(result.current.loading).toBe(false);
    expect(result.current.streamingContent).toBe('');
    expect(result.current.streamingStatus).toBeNull();
    expect(last?.content).toBe('I stopped the response. What should I do next?');
  });
});
