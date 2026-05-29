import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IntentControllerService } from './intent-controller.service';

describe('IntentControllerService', () => {
  const llmModelCards = {
    isChatLlmAvailable: vi.fn().mockResolvedValue(false),
    resolveForChat: vi.fn(),
  } as any;
  const llmFactory = {
    createFallbackGemini: vi.fn(),
    createChatModel: vi.fn(),
  } as any;

  let service: IntentControllerService;

  beforeEach(() => {
    vi.clearAllMocks();
    llmModelCards.isChatLlmAvailable.mockResolvedValue(false);
    llmModelCards.resolveForChat.mockReset();
    llmFactory.createFallbackGemini.mockReset();
    llmFactory.createChatModel.mockReset();
    service = new IntentControllerService(llmModelCards, llmFactory);
  });

  it('classifies Bahasa help intent in simple lane', async () => {
    const decision = await service.decide(
      {
        message: 'gimana cara pakai halaman ini?',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'assistant_help', lastStableIntent: 'assistant_help' },
    );

    expect(decision.intent).toBe('assistant_help');
    expect(decision.mode).toBe('simple');
  });

  it('keeps stable intent on low-confidence ambiguous text', async () => {
    const decision = await service.decide(
      {
        message: 'oke lanjut',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'test_case_generation', lastStableIntent: 'test_case_generation', intentHistory: [{ intent: 'test_case_generation', confidence: 0.8, at: new Date().toISOString() }] },
    );

    expect(decision.intent).toBe('test_case_generation');
    expect(decision.switchType).toBe('stay');
  });

  it('requires confirmation for side-effect automation switch', async () => {
    const decision = await service.decide(
      {
        message: 'please automate bulk update for test cases',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'assistant_help', lastStableIntent: 'assistant_help' },
    );

    expect(decision.intent).toBe('automation_task');
    expect(decision.switchType).toBe('confirm');
  });

  it('supports explicit override for pending confirm action', async () => {
    const decision = await service.decide(
      {
        message: 'override',
        session: { id: 1 } as any,
        userId: 1,
      },
      {
        activeIntent: 'assistant_help',
        pendingAction: { type: 'confirm_switch', targetIntent: 'automation_task', reason: 'risky switch' },
        lastStableIntent: 'assistant_help',
      },
    );

    expect(decision.intent).toBe('automation_task');
    expect(decision.switchType).toBe('auto_switch');
  });

  it('auto-switches on safe high-confidence intent change', async () => {
    llmModelCards.isChatLlmAvailable.mockResolvedValue(true);
    llmModelCards.resolveForChat.mockResolvedValue({ useFallbackGemini: false, card: { provider: 'openai' } });
    const invoke = vi.fn().mockResolvedValue({
      content: JSON.stringify({
        intent: 'test_case_generation',
        mode: 'workflow',
        confidence: 0.95,
        riskLevel: 'safe',
        reason: 'clear request',
      }),
    });
    llmFactory.createChatModel.mockReturnValue({ invoke });

    const decision = await service.decide(
      {
        message: 'Generate test cases from this AC',
        session: { id: 1 } as any,
        userId: 1,
      },
      {
        activeIntent: 'assistant_help',
        lastStableIntent: 'assistant_help',
        intentHistory: [{ intent: 'assistant_help', confidence: 0.6, at: new Date().toISOString() }],
      },
    );

    expect(decision.intent).toBe('test_case_generation');
    expect(decision.switchType).toBe('auto_switch');
  });

  it('keeps current stable intent when confidence margin over current is too small', async () => {
    llmModelCards.isChatLlmAvailable.mockResolvedValue(true);
    llmModelCards.resolveForChat.mockResolvedValue({ useFallbackGemini: false, card: { provider: 'openai' } });
    const invoke = vi.fn().mockResolvedValue({
      content: JSON.stringify({
        intent: 'coverage_analysis',
        mode: 'workflow',
        confidence: 0.79,
        riskLevel: 'safe',
        reason: 'possible match',
      }),
    });
    llmFactory.createChatModel.mockReturnValue({ invoke });

    const decision = await service.decide(
      {
        message: 'check coverage maybe',
        session: { id: 1 } as any,
        userId: 1,
      },
      {
        activeIntent: 'test_case_generation',
        lastStableIntent: 'test_case_generation',
        intentHistory: [{ intent: 'test_case_generation', confidence: 0.74, at: new Date().toISOString() }],
      },
    );

    expect(decision.intent).toBe('test_case_generation');
    expect(decision.switchType).toBe('stay');
    expect(decision.reason).toContain('hysteresis');
  });

  it('maps workflow coverage phrasing to coverage_analysis in fallback heuristics', async () => {
    const decision = await service.decide(
      {
        message: 'workflow: check coverage for checkout flow',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'assistant_help', lastStableIntent: 'assistant_help' },
    );

    expect(decision.intent).toBe('coverage_analysis');
    expect(decision.mode).toBe('workflow');
  });

  it('maps workflow jira phrasing to jira_generation in fallback heuristics', async () => {
    const decision = await service.decide(
      {
        message: 'workflow: generate test cases from Jira PROJ-123',
        session: { id: 1 } as any,
        userId: 1,
      },
      { activeIntent: 'assistant_help', lastStableIntent: 'assistant_help' },
    );

    expect(decision.intent).toBe('jira_generation');
    expect(decision.mode).toBe('workflow');
  });
});
