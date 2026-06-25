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
  const parentChatGraph = {
    decideRoute: vi.fn(),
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
    { resolveJiraCredentials: vi.fn() } as any, // usersService
    { getContextForPrompt: vi.fn().mockReturnValue('') } as any, // appManualService
    {} as any, // testCasesService
    { compose: vi.fn() } as any, // promptComposer
    parentChatGraph,
    { processText: vi.fn((text: string) => ({ text, events: [] })) } as any, // guardrails
    { isReady: true, stream: vi.fn(), resume: vi.fn(), generateTitle: vi.fn() } as any, // chatGraph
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
  });

it('emits confirm response and persists pendingAction for risky switch', async () => {
    parentChatGraph.decideRoute.mockResolvedValue({
      lane: 'automation_task',
      workflowIntent: 'automation_task',
      intentDecision: {
        intent: 'automation_task',
        mode: 'workflow',
        confidence: 0.95,
        riskLevel: 'side_effect',
        switchType: 'confirm',
        reason: 'risky switch',
      },
      nextIntentState: {
        activeIntent: 'automation_task',
        lastStableIntent: 'assistant_help',
        intentHistory: [{ intent: 'automation_task', confidence: 0.95, at: new Date().toISOString() }],
        pendingAction: { type: 'confirm_switch', targetIntent: 'automation_task', reason: 'risky switch' },
      },
      confirmReply: 'Before switching to automation_task, please confirm. Reply "override" to proceed or continue with your current request.',
    });

    const events: any[] = [];
    for await (const event of service.sendMessageStream(10, 5, 'please automate bulk update')) {
      events.push(event);
    }

    expect(parentChatGraph.decideRoute).toHaveBeenCalled();
    expect(events[0].type).toBe('token');
    expect(events[0].data.text).toContain('Before switching to automation_task');
    expect(events[1].type).toBe('done');
    expect(sessionRepo.update).toHaveBeenCalledWith(10, expect.objectContaining({
      activeIntent: 'automation_task',
      pendingAction: expect.objectContaining({ type: 'confirm_switch', targetIntent: 'automation_task' }),
    }));
  });

it('keeps stable lane on stay/hysteresis and routes jira_pipeline', async () => {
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
    parentChatGraph.decideRoute.mockResolvedValue({
      lane: 'jira_pipeline',
      workflowIntent: 'test_case_generation',
      intentDecision: {
        intent: 'test_case_generation',
        mode: 'workflow',
        confidence: 0.65,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'low confidence hysteresis',
      },
      nextIntentState: {
        activeIntent: 'test_case_generation',
        lastStableIntent: 'test_case_generation',
        intentHistory: [{ intent: 'test_case_generation', confidence: 0.65, at: new Date().toISOString() }],
        pendingAction: null,
      },
    });
    (parentChatGraph as any).runJiraPipeline = vi.fn().mockResolvedValue({
      generatedProposals: [],
      references: [],
    });
    (parentChatGraph as any).resolveJiraCreds = vi.fn();

    const events: any[] = [];
    for await (const event of service.sendMessageStream(10, 5, 'generate test cases PROJ-123')) {
      events.push(event);
    }

    expect(parentChatGraph.decideRoute).toHaveBeenCalled();
    expect(events.some(e => e.type === 'token' || e.type === 'done')).toBe(true);
    expect(sessionRepo.update).toHaveBeenCalledWith(10, expect.objectContaining({
      activeIntent: 'test_case_generation',
      pendingAction: null,
    }));
  });

it('routes assistant_help to chat agent (fallthrough) and returns LLM answer', async () => {
    parentChatGraph.decideRoute.mockResolvedValue({
      lane: 'chat',
      intentDecision: {
        intent: 'assistant_help',
        mode: 'simple',
        confidence: 0.92,
        riskLevel: 'safe',
        switchType: 'stay',
        reason: 'help intent',
      },
      nextIntentState: {
        activeIntent: 'assistant_help',
        lastStableIntent: 'assistant_help',
        intentHistory: [{ intent: 'assistant_help', confidence: 0.92, at: new Date().toISOString() }],
        pendingAction: null,
      },
    });

    const chatGraphStream = (async function* () {
      yield { type: 'token', data: { text: 'quick help response' } };
      yield { type: 'done', data: { messageId: 'msg-1', references: [], knowledgeReferences: [] } };
    })();
    (service as any).chatGraph = {
      ...((service as any).chatGraph ?? {}),
      stream: vi.fn().mockReturnValue(chatGraphStream),
      generateTitle: vi.fn().mockResolvedValue(null),
    };

    const events: any[] = [];
    for await (const event of service.sendMessageStream(10, 5, 'Quick help: How do I use this page?', { pathname: '/projects/88/test-cases' })) {
      events.push(event);
    }

    expect(parentChatGraph.decideRoute).toHaveBeenCalled();
    expect(events.some(e => e.type === 'token' || e.type === 'done')).toBe(true);
  });
});
