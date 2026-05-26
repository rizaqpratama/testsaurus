import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AiChatService } from './ai-chat.service';

function createRepo<T extends Record<string, any>>() {
  let id = 100;
  return {
    findOne: vi.fn(),
    find: vi.fn().mockResolvedValue([]),
    save: vi.fn(async (value: T) => ({ id: ++id, ...value })),
    update: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    create: vi.fn((v: T) => v),
  };
}

describe('AiChatService integration-like intent routing', () => {
  const sessionRepo = createRepo<any>();
  const messageRepo = createRepo<any>();
  const feedbackRepo = createRepo<any>();
  const contextFileRepo = createRepo<any>();

  const llmModelCards = {
    isChatLlmAvailable: vi.fn().mockResolvedValue(true),
    resolveForChat: vi.fn(),
  } as any;
  const intentController = {
    decide: vi.fn(),
  } as any;
  const assistantHelpGraph = {
    isReady: true,
    generate: vi.fn(),
  } as any;

  const service = new AiChatService(
    {} as any, // config
    {} as any, // embeddingService
    {} as any, // knowledgeService
    { query: vi.fn().mockResolvedValue([]) } as any, // dataSource
    {} as any, // aiGenerationService
    { findTree: vi.fn().mockResolvedValue([]) } as any, // foldersService
    {} as any, // profilesService
    {} as any, // jiraService
    { loadUserWithJiraToken: vi.fn() } as any, // usersService
    { getContextForPrompt: vi.fn().mockReturnValue('') } as any, // appManualService
    {} as any, // testCasesService
    { compose: vi.fn() } as any, // promptComposer
    intentController,
    { run: vi.fn() } as any, // workflowRunService
    { processText: vi.fn((text: string) => ({ text, events: [] })) } as any, // guardrails
    { isReady: true, stream: vi.fn(), resume: vi.fn(), generateTitle: vi.fn() } as any, // chatGraph
    assistantHelpGraph,
    llmModelCards,
    { upload: vi.fn(), delete: vi.fn() } as any, // storage
    sessionRepo as any,
    messageRepo as any,
    feedbackRepo as any,
    contextFileRepo as any,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    sessionRepo.findOne.mockResolvedValue({
      id: 10,
      projectId: 88,
      userId: 5,
      title: null,
      activeIntent: 'assistant_help',
      lastStableIntent: 'assistant_help',
      intentHistory: [],
      pendingAction: null,
      activeWorkflowRunId: null,
    });
    messageRepo.find.mockResolvedValue([]);
    llmModelCards.isChatLlmAvailable.mockResolvedValue(true);
    llmModelCards.resolveForChat.mockResolvedValue({
      useFallbackGemini: true,
      card: null,
      snapshot: { modelCardId: null, provider: 'gemini', displayName: 'fallback' },
    });
    assistantHelpGraph.generate.mockResolvedValue('This page is for AI assistant quick help and workflows.');
  });

  it('emits confirm response and persists pendingAction for risky switch', async () => {
    intentController.decide.mockResolvedValue({
      intent: 'automation_task',
      mode: 'workflow',
      confidence: 0.95,
      riskLevel: 'side_effect',
      switchType: 'confirm',
      reason: 'risky switch',
    });

    const events: any[] = [];
    for await (const event of service.sendMessageStream(10, 5, 'please automate bulk update')) {
      events.push(event);
    }

    expect(events[0].type).toBe('token');
    expect(events[0].data.text).toContain('Before switching to automation_task');
    expect(events[1].type).toBe('done');
    expect(sessionRepo.update).toHaveBeenCalledWith(10, expect.objectContaining({
      activeIntent: 'automation_task',
      pendingAction: expect.objectContaining({ type: 'confirm_switch', targetIntent: 'automation_task' }),
    }));
  });

  it('keeps stable lane on stay/hysteresis and returns command-only guidance', async () => {
    sessionRepo.findOne.mockResolvedValue({
      id: 10,
      projectId: 88,
      userId: 5,
      title: null,
      activeIntent: 'test_case_generation',
      lastStableIntent: 'test_case_generation',
      intentHistory: [{ intent: 'test_case_generation', confidence: 0.8, at: new Date().toISOString() }],
      pendingAction: null,
      activeWorkflowRunId: null,
    });
    intentController.decide.mockResolvedValue({
      intent: 'test_case_generation',
      mode: 'workflow',
      confidence: 0.65,
      riskLevel: 'safe',
      switchType: 'stay',
      reason: 'low confidence hysteresis',
    });

    const events: any[] = [];
    for await (const event of service.sendMessageStream(10, 5, 'generate test cases')) {
      events.push(event);
    }

    expect(events[0].type).toBe('token');
    expect(events[0].data.text).toContain('Paste acceptance criteria first');
    expect(events[1].type).toBe('done');
    expect(sessionRepo.update).toHaveBeenCalledWith(10, expect.objectContaining({
      activeIntent: 'test_case_generation',
      pendingAction: null,
    }));
  });

  it('routes assistant_help to assistant-help graph and returns LLM answer', async () => {
    intentController.decide.mockResolvedValue({
      intent: 'assistant_help',
      mode: 'simple',
      confidence: 0.92,
      riskLevel: 'safe',
      switchType: 'stay',
      reason: 'help intent',
    });

    const events: any[] = [];
    for await (const event of service.sendMessageStream(10, 5, 'Quick help: How do I use this page?', { pathname: '/projects/88/test-cases' })) {
      events.push(event);
    }

    expect(assistantHelpGraph.generate).toHaveBeenCalled();
    expect(events[0].type).toBe('token');
    expect(events[0].data.text).toContain('quick help');
    expect(events[0].data.text).not.toContain('Available workflows in this project');
    expect(events[1].type).toBe('done');
  });
});
